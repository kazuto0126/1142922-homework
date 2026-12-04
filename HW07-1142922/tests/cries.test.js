import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALLIES } from '../js/core/allies.js';
import { CRY_IDS, cryUrl } from '../js/audio/cries.js';

test('兩隻神獸和 8 隻同陣營寶可夢都有自己的叫聲檔', () => {
  const ids = ['groudon', 'kyogre', ...Object.values(ALLIES).flatMap(c => [c.red, c.blue])];
  assert.deepEqual([...CRY_IDS].sort(), [...ids].sort());
  for (const id of ids) {
    const url = cryUrl(id);
    assert.ok(fs.existsSync(new URL('../' + url, import.meta.url)), `${id} 缺少 ${url}`);
  }
});

test('不認得的寶可夢沒有叫聲（不會去抓不存在的檔案）', () => {
  assert.equal(cryUrl('pikachu'), null);
});

test('叫聲調小聲了，但叫的時候音樂會壓低，叫聲仍比音樂大 4 dB 以上', async () => {
  const { CRY_GAIN, CRY_DUCK } = await import('../js/audio/cries.js');
  const { LEVELS } = await import('../js/audio/engine.js');
  assert.ok(CRY_GAIN <= 0.2, '使用者第二次說太大聲：至少比 0.45 再小 7 dB');
  const db = 20 * Math.log10((LEVELS.sfx * CRY_GAIN) / (LEVELS.music * CRY_DUCK));
  assert.ok(db >= 4, `只有 ${db.toFixed(1)} dB`);
});
