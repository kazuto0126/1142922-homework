// 音訊引擎（規格書 AUDIO_AND_VOICE_SPEC §5）。
// 匯流排：master（壓縮器防破音）← music／sfx／voice／ambience。
// 音檔只載入 assets/audio/manifest.json 列出的檔案；沒有的音效改用 synth.js 程序化合成，人聲沒有就不出聲（不用 TTS）。

// 伴奏音檔本身偏小聲（約 −20 LUFS、峰值 −11 dBFS），音樂匯流排給到 1.0 才不會被音效蓋過
export const LEVELS = { music: 1.0, sfx: 1.0, voice: 0.9, ambience: 0.35 };
export const DUCK = { voice: 0.2, tier3: 0.3, stone: 0.3 };

const AUDIO_BASE = new URL('../../assets/audio/', import.meta.url);
let ctx = null, master = null;
const bus = {};
const vol = { music: 1, sfx: 1, voice: 1, muted: false };
let manifest = { files: [], loops: {} };
const buffers = new Map();
let ambDuck = null, musicDuck = null;
let musicSrc = null, ambienceSrc = null, voiceSrc = null;
const lastVoice = new Map();

try { Object.assign(vol, JSON.parse(localStorage.getItem('hw08-audio') || '{}')); } catch { /* 私密模式 */ }

export const getCtx = () => ctx;
export const getBus = (name) => bus[name];
export const getVolumes = () => ({ ...vol });

/** 頁面載入後的空檔先建立（暫停狀態），點擊時只要 resume */
export function prepare() {
  if (ctx) return ctx;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  master = ctx.createGain(); master.connect(comp).connect(ctx.destination);
  for (const k of Object.keys(LEVELS)) { bus[k] = ctx.createGain(); bus[k].connect(master); }
  // 環境音（雨、瀑布）多一級閃避用的增益：每次有音效時短暫讓開
  ambDuck = ctx.createGain(); bus.ambience.disconnect(); bus.ambience.connect(ambDuck).connect(master);
  // 音樂也多一級：棋子落下／提子的音效出來時短暫讓開（和台詞的 duck 各自獨立、相乘，不會互相打斷）
  musicDuck = ctx.createGain(); bus.music.disconnect(); bus.music.connect(musicDuck).connect(master);
  applyVolumes();
  fetch(new URL('manifest.json', AUDIO_BASE)).then((r) => (r.ok ? r.json() : null)).then((m) => { if (m) manifest = m; }).catch(() => {});
  return ctx;
}

