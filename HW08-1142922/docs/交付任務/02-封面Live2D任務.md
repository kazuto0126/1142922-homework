# HW08 封面與 Live2D 任務書（可直接交給其他 AI／插畫師）

> 完整規格：`docs/ART_AND_LIVE2D_SPEC.md`（圖層表、色碼、參數表都在那裡；本任務書說明交件方式與程式行為）
> 目前封面是程式產生的抽象光流；交付分層圖後，程式自動改用你的圖。

---

## 0. 交件規則

1. 檔案只放進 `HW08-1142922/assets/cover/`、`assets/cover/layers/`、`assets/live2d/cover/`。
2. 不要修改程式檔、不要 git commit。
3. 參考圖是第三方公仔商品照：只參考構圖與動勢，**必須重新繪製**，不可描圖或裁切；**不可放官方標誌**。
4. 每次交件在 `assets/cover/交付紀錄.md` 記一行：日期｜檔案｜備註。

---

## 1. 方案 A（目前程式已支援，建議先交）：分層 PNG

- 每層一張 PNG，**3840 × 2160、透明背景、不裁邊**（全部圖層同尺寸、對齊同一張畫布）。
- 圖層與命名見規格書 §2（`L01_bg_sky.png` … `L70_particles_mask.png`）。
- 交付 `assets/cover/layers/manifest.json`，程式依這份清單由下往上疊圖：

```json
{
  "layers": [
    { "file": "L01_bg_sky.png", "parallax": 0.02 },
    { "file": "L12_sasuke_body.png", "parallax": 0.3, "breath": 0.004, "phase": 0 },
    { "file": "L31_naruto_body.png", "parallax": 0.3, "breath": 0.004, "phase": 3.14 },
    { "file": "L60_glow_sasuke_aura_a.png", "parallax": 0.32, "blend": "add", "opacity": 0.9, "breath": 0.01, "phase": 0 }
  ]
}
```

| 欄位 | 意義 |
| --- | --- |
| `file` | 檔名（相對於 `layers/`） |
| `parallax` | 跟著游標移動的幅度，0（不動）～0.4（最前景） |
| `breath` | 呼吸縮放幅度（週期 3.6 秒），身體 0.003～0.005、光暈 0.01 |
| `phase` | 呼吸相位（弧度）；雙方光暈請相差 3.14，形成一呼一吸的對峙 |
| `blend` | `"add"` 為相加混合（光暈、粒子層用） |
| `opacity` | 0～1 |

順序就是疊放順序（陣列第一個在最底）。

## 2. 方案 B（之後升級）：Live2D Cubism 正式模型

交付 `assets/live2d/cover/cover.model3.json` 與其引用的 `.moc3`、貼圖、`.physics3.json`、`idle/charge/clash.motion3.json`，參數 ID 照規格書 §2.5。程式端接 Cubism SDK 的工作由主程式負責。

## 3. UI 美術（可選）

| 檔案 | 規格 |
| --- | --- |
| `assets/cover/title_logo.png` | 2400 × 600，透明背景，「終結谷之弈」字標＋英文副標 |
| `assets/cover/emblem_sasuke.svg`、`emblem_naruto.svg` | 原創抽象徽記（雷紋／漩渦），單色向量，勿用官方家紋原圖 |

## 4. 驗收

- [ ] 所有圖層同尺寸、透明背景、對齊
- [ ] manifest.json 是合法 JSON、檔名都存在
- [ ] 無官方標誌、非描圖
- [ ] 1920×1080 開啟封面維持流暢，游標移動時有視差
