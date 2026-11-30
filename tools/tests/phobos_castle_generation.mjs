import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { A } from '../../src/core/assets.js';
import { BIOME_BY_ID, CAMPAIGN_PHOBOS_DEPTHS, DEPTH_BIOME_RANGES, biomesForDepth, campaignActForBiome, drawBiome } from '../../src/data/biomes.js';
import { PHOBOS_ENVIRONMENTS, PHOBOS_VARIANTS, PHOBOS_DISTRICTS } from '../../src/data/phobosfamily.js';
import { phobosPathMapColor } from '../../src/gfx/mapcolors.js';
import { phobosReducedWallGeometry } from '../../src/gfx/phoboswall.js';
import { generatePhobosCastle } from '../../src/world/phoboscastle.js';
import '../../src/game/regions/phobos.js';
import { REGIONS } from '../../src/game/regions.js';
import { ambushTick } from '../../src/game/mayhem.js';

const root = new URL('../../', import.meta.url);
const packFor = (pack) => new URL(`assets/tiles/${pack}/pack.json`, root);
function packToTileset(meta) {
  const floors = meta.floors.map((floor) => ({ ...floor, material: floor.material || floor.name }));
  const families = Object.keys(meta.walls);
  const walls = Object.fromEntries(families.map((family) => [family, Object.fromEntries(Array.from({ length: 15 }, (_, i) => {
    const mask = i + 1, arms = [];
    if (mask & 1) arms.push({ arm: 'NE' }); if (mask & 2) arms.push({ arm: 'SE' });
    if (mask & 4) arms.push({ arm: 'SW' }); if (mask & 8) arms.push({ arm: 'NW' });
    return [mask, [arms]];
  }))]));
  return { floors, bases: floors.map((f, i) => f.seamless ? i : -1).filter((i) => i >= 0), features: floors.map((f, i) => !f.seamless ? i : -1).filter((i) => i >= 0), families, walls, k: 1 };
}

assert.equal(PHOBOS_VARIANTS.length, 38, 'existing 38 Phobos theme/district selection IDs remain registered');
assert.deepEqual(PHOBOS_ENVIRONMENTS.map((env) => PHOBOS_VARIANTS.filter((variant) => variant.phobosAct === env.act).length), [10, 9, 9, 10]);
for (const env of PHOBOS_ENVIRONMENTS) assert.notEqual(phobosPathMapColor(env.id, 1), phobosPathMapColor(env.id, 2), `${env.id}: TAB and minimap path/shoulder colors differ`);
const wallGeometry = phobosReducedWallGeometry({ sy: 100, h: 237 }, 1.5);
assert.equal(wallGeometry.sections.reduce((sum, part) => sum + part.h, 0), 237 * 0.5, 'short walls retain only the original top and base quarters');
assert.equal(wallGeometry.height, 237 * 0.5 * 1.5, 'shortened wall height is half-scale without rescaling source masonry');
assert.equal(wallGeometry.sections[1].sy + wallGeometry.sections[1].h, 100 + 237, 'lower course remains anchored to the original wall foot');
for (const variant of PHOBOS_VARIANTS) {
  assert.ok(BIOME_BY_ID[variant.id], `registered biome ${variant.id}`);
  for (const depth of CAMPAIGN_PHOBOS_DEPTHS[variant.phobosAct]) {
    assert.equal(campaignActForBiome(depth, variant.id), variant.phobosAct);
    assert.ok(biomesForDepth(depth).includes(variant.id));
  }
  assert.ok(!biomesForDepth(101).includes(variant.id), `${variant.id} remains campaign content but is excluded from Infinite Endgame`);
}

// Supply the same shared town atlas used by the game. The generator must append
// local floor references rather than mutating a cached biome tileset.
const boundaryAssets = ['t_ancient_oak', 't_mature_ash', 't_tall_elm', 't_medium_willow', 't_crooked_oak', 't_dead_oak', 't_wind_juniper', 't_dead_thorn', 't_twin_birch', 't_scots_pine', 't_old_cedar', 't_medium_fir', 't_storm_deadwood', 'thorn_bush', 'dry_reeds', 'fieldstone_cluster', 'leafy_shrub', 'moss_boulder'];
A.town = { ground: {}, objects: { width: 1, height: 1 }, meta: {
  tile: [160, 80], floors: { grass: [0, 0], dirt: [160, 0], trampled_verge: [320, 0], gravel: [480, 0] },
  objects: Object.fromEntries(boundaryAssets.map((name) => [name, [0, 0, 160, 300, -80, -280]])),
} };

