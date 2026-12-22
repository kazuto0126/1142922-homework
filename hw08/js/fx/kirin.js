// 麒麟：藍紫色的雷電巨獸（程序生成，不用模型）。
// 蛇形長身沿著一條飛行路徑前進、身體一路波動；頭部有雙角、張開的上下顎、發光的眼睛、頸後鬃刺；
// 身旁不斷劈出細碎電弧，頭部帶一盞會照亮場景的雷光。
import * as THREE from 'three';
import { PAINT, tone, spark } from '../stage/paint.js';
import { softDot } from '../stage/textures.js';

const RINGS = 90, RADIAL = 12;

export function electricMaterial() {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide, fog: false,   // 身體有自己的紫色，不是只把天空加亮（不然在亮的夜空前會變成一條白霧）
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uDeep: { value: tone(0x3a1bc4) }, uBody: { value: tone(0x8a5cff) }, uHot: { value: spark(0xf6f0ff) } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime, uK; uniform vec3 uDeep, uBody, uHot; varying vec2 vUv; varying vec3 vN, vV;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float nl = length(vN);   // 沒有法線時（長度 0）不要 normalize 出 NaN，否則 bloom 會把整個畫面染黑
        float fres = nl > 1e-4 ? max(0.0, 1.0 - abs(dot(vN / nl, normalize(vV)))) : 0.5;
        // 沿著身體往前竄的電流紋＋每 1/18 秒跳一次的閃爍
        float flow = n(vec2(vUv.x * 40.0 - uTime * 14.0, vUv.y * 6.0));
        float arcs = smoothstep(0.62, 0.95, n(vec2(vUv.x * 90.0 + floor(uTime * 18.0) * 7.0, vUv.y * 10.0)));
        float flick = 0.8 + 0.2 * h(vec2(floor(uTime * 24.0), 3.0));
        vec3 c = mix(uDeep, uBody, clamp(flow * 0.8 + fres * 0.7 - 0.1, 0.0, 1.0));
        c = mix(c, uHot, clamp(arcs * 0.95 + pow(fres, 3.0) * 0.6, 0.0, 1.0));
        float a = clamp(0.62 + fres * 0.3 + arcs * 0.5, 0.0, 1.0) * uK * flick;
        gl_FragColor = vec4(c * a, a * 0.94);
      }`,
  });
}

/** 快速的鋸齒電弧（一條折線，回傳 LineSegments 用的點） */
function jag(a, b, out, amp) {
  const n = 7, prev = a.clone(), p = new THREE.Vector3();
  for (let k = 1; k <= n; k++) {
    p.copy(a).lerp(b, k / n);
    if (k < n) p.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(amp));
    out.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
    prev.copy(p);
  }
}

/**
 * curve：頭部飛行路徑（THREE.Curve，世界座標）；size：身體最粗處半徑。
 * 回傳 { group, update(dt, t), set head param u (0..1), k (淡入淡出) }
 */
export function createKirin(scene, curve, { size = 1.4, bodyLen = 0.38, borrowLight = null } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const mat = electricMaterial();
  // ---- 身體：每幀依脊椎重建頂點的管子 ----
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(RINGS * RADIAL * 3), nrm = new Float32Array(RINGS * RADIAL * 3), uv = new Float32Array(RINGS * RADIAL * 2), idx = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < RADIAL; j++) {
    uv[(i * RADIAL + j) * 2] = i / (RINGS - 1); uv[(i * RADIAL + j) * 2 + 1] = j / RADIAL;
    if (i < RINGS - 1) { const a = i * RADIAL + j, b = i * RADIAL + (j + 1) % RADIAL, c = a + RADIAL, d = b + RADIAL; idx.push(a, c, b, b, c, d); }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  const body = new THREE.Mesh(geo, mat);
  body.frustumCulled = false;
  group.add(body);

  // ---- 頭：角、上下顎、鬃刺、眼睛（全部用同一種雷電材質） ----
  const head = new THREE.Group();
  const cone = (r, h, seg = 6) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(size * 1.05, 16, 12), mat); skull.scale.set(1, 0.8, 1.25); head.add(skull);
  const upper = cone(size * 0.75, size * 2.6); upper.rotation.x = Math.PI / 2; upper.position.set(0, size * 0.28, size * 1.7); upper.scale.set(1.1, 1, 0.55); head.add(upper);
  const lower = cone(size * 0.6, size * 2.2); lower.rotation.x = Math.PI / 2; lower.position.set(0, -size * 0.45, size * 1.45); lower.scale.set(1, 1, 0.45); head.add(lower);
  for (const s of [-1, 1]) {
    const horn = cone(size * 0.22, size * 2.8); horn.position.set(s * size * 0.55, size * 1.2, -size * 0.6); horn.rotation.set(-0.9, 0, s * 0.35); head.add(horn);
    const fin = cone(size * 0.16, size * 1.6); fin.position.set(s * size * 0.95, size * 0.2, -size * 0.2); fin.rotation.set(-1.3, 0, s * 1.1); head.add(fin);
  }
  for (let k = 0; k < 6; k++) { const sp = cone(size * 0.18, size * (1.6 - k * 0.15)); sp.position.set(0, size * (0.9 - k * 0.05), -size * (1.0 + k * 0.55)); sp.rotation.x = -1.1; head.add(sp); }
  const eyeMat = new THREE.SpriteMaterial({ map: softDot(64), color: 0xe8f4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const eyes = [-1, 1].map((s) => { const e = new THREE.Sprite(eyeMat); e.scale.setScalar(size * 0.9); e.position.set(s * size * 0.55, size * 0.45, size * 0.9); head.add(e); return e; });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(128), color: tone(0x6a3cf0), transparent: true, depthWrite: false, toneMapped: false, fog: false, opacity: 0.6 }));
  glow.scale.setScalar(size * 9); glow.renderOrder = -1; head.add(glow);
  group.add(head);
  // 有 borrowLight 就借場景常駐的燈（燈數不變，所有材質不用重新編譯）；沒有才自己掛一顆
  const light = borrowLight ? borrowLight(head, { color: 0x8a7cff, distance: 60, decay: 1.6 }) : head.add(new THREE.PointLight(0x8a7cff, 0, 60, 1.6)).children.at(-1);

  // ---- 身旁的電弧 ----
  const arcGeo = new THREE.BufferGeometry();
  const arcs = new THREE.LineSegments(arcGeo, new THREE.LineBasicMaterial({ color: 0xd8e4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  arcs.frustumCulled = false; group.add(arcs);

  const state = { u: 0, k: 0, undulate: 1 };
  const spine = new Array(RINGS).fill(0).map(() => new THREE.Vector3());
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), q = new THREE.Vector3();
  let arcTimer = 0;
  const pointAt = (u, out) => {
    if (u >= 0) return curve.getPointAt(Math.min(1, u), out);
    curve.getPointAt(0, out); return out.addScaledVector(curve.getTangentAt(0), u * curve.getLength());   // 路徑起點之前沿切線延伸
  };

  function update(dt, t) {
    mat.uniforms.uTime.value = t; mat.uniforms.uK.value = state.k;
    // 脊椎：頭在 u，身體往後拖 bodyLen，再加上左右上下的蛇行
    for (let i = 0; i < RINGS; i++) {
      const s = i / (RINGS - 1);
      pointAt(state.u - s * bodyLen, spine[i]);
      pointAt(state.u - s * bodyLen + 0.002, tmp);
      T.subVectors(tmp, spine[i]).normalize();
      N.crossVectors(T, UP).normalize(); B.crossVectors(N, T);
      const w = Math.sin(s * 13 - t * 6.5) * size * 2.2 * s * state.undulate, w2 = Math.cos(s * 9 - t * 5) * size * 1.4 * s * state.undulate;
      spine[i].addScaledVector(N, w).addScaledVector(B, w2);
    }
    // 管子頂點
    for (let i = 0; i < RINGS; i++) {
      const s = i / (RINGS - 1);
      const a = spine[Math.max(0, i - 1)], b = spine[Math.min(RINGS - 1, i + 1)];
      T.subVectors(a, b).normalize(); N.crossVectors(T, UP).normalize(); B.crossVectors(N, T);
      const r = size * Math.min(1, s / 0.05 + 0.35) * Math.pow(1 - s, 0.7) * (1 + 0.08 * Math.sin(t * 30 + i));
      for (let j = 0; j < RADIAL; j++) {
        const ang = (j / RADIAL) * Math.PI * 2;
        const c = Math.cos(ang), sn = Math.sin(ang), o = (i * RADIAL + j) * 3;
        q.copy(spine[i]).addScaledVector(N, c * r).addScaledVector(B, sn * r);
        pos[o] = q.x; pos[o + 1] = q.y; pos[o + 2] = q.z;
        nrm[o] = N.x * c + B.x * sn; nrm[o + 1] = N.y * c + B.y * sn; nrm[o + 2] = N.z * c + B.z * sn;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
    // 頭：放在脊椎最前端，朝前進方向
    head.position.copy(spine[0]);
    T.subVectors(spine[0], spine[3]).normalize();
    head.lookAt(tmp.copy(spine[0]).add(T));
    head.scale.setScalar(Math.max(0.001, state.k));
    light.intensity = 60 * state.k * (0.8 + 0.4 * Math.random());
    glow.material.opacity = 0.5 * state.k;
    eyeMat.opacity = state.k;
    // 電弧每 50ms 換一次
    arcTimer -= dt;
    if (arcTimer <= 0) {
      arcTimer = 0.05;
      const pts = [];
      for (let k = 0; k < 9; k++) {
        const i = Math.floor(Math.random() * RINGS * 0.8), j = Math.min(RINGS - 1, i + 4 + Math.floor(Math.random() * 8));
        const o = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(size * 2.5);
        jag(spine[i].clone().add(o), spine[j].clone().sub(o), pts, size * 1.4);
      }
      arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    }
    arcs.material.opacity = state.k * (0.5 + 0.5 * Math.random());
  }

  function dispose() {
    light.release?.();
    scene.remove(group);
    geo.dispose(); arcGeo.dispose(); mat.dispose(); eyeMat.dispose(); glow.material.dispose(); arcs.material.dispose();
    head.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
  return { group, state, update, spine, head, dispose };
}
