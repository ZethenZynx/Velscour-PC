import test from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
let failingWriteKey = null;
globalThis.localStorage = {
  getItem: (key) => data.has(key) ? data.get(key) : null,
  setItem: (key, value) => { if (String(key) === failingWriteKey) throw new Error('simulated storage write failure'); data.set(String(key), String(value)); },
  removeItem: (key) => data.delete(key),
  key: (index) => [...data.keys()][index] ?? null,
  get length() { return data.size; },
};
globalThis.window = globalThis;
globalThis.CustomEvent = class CustomEvent { constructor(type, detail) { this.type = type; this.detail = detail; } };
globalThis.dispatchEvent = () => true;

const { newCharData, migrate } = await import('../../src/game/save.js');
const { ARMORS, AFFIX_BY_STAT, affixValue, affixScale, rollItem, makeGem, baseArmorAt, armorTierMultiplier, powerLevel, LINE_MULT } = await import('../../src/data/items.js');
const { EQUIPMENT_PROGRESSION_VERSION, EQUIPMENT_PROGRESSION_V3_POWER_BONUS, equipmentSocketCapacity, equipmentProfile, ENCHANTER_STAT_VALUE_MULTIPLIER } = await import('../../src/data/equipment-progression.js');
const { resetReliquaryCache, reliquary } = await import('../../src/game/reliquary.js');
const { augmentSkillEligible } = await import('../../src/data/rings.js');
const { SKILLS } = await import('../../src/data/skills.js');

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
  const progressionBackup = JSON.parse(localStorage.getItem(`velscour_saves_v1_equipment_progression_backup_v3_${encodeURIComponent(hero.id)}`));
  assert.equal(progressionBackup.character.bag[0].legendary, 'thunder', 'the V3 progression backup predates trinket conversion');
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

