import test from 'node:test';
import assert from 'node:assert/strict';

const values = new Map();
globalThis.localStorage = {
  get length() { return values.size; },
  getItem(key) { return values.has(String(key)) ? values.get(String(key)) : null; },
  setItem(key, value) { values.set(String(key), String(value)); },
  removeItem(key) { values.delete(String(key)); },
  clear() { values.clear(); },
  key(index) { return [...values.keys()][index] ?? null; },
};

const [{ newCharData, migrate }, items, reliquary] = await Promise.all([
  import('../../src/game/save.js'),
  import('../../src/data/items.js'),
  import('../../src/game/reliquary.js'),
]);

const relics = await import('../../src/data/relics.js');

function legacySocketedGear(slot, tier, sockets, gems, extra = {}) {
  return {
    uid:`legacy-${slot}-${tier}-${Math.random().toString(36).slice(2)}`,
    type:'gear', slot, equipmentTier:tier, rarity:tier, ilvl:40, upg:4,
    sockets, maxSockets:16, gems:gems.map(([gem, gemTier, marker]) => ({ gem, tier:gemTier, ...(marker ? { marker } : {}) })),
    affixes:[{ s:'life', v:123, core:true }], enchant:[{ s:'armorPct', v:12 }], cset:'socket-test-set', ...extra,
  };
}

function fillGemBag(character) {
  character.gemBag = Array.from({ length:30 }, (_, index) => items.makeGem(index % 2 ? 'ruby' : 'emerald', index % 4));
}

test('versioned character migration caps protected gear and recovers every excess socketable exactly once', () => {
  values.clear();
  const character = newCharData('paladin', 'Socket Migration Test');
  character.id = 'socket-migration-character-a';
  delete character.equipmentSocketCapacityV1;
  fillGemBag(character);
  const relic = legacySocketedGear('weapon', 0, 4, [['ruby',2,'kept'],['sig',4],['emerald',1],['sapphire',3]], { relic:'cov', rid:'templar_wpn', legendary:'preserve-me' });
  character.equip.weapon = relic;
  character.equipmentRecovery = [];
  character.bag = character.bag.map((_, index) => ({ type:'quest', uid:`full-bag-${index}` }));
  const bagItem = legacySocketedGear('body', 0, 6, [['ruby',0],['sig',1],['emerald',2],['sapphire',3],['ruby',4],['sig',5]], { relic:'cov', rid:'templar_body' });
  const stashItem = legacySocketedGear('ring', 2, 3, [['ruby',0],['sapphire',1],['emerald',2]]);
  character.bag[0] = bagItem;
  const glyphItem = legacySocketedGear('weapon', 0, 4, relics.GLYPH_BY_ID.starfall.sig.map((rank) => ['sig', rank]), { cset:undefined, relic:undefined });
  character.bag[1] = glyphItem;
  character.stash[0] = stashItem;

  migrate(character);
  assert.equal(character.equipmentSocketCapacityV1, 1, 'the character marker is persisted');
  assert.equal(relic.maxSockets, 1, 'the approved Tier 1 weapon cap replaces the legacy exception');
  assert.equal(relic.sockets, 1, 'unlocked sockets are reduced only to the approved cap');
  assert.equal(relic.gems.length, 1, 'the one in-capacity gem remains installed');
  assert.equal(relic.gems[0].marker, 'kept', 'the retained socketed gem keeps its metadata');
  assert.equal(relic.uid, 'legacy-weapon-0-' + relic.uid.split('-').at(-1), 'equipment identity is retained');
  assert.equal(relic.upg, 4);
  assert.equal(relic.affixes[0].s,'life','the original core line is retained');
  assert.equal(relic.affixes[0].v,123,'the pre-existing line value is not replaced by socket migration');
  assert.equal(relic.affixes.filter(line=>line.core&&!line.implicit).length,2,'the new stat-budget migration fills the additional weapon core slot');
  assert.equal(relic.enchant.length,1);
  assert.equal(relic.enchant[0].s,'armorPct');
  assert.ok(relic.enchant[0].v>0,'the invested Enchanter line survives budget normalization');
  assert.equal(relic.legendary, 'preserve-me');
  assert.equal(bagItem.maxSockets, 1, 'bag equipment follows the same exact capacity');
  assert.equal(bagItem.gems.length, 1);
  assert.equal(stashItem.maxSockets, 1, 'personal storage equipment is migrated');
  assert.equal(stashItem.gems.length, 1);
  assert.equal(glyphItem.maxSockets, 1, 'legacy Tier 1 Glyphword bases no longer bypass the weapon capacity');
  assert.equal(glyphItem.sockets, 1);
  assert.equal(glyphItem.gems.length, 1);
  assert.equal(relics.glyphOf(glyphItem), null, 'an over-capacity legacy Glyphword is unmade and its extra Sigils are recovered');
  assert.equal(character.equipmentRecovery.length, 13, 'full bags and Gem Bag route displaced items to protected recovery');
  assert.deepEqual(character.equipmentRecovery.slice(0,3).map(({ gem, tier }) => [gem, tier]), [['sig',4],['emerald',1],['sapphire',3]]);
  assert.ok(character.equipmentRecovery.every((entry) => entry.type === 'gem' && entry.count === 1));
  assert.equal(character.equipmentMigrationSummary.socketCapacityChanges, 4);
  assert.equal(character.equipmentMigrationSummary.recoveredGems, 13);
  assert.equal(character.equipmentMigrationSummary.recoveredSigils, 6);
  assert.equal(character.equipmentMigrationSummary.acknowledged, false);
  assert.ok([...values.keys()].some((key) => key.includes('_equipment_socket_capacity_backup_v1_')));

  migrate(character);
  assert.equal(character.equipmentRecovery.length, 13, 'reloading does not duplicate recovered gems');
  assert.equal(relic.gems.length, 1);
  assert.equal(character.equipmentMigrationSummary.recoveredGems, 13);
});

