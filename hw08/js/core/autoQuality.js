// 畫質自動調整（純邏輯，可以單元測試）。目標只有一個：任何電腦都要順。
//   1) 一開網頁先看硬體：內顯／軟體繪製／核心或記憶體少 → 「流暢」；認不出型號 → 中間那一級；獨立顯示卡 → 完整。
//      解析度倍率再依視窗大小設上限（4K 螢幕配內顯時，照原尺寸畫一定會卡）。
//   2) 封面蓋住 3D 畫面的那一兩秒，拿對局的鏡頭試畫幾幀，量顯示卡花幾毫秒，一次調到合適的解析度；
//      降到底還是太慢就換省一級的設定。所以開場動畫的第一秒就是順的，對局中也很少需要再調。
//   3) 對局中持續量：太慢就降；很順、而且畫面上沒有特效在播時，才慢慢升回來。
// 在作者的筆電（AMD 內顯、1080p、Windows 縮放 125%）量到：完整畫質一幀約 23ms（約 43fps），
// 解析度 0.75 倍＋關陰影約 9ms。解析度影響最大，其次是光暈（約 4ms）、陰影（約 3ms）。
const ORDER = ['full', 'reduced', 'smooth'];
export const FLOOR = 0.5;         // 解析度倍率最低降到這裡，再低就糊了
const THROTTLED_MS = 200;         // 分頁在背景時瀏覽器會降到約 1 秒一幀，這不代表機器慢

// 兩種量法的門檻：
//   frame：兩幀之間隔多久（任何瀏覽器都有，但看不出還剩多少餘裕：畫得再快也是 16.7ms）
//   gpu：顯示卡實際畫一幀花多久（Chrome、Edge 的 EXT_disjoint_timer_query_webgl2；優先用）
const LIMITS = {
  frame: { min: 30, slow: 21, fast: 17.5, fastP90: 20 },
  gpu: { min: 20, slow: 14, fast: 8, fastP90: 10 },
};
/** 試畫時的目標：一幀 16.7ms，特效最多的瞬間約是平常的 1.7 倍，所以平常要在 9ms 左右。
 *  沒有計時器的瀏覽器只能「畫完等它好」，量到的時間還包含送指令，放寬一點。 */
export const TARGET_MS = { gpu: 9, sync: 12 };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r2 = (x) => Math.round(x * 100) / 100;

/** 各等級的畫質設定。
 *  pixelRatioCap：解析度倍率上限；maxPixels：實際最多畫幾個像素；minPixelRatio：試畫時降到比這個還低就換省一級；
 *  bloomScale：光暈用幾倍解析度算；particles：粒子數量倍率。 */
export function tierSettings(tier) {
  if (tier === 'smooth') return { pixelRatioCap: 1.25, maxPixels: 2.1e6, minPixelRatio: FLOOR, bloom: true, bloomScale: 0.5, shadows: false, particles: 0.5, godRays: true };
  if (tier === 'reduced') return { pixelRatioCap: 1.25, maxPixels: 2.6e6, minPixelRatio: 0.65, bloom: true, bloomScale: 0.75, shadows: false, particles: 0.7, godRays: true };
  return { pixelRatioCap: 1.5, maxPixels: 3.7e6, minPixelRatio: 0.85, bloom: true, bloomScale: 1, shadows: true, particles: 1, godRays: true };
}

/** 從 WebGL 回報的顯示晶片名稱分類：'software' | 'integrated' | 'discrete' | 'unknown'
 *  （Firefox 會把型號改寫成「…, or similar」：所有新的 AMD 顯示卡，包含內顯，都叫 Radeon R9 200 Series） */
export function gpuClass(name = '') {
  const s = String(name).toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(s)) return 'software';
  if (/radeon.*or similar/.test(s)) return 'unknown';
  if (/nvidia|geforce|quadro|rtx|gtx|radeon rx|radeon pro|arc\(tm\) [ab]\d|arc [ab]\d/.test(s)) return 'discrete';
  if (/intel|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|radeon \d{3}m|mali|adreno|powervr/.test(s)) return 'integrated';
  return 'unknown';
}

/** 一開網頁、還沒畫任何東西前的判斷。不知道的資訊（undefined）不算弱。 */
export function hardwareTier({ gpu = '', cores, memory, mobile = false } = {}) {
  const cls = gpuClass(gpu);
  if (cls === 'software' || cls === 'integrated') return 'smooth';
  if ((cores && cores <= 4) || (memory && memory <= 4) || mobile) return 'smooth';
  return cls === 'discrete' ? 'full' : 'reduced';
}

/** 開機（第一幀之前）用哪一級：網址 ?q= 指定優先，否則看硬體。 */
export const bootTier = ({ hw, override }) => (ORDER.includes(override) ? override : hw);

/** 這一級在這個視窗大小下，解析度倍率的上限（不超過螢幕本身） */
export function pixelRatioCap(tier, { dpr = 1, width, height }) {
  const s = tierSettings(tier);
  return Math.max(FLOOR, r2(Math.min(dpr, s.pixelRatioCap, Math.sqrt(s.maxPixels / Math.max(1, width * height)))));
}
/** 還沒量之前的解析度倍率：流暢等級先給 1，量過覺得夠快再升 */
export const startPixelRatio = (tier, win) => Math.min(pixelRatioCap(tier, win), tier === 'full' ? Infinity : 1);

/**
 * 封面試畫一輪之後的下一步。ms：在 { tier, pr } 下畫一幀的時間；kind：'gpu' | 'sync'；capOf(tier)：那一級的解析度上限。
 * 回傳 { tier, pr, done }：done＝已經合適，不用再試。
 */
export function calibrate({ tier, pr, ms, kind = 'gpu', capOf }) {
  const want = pr * Math.sqrt(TARGET_MS[kind] / Math.max(0.1, ms));   // 花的時間大致跟像素數成正比
  if (want < tierSettings(tier).minPixelRatio && tier !== 'smooth') {
    const next = ORDER[ORDER.indexOf(tier) + 1];
    return { tier: next, pr: r2(clamp(want, tierSettings(next).minPixelRatio, capOf(next))), done: false };
  }
  const to = r2(clamp(want, FLOOR, capOf(tier)));
  return { tier, pr: to, done: Math.abs(to / pr - 1) < 0.07 };
}

/**
 * 對局中的動態解析度。g = { pr（目前倍率）, ceiling（升回去的上限） }；cap：這個視窗大小的上限。回傳新的 g。
 * calm：畫面上沒有特效在播（只有這時候才升，免得特效播到一半畫面忽然變清楚）。
 * 降過之後上限也跟著降；有計時器時很順就慢慢放寬，沒有計時器（看不出餘裕）就不再放寬。
 */
export function nextPixelRatio(g, stats, { cap, min = FLOOR, calm = true }, kind = 'frame') {
  const L = LIMITS[kind];
  if (!stats || !Number.isFinite(stats.median) || stats.n < L.min || stats.median > THROTTLED_MS) return g;
  if (stats.median > L.slow) {
    const pr = Math.max(min, r2(g.pr * 0.85));
    return { pr, ceiling: pr };
  }
  if (stats.median > L.fast || stats.p90 > L.fastP90) return g;
  const ceiling = kind === 'gpu' ? Math.min(cap, r2(g.ceiling + 0.01)) : g.ceiling;
  const to = Math.min(cap, ceiling, r2(g.pr * 1.08));
  return { pr: calm && to >= g.pr * 1.05 ? to : g.pr, ceiling };   // 一次至少升 5%，不要一直微調
}
