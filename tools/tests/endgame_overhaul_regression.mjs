import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AWARD_REGISTRY, AWARD_FAMILIES, SECRET_AWARDS, UNRANKED_AWARD } from '../../src/data/endgame-awards.js';
import { BIOME_BY_ID, DEPTH_DUNGEON_RANGES, ENDGAME_POOL_VERSION, biomesForDepth, drawBiome, biomeChoices, takeBiome, syncSavedEndgamePool } from '../../src/data/biomes.js';
import { ENDGAME_ENVIRONMENT_CONFIGS, endgameRunConfig } from '../../src/data/endgame-run-config.js';
import { createEndgameRun, tickEndgameRun, recordEndgameForceDeath, recordEndgameBossDeath, serializeEndgameRun, restoreEndgameLootSnapshot, endgameEnemyDamageMultiplier, endgameRewardBonus, claimEndgameRun, advanceTimedEndgameProgression, endgameRunProgress, requiredEndgameForceKills, collectReachableEndgameForces } from '../../src/game/endgame-run.js';
import { TileMap } from '../../src/world/map.js';
import { INFERNAL_UPGRADE_BY_ID, bonusFor, purchaseCost } from '../../src/data/infernalupgrades.js';
import { fixEndgame } from '../../src/game/endgame.js';
import { G } from '../../src/state.js';
import { dropEndgameCompletionRewards } from '../../src/game/loot.js';
import { hit } from '../../src/game/combat.js';

