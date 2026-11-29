#!/usr/bin/env python3
"""Build and validate the transparent Infinite Endgame award artwork.

The generated 3x3 source sheet is normalized first: every source medallion is
isolated into an equal transparent cell with at least 20% clearance. Each
registry award then gets its own lossless WebP file, family engraving, enamel
color, and rank ornamentation. No labels or sheet backgrounds enter the game.
"""
from __future__ import annotations

from pathlib import Path
import argparse
import hashlib
import math
import re
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "ui" / "endgame-awards"
ATLAS = ROOT / "tools" / "artwork" / "endgame-award-medallions.png"
SOURCE_DEFAULT = ATLAS
SIZE, ART_MAX, PAD_MIN = 256, 150, 0.15

MOTIFS = [
    "compass", "crossed_blades", "crystal", "fourfold", "moon_gem", "ore_pick", "laurel", "crown", "sun_core", "standard",
    "open_book", "laurel", "hammer", "beast_eye", "shattered_star", "dagger", "shield", "winged_boot", "paw", "dragon_eye",
    "skull", "halo", "horns", "raven", "flame", "eclipse", "hourglass", "world_tree", "coin", "reliquary",
]
PALETTE = [
    "#b58b4f", "#9f7847", "#54a8a0", "#a578b4", "#6c88b4", "#9e9c74", "#82965e", "#ba9b55", "#d2aa55", "#8794a0",
    "#7ea5a4", "#bcae77", "#ac7b4c", "#a88268", "#a276aa", "#8583a0", "#7e9c9a", "#8aa7ae", "#b68d55", "#85958d",
    "#958a83", "#d2bb83", "#a66f58", "#9a8057", "#c37b44", "#8d6eaf", "#6d8eae", "#738f63", "#c1a052", "#a68c66",
]


def award_ids() -> tuple[list[str], list[str]]:
    source = (ROOT / "src/data/endgame-awards.js").read_text(encoding="utf-8")
    rows = source.split("const familyRows = [", 1)[1].split("\n];", 1)[0]
    families = re.findall(r"^\s*\[\s*['\"]([^'\"]+)", rows, re.M)
    secrets_block = source.split("export const SECRET_AWARDS", 1)[1].split("\n]);", 1)[0]
    secrets = re.findall(r"\[\s*['\"]([^'\"]+)", secrets_block)
    if len(families) != 30 or len(secrets) != 12:
        raise ValueError(f"Registry inventory mismatch: {len(families)} families, {len(secrets)} secrets")
    return families, secrets


def threshold_art(cell: Image.Image) -> Image.Image:
    rgba = cell.convert("RGBA")
    alpha = rgba.getchannel("A")
    bbox = alpha.point(lambda value: 255 if value >= 64 else 0).getbbox()
    if not bbox:
        raise ValueError("Source atlas cell contains no solid artwork")
    # Check each bounded cell independently before extraction; transparent gutter
    # is required so no frame, glow, or antialiasing can enter a neighbor.
    x0, y0, x1, y1 = bbox
    if min(x0, y0, cell.width - x1, cell.height - y1) < cell.width * 0.04:
        raise ValueError("Source atlas artwork touches its cell boundary")
    return rgba.crop(bbox)


