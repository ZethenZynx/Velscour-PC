# Equipment artwork release notes

`assets/equipment/artwork-manifest.json` is the asset and provenance manifest for the dedicated ring and necklace art in this release. The assets are original project artwork generated from transparent 3x3 sheets, extracted, normalized to 128x128 RGBA, and validated for alpha clearance and centering. No third-party sourced artwork is included.

## Rarity and material grade

Equipment rarity is the independent Tier 1–20 progression. Material grade remains the separate ten-step item material (`MATERIALS` in `src/data/items.js`). Ring IDs are keyed by rarity tier (`equipment:ring:tier-NN:v1`); necklace IDs are keyed by actual material grade and visual variant (`equipment:necklace:material-N:vM`). Do not use a material grade as a rarity tier or vice versa.

Rings have one distinct design per rarity tier, moving from a plain band through improved metalwork, inscriptions, gemstone settings, and supernatural forms to a unique Tier 20 masterpiece. Necklaces have 18 universal designs: two variants for material grades 0–7 and one design for grades 8 and 9. This covers all ten grades in the game while retaining the approved 18-icon release limit.

## Other equipment categories

Shoulders, bracers, belts, cloaks, and trinkets use the existing class/catalog artwork when available and the game's category-specific item icon rendering otherwise. The centralized registry in `src/data/equipment-artwork.mjs` parses stable category, theme, material, rarity, and variant IDs and provides a renderer contract for every supported category. Dedicated art collections for these categories are deferred; a missing dedicated bitmap must continue to render a functional category-appropriate icon.

## Adding future artwork

Register new stable IDs and paths in the artwork manifest and registry. Keep file loading lazy, preserve existing IDs for saved items, and avoid replacing a persisted item's art ID during load, enchantment, socketing, upgrades, equipment changes, storage transfers, or migration. Validate alpha, dimensions, centering, edge clearance, asset existence, and representative inventory-scale readability before release.
