#!/usr/bin/env python3
"""Extract the 20 generated orb frames and remove the generated checkerboard.

The source sheets are authoring files. Runtime assets contain a transparent
background and transparent center so the core can be rendered in one or two
colors without duplicating the frame art.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SHEETS = ROOT / "assets/ui/orbs/sheets"
OUT = ROOT / "assets/ui/orbs/frames"
CELL = 418
SIZE = 96
SOURCES = [
    ("orb-frames-ranks-01-09.png", list(range(1, 10))),
    ("orb-frames-ranks-10-18.png", list(range(10, 19))),
    ("orb-frames-ranks-19-20.png", [19, 20]),
]


def extract(rank: int, sheet: Image.Image, cell: int) -> dict:
    col, row = cell % 3, cell // 3
    rgb = sheet.crop((col * CELL, row * CELL, (col + 1) * CELL, (row + 1) * CELL)).convert("RGB")
    pixels = np.asarray(rgb).copy()
    h, w = pixels.shape[:2]
    alpha = np.full((h, w), 255, dtype=np.uint8)

    # The generator returned a checkerboard instead of alpha. Its pixels are
    # near-neutral and very bright. Flood only the connected border component
    # so white highlights inside the artwork are retained.
    neutral = pixels.max(axis=2).astype(np.int16) - pixels.min(axis=2).astype(np.int16)
    candidate = ((pixels.min(axis=2) >= 210) & (neutral <= 18)).astype(np.uint8) * 255
    mask = Image.fromarray(candidate, "L")
    draw = ImageDraw.Draw(mask)
    for point in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if mask.getpixel(point) == 255:
            ImageDraw.floodfill(mask, point, 127, thresh=0)
    alpha[np.asarray(mask) == 127] = 0
    # Ornate ranks can enclose checker squares so they are no longer connected
    # to the outer mask. The checker remains nearly neutral even in antialiased
    # edges; the bronze/gold frame and its glass core are chromatic.
    background_color = (pixels.min(axis=2) >= 190) & (neutral <= 12)
    alpha[background_color] = 0

    # Remove only the neutral glass inside the bezel. Gold/iron bands crossing
    # the core remain opaque above the dynamically rendered color layer.
    yy, xx = np.ogrid[:h, :w]
    radius = CELL * 0.235
    center = (xx - CELL / 2) ** 2 + (yy - CELL / 2) ** 2 <= radius ** 2
    chroma = pixels.max(axis=2).astype(np.int16) - pixels.min(axis=2).astype(np.int16)
    glass = center & (pixels.mean(axis=2) >= 112) & (chroma <= 32)
    alpha[glass] = 0

    frame = Image.fromarray(np.dstack((pixels, alpha)), "RGBA")
    # Crop sheet spacing, but keep a fixed centered square canvas for all ranks.
    frame = frame.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    name = f"rank-{rank:02d}.png"
    frame.save(OUT / name, optimize=True)
    return {
        "rank": rank,
        "id": f"orb-frame:rank-{rank:02d}",
        "path": f"assets/ui/orbs/frames/{name}",
        "width": SIZE,
        "height": SIZE,
        "format": "png",
        "alpha": True,
        "core": {"center": [0.5, 0.5], "radius": 0.235, "modes": ["single-color", "split-color"], "splitDirection": "left-to-right"},
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    for filename, ranks in SOURCES:
        sheet_path = SHEETS / filename
        with Image.open(sheet_path) as sheet:
            if sheet.size != (1254, 1254):
                raise SystemExit(f"Unexpected sheet dimensions for {filename}: {sheet.size}")
            for cell, rank in enumerate(ranks):
                records.append(extract(rank, sheet, cell))
    records.sort(key=lambda entry: entry["rank"])
    manifest = {
        "version": 1,
        "description": "Twenty generated, transparent orb frames with an independently rendered single/split-color core.",
        "sources": [filename for filename, _ in SOURCES],
        "ranks": records,
    }
    (ROOT / "assets/ui/orbs/artwork-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Extracted {len(records)} orb frame assets to {OUT}")


if __name__ == "__main__":
    main()
