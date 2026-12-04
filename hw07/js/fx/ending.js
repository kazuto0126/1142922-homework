// 結局演出（約 9 秒、可跳過，跳過會直接跳到最後的畫面）：
//   蓋歐卡贏「始源之海」：天色變暗、雷暴 → 蓋歐卡升起 → 一道巨浪橫掃全場 → 海面一路漲過棋盤，
//                         紅棋子浮起來漂走 → 火山被淹熄、冒出大量蒸氣 → 蓋歐卡怒吼、水柱環繞。
//   固拉多贏「始源之地」：烈日、地震 → 兩座火山狂噴 → 固拉多升起 → 流星火雨砸向海面與棋盤 →
//                         熔岩海從火山擴散、海水沸騰成蒸氣 → 藍棋子一顆顆燒毀沉沒 → 固拉多怒吼、岩漿柱環繞。
// 結束後場景停在最後的樣子（結果卡片蓋在上面），按「再來一局」時 reset() 全部還原。
import * as THREE from 'three';
import { BLUE, RED } from '../core/rules.js';
import { SEA, LAND, OCEAN_Y, BOARD_TOP, VOLCANO, floodLevel, lavaRadius, burnOrder } from './endingPlan.js';
import { glowTexture, makeFireball, makeWave } from './cornerStrike.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = k => k * k * (3 - 2 * k);
const CRATERS = [V(...VOLCANO), V(-48, 7.8, -6)];
const LEG = { red: V(-5.6, 4.1, -7.6), blue: V(5.7, 3.8, -7.6) };

