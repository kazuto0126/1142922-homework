// 落子特效。黑（千鳥）：天空劈下分岔電弧 → 紫光一閃 → 盤面上爬開的電弧慢慢冷卻成焦痕。
// 白（螺旋丸）：上空氣流螺旋收束 → 湛藍的渦旋衝擊波 → 周圍棋子被氣浪推晃。
// 兩者都讓玉石裡盪開一圈同色的光（board.ripple）。盤面是亮的，所以一律用顏料式混色（stage/paint.js），不用加亮。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { LAND_MS } from '../stage/stones.js';
import { BOARD_Y } from '../stage/board.js';
import { PAINT, tone, spark, ringMaterial, boltPath, boltGeometry, boltMaterial } from '../stage/paint.js';
import { tween, ease, wait } from '../stage/tween.js';

/** 落雷的光柱：白芯、紫邊，往上漸隱 */
function pillarMaterial(color) {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { uK: { value: 1 }, uC: { value: tone(color) }, uHot: { value: spark(0xf4ecff) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK; uniform vec3 uC, uHot; varying vec2 vUv;
      void main(){ float x = abs(vUv.x - 0.5) * 2.0, up = pow(1.0 - vUv.y, 1.5) * uK;
        float a = pow(max(0.0, 1.0 - x), 1.6) * up;
        gl_FragColor = vec4(mix(uC, uHot, smoothstep(0.45, 0.05, x)) * a, a * 0.9); }`,
  });
}
/** 螺旋丸的風漏斗：錐面上斜繞往上捲的風線，白刃帶藍尾 */
function funnelMaterial() {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 }, uBody: { value: tone(0x1f86f2) }, uHot: { value: spark(0xf0faff) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK, uT; uniform vec3 uBody, uHot; varying vec2 vUv;
      void main(){ float u = fract(vUv.x * 6.0 + vUv.y * 1.6 - uT * 2.6);
        float line = smoothstep(0.0, 0.04, u) * pow(1.0 - u, 5.0);
        float a = min(1.0, line * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.15, vUv.y) * uK * 1.2);
        gl_FragColor = vec4(mix(uBody, uHot, smoothstep(0.45, 0.95, line)) * a, a); }`,
  });
}

