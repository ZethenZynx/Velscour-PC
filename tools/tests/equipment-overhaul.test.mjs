import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EQUIPMENT_PROGRESSION, EQUIPMENT_PROGRESSION_V3_POWER_BONUS, EQUIPMENT_SOCKET_CAPACITY, EQUIPMENT_CORE_STATS, EQUIPMENT_CORE_STAT_BUDGET, ENCHANTER_ELIGIBLE_SLOTS, ENCHANTER_STAT_VALUE_MULTIPLIER, equipmentProfile, equipmentSocketCapacity } from '../../src/data/equipment-progression.js';
import { AFFIXES, AFFIX_BY_STAT, ARMORS, EQUIPMENT_TIERS, LEGENDARY, RING_SLOTS, TRINKET_SLOTS, EQUIPMENT_SLOT_GRID, SLOTS, fitsSlot, legendaryDesc, legendaryPowerLevel, legendaryPowerWeights, powerLevel, itemDmg, baseArmorAt, armorTierMultiplier, rollItem, rollLegendaryPower, socketCost, socketCapacityOf, canAddEquipmentSocket, slotFor, addAffix, rerollEnchanterStat, affixValue } from '../../src/data/items.js';
import { armorDiv } from '../../src/data/depth.js';
import { EQUIPMENT_ARTWORK_CACHE_LIMIT, equipmentArtworkCacheStats, equipmentArtworkFallback, equipmentArtworkRecord, parseEquipmentArtworkId, registeredEquipmentArtworkIds, resolveEquipmentArtworkId } from '../../src/data/equipment-artwork.mjs';
import { rollAugments } from '../../src/data/rings.js';
import { CLASSES } from '../../src/data/classes.js';
import { CLASS_SKILLS } from '../../src/data/skills.js';
import { bestItem } from '../../src/game/deathgift.js';
import { COVENANTS, makeCovenant } from '../../src/data/relics.js';
import { CLASS_RELIC_ABILITIES, CLASS_RELIC_EFFECTS, CLASS_RELIC_TYPES } from '../../src/data/class-relics.js';

function inspectRgbaPng(file) {
  const bytes=fs.readFileSync(file);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  let offset=8, width=0, height=0, bitDepth=0, colorType=0; const idat=[];
  while(offset<bytes.length){
    const length=bytes.readUInt32BE(offset), type=bytes.toString('ascii',offset+4,offset+8), data=bytes.subarray(offset+8,offset+8+length);
    if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);bitDepth=data[8];colorType=data[9];}
    if(type==='IDAT')idat.push(data);
    offset+=12+length;
    if(type==='IEND')break;
  }
  assert.equal(bitDepth,8); assert.equal(colorType,6,'icon PNGs use RGBA color type');
  const raw=zlib.inflateSync(Buffer.concat(idat)), stride=width*4, pixels=new Uint8Array(height*stride);
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  let source=0;
  for(let y=0;y<height;y++){
    const filter=raw[source++], row=y*stride;
    for(let x=0;x<stride;x++){
      const value=raw[source++], left=x>=4?pixels[row+x-4]:0, up=y?pixels[row-stride+x]:0, upperLeft=y&&x>=4?pixels[row-stride+x-4]:0;
      pixels[row+x]=(value+(filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):filter===4?paeth(left,up,upperLeft):NaN))&255;
    }
  }
  let minX=width,minY=height,maxX=-1,maxY=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(pixels[y*stride+x*4+3]>0){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  return {width,height,bounds:[minX,minY,maxX+1,maxY+1],edgeClearance:Math.min(minX,minY,width-1-maxX,height-1-maxY)};
}

test('all 20 equipment tier rows retain their finalized affix and power progression', () => {
  const expected = [
    [0,0,0,0,0],[0,0,0,0,1],[0,0,0,0,2],[0,0,0,0,3],
    [0,0,0,0,4],[0,0,0,0,5],[1,1,0,1,6],[1,1,0,1,7],
    [1,1,0,1,8],[1,1,0,1,9],[1,1,0,1,10],[1,1,0,1,11],
    [1,1,0,1,12],[1,1,0,1,13],[1,1,0,1,14],[2,2,1,2,15],
    [2,2,1,2,16],[2,2,1,2,17],[3,2,2,2,18],[3,2,2,2,19],
  ];
  assert.equal(EQUIPMENT_PROGRESSION.length, 20);
  for (let tier = 0; tier < 20; tier++) {
    const row = EQUIPMENT_PROGRESSION[tier];
    assert.deepEqual([row.majorPerks,row.standardPerks,row.minorPerks,row.jewelryPerks,row.powerBonus], expected[tier]);
    assert.equal(equipmentProfile('weapon', tier).regularAffixes, row.majorPerks);
    assert.equal(equipmentProfile('body', tier).regularAffixes, row.majorPerks);
    assert.equal(equipmentProfile('offhand', tier).regularAffixes, row.standardPerks);
    assert.equal(equipmentProfile('cloak', tier).regularAffixes, row.minorPerks);
    assert.equal(equipmentProfile('ring', tier).coreStats, 1);
    assert.equal(equipmentProfile('necklace', tier).coreStats, 2);
    assert.equal(equipmentProfile('ring', tier).regularAffixes, row.jewelryPerks);
    assert.equal(equipmentProfile('ring', tier).skillAugments, 1);
    assert.equal(equipmentProfile('ring', tier).socketCapacity, equipmentSocketCapacity('ring', tier));
    assert.equal(equipmentProfile('trinket', tier).legendaryPowers, tier >= 4 ? 1 : 0);
    assert.equal(equipmentProfile('trinket', tier).socketCapacity, 0);
    assert.equal(equipmentProfile('trinket', tier).powerBonus, 0);
  }
});

