import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { findReachableInteractableSpot } from '../../src/core/interactable-hit.js';
import { consumeHeresySanctumPortal, heresyOriginEntryLocation, heresyOriginReturnPosition, placeHeresyExitAtBoss } from '../../src/game/heresyportal.mjs';

const blocked = [{ x:8.5, y:9.5, r:0.35 }];
const map = {
  walkable(x,y) { return x >= 0 && y >= 0 && x < 20 && y < 20 && blocked.every((b)=>Math.hypot(x-b.x,y-b.y) >= b.r); },
  circleFree(x,y,r) { return this.walkable(x,y) && blocked.every((b)=>Math.hypot(x-b.x,y-b.y) >= b.r+r); },
  findPath(sx,sy,x,y) { return this.walkable(sx,sy) && this.walkable(x,y) ? [[sx,sy],[x,y]] : null; },
};
const origin={map,startPos:[2.5,2.5],player:{x:8.5,y:9.5},portals:[]};
const entry=heresyOriginEntryLocation(origin);
assert.deepEqual(entry,{x:8.5,y:9.5},'entry location is captured before the shared player moves into the challenge');
origin.player.x=15.5; origin.player.y=15.5;
const challengeState={returnLocation:entry,progression:{origin:{x:3,y:3}}};
const returned=heresyOriginReturnPosition(origin,challengeState,findReachableInteractableSpot);
assert.ok(returned,'a nearby reachable return location is resolved when the exact saved point is blocked');
assert.ok(map.walkable(...returned)&&map.circleFree(...returned,0.42),'the return location has walkable terrain and a clear player-sized footprint');
assert.ok(map.findPath(...origin.startPos,...returned,9000,0.38),'the return location is reachable from the original dungeon anchor');
assert.ok(Math.hypot(returned[0]-entry.x,returned[1]-entry.y)<=1,'fallback remains beside the recorded Sanctum entry point');

const exit={x:18.5,y:18.5,type:'exit',active:false};
const boss={x:8.5,y:9.5};
const bossPoint=placeHeresyExitAtBoss({map,startPos:origin.startPos},exit,boss,findReachableInteractableSpot);
assert.ok(bossPoint,'final boss completion resolves a reachable portal point');
assert.ok(map.walkable(...bossPoint)&&map.circleFree(...bossPoint,0.42),'the exit portal does not spawn inside collision or impassable terrain');
assert.ok(map.findPath(...origin.startPos,...bossPoint,9000,0.38),'the exit portal is reachable from the Sanctum entry');
assert.ok(Math.hypot(exit.x-boss.x,exit.y-boss.y)<=1,'the exit portal is placed at or immediately beside the boss defeat point');

const portal={active:true,use(){throw new Error('a consumed entry portal must not remain callable');},challengeWorld:{}};
origin.portals.push(portal);
assert.equal(consumeHeresySanctumPortal(origin,portal),true);
assert.equal(origin.portals.includes(portal),false,'consumed entry portal is removed from the origin world');
assert.equal(portal.active,false); assert.equal(portal.hidden,true); assert.equal(portal.consumed,true);
assert.equal(portal.challengeWorld,null,'consumption releases the cached challenge instance from the old portal');
assert.equal(portal.use(),false,'a stale reference cannot re-enter the encounter');

const source=await readFile(new URL('../../src/game/game.js',import.meta.url),'utf8');
const heresies=await readFile(new URL('../../src/game/heresies.js',import.meta.url),'utf8');
assert.match(source,/sanctumAttempts\[key\]\s*=\s*true[\s\S]*?enterHeresyChallenge\(origin, portal\.challengeWorld\)[\s\S]*?consumeHeresySanctumPortal\(origin, portal\)/,
  'single-use attempt is persisted before transition and the source portal is removed after entry');
assert.match(source,/kind === 'sanctum'\) placeHeresyExitAtBoss\(challenge, challengeExit, boss, findReachableInteractableSpot\)/,
  'only the Forbidden Sanctum exit moves to the final boss defeat location');
assert.match(source,/challenge\.heresyChallenge\.returnLocation = heresyOriginEntryLocation\(origin\)/,
  'Sanctum entry location is recorded before changing worlds');
assert.match(source,/const savedStart = Array\.isArray\(back\.startPos\)[\s\S]*?back\.startPos = savedStart/,
  'returning preserves the original dungeon generation anchor');
assert.match(source,/G\.world = world;[\s\S]*?rewards\.sanctumAttempts\?\.\[sanctumKey\][\s\S]*?consumeHeresySanctumPortal\(world, portal\)/,
  'setWorld strips consumed portal objects from restored dungeon instances before rendering');
assert.match(heresies,/sanctumClaims\?\.\[runKey\] \|\| c\.heresyRewards\.sanctumAttempts\?\.\[runKey\]/,
  'attempted Sanctums stay suppressed when a dungeon is restored or regenerated with the same run identity');
assert.match(heresies,/if \(sanctumAlreadyUsed\)[\s\S]*?portal\?\.type === 'heresy-sanctum'\) consumeHeresySanctumPortal\(world, portal\)/,
  'restored snapshots have any stale Sanctum portal presentation and interaction removed');
console.log('Forbidden Sanctum portal regressions passed: exact recorded return, safe boss-site exit placement, single-use consumption, and same-run reload suppression.');
