// 程序化音效（規格書 AUDIO_AND_VOICE_SPEC §6）：沒有音檔時的後備，全部用 Web Audio 即時合成。
// 原則：短、乾脆、低頻有分量；音量都經 sfx 匯流排，比音樂高至少 4 dB。
import { getCtx, getBus } from './engine.js';

let noiseBuf = null;
function noise(ctx) {
  if (noiseBuf) return noiseBuf;
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function env(ctx, g, t, a, peak, dec, sus = 0, rel = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + dec);
  if (rel) g.gain.setTargetAtTime(0.0001, t + a + dec, rel);
}

function out(busName = 'sfx', pan = 0) {
  const ctx = getCtx(), b = getBus(busName);
  if (!ctx || !b) return null;
  if (!pan || !ctx.createStereoPanner) return b;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(b);
  return p;
}

function noiseHit({ t, dest, type = 'bandpass', f = 1000, q = 1, f2 = null, dur = 0.3, peak = 0.5, a = 0.004 }) {
  const ctx = getCtx();
  const s = ctx.createBufferSource(); s.buffer = noise(ctx);
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain(); env(ctx, g, t, a, peak, dur);
  s.connect(fl).connect(g).connect(dest);
  s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
}

function tone({ t, dest, type = 'sine', f = 440, f2 = null, dur = 0.3, peak = 0.4, a = 0.005 }) {
  const ctx = getCtx();
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain(); env(ctx, g, t, a, peak, dur);
  o.connect(g).connect(dest);
  o.start(t); o.stop(t + a + dur + 0.05);
}

/** 低頻撞擊（大鼓／石落地） */
function thump(t, dest, f = 90, dur = 0.35, peak = 0.9) {
  tone({ t, dest, f: f * 1.8, f2: f * 0.5, dur, peak });
  noiseHit({ t, dest, type: 'lowpass', f: 400, dur: 0.08, peak: peak * 0.4 });
}

/** 落子撞擊延後多少秒：要等於棋子落地的時間（stones.js 的 LAND_MS） */
const LAND = 0.26;

/** 千鳥式落子：電流嘶鳴＋劈啪＋石落地 */
export function placeBlack(pan = 0) {
  const ctx = getCtx(), d = out('sfx', pan); if (!d) return;
  const t = ctx.currentTime, hit = t + LAND;   // hit＝棋子落地、雷擊打到盤面的那一刻
  noiseHit({ t: t + 0.08, dest: d, type: 'highpass', f: 4000, dur: 0.06, peak: 0.12, a: LAND - 0.1 });   // 電流蓄積的嘶聲，越來越響
  tone({ t: hit - 0.11, dest: d, type: 'sawtooth', f: 2600, f2: 500, dur: 0.12, peak: 0.07 });              // 雷從天上劈下來
  noiseHit({ t: hit, dest: d, type: 'highpass', f: 2500, dur: 0.25, peak: 0.35 });
  for (let k = 0; k < 6; k++) noiseHit({ t: hit + k * 0.03 + Math.random() * 0.02, dest: d, type: 'bandpass', f: 3000 + Math.random() * 4000, q: 8, dur: 0.03, peak: 0.5 });
  thump(hit, d, 110, 0.25, 0.7);
}

/** 螺旋丸式落子：風旋上掃＋柔和的石落地 */
export function placeWhite(pan = 0) {
  const ctx = getCtx(), d = out('sfx', pan); if (!d) return;
  const t = ctx.currentTime, hit = t + LAND;   // hit＝棋子落地、衝擊波炸開的那一刻
  noiseHit({ t, dest: d, type: 'bandpass', f: 250, f2: 1400, q: 3, dur: 0.05, peak: 0.3, a: LAND - 0.01 });   // 氣旋收束，越捲越緊
  tone({ t: t + 0.06, dest: d, f: 180, f2: 420, dur: 0.05, peak: 0.06, a: LAND - 0.07 });
  noiseHit({ t: hit - 0.12, dest: d, type: 'bandpass', f: 900, f2: 4200, q: 3, dur: 0.02, peak: 0.35, a: 0.11 });   // 風刃收緊的「咻」（中高頻，筆電喇叭也聽得到）
  noiseHit({ t: hit, dest: d, type: 'bandpass', f: 2600, q: 5, dur: 0.05, peak: 0.9 });                     // 棋子落盤的清脆「喀」
  tone({ t: hit, dest: d, type: 'triangle', f: 1320, f2: 1180, dur: 0.22, peak: 0.16 });                     // 石頭的餘響
  tone({ t: hit, dest: d, type: 'sine', f: 660, f2: 520, dur: 0.35, peak: 0.14 });
  noiseHit({ t: hit + 0.01, dest: d, type: 'bandpass', f: 3200, f2: 600, q: 1.6, dur: 0.45, peak: 0.55 });   // 風切往外掃開
  thump(hit, d, 95, 0.3, 0.8);
}

