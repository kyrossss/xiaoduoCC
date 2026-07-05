from __future__ import annotations

from pathlib import Path
import math

from PIL import Image, ImageDraw, ImageFont, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "app-icon.png"
COMPOSED = ROOT / "assets" / "app-icon-composed.png"
SIZE = 1024
SCALE = 3
WORK_SIZE = SIZE * SCALE

FONT_CANDIDATES = [
    Path("/System/Library/Fonts/SFNSRounded.ttf"),
    Path("/System/Library/Fonts/SFCompactRounded.ttf"),
    Path("/System/Library/Fonts/SFNS.ttf"),
    Path("/System/Library/Fonts/HelveticaNeue.ttc"),
    Path("/System/Library/Fonts/Helvetica.ttc"),
]


def scaled(value: int | float) -> int:
    return round(value * SCALE)


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in FONT_CANDIDATES:
        if path.exists():
            return ImageFont.truetype(str(path), scaled(size))
    return ImageFont.load_default()


def squircle_points(size: int, exponent: float = 4.8) -> list[tuple[float, float]]:
    half = size / 2
    points: list[tuple[float, float]] = []
    for step in range(960):
        theta = (math.tau * step) / 960
        cos_t = math.cos(theta)
        sin_t = math.sin(theta)
        x = math.copysign(abs(cos_t) ** (2 / exponent), cos_t)
        y = math.copysign(abs(sin_t) ** (2 / exponent), sin_t)
        points.append((half + x * half, half + y * half))
    return points


def squircle_mask(size: int, inset: int = 0, exponent: float = 4.8) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    points = [
        (x + inset, y + inset)
        for x, y in squircle_points(size - inset * 2, exponent=exponent)
    ]
    draw.polygon(points, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(0.15 * SCALE))


def vertical_gradient(size: int, top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    image = Image.new("RGB", (size, size), top)
    pixels = image.load()
    for y in range(size):
        ratio = y / max(size - 1, 1)
        color = tuple(round(top[i] * (1 - ratio) + bottom[i] * ratio) for i in range(3))
        for x in range(size):
            pixels[x, y] = color
    return image.convert("RGBA")


def draw_centered_text(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: tuple[int, int, int, int],
    anchor: str = "mm",
) -> None:
    draw.text(xy, text, font=font, fill=fill, anchor=anchor)


def draw_icon() -> Image.Image:
    canvas = Image.new("RGBA", (WORK_SIZE, WORK_SIZE), (0, 0, 0, 0))

    shadow_mask = squircle_mask(WORK_SIZE, inset=scaled(66), exponent=4.9)
    shadow = Image.new("RGBA", (WORK_SIZE, WORK_SIZE), (25, 34, 45, 90))
    blurred_shadow = Image.new("RGBA", (WORK_SIZE, WORK_SIZE), (0, 0, 0, 0))
    blurred_shadow.alpha_composite(shadow)
    blurred_shadow.putalpha(shadow_mask.filter(ImageFilter.GaussianBlur(scaled(28))))
    canvas.alpha_composite(blurred_shadow, (0, scaled(20)))

    body_mask = squircle_mask(WORK_SIZE, inset=scaled(76), exponent=4.9)
    body = vertical_gradient(WORK_SIZE, (250, 249, 244), (232, 239, 235))
    body.putalpha(body_mask)
    canvas.alpha_composite(body)

    draw = ImageDraw.Draw(canvas)
    ring_bbox = [scaled(236), scaled(246), scaled(788), scaled(798)]
    draw.arc(
        ring_bbox,
        start=204,
        end=336,
        fill=(44, 133, 124, 255),
        width=scaled(45),
    )
    draw.arc(
        ring_bbox,
        start=24,
        end=156,
        fill=(218, 157, 54, 255),
        width=scaled(45),
    )

    draw.rounded_rectangle(
        [scaled(295), scaled(312), scaled(729), scaled(712)],
        radius=scaled(124),
        fill=(17, 29, 37, 255),
    )
    draw.rounded_rectangle(
        [scaled(322), scaled(339), scaled(702), scaled(685)],
        radius=scaled(104),
        outline=(250, 249, 244, 44),
        width=scaled(3),
    )

    mono_font = load_font(236)
    small_font = load_font(106)
    draw_centered_text(
        draw,
        (scaled(512), scaled(468)),
        "xd",
        mono_font,
        (246, 248, 244, 255),
    )
    draw_centered_text(
        draw,
        (scaled(512), scaled(612)),
        "CC",
        small_font,
        (96, 214, 197, 255),
    )

    draw.line(
        [scaled(318), scaled(774), scaled(706), scaled(774)],
        fill=(37, 47, 51, 38),
        width=scaled(8),
    )
    draw.line(
        [scaled(318), scaled(774), scaled(566), scaled(774)],
        fill=(44, 133, 124, 160),
        width=scaled(8),
    )
    draw.ellipse(
        [scaled(660), scaled(744), scaled(728), scaled(812)],
        fill=(218, 157, 54, 255),
    )

    highlight = Image.new("RGBA", (WORK_SIZE, WORK_SIZE), (0, 0, 0, 0))
    hdraw = ImageDraw.Draw(highlight)
    hdraw.ellipse(
        [scaled(262), scaled(162), scaled(650), scaled(412)],
        fill=(255, 255, 255, 46),
    )
    highlight.putalpha(highlight.getchannel("A").filter(ImageFilter.GaussianBlur(scaled(26))))
    canvas.alpha_composite(highlight)

    return canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def main() -> None:
    icon = draw_icon()
    icon.save(SOURCE)
    icon.save(COMPOSED)
    print(SOURCE)
    print(COMPOSED)


if __name__ == "__main__":
    main()
