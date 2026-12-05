# 封面美術交付（assets/cover/layers/*.png，3840×2160 對齊分層）→ 網頁用版本（assets/cover/web/）。
# 每層裁到不透明範圍、縮到 2560 寬的比例、轉成 WebP，並記下它在 3840×2160 畫布上的位置。
# 原檔保留不動（不部署），網頁只載入 web/ 裡的檔案。
# 用法：python tools/cover_build.py
import json, os, sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'cover')
SRC, OUT = os.path.join(ROOT, 'layers'), os.path.join(ROOT, 'web')
SCALE = 2560 / 3840
SKIP = {'L70_particles_mask.png', 'L60_glow_sasuke_aura.png', 'L61_glow_naruto_aura.png'}  # 未使用（a/b/c 分層已涵蓋）

os.makedirs(OUT, exist_ok=True)
src_manifest = json.load(open(os.path.join(SRC, 'manifest.json'), encoding='utf-8'))
files = sorted(f for f in os.listdir(SRC) if f.endswith('.png') and f not in SKIP)
rects, total = {}, 0
for f in files:
    im = Image.open(os.path.join(SRC, f)).convert('RGBA')
    bbox = im.getchannel('A').getbbox()
    if not bbox:
        continue
    pad = 4
    x0, y0 = max(0, bbox[0] - pad), max(0, bbox[1] - pad)
    x1, y1 = min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad)
    crop = im.crop((x0, y0, x1, y1))
    w, h = max(1, round(crop.width * SCALE)), max(1, round(crop.height * SCALE))
    crop = crop.resize((w, h), Image.LANCZOS)
    name = f[:-4] + '.webp'
    opaque = crop.getchannel('A').getextrema()[0] == 255
    q = 86 if f.startswith(('L01', 'L02', 'L05', 'L06', 'L50', 'L51')) else 92
    crop.save(os.path.join(OUT, name), 'WEBP', quality=q, alpha_quality=100, method=6, exact=not opaque)
    size = os.path.getsize(os.path.join(OUT, name)); total += size
    rects[f] = {'src': name, 'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0}

# 標題字標
logo = Image.open(os.path.join(ROOT, 'title_logo.png')).convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox())
logo.thumbnail((1600, 1600), Image.LANCZOS)
logo.save(os.path.join(OUT, 'title_logo.webp'), 'WEBP', quality=92, alpha_quality=100, method=6)
total += os.path.getsize(os.path.join(OUT, 'title_logo.webp'))

out = {'canvas': [3840, 2160], 'layers': [], 'parts': {}}
for L in src_manifest['layers']:
    r = rects.get(L['file'])
    if r:
        out['layers'].append({**L, **r})
used = {L['file'] for L in src_manifest['layers']}
for f, r in rects.items():
    if f not in used:
        out['parts'][f] = r
json.dump(out, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'{len(rects)} layers → assets/cover/web/ ({total / 1e6:.1f} MB)')
