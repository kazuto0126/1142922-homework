// 棋盤的盤面：背光的蜜白透光玉石＋金繼裂紋＋掐絲琺瑯邊框。
//
//  玉石   暖色是刻意挑的：黑子帶紫電、白子是藍色，兩個都和蜜黃互為對比色，棋子放上去自己就會跳出來。
//         石頭有深度：雲絮分兩層、依視角錯開（視差），轉動鏡頭時看得出光在石頭「裡面」。
//  透光   石頭後面有光。黃昏時只透一點，天越黑越亮：夜裡盤面自己照亮，棋子永遠看得清楚。
//  金繼   終結谷一戰把棋盤從中劈開，再用金漆補起來——裂痕沒有藏起來，變成盤上最美的線。
//  琺瑯   外框是掐絲琺瑯：左邊（玩家・佐助）紫底雷紋、右邊（電腦・鳴人）橘底渦紋。
//
// 效能：雲絮、石紋、裂縫只在載入時用 GPU 烘成一張貼圖，之後每幀只取樣；
//       格線、星位、鑲邊用解析式直接算（多近看都是銳利的，也不用高解析貼圖）。
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { vivid } from '../core/vivid.js';

/** 盤面比落子區（board.half）多出來的一圈：放琺瑯邊框（公尺） */
export const RIM = 0.36;

const tone = (hex, k = 1) => new THREE.Color().setRGB(...vivid(hex, k), THREE.LinearSRGBColorSpace);
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// ---------- 烘焙：雲絮（R）、透光度（G）、石紋（B）、離裂縫的距離（A） ----------
// 裂縫：[x, y] 是 -1..1 的盤面座標；第一條是把棋盤劈成左右兩半的主裂縫，其餘是岔出去的支線
const CRACKS = [
  { w: 1, p: [[0.36, -1.02], [0.29, -0.89], [0.34, -0.72], [0.19, -0.57], [0.25, -0.41], [0.08, -0.29], [0.11, -0.12], [-0.09, 0.05], [-0.05, 0.24], [-0.27, 0.41], [-0.21, 0.57], [-0.35, 0.73], [-0.29, 0.88], [-0.37, 1.02]] },
  { w: 0.66, p: [[0.25, -0.41], [0.44, -0.46], [0.53, -0.31], [0.7, -0.34], [0.86, -0.15], [1.02, -0.17]] },
  { w: 0.6, p: [[0.19, -0.57], [0.02, -0.68], [-0.13, -0.62], [-0.29, -0.76], [-0.47, -0.71], [-0.56, -0.88], [-0.52, -1.02]] },
  { w: 0.64, p: [[-0.05, 0.24], [0.13, 0.29], [0.24, 0.45], [0.46, 0.43], [0.55, 0.63], [0.76, 0.69], [0.83, 0.88], [1.02, 0.92]] },
  { w: 0.6, p: [[-0.27, 0.41], [-0.46, 0.36], [-0.57, 0.18], [-0.75, 0.24], [-0.87, 0.09], [-1.02, 0.12]] },
  { w: 0.36, p: [[-0.29, -0.76], [-0.37, -0.57], [-0.51, -0.5]] },
  { w: 0.36, p: [[0.55, 0.63], [0.47, 0.78], [0.51, 0.93]] },
  { w: 0.32, p: [[-0.57, 0.18], [-0.52, 0.02], [-0.63, -0.1]] },
];
const BAKE = `precision highp float; varying vec2 vUv; uniform vec4 uSeg[SEGS]; uniform vec2 uSegW[SEGS];
  float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
    return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + 17.3; a *= 0.5; } return s; }
  void main(){
    vec2 p = vUv * 2.0 - 1.0, q = p * 2.1 + 40.0;
    // 雲絮：把雜訊的座標再用雜訊扭兩次，長出玉石裡那種捲捲的絮
    vec2 w1 = vec2(fbm(q + 1.7), fbm(q + 9.2)), w2 = vec2(fbm(q + 3.2 * w1 + 4.1), fbm(q + 3.2 * w1 + 8.3));
    float f = fbm(q + 2.8 * w2);
    float bands = 0.5 + 0.5 * sin(dot(p, vec2(0.75, 1.0)) * 5.0 + f * 10.0);                 // 層積的帶狀紋（縞瑪瑙）
    float cloud = clamp(mix(smoothstep(0.22, 0.78, f), bands, 0.38), 0.0, 1.0);
    float thru = smoothstep(0.2, 0.8, fbm(q * 0.8 + 2.4 * w1 + 21.0) * 0.75 + bands * 0.25);  // 透光度：薄的地方比較亮
    float ridge = 1.0 - abs(2.0 * fbm(q * 1.5 + 1.8 * w2 + 31.0) - 1.0);
    float vein = pow(smoothstep(0.84, 0.995, ridge), 2.0) * (0.35 + 0.65 * n(p * 5.0 + 3.0));  // 細石紋
    // 裂縫：折線的距離場，座標先抖一下，邊緣才像真的裂開
    vec2 s = p + (vec2(fbm(p * 9.0 + 2.0), fbm(p * 9.0 + 7.0)) - 0.5) * 0.05 + (vec2(n(p * 70.0), n(p * 70.0 + 5.0)) - 0.5) * 0.005;
    float d = 1.0;
    for (int i = 0; i < SEGS; i++) {
      vec2 a = uSeg[i].xy, b = uSeg[i].zw, ab = b - a; float t = clamp(dot(s - a, ab) / dot(ab, ab), 0.0, 1.0);
      float w = mix(uSegW[i].x, uSegW[i].y, t) * (0.62 + 0.76 * n(p * 14.0 + float(i)));       // 寬窄不一：金漆有的地方積得多
      d = min(d, length(s - a - ab * t) - w);
    }
    gl_FragColor = vec4(cloud, thru, vein, clamp(0.5 - d / 0.04, 0.0, 1.0));                   // A：0.5＝金線的邊緣，1＝線心
  }`;

