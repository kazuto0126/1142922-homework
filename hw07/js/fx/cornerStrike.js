// 佔角演出：神獸登場之後，
//   紅（固拉多）：旁邊的大火山噴發，一顆熔岩火球劃出拋物線，鏡頭追在火球後上方，一路砸到被佔的角落。
//   藍（蓋歐卡）：海面湧起一道巨浪，鏡頭騎在浪頭後方，跟著浪衝上棋盤、拍碎在被佔的角落。
// 演完把鏡頭還給玩家（回到演出前的位置）；點一下或按 Esc／空白鍵可以直接跳到結尾。
import * as THREE from 'three';
import { RED, BLUE } from '../core/rules.js';
import { STRIKE, arcPoint, chaseCam, waveStart } from './cornerStrikePlan.js';

const CRATER = new THREE.Vector3(-34, 11.8, -26); // 大火山的火山口（和 opening.js 同一個位置）
const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
const arr = v => [v.x, v.y, v.z];
const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = k => k * k * (3 - 2 * k);
const span = (t, a, b) => clamp01((t - a) / (b - a));

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 熔岩火球：白熱的核心＋裂開的岩殼＋外圈光暈 */
export function makeFireball(glowTex) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
  const shellGeo = new THREE.IcosahedronGeometry(0.95, 1);
  const p = shellGeo.attributes.position;
  for (let i = 0; i < p.count; i++) { const s = 0.85 + Math.random() * 0.3; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); }
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0x2a140c, emissive: 0xff3a08, emissiveIntensity: 1.6, roughness: 0.9, flatShading: true, transparent: true, opacity: 0.88 }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff6a18, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.scale.setScalar(6);
  g.add(core, shell, halo);
  g.userData = { shell, halo };
  return g;
}

/** 巨浪：照真正的捲浪剖面（後坡緩升 → 浪峰 → 往前捲出的浪唇 → 內凹的浪面 → 浪腳）沿寬度方向拉出來。
 *  剖面座標 [z（往前）, y（往上）]；中間高、兩端低。 */