/** 提子：tier 1～3 逐級加重 */
export function capture(tier, side, pan = 0) {
  const ctx = getCtx(), d = out('sfx', pan); if (!d) return;
  const t = ctx.currentTime, black = side === 1;
  // 碎裂
  for (let k = 0; k < 4 + tier * 4; k++) noiseHit({ t: t + Math.random() * 0.12 * tier, dest: d, type: 'bandpass', f: 1500 + Math.random() * 5000, q: 6, dur: 0.06, peak: 0.35 });
  noiseHit({ t, dest: d, type: 'highpass', f: black ? 3000 : 1200, dur: 0.3 * tier, peak: 0.3 });
  if (tier >= 2) {
    thump(t, d, 70, 0.6, 0.9);
    noiseHit({ t: t + 0.05, dest: d, type: 'lowpass', f: 900, f2: 120, dur: 0.8, peak: 0.4 });
  }
  if (tier >= 3) {
    // 能量球蓄力上升 → 砸下
    tone({ t, dest: d, type: 'sawtooth', f: 80, f2: 320, dur: 1.0, peak: 0.12, a: 0.3 });
    noiseHit({ t, dest: d, type: 'bandpass', f: 200, f2: 3000, q: 2, dur: 1.0, peak: 0.25, a: 0.5 });
    thump(t + 1.26, d, 50, 1.2, 1.0);
    noiseHit({ t: t + 1.26, dest: d, type: 'lowpass', f: 2000, f2: 80, dur: 1.6, peak: 0.6 });
    tone({ t: t + 1.26, dest: d, f: 41, dur: 1.5, peak: 0.6 });
  }
}

/** 叫吃心跳（低頻兩下） */
export function heartbeat() {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  tone({ t, dest: d, f: 60, f2: 45, dur: 0.16, peak: 0.6 });
  tone({ t: t + 0.22, dest: d, f: 55, f2: 42, dur: 0.2, peak: 0.45 });
}

/** 劫：封印鈴＋金屬共鳴 */
export function koSeal() {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  for (const [f, p] of [[880, 0.12], [1320, 0.07], [2217, 0.05]]) tone({ t, dest: d, type: 'triangle', f, dur: 1.2, peak: p, a: 0.002 });
  noiseHit({ t, dest: d, type: 'highpass', f: 6000, dur: 0.1, peak: 0.2 });
}

/** 不合法落子：結界彈開 */
export function barrier() {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  tone({ t, dest: d, type: 'square', f: 180, f2: 120, dur: 0.15, peak: 0.12 });
  tone({ t: t + 0.08, dest: d, type: 'square', f: 150, f2: 100, dur: 0.18, peak: 0.1 });
  noiseHit({ t, dest: d, type: 'bandpass', f: 800, q: 3, dur: 0.12, peak: 0.5 });
}

/** 虛手：一陣風 */
export function pass() {
  const ctx = getCtx(), d = out(); if (!d) return;
  noiseHit({ t: ctx.currentTime, dest: d, type: 'bandpass', f: 500, f2: 1400, q: 1.5, dur: 0.9, peak: 0.8, a: 0.25 });
}

/** UI 點擊 */
export function ui() {
  const ctx = getCtx(), d = out(); if (!d) return;
  tone({ t: ctx.currentTime, dest: d, type: 'triangle', f: 1200, f2: 900, dur: 0.06, peak: 0.12, a: 0.002 });
}

/** 雷聲：k = 0..1 遠近（近的更響、低頻更多），delay 秒後到達 */
export function thunder(k = 0.6, delay = 0) {
  const ctx = getCtx(), d = out('sfx', (Math.random() - 0.5) * 0.6); if (!d) return;
  const t = ctx.currentTime + delay;
  noiseHit({ t, dest: d, type: 'highpass', f: 1500, dur: 0.12, peak: 0.25 * k });
  noiseHit({ t: t + 0.03, dest: d, type: 'lowpass', f: 600 + 800 * k, f2: 60, dur: 2.5 + k, peak: 0.55 * k, a: 0.02 });
  tone({ t, dest: d, f: 48, f2: 30, dur: 1.8, peak: 0.4 * k });
}

