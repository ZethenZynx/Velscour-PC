import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentTierAtDepth } from '../../src/data/items.js';
import {
  PHOBOS_EXPEDITION, expeditionDurationMs, expeditionProgressionDepth,
  createPhobosExpeditionState, normalizePhobosExpeditionState, tickPhobosExpedition,
  capturePhobosExpeditionWorld, failPhobosExpedition,
} from '../../src/data/phobos-expedition.mjs';
import { endgameCurrentTierChance, groundRewardDepth, phobosEquipmentTierRollOptions } from '../../src/game/loot.js';

test('five key commitments use the approved progressive time efficiency curve', () => {
  assert.deepEqual(PHOBOS_EXPEDITION.durationByKeyMs, [3, 6.5, 10.5, 15, 20].map((minutes) => minutes * 60_000));
  assert.deepEqual([1, 2, 3, 4, 5].map(expeditionDurationMs), PHOBOS_EXPEDITION.durationByKeyMs);
  assert.equal(expeditionDurationMs(0), 0);
  assert.equal(expeditionDurationMs(6), 0);
});

test('progression snapshot uses legitimate character depth and never key count', () => {
  assert.equal(expeditionProgressionDepth({ depth: 40, deepest: 45, keys: 5 }), 46);
  assert.equal(expeditionProgressionDepth({ depth: 103, deepest: 100, cleared: { 100: true }, endgameHighestUnlockedDepth: 126 }), 126);
  assert.equal(expeditionProgressionDepth({ depth: 200, deepest: 50, cleared: { 100: false }, endgameHighestUnlockedDepth: 900 }), 200);
});

test('Phobos reward tier eligibility follows the captured depth and preserves weighted lower tiers', () => {
  const cases = [[101, 4], [125, 4], [126, 5], [229, 9], [476, 19]];
  for (const [depth, expectedTier] of cases) {
    const world = { kind: 'dungeon', depth: 3, phobosExpedition: { depth } };
    assert.equal(groundRewardDepth(world), depth, `captured depth ${depth} overrides the city floor`);
    const current = phobosEquipmentTierRollOptions(world, equipmentTierAtDepth(depth), () => 0);
    assert.deepEqual(current, { equipmentTier: expectedTier, maxEquipmentTier: expectedTier });
    assert.ok(endgameCurrentTierChance(depth, expectedTier) >= 0.06, `Tier ${expectedTier + 1} has a meaningful current-tier chance`);
    const lower = phobosEquipmentTierRollOptions(world, expectedTier, () => 1);
    assert.equal(lower.maxEquipmentTier, expectedTier - 1, 'lower-tier roll cannot exceed the captured-depth cap');
    assert.equal(lower.tierWeights[expectedTier], 0, 'the current tier is not guaranteed on lower-tier rolls');
    assert.ok(lower.tierWeights[expectedTier - 1] > lower.tierWeights[0], 'lower-tier weights favor tiers closer to current progression');
  }
});

