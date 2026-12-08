// 勝負演出（終局對波之後、結果卡出現之前）：
//  勝方顏色的查克拉光柱從棋盤中央沖天而起，勝方那一側石像雙眼爆出橫向光芒，火光往上飄；
//  玩家勝：鏡頭從俯瞰俯衝到棋盤邊緣的低角度仰望光柱，再繞半圈升起，背景是佐助側石像。
//  電腦勝：鏡頭從俯瞰慢慢往後拉遠、畫面褪色變冷，遠處是鳴人側石像與橘色光柱。
// 不加任何音效（結果音效與台詞照舊由 sound.result 播）。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';
import { STATUE_X, STATUE_BASE_Y, STATUE_Z, VALLEY_Y, VALLEY_Z } from '../stage/valley.js';
import { createCameraRig } from './camrig.js';
import { anamorphic } from './opening.js';

function pillarMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `uniform float uTime, uK; uniform vec3 uCol; varying vec2 vUv; varying vec3 vN, vV;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        float fres = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float col = floor(vUv.x * 48.0);
        float streak = smoothstep(0.55, 1.0, fract(vUv.y * (2.0 + h(vec2(col, 1.0)) * 3.0) - uTime * (1.2 + h(vec2(col, 2.0)) * 1.6)));
        float body = 0.25 + fres * 0.9 + streak * 0.9;
        float fade = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        vec3 c = mix(uCol, vec3(1.0), streak * 0.5 + pow(1.0 - fres, 6.0) * 0.4);
        float a = body * fade * uK * 0.5;
        gl_FragColor = vec4(c * a, a);
      }`,
  });
}

export function createFinale({ stage, board, particles, placeFx, valley }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const grade = stage.grade.uniforms, V = (x, y, z) => new THREE.Vector3(x, y, z);
  let leftovers = null;

  /** playerWon：玩家（黑）勝 */
  async function play(playerWon) {
    leftovers?.clear();
    const color = playerWon ? 0x9a7cff : 0xff8a1f, color2 = playerWon ? 0xe2dbff : 0xffe0b8;
    const side = playerWon ? 'left' : 'right', sx = playerWon ? -1 : 1;
    const H = board.half;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.26, H * 0.34, 46, 64, 1, true), pillarMaterial(color));
    pillar.geometry.translate(0, 23, 0);
    pillar.position.set(0, BOARD_Y, 0); pillar.scale.set(0.2, 0.02, 0.2);
    group.add(pillar);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.09, H * 0.12, 46, 32, 1, true), pillarMaterial(0xffffff));
    inner.geometry.translate(0, 23, 0); inner.position.copy(pillar.position); inner.scale.copy(pillar.scale);
    group.add(inner);
    const off = stage.onFrame((dt, t) => { pillar.material.uniforms.uTime.value = t; inner.material.uniforms.uTime.value = t * 1.3; pillar.rotation.y += dt * 0.6; inner.rotation.y -= dt; });
    const embers = setInterval(() => particles.burst({ at: V((Math.random() - 0.5) * H * 1.6, BOARD_Y + 0.4, (Math.random() - 0.5) * H * 1.6), count: 14, speed: 0.6, up: 1, color: color2, color2: color, size: 0.16, life: 2.2, drag: 0.3, gravity: -1.6 }), 90);

    const rig = createCameraRig(stage, { force: true });
    const eyeAt = V(sx * STATUE_X, STATUE_BASE_Y + VALLEY_Y + 26 + 1.2, STATUE_Z + VALLEY_Z + 1.5);

    // 1) 光柱爆發：從棋盤中央沖天，衝擊波掃過全盤
    stage.shake(0.3);
    stage.flashSky(color, 900);
    placeFx.shockRing(V(0, 0, 0), H * 3, 1100, 0xffffff, color, sx * 12);
    placeFx.shockRing(V(0, 0, 0), H * 1.8, 700, 0xffffff, color, -sx * 18, 0.05);
    particles.burst({ at: V(0, BOARD_Y + 0.5, 0), count: 260, speed: 8, up: 0.6, color: color2, color2: color, size: 0.18, life: 1.2, drag: 0.12, gravity: 1.5 });
    tween(700, (k) => { const e = ease.outCubic(k); pillar.scale.set(0.2 + 0.8 * e, 0.02 + 0.98 * e, 0.2 + 0.8 * e); inner.scale.copy(pillar.scale); pillar.material.uniforms.uK.value = k; inner.material.uniforms.uK.value = k * 0.8; });
    grade.uLineTint.value.setRGB(1, 1, 1);
    tween(600, (k) => { grade.uLines.value = 0.7 * (1 - k); grade.uZoom.value = 1.1 * (1 - k); });

    if (playerWon) {
      // 2) 俯衝到棋盤前緣的低角度仰望光柱
      await rig.move(V(-3.5, BOARD_Y + 0.9, H + 4.2), V(0, 7, 0), 1100, ease.inOutCubic, (k) => { stage.lens.fov = 1 + 0.25 * k; stage.lens.roll = -0.08 * Math.sin(k * Math.PI); });
      // 3) 勝方石像雙眼爆出光芒
      valley.glowEyes(side, 1);
      anamorphic(stage.scene, eyeAt, color);
      // 4) 繞半圈升起，收在「棋盤＋光柱＋佐助側石像」的英雄構圖
      await rig.move(V(8, BOARD_Y + 3.4, 11.5), V(-5, 4.5, -12), 2200, ease.inOutCubic, (k) => { stage.lens.fov = 1.25 - 0.25 * k; stage.lens.roll = 0.05 * Math.sin(k * Math.PI); });
    } else {
      // 2) 從俯瞰慢慢往後拉遠，畫面褪色變冷
      tween(2600, (k) => { grade.uDesat.value = 0.55 * ease.inOutCubic(k); });
      await rig.move(V(-3, BOARD_Y + 6.5, H + 10), V(0, 2, -4), 1400, ease.inOutCubic, (k) => { stage.lens.fov = 1 - 0.05 * k; });
      valley.glowEyes(side, 1);
      anamorphic(stage.scene, eyeAt, color);
      await rig.move(V(-8, BOARD_Y + 3.6, 15), V(6, 5, -14), 2000, ease.inOutCubic, (k) => { stage.lens.fov = 0.95 - 0.08 * k; });
    }
    rig.release();

    // 光柱慢慢收掉，火光再飄一會兒
    let gone = false;
    const fade = tween(1600, (k) => { pillar.material.uniforms.uK.value = 1 - k; inner.material.uniforms.uK.value = 0.8 * (1 - k); }).then(() => wait(1500)).then(() => { clearInterval(embers); });
    const clear = () => {
      if (gone) return; gone = true;
      clearInterval(embers); off();
      for (const m of [pillar, inner]) { group.remove(m); m.geometry.dispose(); m.material.dispose(); }
      grade.uDesat.value = 0; stage.lens.fov = 1; stage.lens.roll = 0;
    };
    fade.then(() => { for (const m of [pillar, inner]) m.visible = false; });
    leftovers = { clear };
    return leftovers;
  }
  return { play, clear: () => leftovers?.clear() };
}
