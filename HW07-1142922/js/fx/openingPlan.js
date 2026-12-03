// 開場動畫的分鏡時間表（純資料，可以單元測試）。參考影片開頭兩隻神獸登場的節奏，見 設計文件.md 5.11。
export const SHOTS = [
  { id: 'groudon', start: 0, end: 3.6 },  // 火山口岩漿噴發，固拉多升起怒吼
  { id: 'kyogre', start: 3.6, end: 7.2 }, // 兩根水龍捲間落雷，蓋歐卡破海而出飛向鏡頭
  { id: 'pillar', start: 7.2, end: 9.8 }, // 天空之柱上空捲起暴風漩渦
];
export const TOTAL = SHOTS.at(-1).end;

/** 時間 t（秒）正在播哪個鏡頭，k 是這個鏡頭內的進度 0～1；不在範圍內回傳 null。 */
export function shotAt(t) {
  if (t < 0 || t > TOTAL) return null;
  const s = SHOTS.find(x => t < x.end) || SHOTS.at(-1);
  return { id: s.id, k: (t - s.start) / (s.end - s.start) };
}
