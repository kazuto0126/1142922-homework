// 提子分級演出（規格書 §5.2）。
// 一階（1 子）：碎裂成光粒。二階（2～3 子）：＋幻影 1 個、鏡頭推近 15%、0.6 倍速 0.5 秒。
// 三階（4 子以上）：＋兩個幻影、暗羽或金光迸發、巨型能量球、全盤衝擊波、0.35 倍速 1.2 秒、石像雙眼亮起。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';

import { captureTier } from '../core/staging.js';
import { loadModel } from '../stage/models.js';
export { captureTier };

export function createCaptureFx({ stage, board, particles, placeFx, phantoms, valley }) {
  const group = new THREE.Group(); stage.scene.add(group);

  // ---- 三階碎岩（美術交付 debris_rocks.glb：rock_0～rock_5；沒有就不出現） ----
  let rockProtos = null;
  loadModel('debris_rocks').then((g) => {
    if (!g) return;
    rockProtos = [];
    g.scene.traverse((o) => { if (o.isMesh && /^rock_/.test(o.name)) rockProtos.push(o); });
  });
  const flying = new Set();
  stage.onFrame((dt) => {
    for (const r of flying) {
      r.t += dt;
      r.v.y -= 9.8 * dt;
      r.m.position.addScaledVector(r.v, dt);
      r.m.rotation.x += r.spin.x * dt; r.m.rotation.y += r.spin.y * dt; r.m.rotation.z += r.spin.z * dt;
      const floor = BOARD_Y + r.radius;
      if (r.m.position.y < floor && Math.abs(r.m.position.x) < board.half * 1.6 && Math.abs(r.m.position.z) < board.half * 1.6) {
        r.m.position.y = floor;
        if (r.v.y < -1) { r.v.y *= -0.35; r.v.x *= 0.6; r.v.z *= 0.6; r.spin.multiplyScalar(0.6); }
        else { r.v.set(r.v.x * 0.9, 0, r.v.z * 0.9); r.spin.multiplyScalar(0.9); }
      }
      // 1.8 秒後縮小沉入光中
      const k = Math.max(0, (r.t - 1.8) / 0.5);
      r.m.scale.setScalar(r.s * (1 - k));
      if (k >= 1 || r.m.position.y < -20) { group.remove(r.m); flying.delete(r); }
    }
  });
  function debris(c) {
    if (!rockProtos?.length) return;
    for (let i = 0; i < 9; i++) {
      const proto = rockProtos[i % rockProtos.length];
      const m = new THREE.Mesh(proto.geometry, proto.material);
      m.castShadow = true; m.receiveShadow = true;
      if (!proto.geometry.boundingSphere) proto.geometry.computeBoundingSphere();
      const s = (board.cell * (0.28 + Math.random() * 0.22)) / proto.geometry.boundingSphere.radius;
      m.scale.setScalar(s);
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5, sp = 2.2 + Math.random() * 2.4;
      m.position.copy(c).setY(BOARD_Y + 0.3).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(board.cell * 0.4));
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      group.add(m);
      flying.add({ m, s, t: 0, radius: proto.geometry.boundingSphere.radius * s * 0.7,
        v: new THREE.Vector3(Math.cos(a) * sp, 3.5 + Math.random() * 3, Math.sin(a) * sp),
        spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12) });
    }
  }

  function centroid(points) {
    const c = new THREE.Vector3();
    for (const p of points) c.add(p);
    return c.multiplyScalar(1 / points.length);
  }

  function shatter(points, side) {
    for (const p of points) {
      const at = p.clone().setY(BOARD_Y + 0.25);
      if (side === BLACK) {
        particles.burst({ at, count: 40, speed: 3.2, up: 0.8, color: 0xffffff, color2: 0x6fc8ff, size: 0.08, life: 0.7, drag: 0.1, gravity: 4 });
        particles.burst({ at, count: 14, speed: 6, up: 0.3, color: 0x8f7cff, size: 0.05, life: 0.3, drag: 0.02, gravity: 0 });
      } else {
        particles.burst({ at, count: 40, speed: 2.2, up: 0.9, color: 0x1b1f4a, color2: 0x4fc3ff, size: 0.09, life: 0.8, drag: 0.25, gravity: -0.5, swirl: { w: 10, inward: -0.3 } });
        particles.burst({ at, count: 18, speed: 1.5, up: 0.5, color: 0xfff3c4, size: 0.06, life: 0.5, drag: 0.2, gravity: 0 });
      }
    }
  }

  /** 鏡頭沿視線往目標推近 k 比例，ms 後回位（不搶走玩家的控制太久） */
  async function pushIn(target, k, inMs, holdMs, outMs) {
    if (stage.camLock) return;            // 開場或其他運鏡進行中：不搶鏡頭
    stage.camLock = true;
    const cam = stage.camera, ctl = stage.controls;
    const p0 = cam.position.clone(), t0 = ctl.target.clone();
    const p1 = p0.clone().lerp(target, k), t1 = t0.clone().lerp(target, k * 0.6);
    ctl.enabled = false;
    await tween(inMs, (u) => { cam.position.lerpVectors(p0, p1, u); ctl.target.lerpVectors(t0, t1, u); cam.lookAt(ctl.target); }, { ease: ease.outCubic });
    await wait(holdMs);
    await tween(outMs, (u) => { cam.position.lerpVectors(p1, p0, u); ctl.target.lerpVectors(t1, t0, u); cam.lookAt(ctl.target); }, { ease: ease.inOutCubic });
    ctl.enabled = true;
    stage.camLock = false;
  }

  async function slowmo(k, ms) {
    stage.setTimeScale(k);
    await new Promise((r) => setTimeout(r, ms));
    stage.setTimeScale(1);
  }

  /** 三階巨型能量球：黑側是雷暴團、白側是被托起的巨大旋風球 */
  async function giantOrb(at, side) {
    const r = board.cell * 1.5;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uSide: { value: side === BLACK ? 0 : 1 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vL; void main(){ vL = position; vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: `uniform float uTime, uK, uSide; varying vec3 vN, vV, vL;
        void main(){
          float fres = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          vec3 p = normalize(vL); float a = atan(p.z, p.x);
          float sw = 0.5 + 0.5 * sin(a * 4.0 + p.y * 8.0 - uTime * 14.0);
          float zap = step(0.93, fract(sin(dot(floor(vec3(p * 9.0) + floor(uTime * 16.0)), vec3(12.9, 78.2, 37.7))) * 43758.5));
          vec3 cB = vec3(0.56, 0.49, 1.0) * (0.4 + fres) + vec3(0.8, 0.92, 1.0) * zap * 2.0;
          vec3 cW = mix(vec3(0.31, 0.76, 1.0), vec3(1.0, 0.95, 0.8), sw) * (0.5 + fres * 1.2);
          vec3 col = mix(cB, cW, uSide);
          float alpha = (0.25 + fres * 0.75) * uK;
          gl_FragColor = vec4(col * alpha * 0.8, alpha);
        }`,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), mat);
    orb.position.copy(at).setY(BOARD_Y + 3.2);
    group.add(orb);
    const off = stage.onFrame((dt, t) => { mat.uniforms.uTime.value = t; orb.rotation.y += dt * (side === BLACK ? 1 : 6); });
    await tween(500, (k) => { mat.uniforms.uK.value = k; orb.scale.setScalar(0.3 + 0.7 * k); }, { ease: ease.outBack });
    await wait(500);
    // 砸向被提的區域
    const y0 = orb.position.y;
    await tween(260, (k) => { orb.position.y = y0 + (BOARD_Y + 0.4 - y0) * k; }, { ease: ease.inCubic });
    off(); group.remove(orb); mat.dispose();
  }

  async function tier3(points, side) {
    const c = centroid(points);
    valley.glowEyes(side === BLACK ? 'left' : 'right', 1);
    stage.grade.uniforms.uChroma.value = 1;
    if (side === BLACK) {
      // 暗羽群：深色碎片從被提處向上散開＋雷暴
      particles.burst({ at: c.clone().setY(BOARD_Y + 0.6), count: 160, speed: 4, up: 1.2, lift: 0.4, color: 0x0b0e16, color2: 0x2a2450, size: 0.22, life: 1.6, drag: 0.4, gravity: -0.6 });
      for (let k = 0; k < 4; k++) setTimeout(() => stage.lightning(0.9), k * 220);
    } else {
      particles.burst({ at: c.clone().setY(BOARD_Y + 0.6), count: 200, speed: 5, up: 1, color: 0xfff3c4, color2: 0xff8a1f, size: 0.12, life: 1.2, drag: 0.2, gravity: 0.5 });
      stage.flashSky(0xffd28a, 900);
    }
    const slow = slowmo(0.35, 1200);
    const cam = pushIn(c, 0.3, 500, 1700, 800);
    const ph = phantoms.tier3(side, c);
    await wait(500);
    await giantOrb(c, side);
    // 全盤衝擊波
    stage.shake(0.3);
    placeFx.flashAt(c, side === BLACK ? 0x9fd8ff : 0xffd28a, 90, 700);
    placeFx.shockRing(c, board.half * 2.4, 900, side === BLACK ? 0xe8f1ff : 0xfff3c4, side === BLACK ? 0x8f7cff : 0xff8a1f, side === BLACK ? 0 : 14);
    board.pulse(1.5);
    shatter(points, side);
    debris(c);
    await Promise.all([slow, cam, ph]);
    tween(500, (k) => { stage.grade.uniforms.uChroma.value = 1 - k; });
  }

  async function tier2(points, side) {
    const c = centroid(points);
    const slow = slowmo(0.6, 500);
    const cam = pushIn(c, 0.15, 350, 700, 600);
    shatter(points, side);
    placeFx.shockRing(c, board.cell * 3.2, 600, side === BLACK ? 0xe8f1ff : 0xeafbff, side === BLACK ? 0x8f7cff : 0x4fc3ff, side === BLACK ? 0 : 12);
    await Promise.all([slow, cam, phantoms.tier2(side, c)]);
  }

  /**
   * points：被提子的世界座標；side：提子的一方。
   * 回傳 Promise，演出結束時 resolve（三階約 3.5 秒；玩家可以略過：skip() 讓時間恢復正常）。
   */
  async function play(points, side) {
    const tier = captureTier(points.length);
    if (tier === 1) { shatter(points, side); stage.shake(0.06); return tier; }
    if (tier === 2) { await tier2(points, side); return tier; }
    if (tier === 3) { await tier3(points, side); return tier; }
    return 0;
  }
  return { play, /** 開發用 */ get debrisCount() { return flying.size; }, get debrisReady() { return !!rockProtos?.length; } };
}