test('expedition state validates key/depth, is resumable, and persists bounded world state', () => {
  const run = createPhobosExpeditionState({ id: 'phobos-test', seed: 123456, keyCount: 3, depth: 126, returnState: { depth: 76, nextBiome: 'catacombs' } });
  assert.equal(run.durationMs, 10.5 * 60_000);
  assert.equal(run.equipmentTier, equipmentTierAtDepth(126));
  assert.equal(run.returnState.depth, 76);
  assert.equal(createPhobosExpeditionState({ seed: 2, keyCount: 6, depth: 10 }), null);
  assert.equal(createPhobosExpeditionState({ seed: 2, keyCount: 1, depth: 0 }), null);
  run.remainingMs = 321_000;
  run.defeatedIds.push('boss:1');
  const restored = normalizePhobosExpeditionState(JSON.parse(JSON.stringify(run)));
  assert.equal(restored.remainingMs, 321_000);
  assert.deepEqual(restored.defeatedIds, ['boss:1']);
  assert.deepEqual(restored.bossGroupMembers, {});
  const legacy = normalizePhobosExpeditionState({ ...JSON.parse(JSON.stringify(run)), version: 1 });
  assert.equal(legacy.version, PHOBOS_EXPEDITION.version, 'active prior-version saves migrate without resetting the run');
  const world = { phobosExpedition: restored, time: 18, creatures: [{ phobosExpeditionId: 'boss:1', dead: true, x: 4, y: 5, hp: 0 }],
    happen: { imps: [{ phobosExpeditionId: 'phobos-test:imp:1', impVariant: 'gold', x: 2, y: 3, hp: 8, maxHp: 10, impGoldReserve: 42, impDiscovered: true }] },
    chests: [{ phobosExpeditionChestId: 'chest:1', opened: true }], loot: [], map: { seen: Uint8Array.from([0, 1, 1]) } };
  assert.equal(capturePhobosExpeditionWorld(restored, world, { x: 6, y: 7 }), true);
  assert.deepEqual(restored.seenTiles, [1, 2]);
  assert.deepEqual(restored.openedChestIds, ['chest:1']);
  assert.equal(restored.treasureImpSnapshot[0].impGoldReserve, 42);
  assert.equal(restored.treasureImpSnapshot[0].impDiscovered, true);
  assert.deepEqual(restored.playerPosition, [6, 7]);
});

test('timer excludes paused and closed time, warns once per threshold, then observes grace', () => {
  const run = createPhobosExpeditionState({ seed: 1, keyCount: 5, depth: 101 });
  assert.equal(tickPhobosExpedition(run, 100).changed, true); // starts only on first playable tick
  assert.equal(tickPhobosExpedition(run, 10_000, true).changed, false);
  assert.equal(run.remainingMs, 20 * 60_000);
  const warn = tickPhobosExpedition(run, 15 * 60_000 + 10_001);
  assert.deepEqual(warn.warnings, [300_000]);
  const expire = tickPhobosExpedition(run, 20 * 60_000 + 10_002);
  assert.equal(expire.expired, true);
  assert.equal(run.status, 'grace');
  assert.equal(tickPhobosExpedition(run, 20 * 60_000 + 20_003).graceFinished, true);
});

test('character death permanently fails the expedition and forfeits resumable world loot', () => {
  const run = createPhobosExpeditionState({ seed: 11, keyCount: 2, depth: 228 });
  run.remainingMs = 73_000;
  run.stats.goldCollected = 7400;
  run.stats.equipmentCollected = 3;
  run.lootSnapshot = [{ kind: 'item', item: { id: 'unclaimed' } }];
  run.enemySnapshot = [{ id: 'remaining-enemy', x: 1, y: 1 }];
  run.treasureImpSnapshot = [{ id: 'imp', variant: 'gold', x: 1, y: 1 }];
  const receipt = failPhobosExpedition(run, 'character-death');
  assert.equal(run.status, 'failed');
  assert.equal(run.failureReason, 'character-death');
  assert.equal(run.keyCount, 2, 'spent keys remain recorded and are not refunded');
  assert.deepEqual(run.lootSnapshot, []);
  assert.deepEqual(run.enemySnapshot, []);
  assert.deepEqual(run.treasureImpSnapshot, []);
  assert.deepEqual(receipt, { status: 'failed', reason: 'character-death', keysSpent: 2, remainingMs: 73_000, depth: 228, stats: { enemiesDefeated: 0, treasureChestsOpened: 0, treasureImpsDefeated: 0, gildedCreaturesDefeated: 0, goldCollected: 7400, experienceCollected: 0, equipmentCollected: 3, gemsCollected: 0, sigilStonesCollected: 0, otherRewardsCollected: 0, tilesExplored: 0 } });
  assert.equal(normalizePhobosExpeditionState(run), null, 'failed run data cannot be loaded as an active expedition');
  assert.equal(failPhobosExpedition(run, 'character-death'), null, 'failure receipt cannot be replayed');
});
