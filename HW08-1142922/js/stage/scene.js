// 3D 舞台：渲染器、後製（光暈＋調色）、天空（黃昏逆光 → 雷雲暴雨）、燈光、雨、閃電、鏡頭控制、自動畫質。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { EXPOSURE, vivid } from '../core/vivid.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { updateTweens, tween, ease, tweenCount } from './tween.js';
import { sunElevation, keyLightMix } from '../core/staging.js';
import { ORDER } from '../core/drawOrder.js';

// ---- 著色器只編譯一次 ----
// 特效（衝擊環、光柱、風漏斗、電弧…）每次用完就把材質 dispose；three.js 會連帶刪掉編譯好的程式，
// 下一手同一個特效又要重新編譯（Windows 的 ANGLE 一支 20～100 ms）→ 每次落子都頓一下。
// 對策：自訂 Shader 的材質，同一份程式碼第一次 dispose 時留一個「代表」不釋放，程式碼的編號才不會被回收；
// 編譯好的程式則在建立時就釘住（見 createScene 裡 renderer.info.programs 的 push；整個遊戲只有約 40 種，常駐也很省）。
{
  const keep = new Map(), dispose0 = THREE.ShaderMaterial.prototype.dispose;
  // three.js 在材質取得程式之前一定會呼叫 onBeforeCompile：用它標記「這個材質真的編譯過」（沒畫過的不能當代表）
  THREE.ShaderMaterial.prototype.onBeforeCompile = function () { this.__compiled = true; };
  THREE.ShaderMaterial.prototype.dispose = function () {
    const key = `${this.vertexShader}\u0000${this.fragmentShader}\u0000${JSON.stringify(this.defines || {})}`;
    if (this.__compiled && !keep.has(key)) { keep.set(key, this); return; }
    dispose0.call(this);
  };
}

// ---- 法線不能是 NaN ----
// three.js 的逐面打光（樹）和凹凸貼圖（岩壁、石像、棋盤側面）用相鄰像素的差值求法線。面小到只剩一個像素、或剛好側對鏡頭時，
// 差值是 0，normalize 會算出 NaN；一個 NaN 像素經過泛光就會讓整個畫面黑掉一格。改成算不出方向時沿用原本的法線。
{
  const C = THREE.ShaderChunk, swap = (k, a, b) => { C[k] = C[k].replaceAll(a, b); };
  C.common += '\nvec3 unitOr( vec3 v, vec3 other ) { float d = dot( v, v ); return d > 1e-30 && d < 1e30 ? v * inversesqrt( d ) : other; }\n';
  swap('normal_fragment_begin', 'normalize( cross( fdx, fdy ) )', 'unitOr( cross( fdx, fdy ), vec3( 0.0, 0.0, 1.0 ) )');
  swap('bumpmap_pars_fragment', 'normalize( dFdx( surf_pos.xyz ) )', 'unitOr( dFdx( surf_pos.xyz ), vec3( 0.0 ) )');
  swap('bumpmap_pars_fragment', 'normalize( dFdy( surf_pos.xyz ) )', 'unitOr( dFdy( surf_pos.xyz ), vec3( 0.0 ) )');
  swap('bumpmap_pars_fragment', 'normalize( abs( fDet ) * surf_norm - vGrad )', 'unitOr( abs( fDet ) * surf_norm - vGrad, surf_norm )');
}

// ---- 沒亮的燈不要算 ----
// 閃電、大招的燈平常亮度是 0，陣營光也照不到遠處的山谷，但 three.js 照樣替每個像素算完整的反光，再乘上 0。
// 先看這盞燈照不照得到這個像素，照不到就跳過：畫面完全一樣，10 盞燈的山谷只剩兩、三盞要算。
{
  const C = THREE.ShaderChunk, call = 'RE_Direct( directLight,';
  C.lights_fragment_begin = C.lights_fragment_begin.replaceAll(call, `if ( directLight.visible ) ${call}`);
  C.lights_pars_begin = C.lights_pars_begin.replace(/(void getDirectionalLightInfo[\s\S]*?light\.visible = )true;/, '$1( light.color != vec3( 0.0 ) );');
}

// 鏡頭壓低一點：棋盤後方要看得到峽谷、石像、遠山與天空（棋盤浮在峽谷上空）
// 注視點放在棋盤後上方：棋盤的俯角不變，但落在畫面下半，上半留給峽谷、瀑布、遠山與天空
export const HOME = new THREE.Vector3(0, 13.2, 12.6);   // 俯角約 35°，棋盤看得清楚
export const HOME_TARGET = new THREE.Vector3(0, 0.2, -1.0);
export const SUN_DIR = new THREE.Vector3(0.18, 0.07, -1).normalize(); // 夕陽在瀑布正後方偏右、貼近地平線（逆光）

// 月亮：在瀑布缺口正上方、左右兩尊守護石像之間（仰角約 15°）
export const MOON_DIR = new THREE.Vector3(-0.1, 0.27, -1).normalize();

