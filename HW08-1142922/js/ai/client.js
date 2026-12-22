// Main-thread handle to the AI worker.
import { PASS } from '../go/board.js';

export class AiClient {
  /** after：等這個 promise 好了才開始下載模型；在那之前送出的要求先排隊 */
  constructor({ evalWorkers, after } = {}) {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.nextId = 1;
    this.waiting = new Map();
    this.onProgress = null;
    this.mode = 'loading';
    this.ready = new Promise((resolve) => { this._readyResolve = resolve; });
    this.worker.onmessage = (e) => this._onMessage(e.data);
    this.worker.onerror = (e) => console.error('AI worker error', e.message || e);
    this._queue = [];
    Promise.resolve(after).then(() => {
      const queue = this._queue; this._queue = null;
      for (const m of [{ type: 'init', evalWorkers }, ...queue]) this.worker.postMessage(m);
    });
  }

  _post(m) { if (this._queue) this._queue.push(m); else this.worker.postMessage(m); }

  _onMessage(m) {
    if (m.type === 'ready') { this.mode = m.mode; this.workers = m.workers; this._readyResolve(m); return; }
    if (m.type === 'warn') { console.warn('[AI]', m.message); return; }
    if (m.type === 'progress') { if (this.onProgress) this.onProgress(m.summary, m.pondering); return; }
    const w = this.waiting.get(m.id);
    if (!w) return;
    this.waiting.delete(m.id);
    w(m);
  }

  _payload(game) { return { size: game.n, komi: game.komi, moves: game.moves.map((m) => m.move) }; }

  /** Ask for a move. Resolves to { move, summary }.
   *  earlyStop／targetVisits：最佳手已經不可能被追上、或（含 ponder 重用的）搜尋量夠了就提早回答。
   *  friendlyPass：對手虛手而且盤面已經定下來，就跟著虛手結束對局（見 engine.js 的 acceptPass）。 */
  think(game, { timeMs = 2500, maxVisits, minVisits, earlyStop = false, targetVisits, friendlyPass = false } = {}) {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.waiting.set(id, (m) => resolve({ move: m.move ?? PASS, summary: m.summary }));
      this._post({ type: 'think', id, timeMs, maxVisits, minVisits, earlyStop, targetVisits, friendlyPass, ...this._payload(game) });
    });
  }

  /** Keep searching the position while the human thinks (tree is reused by the next think).
   *  夠用就停，而且只用一半的推論 Worker：筆電的處理器和內建顯示卡共用散熱和供電，處理器一直全速，畫面就會變慢。 */
  ponder(game, { maxVisits = 400 } = {}) { this._post({ type: 'ponder', id: this.nextId++, maxVisits, ...this._payload(game) }); }

  stop() { this._post({ type: 'stop' }); }

  /** Network ownership (black perspective, -1..1) for scoring and the territory aura.
   *  final：終局數子用（不受最後兩手虛手影響，見 engine.js 的 finalOwnership）。 */
  ownership(game, { final = false } = {}) {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.waiting.set(id, (m) => resolve(m.ownership));
      this._post({ type: 'ownership', id, final, ...this._payload(game) });
    });
  }

  dispose() { this.worker.terminate(); }
}
