// 提子大招。
//  白（鳴人）提子：棋盤右側先「搓」出一顆巨大的螺旋丸（風從四周被捲進去、外圈風刃越轉越快），
//                  搓好後飛上棋盤砸在被提的子上，把它們絞進旋渦裡磨碎，最後炸開成一圈風壓。
//  黑（佐助）提子：世界瞬間染成血紅的單色，萬花筒寫輪眼在畫面中央睜開、紋樣越轉越快，
//                  下一瞬間被提的子直接消失，原地只剩黑色火焰燒一下。
// 規模隨提子數（tier 1～3）放大；全部是程序化 Shader，沒有外部貼圖。
// 兩招都有自己的運鏡（cameraRig）：演完一定把鏡頭送回玩家原本的視角。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';
import { softDot } from '../stage/textures.js';
import { PAINT, tone, spark } from '../stage/paint.js';
import { createCameraRig } from './camrig.js';

const NOISE = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }`;

const SPHERE_VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vL;
  void main(){ vL = position; vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

// ---------- 巨大螺旋丸 ----------
// 背景可能是奶油色的夕陽，也可能是夜空：球有自己的顏色（湛藍本體、白熱的芯、白色風刃），不是只把背景加亮
const RASEN = { uDeep: { value: tone(0x0b3fc4) }, uBody: { value: tone(0x1f86f2) }, uHot: { value: tone(0xa9e2ff) }, uWhite: { value: spark(0xffffff, 3.2) } };
export function rasenCoreMat() {
  return new THREE.ShaderMaterial({
    ...PAINT,
    uniforms: { ...RASEN, uTime: { value: 0 }, uK: { value: 0 }, uSpin: { value: 0 } },
    vertexShader: SPHERE_VERT,
    fragmentShader: `uniform float uTime, uK, uSpin; uniform vec3 uDeep, uBody, uHot, uWhite; varying vec3 vN, vV, vL; ${NOISE}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float face = min(abs(dot(N, V)), 1.0), fres = 1.0 - face;
        vec3 p = normalize(vL); float a = atan(p.z, p.x), lat = p.y;
        vec2 turn = mat2(cos(uSpin * 0.85), -sin(uSpin * 0.85), sin(uSpin * 0.85), cos(uSpin * 0.85)) * p.xz;   // 雜訊取在轉動的座標上（用角度取會在背面留一條接縫）
        float blade = 0.0;
        for (int b = 0; b < 4; b++) {
          float fb = float(b);
          float u = fract((a + lat * (5.0 - fb)) / 6.28318 * (3.0 + fb * 2.0) - uSpin * (0.5 + fb * 0.3) + fb * 0.29);
          float seg = smoothstep(0.35, 0.65, n3(vec3(turn * 1.7 + fb * 3.1, lat * 3.0 + fb * 4.0 + uTime * 0.6)));
          blade += smoothstep(0.0, 0.02, u) * pow(1.0 - u, 12.0 + fb * 6.0) * seg;
        }
        blade = clamp(blade * smoothstep(1.0, 0.7, abs(lat)), 0.0, 1.0);
        float swirl = 0.5 + 0.5 * sin(a * 3.0 + lat * 7.0 - uSpin * 1.6);                       // 球體本身就是轉動的渦流：深藍、湛藍相間
        vec3 col = mix(uDeep, uBody, clamp(swirl * 0.75 + face * 0.35, 0.0, 1.0));
        float core = pow(face, 5.0);
        col = mix(col, uHot, core * 0.7 + pow(fres, 3.5) * 0.55);                                 // 芯透出來的光、球緣的亮邊
        col = mix(col, uWhite, max(blade, smoothstep(0.9, 1.0, face) * 0.4));
        float alpha = clamp(0.88 + blade, 0.0, 1.0) * uK;
        gl_FragColor = vec4(col * alpha, alpha);
      }`,
  });
}
export function rasenShellMat() {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { ...RASEN, uTime: { value: 0 }, uK: { value: 0 }, uSpin: { value: 0 } },
    vertexShader: SPHERE_VERT,
    fragmentShader: `uniform float uTime, uK, uSpin; uniform vec3 uBody, uHot, uWhite; varying vec3 vN, vV, vL; ${NOISE}
      void main(){
        vec3 p = normalize(vL); float a = atan(p.z, p.x), lat = p.y;
        // 外圈亂流：被捲進來的風，一條條細長、斷續的弧
        float u = fract((a - lat * 2.2) / 6.28318 * 9.0 - uSpin * 1.4);
        float streak = smoothstep(0.0, 0.03, u) * pow(1.0 - u, 14.0);
        vec2 turn = mat2(cos(uSpin), -sin(uSpin), sin(uSpin), cos(uSpin)) * p.xz;
        streak *= smoothstep(0.45, 0.75, n3(vec3(turn * 2.6, lat * 6.0 + uTime)));
        float fres = max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vV))));
        float alpha = clamp(streak * 0.95 + pow(fres, 4.0) * 0.4, 0.0, 1.0) * uK;
        gl_FragColor = vec4(mix(uBody, mix(uHot, uWhite, streak), smoothstep(0.1, 0.8, streak)) * alpha, alpha);
      }`,
  });
}
export function windRingMat() {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { ...RASEN, uK: { value: 0 }, uSpin: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK, uSpin; uniform vec3 uBody, uWhite; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float u = fract(a / 6.28318 * 5.0 + r * 0.8 - uSpin);
        float blade = smoothstep(0.0, 0.025, u) * pow(1.0 - u, 10.0);
        float band = smoothstep(0.55, 0.7, r) * smoothstep(1.0, 0.82, r);
        float alpha = blade * band * uK;
        gl_FragColor = vec4(mix(uBody, uWhite, smoothstep(0.35, 0.95, blade)) * alpha, alpha);
      }`,
  });
}
/** 球後面的藍色光暈（同樣要蓋得住亮的天空） */
export const rasenHaloMat = (extra = {}) => new THREE.SpriteMaterial({ map: softDot(128), color: tone(0x2a90ff), transparent: true, depthWrite: false, toneMapped: false, opacity: 0, ...extra });
/** 被捲進螺旋丸的氣流（粒子在頂點著色器裡沿螺旋往中心收） */
export function intakeStream(count = 600) {
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) seed.set([Math.random(), Math.random() * Math.PI * 2, (Math.random() - 0.5) * 2, Math.random()], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    ...PAINT,
    uniforms: { uBody: RASEN.uBody, uHot: RASEN.uWhite, uTime: { value: 0 }, uK: { value: 0 }, uR: { value: 1 } },
    vertexShader: `attribute vec4 aSeed; uniform float uTime, uK, uR; varying float vA, vS;
      void main(){
        float life = fract(aSeed.x + uTime * (0.9 + aSeed.w * 0.8));
        float r = mix(uR * (2.6 + aSeed.w * 1.6), uR * 0.85, life * life);
        float ang = aSeed.y + life * (5.0 + aSeed.w * 3.0);
        vec3 p = vec3(cos(ang) * r, aSeed.z * uR * 1.2 * (1.0 - life), sin(ang) * r);
        vA = sin(life * 3.14159) * uK * 0.9; vS = aSeed.w * (0.4 + 0.6 * life);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (30.0 + aSeed.w * 50.0) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uBody, uHot; varying float vA, vS;
      void main(){ vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q)); a *= a * vA; gl_FragColor = vec4(mix(uBody, uHot, vS) * a, a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

// ---------- 萬花筒寫輪眼 ----------
export function mangekyoMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uOpen: { value: 0 }, uSpin: { value: 0 }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uOpen, uSpin, uK, uTime; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * vec2(2.0, 1.0) * 2.0;       // 寬 2：1
        // 眼瞼：杏仁形，uOpen 由 0（閉）到 1（全開）
        float lid = uOpen * 0.62 * pow(max(1.0 - p.x * p.x / 3.4, 0.0), 0.9);
        float inEye = smoothstep(lid, lid - 0.03, abs(p.y));
        float lash = smoothstep(lid + 0.05, lid, abs(p.y)) * (1.0 - inEye) * step(abs(p.x), 1.75);
        float r = length(p);
        float c = cos(uSpin), s = sin(uSpin);
        vec2 q = mat2(c, -s, s, c) * p;
        float a = atan(q.y, q.x);
        // 鞏膜（偏暗的血色，世界已經是紅色調）
        vec3 col = mix(vec3(0.06, 0.02, 0.02), vec3(0.0), smoothstep(0.4, 1.5, abs(p.x)));   // 鞏膜壓暗，讓虹膜發光
        // 虹膜：深紅 → 外緣更暗，帶放射狀紋理
        float IR = 0.5;
        vec3 iris = mix(vec3(2.6, 0.12, 0.1), vec3(0.9, 0.0, 0.02), smoothstep(0.1, IR, r));   // 亮到會發光
        iris *= 0.8 + 0.2 * sin(a * 40.0 + r * 30.0);
        // 萬花筒紋樣（原創）：三片沿弧線彎曲、尖端外翹的黑色風車刃，中間一圈細環＋瞳孔
        float sector = 6.28318 / 3.0;
        float f = mod(a + r * 3.4, sector) / sector;                          // 每片刃沿著弧線彎
        float w = mix(0.07, 0.36, smoothstep(0.06, 0.4, r)) * smoothstep(0.49, 0.36, r);
        float blade = smoothstep(w, w - 0.03, abs(f - 0.5) * 1.0) * step(0.07, r);
        float ring = smoothstep(0.018, 0.0, abs(r - 0.19));
        float pupil = smoothstep(0.075, 0.06, r);
        float limbus = smoothstep(IR - 0.04, IR, r) * smoothstep(IR + 0.04, IR, r);
        float pattern = clamp(blade + ring + pupil + limbus, 0.0, 1.0);
        vec3 eye = mix(iris, vec3(0.01, 0.0, 0.0), pattern);
        col = mix(col, eye, smoothstep(IR + 0.02, IR - 0.005, r));
        // 虹膜外一圈紅光
        col += vec3(1.0, 0.05, 0.03) * smoothstep(0.85, IR, r) * smoothstep(IR - 0.02, IR + 0.02, r) * 0.6;
        float alpha = (inEye + lash * 0.9) * uK;
        col = mix(vec3(0.0), col, inEye);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
}
/** 天照黑炎：豎立的火焰片（不是加亮，是真的黑色），邊緣透出暗紫紅 */
export function blackFlameMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uSeed: { value: Math.random() * 10 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime, uK, uSeed; varying vec2 vUv; ${NOISE}
      void main(){
        vec2 p = vUv; float y = p.y;
        float n = n3(vec3(p.x * 5.0, y * 4.0 - uTime * 5.0, uSeed)) * 0.6 + n3(vec3(p.x * 11.0, y * 9.0 - uTime * 8.0, uSeed + 3.0)) * 0.4;
        float width = 0.42 * (1.0 - y) * (0.7 + 0.5 * n);
        float body = smoothstep(width, width - 0.12, abs(p.x - 0.5 + (n - 0.5) * 0.25 * y));
        body *= smoothstep(1.0, 0.55, y + n * 0.25) * smoothstep(0.0, 0.08, y);
        float outer = smoothstep(width + 0.1, width - 0.02, abs(p.x - 0.5 + (n - 0.5) * 0.25 * y)) * smoothstep(1.0, 0.5, y + n * 0.25) * smoothstep(0.0, 0.08, y);
        float rim = clamp(outer - body, 0.0, 1.0);
        // 芯是真正的黑；外緣一圈會發光的暗紅紫（天照的輪廓）
        vec3 col = body > 0.02 ? vec3(0.008, 0.0, 0.006) : vec3(1.6, 0.08, 0.45) * rim;
        float a = max(body, rim * 0.85);
        gl_FragColor = vec4(col, a * uK);
      }`,
  });
}

