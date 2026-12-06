import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { A } from '../../src/core/assets.js';
import { PHOBOS_EXPEDITION_BIOME, biomesForDepth, BIOME_BY_ID } from '../../src/data/biomes.js';
import { DISTRICTS } from '../../src/data/phobos.js';
import { PHOBOS_SEED, PW, PH, generatePhobos, toMap } from '../../src/world/phobos.js';
import { phobosPathMapColor } from '../../src/gfx/mapcolors.js';
import { buildPhobosCity } from '../../src/game/regions/phobos_expedition.js';

const root = new URL('../../', import.meta.url);
const meta = JSON.parse(await readFile(new URL('assets/tiles/ph_city/pack.json', root), 'utf8'));
const townMeta = JSON.parse(await readFile(new URL('assets/tiles/town/town.json', root), 'utf8'));
for (const path of ['assets/tiles/phobos/phobos.webp', 'assets/tiles/phobos/phobos.json', 'assets/tiles/phobos/dress.webp', 'assets/tiles/phobos/dress.json', 'assets/tiles/town/objects.webp']) {
  await readFile(new URL(path, root));
}
A.town = { meta: townMeta, ground: {}, objects: { width: 2048, height: 2048 } };
const floors = meta.floors.map((floor) => ({ ...floor }));
const families = Object.keys(meta.walls);
const walls = Object.fromEntries(families.map((family) => [family, Object.fromEntries(Array.from({ length: 15 }, (_, i) => {
  const mask = i + 1, arms = [];
  if (mask & 1) arms.push({ arm: 'NE' }); if (mask & 2) arms.push({ arm: 'SE' });
  if (mask & 4) arms.push({ arm: 'SW' }); if (mask & 8) arms.push({ arm: 'NW' });
  return [mask, [arms]];
}))]));
const tileset = { floors, bases: floors.map((floor, i) => floor.seamless ? i : -1).filter((i) => i >= 0),
  features: floors.map((floor, i) => !floor.seamless ? i : -1).filter((i) => i >= 0), families, walls, scatter: [] };

