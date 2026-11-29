import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CASTLE_KIN } from '../../src/data/castlekin.js';
import { KITS, kitTick } from '../../src/game/castlekin.js';
import { Monster } from '../../src/game/monster.js';

const DT = 1 / 60;
const makeUntargetedCastlekin = (art) => {
  const world = { kind: 'dungeon', time: 0, player: null, query: () => [], taunters: 0 };
  let idleCalls = 0;
  const monster = Object.assign(Object.create(Monster.prototype), {
    world, animT: 0, lifeT: 0, status: {}, curses: {}, dead: false, entering: null,
    vel: null, life: 0, partyBuff: null, team: 'enemy', dungeonAffixIds: [],
    regenSuppress: 0, rank: art.boss ? 'boss' : 'normal', hp: 100, maxHp: 100,
    affixes: [], heresyRegen: 0, ai: 'melee', spell: null, awake: false,
    aggroRange: 8, kit: KITS[art.kit], ks: {}, x: 0, y: 0,
    pickTarget: () => null,
    tickStatus: () => true,
    idle() { idleCalls++; return true; },
  });
  return { monster, idleCalls: () => idleCalls };
};

assert.equal(CASTLE_KIN.length, 60, 'exercise the full Castlekin registry, including bosses');
for (const art of CASTLE_KIN) assert.ok(KITS[art.kit], `${art.name} has its registered AI kit`);

// Run every registered Castlekin through sustained target loss using the actual
// Monster.update path, at both render-loop and worker catch-up simulation steps.
for (const step of [DT, 1 / 30]) {
  const creatures = CASTLE_KIN.map((art) => makeUntargetedCastlekin(art));
  for (let frame = 0; frame < 1000; frame++) {
    for (const { monster } of creatures) assert.equal(monster.update(step), true);
  }
  for (const { idleCalls } of creatures) assert.equal(idleCalls(), 1000, 'targetless AI returns to idle every frame');
}

// Explicit null and invalid entity references must never enter any of the
// 50 target-driven per-creature kit callbacks.
const world = {};
for (const art of CASTLE_KIN) {
  const m = { world, kit: KITS[art.kit], ks: {} };
  assert.equal(kitTick(m, DT, null, Infinity), false, `${art.name} safely idles without a target`);
  for (const target of [
    { world, dead: true },
    { world, dead: false, targetable: false },
    { world: {}, dead: false, targetable: true },
  ]) assert.equal(kitTick(m, DT, target, 1), false, `${art.name} rejects an invalid target reference`);
}

let validTargetCalls = 0;
const validTarget = { world, dead: false, targetable: true };
assert.equal(kitTick({ world, ks: {}, kit: { tick(_m, _dt, target) { validTargetCalls++; assert.equal(target, validTarget); return true; } } }, DT, validTarget, 2), true);
assert.equal(validTargetCalls, 1, 'valid targets still reach the existing kit callback');

const replacement = { world, dead: false, targetable: true, team: 'player', x: 4, y: 4 };
const worldWithReplacement = { ...world, nearestHostile: () => replacement };
for (const stale of [
  { world: {}, dead: false, targetable: true, team: 'player', x: 1, y: 1 },
  { world: worldWithReplacement, dead: true, targetable: true, team: 'player', x: 1, y: 1 },
  { world: worldWithReplacement, dead: false, targetable: false, team: 'player', x: 1, y: 1 },
]) {
  const seeker = Object.assign(Object.create(Monster.prototype), {
    world: worldWithReplacement, team: 'enemy', aggro: stale, curses: {}, summon: false,
    awake: true, aggroRange: 8, hunter: false, gaze: false, x: 0, y: 0,
  });
  assert.equal(seeker.pickTarget(), replacement, 'stale aggro reacquires a live target');
}

const monsterSource = readFileSync(new URL('../../src/game/monster.js', import.meta.url), 'utf8');
const mainSource = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
assert.match(monsterSource, /if \(!target\) \{[\s\S]*?return this\.idle\(dt\);/);
assert.match(monsterSource, /tickCastleKit\(this, dt, target, d\)/, 'valid target path uses the guarded kit dispatcher');
assert.match(monsterSource, /const t = this\.pickTarget\(\);\s*if \(!t\) return this\.idle\(dt\);/, 'boss AI idles rather than substituting a stale player reference');
assert.ok((mainSource.match(/game\.update\(dt\)/g) || []).length >= 2,
  'the visible frame loop and worker catch-up loop both use the same guarded game update path');

console.log(`Castlekin target lifecycle passed: ${CASTLE_KIN.length} roster entries × 1,000 targetless updates at 60 Hz and 30 Hz; invalid-target guards, valid callbacks, stale-target reacquisition, and shared main/worker update-path checks.`);
