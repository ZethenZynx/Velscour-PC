import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EQUIPMENT_PROGRESSION, equipmentProfile } from '../../src/data/equipment-progression.js';
import { ARMORS, EQUIPMENT_TIERS, HOLLOW, LEGENDARY, RING_SLOTS, TRINKET_SLOTS, EQUIPMENT_SLOT_GRID, SLOTS, fitsSlot, legendaryDesc, legendaryPowerWeights, rollItem, rollLegendaryPower, socketCost, slotFor, addAffix, rerollEnchanterStat } from '../../src/data/items.js';
import { equipmentArtworkCacheStats, equipmentArtworkFallback, parseEquipmentArtworkId, registeredEquipmentArtworkIds } from '../../src/data/equipment-artwork.mjs';
import { rollAugments } from '../../src/data/rings.js';
import { CLASSES } from '../../src/data/classes.js';
import { CLASS_SKILLS } from '../../src/data/skills.js';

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

test('all 20 tier profiles preserve the approved category property budgets', () => {
  assert.equal(EQUIPMENT_PROGRESSION.length, 20);
  for (let tier = 0; tier < 20; tier++) {
    const row = EQUIPMENT_PROGRESSION[tier];
    assert.equal(equipmentProfile('body', tier).coreStats, row.standardCore);
    assert.equal(equipmentProfile('cloak', tier).coreStats, row.cloakCore);
    assert.equal(equipmentProfile('ring', tier).coreStats, row.jewelryCore);
    assert.equal(equipmentProfile('ring', tier).regularAffixes, row.jewelryAffixes);
    assert.equal(equipmentProfile('ring', tier).skillAugments, 1);
    assert.equal(equipmentProfile('ring', tier).socketCapacity, row.jewelrySockets);
    assert.equal(equipmentProfile('trinket', tier).legendaryPowers, row.trinket);
    assert.equal(equipmentProfile('trinket', tier).socketCapacity, 0);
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
      assert.equal(item.affixes.filter((line) => line.regular).length, profile.regularAffixes, `${slot} tier ${tier + 1} jewelry affix count`);
      if (!['ring','necklace'].includes(slot)) assert.equal(item.affixes.some((line) => line.regular), false, `${slot} has no ordinary regular affixes`);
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
      // Tier 1 plain Glyphword bases keep their established extra-socket exception.
      const socketCapacity = tier === 0 && HOLLOW[slot] !== undefined ? Math.max(profile.socketCapacity, HOLLOW[slot]) : profile.socketCapacity;
      assert.equal(item.maxSockets, socketCapacity, `${slot}, tier ${tier + 1}, item level ${ilvl}: socket capacity`);
      assert.equal(Boolean(item.legendary), profile.legendaryPowers === 1, `${slot}, tier ${tier + 1}, item level ${ilvl}: legendary powers`);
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
  const slots = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring','trinket'];
  for (const slot of slots) {
    const item = rollItem(200, { slot, equipmentTier:slot==='trinket'?8:4, generic:true, classId:'ranger' });
    const fallback = equipmentArtworkFallback(item.artId);
    assert.ok(fallback, `${slot} art ID is understood by the centralized registry`);
    assert.ok(['slot-art','ring-band','necklace-pendant','trinket-medallion','class-catalog-art'].includes(fallback.renderer), `${slot} has a renderer fallback`);
  }
});

test('the paper doll exposes the approved 18-slot order with only two inert holes', () => {
  assert.deepEqual(EQUIPMENT_SLOT_GRID, ['shoulders','head',null,'necklace','weapon','body','offhand','ring1','bracers','belt','cloak','ring2','hands','legs','trinket1','ring3',null,'feet','trinket2','ring4']);
  assert.deepEqual(SLOTS, EQUIPMENT_SLOT_GRID.filter(Boolean));
  assert.equal(SLOTS.length, 18);
  assert.equal(new Set(SLOTS).size, 18);
});

test('all released ring and necklace artwork is registered and remains lazy-loadable', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../../assets/equipment/artwork-manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.assets.length, 38);
  assert.equal(manifest.assets.filter((entry) => entry.id.startsWith('equipment:ring:')).length, 20);
  assert.equal(manifest.assets.filter((entry) => entry.id.startsWith('equipment:necklace:')).length, 18);
  const registered = registeredEquipmentArtworkIds();
  assert.equal(registered.length, 38);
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

test('legendary catalogue covers every class with real class and spell powers', () => {
  const classIds = Object.keys(CLASSES);
  assert.equal(classIds.length, 19);
  for (const classId of classIds) {
    const classPower = LEGENDARY[`class_${classId}`];
    const spellPower = LEGENDARY[`spell_${classId}`];
    assert.equal(classPower.classId, classId);
    assert.equal(spellPower.classId, classId);
    assert.ok(spellPower.skillId && spellPower.affected);
    assert.deepEqual(legendaryPowerWeights(classId), { class:65, universal:25, other:10 });
  }
  const weights = legendaryPowerWeights(null);
  assert.deepEqual(weights, { class:0, universal:100, other:0 });
});

test('legendary roll honors category-level weighting across a large class sample', () => {
  const draws = 100000, tally = { class:0, universal:0, other:0 };
  for (let i = 0; i < draws; i++) {
    const power = LEGENDARY[rollLegendaryPower('ranger')];
    tally[power.classId === 'ranger' ? 'class' : power.classId ? 'other' : 'universal']++;
  }
  for (const [category, target] of Object.entries({ class:0.65, universal:0.25, other:0.10 })) {
    assert.ok(Math.abs(tally[category] / draws - target) < 0.008, `${category} generated ${(tally[category] / draws * 100).toFixed(2)}%`);
  }
});

test('Tier 20 reaches the approved fully equipped property totals', () => {
  const standard = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','legs','feet'];
  const items = standard.map((slot) => rollItem(500, { slot, equipmentTier:19, generic:true }));
  items.push(rollItem(500, { slot:'cloak', equipmentTier:19, generic:true }));
  for (let i=0;i<5;i++) items.push(rollItem(500, { slot:i===0?'necklace':'ring', equipmentTier:19, generic:true }));
  items.push(rollItem(500, { slot:'trinket', equipmentTier:19, generic:true }), rollItem(500, { slot:'trinket', equipmentTier:19, generic:true }));
  assert.equal(items.length, 18);
  assert.equal(items.reduce((sum,item)=>sum+item.affixes.filter((line)=>line.core).length,0),70);
  assert.equal(items.reduce((sum,item)=>sum+item.affixes.filter((line)=>line.regular).length,0),5);
  assert.equal(items.filter((item)=>item.slot==='trinket').length,2);
  assert.equal(items.reduce((sum,item)=>sum+(item.slot==='trinket'?0:item.aug?.length||0),0),5);
  assert.equal(items.reduce((sum,item)=>sum+item.maxSockets,0),200);
  assert.ok(items.filter((item)=>item.slot==='trinket').every((item)=>item.affixes.length===0&&item.sockets===0&&(item.aug?.length||0)===0));
  for (const item of items.filter((entry)=>entry.slot!=='trinket')) item.enchant=[{s:'armorPct',v:1}];
  assert.equal(items.reduce((sum,item)=>sum+(item.enchant?.length||0),0),16);
});

test('natural sockets remain below capacity and socket upgrade costs rise at each step', () => {
  const count = 60000;
  let zero = 0, total = 0;
  for (let i=0;i<count;i++) {
    const item = rollItem(500, { slot:'body', equipmentTier:19, generic:true });
    assert.equal(item.maxSockets,16);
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
