"""High-resolution hero art (Settings > High-resolution player sprites) and Magitek Collection 03.

  python tools/hiresgear.py <dir> [<dir> ...]   # dirs holding the artwork zips (searched recursively)
  python tools/nocturnegear.py build            # then, after importing Magitek: the low-res atlases and gear.json

Reads the same artwork the low-res frames were cut from (ZIPS; the Monk's, Rogue's and Ninja's from assets/martialarts/
and assets/newhelms/) and writes, aligned with them:
  assets/sprites/gear/<class>/hd/NN.webp          one 512x768 frame per armor (HD x the 128x192 frame, smooth, soft edges)
  assets/sprites/gear/helmets[_martial]/atlas_hd.webp   the helmet atlas's cells, not made pixel art
  assets/sprites/select/hd/<class>.webp           the class-select portrait (armor 1)
  assets/source/gear_nocturne/<class>/armor_27..34_*_c03*.png   Magitek's low-res natives
Each armor's low-res frame is recomputed on the way and compared with the saved native, which checks the alignment.
"""
import io
import json
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import martialgear as mg  # noqa: E402
import martialhelms as mh  # noqa: E402
import nocturnegear as ng  # noqa: E402

HD, FW, FH = ng.HD, ng.FW, ng.FH
ZIPS = {
    'gn': 'Grim_Nocturne_All_16_Classes_Artwork.zip', 'add': 'VELSCOUR_96_Additional_Armor_Source_Artwork.zip',
    'c02': 'VELSCOUR_Collection_02_96_Armor_Source_Artwork.zip', 'c03': 'VELSCOUR_Magitek_128_Armor_Source_Artwork.zip',
    'c04': 'VELSCOUR_Nocturne_Collection_04_128_Armor_Source_Artwork.zip', 'h1': 'VELSCOUR_All_16_Classes_80_Enclosed_Helmets.zip',
    'h2': 'VELSCOUR_Helmet_Set_02_All_80_Artwork.zip', 'h3': 'VELSCOUR_Helmet_Set_03_All_80_Artwork.zip',
}


def find_zips(roots):
    out = {}
    for k, n in ZIPS.items():
        hit = next((p for r in roots for p in sorted(Path(r).rglob(n))), None)
        if not hit:
            sys.exit(n + ' not found')
        out[k] = str(hit)
    return out


def sources(cls):
    """[(id, native name, zip key or None, path in the zip / on disk)] for every armor of a class."""
    if cls in mg.CLASSES:
        return [(i, f'armor_{i:02d}_{r}_c05_{n:02d}', None, str(mg.ART / cls / f'{cls}_{r}_{n:02d}.png')) for i, r, n in mg.layout()]
    out = []
    for k, r in enumerate(ng.RARITIES):
        out.append((2 * k + 1, f'armor_{2 * k + 1:02d}_{r}', 'gn', f'{cls}/{cls}_{r}.png'))
        out.append((2 * k + 2, f'armor_{2 * k + 2:02d}_{r}_additional', 'add', f'artwork/{cls}/{cls}_additional_{r}.png'))
    for first, slots, z in ((13, ng.C02, 'c02'), (19, ng.C04, 'c04'), (27, ng.C03, 'c03')):
        out += [(first + k, f'armor_{first + k:02d}_{name}', z, f'artwork/{cls}/{cls}_{slot}.png') for k, (slot, name) in enumerate(slots)]
    return out


def smooth(a, w, h):
    """Premultiplied Lanczos resample of float RGBA to w x h -> uint8 RGBA with soft edges."""
    p = a.copy()
    p[..., :3] *= p[..., 3:4]
    s = np.clip(np.stack([np.array(Image.fromarray(p[..., i]).resize((w, h), Image.LANCZOS)) for i in range(4)], -1), 0, 1)
    s[..., :3] = np.clip(s[..., :3] / np.maximum(s[..., 3:4], 1e-4), 0, 1)
    s[s[..., 3] < 0.04] = 0
    return (s * 255 + .5).astype(np.uint8)


def paste(size, im, x, y):
    out = Image.new('RGBA', size)
    out.paste(Image.fromarray(im), (x, y))
    return out


def load(data):
    return np.array(Image.open(io.BytesIO(data)).convert('RGBA')).astype(np.float32) / 255


