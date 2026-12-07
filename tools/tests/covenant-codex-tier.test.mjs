import test from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

globalThis.localStorage = new MemoryStorage();

const [items, itemui, relics, codex] = await Promise.all([
  import('../../src/data/items.js'),
  import('../../src/ui/itemui.js'),
  import('../../src/data/relics.js'),
  import('../../src/game/reliquary.js'),
]);

test('Covenant item borders and text reuse all 20 ordinary equipment tier colors', () => {
  assert.equal(items.EQUIPMENT_TIERS.length, 20);
  for (let tier = 0; tier < 20; tier++) {
    const item = { type:'gear', slot:'head', relic:'cov', equipmentTier:tier };
    assert.equal(items.itemColor(item), items.EQUIPMENT_TIERS[tier].color);
    assert.equal(itemui.rarityClass(item), `r${tier}`);
  }
  assert.equal(relics.CODEX_TOTAL.c, Object.keys(relics.PIECE_BY_ID).length);
  assert.equal(codex.codexEntries().filter((entry) => entry.kind === 'c').length, Object.keys(relics.PIECE_BY_ID).length);
});

test('Covenant Codex migration consolidates duplicate tiers and preserves the highest saved item tier', () => {
  const id = 'templar_head';
  localStorage.setItem('velscour_reliquary_v1', JSON.stringify({
    tabs:Array.from({ length:6 }, () => Array(96).fill(null)),
    codex:{ [`c:${id}`]:1234, [`c:${id}:t3`]:2000, [`c:${id}:tier-10`]:3000 },
    lines:0, gold:0, heirloomCodexMigrationV1:true, heirloomRemovalMigrationV1:true,
  }));
  localStorage.setItem('velscour_saves_v1', JSON.stringify([{ bag:[{type:'gear',relic:'cov',rid:id,equipmentTier:14}] }]));

  codex.resetReliquaryCache();
  const migrated = codex.reliquary();
  assert.deepEqual(Object.keys(migrated.codex).filter((key) => key.startsWith(`c:${id}`)), [`c:${id}`]);
  assert.equal(codex.covenantCodexTier(migrated.codex[`c:${id}`]), 14);
  assert.equal(migrated.codex[`c:${id}`].discoveredAt, 1234);
  assert.equal(codex.codexProgress().by.c, 1);
  assert.equal(migrated.covenantCodexTierV1, 1);
  assert.ok(localStorage.getItem('velscour_reliquary_covenant_codex_backup_v1'));
  assert.equal(JSON.parse(localStorage.getItem('velscour_reliquary_v1')).covenantCodexTierV1, undefined, 'deferred metadata does not get ahead of existing exact account backups');
  assert.equal(codex.persistCovenantCodexMigration(), true);

  codex.resetReliquaryCache();
  const persisted = codex.reliquary();
  assert.equal(codex.covenantCodexTier(persisted.codex[`c:${id}`]), 14);
  assert.deepEqual(Object.keys(persisted.codex).filter((key) => key.startsWith(`c:${id}`)), [`c:${id}`]);
});

test('Covenant discovery only advances to a higher tier and survives a reload', () => {
  localStorage.setItem('velscour_reliquary_v1', JSON.stringify({
    tabs:Array.from({ length:6 }, () => Array(96).fill(null)), codex:{}, lines:0, gold:0,
    covenantCodexTierV1:1,
  }));
  localStorage.removeItem('velscour_saves_v1');
  codex.resetReliquaryCache();
  const item = (equipmentTier) => ({ type:'gear', slot:'head', relic:'cov', rid:'templar_head', equipmentTier });
  assert.equal(codex.noteFind(item(7)), true);
  assert.equal(codex.noteFind(item(3)), false);
  assert.equal(codex.covenantCodexTier(codex.reliquary().codex['c:templar_head']), 7);
  assert.equal(codex.noteFind(item(18)), true);
  codex.resetReliquaryCache();
  assert.equal(codex.covenantCodexTier(codex.reliquary().codex['c:templar_head']), 18);
});
