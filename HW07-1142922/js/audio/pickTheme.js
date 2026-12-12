// 選陣營畫面的配樂：全部用 Web Audio 即時合成（沒有音檔）。
// D 和聲小調、96 BPM、四小節循環（Dm → B♭ → Gm → A）：太鼓、低音、和聲墊、琶音、銅管、鐘聲、主旋律號角。
// 滑鼠滑到固拉多那一半 → 鼓和銅管變重；滑到蓋歐卡那一半 → 琶音和鐘聲變亮；另一邊退後。
// 走音樂軌（musicBus），所以音樂開關、音效比音樂大的規定都照舊。

export const THEME = { bpm: 96, steps: 16, bars: 4 };

const CHORDS = [
  { bass: 38, pad: [50, 53, 57], arp: [62, 65, 69, 74], brass: [50, 57] }, // Dm
  { bass: 34, pad: [46, 50, 53], arp: [58, 62, 65, 70], brass: [46, 53] }, // B♭
  { bass: 31, pad: [43, 46, 50], arp: [55, 58, 62, 67], brass: [43, 50] }, // Gm
  { bass: 33, pad: [45, 49, 52], arp: [57, 61, 64, 69], brass: [45, 52] }, // A
];
const LEAD = [ // [起始步, 音, 長度]
  [[0, 74, 6], [6, 69, 2], [8, 77, 4], [12, 76, 4]],
  [[0, 74, 8], [8, 70, 4], [12, 74, 4]],
  [[0, 79, 6], [6, 77, 2], [8, 74, 4], [12, 70, 4]],
  [[0, 76, 8], [8, 73, 4], [12, 69, 4]],
];
const DRUM = { 0: 1, 6: 0.6, 8: 0.8, 10: 0.5, 14: 0.6 };
const DRUM_FILL = { 0: 1, 6: 0.6, 8: 0.8, 10: 0.5, 12: 0.55, 13: 0.6, 14: 0.75, 15: 0.9 };
const BASS_STEPS = [0, 3, 6, 8, 11, 14];
const ARP_ORDER = [0, 1, 2, 3, 2, 1];

/** 第 bar 小節（自動循環）的所有音符。lean：-1 偏蓋歐卡、0 中立、+1 偏固拉多。 */
export function themeBar(bar, lean = 0) {
  const b = ((bar % THEME.bars) + THEME.bars) % THEME.bars;
  const c = CHORDS[b];
  const r = Math.max(0, lean), bl = Math.max(0, -lean);
  const k = {
    drum: (1 + 0.6 * r) * (1 - 0.35 * bl),
    brass: (1 + 1.0 * r) * (1 - 0.4 * bl),
    arp: (1 + 0.7 * bl) * (1 - 0.35 * r),
    bell: (1 + 1.5 * bl) * (1 - 0.5 * r),
  };
  const ev = [];
  const drums = b === THEME.bars - 1 ? DRUM_FILL : DRUM;
  for (const [s, g] of Object.entries(drums)) ev.push({ step: +s, voice: 'drum', midi: null, len: 1, gain: g * k.drum });
  for (let s = 2; s < THEME.steps; s += 4) ev.push({ step: s, voice: 'hat', midi: null, len: 1, gain: 0.3 });
  for (const s of BASS_STEPS) ev.push({ step: s, voice: 'bass', midi: c.bass, len: 2, gain: s === 0 ? 0.55 : 0.4 });
  for (const m of c.pad) ev.push({ step: 0, voice: 'pad', midi: m, len: THEME.steps, gain: 0.16 });
  for (let s = 0; s < THEME.steps; s++) ev.push({ step: s, voice: 'arp', midi: c.arp[ARP_ORDER[s % ARP_ORDER.length]], len: 1, gain: (s % 4 === 0 ? 0.2 : 0.13) * k.arp });
  for (const s of [0, 10]) for (const m of c.brass) ev.push({ step: s, voice: 'brass', midi: m, len: s === 0 ? 4 : 3, gain: 0.3 * k.brass });
  for (const s of [0, 8]) ev.push({ step: s, voice: 'bell', midi: c.arp[3] + 12, len: 8, gain: 0.1 * k.bell });
  for (const [s, m, len] of LEAD[b]) ev.push({ step: s, voice: 'lead', midi: m, len, gain: 0.22 });
  return ev;
}

const hz = m => 440 * 2 ** ((m - 69) / 12);