export function createPlaceFx(stage, board, stones, particles) {
  const group = new THREE.Group(); stage.scene.add(group);
  const ringGeo = new THREE.PlaneGeometry(1, 1); ringGeo.rotateX(-Math.PI / 2);
  const flash = new THREE.PointLight(0xffffff, 0, 8, 2); stage.scene.add(flash);
  let time = 0;
  stage.onFrame((dt, t) => { time = t; });

  function shockRing(at, radius, ms, c1, c2, spin = 0, y = 0.02) {
    const m = new THREE.Mesh(ringGeo, ringMaterial(c1, c2, radius));
    m.position.copy(at).setY(BOARD_Y + y); m.scale.setScalar(radius * 2); m.renderOrder = 6;
    m.material.uniforms.uSpin.value = spin;
    group.add(m);
    return tween(ms, (k) => { m.material.uniforms.uK.value = k; m.material.uniforms.uTime.value = time; }, { ease: ease.outCubic })
      .then(() => { group.remove(m); m.material.dispose(); });
  }

  function flashAt(at, color, power, ms) {
    flash.position.copy(at).setY(BOARD_Y + 0.8); flash.color.set(color);   // 淺色石面很吃光：給彩色、給少一點，整片才會染上顏色而不是刷白
    return tween(ms, (k) => { flash.intensity = power * (1 - k) * (1 - k); });
  }

  async function chidori(i) {
    const at = board.pos(i), cell = board.cell;
    await wait(LAND_MS - 110);   // 電弧劈下的那一刻正好是棋子落地
    // 1) 天空劈下的電弧（0.11 秒前置）
    const top = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 14, -3 + Math.random() * 2));
    const bolt = new THREE.Mesh(boltGeometry(boltPath(top, at.clone().setY(BOARD_Y + 0.3))), boltMaterial({ width: 0.085 }));
    bolt.frustumCulled = false; bolt.renderOrder = 9; group.add(bolt);
    stage.lightning(0.55);
    tween(320, (k) => { bolt.material.uniforms.uK.value = k < 0.3 ? 1 : (1 - k) * (0.7 + Math.random() * 0.5); bolt.material.uniforms.uHeat.value = 1 - 0.5 * k; }).then(() => { group.remove(bolt); bolt.geometry.dispose(); bolt.material.dispose(); });
    await wait(110);
    // 2) 著地：紫光一閃、玉石裡盪開一圈紫光、雷環、火花
    flashAt(at, 0x7a3cff, 7, 380);
    board.ripple(at, 0x9a5cff, 1);
    stage.shake(0.05);
    shockRing(at, cell * 2.2, 420, 0xf2eaff, 0x7a35f0);
    shockRing(at, cell * 1.2, 280, 0xffffff, 0x9a62ff);
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.2), count: 70, speed: 4.5, up: 0.5, color: 0xf0e6ff, color2: 0x7a35f0, size: 0.1, life: 0.45, drag: 0.05, gravity: 6 });
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.3), count: 26, speed: 5.5, up: 1.4, color: 0xffffff, color2: 0xb088ff, size: 0.06, life: 0.9, drag: 0.02, gravity: 12 });   // 往上噴、落回盤面的火花
    // 3) 盤面上爬開的電弧：貼著石面往外竄，再從白熱冷卻成深紫色的焦痕
    const segs = [], nArc = 6 + Math.floor(Math.random() * 3);
    for (let k = 0; k < nArc; k++) {
      const a = (k / nArc) * Math.PI * 2 + Math.random() * 0.5, len = cell * (1.2 + Math.random() * 1.2), from = at.clone().setY(BOARD_Y + 0.016);
      segs.push(...boltPath(from, from.clone().add(new THREE.Vector3(Math.cos(a) * len, 0, Math.sin(a) * len)), { flat: true, spread: 1.6 * cell, steps: 8, jag: 0.16 }));
    }
    const crawl = new THREE.Mesh(boltGeometry(segs), boltMaterial({ width: cell * 0.055, flat: true }));
    crawl.renderOrder = 4; group.add(crawl);
    tween(900, (k) => {   // 接下來要看「氣」了：焦痕只留一下就退掉
      const u = crawl.material.uniforms;
      u.uGrow.value = 2 * ease.outCubic(Math.min(1, k / 0.2)); u.uHeat.value = Math.max(0, 1 - k / 0.6) * (0.8 + Math.random() * 0.2); u.uK.value = Math.min(1, (1 - k) * (1 - k) * 2.4);
    }, { ease: ease.linear }).then(() => { group.remove(crawl); crawl.geometry.dispose(); crawl.material.dispose(); });
    // 落雷光柱
    const pillar = new THREE.Mesh(new THREE.PlaneGeometry(cell * 0.9, 7), pillarMaterial(0x7a35f0));
    pillar.position.copy(at).setY(BOARD_Y + 3.5); pillar.renderOrder = 8;
    pillar.onBeforeRender = (r, sc, cam) => { pillar.quaternion.copy(cam.quaternion); };   // 永遠面向鏡頭
    group.add(pillar);
    tween(300, (k) => { pillar.material.uniforms.uK.value = (1 - k) * (1 - k); pillar.scale.x = 1 - k * 0.7; })
      .then(() => { group.remove(pillar); pillar.geometry.dispose(); pillar.material.dispose(); });
  }

  async function rasengan(i) {
    const at = board.pos(i), cell = board.cell;
    await wait(LAND_MS - 140);   // 衝擊波在棋子落地那一刻炸開
    // 1) 上空氣流螺旋收束
    particles.burst({ at: at.clone().setY(BOARD_Y + 1.2), count: 90, speed: 0.6, spread: cell * 3.2, up: 0.1, color: 0x2f9bff, color2: 0xf2fbff, size: 0.09, life: 0.45, drag: 0.3, gravity: 2, swirl: { w: 14, inward: 1.8 }, flat: true });
    await wait(140);
    // 2) 水平渦旋衝擊波、玉石裡盪開一圈藍光
    flashAt(at, 0x2a86ff, 6, 420);
    board.ripple(at, 0x3f9dff, 1);
    stage.shake(0.035);
    shockRing(at, cell * 2.6, 520, 0xf2fbff, 0x1477ec, 16);
    shockRing(at, cell * 1.6, 380, 0xffffff, 0x39a6ff, -20, 0.04);
    stones.wobble(at, cell * 2.8, cell * 0.16);
    // 往上捲的風漏斗
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(cell * 1.3, cell * 0.25, 2.2, 40, 1, true), funnelMaterial());
    funnel.position.copy(at).setY(BOARD_Y + 1.1); funnel.renderOrder = 8;
    group.add(funnel);
    tween(620, (k) => { funnel.material.uniforms.uK.value = Math.sin(k * Math.PI) * 1.2; funnel.material.uniforms.uT.value = k * 2.2; funnel.rotation.y -= 0.25; funnel.scale.set(1 + k * 0.5, 0.6 + k * 0.6, 1 + k * 0.5); })
      .then(() => { group.remove(funnel); funnel.geometry.dispose(); funnel.material.dispose(); });
    // 貼地掃開的風刃與揚起的塵
    shockRing(at, cell * 3.6, 680, 0xe6f6ff, 0x2a8ff2, 11, 0.06);
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.08), count: 40, speed: 2.4, up: 0.25, color: 0xb89a78, color2: 0xe6f4ff, size: 0.11, life: 0.9, drag: 0.35, gravity: -0.2, swirl: { w: 6, inward: -0.2 }, flat: true });
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.15), count: 80, speed: 3.2, up: 0.15, color: 0xeaf8ff, color2: 0x2a8ff2, size: 0.09, life: 0.6, drag: 0.15, gravity: 1, swirl: { w: 9, inward: -0.4 }, flat: true });
    board.pulse(0.5);
  }

  /**
   * 預先編譯落子特效用到的 Shader。第一次用到新材質時 WebGL 要當場編譯，畫面會卡約 0.1 秒，
   * 而音效照常準時播放，看起來就像音畫不同步。開場動畫期間先編譯好。
   */
  async function warmup() {
    const dummy = new THREE.Group();
    const at = board.pos(0);
    dummy.add(new THREE.Mesh(ringGeo, ringMaterial(0xffffff, 0x8f7cff)));
    dummy.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pillarMaterial(0x9f8cff)));
    dummy.add(new THREE.Mesh(new THREE.CylinderGeometry(1, 0.2, 1, 8, 1, true), funnelMaterial()));
    dummy.add(new THREE.Mesh(boltGeometry(boltPath(at.clone().setY(3), at)), boltMaterial()));
    stage.scene.add(dummy);
    // 黑白棋子本身（球體 Shader、陰影與光暈墊）也要一起編譯
    const tmp = [];
    for (const [i, c] of [[0, 1], [1, 2]]) if (!stones.has(i)) { const s = stones.add(i, c, { animate: false }); tmp.push(i); dummy.attach(s.group); }
    // 全部移到地底下（看不到），關掉視錐裁切讓它們一定會被畫到
    dummy.position.y -= 60;
    dummy.traverse((o) => { o.frustumCulled = false; });
    try {
      // 用真正的後製流程畫一格：這樣編譯出來的 Shader 版本（色調映射、輸出目標）和實際落子時一模一樣
      stage.renderOnce();
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      for (const i of tmp) stones.remove(i, { instant: true });
      stage.scene.remove(dummy);
      // 只釋放特效的材質與幾何；棋子用的是共用材質，不能釋放
      for (const o of dummy.children.slice(0, 4)) { o.material.dispose(); if (o.geometry !== ringGeo) o.geometry.dispose(); }
    }
  }

  return { play: (i, color) => (color === BLACK ? chidori(i) : rasengan(i)), shockRing, flashAt, group, warmup };
}
