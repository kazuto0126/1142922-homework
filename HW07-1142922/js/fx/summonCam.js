// 寶可夢登場運鏡：登場同時鏡頭滑過去框住牠，演完再滑回玩家原本的視角（期間暫停玩家操作鏡頭）。
import * as THREE from 'three';
import { tween, ease } from '../stage/tween.js';
import { legendShot, allyShot } from './summonCamPlan.js';

export function createSummonCam(stage) {
  const cam = stage.camera, controls = stage.controls;
  let busy = false;

  async function frame(shot, run, { inMs = 550, outMs = 650, blend = 1 } = {}) {
    if (busy) return run(); // 已經在運鏡中（例如巢狀呼叫）就直接演
    busy = true;
    const saved = { pos: cam.position.clone(), target: controls.target.clone(), enabled: controls.enabled };
    controls.enabled = false; stage.freeCamera(true);
    const pos = saved.pos.clone().lerp(new THREE.Vector3(...shot.pos), blend);
    const target = saved.target.clone().lerp(new THREE.Vector3(...shot.target), blend);
    const move = (fromP, fromT, toP, toT, ms) => tween(ms, k => {
      cam.position.lerpVectors(fromP, toP, k); controls.target.lerpVectors(fromT, toT, k); cam.lookAt(controls.target);
    }, { ease: ease.inOutCubic });
    try {
      await Promise.all([move(saved.pos, saved.target, pos, target, inMs), run()]);
      await move(cam.position.clone(), controls.target.clone(), saved.pos, saved.target, outMs);
    } finally {
      cam.position.copy(saved.pos); controls.target.copy(saved.target); cam.lookAt(controls.target);
      stage.freeCamera(false); controls.enabled = saved.enabled;
      busy = false;
    }
  }

  return {
    legend: (side, legPos, run, short) => frame(legendShot(side, legPos), run, short ? { inMs: 320, outMs: 450, blend: 0.65 } : {}),
    ally: (corner, run) => frame(allyShot(corner), run, { inMs: 420, outMs: 550 }),
  };
}
