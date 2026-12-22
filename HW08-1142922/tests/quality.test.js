import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierSettings, gpuClass, hardwareTier, bootTier, pixelRatioCap, startPixelRatio, calibrate, nextPixelRatio, TARGET_MS, FLOOR } from '../js/core/autoQuality.js';

const LAPTOP = { dpr: 1.25, width: 1536, height: 730 };   // 1080p、Windows 縮放 125%

test('light shafts on every tier (cheap enough; the resolution governor backs off if a GPU struggles)', () => {
  for (const t of ['full', 'reduced', 'smooth']) assert.equal(tierSettings(t).godRays, true);
});

test('GPU names from real browsers', () => {
  const names = {
    integrated: ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0), or similar', 'ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)'],
    discrete: ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar', 'ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)'],
    software: ['ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)'],
    // Firefox 把所有新的 AMD 顯示卡（包含內顯）都寫成這個，不能當成獨立顯示卡
    unknown: ['ANGLE (AMD, Radeon R9 200 Series Direct3D11 vs_5_0 ps_5_0), or similar', 'Apple GPU', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', ''],
  };
  for (const [cls, list] of Object.entries(names)) for (const n of list) assert.equal(gpuClass(n), cls, n);
});

test('boot tier: strong GPUs get everything, unknown ones the middle, weak machines the smooth tier', () => {
  assert.equal(hardwareTier({ gpu: 'NVIDIA GeForce RTX 3060', cores: 12, memory: 8 }), 'full');
  assert.equal(hardwareTier({ gpu: 'Apple GPU', cores: 8 }), 'reduced');
  assert.equal(hardwareTier({ gpu: 'AMD Radeon(TM) Graphics', cores: 12, memory: 8 }), 'smooth');
  assert.equal(hardwareTier({ gpu: 'NVIDIA GeForce GTX 750', cores: 4, memory: 8 }), 'smooth');
  assert.equal(bootTier({ hw: 'smooth', override: 'full' }), 'full');
  assert.equal(bootTier({ hw: 'smooth', override: 'nonsense' }), 'smooth');
});

test('resolution cap follows the window: native on the laptop, limited on a 4K monitor', () => {
  assert.equal(pixelRatioCap('smooth', LAPTOP), 1.25);
  assert.equal(startPixelRatio('smooth', LAPTOP), 1);
  const uhd = { dpr: 1.5, width: 2560, height: 1300 };
  for (const t of ['smooth', 'reduced', 'full']) {
    const pr = startPixelRatio(t, uhd);
    assert.ok(pr * pr * uhd.width * uhd.height <= tierSettings(t).maxPixels * 1.03, `${t} ${pr}`);
    assert.ok(pr >= FLOOR);
  }
  assert.equal(pixelRatioCap('full', { dpr: 1, width: 1920, height: 950 }), 1);   // 不超過螢幕本身的解析度
});

/** 假的電腦：畫一幀的時間＝固定的部分＋跟像素數成正比的部分；設定省一級就快一些 */
function machine({ base, perMp, win, tier0 = 'full' }) {
  const cost = { full: 1.6, reduced: 1.15, smooth: 1 }, capOf = (t) => pixelRatioCap(t, win);
  const time = (tier, pr) => base + perMp * cost[tier] * pr * pr * win.width * win.height / 1e6;
  let s = { tier: tier0, pr: startPixelRatio(tier0, win) }, rounds = 0;
  for (; rounds < 5; rounds++) { const n = calibrate({ ...s, ms: time(s.tier, s.pr), capOf }); s = { tier: n.tier, pr: n.pr }; if (n.done) break; }
  return { ...s, ms: time(s.tier, s.pr), rounds };
}

test('calibration behind the cover lands on a frame time with headroom', () => {
  const strong = machine({ base: 0.6, perMp: 1.2, win: { dpr: 1, width: 1920, height: 950 } });
  assert.deepEqual([strong.tier, strong.pr], ['full', 1]);
  const laptop = machine({ base: 1.5, perMp: 5, win: LAPTOP, tier0: 'smooth' });
  assert.ok(laptop.pr > 1 && laptop.pr <= 1.25 && laptop.ms <= TARGET_MS.gpu * 1.15, JSON.stringify(laptop));
  const weakDiscrete = machine({ base: 3, perMp: 9, win: { dpr: 1, width: 1920, height: 950 } });   // 舊的入門獨顯：完整畫質跑不動
  assert.equal(weakDiscrete.tier, 'smooth');
  assert.ok(weakDiscrete.ms <= TARGET_MS.gpu * 1.25, JSON.stringify(weakDiscrete));
  const hopeless = machine({ base: 20, perMp: 60, win: LAPTOP, tier0: 'smooth' });
  assert.equal(hopeless.pr, FLOOR);
  for (const m of [strong, laptop, weakDiscrete, hopeless]) assert.ok(m.rounds < 5, JSON.stringify(m));
});

test('governor: drops when slow, climbs back only in calm moments and never oscillates', () => {
  const st = (median, p90 = median) => ({ median, p90, n: 60 }), lim = { cap: 1.25, calm: true };
  const slow = nextPixelRatio({ pr: 1, ceiling: 1.25 }, st(18), lim, 'gpu');
  assert.deepEqual(slow, { pr: 0.85, ceiling: 0.85 });
  // 剛降下來：很順也不會馬上升回去，要慢慢放寬
  let g = slow, ticks = 0;
  while (g.pr === 0.85 && ticks < 100) { g = nextPixelRatio(g, st(6), lim, 'gpu'); ticks++; }
  assert.ok(ticks >= 4 && ticks < 20, `${ticks}`);
  assert.ok(g.pr <= 0.92);
  assert.equal(nextPixelRatio({ pr: 0.85, ceiling: 1 }, st(6), { ...lim, calm: false }, 'gpu').pr, 0.85);   // 特效播到一半不變
  assert.equal(nextPixelRatio({ pr: 1, ceiling: 1 }, st(11), lim, 'gpu').pr, 1);
  // 沒有計時器的瀏覽器：60fps 看不出餘裕，不超過量好的上限
  g = { pr: 0.9, ceiling: 0.9 }; for (let i = 0; i < 50; i++) g = nextPixelRatio(g, st(16.7), lim, 'frame');
  assert.equal(g.pr, 0.9);
  assert.deepEqual(nextPixelRatio(g, st(1000), lim, 'frame'), g);   // 背景分頁不算慢
  assert.deepEqual(nextPixelRatio(g, { median: 40, p90: 50, n: 5 }, lim, 'frame'), g);   // 樣本太少不判斷
});
