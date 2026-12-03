// 對戰配樂：開場（開機、入場動畫、標題）都沒有音樂；按下「開始對戰」才喊出
// 「ポケモン、ゲットだぜー！」（取自《めざせポケモンマスター》開頭），喊完接上這首歌的去人聲版本循環播放。
import { playClip, setMusic } from './engine.js';

export const BATTLE_AUDIO = {
  voice: 'assets/audio/pokemon-get.mp3',          // 走音效軌（比音樂大聲）
  music: 'assets/audio/mezase-instrumental.mp3',  // 走音樂軌，循環
};

let started = false;

/** 只會開始一次（重新開始一局不會再喊一次，音樂持續播）。deps 可注入以便測試。 */
export async function startBattleAudio(deps = { playClip, setMusic }) {
  if (deps.playClip === playClip) { if (started) return; started = true; }
  try { await deps.playClip(BATTLE_AUDIO.voice); } catch { /* 語音失敗就直接進音樂 */ }
  deps.setMusic(BATTLE_AUDIO.music);
}