/** 終局對波：蓄力→對撞→拉鋸→吞沒。回傳 stop() */
export function clash() {
  const ctx = getCtx(), d = out(); if (!d) return () => {};
  const t = ctx.currentTime;
  // 升起（0.9s+鏡頭 0.9s）
  noiseHit({ t: t + 0.9, dest: d, type: 'bandpass', f: 150, f2: 1800, q: 2, dur: 0.9, peak: 0.3, a: 0.6 });
  // 對撞
  const hit = t + 2.3;
  thump(hit, d, 45, 1.2, 1.0);
  noiseHit({ t: hit, dest: d, type: 'lowpass', f: 3000, f2: 100, dur: 1.4, peak: 0.6 });
  // 拉鋸 2.5s：持續的嗡鳴＋劈啪
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
  o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.value = 55; o2.frequency.value = 58.3;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
  g.gain.setValueAtTime(0.0001, hit); g.gain.exponentialRampToValueAtTime(0.18, hit + 0.2);
  g.gain.setValueAtTime(0.18, hit + 2.5); g.gain.exponentialRampToValueAtTime(0.0001, hit + 3.0);
  o1.connect(lp); o2.connect(lp); lp.connect(g).connect(d);
  o1.start(hit); o2.start(hit); o1.stop(hit + 3.1); o2.stop(hit + 3.1);
  for (let k = 0; k < 20; k++) noiseHit({ t: hit + 0.2 + k * 0.12, dest: d, type: 'bandpass', f: 2000 + Math.random() * 3000, q: 5, dur: 0.05, peak: 0.25 });
  // 吞沒
  const eat = hit + 3.0;
  thump(eat, d, 40, 1.6, 1.0);
  noiseHit({ t: eat, dest: d, type: 'lowpass', f: 2500, f2: 60, dur: 2.2, peak: 0.6 });
  return () => { try { o1.stop(); o2.stop(); } catch { /* 已停 */ } };
}

/** 「戦闘開始」的後備：太鼓三連擊＋拍子木（沒有人聲檔時；不合成人聲） */
export function taikoStart() {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  // 拍子木
  for (const dt of [0, 0.28]) { tone({ t: t + dt, dest: d, type: 'square', f: 2400, dur: 0.03, peak: 0.15, a: 0.001 }); noiseHit({ t: t + dt, dest: d, type: 'bandpass', f: 3500, q: 10, dur: 0.04, peak: 0.4 }); }
  for (const [dt, f] of [[0.7, 80], [0.95, 80], [1.3, 65]]) thump(t + dt, d, f, 0.7, 1.0);
}

/** 勝負結果的一聲（勝：上行和弦；負：低沉） */
export function result(win) {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  const notes = win ? [262, 330, 392, 523] : [196, 233, 147];
  notes.forEach((f, i) => tone({ t: t + i * 0.12, dest: d, type: 'triangle', f, dur: 1.4 - i * 0.1, peak: 0.12, a: 0.01 }));
  thump(t, d, win ? 70 : 50, 0.8, 0.8);
}

let hall = null;
/** 月出的殘響：算出來、交給 convolver 一共要卡 30 毫秒，所以趁畫面安靜的時候先準備好 */
export function prepareMoonrise() {
  const ctx = getCtx(), d = out(); if (!d || hall) return;
  hall = ctx.createConvolver();
  const len = ctx.sampleRate * 3, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < len; i++) { const k = 1 - i / len; x[i] = (Math.random() * 2 - 1) * k * k * k; } }
  hall.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.5; hall.connect(wet).connect(d);
}

/** 月出：慢慢浮起的高音泛音和弦＋細碎的鈴光，約 5 秒 */
export function moonrise() {
  const ctx = getCtx(), d = out(); if (!d) return;
  prepareMoonrise();
  const t = ctx.currentTime, rev = hall;
  // 泛音和弦（E 大調九和弦的高音位置），每個音稍微走音形成合唱感
  [329.6, 493.9, 659.3, 740.0, 987.8].forEach((f, i) => {
    for (const det of [-4, 4]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; o.detune.value = det;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.035 - i * 0.004, t + 1.6 + i * 0.35);
      g.gain.setTargetAtTime(0.0001, t + 3.6, 0.9);
      o.connect(g); g.connect(d); g.connect(rev);
      o.start(t + i * 0.12); o.stop(t + 7.5);
    }
  });
  // 鈴光
  for (let k = 0; k < 14; k++) {
    const tk = t + 1.2 + k * 0.22 + Math.random() * 0.1;
    const f = [1318.5, 1975.5, 2637, 2960][k % 4] * (k % 3 === 0 ? 2 : 1);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, tk); g.gain.exponentialRampToValueAtTime(0.03, tk + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, tk + 0.9);
    o.connect(g); g.connect(rev); g.connect(d);
    o.start(tk); o.stop(tk + 1);
  }
}

