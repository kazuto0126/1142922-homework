// 羈絆幻影：雙方各 4 個槽位（規格書 §4），二階出 1 個、三階同時出 2 個。
// 美術交付 GLB（assets/models/phantom_*.glb）就載入並套上半透明 Fresnel 材質；
// 未交付時使用原創的抽象光影人形（無五官、無服裝細節），只靠姿勢與顏色區分。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { loadModel } from '../stage/models.js';
import { tween, ease, wait } from '../stage/tween.js';

/** 複製含骨架的模型：一般 clone 會讓複本的網格仍綁在原本的骨頭上，所以要把骨架換成複本裡對應的骨頭 */
function cloneSkinned(source) {
  const srcOf = new Map(), cloneOf = new Map();
  const copy = source.clone();
  (function walk(a, b) { srcOf.set(b, a); cloneOf.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); })(source, copy);
  copy.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const src = srcOf.get(node);
    node.skeleton = src.skeleton.clone();
    node.bindMatrix.copy(src.bindMatrix);
    node.skeleton.bones = src.skeleton.bones.map((b) => cloneOf.get(b));
    node.bind(node.skeleton, node.bindMatrix);
  });
  return copy;
}

export const SLOTS = {
  [BLACK]: { tier2: ['phantom_sasuke_cursemark', 'phantom_sasuke_young'], tier3: ['phantom_itachi', 'phantom_susanoo'] },
  white: { tier2: ['phantom_kakashi', 'phantom_sakura'], tier3: ['phantom_jiraiya', 'phantom_minato'] },
};

function ghostMaterial(edge, inner) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uEdge: { value: new THREE.Color(edge) }, uInner: { value: new THREE.Color(inner) }, uReveal: { value: 0 }, uFade: { value: 0 }, uTime: { value: 0 }, uH: { value: 2 }, uBaseY: { value: 0 } },
    // 支援骨架動畫（交付的幻影模型有 Appear／Pose／Fade 動作）；高度以世界座標計（從腳底往上掃描出現）
    vertexShader: `uniform float uFade, uBaseY; varying vec3 vN; varying vec3 vV; varying float vY;
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec3 p = transformed + objectNormal * uFade * 0.4;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vN = normalize(mat3(modelMatrix) * objectNormal); vV = normalize(cameraPosition - wp.xyz); vY = wp.y - uBaseY;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uEdge, uInner; uniform float uReveal, uFade, uTime, uH; varying vec3 vN, vV; varying float vY;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float h = vY / uH;
        float n = hash(floor(vec2(vY * 18.0, gl_FragCoord.x * 0.05)));
        float reveal = smoothstep(h - 0.08, h + 0.02, uReveal * 1.1 + n * 0.05);
        float scan = 0.85 + 0.15 * sin(vY * 40.0 - uTime * 6.0);
        float a = (0.12 + fres * 0.9) * reveal * (1.0 - uFade) * scan;
        vec3 col = mix(uInner, uEdge, fres) * (1.0 + fres);
        gl_FragColor = vec4(col * a, a);
      }`,
  });
}

/** 抽象人形：膠囊軀幹＋球頭＋四肢，pose 決定手的位置 */
function abstractFigure(pose, mat, scale = 1) {
  const g = new THREE.Group();
  const cap = (r, l, x, y, z, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14), mat);
    m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m;
  };
  cap(0.2, 0.55, 0, 1.25, 0);                                     // 軀幹
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), mat); head.position.set(0, 1.78, 0); g.add(head);
  cap(0.08, 0.7, -0.12, 0.45, 0, 0, 0.04); cap(0.08, 0.7, 0.12, 0.45, 0, 0, -0.04); // 腿
  // 長擺：一個開口的圓錐，讓輪廓更有「衣擺」感
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 20, 1, true), mat); cloak.position.set(0, 0.85, 0); g.add(cloak);
  if (pose === 'raise') {          // 雙手高舉（托舉）
    cap(0.065, 0.6, -0.3, 1.95, 0, 0, 0.35); cap(0.065, 0.6, 0.3, 1.95, 0, 0, -0.35);
  } else if (pose === 'point') {   // 伸出一手向前
    cap(0.065, 0.6, -0.3, 1.25, 0, 0, 0.25); cap(0.065, 0.7, 0.24, 1.55, 0.35, -1.3, -0.2);
  } else if (pose === 'seal') {    // 雙手胸前結印
    cap(0.065, 0.45, -0.16, 1.45, 0.22, -1.1, 0.6); cap(0.065, 0.45, 0.16, 1.45, 0.22, -1.1, -0.6);
  } else {                          // 側身蓄力
    cap(0.065, 0.6, -0.32, 1.3, -0.15, 0.5, 0.4); cap(0.065, 0.6, 0.3, 1.35, 0.2, -0.8, -0.5);
  }
  g.scale.setScalar(scale);
  return g;
}

/** 巨大的半身守護靈（三階「骨架」槽位的抽象頂替）：胸廓肋骨狀的弧線＋肩甲 */
function abstractGiant(mat) {
  const g = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.9 - k * 0.06, 0.05, 8, 40, Math.PI * 1.3), mat);
    rib.position.set(0, 2.0 + k * 0.32, 0); rib.rotation.set(Math.PI / 2, 0, Math.PI * 0.85); g.add(rib);
  }
  const spine = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 2.2, 6, 10), mat); spine.position.set(0, 2.8, -0.6); g.add(spine);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 18), mat); skull.position.set(0, 4.5, 0); skull.scale.set(1, 1.15, 1); g.add(skull);
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), mat); sh.position.set(s * 1.25, 3.9, 0); sh.scale.set(1.2, 0.7, 1); g.add(sh);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.6, 6, 10), mat); arm.position.set(s * 1.5, 3.0, 0.4); arm.rotation.set(-0.6, 0, s * 0.4); g.add(arm);
  }
  g.scale.setScalar(1.3);
  return g;
}

