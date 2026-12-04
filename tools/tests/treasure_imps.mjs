import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TREASURE_IMPS, IMP_BY_ID, IMP_SPRITE_PATH, IMP_MOVEMENT_PATTERNS, IMP_MAX_FOREGROUND_PIXELS, TREASURE_IMP_ESCAPE_DURATION, TREASURE_IMP_KILL_GOLD_BONUS, TREASURE_IMP_MIXED_GEM_CHANCE, TREASURE_IMP_SPAWN_DELAY_MIN, TREASURE_IMP_SPAWN_DELAY_MAX, TREASURE_IMP_TRAIL_INTERVAL_MIN, TREASURE_IMP_TRAIL_INTERVAL_MAX, advanceTreasureImpSpawnTimer, hasTreasureImpArea, selectImpMovementPattern, selectPrismaticRewards, selectTreasureImp, treasureImpAreaKey, treasureImpDeathGoldPayout, treasureImpEligible, treasureImpGemTrailAllowed, treasureImpGemTrailInterval, treasureImpGemTrailLimit, treasureImpGoldReserve, treasureImpPayoutMultiplier, treasureImpSpawnDelay, treasureImpSpriteScale, treasureImpTrailInterval, treasureImpTrailType } from '../../src/data/treasureimps.js';
import { canEarnInfernalMarks } from '../../src/game/endgame.js';
import { newCharData, migrate } from '../../src/game/save.js';
import { itemValue, itemSellValue } from '../../src/data/items.js';
import { riftWeight } from '../../src/data/rifts.js';

globalThis.localStorage ||= { getItem: () => null, setItem: () => {} };

