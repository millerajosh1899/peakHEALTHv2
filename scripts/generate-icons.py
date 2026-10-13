#!/usr/bin/env python3
"""Generate the PWA icon set for PeakHealth.

Run from the repo root:  python3 scripts/generate-icons.py

Produces:
  public/icons/icon-192.png        standard icon
  public/icons/icon-512.png        standard icon
  public/icons/maskable-192.png    maskable (glyph inside the safe zone)
  public/icons/maskable-512.png    maskable

Design: the "Iron Ledger" dark graphite surface with the indigo accent used for
a dumbbell glyph. Kept as a script so the icons are reproducible rather than
being opaque binaries in the repo.
"""
from pathlib import Path

from PIL import Image, ImageDraw

BG = (11, 13, 16, 255)  # #0B0D10
ACCENT = (79, 70, 229, 255)  # #4F46E5 (indigo)
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "icons"


def draw_dumbbell(draw: ImageDraw.ImageDraw, size: int, scale: float) -> None:
    """Draw a centred dumbbell whose overall width is `scale` of the canvas."""
    span = size * scale
    cx = cy = size / 2
    bar_h = span * 0.13
    plate_w = span * 0.15
    plate_h = span * 0.52
    cap_w = span * 0.09
    cap_h = span * 0.30
    radius = max(2, int(span * 0.03))

    # Centre bar.
    draw.rounded_rectangle(
        [cx - span / 2, cy - bar_h / 2, cx + span / 2, cy + bar_h / 2],
        radius=radius,
        fill=ACCENT,
    )
    # Outer plates and inner caps, mirrored on both sides.
    for direction in (-1, 1):
        outer_x = cx + direction * span / 2
        inner_x = outer_x - direction * plate_w
        draw.rounded_rectangle(
            [min(outer_x, inner_x), cy - plate_h / 2, max(outer_x, inner_x), cy + plate_h / 2],
            radius=radius,
            fill=ACCENT,
        )
        cap_x = inner_x
        cap_inner = cap_x - direction * cap_w
        draw.rounded_rectangle(
            [min(cap_x, cap_inner), cy - cap_h / 2, max(cap_x, cap_inner), cy + cap_h / 2],
            radius=radius,
            fill=ACCENT,
        )


def build(size: int, scale: float, path: Path) -> None:
    image = Image.new("RGBA", (size, size), BG)
    draw_dumbbell(ImageDraw.Draw(image), size, scale)
    image.save(path, "PNG", optimize=True)
    print(f"wrote {path.relative_to(path.parents[2])} ({size}x{size})")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Standard icons can run closer to the edge.
    build(192, 0.66, OUT_DIR / "icon-192.png")
    build(512, 0.66, OUT_DIR / "icon-512.png")
    # Maskable icons must keep their glyph inside the safe zone, so the glyph is
    # smaller relative to the (full-bleed) background.
    build(192, 0.46, OUT_DIR / "maskable-192.png")
    build(512, 0.46, OUT_DIR / "maskable-512.png")


if __name__ == "__main__":
    main()