const pool = biomesForDepth(101);
assert.ok(pool.length > 0);
assert.equal(new Set(pool).size, pool.length, 'endgame pool contains no duplicate entries');
assert.ok(pool.every((id) => BIOME_BY_ID[id]), 'every pool entry resolves to a registered biome');
assert.ok(pool.every((id) => endgameRunConfig(id)), 'every selectable environment has a timed-run configuration');
assert.ok(pool.every((id) => ENDGAME_ENVIRONMENT_CONFIGS[id].boss?.required), 'every selectable environment requires a boss objective');
assert.ok(pool.every((id) => ENDGAME_ENVIRONMENT_CONFIGS[id].eligibleRanks.includes('elite')), 'all force-counting ranks are represented in configuration');
const gameSource = readFileSync(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const mainSource = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
const dungeonEventsSource = readFileSync(new URL('../../src/game/dungeonevents.js', import.meta.url), 'utf8');
const endgameInit = gameSource.slice(gameSource.indexOf('const endgameEligible ='), gameSource.indexOf('this.snapshotEndgameRun(c);', gameSource.indexOf('const endgameEligible =')));
assert.doesNotMatch(endgameInit, /biome\.beta/, 'selectable environments initialize timed runs');
assert.doesNotMatch(gameSource, /enterRift|buildRift|riftTick/, 'main game runtime has no standalone Rift mode entry points');
assert.doesNotMatch(mainSource, /game\/rifts\.js|ui\/rifts\.js/, 'application entry point does not load standalone Rift runtime/UI');
assert.match(dungeonEventsSource, /\['abyssal_rift','Abyssal Incursion','monsters'.*'incursion'\]/, 'legacy Rift encounter is preserved as a finite monster event, not a standalone portal');
assert.doesNotMatch(dungeonEventsSource, /case 'rift':/, 'dungeon event generation cannot route into retired Rift mode');

// Exercise the actual random-entry selection and exit-choice generators over
// 10,000 deterministic iterations each. Restore Math.random after the soak.
const oldRandom = Math.random;
let state = 0x6d2b79f5;
Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
try {
  const entryCounts = new Map();
  const char = {};
  for (let i = 0; i < 10_000; i++) {
    const id = drawBiome(char, 101);
    assert.ok(pool.includes(id), `town entry selected eligible environment ${id}`);
    entryCounts.set(id, (entryCounts.get(id) || 0) + 1);
  }
  assert.ok([...entryCounts.keys()].length > 1, 'town entry draws from the shared endgame pool');
  const choiceCounts = new Map();
  const chooser = {};
  for (let i = 0; i < 10_000; i++) {
    const ids = biomeChoices(chooser, 101, 3);
    assert.ok(ids.length > 0 && ids.every((id) => pool.includes(id)), 'exit window offers only eligible registered environments');
    for (const id of ids) choiceCounts.set(id, (choiceCounts.get(id) || 0) + 1);
    takeBiome(chooser, ids[0], 101);
  }
  assert.ok(choiceCounts.size > 1, 'exit window draws from the shared endgame pool');
} finally { Math.random = oldRandom; }

// Existing versioned pool bags gain newly eligible family tokens once and keep
// valid pending choices; the migration is stable on a second invocation.
const migratedPool = { endgamePoolVersion: ENDGAME_POOL_VERSION - 1, biomeBag: ['catacombs'], biomeBagRegistryTokens: ['catacombs'] };
syncSavedEndgamePool(migratedPool, pool);
const once = JSON.stringify(migratedPool);
syncSavedEndgamePool(migratedPool, pool);
assert.equal(JSON.stringify(migratedPool), once, 'pool reconciliation is idempotent');
assert.ok(migratedPool.biomeBagRegistryTokens.length > 1, 'pool reconciliation records current families');
assert.ok(!pool.includes('great_hunt'), 'campaign-only Great Hunt remains outside Infinite Endgame');
assert.ok(!pool.includes('eternal_breach'), 'separate challenge mode remains outside the pool');
assert.equal(requiredEndgameForceKills(120, 0.85), 102, 'force target derives from the actual population');
assert.equal(requiredEndgameForceKills(3, 0.75), 3, 'rounding never requests more than the available population');

assert.equal(AWARD_FAMILIES.length, 30);
assert.ok(AWARD_FAMILIES.every((family) => family.ranks.length === 9));
assert.equal(SECRET_AWARDS.length, 12);
assert.equal(AWARD_REGISTRY.length, 283);
assert.equal(new Set(AWARD_REGISTRY.map((award) => award.id)).size, 283);
assert.equal(AWARD_REGISTRY.filter((award) => award.id === UNRANKED_AWARD.id).length, 1);
for (const award of AWARD_REGISTRY) assert.ok(existsSync(new URL(`../../${award.asset}`, import.meta.url)), `artwork exists for ${award.id}`);

// Old purchase IDs are intentionally retained. The save keeps ranks and spend
// totals; their new labels/effects use those exact ranks without a refund.
const legacyRanks = { marksResetVersion: 2, unlocked: 1, marks: { pts: 300, spentValue: 152, spent: { riftHunter: 12, riftSlayer: 11 } } };
const migratedMarks = fixEndgame(legacyRanks).marks;
assert.equal(migratedMarks.spent.riftHunter, 12);
assert.equal(migratedMarks.spent.riftSlayer, 11);
assert.equal(migratedMarks.spentValue, 152);
assert.equal(INFERNAL_UPGRADE_BY_ID.riftHunter.name, 'Endgame Bounty');
assert.equal(INFERNAL_UPGRADE_BY_ID.riftSlayer.name, 'Endgame Slayer');
assert.equal(bonusFor('riftHunter', 0), 0);
assert.equal(bonusFor('riftHunter', 12), 6);
assert.equal(bonusFor('riftHunter', 25), 12.5);
assert.equal(bonusFor('riftSlayer', 0), 0);
assert.equal(bonusFor('riftSlayer', 15), 7.5);
assert.equal(bonusFor('riftSlayer', 30), 15);
for (const rank of [0, 15, 30]) {
  const multiplier = endgameEnemyDamageMultiplier({ markEndgameDamage:bonusFor('riftSlayer', rank) }, { endgameRun:{} });
  assert.equal(multiplier, 1 + rank * 0.005, `Slayer rank ${rank} changes actual endgame damage by its matching percentage`);
}
assert.equal(endgameEnemyDamageMultiplier({ markEndgameDamage:15 }, { depth:501 }), 1, 'Slayer does not affect non-Infinite-Endgame content');
function combatDamageWithSlayer(rank, inEndgame = true) {
  const previous = { world:G.world, player:G.player, char:G.char, lastHit:G.lastHit };
  const world = { kind:'dungeon', depth:101, time:0, dungeonAffixes:[], heresy:{ ids:[] },
    endgameRun:inEndgame ? { stats:{ damageDealt:0, damageTaken:0, hits:0, criticalHits:0, aoeDamage:0 } } : null };
  const source = { isPlayer:true, team:'player', x:0, y:0, dead:false, st:{ markEndgameDamage:bonusFor('riftSlayer', rank), critChance:0 }, world };
  const target = { team:'enemy', rank:'normal', x:1, y:1, hp:1000, maxHp:1000, world, res:{}, status:{}, curses:{} };
  try {
    G.world=world; G.player=source; G.char={ madT:0 };
    return hit(source, target, 100, 'phys', { crit:false, noVariance:true, silent:true, noHitFx:true, noStatus:true });
  } finally { G.world=previous.world; G.player=previous.player; G.char=previous.char; G.lastHit=previous.lastHit; }
}
assert.equal(combatDamageWithSlayer(0), 100);
assert.ok(Math.abs(combatDamageWithSlayer(15) - 107.5) < 1e-9, 'intermediate Slayer rank changes real combat damage');
assert.ok(Math.abs(combatDamageWithSlayer(30) - 115) < 1e-9, 'maximum Slayer rank changes real combat damage');
assert.equal(combatDamageWithSlayer(30, false), 100, 'Slayer bonus does not leak outside Infinite Endgame');
assert.equal(INFERNAL_UPGRADE_BY_ID.riftHunter.maxRank, 25);
assert.equal(INFERNAL_UPGRADE_BY_ID.riftSlayer.maxRank, 30);
assert.equal(INFERNAL_UPGRADE_BY_ID.riftHunter.cost(0), 5);
assert.equal(INFERNAL_UPGRADE_BY_ID.riftSlayer.cost(0), 4);
assert.equal(purchaseCost('riftHunter', 0, 25), Array.from({ length:25 }, (_, i) => INFERNAL_UPGRADE_BY_ID.riftHunter.cost(i)).reduce((a,b) => a+b, 0));
assert.match(INFERNAL_UPGRADE_BY_ID.riftHunter.description, /does not grant keys or depth unlocks/i);
assert.doesNotMatch(INFERNAL_UPGRADE_BY_ID.riftHunter.description, /Rift Tier|Abyssal Rift/i);
assert.doesNotMatch(INFERNAL_UPGRADE_BY_ID.riftSlayer.description, /Rift Tier|Abyssal Rift/i);
const noAward = endgameRewardBonus([], { upgradePct: 0 });
const midAward = endgameRewardBonus([], { upgradePct: 6 });
const maxAward = endgameRewardBonus([], { upgradePct: 25 });
assert.equal(noAward.goldPct, 0);
assert.equal(midAward.goldPct, 6);
assert.equal(maxAward.goldPct, 13, 'completion reward bonus is rounded and stays under the system cap');
assert.equal(maxAward.lootRolls, 2, 'Bounty grants no more than two additional loot rolls');

// Exercise the actual completion payout path at zero, intermediate, and max
// saved ranks, including the reward object counts rather than only its formula.
function payoutAtBountyRank(rank) {
  const loot = [], xp = [];
  const previousPlayer = G.player;
  G.player = { x:2, y:3, st:{}, gainXp(amount) { xp.push(amount); } };
  const world = { kind:'dungeon', depth:101, endgameRun:{ timed:true }, boss:{ xp:100 },
    portals:[{ type:'exit', x:2, y:3 }], addLoot(item) { loot.push(item); } };
  try {
    const bonus = endgameRewardBonus([], { upgradePct:bonusFor('riftHunter', rank) });
    const payout = dropEndgameCompletionRewards(world, bonus);
    return { payout, loot, xp:xp[0] };
  } finally { G.player = previousPlayer; }
}
const bountyZero = payoutAtBountyRank(0);
const bountyMiddle = payoutAtBountyRank(12);
const bountyMax = payoutAtBountyRank(25);
assert.equal(bountyZero.payout.lootRolls, 0);
assert.equal(bountyMiddle.payout.lootRolls, 1);
assert.equal(bountyMax.payout.lootRolls, 2);
assert.equal(bountyMiddle.xp, Math.round(bountyZero.xp * 1.06), 'intermediate Bounty rank changes the real timed completion XP payout');
assert.equal(bountyMax.xp, Math.round(bountyZero.xp * 1.125), 'maximum Bounty rank changes the real timed completion XP payout');
assert.ok(bountyMiddle.payout.gold > bountyZero.payout.gold, 'intermediate Bounty rank changes the real timed completion gold payout');
assert.ok(bountyMax.payout.gold > bountyMiddle.payout.gold, 'maximum Bounty rank increases the real timed completion gold payout');
assert.equal(bountyMax.loot.length, 3, 'two Bounty bonus rolls supplement the single gold reward');
assert.equal(bountyMax.payout.keys, undefined, 'Bounty payout cannot grant completion keys');

function objectiveWorld(seed) {
  const force = { team:'enemy', rank:'normal', arch:`test-${seed}`, name:'Test Force', x:2, y:2, maxHp:100, hp:100 };
  const boss = { team:'enemy', rank:'boss', arch:`boss-${seed}`, name:'Test Guardian', x:4, y:4, maxHp:500, hp:500 };
  const world = { kind:'dungeon', depth:101, biome:{ id:'catacombs' }, environmentTrapSeed:seed, creatures:[force,boss], boss };
  world.endgameRun = createEndgameRun(world, { now:1000 });
  return { world, force, boss, run:world.endgameRun };
}
const onTime = objectiveWorld(101);
const beforeControl = tickEndgameRun(onTime.run, 1000 + 30_000);
assert.equal(beforeControl.notStarted, true, 'boss/objective checks cannot lazily start the timer');
assert.equal(onTime.run.startedAt, 0, 'timer remains stopped until the loading screen yields control');
onTime.run.startedAt = 1000; onTime.run.lastTickAt = 1000; // same explicit hand-off performed after loading in game.js
onTime.force.dead = true; onTime.force.hp = 0;
assert.equal(recordEndgameForceDeath(onTime.world, onTime.force), true);
assert.equal(recordEndgameForceDeath(onTime.world, onTime.force), false, 'duplicate force death event cannot increase completion');
onTime.boss.dead = true; onTime.boss.hp = 0;
assert.equal(recordEndgameBossDeath(onTime.world, onTime.boss), true);
assert.equal(recordEndgameBossDeath(onTime.world, onTime.boss), false, 'duplicate boss event cannot increase completion');
const onTimeResult = tickEndgameRun(onTime.run, 1000 + onTime.run.limitMs - 1);
assert.equal(onTimeResult.complete, true);
assert.equal(onTime.run.timed, true, 'completion strictly before the timer boundary is timed');
onTime.run.rewardsGranted = true;
onTime.force.dead = false; onTime.force.hp = onTime.force.maxHp;
onTime.boss.dead = false; onTime.boss.hp = onTime.boss.maxHp;
const restored = createEndgameRun(onTime.world, { now:5, restored:{ version:1, depth:101, biome:'catacombs', layoutSeed:101, state:serializeEndgameRun(onTime.run) } });
assert.equal(restored.complete, true);
assert.equal(restored.rewardsGranted, true, 'saved completion reward receipt survives reload');
assert.equal(onTime.force.dead, true, 'completed run reload cannot respawn defeated forces');
assert.equal(onTime.boss.dead, true, 'completed run reload cannot respawn the boss');
const character = { keys:7, endgameHighestUnlockedDepth:140 };
assert.equal(claimEndgameRun(character, onTime.run), true);
assert.deepEqual(advanceTimedEndgameProgression(character, onTime.run), { keys:1, nextDepth:102, highestUnlockedDepth:140 });
assert.equal(character.keys, 8, 'one timed run adds exactly one key');
assert.equal(claimEndgameRun(character, onTime.run), false, 'same saved run cannot be claimed twice');
assert.equal(advanceTimedEndgameProgression(character, onTime.run), null, 'unclaimed repeat cannot advance a second time');

const atBoundary = objectiveWorld(102);
atBoundary.run.startedAt = 1000; atBoundary.run.lastTickAt = 1000;
const expiredAtBoundary = tickEndgameRun(atBoundary.run, 1000 + atBoundary.run.limitMs);
assert.equal(expiredAtBoundary.expired, true);
atBoundary.force.dead = true;
recordEndgameForceDeath(atBoundary.world, atBoundary.force);
atBoundary.boss.dead = true;
recordEndgameBossDeath(atBoundary.world, atBoundary.boss);
assert.equal(tickEndgameRun(atBoundary.run, 1000 + atBoundary.run.limitMs).complete, true);
assert.equal(atBoundary.run.timed, false, 'completion exactly at expiration is unranked');
assert.deepEqual(atBoundary.run.result.awards.map((award) => award.id), ['unranked']);
const expiredCharacter = { keys:3, endgameHighestUnlockedDepth:101 };
assert.equal(claimEndgameRun(expiredCharacter, atBoundary.run), true);
assert.equal(advanceTimedEndgameProgression(expiredCharacter, atBoundary.run), null);
assert.equal(expiredCharacter.keys, 3, 'expired completion awards no key');
assert.equal(expiredCharacter.endgameHighestUnlockedDepth, 101, 'expired completion advances no depth');

// Snapshot a real TileMap's movement-reachable force population. A disconnected
// but otherwise valid monster must not inflate the required kill count.
const forceMap = new TileMap(9, 7); forceMap.t.fill(1);
for (let y=0;y<forceMap.h;y++) forceMap.block[y*forceMap.w+4]=1;
const reachableForce = { team:'enemy', rank:'normal', arch:'reachable', x:2.5, y:2.5, maxHp:100, hp:100 };
const inaccessibleForce = { team:'enemy', rank:'normal', arch:'unreachable', x:6.5, y:2.5, maxHp:100, hp:100 };
const reachableBoss = { team:'enemy', rank:'boss', arch:'reachable-boss', x:2.5, y:4.5, maxHp:500, hp:500 };
const reachableWorld = { kind:'dungeon', depth:101, biome:{ id:'catacombs' }, environmentTrapSeed:333,
  map:forceMap, startPos:[1.5,2.5], creatures:[reachableForce,inaccessibleForce,reachableBoss], boss:reachableBoss };
assert.deepEqual(collectReachableEndgameForces(reachableWorld), [reachableForce]);
reachableWorld.endgameRun = createEndgameRun(reachableWorld, { now:1 });
assert.equal(reachableWorld.endgameRun.forcesTotal, 1, 'only reachable generated actors enter the denominator');
assert.equal(reachableWorld.endgameRun.requiredForceKills, 1, 'threshold is bounded by generated reachable actors');

const barRun = { forcesTotal:100, forcesDefeated:69, requiredForces:0.7, requiredForceKills:70, bossDefeated:0, bossTotal:1, startedAt:1, lastTickAt:1, elapsedMs:0, limitMs:10000 };
assert.equal(endgameRunProgress(barRun).forceFill, 0.9857142857142858);
barRun.forcesDefeated++;
assert.equal(endgameRunProgress(barRun).forceFill, 1, 'tracker fills completely when the required count is met');

// A save's stale live force IDs cannot survive regeneration and create an
// impossible denominator; past legitimate kills remain represented.
const staleWorld = objectiveWorld(909);
const staleId = staleWorld.run.forceIds[0];
const sanitized = createEndgameRun(staleWorld.world, { restored:{ version:1, depth:101, biome:'catacombs', layoutSeed:909, state:{
  version:1, forceIds:[staleId,'missing-live-force'], defeatedIds:[], forcesTotal:2, forcesDefeated:0,
} } });
assert.deepEqual(sanitized.forceIds, [staleId]);
assert.equal(sanitized.forcesTotal, 1, 'missing non-defeated saved actors are removed from the objective');

const lootWorld = {
  loot:[{ id:'deterministic-generated-drop' }],
  endgameRun:{ lootSnapshotCaptured:true, lootSnapshot:[
    { x:1, y:2, kind:'gold', amount:500, t:2, completionReward:true },
    { x:3, y:4, kind:'item', item:{ uid:'kept-item' }, t:1, completionReward:false },
    { x:0, y:0, kind:'item', item:null },
    { x:NaN, y:1, kind:'gold' },
  ] },
  removeLoot(item) { this.loot = this.loot.filter((entry) => entry !== item); },
  addLoot(item) { this.loot.push(item); },
};
const restoredLootCount = restoreEndgameLootSnapshot(lootWorld, (saved) => ({ ...saved, _lootRemoved:false }));
assert.equal(restoredLootCount, 2);
assert.equal(lootWorld.loot.length, 2, 'reload replaces regenerated drops instead of duplicating them');
assert.equal(lootWorld.loot[0].completionReward, true, 'completion reward protection is preserved');
assert.equal(lootWorld.loot[1].completionReward, false, 'ordinary loot does not become a protected reward');
lootWorld.endgameRun.lootSnapshot = [];
restoreEndgameLootSnapshot(lootWorld, (saved) => ({ ...saved }));
assert.equal(lootWorld.loot.length, 0, 'captured empty ground clears regenerated drops that were already collected');

console.log(`Infinite Endgame regression passed: ${pool.length} selectable environments, 10,000 town-entry and exit-choice generations, ${AWARD_REGISTRY.length} registered assets, Infernal Mark conversion, saved claims, and timer-boundary progression.`);
