// 一次翻很多顆時「棋盤震動、整盤棋子跳起來」的排程（純計算，畫面在 discs.js／flipFx.js）。
// 跳動從落子點像波一樣往外傳：越近越早跳、跳得越高；4 級（斷崖之劍／根源波動）跳得更猛。
export const QUAKE_LEVEL = 3;
const WAVE_MS_PER_CELL = 45; // 震波每走一格要多久
const PEAK = { 3: 0.55, 4: 0.95 };

/** cells：盤上有棋子的格子；pos(i)→{x,z}；at：落子點 {x,z}。回傳 [{ idx, delay(ms), h }] */
export function hopPlan(cells, pos, at, level) {
  if (level < QUAKE_LEVEL) return [];
  const peak = PEAK[Math.min(level, 4)];
  return cells.map(idx => {
    const p = pos(idx), d = Math.hypot(p.x - at.x, p.z - at.z);
    return { idx, delay: d * WAVE_MS_PER_CELL, h: peak * (1 - Math.min(d, 10) * 0.06) };
  });
}

/** k：0～1 的進度 → 高度倍率（主跳一次，落地後再小彈一次）。 */
export function hopHeight(k) {
  if (k <= 0 || k >= 1) return 0;
  return k < 0.65 ? Math.sin((Math.PI * k) / 0.65) : 0.25 * Math.sin((Math.PI * (k - 0.65)) / 0.35);
}
