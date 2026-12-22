// 生機：讓棋盤四周的風景亮起來、動起來，但不搶棋盤的戲。
//  - enliven()：風景材質共用的「空氣色」與輪廓光。風景可以單獨提亮、染色，棋盤和棋子的打光完全不受影響
//  - 天燈：兩岸各自為支持的一方放天燈（左紫右橘），從谷底慢慢升上夜空；下暴雨時熄掉大半，月亮出來又滿天都是
//  - 流螢（黃昏是被夕陽照亮的金色花粉）、隨風斜飄的紅葉與花瓣、低空掠過河面的白鶴
// 位置全部在頂點著色器裡用時間算出來，CPU 每幀只更新幾個 uniform；數量跟著畫質的 particles 縮放。
import * as THREE from 'three';
import { vivid } from '../core/vivid.js';
import { softDot } from './textures.js';

const V3 = (hex, k = 1) => new THREE.Vector3(...vivid(hex, k));
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

const AIR_DIR = `vec3(${new THREE.Vector3(-0.5, 0.72, -0.3).normalize().toArray().map((v) => v.toFixed(4)).join(', ')})`;
/** 所有風景材質共用（同一份 uniform，每幀由 valley 更新一次） */
export const AIR = { uAir: { value: new THREE.Vector3(1, 1, 1) }, uEdge: { value: new THREE.Vector3(0, 0, 0) } };

/**
 * 風景材質加料。uAir：打完光之後整片乘上天色（用來提亮、染色）；uEdge：輪廓鑲一圈天光，前後的層次才分得開。
 * leaf > 0：葉子會透光，背光時亮起來（樹林用）。
 */
export function enliven(mat, { leaf = 0, edge = 1, gain = 1, sat = 1.6 } = {}) {
  const prev = mat.onBeforeCompile, key = `${mat.customProgramCacheKey?.() ?? ''}|lively|${leaf}|${edge}|${gain}|${sat}`;
  mat.onBeforeCompile = (sh, renderer) => {
    prev?.call(mat, sh, renderer);
    Object.assign(sh.uniforms, AIR);
    sh.fragmentShader = 'uniform vec3 uAir, uEdge;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `{
        float edgeK = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        float wrap = dot(normal, (viewMatrix * vec4(${AIR_DIR}, 0.0)).xyz) * 0.5 + 0.5;     // 只照風景的一道側逆光：受光面和背光面分得開
        outgoingLight = outgoingLight * uAir * mix(0.42, 1.35, wrap * wrap) * ${gain.toFixed(2)} + uEdge * edgeK * edgeK * edgeK * ${edge.toFixed(2)};
        ${leaf ? `outgoingLight += diffuseColor.rgb * uAir * ${leaf.toFixed(3)};` : ''}
        outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, ${sat.toFixed(2)});   // 色調映射會把顏色往灰拉，先補回來（分量可以是負的）
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** 由好幾個小幾何併成一個（只留位置與自訂屬性） */
function instanced(base, attrs, n) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  for (const [k, [arr, size]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(arr), size));
  g.instanceCount = n;
  g.userData.n = n;
  return g;
}

// ---------- 天燈 ----------
const LANTERN_H = 1.5, GROUND = -10;
// 共用的飄升路徑：谷底出生、隨風左右晃著往上，頭尾淡入淡出
const RISE = `attribute vec3 aFrom; attribute vec4 aWay;   // aWay：上升高度、週期、相位、大小
  uniform float uTime; uniform vec2 uShare;
  varying float vShow, vFlick;
  vec3 rise(out float size){
    float ph = fract(aWay.z + uTime / aWay.y);
    vec3 p = aFrom;
    p.y += ph * aWay.x;
    p.x += sin(uTime * 0.21 + aWay.z * 40.0) * (0.5 + ph * 1.6) + ph * 1.5;
    p.z += cos(uTime * 0.17 + aWay.z * 23.0) * (0.4 + ph * 1.2);
    float rank = fract(aWay.z * 7.31 + aFrom.z * 0.37), share = aFrom.x < 0.0 ? uShare.x : uShare.y;
    vShow = smoothstep(0.0, 0.1, ph) * smoothstep(1.0, 0.8, ph) * smoothstep(rank - 0.06, rank + 0.04, share);
    vFlick = 0.88 + 0.12 * sin(uTime * (5.0 + rank * 4.0) + aWay.z * 90.0) * sin(uTime * 3.1 + rank * 30.0);
    vShow *= smoothstep(4.0, 9.0, distance(cameraPosition, p));   // 鏡頭轉到旁邊時，擋在眼前的先淡掉
    size = aWay.w * (0.35 + 0.65 * vShow) * step(0.004, vShow);
    return p;
  }`;