/** 瀑布環境音後備：粉紅化噪音＋緩慢起伏，回傳 { src, g } 供 engine 管理 */
export function waterfall(dest) {
  const ctx = getCtx(); if (!ctx) return null;
  const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 80;
  const g = ctx.createGain(); g.gain.value = 0;
  g.gain.setTargetAtTime(0.5, ctx.currentTime, 1.2);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 250;
  lfo.connect(lg).connect(lp.frequency); lfo.start();
  s.connect(hp).connect(lp).connect(g).connect(dest);
  s.start();
  return { src: s, g };
}

/**
 * 雨聲（隨暴風強度）：回傳 setLevel(k)。
 * 不再用高通白噪音（那會蓋掉落子聲）。改成預先合成一段 6 秒、可無縫循環的立體聲雨：
 *  - 雨幕：粉紅噪音，只留 250 Hz～4.5 kHz，帶慢速起伏（像一陣一陣的雨）
 *  - 雨滴：上千顆落在水面的「啵」（短促上滑的正弦）與落在石頭上的細碎「嗒」，隨機左右
 * 再分成「近處雨滴」與「遠處雨幕」兩層，暴風越強遠處那層越厚；整體留在中低頻，
 * 2.5 kHz 以上刻意壓低，讓落子的電流聲、劈啪聲永遠浮在雨上面。
 * 合成要算將近 0.2 秒，所以寫成可以中途暫停的步驟，一格畫面只算一小段（見 sliced），不會讓畫面頓住。
 */
let rainMaking = null;
export const prepareRain = () => (rainMaking ??= sliced(rainSteps(getCtx())));
/** 把很花時間的計算切開：每段約 3 毫秒，中間讓畫面先走（畫面本來就慢的電腦每段多算一點，免得拖很久） */
async function sliced(steps) {
  for (let budget = 3; ;) {
    const t = performance.now();
    do { const r = steps.next(); if (r.done) return r.value; } while (performance.now() - t < budget);
    const rest = performance.now();
    await new Promise((r) => setTimeout(r, 12));
    budget = Math.max(3, (performance.now() - rest) * 0.2);
  }
}
function* rainSteps(ctx) {
  const sr = ctx.sampleRate, len = Math.floor(sr * 6), fade = Math.floor(sr * 0.4);
  const buf = ctx.createBuffer(2, len + fade, sr);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // 雨幕：Paul Kellet 粉紅噪音 → 一階高通 250 Hz、低通 4.5 kHz，兩聲道獨立
  for (const ch of [L, R]) {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, hp = 0, prev = 0, lp = 0;
    const aH = Math.exp(-2 * Math.PI * 250 / sr), aL = 1 - Math.exp(-2 * Math.PI * 4500 / sr);
    for (let i = 0; i < ch.length; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      hp = aH * (hp + pink - prev); prev = pink;
      lp += aL * (hp - lp);
      const swell = 0.8 + 0.2 * Math.sin((i / len) * Math.PI * 2 * 3 + (ch === R ? 1.3 : 0));
      ch[i] = lp * 0.55 * swell;
      if (!(i & 4095)) yield;
    }
  }
  // 雨滴：水面的「啵」（共振上滑）＋石面的「嗒」（極短的帶通噪音）
  const drops = 6 * 260;
  for (let d = 0; d < drops; d++) {
    if (!(d & 7)) yield;
    const at = Math.floor(rnd() * len), pan = rnd(), near = rnd() < 0.18;
    const amp = (near ? 0.16 : 0.05) * (0.4 + rnd() * 0.6);
    const gl = Math.cos(pan * Math.PI / 2) * amp, gr = Math.sin(pan * Math.PI / 2) * amp;
    if (rnd() < 0.55) {
      const f0 = 900 + rnd() * 1600, f1 = f0 * (1.4 + rnd() * 0.8), dur = Math.floor(sr * (0.008 + rnd() * 0.02));
      let ph = 0;
      for (let k = 0; k < dur; k++) {
        const u = k / dur, f = f0 + (f1 - f0) * u; ph += 2 * Math.PI * f / sr;
        const v = Math.sin(ph) * Math.exp(-u * 5) * Math.min(1, k / 24);
        const j = (at + k) % len; L[j] += v * gl; R[j] += v * gr;
      }
    } else {
      const dur = Math.floor(sr * (0.002 + rnd() * 0.004)); let z = 0;
      for (let k = 0; k < dur; k++) {
        const w = rnd() * 2 - 1; z = z * 0.55 + w * 0.45;   // 去掉最尖的高頻
        const v = z * Math.exp(-k / dur * 4) * 0.7;
        const j = (at + k) % len; L[j] += v * gl; R[j] += v * gr;
      }
    }
  }
  // 無縫循環：尾端多算的 fade 長度淡入到開頭
  for (const ch of [L, R]) for (let k = 0; k < fade; k++) { const u = k / fade; ch[k] = ch[k] * u + ch[len + k] * (1 - u); }
  const out = ctx.createBuffer(2, len, sr);
  out.copyToChannel(L.subarray(0, len), 0); out.copyToChannel(R.subarray(0, len), 1);
  return out;
}

