// 寫輪眼・洞悉（提示）：開眼的瞬間整個世界染成血紅、集中線收向棋盤，
// 電腦推薦的前三手化成半透明的「影分身棋子」浮在交叉點上，腳下轉著三勾玉的紅色法輪，頭上寫著勝率。
// 玩家落子（或悔棋）時影分身「啵」一聲化成煙消失。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease } from '../stage/tween.js';

const RANK_COL = [0xff3b3b, 0xff7a5c, 0xffa98f];   // 第一推薦最紅

function tomoeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  const glow = g.createRadialGradient(0, 0, 40, 0, 0, 126);
  glow.addColorStop(0, 'rgba(255,40,40,0)'); glow.addColorStop(0.72, 'rgba(255,40,40,0.25)'); glow.addColorStop(0.86, 'rgba(255,60,60,0.95)'); glow.addColorStop(1, 'rgba(255,40,40,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 126, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,90,90,0.9)'; g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, 64, 0, Math.PI * 2); g.stroke();
  for (let k = 0; k < 3; k++) {   // 三勾玉
    g.save(); g.rotate((k * Math.PI * 2) / 3);
    g.translate(0, -64);
    g.fillStyle = '#1a0306'; g.strokeStyle = '#ff5a5a'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(14, -8); g.quadraticCurveTo(40, 6, 22, 34); g.quadraticCurveTo(26, 12, 6, 12); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function pctTexture(text, sub, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const hex = '#' + new THREE.Color(color).getHexString();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 64px "Rajdhani","Noto Sans TC",sans-serif';
  g.lineWidth = 10; g.strokeStyle = 'rgba(16,2,6,0.92)'; g.strokeText(text, 128, 50);
  g.shadowColor = hex; g.shadowBlur = 16; g.fillStyle = '#fff'; g.fillText(text, 128, 50);
  g.shadowBlur = 0; g.font = '700 30px "Noto Sans TC",sans-serif';
  g.lineWidth = 7; g.strokeText(sub, 128, 104); g.fillStyle = hex; g.fillText(sub, 128, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSharingan({ stage, board, particles }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const ringTex = tomoeTexture();
  const ringGeo = new THREE.PlaneGeometry(1, 1); ringGeo.rotateX(-Math.PI / 2);
  const stoneGeo = new THREE.SphereGeometry(0.5, 32, 16);
  let clones = [], seq = 0;

  /** 開眼：畫面血紅＋集中線＋中央的寫輪眼大圖騰（DOM） */
  function awaken() {
    const g = stage.grade.uniforms;
    const el = document.createElement('div');
    el.className = 'sharingan-eye';
    el.innerHTML = '<i class="sg-iris"><b></b><b></b><b></b></i><span>寫輪眼・洞悉</span>';
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('out'), 1100);
    setTimeout(() => el.remove(), 1800);
    g.uZoomC.value.set(0.5, 0.55); g.uLineTint.value.setRGB(1, 0.35, 0.35);
    return tween(1500, (k) => {
      const a = k < 0.25 ? k / 0.25 : 1 - (k - 0.25) / 0.75;
      g.uRed.value = 0.6 * a; g.uLines.value = 0.8 * a; g.uChroma.value = 1.4 * a;
    }).then(() => { g.uRed.value = 0; g.uLines.value = 0; g.uChroma.value = 0; });
  }

  /** cands: [{ i, winrate }]（黑方勝率，最多 3 個） */
  function show(cands) {
    hide(true);
    const my = ++seq;
    cands.slice(0, 3).forEach((c, rank) => {
      setTimeout(() => {
        if (my !== seq) return;
        const col = RANK_COL[rank], at = board.pos(c.i, BOARD_Y);
        const s = board.cell;
        const stoneMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const stone = new THREE.Mesh(stoneGeo, stoneMat);
        stone.scale.set(s * 0.82, s * 0.32, s * 0.82); stone.position.copy(at).setY(BOARD_Y + s * 0.18);
        const ringMat = new THREE.MeshBasicMaterial({ map: ringTex, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(at).setY(BOARD_Y + 0.02); ring.scale.setScalar(s * 1.5);
        const tagMat = new THREE.SpriteMaterial({ map: pctTexture(`${Math.round(c.winrate * 100)}%`, rank === 0 ? '首選' : `第 ${rank + 1} 選`, col), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
        const tag = new THREE.Sprite(tagMat); tag.renderOrder = 22;
        tag.scale.set(s * 1.5, s * 0.75, 1); tag.position.copy(at).setY(BOARD_Y + s * 1.1);
        group.add(stone, ring, tag);
        const cl = { stone, ring, tag, rank, k: 0, born: performance.now(), at, dying: false };
        clones.push(cl);
        particles.burst({ at: at.clone().setY(BOARD_Y + 0.25), count: 26, speed: 1.1, up: 1.4, color: 0xffffff, color2: 0xffb0b0, size: 0.12, life: 0.8, drag: 0.5, gravity: -0.4 });   // 影分身的「啵」一團煙
      }, 260 + rank * 230);
    });
  }

  function hide(instant = false) {
    seq++;
    for (const cl of clones) {
      if (cl.dying) continue;
      cl.dying = true;
      if (instant) { drop(cl); continue; }
      particles.burst({ at: cl.at.clone().setY(BOARD_Y + 0.25), count: 16, speed: 0.8, up: 1.2, color: 0xffffff, color2: 0xff8a8a, size: 0.1, life: 0.6, drag: 0.5, gravity: -0.4 });
      const s0 = cl.stone.scale.clone();
      tween(260, (k) => { cl.stone.scale.copy(s0).multiplyScalar(1 + k * 0.5); cl.k = 1 - k; }, { ease: ease.outCubic }).then(() => drop(cl));
    }
    if (instant) clones = [];
  }
  function drop(cl) {
    group.remove(cl.stone, cl.ring, cl.tag);
    cl.stone.material.dispose(); cl.ring.material.dispose(); cl.tag.material.map.dispose(); cl.tag.material.dispose();
    clones = clones.filter((c) => c !== cl);
  }

  stage.onFrame((dt, t) => {
    for (const cl of clones) {
      if (!cl.dying) cl.k = Math.min(1, cl.k + dt * 3);
      const pulse = 0.75 + 0.25 * Math.sin(t * 5 + cl.rank);
      cl.stone.material.opacity = 0.55 * cl.k * pulse;
      cl.ring.material.opacity = 0.95 * cl.k;
      cl.ring.rotation.y = -t * (1.6 - cl.rank * 0.3);
      cl.tag.material.opacity = cl.k;
      cl.tag.position.y = BOARD_Y + board.cell * (1.1 + 0.06 * Math.sin(t * 2.4 + cl.rank));
    }
  });

  /** 暖機用：和影分身一樣設定的三種材質（開場時先編譯，第一次開寫輪眼才不會頓一下） */
  let warm = null;
  function warmTarget() {
    if (warm) return warm;   // 每次開新局都會呼叫，只建一次
    const g = warm = new THREE.Group();
    const mk = (m, geo) => { const o = geo ? new THREE.Mesh(geo, m) : new THREE.Sprite(m); g.add(o); return o; };
    mk(new THREE.MeshBasicMaterial({ color: 0xff4048, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), stoneGeo);
    mk(new THREE.MeshBasicMaterial({ map: ringTex, color: 0xff4048, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), ringGeo);
    mk(new THREE.SpriteMaterial({ map: ringTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
    g.visible = false; group.add(g);
    return g;
  }

  return { awaken, show, hide, group, warmTarget, get active() { return clones.some((c) => !c.dying); } };
}
