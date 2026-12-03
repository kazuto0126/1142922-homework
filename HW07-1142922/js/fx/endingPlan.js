// 結局演出的時間表與幾何（純資料／純函式，可以單元測試）。時間單位：秒。
export const BOARD_TOP = 0;
export const OCEAN_Y = -1.6;
export const VOLCANO = [-34, 11.8, -26]; // 大火山的火山口（和 opening.js、cornerStrike.js 同一個位置）

/** 蓋歐卡贏「始源之海」：暴風雨 → 蓋歐卡升起 → 巨浪橫掃 → 海面漲過棋盤、紅棋子漂走 → 火山被淹熄 → 怒吼 */
export const SEA = { storm: 0, kyogre: 0.6, wave: 1.4, rise: 2.0, drown: 3.4, roar: 5.2, end: 7.6, hold: 9.0 };
/** 固拉多贏「始源之地」：烈日＋地震 → 火山噴發 → 固拉多升起 → 流星火雨 → 熔岩海擴散、海水蒸發 → 藍棋子燒毀沉沒 → 怒吼 */
export const LAND = { sun: 0, erupt: 0.5, groudon: 0.9, meteors: 1.6, spread: 2.0, burn: 4.6, roar: 5.4, end: 7.6, hold: 9.0 };

const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = k => k * k * (3 - 2 * k);

/** 海面高度：從原位一路漲到淹過棋盤 0.7（只漲不退） */
export function floodLevel(t) {
  const k = smooth(clamp01((t - SEA.rise) / (SEA.end - 1 - SEA.rise)));
  return OCEAN_Y + (BOARD_TOP + 0.7 - OCEAN_Y) * k;
}

/** 熔岩海的半徑（從火山口往外擴散），開始燒棋子時已經漫過棋盤 */
export function lavaRadius(t) {
  if (t < LAND.spread) return 0;
  return 95 * Math.pow(clamp01((t - LAND.spread) / (LAND.end - LAND.spread)), 0.8);
}

/** 燒棋子的順序：離火山近的先燒（熔岩是從那邊漫過來的） */
export function burnOrder(cells, pos) {
  const d = i => { const p = pos(i); return Math.hypot(p[0] - VOLCANO[0], p[2] - VOLCANO[2]); };
  return [...cells].sort((a, b) => d(a) - d(b));
}

/** 這一手是不是「最後一擊」（下完對局就結束） */
export const isFinalMove = game => !!game.over;
