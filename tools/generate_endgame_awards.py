#!/usr/bin/env python3
"""Extract generated transparent award sheets into validated runtime sprites."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SHEETS = ROOT / "assets/ui/endgame-awards/sheets"
OUTPUT = ROOT / "assets/ui/endgame-awards"
CANVAS = 256
MAX_CONTENT = 166  # 17.5%+ clear padding on every side
THRESHOLD = 24


def registry() -> dict:
    source = "import { AWARD_REGISTRY, AWARD_FAMILIES, SECRET_AWARDS, UNRANKED_AWARD } from './src/data/endgame-awards.js'; console.log(JSON.stringify({ registry: AWARD_REGISTRY, families: AWARD_FAMILIES, secrets: SECRET_AWARDS, unranked: UNRANKED_AWARD }));"
    result = subprocess.run(
        ["node", "--input-type=module", "-e", source],
        cwd=ROOT, check=True, capture_output=True, text=True,
    )
    return json.loads(result.stdout)


def crop_cell(sheet: Image.Image, col: int, row: int, columns: int, rows: int) -> Image.Image:
    left, right = round(col * sheet.width / columns), round((col + 1) * sheet.width / columns)
    top, bottom = round(row * sheet.height / rows), round((row + 1) * sheet.height / rows)
    cell = sheet.crop((left, top, right, bottom)).convert("RGBA")
    alpha = cell.getchannel("A")
    mask = alpha.point(lambda value: 255 if value >= THRESHOLD else 0)
    bounds = mask.getbbox()
    if not bounds:
        raise ValueError(f"empty artwork at sheet cell ({col}, {row})")
    artwork = cell.crop(bounds)
    scale = min(MAX_CONTENT / artwork.width, MAX_CONTENT / artwork.height)
    size = (max(1, round(artwork.width * scale)), max(1, round(artwork.height * scale)))
    artwork = artwork.resize(size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(artwork, ((CANVAS - size[0]) // 2, (CANVAS - size[1]) // 2))
    return canvas


def main() -> None:
    data = registry()
    if len(data["registry"]) != 283 or len(data["families"]) != 30 or len(data["secrets"]) != 12:
        raise SystemExit("Award registry does not match the required 270+12+1 entries")
    outputs: list[Path] = []
    for family in data["families"]:
        source = SHEETS / f"{family['id']}.png"
        sheet = Image.open(source).convert("RGBA")
        if sheet.width < 900 or sheet.height < 900:
            raise ValueError(f"{source.name}: source sheet is too small for a detailed 3x3 extraction")
        for index, award in enumerate(family["ranks"]):
            icon = crop_cell(sheet, index % 3, index // 3, 3, 3)
            target = ROOT / award["asset"]
            target.parent.mkdir(parents=True, exist_ok=True)
            icon.save(target, "WEBP", lossless=True, method=6)
            outputs.append(target)
    secret_sheet = Image.open(SHEETS / "secrets.png").convert("RGBA")
    if secret_sheet.width < 900 or secret_sheet.height < 1200:
        raise ValueError(f"secrets.png is too small for a detailed 3x4 extraction: {secret_sheet.size}")
    for index, award in enumerate(data["secrets"]):
        icon = crop_cell(secret_sheet, index % 3, index // 3, 3, 4)
        target = ROOT / award["asset"]
        icon.save(target, "WEBP", lossless=True, method=6)
        outputs.append(target)
    unranked_sheet = Image.open(SHEETS / "unranked.png").convert("RGBA")
    icon = crop_cell(unranked_sheet, 0, 0, 1, 1)
    target = ROOT / data["unranked"]["asset"]
    icon.save(target, "WEBP", lossless=True, method=6)
    outputs.append(target)

    hashes: set[bytes] = set()
    for path in outputs:
        with Image.open(path) as image:
            if image.size != (CANVAS, CANVAS) or image.mode != "RGBA":
                raise ValueError(f"invalid runtime icon dimensions/transparency: {path}")
            alpha = image.getchannel("A")
            if alpha.getextrema()[0] != 0:
                raise ValueError(f"icon lacks transparent background: {path}")
            bbox = alpha.point(lambda value: 255 if value >= 32 else 0).getbbox()
            if not bbox or min(bbox[0], bbox[1], CANVAS - bbox[2], CANVAS - bbox[3]) < 38:
                raise ValueError(f"icon violates safe boundary padding: {path}, {bbox}")
            digest = image.tobytes()
            if digest in hashes:
                raise ValueError(f"duplicate artwork asset: {path}")
            hashes.add(digest)
    if len(outputs) != 283 or len(hashes) != 283:
        raise ValueError(f"expected 283 distinct assets, got {len(outputs)} files / {len(hashes)} hashes")
    total = sum(path.stat().st_size for path in outputs)
    print(f"Extracted and validated {len(outputs)} unique transparent 256x256 sprites from 32 source sheets; runtime WebP total {total:,} bytes.")


if __name__ == "__main__":
    main()
