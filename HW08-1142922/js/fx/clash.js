// 終局對決：鳴人側在棋盤右邊搓出超大螺旋丸，佐助側從雲端召來藍紫色的雷電麒麟，兩者在棋盤上空正面相撞、拉鋸；
// 交界依雙方目數比例推移，勝方吞沒敗方、炸出一顆光球。接著超級運鏡：從撞擊點高速倒退升空俯瞰整座峽谷，
// 再俯衝回棋盤正上方，看光流逐格點亮雙方的目數。之後由 verdict 在畫面中央打出「勝利／敗北」。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';
import { softDot } from '../stage/textures.js';
import { createCameraRig } from './camrig.js';
import { createKirin } from './kirin.js';
import { rasenCoreMat, rasenShellMat, windRingMat, intakeStream } from './ultimates.js';

export function createClash({ stage, board, particles, placeFx, valley }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const tileGeo = new THREE.PlaneGeometry(1, 1); tileGeo.rotateX(-Math.PI / 2);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  /** 超大螺旋丸（沿用提子大招的材質） */
  function makeRasengan(R) {
    const g = new THREE.Group();
    const sphere = new THREE.SphereGeometry(1, 64, 40), plane = new THREE.PlaneGeometry(1, 1);
    const core = new THREE.Mesh(sphere, rasenCoreMat()), shell = new THREE.Mesh(sphere, rasenShellMat());
    shell.scale.setScalar(1.28);
    const rings = [0, 1, 2].map((k) => { const m = new THREE.Mesh(plane, windRingMat()); m.scale.setScalar(3.4 + k * 0.5); m.rotation.set(Math.PI / 2 + (k - 1) * 0.55, k * 0.9, 0); g.add(m); return m; });
    const intake = intakeStream(1000);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(128), color: 0x3f9dff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    halo.scale.setScalar(5.5);
    const light = stage.borrowLight(g, { color: 0x5fb8ff, distance: R * 18, decay: 1.8 });   // 借常駐的燈
    g.add(core, shell, intake, halo);
    const mats = [core.material, shell.material, ...rings.map((m) => m.material)];
    const st = { spin: 0, rate: 2, k: 0 };
    return {
      g, st, R,
      update(dt, t) {
        st.spin += dt * st.rate;
        core.material.uniforms.uTime.value = shell.material.uniforms.uTime.value = intake.material.uniforms.uTime.value = t;
        core.material.uniforms.uSpin.value = st.spin; shell.material.uniforms.uSpin.value = st.spin * 1.3;
        rings.forEach((m, j) => { m.material.uniforms.uSpin.value = st.spin * (0.8 + j * 0.25); m.rotation.z += dt * st.rate * (j % 2 ? -0.6 : 0.8); });
        core.rotation.y += dt * st.rate * 0.7; shell.rotation.y -= dt * st.rate * 0.4;
        for (const m of mats) m.uniforms.uK.value = st.k;
        halo.material.opacity = st.k * 0.6; light.intensity = 90 * st.k;
        intake.material.uniforms.uR.value = 1;
      },
      intake,
      dispose() { light.release(); group.remove(g); for (const m of mats) m.dispose(); intake.material.dispose(); intake.geometry.dispose(); halo.material.dispose(); sphere.dispose(); plane.dispose(); },
    };
  }

  /**
   * score: { black, white }（白含貼目）、owner: Int8Array（1 黑 / -1 白 / 0）。
   */
  async function play(score, owner) {
    const winner = score.black > score.white ? BLACK : 'white', blackWins = winner === BLACK;
    const ratio = score.black / (score.black + score.white);
    const H = board.half, cell = board.cell, Y = BOARD_Y + 4.6;
    const grade = stage.grade.uniforms;
    const meet = (ratio - 0.5) * H * 1.4;            // 最後的交界點（黑多就往右推）
    const rig = createCameraRig(stage, { force: true });
    const fxOff = [];

    // ---- 螺旋丸：棋盤右側上空 ----
    const ras = makeRasengan(cell * 2.1);
    const rasStart = V(H * 1.55, Y, -1.5);
    ras.g.position.copy(rasStart); ras.g.scale.setScalar(0.01);
    group.add(ras.g);
    fxOff.push(stage.onFrame((dt, t) => ras.update(dt, t)));

    // ---- 麒麟：從左後方的雲端俯衝下來，頭停在交界點左側 ----
    const kirinPath = new THREE.CatmullRomCurve3([V(-70, 55, -70), V(-42, 34, -38), V(-22, Y + 9, -14), V(-10, Y + 2.5, -3), V(-cell * 2.6, Y, 0)], false, 'catmullrom', 0.5);
    const kirin = createKirin(stage.scene, kirinPath, { size: cell * 1.1, bodyLen: 0.42, borrowLight: stage.borrowLight });
    kirin.state.u = 0; kirin.state.k = 0;
    fxOff.push(stage.onFrame((dt, t) => kirin.update(dt, t)));

    try {
      // 1) 搓螺旋丸：鏡頭繞著它的側前方慢慢轉（1.8 秒）
      stage.setSkyDark?.(0.5);
      const side = (raw) => { const a = 0.9 - raw * 0.5, r = 9 + ras.R * 2; return V(rasStart.x + Math.sin(a) * r * 0.6, Y + 0.8, rasStart.z + Math.cos(a) * r); };
      rig.move(side(0), rasStart, 700, ease.inOutCubic).then(() => rig.move(side, rasStart, 1100, ease.linear));
      ras.intake.material.uniforms.uK.value = 1;
      await tween(1800, (u) => {
        ras.st.k = Math.min(1, u * 1.5); ras.st.rate = 2 + u * u * 26;
        ras.g.scale.setScalar(ras.R * (0.05 + 0.95 * ease.outCubic(u)) * (1 + Math.sin(u * 40) * 0.04 * (1 - u)));
      });
      tween(300, (u) => { ras.intake.material.uniforms.uK.value = 1 - u; });

      // 2) 召喚麒麟：紫色雷光劈下，甩鏡到左上方看麒麟從雲裡竄下來（1.9 秒）
      stage.flashSky(0x7a66ff, 700); stage.lightning(1);
      grade.uLineTint.value.setRGB(0.85, 0.85, 1);
      const headPos = () => kirin.head.position.clone();
      rig.move(V(4, Y + 1.5, 13), headPos, 600, ease.outCubic, (k) => {
        stage.lens.roll = 0.14 * Math.sin(k * Math.PI); grade.uChroma.value = 1.3 * Math.sin(k * Math.PI); stage.lens.fov = 1 + 0.2 * k;
      }).then(() => rig.move(V(2, Y + 0.6, 15), headPos, 1300, ease.linear, () => { grade.uChroma.value = 0; }));
      await tween(1900, (u) => { kirin.state.k = Math.min(1, u * 3); kirin.state.u = 0.88 * ease.inOutCubic(u); });
      stage.flashSky(0x7a66ff, 400);

      // 3) 衝刺：兩者往交界點衝，側面廣角、集中線越來越密（0.7 秒）
      const hit = V(meet, Y, 0);
      const rasFrom = ras.g.position.clone(), rasTo = hit.clone().add(V(ras.R * 0.9, 0, 0));
      rig.move(V(meet, Y - 0.2, 16), hit, 700, ease.inCubic, (k) => {
        const [sx, sy] = rig.screen(hit); grade.uZoomC.value.set(sx, sy);
        grade.uLines.value = 0.9 * k; grade.uZoom.value = 1.3 * k; stage.lens.fov = 1.2 - 0.15 * k; stage.lens.roll *= 0.8;
      });
      const kFrom = kirin.state.u;
      // 麒麟路徑的終點＝頭撞上螺旋丸的位置（拉鋸時每幀跟著交界移動）
      const tip = kirinPath.points[kirinPath.points.length - 1];
      const setTip = (x) => { tip.set(x, Y, 0); kirinPath.updateArcLengths(); };
      setTip(meet - cell * 1.2);
      await tween(700, (u) => {
        ras.g.position.lerpVectors(rasFrom, rasTo, u);
        kirin.state.u = kFrom + (1 - kFrom) * u;
      }, { ease: ease.inCubic });

      // 4) 撞擊：反相衝擊幀兩下、大震、衝擊波
      stage.shake(0.45); stage.lightning(1); stage.flashSky(0xffffff, 700);
      grade.uImpactTint.value.setRGB(1, 1, 1);
      tween(480, (k) => { grade.uImpact.value = k < 0.2 ? 1 : k < 0.35 ? 0 : k < 0.5 ? 0.85 : 0; grade.uZoom.value = 1.8 * (1 - k); });
      placeFx.flashAt(hit, 0xffffff, 160, 1000);
      placeFx.shockRing(V(meet, 0, 0), H * 2.6, 1000, 0xffffff, 0x8f7cff, 12);
      placeFx.shockRing(V(meet, 0, 0), H * 1.8, 800, 0xffffff, 0xff8a1f, -16, 0.06);
      particles.burst({ at: hit, count: 300, speed: 11, up: 0.2, color: 0xffffff, color2: 0xa898ff, size: 0.22, life: 0.9, drag: 0.1, gravity: 1 });

      // 5) 拉鋸（2.4 秒）：鏡頭貼近繞著撞擊點轉，交界前後推擠，火花不斷
      ras.st.rate = 40; kirin.state.undulate = 1.6;
      const sparks = setInterval(() => {
        const at = V(ras.g.position.x - ras.R * 0.9, Y + (Math.random() - 0.5), (Math.random() - 0.5));
        particles.burst({ at, count: 40, speed: 7, up: 0.3, color: 0xffffff, color2: Math.random() < 0.5 ? 0x8f7cff : 0x6fd0ff, size: 0.14, life: 0.5, drag: 0.1, gravity: 2 });
      }, 90);
      const orbit = (raw) => { const a = -0.6 + raw * 1.3, r = 10 - raw * 2.5; return V(meet + Math.sin(a) * r, Y - 1 + raw * 2.2, Math.cos(a) * r); };
      rig.move(orbit, () => V(ras.g.position.x - ras.R * 0.9, Y, 0), 2400, ease.linear, (k, raw) => {
        stage.lens.roll = 0.1 * Math.sin(raw * Math.PI * 1.4); stage.lens.fov = 0.95 + 0.05 * Math.sin(raw * Math.PI);
        grade.uLines.value = 0.4 + 0.2 * Math.sin(raw * 31); grade.uChroma.value = 0.3 + 0.3 * Math.sin(raw * 47);
      });
      await tween(2400, (u) => {
        const wob = Math.sin(u * Math.PI * 6) * (1 - u) * cell * 1.2;
        const x = meet + wob;
        ras.g.position.x = x + ras.R * 0.9;
        setTip(x - cell * 1.2); kirin.state.u = 1;      // 頭頂著交界，身體在後面扭動
        stage.shake(0.05);
      });
      clearInterval(sparks);
      grade.uChroma.value = 0;

      // 6) 勝方吞沒敗方：炸出一顆光球
      const winCol = blackWins ? 0x8f7cff : 0x6fc8ff;
      if (blackWins) {
        // 麒麟貫穿螺旋丸：螺旋丸被撕成風、縮小消失
        await tween(450, (u) => { ras.st.k = 1 - u; ras.g.scale.setScalar(ras.R * (1 + u * 0.6)); setTip(meet - cell * 1.2 + u * ras.R * 2.2); }, { ease: ease.inCubic });
      } else {
        // 螺旋丸把麒麟的頭絞碎：雷電身體化成火花散掉
        await tween(450, (u) => {
          kirin.state.k = 1 - u; ras.g.position.x = meet + ras.R * 0.9 - u * ras.R * 1.5; ras.g.scale.setScalar(ras.R * (1 + u * 0.3));
          if (Math.random() < 0.6) particles.burst({ at: kirin.spine[Math.floor(Math.random() * 60)].clone(), count: 30, speed: 4, color: 0xd8e4ff, color2: 0x7a66ff, size: 0.2, life: 0.6, gravity: 0 });
        }, { ease: ease.inCubic });
      }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ color: winCol, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
      dome.position.copy(hit); group.add(dome);
      stage.shake(0.6); stage.flashSky(blackWins ? 0x9f8cff : 0x9fd8ff, 1400);
      valley?.glowEyes(blackWins ? 'left' : 'right', 1);
      tween(2200, (k) => { const e = ease.outCubic(k); dome.scale.setScalar(1 + e * 34); dome.material.opacity = 0.85 * (1 - k) ** 1.5; ras.st.k *= 0.9; kirin.state.k *= 0.9; })
        .then(() => { group.remove(dome); dome.geometry.dispose(); dome.material.dispose(); });
      placeFx.shockRing(V(meet, 0, 0), H * 4, 1500, 0xffffff, winCol, blackWins ? 0 : 14);

      // 7) 超級運鏡：從撞擊點高速倒退升空，俯瞰整座峽谷與炸開的光球，繞 100 度後俯衝回棋盤正上方
      grade.uLines.value = 0; grade.uZoomC.value.set(0.5, 0.5);
      const crane = (raw) => { const a = -0.3 + raw * 1.75, r = 14 + raw * 58; return V(Math.sin(a) * r, Y + 4 + raw * 52, Math.cos(a) * r); };
      await rig.move(crane, () => V(0, BOARD_Y, -6), 1700, ease.outCubic, (k, raw) => {
        grade.uZoom.value = 1.4 * (1 - raw); stage.lens.fov = 1.15 - 0.1 * raw; stage.lens.roll = 0.12 * Math.sin(raw * Math.PI);
      });
      await wait(250);
      const top = V(0, BOARD_Y + H * 2.6 + 5, 2.2);
      grade.uLineTint.value.setRGB(1, 1, 1);
      await rig.move(top, V(0, BOARD_Y, 0), 1000, ease.inOutCubic, (k) => {
        grade.uZoom.value = Math.sin(k * Math.PI) * 1.3; grade.uLines.value = Math.sin(k * Math.PI) * 0.6;
        stage.lens.roll *= 0.85; stage.lens.fov = 1.05 - 0.05 * k;
      });
      grade.uZoom.value = 0; grade.uLines.value = 0; stage.lens.roll = 0; stage.lens.fov = 1;
    } finally {
      for (const f of fxOff) f();
      ras.dispose(); kirin.dispose();
      stage.setSkyDark?.(0);
      grade.uChroma.value = 0; grade.uImpact.value = 0;
    }

    // 8) 光流席捲：逐格點亮雙方的目數（勝方較亮）
    const tiles = [];
    const n = board.n;
    const order = [...Array(n * n).keys()].sort((a, b) => board.pos(a).length() - board.pos(b).length());
    for (const i of order) {
      if (!owner[i]) continue;
      const isB = owner[i] > 0;
      const m = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: isB ? 0x8f7cff : 0xff8a1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.position.copy(board.pos(i, BOARD_Y + 0.008)); m.scale.setScalar(board.cell * 0.9);
      group.add(m); tiles.push({ m, d: board.pos(i).length(), mine: (isB && blackWins) || (!isB && !blackWins) });
    }
    await tween(1300, (k) => {
      const front = k * board.half * 1.6;
      for (const t of tiles) t.m.material.opacity = t.d < front ? (t.mine ? 0.55 : 0.25) : 0;
    });
    rig.release();   // 鏡頭停在俯瞰，接著由 verdict 打字、再送回原位
    return {
      clear() { for (const t of tiles) { group.remove(t.m); t.m.material.dispose(); } },
    };
  }
  return { play };
}