test('base armor scaling migrates character and Reliquary gear once with verified backups and preserves all other item data', () => {
  const hero = newCharData('paladin','Armor Scaling Migration');
  hero.equipmentArmorScalingV1 = 0;
  hero.equipmentStatNormalizationV1 = 1; // this test isolates armor scaling; generated gear already uses the new stat budget
  const gear = rollItem(100,{slot:'body',equipmentTier:19,generic:true});
  const tier=gear.equipmentTier, pl=powerLevel(gear.ilvl,tier), oldBase=(8+pl*2.4+0.025*pl*pl)*ARMORS.body.armor;
  gear.armor=Math.round(oldBase*1.04); gear.uid='armor-identity'; gear.sockets=2; gear.gems=[{gem:'ruby',tier:2}]; gear.upg=3;
  const before={uid:gear.uid,equipmentTier:gear.equipmentTier,ilvl:gear.ilvl,tier:gear.tier,affixes:JSON.stringify(gear.affixes),sockets:gear.sockets,gems:JSON.stringify(gear.gems),upg:gear.upg};
  hero.equip.body=gear;
  migrate(hero);
  assert.ok(Math.abs(gear.armor-baseArmorAt(gear.ilvl,tier,'body',1.04)) <= 1, 'rounding the legacy armor value preserves its random roll within one armor point');
  for(const [key,value] of Object.entries(before)) assert.equal(key==='affixes'?JSON.stringify(gear.affixes):key==='gems'?JSON.stringify(gear.gems):gear[key],value,`${key} remains unchanged`);
  assert.equal(hero.equipmentMigrationSummary.armorBaseChanges,1);
  const key=`velscour_saves_v1_equipment_armor_scaling_backup_v1_${encodeURIComponent(hero.id)}`;
  assert.equal(JSON.parse(data.get(key)).character.equip.body.armor,Math.round(oldBase*1.04),'verified character backup retains the original armor value');
  const once=JSON.stringify(gear);
  migrate(hero);
  assert.equal(JSON.stringify(gear),once,'repeat character load does not rescale armor again');

  const accountGear=rollItem(70,{slot:'offhand',base:'shield',equipmentTier:15,generic:true});
  const accountPl=accountGear.ilvl+EQUIPMENT_PROGRESSION_V3_POWER_BONUS[accountGear.equipmentTier], accountOldBase=(8+accountPl*2.4+0.025*accountPl*accountPl)*1.22;
  accountGear.armor=Math.round(accountOldBase*0.96); accountGear.uid='reliquary-armor';
  const accountOriginalArmor=accountGear.armor, accountRoll=accountOriginalArmor/accountOldBase;
  const newPower=powerLevel(accountGear.ilvl,accountGear.equipmentTier);
  const progressionArmor=Math.round(accountOriginalArmor*((8+newPower*2.4+0.025*newPower*newPower)*1.22/accountOldBase));
  const tabs=Array.from({length:6},()=>Array(96).fill(null)); tabs[0][0]=accountGear;
  const raw=JSON.stringify({tabs,codex:{},lines:0,gold:0,equipmentArtworkIdentityV1:1,equipmentProfileMigrationV2:1,equipmentProfileMigrationV3:3,equipmentSocketCapacityV1:1,covenantStandardStatsV1:1,equipmentStatNormalizationV1:1});
  data.set('velscour_reliquary_v1',raw); resetReliquaryCache();
  migrate(newCharData('ranger','Reliquary Armor Migration'));
  const saved=JSON.parse(data.get('velscour_reliquary_v1'));
  assert.ok(Math.abs(saved.tabs[0][0].armor-baseArmorAt(accountGear.ilvl,accountGear.equipmentTier,'offhand',accountRoll,'shield')) <= 1);
  assert.equal(saved.tabs[0][0].uid,'reliquary-armor');
  assert.equal(saved.tabs[0][0].equipmentTier,15);
  assert.equal(saved.tabs[0][0].equipmentArmorScalingV1,undefined);
  assert.equal(saved.equipmentArmorScalingV1,1);
  const armorBackup = JSON.parse(data.get('velscour_reliquary_equipment_armor_scaling_backup_v1'));
  const backedUpItem = JSON.parse(armorBackup.raw).tabs[0][0];
  assert.equal(backedUpItem.uid,'reliquary-armor','the verified pre-armor snapshot retains the original item');
  assert.equal(backedUpItem.armor,progressionArmor,'the verified pre-armor snapshot retains the progression-rescaled value before armor normalization');
});

test('stat-budget migration adds the newly allocated lines once and preserves item and investment identity', () => {
  const hero=newCharData('paladin','Stat Budget Migration');
  const item=rollItem(80,{slot:'shoulders',equipmentTier:9,generic:true});
  item.uid='legacy-shoulder'; item.artId=`equipment:shoulders:paladin:material-${item.tier}:v1`; item.relic='cov'; item.cset='ashen-oath';
  item.sockets=2; item.gems=[{gem:'ruby',tier:2,uid:'invested-gem'}]; item.enchant=[{s:'life',v:affixValue(AFFIX_BY_STAT.life,item.ilvl,item.equipmentTier,.72),enchanted:true}];
  const generatedCore=item.affixes.find(line=>line.core&&!line.implicit);
  item.affixes=item.affixes.filter(line=>!line.core||line.implicit);
  generatedCore.v=affixValue(AFFIX_BY_STAT[generatedCore.s],item.ilvl,item.equipmentTier,.72);
  item.affixes.push({...generatedCore});
  const original={uid:item.uid,artId:item.artId,relic:item.relic,cset:item.cset,ilvl:item.ilvl,tier:item.tier,equipmentTier:item.equipmentTier,gems:JSON.stringify(item.gems),sockets:item.sockets,enchantType:item.enchant[0].s};
  hero.equip.shoulders=item;
  migrate(hero);
  assert.equal(item.affixes.filter(line=>line.core&&!line.implicit).length,2);
  assert.equal(item.enchant.length,1);
  assert.equal(item.enchant[0].s,original.enchantType);
  assert.ok(item.enchant[0].v<affixValue(AFFIX_BY_STAT[item.enchant[0].s],item.ilvl,item.equipmentTier,.72));
  for(const [key,value] of Object.entries(original)) {
    const actual=key==='gems'?JSON.stringify(item.gems):key==='enchantType'?item.enchant[0].s:item[key];
    assert.equal(actual,value,`${key} is preserved`);
  }
  assert.equal(hero.equipmentStatNormalizationV1,1);
  assert.ok(hero.equipmentMigrationSummary.rescaledProperties>=2,'existing core and enchant rolls are budget-normalized');
  const once=JSON.stringify(item);
  migrate(hero);
  assert.equal(JSON.stringify(item),once,'reload cannot grant more lines or reroll existing values');
  assert.equal(item.affixes.filter(line=>line.core&&!line.implicit).length,2);
});

