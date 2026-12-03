// 依開場畫面期間量到的每幀時間，決定畫質等級（純邏輯，可以單元測試）。改寫自 HW06。
// 開場畫面只有天空、海和棋盤在動，比對局時輕，所以門檻抓得比 60fps 嚴一點。
export const FULL_MS = 20;      // 中位數在這以下：完整畫質
export const REDUCED_MS = 34;   // 這以下：解析度 1 倍、關陰影、粒子減量
export const MIN_SAMPLES = 30;  // 樣本太少不判斷
const THROTTLED_MS = 200;       // 分頁在背景時瀏覽器會降到約 1 秒一幀，這不代表機器慢

/** stats：stage.frameStats() 的結果 { median, n }。回傳 'full' | 'reduced' | 'lite'；量不準時回傳 null。 */
export function pickTier(stats) {
  if (!stats || !Number.isFinite(stats.median) || !(stats.n >= MIN_SAMPLES)) return null;
  if (stats.median > THROTTLED_MS) return null;
  if (stats.median <= FULL_MS) return 'full';
  if (stats.median <= REDUCED_MS) return 'reduced';
  return 'lite';
}

/** 各等級的畫質設定。pixelRatioCap 是解析度倍率上限，particles 是粒子數量倍率。 */
export function tierSettings(tier) {
  if (tier === 'lite') return { pixelRatioCap: 0.75, bloom: false, shadows: false, particles: 0.4 };
  if (tier === 'reduced') return { pixelRatioCap: 1, bloom: true, shadows: false, particles: 0.7 };
  return { pixelRatioCap: 1.5, bloom: true, shadows: true, particles: 1 };
}
