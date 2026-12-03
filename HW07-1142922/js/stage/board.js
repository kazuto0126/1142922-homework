// 8×8 棋盤：黑曜石盤面、金色格線（會發光）、外框座標；底下是一座跨在大地與海洋之間的石台。
import * as THREE from 'three';

export const CELL = 1;
export const TOP = 0; // 盤面高度

function boardTextures() {
  const S = 1024, U = S / 9.6; // 9.6 單位寬（8 格＋兩邊 0.8 的外框）
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const c = mk(), ctx = c.getContext('2d'), e = mk(), ex = e.getContext('2d');
  // 外框：左紅右藍漸層
  const g = ctx.createLinearGradient(0, 0, S, 0);
  g.addColorStop(0, '#3a0c06'); g.addColorStop(0.5, '#120d14'); g.addColorStop(1, '#04163a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
  // 格子
  const o = 0.8 * U;
  for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
    const x = o + col * U, y = o + r * U;
    const cg = ctx.createRadialGradient(x + U / 2, y + U / 2, 4, x + U / 2, y + U / 2, U * 0.75);
    const warm = col < 4;
    cg.addColorStop(0, warm ? '#1d1414' : '#0f1724');
    cg.addColorStop(1, warm ? '#0b0707' : '#060a12');
    ctx.fillStyle = cg; ctx.fillRect(x, y, U, U);
  }
  // 格線（顏色圖和發光圖都畫）
  for (const [k, t] of [[0, ctx], [1, ex]]) {
    t.strokeStyle = k ? '#c9973a' : '#d8a54a';
    t.lineWidth = k ? 3 : 2.5;
    for (let i = 0; i <= 8; i++) {
      t.beginPath(); t.moveTo(o + i * U, o); t.lineTo(o + i * U, o + 8 * U); t.stroke();
      t.beginPath(); t.moveTo(o, o + i * U); t.lineTo(o + 8 * U, o + i * U); t.stroke();
    }
    // 四個星位
    t.fillStyle = t.strokeStyle;
    for (const [a, b] of [[2, 2], [6, 2], [2, 6], [6, 6]]) { t.beginPath(); t.arc(o + a * U, o + b * U, 6, 0, Math.PI * 2); t.fill(); }
    // 四個角加上一圈亮框（佔角很重要）
    t.lineWidth = k ? 4 : 3;
    t.strokeStyle = k ? '#ffcf6a' : '#f0c060';
    for (const [a, b] of [[0, 0], [7, 0], [0, 7], [7, 7]]) t.strokeRect(o + a * U + 6, o + b * U + 6, U - 12, U - 12);
  }
  // 座標
  ctx.fillStyle = '#e8d3a0'; ctx.font = `bold ${Math.round(U * 0.36)}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    ctx.fillText('ABCDEFGH'[i], o + (i + 0.5) * U, o * 0.5);
    ctx.fillText('ABCDEFGH'[i], o + (i + 0.5) * U, S - o * 0.5);
    ctx.fillText(String(i + 1), o * 0.5, o + (i + 0.5) * U);
    ctx.fillText(String(i + 1), S - o * 0.5, o + (i + 0.5) * U);
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const emissive = new THREE.CanvasTexture(e); emissive.colorSpace = THREE.SRGBColorSpace;
  return { map, emissive };
}

export function createBoard(scene) {
  const group = new THREE.Group();
  const { map, emissive } = boardTextures();
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.4, 9.6),
    [
      new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 0.4, metalness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 0.4, metalness: 0.6 }),
      new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: emissive, emissiveIntensity: 0.55, roughness: 0.28, metalness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0a }),
      new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 0.4, metalness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 0.4, metalness: 0.6 }),
    ],
  );
  top.position.y = TOP - 0.2;
  top.receiveShadow = true;
  group.add(top);
  // 金邊
  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(9.9, 0.18, 9.9),
    new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.25, metalness: 1 }),
  );
  rim.position.y = TOP - 0.42;
  group.add(rim);
  // 石台：左半岩石、右半水晶
  const half = (color, x, rough, metal) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 7.6, 2.6, 6, 1, false, x < 0 ? Math.PI : 0, Math.PI),
      new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
    m.position.y = TOP - 1.85;
    m.receiveShadow = true;
    return m;
  };
  group.add(half(0x2a1510, -1, 0.9, 0.1));
  group.add(half(0x0c2340, 1, 0.2, 0.5));
  scene.add(group);

  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  return {
    group,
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
