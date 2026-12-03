import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  equipmentArtworkRecord,
  parseEquipmentArtworkId,
  registeredEquipmentArtworkIds,
  validateEquipmentArtworkManifest,
} from '../../src/data/equipment-artwork.mjs';

const progress = JSON.parse(fs.readFileSync(new URL('../../assets/equipment/completion-progress.json', import.meta.url), 'utf8'));
const registry = JSON.parse(fs.readFileSync(new URL('../../assets/equipment/artwork-manifest.json', import.meta.url), 'utf8'));

test('artwork coverage counters reconcile with the persistent collection manifest', () => {
  const counts = Object.fromEntries(['pending', 'rejected', 'complete'].map(status => [
    status, progress.collections.filter(collection => collection.status === status).length,
  ]));
  assert.deepEqual(counts, progress.counts.sheets && {
    pending: progress.counts.sheets.pending,
    rejected: progress.counts.sheets.rejected,
    complete: progress.counts.sheets.complete,
  });
  const icons = Object.fromEntries(['pending', 'rejected', 'integrated'].map(status => [
    status, progress.collections.flatMap(collection => collection.icons).filter(icon => icon.status === status).length,
  ]));
  assert.deepEqual(icons, {
    pending: progress.counts.icons.pending,
    rejected: progress.counts.icons.rejected,
    integrated: progress.counts.icons.integrated,
  });
  const registryIds = new Set(registry.assets.map(asset => asset.id));
  for (const collection of progress.collections.filter(item => item.status === 'complete')) {
    assert.equal(collection.icons.length, 9, `${collection.id} contains nine tracked icons`);
    for (const icon of collection.icons) {
      assert.equal(icon.status, 'integrated', `${collection.id} cell ${icon.cell} is integrated`);
      assert.ok(registryIds.has(icon.assetId), `${icon.assetId} exists in the centralized registry`);
      assert.ok(fs.existsSync(new URL(`../../${icon.path}`, import.meta.url)), `${icon.path} exists`);
    }
  }
});

test('accepted replacement cloak and magical trinket sheets are recorded as complete', () => {
  for (const id of ['cloaks:universal:1', 'trinkets:magical-artifacts:3']) {
    const collection = progress.collections.find(item => item.id === id);
    assert.equal(collection?.status, 'complete');
    assert.equal(collection?.sourceSheet?.status, 'validated');
    assert.equal(collection?.validation?.status, 'passed');
  }
});

test('runtime artwork registry exactly matches the authoritative manifest with valid class and category paths', () => {
  const ids = registeredEquipmentArtworkIds();
  const expected = registry.assets.map(asset => asset.id);
  assert.equal(new Set(ids).size, ids.length, 'runtime IDs are unique');
  assert.deepEqual([...ids].sort(), [...expected].sort(), 'runtime registration has neither missing nor extra generated IDs');
  assert.equal(validateEquipmentArtworkManifest(registry.assets.map(asset => ({ ...asset, url: asset.path }))), true);

  for (const asset of registry.assets) {
    const facets = parseEquipmentArtworkId(asset.id);
    const registered = equipmentArtworkRecord(asset.id);
    assert.ok(facets, `${asset.id} has a valid stable identity`);
    assert.ok(registered, `${asset.id} is available at startup`);
    assert.equal(registered.url, asset.path, `${asset.id} keeps its authoritative path`);
    assert.equal(registered.category, facets.category, `${asset.id} category agrees with its ID`);
    assert.equal(registered.theme, facets.theme, `${asset.id} class/theme agrees with its ID`);
    assert.ok(fs.existsSync(new URL(`../../${asset.path}`, import.meta.url)), `${asset.path} exists`);
  }
});

test('artwork registration validation rejects duplicate IDs, bad paths, and category or class mismatches', () => {
  const valid = registry.assets.map(asset => ({ ...asset, url: asset.path }));
  assert.throws(() => validateEquipmentArtworkManifest([valid[0], valid[0]]), /duplicate ID/);
  assert.throws(() => validateEquipmentArtworkManifest([{ ...valid[0], url: '../outside.png' }]), /local generated asset path/);
  assert.throws(() => validateEquipmentArtworkManifest([{ ...valid[0], url: valid[0].url.replace('/astronomer/', '/wizard/') }]), /does not match/);
});

test('all artwork categories validate in development and Pages-stamped URL forms', () => {
  const buildId = `pages-${'a'.repeat(40)}`;
  const development = registry.assets.map(asset => ({ ...asset, url: asset.path }));
  const production = registry.assets.map(asset => ({ ...asset, url: `${asset.path}?v=${buildId}#icon` }));
  assert.equal(validateEquipmentArtworkManifest(development), true);
  assert.equal(validateEquipmentArtworkManifest(production), true);
  for (let index = 0; index < registry.assets.length; index++) {
    assert.equal(production[index].url, `${registry.assets[index].path}?v=${buildId}#icon`, 'validation must not rewrite the request URL');
  }
});
