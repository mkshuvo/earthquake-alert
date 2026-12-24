#!/usr/bin/env python3
"""Generate QuakeNow PWA icons (192/512) — dev tooling, requires Pillow.

Brand mark: teal rounded square + white seismograph pulse waveform,
matching the web app header mark. Replaces the placeholder glyph that
the original zero-dependency JS generator drew (no logo asset existed
in the repo at PWA build time).

Usage: python3 scripts/generate-pwa-icons.py   (cwd = repo root)
"""
from PIL import Image, ImageDraw

BRAND_TEAL = (20, 184, 166)  # teal-500, matches the header mark family
WHITE = (255, 255, 255)

# Pulse waveform on a 100x100 design grid (ECG-style spike).
PULSE = [
    (8, 52), (26, 52), (34, 34), (44, 72), (54, 42), (62, 58),
    (70, 52), (92, 52),
]


def make_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 100.0

    # Rounded-square brand tile.
    r = 22 * s
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=BRAND_TEAL)

    # White pulse waveform with round joints and caps.
    pts = [(x * s, y * s) for x, y in PULSE]
    w = max(2, int(round(9 * s)))
    d.line(pts, fill=WHITE, width=w, joint="curve")
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=WHITE)
    return img


if __name__ == "__main__":
    for size in (192, 512):
        out = f"public/icons/icon-{size}.png"
        make_icon(size).save(out)
        print(f"wrote {out}")