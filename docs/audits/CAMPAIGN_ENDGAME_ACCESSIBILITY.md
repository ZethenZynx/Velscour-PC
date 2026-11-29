# Campaign and Infinite Endgame Accessibility Audit

Source-derived audit and correction. Automated tests only; the player will perform manual gameplay and visual verification.

## Confirmed problems and corrections

- Campaign Phobos had a broad Act-range eligibility check but only a 12% selection roll. It could be missed repeatedly and its assignment did not match actual scheduled levels. It is now recurring at fixed non-finale depths: Act I 12/17/22; Act II 37/42/47; Act III 62/67/72; Act IV 87/92/97. At each slot the registered Act-specific district combinations are selected with adjacent district repetition protection.
- Approved Castle, Great Hunt, and Endless Siege variant Act assignments are enforced by the production selectors: Sunscar Citadel (II), Hoarfrost Bastion (III), Black Wood (I), White Waste (III), Drowned Fen (I), Storm Crags (III), Old Keep (I), and Swamp Abbey (I).
- Infinite Endgame used a stale restricted list that omitted campaign/overworld families. The shared registry now includes all registered non-town, non-challenge environments plus the Scorpion King pyramid, while excluding towns, Eternal Breach, and the final Throne. This makes all 96 concrete IDs reachable through both town entry and exit cards, grouped into 59 equal-weight family tokens. Phobos's 38 IDs share one token; Castle Velscour's 10 wings and 100 floors share one token. Broken Spires is a Castle Velscour layout and does not receive an extra family weight.
- Saved endgame bags now store their registry snapshot. On a registry change they retain valid unspent choices, remove stale IDs, and add newly registered families exactly once. Depth/progression/other save properties remain untouched; active campaign sequences are not reset. An exhausted bag detected during registry migration starts one complete current cycle; a current-version exhausted bag refills on the next draw.
- Missing registrations or unavailable resources no longer silently substitute Catacombs or the Forsaken Wilds. The selected destination is preserved and an error is shown so the selection can be retried.

## Campaign sequence: all 100 levels

Existing Act rotations and finales remain. Phobos uses the fixed slot schedule above; all other rows resolve to the source's deterministic scheduled family.

