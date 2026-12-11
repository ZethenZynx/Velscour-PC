import { CLASSES } from '../data/classes.js';
import { JEWELRY_SLOTS, RING_SLOTS, TRINKET_SLOTS, SLOTS, WEAPONS, canEquipItem, equipmentTierOf, fitsSlot, gemStats, itemArmor, itemDmg, itemStats, socketCapacityOf } from '../data/items.js';
import { COVENANT_BY_ID, PIECE_BY_ID, glyphOf, relicBonuses } from '../data/relics.js';
import { SKILLS } from '../data/skills.js';
import { AUGMENTS } from '../data/rings.js';
import { armorDiv } from '../data/depth.js';

export const EQUIPMENT_RECOMMENDATION_TYPES = Object.freeze({
  purple: 'Class Set', blue: 'Skill Synergy', green: 'Direct Upgrade', yellow: 'Stat Upgrade', orange: 'Progression Upgrade', red: 'Worst Downgrade',
});
const PRIORITY = ['purple', 'blue', 'green', 'yellow', 'orange', 'red'];
const ELEMENT_STAT = Object.freeze({
  phys:'physPct', physical:'physPct', fire:'firePct', cold:'coldPct', ice:'coldPct',
  light:'lightPct', lightning:'lightPct', poison:'poisonPct', arcane:'arcanePct',
  holy:'holyPct', shadow:'shadowPct', blood:'bloodPct', acid:'acidPct',
});
export const EQUIPMENT_RECOMMENDATION_CATEGORIES = Object.freeze(['green', 'yellow', 'orange', 'blue', 'purple', 'red']);
export const DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES = Object.freeze(Object.fromEntries(EQUIPMENT_RECOMMENDATION_CATEGORIES.map((id) => [id, true])));
export const EQUIPMENT_UPGRADE_EPSILON = 0.005;
export const EQUIPMENT_MEANINGFUL_RELATIVE_DELTA = 0.005;
const BOSS_ENCOUNTER_SHARE = 0.2;
// Magnitude bands are measured against the current loadout score. Changes
// below 0.5% are neutral; 2-8%, and 8%+ are moderate and major.
export const EQUIPMENT_CHANGE_BANDS = Object.freeze({ neutral: EQUIPMENT_UPGRADE_EPSILON, moderate: 0.02, major: 0.08 });
let cachedCharacter = null;
let cachedSignature = '';
let cachedRecommendations = new Map();
let dirty = true;

export function invalidateEquipmentRecommendations() { dirty = true; }

function itemSnapshot(item) {
  if (!item) return null;
  return [item.type, item.slot, item.base, item.ilvl, equipmentTierOf(item), item.tier, item.req, item.upg, item.armor, item.dmg,
    item.sockets, item.maxSockets, item.locked, item.unid, item.cset, item.relic, item.rid, item.affixes, item.enchant, item.gems, item.aug, item.legendary, item.artId];
}

function stateSignature(character, categories) {
  return JSON.stringify({
    classId: character?.classId, level: character?.level, attrs: character?.attrs,
    skills: character?.skills, bar: character?.bar,
    equip: SLOTS.map((slot) => [slot, itemSnapshot(character?.equip?.[slot])]),
    bag: (character?.bag || []).map(itemSnapshot), categories,
  });
}

function weaponDps(item) {
  if (!Array.isArray(item?.dmg)) return null;
  const damage = itemDmg(item);
  const speed = Number(WEAPONS[item.base]?.spd) || 1;
  let attackSpeed = 0;
  try { attackSpeed = itemStats(item).filter(([stat]) => stat === 'atkSpeed').reduce((sum, [, value]) => sum + (Number(value) || 0), 0); } catch { /* older item records may omit optional arrays */ }
  return ((damage[0] + damage[1]) / 2) * speed * (1 + attackSpeed / 100);
}

function isAccessory(item) { return item?.slot === 'ring' || item?.slot === 'necklace' || item?.slot === 'trinket' || item?.slot === 'classRelic'; }

function equipmentGroup(slot) { return RING_SLOTS.includes(slot) ? 'rings' : JEWELRY_SLOTS.includes(slot) ? 'necklace' : TRINKET_SLOTS.includes(slot) ? 'trinkets' : slot === 'classRelic' ? 'classRelics' : slot; }
function equipmentTier(item) { return equipmentTierOf(item); }

/** Item contribution with freely transferable socketed gem stats removed. */
export function equipmentStatsWithoutSocketedGemBonuses(item, classId = null) {
  if (!item || item.type !== 'gear') return [];
  const safe = { ...item, affixes: Array.isArray(item.affixes) ? item.affixes : [], enchant: Array.isArray(item.enchant) ? item.enchant : [], gems: Array.isArray(item.gems) ? item.gems : [] };
  let pairs;
  try { pairs = itemStats(safe, classId); } catch { return []; }
  const totals = new Map();
  for (const [stat, value] of pairs) totals.set(stat, (totals.get(stat) || 0) + (Number(value) || 0));
  for (const gem of safe.gems) {
    if (!gem?.gem) continue;
    try {
      for (const [stat, value] of gemStats(gem.gem, gem.tier, safe.slot)) totals.set(stat, (totals.get(stat) || 0) - (Number(value) || 0));
    } catch { /* ignore malformed legacy socket records */ }
  }
  return [...totals].filter(([, value]) => Math.abs(value) > 1e-9);
}

