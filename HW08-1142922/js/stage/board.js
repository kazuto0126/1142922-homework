// 3D 棋盤：透光玉石盤面（onyx.js）嵌在深色石座上（9 路／13 路即時切換）、座標換算、點擊判定、游標預覽。
import * as THREE from 'three';
import { graniteTextures } from './textures.js';
import { createOnyx, RIM } from './onyx.js';
import { wetness } from '../core/staging.js';
import { vivid } from '../core/vivid.js';
import { ORDER } from '../core/drawOrder.js';

export const BOARD_Y = 0.36;          // 盤面高度（棋子底部）

export function cellSize(n) { return n === 9 ? 0.92 : 0.68; }   // 盤面放大：9 路邊長約 8.5 m、13 路約 9 m（仍在石台內）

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
  stage.addTop(root);
  // 石座：深色玄武岩，打磨過、帶一層薄薄的亮面（反射天色），把中間會發光的玉石襯出來
  const stone = graniteTextures({ seed: 51, tint: 0x3b3940, repeat: 1, moss: 0.0 });
  const slabMat = new THREE.MeshPhysicalMaterial({ map: stone.map, bumpMap: stone.bump, bumpScale: 0.25, roughnessMap: stone.rough, roughness: 0.62, metalness: 0.0,
    color: 0x5e5b63, clearcoat: 0.55, clearcoatRoughness: 0.3 });
  const onyx = createOnyx(stage.renderer, { fine: (stage.getQuality?.().particles ?? 1) >= 0.7 });
  let slab = null, face = null, barrier = null, n = 9, cell = cellSize(9), half = 0;

  function build(size) {
    n = size; cell = cellSize(n); half = (cell * (n - 1 + 1.2)) / 2;
    if (slab) { root.remove(slab, face, barrier); slab.geometry.dispose(); face.geometry.dispose(); barrier.geometry.dispose(); }
    const E = half + RIM, W = E * 2 + 0.1;
    slab = new THREE.Mesh(slabGeometry(W, W, 0.36), slabMat);
    slab.position.y = BOARD_Y - 0.008; slab.castShadow = true; slab.receiveShadow = true; slab.renderOrder = ORDER.board + 1;
    face = new THREE.Mesh(new THREE.PlaneGeometry(E * 2, E * 2).rotateX(-Math.PI / 2), onyx.material);
    face.position.y = BOARD_Y - 0.004; face.receiveShadow = true; face.renderOrder = ORDER.board;
    onyx.setGrid(half, cell, n);
    // 結界光幕：盤面四周半透明的 Fresnel 光牆
    const R = (E + 0.03) * Math.SQRT2, bgeo = new THREE.CylinderGeometry(R, R, 0.7, 4, 1, true);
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
    root.add(slab, face, barrier);
  }
  build(9);

  // 游標預覽：這一手會落在哪裡（半透明的圓盤＋描邊，淺色玉石和琺瑯上都看得到）
  const ghost = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false,
    uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uCol: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uTime; uniform vec3 uCol, uDeep; varying vec2 vP;
      void main(){ float r = length(vP), aa = fwidth(r) + 1e-4, e = abs(r - 0.8);
        float ring = 1.0 - smoothstep(0.06, 0.06 + aa, e), edge = 1.0 - smoothstep(0.1, 0.1 + aa, e), fill = (1.0 - smoothstep(0.78, 0.8, r)) * (0.42 + 0.3 * r * r);
        float al = max(max(ring, edge * 0.85), fill) * uK * (0.9 + 0.1 * sin(uTime * 5.0));
        if (al < 0.004) discard; vec3 col = ring > 0.01 || edge < 0.01 ? uCol : uDeep; col = mix(col, uDeep, edge * (1.0 - ring)); gl_FragColor = vec4(col * al, al); }`,
  }));
  ghost.renderOrder = 5;
  root.add(ghost);

  // 禁著點警示：整塊棋盤染紅（滑鼠停在禁著點上＝持續偏紅；按下去＝閃一下更紅再退回）
  const base = slabMat.color.clone(), RED = new THREE.Color(0x8a2228);
  let danger = 0, dangerHold = 0, dangerFlash = 0;
  // 雨越大盤面越濕：石頭變深、表面變得像鏡子一樣反光（天光、閃電、棋子的光都會映在上面）
  let wet = 0;
  const DRY = { slabR: slabMat.roughness, slabCC: slabMat.clearcoat, slabCCR: slabMat.clearcoatRoughness, faceCC: onyx.material.clearcoat, faceCCR: onyx.material.clearcoatRoughness };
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
  stage.onFrame((dt, t, storm = 0, weather = null) => {
    const wantWet = wetness(storm);
    wet += (wantWet - wet) * Math.min(1, dt * (wantWet > wet ? 0.18 : 2));   // 慢慢淋濕；重新開局時很快變乾
    const lerp = (a, b) => a + (b - a) * wet;
    slabMat.roughness = lerp(DRY.slabR, 0.2); slabMat.clearcoat = lerp(DRY.slabCC, 1); slabMat.clearcoatRoughness = lerp(DRY.slabCCR, 0.04);
    onyx.material.clearcoat = lerp(DRY.faceCC, 0.9); onyx.material.clearcoatRoughness = lerp(DRY.faceCCR, 0.035);
    dangerFlash = Math.max(0, dangerFlash - dt * 1.6);
    const want = Math.max(dangerHold, dangerFlash);
    danger += (want - danger) * Math.min(1, dt * (want > danger ? 18 : 6));
    if (danger < 0.002) danger = 0;
    const k = danger * (0.9 + 0.1 * Math.sin(t * 14));   // 帶一點警報閃爍
    onyx.update(dt, t, { night: weather?.night ?? 0, wet, danger: k });
    slabMat.color.copy(base).multiplyScalar(1 - 0.35 * wet).lerp(RED, k * 0.8);
    dangerMat.uniforms.uK.value = k; dangerMat.uniforms.uTime.value = t; ghost.material.uniforms.uTime.value = t;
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
      const u = ghost.material.uniforms;
      if (i < 0) { u.uK.value = 0; return; }
      ghost.position.copy(api.pos(i, BOARD_Y + 0.012)); ghost.scale.setScalar(cell * 0.92);
      u.uCol.value.setRGB(...vivid(color), THREE.LinearSRGBColorSpace); u.uDeep.value.set(color).multiplyScalar(0.06); u.uK.value = 1;
    },
    setBias(b) { barrier.material.uniforms.uBias.value = b; },
    /** 禁著點警示：hold＝持續強度（0 關閉），flash()＝按到禁著點時閃一下 */
    setDanger(hold) { dangerHold = hold; },
    dangerPlane, onyx,
    /** 盤面自己發的光（0..1，越夜越亮） */
    get glow() { return onyx.uniforms.uGlow.value; },
    /** 玉石裡盪開一圈光（at：世界座標、hex：光的顏色） */
    ripple(at, hex, k = 1) { onyx.ripple(at.x, at.z, hex, k); },
    flashDanger() { dangerFlash = 1; },
    pulse(k = 1) { barrier.material.uniforms.uPulse.value = Math.max(barrier.material.uniforms.uPulse.value, k); },
  };
  return api;
}
