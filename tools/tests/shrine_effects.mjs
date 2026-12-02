// Exercises the real combat hit pipeline with deterministic damage rolls.
// Run with: node tools/tests/shrine_effects.mjs
import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { aoe, hit } from '../../src/game/combat.js';
import { effects, Ring } from '../../src/gfx/vfx.js';
import { LEGACY_SHRINE_DESCRIPTIONS, shrineBuffDescription } from '../../src/game/shrineeffects.js';
import { SHRINES } from '../../src/game/happenings.js';
import { CLASSES } from '../../src/data/classes.js';
import { DUNGEON_AFFIX_CONFIG } from '../../src/data/dungeonaffixes.js';
import { recordEndgameEvent } from '../../src/game/endgame-run.js';
globalThis.localStorage ||= { getItem: () => null, setItem: () => {} };
const { Player } = await import('../../src/game/player.js');

const world = { dungeonAffixes: [], time: 0, affixSurgeUntil: 0, creatures: [], hostiles: () => [], query: () => [] };
const events = [];
G.world = world; G.char = { madT: 0 }; G.godMode = false;
G.settings.gore = 0; G.settings.shake = false;
G.settings.healthBars = { classes: { normal: false, champion: false, unique: false, boss: false, nemesis: false, imp: false, companion: false, player: false } };
G.ui = { event: (event) => events.push(event) };
const originalRandom = Math.random;
Math.random = () => 0.5;

function enemy(shadowRes = 0) {
  return { x: 1, y: 1, hp: 100000, maxHp: 100000, team: 'enemy', rank: 'normal', world,
    res: { phys: 0, shadow: shadowRes }, dmgReduce: 0, curses: {}, status: {} };
}

