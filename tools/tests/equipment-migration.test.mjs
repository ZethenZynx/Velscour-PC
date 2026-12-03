import test from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
globalThis.localStorage = {
  getItem: (key) => data.has(key) ? data.get(key) : null,
  setItem: (key, value) => data.set(String(key), String(value)),
  removeItem: (key) => data.delete(key),
  key: (index) => [...data.keys()][index] ?? null,
  get length() { return data.size; },
};
globalThis.window = globalThis;
globalThis.CustomEvent = class CustomEvent { constructor(type, detail) { this.type = type; this.detail = detail; } };
globalThis.dispatchEvent = () => true;

const { newCharData, migrate } = await import('../../src/game/save.js');
const { rollItem, makeGem } = await import('../../src/data/items.js');
const { resetReliquaryCache, reliquary } = await import('../../src/game/reliquary.js');

test('legacy legendary powers become one-time trinkets with verified backup and protected overflow', () => {
  const hero = newCharData('ranger', 'Migration Test');
  hero.equipmentOverhaulV1 = 0;
  hero.equipmentOverhaulV2 = 0;
  hero.equipmentIdentityMigrationV1 = 0;
  const oldGear = rollItem(80, { slot: 'body', equipmentTier: 8 });
  oldGear.legendary = 'thunder';
  hero.bag[0] = oldGear;
  for (let i = 1; i < hero.bag.length; i++) hero.bag[i] = { type: 'gem', gem: 'ruby', tier: 0 };

  migrate(hero);
  const backupKey = `velscour_saves_v1_equipment_identity_backup_v1_${encodeURIComponent(hero.id)}`;
  const backup = JSON.parse(localStorage.getItem(backupKey));
  assert.equal(backup.character.bag[0].legendary, 'thunder', 'the source power exists in the verified pre-migration backup');
  assert.equal(oldGear.legendary, undefined, 'the power is removed from the source gear');
  assert.equal(hero.equipmentRecovery.length, 1, 'overflow is stored in character-bound recovery');
  assert.equal(hero.equipmentRecovery[0].legendary, 'thunder');
  assert.equal(hero.equipmentRecovery[0].equipmentTier >= 4, true, 'converted trinket meets the tier unlock');
  assert.match(hero.equipmentRecovery[0].artId, /^equipment:trinket:/, 'converted trinket has a stable artwork ID');
  assert.equal(hero.equipmentMigrationSummary.convertedTrinkets, 1);
  assert.equal(hero.equipmentMigrationSummary.recoveryItems, 1);

  migrate(hero);
  assert.equal(hero.equipmentRecovery.filter((item) => item.legendary === 'thunder').length, 1, 'repeat loading cannot duplicate the power');
});

test('account-wide Reliquary equipment receives stable artwork IDs after an exact verified backup', () => {
  const accountGear = rollItem(70, { slot:'body', equipmentTier:4, generic:true });
  delete accountGear.artId;
  const tabs=Array.from({length:6},()=>Array(96).fill(null));
  tabs[0][0]=accountGear;
  const raw=JSON.stringify({tabs,codex:{},lines:0,gold:0,heirloomCodexMigrationV1:true});
  const hero=newCharData('ranger','Account Artwork Migration');
  data.set('velscour_reliquary_v1',raw);
  data.delete('velscour_reliquary_equipment_identity_backup_v1');
  resetReliquaryCache();
  migrate(hero);
  const saved=reliquary();
  assert.match(saved.tabs[0][0].artId,/^equipment:body:/);
  const backup=JSON.parse(data.get('velscour_reliquary_equipment_identity_backup_v1'));
  assert.equal(backup.raw,raw,'the exact account-wide store existed before appearance mutation');
  const persisted=JSON.parse(data.get('velscour_reliquary_v1'));
  assert.equal(persisted.equipmentArtworkIdentityV1,1);
  assert.match(persisted.tabs[0][0].artId,/^equipment:body:/);
  migrate(hero);
  assert.equal(reliquary().tabs[0][0].artId,saved.tabs[0][0].artId,'reloading does not reroll the artwork ID');
});