def one_class(args):
    cls, zips = args
    zf = {k: zipfile.ZipFile(zips[k]) for k in ('gn', 'add', 'c02', 'c03', 'c04')}
    src, od, log, ref, n = ng.SRC / cls, ng.OUT / cls / 'hd', [], None, 0
    od.mkdir(parents=True, exist_ok=True)
    for i, name, z, path in sorted(sources(cls)):
        data = zf[z].read(next(x for x in zf[z].namelist() if x == path or x.endswith('/' + path))) if z else Path(path).read_bytes()
        saved = src / (name + '.png')
        old = ng.rgba(saved) if saved.exists() else None
        if ref is None:
            f, fit = ng.native(io.BytesIO(data), ng.head_cx(old), fit=True)
            ref = old
        else:
            f, fit = ng.native(io.BytesIO(data), ref=ref, fit=True)
        if old is None or z == 'c03':
            Image.fromarray(f).save(saved)
        else:
            bad = int(((old[..., 3] > 0) != (f[..., 3] > 0)).sum())
            if bad:
                log.append(f'{cls} {name}: silhouette differs from the saved native by {bad} px')
        k, ox, oy = fit
        a = load(data)
        h, w = a.shape[:2]
        s = smooth(a, max(1, round(w * k)) * HD, max(1, round(h * k)) * HD)  # the native's resample grid, HD x finer
        frame = paste((FW * HD, FH * HD), s, ox * HD, oy * HD)
        frame.save(od / f'{i:02d}.webp', quality=88, alpha_quality=95, method=6)
        n += 1
        if i == 1:
            sel = ng.ROOT / 'assets/sprites/select/hd'
            sel.mkdir(parents=True, exist_ok=True)
            frame.crop(frame.getbbox()).save(sel / f'{cls}.webp', quality=90, alpha_quality=95, method=6)
    return f'{cls}: {n} armors', log


def helmets(zips):
    found = {}
    for k in ('h1', 'h2', 'h3'):
        zf = zipfile.ZipFile(zips[k])
        for n in zf.namelist():
            m = re.search(r'classes/([a-z_]+)/sources/([a-z_]+)_helmet_((?:set0[0-9]_)?[a-z]+)[.]png$', n)
            if m and m.group(1) == m.group(2):
                found[(m.group(1), m.group(3))] = (zf, n)
    C, keys, P = ng.CELL * HD, [key + r for key, rars in ng.HELM_SETS for r in rars], ng.PIX
    atlas = Image.new('RGBA', (C * len(ng.CLASSES), C * len(keys)))
    for ci, c in enumerate(ng.CLASSES):  # nocturnegear.do_hires's boxes, without the pixel-art step
        d, (kx, ky) = ng.SRC / c, ng.HELM_SCALE[c]
        ax = int(round(ng.head_cx(ng.rgba(d / 'armor_01_common.png')))) - ng.PIN[0]
        for row, key in enumerate(keys):
            zf, n = found[(c, key)]
            a = load(zf.read(n))
            ys, xs = np.nonzero(a[..., 3] > 0.5)
            a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            ys, xs = np.nonzero(ng.rgba(d / f'helmet_{key}.png')[..., 3])
            by = ys.max() + 1
            x0, x1 = (ax + (xs.min() - ax) * kx) * P, (ax + (xs.max() + 1 - ax) * kx) * P
            y0 = (by + (ys.min() - by) * ky) * P
            x0, y0, w, h = round(x0), round(y0), round(x1 - x0), by * P - round(y0)
            u = HD // P
            atlas.paste(paste((C, C), smooth(a, int(w * u), int(h * u)), int(x0 * u), int(y0 * u)), (ci * C, row * C))
    atlas.save(ng.OUT / 'helmets/atlas_hd.webp', quality=90, alpha_quality=95, method=6)
    plan = [(r, n) for r in ng.RARITIES for n in range(1, 9)]
    armor_of = {(r, n): i for i, r, n in mg.layout()}
    atlas = Image.new('RGBA', (C * len(mh.CLASSES), C * len(plan)))
    for ci, c in enumerate(mh.CLASSES):
        fits, heads = mh.armor_fits(c, False), json.loads((ng.OUT / c / 'gear.json').read_text())['armor']['head']
        for row, (r, n) in enumerate(plan):
            i = armor_of[(r, n)]
            (k, ox, oy), (hx, hy) = fits[i], heads[i - 1]
            a = load((mh.NEW / c / f'{c}_helmet_{r}_{n:02d}_layer.png').read_bytes())
            h, w = a.shape[:2]
            s = smooth(a, max(1, round(w * k)) * HD, max(1, round(h * k)) * HD)
            atlas.paste(paste((C, C), s, (ox - hx - mh.PIN[0]) * HD, (oy - hy - mh.PIN[1]) * HD), (ci * C, row * C))
    atlas.save(ng.OUT / 'helmets_martial/atlas_hd.webp', quality=90, alpha_quality=95, method=6)
    return 'helmets', []


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    zips = find_zips(sys.argv[1:])
    with ProcessPoolExecutor(8) as ex:
        jobs = [ex.submit(helmets, zips)] + [ex.submit(one_class, (c, zips)) for c in ng.CLASSES + mg.CLASSES]
        for j in jobs:
            name, log = j.result()
            print('done', name, *log, sep='\n  ', flush=True)
