// 一次翻幾顆 → 演出等級（設計文件 5.4.1）。等級越高，招式名稱、畫面、音效越誇張；最高級是兩隻神獸的招牌招式。
import { RED } from './rules.js';

// 0 級沒有招式名稱（翻 1 顆就是普通翻面）
export const TIER_MOVES = {
  red: [null, '岩崩', '地震', '大地之力', '斷崖之劍'],
  blue: [null, '泡沫光線', '衝浪', '水炮', '根源波動'],
};

const LEVEL_AT = [[9, 4], [6, 3], [4, 2], [2, 1]]; // [至少翻幾顆, 等級]

/** n：這一手翻了幾顆；回傳 { level, move, n } */
export function flipTier(n, side) {
  const level = (LEVEL_AT.find(([min]) => n >= min) || [0, 0])[1];
  return { level, move: TIER_MOVES[side === RED ? 'red' : 'blue'][level], n };
}

// 翻面音沿著音階往上爬，連翻時就是一段旋律：
// 固拉多用帶異國感的佛朗明哥音階（火與大地），蓋歐卡用明亮的五聲音階（海與天空）。
const SCALES = {
  red: { base: 196, steps: [0, 1, 4, 5, 7, 8, 10] },
  blue: { base: 262, steps: [0, 2, 4, 7, 9] },
};

/** 翻第 i 顆（從 0 開始）的音高（Hz） */
export function flipNote(i, side) {
  const { base, steps } = SCALES[side === RED ? 'red' : 'blue'];
  const oct = Math.floor(i / steps.length), deg = steps[i % steps.length];
  return base * 2 ** (oct + deg / 12);
}
