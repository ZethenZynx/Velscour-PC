# Equipment artwork release notes

`assets/equipment/artwork-manifest.json` is the asset and provenance manifest for the dedicated ring and necklace art in this release. The assets are original project artwork generated from transparent 3x3 sheets, extracted, normalized to 128x128 RGBA, and validated for alpha clearance and centering. No third-party sourced artwork is included.

## Rarity and material grade

Equipment rarity is the independent Tier 1–20 progression. Material grade remains the separate ten-step item material (`MATERIALS` in `src/data/items.js`). Ring IDs are keyed by rarity tier (`equipment:ring:tier-NN:v1`); necklace IDs are keyed by actual material grade and visual variant (`equipment:necklace:material-N:vM`). Do not use a material grade as a rarity tier or vice versa.

Rings have one distinct design per rarity tier, moving from a plain band through improved metalwork, inscriptions, gemstone settings, and supernatural forms to a unique Tier 20 masterpiece. Necklaces have 18 universal designs: two variants for material grades 0–7 and one design for grades 8 and 9. This covers all ten grades in the game while retaining the approved 18-icon release limit.

## Other equipment categories

Equipment without a registered bitmap uses existing class/catalog art when available and a temporary category-specific fallback otherwise. The centralized registry in `src/data/equipment-artwork.mjs` parses stable category, theme, material, rarity, and variant IDs. The completion checklist is `assets/equipment/completion-progress.json`; it tracks desired coverage, generation failures, temporary icons, and future work. Original generation is preferred, using transparent 3×3 sheets and the approved Thunderstone Advance / original Thunderstone / Numenera art direction. Reviewed licensed collections were not suitable, so none were integrated. Artwork counts are coverage targets and do not justify near-duplicate designs.

## Outstanding artwork coverage

The target is 122 sheets / 1,098 dedicated icons: two class-themed sheets for shoulders, bracers, and belts for each of 19 classes; two universal cloak sheets; two universal necklace sheets; and four universal trinket sheets. The two released necklace sheets (18 icons) are complete. Six candidate generation attempts have been rejected across three sheet slots; none were extracted or shipped. Current coverage status is 2 complete sheets / 18 complete icons, 3 rejected sheet slots, and 117 pending sheets / 1,080 pending icons. Original generation remains first priority; compatible licensed assets may be considered only after generation is exhausted or unavailable. Category fallbacks are temporary.

## Adding future artwork

Register new stable IDs and paths in the artwork manifest and registry. Keep file loading lazy, preserve existing IDs for saved items, and avoid replacing a persisted item's art ID during load, enchantment, socketing, upgrades, equipment changes, storage transfers, or migration. Validate alpha, dimensions, centering, edge clearance, asset existence, and representative inventory-scale readability before release.
