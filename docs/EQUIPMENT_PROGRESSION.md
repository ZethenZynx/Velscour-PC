# Equipment progression (Tier 1–20)

`src/data/equipment-progression.js` is the authoritative configuration. Tier IDs in saves are zero-based; tables and tooltips display one-based tier names. Campaign/endgame unlock depths, material grades, equipment tier drop weights, rarity colors, item-level gates, and vendor costs are unchanged.

## Per-category rules

| Category | Natural core | Perks at T1–6 / T7–15 / T16–18 / T19–20 | Maximum sockets | Enchanter | Augment | Legendary |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Weapon | 2 | 0 / 1 / 2 / 3 | Gear table | 1 | 0 | 0 |
| Chest | 2 | 0 / 1 / 2 / 3 | Gear table | 1 | 0 | 0 |
| Offhand, helmet, legs | 2 | 0 / 1 / 2 / 2 | Gear table | 1 | 0 | 0 |
| Shoulders, bracers, gloves, belt, boots | 1 | 0 / 0 / 1 / 2 | Gear table | 0 | 0 | 0 |
| Cloak | 1 | 0 / 0 / 1 / 2 | 0 | 1 | 0 | 0 |
| Necklace | 2 | 0 / 1 / 2 / 2 | Jewelry table | 1 | 1 | 0 |
| Each ring | 1 | 0 / 1 / 2 / 2 | Jewelry table | 1 | 1 | 0 |
| Trinket | 0 | 0 | 0 | 0 | 0 | 1 at T5–20 only |

Every regular equipment generation path uses the same profile. Perk definitions now include eligible pools for the added categories; each pool has enough distinct perks to meet the configured maximum. Perk stats may stack across different items, while duplicate affix IDs remain disallowed on a single item. Core stats and perks keep their existing classifications and scaling.

## Authoritative tier table

| Tier | Major perks | Standard perks | Minor/cloak perks | Jewelry perks | Gear socket cap | Jewelry socket cap | Power bonus |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 0 | 0 | 1 | 1 | +0 |
| 2 | 0 | 0 | 0 | 0 | 1 | 1 | +0 |
| 3 | 0 | 0 | 0 | 0 | 2 | 1 | +0 |
| 4 | 0 | 0 | 0 | 0 | 2 | 2 | +0 |
| 5 | 0 | 0 | 0 | 0 | 3 | 2 | +1 |
| 6 | 0 | 0 | 0 | 0 | 3 | 2 | +2 |
| 7 | 1 | 1 | 0 | 1 | 4 | 3 | +3 |
| 8 | 1 | 1 | 0 | 1 | 4 | 3 | +4 |
| 9 | 1 | 1 | 0 | 1 | 5 | 3 | +5 |
| 10 | 1 | 1 | 0 | 1 | 6 | 4 | +6 |
| 11 | 1 | 1 | 0 | 1 | 7 | 4 | +7 |
| 12 | 1 | 1 | 0 | 1 | 8 | 4 | +8 |
| 13 | 1 | 1 | 0 | 1 | 9 | 5 | +9 |
| 14 | 1 | 1 | 0 | 1 | 10 | 5 | +10 |
| 15 | 1 | 1 | 0 | 1 | 11 | 6 | +11 |
| 16 | 2 | 2 | 1 | 2 | 12 | 6 | +12 |
| 17 | 2 | 2 | 1 | 2 | 13 | 7 | +13 |
| 18 | 2 | 2 | 1 | 2 | 14 | 7 | +14 |
| 19 | 3 | 2 | 2 | 2 | 15 | 8 | +15 |
| 20 | 3 | 2 | 2 | 2 | 16 | 8 | +16 |

The power bonus remains `itemLevel + equipmentTierPowerBonus` and feeds the existing item, weapon, armor, affix, and augment scaling. Trinkets have no generic power bonus; their legendary effects use a separate tier-aware scale so their existing progression remains meaningful. No second percentage multiplier is added.

Socket caps are upgrade limits, not natural socket counts. Ordinary items naturally roll below cap; cap-one items roll zero sockets. Cloaks and trinkets are socketless. Existing T1 Hollow/Glyphword base capacities are retained. The theoretical T20 full loadout has 22 natural core lines, 34 perks, 200 socket capacity, five jewelry augments, two trinket powers, and 11 Enchanter slots (33 core lines when all are enchanted).

## Save migration

Progression migration V3 runs once per character and once for the account Reliquary. It requires an exact verified pre-change save backup, normalizes a staged copy, verifies the persisted result, and restores the original in-memory data if the transaction fails. It preserves item IDs, artwork IDs, ownership, tier/material/item level, names, inherent weapon/armor data where scaling is unchanged, valid socket contents, and valid powers/augments/enchantments. When the new power contribution differs from the old table, weapon damage, armor, ordinary affixes, Enchanter lines, and jewelry augment strengths are rescaled from the prior effective value while preserving their inferred roll quality.

Existing core lines are retained in their stored order, then excess lines are removed; existing perks are retained in order up to the category budget. Missing lines are filled from the existing category-eligible pools using item-stable deterministic randomness. Legacy lines without `core`/`regular` markers are classified by their affix definition; ambiguous invalid lines follow the same deterministic saved order. One valid jewelry augment and at most one valid Enchanter line are retained. Ineligible Enchanter lines and extra augments are removed. Socket contents beyond the revised capacity are recovered into the matching gem stack, then a free character/Reliquary slot, and finally character recovery if those stores are full.

The migration skips protected Heirlooms, Covenants, set/relic records, and completed Glyphwords so their defining properties remain intact. Tier 1 Hollow/Glyphword capacity remains an explicit ordinary-base exception. New ordinary drops, merchants, chests, rewards, crafting/gambling, and the Contact Velscour Death Gift generator use the shared profile; ordinary legendary powers remain exclusive to eligible trinkets.

## Balance integration notes

The rebalanced Tier 20 full-loadout budgets versus the prior expanded configuration are: core 70 → 22; perks 5 → 34; socket capacity 200 → 200; legendary powers 2 → 2; augments 5 → 5; Enchanter slots 16 → 11. Tier 16 perks rise from 10 to 26. This deliberately changes build profiles substantially; no enemy, class, gem, skill, loot probability, vendor price, or endgame balancing changes are included.

The current stat pipeline retains its existing caps: critical chance 75%, attack/cast speed 150%, movement speed 80%, block 60%, damage reduction 60%, and cooldown reduction 60%. Life/mana restoration is bounded by missing resources. Gold Find, Magic Find, XP, boss damage, life steal, and several damage bonuses have no universal new cap; those higher-tier stacking outcomes remain a balance concern for later player review. Gem duplicates remain stackable; repeated legendary and augment behaviors retain their existing per-effect stacking rules.
