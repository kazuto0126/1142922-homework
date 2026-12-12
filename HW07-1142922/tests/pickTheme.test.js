import test from 'node:test';
import assert from 'node:assert/strict';
import { themeBar, THEME } from '../js/audio/pickTheme.js';

const D_HARMONIC_MINOR = new Set([2, 4, 5, 7, 9, 10, 0, 1]); // D E F G A B♭ C C♯（音名 mod 12）
const total = (evs, voice) => evs.filter(e => e.voice === voice).reduce((s, e) => s + e.gain, 0);

test('四小節一個循環', () => {
  for (let b = 0; b < 4; b++) assert.deepEqual(themeBar(b + THEME.bars, 0), themeBar(b, 0));
  assert.equal(THEME.bars, 4);
});

test('所有有音高的音都在 D 和聲小調裡', () => {
  for (let b = 0; b < THEME.bars; b++) for (const lean of [-1, 0, 1])
    for (const e of themeBar(b, lean)) if (e.midi != null)
      assert.ok(D_HARMONIC_MINOR.has(e.midi % 12), `第 ${b} 小節 ${e.voice} 的 ${e.midi} 不在調內`);
});

test('每小節第一拍都有大鼓，事件都落在小節內', () => {
  for (let b = 0; b < THEME.bars; b++) {
    const evs = themeBar(b, 0);
    assert.ok(evs.some(e => e.voice === 'drum' && e.step === 0));
    for (const e of evs) assert.ok(e.step >= 0 && e.step < THEME.steps && e.gain > 0);
  }
});

test('滑到固拉多：鼓和銅管變重；滑到蓋歐卡：琶音和鐘聲變亮', () => {
  let n = [], r = [], bl = [];
  for (let b = 0; b < THEME.bars; b++) { n.push(...themeBar(b, 0)); r.push(...themeBar(b, 1)); bl.push(...themeBar(b, -1)); }
  assert.ok(total(r, 'drum') > total(n, 'drum') * 1.3);
  assert.ok(total(r, 'brass') > total(n, 'brass'));
  assert.ok(total(bl, 'arp') > total(n, 'arp') * 1.3);
  assert.ok(total(bl, 'bell') > total(n, 'bell'));
  assert.ok(total(r, 'arp') <= total(n, 'arp') && total(bl, 'drum') <= total(n, 'drum'), '另一邊要退後');
});
