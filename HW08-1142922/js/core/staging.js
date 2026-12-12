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

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 入夜程度（0 黃昏 → 1 深夜）：開局就開始西沉，到預估手數時停在 NIGHT_CAP，最後的 1 留給終局月出 */
export const NIGHT_CAP = 0.86;
export function nightLevel(moves, size) {
  const r = moves / (EXPECTED_MOVES[size] || 60);
  return NIGHT_CAP * smooth(0.04, 1.0, r);
}

/**
 * 太陽仰角（弧度）：黃昏時貼地約 4°，約三成手數時碰到地平線，入夜一半時在地平線下約 3°（藍調時刻），深夜約 -13°。
 * 地平線附近變化最慢，讓「夕陽沉沒」這段停留最久。
 */
export function sunElevation(night) {
  return 0.07 - 0.3 * smooth(0, 1, night);
}

/**
 * 主光源交接：日光（暖、強、有影子）→ 月光（冷、弱）。
 * 回傳 { sun, moon } 兩邊的權重（0..1），用來混方向、顏色、強度。
 * 太陽沉到地平線下後逐漸淡出（殘照）；月光在雲散（moon）後才完整，雲後只有一點透光。
 */
export function keyLightMix({ night, moon, storm }) {
  // 太陽沉下後還有一段殘照（地平線下約 7° 內），讓岩壁保留立體感，之後才完全交給月光
  const sunVis = smooth(-0.13, 0.05, sunElevation(night)) * (1 - 0.85 * storm);
  const moonVis = (0.18 * smooth(0.5, 0.9, night) + 0.82 * moon) * (1 - 0.8 * storm);
  return { sun: sunVis, moon: moonVis };
}

/** 開場運鏡速度曲線：前 70% 緩慢環繞，最後 30% 高速俯衝並柔和煞車 */
export function openingEase(t) {
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  if (t < 0.7) return inOut(t / 0.7) * 0.72;
  const u = (t - 0.7) / 0.3;
  return 0.72 + 0.28 * (1 - Math.pow(1 - u, 3));
}

/** 盤面濕度 0..1：雨開始下（暴雨 0.25）以前是乾的，暴雨 0.9 以上全濕 */
export function wetness(storm) {
  const x = Math.max(0, Math.min(1, (storm - 0.25) / 0.65));
  return x * x * (3 - 2 * x);
}

/** 終盤熱度 0..1：空點還剩六成以上時是 0，剩不到 38% 時全開（棋盤邊緣的雙色火焰用） */
export function endgameHeat(empties, area) {
  const x = Math.max(0, Math.min(1, (0.6 - empties / area) / 0.22));
  return x * x * (3 - 2 * x);
}
