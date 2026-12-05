// 終結谷：峽谷崖壁、河道、瀑布、水霧、兩座巨像、棋盤石台。
// 巨像與地形若有美術交付的 GLB（assets/models/statue_left.glb 等）就載入；沒有就用原創的程序化守護石像頂替。
import * as THREE from 'three';
import { graniteTextures, runeRingTexture, softDot } from './textures.js';
import { loadModel } from './models.js';

export const RIVER_Y = -6;
export const FALL_Z = -40;          // 瀑布所在的崖壁
export const STATUE_X = 17, STATUE_Z = -33, STATUE_BASE_Y = 9;

function stoneMaterial(opts = {}) {
  const t = graniteTextures(opts);
  return new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.0, roughnessMap: t.rough, roughness: 1, metalness: 0.02 });
}

/** 兩側崖壁＋瀑布所在的背壁：帶雜訊起伏的盒狀地形 */
function makeCliffs() {
  const g = new THREE.Group();
  const mat = stoneMaterial({ seed: 11, tint: 0x5f5a52, repeat: 6, moss: 0.45 });
  const wall = (w, h, d, x, y, z, seed) => {
    const geo = new THREE.BoxGeometry(w, h, d, Math.ceil(w / 1.5), Math.ceil(h / 1.5), Math.ceil(d / 1.5));
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const n = Math.sin(px * 0.31 + seed) * Math.cos(pz * 0.27 + seed * 2) * 1.2 + Math.sin(py * 0.6 + px * 0.2 + seed) * 0.6
        + Math.sin(px * 1.7 + py * 1.3 + pz * 0.9) * 0.25;
      p.setX(i, px + n * 0.8); p.setZ(i, pz + n * 0.8); p.setY(i, py + (py > 0 ? n * 0.5 : 0));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true;
    g.add(m);
  };
  // 左右崖壁（河道寬約 24）
  wall(30, 18, 90, -27, 0, -10, 1);
  wall(30, 18, 90, 27, 0, -10, 2);
  // 背壁（瀑布從這裡落下），中間留一道缺口
  wall(16, 20, 14, -15, 1, FALL_Z - 7, 3);
  wall(16, 20, 14, 15, 1, FALL_Z - 7, 4);
  wall(14, 14, 14, 0, -2.5, FALL_Z - 9, 5);
  return g;
}

/**
 * 平面鏡反射（同 three.js Reflector 的做法）：每幀從河面對稱的位置再拍一次場景，
 * 解析度只用畫面的 scale 倍；用斜切近裁面把水面以下的東西切掉。
 */
function makeMirror(mesh, scale = 0.5) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 0 });
  const cam = new THREE.PerspectiveCamera();
  const N = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), C = new THREE.Vector3(), rot = new THREE.Matrix4(), look = new THREE.Vector3();
  const view = new THREE.Vector3(), target = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const texMat = new THREE.Matrix4(), size = new THREE.Vector2();
  const state = { enabled: true, scale };
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (!state.enabled || camera.isOrthographicCamera || camera.userData.isMirror) return;
    P.setFromMatrixPosition(mesh.matrixWorld); C.setFromMatrixPosition(camera.matrixWorld);
    view.subVectors(P, C); if (view.dot(N) > 0) return;
    view.reflect(N).negate().add(P);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(C);
    target.subVectors(P, look).reflect(N).negate().add(P);
    cam.position.copy(view); cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(N); cam.lookAt(target);
    cam.far = camera.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.userData.isMirror = true;
    texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(mesh.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(N, P).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w;
    renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.round(size.x * state.scale)), h = Math.max(2, Math.round(size.y * state.scale));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    const u = mesh.material.uniforms; u.uTexMat.value.copy(texMat);
    mesh.visible = false;
    const prevRT = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, cam);
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.setRenderTarget(prevRT);
    mesh.visible = true;
  };
  return { texture: rt.texture, state };
}

