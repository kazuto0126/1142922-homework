// 結算動畫（3D 部分）：領域對決之後，把這一局的每一手依順序重播成一連串爆炸 → 所有能量被吸進棋盤中心的黑洞
// → 超大爆炸（白核、三道衝擊波掃到天邊、衝天光柱、放射狀光芒、碎石煙塵）。
// 參考動畫爆炸的分層：聚氣（預備）→ 白閃 → 衝擊波 → 火花碎片 → 煙；節奏越來越快、音高越來越高。
import * as THREE from 'three';
import { emit, ring, flash, orb, converge, beam, spawn, later, glowMat, palette, rand, easeIn, easeOut } from './common.js';
import { sparks, debris, smoke, shockwave, energyMaterial } from './realism.js';

const CENTER = new THREE.Vector3(0, 0.6, 0);

/** 每一手之間的間隔（毫秒）：一開始慢、越來越快。 */
export function chainGaps(n) {
  const gaps = [];
  for (let i = 0; i < n; i++) gaps.push(Math.max(110, Math.round(330 * Math.pow(0.8, i))));
  return gaps;
}

/** 時間表（毫秒）：連環爆、吸進黑洞、大爆炸、全部結束。 */
export function settlementTiming(nMoves) {
  const gaps = chainGaps(nMoves);
  const chainMs = 250 + gaps.reduce((a, b) => a + b, 0);
  const suckMs = 1300;
  const detonateAt = chainMs + 200 + suckMs;
  return { gaps, chainMs, suckMs, detonateAt, total: detonateAt + 2200 };
}

/** 單一格的爆炸：聚氣 → 白閃 + 光球 → 衝擊環 + 火花 + 光柱。 */
function cellBurst(stage, pos, color, i, audio) {
  const p = pos.clone().setY(0.7);
  converge(stage, p, { radius: 1.8, count: 50, color: '#ffffff', color2: color, life: 0.16, size: 0.22 });
  later(stage, 150, () => {
    orb(stage, p, { color: '#ffffff', grow: [0.2, 0.9], life: 0.2, opacity: [0.9, 0] });
    orb(stage, p, { color, grow: [0.5, 2.2], life: 0.4, opacity: [0.55, 0] });
    ring(stage, pos, { color, radius: 3.2, life: 0.5, width: 0.14, y: 0.15 });
    ring(stage, pos, { color: '#ffffff', radius: 2.2, life: 0.35, width: 0.06, y: 0.2 });
    sparks(stage, p, { count: 45, color, speed: 10 });
    emit(stage, { pos: p, count: 60, color: '#ffffff', color2: color, speed: 7, drag: 2, life: 0.5, size: 0.3 });
    beam(stage, pos.clone().setY(0.2), pos.clone().setY(14), { color, width: 0.14, life: 0.35, core: false });
    flash(stage, p, { color, intensity: 18, distance: 8, life: 0.3 });
    stage.impact(-1, 0.3);
    // 音高一手比一手高，像倒數一樣把情緒往上推
    audio.sfx('impact', { pitch: 1.2 + i * 0.12, gain: 0.7 });
    audio.sfx('explode', { pitch: 1.6 + i * 0.1, gain: 0.35 });
  });
}

/** 放射狀的光芒（動畫爆炸常見的尖刺）：一圈細長發光條從中心往外暴衝再淡掉。 */
function starRays(stage, center, color, { count = 14, length = 22 } = {}) {
  const g = new THREE.Group();
  g.position.copy(center);
  const mats = [];
  for (let i = 0; i < count; i++) {
    const mat = glowMat(i % 2 ? '#ffffff' : color, 0.9);
    mats.push(mat);
    const geo = new THREE.BoxGeometry(1, 0.06, 0.06);
    geo.translate(0.5, 0, 0); // 從中心往外長
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = (i / count) * Math.PI * 2 + rand(-0.1, 0.1);
    m.rotation.z = rand(-0.25, 0.35);
    m.userData.len = length * rand(0.6, 1.1);
    g.add(m);
  }
  spawn(stage, g, {
    life: 0.9,
    update(k) {
      const grow = easeOut(Math.min(1, k / 0.25));
      for (const m of g.children) {
        m.scale.set(Math.max(0.01, m.userData.len * grow), 1 + 6 * (1 - k), 1 + 6 * (1 - k));
      }
      for (const mat of mats) mat.opacity = 0.9 * (1 - Math.max(0, (k - 0.3) / 0.7));
    },
  });
}

/** 黑洞：黑色核心 + 會發光的邊緣，越縮越緊、四周能量被吸進去。 */
function blackHole(stage, color, ms) {
  const g = new THREE.Group();
  g.position.copy(CENTER).setY(1.4);
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshBasicMaterial({ color: '#000000' }));
  const rimMat = energyMaterial(stage, { c1: '#ffffff', c2: color, scroll: 6, scale: [6, 4], fresnel: 2.4, threshold: 0.2, opacity: 1, twist: 1.2 });
  const rim = new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 20), rimMat);
  // 吸積盤：扁平、旋轉的光環
  const diskMat = energyMaterial(stage, { c1: '#ffffff', c2: color, scroll: 10, scale: [12, 2], fresnel: 0.2, threshold: 0.25, opacity: 0.9, twist: 2 });
  const disk = new THREE.Mesh(new THREE.RingGeometry(1.4, 3.6, 64, 1), diskMat);
  disk.rotation.x = -Math.PI / 2 + 0.25;
  g.add(core, rim, disk);
  spawn(stage, g, {
    life: ms / 1000,
    update(k) {
      const s = 0.4 + (1 - Math.pow(1 - k, 2)) * 1.9; // 很快長大、看得清楚是一個黑洞
      g.scale.setScalar(s);
      disk.rotation.z += 0.12 + k * 0.3;
      rimMat.uniforms.uOpacity.value = Math.min(1, k * 3);
      diskMat.uniforms.uOpacity.value = 0.9 * Math.min(1, k * 2);
    },
  });
}

