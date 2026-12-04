import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CLASS_SKILLS, SKILLS } from '../../src/data/skills.js';
import { SUMMONS } from '../../src/data/summons.js';
import { augmentable, augmentSkillEligible, describeAugment, multN, rollAugments } from '../../src/data/rings.js';
import { classifySkillCapabilities, colossusDamagePercent, colossusSizePercent, isEchoCompatible, isMultiplicityCompatible } from '../../src/data/skill-capabilities.mjs';
import { Player } from '../../src/game/player.js';
import { buildSummon, createSummon } from '../../src/game/monster.js';
import { newCharData } from '../../src/game/save.js';
import { rollItem } from '../../src/data/items.js';

const allSkills = Object.values(CLASS_SKILLS).flat();
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: expected ${expected}, got ${actual}`);
assert.equal(Object.keys(CLASS_SKILLS).length, 19, 'capability audit covers all 19 playable classes');
assert.ok(allSkills.length > 600, 'all class ability trees are included in the compatibility audit');
for (const skill of allSkills) {
  assert.ok(skill.capabilities?.tags?.length >= 0, `${skill.id} has capability metadata`);
  assert.deepEqual(skill.capabilities, classifySkillCapabilities(skill), `${skill.id} uses the canonical classifier result`);
  if (skill.kind === 'summon' || skill.m.sum) assert.equal(skill.capabilities.summoning, true, `${skill.id} is classified as a summon`);
  if (['blink', 'dash', 'leap'].includes(skill.kind)) assert.equal(skill.capabilities.movement, true, `${skill.id} is classified as movement`);
  assert.equal(isEchoCompatible(skill), !skill.capabilities.movement && !skill.capabilities.summoning && skill.kind !== 'buff', `${skill.id} Echo compatibility follows capabilities`);
  if (skill.m.sum && skill.m.sum !== 'revive' && skill.m.sum !== 'grub') assert.ok(SUMMONS[skill.m.sum], `${skill.id} references a registered summon definition`);
}
assert.ok(allSkills.some((skill) => skill.capabilities.stationaryConstruct), 'stationary summons remain separately classified');
assert.ok(allSkills.some((skill) => skill.capabilities.temporarySummon), 'temporary summons remain separately classified');
assert.ok(allSkills.some((skill) => skill.capabilities.permanentSummon), 'persistent companions remain separately classified');
assert.ok(allSkills.filter((skill) => skill.capabilities.summoning).every(augmentable), 'summon commands remain eligible for ring augments carried by their attacks');
const hybrid = { id: 'test.hybrid', kind: 'proj', attack: true, m: { sum: 'skeleton', max: 1 } };
assert.equal(classifySkillCapabilities(hybrid).hybrid, true, 'movement or summoning hybrids are represented by multiple capabilities');
assert.equal(isEchoCompatible(hybrid), false, 'Echo cannot repeat a hybrid attack that also summons');
assert.equal(isMultiplicityCompatible(hybrid), true, 'bounded hybrid summon capacity can be allocated explicitly');
assert.equal(isEchoCompatible({ id: 'test.offensive-buff-hybrid', kind: 'proj', attack: true, m: { buff: ['dmg'] } }), true, 'an offensive hybrid is not rejected merely for carrying a secondary buff');
assert.equal(isMultiplicityCompatible({ id: 'test.permanent', kind: 'summon', m: { sum: 'wolf' } }), true, 'permanent summons with the normal implicit one-unit cap are eligible');
assert.equal(isMultiplicityCompatible({ id: 'test.unbounded', kind: 'summon', m: { sum: 'wolf', dur: 12 } }), false, 'unbounded temporary summons retain their existing duration-based behavior');
assert.equal(isMultiplicityCompatible({ id: 'test.bounded-temp', kind: 'summon', m: { sum: 'sentry', dur: 12, max: 2 } }), true, 'temporary constructs with an explicit finite cap remain eligible');
const eligibleRain = allSkills.find((skill) => skill.kind === 'rain' && skill.capabilities.damage);
const eligibleProjectile = allSkills.find((skill) => skill.kind === 'proj' && skill.capabilities.damage && !skill.capabilities.summoning);
assert.ok(eligibleRain && eligibleProjectile, 'all class data includes projectile and rain candidates');
assert.equal(augmentSkillEligible('multiply', eligibleProjectile), true, 'Multiplicity supports an individually named projectile ability');
assert.equal(augmentSkillEligible('multiply', allSkills.find((skill) => skill.capabilities.damage && skill.kind === 'beam')), false, 'Multiplicity excludes unsupported single-pattern skills');
const summonSkillCandidate = allSkills.find((skill) => skill.capabilities.summoning);
assert.equal(augmentSkillEligible('echo', summonSkillCandidate), false, 'Echo excludes summon abilities');
assert.equal(augmentSkillEligible('echo', eligibleProjectile), true, 'Echo supports an eligible non-summoning ability');
assert.equal(multN(1), 1, 'one Multiplicity affix adds one effect count');
assert.equal(multN(99), 99, 'Multiplicity count is not reduced to an item-power curve');
assert.match(describeAugment({ id: 'multiply', sk: eligibleProjectile.id, pow: 99 }), new RegExp(`^${eligibleProjectile.name}: \\+1 projectile`), 'Multiplicity description names the ability and fixed effect');
assert.match(describeAugment({ id: 'echo', sk: eligibleProjectile.id, pow: 1 }), new RegExp(`^${eligibleProjectile.name}: .*chance to cast twice`), 'Echo description names the ability');
for (let i = 0; i < 500; i++) {
  const [rolled] = rollAugments(10, 100, 'ranger', {});
  assert.ok(rolled?.sk && !rolled.kind && !rolled.all, 'generated jewelry always names exactly one skill');
  assert.ok(augmentSkillEligible(rolled.id, SKILLS[rolled.sk]), 'generated augment targets a compatible skill');
  assert.ok(describeAugment(rolled).startsWith(`${SKILLS[rolled.sk].name}:`), 'every generated augment description names its affected ability');
  if (rolled.id === 'multiply') assert.equal(rolled.pow, 1, 'generated Multiplicity stays +1 regardless of item level');
  if (rolled.id === 'echo') assert.equal(isEchoCompatible(SKILLS[rolled.sk]), true, 'generated Echo targets only compatible abilities');
}
const genericRoll = rollAugments(10, 100, null, {});
assert.equal(genericRoll.length, 1, 'class-neutral equipment rolls retain one named augment');
assert.ok(augmentSkillEligible(genericRoll[0].id, SKILLS[genericRoll[0].sk]), 'class-neutral augments also name an eligible ability');

near(colossusDamagePercent(1), 0.021, 'iLvl 1 contribution');
near(colossusDamagePercent(50), 0.07, 'iLvl 50 contribution');
near(colossusDamagePercent(100), 0.12, 'iLvl 100 contribution');
near(colossusDamagePercent(120), 0.14, 'per-item contribution cap');
near(colossusSizePercent(0.6), 0.048, 'low-power size contribution');
assert.equal(colossusSizePercent(4), 0.25, 'summon size contribution is capped at 25%');

function makePlayer(classId, learned, bar, augments = []) {
  const character = newCharData(classId, 'Affix Regression');
  character.level = 100; character.skills = { ...learned }; character.bar = [...bar];
  augments.forEach((augment, index) => {
    const item = rollItem(augment.itemLevel || 1, { slot: 'ring', equipmentTier: 0 });
    item.ilvl = augment.itemLevel || 1;
    item.aug = [{ ...augment }];
    character.equip[`ring${index + 1}`] = item;
  });
  const player = new Player(character);
  player.world = { creatures: [], add(creature) { creature.world = this; this.creatures.push(creature); } };
  return player;
}

const fixedMultiplicityPlayer = makePlayer('ranger', { [eligibleProjectile.id]: 1 }, [eligibleProjectile.id], [
  { id: 'multiply', sk: eligibleProjectile.id, pow: 0.01 },
  { id: 'multiply', sk: eligibleProjectile.id, pow: 100 },
]);
assert.equal(fixedMultiplicityPlayer.augFor(eligibleProjectile).multiply, 2, 'each matching affix contributes exactly +1 even at extreme stored power values');

function summonMany(player, skill, count) {
  for (let i = 0; i < count; i++) createSummon(player, skill, 1, i, 0, [100, 100]);
  return player.world.creatures.filter((creature) => creature.summon && creature.skillId === skill.id && !creature.dead).length;
}

const wolf = SKILLS['ranger.1.0'], hawk = SKILLS['ranger.1.3'], bear = SKILLS['ranger.1.4'];
const learned = { [wolf.id]: 1, [hawk.id]: 1, [bear.id]: 1 };
const oneBonus = makePlayer('ranger', learned, [bear.id, hawk.id, wolf.id], [{ id: 'multiply', sk: bear.id, pow: 91 }]);
assert.deepEqual(Object.keys(oneBonus.multiplicityAllocations), [bear.id], 'one affix follows the first eligible summon on the skill bar');
assert.equal(summonMany(oneBonus, bear, 3), bear.m.max + 1, 'Multiplicity grants exactly one additional selected-summon capacity');
assert.equal(summonMany(oneBonus, hawk, 4), hawk.m.max, 'unselected Hawk capacity remains unchanged after repeated summoning');
assert.equal(summonMany(oneBonus, wolf, 6), wolf.m.max, 'unselected Wolf capacity remains unchanged after repeated summoning');

const stacked = makePlayer('ranger', learned, [wolf.id, hawk.id, bear.id], [
  { id: 'multiply', sk: wolf.id, pow: 1 }, { id: 'multiply', sk: hawk.id, pow: 1 },
]);
assert.deepEqual(stacked.multiplicityAllocations, { [wolf.id]: 1, [hawk.id]: 1 }, 'each stacked affix grants one slot to a distinct matching skill while unused eligible skills remain unchanged');
assert.equal(stacked.summonCapacityBonus(bear), 0);
assert.equal(summonMany(stacked, wolf, 6), wolf.m.max + 1);
assert.equal(summonMany(stacked, hawk, 4), hawk.m.max + 1);
assert.equal(summonMany(stacked, bear, 3), bear.m.max);

const colossusPlayer = makePlayer('ranger', { [wolf.id]: 1 }, [wolf.id], [
  { id: 'colossus', sk: wolf.id, pow: 0.6, itemLevel: 1 },
]);
const colossusSummon = createSummon(colossusPlayer, wolf, 1, 0, 0, [100, 100]);
near(colossusSummon.dmg, colossusSummon.affixBaseDamage * 1.021, 'iLvl 1 Colossus damage matches the live summon damage');
near(colossusSummon.scale, colossusSummon.affixBaseScale * 1.048, 'low power grants a modest visible size increase');
function equippedRing(itemLevel, pow) {
  const item = rollItem(itemLevel, { slot: 'ring', equipmentTier: 0 });
  item.ilvl = itemLevel; item.aug = [{ id: 'colossus', sk: wolf.id, pow }]; return item;
}
colossusPlayer.char.equip.ring1 = equippedRing(100, 1.5);
colossusPlayer.recompute();
near(colossusSummon.dmg, colossusSummon.affixBaseDamage * 1.12, 'equipping higher-level Colossus updates an active summon once');
near(colossusSummon.scale, colossusSummon.affixBaseScale * 1.12, 'equipping Colossus updates existing summon size');
colossusPlayer.char.equip.ring2 = equippedRing(120, 2);
colossusPlayer.recompute();
near(colossusSummon.dmg, colossusSummon.affixBaseDamage * 1.25, 'stacked damage is capped at 25% and never compounds on the already-buffed value');
near(colossusSummon.scale, colossusSummon.affixBaseScale * 1.25, 'stacked summon size is capped at 25%');
colossusPlayer.char.equip.ring1 = null; colossusPlayer.char.equip.ring2 = null;
colossusPlayer.recompute();
near(colossusSummon.dmg, colossusSummon.affixBaseDamage, 'removing Colossus removes its bonus from living summons');
near(colossusSummon.scale, colossusSummon.affixBaseScale, 'removing Colossus restores the original summon scale');

const procSummonOwner = makePlayer('ranger', { [wolf.id]: 1 }, [wolf.id], [{ id: 'colossus', sk: wolf.id, pow: 0.8, itemLevel: 50 }]);
const procSummon = buildSummon(procSummonOwner, SUMMONS.wolf, 'wolf', 0, 0, 100, 1000, 0);
near(procSummon.dmg, procSummon.affixBaseDamage, 'a summon without the designated skill identity does not inherit an ability modifier');
procSummonOwner.world.add(procSummon);
const skillScopedRing = rollItem(100, { slot: 'ring', equipmentTier: 0 });
skillScopedRing.ilvl = 100; skillScopedRing.aug = [{ id: 'colossus', sk: wolf.id, pow: 1.5 }];
procSummonOwner.char.equip.ring1 = skillScopedRing;
procSummonOwner.recompute();
near(procSummon.dmg, procSummon.affixBaseDamage, 'skill-scoped Colossus never leaks onto an unrelated proc summon');

const playerSource = await readFile(new URL('../../src/game/player.js', import.meta.url), 'utf8');
const skillRunSource = await readFile(new URL('../../src/game/skillrun.js', import.meta.url), 'utf8');
const itemTipSource = await readFile(new URL('../../src/ui/itemui.js', import.meta.url), 'utf8');
const inventorySource = await readFile(new URL('../../src/ui/inventory.js', import.meta.url), 'utf8');
const relicProcSource = await readFile(new URL('../../src/game/relicprocs.js', import.meta.url), 'utf8');
const augmentRuntimeSource = await readFile(new URL('../../src/game/augments.js', import.meta.url), 'utf8');
assert.match(playerSource, /this\.world !== castWorld/, 'delayed Echo cancels when its originating world is no longer active');
assert.match(playerSource, /castSkill\(this, sk, L, castX, castY, \{ echo: true/, 'Echo replays the original target and does not enter the player cast/echo roll a second time');
assert.doesNotMatch(augmentRuntimeSource, /case ['"]echo['"]/, 'minion and pet hit processing has no Echo trigger path');
assert.match(skillRunSource, /aug\.multiply && !baseSk\.capabilities\?\.summoning/, 'summons do not turn a capacity affix into extra units per cast');
assert.match(playerSource, /this\.refreshSummonAffixBonuses\(\)/, 'equipment recomputation refreshes living summon bonuses');
assert.match(playerSource, /equipment-affix-activation-rejected|equipment-affix-multiplicity-allocation/, 'compatibility and assignment diagnostics use the existing unified stream');
assert.match(itemTipSource, /describeAugment\(a,/, 'item tooltips use contextual skill descriptions');
assert.match(inventorySource, /describeAugment\(augment,/, 'equipment breakdown uses the same contextual skill descriptions');
assert.match(relicProcSource, /d\.affixBaseDamage = dmg/, 'persistent relic summons refresh their unbuffed baseline before applying a changed affix');

console.log(`Equipment affix and summon compatibility passed: ${Object.keys(CLASS_SKILLS).length} classes, ${allSkills.length} skills, ${allSkills.filter((s) => s.capabilities.summoning).length} summon abilities, ${allSkills.filter((s) => s.capabilities.movement).length} movement abilities.`);
