// Main-thread handle to the AI worker.
import { PASS } from '../go/board.js';

export class AiClient {
  constructor({ evalWorkers } = {}) {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.nextId = 1;
    this.waiting = new Map();
    this.onProgress = null;
    this.mode = 'loading';
    this.ready = new Promise((resolve) => { this._readyResolve = resolve; });
    this.worker.onmessage = (e) => this._onMessage(e.data);
    this.worker.onerror = (e) => console.error('AI worker error', e.message || e);
    this.worker.postMessage({ type: 'init', evalWorkers });
  }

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
      this.worker.postMessage({ type: 'think', id, timeMs, maxVisits, minVisits, earlyStop, targetVisits, friendlyPass, ...this._payload(game) });
    });
  }

  /** Keep searching the position while the human thinks (tree is reused by the next think).
   *  maxVisits 封頂：夠用就停，不要整局一直佔滿 CPU（低階電腦上會搶走畫面的效能）。 */
  ponder(game, { maxVisits = 1500 } = {}) { this.worker.postMessage({ type: 'ponder', id: this.nextId++, maxVisits, ...this._payload(game) }); }

  stop() { this.worker.postMessage({ type: 'stop' }); }

  /** Network ownership (black perspective, -1..1) for scoring and the territory aura.
   *  final：終局數子用（不受最後兩手虛手影響，見 engine.js 的 finalOwnership）。 */
  ownership(game, { final = false } = {}) {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.waiting.set(id, (m) => resolve(m.ownership));
      this.worker.postMessage({ type: 'ownership', id, final, ...this._payload(game) });
    });
  }

  dispose() { this.worker.terminate(); }
}
