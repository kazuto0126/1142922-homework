// PUCT tree search (KataGo-style) over an async, batched evaluator.
// evaluator(games: Game[]) => Promise<[{ policy, winrate, lead, ownership }]>
//   policy: Float32Array(area+1) over legal moves (index area = pass), winrate/lead for the side to move,
//   ownership: black perspective.

import { PASS, BLACK, other, deadFromOwnership } from '../go/board.js';

const CPUCT = 1.1, FPU_REDUCTION = 0.2, SCORE_WEIGHT = 0.12, SCORE_SCALE = 6;

class Node {
  constructor(move, prior, toPlay) {
    this.move = move; this.prior = prior; this.toPlay = toPlay;   // toPlay = side to move AT this node
    this.n = 0; this.w = 0;        // w: sum of utility from the perspective of the player who moved INTO this node
    this.wl = 0;                   // same, win/loss part only (for reporting winrates)
    this.vl = 0;                   // virtual visits in flight
    this.children = null;          // expanded children
    this.eval = null;              // network result at this node
    this.terminal = null;          // cached terminal utility (for the mover) if the game ended here
  }
}

const utility = (winrate, lead) => (2 * winrate - 1) + SCORE_WEIGHT * Math.tanh(lead / SCORE_SCALE);

export class Search {
  /** @param evaluate async (games) => results; @param opts { batch } */
  constructor(evaluate, opts = {}) {
    this.evaluate = evaluate;
    this.batch = opts.batch || 4;
    this.root = null; this.rootGame = null;
    this.nnEvals = 0;
  }

  /** Set the position; keeps the matching subtree when the new game extends the old root by moves. */
  setPosition(game) {
    if (this.root && this.rootGame && this.rootGame.n === game.n && game.moves.length >= this.rootGame.moves.length) {
      const old = this.rootGame.moves, cur = game.moves;
      let same = true;
      for (let i = 0; i < old.length && same; i++) same = old[i].move === cur[i].move;
      if (same) {
        let node = this.root;
        for (let i = old.length; i < cur.length && node; i++) {
          node = node.children?.find((c) => c.move === cur[i].move) || null;
        }
        if (node) { this.root = node; this.rootGame = game.clone(); return; }
      }
    }
    this.root = new Node(null, 1, game.toPlay);
    this.rootGame = game.clone();
  }

  _expand(node, game, ev) {
    node.eval = ev;
    const A = game.board.area, kids = [];
    for (let i = 0; i < A; i++) if (ev.policy[i] > 0) kids.push(new Node(i, ev.policy[i], other(game.toPlay)));
    kids.push(new Node(PASS, Math.max(ev.policy[A], 1e-6), other(game.toPlay)));
    kids.sort((a, b) => b.prior - a.prior);
    node.children = kids;
  }

  _select(node) {
    const parentN = node.n + node.vl;
    const sq = Math.sqrt(Math.max(parentN, 1));
    let visitedPolicy = 0;
    for (const c of node.children) if (c.n + c.vl > 0) visitedPolicy += c.prior;
    const parentQ = node.n > 0 ? -node.w / node.n : 0;   // node.w is from the perspective of whoever moved into node
    const fpu = parentQ - FPU_REDUCTION * Math.sqrt(visitedPolicy);
    let best = null, bestV = -1e9;
    for (const c of node.children) {
      const cn = c.n + c.vl;
      const q = cn > 0 ? (c.w - c.vl) / cn : fpu;
      const v = q + CPUCT * c.prior * sq / (1 + cn);
      if (v > bestV) { bestV = v; best = c; }
    }
    return best || node.children[node.children.length - 1];
  }

  /** Utility for the player who just moved, when the game is over at `game`. */
  _terminalUtility(game, ownershipNode) {
    const own = ownershipNode?.eval?.ownership;
    const dead = own ? deadFromOwnership(game.board, own) : null;
    const s = game.score(dead);
    const mover = other(game.toPlay);
    const marginForMover = mover === BLACK ? s.margin : -s.margin;
    return (marginForMover > 0 ? 1 : -1) + SCORE_WEIGHT * Math.tanh(marginForMover / SCORE_SCALE);
  }

  _backup(path, u, wl) {
    // u / wl: utility and win-loss value for the player who moved into the leaf (last node in path)
    for (let k = path.length - 1; k >= 0; k--) {
      const nd = path[k];
      nd.n += 1; nd.w += u; nd.wl += wl; nd.vl = Math.max(0, nd.vl - 1);
      u = -u; wl = -wl;
    }
  }