| Depth | Act | Environment family | Scheduled ID | Eligible variant(s) | Finale |
|---:|---:|---|---|---|---|
| 1 | 1 | The Forsaken Wilds | overworld | Registered procedural variations for overworld |  |
| 2 | 1 | The Dark Forest | dark_forest | Registered procedural variations for dark_forest |  |
| 3 | 1 | Castle (castle); variants: Ironcrown Castle (ironcrown); Blackfen Hold (blackfen); Solenne Palace (solenne); Sunscar Citadel (sunscar); Hoarfrost Bastion (hoarfrost); Cinderhold (cinderhold); Mourncross Abbey (mourncross); Goldspire (goldspire); Castle Morvane (bloodmoat); Hexenmere (hexenmere); Thornwick Motte (thornwick) | castle | Ironcrown Castle (ironcrown); Blackfen Hold (blackfen); Solenne Palace (solenne); Cinderhold (cinderhold); Mourncross Abbey (mourncross); Goldspire (goldspire); Castle Morvane (bloodmoat); Hexenmere (hexenmere); Thornwick Motte (thornwick) |  |
| 4 | 1 | Castle Keep | castle_keep | Registered procedural variations for castle_keep |  |
| 5 | 1 | The Great Hunt (great_hunt); variants: The Black Wood (wood); The White Waste (tundra); The Drowned Fen (fen); The Red Badlands (badlands); The Storm Crags (crags) | great_hunt | The Black Wood (wood); The Drowned Fen (fen) |  |
| 6 | 1 | The Endless Siege (endless_siege); variants: The Old Keep (keep); The Frozen Border Fort (frost); The Burning River Wall (river); The Mountain Pass Fortress (pass); The Swamp Abbey (mire) | endless_siege | The Old Keep (keep); The Swamp Abbey (mire) |  |
| 7 | 1 | The Forsaken Wilds | overworld | Registered procedural variations for overworld |  |
| 8 | 1 | The Dark Forest | dark_forest | Registered procedural variations for dark_forest |  |
| 9 | 1 | Castle | castle | Ironcrown Castle (ironcrown); Blackfen Hold (blackfen); Solenne Palace (solenne); Cinderhold (cinderhold); Mourncross Abbey (mourncross); Goldspire (goldspire); Castle Morvane (bloodmoat); Hexenmere (hexenmere); Thornwick Motte (thornwick) |  |
| 10 | 1 | Castle Keep | castle_keep | Registered procedural variations for castle_keep |  |
| 11 | 1 | The Great Hunt | great_hunt | The Black Wood (wood); The Drowned Fen (fen) |  |
| 12 | 1 | Phobos (Act-specific family) | phobos_city_barbican | City State Phobos — The Barbican (phobos_city_barbican); City State Phobos — The Rookeries (phobos_city_rookeries); City State Phobos — Chainmarket (phobos_city_chainmarket); City State Phobos — The Drowned Wharf (phobos_city_wharf); City State Phobos — The Tanners' Steps (phobos_city_tanners); City State Phobos — The Bone Yards (phobos_city_boneyards); City State Phobos — The Barracks Ward (phobos_city_barracks); City State Phobos — The Mages' Rise (phobos_city_mages); City State Phobos — Dukes' Row (phobos_city_dukes); City State Phobos — The Castle Approach (phobos_city_approach) |  |
| 13 | 1 | The Forsaken Wilds | overworld | Registered procedural variations for overworld |  |
| 14 | 1 | The Dark Forest | dark_forest | Registered procedural variations for dark_forest |  |
| 15 | 1 | Castle | castle | Ironcrown Castle (ironcrown); Blackfen Hold (blackfen); Solenne Palace (solenne); Cinderhold (cinderhold); Mourncross Abbey (mourncross); Goldspire (goldspire); Castle Morvane (bloodmoat); Hexenmere (hexenmere); Thornwick Motte (thornwick) |  |
| 16 | 1 | Castle Keep | castle_keep | Registered procedural variations for castle_keep |  |
| 17 | 1 | Phobos (Act-specific family) | phobos_city_barbican | City State Phobos — The Barbican (phobos_city_barbican); City State Phobos — The Rookeries (phobos_city_rookeries); City State Phobos — Chainmarket (phobos_city_chainmarket); City State Phobos — The Drowned Wharf (phobos_city_wharf); City State Phobos — The Tanners' Steps (phobos_city_tanners); City State Phobos — The Bone Yards (phobos_city_boneyards); City State Phobos — The Barracks Ward (phobos_city_barracks); City State Phobos — The Mages' Rise (phobos_city_mages); City State Phobos — Dukes' Row (phobos_city_dukes); City State Phobos — The Castle Approach (phobos_city_approach) |  |
| 18 | 1 | The Endless Siege | endless_siege | The Old Keep (keep); The Swamp Abbey (mire) |  |
| 19 | 1 | The Forsaken Wilds | overworld | Registered procedural variations for overworld |  |
| 20 | 1 | The Dark Forest | dark_forest | Registered procedural variations for dark_forest |  |
| 21 | 1 | Castle | castle | Ironcrown Castle (ironcrown); Blackfen Hold (blackfen); Solenne Palace (solenne); Cinderhold (cinderhold); Mourncross Abbey (mourncross); Goldspire (goldspire); Castle Morvane (bloodmoat); Hexenmere (hexenmere); Thornwick Motte (thornwick) |  |
| 22 | 1 | Phobos (Act-specific family) | phobos_city_barbican | City State Phobos — The Barbican (phobos_city_barbican); City State Phobos — The Rookeries (phobos_city_rookeries); City State Phobos — Chainmarket (phobos_city_chainmarket); City State Phobos — The Drowned Wharf (phobos_city_wharf); City State Phobos — The Tanners' Steps (phobos_city_tanners); City State Phobos — The Bone Yards (phobos_city_boneyards); City State Phobos — The Barracks Ward (phobos_city_barracks); City State Phobos — The Mages' Rise (phobos_city_mages); City State Phobos — Dukes' Row (phobos_city_dukes); City State Phobos — The Castle Approach (phobos_city_approach) |  |
| 23 | 1 | The Great Hunt | great_hunt | The Black Wood (wood); The Drowned Fen (fen) |  |
| 24 | 1 | The Endless Siege | endless_siege | The Old Keep (keep); The Swamp Abbey (mire) |  |
| 25 | 1 | Castle Keep | castle_keep | Registered procedural variations for castle_keep | Finale — Castle Keep |
| 26 | 2 | Sea of Sand | sea_of_sand | Registered procedural variations for sea_of_sand |  |
| 27 | 2 | The Great Hunt | great_hunt | The Red Badlands (badlands) |  |
| 28 | 2 | The Serpentine Tower | serpentine_tower | Registered procedural variations for serpentine_tower |  |
| 29 | 2 | Castle | castle | Sunscar Citadel (sunscar) |  |
| 30 | 2 | The Pyramid of the Scorpion King | scorpion_king_pyramid | Registered procedural variations for scorpion_king_pyramid |  |
| 31 | 2 | Sea of Sand | sea_of_sand | Registered procedural variations for sea_of_sand |  |
| 32 | 2 | The Great Hunt | great_hunt | The Red Badlands (badlands) |  |
| 33 | 2 | The Serpentine Tower | serpentine_tower | Registered procedural variations for serpentine_tower |  |
| 34 | 2 | Castle | castle | Sunscar Citadel (sunscar) |  |
| 35 | 2 | The Pyramid of the Scorpion King | scorpion_king_pyramid | Registered procedural variations for scorpion_king_pyramid |  |
| 36 | 2 | Sea of Sand | sea_of_sand | Registered procedural variations for sea_of_sand |  |
| 37 | 2 | Phobos (Act-specific family) | phobos_sunscorched_barbican | Sunscorched Phobos — The Barbican (phobos_sunscorched_barbican); Sunscorched Phobos — The Rookeries (phobos_sunscorched_rookeries); Sunscorched Phobos — Chainmarket (phobos_sunscorched_chainmarket); Sunscorched Phobos — The Tanners' Steps (phobos_sunscorched_tanners); Sunscorched Phobos — The Bone Yards (phobos_sunscorched_boneyards); Sunscorched Phobos — The Barracks Ward (phobos_sunscorched_barracks); Sunscorched Phobos — The Mages' Rise (phobos_sunscorched_mages); Sunscorched Phobos — Dukes' Row (phobos_sunscorched_dukes); Sunscorched Phobos — The Castle Approach (phobos_sunscorched_approach) |  |
| 38 | 2 | The Serpentine Tower | serpentine_tower | Registered procedural variations for serpentine_tower |  |
| 39 | 2 | Castle | castle | Sunscar Citadel (sunscar) |  |
| 40 | 2 | The Pyramid of the Scorpion King | scorpion_king_pyramid | Registered procedural variations for scorpion_king_pyramid |  |
| 41 | 2 | Sea of Sand | sea_of_sand | Registered procedural variations for sea_of_sand |  |
| 42 | 2 | Phobos (Act-specific family) | phobos_sunscorched_barbican | Sunscorched Phobos — The Barbican (phobos_sunscorched_barbican); Sunscorched Phobos — The Rookeries (phobos_sunscorched_rookeries); Sunscorched Phobos — Chainmarket (phobos_sunscorched_chainmarket); Sunscorched Phobos — The Tanners' Steps (phobos_sunscorched_tanners); Sunscorched Phobos — The Bone Yards (phobos_sunscorched_boneyards); Sunscorched Phobos — The Barracks Ward (phobos_sunscorched_barracks); Sunscorched Phobos — The Mages' Rise (phobos_sunscorched_mages); Sunscorched Phobos — Dukes' Row (phobos_sunscorched_dukes); Sunscorched Phobos — The Castle Approach (phobos_sunscorched_approach) |  |
| 43 | 2 | The Serpentine Tower | serpentine_tower | Registered procedural variations for serpentine_tower |  |
| 44 | 2 | Castle | castle | Sunscar Citadel (sunscar) |  |
| 45 | 2 | The Pyramid of the Scorpion King | scorpion_king_pyramid | Registered procedural variations for scorpion_king_pyramid |  |
| 46 | 2 | Sea of Sand | sea_of_sand | Registered procedural variations for sea_of_sand |  |
| 47 | 2 | Phobos (Act-specific family) | phobos_sunscorched_barbican | Sunscorched Phobos — The Barbican (phobos_sunscorched_barbican); Sunscorched Phobos — The Rookeries (phobos_sunscorched_rookeries); Sunscorched Phobos — Chainmarket (phobos_sunscorched_chainmarket); Sunscorched Phobos — The Tanners' Steps (phobos_sunscorched_tanners); Sunscorched Phobos — The Bone Yards (phobos_sunscorched_boneyards); Sunscorched Phobos — The Barracks Ward (phobos_sunscorched_barracks); Sunscorched Phobos — The Mages' Rise (phobos_sunscorched_mages); Sunscorched Phobos — Dukes' Row (phobos_sunscorched_dukes); Sunscorched Phobos — The Castle Approach (phobos_sunscorched_approach) |  |
| 48 | 2 | The Serpentine Tower | serpentine_tower | Registered procedural variations for serpentine_tower |  |
| 49 | 2 | Castle | castle | Sunscar Citadel (sunscar) |  |
| 50 | 2 | The Pyramid of the Scorpion King | scorpion_king_pyramid | Registered procedural variations for scorpion_king_pyramid | Finale — The Pyramid of the Scorpion King |
| 51 | 3 | Mountainside | mountainside | Registered procedural variations for mountainside |  |
| 52 | 3 | Depth's Edge Caverns | depths_edge | Registered procedural variations for depths_edge |  |
| 53 | 3 | The Snowy Summit | snowy_summit | Registered procedural variations for snowy_summit |  |
| 54 | 3 | The Endless Siege | endless_siege | The Frozen Border Fort (frost); The Burning River Wall (river); The Mountain Pass Fortress (pass) |  |
| 55 | 3 | Castle | castle | Hoarfrost Bastion (hoarfrost) |  |
| 56 | 3 | The Great Hunt | great_hunt | The White Waste (tundra); The Storm Crags (crags) |  |
| 57 | 3 | Mountainside | mountainside | Registered procedural variations for mountainside |  |
| 58 | 3 | Depth's Edge Caverns | depths_edge | Registered procedural variations for depths_edge |  |
| 59 | 3 | The Snowy Summit | snowy_summit | Registered procedural variations for snowy_summit |  |
| 60 | 3 | The Endless Siege | endless_siege | The Frozen Border Fort (frost); The Burning River Wall (river); The Mountain Pass Fortress (pass) |  |
| 61 | 3 | Castle | castle | Hoarfrost Bastion (hoarfrost) |  |
| 62 | 3 | Phobos (Act-specific family) | phobos_frostbound_barbican | Frostbound Phobos — The Barbican (phobos_frostbound_barbican); Frostbound Phobos — The Rookeries (phobos_frostbound_rookeries); Frostbound Phobos — Chainmarket (phobos_frostbound_chainmarket); Frostbound Phobos — The Drowned Wharf (phobos_frostbound_wharf); Frostbound Phobos — The Bone Yards (phobos_frostbound_boneyards); Frostbound Phobos — The Barracks Ward (phobos_frostbound_barracks); Frostbound Phobos — The Mages' Rise (phobos_frostbound_mages); Frostbound Phobos — Dukes' Row (phobos_frostbound_dukes); Frostbound Phobos — The Castle Approach (phobos_frostbound_approach) |  |
| 63 | 3 | Mountainside | mountainside | Registered procedural variations for mountainside |  |
| 64 | 3 | Depth's Edge Caverns | depths_edge | Registered procedural variations for depths_edge |  |
| 65 | 3 | The Snowy Summit | snowy_summit | Registered procedural variations for snowy_summit |  |
| 66 | 3 | The Endless Siege | endless_siege | The Frozen Border Fort (frost); The Burning River Wall (river); The Mountain Pass Fortress (pass) |  |
| 67 | 3 | Phobos (Act-specific family) | phobos_frostbound_barbican | Frostbound Phobos — The Barbican (phobos_frostbound_barbican); Frostbound Phobos — The Rookeries (phobos_frostbound_rookeries); Frostbound Phobos — Chainmarket (phobos_frostbound_chainmarket); Frostbound Phobos — The Drowned Wharf (phobos_frostbound_wharf); Frostbound Phobos — The Bone Yards (phobos_frostbound_boneyards); Frostbound Phobos — The Barracks Ward (phobos_frostbound_barracks); Frostbound Phobos — The Mages' Rise (phobos_frostbound_mages); Frostbound Phobos — Dukes' Row (phobos_frostbound_dukes); Frostbound Phobos — The Castle Approach (phobos_frostbound_approach) |  |
| 68 | 3 | The Great Hunt | great_hunt | The White Waste (tundra); The Storm Crags (crags) |  |
| 69 | 3 | Mountainside | mountainside | Registered procedural variations for mountainside |  |
| 70 | 3 | Depth's Edge Caverns | depths_edge | Registered procedural variations for depths_edge |  |
| 71 | 3 | The Snowy Summit | snowy_summit | Registered procedural variations for snowy_summit |  |
| 72 | 3 | Phobos (Act-specific family) | phobos_frostbound_barbican | Frostbound Phobos — The Barbican (phobos_frostbound_barbican); Frostbound Phobos — The Rookeries (phobos_frostbound_rookeries); Frostbound Phobos — Chainmarket (phobos_frostbound_chainmarket); Frostbound Phobos — The Drowned Wharf (phobos_frostbound_wharf); Frostbound Phobos — The Bone Yards (phobos_frostbound_boneyards); Frostbound Phobos — The Barracks Ward (phobos_frostbound_barracks); Frostbound Phobos — The Mages' Rise (phobos_frostbound_mages); Frostbound Phobos — Dukes' Row (phobos_frostbound_dukes); Frostbound Phobos — The Castle Approach (phobos_frostbound_approach) |  |
| 73 | 3 | Castle | castle | Hoarfrost Bastion (hoarfrost) |  |
| 74 | 3 | The Great Hunt | great_hunt | The White Waste (tundra); The Storm Crags (crags) |  |
| 75 | 3 | The Snowy Summit | snowy_summit | Registered procedural variations for snowy_summit | Finale — The Snowy Summit |
| 76 | 4 | The Pirate Seas | pirate_seas | Registered procedural variations for pirate_seas |  |
| 77 | 4 | The Sky Lanes | skyship | Registered procedural variations for skyship |  |
| 78 | 4 | The Iron Express | ghost_train | Registered procedural variations for ghost_train |  |
| 79 | 4 | The Deep Rail Mines | deep_mines | Registered procedural variations for deep_mines |  |
| 80 | 4 | The Pirate Seas | pirate_seas | Registered procedural variations for pirate_seas |  |
| 81 | 4 | The Sky Lanes | skyship | Registered procedural variations for skyship |  |
| 82 | 4 | The Iron Express | ghost_train | Registered procedural variations for ghost_train |  |
| 83 | 4 | The Deep Rail Mines | deep_mines | Registered procedural variations for deep_mines |  |
| 84 | 4 | The Pirate Seas | pirate_seas | Registered procedural variations for pirate_seas |  |
| 85 | 4 | The Sky Lanes | skyship | Registered procedural variations for skyship |  |
| 86 | 4 | The Iron Express | ghost_train | Registered procedural variations for ghost_train |  |
| 87 | 4 | Phobos (Act-specific family) | phobos_hellfallen_barbican | Hellfallen Phobos — The Barbican (phobos_hellfallen_barbican); Hellfallen Phobos — The Cinder Quarter (phobos_hellfallen_cinder); Hellfallen Phobos — The Rookeries (phobos_hellfallen_rookeries); Hellfallen Phobos — Chainmarket (phobos_hellfallen_chainmarket); Hellfallen Phobos — The Tanners' Steps (phobos_hellfallen_tanners); Hellfallen Phobos — The Bone Yards (phobos_hellfallen_boneyards); Hellfallen Phobos — The Barracks Ward (phobos_hellfallen_barracks); Hellfallen Phobos — The Mages' Rise (phobos_hellfallen_mages); Hellfallen Phobos — Dukes' Row (phobos_hellfallen_dukes); Hellfallen Phobos — The Castle Approach (phobos_hellfallen_approach) |  |
| 88 | 4 | The Pirate Seas | pirate_seas | Registered procedural variations for pirate_seas |  |
| 89 | 4 | The Sky Lanes | skyship | Registered procedural variations for skyship |  |
| 90 | 4 | The Iron Express | ghost_train | Registered procedural variations for ghost_train |  |
| 91 | 4 | The Deep Rail Mines | deep_mines | Registered procedural variations for deep_mines |  |
| 92 | 4 | Phobos (Act-specific family) | phobos_hellfallen_barbican | Hellfallen Phobos — The Barbican (phobos_hellfallen_barbican); Hellfallen Phobos — The Cinder Quarter (phobos_hellfallen_cinder); Hellfallen Phobos — The Rookeries (phobos_hellfallen_rookeries); Hellfallen Phobos — Chainmarket (phobos_hellfallen_chainmarket); Hellfallen Phobos — The Tanners' Steps (phobos_hellfallen_tanners); Hellfallen Phobos — The Bone Yards (phobos_hellfallen_boneyards); Hellfallen Phobos — The Barracks Ward (phobos_hellfallen_barracks); Hellfallen Phobos — The Mages' Rise (phobos_hellfallen_mages); Hellfallen Phobos — Dukes' Row (phobos_hellfallen_dukes); Hellfallen Phobos — The Castle Approach (phobos_hellfallen_approach) |  |
| 93 | 4 | The Sky Lanes | skyship | Registered procedural variations for skyship |  |
| 94 | 4 | The Iron Express | ghost_train | Registered procedural variations for ghost_train |  |
| 95 | 4 | The Deep Rail Mines | deep_mines | Registered procedural variations for deep_mines |  |
| 96 | 4 | The Pirate Seas | pirate_seas | Registered procedural variations for pirate_seas |  |
| 97 | 4 | Phobos (Act-specific family) | phobos_hellfallen_barbican | Hellfallen Phobos — The Barbican (phobos_hellfallen_barbican); Hellfallen Phobos — The Cinder Quarter (phobos_hellfallen_cinder); Hellfallen Phobos — The Rookeries (phobos_hellfallen_rookeries); Hellfallen Phobos — Chainmarket (phobos_hellfallen_chainmarket); Hellfallen Phobos — The Tanners' Steps (phobos_hellfallen_tanners); Hellfallen Phobos — The Bone Yards (phobos_hellfallen_boneyards); Hellfallen Phobos — The Barracks Ward (phobos_hellfallen_barracks); Hellfallen Phobos — The Mages' Rise (phobos_hellfallen_mages); Hellfallen Phobos — Dukes' Row (phobos_hellfallen_dukes); Hellfallen Phobos — The Castle Approach (phobos_hellfallen_approach) |  |
| 98 | 4 | The Iron Express | ghost_train | Registered procedural variations for ghost_train |  |
| 99 | 4 | The Deep Rail Mines | deep_mines | Registered procedural variations for deep_mines |  |
| 100 | 4 | Velscour's Throne | throne | Registered procedural variations for throne | Finale — Velscour's Throne |