const runs = new Map(), perVariantSeeds = 4;
for (const variant of PHOBOS_VARIANTS) {
  const meta = JSON.parse(await readFile(await packFor(variant.pack), 'utf8'));
  const tileset = packToTileset(meta), initialFloorCount = tileset.floors.length;
  const env = PHOBOS_ENVIRONMENTS.find((entry) => entry.id === variant.phobosEnvironment);
  const eligible = PHOBOS_DISTRICTS.filter((district) => env.eligible.includes(district.id)).map((district) => district.id);
  for (let seed = 1; seed <= perVariantSeeds; seed++) {
    const seedValue = (Math.imul(seed, 0x9e3779b1) ^ variant.id.length * 7919 ^ variant.phobosAct * 0x85ebca6b) >>> 0;
    const gen = REGIONS.phobos_city_family.generate(variant.phobosAct * 25, variant, seedValue, tileset);
    assert.equal(gen.districts.length, 3, `${variant.id} seed ${seed}: exactly three areas`);
    assert.equal(new Set(gen.districts).size, 3, `${variant.id} seed ${seed}: no duplicate districts`);
    assert.ok(gen.districts.every((id) => eligible.includes(id)), `${variant.id} seed ${seed}: theme eligibility honored`);
    assert.ok(gen.areas.every((area) => gen.map.movementCanReach(gen.start, area.center, 0.24)), `${variant.id} seed ${seed}: all ward centers reachable from outdoor start`);
    assert.ok(gen.map.movementCanReach(gen.start, gen.exit, 0.24), `${variant.id} seed ${seed}: exit reachable`);
    assert.ok(gen.map.movementCanReach(gen.start, gen.boss, 0.24), `${variant.id} seed ${seed}: boss reachable`);
    assert.ok(gen.areas.every((area) => area.bounds.width > 0 && area.bounds.height > 0), `${variant.id} seed ${seed}: area bounds valid`);
    assert.ok(gen.spawns.filter((spawn) => spawn.rank !== 'boss').length <= 6, `${variant.id} seed ${seed}: encounter pack count does not exceed prior district budget`);
    assert.equal(gen.chests.length, 1, `${variant.id} seed ${seed}: existing single chest quantity preserved`);
    assert.equal(gen.map.phobosReducedWalls, true);
    assert.ok(gen.map.walls.length > 0 && gen.map.walls.every((wall) => wall.reducedHeight), `${variant.id} seed ${seed}: Phobos wall art uses shortened slices`);
    assert.ok(gen.exterior && gen.exterior.start[1] > gen.areas[2].bounds.y + gen.areas[2].bounds.height - 1, `${variant.id} seed ${seed}: outdoor arrival below castle wards`);
    assert.ok(gen.map.phobosPath.some((value) => value === 1), `${variant.id} seed ${seed}: marked main route exists`);
    assert.ok(gen.map.phobosPath.some((value) => value === 2), `${variant.id} seed ${seed}: route shoulders exist`);
    assert.ok(gen.map.phobosBoundary?.some((value, index) => value && gen.map.block[index]), `${variant.id} seed ${seed}: woodland boundary cells are visibly blocked`);
    assert.ok(gen.props.some((prop) => prop.phobosBoundary && prop.spr && prop.tree), `${variant.id} seed ${seed}: boundary uses registered tree artwork (${gen.props.filter((prop) => prop.phobosBoundary).length} boundary props)`);
    assert.ok([...gen.map.block].some(Boolean), `${variant.id} seed ${seed}: collisions retained`);
    assert.equal(tileset.floors.length, initialFloorCount, `${variant.id} seed ${seed}: shared tileset was not mutated`);
    assert.ok(Array.isArray(gen.phobosFloorEntries) && gen.phobosFloorEntries.length > initialFloorCount, `${variant.id} seed ${seed}: outdoor floor artwork attached locally`);
    assert.equal(gen.spawns.filter((spawn) => spawn.rank === 'boss').length, 1, `${variant.id} seed ${seed}: one required final boss`);
    assert.ok(gen.spawns.some((spawn) => spawn.phobosWardLord), `${variant.id} seed ${seed}: boss is tagged for existing completion mechanics`);
    const key = `${variant.phobosEnvironment}:${variant.phobosDistrict}`;
    if (!runs.has(key)) runs.set(key, new Set());
    runs.get(key).add(`${gen.districts.join(',')}:${gen.areas.map((area) => area.center.join(',')).join(';')}:${gen.boss.join(',')}`);

    const character = { depth: variant.phobosAct * 25, campaign: { act1Complete: true, act2Complete: false } };
    const world = { creatures: [], player: { dead: false, x: gen.start[0], y: gen.start[1] }, roster: ['knight'], kind: 'dungeon' };
    let completed = 0;
    const scenario = REGIONS.phobos_city_family.createRun(world, gen, variant, variant.phobosAct * 25, () => completed++);
    assert.equal(world.noAmbushRespawn, true);
    ambushTick(world, 1200);
    assert.equal(world.creatures.length, 0, 'Phobos run does not install a delayed respawn loop');
    scenario.bossDefeated(); scenario.bossDefeated();
    assert.equal(completed, 1, 'boss completion is idempotent');
    assert.equal(character.depth, variant.phobosAct * 25, 'generating/completing a Phobos run does not mutate a saved character depth');
  }
}
for (const [key, signatures] of runs) assert.ok(signatures.size >= 2, `${key}: seeds vary the three-ward lineup or boss location`);

const originalRandom = Math.random;
try {
  for (const env of PHOBOS_ENVIRONMENTS) {
    const eligibleDepth = CAMPAIGN_PHOBOS_DEPTHS[env.act][0];
    Math.random = () => 0.01;
    const picked = drawBiome({ lastPhobosDistrict: null }, eligibleDepth);
    assert.equal(BIOME_BY_ID[picked]?.phobosAct, env.act, `Act ${env.act} campaign selection remains available`);
  }
} finally { Math.random = originalRandom; }
assert.equal(DEPTH_BIOME_RANGES[24].ids.includes('catacombs'), true, 'Act I finale remains on a bone-themed campaign environment');
assert.equal(DEPTH_BIOME_RANGES[49].ids.includes('scorpion_king_pyramid'), true, 'Act II finale unchanged');
assert.equal(DEPTH_BIOME_RANGES[74].ids.includes('snowy_summit'), true, 'Act III finale unchanged');
assert.equal(DEPTH_BIOME_RANGES[99].ids.includes('throne'), true, 'Act IV finale unchanged');

console.log(`PASS: ${PHOBOS_VARIANTS.length} Phobos IDs and ${PHOBOS_VARIANTS.length * perVariantSeeds} seeded levels; 3 unique eligible wards, outdoor start/path, route connectivity, boss/exit access, collisions, shortened wall art, one chest/boss, selection and progression invariants verified.`);
