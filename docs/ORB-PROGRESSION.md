# Orb Progression

The four existing world orbs use the potion system's 25-depth rank brackets (`potionRankAtDepth`): Ranks I–IV cover depths 1–100, then each following 25-depth bracket adds one rank through Rank XX at depth 476 and beyond. `src/data/orbs.mjs` is the authoritative effect and color configuration.

| Rank | Depths | Health restored | Mana restored | Rejuvenation: Life and Mana | Fury duration |
|---:|---:|---:|---:|---:|---:|
| I | 1–25 | 20% | 15% | 35% each | 15 s |
| II | 26–50 | 21% | 16% | 35.75% each | 15.5 s |
| III | 51–75 | 22% | 17% | 36.5% each | 16 s |
| IV | 76–100 | 23% | 18% | 37.25% each | 16.5 s |
| V | 101–125 | 24% | 19% | 38% each | 17 s |
| VI | 126–150 | 25% | 20% | 38.75% each | 17.5 s |
| VII | 151–175 | 26% | 21% | 39.5% each | 18 s |
| VIII | 176–200 | 27% | 22% | 40.25% each | 18.5 s |
| IX | 201–225 | 28% | 23% | 41% each | 19 s |
| X | 226–250 | 29% | 24% | 41.75% each | 19.5 s |
| XI | 251–275 | 30% | 25% | 42.5% each | 20 s |
| XII | 276–300 | 31% | 26% | 43.25% each | 20.5 s |
| XIII | 301–325 | 32% | 27% | 44% each | 21 s |
| XIV | 326–350 | 33% | 28% | 44.75% each | 21.5 s |
| XV | 351–375 | 34% | 29% | 45.5% each | 22 s |
| XVI | 376–400 | 35% | 30% | 46.25% each | 22.5 s |
| XVII | 401–425 | 36% | 31% | 47% each | 23 s |
| XVIII | 426–450 | 37% | 32% | 47.75% each | 23.5 s |
| XIX | 451–475 | 38% | 33% | 48.5% each | 24 s |
| XX | 476+ | 39% | 34% | 49.25% each | 24.5 s |

Healing, Mana, and Rejuvenation remain immediate on collection. Fury retains its existing +30% attack and cast speed, +18% movement speed, +15% cooldown reduction, and +10 percentage points critical chance; rank scales duration only, matching the existing Fury Potion. Existing source-specific drop frequencies and rank-based Rejuvenation/Fury drop multipliers are unchanged. Every new orb rank is assigned centrally as the world registers the drop, preserving an explicit rank when restoring saved loot.

Generated frame designs are stored in `assets/ui/orbs/frames/` as transparent 96×96 PNGs. The core is drawn at runtime and accepts either one color or a two-color left-to-right split. Frame images and palette composites are lazy-loaded and bounded in cache; source sheets are retained in the repository but omitted from the Pages artifact.
