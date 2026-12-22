// Engine assembly: evaluator (network or fallback) + cache + search. Runs in a worker or in Node.

import { Game, PASS, BLACK, deadFromOwnership } from '../go/board.js';
import { evaluateGames } from './nn.js';
import { Search } from './search.js';
import { fallbackEvaluate } from './fallback.js';

/** Cache key: stones + side to move + ko + last two moves (history features). */
function cacheKey(g) {
  const m = g.moves, L = m.length;
  return `${g.board.key()}|${g.toPlay}|${g.board.ko}|${L ? m[L - 1].move : 'x'}|${L > 1 ? m[L - 2].move : 'x'}`;
}

/**
 * Build an evaluator over a raw runner `run(spatial, glob, B, n)`, or the fallback when run is null.
 */
export function makeEvaluator(run, { cacheSize = 30000 } = {}) {
  const cache = new Map();
  let symCounter = 0;
  return async function evaluate(games) {
    const out = new Array(games.length), todo = [], idx = [];
    games.forEach((g, k) => {
      const key = cacheKey(g), hit = cache.get(key);
      if (hit) out[k] = hit; else { todo.push(g); idx.push(k); }
    });
    if (todo.length) {
      let res;
      if (run) {
        const syms = todo.map(() => (symCounter++ * 5 + 3) & 7);
        res = await evaluateGames(run, todo, syms);
      } else {
        res = todo.map((g) => fallbackEvaluate(g));
      }
      res.forEach((r, j) => {
        out[idx[j]] = r;
        if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
        cache.set(cacheKey(todo[j]), r);
      });
    }
    return out;
  };
}

/** Nothing left to play for: at most 5% of the points have no clear owner. `ownership` is the evaluator's opinion
 *  (network on 9x9: at most 2 loose points once both sides are done, at least 8 during the first 24 moves), `owner`
 *  the plain area count, where open space that touches both colours is 0; it keeps the noisier fallback honest. */
export function isSettled(ownership, owner) {
  let loose = 0, neutral = 0;
  for (const v of ownership) if (Math.abs(v) < 0.6) loose++;
  for (const v of owner) if (v === 0) neutral++;
  return Math.max(loose, neutral) <= ownership.length * 0.05;
}

/**
 * The opponent passed: pass back and end the game? Without this rule a winning engine keeps filling its own
 * area (up to 15 more moves) and kills living groups of a player who only passes.
 * margin: points we win by if the game ends now; passes: how many times in a row the opponent has passed.
 */
export function acceptPass({ margin, settled, passes }) {
  if (passes < 1) return false;
  return margin > 0 ? settled || passes >= 2 : settled && passes >= 2;
}

export class Engine {
  constructor(run, { batch = 4 } = {}) {
    this.run = run;
    this.evaluate = makeEvaluator(run);
    this.search = new Search(this.evaluate, { batch });
    this.usingNet = !!run;
  }

  /** Think about `game` and return { move, summary }. */
  async think(game, { timeMs = 2500, maxVisits = 1e9, minVisits = 0, shouldStop, onProgress, earlyStop = false, targetVisits, friendlyPass = false, batch } = {}) {
    const reply = friendlyPass && game.passes === 1 ? await this.answerPass(game) : null;
    if (reply?.accept) return { move: PASS, summary: reply.summary };
    this.search.setPosition(game);
    const sum = await this.search.run({ timeMs, maxVisits, shouldStop, onProgress, earlyStop, targetVisits, batch });
    if (sum.visits < minVisits && !(shouldStop && shouldStop())) {
      await this.search.run({ timeMs: 1e9, maxVisits: minVisits, shouldStop, onProgress });
    }
    const s = this.search.summary(), move = this.safeMove(game, s);
    if (move === PASS && reply && !reply.settled) {   // a single pass must not end a game that is still open
      const isMove = (c) => c.move !== PASS, alt = s.candidates.find(isMove) || this.search.root.children?.find(isMove);
      if (alt) return { move: alt.move, summary: { ...s, best: alt.move, winrate: alt.winrate ?? s.winrate } };
    }
    return { move, summary: s };
  }

  /** The opponent passed: end the game too (`accept`)? Scores exactly like the final count. */
  async answerPass(game) {
    const ownership = await this.finalOwnership(game), { margin, owner } = game.score(deadFromOwnership(game.board, ownership));
    const mine = game.toPlay === BLACK ? margin : -margin;
    let passes = 0;
    for (let i = game.moves.length - 1; i >= 0 && game.moves[i].move === PASS; i -= 2) passes++;
    const settled = isSettled(ownership, owner), winrate = mine > 0 ? 1 : 0;
    return { settled, accept: acceptPass({ margin: mine, settled, passes }), summary: { visits: 1, nnEvals: this.search.nnEvals, toPlay: game.toPlay, winrate, lead: mine, ownership, candidates: [{ move: PASS, visits: 1, winrate, prior: 1 }], best: PASS } };
  }

  /** Never pass while losing; never pass when the opponent did not pass and a move still gains. */
  safeMove(game, s) {
    if (s.best !== PASS) return s.best;
    const alt = s.candidates.find((c) => c.move !== PASS);
    const passC = s.candidates.find((c) => c.move === PASS);
    if (alt && passC && alt.winrate > passC.winrate + 0.02) return alt.move;
    return PASS;
  }

  /**
   * Ownership for the final count (black perspective). Trailing passes are dropped first: after two passes the
   * network takes every stone on the board as final, so dead stones would be counted as alive. Averaged over the
   * 8 board symmetries so a borderline chain does not flip with the orientation.
   */
  async finalOwnership(game) {
    let n = game.moves.length;
    while (n > 0 && game.moves[n - 1].move === PASS) n--;
    const g = new Game(game.n, game.komi);
    for (let i = 0; i < n; i++) g.play(game.moves[i].move);
    if (!this.run) return this.ownership(g);
    const evs = await evaluateGames(this.run, new Array(8).fill(g), [0, 1, 2, 3, 4, 5, 6, 7]);
    return evs[0].ownership.map((_, i) => evs.reduce((sum, ev) => sum + ev.ownership[i], 0) / evs.length);
  }

  /** Ownership of the current position (black perspective) from a direct evaluation. */
  async ownership(game) {
    const [ev] = await this.evaluate([game]);
    return ev.ownership;
  }
}
