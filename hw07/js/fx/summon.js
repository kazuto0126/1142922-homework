// 召喚演出：佔角光柱、固拉多／蓋歐卡登場、同陣營寶可夢的招式。
import * as THREE from 'three';
import { RED, BLUE } from '../core/rules.js';
import { ALLIES } from '../core/allies.js';
import { silhouetteTexture } from './silhouettes.js';
import { loadModel, modelActor } from './models.js';
import { uploadTextures, renderEach } from '../stage/warmup.js';
import { tween, wait, ease } from '../stage/tween.js';
import { cry } from '../audio/cries.js';

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const TEAM = {
  red: { color: 0xff5a14, sky: 0xff3a08, palette: 'lava' },
  blue: { color: 0x2ab0ff, sky: 0x1a7cff, palette: 'water' },
};

export function createSummons({ stage, board, fx, sfx, duck }) {
  const scene = stage.scene;
  const glowTex = glowTexture();

  const actors = new Set(); // 有 3D 模型的演員（每幀更新動畫）

  /** 剪影＝主體 sprite＋背後的光暈 sprite；如果有使用者做的 3D 模型，載入後就換成模型。 */
  function figure(id, size, color, flip = false, faceDir = new THREE.Vector3(0, 0, 1)) {
    const g = new THREE.Group();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    halo.scale.setScalar(size * 1.5);
    const body = new THREE.Sprite(new THREE.SpriteMaterial({ map: silhouetteTexture(id, flip), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false }));
    body.scale.setScalar(size);
    body.renderOrder = 5; halo.renderOrder = 4;
    g.add(halo, body);
    g.visible = false;
    g.userData = { halo, body, size, actor: null };
    scene.add(g);
    loadModel(id).then(gltf => {
      if (!gltf) return;
      const actor = modelActor(gltf, size * 0.85, faceDir);
      actor.group.position.y = -size * 0.45; // sprite 以中心定位，模型以腳底定位
      actor.setOpacity(0);
      g.add(actor.group);
      body.visible = false;
      halo.scale.setScalar(size * 1.1);
      g.userData.actor = actor;
      actors.add(actor);
    });
    return g;
  }
  const setOpacity = (g, a) => {
    g.userData.body.material.opacity = a;
    g.userData.halo.material.opacity = a * (g.userData.actor ? 0.25 : 0.55);
    g.userData.actor?.setOpacity(a);
  };
  const act = (g, name, opts) => g.userData.actor?.play(name, opts);

  // 主角：固拉多在左（大地那側）、蓋歐卡在右（海那側），面向棋盤
  const legends = {
    red: figure('groudon', 7.6, 0xff5a14, true, new THREE.Vector3(0.6, 0, 0.8)),
    blue: figure('kyogre', 8.4, 0x2ab0ff, true, new THREE.Vector3(-0.6, 0, 0.8)),
  };
  const LEG_POS = { red: new THREE.Vector3(-5.6, 4.1, -7.6), blue: new THREE.Vector3(5.7, 3.8, -7.6) };
  legends.blue.userData.body.material.map = silhouetteTexture('kyogre', false); // 蓋歐卡面向左（棋盤）

  // 光柱
  const pillarMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color() }, uA: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uA; uniform float uT;
      void main(){ float fade = pow(1.0 - vUv.y, 1.6); float band = 0.6 + 0.4 * sin(vUv.y * 40.0 - uT * 12.0);
        gl_FragColor = vec4(uColor * (1.5 + band), fade * uA * (0.55 + 0.45 * band)); }`,
  });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.6, 14, 32, 1, true), pillarMat);
  pillar.geometry.translate(0, 7, 0);
  pillar.visible = false;
  scene.add(pillar);

  // 沿著棋盤邊跑的光點
  const runners = [0, 1].map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    s.scale.setScalar(1.4); s.visible = false; scene.add(s); return s;
  });
  /** 棋盤外框上的周長參數 u（0..32）→ 座標；從 A1 角開始順時針 */
  const perimeter = u => {
    u = ((u % 32) + 32) % 32;
    const e = 4.15;
    if (u < 8) return new THREE.Vector3(-e + (u / 8) * 2 * e, 0.15, -e);
    if (u < 16) return new THREE.Vector3(e, 0.15, -e + ((u - 8) / 8) * 2 * e);
    if (u < 24) return new THREE.Vector3(e - ((u - 16) / 8) * 2 * e, 0.15, e);
    return new THREE.Vector3(-e, 0.15, e - ((u - 24) / 8) * 2 * e);
  };
  const CORNER_U = { 0: 0, 7: 8, 63: 16, 56: 24 };

  let t = 0;
  const allies = new Map();
  /** 同陣營寶可夢的演員（每隻固定在自己的角落，面向棋盤中央；剪影原本面向左，在右半邊要翻轉） */
  function allyFigure(id, cornerIdx, side) {
    const corner = board.cellCenter(cornerIdx, 0), flip = corner.x < 0;
    let g = allies.get(id + flip);
    if (!g) {
      const out = new THREE.Vector3(Math.sign(corner.x), 0, Math.sign(corner.z));
      g = figure(id, 3.4, (side === RED ? TEAM.red : TEAM.blue).color, flip, out.negate());
      allies.set(id + flip, g);
    }
    return g;
  }

  return {
    /**
     * 暖機：把兩隻神獸和 8 隻同陣營寶可夢都先在幕後畫一次（半透明＋不透明兩種狀態、連陰影），
     * 讓著色器編譯和貼圖上傳在標題畫面時就做完。不然每一隻第一次登場那一格會卡 0.4～1.4 秒。
     */
    async warm() {
      const figs = [legends.red, legends.blue];
      for (const [c, pair] of Object.entries(ALLIES)) {
        figs.push(allyFigure(pair.red, +c, RED), allyFigure(pair.blue, +c, BLUE));
      }
      await Promise.all(['groudon', 'kyogre', ...Object.values(ALLIES).flatMap(p => [p.red, p.blue])].map(id => loadModel(id).catch(() => null)));
      await new Promise(r => setTimeout(r, 0)); // 讓 figure() 把載好的模型掛上去
      const r = stage.renderer, cam = stage.camera;
      const vis = figs.map(g => g.visible), pos = figs.map(g => g.position.clone());
      // （關掉視錐剔除改在 renderEach 裡逐一處理，平常的畫面照樣剔除）
      figs.forEach(g => { g.visible = true; g.position.set(0, -300, 0); g.userData.body.visible = !g.userData.actor; setOpacity(g, 0.5); }); // 藏在海面下很深的地方畫，玩家看不到
      try {
        // 半透明（淡入淡出中）和不透明（站好）是兩組不同的著色器，兩組都要非同步編譯；
        // 以前只編了半透明那組，不透明那組在畫的時候同步編譯，每隻卡 0.5～1.6 秒
        for (const a of [0.5, 1]) { figs.forEach(g => setOpacity(g, a)); await Promise.all(figs.map(g => stage.compileAsync(g))); }
        figs.forEach(g => { g.visible = false; });
        await uploadTextures(r, figs);
        await renderEach(stage, figs, [g => setOpacity(g, 0.5), g => setOpacity(g, 1)]); // 一隻一隻畫，中間讓出主執行緒
      } finally {
        figs.forEach((g, i) => { setOpacity(g, 0); g.visible = vis[i]; g.position.copy(pos[i]); });
      }
    },
    /** 結局用：神獸從地底／海裡升起並留在場上（直到 dismiss），回傳時已經站好 */
    async rise(side, ms = 1100) {
      const key = side === RED ? 'red' : 'blue', g = legends[key], pos = LEG_POS[key];
      const from = pos.clone(); from.y -= 10;
      g.visible = true; g.position.copy(from); g.scale.setScalar(1);
      act(g, 'Appear');
      await tween(ms, k => { g.position.lerpVectors(from, pos, k); setOpacity(g, Math.min(1, k * 1.4)); }, { ease: ease.outCubic });
      act(g, 'Idle', { loop: true });
    },
    /** 結局用：怒吼（叫聲＋模型發光脈動） */
    roar(side) {
      const key = side === RED ? 'red' : 'blue', g = legends[key];
      act(g, 'Roar');
      sfx(key === 'red' ? 'roar-groudon' : 'roar-kyogre'); cry(key === 'red' ? 'groudon' : 'kyogre');
      return tween(1400, k => { g.userData.actor?.glow(1 + Math.sin(k * Math.PI) * 3); g.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.06); });
    },
    /** 收掉留在場上的神獸 */
    dismiss() { for (const g of Object.values(legends)) { setOpacity(g, 0); g.visible = false; g.scale.setScalar(1); g.userData.actor?.glow(1); } },
    /** 神獸登場的位置（給運鏡構圖用） */
    legendPos: key => LEG_POS[key].toArray(),
    /** 佔角：角落光柱＋光沿著四邊跑一圈＋佔角音效 */
    async cornerFlare(cornerIdx, side) {
      const team = side === RED ? TEAM.red : TEAM.blue;
      sfx('corner');
      duck(3.5);
      const at = board.cellCenter(cornerIdx, 0);
      pillar.position.copy(at); pillar.visible = true;
      pillarMat.uniforms.uColor.value.set(team.color);
      fx.ring(at, team.color, { to: 4, ms: 900 });
      fx.ring(at, 0xffe08a, { to: 2.5, ms: 700 });
      fx.emit({ at, count: 60, palette: 'gold', speed: 4, up: 6, life: 1.2, size: 0.25, gravity: 5 });
      stage.shake(0.2);
      stage.flashSky(team.sky, 800);
      const u0 = CORNER_U[cornerIdx];
      runners.forEach(r => { r.visible = true; r.material.color.set(team.color); });
      const run = tween(1100, k => {
        runners[0].position.copy(perimeter(u0 + k * 16));
        runners[1].position.copy(perimeter(u0 - k * 16));
        if (Math.random() < 0.7) for (const r of runners) fx.emit({ at: r.position, count: 2, palette: team.palette, speed: 0.5, up: 1, life: 0.5, size: 0.22, gravity: 1 });
      }, { ease: ease.inOutCubic }).then(() => runners.forEach(r => { r.visible = false; }));
      await tween(1300, k => { pillarMat.uniforms.uA.value = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85; pillar.scale.set(1 + k * 0.5, Math.min(1, k * 4), 1 + k * 0.5); });
      pillar.visible = false;
      await run;
    },

    /** 固拉多／蓋歐卡登場 */
    async summonLegend(side, { short = false } = {}) {
      const key = side === RED ? 'red' : 'blue', team = TEAM[key], g = legends[key], pos = LEG_POS[key];
      const rise = short ? 320 : 650, hold = short ? 350 : 1000, sink = short ? 300 : 550;
      duck(short ? 1.5 : 3);
      g.visible = true;
      const from = pos.clone(); from.y -= 9;
      g.position.copy(from);
      stage.flashSky(team.sky, rise + hold);
      // 從地底裂縫／海面衝出
      const base = new THREE.Vector3(pos.x * 0.8, -0.5, pos.z + 2);
      fx.emit({ at: base, count: 90, palette: team.palette, speed: 4, up: 9, life: 1.3, size: 0.45, gravity: 9, radius: 2 });
      if (key === 'blue') stage.surge(1.0, rise + hold + sink);
      act(g, 'Appear');
      await tween(rise, k => { g.position.lerpVectors(from, pos, k); setOpacity(g, Math.min(1, k * 1.5)); }, { ease: ease.outBack });
      act(g, 'Roar');
      // 怒吼
      sfx(key === 'red' ? 'roar-groudon' : 'roar-kyogre');
      cry(key === 'red' ? 'groudon' : 'kyogre'); // 疊上牠自己的叫聲
      stage.shake(short ? 0.2 : 0.35);
      const s0 = g.userData.size;
      tween(500, k => { const p = 1 + Math.sin(k * Math.PI) * 0.08; g.scale.setScalar(p); g.userData.actor?.glow(1 + Math.sin(k * Math.PI) * 2); });
      if (key === 'red') {
        // 噴發岩漿：從固拉多腳邊與棋盤左側噴起，火星落到棋盤上
        for (let i = 0; i < (short ? 2 : 5); i++) {
          setTimeout(() => fx.emit({ at: new THREE.Vector3(-5 - Math.random() * 3, 0, -3 + Math.random() * 6), count: 40, palette: 'lava', speed: 2, up: 12, life: 1.6, size: 0.4, gravity: 10, radius: 0.5 }), i * 160);
        }
        if (!short) for (let i = 0; i < 6; i++) setTimeout(() => fx.emit({ at: new THREE.Vector3(Math.random() * 8 - 4, 7, Math.random() * 8 - 4), count: 20, palette: 'lava', speed: 0.6, up: -1, life: 1.6, size: 0.22, gravity: 3, radius: 3 }), 300 + i * 130);
      } else {
        // 海嘯：一道水牆從右往左掃過棋盤，接著下雨
        const wave = short ? 4 : 9;
        for (let i = 0; i < wave; i++) {
          setTimeout(() => {
            for (let z = -4; z <= 4; z += 1.2) fx.emit({ at: new THREE.Vector3(6, 0.3 + Math.random(), z), count: 6, palette: 'water', speed: 0, up: 3, life: 1.2, size: 0.4, gravity: 5, radius: 0.4, vx: -9 });
          }, i * 70);
        }
        if (!short) for (let i = 0; i < 10; i++) setTimeout(() => fx.emit({ at: new THREE.Vector3(Math.random() * 10 - 5, 8, Math.random() * 10 - 5), count: 25, palette: 'water', speed: 0.2, up: -6, life: 1.2, size: 0.12, gravity: 10, radius: 4 }), 250 + i * 110);
      }
      await wait(hold);
      act(g, 'Exit');
      await tween(sink, k => { g.position.lerpVectors(pos, from, k * k); setOpacity(g, 1 - k); });
      g.visible = false;
    },

    /** 佔角時同陣營寶可夢登場並放招 */
    async summonAlly(id, cornerIdx, side) {
      const team = side === RED ? TEAM.red : TEAM.blue;
      const corner = board.cellCenter(cornerIdx, 0);
      const out = new THREE.Vector3(Math.sign(corner.x), 0, Math.sign(corner.z));
      const home = corner.clone().addScaledVector(out, -0.9); home.y = 2.0;
      const inward = corner.clone().addScaledVector(out, -2.4); inward.y = 1.3;
      const g = allyFigure(id, cornerIdx, side);
      await loadModel(id); // 等 3D 模型到位才登場，不再先閃一個平面剪影
      if (g.userData.actor) g.userData.body.visible = false;
      act(g, 'Appear');
      cry(id); // 一出現就叫
      g.visible = true; g.position.copy(home);
      const s0 = g.userData.size;
      await tween(500, k => { setOpacity(g, k); g.scale.setScalar(0.3 + 0.7 * k); }, { ease: ease.outBack });
      sfx(`ally-${id}`);
      act(g, 'Attack');
      const p = g.position;
      const lunge = async (ms = 260) => {
        await tween(ms, k => p.lerpVectors(home, inward, k), { ease: ease.inCubic });
        await tween(ms * 1.4, k => p.lerpVectors(inward, home, k), { ease: ease.outCubic });
      };
      const at = corner.clone();
      switch (id) {
        case 'camerupt':
          for (let i = 0; i < 4; i++) setTimeout(() => fx.emit({ at: new THREE.Vector3(p.x + (i % 2 ? 0.5 : -0.4), p.y + 1.1, p.z), count: 30, palette: 'lava', speed: 1.5, up: 8, life: 1.4, size: 0.35, gravity: 9 }), i * 150);
          stage.shake(0.25); await wait(900); break;
        case 'torkoal':
          for (let i = 0; i < 6; i++) setTimeout(() => fx.emit({ at: new THREE.Vector3(p.x, p.y + 0.9, p.z), count: 18, palette: 'smoke', speed: 1.2, up: 3, life: 1.8, size: 0.7, gravity: -0.5 }), i * 110);
          fx.emit({ at, count: 30, palette: 'lava', speed: 3, up: 2, life: 0.9, size: 0.3 });
          await wait(1000); break;
        case 'blaziken':
          await lunge(220);
          fx.emit({ at, count: 70, palette: 'lava', speed: 5, up: 3, life: 0.9, size: 0.35 });
          fx.ring(at, 0xff7a20, { to: 3, ms: 500 }); stage.shake(0.3);
          await wait(400); break;
        case 'aggron':
          await lunge(300);
          fx.emit({ at, count: 30, palette: 'rock', speed: 4, up: 5, life: 1.1, size: 0.35, gravity: 12 });
          fx.emit({ at, count: 40, palette: 'gold', speed: 5, up: 3, life: 0.6, size: 0.2 });
          stage.shake(0.4); await wait(500); break;
        case 'sharpedo':
          await lunge(200);
          fx.emit({ at, count: 60, palette: 'water', speed: 3, up: 5, life: 0.9, size: 0.25, gravity: 11 });
          fx.ring(at, 0x40c8ff, { to: 2.5, ms: 500 }); stage.shake(0.2);
          await wait(400); break;
        case 'wailord':
          await tween(420, k => { p.y = home.y + Math.sin(k * Math.PI) * 3.5; }, { ease: ease.inOutCubic });
          fx.emit({ at, count: 120, palette: 'water', speed: 5, up: 7, life: 1.3, size: 0.35, gravity: 12, radius: 1 });
          fx.ring(at, 0x40c8ff, { to: 6, ms: 900 }); fx.ring(at, 0xbff4ff, { to: 4, ms: 800 });
          stage.shake(0.5); stage.surge(0.8, 1200); await wait(700); break;
        case 'swampert':
          for (let i = 0; i < 8; i++) setTimeout(() => fx.emit({ at: corner.clone().addScaledVector(out, -i * 0.9), count: 25, palette: 'mud', speed: 2, up: 2.5, life: 1.0, size: 0.35, gravity: 6 }), i * 70);
          stage.shake(0.25); await wait(900); break;
        case 'milotic':
          for (let i = 0; i < 3; i++) setTimeout(() => fx.ring(at, [0x40d8ff, 0xff9ad8, 0xfff08a][i], { to: 3 + i, ms: 900 }), i * 180);
          fx.emit({ at: new THREE.Vector3(at.x, 1.5, at.z), count: 70, palette: 'rainbow', speed: 2.5, up: 1, life: 1.4, size: 0.25, gravity: -0.5, radius: 0.8 });
          await wait(1000); break;
        default: await wait(600);
      }
      // 放完招在角落多站一會兒、歡呼，讓玩家看清楚牠的模型
      act(g, 'Cheer') || act(g, 'Idle', { loop: true });
      await wait(1500);
      act(g, 'Exit');
      await tween(500, k => { setOpacity(g, 1 - k); g.scale.setScalar(1 - 0.6 * k); });
      g.scale.setScalar(1);
      g.visible = false;
    },

    update(dt) { t += dt; pillarMat.uniforms.uT.value = t; for (const a of actors) if (a.group.parent?.visible) a.update(dt); }, // 藏起來的不用算骨架動畫
  };
}