/** Color band for a whole-loadout score change returned by bestJewelryReplacement. */
export function equipmentChangeBand(delta, currentScore = 0) {
  const change = Number(delta) || 0;
  const baseline = Math.abs(Number(currentScore) || 0);
  const relative = Math.abs(change) / Math.max(1, baseline);
  if (!Number.isFinite(relative) || Math.abs(change) <= Math.max(EQUIPMENT_CHANGE_BANDS.neutral, baseline * EQUIPMENT_MEANINGFUL_RELATIVE_DELTA)) return 'neutral';
  const magnitude = relative >= EQUIPMENT_CHANGE_BANDS.major ? 'major' : relative >= EQUIPMENT_CHANGE_BANDS.moderate ? 'moderate' : 'minor';
  if (change < 0) return magnitude === 'major' ? 'severe-down' : `${magnitude}-down`;
  return `${magnitude}-up`;
}

/** Whether a completed equipped Glyphword can be rebuilt in the replacement's maximum socket capacity. */
export function canRecreateGlyphword(replacement, equippedItem) {
  const glyph = glyphOf(equippedItem);
  if (!glyph || !replacement || replacement.type !== 'gear' || replacement.slot !== equippedItem.slot
    || replacement.relic === 'cov' || equipmentTierOf(replacement) !== 0) return false;
  try { return socketCapacityOf(replacement) >= glyph.sig.length; } catch { return false; }
}

function equipmentProgressionValue(item) {
  if (!item) return 0;
  let value = 0;
  try {
    value += Math.min(10, socketCapacityOf(item)) * 0.00025;
    value += Math.min(10, Math.max(0, Number(item.sockets) || 0)) * 0.00015;
  } catch { /* legacy items can lack socket metadata */ }
  // Tier and item level are comparison context, not standalone power. Their
  // actual generated stats and unlocked socket potential carry the value.
  return value;
}

