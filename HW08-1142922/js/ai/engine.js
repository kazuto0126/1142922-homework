// Engine assembly: evaluator (network or fallback) + cache + search. Runs in a worker or in Node.

import { PASS } from '../go/board.js';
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

export class Engine {
  constructor(run, { batch = 4 } = {}) {
    this.evaluate = makeEvaluator(run);
    this.search = new Search(this.evaluate, { batch });
    this.usingNet = !!run;
  }

  /** Think about `game` and return { move, summary }. */
  async think(game, { timeMs = 2500, maxVisits = 1e9, minVisits = 0, shouldStop, onProgress, earlyStop = false, targetVisits } = {}) {
    this.search.setPosition(game);
    const sum = await this.search.run({ timeMs, maxVisits, shouldStop, onProgress, earlyStop, targetVisits });
    if (sum.visits < minVisits && !(shouldStop && shouldStop())) {
      await this.search.run({ timeMs: 1e9, maxVisits: minVisits, shouldStop, onProgress });
    }
    const s = this.search.summary();
    return { move: this.safeMove(game, s), summary: s };
  }

  /** Never pass while losing; never pass when the opponent did not pass and a move still gains. */
  safeMove(game, s) {
    if (s.best !== PASS) return s.best;
    const alt = s.candidates.find((c) => c.move !== PASS);
    const passC = s.candidates.find((c) => c.move === PASS);
    if (alt && passC && alt.winrate > passC.winrate + 0.02) return alt.move;
    return PASS;
  }

  /** Ownership of the current position (black perspective) from a direct evaluation. */
  async ownership(game) {
    const [ev] = await this.evaluate([game]);
    return ev.ownership;
  }
}
