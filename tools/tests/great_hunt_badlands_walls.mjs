// Regression test for indestructible structural terrain in Great Hunt's Red Badlands.
// Run: node tools/tests/great_hunt_badlands_walls.mjs
import assert from 'node:assert/strict';
import { World } from '../../src/game/world.js';
import { Clutter, breakClutter } from '../../src/game/clutter.js';
import { hit } from '../../src/game/combat.js';

const W = 8, H = 8;
const wallIndex = 2 * W + 2, crateIndex = 2 * W + 4;
const map = { w: W, h: H, block: new Uint8Array(W * H), clutter: new Uint8Array(W * H), flowFrom: [-999, -999], blockKey: 0 };
map.block[wallIndex] = map.block[crateIndex] = 1;
const cliff = { kind: 'scatter', x: 2.5, y: 2.5, spr: { name: 'sunbaked_sandstone_cliff', cliff: true }, indestructible: true };
const crate = { kind: 'scatter', x: 4.5, y: 2.5, spr: { name: 'crate' } };
const world = new World('dungeon', { map, biome: { id: 'great_hunt' }, environmentVariant: 'badlands', props: [cliff, crate] });

assert.equal(world.map.block[wallIndex], 1, 'wall collision remains blocked');
assert.equal(world.map.clutter[wallIndex], 0, 'structural wall is not registered as destructible clutter');
assert.equal(world.creatures.some((entity) => entity.clutter && entity.prop === cliff), false, 'structural wall has no attackable clutter entity');
assert.equal(world.map.clutter[crateIndex], 1, 'breakable container remains registered as clutter');
const crateTarget = world.creatures.find((entity) => entity.clutter && entity.prop === crate);
assert.ok(crateTarget instanceof Clutter && crateTarget.targetable, 'crate remains an attackable Clutter target');
assert.equal(cliff.indestructible, true, 'generator metadata is preserved on the structural prop');

// Defend against legacy/direct clutter wrappers as well as normal combat paths.
const wallTarget = new Clutter(world, cliff);
world.creatures.push(wallTarget);
const originalHp = wallTarget.hp;
for (const element of ['phys', 'fire', 'cold', 'poison', 'light', 'acid', 'arcane']) {
  for (const amount of [1, 1000, 1e12]) {
    assert.equal(hit(null, wallTarget, amount, element, { force: true, aoe: true }), 0,
      `${element} damage (${amount}) cannot damage structural terrain, even when forced`);
    assert.equal(wallTarget.hp, originalHp);
    assert.equal(wallTarget.dead, false);
    assert.equal(wallTarget.clutterBroken, undefined);
  }
}
breakClutter(wallTarget);
wallTarget.die(null);
assert.equal(world.props.includes(cliff), true, 'wall art is retained');
assert.equal(world.map.block[wallIndex], 1, 'wall remains solid after direct break attempts');
assert.equal(world.map.clutter[wallIndex], 0, 'wall never becomes a breakable clutter tile');
assert.equal(world.map.blockKey, 0, 'failed damage does not invalidate pathfinding');
assert.equal(world.creatures.includes(wallTarget), true, 'failed damage does not remove the defensive wrapper');

console.log('PASS: Red Badlands structural walls reject all tested damage while collision remains solid and crates remain breakable.');