function makeLanterns() {
  const N = 78, r = rng(61), from = [], way = [], side = [];
  const put = (x, y, z, h, T, s) => { from.push(x, y, z); way.push(h, T, r(), s); side.push(x < 0 ? 0 : 1); };
  for (let i = 0; i < N; i++) {
    const s = i % 2 ? 1 : -1;
    // 崖頂在 y ≈ -10、河面在 y ≈ -26：各自從地面高度放起
    if (i < 16) put(s * (11.6 + r() * 5.5), GROUND, -15 + r() * 17, 17 + r() * 7, 52 + r() * 34, 0.8 + r() * 0.35);                     // 棋盤兩側的崖頂
    else if (i < 40) { const x = 8 + r() * 19; put(s * x, x < 11.5 ? GROUND - 15 : GROUND, -38 + r() * 20, 26 + r() * 12, 66 + r() * 44, 0.95 + r() * 0.6); }   // 瀑布兩旁
    else put(s * (6 + r() * 46), GROUND + r() * 4, -56 - r() * 96, 46 + r() * 22, 90 + r() * 60, 1.1 + r() * 0.9);                      // 上游遠處，往天邊飄
  }
  const order = [...Array(N).keys()].sort((a, b) => ((a * 37) % N) - ((b * 37) % N));   // 打散順序：畫質低、只畫前幾個時，遠近左右仍然平均
  const pick = (arr, k) => order.flatMap((i) => arr.slice(i * k, i * k + k));
  const attrs = { aFrom: [pick(from, 3), 3], aWay: [pick(way, 4), 4], aSide: [pick(side, 1), 1] };
  const prof = [[0.34, 0], [0.4, 0.05], [0.52, 0.42], [0.62, 0.86], [0.6, 1.1], [0.46, 1.34], [0.2, 1.47], [0, LANTERN_H]].map(([a, b]) => new THREE.Vector2(a, b));
  const uniforms = { uTime: { value: 0 }, uShare: { value: new THREE.Vector2(0.3, 0.3) }, uK: { value: 1 } };
  const paper = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { ...uniforms, uHotL: { value: V3(0xf0d8ff, 1.5) }, uLowL: { value: V3(0xb070ff) }, uTopL: { value: V3(0x5a2cb8) }, uHotR: { value: V3(0xffe9b0, 1.5) }, uLowR: { value: V3(0xffa63c) }, uTopR: { value: V3(0xc8481c) } },
    vertexShader: `${RISE}
      attribute float aSide; varying float vH, vS, vA; varying vec3 vN, vV;
      void main(){
        float size; vec3 c = rise(size);
        float yaw = uTime * 0.12 + aWay.z * 6.0, lean = sin(uTime * 0.6 + aWay.z * 50.0) * 0.07;
        vec3 p = position; p.x += p.y * lean;
        p.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * p.xz;
        vec3 n = normal; n.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * n.xz;
        vH = position.y / ${LANTERN_H.toFixed(2)}; vS = aSide; vA = atan(position.z, position.x);
        vec4 w = modelMatrix * vec4(c + p * size, 1.0);
        vN = n; vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uK; uniform vec3 uHotL, uLowL, uTopL, uHotR, uLowR, uTopR;
      varying float vShow, vFlick, vH, vS, vA; varying vec3 vN, vV;
      void main(){
        if (vShow < 0.01) discard;
        vec3 hot = mix(uHotL, uHotR, vS), low = mix(uLowL, uLowR, vS), top = mix(uTopL, uTopR, vS);
        float facing = abs(dot(normalize(vN), normalize(vV)));
        vec3 c = mix(low, top, smoothstep(0.25, 1.0, vH));                          // 火在底部：越往上越暗、越紅
        c = mix(c, hot, exp(-vH * 4.2) * (0.55 + 0.45 * facing));
        c *= 0.62 + 0.38 * facing;                                                   // 紙是弧面，邊緣較厚較暗
        c *= 1.0 - 0.3 * smoothstep(0.94, 1.0, abs(cos(vA * 3.0))) * smoothstep(0.0, 0.2, vH);   // 六道竹骨
        if (!gl_FrontFacing) c = hot * (0.8 + 0.4 * (1.0 - vH));                   // 從開口看進去是火光
        if (vH < 0.03) c = top * 0.4;                                                // 底圈
        gl_FragColor = vec4(c * vFlick * uK * (0.4 + 0.6 * vShow), 1.0);
      }`,
  });
  const halo = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    uniforms: { ...uniforms, uMap: { value: softDot() }, uL: { value: new THREE.Vector3(0.5, 0.12, 1.15) }, uR: { value: new THREE.Vector3(1.1, 0.36, 0.05) } },
    vertexShader: `${RISE}
      attribute float aSide; varying vec2 vUv; varying float vS;
      void main(){
        float size; vec3 c = rise(size); vUv = uv; vS = aSide;
        vec4 mv = viewMatrix * modelMatrix * vec4(c + vec3(0.0, 0.6 * size, 0.0), 1.0);
        mv.xy += position.xy * size * 5.4;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uK; uniform vec3 uL, uR; varying vec2 vUv; varying float vS, vShow, vFlick;
      void main(){ float a = texture2D(uMap, vUv).a; a *= a * 0.42 * vShow * vFlick * uK; if (a < 0.001) discard; gl_FragColor = vec4(mix(uL, uR, vS) * a, 1.0); }`,
  });
  const g = new THREE.Group();
  const body = new THREE.Mesh(instanced(new THREE.LatheGeometry(prof, 14), attrs, N), paper);
  const glow = new THREE.Mesh(instanced(new THREE.PlaneGeometry(1, 1), attrs, N), halo);
  body.frustumCulled = glow.frustumCulled = false; glow.renderOrder = 6;
  g.add(body, glow);
  return { group: g, uniforms, meshes: [body, glow] };
}