test('Reliquary stat-budget migration is backup-gated, deterministic and idempotent',()=>{
  const gear=rollItem(90,{slot:'belt',equipmentTier:11,generic:true});
  const kept=gear.affixes.find(line=>line.core&&!line.implicit);
  gear.affixes=gear.affixes.filter(line=>!line.core||line.implicit);
  kept.v=affixValue(AFFIX_BY_STAT[kept.s],gear.ilvl,gear.equipmentTier,.64);
  gear.affixes.push({...kept}); gear.uid='vault-belt'; gear.sockets=3; gear.gems=[{gem:'emerald',tier:4,marker:'kept'}];
  const tabs=Array.from({length:6},()=>Array(96).fill(null)); tabs[0][0]=gear;
  data.set('velscour_reliquary_v1',JSON.stringify({tabs,codex:{},lines:0,gold:0,equipmentArtworkIdentityV1:1,equipmentProfileMigrationV2:1,equipmentProfileMigrationV3:3,equipmentSocketCapacityV1:1,covenantStandardStatsV1:1,equipmentArmorScalingV1:1}));
  resetReliquaryCache();
  migrate(newCharData('ranger','Vault Stat Budget'));
  const saved=JSON.parse(data.get('velscour_reliquary_v1')).tabs[0][0];
  assert.equal(saved.affixes.filter(line=>line.core&&!line.implicit).length,2);
  assert.equal(saved.uid,'vault-belt');
  assert.equal(saved.gems[0].marker,'kept');
  assert.equal(JSON.parse(data.get('velscour_reliquary_v1')).equipmentStatNormalizationV1,1);
  const once=JSON.stringify(saved);
  migrate(newCharData('ranger','Vault Stat Budget Reload'));
  assert.equal(JSON.stringify(reliquary().tabs[0][0]),once);
  const backup=JSON.parse(data.get('velscour_reliquary_equipment_stat_normalization_backup_v1'));
  assert.ok(backup.raw.includes('vault-belt'),'the exact pre-migration account save is backed up');
});

