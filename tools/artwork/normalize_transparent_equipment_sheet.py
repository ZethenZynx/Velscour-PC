#!/usr/bin/env python3
"""Fit each complete isolated RGBA icon inside its 3x3 cell with safe padding."""
from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def strip_isolated_dust(cell: Image.Image) -> Image.Image:
    pixels = np.asarray(cell).copy()
    visible = pixels[:, :, 3] > 12
    seen = np.zeros(visible.shape, dtype=bool)
    components: list[list[tuple[int, int]]] = []
    for y, x in zip(*np.nonzero(visible)):
        if seen[y, x]:
            continue
        queue = deque([(int(y), int(x))])
        seen[y, x] = True
        component = []
        while queue:
            cy, cx = queue.popleft()
            component.append((cy, cx))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < visible.shape[0] and 0 <= nx < visible.shape[1] and visible[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        queue.append((ny, nx))
        components.append(component)
    if not components:
        raise ValueError('Empty transparent sprite cell')
    largest = max(map(len, components))
    keep = np.zeros(visible.shape, dtype=bool)
    # Remove tiny detached flakes from sheet-generation artifacts while keeping
    # substantial independent parts such as paired bracer straps or gems.
    minimum_component = max(32, int(largest * 0.025))
    for component in components:
        if len(component) >= minimum_component or len(components) == 1:
            ys, xs = zip(*component)
            keep[list(ys), list(xs)] = True
    pixels[~keep, 3] = 0
    pixels[~keep, :3] = 0
    return Image.fromarray(pixels, 'RGBA')


def normalize(source: Path, output: Path, padding: float = 0.18) -> None:
    image = Image.open(source).convert('RGBA')
    w, h = image.size
    xs = [(round(i*w/3), round((i+1)*w/3)) for i in range(3)]
    ys = [(round(i*h/3), round((i+1)*h/3)) for i in range(3)]
    sheet = Image.new('RGBA', image.size, (0, 0, 0, 0))
    for row, (y0, y1) in enumerate(ys):
        for col, (x0, x1) in enumerate(xs):
            cell = strip_isolated_dust(image.crop((x0, y0, x1, y1)))
            visible = cell.getchannel('A').point(lambda alpha: 255 if alpha > 12 else 0)
            bounds = visible.getbbox()
            if not bounds:
                raise ValueError(f'Cell {row*3+col+1} is empty')
            crop = cell.crop(bounds)
            cw, ch = cell.size
            maxw, maxh = int(cw*(1-2*padding)), int(ch*(1-2*padding))
            scale = min(maxw/crop.width, maxh/crop.height, 1.0)
            size = (max(1, round(crop.width*scale)), max(1, round(crop.height*scale)))
            item = crop.resize(size, Image.Resampling.LANCZOS)
            inset = Image.new('RGBA', cell.size, (0, 0, 0, 0))
            inset.alpha_composite(item, ((cw-size[0])//2, (ch-size[1])//2))
            sheet.alpha_composite(inset, (x0, y0))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output, 'PNG', optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--padding', type=float, default=0.18)
    args = parser.parse_args()
    if not 0.15 <= args.padding < 0.4:
        raise SystemExit('--padding must be between 0.15 and 0.4')
    normalize(args.source, args.output, args.padding)
    print(f'Normalized all nine icons with {args.padding:.0%} transparent margins: {args.output}')


if __name__ == '__main__':
    main()
