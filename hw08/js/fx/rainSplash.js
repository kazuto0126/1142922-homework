// 雨滴打在棋盤上：一圈圈擴散的水環＋中間彈起的小水珠。雨越大越密。
// 位置、時間全部在 Shader 裡由亂數算出（CPU 每幀只更新兩個 uniform）。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { PAINT } from '../stage/paint.js';
import { wetness } from '../core/staging.js';

const N = 150;

const VERT = `attribute vec2 aSeed; uniform float uTime, uAmount, uHalf;
  varying vec2 vUv; varying float vPhase;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main(){
    float P = 0.5 + aSeed.y * 0.35;
    float x = uTime / P + aSeed.x * 7.0;
    float cyc = floor(x); vPhase = fract(x);
    vec2 at = vec2(h(vec2(cyc, aSeed.x)), h(vec2(aSeed.y, cyc))) * 2.0 - 1.0;
    float on = step(h(vec2(cyc * 0.37, aSeed.x + aSeed.y)), uAmount);
    float sc = (0.1 + vPhase * 0.5) * on;
    vec3 p = vec3(position.x * sc + at.x * uHalf, position.y, position.z * sc + at.y * uHalf);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
  }`;
const FRAG = `uniform vec3 uTint; varying vec2 vUv; varying float vPhase;
  void main(){
    vec2 q = (vUv - 0.5) * 2.0; float r = length(q), lit = 0.5 - 0.5 * q.y / max(r, 1e-3);     // 水面微微隆起：朝天光的那一側反光、背面是陰影
    float ring = smoothstep(0.12, 0.0, abs(r - 0.82)) * pow(1.0 - vPhase, 1.6);
    float ring2 = smoothstep(0.1, 0.0, abs(r - 0.5)) * pow(1.0 - vPhase, 2.5) * 0.5;
    float drop = smoothstep(0.3, 0.0, r) * smoothstep(0.3, 0.0, vPhase);
    float wave = ring + ring2, a = clamp(wave * 0.7 + drop, 0.0, 1.0); if (a < 0.004) discard;
    vec3 c = mix(vec3(0.03, 0.05, 0.16), uTint * 1.7, max(smoothstep(0.3, 0.75, lit), min(1.0, drop * 2.0)));
    gl_FragColor = vec4(c * a, a);
  }`;

export function createRainSplash({ stage, board }) {
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = plane.index; geo.setAttribute('position', plane.attributes.position); geo.setAttribute('uv', plane.attributes.uv);
  const seed = new Float32Array(N * 2); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 2));
  geo.instanceCount = N;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uHalf: { value: 4 }, uTint: { value: new THREE.Color(0.7, 0.8, 0.95) } },
    ...PAINT,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = BOARD_Y + 0.02; mesh.renderOrder = 3;   // 在地盤琺瑯之上、連線與氣點之下
  mesh.frustumCulled = false;                                // 位置是在頂點著色器裡算的
  stage.scene.add(mesh);
  let wet = 0;
  stage.onFrame((dt, t, storm, w) => {
    wet += (wetness(storm) - wet) * Math.min(1, dt * 0.5);
    const amt = wet * (stage.getQuality().particles ?? 1);
    mesh.visible = amt > 0.01;
    const u = mat.uniforms;
    u.uTime.value = t; u.uAmount.value = amt; u.uHalf.value = board.half * 0.98;
    // 水環反射天光：入夜變暗變冷，閃電時一亮
    const night = w?.night ?? 0, bolt = stage.sky.material.uniforms.uBolt.value;
    u.uTint.value.setRGB(0.7, 0.8, 0.95).multiplyScalar((1 - 0.55 * night) + bolt * 1.5);
  });
  return { mesh };
}
