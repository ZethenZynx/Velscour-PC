import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { TileMap, bodyR } from '../../src/world/map.js';
import { Monster } from '../../src/game/monster.js';
import { recoverStrandedSummon, isRecoverableOwnedSummon } from '../../src/game/summon-recovery.mjs';
import { SUMMONS } from '../../src/data/summons.js';
import { CLASS_SKILLS } from '../../src/data/skills.js';
import { CLASSES } from '../../src/data/classes.js';
import { G } from '../../src/state.js';

function floorMap(w = 14, h = 9) {
  const map = new TileMap(w, h);
  map.t.fill(1);
  return map;
}
function dividedMap(openAt = -1) {
  const map = floorMap();
  for (let y = 0; y < map.h; y++) if (y !== openAt) map.block[y * map.w + 6] = 1;
  return map;
}
function actors(map, opts = {}) {
  const world = { id: 'summon-recovery-test', kind: 'dungeon', time: 1, biome: { id: 'test-gate' }, map,
    creatures: [], pathBudget: 10, player: null };
  const owner = { isPlayer: true, world, classId: opts.classId || 'necromancer', x: 2.5, y: 4.5, r: 0.4, dead: false };
  world.player = owner;
  const summon = Object.assign(Object.create(Monster.prototype), {
    id: 100, world, owner, team: 'player', summon: true, summonKey: 'skeleton', name: 'Skeleton Warrior', classId: owner.classId,
    x: 9.5, y: 4.5, r: 0.3, hp: 73, maxHp: 100, life: 18, lifeT: 6.25,
    cd: 1.37, spellCd: 2.4, atkCd: 0.8, speed: 3, moving: true, nav: { stuck: 2, none: true },
    status: { poison: { t: 2.2 }, chill: { t: 1 } }, buffs: [{ id: 'test-buff' }], curses: {},
    dead: false, expired: false, static: false, ghost: false, voidFly: false, state: 'idle',
    animT: 0, regenSuppress: 0, shockCd: 0, thornCd: 0, affixEvasiveT: 0, invuln: 0,
    lifeT: 6.25, partyBuff: null, dungeonAffixIds: [], rank: 'normal',
    tickStatus: () => true,
  });
  world.creatures.push(summon);
  return { world, owner, summon };
}

G.cine = false;

// Reproduce the reported barrier failure through the live Monster.update hook.
{
  const { world, owner, summon } = actors(dividedMap());
  summon._summonStrandedSince = 0.5;
  summon.foe = { id: 'stale-foe' }; summon.aggro = { id: 'old-target' };
  world.time = 1;
  const before = { hp: summon.hp, maxHp: summon.maxHp, life: summon.life, lifeT: summon.lifeT, cd: summon.cd, spellCd: summon.spellCd, atkCd: summon.atkCd,
    poison: summon.status.poison.t, buff: summon.buffs[0], x: summon.x, y: summon.y };
  const map = world.map;
  let event = null;
  // Capture the production diagnostic callback by temporarily invoking the shared routine;
  // the Monster.update call below verifies the same source integration and state transition.
  const direct = recoverStrandedSummon(summon, world, (e) => { event = e; });
  assert.equal(direct.status, 'recovered');
  assert.ok(map.movementCanReach([owner.x, owner.y], [summon.x, summon.y], bodyR(summon)));
  assert.ok(Math.hypot(summon.x - owner.x, summon.y - owner.y) > 0.7, 'recovery avoids stacking on owner');
  assert.ok(event && event.status === 'recovered');
  assert.deepEqual(event.before, { hp: before.hp, maxHp: before.maxHp, life: before.life, lifeT: before.lifeT,
    cd: before.cd, spellCd: before.spellCd, atkCd: before.atkCd, buffs: 1, debuffs: ['chill', 'poison'] });
  assert.deepEqual(event.after, { hp: before.hp, maxHp: before.maxHp, life: before.life, lifeT: before.lifeT,
    cd: before.cd, spellCd: before.spellCd, atkCd: before.atkCd, buffs: 1 });
  assert.equal(summon.hp, before.hp); assert.equal(summon.maxHp, before.maxHp); assert.equal(summon.life, before.life);
  assert.equal(summon.cd, before.cd); assert.equal(summon.spellCd, before.spellCd); assert.equal(summon.atkCd, before.atkCd);
  assert.equal(summon.status.poison.t, before.poison); assert.equal(summon.buffs[0], before.buff);
  assert.equal(summon.foe, null); assert.equal(summon.aggro, null); assert.equal(summon.nav, null);
  // Recreate the closed-gate setup and exercise Monster.update itself.
  const case2 = actors(dividedMap()); Object.assign(case2.summon, { _summonStrandedSince: 0.5, world: case2.world,
    state: 'windup', action: { kind: 'melee', t: 0, windup: 0.5 } });
  case2.world.time = 1; case2.world.player = case2.owner;
  case2.summon.update(1 / 60);
  assert.ok(case2.world.map.movementCanReach([case2.owner.x, case2.owner.y], [case2.summon.x, case2.summon.y], bodyR(case2.summon)),
    'the normal monster update recovers a stranded mobile summon even while combat AI has an active windup');
  assert.equal(case2.summon.action, null, 'stale attack intent is canceled so the summon reacquires a valid encounter target');
}

