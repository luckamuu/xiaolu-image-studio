"""Generate distinctive mock image fixtures for local integration tests."""
from pathlib import Path
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "test" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)
W, H = 960, 640


def gradient(top, bottom, w=W, h=H):
    t = np.linspace(0, 1, h)[:, None]
    arr = (np.array(top)[None, :] * (1 - t) + np.array(bottom)[None, :] * t).astype(np.uint8)
    arr = np.repeat(arr[:, None, :], w, axis=1)
    return Image.fromarray(arr, "RGB").convert("RGBA")


def hills(img, layers, seed):
    rnd = random.Random(seed)
    d = ImageDraw.Draw(img)
    for base, color, amp in layers:
        pts = [(0, H)]
        phase = rnd.random() * 6
        for x in range(0, W + 20, 20):
            y = base - math.sin(x / 170 + phase) * amp - math.sin(x / 72 + phase * 2) * amp * .34
            pts.append((x, int(y)))
        pts += [(W, H)]
        d.polygon(pts, fill=color)
    return img


def glow(img, cx, cy, r, color, blur=45, opacity=180):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*color, opacity))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return Image.alpha_composite(img, layer)


def save(img, name):
    img.convert("RGB").save(OUT / name, "PNG")


# 1 / warm dusk coast
img = gradient((36, 34, 74), (249, 164, 121))
img = glow(img, 690, 230, 165, (255, 224, 168), 45, 200)
d = ImageDraw.Draw(img)
d.ellipse((595, 135, 785, 325), fill=(255, 234, 187, 255))
img = hills(img, [(470, (114, 71, 108, 255), 45), (540, (52, 48, 89, 255), 38)], 3)
img = glow(img, 690, 515, 115, (255, 194, 143), 30, 95)
d = ImageDraw.Draw(img)
for i in range(11):
    y = 525 + i * 10
    w = 125 - i * 7
    d.rounded_rectangle((690 - w, y, 690 + w, y + 3), radius=2, fill=(255, 209, 168, max(35, 125 - i * 9)))
# tiny lighthouse silhouette
d.polygon([(320, 464), (365, 464), (360, 330), (325, 330)], fill=(30, 29, 59, 255))
d.polygon([(313, 330), (342, 282), (372, 330)], fill=(24, 24, 52, 255))
d.rectangle((331, 309, 353, 333), fill=(255, 223, 145, 255))
save(img, "dusk.png")

# 2 / blue night
img = gradient((6, 16, 42), (34, 92, 133))
img = glow(img, 735, 180, 135, (191, 231, 255), 50, 160)
d = ImageDraw.Draw(img)
d.ellipse((657, 102, 813, 258), fill=(231, 247, 255, 255))
for _ in range(70):
    x, y = random.Random(_ + 40).randint(10, W - 10), random.Random(_ + 500).randint(10, 350)
    r = random.Random(_ + 70).choice([1, 1, 1, 2, 2])
    d.ellipse((x - r, y - r, x + r, y + r), fill=(230, 244, 255, 195))
img = hills(img, [(468, (20, 51, 83, 255), 48), (545, (7, 27, 54, 255), 35)], 9)
img = glow(img, 735, 520, 110, (122, 203, 255), 30, 80)
d = ImageDraw.Draw(img)
for i in range(10):
    y = 527 + i * 10
    w = 112 - i * 7
    d.rounded_rectangle((735 - w, y, 735 + w, y + 3), radius=2, fill=(176, 225, 255, max(25, 108 - i * 8)))
d.polygon([(318, 466), (366, 466), (360, 330), (324, 330)], fill=(9, 25, 48, 245))
d.polygon([(310, 330), (342, 279), (374, 330)], fill=(5, 17, 36, 255))
d.rectangle((331, 307, 355, 333), fill=(255, 224, 143, 255))
save(img, "night.png")

# 3 / aurora
img = gradient((4, 18, 39), (22, 78, 89))
for cx, cy, rx, ry, col, op in [(280, 180, 380, 38, (73, 255, 184), 155), (610, 210, 360, 32, (72, 136, 255), 100), (850, 130, 240, 30, (148, 102, 255), 110)]:
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(*col, op))
    layer = layer.filter(ImageFilter.GaussianBlur(27))
    img = Image.alpha_composite(img, layer)
img = glow(img, 800, 236, 82, (225, 241, 255), 36, 140)
d = ImageDraw.Draw(img)
d.ellipse((750, 188, 854, 292), fill=(236, 248, 255, 255))
for _ in range(55):
    rr = random.Random(900 + _)
    x, y = rr.randint(12, W - 12), rr.randint(10, 390)
    d.ellipse((x, y, x + 2, y + 2), fill=(236, 247, 255, rr.randint(105, 230)))
img = hills(img, [(486, (22, 68, 80, 255), 40), (550, (6, 31, 47, 255), 32)], 17)
img = glow(img, 800, 520, 105, (141, 232, 210), 30, 85)
d = ImageDraw.Draw(img)
for i in range(10):
    y = 527 + i * 10
    w = 100 - i * 6
    d.rounded_rectangle((800 - w, y, 800 + w, y + 3), radius=2, fill=(157, 237, 222, max(24, 95 - i * 8)))
d.polygon([(318, 466), (366, 466), (360, 330), (324, 330)], fill=(8, 32, 47, 255))
d.polygon([(310, 330), (342, 279), (374, 330)], fill=(4, 21, 38, 255))
d.rectangle((331, 307, 355, 333), fill=(255, 225, 143, 255))
save(img, "aurora.png")

# 4 / upload reference — soft coastal morning
img = gradient((105, 138, 159), (245, 209, 178))
img = glow(img, 705, 245, 150, (255, 237, 203), 45, 180)
d = ImageDraw.Draw(img)
d.ellipse((640, 180, 770, 310), fill=(255, 243, 221, 255))
img = hills(img, [(485, (112, 135, 135, 255), 44), (552, (50, 77, 88, 255), 30)], 21)
save(img, "upload.png")
print("fixtures written to", OUT)