// ---------- 流螢／金色花粉 ----------
function makeMotes() {
  const N = 260, r = rng(19), pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, d = 9.5 + r() * r() * 26;   // 棋盤和石台這一圈留白，不和棋子混在一起
    pos[i * 3] = Math.cos(a) * d * 1.15; pos[i * 3 + 1] = -9 + r() * r() * 14; pos[i * 3 + 2] = Math.sin(a) * d - 9; seed[i] = r();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = { uTime: { value: 0 }, uMap: { value: softDot() }, uK: { value: 1 }, uNight: { value: 0 }, uDay: { value: new THREE.Vector3(1.6, 0.62, 0.1) }, uFlyA: { value: new THREE.Vector3(1.1, 1.25, 0.12) }, uFlyB: { value: new THREE.Vector3(0.05, 1.0, 0.9) } };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms,
    vertexShader: `attribute float aSeed; uniform float uTime, uNight; varying float vA, vPick;
      void main(){
        float a = aSeed * 97.0, slow = uTime * (0.16 + aSeed * 0.2);
        vec3 p = position + vec3(sin(slow + a) * 1.9 + sin(slow * 2.3 + a * 1.7) * 0.6, sin(slow * 0.8 + a * 2.1) * 1.3, cos(slow * 0.9 + a * 1.3) * 1.9);
        float blink = pow(0.5 + 0.5 * sin(uTime * (0.9 + aSeed * 1.7) + a), 3.0);   // 螢火蟲一明一滅
        vA = mix(0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 0.7 + a)), 0.06 + blink, uNight);
        vPick = step(0.62, fract(aSeed * 13.7));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((mix(70.0, 125.0, uNight) + aSeed * 60.0) / -mv.z * projectionMatrix[1][1] * 0.36, 2.0, 30.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uK, uNight; uniform vec3 uDay, uFlyA, uFlyB; varying float vA, vPick;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a; float core = pow(a, 5.0);
        vec3 c = mix(uDay, mix(uFlyA, uFlyB, vPick), uNight);
        gl_FragColor = vec4((c * (a * a * 0.5 + core * 1.8) + core * 0.5) * vA * uK, 1.0); }`,
  });
  const m = new THREE.Points(geo, mat); m.frustumCulled = false; m.renderOrder = 6;
  return { mesh: m, uniforms, n: N };
}

