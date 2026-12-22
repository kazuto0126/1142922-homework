// 終結谷：峽谷崖壁、河道、瀑布、水霧、兩座巨像、棋盤石台。
// 巨像與地形若有美術交付的 GLB（assets/models/statue_left.glb 等）就載入；沒有就用原創的程序化守護石像頂替。
import * as THREE from 'three';
import { graniteTextures, runeRingTexture, softDot } from './textures.js';
import { loadModel } from './models.js';
import { wetness } from '../core/staging.js';
import { createHighlands, makeFloatingPlatform, rockColor, LAYER_FAR } from './highlands.js';
import { AIR, enliven, createLively } from './lively.js';
import { vivid } from '../core/vivid.js';
import { ORDER, setOrder } from '../core/drawOrder.js';

/** 整個峽谷（河、瀑布、石像）往下沉這麼多：棋盤所在的懸浮石台在世界原點，大約和石像的頭同高 */
export const VALLEY_Y = -20;
/** 峽谷也往後推：從棋盤望出去，瀑布上半段剛好露在棋盤後緣之上 */
export const VALLEY_Z = -20;
export const RIVER_Y = -6;
export const FALL_Z = -40;          // 瀑布所在的崖壁
export const STATUE_X = 17, STATUE_Z = -13, STATUE_BASE_Y = 9;   // 石像（區域座標）：站在兩側崖頂，世界座標約在棋盤兩旁後方

/** 寫螢幕上要看到的 hex，換成線性數值（不要負值） */
const glow = (hex, k = 1) => new THREE.Color().setRGB(...vivid(hex, k).map((c) => Math.max(0, c)), THREE.LinearSRGBColorSpace);

function stoneMaterial(opts = {}) {
  const t = graniteTextures(opts);
  return new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.0, roughnessMap: t.rough, roughness: 1, metalness: 0.02 });
}

/** 兩側崖壁＋瀑布所在的背壁：帶雜訊起伏的盒狀地形 */
function makeCliffs() {
  const g = new THREE.Group();
  const mat = enliven(stoneMaterial({ seed: 11, tint: 0xdcd6d2, repeat: 6, moss: 0.15, crackK: 0 })); mat.vertexColors = true;
  const moss = new THREE.Color(0x249a44), mossGold = new THREE.Color(0x8cac20), wet = new THREE.Color(0x14988c), col = new THREE.Color();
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
    // 頂點色：岩層一帶一帶的暖色、朝上的面長青苔、近水處是泛綠的濕石
    const nr = geo.attributes.normal, vc = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const wx = p.getX(i) + x, wy = p.getY(i) + y, wz = p.getZ(i) + z;
      rockColor(col, wy, wx, wz);
      const patch = Math.sin(wx * 0.5 + wz * 0.23 + seed) * Math.sin(wz * 0.31 - wy * 0.6) * 0.5 + 0.5;
      const mk = Math.min(1, Math.max(0, nr.getY(i)) * 1.1 + Math.max(0, patch - 0.62) * 1.9);
      col.lerp(patch > 0.5 ? moss : mossGold, mk * 0.85);
      col.lerp(wet, Math.min(1, Math.max(0, (-3.2 - wy) / 3)) * 0.75);
      vc[i * 3] = col.r; vc[i * 3 + 1] = col.g; vc[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(vc, 3));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true;
    g.add(m);
  };
  // 左右崖壁（河道寬約 24）：往下游（棋盤背後）一路延伸到 z ≈ 150，360° 轉到背面時看得到完整的峽谷
  wall(30, 18, 205, -27, 0, 47.5, 1);
  wall(30, 18, 205, 27, 0, 47.5, 2);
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
  const hidden = [], lastC = new THREE.Vector3(), lastQ = new THREE.Quaternion(), nowQ = new THREE.Quaternion();
  let age = 0, fresh = false;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (!state.enabled || camera.isOrthographicCamera || camera.userData.isMirror) return;
    P.setFromMatrixPosition(mesh.matrixWorld); C.setFromMatrixPosition(camera.matrixWorld);
    view.subVectors(P, C); if (view.dot(N) > 0) return;
    renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.round(size.x * state.scale)), h = Math.max(2, Math.round(size.y * state.scale));
    if (rt.width !== w || rt.height !== h) { rt.setSize(w, h); fresh = false; }
    // 從棋盤的高度看，河面只有畫面的 1% 不到、又有波紋打散：三格更新一次就看不出差別。飛近河面、鏡頭移動得快或切換鏡頭時才每格更新
    nowQ.setFromRotationMatrix(rot.extractRotation(camera.matrixWorld));
    if (fresh && C.y - P.y > 25 && lastC.distanceToSquared(C) < 0.25 && Math.abs(lastQ.dot(nowQ)) > 0.9997 && ++age % 3) return;
    lastC.copy(C); lastQ.copy(nowQ);
    view.reflect(N).negate().add(P);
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
    const u = mesh.material.uniforms; u.uTexMat.value.copy(texMat);
    mesh.visible = false;
    for (const o of scene.children) if (o.visible && o.userData.noMirror) { o.visible = false; hidden.push(o); }   // 石台上的東西從河面看不到
    const prevRT = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, cam);
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.setRenderTarget(prevRT);
    for (const o of hidden) o.visible = true; hidden.length = 0;
    mesh.visible = true; fresh = true;
  };
  return { texture: rt.texture, state };
}

