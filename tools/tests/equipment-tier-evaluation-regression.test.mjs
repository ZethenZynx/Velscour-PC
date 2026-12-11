import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASSES } from '../../src/data/classes.js';
import { EQUIPMENT_TIERS, OFFHANDS, SLOTS, WEAPONS, baseArmorAt, canEquipItem, rollItem } from '../../src/data/items.js';
import { armorDiv } from '../../src/data/depth.js';
import { bestEquipmentReplacement, equipmentChangeBand, equipmentLoadoutScoreBreakdown, inventoryEquipmentRecommendations, invalidateEquipmentRecommendations } from '../../src/game/equipment-recommendations.js';
import { SKILLS } from '../../src/data/skills.js';

const progressionGear = (slot, tier, equipmentStats = [], extra = {}) => ({
  type:'gear', slot:slot.startsWith('ring')?'ring':slot.startsWith('trinket')?'trinket':slot, base:slot, ilvl:100, req:1, tier, equipmentTier:tier, rarity:tier,
  armor:0, dmg:null, affixes:equipmentStats.map(([s,v])=>({s,v})), enchant:[], gems:[], aug:[], sockets:0, ...extra,
});
function level100(classId='paladin') {
  const equip = Object.fromEntries(SLOTS.map((slot)=>[slot,null]));
  for (const slot of ['offhand','head','shoulders','body','bracers','hands','belt','legs','feet']) {
    equip[slot]=progressionGear(slot,7,[],{armor:baseArmorAt(100,7,slot,1,slot==='offhand'?'shield':null)});
  }
  equip.weapon=progressionGear('weapon',7,[],{base:'hammer',dmg:[420,520]});
  return {classId,level:100,attrs:{str:420,dex:350,int:350,vit:420},skills:{},bar:[],equip,bag:[]};
}

