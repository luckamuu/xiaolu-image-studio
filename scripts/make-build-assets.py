"""Generate the 小鹿绘境 brand icon (a deer in front of the moon) and installer artwork."""
from __future__ import annotations

import math
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
ASSETS = ROOT / "src" / "renderer" / "assets"
BUILD.mkdir(exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)

FONT_CN_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_CN = r"C:\Windows\Fonts\msyh.ttc"
FONT_EN = r"C:\Windows\Fonts\segoeuib.ttf"


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def gradient_image(size, top_left, bottom_right):
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    t = np.clip((xx / max(w - 1, 1) + yy / max(h - 1, 1)) / 2.0, 0, 1)
    c0 = np.array(top_left, dtype=np.float32)
    c1 = np.array(bottom_right, dtype=np.float32)
    arr = c0[None, None, :] * (1 - t[..., None]) + c1[None, None, :] * t[..., None]
    return Image.fromarray(arr.astype(np.uint8), "RGB").convert("RGBA")


def astroid_points(cx, cy, radius, power=2.25, count=280, rotate=0.0):
    pts = []
    for i in range(count):
        t = 2 * math.pi * i / count
        ct, st = math.cos(t), math.sin(t)
        x = radius * math.copysign(abs(ct) ** power, ct)
        y = radius * math.copysign(abs(st) ** power, st)
        if rotate:
            cr, sr = math.cos(rotate), math.sin(rotate)
            x, y = x * cr - y * sr, x * sr + y * cr
        pts.append((cx + x, cy + y))
    return pts


def cubic_points(p0, p1, p2, p3, count=28):
    points = []
    for i in range(count + 1):
        t = i / count
        mt = 1 - t
        x = mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0]
        y = mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1]
        points.append((x, y))
    return points


def mirror(points):
    return [(1024 - x, y) for x, y in points]


def deer_icon_components():
    """Deer geometry in a 1024×1024 design space (front-facing silhouette on a full moon)."""
    main_left = cubic_points((451, 512), (431, 458), (412, 418), (386, 374))
    main_left += cubic_points((386, 374), (354, 324), (322, 288), (278, 250))[1:]
    branches_left = [
        (cubic_points((411, 424), (380, 432), (344, 434), (303, 424)), 33),
        (cubic_points((381, 364), (352, 354), (322, 342), (288, 318)), 33),
        (cubic_points((340, 306), (315, 286), (297, 260), (288, 230)), 31),
        (cubic_points((402, 400), (404, 360), (411, 323), (431, 280)), 33),
        (cubic_points((362, 332), (353, 294), (350, 267), (354, 238)), 29)
    ]
    antlers = [(main_left, 45)]
    for points, width in branches_left:
        antlers.append((points, width))
        antlers.append((mirror(points), width))
    antlers.append((mirror(main_left), 45))

    ear_left = (cubic_points((449, 509), (404, 476), (344, 466), (286, 500))
                + cubic_points((286, 500), (326, 540), (397, 550), (447, 538))[1:])
    inner_ear_left = (cubic_points((426, 516), (392, 499), (355, 495), (324, 505))
                      + cubic_points((324, 505), (350, 523), (393, 530), (423, 528))[1:])

    face = (cubic_points((512, 478), (455, 478), (412, 506), (403, 554))
            + cubic_points((403, 554), (397, 604), (424, 655), (457, 690))[1:]
            + cubic_points((457, 690), (477, 713), (496, 737), (512, 748))[1:]
            + cubic_points((512, 748), (528, 737), (547, 713), (567, 690))[1:]
            + cubic_points((567, 690), (600, 655), (627, 604), (621, 554))[1:]
            + cubic_points((621, 554), (612, 506), (569, 478), (512, 478))[1:])
    return antlers, ear_left, mirror(ear_left), inner_ear_left, mirror(inner_ear_left), face


