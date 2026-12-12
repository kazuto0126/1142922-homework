// 運鏡手感用的純數值函式（不碰 three.js，可以在 node 測試）

/** 推鏡的力道曲線：inMs 內推到 1、outMs 內退回 0（推得快、退得慢） */
export function pulse(t, inMs, outMs) {
  if (t <= 0 || t >= inMs + outMs) return 0;
  if (t < inMs) { const k = t / inMs; return 1 - (1 - k) * (1 - k); }
  const k = (t - inMs) / outMs;
  return 0.5 + 0.5 * Math.cos(Math.PI * k);
}

/** 閒置時鏡頭的呼吸漂移（世界座標位移，單位 m）：幾個慢速、互不整除的正弦疊起來，不會看出循環 */
export function breath(t) {
  return [
    Math.sin(t * 0.21) * 0.34 + Math.sin(t * 0.077 + 1.3) * 0.16,
    Math.sin(t * 0.17 + 0.6) * 0.14 + Math.sin(t * 0.053) * 0.08,
    Math.sin(t * 0.13 + 2.1) * 0.22,
  ];
}

/** 形勢大翻盤：黑方勝率一次變動 15 個百分點以上 */
export function isSwing(prev, next) {
  if (prev == null || next == null) return false;
  return Math.abs(next - prev) >= 0.15;
}
