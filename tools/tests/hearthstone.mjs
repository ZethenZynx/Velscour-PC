// Run: node tools/tests/hearthstone.mjs
// Headless regression checks for async Act town entry and cached dungeon return.
import assert from 'node:assert/strict';

const storage = new Map();
globalThis.localStorage = { getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,String(v)), removeItem:k=>storage.delete(k), clear:()=>storage.clear() };
globalThis.window = globalThis;
globalThis.CustomEvent = class { constructor(type, detail) { this.type=type; this.detail=detail; } };
globalThis.dispatchEvent = () => true;
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = () => 0;
const element = (tag='div') => ({ tagName:tag.toUpperCase(), style:{setProperty(){},removeProperty(){}}, dataset:{}, children:[], classList:{add(){},remove(){},toggle(){},contains(){return false;}}, appendChild(c){this.children.push(c);return c;}, append(...c){this.children.push(...c);}, setAttribute(){}, removeAttribute(){}, addEventListener(){}, removeEventListener(){}, remove(){}, getBoundingClientRect(){return {left:0,top:0,width:32,height:32,right:32,bottom:32};}, getContext(){return {save(){},restore(){},clearRect(){},fillRect(){},beginPath(){},arc(){},fill(){},stroke(){},drawImage(){},createLinearGradient(){return {addColorStop(){}};}};} });
globalThis.document = { body:element('body'), documentElement:element('html'), createElement:element, createTextNode:text=>({textContent:String(text)}), getElementById:()=>element(), querySelector:()=>null, querySelectorAll:()=>[], addEventListener(){}, dispatchEvent(){return true;} };
globalThis.Image = class { set src(_v){ if(this.onload) setTimeout(()=>this.onload(),0); } };

const { G } = await import('../../src/state.js');
const { UI } = await import('../../src/ui/ui.js');
const { HUD } = await import('../../src/ui/hud.js');
const { hearthTick, useHearth, hearthPortalActive, hearthOf, returnFromHearth, closeHearthPortals, findPortalPosition } = await import('../../src/game/hearth.js');
UI.log=()=>{}; HUD.setArea=()=>{}; G.ui=UI;
const map = { walkable:()=>true, circleFree:()=>true, findPath:()=>[[0,0],[1,1]], randomNear:(x,y)=>[x+2,y] };
const player = { x:12.5, y:14.5, dead:false, moving:false, path:null, moveTarget:null, attackTarget:null };
G.player=player;

let townCount=0, setWorldCount=0, prepared=null, warmed=null;
G.game={
  async enterTown(_login, options) { assert.equal(options.preserveHearthPortals,true); await Promise.resolve(); townCount++; G.world=this.nextTown; player.x=20;player.y=20;return true; },
  async prepareWorldForHearthReturn(world) { prepared=world;return true; },
  async warmArt() { warmed=G.world;return true; },
  setWorld(world, at) { setWorldCount++;G.world=world;[player.x,player.y]=at; },
  reconcileDungeonWorld() { return true; },
  autosave() {},
};

for (const [i,townId] of ['act1_town','act2_town','bellmourn','tessariel_keep'].entries()) {
  const dungeon={ kind:'dungeon', id:`dungeon-${i}`, depth:17+i, biome:{id:'catacombs',name:'Catacombs'}, map, portals:[], creatures:[player], loot:[{id:'kept-loot'}] };
  if (i===1) dungeon.endgameRun={startedAt:10,elapsedMs:900,limitMs:90000,complete:false};
  const town={kind:'town',townId,map,portals:[{x:5,y:5}],npcs:[],props:[],buildings:[]};
  G.char={hearth:1,depth:17,deepest:4,cleared:[],lastTown:townId}; G.world=dungeon;player.x=12.5;player.y=14.5;
  G.game.nextTown=town;
  assert.equal(useHearth(),true);
  hearthTick(1.7);
  assert.equal(useHearth(),false,`${townId}: duplicate activation is rejected during the asynchronous town handoff`);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(G.world,town,`${townId}: await town load before placing return portal`);
  assert.equal(hearthOf(),0);
  assert.equal(dungeon.portals.filter(p=>p.hearth).length,1);
  assert.equal(town.portals.filter(p=>p.hearth).length,1,`${townId}: one return portal`);
  assert.equal(G.hearthSuspendedWorld,dungeon,'renderer lifetime is tied to the suspended dungeon instance');
  assert.equal(G.char.depth,17,'Hearthstone does not advance the character depth');
  assert.equal(G.char.cleared.length,0,'Hearthstone does not mark a campaign floor complete');
  assert.equal(await returnFromHearth(),true);
  assert.equal(G.world,dungeon,'return restores original dungeon instance');
  assert.equal(player.x,12.5);assert.equal(player.y,14.5);
  assert.equal(prepared,dungeon,'renderer preparation receives original dungeon');
  assert.equal(warmed,dungeon,'assets warm only after restored world becomes active');
  assert.equal(dungeon.loot.length,1);
  assert.equal(dungeon.portals.some(p=>p.hearth),false);
  assert.equal(town.portals.some(p=>p.hearth),false);
  assert.equal(G.hearthSuspendedWorld,null,'renderer retention ends after a successful return');
  assert.equal(hearthPortalActive(),false);
}
assert.equal(townCount,4);
assert.equal(setWorldCount,4);

