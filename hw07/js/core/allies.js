// 佔角時登場的同陣營寶可夢（設計文件 5.7.1），以及「這一手要不要召喚」的規則。
import { RED } from './rules.js';

export const ALLIES = {
  0: { red: 'camerupt', blue: 'sharpedo' },  // 左上 A1
  7: { red: 'torkoal', blue: 'wailord' },    // 右上 H1
  56: { red: 'blaziken', blue: 'swampert' }, // 左下 A8
  63: { red: 'aggron', blue: 'milotic' },    // 右下 H8
};

export const ALLY_NAMES = {
  camerupt: '熔岩駱駝', sharpedo: '巨牙鯊', torkoal: '煤炭龜', wailord: '吼鯨王',
  blaziken: '火焰雞', swampert: '巨沼怪', aggron: '波士可多拉', milotic: '美納斯',
};

export const ALLY_MOVES = {
  camerupt: '噴火', sharpedo: '咬碎', torkoal: '濃煙', wailord: '潮旋',
  blaziken: '火焰踢', swampert: '濁流', aggron: '鐵頭', milotic: '水之波動',
};

export const allyFor = (cornerIdx, side) => ALLIES[cornerIdx][side === RED ? 'red' : 'blue'];

/**
 * res：game.play() 的結果；recent：最近幾手的召喚原因（舊→新，沒有召喚是 null）。
 * 佔角：主角＋該角的同陣營寶可夢，永遠完整演出（每個角只會發生一次）。
 * 一次翻很多顆：只召喚主角；最近 3 手內已經因為同樣原因召喚過，就用短版。
 */
export function summonPlan(res, recent) {
  if (res.corner) return { legend: true, ally: allyFor(res.idx, res.side), reason: 'corner', short: false };
  if (res.bigFlip) return { legend: true, ally: null, reason: 'big', short: recent.slice(-3).includes('big') };
  return { legend: false, ally: null, reason: null, short: false };
}
