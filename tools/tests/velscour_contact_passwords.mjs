import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CONTACT_VELSCOUR_REGISTRY as registry, normalizeContactPassword, resolveContactPassword, validateContactPasswordRegistry } from '../../src/game/velscourcheats.js';
import { BIOMES, BETA_BIOMES, BIOME_BY_ID, BREACH_BIOME, CAMPAIGN_BOSS_ENVIRONMENTS, campaignBiomeForDepth } from '../../src/data/biomes.js';
import { CASTLE_VARIANTS } from '../../src/data/castles.js';
import { CASTLE_KEEP_LAYOUTS } from '../../src/data/castlekeeplayouts.js';
import { DUNE_VARIANTS } from '../../src/data/dunes.js';
import { CAVE_VARIANTS } from '../../src/world/caverns.js';
import { SEA_VARIANTS } from '../../src/data/seabattle.js';
import { SKY_ALL } from '../../src/data/skybattle.js';
import { TOWER_VARIANTS } from '../../src/world/tower.js';
import { REGIONS, rollRegionVariant } from '../../src/game/regions.js';
import { G } from '../../src/state.js';
import { SUPERBOSS_DEPTHS } from '../../src/data/depth.js';
import { RAID_BOSSES } from '../../src/game/raid.js';
import { renderContactPasswordReference } from '../contact_password_reference.mjs';

const all = [...registry.entries, ...registry.functions, ...registry.bosses];
assert.deepEqual(validateContactPasswordRegistry(registry), [], 'registry destinations and variants are valid');
assert.ok(!registry.entries.some((entry) => entry.biomeId === 'phobos_expedition'), 'reserved Phobos Expedition is not available through Contact Velscour');
assert.equal(registry.entries.length, new Map([...BIOMES, ...BETA_BIOMES, BREACH_BIOME].filter(Boolean).map((b) => [b.id, b])).size
  + Object.values(REGIONS).reduce((n, r) => n + (r.variants || []).length, 0)
  + CASTLE_VARIANTS.length + CASTLE_KEEP_LAYOUTS.length + DUNE_VARIANTS.length + CAVE_VARIANTS.length + SEA_VARIANTS.length + SKY_ALL.length + TOWER_VARIANTS.length + 101,
'all environments, region variants, explicit variants, 100 Castle Velscour floors and Broken Spires are registered');
assert.equal(registry.functions.length, 7, 'all retained non-environment commands use new passwords');
assert.equal(registry.bosses.length, 4, 'only the four Act finale bosses have boss-specific passwords');

for (const entry of all) {
  assert.ok(entry.password.length >= 2 && entry.password.length <= 10, `${entry.password} is short enough for the Contact input`);
  assert.equal(resolveContactPassword(entry.password), entry, `${entry.password} resolves to its exact registry record`);
  assert.equal(resolveContactPassword(entry.password.toUpperCase()), entry, `${entry.password} is case-insensitive`);
  assert.equal(resolveContactPassword(` ${entry.password.split('').join('-')} `), entry, `${entry.password} ignores punctuation and spacing`);
  assert.ok(entry.category === 'function' || entry.category === 'boss' || BIOME_BY_ID[entry.biomeId], `${entry.password} has an active destination`);
}
assert.equal(new Set(all.map((entry) => entry.password)).size, all.length, 'passwords are unique across categories');
assert.equal(resolveContactPassword('not-a-real-password'), null);
for (const old of ['HAIL VELSCOUR!', '13', '65', '69', '666', '6669', 'death is the only way out, my kind sir.', 'macros',
  'the drowned gallery', 'train', 'train 3', 'hunt', 'hunt fen', 'siege 2', 'sea ninth', 'final boss', 'velscour']) {
  assert.equal(resolveContactPassword(old), null, `obsolete input '${old}' is no longer accepted`);
}
for (const entry of registry.entries) assert.equal(resolveContactPassword(entry.name), null, `display name '${entry.name}' is not a password alias`);