function bake(renderer, size) {
  const segs = [], widths = [];
  for (const { w, p } of CRACKS) for (let i = 0; i < p.length - 1; i++) {
    const k = (j) => (w === 1 ? 1 : 1 - 0.75 * (j / (p.length - 1))) * w * 0.0062;             // 支線越往外越細，最後收成一根髮絲
    segs.push(new THREE.Vector4(...p[i], ...p[i + 1])); widths.push(new THREE.Vector2(k(i), k(i + 1)));
  }
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping });
  rt.texture.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: BAKE.replaceAll('SEGS', String(segs.length)), uniforms: { uSeg: { value: segs }, uSegW: { value: widths } }, depthTest: false, depthWrite: false });
  const quad = new FullScreenQuad(mat), prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(prev);
  quad.dispose(); mat.dispose();
  return rt.texture;
}

/** 掐絲的紋樣（一格可以左右無縫接續）：R＝雷紋、G＝渦紋 */
function wireTexture() {
  const N = 256, u = N / 8, out = document.createElement('canvas'); out.width = out.height = N;
  const strokes = [
    (g) => { g.lineCap = 'square'; g.lineJoin = 'miter'; g.moveTo(-u, 7.2 * u); g.lineTo(0.8 * u, 7.2 * u); for (const [x, y] of [[0.8, 0.8], [6.7, 0.8], [6.7, 5.4], [2.6, 5.4], [2.6, 2.6], [4.8, 2.6], [4.8, 3.6]]) g.lineTo(x * u, y * u); g.moveTo(0.8 * u, 7.2 * u); g.lineTo(9 * u, 7.2 * u); },
    (g) => { g.lineCap = g.lineJoin = 'round'; for (let a = 0; a <= 5.4 * Math.PI; a += 0.12) { const r = (0.25 + (a / (5.4 * Math.PI)) * 2.95) * u; g.lineTo(4 * u + Math.cos(a) * r, 3.7 * u + Math.sin(a) * r); } g.moveTo(-u, 7.2 * u); g.lineTo(9 * u, 7.2 * u); },
  ];
  const ctx = out.getContext('2d'), img = ctx.createImageData(N, N);
  strokes.forEach((draw, ch) => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true }); g.strokeStyle = '#fff'; g.lineWidth = u * 0.62;
    g.beginPath(); draw(g); g.stroke();
    const d = g.getImageData(0, 0, N, N).data;
    for (let i = 0; i < N * N; i++) { img.data[i * 4 + ch] = d[i * 4 + 3]; img.data[i * 4 + 3] = 255; }
  });
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

