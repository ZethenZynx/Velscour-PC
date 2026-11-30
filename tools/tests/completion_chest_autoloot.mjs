import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { GroundItem, ensureEndgameCompletionChest } from '../../src/game/loot.js';

const previous = { world:G.world, player:G.player, char:G.char, settings:G.settings, game:G.game, ui:G.ui, touch:G.touch };
function openReward({ autoLoot, filter, canPickup = true, legacySuppression = false }) {
  const item = { uid:`chest-item-${Math.random()}`, type:'gear', slot:'weapon', rarity:3, tier:4, ilvl:80, affixes:[], sockets:0, gems:[] };
  const player = { x:10, y:10, dead:false, st:{}, lootTarget:null, pickup() { this.pickups++; return canPickup; }, pickups:0 };
  const world = {
    kind:'dungeon', time:1, player, portals:[], chests:[], loot:[],
    endgameRun:{ id:'autoloot-test', complete:true, completionChest:{ id:'autoloot-test:chest', x:15, y:15, count:1, opened:false, released:false, items:[item] } },
    addLoot(loot) { this.loot.push(loot); },
  };
  G.world=world; G.player=player; G.char={ lootFilter:filter }; G.settings={ autoLoot }; G.game=null; G.ui=null; G.touch=false;
  const chest=ensureEndgameCompletionChest(world);
  assert.equal(chest.use(),true,'the chest opens explicitly');
  assert.equal(chest.use(),false,'repeated interaction cannot create duplicate loot');
  assert.equal(world.loot.length,1,"opening registers one ground item through the world's normal loot entry point");
  const loot=world.loot[0];
  loot.z=0; loot.vz=0; loot.vx=0; loot.vy=0; loot.t=0.5;
  if (legacySuppression) loot.suppressAutoPickup=true;
  assert.ok(Math.hypot(loot.x-player.x,loot.y-player.y)<=0.55,'released loot remains inside normal auto-pickup reach');
  assert.equal(loot.endgameCompletionChestItem,true);
  assert.equal(loot.suppressAutoPickup,legacySuppression || undefined,'new chest drops are unsuppressed and old serialized flags remain identifiable');
  const remains=loot.update(0.1,world);
  return { player, loot, remains };
}

try {
  let result=openReward({autoLoot:true,filter:{on:false}});
  assert.equal(result.remains,false,'eligible gear is collected through normal GroundItem processing when auto-loot is enabled');
  assert.equal(result.player.pickups,1);

  result=openReward({autoLoot:false,filter:{on:false}});
  assert.equal(result.remains,true,'disabling auto-loot leaves the item on the ground');
  assert.equal(result.player.pickups,0);

  result=openReward({autoLoot:true,filter:{on:true,weapon:4,offhand:0,armor:0,ring:0,gems:0}});
  assert.equal(result.remains,true,'gear below the configured rarity threshold remains on the ground');
  assert.equal(result.player.pickups,0,'filtered gear never reaches inventory pickup');

  result=openReward({autoLoot:true,filter:{on:true,weapon:3,offhand:0,armor:0,ring:0,gems:0}});
  assert.equal(result.remains,false,'gear meeting the configured filter is collected');
  assert.equal(result.player.pickups,1);

  result=openReward({autoLoot:true,filter:{on:false},canPickup:false});
  assert.equal(result.remains,true,'inventory-capacity failure leaves the item accessible on the ground');
  assert.equal(result.player.pickups,1,'eligible loot attempts the standard capacity-checked pickup once');

  result=openReward({autoLoot:true,filter:{on:false},legacySuppression:true});
  assert.equal(result.remains,false,'legacy saved chest items with the old suppression flag use the shared item auto-loot path');

  for (const autoLoot of [true,false]) {
    const totalGold=12345, player={x:10,y:10,dead:false,st:{},lootTarget:null,pickups:0,collected:0,
      pickup(loot){assert.equal(loot.kind,'gold');this.pickups++;this.collected+=loot.amount;return true;}};
    const map={walkable(){return true;},circleFree(){return true;},findPath(sx,sy,ex,ey){return [[sx,sy],[ex,ey]];}};
    const world={kind:'dungeon',time:1,map,player,portals:[],chests:[],loot:[],addLoot(loot){this.loot.push(loot);},
      endgameRun:{id:`gold-autoloot-${autoLoot}`,completionChest:{id:`gold-autoloot-${autoLoot}:chest`,x:10.2,y:10.2,count:0,gold:totalGold,opened:false,released:false,items:[]}}};
    G.world=world;G.player=player;G.char={lootFilter:{on:false}};G.settings={autoLoot};G.touch=false;
    const chest=ensureEndgameCompletionChest(world);
    assert.equal(chest.use(),true,'gold chest opens manually with either item auto-loot setting');
    const piles=world.loot.filter((loot)=>loot.endgameCompletionChestGold);
    assert.ok(piles.length>=5&&piles.length<=10,'gold auto-loot path receives multiple individual piles');
    assert.equal(piles.reduce((sum,loot)=>sum+loot.amount,0),totalGold,'released pile total equals the chest receipt');
    for(const pile of piles){pile.z=0;pile.vz=0;pile.vx=0;pile.vy=0;pile.t=0.5;let remains=true;for(let tick=0;tick<3&&remains;tick++)remains=pile.update(0.1,world);assert.equal(remains,false,'eligible ground gold magnetizes and collects through standard pickup processing');}
    assert.equal(player.collected,totalGold,'standard pickup receives the exact gold reward');
    assert.equal(chest.use(),false,'gold cannot be released a second time');
  }
} finally {
  Object.assign(G,previous);
}

console.log('Completion Chest auto-loot checks passed: enabled/disabled item rules, filters, full inventory, legacy rewards, and exact gold-pile pickup.');
