// 終局對波：棋盤左右上空各升起一顆巨型能量球（左雷光、右旋風），在中央相撞拉鋸，
// 交界位置依雙方目數比例推移；最後勝方光流席捲全盤，逐格點亮勝方的目數。
// 運鏡：低角度廣角看升起 → 急推撞擊（反相衝擊幀）→ 繞著交界慢慢轉 → 甩向勝方 → 升到正上方俯瞰目數。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';
import { createCameraRig } from './camrig.js';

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
    const grade = stage.grade.uniforms, V = (x, y, z) => new THREE.Vector3(x, y, z);
    const rig = createCameraRig(stage, { force: true });
    const H = board.half;
    // 運鏡 0：壓低到棋盤前方的廣角，仰看兩顆球升起
    await rig.move(V(0, BOARD_Y + 1.6, H * 2.4 + 5), V(0, Y - 0.2, 0), 900, ease.inOutCubic, (k) => { stage.lens.fov = 1 + 0.12 * k; });
    // 1) 升起（鏡頭同時慢慢往前推）
    rig.move(V(0, BOARD_Y + 2.2, H * 2.0 + 4), V(0, Y, 0), 900, ease.linear);
    await tween(900, (k) => {
      for (const o of orbs) { o.material.uniforms.uK.value = k; o.position.y = BOARD_Y + (Y - BOARD_Y) * k; o.scale.setScalar(0.3 + 0.7 * k); }
    }, { ease: ease.outCubic });
    // 2) 對衝
    const meet = (ratio - 0.5) * board.half * 1.6;        // 交界點（黑多就往白那邊推）
    const meetP = V(meet, Y, 0);
    // 運鏡 2：急推向撞擊點（集中線、放射模糊越來越強）
    grade.uLineTint.value.setRGB(1, 1, 1);
    rig.move(V(meet * 0.4, Y - 0.4, 9.5), meetP, 500, ease.inCubic, (k) => {
      stage.lens.fov = 1.12 - 0.25 * k;
      const [sx, sy] = rig.screen(meetP); grade.uZoomC.value.set(sx, sy);
      grade.uZoom.value = k * 1.2; grade.uLines.value = k * 0.8;
    });
    await tween(500, (k) => {
      orbs[0].position.x = -board.half * 1.6 + (meet - R * 0.85 + board.half * 1.6) * k;
      orbs[1].position.x = board.half * 1.6 + (meet + R * 0.85 - board.half * 1.6) * k;
    }, { ease: ease.inCubic });
    stage.shake(0.25); stage.lightning(1);
    placeFx.flashAt(new THREE.Vector3(meet, Y, 0), 0xffffff, 120, 900);
    // 撞擊：反相的漫畫衝擊幀閃兩下，模糊炸開後收掉
    grade.uImpactTint.value.setRGB(1, 1, 1);
    tween(420, (k) => { grade.uImpact.value = k < 0.25 ? 1 : k < 0.4 ? 0 : k < 0.55 ? 0.8 : 0; grade.uZoom.value = 1.6 * (1 - k); grade.uLines.value = 0.9 * (1 - k * 0.6); });
    // 運鏡 3：拉鋸時繞著交界慢慢轉，帶一點側傾
    const orbitP = (raw) => { const a = 0.15 + raw * 0.95, r = 9.5 - raw * 1.5; return V(meet + Math.sin(a) * r, Y - 0.8 + raw * 1.4, Math.cos(a) * r); };
    rig.move(orbitP, () => V(orbs[0].position.x + R * 0.85, Y, 0), 2500, ease.linear, (k, raw) => {
      stage.lens.fov = 0.9 + 0.06 * Math.sin(raw * Math.PI);
      stage.lens.roll = 0.08 * Math.sin(raw * Math.PI * 1.5);
      grade.uChroma.value = 0.35 + 0.25 * Math.sin(raw * 40);
      grade.uLines.value = 0.35 + 0.15 * Math.sin(raw * 23);
    });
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
    grade.uChroma.value = 0; grade.uLines.value = 0;
    // 4) 勝方吞沒
    const [win, lose] = winner === BLACK ? orbs : [orbs[1], orbs[0]];
    // 運鏡 4：甩向勝方那顆球（甩鏡模糊）
    const sideX = winner === BLACK ? -1 : 1;
    rig.move(V(sideX * 3.5, Y - 0.2, 9), () => win.position.clone(), 500, ease.outCubic, (k) => {
      stage.lens.roll = -sideX * 0.12 * Math.sin(k * Math.PI);
      grade.uChroma.value = 1.4 * Math.sin(k * Math.PI);
      stage.lens.fov = 0.9 + 0.1 * k;
    });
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
    grade.uChroma.value = 0;
    // 運鏡 5：升到正上方俯瞰，看光流逐格點亮雙方的目數
    rig.move(V(0, BOARD_Y + H * 2.6 + 5, 2.2), V(0, BOARD_Y, 0), 1500, ease.inOutCubic, (k) => { stage.lens.roll *= 0.9; stage.lens.fov = 1 + 0.05 * k; });
    await tween(1400, (k) => {
      const front = k * board.half * 1.6;
      for (const t of tiles) t.m.material.opacity = t.d < front ? (t.mine ? 0.55 : 0.25) : 0;
    });
    off();
    for (const o of orbs) { group.remove(o); o.material.dispose(); }
    await wait(500);
    rig.release();   // 鏡頭停在俯瞰構圖，接下來交給勝負演出
    return {
      clear() { for (const t of tiles) { group.remove(t.m); t.m.material.dispose(); } },
    };
  }
  return { play };
}