assert.equal(TREASURE_IMPS.length, 20, 'the registry contains all 20 supplied variants');
assert.equal(new Set(TREASURE_IMPS.map(({ id }) => id)).size, 20, 'variant IDs are unique');
assert.equal(new Set(TREASURE_IMPS.map(({ name }) => name)).size, 20, 'variant names are unique');
for (const imp of TREASURE_IMPS) {
  assert.ok(imp.weight > 0, `${imp.id} has a positive relative spawn weight`);
  assert.ok(imp.reward && imp.effect, `${imp.id} has reward and visual-effect registry keys`);
  assert.equal(IMP_BY_ID[imp.id], imp);
  assert.ok(IMP_SPRITE_PATH(imp.id).endsWith(`/${imp.id}.png`));
  assert.ok(['gold', 'gems', 'highGems', 'mixed'].includes(treasureImpTrailType(imp.id)), `${imp.id} has a supported trail reward`);
}
assert.equal(TREASURE_IMP_TRAIL_INTERVAL_MIN, 0.25, 'trail drops can be as frequent as four per second');
assert.equal(TREASURE_IMP_TRAIL_INTERVAL_MAX, 0.5, 'trail drops remain randomized up to twice per second');
assert.equal(TREASURE_IMP_ESCAPE_DURATION, 38, 'the reserve covers the existing escape duration');
assert.equal(TREASURE_IMP_KILL_GOLD_BONUS, 0.25, 'kills add one quarter of the spawn-time reserve');
assert.equal(treasureImpTrailInterval(() => 0), TREASURE_IMP_TRAIL_INTERVAL_MIN);
assert.equal(treasureImpTrailInterval(() => 1), TREASURE_IMP_TRAIL_INTERVAL_MAX);
assert.ok(treasureImpTrailInterval(() => 0.5) > TREASURE_IMP_TRAIL_INTERVAL_MIN && treasureImpTrailInterval(() => 0.5) < TREASURE_IMP_TRAIL_INTERVAL_MAX);
for (const imp of TREASURE_IMPS) {
  const expected = imp.id === 'jewel' ? 'gems' : imp.id === 'mystic' ? 'highGems' : ['jackpot', 'hoarder', 'prismatic'].includes(imp.id) ? 'mixed' : 'gold';
  assert.equal(treasureImpTrailType(imp.id), expected, `${imp.name} receives its intended recurring trail reward`);
}
const impRuntime = readFileSync(new URL('../../src/game/happenings.js', import.meta.url), 'utf8');
assert.match(impRuntime, /treasureImpTrailInterval\(\)/, 'runtime uses the tested randomized trail interval');
const trailDropFunction = impRuntime.match(/function dropImpTrailLoot\(world, m, dt\) \{[\s\S]*?\n\}/)?.[0] || '';
assert.ok(trailDropFunction.includes('m.impDiscovered') && trailDropFunction.includes('m.moving') && trailDropFunction.includes('m.status?.fear?.t'), 'drops require an actively fleeing, discovered imp');
assert.doesNotMatch(trailDropFunction, /nearestHostile/, 'trail rewards continue regardless of player distance until flight ends');
assert.match(trailDropFunction,/treasureImpGemTrailAllowed\(m\.impVariant, m\.impTrailGemDrops \|\| 0\)/,'all gem trails consult the per-creature cumulative limit');
assert.match(impRuntime,/impTrailTimer: \['gems', 'highGems'\]\.includes\(treasureImpTrailType\(variant\.id\)\)[\s\S]*?impTrailGemDrops: 0/,'each newly spawned imp starts an independent gem counter and gem-specific timer');
assert.equal(treasureImpGemTrailLimit('jewel'),2,'Jewel Imps can leave at most two fleeing gems');
assert.equal(treasureImpGemTrailLimit('mystic'),1,'Mystic Imps can leave at most one fleeing gem');
for (const id of ['hoarder','jackpot','prismatic']) assert.equal(treasureImpGemTrailLimit(id),1,`${id} mixed trail is limited to one gem`);
assert.equal(treasureImpGemTrailLimit('treasure'),0,'non-gem trail variants are not changed');
assert.equal(treasureImpGemTrailInterval('jewel',()=>0),1.5);
assert.equal(treasureImpGemTrailInterval('jewel',()=>1),2.25);
assert.equal(treasureImpGemTrailInterval('mystic',()=>0),2.5);
assert.equal(TREASURE_IMP_MIXED_GEM_CHANCE,0.02,'mixed trail gem chance is reduced from 18% to 2%');
let jewelCount=0,mysticCount=0,mixedCount=0,otherCount=0;
for(let i=0;i<100;i++){
  if(treasureImpGemTrailAllowed('jewel',jewelCount))jewelCount++;
  if(treasureImpGemTrailAllowed('mystic',mysticCount))mysticCount++;
  if(treasureImpGemTrailAllowed('hoarder',mixedCount))mixedCount++;
  if(treasureImpGemTrailAllowed('treasure',otherCount))otherCount++;
}
assert.deepEqual([jewelCount,mysticCount,mixedCount,otherCount],[2,1,1,0],'prolonging one encounter cannot exceed its cap and separate imps keep independent counters');
let simSeed=0x51a7e;
const simRandom=()=>{simSeed=(Math.imul(simSeed,1664525)+1013904223)>>>0;return simSeed/0x100000000;};
function simulateGemFlee(min,max,chancePerDrop=1,cap=Infinity){let time=0,count=0,wait=min+simRandom()*(max-min);while(time+wait<TREASURE_IMP_ESCAPE_DURATION){time+=wait;if(simRandom()<chancePerDrop&&count<cap)count++;wait=min+simRandom()*(max-min);}return count;}
function averageGemFlee(min,max,chancePerDrop,cap,runs=10000){let total=0;for(let i=0;i<runs;i++)total+=simulateGemFlee(min,max,chancePerDrop,cap);return total/runs;}
const oldJewelAverage=averageGemFlee(TREASURE_IMP_TRAIL_INTERVAL_MIN,TREASURE_IMP_TRAIL_INTERVAL_MAX,1,Infinity);
const newJewelAverage=averageGemFlee(1.5,2.25,1,treasureImpGemTrailLimit('jewel'));
const oldMysticAverage=averageGemFlee(TREASURE_IMP_TRAIL_INTERVAL_MIN,TREASURE_IMP_TRAIL_INTERVAL_MAX,1,Infinity);
const newMysticAverage=averageGemFlee(2.5,3.5,1,treasureImpGemTrailLimit('mystic'));
const oldMixedAverage=averageGemFlee(TREASURE_IMP_TRAIL_INTERVAL_MIN,TREASURE_IMP_TRAIL_INTERVAL_MAX,0.18,Infinity);
const newMixedAverage=averageGemFlee(TREASURE_IMP_TRAIL_INTERVAL_MIN,TREASURE_IMP_TRAIL_INTERVAL_MAX,TREASURE_IMP_MIXED_GEM_CHANCE,treasureImpGemTrailLimit('hoarder'));
assert.ok(oldJewelAverage>100&&newJewelAverage===2,'38-second simulation reduces Jewel trail average from over 100 gems to the 2-gem cap');
assert.ok(oldMysticAverage>100&&newMysticAverage===1,'38-second simulation reduces Mystic trail average from over 100 gems to the 1-gem cap');
assert.ok(oldMixedAverage>15&&newMixedAverage<1,'mixed-trail simulation reduces the old ~18 gem average to under one');
const initialReserve = treasureImpGoldReserve(100, 2, 1.5);
assert.ok(initialReserve > 0, 'reserve scales from depth gold scaling and the applicable reward multiplier');
assert.equal(treasureImpDeathGoldPayout(initialReserve, initialReserve), Math.round(initialReserve * 1.25), 'early kill pays the full reserve plus the 25% kill bonus');
assert.equal(treasureImpDeathGoldPayout(0, initialReserve), Math.round(initialReserve * 0.25), 'after the full trail, the kill still adds the same reserve-based bonus');
for (const goldModifier of [0.8, 1, 1.5, 3]) {
  const reserve = treasureImpGoldReserve(100, 2, goldModifier);
  let left = reserve, trailPaid = 0;
  for (const requested of [13, 28, 7, 100, 4, 2, 50, 3]) {
    const drop = Math.min(left, requested);
    left -= drop;
    trailPaid += drop;
  }
  const kill = treasureImpDeathGoldPayout(left, reserve);
  assert.equal(trailPaid + kill, Math.round(reserve * (1 + TREASURE_IMP_KILL_GOLD_BONUS)), `trail plus kill payout conserves the original reserve at gold modifier ${goldModifier}`);
}
assert.equal(TREASURE_IMPS.filter((imp) => ['gold', 'mixed'].includes(treasureImpTrailType(imp.id))).length, 18,
  'every gold-trailing variant receives a reserve; Jewel and Mystic retain gem-only trails');
