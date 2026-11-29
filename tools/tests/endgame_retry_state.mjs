import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEndgameRun, endgameRunResumeCandidate, serializeEndgameRun, claimEndgameRun, advanceTimedEndgameProgression } from '../../src/game/endgame-run.js';

function world(seed = 0, biome = 'catacombs') {
  const force = { team:'enemy', rank:'normal', arch:'retry-test-force', name:'Retry Test Force', x:2, y:2, maxHp:100, hp:100 };
  const boss = { team:'enemy', rank:'boss', arch:'retry-test-boss', name:'Retry Test Guardian', x:4, y:4, maxHp:500, hp:500 };
  return { kind:'dungeon', depth:102, biome:{id:biome}, environmentTrapSeed:seed, creatures:[force,boss], boss, portals:[{type:'exit',active:false}], force, startPos:[1,1] };
}

const firstWorld=world(0), first=createEndgameRun(firstWorld,{now:1000});
first.startedAt=100; first.lastTickAt=100; first.elapsedMs=250_000;
first.expired=true; first.forcesDefeated=first.requiredForceKills; first.defeatedIds.push(first.forceIds[0]);
first.complete=true; first.result={timed:false,awards:[{id:'unranked'}]}; first.rewardsGranted=false;
firstWorld.endgameCompletionApplied=true;
firstWorld.portals[0].active=true;
const failedSave={version:1,depth:first.depth,biome:first.biome,layoutSeed:0,state:serializeEndgameRun(first)};

assert.equal(endgameRunResumeCandidate(failedSave,102,'catacombs'),null,'completed expired attempts are receipts, not resumable instances');
assert.equal(endgameRunResumeCandidate(failedSave,103,'catacombs'),null,'a different depth cannot resume the old instance');
assert.equal(endgameRunResumeCandidate(failedSave,102,'abyss'),null,'a different environment cannot resume the old instance');

const secondWorld=world(99), second=createEndgameRun(secondWorld,{now:1000});
assert.notEqual(second.id,first.id,'same-depth attempts receive distinct run IDs');
assert.equal(second.complete,false); assert.equal(second.expired,false); assert.equal(second.elapsedMs,0);
assert.equal(second.startedAt,0,'timer waits for control handoff'); assert.equal(second.forcesDefeated,0);
assert.equal(second.bossDefeated,0); assert.equal(second.bossActivated,false);
assert.equal(second.stats.deaths,0); assert.equal(second.result,null); assert.equal(second.rewardsGranted,false);
assert.deepEqual(second.result?.awards || [],[],'the fresh attempt has no previous awards');
assert.equal(secondWorld.endgameCompletionApplied,undefined);
assert.equal(secondWorld.portals[0].active,false,'new exit starts sealed');
assert.equal(secondWorld.creatures[1].endgameBossDormant,true,'fresh boss starts dormant');

let priorAttemptId=first.id;
for(let attempt=0;attempt<3;attempt++){
  const retryWorld=world(500+attempt), retry=createEndgameRun(retryWorld,{now:5000+attempt});
  assert.notEqual(retry.id,priorAttemptId,'every consecutive replay gets a unique attempt ID');
  assert.equal(retry.elapsedMs,0); assert.equal(retry.forcesDefeated,0); assert.equal(retry.bossDefeated,0);
  retry.expired=true; retry.complete=true; retry.result={timed:false,awards:[{id:'unranked'}]};
  const save={version:1,depth:102,biome:'catacombs',layoutSeed:500+attempt,state:serializeEndgameRun(retry)};
  assert.equal(endgameRunResumeCandidate(save,102,'catacombs'),null,'each completed failed attempt is closed to a new retry');
  priorAttemptId=retry.id;
}

// Expiration alone does not grant a free timer reset: an incomplete saved run
// keeps its exact ID, elapsed time, force count and defeat state.
const activeWorld=world(123), active=createEndgameRun(activeWorld,{now:2000});
active.layoutSeed=123;
active.elapsedMs=active.limitMs; active.expired=true; active.forcesDefeated=1; active.defeatedIds.push(active.forceIds[0]);
const activeSave={version:1,layoutSeed:123,depth:102,biome:'catacombs',state:serializeEndgameRun(active)};
assert.equal(endgameRunResumeCandidate(activeSave,102,'catacombs'),activeSave,'incomplete expired runs remain resumable');
// Runtime generation passes the serialized state after verifying the wrapper's
// layout seed, matching game.js's accepted-resume path.
const resumed=createEndgameRun(world(123),{now:3000,restored:activeSave.state});
assert.equal(resumed.id,active.id); assert.equal(resumed.elapsedMs,active.limitMs); assert.equal(resumed.expired,true);
assert.equal(resumed.forcesDefeated,1); assert.deepEqual(resumed.defeatedIds,active.defeatedIds);

// A successfully completed retry grants its own one-time receipt and advances
// exactly one depth. Reopening or replaying its saved receipt cannot pay twice.
second.timed=true; second.complete=true; second.result={timed:true,awards:[]};
const character={keys:4,endgameHighestUnlockedDepth:102,endgameRunClaims:{}};
assert.equal(claimEndgameRun(character,second),true);
assert.deepEqual(advanceTimedEndgameProgression(character,second),{keys:1,nextDepth:103,highestUnlockedDepth:103});
assert.equal(character.keys,5);
assert.equal(claimEndgameRun(character,second),false);
assert.equal(advanceTimedEndgameProgression(character,second),null);
const successfulSave={version:1,depth:102,biome:'catacombs',layoutSeed:99,state:serializeEndgameRun(second)};
assert.equal(endgameRunResumeCandidate(successfulSave,102,'catacombs'),null,'completed saves cannot reopen the already-claimed completion state as a new entry');
const third=createEndgameRun(world(0),{now:4000});
assert.notEqual(third.id,second.id);
assert.equal(third.complete,false); assert.equal(third.forcesDefeated,0); assert.equal(third.expired,false);

const source=readFileSync(new URL('../../src/game/game.js',import.meta.url),'utf8');
assert.match(source,/endgameRunResumeCandidate\(c\.activeEndgameRun, depth, biome\.id\)/,'dungeon generation uses the explicit resumability rule');
assert.match(source,/oldWorld\.endgameRun\.complete && world\.kind === 'town'/,'completed runs are discarded when leaving for town');
assert.match(source,/UI\.hideEndgameCompletion\?\.\(\)/,'area transitions clean up old completion effects and sounds');
assert.match(source,/const resumeSeed = Number\(resumeCandidate\?\.layoutSeed\)/,'a legitimate run with seed zero can resume exactly');

console.log('Infinite Endgame retry state passed: completed retries start fresh, active expired saves resume unchanged, and completion receipts remain one-time.');