def make_icon():
    logical = 1024
    S = 2  # supersampling for crisp small icon sizes
    size = logical * S
    corner = 240
    mask = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle((0, 0, size - 1, size - 1), radius=corner * S, fill=255)

    def sp(points):
        return [(x * S, y * S) for x, y in points]

    # Midnight-blue canvas with a softer periwinkle rim glow.
    base = gradient_image((size, size), (32, 44, 112), (80, 103, 244))
    aura = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ad = ImageDraw.Draw(aura)
    ad.ellipse((580 * S, -240 * S, 1300 * S, 480 * S), fill=(156, 183, 255, 60))
    ad.ellipse((-320 * S, 700 * S, 520 * S, 1500 * S), fill=(116, 221, 255, 48))
    aura = aura.filter(ImageFilter.GaussianBlur(115 * S))
    base = Image.alpha_composite(base, aura)

    DEER = (22, 32, 72, 255)
    CREAM = (255, 232, 190, 255)
    GOLD = (255, 211, 150, 255)

    # A quiet halo behind the moon.
    halo = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hd.ellipse((512 * S - 365 * S, 456 * S - 365 * S, 512 * S + 365 * S, 456 * S + 365 * S), fill=(255, 208, 142, 86))
    halo = halo.filter(ImageFilter.GaussianBlur(42 * S))
    base = Image.alpha_composite(base, halo)

    # Warm full-moon disc.
    disc_radius = 332
    disc_size = disc_radius * 2 * S
    disc = gradient_image((disc_size, disc_size), (255, 249, 237), (255, 209, 146))
    dm = Image.new("L", (disc_size, disc_size), 0)
    ImageDraw.Draw(dm).ellipse((0, 0, disc_size - 1, disc_size - 1), fill=255)
    disc.putalpha(dm)
    base.alpha_composite(disc, ((512 - disc_radius) * S, (456 - disc_radius) * S))
    draw = ImageDraw.Draw(base)
    draw.ellipse(((512 - disc_radius) * S, (456 - disc_radius) * S, (512 + disc_radius) * S, (456 + disc_radius) * S),
                 outline=(255, 255, 255, 76), width=4 * S)

    # Small stars and glints living outside the moon.
    stars = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stars)
    for cx, cy, radius, alpha in [(174, 198, 22, 230), (852, 172, 27, 235), (884, 728, 18, 205), (152, 742, 13, 190)]:
        sd.polygon(sp(astroid_points(cx, cy, radius, 2.75, count=80)), fill=(255, 239, 204, alpha))
    for cx, cy, radius, alpha in [(118, 380, 5, 165), (920, 350, 6, 170), (238, 104, 4, 150), (760, 86, 5, 165), (114, 600, 4, 140)]:
        sd.ellipse(((cx - radius) * S, (cy - radius) * S, (cx + radius) * S, (cy + radius) * S), fill=(255, 245, 222, alpha))
    base = Image.alpha_composite(base, stars)

    antlers, ear_left, ear_right, inner_ear_left, inner_ear_right, face = deer_icon_components()
    deer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    dd = ImageDraw.Draw(deer)

    def stroke(points, width):
        r = width * S / 2
        # Painter's-algorithm thick stroke (dense round dabs): avoids the light
        # hairline seams that ImageDraw's joint="curve" leaves at high resolution.
        pts = sp(points)
        dense = [pts[0]]
        step = max(2.0, r * 0.32)
        for a, b in zip(pts, pts[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            dist = math.hypot(dx, dy)
            pieces = max(1, int(math.ceil(dist / step)))
            for i in range(1, pieces + 1):
                dense.append((a[0] + dx * i / pieces, a[1] + dy * i / pieces))
        for px, py in dense:
            dd.ellipse((px - r, py - r, px + r, py + r), fill=DEER)

    for points, width in antlers:
        stroke(points, width)
    dd.polygon(sp(ear_left), fill=DEER)
    dd.polygon(sp(ear_right), fill=DEER)
    dd.polygon(sp(inner_ear_left), fill=(225, 145, 105, 255))
    dd.polygon(sp(inner_ear_right), fill=(225, 145, 105, 255))
    dd.polygon(sp(face), fill=DEER)

    # Gentle face detail: warm eyes and a little nose, readable at medium sizes.
    for eye_x in (467, 557):
        dd.ellipse(((eye_x - 11) * S, (598 - 15) * S, (eye_x + 11) * S, (598 + 15) * S), fill=CREAM)
        dd.ellipse(((eye_x - 4) * S, (598 - 6) * S, (eye_x + 4) * S, (598 + 7) * S), fill=DEER)
    dd.ellipse(((512 - 18) * S, (667 - 12) * S, (512 + 18) * S, (667 + 12) * S), fill=(240, 170, 123, 255))
    dd.arc(((512 - 14) * S, (664 - 11) * S, (512 + 14) * S, (664 + 13) * S), 22, 158, fill=DEER, width=3 * S)
    base = Image.alpha_composite(base, deer)

    # Rim light to finish the rounded tile.
    rim = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    rd.rounded_rectangle((20 * S, 20 * S, size - 21 * S, size - 21 * S), radius=(corner - 20) * S,
                         outline=(255, 255, 255, 62), width=7 * S)
    base = Image.alpha_composite(base, rim)

    base.putalpha(mask)
    final = base.resize((logical, logical), Image.Resampling.LANCZOS)
    final.save(BUILD / "icon-source.png")
    final.save(BUILD / "icon.png")
    final.resize((512, 512), Image.Resampling.LANCZOS).save(ASSETS / "icon.png")
    ico_sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)]
    final.save(BUILD / "icon.ico", format="ICO", sizes=ico_sizes)
    return final


