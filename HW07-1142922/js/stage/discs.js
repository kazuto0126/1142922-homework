// 64 顆雙面棋子：上面紅（固拉多 Ω），下面藍（蓋歐卡 α），側邊是金屬環。
// 翻面就是在 3D 裡繞水平軸轉 180 度。
import * as THREE from 'three';
import { RED, BLUE, EMPTY } from '../core/rules.js';
import { discFace } from '../assets/emblems.js';
import { tween, ease } from './tween.js';

export const R = 0.42, H = 0.16;
const REST_Y = H / 2 + 0.005;
const FLIP_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
const ID_Q = new THREE.Quaternion();

export function createDiscs(scene, board) {
  const red = discFace('red'), blue = discFace('blue');
  const geo = new THREE.CylinderGeometry(R, R, H, 56, 1);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd9b25a, metalness: 1, roughness: 0.22 });
  const redMat = new THREE.MeshPhysicalMaterial({
    map: red.map, emissive: 0xffffff, emissiveMap: red.emissive, emissiveIntensity: 1.1,
    roughness: 0.55, metalness: 0.1, clearcoat: 0.4,
  });
  const blueMat = new THREE.MeshPhysicalMaterial({
    map: blue.map, emissive: 0xffffff, emissiveMap: blue.emissive, emissiveIntensity: 1.1,
    roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05,
  });
  // CylinderGeometry 的群組：0 側面、1 上蓋、2 底蓋
  const mats = [rimMat, redMat, blueMat];

  const group = new THREE.Group();
  scene.add(group);
  const meshes = [], holders = [];
  const state = new Int8Array(64);
  for (let i = 0; i < 64; i++) {
    // holder 放在格子中心、負責「提示時浮起」；mesh 在 holder 裡負責落下與翻面
    const holder = new THREE.Group();
    holder.position.copy(board.cellCenter(i, 0));
    const m = new THREE.Mesh(geo, mats);
    m.castShadow = true; m.receiveShadow = true;
    m.position.y = REST_Y;
    m.visible = false;
    holder.add(m);
    group.add(holder);
    meshes.push(m); holders.push(holder);
  }
  const lifted = new Float32Array(64), liftCur = new Float32Array(64);

  return {
    group, meshes, materials: { red: redMat, blue: blueMat, rim: rimMat },
    get(idx) { return state[idx]; },
    set(idx, side) {
      state[idx] = side;
      const m = meshes[idx];
      m.visible = side !== EMPTY;
      m.position.set(0, REST_Y, 0);
      m.quaternion.copy(side === BLUE ? FLIP_Q : ID_Q);
      m.scale.setScalar(1);
    },
    syncAll(b) { for (let i = 0; i < 64; i++) this.set(i, b[i]); },

    /** 從空中落下，落地時稍微壓扁再彈回。 */
    drop(idx, side, ms = 460) {
      this.set(idx, side);
      const m = meshes[idx];
      m.position.y = REST_Y + 3.2;
      return tween(ms, k => { m.position.y = REST_Y + 3.2 * (1 - k); }, { ease: ease.inCubic })
        .then(() => tween(160, k => {
          const s = Math.sin(k * Math.PI);
          m.scale.set(1 + 0.15 * s, 1 - 0.35 * s, 1 + 0.15 * s);
        }));
    },

    /** 翻到 toSide；from 是落子的格子，翻轉軸垂直於「落點→這顆」的方向，看起來像被推倒。 */
    flip(idx, toSide, { delay = 0, from = null, ms = 380 } = {}) {
      const m = meshes[idx];
      const base = board.cellCenter(idx, REST_Y);
      const y0 = REST_Y;
      const start = m.quaternion.clone();
      const dir = from == null ? new THREE.Vector3(1, 0, 0)
        : base.clone().sub(board.cellCenter(from, REST_Y)).setY(0).normalize();
      const axis = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
      if (axis.lengthSq() < 0.5) axis.set(1, 0, 0);
      const q = new THREE.Quaternion();
      state[idx] = toSide;
      return tween(ms, k => {
        q.setFromAxisAngle(axis, Math.PI * k);
        m.quaternion.copy(q).multiply(start);
        m.position.y = y0 + Math.sin(k * Math.PI) * 0.55;
      }, { delay, ease: ease.inOutCubic }).then(() => {
        m.quaternion.copy(toSide === BLUE ? FLIP_Q : ID_Q);
        m.position.y = y0;
      });
    },

    /** 讓這些棋子浮起（提示「會被翻」用）；傳空陣列就全部放下。 */
    lift(idxs, amount = 0.28) {
      lifted.fill(0);
      for (const i of idxs) lifted[i] = amount;
    },
    update(dt, t) {
      redMat.emissiveIntensity = 0.9 + Math.sin(t * 2.2) * 0.25;
      blueMat.emissiveIntensity = 0.9 + Math.sin(t * 1.7 + 1) * 0.25;
      const k = Math.min(1, dt * 12);
      for (let i = 0; i < 64; i++) {
        liftCur[i] += (lifted[i] - liftCur[i]) * k;
        holders[i].position.y = liftCur[i] + (lifted[i] ? Math.sin(t * 7 + i) * 0.03 : 0);
      }
    },
  };
}
