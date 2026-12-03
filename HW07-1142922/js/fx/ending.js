// 結局演出：蓋歐卡贏 → 海水漲起淹沒棋盤、下大雨、天空全藍；固拉多贏 → 火山爆發、天空全紅。
import * as THREE from 'three';
import { BLUE } from '../core/rules.js';
import { tween, wait, ease } from '../stage/tween.js';

const OCEAN_Y = -1.6;

export function createEnding({ stage, fx, discs }) {
  let rainTimer = 0;
  return {
    async play(winner) {
      if (winner === BLUE) {
        stage.setBias(1);
        stage.surge(1, 4000);
        rainTimer = setInterval(() => fx.emit({ at: new THREE.Vector3(Math.random() * 12 - 6, 9, Math.random() * 12 - 6), count: 30, palette: 'water', speed: 0.2, up: -8, life: 1.2, size: 0.12, gravity: 10, radius: 5 }), 90);
        await tween(3200, k => { stage.ocean.position.y = OCEAN_Y + k * 2.0; }, { ease: ease.inOutCubic });
        await wait(400);
      } else if (winner) {
        stage.setBias(-1);
        for (let i = 0; i < 14; i++) {
          setTimeout(() => {
            fx.emit({ at: new THREE.Vector3(-6 - Math.random() * 4, 0, Math.random() * 10 - 5), count: 50, palette: 'lava', speed: 2, up: 13, life: 1.8, size: 0.45, gravity: 10, radius: 0.6 });
            stage.shake(0.25);
          }, i * 180);
        }
        stage.flashSky(0xff3a08, 2500);
        await wait(2800);
      } else {
        await wait(600);
      }
    },
    reset() {
      clearInterval(rainTimer);
      stage.ocean.position.y = OCEAN_Y;
      stage.setBias(0);
    },
  };
}
