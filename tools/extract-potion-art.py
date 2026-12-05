#!/usr/bin/env python3
"""Extract and validate the 20-rank potion artwork atlas into compact alpha PNGs."""
from __future__ import annotations

import json
from collections import deque
from pathlib import Path
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
SHEET_DIR = ROOT / 'assets/ui/potions/sheets'
OUT_DIR = ROOT / 'assets/ui/potions'
KINDS = ('hp', 'mp', 'rejuv', 'fury')
OUTPUT = 96
MAX_CONTENT = 82


def clean_cell(cell: Image.Image) -> Image.Image:
    """Drop isolated generation specks while retaining smooth alpha on main artwork."""
    cell = cell.convert('RGBA')
    alpha = cell.getchannel('A')
    small_size = (max(1, cell.width // 4), max(1, cell.height // 4))
    small = alpha.resize(small_size, Image.Resampling.NEAREST)
    values = bytearray(255 if value >= 20 else 0 for value in small.getdata())
    width, height = small_size
    seen = bytearray(width * height)
    retained = bytearray(width * height)
    for start, value in enumerate(values):
        if not value or seen[start]:
            continue
        queue = deque([start])
        seen[start] = 1
        component = []
        while queue:
            index = queue.popleft()
            component.append(index)
            x, y = index % width, index // width
            for ny in range(max(0, y - 1), min(height, y + 2)):
                row = ny * width
                for nx in range(max(0, x - 1), min(width, x + 2)):
                    nxt = row + nx
                    if values[nxt] and not seen[nxt]:
                        seen[nxt] = 1
                        queue.append(nxt)
        if len(component) >= 4:
            for index in component:
                retained[index] = 255
    mask = Image.frombytes('L', small_size, bytes(retained)).resize(cell.size, Image.Resampling.NEAREST)
    cell.putalpha(ImageChops.multiply(alpha, mask))
    return cell


def extract(source: Path, index: int, destination: Path) -> None:
    sheet = Image.open(source).convert('RGBA')
    if sheet.width < 3 or sheet.height < 3:
        raise ValueError(f'Invalid 3x3 sheet: {source}')
    col, row = index % 3, index // 3
    x0, x1 = round(col * sheet.width / 3), round((col + 1) * sheet.width / 3)
    y0, y1 = round(row * sheet.height / 3), round((row + 1) * sheet.height / 3)
    cell = clean_cell(sheet.crop((x0, y0, x1, y1)))
    bbox = cell.getchannel('A').getbbox()
    if not bbox:
        raise ValueError(f'Empty transparent cell {index + 1} in {source}')
    art = cell.crop(bbox)
    scale = min(MAX_CONTENT / art.width, MAX_CONTENT / art.height)
    art = art.resize((max(1, round(art.width * scale)), max(1, round(art.height * scale))), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (OUTPUT, OUTPUT), (0, 0, 0, 0))
    canvas.alpha_composite(art, ((OUTPUT - art.width) // 2, (OUTPUT - art.height) // 2))
    destination.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(destination, 'PNG', optimize=True)
    alpha = canvas.getchannel('A')
    bounds = alpha.getbbox()
    if not bounds or min(bounds[0], bounds[1], OUTPUT - bounds[2], OUTPUT - bounds[3]) < 5:
        raise ValueError(f'Extracted art lacks safe transparent margin: {destination}')


def main() -> None:
    records = []
    for kind in KINDS:
        for rank in range(1, 10):
            source = SHEET_DIR / f'{kind}-ranks-01-09.png'
            extract(source, rank - 1, OUT_DIR / kind / f'rank-{rank:02}.png')
        for rank in range(10, 19):
            source = SHEET_DIR / f'{kind}-ranks-10-18.png'
            extract(source, rank - 10, OUT_DIR / kind / f'rank-{rank:02}.png')
        premium = SHEET_DIR / f'{kind}-ranks-19-20.png'
        extract(premium, 6, OUT_DIR / kind / 'rank-19.png')
        extract(premium, 7, OUT_DIR / kind / 'rank-20.png')
        for rank in range(1, 21):
            path = OUT_DIR / kind / f'rank-{rank:02}.png'
            image = Image.open(path).convert('RGBA')
            if image.size != (OUTPUT, OUTPUT) or image.getchannel('A').getextrema()[0] != 0:
                raise ValueError(f'Bad canvas or missing transparent background: {path}')
            records.append({
                'id': f'potion:{kind}:rank-{rank:02}', 'kind': kind, 'rank': rank,
                'path': path.relative_to(ROOT).as_posix(), 'width': OUTPUT, 'height': OUTPUT,
                'alpha': True, 'source': 'original-generated',
                'sheet': f'assets/ui/potions/sheets/{kind}-ranks-{("01-09" if rank <= 9 else "10-18" if rank <= 18 else "19-20")}.png',
                'cell': (rank - 1 if rank <= 9 else rank - 10 if rank <= 18 else rank - 13),
            })
    manifest = {
        'version': 1, 'artDirection': 'painterly dark fantasy, distinct color family per potion type',
        'sourceSheets': sorted(p.name for p in SHEET_DIR.glob('*.png')),
        'assets': records,
    }
    (OUT_DIR / 'artwork-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(f'Validated and extracted {len(records)} transparent rank icons.')


if __name__ == '__main__':
    main()
