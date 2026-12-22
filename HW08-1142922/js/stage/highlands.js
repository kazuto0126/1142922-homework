// 峽谷之上：棋盤改成浮在峽谷正上空的懸浮石台，四周補上峽谷外的高地、森林、層層遠山、雲海與夕照光束。
// 這些遠景都放在 LAYER_FAR 圖層：主鏡頭會畫，河面的鏡面反射不畫（省一半成本）。
import * as THREE from 'three';
import { graniteTextures, runeRingTexture, softDot } from './textures.js';
import { AIR, enliven } from './lively.js';
import { ORDER, setOrder } from '../core/drawOrder.js';

export const LAYER_FAR = 1;
const SUN_AZ = Math.atan2(0.18, 1);   // 夕陽方位（與 scene.js 的 SUN_DIR 一致）：正後方略偏右

// ---------- 噪聲 ----------
const fract = (v) => v - Math.floor(v);
const hash2 = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
function fbm(x, y, oct = 4) {
  let v = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { v += vnoise(x * f, y * f) * a; n += a; a *= 0.5; f *= 2.03; }
  return v / n;
}
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/** 上游河道的中線：瀑布口（z = -41）在正中央，往遠處左右蜿蜒 */
export function riverX(z) { return smooth(-46, -110, z) * (Math.sin(z * 0.021 + 1.3) * 26 + Math.sin(z * 0.047) * 9); }
const riverW = (z) => 6 + (-41 - z) * 0.03 + (fbm(z * 0.04, 5.3) - 0.5) * 5;

/**
 * 下游（棋盤背後、+z 方向）：360° 旋轉視角時轉到背面看得到的峽谷。
 * 崖壁方塊一路延伸到 z ≈ 150，峽谷在那之前筆直，之後才往遠處蜿蜒、慢慢變寬，河面跟著走。
 */
export const DOWN_BEND = 130;
export function downX(z) { return smooth(DOWN_BEND, DOWN_BEND + 100, z) * (Math.sin(z * 0.022 + 0.9) * 24 + Math.sin(z * 0.051 + 2) * 7 - (Math.sin(DOWN_BEND * 0.022 + 0.9) * 24 + Math.sin(DOWN_BEND * 0.051 + 2) * 7)); }
export const canyonHalf = (z) => 12.5 + smooth(DOWN_BEND, 260, z) * 9;

/**
 * 峽谷外高地的高度（valley 的區域座標）。崖頂約 y = 8.6；
 * 瀑布下游（z > -41）是寬約 25 m 的峽谷；上游是越來越寬的河道；遠處逐漸隆起成丘陵。
 */
export function terrainHeight(x, z) {
  const ax = Math.abs(x);
  let h = 9.8 + (fbm(x * 0.03 + 3, z * 0.03 + 9) - 0.5) * 3.5;   // 稍高於崖壁方塊的頂，崖緣由地形自然收邊
  const r = Math.hypot(x, z + 60);
  // 遠處才隆起成丘陵；夕陽方向（上游）留一條低平的河谷，從棋盤望出去看得到天空與遠山
  const az = Math.atan2(x, -(z + 60)), da = Math.abs(Math.atan2(Math.sin(az - SUN_AZ), Math.cos(az - SUN_AZ)));
  h += smooth(110, 300, r) * Math.max(0, fbm(x * 0.011 + 7, z * 0.011 + 3, 5) - 0.3) * 75 * mix(0.15, 1, smooth(0.25, 0.9, da));
  if (z > -41) {
    const hw = canyonHalf(z), dx = Math.abs(x - downX(z));
    h = mix(-9, h, smooth(hw, hw + 5, dx));                       // 主峽谷（崖壁本身由 valley.js 的岩壁負責），下游往遠處蜿蜒
  } else {
    const w = riverW(z), dx = Math.abs(x - riverX(z));              // 上游河道蜿蜒、往遠處變寬
    h = mix(3.4, h, smooth(w, w + 7, dx));
  }
  return h;
}

