// Complete campaign schedule, Phobos retirement, and endgame eligibility audit.
import assert from 'node:assert/strict';
import {
  BIOME_BY_ID, CAMPAIGN_BOSS_ENVIRONMENTS, CAMPAIGN_ENVIRONMENT_ROTATIONS, CAMPAIGN_PHOBOS_DEPTHS,
  CASTLE_KEEP_ENDGAME_BIOMES, CASTLE_VELSCOUR_ENDGAME_BIOMES, DEPTH_BIOME_RANGES,
  DEPTH_DUNGEON_RANGES, ENDGAME_EXCLUDED_BIOME_IDS, ENDGAME_DUNGEON_IDS,
  PHOBOS_EXPEDITION_BIOME, BONE_BLOOD_SHADOW_SPIRE_FLOORS, BONE_BLOOD_SHADOW_SPIRES_BIOME,
  CAMPAIGN_SPECIAL_DEPTHS, biomesForDepth, drawBiome, biomeChoices, campaignBiomeForDepth,
  isCampaignPhobosDepth, syncSavedEndgamePool,
} from '../../src/data/biomes.js';
import { ACTS, FINAL_DEPTH } from '../../src/data/depth.js';
import { PHOBOS_VARIANTS } from '../../src/data/phobosfamily.js';

assert.equal(PHOBOS_EXPEDITION_BIOME.id, 'phobos_expedition');
assert.equal(isCampaignPhobosDepth(1), false);
assert.deepEqual(Object.values(CAMPAIGN_PHOBOS_DEPTHS).flat(), []);
assert.equal(DEPTH_BIOME_RANGES.length, FINAL_DEPTH);

for (let depth = 1; depth <= FINAL_DEPTH; depth++) {
  const act = ACTS.find((entry) => depth >= entry.start && depth <= entry.end);
  const expected = CAMPAIGN_BOSS_ENVIRONMENTS[depth] || campaignBiomeForDepth(depth);
  const range = DEPTH_BIOME_RANGES[depth - 1];
  assert.equal(range.start, depth);
  assert.equal(range.end, depth);
  assert.deepEqual(range.ids, [expected]);
  assert.ok(BIOME_BY_ID[expected], `Depth ${depth} resolves to a registered biome`);
  assert.deepEqual(biomesForDepth(depth), [expected]);
  assert.equal(drawBiome({}, depth), expected);
  assert.deepEqual(biomeChoices({}, depth), [expected]);
  assert.equal(range.act, act.act);
  assert.equal(isCampaignPhobosDepth(depth), false);
  assert.ok(!PHOBOS_VARIANTS.some((variant) => range.ids.includes(variant.id)));
}

for (const act of ACTS) {
  const cycle = CAMPAIGN_ENVIRONMENT_ROTATIONS[act.act];
  assert.ok(cycle.length > 1 && new Set(cycle).size === cycle.length);
  const assigned = DEPTH_BIOME_RANGES.slice(act.start - 1, act.end).map((range) => range.ids[0]);
  assert.ok(assigned.every((id) => id !== 'phobos_expedition' && !BIOME_BY_ID[id]?.phobos));
}
for (const [depth, id] of Object.entries(CAMPAIGN_BOSS_ENVIRONMENTS)) assert.deepEqual(biomesForDepth(Number(depth)), [id]);
assert.deepEqual(biomesForDepth(99), ['deep_mines']);
assert.deepEqual(biomesForDepth(FINAL_DEPTH), ['throne']);

const endgame = new Set(DEPTH_DUNGEON_RANGES[0].ids);
assert.deepEqual(endgame, ENDGAME_DUNGEON_IDS);
assert.ok(!endgame.has(PHOBOS_EXPEDITION_BIOME.id));
assert.ok(ENDGAME_EXCLUDED_BIOME_IDS.has(PHOBOS_EXPEDITION_BIOME.id));
assert.ok(PHOBOS_VARIANTS.every(({ id }) => BIOME_BY_ID[id] && !endgame.has(id)));
assert.equal(CASTLE_VELSCOUR_ENDGAME_BIOMES.length, 100);
assert.ok(CASTLE_VELSCOUR_ENDGAME_BIOMES.every(({ id }, i) => endgame.has(id) === !(i >= 81 && i <= 89)));
assert.ok(CASTLE_KEEP_ENDGAME_BIOMES.every(({ id }) => endgame.has(id)));
assert.deepEqual(BONE_BLOOD_SHADOW_SPIRE_FLOORS, [82,83,84,85,86,87,88,89,90]);
assert.equal(BONE_BLOOD_SHADOW_SPIRES_BIOME.name, 'The Bone, Blood and Shadow Spires');
assert.equal(endgame.has(BONE_BLOOD_SHADOW_SPIRES_BIOME.id), false);
assert.deepEqual(Object.keys(CAMPAIGN_SPECIAL_DEPTHS).map(Number), [17,56,68,78,82,84,90,94,96]);
assert.equal(campaignBiomeForDepth(17), 'endless_siege');
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[17].regionVariantId, 'river');
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[56].towerVariantId, 'rimeglass');
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[68].duneVariantId, 'moonlit');
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[82].biomeId, BONE_BLOOD_SHADOW_SPIRES_BIOME.id);
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[94].biomeId, BONE_BLOOD_SHADOW_SPIRES_BIOME.id);
assert.equal(DEPTH_BIOME_RANGES.slice(50,75).filter((range) => range.ids[0] === 'sea_of_sand').length, 1, 'Sea of Sand appears once in Act III');
assert.equal(DEPTH_BIOME_RANGES.slice(50,75).filter((range) => CAMPAIGN_SPECIAL_DEPTHS[range.start]?.duneVariantId === 'moonlit').length, 1, 'Moonlit Barrens is scheduled exactly once');
assert.deepEqual([78,84,90,96].map((depth) => CAMPAIGN_SPECIAL_DEPTHS[depth].towerVariantId).sort(), ['bloodstone','obsidian','serpentine','sunken_bell']);
for (const depth of [101, 102, 125, 500, 501, Number.MAX_SAFE_INTEGER]) {
  const eligible = biomesForDepth(depth);
  assert.ok(eligible.length && eligible.every((id) => endgame.has(id)));
  assert.ok([drawBiome({ biomeBag: [], lastBiome: null }, depth), ...biomeChoices({ biomeBag: [], lastBiome: null }, depth)]
    .every((id) => eligible.includes(id)));
}

// A stale saved Phobos destination is discarded without changing any character progression.
const existing = { depth: 73, deepest: 84, campaign: { act1Complete: true, act2Complete: true }, keys: 12,
  nextBiome: PHOBOS_VARIANTS[0].id, biomeBag: ['catacombs', PHOBOS_VARIANTS[0].id], endgamePoolVersion: 8 };
existing.nextBiome = drawBiome(existing, existing.depth);
syncSavedEndgamePool(existing, biomesForDepth(200));
assert.ok(!existing.biomeBag.some((id) => id.startsWith('phobos')));
assert.equal(existing.depth, 73);
assert.equal(existing.deepest, 84);
assert.equal(existing.keys, 12);
assert.equal(existing.campaign.act2Complete, true);
console.log('Campaign 1–100 schedule, Phobos exclusion, stale-save preservation, and Infinite Endgame pool verified.');
