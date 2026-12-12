// 下棋時的運鏡手感（不接管鏡頭，只算一個疊加的位移 stage.camOffset）：
//  - push：落子時鏡頭往那一點輕推一下再退回（打擊感）
//  - lean：打吃時鏡頭慢慢壓低、靠近那塊快被吃的棋，直到下一手
//  - 閒置 10 秒：鏡頭像呼吸一樣緩慢漂移
// 玩家正在拖曳視角、或其他運鏡（大招、開場、終局）接管鏡頭時，位移自動退回 0。
// 另外 swing：形勢大翻盤時的慢動作環繞，這個會短暫接管鏡頭（用 camrig）。
import * as THREE from 'three';
import { pulse, breath } from '../core/camfeel.js';
import { createCameraRig } from '../fx/camrig.js';
import { ease } from './tween.js';

const PUSH_IN = 160, PUSH_OUT = 620, IDLE_MS = 10000;

export function createCamFeel(stage) {
  const cam = stage.camera, off = stage.camOffset;
  const pushes = [];                      // { p: Vector3, amount, t0 }
  const leanAt = new THREE.Vector3();
  let leanW = 0, leanOn = false, idleW = 0, lastActive = performance.now(), dragging = false, enabled = false, gate = 1;
  const v = new THREE.Vector3(), sum = new THREE.Vector3();

  const active = () => { lastActive = performance.now(); };
  // 按住並移動超過 6px 才算拖曳視角（單純點擊落子不算，否則推鏡會被吃掉）
  let downAt = null;
  addEventListener('pointerdown', (e) => { active(); downAt = { x: e.clientX, y: e.clientY }; }, { passive: true });
  addEventListener('pointermove', (e) => { active(); if (downAt && e.buttons && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) dragging = true; }, { passive: true });
  addEventListener('keydown', active);
  const up = () => { downAt = null; dragging = false; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);

  stage.onFrame((dt, t) => {
    const now = performance.now();
    // 有別的運鏡在跑、或玩家在拖曳：全部退回 0（很快），結束後再慢慢回來
    const want = enabled && !stage.camLock && !dragging ? 1 : 0;
    gate += (want - gate) * Math.min(1, dt * (want ? 2 : 12));
    sum.set(0, 0, 0);
    for (let i = pushes.length - 1; i >= 0; i--) {
      const P = pushes[i], k = pulse(now - P.t0, PUSH_IN, PUSH_OUT);
      if (now - P.t0 > PUSH_IN + PUSH_OUT) { pushes.splice(i, 1); continue; }
      sum.addScaledVector(v.copy(P.p).sub(cam.position), P.amount * k);   // 沿著鏡頭→落點的方向推，落點在畫面上不動、只是變大
    }
    leanW += ((leanOn ? 1 : 0) - leanW) * Math.min(1, dt * (leanOn ? 0.9 : 2.5));
    if (leanW > 0.001) {
      sum.addScaledVector(v.copy(leanAt).sub(cam.position), 0.16 * leanW);
      sum.y -= 1.1 * leanW;                                                 // 再壓低一點，從比較低的角度看那塊棋
    }
    const idleWant = enabled && now - lastActive > IDLE_MS ? 1 : 0;
    idleW += (idleWant - idleW) * Math.min(1, dt * (idleWant ? 0.35 : 3));
    if (idleW > 0.001) { const b = breath(t); sum.x += b[0] * idleW; sum.y += b[1] * idleW; sum.z += b[2] * idleW; }
    off.copy(sum).multiplyScalar(gate);
  });

  return {
    /** 對局中才有手感運鏡（封面、開場、結算時關掉） */
    setEnabled(on) { enabled = on; if (!on) { pushes.length = 0; leanOn = false; } active(); },
    push(point, amount = 0.06) { if (enabled) pushes.push({ p: point.clone(), amount, t0: performance.now() }); },
    lean(point) { if (point) { leanAt.copy(point); leanOn = true; } else leanOn = false; },
    poke: active,
    /**
     * 形勢大翻盤：慢動作、繞著棋盤轉一整圈（前半圈慢動作、後半圈恢復正常速度回到原位），天空閃一下。
     * color：佔上風那一方的顏色。回傳演完的 promise。
     */
    async swing(color) {
      const rig = createCameraRig(stage);
      if (!rig) return;
      const center = rig.T.clone(), r0 = rig.P.clone().sub(center), T = center.clone();
      const at = (a) => r0.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(center);
      stage.flashSky(color, 700);
      stage.shake(0.12);
      stage.setTimeScale(0.3);
      // 鏡頭用的 tween 也會被慢動作拉長：360ms × (1/0.3) ≈ 實際 1.2 秒
      await rig.move((raw) => at(Math.PI * raw).setY(rig.home.pos.y - Math.sin(Math.PI * raw) * 2.2), T, 420, ease.inOutSine);
      stage.setTimeScale(1);
      await rig.move((raw) => at(Math.PI + Math.PI * raw).setY(rig.home.pos.y - Math.sin(Math.PI * raw) * 1.0), T, 1300, ease.inOutCubic);
      await rig.end(350);
    },
  };
}
