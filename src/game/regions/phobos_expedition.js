// Original full-sized City State Phobos. Kept out of current random modes as the
// authored environment foundation for the future key-powered expedition.
import { registerRegion } from '../regions.js';
import { loadBiomeArt, biomeTileSet } from '../../core/assets.js';
import { loadArtFor } from '../../core/enemyart.js';
import { DISTRICTS } from '../../data/phobos.js';
import { RNG, clamp } from '../../core/util.js';
import { generatePhobos, PHOBOS_SEED } from '../../world/phobos.js';
import { loadPhobosTex, phobosFloors, phobosTexReady, PH_V } from '../../gfx/phobostex.js';
import { PHOBOS_EXPEDITION } from '../../data/phobos-expedition.mjs';

const cityArts = [...new Map(DISTRICTS.flatMap((district) => [...district.foes, ...district.bosses])
  .filter((art) => art?.id && art?.arch).map((art) => [art.id, art])).values()];

function nearestReachableCityPoint(map, start, reachable, target, occupied = []) {
  let best = null, bestDistance = Infinity;
  for (let i = 0; i < reachable.length; i++) {
    if (!reachable[i]) continue;
    const x = (i % map.w) + 0.5, y = Math.floor(i / map.w) + 0.5;
    const distance = Math.hypot(x - target[0], y - target[1]);
    if (distance >= bestDistance || !map.circleFree(x, y, 0.24)
      || occupied.some(([ox, oy]) => Math.hypot(x - ox, y - oy) < 1.2)
      || !map.movementCanReach(start, [x, y], 0.24, reachable)) continue;
    best = [x, y]; bestDistance = distance;
  }
  return best;
}

export function populatePhobosCity(gen, seed = PHOBOS_SEED) {
  const rng = new RNG(seed);
  const validFoes = DISTRICTS.map((district) => district.foes.filter((art) => art?.id && art?.arch));
  const choose = (pool) => pool.length ? pool[rng.int(0, pool.length - 1)] : null;
  const spawns = [];

  // Preserve the upstream city encounter density: each ward gets 4–16 authored
  // patrol packs based on its reachable street area, using the current enemy pipeline.
  DISTRICTS.forEach((district, index) => {
    const spots = gen.spots[index] || [];
    if (!spots.length) return;
    const count = Math.round(clamp(spots.length / 22, 4, 16));
    for (let i = 0; i < count; i++) {
      const at = spots[rng.int(0, spots.length - 1)];
      const art = choose(validFoes[index]);
      if (!art) continue;
      spawns.push({ id: `patrol-${district.id}-${i}`, x: at[0], y: at[1], arch: art.arch, n: 2 + rng.int(0, 2), rank: 'normal',
        look: { art: art.id }, name: art.name, phobosDistrict: district.id });
    }

    const square = gen.squares[district.id];
    const bosses = district.bosses.filter((art) => art?.id && art?.arch);
    for (let i = 0; square && i < bosses.length; i++) {
      const art = bosses[i];
      const angle = (i / Math.max(1, bosses.length)) * Math.PI * 2;
      const target = [square.x + Math.cos(angle) * 2.5, square.y + Math.sin(angle) * 2.5];
      const candidates = (gen.spots[index] || []).slice().sort((a, b) =>
        Math.hypot(a[0] - target[0], a[1] - target[1]) - Math.hypot(b[0] - target[0], b[1] - target[1]));
      const at = candidates[0] || [square.x, square.y];
      spawns.push({ id: `boss-${district.id}-${i}`, x: at[0], y: at[1], arch: art.arch, n: 1, rank: 'boss',
        look: { art: art.id }, name: art.name, phobosDistrict: district.id });
    }
  });

  gen.spawns = spawns;
  gen.roster = [...new Set(spawns.filter((spawn) => spawn.rank !== 'boss').map((spawn) => spawn.arch))];
  gen.looks = {
    all: () => cityArts.map((art) => ({ art: art.id })),
    ids: () => cityArts.map((art) => art.id),
    pick: (arch, random = Math.random) => {
      const pool = cityArts.filter((art) => art.arch === arch);
      const value = Number(random());
      return pool.length ? { art: pool[Math.min(pool.length - 1, Math.max(0, Math.floor(value * pool.length)))]?.id } : null;
    },
  };
  return gen;
}

