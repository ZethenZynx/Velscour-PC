import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { rollItem, tierOf } from '../../src/data/items.js';
import { depthLevel } from '../../src/data/depth.js';
import { chooseEndgameCompletionChestTier, dropEndgameCompletionRewards, endgameCompletionChestTierWeights } from '../../src/game/loot.js';
import { GroundItem } from '../../src/game/loot.js';
import { finalizeEndgameWorld, finishEndgameLootMagnetAccounting, recordEndgameLootAccounting, restoreEndgameLootSnapshot, serializeEndgameRun } from '../../src/game/endgame-run.js';

const oldChar=G.char, oldPlayer=G.player, oldWorld=G.world;
try {
  for (const progression of [
    { depth:101, unlocked:101, level:25 },
    { depth:180, unlocked:220, level:60 },
    { depth:500, unlocked:500, level:100 },
  ]) {
    const weights=endgameCompletionChestTierWeights(progression.depth,progression.unlocked,progression.level);
    const total=weights.reduce((sum,entry)=>sum+entry.probability,0);
    assert.ok(Math.abs(total-1)<1e-12,'available tier probabilities are normalized');
    const maximum=Math.min(tierOf(depthLevel(progression.depth)+2),
      tierOf(depthLevel(Math.min(progression.depth,progression.unlocked))+2),tierOf(progression.level));
    assert.equal(Math.max(...weights.map(entry=>entry.tier)),maximum,'reward tier does not exceed active-depth, unlocked-depth, or level eligibility');
    const expected=Object.fromEntries(weights.map(entry=>[entry.tier,entry.probability]));
    const samples=Object.fromEntries(weights.map(entry=>[entry.tier,0]));
    let state=0x5eed + progression.depth;
    const random=()=>{ state=(Math.imul(state,1664525)+1013904223)>>>0; return state/0x100000000; };
    for(let i=0;i<100_000;i++) {
      const tier=chooseEndgameCompletionChestTier(progression.depth,progression.unlocked,progression.level,random);
      assert.ok(Object.hasOwn(samples,tier),'sampled tier is in the eligible pool');
      samples[tier]++;
    }
    for(const [tier,count] of Object.entries(samples)) assert.ok(Math.abs(count/100_000-expected[tier])<0.006,`tier ${tier} distribution is within sampling tolerance`);
  }

  const full=endgameCompletionChestTierWeights(500,500,100);
  assert.ok(Math.abs(full.find(entry=>entry.tier===9)?.probability-0.5)<1e-12);
  assert.ok(Math.abs(full.find(entry=>entry.tier===8)?.probability-0.3)<1e-12);
  assert.ok(Math.abs(full.find(entry=>entry.tier===7)?.probability-0.15)<1e-12);
  assert.ok(Math.abs(full.filter(entry=>entry.tier<=6).reduce((n,e)=>n+e.probability,0)-0.05)<1e-12);
  const limited=endgameCompletionChestTierWeights(500,500,25);
  assert.equal(limited.length,3,'short progression tier lists normalize rather than discard probability');
  assert.ok(Math.abs(limited.reduce((n,e)=>n+e.probability,0)-1)<1e-12);
  assert.equal(Math.max(...endgameCompletionChestTierWeights(500,undefined,100).map(entry=>entry.tier)),
    tierOf(depthLevel(101)+2), 'missing legacy unlock data uses the entry-depth cap, not the current deep run');

  const explicitlyLowerTier=rollItem(100,{slot:'weapon',base:'sword',rarity:0,tier:4});
  assert.equal(explicitlyLowerTier.ilvl,100,'tier weighting leaves the normal item-level roll intact');
  assert.equal(explicitlyLowerTier.tier,4,'equipment material tier is independent of item level and rarity');
  assert.equal(explicitlyLowerTier.rarity,0,'tier selection does not alter rarity');
  assert.equal(JSON.parse(JSON.stringify(explicitlyLowerTier)).tier,4,'the selected equipment tier survives save serialization');

  G.char={level:100,endgameHighestUnlockedDepth:500};
  G.player={x:3,y:4,st:{magicFind:0,markCollector:0},gainXp(){}};
  const chestItems=[];
  const chestDepths=[];
  for(let i=0;i<40;i++) {
    const run={id:`tier-chest-${i}`,timed:true,rewardsGranted:false,depth:101+(i%3)*40};
    const world={kind:'dungeon',depth:run.depth,endgameRun:run,chests:[],portals:[],addLoot(loot){(this.loot ||= []).push(loot);}};
    world.relicMul=0;
    dropEndgameCompletionRewards(world,{bonusChestItems:1});
    assert.equal(world.endgameRun.completionChest.items.length,1,'each earned chest item is generated exactly once');
    chestItems.push(world.endgameRun.completionChest.items[0]);
    chestDepths.push(run.depth);
  }
  assert.ok(chestItems.every(item=>item.type==='gear'),'the weighted Completion Chest entries remain equipment');
  assert.ok(chestItems.every((item,index)=>item.tier<=tierOf(depthLevel(chestDepths[index])+2)),
    'replaying a lower depth cannot farm beyond that run depth material tier ceiling');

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
    stats:{skillsUsed:[],_enemyKinds:[],_enemyKindsDefeated:[],_deadPacks:[],_knownPacks:[]} });
  assert.equal(serialRun.lootMagnetAccounting.selected['gem:ruby'],1,'accounting persists in a run save');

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

console.log('Completion Chest tier weighting and dungeon-wide loot persistence/accounting regressions passed.');
