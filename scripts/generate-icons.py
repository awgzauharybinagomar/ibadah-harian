import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS_DIR = os.path.join(ROOT, "public", "icons")
os.makedirs(ICONS_DIR, exist_ok=True)


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    # Supersample 4x for ultra-crisp antialiased iPhone Home Screen icons
    scale = 4
    S = size * scale
    img = Image.new("RGBA", (S, S), (6, 27, 20, 255))
    draw = ImageDraw.Draw(img)

    # Smooth emerald vertical gradient
    for y in range(S):
        t = y / max(1, S - 1)
        r = int(5 + t * 8)
        g = int(24 + t * 26)
        b = int(18 + t * 19)
        draw.line([(0, y), (S, y)], fill=(r, g, b, 255))

    # Subtle warm gold radial glow in center
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    cx, cy = S // 2, int(S * 0.48)
    max_r = int(S * (0.34 if maskable else 0.42))
    for step in range(24, 0, -1):
        rad = int(max_r * (step / 24))
        alpha = int(34 * (1 - step / 24) ** 1.4)
        gdraw.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), fill=(212, 175, 55, alpha))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Padding inside safe zone for maskable vs standard iOS icon
    pad = S * (0.20 if maskable else 0.13)
    arch_left = pad
    arch_right = S - pad
    arch_bottom = S - pad
    arch_mid_y = S * 0.46
    arch_top_y = pad * 1.05
    gold = (218, 181, 66, 255)
    gold_soft = (238, 212, 130, 230)
    stroke_w = max(2, int(S * 0.022))

    # Pointed Islamic mihrab arch polygon
    def arch_points(inset: float):
        l = arch_left + inset
        r = arch_right - inset
        b = arch_bottom - inset * 0.6
        my = arch_mid_y + inset * 0.35
        ty = arch_top_y + inset * 1.15
        pts = [(l, b), (l, my)]
        # Left curve to apex
        for i in range(1, 25):
            u = i / 25
            x = (1 - u) ** 2 * l + 2 * (1 - u) * u * (l + (cx - l) * 0.25) + u ** 2 * cx
            y = (1 - u) ** 2 * my + 2 * (1 - u) * u * (ty + (my - ty) * 0.28) + u ** 2 * ty
            pts.append((x, y))
        # Right curve from apex
        for i in range(1, 26):
            u = i / 25
            x = (1 - u) ** 2 * cx + 2 * (1 - u) * u * (r - (r - cx) * 0.25) + u ** 2 * r
            y = (1 - u) ** 2 * ty + 2 * (1 - u) * u * (ty + (my - ty) * 0.28) + u ** 2 * my
            pts.append((x, y))
        pts.append((r, b))
        return pts

    outer_pts = arch_points(0)
    draw.line(outer_pts + [outer_pts[0]], fill=gold, width=stroke_w, joint="curve")

    inner_pts = arch_points(S * 0.055)
    draw.line(inner_pts + [inner_pts[0]], fill=(212, 175, 55, 165), width=max(1, stroke_w // 2), joint="curve")

    # Tasbih bead ring (9 golden beads) inside mihrab
    ring_r = S * (0.14 if maskable else 0.17)
    ring_cy = int(S * 0.56)
    bead_r = int(S * (0.024 if maskable else 0.028))
    for i in range(10):
        ang = (2 * math.pi * i / 10) - math.pi / 2
        bx = cx + math.cos(ang) * ring_r
        by = ring_cy + math.sin(ang) * ring_r
        br = int(bead_r * (1.28 if i == 0 else 1.0))
        color = gold_soft if i == 0 else gold
        draw.ellipse((bx - br, by - br, bx + br, by + br), fill=color)

    # Crescent above tasbih ring
    cr_r = int(S * (0.065 if maskable else 0.075))
    cr_y = int(S * 0.34)
    crescent = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(crescent)
    cdraw.ellipse((cx - cr_r, cr_y - cr_r, cx + cr_r, cr_y + cr_r), fill=gold_soft)
    cut_dx = int(cr_r * 0.36)
    cut_dy = int(-cr_r * 0.18)
    cut_r = int(cr_r * 0.85)
    cdraw.ellipse(
        (cx + cut_dx - cut_r, cr_y + cut_dy - cut_r, cx + cut_dx + cut_r, cr_y + cut_dy + cut_r),
        fill=(0, 0, 0, 0),
    )
    img = Image.alpha_composite(img, crescent)

    return img.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")


def write_svg():
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#051812"/>
      <stop offset="100%" stop-color="#0d3225"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <path d="M 86 432 L 86 236 C 86 150, 178 96, 256 68 C 334 96, 426 150, 426 236 L 426 432 Z" fill="rgba(212,175,55,0.06)" stroke="#dab542" stroke-width="11"/>
  <path d="M 114 416 L 114 244 C 114 172, 192 126, 256 102 C 320 126, 398 172, 398 244 L 398 416 Z" fill="none" stroke="rgba(218,181,66,0.55)" stroke-width="5"/>
  <circle cx="256" cy="296" r="82" fill="none" stroke="#dab542" stroke-width="14" stroke-dasharray="1 50" stroke-linecap="round"/>
  <circle cx="256" cy="214" r="16" fill="#eed482"/>
</svg>
"""
    with open(os.path.join(ICONS_DIR, "icon.svg"), "w", encoding="utf-8") as f:
        f.write(svg)


def main():
    targets = [
        ("apple-touch-icon.png", 180, False),
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-maskable-512.png", 512, True),
    ]
    for name, sz, mask in targets:
        out = os.path.join(ICONS_DIR, name)
        draw_icon(sz, maskable=mask).save(out, format="PNG", optimize=True)
        print(f"Generated {name} ({sz}x{sz})")
    write_svg()
    print("Generated icon.svg")


if __name__ == "__main__":
    main()
