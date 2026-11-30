// Complete campaign assignment, recurring Phobos slots, and shared Infinite Endgame registry.
import { CAMPAIGN_BOSS_ENVIRONMENTS, CAMPAIGN_ENVIRONMENT_ROTATIONS, CAMPAIGN_PHOBOS_DEPTHS, CASTLE_KEEP_ENDGAME_BIOMES, CASTLE_VELSCOUR_ENDGAME_BIOMES, DEPTH_BIOME_RANGES, DEPTH_DUNGEON_RANGES, ENDGAME_EXCLUDED_BIOME_IDS, ENDGAME_DUNGEON_IDS, BIOME_BY_ID, biomesForDepth, drawBiome, biomeChoices, campaignBiomeForDepth, isCampaignPhobosDepth } from '../../src/data/biomes.js';
import { ACTS, FINAL_DEPTH } from '../../src/data/depth.js';
import { PHOBOS_VARIANTS, phobosToken } from '../../src/data/phobosfamily.js';

const fail = (message) => { throw new Error(message); };
if (DEPTH_BIOME_RANGES.length !== FINAL_DEPTH) fail(`Expected one environment assignment for each of ${FINAL_DEPTH} campaign depths`);
for (let depth = 1; depth <= FINAL_DEPTH; depth++) {
  const act = ACTS.find((entry) => depth >= entry.start && depth <= entry.end);
  const expected = CAMPAIGN_BOSS_ENVIRONMENTS[depth] || campaignBiomeForDepth(depth);
  const range = DEPTH_BIOME_RANGES[depth - 1];
  if (range.start !== depth || range.end !== depth || !range.ids.length) fail(`Depth ${depth} is missing its campaign assignment`);
  if (!range.ids.includes(expected) || !BIOME_BY_ID[expected]) fail(`Unknown campaign environment ${expected} at Depth ${depth}`);
  if (biomesForDepth(depth).join() !== range.ids.join()) fail(`Depth ${depth} resolved outside its assigned environment family`);
  const drawn = drawBiome({ biomeBag: ['throne'], lastBiome: 'throne', lastPhobosDistrict: null }, depth);
  if (!range.ids.includes(drawn)) fail(`Campaign depth ${depth} drew an environment outside its assigned family`);
  if (biomeChoices({ biomeBag: [], lastBiome: null, lastPhobosDistrict: null }, depth).some((id) => !range.ids.includes(id))) fail(`Depth ${depth} portal choice did not match its schedule`);
  if (range.act !== act.act || isCampaignPhobosDepth(depth) !== range.ids.every((id) => BIOME_BY_ID[id]?.phobos)) fail(`Depth ${depth} has inconsistent Act or Phobos family metadata`);
}
for (const [depth, id] of Object.entries(CAMPAIGN_BOSS_ENVIRONMENTS)) if (biomesForDepth(Number(depth)).join() !== id) fail(`Boss environment override at depth ${depth} is incorrect`);
for (const act of ACTS) {
  const rotation = CAMPAIGN_ENVIRONMENT_ROTATIONS[act.act];
  if (new Set(rotation).size !== rotation.length) fail(`Act ${act.act} rotation has duplicate environments`);
  for (const family of rotation) if (!DEPTH_BIOME_RANGES.slice(act.start - 1, act.end).some((range) => range.ids.includes(family))) fail(`Act ${act.act} no longer includes ${family}`);
  const slots = CAMPAIGN_PHOBOS_DEPTHS[act.act];
  if (slots.length !== 3 || slots.some((depth) => depth < act.start + 9 || depth > act.end - 1)) fail(`Act ${act.act} Phobos slots are outside the approved band`);
  for (const variant of PHOBOS_VARIANTS.filter((b) => b.phobosAct === act.act)) {
    if (!slots.some((depth) => DEPTH_BIOME_RANGES[depth - 1].ids.includes(variant.id))) fail(`${variant.id} has no assigned campaign position`);
    if (slots.some((depth) => !DEPTH_BIOME_RANGES[depth - 1].ids.includes(variant.id))) fail(`${variant.id} is inconsistently assigned within its Act`);
  }
}
if (biomesForDepth(99).join() !== 'deep_mines' || biomesForDepth(FINAL_DEPTH).join() !== 'throne') fail('Final campaign environment schedule is incorrect');

const endgame = new Set(DEPTH_DUNGEON_RANGES[0].ids);
if (!endgame.size || [...ENDGAME_EXCLUDED_BIOME_IDS].some((id) => endgame.has(id))) fail('Excluded campaign, final, town, or challenge environment leaked into Infinite Endgame');
if (endgame.size !== ENDGAME_DUNGEON_IDS.size || [...endgame].some((id) => !ENDGAME_DUNGEON_IDS.has(id))) fail('Infinite Endgame differs from its explicit approved dungeon registry');
for (const id of ['overworld', 'dark_forest', 'castle', 'sea_of_sand', 'scorpion_king_pyramid', 'snowy_summit', 'ghost_train', 'endless_siege', 'deep_mines', 'great_hunt', 'castle_velscour', 'castle_keep']) {
  const expected = false;
  if (endgame.has(id) !== expected) fail(`Infinite Endgame eligibility for ${id} should be ${expected}`);
}
if (CASTLE_VELSCOUR_ENDGAME_BIOMES.length !== 100 || CASTLE_VELSCOUR_ENDGAME_BIOMES.some((b) => !endgame.has(b.id))) fail('All 100 Castle Velscour floors must be independent Infinite Endgame entries');
if (!CASTLE_KEEP_ENDGAME_BIOMES.length || CASTLE_KEEP_ENDGAME_BIOMES.some((b) => !endgame.has(b.id))) fail('All Castle Keep layouts must be independent Infinite Endgame entries');
if (endgame.has('castle_keep') || endgame.has('castle_velscour')) fail('Generic Castle Keep and Castle Velscour entries must not be weighted');
if (PHOBOS_VARIANTS.some((b) => endgame.has(b.id))) fail('Phobos variants must remain campaign-only');
if (new Set([...endgame].map(phobosToken)).size !== endgame.size) fail('Infinite Endgame entries must each have an independent selection weight');
for (const d of [101, 102, 125, 500, 501, Number.MAX_SAFE_INTEGER]) {
  const eligible = biomesForDepth(d);
  if (!eligible.length || eligible.some((id) => !endgame.has(id))) fail(`Invalid endgame registry at depth ${d}`);
  for (const id of [drawBiome({ biomeBag: [], lastBiome: null }, d), ...biomeChoices({ biomeBag: [], lastBiome: null }, d)]) if (!eligible.includes(id)) fail(`Ineligible ${id} offered at depth ${d}`);
}
for (let d = 1; d <= FINAL_DEPTH; d++) if (biomesForDepth(d).length !== (isCampaignPhobosDepth(d) ? PHOBOS_VARIANTS.filter((b) => b.phobosAct === DEPTH_BIOME_RANGES[d - 1].act).length : 1)) fail(`Campaign Depth ${d} has an invalid environment family size`);
console.log('Complete 100-depth campaign sequence, Act-gated recurring Phobos placements, finales, and Infinite Endgame registry OK');
