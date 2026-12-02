import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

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
