// 開場動畫：參考使用者給的影片開頭兩隻神獸登場的分鏡（設計文件.md 5.11），畫面全部用本作的場景重做。
//   鏡頭 1 固拉多：貼坡衝向火山口、噴發、固拉多從岩漿池升起（滑動變焦），怒吼時急推特寫。
//   鏡頭 2 蓋歐卡：貼海面衝刺、落雷，蓋歐卡破海而出，滑翔從鏡頭頭頂掠過，鏡頭衝上天空。
//   鏡頭 3 天空之柱：塔頂上空的雲捲成暴風漩渦，翠綠的光一閃，接標題畫面。
// 點畫面或按 Esc 可以跳過。有使用者做的模型（Emerge／Breach／Glide 動畫）就用模型，沒有就用發光剪影。
import * as THREE from 'three';
import { SHOTS, TOTAL, shotAt } from './openingPlan.js';
import { silhouetteTexture } from './silhouettes.js';
import { loadModel, modelActor } from './models.js';
import { uploadTextures, renderEach } from '../stage/warmup.js';
import { cry } from '../audio/cries.js';

const CRATER = new THREE.Vector3(-34, 11.8, -26);     // 大火山的火山口（scene.js 的 makeLand）
const SPOUTS = [new THREE.Vector3(22, -1.6, -32), new THREE.Vector3(40, -1.6, -36)];
const BREACH = new THREE.Vector3(31, 0, -31);         // 蓋歐卡出水的位置（兩根水龍捲中間）
const PILLAR = new THREE.Vector3(34, -3, -185);       // 天空之柱（backdrop.js）
const TITLE_POSE = { pos: new THREE.Vector3(0, 4.2, 15), target: new THREE.Vector3(0, 3.2, -6) }; // 接標題畫面的鏡頭