// ---------- 紅葉與花瓣 ----------
function makeLeaves() {
  const N = 96, r = rng(37), at = [], sd = [], col = [], c = new THREE.Color();
  const tones = [0xe8432c, 0xf08a24, 0xffc23c, 0xf27aa6, 0xffb6cc].map((h) => vivid(h));   // 楓紅、橙、金、櫻
  for (let i = 0; i < N; i++) {
    at.push((r() - 0.5) * 64, r() * 23, -38 + r() * 52); sd.push(r());
    const t = tones[Math.floor(r() * tones.length)]; col.push(...t.map((v) => Math.max(0, v)));
  }
  const geo = instanced(new THREE.PlaneGeometry(0.5, 0.5), { aAt: [at, 3], aSeed: [sd, 1], aCol: [col, 3] }, N);
  const uniforms = { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uK: { value: 1 }, uWind: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms,
    vertexShader: `attribute vec3 aAt, aCol; attribute float aSeed; uniform float uTime, uWind; varying vec2 vUv; varying vec3 vC; varying float vK, vLit;
      void main(){
        float t = uTime, s = aSeed, a = s * 80.0;
        vec3 c = aAt;
        c.x = mod(aAt.x + uWind * (0.8 + s * 0.6) + 32.0, 64.0) - 32.0;                       // 風往右吹，從左邊補回來
        c.y = mod(aAt.y - t * (0.55 + s * 0.5), 23.0) - 12.0;
        c.x += sin(t * 0.9 + a) * 0.9; c.z += cos(t * 0.7 + a * 1.3) * 0.7;
        float away = length(c.xz) - 8.0;                                                       // 棋盤上空留白
        vK = smoothstep(0.0, 2.0, max(away, -2.5 - c.y)) * smoothstep(-12.0, -9.0, c.y) * smoothstep(11.0, 7.0, c.y) * smoothstep(8.0, 13.0, distance(cameraPosition, c));
        vec3 ax = normalize(vec3(sin(a), 0.7, cos(a * 1.7)));
        float an = t * (1.1 + s * 1.6) + a, cs = cos(an), sn = sin(an);
        vec3 p = vec3(position.x, 0.0, -position.y) * (0.75 + s * 0.6);
        p.y += (uv.x - 0.5) * (uv.x - 0.5) * 0.5;                                              // 葉片微微捲起
        p = p * cs + cross(ax, p) * sn + ax * dot(ax, p) * (1.0 - cs);
        vec3 n = vec3(0.0, 1.0, 0.0); n = n * cs + cross(ax, n) * sn + ax * dot(ax, n) * (1.0 - cs);
        vLit = 0.55 + 0.65 * abs(n.y);
        vUv = uv; vC = aCol;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(c + p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uLight; uniform float uK; varying vec2 vUv; varying vec3 vC; varying float vK, vLit;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        float w = 0.62 * sqrt(max(0.0, 1.0 - q.y * q.y)) * (0.78 + 0.22 * q.y);             // 花瓣形：上寬下窄
        float d = abs(q.x) - w, aa = fwidth(d) + 0.02;
        float a = smoothstep(aa, -aa, d) * vK * uK;
        if (a < 0.01) discard;
        float vein = smoothstep(0.07, 0.0, abs(q.x)) * 0.25;
        gl_FragColor = vec4(vC * uLight * vLit * (1.0 - vein + 0.25 * q.y), a);
      }`,
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 5;
  return { mesh: m, uniforms };
}

// ---------- 白鶴 ----------
function craneGeometry() {
  const P = [], C = [];
  const white = [1, 1, 1], tip = [0.12, 0.12, 0.17], red = [1.5, 0.12, 0.1], leg = [0.32, 0.28, 0.3];
  const tri = (a, b, c, ca, cb = ca, cc = ca) => { P.push(...a, ...b, ...c); C.push(...ca, ...cb, ...cc); };
  const strip = (rows) => { for (let i = 0; i < rows.length - 1; i++) { const [a, b, ca, cb] = rows[i], [c, d, cc, cd] = rows[i + 1]; tri(a, c, b, ca, cc, cb); tri(b, c, d, cb, cc, cd); } };
  // 身體往 -z 飛：梭形的軀幹（中央隆起）、伸直的細頸、頭頂一點丹紅、往後伸的腳
  const ring = [[-0.5, 0.035], [-0.3, 0.1], [0, 0.125], [0.3, 0.08], [0.55, 0.02]];
  for (const s of [-1, 1]) strip(ring.map(([z, w]) => [[0, w * 0.75, z], [s * w, 0, z], white, white]));
  strip([[[-0.035, 0.01, -0.48], [0.035, 0.01, -0.48], white, white], [[-0.024, 0.03, -0.8], [0.024, 0.03, -0.8], tip, tip], [[-0.024, 0.05, -1.08], [0.024, 0.05, -1.08], white, white], [[-0.03, 0.055, -1.16], [0.03, 0.055, -1.16], red, red], [[-0.004, 0.05, -1.4], [0.004, 0.05, -1.4], tip, tip]]);
  strip([[[-0.02, 0, 0.5], [0.02, 0, 0.5], leg, leg], [[-0.012, 0, 1.05], [0.012, 0, 1.05], leg, leg]]);
  // 兩翼：前緣先往前彎再往後掠，後緣到翼尖收窄；飛羽是黑的
  const wing = [[0.05, -0.3, 0.2], [0.45, -0.42, 0.14], [0.95, -0.4, 0.1], [1.45, -0.24, 0.12], [1.9, 0.02, 0.17], [2.2, 0.22, 0.24]];
  for (const s of [-1, 1]) strip(wing.map(([x, z0, z1], i) => [[s * x, 0.05, z0], [s * x, 0.03, z1], i >= 4 ? tip : white, i >= 3 ? tip : i === 2 ? [0.6, 0.6, 0.66] : white]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(C, 3));
  return g;
}

function makeCranes() {
  // 兩群：一群貼著樹梢從棋盤後方掠過河谷，一群從石像前方橫過；各自隔一段時間出現一次
  const slot = [], sd = [], flock = [], r = rng(83);
  for (const [f, n] of [[0, 7], [1, 5]]) for (let i = 0; i < n; i++) {
    const row = Math.ceil(i / 2), s = i % 2 ? 1 : -1;
    slot.push(i ? s * row * 1.75 : 0, (r() - 0.5) * 0.7, row * 1.7 + (r() - 0.5) * 0.5); sd.push(r()); flock.push(f);
  }
  const geo = instanced(craneGeometry(), { aSlot: [slot, 3], aSeed: [sd, 1], aFlock: [flock, 1] }, sd.length);
  const uniforms = { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uK: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms,
    vertexShader: `attribute vec3 aCol, aSlot; attribute float aSeed, aFlock; uniform float uTime, uK; varying vec3 vC; varying float vLit;
      void main(){
        float T = mix(34.0, 47.0, aFlock), ph = fract(uTime / T + aFlock * 0.45) * mix(2.1, 2.6, aFlock);   // 飛 1、休息 1.1～1.6
        vec3 a = mix(vec3(-32.0, -5.5, 4.0), vec3(48.0, 4.0, -52.0), aFlock), b = mix(vec3(34.0, -1.0, -36.0), vec3(-50.0, 11.0, -34.0), aFlock);
        vec3 dir = normalize(b - a), right = normalize(cross(dir, vec3(0.0, 1.0, 0.0))), up = cross(right, dir);
        vec3 c = mix(a, b, ph) + up * sin(ph * 3.14159) * 1.6;
        float beat = uTime * (5.2 + aSeed * 0.8) + aSeed * 6.28, glide = smoothstep(0.1, 0.6, sin(uTime * 0.5 + aSeed * 2.0));   // 拍幾下、滑翔一段
        float s = abs(position.x), flap = sin(beat - s * 1.1) * mix(0.62, 0.1, glide) + 0.12;
        vec3 p = position; p.y += flap * pow(s, 1.3) * 0.5; p.x *= 1.0 - 0.1 * abs(flap);
        p.y += -sin(beat) * 0.05;
        c += right * aSlot.x + up * (aSlot.y + sin(uTime * 0.8 + aSeed * 9.0) * 0.25) - dir * aSlot.z;
        vec3 w = c + (right * p.x + up * p.y - dir * p.z) * 0.78 * step(ph, 1.0) * uK * smoothstep(5.0, 9.0, distance(cameraPosition, c));
        vC = aCol; vLit = 0.72 + 0.28 * sin(beat - s * 1.1 + 1.2) * min(1.0, s);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: 'uniform vec3 uLight; varying vec3 vC; varying float vLit; void main(){ gl_FragColor = vec4(vC * uLight * vLit, 1.0); }',
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false;
  return { mesh: m, uniforms };
}

export function createLively(stage) {
  const group = new THREE.Group(); stage.scene.add(group);
  const lanterns = makeLanterns(), motes = makeMotes(), leaves = makeLeaves(), cranes = makeCranes();
  group.add(lanterns.group, motes.mesh, leaves.mesh, cranes.mesh);
  let lead = 0, leadNow = 0, wind = 0, q = -1;
  const L = { dusk: new THREE.Vector3(1.25, 0.95, 0.8), tw: new THREE.Vector3(0.85, 0.72, 1.15), night: new THREE.Vector3(0.42, 0.56, 1.25), moon: new THREE.Vector3(0.7, 0.88, 1.5) }, light = new THREE.Vector3(), tmp = new THREE.Vector3();

  stage.onFrame((dt, t, storm, w) => {
    const night = w?.night ?? 0, moon = w?.moon ?? 0;
    const t1 = Math.min(1, night / 0.55), t2 = Math.max(0, Math.min(1, (night - 0.45) / 0.55));
    const quality = stage.getQuality().particles ?? 1;
    if (quality !== q) {   // 畫質改變時才調整數量
      q = quality;
      for (const m of [...lanterns.meshes, leaves.mesh]) m.geometry.instanceCount = Math.round(m.geometry.userData.n * (0.35 + 0.65 * q));
      motes.mesh.geometry.setDrawRange(0, Math.round(motes.n * q));
    }
    leadNow += (lead - leadNow) * Math.min(1, dt * 0.4);
    // 天燈：黃昏零星幾盞 → 入夜漸多；暴雨澆熄大半；月亮出來時最盛
    const share = (0.4 + 0.46 * t1 + 0.25 * moon) * (1 - 0.72 * storm * (1 - moon));
    lanterns.uniforms.uShare.value.set(share * (1 + 0.5 * leadNow), share * (1 - 0.5 * leadNow));
    lanterns.uniforms.uTime.value = t; lanterns.uniforms.uK.value = 0.8 + 0.2 * t1;
    motes.uniforms.uTime.value = t; motes.uniforms.uNight.value = t1; motes.uniforms.uK.value = (0.75 + 0.35 * t1) * (1 - 0.85 * storm);
    light.copy(L.dusk).lerp(L.tw, t1).lerp(tmp.copy(L.night).lerp(L.moon, moon), t2);
    wind += dt * (1.1 + storm * 6.5);
    leaves.uniforms.uTime.value = t; leaves.uniforms.uWind.value = wind; leaves.uniforms.uLight.value.copy(light); leaves.uniforms.uK.value = 1 - 0.35 * storm;
    cranes.uniforms.uTime.value = t; cranes.uniforms.uLight.value.copy(light).multiplyScalar(1.7); cranes.uniforms.uK.value = Math.max(0, 1 - storm * 1.6);   // 下大雨鳥就不飛了
    cranes.mesh.visible = cranes.uniforms.uK.value > 0.02;
  });

  return {
    group, lanterns, motes, leaves, cranes,
    /** 局勢：-1 電腦大優 … 1 玩家大優。領先的那一岸天燈比較多 */
    setLead(k) { lead = Math.max(-1, Math.min(1, k)); },
  };
}
