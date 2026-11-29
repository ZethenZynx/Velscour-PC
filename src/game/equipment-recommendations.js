import { CLASSES } from '../data/classes.js';
import { SLOTS, WEAPONS, canEquipItem, fitsSlot, itemArmor, itemDmg, itemStats } from '../data/items.js';
import { COVENANT_BY_ID, PIECE_BY_ID } from '../data/relics.js';
import { SKILLS } from '../data/skills.js';

export const EQUIPMENT_RECOMMENDATION_TYPES = Object.freeze({
  purple: 'Class Set', blue: 'Skill Synergy', green: 'Direct Upgrade', yellow: 'Stat Upgrade', orange: 'Item Level Upgrade', red: 'Worst Downgrade',
});
const PRIORITY = ['purple', 'blue', 'green', 'yellow', 'orange', 'red'];
let cachedCharacter = null;
let cachedSignature = '';
let cachedRecommendations = new Map();
let dirty = true;

export function invalidateEquipmentRecommendations() { dirty = true; }

function itemSnapshot(item) {
  if (!item) return null;
  return [item.type, item.slot, item.base, item.ilvl, item.req, item.rarity, item.upg, item.armor, item.dmg,
    item.unid, item.cset, item.relic, item.rid, item.affixes, item.gems, item.aug, item.legendary];
}

