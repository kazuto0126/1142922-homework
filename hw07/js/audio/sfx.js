// 全部音效都用振盪器、雜訊和濾波器即時合成（沒有語音、沒有外部音檔）。
import { getCtx, getSfxBus } from './engine.js';

const semis = n => 2 ** (n / 12);
let noiseBuf = null;

function noiseBuffer(ctx) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** 音量包絡：attack 秒升到 peak，再在 dur 秒內指數衰減。 */
function env(ctx, out, t0, peak, attack, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + dur);
  g.connect(out);
  return g;
}

function tone(ctx, out, { type = 'sine', f, f2 = null, t = 0, dur = 0.3, peak = 0.3, attack = 0.005, glide = null, detune = 0 }) {
  const t0 = ctx.currentTime + t;
  const o = ctx.createOscillator();
  o.type = type; o.detune.value = detune;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + (glide ?? dur));
  o.connect(env(ctx, out, t0, peak, attack, dur));
  o.start(t0); o.stop(t0 + attack + dur + 0.05);
  return o;
}

function noise(ctx, out, { type = 'bandpass', f = 1000, f2 = null, q = 1, t = 0, dur = 0.3, peak = 0.3, attack = 0.005 }) {
  const t0 = ctx.currentTime + t;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + attack + dur);
  s.connect(fl).connect(env(ctx, out, t0, peak, attack, dur));
  s.start(t0, Math.random()); s.stop(t0 + attack + dur + 0.05);
}

/** 低吼（不是人聲）：鋸齒波＋顫音＋低通。 */
function growl(ctx, out, { f, f2, dur, cutoff, peak, wobble = 7, t = 0 }) {
  const t0 = ctx.currentTime + t;
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f, t0);
  o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  const lfo = ctx.createOscillator(); lfo.frequency.value = wobble;
  const lfoG = ctx.createGain(); lfoG.gain.value = f * 0.06;
  lfo.connect(lfoG).connect(o.frequency);
  const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 4;
  fl.frequency.setValueAtTime(cutoff * 0.4, t0);
  fl.frequency.exponentialRampToValueAtTime(cutoff, t0 + dur * 0.25);
  fl.frequency.exponentialRampToValueAtTime(cutoff * 0.3, t0 + dur);
  o.connect(fl).connect(env(ctx, out, t0, peak, dur * 0.15, dur * 0.85));
  o.start(t0); lfo.start(t0); o.stop(t0 + dur + 0.1); lfo.stop(t0 + dur + 0.1);
}

const boom = (c, o, t = 0, peak = 0.9, f = 90) => tone(c, o, { f, f2: 28, t, dur: 0.9, peak, attack: 0.004 });
const bell = (c, o, f, t, peak = 0.12, dur = 1.2) => {
  tone(c, o, { f, t, dur, peak });
  tone(c, o, { f: f * 2.76, t, dur: dur * 0.5, peak: peak * 0.35 });
};