function makeRiver() {
  const geo = new THREE.PlaneGeometry(26, 200, 1, 1); geo.rotateX(-Math.PI / 2);   // 往下游延長到 z ≈ 140（360° 視角轉到背面時看得到）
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
        float NV = clamp(dot(N, V), 0.0, 1.0);   // 從正上方看時內積會因為誤差略大於 1：1 - NV 變負的，次方就是 NaN
        float F = 0.025 + 0.975 * pow(1.0 - NV, 5.0);
        // 反射：真的鏡像（崖壁、石像、天空、月亮），依法線擾動
        vec2 ruv = vRef.xy / vRef.w + N.xz * 0.06;
        vec3 refl = uHasRef > 0.5 ? texture2D(tReflect, ruv).rgb : uSkyRef;
        // 水體：深處吸收；淺淺透出一點環境色
        vec3 deep = mix(mix(vec3(0.0, 0.17, 0.19), vec3(0.0, 0.11, 0.3), uNight), vec3(0.01, 0.075, 0.23), uStorm);
        float bank = smoothstep(7.5, 12.5, abs(p.x) + (noise(p * 0.45) - 0.5) * 3.0) * step(p.y, 125.0);   // 越靠岸越淺：碧綠透亮
        deep += mix(vec3(0.01, 0.16, 0.1), vec3(0.0, 0.1, 0.16), uNight) * bank;
        vec3 body = deep + uAmb * 0.05 * (0.5 + h0);
        vec3 col = mix(body, refl, clamp(F * 1.35 + 0.05, 0.0, 1.0));
        // 主光（夕陽或月亮）的反光：GGX 式的窄高光＋細碎光點
        vec3 H = normalize(V + uKeyDir);
        float NH = max(dot(N, H), 0.0), rough = mix(0.06, 0.03, uNight);
        float a2 = rough * rough, dd = NH * NH * (a2 - 1.0) + 1.0;
        float spec = a2 / (3.14159 * dd * dd) * F;
        col += uKeyCol * min(spec, 40.0) * 0.08;
        // 瀑布下方的白色湍流與河面的泡沫條紋（夜裡變成暗銀色）
        // 落水處：泡沫從瀑布底往外（下游）一圈圈推開、越推越散成一條條泡沫紋
        vec2 fb = p - vec2(0.0, -41.0);
        float r = length(fb * vec2(0.75, 1.0));
        float ang = atan(fb.x, fb.y + 2.0);
        float outward = r * 1.3 - uTime * 2.4;
        float churn = noise(vec2(ang * 6.0, outward)) * 0.55 + noise(p * vec2(2.2, 1.4) - vec2(0.0, uTime * 3.0)) * 0.45;
        float zone = smoothstep(14.0, 2.5, r) * smoothstep(7.5, 4.5, abs(p.x));
        float lace = smoothstep(0.5, 0.56, noise(p * vec2(1.1, 0.5) - vec2(0.0, uTime * 1.3))) * smoothstep(0.62, 0.5, noise(p * vec2(1.1, 0.5) - vec2(0.0, uTime * 1.3)) );
        float trail = smoothstep(-6.0, -30.0, p.y) * smoothstep(-44.0, -30.0, p.y) * smoothstep(6.0, 2.0, abs(p.x));
        float foam = clamp(zone * smoothstep(0.62 - zone * 0.35, 0.82, churn) + lace * trail * 0.35, 0.0, 1.0);
        // 岸邊一道道往外推的白浪、河面上順流而下的亮紋與碎光：遠看也知道水是活的
        float off = abs(p.x) + (noise(vec2(p.y * 0.35, 3.0)) - 0.5) * 2.2 + (noise(p * 1.3) - 0.5) * 0.6;
        float ln = fract(off * 0.5 - uTime * 0.13);
        float wash = smoothstep(0.0, 0.1, ln) * smoothstep(0.3, 0.1, ln) * smoothstep(0.34, 0.62, noise(p * vec2(1.7, 0.9) + uTime * 0.2)) * bank;
        float run = noise(vec2(p.x * 1.5 + noise(p * 0.25) * 3.0, p.y * 0.16 - uTime * 0.75));
        float vein = smoothstep(0.1, 0.0, abs(run - 0.5)) * smoothstep(90.0, 20.0, dist) * 0.55;
        // 碎光：每一格水面最多一顆，隨機亮起、熄滅，十字星形
        vec2 gp = (p + vec2(0.0, -uTime * 0.5)) * 0.62, gc = floor(gp);
        float gr = hash(gc), tw = pow(max(0.0, sin(uTime * (0.9 + gr * 1.6) + gr * 50.0)), 14.0);
        vec2 gd = abs(gp - gc - 0.3 - 0.4 * vec2(hash(gc + 7.1), hash(gc + 3.3)));
        float glint = (exp(-dot(gd, gd) * 260.0) + 0.6 * exp(-gd.x * 60.0 - gd.y * 9.0) + 0.6 * exp(-gd.y * 60.0 - gd.x * 9.0)) * tw * step(0.45, gr) * smoothstep(110.0, 40.0, dist);
        foam = clamp(foam + wash * 0.6, 0.0, 1.0);
        vec3 foamCol = uAmb * 0.9 + uKeyCol * 0.12 + mix(vec3(0.42, 0.5, 0.48), vec3(0.16, 0.34, 0.7), uNight);
        col += mix(vec3(0.05, 0.22, 0.2), vec3(0.02, 0.16, 0.36), uNight) * vein + foamCol * glint * 2.6;
        col = mix(col, foamCol, foam * 0.75);
        col += vec3(0.5, 0.6, 0.85) * uBolt * 0.2 * (F + 0.2);
        // 近處的河不蓋霧（橘粉色的霧會把碧綠的水染成灰的），遠處才慢慢融進天色
        gl_FragColor = vec4(mix(col, fogColor, (1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth)) * smoothstep(45.0, 150.0, dist)), 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, RIVER_Y, 40);
  m.userData.mirror = makeMirror(m, 0.5);
  mat.uniforms.tReflect.value = m.userData.mirror.texture;
  mat.uniforms.uHasRef.value = 1;
  return m;
}

