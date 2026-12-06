// 3D 棋盤：石材盤面＋發光格線（9 路／13 路即時切換）、座標換算、點擊判定、游標預覽。
import * as THREE from 'three';
import { graniteTextures } from './textures.js';

export const BOARD_Y = 0.36;          // 盤面高度（棋子底部）

export function cellSize(n) { return n === 9 ? 0.92 : 0.68; }   // 盤面放大：9 路邊長約 8.5 m、13 路約 9 m（仍在石台內）

/** 格線圖：glow 模式黑底白線（發光鑲嵌）；groove 模式白底、線條處是柔和的凹槽（凹凸貼圖，看起來是刻進石頭裡） */
function gridTexture(n, px = 2048, mode = 'glow') {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const x = c.getContext('2d');
  const groove = mode === 'groove';
  x.fillStyle = groove ? '#fff' : '#000'; x.fillRect(0, 0, px, px);
  if (groove) x.filter = `blur(${px / 1100}px)`;
  const margin = px * (0.6 / (n - 1 + 1.2)), step = (px - 2 * margin) / (n - 1);
  x.strokeStyle = groove ? '#000' : '#fff'; x.lineCap = 'square';
  for (let k = 0; k < n; k++) {
    const w = (k === 0 || k === n - 1 ? px / 420 : px / 700) * (groove ? 2.2 : 1);
    x.lineWidth = w;
    x.beginPath(); x.moveTo(margin, margin + k * step); x.lineTo(px - margin, margin + k * step); x.stroke();
    x.beginPath(); x.moveTo(margin + k * step, margin); x.lineTo(margin + k * step, px - margin); x.stroke();
  }
  const stars = n === 9 ? [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]] : [[3, 3], [9, 3], [6, 6], [3, 9], [9, 9]];
  x.fillStyle = groove ? '#000' : '#fff';
  for (const [a, b] of stars) { x.beginPath(); x.arc(margin + a * step, margin + b * step, px / (groove ? 120 : 160), 0, Math.PI * 2); x.fill(); }
  // 外框的查克拉刻線
  x.lineWidth = px / 900; x.globalAlpha = 0.6;
  x.strokeRect(margin * 0.45, margin * 0.45, px - margin * 0.9, px - margin * 0.9);
  const t = new THREE.CanvasTexture(c); if (!groove) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}

/** 圓角倒角的石板（ExtrudeGeometry），上表面在 y = 0 */
function slabGeometry(w, d, h, r = 0.14, bevel = 0.05) {
  const s = new THREE.Shape(), x0 = -w / 2 + bevel, z0 = -d / 2 + bevel, x1 = w / 2 - bevel, z1 = d / 2 - bevel, rr = Math.max(0.01, r - bevel);
  s.moveTo(x0 + rr, z0); s.lineTo(x1 - rr, z0); s.quadraticCurveTo(x1, z0, x1, z0 + rr); s.lineTo(x1, z1 - rr); s.quadraticCurveTo(x1, z1, x1 - rr, z1);
  s.lineTo(x0 + rr, z1); s.quadraticCurveTo(x0, z1, x0, z1 - rr); s.lineTo(x0, z0 + rr); s.quadraticCurveTo(x0, z0, x0 + rr, z0);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 6 });
  g.rotateX(Math.PI / 2); g.translate(0, -bevel, 0);
  // 用世界座標當 UV（各面紋理比例一致）
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getY(i) * 0.7) * 0.16, (p.getZ(i) - p.getY(i) * 0.7) * 0.16);
  g.computeVertexNormals();
  return g;
}

