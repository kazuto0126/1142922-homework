import test from 'node:test';
import assert from 'node:assert/strict';
import { RED, BLUE, other, createBoard, legalMoves, applyMove, count } from '../js/core/rules.js';
import { chooseMove } from '../js/core/ai.js';
import { createAiClient } from '../js/core/aiClient.js';
import { randomPlayer, greedyPlayer, positionalPlayer, rng } from './opponents.js';

const FAST = { timeMs: 12, exactEmpties: 12 };

/** 老師（紅、先手）用 teacher，AI 是藍。回傳最終子數。 */
function playGame(teacher, opts = FAST) {
  const b = createBoard();
  let side = RED;
  for (;;) {
    const ms = legalMoves(b, side);
    if (!ms.length) {
      if (!legalMoves(b, other(side)).length) break;
      side = other(side);
      continue;
    }
    const idx = side === RED ? teacher(b, side) : chooseMove(b, side, opts).idx;
    assert.ok(ms.includes(idx), `不合法的落子 ${idx}`);
    applyMove(b, idx, side);
    side = other(side);
  }
  return count(b);
}

/** 從開局隨機下 n 手得到的局面。 */
function randomPosition(seed, plies) {
  const r = rng(seed), b = createBoard();
  let side = RED;
  for (let i = 0; i < plies; i++) {
    let ms = legalMoves(b, side);
    if (!ms.length) { side = other(side); ms = legalMoves(b, side); if (!ms.length) break; }
    applyMove(b, ms[Math.floor(r() * ms.length)], side);
    side = other(side);
  }
  return { b, side };
}

/** 暴力全搜尋：side 先下、雙方都完美時，最終 side 子數減對手子數。 */
function bruteForce(b, side, passed = false) {
  const ms = legalMoves(b, side);
  if (!ms.length) {
    if (passed) { const c = count(b); const d = c.red - c.blue; return side === RED ? d : -d; }
    return -bruteForce(b, other(side), true);
  }
  let best = -Infinity;
  for (const m of ms) {
    const nb = Int8Array.from(b);
    applyMove(nb, m, side);
    best = Math.max(best, -bruteForce(nb, other(side)));
  }
  return best;
}

test('回傳的一定是合法步，而且不改動傳入的棋盤', () => {
  const b = createBoard();
  applyMove(b, 19, RED);
  const copy = Array.from(b);
  const r = chooseMove(b, BLUE, FAST);
  assert.ok(legalMoves(b, BLUE).includes(r.idx));
  assert.deepEqual(Array.from(b), copy);
});

test('能吃角時一定吃（實戰局面，深搜也確認吃角最好）', () => {
  for (const [seed, plies, corner] of [[1, 37, 7], [5, 17, 63]]) {
    const { b, side } = randomPosition(seed, plies);
    assert.equal(side, BLUE);
    assert.ok(legalMoves(b, BLUE).includes(corner));
    assert.equal(chooseMove(b, BLUE, FAST).idx, corner, `seed ${seed}`);
  }
});

test('終盤精算的分數跟暴力全搜尋一致', () => {
  for (const seed of [3, 7, 11]) {
    const { b, side } = randomPosition(seed, 52);
    if (!legalMoves(b, side).length) continue;
    const empties = count(b).empty;
    const r = chooseMove(b, side, { timeMs: 5000, exactEmpties: 14 });
    assert.equal(r.exact, true, `seed ${seed} 應該精算到底（剩 ${empties} 格）`);
    const truth = bruteForce(b, side);
    assert.equal(Math.sign(r.score), Math.sign(truth), `seed ${seed}`);
    // 用暴力法驗證 AI 選的步確實達到最佳值
    const nb = Int8Array.from(b); applyMove(nb, r.idx, side);
    assert.equal(-bruteForce(nb, other(side)), truth, `seed ${seed} 選的步不是最佳`);
  }
});

const sweep = (name, make, seeds) => test(name, () => {
  const lost = [];
  for (const s of seeds) {
    const { red, blue } = playGame(make(s));
    if (blue <= red) lost.push(`seed ${s}: 紅 ${red} 藍 ${blue}`);
  }
  assert.deepEqual(lost, []);
});
const range = (a, n) => Array.from({ length: n }, (_, i) => a + i);

sweep('AI 後手對隨機對手 60 局全勝', randomPlayer, range(1, 60));
sweep('AI 後手對貪心對手 20 局全勝', greedyPlayer, range(1, 20));
sweep('AI 後手對位置表對手 20 局全勝', positionalPlayer, range(1, 20));

test('預設參數下單手耗時 ≤ 700ms（電腦不讓玩家乾等）', () => {
  let worst = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const { b, side } = randomPosition(seed, 24 + seed * 3);
    if (!legalMoves(b, side).length) continue;
    const t0 = Date.now();
    chooseMove(b, side);
    worst = Math.max(worst, Date.now() - t0);
  }
  assert.ok(worst <= 700, `最慢 ${worst}ms`);
});

test('過期的 requestId 結果被丟棄', async () => {
  const ai = createAiClient({ timeMs: 10 });
  const b = createBoard();
  applyMove(b, 19, RED);
  const p = ai.request(b, BLUE);
  ai.cancel();
  assert.equal(await p, null);
  const r = await ai.request(b, BLUE);
  assert.ok(legalMoves(b, BLUE).includes(r.idx));
});

test('Worker 出錯時改在主執行緒計算，不會卡在思考中', async () => {
  const saved = globalThis.Worker;
  globalThis.Worker = class { // 模擬不支援 module worker 的瀏覽器：一建立就報錯
    constructor() { setTimeout(() => this.onerror?.({ message: 'module worker unsupported' }), 0); }
    postMessage() {} terminate() {}
  };
  try {
    const ai = createAiClient({ timeMs: 10 });
    const b = createBoard();
    const r = await Promise.race([ai.request(b, RED), new Promise(res => setTimeout(() => res('hang'), 1000))]);
    assert.notEqual(r, 'hang');
    assert.ok(legalMoves(b, RED).includes(r.idx));
    const r2 = await ai.request(b, RED); // 之後的請求也直接算
    assert.ok(legalMoves(b, RED).includes(r2.idx));
  } finally { globalThis.Worker = saved; }
});