test('class-matched category artwork migration is visual-only and idempotent', () => {
  const hero = newCharData('ranger', 'Category Artwork Migration');
  const shoulders = rollItem(30, { slot:'shoulders', equipmentTier:4, generic:true });
  shoulders.artId = `equipment:shoulders:ranger:material-${shoulders.tier}:v7`;
  hero.equip.shoulders = shoulders;
  const mechanics = JSON.stringify({ equipmentTier:shoulders.equipmentTier, tier:shoulders.tier, armor:shoulders.armor, affixes:shoulders.affixes, sockets:shoulders.sockets, gems:shoulders.gems });
  migrate(hero);
  const firstId = shoulders.artId;
  assert.equal(firstId, `equipment:shoulders:ranger:material-${shoulders.tier}:v1`);
  assert.equal(JSON.stringify({ equipmentTier:shoulders.equipmentTier, tier:shoulders.tier, armor:shoulders.armor, affixes:shoulders.affixes, sockets:shoulders.sockets, gems:shoulders.gems }), mechanics);
  migrate(hero);
  assert.equal(shoulders.artId, firstId, 'reloading does not reroll the migrated appearance');

  const paladinHero = newCharData('paladin', 'Paladin Appearance Migration');
  const paladinShoulders = rollItem(30, { slot:'shoulders', equipmentTier:4, generic:true });
  paladinShoulders.artId = `equipment:shoulders:paladin:material-${paladinShoulders.tier}:v8`;
  paladinHero.equip.shoulders = paladinShoulders;
  const paladinBracers = rollItem(30, { slot:'bracers', equipmentTier:4, generic:true });
  paladinBracers.artId = `equipment:bracers:paladin:material-${paladinBracers.tier}:v8`;
  paladinHero.equip.bracers = paladinBracers;
  const paladinBelt = rollItem(30, { slot:'belt', equipmentTier:4, generic:true });
  paladinBelt.artId = `equipment:belt:paladin:material-${paladinBelt.tier}:v8`;
  paladinHero.equip.belt = paladinBelt;
  migrate(paladinHero);
  assert.equal(paladinShoulders.artId, `equipment:shoulders:paladin:material-${paladinShoulders.tier}:v1`);
  assert.equal(paladinBracers.artId, `equipment:bracers:paladin:material-${paladinBracers.tier}:v1`);
  assert.equal(paladinBelt.artId, `equipment:belt:paladin:material-${paladinBelt.tier}:v1`);
});

test('previously flagged saves repair stale placeholder art across worn, bag, stash, and recovery equipment', () => {
  const hero = newCharData('paladin', 'Stale Artwork Repair');
  hero.equipmentIdentityMigrationV1 = 1;
  hero.equipmentUniversalCategoryArtworkV1 = 1; // reproduce saves that already ran the old one-time migration
  hero.equipmentOverhaulV1 = hero.equipmentOverhaulV2 = 1;
  const cases = [
    ['shoulders', 'equip', 'shoulders', 3, 18],
    ['bracers', 'bag', 0, 7, 18],
    ['belt', 'stash', 0, 3, 18],
    ['cloak', 'equipmentRecovery', 0, 7, 18],
  ];
  const items = [];
  for (const [slot, location, key, grade, variant] of cases) {
    const item = rollItem(grade * 10 + 1, { slot, equipmentTier:3, classId:'paladin', generic:true });
    item.artId = `equipment:${slot}:paladin:material-${grade}:v${variant}`;
    item.enchant = [];
    if (location === 'equip') hero.equip[key] = item;
    else hero[location][key] = item;
    items.push({ slot, item, before: JSON.stringify({ equipmentTier:item.equipmentTier, ilvl:item.ilvl, tier:item.tier, armor:item.armor, damage:item.damage, affixes:item.affixes, sockets:item.sockets, gems:item.gems, legendary:item.legendary, aug:item.aug, enchant:item.enchant }) });
  }
  migrate(hero);
  const expected = {
    shoulders:'equipment:shoulders:paladin:material-3:v1',
    bracers:'equipment:bracers:paladin:material-7:v1',
    belt:'equipment:belt:paladin:material-3:v1',
    cloak:'equipment:cloak:universal:material-7:v1',
  };
  for (const entry of items) {
    assert.equal(entry.item.artId, expected[entry.slot], `${entry.slot} placeholder resolves to the best artwork`);
    assert.equal(JSON.stringify({ equipmentTier:entry.item.equipmentTier, ilvl:entry.item.ilvl, tier:entry.item.tier, armor:entry.item.armor, damage:entry.item.damage, affixes:entry.item.affixes, sockets:entry.item.sockets, gems:entry.item.gems, legendary:entry.item.legendary, aug:entry.item.aug, enchant:entry.item.enchant }), entry.before, `${entry.slot} mechanics remain untouched`);
  }
  migrate(hero);
  for (const entry of items) assert.equal(entry.item.artId, expected[entry.slot], 'repeat loads preserve the selected artwork');
});

