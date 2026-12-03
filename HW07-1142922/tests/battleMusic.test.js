import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { BATTLE_AUDIO, startBattleAudio } from '../js/audio/battleMusic.js';

test('開場語音與去人聲配樂的檔案都在', () => {
  for (const f of [BATTLE_AUDIO.voice, BATTLE_AUDIO.music]) {
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), `${f} 不存在`);
    assert.ok(statSync(new URL(`../${f}`, import.meta.url)).size > 10_000, `${f} 太小`);
  }
});

test('按開始對戰：先播「ポケモン、ゲットだぜー！」，播完才開始循環配樂', async () => {
  const log = [];
  let endVoice;
  const p = startBattleAudio({
    playClip: url => { log.push(['clip', url]); return new Promise(r => { endVoice = r; }); },
    setMusic: url => log.push(['music', url]),
  });
  await Promise.resolve();
  assert.deepEqual(log, [['clip', BATTLE_AUDIO.voice]], '語音播完前不能有音樂');
  endVoice();
  await p;
  assert.deepEqual(log, [['clip', BATTLE_AUDIO.voice], ['music', BATTLE_AUDIO.music]]);
});

test('語音載入失敗時仍然會開始配樂', async () => {
  const log = [];
  await startBattleAudio({ playClip: async () => { throw new Error('404'); }, setMusic: url => log.push(url) });
  assert.deepEqual(log, [BATTLE_AUDIO.music]);
});
