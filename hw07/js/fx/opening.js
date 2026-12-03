// 開場動畫：參考使用者給的影片開頭兩隻神獸登場的分鏡（設計文件.md 5.11），畫面全部用本作的場景重做。
//   鏡頭 1 固拉多：火山口岩漿噴發、碎石飛散，固拉多從岩漿裡升起怒吼。
//   鏡頭 2 蓋歐卡：兩根水龍捲之間落雷，蓋歐卡破海而出、張開胸鰭飛向鏡頭，鏡頭衝上天空。
//   鏡頭 3 天空之柱：塔頂上空的雲捲成暴風漩渦，翠綠的光一閃，接標題畫面。
// 點畫面或按 Esc 可以跳過。有使用者做的模型（Emerge／Breach／Glide 動畫）就用模型，沒有就用發光剪影。
import * as THREE from 'three';
import { SHOTS, TOTAL, shotAt } from './openingPlan.js';
import { silhouetteTexture } from './silhouettes.js';
import { loadModel, modelActor } from './models.js';

const CRATER = new THREE.Vector3(-34, 11.8, -26);     // 大火山的火山口（scene.js 的 makeLand）
const SPOUTS = [new THREE.Vector3(22, -1.6, -32), new THREE.Vector3(40, -1.6, -36)];
const BREACH = new THREE.Vector3(31, 0, -31);         // 蓋歐卡出水的位置（兩根水龍捲中間）
const PILLAR = new THREE.Vector3(34, -3, -185);       // 天空之柱（backdrop.js）
const TITLE_POSE = { pos: new THREE.Vector3(0, 4.2, 15), target: new THREE.Vector3(0, 3.2, -6) }; // 接標題畫面的鏡頭

const smooth = k => k * k * (3 - 2 * k);
const clamp01 = k => Math.max(0, Math.min(1, k));
const span = (k, a, b) => clamp01((k - a) / (b - a));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function glowTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 演員：holder 的原點是「腳底」。先用剪影，模型載入後換成模型。 */
function legend(scene, id, size, color, flip, faceDir, glowTex) {
  const holder = new THREE.Group();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  const body = new THREE.Sprite(new THREE.SpriteMaterial({ map: silhouetteTexture(id, flip), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false }));
  body.scale.setScalar(size); halo.scale.setScalar(size * 1.6);
  body.position.y = halo.position.y = size * 0.45;
  body.renderOrder = 6; halo.renderOrder = 5;
  holder.add(halo, body);
  holder.visible = false;
  scene.add(holder);
  const st = { holder, body, halo, actor: null };
  loadModel(id).then(gltf => {
    if (!gltf) return;
    const actor = modelActor(gltf, size * 0.9, faceDir);
    holder.add(actor.group);
    body.visible = false; halo.scale.setScalar(size * 1.1);
    st.actor = actor;
  });
  st.set = (alpha, glow = 1) => {
    body.material.opacity = alpha;
    halo.material.opacity = alpha * glow * (st.actor ? 0.3 : 0.6);
    st.actor?.setOpacity(alpha); st.actor?.glow(glow);
  };
  st.play = (...names) => { for (const n of names) if (st.actor?.play(n)) return true; return false; };
  return st;
}

/** 水龍捲：上寬下窄的旋轉水柱（著色器畫螺旋條紋）。 */
function waterspout() {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 40, 24, true);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5; // 0～1
    const r = 4.6 - 3.0 * Math.sin(Math.min(1, y * 2.2) * Math.PI * 0.5) + 3.2 * Math.pow(y, 2.2);
    p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); p.setY(i, y * 58);
  }
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uA: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uA;
      void main(){
        float n = sin(vUv.x * 50.0 + vUv.y * 34.0 - uTime * 9.0) * 0.5 + 0.5;
        float n2 = sin(vUv.x * 19.0 - vUv.y * 11.0 - uTime * 5.0) * 0.5 + 0.5;
        float a = (0.12 + 0.5 * n * n2) * smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
        vec3 c = mix(vec3(0.3, 0.4, 0.5), vec3(0.8, 0.9, 0.97), n * n2);
        gl_FragColor = vec4(c, a * uA);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.visible = false; m.renderOrder = 3;
  return m;
}

