from collections import Counter
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
AWARD_ART = ROOT / "assets/ui/endgame-awards"
SILHOUETTES = ROOT / "assets/ui/legacy/award-silhouettes"
originals = sorted(path for path in AWARD_ART.rglob("*.webp") if "sheets" not in path.parts)
silhouettes = sorted(SILHOUETTES.rglob("*.webp"))
assert len(originals) == 283, f"expected 283 original awards, found {len(originals)}"
assert len(silhouettes) == 283, f"expected 283 generated silhouettes, found {len(silhouettes)}"
assert len({path.read_bytes() for path in silhouettes}) == 283, "award silhouettes must be unique images"
total_bytes = 0
for source in originals:
    target = SILHOUETTES / source.relative_to(AWARD_ART)
    assert target.exists(), f"missing silhouette for {source.relative_to(AWARD_ART)}"
    with Image.open(source) as original, Image.open(target) as silhouette:
        assert silhouette.size == (128, 128), f"unexpected silhouette canvas: {target}"
        assert silhouette.mode == "RGBA", f"silhouette needs alpha: {target}"
        alpha = silhouette.getchannel("A")
        bounds = alpha.getbbox()
        assert bounds and bounds[0] >= 10 and bounds[1] >= 10 and bounds[2] <= 118 and bounds[3] <= 118, f"silhouette clipped or padded incorrectly: {target} {bounds}"
        colors = Counter(silhouette.get_flattened_data())
        assert set(color[:3] for color in colors if color[3]) == {(63, 59, 53)}, f"non-charcoal detail remains in {target}"
        assert original.size[0] > 0 and original.size[1] > 0
    total_bytes += target.stat().st_size
print(f"Legacy artwork validation passed: {len(silhouettes)} unique transparent award silhouettes, {total_bytes:,} bytes.")
