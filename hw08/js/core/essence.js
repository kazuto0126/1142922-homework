// 提子能量的編排：每顆被提的子化成一團能量，原地升起、一分為二，各自沿弧線飛進提子那一方的兩根火炬。
// 只算「從哪裡、經過哪裡、到哪裡、什麼時候」，純數值、不碰 three.js，可以在 node 測試。畫面在 js/fx/essence.js。

/** 最多同時畫幾縷（主流＋伴飛的細絲） */
export const MAX_STRANDS = 112;
/** 主流最多幾縷：超過時（一次提很多子）每顆子只分給一根火炬，不再一分為二 */
const MAX_MAIN = 80;

/** 飛行時間（秒）：越遠飛越久，但差距不大，節奏才整齊 */
export const flyTime = (dist) => 0.72 + 0.026 * Math.min(14, dist);

/** 每顆子錯開多久出發（秒）：子越多錯得越密，整批最多拖 0.36 秒 */
export const stagger = (n) => (n > 1 ? Math.min(0.07, 0.36 / (n - 1)) : 0);

/**
 * stones：[[x, y, z]]（能量從哪裡冒出來）；mouths：[[x, y, z]]（火炬的火盆口）
 * rise：升起花幾秒；hover：升多高；spread：升起時往外散開多少；pace：飛行時間的倍率；threads：每縷主流旁邊伴飛幾條細絲
 * 回傳 { strands, arrivals, end }：
 *   strands   [{ from, lift, c1, c2, to, mouth, delay, rise, fly, phase, thread }]（thread＝0 是主流；1、2、3＝伴飛的細絲，沒有光珠）
 *   arrivals  [{ t, mouth, k }]（依時間排好；k＝火炬竄高的強度，同一根火炬越後面到的越強）
 *   end       最後一縷抵達的時間（秒）
 */
export function planEssence({ stones, mouths, rise = 0.6, hover = 1, spread = 0.2, pace = 1, threads = 2, rnd = Math.random }) {
  const n = stones.length, strands = [], arrivals = [];
  if (!n || !mouths.length) return { strands, arrivals, end: 0 };
  const mid = [0, 1, 2].map((a) => stones.reduce((s, p) => s + p[a], 0) / n);
  const src = stones.slice(0, MAX_MAIN), gap = stagger(src.length), split = src.length * mouths.length <= MAX_MAIN;
  const jobs = [];
  src.forEach((from, j) => {
    const phase = rnd() * Math.PI * 2;
    if (split) mouths.forEach((_, m) => jobs.push({ from, j, m, phase: phase + (m / mouths.length) * Math.PI * 2 }));   // 同一顆子分出來的兩縷互相纏繞（相位差半圈）
    else jobs.push({ from, j, m: j % mouths.length, phase });
  });
  // 細絲的數量跟著主流的總數收斂：只提 1 子時每縷多幾條才不會太單薄，提很多子時本來就是一條光河
  const extra = Math.max(0, Math.min(threads, Math.floor(MAX_STRANDS / jobs.length) - 1));
  for (const { from, j, m, phase } of jobs) {
    const to = mouths[m], other = mouths[(m + 1) % mouths.length];
    const ox = from[0] - mid[0], oz = from[2] - mid[2], ol = Math.hypot(ox, oz);
    const out = ol > 1e-6 ? spread / ol : 0;
    const lift = [from[0] + ox * out, from[1] + hover * (0.92 + rnd() * 0.16), from[2] + oz * out];
    const dx = to[0] - lift[0], dz = to[2] - lift[2], dist = Math.hypot(dx, dz) || 1e-3, ux = dx / dist, uz = dz / dist;
    // 兩縷往相反的兩側彎開，像翅膀張開再收進火炬
    const wing = Math.sign(ux * (to[2] - other[2]) - uz * (to[0] - other[0])) || 1;
    const fly = flyTime(dist) * pace, delay = j * gap;
    for (let e = 0; e <= extra; e++) {
      const off = e ? (e % 2 ? 1 : -1) * Math.ceil(e / 2) : 0;                      // 0＝主流；±1、±2…＝左右兩側的細絲
      const bend = wing * dist * 0.16 + off * dist * 0.055, high = 0.7 + dist * 0.14 + off * 0.22;
      strands.push({
        from: [...from], lift, to: [...to], mouth: m, delay: delay + 0.03 * e, rise, fly, thread: e, phase: phase + off * 0.7,
        c1: [lift[0] - ux * dist * 0.06 - uz * bend, lift[1] + high, lift[2] - uz * dist * 0.06 + ux * bend],                                 // 先往上、微微後退（蓄力）
        c2: [to[0] - ux * dist * 0.2 - uz * bend * 0.7, to[1] + 1.1 + dist * 0.1 + off * 0.12, to[2] - uz * dist * 0.2 + ux * bend * 0.7],   // 從火舌上方灌進火盆
      });
    }
    arrivals.push({ t: delay + rise + fly, mouth: m });
  }
  arrivals.sort((a, b) => a.t - b.t);
  const base = 0.5 + 0.1 * Math.min(4, n);
  mouths.forEach((_, m) => {
    const mine = arrivals.filter((a) => a.mouth === m);
    mine.forEach((a, i) => { a.k = base + 0.35 * ((i + 1) / mine.length); });
  });
  return { strands, arrivals, end: arrivals[arrivals.length - 1].t };
}
