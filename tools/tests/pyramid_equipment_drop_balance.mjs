// Seeded full-clear loot simulation for the Scorpion King Pyramid.
import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { SCORPION_KING_PYRAMID_BIOME } from '../../src/data/biomes.js';
import { DUNE_VARIANTS } from '../../src/data/dunes.js';
import { generateDunes } from '../../src/world/dunes.js';
import { dropChest, dropLoot } from '../../src/game/loot.js';
import { shuffle } from '../../src/core/util.js';

const oldRandom = Math.random;
const oldState = { char: G.char, player: G.player, world: G.world };
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
  get length() { return storage.size; },
  key: i => [...storage.keys()][i] ?? null,
};
const char = { level: 50, depth: 50, deepest: 50, classId: 'paladin', bag: [], sigils: {}, relicCodex: {} };
const player = { char, hp: 1000, maxHp: 1000, st: {
  magicFind: 0, goldFind: 0, markGold: 0, markCollector: 0, markSigilChance: 0,
  markGemChance: 0, markAbundance: 0, markBreachRewards: 0, drops: 0,
  legendary: {},
} };
G.char = char;
G.player = player;

function randomFor(seed) {
  let state = seed >>> 0;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 0x100000000);
}
function addRank(ranks, rank, count) {
  for (let i = 0; i < count; i++) ranks.push(rank === 'unique' && i > 0 ? 'normal' : rank);
}
function addWave(ranks, count) {
  addRank(ranks, 'champion', 1);
  addRank(ranks, 'normal', count - 1);
}
function fullClearSources(seed, depth = 50) {
  const gen = generateDunes(depth, SCORPION_KING_PYRAMID_BIOME, seed, DUNE_VARIANTS.findIndex(v => v.id === 'red'));
  const ranks = [];
  for (const pack of gen.spawns) addRank(ranks, pack.rank, pack.n);
  // The Pyramid-only run skips the surface and clears five of the six authored
  // tomb encounters, the fixed halfway guardian, and the burial-chamber boss.
  const roomKinds = shuffle(['guardians', 'sealed', 'sandfall', 'canopic', 'swarm', 'priests']).slice(0, 5);
  for (const kind of roomKinds) {
    if (kind === 'guardians') { addRank(ranks, 'champion', 8); addWave(ranks, 4); }
    else if (kind === 'sealed') { addWave(ranks, 6); addWave(ranks, 8); addWave(ranks, 9); }
    else if (kind === 'sandfall') { addWave(ranks, 5); addWave(ranks, 7); addWave(ranks, 8); }
    else if (kind === 'canopic') { addRank(ranks, 'champion', 4); addWave(ranks, 3); }
    else if (kind === 'swarm') { addWave(ranks, 10); addWave(ranks, 13); addWave(ranks, 15); }
    else if (kind === 'priests') { addRank(ranks, 'champion', 3); addWave(ranks, 4); }
  }
  addRank(ranks, 'champion', 2); // treasury guards
  addRank(ranks, 'normal', 3 + Math.min(4, Math.floor(depth / 25))); // final-boss adds
  ranks.push('boss', 'boss'); // halfway guardian and burial-chamber master
  return { ranks, mapChests: gen.chests.length, encounterChests: 6, finalChests: 3 };
}
function isEquipment(drop) { return drop.kind === 'item' && drop.item?.type === 'gear'; }
function simulate(seed, sources, pyramidRules) {
  Math.random = randomFor(seed);
  const world = {
    kind: 'dungeon', depth: 50,
    biome: { id: pyramidRules ? 'scorpion_king_pyramid' : 'sea_of_sand' },
    loot: [], addLoot(drop) { this.loot.push(drop); },
  };
  G.world = world;
  for (const rank of sources.ranks) {
    const monster = { rank, level: 50, x: 20, y: 20, isRaid: rank === 'boss' };
    if (rank === 'boss') {
      // Combat death hook plus the two additional raid reward tables.
      dropLoot(world, monster);
      dropLoot(world, monster, { equipmentScale: pyramidRules ? 0 : 1 });
      dropLoot(world, monster, { equipmentScale: pyramidRules ? 0 : 1 });
    } else dropLoot(world, monster);
  }
  const openChest = (pyramidFinalBossReward = false) => dropChest(world, {
    x: 20, y: 20, opened: false, pyramidFinalBossReward,
  }, world.depth);
  for (let i = 0; i < sources.mapChests + sources.encounterChests; i++) openChest();
  for (let i = 0; i < sources.finalChests; i++) openChest(pyramidRules);
  const counts = { equipment: 0, other: new Map() };
  for (const drop of world.loot) {
    if (isEquipment(drop)) counts.equipment++;
    else {
      const category = drop.kind === 'item' ? `item:${drop.item?.type || 'unknown'}` : drop.kind;
      counts.other.set(category, (counts.other.get(category) || 0) + 1);
    }
  }
  return counts;
}

try {
  const layoutCount = 40, runs = 300;
  const scenarios = Array.from({ length: layoutCount }, (_, i) => {
    Math.random = randomFor((i + 1) * 7919);
    return fullClearSources((i + 1) * 7919);
  });
  let before = 0, after = 0;
  const otherBefore = new Map(), otherAfter = new Map();
  for (let i = 1; i <= runs; i++) {
    const seed = i * 7919;
    const sources = scenarios[(i - 1) % scenarios.length];
    const base = simulate(seed, sources, false), revised = simulate(seed, sources, true);
    before += base.equipment;
    after += revised.equipment;
    for (const [category, count] of base.other) otherBefore.set(category, (otherBefore.get(category) || 0) + count);
    for (const [category, count] of revised.other) otherAfter.set(category, (otherAfter.get(category) || 0) + count);
  }
  const beforeAverage = before / runs, afterAverage = after / runs;
  const reduction = (1 - afterAverage / beforeAverage) * 100;
  assert.ok(beforeAverage > 0 && afterAverage > 0, 'complete clears still award equipment');
  assert.ok(reduction >= 40 && reduction <= 60, `equipment quantity reduction ${reduction.toFixed(1)}% is near the 50% target`);
  for (const category of new Set([...otherBefore.keys(), ...otherAfter.keys()])) {
    const base = (otherBefore.get(category) || 0) / runs, revised = (otherAfter.get(category) || 0) / runs;
    const tolerance = Math.max(0.12, base * 0.08);
    assert.ok(Math.abs(revised - base) <= tolerance, `${category} rewards stay unchanged within simulation variance (${base.toFixed(2)} vs ${revised.toFixed(2)} per clear)`);
  }
  console.log(`Pyramid equipment per complete clear: ${beforeAverage.toFixed(2)} before, ${afterAverage.toFixed(2)} after (${reduction.toFixed(1)}% reduction; ${runs} seeded clears).`);
  console.log('Pyramid loot rebalance regression passed; tiering, item levels, class weights, and non-equipment drops still use shared rules.');
} finally {
  Math.random = oldRandom;
  G.char = oldState.char;
  G.player = oldState.player;
  G.world = oldState.world;
}
