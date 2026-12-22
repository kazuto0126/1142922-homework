// 開場運鏡（約 9.2 秒，點擊可略過）。參考格鬥遊戲對戰開場與電影運鏡：
//  0. 破雲：從雲層上方高速俯衝，穿雲而出（放射模糊＋集中線），速度急煞進入定場
//  1. 空拍定場：寬銀幕黑邊滑入，逆光遠望整座終結谷，慢慢推進
//  2. 瀑布俯衝：白閃硬切，貼著瀑布面加速墜到谷底（速度漸變）
//  3. 甩鏡（whip pan）到左側石像：從峽谷對岸半空低角度仰望，石像雙眼亮紫光
//  4. 甩鏡到右側石像：雙眼亮橘光
//  5. 螺旋上升：紫、橘兩道查克拉與鏡頭一起繞著懸浮石台盤旋而上，穿過漂浮碎岩
//  6. 滑動變焦（dolly zoom）鎖定：拉高、背景扭曲後猛衝回棋盤上空，衝擊幀＋「對決」字卡，黑邊退場
// 短版（short，約 6 秒，一鍵展示用）：跳過 3、4 兩尊石像，其他鏡頭快四分之一。
import * as THREE from 'three';
import { tween, ease, wait } from '../stage/tween.js';
import { softDot } from '../stage/textures.js';
import { BOARD_Y } from '../stage/board.js';
import { STATUE_X, STATUE_BASE_Y, STATUE_Z as STATUE_ZL, RIVER_Y as RIVER_L, FALL_Z as FALL_L, VALLEY_Y, VALLEY_Z } from '../stage/valley.js';

export const OPENING_MS = 10100;

// 峽谷的世界座標（valley.js 的區域座標加上整體位移）
const RIVER = RIVER_L + VALLEY_Y, FALL_Z = FALL_L + VALLEY_Z, FALL_TOP = 4.75 + VALLEY_Y;
const SZ = STATUE_ZL + VALLEY_Z, HEAD = STATUE_BASE_Y + VALLEY_Y + 26;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerpV = (a, b, k, out) => out.copy(a).lerp(b, k);
const speedRamp = (k) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2);   // 慢→極快→慢

/** 畫面上的寬銀幕黑邊、白閃與字卡（只在開場時存在） */
function overlay() {
  const root = document.createElement('div');
  root.className = 'op-layer';
  root.innerHTML = '<div class="op-cloud"></div><div class="op-bar top"></div><div class="op-bar bottom"></div><div class="op-flash"></div>';
  document.body.appendChild(root);
  requestAnimationFrame(() => root.classList.add('on'));
  const flashEl = root.querySelector('.op-flash'), cloudEl = root.querySelector('.op-cloud');
  return {
    cloud(k) { cloudEl.style.opacity = String(Math.max(0, 1 - k * 1.25)); cloudEl.style.transform = `scale(${1 + k * 2.2})`; },
    flash(ms = 160) { flashEl.style.transition = 'none'; flashEl.style.opacity = '1'; requestAnimationFrame(() => { flashEl.style.transition = `opacity ${ms}ms ease-out`; flashEl.style.opacity = '0'; }); },
    stamp(text, side) {
      const el = document.createElement('div');
      el.className = `op-stamp ${side}`; el.textContent = text;
      root.appendChild(el);
      setTimeout(() => el.remove(), 1600);
    },
    async close() { root.classList.remove('on'); await wait(420); root.remove(); },
  };
}

/** 變形鏡頭式的橫向光芒（石像雙眼亮起時） */
export function anamorphic(scene, at, color) {
  const g = new THREE.Group();
  const mk = (sx, sy, op) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(128), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false, toneMapped: false }));
    m.scale.set(sx, sy, 1); g.add(m); return m;
  };
  const streak = mk(46, 0.9, 0.9), streak2 = mk(26, 0.35, 1), core = mk(6, 6, 0.9);
  g.position.copy(at); g.renderOrder = 998;
  scene.add(g);
  tween(900, (k) => {
    const a = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
    streak.material.opacity = 0.9 * a; streak2.material.opacity = a; core.material.opacity = 0.9 * a;
    streak.scale.x = 46 * (0.6 + 0.6 * k); core.scale.setScalar(6 * (0.6 + 0.5 * a));
  }).then(() => { scene.remove(g); g.children.forEach((m) => m.material.dispose()); });
}

