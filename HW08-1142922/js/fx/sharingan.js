// 寫輪眼・洞悉（提示）：開眼的瞬間整個世界染成血紅、集中線收向棋盤，
// 電腦推薦的前三手化成半透明的「影分身棋子」浮在交叉點上，腳下轉著三勾玉的紅色法輪，頭上寫著勝率。
// 玩家落子（或悔棋）時影分身「啵」一聲化成煙消失。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { PAINT, tone, spark } from '../stage/paint.js';
import { tween, ease } from '../stage/tween.js';

const RANK_COL = [0xf0142c, 0xd4384c, 0xb85a66], RANK_K = [1, 0.85, 0.7];   // 第一推薦最紅、最實

function tomoeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  // 白色的部分之後乘上名次的紅色；深色描邊讓它在淺色玉石、紫色和橘色琺瑯上都清楚
  const circle = (r, w, style) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
  const disc = g.createRadialGradient(0, 0, 30, 0, 0, 110);
  disc.addColorStop(0, 'rgba(255,255,255,0.1)'); disc.addColorStop(1, 'rgba(255,255,255,0.5)');
  g.fillStyle = disc; g.beginPath(); g.arc(0, 0, 110, 0, Math.PI * 2); g.fill();
  circle(110, 24, 'rgba(30,0,6,0.85)'); circle(110, 11, '#fff'); circle(64, 13, 'rgba(30,0,6,0.8)'); circle(64, 5, '#fff');
  for (let k = 0; k < 3; k++) {   // 三勾玉
    g.save(); g.rotate((k * Math.PI * 2) / 3);
    g.translate(0, -64);
    g.fillStyle = '#16020a'; g.strokeStyle = '#fff'; g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(14, -8); g.quadraticCurveTo(40, 6, 22, 34); g.quadraticCurveTo(26, 12, 6, 12); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 頭上的漆牌：左邊是名次的硃砂印，右邊是勝率 */
function pctTexture(pct, rank) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 144;
  const g = c.getContext('2d');
  const lacquer = g.createLinearGradient(0, 8, 0, 136); lacquer.addColorStop(0, '#3c0f1e'); lacquer.addColorStop(0.45, '#1c060e'); lacquer.addColorStop(1, '#0e0307');
  const gold = g.createLinearGradient(0, 8, 384, 136); gold.addColorStop(0, '#f0c050'); gold.addColorStop(0.4, '#a8660a'); gold.addColorStop(0.7, '#e2a636'); gold.addColorStop(1, '#7d4a06');
  g.beginPath(); g.roundRect(12, 12, 360, 120, 34); g.fillStyle = lacquer; g.fill(); g.lineWidth = 8; g.strokeStyle = gold; g.stroke();
  g.beginPath(); g.roundRect(32, 30, 84, 84, 14); g.fillStyle = '#b4081c'; g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.font = '900 64px "Noto Serif TC","Microsoft JhengHei",serif'; g.fillText('首二三'[rank], 74, 74);
  g.font = '700 100px "Rajdhani","Noto Sans TC",sans-serif'; g.shadowColor = '#ff4048'; g.shadowBlur = 14; g.fillText(`${pct}%`, 242, 77);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** 影分身棋子：半透明的紅色球殼，邊緣亮、中間透，一道光紋往上掃 */
function cloneMaterial(col) {
  return new THREE.ShaderMaterial({
    ...PAINT, uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uCol: { value: tone(col) }, uHot: { value: spark(0xffe2dc) } },
    vertexShader: 'varying vec3 vN, vV, vL; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * (normal / vec3(1.0, 0.4, 1.0))); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uK, uTime; uniform vec3 uCol, uHot; varying vec3 vN, vV, vL;
      void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float scan = pow(0.5 + 0.5 * sin(vL.y * 26.0 - uTime * 6.0), 6.0);
        vec3 c = mix(uCol, uHot, smoothstep(0.72, 1.0, f) * 0.8 + scan * 0.35);
        float a = (0.5 + 0.45 * f + 0.2 * scan) * uK; a = min(a, 1.0);
        gl_FragColor = vec4(c * a, a); }`,
  });
}

export function createSharingan({ stage, board, particles }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const ringTex = tomoeTexture();
  const ringGeo = new THREE.PlaneGeometry(1, 1); ringGeo.rotateX(-Math.PI / 2);
  const stoneGeo = new THREE.SphereGeometry(0.5, 32, 16);
  const INK = new THREE.Color().setScalar(1.7);   // 牌子的亮度：調色後白字才是真的白
  const ringMaterial = (color) => new THREE.MeshBasicMaterial({ map: ringTex, color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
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
        const stone = new THREE.Mesh(stoneGeo, cloneMaterial(col)); stone.renderOrder = 6;
        stone.scale.set(s * 0.82, s * 0.32, s * 0.82); stone.position.copy(at).setY(BOARD_Y + s * 0.18);
        const ring = new THREE.Mesh(ringGeo, ringMaterial(tone(col))); ring.renderOrder = 4;
        ring.position.copy(at).setY(BOARD_Y + 0.02); ring.scale.setScalar(s * 1.5);
        const tagMat = new THREE.SpriteMaterial({ map: pctTexture(Math.round(c.winrate * 100), rank), color: INK, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
        const tag = new THREE.Sprite(tagMat); tag.renderOrder = 22;
        tag.scale.set(s * 1.7, s * 1.7 * 144 / 384, 1); tag.position.copy(at).setY(BOARD_Y + s * 1.1);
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
      cl.stone.material.uniforms.uK.value = cl.k * pulse * RANK_K[cl.rank]; cl.stone.material.uniforms.uTime.value = t;
      cl.ring.material.opacity = cl.k;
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
    mk(cloneMaterial(0xff4048), stoneGeo); mk(ringMaterial(0xff4048), ringGeo);
    mk(new THREE.SpriteMaterial({ map: ringTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
    g.visible = false; group.add(g);
    return g;
  }

  return { awaken, show, hide, group, warmTarget, get active() { return clones.some((c) => !c.dying); } };
}
