// 棋子：黑＝雷電球（內蘊高壓電流的暗靛球體＋外層電弧），白＝旋風球（高速旋轉的蒼藍查克拉＋金白外環）。
// 全部是 Shader，沒有貼圖；最近幾手的黑子另外畫會跳動的電弧線。
import * as THREE from 'three';
import { BLACK, WHITE } from '../go/board.js';
import { BOARD_Y } from './board.js';
import { tween, ease } from './tween.js';

const NOISE = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }`;

const VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vL; varying vec3 vW;
  void main(){ vL = position; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

function chidoriMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: `uniform float uTime, uPower; varying vec3 vN, vV, vL, vW; ${NOISE}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float fres = 1.0 - max(dot(N, V), 0.0);
        vec3 p = vL * 2.6 + vW * 1.7;
        float t = floor(uTime * 14.0);                       // 電流每 70ms 跳一次
        float n = n3(p + vec3(0.0, t * 1.7, t * 0.9)), m = n3(p * 2.1 - vec3(t * 0.6, 0.0, t));
        float arc = smoothstep(0.022, 0.0, abs(n - 0.5)) + smoothstep(0.014, 0.0, abs(m - 0.5)) * 0.5;
        float flick = 0.75 + 0.25 * sin(uTime * 37.0 + vW.x * 9.0);
        vec3 body = mix(vec3(0.012, 0.014, 0.04), vec3(0.05, 0.055, 0.14), smoothstep(-0.6, 0.8, N.y));
        vec3 col = body;
        col += vec3(0.45, 0.78, 1.0) * arc * 1.15 * flick * uPower;
        col += vec3(0.56, 0.49, 1.0) * pow(fres, 3.0) * 0.9;
        col += vec3(0.5, 0.6, 1.0) * pow(1.0 - fres, 8.0) * 0.12 * flick;  // 隱約透出的核心
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function rasenganMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: `uniform float uTime, uPower; varying vec3 vN, vV, vL, vW; ${NOISE}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float fres = 1.0 - max(dot(N, V), 0.0);
        vec3 p = normalize(vL);
        float a = atan(p.z, p.x), r = length(p.xz);
        float swirl = sin(a * 3.0 + p.y * 7.0 - uTime * 9.0 + r * 5.0) * 0.5 + 0.5;
        float fine = n3(vec3(a * 3.0 - uTime * 6.0, p.y * 6.0, r * 4.0 + uTime));
        vec3 core = vec3(0.62, 0.8, 0.92);
        vec3 band = mix(vec3(0.16, 0.5, 0.85), vec3(0.8, 0.93, 1.0), swirl);
        vec3 col = mix(core, band, smoothstep(0.1, 0.8, fres)) * (0.85 + fine * 0.3);
        col += vec3(0.11, 0.5, 0.84) * pow(fres, 2.0) * 1.2;
        col += vec3(1.0, 0.92, 0.7) * pow(fres, 5.0) * 1.1;   // 金白外圈：從斜上方看也讀得出是白子
        gl_FragColor = vec4(col * 0.78, 1.0);
      }`,
  });
}

function windRingMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float arm = pow(0.5 + 0.5 * sin(a * 4.0 + r * 9.0 - uTime * 12.0), 3.0);
        float ring = smoothstep(0.45, 0.7, r) * smoothstep(1.0, 0.8, r);
        float alpha = arm * ring * 0.55;
        gl_FragColor = vec4(mix(vec3(0.31, 0.76, 1.0), vec3(1.0, 0.95, 0.77), r - 0.4) * alpha, alpha);
      }`,
  });
}

export function createStones(stage, board) {
  const root = new THREE.Group();
  stage.scene.add(root);
  const matB = chidoriMaterial(), matW = rasenganMaterial(), matRing = windRingMaterial();
  const sphere = new THREE.SphereGeometry(1, 40, 28), ringGeo = new THREE.PlaneGeometry(1, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const stones = new Map();   // point → { group, color }
  const order = [];           // 最近落下的黑子（電弧用）

  // 黑子的跳動電弧
  const ARC_STONES = 8, ARCS = 4, SEG = 7;
  const arcPos = new Float32Array(ARC_STONES * ARCS * SEG * 2 * 3);
  const arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3));
  const arcs = new THREE.LineSegments(arcGeo, new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  arcs.frustumCulled = false;
  root.add(arcs);
  let arcTimer = 0;
  function rebuildArcs() {
    let k = 0;
    const recent = order.filter((i) => stones.get(i)?.color === BLACK).slice(-ARC_STONES);
    for (const i of recent) {
      const s = stones.get(i), c = s.group.position, r = s.radius;
      for (let a = 0; a < ARCS; a++) {
        const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI;
        let px = c.x + Math.cos(th) * Math.sin(ph) * r, py = c.y + Math.cos(ph) * r, pz = c.z + Math.sin(th) * Math.sin(ph) * r;
        const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
        for (let sg = 0; sg < SEG; sg++) {
          const step = r * (0.22 + Math.random() * 0.2);
          const nx = px + dir.x * step + (Math.random() - 0.5) * r * 0.35, ny = py + dir.y * step + (Math.random() - 0.5) * r * 0.35, nz = pz + dir.z * step + (Math.random() - 0.5) * r * 0.35;
          arcPos.set([px, py, pz, nx, ny, nz], k); k += 6;
          px = nx; py = ny; pz = nz;
        }
      }
    }
    arcPos.fill(0, k);
    arcGeo.attributes.position.needsUpdate = true;
    arcGeo.setDrawRange(0, k / 3);
  }

  stage.onFrame((dt, t) => {
    matB.uniforms.uTime.value = t; matW.uniforms.uTime.value = t; matRing.uniforms.uTime.value = t;
    arcTimer -= dt;
    if (arcTimer <= 0) { arcTimer = 0.07; rebuildArcs(); }
    for (const s of stones.values()) if (s.color === WHITE) s.ring.rotation.y += dt * 7;
  });

  function make(i, color) {
    const g = new THREE.Group();
    const r = board.cell * 0.4;
    const ball = new THREE.Mesh(sphere, color === BLACK ? matB : matW);
    ball.scale.set(r, r * 0.88, r);
    ball.position.y = r * 0.88;
    ball.castShadow = true;
    g.add(ball);
    let ring = null;
    if (color === WHITE) {
      ring = new THREE.Mesh(ringGeo, matRing);
      ring.scale.setScalar(r * 3.0); ring.position.y = r * 0.88;
      g.add(ring);
    }
    g.position.copy(board.pos(i, BOARD_Y));
    return { group: g, ball, ring, color, radius: r };
  }

  const api = {
    root,
    has: (i) => stones.has(i),
    get: (i) => stones.get(i),
    /** 落子。animate：從上方落下並回彈 */
    add(i, color, { animate = true } = {}) {
      if (stones.has(i)) api.remove(i, { instant: true });
      const s = make(i, color);
      stones.set(i, s); root.add(s.group);
      order.push(i); if (order.length > 64) order.shift();
      if (animate) {
        const y0 = s.group.position.y;
        s.group.position.y = y0 + 2.2; s.group.scale.setScalar(0.4);
        tween(260, (k) => { s.group.position.y = y0 + 2.2 * (1 - k); s.group.scale.setScalar(0.4 + 0.6 * k); }, { ease: ease.inCubic })
          .then(() => tween(220, (k) => { const b = Math.sin(k * Math.PI) * 0.18; s.group.scale.set(1 + b, 1 - b, 1 + b); }));
      }
      return s;
    },
    /** 移除並回傳世界座標（特效用） */
    remove(i, { instant = false } = {}) {
      const s = stones.get(i);
      if (!s) return null;
      stones.delete(i);
      const p = s.group.position.clone();
      if (instant) { root.remove(s.group); return p; }
      tween(240, (k) => { s.group.scale.setScalar(1 - k); s.group.position.y = p.y + k * 0.4; }, { ease: ease.inCubic }).then(() => root.remove(s.group));
      return p;
    },
    /** 讓盤面與棋局一致（悔棋、換路數、重新開始） */
    sync(boardState) {
      for (const [i, s] of [...stones]) if (boardState.stones[i] !== s.color) api.remove(i, { instant: true });
      for (let i = 0; i < boardState.area; i++) {
        const c = boardState.stones[i];
        if (c && !stones.has(i)) api.add(i, c, { animate: false });
      }
    },
    clear() { for (const i of [...stones.keys()]) api.remove(i, { instant: true }); order.length = 0; },
    /** 被氣浪推得微晃（白子落下時周圍棋子） */
    wobble(center, radius = 2.5, amount = 0.12) {
      for (const [i, s] of stones) {
        // 用棋盤上的靜止位置算（剛落下、還在半空的子不能被當成基準，否則會卡在空中）
        const base = board.pos(i, BOARD_Y);
        const d = Math.hypot(base.x - center.x, base.z - center.z);
        if (d < 0.01 || d > radius) continue;
        const k = amount * (1 - d / radius), dir = base.clone().sub(center).setY(0).normalize();
        tween(420, (u) => { const w = Math.sin(u * Math.PI * 3) * (1 - u) * k; s.group.position.set(base.x + dir.x * w, base.y + Math.abs(w) * 0.6, base.z + dir.z * w); });
      }
    },
    all: () => stones,
  };
  return api;
}