Finales remain Depth 25 Castle Keep, Depth 50 Pyramid of the Scorpion King, Depth 75 Snowy Summit, and Depth 100 Final Throne. Bellmourn remains the Act III town. Campaign length remains exactly 100.

## Infinite Endgame inventory and weighting

The selectors use the same registry and bag. Town entry automatically draws one family; exit generation presents up to three distinct candidates from the same rotation for intentional selection. All rows have one token per bag cycle. Existing visit/repetition rules affect observed frequencies.

| Family | Token | Concrete environments / variants | Weight | Depth | Town | Exit | Pack and special generation dependency |
|---|---|---|---|---|---|---|---|
| Abyssal Chasm | abyss | Abyssal Chasm (abyss) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| Amber Wastes | amber | Amber Wastes (amber) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | cathedral_graveyard; standard dungeon generator |
| Ashen Wastes | ashen | Ashen Wastes (ashen) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| ASTRAL PLANE — The Celestial Expanse | astral_plane | ASTRAL PLANE — The Celestial Expanse (astral_plane) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | cathedral_graveyard; standard dungeon generator |
| Halls of Blood | blood | Halls of Blood (blood) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Castle | castle | Castle (castle); variants: Ironcrown Castle (ironcrown); Blackfen Hold (blackfen); Solenne Palace (solenne); Sunscar Citadel (sunscar); Hoarfrost Bastion (hoarfrost); Cinderhold (cinderhold); Mourncross Abbey (mourncross); Goldspire (goldspire); Castle Morvane (bloodmoat); Hexenmere (hexenmere); Thornwick Motte (thornwick) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle; standard dungeon generator |
| Castle Keep | castle_keep | Castle Keep (castle_keep) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| Castle Velscour | castle_velscour | 10 wings: The Lower Ward Gatehouse (gatehouse); The Oubliettes and Generals' Crypt (oubliettes); The Armoury and the Forge (armoury); The Great Hall and Kitchens (greathall); The Ancient Library (library); The Menagerie and the Drowned Conservatory (menagerie); The Sanctuaries and the Ossuary Chapel (sanctuaries); The Ember and Storm Spires (stormspire); The Bone, Blood and Shadow Spires (bonespire); Velscour's Keep: the Throne Above (throne); 100 floor configurations; layouts: gatehouse, yard, barracks, cells, kitchens, antechamber, stairwell, forge, greathall, cathedral, nave, arena, colosseum, crypt, pits, library, stacks, sewers, aqueduct, cages, bridges, outerstair, leaps, sanctuary, auditorium, stadium, cloister, spires (Broken Spires is the spires layout) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | ph_keep; registered region generator |
| Skull-Lined Catacombs | catacombs | Skull-Lined Catacombs (catacombs) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Desecrated Cathedral | cathedral | Desecrated Cathedral (cathedral) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | cathedral_graveyard; standard dungeon generator |
| Crystal Caverns | crystal | Crystal Caverns (crystal) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| The Dark Forest | dark_forest | The Dark Forest (dark_forest) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; environment pack artwork |
| The Deep Rail Mines | deep_mines | The Deep Rail Mines (deep_mines) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; registered region generator |
| Depth's Edge Caverns | depths_edge | Depth's Edge Caverns (depths_edge) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; cave renderer |
| Bone Desert Tombs | desert | Bone Desert Tombs (desert) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Temple of the Sunless Dynasty | desert_temple | Temple of the Sunless Dynasty (desert_temple) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Endless Siege | endless_siege | The Endless Siege (endless_siege); variants: The Old Keep (keep); The Frozen Border Fort (frost); The Burning River Wall (river); The Mountain Pass Fortress (pass); The Swamp Abbey (mire) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; registered region generator |
| Flesh Pits | flesh | Flesh Pits (flesh) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| Infernal Forge | forge | Infernal Forge (forge) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| Frozen Ossuary | frozen | Frozen Ossuary (frozen) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Fungal Grotto | fungal | Fungal Grotto (fungal) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| The Iron Express | ghost_train | The Iron Express (ghost_train) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; registered region generator |
| Gilded Tomb | gilded | Gilded Tomb (gilded) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Great Hunt | great_hunt | The Great Hunt (great_hunt); variants: The Black Wood (wood); The White Waste (tundra); The Drowned Fen (fen); The Red Badlands (badlands); The Storm Crags (crags) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; registered region generator |
| HEAVENLY — The Empyrean Citadel | heavenly | HEAVENLY — The Empyrean Citadel (heavenly) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | cathedral_graveyard; standard dungeon generator |
| HELL — The Infernal Dominion | hell | HELL — The Infernal Dominion (hell) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Palace of the Everfrost | ice_temple | Palace of the Everfrost (ice_temple) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| Haunted Library | library | Haunted Library (library) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| Molten Depths | molten | Molten Depths (molten) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| Mountainside | mountainside | Mountainside (mountainside) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; standard dungeon generator |
| Moonlit Necropolis | necropolis | Moonlit Necropolis (necropolis) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | cathedral_graveyard; standard dungeon generator |
| Obsidian Vault | obsidian | Obsidian Vault (obsidian) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Forsaken Wilds | overworld | The Forsaken Wilds (overworld) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; standard dungeon generator |
| Phobos | phobos-city-family | City State Phobos — The Barbican (phobos_city_barbican); City State Phobos — The Rookeries (phobos_city_rookeries); City State Phobos — Chainmarket (phobos_city_chainmarket); City State Phobos — The Drowned Wharf (phobos_city_wharf); City State Phobos — The Tanners' Steps (phobos_city_tanners); City State Phobos — The Bone Yards (phobos_city_boneyards); City State Phobos — The Barracks Ward (phobos_city_barracks); City State Phobos — The Mages' Rise (phobos_city_mages); City State Phobos — Dukes' Row (phobos_city_dukes); City State Phobos — The Castle Approach (phobos_city_approach); Sunscorched Phobos — The Barbican (phobos_sunscorched_barbican); Sunscorched Phobos — The Rookeries (phobos_sunscorched_rookeries); Sunscorched Phobos — Chainmarket (phobos_sunscorched_chainmarket); Sunscorched Phobos — The Tanners' Steps (phobos_sunscorched_tanners); Sunscorched Phobos — The Bone Yards (phobos_sunscorched_boneyards); Sunscorched Phobos — The Barracks Ward (phobos_sunscorched_barracks); Sunscorched Phobos — The Mages' Rise (phobos_sunscorched_mages); Sunscorched Phobos — Dukes' Row (phobos_sunscorched_dukes); Sunscorched Phobos — The Castle Approach (phobos_sunscorched_approach); Frostbound Phobos — The Barbican (phobos_frostbound_barbican); Frostbound Phobos — The Rookeries (phobos_frostbound_rookeries); Frostbound Phobos — Chainmarket (phobos_frostbound_chainmarket); Frostbound Phobos — The Drowned Wharf (phobos_frostbound_wharf); Frostbound Phobos — The Bone Yards (phobos_frostbound_boneyards); Frostbound Phobos — The Barracks Ward (phobos_frostbound_barracks); Frostbound Phobos — The Mages' Rise (phobos_frostbound_mages); Frostbound Phobos — Dukes' Row (phobos_frostbound_dukes); Frostbound Phobos — The Castle Approach (phobos_frostbound_approach); Hellfallen Phobos — The Barbican (phobos_hellfallen_barbican); Hellfallen Phobos — The Cinder Quarter (phobos_hellfallen_cinder); Hellfallen Phobos — The Rookeries (phobos_hellfallen_rookeries); Hellfallen Phobos — Chainmarket (phobos_hellfallen_chainmarket); Hellfallen Phobos — The Tanners' Steps (phobos_hellfallen_tanners); Hellfallen Phobos — The Bone Yards (phobos_hellfallen_boneyards); Hellfallen Phobos — The Barracks Ward (phobos_hellfallen_barracks); Hellfallen Phobos — The Mages' Rise (phobos_hellfallen_mages); Hellfallen Phobos — Dukes' Row (phobos_hellfallen_dukes); Hellfallen Phobos — The Castle Approach (phobos_hellfallen_approach) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | ph_city, ph_rich, ph_marches, ph_cinder; registered region generator |
| The Pirate Seas | pirate_seas | The Pirate Seas (pirate_seas) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; sea renderer |
| Plague Sewers | plague | Plague Sewers (plague) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | sewers; standard dungeon generator |
| The Pyramid of the Scorpion King | scorpion_king_pyramid | The Pyramid of the Scorpion King (scorpion_king_pyramid) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | sea_of_sand; standard dungeon generator |
| Sea of Sand | sea_of_sand | Sea of Sand (sea_of_sand) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | sea_of_sand; standard dungeon generator |
| Serpent Sepulcher | serpent | Serpent Sepulcher (serpent) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| The Serpentine Tower | serpentine_tower | The Serpentine Tower (serpentine_tower) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; tower renderer |
| The Fetid Sewers | sewers | The Fetid Sewers (sewers) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | sewers; standard dungeon generator |
| Shadow Labyrinth | shadow | Shadow Labyrinth (shadow) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Shattered Citadel | shattered | Shattered Citadel (shattered) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Red Canyon Tombs | sheer_canyon | The Red Canyon Tombs (sheer_canyon) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| The Cinder Spires | sheer_cinder | The Cinder Spires (sheer_cinder) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| Cloudbreak Cloister | sheer_cloister | Cloudbreak Cloister (sheer_cloister) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | cathedral_graveyard; standard dungeon generator |
| The Shardfall Rift | sheer_crystal | The Shardfall Rift (sheer_crystal) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| The Drowned Precipice | sheer_drowned | The Drowned Precipice (sheer_drowned) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| The Gilded Abyss | sheer_gilded | The Gilded Abyss (sheer_gilded) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Hanging Ossuary | sheer_ossuary | The Hanging Ossuary (sheer_ossuary) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Rimefall Chasm | sheer_rime | Rimefall Chasm (sheer_rime) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| The Starless Rift | sheer_starless | The Starless Rift (sheer_starless) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Stormbreak Bastion | sheer_storm | The Stormbreak Bastion (sheer_storm) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| The Sky Lanes | skyship | The Sky Lanes (skyship) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | town; standard dungeon generator |
| The Snowy Summit | snowy_summit | The Snowy Summit (snowy_summit) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | snowy_summit; registered region generator, environment pack artwork |
| Storm Spire | storm | Storm Spire (storm) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |
| Sunken Crypt | sunken | Sunken Crypt (sunken) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | catacombs; standard dungeon generator |
| Thornwood Barrow | thorn | Thornwood Barrow (thorn) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | dark_forest; standard dungeon generator |
| Void Sanctum | void | Void Sanctum (void) | 1 token (equal family weight; 1/59 pre-selection rules) | 101+ | Yes | Yes | castle_keep; standard dungeon generator |

