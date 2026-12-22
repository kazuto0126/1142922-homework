// 查克拉連線：上下左右相連的同色棋子之間長出一段「能量頸」，把兩顆球熔接在一起，一眼看出哪些棋是同一塊（共用氣）。
//   用互補色，在淺色玉石、紫琺瑯、橘琺瑯上都跳得出來：黑＝深紫的管身裡竄著金色雷電，白＝寶藍的管身上纏著橘色風刃。
//   新連上的一段從兩顆球往中間長、接上時迸亮；落子時一道光從那顆子沿著整塊棋跑過去（wave）。
// 一個 InstancedMesh（每段一條面向鏡頭的帶子，明暗算成圓管），全部在 Shader 裡畫。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { vivid } from '../core/vivid.js';
import { stoneLinks } from '../go/links.js';

const MAX = 160;
/** 光跑過一顆子要多久（秒）。氣點冒出的時間也對這個節拍 */
export const STEP = 0.07;
const tone = (hex, k = 1) => new THREE.Color().setRGB(...vivid(hex, k), THREE.LinearSRGBColorSpace);

const VERT = `attribute vec3 aA, aB, aInfo;                          // aInfo：顏色、接上的時刻、光抵達的時刻
  uniform float uTime, uCell, uInset;
  varying vec2 vUv; varying vec3 vSide, vView; varying float vCol, vBorn, vHit;
  void main(){
    vec3 dn = normalize(aB - aA), A = aA + dn * uInset, B = aB - dn * uInset, P = mix(A, B, position.x);
    vView = normalize(cameraPosition - P); vSide = normalize(cross(dn, vView));
    vCol = aInfo.x; vBorn = clamp((uTime - aInfo.y) / 0.34, 0.0, 1.0);
    vHit = (uTime - aInfo.z) / ${STEP.toFixed(3)} - position.x;               // 光跑到這一點之後過了幾步
    float t = abs(position.x * 2.0 - 1.0), pulse = exp(-vHit * vHit * 1.6);
    float w = mix(0.112, 0.24, pow(t, 1.7)) * (1.0 + 0.5 * sin(3.14159 * vBorn) * (1.0 - vBorn) + 0.4 * pulse);   // 兩端粗、中間細：像熔接起來的頸
    P += vSide * position.y * w * uCell;
    vUv = vec2(position.x, position.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
  }`;
const FRAG = `uniform float uTime; uniform vec3 uBody[2], uRim[2], uCore[2], uHot, uEdge;
  varying vec2 vUv; varying vec3 vSide, vView; varying float vCol, vBorn, vHit;
  float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
  float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h1(i), h1(i + 1.0), f); }
  void main(){
    float u = vUv.x, v = vUv.y, av = abs(v), aa = fwidth(v) + 1e-4, nz = sqrt(max(0.0, 1.0 - v * v));
    float grown = smoothstep(1.0 - vBorn * 1.12, 1.12 - vBorn * 1.12, abs(u * 2.0 - 1.0) + 0.001);        // 從兩顆球往中間長
    float a = (1.0 - smoothstep(1.0 - aa * 1.6, 1.0, av)) * (vBorn >= 1.0 ? 1.0 : grown) * step(0.001, vBorn);
    if (a < 0.004) discard;
    bool dark = vCol < 1.5;
    vec3 N = normalize(vSide * v + vView * nz);
    vec3 col = mix(dark ? uBody[0] : uBody[1], dark ? uRim[0] : uRim[1], pow(1.0 - nz, 1.5) * 0.95);
    float core, hot;
    if (dark) {                                                               // 雷電：折線每 70ms 換一次形狀，旁邊跟著一條細的分岔
      float fr = floor(uTime * 14.0), seed = fr * 3.1 + vSide.x * 7.0;
      float d1 = abs(v - (n1(u * 6.0 + seed) - 0.5) * 1.15), d2 = abs(v - (n1(u * 9.0 + seed * 1.7 + 40.0) - 0.5) * 1.6);
      core = max(smoothstep(0.34, 0.16, d1), smoothstep(0.17, 0.07, d2) * 0.8); hot = smoothstep(0.17, 0.05, d1) * (0.75 + 0.25 * h1(fr));
    } else {                                                                  // 風刃：斜斜纏著管身往前轉的月牙，中間寬、兩端尖（邊界銳利，橘和藍才不會混成粉紅）
      float x = u * 2.6 + v * 0.55 + v * v * 0.3 - uTime * 1.6, f = fract(x), af = fwidth(x) + 1e-4, w = 0.36 * nz * (0.75 + 0.25 * h1(floor(x)));
      core = smoothstep(0.0, af, f) * (1.0 - smoothstep(w - af, w, f)); hot = smoothstep(0.0, af, f) * (1.0 - smoothstep(w * 0.38 - af, w * 0.38, f));
    }
    col = mix(col, dark ? uCore[0] : uCore[1], core); col = mix(col, uHot, hot * 0.85);
    col += vec3(0.5, 0.5, 0.55) * pow(max(dot(reflect(-vView, N), normalize(vec3(-0.2, 1.0, -0.3))), 0.0), 40.0) * 0.4;   // 上緣一道反光：看起來是圓的
    col = mix(col, uEdge, smoothstep(0.8, 0.93, av));                          // 深色描邊：什麼底色上都分得開
    float pulse = exp(-vHit * vHit * 1.6), after = vHit > 0.0 ? exp(-vHit * 0.42) * 0.6 : 0.0;
    float flash = max(max(pulse, after), (1.0 - vBorn) * 0.9);
    col = mix(col, uHot * 1.25, flash * (1.0 - smoothstep(0.7, 1.0, av)) * 0.9);
    gl_FragColor = vec4(col * a, a);
  }`;