test('authoritative socket table exactly matches all 300 approved slot and tier capacities', () => {
  const expected = {
    weapon:[1,2,3,3,4,4,5,5,5,6,6,6,6,7,7,7,7,8,8,8],
    head:[1,2,3,3,4,4,5,5,5,5,5,6,6,6,6,6,7,7,7,7],
    shoulders:[1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
    body:[1,2,3,3,4,4,5,5,5,6,6,6,6,7,7,7,7,8,8,8],
    offhand:[1,2,3,3,4,4,5,5,5,5,5,6,6,6,6,6,7,7,7,7],
    bracers:[1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
    hands:[1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
    belt:[1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
    cloak:Array(20).fill(0),
    legs:[1,2,3,3,4,4,5,5,5,5,5,6,6,6,6,6,7,7,7,7],
    feet:[1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
    necklace:[1,1,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,5,5,5],
    ring:[0,0,1,1,2,2,3,3,3,3,3,3,3,3,3,4,4,4,4,4],
    trinket:Array(20).fill(0),
    classRelic:Array(20).fill(0),
  };
  assert.deepEqual(Object.keys(EQUIPMENT_SOCKET_CAPACITY).sort(), Object.keys(expected).sort());
  for (const [slot, tiers] of Object.entries(expected)) {
    assert.deepEqual([...EQUIPMENT_SOCKET_CAPACITY[slot]], tiers, `${slot} capacity table`);
    for (let tier = 0; tier < 20; tier++) {
      assert.equal(equipmentSocketCapacity(slot, tier), tiers[tier], `${slot} tier ${tier + 1}`);
      assert.equal(equipmentProfile(slot, tier).socketCapacity, tiers[tier], `${slot} profile tier ${tier + 1}`);
    }
  }
});

test('socket-upgrade eligibility always respects slot and tier capacity', () => {
  for (const [slot, tiers] of Object.entries(EQUIPMENT_SOCKET_CAPACITY)) for (let tier = 0; tier < 20; tier++) {
    const item = { type:'gear', slot, equipmentTier:tier, sockets:tiers[tier], maxSockets:99 };
    assert.equal(socketCapacityOf(item), tiers[tier]);
    assert.equal(canAddEquipmentSocket(item), false, `${slot} tier ${tier + 1} cannot exceed its cap`);
    if (tiers[tier]) {
      item.sockets = tiers[tier] - 1;
      assert.equal(canAddEquipmentSocket(item), true, `${slot} tier ${tier + 1} can upgrade below cap`);
    }
  }
});

test('random category selection never loses a valid low-tier drop to an unavailable trinket', () => {
  for (let tier = 0; tier < 4; tier++) {
    for (let i = 0; i < 150; i++) assert.ok(rollItem(100, { equipmentTier: tier }), `tier ${tier} roll ${i}`);
  }
});

test('all category rolls obey profile boundaries and retain a stable artwork identifier', () => {
  for (let tier = 0; tier < 20; tier++) {
    for (const slot of ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring']) {
      const item = rollItem(300, { slot, equipmentTier: tier, artId: `test:${slot}:${tier}` });
      const profile = equipmentProfile(slot, tier);
      assert.equal(item.artId, `test:${slot}:${tier}`);
      assert.equal(item.affixes.filter((line) => line.core && !line.implicit).length, profile.coreStats, `${slot} tier ${tier + 1} core stat count`);
      assert.equal(item.affixes.filter((line) => line.regular && line.perk).length, profile.regularAffixes, `${slot} tier ${tier + 1} perk count`);
      assert.equal(item.affixes.filter((line) => line.core && !line.implicit).length, profile.coreStats, `${slot} tier ${tier + 1} core count`);
      if (slot === 'ring' || slot === 'necklace') assert.equal(item.aug.length, 1);
      if (slot === 'cloak') assert.equal(item.maxSockets, 0);
    }
    const trinket = rollItem(300, { slot: 'trinket', equipmentTier: tier });
    if (tier < 4) assert.equal(trinket, null);
    else {
      assert.equal(trinket.maxSockets, 0);
      assert.equal(trinket.sockets, 0);
      assert.equal(trinket.affixes.length, 0);
      assert.ok(trinket.legendary);
      assert.equal(trinket.artId.startsWith('equipment:trinket:'), true);
    }
  }
});

test('Covenant set pieces retain the complete ordinary item roll at matching slot, class, level and tier', () => {
  const previousRandom = Math.random;
  try {
    // Constant randomness makes the set-piece wrapper and its equivalent ordinary
    // roll directly comparable without depending on a particular random seed.
    Math.random = () => 0.371;
    for (const set of COVENANTS) for (const piece of set.pieces) for (const equipmentTier of [0, 4, 9, 14, 19]) {
      const ilvl = EQUIPMENT_PROGRESSION[equipmentTier].minIlvl;
      const options = {
        slot:piece.slot, equipmentTier, maxEquipmentTier:equipmentTier, minEquipmentTier:0,
        base:piece.base, classId:set.classId || null, generic:true,
      };
      const ordinary = rollItem(ilvl, options);
      const actual = makeCovenant(ilvl, { pieceId:piece.id, equipmentTier, maxEquipmentTier:equipmentTier, depth:100000 });
      assert.ok(actual, `${set.id}/${piece.id} tier ${equipmentTier + 1} generates`);
      assert.equal(actual.cset, set.id);
      assert.deepEqual(
        [actual.dmg,actual.armor,actual.block,actual.affixes,actual.aug,actual.sockets,actual.maxSockets],
        [ordinary.dmg,ordinary.armor,ordinary.block,ordinary.affixes,ordinary.aug,ordinary.sockets,ordinary.maxSockets],
        `${set.id}/${piece.id} tier ${equipmentTier + 1} matches its ordinary slot/class roll`,
      );
      assert.ok(actual.affixes.every((line) => !line.relic), `${piece.id} has no set-exclusive item stat lines`);
      const profile = equipmentProfile(piece.slot, equipmentTier);
      assert.equal(actual.affixes.filter((line) => line.core && !line.implicit).length, profile.coreStats);
      assert.equal(actual.affixes.filter((line) => line.regular && line.perk).length, profile.regularAffixes);
    }
  } finally { Math.random = previousRandom; }
});

test('base armor follows a separate item-level and Tier 1-20 curve without inflating low-level high-tier gear', () => {
  const slots = ['offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet'];
  for (const slot of slots) for (const ilvl of [1, 50, 100]) {
    const values = Array.from({length:20}, (_, tier) => baseArmorAt(ilvl, tier, slot, 1, slot === 'offhand' ? 'shield' : null));
    assert.ok(values.every((value, index) => index === 0 || value >= values[index - 1]), `${slot} at item level ${ilvl} increases monotonically by equipment tier`);
    if (ilvl >= 50) assert.ok(values[0] < values[19], `${slot} keeps tier progression after item level 100`);
    assert.ok(values.every((value) => value > 0));
  }
  for (let tier=0;tier<20;tier++) {
    assert.equal(armorTierMultiplier(tier), 1 + tier * 0.02);
    for (const ilvl of [1,50,100]) assert.ok(baseArmorAt(ilvl,tier,'body') < baseArmorAt(ilvl+1,tier,'body'));
  }
  const previous = (ilvl,tier,mult) => { const pl=ilvl+EQUIPMENT_PROGRESSION[tier].powerBonus; return (8+pl*2.4+0.025*pl*pl)*mult; };
  assert.equal(baseArmorAt(100,0,'body'), Math.round(previous(100,0,ARMORS.body.armor)),'Tier 1 preserves its established level-100 baseline');
  assert.ok(baseArmorAt(1,19,'body') < previous(1,19,ARMORS.body.armor),'separating tier from virtual item levels removes extreme low-item-level Tier 20 inflation');
  const armorSlots=['offhand','head','shoulders','body','bracers','hands','belt','legs','feet'];
  const oldSet=armorSlots.reduce((sum,slot)=>sum+previous(100,19,slot==='offhand'?1.22:ARMORS[slot].armor),0);
  const newSet=armorSlots.reduce((sum,slot)=>sum+baseArmorAt(100,19,slot,1,slot==='offhand'?'shield':null),0);
  const atLevel=(armor,depth)=>armor/(armor+armorDiv(depth));
  assert.ok(newSet > oldSet && newSet < oldSet * 1.15,'level-100 Tier 20 armor gains are restrained relative to the previous curve');
  assert.ok(atLevel(newSet,100)-atLevel(oldSet,100) < 0.04,'the full-slot Tier 20 change does not create an excessive mitigation jump');
});

test('new universal category artwork is registered, lazy, transparent, padded and production-sized', () => {
  const root = path.resolve('.');
  const categories = ['shoulders', 'bracers', 'belt', 'cloak'];
  const ids = [];
  for (const category of categories) for (let grade = 0; grade < 9; grade++) {
    ids.push(`equipment:${category}:universal:material-${grade}:v1`);
  }
  for (let variant = 1; variant <= 9; variant++) ids.push(`equipment:trinket:magical-artifacts:v${variant}`);
  assert.equal(ids.length, 45);
  for (const id of ids) {
    const record = equipmentArtworkRecord(id);
    assert.ok(record, `${id} is registered`);
    const file = path.resolve(root, record.url);
    assert.ok(fs.existsSync(file), `${id} production file exists`);
    const image = inspectRgbaPng(file);
    assert.equal(image.width, 128);
    assert.equal(image.height, 128);
    assert.ok(image.edgeClearance >= 19, `${id} retains at least 15% transparent padding on every side`);
    assert.ok(image.bounds[0] > 0 && image.bounds[1] > 0 && image.bounds[2] < 128 && image.bounds[3] < 128);
  }
  assert.equal(EQUIPMENT_ARTWORK_CACHE_LIMIT, 48);
  assert.ok(equipmentArtworkCacheStats().registered >= ids.length);
  assert.equal(equipmentArtworkCacheStats().cached, 0, 'registration does not eagerly load bitmaps');
});

test('new shoulder, bracer, belt and cloak drops use registered stable material-grade art IDs', () => {
  for (const slot of ['shoulders', 'bracers', 'belt', 'cloak']) {
    const item = rollItem(1, { slot, equipmentTier: 0, generic: true, classId: 'paladin' });
    const expectedTheme = ['shoulders','bracers','belt'].includes(slot) ? 'paladin' : 'universal';
    if (slot === 'shoulders' || slot === 'bracers') assert.match(item.artId, new RegExp(`^equipment:${slot}:paladin:material-0:v[12]$`));
    else if (slot === 'belt') assert.match(item.artId, /^equipment:belt:paladin:material-0:v[12]$/);
    else assert.equal(item.artId, `equipment:${slot}:${expectedTheme}:material-0:v1`);
    assert.ok(equipmentArtworkRecord(item.artId));
  }
});

test('all class-themed shoulder, bracer and belt art resolves to the owning class', () => {
  const root = path.resolve('.');
  const paladin = rollItem(1, { slot:'shoulders', equipmentTier:0, generic:true, classId:'paladin' });
  const ranger = rollItem(1, { slot:'shoulders', equipmentTier:0, generic:true, classId:'ranger' });
  const paladinBracers = rollItem(1, { slot:'bracers', equipmentTier:0, generic:true, classId:'paladin' });
  const rangerBracers = rollItem(1, { slot:'bracers', equipmentTier:0, generic:true, classId:'ranger' });
  const paladinBelt = rollItem(1, { slot:'belt', equipmentTier:0, generic:true, classId:'paladin' });
  const rangerBelt = rollItem(1, { slot:'belt', equipmentTier:0, generic:true, classId:'ranger' });
  assert.match(paladin.artId, /^equipment:shoulders:paladin:material-0:v[12]$/);
  assert.match(ranger.artId, /^equipment:shoulders:ranger:/);
  assert.match(paladinBracers.artId, /^equipment:bracers:paladin:material-0:v[12]$/);
  assert.match(rangerBracers.artId, /^equipment:bracers:ranger:/);
  assert.match(paladinBelt.artId, /^equipment:belt:paladin:material-0:v[12]$/);
  assert.match(rangerBelt.artId, /^equipment:belt:ranger:/);
  assert.ok(equipmentArtworkRecord(paladin.artId));
  assert.ok(equipmentArtworkRecord(paladinBracers.artId));
  assert.ok(equipmentArtworkRecord(paladinBelt.artId));
  assert.ok(equipmentArtworkRecord(ranger.artId));
  const variants = new Set(Array.from({length: 100}, () => rollItem(1, { slot:'shoulders', equipmentTier:0, generic:true, classId:'paladin' }).artId));
  assert.deepEqual(variants, new Set(['equipment:shoulders:paladin:material-0:v1','equipment:shoulders:paladin:material-0:v2']));
  const bracerVariants = new Set(Array.from({length: 100}, () => rollItem(1, { slot:'bracers', equipmentTier:0, generic:true, classId:'paladin' }).artId));
  assert.deepEqual(bracerVariants, new Set(['equipment:bracers:paladin:material-0:v1','equipment:bracers:paladin:material-0:v2']));
  for (let grade = 0; grade < 9; grade++) for (let variant = 1; variant <= 2; variant++) {
    const id = `equipment:bracers:paladin:material-${grade}:v${variant}`;
    assert.ok(equipmentArtworkRecord(id), `${id} is registered`);
    const image = inspectRgbaPng(path.resolve(root, equipmentArtworkRecord(id).url));
    assert.equal(image.width, 128); assert.equal(image.height, 128); assert.ok(image.edgeClearance >= 19);
  }
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:paladin:material-${grade}:v1`;
    assert.ok(equipmentArtworkRecord(id), `${id} is registered`);
    const image = inspectRgbaPng(path.resolve(root, equipmentArtworkRecord(id).url));
    assert.equal(image.width, 128); assert.equal(image.height, 128); assert.ok(image.edgeClearance >= 19);
  }
  for (const classId of Object.keys(CLASSES)) for (const slot of ['shoulders','bracers','belt']) {
    const classArtworkTheme = classId === 'arcane_sorcerer' ? 'astronomer' : classId;
    for (let grade = 0; grade < 9; grade++) for (let variant = 1; variant <= 2; variant++) {
      const id = `equipment:${slot}:${classArtworkTheme}:material-${grade}:v${variant}`;
      const record = equipmentArtworkRecord(id);
      assert.ok(record, `${classId} ${slot} grade ${grade} variation ${variant} is registered`);
      const image = inspectRgbaPng(path.resolve(root, record.url));
      assert.equal(image.width, 128); assert.equal(image.height, 128); assert.ok(image.edgeClearance >= 19);
    }
  }
});

test('artwork resolver repairs stale category IDs and prioritizes the closest class art before universal art', () => {
  const slots = ['shoulders', 'bracers', 'belt', 'cloak'];
  for (const classId of Object.keys(CLASSES)) for (const slot of slots) for (let grade = 0; grade < 10; grade++) for (let rarity = 0; rarity < 20; rarity++) {
    const item = { type:'gear', slot, tier:grade, equipmentTier:rarity, artId:`equipment:${slot}:${classId}:material-${grade}:v18` };
    const id = resolveEquipmentArtworkId(item, classId);
    const record = equipmentArtworkRecord(id);
    assert.ok(record, `${classId} ${slot} grade ${grade} rarity ${rarity} resolves to registered artwork`);
    const classArtworkTheme = classId === 'arcane_sorcerer' ? 'astronomer' : classId;
    const expectedTheme = slot === 'cloak' ? 'universal' : classArtworkTheme;
    assert.equal(record.theme, expectedTheme);
    assert.equal(record.materialGrade, Math.min(grade, 8), 'grade 9 uses the closest available category art instead of a placeholder');
  }
  const paladin = { type:'gear', slot:'shoulders', tier:3, equipmentTier:3, artId:'equipment:shoulders:paladin:material-3:v18' };
  const repaired = resolveEquipmentArtworkId(paladin, 'paladin');
  assert.match(repaired, /^equipment:shoulders:paladin:material-3:v[12]$/);
  paladin.artId = repaired;
  assert.equal(resolveEquipmentArtworkId(paladin, 'paladin'), repaired, 'a suitable saved class variation remains stable');
  paladin.artId = 'equipment:shoulders:universal:material-3:v1';
  assert.match(resolveEquipmentArtworkId(paladin, 'paladin'), /^equipment:shoulders:paladin:material-3:v[12]$/, 'a newly available class theme upgrades a universal fallback');
});

test('inventory and equipment icon URLs use registered art instead of a stale-ID placeholder', async () => {
  const { itemIconURL } = await import('../../src/ui/icons.js');
  const cases = [
    { slot:'shoulders', tier:3, artId:'equipment:shoulders:paladin:material-3:v18', expected:'assets/equipment/generated/shoulders/paladin/shoulders_grade_03_v1.png' },
    { slot:'bracers', tier:7, artId:'equipment:bracers:paladin:material-7:v18', expected:'assets/equipment/generated/bracers/paladin/bracers_grade_07_v1.png' },
    { slot:'belt', tier:3, artId:'equipment:belt:paladin:material-3:v18', expected:'assets/equipment/generated/belts/paladin/belt_grade_03_v1.png' },
    { slot:'cloak', tier:7, artId:'equipment:cloak:paladin:material-7:v18', expected:'assets/equipment/generated/cloaks/cloak_grade_07_v1.png' },
  ];
  for (const item of cases) assert.ok(itemIconURL({ type:'gear', equipmentTier:3, ...item }).startsWith(item.expected), `${item.slot} renders its real production artwork path`);
});

test('ground equipment rendering draws registered art before generic gear fallback art', async () => {
  const [{ itemIcon }, artwork] = await Promise.all([
    import('../../src/game/loot.js'),
    import('../../src/data/equipment-artwork.mjs'),
  ]);
  const originalImage = globalThis.Image, originalDocument = globalThis.document;
  let drawnSource = '';
  class LoadedEquipmentImage {
    constructor() { this.complete = false; this.naturalWidth = 128; this.naturalHeight = 128; }
    set src(value) { this._src = value; this.complete = true; this.onload?.(); }
    get src() { return this._src; }
  }
  globalThis.Image = LoadedEquipmentImage;
  globalThis.document = { createElement: () => ({ width:0, height:0, getContext:() => ({ drawImage:(image) => { drawnSource = image.src; } }) }) };
  try {
    artwork.clearEquipmentArtworkCache();
    const item = { ...rollItem(31, { slot:'shoulders', equipmentTier:3, classId:'paladin', generic:true }), uid:'render-art-check-unique' };
    const id = resolveEquipmentArtworkId(item, 'paladin');
    const record = equipmentArtworkRecord(id);
    artwork.requestEquipmentArtwork(id); // resolve the async image before the renderer's draw pass
    itemIcon(item, 48);
    assert.ok(drawnSource.startsWith(record.url), 'the canvas renderer draws the registered sheet asset');
  } finally {
    artwork.clearEquipmentArtworkCache();
    if (originalImage === undefined) delete globalThis.Image; else globalThis.Image = originalImage;
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
  }
});

test('all 14 equipment categories generate their guaranteed properties at each tier unlock level', () => {
  const slots = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring','trinket'];
  for (let tier = 0; tier < 20; tier++) {
    const ilvl = EQUIPMENT_TIERS[tier].minIlvl;
    for (const slot of slots) {
      const item = rollItem(ilvl, { slot, equipmentTier:tier, classId:'ranger', generic:true });
      if (slot === 'trinket' && tier < 4) { assert.equal(item, null); continue; }
      const profile = equipmentProfile(slot, tier);
      assert.equal(item.affixes.filter((line) => line.core && !line.implicit).length, profile.coreStats, `${slot}, tier ${tier + 1}, item level ${ilvl}: core stats`);
      assert.equal(item.affixes.filter((line) => line.regular).length, profile.regularAffixes, `${slot}, tier ${tier + 1}, item level ${ilvl}: regular affixes`);
      assert.equal(item.aug?.length || 0, profile.skillAugments, `${slot}, tier ${tier + 1}, item level ${ilvl}: skill augments`);
      assert.equal(item.maxSockets, equipmentSocketCapacity(slot, tier), `${slot}, tier ${tier + 1}, item level ${ilvl}: socket capacity`);
      assert.equal(Boolean(item.legendary), profile.legendaryPowers === 1, `${slot}, tier ${tier + 1}, item level ${ilvl}: legendary powers`);
    }
  }
});

test('all perk pools can satisfy every category budget and all tier power bonuses use the approved formula', () => {
  const slotCodes={weapon:'W',offhand:'O',head:'H',shoulders:'S',body:'B',bracers:'V',hands:'G',belt:'E',cloak:'C',legs:'L',feet:'F',necklace:'N',ring:'R'};
  for(const [slot,code] of Object.entries(slotCodes)){
    const available=new Set(AFFIXES.filter((entry)=>entry.perk&&entry.slots.includes(code)).map((entry)=>entry.s));
    assert.ok(available.size>=equipmentProfile(slot,19).regularAffixes,`${slot} has enough distinct eligible perks`);
  }
  for(let tier=0;tier<20;tier++){
    const expected=tier;
    assert.equal(EQUIPMENT_PROGRESSION[tier].powerBonus,expected,`tier ${tier+1} table value`);
    assert.equal(powerLevel(100,tier),100+expected,`tier ${tier+1} item power formula`);
    assert.equal(legendaryPowerLevel({ilvl:100,equipmentTier:tier}),100+expected,`tier ${tier+1} trinket effect scaling`);
  }
});

test('same-item-level generated weapon, armor, affixes and every gear family gain tier power without tier plateaus', () => {
  const initial = Math.random;
  const seeded = (tier, slot) => {
    let state = (0x51f15e + tier * 997 + slot.length * 71) >>> 0;
    Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
    return rollItem(100, { slot, equipmentTier:tier, maxEquipmentTier:tier, minEquipmentTier:tier, base:slot === 'weapon' ? 'wand' : slot === 'offhand' ? 'orb' : undefined, classId:'necromancer', relicClassId:'necromancer', generic:true });
  };
  try {
    assert.deepEqual(EQUIPMENT_PROGRESSION_V3_POWER_BONUS, [0,0,0,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]);
    assert.deepEqual(EQUIPMENT_PROGRESSION.map((row) => row.powerBonus), Array.from({length:20}, (_, tier) => tier));
    const lifeAffix = AFFIX_BY_STAT.life;
    const lifeRolls = Array.from({length:20}, (_,tier)=>affixValue(lifeAffix,100,tier,0.5));
    assert.ok(lifeRolls.every((value,index)=>index===0||value>lifeRolls[index-1]), 'same-roll affix values rise with each tier');
    for (const slot of ['weapon','offhand','head','body','hands','feet','necklace','ring','trinket','classRelic']) {
      const minTier = slot === 'trinket' || slot === 'classRelic' ? 4 : 0;
      for (let tier=Math.max(1,minTier);tier<20;tier++) {
        const lower = seeded(tier-1, slot), higher = seeded(tier, slot);
        if (slot === 'weapon') assert.ok(itemDmg(higher)[0] > itemDmg(lower)[0], `${slot}: T${tier+1} minimum damage exceeds T${tier}`);
        if (slot !== 'weapon') {
          const lowPower = powerLevel(100,tier-1), highPower = powerLevel(100,tier);
          assert.ok(highPower > lowPower, `${slot}: tier progression adds independent effective power`);
        }
        assert.equal(legendaryPowerLevel(higher), 100+tier, `${slot}: special power level follows tier progression`);
      }
    }
    for (const slot of ['head','offhand','body','ring','trinket']) {
      const armor = Array.from({length:20}, (_, tier) => baseArmorAt(100,tier,slot,1,slot === 'offhand' ? 'shield' : null));
      if (slot !== 'ring' && slot !== 'trinket') assert.ok(armor.every((value,index)=>index===0||value>armor[index-1]), `${slot} base defense rises at every tier`);
    }
  } finally { Math.random = initial; }
});

test('all 300 category and tier combinations keep exact budgets over varied random seeds', () => {
  const ordinary=['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring'];
  const initial=Math.random;
  try{
    for(let seed=1;seed<=6;seed++){
      let state=seed>>>0;
      Math.random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/0x100000000;};
      for(let tier=0;tier<20;tier++)for(const slot of [...ordinary,'trinket']){
        const item=rollItem(EQUIPMENT_TIERS[tier].minIlvl,{slot,equipmentTier:tier,generic:true,classId:'paladin'});
        const profile=equipmentProfile(slot,tier);
        if(slot==='trinket'&&tier<4){assert.equal(item,null);continue;}
        assert.equal(item.affixes.filter((line)=>line.core&&!line.implicit).length,profile.coreStats,`${slot} tier ${tier+1} core`);
        assert.equal(item.affixes.filter((line)=>line.regular&&line.perk).length,profile.regularAffixes,`${slot} tier ${tier+1} perks`);
        assert.equal(item.aug?.length||0,profile.skillAugments,`${slot} tier ${tier+1} augments`);
      }
    }
  }finally{Math.random=initial;}
});

test('core roll values use each category budget across progression tiers',()=>{
  const initial=Math.random;
  try {
    Math.random=()=>0.371;
    for(const slot of ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring']) for(const tier of [0,6,15,19]) {
      const ilvl=EQUIPMENT_TIERS[tier].minIlvl, item=rollItem(ilvl,{slot,equipmentTier:tier,generic:true});
      const profile=equipmentProfile(slot,tier);
      for(const line of item.affixes.filter(line=>line.core&&!line.implicit))
        assert.equal(line.v,affixValue(AFFIX_BY_STAT[line.s],ilvl,tier,.371,profile.coreStatMultiplier),`${slot} T${tier+1} ${line.s} uses normalized budget`);
    }
  }finally{Math.random=initial;}
});

test('direct Death Gift equipment generation follows the shared category budgets', () => {
  for (const [classId, C] of Object.entries(CLASSES)) {
    for (const slot of ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring']) {
      const item = bestItem(C, slot, null, 100, ['ruby','emerald','diamond'], classId);
      const profile = equipmentProfile(slot, 5);
      assert.equal(item.affixes.filter((line) => line.core && !line.implicit).length, profile.coreStats, `${classId} ${slot} core stats`);
      assert.equal(item.affixes.filter((line) => line.regular && line.perk).length, profile.regularAffixes, `${classId} ${slot} perks`);
      assert.equal(item.enchant.length, profile.enchanterStats, `${classId} ${slot} Enchanter stats`);
      assert.equal(Boolean(item.legendary), false, `${classId} ${slot} does not place a power on ordinary gear`);
      assert.equal(item.sockets, profile.socketCapacity, `${classId} ${slot} gift socket fill`);
      assert.equal(item.aug?.length || 0, profile.skillAugments, `${classId} ${slot} augment count`);
    }
  }
});

test('rings and trinkets prefer empty slots and never choose a replacement implicitly', () => {
  const ring = { type: 'gear', slot: 'ring' }, trinket = { type: 'gear', slot: 'trinket' };
  const equip = Object.fromEntries(SLOTS.map((slot) => [slot, null]));
  assert.equal(slotFor(equip, ring), 'ring1');
  assert.equal(slotFor(equip, trinket), 'trinket1');
  for (const slot of RING_SLOTS) equip[slot] = ring;
  for (const slot of TRINKET_SLOTS) equip[slot] = trinket;
  assert.equal(slotFor(equip, ring), null);
  assert.equal(slotFor(equip, trinket), null);
  assert.ok(RING_SLOTS.every((slot) => fitsSlot(ring, slot)));
  assert.ok(TRINKET_SLOTS.every((slot) => fitsSlot(trinket, slot)));
});

test('ring augment generation is exactly one augment at every equipment tier', () => {
  for (let tier = 0; tier < 20; tier++) {
    assert.equal(rollAugments(tier, 20 + tier * 4, 'ranger', {}).length, 1);
  }
});

test('class-aware equipment rolls use the requested class for augments, weapon bases and trinket powers', () => {
  for (const classId of Object.keys(CLASSES)) {
    for (let i = 0; i < 40; i++) {
      const ring = rollItem(180, { slot:'ring', equipmentTier:8, classId, generic:true });
      assert.equal(ring.aug.length, 1);
      const augment = ring.aug[0];
      if (augment.sk) assert.equal((CLASS_SKILLS[classId] || []).some((skill) => skill.id === augment.sk), true, `${classId} ring only targets that class's skills`);
      const trinket = rollItem(180, { slot:'trinket', equipmentTier:8, classId, generic:true });
      assert.ok(LEGENDARY[trinket.legendary]);
      assert.equal(LEGENDARY[trinket.legendary].classId == null || LEGENDARY[trinket.legendary].classId === classId || legendaryPowerWeights(classId).other > 0, true);
    }
  }
});

test('all 19 classes receive valid category profiles at early, middle and late progression tiers', () => {
  const slots=['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring','trinket'];
  for(const classId of Object.keys(CLASSES))for(const tier of [0,6,15,19])for(const slot of slots){
    const item=rollItem(EQUIPMENT_TIERS[tier].minIlvl,{slot,equipmentTier:tier,classId,generic:true});
    const profile=equipmentProfile(slot,tier);
    if(slot==='trinket'&&tier<4){assert.equal(item,null);continue;}
    assert.equal(item.affixes.filter((line)=>line.core&&!line.implicit).length,profile.coreStats,`${classId} ${slot} tier ${tier+1} core`);
    assert.equal(item.affixes.filter((line)=>line.regular&&line.perk).length,profile.regularAffixes,`${classId} ${slot} tier ${tier+1} perks`);
    assert.equal(item.aug?.length||0,profile.skillAugments,`${classId} ${slot} tier ${tier+1} augment`);
    if(item.slot==='trinket')assert.equal(Boolean(LEGENDARY[item.legendary]),true,`${classId} tier ${tier+1} trinket power`);
    if(['ring','necklace'].includes(slot)&&item.aug[0]?.sk)assert.ok(CLASS_SKILLS[classId].some((skill)=>skill.id===item.aug[0].sk),`${classId} augment target`);
  }
});

test('Enchanter offers one separate stat and never rerolls core or jewelry properties', () => {
  const item = rollItem(180, { slot:'necklace', equipmentTier:8, classId:'ranger', generic:true });
  const core = JSON.stringify(item.affixes);
  const augment = JSON.stringify(item.aug);
  assert.equal(addAffix(item), true);
  assert.equal(item.enchant.length, 1);
  assert.equal(addAffix(item), false, 'an item cannot exceed one Enchanter stat');
  assert.equal(JSON.stringify(item.affixes), core);
  assert.equal(rerollEnchanterStat(item), true);
  assert.equal(item.enchant.length, 1);
  assert.equal(JSON.stringify(item.affixes), core);
  assert.equal(JSON.stringify(item.aug), augment);
  const trinket = rollItem(180, { slot:'trinket', equipmentTier:8, classId:'ranger', generic:true });
  assert.equal(addAffix(trinket), false);
  assert.equal(rerollEnchanterStat(trinket), false);
});

test('newly eligible armor pieces accept budget-normalized Enchanter lines',()=>{
  const initial=Math.random;
  try {
    Math.random=()=>.371;
    for(const slot of ['shoulders','bracers','hands','belt','feet']) {
      const item=rollItem(180,{slot,equipmentTier:8,generic:true});
      assert.equal(addAffix(item),true,`${slot} can receive its first Enchanter stat`);
      const line=item.enchant[0];
      assert.equal(line.v,affixValue(AFFIX_BY_STAT[line.s],item.ilvl,item.equipmentTier,.371,ENCHANTER_STAT_VALUE_MULTIPLIER));
      assert.equal(rerollEnchanterStat(item),true);
      assert.equal(item.enchant.length,1);
      assert.equal(item.affixes.filter(entry=>entry.core&&!entry.implicit).length,equipmentProfile(slot,8).coreStats);
    }
  }finally{Math.random=initial;}
});

test('equipment artwork identifiers persist and expose registry facets without eager loading', () => {
  const id = 'equipment:shoulders:ranger:material-8:v12';
  const item = rollItem(90, { slot: 'shoulders', equipmentTier: 8, artId: id });
  item.upg = 5;
  item.enchant = [{ s: 'armorPct', v: 3 }];
  const parsed = parseEquipmentArtworkId(item.artId);
  assert.deepEqual(parsed, { category: 'shoulders', theme: 'ranger', materialGrade: 8, variant: 12 });
  assert.equal(item.artId, id);
  assert.equal(parseEquipmentArtworkId('equipment:trinket:sacred-relics:v9').theme, 'sacred-relics');
  assert.equal(parseEquipmentArtworkId('equipment:cloak:universal:material-2:v1').category, 'cloak');
  assert.deepEqual(parseEquipmentArtworkId('equipment:ring:tier-20:v1'), { category:'ring', theme:'universal', rarityTier:20, variant:1 });
  assert.deepEqual(parseEquipmentArtworkId('equipment:necklace:material-9:v1'), { category:'necklace', theme:'universal', materialGrade:9, variant:1 });
  assert.equal(parseEquipmentArtworkId('equipment:unknown'), null);
});

test('every standard and deferred equipment category has a valid registry facet and functional fallback renderer', () => {
  const slots = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring','trinket','classRelic'];
  for (const slot of slots) {
    const item = rollItem(200, { slot, equipmentTier:slot==='trinket'||slot==='classRelic'?8:4, generic:true, classId:'ranger', relicClassId:'ranger' });
    const fallback = equipmentArtworkFallback(item.artId);
    assert.ok(fallback, `${slot} art ID is understood by the centralized registry`);
    assert.ok(['slot-art','ring-band','necklace-pendant','trinket-medallion','class-catalog-art'].includes(fallback.renderer), `${slot} has a renderer fallback`);
  }
});

test('the paper doll exposes the approved 19-slot order with one inert hole', () => {
  assert.deepEqual(EQUIPMENT_SLOT_GRID, ['shoulders','head',null,'necklace','weapon','body','offhand','ring1','bracers','belt','cloak','ring2','hands','legs','trinket1','ring3','classRelic','feet','trinket2','ring4']);
  assert.deepEqual(SLOTS, EQUIPMENT_SLOT_GRID.filter(Boolean));
  assert.equal(SLOTS.length, 19);
  assert.equal(new Set(SLOTS).size, 19);
});

test('all released equipment artwork is registered and remains lazy-loadable', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../../assets/equipment/artwork-manifest.json', import.meta.url), 'utf8'));
  assert.ok(manifest.assets.length >= 1098, 'the registry includes every completed coverage icon');
  assert.equal(manifest.assets.filter((entry) => entry.id.startsWith('equipment:ring:')).length, 20);
  assert.equal(manifest.assets.filter((entry) => entry.id.startsWith('equipment:necklace:')).length, 18);
  const registered = registeredEquipmentArtworkIds();
  assert.equal(registered.length, manifest.assets.length);
  for (const entry of manifest.assets) {
    assert.ok(registered.includes(entry.id), `${entry.id} is registered`);
    assert.ok(fs.existsSync(path.resolve(process.cwd(), entry.path)), `${entry.path} ships`);
  }
  const cache = equipmentArtworkCacheStats();
  assert.equal(cache.cached, 0, 'registering a manifest does not eagerly load artwork');
  assert.equal(cache.limit, 48);
});

test('released ring and necklace PNGs contain centered RGBA artwork with transparent edge clearance', () => {
  const manifest=JSON.parse(fs.readFileSync(new URL('../../assets/equipment/artwork-manifest.json',import.meta.url),'utf8'));
  for(const record of manifest.assets){
    const image=inspectRgbaPng(path.resolve(process.cwd(),record.path));
    assert.deepEqual([image.width,image.height],record.dimensions,record.id);
    assert.ok(image.edgeClearance>=6,`${record.id} has ${image.edgeClearance}px transparent clearance`);
    const [left,top,right,bottom]=image.bounds;
    assert.ok(Math.abs((left+right)/2-image.width/2)<=8,`${record.id} is centered horizontally`);
    assert.ok(Math.abs((top+bottom)/2-image.height/2)<=8,`${record.id} is centered vertically`);
  }
});

test('each legendary power has a distinct name and tooltip-ready affected and stacking guidance', () => {
  const entries = Object.entries(LEGENDARY);
  assert.ok(entries.length >= 20);
  assert.equal(new Set(entries.map(([, power]) => power.name)).size, entries.length);
  for (const [id, power] of entries) {
    assert.ok(power.name && power.desc && power.affected && power.stacking, `${id} needs an identity, effect, target and stacking rule`);
    assert.ok(legendaryDesc({ legendary: id, ilvl: 100, equipmentTier: 10 }).length > 0);
  }
});

test('Class Relic catalogue covers all class abilities while every Trinket effect stays universal', () => {
  const classIds = Object.keys(CLASSES);
  assert.equal(classIds.length, 19);
  for (const classId of classIds) {
    assert.ok(CLASS_RELIC_TYPES[classId]);
    assert.ok(CLASS_RELIC_ABILITIES[classId].length > 0);
    for (const skill of CLASS_RELIC_ABILITIES[classId]) {
      const effects = Object.entries(CLASS_RELIC_EFFECTS).filter(([, effect]) => effect.classId === classId && effect.abilityId === skill.id);
      assert.ok(effects.length >= 1);
      assert.ok(effects.every(([, effect]) => effect.category === 'classRelic' && effect.affected && effect.stacking));
    }
    const weights = legendaryPowerWeights(classId);
    assert.ok(Object.keys(weights).every((id) => LEGENDARY[id]?.category === 'universal'));
  }
  assert.ok(Object.keys(CLASS_RELIC_EFFECTS).length >= Object.values(CLASS_RELIC_ABILITIES).flat().length);
  assert.ok(Object.values(LEGENDARY).filter((power) => power.category === 'universal').length >= 60);
});

test('Trinket thematic weights are slight, universal and never zero', () => {
  const weights = legendaryPowerWeights('paladin');
  assert.equal(weights.holy_judgment, 1.25);
  assert.equal(weights.ember_bond, 1);
  assert.equal(weights.vital_reserve, 1.1);
  assert.ok(Object.values(weights).every((weight) => weight > 0));
  assert.ok(Object.keys(legendaryPowerWeights(null)).every((id) => LEGENDARY[id]?.category === 'universal'));
});

test('Tier 20 reaches the approved fully equipped property totals', () => {
  const standard = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','legs','feet'];
  const items = standard.map((slot) => rollItem(500, { slot, equipmentTier:19, generic:true }));
  items.push(rollItem(500, { slot:'cloak', equipmentTier:19, generic:true }));
  for (let i=0;i<5;i++) items.push(rollItem(500, { slot:i===0?'necklace':'ring', equipmentTier:19, generic:true }));
  items.push(rollItem(500, { slot:'trinket', equipmentTier:19, generic:true }), rollItem(500, { slot:'trinket', equipmentTier:19, generic:true }));
  items.push(rollItem(500, { slot:'classRelic', equipmentTier:19, classId:'paladin', relicClassId:'paladin' }));
  assert.equal(items.length, 19);
  assert.equal(items.reduce((sum,item)=>sum+item.affixes.filter((line)=>line.core && !line.implicit).length,0),28);
  assert.equal(items.reduce((sum,item)=>sum+item.affixes.filter((line)=>line.regular && line.perk).length,0),34);
  assert.equal(items.filter((item)=>item.slot==='trinket').length,2);
  assert.equal(items.reduce((sum,item)=>sum+(item.slot==='trinket'?0:item.aug?.length||0),0),5);
  assert.equal(items.reduce((sum,item)=>sum+item.maxSockets,0),88);
  assert.ok(items.filter((item)=>item.slot==='trinket').every((item)=>item.affixes.length===0&&item.sockets===0&&(item.aug?.length||0)===0));
  for (const item of items) if (equipmentProfile(item.slot,19).enchanterStats) item.enchant=[{s:'armorPct',v:1}];
  assert.equal(items.reduce((sum,item)=>sum+(item.enchant?.length||0),0),16);
});

test('full-loadout totals exactly match each finalized tier row', () => {
  const slots=['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring','ring','ring','ring','trinket','trinket','classRelic'];
  const expectedPerks=[0,0,0,0,0,0,10,10,10,10,10,10,10,10,10,26,26,26,34,34];
  const expectedSockets=[11,21,36,36,51,51,65,65,65,67,68,71,71,73,78,82,85,88,88,88];
  for(let tier=0;tier<20;tier++){
    const profiles=slots.map(slot=>equipmentProfile(slot,tier));
    assert.equal(profiles.reduce((n,p)=>n+p.coreStats,0),28,`tier ${tier+1} natural cores`);
    assert.equal(profiles.reduce((n,p)=>n+p.coreStatBudget,0),22,`tier ${tier+1} normalized core budget`);
    assert.equal(profiles.reduce((n,p)=>n+p.regularAffixes,0),expectedPerks[tier],`tier ${tier+1} perks`);
    assert.equal(profiles.reduce((n,p)=>n+p.socketCapacity,0),expectedSockets[tier],`tier ${tier+1} socket capacity`);
    assert.equal(profiles.reduce((n,p)=>n+p.legendaryPowers,0),tier<4?0:3,`tier ${tier+1} legendary powers`);
    assert.equal(profiles.reduce((n,p)=>n+p.skillAugments,0),5,`tier ${tier+1} augments`);
    assert.equal(profiles.reduce((n,p)=>n+p.enchanterStats,0),16,`tier ${tier+1} enchanter slots`);
  }
});

test('stat allocations add variety without increasing category budgets and enchantment coverage is complete', () => {
  const expected={weapon:2,offhand:2,head:2,shoulders:2,body:3,bracers:2,hands:2,belt:2,cloak:1,legs:2,feet:2,necklace:2,ring:1,trinket:0,classRelic:0};
  assert.deepEqual(EQUIPMENT_CORE_STATS,expected);
  assert.deepEqual(EQUIPMENT_CORE_STAT_BUDGET,{weapon:2,offhand:2,head:2,shoulders:1,body:2,bracers:1,hands:1,belt:1,cloak:1,legs:2,feet:1,necklace:2,ring:1,trinket:0,classRelic:0});
  for(const slot of Object.keys(expected)) for(let tier=0;tier<20;tier++) {
    const profile=equipmentProfile(slot,tier);
    assert.equal(profile.coreStats,expected[slot]);
    if(expected[slot]) assert.equal(profile.coreStatMultiplier*profile.coreStats,profile.coreStatBudget);
  }
  assert.deepEqual([...ENCHANTER_ELIGIBLE_SLOTS].sort(),['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring'].sort());
  assert.equal(ENCHANTER_STAT_VALUE_MULTIPLIER,11/16);
  assert.equal(equipmentProfile('trinket',19).enchanterStats,0);
  assert.equal(equipmentProfile('classRelic',19).enchanterStats,0);
});

test('natural sockets remain below capacity and socket upgrade costs rise at each step', () => {
  const count = 60000;
  let zero = 0, total = 0;
  for (let i=0;i<count;i++) {
    const item = rollItem(500, { slot:'body', equipmentTier:19, generic:true });
    assert.equal(item.maxSockets,8);
    assert.ok(item.sockets < item.maxSockets);
    total += item.sockets;
    if (!item.sockets) zero++;
  }
  assert.ok(Math.abs(zero/count - 0.739) < 0.012, `zero socket frequency ${(zero/count*100).toFixed(2)}%`);
  assert.ok(total/count > 0.56 && total/count < 0.68, `mean natural sockets ${(total/count).toFixed(3)}`);
  const item = { ilvl:100, equipmentTier:19, sockets:0 };
  const costs=[];
  for (let sockets=0;sockets<8;sockets++) { item.sockets=sockets; costs.push(socketCost(item)); }
  assert.ok(costs.every((value,index)=>index===0||value>costs[index-1]));
});

test('worn inherent armor coefficients yield roughly twelve percent more than the prior category values', () => {
  const previous = { head:0.6, shoulders:0.18, body:1.2, bracers:0.09, hands:0.4, belt:0.08, cloak:0.08, legs:0.8, feet:0.45 };
  const slots = Object.keys(previous), count = 20000;
  let actual=0, priorEstimate=0;
  for (let i=0;i<count;i++) for (const slot of slots) {
    const item=rollItem(100,{slot,equipmentTier:8,generic:true});
    actual += item.armor;
    priorEstimate += item.armor * previous[slot] / ARMORS[slot].armor;
  }
  const lift=actual/priorEstimate;
  assert.ok(lift>=1.10&&lift<=1.15,`simulated total inherent armor lift ${(lift*100-100).toFixed(2)}%`);
});