/** 暴風漩渦：天空之柱上空一大片往中心捲的暗雲，中心會閃一下翠綠的光。 */
function vortex() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uA: { value: 0 }, uGreen: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uA; uniform float uGreen;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
        float sw = a * 3.0 + log(r + 0.02) * 7.0 - uTime * 1.6;
        float bands = sin(sw) * 0.5 + 0.5;
        float fine = sin(sw * 3.7 + r * 20.0) * 0.5 + 0.5;
        vec3 dark = vec3(0.01, 0.018, 0.04), light = vec3(0.11, 0.15, 0.22);
        vec3 col = mix(dark, light, (bands * 0.75 + fine * 0.25) * smoothstep(0.04, 0.5, r));
        col += vec3(0.1, 0.85, 0.4) * uGreen * (exp(-r * 10.0) * 1.8 + bands * exp(-r * 3.5) * 0.3);
        float alpha = uA * smoothstep(1.0, 0.7, r) * (0.75 + 0.25 * bands);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const m = new THREE.Mesh(new THREE.CircleGeometry(95, 96), mat);
  m.rotation.x = Math.PI / 2; // 面朝下
  m.position.set(PILLAR.x, 62, PILLAR.z + 15);
  m.visible = false; m.renderOrder = 2;
  return m;
}

/** 噴發時飛出去的碎石（有 debris_rocks 模型就用模型的岩塊）。 */
function debrisSet(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a1a14, roughness: 0.95, flatShading: true, emissive: 0xff4a08, emissiveIntensity: 0.35 });
  const rocks = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + Math.random() * 0.7, 0), mat);
    m.visible = false; m.castShadow = true;
    scene.add(m);
    rocks.push({ m, v: new THREE.Vector3(), spin: new THREE.Vector3() });
  }
  loadModel('debris_rocks').then(gltf => {
    if (!gltf) return;
    const geos = [];
    gltf.scene.traverse(o => { if (o.isMesh) geos.push(o); });
    if (!geos.length) return;
    rocks.forEach((r, i) => { const src = geos[i % geos.length]; r.m.geometry = src.geometry; r.m.material = src.material; });
  });
  return {
    launch(at) {
      for (const r of rocks) {
        const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 7;
        r.m.position.copy(at); r.m.visible = true;
        r.v.set(Math.cos(a) * s, 12 + Math.random() * 12, Math.sin(a) * s);
        r.spin.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      }
    },
    update(dt) {
      for (const r of rocks) {
        if (!r.m.visible) continue;
        r.v.y -= 22 * dt;
        r.m.position.addScaledVector(r.v, dt);
        r.m.rotation.x += r.spin.x * dt; r.m.rotation.y += r.spin.y * dt; r.m.rotation.z += r.spin.z * dt;
        if (r.m.position.y < -4) r.m.visible = false;
      }
    },
    hide() { rocks.forEach(r => { r.m.visible = false; }); },
  };
}

/** 畫面上的遮罩：電影黑邊、轉場閃光、速度線、跳過提示。 */
function overlay(root) {
  const el = document.createElement('section');
  el.className = 'opening';
  el.innerHTML = `<i class="bar top"></i><i class="bar bottom"></i><canvas class="speed"></canvas><i class="flash"></i>
    <p class="skip">點一下畫面或按 Esc 跳過</p>`;
  root.appendChild(el);
  const cv = el.querySelector('.speed'), ctx = cv.getContext('2d'), flash = el.querySelector('.flash');
  return {
    el,
    flash(color, ms = 400, peak = 1) {
      flash.style.transition = 'none'; flash.style.background = color; flash.style.opacity = peak;
      void flash.offsetWidth;
      flash.style.transition = `opacity ${ms}ms ease-out`; flash.style.opacity = 0;
    },
    /** 放射狀速度線：k 是強度 0～1 */
    speed(k) {
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      ctx.clearRect(0, 0, w, h);
      if (k <= 0) return;
      const cx = w / 2, cy = h * 0.42, R = Math.hypot(w, h) * 0.6;
      ctx.strokeStyle = `rgba(230,245,255,${0.55 * k})`;
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2, r0 = R * (0.18 + Math.random() * 0.35), r1 = r0 + R * (0.2 + Math.random() * 0.5) * k;
        ctx.lineWidth = 1 + Math.random() * 3 * k;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
      }
    },
    close() { el.classList.add('out'); setTimeout(() => el.remove(), 600); },
  };
}