// A route through a nearby opening must win over teleportation, even after a stall.
{
  const { world, summon } = actors(dividedMap(1));
  summon._summonStrandedSince = 0.5;
  const result = recoverStrandedSummon(summon, world);
  assert.equal(result.status, 'route-exists');
  assert.equal(summon.x, 9.5); assert.equal(summon.y, 4.5);
}

// A summon caught just behind a one-tile gate is recovered too; no arbitrary long-distance threshold is required.
{
  const { world, owner, summon } = actors(dividedMap());
  owner.x = 5.5; summon.x = 7.5; summon.y = owner.y; summon._summonStrandedSince = 0.5;
  const result = recoverStrandedSummon(summon, world);
  assert.equal(result.status, 'recovered');
  assert.ok(Math.hypot(summon.x - owner.x, summon.y - owner.y) < 5);
}

// Multiple pets get distinct, collision-free destinations; their complete combat state remains intact.
{
  const map = dividedMap(), { world, owner, summon } = actors(map);
  const second = Object.assign(Object.create(Monster.prototype), { ...summon, id: 101, x: 9.5, y: 5.5,
    nav: { stuck: 2, none: true }, _summonStrandedSince: 0.5, _summonRecoveryAfter: 0 });
  world.creatures.push(second);
  summon._summonStrandedSince = 0.5;
  world.time = 1.13;
  const a = recoverStrandedSummon(summon, world);
  world.time = 1.26;
  const b = recoverStrandedSummon(second, world);
  assert.equal(a.status, 'recovered'); assert.equal(b.status, 'recovered');
  assert.ok(Math.hypot(summon.x - second.x, summon.y - second.y) > bodyR(summon) + bodyR(second));
  for (const c of [summon, second]) assert.ok(map.movementCanReach([owner.x, owner.y], [c.x, c.y], bodyR(c)));
}

// No relocation for stationary structures, enemy summons, another owner's creatures,
// dead or duration-expired summons, ghosts, or special void flyers on sheer maps.
{
  const map = dividedMap(), { world, owner, summon } = actors(map);
  const base = { ...summon, world, owner, summon: true, team: 'player', dead: false, hp: 10, life: 0, lifeT: 0,
    static: false, ghost: false, voidFly: false, r: 0.3, x: 9.5, y: 4.5 };
  const excluded = [
    { ...base, static: true }, { ...base, team: 'enemy' }, { ...base, owner: { ...owner } },
    { ...base, dead: true }, { ...base, hp: 0 }, { ...base, life: 4, lifeT: 4 }, { ...base, ghost: true },
  ];
  map.sheer = {};
  excluded.push({ ...base, voidFly: true });
  for (const entry of excluded) assert.equal(isRecoverableOwnedSummon(entry, world), false);
  summon._summonStrandedSince = null; summon.nav = null;
  assert.equal(recoverStrandedSummon(summon, world).status, 'not-stranded');
}

// Narrow-body and elevation checks use the same collision/step-aware map methods.
{
  const map = floorMap(12, 8); map.hgt = new Int8Array(map.w * map.h);
  for (let x = 0; x < map.w; x++) for (let y = 4; y < map.h; y++) map.hgt[y * map.w + x] = 3;
  const { world, owner, summon } = actors(map);
  owner.x = 2.5; owner.y = 2.5; summon.x = 9.5; summon.y = 2.5; summon.nav.stuck = 2; summon._summonStrandedSince = 0.5;
  for (let y = 0; y < map.h; y++) map.block[y * map.w + 6] = 1;
  const result = recoverStrandedSummon(summon, world);
  assert.equal(result.status, 'recovered');
  assert.equal(map.circleFree(summon.x, summon.y, bodyR(summon)), true);
  assert.equal(map.hgt[map.tileIdx(summon.x, summon.y)], map.hgt[map.tileIdx(owner.x, owner.y)], 'destination stays on owner-side elevation');
  assert.ok(map.movementCanReach([owner.x, owner.y], [summon.x, summon.y], bodyR(summon)));
}

