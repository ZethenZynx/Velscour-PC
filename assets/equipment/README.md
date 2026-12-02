# Equipment Artwork

## Current release

- Rings: 20 distinct original generated designs, mapped to rarity Tiers 1–20.
- Necklaces: 18 distinct original generated designs, mapped across 10 material grades. Grades 1–8 have two variations; grades 9–10 have one each because 18 assets cannot provide two variants for all 10 grades.
- Other equipment uses the existing category-aware game artwork and procedural fallback. Dedicated shoulder, bracer, belt, cloak, and trinket collections remain deferred as requested.

## Visual progression

Tier 1–4 is practical and plain; Tiers 5–8 add material quality and modest ornament; Tiers 9–12 add engravings and gems; Tiers 13–16 use rare materials and restrained supernatural details; Tiers 17–19 are ancient and ornate; Tier 20 is a distinct masterpiece. Material grade remains independent of rarity tier. Low-tier necklaces use ordinary cords, bands, and simple pendants; ornate supernatural forms are reserved for higher grades.

## Source and rights record

The 20 ring and 18 necklace images were generated specifically for this project and extracted into 128×128 RGBA assets. No online third-party artwork was incorporated into this collection, so there are no external creator credits or source URLs. The repository has no standalone license file; the project maintainer authorized publishing these generated files as part of Velscour-PC. `artwork-manifest.json` records each stable ID, file, originating sheet/cell, dimensions, transparency, source type, and modifications.

## Validation

The source manifest is the asset inventory. Automated checks validate file existence, RGBA mode, dimensions, alpha-channel bounds, minimum edge clearance, and runtime registry coverage. The runtime registry loads one requested image at a time and bounds its image cache.
