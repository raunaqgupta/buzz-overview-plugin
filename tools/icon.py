# Regenerate: python3 tools/icon.py icon.png
# Soft 3D "dashboard" icon in the style of Buzz's bundled plugin art:
# light-blue frosted tiles on transparent, drawn at 4x then downsampled.
import random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops
S = 4; W = 376 * S
def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))
TOP, BOT = (246, 251, 255), (178, 208, 248)   # light top-left, blue bottom-right
def tile(box, r):
    x0, y0, x1, y1 = box; w, h = x1 - x0, y1 - y0
    mask = Image.new("L", (w, h)); ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255)
    g = Image.new("RGBA", (w, h))
    px = g.load()
    for y in range(h):
        for x in range(w):
            t = min(1, max(0, (0.35 * x / w + 0.75 * y / h) / 1.1))
            px[x, y] = lerp(TOP, BOT, t ** 1.2) + (255,)
    # inner rim light: bright edge at top-left, soft shade at bottom-right
    inner = mask.filter(ImageFilter.GaussianBlur(10 * S))
    rim = ImageChops.subtract(mask, inner)
    hl = Image.new("RGBA", (w, h), (255, 255, 255, 0)); hl.putalpha(rim.point(lambda v: int(v * 0.9)))
    shift = Image.new("L", (w, h)); shift.paste(mask, (-3 * S, -3 * S))
    shade_m = ImageChops.subtract(mask, shift).filter(ImageFilter.GaussianBlur(3 * S))
    shade = Image.new("RGBA", (w, h), (120, 160, 225, 0)); shade.putalpha(shade_m.point(lambda v: int(v * 0.45)))
    # glossy highlight blob near the top-left corner
    gloss_m = Image.new("L", (w, h)); ImageDraw.Draw(gloss_m).rounded_rectangle(
        (int(w * .10), int(h * .08), int(w * .42), int(h * .08) + max(10 * S, int(h * .18))), r // 2, fill=170)
    gloss_m = ImageChops.multiply(gloss_m.filter(ImageFilter.GaussianBlur(5 * S)), mask)
    gloss = Image.new("RGBA", (w, h), (255, 255, 255, 0)); gloss.putalpha(gloss_m)
    out = Image.alpha_composite(g, shade); out = Image.alpha_composite(out, hl); out = Image.alpha_composite(out, gloss)
    # fine grain, like the bundled art's frosted finish
    rnd = random.Random(7); n = Image.new("L", (w, h)); n.putdata([128 + rnd.randint(-9, 9) for _ in range(w * h)])
    out = Image.composite(ImageChops.overlay(out.convert("RGB"), Image.merge("RGB", (n, n, n))).convert("RGBA"), out, mask)
    out.putalpha(mask)
    return out
canvas = Image.new("RGBA", (W, W), (0, 0, 0, 0))
m, gap, r = 70 * S, 18 * S, 30 * S
L, R_ = m, W - m; mid = (L + R_) // 2
boxes = [  # layout-dashboard: tall top-left, short bottom-left, short top-right, tall bottom-right
    (L, m, mid - gap // 2, int(W * .56)),
    (L, int(W * .56) + gap, mid - gap // 2, W - m),
    (mid + gap // 2, m, R_, int(W * .44) - gap // 2),
    (mid + gap // 2, int(W * .44) + gap // 2, R_, W - m),
]
shadow = Image.new("L", (W, W))
for b in boxes: ImageDraw.Draw(shadow).rounded_rectangle((b[0] + 4 * S, b[1] + 12 * S, b[2] + 4 * S, b[3] + 12 * S), r, fill=90)
sh = Image.new("RGBA", (W, W), (110, 150, 220, 0)); sh.putalpha(shadow.filter(ImageFilter.GaussianBlur(12 * S)))
canvas = Image.alpha_composite(canvas, sh)
for b in boxes: canvas.alpha_composite(tile(b, r), (b[0], b[1]))
canvas.resize((376, 376), Image.LANCZOS).save(sys.argv[1], optimize=True)
