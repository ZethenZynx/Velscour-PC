import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FINAL_DEPTH } from '../../src/data/depth.js';
import { CAMPAIGN_BREACH_SCHEDULE, campaignBreachAtDepth, breachObjectiveCount, resolveDepthDestination } from '../../src/data/breach.js';
import { campaignBiomeForDepth, CAMPAIGN_PHOBOS_DEPTHS, CAMPAIGN_BOSS_ENVIRONMENTS, ENDGAME_DUNGEON_IDS, ENDGAME_EXCLUDED_BIOME_IDS } from '../../src/data/biomes.js';

const character = () => ({ breach: { best: 0, cleared: {}, campaignCleared: {} } });
assert.deepEqual(CAMPAIGN_BREACH_SCHEDULE.map(({ act, depth, floor }) => [act, depth, floor]), [[1,13,1],[2,38,6],[3,63,11],[4,88,16]]);
for (const entry of CAMPAIGN_BREACH_SCHEDULE) {
  assert.ok(entry.depth > (entry.act - 1) * 25 + 1 && entry.depth < entry.act * 25, `Depth ${entry.depth} is inside the middle of Act ${entry.act}`);
  assert.equal(entry.host, campaignBiomeForDepth(entry.depth), `Depth ${entry.depth} keeps its original campaign host environment`);
  assert.equal(CAMPAIGN_PHOBOS_DEPTHS[entry.act].includes(entry.depth), false, `Depth ${entry.depth} does not replace a scheduled Phobos encounter`);
  assert.equal(Object.hasOwn(CAMPAIGN_BOSS_ENVIRONMENTS, entry.depth), false, `Depth ${entry.depth} does not replace an assigned boss environment`);
  const c = character();
  const route = resolveDepthDestination(entry.depth, c, campaignBiomeForDepth(entry.depth));
  assert.equal(route.kind, 'breach', `Depth ${entry.depth} should enter its Act's scheduled encounter`);
  assert.equal(route.floor, entry.floor);
  assert.equal(route.campaignAct, entry.act);
  assert.equal(route.campaignDepth, entry.depth);
  assert.equal(breachObjectiveCount(route.floor), entry.act, `Act ${entry.act} should require exactly ${entry.act} objectives`);
  assert.equal(campaignBreachAtDepth(entry.depth + 1, c), null, 'the scheduled encounter does not recur on adjacent depths');

  c.breach.campaignCleared[entry.act] = true;
  assert.equal(campaignBreachAtDepth(entry.depth, c), null, 'successful completion is remembered per character');
  assert.deepEqual(resolveDepthDestination(entry.depth, c, campaignBiomeForDepth(entry.depth)), { kind: 'biome', id: entry.host }, 're-entry after completion resolves to the original host environment');
}

const other = character();
other.breach.campaignCleared[1] = true;
assert.equal(resolveDepthDestination(13, other, 'overworld').kind, 'biome');
assert.equal(resolveDepthDestination(13, character(), 'overworld').kind, 'breach', 'a second character gets their own Act I encounter');
assert.deepEqual(resolveDepthDestination(100, character(), 'castle_keep'), { kind: 'biome', id: 'throne', name: "Velscour's Throne" });
for (const depth of [101, 110, 120, 500, 501]) {
  const route = resolveDepthDestination(depth, character(), 'frozen');
  assert.equal(route.kind, 'biome', `Infinite Endgame depth ${depth} must never automatically enter Eternal Breach`);
  assert.equal(route.id, 'frozen');
}
assert.equal(resolveDepthDestination(14, character(), 'overworld').id, 'overworld', 'ordinary campaign destinations remain unchanged');
assert.equal(ENDGAME_DUNGEON_IDS.has('eternal_breach'), false, 'the automatic Infinite Endgame pool excludes Eternal Breach');
assert.equal(ENDGAME_EXCLUDED_BIOME_IDS.has('eternal_breach'), true, 'the persistent endgame registry marks Eternal Breach ineligible');

const source = readFileSync(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const enterDungeon = source.slice(source.indexOf('  enterDungeon()'), source.indexOf('  buildDungeon('));
const build = source.slice(source.indexOf('  buildBreach('), source.indexOf('  breachExit(world)'));
const exit = source.slice(source.indexOf('  breachExit(world)'), source.indexOf('  breachDeath(src)'));
assert.match(enterDungeon, /this\.enterBreach\(destination\.floor, \{ act: destination\.campaignAct, depth: destination\.campaignDepth \}\)/);
assert.match(build, /findReachableInteractableSpot\(world\.map, gen\.start, exit\.x, exit\.y/);
assert.match(build, /exit\.active = true/);
assert.match(exit, /Return to Town/);
assert.match(exit, /G\.char\?\.depth/);
assert.match(source, /campaignCleared\[campaignRun\.act\] = true/);
console.log('Passed scheduled campaign routing, character-bound completion, objective counts, no Infinite Endgame entry, and Breach exit safeguards.');
