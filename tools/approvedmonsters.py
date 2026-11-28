"""Clean the twelve approved Heavenly monster paintings (assets/tiles/approved_biomes/heavenly_monsters.webp).

The user-approved paintings (docs/APPROVED_BIOME_ART.md: 4 x 3 cells of 120 x 150, one per Heavenly family's first
variant) were keyed off a white background, but not all of it went: the white between raised arms, inside a bow or a
ring and between flame tendrils stayed opaque (a light box round the Many-Armed Executor, the archer, the soul and the
sovereign in play), every outline kept a 1 px white matte, and several cells hold slivers of their neighbours (a wing
tip, a trumpet bell, the tops of the next row's halos). This tool reads the untouched original from
assets/source/approved_biomes/heavenly_monsters.webp and writes the cleaned atlas, same size and cells:

1. near-white pixels joined to the see-through outside (or white pockets enclosed by the art) become transparent;
2. the white matte on what is left is un-mixed: an edge pixel lighter and greyer than the art just inside it gets the
   alpha that blending that art with white would need (dark outlines, gold and saturated edges are left alone);
3. shapes near the cell's border that are small beside the figure (slivers of neighbouring cells) and specks go.

    python tools/approvedmonsters.py              # source -> assets/tiles/approved_biomes/heavenly_monsters.webp
    python tools/approvedmonsters.py review DIR   # also a before/after sheet (dark, mid, magenta) in DIR
"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'source', 'approved_biomes', 'heavenly_monsters.webp')
OUT = os.path.join(ROOT, 'assets', 'tiles', 'approved_biomes', 'heavenly_monsters.webp')
CW, CH, COLS, ROWS = 120, 150, 4, 3        # src/gfx/approvedbiomeart.js MONSTER
WHITE, GREY = 232, 30                      # background: every channel >= WHITE, channels within GREY of each other
SEE = 24                                   # alpha below this is see-through (the outside)
POCKET = 8                                 # an enclosed white patch this big is background too (a highlight is smaller)
EDGE = 3                                   # px from the outside that the matte pass looks at
MARGIN, SLIVER = 4, 0.15                   # a shape within MARGIN px of the cell's border and < SLIVER x the figure: a neighbour's


def clean_cell(c):
    rgb = c[..., :3].astype(np.float32)
    a = c[..., 3].astype(np.float32)
    a[a < 16] = 0
    mn, mx = rgb.min(2), rgb.max(2)
    eight = np.ones((3, 3), bool)
    # 1. the white background: near-white joined to the outside, or a pocket of it
    white = (a >= SEE) & (mn >= WHITE) & (mx - mn <= GREY)
    lab, n = ndimage.label(white, eight)
    if n:
        near_out = ndimage.binary_dilation(a < SEE, eight)
        touch = np.unique(lab[near_out & white])
        size = np.bincount(lab.ravel(), minlength=n + 1)
        drop = np.zeros(n + 1, bool)
        drop[touch] = True
        drop[size >= POCKET] = True
        drop[0] = False
        bgcol = np.median(rgb[drop[lab]], axis=0) if drop[lab].any() else np.array([252, 250, 246], np.float32)
        a[drop[lab]] = 0
    else:
        bgcol = np.array([252, 250, 246], np.float32)
    # 2. un-mix the white matte on the edge: P = k F + (1 - k) W, F the art just inside, W the background colour
    out = a < SEE
    dist = ndimage.distance_transform_edt(~out)
    core = ~out & (dist > EDGE)
    if core.any():
        dcore, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
        F = rgb[iy, ix]
        v = bgcol - F
        vv = (v * v).sum(2)
        k = np.clip(((bgcol - rgb) * v).sum(2) / np.maximum(vv, 1), 0, 1)
        lum = (mx + mn) / 2
        flum = (F.max(2) + F.min(2)) / 2
        # the outer two px only, and only where the art inside is right there (a thin pale cape or feather has no
        # core of its own nearby: it is left as painted)
        edge = ~out & (dist <= 2) & (dcore <= EDGE + 1.5) & (mn >= 150) & (mx - mn <= 60) & (lum > flum + 20) & (vv >= 60 * 60)
        a = np.where(edge, a * k, a)
        rgb = np.where(edge[..., None], np.clip((rgb - (1 - k[..., None]) * bgcol) / np.maximum(k[..., None], 1e-3), 0, 255), rgb)
        a[a < 16] = 0
    # 3. slivers of the neighbouring cells, and specks: shapes of solid pixels (a soft bridge does not join a sliver to
    # the figure), each soft pixel going with the solid shape nearest it
    solid = a >= 128
    lab, n = ndimage.label(solid, eight)
    if n:
        size = np.bincount(lab.ravel(), minlength=n + 1); size[0] = 0
        main = size.max()
        drop = np.zeros(n + 1, bool)
        for i, sl in enumerate(ndimage.find_objects(lab)):
            y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
            border = y0 < MARGIN or x0 < MARGIN or y1 > c.shape[0] - MARGIN or x1 > c.shape[1] - MARGIN
            drop[i + 1] = size[i + 1] < 4 or (border and size[i + 1] < main * SLIVER)
        _, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
        a[drop[lab[iy, ix]]] = 0
        # faint pixels no longer next to anything solid go too
        a[(a < SEE) & ~ndimage.binary_dilation(a >= SEE, eight, iterations=2)] = 0
    rgb[a == 0] = 0
    return np.dstack([np.round(rgb), a]).astype(np.uint8)


def clean(sheet):
    s = np.asarray(sheet.convert('RGBA'))
    if s.shape[:2] != (CH * ROWS, CW * COLS):
        raise SystemExit('expected a %dx%d atlas, got %dx%d' % (CW * COLS, CH * ROWS, s.shape[1], s.shape[0]))
    out = np.zeros_like(s)
    for r in range(ROWS):
        for col in range(COLS):
            out[r * CH:(r + 1) * CH, col * CW:(col + 1) * CW] = clean_cell(s[r * CH:(r + 1) * CH, col * CW:(col + 1) * CW])
    return Image.fromarray(out)


def review(before, after, path):
    """Each cell before | after over dark, mid grey and magenta, 2x."""
    bgs = [(32, 32, 32), (122, 122, 122), (200, 30, 200)]
    tile_w, tile_h = CW * 2, CH * 2
    sheet = Image.new('RGB', (COLS * 2 * (tile_w + 4), ROWS * len(bgs) * (tile_h + 4)), (0, 0, 0))
    for k in range(ROWS * COLS):
        r, col = divmod(k, COLS)
        for j, im in enumerate((before, after)):
            cell = im.crop((col * CW, r * CH, (col + 1) * CW, (r + 1) * CH)).resize((tile_w, tile_h), Image.NEAREST)
            for b, bg in enumerate(bgs):
                t = Image.new('RGBA', cell.size, bg + (255,)); t.alpha_composite(cell)
                sheet.paste(t.convert('RGB'), ((col * 2 + j) * (tile_w + 4), (r * len(bgs) + b) * (tile_h + 4)))
    sheet.save(path)
    print('review ->', path)


def main():
    before = Image.open(SRC).convert('RGBA')
    after = clean(before)
    after.save(OUT, 'WEBP', quality=90, method=6)   # lossy, alpha lossless, like the other approved atlases
    print('%s -> %s (%d KB)' % (os.path.relpath(SRC, ROOT), os.path.relpath(OUT, ROOT), os.path.getsize(OUT) // 1024))
    if len(sys.argv) > 2 and sys.argv[1] == 'review':
        os.makedirs(sys.argv[2], exist_ok=True)
        review(before, Image.open(OUT).convert('RGBA'), os.path.join(sys.argv[2], 'heavenly_monsters_review.png'))


if __name__ == '__main__':
    main()
