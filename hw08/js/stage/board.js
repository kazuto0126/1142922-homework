// 3D 棋盤：石材盤面＋發光格線（9 路／13 路即時切換）、座標換算、點擊判定、游標預覽。
import * as THREE from 'three';
import { graniteTextures } from './textures.js';
import { wetness } from '../core/staging.js';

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
  let slab = null, face = null, barrier = null, frame = null, n = 9, cell = cellSize(9), half = 0;

  function build(size) {
    n = size; cell = cellSize(n); half = (cell * (n - 1 + 1.2)) / 2;
    if (slab) { root.remove(slab, face, barrier, frame); slab.geometry.dispose(); face.geometry.dispose(); barrier.geometry.dispose(); frame.traverse((o) => o.geometry?.dispose()); gridMat.emissiveMap?.dispose(); gridMat.bumpMap?.dispose(); }
    const W = half * 2 + 0.3;
    slab = new THREE.Mesh(slabGeometry(W, W, 0.36), slabMat);
    slab.position.y = BOARD_Y - 0.008; slab.castShadow = true; slab.receiveShadow = true;
    gridMat.emissiveMap = gridTexture(n); gridMat.bumpMap = gridTexture(n, 2048, 'groove'); gridMat.needsUpdate = true;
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

  // 禁著點警示：整塊棋盤染紅（滑鼠停在禁著點上＝持續偏紅；按下去＝閃一下更紅再退回）
  const base = { grid: gridMat.color.clone(), gridE: gridMat.emissive.clone(), gridEI: gridMat.emissiveIntensity, slab: slabMat.color.clone() };
  const RED = { grid: new THREE.Color(0xc23440), gridE: new THREE.Color(0xff2a35), slab: new THREE.Color(0x8a2228) };
  let danger = 0, dangerHold = 0, dangerFlash = 0;
  // 雨越大盤面越濕：石頭變深、表面變得像鏡子一樣反光（天光、閃電、棋子的光都會映在上面）
  let wet = 0;
  const DRY = { slabR: slabMat.roughness, slabCC: slabMat.clearcoat, slabCCR: slabMat.clearcoatRoughness, gridR: gridMat.roughness, gridCC: gridMat.clearcoat, gridCCR: gridMat.clearcoatRoughness };
  const wetCol = { grid: new THREE.Color(), slab: new THREE.Color() };
  // 紅色警示層：蓋在盤面上一層半透明的紅光（中間淡、邊緣濃），石材再暗也看得出變紅
  const dangerMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uTime; varying vec2 vUv;
      void main(){ vec2 q = abs(vUv - 0.5) * 2.0; float edge = smoothstep(0.55, 1.0, max(q.x, q.y));
        float scan = 0.5 + 0.5 * sin((vUv.x + vUv.y) * 40.0 - uTime * 10.0);
        float a = uK * (0.42 + edge * 0.45 + scan * 0.06);
        gl_FragColor = vec4(mix(vec3(0.62, 0.02, 0.06), vec3(1.0, 0.15, 0.18), edge), a); }`,
  });
  const dangerPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dangerMat);
  dangerPlane.renderOrder = 2; dangerPlane.visible = false; root.add(dangerPlane);
  stage.onFrame((dt, t, storm = 0) => {
    const wantWet = wetness(storm);
    wet += (wantWet - wet) * Math.min(1, dt * (wantWet > wet ? 0.18 : 2));   // 慢慢淋濕；重新開局時很快變乾
    const lerp = (a, b) => a + (b - a) * wet;
    slabMat.roughness = lerp(DRY.slabR, 0.2); slabMat.clearcoat = lerp(DRY.slabCC, 1); slabMat.clearcoatRoughness = lerp(DRY.slabCCR, 0.04);
    gridMat.roughness = lerp(DRY.gridR, 0.16); gridMat.clearcoat = lerp(DRY.gridCC, 1); gridMat.clearcoatRoughness = lerp(DRY.gridCCR, 0.035);
    wetCol.grid.copy(base.grid).multiplyScalar(1 - 0.38 * wet); wetCol.slab.copy(base.slab).multiplyScalar(1 - 0.35 * wet);
    dangerFlash = Math.max(0, dangerFlash - dt * 1.6);
    const want = Math.max(dangerHold, dangerFlash);
    danger += (want - danger) * Math.min(1, dt * (want > danger ? 18 : 6));
    if (danger < 0.002) danger = 0;
    const k = danger * (0.9 + 0.1 * Math.sin(t * 14));   // 帶一點警報閃爍
    gridMat.color.copy(wetCol.grid).lerp(RED.grid, k);
    gridMat.emissive.copy(base.gridE).lerp(RED.gridE, k);
    gridMat.emissiveIntensity = base.gridEI + k * 0.55;
    slabMat.color.copy(wetCol.slab).lerp(RED.slab, k * 0.8);
    dangerMat.uniforms.uK.value = k; dangerMat.uniforms.uTime.value = t;
    dangerPlane.visible = k > 0.003;
    if (dangerPlane.visible) { dangerPlane.position.set(0, BOARD_Y + 0.003, 0); dangerPlane.scale.set(half * 2, 1, half * 2); }
    barrier.material.uniforms.uTime.value = t;
    barrier.material.uniforms.uPulse.value *= Math.pow(0.1, dt);
  });

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y), hit = new THREE.Vector3();
  // 畫布位置快取：視窗大小改變／捲動時才重新量（滑鼠移動時呼叫 getBoundingClientRect 可能強制重排版）
  let rect = null;
  const canvasRect = () => rect || (rect = stage.renderer.domElement.getBoundingClientRect());
  addEventListener('resize', () => { rect = null; });
  addEventListener('scroll', () => { rect = null; }, { passive: true });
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
      const r = canvasRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      // 畫面上看到的是加了運鏡位移（camOffset）的鏡頭，點擊判定也要用同一個位置
      const cam = stage.camera, off = stage.camOffset;
      if (off) { cam.position.add(off); cam.updateMatrixWorld(); }
      ray.setFromCamera(ndc, cam);
      if (off) { cam.position.sub(off); cam.updateMatrixWorld(); }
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
    /** 禁著點警示：hold＝持續強度（0 關閉），flash()＝按到禁著點時閃一下 */
    setDanger(hold) { dangerHold = hold; },
    dangerPlane,
    flashDanger() { dangerFlash = 1; },
    pulse(k = 1) { barrier.material.uniforms.uPulse.value = Math.max(barrier.material.uniforms.uPulse.value, k); },
  };
  return api;
}
