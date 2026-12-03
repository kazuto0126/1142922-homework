// 和 AI 溝通：瀏覽器裡丟給 Web Worker 算（畫面不會卡），Node 測試時直接同步算。
// cancel() 之後，之前還沒回來的結果都會變成 null（重新開始時，舊的一局的答案不會下到新局裡）。
import { chooseMove } from './ai.js';

export function createAiClient({ timeMs = 1300 } = {}) {
  let worker = null, seq = 0;
  const pending = new Map();
  const settle = (requestId, value) => {
    const done = pending.get(requestId);
    if (done) { pending.delete(requestId); done(value); }
  };
  if (typeof Worker !== 'undefined') {
    worker = new Worker(new URL('./aiWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => settle(e.data.requestId, { idx: e.data.idx, requestId: e.data.requestId });
  }
  return {
    request(board, side) {
      const requestId = ++seq;
      return new Promise(resolve => {
        pending.set(requestId, resolve);
        if (worker) worker.postMessage({ board: Array.from(board), side, requestId, timeMs });
        else {
          const r = chooseMove(board, side, { timeMs });
          queueMicrotask(() => settle(requestId, { idx: r.idx, requestId }));
        }
      });
    },
    cancel() {
      for (const done of pending.values()) done(null);
      pending.clear();
    },
  };
}
