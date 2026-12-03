# Equipment progression balance and migration notes

## Budget comparison

| Configuration | Natural core | Perks | Max sockets | Legendary powers | Skill augments | Enchanter stats | Total core after enchanting |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Previous expanded overhaul, Tier 20 | 70 | 5 | 200 | 2 | 5 | 16 | 86 |
| Finalized rebalance, Tier 20 | 22 | 34 | 200 | 2 | 5 | 11 | 33 |
| Finalized rebalance, Tier 16 | 22 | 26 | 150 | 2 | 5 | 11 | 33 |

These are system budgets, not equivalent-power claims. The change trades many core lines for separately classified perks while preserving the approved 200-socket long-term capacity. The Tier 16 jump from 10 to 26 full-loadout perks is the steepest milestone and is a potential optimization spike. It is covered by exact profile and roll tests; the game does not compensate by increasing enemy difficulty.

The checked-in pre-expanded source at `e02db8ab` provides a historical reference: its 11 worn slots rolled 5-6 undifferentiated affixes per piece at the top rarity. Its maximum socket configuration was 50 (seven non-ring slots at six each plus four rings at two each). That version did not encode a core/perk split; a reconstructed 22-core/33-perk breakdown is therefore not an exact source-defined historical budget, and the previously cited 47-socket figure is not the maximum for that snapshot. The previous expanded-overhaul figures above are verified against its configuration and regression tests.

## Full-loadout progression targets

| Tier | Natural core | Perks | Max sockets | Powers | Augments | Enchanter | Core after enchanting |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 22 | 0 | 15 | 0 | 5 | 11 | 33 |
| 2 | 22 | 0 | 15 | 0 | 5 | 11 | 33 |
| 3 | 22 | 0 | 25 | 0 | 5 | 11 | 33 |
| 4 | 22 | 0 | 30 | 0 | 5 | 11 | 33 |
| 5 | 22 | 0 | 40 | 2 | 5 | 11 | 33 |
| 6 | 22 | 0 | 40 | 2 | 5 | 11 | 33 |
| 7 | 22 | 10 | 55 | 2 | 5 | 11 | 33 |
| 8 | 22 | 10 | 55 | 2 | 5 | 11 | 33 |
| 9 | 22 | 10 | 65 | 2 | 5 | 11 | 33 |
| 10 | 22 | 10 | 80 | 2 | 5 | 11 | 33 |
| 11 | 22 | 10 | 90 | 2 | 5 | 11 | 33 |
| 12 | 22 | 10 | 100 | 2 | 5 | 11 | 33 |
| 13 | 22 | 10 | 115 | 2 | 5 | 11 | 33 |
| 14 | 22 | 10 | 125 | 2 | 5 | 11 | 33 |
| 15 | 22 | 10 | 140 | 2 | 5 | 11 | 33 |
| 16 | 22 | 26 | 150 | 2 | 5 | 11 | 33 |
| 17 | 22 | 26 | 165 | 2 | 5 | 11 | 33 |
| 18 | 22 | 26 | 175 | 2 | 5 | 11 | 33 |
| 19 | 22 | 34 | 190 | 2 | 5 | 11 | 33 |
| 20 | 22 | 34 | 200 | 2 | 5 | 11 | 33 |

## Interaction audit

- Equipment stat contributions are collected additively through the existing item/player stat pipeline. Critical chance is capped at 75%, with overflow converted to critical damage. Attack/cast speed cap at 150%, movement speed at 80%, block and damage reduction at 60%, cooldown reduction at 60%, and resistances at 75%. Health and mana restoration cannot exceed missing resources.
- Damage, elemental damage, resource, speed, defense, and utility perks retain their existing formulas and scaling. No new multiplier or recursion path was added. Distinct properties may stack across separate items; duplicate affix IDs remain disallowed on one item.
- Gem contributions still use the existing `gemStats()` calculation. Identical gems remain stackable. Socket capacity remains an upgrade ceiling, natural rolls remain below the ceiling, and upgrade costs continue to rise.
- Summon, on-hit, on-kill, proc, legendary, and augment effects retain their existing per-effect rules. Duplicate trinket powers continue to use their already documented additive or independent-trigger behavior.
- The existing automated tests cover stat collection, caps, class-bound trinket effects, duplicate legendary effects, gem effects, equipment generation, and migration. They do not constitute a full class-by-class DPS/EHP benchmark for each of the eight milestone tiers.

## Remaining balance observations

Gold Find, Magic Find, XP gain, boss damage, life steal, and several damage bonuses have no universal equipment-wide cap. Optimized Tier 19-20 builds can stack these values further through eligible perks, gems, and compatible trinkets. These are flagged for later gameplay review; this release adds no caps, nerfs, enemy adjustments, or changes to the approved budgets. Property counts alone are not treated as evidence of equal combat strength.

## Migration exceptions

- Heirlooms, Covenants, set records, other protected relics, and completed Glyphwords keep their defining powers and properties; normalizing them as ordinary equipment would invalidate their designed set/glyph mechanics.
- Tier 1 Hollow/Glyphword bases keep their established category-specific socket capacity. This is a base exception retained for existing socket-word functionality.
- Ordinary tier rules apply to all other equipment. Existing item/art IDs and identities are preserved. Ambiguous legacy affixes are deterministically classified by their current affix definition and stored order; excess core and perk lines are removed from the end of the retained ordered candidates. Displaced gems are returned through a merged stack, available character/shared storage slot, or protected recovery tray.