const SOUNDS = {
  'place-red': (c, o) => {
    boom(c, o, 0, 0.8, 110);
    noise(c, o, { type: 'bandpass', f: 1600, q: 0.8, dur: 0.12, peak: 0.6 });
    noise(c, o, { type: 'lowpass', f: 400, f2: 80, dur: 0.6, peak: 0.5, attack: 0.01 });
  },
  'place-blue': (c, o) => {
    tone(c, o, { f: 380, f2: 980, glide: 0.07, dur: 0.18, peak: 0.45 });
    noise(c, o, { type: 'highpass', f: 2500, dur: 0.45, peak: 0.35, attack: 0.01 });
    tone(c, o, { f: 120, f2: 50, dur: 0.35, peak: 0.45 });
  },
  'flip-red': (c, o, { i = 0 } = {}) => {
    const f = 330 * semis(Math.min(i, 18) * 1.5);
    tone(c, o, { type: 'triangle', f, f2: f * 1.5, glide: 0.06, dur: 0.22, peak: 0.45 });
    noise(c, o, { type: 'bandpass', f: 3500, q: 2, dur: 0.15, peak: 0.4 }); // 岩漿嘶嘶聲
  },
  'flip-blue': (c, o, { i = 0 } = {}) => {
    const f = 523 * semis(Math.min(i, 18) * 1.5);
    tone(c, o, { f: f * 0.7, f2: f * 1.4, glide: 0.05, dur: 0.2, peak: 0.48 });
    tone(c, o, { f: f * 2, t: 0.03, dur: 0.15, peak: 0.08 });
    noise(c, o, { type: 'highpass', f: 4000, dur: 0.1, peak: 0.12 });
  },
  corner: (c, o) => {
    boom(c, o, 0, 1.0, 70);
    noise(c, o, { type: 'lowpass', f: 300, f2: 60, dur: 1.4, peak: 0.6, attack: 0.02 });
    [0, 4, 7, 12, 16, 19, 24].forEach((n, k) => tone(c, o, { type: 'sawtooth', f: 196 * semis(n), t: 0.08 + k * 0.07, dur: 0.5, peak: 0.09 }));
    noise(c, o, { type: 'bandpass', f: 800, f2: 8000, q: 3, t: 0.05, dur: 0.7, peak: 0.25, attack: 0.3 });
  },
  'roar-groudon': (c, o) => {
    growl(c, o, { f: 75, f2: 48, dur: 1.7, cutoff: 900, peak: 0.55, wobble: 9 });
    growl(c, o, { f: 112, f2: 70, dur: 1.5, cutoff: 700, peak: 0.3, wobble: 6.5, t: 0.05 });
    noise(c, o, { type: 'lowpass', f: 250, dur: 1.8, peak: 0.6, attack: 0.2 });
    boom(c, o, 0.1, 0.7, 70);
  },
  'roar-kyogre': (c, o) => {
    growl(c, o, { f: 210, f2: 120, dur: 1.8, cutoff: 1400, peak: 0.55, wobble: 4 });
    tone(c, o, { type: 'triangle', f: 320, f2: 180, dur: 1.6, peak: 0.18, attack: 0.3 });
    noise(c, o, { type: 'lowpass', f: 1800, f2: 300, t: 0.3, dur: 1.6, peak: 0.75, attack: 0.25 }); // 海嘯
  },
  'ally-camerupt': (c, o) => {
    boom(c, o, 0, 0.9, 80);
    for (let k = 0; k < 7; k++) noise(c, o, { type: 'bandpass', f: 1200 + Math.random() * 1800, q: 1.5, t: 0.15 + k * 0.09, dur: 0.08, peak: 0.35 });
    noise(c, o, { type: 'lowpass', f: 600, f2: 100, t: 0.05, dur: 1.2, peak: 0.5, attack: 0.05 });
  },
  'ally-sharpedo': (c, o) => {
    noise(c, o, { type: 'highpass', f: 1500, dur: 0.05, peak: 0.6 });
    noise(c, o, { type: 'highpass', f: 1300, t: 0.12, dur: 0.06, peak: 0.7 });
    tone(c, o, { f: 160, f2: 60, t: 0.12, dur: 0.25, peak: 0.5 });
    noise(c, o, { type: 'highpass', f: 2200, t: 0.15, dur: 0.5, peak: 0.3, attack: 0.02 });
  },
  'ally-torkoal': (c, o) => {
    noise(c, o, { type: 'highpass', f: 2000, f2: 5000, dur: 1.2, peak: 0.35, attack: 0.25 });
    noise(c, o, { type: 'lowpass', f: 300, dur: 0.4, peak: 0.6, attack: 0.01 });
    tone(c, o, { f: 90, f2: 40, dur: 0.5, peak: 0.5 });
  },
  'ally-wailord': (c, o) => {
    tone(c, o, { f: 55, f2: 30, dur: 1.4, peak: 0.9, attack: 0.05 });
    noise(c, o, { type: 'lowpass', f: 2500, f2: 200, t: 0.1, dur: 1.8, peak: 0.6, attack: 0.15 });
    tone(c, o, { type: 'triangle', f: 140, f2: 95, dur: 1.2, peak: 0.15, attack: 0.3 });
  },
  'ally-blaziken': (c, o) => {
    noise(c, o, { type: 'bandpass', f: 400, f2: 3000, q: 2, dur: 0.3, peak: 0.5, attack: 0.05 });
    boom(c, o, 0.3, 0.7, 140);
    noise(c, o, { type: 'bandpass', f: 900, q: 0.7, t: 0.3, dur: 0.6, peak: 0.45 });
  },
  'ally-swampert': (c, o) => {
    noise(c, o, { type: 'lowpass', f: 700, f2: 200, dur: 1.3, peak: 0.7, attack: 0.2 });
    for (let k = 0; k < 5; k++) tone(c, o, { f: 140 + k * 30, f2: 300 + k * 40, t: 0.1 + k * 0.13, dur: 0.08, peak: 0.18 });
  },
  'ally-aggron': (c, o) => {
    for (const [r, p] of [[1, 0.35], [2.76, 0.2], [5.4, 0.12], [8.9, 0.06]]) tone(c, o, { f: 220 * r, dur: 1.1, peak: p });
    tone(c, o, { f: 100, f2: 40, dur: 0.4, peak: 0.7 });
    noise(c, o, { type: 'bandpass', f: 1500, dur: 0.08, peak: 0.6 });
  },
  'ally-milotic': (c, o) => {
    [0, 4, 7, 11, 14, 19].forEach((n, k) => bell(c, o, 880 * semis(n), k * 0.09, 0.22));
    noise(c, o, { type: 'highpass', f: 6000, dur: 1.0, peak: 0.08, attack: 0.3 });
  },
  pass: (c, o) => {
    tone(c, o, { type: 'triangle', f: 660, dur: 0.18, peak: 0.25 });
    tone(c, o, { type: 'triangle', f: 440, t: 0.16, dur: 0.3, peak: 0.25 });
  },
  win: (c, o) => {
    [0, 4, 7, 12].forEach((n, k) => tone(c, o, { type: 'triangle', f: 392 * semis(n), t: k * 0.12, dur: 0.6, peak: 0.38 }));
    [0, 4, 7, 12, 16].forEach(n => tone(c, o, { type: 'sawtooth', f: 196 * semis(n), t: 0.5, dur: 1.6, peak: 0.05, attack: 0.05 }));
    [0, 7, 12, 19].forEach((n, k) => bell(c, o, 1568 * semis(n - 12), 0.5 + k * 0.08, 0.08));
  },
  lose: (c, o) => {
    [7, 3, 0, -5].forEach((n, k) => tone(c, o, { type: 'triangle', f: 330 * semis(n), t: k * 0.22, dur: 0.6, peak: 0.38 }));
    tone(c, o, { type: 'sawtooth', f: 82, t: 0.8, dur: 1.5, peak: 0.12, attack: 0.1 });
  },
  hover: (c, o) => tone(c, o, { f: 1400, dur: 0.04, peak: 0.05 }),
  // ---- 開場動畫 ----
  quake: (c, o) => { // 火山轟鳴：低頻滾動的地鳴＋幾聲碎石爆裂
    tone(c, o, { f: 42, f2: 30, dur: 2.2, peak: 0.85, attack: 0.25 });
    noise(c, o, { type: 'lowpass', f: 180, f2: 90, dur: 2.4, peak: 0.8, attack: 0.3 });
    for (let k = 0; k < 6; k++) noise(c, o, { type: 'bandpass', f: 600 + k * 250, q: 1.2, t: 0.6 + k * 0.17, dur: 0.1, peak: 0.3 });
    boom(c, o, 0.55, 0.9, 75);
  },
  thunder: (c, o) => { // 落雷：尖銳的劈裂聲，接著長長的雷鳴
    noise(c, o, { type: 'highpass', f: 3000, dur: 0.08, peak: 0.8 });
    noise(c, o, { type: 'bandpass', f: 1800, f2: 300, q: 0.8, t: 0.02, dur: 0.35, peak: 0.6 });
    noise(c, o, { type: 'lowpass', f: 400, f2: 60, t: 0.15, dur: 2.2, peak: 0.8, attack: 0.08 });
    tone(c, o, { f: 60, f2: 32, t: 0.12, dur: 1.4, peak: 0.6 });
  },
  whoosh: (c, o) => { // 衝上天空的呼嘯
    noise(c, o, { type: 'bandpass', f: 300, f2: 5000, q: 1.2, dur: 0.9, peak: 0.6, attack: 0.55 });
    tone(c, o, { type: 'sawtooth', f: 90, f2: 400, dur: 0.85, peak: 0.08, attack: 0.5 });
  },
  start: (c, o) => {
    noise(c, o, { type: 'bandpass', f: 200, f2: 4000, q: 1.5, dur: 0.8, peak: 0.4, attack: 0.5 });
    boom(c, o, 0.75, 0.9, 90);
    [0, 7, 12, 16].forEach(n => tone(c, o, { type: 'sawtooth', f: 130 * semis(n), t: 0.75, dur: 1.4, peak: 0.06, attack: 0.02 }));
  },
};

export const SFX_NAMES = Object.keys(SOUNDS);

export function play(name, opts) {
  const fn = SOUNDS[name];
  if (!fn) throw new Error(`沒有這個音效：${name}`);
  const ctx = getCtx();
  if (!ctx) return;
  fn(ctx, getSfxBus(), opts || {});
}