// Equipment value is a marginal utility over the resulting complete loadout.
// Formula caps and class/skill relevance mirror Player.stat setup; stat families
// are normalized independently so unrelated raw values are not simply added.
function evaluateEquipmentLoadout(character, replacementSlot, replacementItem, includeBreakdown = false) {
  const values = Object.create(null);
  let equippedArmor = 0;
  const equipment = { ...(character.equip || {}), [replacementSlot]: replacementItem || null };
  for (const slot of SLOTS) {
    const item = equipment[slot];
    if (!item) continue;
    equippedArmor += itemArmor(item);
    let pairs = [];
    pairs = equipmentStatsWithoutSocketedGemBonuses(item, character.classId);
    for (const [key, value] of pairs) values[key] = (values[key] || 0) + (Number(value) || 0);
    // If the old completed Glyphword fits on the replacement, treat it as
    // transferable potential rather than charging a false loss in the score.
    const oldItem = slot === replacementSlot ? character.equip?.[slot] : null;
    if (oldItem && item === replacementItem && glyphOf(oldItem) && !glyphOf(item) && canRecreateGlyphword(item, oldItem)) {
      const glyphOnly = { ...oldItem, affixes: [], enchant: [], legendary: null };
      for (const [key, value] of equipmentStatsWithoutSocketedGemBonuses(glyphOnly, character.classId)) values[key] = (values[key] || 0) + (Number(value) || 0);
    }
  }
  // Tier, level and sockets add only a small potential value; rolled stats and
  // base armor/damage remain the material contributors for every equipment slot.
  let equipmentProgression = 0;
  for (const slot of SLOTS) {
    const equipped = equipment[slot];
    if (!equipped) continue;
    equipmentProgression += equipmentProgressionValue(equipped);
  }
  // Set bonuses are part of the resulting loadout. Including their actual
  // stat lines prevents a ring swap from being recommended on isolated item
  // stats while silently breaking a valuable two-, three-, four- or five-piece
  // bonus. Fixed bonuses from other equipment cancel between the two scores.
  let setBonuses = [];
  try { setBonuses = relicBonuses(equipment).stats; } catch { /* tolerate older partial set records */ }
  for (const [key, value] of setBonuses) values[key] = (values[key] || 0) + (Number(value) || 0);
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const primary = CLASSES[character.classId]?.primary;
  const classInfo = CLASSES[character.classId] || {};
  const level = Math.max(1, Number(character.level) || 1);
  const learned = Object.entries(character.skills || {}).filter(([, rank]) => Number(rank) > 0).map(([id]) => id);
  const stats = character.attrs || {};
  const primaryAttr = (Number(stats[primary]) || 0) + (values[primary] || 0) + (values.allAttr || 0);
  const str = (Number(stats.str) || 0) + (values.str || 0) + (values.allAttr || 0);
  const dex = (Number(stats.dex) || 0) + (values.dex || 0) + (values.allAttr || 0);
  const int = (Number(stats.int) || 0) + (values.int || 0) + (values.allAttr || 0);
  const vit = (Number(stats.vit) || 0) + (values.vit || 0) + (values.allAttr || 0);
  const rawCrit = 5 + dex * 0.1 + (values.critChance || 0);
  const crit = Math.min(75, rawCrit);
  const critOverflow = Math.max(0, rawCrit - 75) * 2; // game's overflow becomes +2% crit damage per point
  const cdr = clamp(values.cdr || 0, 0, 60);
  const attackSpeed = clamp(dex * 0.3 + (values.atkSpeed || 0), 0, 150);
  const castSpeed = clamp(int * 0.1 + (values.castSpeed || 0), 0, 150);
  const moveSpeed = clamp(values.moveSpeed || 0, 0, 80);
  const block = clamp(values.block || 0, 0, 60);
  const reduce = clamp(values.reduce || 0, 0, 60);
  const resistance = (key) => key === 'resMagic'
    ? clamp(Math.round(((values.resAll || 0) + Math.round((level - 1) * 0.2)) * 0.75), -100, 75)
    : clamp((values[key] || 0) + (key === 'resAll' ? 0 : (values.resAll || 0)) + Math.round((level - 1) * 0.2), -100, 75);
  const learnedSkills = learned.map((id) => SKILLS[id]).filter(Boolean);
  const damagingSkills = learnedSkills.filter((skill) => skill.capabilities?.damage);
  const equippedDamageSkills = damagingSkills.filter((skill) => (character.bar || []).includes(skill.id));
  const buildDamageSkills = equippedDamageSkills.length ? equippedDamageSkills : damagingSkills;
  const speedSkills = buildDamageSkills;
  const speedSkillCount = speedSkills.length;
  const attackSpeedShare = speedSkillCount ? speedSkills.filter((skill) => skill.attack).length / speedSkillCount : 0;
  const castSpeedShare = speedSkillCount ? 1 - attackSpeedShare : 0;
  const relevantElementKeys = buildDamageSkills.map((skill) => ELEMENT_STAT[String(skill.el || '').toLowerCase()]).filter(Boolean);
  const classElementKey = ELEMENT_STAT[String(classInfo.element || '').toLowerCase()];
  const elementWeights = new Map();
  if (relevantElementKeys.length) {
    const weight = 1 / relevantElementKeys.length;
    for (const key of relevantElementKeys) elementWeights.set(key, (elementWeights.get(key) || 0) + weight);
  } else if (classElementKey) elementWeights.set(classElementKey, 1);
  const learnedTreeCount = (treeIndex) => learnedSkills.filter((skill) => skill.tree === treeIndex).length;
  const projectileSkills = learnedSkills.filter((skill) => ['proj', 'rain', 'beam', 'strike'].includes(skill.kind)).length;
  const areaSkills = learnedSkills.filter((skill) => ['zone', 'nova', 'rain', 'whirl', 'orbit', 'fissure'].includes(skill.kind)).length;
  let score = 0;
  const contributions = includeBreakdown ? Object.create(null) : null;
  const addScore = (key, amount) => { score += amount; if (contributions) contributions[key] = (contributions[key] || 0) + amount; };
  addScore('socketPotential', equipmentProgression);
  const add = (key, value, weight, scale = 100, cap = Infinity) => { addScore(key, weight * clamp(value, 0, cap) / scale); };
  add('primary', primaryAttr, 1, 100); // +1% class damage per primary point
  const baseHp = Math.max(1, Number(classInfo.life || 0) + (level - 1) * (Number(classInfo.lifeLvl) || 0) + Math.round((level - 1) ** 2 * 0.45) + vit * 6 + (values.life || 0));
  const referenceHp = Math.max(1, Number(classInfo.life || 0) + (level - 1) * (Number(classInfo.lifeLvl) || 0) + Math.round((level - 1) ** 2 * 0.45) + (Number(stats.vit) || 0) * 6);
  addScore('health', 0.9 * (baseHp * (1 + (values.lifePct || 0) / 100)) / referenceHp);
  const baseMana = Math.max(1, Number(classInfo.mana || 0) + (level - 1) * (Number(classInfo.manaLvl) || 0) + (Number(stats.int) || 0) * 2);
  const effectiveMana = Number(classInfo.mana || 0) + (level - 1) * (Number(classInfo.manaLvl) || 0) + int * 2 + (values.mana || 0);
  addScore('mana', 0.3 * effectiveMana / baseMana);
  const baseManaRegen = Math.max(0.1, 1 + level * 0.04 + (Number(stats.int) || 0) * 0.04);
  const manaRegen = (1 + level * 0.04 + int * 0.04 + (values.manaRegen || 0)) * (1 + (values.manaRegenPct || 0) / 100);
  addScore('manaRegeneration', 0.25 * manaRegen / baseManaRegen);
  const weapon = equipment.weapon;
  const currentWeaponDps = Math.max(1, weaponDps(character.equip?.weapon) || 100);
  addScore('weaponDps', 1.15 * Math.max(0, weaponDps(weapon) || 0) / currentWeaponDps);
  const offhandDps = weaponDps(equipment.offhand);
  if (offhandDps) addScore('offhandDps', 0.45 * offhandDps / Math.max(1, weaponDps(character.equip?.offhand) || 100));
  const weaponFlatPct = weapon ? ((values.flatDmg || 0) * (Number(WEAPONS[weapon.base]?.spd) || 1) / Math.max(1, weaponDps(weapon))) * 100 : 0;
  const buildElementDamage = [...elementWeights].reduce((sum, [key, weight]) => sum + (values[key] || 0) * weight, 0);
  add('damage', (values.dmgPct || 0) * 0.35 + buildElementDamage * 0.25 + weaponFlatPct, 1.15, 100);
  const learnedAbilityPower = learnedSkills.reduce((best, skill) => Math.max(best,
    (Number(values[`skillDamage:${skill.id}`]) || 0) + (Number(values[`skillCooldown:${skill.id}`]) || 0)), 0);
  addScore('learnedAbilityPower', learnedAbilityPower / 100 * 0.35); // Class Relics matter only for abilities the character has learned.
  add('critical', crit + ((values.critDmg || 0) + critOverflow) * 0.35, 0.8, 100);
  // Speed is valuable only for the attack/cast mix of learned damaging skills.
  // Crediting Dexterity's attack-speed conversion to a spell-only build made
  // small crit gains outweigh large life and armor losses in comparisons.
  add('attackSpeed', attackSpeed, 0.85 * attackSpeedShare, 100);
  add('castSpeed', castSpeed, 0.9 * castSpeedShare, 100);
  add('cooldown', cdr, 0.8, 100);
  const armorValue = Math.max(0, (equippedArmor + (values.armor || 0) + str + (level - 1) * 1.5) * (1 + (values.armorPct || 0) / 100));
  const physicalMitigation = armorValue / (armorValue + armorDiv(level));
  addScore('physicalMitigation', 0.75 * physicalMitigation);
  add('reduction', reduce, 1.1, 60);
  for (const key of ['resFire', 'resCold', 'resLight', 'resPoison']) add(key, resistance(key) + 100, 0.45, 175);
  add('resMagic', resistance('resMagic') + 100, 0.35, 175);
  add('block', block, 0.45, 60);
  add('moveSpeed', moveSpeed, 0.3, 80);
  add('lifeRegen', values.lifeRegen || 0, 0.45, Math.max(10, Number(character.level) * 2));
  add('lifeSteal', values.lifeSteal || 0, 0.4, 20);
  add('manaSteal', values.manaSteal || 0, 0.3, 20);
  add('loot', (values.magicFind || 0) + (values.goldFind || 0) * 0.7, 0.25, 250);
  add('experience', values.xpPct || 0, 0.2, 100);
  add('bossDamage', values.bossDmg || 0, 0.45 * BOSS_ENCOUNTER_SHARE, 100);
  add('summons', values.summonPct || 0, learnedSkills.some((skill) => skill.kind === 'summon') ? 0.75 : 0.2, 100);
  add('area', (values.areaPct || 0) * (areaSkills ? 1 : 0.25), 0.55, 100);
  add('projectile', ((values.extraProj || 0) * 12 + (values.pierce || 0) * 8 + (values.chainPlus || 0) * 8 + (values.splitChance || 0) * 0.12 + (values.echoChance || 0) * 0.12 + (values.projSpeed || 0) * 0.25) * (projectileSkills ? 1 : 0.3), 0.5, 100);
  add('thorns', values.thorns || 0, 0.25, Math.max(10, Number(character.level) * 0.2));
  add('skillRanks', (values.skillsAll || 0) * Math.min(3, learned.length) + [0, 1, 2, 3].reduce((sum, i) => sum + (values[`skillTree${i}`] || 0) * learnedTreeCount(i), 0), 0.55, Math.max(1, learned.length * 3));
  let augmentScore = 0;
  for (const item of Object.values(equipment)) for (const augment of item?.aug || []) {
    if (!augment || !AUGMENTS[augment.id]) continue;
    const targets = augment.sk
      ? Number(learned.includes(augment.sk) || Number(character.skills?.[augment.sk]) > 0) * (assignedAugmentSkill(character, augment.sk) ? 1.5 : 1)
      : augment.kind
        ? Math.min(3, learnedSkills.filter((skill) => skill.kind === augment.kind).length)
        : 0;
    if (!targets) continue;
    const hitShare = Number(AUGMENTS[augment.id].hit?.(Number(augment.pow) || 1)?.[0]) || 0;
    augmentScore += targets * (0.12 + Math.min(0.8, hitShare) * 0.3 + (augment.id === 'colossus' && learnedSkills.some((skill) => skill.kind === 'summon') ? 0.2 : 0));
  }
  addScore('learnedSkillAugments', augmentScore);
  return includeBreakdown ? { score, contributions, armorValue, physicalMitigation, bossEncounterShare:BOSS_ENCOUNTER_SHARE } : score;
}