/** 天空的顏色：寫螢幕上要看到的 hex，反推線性數值（負值捨去：環境貼圖會拿去做模糊，不能有負的光） */
const skyRGB = (hex, k = 1) => vivid(hex, k).map((c) => Math.max(0, c));
const G3 = (hex, k = 1) => `vec3(${skyRGB(hex, k).map((c) => c.toFixed(4)).join(', ')})`;
const skyColor = (hex, k = 1) => new THREE.Color().setRGB(...skyRGB(hex, k), THREE.LinearSRGBColorSpace);

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
    uniforms: { uTime: { value: 0 }, uStorm: { value: 0 }, uNight: { value: 0 }, uMoon: { value: 0 },
      uSun: { value: SUN_DIR.clone() }, uMoonDir: { value: MOON_DIR.clone() }, uBolt: { value: 0 },
      uBoltDir: { value: new THREE.Vector3(-0.4, 0.5, -0.8).normalize() }, uFlash: { value: new THREE.Vector3() }, uDark: { value: 0 } },
    // 深度推到無限遠：天空最後才畫（core/drawOrder.js），前面已經有東西的像素整個跳過
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime, uStorm, uBolt, uDark, uNight, uMoon;
      uniform vec3 uSun, uMoonDir, uBoltDir, uFlash;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      vec3 hash3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }

      // 星：方向乘上尺度後落在 3D 格子裡，每格最多一顆；星點離球面越遠越暗（自然的亮度分布）。
      // 用螢幕導數決定最小星點大小，鏡頭移動時不會閃爍。
      vec3 stars(vec3 d, float scale, float density, float size){
        vec3 p = d * scale, c = floor(p), h = hash3(c);
        if (h.x > density) return vec3(0.0);
        vec3 sp = c + 0.25 + 0.5 * hash3(c + 17.31);
        float dist = length(p - sp);
        float px = max(length(fwidth(p)) * 0.7, 1e-4);
        float r = max(size * (0.4 + h.y), px);
        float b = exp(-dist * dist / (r * r)) * (size * size) / (r * r) * (0.25 + 1.6 * h.z * h.z);
        float tw = 0.72 + 0.28 * sin(uTime * (1.5 + h.y * 5.0) + h.z * 60.0);
        vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.68), h.y);
        return tint * b * tw;
      }

      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0), s = uStorm;
        float t1 = smoothstep(0.0, 0.55, uNight);        // 黃昏 → 藍調時刻
        float t2 = smoothstep(0.45, 1.0, uNight);        // 藍調時刻 → 深夜
        float sunEl = uSun.y;
        vec2 dh = normalize(d.xz + 1e-5), sh = normalize(uSun.xz + 1e-5);
        float sunward = pow(max(dot(dh, sh) * 0.5 + 0.5, 0.0), 3.0);  // 太陽那一側的地平線
        float md = dot(d, uMoonDir);
        float moonSky = uMoon * (1.0 - s * 0.7);

        // ---- 天空漸層：黃昏、藍調時刻（日落側殘紅、對側紫藍）、深夜（月光下帶藍） ----
        vec3 duskHor = ${G3(0xffc478)}, duskMid = ${G3(0xf47a7c)}, duskTop = ${G3(0x7a50b8)};        // 火燒雲：金橘 → 珊瑚粉 → 靛紫
        vec3 twHor = mix(${G3(0x8a70dc)}, ${G3(0xff9058)}, sunward), twMid = mix(${G3(0x5a48b8)}, ${G3(0xc85c9c)}, sunward), twTop = ${G3(0x2e2c80)};
        vec3 ntHor = mix(${G3(0x4668cc)}, ${G3(0x5f86e2)}, moonSky), ntMid = mix(${G3(0x2a409e)}, ${G3(0x3856b4)}, moonSky), ntTop = mix(${G3(0x141c58)}, ${G3(0x1a2670)}, moonSky);   // 夜空是寶藍，不是黑
        vec3 hor = mix(mix(duskHor, twHor, t1), ntHor, t2);
        vec3 mid = mix(mix(duskMid, twMid, t1), ntMid, t2);
        vec3 top = mix(mix(duskTop, twTop, t1), ntTop, t2);
        vec3 stormHor = mix(${G3(0x7c78c4)}, ${G3(0x5c56b0)}, t2), stormMid = mix(${G3(0x524e9c)}, ${G3(0x3a3684)}, t2), stormTop = mix(${G3(0x28265c)}, ${G3(0x1c1a4c)}, t2);   // 暴雨是帶電的靛紫
        hor = mix(hor, stormHor, s); mid = mix(mid, stormMid, s); top = mix(top, stormTop, s);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, top, smoothstep(0.18, 0.75, h));
        // 地平線下的殘照：太陽剛沉時日落側地平線那一圈最亮，越沉越窄越暗
        float after = smoothstep(-0.3, -0.01, sunEl) * smoothstep(0.1, -0.02, sunEl);
        col += vec3(1.0, 0.38, 0.12) * after * sunward * exp(-max(d.y, 0.0) * 14.0) * 0.55 * (1.0 - s);

        // ---- 星空與銀河（雲、暴雨、月光都會遮掉一些） ----
        float starK = smoothstep(0.4, 0.85, uNight) * (1.0 - s) * smoothstep(-0.02, 0.25, d.y);
        vec3 starCol = vec3(0.0);
        if (starK > 0.0) {   // 黃昏與暴雨時整段跳過
        vec3 mwN = normalize(vec3(0.42, 0.5, 0.76));
        float band = dot(d, mwN);
        vec2 mwUv = vec2(atan(d.z, d.x) * 2.2, band * 9.0);
        float mw = exp(-band * band / 0.03) * (0.45 + 0.55 * fbm(mwUv * 1.6)) * (1.0 - 0.75 * smoothstep(0.45, 0.75, fbm(mwUv * 3.1 + 7.0)));
        starCol = stars(d, 230.0, 0.06, 0.09) * 2.0 + stars(d, 520.0, 0.11 + mw * 0.25, 0.07) * 0.9;
        starCol += mix(vec3(0.42, 0.5, 1.0), vec3(0.9, 0.5, 0.85), fbm(mwUv * 0.7 + 3.0)) * mw * 0.16;
        starCol *= 1.0 - uMoon * (0.15 + 0.8 * pow(max(md, 0.0), 10.0));
        }

        // ---- 夕陽本體與逆光光暈（沉到地平線下就看不到本體） ----
        float sd = max(dot(d, uSun), 0.0), sunK = (1.0 - smoothstep(0.2, 0.75, s)) * smoothstep(-0.2, 0.02, sunEl);
        vec3 sunTint = mix(vec3(1.0, 0.68, 0.32), vec3(1.0, 0.42, 0.16), smoothstep(0.07, -0.04, sunEl));
        float disc = smoothstep(0.9994, 0.9997, sd) * smoothstep(-0.005, 0.012, d.y);
        col += sunTint * (disc * 7.0 + pow(sd, 90.0) * 1.3 + pow(sd, 14.0) * 0.32 + pow(sd, 3.0) * 0.12) * sunK;

        // ---- 月亮：有月海、坑洞、明暗交界與邊緣變暗的盈凸月，外圈冷色光暈 ----
        vec3 T = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), B = cross(T, uMoonDir);
        const float MR = 0.032;
        vec2 mu = vec2(dot(d, T), dot(d, B)) / MR;
        float mr = length(mu);
        float edgeW = max(fwidth(mr) * 1.2, 0.01);
        float disk = step(0.0, md) * (1.0 - smoothstep(1.0 - edgeW, 1.0 + edgeW, mr));
        vec3 moonBody = vec3(0.0);
        if (disk > 0.0 && uMoon > 0.0) {   // 只有月面上的像素才算月海與坑洞（省效能）
          vec3 mn = vec3(mu, sqrt(max(0.0, 1.0 - mr * mr)));
          float maria = smoothstep(0.4, 0.62, fbm(mu * 1.5 + vec2(3.7, 1.3)));
          float crater = fbm(mu * 7.0 + 11.0);
          float albedo = 0.95 - maria * 0.45 - (crater - 0.5) * 0.22;
          float lit = smoothstep(-0.06, 0.28, dot(mn, normalize(vec3(-0.42, 0.22, 0.88))));
          float limb = 0.62 + 0.38 * mn.z;
          moonBody = (vec3(1.0, 0.96, 0.88) * albedo * lit * limb * 1.05 + vec3(0.03, 0.04, 0.06) * albedo * (1.0 - lit)) * disk;
        }
        float mdc = max(md, 0.0);
        vec3 moonGlow = vec3(0.7, 0.8, 1.0) * (pow(mdc, 3000.0) * 0.35 * (1.0 - disk) + pow(mdc, 400.0) * 0.26 + pow(mdc, 40.0) * 0.06 + pow(mdc, 6.0) * 0.02);
        col = mix(col, vec3(0.0), disk * uMoon);            // 月面擋住後面的星
        col += starCol * starK * (1.0 - disk * uMoon);
        col += moonBody * uMoon + moonGlow * max(uMoon, 0.14 * t2) * (1.0 - s * 0.6);

        // ---- 雲：黃昏金邊層雲 → 藍調時刻的暗剪影（底部殘紅）→ 夜裡被月光鑲銀邊；暴雨是厚雷雲 ----
        vec2 uv = d.xz / max(d.y + 0.25, 0.07) * 1.25 + vec2(uTime * 0.01, uTime * 0.004 + uTime * 0.02 * s);
        float n = fbm(uv), n2 = fbm(uv * 2.3 + 4.0);
        float cover = mix(mix(0.6, 0.56, t2), 0.3, s);
        cover += uMoon * 0.4 * smoothstep(0.93, 0.995, md);   // 月出時月亮周圍雲散開
        float cloud = smoothstep(cover, cover + 0.3, n) * smoothstep(-0.03, 0.28, d.y);
        float rim = smoothstep(cover, cover + 0.1, n) * (1.0 - smoothstep(cover + 0.1, cover + 0.32, n));
        vec3 cDusk = mix(${G3(0xc4608c)}, ${G3(0xffce80)}, clamp(pow(sd, 3.0) * (1.15 - n2 * 0.6), 0.0, 1.0));
        vec3 cTw = mix(${G3(0x6a4aa8)}, ${G3(0xff7c5c)}, pow(sd, 3.0) * after * (1.0 - n2 * 0.5));
        vec3 cNight = mix(${G3(0x34469a)}, ${G3(0x6f86d0)}, moonSky * (1.0 - n2 * 0.8))
          + vec3(0.6, 0.68, 0.88) * rim * (pow(mdc, 10.0) * 1.4 + 0.12) * uMoon;
        vec3 cStorm = mix(mix(${G3(0x3c3878)}, ${G3(0x807cc4)}, n2), mix(${G3(0x26225c)}, ${G3(0x5a54ac)}, n2), t2);
        vec3 cCol = mix(mix(mix(cDusk, cTw, t1), cNight, t2), cStorm, s);
        col = mix(col, cCol, cloud * mix(0.75, 0.96, s));

        // 閃電照亮雲層（夜裡更顯眼）
        float bd = max(dot(d, uBoltDir), 0.0);
        col += vec3(0.62, 0.72, 1.0) * uBolt * (pow(bd, 30.0) * 1.2 + cloud * pow(bd, 4.0) * (0.6 + 0.4 * t2) + 0.08);
        // 雨幕：靠近地平線的灰紗
        col = mix(col, mix(${G3(0x7672bc)}, ${G3(0x5650a8)}, t2), s * smoothstep(0.3, 0.0, d.y) * 0.5);
        col *= 1.0 - uDark * 0.75;
        col += uFlash * smoothstep(0.0, 0.6, d.y + 0.2);
        if (d.y < 0.0) col *= 0.55;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(300, 64, 32), mat);
}

