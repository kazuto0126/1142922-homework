# 美術與 Live2D 封面規格書（ART_AND_LIVE2D_SPEC）

專案：HW08-1142922《終結谷之弈：宿命對決》
對象：插畫師、Live2D 建模師、UI 美術
版本：v1.0（Phase 1）

---

## 0. 版權與素材原則（請先讀）

1. 使用者提供的參考圖是**第三方公仔商品照**（含官方 NARUTO 標誌）。它只用來參考**構圖、動勢與氣氛**，不得直接裁切、描圖或放進遊戲。封面必須由畫師**重新繪製**。
2. 官方標誌（NARUTO／疾風伝字樣）**不得**放進封面或 UI。遊戲標題使用本專案自己的字標「終結谷之弈」。
3. 角色立繪、Live2D 模型由美術團隊交付。程式端在檔案交付前，只會顯示**原創的抽象後備畫面**（兩道對峙的查克拉光柱與光粒），不會用程式去畫角色。
4. 作品為課堂作業、非商業用途，並在頁尾標示「角色版權屬原作者所有，本作為非營利同人習作」。

---

## 1. 封面構圖（依參考圖重繪）

### 1.1 參考圖解讀

| 要素 | 參考圖現況 | 封面重繪要求 |
| --- | --- | --- |
| 構圖 | 兩人在畫面中央凌空對撞，拳頭在正中央交會 | 保留「中央交會點」作為視覺焦點；改成 16:9 橫幅，左右各留出 HUD 與標題空間 |
| 姿勢 | 左：佐助左拳前伸、右臂後拉，身體前傾；右：鳴人右拳前伸、左腿後蹬，衣擺破損飛揚 | 姿勢動勢保留，臉與手需重新設計角度，避免與公仔 1:1 |
| 地面 | 兩股藍色水花從中央往兩側炸開，底部是長苔的碎岩 | 改成終結谷瀑布上方的岩台；水花保留，但左半帶紫色雷光、右半帶金橘查克拉 |
| 背景 | 暗藍雲層、遠山剪影 | 保留雷雲，但加入左右兩座巨大石像的輪廓（石像本體由場景美術另畫） |
| 光線 | 主光偏冷、從上方打下 | 改為**雙色側逆光**：左側紫青、右側金橘，交會點最亮（見 §3） |

### 1.2 畫面規格

* 母檔：**3840 × 2160 px（16:9）**，PSD，RGB 8-bit，sRGB。
* 安全區：四邊各內縮 6%。標題字標放在下方中央 25% 高度區，不可蓋到交會點。
* 交會點座標：畫面 **(50%, 44%)**。所有光暈、粒子都以這個點為中心擴散。
* 手機直式（9:16）另輸出 2160 × 3840 的「直式重排版」：兩人上下錯開，交會點在 (50%, 48%)。

---

## 2. Live2D 分層拆件清單

建模方式二選一（建議 A）：

* **A. Live2D Cubism 正式模型**：交付 `.moc3`、`.model3.json`、貼圖 `texture_00.png`（4096²）、`.motion3.json`、`.physics3.json`。程式以 Cubism SDK for Web 載入。
* **B. 分層 PNG（後備）**：若沒有 Cubism，交付下表所有圖層的獨立 PNG（含透明、未裁邊、與母檔同尺寸），程式以 WebGL 網格變形＋視差＋Shader 呼吸實作近似 Live2D 效果。

兩種方式**圖層命名一致**，前綴 `L##_`，數字越小越後面。

### 2.1 背景組（視差最慢）

| 圖層檔名 | 內容 | 視差係數 | 動態 |
| --- | --- | --- | --- |
| `L01_bg_sky.png` | 雷雲天空（左偏紫、右偏橘） | 0.02 | 雲層 UV 緩慢流動（Shader） |
| `L02_bg_mountains.png` | 遠山剪影 | 0.05 | 無 |
| `L03_bg_statue_left.png` | 左側巨像剪影（暗部為主） | 0.08 | 雷光閃爍時邊緣亮一下 |
| `L04_bg_statue_right.png` | 右側巨像剪影 | 0.08 | 同上 |
| `L05_bg_waterfall.png` | 瀑布＋水霧 | 0.12 | 縱向 UV 流動、霧氣透明度呼吸 |
| `L06_ground_rocks.png` | 腳下苔岩 | 0.30 | 無 |

### 2.2 角色組：左側（佐助）