export function equipmentLoadoutScore(character, replacementSlot, replacementItem) {
  return evaluateEquipmentLoadout(character, replacementSlot, replacementItem, false);
}

/** Diagnostic score decomposition used by comparison regressions and tooltip verification. */
export function equipmentLoadoutScoreBreakdown(character, replacementSlot, replacementItem) {
  return evaluateEquipmentLoadout(character, replacementSlot, replacementItem, true);
}

/** Choose the best compatible ring slot by the change to the full character
 * equipment score, including class-relevant stats, gems, augments and active
 * set bonuses. Empty slots win before replacements; locked rings are protected.
 */
export function bestRingReplacement(character, item) {
  if (!character?.equip || !item || item.type !== 'gear' || item.slot !== 'ring' || item.locked) return null;
  const eligible = RING_SLOTS.filter((slot) => fitsSlot(item, slot, character.classId) && canEquipItem(character, item, slot));
  const empty = eligible.find((slot) => !character.equip[slot]);
  if (empty) {
    const currentScore = equipmentLoadoutScore(character, empty, null);
    const candidateScore = equipmentLoadoutScore(character, empty, item);
    return { slot: empty, equipped: null, currentScore, candidateScore, delta: candidateScore - currentScore };
  }
  const choices = eligible.map((slot) => {
    const equipped = character.equip[slot];
    if (!equipped || equipped.locked) return null;
    const currentScore = equipmentLoadoutScore(character, slot, equipped);
    const candidateScore = equipmentLoadoutScore(character, slot, item);
    return { slot, equipped, currentScore, candidateScore, delta: candidateScore - currentScore,
      socketDelta: Math.max(0, socketCapacityOf(item) - (item.gems?.length || 0)) - Math.max(0, socketCapacityOf(equipped) - (equipped.gems?.length || 0)),
      tierDelta: equipmentTier(item) - equipmentTier(equipped), levelDelta: (Number(item.ilvl) || 0) - (Number(equipped.ilvl) || 0) };
  }).filter(Boolean);
  choices.sort((a, b) => b.delta - a.delta || b.socketDelta - a.socketDelta || b.tierDelta - a.tierDelta || b.levelDelta - a.levelDelta || RING_SLOTS.indexOf(a.slot) - RING_SLOTS.indexOf(b.slot));
  return choices[0] || null;
}

