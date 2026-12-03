// 和 AI 溝通：瀏覽器裡丟給 Web Worker 算（畫面不會卡），Node 測試時直接同步算。
// cancel() 之後，之前還沒回來的結果都會變成 null（重新開始時，舊的一局的答案不會下到新局裡）。
import { chooseMove } from './ai.js';

export function createAiClient({ timeMs = 1300 } = {}) {
  let worker = null, seq = 0;
  const pending = new Map(); // requestId → { done, board, side }
  const settle = (requestId, value) => {
    const p = pending.get(requestId);
    if (p) { pending.delete(requestId); p.done(value); }
  };
  const computeHere = (requestId, board, side) => {
    const r = chooseMove(board, side, { timeMs });
    queueMicrotask(() => settle(requestId, { idx: r.idx, requestId }));
  };
  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./aiWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => settle(e.data.requestId, { idx: e.data.idx, requestId: e.data.requestId });
      // 舊瀏覽器不支援 module worker 等情況：改在主執行緒算（畫面會頓一下，但不會卡死）
      worker.onerror = () => {
        worker.terminate(); worker = null;
        for (const [id, p] of pending) computeHere(id, p.board, p.side);
      };
    } catch { worker = null; }
  }
  return {
    request(board, side) {
      const requestId = ++seq;
      return new Promise(resolve => {
        pending.set(requestId, { done: resolve, board: Int8Array.from(board), side });
        if (worker) worker.postMessage({ board: Array.from(board), side, requestId, timeMs });
        else computeHere(requestId, board, side);
      });
    },
    cancel() {
      for (const p of pending.values()) p.done(null);
      pending.clear();
    },
  };
}