export function unlock() {
  prepare();
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function target(k) {
  if (vol.muted) return 0;
  const user = k === 'ambience' ? vol.sfx : vol[k];
  return LEVELS[k] * user;
}
function applyVolumes() {
  if (!ctx) return;
  for (const k of Object.keys(LEVELS)) bus[k].gain.setTargetAtTime(target(k), ctx.currentTime, 0.05);
}
export function setVolumes(v) {
  Object.assign(vol, v);
  try { localStorage.setItem('hw08-audio', JSON.stringify(vol)); } catch { /* 忽略 */ }
  applyVolumes();
}

export const hasFile = (name) => manifest.files.includes(name);

async function buffer(name) {
  if (!hasFile(name) || !ctx) return null;
  if (!buffers.has(name)) {
    const p = fetch(new URL(`${name}.mp3`, AUDIO_BASE)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null);
    buffers.set(name, p);
  }
  return buffers.get(name);
}

/** 預先解碼（開始對決前呼叫，避免第一次播放延遲） */
export function preload(names) { return Promise.all(names.filter(hasFile).map(buffer)); }

/** 播放音檔；回傳 true 表示有檔案並已播放 */
export async function playFile(name, { busName = 'sfx', gain = 1, delay = 0, duckTo = DUCK.voice } = {}) {
  const buf = await buffer(name);
  if (!buf || !ctx) return false;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(g).connect(bus[busName]);
  src.start(ctx.currentTime + delay);
  if (busName === 'voice') {
    try { voiceSrc?.stop(); } catch { /* 已結束 */ }
    voiceSrc = src;
    duck(buf.duration + delay + 0.2, duckTo);
  }
  return true;
}

/**
 * 人聲台詞：同一句 cooldown 毫秒內不重複；人聲比撞擊晚 0.15 秒。
 * 回傳這句的長度（秒），沒播就回傳 0（方便接下一句）。
 */
export async function voice(name, { delay = 0.15, cooldown = 15000, duckTo } = {}) {
  if (!hasFile(`voice/${name}`)) return 0;
  const now = performance.now();
  if (now - (lastVoice.get(name) || -1e9) < cooldown) return 0;
  lastVoice.set(name, now);
  const buf = await buffer(`voice/${name}`);
  if (!buf) return 0;
  await playFile(`voice/${name}`, { busName: 'voice', delay, ...(duckTo != null && { duckTo }) });
  return buf.duration + delay;
}

let hushes = 0;
/** 依序播放幾句台詞：前一句講完（再隔 gap 秒）才接下一句；中途被 hush() 就不接了 */
export async function voiceChain(names, { delay = 0.15, gap = 0.12, duckTo } = {}) {
  const mine = hushes;
  let d0 = delay;
  for (const n of names) {
    if (mine !== hushes) return;
    const d = await voice(n, { delay: d0, cooldown: 4000, duckTo });
    if (!d) continue;
    await new Promise((r) => setTimeout(r, (d + gap) * 1000));
    d0 = 0;
  }
}

/**
 * 收掉還在播的音效與人聲（演到一半離開時用）：舊的匯流排淡出後拆掉，換一條新的，先不出聲。
 * 回傳 restore()：呼叫後音效、人聲恢復成使用者設定的音量。
 */
export function hush(fade = 0.3) {
  hushes++;
  if (!ctx) return () => {};
  for (const k of ['sfx', 'voice']) {
    const old = bus[k];
    old.gain.cancelScheduledValues(ctx.currentTime); old.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    setTimeout(() => old.disconnect(), fade * 1000 + 100);
    bus[k] = ctx.createGain(); bus[k].gain.value = 0; bus[k].connect(master);
  }
  voiceSrc = null;
  return applyVolumes;
}

/** 音效出聲時讓環境音（雨、瀑布）短暫退開：to 是退到幾成、hold 秒後回來 */
export function duckAmbience(to = 0.45, hold = 0.35) {
  if (!ctx || !ambDuck) return;
  const g = ambDuck.gain, now = ctx.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(to, now, 0.015);
  g.setTargetAtTime(1, now + hold, 0.35);
}

/** 棋子音效出聲時讓音樂退開，聽清楚落子／提子：to 是退到幾成、hold 秒後回來 */
export function duckMusicForSfx(to = DUCK.stone, hold = 0.45) {
  if (!ctx || !musicDuck) return;
  const g = musicDuck.gain, now = ctx.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(to, now, 0.02);
  g.setTargetAtTime(1, now + hold, 0.3);
}

/** 暫時壓低音樂 */
export function duck(seconds = 2, to = DUCK.voice) {
  if (!ctx) return;
  const g = bus.music.gain, now = ctx.currentTime, base = target('music');
  g.cancelScheduledValues(now);
  g.setTargetAtTime(base * to, now, 0.06);
  g.setTargetAtTime(base, now + seconds, 0.4);
}

async function loop(name, busName, fadeIn = 1.5) {
  const buf = await buffer(name);
  if (!buf) return null;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = manifest.loops?.[name];
  if (lp) { src.loopStart = lp.start; src.loopEnd = lp.end; }
  const g = ctx.createGain(); g.gain.value = 0;
  g.gain.setTargetAtTime(1, ctx.currentTime, fadeIn / 3);
  src.connect(g).connect(bus[busName]);
  src.start();
  return { src, g };
}

let musicOn = false;
/** 背景音樂（只用伴奏音檔；沒有檔案就不播） */
export async function startMusic(name = 'bgm/silhouette_inst') {
  if (musicOn) return;
  musicOn = true;
  musicSrc = await loop(name, 'music');
  if (!musicOn) { musicOn = true; stopMusic(0.1); }   // 還在解碼時就被叫停
}
export function stopMusic(fade = 1) {
  if (!musicOn || !ctx) return;
  musicOn = false;
  if (!musicSrc) return;
  const { src, g } = musicSrc; musicSrc = null;
  g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  setTimeout(() => { try { src.stop(); } catch { /* 已停 */ } }, fade * 1000 + 200);
}

/** 環境音：有檔案用檔案，沒有用 synth 的瀑布噪音 */
export async function startAmbience(synthFallback) {
  if (ambienceSrc || !ctx) return;
  ambienceSrc = (await loop('bgm/valley_ambience', 'ambience', 3)) || synthFallback?.(bus.ambience);
}
export function setAmbienceLevel(k) {
  if (!ctx) return;
  bus.ambience.gain.setTargetAtTime(target('ambience') * k, ctx.currentTime, 0.8);
}