assert.match(impRuntime, /m\.maxHp \*= 30/, 'Treasure Imp health is doubled from its previous 15x base multiplier');
assert.match(impRuntime, /impGoldReserve: goldReserve, impGoldOriginalReserve: goldReserve/, 'the reserve and its original amount are fixed at spawn');
assert.match(impRuntime, /m\.impGoldReserve = 0; m\.impGoldOriginalReserve = 0; m\.impGoldForfeited = true/, 'escape forfeits both remaining reserve and the kill bonus');
assert.match(impRuntime, /const piles = Math\.min\(5, amount\)/, 'reserve payouts use a bounded five-pile burst');
assert.equal(treasureImpTrailType('treasure'), 'gold');
assert.equal(treasureImpTrailType('jewel'), 'gems');
assert.equal(treasureImpTrailType('mystic'), 'highGems');
for (const id of ['jackpot', 'hoarder', 'prismatic']) assert.equal(treasureImpTrailType(id), 'mixed', `${id} can leave modest gold and occasional gems`);
assert.equal(treasureImpPayoutMultiplier(IMP_BY_ID.treasure, () => 0), 1, 'the lowest death payout is still the full baseline');
assert.ok(treasureImpPayoutMultiplier(IMP_BY_ID.treasure, () => 0.99) > 1, 'generous payout tier increases death rewards');
assert.ok(treasureImpPayoutMultiplier(IMP_BY_ID.jackpot, () => 0.5) > treasureImpPayoutMultiplier(IMP_BY_ID.treasure, () => 0.5), 'Jackpot payout has a rarity premium');
assert.ok(treasureImpPayoutMultiplier(IMP_BY_ID.prismatic, () => 0.5) > treasureImpPayoutMultiplier(IMP_BY_ID.treasure, () => 0.5), 'Prismatic payout has a rarity premium');
assert.ok(treasureImpPayoutMultiplier(IMP_BY_ID.jackpot, () => 0.99) <= 2.4, 'death payout multiplier remains capped');
assert.match(impRuntime,/case 'jewel': impDropGems\(world, m, lvl, randi\(4, 6\), qty, 8\)/,'Jewel Imp death gems are independent of the fleeing counter');
assert.match(impRuntime,/case 'mystic': impDropGems\(world, m, lvl, randi\(2, 3\), qty, 18\)/,'Mystic Imp death gems retain their higher-rank reward');
assert.match(trailDropFunction,/rollGroundGem\(lvl \+ 5, world\)/,'Jewel fleeing gems preserve their existing rank eligibility input');
assert.match(trailDropFunction,/rollGroundGem\(lvl \+ 18, world\)/,'Mystic fleeing gems preserve their existing rank eligibility input');
const deathHandler=impRuntime.slice(impRuntime.indexOf('export function createTreasureImp')).match(/m\.onDeath = \(\) => \{[\s\S]*?\n  \};/)?.[0]||'';
assert.ok(deathHandler.includes('grantImpReward(world, m, variant')&&!deathHandler.includes('impTrailGemDrops'),'death rewards remain separate from the fleeing-gem counter');
assert.equal(IMP_MOVEMENT_PATTERNS.length, 5, 'multiple movement patterns are available');
assert.equal(selectImpMovementPattern(() => 0).id, 'steady');
assert.equal(selectImpMovementPattern(() => 0.999999).id, 'erratic');
assert.ok(IMP_MOVEMENT_PATTERNS.find(({ id }) => id === 'erratic').turnMax < IMP_MOVEMENT_PATTERNS.find(({ id }) => id === 'steady').turnMin,
  'the erratic pattern changes direction more often than the steady pattern');
