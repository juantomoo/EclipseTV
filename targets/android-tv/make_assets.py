#!/usr/bin/env python3
"""Genera el banner Android TV (320x180) y el icono launcher (192x192) de EclipseTV con composicion alfa suave."""
import pathlib
from PIL import Image, ImageDraw, ImageFilter, ImageFont


def make_radial_glow(size, center, radius, rgb, peak_alpha):
    w, h = size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(rgb[0], rgb[1], rgb[2], peak_alpha))
    return layer.filter(ImageFilter.GaussianBlur(radius=radius * 0.48))


def load_font(size):
    for fpath in [
        "/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/liberation-sans/LiberationSans-Bold.ttf",
        "/usr/share/fonts/google-noto/NotoSans-Bold.ttf",
    ]:
        if pathlib.Path(fpath).exists():
            return ImageFont.truetype(fpath, size)
    return ImageFont.load_default()


def make_icon(out_path: pathlib.Path, size: int = 192):
    img = Image.new("RGBA", (size, size), (11, 10, 8, 255))
    img = Image.alpha_composite(img, make_radial_glow((size, size), (size // 2, size // 2), int(size * 0.34), (245, 158, 11), 120))
    img = Image.alpha_composite(img, make_radial_glow((size, size), (int(size * 0.72), int(size * 0.72)), int(size * 0.25), (168, 85, 247), 65))

    # Supersampled crisp eclipse ring
    ss = size * 2
    ring = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    cx, cy = ss // 2, ss // 2
    rr = int(ss * 0.27)
    rd.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(255, 224, 150, 255), width=max(8, ss // 24))
    ir = int(ss * 0.225)
    ox, oy = int(ss * 0.055), int(-ss * 0.025)
    rd.ellipse((cx - ir + ox, cy - ir + oy, cx + ir + ox, cy + ir + oy), fill=(11, 10, 8, 255))
    ring = ring.resize((size, size), Image.Resampling.LANCZOS)
    img = Image.alpha_composite(img, ring)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, "PNG")


def make_banner(out_path: pathlib.Path, w: int = 320, h: int = 180):
    img = Image.new("RGBA", (w, h), (12, 11, 9, 255))
    img = Image.alpha_composite(img, make_radial_glow((w, h), (78, h // 2), 68, (245, 158, 11), 115))
    img = Image.alpha_composite(img, make_radial_glow((w, h), (w - 40, h - 20), 75, (168, 85, 247), 65))

    # Crisp glass border + eclipse emblem (supersampled 2x)
    ov = Image.new("RGBA", (w * 2, h * 2), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    cx, cy = 78 * 2, h
    rr = 31 * 2
    od.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(255, 226, 155, 255), width=10)
    od.ellipse((cx - 48 + 12, cy - 48 - 6, cx + 48 + 12, cy + 48 - 6), fill=(12, 11, 9, 255))
    od.rounded_rectangle((6, 6, w * 2 - 7, h * 2 - 7), radius=24, outline=(255, 255, 255, 55), width=2)
    ov = ov.resize((w, h), Image.Resampling.LANCZOS)
    img = Image.alpha_composite(img, ov)

    td = ImageDraw.Draw(img)
    f_big = load_font(28)
    f_small = load_font(9)
    td.text((124, 65), "EclipseTV", font=f_big, fill=(247, 244, 239, 255))
    td.text((125, 102), "CINE · LIVE · MUSIC · ARCADE", font=f_small, fill=(245, 198, 108, 235))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, "PNG")


def main():
    base = pathlib.Path(__file__).resolve().parent / "res"
    make_icon(base / "mipmap-xxxhdpi" / "ic_launcher.png", 192)
    make_banner(base / "drawable-xhdpi" / "tv_banner.png", 320, 180)
    print("OK: generated crisp Obsidian Glass icon & tv_banner")


if __name__ == "__main__":
    main()