/**
 * 環境反射（PMREM）：用天空本身＋幾塊發光板當光源。天色變化時在空檔重建（每次約數毫秒），
 * 讓石頭、棋子的反光跟著從夕陽暖光變成月光冷光。
 */
function makeEnvironment(renderer) {
  const env = new THREE.Scene();
  const sky = makeSky(); sky.scale.setScalar(0.2); env.add(sky);
  const panel = (w, h, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m); return m;
  };
  const sunP = panel(30, 8, [6, 6, -40]);       // 夕陽
  const leftP = panel(16, 12, [-30, 18, 0]);    // 佐助側：靛紫
  const rightP = panel(16, 12, [30, 18, 0]);    // 鳴人側：金橘
  const topP = panel(24, 24, [0, 40, 10]);      // 頂光
  const moonP = panel(10, 10, MOON_DIR.clone().multiplyScalar(40).toArray()); // 月
  const pmrem = new THREE.PMREMGenerator(renderer);
  let rt = null;
  const c = new THREE.Color();
  function build({ night = 0, storm = 0, moon = 0, sunDir = SUN_DIR, keySun = 1 } = {}) {
    const u = sky.material.uniforms;
    u.uNight.value = night; u.uStorm.value = storm; u.uMoon.value = moon; u.uSun.value.copy(sunDir);
    sunP.position.copy(sunDir).multiplyScalar(40).setY(Math.max(1, sunDir.y * 40 + 3)); sunP.lookAt(0, 0, 0);
    const after = Math.max(0, Math.min(1, (sunDir.y + 0.3) / 0.3));   // 太陽沉下後地平線的殘照
    sunP.material.color.setRGB(1.0, 0.66 - 0.25 * (1 - keySun), 0.38 - 0.24 * (1 - keySun)).multiplyScalar(3.0 * keySun + 1.1 * after * (1 - keySun));
    const sideK = 0.35 * (1 - 0.45 * night);
    leftP.material.color.set(0x8f7cff).lerp(c.set(0x9aa0b8), 0.5).multiplyScalar(sideK);
    rightP.material.color.set(0xff8a1f).lerp(c.set(0xb8aa9a), 0.5).multiplyScalar(sideK);
    topP.material.color.copy(c.set(0xdde4ff).lerp(new THREE.Color(0x6f82b8), night)).multiplyScalar(1.0 - 0.65 * night + 0.25 * moon);
    moonP.material.color.setRGB(0.75, 0.84, 1.0).multiplyScalar(2.6 * moon * (1 - storm * 0.8));
    const next = pmrem.fromScene(env, 0.04);
    const old = rt; rt = next;
    return { texture: next.texture, dispose: () => old?.dispose() };
  }
  return { build };
}

