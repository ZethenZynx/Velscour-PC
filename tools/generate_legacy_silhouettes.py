"""Build compact, alpha-trimmed Legacy silhouettes from the real award art."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/ui/endgame-awards"
OUTPUT = ROOT / "assets/ui/legacy/award-silhouettes"
CANVAS = 128
INSET = 12
COLOR = (63, 59, 53)


def build(source: Path, destination: Path) -> None:
    with Image.open(source) as raw:
        image = raw.convert("RGBA")
    alpha = image.getchannel("A")
    # Discard barely visible compression/shadow noise while retaining soft edges.
    alpha = alpha.point(lambda value: 0 if value < 18 else value)
    bounds = alpha.getbbox()
    if not bounds:
        raise ValueError(f"No visible award artwork: {source}")
    alpha = alpha.crop(bounds)
    inner = CANVAS - INSET * 2
    scale = min(inner / alpha.width, inner / alpha.height)
    size = (max(1, round(alpha.width * scale)), max(1, round(alpha.height * scale)))
    alpha = alpha.resize(size, Image.Resampling.LANCZOS)
    silhouette = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    fill = Image.new("RGBA", size, (*COLOR, 255))
    silhouette.alpha_composite(fill, ((CANVAS - size[0]) // 2, (CANVAS - size[1]) // 2))
    full_alpha = Image.new("L", (CANVAS, CANVAS), 0)
    full_alpha.paste(alpha, ((CANVAS - size[0]) // 2, (CANVAS - size[1]) // 2))
    silhouette.putalpha(full_alpha)
    destination.parent.mkdir(parents=True, exist_ok=True)
    silhouette.save(destination, "WEBP", lossless=True, method=6)


def main() -> None:
    files = sorted(SOURCE.rglob("*.webp"))
    files = [path for path in files if "sheets" not in path.parts]
    if len(files) != 283:
        raise SystemExit(f"Expected 283 individual award artworks; found {len(files)}")
    for path in files:
        relative = path.relative_to(SOURCE).with_suffix(".webp")
        build(path, OUTPUT / relative)
    print(f"Generated {len(files)} award silhouettes from their individual source artwork.")


if __name__ == "__main__":
    main()
