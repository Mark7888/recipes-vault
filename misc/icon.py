#!/usr/bin/env python3
"""Generate the favicon and PWA icons from misc/icon.png.

Run from the project root:

    python3 misc/icon.py

Outputs into frontend/public/ (created if missing):
  - favicon.ico              multi-size (16/32/48) browser tab icon
  - apple-touch-icon.png     180x180, iOS home screen
  - pwa-192x192.png          Android/PWA install icon
  - pwa-512x512.png          Android/PWA splash icon
  - maskable-icon-512x512.png  512x512 with a safe-zone margin for adaptive masks

and the documentation site's home page hero into docs/site/src/assets/logo-hero.png.

Requires Pillow: pip install Pillow
"""

from pathlib import Path

from PIL import Image

SOURCE = Path("misc/icon.png")
OUT_DIR = Path("frontend/public")

# Flat background used only where the format can't have transparency
# (Apple touch icons and maskable icons render transparent areas as black).
BACKGROUND = (255, 255, 255)
PWA_SIZES = (192, 512)
APPLE_TOUCH_SIZE = 180
MASKABLE_SIZE = 512
# Adaptive icon masks may crop anything outside the central ~80% circle,
# so the artwork is scaled down to this fraction of the canvas.
MASKABLE_SAFE_ZONE = 0.78
FAVICON_SIZES = [(16, 16), (32, 32), (48, 48)]
DOCS_HERO = Path("docs/site/src/assets/logo-hero.png")
# The docs home page shows the logo as its hero image, up to 25rem (400 CSS px)
# wide, so it needs about twice that to stay sharp on high-density screens.
# (The header keeps the small src/assets/logo.png: Starlight serves it as is.)
DOCS_HERO_SIZE = 800


def load_square_source() -> Image.Image:
    img = Image.open(SOURCE).convert("RGBA")
    if img.width == img.height:
        return img
    # Pad the shorter side with transparency to make it square
    side = max(img.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2), img)
    return canvas


def resized(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.LANCZOS)


def flattened(img: Image.Image) -> Image.Image:
    """Composite onto an opaque background for formats that can't have transparency."""
    canvas = Image.new("RGB", img.size, BACKGROUND)
    canvas.paste(img, (0, 0), img)
    return canvas


def maskable(img: Image.Image, size: int) -> Image.Image:
    canvas = Image.new("RGB", (size, size), BACKGROUND)
    inner = round(size * MASKABLE_SAFE_ZONE)
    offset = (size - inner) // 2
    icon = img.resize((inner, inner), Image.LANCZOS)
    canvas.paste(icon, (offset, offset), icon)
    return canvas


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"{SOURCE} not found — run this script from the project root")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    src = load_square_source()

    for size in PWA_SIZES:
        path = OUT_DIR / f"pwa-{size}x{size}.png"
        resized(src, size).save(path, optimize=True)
        print(f"wrote {path}")

    path = OUT_DIR / "apple-touch-icon.png"
    flattened(resized(src, APPLE_TOUCH_SIZE)).save(path, optimize=True)
    print(f"wrote {path}")

    path = OUT_DIR / f"maskable-icon-{MASKABLE_SIZE}x{MASKABLE_SIZE}.png"
    maskable(src, MASKABLE_SIZE).save(path, optimize=True)
    print(f"wrote {path}")

    path = OUT_DIR / "favicon.ico"
    resized(src, 48).save(path, sizes=FAVICON_SIZES)
    print(f"wrote {path}")

    resized(src, DOCS_HERO_SIZE).save(DOCS_HERO, optimize=True)
    print(f"wrote {DOCS_HERO}")


if __name__ == "__main__":
    main()