### Observed selection frequencies

The deterministic regression ran 10,000 automatic town draws, 10,000 exit windows (30,000 candidate cards), then verified forced selection and validated dungeon generation of all 96 concrete registered IDs through both selectors. These frequencies include existing repeat protection and overworld-visit rules; they are observed results, not a guarantee of identical proportions in every random run.

```text
Family | Town draws (%) | Exit card appearances (%)
catacombs | 155 (1.55%) | 511 (1.70%)
sheer_ossuary | 156 (1.56%) | 427 (1.42%)
castle_keep | 156 (1.56%) | 448 (1.49%)
frozen | 156 (1.56%) | 422 (1.41%)
sheer_rime | 156 (1.56%) | 485 (1.62%)
ice_temple | 156 (1.56%) | 455 (1.52%)
molten | 156 (1.56%) | 415 (1.38%)
sheer_cinder | 155 (1.55%) | 476 (1.59%)
fungal | 156 (1.56%) | 453 (1.51%)
sunken | 156 (1.56%) | 459 (1.53%)
sheer_drowned | 156 (1.56%) | 484 (1.61%)
blood | 155 (1.55%) | 443 (1.48%)
ashen | 156 (1.56%) | 476 (1.59%)
void | 156 (1.56%) | 453 (1.51%)
sheer_starless | 156 (1.56%) | 462 (1.54%)
gilded | 156 (1.56%) | 439 (1.46%)
sheer_gilded | 155 (1.55%) | 468 (1.56%)
plague | 156 (1.56%) | 493 (1.64%)
crystal | 156 (1.56%) | 489 (1.63%)
sheer_crystal | 156 (1.56%) | 455 (1.52%)
desert | 156 (1.56%) | 452 (1.51%)
sheer_canyon | 156 (1.56%) | 463 (1.54%)
shadow | 156 (1.56%) | 509 (1.70%)
forge | 156 (1.56%) | 522 (1.74%)
abyss | 156 (1.56%) | 511 (1.70%)
thorn | 156 (1.56%) | 476 (1.59%)
storm | 156 (1.56%) | 470 (1.57%)
obsidian | 155 (1.55%) | 515 (1.72%)
flesh | 155 (1.55%) | 490 (1.63%)
serpent | 156 (1.56%) | 423 (1.41%)
shattered | 155 (1.55%) | 454 (1.51%)
sheer_storm | 156 (1.56%) | 458 (1.53%)
library | 156 (1.56%) | 435 (1.45%)
sewers | 156 (1.56%) | 552 (1.84%)
necropolis | 156 (1.56%) | 448 (1.49%)
cathedral | 155 (1.55%) | 495 (1.65%)
sheer_cloister | 156 (1.56%) | 439 (1.46%)
amber | 156 (1.56%) | 443 (1.48%)
overworld | 205 (2.05%) | 631 (2.10%)
castle | 213 (2.13%) | 603 (2.01%)
sea_of_sand | 192 (1.92%) | 618 (2.06%)
dark_forest | 213 (2.13%) | 638 (2.13%)
skyship | 203 (2.03%) | 680 (2.27%)
pirate_seas | 197 (1.97%) | 659 (2.20%)
serpentine_tower | 224 (2.24%) | 671 (2.24%)
depths_edge | 238 (2.38%) | 669 (2.23%)
mountainside | 205 (2.05%) | 636 (2.12%)
desert_temple | 156 (1.56%) | 467 (1.56%)
hell | 156 (1.56%) | 411 (1.37%)
astral_plane | 156 (1.56%) | 449 (1.50%)
heavenly | 156 (1.56%) | 492 (1.64%)
phobos-city-family | 156 (1.56%) | 476 (1.59%)
snowy_summit | 203 (2.03%) | 613 (2.04%)
ghost_train | 213 (2.13%) | 582 (1.94%)
endless_siege | 198 (1.98%) | 585 (1.95%)
deep_mines | 229 (2.29%) | 626 (2.09%)
great_hunt | 195 (1.95%) | 633 (2.11%)
castle_velscour | 156 (1.56%) | 446 (1.49%)
scorpion_king_pyramid | 216 (2.16%) | 647 (2.16%)
Concrete ID | Town draws (%) | Exit cards (%) | Exit selections (%)
Skull-Lined Catacombs (catacombs) | 155 (1.55%) | 511 (1.70%) | 156 (1.56%)
The Hanging Ossuary (sheer_ossuary) | 156 (1.56%) | 427 (1.42%) | 156 (1.56%)
Castle Keep (castle_keep) | 156 (1.56%) | 448 (1.49%) | 161 (1.61%)
Frozen Ossuary (frozen) | 156 (1.56%) | 422 (1.41%) | 151 (1.51%)
Rimefall Chasm (sheer_rime) | 156 (1.56%) | 485 (1.62%) | 159 (1.59%)
Palace of the Everfrost (ice_temple) | 156 (1.56%) | 455 (1.52%) | 154 (1.54%)
Molten Depths (molten) | 156 (1.56%) | 415 (1.38%) | 157 (1.57%)
The Cinder Spires (sheer_cinder) | 155 (1.55%) | 476 (1.59%) | 156 (1.56%)
Fungal Grotto (fungal) | 156 (1.56%) | 453 (1.51%) | 154 (1.54%)
Sunken Crypt (sunken) | 156 (1.56%) | 459 (1.53%) | 155 (1.55%)
The Drowned Precipice (sheer_drowned) | 156 (1.56%) | 484 (1.61%) | 156 (1.56%)
Halls of Blood (blood) | 155 (1.55%) | 443 (1.48%) | 150 (1.50%)
Ashen Wastes (ashen) | 156 (1.56%) | 476 (1.59%) | 158 (1.58%)
Void Sanctum (void) | 156 (1.56%) | 453 (1.51%) | 153 (1.53%)
The Starless Rift (sheer_starless) | 156 (1.56%) | 462 (1.54%) | 157 (1.57%)
Gilded Tomb (gilded) | 156 (1.56%) | 439 (1.46%) | 157 (1.57%)
The Gilded Abyss (sheer_gilded) | 155 (1.55%) | 468 (1.56%) | 154 (1.54%)
Plague Sewers (plague) | 156 (1.56%) | 493 (1.64%) | 158 (1.58%)
Crystal Caverns (crystal) | 156 (1.56%) | 489 (1.63%) | 158 (1.58%)
The Shardfall Rift (sheer_crystal) | 156 (1.56%) | 455 (1.52%) | 152 (1.52%)
Bone Desert Tombs (desert) | 156 (1.56%) | 452 (1.51%) | 156 (1.56%)
The Red Canyon Tombs (sheer_canyon) | 156 (1.56%) | 463 (1.54%) | 155 (1.55%)
Shadow Labyrinth (shadow) | 156 (1.56%) | 509 (1.70%) | 151 (1.51%)
Infernal Forge (forge) | 156 (1.56%) | 522 (1.74%) | 154 (1.54%)
Abyssal Chasm (abyss) | 156 (1.56%) | 511 (1.70%) | 154 (1.54%)
Thornwood Barrow (thorn) | 156 (1.56%) | 476 (1.59%) | 157 (1.57%)
Storm Spire (storm) | 156 (1.56%) | 470 (1.57%) | 154 (1.54%)
Obsidian Vault (obsidian) | 155 (1.55%) | 515 (1.72%) | 153 (1.53%)
Flesh Pits (flesh) | 155 (1.55%) | 490 (1.63%) | 154 (1.54%)
Serpent Sepulcher (serpent) | 156 (1.56%) | 423 (1.41%) | 158 (1.58%)
Shattered Citadel (shattered) | 155 (1.55%) | 454 (1.51%) | 154 (1.54%)
The Stormbreak Bastion (sheer_storm) | 156 (1.56%) | 458 (1.53%) | 154 (1.54%)
Haunted Library (library) | 156 (1.56%) | 435 (1.45%) | 154 (1.54%)
The Fetid Sewers (sewers) | 156 (1.56%) | 552 (1.84%) | 158 (1.58%)
Moonlit Necropolis (necropolis) | 156 (1.56%) | 448 (1.49%) | 155 (1.55%)
Desecrated Cathedral (cathedral) | 155 (1.55%) | 495 (1.65%) | 157 (1.57%)
Cloudbreak Cloister (sheer_cloister) | 156 (1.56%) | 439 (1.46%) | 159 (1.59%)
Amber Wastes (amber) | 156 (1.56%) | 443 (1.48%) | 157 (1.57%)
The Forsaken Wilds (overworld) | 205 (2.05%) | 631 (2.10%) | 200 (2.00%)
Castle (castle) | 213 (2.13%) | 603 (2.01%) | 212 (2.12%)
Sea of Sand (sea_of_sand) | 192 (1.92%) | 618 (2.06%) | 213 (2.13%)
The Dark Forest (dark_forest) | 213 (2.13%) | 638 (2.13%) | 214 (2.14%)
The Sky Lanes (skyship) | 203 (2.03%) | 680 (2.27%) | 229 (2.29%)
The Pirate Seas (pirate_seas) | 197 (1.97%) | 659 (2.20%) | 228 (2.28%)
The Serpentine Tower (serpentine_tower) | 224 (2.24%) | 671 (2.24%) | 220 (2.20%)
Depth's Edge Caverns (depths_edge) | 238 (2.38%) | 669 (2.23%) | 199 (1.99%)
Mountainside (mountainside) | 205 (2.05%) | 636 (2.12%) | 215 (2.15%)
Temple of the Sunless Dynasty (desert_temple) | 156 (1.56%) | 467 (1.56%) | 155 (1.55%)
HELL ΓÇö The Infernal Dominion (hell) | 156 (1.56%) | 411 (1.37%) | 153 (1.53%)
ASTRAL PLANE ΓÇö The Celestial Expanse (astral_plane) | 156 (1.56%) | 449 (1.50%) | 158 (1.58%)
HEAVENLY ΓÇö The Empyrean Citadel (heavenly) | 156 (1.56%) | 492 (1.64%) | 155 (1.55%)
City State Phobos ΓÇö The Barbican (phobos_city_barbican) | 3 (0.03%) | 7 (0.02%) | 1 (0.01%)
City State Phobos ΓÇö The Rookeries (phobos_city_rookeries) | 6 (0.06%) | 15 (0.05%) | 2 (0.02%)
City State Phobos ΓÇö Chainmarket (phobos_city_chainmarket) | 8 (0.08%) | 10 (0.03%) | 3 (0.03%)
City State Phobos ΓÇö The Drowned Wharf (phobos_city_wharf) | 4 (0.04%) | 11 (0.04%) | 6 (0.06%)
City State Phobos ΓÇö The Tanners' Steps (phobos_city_tanners) | 7 (0.07%) | 20 (0.07%) | 6 (0.06%)
City State Phobos ΓÇö The Bone Yards (phobos_city_boneyards) | 2 (0.02%) | 11 (0.04%) | 0 (0.00%)
City State Phobos ΓÇö The Barracks Ward (phobos_city_barracks) | 3 (0.03%) | 11 (0.04%) | 3 (0.03%)
City State Phobos ΓÇö The Mages' Rise (phobos_city_mages) | 3 (0.03%) | 11 (0.04%) | 3 (0.03%)
City State Phobos ΓÇö Dukes' Row (phobos_city_dukes) | 1 (0.01%) | 14 (0.05%) | 2 (0.02%)
City State Phobos ΓÇö The Castle Approach (phobos_city_approach) | 4 (0.04%) | 14 (0.05%) | 3 (0.03%)
Sunscorched Phobos ΓÇö The Barbican (phobos_sunscorched_barbican) | 1 (0.01%) | 9 (0.03%) | 2 (0.02%)
Sunscorched Phobos ΓÇö The Rookeries (phobos_sunscorched_rookeries) | 4 (0.04%) | 14 (0.05%) | 7 (0.07%)
Sunscorched Phobos ΓÇö Chainmarket (phobos_sunscorched_chainmarket) | 9 (0.09%) | 10 (0.03%) | 4 (0.04%)
Sunscorched Phobos ΓÇö The Tanners' Steps (phobos_sunscorched_tanners) | 6 (0.06%) | 12 (0.04%) | 2 (0.02%)
Sunscorched Phobos ΓÇö The Bone Yards (phobos_sunscorched_boneyards) | 2 (0.02%) | 23 (0.08%) | 8 (0.08%)
Sunscorched Phobos ΓÇö The Barracks Ward (phobos_sunscorched_barracks) | 5 (0.05%) | 13 (0.04%) | 3 (0.03%)
Sunscorched Phobos ΓÇö The Mages' Rise (phobos_sunscorched_mages) | 4 (0.04%) | 17 (0.06%) | 7 (0.07%)
Sunscorched Phobos ΓÇö Dukes' Row (phobos_sunscorched_dukes) | 3 (0.03%) | 13 (0.04%) | 4 (0.04%)
Sunscorched Phobos ΓÇö The Castle Approach (phobos_sunscorched_approach) | 9 (0.09%) | 14 (0.05%) | 3 (0.03%)
Frostbound Phobos ΓÇö The Barbican (phobos_frostbound_barbican) | 2 (0.02%) | 12 (0.04%) | 5 (0.05%)
Frostbound Phobos ΓÇö The Rookeries (phobos_frostbound_rookeries) | 4 (0.04%) | 13 (0.04%) | 9 (0.09%)
Frostbound Phobos ΓÇö Chainmarket (phobos_frostbound_chainmarket) | 4 (0.04%) | 14 (0.05%) | 5 (0.05%)
Frostbound Phobos ΓÇö The Drowned Wharf (phobos_frostbound_wharf) | 2 (0.02%) | 9 (0.03%) | 3 (0.03%)
Frostbound Phobos ΓÇö The Bone Yards (phobos_frostbound_boneyards) | 5 (0.05%) | 12 (0.04%) | 4 (0.04%)
Frostbound Phobos ΓÇö The Barracks Ward (phobos_frostbound_barracks) | 8 (0.08%) | 7 (0.02%) | 0 (0.00%)
Frostbound Phobos ΓÇö The Mages' Rise (phobos_frostbound_mages) | 5 (0.05%) | 16 (0.05%) | 7 (0.07%)
Frostbound Phobos ΓÇö Dukes' Row (phobos_frostbound_dukes) | 3 (0.03%) | 16 (0.05%) | 5 (0.05%)
Frostbound Phobos ΓÇö The Castle Approach (phobos_frostbound_approach) | 4 (0.04%) | 9 (0.03%) | 2 (0.02%)
Hellfallen Phobos ΓÇö The Barbican (phobos_hellfallen_barbican) | 2 (0.02%) | 16 (0.05%) | 7 (0.07%)
Hellfallen Phobos ΓÇö The Cinder Quarter (phobos_hellfallen_cinder) | 5 (0.05%) | 15 (0.05%) | 6 (0.06%)
Hellfallen Phobos ΓÇö The Rookeries (phobos_hellfallen_rookeries) | 4 (0.04%) | 15 (0.05%) | 7 (0.07%)
Hellfallen Phobos ΓÇö Chainmarket (phobos_hellfallen_chainmarket) | 3 (0.03%) | 8 (0.03%) | 1 (0.01%)
Hellfallen Phobos ΓÇö The Tanners' Steps (phobos_hellfallen_tanners) | 4 (0.04%) | 13 (0.04%) | 5 (0.05%)
Hellfallen Phobos ΓÇö The Bone Yards (phobos_hellfallen_boneyards) | 6 (0.06%) | 9 (0.03%) | 2 (0.02%)
Hellfallen Phobos ΓÇö The Barracks Ward (phobos_hellfallen_barracks) | 3 (0.03%) | 9 (0.03%) | 2 (0.02%)
Hellfallen Phobos ΓÇö The Mages' Rise (phobos_hellfallen_mages) | 3 (0.03%) | 12 (0.04%) | 5 (0.05%)
Hellfallen Phobos ΓÇö Dukes' Row (phobos_hellfallen_dukes) | 3 (0.03%) | 13 (0.04%) | 3 (0.03%)
Hellfallen Phobos ΓÇö The Castle Approach (phobos_hellfallen_approach) | 2 (0.02%) | 9 (0.03%) | 5 (0.05%)
The Snowy Summit (snowy_summit) | 203 (2.03%) | 613 (2.04%) | 221 (2.21%)
The Iron Express (ghost_train) | 213 (2.13%) | 582 (1.94%) | 210 (2.10%)
The Endless Siege (endless_siege) | 198 (1.98%) | 585 (1.95%) | 192 (1.92%)
The Deep Rail Mines (deep_mines) | 229 (2.29%) | 626 (2.09%) | 214 (2.14%)
The Great Hunt (great_hunt) | 195 (1.95%) | 633 (2.11%) | 201 (2.01%)
Castle Velscour (castle_velscour) | 156 (1.56%) | 446 (1.49%) | 156 (1.56%)
The Pyramid of the Scorpion King (scorpion_king_pyramid) | 216 (2.16%) | 647 (2.16%) | 197 (1.97%)
```

