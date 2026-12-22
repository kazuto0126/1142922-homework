// 峽谷光束：夕陽（入夜後是月光）從瀑布後方斜斜穿過峽谷、掃過棋盤上空的幾道光柱。
// 做法：幾根開口的長圓柱，加法混合；邊緣用視角做柔邊（看起來是一團光而不是一根管子）。
// 只畫朝向鏡頭的那一面、亮度加倍：和正反兩面都畫幾乎一樣，要算的像素少一半。
// // 裡面有緩慢飄動的塵埃。光的方向、顏色跟著主光走，暴雨時被雲遮住而淡掉。
import * as THREE from 'three';

const VERT = `varying vec3 vN, vV, vW; varying float vAlong;
  void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    vAlong = uv.y; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const FRAG = `uniform float uTime, uK, uSeed; uniform vec3 uColor; varying vec3 vN, vV, vW; varying float vAlong;
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  void main(){
    float side = abs(dot(normalize(vN), normalize(vV)));
    float soft = pow(side, 2.2);                                   // 柔邊：正對的地方最濃，側邊淡出
    float ends = smoothstep(0.0, 0.25, vAlong) * smoothstep(1.0, 0.55, vAlong);   // 從天上淡入、穿過棋盤後淡出
    if (soft * ends * uK < 0.0005) discard;                       // 淡到看不見的地方不必再算塵埃
    float dust = 0.65 + 0.35 * n3(vW * 0.55 + vec3(uTime * 0.12, -uTime * 0.05, uSeed));
    float mote = smoothstep(0.82, 0.97, n3(vW * 3.1 + vec3(0.0, -uTime * 0.25, uSeed * 2.0)));   // 光裡飄的亮塵
    float pulse = 0.85 + 0.15 * sin(uTime * 0.35 + uSeed * 3.0);
    float a = soft * ends * (dust * 0.75 + mote * 0.9) * pulse * uK * 2.0;
    gl_FragColor = vec4(uColor * a, 1.0);
  }`;

// 每道光柱：通過點（棋盤附近的世界座標）、半徑、強度
const LAYOUT = [
  { at: [-6.5, 2.5, -4.0], r: 1.5, k: 0.85 },
  { at: [-2.2, 4.0, -2.5], r: 0.9, k: 0.65 },
  { at: [1.5, 3.2, -5.5], r: 2.1, k: 1.0 },
  { at: [5.2, 2.2, -1.5], r: 1.1, k: 0.6 },
  { at: [8.5, 4.5, -6.0], r: 1.7, k: 0.8 },
];
const LEN = 70;

export function createBeams(stage) {
  const group = new THREE.Group(); stage.scene.add(group);
  const geo = new THREE.CylinderGeometry(1, 1, LEN, 24, 1, true);
  geo.translate(0, LEN * 0.32, 0);   // 大部分在光源那一側，穿過通過點後只延伸一小段
  const beams = LAYOUT.map((b, i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uSeed: { value: i * 7.3 }, uColor: { value: new THREE.Color() } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...b.at); m.scale.set(b.r, 1, b.r);
    m.frustumCulled = false; m.renderOrder = 3;
    group.add(m);
    return { m, mat, k: b.k };
  });
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion();
  let on = 1;
  stage.onFrame((dt, t, storm, w) => {
    const sun = stage.lights.sun;
    const key = w?.key || { sun: 1, moon: 0 };
    // 光從主光所在方向射過來：圓柱的 +y 指向光源
    dir.copy(sun.position).normalize();
    q.setFromUnitVectors(up, dir);
    const want = stage.getQuality().godRays ? 1 : 0;
    on += (want - on) * Math.min(1, dt * 3);
    const k = (key.sun * 0.09 + key.moon * 0.08) * (1 - storm * 0.9) * on;   // 棋盤上空只要淡淡的光柱，不蓋住棋子
    group.visible = k > 0.002;
    if (!group.visible) return;
    for (const b of beams) {
      b.m.quaternion.copy(q);
      b.mat.uniforms.uTime.value = t;
      b.mat.uniforms.uK.value = k * b.k;
      b.mat.uniforms.uColor.value.copy(sun.color);
    }
  });
  return { group, materials: beams.map((b) => b.mat) };
}
