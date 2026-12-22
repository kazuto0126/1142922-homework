// 終盤的雙色火焰邊界：棋盤外框燃起一圈火，黑方地盤那段燒紫火、白方地盤那段燒橙火。
// 地盤變動時，兩色的交界沿著邊框慢慢推進（不是瞬間換色）。終盤熱度越高火越大。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { RIM } from '../stage/onyx.js';
import { PAINT, tone, spark } from '../stage/paint.js';

const SEG = 30;          // 每邊的切段數
const MAXE = 48;         // 邊上點數上限（13 路＝48）

const VERT = `attribute float aU; varying float vU; varying vec2 vUv;
  void main(){ vU = aU; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `uniform float uTime, uK, uLen; uniform float uOwn[${MAXE}]; uniform int uE; uniform vec3 uOut[2], uIn[2], uHot;
  varying float vU; varying vec2 vUv;
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += n2(p) * a; p *= 2.03; a *= 0.5; } return s; }
  void main(){
    // 這一點的歸屬：在邊上點之間內插
    float e = vU * float(uE); int i0 = int(floor(e)); float f = fract(e);
    int i1 = i0 + 1; if (i1 >= uE) i1 = 0;
    float o0 = 0.0, o1 = 0.0;
    for (int k = 0; k < ${MAXE}; k++) { if (k == i0) o0 = uOwn[k]; if (k == i1) o1 = uOwn[k]; }
    float own = mix(o0, o1, smoothstep(0.0, 1.0, f));
    float strength = smoothstep(0.1, 0.7, abs(own));
    float h = vUv.y;
    float n = fbm(vec2(vU * uLen * 1.6, h * 2.2 - uTime * 2.4));
    float shape = n * 1.25 - h * (1.35 - 0.35 * strength) + 0.12;
    float body = smoothstep(0.0, 0.3, shape), core = smoothstep(0.3, 0.75, shape);
    float k = smoothstep(-0.12, 0.12, own);                                       // 交界處兩色交融
    vec3 col = mix(mix(uOut[1], uOut[0], k), mix(uIn[1], uIn[0], k), smoothstep(0.1, 0.8, core)); col = mix(col, uHot, smoothstep(0.55, 1.0, core) * (1.0 - h) * 0.6);
    float a = body * (0.35 + 0.65 * strength) * uK * smoothstep(0.0, 0.06, h); if (a < 0.004) discard;
    gl_FragColor = vec4(col * a, a * 0.85);
  }`;

export function createEdgeFire({ stage, board }) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uLen: { value: 30 }, uOwn: { value: new Array(MAXE).fill(0) }, uE: { value: 32 },
      uOut: { value: [tone(0x6a22d8), tone(0xe2560c)] }, uIn: { value: [tone(0xb27aff), tone(0xffa030)] }, uHot: { value: spark(0xfff0dc) } },
    ...PAINT, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false;
  stage.scene.add(mesh);
  let builtHalf = -1;
  const cur = new Float32Array(MAXE), target = new Float32Array(MAXE);
  let heat = 0, heatTarget = 0;

  // 一圈立在外框上的火牆：從左上角順時針（和 edgeOwners 的順序一致）
  function build() {
    const half = board.half, H = 1.15, fo = half + RIM - 0.03;   // 沿著琺瑯外框的外緣
    const corners = [[-fo, -fo], [fo, -fo], [fo, fo], [-fo, fo]];
    const pos = [], uv = [], au = [], idx = [];
    let v = 0;
    for (let s = 0; s < 4; s++) {
      const [x0, z0] = corners[s], [x1, z1] = corners[(s + 1) % 4];
      for (let k = 0; k <= SEG; k++) {
        const f = k / SEG, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, u = (s + f) / 4;
        pos.push(x, BOARD_Y - 0.02, z, x, BOARD_Y - 0.02 + H, z); uv.push(u, 0, u, 1); au.push(u, u);
        if (k < SEG) idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
        v += 2;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(au, 1));
    g.setIndex(idx);
    mesh.geometry.dispose(); mesh.geometry = g;
    mat.uniforms.uLen.value = fo * 8;
    builtHalf = half;
  }

  stage.onFrame((dt, t) => {
    heat += (heatTarget - heat) * Math.min(1, dt * 0.8);
    mesh.visible = heat > 0.01;
    if (!mesh.visible) return;
    if (board.half !== builtHalf) build();
    // 交界慢慢推進：每個邊上點的歸屬以每秒約 0.9 的速度追目標
    const step = dt * 0.9, own = mat.uniforms.uOwn.value;
    for (let i = 0; i < MAXE; i++) { const d = target[i] - cur[i]; cur[i] += Math.sign(d) * Math.min(Math.abs(d), step); own[i] = cur[i]; }
    mat.uniforms.uTime.value = t; mat.uniforms.uK.value = heat;
  });

  return {
    mesh,
    /** edge：edgeOwners() 的結果；heat：0..1 */
    set(edge, h) {
      if (edge) { mat.uniforms.uE.value = edge.length; for (let i = 0; i < MAXE; i++) target[i] = i < edge.length ? edge[i] : 0; }
      heatTarget = h;
    },
    clear() { heatTarget = 0; heat = 0; target.fill(0); cur.fill(0); mesh.visible = false; },
  };
}
