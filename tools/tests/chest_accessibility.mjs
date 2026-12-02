import assert from 'node:assert/strict';
import { ensureAccessibleChest, chestPortalHitboxesSeparate, closerChestOrPortal, interactablePointerScore, selectInteractableByPointer } from '../../src/core/interactable-hit.js';
import { siegeLayout, SIEGE_VARIANTS, findNorthernSiegeChestSite } from '../../src/world/siege.js';
import { World } from '../../src/game/world.js';

function openMap() {
  const w = 48, h = 48, blocks = [];
  return {
    w, h, blocks, pathCalls:0,
    walkable(x,y) { return x >= 0.5 && y >= 0.5 && x < w - 0.5 && y < h - 0.5; },
    circleFree(x,y,r) { return this.walkable(x,y) && blocks.every((b) => Math.hypot(x-b.x,y-b.y) >= b.r+r); },
    findPath(sx,sy,gx,gy) { this.pathCalls++; return this.walkable(sx,sy) && this.circleFree(gx,gy,0.34) ? [[gx,gy]] : null; },
  };
}

// A portal sharing the proposed chest anchor causes a bounded nearby relocation;
// the chest identity, interaction, and reward payload remain untouched.
const map = openMap();
map.blocks.push({x:11,y:10,r:0.9});
const chest = { id:'reward-1', type:'chest', x:10,y:10, chestType:'completion', opened:false, reward:{gold:999}, use(){} };
const portal = { x:10,y:10,type:'exit',active:true,reach:1.6,use(){} };
let diagnostic = null;
const world = { map, startPos:[3,3], player:{x:3,y:3}, biome:{id:'test'}, environmentVariant:'test-variant',
  portals:[portal], chests:[chest], npcs:[],props:[],buildings:[], onChestPlacementDiagnostic:(type,details,category)=>{diagnostic={type,details,category};} };
const placement = ensureAccessibleChest(world,chest,{portalClearance:2.7});
assert.equal(placement.ok,true);
assert.equal(placement.moved,true);
assert.equal(chest.id,'reward-1');
assert.equal(chest.reward.gold,999);
assert.ok(map.walkable(chest.x,chest.y)&&map.circleFree(chest.x,chest.y,0.34));
assert.ok(Math.hypot(chest.x-portal.x,chest.y-portal.y)>=2.7);
assert.ok(chestPortalHitboxesSeparate(chest,portal));
assert.equal(diagnostic.type,'chest-placement-recovered');
assert.equal(diagnostic.details.intendedValidation.overlaps[0].kind,'portal');
assert.equal(diagnostic.details.finalValidation.walkable,true);
assert.equal(diagnostic.details.finalValidation.collisionFree,true);
assert.equal(diagnostic.details.finalValidation.reachable,true);

// Other reward interactables and chests get independent clearance; hidden and
// opened state is never rewritten by the placement routine.
world.chests.push({id:'reward-2',type:'chest',x:16,y:16,use(){}});
world.npcs.push({x:14,y:14,reach:1.6,use(){}});
const nearby={id:'reward-3',type:'chest',x:14,y:14,use(){},hidden:true};
world.chests.push(nearby);
const moved=ensureAccessibleChest(world,nearby,{ignoreChest:nearby,maxRadius:5});
assert.equal(moved.ok,true);
assert.equal(nearby.hidden,true);
assert.ok(Math.hypot(nearby.x-14,nearby.y-14)>1.95,'chest clears the interactable approach area');

// Normal pointer geometry lets the clicked sprite section choose between chest
// and portal. The upper portal remains clickable; the exposed lower chest does too.
const project=(x,y)=>[(x-y)*32,(x+y)*16];
const overlapChest={x:1,y:1}, overlapPortal={x:0,y:0,type:'exit',active:true};
assert.equal(closerChestOrPortal(overlapChest,overlapPortal,0,18,1,project),'chest');
assert.equal(closerChestOrPortal(overlapChest,overlapPortal,0,-5,1,project),'portal');
assert.ok(interactablePointerScore(overlapChest,'chest',0,18,1,project,()=>[0,0],[0,0]) <
  interactablePointerScore(overlapPortal,'portal',0,18,1,project,()=>[0,0],[0,0]),'the exposed chest area selects the chest by pointer position');
