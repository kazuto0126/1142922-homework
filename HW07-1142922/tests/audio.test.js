import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, isUnlocked } from '../js/audio/engine.js';
import { play, SFX_NAMES } from '../js/audio/sfx.js';

test('音效比音樂大至少 4 dB', () => {
  assert.ok(20 * Math.log10(LEVELS.sfx / LEVELS.music) >= 4);
});

test('未 unlock 時 play 不拋錯，也不會發聲', () => {
  assert.equal(isUnlocked(), false);
  for (const n of SFX_NAMES) assert.doesNotThrow(() => play(n, { i: 3 }));
});

test('每個需要的音效都有定義', () => {
  const allies = ['camerupt', 'sharpedo', 'torkoal', 'wailord', 'blaziken', 'swampert', 'aggron', 'milotic'];
  const need = ['place-red', 'place-blue', 'flip-red', 'flip-blue', 'corner', 'roar-groudon', 'roar-kyogre',
    ...allies.map(a => `ally-${a}`), 'pass', 'win', 'lose', 'hover', 'start',
    'quake', 'thunder', 'whoosh', // 開場動畫：火山轟鳴、落雷、衝上天空的呼嘯
    ...[1, 2, 3, 4].flatMap(l => [`tier-red-${l}`, `tier-blue-${l}`]), 'cutin']; // 連翻等級的招式音效、最高級的切入
  assert.deepEqual([...need].sort(), [...SFX_NAMES].sort());
});

test('不存在的音效名稱會 throw（避免打錯字沒聲音）', () => {
  assert.throws(() => play('flip-green'));
});