// A failed resource restore must preserve the town portal and cached dungeon for retry.
const dungeon={kind:'dungeon',depth:29,biome:{id:'catacombs'},map,portals:[],creatures:[player]};
const town={kind:'town',townId:'act2_town',map,portals:[],npcs:[]};
G.char={hearth:0,depth:29};G.world=dungeon;player.x=7;player.y=8;G.game.nextTown=town;
assert.equal(useHearth(),false,'empty Hearthstone cannot start a new channel');
G.char.hearth=1;assert.equal(useHearth(),true);hearthTick(1.7);await new Promise(resolve=>setImmediate(resolve));
G.game.prepareWorldForHearthReturn=async()=>{throw new Error('simulated renderer restore failure');};
const consoleError=console.error;console.error=()=>{};
assert.equal(await returnFromHearth(),false);
console.error=consoleError;
assert.equal(G.world,town);
assert.equal(hearthPortalActive(),true,'failed return keeps the portal active');
assert.equal(town.portals.filter(p=>p.hearth).length,1);
G.game.prepareWorldForHearthReturn=async(world)=>{prepared=world;return true;};
assert.equal(await returnFromHearth(),true,'a failed restoration can be retried through the same portal');
assert.equal(G.world,dungeon);
assert.equal(hearthPortalActive(),false,'successful retry consumes the portal only after restoration');

// Town entry failure restores the original world, charge, and town-selection
// state instead of leaving a partial town visit saved on the character.
const failedTownMap={walkable:()=>true,circleFree:()=>true,findPath:()=>null,randomNear:()=>[1,1]};
const failedTown={kind:'town',townId:'blocked-town',map:failedTownMap,portals:[],npcs:[],props:[],buildings:[]};
const failedDungeon={kind:'dungeon',depth:44,biome:{id:'catacombs'},map,portals:[],creatures:[player]};
G.char={hearth:1,depth:44,lastTown:'act3',townVisitCount:9,visitedAct2Town:true,visitedAct3Town:true};
G.world=failedDungeon;G.game.nextTown=failedTown;player.x=11;player.y=12;
G.game.enterTown=async()=>{G.world=failedTown;player.x=20;player.y=20;G.char.depth=76;G.char.lastTown='act4';G.char.townVisitCount=10;return true;};
const originalError=console.error;console.error=()=>{};
assert.equal(useHearth(),true);hearthTick(1.7);await new Promise(resolve=>setImmediate(resolve));
console.error=originalError;
assert.equal(G.world,failedDungeon,'a town with no reachable portal pad rolls back to the original dungeon');
assert.equal(G.char.hearth,1,'failed town entry restores Hearthstone charge');
assert.equal(G.char.depth,44);assert.equal(G.char.lastTown,'act3');assert.equal(G.char.townVisitCount,9,'failed town entry restores location bookkeeping');
assert.equal(hearthPortalActive(),false);assert.equal(G.hearthSuspendedWorld,null);
assert.equal(failedDungeon.portals.some(p=>p.hearth),false);assert.equal(failedTown.portals.some(p=>p.hearth),false);

const { game: liveGame } = await import('../../src/game/game.js');
const routeOriginals = {
  restore: liveGame.restoreContactTravelState, act2: liveGame.enterAct2Town,
  act3: liveGame.enterAct3Town, act4: liveGame.enterTessarielKeep,
};
try {
  liveGame.restoreContactTravelState=()=>false;
  for (const [act, method] of [[2,'enterAct2Town'],[3,'enterAct3Town'],[4,'enterTessarielKeep']]) {
    const c={ lastTown:`act${act}`, visitedAct2Town:act>=2, visitedAct3Town:act>=3, visitedAct4Town:act>=4, deepest:(act-1)*25 };
    G.char=c;
    let received;
    liveGame[method]=async (...args)=>{ received=method==='enterTessarielKeep'?args[0]:args[1];return true; };
    const transition=liveGame.enterTown(false,{preserveHearthPortals:true});
    assert.equal(typeof transition?.then,'function',`Act ${act} town transition is awaitable`);
    assert.equal(await transition,true);
    assert.equal(received?.preserveHearthPortals,true,`Act ${act} town route preserves the Hearthstone handoff`);
  }
} finally {
  liveGame.restoreContactTravelState=routeOriginals.restore;
  liveGame.enterAct2Town=routeOriginals.act2; liveGame.enterAct3Town=routeOriginals.act3; liveGame.enterTessarielKeep=routeOriginals.act4;
}
// Portal placement searches beyond obstructed town spawn tiles but only
// accepts a valid position connected to the player's actual standing point.
const portalMap={
  walkable:(x,y)=>x>=0&&y>=0&&x<30&&y<30,
  circleFree:(x,y)=>!(x<2&&y<2),
  findPath:(sx,sy,x,y)=>Math.hypot(x-sx,y-sy)<20?[[x,y]]:null,
};
const blockedTown={kind:'town',map:portalMap,portals:[],npcs:[],props:[],buildings:[]};
assert.deepEqual(findPortalPosition(blockedTown,{x:0.5,y:0.5}),[2.5,0.5], 'placement finds a clear reachable pad around blocked spawn tiles');
assert.equal(findPortalPosition({ ...blockedTown, map:{ ...portalMap, findPath:()=>null } },{x:10.5,y:10.5}),null,
  'placement does not return an unreachable portal pad');
console.log('hearthstone.mjs: ALL CHECKS PASSED');
