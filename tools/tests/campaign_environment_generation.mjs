import assert from 'node:assert/strict';
import { BIOME_BY_ID, CAMPAIGN_BOSS_ENVIRONMENTS, DEPTH_BIOME_RANGES } from '../../src/data/biomes.js';
import { PHOBOS_VARIANTS } from '../../src/data/phobosfamily.js';
import { generateDungeon } from '../../src/world/dungeon.js';

const tileset = {
  bases: [0], features: [], floors: [{ name: 'test stone', lum: 0.5 }], families: ['test'],
  scatter: [], k: 1, pack: 'catacombs', arches: [], archSpan: {}, doors: [],
};

assert.equal(DEPTH_BIOME_RANGES.length, 100);
const ordinary = [...new Set(DEPTH_BIOME_RANGES
  .filter((range) => !range.ids.some((id) => BIOME_BY_ID[id]?.phobos))
  .map((range) => range.ids[0]))];
let seed = 17;
for (const id of ordinary) {
  const range = DEPTH_BIOME_RANGES.find((entry) => entry.ids.includes(id));
  const generated = generateDungeon(range.start, BIOME_BY_ID[id], tileset, seed++ * 7919);
  assert.ok(generated?.map, `${id} generates at assigned campaign depth ${range.start}`);
}

for (const variant of PHOBOS_VARIANTS) {
  const range = DEPTH_BIOME_RANGES.find((entry) => entry.ids.includes(variant.id));
  assert.ok(range, `${variant.id} has a campaign sequence slot`);
  const generated = generateDungeon(range.start, BIOME_BY_ID[variant.id], tileset, seed++ * 7919);
  assert.ok(generated?.map, `${variant.id} generates at assigned campaign depth ${range.start}`);
  assert.equal(BIOME_BY_ID[variant.id].phobosDistrict, variant.phobosDistrict, `${variant.id} resolves to its registered district`);
}

for (const [depth, id] of Object.entries(CAMPAIGN_BOSS_ENVIRONMENTS)) {
  const range = DEPTH_BIOME_RANGES[Number(depth) - 1];
  assert.deepEqual(range.ids, [id], `finale at depth ${depth} remains fixed`);
}

console.log(`PASS: generated ${ordinary.length} scheduled non-Phobos campaign environments and all ${PHOBOS_VARIANTS.length} Phobos combinations; four finale assignments remain fixed.`);