  /**
   * Run the search. stop() can be polled via shouldStop(). Returns a result summary.
   * opts: { timeMs, maxVisits, shouldStop, onProgress, earlyStop, minMs, targetVisits, batch }
   * earlyStop: end before timeMs once the most-visited move can no longer be overtaken in the time
   * that is left (same move as searching to the end), or once the root holds targetVisits
   * (counting visits reused from pondering).
   */
  async run(opts = {}) {
    const t0 = Date.now(), timeMs = opts.timeMs ?? 2000, maxVisits = opts.maxVisits ?? 1e9;
    const root = this.root, batch = opts.batch || this.batch;   // batch：一次送幾個局面去推論（＝同時用幾個 Worker）
    const n0 = root.n, minMs = opts.minMs ?? 150, targetVisits = opts.targetVisits ?? Infinity;
    if (!root.eval) {
      const [ev] = await this.evaluate([this.rootGame]); this.nnEvals++;
      this._expand(root, this.rootGame, ev);
      if (root.n === 0) { root.n = 1; root.w = -utility(ev.winrate, ev.lead); root.wl = -(2 * ev.winrate - 1); }
    }
    let lastReport = 0;
    while (root.n < maxVisits && Date.now() - t0 < timeMs && !(opts.shouldStop && opts.shouldStop())) {
      const leaves = [];
      for (let b = 0; b < batch; b++) {
        const game = this.rootGame.clone();
        const path = [root];
        let node = root;
        root.vl++;
        let pending = false;
        while (node.children) {
          const c = this._select(node);
          c.vl++;
          path.push(c);
          game.play(c.move);
          node = c;
          if (game.over) break;
        }
        if (game.over) {
          if (node.terminal === null) node.terminal = this._terminalUtility(game, path[path.length - 2]);
          this._backup(path, node.terminal, Math.sign(node.terminal));
          continue;
        }
        if (node.eval === null) {
          if (node._pending) pending = true; else node._pending = true;
        }
        if (pending) { for (const p of path) p.vl = Math.max(0, p.vl - 1); break; }
        if (node.children === null && node.eval === null) leaves.push({ node, path, game });
      }
      if (leaves.length) {
        const res = await this.evaluate(leaves.map((l) => l.game));
        this.nnEvals += leaves.length;
        leaves.forEach((l, k) => {
          const ev = res[k];
          l.node._pending = false;
          this._expand(l.node, l.game, ev);
          // ev is for the side to move at the leaf; the mover into the leaf is the opponent
          this._backup(l.path, -utility(ev.winrate, ev.lead), -(2 * ev.winrate - 1));
        });
      }
      if (opts.onProgress && Date.now() - lastReport > 200) { lastReport = Date.now(); opts.onProgress(this.summary()); }
      if (opts.earlyStop && this._settled(Date.now() - t0, timeMs, minMs, n0, targetVisits)) break;
    }
    return this.summary();
  }

  /** True when searching on cannot change the chosen move (or the root already has enough visits). */
  _settled(elapsed, timeMs, minMs, n0, targetVisits) {
    if (elapsed < minMs || !this.root.children) return false;
    const root = this.root;
    if (root.n >= targetVisits) return true;
    let b1 = 0, b2 = 0;
    for (const c of root.children) { if (c.n > b1) { b2 = b1; b1 = c.n; } else if (c.n > b2) b2 = c.n; }
    const rate = (root.n - n0) / Math.max(1, elapsed);   // visits per ms in this run
    return b1 - b2 > rate * (timeMs - elapsed) + 2;
  }

  summary() {
    const root = this.root, kids = (root.children || []).filter((c) => c.n > 0).sort((a, b) => b.n - a.n);
    const rootWin = root.n > 0 ? (1 - root.wl / root.n) / 2 : 0.5;  // root mover's value → side to move
    return {
      visits: root.n,
      nnEvals: this.nnEvals,
      toPlay: root.toPlay,
      winrate: kids.length ? (1 + kids[0].wl / kids[0].n) / 2 : rootWin,
      lead: root.eval ? root.eval.lead : 0,
      ownership: root.eval ? root.eval.ownership : null,
      candidates: kids.slice(0, 8).map((c) => ({ move: c.move, visits: c.n, winrate: (1 + c.wl / c.n) / 2, prior: c.prior })),
      best: kids.length ? kids[0].move : PASS,
    };
  }

}
