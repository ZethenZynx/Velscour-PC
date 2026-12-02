# Equipment Artwork

## Current release

- Rings: 20 distinct original generated designs, mapped to rarity Tiers 1–20.
- Necklaces: 18 distinct original generated designs, mapped across 10 material grades. Grades 1–8 have two variations; grades 9–10 have one each because 18 assets cannot provide two variants for all 10 grades.
- Other equipment uses existing class/catalog artwork when available and category-specific temporary fallback art otherwise. These fallbacks keep ground, inventory, storage, equipment-slot, and vendor rendering functional while original artwork collections remain unfinished.

## Visual progression

Tier 1–4 is practical and plain; Tiers 5–8 add material quality and modest ornament; Tiers 9–12 add engravings and gems; Tiers 13–16 use rare materials and restrained supernatural details; Tiers 17–19 are ancient and ornate; Tier 20 is a distinct masterpiece. Material grade remains independent of rarity tier. Low-tier necklaces use ordinary cords, bands, and simple pendants; ornate supernatural forms are reserved for higher grades.

## Source and rights record

The 20 ring and 18 necklace images were generated specifically for this project and extracted into 128×128 RGBA assets. No online third-party artwork was incorporated into this collection, so there are no external creator credits or source URLs. The repository has no standalone license file; the project maintainer authorized publishing these generated files as part of Velscour-PC. `artwork-manifest.json` records each stable ID, file, originating sheet/cell, dimensions, transparency, source type, and modifications.

## Artwork completion status

`completion-progress.json` is the persistent coverage and provenance checklist. Original artwork generation is the priority, using transparent 3×3 sheets with Thunderstone Advance as the primary art reference, original Thunderstone as secondary inspiration, and Numenera for ancient technology. Six generated candidate attempts were rejected during validation; none of their cells were extracted or shipped. The released necklace collection already covers two universal necklace sheets (18 icons). Of 122 desired sheets and 1,098 icons, 2 sheets / 18 icons are complete, 3 sheet slots are rejected pending regeneration, and 117 sheets / 1,080 icons remain pending. These are coverage targets, not a requirement to create near-duplicates. Reviewed licensed collections were not suitable, so none were integrated. Existing category fallbacks are temporary and should be replaced only when approved original artwork is available.

## Validation

The source manifest is the asset inventory. Automated checks validate file existence, RGBA mode, dimensions, alpha-channel bounds, minimum edge clearance, and runtime registry coverage. The runtime registry loads one requested image at a time and bounds its image cache.
