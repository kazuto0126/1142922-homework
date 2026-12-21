// 忍者評價：玩家每一手的好壞、連擊、終局稱號與勝率回顧。純數值函式（不碰 DOM / three.js，可以在 node 測試）。
//
// 勝率都用「黑方（玩家）勝率」0..1。
//   prev：上一次電腦思考時算出的黑方勝率（已經假設電腦會下最佳應手）
//   next：玩家這一手下完、電腦再思考時算出的黑方勝率
// 兩者的差就是「玩家這一手比電腦預期的好或壞多少」。

export const GRADES = {
  brilliant: { text: '妙手', sub: '勝率大幅提升', color: 0xffd34d, good: true },
  good: { text: '好棋', sub: '穩穩守住形勢', color: 0x5dffb0, good: true },
  slack: { text: '緩手', sub: '讓對方喘了一口氣', color: 0xffb347, good: false },
  blunder: { text: '惡手', sub: '形勢急轉直下', color: 0xff4d5e, good: false },
};

/** 一手棋的評價：回傳 GRADES 的 key；勝率資料不足時回傳 null */
export function judgeMove(prev, next) {
  if (prev == null || next == null || !Number.isFinite(prev) || !Number.isFinite(next)) return null;
  const d = next - prev;
  if (d >= 0.02) return 'brilliant';
  if (d >= -0.03) return 'good';
  if (d >= -0.1) return 'slack';
  return 'blunder';
}

/** 連擊：連續幾手「好棋以上」。grades 依手順排列（舊 → 新） */
export function comboOf(grades) {
  let n = 0;
  for (let k = grades.length - 1; k >= 0; k--) {
    if (!grades[k] || !GRADES[grades[k]].good) break;
    n++;
  }
  return n;
}

/** 連擊里程碑：3、5、8、12…… 才放大演出 */
export const isComboMilestone = (n) => n === 3 || n === 5 || n === 8 || (n >= 12 && n % 4 === 0);

/**
 * 忍者稱號。stats: { grades: string[], won: boolean, hints: number, undos: number }
 * 準確率 = (妙手 + 好棋) / 評價過的手數；每用一次寫輪眼或逆轉扣 3%（忍者靠自己的實力）。
 */
export function ninjaRank({ grades = [], won = false, hints = 0, undos = 0 } = {}) {
  const judged = grades.filter(Boolean);
  const good = judged.filter((g) => GRADES[g].good).length;
  const raw = judged.length ? good / judged.length : 0;
  const accuracy = Math.max(0, raw - 0.03 * (hints + undos));
  let rank;
  if (won && accuracy >= 0.8) rank = { title: '火影', sub: '村子最強的忍者', tier: 4 };
  else if (accuracy >= 0.7 || won) rank = { title: '上忍', sub: '能獨當一面的精英', tier: 3 };
  else if (accuracy >= 0.5) rank = { title: '中忍', sub: '判斷力已經及格', tier: 2 };
  else rank = { title: '下忍', sub: '修行之路才剛開始', tier: 1 };
  const count = (k) => judged.filter((g) => g === k).length;
  return { ...rank, accuracy, judged: judged.length, brilliant: count('brilliant'), good: count('good'), slack: count('slack'), blunder: count('blunder') };
}

/** 勝率曲線上變動最大的一手（轉捩點）。history: [{ n, b }]，n＝手數、b＝黑方勝率 */
export function turningPoint(history) {
  let best = null;
  for (let k = 1; k < history.length; k++) {
    const d = history[k].b - history[k - 1].b;
    if (!best || Math.abs(d) > Math.abs(best.delta)) best = { n: history[k].n, delta: d, b: history[k].b };
  }
  return best && Math.abs(best.delta) >= 0.08 ? best : null;
}
