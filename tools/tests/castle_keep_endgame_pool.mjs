import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BIOME_BY_ID, CASTLE_KEEP_ENDGAME_BIOMES, ENDGAME_POOL_VERSION, biomesForDepth, biomeChoices, drawBiome, takeBiome, syncSavedEndgamePool } from '../../src/data/biomes.js';
import { CASTLE_KEEP_LAYOUTS } from '../../src/data/castlekeeplayouts.js';
import { generateDungeon } from '../../src/world/dungeon.js';
import { createEndgameRun } from '../../src/game/endgame-run.js';
import { endgameRunConfig } from '../../src/data/endgame-run-config.js';

const pack = JSON.parse(await readFile(new URL('../../assets/tiles/castle_keep/pack.json', import.meta.url), 'utf8'));
const families = Object.keys(pack.walls);
const tileset = {
  floors: pack.floors.map((floor) => ({ ...floor })), bases: [0], features: [], families,
  walls: Object.fromEntries(families.map((family) => [family, Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 1, [[]]]))])),
  scatter: [], k: 1, arches: pack.arches, archSpan: pack.archSpan, doors: pack.doors, pack: 'castle_keep',
};
const depth = 101, pool = biomesForDepth(depth), snapshot = pool.slice().sort();
assert.equal(CASTLE_KEEP_ENDGAME_BIOMES.length, CASTLE_KEEP_LAYOUTS.length);
assert.equal(new Set(CASTLE_KEEP_ENDGAME_BIOMES.map((biome) => biome.id)).size, CASTLE_KEEP_LAYOUTS.length);
assert.ok(!pool.includes('castle_keep'));

const oldSave = { depth: 40, nextBiome: 'castle_keep', endgamePoolVersion: 8,
  biomeBag: ['castle_keep', 'castle_velscour', 'phobos-city-family', 'catacombs'],
  biomeBagRegistryTokens: ['castle_keep', 'castle_velscour', 'phobos-city-family', 'catacombs'] };
syncSavedEndgamePool(oldSave, pool);
assert.ok(!oldSave.biomeBag.includes('castle_keep'));
assert.ok(!oldSave.biomeBag.includes('castle_velscour'));
assert.ok(!oldSave.biomeBag.includes('phobos-city-family'));
assert.ok(CASTLE_KEEP_ENDGAME_BIOMES.every(({ id }) => oldSave.biomeBag.includes(id)));
assert.equal(oldSave.depth, 40, 'pool migration preserves campaign depth');

for (let i = 0; i < CASTLE_KEEP_LAYOUTS.length; i++) {
  const layout = CASTLE_KEEP_LAYOUTS[i], biome = CASTLE_KEEP_ENDGAME_BIOMES[i];
  assert.equal(biome.castleKeepLayoutId, layout.id);
  assert.ok(pool.includes(biome.id), `${layout.id} has an independent pool entry`);
  assert.ok(endgameRunConfig(biome.id), `${layout.id} has standard Endgame rules`);
  const char = { biomeBag: [biome.id], biomeBagRegistryTokens: snapshot,
    endgamePoolVersion: ENDGAME_POOL_VERSION, lastBiome: snapshot.find((id) => id !== biome.id) };
  assert.equal(drawBiome(char, depth), biome.id, `${layout.id} is selectable for town entry`);
  const exitChar = { ...char, biomeBag: [biome.id] };
  assert.ok(biomeChoices(exitChar, depth, 3).includes(biome.id), `${layout.id} is available through the exit chooser`);
  takeBiome(exitChar, biome.id, depth);

  const gen = generateDungeon(depth, biome, tileset, (i + 1) * 7919);
  assert.equal(gen.layoutId, layout.id, `${layout.id} uses its authored layout`);
  assert.ok(gen.map && gen.start && gen.exit);
  const actors = [];
  for (const spawn of gen.spawns) for (let n = 0; n < Math.max(1, spawn.n || 1); n++) actors.push({
    team: 'enemy', rank: spawn.rank || 'normal', arch: spawn.arch, x: spawn.x, y: spawn.y,
    hp: 100, maxHp: 100, dead: false,
  });
  const boss = actors.find((actor) => actor.rank === 'boss' || actor.rank === 'raid');
  assert.ok(boss, `${layout.id} has the required guardian`);
  const world = { kind: 'dungeon', depth, biome, environmentVariant: biome.id,
    environmentTrapSeed: (i + 1) * 7919, map: gen.map, startPos: gen.start,
    player: { x: gen.start[0], y: gen.start[1], dead: false }, creatures: actors, boss };
  const run = createEndgameRun(world, { now: 1000 });
  assert.equal(run.depth, depth, `${layout.id} retains current Endgame depth instead of its layout index`);
  assert.equal(run.biome, biome.id);
  assert.equal(run.bossTotal, 1);
  assert.ok(run.forcesTotal > 0 && run.requiredForceKills <= run.forcesTotal);
  assert.equal(run.limitMs, endgameRunConfig(biome.id).limitMs);
}
console.log(`PASS: ${CASTLE_KEEP_LAYOUTS.length} Castle Keep layouts independently selected, generated, and initialized with Endgame objectives/timers at depth ${depth}; migration preserved the old campaign depth.`);
