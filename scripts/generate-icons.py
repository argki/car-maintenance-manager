#!/usr/bin/env python3
"""Generate 256x256 PNG and multi-size ICO app icons in assets/ and public/assets/."""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIRS = [ROOT / "assets", ROOT / "public" / "assets"]
ICO_SIZES = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]


def create_icon_image(size: int = 256) -> Image.Image:
    # Draw at 4x supersampling for crisp anti-aliased edges
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded square background (#0f172a -> #1d4ed8 accent)
    pad = int(s * 0.04)
    radius = int(s * 0.22)
    draw.rounded_rectangle(
        [pad, pad, s - pad, s - pad],
        radius=radius,
        fill=(15, 23, 42, 255),
    )

    # Subtle inner border
    border_pad = int(s * 0.065)
    draw.rounded_rectangle(
        [border_pad, border_pad, s - border_pad, s - border_pad],
        radius=int(s * 0.19),
        outline=(37, 99, 235, 255),
        width=int(s * 0.025),
    )

    # Stylized car silhouette (white)
    # Cabin
    cabin = [
        (int(s * 0.28), int(s * 0.48)),
        (int(s * 0.37), int(s * 0.31)),
        (int(s * 0.63), int(s * 0.31)),
        (int(s * 0.73), int(s * 0.48)),
    ]
    draw.polygon(cabin, fill=(248, 250, 252, 255))

    # Windshield cutout (dark blue)
    windshield = [
        (int(s * 0.33), int(s * 0.46)),
        (int(s * 0.40), int(s * 0.35)),
        (int(s * 0.60), int(s * 0.35)),
        (int(s * 0.67), int(s * 0.46)),
    ]
    draw.polygon(windshield, fill=(30, 58, 138, 255))

    # Body
    draw.rounded_rectangle(
        [int(s * 0.17), int(s * 0.46), int(s * 0.83), int(s * 0.64)],
        radius=int(s * 0.05),
        fill=(248, 250, 252, 255),
    )

    # Wheels
    wheel_r = int(s * 0.075)
    inner_r = int(s * 0.032)
    for cx in (int(s * 0.31), int(s * 0.69)):
        cy = int(s * 0.66)
        draw.ellipse(
            [cx - wheel_r, cy - wheel_r, cx + wheel_r, cy + wheel_r],
            fill=(15, 23, 42, 255),
            outline=(248, 250, 252, 255),
            width=int(s * 0.022),
        )
        draw.ellipse(
            [cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r],
            fill=(59, 130, 246, 255),
        )

    # Blue status check badge at bottom-right
    bx, by, br = int(s * 0.74), int(s * 0.27), int(s * 0.11)
    draw.ellipse([bx - br, by - br, bx + br, by + br], fill=(37, 99, 235, 255))
    draw.line(
        [
            (int(s * 0.69), int(s * 0.27)),
            (int(s * 0.73), int(s * 0.31)),
            (int(s * 0.80), int(s * 0.23)),
        ],
        fill=(255, 255, 255, 255),
        width=int(s * 0.028),
        joint="curve",
    )

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    icon = create_icon_image(256)
    for out_dir in OUT_DIRS:
        out_dir.mkdir(parents=True, exist_ok=True)
        png_path = out_dir / "icon.png"
        ico_path = out_dir / "icon.ico"
        icon.save(png_path, format="PNG")
        icon.save(ico_path, format="ICO", sizes=ICO_SIZES)
        print(f"Generated: {png_path} and {ico_path}")


if __name__ == "__main__":
    main()