export function createChakraLinks({ stage, board }) {
  const geo = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 2, 14, 1); plane.translate(0.5, 0, 0);   // x: 0..1 沿線，y: -1..1 橫向
  geo.index = plane.index; geo.setAttribute('position', plane.attributes.position);
  const attr = () => { const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); at.setUsage(THREE.DynamicDrawUsage); return at; };
  const aA = attr(), aB = attr(), aInfo = attr();
  geo.setAttribute('aA', aA); geo.setAttribute('aB', aB); geo.setAttribute('aInfo', aInfo);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uCell: { value: 1 }, uInset: { value: 0.3 },
      uBody: { value: [tone(0x250a6e), tone(0x0a34a4)] }, uRim: { value: [tone(0x6f3df5), tone(0x1f8bff)] }, uCore: { value: [tone(0xffb818), tone(0xff8a10)] },
      uHot: { value: new THREE.Color().setRGB(2.1, 1.75, 1.05, THREE.LinearSRGBColorSpace) }, uEdge: { value: tone(0x0d0626) } },
    transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  stage.scene.add(mesh);
  let now = 0, list = [];
  const births = new Map(), waves = new Map();   // key → 接上的時刻／{ at, flip }
  const keyOf = ([i, j, c]) => c * 1e6 + i * 1000 + j;
  stage.onFrame((dt, t) => { now = t; mat.uniforms.uTime.value = t; });

  function write() {
    const r = board.cell * 0.36, y = BOARD_Y + r * 0.88;
    mat.uniforms.uCell.value = board.cell; mat.uniforms.uInset.value = r * 0.5;
    list.forEach((link, k) => {
      const [i, j, c] = link, w = waves.get(keyOf(link)), p = board.pos(w?.flip ? j : i, y), q = board.pos(w?.flip ? i : j, y);   // 光從 A 端跑向 B 端
      aA.setXYZ(k, p.x, y, p.z); aB.setXYZ(k, q.x, y, q.z); aInfo.setXYZ(k, c, births.get(keyOf(link)), w ? w.at : -1e4);
    });
    geo.instanceCount = list.length;
    aA.needsUpdate = aB.needsUpdate = aInfo.needsUpdate = true;
  }

  const api = {
    mesh,
    /** 依盤面重建連線（b＝null 全部清掉）。新的一段 delay 毫秒後才長出來（等棋子落地） */
    update(b, delay = 0) {
      if (!b) { list = []; geo.instanceCount = 0; births.clear(); waves.clear(); return; }
      list = stoneLinks(b).slice(0, MAX);
      const keep = new Map();
      for (const link of list) keep.set(keyOf(link), births.get(keyOf(link)) ?? now + delay / 1000);
      births.clear(); keep.forEach((v, k) => births.set(k, v));
      write();
    },
    /** 一道光沿著整塊棋跑過去。chain＝chainSteps() 的結果（從哪顆子開始、每顆子第幾步） */
    wave({ chain }) {
      waves.clear();
      const step = new Map(chain.map((s) => [s.i, s.step]));
      for (const link of list) {
        const [i, j] = link;
        if (!step.has(i) || !step.has(j)) continue;
        waves.set(keyOf(link), { at: now + Math.min(step.get(i), step.get(j)) * STEP, flip: step.get(j) < step.get(i) });
      }
      write();
    },
  };
  return api;
}