def font(path, size):
    return ImageFont.truetype(path, size)


def draw_text_tracked(draw, xy, text, font_obj, fill, tracking=0):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font_obj, fill=fill)
        x += draw.textlength(ch, font=font_obj) + tracking
    return x


def make_sidebar(icon):
    S = 4
    w, h = 164, 314
    bg = gradient_image((w * S, h * S), (14, 23, 54), (29, 56, 139)).convert("RGB").resize((w * S, h * S))
    # purple-blue glow band behind the icon
    glow = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-140 * S // 2, -80 * S, 220 * S, 150 * S), fill=(100, 127, 255, 95))
    gd.ellipse((60 * S, 220 * S, 240 * S, 360 * S), fill=(103, 87, 244, 80))
    glow = glow.filter(ImageFilter.GaussianBlur(24 * S))
    img = Image.alpha_composite(bg.convert("RGBA"), glow)

    draw = ImageDraw.Draw(img)
    # tiny decorative stars
    for x, y, r, a in [(128, 34, 2.2, 150), (140, 59, 1.2, 110), (112, 20, 1.0, 90), (147, 91, 1.6, 80), (24, 144, 1.1, 95)]:
        draw.ellipse(((x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S), fill=(200, 222, 255, a))
    # app icon
    icon_size = 41
    icon_img = icon.resize((icon_size * S, icon_size * S), Image.Resampling.LANCZOS)
    img.alpha_composite(icon_img, (18 * S, 22 * S))

    f_title = font(FONT_CN_BOLD, 24 * S)
    f_tag = font(FONT_CN, 9 * S)
    f_en = font(FONT_EN, 5 * S)
    f_body = font(FONT_CN, 8.5 * S)
    f_author_lbl = font(FONT_CN, 7.5 * S)
    f_author = font(FONT_EN, 12 * S)
    f_author_cn = font(FONT_CN_BOLD, 12 * S)
    f_ver = font(FONT_EN, 5 * S)

    draw.text((19 * S, 76 * S), "小鹿绘境", font=f_title, fill=(255, 255, 255, 255))
    draw.text((21 * S, 109 * S), "AI 图像工作台", font=f_tag, fill=(201, 216, 255, 235))
    draw_text_tracked(draw, (21 * S, 124 * S), "IMAGE STUDIO", f_en, (153, 177, 236, 220), tracking=1.3 * S)

    draw.line([(21 * S, 142 * S), (143 * S, 142 * S)], fill=(143, 169, 255, 76), width=max(1, int(0.6 * S)))
    draw.text((21 * S, 153 * S), "生成 · 继续修改", font=f_body, fill=(228, 237, 255, 230))
    draw.text((21 * S, 168 * S), "把每个版本留在本机", font=f_body, fill=(186, 204, 250, 205))

    draw.line([(21 * S, 246 * S), (143 * S, 246 * S)], fill=(143, 169, 255, 62), width=max(1, int(0.6 * S)))
    draw.text((21 * S, 255 * S), "作者", font=f_author_lbl, fill=(159, 183, 243, 220))
    # @爆小鹿 — mix of Latin and CJK fonts so both look crisp
    x = 21 * S
    draw.text((x, 266 * S), "@", font=f_author, fill=(255, 255, 255, 255))
    x += draw.textlength("@", font=f_author)
    draw.text((x, 265 * S), "爆小鹿", font=f_author_cn, fill=(255, 255, 255, 255))
    draw.text((21 * S, 294 * S), "v1.5.1  ·  IMAGE STUDIO", font=f_ver, fill=(146, 165, 214, 155))

    final = img.convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
    final.save(BUILD / "installerSidebar.bmp", format="BMP")
    final.save(BUILD / "uninstallerSidebar.bmp", format="BMP")
    final.save(BUILD / "installerSidebar-preview.png")
    return final


def make_header(icon):
    S = 4
    w, h = 150, 57
    img = Image.new("RGBA", (w * S, h * S), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img)
    icon_img = icon.resize((32 * S, 32 * S), Image.Resampling.LANCZOS)
    img.alpha_composite(icon_img, (8 * S, 12 * S))
    f_title = font(FONT_CN_BOLD, 14 * S)
    f_sub = font(FONT_CN, 7 * S)
    draw.text((48 * S, 10 * S), "小鹿绘境", font=f_title, fill=(27, 39, 78, 255))
    draw.text((49 * S, 33 * S), "AI 图像工作台 · @爆小鹿", font=f_sub, fill=(110, 124, 162, 255))
    final = img.convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
    final.save(BUILD / "installerHeader.bmp", format="BMP")
    final.save(BUILD / "installerHeader-preview.png")
    return final


if __name__ == "__main__":
    icon = make_icon()
    make_sidebar(icon)
    make_header(icon)
    print("Build assets written to", BUILD)
