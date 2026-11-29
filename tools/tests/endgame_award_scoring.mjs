import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AWARD_FAMILIES, AWARD_REGISTRY, SECRET_AWARDS, UNRANKED_AWARD } from '../../src/data/endgame-awards.js';
import { AWARD_METRIC_THRESHOLDS } from '../../src/data/endgame-award-scoring.js';
import { AWARD_PRESENTATION_REGISTRY, AWARD_FAMILY_PRESENTATIONS, awardPresentation } from '../../src/data/endgame-award-presentation.js';
import { completeEndgameRun, evaluateEndgameAwards, recordEndgameEvent } from '../../src/game/endgame-run.js';

assert.equal(AWARD_FAMILIES.length, 30);
assert.equal(SECRET_AWARDS.length, 12);
assert.equal(AWARD_REGISTRY.length, 283);
assert.equal(AWARD_PRESENTATION_REGISTRY.length, 283);
assert.equal(new Set(AWARD_PRESENTATION_REGISTRY.map((entry) => entry.id)).size, 283);
assert.equal(Object.keys(AWARD_FAMILY_PRESENTATIONS).length, 30);

for (const entry of AWARD_PRESENTATION_REGISTRY) {
  assert.ok(entry.asset && entry.nameColor && (/^#[\da-f]{6}$/i.test(entry.nameColor) || /^hsl\(/.test(entry.nameColor)), `name color exists for ${entry.id}`);
  assert.ok(entry.reveal?.effect && entry.reveal?.seed && Number.isFinite(entry.reveal.durationMs), `reveal configured for ${entry.id}`);
  assert.ok(entry.sound?.id === entry.id && entry.sound?.soundId === entry.id && entry.sound?.style && entry.sound?.timbre, `distinct sound configured for ${entry.id}`);
  assert.ok(entry.sound.durationMs >= 300 && entry.sound.durationMs <= 780, `bounded sound duration for ${entry.id}`);
  assert.ok(entry.reveal.intensity > 0 && entry.reveal.particles >= 6, `visible reveal for ${entry.id}`);
}
assert.equal(new Set(AWARD_PRESENTATION_REGISTRY.map((entry) => entry.reveal.seed)).size, 283, 'each award has a stable individual visual variation');
assert.equal(new Set(AWARD_PRESENTATION_REGISTRY.map((entry) => [entry.sound.rootHz,entry.sound.partialHz.join(','),entry.sound.waveform,entry.sound.durationMs,entry.sound.timbre].join('|'))).size, 283, 'each award has an individual multi-parameter sound identity');
assert.equal(new Set(Object.values(AWARD_FAMILY_PRESENTATIONS).map((entry) => entry.effect)).size, 30, 'each family has its own visual identity');
for (const secret of SECRET_AWARDS) {
  const entry = awardPresentation(secret.id);
  assert.equal(entry.secret, true);
  assert.ok(entry.idleEffect && entry.reveal.intensity > 1);
}
assert.equal(awardPresentation(UNRANKED_AWARD.id).nameColor, '#aaa9a6');
assert.ok(AWARD_METRIC_THRESHOLDS.completionSpeed[0] === 0, 'a timed clear always receives its first ranked award');
for (const [metric, values] of Object.entries(AWARD_METRIC_THRESHOLDS)) {
  assert.equal(values.length, 9, `${metric} defines nine rank thresholds`);
  assert.ok(values.every((value, index) => index === 0 || value >= values[index - 1]), `${metric} thresholds are monotonic`);
}

// The reveal controller remains testable without a browser. These minimal
// elements exercise actual sequential and skip paths, including cancellation.
const oldDocument = globalThis.document, oldRaf = globalThis.requestAnimationFrame, oldSetTimeout = globalThis.setTimeout, oldClearTimeout = globalThis.clearTimeout;
let timerId = 0, rafCallback = null;
const timers = new Map();
class Classes { constructor() { this.values = new Set(); } add(value) { this.values.add(value); } remove(value) { this.values.delete(value); } }
const makeCard = () => {
  const classes = new Classes(), secret = { classList: new Classes() };
  const canvasList = [];
  return { classList: classes, canvasList, isConnected: true,
    classList: classes, querySelector(selector) { return selector.includes('secret-kicker') ? secret : null; },
    append(canvas) { canvas.isConnected = true; canvasList.push(canvas); }, contains(item) { return canvasList.includes(item); }, };
};
globalThis.document = { createElement() { return { className:'', attrs:{}, setAttribute(k,v){this.attrs[k]=v;}, isConnected:false, remove(){this.isConnected=false;}, getContext(){return null;} }; } };
globalThis.requestAnimationFrame = (callback) => { rafCallback = callback; return 1; };
globalThis.setTimeout = (callback, delay) => { const id = ++timerId; timers.set(id,{callback,delay}); return id; };
globalThis.clearTimeout = (id) => timers.delete(id);
try {
  const { revealAwardsSequence } = await import('../../src/ui/endgame-award-reveals.js');
  const cards = [makeCard(),makeCard(),makeCard()];
  const grid = { querySelectorAll() { return cards; } };
  let completeCount = 0;
  const controller = revealAwardsSequence(grid, AWARD_REGISTRY.slice(0,3), { onComplete() { completeCount++; } });
  assert.ok(cards[0].classList.values.has('revealed'));
  assert.ok(cards.slice(1).every((card) => !card.classList.values.has('revealed')));
  const firstTimer = [...timers.values()][0]; timers.clear(); firstTimer.callback();
  assert.ok(cards[1].classList.values.has('revealed'));
  const secondTimer = [...timers.values()][0]; timers.clear(); secondTimer.callback();
  assert.ok(cards[2].classList.values.has('revealed'));
  const finalTimer = [...timers.values()][0]; timers.clear(); finalTimer.callback();
  assert.equal(completeCount, 1, 'the sequence completes after the last reveal');
  assert.equal(controller.complete, true);

  const skipCards = [makeCard(),makeCard(),makeCard()];
  const skipGrid = { querySelectorAll() { return skipCards; } };
  const skipped = revealAwardsSequence(skipGrid, AWARD_REGISTRY.slice(0,3));
  skipped.skip();
  assert.ok(skipCards.every((card) => card.classList.values.has('revealed')), 'skip reveals all remaining awards');
  assert.equal(skipped.complete, true);
  assert.equal(timers.size, 0, 'skip cancels pending reveal timers');
  skipped.close();
  assert.equal(skipCards.flatMap((card) => card.canvasList).filter((canvas) => canvas.isConnected).length, 0, 'closing cleans reveal effects');
} finally {
  globalThis.document = oldDocument;
  globalThis.requestAnimationFrame = oldRaf;
  globalThis.setTimeout = oldSetTimeout;
  globalThis.clearTimeout = oldClearTimeout;
}

function rngFactory(seed) { let state = seed >>> 0; return () => { state = (Math.imul(state,1664525)+1013904223)>>>0; return state/0x100000000; }; }
function sampleRun(index) {
  const random = rngFactory(0xa8bd1234 ^ index), pick = (a,b) => a+(b-a)*random();
  const depth = [101,140,200,275,400][index%5];
  const dungeonSize = [0.75,1,1.3,1.7][Math.floor(index/5)%4];
  const buildStyle = ['area','critical','speed','balanced','defense'][index%5];
  const archetype = random() < .07 ? 'exceptional' : random() < .29 ? 'strong' : 'ordinary';
  const performance = archetype === 'exceptional' ? [0.96,1] : archetype === 'strong' ? [0.88,0.99] : [0.78,0.96];
  const forceRatio = pick(...performance), speed = archetype === 'exceptional' ? pick(.58,.9) : archetype === 'strong' ? pick(.32,.65) : pick(.08,.42);
  const limitMs=3600000, elapsedMs=Math.floor(limitMs*(1-speed)), forcesTotal=Math.round(pick(50,150)*dungeonSize), forcesDefeated=Math.round(forcesTotal*forceRatio);
  const expectedDamage=forcesTotal*10000;
  const damageDealt=expectedDamage*forceRatio, damageAttempted=damageDealt*pick(1.05,archetype==='exceptional'?1.5:archetype==='strong'?1.9:2.6), taken=expectedDamage*pick(.002,archetype==='exceptional'?.025:archetype==='strong'?.07:.16);
  const groupsAvailable=Math.round(pick(10,36)*dungeonSize), kindsAvailable=Math.round(pick(7,18));
  const tagStats={};
  for(const tag of ['beast','dragon','undead','celestial','demon','flying']) if(random()<.44){const available=Math.round(pick(2,10)*dungeonSize);tagStats[tag]={available,defeated:Math.round(available*forceRatio)};}
  const rareAvailable=Math.round(pick(2,10)*dungeonSize), elitesAvailable=Math.round(pick(6,22)*dungeonSize);
  const hits=Math.round(pick(150,1500));
  const critRatio=buildStyle==='critical'?pick(.4,.72):buildStyle==='area'?pick(.08,.28):buildStyle==='speed'?pick(.24,.46):buildStyle==='defense'?pick(.08,.3):pick(.14,.38);
  const aoeRatio=buildStyle==='area'?pick(.65,.95):buildStyle==='critical'?pick(.05,.32):buildStyle==='speed'?pick(.25,.55):buildStyle==='defense'?pick(.12,.42):pick(.2,.58);
  const stats={
    damageDealt,damageAttempted,damageTaken:taken,damagePrevented:0,expectedDamage,aoeDamage:damageDealt*aoeRatio,
    hits,criticalHits:Math.round(hits*critRatio),expectedDistance:1,distanceTravelled:0,
    maxKillStreak:Math.round(archetype==='exceptional'?pick(18,50):archetype==='strong'?pick(10,32):pick(3,18)),
    rareAvailable,rareDefeated:Math.round(rareAvailable*forceRatio),elitesAvailable,elitesDefeated:Math.round(elitesAvailable*forceRatio),
    groupsAvailable,groupsDefeated:Math.round(groupsAvailable*forceRatio),enemyKindsAvailable:kindsAvailable,enemyKindsDefeated:Math.round(kindsAvailable*forceRatio),
    enemyKindsByTag:tagStats,skillSlotsAvailable:0,skillsUsed:[],
    combatMs:0,bossScore:archetype==='exceptional'?pick(.9,1):archetype==='strong'?pick(.72,.96):pick(.4,.9),bossScoreVersion:2,
    destructiblesAvailable:0,destructiblesDestroyed:0,
    optionalAvailable:0,optionalCompleted:0,explorationAvailable:0,explorationVisited:0,
    goldAvailable:0,goldCollected:0,treasureAvailable:Math.round(pick(0,7)*dungeonSize),treasureDiscovered:0,
    deaths:archetype==='exceptional'&&random()<.8?0:Math.round(pick(0,3)),modifierCount:Math.round(pick(0,6)),recoveredFromDanger:false,
  };
  stats.treasureDiscovered=Math.round(stats.treasureAvailable*pick(.2,1));
  const bossScore=stats.bossScore;
  return {depth,dungeonSize,archetype,elapsedMs,limitMs,forcesTotal,forcesDefeated,bossTotal:1,bossDefeated:1,stats:{...stats,bossScore},expired:false};
}

const counts = new Map();
const familyAwards = new Map(), manyAwards = new Map(), secretCounts = new Map();
let repeatCheck = null;
for(let i=0;i<10_000;i++){
  const run=sampleRun(i), awardIds=evaluateEndgameAwards(run).awards.map((award)=>award.id);
  for(const id of awardIds){const family=id.startsWith('secret.')?'secret':id.split('.')[0];familyAwards.set(family,(familyAwards.get(family)||0)+1);if(id.startsWith('secret.'))secretCounts.set(id,(secretCounts.get(id)||0)+1);}
  const count=awardIds.length; counts.set(count,(counts.get(count)||0)+1);
  if(count>=6) for(const id of awardIds){const family=id.startsWith('secret.')?'secret':id.split('.')[0];manyAwards.set(family,(manyAwards.get(family)||0)+1);}
  if(i===7301) { repeatCheck=awardIds; assert.deepEqual(evaluateEndgameAwards(sampleRun(7301)).awards.map((award)=>award.id),repeatCheck,'the same run metrics always produce the same awards'); }
}
const distribution=Object.fromEntries([1,2,3,4,5].map((count)=>[count,(counts.get(count)||0)/100]));
distribution['6+']=[...counts].filter(([count])=>count>=6).reduce((sum,[,n])=>sum+n,0)/100;
assert.ok(distribution['1']>=40 && distribution['1']<=55,'one-award frequency stays near the intended 45% target');
assert.ok(distribution['2']>=22 && distribution['2']<=42,'two-award frequency stays near the intended 30% target');
assert.ok(distribution['3']>=5 && distribution['3']<=22,'three-award frequency stays near the intended 15% target');
assert.ok(distribution['4']>=1 && distribution['4']<=12,'four-award frequency remains rare');
assert.ok(distribution['5']<=8 && distribution['6+']<=4,'large award sets remain exceptional without an award cap');
console.log(`10,000 deterministic mixed-depth/build award simulations: ${JSON.stringify(distribution)}%`);
console.log(`Frequent family qualifiers (all / 6+ runs): ${JSON.stringify([...familyAwards].sort((a,b)=>b[1]-a[1]).slice(0,12))} / ${JSON.stringify([...manyAwards].sort((a,b)=>b[1]-a[1]).slice(0,12))}`);
console.log(`Secret award rates: ${JSON.stringify([...secretCounts].sort((a,b)=>b[1]-a[1]))}`);

const ordinary={elapsedMs:3_300_000,limitMs:3_600_000,forcesTotal:100,forcesDefeated:85,bossTotal:1,bossDefeated:1,stats:{expectedDamage:1_000_000,damageDealt:850_000,damageAttempted:1_400_000,damageTaken:100_000,bossScore:.55,bossScoreCount:1,bossScoreTotal:.55,enemyKindsByTag:{}}};
assert.equal(evaluateEndgameAwards(ordinary).awards[0].id, 'traditional_metals.01');
assert.ok(evaluateEndgameAwards(ordinary).awards.length <= 3, 'baseline run does not trigger broad correlated award flooding');
const expired=evaluateEndgameAwards({...ordinary,expired:true,elapsedMs:ordinary.limitMs});
assert.deepEqual(expired.awards,[UNRANKED_AWARD]);

const source=readFileSync(new URL('../../src/ui/ui.js',import.meta.url),'utf8');
assert.match(source,/endgame-skip-reveal/);
assert.match(source,/endgame-continue/);
assert.match(source,/EXCEPTIONAL ACHIEVEMENT/);
assert.match(source,/endgameCompletionReveal\?\.close/);
assert.match(source,/completion-stats/);

// Boss performance must use actual incoming damage during the activated boss
// phase. Damage received before activation is excluded; legacy fabricated
// perfect scores are ignored until a trustworthy score has been recorded.
const bossRun={ complete:false,startedAt:1,lastTickAt:1000,elapsedMs:999,limitMs:60000,expired:false,
  bossActivated:false,bossDefeated:0,bossTotal:1,requiredForceKills:1,forcesDefeated:1,forcesTotal:1,
  stats:{bossEncounterDamage:0,bossEncounterPlayerMaxHp:0,bossScore:0}, };
recordEndgameEvent({endgameRun:bossRun},'damage-taken',{amount:100,maxHp:1000});
assert.equal(bossRun.stats.bossEncounterDamage,0,'pre-boss damage does not affect boss performance');
bossRun.bossActivated=true;
recordEndgameEvent({endgameRun:bossRun},'damage-taken',{amount:200,maxHp:1000});
bossRun.bossDefeated=1;
assert.equal(completeEndgameRun(bossRun,1000),true);
assert.equal(bossRun.stats.bossScore,0.9,'boss score uses actual damage relative to player health');
const legacyBoss={...bossRun,stats:{...bossRun.stats,bossScore:1,bossScoreVersion:undefined}};
assert.ok(!evaluateEndgameAwards(legacyBoss).awards.some((award)=>award.id.startsWith('fantasy_power.')),'legacy fabricated boss scores are not trusted');
console.log('Award presentation registry, sequencing, skip/cleanup, secret styling, timed guarantee, expired Unranked and completion controls passed.');