function stateSignature(character) {
  return JSON.stringify({
    classId: character?.classId, level: character?.level, attrs: character?.attrs,
    skills: character?.skills, bar: character?.bar,
    equip: SLOTS.map((slot) => [slot, itemSnapshot(character?.equip?.[slot])]),
    bag: (character?.bag || []).map(itemSnapshot),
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

function primaryValue(item) {
  if (Array.isArray(item?.dmg)) return { kind: 'damage', value: weaponDps(item) };
  const armor = Number(item?.armor) ? itemArmor(item) : 0;
  return armor > 0 ? { kind: 'armor', value: armor } : null;
}

function slotsForItem(character, item) {
  return SLOTS.filter((slot) => fitsSlot(item, slot, character.classId) && canEquipItem(character, item, slot));
}

function bestOpportunity(character, item, slots) {
  let best = null;
  for (const slot of slots) {
    const equipped = character.equip?.[slot] || null;
    const current = equipped ? primaryValue(equipped) : null;
    const candidate = primaryValue(item);
    const ilvl = Math.max(0, Number(item.ilvl) || 0);
    const oldIlvl = Math.max(0, Number(equipped?.ilvl) || 0);
    let type = null, score = 0;
    if (!equipped && candidate?.value > 0) { type = 'green'; score = candidate.value; }
    else if (equipped && candidate && current && candidate.kind === current.kind) {
      const delta = candidate.value - current.value;
      if (delta > 0 && ilvl >= oldIlvl) { type = 'green'; score = delta / Math.max(1, current.value); }
      else if (delta > 0 && ilvl < oldIlvl) { type = 'yellow'; score = delta / Math.max(1, current.value) - Math.max(0, oldIlvl - ilvl) / Math.max(1, oldIlvl) * 0.001; }
      else if (ilvl > oldIlvl && delta <= 0) { type = 'orange'; score = (ilvl - oldIlvl) / Math.max(1, oldIlvl) - Math.max(0, -delta / Math.max(1, current.value)) * 0.001; }
    }
    if (type && (!best || score > best.score || (score === best.score && slot.localeCompare(best.slot) < 0))) {
      best = { type, score, slot, equipped, current, candidate, ilvl, oldIlvl };
    }
  }
  return best;
}

function classSetFor(character, item) {
  const setId = item?.cset;
  const set = setId ? COVENANT_BY_ID[setId] : null;
  if (!set || PIECE_BY_ID[item.rid]?.set !== setId) return null;
  const classes = Array.isArray(set.classes) ? set.classes : set.classId ? [set.classId] : [];
  if (!classes.includes(character.classId)) return null;
  const worn = Object.values(character.equip || {}).filter((equipped) => equipped?.cset === setId).length;
  const nextBonus = [2, 3, 4, 5].find((threshold) => threshold > worn);
  return { set, worn, nextBonus, score: worn * 10 + (nextBonus ? 1 : 0) };
}

function skillSynergy(character, item) {
  const learned = character.skills || {};
  const assigned = new Set((character.bar || []).filter(Boolean));
  const targets = new Set();
  for (const augment of item.aug || []) {
    const id = augment?.sk || augment?.skillId;
    if (id && SKILLS[id]?.classId === character.classId && Number(learned[id]) > 0) targets.add(id);
    // Kind-scoped ring augments directly change the behavior of learned skills
    // of that kind, so they are skill synergies too. Generic all-skill augments
    // remain excluded because they are not targeted at the character's skills.
    if (!id && augment?.kind) {
      for (const [skillId, skill] of Object.entries(SKILLS)) {
        if (skill.classId === character.classId && skill.kind === augment.kind && Number(learned[skillId]) > 0) targets.add(skillId);
      }
    }
  }
  if (!targets.size) return null;
  const activeCount = [...targets].filter((id) => assigned.has(id)).length;
  return { targets: [...targets], activeCount, score: activeCount * 100 + targets.size };
}

function formatNumber(value) {
  return Number.isFinite(value) ? (Math.abs(value) >= 100 ? Math.round(value).toLocaleString() : (Math.round(value * 10) / 10).toString()) : '0';
}

function upgradeReason(type, opportunity, character) {
  const name = opportunity.equipped?.uname || opportunity.equipped?.rname || opportunity.equipped?.baseName || opportunity.equipped?.base || 'empty slot';
  const delta = opportunity.candidate && opportunity.current ? opportunity.candidate.value - opportunity.current.value : opportunity.candidate?.value || 0;
  const statLabel = opportunity.candidate?.kind === 'damage' ? 'weapon DPS' : 'armor';
  const levelDelta = opportunity.ilvl - opportunity.oldIlvl;
  if (type === 'green') return opportunity.equipped
    ? `Direct Upgrade — +${formatNumber(delta)} ${statLabel} and ${levelDelta >= 0 ? '+' : ''}${levelDelta} item level vs. ${name}.`
    : `Direct Upgrade — fills your empty ${opportunity.slot} slot with ${formatNumber(opportunity.candidate?.value)} ${statLabel}.`;
  if (type === 'yellow') return `Stat Upgrade — +${formatNumber(delta)} ${statLabel}, ${Math.abs(levelDelta)} lower item level vs. ${name}.`;
  if (type === 'orange') return `Item Level Upgrade — +${levelDelta} item level, ${formatNumber(Math.abs(delta))} lower ${statLabel} vs. ${name}.`;
  return `${EQUIPMENT_RECOMMENDATION_TYPES[type]} for ${CLASSES[character.classId]?.name || character.classId}.`;
}

function skillReason(synergy) {
  const names = synergy.targets.map((id) => SKILLS[id]?.name).filter(Boolean);
  return `Skill Synergy — directly improves ${names.join(', ')}.`;
}

function downgradeCandidate(item, opportunity, synergy, setMatch) {
  if (!opportunity?.equipped || !opportunity.current || !opportunity.candidate || opportunity.current.kind !== opportunity.candidate.kind || synergy || setMatch) return null;
  const statRatio = opportunity.candidate.value / Math.max(1, opportunity.current.value);
  const levelRatio = opportunity.ilvl / Math.max(1, opportunity.oldIlvl);
  // Red means the item loses on both of its comparable primary measures. Keep
  // the threshold at an actual downgrade; a large arbitrary ratio hid ordinary
  // but still genuine worse gear from the player.
  if (statRatio >= 1 || levelRatio >= 1) return null;
  let propertyValue = (gear) => {
    try { return itemStats(gear).reduce((sum, [, value]) => sum + Math.max(0, Number(value) || 0), 0); }
    catch { return 0; }
  };
  if (propertyValue(item) > propertyValue(opportunity.equipped) + 0.001) return null;
  return {
    type: 'red', score: (1 - statRatio) + (1 - levelRatio), slot: opportunity.slot,
    equipped: opportunity.equipped, current: opportunity.current, candidate: opportunity.candidate,
    ilvl: opportunity.ilvl, oldIlvl: opportunity.oldIlvl,
    reason: `Worst Downgrade — ${formatNumber(opportunity.current.value - opportunity.candidate.value)} lower ${opportunity.current.kind === 'damage' ? 'weapon DPS' : 'armor'} and ${opportunity.oldIlvl - opportunity.ilvl} lower item level vs. ${opportunity.equipped.uname || opportunity.equipped.baseName || opportunity.equipped.base || 'equipped item'}.`,
  };
}

function worstDowngradeComparison(character, item, slots, synergy, setMatch) {
  if (synergy || setMatch) return null;
  const choices = slots.map((slot) => {
    const equipped = character.equip?.[slot] || null;
    const current = equipped ? primaryValue(equipped) : null;
    const candidate = primaryValue(item);
    if (!equipped || !current || !candidate || current.kind !== candidate.kind) return null;
    return { type: 'red', slot, equipped, current, candidate, ilvl: Number(item.ilvl) || 0, oldIlvl: Number(equipped.ilvl) || 0 };
  }).filter(Boolean).sort((a, b) => a.current.value - b.current.value || a.slot.localeCompare(b.slot));
  for (const choice of choices) {
    const downgrade = downgradeCandidate(item, choice, synergy, setMatch);
    if (downgrade) return downgrade;
  }
  return null;
}

function compareCandidates(a, b) {
  return b.score - a.score || a.index - b.index || String(a.slot || '').localeCompare(String(b.slot || ''));
}

function calculate(character) {
  const byColor = Object.fromEntries(PRIORITY.map((type) => [type, []]));
  const bag = Array.isArray(character?.bag) ? character.bag : [];
  for (let index = 0; index < bag.length; index++) {
    const item = bag[index];
    if (item?.type !== 'gear' || item.unid) continue;
    const slots = slotsForItem(character, item);
    if (!slots.length) continue;
    const opportunity = bestOpportunity(character, item, slots);
    const setMatch = classSetFor(character, item);
    const synergy = skillSynergy(character, item);
    if (setMatch) byColor.purple.push({ type: 'purple', index, slot: opportunity?.slot || slots[0], score: setMatch.score, reason: `Class Set — ${COVENANT_BY_ID[item.cset].name} is designed for ${CLASSES[character.classId]?.name || character.classId}${setMatch.nextBonus ? `; advances toward its ${setMatch.nextBonus}-piece bonus` : ''}.` });
    if (synergy) byColor.blue.push({ type: 'blue', index, slot: opportunity?.slot || slots[0], score: synergy.score, reason: skillReason(synergy) });
    if (opportunity) {
      byColor[opportunity.type].push({ ...opportunity, index, reason: upgradeReason(opportunity.type, opportunity, character) });
    }
    const downgrade = worstDowngradeComparison(character, item, slots, synergy, setMatch);
    if (downgrade) byColor.red.push({ ...downgrade, index });
  }
  const selected = new Map();
  for (const type of PRIORITY) {
    byColor[type].sort(compareCandidates);
    const candidate = byColor[type].find((entry) => !selected.has(entry.index));
    if (candidate) selected.set(candidate.index, { type, reason: candidate.reason, slot: candidate.slot, compared: candidate.equipped || null });
  }
  return selected;
}

/** Cached until bag, equipment, level, skills, or active skill assignments change. Called only while rendering the inventory UI. */
export function inventoryEquipmentRecommendations(character, enabled = true) {
  if (!enabled || !character || !Array.isArray(character.bag)) return new Map();
  const signature = stateSignature(character);
  if (dirty || cachedCharacter !== character || signature !== cachedSignature) {
    cachedCharacter = character;
    cachedSignature = signature;
    cachedRecommendations = calculate(character);
    dirty = false;
  }
  return cachedRecommendations;
}

export function classSetRecommendationSupport(character, item) { return classSetFor(character, item); }