// Every class's authored summon skills resolve through the common runtime SUMMONS registry;
// all eligible mobile registry entries use the same centralized ownership classification.
const classIds = Object.keys(CLASSES);
assert.equal(classIds.length, 19);
let summonSkillCount = 0;
for (const classId of classIds) {
  const skills = CLASS_SKILLS[classId] || [];
  for (const skill of skills) {
    if (skill.kind !== 'summon' || !skill.m?.sum) continue;
    summonSkillCount++;
    const def = SUMMONS[skill.m.sum];
    assert.ok(def, `${classId}/${skill.id} references registered summon ${skill.m.sum}`);
  }
}
assert.ok(summonSkillCount > 30, `all class summon skills were enumerated (${summonSkillCount})`);
let mobileTypes = 0, stationaryTypes = 0;
for (const [key, def] of Object.entries(SUMMONS)) {
  const { world, owner } = actors(floorMap());
  const sample = { world, owner, summon: true, team: 'player', dead: false, hp: 10, life: 0, lifeT: 0,
    static: !!def.static, ghost: !!def.ghost, voidFly: !!def.voidFly, r: 0.3, x: 2.5, y: 2.5, summonKey: key };
  assert.equal(isRecoverableOwnedSummon(sample, world), !def.static && !def.ghost);
  if (def.static || def.ghost) stationaryTypes++; else mobileTypes++;
}
assert.ok(mobileTypes > 20 && stationaryTypes > 5);

// Fast eligibility checks do not scan or pathfind. This guards against per-frame recovery overhead.
{
  const { world, summon } = actors(floorMap()); summon.nav = null;
  const start = performance.now();
  for (let i = 0; i < 50000; i++) recoverStrandedSummon(summon, world);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 400, `50,000 ordinary non-stranded checks took ${elapsed.toFixed(1)} ms`);
  console.log(`eligibility benchmark: 50,000 checks in ${elapsed.toFixed(1)} ms; no path searches`);
}

// A summon-heavy wall-closure probe: 20 mobile creatures sharing one closed gate.
// Staggered sim times model the world-level check throttle and ensure distinct placements.
{
  const map = floorMap(80, 80);
  for (let y = 0; y < map.h; y++) map.block[y * map.w + 40] = 1;
  const { world, owner } = actors(map); owner.x = 20.5; owner.y = 40.5;
  world.creatures.length = 0;
  const group = Array.from({ length: 20 }, (_, i) => Object.assign(Object.create(Monster.prototype), {
    world, owner, team: 'player', summon: true, dead: false, expired: false, hp: 50, maxHp: 100, life: 0, lifeT: 0,
    static: false, ghost: false, voidFly: false, r: 0.3, id: 200 + i, name: `Companion ${i}`, summonKey: 'test',
    x: 60.5, y: 20.5 + i * 1.5, nav: { stuck: 3, none: true }, _summonStrandedSince: -1,
  }));
  world.creatures.push(...group);
  const start = performance.now(); let recovered = 0;
  for (let i = 0; i < group.length; i++) {
    world.time = 2 + i * 0.13;
    const result = recoverStrandedSummon(group[i], world);
    if (result.status === 'recovered') recovered++;
  }
  const elapsed = performance.now() - start;
  assert.equal(recovered, group.length, `${recovered}/${group.length} stranded mobile summons recovered`);
  for (let i = 0; i < group.length; i++) {
    const a = group[i];
    assert.ok(map.movementCanReach([owner.x, owner.y], [a.x, a.y], bodyR(a)));
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(a.x - group[j].x, a.y - group[j].y) > bodyR(a) + bodyR(group[j]));
  }
  console.log(`closed-gate benchmark: ${group.length} separated summons recovered in ${elapsed.toFixed(1)} ms on 80×80 map`);
}

console.log(`summon gate recovery: PASS; ${classIds.length} classes, ${summonSkillCount} summon skills, ${mobileTypes} mobile registry types, ${stationaryTypes} stationary/ghost types`);