/**
 * 瀑布：兩層水幕。
 *  - 後層：較厚、較暗的水體（擋住後面的岩壁，只在邊緣透出）
 *  - 前層：一束束往下拉長的水絲，越往下越碎、越白（水在加速、混進空氣）
 * 頂端是越過岩唇時還沒碎開的「玻璃狀」水舌，帶一道主光的反光；兩側邊緣隨水流不規則地抖動。
 * 形狀用拋物線：水離開岩唇時先往前衝，再垂直落下。
 */
const FALL_H = 11.6, FALL_W = 11;
function makeWaterfall() {
  const g = new THREE.Group();
  const H = FALL_H;
  const BACK = 3.2;   // 岩唇上方往上游延伸的一段水面（水從這裡流過來、越過岩唇）
  const sheet = (W, push, layer) => {
    const geo = new THREE.PlaneGeometry(W, 1, 40, 64);
    const p = geo.attributes.position, uv = geo.attributes.uv, n = p.count;
    const aD = new Float32Array(n), aS = new Float32Array(n), aUp = new Float32Array(n);
    const L = BACK + H;
    for (let i = 0; i < n; i++) {
      const arc = (1 - uv.getY(i)) * L;
      if (arc < BACK) {                                      // 岩唇上：平的水面，往上游延伸
        p.setY(i, 0.02 * (BACK - arc)); p.setZ(i, -(BACK - arc) + layer * 0.02);
        aD[i] = 0; aS[i] = (arc - BACK) * 0.55; aUp[i] = arc / BACK;
      } else {                                               // 越過岩唇：先往前衝，再垂直落下（拋物線）
        const d = (arc - BACK) / H;
        p.setY(i, -d * H); p.setZ(i, Math.sqrt(d) * push + layer * 0.25 * Math.min(1, d * 8));
        aD[i] = d; aS[i] = Math.sqrt(d) * 7.0; aUp[i] = 1;
      }
    }
    geo.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
    geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    geo.setAttribute('aUp', new THREE.BufferAttribute(aUp, 1));
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uStorm: { value: 0 }, uLayer: { value: layer },
        uLight: { value: new THREE.Color(1, 1, 1) }, uKeyCol: { value: new THREE.Color(1, 0.7, 0.4) }, uAmb: { value: new THREE.Color(0.4, 0.4, 0.5) } }]),
      vertexShader: `attribute float aD, aS, aUp; varying vec2 vUv; varying float vD, vS, vUp;
        #include <fog_pars_vertex>
        void main(){ vUv = uv; vD = aD; vS = aS; vUp = aUp; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime, uStorm, uLayer; uniform vec3 uLight, uKeyCol, uAmb; varying vec2 vUv; varying float vD, vS, vUp;
        #include <fog_pars_fragment>
        float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
        void main(){
          float d = vD, x = vUv.x;                              // d：已落下的比例（0 岩唇 → 1 水面）
          float speed = 1.0 + uStorm * 0.5;
          float s = vS - uTime * 1.5 * speed + uLayer * 3.7;   // 越往下流得越快，紋理被拉長
          float o = uLayer * 11.3;
          float strand = noise(vec2(x * 34.0 + o, s * 1.2)) * 0.55 + noise(vec2(x * 90.0 + o, s * 2.6)) * 0.3 + noise(vec2(x * 210.0 + o, s * 5.0)) * 0.15;
          // 兩側邊緣：隨水流抖動、越往下越往內收
          float eL = 0.05 + 0.06 * noise(vec2(s * 1.4, 3.0 + o)) + d * 0.025;
          float eR = 0.95 - 0.06 * noise(vec2(s * 1.4, 9.0 + o)) - d * 0.025;
          float edge = smoothstep(eL, eL + 0.035, x) * smoothstep(eR, eR - 0.035, x);
          float lip = smoothstep(0.09, 0.0, d);                 // 岩唇上還沒碎開的水舌
          float up = 1.0 - step(0.999, vUp);                    // 1：還在岩唇上方的平水面
          float aer = smoothstep(0.03, 0.55, d);                // 混進空氣的程度
          float a;
          if (uLayer < 0.5) a = mix(0.95, 0.75 + 0.25 * strand, aer);           // 後層：厚實的水體
          else a = mix(0.35, smoothstep(0.38, 0.72, strand), aer) * 0.95;       // 前層：一束束水絲
          a *= edge * smoothstep(1.0, 0.9, d);                  // 底部融進水霧
          a *= smoothstep(0.0, 0.5, vUp);                       // 上游那端淡出（藏在岩頂後面）
          if (uLayer > 0.5) a *= 1.0 - up * 0.7;                // 平水面主要由後層畫
          // 顏色：岩唇處透著暗綠的清水 → 往下變成白色的泡沫水
          vec3 glassy = vec3(0.09, 0.15, 0.15), foam = vec3(0.9, 0.94, 0.96);
          float band = noise(vec2(x * 9.0 + o, s * 0.35));      // 粗的水柱：較厚的地方顏色深、較透的地方白
          float white = clamp(mix(0.12, 1.0, aer) * (0.3 + 0.7 * strand) * (0.7 + 0.45 * band), 0.0, 1.0);
          vec3 base = mix(glassy, foam, white);
          if (uLayer < 0.5) base *= 0.62;                       // 後層比較暗，做出厚度
          vec3 col = base * uLight;
          col += uKeyCol * 0.35 * lip * smoothstep(0.045, 0.0, abs(d - 0.035)) * (0.6 + 0.4 * noise(vec2(x * 40.0, uTime)));   // 水舌上的一道反光
          col += uKeyCol * 0.12 * up * smoothstep(0.55, 0.9, noise(vec2(x * 24.0, s * 2.0)));                                // 上游水面的細碎反光
          col += uAmb * 0.08 * (1.0 - aer);
          gl_FragColor = vec4(col, a);
          #include <fog_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 3 + layer;
    return m;
  };
  const back = sheet(FALL_W, 1.4, 0), front = sheet(FALL_W * 0.97, 1.9, 1);
  g.add(back, front);
  g.position.set(0, 4.75, FALL_Z - 1.6);   // 岩唇頂（背壁缺口的岩石頂約 y = 4.5）
  g.userData.layers = [back, front];
  return g;
}

/** 水花用的雲團貼圖：邊緣不規則、中間有濃淡（避免圓點看起來像泡泡） */
let puffTex = null;
function puffTexture(size = 128) {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), im = x.createImageData(size, size);
  const h = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (px, py) => { const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (h(ix, iy) * (1 - sx) + h(ix + 1, iy) * sx) * (1 - sy) + (h(ix, iy + 1) * (1 - sx) + h(ix + 1, iy + 1) * sx) * sy; };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size - 0.5, v = j / size - 0.5, r = Math.hypot(u, v) * 2;
    const nz = vn(i / 16, j / 16) * 0.5 + vn(i / 8, j / 8) * 0.3 + vn(i / 4, j / 4) * 0.2;
    const a = Math.max(0, 1 - r - (nz - 0.5) * 0.9) ** 1.6 * (0.55 + 0.45 * nz);
    const k = (j * size + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.min(255, a * 255);
  }
  x.putImageData(im, 0, 0);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}

/** 瀑布落水處翻騰的白色水花（比水霧更低、更密、更亮） */
function makeSpray(count = 700) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * FALL_W * 0.78; pos[i * 3 + 2] = Math.random(); seed[i] = Math.random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uMap: { value: puffTexture() }, uTint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `attribute float aSeed; uniform float uTime; varying float vA; varying float vRot;
      void main(){
        float life = fract(aSeed * 13.7 + uTime * (0.35 + aSeed * 0.3));
        vec3 p = position;
        p.y = sin(life * 2.4) * (1.2 + aSeed * 2.6);          // 噴起再落下
        p.z = position.z * 0.5 + life * (1.5 + aSeed * 3.0);   // 往前（下游）推
        p.x += sin(aSeed * 40.0) * life * 1.2;
        vA = sin(life * 3.14159) * (0.16 + aSeed * 0.14);
        vRot = aSeed * 6.28 + life * 1.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (380.0 + aSeed * 520.0) * (0.55 + life) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying float vA; varying float vRot;
      void main(){ vec2 q = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot); q = mat2(c, -s, s, c) * q + 0.5;
        float a = texture2D(uMap, q).a * vA; if (a < 0.003) discard; gl_FragColor = vec4(uTint, a); }`,
  });
  const m = new THREE.Points(geo, mat);
  m.position.set(0, RIVER_Y + 0.1, FALL_Z - 0.2);
  m.frustumCulled = false; m.renderOrder = 6;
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
      void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; if (a < 0.003) discard; gl_FragColor = vec4(uTint * a, a); }`,
  });
  const m = new THREE.Points(geo, mat);
  m.position.set(0, RIVER_Y, FALL_Z + 0.5);
  m.frustumCulled = false;
  return m;
}