/** 岩層的顏色：沿著高度一帶一帶交替（藕紫、玫瑰、藍灰、沙金；偏冷，才襯得出棋盤的暖色），帶一點起伏的歪斜。寫進 out（THREE.Color） */
const STRATA = [0x9a74c4, 0xb87c9c, 0x6c88cc, 0x9c98a8].map((h) => new THREE.Color(h));
export function rockColor(out, y, x, z) {
  const k = (y * 0.34 + (fbm(x * 0.06 + 2, z * 0.06 + 8) - 0.5) * 5 + 40) % 4, i = Math.floor(k), f = smooth(0.25, 0.75, k - i);
  return out.copy(STRATA[i]).lerp(STRATA[(i + 1) % 4], f).multiplyScalar(0.8 + 0.4 * fbm(x * 0.21, y * 0.4 + z * 0.17));
}

// ---------- 高地地形 ----------
function makeTerrain() {
  // 往 +z（下游）多鋪 168 m，網格間距不變（2.625 m），正面看到的地形和原本一模一樣
  const W = 560, D = 588, SX = 210, SZ = 224, Z0 = -340;
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, Z0 + D / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  const col = new Float32Array(p.count * 3);
  const grass = new THREE.Color(0x2cb058), grass2 = new THREE.Color(0x9ccc34), bloom = new THREE.Color(0xe05c9c), wet = new THREE.Color(0x209c94), c = new THREE.Color(), rock = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = terrainHeight(x, z);
    p.setY(i, h);
    const e = 1.2, sl = Math.hypot(terrainHeight(x + e, z) - terrainHeight(x - e, z), terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
    c.copy(grass).lerp(grass2, smooth(0.3, 0.7, fbm(x * 0.05, z * 0.05)));
    c.lerp(bloom, smooth(0.62, 0.74, fbm(x * 0.045 + 31, z * 0.045 + 7)) * 0.55);   // 一片片花田
    rockColor(rock, h, x, z);
    c.lerp(rock, smooth(0.45, 1.3, sl) * (1 - 0.85 * smooth(-1, 7.5, h) * smooth(0.3, 0.58, fbm(x * 0.16 + 4, z * 0.13 + 1))));   // 陡坡露岩，崖頂有青苔垂下來
    c.lerp(rock, smooth(35, 70, h) * 0.6);                     // 高處稀疏
    if (h < 4.2) c.lerp(wet, 0.6);                            // 河道邊濕石，長著水苔
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    uv.setXY(i, (x + (x < 0 ? -h : h)) / 9, z / 9);           // 把高度也攤進貼圖座標：陡坡上的紋理才不會拉成長條
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const t = graniteTextures({ seed: 51, tint: 0xdcd8d4, repeat: 1, moss: 0.12, crackK: 0 });
  const mat = enliven(new THREE.MeshStandardMaterial({ vertexColors: true, map: t.map, bumpMap: t.bump, bumpScale: 0.9, roughness: 0.96, metalness: 0 }));
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

/** 上游的河：從瀑布岩唇往遠處延伸的一條水面（遠景，用環境貼圖反光就夠） */
function makeUpstream() {
  const L = 300, geo = new THREE.PlaneGeometry(1, 1, 1, 240);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getZ(i) + 0.5;        // v 0..1（近→遠）
    const z = -42 - v * L, w = riverW(z);
    p.setXYZ(i, riverX(z) + u * (w + 1.5) * 2, 4.55, z);
  }
  geo.computeVertexNormals();
  // 遠景的河面：直接映出天色（每幀跟著天空變色），近處稍暗、遠處越亮，看起來是反光的水
  const v = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = 0.55 + 0.45 * smooth(-45, -200, p.getZ(i)); v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = k; }
  geo.setAttribute('color', new THREE.BufferAttribute(v, 3));
  const mat = new THREE.MeshBasicMaterial({ color: 0x8a8fa0, vertexColors: true });
  return new THREE.Mesh(geo, mat);
}

