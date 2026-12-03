#!/usr/bin/env python3
"""Extract 3x3 equipment sheets rendered on a solid green key background.

The source image is preserved; each cell is keyed independently so green
details inside an item are retained unless they connect to the cell edge.
Outputs are normalized 128x128 RGBA PNGs plus an inspection contact sheet.
"""
from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
import json

import numpy as np
from PIL import Image, ImageDraw


def thirds(length: int) -> list[tuple[int, int]]:
    return [(round(i * length / 3), round((i + 1) * length / 3)) for i in range(3)]


def connected_key_mask(rgb: np.ndarray, background: tuple[int, int, int]) -> tuple[np.ndarray, np.ndarray]:
    """Return keyed pixels and feathered alpha, including green spill joined to the frame."""
    h, w = rgb.shape[:2]
    bg = np.array(background, dtype=np.float32)
    distance = np.linalg.norm(rgb.astype(np.float32) - bg.reshape(1, 1, 3), axis=2)
    # Match the sampled green directly rather than relying on channel ratios:
    # antialiased pixels where green mixes with pale metal no longer slip
    # through, and enclosed holes remain transparent.
    key_radius = 180.0
    exact_key = distance < key_radius
    green_dominant = (rgb[:, :, 1] > rgb[:, :, 0] * 1.08 + 8) & (rgb[:, :, 1] > rgb[:, :, 2] * 1.08 + 8) & (rgb[:, :, 1] > 28)
    candidate = exact_key | green_dominant
    # A chroma spill shadow can be darker than the key radius, but it remains
    # color-connected to the outer backing. Flood only from cell edges so real
    # isolated green gemstones inside the equipment are preserved.
    background_connected = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        if candidate[0, x]: background_connected[0, x] = True; queue.append((0, x))
        if candidate[h - 1, x] and not background_connected[h - 1, x]: background_connected[h - 1, x] = True; queue.append((h - 1, x))
    for y in range(h):
        if candidate[y, 0] and not background_connected[y, 0]: background_connected[y, 0] = True; queue.append((y, 0))
        if candidate[y, w - 1] and not background_connected[y, w - 1]: background_connected[y, w - 1] = True; queue.append((y, w - 1))
    while queue:
        y, x = queue.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and candidate[ny, nx] and not background_connected[ny, nx]:
                background_connected[ny, nx] = True
                queue.append((ny, nx))
    # Tiny exact-color islands are backing holes, but preserve isolated softer
    # green insets that are not connected to the outer key field.
    connected = background_connected | (distance < 8.0)
    alpha = np.ones((h, w), dtype=np.float32)
    # Anti-aliased edge pixels approach the key color. Feather those pixels and
    # recover their foreground color below to prevent a green fringe.
    alpha[connected] = np.clip(distance[connected] / key_radius, 0.0, 1.0)
    # Suppress residual key-colored noise at the fringe while retaining the
    # anti-aliased silhouette and correctly unmixing it below.
    alpha[alpha < 0.15] = 0.0
    return connected, np.rint(alpha * 255).astype(np.uint8)


def despill(rgb: np.ndarray, alpha: np.ndarray, background: tuple[int, int, int], key_mask: np.ndarray) -> np.ndarray:
    a = alpha.astype(np.float32)[:, :, None] / 255.0
    bg = np.array(background, dtype=np.float32).reshape(1, 1, 3)
    src = rgb.astype(np.float32)
    # Recover foreground color from the original edge composite, avoiding a
    # green fringe against dark inventory backgrounds.
    safe = np.maximum(a, 0.12)
    out = np.clip((src - bg * (1.0 - a)) / safe, 0, 255)
    # Remove remaining green only where the pixel was connected to the key
    # background. Isolated green insets within the actual item remain intact.
    spill = np.maximum(0.0, out[:, :, 1] - np.maximum(out[:, :, 0], out[:, :, 2]))
    spill_weight = key_mask.astype(np.float32)
    out[:, :, 1] = np.maximum(0.0, out[:, :, 1] - spill * spill_weight)
    out[alpha == 0] = 0
    return np.rint(out).astype(np.uint8)


