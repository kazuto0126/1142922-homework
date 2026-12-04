// 終局對波：棋盤左右上空各升起一顆巨型能量球（左雷光、右旋風），在中央相撞拉鋸，
// 交界位置依雙方目數比例推移；最後勝方光流席捲全盤，逐格點亮勝方的目數。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';

function orbMaterial(side) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uSide: { value: side } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vL; void main(){ vL = position; vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `uniform float uTime, uK, uSide; varying vec3 vN, vV, vL;
      void main(){
        float fres = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        vec3 p = normalize(vL); float a = atan(p.z, p.x);
        float sw = 0.5 + 0.5 * sin(a * 4.0 + p.y * 9.0 - uTime * 16.0);
        float zap = step(0.9, fract(sin(dot(floor(p * 10.0 + floor(uTime * 18.0)), vec3(12.9, 78.2, 37.7))) * 43758.5));
        vec3 cB = vec3(0.45, 0.36, 1.0) * (0.5 + fres * 1.4) + vec3(0.7, 0.85, 1.0) * zap * 2.0 + vec3(0.6, 0.6, 1.0) * pow(1.0 - fres, 4.0) * 0.5;
        vec3 cW = mix(vec3(0.15, 0.55, 1.0), vec3(1.0, 0.62, 0.2), sw * fres) * (0.6 + fres * 1.2) + vec3(0.8, 0.95, 1.0) * pow(1.0 - fres, 4.0) * 0.5;
        vec3 col = mix(cB, cW, uSide);
        float alpha = (0.3 + fres * 0.7) * uK;
        gl_FragColor = vec4(col * alpha * 0.75, alpha);
      }`,
  });
}

export function createClash({ stage, board, particles, placeFx }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const tileGeo = new THREE.PlaneGeometry(1, 1); tileGeo.rotateX(-Math.PI / 2);

  /**
   * score: { black, white }（白含貼目）、owner: Int8Array（1 黑 / -1 白 / 0）。回傳 Promise（約 6 秒）。
   */
  async function play(score, owner) {
    const winner = score.black > score.white ? BLACK : 'white';
    const ratio = score.black / (score.black + score.white);  // 黑方占比
    const R = board.cell * 1.6, Y = BOARD_Y + 3.4;
    const orbs = [0, 1].map((s) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), orbMaterial(s));
      m.position.set(s === 0 ? -board.half * 1.6 : board.half * 1.6, BOARD_Y, 0);
      group.add(m); return m;
    });
    const off = stage.onFrame((dt, t) => { for (const o of orbs) { o.material.uniforms.uTime.value = t; o.rotation.y += dt * 3; } });
    stage.camLock = true;
    const back = await stage.cinematic({ pos: new THREE.Vector3(0, BOARD_Y + 4.2, board.half * 2.6 + 5), target: new THREE.Vector3(0, Y - 0.6, 0) }, 900);
    // 1) 升起
    await tween(900, (k) => {
      for (const o of orbs) { o.material.uniforms.uK.value = k; o.position.y = BOARD_Y + (Y - BOARD_Y) * k; o.scale.setScalar(0.3 + 0.7 * k); }
    }, { ease: ease.outCubic });
    // 2) 對衝
    const meet = (ratio - 0.5) * board.half * 1.6;        // 交界點（黑多就往白那邊推）
    await tween(500, (k) => {
      orbs[0].position.x = -board.half * 1.6 + (meet - R * 0.85 + board.half * 1.6) * k;
      orbs[1].position.x = board.half * 1.6 + (meet + R * 0.85 - board.half * 1.6) * k;
    }, { ease: ease.inCubic });
    stage.shake(0.25); stage.lightning(1);
    placeFx.flashAt(new THREE.Vector3(meet, Y, 0), 0xffffff, 120, 900);
    // 3) 拉鋸 2.5 秒：交界在中央附近來回，最後停在目數比例的位置
    const sparkTimer = setInterval(() => particles.burst({ at: new THREE.Vector3(orbs[0].position.x + R * 0.85, Y, 0), count: 50, speed: 5, up: 0.4, color: 0xffffff, color2: winner === BLACK ? 0x8f7cff : 0xff8a1f, size: 0.1, life: 0.5, drag: 0.1, gravity: 2 }), 120);
    const start0 = orbs[0].position.x;
    await tween(2500, (k) => {
      const wob = Math.sin(k * Math.PI * 5) * (1 - k) * board.cell * 0.9;
      const x = meet + wob;
      orbs[0].position.x = x - R * 0.85; orbs[1].position.x = x + R * 0.85;
      stage.shake(0.03);
    });
    clearInterval(sparkTimer);
    // 4) 勝方吞沒
    const [win, lose] = winner === BLACK ? orbs : [orbs[1], orbs[0]];
    await tween(500, (k) => { lose.material.uniforms.uK.value = 1 - k; lose.scale.setScalar(1 - k * 0.8); win.position.x *= 1 - k; win.scale.setScalar(1 + k * 0.6); }, { ease: ease.inCubic });
    stage.shake(0.35);
    placeFx.shockRing(new THREE.Vector3(0, 0, 0), board.half * 2.6, 1200, 0xffffff, winner === BLACK ? 0x8f7cff : 0xff8a1f, winner === BLACK ? 0 : 14);
    stage.flashSky(winner === BLACK ? 0x9f8cff : 0xffb060, 1200);
    // 5) 光流席捲：逐格點亮雙方的目數（勝方最後亮且更亮）
    const tiles = [];
    const n = board.n;
    const order = [...Array(n * n).keys()].sort((a, b) => board.pos(a).length() - board.pos(b).length());
    for (const i of order) {
      if (!owner[i]) continue;
      const isB = owner[i] > 0;
      const m = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: isB ? 0x8f7cff : 0xff8a1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.position.copy(board.pos(i, BOARD_Y + 0.008)); m.scale.setScalar(board.cell * 0.9);
      group.add(m); tiles.push({ m, d: board.pos(i).length(), mine: (isB && winner === BLACK) || (!isB && winner !== BLACK) });
    }
    tween(500, (k) => { win.material.uniforms.uK.value = 1 - k; });
    await tween(1400, (k) => {
      const front = k * board.half * 1.6;
      for (const t of tiles) t.m.material.opacity = t.d < front ? (t.mine ? 0.55 : 0.25) : 0;
    });
    off();
    for (const o of orbs) { group.remove(o); o.material.dispose(); }
    await wait(300);
    await back(900);
    stage.camLock = false;
    return {
      clear() { for (const t of tiles) { group.remove(t.m); t.m.material.dispose(); } },
    };
  }
  return { play };
}