// 最後一關：疊上泛光、色調映射、調色，一次畫到螢幕（分成三次全螢幕處理的話，內建顯示卡光搬資料就要一兩毫秒）
const GRADE = {
  uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, uBloom: { value: 1 }, toneMappingExposure: { value: EXPOSURE }, uTime: { value: 0 }, uVignette: { value: 0.42 }, uGrain: { value: 0.028 }, uChroma: { value: 0 }, uImpact: { value: 0 }, uImpactTint: { value: new THREE.Color(1, 1, 1) }, uRed: { value: 0 },
    uZoom: { value: 0 }, uZoomC: { value: new THREE.Vector2(0.5, 0.5) }, uLines: { value: 0 }, uLineTint: { value: new THREE.Color(1, 1, 1) }, uAspect: { value: 1.6 }, uDesat: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse, tBloom; uniform float uBloom, uTime, uVignette, uGrain, uChroma, uImpact, uRed, uZoom, uLines, uAspect, uDesat; uniform vec3 uImpactTint, uLineTint; uniform vec2 uZoomC; varying vec2 vUv;
    #include <tonemapping_pars_fragment>
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    const float MID = ${Math.sqrt(0.18 / EXPOSURE).toFixed(4)};   // 中間調的亮度（開根號後）
    vec3 light(vec2 p){
      vec3 h = texture2D(tDiffuse, p).rgb;
      if (uBloom > 0.0) { vec4 b = texture2D(tBloom, p); h += b.rgb * b.a; }
      return h;
    }
    void main(){
      vec2 q = vUv - 0.5;
      vec3 h;
      if (uZoom > 0.0) {   // 放射狀動態模糊（高速衝刺、衝擊時）：往 uZoomC 方向取樣。先壓縮亮度再平均，亮點才不會拖出過曝的線；色調映射最後做一次就好
        vec2 dz = (vUv - uZoomC) * uZoom * 0.06;
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 10; i++) { vec3 s = light(vUv - dz * (float(i) / 9.0)), r = sqrt(abs(s)); acc += sign(s) * r / (r + MID); }   // 鮮豔的顏色會有負值（vivid.js），正負號要留著
        acc = clamp(acc / 10.0, -0.998, 0.998); h = MID * acc / (1.0 - abs(acc)); h *= abs(h);
      } else if (uChroma > 0.0) { vec2 o = q * uChroma * 0.012; h = vec3(light(vUv + o).r, light(vUv).g, light(vUv - o).b); }
      else h = light(vUv);
      vec3 c = sRGBTransferOETF(vec4(AgXToneMapping(h), 1.0)).rgb;
      // 調色：柔和的 S 曲線、暗部帶靛、亮部帶暖；灰的地方多拉一點飽和度（本來就鮮豔的不動），黑位留一點空氣感
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.2);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.97, 0.98, 1.08), vec3(1.03, 1.0, 0.96), smoothstep(0.08, 0.65, l));
      float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c = max(vec3(0.0), mix(vec3(l2), c, 1.3 - 0.3 * smoothstep(0.1, 0.6, sat) - 0.2 * smoothstep(0.65, 1.0, l2)));
      c = c * 0.97 + vec3(0.008, 0.008, 0.016);
      if (uRed > 0.0) {   // 萬花筒寫輪眼：世界變成血紅的單色（黑仍是黑，亮處變成血紅）
        float lr = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float lc = smoothstep(0.03, 0.85, lr);                     // 拉高對比：暗的更暗、亮的變血紅
        vec3 rw = vec3(lc * 1.15 + 0.015, lc * lc * 0.12, lc * lc * 0.1);
        c = mix(c, rw, uRed);
      }
      if (uDesat > 0.0) c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.92, 0.96, 1.05), uDesat);   // 落敗時褪色、偏冷
      c *= 1.0 - (uVignette + uRed * 0.35 + uDesat * 0.25) * smoothstep(0.32, 0.85, length(q * vec2(1.0, 0.85)) * 1.15);
      c += (hash(vUv * 913.0 + fract(uTime) * 61.0) - 0.5) * uGrain;
      if (uLines > 0.0) {  // 動畫式集中線：從畫面中心往外的細長亮線，每 1/24 秒換一次
        vec2 r = (vUv - uZoomC) * vec2(uAspect, 1.0);
        float ang = atan(r.y, r.x), rad = length(r);
        float fr = floor(uTime * 24.0);
        float id = floor(ang * 64.0 / 3.14159);
        float h = hash(vec2(id, fr));
        float w = fract(ang * 64.0 / 3.14159);
        float line = step(0.72, h) * smoothstep(0.5, 0.0, abs(w - 0.5) * (1.2 + h * 3.0)) * smoothstep(0.22 + h * 0.25, 0.75, rad);
        c = mix(c, uLineTint, clamp(line * uLines, 0.0, 0.85));
      }
      if (uImpact > 0.0) {
        float li = dot(c, vec3(0.2126, 0.7152, 0.0722));
        vec3 inv = mix(vec3(1.0), uImpactTint, smoothstep(0.15, 0.55, li)) * (1.0 - smoothstep(0.35, 0.6, li)) + uImpactTint * 0.08;
        c = mix(c, inv, uImpact);
      }
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

// 光束（螢幕空間）：太陽／月亮在畫面裡時，亮處沿著光源方向拉出放射狀的光柱（開場、月出、對決等鏡頭）。
// uRim＝棋盤四個邊在畫面上的直線（指向盤內為正）：盤面範圍內幾乎不疊光，低角度看棋時黑子才不會被染成褐色。
const SHAFTS = {
  uniforms: { tDiffuse: { value: null }, uLight: { value: new THREE.Vector2(0.5, 0.8) }, uK: { value: 0 }, uColor: { value: new THREE.Color(1, 0.8, 0.6) }, uAspect: { value: 1.6 }, uRim: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -9)) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uLight; uniform float uK, uAspect; uniform vec3 uColor, uRim[4]; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    vec3 look(vec2 p){ vec3 s = texture2D(tDiffuse, p).rgb; return dot(s, s) < 1e8 ? s : vec3(0.0); }   // 壞掉的像素（NaN、無限大）當成沒有光，才不會沿著光束拖出黑線
    void main(){
      vec3 c = look(vUv);
      if (uK > 0.001) {
        vec2 d = (vUv - uLight) * (0.9 / 24.0);
        vec2 uv = vUv - d * hash(vUv * 731.0);
        float decay = 1.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < 24; i++) {
          uv -= d;
          vec3 sm = look(clamp(uv, 0.001, 0.999));
          float l = dot(sm, vec3(0.2126, 0.7152, 0.0722));
          acc += sm * smoothstep(0.4, 1.4, l) * decay;
          decay *= 0.93;
        }
        float fall = smoothstep(1.05, 0.0, length((vUv - uLight) * vec2(uAspect, 1.0)));
        vec3 q = vec3(vUv * 2.0 - 1.0, 1.0);
        float inside = min(min(dot(uRim[0], q), dot(uRim[1], q)), min(dot(uRim[2], q), dot(uRim[3], q)));
        c += acc * (1.0 / 24.0) * uColor * uK * fall * fall * 1.7 * mix(1.0, 0.08, smoothstep(-0.2, 0.02, inside));
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
};