/** Ring and necklace comparisons share the same complete-loadout scoring used by highlights and smart equip. */
export function bestJewelryReplacement(character, item) {
  if (item?.slot === 'ring') return bestRingReplacement(character, item);
  if (!character?.equip || !item || item.type !== 'gear' || item.slot !== 'necklace' || item.locked
    || !fitsSlot(item, 'necklace', character.classId) || !canEquipItem(character, item, 'necklace')) return null;
  const slot = 'necklace', equipped = character.equip[slot] || null;
  if (equipped?.locked) return null;
  const currentScore = equipmentLoadoutScore(character, slot, equipped);
  const candidateScore = equipmentLoadoutScore(character, slot, item);
  return { slot, equipped, currentScore, candidateScore, delta: candidateScore - currentScore,
    socketDelta: Math.max(0, socketCapacityOf(item) - (item.gems?.length || 0)) - Math.max(0, socketCapacityOf(equipped) - (equipped?.gems?.length || 0)),
    tierDelta: equipmentTier(item) - equipmentTier(equipped), levelDelta: (Number(item.ilvl) || 0) - (Number(equipped?.ilvl) || 0) };
}

/** One authoritative best-slot comparison for every equippable gear type. */
export function bestEquipmentReplacement(character, item) {
  if (item?.slot === 'ring' || item?.slot === 'necklace') return bestJewelryReplacement(character, item);
  if (!character?.equip || !item || item.type !== 'gear' || item.locked || item.unid) return null;
  const slots = slotsForItem(character, item);
  if (!slots.length) return null;
  const choices = slots.filter((slot) => !character.equip[slot] || !character.equip[slot].locked).map((slot) => {
    const equipped = character.equip[slot] || null;
    let currentScore = equipmentLoadoutScore(character, slot, equipped);
    let candidateScore = equipmentLoadoutScore(character, slot, item);
    if (item.slot === 'trinket' && equipped?.legendary && item.legendary !== equipped.legendary) {
      // A different named legendary is a situational choice. Do not let tier,
      // level, or socket progression alone make its whole-loadout delta positive.
      currentScore -= equipmentProgressionValue(equipped);
      candidateScore -= equipmentProgressionValue(item);
    }
    return { slot, equipped, currentScore, candidateScore, delta:candidateScore-currentScore,
      socketDelta:Math.max(0,socketCapacityOf(item)-(item.gems?.length||0))-Math.max(0,socketCapacityOf(equipped)-(equipped?.gems?.length||0)),
      tierDelta:equipmentTier(item)-equipmentTier(equipped), levelDelta:(Number(item.ilvl)||0)-(Number(equipped?.ilvl)||0) };
  });
  const empty = choices.find((choice) => !choice.equipped);
  if (empty) return empty;
  choices.sort((a,b)=>b.delta-a.delta||b.socketDelta-a.socketDelta||b.tierDelta-a.tierDelta||b.levelDelta-a.levelDelta||SLOTS.indexOf(a.slot)-SLOTS.indexOf(b.slot));
  return choices[0] || null;
}

function assignedAugmentSkill(character, skillId) { return (character.bar || []).includes(skillId); }

function slotsForItem(character, item) {
  // Keep selector candidates within the item's real equipment family. The
  // general fitsSlot helper intentionally treats class relics as class-bound,
  // which is broader than the single classRelic inventory slot needed here.
  let candidates;
  if (item?.slot === 'ring') candidates = RING_SLOTS;
  else if (item?.slot === 'trinket') candidates = TRINKET_SLOTS;
  else if (item?.slot === 'classRelic') candidates = item.classId === character?.classId ? ['classRelic'] : [];
  else if (item?.slot === 'weapon' && character?.classId && canEquipItem(character, item, 'offhand')) candidates = ['weapon', 'offhand'];
  else candidates = [item?.slot];
  return candidates.filter((slot) => SLOTS.includes(slot) && fitsSlot(item, slot, character.classId) && canEquipItem(character, item, slot));
}

