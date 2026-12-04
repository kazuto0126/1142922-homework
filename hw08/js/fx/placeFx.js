// 落子特效。黑：天空劈下分岔電弧 → 白閃 → 地面徑向雷環 → 焦痕。白：上空氣流螺旋收束 → 水平渦旋衝擊波 → 周圍棋子被氣浪推晃。
import * as THREE from 'three';
import { BLACK } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease, wait } from '../stage/tween.js';
import { softDot } from '../stage/textures.js';

function ringMaterial(c1, c2) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) }, uSpin: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uK, uSpin, uTime; uniform vec3 uC1, uC2; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float front = uK; float w = 0.06 + 0.12 * uK;
        float band = smoothstep(front - w, front, r) * smoothstep(front + 0.02, front - 0.01, r);
        float arms = uSpin > 0.0 ? pow(0.5 + 0.5 * sin(a * 5.0 - r * 10.0 + uTime * uSpin), 2.0) : (0.6 + 0.4 * step(0.5, fract(a * 6.0 + uTime * 9.0)));
        float alpha = band * arms * (1.0 - uK);
        gl_FragColor = vec4(mix(uC1, uC2, r) * alpha * 2.2, alpha);
      }`,
  });
}

/** 鋸齒狀主電弧＋分岔，回傳 LineSegments */
function boltGeometry(from, to, depth = 0) {
  const pts = [];
  const seg = (a, b, d) => {
    const n = 10, prev = a.clone();
    for (let k = 1; k <= n; k++) {
      const u = k / n, p = a.clone().lerp(b, u);
      if (k < n) p.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5) * 0.4, (Math.random() - 0.5)).multiplyScalar(a.distanceTo(b) * 0.09));
      pts.push(prev.clone(), p.clone());
      if (d < 2 && Math.random() < 0.28) {
        const br = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, -Math.random() * 2.5, (Math.random() - 0.5) * 3));
        seg(p, br, d + 1);
      }
      prev.copy(p);
    }
  };
  seg(from, to, depth);
  return new THREE.BufferGeometry().setFromPoints(pts);
}

export function createPlaceFx(stage, board, stones, particles) {
  const group = new THREE.Group(); stage.scene.add(group);
  const ringGeo = new THREE.PlaneGeometry(1, 1); ringGeo.rotateX(-Math.PI / 2);
  const discGeo = ringGeo;
  const flash = new THREE.PointLight(0xffffff, 0, 8, 2); stage.scene.add(flash);
  const scorch = [];
  let time = 0;
  stage.onFrame((dt, t) => { time = t; for (const s of scorch) s.material.uniforms && (s.material.uniforms.uTime.value = t); });

  function shockRing(at, radius, ms, c1, c2, spin = 0, y = 0.02) {
    const m = new THREE.Mesh(ringGeo, ringMaterial(c1, c2));
    m.position.copy(at).setY(BOARD_Y + y); m.scale.setScalar(radius * 2);
    m.material.uniforms.uSpin.value = spin;
    group.add(m);
    return tween(ms, (k) => { m.material.uniforms.uK.value = k; m.material.uniforms.uTime.value = time; }, { ease: ease.outCubic })
      .then(() => { group.remove(m); m.material.dispose(); });
  }

  function flashAt(at, color, power, ms) {
    flash.position.copy(at).setY(BOARD_Y + 0.8); flash.color.set(color);
    return tween(ms, (k) => { flash.intensity = power * (1 - k) * (1 - k); });
  }

  async function chidori(i) {
    const at = board.pos(i), cell = board.cell;
    // 1) 天空劈下的電弧（0.12 秒前置）
    const top = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 14, -3 + Math.random() * 2));
    const bolt = new THREE.LineSegments(boltGeometry(top, at.clone().setY(BOARD_Y + 0.3)), new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }));
    group.add(bolt);
    stage.lightning(0.55);
    tween(320, (k) => { bolt.material.opacity = k < 0.3 ? 1 : (1 - k) * (0.6 + Math.random() * 0.4); }).then(() => { group.remove(bolt); bolt.geometry.dispose(); bolt.material.dispose(); });
    await wait(110);
    // 2) 著地：白閃＋徑向雷環＋火花
    flashAt(at, 0x9fd8ff, 40, 380);
    stage.shake(0.05);
    shockRing(at, cell * 2.2, 380, 0xe8f1ff, 0x8f7cff);
    shockRing(at, cell * 1.2, 260, 0xffffff, 0x6fc8ff);
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.2), count: 70, speed: 4.5, up: 0.5, color: 0xcfe8ff, color2: 0x8f7cff, size: 0.09, life: 0.45, drag: 0.05, gravity: 6 });
    // 3) 焦痕（暗紫光，慢慢熄滅）
    const mark = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: softDot(), color: 0x6b4dff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    mark.position.copy(at).setY(BOARD_Y + 0.005); mark.scale.setScalar(cell * 1.3);
    group.add(mark);
    tween(1500, (k) => { mark.material.opacity = 0.5 * (1 - k); }).then(() => { group.remove(mark); mark.material.dispose(); });
  }

  async function rasengan(i) {
    const at = board.pos(i), cell = board.cell;
    // 1) 上空氣流螺旋收束
    particles.burst({ at: at.clone().setY(BOARD_Y + 1.2), count: 90, speed: 0.6, spread: cell * 3.2, up: 0.1, color: 0x9fe4ff, color2: 0xfff3c4, size: 0.08, life: 0.45, drag: 0.3, gravity: 2, swirl: { w: 14, inward: 1.8 }, flat: true });
    await wait(140);
    // 2) 水平渦旋衝擊波
    flashAt(at, 0x6fd0ff, 28, 420);
    stage.shake(0.035);
    shockRing(at, cell * 2.6, 480, 0xeafbff, 0x4fc3ff, 16);
    shockRing(at, cell * 1.6, 360, 0xfff3c4, 0x1c7fd6, -20, 0.04);
    stones.wobble(at, cell * 2.8, cell * 0.16);
    particles.burst({ at: at.clone().setY(BOARD_Y + 0.15), count: 80, speed: 3.2, up: 0.15, color: 0xbfeaff, color2: 0xffe6a8, size: 0.08, life: 0.6, drag: 0.15, gravity: 1, swirl: { w: 9, inward: -0.4 }, flat: true });
    board.pulse(0.5);
  }

  return { play: (i, color) => (color === BLACK ? chidori(i) : rasengan(i)), shockRing, flashAt, group, boltGeometry };
}
