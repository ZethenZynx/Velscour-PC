// Seeded full-clear estimate for the Depth's Edge Caverns equipment-only tuning.
import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { BIOME_BY_ID } from '../../src/data/biomes.js';
import { generateCaverns, CAVE_VARIANTS } from '../../src/world/caverns.js';
import { dropChest, dropLoot } from '../../src/game/loot.js';

const oldRandom = Math.random;
const saved = { char:G.char, player:G.player, world:G.world };
const storage = new Map();
globalThis.localStorage = { getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,String(v)), removeItem:k=>storage.delete(k), get length(){return storage.size;}, key:i=>[...storage.keys()][i]??null };
const char = { level:50, depth:40, deepest:40, classId:'paladin', bag:[], sigils:{}, relicCodex:{} };
G.char = char;
G.player = { char, hp:1000, maxHp:1000, st:{ magicFind:0, goldFind:0, markGold:0, markCollector:0, markSigilChance:0, markGemChance:0, markAbundance:0, markBreachRewards:0, drops:0, legendary:{} } };
function randomFor(seed) { let s=seed>>>0; return ()=>((s=(s*1664525+1013904223)>>>0)/0x100000000); }
function fullClear(depth, seed, variant) {
  const gen=generateCaverns(depth,BIOME_BY_ID.depths_edge,seed,variant), ranks=[];
  for(const pack of gen.spawns) for(let n=0;n<pack.n;n++) ranks.push(pack.rank);
  // Lake emergence, three representative ambush waves, and the summit add pack.
  const lakeCount=3+Math.min(4,Math.floor(depth/20));
  for(let n=0;n<lakeCount;n++) ranks.push(n===0?'champion':'normal');
  for(let wave=0;wave<3;wave++) for(let n=0;n<3+Math.min(3,Math.floor(depth/30));n++) ranks.push('normal');
  const baseBossAdds=2+Math.min(4,Math.floor(depth/25));
  return { ranks, bossAdds:baseBossAdds, chests:gen.chests.length+2 };
}
function gear(drop){return drop.kind==='item'&&drop.item?.type==='gear';}
function clear(seed,scenario,patched) {
  Math.random=randomFor(seed);
  const world={kind:'dungeon',depth:40,biome:{id:patched?'depths_edge':'sea_of_sand'},loot:[],addLoot(item){this.loot.push(item);}}; G.world=world;
  for(const rank of scenario.ranks) dropLoot(world,{rank,level:40,x:20,y:20});
  const bosses=patched?1:(Math.random()<0.45?1:Math.random()<0.64?2:3);
  for(let i=0;i<bosses;i++) {
    const boss={rank:'boss',level:40,x:20,y:20,isRaid:true};
    dropLoot(world,boss);
    dropLoot(world,boss);
    dropLoot(world,boss);
    for(let n=0;n<scenario.bossAdds+i*2;n++) dropLoot(world,{rank:i&&n===0?'champion':'normal',level:40,x:20,y:20});
  }
  for(let n=0;n<scenario.chests;n++) dropChest(world,{x:20,y:20,opened:false},40);
  return world.loot.filter(gear).length;
}
try {
  const scenarios=Array.from({length:36},(_,i)=>fullClear(40,7919*(i+1),i%CAVE_VARIANTS.length));
  let before=0,after=0; const runs=240;
  for(let i=1;i<=runs;i++){const scenario=scenarios[(i-1)%scenarios.length],seed=i*104729;before+=clear(seed,scenario,false);after+=clear(seed,scenario,true);}
  const a=before/runs,b=after/runs,reduction=(1-b/a)*100;
  console.log(`Depth's Edge equipment probe: ${a.toFixed(2)} before, ${b.toFixed(2)} after (${reduction.toFixed(1)}%).`);
  assert.ok(a>0&&b>0,'Caverns full clears continue to award equipment');
  assert.ok(reduction>=40&&reduction<=60,`equipment reduction ${reduction.toFixed(1)}% remains near target`);
  console.log(`Depth's Edge equipment per full clear: ${a.toFixed(2)} before, ${b.toFixed(2)} after (${reduction.toFixed(1)}% reduction; ${runs} seeded clears, all ${CAVE_VARIANTS.length} variants).`);
} finally { Math.random=oldRandom; G.char=saved.char; G.player=saved.player; G.world=saved.world; }