test('zero-capacity equipment recovers all contents and capacity increases do not unlock sockets', () => {
  values.clear();
  const character = newCharData('wizard', 'Socket Migration Test B');
  character.id = 'socket-migration-character-b';
  delete character.equipmentSocketCapacityV1;
  fillGemBag(character);
  const cloak = legacySocketedGear('cloak', 19, 4, [['ruby',1],['sig',2],['emerald',3],['sapphire',4]]);
  const chest = legacySocketedGear('body', 19, 2, [['ruby',1],['sig',2]], { sockets:2, maxSockets:2 });
  character.equip.cloak = cloak;
  character.bag[0] = chest;
  character.equipmentRecovery = [];

  migrate(character);
  assert.equal(cloak.maxSockets, 0);
  assert.equal(cloak.sockets, 0);
  assert.deepEqual(cloak.gems, []);
  assert.equal(chest.maxSockets, 8, 'maximum capacity can increase to the table value');
  assert.equal(chest.sockets, 2, 'new capacity is not automatically unlocked');
  assert.equal(character.equipmentRecovery.length, 4, 'full Gem Bag safely uses protected recovery');
  assert.equal(character.equipmentMigrationSummary.recoveredGems, 4);
  assert.equal(character.equipmentSocketCapacityV1, 1);
});

test('second character saves migrate independently and the account Reliquary migrates once', () => {
  values.clear();
  reliquary.resetReliquaryCache();
  const accountItem = legacySocketedGear('necklace', 0, 3, [['ruby',1],['sig',2],['emerald',3]]);
  const tabs = Array.from({ length:6 }, (_, tab) => Array.from({ length:96 }, (_, index) => ({ type:'stored-placeholder', tab, index })));
  tabs[0][0] = accountItem;
  values.set('velscour_reliquary_v1', JSON.stringify({ tabs, codex:{}, lines:0, gold:0, equipmentArtworkIdentityV1:1, equipmentProfileMigrationV2:1, equipmentProfileMigrationV3:3 }));
  reliquary.resetReliquaryCache();
  const first = newCharData('ranger', 'Socket Migration Test C');
  first.id = 'socket-migration-character-c';
  delete first.equipmentSocketCapacityV1;
  fillGemBag(first);
  first.equipmentRecovery = [];
  migrate(first);
  const accountAfter = reliquary.reliquary().tabs[0][0];
  assert.equal(accountAfter.maxSockets, 1, 'account-stored necklaces follow the exact table');
  assert.equal(accountAfter.sockets, 1);
  assert.equal(accountAfter.gems.length, 1);
  assert.equal(first.equipmentRecovery.length, 2, 'full account storage and Gem Bag fall back to character recovery');
  assert.equal(reliquary.reliquary().equipmentSocketCapacityV1, 1);

  const second = newCharData('ranger', 'Socket Migration Test D');
  second.id = 'socket-migration-character-d';
  delete second.equipmentSocketCapacityV1;
  fillGemBag(second);
  second.equip.ring1 = legacySocketedGear('ring', 2, 2, [['ruby',1],['sig',2]]);
  second.equipmentRecovery = [];
  migrate(second);
  assert.equal(second.equip.ring1.maxSockets, 1);
  assert.equal(second.equip.ring1.sockets, 1);
  assert.equal(second.equipmentSocketCapacityV1, 1);
  assert.equal(reliquary.reliquary().tabs[0][0].gems.length, 1, 'the account item is not migrated a second time');
});
