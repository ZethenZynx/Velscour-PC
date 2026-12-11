import test from 'node:test';
import assert from 'node:assert/strict';
import { DamageNumberAggregator, DAMAGE_GROUP_RADIUS, DAMAGE_GROUP_WINDOW } from '../../src/gfx/damage-aggregation.mjs';

const event = (overrides = {}) => ({ x:0, y:0, z:40, amount:100, weight:100, color:'#ff0000', style:'hit', world:'dungeon', ...overrides });
const snapshot = (group) => ({ ...group, colors: new Map(group.colors) });
const flush = (groups, aggregator, time, world = 'dungeon', force = false) => aggregator.flush(time, (group) => groups.push(snapshot(group)), world, force);

test('a nearby five-enemy area attack creates one cumulative local group', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  for (let i = 0; i < 5; i++) assert.equal(aggregation.add(event({ x:i * 0.42 }), 1, (group) => groups.push(group)), true);
  assert.equal(aggregation.pendingCount, 1);
  flush(groups, aggregation, 1 + DAMAGE_GROUP_WINDOW - 0.001);
  assert.equal(groups.length, 0, 'the short fixed window waits before creating a number');
  flush(groups, aggregation, 1 + DAMAGE_GROUP_WINDOW);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].amount, 500);
  assert.ok(groups[0].x > 0.7 && groups[0].x < 1.0, 'the number is centered on the affected group');
});

test('mixed damage colors use dealt-damage weights and any critical hit marks the group once', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  aggregation.add(event({ amount:80, weight:100, color:'#ff0000' }), 0, (group) => groups.push(snapshot(group)));
  aggregation.add(event({ amount:240, weight:300, color:'#0000ff', style:'crit' }), 0.04, (group) => groups.push(snapshot(group)));
  aggregation.flush(DAMAGE_GROUP_WINDOW, (group) => groups.push(snapshot(group)));
  const group = groups[0];
  assert.equal(group.amount, 320);
  assert.equal(group.critical, true);
  assert.deepEqual([...group.colors].map(([color, weight]) => [color, weight / group.weight]), [['#ff0000', 0.25], ['#0000ff', 0.75]]);
});

test('one split-damage hit preserves its proportional color palette', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  aggregation.add(event({ amount:120, weight:120, color:[['#ff0000', 0.25], ['#0000ff', 0.75]] }), 0, (group) => groups.push(snapshot(group)));
  flush(groups, aggregation, DAMAGE_GROUP_WINDOW);
  assert.deepEqual([...groups[0].colors], [['#ff0000', 30], ['#0000ff', 90]]);
});

test('damage-over-time and rapid summoned or triggered hits share the same spatial aggregation path', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  aggregation.add(event({ style:'dot', amount:15, weight:15, color:'#70e020' }), 2, (group) => groups.push(group));
  aggregation.add(event({ style:'hit', amount:25, weight:25, color:'#ffffff' }), 2.02, (group) => groups.push(group));
  aggregation.add(event({ style:'hit', amount:60, weight:60, color:'#a8ccff' }), 2.05, (group) => groups.push(group));
  flush(groups, aggregation, 2 + DAMAGE_GROUP_WINDOW);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].amount, 100);
  assert.equal(groups[0].direct, true);
});

test('separated combats and distinct worlds stay separate', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  aggregation.add(event(), 0, (group) => groups.push(group));
  aggregation.add(event({ x:DAMAGE_GROUP_RADIUS + 0.1 }), 0, (group) => groups.push(group));
  aggregation.add(event({ world:'other-dungeon' }), 0, (group) => groups.push(group));
  assert.equal(aggregation.pendingCount, 3);
  aggregation.flush(DAMAGE_GROUP_WINDOW, (group) => groups.push(snapshot(group)));
  assert.equal(groups.length, 3);
});

test('sustained damage emits on the original deadline instead of extending it', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  aggregation.add(event(), 0, (group) => groups.push(group));
  aggregation.add(event(), 0.1, (group) => groups.push(group));
  flush(groups, aggregation, DAMAGE_GROUP_WINDOW);
  assert.equal(groups.length, 1);
  aggregation.add(event(), 0.13, (group) => groups.push(group));
  assert.equal(aggregation.pendingCount, 1);
  flush(groups, aggregation, 0.13 + DAMAGE_GROUP_WINDOW);
  assert.equal(groups.length, 2);
});

test('clearing game state discards pending feedback and reuses aggregation records', () => {
  const groups = [], aggregation = new DamageNumberAggregator();
  aggregation.add(event(), 0, (group) => groups.push(group));
  aggregation.clear();
  assert.equal(aggregation.pendingCount, 0);
  flush(groups, aggregation, 1, 'dungeon', true);
  assert.equal(groups.length, 0);
  assert.equal(aggregation.pool.length, 1);
});

test('dense combat substantially reduces floating-number objects', () => {
  const groups = [], aggregation = new DamageNumberAggregator(), hits = 2000;
  const started = performance.now();
  for (let i = 0; i < hits; i++) aggregation.add(event({ amount:10 }), i * 0.00002, (group) => groups.push(group));
  flush(groups, aggregation, hits * 0.00002 + DAMAGE_GROUP_WINDOW, 'dungeon', true);
  const elapsedMs = performance.now() - started;
  assert.equal(groups.reduce((sum, group) => sum + group.amount, 0), hits * 10);
  assert.ok(groups.length < hits / 10, `grouped output (${groups.length}) is far below individual hits (${hits})`);
  console.log(`Grouped damage microbenchmark: ${hits} hits -> ${groups.length} text records in ${elapsedMs.toFixed(2)} ms`);
});
