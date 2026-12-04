// 記分板「四個角」：每一格裡放一隻 3D 寶可夢在轉圈（取代原本的平面剪影圖示）。
// 還沒被佔的角：空白（使用者要求一開始不要有東西）。
// 被佔下來：換成佔角那一方的寶可夢，全彩、播 Idle 動畫、彈出來後持續轉圈，背後有陣營色光暈（CSS）。
// 四格共用一個小 canvas＋一個 WebGL renderer，用 scissor 分格畫。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadModel, modelActor } from '../fx/models.js';
import { uploadTextures, yieldMain } from '../stage/warmup.js';
import { RED } from '../core/rules.js';

const CORNERS = [0, 7, 56, 63];

export function createCornerViews(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'corner-gl';
  container.appendChild(canvas);
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch { canvas.remove(); return { setPlayer() {}, take() {}, reset() {}, update() {}, warm: async () => {}, setPerf() {} }; } // 沒有 WebGL 就維持原本的空格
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

  // 每一格：{ el, root（轉盤）, actor, id, mode: null|'taken', born }
  const slots = new Map(CORNERS.map(c => [c, { el: container.querySelector(`.corner[data-c="${c}"]`), root: new THREE.Group(), actor: null, id: null, mode: null, born: 0, token: 0, spin: Math.random() * 6 }]));
  slots.forEach(s => { s.root.visible = false; scene.add(s.root); });
  let player = 'red', t = 0;
  // 效能：流暢模式下每秒只畫 30 次、解析度最多 1 倍；沒有任何角被佔就不畫（畫布清空一次後就停）
  let fps = 60, dprCap = 2, acc = 0, blank = false;


  /** 把格子換成某一隻寶可夢（全彩、轉圈） */
  async function show(corner, id, mode, side) {
    const s = slots.get(corner), my = ++s.token;
    s.mode = mode; s.id = id; s.side = side;
    const gltf = await loadModel(id);
    if (s.token !== my || !gltf) return;
    if (s.actor) s.root.remove(s.actor.group);
    const actor = modelActor(gltf, 2.2, new THREE.Vector3(0, 0, 1));
    actor.play('Idle', { loop: true });
    // 腰身較寬的（吼鯨王、煤炭龜）縮一點，免得頂到框
    const box = new THREE.Box3().setFromObject(actor.group), size = box.getSize(new THREE.Vector3());
    const fit = Math.min(1, 2.5 / Math.max(size.x, size.z, 1e-3));
    actor.group.scale.setScalar(fit);
    s.root.add(actor.group);
    s.actor = actor; s.root.visible = true; s.born = t;
    if (mode === 'taken') actor.play('Cheer') && setTimeout(() => s.token === my && actor.play('Idle', { loop: true }), 1600);
  }

  function clearUntaken() {
    // 使用者要求：沒佔的角一開始什麼都不放
    for (const c of CORNERS) { const sl = slots.get(c); if (sl.mode === 'taken') continue; sl.token++; sl.mode = null; sl.root.visible = false; if (sl.actor) { sl.root.remove(sl.actor.group); sl.actor = null; } }
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight, dpr = Math.min(devicePixelRatio || 1, dprCap);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); }
  }

  return {
    setPlayer(side) { player = side === RED ? 'red' : 'blue'; clearUntaken(); },
    /** 暖機：8 隻都先在這個小畫布裡畫一次（看不到的 1×1 區域），佔角時才不會卡一下 */
    async warm(ids) {
      // 一隻一隻來：建好 → 上傳牠的貼圖（一張一張）→ 在看不到的 1×1 區域畫一次 → 拿掉，中間都讓出主執行緒
      for (const id of ids) {
        const gltf = await loadModel(id).catch(() => null);
        if (!gltf) continue;
        const grp = modelActor(gltf, 2.2, new THREE.Vector3(0, 0, 1)).group;
        scene.add(grp);
        if (renderer.compileAsync) await renderer.compileAsync(grp, cam, scene); // 非同步編譯（這個小畫布直接畫到螢幕，不經後製）
        scene.remove(grp);
        await uploadTextures(renderer, [grp]);
        const vis = [...slots.values()].map(sl => sl.root.visible);
        slots.forEach(sl => { sl.root.visible = false; });
        scene.add(grp);
        renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.render(scene, cam);
        scene.remove(grp);
        [...slots.values()].forEach((sl, k) => { sl.root.visible = vis[k]; });
        await yieldMain();
      }
    },
    /** 佔角的寶可夢「回到」記分板那一格 */
    take(corner, side, id) { show(corner, id, 'taken', side === RED ? 'red' : 'blue'); },
    reset() { slots.forEach(s => { s.mode = null; }); clearUntaken(); },
    /** 畫質等級：fps＝每秒畫幾次，dpr＝解析度倍率上限 */
    setPerf({ fps: f = 60, dpr = 2 } = {}) { fps = f; dprCap = dpr; },
    update(dt0) {
      t += dt0; acc += dt0;
      if (acc < 1 / fps - 0.004) return; // 還沒到下一次要畫的時間（動畫照累積的時間推進，不會變慢）
      const dt = acc; acc = 0;
      if (!container.offsetParent) return; // 記分板沒顯示（開場、標題）就不畫
      const any = [...slots.values()].some(s => s.actor && s.el);
      if (!any && blank) return;
      blank = !any;
      resize();
      const base = container.getBoundingClientRect(), H = container.clientHeight;
      renderer.setScissor(0, 0, canvas.width, canvas.height); renderer.clear();
      for (const s of slots.values()) {
        if (!s.actor || !s.el) continue;
        s.actor.update(dt);
        s.spin += dt * 1.1;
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
