// 棋子：黑＝雷電球（內蘊高壓電流的暗靛球體＋外層電弧），白＝旋風球（高速旋轉的蒼藍查克拉＋金白外環）。
// 全部是 Shader，沒有貼圖；最近幾手的黑子另外畫會跳動的電弧線。
import * as THREE from 'three';
import { BLACK, WHITE } from '../go/board.js';

/** 落子：棋子從空中落到盤面所需時間。落子特效的衝擊與落子音效的撞擊都對齊這一刻。 */
export const LAND_MS = 260;
import { BOARD_Y } from './board.js';
import { tween, ease } from './tween.js';
import { shadowDot, softDot } from './textures.js';
import { PAINT, tone, spark } from './paint.js';
import { ORDER } from '../core/drawOrder.js';

const NOISE = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }`;

const VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vL; varying vec3 vW;
  void main(){ vL = position; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

// 黑子（千鳥）：近乎全黑的球體，裡面竄著紫白色的高壓電流，外緣一圈紫色電光
function chidoriMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uBounce: { value: new THREE.Color() } },
    vertexShader: VERT,
    fragmentShader: `uniform float uTime, uPower; uniform vec3 uBounce; varying vec3 vN, vV, vL, vW; ${NOISE}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float fres = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        vec3 p = vL * 2.6 + vW * 1.7;
        float t = floor(uTime * 14.0);                       // 電流每 70ms 跳一次
        float n = n3(p + vec3(0.0, t * 1.7, t * 0.9)), m = n3(p * 2.1 - vec3(t * 0.6, 0.0, t));
        float arc = smoothstep(0.014, 0.0, abs(n - 0.5)), arc2 = smoothstep(0.009, 0.0, abs(m - 0.5));
        float halo = smoothstep(0.06, 0.0, abs(n - 0.5)) * 0.22;   // 電流周圍的紫色暈
        float flick = 0.7 + 0.3 * sin(uTime * 37.0 + vW.x * 9.0);
        // 黑曜般的本體：上方一點點冷色天光反射，其餘接近純黑
        vec3 body = mix(vec3(0.006, 0.005, 0.012), vec3(0.03, 0.028, 0.05), smoothstep(-0.2, 0.9, N.y));
        body += vec3(0.5, 0.45, 0.6) * pow(max(dot(reflect(-V, N), normalize(vec3(-0.2, 1.0, -0.4))), 0.0), 40.0) * 0.35;
        vec3 core = vec3(0.92, 0.86, 1.0), violet = vec3(0.62, 0.38, 1.0);
        vec3 col = body;
        col += (core * arc + violet * (arc2 * 0.8 + halo)) * 0.95 * flick * uPower;
        // 深度：沿視線往球心再取三層電流，越深越暗、越偏紫，看起來電是在球「裡面」竄
        for (int l = 1; l <= 2; l++) {
          float fl = float(l), d = fl * 0.22;
          vec3 pi = (vL - V * d) * 2.6 + vW * 1.7 + vec3(fl * 3.7);
          float ni = n3(pi + vec3(0.0, t * 1.3 + fl, t * 0.7));
          float ai = smoothstep(0.011 + fl * 0.004, 0.0, abs(ni - 0.5));
          col += mix(core, violet, 0.55 + fl * 0.15) * ai * (0.3 / (fl * fl)) * flick * uPower * (1.0 - fres);
        }
        col += violet * pow(fres, 4.0) * 0.75 * (0.85 + 0.15 * flick);
        // 盤面會發光：球的下緣映上一圈暖色
        col += uBounce * smoothstep(0.15, -0.95, N.y) * (0.25 + 0.75 * fres);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// 白子（螺旋丸）：亮藍白的核心，外面一層高速旋轉、像刀刃一樣細的藍色風切線
function rasenganMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uBounce: { value: new THREE.Color() },
      uDeep: { value: tone(0x0b3cb8) }, uMid: { value: tone(0x1f7cf0) }, uCore: { value: tone(0x3ea2ff) }, uHot: { value: spark(0xf2faff) } },
    vertexShader: VERT,
    fragmentShader: `uniform float uTime, uPower; uniform vec3 uBounce, uDeep, uMid, uCore, uHot; varying vec3 vN, vV, vL, vW; ${NOISE}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float fres = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        vec3 p = normalize(vL);
        float a = atan(p.z, p.x), lat = p.y;
        // 風切：沿著球面陡斜纏繞的細線，被氣流切成一段一段前尖後拖的弧（不是整圈的線）
        float spin = uTime * 7.5;
        float blade = 0.0;
        for (int b = 0; b < 3; b++) {
          float fb = float(b);
          float dens = 3.0 + fb * 2.0, tilt = 4.5 - fb * 1.3, sp = 0.6 + fb * 0.35;
          float u = fract((a + lat * tilt) / 6.28318 * dens - spin * sp + fb * 0.37);
          float line = smoothstep(0.0, 0.02, u) * pow(1.0 - u, 14.0 + fb * 8.0);           // 前緣銳利、尾巴拖出去
          float seg = smoothstep(0.38, 0.66, n3(vec3(a * 2.0 - spin * sp * 1.3, lat * 3.0 + fb * 5.0, fb * 3.1 + uTime * 0.4)));
          blade += line * seg * (1.0 - fb * 0.25);
        }
        blade *= smoothstep(0.98, 0.6, abs(lat));                                              // 兩極不畫，免得收成一點
        float swirl = 0.5 + 0.5 * sin(a * 3.0 + lat * 6.0 - uTime * 9.0) * smoothstep(1.0, 0.7, abs(lat));   // 兩極收掉，不然會擠成一個尖點
        // 本體是深藍的旋渦，中心透出亮藍；白色只留給風切線與外緣。顏色和放大版的螺旋丸同一組，在淺色玉石上夠鮮明
        vec3 col = mix(uCore, mix(uDeep, uMid, swirl), smoothstep(0.0, 0.5, fres)) * (0.7 + 0.3 * smoothstep(-0.8, 0.7, N.y));
        col = mix(col, uHot, clamp(blade * 1.5 * uPower, 0.0, 1.0));
        // 半透明的旋風：往球裡看進去，還有幾層轉得更快的氣流，越靠中心越亮
        for (int l = 1; l <= 3; l++) {
          float fl = float(l);
          vec3 qi = vL - V * (fl * 0.2);
          float ri = length(qi); vec3 pn = qi / max(ri, 1e-3);
          float ai = atan(pn.z, pn.x), li = pn.y;
          float ui = fract((ai + li * (5.0 + fl)) / 6.28318 * (2.0 + fl) - uTime * (1.4 + fl * 0.5));
          float bi = smoothstep(0.0, 0.05, ui) * pow(1.0 - ui, 10.0) * smoothstep(1.0, 0.25, ri);
          col += mix(uCore, uHot, bi) * bi * (0.3 / fl) * uPower;
        }
        col = mix(col, uDeep * 0.7, pow(fres, 3.0) * 0.55);   // 外緣收一圈深藍：和盤面分得開，也更像一顆球
        // 盤面會發光：球的下緣映上一圈暖色
        col += uBounce * smoothstep(0.15, -0.95, N.y) * (0.25 + 0.75 * fres);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// 白子外圈的風刃環：幾道細長、銳利的弧，像被氣流割開的空氣
function windRingMaterial() {
  return new THREE.ShaderMaterial({
    ...PAINT, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uMid: { value: tone(0x1f7cf0) }, uHot: { value: spark(0xf2faff) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uMid, uHot; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float u = fract(a / 6.28318 * 4.0 + r * 0.9 - uTime * 1.9);
        float blade = smoothstep(0.0, 0.03, u) * pow(1.0 - u, 9.0);          // 前緣銳利、尾巴拖長
        float band = smoothstep(0.48, 0.62, r) * smoothstep(1.0, 0.74, r);
        float alpha = blade * band * 0.8;
        gl_FragColor = vec4(mix(uMid, uHot, blade * blade * 0.8) * alpha, alpha);
      }`,
  });
}