const GU = new THREE.Vector3(-13, 0, -18).normalize();           // 固拉多面向的方向（背光面，太陽在鏡頭後方）
const GS = new THREE.Vector3(-GU.z, 0, GU.x);                     // 和 GU 垂直的水平方向（鏡頭橫移用）
const G_TALL = 6;                                                 // 固拉多在開場的身高：剛好站進加寬的火山口
const smooth = k => k * k * (3 - 2 * k);
const outCubic = k => 1 - Math.pow(1 - k, 3);
const inCubic = k => k * k * k;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = k => Math.max(0, Math.min(1, k));
const span = (k, a, b) => clamp01((k - a) / (b - a));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
/** 火山口附近的點：沿固拉多面向退 d、橫移 side、高度 y */
const gAt = (d, y, side = 0) => CRATER.clone().addScaledVector(GU, d).addScaledVector(GS, side).setY(y);
/** 依時間 lt 在關鍵格之間插值：keys = [[秒, {pos, target, fov, roll}, 緩動], ...]（緩動作用在「到這一格」的那段） */
function track(keys, lt) {
  if (lt <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, b, ez = smooth] = keys[i], [t0, a] = keys[i - 1];
    if (lt <= t1) {
      const e = ez(clamp01((lt - t0) / (t1 - t0)));
      return { pos: a.pos.clone().lerp(b.pos, e), target: a.target.clone().lerp(b.target, e), fov: lerp(a.fov, b.fov, e), roll: lerp(a.roll, b.roll, e) };
    }
  }
  return keys.at(-1)[1];
}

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
  st.loaded = loadModel(id).then(gltf => {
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
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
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
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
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
  const loaded = loadModel('debris_rocks').then(gltf => {
    if (!gltf) return;
    const geos = [];
    gltf.scene.traverse(o => { if (o.isMesh) geos.push(o); });
    if (!geos.length) return;
    rocks.forEach((r, i) => { const src = geos[i % geos.length]; r.m.geometry = src.geometry; r.m.material = src.material; });
  });
  return {
    loaded, meshes: rocks.map(r => r.m),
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
  const groudon = legend(scene, 'groudon', G_TALL / 0.9, 0xff5a14, false, GU, glowTex);
  const kyogre = legend(scene, 'kyogre', 9.5, 0x2ab0ff, true, v3(-21, 0, 36).normalize(), glowTex);
  const spouts = SPOUTS.map(p => { const m = waterspout(); m.position.copy(p); scene.add(m); return m; });
  const sky = vortex(); scene.add(sky);
  const debris = debrisSet(scene);
  // 使用者有做 volcano_crater 模型就放到火山口上
  const craterLoaded = loadModel('volcano_crater').then(gltf => {
    if (!gltf) return;
    const m = gltf.scene, box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
    // 和火山頂的火口一樣寬（scene.js 山頂半徑 11×0.36≈4），下半埋進山裡，只露出參差的火口邊緣與岩漿池
    const k = 8.9 / Math.max(size.x, size.z, 1e-3);
    m.scale.setScalar(k); m.position.set(CRATER.x, CRATER.y - box.min.y * k - size.y * k * 0.55, CRATER.z);
    scene.add(m);
  });
  // 火山口的濃煙（一般混色，才會是暗的）
  const smokeMat = new THREE.SpriteMaterial({ map: glowTex, color: 0x3a2a26, transparent: true, depthWrite: false, opacity: 0 });
  const smokes = Array.from({ length: 10 }, () => { const s = new THREE.Sprite(smokeMat.clone()); s.visible = false; scene.add(s); return s; });

  const cam = stage.camera, target = stage.controls.target;
  const kyogrePos = new THREE.Vector3();

  /**
   * 運鏡（純由時間決定，跳過或卡頓都不會亂）。fov 是視角倍率（<1 拉近），roll 是鏡頭側傾（荷蘭角）。
   * 固拉多：貼著山坡低空衝向火山口 → 噴發震退 → 升起時邊後退邊拉近（滑動變焦，背景被壓縮、主體越來越巨大）
   *        → 怒吼瞬間急推到臉部特寫＋側傾。
   * 蓋歐卡：貼海面高速衝刺（壓低、微微傾斜）→ 破海瞬間急停仰拍 → 滑翔從頭頂掠過，鏡頭跟著仰起翻轉 → 衝上天空。
   * 天空之柱：從塔底仰拍一路升到塔頂（漩渦、翠綠閃光）→ 拉回標題畫面。
   */
  function pose(id, k) {
    const shot = SHOTS.find(x => x.id === id), lt = k * (shot.end - shot.start);
    if (id === 'groudon') {
      const head = CRATER.clone().setY(CRATER.y + G_TALL * 0.88);
      return track([
        [0.0, { pos: gAt(34, 1.6, -7), target: CRATER.clone().setY(CRATER.y + 1), fov: 1.25, roll: 0.06 }],
        [1.0, { pos: gAt(17, 6.2, -2), target: CRATER.clone().setY(CRATER.y + 2), fov: 1.05, roll: 0 }, inCubic],
        [1.15, { pos: gAt(18.2, 6.6, -1.6), target: CRATER.clone().setY(CRATER.y + 2.5), fov: 1.12, roll: -0.02 }, outCubic],
        [3.35, { pos: gAt(21, 7.4, 3), target: CRATER.clone().setY(CRATER.y + G_TALL * 0.55), fov: 0.7, roll: -0.04 }],
        [3.6, { pos: gAt(19.5, 7.2, 2.6), target: head, fov: 0.44, roll: 0.09 }, outCubic],
        [4.6, { pos: gAt(18.8, 7.0, 2.2), target: head.clone().setY(head.y + 0.3), fov: 0.4, roll: 0.07 }],
      ], lt);
    }
    if (id === 'kyogre') {
      const follow = kyogrePos.clone().add(v3(0, 2, 0));
      const stop = v3(15.5, 0.85, -9);
      const base = track([
        [0.0, { pos: v3(1.5, 1.0, 11), target: BREACH.clone().setY(6), fov: 1.3, roll: 0.05 }],
        [0.9, { pos: v3(13.6, 1.0, -6.4), target: BREACH.clone().setY(5), fov: 1.15, roll: -0.04 }, k => k],
        [1.2, { pos: stop, target: BREACH.clone().setY(5), fov: 0.92, roll: -0.06 }, outCubic],
        [4.2, { pos: stop.clone().add(v3(0.6, 0.3, 0.8)), target: BREACH.clone().setY(5), fov: 1.0, roll: 0 }],
      ], lt);
      // 破海之後鏡頭目標鎖住蓋歐卡；從頭頂掠過時側傾加大，最後衝上天空
      const lock = smooth(span(lt, 0.9, 1.3));
      base.target.lerp(follow, lock);
      const over = smooth(span(lt, 2.6, 3.7));
      base.roll += over * 0.32; base.fov += over * 0.35;
      const rush = smooth(span(lt, 3.75, 4.2));
      base.pos.lerp(v3(15, 30, -6), rush); base.target.lerp(v3(26, 95, -70), rush);
      return base;
    }
    const look = track([
      [0.0, { pos: v3(24, 0.6, -126), target: v3(34, 3, -185), fov: 1.12, roll: 0.05 }],
      [1.9, { pos: v3(27, 24, -137), target: v3(34, 40, -185), fov: 0.82, roll: -0.02 }],
    ], lt);
    const back = smooth(span(lt, 1.9, 2.8));
    return { pos: look.pos.lerp(TITLE_POSE.pos, back), target: look.target.lerp(TITLE_POSE.target, back), fov: lerp(look.fov, 1, back), roll: lerp(look.roll, 0, back) };
  }

  let ui = null, elapsed = -1, resolveDone = null, stopFrame = null, events = [], waiting = false; // waiting：等暖機中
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
    at(G + 3.4, () => { // Emerge 2.4 秒完整播完才怒吼
      sfx('roar-groudon'); cry('groudon'); groudon.play('Roar'); stage.shake(0.7); ui.flash('#ffb060', 260, 0.35);
      fx.ring(CRATER.clone().setY(CRATER.y + 3), 0xffb040, { to: 14, ms: 900, opacity: 0.7 });
      fx.emit({ at: CRATER.clone().setY(CRATER.y + 1), count: 160, palette: 'lava', speed: 9, up: 10, life: 1.2, size: 0.6, gravity: 10, radius: 3 });
    });
    at(K - 0.15, () => ui.flash('#ff5a14', 450, 0.85));
    // ---- 鏡頭 2：蓋歐卡 ----
    at(K + 0.0, () => {
      groudon.holder.visible = false; debris.hide(); smokes.forEach(s => { s.visible = false; });
      stage.setBias(1); stage.sky.material.uniforms.uBias.value = 1; stage.setSkyDark(0.35); backdrop.rain.visible = true;
      spouts.forEach(s => { s.visible = true; });
    });
    at(K + 0.35, () => { sfx('thunder'); backdrop.strike({ x: BREACH.x, z: BREACH.z - 4 }); ui.flash('#cfe8ff', 300, 0.45); });
    at(K + 0.9, () => {
      kyogre.holder.visible = true; kyogre.play('Breach', 'Appear');
      stage.surge(1, 2600); stage.shake(0.5);
      for (let i = 0; i < 3; i++) setTimeout(() => fx.emit({ at: BREACH.clone().setY(-1), count: 120, palette: 'water', speed: 6, up: 15, life: 1.4, size: 0.6, gravity: 14, radius: 2.5 }), i * 90);
      fx.ring(BREACH.clone().setY(-1.4), 0x9fe8ff, { to: 10, ms: 900 });
    });
    at(K + 1.2, () => { sfx('roar-kyogre'); cry('kyogre'); });
    at(K + 2.5, () => kyogre.play('Glide', 'Idle')); // Breach 1.6 秒完整播完才接滑翔
    at(K + 3.0, () => sfx('whoosh'));
    at(K + 3.2, () => stage.shake(0.35));
    at(SHOTS[1].end - 0.12, () => ui.flash('#e8f6ff', 600, 1));
    // ---- 鏡頭 3：天空之柱 ----
    at(P + 0.0, () => {
      kyogre.holder.visible = false; spouts.forEach(s => { s.visible = false; });
      stage.setBias(0.35); stage.sky.material.uniforms.uBias.value = 0.35; stage.setSkyDark(0.45);
      sky.visible = true;
    });
    at(P + 0.45, () => { sfx('thunder'); backdrop.strike({ x: PILLAR.x + 12, z: PILLAR.z + 40 }); });
    at(P + 1.3, () => sfx('start'));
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
      // 從岩漿池下面升起：腳最後踩在岩漿面下一點點（被火山口邊緣擋住，像從熔岩裡站起來）
      const k = span(t, SHOTS[0].start + 1.0, SHOTS[0].start + 2.6);
      groudon.holder.position.set(CRATER.x, CRATER.y - 0.25 - G_TALL * 1.05 * (1 - outCubic(k)), CRATER.z);
      groudon.set(clamp01(k * 3), 0.2 + 0.8 * k + (t > SHOTS[0].start + 3.4 ? 0.5 : 0));
      if (k < 1 && Math.random() < 0.5) fx.emit({ at: CRATER, count: 6, palette: 'lava', speed: 3, up: 6, life: 0.7, size: 0.4, radius: 2 });
      if (t < SHOTS[0].start + 2.6) stage.shake(0.1);
    }
    for (const sp of smokes) {
      if (!sp.visible) continue;
      const age = t - sp.userData.born, i = sp.userData.i;
      const side = (i % 2 ? 1 : -1) * (3.2 + (i % 3) * 1.1); // 從火山口邊緣（固拉多身後兩側）冒出，不會擋住身體
      const p = CRATER.clone().addScaledVector(GU, -2.5 - age * 0.8).addScaledVector(GS, side + Math.sign(side) * age * 1.2);
      sp.position.set(p.x + age * 1.2, CRATER.y + 1 + age * (4 + i * 0.6), p.z);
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
      const up = span(t, K0 + 0.9, K0 + 1.5), hang = span(t, K0 + 1.5, K0 + 2.5), fly = span(t, K0 + 2.5, K0 + 3.9);
      kyogrePos.copy(BREACH).setY(-8 + 12 * (1 - Math.pow(1 - up, 2)) + 2 * smooth(hang));
      const end = v3(14.5, 8.5, 2), mid = v3(21, 13, -18); // 終點在鏡頭後上方：從觀眾頭頂掠過
      if (fly > 0) { // 二次貝茲曲線：出水點 → 高處 → 掠過鏡頭
        const e = fly * fly * (3 - 2 * fly) * 0.6 + fly * 0.4, a = BREACH.clone().setY(6);
        kyogrePos.copy(a.multiplyScalar((1 - e) * (1 - e)).add(mid.clone().multiplyScalar(2 * e * (1 - e))).add(end.clone().multiplyScalar(e * e)));
      }
      kyogre.holder.position.copy(kyogrePos);
      kyogre.set(clamp01(up * 3), 0.4 + 0.6 * up);
      if (up > 0 && up < 1) fx.emit({ at: kyogrePos.clone().setY(Math.max(-1, kyogrePos.y)), count: 8, palette: 'water', speed: 2, up: 6, life: 0.8, size: 0.45, radius: 1.5 });
    } else if (t < K0 + 0.8) kyogrePos.copy(BREACH).setY(-8);
    ui.speed(s.id === 'kyogre' ? Math.max(0.55 * (1 - span(s.k, 0.12, 0.22)), smooth(span(s.k, 0.62, 0.95))) : s.id === 'groudon' ? 0.45 * (1 - span(s.k, 0.12, 0.22)) : 0);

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
    stage.lens.fov = p.fov; stage.lens.roll = p.roll;
    if (elapsed >= TOTAL) finish();
  }

  function cleanup() {
    groudon.holder.visible = false; kyogre.holder.visible = false;
    spouts.forEach(s => { s.visible = false; }); sky.visible = false; debris.hide();
    smokes.forEach(s => { s.visible = false; });
    stage.setBias(0); stage.sky.material.uniforms.uBias.value = 0; stage.surge(0, 10); stage.setSkyDark(0); backdrop.rain.visible = true;
    cam.position.copy(TITLE_POSE.pos); target.copy(TITLE_POSE.target);
    stage.lens.fov = 1; stage.lens.roll = 0;
  }

  /**
   * 暖機：模型載完後，趁玩家還在選陣營畫面時，把開場會出現的所有東西（神獸、水龍捲、漩渦、濃煙、碎石）
   * 在幕後各畫一次——半透明與不透明兩種狀態都畫，連陰影、光暈後製一起——讓著色器編譯、貼圖上傳都先做完。
   * 不然這些工作會擠在神獸第一次出現的那一格，畫面就卡住將近一秒。演出內容一點都不刪。
   */
  async function warm() {
    await Promise.all([groudon.loaded, kyogre.loaded, debris.loaded, craterLoaded].map(p => p.catch(() => {})));
    if (elapsed >= 0) return; // 開場已經開始了就不要再插一幀
    const r = stage.renderer;
    const objs = [groudon.holder, kyogre.holder, ...spouts, sky, ...smokes, ...debris.meshes, ...(scene.userData.warm || [])];
    const vis = objs.map(o => o.visible);
    // 開場與對局會用到的光環、衝擊波也在畫面外先放一次（很快就自己消失）
    const far = new THREE.Vector3(0, -60, 0);
    fx.ring(far, 0xffffff, { ms: 60 }); fx.shock(far, 0xff7a10, { ms: 60, teeth: 13, jag: 0.09 }); fx.beam(far, far.clone().setX(1), 0xffffff, { ms: 60 });
    // （關掉視錐剔除改在 renderEach 裡逐一處理，平常的畫面照樣剔除）
    objs.forEach(o => { o.visible = true; });
    smokes.forEach(s => { s.material.opacity = 0.01; });
    const abort = () => elapsed >= 0; // 開場已經開始就停（剩下的讓它第一次出現時再做）
    try {
      await stage.compileAsync(); // 非同步編譯（不會卡住主執行緒）
      // 神獸還有「不透明（完全現身）」那組著色器，也要先非同步編譯，不然畫的時候同步編譯會卡
      groudon.set(1, 1.5); kyogre.set(1, 1.5);
      await Promise.all([groudon.holder, kyogre.holder].map(o => stage.compileAsync(o)));
      if (abort()) return;
      objs.forEach(o => { o.visible = false; });
      // 分段：貼圖一張一張傳、物件一個一個畫（神獸要畫半透明與不透明兩種），中間讓出主執行緒
      await uploadTextures(r, [scene], abort);
      const legendStates = [o => (o === groudon.holder ? groudon : o === kyogre.holder ? kyogre : null)?.set(0.5, 1), o => (o === groudon.holder ? groudon : o === kyogre.holder ? kyogre : null)?.set(1, 1.5)];
      await renderEach(stage, objs, legendStates, abort);
    } finally {
      objs.forEach((o, i) => { o.visible = vis[i]; });
      groudon.set(0); kyogre.set(0);
      smokes.forEach(s => { s.material.opacity = 0; });
    }
  }
  const warmed = warm().catch(() => {});

  function finish() {
    if (elapsed < 0 && !waiting) return;
    elapsed = -1; waiting = false;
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
      const done = new Promise(r => { resolveDone = r; });
      // 暖機還沒做完（玩家選得很快、模型還在下載）就先等一下，最多 5 秒；畫面上已經有黑邊遮罩
      waiting = true;
      Promise.race([warmed, new Promise(r => setTimeout(r, 5000))]).then(() => {
        if (!waiting) return; // 等待中就被跳過了
        waiting = false; elapsed = 0;
        stopFrame = stage.onFrame(dt => frame(dt));
      });
      return done;
    },
    skip: () => finish(),
    get time() { return elapsed; },
  };
}
