// 程序化貼圖：花崗岩（石像、峽谷、石台）、查克拉刻紋。全部用 canvas 產生，無外部檔案。
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/** 可無縫重複的值雜訊 */
function valueNoise(size, cells, rand) {
  const g = Array.from({ length: cells * cells }, () => rand());
  return (x, y) => {
    const fx = (x / size) * cells, fy = (y / size) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const at = (a, b) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
  };
}

const cache = new Map();

/** 風化花崗岩：{ map, bump, rough }。tint 為基底色（hex）。 */
export function graniteTextures({ seed = 7, size = 512, tint = 0x6e6a63, repeat = 4, moss = 0.35, crackK = 1 } = {}) {
  const key = `${seed}|${size}|${tint}|${repeat}|${moss}|${crackK}`;
  if (cache.has(key)) return cache.get(key);
  const rand = rng(seed);
  const n1 = valueNoise(size, 8, rand), n2 = valueNoise(size, 32, rand), n3 = valueNoise(size, 96, rand), n4 = valueNoise(size, 5, rand);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const cm = mk(), cb = mk(), cr = mk();
  const im = cm.getContext('2d').createImageData(size, size), ib = cb.getContext('2d').createImageData(size, size), ir = cr.getContext('2d').createImageData(size, size);
  const base = new THREE.Color(tint);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = n1(x, y), b = n2(x, y), c = n3(x, y), m = n4(x, y);
    const h = a * 0.5 + b * 0.32 + c * 0.18;
    const crack = crackK * Math.max(0, 1 - Math.abs(n2(x * 0.7 + 31, y * 1.3) - 0.5) * 22);   // 大片岩壁要關掉（crackK: 0）：亮起來之後，這種彎曲的裂紋看起來像拼圖
    const speck = c > 0.82 ? 0.25 : c < 0.15 ? -0.2 : 0;
    let lum = 0.55 + (h - 0.5) * 0.9 + speck * 0.5 - crack * 0.4;
    let r = base.r * lum, g = base.g * lum, bl = base.b * lum;
    const mossK = Math.max(0, (m - (1 - moss)) / moss) * (1 - b * 0.4);
    r = r * (1 - mossK) + 0.2 * mossK * lum; g = g * (1 - mossK) + 0.27 * mossK * lum; bl = bl * (1 - mossK) + 0.14 * mossK * lum;
    const k = (y * size + x) * 4;
    im.data[k] = Math.min(255, r * 255); im.data[k + 1] = Math.min(255, g * 255); im.data[k + 2] = Math.min(255, bl * 255); im.data[k + 3] = 255;
    const hb = Math.min(1, Math.max(0, h - crack * 0.5));
    ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = hb * 255; ib.data[k + 3] = 255;
    const ro = 0.78 + c * 0.18 - mossK * 0.1 - crack * 0.1;
    ir.data[k] = ir.data[k + 1] = ir.data[k + 2] = Math.min(255, ro * 255); ir.data[k + 3] = 255;
  }
  cm.getContext('2d').putImageData(im, 0, 0); cb.getContext('2d').putImageData(ib, 0, 0); cr.getContext('2d').putImageData(ir, 0, 0);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const out = { map: tex(cm, true), bump: tex(cb, false), rough: tex(cr, false) };
  cache.set(key, out);
  return out;
}

/** 石台邊緣的查克拉刻紋環（發光圖）：同心圓＋放射刻線＋抽象紋樣。 */
export function runeRingTexture(size = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), m = size / 2;
  x.fillStyle = '#000'; x.fillRect(0, 0, size, size);
  x.translate(m, m);
  x.strokeStyle = '#fff'; x.lineCap = 'round';
  const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke(); };
  ring(m * 0.97, 3); ring(m * 0.9, 1.5, 0.7); ring(m * 0.8, 2.5); ring(m * 0.74, 1, 0.5);
  const rand = rng(5);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2, r0 = m * 0.81, r1 = m * (i % 6 === 0 ? 0.96 : 0.89);
    x.globalAlpha = i % 6 === 0 ? 1 : 0.55; x.lineWidth = i % 6 === 0 ? 3 : 1.4;
    x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.stroke();
  }
  // 抽象紋樣：每 30° 一組三角與弧
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 + Math.PI / 12;
    x.save(); x.rotate(a); x.translate(m * 0.855, 0);
    x.globalAlpha = 0.9; x.lineWidth = 2;
    x.beginPath(); x.moveTo(-12, -14); x.lineTo(14, 0); x.lineTo(-12, 14); x.closePath(); x.stroke();
    x.beginPath(); x.arc(0, 0, 6 + rand() * 4, 0, Math.PI * 2); x.stroke();
    x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** 棋盤的資料貼圖：每個交叉點一個像素、兩個值（Shader 用 texelFetch 讀相鄰四點，自己內插出連成一片的圖形） */
export function fieldTexture(n) {
  const t = new THREE.DataTexture(new Float32Array(n * n * 2), n, n, THREE.RGFormat, THREE.FloatType); t.needsUpdate = true;
  return t;
}

/** 接觸陰影（給 alphaMap 用）：alphaMap 讀的是綠色通道，所以要畫成不透明的黑底灰階漸層，不能拿 softDot（漸層只在透明度裡）來當 */
export function shadowDot(size = 128) {
  if (cache.has('shadow' + size)) return cache.get('shadow' + size);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, v] of [[0, 1], [0.42, 0.96], [0.56, 0.72], [0.72, 0.34], [0.87, 0.09], [1, 0]]) { const k = Math.round(v * 255); g.addColorStop(at, `rgb(${k},${k},${k})`); }
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); cache.set('shadow' + size, t);
  return t;
}

/** 柔和圓點貼圖（粒子用） */
export function softDot(size = 64) {
  if (cache.has('dot' + size)) return cache.get('dot' + size);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); cache.set('dot' + size, t);
  return t;
}
