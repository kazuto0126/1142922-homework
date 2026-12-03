// 64 顆雙面棋子：上面紅（固拉多 Ω），下面藍（蓋歐卡 α），圓角斜邊的金屬側環，底下有接觸陰影。
// 翻面就是在 3D 裡繞水平軸轉 180 度。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RED, BLUE, EMPTY } from '../core/rules.js';
import { discFace } from '../assets/emblems.js';
import { tween, ease } from './tween.js';
import { hopHeight } from '../fx/quake.js';

export const R = 0.42, H = 0.16;
const REST_Y = H / 2 + 0.005;
const FLIP_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
const ID_Q = new THREE.Quaternion();

/** 有圓角斜邊的棋子：上蓋、上半側環、下半側環、下蓋 合成一個幾何（四個材質群組）。 */
function discGeometry() {
  const b = 0.045, seg = 72;
  const arc = (cx, cy, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (a1 - a0) * (i / n);
    return new THREE.Vector2(cx + Math.cos(a) * b, cy + Math.sin(a) * b);
  });
  // Lathe 的輪廓點要由下往上排，法線才會朝外
  const topHalf = [new THREE.Vector2(R, 0), ...arc(R - b, H / 2 - b, 0, Math.PI / 2, 8)];
  const botHalf = [...arc(R - b, -H / 2 + b, -Math.PI / 2, 0, 8), new THREE.Vector2(R, 0)];
  const capTop = new THREE.CircleGeometry(R - b + 0.001, seg).rotateX(-Math.PI / 2).translate(0, H / 2, 0);
  const capBot = new THREE.CircleGeometry(R - b + 0.001, seg).rotateX(Math.PI / 2).translate(0, -H / 2, 0);
  const rimTop = new THREE.LatheGeometry(topHalf, seg);
  const rimBot = new THREE.LatheGeometry(botHalf, seg);
  return mergeGeometries([capTop, rimTop, rimBot, capBot].map(g => g.toNonIndexed()), true);
}

export function createDiscs(scene, board) {
  const red = discFace('red'), blue = discFace('blue');
  const geo = discGeometry();
  // 側環：上半紅金（固拉多那面）、下半鉑金（蓋歐卡那面），翻過來顏色就跟著換
  const rimRed = new THREE.MeshPhysicalMaterial({ color: 0xd99a3e, metalness: 1, roughness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.9 });
  const rimBlue = new THREE.MeshPhysicalMaterial({ color: 0x9fb2cc, metalness: 1, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 0.85 });
  const face = (f, extra) => new THREE.MeshPhysicalMaterial({
    map: f.map, emissive: 0xffffff, emissiveMap: f.emissive, emissiveIntensity: 1,
    bumpMap: f.bump, bumpScale: 2.2, roughnessMap: f.orm, metalnessMap: f.orm, roughness: 1, metalness: 1, ...extra,
  });
  // 紅＝岩石（霧面、表面有一層薄薄的熔岩光澤），藍＝水晶（亮面、厚清漆）
  const redMat = face(red, { clearcoat: 0.3, clearcoatRoughness: 0.4, envMapIntensity: 0.8 });
  const blueMat = face(blue, { clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.55 });
  // mergeGeometries 的群組順序：0 上蓋、1 上半側環、2 下半側環、3 下蓋
  const mats = [redMat, rimRed, rimBlue, blueMat];
  const rimMat = rimRed;

  // 接觸陰影：棋子貼在盤面上那一圈柔和的暗影，浮起或翻起來時會變淡變大
  const aoTex = (() => {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), g = x.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.55, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(c);
  })();
  const aoGeo = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity: 0.8 });
  const aos = [];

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
    const ao = new THREE.Mesh(aoGeo, aoMat.clone());
    ao.position.copy(board.cellCenter(i, 0.004));
    ao.visible = false; ao.renderOrder = 1;
    group.add(ao); aos.push(ao);
    meshes.push(m); holders.push(holder);
  }
  const lifted = new Float32Array(64), liftCur = new Float32Array(64);
  // 整盤跳起來（hop）：每格自己的開始時間、高度、歪斜方向；時間用 update 累加的時鐘
  const hopStart = new Float32Array(64).fill(-1), hopH = new Float32Array(64), hopTx = new Float32Array(64), hopTz = new Float32Array(64);
  const HOP_DUR = 0.62;
  let clock = 0;

  return {
    group, meshes, materials: { red: redMat, blue: blueMat, rim: rimMat, rimBlue },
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
    drop(idx, side, ms = 460, h = ms < 300 ? 1.4 : 3.2) {
      this.set(idx, side);
      const m = meshes[idx];
      m.position.y = REST_Y + h;
      // 落地就 resolve（手感比較跟手），壓扁回彈在背後播
      return tween(ms, k => { m.position.y = REST_Y + h * (1 - k); }, { ease: ease.inCubic })
        .then(() => { tween(160, k => {
          const s = Math.sin(k * Math.PI);
          m.scale.set(1 + 0.15 * s, 1 - 0.35 * s, 1 + 0.15 * s);
        }); });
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
    /** 依 quake.js 的排程讓棋子跳起來：plan = [{ idx, delay(ms), h }] */
    hop(plan) {
      for (const { idx, delay, h } of plan) {
        if (state[idx] === EMPTY) continue;
        hopStart[idx] = clock + delay / 1000; hopH[idx] = h;
        hopTx[idx] = (Math.random() - 0.5) * 0.5; hopTz[idx] = (Math.random() - 0.5) * 0.5;
      }
    },
    update(dt, t) {
      clock += dt;
      redMat.emissiveIntensity = 0.65 + Math.sin(t * 2.2) * 0.2;
      blueMat.emissiveIntensity = 0.65 + Math.sin(t * 1.7 + 1) * 0.2;
      const k = Math.min(1, dt * 12);
      for (let i = 0; i < 64; i++) {
        liftCur[i] += (lifted[i] - liftCur[i]) * k;
        let hop = 0;
        if (hopStart[i] >= 0) {
          const hk = (clock - hopStart[i]) / HOP_DUR;
          if (hk >= 1) { hopStart[i] = -1; holders[i].rotation.set(0, 0, 0); }
          else if (hk > 0) {
            const s = hopHeight(hk);
            hop = hopH[i] * s;
            holders[i].rotation.set(hopTx[i] * s, 0, hopTz[i] * s); // 跳起來時歪一下
          }
        }
        holders[i].position.y = liftCur[i] + hop + (lifted[i] ? Math.sin(t * 7 + i) * 0.03 : 0);
        const m = meshes[i], ao = aos[i];
        ao.visible = m.visible;
        if (m.visible) {
          const hgt = holders[i].position.y + m.position.y - REST_Y;
          const k2 = Math.min(1, hgt / 2.5);
          ao.material.opacity = 0.8 * (1 - k2) * (1 - k2);
          ao.scale.setScalar(1 + k2 * 0.8);
        }
      }
    },
  };
}