/**
 * 播放結算爆炸。moves：[{ cell, faction }]（下棋順序）；outcome：'win' | 'draw' | 'lose'；winner：勝方陣營或 null。
 * 回傳 { detonateAt, total }（毫秒）：detonateAt 是大爆炸那一瞬間（結算面板在那時候閃出來）。
 */
export function settlementBlast(stage, moves, { winner = null, audio }) {
  const { gaps, chainMs, suckMs, detonateAt, total } = settlementTiming(moves.length);
  const mainColor = winner ? palette(winner).primary : '#c9a2ff';

  // 運鏡：升到棋盤上方，慢慢轉著看整個棋盤連環爆，吸進黑洞時壓低靠近，爆炸時往後往上拉開
  stage.cameraPath([
    { at: 0.22, pos: new THREE.Vector3(7, 13, 11), target: new THREE.Vector3(0, 0, 0) },
    { at: 0.62, pos: new THREE.Vector3(-4, 15, 12), target: new THREE.Vector3(0, 0.8, 0) },
    { at: 0.8, pos: new THREE.Vector3(0, 11, 13), target: new THREE.Vector3(0, 1.4, 0) },
    { at: 1, pos: new THREE.Vector3(0, 20, 17), target: new THREE.Vector3(0, 1, 0) },
  ], total);

  // ① 一手一手重播成爆炸
  let t = 250;
  moves.forEach((m, i) => {
    const color = palette(m.faction).primary;
    const pos = stage.cellCenter(m.cell).clone();
    later(stage, t, () => cellBurst(stage, pos, color, i, audio));
    t += gaps[i];
  });

  // ② 所有能量被吸進中心的黑洞（三波往內收的粒子，震動越來越強）
  later(stage, chainMs + 200, () => {
    blackHole(stage, mainColor, suckMs + 80);
    audio.sfx('charge', { pitch: 0.45, gain: 1 });
    audio.sfx('wind', { pitch: 0.5, gain: 0.8 });
    for (let w = 0; w < 4; w++) {
      later(stage, w * 280, () => {
        converge(stage, CENTER.clone().setY(1.4), { radius: 10 - w * 1.5, count: 220, color: '#ffffff', color2: mainColor, life: 0.5, size: 0.3 });
        stage.shake(0.08 + w * 0.06, 320);
      });
    }
    // 棋盤上的光被抽走：一圈圈往中心縮的光環
    for (let w = 0; w < 5; w++) ring(stage, CENTER, { color: mainColor, radius: 9 - w * 1.6, life: 0.4, width: 0.12, y: 0.12, delay: w * 0.22 });
  });

  // ③ 大爆炸
  later(stage, detonateAt, () => {
    const c = CENTER.clone().setY(1.4);
    orb(stage, c, { color: '#ffffff', grow: [0.5, 10], life: 0.6, opacity: [1, 0], segments: 40 });
    orb(stage, c, { color: mainColor, grow: [1, 16], life: 1.1, opacity: [0.75, 0], segments: 40 });
    for (let i = 0; i < 3; i++) {
      later(stage, i * 140, () => shockwave(stage, CENTER, { radius: 10 + i * 7, c1: '#ffffff', c2: mainColor, life: 0.9 + i * 0.2, height: 1.2 - i * 0.3 }));
      ring(stage, CENTER, { color: i % 2 ? '#ffffff' : mainColor, radius: 14 + i * 8, life: 1 + i * 0.25, width: 0.25, y: 0.1, delay: i * 0.12 });
    }
    beam(stage, CENTER.clone().setY(0), CENTER.clone().setY(60), { color: mainColor, width: 2.2, life: 1.1 });
    starRays(stage, c, mainColor);
    sparks(stage, c, { count: 260, color: '#ffffff', speed: 22 });
    emit(stage, { pos: c, count: 400, color: '#ffffff', color2: mainColor, speed: 16, speedVar: 0.7, drag: 1.2, life: 1.2, size: 0.45 });
    debris(stage, CENTER, { count: 80, color: '#3a3346', power: 2.6 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      smoke(stage, new THREE.Vector3(Math.cos(a) * 4, 0.4, Math.sin(a) * 4), { count: 6, color: '#2a2433', size: 3, life: 2.2, speed: 3.5, alpha: 0.5, radius: 1 });
    }
    flash(stage, c, { color: '#ffffff', intensity: 160, distance: 40, life: 0.6 });
    stage.impact(-1, 2.4);
    stage.shake(0.7, 1000);
    if (winner) stage.setSkyMood({ winner });
    audio.sfx('explode', { pitch: 0.45, gain: 1 });
    audio.sfx('thunder', { pitch: 0.5, gain: 1 });
    audio.sfx('impact', { pitch: 0.4, gain: 1 });
  });

  return { detonateAt, total };
}