for (const region of Object.values(REGIONS)) for (const variant of region.variants || []) {
  assert.ok(registry.entries.some((e) => e.params.regionId === region.id && e.params.regionVariantId === variant.id), `region ${region.id} covers ${variant.id}`);
}
const priorContactState = { contactTravel: G.contactTravel, char: G.char, regionWant: G.regionWant, regionNext: G.regionNext };
try {
  G.contactTravel = true; G.char = null; G.regionWant = {}; G.regionNext = {};
  for (const region of Object.values(REGIONS)) for (const variant of region.variants || []) {
    G.regionWant[region.id] = variant.id;
    assert.equal(rollRegionVariant(region, null)?.id, variant.id, `Contact password selector loads exact region variant ${region.id}:${variant.id}`);
  }
} finally {
  G.contactTravel = priorContactState.contactTravel; G.char = priorContactState.char;
  G.regionWant = priorContactState.regionWant; G.regionNext = priorContactState.regionNext;
}
for (const [source, biomeId, key] of [
  [CASTLE_VARIANTS, 'castle', 'castleVariant'], [CASTLE_KEEP_LAYOUTS, 'castle_keep', 'castleKeepLayout'],
  [DUNE_VARIANTS, 'sea_of_sand', 'duneVariantId'], [CAVE_VARIANTS, 'depths_edge', 'caveVariantId'],
  [SEA_VARIANTS, 'pirate_seas', 'seaVariantId'], [SKY_ALL, 'skyship', 'skyVariantId'],
  [TOWER_VARIANTS, 'serpentine_tower', 'towerVariantId'],
]) for (const variant of source) assert.ok(registry.entries.some((e) => e.biomeId === biomeId && e.variantId === variant.id && e.params[key] === variant.id), `${biomeId}:${variant.id} has exact selector metadata`);

const expectedBosses = [
  ['Act I - Depth 25 - Ossuarch, the Bone Colossus', 'a1d25oc', 25, 'colossus', 'castle_keep'],
  ['Act II - Depth 50 - Pharaoh Sekhmun', 'a2d50ps', 50, 'sekhmun', 'scorpion_king_pyramid'],
  ['Act III - Depth 75 - Hollowmere', 'a3d75ho', 75, 'hollowmere', 'snowy_summit'],
  ['Act IV - Depth 100 - Velscour', 'a4d100v', 100, 'velscour', 'throne'],
];
for (const [name, password, depth, bossId, biomeId] of expectedBosses) {
  const entry = registry.bosses.find((candidate) => candidate.name === name);
  assert.ok(entry, `${name} has a dedicated entry`);
  assert.equal(entry.password, password, `${name} retains the documented abbreviated password`);
  assert.equal(entry.params.depth, depth);
  assert.equal(SUPERBOSS_DEPTHS[depth], bossId, `${depth} uses the authored ${bossId} finale definition`);
  assert.ok(depth === 100 || RAID_BOSSES.some((boss) => boss.id === bossId), `${bossId} has an authored encounter definition`);
  assert.equal(BIOME_BY_ID[biomeId]?.id, biomeId, `${depth} has an available finale environment`);
  assert.equal(campaignBiomeForDepth(depth), CAMPAIGN_BOSS_ENVIRONMENTS[depth], `${depth} resolves to its authored finale environment`);
}
assert.deepEqual(registry.bosses.map((e) => e.params.depth).sort((a, b) => a - b), [25, 50, 75, 100]);

