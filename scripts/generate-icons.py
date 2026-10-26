#!/usr/bin/env python3
"""Generate the PWA icon set for PeakHealth.

Run from the repo root:  python3 scripts/generate-icons.py

Produces:
  public/icons/icon-192.png        standard icon
  public/icons/icon-512.png        standard icon
  public/icons/maskable-192.png    maskable (mark inside the safe zone)
  public/icons/maskable-512.png    maskable
  src/app/favicon.ico              browser favicon (16/32/48)

Design: a simple twin-peak mountain with a snow cap on a dusk gradient sky.
Rendered at 6x supersampling and downscaled, so every edge is smooth.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "icons"
FAVICON = ROOT / "src" / "app" / "favicon.ico"

# Supersampling factor — draw 6x larger, then downscale for smooth edges.
SS = 6

# Brand palette: dusk sky with a blue mountain and white snow cap.
SKY_TOP = (86, 140, 220)     # dusk blue
SKY_BOTTOM = (7, 13, 26)     # #070D1A --bg
PEAK_TOP = (147, 197, 253)   # #93C5FD blue-300 — sunlit summit
PEAK_BOTTOM = (37, 99, 235)  # #2563EB blue-600 — mountain base
SNOW = (255, 255, 255)

# Mark scale: the fraction of the canvas the 24-unit mark spans. Standard icons
# keep a small margin; maskable shrinks the mark into the OS safe zone.
STANDARD_SCALE = 0.9
MASKABLE_SCALE = 0.7


def vertical_gradient(
    size: tuple[int, int], top: tuple[int, int, int], bottom: tuple[int, int, int]
) -> Image.Image:
    """A smooth vertical gradient: `top` colour at y=0 fading to `bottom` at y=h."""
    width, height = size
    grad = Image.linear_gradient("L").resize((width, height), Image.Resampling.BICUBIC)
    top_img = Image.new("RGB", (width, height), top)
    bottom_img = Image.new("RGB", (width, height), bottom)
    # composite(image1, image2, mask): image1 where mask=255, image2 where mask=0.
    return Image.composite(bottom_img, top_img, grad)


def render(size: int, mark_scale: float) -> Image.Image:
    ss = size * SS
    # Dusk sky fading to dark navy.
    img = vertical_gradient((ss, ss), SKY_TOP, SKY_BOTTOM)

    unit = ss / 24.0 * mark_scale
    center = ss / 2.0

    def x(u: float) -> float:
        return center + (u - 12.0) * unit

    def y(v: float) -> float:
        return center + (v - 12.0) * unit

    # Twin-peak mountain silhouette, filled with a blue gradient.
    peaks = [
        (x(3.0), y(18.5)), (x(10.0), y(5.0)), (x(12.0), y(9.2)),
        (x(14.0), y(5.0)), (x(21.0), y(18.5)),
    ]
    mountain = vertical_gradient((ss, ss), PEAK_TOP, PEAK_BOTTOM)
    mask = Image.new("L", (ss, ss), 0)
    ImageDraw.Draw(mask).polygon(peaks, fill=255)
    img = Image.composite(mountain, img, mask)

    draw = ImageDraw.Draw(img)
    # Snow cap on the left peak.
    draw.polygon(
        [(x(10.0), y(5.0)), (x(11.7), y(9.0)), (x(10.0), y(9.0))],
        fill=SNOW,
    )

    return img.resize((size, size), Image.Resampling.LANCZOS)


def save_png(image: Image.Image, path: Path) -> None:
    image.save(path, "PNG", optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({image.width}x{image.height})")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    save_png(render(192, STANDARD_SCALE), OUT_DIR / "icon-192.png")
    save_png(render(512, STANDARD_SCALE), OUT_DIR / "icon-512.png")
    save_png(render(192, MASKABLE_SCALE), OUT_DIR / "maskable-192.png")
    save_png(render(512, MASKABLE_SCALE), OUT_DIR / "maskable-512.png")

    # Browser favicon in the standard 16/32/48 sizes.
    frames = [render(s, STANDARD_SCALE).convert("RGBA") for s in (48, 32, 16)]
    frames[0].save(
        FAVICON, "ICO",
        sizes=[(48, 48), (32, 32), (16, 16)],
        append_images=frames[1:],
    )
    print(f"wrote {FAVICON.relative_to(ROOT)} (16/32/48)")


if __name__ == "__main__":
    main()
