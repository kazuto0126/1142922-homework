// 寶可夢 3D 模型（使用者自己做的 .glb，規格見 docs/建模需求.md）。
// assets/models/models.json 列出有哪些模型（由 tools/models-manifest.mjs 產生）；沒有列出的就用剪影。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const cache = new Map();
let manifest = null;

async function available() {
  if (manifest) return manifest;
  try {
    const r = await fetch('assets/models/models.json', { cache: 'no-cache' });
    manifest = r.ok ? new Set(await r.json()) : new Set();
  } catch { manifest = new Set(); }
  return manifest;
}

/** 載入模型；沒有這隻的模型就回傳 null。 */
export async function loadModel(id) {
  if (cache.has(id)) return cache.get(id);
  const p = (async () => {
    if (!(await available()).has(id)) return null;
    try {
      const gltf = await new GLTFLoader().loadAsync(`assets/models/${id}.glb`);
      gltf.scene.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { m.transparent = true; m.userData.baseEmissive = m.emissiveIntensity ?? 1; }
        }
      });
      return gltf;
    } catch (e) {
      console.warn(`模型 ${id} 載入失敗，改用剪影`, e);
      return null;
    }
  })();
  cache.set(id, p);
  return p;
}

/**
 * 把 gltf 包成演員：高度縮放到 height，腳底在 y=0，面向 faceDir（世界座標的水平方向）。
 * 回傳 { group, setOpacity, play(name) → 有沒有這段動畫, update(dt), glow(k) }
 */
export function modelActor(gltf, height, faceDir) {
  const inner = gltf.scene.clone(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const s = height / Math.max(size.y, 1e-3);
  inner.scale.setScalar(s);
  inner.position.y = -box.min.y * s;
  const group = new THREE.Group();
  group.add(inner);
  group.rotation.y = Math.atan2(faceDir.x, faceDir.z); // 模型正面是 +Z
  const mats = [];
  inner.traverse(o => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.push(m)); } });
  const mixer = new THREE.AnimationMixer(inner);
  let current = null;
  return {
    group,
    setOpacity(a) { for (const m of mats) { m.opacity = a; m.depthWrite = a > 0.95; } },
    glow(k) { for (const m of mats) if (m.emissive) m.emissiveIntensity = (m.userData.baseEmissive ?? 1) * k; },
    play(name, { loop = false } = {}) {
      const clip = gltf.animations.find(c => c.name === name);
      if (!clip) return false;
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      if (current && current !== action) action.crossFadeFrom(current, 0.2, false);
      action.play();
      current = action;
      return true;
    },
    update(dt) { mixer.update(dt); },
  };
}
