// 寶可夢的叫聲（取自 Pokémon Showdown 的 cries，作業自用）：登場那一刻播放，走音效那一路（比音樂大）。
import { playClip, preloadClip, duck } from './engine.js';

/** 叫聲音量（相對音效軌）：使用者覺得原本太大聲。叫的時候音樂一定壓低，所以仍比音樂大 4 dB 以上。 */
export const CRY_GAIN = 0.45;

export const CRY_IDS = ['groudon', 'kyogre', 'camerupt', 'sharpedo', 'torkoal', 'wailord', 'blaziken', 'swampert', 'aggron', 'milotic'];

export const cryUrl = id => (CRY_IDS.includes(id) ? `assets/audio/cries/${id}.mp3` : null);

/** 解鎖音訊後先把叫聲解碼好，登場時才不會慢半拍。 */
export const preloadCries = () => Promise.all(CRY_IDS.map(id => preloadClip(cryUrl(id)).catch(() => {})));

/** 播放叫聲（不等它播完）。 */
export function cry(id) {
  const url = cryUrl(id);
  if (!url) return;
  duck(2.2);
  playClip(url, CRY_GAIN).catch(() => {});
}