export function createBoard(stage) {
  const root = new THREE.Group();
  stage.scene.add(root);
  // 盤身：深色玄武岩，打磨過、帶一層薄薄的亮面（反射天色）；盤面同一塊石頭，格線是刻進去再嵌入微光
  const stone = graniteTextures({ seed: 51, tint: 0x3b3940, repeat: 1, moss: 0.0 });
  const slabMat = new THREE.MeshPhysicalMaterial({ map: stone.map, bumpMap: stone.bump, bumpScale: 0.25, roughnessMap: stone.rough, roughness: 0.62, metalness: 0.0,
    color: 0x5e5b63, clearcoat: 0.55, clearcoatRoughness: 0.3 });
  const faceStone = graniteTextures({ seed: 53, tint: 0x45424b, repeat: 1, moss: 0.0 });
  const gridMat = new THREE.MeshPhysicalMaterial({ map: faceStone.map, roughnessMap: faceStone.rough, roughness: 0.5, metalness: 0.0, color: 0x6a6670,
    clearcoat: 0.5, clearcoatRoughness: 0.38, bumpScale: 2.2, emissive: 0xd8c8a0, emissiveIntensity: 0.2 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb08a55, metalness: 1, roughness: 0.34 });

  // ---------- 查克拉地脈：格線凹槽裡流動的查克拉 ----------
  // 1) 勢力（開啟「勢力」時）：每個交叉點的歸屬（黑方視角 -1..1）放進一張 n×n 的貼圖，線性內插後沿著格線上色：
  //    佐助的地盤流紫色電流、鳴人的地盤流橘色查克拉，交界處互相推擠、閃爍。
  // 2) 落子脈衝（一直都有）：光沿著格線從新落下的子往外擴散（沿格線走，所以是菱形的一圈）。
  const CK = {
    uOwnTex: { value: null }, uFlow: { value: 0 }, uTime: { value: 0 },
    uN: { value: 9 }, uM: { value: 0.1 }, uStep: { value: 0.1 },
    uPulseA: { value: new THREE.Vector4(0, 0, -99, 0) }, uPulseB: { value: new THREE.Vector4(0, 0, -99, 0) },
    uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() },
  };
  const COL_BLACK = new THREE.Color(0.42, 0.16, 1.0), COL_WHITE = new THREE.Color(1.0, 0.36, 0.05);
  let ownData = null, ownCur = null, ownTarget = null;
  function buildOwn(size) {
    ownData = new Uint8Array(size * size * 4); ownCur = new Float32Array(size * size); ownTarget = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) { ownData[i * 4] = 128; ownData[i * 4 + 3] = 255; }
    CK.uOwnTex.value?.dispose();
    const t = new THREE.DataTexture(ownData, size, size, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    CK.uOwnTex.value = t;
  }
  gridMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, CK);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uOwnTex; uniform float uFlow, uTime, uN, uM, uStep;
      uniform vec4 uPulseA, uPulseB; uniform vec3 uColA, uColB;
      float ckHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      // 沿格線的菱形波：距離用曼哈頓距離（查克拉只能沿著刻線走）
      float ckPulse(vec2 g, vec4 P){
        float age = uTime - P.z; if (age < 0.0 || age > 2.6) return 0.0;
        float d = abs(g.x - P.x) + abs(g.y - P.y), front = age * 5.5;
        float band = exp(-pow((d - front) * 1.6, 2.0)) + 0.35 * exp(-pow((d - front * 0.6) * 2.2, 2.0));
        return band * P.w * exp(-age * 1.4) * exp(-d * 0.12);
      }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec2 uvB = vEmissiveMapUv;
        vec2 g = vec2(uvB.x - uM, 1.0 - uvB.y - uM) / uStep;            // 交叉點座標（0..n-1）
        // 離最近刻線的距離（格子單位），算出細亮的線芯＋溢到石面上的柔光
        float dH = abs(fract(g.y + 0.5) - 0.5), dV = abs(fract(g.x + 0.5) - 0.5);
        float inH = step(-0.02, g.x) * step(g.x, uN - 0.98), inV = step(-0.02, g.y) * step(g.y, uN - 0.98);
        float dl = min(mix(9.0, dH, inH), mix(9.0, dV, inV));
        float inside = step(-0.25, g.x) * step(-0.25, g.y) * step(g.x, uN - 0.75) * step(g.y, uN - 0.75);
        float px = fwidth(g.x) * 1.2;
        float core = (1.0 - smoothstep(0.012, 0.012 + px, dl)) * inside;
        float halo = exp(-dl * dl / 0.006) * inside;
        float line = core + halo * 0.45;
        // 勢力：歸屬內插 → 顏色與強度；交界（|own| 小）處閃爍
        float own = texture2D(uOwnTex, (g + 0.5) / uN).r * 2.0 - 1.0;
        float k = smoothstep(0.08, 0.7, abs(own));
        vec3 side = own > 0.0 ? vec3(0.42, 0.16, 1.0) : vec3(1.0, 0.36, 0.05);
        // 流動：亮點沿著線往外跑（橫線沿 x、直線沿 y），速度依強弱
        float onH = smoothstep(0.12, 0.0, abs(fract(g.y + 0.5) - 0.5)), onV = smoothstep(0.12, 0.0, abs(fract(g.x + 0.5) - 0.5));
        float sp = own > 0.0 ? 1.6 : 1.1;
        float flowH = pow(0.5 + 0.5 * sin(g.x * 4.2 - uTime * sp * 3.0 + floor(g.y + 0.5) * 1.7), 6.0);
        float flowV = pow(0.5 + 0.5 * sin(g.y * 4.2 - uTime * sp * 3.0 + floor(g.x + 0.5) * 2.3), 6.0);
        float flow = max(onH * flowH, onV * flowV);
        float crackle = own > 0.0 ? step(0.93, ckHash(floor(g * 7.0) + floor(uTime * 12.0))) : 0.0;   // 紫電的劈啪
        float contest = (1.0 - smoothstep(0.05, 0.35, abs(own))) * step(0.12, abs(own) + 0.12) * (0.5 + 0.5 * sin(uTime * 13.0 + g.x * 3.0 - g.y * 2.0));
        vec3 terr = side * line * (0.32 * k + flow * 1.5 * k + crackle * core * 1.4 * k)
                  + mix(vec3(0.42, 0.16, 1.0), vec3(1.0, 0.36, 0.05), 0.5 + 0.5 * sin(uTime * 7.0 + g.x)) * line * contest * 0.7;
        totalEmissiveRadiance *= 1.0 - 0.75 * uFlow * max(k, 0.5);    // 勢力開啟時，原本的淡金刻線讓位給雙方的顏色
        totalEmissiveRadiance += terr * uFlow;
        // 落子脈衝
        totalEmissiveRadiance += line * (uColA * ckPulse(g, uPulseA) + uColB * ckPulse(g, uPulseB)) * 1.6;
      }`);
  };
  let slab = null, face = null, barrier = null, frame = null, n = 9, cell = cellSize(9), half = 0;

  function build(size) {
    n = size; cell = cellSize(n); half = (cell * (n - 1 + 1.2)) / 2;
    if (slab) { root.remove(slab, face, barrier, frame); slab.geometry.dispose(); face.geometry.dispose(); barrier.geometry.dispose(); frame.traverse((o) => o.geometry?.dispose()); gridMat.emissiveMap?.dispose(); gridMat.bumpMap?.dispose(); }
    const W = half * 2 + 0.3;
    slab = new THREE.Mesh(slabGeometry(W, W, 0.36), slabMat);
    slab.position.y = BOARD_Y - 0.008; slab.castShadow = true; slab.receiveShadow = true;
    gridMat.emissiveMap = gridTexture(n); gridMat.bumpMap = gridTexture(n, 2048, 'groove'); gridMat.needsUpdate = true;
    { const m = 0.6 / (n - 1 + 1.2); CK.uN.value = n; CK.uM.value = m; CK.uStep.value = (1 - 2 * m) / (n - 1); }
    buildOwn(n); CK.uPulseA.value.z = CK.uPulseB.value.z = -99;
    // 盤面外圈的青銅鑲邊
    frame = new THREE.Group();
    const fw = 0.035, fh = 0.012, fo = half + 0.07;
    for (const [sx, sz, lx, lz] of [[0, -fo, fo * 2 + fw, fw], [0, fo, fo * 2 + fw, fw], [-fo, 0, fw, fo * 2 - fw], [fo, 0, fw, fo * 2 - fw]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(lx, fh, lz), bronze);
      b.position.set(sx, BOARD_Y - 0.01, sz); b.receiveShadow = true; frame.add(b);
    }
    face = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), gridMat);
    face.rotation.x = -Math.PI / 2; face.position.y = BOARD_Y - 0.006; face.receiveShadow = true;
    // 結界光幕：盤面四周半透明的 Fresnel 光牆
    const R = (half + 0.2) * Math.SQRT2, bgeo = new THREE.CylinderGeometry(R, R, 0.7, 4, 1, true);
    bgeo.rotateY(Math.PI / 4);
    barrier = new THREE.Mesh(bgeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uBias: { value: 0 }, uPulse: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, uBias, uPulse; varying vec2 vUv; varying vec3 vP;
        void main(){
          float side = smoothstep(-1.0, 1.0, vP.x * 0.4 + uBias * 1.5);
          vec3 col = mix(vec3(0.56, 0.49, 1.0), vec3(1.0, 0.54, 0.12), side);
          float a = pow(1.0 - vUv.y, 2.2) * (0.16 + 0.06 * sin(vUv.x * 60.0 + uTime * 2.0)) * (1.0 + uPulse * 3.0);
          gl_FragColor = vec4(col * a, a);
        }`,
    }));
    barrier.position.y = BOARD_Y + 0.15;
    root.add(slab, face, barrier, frame);
  }
  build(9);

  // 游標預覽（半透明圓盤）
  const ghost = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), new THREE.MeshBasicMaterial({ color: 0x8f7cff, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  ghost.rotation.x = -Math.PI / 2;
  root.add(ghost);

  let flowOn = false, pulseFlip = false;
  stage.onFrame((dt, t) => {
    CK.uTime.value = t;
    CK.uFlow.value += ((flowOn ? 1 : 0) - CK.uFlow.value) * Math.min(1, dt * 3);
    if (ownCur) {   // 勢力變化平滑過渡（約半秒），交界的推移看得出來
      let changed = false;
      for (let i = 0; i < ownCur.length; i++) {
        const d = ownTarget[i] - ownCur[i];
        if (Math.abs(d) > 0.004) { ownCur[i] += d * Math.min(1, dt * 4); ownData[i * 4] = Math.round((ownCur[i] * 0.5 + 0.5) * 255); changed = true; }
      }
      if (changed) CK.uOwnTex.value.needsUpdate = true;
    }
    barrier.material.uniforms.uTime.value = t;
    barrier.material.uniforms.uPulse.value *= Math.pow(0.1, dt);
  });

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y), hit = new THREE.Vector3();
  const api = {
    root,
    get n() { return n; },
    get cell() { return cell; },
    get half() { return half; },
    setSize(size) { if (size !== n) build(size); },
    /** 交叉點 i 的世界座標（盤面高度） */
    pos(i, y = BOARD_Y) {
      const x = i % n, z = Math.floor(i / n);
      return new THREE.Vector3((x - (n - 1) / 2) * cell, y, (z - (n - 1) / 2) * cell);
    },
    /** 螢幕座標（clientX/Y）→ 交叉點，盤外回傳 -1 */
    pick(clientX, clientY) {
      const r = stage.renderer.domElement.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, stage.camera);
      if (!ray.ray.intersectPlane(plane, hit)) return -1;
      const x = Math.round(hit.x / cell + (n - 1) / 2), z = Math.round(hit.z / cell + (n - 1) / 2);
      if (x < 0 || z < 0 || x >= n || z >= n) return -1;
      const p = api.pos(z * n + x);
      if (Math.hypot(p.x - hit.x, p.z - hit.z) > cell * 0.55) return -1;
      return z * n + x;
    },
    showGhost(i, color = 0x8f7cff) {
      if (i < 0) { ghost.material.opacity = 0; return; }
      ghost.position.copy(api.pos(i, BOARD_Y + 0.01)); ghost.scale.setScalar(cell / 0.74);
      ghost.material.color.set(color); ghost.material.opacity = 0.35;
    },
    setBias(b) { barrier.material.uniforms.uBias.value = b; },
    /** 查克拉地脈：on 顯示勢力流動；ownership 為黑方視角 -1..1（長度 n*n，index = z*n + x） */
    setFlow(on, ownership) {
      flowOn = on;
      if (ownership && ownTarget && ownership.length === ownTarget.length) ownTarget.set(ownership);
    },
    /** 落子時查克拉沿刻線擴散。color 1＝黑（紫）、2＝白（橘）；strength 1 一般、提子更強 */
    chakraPulse(i, color, strength = 1) {
      const P = pulseFlip ? CK.uPulseB : CK.uPulseA, C = pulseFlip ? CK.uColB : CK.uColA; pulseFlip = !pulseFlip;
      P.value.set(i % n, Math.floor(i / n), CK.uTime.value, strength);
      C.value.copy(color === 1 ? COL_BLACK : COL_WHITE);
    },
    pulse(k = 1) { barrier.material.uniforms.uPulse.value = Math.max(barrier.material.uniforms.uPulse.value, k); },
  };
  return api;
}
