// 美術交付的 GLB 模型載入器：只載入 assets/models/models.json 列出的檔案（缺檔不發 404、不報錯）。
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const base = new URL('../../assets/models/', import.meta.url);
let listPromise = null;
const cache = new Map();
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function list() {
  if (!listPromise) listPromise = fetch(new URL('models.json', base)).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  return listPromise;
}

/** 回傳 gltf（含 scene、animations），沒有交付這個模型就回傳 null。 */
export async function loadModel(name) {
  if (!(await list()).includes(name)) return null;
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(new URL(`${name}.glb`, base).href).catch((e) => { console.warn('model load failed', name, e); return null; }));
  }
  return cache.get(name);
}

export async function hasModel(name) { return (await list()).includes(name); }