/** 下游的河：近處由 valley.js 的鏡面河負責（到 z ≈ 140），更遠處沿著蜿蜒的峽谷延伸到地平線（遠景，映天色） */
function makeDownstream() {
  const Z1 = 130, L = 120, geo = new THREE.PlaneGeometry(1, 1, 1, 120);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = 0.5 - p.getZ(i);        // v 0..1（近→遠）
    const z = Z1 + v * L;
    p.setXYZ(i, downX(z) + u * (canyonHalf(z) + 2.5) * 2, -6.04, z);
  }
  geo.computeVertexNormals();
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = 0.5 + 0.5 * smooth(Z1, Z1 + L, p.getZ(i)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x8a8fa0, vertexColors: true }));
}

// ---------- 森林 ----------
function treeGeometry() {
  const parts = [];
  const add = (g, y, color, cone = true) => {
    g.translate(0, y, 0);
    const ng = g.toNonIndexed(); ng.deleteAttribute('uv');
    const n = ng.attributes.position.count, c = new Float32Array(n * 3);
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, yh = g.boundingBox.max.y - y0;
    for (let i = 0; i < n; i++) {   // 每一層樹冠：底緣被太陽曬到最亮，往上收進上一層的陰影裡
      const k = cone ? 1.3 - 0.85 * (ng.attributes.position.getY(i) - y0) / yh : 1;
      c[i * 3] = color[0] * k; c[i * 3 + 1] = color[1] * k; c[i * 3 + 2] = color[2] * k;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(ng);
  };
  add(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 5), 0.8, [0.35, 0.25, 0.18], false);
  add(new THREE.ConeGeometry(1.35, 1.9, 9), 1.9, [0.72, 0.72, 0.78]);
  add(new THREE.ConeGeometry(1.12, 1.8, 9), 2.85, [0.86, 0.86, 0.88]);
  add(new THREE.ConeGeometry(0.86, 1.6, 9), 3.75, [1, 1, 1]);
  add(new THREE.ConeGeometry(0.56, 1.4, 9), 4.55, [1.16, 1.16, 1.1]);
  let total = 0; for (const g of parts) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function makeForest(statues) {
  const N = 2600, r = rng(77);
  const mat = enliven(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true }), { leaf: 0.03, gain: 0.85, edge: 0.45 });
  const mesh = new THREE.InstancedMesh(treeGeometry(), mat, N + 1100);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  // 深淺翠綠為底，成片的林子裡夾著轉紅、轉金的落葉松（同一片色調相近，不是一棵一棵亂跳）
  const greens = [0x10784c, 0x2c8c2c, 0x0a6468, 0x4c9420].map((h) => new THREE.Color(h)), autumn = [0xe09400, 0xe8b010, 0xd06808, 0xd8a008].map((h) => new THREE.Color(h));
  const tint = (x, z, r) => (fbm(x * 0.035 + 50, z * 0.035 + 20) + (r() - 0.5) * 0.22 > 0.6 ? autumn : greens)[Math.floor(r() * 4)];
  let n = 0, guard = 0;
  while (n < N && guard++ < N * 30) {
    const x = (r() - 0.5) * 480, z = -320 + r() * 380;
    const ax = Math.abs(x), dist = Math.hypot(x, z + 40);
    if (r() > 1 - smooth(110, 260, dist)) continue;                    // 越遠越稀
    if (z > -43 && ax < 15.5) continue;                                 // 峽谷
    if (statues.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 9)) continue;   // 石像腳下不長樹
    if (z < -41 && Math.abs(x - riverX(z)) < riverW(z) + 5) continue;
    const h = terrainHeight(x, z);
    const e = 1.5, sl = Math.hypot(terrainHeight(x + e, z) - terrainHeight(x - e, z), terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
    if (sl > 0.55 || h > 60) continue;
    if (fbm(x * 0.02 + 11, z * 0.02) < 0.38) continue;                // 成片的林地與空地
    const k = 0.75 + r() * 0.9;
    q.setFromAxisAngle(v.set(0, 1, 0), r() * 6.28);
    m.compose(v.set(x, h - 0.2, z), q, s.set(k * (0.85 + r() * 0.3), k * (0.9 + r() * 0.5), k * (0.85 + r() * 0.3)));
    mesh.setMatrixAt(n, m);
    c.copy(tint(x, z, r)).multiplyScalar(0.85 + r() * 0.35);
    mesh.setColorAt(n, c);
    n++;
  }
  // 下游兩岸（棋盤背後）：另外用一組亂數補種，不改動原本那片森林
  const r2 = rng(78);
  guard = 0;
  while (n < N + 1100 && guard++ < 40000) {
    const x = (r2() - 0.5) * 480, z = 60 + r2() * 190;
    const dist = Math.hypot(x, z + 40);
    if (r2() > 1 - smooth(130, 300, dist)) continue;
    if (Math.abs(x - downX(z)) < canyonHalf(z) + 3) continue;
    const h = terrainHeight(x, z);
    const e = 1.5, sl = Math.hypot(terrainHeight(x + e, z) - terrainHeight(x - e, z), terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
    if (sl > 0.55 || h > 60) continue;
    if (fbm(x * 0.02 + 11, z * 0.02) < 0.38) continue;
    const k = 0.75 + r2() * 0.9;
    q.setFromAxisAngle(v.set(0, 1, 0), r2() * 6.28);
    m.compose(v.set(x, h - 0.2, z), q, s.set(k * (0.85 + r2() * 0.3), k * (0.9 + r2() * 0.5), k * (0.85 + r2() * 0.3)));
    mesh.setMatrixAt(n, m);
    c.copy(tint(x, z, r2)).multiplyScalar(0.85 + r2() * 0.35);
    mesh.setColorAt(n, c);
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- 遠山（三層環狀山脊，自帶空氣透視，不吃場景霧） ----------
function makeRanges() {
  const group = new THREE.Group();
  const uniforms = {
    uHaze: { value: new THREE.Color(0.9, 0.55, 0.4) }, uDeep: { value: new THREE.Color(0.2, 0.15, 0.25) },
    uRim: { value: new THREE.Color(1, 0.6, 0.35) }, uTime: { value: 0 },
  };
  const layers = [
    { R: 250, h0: 18, h1: 70, haze: 0.25, seed: 3 },
    { R: 380, h0: 40, h1: 130, haze: 0.5, seed: 8 },
    { R: 560, h0: 70, h1: 210, haze: 0.75, seed: 13 },
  ];
  for (const L of layers) {
    const N = 360, pos = [], top = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI;
      const ridge = 1 - Math.abs(fbm(a * 3.2 + L.seed, L.seed, 5) * 2 - 1);   // 稜線
      let h = mix(L.h0, L.h1, Math.pow(ridge, 1.6) * 0.8 + fbm(a * 9 + L.seed * 2, 1.7) * 0.25);
      const da = Math.abs(Math.atan2(Math.sin(a - SUN_AZ), Math.cos(a - SUN_AZ)));
      h *= mix(0.18, 1, smooth(0.08, 0.55, da));             // 夕陽那一側留一道山口，太陽才看得到
      const x = Math.sin(a) * L.R, z = -60 - Math.cos(a) * L.R;
      pos.push(x, -45, z, x, h, z);
      top.push(0, 1);
      if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uLayer: { value: L.haze } }, side: THREE.DoubleSide, fog: false,
      vertexShader: `attribute float aTop; varying float vTop; varying vec3 vW;
        void main(){ vTop = aTop; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uHaze, uDeep, uRim; uniform float uLayer; varying float vTop; varying vec3 vW;
        void main(){
          vec3 c = mix(uDeep, uHaze, uLayer * 0.75 + 0.1);
          float az = atan(vW.x, -(vW.z + 60.0));
          float sunSide = pow(max(0.0, cos(az - ${SUN_AZ.toFixed(4)})), 6.0);
          c += uRim * smoothstep(0.82, 1.0, vTop) * sunSide * (1.0 - uLayer * 0.6) * 0.6;   // 逆光的稜線鑲金邊
          c = mix(c, uHaze, pow(1.0 - vTop, 2.2) * 0.85);                                     // 山腳被霧吃掉
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = ORDER.ranges;
    group.add(m);
  }
  group.userData.uniforms = uniforms;
  group.userData.mats = group.children.map((m) => m.material);
  return group;
}

// ---------- 雲海 ----------
let cloudTex = null;
function cloudTexture(size = 256) {
  if (cloudTex) return cloudTex;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), im = x.createImageData(size, size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size - 0.5, v = j / size - 0.5, r = Math.hypot(u * 1.0, v * 1.6) * 2;
    const nz = fbm(i / 28, j / 28, 5);
    const a = Math.max(0, 1 - r - (nz - 0.5) * 1.1) ** 1.4;
    const k = (j * size + i) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.min(255, a * 255);
  }
  x.putImageData(im, 0, 0);
  cloudTex = new THREE.CanvasTexture(c);
  return cloudTex;
}

function makeClouds() {
  const r = rng(91), off = [], size = [], seed = [], alpha = [];
  const put = (x, y, z, s, a) => { off.push(x, y, z); size.push(s); seed.push(r()); alpha.push(a); };
  // 峽谷裡的薄霧帶：在崖頂之下、河面之上，稀疏到看得穿
  for (let i = 0; i < 40; i++) put((r() - 0.5) * 20, -2 + r() * 6, -38 + r() * 72, 8 + r() * 9, 0.1 + r() * 0.1);
  // 高地上方的雲海
  for (let i = 0; i < 120; i++) {
    const a = r() * Math.PI * 2, d = 120 + r() * 170;
    put(Math.sin(a) * d, 22 + r() * 22, -60 - Math.cos(a) * d, 26 + r() * 30, 0.18 + r() * 0.22);
  }
  // 遠山前的大雲堤
  for (let i = 0; i < 50; i++) {
    const a = (r() - 0.5) * Math.PI * 1.6, d = 280 + r() * 80;
    put(Math.sin(a) * d, 4 + r() * 26, -60 - Math.cos(a) * d, 60 + r() * 50, 0.4 + r() * 0.3);
  }
  // 棋盤背後（下游方向）的雲堤：360° 轉過去時地平線上也有雲（接在原本的雲後面，前面的雲位置不變）
  for (let i = 0; i < 22; i++) {
    const a = Math.PI + (r() - 0.5) * Math.PI * 0.55, d = 270 + r() * 80;
    put(Math.sin(a) * d, 4 + r() * 24, -60 - Math.cos(a) * d, 60 + r() * 50, 0.35 + r() * 0.3);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.copy(new THREE.PlaneGeometry(1, 1));
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(off), 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
  geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(new Float32Array(alpha), 1));
  geo.instanceCount = size.length;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uMap: { value: cloudTexture() }, uTime: { value: 0 }, uLit: { value: new THREE.Color(1, 0.8, 0.6) }, uShade: { value: new THREE.Color(0.4, 0.3, 0.4) },
      uHaze: { value: new THREE.Color(0.8, 0.5, 0.45) }, uFade: { value: 1 } },
    vertexShader: `attribute vec3 aOff; attribute float aSize, aSeed, aAlpha; uniform float uTime;
      varying vec2 vUv; varying float vA, vRot, vDist, vSun;
      void main(){
        vec3 c = aOff;
        float drift = step(20.0, aSize);                                                  // 峽谷裡的薄霧不漂走，只輕輕晃
        c.x += sin(uTime * 0.05 + aSeed * 40.0) * mix(1.5, 6.0, drift) + drift * uTime * (0.2 + aSeed * 0.3);
        c.x = mix(c.x, mod(c.x + 300.0, 600.0) - 300.0, drift);
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        float s = aSize * (0.9 + 0.1 * sin(uTime * 0.1 + aSeed * 9.0));
        mv.xy += position.xy * vec2(s * 1.6, s);
        vUv = uv; vA = aAlpha; vRot = aSeed * 6.28;
        vDist = -mv.z;
        vec3 w = (modelMatrix * vec4(c, 1.0)).xyz;
        vSun = clamp(-normalize(w - cameraPosition).z, 0.0, 1.0);   // 朝夕陽那一側的雲比較亮
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uLit, uShade, uHaze; uniform float uFade;
      varying vec2 vUv; varying float vA, vRot, vDist, vSun;
      void main(){
        vec2 q = vUv - 0.5; float cs = cos(vRot * 0.3), sn = sin(vRot * 0.3); q = mat2(cs, -sn, sn, cs) * q + 0.5;
        float a = texture2D(uMap, q).a;
        vec3 col = mix(uShade, uLit, clamp(vUv.y * 0.9 + 0.1, 0.0, 1.0) * (0.55 + 0.45 * vSun));
        col = mix(col, uHaze, smoothstep(120.0, 420.0, vDist) * 0.7);
        a *= vA * uFade * smoothstep(3.0, 14.0, vDist);
        if (a < 0.003) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = 4;
  return m;
}

// ---------- 夕照光束（從瀑布後方的山口斜射進峽谷） ----------
function makeGodRays() {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);
  const dir = new THREE.Vector3(-0.18, -0.2, 1).normalize();
  const uniforms = { uCol: { value: new THREE.Color(1, 0.6, 0.35) }, uK: { value: 1 }, uTime: { value: 0 } };
  const r = rng(5);
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
      uniforms: { ...uniforms, uDir: { value: dir.clone() }, uW: { value: 3 + r() * 7 }, uL: { value: 70 + r() * 50 }, uSeed: { value: r() * 10 } },
      vertexShader: `uniform vec3 uDir; uniform float uW, uL; varying vec2 vUv;
        void main(){
          vUv = uv;
          vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 side = normalize(cross(uDir, cameraPosition - o));   // 繞著光束軸面向鏡頭
          vec3 w = o + uDir * position.y * uL + side * position.x * uW;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `uniform vec3 uCol; uniform float uK, uTime, uSeed; varying vec2 vUv;
        void main(){
          float x = (vUv.x - 0.5) * 3.2, across = exp(-x * x);
          float along = smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float flick = 0.75 + 0.25 * sin(uTime * 0.35 + uSeed * 7.0 + vUv.y * 3.0);
          gl_FragColor = vec4(uCol * across * along * flick * uK * 0.035, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set((r() - 0.5) * 18 + 2, 12 + r() * 10, -50 - r() * 6);
    m.frustumCulled = false; m.renderOrder = 5;
    group.add(m);
  }
  group.userData.uniforms = uniforms;
  group.userData.mats = group.children.map((m) => m.material);
  return group;
}

// ---------- 懸浮石台（世界座標，棋盤就在它上面） ----------
export function makeFloatingPlatform() {
  const g = new THREE.Group();
  const t = graniteTextures({ seed: 31, tint: 0x8c84a0, repeat: 2, moss: 0.0, crackK: 0 });
  const mat = enliven(new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.0, roughnessMap: t.rough, roughness: 0.8, metalness: 0.02 }), { edge: 0.3 });
  // 頂面：八角石台。深色拋光石面（左邊透著靛紫、右邊透著赭橙），亮的棋盤和刻紋才跳得出來
  const topMat = new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 0.2, roughness: 0.55, metalness: 0, envMapIntensity: 0.3 });
  topMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, AIR);
    sh.vertexShader = 'varying vec2 vTop;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTop = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 vTop; uniform vec3 uAir;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float side = smoothstep(-5.5, 5.5, vTop.x), grain = clamp(diffuseColor.g * 4.0, 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.014, 0.008, 0.052), vec3(0.05, 0.01, 0.022), side) * (0.6 + 0.6 * grain);`)
      .replace('#include <opaque_fragment>', `outgoingLight = outgoingLight * mix(vec3(1.0), uAir, 0.35) + diffuseColor.rgb * 0.1;
        #include <opaque_fragment>`);
  };
  const top = new THREE.Mesh(new THREE.CylinderGeometry(6.9, 6.75, 0.7, 8, 1), [mat, topMat, mat]);
  top.position.y = -0.4; top.rotation.y = Math.PI / 8; top.receiveShadow = true; top.castShadow = true;
  g.add(top);
  // 底部：從大地被硬扯下來的岩塊，往下收成尖錐，表面坑坑疤疤
  const prof = [[6.7, 0], [6.4, -0.9], [5.9, -2.2], [4.9, -3.8], [3.9, -5.6], [2.8, -7.6], [1.8, -9.6], [0.9, -11.4], [0.25, -12.8], [0, -13.2]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const under = new THREE.LatheGeometry(prof, 56);
  const p = under.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const d = 1 + (fbm(a * 2.2 + 4, y * 0.35, 4) - 0.5) * 0.55 * smooth(0, -2, y) + (vnoise(a * 9, y * 1.3) - 0.5) * 0.18;
    p.setXYZ(i, x * d, y + (vnoise(a * 5, 3.3) - 0.5) * 0.8 * smooth(-3, -12, y), z * d);
  }
  under.computeVertexNormals();
  const rockT = graniteTextures({ seed: 33, tint: 0x8a7c84, repeat: 3, moss: 0.45, crackK: 0.3 });
  const underMat = enliven(new THREE.MeshStandardMaterial({ map: rockT.map, bumpMap: rockT.bump, bumpScale: 1.6, roughnessMap: rockT.rough, roughness: 1 }));
  const underMesh = new THREE.Mesh(under, underMat);
  underMesh.position.y = -0.75; underMesh.receiveShadow = true;
  g.add(underMesh);
  // 垂下的小鐘乳岩
  const r = rng(17);
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = 1.5 + r() * 3.6, len = 1.2 + r() * 2.6;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35 + r() * 0.4, len, 6), underMat);
    cone.rotation.x = Math.PI; cone.position.set(Math.cos(a) * d, -0.75 - (6.7 - d) * 1.4 - len * 0.4, Math.sin(a) * d);
    g.add(cone);
  }
  // 查克拉刻紋環（發光）
  const runes = new THREE.Mesh(new THREE.CircleGeometry(6.8, 64), new THREE.MeshBasicMaterial({
    map: runeRingTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xc9d6ff, toneMapped: false, opacity: 0.7,
  }));
  runes.rotation.x = -Math.PI / 2; runes.position.y = -0.03;
  g.add(runes);
  // 底下透出的查克拉微光（紫橘交錯，夜裡更明顯）
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0x9a7cff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.scale.set(16, 16, 1); glow.position.y = -9;
  g.add(glow);
  // 四周漂浮的碎岩：只上下浮動、慢慢自轉；鏡頭和棋盤之間不放
  const rocks = [];
  const lump = (k) => {
    const geo = new THREE.IcosahedronGeometry(1, 2), q = geo.attributes.position;
    for (let v = 0; v < q.count; v++) {
      const x = q.getX(v), y = q.getY(v), z = q.getZ(v), d = 0.8 + vnoise(x * 2 + k, y * 2 + z * 1.7) * 0.45;
      q.setXYZ(v, x * d, y * d * (0.7 + vnoise(k, 1) * 0.5), z * d);
    }
    geo.computeVertexNormals();
    return geo;
  };
  for (let i = 0; i < 18; i++) {
    const a = r() * Math.PI * 2, d = 9 + r() * 10;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    let y = -9 + r() * 9;
    if (z > 2 || Math.abs(x) < 10) y = Math.min(y, -5 - r() * 4);   // 鏡頭這側、棋盤正後方的壓低，不擋視線
    const s = 0.35 + r() * (i < 5 ? 1.9 : 0.9);
    const m = new THREE.Mesh(lump(i * 3.1), underMat);
    m.scale.setScalar(s); m.position.set(x, y, z); m.rotation.set(r() * 6, r() * 6, r() * 6);
    m.castShadow = false; m.receiveShadow = true;
    g.add(m);
    rocks.push({ m, y0: y, ph: r() * 6.28, sp: 0.25 + r() * 0.4, rot: (r() - 0.5) * 0.15 });
  }
  // 從石台底部不斷剝落、往下墜的碎屑
  const dustN = 90, dp = new Float32Array(dustN * 3), ds = new Float32Array(dustN);
  for (let i = 0; i < dustN; i++) { const a = r() * 6.28, d = r() * 4.5; dp[i * 3] = Math.cos(a) * d; dp[i * 3 + 2] = Math.sin(a) * d; ds[i] = r(); }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dg.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uMap: { value: softDot() }, uTint: { value: new THREE.Color(0.75, 0.68, 0.6) } },
    vertexShader: `attribute float aSeed; uniform float uTime; varying float vA;
      void main(){
        float life = fract(aSeed * 11.3 + uTime * (0.05 + aSeed * 0.04));
        vec3 p = position; p.y = -4.0 - life * life * 34.0 - (1.0 - length(position.xz) / 4.5) * 6.0;
        p.x += sin(uTime * 0.3 + aSeed * 30.0) * life * 1.5;
        vA = smoothstep(0.0, 0.1, life) * (1.0 - life) * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (14.0 + aSeed * 30.0) / -mv.z * 10.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; gl_FragColor = vec4(uTint, a); }`,
  }));
  dust.frustumCulled = false;
  g.add(dust);

  g.userData = { runes, glow, rocks, dust };
  return setOrder(g, ORDER.platform);
}