assert.equal(treasureImpSpriteScale(14, 0.9) * IMP_MAX_FOREGROUND_PIXELS * 0.9, 14,
  'extracted art scale matches the original imp sprite height');

const forestArea = treasureImpAreaKey({ biome: { id: 'dark_forest' }, depth: 24 });
const castleArea = treasureImpAreaKey({ biome: { id: 'castle' }, depth: 24 });
assert.notEqual(forestArea, castleArea, 'separate environments at the same depth have separate guarantees');
assert.equal(treasureImpAreaKey({ biome: { id: 'dark_forest' }, depth: 24 }), forestArea, 'returning to the same environment retains its stable guarantee key');
assert.notEqual(treasureImpAreaKey({ endgameRun: {}, depth: 102, biome: { id: 'catacombs' } }), treasureImpAreaKey({ endgameRun: {}, depth: 103, biome: { id: 'catacombs' } }), 'each Infinite Endgame depth has its own stable imp guarantee key');
assert.equal(hasTreasureImpArea(forestArea, [forestArea]), true);
assert.equal(hasTreasureImpArea(castleArea, [forestArea]), false);
assert.equal(treasureImpSpawnDelay(() => 0), TREASURE_IMP_SPAWN_DELAY_MIN, 'new environment timers start at the 30-second minimum');
assert.ok(treasureImpSpawnDelay(() => 1) <= TREASURE_IMP_SPAWN_DELAY_MAX, 'new environment timers never exceed 120 seconds');
assert.equal(advanceTreasureImpSpawnTimer(45, 10, true), 45, 'paused gameplay does not consume an imp spawn timer');
assert.equal(advanceTreasureImpSpawnTimer(45, 10, false), 35, 'active gameplay advances an imp spawn timer');
assert.equal(advanceTreasureImpSpawnTimer(3, 10, false), 0, 'an elapsed imp spawn timer clamps at zero');
assert.equal(riftWeight({ goblin: true, rank: 'unique' }), 0, 'a guaranteed imp does not count toward a Rift Guardian quota');

for (const depth of [1, 25, 100]) {
  assert.equal(treasureImpEligible(IMP_BY_ID.set, { depth, endgameUnlocked: true, canEarnMarks: true }), false, `Set Imp is locked at campaign depth ${depth}`);
  assert.equal(treasureImpEligible(IMP_BY_ID.abyssal, { depth, endgameUnlocked: true, canEarnMarks: true }), false, `Abyssal Imp is locked at campaign depth ${depth}`);
}
assert.equal(treasureImpEligible(IMP_BY_ID.set, { depth: 456, endgameUnlocked: false }), false);
assert.equal(treasureImpEligible(IMP_BY_ID.set, { depth: 455, endgameUnlocked: true }), false);
assert.equal(treasureImpEligible(IMP_BY_ID.set, { depth: 456, endgameUnlocked: true }), true);
assert.equal(treasureImpEligible(IMP_BY_ID.abyssal, { depth: 101, endgameUnlocked: true, canEarnMarks: false }), false);
assert.equal(treasureImpEligible(IMP_BY_ID.abyssal, { depth: 101, endgameUnlocked: true, canEarnMarks: true }), true);
assert.equal(selectTreasureImp({ depth: 100, endgameUnlocked: true, canEarnMarks: true }, () => 0).id, 'treasure');
assert.equal(canEarnInfernalMarks({ kind: 'dungeon', depth: 100 }, { cleared: { 100: 1 } }), false, 'campaign-depth clears cannot award marks');
assert.equal(canEarnInfernalMarks({ kind: 'dungeon', depth: 101 }, { cleared: { 100: 1 } }), true, 'eligible post-campaign depths can award marks');
assert.equal(canEarnInfernalMarks({ kind: 'dungeon', depth: 101 }, { cleared: {} }), false, 'post-campaign depth alone does not unlock marks');

