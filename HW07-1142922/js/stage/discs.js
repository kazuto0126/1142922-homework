// 64 顆雙面棋子：上面紅（固拉多 Ω），下面藍（蓋歐卡 α），圓角斜邊的金屬側環，底下有接觸陰影。
// 翻面就是在 3D 裡繞水平軸轉 180 度。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RED, BLUE, EMPTY } from '../core/rules.js';
import { discFace } from '../assets/emblems.js';
import { tween, ease } from './tween.js';
import { hopHeight, hopSpin } from '../fx/quake.js';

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
  // 整盤被震飛（hop）：每格自己的開始時間、高度、飛多久、翻滾幾圈、被推的方向；時間用 update 累加的時鐘
  const hopStart = new Float32Array(64).fill(-1), hopH = new Float32Array(64), hopDur = new Float32Array(64);
  const hopSpins = new Float32Array(64), hopDx = new Float32Array(64), hopDz = new Float32Array(64), hopPush = new Float32Array(64);
  const hopAxis = Array.from({ length: 64 }, () => new THREE.Vector3(1, 0, 0));
  const baseX = new Float32Array(64), baseZ = new Float32Array(64);
  for (let i = 0; i < 64; i++) { baseX[i] = holders[i].position.x; baseZ[i] = holders[i].position.z; }
  const tq = new THREE.Quaternion(), tilt = new THREE.Quaternion(), pivot = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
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
    /** 依 quake.js 的排程讓棋子被震飛：plan = [{ idx, delay(ms), h, dur, spins, dx, dz, push }] */
    hop(plan) {
      for (const { idx, delay, h, dur = 0.62, spins = 0, dx = 0, dz = 0, push = 0 } of plan) {
        if (state[idx] === EMPTY) continue;
        hopStart[idx] = clock + delay / 1000; hopH[idx] = h; hopDur[idx] = dur;
        hopSpins[idx] = spins; hopDx[idx] = dx; hopDz[idx] = dz; hopPush[idx] = push;
        // 翻滾軸垂直於被推的方向：像被衝擊波從底下掀翻；落子點那格隨便挑一個方向
        if (dx || dz) hopAxis[idx].set(dz, 0, -dx); else hopAxis[idx].set(Math.random() - 0.5, 0, Math.random() - 0.5);
        hopAxis[idx].normalize();
        if (Math.random() < 0.5) hopAxis[idx].negate();
      }
    },
    update(dt, t) {
      clock += dt;
      redMat.emissiveIntensity = 0.65 + Math.sin(t * 2.2) * 0.2;
      blueMat.emissiveIntensity = 0.65 + Math.sin(t * 1.7 + 1) * 0.2;
      const k = Math.min(1, dt * 12);
      for (let i = 0; i < 64; i++) {
        liftCur[i] += (lifted[i] - liftCur[i]) * k;
        let hop = 0, px = 0, pz = 0;
        holders[i].quaternion.identity();
        if (hopStart[i] >= 0) {
          const hk = (clock - hopStart[i]) / hopDur[i];
          if (hk >= 1) hopStart[i] = -1;
          else if (hk > 0) {
            const s = hopHeight(hk), main = hk < 0.65 ? Math.sin((Math.PI * hk) / 0.65) : 0;
            hop = hopH[i] * s;
            px = hopDx[i] * hopPush[i] * main; pz = hopDz[i] * hopPush[i] * main; // 往外被推出去再落回原格
            // 翻滾整圈（落地時剛好轉完，顏色不變），再加一點晃動
            tq.setFromAxisAngle(hopAxis[i], Math.PI * 2 * hopSpins[i] * hopSpin(hk));
            tilt.setFromAxisAngle(hopAxis[i], 0.35 * s * (hopSpins[i] ? 0.3 : 1));
            holders[i].quaternion.copy(tq).multiply(tilt);
          }
        }
        // 繞棋子自己的中心轉（holder 的原點在盤面上，要把轉軸挪到棋子中心）
        pivot.copy(Y).multiplyScalar(REST_Y).applyQuaternion(holders[i].quaternion);
        holders[i].position.set(baseX[i] + px - pivot.x, liftCur[i] + hop + REST_Y - pivot.y + (lifted[i] ? Math.sin(t * 7 + i) * 0.03 : 0), baseZ[i] + pz - pivot.z);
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
