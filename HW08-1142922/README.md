# HW08-1142922 終結谷之弈：宿命對決（Final Valley Go: Fateful Clash）

網頁版 3D 圍棋（9 路／13 路），玩家執黑（先手），電腦執白（後手）。純前端靜態網站，部署於 GitHub Pages `hw08/`。

## 資料夾

| 路徑 | 內容 |
| --- | --- |
| `docs/` | 規格書：美術與 Live2D、3D 建模與特效、音效與台詞、圍棋 AI 引擎計畫 |
| `js/go/` | 圍棋規則核心（棋盤、氣、提子、劫、禁著、數子），主執行緒與 Worker 共用 |
| `js/ai/` | AI 引擎（MCTS + RAVE + 戰術啟發、開局庫、神經網路掛載介面），`worker.js` 為入口 |
| `js/stage/` | Three.js 場景、光影、後製、運鏡 |
| `js/fx/` | 千鳥／螺旋丸棋子、落子、提子分級、羈絆幻影、規則視覺化、終局對波 |
| `js/cover/` | Live2D 封面（Cubism 模型或分層視差後備） |
| `js/ui/` | HUD、設定、結算 |
| `js/audio/` | 音訊管理、程序化合成後備 |
| `assets/models/` | GLB 模型（命名見 `docs/3D_MODELING_AND_VFX_SPEC.md`） |
| `assets/live2d/`、`assets/cover/` | Live2D 模型／分層 PNG（見 `docs/ART_AND_LIVE2D_SPEC.md`） |
| `assets/audio/{voice,sfx,bgm}/` | 音檔（命名見 `docs/AUDIO_AND_VOICE_SPEC.md`） |
| `tests/` | `node --test` 單元測試；`tools/` 對戰擂台、清單產生器 |

所有素材檔「缺檔即用程序化後備」：任何一個檔案不存在都不會報錯。