/** 在 ctx 上即時播放（排程器每 50ms 往前排 0.25 秒）。out = 音樂軌。 */
export function createPickTheme(ctx, out) {
  const stepSec = 60 / THEME.bpm / 4;
  const main = ctx.createGain(); main.gain.value = 0.0001; main.connect(out);
  // 簡單殘響：自己產生的衰減雜訊當脈衝響應
  const verb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
  verb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.32; verb.connect(wet).connect(main);
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  const env = (t0, peak, a, d, send = 0) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    g.connect(main);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(verb); }
    return g;
  };
  const osc = (type, f, t0, t1, dest, detune = 0) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
    o.connect(dest); o.start(t0); o.stop(t1 + 0.05);
    return o;
  };
  const lp = (f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = 'lowpass'; x.frequency.value = f; x.Q.value = q; return x; };

  const VOICES = {
    drum(t, e) {
      const g = env(t, 0.9 * e.gain, 0.004, 0.45, 0.25);
      const o = osc('sine', 110, t, t + 0.5, g); o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
      const n = ctx.createBufferSource(); n.buffer = noise;
      const f = lp(900); n.connect(f).connect(env(t, 0.35 * e.gain, 0.002, 0.12)); n.start(t); n.stop(t + 0.2);
    },
    hat(t, e) {
      const n = ctx.createBufferSource(); n.buffer = noise;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
      n.connect(f).connect(env(t, 0.12 * e.gain, 0.002, 0.05)); n.start(t); n.stop(t + 0.08);
    },
    bass(t, e, d) {
      const f = lp(380, 2); f.connect(env(t, 0.5 * e.gain, 0.01, d * 0.9));
      osc('sawtooth', hz(e.midi), t, t + d, f); osc('square', hz(e.midi) / 2, t, t + d, f);
    },
    pad(t, e, d) {
      const f = lp(1100); f.connect(env(t, e.gain, 0.6, d, 0.6));
      osc('sawtooth', hz(e.midi), t, t + d + 0.6, f, -7); osc('sawtooth', hz(e.midi), t, t + d + 0.6, f, 7);
    },
    arp(t, e) {
      osc('triangle', hz(e.midi), t, t + 0.25, env(t, e.gain, 0.004, 0.22, 0.5));
    },
    brass(t, e, d) {
      const f = lp(500, 3); f.connect(env(t, e.gain, 0.03, d * 0.9, 0.35));
      f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(2200, t + 0.08); f.frequency.exponentialRampToValueAtTime(700, t + d);
      osc('sawtooth', hz(e.midi), t, t + d, f, -5); osc('sawtooth', hz(e.midi), t, t + d, f, 6);
    },
    bell(t, e) {
      const g = env(t, e.gain, 0.003, 1.6, 0.8);
      osc('sine', hz(e.midi), t, t + 1.7, g);
      const g2 = env(t, e.gain * 0.4, 0.003, 0.7, 0.8); osc('sine', hz(e.midi) * 2.76, t, t + 0.8, g2);
    },
    lead(t, e, d) {
      const f = lp(1900, 1.5); f.connect(env(t, e.gain, 0.06, d * 0.95, 0.55));
      const o1 = osc('sawtooth', hz(e.midi), t, t + d, f), o2 = osc('square', hz(e.midi), t, t + d, f, 8);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.2;
      const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(hz(e.midi) * 0.012, t + 0.4);
      vib.connect(vg); vg.connect(o1.frequency); vg.connect(o2.frequency); vib.start(t); vib.stop(t + d + 0.05);
    },
  };

  let timer = 0, next = 0, step = 0, lean = 0, target = 0, stopped = false;
  function tick() {
    while (next < ctx.currentTime + 0.25) {
      lean += (target - lean) * 0.25; // 偏向慢慢轉過去，不會一下跳
      const bar = Math.floor(step / THEME.steps), s = step % THEME.steps;
      for (const e of themeBar(bar, lean)) if (e.step === s) VOICES[e.voice](next, e, e.len * stepSec);
      step++; next += stepSec;
    }
  }
  return {
    start() {
      if (timer || stopped) return;
      next = ctx.currentTime + 0.05;
      main.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
      tick(); timer = setInterval(tick, 50);
    },
    setLean(v) { target = Math.max(-1, Math.min(1, v)); },
    /** 淡出後停止並拆掉節點 */
    stop(fade = 1.2) {
      if (stopped) return; stopped = true;
      main.gain.cancelScheduledValues(ctx.currentTime);
      main.gain.setTargetAtTime(0.0001, ctx.currentTime, fade / 4);
      setTimeout(() => { clearInterval(timer); timer = 0; main.disconnect(); }, fade * 1000 + 300);
    },
  };
}