| 圖層檔名 | 內容 | 綁定參數 |
| --- | --- | --- |
| `L10_sasuke_leg_back.png` | 後腿＋涼鞋 | BodyAngle |
| `L11_sasuke_robe_back.png` | 後擺下襬（藍紫） | 物理：RobeSway |
| `L12_sasuke_body.png` | 軀幹、上衣 | BodyAngle、Breath |
| `L13_sasuke_rope.png` | 紫色粗繩腰結＋垂下繩段（**每段繩尾獨立拆**：`L13a`～`L13d`） | 物理：RopeSwing（4 段） |
| `L14_sasuke_arm_back.png` | 後拉手臂＋護腕 | ArmBack |
| `L15_sasuke_arm_front.png` | 前伸拳頭（拳頭獨立：`L15b_fist`） | ArmFront、FistGlow |
| `L16_sasuke_head.png` | 臉、耳 | AngleX/Y/Z |
| `L17_sasuke_eye_L/R.png` | 眼白、虹膜（寫輪眼版本另交 `_sharingan`）、上下眼瞼 | EyeBallX/Y、EyeOpen、Sharingan |
| `L18_sasuke_hair_back.png` | 後髮（刺狀） | 物理：HairBack |
| `L19_sasuke_hair_front.png` | 瀏海（拆 3 束：`a/b/c`） | 物理：HairFront |
| `L20_sasuke_robe_front.png` | 前擺下襬 | 物理：RobeSway |

### 2.3 角色組：右側（鳴人）

| 圖層檔名 | 內容 | 綁定參數 |
| --- | --- | --- |
| `L30_naruto_leg_back.png` | 後蹬腿（綁腿＋忍者鞋） | BodyAngle |
| `L31_naruto_body.png` | 軀幹、外套 | BodyAngle、Breath |
| `L32_naruto_jacket_tatters.png` | 破損的外套下擺（拆 3 片：`a/b/c`） | 物理：Tatters |
| `L33_naruto_arm_back.png` | 後擺手臂 | ArmBack |
| `L34_naruto_arm_front.png` | 前伸拳頭（拳頭獨立：`L34b_fist`） | ArmFront、FistGlow |
| `L35_naruto_head.png` | 臉、鬍鬚紋 | AngleX/Y/Z |
| `L36_naruto_eye_L/R.png` | 眼白、藍色虹膜（仙人模式版本另交 `_sage`）、眼瞼 | EyeBallX/Y、EyeOpen、SageMode |
| `L37_naruto_hair.png` | 金色刺髮（拆前後兩層，前層 4 束） | 物理：HairFront/HairBack |
| `L38_naruto_headband_tails.png` | 護額後方兩條飄帶 | 物理：BandSwing（2 段） |
| `L39_naruto_leg_front.png` | 前腿 | BodyAngle |

### 2.4 特效與光暈組（全部用「相加」混合）

| 圖層檔名 | 內容 | 混合 | 動態 |
| --- | --- | --- | --- |
| `L50_fx_water_left.png` | 左半水花（帶紫電） | 一般 | 碎屑微動 |
| `L51_fx_water_right.png` | 右半水花（帶金光） | 一般 | 碎屑微動 |
| `L60_glow_sasuke_aura.png` | 佐助輪廓查克拉光暈（紫青，3 層：內緣 `a`、中層 `b`、外層 `c`） | 相加 | 三層不同速率呼吸、Shader 噪聲扭曲 |
| `L61_glow_naruto_aura.png` | 鳴人輪廓查克拉光暈（金橘，3 層） | 相加 | 同上，相位錯開 180° |
| `L62_glow_clash_core.png` | 拳頭交會點的白熱核心 | 相加 | 2.4 秒一次脈衝 |
| `L63_glow_rim_left.png`／`L64_glow_rim_right.png` | 角色邊緣光（Rim Light）遮罩 | 相加 | 跟著游標方向微移 |
| `L70_particles_mask.png` | 粒子可出生區域遮罩（白=可出生） | — | 程式讀取，不顯示 |

### 2.5 參數表（Cubism 參數 ID 與範圍）

| 參數 ID | 範圍 | 預設 | 驅動來源 |
| --- | --- | --- | --- |
| `ParamAngleX/Y/Z` | −30～30 | 0 | 游標位置（緩動 0.08） |
| `ParamEyeBallX/Y` | −1～1 | 0 | 游標位置（緩動 0.15） |
| `ParamEyeOpen` | 0～1 | 1 | 自動眨眼（3～6 秒隨機） |
| `ParamBreath` | 0～1 | — | 正弦，週期 3.6 秒 |
| `ParamBodyAngleX` | −10～10 | 0 | 呼吸＋游標 |
| `ParamFistGlow` | 0～1 | 0.4 | 交會脈衝 |
| `ParamSharingan` | 0／1 | 0 | 游標停在左半部 1.2 秒以上 → 1 |
| `ParamSageMode` | 0／1 | 0 | 游標停在右半部 1.2 秒以上 → 1 |
| 物理：Hair／Robe／Rope／Tatters／Band | — | — | 由 `.physics3.json` 輸入 AngleX、BodyAngleX、風力常數 |

### 2.6 動作（motion3）

