// 演出用的純邏輯（不依賴 three.js，可單元測試）。

/** 單次提子數 → 演出階級：1 交鋒、2～3 覺醒、4 以上宿命 */
export function captureTier(count) { return count >= 4 ? 3 : count >= 2 ? 2 : count >= 1 ? 1 : 0; }

/** 各路數預估的總手數（決定天色進度） */
export const EXPECTED_MOVES = { 9: 60, 13: 130 };

/** 天色：手數比例 35% 以前是黃昏，85% 以後是暴雨，中間平滑過渡 */
export function stormLevel(moves, size) {
  const r = moves / (EXPECTED_MOVES[size] || 60);
  const s = Math.min(1, Math.max(0, (r - 0.35) / 0.5));
  return s * s * (3 - 2 * s);
}

/** 開場運鏡速度曲線：前 70% 緩慢環繞，最後 30% 高速俯衝並柔和煞車 */
export function openingEase(t) {
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  if (t < 0.7) return inOut(t / 0.7) * 0.72;
  const u = (t - 0.7) / 0.3;
  return 0.72 + 0.28 * (1 - Math.pow(1 - u, 3));
}
