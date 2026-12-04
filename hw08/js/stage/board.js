// 3D 棋盤：石材盤面＋發光格線（9 路／13 路即時切換）、座標換算、點擊判定、游標預覽。
import * as THREE from 'three';
import { graniteTextures } from './textures.js';

export const BOARD_Y = 0.36;          // 盤面高度（棋子底部）

export function cellSize(n) { return n === 9 ? 0.74 : 0.6; }

function gridTexture(n, px = 2048) {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, px, px);
  const margin = px * (0.6 / (n - 1 + 1.2)), step = (px - 2 * margin) / (n - 1);
  x.strokeStyle = '#fff'; x.lineCap = 'square';
  for (let k = 0; k < n; k++) {
    const w = k === 0 || k === n - 1 ? px / 420 : px / 700;
    x.lineWidth = w;
    x.beginPath(); x.moveTo(margin, margin + k * step); x.lineTo(px - margin, margin + k * step); x.stroke();
    x.beginPath(); x.moveTo(margin + k * step, margin); x.lineTo(margin + k * step, px - margin); x.stroke();
  }
  const stars = n === 9 ? [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]] : [[3, 3], [9, 3], [6, 6], [3, 9], [9, 9]];
  x.fillStyle = '#fff';
  for (const [a, b] of stars) { x.beginPath(); x.arc(margin + a * step, margin + b * step, px / 160, 0, Math.PI * 2); x.fill(); }
  // 外框的查克拉刻線
  x.lineWidth = px / 900; x.globalAlpha = 0.6;
  x.strokeRect(margin * 0.45, margin * 0.45, px - margin * 0.9, px - margin * 0.9);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function createBoard(stage) {
  const root = new THREE.Group();
  stage.scene.add(root);
  const stone = graniteTextures({ seed: 51, tint: 0x4d4a55, repeat: 2, moss: 0.0 });
  const slabMat = new THREE.MeshStandardMaterial({ map: stone.map, bumpMap: stone.bump, bumpScale: 0.6, roughnessMap: stone.rough, roughness: 0.9, metalness: 0.05, color: 0xb8b4c4 });
  const gridMat = new THREE.MeshStandardMaterial({ color: 0x15161f, roughness: 0.55, metalness: 0.1, emissive: 0xc9d6ff, emissiveIntensity: 0.55, transparent: false });
  let slab = null, face = null, barrier = null, n = 9, cell = cellSize(9), half = 0;

  function build(size) {
    n = size; cell = cellSize(n); half = (cell * (n - 1 + 1.2)) / 2;
    if (slab) { root.remove(slab, face, barrier); slab.geometry.dispose(); face.geometry.dispose(); barrier.geometry.dispose(); gridMat.emissiveMap?.dispose(); }
    slab = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.3, 0.34, half * 2 + 0.3), slabMat);
    slab.position.y = BOARD_Y - 0.19; slab.castShadow = true; slab.receiveShadow = true;
    const grid = gridTexture(n);
    gridMat.emissiveMap = grid; gridMat.map = null; gridMat.needsUpdate = true;
    face = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), gridMat);
    face.rotation.x = -Math.PI / 2; face.position.y = BOARD_Y - 0.015; face.receiveShadow = true;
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
    root.add(slab, face, barrier);
  }
  build(9);

  // 游標預覽（半透明圓盤）
  const ghost = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), new THREE.MeshBasicMaterial({ color: 0x8f7cff, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  ghost.rotation.x = -Math.PI / 2;
  root.add(ghost);

  stage.onFrame((dt, t) => {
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
    pulse(k = 1) { barrier.material.uniforms.uPulse.value = Math.max(barrier.material.uniforms.uPulse.value, k); },
  };
  return api;
}
