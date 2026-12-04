import test from 'node:test';
import assert from 'node:assert/strict';
import { EQUIPMENT_TIERS, equipmentTierAtDepth, equipmentTierDropWeights, rollEquipmentTier, rollItem } from '../../src/data/items.js';
import { endgameCurrentTierChance, endgameCompletionChestCurrentTierChance, endgameCompletionChestPlan, rollGroundItem } from '../../src/game/loot.js';
import { G } from '../../src/state.js';
import { depthLevel } from '../../src/data/depth.js';

test('the 20 numbered equipment tiers are independent entries with no legacy group metadata', () => {
  assert.equal(EQUIPMENT_TIERS.length, 20);
  assert.deepEqual(EQUIPMENT_TIERS.map((tier) => tier.id), Array.from({ length:20 }, (_, index) => index));
  assert.ok(EQUIPMENT_TIERS.every((tier) => Number.isFinite(tier.weight) && tier.weight > 0));
  assert.ok(EQUIPMENT_TIERS.every((tier) => !Object.hasOwn(tier, 'dropGroup')));
  assert.deepEqual(EQUIPMENT_TIERS.map((tier) => tier.minDepth), Array.from({ length:20 }, (_, index) => 1 + index * 25));
});

test('adding an eligible tier never rewrites the independent weight of previously unlocked tiers', () => {
  const weights = EQUIPMENT_TIERS.map((tier) => tier.weight);
  for (let highest = 0; highest < EQUIPMENT_TIERS.length; highest++) {
    assert.deepEqual(EQUIPMENT_TIERS.slice(0, highest + 1).map((tier) => tier.weight), weights.slice(0, highest + 1));
  }
  const low = rollEquipmentTier(0, 0, 100, 4);
  const late = rollEquipmentTier(0, 0, 100, 19);
  assert.ok(low <= 4 && late <= 19);
  assert.equal(rollItem(100, { equipmentTier:19, maxRarity:19 }).equipmentTier, 19);
});

test('campaign and Unbound reward rolls keep their existing non-Infinite-Endgame route', () => {
  const previous = { char:G.char, player:G.player, world:G.world };
  try {
    G.char = { level:100, classId:'ranger', skills:{} };
    G.player = { st:{ magicFind:0, drops:0 } };
    G.world = { kind:'dungeon', depth:100 };
    const campaignCap = equipmentTierAtDepth(100);
    const campaign = rollEquipmentTier(0, 0, 100, campaignCap);
    assert.equal(campaignCap, 3, 'Campaign depth 100 retains its existing Tier 4 cap; Tier 5 starts at depth 101');
    assert.ok(campaign <= campaignCap);
    assert.deepEqual(EQUIPMENT_TIERS.slice(0, 5).map((tier) => tier.weight), [32, 10, 6, 1, 0.14], 'Campaign tier weights remain unchanged');
    assert.deepEqual(equipmentTierDropWeights(0, 0, 100, campaignCap).slice(0, campaignCap + 1).map(([, weight]) => weight), [32, 10, 6, 1], 'Campaign keeps its exact active tier weights');
    G.world = { kind:'unbound', depth:502 };
    const unboundCap = equipmentTierAtDepth(G.world.depth);
    const unbound = rollEquipmentTier(0, 0, 100, unboundCap);
    assert.equal(unboundCap, 19, 'Unbound retains its current full Tier 1-20 eligibility');
    assert.ok(unbound <= unboundCap);
    const upperTierWeights = EQUIPMENT_TIERS.slice(5).map((tier) => tier.weight);
    assert.ok(upperTierWeights.every((weight) => weight === 0.0008), 'all fifteen independently weighted upper tiers preserve the legacy Unbound per-tier odds');
    assert.ok(Math.abs(upperTierWeights.reduce((sum, weight) => sum + weight, 0) - 0.012) < 1e-10, 'the Unbound upper-tier aggregate remains unchanged without a shared budget');
  } finally { G.char=previous.char; G.player=previous.player; G.world=previous.world; }
});

test('each tier has an independent configured weight; unlocking one does not rewrite earlier tier weights', () => {
  const early = equipmentTierDropWeights(0, 0, 999, 8).map(([, weight]) => weight);
  const all = equipmentTierDropWeights(0, 0, 999, 19).map(([, weight]) => weight);
  assert.deepEqual(early.slice(0, 9), all.slice(0, 9));
  assert.deepEqual(all, EQUIPMENT_TIERS.map((tier) => tier.weight));
  const sum = all.reduce((total, weight) => total + weight, 0);
  const percentages = all.map((weight) => 100 * weight / sum);
  assert.ok(Math.abs(percentages.reduce((a, b) => a + b, 0) - 100) < 1e-10);
});