test('account-wide Reliquary equipment receives stable artwork IDs after an exact verified backup', () => {
  const accountGear = rollItem(70, { slot:'body', equipmentTier:4, generic:true });
  delete accountGear.artId;
  const tabs=Array.from({length:6},()=>Array(96).fill(null));
  tabs[0][0]=accountGear;
  const raw=JSON.stringify({tabs,codex:{},lines:0,gold:0,heirloomCodexMigrationV1:true,heirloomRemovalMigrationV1:true});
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
  hero.equipmentStatNormalizationV1=1;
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
  paladinHero.equipmentStatNormalizationV1=1;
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
  hero.equipmentStatNormalizationV1 = 1;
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

test('an already-migrated Reliquary applies the new progression once while preserving item identity and non-affix data', () => {
  const accountGear = rollItem(31, { slot:'shoulders', equipmentTier:3, classId:'paladin', generic:true });
  const legacyPowerLevel = accountGear.ilvl + EQUIPMENT_PROGRESSION_V3_POWER_BONUS[accountGear.equipmentTier];
  accountGear.armor = Math.round((8 + legacyPowerLevel * 2.4 + 0.025 * legacyPowerLevel * legacyPowerLevel) * ARMORS.shoulders.armor * armorTierMultiplier(accountGear.equipmentTier) * 0.97);
  accountGear.artId = 'equipment:shoulders:paladin:material-3:v18';
  const before = { equipmentTier:accountGear.equipmentTier, ilvl:accountGear.ilvl, tier:accountGear.tier, armor:accountGear.armor, affixes:accountGear.affixes, sockets:accountGear.sockets, gems:accountGear.gems };
  const tabs = Array.from({ length:6 }, () => Array(96).fill(null)); tabs[0][0] = accountGear;
  data.set('velscour_reliquary_v1', JSON.stringify({ tabs, codex:{}, lines:0, gold:0, equipmentArtworkIdentityV1:1, equipmentProfileMigrationV2:1, equipmentProfileMigrationV3:3, equipmentSocketCapacityV1:1, covenantStandardStatsV1:1 }));
  resetReliquaryCache();
  migrate(newCharData('paladin', 'Reliquary Artwork Refresh'));
  const saved = JSON.parse(data.get('velscour_reliquary_v1'));
  assert.equal(saved.tabs[0][0].artId, 'equipment:shoulders:paladin:material-3:v1');
  assert.equal(saved.equipmentProfileMigrationV3, EQUIPMENT_PROGRESSION_VERSION);
  const migrated = saved.tabs[0][0];
  assert.deepEqual({ equipmentTier:migrated.equipmentTier, ilvl:migrated.ilvl, tier:migrated.tier, sockets:migrated.sockets, gems:migrated.gems }, {
    equipmentTier:before.equipmentTier, ilvl:before.ilvl, tier:before.tier, sockets:before.sockets, gems:before.gems,
  });
  assert.ok(Math.abs(migrated.armor-baseArmorAt(before.ilvl,before.equipmentTier,'shoulders',0.97)) <= 1,'base armor moves to the independent tier curve while preserving its random roll');
  assert.equal(migrated.affixes.length, before.affixes.length);
  assert.equal(migrated.affixes[0].s, before.affixes[0].s);
  const afterFirstMigration = JSON.stringify(migrated);
  migrate(newCharData('paladin', 'Reliquary Artwork Refresh'));
  const afterSecondMigration = JSON.parse(data.get('velscour_reliquary_v1'));
  assert.equal(JSON.stringify(afterSecondMigration.tabs[0][0]), afterFirstMigration, 'subsequent loads do not rescale the property again');
});

test('V3 character and Covenant rolls migrate to continuous tier strength once without rerolling identity', () => {
  const hero = newCharData('necromancer','Tier Curve Migration');
  hero.equipmentProgressionV3 = 3;
  hero.equipmentOverhaulV2 = 1; hero.equipmentProfileMigrationV2 = 1;
  hero.equipmentArmorScalingV1 = 1; hero.equipmentSocketCapacityV1 = 1; hero.covenantStandardStatsV1 = 1;
  const tier = 8, ilvl = 100, roll = 0.62, oldPower = ilvl + EQUIPMENT_PROGRESSION_V3_POWER_BONUS[tier];
  const life = AFFIX_BY_STAT.life;
  const oldValue = Math.round((life.min + (life.max-life.min)*roll) * affixScale(life.sc,oldPower) * LINE_MULT);
  const make = (relic = false) => {
    const item = rollItem(ilvl,{slot:'head',equipmentTier:tier,generic:true,classId:'necromancer'});
    item.uid = relic ? 'covenant-v3-roll' : 'ordinary-v3-roll';
    item.affixes = [{s:'life',v:oldValue,core:true}];
    if (relic) Object.assign(item,{relic:'cov',cset:'gravewright',rid:'grave_head'});
    return item;
  };
  hero.equip.head = make(); hero.bag[0] = make(true);
  const expected = affixValue(life,ilvl,tier,roll);
  migrate(hero);
  assert.equal(hero.equipmentProgressionV3,EQUIPMENT_PROGRESSION_VERSION);
  assert.equal(hero.equip.head.affixes.find((line)=>line.s==='life').v,expected);
  assert.equal(hero.bag[0].affixes.find((line)=>line.s==='life').v,expected,'protected Covenant identity keeps the affix but receives tier scaling');
  assert.equal(hero.bag[0].cset,'gravewright');
  const once = JSON.stringify({head:hero.equip.head,bag:hero.bag[0]});
  migrate(hero);
  assert.equal(JSON.stringify({head:hero.equip.head,bag:hero.bag[0]}),once,'reloading does not compound tier scaling');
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
  const specialBefore = { affixTypes:special.affixes.map(line=>line.s), sockets:special.sockets, gems:JSON.stringify(special.gems), relic:special.relic };
  hero.equip.body = body;
  hero.bag[0] = ring;
  hero.stash[0] = cloak;
  hero.bag[1] = special;

  migrate(hero);
  const backup = JSON.parse(localStorage.getItem(`velscour_saves_v1_equipment_identity_backup_v1_${encodeURIComponent(hero.id)}`));
  assert.equal(backup.character.equip.body.gems.length, 8, 'verified backup retains every pre-migration gem');
  assert.equal(body.equipmentTier, 7);
  assert.equal(body.affixes.filter((line) => line.core && !line.implicit).length, 3);
  const bodyCapacity = equipmentSocketCapacity('body', body.equipmentTier);
  assert.equal(body.sockets, bodyCapacity);
  assert.equal(body.maxSockets, bodyCapacity);
  assert.equal(body.gems.length, bodyCapacity);
  assert.equal(hero.gemBag.filter(Boolean).reduce((sum, gem) => sum + gem.count, 0), 8 - bodyCapacity + 1, 'over-cap body gems and the socketless cloak gem are recovered without loss');
  assert.equal(cloak.sockets, 0);
  assert.equal(cloak.maxSockets, 0);
  assert.equal(ring.affixes.filter((line) => line.regular).length, 1);
  assert.equal(ring.aug.length, 1);
  assert.deepEqual({ affixTypes:special.affixes.map(line=>line.s), sockets:special.sockets, gems:JSON.stringify(special.gems), relic:special.relic }, specialBefore, 'ordinary stat identities and all unique/set properties are preserved while values normalize');
  assert.equal(hero.equipmentMigrationSummary.recoveredGems, 8 - bodyCapacity + 1);
  assert.ok(hero.equipmentMigrationSummary.removedProperties >= 1, 'the duplicate ring augment is included in the removal summary');
  const after = JSON.stringify({ equip:hero.equip, bag:hero.bag, stash:hero.stash, gemBag:hero.gemBag, recovery:hero.equipmentRecovery });
  migrate(hero);
  assert.equal(JSON.stringify({ equip:hero.equip, bag:hero.bag, stash:hero.stash, gemBag:hero.gemBag, recovery:hero.equipmentRecovery }), after, 'repeat load does not reroll or duplicate migration results');
});

test('account progression migration rolls back a failed save and recovers overflow when the Reliquary is full', () => {
  const hero=newCharData('wizard','Full Reliquary Recovery');
  hero.equipmentIdentityMigrationV1=1; hero.equipmentOverhaulV1=1; hero.equipmentOverhaulV2=1;
  const body=rollItem(220,{slot:'body',equipmentTier:7,generic:true});
  const bodyCapacity = equipmentSocketCapacity('body', body.equipmentTier);
  body.sockets=bodyCapacity + 1; body.maxSockets=9; body.gems=Array.from({length:bodyCapacity + 1},()=>makeGem('emerald',3));
  const tabs=Array.from({length:6},()=>Array.from({length:96},()=>({type:'gem',gem:'ruby',tier:1,count:1})));
  tabs[0][0]=body;
  const raw=JSON.stringify({tabs,codex:{},lines:0,gold:0,equipmentArtworkIdentityV1:1,equipmentProfileMigrationV2:1});
  data.set('velscour_reliquary_v1',raw); resetReliquaryCache();

  failingWriteKey='velscour_reliquary_v1';
  try { migrate(hero); } finally { failingWriteKey=null; }
  assert.equal(data.get('velscour_reliquary_v1'),raw,'failed write leaves the stored account save byte-for-byte unchanged');
  assert.equal(reliquary().tabs[0][0].sockets,bodyCapacity + 1,'failed migration restores the in-memory tabs');
  assert.equal(hero.equipmentRecovery.length,0,'failed migration does not leave duplicate recovery contents');

  migrate(hero);
  const saved=JSON.parse(data.get('velscour_reliquary_v1'));
  assert.equal(saved.tabs[0][0].sockets,bodyCapacity);
  assert.equal(hero.equipmentRecovery.length,1,'a full shared store falls back to protected character recovery');
  assert.equal(hero.equipmentRecovery[0].gem,'emerald');
  assert.equal(hero.equipmentMigrationSummary.recoveredGems,1);
  const once=JSON.stringify(hero.equipmentRecovery);
  migrate(hero);
  assert.equal(JSON.stringify(hero.equipmentRecovery),once,'retry after successful commit never duplicates recovered gems');
});

test('legacy broad jewelry augments migrate once to eligible named skills and fixed Multiplicity', () => {
  data.clear(); resetReliquaryCache();
  const hero = newCharData('ranger', 'Skill Augment Migration');
  const ring = rollItem(90, { slot:'ring', equipmentTier:4 });
  const gem = makeGem('ruby', 2);
  ring.uid = 'skill-augment-migration-ring'; ring.sockets = 1; ring.gems = [gem];
  ring.aug = [{ id:'multiply', all:true, pow:77 }];
  hero.equip.ring1 = ring;
  const legacyEcho = rollItem(90, { slot:'ring', equipmentTier:4 });
  legacyEcho.aug = [{ id:'echo', kind:'summon', pow:2 }];
  hero.bag[0] = legacyEcho;

  migrate(hero);
  assert.equal(ring.aug.length, 1);
  assert.equal(ring.aug[0].id, 'multiply');
  assert.equal(ring.aug[0].pow, 1, 'legacy Multiplicity values are reset to the fixed +1');
  assert.ok(ring.aug[0].sk && !ring.aug[0].all && !ring.aug[0].kind, 'legacy broad scope becomes one named skill');
  assert.equal(augmentSkillEligible('multiply', SKILLS[ring.aug[0].sk]), true, 'migrated Multiplicity target supports the effect');
  assert.equal(ring.uid, 'skill-augment-migration-ring');
  assert.equal(ring.sockets, 1); assert.deepEqual(ring.gems, [gem], 'migration preserves sockets and gems');
  assert.equal(legacyEcho.aug[0].id, 'echo');
  assert.ok(legacyEcho.aug[0].sk && !legacyEcho.aug[0].all && !legacyEcho.aug[0].kind, 'legacy Echo scope becomes a named ability');
  assert.equal(augmentSkillEligible('echo', SKILLS[legacyEcho.aug[0].sk]), true, 'Echo migration rejects summoning abilities');
  const savedAugments = JSON.stringify([ring.aug, legacyEcho.aug]);
  migrate(hero);
  assert.equal(JSON.stringify([ring.aug, legacyEcho.aug]), savedAugments, 'reloading an already-migrated save does not reroll or restack modifiers');
});
