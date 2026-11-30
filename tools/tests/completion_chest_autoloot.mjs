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
} finally {
  Object.assign(G,previous);
}

console.log('Completion Chest auto-loot checks passed: enabled/disabled, rarity filters, full inventory, nearby release, and legacy saved rewards.');
