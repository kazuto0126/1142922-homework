// 8×8 棋盤：左熔岩右深海的黑曜石盤面、鑲嵌金線、刻紋外框、斜角金框與紅藍寶珠；底下是一座跨在大地與海洋之間的石台。
import * as THREE from 'three';
import { drawOmega, drawAlpha } from '../assets/emblems.js';

export const CELL = 1;
export const TOP = 0; // 盤面高度

function prng(seed) { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

/**
 * 盤面貼圖（2048）：map 顏色、emissive 發光、bump 凹凸、orm（G 粗糙度、B 金屬度）。
 * 左半是固拉多的熔岩黑曜石、右半是蓋歐卡的深海黑曜石；格線是鑲嵌的金線，外框刻著兩邊的紋路與 Ω／α。
 */
function boardTextures() {
  const S = 2048, U = S / 9.6, o = 0.8 * U, E = o + 8 * U; // 9.6 單位寬（8 格＋兩邊 0.8 的外框）
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const c = mk(), ctx = c.getContext('2d'), e = mk(), ex = e.getContext('2d');
  const b = mk(), bx = b.getContext('2d'), r = mk(), rx = r.getContext('2d');
  const rand = prng(21);

  // ---- 外框：左紅岩、右深海 ----
  const g = ctx.createLinearGradient(0, 0, S, 0);
  g.addColorStop(0, '#3c0f08'); g.addColorStop(0.42, '#22100c'); g.addColorStop(0.58, '#0b1426'); g.addColorStop(1, '#051a42');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
  bx.fillStyle = '#7a7a7a'; bx.fillRect(0, 0, S, S);
  rx.fillStyle = 'rgb(0,150,40)'; rx.fillRect(0, 0, S, S);
  // 外框石紋
  for (let i = 0; i < 9000; i++) {
    const x = rand() * S, y = rand() * S;
    if (x > o && x < E && y > o && y < E) continue;
    const rr = rand() * 2.5 + 0.5;
    ctx.fillStyle = `rgba(${x < S / 2 ? '255,140,90' : '140,200,255'},${rand() * 0.06})`;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
    bx.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${rand() * 0.3})`;
    bx.beginPath(); bx.arc(x, y, rr, 0, Math.PI * 2); bx.fill();
  }
  // 外框紋路：左＝固拉多「線段＋圓點」，右＝蓋歐卡的弧形水紋（都刻在外框上，微微發光）
  const along = (fn) => { for (let i = 0; i < 8; i++) { fn(o + (i + 0.5) * U, o * 0.22, 0); fn(o + (i + 0.5) * U, S - o * 0.22, Math.PI); } };
  along((x, y, rot) => {
    const red = x < S / 2;
    for (const [t, col, w, glow] of [[ctx, red ? '#b8481c' : '#2a78c8', 5, 0], [bx, '#3a3a3a', 6, 0], [ex, red ? '#7a2a08' : '#0c4a80', 3, 10]]) {
      t.save(); t.translate(x, y); t.rotate(rot); t.strokeStyle = col; t.fillStyle = col; t.lineWidth = w; t.lineCap = 'round';
      if (glow) { t.shadowColor = red ? '#ff5a10' : '#20a8ff'; t.shadowBlur = glow; }
      if (red) {
        t.beginPath(); t.moveTo(-U * 0.3, 0); t.lineTo(-U * 0.05, U * 0.06); t.lineTo(U * 0.22, 0); t.stroke();
        t.beginPath(); t.arc(U * 0.26, 0, w * 1.6, 0, Math.PI * 2); t.fill();
      } else {
        t.beginPath(); t.arc(-U * 0.1, U * 0.09, U * 0.13, Math.PI * 1.1, Math.PI * 1.9); t.stroke();
        t.beginPath(); t.arc(U * 0.16, U * 0.09, U * 0.13, Math.PI * 1.1, Math.PI * 1.9); t.stroke();
      }
      t.restore();
    }
  });

  // ---- 格子：拋光黑曜石，左暖右冷，帶一點大理石紋 ----
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const x = o + col * U, y = o + row * U, warm = col < 4;
    const cg = ctx.createRadialGradient(x + U * 0.35, y + U * 0.3, 4, x + U / 2, y + U / 2, U * 0.8);
    const v = (rand() - 0.5) * 6;
    cg.addColorStop(0, warm ? `rgb(${42 + v},${22 + v},${20 + v})` : `rgb(${16 + v},${26 + v},${46 + v})`);
    cg.addColorStop(1, warm ? '#0c0606' : '#04070f');
    ctx.fillStyle = cg; ctx.fillRect(x, y, U, U);
    // 每格微微凸起（磚面），邊緣做斜角
    const bg = bx.createLinearGradient(x, y, x + U, y + U);
    bg.addColorStop(0, '#a8a8a8'); bg.addColorStop(1, '#8c8c8c');
    bx.fillStyle = bg; bx.fillRect(x, y, U, U);
    rx.fillStyle = 'rgb(0,38,0)'; rx.fillRect(x, y, U, U);
  }
  // 大理石紋：左邊熔岩細流、右邊海流
  for (const warm of [true, false]) {
    for (let k = 0; k < 16; k++) {
      let x = warm ? o + rand() * 4 * U : o + 4 * U + rand() * 4 * U, y = o + rand() * 8 * U;
      const pts = [[x, y]];
      for (let j = 0; j < 14; j++) { x += (rand() - 0.5) * U * 0.5; y += (rand() - 0.3) * U * 0.45; pts.push([x, y]); }
      for (const [t, col, w, blur] of [[ctx, warm ? 'rgba(255,110,40,0.16)' : 'rgba(80,190,255,0.14)', 2.4, 0], [ex, warm ? 'rgba(255,80,10,0.22)' : 'rgba(20,150,255,0.2)', 1.4, 6]]) {
        t.save(); t.beginPath(); t.rect(warm ? o : o + 4 * U, o, 4 * U, 8 * U); t.clip();
        if (blur) { t.shadowColor = warm ? '#ff4a00' : '#1aa0ff'; t.shadowBlur = blur; }
        t.strokeStyle = col; t.lineWidth = w; t.beginPath(); t.moveTo(...pts[0]); for (const p of pts) t.lineTo(...p); t.stroke(); t.restore();
      }
    }
  }

  // ---- 金線鑲嵌 ----
  const LW = U * 0.034;
  for (let i = 0; i <= 8; i++) {
    for (const [t, col, w] of [[bx, '#4a4a4a', LW * 1.9], [bx, '#d0d0d0', LW], [rx, 'rgb(0,70,255)', LW], [ctx, '#c99a3e', LW], [ctx, '#f4d488', LW * 0.35], [ex, '#6e4a14', LW * 0.5]]) {
      t.strokeStyle = col; t.lineWidth = w;
      t.beginPath(); t.moveTo(o + i * U, o - LW / 2); t.lineTo(o + i * U, E + LW / 2); t.stroke();
      t.beginPath(); t.moveTo(o - LW / 2, o + i * U); t.lineTo(E + LW / 2, o + i * U); t.stroke();
    }
  }
  // 星位：小金釘
  for (const [a, bb] of [[2, 2], [6, 2], [2, 6], [6, 6]]) {
    for (const [t, col, rr] of [[ctx, '#f0c860', LW * 1.7], [bx, '#ffffff', LW * 1.7], [rx, 'rgb(0,50,255)', LW * 1.7], [ex, '#a87420', LW]]) {
      t.fillStyle = col; t.beginPath(); t.arc(o + a * U, o + bb * U, rr, 0, Math.PI * 2); t.fill();
    }
  }
  // 四個角：雙層金框＋發光（佔角很重要）
  for (const [a, bb] of [[0, 0], [7, 0], [0, 7], [7, 7]]) {
    const x = o + a * U, y = o + bb * U, red = a === 0;
    for (const [t, col, w, inset] of [[ctx, '#e8b84e', LW * 0.6, U * 0.07], [ctx, '#e8b84e', LW * 0.3, U * 0.12], [bx, '#e0e0e0', LW * 0.7, U * 0.07], [rx, 'rgb(0,60,255)', LW * 0.6, U * 0.07]]) {
      t.strokeStyle = col; t.lineWidth = w; t.strokeRect(x + inset, y + inset, U - inset * 2, U - inset * 2);
    }
    ex.save(); ex.shadowColor = red ? '#ff7a20' : '#30c0ff'; ex.shadowBlur = 18; ex.strokeStyle = red ? '#ffb050' : '#80e0ff';
    ex.lineWidth = LW * 0.35; ex.strokeRect(x + U * 0.07, y + U * 0.07, U - U * 0.14, U - U * 0.14); ex.restore();
  }

  // ---- 外框四角：左邊 Ω、右邊 α ----
  const cornersXY = [[o / 2, o / 2, 'red'], [o / 2, S - o / 2, 'red'], [S - o / 2, o / 2, 'blue'], [S - o / 2, S - o / 2, 'blue']];
  for (const [x, y, side] of cornersXY) {
    const draw = side === 'red' ? drawOmega : drawAlpha;
    for (const [t, col, blur] of [[ctx, '#e6b450', 0], [bx, '#ffffff', 0], [rx, 'rgb(0,50,255)', 0], [ex, side === 'red' ? '#8a3a08' : '#0c5a88', 14]]) {
      t.save(); t.strokeStyle = col; if (blur) { t.shadowColor = side === 'red' ? '#ff5a00' : '#00a8ff'; t.shadowBlur = blur; } draw(t, x, y, o * 0.62); t.restore();
    }
  }

  // ---- 座標：刻字＋金色 ----
  const font = `700 ${Math.round(U * 0.34)}px "Segoe UI", "Microsoft JhengHei", sans-serif`;
  for (const t of [ctx, bx]) { t.font = font; t.textAlign = 'center'; t.textBaseline = 'middle'; }
  const label = (txt, x, y) => {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(txt, x + 2, y + 3);
    ctx.fillStyle = '#ecd29a'; ctx.fillText(txt, x, y);
    bx.fillStyle = '#ffffff'; bx.fillText(txt, x, y);
  };
  for (let i = 0; i < 8; i++) {
    label('ABCDEFGH'[i], o + (i + 0.5) * U, o * 0.6); label('ABCDEFGH'[i], o + (i + 0.5) * U, S - o * 0.6);
    label(String(i + 1), o * 0.5, o + (i + 0.5) * U); label(String(i + 1), S - o * 0.5, o + (i + 0.5) * U);
  }
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };
  return { map: tex(c, true), emissive: tex(e, true), bump: tex(b, false), orm: tex(r, false) };
}

/** 外框金邊：有斜角的方框（比盤面高一點點，像鑲在石台上） */
function frameGeometry(outer, inner, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(-outer, -outer); sh.lineTo(outer, -outer); sh.lineTo(outer, outer); sh.lineTo(-outer, outer); sh.lineTo(-outer, -outer);
  const hole = new THREE.Path();
  hole.moveTo(-inner, -inner); hole.lineTo(-inner, inner); hole.lineTo(inner, inner); hole.lineTo(inner, -inner); hole.lineTo(-inner, -inner);
  sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** 紅色寶珠／藍色寶珠：嵌在外框中間，裡面有發光的 Ω／α */
function orb(side) {
  const red = side === 'red';
  const grp = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.2, 40, 24), new THREE.MeshPhysicalMaterial({
    color: red ? 0x8a0a06 : 0x0636a0, emissive: red ? 0xff3010 : 0x1080ff, emissiveIntensity: 0.55,
    roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.4,
  }));
  grp.add(glass);
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); x.strokeStyle = red ? '#ffe0a0' : '#d0f6ff'; x.shadowColor = x.strokeStyle; x.shadowBlur = 10;
  (red ? drawOmega : drawAlpha)(x, S / 2, S / 2, S * 0.7);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const sym = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, blending: THREE.AdditiveBlending }));
  sym.scale.setScalar(0.26); sym.renderOrder = 2;
  grp.add(sym);
  const mount = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 12, 40), new THREE.MeshStandardMaterial({ color: 0xd8a848, metalness: 1, roughness: 0.25 }));
  mount.rotation.x = Math.PI / 2; mount.position.y = -0.06;
  grp.add(mount);
  const light = new THREE.PointLight(red ? 0xff4a10 : 0x2a90ff, 2.2, 2.5, 2);
  grp.add(light);
  return grp;
}

export function createBoard(scene) {
  const group = new THREE.Group();
  const { map, emissive, bump, orm } = boardTextures();
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 0.55, metalness: 0.5 });
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.4, 9.6),
    [sideMat, sideMat,
      new THREE.MeshPhysicalMaterial({
        map, emissive: 0xffffff, emissiveMap: emissive, emissiveIntensity: 1,
        bumpMap: bump, bumpScale: 1.6, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1,
        clearcoat: 0.75, clearcoatRoughness: 0.1, envMapIntensity: 0.9,
      }),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0a }), sideMat, sideMat],
  );
  top.position.y = TOP - 0.2;
  top.receiveShadow = true;
  group.add(top);
  // 金框（有斜角，比盤面高一點）
  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xd3a24c, metalness: 1, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.15 });
  const frame = new THREE.Mesh(frameGeometry(5.12, 4.8, 0.36), goldMat);
  frame.position.y = TOP - 0.32;
  frame.castShadow = true; frame.receiveShadow = true;
  group.add(frame);
  // 紅色寶珠在固拉多那邊、藍色寶珠在蓋歐卡那邊
  const orbs = { red: orb('red'), blue: orb('blue') };
  orbs.red.position.set(-4.96, TOP + 0.2, 0);
  orbs.blue.position.set(4.96, TOP + 0.2, 0);
  group.add(orbs.red, orbs.blue);
  // 石台（寫實版）：左半是粗糙玄武岩、右半是拋光的深海水晶。
  // 不再用 6 邊形平面著色；改成圓滑的高面數柱體，外側用多層雜訊推出岩面起伏（水晶那半推得少、切面感保留一點）。
  const half = (left) => {
    const geo = new THREE.CylinderGeometry(6.2, 7.6, 2.6, 72, 10, false, left ? Math.PI : 0, Math.PI);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), r = Math.hypot(x, z);
      if (r < 1e-3) continue;
      const a = Math.atan2(z, x);
      const n = left
        ? Math.sin(a * 11 + y * 1.7) * 0.16 + Math.sin(a * 29 - y * 3.1) * 0.07 + Math.sin(a * 63 + y * 7) * 0.03
        : Math.round(Math.sin(a * 7) * 3) / 3 * 0.12 + Math.sin(a * 19 + y * 2) * 0.03; // 水晶：階梯狀的大切面
      const top = y > 1.29; // 頂面邊緣不動，才和棋盤底座貼齊
      const m = top ? 1 : 1 + n / r;
      p.setX(k, x * m); p.setZ(k, z * m);
    }
    geo.computeVertexNormals();
    const mat = left
      ? new THREE.MeshStandardMaterial({ color: 0x2a1c17, roughness: 0.93, metalness: 0.02, emissive: 0x3a0800, emissiveIntensity: 0.18 })
      : new THREE.MeshPhysicalMaterial({ color: 0x0b2744, roughness: 0.12, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x002040, emissiveIntensity: 0.22, envMapIntensity: 1.3 });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = TOP - 1.85;
    m.receiveShadow = true; m.castShadow = true;
    return m;
  };
  group.add(half(true));
  group.add(half(false));
  scene.add(group);

  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  return {
    group, orbs,
    update(t) {
      orbs.red.children[0].material.emissiveIntensity = 0.5 + Math.sin(t * 2.0) * 0.18;
      orbs.blue.children[0].material.emissiveIntensity = 0.5 + Math.sin(t * 1.6 + 2) * 0.18;
    },
    cellCenter(idx, y = TOP) { return new THREE.Vector3((idx & 7) - 3.5, y, (idx >> 3) - 3.5); },
    /** ndc：-1..1 的螢幕座標，回傳格子編號或 -1 */
    cellFromPointer(ndcX, ndcY, camera) {
      ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
      if (!ray.ray.intersectPlane(plane, hit)) return -1;
      const col = Math.floor(hit.x + 4), row = Math.floor(hit.z + 4);
      return col >= 0 && col < 8 && row >= 0 && row < 8 ? row * 8 + col : -1;
    },
  };
}
