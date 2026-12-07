import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateRetiredHeirloomItems, migrateRetiredReliquaryContent, removeRetiredHeirloomLegacyProgress } from '../../src/data/equipment-migrations.mjs';
import { equipmentProfile } from '../../src/data/equipment-progression.js';
import { CLASS_RELIC_TYPES, CLASS_RELIC_ABILITIES, CLASS_RELIC_EFFECTS, CLASS_RELIC_EFFECT_COUNTS, rollClassRelicAbility, rollClassRelicClass, rollClassRelicEffect, classRelicEffectId } from '../../src/data/class-relics.js';
import { EQUIPMENT_TIER_4, rollItem, fitsSlot, itemStats, legendaryPowerWeights, rollLegendaryPower, LEGENDARY } from '../../src/data/items.js';
import { equipmentArtworkRecord, resolveEquipmentArtworkId } from '../../src/data/equipment-artwork.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relicBonuses } from '../../src/data/relics.js';

test('retired Heirloom power lookup remains safe during player stat initialization', () => {
  assert.doesNotThrow(() => relicBonuses({ trinket1:{ type:'gear', slot:'trinket', legendary:'universal_accord' } }));
});

test('nineteen class relic families map to the active damaging skill registry', () => {
  assert.equal(Object.keys(CLASS_RELIC_TYPES).length, 19);
  assert.equal(Object.keys(CLASS_RELIC_ABILITIES).length, 19);
  assert.ok(Object.values(CLASS_RELIC_ABILITIES).every((skills) => skills.length > 0));
  const abilities = Object.values(CLASS_RELIC_ABILITIES).flat();
  assert.ok(Object.keys(CLASS_RELIC_EFFECTS).length > abilities.length);
  for (const skill of abilities) assert.ok(CLASS_RELIC_EFFECTS[classRelicEffectId(skill.id)]?.stats?.some(([stat]) => stat === `skillDamage:${skill.id}`));
  assert.deepEqual(Object.keys(CLASS_RELIC_EFFECT_COUNTS), Object.keys(CLASS_RELIC_TYPES));
  assert.ok(Object.values(CLASS_RELIC_EFFECT_COUNTS).every((count, index) => count >= Object.values(CLASS_RELIC_ABILITIES)[index].length));
});

test('ability selection is uniform, and class targeting applies approved 90/10 split', () => {
  const skills = CLASS_RELIC_ABILITIES.paladin;
  for (let i = 0; i < skills.length; i++) assert.equal(rollClassRelicAbility('paladin', () => (i + 0.25) / skills.length).id, skills[i].id);
  assert.equal(rollClassRelicClass('paladin', () => 0.899), 'paladin');
  const offClass = rollClassRelicClass('paladin', (() => { const values = [0.9, 0.5]; return () => values.shift(); })());
  assert.notEqual(offClass, 'paladin');
  const trials = 10000; let current = 0; const others = Object.fromEntries(Object.keys(CLASS_RELIC_TYPES).filter((id) => id !== 'paladin').map((id) => [id, 0]));
  for (let i = 0; i < trials; i++) { const values = [(i + 0.5) / trials, (i % 18 + 0.5) / 18]; let index = 0; const value = rollClassRelicClass('paladin', () => values[index++]); if (value === 'paladin') current++; else others[value]++; }
  assert.equal(current, 9000); assert.equal(Object.values(others).reduce((sum, count) => sum + count, 0), 1000);
  assert.ok(Object.values(others).every((count) => count >= 55 && count <= 56));
});

test('Class Relics are Tier 5+ items with one class-bound named-skill effect and no extra item properties', () => {
  const item = rollItem(101, { slot:'classRelic', equipmentTier:4, classId:'paladin', relicClassId:'paladin' });
  assert.equal(item.slot, 'classRelic');
  assert.equal(item.classId, 'paladin');
  assert.ok(CLASS_RELIC_ABILITIES.paladin.some((skill) => skill.id === item.abilityId));
  assert.ok(item.legendary.startsWith(classRelicEffectId(item.abilityId).replace(/_damage$/, '')));
  assert.equal(item.maxSockets, 0);
  assert.equal(item.sockets, 0);
  assert.equal(item.affixes.length, 0);
  assert.equal(item.enchant, undefined);
  assert.equal(itemStats(item, 'paladin').length, 1);
  assert.deepEqual(itemStats(item, 'ranger'), []);
  assert.equal(fitsSlot(item, 'classRelic', 'paladin'), true);
  assert.equal(fitsSlot(item, 'classRelic', 'ranger'), false);
  assert.equal(rollItem(101, { slot:'classRelic', equipmentTier:EQUIPMENT_TIER_4, classId:'paladin', relicClassId:'paladin' }), null);
  const profile = equipmentProfile('classRelic', 4);
  assert.equal(profile.coreStats, 0);
  assert.equal(profile.socketCapacity, 0);
  assert.equal(profile.legendaryPowers, 1);
});

test('new Class Relic effects never enter the universal Trinket roll pool', () => {
  assert.ok(Object.values(CLASS_RELIC_EFFECTS).every((power) => power.category === 'classRelic'));
  for (const classId of Object.keys(CLASS_RELIC_TYPES)) {
    const weights = legendaryPowerWeights(classId);
    assert.ok(Object.keys(weights).length > 0);
    assert.ok(Object.keys(weights).every((id) => LEGENDARY[id]?.category === 'universal'));
  }
  for (let i = 0; i < 1000; i++) assert.ok(!rollLegendaryPower('paladin').startsWith('classrelic_'));
});

