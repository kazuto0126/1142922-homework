// 開場運鏡（約 8 秒，可點擊略過）：
// 河面低角度仰望左側巨像 → 繞過瀑布前方 → 仰望右側巨像 → 穿過水霧光束 → 高速俯衝鎖定棋盤上空（HOME）。
import * as THREE from 'three';
import { tween } from '../stage/tween.js';
import { openingEase } from '../core/staging.js';
import { STATUE_X, STATUE_Z, STATUE_BASE_Y, RIVER_Y, FALL_Z } from '../stage/valley.js';

export const OPENING_MS = 8200;

/** 位置與注視點的關鍵影格（u 0..1） */
export function openingPath(home, homeTarget) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const pos = new THREE.CatmullRomCurve3([
    V(-3, RIVER_Y + 1.5, 10),
    V(-5, RIVER_Y + 3, -10),
    V(-2, RIVER_Y + 6, -24),
    V(3, RIVER_Y + 7, -25),
    V(5, RIVER_Y + 4, -10),
    V(3, 9, 4),
    home.clone(),
  ], false, 'catmullrom', 0.4);
  const tgt = new THREE.CatmullRomCurve3([
    V(-STATUE_X, STATUE_BASE_Y + 22, STATUE_Z),
    V(-STATUE_X, STATUE_BASE_Y + 20, STATUE_Z),
    V(0, RIVER_Y + 8, FALL_Z),
    V(STATUE_X, STATUE_BASE_Y + 22, STATUE_Z),
    V(STATUE_X * 0.5, STATUE_BASE_Y + 6, STATUE_Z),
    V(0, 0, -2),
    homeTarget.clone(),
  ], false, 'catmullrom', 0.4);
  return { pos, tgt };
}

export async function playOpening(stage, { onSkip } = {}) {
  const { pos, tgt } = openingPath(stage.home.pos, stage.home.target);
  const cam = stage.camera, ctl = stage.controls;
  stage.freeCamera(true);
  ctl.enabled = false;
  stage.camLock = true;
  let skipped = false;
  const skip = () => { skipped = true; };
  window.addEventListener('pointerdown', skip, { once: true });
  onSkip?.(skip);
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  await tween(OPENING_MS, (k, raw) => {
    if (skipped) return;
    const u = openingEase(raw);
    pos.getPoint(u, p); tgt.getPoint(u, q);
    cam.position.copy(p); ctl.target.copy(q); cam.lookAt(q);
    stage.lens.roll = Math.sin(raw * Math.PI * 2) * 0.05 * (1 - raw);   // 環繞時輕微側傾
    stage.lens.fov = 1.15 - 0.15 * raw;
  });
  window.removeEventListener('pointerdown', skip);
  stage.lens.roll = 0; stage.lens.fov = 1;
  if (skipped) await tween(450, (k) => { cam.position.lerp(stage.home.pos, k); ctl.target.lerp(stage.home.target, k); cam.lookAt(ctl.target); });
  cam.position.copy(stage.home.pos); ctl.target.copy(stage.home.target);
  stage.freeCamera(false);
  ctl.enabled = true; ctl.update();
  stage.camLock = false;
}
