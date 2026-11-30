// Timed Infinite Endgame rules. Every selectable base environment resolves to a
// named family; variant overrides are explicit and inherit the family defaults.
import { BIOMES, BETA_BIOMES, SCORPION_KING_PYRAMID_BIOME, CASTLE_VELSCOUR_ENDGAME_BIOMES, CASTLE_KEEP_ENDGAME_BIOMES } from './biomes.js';

export const ENDGAME_RUN_CONFIG_VERSION = 2;
export const ENDGAME_TIMER_FAMILIES = Object.freeze({
  forsaken_wilds: { minutes: 8, forces: 0.70 },
  dark_forest: { minutes: 10, forces: 0.70 },
  castle: { minutes: 10, forces: 0.75 },
  castle_keep: { minutes: 8, forces: 0.75 },
  sea_of_sand: { minutes: 12, forces: 0.70 },
  scorpion_king_pyramid: { minutes: 12, forces: 0.75 },
  great_hunt: { minutes: 10, forces: 0.70 },
  serpentine_tower: { minutes: 12, forces: 0.70 },
  mountainside: { minutes: 10, forces: 0.70 },
  depths_edge: { minutes: 10, forces: 0.75 },
  snowy_summit: { minutes: 12, forces: 0.75 },
  endless_siege: { minutes: 12, forces: 0.80 },
  pirate_seas: { minutes: 12, forces: 0.75 },
  sky_lanes: { minutes: 12, forces: 0.75 },
  iron_express: { minutes: 10, forces: 0.80 },
  deep_rail_mines: { minutes: 10, forces: 0.75 },
  phobos: { minutes: 15, forces: 0.75 },
  castle_velscour: { minutes: 15, forces: 0.75 },
  broken_spires: { minutes: 15, forces: 0.70 },
  sheer_drops: { minutes: 12, forces: 0.70 },
  ordinary_dungeon: { minutes: 8, forces: 0.75 },
});

// Known exceptionally large/vertical variants receive room-aware overrides.
// Unknown future variants safely inherit a verified base-family configuration.
export const ENDGAME_VARIANT_OVERRIDES = Object.freeze({
  'dark_forest:large_labyrinth': { minutes: 12, forces: 0.70 },
  'dark_forest:deep_wood': { minutes: 11, forces: 0.70 },
  'serpentine_tower:spire': { minutes: 14, forces: 0.70 },
  'snowy_summit:high_summit': { minutes: 14, forces: 0.75 },
  'skyship:storm': { minutes: 14, forces: 0.75 },
  'pirate_seas:shattered_coast': { minutes: 14, forces: 0.75 },
});

const FAMILY_RULES = [
  ['forsaken_wilds', id => id === 'overworld'],
  ['dark_forest', id => id === 'dark_forest'],
  ['castle_keep', id => id === 'castle_keep' || id.startsWith('castle_keep_')],
  ['castle', id => id === 'castle'],
  ['sea_of_sand', id => id === 'sea_of_sand'],
  ['scorpion_king_pyramid', id => id === 'scorpion_king_pyramid'],
  ['great_hunt', id => /hunt|badlands/i.test(id)],
  ['serpentine_tower', id => /tower/i.test(id)],
  ['mountainside', id => /mountain|alpine/i.test(id)],
  ['depths_edge', id => /depths_edge|cavern/i.test(id)],
  ['snowy_summit', id => /summit/i.test(id)],
  ['endless_siege', id => /siege/i.test(id)],
  ['pirate_seas', id => /pirate_seas|seaship/i.test(id)],
  ['sky_lanes', id => /skyship|sky_lanes/i.test(id)],
  ['iron_express', id => /iron_express|ghost_train/i.test(id)],
  ['deep_rail_mines', id => /mine|rail/i.test(id)],
  ['phobos', id => /phobos/i.test(id)],
  ['castle_velscour', id => /castle_velscour|velscour_castle/i.test(id)],
  ['broken_spires', id => /broken_spires|spire/i.test(id)],
  ['sheer_drops', id => /sheer|hanging_ossuary|drowned_precipice|red_canyon_tombs|gilded_abyss|rimefall_chasm|shardfall_rift|cloudbreak_cloister|stormbreak_bastion|cinder_spires|starless_rift/i.test(id)],
];

export const ENDGAME_ENVIRONMENT_CONFIGS = Object.freeze(Object.fromEntries(
  [...BIOMES, ...BETA_BIOMES, SCORPION_KING_PYRAMID_BIOME, ...CASTLE_VELSCOUR_ENDGAME_BIOMES, ...CASTLE_KEEP_ENDGAME_BIOMES].map((biome) => {
    const family = FAMILY_RULES.find(([, matches]) => matches(biome.id))?.[0] || 'ordinary_dungeon';
    const base = ENDGAME_TIMER_FAMILIES[family];
    return [biome.id, Object.freeze({ id: biome.id, family, minutes: base.minutes, forces: base.forces,
      boss: Object.freeze({ type: 'final-world-boss', required: true }),
      eligibleRanks: Object.freeze(['normal','champion','elite','unique','nemesis']),
      exclusions: Object.freeze(['treasure-imp','mimic','summon','companion','infinite-spawn','friendly']),
    })];
  }),
));

export function endgameRunConfig(biomeOrId, variantId = null) {
  const id = typeof biomeOrId === 'string' ? biomeOrId : biomeOrId?.id;
  const base = ENDGAME_ENVIRONMENT_CONFIGS[id];
  if (!base) return null;
  const override = variantId && ENDGAME_VARIANT_OVERRIDES[`${id}:${variantId}`];
  const v = override || {};
  return Object.freeze({ ...base, variant: variantId || null,
    limitMs: Math.max(60_000, Number(v.minutes ?? base.minutes) * 60_000),
    requiredForces: Math.max(0.5, Math.min(1, Number(v.forces ?? base.forces))),
    boss: base.boss,
  });
}

export function assertEndgameConfigs(biomeIds) {
  const missing = (biomeIds || []).filter((id) => !endgameRunConfig(id));
  if (missing.length) throw new Error(`Infinite Endgame environments lack run configurations: ${missing.join(', ')}`);
  return { checked: (biomeIds || []).length, configured: (biomeIds || []).length, missing };
}