const npc={x:0.75,y:1,sbox:[-0.4,0.5,0.8,1.6]};
const npcCenter=project(0.2,1.05);
assert.ok(interactablePointerScore(npc,'npc',...npcCenter,1,project,project,[0.2,1.05]) <
  interactablePointerScore(overlapChest,'chest',...npcCenter,1,project,project,[0.2,1.05]),'the NPC center remains independently selectable when hit regions overlap');
const pointerChest={...overlapChest,type:'chest',chestType:'standard',use(){}};
const pointerPortal={...overlapPortal,use(){}};
assert.equal(selectInteractableByPointer([{object:pointerChest,kind:'chest'},{object:pointerPortal,kind:'portal'}],0,18,1,project,project,[1,1]),pointerChest,
  'normal mouse targeting selects the exposed chest portion');
assert.equal(selectInteractableByPointer([{object:pointerChest,kind:'chest'},{object:pointerPortal,kind:'portal'}],0,-5,1,project,project,[0,0]),pointerPortal,
  'normal mouse targeting still selects the portal portion');
const lockedExit={...pointerPortal,type:'exit',active:false};
assert.equal(selectInteractableByPointer([{object:pointerChest,kind:'chest'},{object:lockedExit,kind:'portal'}],0,18,1,project,project,[1,1]),pointerChest,
  'an inactive exit hitbox cannot steal a visible chest click');
assert.equal(selectInteractableByPointer([{object:pointerChest,kind:'chest'},{object:lockedExit,kind:'portal'}],0,-40,1,project,project,[0,0]),lockedExit,
  'the exposed locked portal remains independently selectable');
assert.equal(selectInteractableByPointer([{object:npc,kind:'npc'},{object:pointerChest,kind:'chest'}],...npcCenter,1,project,project,[0.2,1.05]),npc,
  'normal mouse targeting selects an NPC where its visible center overlaps chest bounds');

// Layout changes (including a portal added after chest generation) trigger one
// reconciliation; unchanged frames are no-ops and opened chests never move.
const delayedMap=openMap(), delayedChest={id:'late',type:'chest',x:8,y:8,chestType:'standard',use(){}};
const delayed=new World('dungeon',{map:delayedMap,biome:{id:'test'},startPos:[3,3],props:[],buildings:[],npcs:[],portals:[],chests:[delayedChest]});
assert.equal(delayed.reconcileChestAccessibility(),0);
delayed.portals.push({x:delayedChest.x,y:delayedChest.y,type:'town',active:true,use(){}});
delayed.time=0.5;
assert.equal(delayed.reconcileChestAccessibility(),1,'a later portal spawn relocates the chest');
const recovered=[delayedChest.x,delayedChest.y];
assert.equal(delayed.reconcileChestAccessibility(),0,'unchanged layout does not repeat placement scans');
delayed.time=1;
const pathsBeforeStablePoll=delayedMap.pathCalls;
assert.equal(delayed.reconcileChestAccessibility(),0,'the next scheduled layout check remains a no-op');
assert.equal(delayedMap.pathCalls,pathsBeforeStablePoll,'unchanged frames do not repeat pathfinding');
const perfStart=performance.now();
for(let frame=0;frame<1000;frame++){delayed.time+=1/60;delayed.reconcileChestAccessibility();}
const stableFramesMs=performance.now()-perfStart;
assert.equal(delayedMap.pathCalls,pathsBeforeStablePoll,'one thousand unchanged update checks run no path searches');
delayedChest.opened=true;
delayed.portals[0].x=recovered[0]; delayed.portals[0].y=recovered[1];
delayed.time+=0.5;
assert.equal(delayed.reconcileChestAccessibility(),0,'opened chests are not moved during recovery');

// A chest physically behind a currently closed progression gate is preserved;
// opening that gate changes the layout signature and revalidates accessibility.
const gatedMap=openMap(); let gateOpen=false;
gatedMap.doors=[{id:'story-gate',x:8,y:8,open:-1,locked:true}];
gatedMap.findPath=(sx,sy,gx,gy)=>gateOpen?[[sx,sy],[gx,gy]]:null;
const gatedChest={id:'gated',type:'chest',chestType:'standard',x:12,y:12,use(){}};
let gatedDiagnostic=null;
const gatedWorld=new World('dungeon',{map:gatedMap,biome:{id:'test'},startPos:[3,3],props:[],buildings:[],npcs:[],portals:[],chests:[gatedChest],
  onChestPlacementDiagnostic:(type,details)=>{gatedDiagnostic={type,details};}});