test('an already-migrated Reliquary upgrades stale category art without rerolling item mechanics', () => {
  const accountGear = rollItem(31, { slot:'shoulders', equipmentTier:3, classId:'paladin', generic:true });
  accountGear.artId = 'equipment:shoulders:paladin:material-3:v18';
  const before = JSON.stringify({ equipmentTier:accountGear.equipmentTier, ilvl:accountGear.ilvl, tier:accountGear.tier, armor:accountGear.armor, affixes:accountGear.affixes, sockets:accountGear.sockets, gems:accountGear.gems });
  const tabs = Array.from({ length:6 }, () => Array(96).fill(null)); tabs[0][0] = accountGear;
  data.set('velscour_reliquary_v1', JSON.stringify({ tabs, codex:{}, lines:0, gold:0, equipmentArtworkIdentityV1:1, equipmentProfileMigrationV2:1 }));
  resetReliquaryCache();
  migrate(newCharData('paladin', 'Reliquary Artwork Refresh'));
  const saved = JSON.parse(data.get('velscour_reliquary_v1'));
  assert.equal(saved.tabs[0][0].artId, 'equipment:shoulders:paladin:material-3:v1');
  assert.equal(JSON.stringify({ equipmentTier:saved.tabs[0][0].equipmentTier, ilvl:saved.tabs[0][0].ilvl, tier:saved.tabs[0][0].tier, armor:saved.tabs[0][0].armor, affixes:saved.tabs[0][0].affixes, sockets:saved.tabs[0][0].sockets, gems:saved.tabs[0][0].gems }), before);
});

test('profile migration is backup-gated, preserves core properties, caps sockets, recovers gems and is idempotent', () => {
  const hero = newCharData('ranger', 'Profile Migration');
  hero.equipmentOverhaulV2 = 0;
  const body = rollItem(220, { slot:'body', equipmentTier:7, generic:true });
  body.sockets = 9; body.maxSockets = 12;
  body.gems = Array.from({ length:8 }, (_, i) => makeGem(i % 2 ? 'ruby' : 'emerald', i % 3));
  const ring = rollItem(220, { slot:'ring', equipmentTier:7, generic:true });
  ring.aug.push({ ...ring.aug[0] });
  ring.affixes.push({ s:'life', v:123, regular:true });
  const cloak = rollItem(220, { slot:'cloak', equipmentTier:7, generic:true });
  cloak.sockets = 1; cloak.gems = [makeGem('ruby', 2)];
  const special = rollItem(20, { slot:'body', equipmentTier:0, generic:true });
  special.relic = 'cov';
  const specialBefore = JSON.stringify({ affixes:special.affixes, sockets:special.sockets, gems:special.gems, relic:special.relic });
  hero.equip.body = body;
  hero.bag[0] = ring;
  hero.stash[0] = cloak;
  hero.bag[1] = special;

  migrate(hero);
  const backup = JSON.parse(localStorage.getItem(`velscour_saves_v1_equipment_identity_backup_v1_${encodeURIComponent(hero.id)}`));
  assert.equal(backup.character.equip.body.gems.length, 8, 'verified backup retains every pre-migration gem');
  assert.equal(body.equipmentTier, 7);
  assert.equal(body.affixes.filter((line) => line.core && !line.implicit).length, 3);
  assert.equal(body.sockets, 5);
  assert.equal(body.maxSockets, 5);
  assert.equal(body.gems.length, 5);
  assert.equal(hero.gemBag.filter(Boolean).reduce((sum, gem) => sum + gem.count, 0), 4, 'over-cap body gems and the socketless cloak gem are recovered without loss');
  assert.equal(cloak.sockets, 0);
  assert.equal(cloak.maxSockets, 0);
  assert.equal(ring.affixes.filter((line) => line.regular).length, 1);
  assert.equal(ring.aug.length, 1);
  assert.deepEqual({ affixes:special.affixes, sockets:special.sockets, gems:special.gems, relic:special.relic }, JSON.parse(specialBefore), 'special relic properties are untouched');
  assert.equal(hero.equipmentMigrationSummary.recoveredGems, 4);
  assert.ok(hero.equipmentMigrationSummary.removedProperties >= 4);
  const after = JSON.stringify({ equip:hero.equip, bag:hero.bag, stash:hero.stash, gemBag:hero.gemBag, recovery:hero.equipmentRecovery });
  migrate(hero);
  assert.equal(JSON.stringify({ equip:hero.equip, bag:hero.bag, stash:hero.stash, gemBag:hero.gemBag, recovery:hero.equipmentRecovery }), after, 'repeat load does not reroll or duplicate migration results');
});