/** 建立峽谷外的遠景，加進 valley 的 root（區域座標） */
export function createHighlands(root, statues) {
  const terrain = makeTerrain(); root.add(terrain);
  const upstream = makeUpstream(); root.add(upstream);
  const downstream = makeDownstream(); root.add(downstream);
  const forest = makeForest(statues); root.add(forest);
  const ranges = makeRanges(); root.add(ranges);
  const clouds = makeClouds(); root.add(clouds);
  const rays = makeGodRays(); root.add(rays);
  for (const o of [terrain, upstream, downstream, forest, ranges, clouds, rays]) o.traverse((c) => c.layers.set(LAYER_FAR));
  setOrder(terrain, ORDER.terrain); setOrder(forest, ORDER.forest); setOrder(upstream, ORDER.river); setOrder(downstream, ORDER.river);

  const hz = new THREE.Color(), tmp = new THREE.Color();
  return {
    /** sky：目前天空顏色；sun：主光顏色×強度；night 0..1；storm 0..1 */
    update({ t, sky, sun, night, storm, moon }) {
      const U = ranges.userData.uniforms;
      hz.copy(sky);
      U.uHaze.value.copy(hz);
      U.uDeep.value.copy(hz).multiplyScalar(0.32).lerp(tmp.setRGB(0.1, 0.1, 0.16), 0.4);
      U.uRim.value.copy(sun).multiplyScalar(1 - night * 0.7);
      for (const m of ranges.userData.mats) { m.uniforms.uHaze.value.copy(U.uHaze.value); m.uniforms.uDeep.value.copy(U.uDeep.value); m.uniforms.uRim.value.copy(U.uRim.value); }
      upstream.material.color.copy(sky).multiplyScalar(0.8);
      downstream.material.color.copy(sky).multiplyScalar(0.62);
      const cu = clouds.material.uniforms;
      cu.uTime.value = t;
      cu.uLit.value.copy(sky).lerp(sun, 0.45 * (1 - night)).multiplyScalar(1.15 - 0.4 * storm);
      cu.uShade.value.copy(sky).multiplyScalar(0.45);
      cu.uHaze.value.copy(sky);
      cu.uFade.value = 1 - storm * 0.3;
      const k = (1 - Math.min(1, night * 1.6)) * (1 - storm) + moon * 0.25;   // 光束：夕陽時最明顯，入夜消失；月出時淡淡回來
      for (const m of rays.userData.mats) { m.uniforms.uK.value = k; m.uniforms.uTime.value = t; m.uniforms.uCol.value.copy(sun).lerp(tmp.setRGB(0.6, 0.7, 1), moon); }
    },
  };
}
