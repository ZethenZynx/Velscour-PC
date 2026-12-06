import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTS, FINAL_DEPTH } from '../../src/data/depth.js';
import {
  BIOME_BY_ID, CASTLE_KEEP_ENDGAME_BIOMES, CASTLE_VELSCOUR_ENDGAME_BIOMES,
  ENDGAME_DUNGEON_IDS, biomesForDepth, drawBiome, syncSavedEndgamePool,
} from '../../src/data/biomes.js';
import { CAMPAIGN_BREACH_SCHEDULE, resolveDepthDestination } from '../../src/data/breach.js';
import { getGreedAffixPreview } from '../../src/game/greed.js';

// Every campaign portal depth and the full endgame registry must resolve to a
// destination that has an actual runtime biome. Act finale routing is included.
for (let depth = 1; depth <= FINAL_DEPTH; depth++) {
  const destination = resolveDepthDestination(depth, { breach: { campaignCleared: {} } }, '');
  if (destination.kind === 'breach') assert.equal(destination.id, 'eternal_breach');
  else assert.ok(BIOME_BY_ID[destination.id], `campaign depth ${depth}: ${destination.id} is registered`);
}
assert.deepEqual(ACTS.map(({ start, end }) => [start, end]), [[1, 25], [26, 50], [51, 75], [76, 100]]);
assert.deepEqual(CAMPAIGN_BREACH_SCHEDULE.map(({ depth }) => depth), [13, 38, 63, 88]);
assert.deepEqual(resolveDepthDestination(FINAL_DEPTH, {}, 'catacombs').id, 'throne');

const pool = biomesForDepth(198);
assert.ok(pool.length > 0);
assert.equal(pool.includes('phobos_city_family'), false);
assert.equal(pool.includes('castle_velscour'), false);
assert.equal(pool.includes('castle_keep'), false);
assert.ok(CASTLE_VELSCOUR_ENDGAME_BIOMES.every(({ id }, i) => pool.includes(id) === !(i >= 81 && i <= 89) && BIOME_BY_ID[id]));
assert.ok(CASTLE_KEEP_ENDGAME_BIOMES.every(({ id }) => pool.includes(id) && BIOME_BY_ID[id]));

// Prior-version character rotation bags are sanitized before a destination is drawn.
const legacy = {
  depth: 198, level: 100, endgamePoolVersion: 8,
  biomeBag: ['phobos_city_family', 'castle_velscour', 'castle_keep', 'catacombs'],
  biomeBagRegistryTokens: ['phobos_city_family', 'castle_velscour', 'castle_keep', 'catacombs'],
};
syncSavedEndgamePool(legacy, pool);
assert.ok(legacy.biomeBag.every((id) => pool.includes(id)));
for (const greed of [0, 1, 2, 3, 4, 5]) {
  const c = { depth: 198, level: 100, greed, greedLevel: greed, biomeBag: [pool[0]], biomeBagRegistryTokens: pool };
  const ids = getGreedAffixPreview(c, 198, pool[0], greed);
  assert.equal(ids.length, greed, `Greed ${greed} retains its affix count`);
  assert.ok(ids.every((id) => typeof id === 'string'));
}
assert.ok(pool.every((id) => BIOME_BY_ID[id]), 'every endgame entry resolves through the biome registry');

// Regression guard for the original portal failure: `contactTravel` must be
// initialized from game state, and all validation must precede progression save.
const gameSource = readFileSync(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const enter = gameSource.slice(gameSource.indexOf('  enterDungeon('), gameSource.indexOf('  buildDungeon('));
assert.match(enter, /const contactTravel = !!G\.contactTravel;/);
assert.match(enter, /if \(this\._dungeonEntryPromise\) return this\._dungeonEntryPromise;/, 'entry attempts share one in-flight transition');
assert.match(enter, /dungeon-entry-started/);
assert.match(enter, /dungeon-entry-succeeded/);
assert.match(enter, /guardedTransition = transition\.finally/);
assert.ok(enter.indexOf('const biome = BIOME_BY_ID[destination.id]') < enter.indexOf('c.cleared[depth - 1] = true'));
assert.ok(enter.indexOf('if (!biome)') < enter.indexOf('c.cleared[depth - 1] = true'));
const campaignClear = enter.indexOf('c.cleared[depth - 1] = true', enter.indexOf('const isStarterDepth'));
assert.ok(enter.indexOf('this.buildDungeon(depth, biome, mix, isStarterDepth)') < campaignClear, 'campaign progression commits only after generation succeeds');
assert.ok(enter.indexOf('await warmLevelArt(w)') < campaignClear, 'campaign progression commits only after destination preparation succeeds');
assert.match(enter, /const transition = new Promise\(\(resolve\) => setTimeout/);
assert.match(enter, /const entered = !failure && !!activeDungeonWorld && G\.world === activeDungeonWorld;/);
assert.match(enter, /resolve\(entered\)/);
assert.match(enter, /stage: e\?\.dungeonEntryContext\?\.stage \|\| 'required-assets'/, 'asset failures preserve specific runtime module diagnostics when present');
assert.match(enter, /\.\.\(e\?\.dungeonEntryContext \|\| \{\}\)/, 'asset failures retain module URL, build identity, HTTP status, and retry details');
assert.match(enter, /stage: 'generation'/);
assert.match(enter, /stage: 'entry-handoff'/);
assert.match(enter, /recordDeveloperDiagnosticEvent\('dungeon-entry-failed'/);
assert.match(enter, /did not create a dungeon at Depth/);
assert.match(enter, /could not be prepared\. No depth completion or dungeon rewards were granted/);
assert.match(enter, /could not be generated\. No depth completion or dungeon rewards were granted/);
assert.match(enter, /Dungeon Entry Failed/);
assert.match(gameSource, /return this\.enterDungeon\('town-depth-portal'\);/);
assert.match(gameSource, /this\.enterDungeon\('dungeon-exit-portal'\)/);
assert.match(gameSource, /this\.enterDungeon\('endgame-retry-portal'\)/);
assert.match(gameSource, /this\.enterDungeon\('endgame-exit-portal'\)/);
assert.match(gameSource, /enterDungeonAt\(depth, affixes\) \{\s*\/\/ A town\/exit portal can receive repeated clicks[\s\S]*?if \(this\._dungeonEntryPromise\) return this\._dungeonEntryPromise;/);
assert.match(gameSource, /Portal to the Depths could not start dungeon entry/);
const townEntry = gameSource.slice(gameSource.indexOf('  enterDungeonAt('), gameSource.indexOf('  openVelscourContact('));
const exitChoice = gameSource.slice(gameSource.indexOf('  portalChoice('), gameSource.indexOf('  awardFloorClear('));
assert.match(townEntry, /return this\.enterDungeon\('town-depth-portal'\);/, 'town Portal to the Depths uses the shared generation pipeline and records its entry method');
assert.match(exitChoice, /else this\.enterDungeon\('dungeon-exit-portal'\);/, 'a dungeon exit uses the same generation and validation pipeline');
assert.match(gameSource, /progression-isolated encounter at seed/);
assert.match(gameSource, /failedEncounter:[\s\S]*?nodeIndex:[\s\S]*?elevation:[\s\S]*?reachableTileCount:[\s\S]*?progressionGatesStillClosed:/);

console.log(`PASS: Portal destination validation covers ${FINAL_DEPTH} campaign depths, ${pool.length} endgame pool entries, legacy rotation migration and Greed 0–5.`);
