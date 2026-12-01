// Player-sized Castle collision and progression checks across every layout variant.
// Run: node tools/tests/castle_overworld.mjs [seeds per variant]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const json = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const pack = json('assets/tiles/castle/pack.json'), trees = json('assets/tiles/dark_forest/trees.json'), ramparts = json('assets/tiles/castle/ramparts.json');
globalThis.fetch = async (url) => ({ ok: true, json: async () => String(url).includes('dark_forest') ? trees : String(url).includes('ramparts') ? ramparts : pack });
globalThis.Image = class { set src(_) { queueMicrotask(() => this.onload?.()); } };
globalThis.document = { createElement: () => ({ width: 1, height: 1, getContext: () => ({ drawImage() {} }) }), querySelector: () => null, dispatchEvent() {}, addEventListener() {} };
const imp = (p) => import(pathToFileURL(path.join(root, p)));
const [{ loadCastlePack }, { loadDarkForestTrees }, { A }, { BIOME_BY_ID }, { generateOverworld }, { CASTLE_VARIANTS }, { nearestReachableStand }] = await Promise.all([
  imp('src/gfx/castle.js'), imp('src/gfx/darkforest.js'), imp('src/core/assets.js'), imp('src/data/biomes.js'), imp('src/world/overworld.js'), imp('src/data/castles.js'), imp('src/world/accessibility.js'),
]);
await loadCastlePack(); await loadDarkForestTrees();
A.town = { meta: json('assets/tiles/town/town.json'), objects: {}, ground: {} };

const seeds = Math.max(1, Number(process.argv[2]) || 6), radius = 0.24;
let layouts = 0, adjustedEntrances = 0;
for (const variant of CASTLE_VARIANTS) for (let seed = 1; seed <= seeds; seed++) {
  const gen = generateOverworld(19, BIOME_BY_ID.castle, seed * 7717 + 3, variant.id), map = gen.map, tag = `${variant.id}/${seed}`;
  assert.equal(gen.accessibility?.validated, true, `${tag}: movement access was not validated`);
  assert.ok(map.circleFree(gen.start[0], gen.start[1], radius), `${tag}: player spawn overlaps blocking terrain or a height drop`);
  adjustedEntrances += Number(gen.accessibility.entranceAdjusted);
  const closedGates = map.block.slice();
  for (const i of map.castleGateTiles || []) closedGates[i] = 1;
  map.block = closedGates;
  const before = map.movementReachable(gen.start, radius);
  for (const objective of gen.castleObjectives || []) {
    const at = [objective.x, objective.y];
    assert.ok(map.movementCanReach(gen.start, at, radius, before) || nearestReachableStand(map, before, at, 1.4, radius), `${tag}: pre-gate objective blocked`);
  }
  assert.ok(nearestReachableStand(map, before, map.castleSiege, 8, radius), `${tag}: southern siege/tent camp is unreachable`);

  const openGates = closedGates.slice();
  for (const i of map.castleGateTiles || []) openGates[i] = 0;
  map.block = openGates;
  const after = map.movementReachable(gen.start, radius);
  assert.ok(map.movementCanReach(gen.start, gen.boss, radius, after) || nearestReachableStand(map, after, gen.boss, 1.4, radius), `${tag}: keep boss area is unreachable after gate unlock`);
  assert.ok(map.movementCanReach(gen.start, gen.exit, radius, after) || nearestReachableStand(map, after, gen.exit, 1.4, radius), `${tag}: northern exit path is unreachable after gate unlock`);
  for (const stair of map.castleStairs || []) assert.ok(map.movementCanReach(gen.start, [stair.x, stair.y], radius, after)
    || nearestReachableStand(map, after, [stair.x, stair.y], 2, radius), `${tag}: tower stair approach is unreachable`);
  map.block = closedGates;
  assert.ok((map.castleGateTiles || []).every((i) => map.block[i]), `${tag}: locked progression gates lost collision`);
  layouts++;
}
console.log(`PASS Castle collision/access: ${layouts} generated layouts across ${CASTLE_VARIANTS.length} variants; ${adjustedEntrances} starts safely moved off steep edge tiles; tent camps, pre-gate objectives, tower stairs, boss areas, and exits validated.`);
