# 圍棋 AI 引擎（AI_ENGINE_PLAN）

目標：電腦（白、後手）在 9 路與 13 路都不輸給老師與老師的測試程式。
狀態：v2（Phase 2 已實作）。v1 規劃的「純演算法 MCTS + RAVE」改為**後備引擎**，預設改用 KataGo 神經網路 + PUCT 搜尋。

---

## 1. 規則

| 項目 | 實作 | 檔案 |
| --- | --- | --- |
| 計分 | 中國規則數子法（活子 + 圍住的空 + 貼目） | `js/go/board.js` `Game.score` |
| 貼目 | 7.5 | `Game(n, komi)` |
| 劫 | 位置型超級劫：不可讓全盤回到出現過的局面（Zobrist 53 位元雜湊）；畫面上區分「打劫」與「全局同形」 | `Game.whyIllegal` |
| 自殺 | 禁止 | `Board.isLegal` |
| 終局 | 連續兩次虛手；死子由網路的目數歸屬自動判定（整串平均歸屬偏向對方 > 0.3 即為死子） | `deadFromOwnership` |
| 路數 | 9 路、13 路（引擎支援任意 n ≤ 19） | — |

## 2. 架構

```
主執行緒（UI / 3D） AiClient  js/ai/client.js
   │ postMessage（think / ponder / stop / ownership）
   ▼
搜尋 Worker  js/ai/worker.js ── 擁有搜尋樹、特徵編碼、快取
   │ 分批送出已編碼的特徵
   ▼
推論 Worker ×k  js/ai/evalWorker.js（k = CPU 核心數 − 2，1～4 個；各跑一個單執行緒 WASM 的 onnxruntime）
```

* GitHub Pages 無法開 SharedArrayBuffer（需要 COOP/COEP 標頭），所以用多個 Worker 各跑一份網路，搜尋 Worker 用「虛擬敗場」一次選出 k 個葉節點平行推論。
* 巢狀 Worker 不可用時，在搜尋 Worker 內直接推論；網路或 WASM 載入失敗時，自動改用後備引擎（`js/ai/fallback.js`：戰術啟發先驗 + 隨機模擬）。介面完全相同。
* 玩家思考時持續預想（Ponder），下一手重用搜尋樹。

## 3. 神經網路

| 項目 | 內容 |
| --- | --- |
| 權重 | KataGo `g170e-b10c128-s1141046784-d204142634`（官方 GitHub release v1.3，model version 8，10 個殘差塊、128 通道） |
| 轉檔 | `tools/katago_to_onnx.py`：直接解析 KataGo 文字權重檔，組出 ONNX 計算圖（BN 摺疊進乘加、全域池化、策略／價值／目數／歸屬四個輸出），棋盤大小與批次為動態維度 |
| 執行 | onnxruntime-web 1.31.1（WASM SIMD），檔案在 `vendor/onnxruntime/`；模型 `assets/nn/kata_b10c128.onnx`（12 MB） |
| 輸入特徵 | `js/ai/features.js` 完整重現 KataGo V7 輸入：棋子、1／2／3 氣、劫禁著、前 5 手、徵子（目前與前兩手局面）、徵子可行著手、目前實地（含 Benson 活棋判定）、貼目與貼目奇偶波 |
| 驗證 | `tools/verify-features.mjs` 用官方 KataGo 執行檔的 `kata-raw-nn` 逐點比對：空盤與一般對局盤面的策略機率、勝率**與官方完全一致（誤差 < 1e-5）**；已知殘差：白棋開局就虛手時 KataGo 會把局面當讓子棋（自動多貼目），以及極少數徵子細節 |
| 速度 | 單一 WASM 執行緒：9 路約 20 ms／次、13 路約 34 ms／次；瀏覽器 4 個推論 Worker 實測約 100～140 次／秒 |

## 4. 搜尋（`js/ai/search.js`）

* PUCT（KataGo／AlphaZero 式）：`Q + c·P·√N/(1+n)`，c = 1.1，未訪問子節點用 FPU（父節點 Q − 0.2·√已訪問先驗和）。
* 效用 = 勝負值 + 0.12 × tanh(領先目數 / 6)：贏的局面會傾向贏更多，輸的局面會盡量追分。
* 終局節點：用父節點的網路歸屬判死子後實際數子，與畫面上的終局結算用同一套方法，AI 不會因為規則落差而誤虛手。
* 安全規則：最佳手是虛手時，若有其他著手勝率高 2% 以上，就改下那手。
* 隨機對稱：每次推論隨機套用 8 種對稱之一，並快取（盤面 + 行棋方 + 劫 + 最近兩手）。

## 5. 驗證結果（Phase 2）

| 測試 | 結果 |
| --- | --- |
| 規則與 AI 單元測試 `node --test` | 14 項通過 |
| 特徵比對（23 個隨機盤面，9 路與 13 路） | 20 個與官方 KataGo 完全一致，3 個為上述已知殘差 |
| 擂台 `node tools/arena.mjs`：本引擎（每手 60 次）對後備引擎 | 本引擎勝（9 路，黑勝 73.5 目） |
| 擂台：本引擎（每手 150 次）對官方 KataGo 純網路直覺（每手 1 次） | 見 `docs/AI_ARENA.md` |
| 瀏覽器 `ai-lab.html` 13 路 AI 對 AI 整局 | 128 手正常終局、自動判死子數子 |

## 6. 測試介面

`ai-lab.html`（開發伺服器：`node tools/serve.mjs 8788 .`）：

* 9／13 路切換、每手秒數、人對 AI（任一方）、AI 對 AI 觀戰、雙人擺棋讓 AI 分析
* 即時顯示：黑勝率、領先目數、本手搜尋次數、搜尋速度、前 6 名候選手（搜尋次數、勝率、網路先驗）、目數歸屬熱圖
* 非法著手會說明原因（打劫／全局同形／無氣）

## 7. 授權

* KataGo：lightvector/KataGo，程式為 MIT 授權；權重檔取自官方 GitHub release，使用條款以 KataGo 專案說明為準。
* onnxruntime-web：Microsoft（MIT 授權）。