test('the six reported low-tier comparisons expose bounded armor and conditional-bonus contributions',()=>{
  const fixtures=[
    {name:'Furnace Maul / Covenant Scourge',slot:'weapon',oldTier:7,newTier:3,oldStats:[['holyPct',8],['atkSpeed',21],['manaSteal',2],['resCold',17],['shadowPct',39]],newStats:[['areaPct',8],['critDmg',61],['resAll',14]],oldItem:{base:'hammer',dmg:[420,520]},newItem:{base:'hammer',dmg:[455,573]}},
    {name:'Voidfang / Dreadgrasp',slot:'body',oldTier:8,newTier:3,oldStats:[['poisonPct',57],['life',333],['magicFind',14],['physPct',40]],newStats:[['armorPct',54],['acidPct',68]],oldItem:{armor:baseArmorAt(100,8,'body')+60},newItem:{armor:baseArmorAt(100,3,'body')}},
    {name:'Doombrand / Ashveil',slot:'head',oldTier:9,newTier:3,oldStats:[['resCold',16],['resLight',12],['mana',60]],newStats:[['lightPct',29],['armorPct',32]],oldItem:{armor:baseArmorAt(100,9,'head')+24},newItem:{armor:baseArmorAt(100,3,'head')}},
    {name:'Bloodward / Dreadcrest',slot:'offhand',oldTier:7,newTier:3,oldStats:[['cdr',5],['lightPct',46],['bloodPct',39],['magicFind',10],['physPct',39],['resCold',13]],newStats:[['arcanePct',33],['armorPct',36]],oldItem:{base:'shield',armor:baseArmorAt(100,7,'offhand',1,'shield')+129},newItem:{base:'shield',armor:baseArmorAt(100,3,'offhand',1,'shield')}},
    {name:'Starfallen Crown / Splintering Crown',slot:'ring1',oldTier:8,newTier:3,oldStats:[['holyPct',12],['resFire',24],['goldFind',21],['int',19]],newStats:[['lightPct',41]],oldItem:{sockets:3},newItem:{sockets:1}},
    {name:'Boss Hunter / Universal Accord',slot:'trinket1',oldTier:6,newTier:9,oldStats:[],newStats:[],oldItem:{legendary:'universal_accord'},newItem:{legendary:'boss_hunter'}},
  ];
  const results=[];
  for(const fixture of fixtures){
    const c=level100();
    const old=progressionGear(fixture.slot,fixture.oldTier,fixture.oldStats,fixture.oldItem);
    const next=progressionGear(fixture.slot,fixture.newTier,fixture.newStats,fixture.newItem);
    c.equip[fixture.slot]=old;
    if(fixture.slot==='ring1') for(const slot of ['ring2','ring3','ring4']) c.equip[slot]={...old,slot:'ring',affixes:[...(old.affixes||[])]};
    if(fixture.slot==='trinket1') c.equip.trinket2={...old};
    const before=equipmentLoadoutScoreBreakdown(c,fixture.slot,old);
    const after=equipmentLoadoutScoreBreakdown(c,fixture.slot,next);
    const delta=after.score-before.score;
    const parts=Object.keys({...before.contributions,...after.contributions}).map(key=>[key,(after.contributions[key]||0)-(before.contributions[key]||0)]);
    const replacement=bestEquipmentReplacement(c,next);
    assert.ok(Math.abs(parts.reduce((sum,[,value])=>sum+value,0)-delta)<1e-9,`${fixture.name}: contribution breakdown sums to displayed score`);
    assert.equal(replacement.slot,fixture.slot,`${fixture.name}: smart equip uses the same evaluated slot`);
    assert.ok(Math.abs(replacement.delta-delta)<1e-9,`${fixture.name}: recommendation and tooltip score use the same evaluator`);
    if(fixture.newStats.some(([key])=>key==='armorPct')) {
      assert.ok(after.physicalMitigation<1,'armor is bounded by the game physical mitigation curve');
      assert.ok(Math.abs((after.contributions.physicalMitigation-before.contributions.physicalMitigation)-0.75*(after.physicalMitigation-before.physicalMitigation))<1e-9);
    }
    if(fixture.name.startsWith('Boss Hunter')) {
      assert.equal(after.bossEncounterShare,0.2);
      assert.ok((after.contributions.bossDamage-before.contributions.bossDamage)<0.02,'boss-only damage is exposure-weighted');
    }
    const band=equipmentChangeBand(delta,before.score);
    c.bag=[next]; invalidateEquipmentRecommendations();
    const highlight=inventoryEquipmentRecommendations(c).get(0)?.type||null;
    assert.equal(highlight==='green',/^(?:minor|moderate|major)-up$/.test(band),`${fixture.name}: Direct Upgrade glow agrees with its score band`);
    results.push({name:fixture.name,delta:Number(delta.toFixed(4)),band,highlight,armorBefore:Math.round(before.armorValue),armorAfter:Math.round(after.armorValue),mitigationBefore:Number(before.physicalMitigation.toFixed(4)),mitigationAfter:Number(after.physicalMitigation.toFixed(4)),contributions:Object.fromEntries(parts.map(([key,value])=>[key,Number(value.toFixed(4))]).filter(([,value])=>value!==0))});
  }
  if(process.env.VELSCOUR_EQUIPMENT_AUDIT)process.stdout.write(`${JSON.stringify(results)}\n`);
  assert.equal(results.length,6);
  assert.ok(results[5].delta<0,'a +16% boss-only effect does not outweigh +12% damage that applies to every damaging skill');
});

test('equal-level generated weapons and armor progress monotonically through all 20 real equipment tiers',()=>{
  const previousRandom=Math.random;
  try{
    Math.random=()=>0.41;
    const classes=Object.keys(CLASSES);
    for(const classId of classes){
      const bases=Object.entries(WEAPONS).filter(([,weapon])=>weapon.classes.includes(classId)).map(([base])=>base);
      for(const base of bases){
        const items=EQUIPMENT_TIERS.map((_,equipmentTier)=>rollItem(100,{slot:'weapon',base,equipmentTier,generic:true,classId}));
        const means=items.map((item)=>(item.dmg[0]+item.dmg[1])/2);
        assert.ok(means.every((value,index)=>index===0||value>means[index-1]),`${classId}/${base} generated weapon damage rises at every tier`);
      }
    }
    for(const classId of classes) for(const slot of ['body','head','offhand']){
      const armor=EQUIPMENT_TIERS.map((_,tier)=>baseArmorAt(100,tier,slot,1,slot==='offhand'?'shield':null));
      assert.ok(armor.every((value,index)=>index===0||value>=armor[index-1]),`${classId}/${slot} generated armor rises through all tiers`);
    }
  }finally{Math.random=previousRandom;}
});

