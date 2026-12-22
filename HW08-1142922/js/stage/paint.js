// 特效的「顏料式」混色。
//
// 盤面、天空都是亮的，只會加亮的特效畫上去就剩一片白。這裡的做法是：先用特效自己的顏色蓋住背景、再發光，
// 外緣留一圈深色——不管底下是奶油色的玉石、紫色或橘色的琺瑯，還是夜空，形狀和顏色都看得出來。
//
// 著色器輸出預乘過的顏色：rgb＝已經乘過透明度的光，a＝遮住背景的程度（a 給得比較小就帶一點加亮）。
import * as THREE from 'three';
import { vivid } from '../core/vivid.js';

/** 螢幕上要看到 hex 這個顏色時，該給著色器的線性顏色（抵銷 AgX 的去飽和）。k 大於 1 會往白偏並帶出光暈 */
export const tone = (hex, k = 1) => new THREE.Color().setRGB(...vivid(hex, k), THREE.LinearSRGBColorSpace);

const sparks = new Map();
/** 同 tone，但最亮只到 max：純白反推回去是十幾倍的亮度，直接用會整片溢光。有快取，回傳的顏色不要改 */
export function spark(hex, max = 2.6) {
  const h = hex.isColor ? hex.getHex() : hex, key = h * 100 + Math.round(max * 10);
  if (!sparks.has(key)) { const c = tone(h), top = Math.max(c.r, c.g, c.b); sparks.set(key, top > max ? c.multiplyScalar(max / top) : c); }
  return sparks.get(key);
}

/** ShaderMaterial 的混色設定 */
export const PAINT = { transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false };