assert.equal(gatedWorld.reconcileChestAccessibility(),0);
assert.equal(gatedChest.x,12,'progression chest is not moved to the other side of its gate');
assert.equal(gatedDiagnostic.type,'chest-placement-deferred');
gateOpen=true; gatedMap.doors[0].open=1; gatedWorld.time=0.5;
assert.equal(gatedWorld.reconcileChestAccessibility(),0,'gate state change triggers a fresh reachability check');
assert.equal(gatedChest.x,12,'the reward remains in its intended room after the gate opens');

// No candidate is silently discarded when a malformed map offers no free cell.
const blockedMap=openMap();
blockedMap.walkable=()=>false; blockedMap.circleFree=()=>false; blockedMap.findPath=()=>null;
const mandatory={id:'mandatory',type:'chest',chestType:'completion',x:9,y:9,use(){},reward:{gold:7}};
const blockedWorld={map:blockedMap,startPos:[3,3],chests:[mandatory],portals:[],npcs:[],props:[],buildings:[],biome:{id:'blocked-test'}};
const unresolved=ensureAccessibleChest(blockedWorld,mandatory,{maxRadius:1,step:0.5});
assert.equal(unresolved.ok,false);
assert.equal(mandatory.placementUnresolved,true);
assert.equal(blockedWorld.chests[0],mandatory,'mandatory reward chest and contents remain retained for a later recovery');
assert.equal(mandatory.reward.gold,7);

// All five siege variants use their northern-most generated approach band for
// the first reward, away from the keep rampart, spawn anchors, and spawn lane.
for (const variant of SIEGE_VARIANTS) {
  const layout=siegeLayout(variant.id);
  const bands=variant.spawnBands || [[54,5,60,10],[5,54,10,60],[40,40,58,58]];
  for(let seed=0;seed<20;seed++){
    const spawnPoints=bands.map(([x0,y0,x1,y1],i)=>[
      x0+((seed*7+i*3)%Math.max(1,x1-x0+1))+0.5,
      y0+((seed*11+i*5)%Math.max(1,y1-y0+1))+0.5,
    ]);
    const northern=spawnPoints.slice().sort((a,b)=>(a[0]+a[1])-(b[0]+b[1])||a[1]-b[1]||b[0]-a[0])[0];
    const fakeMap={
      walkable:(x,y)=>x>=2&&y>=2&&x<62&&y<62,
      circleFree:(x,y,r)=>x>=2+r&&y>=2+r&&x<62-r&&y<62-r,
      findPath:(sx,sy,gx,gy)=>gx>=2&&gy>=2&&gx<62&&gy<62?[[gx,gy]]:null,
    };
    const site=findNorthernSiegeChestSite({map:fakeMap,layout,spawnPoints,terrainAt:()=>null,start:layout.keep.start,portal:layout.keep.portal});
    assert.ok(site,`${variant.id} seed ${seed}: northern field chest site exists`);
    assert.equal(layout.insideKeep(site.x,site.y),false,`${variant.id} seed ${seed}: outside the keep walls`);
    assert.ok(layout.outFrom(site.x,site.y)>=1,`${variant.id} seed ${seed}: enemy approach ground`);
    assert.ok(Math.hypot(site.x-northern[0],site.y-northern[1])<=4.5,`${variant.id} seed ${seed}: near the north-most approach band`);
    assert.ok(!spawnPoints.some((point)=>Math.hypot(site.x-point[0],site.y-point[1])<1.65),`${variant.id} seed ${seed}: spawn lanes remain clear`);
    assert.ok(fakeMap.findPath(...layout.keep.start,site.x,site.y,9000,.34),`${variant.id} seed ${seed}: player route exists`);
  }
}

console.log(`Chest placement, pointer selection, dynamic recovery and Endless Siege placement regressions passed; 1,000 unchanged layout checks: ${stableFramesMs.toFixed(2)} ms, 0 repeated path searches.`);
