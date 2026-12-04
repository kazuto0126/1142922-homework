// 一次翻很多顆時「棋盤震動、整盤棋子被震飛」的排程（純計算，畫面在 discs.js／flipFx.js）。
// 震波從落子點往外傳：越近越早飛、飛得越高；棋子被往外推、在空中翻滾整圈後落回原位（顏色不變）。
// 使用者要的是「所有棋子被震飛起來」，所以 2 級（翻 4 顆）就開始，3、4 級飛到好幾格高。
export const QUAKE_LEVEL = 2;
const WAVE_MS_PER_CELL = 55; // 震波每走一格要多久
const PEAK = { 2: 0.95, 3: 2.1, 4: 3.4 }; // 落子點旁邊飛多高（格）
const FALLOFF = { 2: 0.05, 3: 0.06, 4: 0.055 }; // 每遠一格少飛多少比例

/** cells：盤上有棋子的格子；pos(i)→{x,z}；at：落子點 {x,z}。
 *  回傳 [{ idx, delay(ms), h（最高幾格）, dur（秒）, spins（翻滾幾圈）, dx, dz（被推的方向）, push（推多遠） }] */
export function hopPlan(cells, pos, at, level) {
  if (level < QUAKE_LEVEL) return [];
  const lv = Math.min(level, 4), peak = PEAK[lv];
  return cells.map(idx => {
    const p = pos(idx), ox = p.x - at.x, oz = p.z - at.z, d = Math.hypot(ox, oz);
    const near = 1 - Math.min(d, 10) * FALLOFF[lv];
    const h = peak * near * (0.9 + Math.random() * 0.2);
    return {
      idx, h,
      delay: d * WAVE_MS_PER_CELL,
      dur: 0.5 + Math.sqrt(h) * 0.38, // 飛越高、在空中越久
      spins: lv < 3 ? 0 : lv === 4 && d < 3 ? 2 : 1,
      dx: d > 1e-6 ? ox / d : 0, dz: d > 1e-6 ? oz / d : 0,
      push: d > 1e-6 ? 0.35 * near * (lv - 1) / 3 : 0,
    };
  });
}

/** k：0～1 的進度 → 高度倍率（主跳一次，落地後再小彈一次）。 */
export function hopHeight(k) {
  if (k <= 0 || k >= 1) return 0;
  return k < 0.65 ? Math.sin((Math.PI * k) / 0.65) : 0.25 * Math.sin((Math.PI * (k - 0.65)) / 0.35);
}

/** k → 翻滾進度 0～1：主跳期間轉完（前後慢、中間快），落地時剛好轉完整圈。 */
export function hopSpin(k) {
  if (k <= 0) return 0;
  if (k >= 0.65) return 1;
  const u = k / 0.65;
  return u * u * (3 - 2 * u);
}
