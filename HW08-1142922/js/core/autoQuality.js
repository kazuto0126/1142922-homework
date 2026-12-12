// 畫質自動調整（純邏輯，可以單元測試）。三個層次：
//   1) 一開網頁就看硬體：內顯／軟體繪製／核心或記憶體少／手機 → 直接用「流暢模式」，連開場動畫都不會卡。
//   2) 開場動畫期間量每幀時間：比硬體猜的還慢就再降（只降不升，升級要等下次開網頁）。
//   3) 對局中持續量：太慢就降解析度、很順就慢慢升回來（動態解析度，不重編著色器，不會卡一下）。
// 在作者的筆電（AMD 內顯、1080p、Windows 縮放 125%）量到：完整畫質一幀約 23ms（約 43fps），
// 解析度 0.75 倍＋關陰影約 9ms。解析度影響最大，其次是光暈（約 4ms）、陰影（約 3ms）。
export const FULL_MS = 20;      // 中位數在這以下：完整畫質
export const REDUCED_MS = 34;   // 這以下：較低解析度、關陰影
export const MIN_SAMPLES = 30;  // 樣本太少不判斷
const STUTTER_MS = 40;          // 九成位數超過這個（常常掉到 25fps 以下）就再降一級
const THROTTLED_MS = 200;       // 分頁在背景時瀏覽器會降到約 1 秒一幀，這不代表機器慢
const ORDER = ['full', 'reduced', 'smooth'];

const usable = (s, min = MIN_SAMPLES) => s && Number.isFinite(s.median) && s.n >= min && s.median <= THROTTLED_MS;

// 兩種量法的門檻：
//   frame：兩幀之間隔多久（任何瀏覽器都有，但被鎖 30fps 的省電模式、背景分頁會誤判）
//   gpu：顯示卡實際畫一幀花多久（Chrome 的 EXT_disjoint_timer_query_webgl2；不受鎖幀影響，優先用）
const LIMITS = {
  frame: { min: MIN_SAMPLES, full: FULL_MS, reduced: REDUCED_MS, stutter: STUTTER_MS, slow: 21, fast: 17.5, fastP90: 20 },
  gpu: { min: 20, full: 10, reduced: 16, stutter: 24, slow: 14, fast: 8, fastP90: 10 },
};

/** stats：{ median, p90, n }（幀間隔或顯示卡時間，kind 指定）。回傳 'full' | 'reduced' | 'smooth'；量不準時回傳 null。 */
export function pickTier(stats, kind = 'frame') {
  const L = LIMITS[kind];
  if (!usable(stats, L.min)) return null;
  let i = stats.median <= L.full ? 0 : stats.median <= L.reduced ? 1 : 2;
  if (stats.p90 > L.stutter) i = Math.min(2, i + 1);
  return ORDER[i];
}

/** 各等級的畫質設定。
 *  pixelRatioCap／minPixelRatio：解析度倍率上限與動態下限；bloomScale：光暈用幾倍解析度算；
 *  particles：粒子數量倍率；cornerFps：記分板四個角的 3D 小畫面每秒畫幾次。 */
export function tierSettings(tier) {
  if (tier === 'smooth') return { pixelRatioCap: 1, minPixelRatio: 0.5, bloom: true, bloomScale: 0.5, shadows: false, particles: 0.5, cornerFps: 30, godRays: true };
  if (tier === 'reduced') return { pixelRatioCap: 1.25, minPixelRatio: 0.65, bloom: true, bloomScale: 0.75, shadows: false, particles: 0.7, cornerFps: 60, godRays: true };
  return { pixelRatioCap: 1.5, minPixelRatio: 0.85, bloom: true, bloomScale: 1, shadows: true, particles: 1, cornerFps: 60, godRays: true };
}

/** 從 WebGL 回報的顯示晶片名稱分類：'software' | 'integrated' | 'discrete' | 'unknown' */
export function gpuClass(name = '') {
  const s = String(name).toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(s)) return 'software';
  if (/nvidia|geforce|quadro|rtx|gtx|radeon rx|radeon pro|arc\(tm\) [ab]\d|arc [ab]\d/.test(s)) return 'discrete';
  if (/intel|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|radeon \d{3}m|mali|adreno|powervr/.test(s)) return 'integrated';
  return 'unknown';
}

/** 一開網頁、還沒畫任何東西前的判斷。不知道的資訊（undefined）不算弱。 */
export function hardwareTier({ gpu = '', cores, memory, mobile = false } = {}) {
  const cls = gpuClass(gpu);
  if (cls === 'software' || cls === 'integrated') return 'smooth';
  if ((cores && cores <= 4) || (memory && memory <= 4) || mobile) return 'smooth';
  return 'full';
}

/** 取比較差（比較省）的那一級；null 當作沒意見 */
export const worstTier = (...tiers) => ORDER[Math.max(0, ...tiers.map(t => ORDER.indexOf(t)))];

const r2 = x => Math.round(x * 100) / 100;

/** 動態解析度：g = { pr（目前倍率）, ceiling（不再升回去的上限） }；lim = { cap, min }。回傳新的 g。 */
export function nextPixelRatio(g, stats, { cap, min }, kind = 'frame') {
  const L = LIMITS[kind];
  if (!usable(stats, L.min)) return g;
  if (stats.median > L.slow) {
    return { pr: Math.max(min, r2(g.pr * 0.85)), ceiling: Math.max(min, Math.min(g.ceiling, r2(g.pr * 0.97))) };
  }
  if (stats.median <= L.fast && !(stats.p90 > L.fastP90)) {
    return { pr: Math.min(cap, g.ceiling, r2(g.pr * 1.08)), ceiling: g.ceiling };
  }
  return g;
}

const valid = t => (ORDER.includes(t) ? t : null);

/** 開機（第一幀之前）用哪一級：網址 ?q= 指定優先；否則硬體判斷與上次量到的取比較省的。 */
export function bootTier({ hw, saved, override }) {
  return valid(override) || worstTier(hw, valid(saved));
}

/** 開場動畫量完後的最終等級（之後才暖機，所以這時換陰影設定不會在對局中卡）。
 *  不會比硬體判斷好；如果開場是用比較省的等級跑的，要量到很快（中位數 ≤ 12ms）才升回去。 */
export function settleTier({ hw, current, stats, gpu, override }) {
  if (valid(override)) return override;
  const [use, kind] = usable(gpu, LIMITS.gpu.min) ? [gpu, 'gpu'] : [stats, 'frame'];
  const measured = pickTier(use, kind);
  if (!measured) return current;
  let tier = worstTier(hw, measured);
  if (ORDER.indexOf(tier) < ORDER.indexOf(current) && !(use.median <= LIMITS[kind].full * 0.6)) tier = current;
  return tier;
}
