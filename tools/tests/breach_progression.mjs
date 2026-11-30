import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAMPAIGN_BREACH_SCHEDULE, breachObjectiveCount, breachIslandPlan, breachMapSpan } from '../../src/data/breach.js';

assert.deepEqual(CAMPAIGN_BREACH_SCHEDULE.map(({ depth }) => depth), [13, 38, 63, 88]);
assert.equal(CAMPAIGN_BREACH_SCHEDULE.length, 4, 'exactly one scheduled encounter per Act');
const tiers = [[1, 1], [5, 1], [6, 2], [10, 2], [11, 3], [15, 3], [16, 4], [20, 4], [21, 5], [50, 5]];
for (const [floor, expected] of tiers) {
  assert.equal(breachObjectiveCount(floor), expected, `Floor ${floor} objective count`);
  const plan = breachIslandPlan(floor);
  assert.equal(plan.objectives, expected);
  assert.equal(plan.medium + plan.large - 1, expected, `Floor ${floor} generated shrine count`);
  assert.equal(plan.small, expected, `Floor ${floor} island count progression`);
}
assert.equal(breachObjectiveCount(CAMPAIGN_BREACH_SCHEDULE[0].floor), 1);
assert.equal(breachObjectiveCount(CAMPAIGN_BREACH_SCHEDULE[1].floor), 2);
assert.equal(breachObjectiveCount(CAMPAIGN_BREACH_SCHEDULE[2].floor), 3);
assert.equal(breachObjectiveCount(CAMPAIGN_BREACH_SCHEDULE[3].floor), 4);
assert.ok(breachMapSpan(1) < breachMapSpan(21), 'early floors have a smaller placement area');
assert.equal(breachMapSpan(21), breachMapSpan(50), 'advanced floors retain the maximum map size');

const gameSource = readFileSync(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const breachBuild = gameSource.slice(gameSource.indexOf('  buildBreach('), gameSource.indexOf('  breachExit(world)'));
const breachExit = gameSource.slice(gameSource.indexOf('  breachExit(world)'), gameSource.indexOf('  breachDeath(src)'));
assert.match(breachBuild, /exit\.label = 'Exit'/, 'the Breach exit uses the simple Exit portal label');
assert.match(breachBuild, /campaignCleared\[campaignRun\.act\] = true/, 'campaign completion is saved on the character');
assert.match(breachBuild, /findReachableInteractableSpot\(world\.map, gen\.start, exit\.x, exit\.y/, 'activated exit is revalidated against player-sized reachable terrain');
assert.doesNotMatch(breachBuild, /campaignRun[\s\S]{0,300}record\.best/, 'campaign encounters do not unlock higher optional Breach floors');
assert.doesNotMatch(breachExit, /Descend|Next Floor|Onward/i, 'the Breach exit does not promise unavailable onward travel');
assert.match(breachExit, /Return to Town/);
console.log(`Passed ${tiers.length} objective-count cases, the four campaign tiers, and campaign completion/exit safeguards.`);
