// 開場動畫的分鏡時間表（純資料，可以單元測試）。參考影片開頭兩隻神獸登場的節奏，見 設計文件.md 5.11。
export const SHOTS = [
  { id: 'groudon', start: 0, end: 4.6 },  // 貼著山坡衝向火山口 → 噴發 → 固拉多升起（Emerge 2.4s 完整播完）→ 怒吼急推特寫
  { id: 'kyogre', start: 4.6, end: 8.8 }, // 貼海面衝刺 → 蓋歐卡破海（Breach 1.6s）→ 滑翔從頭頂掠過 → 衝上天空
  { id: 'pillar', start: 8.8, end: 11.6 }, // 從塔底仰拍升到塔頂，暴風漩渦與翠綠閃光，拉回標題
];
export const TOTAL = SHOTS.at(-1).end;

/** 時間 t（秒）正在播哪個鏡頭，k 是這個鏡頭內的進度 0～1；不在範圍內回傳 null。 */
export function shotAt(t) {
  if (t < 0 || t > TOTAL) return null;
  const s = SHOTS.find(x => t < x.end) || SHOTS.at(-1);
  return { id: s.id, k: (t - s.start) / (s.end - s.start) };
}
