// 提子演出：白＝巨大螺旋丸（ultimates.js）、黑＝萬花筒寫輪眼瞬間抹殺；規模隨提子數（一階 1 子、二階 2～3 子、三階 4 子以上）放大。
// 三階加石像雙眼亮起、碎岩飛散。被提的子最後化成玉色能量，飛進提子那一方的火炬（essence.js）。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';

import { captureTier } from '../core/staging.js';
import { loadModel } from '../stage/models.js';
import { createUltimates } from './ultimates.js';
export { captureTier };

export function createCaptureFx({ stage, board, stones, particles, placeFx, valley, essence }) {
  const group = new THREE.Group(); stage.addTop(group);
  const ult = createUltimates({ stage, board, stones, particles, placeFx });

  // ---- 三階碎岩（美術交付 debris_rocks.glb：rock_0～rock_5；沒有就不出現） ----
  let rockProtos = null;
  const rocksReady = loadModel('debris_rocks').then((g) => {
    if (!g) return;
    rockProtos = [];
    g.scene.traverse((o) => { if (o.isMesh && /^rock_/.test(o.name)) rockProtos.push(o); });
  });
  const flying = new Set();
  stage.onFrame((dt) => {
    if (flying.size) stage.markShadows?.();   // 飛石有投影
    for (const r of flying) {
      r.t += dt;
      r.v.y -= 9.8 * dt;
      r.m.position.addScaledVector(r.v, dt);
      r.m.rotation.x += r.spin.x * dt; r.m.rotation.y += r.spin.y * dt; r.m.rotation.z += r.spin.z * dt;
      const floor = BOARD_Y + r.radius;
      if (r.m.position.y < floor && Math.abs(r.m.position.x) < board.half * 1.6 && Math.abs(r.m.position.z) < board.half * 1.6) {
        r.m.position.y = floor;
        if (r.v.y < -1) { r.v.y *= -0.35; r.v.x *= 0.6; r.v.z *= 0.6; r.spin.multiplyScalar(0.6); }
        else { r.v.set(r.v.x * 0.9, 0, r.v.z * 0.9); r.spin.multiplyScalar(0.9); }
      }
      // 1.8 秒後縮小沉入光中
      const k = Math.max(0, (r.t - 1.8) / 0.5);
      r.m.scale.setScalar(r.s * (1 - k));
      if (k >= 1 || r.m.position.y < -20) { group.remove(r.m); flying.delete(r); }
    }
  });
  function debris(c) {
    if (!rockProtos?.length) return;
    for (let i = 0; i < 9; i++) {
      const proto = rockProtos[i % rockProtos.length];
      const m = new THREE.Mesh(proto.geometry, proto.material);
      m.castShadow = true; m.receiveShadow = true;
      if (!proto.geometry.boundingSphere) proto.geometry.computeBoundingSphere();
      const s = (board.cell * (0.28 + Math.random() * 0.22)) / proto.geometry.boundingSphere.radius;
      m.scale.setScalar(s);
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5, sp = 2.2 + Math.random() * 2.4;
      m.position.copy(c).setY(BOARD_Y + 0.3).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(board.cell * 0.4));
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      group.add(m);
      flying.add({ m, s, t: 0, radius: proto.geometry.boundingSphere.radius * s * 0.7,
        v: new THREE.Vector3(Math.cos(a) * sp, 3.5 + Math.random() * 3, Math.sin(a) * sp),
        spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12) });
    }
  }

  function centroid(points) {
    const c = new THREE.Vector3();
    for (const p of points) c.add(p);
    return c.multiplyScalar(1 / points.length);
  }

  function shatter(points, side) {
    for (const p of points) {
      const at = p.clone().setY(BOARD_Y + 0.25);
      if (side === BLACK) {
        particles.burst({ at, count: 40, speed: 3.2, up: 0.8, color: 0xffffff, color2: 0x6fc8ff, size: 0.08, life: 0.7, drag: 0.1, gravity: 4 });
        particles.burst({ at, count: 14, speed: 6, up: 0.3, color: 0x8f7cff, size: 0.05, life: 0.3, drag: 0.02, gravity: 0 });
      } else {
        particles.burst({ at, count: 40, speed: 2.2, up: 0.9, color: 0x1b1f4a, color2: 0x4fc3ff, size: 0.09, life: 0.8, drag: 0.25, gravity: -0.5, swirl: { w: 10, inward: -0.3 } });
        particles.burst({ at, count: 18, speed: 1.5, up: 0.5, color: 0xfff3c4, size: 0.06, life: 0.5, drag: 0.2, gravity: 0 });
      }
    }
  }

  /**
   * points：被提子的世界座標；indices：被提子的交叉點（棋子還留在盤上，由大招負責消滅）；side：提子的一方。
   * 白提子＝巨大螺旋丸；黑提子＝萬花筒寫輪眼瞬間抹殺。三階加石像亮眼、碎岩（不放人形幻影，只留招式本身）。
   * onAbsorb：能量全部灌進火炬時呼叫。
   */
  async function play(points, side, indices = [], { onAbsorb } = {}) {
    const tier = captureTier(points.length);
    if (!tier) return 0;
    const c = centroid(points);
    if (tier === 3) {
      valley.glowEyes(side === BLACK ? 'left' : 'right', 1);
      if (side === BLACK) for (let k = 0; k < 3; k++) setTimeout(() => stage.lightning(0.8), 300 + k * 260);
    }
    const release = (from, opt) => { essence.release(from, side, opt).then(() => onAbsorb?.(tier)); };
    if (side === BLACK) await ult.mangekyo(points, indices, tier, release);
    else await ult.giantRasengan(points, indices, tier, release);
    if (tier === 3) { debris(c); shatter(points, side); }
    return tier;
  }
  /** 換場時：收掉還在飛的碎岩 */
  function clear() { for (const r of flying) group.remove(r.m); flying.clear(); }
  /** 暖機用（fx/warmup.js）：飛石的模型載到後，每種各拿一顆當樣品（沒交付模型就是 null） */
  async function warmTarget() {
    await rocksReady;
    if (!rockProtos?.length) return null;
    const g = new THREE.Group();
    for (const p of rockProtos) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = true; g.add(m); }
    return g;
  }
  return { play, clear, warmTarget, /** 開發用 */ get debrisCount() { return flying.size; }, get debrisReady() { return !!rockProtos?.length; } };
}