## Automated verification

- `tools/tests/biome_depths.mjs` — all 100 depths, Act gates, Phobos slots, finales, endgame restrictions.
- `tools/tests/campaign_environment_generation.mjs` — generated all 17 distinct scheduled non-Phobos environments and all 38 Phobos combinations.
- `tools/tests/campaign_variant_acts.mjs` — 10,000 sampled scheduled depths per Act; all registered Castle/Hunt/Siege variants and eight approved reassignments checked.
- `tools/tests/phobos_district_generation.mjs` — 38 combinations, 152 seeded layouts, Act eligibility and route/boss accessibility.
- `tools/tests/sheer_endgame_selection.mjs` — 10,000 draws by each selection route; all 96 destinations force-selected and generated with validated access through both routes; legacy partial and exhausted bag migration checked; all ten Sheer environments also passed cliff-specific reachable-exit checks.
- `tools/tests/castle_velscour_generation.mjs` — all 100 floors, 10 wings, 26 layouts, town and exit selection.
- `tools/tests/sheer_generation.mjs` — all ten Sheer maps, endgame/Rift generation, cliff route and art checks.
- `act_depths.mjs`, `act_selection.mjs`, `campaign_overhaul.mjs`, `summit_gates.mjs`, `sea_of_sand_generation.mjs` — all passed.

The previous registry represented 43 weighted tokens; the current registry adds 16: castle, castle_keep, dark_forest, deep_mines, depths_edge, endless_siege, ghost_train, great_hunt, mountainside, overworld, pirate_seas, scorpion_king_pyramid, sea_of_sand, serpentine_tower, skyship, snowy_summit. The current eligible set is 96 concrete IDs / 59 weighted family tokens.