def process(source: Path, output: Path, category: str, theme: str, preview: Path, requested_variant: int, minimum_source_margin: float = 0.025) -> list[dict]:
    source_image = Image.open(source).convert('RGBA')
    source_alpha = np.asarray(source_image.getchannel('A'))
    has_native_alpha = int(source_alpha.min()) < 250 and float(np.mean(source_alpha < 12)) >= 0.05
    sheet = source_image.convert('RGB')
    w, h = sheet.size
    xs, ys = thirds(w), thirds(h)
    full = np.asarray(sheet)
    if has_native_alpha and minimum_source_margin > 0.025:
        for row in range(3):
            for col in range(3):
                x0, x1 = xs[col]; y0, y1 = ys[row]
                cell_alpha = source_alpha[y0:y1, x0:x1]
                yy, xx = np.where(cell_alpha > 12)
                if len(xx) == 0:
                    raise ValueError(f'{category} cell {row*3+col+1} is empty after alpha validation')
                clearance = min(int(xx.min()), int(yy.min()), cell_alpha.shape[1]-int(xx.max()+1), cell_alpha.shape[0]-int(yy.max()+1))
                if clearance < min(cell_alpha.shape) * minimum_source_margin:
                    ratio = clearance / min(cell_alpha.shape)
                    raise ValueError(f'{category} cell {row*3+col+1} has only {clearance}px boundary clearance ({ratio:.1%}); minimum is {minimum_source_margin:.0%}')
    records = []
    preview_tiles: list[Image.Image] = []
    for row in range(3):
        for col in range(3):
            x0, x1 = xs[col]; y0, y1 = ys[row]
            cell = full[y0:y1, x0:x1].copy()
            ch, cw = cell.shape[:2]
            # The generated flat green is sampled from several cell corners.
            corners = np.concatenate((cell[:16, :16].reshape(-1, 3), cell[:16, -16:].reshape(-1, 3), cell[-16:, :16].reshape(-1, 3), cell[-16:, -16:].reshape(-1, 3)))
            bg = tuple(int(v) for v in np.median(corners, axis=0))
            if has_native_alpha:
                rgba = source_image.crop((x0, y0, x1, y1))
                alpha = np.asarray(rgba.getchannel('A'))
            else:
                connected, alpha = connected_key_mask(cell, bg)
                fg = despill(cell, alpha, bg, connected)
                rgba = Image.fromarray(np.dstack((fg, alpha)), 'RGBA')
            visible = alpha > 12
            yy, xx = np.where(visible)
            if len(xx) == 0:
                raise ValueError(f'{category} cell {row*3+col+1} is empty after keying')
            bounds = [int(xx.min()), int(yy.min()), int(xx.max() + 1), int(yy.max() + 1)]
            clearance = min(bounds[0], bounds[1], cw - bounds[2], ch - bounds[3])
            if clearance < min(cw, ch) * minimum_source_margin:
                raise ValueError(f'{category} cell {row*3+col+1} has only {clearance}px boundary clearance ({clearance / min(cw, ch):.1%}); minimum is {minimum_source_margin:.0%}')
            cropped = rgba.crop(bounds)
            # Keep at least 15% transparent margin around the visible art on
            # every side of the standardized 128px canvas (88px max span).
            max_dim = 88
            scale = min(max_dim / cropped.width, max_dim / cropped.height, 1.0)
            out_size = (max(1, round(cropped.width * scale)), max(1, round(cropped.height * scale)))
            cropped = cropped.resize(out_size, Image.Resampling.LANCZOS)
            canvas = Image.new('RGBA', (128, 128), (0, 0, 0, 0))
            canvas.alpha_composite(cropped, ((128 - out_size[0]) // 2, (128 - out_size[1]) // 2))
            material_grade = None if category == 'trinket' else row*3+col
            variant = requested_variant if category != 'trinket' else row*3+col+1
            asset_path = output / f'{category}_grade_{row*3+col:02d}_v{variant}.png'
            asset_path.parent.mkdir(parents=True, exist_ok=True)
            canvas.save(asset_path, 'PNG', optimize=True)
            pix = np.asarray(canvas)
            opaque = pix[:, :, 3] > 0
            ay, ax = np.where(opaque)
            final_bounds = [int(ax.min()), int(ay.min()), int(ax.max()+1), int(ay.max()+1)]
            edge_alpha = max(int(pix[0, :, 3].max()), int(pix[-1, :, 3].max()), int(pix[:, 0, 3].max()), int(pix[:, -1, 3].max()))
            final_clearance = min(final_bounds[0], final_bounds[1], 127-final_bounds[2]+1, 127-final_bounds[3]+1)
            if edge_alpha != 0 or final_clearance < 19:
                raise ValueError(f'{asset_path}: output edge/padding validation failed')
            artwork_id = f'equipment:trinket:{theme}:v{variant}' if category == 'trinket' else f'equipment:{category}:{theme}:material-{material_grade}:v{variant}'
            rec = {
                'cell': row*3+col+1, 'materialGrade': material_grade,
                'id': artwork_id,
                'path': str(asset_path).replace('\\', '/'), 'dimensions': [128, 128],
                'sourceBounds': bounds, 'sourceCell': [x0, y0, x1, y1],
                'sourceCellSize': [cw, ch], 'sourceBoundaryClearancePx': clearance,
                'outputBounds': final_bounds, 'outputAlphaEdgeMax': edge_alpha,
                'outputBoundaryClearancePx': final_clearance,
                'alphaPixels': int(opaque.sum()), 'sourceKeyColor': list(bg),
            }
            records.append(rec)
            tile = Image.new('RGBA', (256, 256), (20, 17, 16, 255))
            resized = canvas.resize((256, 256), Image.Resampling.NEAREST)
            tile.alpha_composite(resized)
            preview_tiles.append(tile)
    contact = Image.new('RGBA', (768, 768), (35, 30, 28, 255))
    for i, tile in enumerate(preview_tiles): contact.alpha_composite(tile, ((i % 3) * 256, (i // 3) * 256))
    preview.parent.mkdir(parents=True, exist_ok=True)
    contact.convert('RGB').save(preview, 'PNG', optimize=True)
    return records


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--source', type=Path, required=True)
    ap.add_argument('--output', type=Path, required=True)
    ap.add_argument('--category', required=True, choices=['shoulders','bracers','belt','cloak','trinket'])
    ap.add_argument('--theme', default='universal')
    ap.add_argument('--variant', type=int, default=1)
    ap.add_argument('--minimum-source-margin', type=float, default=0.025)
    ap.add_argument('--preview', type=Path, required=True)
    ap.add_argument('--metadata', type=Path)
    args = ap.parse_args()
    if not 1 <= args.variant <= 18:
        raise SystemExit('--variant must be between 1 and 18')
    if not 0 <= args.minimum_source_margin < 0.5:
        raise SystemExit('--minimum-source-margin must be between 0 and 0.5')
    records = process(args.source, args.output, args.category, args.theme, args.preview, args.variant, args.minimum_source_margin)
    result = {'source': str(args.source), 'output': str(args.output), 'source_dimensions': list(Image.open(args.source).size), 'icons': records}
    serialized = json.dumps(result, indent=2)
    if args.metadata:
        args.metadata.parent.mkdir(parents=True, exist_ok=True)
        args.metadata.write_text(serialized + '\n', encoding='utf-8')
    print(serialized)


if __name__ == '__main__':
    main()