| 檔名 | 長度 | 用途 |
| --- | --- | --- |
| `idle.motion3.json` | 6 秒循環 | 封面待機 |
| `charge.motion3.json` | 1.2 秒 | 滑鼠移到「開始對決」按鈕上：雙拳發光、衣擺被風吹開 |
| `clash.motion3.json` | 0.8 秒 | 按下開始：雙拳往前一推，畫面閃白，接開場運鏡 |

---

## 3. 色彩規範（Hex 色碼表）

### 3.1 佐助側（黑子／先手）

| 用途 | 色名 | Hex |
| --- | --- | --- |
| 主色 | 深靛藍 | `#1B1F4A` |
| 次色 | 夜空藍 | `#2B3A7A` |
| 千鳥核心 | 冷白 | `#E8F1FF` |
| 千鳥電弧 | 雷電青 | `#6FC8FF` |
| 千鳥外圈 | 雷電青紫 | `#8F7CFF` |
| 強調 | 寫輪眼緋紅 | `#D0101E` |
| 強調暗部 | 血紅 | `#7A0A12` |
| 腰繩 | 紫 | `#7B4BC8` |

### 3.2 鳴人側（白子／後手）

| 用途 | 色名 | Hex |
| --- | --- | --- |
| 主色 | 九尾金橘 | `#FF8A1F` |
| 次色 | 烈焰橘 | `#E8571A` |
| 螺旋丸核心 | 冰白 | `#EAFBFF` |
| 螺旋丸氣旋 | 螺旋丸蒼藍 | `#4FC3FF` |
| 螺旋丸外圈 | 深青 | `#1C7FD6` |
| 強調 | 陽光金白 | `#FFF3C4` |
| 髮色 | 金 | `#FFD43B` |

### 3.3 環境與 UI

| 用途 | Hex |
| --- | --- |
| 黃昏逆光（開局天色） | `#F2A65A` → `#A8516B` → `#3B2A55` |
| 雷雲暴雨（官子天色） | `#3A4257` → `#1E2633` → `#0C1018` |
| 瀑布水色 | `#9FD8E8` |
| 石材 | `#6E6A63`／暗部 `#3B3935` |
| 苔 | `#4E5F3A` |
| HUD 底 | `#0B0E16` 透明度 72% |
| HUD 文字 | `#E9ECF4` |
| HUD 細線 | `#E9ECF4` 透明度 18% |
| 警示（叫吃） | `#FF3B4A` |

UI 規則：**不使用 Emoji**；圖示一律單色線條 SVG（線寬 1.5px）；字體 標題 Noto Serif TC 900、內文 Noto Sans TC 400/500、數字 Rajdhani 600。

---

## 4. 光影氛圍參考

| 場景 | 主光 | 補光 | 邊緣光 | 氛圍關鍵字 |
| --- | --- | --- | --- | --- |
| 封面 | 交會點白熱點光 | 天空環境光（冷） | 左紫青／右金橘 | 對峙、逆光、水霧被照亮 |
| 開局（0～35% 手數） | 低角度夕陽（`#F2A65A`，從鏡頭正前方偏右） | 天空藍紫 | 金色 | 黃昏、長影子、光束穿過水霧 |
| 中盤（35～70%） | 夕陽轉暗、雲層遮蔽 | 冷灰 | 雷光間歇 | 風起、雲壓低 |
| 官子（70% 以後） | 無直射光，閃電為瞬間主光 | 深藍 | 雙方查克拉自發光 | 暴雨、閃電照亮石像臉部 |

「手數比例」以 `手數 ÷ 預估總手數` 計算：9 路預估 60 手、13 路預估 130 手。

---

## 5. UI 美術交付

| 檔名 | 尺寸 | 說明 |
| --- | --- | --- |
| `assets/cover/title_logo.png` | 2400 × 600 | 「終結谷之弈」字標＋英文副標，透明背景 |
| `assets/cover/btn_start.svg` | 向量 | 「開始對決」按鈕外框（可由程式填色） |
| `assets/cover/icon_*.svg` | 24 × 24 | 音量、靜音、設定、回正視角、虛手（Pass）、悔棋、認輸 |
| `assets/cover/emblem_sasuke.svg`／`emblem_naruto.svg` | 向量 | 雙方 HUD 徽記（**原創抽象圖形**：雷紋／漩渦，勿用官方家紋原圖） |

---

## 6. 交付清單與驗收

1. Cubism 版：`assets/live2d/cover/cover.model3.json`（及其引用的所有檔）。
2. 分層 PNG 版：`assets/cover/layers/L##_*.png`，以及 `assets/cover/layers/manifest.json`（列出每層檔名、視差係數、混合模式、錨點座標）。
3. 驗收：在 1920×1080 下 60 FPS；游標移動時頭與眼有反應；30 秒內髮絲、衣擺、繩子持續飄動且不穿模；兩側光暈呼吸相位相反。
