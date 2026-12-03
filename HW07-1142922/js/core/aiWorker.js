// AI 的背景執行緒：收到局面 → 算出一手 → 回傳。
import { chooseMove } from './ai.js';

self.onmessage = e => {
  const { board, side, requestId, timeMs } = e.data;
  const r = chooseMove(Int8Array.from(board), side, { timeMs });
  self.postMessage({ idx: r.idx, requestId, score: r.score, depth: r.depth });
};