// ---------- 衝擊波：前緣一道亮線，外側一圈深色描邊，後面拖著渦旋（spin 不是 0）或跳動的電弧（spin 是 0） ----------
export function ringMaterial(c1, c2, radius = 3) {
  const body = spark(c2);
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uC1: { value: spark(c1) }, uC2: { value: body }, uInk: { value: body.clone().multiplyScalar(0.09) }, uSpin: { value: 0 }, uTime: { value: 0 }, uLw: { value: Math.min(0.05, Math.max(0.007, 0.034 / radius)) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK, uSpin, uTime, uLw; uniform vec3 uC1, uC2, uInk; varying vec2 vUv;
      float h(float x){ return fract(sin(x * 127.1) * 43758.5453); }
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x) / 6.28318, live = 1.0 - uK * uK;
        float zap = 0.0, arms;
        if (uSpin == 0.0) {                                                                   // 電：前緣是鋸齒，後面一段一段明滅
          float s = a * 34.0, i = floor(s), f = fract(s), t = floor(uTime * 24.0);
          zap = (mix(h(mod(i, 34.0) + t), h(mod(i + 1.0, 34.0) + t), f) - 0.5) * 0.09;
          arms = 0.3 + 0.7 * step(0.45, h(mod(floor(a * 18.0), 18.0) + t * 3.0));
        } else arms = pow(0.5 + 0.5 * sin(a * 31.41593 - r * 9.0 * sign(uSpin) + uTime * uSpin), 2.0);   // 風：五條渦旋臂
        float front = uK * (0.93 + zap), w = 0.05 + 0.2 * uK, aa = fwidth(r) + 1e-4, d = abs(r - front);
        float tail = smoothstep(front - w, front, r) * step(r, front) * arms;
        float lip = 1.0 - smoothstep(uLw, uLw + aa, d), edge = (1.0 - smoothstep(uLw * 2.1, uLw * 2.1 + aa, d)) * 0.8;
        float al = clamp(tail * 0.8 + lip, 0.0, 1.0) * live;
        edge = max(edge, tail * 0.35) * live;
        vec3 col = mix(uC2, uC1, clamp(lip * 0.85 + tail * tail * 0.5, 0.0, 1.0));
        if (max(al, edge) < 0.004) discard;
        gl_FragColor = vec4(uInk * edge * (1.0 - al) + col * al, edge * (1.0 - al) + al);
      }`,
  });
}

// ---------- 電弧：有粗細的鋸齒帶（白熱的芯、彩色的光、深色描邊） ----------

/** 鋸齒狀主電弧＋分岔。回傳線段清單 [{ a, b, u0, u1, w }]：u＝離起點多遠（0..1，分岔會超過 1），w＝粗細 */
export function boltPath(from, to, { steps = 10, jag = 0.09, forks = 0.28, spread = 3, drop = 2.5, flat = false } = {}) {
  const out = [];
  const run = (a, b, depth, u0, w) => {
    const len = a.distanceTo(b), prev = a.clone(), span = depth ? 0.35 : 1;
    for (let k = 1; k <= steps; k++) {
      const p = a.clone().lerp(b, k / steps);
      if (k < steps) p.add(new THREE.Vector3(Math.random() - 0.5, flat ? 0 : (Math.random() - 0.5) * 0.4, Math.random() - 0.5).multiplyScalar(len * jag));
      const ua = u0 + span * (k - 1) / steps, ub = u0 + span * k / steps;
      out.push({ a: prev.clone(), b: p.clone(), u0: ua, u1: ub, w: w * (depth ? 1 - 0.75 * k / steps : 1 - 0.45 * k / steps) });
      if (depth < 2 && Math.random() < forks) run(p, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, flat ? 0 : -Math.random() * drop, (Math.random() - 0.5) * spread)), depth + 1, ub, w * 0.55);
      prev.copy(p);
    }
  };
  run(from, to, 0, 0, 1);
  return out;
}

/** 線段清單 → 有寬度的帶子（寬度在頂點著色器裡撐開） */
export function boltGeometry(segs) {
  const n = segs.length, pos = new Float32Array(n * 12), dir = new Float32Array(n * 12), info = new Float32Array(n * 12), idx = new Uint32Array(n * 6), d = new THREE.Vector3();
  segs.forEach((s, i) => {
    d.subVectors(s.b, s.a); const len = d.length() || 1; d.divideScalar(len);
    for (let v = 0; v < 4; v++) {
      const end = v > 1, p = end ? s.b : s.a, o = (i * 4 + v) * 3, ext = (end ? 1 : -1) * Math.min(0.02, len * 0.12);   // 兩端各多伸一點，轉折處才不會有缺口
      pos.set([p.x + d.x * ext, p.y + d.y * ext, p.z + d.z * ext], o); dir.set([d.x, d.y, d.z], o); info.set([v % 2 ? 1 : -1, end ? s.u1 : s.u0, s.w], o);
    }
    idx.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** uHeat：1＝白熱、0＝冷掉的焦痕；uGrow：電弧爬到多遠；uK：整體濃淡；flat＝平貼盤面（否則永遠面向鏡頭） */
export function boltMaterial({ core = 0xffffff, body = 0x8a4bff, ink = 0x1d0b4a, width = 0.05, flat = false } = {}) {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { uWidth: { value: width }, uFlat: { value: flat ? 1 : 0 }, uK: { value: 1 }, uGrow: { value: 2 }, uHeat: { value: 1 }, uCore: { value: spark(core) }, uBody: { value: tone(body) }, uInk: { value: tone(ink) } },
    vertexShader: `attribute vec3 aDir, aInfo; uniform float uWidth, uFlat; varying float vV, vU;
      void main(){ vec3 p = (modelMatrix * vec4(position, 1.0)).xyz, n = uFlat > 0.5 ? vec3(0.0, 1.0, 0.0) : normalize(cameraPosition - p);
        p += normalize(cross(aDir, n) + vec3(1e-5, 0.0, 0.0)) * aInfo.x * uWidth * aInfo.z; vV = aInfo.x; vU = aInfo.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uK, uGrow, uHeat; uniform vec3 uCore, uBody, uInk; varying float vV, vU;
      void main(){ if (vU > uGrow) discard;
        float v = abs(vV), aa = fwidth(vV) + 1e-4;
        float core = 1.0 - smoothstep(0.3, 0.3 + aa, v), body = 1.0 - smoothstep(0.62, 0.62 + aa, v), edge = 1.0 - smoothstep(1.0 - aa, 1.0, v);
        vec3 col = mix(uInk, mix(uBody, uCore, core * smoothstep(0.35, 0.9, uHeat)), body * smoothstep(0.0, 0.45, uHeat));
        float al = max(body, edge * mix(0.35, 0.85, uHeat)) * uK; if (al < 0.004) discard;
        gl_FragColor = vec4(col * al, al); }`,
  });
}