const GLSL_HEAD = `
  varying vec3 vPos;
  uniform sampler2D uOnyx, uWire; uniform vec4 uDim;            // uDim：half、cell、路數、星位離中心幾格
  uniform float uTime, uGlow, uNight, uWet, uDanger;
  uniform vec3 uMilk, uHoney, uAmber, uInk, uLacquer, uGold, uGoldGlow, uGlowLo, uGlowHi, uEnamelL, uEnamelR, uLampL, uLampR, uRed;
  uniform vec4 uRing[2]; uniform vec3 uRingCol[2];               // 落子時玉石裡盪開的光：x、z、幾秒前、強度
  vec3 oGlow; vec2 oSlope; float oRough, oMetal, oCoat;
  /** 線的覆蓋率：線比一個像素還細時改成變淡，遠看不會斷斷續續 */
  float ink(float d, float hw, float px){ float w = max(hw, px * 0.5); return clamp(0.5 + (w - d) / px, 0.0, 1.0) * min(1.0, hw / w); }
  /** 刻槽或凸線的斜面：d 是帶正負號的「離中心多遠」 */
  float bevel(float d, float hw, float b){ return sign(d) * smoothstep(b, 0.0, abs(abs(d) - hw)); }
`;
const GLSL_SURFACE = `
  {
    vec2 p = vPos.xz; float H = uDim.x, C = uDim.y, N = uDim.z, E = H + ${RIM.toFixed(2)};
    vec2 px = max(fwidth(p), vec2(1e-5)); float pm = max(px.x, px.y);
    vec3 V = normalize(cameraPosition - vPos); vec2 par = V.xz / max(V.y, 0.28);                     // 往石頭裡看：越斜看得越歪
    vec2 uv = p / E * 0.5 + 0.5;
    vec4 o = texture2D(uOnyx, uv);

    // ---- 玉石 ----
    vec3 base = mix(uHoney, uMilk, smoothstep(0.1, 0.75, o.r));
    base = mix(base, uAmber, o.b * 0.55);
    oRough = 0.42 - 0.08 * o.r; oMetal = 0.0; oCoat = 1.0; oSlope = vec2(0.0);
    // 裡面的光：兩層雲絮、深淺不同，依視角錯開
    float t1 = texture2D(uOnyx, uv - par * (0.10 / E)).g, t2 = texture2D(uOnyx, uv * 0.73 + 0.31 - par * (0.34 / E)).g;
    float thru = t1 * 0.6 + t2 * 0.4;
    float drift = 0.5 + 0.5 * sin(p.x * 0.55 + uTime * 0.31 + 2.6 * sin(p.y * 0.42 - uTime * 0.23));   // 石頭後面的光源慢慢移動
    float pool = 1.0 - 0.26 * smoothstep(0.35, 1.3, length(p) / H);                                    // 中間亮、四周收暗
    vec3 glow = mix(uGlowLo, uGlowHi, smoothstep(0.15, 0.7, mix(thru, o.r, 0.45) + (drift - 0.5) * 0.2)) * (0.78 + 0.34 * thru) * (0.92 + 0.16 * drift) * pool * uGlow;
    glow = mix(glow, uAmber * uGlow, o.b * 0.6);
    for (int i = 0; i < 2; i++) if (uRing[i].w > 0.0) {
      float age = uRing[i].z, r = length(p - uRing[i].xy), f = r - age * 5.2;
      glow += uRingCol[i] * uRing[i].w * exp(-age * 2.4) * (exp(-f * f * 9.0) + 0.5 * exp(-r * r * 2.2) * exp(-age * 5.0)) * (0.35 + 0.9 * thru);
    }

    // ---- 格線：刻進石頭、填墨 ----
    vec2 g = p / C + (N - 1.0) * 0.5, k = clamp(floor(g + 0.5), 0.0, N - 1.0), d = (g - k) * C;
    float G = (N - 1.0) * 0.5 * C;
    vec2 hw = mix(vec2(0.0125), vec2(0.021), step(vec2(0.5), abs(step(k, vec2(0.5)) + step(vec2(N - 1.5), k))));   // 最外圈的線粗一點
    vec2 inside = clamp(0.5 + (G + hw.yx - abs(p.yx)) / px.yx, 0.0, 1.0);
    vec2 ln = vec2(ink(abs(d.x), hw.x, px.x), ink(abs(d.y), hw.y, px.y)) * inside;
    float line = max(ln.x, ln.y);
    oSlope += vec2(bevel(d.x, hw.x, 0.009) * inside.x, bevel(d.y, hw.y, 0.009) * inside.y) * 0.55;

    // ---- 金繼：略微凸起的金線 ----
    float ps = pm / E / 0.04 * 0.5 + 0.02, seam = smoothstep(0.5 - ps, 0.5 + ps, o.a), lacquer = smoothstep(0.42 - ps, 0.42 + ps, o.a) * (1.0 - seam);
    vec2 e = vec2(1.5 / 2048.0, 0.0);
    vec2 gs = vec2(texture2D(uOnyx, uv + e.xy).a - o.a, texture2D(uOnyx, uv + e.yx).a - o.a);
    oSlope = mix(oSlope, -gs * 9.0, step(0.02, o.a) * step(o.a, 0.98));
    float gold = seam;

    // ---- 星位：金片外面一圈墨 ----
    vec2 st = abs(g - (N - 1.0) * 0.5); float sd = min(length(st - uDim.w), length(st)) * C;
    line = max(line, ink(sd, 0.088, pm)); gold = max(gold, ink(sd, 0.056, pm));

    // ---- 外框：金邊夾著琺瑯 ----
    vec2 ap = abs(p); float r = max(ap.x, ap.y) - H, side = smoothstep(-0.012, 0.012, p.x), along = ap.x > ap.y ? p.y : p.x;
    float rim = clamp(0.5 + (r - 0.03) / pm, 0.0, 1.0);
    float rail = max(ink(abs(r - 0.05), 0.02, pm), ink(abs(r - 0.315), 0.03, pm));
    vec2 wt = texture2D(uWire, vec2(along / 0.225, (r - 0.07) / 0.215)).rg;
    float wire = smoothstep(0.35, 0.65, mix(wt.r, wt.g, side)) * step(0.07, r) * step(r, 0.285);
    // 四個角和上下正中央：一塊金片，上面嵌一顆寶石
    vec2 cn = ap - (H + 0.178); float cr = max(abs(cn.x), abs(cn.y)), corner = clamp(0.5 + (0.125 - cr) / pm, 0.0, 1.0), gem = ink(length(cn), 0.075, pm);
    float mid = ap.x < ap.y ? clamp(0.5 + (0.06 - ap.x) / pm, 0.0, 1.0) * step(0.05, r) : 0.0;
    vec3 enamel = mix(uEnamelL, uEnamelR, side), lamp = mix(uLampL, uLampR, side);
    float plate = max(max(rail, wire), max(corner * (1.0 - gem), mid)) * rim;

    base = mix(base, uInk, line * 0.94); base = mix(base, uLacquer, lacquer * 0.8); glow *= 1.0 - lacquer * 0.75;
    base = mix(base, enamel * (0.75 + 0.5 * o.r), rim);
    gold = max(gold * (1.0 - rim), plate);
    base = mix(base, uGold * (0.86 + 0.28 * o.g), gold);
    line *= 1.0 - rim;
    oMetal = gold; oRough = mix(mix(oRough, 0.16, rim), 0.27 + 0.1 * o.b, gold); oRough = mix(oRough, 0.7, line * (1.0 - gold));
    oCoat = (1.0 - line * 0.9) * (1.0 - gold * 0.7);
    glow = mix(glow * (1.0 - line * 0.97), lamp * (0.5 + 0.5 * drift + 1.1 * gem * corner) * (0.35 + 0.65 * uNight), rim);
    float glint = pow(0.5 + 0.5 * sin(dot(p, vec2(0.9, 0.55)) * 0.8 - uTime * 0.9), 60.0) * (1.0 - 0.6 * rim);                  // 每隔幾秒，一道光沿著金線掃過去
    glow = mix(glow, uGoldGlow * (0.3 + 0.35 * uNight + 1.1 * glint), gold);

    // ---- 雨：石頭吃水變深、表面像鏡子；禁著點：整塊石頭從裡面透出紅光 ----
    base *= 1.0 - 0.22 * uWet * (1.0 - gold); oRough = mix(oRough, 0.1, uWet * 0.85);
    base = mix(base, base * vec3(0.95, 0.24, 0.2), uDanger * (1.0 - line)); glow = mix(glow, uRed * (0.35 + 0.8 * thru) * (1.0 - line), uDanger);
    diffuseColor.rgb = base; oGlow = glow;
  }
`;

