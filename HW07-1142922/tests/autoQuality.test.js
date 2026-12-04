import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pickTier, tierSettings, FULL_MS, REDUCED_MS, MIN_SAMPLES,
  gpuClass, hardwareTier, worstTier, nextPixelRatio,
} from '../js/core/autoQuality.js';

test('依開場畫面量到的中位數分三級', () => {
  assert.equal(pickTier({ median: 8, p90: 10, n: 90 }), 'full');
  assert.equal(pickTier({ median: FULL_MS, p90: FULL_MS, n: 90 }), 'full');
  assert.equal(pickTier({ median: FULL_MS + 1, p90: 25, n: 90 }), 'reduced');
  assert.equal(pickTier({ median: REDUCED_MS, p90: REDUCED_MS, n: 90 }), 'reduced');
  assert.equal(pickTier({ median: REDUCED_MS + 0.1, p90: 40, n: 90 }), 'smooth');
});

test('中位數還好但常常卡（九成位數超過 40ms）也要降一級', () => {
  assert.equal(pickTier({ median: 16, p90: 45, n: 90 }), 'reduced');
  assert.equal(pickTier({ median: 25, p90: 60, n: 90 }), 'smooth');
});

test('樣本太少、沒量到、或分頁在背景被節流時不決定', () => {
  assert.equal(pickTier(null), null);
  assert.equal(pickTier({ median: NaN, n: 90 }), null);
  assert.equal(pickTier({ median: 10, n: MIN_SAMPLES - 1 }), null);
  assert.equal(pickTier({ median: 400, n: 90 }), null); // 背景分頁約 1 秒一幀，不代表機器慢
});

test('等級對應的畫質：越低越省，流暢模式關陰影、光暈半解析度、粒子減半、記分板 3D 降到 30fps', () => {
  const f = tierSettings('full'), r = tierSettings('reduced'), s = tierSettings('smooth');
  assert.equal(f.pixelRatioCap, 1.5); assert.ok(f.shadows && f.bloom && f.particles === 1 && f.bloomScale === 1);
  assert.ok(r.pixelRatioCap < f.pixelRatioCap && r.particles < 1 && r.bloom && !r.shadows);
  assert.ok(s.pixelRatioCap < r.pixelRatioCap && s.particles < r.particles && !s.shadows);
  assert.ok(s.bloom && s.bloomScale <= 0.5, '流暢模式保留光暈（畫風）但用低解析度算');
  assert.equal(s.cornerFps, 30);
  for (const t of [f, r, s]) assert.ok(t.minPixelRatio < t.pixelRatioCap, '每一級都可以再動態降解析度');
  assert.ok(s.minPixelRatio <= 0.55);
});

