import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainOf, prepareCastleTerrain, prepareHeightmapTerrain } from '../../src/gfx/terrain.js';

test('chunked Castle terrain warmup exactly matches synchronous caches', async () => {
  const w = 128, h = 96, count = w * h, tiles = new Uint8Array(count).fill(1), heights = new Uint8Array(count);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = Math.abs(x - w / 2), dy = Math.abs(y - h / 2);
    heights[y * w + x] = Math.max(0, 36 - Math.floor(Math.max(dx, dy) / 3));
    if ((x + y) % 17 === 0) tiles[y * w + x] = 0;
  }
  const map = (id) => ({ w, h, t:tiles, hgt:heights, tallOcclusion:true, castleVariant:id });
  const expected = terrainOf(map('sync'));
  const actual = await prepareCastleTerrain(map('async'), 128);
  for (const key of ['sw', 'se', 'box', 'order', 'occ', 'covers']) assert.deepEqual(actual[key], expected[key], `${key} matches synchronous terrain`);
  assert.equal(actual.cells.size, expected.cells.size);
  assert.ok(actual.chunks instanceof Map && actual.chunks.size > 0, 'Castle first-render column buckets are prepared before gameplay');
  for (const [key, values] of expected.cells) assert.deepEqual(actual.cells.get(key), values, `occluder bucket ${key} matches`);

  const defaultMap = map('async-default');
  const defaultTerrain = await prepareCastleTerrain(defaultMap);
  for (const key of ['sw', 'se', 'box', 'order', 'occ', 'covers']) assert.deepEqual(defaultTerrain[key], expected[key], `default chunking preserves ${key}`);
  assert.equal(defaultMap._castleTerrainPreparationDiagnostic.chunkSize, 2048);
  assert.ok(defaultMap._castleTerrainPreparationDiagnostic.processSlices <= Math.ceil(count / 2048));

  const wildsMap = map(null);
  const wildsTerrain = await prepareHeightmapTerrain(wildsMap, 128);
  const wildsExpected = terrainOf(map('wilds-sync'));
  for (const key of ['sw', 'se', 'box', 'order', 'occ', 'covers']) assert.deepEqual(wildsTerrain[key], wildsExpected[key], `non-Castle heightmap preserves ${key}`);
  assert.ok(wildsTerrain.chunks instanceof Map && wildsTerrain.chunks.size > 0, 'non-Castle heightmap prepares first-render columns');
  assert.equal(wildsMap._heightmapTerrainPreparationDiagnostic.chunkSize, 128);
});