function makeRiver() {
  const geo = new THREE.PlaneGeometry(26, 110, 1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uStorm: { value: 0 }, uBolt: { value: 0 }, uNight: { value: 0 },
      uSkyRef: { value: new THREE.Color(0.95, 0.55, 0.32) }, uKeyDir: { value: new THREE.Vector3(0.18, 0.07, -1).normalize() }, uKeyCol: { value: new THREE.Color(1, 0.7, 0.4) },
      tReflect: { value: null }, uTexMat: { value: new THREE.Matrix4() }, uHasRef: { value: 0 }, uAmb: { value: new THREE.Color(0.3, 0.25, 0.3) } }]),
    vertexShader: `uniform mat4 uTexMat; varying vec3 vPos; varying vec4 vRef;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vPos = wp.xyz; vRef = uTexMat * vec4(position, 1.0);
      vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uStorm, uBolt, uNight, uHasRef; uniform vec3 uSkyRef, uKeyDir, uKeyCol, uAmb; uniform sampler2D tReflect;
      varying vec3 vPos; varying vec4 vRef;
      #include <fog_pars_fragment>
      float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      // 水面高度：河水由瀑布往鏡頭方向（+z）流，越細的波流得越快；暴雨時更碎
      float height(vec2 p){
        float t = uTime, s = 1.0 + uStorm * 0.8;
        float h = noise(p * vec2(0.55, 0.22) - vec2(0.0, t * 0.9)) * 0.5;
        h += noise(p * vec2(1.3, 0.62) + vec2(t * 0.15, -t * 1.7)) * 0.25;
        h += noise(p * vec2(3.1, 1.9) + vec2(-t * 0.3, -t * 2.6)) * 0.13 * s;
        h += noise(p * vec2(7.3, 5.1) + vec2(t * 0.5, -t * 3.6)) * 0.07 * s;
        return h;
      }
      void main(){
        vec3 V = normalize(cameraPosition - vPos);
        float dist = length(cameraPosition - vPos);
        float e = 0.04;
        vec2 p = vPos.xz;
        float h0 = height(p), hx = height(p + vec2(e, 0.0)), hz = height(p + vec2(0.0, e));
        float amp = mix(0.55, 0.85, uStorm) / (1.0 + dist * 0.015);       // 遠處的細波看不清，法線收平（不會閃）
        vec3 N = normalize(vec3(-(hx - h0) / e * amp, 1.0, -(hz - h0) / e * amp));
        float NV = max(dot(N, V), 0.0);
        float F = 0.025 + 0.975 * pow(1.0 - NV, 5.0);
        // 反射：真的鏡像（崖壁、石像、天空、月亮），依法線擾動
        vec2 ruv = vRef.xy / vRef.w + N.xz * 0.06;
        vec3 refl = uHasRef > 0.5 ? texture2D(tReflect, ruv).rgb : uSkyRef;
        // 水體：深處吸收；淺淺透出一點環境色
        vec3 deep = mix(mix(vec3(0.012, 0.05, 0.06), vec3(0.004, 0.01, 0.018), uNight), vec3(0.012, 0.022, 0.03), uStorm);
        vec3 body = deep + uAmb * 0.05 * (0.5 + h0);
        vec3 col = mix(body, refl, clamp(F * 1.35 + 0.05, 0.0, 1.0));
        // 主光（夕陽或月亮）的反光：GGX 式的窄高光＋細碎光點
        vec3 H = normalize(V + uKeyDir);
        float NH = max(dot(N, H), 0.0), rough = mix(0.06, 0.03, uNight);
        float a2 = rough * rough, dd = NH * NH * (a2 - 1.0) + 1.0;
        float spec = a2 / (3.14159 * dd * dd) * F;
        col += uKeyCol * min(spec, 40.0) * 0.08;
        // 瀑布下方的白色湍流與河面的泡沫條紋（夜裡變成暗銀色）
        float foamZone = smoothstep(-28.0, -39.0, vPos.z);
        float churn = noise(p * vec2(1.6, 1.1) - vec2(0.0, uTime * 3.2)) * noise(p * 3.7 - vec2(uTime * 0.4, uTime * 4.1));
        float streak = smoothstep(0.7, 0.95, noise(vec2(p.x * 1.4, p.y * 0.22 - uTime * 1.2))) * smoothstep(0.55, 0.75, h0);
        float foam = clamp(foamZone * smoothstep(0.12, 0.45, churn) + streak * 0.22, 0.0, 1.0);
        vec3 foamCol = uAmb * 0.9 + uKeyCol * 0.12;
        col = mix(col, foamCol, foam * 0.75);
        col += vec3(0.5, 0.6, 0.85) * uBolt * 0.2 * (F + 0.2);
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, RIVER_Y, -5);
  m.userData.mirror = makeMirror(m, 0.5);
  mat.uniforms.tReflect.value = m.userData.mirror.texture;
  mat.uniforms.uHasRef.value = 1;
  return m;
}

function makeWaterfall() {
  const H = 11.6, W = 11;   // 從背壁缺口的岩唇（y≈4.5）落到河面
  const geo = new THREE.PlaneGeometry(W, H, 24, 24);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, Math.pow((H / 2 - y) / H, 2) * 2.2); } // 上方往前凸出、往下垂落
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uStorm: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } }]),
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uStorm; uniform vec3 uLight; varying vec2 vUv;
      #include <fog_pars_fragment>
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 uv = vUv;
        float flow = noise(vec2(uv.x * 26.0, uv.y * 3.0 + uTime * 3.4)) * 0.6 + noise(vec2(uv.x * 60.0, uv.y * 6.0 + uTime * 5.0)) * 0.4;
        float edge = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x);
        float a = (0.5 + flow * 0.5) * edge;
        a *= smoothstep(0.0, 0.08, 1.0 - uv.y + 0.02);
        vec3 col = mix(vec3(0.7, 0.85, 0.92), vec3(1.0), smoothstep(0.55, 0.9, flow));
        col = mix(col, col * vec3(0.45, 0.5, 0.6), uStorm * 0.6);
        col *= mix(1.0, 1.25, smoothstep(0.3, 0.0, uv.y)); // 底部水霧較亮
        col *= uLight;
        gl_FragColor = vec4(col, a * 0.92);
        #include <fog_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, RIVER_Y + H / 2 - 0.3, FALL_Z - 1.6);   // 頂端貼著岩唇
  return m;
}

function makeMist(count = 1400) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 14; pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.random() * 10;
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uMap: { value: softDot() }, uScale: { value: 1 }, uTint: { value: new THREE.Color(1, 0.8, 0.65) } },
    vertexShader: `attribute float aSeed; uniform float uTime, uScale; varying float vA;
      void main(){
        float life = fract(aSeed * 7.3 + uTime * (0.05 + aSeed * 0.05));
        vec3 p = position;
        p.y = life * (6.0 + aSeed * 5.0);
        p.x *= 0.6 + life * 0.9;
        p.z = p.z * (0.3 + life) ;
        p.x += sin(uTime * 0.5 + aSeed * 30.0) * life * 1.5;
        vA = sin(life * 3.14159) * 0.16;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (90.0 + aSeed * 160.0) * (0.4 + life) * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; gl_FragColor = vec4(uTint * a, a); }`,
  });
  const m = new THREE.Points(geo, mat);
  m.position.set(0, RIVER_Y, FALL_Z + 0.5);
  m.frustumCulled = false;
  return m;
}

/**
 * 原創的程序化守護石像（美術模型交付前的頂替）：長袍立像、雙手在胸前結印、
 * 頭部是無五官的圓弧盔面，只在眼縫處有可點亮的光。高度約 30m。
 */
function makeGuardian(side) {
  const g = new THREE.Group();
  const mat = stoneMaterial({ seed: side < 0 ? 21 : 22, tint: 0x75716a, repeat: 3, moss: 0.3 });
  // 長袍：旋轉體輪廓（下擺寬、腰收、肩寬）
  const prof = [[0, 0], [5.2, 0], [5.6, 1.2], [5.0, 4], [4.2, 9], [3.6, 13], [3.9, 16], [4.6, 18.5], [4.4, 20], [2.2, 21.5], [1.4, 22.2], [0, 22.2]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const robe = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mat);
  robe.scale.set(1, 1, 0.72);
  // 衣褶：沿垂直方向的溝
  const rp = robe.geometry.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), z = rp.getZ(i), y = rp.getY(i), a = Math.atan2(z, x);
    const k = (1 - Math.min(1, y / 18)) * 0.22;
    const f = 1 + Math.sin(a * 11) * k * 0.5 + Math.sin(a * 5 + 1) * k * 0.3;
    rp.setX(i, x * f); rp.setZ(i, z * f);
  }
  robe.geometry.computeVertexNormals();
  g.add(robe);
  // 肩甲
  const shoulder = new THREE.Mesh(new THREE.CapsuleGeometry(1.6, 7.6, 6, 16), mat);
  shoulder.rotation.z = Math.PI / 2; shoulder.position.set(0, 19.6, 0); shoulder.scale.set(1, 1, 0.8);
  g.add(shoulder);
  // 雙臂：上臂下垂，前臂往胸前合攏結印
  for (const s of [-1, 1]) {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 5.2, 6, 12), mat);
    upper.position.set(s * 4.5, 16.4, 0.4); upper.rotation.z = s * 0.12; upper.rotation.x = -0.15;
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.9, 4.2, 6, 12), mat);
    fore.position.set(s * 2.3, 14.3, 2.6); fore.rotation.set(-1.15, 0, s * 1.05);
    g.add(upper, fore);
  }
  // 合攏的雙手（結印）：兩塊豎起的掌形
  for (const s of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 1.5), mat);
    hand.position.set(s * 0.48, 16.0, 3.7); hand.rotation.set(-0.2, 0, -s * 0.08);
    g.add(hand);
  }
  // 頭：圓弧盔面（無五官）＋後方垂下的頭巾
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.2, 32, 24), mat);
  head.scale.set(0.95, 1.15, 1.0); head.position.set(0, 24.4, 0.2);
  g.add(head);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(2.7, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), mat);
  hood.position.set(0, 24.6, -0.4); hood.rotation.x = -0.25;
  g.add(hood);
  // 眼縫：一條細長的發光槽
  const eyeMat = new THREE.MeshBasicMaterial({ color: side < 0 ? 0x8f7cff : 0xff8a1f, transparent: true, opacity: 0.0, toneMapped: false });
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.2), eyeMat);
  eyes.position.set(0, 24.7, 2.15);
  g.add(eyes);
  // 底座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 7.4, 2.4, 10), mat);
  base.position.y = -1.0; g.add(base);
  g.traverse((o) => { if (o.isMesh && o !== eyes) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.eyes = eyeMat;
  return g;
}

function makePlatform() {
  const g = new THREE.Group();
  const mat = stoneMaterial({ seed: 31, tint: 0x6a665f, repeat: 2, moss: 0.25 });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 7.6, 7.2, 8, 4), mat);
  pillar.position.y = -3.7; pillar.rotation.y = Math.PI / 8; pillar.castShadow = true; pillar.receiveShadow = true;
  g.add(pillar);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(6.9, 6.9, 0.3, 8), mat);
  top.position.y = -0.2; top.rotation.y = Math.PI / 8; top.receiveShadow = true;
  g.add(top);
  // 查克拉刻紋環（發光）
  const runes = new THREE.Mesh(new THREE.CircleGeometry(6.8, 64), new THREE.MeshBasicMaterial({
    map: runeRingTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xc9d6ff, toneMapped: false, opacity: 0.7,
  }));
  runes.rotation.x = -Math.PI / 2; runes.position.y = -0.03;
  g.add(runes);
  g.userData.runes = runes;
  return g;
}

/** 河中的岩石：被水磨圓的大石頭，一半泡在水裡（水線以下由河面遮住），濕的表面帶一點光澤 */
function makeBoulders() {
  const g = new THREE.Group();
  const t = graniteTextures({ seed: 41, tint: 0x4a4740, repeat: 1, moss: 0.55 });
  const mat = new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.2, roughnessMap: t.rough, roughness: 0.62, metalness: 0.0, color: 0x9a968e });
  let s = 9; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const lump = (x, y, z, k) => Math.sin(x * 1.7 + k) * Math.sin(y * 2.1 + k * 2) * Math.sin(z * 1.9 + k * 3) * 0.5
    + Math.sin(x * 4.3 + y * 3.1 + k) * 0.12 + Math.sin(z * 5.7 - x * 2.3 + k * 1.7) * 0.08;
  for (let i = 0; i < 26; i++) {
    const R = 0.7 + r() * 1.9, k = r() * 10;
    const geo = new THREE.IcosahedronGeometry(1, 4);
    const p = geo.attributes.position, sx = 0.85 + r() * 0.5, sy = 0.45 + r() * 0.3, sz = 0.85 + r() * 0.5;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v), d = 1 + lump(x, y, z, k) * 0.35;
      p.setXYZ(v, x * d * sx * R, Math.max(y, -0.35) * d * sy * R, z * d * sz * R);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    const x = (r() - 0.5) * 22, z = -36 + r() * 60;
    if (Math.abs(x) < 8 && z > -9 && z < 9) continue;
    m.position.set(x, RIVER_Y - R * sy * 0.25, z); m.rotation.y = r() * 6.28;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

export function createValley(stage) {
  const root = new THREE.Group();
  root.add(makeCliffs());
  const river = makeRiver(); root.add(river);
  const fall = makeWaterfall(); root.add(fall);
  const mist = makeMist(); root.add(mist);
  root.add(makeBoulders());
  const platform = makePlatform(); root.add(platform);

  const statues = {};
  for (const [key, side] of [['left', -1], ['right', 1]]) {
    const holder = new THREE.Group();
    holder.position.set(side * STATUE_X, STATUE_BASE_Y, STATUE_Z);
    holder.rotation.y = side < 0 ? Math.PI * 0.32 : -Math.PI * 0.32; // 面向峽谷中央、略朝前
    const fallback = makeGuardian(side);
    holder.add(fallback);
    statues[key] = { holder, eyes: fallback.userData.eyes, model: fallback };
    root.add(holder);
    // 美術交付的模型（有的話）取代程序化石像
    loadModel(`statue_${key}`).then((gltf) => {
      if (!gltf) return;
      const m = gltf.scene;
      // 交付的石材比崖壁亮，壓暗一些讓兩者看起來是同一種岩石
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (!/eye/i.test(o.name) && o.material?.color) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.74); } } });
      const box = new THREE.Box3().setFromObject(m), h = box.max.y - box.min.y;
      m.scale.setScalar(30 / Math.max(h, 0.001));
      holder.remove(fallback); holder.add(m);
      let eyeMat = null;
      m.traverse((o) => { if (o.isMesh && /eye/i.test(o.name)) { eyeMat = o.material = o.material.clone(); eyeMat.emissive?.set(side < 0 ? 0x8f7cff : 0xff8a1f); } });
      statues[key].eyes = eyeMat; statues[key].model = m;
    });
  }
  stage.scene.add(root);

  let eyeGlow = { left: 0, right: 0 };
  const dusk = new THREE.Color(1, 0.8, 0.65), nightTint = new THREE.Color(0.2, 0.25, 0.38), moonTint = new THREE.Color(0.46, 0.55, 0.78);
  const skyDusk = new THREE.Color(0.95, 0.55, 0.32), skyTw = new THREE.Color(0.38, 0.26, 0.4), skyNight = new THREE.Color(0.05, 0.08, 0.14), skyMoon = new THREE.Color(0.12, 0.17, 0.28), skyStorm = new THREE.Color(0.18, 0.22, 0.3);
  const c1 = new THREE.Color(), c2 = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  const twFall = new THREE.Color(0.74, 0.68, 0.82), nightFall = new THREE.Color(0.3, 0.36, 0.52), moonFall = new THREE.Color(0.62, 0.7, 0.95), twMist = new THREE.Color(0.6, 0.5, 0.62);
  stage.onFrame((dt, t, storm, w) => {
    const night = w?.night ?? 0, moon = w?.moon ?? 0;
    const t1 = Math.min(1, night / 0.55), t2 = Math.max(0, Math.min(1, (night - 0.45) / 0.55));
    const ru = river.material.uniforms;
    ru.uTime.value = t; ru.uStorm.value = storm; ru.uNight.value = night;
    ru.uBolt.value = stage.sky.material.uniforms.uBolt.value;
    c1.copy(skyDusk).lerp(skyTw, t1).lerp(c2.copy(skyNight).lerp(skyMoon, moon), t2);
    ru.uSkyRef.value.copy(c1).lerp(c2.copy(skyStorm).multiplyScalar(1 - 0.7 * t2), storm);
    ru.uKeyDir.value.copy(stage.lights.sun.position).sub(stage.lights.sun.target.position).normalize();
    ru.uKeyCol.value.copy(stage.lights.sun.color).multiplyScalar(stage.lights.sun.intensity / 2.2);
    ru.uAmb.value.copy(stage.lights.hemi.color).multiplyScalar(stage.lights.hemi.intensity);
    const q = stage.getQuality?.();
    river.userData.mirror.state.scale = q && q.shadows === false ? 0.35 : 0.5;   // 最低畫質時反射解析度再降一點
    fall.material.uniforms.uTime.value = t; fall.material.uniforms.uStorm.value = storm;
    // 瀑布與水霧：黃昏暖白 → 夜裡冷藍（月出後轉成銀藍）
    fall.material.uniforms.uLight.value.copy(white).lerp(twFall, t1).lerp(c2.copy(nightFall).lerp(moonFall, moon), t2);
    mist.material.uniforms.uTime.value = t;
    c1.copy(dusk).lerp(twMist, t1).lerp(c2.copy(nightTint).lerp(moonTint, moon), t2);
    mist.material.uniforms.uTint.value.copy(c1).lerp(c2.setRGB(0.55, 0.6, 0.7).multiplyScalar(1 - 0.6 * t2), storm);
    // 查克拉刻紋：天越黑越亮
    platform.userData.runes.material.opacity = (0.5 + Math.sin(t * 1.3) * 0.12) * (1 + 0.55 * night);
    for (const k of ['left', 'right']) {
      const e = statues[k].eyes;
      if (!e) continue;
      if (e.isMeshBasicMaterial) e.opacity = eyeGlow[k];
      else if (e.emissiveIntensity !== undefined) e.emissiveIntensity = eyeGlow[k] * 6;
      eyeGlow[k] *= Math.pow(0.4, dt);
    }
  });

  return {
    root, statues, platform,
    /** 讓某側石像雙眼亮起（三階提子） */
    glowEyes(side, k = 1) { eyeGlow[side] = Math.max(eyeGlow[side], k); },
  };
}