export function buildPhobosCity(biome, tileset, seed = PHOBOS_SEED) {
  const gen = populatePhobosCity(generatePhobos(biome, tileset, seed), seed);
  const reachable = gen.map.movementReachable(gen.start, 0.24);
  let repaired = 0;
  const chestSpots = [];
  for (const chest of gen.chests) {
    if (!gen.map.movementCanReach(gen.start, [chest.x, chest.y], 0.24, reachable)
      || chestSpots.some(([x, y]) => Math.hypot(chest.x - x, chest.y - y) < 1.2)) {
      const at = nearestReachableCityPoint(gen.map, gen.start, reachable, [chest.x, chest.y], chestSpots);
      if (!at) throw new Error('City State Phobos could not place a yard chest on reachable ground.');
      [chest.x, chest.y] = at;
      repaired++;
    }
    chestSpots.push([chest.x, chest.y]);
  }
  for (const spawn of gen.spawns) {
    if (gen.map.movementCanReach(gen.start, [spawn.x, spawn.y], 0.24, reachable)) continue;
    const at = nearestReachableCityPoint(gen.map, gen.start, reachable, [spawn.x, spawn.y]);
    if (!at) throw new Error(`City State Phobos could not place ${spawn.name || 'an encounter'} on reachable ground.`);
    [spawn.x, spawn.y] = at;
    repaired++;
  }
  // The expedition rewards exploration, not a single entrance cache. Expand
  // the authored yard caches to three times their original density using the
  // city generator's reachable street points, distributed across districts.
  const baseChestCount = gen.chests.length;
  const targetChestCount = baseChestCount * PHOBOS_EXPEDITION.rewardMultipliers.chests;
  const chestCandidates = gen.spots.flat().filter(([x, y]) => {
    const tile = gen.map.tileIdx(x, y);
    return reachable[tile] && gen.map.circleFree(x, y, 0.22);
  });
  const pointOrder = (point) => {
    let value = (Math.floor(point[0] * 31) ^ Math.floor(point[1] * 97) ^ Number(gen.seed || seed)) >>> 0;
    value ^= value >>> 16; value = Math.imul(value, 0x7feb352d); value ^= value >>> 15;
    return value >>> 0;
  };
  chestCandidates.sort((a, b) => pointOrder(a) - pointOrder(b));
  for (const [x, y] of chestCandidates) {
    if (gen.chests.length >= targetChestCount) break;
    if (gen.chests.some((chest) => Math.hypot(chest.x - x, chest.y - y) < 2.4)
      || gen.spawns.some((spawn) => Math.hypot(spawn.x - x, spawn.y - y) < 1.5)) continue;
    gen.chests.push({ x, y, rare: false, phobosExpeditionBonusChest: true });
  }
  gen.phobosChestDensity = { original: baseChestCount, target: targetChestCount, generated: gen.chests.length };
  if (!gen.map.movementCanReach(gen.start, gen.exit, 0.24, reachable)) {
    throw new Error('City State Phobos Castle Approach exit is not reachable from the outer road.');
  }
  gen.accessibility = { validated: true, repairs: repaired, movementRadius: 0.24 };
  const floors = tileset.floors.slice();
  while (floors.length < PH_V) floors.push(floors[0]);
  for (const [index, floor] of phobosFloors().entries()) floors[PH_V + index] = floor || floors[0];
  gen.phobosFloorEntries = floors;
  gen.phobosCity = true;
  gen.seed = Number(seed) >>> 0;
  return gen;
}

registerRegion({
  id: 'phobos_expedition',
  portal: 'City State Phobos: the original walled capital, its eleven districts, and the road to Castle Velscour.',
  async load(biome) {
    await Promise.all([loadBiomeArt(biome), loadPhobosTex(), loadArtFor(cityArts.map((art) => art.id))]);
  },
  ready: () => phobosTexReady(),
  generate(_depth, biome, seed = PHOBOS_SEED) {
    // The upstream city is intentionally a single authored layout; dungeon depth
    // controls combat scaling only and never changes the capital's geometry.
    return buildPhobosCity(biome, biomeTileSet(biome), seed);
  },
  createRun(world, gen) {
    world.phobos = true;
    world.phobosCity = true;
    world.phobosDistrictMap = gen.district;
    world.phobosDistricts = DISTRICTS.map(({ id, name }) => ({ id, name }));
    world.phobosSquares = gen.squares;
    world.phobosStreetSpots = gen.spots;
    world.phobosSeed = gen.seed ?? PHOBOS_SEED;
    world.noAmbushRespawn = true;
    world.ambushT = Infinity;
    return { runtimeMode: 'static' };
  },
  intro: () => 'Beyond the Marches stands City State Phobos: a walled capital of eleven districts, hidden houses, and the Castle Approach.',
  amb: 'necropolis',
});