/**
 * 玉石盤面的材質。回傳 { material, setGrid, update, ripple }。
 * renderer 用來烘一次石紋；fine＝高畫質（2048²，否則 1024²）。
 */
export function createOnyx(renderer, { fine = true } = {}) {
  const U = {
    uOnyx: { value: bake(renderer, fine ? 2048 : 1024) }, uWire: { value: wireTexture() }, uDim: { value: new THREE.Vector4(4, 1, 9, 2) },
    uTime: { value: 0 }, uGlow: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uDanger: { value: 0 },
    // 反照率（線性）
    uMilk: { value: lin(0.6, 0.52, 0.4) }, uHoney: { value: lin(0.52, 0.37, 0.19) }, uAmber: { value: lin(0.36, 0.15, 0.035) }, uInk: { value: lin(0.018, 0.011, 0.009) }, uLacquer: { value: lin(0.09, 0.022, 0.012) }, uGold: { value: lin(0.86, 0.5, 0.11) },
    uEnamelL: { value: lin(0.1, 0.018, 0.3) }, uEnamelR: { value: lin(0.5, 0.075, 0.008) },
    // 光（線性，入夜後看到的顏色）
    uGlowLo: { value: tone(0xdba65c) }, uGlowHi: { value: tone(0xf0dcb4) }, uGoldGlow: { value: tone(0xd9921e) }, uLampL: { value: tone(0x4c2196) }, uLampR: { value: tone(0xc03c08) }, uRed: { value: tone(0xd8202c) },
    uRing: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uRingCol: { value: [new THREE.Color(), new THREE.Color()] },
  };
  const material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xffffff, roughness: 0.34, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.2, specularIntensity: 0.4 });
  material.customProgramCacheKey = () => 'onyx-board';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + GLSL_HEAD)
      .replace('#include <map_fragment>', GLSL_SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = oRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = oMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vec3(oSlope.x, 1.0, oSlope.y)), 0.0)).xyz);')   // 盤面水平：斜面直接就是世界座標的法線
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = oGlow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= oCoat;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular /= 1.0 + reflectedLight.directSpecular * mix(5.0, 0.8, oMetal);                  // 再強的逆光也只留一層光澤，不會把遠端整片刷白
        clearcoatSpecularDirect /= 1.0 + clearcoatSpecularDirect * 2.2;`);
  };
  let ring = 0;
  return {
    material, uniforms: U,
    setGrid(half, cell, n) { U.uDim.value.set(half, cell, n, n === 9 ? 2 : 3); },
    /** night、wet、danger 都是 0..1 */
    update(dt, t, { night = 0, wet = 0, danger = 0 }) {
      U.uTime.value = t; U.uNight.value = night; U.uWet.value = wet; U.uDanger.value = danger;
      U.uGlow.value = 0.4 + 0.42 * night;
      for (const r of U.uRing.value) if (r.w > 0) { r.z += dt; if (r.z > 2) r.w = 0; }
    },
    /** 玉石裡盪開一圈光（落子、大招命中） */
    ripple(x, z, hex, k = 1) {
      U.uRing.value[ring].set(x, z, 0, k); U.uRingCol.value[ring].copy(tone(hex));
      ring = (ring + 1) % 2;
    },
  };
}
