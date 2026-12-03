// 佔角演出的時間表與軌跡（純計算；畫面在 cornerStrike.js）。座標用 [x, y, z] 陣列。
// 紅：火山噴發 → 火球拋物線飛向角落（鏡頭追在後上方）→ 砸下 → 鏡頭回玩家視角
// 藍：海面湧起巨浪 → 浪往角落衝（鏡頭騎在浪頭後方）→ 拍碎在角落 → 鏡頭回玩家視角
export const STRIKE = {
  red: { erupt: 0.5, launch: 0.95, impact: 2.65, back: 3.25, end: 3.95 },  // 秒：噴發（鏡頭已轉向火山）、火球離開火山口、落地、開始回鏡頭、結束
  blue: { erupt: 0, launch: 0.7, impact: 2.6, back: 3.2, end: 3.9 },     // 秒：海面翻騰、浪開始衝、拍上角落、開始回鏡頭、結束
};

const lerp = (a, b, k) => a + (b - a) * k;

/** 從 from 到 to 的拋物線（二次貝茲），apex 是中點的抬升高度。k：0～1 */
export function arcPoint(k, from, to, apex) {
  const mid = [(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + apex, (from[2] + to[2]) / 2];
  const u = 1 - k;
  return [0, 1, 2].map(i => u * u * from[i] + 2 * u * k * mid[i] + k * k * to[i]);
}

/** 追隨鏡頭：在物體後方 back、上方 up，看向物體前方。vel：前進方向（不必是單位向量） */
export function chaseCam(p, vel, { back = 8, up = 3, lead = 6 } = {}) {
  const len = Math.hypot(...vel) || 1, d = vel.map(v => v / len);
  const hl = Math.hypot(d[0], d[2]) || 1; // 往後退只看水平方向，鏡頭高度固定在物體上方（爬升、俯衝時都不會鑽到下面）
  return {
    pos: [p[0] - (d[0] / hl) * back, p[1] + up, p[2] - (d[2] / hl) * back],
    target: [p[0] + d[0] * lead, p[1] + d[1] * lead, p[2] + d[2] * lead],
  };
}

/** 大浪的起點：在角落東邊的海上（蓋歐卡那一側），稍微往角落所在的前／後方偏 */
export function waveStart(corner, dist = 32) {
  const dz = Math.sign(corner[2]) * 0.45, len = Math.hypot(1, dz);
  return [corner[0] + dist / len, 0, corner[2] + (dist * dz) / len];
}

export { lerp };