function bestOpportunity(character, item, slots) {
  const replacement = bestEquipmentReplacement(character, item);
  if (!replacement) return null;
  slots = [replacement.slot];
  let best = null;
  for (const slot of slots) {
    const equipped = replacement.equipped;
    // Distinct legendary trinket powers are situational build choices; don't
    // award a universal glow simply because their numeric stat bundles differ.
    if (item.slot === 'trinket' && equipped?.legendary && item.legendary !== equipped.legendary
      && replacement.delta <= Math.max(EQUIPMENT_UPGRADE_EPSILON, Math.abs(replacement.currentScore) * EQUIPMENT_MEANINGFUL_RELATIVE_DELTA)) continue;
    const ilvl = Math.max(0, Number(item.ilvl) || 0);
    const oldIlvl = Math.max(0, Number(equipped?.ilvl) || 0);
    const tier = equipmentTier(item);
    const oldTier = equipmentTier(equipped);
    const current = { kind:'effectiveness', value:replacement.currentScore };
    const candidate = { kind:'effectiveness', value:replacement.candidateScore };
    let type = null, score = 0;
    const delta = candidate && current ? candidate.value - current.value : 0;
    const meaningfulDelta = Math.max(EQUIPMENT_UPGRADE_EPSILON, Math.abs(current?.value || 0) * EQUIPMENT_MEANINGFUL_RELATIVE_DELTA);
    if (candidate && current && candidate.kind === current.kind && delta > meaningfulDelta) {
      // The Shift tooltip's magnitude band and Direct Upgrade highlight use
      // the same positive whole-loadout threshold, independent of tier/ilvl.
      type = 'green';
      score = delta / Math.max(0.01, Math.abs(current.value));
    } else if (equipped && candidate && current && candidate.kind === current.kind) {
      const relativeDelta = delta / Math.max(0.01, Math.abs(current.value));
      const levelDelta = ilvl - oldIlvl, tierDelta = tier - oldTier;
      if ((levelDelta > 0 || tierDelta > 0) && delta >= -meaningfulDelta && delta <= meaningfulDelta) {
        type = 'orange';
        const progressionGain = Math.max(0, levelDelta) / Math.max(1, oldIlvl) + Math.max(0, tierDelta) / Math.max(1, oldTier + 1) * 0.15;
        score = progressionGain - Math.max(0, -relativeDelta) * 0.001;
      }
    }
    if (type && (!best || score > best.score || (score === best.score && slot.localeCompare(best.slot) < 0))) {
      const secondaryDelta = equipped ? delta : 0;
      best = { type, score, slot, equipped, current, candidate, ilvl, oldIlvl, tier, oldTier, secondaryDelta, delta };
    }
  }
  return best;
}

function classSetFor(character, item) {
  const setId = item?.cset;
  const set = setId ? COVENANT_BY_ID[setId] : null;
  const piece = item?.rid ? PIECE_BY_ID[item.rid] : null;
  if (!set || piece?.set !== setId) return null;
  const restrictions = [set, piece].map((record) => {
    if (Array.isArray(record.classes)) return record.classes;
    return record.classId ? [record.classId] : null;
  }).filter(Boolean);
  // A set is purple only when its authoritative set/piece definition names
  // the intended class. Untagged, shared sets remain eligible for normal
  // direct/stat/progression recommendations.
  if (!restrictions.length || restrictions.some((classes) => !classes.includes(character.classId))) return null;
  const worn = Object.values(character.equip || {}).filter((equipped) => equipped?.cset === setId).length;
  const nextBonus = [2, 3, 4, 5].find((threshold) => threshold > worn);
  return { set, worn, nextBonus, score: worn * 10 + (nextBonus ? 1 : 0) };
}

function skillSynergy(character, item) {
  const learned = character.skills || {};
  const assigned = new Set((character.bar || []).filter(Boolean));
  const targets = new Set();
  const learnedForClass = Object.entries(SKILLS).filter(([id, skill]) => skill.classId === character.classId && Number(learned[id]) > 0);
  let modifierStrength = 0;
  // Item stats can directly augment one learned skill, a learned skill tree,
  // or all of this character's learned skills. Unrelated class/skill modifiers
  // do not make an item eligible for Skill Synergy.
  const stats = equipmentStatsWithoutSocketedGemBonuses(item, character.classId);
  for (const [stat, rawValue] of stats) {
    const value = Number(rawValue) || 0;
    const skillId = /^(?:skillDamage|skillCooldown):/.test(String(stat)) ? String(stat).slice(String(stat).indexOf(':') + 1) : null;
    if (skillId && learnedForClass.some(([id]) => id === skillId)) {
      targets.add(skillId);
      modifierStrength += Math.max(0, value);
    } else if (stat === 'skillsAll' && learnedForClass.length) {
      for (const [id] of learnedForClass) targets.add(id);
      modifierStrength += Math.max(0, value) * learnedForClass.length;
    } else {
      const match = /^skillTree([0-3])$/.exec(String(stat));
      if (match) {
        const tree = Number(match[1]);
        const inTree = learnedForClass.filter(([, skill]) => skill.tree === tree);
        if (inTree.length) {
          for (const [id] of inTree) targets.add(id);
          modifierStrength += Math.max(0, value) * inTree.length;
        }
      }
    }
  }
  for (const augment of item.aug || []) {
    if (!AUGMENTS[augment?.id]) continue;
    const id = augment?.sk || augment?.skillId;
    const strength = Math.max(0, Number(AUGMENTS[augment.id].hit?.(Number(augment.pow) || 1)?.[0]) || 0);
    if (id && SKILLS[id]?.classId === character.classId && Number(learned[id]) > 0) {
      targets.add(id);
      modifierStrength += strength;
    }
  }
  if (!targets.size) return null;
  const activeCount = [...targets].filter((id) => assigned.has(id)).length;
  return { targets: [...targets], activeCount, modifierStrength, score: activeCount * 100 + targets.size + Math.min(50, modifierStrength) };
}

function formatNumber(value) {
  return Number.isFinite(value) ? (Math.abs(value) >= 100 ? Math.round(value).toLocaleString() : (Math.round(value * 10) / 10).toString()) : '0';
}