test('認得顯示晶片：軟體繪製、內顯、獨顯', () => {
  assert.equal(gpuClass('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'software');
  assert.equal(gpuClass('llvmpipe (LLVM 15.0.7, 256 bits)'), 'software');
  assert.equal(gpuClass('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)'), 'software');
  assert.equal(gpuClass('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('Mali-G78'), 'integrated');
  assert.equal(gpuClass('Adreno (TM) 650'), 'integrated');
  assert.equal(gpuClass('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'discrete');
  assert.equal(gpuClass('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'discrete');
  assert.equal(gpuClass('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'discrete');
  assert.equal(gpuClass('Apple M2'), 'unknown');
  assert.equal(gpuClass(''), 'unknown');
});

test('一開機就判斷：內顯、軟體繪製、核心或記憶體少、手機 → 流暢模式；獨顯 → 完整畫質', () => {
  const rtx = 'NVIDIA GeForce RTX 3060 Laptop GPU';
  assert.equal(hardwareTier({ gpu: rtx, cores: 12, memory: 16 }), 'full');
  assert.equal(hardwareTier({ gpu: 'Intel(R) UHD Graphics 620', cores: 8, memory: 8 }), 'smooth');
  assert.equal(hardwareTier({ gpu: 'SwiftShader', cores: 16, memory: 32 }), 'smooth');
  assert.equal(hardwareTier({ gpu: rtx, cores: 4, memory: 16 }), 'smooth');
  assert.equal(hardwareTier({ gpu: rtx, cores: 12, memory: 4 }), 'smooth');
  assert.equal(hardwareTier({ gpu: rtx, cores: 12, memory: 16, mobile: true }), 'smooth');
  assert.equal(hardwareTier({ gpu: '', cores: undefined, memory: undefined }), 'full', '什麼都不知道就先給完整畫質，靠實測再降');
});

test('取比較差的那一級', () => {
  assert.equal(worstTier('full', 'smooth'), 'smooth');
  assert.equal(worstTier('reduced', 'full'), 'reduced');
  assert.equal(worstTier('full', null), 'full');
  assert.equal(worstTier(null, null), 'full');
});

test('對局中動態解析度：太慢就降，降過之後不會再升回那個會卡的解析度', () => {
  const lim = { cap: 1, min: 0.5 };
  let g = { pr: 1, ceiling: 1 };
  g = nextPixelRatio(g, { median: 28, p90: 34, n: 90 }, lim);
  assert.ok(g.pr < 0.9 && g.pr >= 0.8, `降一階 ${g.pr}`);
  assert.ok(g.ceiling < 1);
  for (let i = 0; i < 20; i++) g = nextPixelRatio(g, { median: 16.7, p90: 17, n: 90 }, lim);
  assert.ok(g.pr <= g.ceiling && g.ceiling < 1, '回升但不超過會卡的解析度');
  for (let i = 0; i < 30; i++) g = nextPixelRatio(g, { median: 50, p90: 60, n: 90 }, lim);
  assert.equal(g.pr, 0.5, '最低就停在 min');
});

test('動態解析度：樣本不夠或背景分頁不動；很順時慢慢升回上限', () => {
  const lim = { cap: 1.25, min: 0.6 };
  const g = { pr: 0.8, ceiling: 1.25 };
  assert.deepEqual(nextPixelRatio(g, { median: 50, p90: 60, n: 10 }, lim), g);
  assert.deepEqual(nextPixelRatio(g, { median: 900, p90: 1000, n: 90 }, lim), g);
  let h = g;
  for (let i = 0; i < 30; i++) h = nextPixelRatio(h, { median: 8, p90: 9, n: 90 }, lim);
  assert.equal(h.pr, 1.25);
  const mid = nextPixelRatio(g, { median: 19, p90: 22, n: 90 }, lim);
  assert.equal(mid.pr, 0.8, '介於中間就不動，免得解析度一直跳');
});

test('開機時的等級：網址指定 > 硬體判斷與上次記住的取比較省的', async () => {
  const { bootTier } = await import('../js/core/autoQuality.js');
  assert.equal(bootTier({ hw: 'full', saved: null }), 'full');
  assert.equal(bootTier({ hw: 'full', saved: 'smooth' }), 'smooth', '上次量到很慢，這次開場就先用流暢模式');
  assert.equal(bootTier({ hw: 'smooth', saved: 'full' }), 'smooth');
  assert.equal(bootTier({ hw: 'smooth', saved: 'full', override: 'full' }), 'full');
  assert.equal(bootTier({ hw: 'full', saved: 'garbage' }), 'full');
});

test('開場量完之後的等級：不比硬體判斷好；從省電等級升回去要量到很快才升（避免每次開網頁來回跳）', async () => {
  const { settleTier } = await import('../js/core/autoQuality.js');
  const fast = { median: 8, p90: 10, n: 90 }, ok = { median: 16.7, p90: 18, n: 90 }, slow = { median: 40, p90: 50, n: 90 };
  assert.equal(settleTier({ hw: 'full', current: 'full', stats: slow }), 'smooth');
  assert.equal(settleTier({ hw: 'smooth', current: 'smooth', stats: fast }), 'smooth', '內顯量到很快也不升（對局特效比開場重）');
  assert.equal(settleTier({ hw: 'full', current: 'smooth', stats: ok }), 'smooth', '用流暢模式量到 60fps 不代表完整畫質也行');
  assert.equal(settleTier({ hw: 'full', current: 'smooth', stats: fast }), 'full');
  assert.equal(settleTier({ hw: 'full', current: 'full', stats: null }), 'full', '量不準就維持');
  assert.equal(settleTier({ hw: 'full', current: 'smooth', stats: null, override: 'smooth' }), 'smooth');
  assert.equal(settleTier({ hw: 'smooth', current: 'full', stats: slow, override: 'full' }), 'full', '網址指定就照指定');
});

test('有顯示卡計時（GPU 實際花多久）時用它判斷：省電模式鎖 30fps 不會被誤判成顯示卡慢', async () => {
  const { pickTier: pt, nextPixelRatio: np } = await import('../js/core/autoQuality.js');
  assert.equal(pt({ median: 5, p90: 7, n: 60 }, 'gpu'), 'full');
  assert.equal(pt({ median: 13, p90: 15, n: 60 }, 'gpu'), 'reduced');
  assert.equal(pt({ median: 20, p90: 25, n: 60 }, 'gpu'), 'smooth');
  // 幀間隔 33ms（被鎖 30fps）但顯示卡只花 5ms：不降解析度
  const g = { pr: 1, ceiling: 1 }, lim = { cap: 1, min: 0.5 };
  assert.equal(np(g, { median: 5, p90: 6, n: 60 }, lim, 'gpu').pr, 1);
  assert.ok(np(g, { median: 18, p90: 20, n: 60 }, lim, 'gpu').pr < 1, '顯示卡一幀要 18ms 就降');
  const low = { pr: 0.6, ceiling: 1 };
  assert.ok(np(low, { median: 6, p90: 7, n: 60 }, lim, 'gpu').pr > 0.6, '顯示卡很閒就升回來');
  assert.equal(np(low, { median: 11, p90: 12, n: 60 }, lim, 'gpu').pr, 0.6, '中間不動');
});

test('開場量完：有顯示卡計時就用它', async () => {
  const { settleTier } = await import('../js/core/autoQuality.js');
  assert.equal(settleTier({ hw: 'full', current: 'full', stats: { median: 33.3, p90: 34, n: 90 }, gpu: { median: 4, p90: 5, n: 60 } }), 'full', '被鎖 30fps 但顯示卡很閒：維持完整畫質');
  assert.equal(settleTier({ hw: 'full', current: 'full', stats: { median: 16.7, p90: 17, n: 90 }, gpu: { median: 22, p90: 25, n: 60 } }), 'smooth');
});

test('顯示卡計時只要 20 個樣本就能判斷（每兩幀量一次，約 0.7 秒）', async () => {
  const { nextPixelRatio: np } = await import('../js/core/autoQuality.js');
  const lim = { cap: 1, min: 0.5 };
  assert.ok(np({ pr: 1, ceiling: 1 }, { median: 20, p90: 22, n: 20 }, lim, 'gpu').pr < 1);
  assert.equal(np({ pr: 1, ceiling: 1 }, { median: 20, p90: 22, n: 19 }, lim, 'gpu').pr, 1);
});
