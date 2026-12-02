// Shrine Phoenix integration regression: all classes, real summon builder/AI attack path,
// scaling, refresh, affix/cap isolation, expiry, and transition cleanup.
// Run with: node tools/tests/shrine_phoenix_companion.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { G } from '../../src/state.js';
import { CLASSES } from '../../src/data/classes.js';
import { shrineBuffDescription } from '../../src/game/shrineeffects.js';
import { createShrinePhoenix, removeShrinePhoenixCompanions, shrinePhoenixDamageRange } from '../../src/game/monster.js';
import { clearWorldObjectBuffs } from '../../src/game/worldobjects.js';

globalThis.localStorage ||= { getItem: () => null, setItem: () => {} };
G.cine = false; G.godMode = false; G.settings.gore = 0; G.settings.shake = false;
G.settings.healthBars = { classes: { normal: false, champion: false, unique: false, boss: false, nemesis: false, imp: false, companion: false, player: false } };
G.ui = { event: () => {} };
const originalRandom = Math.random;
Math.random = () => 0.5;

function makeWorld(id, depth) {
  const world = {
    id, depth, kind: 'dungeon', biome: { id: 'test', blood: '#880000' }, time: 1, creatures: [], hazards: [], dungeonAffixes: [],
    map: { randomNear: (x, y) => [x + 0.2, y], flowAt: () => 0, los: () => true },
    add(creature) { creature.world = this; this.creatures.push(creature); return creature; },
    hostiles(team, x, y, range = Infinity) { return this.creatures.filter((c) => c.team !== team && !c.dead && Math.hypot(c.x - x, c.y - y) <= range); },
    query(x, y, range, predicate = () => true) { return this.creatures.filter((c) => Math.hypot(c.x - x, c.y - y) <= range && predicate(c)); },
    addHazard(hazard) { this.hazards.push(hazard); },
  };
  return world;
}

function makeOwner(classId, world, weapon = [100, 120]) {
  const owner = { isPlayer: true, classId, team: 'player', x: 0, y: 0, facing: 0, speed: 4.2, dead: false,
    char: { classId, level: 100, depth: world.depth }, world, maxHp: 5000, hp: 5000, buffs: [],
    st: { weapon, dmgPct: 40, primary: 100, legendary: {}, res: {}, critChance: 0, critDmg: 50,
      bossDmg: 0, lifeSteal: 0, manaSteal: 0, procs: [], addedDamage: {}, addedElementalDamage: {} },
    recompute() {},
    summonColossusBonus() { throw new Error('shrine Phoenix must not query summon affixes'); },
  };
  world.player = owner; return owner;
}

function makeEnemy(world, x = 1.1) {
  const enemy = { id: 900001, name: 'Test Hostile', team: 'enemy', x, y: 0, r: 0.35, level: 100,
    hp: 100000, maxHp: 100000, world, dead: false, targetable: true, res: { fire: 0 }, dmgReduce: 0,
    curses: {}, status: {}, st: {}, rank: 'normal' };
  world.add(enemy); return enemy;
}

