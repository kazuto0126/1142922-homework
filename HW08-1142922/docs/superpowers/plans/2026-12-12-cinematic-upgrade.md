# 電影感升級 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓平常下棋更有電影感：先升級質感光影，再加運鏡，最後加新特效。

**Architecture:** 沿用 three.js r170 無建置 ES module。天氣相關的純數值曲線放在 `js/core/staging.js`（可用 node 測試），畫面效果掛在各自模組的 `stage.onFrame`。新後製 pass 放在 `js/stage/scene.js` 的 composer。

**Tech Stack:** three.js r170（vendored）、GLSL、node --test。

**Spec:** `docs/superpowers/specs/2026-12-12-cinematic-upgrade-design.md`

## Global Constraints
- 不加新的或奇怪的音效。
- 新材質／pass 要進 `js/fx/warmup.js`，第一次出現不能卡頓（長任務 ≤ 50ms）。
- 重的效果依 `tierSettings`：`smooth` 等級關閉光束。
- 運鏡不能搶玩家拖曳中的鏡頭，不能影響 `board.pick` 判定。
- 每塊完成：`npm test` 全過＋本機截圖給使用者，使用者說好才推。

## Review Focus
- 從暴雨回到「再戰一局」：盤面濕度要回到乾燥（startGame 會 `setStorm(0, true)`）。→ Task 1 用 `wetness(storm)` 純函式，測試 storm=0 → 0。
- 紅色禁著點（danger）與濕潤同時發生：顏色要能疊加，不互相覆蓋。→ Task 1 在同一個 onFrame 先算濕再疊紅。
- 低階電腦（smooth）不能因光束掉幀。→ Task 2 測 `tierSettings('smooth').godRays === false`。
- 封面期間 3D 暫停：新 pass 不能在暫停時報錯。→ Task 2 手動檢查 console。
- 萬花筒血紅濾鏡（uRed）期間光束不能把畫面洗白。→ Task 2 光束強度乘 `(1 - uRed)`。

---

### Task 1: 濕潤棋盤
**Files:** Modify `js/core/staging.js`, `js/stage/board.js`; Test `tests/staging.test.js`
**Interfaces:** Produces `wetness(storm: number) => number` (0..1)；`staging.js` 新增 export。
- [ ] 測試：`wetness(0) === 0`、`wetness(0.25) === 0`、`wetness(1) === 1`、單調遞增。
- [ ] 實作：`smoothstep(0.25, 0.9, storm)`。
- [ ] board onFrame：濕度平滑追 `wetness(storm)`（約 6 秒追上）；slab/grid 顏色 ×(1−0.35w)、roughness 往 0.18 降、clearcoat→1、clearcoatRoughness→0.05；之後再疊 danger 紅。
- [ ] npm test、截圖（storm 0 vs 1）、commit。

### Task 2: 石像質感＋邊緣光＋光束
**Files:** Modify `js/stage/valley.js`, `js/stage/scene.js`, `js/core/autoQuality.js`, `js/fx/warmup.js`; Test `tests/autoQuality.test.js`
**Interfaces:** `tierSettings(tier).godRays: boolean`；`stage.setQuality({ godRays })`。
- [ ] 石像材質 onBeforeCompile：世界座標朝上面加苔蘚／積水的暗化、陣營色 fresnel 邊緣光（左紫 0x8f7cff、右橙 0xff8a1f）、隨濕度變亮澤。
- [ ] 光束 pass：取太陽（夜裡改月亮）螢幕座標，對亮部做 24 次取樣的放射模糊後疊加；強度隨太陽是否在畫面內、暴雨程度衰減，乘 `(1 - uRed)`。
- [ ] tierSettings 加 `godRays`（full/reduced: true，smooth: false）＋測試。
- [ ] 量長任務、截圖、commit。

### Task 3: 棋子立體感
**Files:** Modify `js/stage/stones.js`
- [ ] 黑子：沿視線往球內取 3 層雷光雜訊（視差），越深越暗越紫，做出「電在裡面」的深度。
- [ ] 白子：沿視線往球內取 4 層旋渦，疊出半透明的氣流感，中心更亮。
- [ ] GPU 時間不可比改前多 1.5ms（stage.gpuStats）；截圖、commit。

### Task 4–7: 運鏡（落子輕推、打吃壓低、翻盤慢動作環繞、閒置呼吸）
質感光影交付並經使用者確認後，另行細化成計畫段落（介面：`stage.lens`、`stage.camLock`、`createCameraRig`）。

### Task 8–10: 新特效（連線能量線、雨滴濺水、終盤雙色火焰邊界）
同上，運鏡確認後細化。
