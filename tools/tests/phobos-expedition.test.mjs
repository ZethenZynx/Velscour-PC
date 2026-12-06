import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentTierAtDepth } from '../../src/data/items.js';
import {
  PHOBOS_EXPEDITION, expeditionDurationMs, expeditionProgressionDepth,
  createPhobosExpeditionState, normalizePhobosExpeditionState, tickPhobosExpedition,
  capturePhobosExpeditionWorld,
} from '../../src/data/phobos-expedition.mjs';

test('five key commitments use the approved progressive time efficiency curve', () => {
  assert.deepEqual(PHOBOS_EXPEDITION.keyMultipliers, [1, 2.25, 3.75, 5.5, 7.5]);
  assert.deepEqual([1, 2, 3, 4, 5].map(expeditionDurationMs), [20, 45, 75, 110, 150].map((minutes) => minutes * 60_000));
  assert.equal(expeditionDurationMs(0), 0);
  assert.equal(expeditionDurationMs(6), 0);
});

test('progression snapshot uses legitimate character depth and never key count', () => {
  assert.equal(expeditionProgressionDepth({ depth: 40, deepest: 45, keys: 5 }), 46);
  assert.equal(expeditionProgressionDepth({ depth: 103, deepest: 100, cleared: { 100: true }, endgameHighestUnlockedDepth: 126 }), 126);
  assert.equal(expeditionProgressionDepth({ depth: 200, deepest: 50, cleared: { 100: false }, endgameHighestUnlockedDepth: 900 }), 200);
});

test('expedition state validates key/depth, is resumable, and persists bounded world state', () => {
  const run = createPhobosExpeditionState({ id: 'phobos-test', seed: 123456, keyCount: 3, depth: 126, returnState: { depth: 76, nextBiome: 'catacombs' } });
  assert.equal(run.durationMs, 75 * 60_000);
  assert.equal(run.equipmentTier, equipmentTierAtDepth(126));
  assert.equal(run.returnState.depth, 76);
  assert.equal(createPhobosExpeditionState({ seed: 2, keyCount: 6, depth: 10 }), null);
  assert.equal(createPhobosExpeditionState({ seed: 2, keyCount: 1, depth: 0 }), null);
  run.remainingMs = 321_000;
  run.defeatedIds.push('boss:1');
  const restored = normalizePhobosExpeditionState(JSON.parse(JSON.stringify(run)));
  assert.equal(restored.remainingMs, 321_000);
  assert.deepEqual(restored.defeatedIds, ['boss:1']);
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
  const run = createPhobosExpeditionState({ seed: 1, keyCount: 1, depth: 101 });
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
