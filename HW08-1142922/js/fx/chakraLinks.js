// 查克拉連線：上下左右相連的同色棋子之間拉一條能量線。
// 黑＝跳動的紫白雷電，白＝沿著線流動的藍色風流。看得出哪些棋連在一起（同一塊棋共用氣）。
// 一個 InstancedMesh（每條線一個面向鏡頭的細帶），全部在 Shader 裡畫，新連上的線 0.4 秒淡入。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { stoneLinks } from '../go/links.js';

const MAX = 160;

const VERT = `attribute vec3 aA, aB; attribute float aCol, aBirth;
  uniform float uTime, uWidth, uInset;
  varying vec2 vUv; varying float vCol, vFade;
  void main(){
    vec3 d = aB - aA; float L = length(d); vec3 dn = d / max(L, 1e-4);
    vec3 A = aA + dn * uInset, B = aB - dn * uInset;          // 從棋子表面拉到棋子表面
    vec3 P = mix(A, B, position.x);
    vec3 side = normalize(cross(dn, cameraPosition - P));      // 永遠面向鏡頭的細帶
    P += side * position.y * uWidth;
    vUv = vec2(position.x, position.y); vCol = aCol;
    vFade = clamp((uTime - aBirth) / 0.4, 0.0, 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
  }`;
const FRAG = `uniform float uTime; varying vec2 vUv; varying float vCol, vFade;
  float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
  float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h1(i), h1(i + 1.0), f); }
  void main(){
    float u = vUv.x, s = vUv.y;
    float ends = pow(sin(3.14159 * u), 0.6);
    vec3 col; float a;
    if (vCol < 1.5) {
      // 雷電：中心線每 70ms 換一次折線形狀
      float fr = floor(uTime * 14.0);
      float off = (n1(u * 7.0 + fr * 3.1) - 0.5) * 1.1 * sin(3.14159 * u);
      float dd = abs(s - off);
      float core = smoothstep(0.16, 0.0, dd), glow = smoothstep(0.9, 0.0, dd) * 0.35;
      float on = step(0.18, h1(fr + 0.37));                          // 偶爾熄一下，像真的電
      col = vec3(0.95, 0.9, 1.0) * core + vec3(0.6, 0.35, 1.0) * glow;
      a = (core + glow) * on;
    } else {
      // 風流：幾道沿著線往前流的細線
      float a2 = 0.0;
      for (int k = 0; k < 3; k++) {
        float fk = float(k), lane = (fk - 1.0) * 0.45;
        float f = fract(u * 2.0 - uTime * (1.6 + fk * 0.35) + fk * 0.31);
        float streak = smoothstep(0.0, 0.04, f) * pow(1.0 - f, 5.0);
        a2 += streak * smoothstep(0.34, 0.0, abs(s - lane)) * 1.6;
      }
      float glow = smoothstep(1.0, 0.0, abs(s)) * 0.3;
      col = mix(vec3(0.15, 0.5, 1.0), vec3(0.8, 0.95, 1.0), clamp(a2, 0.0, 1.0)) * (a2 + glow);
      a = a2 + glow;
    }
    a *= ends * vFade;
    gl_FragColor = vec4(col * a * 2.6, 1.0);
  }`;

export function createChakraLinks({ stage, board }) {
  const geo = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 2, 16, 1); plane.translate(0.5, 0, 0);   // x: 0..1 沿線，y: -1..1 橫向
  geo.index = plane.index; geo.setAttribute('position', plane.attributes.position);
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3), aB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  const aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1), aBirth = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
  for (const at of [aA, aB, aCol, aBirth]) at.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aA', aA); geo.setAttribute('aB', aB); geo.setAttribute('aCol', aCol); geo.setAttribute('aBirth', aBirth);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uWidth: { value: 0.08 }, uInset: { value: 0.3 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  stage.scene.add(mesh);
  let now = 0;
  const births = new Map();
  stage.onFrame((dt, t) => { now = t; mat.uniforms.uTime.value = t; });

  return {
    mesh,
    /** 依盤面重建連線（b＝null 全部清掉） */
    update(b) {
      if (!b) { geo.instanceCount = 0; births.clear(); return; }
      const r = board.cell * 0.36, y = BOARD_Y + r * 0.88;
      mat.uniforms.uWidth.value = board.cell * 0.13; mat.uniforms.uInset.value = r * 0.7;
      const L = stoneLinks(b).slice(0, MAX), keep = new Map();
      L.forEach(([i, j, c], k) => {
        const key = i * 1000 + j;
        const birth = births.has(key) ? births.get(key) : now; keep.set(key, birth);
        const p = board.pos(i, y), q = board.pos(j, y);
        aA.setXYZ(k, p.x, y, p.z); aB.setXYZ(k, q.x, y, q.z); aCol.setX(k, c); aBirth.setX(k, birth + 0.15);   // 等落子衝擊過了再連上
      });
      births.clear(); keep.forEach((v, k) => births.set(k, v));
      geo.instanceCount = L.length;
      for (const at of [aA, aB, aCol, aBirth]) at.needsUpdate = true;
    },
  };
}