const STYLE = {
  [BLACK]: { edge: 0x8f7cff, inner: 0x1b1f4a },
  white: { edge: 0xff8a1f, inner: 0xfff3c4 },
};
const FALLBACK_POSE = {
  phantom_sasuke_cursemark: 'charge', phantom_sasuke_young: 'seal', phantom_itachi: 'point', phantom_susanoo: 'giant',
  phantom_kakashi: 'charge', phantom_sakura: 'raise', phantom_jiraiya: 'raise', phantom_minato: 'raise',
};

export function createPhantoms(stage) {
  const group = new THREE.Group(); stage.scene.add(group);
  const live = new Set();       // { mat, mixer }
  stage.onFrame((dt, t) => { for (const L of live) { L.mat.uniforms.uTime.value = t; L.mixer?.update(dt); } });

  async function build(name, side) {
    const st = STYLE[side === BLACK ? BLACK : 'white'];
    const mat = ghostMaterial(st.edge, st.inner);
    const gltf = await loadModel(name);
    let obj, height, mixer = null, clips = {};
    if (gltf) {
      obj = cloneSkinned(gltf.scene);     // 有骨架的模型要用 SkeletonUtils 複製，骨頭才會跟著
      obj.traverse((o) => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
      const box = new THREE.Box3().setFromObject(obj); height = box.max.y - box.min.y;
      const target = name === 'phantom_susanoo' ? 6 : 1.8;
      obj.scale.setScalar(target / Math.max(height, 0.01)); height = target;
      if (gltf.animations?.length) {
        mixer = new THREE.AnimationMixer(obj);
        for (const c of gltf.animations) clips[c.name] = mixer.clipAction(c);
      }
    } else {
      const pose = FALLBACK_POSE[name] || 'charge';
      obj = pose === 'giant' ? abstractGiant(mat) : abstractFigure(pose, mat);
      height = pose === 'giant' ? 6.3 : 1.9;
    }
    mat.uniforms.uH.value = height;
    return { obj, mat, height, mixer, clips };
  }

  /**
   * 召喚：在 at（世界座標）後方出現，scale 倍放大，停留 holdMs 後散去。
   * 回傳 Promise（演出結束）。
   */
  async function summon(name, side, at, { scale = 1, holdMs = 1200, offset = new THREE.Vector3() } = {}) {
    const { obj, mat, height, mixer, clips } = await build(name, side);
    const holder = new THREE.Group();
    holder.position.copy(at).add(offset);
    holder.scale.setScalar(scale);
    holder.lookAt(stage.camera.position.x, holder.position.y, stage.camera.position.z);
    holder.add(obj); group.add(holder);
    mat.uniforms.uBaseY.value = holder.position.y; mat.uniforms.uH.value = height * scale;
    const L = { mat, mixer }; live.add(L);
    // 動作：出現（0.6 秒，和掃描顯形同步）→ 姿勢（來回擺動）→ 消散（0.5 秒）
    const play = (name, { loop = false, fade = 0.15 } = {}) => {
      const a = clips[name]; if (!a) return;
      a.reset(); a.setLoop(loop ? THREE.LoopPingPong : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop;
      for (const other of Object.values(clips)) if (other !== a && other.isRunning()) other.crossFadeTo(a, fade, false);
      a.play();
    };
    play('Appear');
    await tween(600, (k) => { mat.uniforms.uReveal.value = k; }, { ease: ease.outCubic });
    play('Pose', { loop: true, fade: 0.2 });
    await wait(holdMs);
    play('Fade', { fade: 0.1 });
    await tween(500, (k) => { mat.uniforms.uFade.value = k; });
    group.remove(holder); live.delete(L); mixer?.stopAllAction(); mat.dispose();
  }

  let rot2 = { [BLACK]: 0, white: 0 };
  return {
    summon,
    /** 二階：輪替兩個槽位之一 */
    tier2(side, at) {
      const key = side === BLACK ? BLACK : 'white', list = SLOTS[key].tier2;
      const name = list[rot2[key]++ % list.length];
      const back = at.clone().sub(stage.camera.position).setY(0).normalize().multiplyScalar(1.6);
      return summon(name, side, at, { scale: 1.25, holdMs: 1000, offset: back });
    },
    /** 三階：兩個槽位同時出現 */
    tier3(side, at) {
      const key = side === BLACK ? BLACK : 'white', [a, b] = SLOTS[key].tier3;
      const toCam = stage.camera.position.clone().sub(at).setY(0).normalize();
      const right = new THREE.Vector3(-toCam.z, 0, toCam.x);
      const back = toCam.clone().multiplyScalar(-3.2);
      return Promise.all([
        summon(a, side, at, { scale: 1.6, holdMs: 1500, offset: back.clone().add(right.clone().multiplyScalar(-1.8)) }),
        summon(b, side, at, { scale: b === 'phantom_susanoo' ? 1.1 : 1.6, holdMs: 1500, offset: back.clone().add(right.clone().multiplyScalar(1.8)).add(new THREE.Vector3(0, 0, 0)) }),
      ]);
    },
  };
}
