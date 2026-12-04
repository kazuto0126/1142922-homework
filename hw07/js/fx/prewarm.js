// 標題畫面（靜止、玩家在看標題）時，把對局中「第一次出現才建立」的特效全部先準備好：
// 每一種連翻招式（岩崩、地震裂縫、泡沫、捲浪、水炮、岩刃、光球……）、佔角的火球與巨浪、兩種結局的巨浪／熔岩海／流星。
// 量到沒有暖機時第一次出現會卡：連翻招式 90～190ms、佔角演出 835ms、結局 0.6～1.3 秒。
import * as THREE from 'three';
import { RED, BLUE } from '../core/rules.js';
import { uploadTextures, renderEach, yieldMain } from '../stage/warmup.js';

export async function prewarmEffects({ stage, fx, moveFx }) {
  const r = stage.renderer, scene = stage.scene;
  const far = new THREE.Vector3(0, -80, 0), far2 = new THREE.Vector3(1, -80, 1), dir = new THREE.Vector3(1, 0, 0);
  // 1) 每一種特效都在海面下很深的地方放一次（很短，馬上消失）
  stage.setPaused(true); // 編譯期間先不畫，免得一般畫面搶著用還沒編好的著色器而卡住
  try {
    moveFx.flipMark(far, true); moveFx.flipMark(far, false);
    moveFx.rock(far, 30); moveFx.bubbles(far, far2, 30); moveFx.fissure(far, far2, 30); moveFx.wave(dir, 30);
    moveFx.groundGlow(far, 30); moveFx.geyser(far); moveFx.jet(far, far2, 30); moveFx.blades(far); moveFx.orb(far, 30);
    moveFx.decal(far, 'crack', { ms: 30 }); moveFx.decal(far, 'ripple', { ms: 30 });
    fx.impact(far, RED); fx.impact(far, BLUE); fx.flipBurst(far, RED); fx.flipBurst(far, BLUE);
    fx.pillar(far, RED, { ms: 30 }); fx.pillar(far, BLUE, { ms: 30 });
    fx.shock(far, 0xff5a14, { ms: 30, teeth: 20, jag: 0.07 }); fx.shock(far, 0x2ab0ff, { ms: 30 });
    await stage.compileAsync(); // 非同步編譯（用後製渲染目標的狀態編，才和真正畫的時候一致）
    // 有些招式是「飛行時間到了」才生出物件（岩塊、泡泡、水柱……），等它們都出現了再編一次
    await new Promise(r => setTimeout(r, 120));
    await stage.compileAsync();
  } finally { stage.setPaused(false); }
  await yieldMain();
  // 2) 貼圖一張一張上傳
  await uploadTextures(r, [scene]);
  // 3) 平常藏起來的大型演出物件（佔角火球／巨浪、結局的巨浪／熔岩海／流星）逐一畫一次
  await renderEach(stage, scene.userData.warm || []);
}