function formatLoadoutDelta(value) {
  return Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(4)}` : '+0.0000';
}

function upgradeReason(type, opportunity, character) {
  const name = opportunity.equipped?.uname || opportunity.equipped?.rname || opportunity.equipped?.baseName || opportunity.equipped?.base || 'empty slot';
  const delta = opportunity.candidate && opportunity.current ? opportunity.candidate.value - opportunity.current.value : opportunity.candidate?.value || 0;
  const statLabel = opportunity.candidate?.kind === 'damage' ? 'weapon DPS' : opportunity.candidate?.kind === 'effectiveness' ? 'whole-loadout value' : 'armor';
  const target = opportunity.slot.startsWith('ring') ? `Ring ${opportunity.slot.slice(4)}` : opportunity.slot === 'necklace' ? 'Necklace' : opportunity.slot;
  const levelDelta = opportunity.ilvl - opportunity.oldIlvl;
  const tierDelta = opportunity.tier - opportunity.oldTier;
  const progression = `${levelDelta >= 0 ? '+' : ''}${levelDelta} item level, ${tierDelta >= 0 ? '+' : ''}${tierDelta} equipment tier`;
  const deltaText = opportunity.candidate?.kind === 'effectiveness' ? formatLoadoutDelta(delta) : `+${formatNumber(delta)}`;
  if (type === 'green') return opportunity.equipped
    ? `Direct Upgrade - best replacement is ${target}; ${deltaText} ${statLabel}; ${progression} vs. ${name}.`
    : `Direct Upgrade - fills your empty ${opportunity.slot} slot with ${deltaText} ${statLabel} (${progression}).`;
  if (type === 'yellow') return `Stat Upgrade - best replacement is ${target}; ${deltaText} ${statLabel}; ${progression} vs. ${name}.`;
  if (type === 'orange') return `Progression Upgrade - ${progression}; ${formatNumber(Math.abs(delta))} lower ${statLabel} vs. ${name}.`;
  return `${EQUIPMENT_RECOMMENDATION_TYPES[type]} for ${CLASSES[character.classId]?.name || character.classId}.`;
}

function skillReason(synergy) {
  const names = synergy.targets.map((id) => SKILLS[id]?.name).filter(Boolean);
  return `Skill Synergy — directly improves ${names.join(', ')}.`;
}

function progressionContext(character, item, opportunity, slots) {
  let slot = opportunity?.slot || null;
  if (!slot && isAccessory(item)) {
    const occupied = slots.filter((candidate) => character.equip?.[candidate]);
    if (occupied.length) slot = occupied.sort((a, b) => equipmentLoadoutScore(character, a, character.equip[a]) - equipmentLoadoutScore(character, b, character.equip[b]))[0];
  }
  if (!slot) slot = slots.find((candidate) => character.equip?.[candidate]) || slots[0];
  const equipped = slot ? character.equip?.[slot] : null;
  if (!equipped) return `Item level ${Number(item.ilvl) || 0}, equipment tier ${equipmentTier(item)}.`;
  const levelDelta = (Number(item.ilvl) || 0) - (Number(equipped.ilvl) || 0);
  const tierDelta = equipmentTier(item) - equipmentTier(equipped);
  return `${levelDelta >= 0 ? '+' : ''}${levelDelta} item level, ${tierDelta >= 0 ? '+' : ''}${tierDelta} equipment tier vs. ${equipped.uname || equipped.rname || equipped.baseName || equipped.base || slot}.`;
}

function downgradeCandidate(item, opportunity, synergy, setMatch) {
  if (!opportunity?.equipped || !opportunity.current || !opportunity.candidate || opportunity.current.kind !== opportunity.candidate.kind || synergy || setMatch) return null;
  const meaningfulDelta = Math.max(EQUIPMENT_UPGRADE_EPSILON, Math.abs(opportunity.current.value) * EQUIPMENT_MEANINGFUL_RELATIVE_DELTA);
  if (Math.abs(opportunity.current.value - opportunity.candidate.value) <= meaningfulDelta) return null;
  const statRatio = opportunity.candidate.value / Math.max(1, opportunity.current.value);
  const levelDelta = opportunity.ilvl - opportunity.oldIlvl;
  const tierDelta = opportunity.tier - opportunity.oldTier;
  const stats = (gear) => JSON.stringify(equipmentStatsWithoutSocketedGemBonuses(gear, null).sort(([a],[b])=>String(a).localeCompare(String(b))));
  const damage = (gear) => gear?.dmg ? itemDmg(gear).join(':') : '';
  if (levelDelta === 0 && tierDelta < 0 && itemArmor(item) === itemArmor(opportunity.equipped)
    && damage(item) === damage(opportunity.equipped) && stats(item) === stats(opportunity.equipped)
    && socketCapacityOf(item) === socketCapacityOf(opportunity.equipped)) return null;
  // Red means the item loses on both of its comparable primary measures. Keep
  // the threshold at an actual downgrade; a large arbitrary ratio hid ordinary
  // but still genuine worse gear from the player.
  if (statRatio >= 1 || levelDelta > 0 || tierDelta > 0 || (levelDelta === 0 && tierDelta === 0)) return null;
  if ((opportunity.secondaryDelta || 0) > 0.001) return null;
  return {
    type: 'red', score: (1 - statRatio) + Math.max(0, opportunity.oldIlvl - opportunity.ilvl) / Math.max(1, opportunity.oldIlvl) + Math.max(0, -tierDelta) / Math.max(1, opportunity.oldTier + 1), slot: opportunity.slot,
    equipped: opportunity.equipped, current: opportunity.current, candidate: opportunity.candidate,
    ilvl: opportunity.ilvl, oldIlvl: opportunity.oldIlvl,
    reason: `Worst Downgrade - ${formatNumber(opportunity.current.value - opportunity.candidate.value)} lower ${opportunity.current.kind === 'damage' ? 'weapon DPS' : opportunity.current.kind === 'effectiveness' ? 'whole-loadout value' : 'armor'}; ${opportunity.oldIlvl - opportunity.ilvl} lower item level and ${opportunity.oldTier - opportunity.tier} lower equipment tier vs. ${opportunity.equipped.uname || opportunity.equipped.baseName || opportunity.equipped.base || 'equipped item'}.`,
  };
}

function worstDowngradeComparison(character, item, slots, synergy, setMatch) {
  if (synergy || setMatch) return null;
  const replacement = bestEquipmentReplacement(character, item);
  const equipped = replacement?.equipped;
  if (!replacement || !equipped) return null;
  const choice = { type:'red', slot:replacement.slot, equipped,
    current:{kind:'effectiveness',value:replacement.currentScore},
    candidate:{kind:'effectiveness',value:replacement.candidateScore},
    ilvl:Number(item.ilvl)||0,oldIlvl:Number(equipped.ilvl)||0,
    tier:equipmentTier(item),oldTier:equipmentTier(equipped),secondaryDelta:replacement.delta };
  return downgradeCandidate(item, choice, synergy, setMatch);
}

function compareCandidates(a, b) {
  return b.score - a.score || a.index - b.index || String(a.slot || '').localeCompare(String(b.slot || ''));
}

function compareSkillSynergyCandidates(a, b) {
  // A genuinely eligible skill synergy should favor higher progression gear;
  // the learned-skill match and modifier strength break ties after tier/level.
  return b.tier - a.tier || b.ilvl - a.ilvl || b.score - a.score || a.index - b.index || String(a.slot || '').localeCompare(String(b.slot || ''));
}

function calculate(character, categories = DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES) {
  const byColor = Object.fromEntries(PRIORITY.map((type) => [type, []]));
  const bag = Array.isArray(character?.bag) ? character.bag : [];
  for (let index = 0; index < bag.length; index++) {
    const item = bag[index];
    if (item?.type !== 'gear' || item.unid || item.locked) continue;
    const slots = slotsForItem(character, item);
    if (!slots.length) continue;
    const opportunity = bestOpportunity(character, item, slots);
    const group = equipmentGroup(opportunity?.slot || slots[0]);
    const setMatch = classSetFor(character, item);
    const synergy = skillSynergy(character, item);
    const progression = progressionContext(character, item, opportunity, slots);
    if (setMatch && categories.purple) byColor.purple.push({ type: 'purple', index, group, slot: opportunity?.slot || slots[0], score: setMatch.score, reason: `Class Set - ${COVENANT_BY_ID[item.cset].name} is designed for ${CLASSES[character.classId]?.name || character.classId}${setMatch.nextBonus ? `; advances toward its ${setMatch.nextBonus}-piece bonus` : ''}. ${progression}` });
    if (synergy && categories.blue) byColor.blue.push({ type: 'blue', index, group, slot: opportunity?.slot || slots[0], tier: equipmentTier(item), ilvl: Number(item.ilvl) || 0, score: synergy.score, reason: `${skillReason(synergy)} ${progression}` });
    if (opportunity?.type === 'green' && categories.yellow && (opportunity.tier < opportunity.oldTier || opportunity.ilvl < opportunity.oldIlvl)) {
      // Keep Stat Upgrade independently selectable when Direct Upgrade is off;
      // with both enabled the green result wins by the established priority.
      byColor.yellow.push({ ...opportunity, type:'yellow', index, group, reason:upgradeReason('yellow', opportunity, character) });
    }
    if (opportunity && categories[opportunity.type]) {
      byColor[opportunity.type].push({ ...opportunity, index, group, reason: upgradeReason(opportunity.type, opportunity, character) });
    }
    const downgrade = worstDowngradeComparison(character, item, slots, synergy, setMatch);
    if (downgrade && categories.red) byColor.red.push({ ...downgrade, index, group: equipmentGroup(downgrade.slot) });
  }
  const selected = new Map();
  for (const type of PRIORITY) {
    byColor[type].sort(type === 'blue' ? compareSkillSynergyCandidates : compareCandidates);
    const usedGroups = new Set();
    for (const candidate of byColor[type]) {
      const selectionGroup = candidate.group === 'rings' ? `rings:${candidate.index}` : candidate.group;
      if (selected.has(candidate.index) || usedGroups.has(selectionGroup)) continue;
      selected.set(candidate.index, { type, reason: candidate.reason, slot: candidate.slot, group: candidate.group, compared: candidate.equipped || null });
      usedGroups.add(selectionGroup);
    }
  }
  return selected;
}

/** Cached until bag, equipment, level, skills, or active skill assignments change. Called only while rendering the inventory UI. */
export function inventoryEquipmentRecommendations(character, enabled = true, categories = DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES) {
  if (!enabled || !character || !Array.isArray(character.bag)) return new Map();
  const normalizedCategories = Object.fromEntries(EQUIPMENT_RECOMMENDATION_CATEGORIES.map((id) => [id, categories?.[id] !== false]));
  const signature = stateSignature(character, normalizedCategories);
  if (dirty || cachedCharacter !== character || signature !== cachedSignature) {
    cachedCharacter = character;
    cachedSignature = signature;
    cachedRecommendations = calculate(character, normalizedCategories);
    dirty = false;
  }
  return cachedRecommendations;
}

export function classSetRecommendationSupport(character, item) { return classSetFor(character, item); }