function makeRain() {
  const N = 9000, pos = new Float32Array(N * 6), seed = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60;
    pos.set([x, y, z, x, y, z], i * 6);
    seed[i * 2] = seed[i * 2 + 1] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const end = new Float32Array(N * 2); for (let i = 0; i < N; i++) end[i * 2 + 1] = 1;
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uCam: { value: new THREE.Vector3() }, uTint: { value: new THREE.Color(0.62, 0.7, 0.85) } },
    vertexShader: `attribute float aSeed; attribute float aEnd; uniform float uTime, uAmount; uniform vec3 uCam; varying float vA;
      void main(){
        vec3 p = position;
        float fall = mod(p.y - uTime * (22.0 + aSeed * 8.0), 30.0) - 6.0;
        p.y = fall + aEnd * 0.9;
        p.xz += floor((uCam.xz - position.xz) / 60.0 + 0.5) * 60.0;   // 用雨滴本身的位置決定繞回（兩端一起，不會拉出橫線）
        p.x += aEnd * 0.18;
        vA = step(aSeed, uAmount) * (0.1 + aEnd * 0.2);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'uniform vec3 uTint; varying float vA; void main(){ if (vA <= 0.0) discard; gl_FragColor = vec4(uTint * vA, 1.0); }',
  });
  const rain = new THREE.LineSegments(geo, mat);
  rain.frustumCulled = false;
  return rain;
}

/** 以球座標補間鏡頭（半徑、俯仰、方位分開走），方位取較短的那一邊；dTheta 有給就照它轉 */
let orbitSeq = 0;
function orbitTweenFor(camera, controls) {
  return ({ target, pos, dTheta }, ms) => {
    const my = ++orbitSeq;
    const t0 = controls.target.clone();
    const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(t0));
    const s1 = new THREE.Spherical().setFromVector3(pos.clone().sub(target));
    const dt = dTheta ?? Math.atan2(Math.sin(s1.theta - s0.theta), Math.cos(s1.theta - s0.theta));
    const sph = new THREE.Spherical();
    return tween(ms, (k) => {
      if (my !== orbitSeq) return;   // 又按了一次：交給新的補間
      controls.target.lerpVectors(t0, target, k);
      sph.set(s0.radius + (s1.radius - s0.radius) * k, s0.phi + (s1.phi - s0.phi) * k, s0.theta + dt * k);
      camera.position.setFromSpherical(sph).add(controls.target);
    }, { ease: ease.inOutCubic });
  };
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // 陰影改成「有東西在動才重畫」，見 tick()
  // 新編譯的程式一放進 three.js 的程式清單就釘住（使用次數多加 1），之後材質 dispose 也不會被刪掉。
  // 掛在清單的 push 上：連環境貼圖重算（閒置時才跑、用完馬上釋放的暫時材質）產生的程式也釘得到。
  {
    const progs = renderer.info.programs;
    if (Array.isArray(progs)) progs.push = function (...items) { for (const p of items) if (!p.__pinned) { p.__pinned = true; p.usedTimes++; } return Array.prototype.push.apply(this, items); };
  }

  const scene = new THREE.Scene();
  const sky = makeSky();
  sky.renderOrder = ORDER.sky;
  scene.add(sky);
  const envGen = makeEnvironment(renderer);
  scene.environment = envGen.build().texture;
  scene.environmentIntensity = 0.7;
  const fogDusk = skyColor(0xd08c98), fogStorm = skyColor(0x6460b0);
  const FOG = { tw: skyColor(0x8a68c4), night: skyColor(0x3858b8), moonlit: skyColor(0x4a72d0), stormNight: skyColor(0x4a469c) };   // 遠處是發亮的空氣，不是黑
  scene.fog = new THREE.FogExp2(fogDusk.clone(), 0.011);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 800);
  camera.position.copy(HOME);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.target.copy(HOME_TARGET);
  // 360° 環繞：水平方向不設限（背面的峽谷下游也有建模），只限制俯仰與遠近
  const LIMITS = { minDistance: 8, maxDistance: 24, minPolarAngle: Math.PI * 0.06, maxPolarAngle: Math.PI * 0.43, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity };
  controls.autoRotateSpeed = 1.5;   // 自動環視：約 40 秒轉一圈
  Object.assign(controls, LIMITS);
  controls.update();
  const orbitTween = orbitTweenFor(camera, controls);

  // 燈光：夕陽主光（逆光，從瀑布方向打來）、天光、雙方陣營邊緣光、閃電光
  const hemi = new THREE.HemisphereLight(0xb0a8ff, 0x2a1a14, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb070, 2.6);
  const KEY_LIFT = new THREE.Vector3(0, 14, 0);   // 主光抬高一點，影子不會拉得太長
  sun.position.copy(SUN_DIR).multiplyScalar(40).add(KEY_LIFT);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 90 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xc8d4ff, 0.55); fill.position.set(-3, 12, 14); scene.add(fill);
  // 陣營光：只當邊緣光用（從後方斜打，勾出棋子、石像的輪廓，不把盤面染色）
  const rimL = new THREE.PointLight(0x8f7cff, 5, 22, 1.8); rimL.position.set(-8, 3.2, -9); scene.add(rimL);
  const rimR = new THREE.PointLight(0xff8a1f, 5, 22, 1.8); rimR.position.set(8, 3.2, -9); scene.add(rimR);
  const boltLight = new THREE.DirectionalLight(0xbcd0ff, 0); boltLight.position.set(-10, 30, -20); scene.add(boltLight);
  // 特效用的兩顆點光源（螺旋丸、麒麟）：常駐、平常亮度 0。特效自己 new 燈再加進場景的話，
  // 燈的數量一變，所有有打光的材質（地形、石像、岩石…約 16 種）都要重新編譯，畫面會卡住一下。
  const fxLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 10, 2); l.userData.follow = null; scene.add(l); return l; });
  // 天光：太陽下山後，天空最亮的是瀑布後方的殘照，再來是雲後的月光。從那個方向打一盞不投影的柔光。
  // 這個場景的岩石主要靠逆光的光澤顯出質感，所以光要從後方來（從正面打幾乎沒有效果）。
  const skyKey = new THREE.DirectionalLight(0xb4acf0, 0); skyKey.position.set(6, 16, -30); scene.add(skyKey);
  const SKY_AFTER = new THREE.Vector3(6, 16, -30), SKY_MOON = new THREE.Vector3(-4, 22, -30);
  // 夜色用的顏色常數（每幀混色，不配置新物件）
  const LC = {
    sunHi: new THREE.Color(1, 0.69, 0.44), sunLow: new THREE.Color(1, 0.46, 0.24), afterglow: new THREE.Color(0.95, 0.42, 0.5), moon: new THREE.Color(0.6, 0.71, 1.0),
    hemiSkyDusk: new THREE.Color(0xd2b0ff), hemiSkyTw: new THREE.Color(0xa58cff), hemiSkyNight: new THREE.Color(0x6684ff), hemiGndDusk: new THREE.Color(0x6a3a2c), hemiGndNight: new THREE.Color(0x2c2560),
    fillDusk: new THREE.Color(0xffdcc0), fillNight: new THREE.Color(0x9fb4ff), skyTw: new THREE.Color(0xd2a8ff), skyNight: new THREE.Color(0x84a0ff),
  };
  const tmpA = new THREE.Color(), tmpB = new THREE.Color(), sunDir = SUN_DIR.clone(), keyDir = new THREE.Vector3();

  const rain = makeRain(); rain.userData.noMirror = true; scene.add(rain);

  const composer = new EffectComposer(renderer), postQuad = new THREE.PlaneGeometry(1, 1);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.26, 0.12, 1.85);   // 門檻要高過最亮的盤面石材（月夜約 1.7）：只有電流、火焰、月亮這些真正的高光會發光，棋盤不起霧
  {   // 泛光會把一個壞掉的像素（NaN、無限大）擴散成整片全黑：取高光的時候先濾掉
    const m = bloom.materialHighPassFilter, read = 'vec4 texel = texture2D( tDiffuse, vUv );';
    m.fragmentShader = m.fragmentShader.replace(read, `${read} texel = dot( texel.rgb, texel.rgb ) < 1e8 ? texel : vec4( 0.0 );`);
  }
  let bloomScale = 1;
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(2, Math.round(w * bloomScale)), Math.max(2, Math.round(h * bloomScale)));
  composer.addPass(bloom);
  const shafts = new ShaderPass(SHAFTS); composer.addPass(shafts);
  const grade = new ShaderPass(GRADE); composer.addPass(grade);
  grade.material.toneMapped = false;   // 色調映射自己做，不要 three.js 再加一次
  grade.uniforms.tBloom.value = bloom.renderTargetsHorizontal[0].texture;

  let quality = { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), bloom: true, bloomScale: 1, shadows: true, particles: 1, godRays: true };
  const shaftDir = new THREE.Vector3(), shaftP = new THREE.Vector3();
  // 棋盤（含棋子的高度）四個角投影到畫面上，相鄰兩角連成一條邊。用齊次座標算，角落跑到鏡頭後面也不會出錯
  const SLAB = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.Vector4(x * 4.9, 1.1, z * 4.9, 1)), SLAB_MID = new THREE.Vector4(0, 1.1, 0, 1);
  const rimP = SLAB.map(() => new THREE.Vector4()), rimMid = new THREE.Vector4(), rimM = new THREE.Matrix4();
  function boardRim(rim) {
    rimM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    rimMid.copy(SLAB_MID).applyMatrix4(rimM);
    for (let i = 0; i < 4; i++) rimP[i].copy(SLAB[i]).applyMatrix4(rimM);
    for (let i = 0; i < 4; i++) {
      const p = rimP[i], q = rimP[(i + 1) % 4], e = rim[i].set(p.y * q.w - p.w * q.y, p.w * q.x - p.x * q.w, p.x * q.y - p.y * q.x);
      const side = e.x * rimMid.x + e.y * rimMid.y + e.z * rimMid.w;
      e.multiplyScalar((side < 0 ? -1 : 1) / Math.max(1e-6, Math.hypot(e.x, e.y)));
    }
  }
  let baseFov = 40;
  const lens = { fov: 1, roll: 0 };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(quality.pixelRatio); renderer.setSize(w, h, false);
    composer.setPixelRatio(quality.pixelRatio); composer.setSize(w, h);
    camera.aspect = w / h;
    const a = w / h;
    grade.uniforms.uAspect.value = a; shafts.uniforms.uAspect.value = a;
    baseFov = a < 0.9 ? Math.min(85, Math.max(40, 2 * Math.atan(Math.tan(22 * Math.PI / 180) / a) * 180 / Math.PI)) : 40;
    camera.fov = baseFov * lens.fov; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // 天氣狀態
  const weather = { storm: 0, target: 0, stormSpeed: 0.6, night: 0, nightTarget: 0, moon: 0, moonTarget: 0, boltTimer: 4 + Math.random() * 4, bolt: 0,
    sunDir, moonDir: MOON_DIR, key: { sun: 1, moon: 0 } };
  const env = { night: 0, moon: 0, storm: 0, pending: false };
  /** 反光用的環境重畫一次約等於半幀到一幀：等畫面上沒有特效在播才做；和現在的天色差太多（例如月亮正在升起）就不等 */
  function maybeRebuildEnv() {
    if (env.pending) return;
    const off = Math.max(Math.abs(weather.night - env.night) / 0.05, Math.abs(weather.moon - env.moon) / 0.12, Math.abs(weather.storm - env.storm) / 0.2);
    if (off < 1 || (off < 3 && tweenCount() > 0)) return;   // env 剛失效時 off 是 NaN：馬上重畫
    env.pending = true;
    const run = () => {
      env.pending = false;
      Object.assign(env, { night: weather.night, moon: weather.moon, storm: weather.storm });
      const r = envGen.build({ night: weather.night, storm: weather.storm, moon: weather.moon, sunDir: weather.sunDir, keySun: weather.key.sun });
      scene.environment = r.texture; r.dispose();
    };
    (window.requestIdleCallback || ((f) => setTimeout(f, 50)))(run, { timeout: 600 });
  }
  // 顯示卡驅動重新啟動過（睡眠喚醒、驅動更新）：three.js 會自己重建，只有預先畫好的環境反光要重畫
  canvas.addEventListener('webglcontextrestored', () => { env.night = NaN; shadowDirty = true; pendingQ.length = gpuTimes.length = 0; });
  const frameFns = new Set();
  const shake = { amount: 0 };
  const camOffset = new THREE.Vector3();   // 運鏡手感的位移（推鏡、呼吸）：只在畫的時候加上去，不影響軌道控制
  let paused = false, timeScale = 1, last = performance.now(), frameTimes = [];
  const gl = renderer.getContext();
  const timerExt = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') || null;
  const pendingQ = [], gpuTimes = [];
  let gpuTick = 0, gpuEvery = 2, syncing = false;   // 對局中隔一幀量一次；試畫時每幀都量（沒有計時器的話由 measure() 自己畫）
  function timedRender() {
    if (!timerExt || pendingQ.length > 3 || gpuTick++ % gpuEvery) { composer.render(); return; }
    const q = gl.createQuery(); gl.beginQuery(timerExt.TIME_ELAPSED_EXT, q); composer.render(); gl.endQuery(timerExt.TIME_ELAPSED_EXT); pendingQ.push(q);
  }
  function collectGpu() {
    if (!pendingQ.length) return;
    if (gl.getParameter(timerExt.GPU_DISJOINT_EXT)) { pendingQ.splice(0).forEach((q) => gl.deleteQuery(q)); return; }
    while (pendingQ.length && gl.getQueryParameter(pendingQ[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pendingQ.shift(); gpuTimes.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
      if (gpuTimes.length > 60) gpuTimes.shift();
    }
  }

  // 陰影圖（2048²）每幀重畫約佔 3 ms；只有棋子／飛石在動、或日月方向在變時才需要
  const shadowSun = new THREE.Vector3(1e9, 0, 0);
  let shadowAge = 0, shadowDirty = true;

  let simTime = 0;
  function tick(dt0) {
    const dt = dt0 * timeScale;
    simTime += dt / 1000;
    updateTweens(dt);
    const t = simTime;
    // 天氣平滑過渡
    const k = (rate) => Math.min(1, dt / 1000 * rate);
    weather.storm += (weather.target - weather.storm) * k(weather.stormSpeed);
    weather.night += (weather.nightTarget - weather.night) * k(0.45);
    weather.moon += (weather.moonTarget - weather.moon) * k(0.9);
    const s = weather.storm, night = weather.night, moon = weather.moon;
    // 閃電：暴雨越強越頻繁
    if (s > 0.35) {
      weather.boltTimer -= dt / 1000;
      if (weather.boltTimer <= 0) { api.lightning(); weather.boltTimer = 9 - 5 * s + Math.random() * 5; }
    }
    weather.bolt *= Math.pow(0.0015, dt / 1000);
    const flick = weather.bolt > 0.05 ? weather.bolt * (0.6 + 0.4 * Math.sin(t * 90)) : 0;
    const u = sky.material.uniforms;
    // 太陽西沉：方向、顏色跟著仰角走
    const el = sunElevation(night);
    sunDir.set(SUN_DIR.x, 0, SUN_DIR.z).normalize().multiplyScalar(Math.cos(el)).setY(Math.sin(el));
    u.uTime.value = t; u.uStorm.value = s; u.uBolt.value = flick; u.uNight.value = night; u.uMoon.value = moon; u.uSun.value.copy(sunDir);
    // 主光源：日光 → 月光交接（同一盞燈，避免切換影子光源時重新編譯著色器）
    const key = weather.key = keyLightMix({ night, moon, storm: s });
    const iSun = 2.6 * key.sun, iMoon = 1.35 * key.moon, iKey = iSun + iMoon;
    tmpA.copy(LC.sunHi).lerp(LC.sunLow, Math.min(1, Math.max(0, (0.07 - el) / 0.11)));
    if (el < 0) tmpA.lerp(LC.afterglow, Math.min(1, -el / 0.1));   // 殘照：偏洋紅的暗紅
    tmpA.lerp(tmpB.setRGB(0.75, 0.72, 0.85), s * 0.6);
    keyDir.copy(sunDir).multiplyScalar(iSun + 1e-4).addScaledVector(MOON_DIR, iMoon).normalize();
    sun.position.copy(keyDir).multiplyScalar(40).add(KEY_LIFT);
    sun.intensity = iKey;
    if (iKey > 1e-4) sun.color.copy(tmpA).multiplyScalar(iSun / iKey).add(tmpB.copy(LC.moon).multiplyScalar(iMoon / iKey));
    const t1 = Math.min(1, night / 0.55), t2 = Math.max(0, Math.min(1, (night - 0.45) / 0.55));
    // 天光：太陽下山後天空仍亮，靠天光撐住岩壁的細節；深夜才真正暗下來
    hemi.color.copy(LC.hemiSkyDusk).lerp(LC.hemiSkyTw, t1).lerp(LC.hemiSkyNight, t2);
    hemi.groundColor.copy(LC.hemiGndDusk).lerp(LC.hemiGndNight, night);
    hemi.intensity = (0.8 - s * 0.12) * (1 + 0.25 * t1 - 0.4 * t2) + 0.22 * moon;   // 只負責棋盤與棋子；風景另外靠 lively.js 的 uAir 提亮
    skyKey.color.copy(LC.skyTw).lerp(LC.skyNight, t2);
    skyKey.position.copy(SKY_AFTER).lerp(SKY_MOON, t2);
    skyKey.intensity = (3.0 * t1 * (1 - key.sun) * (1 - 0.4 * t2) + 1.1 * t2 + 0.6 * moon) * (1 - 0.25 * s);
    fill.color.copy(LC.fillDusk).lerp(LC.fillNight, night);
    fill.intensity = 0.72 - 0.1 * night;
    rimL.intensity = rimR.intensity = 9 + 6 * night;
    scene.environmentIntensity = 0.8 - 0.1 * t2 + 0.1 * moon;
    boltLight.intensity = flick * (3.2 + 1.5 * night);
    tmpA.copy(fogDusk).lerp(FOG.tw, t1).lerp(tmpB.copy(FOG.night).lerp(FOG.moonlit, moon), t2);
    scene.fog.color.copy(tmpA).lerp(tmpB.copy(fogStorm).lerp(FOG.stormNight, t2), s);
    scene.fog.density = 0.0056 + s * 0.0035 + night * 0.0008;   // 峽谷在腳下 30 m，霧要薄一點才看得到谷底
    grade.uniforms.uVignette.value = 0.24 + 0.04 * night;
    rain.material.uniforms.uTint.value.setRGB(0.66, 0.72, 1.0).multiplyScalar(1 - 0.15 * t2);
    maybeRebuildEnv();
    // 光束：主光是太陽還是月亮就跟著誰；光源在畫面外越遠越淡，暴雨時被雲遮住；萬花筒血紅時關掉
    {
      const su = shafts.uniforms, useMoon = key.moon > key.sun;
      shaftDir.copy(useMoon ? MOON_DIR : sunDir);
      shaftP.copy(camera.position).addScaledVector(shaftDir, 400).project(camera);
      const inFront = shaftP.z < 1;
      su.uLight.value.set(shaftP.x * 0.5 + 0.5, shaftP.y * 0.5 + 0.5);
      const off = Math.max(0, Math.abs(shaftP.x) - 1, Math.abs(shaftP.y) - 1);
      const k = (useMoon ? 0.7 * key.moon : key.sun) * (1 - 0.85 * s) * Math.max(0, 1 - off * 1.5) * (1 - grade.uniforms.uRed.value);
      su.uK.value = quality.godRays && inFront ? k : 0;
      shafts.enabled = su.uK.value > 0.002;
      if (shafts.enabled) boardRim(su.uRim.value);
      // 光束要從疊好泛光的畫面取樣，那幾個鏡頭才先疊；平常留到最後一關一起疊，省一次全螢幕
      bloom.blendMaterial.visible = shafts.enabled; grade.uniforms.uBloom.value = bloom.enabled && !shafts.enabled ? 1 : 0;
      su.uColor.value.copy(sun.color);
    }
    rain.material.uniforms.uTime.value = t;
    rain.material.uniforms.uAmount.value = Math.max(0, (s - 0.25) / 0.75) * quality.particles;
    rain.visible = rain.material.uniforms.uAmount.value > 0;   // 沒下雨就不畫（九千條看不見的線也要花時間）
    rain.material.uniforms.uCam.value.copy(camera.position);
    for (const fn of frameFns) fn(dt / 1000, t, s, weather);
    if (controls.enabled) controls.update(dt / 1000);   // 傳入秒數：自動環視的轉速不受幀率影響
    grade.uniforms.uTime.value = t;
    const fov = baseFov * lens.fov;
    if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (lens.roll) camera.rotateZ(lens.roll);
    let ox = 0, oy = 0;
    if (shake.amount > 0.001) {
      ox = (Math.random() - 0.5) * shake.amount; oy = (Math.random() - 0.5) * shake.amount;
      camera.position.x += ox; camera.position.y += oy;
      shake.amount *= Math.pow(0.9, dt0 / 16.7);
    }
    camera.position.add(camOffset);
    if (timerExt) collectGpu();
    if (!paused && renderer.shadowMap.enabled && (shadowDirty || tweenCount() > 0 || shadowSun.distanceToSquared(sun.position) > 1e-4 || ++shadowAge >= 6)) {
      renderer.shadowMap.needsUpdate = true; shadowAge = 0; shadowDirty = false; shadowSun.copy(sun.position);   // 靜止時每 6 幀補畫一次
    }
    for (const l of fxLights) { const f = l.userData.follow; if (f) { f.updateWorldMatrix(true, false); f.getWorldPosition(l.position); } }
    if (!paused && !syncing) timedRender();
    camera.position.sub(camOffset);
    camera.position.x -= ox; camera.position.y -= oy;
    if (lens.roll) camera.rotateZ(-lens.roll);
  }
  function frame(now) {
    const raw = now - last, dt = Math.min(50, raw); last = now;   // 偶爾停頓一下時，動畫最多往前走 50ms，不會整段跳過去
    frameTimes.push(raw); if (frameTimes.length > 120) frameTimes.shift();
    tick(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = {
    renderer, scene, camera, controls, sky, bloom, grade, lens, rain, shafts, camOffset,
    lights: { sun, hemi, rimL, rimR, boltLight, skyKey },
    home: { pos: HOME, target: HOME_TARGET },
    onFrame(fn) { frameFns.add(fn); return () => frameFns.delete(fn); },
    /** 加入石台上的東西（棋盤、棋子、盤面特效）：從河面往上看會被石台擋住，畫倒影時整批略過 */
    addTop(obj) { obj.userData.noMirror = true; scene.add(obj); return obj; },
    /** 0 黃昏 → 1 暴雨 */
    setStorm(k, instant = false) { weather.target = Math.max(0, Math.min(1, k)); if (instant) weather.storm = weather.target; },
    get storm() { return weather.storm; },
    /** 入夜程度 0 黃昏 → 1 深夜（每手推進，平滑過渡） */
    setNight(k, instant = false) { weather.nightTarget = Math.max(0, Math.min(1, k)); if (instant) weather.night = weather.nightTarget; },
    /** 月亮 0 隱於雲後 → 1 完全現身 */
    setMoon(k, instant = false) { weather.moonTarget = Math.max(0, Math.min(1, k)); if (instant) weather.moon = weather.moonTarget; },
    /** 暴雨轉換速度（每秒的追趕比例；月出時加快讓雲散得乾脆） */
    setStormSpeed(v = 0.6) { weather.stormSpeed = v; },
    get weather() { return weather; },
    moonDir: MOON_DIR,
    lightning(power = 1) {
      weather.bolt = Math.max(weather.bolt, power);
      const a = Math.random() * Math.PI * 1.2 - Math.PI * 0.6;
      sky.material.uniforms.uBoltDir.value.set(Math.sin(a), 0.35 + Math.random() * 0.3, -Math.cos(a)).normalize();
      for (const fn of api._boltListeners) fn(power);
    },
    _boltListeners: new Set(),
    onLightning(fn) { api._boltListeners.add(fn); return () => api._boltListeners.delete(fn); },
    shake(amount) { shake.amount = Math.max(shake.amount, amount); },
    flashSky(color, ms = 600) {
      const u = sky.material.uniforms.uFlash.value, c = new THREE.Color(color);
      return tween(ms, (k) => u.set(c.r, c.g, c.b).multiplyScalar(Math.sin(k * Math.PI) * 0.8));
    },
    setSkyDark(k) { sky.material.uniforms.uDark.value = k; },
    setPaused(v) { paused = v; if (!v) shadowDirty = true; },
    get paused() { return paused; },
    /** 有投影的東西在動（不是靠補間動畫驅動的，例如飛石）時每幀呼叫 */
    markShadows() { shadowDirty = true; },
    setTimeScale(k) { timeScale = k; },
    renderOnce() { if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true; composer.render(); },   // 暖機：陰影那一趟的著色器也一起編譯
    /** 非同步預編 obj 底下所有材質（只編「畫到後製中間畫布」這一種，場景裡的東西從來不會直接畫到螢幕）。
     *  不用 three.js 內建的 compileAsync：等待期間如果有材質被 dispose，它的輪詢會丟錯。 */
    compileAsync(obj = scene) {
      const prev = renderer.getRenderTarget(), mats = new Set(), add = (list) => { for (const m of list || []) mats.add(m); };
      try {
        renderer.setRenderTarget(composer.readBuffer);
        add(renderer.compile(obj, camera, scene));
        if (obj === scene) {   // 整個場景：後製的著色器也一起，最後一關是直接畫到螢幕
          for (const m of [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial, shafts.material]) add(renderer.compile(new THREE.Mesh(postQuad, m), camera));
          renderer.setRenderTarget(null); add(renderer.compile(new THREE.Mesh(postQuad, grade.material), camera));
        }
      } finally { renderer.setRenderTarget(prev); }
      return new Promise((resolve) => {
        const check = () => {
          for (const m of mats) { const p = renderer.properties.get(m)?.currentProgram; if (!p || !p.isReady || p.isReady()) mats.delete(m); }
          if (mats.size) setTimeout(check, 16); else resolve();
        };
        check();
      });
    },
    /** 借一顆特效用的點光源（跟著 follow 移動），用完 release()。都在用的話回傳不發光的替身。 */
    borrowLight(follow, { color = 0xffffff, distance = 10, decay = 2 } = {}) {
      const l = fxLights.find((x) => !x.userData.follow);
      if (!l) return { intensity: 0, color: new THREE.Color(), release() {} };
      l.userData.follow = follow; l.color.set(color); l.distance = distance; l.decay = decay; l.intensity = 0;
      return Object.assign(l, { release() { l.intensity = 0; l.userData.follow = null; } });
    },
    debugStep(n = 1, ms = 16.7) { for (let i = 0; i < n; i++) tick(ms); },
    freeCamera(on) {
      Object.assign(controls, on ? { minDistance: 0, maxDistance: Infinity, minPolarAngle: 0, maxPolarAngle: Math.PI, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity } : LIMITS);
      controls.enableDamping = !on;
    },
    /** 回正：沿著棋盤外圍走較短的那一邊轉回正面（不會從棋盤正上方或穿過棋盤直線飛回去） */
    resetView(ms = 700) {
      return orbitTween({ target: HOME_TARGET, pos: HOME }, ms);
    },
    /** 繞棋盤水平轉 dTheta 弧度（鍵盤 ← → 每次 45°） */
    orbitBy(dTheta, ms = 600) {
      const off = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(off);
      sph.theta += dTheta;
      return orbitTween({ target: controls.target.clone(), pos: new THREE.Vector3().setFromSpherical(sph).add(controls.target), dTheta }, ms);
    },
    /** 鏡頭目前在棋盤的哪個方位（弧度，0＝正面，正值＝往右繞） */
    azimuth() { return Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z); },
    /** 運鏡到 view（{pos, target} Vector3），回傳把鏡頭送回原位的函式 */
    async cinematic(view, ms = 600) {
      const fromP = camera.position.clone(), fromT = controls.target.clone();
      controls.enabled = false;
      await tween(ms, (k) => { camera.position.lerpVectors(fromP, view.pos, k); controls.target.lerpVectors(fromT, view.target, k); camera.lookAt(controls.target); }, { ease: ease.inOutCubic });
      return async (back = 600) => {
        const p = camera.position.clone(), tt = controls.target.clone();
        await tween(back, (k) => { camera.position.lerpVectors(p, fromP, k); controls.target.lerpVectors(tt, fromT, k); camera.lookAt(controls.target); }, { ease: ease.inOutCubic });
        controls.enabled = true;
      };
    },
    setQuality(q) {
      quality = { ...quality, ...q };
      renderer.shadowMap.enabled = quality.shadows; sun.castShadow = quality.shadows; shadowDirty = true;
      bloom.enabled = quality.bloom; bloomScale = quality.bloomScale ?? 1;
      resize();
    },
    getQuality() { return { ...quality }; },
    frameStats({ ignoreAbove = Infinity } = {}) {
      const s = frameTimes.filter((x) => x <= ignoreAbove).sort((a, b) => a - b);
      return { median: s[s.length >> 1] || 0, p90: s[Math.floor(s.length * 0.9)] || 0, n: s.length };
    },
    gpuStats() {
      if (!timerExt) return null;
      const s = [...gpuTimes].sort((a, b) => a - b);
      return { median: s[s.length >> 1] || 0, p90: s[Math.floor(s.length * 0.9)] || 0, n: s.length };
    },
    resetFrameStats() { frameTimes.length = 0; gpuTimes.length = 0; },
    /** 試畫：現在這個畫面顯示卡要花幾毫秒（封面蓋住 3D 時用）。回傳 { ms, kind }。
     *  gpu：用計時器，只算顯示卡；sync：沒有計時器的瀏覽器（Firefox、Safari）畫完就等它好。送指令的時候顯示卡已經開始畫了，
     *  真正的時間介於「送完才等的時間」和「整段時間」之間，取中間。 */
    async measure({ n = 10, maxMs = 900, stop = () => false } = {}) {
      const kind = timerExt ? 'gpu' : 'sync', t0 = performance.now(), px = new Uint8Array(4), WARM = 3, sync = [];   // 前幾次包含換尺寸、第一次用到的著色器，不算
      gpuTimes.length = 0; gpuEvery = 1; syncing = !timerExt;
      const list = timerExt ? gpuTimes : sync;
      while (list.length < n + WARM && performance.now() - t0 < maxMs) {
        await new Promise(requestAnimationFrame);
        if (stop()) break;
        if (timerExt) continue;
        const t = performance.now(); composer.render(); const sent = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sync.push(performance.now() - (t + sent) / 2);
      }
      gpuEvery = 2; syncing = false;
      const s = (list.length > WARM ? list.slice(WARM) : [...list]).sort((a, b) => a - b);
      return { ms: s.length ? s[s.length >> 1] : maxMs, kind };
    },
  };
  return api;
}