try {
  const hero = { isPlayer: true, team: 'player', maxHp: 1000, heal: () => {}, buffs: [{ id: 'world_shadows', worldObject: true, t: 150,
    stats: { addedElementalDamage: { shadow: 8 }, damageTakenPct: 12 } }],
    st: { critChance: 0, critDmg: 0, bossDmg: 0, legendary: {}, lifeSteal: 0, manaSteal: 0, procs: [], addedDamage: {}, addedElementalDamage: { shadow: 8 } } };

  const resistant = enemy(0.5);
  assert.equal(hit(hero, resistant, 100, 'phys', { crit: false }), 104,
    'a physical hit gains an independent 8% Shadow component mitigated by Shadow resistance');
  assert.equal(100000 - resistant.hp, 104, 'both damage components reduce target health exactly once');
  assert.deepEqual(events.splice(0).map((event) => event.meta?.data?.type), ['phys', 'shadow'], 'combat log identifies both damage types');

  // Every shrine element supplements, rather than replaces, physical and elemental attacks.
  const testElements = ['fire', 'cold', 'light', 'poison', 'arcane', 'holy', 'shadow', 'blood', 'acid'];
  for (const element of testElements) {
    hero.st.addedElementalDamage = { [element]: 7 };
    for (const attackType of ['phys', 'fire', 'cold', 'light', 'poison', 'arcane', 'holy', 'shadow', 'blood', 'acid']) {
      const target = enemy();
      assert.equal(hit(hero, target, 100, attackType, { crit: false }), 107,
        `${element} bonus supplements ${attackType} damage without replacing it`);
    }
  }
  hero.st.addedElementalDamage = { fire: 7 };
  for (const classId of Object.keys(CLASSES)) {
    hero.classId = classId;
    assert.equal(hit(hero, enemy(), 100, 'phys', { crit: false }), 107,
      `the shared elemental component pipeline works for the ${classId} class`);
  }
  assert(Object.keys(CLASSES).length >= 19, 'the regression loop covers the complete class roster');

  hero.st.addedElementalDamage = { fire: 7 };
  const splitResist = enemy(); splitResist.res.phys = 0.5; splitResist.res.fire = 0.5;
  assert.equal(hit(hero, splitResist, 100, 'phys', { crit: false }), 53.5,
    'physical and added Fire components each use their own resistance');
  const sameElementResist = enemy(); sameElementResist.res.fire = 0.5;
  assert.equal(hit(hero, sameElementResist, 100, 'fire', { crit: false }), 53.5,
    'an attack of the bonus element also retains its original damage and adds a separately mitigated component');

  world.dungeonAffixes = ['weakness', 'glass_cannon'];
  hero.st.addedElementalDamage = { fire: 7 };
  const affixed = enemy(); affixed.res.fire = 0.5;
  const outgoingAffixScale = DUNGEON_AFFIX_CONFIG.weakness.playerDamageMultiplier * 1.5;
  assert(Math.abs(hit(hero, affixed, 100, 'phys', { crit: false }) - (100 * outgoingAffixScale + 100 * outgoingAffixScale * 0.07 * 0.5)) < 1e-9,
    'the originating attack’s offensive modifiers are applied once, then Fire resistance mitigates only its component');
  world.dungeonAffixes = [];

  hero.st.addedElementalDamage = { fire: 7, cold: 4.5 };
  const stacked = enemy();
  assert.equal(hit(hero, stacked, 100, 'phys', { crit: false }), 111.5, 'different active elemental effects stack additively');

  hero.st.addedElementalDamage = { fire: 7 };
  hero.st.critChance = 100; hero.st.critDmg = 50;
  const critical = enemy();
  assert.equal(hit(hero, critical, 100, 'phys'), 160.5, 'the elemental component scales from a critical attack before separate mitigation');
  assert.equal(events.splice(0).some((event) => event.meta?.data?.critical), true, 'the originating attack remains a critical hit');
  const endgameStats = { damageDealt: 0, damageAttempted: 0, aoeDamage: 0, hits: 0, criticalHits: 0 };
  world.endgameRun = { complete: false, stats: endgameStats };
  const awardTarget = enemy();
  assert.equal(hit(hero, awardTarget, 100, 'phys', { aoe: true }), 160.5, 'supplemental damage still contributes to Endgame damage totals');
  assert.equal(endgameStats.hits, 1, 'an elemental component does not count as a second Endgame hit');
  assert.equal(endgameStats.criticalHits, 1, 'the originating critical hit is counted once for performance awards');
  assert.equal(endgameStats.damageDealt, 160.5, 'Endgame damage includes the bonus component');
  assert.equal(endgameStats.aoeDamage, 160.5, 'area damage statistics include the component when the originating attack is AoE');
  assert.equal(endgameStats.criticalHits / endgameStats.hits, 1, 'Critical Performance accuracy is unchanged by bonus components');
  world.endgameRun = null;
  events.length = 0;
  hero.st.critChance = 0; hero.st.critDmg = 0;

  let onHitCount = 0; hero.onHit = () => { onHitCount++; };
  const procTarget = enemy();
  hit(hero, procTarget, 100, 'phys', { crit: false });
  assert.equal(onHitCount, 1, 'the added component does not run player on-hit effects a second time');
  assert.equal(events.length, 2, 'one base event and one elemental event are reported');
  events.length = 0;
  const dot = enemy();
  hit(hero, dot, 100, 'phys', { dot: true, crit: false });
  assert.equal(100000 - dot.hp, 107, 'damage-over-time ticks receive the active elemental component');
  assert.equal(onHitCount, 2, 'the DoT hit follows its existing hook path once; its added component does not trigger another hook');
  assert.equal(events.length, 2, 'DoT damage and its elemental component are each reported once');
  events.length = 0;

  const summon = { team: 'player', summon: true, owner: hero, partyBuff: { stats: { dmg: 20 } } };
  const summonTarget = enemy();
  assert.equal(hit(summon, summonTarget, 100, 'phys', { crit: false }), 128.4,
    'player-owned summons carry their party damage scaling into the separate elemental component');
  hero.onHit = null;

  hero.st.addedElementalDamage = {};
  const expired = enemy();
  assert.equal(hit(hero, expired, 100, 'phys', { crit: false }), 100, 'an expired effect contributes no damage after stats are recomputed');
  assert.equal(100000 - expired.hp, 100, 'expired elemental damage leaves target health unchanged beyond the base hit');

  hero.buffs[0].t = 0;
  hero.st.addedDamage = {};
  hero.st.addedElementalDamage = {};

  hero.buffs = [20, 20].map((value, i) => ({ id: `test_${i}`, worldObject: true, t: 20, stats: { addedDamage: { shadow: value } } }));
  hero.st.addedDamage = { shadow: 40 };
  const legacy = enemy();
  assert.equal(hit(hero, legacy, 100, 'phys', { crit: false }), 130, 'legacy saved additional-damage buffs remain functional during migration');

  world.dungeonAffixes = ['adaptive_resistance'];
  hero.st.addedElementalDamage = { fire: 7 };
  const adaptive = enemy();
  const effectStart = effects.length;
  hit(hero, adaptive, 10, 'phys', { crit: false });
  assert.equal(adaptive.affixAdaptiveShown, true, 'the adaptive-resistance combat branch runs');
  assert.equal(adaptive.affixAdaptiveRes.phys, 0.04, 'adaptive resistance learns the originating physical attack once');
  assert.equal(adaptive.affixAdaptiveRes.fire, 0.04, 'adaptive resistance also learns the supplemental element once');
  assert(effects.slice(effectStart).some((effect) => effect instanceof Ring),
    'adaptive resistance creates its intended Ring visual without a missing-symbol error');

  const pack = Array.from({ length: 128 }, (_, i) => ({ ...enemy(), x: 1 + i * 0.01, affixAdaptiveRes: {} }));
  world.hostiles = () => pack;
  const aoeStarted = performance.now();
  assert.equal(aoe(world, hero, 1, 1, 20, 1, 'phys'), pack.length,
    'AoE damage resolves against a large group with adaptive-resistance visuals enabled');
  const aoeElapsedMs = performance.now() - aoeStarted;
  assert(pack.every((target) => target.affixAdaptiveShown), 'every AoE target resolves its one-time adaptation visual');
  assert(Number.isFinite(aoeElapsedMs), 'large-group AoE completes without an exception');
  world.dungeonAffixes = [];

  const player = { isPlayer: true, team: 'player', x: 0, y: 0, hp: 100000, maxHp: 100000,
    st: { armor: 0, res: { magic: 0 }, reduce: 0, damageTakenPct: 0, block: 0, legendary: {}, procs: [] },
    status: {}, buffs: [], curses: {} };
  const attacker = { team: 'enemy', rank: 'normal', level: 1, x: 1, y: 0, curses: {} };
  hit(attacker, player, 100, 'phys', { crit: false });
  const incomingBase = 100000 - player.hp;
  player.hp = 100000; player.st.damageTakenPct = 12;
  hit(attacker, player, 100, 'phys', { crit: false });
  assert.equal((100000 - player.hp) / incomingBase, 1.12, 'the altar penalty increases incoming damage by its exact 12% value');

  assert.deepEqual(Object.keys(SHRINES).filter((key) => !LEGACY_SHRINE_DESCRIPTIONS[key]), [],
    'every original shrine has a player-facing description');
  const phoenix = shrineBuffDescription({ t: 60, stats: {}, worldObject: true }, 'phoenix');
  assert.match(phoenix, /Phoenix companion follows you and attacks nearby hostile creatures with Fire damage/i,
    'Phoenix text describes the temporary attacking companion');
  assert.match(phoenix, /scales with your weapon and character damage stats/i,
    'Phoenix text describes character-based damage scaling');
  assert.match(phoenix, /active gameplay time\. Lasts 60 seconds or until you leave the floor/i,
    'Phoenix text gives the correct active-play duration and floor-end rule');
  assert.match(shrineBuffDescription({ t: 30, stats: { addedElementalDamage: { fire: 7 } } }, 'elements'),
    /attacks and damaging skills deal \+7% additional Fire damage.*mitigated separately/i, 'Elements tooltip states the additional component behavior');
  assert.match(shrineBuffDescription({ t: 30, stats: { elemental: { fire: 28 } } }, 'elements'),
    /\+7% additional Fire damage/i, 'a saved legacy Elements buff retains its prior effective strength under the new behavior');
  assert.match(shrineBuffDescription({ t: 150, stats: { addedElementalDamage: { shadow: 16 }, damageTakenPct: 24 } }, 'shadows'),
    /attacks and damaging skills deal \+16% additional Shadow damage.*take 24% more damage/i, 'Shadow Pact tooltip explains independent Shadow damage and its penalty');

  const emptyEquip = Object.fromEntries(['weapon', 'offhand', 'head', 'body', 'hands', 'legs', 'feet', 'ring1', 'ring2', 'ring3', 'ring4'].map((slot) => [slot, null]));
  const migrated = new Player({ id: 'shrine-migration-test', classId: 'paladin', level: 1, xp: 0,
    attrs: { str: 10, dex: 10, vit: 10, int: 10 }, equip: emptyEquip, talents: {}, skills: {}, cleared: {}, depth: 1, deepest: 1 });
  migrated.buffs = [
    { id: 'world_elements', worldObject: true, worldObjectId: 'elements', stats: { elemental: { fire: 28 } } },
    { id: 'another_elemental_blessing', stats: { addedElementalDamage: { fire: 2 } } },
    { id: 'mage_aid', stats: { elemental: { arcane: 18 }, dmg: 8 } },
    { id: 'world_shadows', worldObject: true, worldObjectId: 'shadows', stats: { addedDamage: { shadow: 8 }, damageTakenPct: 12 } },
  ];
  migrated.recompute();
  assert.deepEqual(migrated.st.addedElementalDamage, { fire: 9, arcane: 4.5, shadow: 8 },
    'active legacy temporary bonuses migrate at their previous strengths and stack with current buffs');
  assert.equal(migrated.st.elemPct.fire, 10, 'legacy temporary elemental power no longer strengthens only same-element attacks');
  assert.match(migrated.buffs[0].description, /additional Fire damage.*original damage type is preserved/i,
    'an active saved Elements buff receives corrected tooltip text');
  assert.match(migrated.buffs[2].description, /additional Arcane damage.*general damage is also increased by 8%/i,
    'an active saved Mage’s Force buff receives corrected tooltip text');
  assert.match(migrated.buffs[3].description, /additional Shadow damage.*take 12% more damage/i,
    'an active saved Shadow Pact buff receives corrected tooltip text');

  console.log('PASS: elemental shrine, temporary-buff migration, damage-component checks and 128-target adaptive-resistance AoE; AoE elapsed ' + aoeElapsedMs.toFixed(1) + ' ms.');
} finally {
  Math.random = originalRandom;
}
