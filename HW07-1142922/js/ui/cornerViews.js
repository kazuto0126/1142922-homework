// 記分板「四個角」：每一格裡放一隻 3D 寶可夢在轉圈（取代原本的平面剪影圖示）。
// 還沒被佔的角：玩家陣營會在這裡登場的那一隻，壓暗、慢慢轉，提示「佔下來就會出現」。
// 被佔下來：換成佔角那一方的寶可夢，全彩、播 Idle 動畫、彈出來後持續轉圈，背後有陣營色光暈（CSS）。
// 四格共用一個小 canvas＋一個 WebGL renderer，用 scissor 分格畫。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadModel, modelActor } from '../fx/models.js';
import { ALLIES } from '../core/allies.js';
import { RED } from '../core/rules.js';

const CORNERS = [0, 7, 56, 63];

export function createCornerViews(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'corner-gl';
  container.appendChild(canvas);
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch { canvas.remove(); return { setPlayer() {}, take() {}, reset() {}, update() {} }; } // 沒有 WebGL 就維持原本的空格
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.setScissorTest(true);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 4, 3);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.35));
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(0, 1.45, 4.3); cam.lookAt(0, 1.05, 0);

  // 每一格：{ el, root（轉盤）, actor, id, mode: 'ghost'|'taken', born }
  const slots = new Map(CORNERS.map(c => [c, { el: container.querySelector(`.corner[data-c="${c}"]`), root: new THREE.Group(), actor: null, id: null, mode: null, born: 0, token: 0, spin: Math.random() * 6 }]));
  slots.forEach(s => { s.root.visible = false; scene.add(s.root); });
  let player = 'red', t = 0;


  /** 把格子換成某一隻寶可夢（ghost＝半透明投影、taken＝全彩） */
  async function show(corner, id, mode, side) {
    const s = slots.get(corner), my = ++s.token;
    s.mode = mode; s.id = id; s.side = side;
    const gltf = await loadModel(id);
    if (s.token !== my || !gltf) return;
    if (s.actor) s.root.remove(s.actor.group);
    const actor = modelActor(gltf, 2.2, new THREE.Vector3(0, 0, 1));
    if (mode === 'ghost') actor.group.traverse(o => { // 還沒佔：原本的模型壓暗（不用半透明，免得看到模型內部），像一張褪色的預告
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (m.color) m.color.multiplyScalar(0.32);
        if (m.emissive) m.emissiveIntensity *= 0.15;
        m.envMapIntensity = 0.4;
      }
    });
    actor.play('Idle', { loop: true });
    // 腰身較寬的（吼鯨王、煤炭龜）縮一點，免得頂到框
    const box = new THREE.Box3().setFromObject(actor.group), size = box.getSize(new THREE.Vector3());
    const fit = Math.min(1, 2.5 / Math.max(size.x, size.z, 1e-3));
    actor.group.scale.setScalar(fit);
    s.root.add(actor.group);
    s.actor = actor; s.root.visible = true; s.born = t;
    if (mode === 'taken') actor.play('Cheer') && setTimeout(() => s.token === my && actor.play('Idle', { loop: true }), 1600);
  }

  function ghostAll() {
    for (const c of CORNERS) if (slots.get(c).mode !== 'taken') show(c, ALLIES[c][player], 'ghost', player);
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); }
  }

  return {
    setPlayer(side) { player = side === RED ? 'red' : 'blue'; ghostAll(); },
    /** 佔角的寶可夢「回到」記分板那一格 */
    take(corner, side, id) { show(corner, id, 'taken', side === RED ? 'red' : 'blue'); },
    reset() { slots.forEach(s => { s.mode = null; }); ghostAll(); },
    update(dt) {
      t += dt;
      if (!container.offsetParent) return; // 記分板沒顯示（開場、標題）就不畫
      resize();
      const base = container.getBoundingClientRect(), H = container.clientHeight;
      renderer.setScissor(0, 0, canvas.width, canvas.height); renderer.clear();
      for (const s of slots.values()) {
        if (!s.actor || !s.el) continue;
        s.actor.update(dt);
        s.spin += dt * (s.mode === 'taken' ? 1.1 : 0.45);
        s.root.rotation.y = s.spin;
        const pop = s.mode === 'taken' ? Math.min(1, (t - s.born) / 0.5) : 1;
        s.root.scale.setScalar(pop < 1 ? 1 + 2.70158 * (pop - 1) ** 3 + 1.70158 * (pop - 1) ** 2 : 1); // outBack 彈出
        const r = s.el.getBoundingClientRect(), x = r.left - base.left, y = H - (r.bottom - base.top);
        for (const o of slots.values()) o.root.visible = o === s;
        cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
        renderer.setViewport(x, y, r.width, r.height); renderer.setScissor(x, y, r.width, r.height);
        renderer.render(scene, cam);
      }
    },
  };
}