export async function playOpening(stage, { valley, particles, placeFx, short = false } = {}) {
  const cam = stage.camera, ctl = stage.controls, grade = stage.grade.uniforms;
  stage.freeCamera(true);
  ctl.enabled = false;
  stage.camLock = true;
  let skipped = false, onSkip;
  const skipP = new Promise((res) => { onSkip = res; });
  const skip = () => { skipped = true; onSkip(); };
  window.addEventListener('pointerdown', skip, { once: true });
  const ui = overlay();

  const P = new THREE.Vector3(), T = new THREE.Vector3();
  const look = () => { cam.position.copy(P); ctl.target.copy(T); cam.lookAt(T); };
  /** 一個鏡頭：ms 毫秒內每幀呼叫 fn(k)；略過時立刻結束 */
  const pace = short ? 0.8 : 1;
  const shot = (ms, fn, opts) => Promise.race([tween(ms * pace, (k, raw) => { if (!skipped) { fn(k, raw); look(); } }, opts), skipP]);

  try {
    // 0) 破雲俯衝：從高空雲層上方猛衝下來，穿出雲層的瞬間急煞
    grade.uLineTint.value.setRGB(1, 1, 1);
    await shot(900, (k) => {
      lerpV(V(34, 110, 170), V(18, 30, 80), k, P);
      lerpV(V(0, -10, -40), V(0, -4, -40), k, T);
      ui.cloud(k);
      grade.uZoom.value = 1.4 * (1 - k * k); grade.uLines.value = 0.9 * (1 - k);
      stage.lens.fov = 1.35 - 0.35 * k;
      stage.lens.roll = 0.18 * (1 - k);
    }, { ease: (x) => 1 - (1 - x) ** 3 });
    grade.uZoom.value = 0; grade.uLines.value = 0; ui.cloud(1);
    if (skipped) throw 0;

    // 1) 空拍定場（逆光：太陽在瀑布後方）
    stage.lens.fov = 1.0;
    await shot(1700, (k) => {
      lerpV(V(18, 30, 80), V(9, 21, 50), k, P);
      lerpV(V(0, -4, -40), V(0, -9, -52), k, T);
      stage.lens.roll = 0.07 * (1 - k) + 0.015;
    }, { ease: ease.inOutCubic ?? ((x) => x) });
    if (skipped) throw 0;

    // 2) 白閃硬切 → 貼著瀑布俯衝到谷底
    ui.flash(180);
    await shot(1500, (k) => {
      const s = speedRamp(k);
      lerpV(V(2.6, FALL_TOP + 7, FALL_Z + 13), V(1.4, RIVER + 1.4, FALL_Z + 16), s, P);
      lerpV(V(0, FALL_TOP + 1, FALL_Z), V(0, RIVER + 0.6, FALL_Z), s, T);
      stage.lens.fov = 1.12 + 0.2 * Math.sin(k * Math.PI);
      stage.lens.roll = -0.05 * Math.sin(k * Math.PI);
      const sp = Math.pow(Math.sin(k * Math.PI), 2);       // 速度最快的時候線最密
      grade.uZoomC.value.set(0.5, 0.42); grade.uZoom.value = sp * 1.2; grade.uLines.value = sp * 0.75;
    });
    grade.uZoom.value = 0; grade.uLines.value = 0; grade.uZoomC.value.set(0.5, 0.5);
    if (skipped) throw 0;
    stage.shake(0.12);

    if (!short) {
      // 3) 甩鏡到左側石像（佐助陣營）：從對岸半空仰拍
      const headL = V(-STATUE_X, HEAD, SZ), headR = V(STATUE_X, HEAD, SZ);
      const fromT = T.clone();
      let stampedL = false;
      await shot(1300, (k, raw) => {
        const w = Math.min(1, raw / 0.17), wk = ease.outCubic ? ease.outCubic(w) : w;
        lerpV(V(5, RIVER + 15, SZ + 19), V(7.5, RIVER + 13.5, SZ + 15), raw, P);   // 從峽谷對岸半空仰拍（太低會被崖緣擋住）
        lerpV(fromT, headL, wk, T);
        grade.uChroma.value = Math.sin(w * Math.PI) * 1.6;
        stage.lens.roll = 0.12 * Math.sin(w * Math.PI) + 0.04 * raw;
        stage.lens.fov = 1.05 - 0.12 * raw;                 // 慢慢推近石像的臉
        if (!stampedL && raw > 0.2) { stampedL = true; valley?.glowEyes('left', 1); anamorphic(stage.scene, headL.clone().add(V(0, 1.2, 1.5)), 0x9a7cff); stage.flashSky(0x6a4cff, 500); stage.shake(0.06); particles?.burst({ at: headL.clone().add(V(0, 1, 2)), count: 160, speed: 7, up: 0.3, color: 0xd6ccff, color2: 0x7a5cff, size: 1.3, life: 0.9, drag: 0.2, gravity: 0 }); }
      });
      if (skipped) throw 0;

      // 4) 甩鏡到右側石像（鳴人陣營）
      const fromP = P.clone(), fromT2 = T.clone();
      let stampedR = false;
      await shot(1300, (k, raw) => {
        const w = Math.min(1, raw / 0.2), wk = ease.outCubic ? ease.outCubic(w) : w;
        lerpV(fromP, V(-7.5, RIVER + 13.5, SZ + 15), wk, P);
        P.x -= 0.8 * raw; P.z -= 1.2 * raw;
        lerpV(fromT2, headR, wk, T);
        grade.uChroma.value = Math.sin(w * Math.PI) * 1.6;
        stage.lens.roll = -0.12 * Math.sin(w * Math.PI) - 0.04 * raw;
        stage.lens.fov = 1.0 - 0.1 * raw;
        if (!stampedR && raw > 0.22) { stampedR = true; valley?.glowEyes('right', 1); anamorphic(stage.scene, headR.clone().add(V(0, 1.2, 1.5)), 0xff9a3a); stage.flashSky(0xff7a20, 500); stage.shake(0.06); particles?.burst({ at: headR.clone().add(V(0, 1, 2)), count: 160, speed: 7, up: 0.3, color: 0xffe2b8, color2: 0xff7a1a, size: 1.3, life: 0.9, drag: 0.2, gravity: 0 }); }
      });
      if (skipped) throw 0;
      grade.uChroma.value = 0;
    }

    // 5) 螺旋上升：從谷底繞著懸浮石台盤旋而上
    const sP = P.clone(), sT = T.clone();
    await shot(2000, (k) => {
      const s = k * k * (3 - 2 * k);
      const a = Math.PI * 1.15 + s * Math.PI * 0.85, r = 18 - s * 3;
      const y = THREE.MathUtils.lerp(RIVER + 3, 5, Math.pow(s, 0.85));
      const orbit = V(Math.sin(a) * r, y, Math.cos(a) * r);
      lerpV(sP, orbit, Math.min(1, k * 3.5), P);           // 從上一個鏡頭的位置接進螺旋
      const tgt = V(0, Math.min(0.5, y * 0.4 + 1), 0);
      lerpV(sT, tgt, Math.min(1, k * 2.5), T);
      stage.lens.fov = 1.2 + 0.08 * Math.sin(k * Math.PI);
      stage.lens.roll = 0.1 * Math.sin(k * Math.PI);
      // 兩道查克拉（紫、橘）在鏡頭前方互相纏繞著往上竄
      for (let j = 0; j < 2; j++) {
        const b = a + 0.55 + j * Math.PI + k * 9, rr = 7.5 + Math.sin(k * 7 + j) * 0.8;
        particles?.burst({ at: V(Math.sin(b) * rr, y + 1.5 + k * 3, Math.cos(b) * rr), count: 10, speed: 0.5, spread: 0.7, color: j ? 0xffd2a0 : 0xd8ceff, color2: j ? 0xff7a1a : 0x7a5cff, size: 0.7, life: 0.8, drag: 0.4, gravity: -0.6 });
      }
      grade.uLines.value = 0.3 * Math.sin(k * Math.PI); grade.uLineTint.value.setRGB(1, 0.95, 1);
    });
    grade.uLines.value = 0;
    if (skipped) throw 0;

    // 6) 滑動變焦：往後上方拉、同時拉長焦段（背景被壓扁扭曲），然後猛衝回棋盤上空
    const cP = P.clone(), cT = T.clone();
    await shot(620, (k) => {
      lerpV(cP, V(0, 13, 26), k, P);
      lerpV(cT, stage.home.target, k, T);
      stage.lens.fov = 1.2 - 0.5 * k;
      stage.lens.roll *= 0.8;
    }, { ease: ease.outCubic });
    if (skipped) throw 0;
    const dP = P.clone();
    await shot(340, (k) => {
      lerpV(dP, stage.home.pos, k, P);
      T.copy(stage.home.target);
      stage.lens.fov = 0.7 + 0.3 * k;
      stage.lens.roll = 0;
      grade.uZoomC.value.set(0.5, 0.36); grade.uZoom.value = 1.6 * k; grade.uLines.value = 0.8 * k;
    }, { ease: (x) => x * x * x });
    if (skipped) throw 0;
    // 衝擊幀：反相閃一下、大震、天空閃光、「對決」字卡
    stage.shake(0.38); stage.flashSky(0xffffff, 500);
    ui.stamp('對決', 'c');
    // 棋盤炸開一圈查克拉衝擊波，紫橘火花往四周噴
    const center = V(0, BOARD_Y, 0);
    placeFx?.shockRing(center, 13, 900, 0xffffff, 0x8f7cff, 14);
    placeFx?.shockRing(center, 9, 700, 0xffffff, 0xff8a1f, -18, 0.04);
    particles?.burst({ at: center.clone().setY(BOARD_Y + 0.3), count: 160, speed: 9, up: 0.25, color: 0xd8ceff, color2: 0x7a5cff, size: 0.14, life: 0.9, drag: 0.15, gravity: 2, flat: true });
    particles?.burst({ at: center.clone().setY(BOARD_Y + 0.3), count: 160, speed: 9, up: 0.25, color: 0xffd8b0, color2: 0xff7a1a, size: 0.14, life: 0.9, drag: 0.15, gravity: 2, flat: true });
    tween(500, (k) => { grade.uZoom.value = 1.6 * (1 - k); grade.uLines.value = 0.8 * (1 - k); });
    grade.uImpactTint.value.setRGB(1, 1, 1);
    await Promise.race([tween(320, (k) => { grade.uImpact.value = (1 - k) * (1 - k); }), skipP]);
    grade.uImpact.value = 0;
  } catch { /* 略過 */ }

  window.removeEventListener('pointerdown', skip);
  ui.cloud(1);
  grade.uChroma.value = 0; grade.uImpact.value = 0;
  if (skipped) { grade.uZoom.value = 0; grade.uLines.value = 0; }
  grade.uZoomC.value.set(0.5, 0.5);
  stage.lens.roll = 0;
  if (skipped) {
    const fp = cam.position.clone(), ft = ctl.target.clone(), ff = stage.lens.fov;
    await tween(450, (k) => { cam.position.lerpVectors(fp, stage.home.pos, k); ctl.target.lerpVectors(ft, stage.home.target, k); cam.lookAt(ctl.target); stage.lens.fov = ff + (1 - ff) * k; });
  }
  stage.lens.fov = 1;
  cam.position.copy(stage.home.pos); ctl.target.copy(stage.home.target);
  ui.close();
  stage.freeCamera(false);
  ctl.enabled = true; ctl.update();
  stage.camLock = false;
}