test('named ability is selected before a uniform choice of its applicable effect variants', () => {
  const skills = CLASS_RELIC_ABILITIES.paladin;
  const skill = skills.find((entry) => CLASS_RELIC_EFFECTS[`classrelic_${entry.id.replaceAll('.', '_')}_quickening`]);
  assert.ok(skill);
  assert.match(rollClassRelicEffect(skill, () => 0), /_damage$/);
  assert.match(rollClassRelicEffect(skill, () => 0.999), /_quickening$/);
  const noCooldown = skills.find((entry) => !CLASS_RELIC_EFFECTS[`classrelic_${entry.id.replaceAll('.', '_')}_quickening`]);
  if (noCooldown) assert.match(rollClassRelicEffect(noCooldown, () => 0.999), /_damage$/);
});


test('retired Heirlooms are removed from all active save locations without replacement and migration is idempotent', () => {
  const character = {
    equip:{ trinket1:{type:'gear',slot:'trinket',relic:'heir',rid:'old'}, ring1:{type:'gear',slot:'ring',uid:'keep'} },
    bag:[{type:'gear',slot:'body',relic:'heir',rid:'old2'}, {type:'gem',gem:'ruby',tier:2,count:4}],
    stash:[{type:'gear',slot:'trinket',relic:'heir',rid:'old3'}],
  };
  assert.equal(migrateRetiredHeirloomItems(character), true);
  assert.equal(character.equip.trinket1, null); assert.equal(character.bag[0], null); assert.equal(character.stash[0], null);
  assert.equal(character.equip.ring1.uid, 'keep'); assert.equal(character.bag[1].count, 4);
  assert.equal(migrateRetiredHeirloomItems(character), false);
});

test('retired class-bound Trinket effects become one universal item effect without altering other properties', () => {
  const item = {type:'gear',slot:'trinket',legendary:'spell_paladin',classId:'paladin',skillId:'paladin.1.1',gems:[{gem:'ruby',tier:2}],ilvl:125,uid:'same'};
  const character = {bag:[item]};
  migrateRetiredHeirloomItems(character);
  assert.equal(item.legendary, 'universal_accord'); assert.equal(item.classId, undefined); assert.equal(item.skillId, undefined);
  assert.equal(item.uid,'same'); assert.equal(item.gems[0].gem,'ruby'); assert.equal(item.ilvl,125);
});

test('Reliquary migration removes legacy Heirloom records while preserving structured Class Relic discoveries', () => {
  const vault = { tabs:[[ {type:'gear',relic:'heir',rid:'legacy'}, {type:'gear',slot:'classRelic',classId:'paladin',abilityId:'paladin.1.1'} ]], codex:{'h:old_heirloom':123,'h:paladin:paladin.1.1':456,'c:piece':789} };
  assert.equal(migrateRetiredReliquaryContent(vault), true);
  assert.equal(vault.tabs[0][0], null);
  assert.equal(vault.codex['h:old_heirloom'], undefined);
  assert.equal(vault.codex['h:paladin:paladin.1.1'], 456);
  assert.equal(vault.codex['c:piece'], 789);
  assert.equal(migrateRetiredReliquaryContent(vault), false);
});

test('Legacy cleanup removes only retired Heirloom points and their notifications', () => {
  const legacy = { earned:['heirloom.first','campaign.act1'], recent:['heirloom.first','campaign.act1'], notificationQueue:['heirloom.first'], stats:{'heirloom.discoveries':4,'campaign.depths.completed':25} };
  assert.equal(removeRetiredHeirloomLegacyProgress(legacy), true);
  assert.deepEqual(legacy.earned, ['campaign.act1']);
  assert.deepEqual(legacy.recent, ['campaign.act1']);
  assert.deepEqual(legacy.notificationQueue, []);
  assert.deepEqual(legacy.stats, {'campaign.depths.completed':25});
  assert.equal(removeRetiredHeirloomLegacyProgress(legacy), false);
});

test('all 19 Class Relic families have nine persistent registered icons with exact Tier 5-20 mapping', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../assets/equipment/artwork-manifest.json', import.meta.url), 'utf8'));
  const records = manifest.assets.filter((record) => record.id.startsWith('equipment:class-relic:'));
  assert.equal(records.length, 171);
  assert.equal(new Set(records.map((record) => record.sourceSheet)).size, 19);
  assert.equal(readdirSync(new URL('../../assets/equipment/generated/class-relics/sources/', import.meta.url)).filter((file) => file.endsWith('.png')).length, 19);
  for (const record of records) assert.ok(existsSync(record.path), `missing ${record.path}`);
  const expected = [1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,9];
  for (const classId of Object.keys(CLASS_RELIC_TYPES)) for (let tier = 4; tier <= 19; tier++) {
    const item = { type:'gear', slot:'classRelic', classId, equipmentTier:tier };
    const id = resolveEquipmentArtworkId(item);
    assert.equal(id, `equipment:class-relic:${classId}:v${expected[tier - 4]}`);
    const record = equipmentArtworkRecord(id);
    assert.ok(record, `missing ${id}`);
    assert.ok(existsSync(record.url), `missing artwork file ${record.url}`);
  }
});

test('Trinket effect weighting remains nonzero and Class Relic effects stay out of the universal pool', () => {
  const powers = Object.values(LEGENDARY);
  const universal = powers.filter((power) => power.category === 'universal');
  assert.ok(universal.length >= 60, `expected expanded universal pool, found ${universal.length}`);
  for (const classId of Object.keys(CLASS_RELIC_TYPES)) {
    const weights = legendaryPowerWeights(classId);
    assert.equal(Object.keys(weights).length, universal.length);
    assert.ok(Object.values(weights).every((weight) => [1, 1.1, 1.25].includes(weight) && weight > 0));
  }
  assert.ok(powers.every((power) => power.category !== 'spell'));
});