export function createStones(stage, board) {
  const root = new THREE.Group();
  stage.addTop(root);
  const matB = chidoriMaterial(), matW = rasenganMaterial(), matRing = windRingMaterial();
  const sphere = new THREE.SphereGeometry(1, 40, 28), ringGeo = new THREE.PlaneGeometry(1, 1);
  // 接觸陰影＋落在盤面上的光：讓棋子「坐」在石頭上，而不是浮著
  const padGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowTex = shadowDot(128), glowTex = softDot(128);
  const glowB = new THREE.Color(0x8a5cff), glowW = new THREE.Color(0x3f8dff);
  ringGeo.rotateX(-Math.PI / 2);
  const stones = new Map();   // point → { group, color }
  const order = [];           // 最近落下的黑子（電弧用）

  // 黑子的跳動電弧
  const ARC_STONES = 8, ARCS = 4, SEG = 7;
  const arcPos = new Float32Array(ARC_STONES * ARCS * SEG * 2 * 3);
  const arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3));
  const arcs = new THREE.LineSegments(arcGeo, new THREE.LineBasicMaterial({ color: tone(0x8a4bff), transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }));
  arcs.frustumCulled = false;
  root.add(arcs);
  let arcTimer = 0;
  function rebuildArcs() {
    let k = 0;
    const recent = order.filter((i) => stones.get(i)?.color === BLACK).slice(-ARC_STONES);
    for (const i of recent) {
      const s = stones.get(i), c = s.group.position, r = s.radius;
      for (let a = 0; a < ARCS; a++) {
        const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI;
        let px = c.x + Math.cos(th) * Math.sin(ph) * r, py = c.y + Math.cos(ph) * r, pz = c.z + Math.sin(th) * Math.sin(ph) * r;
        const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
        for (let sg = 0; sg < SEG; sg++) {
          const step = r * (0.1 + Math.random() * 0.12);   // 短短幾道貼著球跳，拉長了像頭髮
          const nx = px + dir.x * step + (Math.random() - 0.5) * r * 0.35, ny = py + dir.y * step + (Math.random() - 0.5) * r * 0.35, nz = pz + dir.z * step + (Math.random() - 0.5) * r * 0.35;
          arcPos.set([px, py, pz, nx, ny, nz], k); k += 6;
          px = nx; py = ny; pz = nz;
        }
      }
    }
    arcPos.fill(0, k);
    arcGeo.attributes.position.needsUpdate = true;
    arcGeo.setDrawRange(0, k / 3);
  }

  stage.onFrame((dt, t) => {
    matB.uniforms.uTime.value = t; matW.uniforms.uTime.value = t; matRing.uniforms.uTime.value = t;
    const lit = board.glow;   // 盤面自己發的光有多亮（越夜越亮）
    matB.uniforms.uBounce.value.setRGB(0.5, 0.32, 0.15).multiplyScalar(lit); matW.uniforms.uBounce.value.setRGB(0.34, 0.24, 0.16).multiplyScalar(lit);
    arcTimer -= dt;
    if (arcTimer <= 0) { arcTimer = 0.07; rebuildArcs(); }
    for (const s of stones.values()) {
      if (s.color === WHITE) s.ring.rotation.y += dt * 7;
      // 陰影與地面光固定貼在盤面上；棋子離盤面越高，陰影越淡越散
      const lift = Math.max(0, s.group.position.y - BOARD_Y), sc = s.group.scale.x || 1;
      s.shadow.position.y = s.glow.position.y = (BOARD_Y + 0.002 - s.group.position.y) / (s.group.scale.y || 1);
      const k = 1 / (1 + lift * 1.6);
      s.shadow.material.opacity = 0.78 * k; s.shadow.scale.setScalar(s.radius * 3.1 * (1 + lift * 0.5) / sc);
      s.glow.material.opacity = (s.color === BLACK ? 0.2 : 0.24) * k * (0.85 + 0.15 * Math.sin(t * 9 + s.radius * 40 + s.group.position.x));
      s.glow.position.y += 0.001;
    }
  });

  function make(i, color) {
    const g = new THREE.Group();
    const r = board.cell * 0.36;   // 棋子之間留出空隙，不會擠成一團
    const ball = new THREE.Mesh(sphere, color === BLACK ? matB : matW);
    ball.scale.set(r, r * 0.88, r);
    ball.position.y = r * 0.88;
    ball.castShadow = true; ball.renderOrder = ORDER.stones;
    g.add(ball);
    let ring = null;
    if (color === WHITE) {
      ring = new THREE.Mesh(ringGeo, matRing);
      ring.scale.setScalar(r * 3.0); ring.position.y = r * 0.88;
      g.add(ring);
    }
    const shadow = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ color: 0x120a10, alphaMap: shadowTex, transparent: true, opacity: 0.78, depthWrite: false }));
    shadow.scale.setScalar(r * 3.1); shadow.renderOrder = 1;
    const glow = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ color: color === BLACK ? glowB : glowW, map: glowTex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.scale.setScalar(r * 3.1); glow.renderOrder = 2;
    g.add(shadow, glow);
    g.position.copy(board.pos(i, BOARD_Y));
    return { group: g, ball, ring, color, radius: r, shadow, glow };
  }

  const api = {
    root,
    has: (i) => stones.has(i),
    get: (i) => stones.get(i),
    /** 落子。animate：從上方落下並回彈 */
    add(i, color, { animate = true } = {}) {
      if (stones.has(i)) api.remove(i, { instant: true });
      const s = make(i, color);
      stones.set(i, s); root.add(s.group);
      order.push(i); if (order.length > 64) order.shift();
      if (animate) {
        const y0 = s.group.position.y;
        s.group.position.y = y0 + 2.2; s.group.scale.setScalar(0.4);
        tween(LAND_MS, (k) => { s.group.position.y = y0 + 2.2 * (1 - k); s.group.scale.setScalar(0.4 + 0.6 * k); }, { ease: ease.inCubic })
          .then(() => tween(220, (k) => { const b = Math.sin(k * Math.PI) * 0.18; s.group.scale.set(1 + b, 1 - b, 1 + b); }));
      }
      return s;
    },
    /** 移除並回傳世界座標（特效用） */
    remove(i, { instant = false } = {}) {
      const s = stones.get(i);
      if (!s) return null;
      stones.delete(i);
      const p = s.group.position.clone();
      if (instant) { root.remove(s.group); return p; }
      tween(240, (k) => { s.group.scale.setScalar(1 - k); s.group.position.y = p.y + k * 0.4; }, { ease: ease.inCubic }).then(() => root.remove(s.group));
      return p;
    },
    /** 讓盤面與棋局一致（悔棋、換路數、重新開始） */
    sync(boardState) {
      for (const [i, s] of [...stones]) if (boardState.stones[i] !== s.color) api.remove(i, { instant: true });
      for (let i = 0; i < boardState.area; i++) {
        const c = boardState.stones[i];
        if (c && !stones.has(i)) api.add(i, c, { animate: false });
      }
    },
    /**
     * 某一方的子一顆接一顆慢慢消散（往上飄、縮小），從離中心最遠的開始。
     * onEach(worldPos) 每顆開始消散時呼叫（放粒子用）。回傳全部消失後 resolve。
     */
    dissolve(color, { ms = 1500, stagger = 220, onEach } = {}) {
      const list = [...stones].filter(([, s]) => s.color === color)
        .sort((a, b) => b[1].group.position.lengthSq() - a[1].group.position.lengthSq());
      return Promise.all(list.map(([i, s], n) => new Promise((res) => setTimeout(() => {
        if (stones.get(i) !== s) return res();   // 中途被清掉（再戰一局）
        stones.delete(i);
        const p = s.group.position.clone();
        onEach?.(p.clone().setY(p.y + s.radius));
        tween(ms, (k) => { s.group.scale.setScalar(1 - k); s.group.position.y = p.y + k * 0.9; s.shadow.material.opacity = 0.78 * (1 - k); s.glow.material.opacity = 0.3 * (1 - k); }, { ease: ease.inOutCubic })
          .then(() => { root.remove(s.group); res(); });
      }, n * stagger))));
    },
    clear() { for (const i of [...stones.keys()]) api.remove(i, { instant: true }); order.length = 0; },
    /** 被氣浪推得微晃（白子落下時周圍棋子） */
    wobble(center, radius = 2.5, amount = 0.12) {
      for (const [i, s] of stones) {
        // 用棋盤上的靜止位置算（剛落下、還在半空的子不能被當成基準，否則會卡在空中）
        const base = board.pos(i, BOARD_Y);
        const d = Math.hypot(base.x - center.x, base.z - center.z);
        if (d < 0.01 || d > radius) continue;
        const k = amount * (1 - d / radius), dir = base.clone().sub(center).setY(0).normalize();
        tween(420, (u) => { const w = Math.sin(u * Math.PI * 3) * (1 - u) * k; s.group.position.set(base.x + dir.x * w, base.y + Math.abs(w) * 0.6, base.z + dir.z * w); });
      }
    },
    all: () => stones,
  };
  return api;
}
