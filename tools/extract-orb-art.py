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
PAD = 80
FRAME_CELL = CELL + PAD * 2
SIZE = round(FRAME_CELL * 96 / CELL)
SOURCES = [
    ("orb-frames-ranks-01-09.png", list(range(1, 10))),
    ("orb-frames-ranks-10-18.png", list(range(10, 19))),
    ("orb-frames-ranks-19-20.png", [19, 20]),
]
# Visual complexity order: source frame IDs from simplest to most prestigious.
# The generated source sheets reset at frame 10, so assign those existing
# designs to the rank sequence by visible detail rather than source position.
FRAME_SOURCE_ORDER = [1, 2, 10, 11, 4, 3, 5, 6, 12, 13, 14, 7, 15, 16, 8, 17, 18, 19, 9, 20]

def remove_neighbour_fragments(alpha: np.ndarray) -> None:
    """Keep the frame and detached effects, but discard adjacent-grid artwork.

    The authoring sheet's neighboring designs overlap a few cell edges. Keep
    the largest connected frame and smaller isolated elements wholly inside
    this rank's original cell; disconnected artwork crossing a cell edge
    belongs to its neighbor. The padded canvas below retains this rank's own
    connected protrusions outside the nominal cell.
    """
    h, w = alpha.shape
    foreground = alpha > 0
    visited = np.zeros((h, w), dtype=bool)
    components: list[tuple[int, tuple[int, int, int, int], list[int]]] = []
    for sy, sx in np.argwhere(foreground):
        if visited[sy, sx]:
            continue
        stack = [int(sy) * w + int(sx)]
        visited[sy, sx] = True
        flat_pixels: list[int] = []
        min_x = max_x = int(sx); min_y = max_y = int(sy)
        while stack:
            index = stack.pop()
            y, x = divmod(index, w)
            flat_pixels.append(index)
            min_x = min(min_x, x); max_x = max(max_x, x)
            min_y = min(min_y, y); max_y = max(max_y, y)
            for ny, nx in ((y-1,x),(y+1,x),(y,x-1),(y,x+1)):
                if 0 <= ny < h and 0 <= nx < w and foreground[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    stack.append(ny * w + nx)
        components.append((len(flat_pixels), (min_x, min_y, max_x + 1, max_y + 1), flat_pixels))
    if not components:
        return
    main = max(range(len(components)), key=lambda i: components[i][0])
    left = PAD; top = PAD; right = PAD + CELL; bottom = PAD + CELL
    flat_alpha = alpha.reshape(-1)
    for i, (_, (x0, y0, x1, y1), pixels) in enumerate(components):
        if i == main:
            continue
        crosses_cell_edge = x0 < left or y0 < top or x1 > right or y1 > bottom
        if crosses_cell_edge:
            flat_alpha[pixels] = 0


def extract(rank: int, source_rank: int, sheet: Image.Image, cell: int) -> dict:
    col, row = cell % 3, cell // 3
    x0 = col * CELL - PAD; y0 = row * CELL - PAD
    rgb = Image.new("RGB", (FRAME_CELL, FRAME_CELL), (255, 255, 255))
    source = sheet.crop((max(0, x0), max(0, y0), min(sheet.width, x0 + FRAME_CELL), min(sheet.height, y0 + FRAME_CELL))).convert("RGB")
    rgb.paste(source, (max(0, -x0), max(0, -y0)))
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
    center_x = center_y = PAD + CELL / 2
    center = (xx - center_x) ** 2 + (yy - center_y) ** 2 <= radius ** 2
    chroma = pixels.max(axis=2).astype(np.int16) - pixels.min(axis=2).astype(np.int16)
    glass = center & (pixels.mean(axis=2) >= 112) & (chroma <= 32)
    alpha[glass] = 0

    remove_neighbour_fragments(alpha)

    frame = Image.fromarray(np.dstack((pixels, alpha)), "RGBA")
    # Store the added transparent gutter at the original pixel scale. Runtime
    # rendering expands the frame around a fixed-size color core.
    frame = frame.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    frame_pixels = np.asarray(frame).copy()
    frame_pixels[:, :, 3][frame_pixels[:, :, 3] < 8] = 0
    frame = Image.fromarray(frame_pixels, "RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    name = f"rank-{rank:02d}.png"
    frame.save(OUT / name, optimize=True)
    return {
        "rank": rank,
        "sourceRank": source_rank,
        "id": f"orb-frame:rank-{rank:02d}",
        "path": f"assets/ui/orbs/frames/{name}",
        "width": SIZE,
        "height": SIZE,
        "format": "png",
        "alpha": True,
        "core": {"center": [0.5, 0.5], "radius": CELL * 0.235 / FRAME_CELL, "modes": ["single-color", "split-color"], "splitDirection": "left-to-right"},
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    source_frames: dict[int, tuple[Image.Image, int]] = {}
    for filename, ranks in SOURCES:
        sheet_path = SHEETS / filename
        with Image.open(sheet_path) as sheet:
            if sheet.size != (1254, 1254):
                raise SystemExit(f"Unexpected sheet dimensions for {filename}: {sheet.size}")
            for cell, rank in enumerate(ranks):
                source_frames[rank] = (sheet.copy(), cell)
    for rank, source_rank in enumerate(FRAME_SOURCE_ORDER, start=1):
        sheet, cell = source_frames[source_rank]
        records.append(extract(rank, source_rank, sheet, cell))
    records.sort(key=lambda entry: entry["rank"])
    manifest = {
        "version": 2,
        "description": "Twenty generated, transparent orb frames with independently colored cores textured by the shared gritty globe liquid.",
        "sourceCell": CELL,
        "transparentPadding": PAD,
        "frameSize": SIZE,
        "frameSourceOrder": FRAME_SOURCE_ORDER,
        "coreTexture": {
            "path": "assets/ui/actionbar-theme/orb-liquid-grit.webp",
            "sharedAcrossRanksAndTypes": True,
            "rendering": "cached canvas layer; palette remains independently colorable",
        },
        "sources": [filename for filename, _ in SOURCES],
        "ranks": records,
    }
    (ROOT / "assets/ui/orbs/artwork-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Extracted {len(records)} orb frame assets to {OUT}")


if __name__ == "__main__":
    main()
