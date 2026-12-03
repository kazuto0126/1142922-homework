// 音訊引擎：使用者第一次點擊時才建立 AudioContext（瀏覽器規定）。
// 兩條音軌：音效（sfxBus）比音樂（musicBus）大 —— 照之前的規定，音效不能被音樂蓋過。
export const LEVELS = { music: 0.35, sfx: 0.9 };

let ctx = null, master = null, sfxBus = null, musicBus = null, musicEl = null, musicSrc = null;
const muted = { music: false, sfx: false };

export const isUnlocked = () => !!ctx;
export const getCtx = () => ctx;
export const getSfxBus = () => sfxBus;

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = 0.9;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = LEVELS.sfx; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = LEVELS.music; musicBus.connect(master);
  if (musicEl) attachMusic();
  return ctx;
}

function attachMusic() {
  if (!ctx || !musicEl || musicSrc) return;
  musicSrc = ctx.createMediaElementSource(musicEl);
  musicSrc.connect(musicBus);
  if (!muted.music) musicEl.play().catch(() => {});
}

/** 背景音樂接口：之後放入音樂檔就能用；傳 null 停止。 */
export function setMusic(url) {
  if (musicEl) { musicEl.pause(); musicEl = null; if (musicSrc) { musicSrc.disconnect(); musicSrc = null; } }
  if (!url || typeof Audio === 'undefined') return;
  musicEl = new Audio(url);
  musicEl.loop = true;
  attachMusic();
}

/** 在音效軌上播一段音檔（例如開場語音），播完才 resolve。還沒 unlock 就直接 resolve。 */
const clips = new Map(); // url → 解碼好的 AudioBuffer（Promise），同一個檔只抓、只解碼一次
export function preloadClip(url) {
  if (!ctx) return Promise.resolve(null);
  if (!clips.has(url)) {
    const p = fetch(url).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b));
    p.catch(() => clips.delete(url));
    clips.set(url, p);
  }
  return clips.get(url);
}

export async function playClip(url, gain = 1) {
  if (!ctx) return;
  const buf = await preloadClip(url);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  if (gain === 1) src.connect(sfxBus);
  else { const g = ctx.createGain(); g.gain.value = gain; src.connect(g).connect(sfxBus); }
  await new Promise(r => { src.onended = r; src.start(); });
}

export const getMusicEl = () => musicEl;

/** 召喚演出時暫時把音樂壓低。 */
export function duck(seconds = 2, to = 0.35) {
  if (!ctx) return;
  const g = musicBus.gain, now = ctx.currentTime, base = muted.music ? 0 : LEVELS.music;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(base * to, now, 0.08);
  g.setTargetAtTime(base, now + seconds, 0.4);
}

export function setMuted(m) {
  Object.assign(muted, m);
  if (!ctx) return;
  sfxBus.gain.setTargetAtTime(muted.sfx ? 0 : LEVELS.sfx, ctx.currentTime, 0.05);
  musicBus.gain.setTargetAtTime(muted.music ? 0 : LEVELS.music, ctx.currentTime, 0.05);
  if (musicEl) { if (muted.music) musicEl.pause(); else musicEl.play().catch(() => {}); }
}
export const getMuted = () => ({ ...muted });
