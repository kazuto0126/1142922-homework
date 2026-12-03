// 提示：可以下的位置（呼吸光圈）、滑鼠移上去時的預覽棋子、會被翻的棋子（浮起＋紅光＋連線）、「+N」數字。
import * as THREE from 'three';
import { R, H } from './discs.js';

const PALETTE = { // 提示顏色跟著玩家的陣營
  red: { ring: 0xff7030, dot: 0xff4010, ghost: 0xff6a30, mark: 0xff3a10, beam: 0xff8a30, glow: '#ff6a10', edge: '#3a0800', fill: '#ffe2a0' },
  blue: { ring: 0x40c8ff, dot: 0x1a8cff, ghost: 0x5ac8ff, mark: 0x2aa8ff, beam: 0x7ad8ff, glow: '#2ab0ff', edge: '#021a3a', fill: '#d8f6ff' },
};
let pal = PALETTE.red;

/** 「+N」標籤：深色圓角底牌＋陣營色亮邊＋大字，在任何背景上都看得清楚 */
function labelTexture(text) {
  const W = 512, Hh = 256, c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const ctx = c.getContext('2d');
  const x = 36, y = 40, w = W - 72, h = Hh - 80, r = h / 2;
  const pill = () => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  ctx.shadowColor = pal.glow; ctx.shadowBlur = 30;
  pill(); ctx.fillStyle = 'rgba(8, 6, 14, 0.82)'; ctx.fill();
  ctx.shadowBlur = 18; ctx.lineWidth = 10; ctx.strokeStyle = pal.glow; pill(); ctx.stroke();
  ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; pill(); ctx.stroke();
  ctx.font = '900 150px "Segoe UI", "Microsoft JhengHei", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = pal.glow; ctx.shadowBlur = 24;
  ctx.lineWidth = 14; ctx.strokeStyle = pal.edge; ctx.strokeText(text, W / 2, Hh / 2 + 8);
  ctx.fillStyle = '#ffffff'; ctx.fillText(text, W / 2, Hh / 2 + 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// 標籤在螢幕上的大小固定（不隨鏡頭遠近縮小）：高度約佔畫面的 8%
const LABEL_H = 0.08;

export function createHints(scene, board, discs) {
  const group = new THREE.Group();
  scene.add(group);

  // 可下位置的光圈
  const ringGeo = new THREE.RingGeometry(0.2, 0.34, 40); ringGeo.rotateX(-Math.PI / 2);
  const dotGeo = new THREE.CircleGeometry(0.2, 32); dotGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff7030, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xff4010, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const legal = [];
  for (let i = 0; i < 64; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(ringGeo, ringMat), new THREE.Mesh(dotGeo, dotMat));
    g.position.copy(board.cellCenter(i, 0.012));
    g.visible = false;
    group.add(g);
    legal.push(g);
  }

  // 預覽棋子（半透明紅面）
  const ghost = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, H, 48),
    new THREE.MeshBasicMaterial({ color: 0xff6a30, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }),
  );
  ghost.visible = false;
  group.add(ghost);

  // 會被翻的棋子底下的紅色標記
  const markGeo = new THREE.RingGeometry(0.4, 0.5, 40); markGeo.rotateX(-Math.PI / 2);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xff3a10, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const marks = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(markGeo, markMat); m.visible = false; group.add(m); return m; });

  // 連線：從落點到每個方向最遠的被翻棋子
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xff8a30, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const beams = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.03, 0.07), beamMat);
    m.visible = false; group.add(m); return m;
  });

  const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
  label.scale.set(LABEL_H * 2, LABEL_H, 1);
  let labelBorn = -1; // 出現的瞬間彈一下
  label.visible = false;
  label.renderOrder = 10;
  group.add(label);
  const labelCache = new Map();

  let legalSet = [], hoverIdx = -1;

  return {
    /** 'red'／'blue'：換成玩家陣營的提示顏色 */
    setSide(side) {
      pal = PALETTE[side];
      ringMat.color.set(pal.ring); dotMat.color.set(pal.dot); ghost.material.color.set(pal.ghost);
      markMat.color.set(pal.mark); beamMat.color.set(pal.beam);
      labelCache.forEach(t => t.dispose()); labelCache.clear();
    },
    showLegal(idxs) {
      legalSet = idxs;
      for (let i = 0; i < 64; i++) legal[i].visible = idxs.includes(i);
    },
    hover(idx, flips) {
      if (idx === hoverIdx) return;
      hoverIdx = idx;
      const on = idx >= 0 && flips && flips.length > 0;
      ghost.visible = on; label.visible = on;
      marks.forEach(m => { m.visible = false; });
      beams.forEach(b => { b.visible = false; });
      discs.lift(on ? flips : []);
      if (!on) return;
      ghost.position.copy(board.cellCenter(idx, H / 2 + 0.25));
      flips.forEach((f, k) => { if (k < marks.length) { marks[k].visible = true; marks[k].position.copy(board.cellCenter(f, 0.015)); } });
      // 依方向分組，取最遠的一顆
      const far = new Map();
      const r0 = idx >> 3, c0 = idx & 7;
      for (const f of flips) {
        const dr = Math.sign((f >> 3) - r0), dc = Math.sign((f & 7) - c0), key = dr * 3 + dc;
        const d = Math.max(Math.abs((f >> 3) - r0), Math.abs((f & 7) - c0));
        if (!far.has(key) || far.get(key).d < d) far.set(key, { f, d });
      }
      let k = 0;
      for (const { f } of far.values()) {
        const a = board.cellCenter(idx, 0.4), b = board.cellCenter(f, 0.4);
        const beam = beams[k++];
        beam.visible = true;
        beam.position.copy(a).add(b).multiplyScalar(0.5);
        beam.scale.x = a.distanceTo(b);
        beam.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
      }
      const text = `+${flips.length}`;
      if (!labelCache.has(text)) labelCache.set(text, labelTexture(text));
      label.material.map = labelCache.get(text); label.material.needsUpdate = true;
      label.position.copy(board.cellCenter(idx, 1.6));
      labelBorn = -1;
    },
    clear() { this.showLegal([]); this.hover(-1, null); },
    update(dt, t) {
      const s = 1 + Math.sin(t * 3.2) * 0.12;
      ringMat.opacity = 0.55 + Math.sin(t * 3.2) * 0.3;
      for (const i of legalSet) legal[i].scale.setScalar(s);
      if (ghost.visible) { ghost.position.y = H / 2 + 0.25 + Math.sin(t * 4) * 0.05; ghost.material.opacity = 0.35 + Math.sin(t * 6) * 0.12; }
      markMat.opacity = 0.6 + Math.sin(t * 9) * 0.35;
      if (label.visible) {
        if (labelBorn < 0) labelBorn = t;
        const a = Math.min(1, (t - labelBorn) / 0.22), pop = a < 1 ? 0.6 + 0.4 * a + Math.sin(a * Math.PI) * 0.3 : 1 + Math.sin(t * 5) * 0.04;
        label.scale.set(LABEL_H * 2 * pop, LABEL_H * pop, 1);
      }
    },
  };
}