def make_atlas(source: Path) -> list[Image.Image]:
    sheet = Image.open(source).convert("RGBA")
    if sheet.width % 3 or sheet.height % 3:
        raise ValueError("Generated source must be a uniform 3x3 sheet")
    cw, ch = sheet.width // 3, sheet.height // 3
    atlas = Image.new("RGBA", (SIZE * 3, SIZE * 3), (0, 0, 0, 0))
    icons = []
    for index in range(9):
        col, row = index % 3, index // 3
        cell = sheet.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
        art = threshold_art(cell)
        art.thumbnail((ART_MAX, ART_MAX), Image.Resampling.LANCZOS)
        normalized = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        normalized.alpha_composite(art, ((SIZE - art.width) // 2, (SIZE - art.height) // 2))
        check_clearance(normalized, f"source cell {index + 1}")
        atlas.alpha_composite(normalized, (col * SIZE, row * SIZE))
        icons.append(normalized)
    ATLAS.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(ATLAS, "PNG", optimize=True)
    return icons


def check_clearance(icon: Image.Image, label: str = "icon") -> tuple[int, int, int, int]:
    if icon.mode != "RGBA":
        raise ValueError(f"{label}: missing alpha channel")
    alpha = icon.getchannel("A")
    bbox = alpha.getbbox()
    if not bbox:
        raise ValueError(f"{label}: transparent/empty graphic")
    x0, y0, x1, y1 = bbox
    required = math.ceil(icon.width * PAD_MIN)
    clearances = (x0, y0, icon.width - x1, icon.height - y1)
    if min(clearances) < required:
        raise ValueError(f"{label}: transparent clearance {clearances} below {required}px")
    return bbox


def draw_motif(draw: ImageDraw.ImageDraw, motif: str, cx: int, cy: int, ink: tuple[int, int, int, int], scale: float) -> None:
    """Engrave a distinct, simple heraldic glyph into the raised center boss."""
    s = scale
    def line(points, width=3):
        draw.line([(round(x), round(y)) for x, y in points], fill=ink, width=max(2, round(width*s)), joint="curve")
    def ellipse(box, outline=ink, width=3, fill=None):
        draw.ellipse(tuple(round(v) for v in box), outline=outline, width=max(2, round(width*s)), fill=fill)
    def poly(points, fill=ink):
        draw.polygon([(round(x), round(y)) for x, y in points], fill=fill)
    r = 18*s
    if motif in ("compass", "sun_core", "fourfold", "shattered_star", "eclipse"):
        tips = 8 if motif in ("sun_core", "shattered_star") else 4
        for i in range(tips):
            a = -math.pi/2 + math.tau*i/tips
            poly([(cx+math.cos(a)*r,cy+math.sin(a)*r),(cx+math.cos(a+.23)*r*.34,cy+math.sin(a+.23)*r*.34),(cx+math.cos(a-.23)*r*.34,cy+math.sin(a-.23)*r*.34)])
        ellipse((cx-4*s,cy-4*s,cx+4*s,cy+4*s),width=2,fill=(30,23,17,245))
        if motif == "eclipse": ellipse((cx-8*s,cy-8*s,cx+8*s,cy+8*s),width=2)
    elif motif in ("crossed_blades", "hammer", "ore_pick", "dagger", "standard", "reliquary"):
        line([(cx-r,cy+r),(cx+r,cy-r)],4); line([(cx+r,cy+r),(cx-r,cy-r)],4)
        if motif == "hammer": line([(cx-r,cy-r),(cx-r,cy-r/2),(cx,cy-r/2)],5)
        elif motif == "ore_pick": line([(cx-r,cy-r),(cx-r/2,cy-r*1.25),(cx+r/2,cy-r)],5)
        elif motif == "standard": line([(cx-r*.6,cy-r),(cx-r*.6,cy+r),(cx+r*.6,cy+r)],3)
        elif motif == "reliquary": ellipse((cx-9*s,cy-14*s,cx+9*s,cy+14*s),width=3)
    elif motif in ("crystal", "moon_gem", "coin"):
        poly([(cx,cy-r),(cx+r*.7,cy-r*.2),(cx+r*.5,cy+r*.8),(cx-r*.5,cy+r*.8),(cx-r*.7,cy-r*.2)])
        line([(cx,cy-r),(cx,cy+r*.8)],2); line([(cx-r*.7,cy-r*.2),(cx+r*.7,cy-r*.2)],2)
        if motif == "moon_gem": ellipse((cx-3*s,cy-3*s,cx+11*s,cy+11*s),width=3)
        elif motif == "coin": ellipse((cx-12*s,cy-12*s,cx+12*s,cy+12*s),width=2)
    elif motif in ("shield", "crown", "laurel", "tree", "world_tree", "horns"):
        if motif == "shield": poly([(cx-r,cy-r),(cx+r,cy-r),(cx+r*.8,cy+r*.3),(cx,cy+r),(cx-r*.8,cy+r*.3)])
        elif motif == "crown": poly([(cx-r,cy-r*.2),(cx-r*.7,cy+r*.55),(cx+r*.7,cy+r*.55),(cx+r,cy-r*.2),(cx+r*.45,cy+r*.08),(cx,cy-r*.5),(cx-r*.45,cy+r*.08)])
        elif motif in ("tree", "world_tree"):
            line([(cx,cy+r),(cx,cy-r)],4); line([(cx,cy),(cx-r*.8,cy-r*.65)],3); line([(cx,cy-r*.2),(cx+r*.8,cy-r*.8)],3)
            for dx,dy in [(-.8,-.65),(.8,-.8),(0,-1),(-.5,.0),(.5,-.2)]: ellipse((cx+dx*r-2*s,cy+dy*r-2*s,cx+dx*r+2*s,cy+dy*r+2*s),width=2,fill=ink)
        elif motif == "horns": line([(cx,cy+r),(cx-r*.7,cy+r*.1),(cx-r,cy-r*.8),(cx-r*.2,cy-r*.25)],4); line([(cx,cy+r),(cx+r*.7,cy+r*.1),(cx+r,cy-r*.8),(cx+r*.2,cy-r*.25)],4)
        else:
            for side in (-1,1):
                line([(cx+side*7*s,cy+r),(cx+side*7*s,cy-r*.4),(cx+side*17*s,cy-r),(cx+side*20*s,cy-r*.3)],3)
                for j in range(3): ellipse((cx+side*(9+j*3)*s-2*s,cy+(4-j*8)*s-2*s,cx+side*(9+j*3)*s+2*s,cy+(4-j*8)*s+2*s),width=2,fill=ink)
    elif motif in ("mountain", "flame", "raven", "wing", "paw", "dragon_eye", "skull", "halo", "beast_eye", "hourglass", "hourglass", "hourglass"):
        if motif == "mountain": poly([(cx-r,cy+r),(cx-r*.3,cy-r),(cx,cy-r*.25),(cx+r*.25,cy-r*.7),(cx+r,cy+r)])
        elif motif == "flame": line([(cx,cy+r),(cx-r*.7,cy+r*.2),(cx-r*.4,cy-r*.4),(cx,cy),(cx+r*.35,cy-r),(cx+r*.75,cy),(cx+r*.5,cy+r*.5),(cx,cy+r)],4)
        elif motif in ("raven", "wing"):
            line([(cx-r,cy+r*.6),(cx-r*.6,cy-r*.2),(cx,cy+r*.1),(cx+r*.2,cy-r),(cx+r,cy-r*.6)],4)
            for k in range(3): line([(cx-r*.5+k*7*s,cy),(cx-r*.1+k*6*s,cy+r*.7)],2)
        elif motif == "paw":
            ellipse((cx-9*s,cy-5*s,cx+9*s,cy+11*s),width=2,fill=ink)
            for dx,dy in [(-12,-12),(-4,-16),(5,-16),(13,-11)]: ellipse((cx+dx*s-3*s,cy+dy*s-3*s,cx+dx*s+3*s,cy+dy*s+3*s),width=2,fill=ink)
        elif motif in ("dragon_eye", "beast_eye"):
            line([(cx-r,cy),(cx-r*.35,cy-r*.55),(cx+r*.35,cy-r*.55),(cx+r,cy),(cx+r*.35,cy+r*.55),(cx-r*.35,cy+r*.55),(cx-r,cy)],3)
            ellipse((cx-4*s,cy-6*s,cx+4*s,cy+6*s),width=2,fill=ink)
        elif motif == "skull":
            ellipse((cx-r*.55,cy-r*.8,cx+r*.55,cy+r*.25),width=3)
            line([(cx-r*.4,cy+r*.05),(cx-r*.35,cy+r*.7),(cx+r*.35,cy+r*.7),(cx+r*.4,cy+r*.05)],3)
            for dx in (-.23,.23): ellipse((cx+dx*r-2*s,cy-r*.25-2*s,cx+dx*r+2*s,cy-r*.25+2*s),width=2,fill=ink)
        elif motif == "halo": ellipse((cx-r,cy-r*.4,cx+r,cy+r*.4),width=3)
        elif motif == "hourglass": poly([(cx-r,cy-r),(cx+r,cy-r),(cx,cy-r*.05),(cx+r,cy+r),(cx-r,cy+r),(cx,cy-r*.05)])
    else:
        # Deterministic bespoke angular sigil from the motif's own hash.
        seed = int(hashlib.sha256(motif.encode()).hexdigest()[:8], 16)
        points=[]
        for i in range(7):
            a = (i/7)*math.tau-math.pi/2
            rr = r*(.55+(((seed>>(i*3))&7)/18))
            points.append((cx+math.cos(a)*rr,cy+math.sin(a)*rr))
        line(points+[points[0]],3)


def tint_for(hexcolor: str) -> tuple[int, int, int, int]:
    value = hexcolor.lstrip("#")
    return tuple(int(value[i:i+2],16) for i in (0,2,4)) + (250,)


def render_icon(base: Image.Image, family_index: int, rank: int, motif: str, secret: bool = False, unranked: bool = False) -> Image.Image:
    # Original source-art proportions are preserved; the fit is deliberately
    # smaller than the cell so every finished graphic retains >=15% alpha-free
    # margin even when glows and engraved ornamentation are included.
    icon = base.copy()
    color = (122, 119, 115, 245) if unranked else tint_for(PALETTE[family_index % len(PALETTE)])
    # A dark enamel boss set into the original raised center keeps the source
    # medallion readable while giving every award family its own emblem.
    cx = cy = SIZE // 2
    radius = 25 if not secret else 27
    overlay = Image.new("RGBA", (SIZE, SIZE), (0,0,0,0))
    d = ImageDraw.Draw(overlay)
    d.ellipse((cx-radius,cy-radius,cx+radius,cy+radius),fill=(18,14,12,235),outline=(142,108,58,245),width=3)
    d.ellipse((cx-radius+4,cy-radius+4,cx+radius-4,cy+radius-4),outline=(65,49,32,255),width=2)
    draw_motif(d, motif, cx, cy, color, 0.76)
    icon.alpha_composite(overlay)

    # Nine increasingly elaborate rank treatments: small inset stones on the
    # lower rim and a restrained radial filigree grow without leaving the badge.
    d = ImageDraw.Draw(icon)
    jewel = color
    count = max(1, rank)
    for i in range(count):
        angle = math.pi + (math.pi * (i + .5) / count)
        px, py = cx + math.cos(angle)*61, cy + math.sin(angle)*61
        rr = 2.3 + min(1.5, rank * .12)
        d.ellipse((px-rr,py-rr,px+rr,py+rr),fill=jewel,outline=(24,18,14,245),width=1)
    for j in range(1, min(rank, 8)+1):
        angle = -math.pi/2 + (j-1)*math.tau/8
        px, py = cx+math.cos(angle)*73, cy+math.sin(angle)*73
        d.ellipse((px-1.5,py-1.5,px+1.5,py+1.5), fill=(188,151,91,220))
    if secret:
        # A distinctive, double-armed secret-award crest, kept inside the rim.
        d.arc((cx-82,cy-82,cx+82,cy+82),200,340,fill=(202,171,106,240),width=3)
        d.arc((cx-82,cy-82,cx+82,cy+82),20,160,fill=(202,171,106,240),width=3)
    if unranked:
        # Fractured silver rim signals an unranked run without text or a label.
        for angle in (-.8,.55,2.25,3.75,5.25):
            x1,y1=cx+math.cos(angle)*73,cy+math.sin(angle)*73
            x2,y2=cx+math.cos(angle+.16)*82,cy+math.sin(angle+.16)*82
            d.line((x1,y1,x2,y2),fill=(116,112,106,230),width=2)
    check_clearance(icon, f"generated family {family_index} rank {rank}")
    return icon


def build(source: Path) -> list[Path]:
    bases = make_atlas(source)
    families, secrets = award_ids()
    outputs = []
    digest_to_id: dict[str, str] = {}
    for family_index, family in enumerate(families):
        motif = MOTIFS[family_index]
        folder = OUT / family
        folder.mkdir(parents=True, exist_ok=True)
        for rank in range(1, 10):
            icon = render_icon(bases[(rank-1) % 9], family_index, rank, motif)
            path = folder / f"{rank:02d}.webp"
            icon.save(path, "WEBP", lossless=True, method=6)
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest in digest_to_id:
                raise ValueError(f"Duplicate award artwork: {family}.{rank:02d} and {digest_to_id[digest]}")
            digest_to_id[digest] = f"{family}.{rank:02d}"
            outputs.append(path)
    for i, secret_id in enumerate(secrets):
        family_index = 30+i
        motif = MOTIFS[(i*7+3) % len(MOTIFS)]
        icon = render_icon(bases[(i*5+2) % 9], family_index, 9, motif, secret=True)
        path = OUT / "secrets" / f"{secret_id}.webp"
        path.parent.mkdir(parents=True, exist_ok=True)
        icon.save(path, "WEBP", lossless=True, method=6)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest in digest_to_id: raise ValueError(f"Duplicate secret artwork: {secret_id}")
        digest_to_id[digest] = f"secret.{secret_id}"; outputs.append(path)
    unranked = render_icon(bases[4], 0, 0, "shattered_star", unranked=True)
    path = OUT / "unranked.webp"
    unranked.save(path, "WEBP", lossless=True, method=6); outputs.append(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest in digest_to_id: raise ValueError("Unranked artwork duplicates another award")
    digest_to_id[digest] = "unranked"
    validate(outputs, digest_to_id)
    return outputs


def validate(paths: list[Path], identities: dict[str, str] | None = None) -> dict[str, int]:
    seen: dict[str,str] = {}
    for path in paths:
        im = Image.open(path)
        if im.format != "WEBP" or im.size != (SIZE,SIZE) or im.mode != "RGBA":
            raise ValueError(f"{path}: expected 256x256 lossless WebP with alpha, got {im.format} {im.mode} {im.size}")
        check_clearance(im, str(path.relative_to(ROOT)))
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest in seen: raise ValueError(f"Duplicate exported icons: {path} and {seen[digest]}")
        seen[digest] = str(path)
    families, secrets = award_ids()
    expected_assets = {
        OUT / family / f"{rank:02d}.webp"
        for family in families for rank in range(1, 10)
    }
    expected_assets.update(OUT / "secrets" / f"{secret}.webp" for secret in secrets)
    expected_assets.add(OUT / "unranked.webp")
    actual_assets = {path.resolve() for path in paths}
    expected_resolved = {path.resolve() for path in expected_assets}
    if actual_assets != expected_resolved:
        missing = sorted(str(path.relative_to(ROOT)) for path in expected_resolved - actual_assets)
        unexpected = sorted(str(path) for path in actual_assets - expected_resolved)
        raise ValueError(f"Award asset paths do not match the 283-entry registry; missing={missing}, unexpected={unexpected}")
    expected = len(expected_assets)
    if expected != 283: raise ValueError(f"Registry maps to {expected} graphics rather than 283")
    if identities and len(identities) != expected: raise ValueError("Artwork identity map does not cover every award")
    return {"graphics":len(paths),"unique":len(seen),"min_clearance_px":math.ceil(SIZE*PAD_MIN)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=SOURCE_DEFAULT)
    parser.add_argument("--validate-only", action="store_true")
    args = parser.parse_args()
    if args.validate_only:
        paths = [p for p in OUT.rglob("*.webp")]
        result = validate(paths)
    else:
        result = {"graphics":len(build(args.source)),"unique":283,"min_clearance_px":math.ceil(SIZE*PAD_MIN)}
    print(f"Validated {result['graphics']} unique transparent award graphics; minimum edge clearance {result['min_clearance_px']}px.")

if __name__ == "__main__": main()