assert.equal(BIOME_BY_ID.phobos_expedition, PHOBOS_EXPEDITION_BIOME);
assert.ok(!biomesForDepth(1).some((id) => id.includes('phobos')));
assert.ok(!biomesForDepth(101).some((id) => id.includes('phobos')));
const started = performance.now();
const city = buildPhobosCity(PHOBOS_EXPEDITION_BIOME, tileset);
const generationMs = performance.now() - started;
assert.equal(PW, 344);
assert.equal(PH, 204);
assert.equal(city.map.w, 204);
assert.equal(city.map.h, 344);
assert.equal(city.seed, PHOBOS_SEED);
assert.equal(DISTRICTS.length, 11);
assert.equal(Object.keys(city.squares).length, DISTRICTS.length);
assert.ok(city.buildings.length >= 900, `full city building count ${city.buildings.length}`);
assert.ok(city.props.length >= 1500, `city dressing count ${city.props.length}`);
assert.ok(city.chests.length >= 10, `yard treasure count ${city.chests.length}`);
assert.equal(city.phobosChestDensity.generated, city.phobosChestDensity.target, 'expedition chest density reaches the threefold target');
assert.ok(city.map.movementCanReach(city.start, city.exit, 0.24), 'Castle Approach exit is reachable');
assert.ok(city.map.phobosPath instanceof Uint8Array, 'the entrance route has an explored-terrain map mask');
assert.ok(city.map.phobosPath.includes(1) && city.map.phobosPath.includes(2), 'the route has recognizable cobbled core and stone shoulder classes');
assert.notEqual(phobosPathMapColor(undefined, 1), phobosPathMapColor(undefined, 2), 'route and road edge are distinct on the TAB map and minimap');
for (const x of [20, 34, 50, 64, 78, 88, 105, 125]) {
  const [mx, my] = toMap(x + 0.5, x >= 44 && x < 84 ? 102 + 13 * Math.sin(((x - 44) / 40) * Math.PI * 3) + 0.5 : 102.5);
  const tile = city.map.tileIdx(mx, my);
  assert.equal(city.map.phobosPath[tile], 1, `entrance route is mapped continuously at plan x=${x}`);
  assert.equal(city.map.block[tile], 0, `entrance route remains walkable at plan x=${x}`);
}
const roadStart = city.map.tileIdx(...city.start), roadGoal = city.map.tileIdx(...city.exit), roadSeen = new Uint8Array(city.map.w * city.map.h), roadQueue = [roadStart];
roadSeen[roadStart] = 1;
for (let head = 0; head < roadQueue.length && !roadSeen[roadGoal]; head++) {
  const i = roadQueue[head], x = i % city.map.w;
  const y = Math.floor(i / city.map.w);
  const nextTiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < city.map.w && ny >= 0 && ny < city.map.h) nextTiles.push(ny * city.map.w + nx);
  }
  for (const next of nextTiles) {
    if (next >= 0 && next < roadSeen.length && !roadSeen[next] && city.map.phobosPath[next] === 1) { roadSeen[next] = 1; roadQueue.push(next); }
  }
}
assert.ok(roadSeen[roadGoal], "paved route connects the entry portal to the Castle Gate along the mapped King's Mile");
for (let i = 0; i < city.map.phobosPath.length; i++) if (city.map.phobosPath[i]) {
  assert.equal(city.map.block[i], 0, 'mapped entrance road never overlays an impassable tile');
}
const reachable = city.map.movementReachable(city.start, 0.24);
for (const chest of city.chests) assert.ok(city.map.movementCanReach(city.start, [chest.x, chest.y], 0.24, reachable), 'yard chest is reachable');
for (const spawn of city.spawns) assert.ok(city.map.movementCanReach(city.start, [spawn.x, spawn.y], 0.24, reachable), `${spawn.name} encounter is reachable`);
assert.ok(city.spawns.some((spawn) => spawn.rank === 'boss'));
assert.ok(city.spawns.some((spawn) => spawn.rank !== 'boss'));
assert.ok(Math.max(...city.map.v) < city.phobosFloorEntries.length, 'all Phobos floor IDs resolve in the per-world tile table');
assert.equal(city.phobosFloorEntries.length, 244, 'town floors plus 26 four-quarter Phobos surfaces fit byte tile IDs');

const stable = buildPhobosCity(PHOBOS_EXPEDITION_BIOME, tileset);
assert.deepEqual(stable.map.t, city.map.t, 'original fixed-seed layout remains stable');
assert.deepEqual(stable.map.v, city.map.v, 'original district and surface assignment remains stable');
assert.deepEqual(stable.spawns.map(({ x, y, rank, name }) => [x, y, rank, name]), city.spawns.map(({ x, y, rank, name }) => [x, y, rank, name]), 'encounters are deterministic');

const expectedPatrolPacks = city.spots.reduce((sum, spots) => sum + (spots.length ? Math.round(Math.min(16, Math.max(4, spots.length / 22))) : 0), 0);
const patrols = city.spawns.filter((spawn) => spawn.rank !== 'boss');
const bosses = city.spawns.filter((spawn) => spawn.rank === 'boss');
assert.equal(patrols.length, expectedPatrolPacks);
const alternate = buildPhobosCity(PHOBOS_EXPEDITION_BIOME, tileset, PHOBOS_SEED + 1);
assert.equal(alternate.seed, PHOBOS_SEED + 1, 'new expedition seed is retained');
assert.notDeepEqual(alternate.map.t, city.map.t, 'fresh expedition seed generates a different city layout');
console.log(JSON.stringify({ result: 'pass', plan: `${PW}x${PH}`, world: `${city.map.w}x${city.map.h}`, districts: DISTRICTS.length,
  buildings: city.buildings.length, decorations: city.props.length, reachableTiles: reachable.reduce((sum, value) => sum + value, 0),
  patrolPacks: patrols.length, patrolEnemies: patrols.reduce((sum, spawn) => sum + spawn.n, 0), namedBosses: bosses.length,
  treasureChests: city.chests.length, generationMs: Number(generationMs.toFixed(1)), deterministicRepeat: true }));
