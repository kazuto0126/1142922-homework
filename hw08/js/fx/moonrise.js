// 終局月出：雙方虛手後，鏡頭從棋盤抬起望向瀑布上空，暴雨收住、雲層散開，
// 月亮在兩尊守護石像之間現身，月光灑上棋盤；接著回到棋盤進入終局對波。
import * as THREE from 'three';
import { tween, ease, wait } from '../stage/tween.js';

export async function playMoonrise(stage, { onReveal } = {}) {
  stage.camLock = true;
  const moonDir = stage.moonDir;
  const pos = new THREE.Vector3(0, 3.6, 10.5);
  // 先看瀑布（月亮下方），再慢慢抬頭到月亮
  const low = pos.clone().add(new THREE.Vector3(moonDir.x, 0.02, moonDir.z).normalize().multiplyScalar(30));
  const high = pos.clone().add(moonDir.clone().multiplyScalar(30)).add(new THREE.Vector3(0, -2.2, 0));
  const back = await stage.cinematic({ pos, target: low }, 1300);

  stage.setStormSpeed(1.4);
  stage.setStorm(0.08);
  stage.setNight(1);
  onReveal?.();
  const cam = stage.camera, ctl = stage.controls;
  const from = ctl.target.clone();
  const lift = tween(3400, (k) => { ctl.target.lerpVectors(from, high, k); cam.lookAt(ctl.target); }, { ease: ease.inOutCubic });
  await wait(700);
  const moonUp = tween(2800, (k) => stage.setMoon(k, true), { ease: ease.inOutCubic });
  stage.lens.fov = 1;
  const zoom = tween(3200, (k) => { stage.lens.fov = 1 - 0.1 * k; }, { ease: ease.inOutCubic });
  await Promise.all([lift, moonUp, zoom]);
  await wait(900);
  tween(900, (k) => { stage.lens.fov = 0.9 + 0.1 * k; }, { ease: ease.inOutCubic });
  await back(1100);
  stage.setStormSpeed(0.6);
  stage.camLock = false;
}
