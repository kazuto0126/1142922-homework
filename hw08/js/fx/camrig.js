// 共用的運鏡工具：接管鏡頭、平滑移動／跟拍、演完送回玩家原本的視角。
// 提子大招、終局對波、勝負演出都用它。
import * as THREE from 'three';
import { tween, ease } from '../stage/tween.js';

/**
 * 大招運鏡：接管鏡頭、記住原本的視角，演完平滑送回去。
 * 開場、終局對波等其他運鏡進行中（camLock）時不接管，只讓特效照常播。
 */
export function createCameraRig(stage, { force = false } = {}) {
  const cam = stage.camera, ctl = stage.controls, grade = stage.grade.uniforms;
  if (stage.camLock && !force) return null;   // 其他運鏡進行中就不接管（force：呼叫者自己已經鎖住鏡頭）
  stage.camLock = true; ctl.enabled = false; stage.freeCamera(true);
  const home = { pos: cam.position.clone(), target: ctl.target.clone() };
  const P = cam.position.clone(), T = ctl.target.clone();
  const apply = () => { cam.position.copy(P); ctl.target.copy(T); cam.lookAt(T); };
  const v = new THREE.Vector3();
  return {
    home, P, T, apply,
    /** 平滑移到 pos／看 target（任一可為函式，每幀重算，用來跟拍移動中的東西） */
    move(pos, target, ms, e = ease.inOutCubic, each) {
      const p0 = P.clone(), t0 = T.clone();
      return tween(ms, (k, raw) => {
        P.lerpVectors(p0, typeof pos === 'function' ? pos(raw) : pos, k);
        T.lerpVectors(t0, typeof target === 'function' ? target(raw) : target, k);
        each?.(k, raw);
        apply();
      }, { ease: e });
    },
    /** 世界座標在畫面上的位置（0..1），給放射模糊、集中線當中心 */
    screen(p) { v.copy(p).project(cam); return [v.x * 0.5 + 0.5, v.y * 0.5 + 0.5]; },
    /** 不送回原位、直接把鏡頭還給玩家（停在現在的構圖） */
    release() {
      stage.lens.roll = 0; grade.uZoom.value = 0; grade.uLines.value = 0; grade.uZoomC.value.set(0.5, 0.5);
      stage.freeCamera(false); ctl.enabled = true; ctl.update();
      stage.camLock = false;
    },
    async end(ms = 650) {
      await this.move(home.pos, home.target, ms, ease.inOutCubic, (k) => {
        stage.lens.fov += (1 - stage.lens.fov) * k; stage.lens.roll *= 1 - k;
        grade.uZoom.value *= 1 - k; grade.uLines.value *= 1 - k;
      });
      stage.lens.fov = 1; stage.lens.roll = 0; grade.uZoom.value = 0; grade.uLines.value = 0; grade.uZoomC.value.set(0.5, 0.5);
      stage.freeCamera(false); ctl.enabled = true; ctl.update();
      stage.camLock = false;
    },
  };
}