export function createOpening({ stage, fx, backdrop, sfx, root }) {
  const scene = stage.scene;
  const glowTex = glowTexture();
  const groudon = legend(scene, 'groudon', 9, 0xff5a14, false, v3(-13, 0, -18).normalize(), glowTex);
  const kyogre = legend(scene, 'kyogre', 9.5, 0x2ab0ff, true, v3(-21, 0, 36).normalize(), glowTex);
  const spouts = SPOUTS.map(p => { const m = waterspout(); m.position.copy(p); scene.add(m); return m; });
  const sky = vortex(); scene.add(sky);
  const debris = debrisSet(scene);
  // 使用者有做 volcano_crater 模型就放到火山口上
  loadModel('volcano_crater').then(gltf => {
    if (!gltf) return;
    const m = gltf.scene, box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
    const k = 4.6 / Math.max(size.x, size.z, 1e-3);
    m.scale.setScalar(k); m.position.set(CRATER.x, CRATER.y - 0.3 - box.min.y * k, CRATER.z);
    scene.add(m);
  });
  // 火山口的濃煙（一般混色，才會是暗的）
  const smokeMat = new THREE.SpriteMaterial({ map: glowTex, color: 0x3a2a26, transparent: true, depthWrite: false, opacity: 0 });
  const smokes = Array.from({ length: 10 }, () => { const s = new THREE.Sprite(smokeMat.clone()); s.visible = false; scene.add(s); return s; });

  const cam = stage.camera, target = stage.controls.target;
  const kyogrePos = new THREE.Vector3();

  /** 某個時間點每個鏡頭的鏡頭位置（純由時間決定，跳過或卡頓都不會亂） */
  function pose(id, k) {
    if (id === 'groudon') {
      const e = smooth(k);
      // 從火山的背光面（太陽在鏡頭後方）仰拍，岩漿和固拉多才不會被逆光吃掉
      return { pos: v3(-48, 6.0, -45).lerp(v3(-44.5, 8.4, -40.5), e), target: v3(-34, 10.5, -26).lerp(v3(-34, 15.5, -26), smooth(span(k, 0.25, 0.75))) };
    }
    if (id === 'kyogre') {
      const rush = smooth(span(k, 0.8, 1));
      const base = { pos: v3(8, 1.3, 9).lerp(v3(11, 2.1, 4), smooth(span(k, 0, 0.8))), target: kyogrePos.clone().add(v3(0, 2.5, 0)).lerp(v3(31, 7, -31), k < 0.22 ? 1 : 0.35) };
      return { pos: base.pos.lerp(v3(13, 34, -4), rush), target: base.target.lerp(v3(26, 95, -70), rush) };
    }
    // pillar：最後 30% 拉回標題畫面的鏡頭
    const look = { pos: v3(20, 2.2, -108).lerp(v3(22, 4.5, -116), smooth(k)), target: v3(34, 28, -185).lerp(v3(34, 50, -180), smooth(span(k, 0, 0.7))) };
    const back = smooth(span(k, 0.7, 1));
    return { pos: look.pos.lerp(TITLE_POSE.pos, back), target: look.target.lerp(TITLE_POSE.target, back) };
  }

  let ui = null, elapsed = -1, resolveDone = null, stopFrame = null, events = [];
  const at = (t, fn) => events.push({ t, fn, done: false });

  function setupEvents() {
    events = [];
    const G = SHOTS[0].start, K = SHOTS[1].start, P = SHOTS[2].start;
    // ---- 鏡頭 1：固拉多 ----
    at(G + 0.0, () => { sfx('quake'); stage.setBias(-1); stage.sky.material.uniforms.uBias.value = -1; stage.setSkyDark(0.6); backdrop.rain.visible = false; ui.flash('#000', 700); });
    for (let i = 0; i < 6; i++) at(G + 0.1 + i * 0.14, () => fx.emit({ at: CRATER, count: 26, palette: 'lava', speed: 2, up: 7, life: 0.9, size: 0.5, gravity: 12, radius: 1.2 }));
    at(G + 0.9, () => {
      fx.emit({ at: CRATER, count: 220, palette: 'lava', speed: 7, up: 16, life: 1.6, size: 0.7, gravity: 14, radius: 1.5 });
      fx.emit({ at: CRATER, count: 80, palette: 'rock', speed: 6, up: 12, life: 1.4, size: 0.6, gravity: 16, radius: 1.2 });
      fx.ring(CRATER.clone().setY(CRATER.y + 0.2), 0xff6a10, { to: 9, ms: 700 });
      debris.launch(CRATER.clone().setY(CRATER.y + 0.5));
      stage.flashSky(0xff3a08, 900); stage.shake(0.55);
      smokes.forEach((s, i) => { s.visible = true; s.userData = { born: elapsed, i }; });
    });
    at(G + 1.0, () => { groudon.holder.visible = true; groudon.play('Emerge', 'Appear'); });
    at(G + 2.3, () => {
      sfx('roar-groudon'); groudon.play('Roar'); stage.shake(0.45);
      fx.ring(CRATER.clone().setY(CRATER.y + 3), 0xffb040, { to: 12, ms: 900, opacity: 0.7 });
    });
    at(K - 0.15, () => ui.flash('#ff5a14', 450, 0.85));
    // ---- 鏡頭 2：蓋歐卡 ----
    at(K + 0.0, () => {
      groudon.holder.visible = false; debris.hide(); smokes.forEach(s => { s.visible = false; });
      stage.setBias(1); stage.sky.material.uniforms.uBias.value = 1; stage.setSkyDark(0.35); backdrop.rain.visible = true;
      spouts.forEach(s => { s.visible = true; });
    });
    at(K + 0.3, () => { sfx('thunder'); backdrop.strike({ x: BREACH.x, z: BREACH.z - 4 }); });
    at(K + 0.8, () => {
      kyogre.holder.visible = true; kyogre.play('Breach', 'Appear');
      stage.surge(1, 2600);
      for (let i = 0; i < 3; i++) setTimeout(() => fx.emit({ at: BREACH.clone().setY(-1), count: 120, palette: 'water', speed: 6, up: 15, life: 1.4, size: 0.6, gravity: 14, radius: 2.5 }), i * 90);
      fx.ring(BREACH.clone().setY(-1.4), 0x9fe8ff, { to: 10, ms: 900 });
    });
    at(K + 1.25, () => { sfx('roar-kyogre'); kyogre.play('Glide'); });
    at(K + 2.75, () => sfx('whoosh'));
    at(SHOTS[1].end - 0.12, () => ui.flash('#e8f6ff', 600, 1));
    // ---- 鏡頭 3：天空之柱 ----
    at(P + 0.0, () => {
      kyogre.holder.visible = false; spouts.forEach(s => { s.visible = false; });
      stage.setBias(0.35); stage.sky.material.uniforms.uBias.value = 0.35; stage.setSkyDark(0.45);
      sky.visible = true;
    });
    at(P + 0.45, () => { sfx('thunder'); backdrop.strike({ x: PILLAR.x + 12, z: PILLAR.z + 40 }); });
    at(P + 1.25, () => sfx('start'));
  }

  function frame(dt) {
    if (elapsed < 0) return;
    elapsed += dt;
    for (const e of events) if (!e.done && elapsed >= e.t) { e.done = true; e.fn(); }
    const s = shotAt(Math.min(elapsed, TOTAL));
    if (!s) return;
    const t = elapsed;

    // 固拉多：從火山口下面升起，紋路由暗轉亮
    if (groudon.holder.visible) {
      const k = span(t, SHOTS[0].start + 1.0, SHOTS[0].start + 2.4);
      groudon.holder.position.set(CRATER.x, CRATER.y - 7.5 + 6.8 * (1 - Math.pow(1 - k, 3)), CRATER.z);
      groudon.set(clamp01(k * 2.5), 0.2 + 0.8 * k + (t > SHOTS[0].start + 2.3 ? 0.4 : 0));
      if (k < 1 && Math.random() < 0.5) fx.emit({ at: CRATER, count: 6, palette: 'lava', speed: 3, up: 6, life: 0.7, size: 0.4, radius: 2 });
      if (t < SHOTS[0].start + 2.4) stage.shake(0.12);
    }
    for (const sp of smokes) {
      if (!sp.visible) continue;
      const age = t - sp.userData.born, i = sp.userData.i;
      sp.position.set(CRATER.x + Math.sin(i * 2.1) * 2 + age * 1.5, CRATER.y + 1 + age * (4 + i * 0.6), CRATER.z + Math.cos(i * 1.7) * 2);
      sp.scale.setScalar(4 + age * 6);
      sp.material.opacity = 0.75 * clamp01(1 - age / 3);
    }
    debris.update(dt);

    // 蓋歐卡：在兩根水龍捲中間破海而出，張開胸鰭沿弧線飛向鏡頭
    const K0 = SHOTS[1].start;
    spouts.forEach((m, i) => {
      m.material.uniforms.uTime.value = t + i;
      m.material.uniforms.uA.value = clamp01((t - K0) / 0.6) * (1 - span(t, SHOTS[1].end - 0.4, SHOTS[1].end));
      m.rotation.y = t * (0.6 + i * 0.2);
    });
    if (kyogre.holder.visible) {
      const up = span(t, K0 + 0.8, K0 + 1.4), fly = span(t, K0 + 1.3, K0 + 3.3);
      kyogrePos.copy(BREACH).setY(-8 + 13 * (1 - Math.pow(1 - up, 2)));
      const end = v3(12.5, 3.2, -1.5), mid = v3(24, 8, -18);
      if (fly > 0) { // 二次貝茲曲線：出水點 → 高處 → 鏡頭前
        const e = smooth(fly), a = BREACH.clone().setY(5);
        kyogrePos.copy(a.multiplyScalar((1 - e) * (1 - e)).add(mid.clone().multiplyScalar(2 * e * (1 - e))).add(end.clone().multiplyScalar(e * e)));
      }
      kyogre.holder.position.copy(kyogrePos);
      kyogre.set(clamp01(up * 3), 0.4 + 0.6 * up);
      if (up > 0 && up < 1) fx.emit({ at: kyogrePos.clone().setY(Math.max(-1, kyogrePos.y)), count: 8, palette: 'water', speed: 2, up: 6, life: 0.8, size: 0.45, radius: 1.5 });
    } else if (t < K0 + 0.8) kyogrePos.copy(BREACH).setY(-8);
    ui.speed(s.id === 'kyogre' ? smooth(span(s.k, 0.78, 0.97)) : 0);

    // 天空之柱上空的漩渦
    const P0 = SHOTS[2].start;
    if (sky.visible) {
      sky.material.uniforms.uTime.value = t;
      sky.material.uniforms.uA.value = clamp01((t - P0) / 1.0) * (1 - span(t, TOTAL - 0.5, TOTAL));
      sky.material.uniforms.uGreen.value = Math.sin(clamp01((t - P0 - 1.0) / 0.9) * Math.PI);
      sky.rotation.z = t * 0.05;
    }

    const p = pose(s.id, s.k);
    cam.position.copy(p.pos); target.copy(p.target);
    cam.lookAt(target);
    if (elapsed >= TOTAL) finish();
  }

  function cleanup() {
    groudon.holder.visible = false; kyogre.holder.visible = false;
    spouts.forEach(s => { s.visible = false; }); sky.visible = false; debris.hide();
    smokes.forEach(s => { s.visible = false; });
    stage.setBias(0); stage.sky.material.uniforms.uBias.value = 0; stage.surge(0, 10); stage.setSkyDark(0); backdrop.rain.visible = true;
    cam.position.copy(TITLE_POSE.pos); target.copy(TITLE_POSE.target);
  }

  function finish() {
    if (elapsed < 0) return;
    elapsed = -1;
    stopFrame?.(); stopFrame = null;
    window.removeEventListener('keydown', onKey);
    cleanup();
    ui.close();
    resolveDone?.();
  }
  const onKey = e => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') finish(); };

  return {
    /** 播放開場；跳過或播完時 resolve。 */
    play() {
      ui = overlay(root);
      ui.el.addEventListener('click', () => finish());
      window.addEventListener('keydown', onKey);
      setupEvents();
      elapsed = 0;
      stopFrame = stage.onFrame(dt => frame(dt));
      return new Promise(r => { resolveDone = r; });
    },
    skip: () => finish(),
    get time() { return elapsed; },
  };
}