export function rain(dest) {
  const ctx = getCtx(); if (!ctx) return () => {};
  let level = 0, apply = null;
  prepareRain().then((buf) => { apply = rainPlayer(ctx, buf, dest); apply(level); });
  return (k) => { level = k; apply?.(k); };
}
function rainPlayer(ctx, buf, dest) {
  // 近處：原速，壓掉 2.5 kHz 以上（落子聲的頻段讓出來）
  const near = ctx.createBufferSource(); near.buffer = buf; near.loop = true;
  const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 2500; shelf.gain.value = -9;
  const gNear = ctx.createGain(); gNear.gain.value = 0;
  near.connect(shelf).connect(gNear).connect(dest); near.start(0, 0);
  // 遠處：降速、低通，變成厚重的「嘩——」
  const far = ctx.createBufferSource(); far.buffer = buf; far.loop = true; far.playbackRate.value = 0.62;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.5;
  const gFar = ctx.createGain(); gFar.gain.value = 0;
  far.connect(lp).connect(gFar).connect(dest); far.start(0, 2.7);
  return (k) => {
    gNear.gain.setTargetAtTime(0.45 * Math.min(1, k * 1.4), ctx.currentTime, 1.2);
    gFar.gain.setTargetAtTime(0.6 * k * k, ctx.currentTime, 1.5);
  };
}


/** 寫輪眼開眼：低頻一震＋金屬般的高頻「鏘」 */
export function sharingan() {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  thump(t, d, 70, 0.6, 0.8);
  tone({ t, dest: d, type: 'sawtooth', f: 1900, f2: 2600, dur: 0.5, peak: 0.05, a: 0.003 });
  for (const [f, p] of [[1046, 0.1], [1568, 0.07], [2637, 0.04]]) tone({ t: t + 0.04, dest: d, type: 'triangle', f, dur: 1.1, peak: p, a: 0.002 });
  noiseHit({ t, dest: d, type: 'highpass', f: 5000, f2: 9000, dur: 0.35, peak: 0.25 });
}

/** 時空間逆轉：倒著吸進去的風聲＋往下掉的音高＋時鐘倒走的滴答 */
export function rewind() {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime;
  noiseHit({ t, dest: d, type: 'bandpass', f: 3200, f2: 300, q: 2, dur: 1.2, peak: 0.6, a: 0.9 });
  tone({ t, dest: d, type: 'sine', f: 880, f2: 110, dur: 1.3, peak: 0.12, a: 0.6 });
  for (let k = 0; k < 6; k++) tone({ t: t + 0.15 + k * 0.17, dest: d, type: 'square', f: k % 2 ? 1800 : 2400, dur: 0.03, peak: 0.05, a: 0.001 });
  thump(t + 1.25, d, 60, 0.5, 0.7);
}

/** 好棋連擊：一串往上爬的鈴聲（n 越大爬越高） */
export function combo(n = 3) {
  const ctx = getCtx(), d = out(); if (!d) return;
  const t = ctx.currentTime, base = [523, 659, 784, 1046, 1318];
  for (let k = 0; k < Math.min(5, 2 + Math.floor(n / 2)); k++) tone({ t: t + k * 0.07, dest: d, type: 'triangle', f: base[k], dur: 0.5, peak: 0.08, a: 0.002 });
}