const doc = await readFile(new URL('../../docs/CONTACT_VELSCOUR_PASSWORDS.md', import.meta.url), 'utf8');
assert.equal(doc, renderContactPasswordReference(), 'the maintained reference exactly matches the password registry');
assert.match(doc, /## Act Finale Bosses/);
assert.match(doc, /Ossuarch, the Bone Colossus/);
assert.match(doc, /Pharaoh Sekhmun/);
assert.match(doc, /Hollowmere/);
assert.match(doc, /Act IV - Depth 100 - Velscour/);

const game = await readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const contact = game.slice(game.indexOf('  openVelscourContact()'), game.indexOf('  openVelscourTeleport()'));
assert.match(contact, /requestAnimationFrame\(\(\) => \{ if \(inputEl\.isConnected\) \{ inputEl\.focus\(\); inputEl\.select\(\); \} \}\)/);
assert.match(contact, /event\.stopPropagation\(\)/);
assert.match(contact, /event\.key === 'Enter'/);
assert.match(contact, /event\.key === 'Escape'/);
assert.match(contact, /dataset\.submitting === 'true'/);
assert.match(contact, /enterActFinaleBoss\(entry\.params\.depth/);
assert.match(game, /if \(!G\.char \|\| G\.contactTravel \|\| G\.world\?\.contactTravel\) return false/);
assert.match(game, /world\.contactTravelSnapshot = contactTravelSnapshot/);
assert.match(game, /'biomeBag', 'biomeBagRegistryTokens', 'overworldMisses', 'overworldLastVisit',[\s\S]*?'lastBiome', 'lastPhobosDistrict'/,
  'temporary travel restores dungeon selection rotation and recent-visit bookkeeping');
assert.match(game, /\['castleVariant', 'castleKeepLayout', 'castleNext'/,
  'temporary travel snapshots and clears the selected Castle variant');
assert.doesNotMatch(game, /else if \(c\.activeEndgameRun && \(c\.activeEndgameRun\.depth !== depth/, 'temporary travel cannot discard an active Endgame run');
assert.doesNotMatch(game, /contactTravelSnapshot\.fields\?\.activeEndgameRun\) \{[\s\S]*?saved\.value = copyContactValue\(G\.char\.activeEndgameRun\)/,
  'the active run snapshot is not overwritten with temporary-travel state');
assert.match(game, /campaignAct: contactTravel \? null : campaignActForBiome/);
assert.match(game, /restoreContactTravelState\(world\)/);
assert.doesNotMatch(contact, /parseRegionWord|resolveLevelCheatName|HAIL VELSCOUR|DEATH_PHRASE/);
assert.match(game, /world\.contactBossDepth = contactTravel \? Number\(G\.contactBossDepth\) \|\| null : null/);
assert.match(game, /if \(world\.contactTravelCompleted\) return true[\s\S]*world\.contactTravelCompleted = true/,
  'multiple encounter callbacks cannot repeat completion effects');
const duneRun = await readFile(new URL('../../src/game/dunes.js', import.meta.url), 'utf8');
assert.match(duneRun, /world\.contactBossDepth === 50[\s\S]*?'sekhmun'[\s\S]*?Pharaoh Sekhmun/,
  'the depth-50 password retains the Dune burial-chamber arena and invokes the Sekhmun raid template');
const summitRun = await readFile(new URL('../../src/game/summit.js', import.meta.url), 'utf8');
assert.match(summitRun, /world\.contactBossDepth === 75[\s\S]*?tpl: 'hollowmere'[\s\S]*?Hollowmere/,
  'the depth-75 password retains the Summit peak arena and invokes the Hollowmere raid template');
assert.match(game, /const superbossId = superbossForDepth\(depth\)/, 'the depth-25 finale uses its registered Ossuarch template');
assert.match(game, /practiceFinalBoss, contactTravel, contactTravelSnapshot/, 'the depth-100 password loads the real Throne encounter, not practice mode');
assert.match(game, /practiceVelscour: practiceFinalBoss, unbound: contactTravel \? false : !!G\.unboundNext/,
  'an unrelated pending Unbound transition cannot replace the requested Act IV Velscour encounter');

const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
assert.match(html, /<div id="minimap-wrap">[^]*<button id="velscour-skull"/);
const input = await readFile(new URL('../../src/core/input.js', import.meta.url), 'utf8');
assert.match(input, /isTyping/);
console.log(`Passed Contact Velscour registry checks: ${all.length} unique passwords (${registry.entries.length} destinations, ${registry.functions.length} commands, ${registry.bosses.length} finale bosses), exact selectors, legacy removal, keyboard behavior, progression isolation and reference synchronization.`);
