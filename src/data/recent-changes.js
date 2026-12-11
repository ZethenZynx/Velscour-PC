// Snapshot of notable changes through 2026-12-10.
// The live title-screen feed refreshes from GitHub on each visit; this complete list is its offline fallback.
export const RECENT_CHANGES = [
  {
    "date": "2026-12-10",
    "title": "Group nearby floating damage numbers",
    "summary": "A new Combat setting combines damage in the same area over a fixed 120 ms window. Damage colors retain damage-weighted proportions, critical hits remain marked, and damage calculations and statistics are unchanged."
  },
  {
    "date": "2026-12-10",
    "title": "Keep Castle Spires out of Endgame rotations",
    "summary": "The nine Bone, Blood and Shadow Spires variants remain one Act IV campaign entry and are removed from saved and new Infinite Endgame rotations. Existing characters refresh stale dungeon and portal selections on load without losing progression."
  },
  {
    "date": "2026-12-10",
    "title": "Synchronize potion labels with belt eligibility",
    "summary": "Ground potion labels now hide ranks a full belt cannot accept, and update as the belt changes. The same rank check governs manual and automatic collection, while potion label visibility remains a visual preference."
  },
  {
    "date": "2026-12-10",
    "title": "Correct equipment upgrade comparisons",
    "summary": "Equipment recommendations now use diminishing-return armor mitigation, discount boss-only damage by encounter frequency, and ignore tier labels as standalone score. Direct Upgrade highlights require a meaningful score gain, and right-click equipping remains available for any eligible item."
  },
  {
    "date": "2026-12-10",
    "title": "Normalize equipment strength across all tiers",
    "summary": "All 20 equipment tiers now scale smoothly at equal item levels, and upgrade evaluation accounts for the character's learned damage skills so irrelevant stats do not turn major defensive losses into false upgrades. Existing gear migrates once while retaining its item and set identity."
  },
  {
    "date": "2026-12-10",
    "title": "Move Depth's Edge Caverns to Act III",
    "summary": "Depth's Edge now appears only in Act III. Cavern enemy and chest equipment drops are tuned to about half per full clear, the waterfall and exit approach are protected from random collision props, and each variant ends with one randomized boss."
  },
  {
    "date": "2026-12-09",
    "title": "Simplify equipment special effect comparisons",
    "summary": "Shift equipment comparisons now list concise special effect and ability names, with red removals and green acquisitions; full descriptions remain in regular item tooltips."
  },
  {
    "date": "2026-12-09",
    "title": "Add independent HUD panel transparency settings",
    "summary": "Character Stats and Damage Meter backgrounds can now be hidden independently while preserving their contents, layout, and saved settings."
  },
  {
    "date": "2026-12-09",
    "title": "Add a lightning arc to Wizard Teleport",
    "summary": "Wizard Teleport now strikes each enemy along a successful teleport path once with its rank- and modifier-scaled Lightning damage, with an instantaneous arc visual and an updated damage-range tooltip."
  },
  {
    "date": "2026-12-09",
    "title": "Keep chat history pinned to new messages",
    "summary": "The Adventurer's Log now follows incoming messages until you scroll back, preserves your reading position through updates and reopening, and resumes at the bottom after a resize or return to the latest message."
  },
  {
    "date": "2026-12-09",
    "title": "Simplify stun descriptions in skill tooltips",
    "summary": "Skill and Aptitude Morph stun descriptions now show the base effect, applicable chance, and duration without matchup-specific PvP or boss reductions; stun mechanics are unchanged."
  },
  {
    "date": "2026-12-09",
    "title": "Keep orb pickup independent from ground labels",
    "summary": "Orbs remain clickable when labels are hidden, and their separate automatic pickup setting continues to control automatic collection."
  },
  {
    "date": "2026-12-09",
    "title": "Show named Aptitude Morph effects in skill tooltips",
    "summary": "Skill tooltips now show each applicable Aptitude Morph's name, current rank, and rank-scaled effect in a readable list across the full, detail, and action-bar views."
  },
  {
    "date": "2026-12-09",
    "title": "Unify ground loot filtering and pickup eligibility",
    "summary": "The unified Loot Filter now treats Orb ground labels as a visual preference only. All orb types and ranks remain manually collectible, while the separate automatic pickup setting still controls automatic collection."
  },
  {
    "date": "2026-12-09",
    "title": "Prioritize the highest-ranked potion in each belt slot",
    "summary": "Potion use now consumes the highest rank held, with the newest copy first among ties. Full belts accept eligible loot and fixed merchant purchases by discarding the oldest copy of the lowest rank. The belt artwork shows the highest rank available, and all depth-based potion drops use the active expedition depth."
  },
  {
    "date": "2026-12-09",
    "title": "Use creature portraits in discovery and enemy history",
    "summary": "Creature discovery notices now use the discovered creature's portrait. Current and previous enemy frames preserve the correct generated artwork for each of the 20 Treasure Imp variants."
  },
  {
    "date": "2026-12-09",
    "title": "Synchronize comparison scores and equipment upgrades",
    "summary": "Positive whole-loadout comparisons now drive Direct Upgrade highlighting and smart equip at the same threshold, even when an item's tier or level is lower. Neutral or negative results do not trigger automatic smart equip; situational legendary trinkets still cannot rank higher from tier alone."
  },
  {
    "date": "2026-12-09",
    "title": "Keep HUD liquid bars continuous and portrait levels visible",
    "summary": "Character and enemy health/resource meters now use one aspect-preserving, non-repeating liquid texture revealed by a fixed-geometry depletion clip. Portrait level numbers render above the decorative frames."
  },
  {
    "date": "2026-12-08",
    "title": "Unify character, enemy, and menu frame artwork",
    "summary": "Character and enemy portraits and menu buttons now reuse the empty action-slot texture and frame. Enemy health and available resource bars mirror the character meters, show current values, and use the painted globe liquid textures without displaying absent resources."
  },
  {
    "date": "2026-12-08",
    "title": "Hide the minimap bezel in compact mode",
    "summary": "Compact Action Bar mode now removes the minimap's decorative ring while preserving the circular map, markers, size and saved position. Standard mode restores the ring immediately."
  },
  {
    "date": "2026-12-08",
    "title": "Preserve Environment Information placement across sessions",
    "summary": "Environment Information now retains legacy saved coordinates when an empty grouped layout entry exists, and its saved position is reapplied after town and dungeon details change."
  },
  {
    "date": "2026-12-08",
    "title": "Keep charged ability icons colored in town",
    "summary": "F, G, and H icons now reflect their charge or cooldown state independently of town use restrictions. Fully charged artwork stays in color while the existing activation guards continue to prohibit those abilities in town."
  },
  {
    "date": "2026-12-08",
    "title": "Restore saved interface positions on character entry",
    "summary": "Apply the active UI layout profile after the character's login town has completed initialization, including asynchronous Act II-IV town loading. Saved positions, sizes, scale, and character overrides now appear before normal gameplay without opening Customize UI."
  },
  {
    "date": "2026-12-08",
    "title": "Preserve combat passives after creature removal",
    "summary": "In-flight projectiles and delayed blasts now resolve Sandkit and Castlekin on-hit effects using the target's active world, even if their source creature has been removed. Damage-over-time ticks remain non-recursive and retain their intended damage behavior."
  },
  {
    "date": "2026-12-08",
    "title": "Refine secondary action bar indicators",
    "summary": "Secondary icons now render above the shaded inner edge of their slot frames, restoring the original artwork's full color when ready. Icon state and ready indicators share one availability predicate in both action bar modes; unavailable abilities remain desaturated while perimeter progress stays visible."
  },
  {
    "date": "2026-12-08",
    "title": "Unify ring and necklace upgrade comparisons",
    "summary": "Every unequipped ring is assessed against all four ring slots, and jewelry highlights, Shift comparison tooltips, and right-click equipping share the same whole-loadout result. Necklace upgrades now receive matching comparisons and meaningful-upgrade checks; recommendations refresh after each equipment change."
  },
  {
    "date": "2026-12-07",
    "title": "Refine the standard action bar layout",
    "summary": "Move the experience bar and key panels down, align the health and resource globes with the lower frame, and place the special ability buttons above the first action slots. Compact mode is unchanged."
  },
  {
    "date": "2026-12-07",
    "title": "Redesign the enemy target frame",
    "summary": "The enemy target frame now uses a transparent portrait-and-health layout with the level on the portrait. Show Enemy Information controls names and combat details, and Customize UI keeps the visible frame bounds aligned."
  },
  {
    "date": "2026-12-07",
    "title": "Rebalance Pyramid equipment rewards",
    "summary": "Reduce equipment drops from ordinary and champion enemies and standard Pyramid chests. Remove duplicated extra raid-boss equipment tables there while preserving their gold and other rewards, and keep final-boss chests fully rewarding."
  },
  {
    "date": "2026-12-07",
    "title": "Stop mouse attacks when their button is released",
    "summary": "Normal LMB/RMB release preserves fast clicks while stopping held repeats and cancelling only that button’s queued casts. Pointer cancellation, lost capture, and focus loss clear stale input; committed attacks and timed channels finish normally."
  },
  {
    "date": "2026-12-07",
    "title": "Tighten the compact action bar",
    "summary": "Compact mode moves the experience bar and action slots closer together at the bottom of the screen, aligns the special ability buttons above the first slots, and hides their key and status labels while retaining their artwork, cooldown rings, and tooltips. Standard mode and saved custom positions remain unchanged."
  },
  {
    "date": "2026-12-07",
    "title": "Keep customized HUD elements on-screen",
    "summary": "Customize UI now converts saved screen positions through transformed and zoomed HUD containers, keeps oversized elements proportionally within the visible area, and aligns editor outlines with the rendered controls as screen dimensions change. Existing layout profiles and preferences are preserved."
  },
  {
    "date": "2026-12-07",
    "title": "Refine Configuration controls and audio levels",
    "summary": "Keyboard bindings are grouped by purpose with compact key buttons and ordered skill slots. Audio now puts Master Volume first, separates Music and Ambience levels, and adapts its complete controls to narrow layouts; existing audio preferences and presets are retained."
  },
  {
    "date": "2026-12-07",
    "title": "Organize and search Configuration settings",
    "summary": "Configuration now groups existing options into focused categories, with searchable labels, descriptions, keywords and aliases. Search results jump to and highlight the matching control; scoped resets restore shipped defaults while the all-settings reset leaves characters and progression untouched. Existing preference keys and display scaling are preserved."
  },
  {
    "date": "2026-12-06",
    "title": "Add resolution-aware interface presets",
    "summary": "Add Automatic, standard-resolution, ultrawide and Custom display presets. UI panels, dialogs, HUD surfaces, floating damage numbers and loot labels adapt to viewport layout; custom interface and font scales save immediately and leave camera and world rendering unchanged."
  },
  {
    "date": "2026-12-06",
    "title": "Make elevated Forbidden Sanctum portals accessible",
    "summary": "Sanctum spawn points in the nine Castle Velscour Spires variants now require player-sized collision clearance and a walkable route. Elevated portal artwork remains selectable through the shared pointer hit testing."
  },
  {
    "date": "2026-12-06",
    "title": "Keep Phobos Hearthstone visits and depth-scaled rewards",
    "summary": "Hearthstone now opens a temporary town visit during a Phobos Expedition, preserves the expedition world and departure point, and keeps the timer running in town; expiry closes the return portal and finalizes the run. All Phobos reward sources use the depth captured at expedition entry, including meaningful weighted current-tier equipment chances and lower eligible tiers."
  },
  {
    "date": "2026-12-06",
    "title": "Retire Heirlooms and add Class Relics",
    "summary": "Heirloom equipment and its Reliquary collection have been retired with a one-time save cleanup that removes old items and discoveries without replacements. Trinkets are now universal, while all 19 classes can find named-ability Class Relics from Tier 5 onward; the Reliquary keeps its tab position as a class and ability-filterable collection. Nineteen original 3×3 sheets provide 171 tier-mapped Class Relic icons."
  },
  {
    "date": "2026-12-06",
    "title": "Refine Phobos expedition routes and death failure",
    "summary": "Phobos gains a continuous, explored cobblestone route from its entry to the city gate, with matching TAB map and minimap terrain; castle walls retain only their upper and lower fifths without stretching the masonry. Character death now immediately fails the expedition, forfeits spent keys and unclaimed loot, preserves collected rewards and experience, applies normal death progression, returns the character to town and records a persistent failure summary."
  },
  {
    "date": "2026-12-06",
    "title": "Replace Unbound Exploration with Phobos Expeditions",
    "summary": "Abyssal Keys now commit to 20–150 minute expeditions in the restored full-sized Phobos city. Runs use a fresh saved seed, preserve their timer and world state across reloads, scale from character progression, and return safely on completion or departure. Phobos has three times the original reachable chest density and elevated equipment, gold, gem, and Sigil rewards; keys cannot drop inside. Unbound Exploration and its separate Velscour rematch are retired, while existing Slayer purchases now improve Phobos damage."
  },
  {
    "date": "2026-12-06",
    "title": "Add campaign tower variants and walkable Spires",
    "summary": "Schedule Rimeglass in Act III, the remaining Serpentine Tower variants in Act IV, Moonlit Barrens once in Act III, and Burning River Wall in Act I. Consolidate Castle Velscour Floors 082–090 into The Bone, Blood and Shadow Spires, remove those floors from Infinite Endgame, and replace their launch crossings with continuous walkable bridges."
  },
  {
    "date": "2026-12-06",
    "title": "Restore original City State Phobos",
    "summary": "The original 344×204 Phobos city generator is restored with eleven districts, buildings, street encounters, named bosses, treasure and exploration. Phobos variants are removed from campaign rotations, and the full city is reserved outside campaign and random Infinite Endgame selection. Existing campaign length, milestones and progression are preserved."
  },
  {
    "date": "2026-12-06",
    "title": "Correct class-specific resource globe colors",
    "summary": "The textured resource globe now applies each class's established color across the liquid core, preventing pale source-blue pixels from showing through. Class changes refresh immediately while the original texture, highlights, depletion mask, and metallic frame remain intact."
  },
  {
    "date": "2026-12-05",
    "title": "Correct action bar globe and overlay rendering",
    "summary": "Health and resource values are centered within their globes, which now render above the central rail. New gritty liquid texture preserves each class's resource color, depletion stays inside the liquid, and compact keybinds, potion counts, cooldowns, and F/G/H indicators have dedicated unclipped positions."
  },
  {
    "date": "2026-12-05",
    "title": "Refine dark fantasy action bar artwork",
    "summary": "Textured liquid-glass globes now sit inside detailed aged-metal bezels, with painterly railwork, individual Gothic slot and shortcut frames, an ornate experience rail, and a connected base for F/G/H indicators. The shared theme remains class-neutral and keeps colors, items, keys, and progress dynamically rendered."
  },
  {
    "date": "2026-12-05",
    "title": "Polish action bar slots and shortcut display",
    "summary": "The action bar is rebuilt from reusable dark-metal components for all 18 slots, with a continuous experience rail and a shared theme foundation. Potion slots use ranked art only when stocked, key labels follow rebinding, and standard panels or compact corner labels are selectable. Resource globe fills render independently in each class’s established color."
  },
  {
    "date": "2026-12-05",
    "title": "Retire unranked potions and set orb rank by depth",
    "summary": "Legacy potion stock migrates to Rank I without changing totals, and all potion-related achievements use rank-specific artwork. Orb drops now always use the single highest rank eligible for their dungeon depth; existing orb drop chances and quantities are unchanged."
  },
  {
    "date": "2026-12-05",
    "title": "Expand collectible orbs to 20 progression ranks",
    "summary": "Health, Mana, Rejuvenation, and Fury Orbs now follow the potion depth brackets through Rank XX. Twenty new reusable transparent frames render lazily with single- or split-color cores; pickup remains immediate and existing drop odds are preserved."
  },
  {
    "date": "2026-12-04",
    "title": "Expand potions to 20 progression ranks",
    "summary": "Health, mana, rejuvenation, and fury potions now scale through Rank XX, unlocking every 25 depths. Existing stocks migrate without loss, rank-aware potions flow through drops and merchants, and matching transparent artwork loads on demand."
  },
  {
    "date": "2026-12-04",
    "title": "Fix multi-second freezes in Castle levels",
    "summary": "Castle palette swaps no longer force GPU-backed canvas readbacks: Heavenly enemy sprites use readback-friendly canvases, and Castle grit and ground palettes avoid per-tile pixel sampling. Floor warm-up is incremental, and wall-clock diagnostics persist long frame gaps with Castle loading-stage context."
  },
  {
    "date": "2026-12-04",
    "title": "Rebalance Altar of Heresy modifiers",
    "summary": "Ambush Weather is replaced by Graven Burden, Unholy Resilience now restores 2% of enemy maximum life per second outside damage suppression, Hostile Terrain costs one dot, and Affix Cascade gains that dot. The total Heresy rank remains 75."
  },
  {
    "date": "2026-12-04",
    "title": "Price equipment by its actual properties",
    "summary": "Equipment vendor values now reflect rolled stats, base damage or armor, sockets, socketed gems, Glyphwords, Covenants and unique powers. Sale quotes stay below discounted purchase prices, and Buyback retains the exact original proceeds."
  },
  {
    "date": "2026-12-04",
    "title": "Add vendor-specific buyback tabs",
    "summary": "Items sold to a vendor can be repurchased there for the gold received, including partial gem stacks. Buyback records remain available across vendor windows in the same zone and character session, then clear on zone or character changes."
  },
  {
    "date": "2026-12-04",
    "title": "Target jewelry augments to individual skills",
    "summary": "Ring and necklace augments now name one compatible ability. Multiplicity grants a fixed +1 per affix, Echo excludes summons and pets, and existing broad jewelry augments migrate once without changing unrelated item properties."
  },
  {
    "date": "2026-12-04",
    "title": "Rebalance base armor across equipment tiers",
    "summary": "Armor now scales independently with item level and equipment tier across all armor slots. Tier progression remains meaningful after item level 100, while low-level high-tier armor no longer gains inflated virtual levels; existing character and Reliquary armor is migrated once with verified backups."
  },
  {
    "date": "2026-12-04",
    "title": "Standardize set item stats and modifiers",
    "summary": "Covenant set pieces now use the regular equipment roll for their slot, tier, item level, and class. A one-time backed-up save migration replaces legacy set-only stat lines while preserving item identity, set membership, sockets, gems, and upgrades; set bonuses remain separate."
  },
  {
    "date": "2026-12-04",
    "title": "Fix right-click ring equipping and full-loadout comparisons",
    "summary": "Right-click equips a ring into an eligible empty slot or replaces the unlocked ring with the best whole-loadout gain. Comparisons account for class-relevant stats, socketed gems, free socket capacity and set-bonus stat changes; locked rings and non-upgrades are protected."
  },
  {
    "date": "2026-12-04",
    "title": "Fix source-less hazard damage and combat update exceptions",
    "summary": "Environmental damage now handles missing owners safely, and delayed hazards preserve their hostile team through impact so they reach the intended targets. Regression coverage exercises source-less and dead-source hazards, projectile hits, persistent areas, and rapid Ranger, pet, and projectile damage."
  },
  {
    "date": "2026-12-04",
    "title": "Rebalance equipment socket capacity by slot and tier",
    "summary": "Equipment socket limits now follow the approved equipment-slot and Tier 1–20 table. Saved excess gems and Sigils are recovered safely, special gear follows the same caps, and the Jeweler no longer lists the removed legacy limits."
  },
  {
    "date": "2026-12-09",
    "title": "Add six persistent Inventory sorting modes",
    "summary": "The Inventory Sort button cycles through tier, item type, item level, class relevance, Covenant set, and vendor value ordering. Sorting stays deterministic, consolidates compatible stacks within limits, pins locked items, and remembers the selected mode.",
  },
  {
    "date": "2026-12-03",
    "title": "Prioritize inventory equipment recommendations",
    "summary": "Skill Synergy recommendations now favor eligible higher-tier gear, class-specific sets receive purple priority only for their intended class, and inventory glow controls remain on one row during vendor interactions."
  },
  {
    "date": "2026-12-03",
    "title": "Restore Velscour boss targeting",
    "summary": "Make Velscour targetable when his vulnerable phase begins, restore click and summon attack eligibility, and place his phase-one landing point in a clear area of the arena."
  },
  {
    "date": "2026-12-03",
    "title": "Improve environment-specific frame-stutter diagnostics",
    "summary": "Unified Developer Mode reports now retain bounded per-environment p50/p90/p95/p99/p99.9 frame, update, render, and browser-gap distributions plus 16.67/33.33/50/100 ms counts. CPU utilization and GPU completion timings are explicitly marked unavailable when the browser cannot measure them; a Playwright workload samples town, Keep, and outdoor gameplay."
  },
  {
    "date": "2026-12-03",
    "title": "Reduce Tessariel's Keep progression and panel overhead",
    "summary": "Keep quest completion remains event-driven, but Deed checks now use metric indexes instead of scanning the full catalog for every event. The Keep panel skips unchanged global refreshes, and unified performance reports record quest evaluations, Keep DOM builds, saves, Keep NPC frame costs, long tasks, and browser-supported garbage collection."
  },
  {
    "date": "2026-12-02",
    "title": "Redistribute Tier 1–20 equipment progression",
    "summary": "Centralize the finalized core, perk, socket, Enchanter, augment, legendary and power budgets for all 14 equipment categories; migrate saved gear transactionally with backups and exact recovery; preserve trinket-only powers and existing acquisition weights."
  },
  {
    "date": "2026-12-02",
    "title": "Fix stamped equipment artwork startup validation",
    "summary": "Validate the cache-busted artwork URL's normalized asset path while retaining stamped URLs for loading. Assemble expected paths from segments so Pages stamping leaves validation rules intact, and test the actual stamped registry and shipped assets before deployment."
  },
  {
    "date": "2026-12-02",
    "title": "Fix equipment icons, combat deaths, hazard updates, and vendor layouts",
    "summary": "Keep delayed hits from damaging detached cross-world enemies, make lethal enemy effects safe after world detachment, resolve equipment icons through valid category fallbacks while artwork loads, snapshot hazard updates and route cleanup through world lifecycle methods, and restore the complete five-row equipment grid during vendor interactions."
  },
  {
    "date": "2026-12-02",
    "title": "Complete the equipment tier and legendary trinket overhaul",
    "summary": "Use Tier 1–20 profiles for all equipment, add 20 ring and 18 necklace artworks, class-weighted legendary trinkets for all 19 classes, accurate gear comparisons, empty-slot silhouettes, one Enchanter stat, and backup-gated recovery of legacy gear and socket contents."
  },
  {
    "date": "2026-12-02",
    "title": "Make Castle gate objective guardians Unique",
    "summary": "Promote only the Siege Commander and Graveyard Hexer to the existing Unique rank, validate their reachable placements across Castle variants, bind gate completion to stable guardian IDs, and preserve gate and guardian state when restoring the same encounter."
  },
  {
    "date": "2026-12-01",
    "title": "Replace Phoenix Shrine resurrection with a companion",
    "summary": "Summon one 60-second floor-bound Phoenix that follows and attacks hostiles, scales from character weapon and damage stats plus Infinite Endgame depth, refreshes instead of duplicating, ignores summon affixes and capacity, and cleans up on expiry, death, or area change."
  },
  {
    "date": "2026-12-01",
    "title": "Scale Forbidden Sanctums to each character's progression",
    "summary": "Use the same character-only depth boundary as the town portal, refresh cached challenge worlds when the character or depth changes, restore progression safely, prevent Sanctum raid encounters from dropping Abyssal Keys, and require confirmation before repairing ambiguous legacy Ranger progression."
  },
  {
    "date": "2026-12-01",
    "title": "Correct Echo, Colossus, and Multiplicity summon compatibility",
    "summary": "Classify skills centrally; prevent Echo from repeating movement, summon, and buff abilities; give each Multiplicity affix one stable learned summon-capacity target; and apply capped item-level Colossus damage and size bonuses to living and newly created summons."
  },
  {
    "date": "2026-12-01",
    "title": "Fix Pirate Seas runtime module resolution",
    "summary": "Register the sea and ship core modules alongside fleet modules, reject invalid paths before import, execute the stamped module graph before Pages upload, and report module resolution and import failures through unified diagnostics."
  },
  {
    "date": "2026-12-01",
    "title": "Tessariel’s Keep frame pacing",
    "summary": "Warm seeded brazier frames and static window-light rasters during entry, optimize the Sacred Flame raster without changing pixels, crop light shafts to the visible view, and correlate Keep effect work with captured frame spikes."
  },
  {
    "date": "2026-12-01",
    "title": "Share Infernal Mark experience progression across characters",
    "summary": "Move level-100 XP-earned Mark thresholds and progress into the account save, with a backed-up migration that preserves lifetime counters and avoids summing partial remainders."
  },
  {
    "date": "2026-11-17",
    "title": "Align altar collision with marked base point",
    "summary": "Move the altar collision from the front of the floor seal to the lower-center stone base."
  },
  {
    "date": "2026-11-17",
    "title": "Fix altar size and center collision at the base",
    "summary": "Shrink the altar further and move collision onto its base."
  },
  {
    "date": "2026-11-17",
    "title": "Scale down and add collision to the Heresy altar",
    "summary": "Shrink the altar and add a solid collision tile beneath its stone base."
  },
  {
    "date": "2026-11-17",
    "title": "Use the reference art for the Altar of Heresy",
    "summary": "Add a transparent, isometric pixel-art altar sprite directly adapted from the provided Gothic Demon Altar reference."
  },
  {
    "date": "2026-11-17",
    "title": "Make the Altar of Heresy more prominent",
    "summary": "Enlarge the ritual altar so its arch, horned crest, candles, and floor seal stand out in town."
  },
  {
    "date": "2026-11-17",
    "title": "Redesign the Altar of Heresy",
    "summary": "Replace the small obelisk marker with a horn-crowned ritual arch and layered stone base."
  },
  {
    "date": "2026-11-17",
    "title": "Place Dark Forest events in side clearings",
    "summary": "Place the Dark Forest's random event in one of the six recently added north/south side clearings."
  },
  {
    "date": "2026-11-17",
    "title": "Trigger random events when entering their area",
    "summary": "Remove the clickable pylon-style event marker from dungeon and special-map event setup."
  },
  {
    "date": "2026-11-17",
    "title": "Add optional Dark Forest side clearings",
    "summary": "Keep the six main-path landmarks and add six walkable side clearings, three north and three south."
  },
  {
    "date": "2026-11-17",
    "title": "Refresh title screen updates from GitHub on entry",
    "summary": "Refresh Recent Changes from GitHub whenever the title screen opens."
  },
  {
    "date": "2026-11-17",
    "title": "Add random events across dungeons and other maps",
    "summary": "Add the complete 50-event catalog with rarity weighting and interactive event logic."
  },
  {
    "date": "2026-11-17",
    "title": "Cap gambler gear tiers by depth",
    "summary": "Cap Gambler gear at the tier currently unlocked by the character’s campaign depth."
  },
  {
    "date": "2026-11-17",
    "title": "Show merged feature PRs in title feed",
    "summary": "Show merged feature PRs in the title feed and exclude open or unmerged work."
  },
  {
    "date": "2026-11-17",
    "title": "Add 50 shrine and world objects",
    "summary": "Add 50 interactive shrine and world-object types using existing biome assets and effects."
  },
  {
    "date": "2026-11-16",
    "title": "Show all major updates in recent changes",
    "summary": "Expand the title feed with feature updates from every page of merged PR history and a complete offline snapshot."
  },
  {
    "date": "2026-11-16",
    "title": "Refresh title screen recent changes from GitHub",
    "summary": "Refresh the title-screen Recent Changes list from major feature commits on the fork's main branch."
  },
  {
    "date": "2026-11-16",
    "title": "Revise campaign acts, level ranges, and finales",
    "summary": "Reshape campaign acts and depth ranges, add Sea of Sand and Tower routes, and place finale bosses at depths 96 through 500."
  },
  {
    "date": "2026-11-16",
    "title": "Clarify The Dig and place Dark Forest landmarks on route",
    "summary": "Add persistent gold circles to The Dig caches, matching the area where the player must stand; completed caches are marked in muted green."
  },
  {
    "date": "2026-11-16",
    "title": "Keep chat messages visible twice as long",
    "summary": "Double the time game chat/log messages remain visible before fading."
  },
  {
    "date": "2026-11-16",
    "title": "Add level-name teleport shortcut to Contact Velscour",
    "summary": "Let players enter any listed campaign or named special-area display name in Contact Velscour to teleport directly there, ignoring case and punctuation."
  },
  {
    "date": "2026-11-16",
    "title": "Add gameplay updates and distinct Paladin skill sounds",
    "summary": "Add four Dark Forest mazes and six landmarks, raise the middle skill row to level 15 with a one-time respec, and add distinct Paladin skill sounds."
  },
  {
    "date": "2026-11-16",
    "title": "Add optional Dark Forest labyrinths and breakable loot",
    "summary": "Restore two full-size optional labyrinth detours north and south of the Dark Forest’s main route, each with an accessible entrance and a reward chest; update the level descriptions to explai"
  },
  {
    "date": "2026-11-16",
    "title": "Add resource orbs and specialized chest rewards",
    "summary": "Add Rejuvenation and Fury Orbs with the matching potion effects and colors, and tune them to be rarer than Health and Mana Orbs."
  },
  {
    "date": "2026-11-16",
    "title": "Add Shift gear tooltip comparison",
    "summary": "Holding Shift over identified gear in the backpack, vendor stock, Storage Chest, or Reliquary opens a second tooltip for the currently equipped matching item."
  },
  {
    "date": "2026-11-16",
    "title": "Publish local Velscour gameplay updates",
    "summary": "Replace the gilded critter atlas with four cropped row sprites and use the ground/flying row layout."
  },
  {
    "date": "2026-11-16",
    "title": "Prevent neighboring art leaking into gilded fairy",
    "summary": "Add a guarded crop for the Treasure Fairy atlas cell, which sits against neighboring sprites."
  },
  {
    "date": "2026-11-16",
    "title": "Raise first gilded critter tutorial and connect it",
    "summary": "Move the first gilded critter tutorial higher above the critter."
  },
  {
    "date": "2026-11-16",
    "title": "Reduce gilded critter size and remove arrows",
    "summary": "Reduce the detailed atlas critters from 76 to 48 screen pixels, and bring the legacy rendering fallbacks down to a similar size."
  },
  {
    "date": "2026-11-16",
    "title": "Use detailed tier-tinted art for gilded critters",
    "summary": "Add a transparent 5×4 sprite atlas using the supplied grayscale critter artwork."
  },
  {
    "date": "2026-11-16",
    "title": "Show one general gilded critter tutorial per character",
    "summary": "Return the pause-and-collect tutorial to the character's first gilded critter encounter only."
  },
  {
    "date": "2026-11-16",
    "title": "Adjust first skill recommendation wording",
    "summary": "Change “we strongly recommend” to “it is strongly recommended that you pick” in the first-skill popup."
  },
  {
    "date": "2026-11-16",
    "title": "Clarify the first skill recommendation",
    "summary": "Explain the steps in order: open the Skill Tree, choose and learn a starting skill, then use it on LMB."
  },
  {
    "date": "2026-11-16",
    "title": "Improve gilded critter tutorials and markers",
    "summary": "Track which gilded critter species each character has encountered and show the pause-and-collect tutorial once for each species."
  },
  {
    "date": "2026-11-16",
    "title": "Remove the circled plus badge from gilded critters",
    "summary": "Remove the circled plus reward badge from resource-reward critters."
  },
  {
    "date": "2026-11-16",
    "title": "Allow every gilded critter tier at any depth",
    "summary": "Allow all 20 gilded critter color tiers to roll at every dungeon depth."
  },
  {
    "date": "2026-11-16",
    "title": "Expand gilded critters with 20 species and rewards",
    "summary": "Expand the gilded critter roster to 20 species with distinct movement patterns, using existing game sprites and baked critter art."
  },
  {
    "date": "2026-11-16",
    "title": "Expand dungeon affixes to 257 entries",
    "summary": "Add 99 unique affixes, expanding the catalog from 158 to 257, with matching hazards and combat effects."
  },
  {
    "date": "2026-11-16",
    "title": "Keep Mana Potions mana-only",
    "summary": "Mana Potions restore 50% Mana over 2 seconds for every class."
  },
  {
    "date": "2026-11-16",
    "title": "Improve potion resource recovery and Elixir of Fury haste",
    "summary": "Healing Potion restores 45% Life over 2 seconds; Rejuvenation restores 35% Life and Mana instantly."
  },
  {
    "date": "2026-11-16",
    "title": "Keep campaign depth after death",
    "summary": "Stop campaign deaths from resetting the hero to the start of the current five-depth block."
  },
  {
    "date": "2026-11-16",
    "title": "Widen town storage windows to remove horizontal scrollbars",
    "summary": "Widen the desktop Storage Chest and Jewel Box windows slightly so their 10-column item grids fit without overflowing."
  },
  {
    "date": "2026-11-16",
    "title": "Make Treasure Imps tougher and escape corners",
    "summary": "Increase Treasure Imp health from 9× to 15× its base health so it takes longer to kill."
  },
  {
    "date": "2026-11-16",
    "title": "Finish level entry while monster art loads",
    "summary": "Load monster art in the background so it no longer delays dungeon entry."
  },
  {
    "date": "2026-11-16",
    "title": "Pause gameplay during level loading",
    "summary": "Pause game updates, rendering, and held input while the loading overlay is active, including the hidden-page worker ticker."
  },
  {
    "date": "2026-11-16",
    "title": "Make Mountainside and Snowy Summit separate depths",
    "summary": "Keep Mountainside as a standalone Act 3 depth and open its normal exit after defeating the Summit Warden."
  },
  {
    "date": "2026-11-16",
    "title": "Make the Forsaken Wilds a boss-gated dungeon",
    "summary": "Remove the Forsaken Wilds' scenario shrine and objective workflow."
  },
  {
    "date": "2026-11-16",
    "title": "Fix macro function-key capture",
    "summary": "Capture remapped keys at the window's capture phase so key presses are handled before the game's normal input listener."
  },
  {
    "date": "2026-11-16",
    "title": "Move macro keybinds into Controls settings",
    "summary": "Move macro key assignment from the limited dropdown into Settings → Controls."
  },
  {
    "date": "2026-11-16",
    "title": "Add customizable keyboard bindings",
    "summary": "Add a Controls tab in Settings for remapping movement, skill bar slots 1–=, interface actions, and potion actions."
  },
  {
    "date": "2026-11-16",
    "title": "Expand visuals for more affix mechanics",
    "summary": "Add clearer elemental telegraphs, death effects, arrival rings, teleport effects, and enemy shield pulses."
  },
  {
    "date": "2026-11-15",
    "title": "Improve visual effects for dungeon affixes",
    "summary": "Render fire area affixes as molten pools with glowing lava, cracks, and cooled edges."
  },
  {
    "date": "2026-11-15",
    "title": "Show active affixes beside current depth",
    "summary": "Add a dedicated affix line below the current depth and biome in the top-left HUD."
  },
  {
    "date": "2026-11-15",
    "title": "Show vendor value on inventory item tooltips",
    "summary": "Treat the inventory tooltip's zero price placeholder as no purchase price, allowing the vendor value line to appear for Backpack and Gem Bag items."
  },
  {
    "date": "2026-11-15",
    "title": "Add deposit all and withdraw all to town storage",
    "summary": "Add Deposit All and Withdraw All actions to the Storage Chest, Jewel Box, and each unlocked Reliquary vault tab."
  },
  {
    "date": "2026-11-15",
    "title": "Show vendor sell value in item tooltips",
    "summary": "Show the actual vendor payout in item tooltips for sellable gear, gems, music sheets, and banner kits."
  },
  {
    "date": "2026-11-15",
    "title": "Make dungeon affixes readable on destination cards",
    "summary": "Show each affix's complete description on the post-dungeon destination cards instead of shortening it."
  },
  {
    "date": "2026-11-15",
    "title": "Make gear tier labels larger and unboxed",
    "summary": "Increase the gear tier marker from 8px to 11px."
  },
  {
    "date": "2026-11-15",
    "title": "Label gear quality as tiers 1 through 20",
    "summary": "Rename the 20 gear quality labels to Tier 1 through Tier 20 while keeping their existing quality colors, unlock depths, and balance values."
  },
  {
    "date": "2026-11-15",
    "title": "Show full affix descriptions in depth picker",
    "summary": "Show the complete affix description in the campaign depth picker instead of truncating it after a few words with an ellipsis."
  },
  {
    "date": "2026-11-15",
    "title": "Show Eternal Breach destination in depth picker",
    "summary": "Show the Eternal Breach floor as the actual destination when a campaign depth is routed through a Breach interlude."
  },
  {
    "date": "2026-11-15",
    "title": "Make dangerous affixes easier to read",
    "summary": "Add clear ground outlines for damaging affix fields, including on-death pools and boss aftershocks."
  },
  {
    "date": "2026-11-15",
    "title": "Allow dragging items between equipped slots",
    "summary": "Allow an equipped item to be dragged to another compatible equipment slot."
  },
  {
    "date": "2026-11-15",
    "title": "Keep gear quality colors off gem icons",
    "summary": "Remove gear quality border/background classes from regular and special gem icons."
  },
  {
    "date": "2026-11-15",
    "title": "Make the Altar of Heresy available from the start",
    "summary": "Allow every character to enable or disable Heresies at the Altar from the beginning."
  },
  {
    "date": "2026-11-15",
    "title": "Widen storage panels to remove horizontal scrollbars",
    "summary": "Widen the desktop Storage Chest, Reliquary, and Jewel Box panels to 500px."
  },
  {
    "date": "2026-11-15",
    "title": "Restore the original Castle route with a guardian boss",
    "summary": "Restore the original full-size Castle generator, including its real masonry walls, moat, drawbridge, gatehouses, towers, keep, and halls."
  },
  {
    "date": "2026-11-15",
    "title": "Build a walled route through the Castle",
    "summary": "Add two continuous, collision-backed battlement walls along the route."
  },
  {
    "date": "2026-11-15",
    "title": "Restore the Castle as a full-size guardian dungeon",
    "summary": "Restore the Castle map to 336 × 304 and build a broad, open route from the southwest entry to a northeast guardian."
  },
  {
    "date": "2026-11-15",
    "title": "Add 20 depth-gated gear quality tiers",
    "summary": "Replace the seven gear qualities with the requested 20 color-named qualities, unlocking at depths 1 through 456."
  },
  {
    "date": "2026-11-15",
    "title": "Restore the Dark Forest's original size and enemy population",
    "summary": "Restore the Dark Forest to its original 192×192 map size and original-scale tree density."
  },
  {
    "date": "2026-11-15",
    "title": "Fix launch-blocking Dark Forest quest syntax",
    "summary": "Correct the malformed Forest Guardian objective text in the Quest Log."
  },
  {
    "date": "2026-11-15",
    "title": "Replace Dark Forest trials and labyrinths with a boss route",
    "summary": "Removed Forest glades, trials, Heartwood objectives, and labyrinth generation."
  },
  {
    "date": "2026-11-15",
    "title": "Reduce enemy and chest density in the compact Dark Forest",
    "summary": "Limit the compact Dark Forest to at most eight regular enemy packs (32 enemies maximum), keeping one nearby guard pack for each labyrinth where available."
  },
  {
    "date": "2026-11-15",
    "title": "Compact the Dark Forest and Castle maps",
    "summary": "Shrink the Dark Forest to 48×48 tiles and the Castle to 84×76 tiles."
  },
  {
    "date": "2026-11-15",
    "title": "Make repeat dungeon ambushes rare and AFK-gated",
    "summary": "Gate repeat ambushes behind player inactivity, space attempts out, and wait for nearby enemies to clear."
  },
  {
    "date": "2026-11-15",
    "title": "Delay gilded critter tutorial until it fully appears",
    "summary": "Wait one full second after a gilded critter spawns before showing the first-time tutorial and pausing the game, so its entrance effects finish."
  },
  {
    "date": "2026-11-15",
    "title": "Polish gilded critter and first-skill tutorials",
    "summary": "Wait until the first gilded critter has been rendered before pausing, then hold it in place for the tutorial."
  },
  {
    "date": "2026-11-15",
    "title": "Add a first-time gilded critter tutorial",
    "summary": "Pause the game when a character first encounters a gilded critter and show a reward-specific popup above it."
  },
  {
    "date": "2026-11-15",
    "title": "Apply depth rarity limits to peddler gifts",
    "summary": "Route the Wandering Peddler's random gear through the existing depth-capped item roller."
  },
  {
    "date": "2026-11-15",
    "title": "Prevent movement abilities from double-casting",
    "summary": "Stop held keys and mouse buttons from repeating Blink, Dash, or Leap after cooldown."
  },
  {
    "date": "2026-11-15",
    "title": "Show experience progress on the action bar",
    "summary": "Draw the desktop XP track above the HUD artwork so its earned fill is visible."
  },
  {
    "date": "2026-11-15",
    "title": "Fix unlearned skill assignment after respec",
    "summary": "Stop respec from placing a class skill in LMB unless the character has learned it."
  },
  {
    "date": "2026-11-15",
    "title": "Add automatic cutscene and camera skip option",
    "summary": "Add an opt-in setting to automatically fast-forward cutscenes and scripted camera pans/zooms, including first-time scenes."
  },
  {
    "date": "2026-11-15",
    "title": "Charge all skills and scale their resource costs",
    "summary": "Charge mana for every non-Rage skill, including abilities marked free for skill-specific effects."
  },
  {
    "date": "2026-11-15",
    "title": "Unlock dropped item qualities by depth",
    "summary": "Gate ground gear qualities by campaign depth: Common at Depth 1, Uncommon 24, Rare 48, Epic 72, Legendary 96, Mythic 120, Abyssal 144."
  },
  {
    "date": "2026-11-15",
    "title": "Cap dropped item levels to character level",
    "summary": "Cap dropped gear, gems, and gear rewards to the character’s current level when generated."
  },
  {
    "date": "2026-11-14",
    "title": "Add automatic gear equip for empty slots",
    "summary": "Add a default-on Auto-equip gear in empty slots option under General settings."
  },
  {
    "date": "2026-11-14",
    "title": "Route campaign milestones through the Eternal Breach",
    "summary": "Remove the standalone Eternal Breach portal from Herrington Hollow and Sunscorch Oasis."
  },
  {
    "date": "2026-11-14",
    "title": "Keep Depth 1 and its starter chest on every entry",
    "summary": "Always send campaign Depth 1 to the standard Catacombs, even after a prior visit or death."
  },
  {
    "date": "2026-11-14",
    "title": "Start new characters in a standard dungeon",
    "summary": "Force a character's first campaign descent from the orange portal to the standard Catacombs dungeon."
  },
  {
    "date": "2026-11-14",
    "title": "Let players choose their first skill",
    "summary": "New characters keep one starting skill point and begin without learned skills or an ability assigned to LMB."
  },
  {
    "date": "2026-11-14",
    "title": "Show destination affixes in town portal",
    "summary": "Show the selected campaign depth’s affixes in the town portal, with a short description for each."
  },
  {
    "date": "2026-11-14",
    "title": "Replace Omens with world-effect affixes",
    "summary": "Remove the separate Omen preview and Omen gameplay roll."
  },
  {
    "date": "2026-11-14",
    "title": "Roll random affixes for every floor",
    "summary": "Roll a fresh set of random affixes for every destination floor, based on the existing depth milestones and five-affix cap."
  },
  {
    "date": "2026-11-14",
    "title": "Implement all 150 dungeon affixes",
    "summary": "Give the full 150-affix catalog gameplay effects across enemies, hazards, attacks, and bosses."
  },
  {
    "date": "2026-11-14",
    "title": "Implement depth-five enemy affixes",
    "summary": "Roll more dungeon affixes as the campaign advances, with a five-affix cap."
  },
  {
    "date": "2026-11-14",
    "title": "Add depth-based affix previews to level choices",
    "summary": "Replace the survival-time trigger with depth progression: after each five cleared depths, the upcoming destination gains one random affix (first at Depth 6)."
  },
  {
    "date": "2026-11-14",
    "title": "Add survival-based campaign dungeon affixes",
    "summary": "Add one random enemy affix for every five minutes survived in campaign dungeons, with a cap of five unique affixes."
  },
  {
    "date": "2026-11-14",
    "title": "Include Depth 500 in boss progression list",
    "summary": "Show all boss room progression depths from Depth 5 through the Depth 500 finale."
  },
  {
    "date": "2026-11-14",
    "title": "Show all boss room progression depths",
    "summary": "Show every regular boss room depth, from Depth 5 through Depth 495, from the start of a character's progression."
  },
  {
    "date": "2026-11-14",
    "title": "Remove remaining mobile gameplay paths",
    "summary": "Remove the virtual joystick, touch skill buttons, touch taps, and pinch gestures."
  },
  {
    "date": "2026-11-14",
    "title": "Remove first-person view and mobile skill-bar setting",
    "summary": "Remove first-person rendering and its related camera mode."
  },
  {
    "date": "2026-11-14",
    "title": "Add an independent ground loot label filter",
    "summary": "Add a ground-label filter with item rarity thresholds and gem grade selection, separate from auto-pickup."
  },
  {
    "date": "2026-11-13",
    "title": "Fix game launch syntax error",
    "summary": "Restore the missing method separator after portalChoice in src/game/game.js."
  },
  {
    "date": "2026-11-13",
    "title": "Remove Auto-play gameplay mode",
    "summary": "Remove the Auto-play button, P shortcut, stance controls/status, and automatic combat/progression loop from gameplay."
  },
  {
    "date": "2026-11-13",
    "title": "Make Velscour PC-only",
    "summary": "Rename the browser game to Velscour PC."
  },
  {
    "date": "2026-11-13",
    "title": "Fix Blink leaving Sky Ship boundaries",
    "summary": "Clamp Blink destinations on the Sky Ship to walkable deck tiles that can contain the player's full collision body."
  },
  {
    "date": "2026-11-13",
    "title": "Compact the action bar and experience bar",
    "summary": "Close the gap left by the removed backtick slot by shifting the remaining action slots, potions, RMB slot, and mana orb left by one slot spacing without shrinking them."
  },
  {
    "date": "2026-11-13",
    "title": "Remove backtick from the action bar",
    "summary": "Remove the backtick/tilde slot from the action bar and stop registering the Backquote key for skill use."
  },
  {
    "date": "2026-11-13",
    "title": "Remove standalone Velscour Defense game mode",
    "summary": "Remove the separate Velscour Defense app and all 84 of its tracked files."
  },
  {
    "date": "2026-11-13",
    "title": "Fix cooldown shadow clipping",
    "summary": "Keep desktop cooldown shading inside each skill icon."
  }
];