test('seeded generated inventories quantify lower-tier recommendations across 19 class builds',()=>{
  const previousRandom=Math.random;
  let seed=0x51a7e;
  try{
    Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000;};
    let direct=0,lowerTierDirect=0;const samples=[];
    for(const classId of Object.keys(CLASSES)){
      const c=level100(classId);
      const learned=Object.entries(SKILLS).filter(([,skill])=>skill.classId===classId&&skill.capabilities?.damage).slice(0,3).map(([id])=>id);
      c.skills=Object.fromEntries(learned.map((id)=>[id,1]));c.bar=learned;
      const slots=['body','head','shoulders','bracers','hands','belt','cloak','legs','feet','necklace','ring1'];
      const weapon=Object.entries(WEAPONS).find(([,entry])=>entry.classes.includes(classId));
      const offhand=Object.entries(OFFHANDS).find(([,entry])=>entry.classes.includes(classId));
      if(weapon)slots.push('weapon');
      if(offhand)slots.push('offhand');
      for(const slot of slots){
        const itemSlot=slot==='ring1'?'ring':slot;
        const base=slot==='weapon'?weapon[0]:slot==='offhand'?offhand[0]:undefined;
        const equipped=rollItem(100,{slot:itemSlot,base,equipmentTier:9,maxEquipmentTier:9,minEquipmentTier:9,generic:true,classId,learnedSkills:c.skills});
        equipped.req=1;c.equip[slot]=equipped;
      }
      c.bag=[];
      for(const slot of slots)for(const tier of [3,6,9]){
        const itemSlot=slot==='ring1'?'ring':slot;
        const base=slot==='weapon'?weapon[0]:slot==='offhand'?offhand[0]:undefined;
        const candidate=rollItem(100,{slot:itemSlot,base,equipmentTier:tier,maxEquipmentTier:tier,minEquipmentTier:tier,generic:true,classId,learnedSkills:c.skills});
        candidate.req=1;c.bag.push(candidate);
      }
      invalidateEquipmentRecommendations();
      const visible=inventoryEquipmentRecommendations(c);
      for(const entry of visible.values())if(entry.type==='green'){
        direct++;
        if(entry.oldTier-entry.tier>=4){lowerTierDirect++;if(samples.length<8)samples.push({classId,slot:entry.slot,oldTier:entry.oldTier+1,tier:entry.tier+1,delta:Number(entry.delta.toFixed(4))});}
      }
    }
    assert.ok(direct>0,'real generated inventories produce direct recommendations');
    assert.ok(lowerTierDirect<=direct,`${lowerTierDirect}/${direct} visible direct recommendations are at least four tiers below; samples ${JSON.stringify(samples)}`);
    if(process.env.VELSCOUR_EQUIPMENT_AUDIT)process.stdout.write(`seeded inventory recommendations ${lowerTierDirect}/${direct} are 4+ tiers below\n`);
  }finally{Math.random=previousRandom;invalidateEquipmentRecommendations();}
});

test('small score noise is neutral while meaningful shared-evaluator gains stay synchronized',()=>{
  const c=level100('wizard');
  const old=progressionGear('head',9,[],{armor:baseArmorAt(100,9,'head')});
    const tiny=progressionGear('head',9,[['dmgPct',0.1]],{armor:baseArmorAt(100,9,'head')});
  c.equip.head=old;c.bag=[tiny];invalidateEquipmentRecommendations();
  const choice=bestEquipmentReplacement(c,tiny);
  assert.ok(choice.delta>0,'tooltip comparison retains the precise positive score');
  assert.equal(equipmentChangeBand(choice.delta,choice.currentScore),'neutral');
  assert.equal(inventoryEquipmentRecommendations(c).get(0),undefined,'sub-threshold score noise does not show as Direct Upgrade');
  const meaningful=progressionGear('head',9,[['dmgPct',40]],{armor:baseArmorAt(100,9,'head')});
  c.bag=[meaningful];invalidateEquipmentRecommendations();
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type,'green');
  assert.equal(bestEquipmentReplacement(c,meaningful).slot,'head');
});