const WAVE_PROFILE = [[-7, 0], [-4.5, 0.8], [-2.5, 2.2], [-1, 3.6], [0.3, 4.5], [1.5, 4.7], [2.6, 4.1], [3.2, 3.1], [2.9, 2.3], [2.2, 2.05], [1.7, 1.5], [1.6, 0.7], [2.2, 0]];
export function makeWave() {
  const curve = new THREE.CatmullRomCurve3(WAVE_PROFILE.map(([z, y]) => new THREE.Vector3(0, y, z)));
  const N = 70, M = 80, W = 20;
  const prof = curve.getSpacedPoints(N);
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= M; j++) {
    const u = j / M, x = (u - 0.5) * W, bulge = 1 - Math.pow(Math.abs(x) / (W / 2), 2) * 0.6;
    for (let i = 0; i <= N; i++) { const q = prof[i]; pos.push(x, q.y * bulge, q.z * (0.6 + 0.4 * bulge)); uv.push(u, i / N); }
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { uA: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vU; varying vec3 vN; void main(){ vU = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uA, uT; varying vec2 vU; varying vec3 vN;
      float h(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
      void main(){
        float v = vU.y;                                       // 0 後坡底 → 0.45 浪峰 → 0.62 浪唇尖 → 1 浪腳
        vec3 deep = vec3(.0, .025, .1), body = vec3(.0, .1, .32), glass = vec3(.02, .3, .45), foam = vec3(.78, .9, .96);
        vec3 c = mix(deep, body, smoothstep(0., .4, v));
        c = mix(c, glass, smoothstep(.62, .78, v) * (1. - smoothstep(.9, 1., v)) * .8); // 浪面透光的青綠
        float streak = smoothstep(.7, 1., h(floor(vU.x * 120.) + floor(uT * 12. + v * 9.)));
        float lip = smoothstep(.5, .57, v) * (1. - smoothstep(.62, .68, v));             // 浪唇尖：一條白沫
        float toe = smoothstep(.93, 1., v);                                                // 浪腳的白沫
        c = mix(c, foam, clamp(lip * (.55 + .45 * streak) + toe * .55, 0., 1.));
        c += vec3(.0, .05, .08) * streak * smoothstep(.2, .5, v) * (1. - lip); // 浪身上被拉長的水紋
        c += vec3(.05, .12, .16) * pow(1. - abs(vN.z), 4.);
        float a = .94 * uA * smoothstep(0., .07, vU.x) * smoothstep(1., .93, vU.x) * smoothstep(0., .08, v);
        gl_FragColor = vec4(c, a);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 4;
  return m;
}

export function createCornerStrike({ stage, board, fx, moveFx, sfx }) {
  const glowTex = glowTexture();
  const fireball = makeFireball(glowTex); fireball.visible = false; stage.scene.add(fireball);
  const wave = makeWave(); wave.visible = false; stage.scene.add(wave);
  (stage.scene.userData.warm ||= []).push(fireball, wave); // 讓開場暖機時一起先編譯（第一次佔角才不會卡）
  const cam = stage.camera, controls = stage.controls;

  /** 演出一次；cornerIdx：被佔的角，side：RED / BLUE */
  function play(cornerIdx, side) {
    const red = side === RED, T = STRIKE[red ? 'red' : 'blue'];
    const corner = board.cellCenter(cornerIdx, 0), C = arr(corner);
    const saved = { pos: cam.position.clone(), target: controls.target.clone(), enabled: controls.enabled };
    controls.enabled = false; stage.freeCamera(true);

    // 開場鏡頭：紅＝從角落後方望向火山；藍＝從角落後方望向海面湧起的浪
    const S = red ? arr(CRATER) : waveStart(C, 34);
    const out = corner.clone().sub(v3(S)).setY(0).normalize(); // 從火山／海往角落的方向
    const introPos = corner.clone().addScaledVector(out, 7).add(new THREE.Vector3(0, red ? 6 : 4.5, 0));
    const introTarget = red ? CRATER.clone().add(new THREE.Vector3(0, 5, 0)) : v3(S).add(new THREE.Vector3(0, 3, 0));
    const waveEnd = corner.clone().addScaledVector(out, 2.5);

    let t = 0, skipped = false, fired = { erupt: false, launch: false, impact: false };
    const lastPos = new THREE.Vector3(), lastTarget = new THREE.Vector3();
    const onSkip = e => { if (e.type !== 'keydown' || e.key === 'Escape' || e.key === ' ') skipped = true; };
    stage.renderer.domElement.addEventListener('pointerdown', onSkip); window.addEventListener('keydown', onSkip);

    const ballAt = k => v3(arcPoint(k, arr(CRATER), C, 26));
    const waveAt = k => new THREE.Vector3().lerpVectors(v3(S), waveEnd, k);

    function impact() {
      fired.impact = true;
      fireball.visible = false; wave.visible = false;
      const at = corner.clone();
      stage.shake(red ? 0.75 : 0.6);
      stage.flashSky(red ? 0xff3a08 : 0x3aa8ff, 700);
      fx.shock(at, red ? 0xff7a10 : 0x2ac0ff, { to: 7, ms: 650, ...(red ? { teeth: 22, jag: 0.08 } : {}) });
      setTimeout(() => fx.shock(at, red ? 0xffb040 : 0x8fe6ff, { to: 4.5, ms: 520, opacity: 0.8, ...(red ? { teeth: 15, jag: 0.1 } : {}) }), 90);
      if (red) {
        sfx('tier-red-3'); sfx('quake');
        fx.emit({ at: at.clone().setY(0.4), count: 260, palette: 'lava', speed: 6, up: 11, life: 1.4, gravity: 12, size: 0.38, radius: 0.6 });
        fx.emit({ at: at.clone().setY(0.4), count: 70, palette: 'rock', speed: 5, up: 8, life: 1.3, gravity: 16, size: 0.4, radius: 0.5 });
        fx.pillar(at, RED, { h: 4.2, r: 0.7, ms: 1500 });
        moveFx.decal(at, 'crack', { size: 6, ms: 2600, grow: 2.2 });
      } else {
        sfx('tier-blue-3');
        fx.emit({ at: at.clone().setY(0.5), count: 320, palette: 'water', speed: 5, up: 13, life: 1.5, gravity: 11, size: 0.34, radius: 1.2 });
        fx.pillar(at, BLUE, { h: 4.6, r: 0.9, ms: 1400 });
        moveFx.decal(at, 'ripple', { size: 4.5, ms: 2400, grow: 2.6 });
        stage.surge(0.8, 1600);
      }
    }

    return new Promise(done => {
      const stop = stage.onFrame(dt => {
        t += dt;
        if (skipped && t < T.back) { t = T.back; }
        // ---- 事件 ----
        if (!fired.erupt && t >= T.erupt) {
          fired.erupt = true;
          if (red) {
            sfx('quake'); stage.shake(0.25);
            fx.emit({ at: CRATER, count: 240, palette: 'lava', speed: 6, up: 17, life: 1.8, gravity: 12, size: 0.8, radius: 1.6 });
            fx.emit({ at: CRATER, count: 60, palette: 'rock', speed: 5, up: 14, life: 1.6, gravity: 14, size: 0.7, radius: 1.4 });
            fx.shock(CRATER.clone().setY(CRATER.y + 0.3), 0xff7a10, { to: 10, ms: 700, teeth: 18, jag: 0.08 });
            fx.pillar(CRATER, RED, { h: 9, r: 2.2, ms: 1600 });
            stage.flashSky(0xff3a08, 900);
          } else {
            sfx('thunder'); stage.surge(1, 2600);
          }
        }
        if (red && fired.erupt && !fired.launch) { // 噴發到火球飛出之間，火山口持續噴熔岩
          fx.emit({ at: CRATER, count: 26, palette: 'lava', speed: 3.5, up: 15, life: 1.6, gravity: 11, size: 0.9, radius: 1.4 });
          fx.emit({ at: CRATER, count: 4, palette: 'rock', speed: 2, up: 6, life: 2.2, gravity: -1.5, size: 1.6, radius: 1.6 }); // 往上飄的黑煙
        }
        if (!fired.launch && t >= T.launch && !skipped) {
          fired.launch = true; sfx('whoosh');
          if (red) fireball.visible = true; else { wave.visible = true; wave.rotation.y = Math.atan2(out.x, out.z); }
        }
        if (!fired.impact && (t >= T.impact || skipped)) impact();

        // ---- 物體 ----
        const k = span(t, T.launch, T.impact);
        if (fireball.visible) {
          const e = k * k * (1.6 - 0.6 * k); // 先慢後快，像被重力拉下來
          const p = ballAt(e);
          fireball.position.copy(p);
          fireball.userData.shell.rotation.x += dt * 5; fireball.userData.shell.rotation.y += dt * 3;
          fireball.userData.halo.material.opacity = 0.75 + Math.sin(t * 40) * 0.25;
          fx.emit({ at: p, count: 7, palette: 'lava', speed: 1.2, up: 0.6, life: 0.8, gravity: 3, size: 0.5, radius: 0.5 });
          fx.emit({ at: p, count: 2, palette: 'rock', speed: 0.6, up: 0.4, life: 1.1, gravity: -1, size: 0.7, radius: 0.4 });
        }
        if (wave.visible) {
          const e = smooth(k) * 0.35 + k * 0.65;
          wave.position.copy(waveAt(e)); wave.position.y = -0.6;
          const grow = 0.45 + 0.85 * smooth(span(k, 0, 0.5)), crash = 1 - 0.6 * smooth(span(k, 0.86, 1));
          wave.scale.set(1, grow * crash, 0.8 + 0.4 * grow);
          wave.material.uniforms.uA.value = Math.min(1, k * 4);
          wave.material.uniforms.uT.value = t;
          const side = new THREE.Vector3(out.z, 0, -out.x), crest = wave.position.clone().addScaledVector(out, 2.6);
          for (let j = 0; j < 12; j++) fx.emit({ at: crest.clone().addScaledVector(side, (Math.random() - 0.5) * 16).setY(-0.6 + (3.4 + Math.random() * 1.4) * grow * crash), count: 1, palette: 'water', speed: 0.6, up: 3, life: 0.7, gravity: 8, size: 0.2 + Math.random() * 0.25, vx: out.x * 6, vz: out.z * 6, radius: 0 });
          if (Math.random() < 0.4 && Math.hypot(wave.position.x, wave.position.z) < 6) moveFx.decal(wave.position.clone().addScaledVector(side, (Math.random() - 0.5) * 8).setY(0), 'ripple', { size: 1.2, ms: 900, grow: 1.6 });
        }

        // ---- 鏡頭 ----
        let pos, target;
        if (t < T.launch) { // 轉向火山／海面
          const e = smooth(span(t, 0, T.launch * 0.85));
          pos = saved.pos.clone().lerp(introPos, e); target = saved.target.clone().lerp(introTarget, e);
        } else if (t < T.impact) { // 追著火球／騎在浪頭後
          let c;
          if (red) {
            const e = k * k * (1.6 - 0.6 * k), e2 = Math.min(1, e + 0.03);
            const p = arr(ballAt(e)), vel = arr(ballAt(e2).sub(ballAt(e)));
            c = chaseCam(p, vel, { back: 9, up: 7 - 4 * smooth(span(k, 0.1, 0.45)) + 5 * smooth(span(k, 0.75, 1)), lead: 1 + 5 * smooth(span(k, 0.15, 0.5)) }); // 剛離開火山口時拉高（避開山體）、盯著火球不看天空
          } else {
            // 在浪的側邊平行跟拍：看得到捲起的浪面與浪頭白沫；快到角落時升高、轉向棋盤
            const w = waveAt(smooth(k) * 0.35 + k * 0.65), side = new THREE.Vector3(out.z, 0, -out.x);
            if (side.dot(corner) > 0) side.negate(); // 站在棋盤外側那邊拍，不會被棋盤擋住
            const rise = smooth(span(k, 0.7, 1));
            c = { pos: arr(w.clone().addScaledVector(side, 16 - 8 * rise).addScaledVector(out, 6 - 10 * rise).setY(3.6 + 5.5 * rise)),
                  target: arr(w.clone().addScaledVector(out, 1.5 + 2.5 * rise).setY(2.4 - 1.6 * rise)) };
          }
          const blend = smooth(span(k, red ? 0.12 : 0, red ? 0.45 : 0.3));
          pos = introPos.clone().lerp(v3(c.pos), blend); target = introTarget.clone().lerp(v3(c.target), blend);
        } else if (t < T.back) { // 落地瞬間：停在原地、往前壓一點
          pos = lastPos.clone().lerp(corner.clone().add(new THREE.Vector3(0, 5, 0)).addScaledVector(out, -6), dt * 1.5); target = lastTarget.clone().lerp(corner, dt * 4);
        } else { // 回到玩家原本的視角
          const e = smooth(span(t, T.back, T.end));
          pos = lastPos.clone().lerp(saved.pos, e); target = lastTarget.clone().lerp(saved.target, e);
          if (e < 1) { cam.position.copy(pos); controls.target.copy(target); }
        }
        if (t < T.back) { lastPos.copy(pos); lastTarget.copy(target); cam.position.copy(pos); controls.target.copy(target); }

        if (t >= T.end) {
          stop();
          fireball.visible = false; wave.visible = false;
          cam.position.copy(saved.pos); controls.target.copy(saved.target);
          stage.freeCamera(false); controls.enabled = saved.enabled;
          stage.renderer.domElement.removeEventListener('pointerdown', onSkip); window.removeEventListener('keydown', onSkip);
          done();
        }
      });
    });
  }

  return { play };
}