export function createUltimates({ stage, board, stones, particles, placeFx }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const sphere = new THREE.SphereGeometry(1, 64, 40), plane = new THREE.PlaneGeometry(1, 1);
  const grade = stage.grade.uniforms;

  const cameraRig = () => createCameraRig(stage);
  /** 鏡頭從 home 往 c 的方向看過去時，c 的「鏡頭這一側」單位向量（水平） */
  const towardCam = (rig, c) => rig.home.pos.clone().sub(c).setY(0).normalize();

  /** 白提子：巨大螺旋丸。release(從哪裡, 參數)：子快被磨碎時呼叫，放出提子能量（essence.js） */
  async function giantRasengan(points, indices, tier, release) {
    const cell = board.cell;
    const R = cell * [0.5, 0.85, 1.4][tier - 1];
    const formMs = [650, 1050, 1650][tier - 1];
    const c = points.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length);
    const ball = new THREE.Group();
    const core = new THREE.Mesh(sphere, rasenCoreMat()), shell = new THREE.Mesh(sphere, rasenShellMat());
    shell.scale.setScalar(1.28);
    const rings = [0, 1, 2].map((k) => {
      const m = new THREE.Mesh(plane, windRingMat());
      m.scale.setScalar(3.4 + k * 0.5); m.rotation.set(Math.PI / 2 + (k - 1) * 0.55, k * 0.9, 0);
      ball.add(m); return m;
    });
    const intake = intakeStream(tier === 3 ? 900 : 500);
    const light = stage.borrowLight(ball, { color: 0x5fb8ff, distance: R * 14, decay: 2 });   // 借常駐的燈（燈數不變，材質不用重編）
    const halo = new THREE.Sprite(rasenHaloMat());
    halo.scale.setScalar(4.6); halo.renderOrder = 7; shell.renderOrder = 8; core.renderOrder = 8; intake.renderOrder = 9; for (const m of rings) m.renderOrder = 9;
    ball.add(halo, core, shell, intake);
    // 鳴人那側（右）、棋盤遠端角落的上空：鏡頭一定看得到
    const start = new THREE.Vector3(board.half * 0.78 + R * 0.3, BOARD_Y + 0.9 + R, -board.half * 0.45);
    ball.position.copy(start); ball.scale.setScalar(R * 0.05);
    group.add(ball);
    let spin = 0, spinRate = 2, k = 0;
    const mats = [core.material, shell.material, ...rings.map((m) => m.material)];
    const off = stage.onFrame((dt, t) => {
      spin += dt * spinRate;
      core.material.uniforms.uTime.value = shell.material.uniforms.uTime.value = intake.material.uniforms.uTime.value = t;
      core.material.uniforms.uSpin.value = spin; shell.material.uniforms.uSpin.value = spin * 1.3;
      rings.forEach((m, j) => { m.material.uniforms.uSpin.value = spin * (0.8 + j * 0.25); m.rotation.z += dt * spinRate * (j % 2 ? -0.6 : 0.8); });
      core.rotation.y += dt * spinRate * 0.7; shell.rotation.y -= dt * spinRate * 0.4;
      for (const m of mats) m.uniforms.uK.value = k;
      halo.material.opacity = k * (0.55 + 0.1 * Math.sin(t * 30));
      intake.material.uniforms.uR.value = 1;
    });
    const rig = cameraRig();
    try {
      // 運鏡 1：甩到球的側前方近拍，搓的時候慢慢繞著球轉
      if (rig) {
        const side = towardCam(rig, start), right = new THREE.Vector3(side.z, 0, -side.x);
        const dist = 3.2 + R * 3.2;
        const orbit = (raw) => start.clone().addScaledVector(side, dist * Math.cos(0.5 - raw * 0.7)).addScaledVector(right, dist * Math.sin(0.5 - raw * 0.7)).setY(start.y + 0.4 + R * 0.6);
        rig.move(orbit(0), start, 320, ease.outCubic, (k) => { grade.uZoom.value = Math.sin(k * Math.PI) * 0.9; })
          .then(() => rig.move(orbit, () => ball.position, Math.max(200, formMs - 320), ease.linear, (k) => { stage.lens.fov = 1 - 0.08 * k; }));
      }
      // 1) 搓：風從四周捲進來，球越長越大、越轉越快
      intake.material.uniforms.uK.value = 1;
      await tween(formMs, (u) => {
        k = Math.min(1, u * 1.6);
        spinRate = 2 + u * u * 22;
        const wob = 1 + Math.sin(u * 40) * 0.04 * (1 - u);
        ball.scale.setScalar(R * (0.05 + 0.95 * ease.outCubic(u)) * wob);
        light.intensity = 30 * tier * u;
        if (Math.random() < 0.3) particles.burst({ at: ball.position.clone(), count: 4, speed: 0.6, spread: R * 3, color: 0xeaf8ff, color2: 0x2f9bff, size: 0.08, life: 0.35, gravity: 0 });
      });
      stage.shake(0.04 * tier);
      await tween(160 + tier * 60, (u) => { intake.material.uniforms.uK.value = 1 - u; });
      // 2) 飛上棋盤：弧線、尾跡
      const end = c.clone().setY(BOARD_Y + R * 0.8), ctrl = start.clone().lerp(end, 0.5).setY(Math.max(start.y, end.y) + 1.6 + R);
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      // 運鏡 2：跟在球後上方追著飛，畫面集中線＋往球放射的動態模糊
      if (rig) {
        const back = start.clone().sub(end).setY(0).normalize();
        rig.move(() => ball.position.clone().addScaledVector(back, 3 + R * 2.5).setY(ball.position.y + 1.6 + R),
          () => ball.position.clone().lerp(end, 0.35), 340 + tier * 40, ease.inOutCubic, (k, raw) => {
            const [sx, sy] = rig.screen(ball.position); grade.uZoomC.value.set(sx, sy);
            grade.uZoom.value = 0.6 + raw; grade.uLines.value = 0.25 + raw * 0.55; grade.uLineTint.value.setRGB(0.85, 0.95, 1);
            stage.lens.fov = 0.92 + 0.2 * raw;
          });
      }
      await tween(340 + tier * 40, (u) => {
        a.copy(start).lerp(ctrl, u); b.copy(ctrl).lerp(end, u); ball.position.copy(a.lerp(b, u));
        particles.burst({ at: ball.position.clone(), count: 5, speed: 0.4, spread: R * 0.8, color: 0x2f9bff, color2: 0xffffff, size: 0.1, life: 0.35, gravity: 0 });
      }, { ease: ease.inCubic });
      // 3) 砸下：壓扁、旋渦把子絞進去
      stage.shake(0.12 + tier * 0.08);
      placeFx.flashAt(end, 0x2a86ff, 10 + tier * 6, 600); board.ripple(c, 0x3f9dff, 1.2);
      placeFx.shockRing(c, cell * (1.6 + tier), 450, 0xf2fbff, 0x1477ec, 18);
      const grindMs = [420, 600, 900][tier - 1];
      // 運鏡 3：撞擊瞬間放射模糊炸開，然後拉到低角度看旋渦把子絞碎
      if (rig) {
        const side = towardCam(rig, c);
        tween(260, (k) => { grade.uZoom.value = 1.6 * (1 - k); grade.uLines.value = 0.8 * (1 - k); });
        rig.move(c.clone().addScaledVector(side, 4.2 + R * 3).setY(BOARD_Y + 1.5 + R * 0.8), c.clone().setY(BOARD_Y + R * 0.5), grindMs + 200, ease.outCubic,
          (k) => { stage.lens.fov = 1.12 - 0.1 * k; stage.lens.roll = 0.06 * Math.sin(k * Math.PI); });
      }
      const victims = indices.map((i) => stones.get(i)).filter(Boolean).map((s) => ({ s, p0: s.group.position.clone() }));
      spinRate = 34;
      // 磨到最後三成時能量從球裡被甩出來：貼著球面盤旋升起，炸開後才飛向火炬
      let freed = !release;
      const orbitR = Math.max(0.5, R * 0.95);
      const leak = () => { freed = true; release(victims.map((_, j) => { const a = (j / Math.max(1, victims.length)) * Math.PI * 2 + 0.7; return new THREE.Vector3(c.x + Math.cos(a) * orbitR * 0.5, BOARD_Y + R * 0.55, c.z + Math.sin(a) * orbitR * 0.5); }), { rise: 0.5, hover: 0.5 + R * 0.75, spread: orbitR * 0.5 }); };
      await tween(grindMs, (u) => {
        if (!freed && u > 0.7) leak();
        ball.scale.set(R * (1 + 0.18 * u), R * (1 - 0.22 * u), R * (1 + 0.18 * u));
        ball.position.y = end.y - R * 0.18 * u;
        for (const v of victims) {
          const rel = v.p0.clone().sub(c), ang = u * u * 9, rad = 1 - u;
          const x = rel.x * Math.cos(ang) - rel.z * Math.sin(ang), z = rel.x * Math.sin(ang) + rel.z * Math.cos(ang);
          v.s.group.position.set(c.x + x * rad, v.p0.y + u * R * 0.6, c.z + z * rad);
          v.s.group.scale.setScalar(Math.max(0.01, 1 - u));
          v.s.group.rotation.y += 0.4;
        }
        if (Math.random() < 0.5) particles.burst({ at: c.clone().setY(BOARD_Y + 0.15), count: 10, speed: 3.5, up: 0.12, color: 0xeaf8ff, color2: 0x1f86f2, size: 0.08, life: 0.5, drag: 0.2, gravity: 1, swirl: { w: 12, inward: -0.5 }, flat: true });
      });
      for (const i of indices) if (stones.has(i)) stones.remove(i, { instant: true });
      // 4) 炸開：一圈風壓
      stage.shake(0.2 + tier * 0.1);
      board.ripple(c, 0x3f9dff, 1.6);
      placeFx.shockRing(c, board.half * (0.9 + tier * 0.45), 700 + tier * 150, 0xf2fbff, 0x1477ec, 16);
      placeFx.shockRing(c, cell * (2 + tier), 400, 0xffffff, 0x39a6ff, -22, 0.05);
      particles.burst({ at: c.clone().setY(BOARD_Y + 0.3), count: 60 + tier * 60, speed: 4 + tier * 1.5, up: 0.35, color: 0xffffff, color2: 0x1f86f2, size: 0.1, life: 0.7, drag: 0.15, gravity: 1.5, swirl: { w: 8, inward: -0.6 } });
      stones.wobble(c, cell * (2.5 + tier), cell * 0.22);
      board.pulse(1 + tier * 0.4);
      await tween(260, (u) => { k = 1 - u; ball.scale.setScalar(R * (1.15 + u * 0.9)); light.intensity = 30 * tier * (1 - u); });
    } finally {
      off(); light.release(); group.remove(ball); for (const m of mats) m.dispose(); intake.material.dispose(); intake.geometry.dispose(); halo.material.dispose();
      for (const i of indices) if (stones.has(i)) stones.remove(i, { instant: true });
      if (rig) await rig.end(600);   // 鏡頭回到玩家原本的視角後才算演完（才輪到下一手）
    }
  }

  /** 黑提子：萬花筒寫輪眼，瞬間抹殺。release(從哪裡, 參數)：子消失的那一刻呼叫，放出提子能量（essence.js） */
  async function mangekyo(points, indices, tier, release) {
    const cam = stage.camera, grade = stage.grade.uniforms;
    const eye = new THREE.Mesh(plane, mangekyoMat());
    eye.renderOrder = 999; eye.frustumCulled = false;
    group.add(eye);
    const dir = new THREE.Vector3();
    let spin = 0, spinRate = 1.5, size = 1;
    const off = stage.onFrame((dt, t) => {
      spin += dt * spinRate;
      eye.material.uniforms.uSpin.value = spin; eye.material.uniforms.uTime.value = t;
      // 永遠貼在鏡頭前方畫面正中央（不受場景遮擋）
      const D = 4, h = 2 * D * Math.tan((cam.fov * Math.PI) / 360);
      cam.getWorldDirection(dir);
      eye.position.copy(cam.position).addScaledVector(dir, D);
      eye.quaternion.copy(cam.quaternion);
      eye.scale.set(h * 0.95 * size, h * 0.475 * size, 1);
    });
    const holdMs = [380, 620, 1000][tier - 1];
    const c = points.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length);
    const rig = cameraRig();
    try {
      // 運鏡 1：急推（crash zoom）＋往被提的子俯衝
      if (rig) {
        const near = rig.home.pos.clone().lerp(c.clone().setY(BOARD_Y), 0.42);
        rig.move(near, c.clone().setY(BOARD_Y), 480, ease.outCubic, (k) => { stage.lens.fov = 1 - 0.18 * k; grade.uZoom.value = Math.sin(k * Math.PI) * 1.1; });
      }
      // 1) 世界轉成血紅單色、眼睛睜開
      await tween(220, (u) => { grade.uRed.value = u; eye.material.uniforms.uK.value = u; eye.material.uniforms.uOpen.value = ease.outCubic(u) * 0.35; });
      await tween(260, (u) => { eye.material.uniforms.uOpen.value = 0.35 + 0.65 * ease.outBack(u); });
      // 2) 紋樣越轉越快、鏡頭感覺被吸進去（跟著瞳紋一起旋轉、往中心放射模糊、黑色集中線）
      if (rig) grade.uLineTint.value.setRGB(0, 0, 0);
      await tween(holdMs, (u) => {
        spinRate = 1.5 + u * u * 26; size = 1 + u * 0.12; grade.uChroma.value = u * 1.2;
        if (rig) { stage.lens.roll = -u * u * 0.35; stage.lens.fov = 0.82 - 0.1 * u; grade.uZoom.value = u * u * 1.3; grade.uLines.value = u * 0.7; }
      });
      // 3) 瞬間抹殺：一閃，子直接消失，原地黑炎
      stage.shake(0.1 + tier * 0.07);
      eye.material.uniforms.uK.value = 0;
      stage.flashSky(0xff2020, 380);
      for (const i of indices) if (stones.has(i)) stones.remove(i, { instant: true });
      release?.(points.map((p) => p.clone().setY(BOARD_Y + board.cell * 0.3)), { rise: 0.5, hover: 0.9, pace: 1.3 });   // 血紅退去時能量正要離開盤面，鏡頭拉回來時一路飛進火炬
      // 運鏡 2：抹殺的瞬間猛然拉開、旋轉歸零，接著壓到低角度看黑炎
      if (rig) {
        stage.lens.roll = 0.12; grade.uZoom.value = 0; grade.uLines.value = 0;
        const side = towardCam(rig, c);
        rig.move(c.clone().addScaledVector(side, 5.5 + tier).setY(BOARD_Y + 1.3), c.clone().setY(BOARD_Y + 0.9), 520, ease.outCubic,
          (k) => { stage.lens.fov = 0.8 + 0.3 * k; stage.lens.roll = 0.12 * (1 - k); });
      }
      const flames = points.map((p) => {
        const f = new THREE.Group();
        for (let j = 0; j < 3; j++) {
          const m = new THREE.Mesh(plane, blackFlameMat());
          const hgt = board.cell * (1.7 + Math.random() * 0.8);
          m.scale.set(board.cell * 1.1, hgt, 1);
          m.position.y = hgt * 0.5; m.rotation.y = (j / 3) * Math.PI;
          f.add(m);
        }
        f.position.copy(p).setY(BOARD_Y); group.add(f);
        return f;
      });
      const fOff = stage.onFrame((dt, t) => { for (const f of flames) for (const m of f.children) m.material.uniforms.uTime.value = t; });
      await tween(140, (u) => { for (const f of flames) for (const m of f.children) m.material.uniforms.uK.value = u; });
      // 4) 紅色退去，黑炎燒一下再熄滅
      tween(600, (u) => { grade.uRed.value = 1 - u; grade.uChroma.value = 1.2 * (1 - u); });
      await wait(450 + tier * 150);
      await tween(450, (u) => { for (const f of flames) { f.scale.set(1 - u * 0.4, 1 - u, 1 - u * 0.4); for (const m of f.children) m.material.uniforms.uK.value = 1 - u; } });
      fOff();
      for (const f of flames) { group.remove(f); for (const m of f.children) m.material.dispose(); }
    } finally {
      off(); group.remove(eye); eye.material.dispose();
      grade.uRed.value = 0; grade.uChroma.value = 0;
      for (const i of indices) if (stones.has(i)) stones.remove(i, { instant: true });
      if (rig) await rig.end(650);
    }
  }

  return { giantRasengan, mangekyo };
}