for (const random of [0, 0.34, 0.67, 0.999999]) {
  const picks = selectPrismaticRewards({ depth: 100, endgameUnlocked: false, canEarnMarks: false }, () => random);
  assert.ok(picks.length >= 3 && picks.length <= 5);
  assert.equal(new Set(picks.map(({ id }) => id)).size, picks.length, 'Prismatic rewards are distinct');
  assert.ok(picks.every(({ id }) => !['set', 'abyssal', 'prismatic'].includes(id)), 'locked and recursive reward variants are excluded');
}

const fresh = newCharData('paladin', 'Imp Test');
assert.deepEqual(fresh.treasureImpDepths, []);
assert.deepEqual(fresh.treasureImpGuaranteedAreas, []);
assert.deepEqual(fresh.treasureImpRandomAreas, []);
assert.deepEqual(fresh.treasureImpGuaranteedPending, {});
assert.deepEqual(fresh.treasureImpRandomCheckedAreas, []);
assert.deepEqual(fresh.treasureImpRandomPending, {});
assert.equal(fresh.treasureImpTutorialShown, false);
const legacy = { ...fresh };
delete legacy.treasureImpDepths;
delete legacy.treasureImpGuaranteedAreas;
delete legacy.treasureImpRandomAreas;
delete legacy.treasureImpGuaranteedPending;
delete legacy.treasureImpRandomCheckedAreas;
delete legacy.treasureImpRandomPending;
delete legacy.treasureImpTutorialShown;
legacy.treasureImpGuaranteedPending = { [forestArea]: 42, broken: 'invalid', negative: -1, tooLong: 180 };
migrate(legacy);
assert.deepEqual(legacy.treasureImpDepths, [], 'legacy save migration adds encounter tracking without touching other progression');
assert.deepEqual(legacy.treasureImpGuaranteedAreas, [], 'legacy saves gain one-time guarantee tracking');
assert.deepEqual(legacy.treasureImpRandomAreas, [], 'legacy saves gain independent random-encounter tracking');
assert.deepEqual(legacy.treasureImpGuaranteedPending, { [forestArea]: 42, tooLong: 120 }, 'save migration preserves valid pending timers and clamps malformed values');
assert.deepEqual(legacy.treasureImpRandomCheckedAreas, [], 'legacy saves gain one-time additional-imp chance tracking');
assert.deepEqual(legacy.treasureImpRandomPending, {}, 'legacy saves gain safe optional-spawn timer storage');
assert.equal(legacy.treasureImpTutorialShown, false);
const item = { type: 'weapon', rarity: 0, ilvl: 1, affixes: [], sockets: 0, upg: 0 };
const merchantValue = itemValue({ ...item, vendorValueMult: 2.5 });
assert.ok(merchantValue > itemValue(item) * 2.4, 'merchant equipment has substantially higher vendor value');
assert.equal(itemSellValue({ ...item, vendorValueMult: 2.5 }), Math.max(1, Math.floor(merchantValue / 4)), 'vendor value and actual sell payout use the same calculation');

console.log(`Treasure Imp regressions passed. Gem escape simulation (10,000 each): Jewel ${oldJewelAverage.toFixed(2)} -> ${newJewelAverage.toFixed(2)}; Mystic ${oldMysticAverage.toFixed(2)} -> ${newMysticAverage.toFixed(2)}; mixed ${oldMixedAverage.toFixed(2)} -> ${newMixedAverage.toFixed(2)}. Death rewards and gem tier inputs remain unchanged.`);