try {
  const [worldObjectsSource, playerSource, gameSource] = await Promise.all([
    readFile(new URL('../../src/game/worldobjects.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/game/player.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8'),
  ]);
  assert.match(worldObjectsSource, /o\.id === 'phoenix'[\s\S]*?createShrinePhoenix\(p, world, duration\)/,
    'the shrine activation path creates the temporary companion');
  assert.match(worldObjectsSource, /A Phoenix will fight alongside you for 60 seconds\./,
    'the activation path presents the new effect');
  const oldChargeMarkers = new RegExp([['phoenix', 'Charges'].join(''), ['Phoenix', 'shrine', 'buff'].join(' ')].join('|'), 'i');
  assert.doesNotMatch(playerSource, oldChargeMarkers,
    'the old fatal-blow shrine charge mechanic is removed');
  assert.match(gameSource, /removeShrinePhoenixCompanions\(G\.player, w, 'character-death'\)/,
    'actual player death cleans up the companion immediately');
  assert.equal(Object.keys(CLASSES).length, 19, 'the regression covers all 19 playable classes');
  let sequence = 0;
  for (const classId of Object.keys(CLASSES)) {
    const world = makeWorld(`shrine-phoenix-${++sequence}`, 45), owner = makeOwner(classId, world), enemy = makeEnemy(world);
    const phoenix = createShrinePhoenix(owner, world);
    assert.ok(phoenix, `${classId}: shrine creates a companion`);
    assert.equal(phoenix.summonKey, 'phoenix', `${classId}: shared Phoenix artwork/animation key is used`);
    assert.equal(phoenix.fly, true, `${classId}: companion uses the existing flying summon behavior`);
    assert.equal(phoenix.life, 60, `${classId}: exact base lifetime is 60 active gameplay seconds`);
    assert.equal(phoenix.skillId, null, `${classId}: companion does not impersonate a skill summon`);
    assert.equal(phoenix.shrinePhoenixCompanion, true);
    assert.equal(world.creatures.filter((c) => c.shrinePhoenixCompanion && !c.dead).length, 1);
    const originalDamage = phoenix.dmg;
    const refreshed = createShrinePhoenix(owner, world);
    assert.equal(refreshed, phoenix, `${classId}: reactivation refreshes rather than duplicates`);
    assert.equal(phoenix.lifeT, 0, `${classId}: refresh restarts active duration`);
    assert.equal(phoenix.dmg, originalDamage, `${classId}: refresh does not stack damage`);
    assert.equal(world.creatures.filter((c) => c.shrinePhoenixCompanion && !c.dead).length, 1);
    assert.equal(phoenix.pickFoe(), enemy, `${classId}: shared summon AI acquires a hostile near its owner`);
    phoenix.summonAttack(enemy);
    phoenix.perform({ kind: 'melee', target: enemy });
    assert.ok(enemy.hp < enemy.maxHp, `${classId}: Phoenix's normal summon attack deals damage`);
    assert.equal(phoenix.el, 'fire', `${classId}: attack preserves Phoenix Fire damage`);
    assert.equal(phoenix.shrinePhoenixAttackCount, 1, `${classId}: attack behavior is diagnosable`);
    assert.equal(phoenix.shrinePhoenixInstanceId.length > 0, true, `${classId}: companion has an instance identifier`);
  }

  const crowdedWorld = makeWorld('crowded', 80), crowdedOwner = makeOwner('ranger', crowdedWorld);
  crowdedOwner.rangerSignaturePhoenix = { id: 'class-signature-phoenix' };
  const rangerSignature = crowdedOwner.rangerSignaturePhoenix;
  for (let i = 0; i < 40; i++) crowdedWorld.add({ id: `ordinary-summon-${i}`, summon: true, owner: crowdedOwner, team: 'player', dead: false });
  const crowdedPhoenix = createShrinePhoenix(crowdedOwner, crowdedWorld);
  assert.ok(crowdedPhoenix && !crowdedPhoenix.dead, 'shrine Phoenix is created beyond the ordinary 40-summon cap');
  assert.equal(crowdedWorld.creatures.filter((creature) => creature.summon && creature.owner === crowdedOwner && !creature.dead).length, 41,
    'the shrine companion does not consume or evict ordinary summon capacity');
  assert.equal(crowdedOwner.rangerSignaturePhoenix, rangerSignature, 'the Ranger signature Phoenix state is untouched');

  const shallow = makeWorld('depth-20', 20), deep = makeWorld('depth-250', 250);
  const weak = makeOwner('paladin', shallow, [50, 50]), geared = makeOwner('paladin', shallow, [500, 500]);
  const endgame = makeOwner('paladin', deep, [500, 500]);
  const weakDmg = shrinePhoenixDamageRange(weak, shallow)[0];
  const gearDmg = shrinePhoenixDamageRange(geared, shallow)[0];
  const depthDmg = shrinePhoenixDamageRange(endgame, deep)[0];
  assert.ok(gearDmg > weakDmg, 'weapon tier contributes to companion damage');
  assert.ok(depthDmg > gearDmg, 'Infinite Endgame depth scaling continues past campaign depth');
  const reference = makeOwner('wizard', shallow, [100, 120]);
  reference.st.dmgPct = 0; reference.st.primary = 0;
  const stronger = makeOwner('wizard', shallow, [100, 120]);
  stronger.st.dmgPct = 100; stronger.st.primary = 0;
  assert.ok(shrinePhoenixDamageRange(stronger, shallow)[0] > shrinePhoenixDamageRange(reference, shallow)[0], 'general damage stats scale the companion');

  const lifecycleWorld = makeWorld('lifecycle', 101), owner = makeOwner('ranger', lifecycleWorld);
  const phoenix = createShrinePhoenix(owner, lifecycleWorld);
  const pending = { src: phoenix, t: 10, update() { return true; } };
  lifecycleWorld.hazards.push(pending);
  owner.buffs.push({ id: 'world_phoenix', worldObject: true, shrinePhoenixInstanceId: phoenix.shrinePhoenixInstanceId, t: 60 });
  owner.buffs.push({ id: 'unrelated-setting', worldObject: false, t: 20 });
  clearWorldObjectBuffs(owner, 'character-death');
  assert.equal(removeShrinePhoenixCompanions(owner, lifecycleWorld, 'character-death'), 0, 'cleanup is idempotent');
  assert.equal(phoenix.dead, true);
  assert.deepEqual(owner.buffs.map((buff) => buff.id), ['unrelated-setting'], 'floor transition clears the companion indicator while preserving unrelated buffs');
  assert.deepEqual(lifecycleWorld.hazards, [], 'owned delayed hazards are removed during cleanup');
  assert.equal(shrineBuffDescription({ t: 60, stats: {} }, 'phoenix').includes('Lasts 60 seconds or until you leave the floor'), true);

  const cinematicWorld = makeWorld('paused-time', 25), cinematicOwner = makeOwner('wizard', cinematicWorld);
  const cinematicPhoenix = createShrinePhoenix(cinematicOwner, cinematicWorld), beforeCinematic = cinematicPhoenix.lifeT;
  G.cine = true;
  cinematicPhoenix.update(8);
  G.cine = false;
  assert.equal(cinematicPhoenix.lifeT, beforeCinematic, 'cinematic/pause-gated updates do not consume companion lifetime');

  const expiryWorld = makeWorld('expiry', 25), expiryOwner = makeOwner('wizard', expiryWorld);
  const expiring = createShrinePhoenix(expiryOwner, expiryWorld);
  expiryOwner.buffs.push({ id: 'world_phoenix', worldObject: true, worldObjectId: 'phoenix', shrinePhoenixInstanceId: expiring.shrinePhoenixInstanceId, t: 60 });
  expiring.lifeT = 60;
  expiring.update(0.01);
  assert.equal(expiring.dead, true, 'the real Monster lifetime branch expires the companion');
  assert.equal(expiryOwner.buffs.length, 0, 'expiry clears the temporary buff indicator too');
  assert.equal(expiring.shrinePhoenixCompanion, true);
  console.log('PASS: all 19 classes create one refreshable Phoenix; shared targeting and Fire attack work; weapon/stat/depth scaling, 60-second expiry, and transition/death cleanup verified.');
} finally {
  Math.random = originalRandom;
}
