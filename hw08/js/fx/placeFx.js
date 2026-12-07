// 落子特效。黑：天空劈下分岔電弧 → 白閃 → 地面徑向雷環 → 焦痕。白：上空氣流螺旋收束 → 水平渦旋衝擊波 → 周圍棋子被氣浪推晃。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { LAND_MS } from '../stage/stones.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';
import { softDot } from '../stage/textures.js';

function ringMaterial(c1, c2) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) }, uSpin: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK, uSpin, uTime; uniform vec3 uC1, uC2; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float front = uK; float w = 0.06 + 0.12 * uK;
        float band = smoothstep(front - w, front, r) * smoothstep(front + 0.02, front - 0.01, r);
        float arms = uSpin > 0.0 ? pow(0.5 + 0.5 * sin(a * 5.0 - r * 10.0 + uTime * uSpin), 2.0) : (0.6 + 0.4 * step(0.5, fract(a * 6.0 + uTime * 9.0)));
        float alpha = band * arms * (1.0 - uK);
        gl_FragColor = vec4(mix(uC1, uC2, r) * alpha * 2.2, alpha);
      }`,
  });
}

/** 鋸齒狀主電弧＋分岔，回傳 LineSegments */
function boltGeometry(from, to, depth = 0) {
  const pts = [];
  const seg = (a, b, d) => {
    const n = 10, prev = a.clone();
    for (let k = 1; k <= n; k++) {
      const u = k / n, p = a.clone().lerp(b, u);
      if (k < n) p.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5) * 0.4, (Math.random() - 0.5)).multiplyScalar(a.distanceTo(b) * 0.09));
      pts.push(prev.clone(), p.clone());
      if (d < 2 && Math.random() < 0.28) {
        const br = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, -Math.random() * 2.5, (Math.random() - 0.5) * 3));
        seg(p, br, d + 1);
      }
      prev.copy(p);
    }
  };
  seg(from, to, depth);
  return new THREE.BufferGeometry().setFromPoints(pts);
}

/** 落雷的光柱：中間亮、兩側淡，往上漸隱 */
function pillarMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 1 }, uC: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK; uniform vec3 uC; varying vec2 vUv;
      void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = pow(1.0 - x, 3.0) * pow(1.0 - vUv.y, 1.5) * uK;
        gl_FragColor = vec4(mix(uC, vec3(1.0), pow(1.0 - x, 8.0)) * a * 2.0, a); }`,
  });
}
/** 螺旋丸的風漏斗：錐面上斜繞往上捲的風線 */
function funnelMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK, uT; varying vec2 vUv;
      void main(){ float u = fract(vUv.x * 6.0 + vUv.y * 1.6 - uT * 2.6);
        float line = smoothstep(0.0, 0.04, u) * pow(1.0 - u, 9.0);
        float a = line * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.15, vUv.y) * uK;
        gl_FragColor = vec4(mix(vec3(0.3, 0.7, 1.0), vec3(0.95, 0.98, 1.0), line) * a, a); }`,
  });
}

export function createPlaceFx(stage, board, stones, particles) {
  const group = new THREE.Group(); stage.scene.add(group);
  const ringGeo = new THREE.PlaneGeometry(1, 1); ringGeo.rotateX(-Math.PI / 2);
  const discGeo = ringGeo;
  const flash = new THREE.PointLight(0xffffff, 0, 8, 2); stage.scene.add(flash);
  const scorch = [];
  let time = 0;
  stage.onFrame((dt, t) => { time = t; for (const s of scorch) s.material.uniforms && (s.material.uniforms.uTime.value = t); });

  function shockRing(at, radius, ms, c1, c2, spin = 0, y = 0.02) {
    const m = new THREE.Mesh(ringGeo, ringMaterial(c1, c2));
    m.position.copy(at).setY(BOARD_Y + y); m.scale.setScalar(radius * 2);
    m.material.uniforms.uSpin.value = spin;
    group.add(m);
    return tween(ms, (k) => { m.material.uniforms.uK.value = k; m.material.uniforms.uTime.value = time; }, { ease: ease.outCubic })
      .then(() => { group.remove(m); m.material.dispose(); });
  }

  function flashAt(at, color, power, ms) {
    flash.position.copy(at).setY(BOARD_Y + 0.8); flash.color.set(color);
    return tween(ms, (k) => { flash.intensity = power * (1 - k) * (1 - k); });
  }

  async function chidori(i) {
    const at = board.pos(i), cell = board.cell;
    await wait(LAND_MS - 110);   // 電弧劈下的那一刻正好是棋子落地
    // 1) 天空劈下的電弧（0.11 秒前置）
    const top = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 14, -3 + Math.random() * 2));
    const bolt = new THREE.LineSegments(boltGeometry(top, at.clone().setY(BOARD_Y + 0.3)), new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }));
    group.add(bolt);
    stage.lightning(0.55);
    tween(320, (k) => { bolt.material.opacity = k < 0.3 ? 1 : (1 - k) * (0.6 + Math.random() * 0.4); }).then(() => { group.remove(bolt); bolt.geometry.dispose(); bolt.material.dispose(); });
    await wait(110);
    // 2) 著地：白閃＋徑向雷環＋火花
    flashAt(at, 0x9fd8ff, 40, 380);
    stage.shake(0.05);
    shockRing(at, cell * 2.2, 380, 0xe8f1ff, 0x8f7cff);
    shockRing(at, cell * 1.2, 260, 0xffffff, 0x6fc8ff);
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.2), count: 70, speed: 4.5, up: 0.5, color: 0xcfe8ff, color2: 0x8f7cff, size: 0.09, life: 0.45, drag: 0.05, gravity: 6 });
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.3), count: 26, speed: 5.5, up: 1.4, color: 0xffffff, color2: 0xb9a6ff, size: 0.05, life: 0.9, drag: 0.02, gravity: 12 });   // 往上噴、落回盤面的火花
    // 盤面上爬開的電流：6～8 道貼著石面的分岔電弧
    const crawl = new THREE.Group();
    const nArc = 6 + Math.floor(Math.random() * 3);
    for (let k = 0; k < nArc; k++) {
      const a = (k / nArc) * Math.PI * 2 + Math.random() * 0.5, len = cell * (1.4 + Math.random() * 1.4);
      const from = at.clone().setY(BOARD_Y + 0.03), to = from.clone().add(new THREE.Vector3(Math.cos(a) * len, 0, Math.sin(a) * len));
      const geo = boltGeometry(from, to);
      const p = geo.attributes.position; for (let v = 0; v < p.count; v++) p.setY(v, BOARD_Y + 0.02 + Math.random() * 0.03);
      crawl.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: k % 2 ? 0xc9b6ff : 0xe6f2ff, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false })));
    }
    group.add(crawl);
    tween(420, (k) => { for (const l of crawl.children) l.material.opacity = (1 - k) * (0.5 + Math.random() * 0.5); })
      .then(() => { group.remove(crawl); for (const l of crawl.children) { l.geometry.dispose(); l.material.dispose(); } });
    // 落雷光柱
    const pillar = new THREE.Mesh(new THREE.PlaneGeometry(cell * 0.9, 7), pillarMaterial(0x9f8cff));
    pillar.position.copy(at).setY(BOARD_Y + 3.5);
    pillar.onBeforeRender = (r, sc, cam) => { pillar.quaternion.copy(cam.quaternion); };   // 永遠面向鏡頭
    group.add(pillar);
    tween(300, (k) => { pillar.material.uniforms.uK.value = (1 - k) * (1 - k); pillar.scale.x = 1 - k * 0.7; })
      .then(() => { group.remove(pillar); pillar.geometry.dispose(); pillar.material.dispose(); });
    // 3) 焦痕（暗紫光，慢慢熄滅）
    const mark = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: softDot(), color: 0x6b4dff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    mark.position.copy(at).setY(BOARD_Y + 0.005); mark.scale.setScalar(cell * 1.3);
    group.add(mark);
    tween(1500, (k) => { mark.material.opacity = 0.5 * (1 - k); }).then(() => { group.remove(mark); mark.material.dispose(); });
  }

  async function rasengan(i) {
    const at = board.pos(i), cell = board.cell;
    await wait(LAND_MS - 140);   // 衝擊波在棋子落地那一刻炸開
    // 1) 上空氣流螺旋收束
    particles.burst({ at: at.clone().setY(BOARD_Y + 1.2), count: 90, speed: 0.6, spread: cell * 3.2, up: 0.1, color: 0x9fe4ff, color2: 0xfff3c4, size: 0.08, life: 0.45, drag: 0.3, gravity: 2, swirl: { w: 14, inward: 1.8 }, flat: true });
    await wait(140);
    // 2) 水平渦旋衝擊波
    flashAt(at, 0x6fd0ff, 28, 420);
    stage.shake(0.035);
    shockRing(at, cell * 2.6, 480, 0xeafbff, 0x4fc3ff, 16);
    shockRing(at, cell * 1.6, 360, 0xfff3c4, 0x1c7fd6, -20, 0.04);
    stones.wobble(at, cell * 2.8, cell * 0.16);
    // 往上捲的風漏斗
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(cell * 1.3, cell * 0.25, 2.2, 40, 1, true), funnelMaterial());
    funnel.position.copy(at).setY(BOARD_Y + 1.1);
    group.add(funnel);
    tween(620, (k) => { funnel.material.uniforms.uK.value = Math.sin(k * Math.PI) * 1.2; funnel.material.uniforms.uT.value = k * 2.2; funnel.rotation.y -= 0.25; funnel.scale.set(1 + k * 0.5, 0.6 + k * 0.6, 1 + k * 0.5); })
      .then(() => { group.remove(funnel); funnel.geometry.dispose(); funnel.material.dispose(); });
    // 貼地掃開的風刃與揚起的塵
    shockRing(at, cell * 3.6, 650, 0xdff6ff, 0x2a8fe0, 11, 0.06);
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.08), count: 40, speed: 2.4, up: 0.25, color: 0x8a8070, color2: 0xcfe9ff, size: 0.11, life: 0.9, drag: 0.35, gravity: -0.2, swirl: { w: 6, inward: -0.2 }, flat: true });
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.15), count: 80, speed: 3.2, up: 0.15, color: 0xbfeaff, color2: 0xffe6a8, size: 0.08, life: 0.6, drag: 0.15, gravity: 1, swirl: { w: 9, inward: -0.4 }, flat: true });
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
    dummy.add(new THREE.LineSegments(boltGeometry(at.clone().setY(3), at), new THREE.LineBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false })));
    dummy.add(new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: softDot(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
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
      for (const o of dummy.children.slice(0, 5)) { o.material.dispose(); if (o.geometry !== ringGeo) o.geometry.dispose(); }
    }
  }

  return { play: (i, color) => (color === BLACK ? chidori(i) : rasengan(i)), shockRing, flashAt, group, boltGeometry, warmup };
}