/** 熔岩海：深色結殼、殼縫發光、往外擴散的前緣最亮 */
function makeLavaSea() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uR: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT, uR; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float r = length(vP) * uR;                       // 0 中心 → 1 前緣（幾何是單位圓，用 scale 放大）
        vec2 p = vP * uR * 40.;
        float crust = n(p * .35 + uT * .05) * .6 + n(p * 1.1 - uT * .1) * .4;
        float cracks = smoothstep(.48, .5, crust) * (1. - smoothstep(.5, .56, crust));
        vec3 dark = vec3(.06, .025, .02), hot = vec3(2.6, .7, .12), white = vec3(3.2, 2., .9);
        vec3 c = mix(dark, hot * .55, smoothstep(.2, .9, n(p * .2 + uT * .2)) * .35);
        c += hot * cracks * 1.4;
        float front = smoothstep(.86, .99, r);
        c = mix(c, white, front * .8);
        float a = 1. - smoothstep(.97, 1., r);
        gl_FragColor = vec4(c, a);
      }`,
    transparent: true, depthWrite: true, toneMapped: false,
  });
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 160), mat);
  m.rotation.x = -Math.PI / 2;
  return m;
}

export function createEnding({ stage, fx, discs, board, summons, backdrop, sfx, root }) {
  const scene = stage.scene, cam = stage.camera, controls = stage.controls;
  const glowTex = glowTexture();
  const wave = makeWave(); wave.visible = false; wave.rotation.y = -Math.PI / 2; wave.scale.set(2.1, 3, 3); // 寬約 42：橫掃棋盤，但不會穿過鏡頭 scene.add(wave);
  const lava = makeLavaSea(); lava.visible = false; scene.add(lava);
  const meteors = Array.from({ length: 7 }, () => { const m = makeFireball(glowTex); m.visible = false; scene.add(m); return { m, t0: -1, from: V(0, 0, 0), to: V(0, 0, 0) }; });
  (scene.userData.warm ||= []).push(wave, lava, ...meteors.map(o => o.m)); // 開場暖機時一起編譯

  // 會被改到、reset 要還原的東西
  const landMats = [];
  stage.land.traverse(o => { if (o.isMesh && o.material.emissive) landMats.push([o.material, o.material.emissiveIntensity]); });
  const key = stage.lights.key, keyBase = { i: key.intensity, c: key.color.clone() }, expBase = stage.renderer.toneMappingExposure;

  let run = null; // 正在播的演出

  function overlay() {
    const el = document.createElement('section');
    el.className = 'opening ending';
    el.innerHTML = '<i class="bar top"></i><i class="bar bottom"></i><p class="skip">點一下畫面或按 Esc 跳過</p>';
    root.appendChild(el);
    return el;
  }

  /** 依關鍵格算鏡頭（第一格是演出開始時玩家的視角） */
  function camPath(keys, t) {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1], k = smooth(clamp01((t - a.t) / (b.t - a.t)));
    return { pos: a.pos.clone().lerp(b.pos, k), target: a.target.clone().lerp(b.target, k) };
  }

  // ---------- 蓋歐卡：始源之海 ----------
  function seaScript(r) {
    const red = []; for (let i = 0; i < 64; i++) if (discs.get(i) === RED) red.push(i);
    const drift = red.map(i => { const p = board.cellCenter(i, 0), a = Math.atan2(p.z, p.x) + (Math.random() - 0.5) * 0.8; return { i, dx: Math.cos(a) * (0.5 + Math.random() * 0.6), dz: Math.sin(a) * (0.5 + Math.random() * 0.6), spin: (Math.random() - 0.5) * 2, ph: Math.random() * 6 }; });
    r.keys = [
      { t: 0, pos: r.saved.pos, target: r.saved.target },
      { t: 1.3, pos: V(0, 10, 24), target: V(2, 3, -6) },
      { t: 3.2, pos: V(-4, 6.5, 26), target: V(0, 2, 0) },
      { t: 5.0, pos: V(6, 2.4, 11), target: V(2, 2.2, -6) },
      { t: 7.6, pos: V(1.5, 3.4, 4.5), target: LEG.blue.clone().setY(4.6) },
      { t: 99, pos: V(1.5, 3.4, 4.5), target: LEG.blue.clone().setY(4.6) },
    ];
    r.events = [
      [SEA.storm, () => { stage.setBias(1); sfx('thunder'); backdrop.strike(); stage.flashSky(0x9fd0ff, 500); }],
      [SEA.kyogre, () => summons.rise(BLUE, 1300)],
      [1.2, () => { sfx('thunder'); backdrop.strike(); }],
      [SEA.wave, () => { sfx('tier-blue-2'); stage.surge(1.4, 7000); }],
      [3.0, () => { sfx('thunder'); backdrop.strike(); stage.flashSky(0xcfe8ff, 400); }],
      [SEA.drown, () => sfx('whoosh')],
      [SEA.roar, () => {
        summons.roar(BLUE); stage.shake(0.5); stage.flashSky(0x3aa8ff, 900); backdrop.strike();
        const at = V(0, floodLevel(SEA.roar), 0);
        for (let k = 0; k < 3; k++) setTimeout(() => fx.shock(at, 0x2ab0ff, { to: 10 + k * 3, ms: 800 + k * 120, opacity: 0.9 - k * 0.2 }), k * 150);
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; fx.pillar(V(LEG.blue.x + Math.cos(a) * 7, floodLevel(SEA.roar), LEG.blue.z + Math.sin(a) * 5), BLUE, { h: 7 + Math.random() * 4, r: 0.5, ms: 2400, delay: i * 40 }); } // 水柱圍著蓋歐卡沖天
      }],
      [6.4, () => { sfx('thunder'); backdrop.strike(); }],
    ];
    r.update = (t, dt) => {
      stage.setSkyDark(0.55 * smooth(clamp01(t / 1.2)));
      // 暴雨：越來越大
      const rain = Math.round(6 + 26 * clamp01(t / 3));
      for (let k = 0; k < 2; k++) fx.emit({ at: V(cam.position.x * 0.5 + Math.random() * 16 - 8, 10, cam.position.z * 0.5 + Math.random() * 16 - 8), count: rain, palette: 'water', speed: 0.2, up: -14, life: 0.9, size: 0.09, gravity: 12, radius: 8 });
      // 巨浪：從海那側（+x）橫掃到火山（-x）
      const wk = clamp01((t - SEA.wave) / 3.2);
      wave.visible = wk > 0 && wk < 1;
      if (wave.visible) {
        wave.position.set(70 - 150 * wk, floodLevel(t) - 0.6, -2);
        wave.material.uniforms.uA.value = Math.min(1, wk * 6, (1 - wk) * 6);
        wave.material.uniforms.uT.value = t;
        if (Math.random() < 0.6) fx.emit({ at: V(wave.position.x + 4, floodLevel(t) + 6, Math.random() * 30 - 15), count: 12, palette: 'water', speed: 2, up: 4, life: 1.1, size: 0.35, gravity: 8, radius: 3 });
      }
      // 海面上漲
      const lvl = floodLevel(t);
      stage.ocean.position.y = lvl;
      // 紅棋子：海水漫上來就浮起、漂走、翻滾
      const wet = clamp01((lvl - (BOARD_TOP - 0.1)) / 0.4);
      for (const d of drift) {
        const m = discs.meshes[d.i];
        if (wet <= 0) continue;
        const age = Math.max(0, t - SEA.drown);
        m.position.set(d.dx * age * age * 0.5, Math.max(0.085, lvl - BOARD_TOP + 0.05 + Math.sin(t * 2.4 + d.ph) * 0.08), d.dz * age * age * 0.5);
        m.rotation.set(Math.sin(t * 1.7 + d.ph) * 0.35 * wet, d.spin * age, Math.cos(t * 1.3 + d.ph) * 0.3 * wet);
      }
      // 火山被淹：岩漿光熄掉、冒蒸氣
      const out = clamp01((t - SEA.drown) / 2.5);
      for (const [m, base] of landMats) m.emissiveIntensity = base * (1 - out * 0.85);
      if (out > 0 && out < 1 && Math.random() < 0.7) {
        const c = CRATERS[Math.random() < 0.6 ? 0 : 1];
        fx.emit({ at: c.clone().add(V(Math.random() * 6 - 3, 0, Math.random() * 6 - 3)), count: 10, palette: 'smoke', speed: 1.5, up: 7, life: 2.4, size: 2.2, gravity: -1.5, radius: 3 });
      }
    };
    r.final = () => { stage.setBias(1); stage.setSkyDark(0.55); r.update(SEA.hold, 0); wave.visible = false; };
  }

  // ---------- 固拉多：始源之地 ----------
  function landScript(r) {
    const blue = []; for (let i = 0; i < 64; i++) if (discs.get(i) === BLUE) blue.push(i);
    const order = burnOrder(blue, i => board.cellCenter(i, 0).toArray());
    const burnAt = new Map(order.map((i, k) => [i, LAND.burn + k * 0.07]));
    let nextMeteor = LAND.meteors, mi = 0;
    r.keys = [
      { t: 0, pos: r.saved.pos, target: r.saved.target },
      { t: 0.9, pos: V(16, 8, 18), target: V(-16, 6, -14) },
      { t: 2.2, pos: V(5, 3.6, 7), target: LEG.red.clone().setY(5) },
      { t: 4.3, pos: V(14, 17, 22), target: V(-8, 0, -6) },
      { t: 5.3, pos: V(3, 3.4, 7.5), target: V(-0.5, 0, -0.5) },
      { t: 7.6, pos: V(2.2, 1.8, 5.5), target: LEG.red.clone().setY(6) },
      { t: 99, pos: V(2.2, 1.8, 5.5), target: LEG.red.clone().setY(6) },
    ];
    r.events = [
      [LAND.sun, () => { stage.setBias(-1); stage.flashSky(0xffb040, 1400); sfx('quake'); }],
      [LAND.erupt, () => { sfx('tier-red-4'); stage.shake(0.5); }],
      [LAND.groudon, () => summons.rise(RED, 1300)],
      [LAND.spread, () => { lava.visible = true; sfx('tier-red-2'); }],
      [LAND.burn, () => sfx('tier-red-3')],
      [LAND.roar, () => {
        summons.roar(RED); stage.shake(0.7); stage.flashSky(0xff3a08, 900);
        const at = V(0, 0.1, 0);
        for (let k = 0; k < 3; k++) setTimeout(() => fx.shock(at, 0xff5a14, { to: 10 + k * 3, ms: 800 + k * 120, opacity: 0.9 - k * 0.2, teeth: 28, jag: 0.06 }), k * 150);
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; fx.pillar(V(LEG.red.x + Math.cos(a) * 7, -0.3, LEG.red.z + Math.sin(a) * 5), RED, { h: 7 + Math.random() * 4, r: 0.5, ms: 2400, delay: i * 40 }); } // 岩漿柱圍著固拉多
      }],
    ];
    r.update = (t, dt) => {
      // 烈日：主光變強變暖、曝光拉高
      const sun = smooth(clamp01(t / 1.2));
      key.intensity = keyBase.i * (1 + sun * 1.2); key.color.copy(keyBase.c).lerp(new THREE.Color(0xffa860), sun * 0.6);
      stage.renderer.toneMappingExposure = expBase * (1 + sun * 0.18);
      if (t > LAND.erupt && t < LAND.end) stage.shake(0.12 + Math.random() * 0.1);
      for (const [m, base] of landMats) m.emissiveIntensity = base * (1 + sun * 1.6);
      // 火山狂噴
      if (t > LAND.erupt && t < LAND.hold) CRATERS.forEach((c, ci) => {
        const big = ci === 0 ? 1 : 0.6;
        // 岩漿噴泉：又粗又高，噴到 30 多公尺再落回山坡
        fx.emit({ at: c, count: Math.round(18 * big), palette: 'lava', speed: 4.5, up: 30 * big, life: 2.6, size: 1.3, gravity: 11, radius: 2.4 });
        // 火山灰柱：深色、巨大、一路往上翻滾
        if (Math.random() < 0.7) fx.emit({ at: c.clone().setY(c.y + 4), count: 3, palette: 'smoke', speed: 1.4, up: 9 * big, life: 4, size: 7 * big, gravity: -1.2, radius: 2.5 });
        // 火山彈：大塊的熔岩往外拋
        if (Math.random() < 0.25) fx.emit({ at: c, count: 4, palette: 'lava', speed: 12, up: 18, life: 2.4, size: 1.8, gravity: 12, radius: 1 });
      });
      // 流星火雨
      while (t >= nextMeteor && nextMeteor < LAND.burn) {
        const o = meteors[mi++ % meteors.length];
        o.t0 = nextMeteor; o.from.copy(CRATERS[0]);
        const a = Math.random() * Math.PI * 2, d = 4 + Math.random() * 14;
        o.to.set(Math.cos(a) * d, 0, Math.sin(a) * d);
        o.m.visible = true;
        nextMeteor += 0.32;
      }
      for (const o of meteors) {
        if (o.t0 < 0) continue;
        const k = (t - o.t0) / 1.1;
        if (k >= 1) {
          o.t0 = -1; o.m.visible = false;
          const onSea = o.to.length() > 6.2;
          fx.shock(o.to.clone().setY(onSea ? stage.ocean.position.y + 0.2 : 0.1), 0xff6a18, { to: 4, ms: 500, teeth: 14, jag: 0.09 });
          fx.emit({ at: o.to.clone().setY(0.3), count: 50, palette: 'lava', speed: 4, up: 8, life: 1.2, size: 0.4, gravity: 10, radius: 0.6 });
          if (onSea) fx.emit({ at: o.to.clone().setY(0), count: 16, palette: 'smoke', speed: 1.5, up: 5, life: 2, size: 2, gravity: -1, radius: 1.5 });
          stage.shake(0.35);
          continue;
        }
        const p = o.from.clone().lerp(o.to, k); p.y += Math.sin(k * Math.PI) * 14;
        o.m.position.copy(p); o.m.rotation.x += dt * 5;
        if (Math.random() < 0.8) fx.emit({ at: p, count: 3, palette: 'lava', speed: 0.4, up: 0.5, life: 0.6, size: 0.5, gravity: 1 });
      }
      // 熔岩海擴散，前緣把海水煮成蒸氣
      const R = lavaRadius(t);
      if (R > 0) {
        lava.visible = true;
        lava.position.set(VOLCANO[0], OCEAN_Y + 0.12 + 1.1 * clamp01((t - LAND.spread) / 4), VOLCANO[2]);
        lava.scale.setScalar(Math.max(0.01, R));
        lava.material.uniforms.uT.value = t;
        if (R < 94) for (let k = 0; k < 3; k++) {
          const a = Math.random() * Math.PI * 2, p = V(VOLCANO[0] + Math.cos(a) * R, lava.position.y, VOLCANO[2] + Math.sin(a) * R);
          if (p.distanceTo(cam.position) < 60) fx.emit({ at: p, count: 6, palette: 'smoke', speed: 1, up: 5, life: 2.2, size: 2.4, gravity: -1.2, radius: 1.5 });
        }
      }
      stage.ocean.position.y = OCEAN_Y - 0.6 * clamp01((t - LAND.spread) / 4);
      // 藍棋子：一顆顆燒起來、壓扁、沉下去
      for (const [i, t0] of burnAt) {
        const k = (t - t0) / 0.6, m = discs.meshes[i];
        if (k < 0) continue;
        if (k < 0.08 && !m.userData.burned) { m.userData.burned = true; fx.emit({ at: board.cellCenter(i, 0.2), count: 26, palette: 'lava', speed: 1.5, up: 4, life: 0.9, size: 0.3, gravity: 6 }); fx.emit({ at: board.cellCenter(i, 0.3), count: 4, palette: 'smoke', speed: 0.5, up: 2, life: 1.6, size: 0.8, gravity: -1 }); }
        const s = 1 - clamp01(k);
        m.scale.set(1 + (1 - s) * 0.3, Math.max(0.01, s), 1 + (1 - s) * 0.3);
        m.position.y = 0.085 - (1 - s) * 0.12;
        if (k >= 1) m.visible = false;
      }
    };
    r.final = () => { stage.setBias(-1); r.update(LAND.hold, 0); meteors.forEach(o => { o.t0 = -1; o.m.visible = false; }); };
  }

  function finish() {
    if (!run) return;
    const r = run;
    r.stop(); window.removeEventListener('keydown', r.onKey); r.el.classList.add('out'); setTimeout(() => r.el.remove(), 600);
    if (r.t < r.hold) { // 跳過：直接跳到最後的樣子
      const risen = r.events.find(ev => ev[0] === r.riseT)?.done;
      for (const ev of r.events) ev.done = true;
      if (!risen) summons.rise(r.side, 10); // 神獸一定要站在最後的畫面裡
      r.final();
      const end = camPath(r.keys, r.hold); cam.position.copy(end.pos); controls.target.copy(end.target); cam.lookAt(controls.target);
    }
    r.resolve();
  }

  return {
    async play(winner) {
      if (winner !== BLUE && winner !== RED) { await new Promise(res => setTimeout(res, 600)); return; }
      const r = { t: 0, saved: { pos: cam.position.clone(), target: controls.target.clone(), enabled: controls.enabled } };
      controls.enabled = false; stage.freeCamera(true);
      r.side = winner;
      if (winner === BLUE) { seaScript(r); r.hold = SEA.hold; r.riseT = SEA.kyogre; } else { landScript(r); r.hold = LAND.hold; r.riseT = LAND.groudon; }
      r.el = overlay();
      r.el.addEventListener('click', () => finish());
      r.onKey = e => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') finish(); };
      window.addEventListener('keydown', r.onKey);
      run = r;
      const done = new Promise(res => { r.resolve = res; });
      r.stop = stage.onFrame(dt => {
        r.t += dt;
        for (const ev of r.events) if (!ev.done && r.t >= ev[0]) { ev.done = true; ev[1](); }
        r.update(r.t, dt);
        const c = camPath(r.keys, r.t);
        cam.position.copy(c.pos); controls.target.copy(c.target); cam.lookAt(controls.target);
        if (r.t >= r.hold) finish();
      });
      await done;
      run = null;
    },
    reset() {
      if (run) { const r = run; run = null; r.stop(); window.removeEventListener('keydown', r.onKey); r.el.remove(); r.resolve(); }
      stage.ocean.position.y = OCEAN_Y;
      stage.setBias(0); stage.setSkyDark(0);
      wave.visible = false; lava.visible = false;
      meteors.forEach(o => { o.t0 = -1; o.m.visible = false; });
      for (const [m, base] of landMats) m.emissiveIntensity = base;
      key.intensity = keyBase.i; key.color.copy(keyBase.c); stage.renderer.toneMappingExposure = expBase;
      discs.meshes.forEach(m => { m.userData.burned = false; m.rotation.set(0, 0, 0); });
      summons.dismiss();
      stage.freeCamera(false);
      stage.resetView(); controls.enabled = true;
    },
  };
}
