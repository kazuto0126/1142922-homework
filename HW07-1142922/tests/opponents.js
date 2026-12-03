// 測試用的對手（模擬各種老師的下法）。
import { legalMoves, flipsFor } from '../js/core/rules.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pickBest = (moves, score, r) => {
  let best = -Infinity, pool = [];
  for (const m of moves) {
    const s = score(m) + r() * 1e-3;
    if (s > best) { best = s; pool = [m]; }
  }
  return pool[0];
};

/** 隨機下。 */
export const randomPlayer = seed => {
  const r = rng(seed);
  return (b, side) => { const ms = legalMoves(b, side); return ms[Math.floor(r() * ms.length)]; };
};

/** 貪心：每一手都翻最多顆。 */
export const greedyPlayer = seed => {
  const r = rng(seed);
  return (b, side) => pickBest(legalMoves(b, side), m => flipsFor(b, m, side).length, r);
};

/** 位置表：搶角、避開 X/C 位（懂一點黑白棋的人類）。 */
const W = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5,
  5, -2, 1, 0, 0, 1, -2, 5,
  10, -2, 1, 1, 1, 1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];
export const positionalPlayer = seed => {
  const r = rng(seed);
  return (b, side) => pickBest(legalMoves(b, side), m => W[m] + r() * 6, r);
};
