import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { G } from '../../src/state.js';
import { rollItem, tierOf } from '../../src/data/items.js';
import { depthLevel } from '../../src/data/depth.js';
import { completionChestPortalHitboxesSeparate, completionChestPosition, dropEndgameCompletionRewards, endgameCompletionChestCurrentTierChance, endgameCompletionChestLowerTierWeights, endgameCompletionChestMaxMaterialTier, endgameCompletionChestMaxEquipmentTier, endgameCompletionChestPlan, ensureEndgameCompletionChest } from '../../src/game/loot.js';
import { GroundItem } from '../../src/game/loot.js';
import { finalizeEndgameWorld, finishEndgameLootMagnetAccounting, recordEndgameLootAccounting, restoreEndgameLootSnapshot, serializeEndgameRun } from '../../src/game/endgame-run.js';

const oldChar=G.char, oldPlayer=G.player, oldWorld=G.world;
const simulationResults=[];
const completionUi = readFileSync(new URL('../../src/ui/ui.js', import.meta.url), 'utf8');
assert.match(completionUi,/chest-wide chance to include exactly one current-tier equipment item; it can never contain more than one/,
  'completion rewards explain chest items, gold, and the single current-tier limit');
assert.match(completionUi,/completionChestGold[\s\S]*in Completion Chest/,'completion summary identifies gold stored in the chest');
assert.match(completionUi,/Open your Completion Chest, then use the exit portal when ready\./);
assert.match(completionUi,/Use the exit portal when ready\./);
try {
  for (const progression of [
    { depth:101, level:100 }, { depth:184, level:100 }, { depth:500, level:100 }, { depth:184, level:50 },
  ]) {
    const expected=tierOf(Math.min(depthLevel(progression.depth)+2,progression.level));
    assert.equal(endgameCompletionChestMaxMaterialTier(progression.depth,progression.level),expected,
      'eligible material tier follows the completed depth item-level curve and character level cap');
  }
  assert.ok(endgameCompletionChestMaxMaterialTier(120,100) <= endgameCompletionChestMaxMaterialTier(500,100),
    'a lower-depth replay cannot produce a tier unavailable at that depth');
  assert.equal(endgameCompletionChestMaxMaterialTier(500,100),9,'actual material tier cap remains the item system maximum');
  assert.equal(endgameCompletionChestCurrentTierChance(0),0);
  for (let count=1;count<=10;count++) assert.ok(Math.abs(endgameCompletionChestCurrentTierChance(count)-count*0.1)<1e-12);
  const full=endgameCompletionChestLowerTierWeights(6,9);
  assert.deepEqual(full.map((entry)=>entry.category),['one-below','two-below','older']);
  assert.ok(Math.abs(full[0].probability-0.8)<1e-12);
  assert.ok(Math.abs(full[1].probability-0.16)<1e-12);
  assert.ok(Math.abs(full[2].probability-0.04)<1e-12);
  assert.deepEqual(endgameCompletionChestLowerTierWeights(6,1).flatMap((entry)=>entry.tiers),[0],
    'unavailable lower categories are removed and remaining weights normalize');
  assert.deepEqual(endgameCompletionChestLowerTierWeights(6,0),[],
    'tier zero has no lower equipment tier');

  // 100,000 complete chest plans for each supported reward count validate the
  // single chest-wide roll, exact quantity, one-current-tier cap and lower mix.
  for(let earned=1;earned<=10;earned++) {
    const n=100_000, currentTier=8, lowerCounts={ 'one-below':0, 'two-below':0, older:0 };
    let successful=0, maxCurrent=0, state=0x5eed + earned;
    const random=()=>{ state=(Math.imul(state,1664525)+1013904223)>>>0; return state/0x100000000; };
    for(let i=0;i<n;i++) {
      const plan=endgameCompletionChestPlan(earned,currentTier,random);
      assert.equal(plan.length,earned,'every plan preserves earned item quantity');
      const current=plan.filter((entry)=>entry.currentTier && entry.equipmentTier===currentTier).length;
      successful+=current>0?1:0; maxCurrent=Math.max(maxCurrent,current);
      assert.ok(current<=1,'no chest can contain more than one current-tier gear item');
      assert.ok(plan.every((entry)=>entry.equipmentTier==null || entry.equipmentTier<=currentTier),'no item exceeds completed-depth equipment-tier cap');
      for(const item of plan) if(item.category) lowerCounts[item.category]++;
    }
    const expectedChance=endgameCompletionChestCurrentTierChance(earned);
    assert.ok(Math.abs(successful/n-expectedChance)<0.006,`count ${earned}: chest-wide current-tier probability matches ${expectedChance}`);
    assert.equal(maxCurrent,1,'the observed chest-wide maximum is one current-tier item');
    const mix=endgameCompletionChestLowerTierWeights(earned,currentTier);
    const totalLower=Object.values(lowerCounts).reduce((a,b)=>a+b,0);
    for(const category of mix) assert.ok(Math.abs(lowerCounts[category.category]/totalLower-category.probability)<0.008,
      `count ${earned}: lower equipment ${category.category} matches normalized weight`);
    simulationResults.push({earned,observedCurrentPercent:+(successful/n*100).toFixed(2),expectedCurrentPercent:+(expectedChance*100).toFixed(2),
      observedLowerCategoryPercent:Object.fromEntries(mix.map((category)=>[category.category,+(lowerCounts[category.category]/totalLower*100).toFixed(2)])),maxCurrent});
  }
  const lowTierPlan=endgameCompletionChestPlan(6,0,()=>0.99);
  assert.equal(lowTierPlan.length,6,'early progression fallback preserves exact quantity');
  assert.ok(lowTierPlan.every((entry)=>entry.equipmentTier===null&&entry.fallback==='gem'),'no below-tier gear is fabricated below the first equipment tier');

  const explicitlyLowerTier=rollItem(100,{slot:'weapon',base:'sword',equipmentTier:0,tier:4});
  assert.equal(explicitlyLowerTier.ilvl,100,'tier weighting leaves the normal item-level roll intact');
  assert.equal(explicitlyLowerTier.tier,4,'equipment material tier is independent of item level and rarity');
    assert.equal(explicitlyLowerTier.rarity,0,'legacy serialized rarity mirrors equipment tier for compatibility');
    assert.equal(explicitlyLowerTier.equipmentTier,0,'the authoritative equipment tier is saved separately from material tier');
  assert.equal(JSON.parse(JSON.stringify(explicitlyLowerTier)).tier,4,'the selected equipment tier survives save serialization');

  G.char={level:100,endgameHighestUnlockedDepth:500};
  G.player={x:3,y:4,st:{magicFind:0,markCollector:0},gainXp(){}};
  const chestItems=[];
  for(let i=0;i<100;i++) {
    const run={id:`tier-chest-${i}`,timed:true,rewardsGranted:false,depth:101+(i%3)*40};
    const world={kind:'dungeon',depth:500,endgameRun:run,chests:[],portals:[{type:'exit',x:4,y:5}],addLoot(loot){(this.loot ||= []).push(loot);}};
    world.relicMul=0;
    dropEndgameCompletionRewards(world,{bonusChestItems:6});
    assert.equal(world.endgameRun.completionChest.items.length,6,'each earned chest item is generated exactly once');
    const materialCap=endgameCompletionChestMaxMaterialTier(run.depth, G.char.level);
    const equipmentCap=endgameCompletionChestMaxEquipmentTier(run.depth, G.char.level);
    assert.ok(world.endgameRun.completionChest.items.filter(item=>item.type==='gear').every(item=>item.tier<=materialCap),
      'material tier cap uses completed run depth even if current world depth is higher');
    assert.ok(world.endgameRun.completionChest.items.filter(item=>item.type==='gear').every(item=>item.equipmentTier<=equipmentCap),
      'equipment quality tier cap uses completed run depth even if current unlocked depth is higher');
    assert.ok(world.endgameRun.completionChest.items.filter(item=>item.type==='gear').filter(item=>item.equipmentTier===equipmentCap).length<=1,
      'actual chest rewards contain at most one current equipment-tier item');
    chestItems.push(...world.endgameRun.completionChest.items);
  }
  assert.ok(chestItems.every(item=>item && typeof item==='object'),'all planned rewards resolve to valid generated items');

  // Multiple procedural layouts: placement must be reachable, clear of the
  // exit interaction radius, and search around an obstructed preferred point.
  for(let seed=1;seed<=40;seed++) {
    const blocked=[{x:10,y:10,r:1.2},{x:12,y:9,r:0.8},{x:14.35,y:10,r:1.25}];
    const map={
      walkable(x,y){return x>=0&&y>=0&&x<30&&y<30;},
      circleFree(x,y,r){return this.walkable(x,y)&&blocked.every((o)=>Math.hypot(x-o.x,y-o.y)>=o.r+r);},
      findPath(sx,sy,ex,ey){return this.walkable(sx,sy)&&this.walkable(ex,ey)?[[sx,sy],[ex,ey]]:null;},
    };
    const player={x:9+(seed%3)*0.1,y:10};
    const world={map,player,portals:[{type:'exit',x:10,y:10}],chests:[]};
    const oldRandom=Math.random;
    let point;
    try { Math.random=()=>0; point=completionChestPosition(world,player); }
    finally { Math.random=oldRandom; }
    assert.ok(map.walkable(...point)&&map.circleFree(...point,0.32),'completion chest uses walkable, collision-free ground');
    assert.ok(Math.hypot(point[0]-10,point[1]-10)>=2.7,'chest is separated from portal footprint');
    assert.ok(completionChestPortalHitboxesSeparate(point,world.portals[0]),'chest and exit screen-space click bounds do not overlap');
    assert.ok(Math.hypot(point[0]-10,point[1]-10)<6,'chest remains close to the exit');
  }
  const legacyMap={
    walkable(x,y){return x>=0&&y>=0&&x<30&&y<30;},
    circleFree(x,y,r){return this.walkable(x,y,r);},
    findPath(sx,sy,ex,ey){return this.walkable(sx,sy)&&this.walkable(ex,ey)?[[sx,sy],[ex,ey]]:null;},
  };
  const legacyChest={completionChestId:'legacy:chest',x:10,y:10,opened:false};
  const legacyItems=[
    {type:'gear',uid:'keep-current',rarity:4,tier:9,ilvl:100},
    {type:'gear',uid:'downgrade-current',rarity:4,tier:9,ilvl:100},
    {type:'gear',uid:'downgrade-overcap',rarity:10,tier:10,ilvl:100},
    {type:'gear',uid:'keep-lower',rarity:3,tier:8,ilvl:100},
  ];
  const legacyWorld={map:legacyMap,player:{x:9,y:10},portals:[{type:'exit',x:10,y:10}],chests:[legacyChest],
    depth:500,endgameRun:{id:'legacy-run',depth:101,completionChest:{id:'legacy:chest',x:10,y:10,count:4,opened:false,released:false,items:legacyItems}}};
  assert.equal(ensureEndgameCompletionChest(legacyWorld),legacyChest,'legacy chest instance is reused');
  assert.notDeepEqual([legacyChest.x,legacyChest.y],[10,10],'a saved chest overlapping its exit is relocated');
  assert.ok(completionChestPortalHitboxesSeparate([legacyChest.x,legacyChest.y],legacyWorld.portals[0]));
  const migrated=legacyWorld.endgameRun.completionChest.items;
  assert.equal(migrated.length,4,'legacy tier normalization preserves earned quantity');
  const migratedEquipmentCap=endgameCompletionChestMaxEquipmentTier(legacyWorld.endgameRun.depth,G.char?.level);
  assert.equal(migrated.filter((item)=>item.type==='gear'&&item.equipmentTier===migratedEquipmentCap).length,1,'legacy chest is corrected to at most one current equipment-tier item');
  assert.ok(migrated.filter((item)=>item.type==='gear').every((item)=>item.equipmentTier<=migratedEquipmentCap),'legacy over-cap equipment tier is corrected');
  assert.equal(migrated.find((item)=>item.uid==='keep-current').ilvl,100,'legacy normalization preserves existing rolled stats');
  assert.equal(legacyWorld.endgameRun.completionChest.tierRulesVersion,2,'normalization is marked one-time');

  // All ground loot kinds and item subtypes survive the run snapshot, including
  // categories that were not listed by the old hard-coded serializer filter.
  const snapshotRun={id:'loot-roundtrip',lootSnapshotCaptured:true,lootSnapshot:[
    {x:1,y:2,z:0.4,vx:1.5,vy:-0.5,vz:3,kind:'jewel',amount:1,dropped:true},
    {x:2,y:3,kind:'item',item:{uid:'gem-1',type:'gem',gem:'ruby',tier:4,count:2,ilvl:61,affixes:[]}},
  ]};
  const restoreWorld={endgameRun:snapshotRun,loot:[],removeLoot(item){item._lootRemoved=true;},addLoot(item){this.loot.push(item);return item;}};
  assert.equal(restoreEndgameLootSnapshot(restoreWorld,(saved)=>new GroundItem(saved.x,saved.y,saved.kind,{
    item:saved.item,amount:saved.amount,z:saved.z,vx:saved.vx,vy:saved.vy,vz:saved.vz,dropped:!!saved.dropped,
  })),2);
  assert.equal(restoreWorld.loot[0].kind,'jewel');
  assert.equal(restoreWorld.loot[0].dropped,true,'player-dropped items retain their auto-pickup restriction on reload');
  assert.equal(restoreWorld.loot[0].z,0.4,'airborne loot retains its saved vertical position');
  assert.deepEqual(restoreWorld.loot[1].item,{uid:'gem-1',type:'gem',gem:'ruby',tier:4,count:2,ilvl:61,affixes:[]});

  const accountingRun={id:'magnet-account',lootMagnetAccounting:{started:true,selected:{'gear:weapon':1,'gem:ruby':1,gold:1},attracted:{},collected:{},deposited:{},remainingElsewhere:{},failedPickup:{}}};
  const accountingWorld={endgameRun:accountingRun,loot:[]};
  const collected={kind:'item',item:{type:'gear',slot:'weapon'},_endgameMagnetRunId:accountingRun.id};
  const deposited={kind:'item',item:{type:'gem',gem:'ruby'},_endgameMagnetRunId:accountingRun.id};
  const lostGold={kind:'gold',_endgameMagnetRunId:accountingRun.id,endgameDungeonMagnet:true};
  accountingWorld.loot=[deposited,lostGold];
  recordEndgameLootAccounting(accountingWorld,collected,'attracted');
  recordEndgameLootAccounting(accountingWorld,collected,'collected');
  recordEndgameLootAccounting(accountingWorld,deposited,'failed');
  recordEndgameLootAccounting(accountingWorld,deposited,'attracted');
  recordEndgameLootAccounting(accountingWorld,deposited,'deposited');
  recordEndgameLootAccounting(accountingWorld,lostGold,'attracted');
  finishEndgameLootMagnetAccounting(accountingWorld);
  assert.equal(accountingRun.lootMagnetAccounting.collected['gear:weapon'],1);
  assert.equal(accountingRun.lootMagnetAccounting.deposited['gem:ruby'],1);
  assert.equal(accountingRun.lootMagnetAccounting.failedPickup['gem:ruby'],1);
  assert.equal(accountingRun.lootMagnetAccounting.remainingElsewhere.gold,1);
  assert.equal(accountingRun.lootMagnetAccounting.unaccounted.gold||0,0);
  const serialRun=serializeEndgameRun({ ...accountingRun, depth:101, biome:'catacombs', forceIds:[], defeatedIds:[], bossIds:[], bossDefeatedIds:[], openedChestIds:[],
    completionChest:legacyWorld.endgameRun.completionChest,
    stats:{skillsUsed:[],_enemyKinds:[],_enemyKindsDefeated:[],_deadPacks:[],_knownPacks:[]} });
  assert.equal(serialRun.lootMagnetAccounting.selected['gem:ruby'],1,'accounting persists in a run save');
assert.equal(serialRun.completionChest.tierRulesVersion,2,'legacy tier normalization persists across save/reload');

  const oldSettings=G.settings; G.settings={...(G.settings||{}),autoLoot:true};
  const magnetRun={id:'all-ground-kinds',complete:true,lootMagnetAccounting:null};
  const lootWorld={kind:'dungeon',time:0,endgameRun:magnetRun,creatures:[],hazards:[],loot:[],movingLoot:new Set(),fadingLoot:new Set(),
    player:{x:0,y:0,dead:false,st:{},lootTarget:null,pickup(){return false;}},remove(){}};
  const originalItems=[
    new GroundItem(12,0,'gold',{amount:123}),
    new GroundItem(-14,1,'item',{item:{uid:'weapon-1',type:'gear',slot:'weapon',tier:8,ilvl:91,rarity:4,affixes:[{s:'str',v:25}],sockets:2,gems:[]}}),
    new GroundItem(8,-10,'item',{item:{uid:'gem-1',type:'gem',gem:'ruby',tier:6,count:3,ilvl:91}}),
    new GroundItem(-11,-8,'potion',{item:{kind:'hp',name:'Health Potion'}}),
    new GroundItem(18,5,'key'),
    new GroundItem(-19,3,'orb_hp'),
    new GroundItem(16,-8,'item',{item:{uid:'sigil-1',type:'gem',gem:'sigil',tier:3,count:1,ilvl:73}}),
    new GroundItem(-16,8,'item',{item:{uid:'craft-1',type:'sheet',tier:2,count:4,inked:false}}),
  ];
  const unopenedChestContents=new GroundItem(20,12,'item',{item:{uid:'chest-1',type:'gear',slot:'body',tier:9,ilvl:100,rarity:5},endgameCompletionChestItem:true,suppressAutoPickup:true});
  lootWorld.loot=[...originalItems,unopenedChestContents];
  for(const item of lootWorld.loot){item.z=0;item.vz=0;item.t=1;}
  finalizeEndgameWorld(lootWorld);
  assert.equal(magnetRun.lootMagnetAccounting.selected.gold,1);
  assert.equal(magnetRun.lootMagnetAccounting.selected['gear:weapon'],1);
  assert.equal(magnetRun.lootMagnetAccounting.selected['gem:ruby'],1);
  assert.equal(magnetRun.lootMagnetAccounting.selected['gem:sigil'],1);
  assert.equal(magnetRun.lootMagnetAccounting.selected['item:sheet'],1);
  assert.equal(unopenedChestContents.endgameDungeonMagnet,undefined,'unopened completion chest contents are excluded from the magnet');
  for(let frame=0;frame<40;frame++){
    lootWorld.time+=0.1;
    for(const item of originalItems) item.update(0.1,lootWorld);
  }
  finishEndgameLootMagnetAccounting(lootWorld);
  assert.equal(magnetRun.lootMagnetAccounting.finalized,true,'every selected category reaches a final collected/deposited destination');
  assert.deepEqual(magnetRun.lootMagnetAccounting.unaccounted,{},'large-category mix has zero unexplained loss or duplication');
  assert.equal(originalItems.every(item=>Math.hypot(item.x,item.y)<=0.46),true,'equipment, gold, gems, potion, key, orb and crafting material settle near the character');
  assert.equal(originalItems[1].item.uid,'weapon-1');
  assert.equal(originalItems[2].item.count,3,'gem stack identity and quantity remain intact');
  assert.equal(originalItems[6].item.gem,'sigil','sigil identity remains intact');
  assert.equal(lootWorld.loot.includes(originalItems[1]),true,'a failed full-inventory pickup leaves equipment accessible on the ground');
  lootWorld.player.pickup=()=>true;
  originalItems[1].update(0.1,lootWorld);
  assert.equal(magnetRun.lootMagnetAccounting.collected['gear:weapon'],1,'later legitimate pickup updates the accounting outcome');
  assert.equal(magnetRun.lootMagnetAccounting.deposited['gear:weapon']||0,0,'an item collected after deposit is not double-counted');
  G.settings=oldSettings;
} finally {
  G.char=oldChar; G.player=oldPlayer; G.world=oldWorld;
}

console.log('Completion Chest distribution simulations:',JSON.stringify(simulationResults));
console.log('Completion Chest tier weighting and dungeon-wide loot persistence/accounting regressions passed.');
