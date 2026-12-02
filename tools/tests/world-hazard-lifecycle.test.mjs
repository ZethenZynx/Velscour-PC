import test from 'node:test';
import assert from 'node:assert/strict';
import { updateWorldHazards } from '../../src/game/world-hazard-lifecycle.mjs';

const hazard = (world, update) => ({ world, update, dead: false });

test('hazard updates tolerate combat cleanup filtering the live collection', () => {
  const world = { hazards: [], lifecycle: { hazardsRemoved: 0 } };
  const counts = { first: 0, second: 0, third: 0 };
  const third = hazard(world, () => { counts.third++; return true; });
  const second = hazard(world, () => { counts.second++; return true; });
  const first = hazard(world, () => {
    counts.first++;
    world.hazards = world.hazards.filter((entry) => entry !== second);
    world.hazards.push(third);
    return true;
  });
  world.hazards.push(second, first);

  assert.equal(updateWorldHazards(world, 1), 1);
  assert.deepEqual(counts, { first: 1, second: 0, third: 0 }, 'removed hazards are skipped and new hazards wait for next frame');
  assert.equal(second.world, null);
  assert.deepEqual(world.hazards, [first, third]);

  assert.equal(updateWorldHazards(world, 1), 2);
  assert.deepEqual(counts, { first: 2, second: 0, third: 1 });
});

test('expiration detaches exactly once while the remaining hazard still updates', () => {
  const world = { hazards: [], lifecycle: { hazardsRemoved: 0 } };
  let otherUpdates = 0;
  const other = hazard(world, () => { otherUpdates++; return true; });
  const expiring = hazard(world, () => false);
  world.hazards.push(other, expiring);
  assert.equal(updateWorldHazards(world, 0.1, { isRecording: () => true }), 2);
  assert.deepEqual(world.hazards, [other]);
  assert.equal(expiring.world, null);
  assert.equal(world.lifecycle.hazardsRemoved, 1);
  assert.equal(otherUpdates, 1);
  assert.equal(updateWorldHazards(world, 0.1), 1);
  assert.equal(otherUpdates, 2);
});

test('duplicate references are updated once per frame', () => {
  const world = { hazards: [], lifecycle: { hazardsRemoved: 0 } };
  let updates = 0;
  const one = hazard(world, () => { updates++; return true; });
  world.hazards.push(one, one);
  assert.equal(updateWorldHazards(world, 0.1), 1);
  assert.equal(updates, 1);
});
