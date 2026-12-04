// 分段暖機：把「上傳貼圖 → 編譯著色器 → 第一次繪製」拆成很多小段，每段之間讓出主執行緒。
// 以前是一口氣做完，量到單一長任務 0.7～4.6 秒，那段時間選陣營畫面、滑鼠移動全部卡住。
// 現在每段只有一張貼圖或一個物件（約 10～60ms），介面動畫和輸入都能插進來。
const uploadedBy = new WeakMap(); // renderer → 已經上傳過的貼圖（每個 WebGL 畫布各自一份）

// 什麼時候可以做暖機：預設隨時；main.js 會設成「標題畫面，或輪到玩家且畫面沒有演出」。
// 演出進行中（開場、環顧、翻面、召喚、結局）就先停下來等，免得暖機的小卡頓疊在動畫上。
let quiet = () => true;
export const setWarmGate = fn => { quiet = fn; };

/** 讓出主執行緒一下（有 requestIdleCallback 就等瀏覽器空檔，最多等 50ms）；不是安靜時段就一直等 */
export async function yieldMain() {
  do await new Promise(r => (globalThis.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 50 }) : setTimeout(r, 0)));
  while (!quiet() && await new Promise(r => setTimeout(() => r(true), 120)));
}

/** roots 底下所有材質用到的貼圖 */
export function texturesOf(roots) {
  const set = new Set();
  for (const root of roots) root.traverse(o => {
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v?.isTexture && !v.isRenderTargetTexture) set.add(v);
  });
  return set;
}

/** 一張一張上傳貼圖；abort() 回傳 true 就停 */
export async function uploadTextures(renderer, roots, abort = () => false) {
  if (!uploadedBy.has(renderer)) uploadedBy.set(renderer, new WeakSet());
  const uploaded = uploadedBy.get(renderer);
  for (const t of texturesOf(roots)) {
    if (uploaded.has(t)) continue;
    if (abort()) return false;
    renderer.initTexture(t); uploaded.add(t);
    await yieldMain();
  }
  return true;
}

/**
 * 逐一把每個物件單獨打開畫一幀（states 是要各畫一次的狀態，例如半透明／不透明），畫完馬上關回去。
 * 打開→畫→關回去都在同一個工作裡完成，所以正常的畫面不會看到它們。
 */
export async function renderEach(stage, objs, states = [null], abort = () => false) {
  for (const o of objs) {
    if (abort()) return false;
    const was = o.visible, culled = [];
    o.visible = true;
    o.traverse(c => { if (c.frustumCulled) { c.frustumCulled = false; culled.push(c); } }); // 不在鏡頭裡也要畫到
    for (const st of states) { st?.(o); stage.renderOnce(); }
    culled.forEach(c => { c.frustumCulled = true; });
    o.visible = was;
    await yieldMain();
  }
  return true;
}