test('Unbound upper-tier distribution exactly matches the prior equal-share budget at its full tier cap', () => {
  const weights = equipmentTierDropWeights(0, 0, 100, 19).map(([, weight]) => weight);
  const legacyEffectiveHighTierWeights = Array(15).fill(0.012 / 15);
  assert.deepEqual(weights.slice(5), legacyEffectiveHighTierWeights);
  const legacyAndCurrentTotal = weights.slice(0, 5).reduce((a, b) => a + b, 0) + legacyEffectiveHighTierWeights.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(weights.reduce((a, b) => a + b, 0) - legacyAndCurrentTotal) < 1e-10);
});

test('Infinite Endgame ordinary current-tier probability ramps without guarantees or above-cap results', () => {
  const previous = { char:G.char, player:G.player, world:G.world };
  let state = 0x84da1ce7;
  const random = Math.random;
  Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
  try {
    G.char = { level:100, classId:'ranger', skills:{} };
    G.player = { st:{ magicFind:0, drops:0 } };
    for (let tier = 5; tier < EQUIPMENT_TIERS.length; tier++) {
      const depth = EQUIPMENT_TIERS[tier].minDepth;
      const world = { kind:'dungeon', depth, endgameRun:{ timed:true } };
      G.world = world;
      const count = 8_000;
      let current = 0;
      for (let i=0;i<count;i++) {
        const item = (awaitRollGroundItem(depth, world));
        assert.ok(item.equipmentTier <= tier, `depth ${depth} cannot drop above Tier ${tier + 1}`);
        if (item.equipmentTier === tier) current++;
      }
      const observed = current / count;
      const expected = endgameCurrentTierChance(depth, tier);
      assert.ok(Math.abs(observed - expected) < 0.018, `Tier ${tier + 1} current-tier share ${observed} approximates ${expected}`);
    }
  } finally { Math.random = random; G.char=previous.char; G.player=previous.player; G.world=previous.world; }
});

function awaitRollGroundItem(depth, world) {
  // Import is static for production exercise; keep the helper local to make the
  // test's tier-bound assertion explicit at each simulated depth.
  return rollGroundItem(depthLevel(depth) + 2, { world });
}

test('Completion Chest preserves every rank quantity while selecting unique eligible equipment tiers', () => {
  for (let rank=1;rank<=10;rank++) for (const cap of [0,4,9,19]) {
    const plan=endgameCompletionChestPlan(rank,cap,()=>0.417);
    assert.equal(plan.length,rank,`rank ${rank} preserves the exact earned item count at cap ${cap}`);
    const gear=plan.filter((entry)=>entry.equipmentTier!=null);
    assert.equal(new Set(gear.map((entry)=>entry.equipmentTier)).size,gear.length,'no duplicate equipment tiers occur in a chest');
    assert.ok(gear.every((entry)=>entry.equipmentTier>=0&&entry.equipmentTier<=cap),'all gear is at or below the eligible tier');
    assert.ok(gear.length<=cap+1,'a tier can contribute at most one equipment reward');
    if(cap>0) assert.ok(gear.length<=cap,'at least one tier is omitted so current-tier gear is never guaranteed');
    assert.equal(plan.filter((entry)=>entry.fallback==='gem').length,rank-gear.length,'remaining rank slots are preserved as gems');
  }
});

test('Completion Chest current-tier chance is possible, non-guaranteed, and matches weighted sampling', () => {
  let state=0x72019;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/0x100000000;};
  for(const [rank,cap] of [[1,19],[4,19],[10,19],[8,9],[10,4],[6,0]]) {
    const expected=endgameCompletionChestCurrentTierChance(rank,cap);
    assert.ok(expected>0&&expected<1,`rank ${rank}, cap ${cap}: current tier is never guaranteed`);
    const n=30_000;let observed=0;
    for(let i=0;i<n;i++) if(endgameCompletionChestPlan(rank,cap,random).some((item)=>item.currentTier)) observed++;
    assert.ok(Math.abs(observed/n-expected)<0.015,`observed chance ${observed/n} agrees with weighted probability ${expected}`);
  }
});