/**
 * 石像材質加料（不換掉美術交付的貼圖）：
 *  - 陣營色的邊緣光：左紫右橙，勾出石像輪廓，天越黑越明顯，三階提子時跟著雙眼一起亮
 *  - 下雨變濕：石頭變深、表面變亮滑
 */
function upgradeStatueMaterial(mat, side) {
  const u = { uRim: { value: new THREE.Color(side < 0 ? 0x8f7cff : 0xff8a1f) }, uRimK: { value: 0.2 }, uWet: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, AIR);
    sh.fragmentShader = 'uniform vec3 uRim, uAir, uEdge; uniform float uRimK, uWet;\n' + sh.fragmentShader
      .replace('#include <opaque_fragment>', '{ float ek = 1.0 - saturate(dot(normal, normalize(vViewPosition))); outgoingLight = outgoingLight * uAir + uEdge * ek * ek * ek; }\n      #include <opaque_fragment>')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.35, uWet);\n  diffuseColor.rgb *= 1.0 - 0.32 * uWet;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 wn = inverseTransformDirection(normal, viewMatrix);                                     // 朝天的石面長一層青苔
    float lum = dot(diffuseColor.rgb, vec3(0.333)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.34, 0.1) * (0.35 + lum * 2.0), smoothstep(0.15, 0.7, wn.y) * 0.8); }
  { float rim = max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition))));
    totalEmissiveRadiance += uRim * pow(rim, 5.0) * uRimK; }`);
  };
  mat.customProgramCacheKey = () => 'statue-upgrade';
  return u;
}

/**
 * 原創的程序化守護石像（美術模型交付前的頂替）：長袍立像、雙手在胸前結印、
 * 頭部是無五官的圓弧盔面，只在眼縫處有可點亮的光。高度約 30m。
 */
function makeGuardian(side) {
  const g = new THREE.Group();
  const mat = enliven(stoneMaterial({ seed: side < 0 ? 21 : 22, tint: 0x75716a, repeat: 3, moss: 0.3 }));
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

/** 河中的岩石：被水磨圓的大石頭，一半泡在水裡（水線以下由河面遮住），濕的表面帶一點光澤 */
function makeBoulders() {
  const g = new THREE.Group();
  const t = graniteTextures({ seed: 41, tint: 0x4a4740, repeat: 1, moss: 0.55 });
  const mat = enliven(new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.2, roughnessMap: t.rough, roughness: 0.62, metalness: 0.0, color: 0xc8c0bc }));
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
  // 下游（棋盤背後）：沿著兩岸散落的大石，360° 轉到背面時河道不會空蕩蕩（另一組亂數，原本的石頭不動）
  s = 23;
  for (let i = 0; i < 18; i++) {
    const R = 0.9 + r() * 2.4, k = r() * 10;
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const p = geo.attributes.position, sx = 0.85 + r() * 0.5, sy = 0.45 + r() * 0.35, sz = 0.85 + r() * 0.5;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v), d = 1 + lump(x, y, z, k) * 0.35;
      p.setXYZ(v, x * d * sx * R, Math.max(y, -0.35) * d * sy * R, z * d * sz * R);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    const side = r() < 0.5 ? -1 : 1, x = side * (6.5 + r() * 5), z = 30 + r() * 105;
    m.position.set(x, RIVER_Y - R * sy * 0.25, z); m.rotation.y = r() * 6.28;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

export function createValley(stage) {
  const root = new THREE.Group();
  root.add(setOrder(makeCliffs(), ORDER.cliffs));
  const river = setOrder(makeRiver(), ORDER.river); root.add(river);
  const fall = makeWaterfall(); root.add(fall);
  const mist = makeMist(); root.add(mist);
  const spray = makeSpray(); root.add(spray);
  root.add(setOrder(makeBoulders(), ORDER.boulders));
  root.position.set(0, VALLEY_Y, VALLEY_Z);
  const platform = makeFloatingPlatform(); stage.scene.add(platform);

  const statues = {}, swaps = [];
  for (const [key, side] of [['left', -1], ['right', 1]]) {
    const holder = new THREE.Group();
    holder.position.set(side * STATUE_X, STATUE_BASE_Y, STATUE_Z);
    holder.rotation.y = side < 0 ? Math.PI * 0.32 : -Math.PI * 0.32; // 面向峽谷中央、略朝前
    const fallback = setOrder(makeGuardian(side), ORDER.statues);
    holder.add(fallback);
    statues[key] = { holder, eyes: fallback.userData.eyes, model: fallback };
    root.add(holder);
    // 美術交付的模型（有的話）取代程序化石像
    swaps.push(loadModel(`statue_${key}`).then(async (gltf) => {
      if (!gltf) return;
      const m = gltf.scene;
      // 交付的石材比崖壁亮，壓暗一些讓兩者看起來是同一種岩石
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (!/eye/i.test(o.name) && o.material?.color) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.95); statues[key].fx = upgradeStatueMaterial(o.material, side); } } });
      const box = new THREE.Box3().setFromObject(m), h = box.max.y - box.min.y;
      m.scale.setScalar(30 / Math.max(h, 0.001));
      let eyeMat = null;
      m.traverse((o) => { if (o.isMesh && /eye/i.test(o.name)) { eyeMat = o.material = o.material.clone(); eyeMat.emissive?.set(side < 0 ? 0x8f7cff : 0xff8a1f); } });
      await stage.compileAsync(m);   // 著色器先編好才換上去：模型晚載到也不會讓畫面頓一下
      holder.remove(fallback); holder.add(setOrder(m, ORDER.statues));
      statues[key].eyes = eyeMat; statues[key].model = m;
    }));
  }
  const highlands = createHighlands(root, [[-STATUE_X, STATUE_Z], [STATUE_X, STATUE_Z]]);
  const lively = createLively(stage);
  stage.camera.layers.enable(LAYER_FAR);
  stage.scene.add(root);
  const sunNow = new THREE.Color();

  let eyeGlow = { left: 0, right: 0 }, statueWet = 0;
  const dusk = new THREE.Color(1, 0.8, 0.65), nightTint = new THREE.Color(0.3, 0.42, 0.85), moonTint = new THREE.Color(0.5, 0.64, 1.05);
  const skyDusk = glow(0xf6a07c), skyTw = glow(0x9a78d0), skyNight = glow(0x4a6ccc), skyMoon = glow(0x6a92e6), skyStorm = glow(0x6e6abc);
  const c1 = new THREE.Color(), c2 = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  const twFall = new THREE.Color(0.9, 0.78, 1.1), nightFall = new THREE.Color(0.46, 0.62, 1.1), moonFall = new THREE.Color(0.62, 0.78, 1.2), twMist = new THREE.Color(0.74, 0.54, 0.95);
  // 風景的「空氣色」（打完光再乘上去）與輪廓光：黃昏金暖、藍調時刻粉紫、深夜寶藍、月下銀藍、暴雨電紫
  const V = (x, y, z) => new THREE.Vector3(x, y, z), airOut = V(0, 0, 0), edgeOut = V(0, 0, 0), vt = V(0, 0, 0);
  const AIRS = { dusk: V(1.5, 2.4, 2.8), tw: V(2.0, 2.1, 3.3), night: V(1.5, 2.5, 4.6), moon: V(1.9, 2.9, 4.8), storm: V(1.9, 2.1, 3.9) };
  const EDGES = { dusk: V(0.36, 0.15, 0.05), tw: V(0.3, 0.09, 0.42), night: V(0.02, 0.07, 0.42), moon: V(0.07, 0.17, 0.62), storm: V(0.07, 0.05, 0.36) };
  const airMix = (out, S, t1, t2, moon, storm) => out.copy(S.dusk).lerp(S.tw, t1).lerp(vt.copy(S.night).lerp(S.moon, moon), t2).lerp(S.storm, storm * 0.85);
  stage.onFrame((dt, t, storm, w) => {
    const night = w?.night ?? 0, moon = w?.moon ?? 0;
    const t1 = Math.min(1, night / 0.55), t2 = Math.max(0, Math.min(1, (night - 0.45) / 0.55));
    AIR.uAir.value.copy(airMix(airOut, AIRS, t1, t2, moon, storm)); AIR.uEdge.value.copy(airMix(edgeOut, EDGES, t1, t2, moon, storm));
    const ru = river.material.uniforms;
    ru.uTime.value = t; ru.uStorm.value = storm; ru.uNight.value = night;
    ru.uBolt.value = stage.sky.material.uniforms.uBolt.value;
    c1.copy(skyDusk).lerp(skyTw, t1).lerp(c2.copy(skyNight).lerp(skyMoon, moon), t2);
    ru.uSkyRef.value.copy(c1).lerp(c2.copy(skyStorm).multiplyScalar(1 - 0.35 * t2), storm);
    ru.uKeyDir.value.copy(stage.lights.sun.position).sub(stage.lights.sun.target.position).normalize();
    ru.uKeyCol.value.copy(stage.lights.sun.color).multiplyScalar(stage.lights.sun.intensity / 2.2);
    ru.uAmb.value.copy(stage.lights.hemi.color).multiplyScalar(stage.lights.hemi.intensity);
    const q = stage.getQuality?.();
    river.userData.mirror.state.scale = q && q.shadows === false ? 0.35 : 0.5;   // 最低畫質時反射解析度再降一點
    const fallLight = c1.copy(white).lerp(twFall, t1).lerp(c2.copy(nightFall).lerp(moonFall, moon), t2).clone();
    for (const L of fall.userData.layers) {
      const u = L.material.uniforms;
      u.uTime.value = t; u.uStorm.value = storm; u.uLight.value.copy(fallLight).multiplyScalar(1 - 0.12 * storm);
      u.uKeyCol.value.copy(stage.lights.sun.color).multiplyScalar(stage.lights.sun.intensity / 2.2);
      u.uAmb.value.copy(stage.lights.hemi.color).multiplyScalar(stage.lights.hemi.intensity);
    }
    spray.material.uniforms.uTime.value = t;
    spray.material.uniforms.uTint.value.copy(fallLight).multiplyScalar(0.85 - 0.3 * storm);
    // 瀑布與水霧：黃昏暖白 → 夜裡冷藍（月出後轉成銀藍）
    mist.material.uniforms.uTime.value = t;
    c1.copy(dusk).lerp(twMist, t1).lerp(c2.copy(nightTint).lerp(moonTint, moon), t2);
    mist.material.uniforms.uTint.value.copy(c1).lerp(c2.setRGB(0.55, 0.58, 0.95).multiplyScalar(1 - 0.3 * t2), storm);
    // 查克拉刻紋：天越黑越亮
    const P = platform.userData;
    P.runes.material.opacity = (0.5 + Math.sin(t * 1.3) * 0.12) * (1 + 0.55 * night);
    P.glow.material.opacity = (0.12 + 0.22 * night) * (0.85 + 0.15 * Math.sin(t * 0.9));
    P.glow.material.color.setRGB(0.6 + 0.4 * Math.sin(t * 0.4), 0.48, 1 - 0.5 * Math.max(0, Math.sin(t * 0.4)));
    for (const r of P.rocks) { r.m.position.y = r.y0 + Math.sin(t * r.sp + r.ph) * 0.35; r.m.rotation.y += r.rot * dt; }
    P.dust.material.uniforms.uTime.value = t;
    P.dust.material.uniforms.uTint.value.copy(fallLight).multiplyScalar(0.8);
    sunNow.copy(stage.lights.sun.color).multiplyScalar(stage.lights.sun.intensity / 2.2);
    highlands.update({ t, sky: ru.uSkyRef.value, sun: sunNow, night, storm, moon });
    statueWet += (wetness(storm) - statueWet) * Math.min(1, dt * 0.2);
    for (const k of ['left', 'right']) {
      const fx = statues[k].fx;
      if (fx) { fx.uWet.value = statueWet; fx.uRimK.value = (0.12 + 0.3 * t1 + 0.12 * moon) * (1 - 0.4 * storm) + eyeGlow[k] * 1.5; }
      const e = statues[k].eyes;
      if (!e) continue;
      if (e.isMeshBasicMaterial) e.opacity = eyeGlow[k];
      else if (e.emissiveIntensity !== undefined) e.emissiveIntensity = eyeGlow[k] * 6;
      eyeGlow[k] *= Math.pow(0.4, dt);
    }
  });

  return {
    root, statues, platform, lively,
    /** 兩尊石像都換成交付的模型了（或確定沒有模型） */
    ready: Promise.allSettled(swaps),
    /** 讓某側石像雙眼亮起（三階提子） */
    glowEyes(side, k = 1) { eyeGlow[side] = Math.max(eyeGlow[side], k); },
  };
}
