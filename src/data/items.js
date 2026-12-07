// Items, affixes, gems and legendary powers.
import { rand, randi, pick, weighted, clamp, chance, fmtInt } from '../core/util.js';
import { rollAugments, RING_NAMES, AUGMENTS, KIND_NAMES } from './rings.js';
import { SKILLS } from './skills.js';
import { CLASSES } from './classes.js';
import { SHEET_PRICE } from './tabs.js';
import { CLASS_FOCUS } from './held.js';
import { MAX_LEVEL, weaponRef } from './depth.js';
import { potionName, potionDescription, potionEffects, potionRankAtDepth, potionRankForCharacter, potionRankForDrop, potionRankDropDistribution, potionRankPrice, POTION_RANK_MAX } from './potions.mjs';
import { EQUIPMENT_PROGRESSION, ENCHANTER_ELIGIBLE_SLOTS, ENCHANTER_STAT_VALUE_MULTIPLIER, equipmentProfile, equipmentStatWeight } from './equipment-progression.js';
import { equipmentArtworkRecord, resolveEquipmentArtworkId } from './equipment-artwork.mjs';
import { CLASS_RELIC_TYPES, CLASS_RELIC_EFFECTS, CLASS_RELIC_ABILITIES, rollClassRelicAbility, rollClassRelicClass, rollClassRelicEffect } from './class-relics.js';

// The 20 equipment tiers unlock by depth. Each tier has its own drop weight;
// unlocking a new tier never divides or drains a shared probability pool.
// The one equipment progression is Tier 1–20. The legacy export name is kept
// as a save/API compatibility alias; there are no rarity groups in the tier
// roll or its probability model.
export const EQUIPMENT_TIERS = [
  { id: 0, name: 'Tier 1', color: '#ff8040', weight: 32, bonus: 0, minIlvl: 1, fullIlvl: 1, minDepth: 1, value: 1 },
  { id: 1, name: 'Tier 2', color: '#80c8ff', weight: 10, bonus: 1, minIlvl: 1, fullIlvl: 1, minDepth: 24, value: 2.5 },
  { id: 2, name: 'Tier 3', color: '#fff080', weight: 6, bonus: 1.6, minIlvl: 3, fullIlvl: 8, minDepth: 48, value: 6 },
  { id: 3, name: 'Tier 4', color: '#80e060', weight: 1, bonus: 2.2, minIlvl: 15, fullIlvl: 25, minDepth: 72, value: 15 },
  { id: 4, name: 'Tier 5', color: '#c8c0b0', weight: 0.14, bonus: 2.8, minIlvl: 30, fullIlvl: 45, minDepth: 96, value: 40 },
  { id: 5, name: 'Tier 6', color: '#e05040', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 120, value: 100 },
  { id: 6, name: 'Tier 7', color: '#a08060', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 144, value: 106.764 },
  { id: 7, name: 'Tier 8', color: '#ffb060', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 168, value: 113.985 },
  { id: 8, name: 'Tier 9', color: '#c090ff', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 192, value: 121.695 },
  { id: 9, name: 'Tier 10', color: '#f0f0f0', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 216, value: 129.926 },
  { id: 10, name: 'Tier 11', color: '#ffc040', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 240, value: 138.714 },
  { id: 11, name: 'Tier 12', color: '#fff4c0', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 264, value: 148.097 },
  { id: 12, name: 'Tier 13', color: '#9060c0', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 288, value: 158.114 },
  { id: 13, name: 'Tier 14', color: '#80a0ff', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 312, value: 168.808 },
  { id: 14, name: 'Tier 15', color: '#c02030', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 336, value: 180.226 },
  { id: 15, name: 'Tier 16', color: '#20e0ff', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 360, value: 192.417 },
  { id: 16, name: 'Tier 17', color: '#ff6060', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 384, value: 205.432 },
  { id: 17, name: 'Tier 18', color: '#e0c080', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 408, value: 219.327 },
  { id: 18, name: 'Tier 19', color: '#ffe0f0', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 432, value: 234.162 },
  { id: 19, name: 'Tier 20', color: '#ffd700', weight: 0.0008, mfBonus: 0.9, bonus: 3.4, minIlvl: 50, fullIlvl: 70, minDepth: 456, value: 250 }
];
// In Unbound, all fifteen upper tiers are eligible and fully unlocked. A fixed
// 0.0008 weight per tier preserves the old .012 aggregate odds without a shared
// pool; Campaign ends at Tier 5 and keeps its existing five-tier distribution.
EQUIPMENT_TIERS[0].mfBonus = 0;
EQUIPMENT_TIERS[1].mfBonus = 0.6;
EQUIPMENT_TIERS[2].mfBonus = 0.8;
EQUIPMENT_TIERS[3].mfBonus = 0.9;
EQUIPMENT_TIERS[4].mfBonus = 0.9;
export const RARITY = EQUIPMENT_TIERS; // deprecated compatibility alias for external integrations
export const EQUIPMENT_TIER_1 = 0, EQUIPMENT_TIER_2 = 1, EQUIPMENT_TIER_3 = 2, EQUIPMENT_TIER_4 = 3, EQUIPMENT_TIER_5 = 4;
export const EQUIPMENT_TIER_6 = 5;
export const equipmentTierOf = (item) => {
  const value = Number(item?.equipmentTier ?? item?.rarity);
  return Number.isInteger(value) ? clamp(value, 0, EQUIPMENT_TIERS.length - 1) : 0;
};
// Equipment tiers unlock on a 25-depth cadence: Tier 1 at Depth 1 and Tier 20 at Depth 476.
EQUIPMENT_TIERS.forEach((r, i) => { r.minDepth = 1 + i * 25; });
export const MAX_EQUIPMENT_TIER_ID = EQUIPMENT_TIERS.length - 1;
export const EQUIPMENT_TIER_20 = MAX_EQUIPMENT_TIER_ID;
export const TIER_20_MIN_DEPTH = EQUIPMENT_TIERS[EQUIPMENT_TIER_20].minDepth;
// Compatibility names for older saved-data integrations.
export const ABYSSAL = MAX_EQUIPMENT_TIER_ID;
export const RARITY_TIER_20 = EQUIPMENT_TIER_20;
/** Highest quality available at a campaign depth. */
export function equipmentTierAtDepth(depth) {
  let cap = 0;
  for (const r of EQUIPMENT_TIERS) { if (depth >= r.minDepth) cap = r.id; else break; }
  return cap;
}
export const qualityAtDepth = equipmentTierAtDepth;
/** How much of a quality's drop odds item level ilvl has unlocked: 0 below minIlvl, ramping to 1 at fullIlvl. */
export const equipmentTierUnlock = (r, ilvl) => clamp((ilvl - EQUIPMENT_TIERS[r].minIlvl + 1) / (EQUIPMENT_TIERS[r].fullIlvl - EQUIPMENT_TIERS[r].minIlvl + 1), 0, 1);
/** The best quality up to r that item level ilvl allows for an item-level-gated reward. */
export function equipmentTierAtIlvl(ilvl, r) {
  while (r > 0 && ilvl < EQUIPMENT_TIERS[r].minIlvl) r--;
  return r;
}
// Deprecated helper aliases keep older embedded integrations and saved-code
// consumers working; current game code uses the equipment-tier names above.
export const rarityUnlock = equipmentTierUnlock;
export const rarityAt = equipmentTierAtIlvl;
/** Stat lines every item rolls (quality adds perk lines on top), and each line's multiplier on its affix's range. */
export const CORE_LINES = 2, LINE_MULT = 1.5, PERK_MULT = 0.7;
EQUIPMENT_TIERS.forEach((tier, index) => { tier.lv = EQUIPMENT_PROGRESSION[index].powerBonus; tier.powerBonus = EQUIPMENT_PROGRESSION[index].powerBonus; });
/** An item's power level: its item level plus its quality's worth in levels. */
export const powerLevel = (ilvl, equipmentTier) => ilvl + EQUIPMENT_PROGRESSION[clamp(Math.floor(Number(equipmentTier) || 0), 0, EQUIPMENT_PROGRESSION.length - 1)].powerBonus;
/** Trinket powers keep tier-based strength without granting the generic gear power bonus. */
export const legendaryPowerLevel = (item) => Math.max(1, Number(item?.ilvl) || 1)
  + EQUIPMENT_PROGRESSION[equipmentTierOf(item)].powerBonus;
/** Display colour per quality id (also used for icon and staff tints). */
export const RARITY_COLORS = EQUIPMENT_TIERS.map((r) => r.color);
export const EQUIPMENT_TIER_COLORS = RARITY_COLORS;

export const MATERIALS = [
  { name: 'Rusted', color: '#8a6a50' }, { name: 'Iron', color: '#9aa0a8' }, { name: 'Steel', color: '#c4ccd4' },
  { name: 'Tempered', color: '#d8c8a8' }, { name: 'Mithril', color: '#a8e4ff' }, { name: 'Runic', color: '#80ffd0' },
  { name: 'Obsidian', color: '#4a3a5a' }, { name: 'Dragonbone', color: '#ece0c0' }, { name: 'Celestial', color: '#fff0a0' },
  { name: 'Abyssal', color: '#b050ff' },
];
export const tierOf = (ilvl) => clamp(Math.floor((ilvl - 1) / 10), 0, 9);

export const RING_SLOTS = ['ring1', 'ring2', 'ring3', 'ring4'];
export const TRINKET_SLOTS = ['trinket1', 'trinket2'];
export const JEWELRY_SLOTS = ['necklace', ...RING_SLOTS];
export const STANDARD_EQUIPMENT_SLOTS = ['weapon', 'offhand', 'head', 'shoulders', 'body', 'bracers', 'hands', 'belt', 'legs', 'feet'];
export const EQUIPMENT_SLOT_GRID = ['shoulders', 'head', null, 'necklace', 'weapon', 'body', 'offhand', 'ring1', 'bracers', 'belt', 'cloak', 'ring2', 'hands', 'legs', 'trinket1', 'ring3', 'classRelic', 'feet', 'trinket2', 'ring4'];
export const SLOTS = EQUIPMENT_SLOT_GRID.filter(Boolean);
export const VANITY_SLOTS = ['head', 'body', 'weapon', 'offhand']; // looks only (G.char.vanity): worn over real gear, no stats

/** Base weapon or off-hand family/archetype (e.g. 'sword', 'axe', 'shield', 'drum'). */
export function itemBaseType(item) {
  if (!item || item.type !== 'gear') return null;
  if (item.base) return item.base;
  if (item.slot === 'weapon') {
    for (const [k, w] of Object.entries(WEAPONS)) if (w.names.includes(item.name)) return k;
    return item.icon || 'sword';
  }
  if (item.slot === 'offhand') return item.icon || 'shield';
  return item.slot;
}

/** Human-readable display name for an item's base type (e.g. 'Sword', 'Shield', 'Tambourine / Drum'). */
export function itemBaseDisplayName(item) {
  if (!item) return '';
  const b = itemBaseType(item);
  if (!b) return '';
  if (b === 'head') return 'Helmet';
  if (b === 'body') return 'Armor';
  if (b === 'drum') return 'Tambourine / Drum';
  return b.charAt(0).toUpperCase() + b.slice(1);
}

/** Returns whether an item can be worn as a vanity look in the specified vanity slot for character c. */
export function canWearVanity(c, item, slot) {
  if (!c || !item || item.type !== 'gear') return { ok: false, reason: 'Invalid item.' };
  if (item.unid) return { ok: false, reason: 'Identify it first (buy it from the Gambler).' };

  if (slot === 'head') {
    if (item.slot !== 'head') return { ok: false, reason: 'This slot only accepts helmets.' };
    return { ok: true };
  }
  if (slot === 'body') {
    if (item.slot !== 'body') return { ok: false, reason: 'This slot only accepts body armor.' };
    return { ok: true };
  }
  if (slot === 'weapon') {
    if (item.slot !== 'weapon') return { ok: false, reason: 'This slot only accepts weapons.' };
    const eqW = c.equip?.weapon;
    if (!eqW) return { ok: false, reason: 'Equip a main-hand weapon first before setting a vanity weapon look.' };
    const eqBase = itemBaseType(eqW);
    const itBase = itemBaseType(item);
    if (eqBase !== itBase) {
      const eqName = itemBaseDisplayName(eqW);
      const itName = itemBaseDisplayName(item);
      return { ok: false, reason: `A ${itName} cannot be used as a vanity look for an equipped ${eqName}. Both must be the same weapon type.` };
    }
    return { ok: true };
  }
  if (slot === 'offhand') {
    const isOff = item.slot === 'offhand' || (DUAL_WIELD.has(c.classId) && item.slot === 'weapon');
    if (!isOff) return { ok: false, reason: 'This slot only accepts off-hand items.' };
    const eqO = c.equip?.offhand;
    if (!eqO) return { ok: false, reason: 'Equip an off-hand item first before setting a vanity off-hand look.' };
    const eqBase = itemBaseType(eqO);
    const itBase = itemBaseType(item);
    if (eqBase !== itBase) {
      const eqName = itemBaseDisplayName(eqO);
      const itName = itemBaseDisplayName(item);
      return { ok: false, reason: `A ${itName} cannot be used as a vanity look for an equipped ${eqName}. Both must be the same item type.` };
    }
    return { ok: true };
  }
  return { ok: false, reason: 'Invalid vanity slot.' };
}

/** The gear the hero shows: his real gear with the vanity looks over head, body, weapon, and offhand (c.hideHelm: no helmet at all). */
export const shownEquip = (c) => {
  if (!c) return {};
  const v = c.vanity, e = c.equip || {};
  if (!v && !c.hideHelm) return e;
  const res = { ...e };
  if (c.hideHelm) res.head = null;
  else if (v?.head) res.head = v.head;
  if (v?.body) res.body = v.body;
  if (v?.weapon && e?.weapon && itemBaseType(v.weapon) === itemBaseType(e.weapon)) res.weapon = v.weapon;
  if (v?.offhand && e?.offhand && itemBaseType(v.offhand) === itemBaseType(e.offhand)) res.offhand = v.offhand;
  return res;
};
export const SLOT_NAMES = { weapon: 'Weapon', offhand: 'Off-hand', head: 'Helmet', shoulders: 'Shoulders', body: 'Chest', bracers: 'Bracers', hands: 'Gloves', belt: 'Belt', cloak: 'Cloak', legs: 'Legs', feet: 'Boots', necklace: 'Necklace', trinket: 'Trinket', trinket1: 'Trinket', trinket2: 'Trinket', classRelic:'Class Relic', ring: 'Ring', ring1: 'Ring', ring2: 'Ring', ring3: 'Ring', ring4: 'Ring' };
/** Can item it go in equipment slot `slot`? (A ring fits any of the four ring slots.) */
export const DUAL_WIELD = new Set(['barbarian', 'rogue']);
const DUAL_WIELD_OFFHAND = { barbarian: 'axe', rogue: 'dagger' };

/** Preferred and secondary main-hand weapon families for class-weighted random weapon drops. */
export const WEAPON_PROFICIENCY = {
  paladin: { primary: ['mace', 'hammer'], secondary: ['sword'] },
  ranger: { primary: ['bow'], secondary: ['crossbow', 'dagger'] },
  wizard: { primary: ['staff', 'wand'], secondary: [] },
  necromancer: { primary: ['wand', 'scythe'], secondary: ['dagger'] },
  barbarian: { primary: ['axe', 'hammer'], secondary: ['sword'] },
  dragoon: { primary: ['spear'], secondary: [] },
  totem_master: { primary: ['staff'], secondary: [] },
  death_knight: { primary: ['sword'], secondary: [] },
  arcane_sorcerer: { primary: ['wand'], secondary: [] },
  carrion_witch: { primary: ['staff', 'scythe'], secondary: ['dagger'] },
  bard: { primary: ['lute'], secondary: ['sword', 'dagger'] },
  slime_lord: { primary: ['mace'], secondary: [] },
  boomerang_knight: { primary: ['boomerang'], secondary: [] },
  lancer: { primary: ['spear'], secondary: ['sword'] },
  dragon_knight: { primary: ['sword'], secondary: [] },
  gunner: { primary: ['pistol'], secondary: ['crossbow'] },
  monk: { primary: ['staff'], secondary: ['mace', 'dagger'] },
  rogue: { primary: ['dagger'], secondary: [] },
  ninja: { primary: ['katana'], secondary: [] },
};

export function armsReason(classId, item, slot = null) {
  if (!classId || !item || item.type !== 'gear') return null;
  const target = slot || item.slot;
  let allowed = null;
  if (item.slot === 'weapon' && target === 'weapon') allowed = WEAPONS[item.base]?.classes;
  else if (item.slot === 'offhand' && target === 'offhand') allowed = OFFHANDS[item.base]?.classes || [];
  else if (item.slot === 'weapon' && target === 'offhand') {
    allowed = DUAL_WIELD.has(classId) && item.base === DUAL_WIELD_OFFHAND[classId] ? [classId] : [];
  }
  if (allowed && !allowed.includes(classId)) {
    const names = allowed.map((id) => CLASSES[id]?.name || id).join(', ');
    return names ? `This ${item.slot === 'weapon' ? 'weapon' : 'off-hand'} can only be equipped by: ${names}.` : `This class cannot equip that ${item.slot === 'weapon' ? 'weapon' : 'off-hand'} type.`;
  }
  return null;
}

/** Class ids that may equip this main-hand or off-hand item in its normal slot. */
export function equipmentClassIds(item, targetSlot = item?.slot) {
  if (!item || item.type !== 'gear') return [];
  if (item.slot === 'weapon' && targetSlot === 'weapon') return [...(WEAPONS[item.base]?.classes || [])];
  if (item.slot === 'offhand' && targetSlot === 'offhand') return [...(OFFHANDS[item.base]?.classes || [])];
  if (item.slot === 'weapon' && targetSlot === 'offhand') return Object.keys(DUAL_WIELD_OFFHAND).filter((id) => DUAL_WIELD_OFFHAND[id] === item.base);
  return [];
}

function pickWeightedPool(pool, weight, rng = Math.random) {
  if (!pool.length || weight <= 0) return null;
  return weighted(pool.map((base) => [base, weight / pool.length]), rng);
}

/** Select one weapon base after a weapon slot is already chosen; rarity, slot and drop count are untouched. */
export function smartLootWeaponBase(classId, rng = Math.random) {
  const profile = WEAPON_PROFICIENCY[classId];
  if (!profile) return pick(ACTIVE_WEAPONS);
  const allowed = new Set(Object.entries(WEAPONS).filter(([, w]) => w.classes?.includes(classId)).map(([base]) => base));
  const primary = profile.primary.filter((base) => allowed.has(base));
  const secondary = profile.secondary.filter((base) => allowed.has(base) && !primary.includes(base));
  const offClass = ACTIVE_WEAPONS.filter((base) => !allowed.has(base));
  if (!primary.length) return pick(ACTIVE_WEAPONS);
  const categoryRoll = rng();
  let pool;
  if (secondary.length && categoryRoll < 0.10) pool = secondary;
  else if (offClass.length && categoryRoll >= 0.95) pool = offClass;
  else pool = primary;
  return pickWeightedPool(pool, 1, rng) || primary[0];
}

/** Select class-usable off-hand families at the same 85/10/5 preference while retaining rare off-class finds. */
export function smartLootOffhandBase(classId, rng = Math.random) {
  if (!classId || !CLASSES[classId]) return pick(ACTIVE_OFFHANDS);
  const focus = CLASS_FOCUS[classId];
  const primary = focus && ACTIVE_OFFHANDS.includes(focus) ? [focus] : [];
  const allowed = ACTIVE_OFFHANDS.filter((base) => OFFHANDS[base]?.classes?.includes(classId));
  const secondary = allowed.filter((base) => !primary.includes(base));
  const offClass = ACTIVE_OFFHANDS.filter((base) => !allowed.includes(base));
  // Dual-wield classes have no off-hand item families; keep their random off-hand
  // slot rolls valid items for transfer instead of inventing a fake axe/dagger base.
  if (!primary.length) return pick(ACTIVE_OFFHANDS);
  const categoryRoll = rng();
  let pool;
  if (secondary.length && categoryRoll < 0.10) pool = secondary;
  else if (offClass.length && categoryRoll >= 0.95) pool = offClass;
  else pool = primary;
  return pickWeightedPool(pool, 1, rng) || primary[0];
}
export const fitsSlot = (it, slot, classId = null) => !!it && it.type === 'gear' && !armsReason(classId, it, slot) && (it.slot !== 'classRelic' || it.classId === classId) && (it.slot === slot || (it.slot === 'ring' && RING_SLOTS.includes(slot)) || (it.slot === 'trinket' && TRINKET_SLOTS.includes(slot)) || (it.slot === 'classRelic' && it.classId === classId) || (DUAL_WIELD.has(classId) && slot === 'offhand' && it.slot === 'weapon'));
/** The equipment slot an item goes to: its own, or for a ring the first empty ring slot (else the first). */
export const slotFor = (equip, it, classId = null) => (DUAL_WIELD.has(classId) && it.slot === 'weapon' && equip.weapon && !equip.offhand ? 'offhand' : it.slot === 'ring' ? RING_SLOTS.find((s) => !equip[s]) || null : it.slot === 'trinket' ? TRINKET_SLOTS.find((s) => !equip[s]) || null : it.slot);

// Stat requirements for weapons and off-hands: archetype enforcement
// Strength: blunt weapons (maces, hammers), spears/lances, swords, axes, shields
// Dexterity: bows, crossbows, pistols, instruments (lutes, drums), daggers, quivers, bombs, boomerangs
// Intellect: staves, wands, scythes, orbs, tomes, lanterns, idols, skulls, jars
export const BASE_REQ_STAT = {
  sword: 'str',
  axe: 'str',
  mace: 'str',
  hammer: 'str',
  spear: 'str',
  shield: 'str',

  bow: 'dex',
  crossbow: 'dex',
  pistol: 'dex',
  lute: 'dex',
  dagger: 'dex',
  katana: 'dex',
  nunchaku: 'dex',
  boomerang: 'dex',
  quiver: 'dex',
  drum: 'dex',
  bomb: 'dex',
  rang: 'dex',

  staff: 'int',
  wand: 'int',
  scythe: 'int',
  orb: 'int',
  tome: 'int',
  lantern: 'int',
  skull: 'int',
  idol: 'int',
  jar: 'int',
};

export const STAT_NAMES = {
  str: 'Strength',
  dex: 'Dexterity',
  int: 'Intellect',
  vit: 'Vitality',
};

/** The stat requirement for a weapon or off-hand ({ stat, val }), or null if none (level 1 starter items have none). */
export function itemReqStat(item) {
  if (!item || item.type !== 'gear') return null;
  if (item.slot !== 'weapon' && item.slot !== 'offhand') return null;
  if ((item.req ?? item.ilvl ?? 1) <= 1) return null;
  const stat = BASE_REQ_STAT[item.base];
  if (!stat) return null;
  if (item.reqStat && item.reqStat.stat && typeof item.reqStat.val === 'number') {
    return item.reqStat;
  }
  const lv = Math.max(1, Math.min(item.req || item.ilvl || 1, MAX_LEVEL));
  const val = 20 + (lv - 1) * 2;
  return { stat, val };
}

/** Calculates the character's total effective attribute score (base + gear), optionally excluding a slot being swapped. */
export function charEffectiveStat(c, stat, excludingSlot = null) {
  if (!c || !c.attrs) return 0;
  let total = Number(c.attrs[stat]) || 0;
  if (c.equip) {
    for (const [slot, it] of Object.entries(c.equip)) {
      if (it && it.type === 'gear' && slot !== excludingSlot && Array.isArray(it.affixes)) {
        for (const a of it.affixes) {
          if (a.s === stat && typeof a.v === 'number') total += a.v;
          if (a.s === 'allAttr' && typeof a.v === 'number') total += a.v;
        }
      }
    }
  }
  return Math.round(total);
}

/** Returns whether character c meets the level and stat requirements to equip item it into slot. */
export function canEquipItem(c, it, slot = null) {
  if (!it || it.type !== 'gear') return false;
  if (armsReason(c.classId, it, slot)) return false;
  if ((it.req || 1) > (c.level || 1)) return false;
  const reqStat = itemReqStat(it);
  if (reqStat) {
    const cur = charEffectiveStat(c, reqStat.stat, slot || it.slot);
    if (cur < reqStat.val) return false;
  }
  return true;
}

export const WEAPONS = {
  sword: { names: ['Shortsword', 'Longsword', 'Broadsword', 'Bastard Sword', 'Runeblade'], icon: 'sword', dmg: 1.0, spd: 1.0, crit: 3, classes: ['paladin', 'barbarian', 'bard', 'lancer', 'death_knight', 'dragon_knight'] },
  axe: { names: ['Hatchet', 'War Axe', 'Bearded Axe', 'Battle Axe', 'Executioner'], icon: 'axe', dmg: 1.15, spd: 0.92, critDmg: 12, classes: ['barbarian'] },
  mace: { names: ['Cudgel', 'Mace', 'Flanged Mace', 'Morning Star', 'Sanctified Mace'], icon: 'mace', dmg: 1.08, spd: 0.96, holyPct: 8, classes: ['paladin', 'slime_lord', 'monk'] },
  hammer: { names: ['War Hammer', 'Maul', 'Great Maul', 'Earthbreaker', 'Titan Maul'], icon: 'hammer', dmg: 1.25, spd: 0.85, areaPct: 8, classes: ['paladin', 'barbarian'] },
  dagger: { names: ['Poignard', 'Dirk', 'Stiletto', 'Kris', 'Ritual Blade'], icon: 'dagger', dmg: 0.80, spd: 1.22, crit: 6, classes: ['rogue', 'bard', 'ranger', 'necromancer', 'carrion_witch', 'monk'] },
  staff: { names: ['Quarterstaff', 'Gnarled Staff', 'Runed Staff', 'Archon Staff', 'Elder Staff'], icon: 'staff', dmg: 0.95, spd: 1.0, cast: 8, spell: 8, classes: ['wizard', 'carrion_witch', 'totem_master', 'monk'] },
  wand: { names: ['Yew Wand', 'Bone Wand', 'Grim Wand', 'Lich Wand', 'Grave Wand'], icon: 'wand', dmg: 0.85, spd: 1.1, cast: 10, cdr: 4, classes: ['necromancer', 'wizard', 'arcane_sorcerer'] },
  bow: { names: ['Short Bow', "Hunter's Bow", 'Composite Bow', 'Long War Bow', 'Wardwood Bow'], icon: 'bow', dmg: 1.0, spd: 1.06, atkSpeed: 6, classes: ['ranger'] },
  crossbow: { names: ['Light Crossbow', 'Arbalest', 'Siege Crossbow', 'Heavy Arbalest', 'Dread Crossbow'], icon: 'crossbow', dmg: 1.18, spd: 0.88, critDmg: 15, classes: ['ranger', 'gunner'] },
  spear: { names: ['Spear', 'Pike', 'Partizan', 'War Lance', 'Vanguard Lance'], icon: 'spear', dmg: 1.12, spd: 0.96, pierce: 1, classes: ['lancer', 'dragoon'] },
  scythe: { names: ['Sickle', 'Scythe', 'War Scythe', 'Reaper', 'Soul Thresher'], icon: 'scythe', dmg: 1.18, spd: 0.9, lifeSteal: 2, classes: ['necromancer', 'carrion_witch'] },
  pistol: { names: ['Flintlock', 'Blunderbuss', 'Hand Cannon', 'Repeater', 'Ironclad Pistol'], icon: 'pistol', dmg: 1.0, spd: 1.12, crit: 4, classes: ['gunner'] },
  lute: { names: ['Lute', 'Mandolin', 'War Lyre', 'Skald Harp', 'Choir Lute'], icon: 'lute', dmg: 0.88, spd: 1.1, cast: 6, cdr: 5, classes: ['bard'] },
  boomerang: { names: ['Throwing Stick', 'Boomerang', 'Glaive', 'Chakram', 'Moon Glaive'], icon: 'boomerang', dmg: 0.95, spd: 1.1, crit: 4, classes: ['boomerang_knight'] },
  katana: { names: ['Wakizashi', 'Katana', 'Uchigatana', 'Nodachi', 'Moonless Edge'], icon: 'sword', dmg: 1.0, spd: 1.14, crit: 5, classes: ['ninja'] },
};
export const ACTIVE_WEAPONS = Object.keys(WEAPONS);

export const OFFHANDS = {
  shield: { names: ['Buckler', 'Kite Shield', 'Tower Shield', 'Aegis', 'Bulwark'], icon: 'shield', armor: 1.22, block: [10, 18], reduce: [2, 4], classes: ['paladin', 'lancer', 'dragoon', 'dragon_knight'] },
  orb: { names: ['Glass Orb', 'Eldritch Orb', 'Phylactery Globe', 'Eye of Night', 'Void Sphere'], icon: 'orb', armor: 0.3, spell: [8, 16], summon: [8, 14], classes: ['necromancer', 'wizard', 'arcane_sorcerer'] },
  tome: { names: ['Primer', 'Grimoire', 'Tome of Embers', 'Codex Arcanum', 'Book of Ages'], icon: 'orb', armor: 0.25, spell: [10, 18], cdr: [4, 8], classes: ['wizard', 'monk'] },
  lantern: { names: ['Tin Lantern', 'Iron Lantern', 'Corpse Lantern', 'Grave Lantern', 'Hollow Moon Lantern'], icon: 'orb', armor: 0.35, spell: [8, 16], leech: [2, 4], classes: ['carrion_witch'] },
  bomb: { names: ['Powder Bomb', 'Iron Grenade', 'Shrapnel Charge', 'Siege Satchel', 'Ordnance Pack'], icon: 'orb', armor: 0.3, crit: [4, 8], area: [6, 12], classes: ['gunner'] },
  drum: { names: ['Tambourine', 'Frame Drum', 'War Drum', 'Skald Bell', 'Thunder Drum'], icon: 'orb', armor: 0.35, cast: [6, 12], cdr: [4, 8], classes: ['bard'] },
  quiver: { names: ['Broadhead Quiver', 'Barbed Quiver', "Stalker's Quiver", 'Bodkin Quiver', 'Warden Quiver'], icon: 'bow', armor: 0.25, crit: [4, 8], atkSpd: [6, 12], classes: ['ranger'] },
  skull: { names: ['Bleached Skull', 'Rime Skull', 'Frost Skull', 'Lich Skull', 'Skull of the Old King'], icon: 'orb', armor: 0.4, spell: [8, 16], cdr: [4, 8], classes: ['death_knight'] },
  idol: { names: ['Carved Idol', 'Spirit Idol', 'Ancestor Idol', 'Thunder Idol', 'Idol of the First Tribe'], icon: 'orb', armor: 0.4, spell: [8, 16], summon: [6, 12], classes: ['totem_master'] },
  jar: { names: ['Specimen Jar', 'Ooze Flask', 'Gel Reliquary', 'Living Jar', 'Heart of the Mire'], icon: 'orb', armor: 0.6, spell: [6, 14], reduce: [2, 4], classes: ['slime_lord'] },
  rang: { names: ['Throwing Stick', 'Small Rang', 'Twin Rang', 'Glaive', 'Moon Rang'], icon: 'boomerang', armor: 0.25, spell: [6, 14], crit: [4, 8], classes: ['boomerang_knight'] },
  nunchaku: { names: ['Oak Nunchaku', 'Iron-shod Nunchaku', 'Chain Sticks', 'Dragon Sticks', 'Twin Moons'], icon: 'mace', armor: 0.3, crit: [4, 8], atkSpd: [6, 12], classes: ['ninja'] },
};
export const ACTIVE_OFFHANDS = Object.keys(OFFHANDS);

/** A random off-hand base, class-weighted when the active hero is known. */
function offhandBase() {
  return ringCtx.classId
    ? smartLootOffhandBase(ringCtx.classId)
    : chance(0.35) ? 'shield' : pick(ACTIVE_OFFHANDS);
}
export const ARMORS = {
  head: { names: ['Cap', 'Helm', 'Great Helm', 'Winged Helm', 'Crown'], icon: 'helm', armor: 0.67 },
  shoulders: { names: ['Hide Mantle', 'Iron Pauldrons', 'Steel Mantle', 'Runed Shoulders', 'Abyssal Aegis'], icon: 'shoulders', armor: 0.20 },
  body: { names: ['Leather Armor', 'Chain Mail', 'Breastplate', 'Plate Armor', 'Ancient Armor'], icon: 'armor', armor: 1.34 },
  bracers: { names: ['Leather Bracers', 'Iron Vambraces', 'Steel Guards', 'Runed Bracers', 'Abyssal Vambraces'], icon: 'bracers', armor: 0.10 },
  hands: { names: ['Gloves', 'Bracers', 'Gauntlets', 'War Gauntlets', 'Ogre Gauntlets'], icon: 'gloves', armor: 0.45 },
  belt: { names: ['Hide Belt', 'Iron Girdle', 'Steel Warbelt', 'Runed Girdle', 'Abyssal Belt'], icon: 'belt', armor: 0.09 },
  cloak: { names: ['Worn Cloak', 'Reinforced Mantle', 'Shadowed Cloak', 'Runed Mantle', 'Abyssal Shroud'], icon: 'cloak', armor: 0.09 },
  legs: { names: ['Leggings', 'Chain Leggings', 'Greaves', 'Plate Greaves', 'Warlord Greaves'], icon: 'legs', armor: 0.89 },
  feet: { names: ['Boots', 'Heavy Boots', 'Chain Boots', 'Sabatons', 'War Boots'], icon: 'boots', armor: 0.51 },
};

/** Equipment tier adds a distinct armor multiplier; item level remains the independent base curve. */
export const armorTierMultiplier = (equipmentTier) => 1 + Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, Math.floor(Number(equipmentTier) || 0))) * 0.02;
export function baseArmorAt(ilvl, equipmentTier, slot, roll = 1, base = null) {
  const armorScale = slot === 'offhand'
    ? (OFFHANDS[base] || OFFHANDS.shield).armor
    : ARMORS[slot]?.armor;
  if (!Number.isFinite(armorScale)) return 0;
  const level = Math.max(1, Number(ilvl) || 1);
  const variation = Math.max(0.9, Math.min(1.1, Number(roll) || 1));
  const levelCurve = 8 + level * 2.4 + 0.025 * level * level;
  return Math.max(1, Math.round(levelCurve * armorTierMultiplier(equipmentTier) * armorScale * variation));
}

// Affixes. Slots: W weapon, O offhand, H head, S shoulders, B body, V bracers,
// G gloves, E belt, C cloak, L legs, F boots, N necklace, R ring.
export const AFFIXES = [
  { s: 'dmgPct', t: '+{v}% Damage', pre: 'Vicious', min: 6, max: 14, sc: 0.025, slots: 'WOGR' },
  { s: 'flatDmg', t: '+{v} Weapon Damage', pre: 'Jagged', min: 1, max: 4, sc: 0.07, slots: 'W' },
  { s: 'atkSpeed', t: '+{v}% Attack Speed', pre: 'Swift', min: 4, max: 10, sc: 0.004, slots: 'WGR' },
  { s: 'castSpeed', t: '+{v}% Cast Speed', pre: 'Arcane', min: 4, max: 10, sc: 0.004, slots: 'WOHR' },
  { s: 'critChance', t: '+{v}% Critical Chance', pre: 'Keen', min: 2, max: 5, sc: 0.004, slots: 'WGHR' },
  { s: 'critDmg', t: '+{v}% Critical Damage', pre: 'Brutal', min: 10, max: 25, sc: 0.01, slots: 'WGOR' },
  { s: 'life', t: '+{v} Life', suf: 'of the Bear', min: 8, max: 20, sc: 0.1, slots: 'OHBGLFR' },
  { s: 'lifePct', t: '+{v}% Maximum Life', suf: 'of Vigor', min: 3, max: 7, sc: 0.004, slots: 'OHBLR', w: 0.6 },
  { s: 'reduce', t: '{v}% Damage Reduction', pre: 'Warded', min: 1, max: 3, sc: 0.002, slots: 'OBL', w: 0.45 },
  { s: 'mana', t: '+{v} Mana', suf: 'of the Owl', min: 6, max: 15, sc: 0.05, slots: 'WOHBGLFR' },
  { s: 'lifeRegen', t: '+{v} Life per Second', suf: 'of Regrowth', min: 1, max: 3, sc: 0.05, slots: 'HBLFR' },
  { s: 'manaRegen', t: '+{v} Mana per Second', suf: 'of Clarity', min: 1, max: 2, sc: 0.04, slots: 'WOHGR' },
  { s: 'armor', t: '+{v} Armor', pre: 'Sturdy', min: 5, max: 15, sc: 0.07, slots: 'OHBGLF' },
  { s: 'armorPct', t: '+{v}% Armor', pre: 'Fortified', min: 10, max: 30, sc: 0.008, slots: 'OHBGLF' },
  { s: 'str', t: '+{v} Strength', suf: 'of Might', min: 2, max: 6, sc: 0.035, slots: 'WOHBGLFR' },
  { s: 'dex', t: '+{v} Dexterity', suf: 'of the Fox', min: 2, max: 6, sc: 0.035, slots: 'WOHBGLFR' },
  { s: 'vit', t: '+{v} Vitality', suf: 'of the Ox', min: 2, max: 6, sc: 0.035, slots: 'WOHBGLFR' },
  { s: 'int', t: '+{v} Intellect', suf: 'of the Sage', min: 2, max: 6, sc: 0.035, slots: 'WOHBGLFR' },
  { s: 'allAttr', t: '+{v} All Attributes', suf: 'of the Ancients', min: 1, max: 3, sc: 0.03, slots: 'WBHR', w: 0.4 },
  { s: 'resFire', t: '+{v}% Fire Resistance', suf: 'of Embers', min: 5, max: 14, sc: 0.006, slots: 'OHBGLFR' },
  { s: 'resCold', t: '+{v}% Cold Resistance', suf: 'of Winter', min: 5, max: 14, sc: 0.006, slots: 'OHBGLFR' },
  { s: 'resLight', t: '+{v}% Lightning Resistance', suf: 'of Grounding', min: 5, max: 14, sc: 0.006, slots: 'OHBGLFR' },
  { s: 'resPoison', t: '+{v}% Poison Resistance', suf: 'of the Antidote', min: 5, max: 14, sc: 0.006, slots: 'OHBGLFR' },
  { s: 'resAll', t: '+{v}% All Resistances', suf: 'of the Prism', min: 3, max: 8, sc: 0.005, slots: 'OHBR', w: 0.5 },
  { s: 'lifeSteal', t: '{v}% Life Steal', pre: 'Vampiric', min: 1, max: 3, sc: 0.002, slots: 'WGR' },
  { s: 'manaSteal', t: '{v}% Mana Steal', pre: 'Draining', min: 1, max: 3, sc: 0.002, slots: 'WVGRE', perk: 1 },
  { s: 'moveSpeed', t: '+{v}% Movement Speed', pre: 'Fleet', min: 4, max: 10, sc: 0.002, slots: 'FLSVEC', perk: 1 },
  { s: 'goldFind', t: '+{v}% Gold Find', suf: 'of Greed', min: 10, max: 30, sc: 0.01, slots: 'HBGFRSVEFN', perk: 1 },
  { s: 'magicFind', t: '+{v}% Magic Find', suf: 'of Fortune', min: 5, max: 15, sc: 0.006, slots: 'HBGFRSVEFN', perk: 1 },
  { s: 'block', t: '+{v}% Block Chance', pre: 'Stalwart', min: 3, max: 8, sc: 0.002, slots: 'O' },
  { s: 'thorns', t: '{v} Thorns Damage', pre: 'Spiked', min: 2, max: 6, sc: 0.08, slots: 'OBLSVEC', perk: 1 },
  { s: 'physPct', t: '+{v}% Physical Damage', pre: 'Sharpened', min: 8, max: 18, sc: 0.02, slots: 'WG' },
  { s: 'firePct', t: '+{v}% Fire Damage', pre: 'Burning', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'coldPct', t: '+{v}% Cold Damage', pre: 'Frozen', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'lightPct', t: '+{v}% Lightning Damage', pre: 'Shocking', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'poisonPct', t: '+{v}% Poison Damage', pre: 'Venomous', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'arcanePct', t: '+{v}% Arcane Damage', pre: 'Mystic', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'holyPct', t: '+{v}% Holy Damage', pre: 'Blessed', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'shadowPct', t: '+{v}% Shadow Damage', pre: 'Cursed', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'bloodPct', t: '+{v}% Blood Damage', pre: 'Sanguine', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'acidPct', t: '+{v}% Acid Damage', pre: 'Caustic', min: 8, max: 18, sc: 0.02, slots: 'WOHR' },
  { s: 'cdr', t: '+{v}% Cooldown Reduction', pre: 'Hastened', min: 3, max: 7, sc: 0.002, slots: 'HOGR', w: 0.6 },
  { s: 'areaPct', t: '+{v}% Area of Effect', pre: 'Vast', min: 5, max: 12, sc: 0.003, slots: 'WOB', w: 0.6 },
  { s: 'projSpeed', t: '+{v}% Projectile Speed', pre: 'Hurtling', min: 6, max: 15, sc: 0.003, slots: 'WGV', w: 0.6, perk: 1 },
  { s: 'xpPct', t: '+{v}% Experience Gained', suf: 'of Learning', min: 3, max: 8, sc: 0.002, slots: 'HBRN', w: 0.5, perk: 1 },
  { s: 'bossDmg', t: '+{v}% Damage to Bosses', pre: 'Slayer\'s', min: 8, max: 18, sc: 0.01, slots: 'WGOSVE', w: 0.5, perk: 1 },
  { s: 'skillsAll', t: '+{v} to All Skills', pre: 'Exalted', min: 1, max: 1, sc: 0, slots: 'WOHBR', w: 0.25, minPl: 30 },
  { s: 'skillTree0', t: '+{v} to {tree0} Skills', pre: 'Adept\'s', min: 1, max: 2, sc: 0, slots: 'WOH', w: 0.25, minPl: 10 },
  { s: 'skillTree1', t: '+{v} to {tree1} Skills', pre: 'Adept\'s', min: 1, max: 2, sc: 0, slots: 'WOH', w: 0.25, minPl: 10 },
  { s: 'skillTree2', t: '+{v} to {tree2} Skills', pre: 'Adept\'s', min: 1, max: 2, sc: 0, slots: 'WOH', w: 0.25, minPl: 10 },
  { s: 'skillTree3', t: '+{v} to {tree3} Skills', pre: 'Adept\'s', min: 1, max: 2, sc: 0, slots: 'WOH', w: 0.25, minPl: 10 },
];
export const AFFIX_BY_STAT = Object.fromEntries(AFFIXES.map((a) => [a.s, a]));
const SLOT_LETTER = { weapon: 'W', offhand: 'O', head: 'H', shoulders: 'S', body: 'B', bracers: 'V', hands: 'G', belt: 'E', cloak: 'C', legs: 'L', feet: 'F', necklace: 'N', ring: 'R', trinket: 'T' };

export const LEGENDARY = {
  thunder: { name: 'Thunderstruck', desc: 'Each equipped copy makes one 12% roll on each player hit; a successful bolt deals 60% of the hit damage.', affected: 'Player hits', stacking: 'Each copy rolls independently, so a second copy can call a second bolt on the same hit. Proc hits cannot recurse.' },
  echo: { name: 'The Remembering', desc: 'Compatible skills gain +{0}% chance to cast twice.', affected: 'Compatible active skills', stacking: 'Echo chance adds from copies and is subject to the shared 60% echo cap.' , stats: [['echoChance', 20]] },
  split: { name: 'Splintering', desc: 'Projectiles gain +{0}% chance to split into three on their first hit.', affected: 'Projectile skills', stacking: 'Split chance adds from copies; the resulting projectiles use the normal damage and hit rules.', stats: [['splitChance', 100]] },
  vamp: { name: 'Crimson Covenant', desc: '+{0}% Life Steal. Each equipped copy also heals 2% of maximum life on a kill.', affected: 'Player damage and kills', stacking: 'Life Steal adds with other sources; each copy adds another 2% maximum-life heal per kill.', stats: [['lifeSteal', 6]] },
  inferno: { name: 'Infernal Path', desc: 'While moving, leave burning ground that deals 30% of your base skill damage every 0.5 seconds for 2 seconds.', affected: 'Player movement', stacking: 'Trail damage scales linearly with copies; each trail keeps its normal tick interval.' },
  bloodbath: { name: 'Bloodbath', desc: 'Enemies you kill erupt nearby for 35% of their maximum life per equipped copy.', affected: 'Player kills', stacking: 'A kill creates one explosion; each copy adds 35% maximum-life damage to that explosion.' },
  frostbite: { name: 'Frostbite', desc: 'Hits chill enemies by 30% for 2.2 seconds. Each copy has a 10% chance to freeze eligible non-boss enemies for 1.4 seconds.', affected: 'Player hits', stacking: 'Each copy makes an independent 10% freeze roll, up to a 50% combined chance.' },
  surge: { name: 'Arcane Surge', desc: 'Casting has a 15% chance to refund the skill’s mana cost.', affected: 'Player skill casts', stacking: 'Each copy makes an independent 15% refund roll; combined chance is 1 − 0.85^copies.' },
  wraith: { name: 'Wraithwalk', desc: '+{0}% movement speed.', affected: 'Player movement', stacking: 'Movement speed adds from copies. Monster phasing is not granted by this equipment power.', stats: [['moveSpeed', 25]] },
  hammer: { name: 'Hammerfall', desc: 'Every sixth player hit calls a spinning holy hammer that deals 50–70% of the hit damage.', affected: 'Player hits', stacking: 'Each copy adds one hammer to the same sixth-hit trigger.' },
  orbit: { name: 'Orbiting Shards', desc: 'Three spectral blades orbit you permanently, each dealing 40% of your base skill damage on contact.', affected: 'Player orbiting attack', stacking: 'Each copy adds three blades; orbit damage and collision are handled by the normal hazard system.' },
  phoenix: { name: 'Phoenix Heart', desc: 'Survive a killing blow and return with 50% life; the recovery is 90 seconds.', affected: 'Player fatal damage', stacking: 'Each additional copy grants one extra revival before the shared 90-second recovery.' },
  glass: { name: 'Glass Cannon', desc: '+{0}% damage and {1}% maximum life.', affected: 'Player damage and maximum life', stacking: 'Both modifiers add from copies and remain subject to the game’s normal stat calculations.', stats: [['dmgPct', 60], ['lifePct', -30]] },
  prism: { name: 'Prismatic', desc: '+1 projectile to eligible projectile skills.', affected: 'Eligible projectile skills', stacking: 'Additional projectile count adds from copies; native projectile patterns are preserved.', stats: [['extraProj', 1]] },
  giant: { name: 'Giant’s Reach', desc: '+{0}% area of effect.', affected: 'Player abilities with area scaling', stacking: 'Area of effect adds from copies and uses the normal area cap.', stats: [['areaPct', 30]] },
  chain: { name: 'Chain Reaction', desc: 'Chains, bounces and pierces gain two additional repeats each.', affected: 'Player projectiles and chain effects', stacking: 'Chain, bounce and pierce counts add from copies.', stats: [['chainPlus', 2], ['pierce', 2]] },
  nova: { name: 'Nova Heart', desc: '{0}% chance on cast to release a nova matching the skill’s element for 50% of its base damage.', affected: 'Player skill casts', stacking: 'Nova chance adds from copies and is evaluated once per cast.', stats: [['novaOnCast', 25]] },
  greed: { name: 'Midas Touch', desc: '+{0}% gold find. Each kill has a 15% chance to burst into four gold piles per copy.', affected: 'Player gold rewards and kills', stacking: 'Gold Find adds from copies; each copy makes an independent coin-burst roll per kill.', stats: [['goldFind', 80]] },
  berserk: { name: 'Berserker', desc: 'Gain 4% damage for every 10% of life missing.', affected: 'Player outgoing damage', stacking: 'The missing-life damage bonus stacks linearly across copies.' },
  thorns: { name: 'Iron Maiden', desc: 'Attackers take 150% of the damage they deal to you.', affected: 'Player damage reflection', stacking: 'Each copy adds another 150% reflection; the reflected hit cannot recursively reflect.' },
  legion: { name: 'Legion', desc: 'Your summons gain +{0}% damage and life.', affected: 'Player-owned summons', stacking: 'Summon damage and life modifiers add from copies.', stats: [['summonPct', 60]] },
  crit: { name: 'Executioner', desc: '+{0}% critical chance and +{1}% critical damage.', affected: 'Player critical strikes', stacking: 'Both stats add from copies and retain the normal critical chance cap.', stats: [['critChance', 10], ['critDmg', 60]] },
};
Object.assign(LEGENDARY, CLASS_RELIC_EFFECTS);

// Additional universal options use existing stat and proc hooks. Every entry
// remains eligible for every class; thematic metadata only applies the small
// approved 1.10x/1.25x selection weights.
Object.assign(LEGENDARY, {
  vital_reserve:{ name:'Vital Reserve', desc:'+{0}% maximum health.', stats:[['lifePct',14]], relevantClasses:['paladin','barbarian','slime_lord','death_knight'] },
  black_iron:{ name:'Black Iron', desc:'+{0}% damage reduction.', stats:[['reduce',7]], relevantClasses:['paladin','barbarian','death_knight','monk'] },
  renewing_ash:{ name:'Renewing Ash', desc:'+{0} health regeneration.', stats:[['lifeRegen',20]], relevantClasses:['paladin','monk'] },
  deep_reservoir:{ name:'Deep Reservoir', desc:'+{0} maximum mana.', stats:[['mana',80]], relevantClasses:['wizard','necromancer','arcane_sorcerer','carrion_witch'] },
  measured_breath:{ name:'Measured Breath', desc:'+{0} mana regeneration per second.', stats:[['manaRegen',4]], relevantClasses:['wizard','monk','arcane_sorcerer'] },
  fleet_foot:{ name:'Fleet Foot', desc:'+{0}% movement speed.', stats:[['moveSpeed',12]], relevantClasses:['ranger','rogue','ninja','monk'] },
  war_rhythm:{ name:'War Rhythm', desc:'+{0}% attack speed.', stats:[['atkSpeed',12]], relevantClasses:['barbarian','ranger','gunner','monk'] },
  quickened_mind:{ name:'Quickened Mind', desc:'+{0}% cast speed.', stats:[['castSpeed',12]], relevantClasses:['wizard','arcane_sorcerer','bard','carrion_witch'] },
  focused_edge:{ name:'Focused Edge', desc:'+{0}% critical chance.', stats:[['critChance',7]], relevantClasses:['ranger','rogue','gunner'] },
  cruel_precision:{ name:'Cruel Precision', desc:'+{0}% critical damage.', stats:[['critDmg',35]], relevantClasses:['lancer','rogue','barbarian'] },
  swift_return:{ name:'Swift Return', desc:'+{0}% cooldown recovery.', stats:[['cdr',9]], relevantClasses:['arcane_sorcerer','wizard','ninja'] },
  far_reach:{ name:'Far Reach', desc:'+{0}% area of effect.', stats:[['areaPct',16]], relevantClasses:['carrion_witch','wizard','totem_master'] },
  ember_bond:{ name:'Ember Bond', desc:'+{0}% Fire damage.', stats:[['firePct',16]], relevantElements:['fire'] },
  rime_bond:{ name:'Rime Bond', desc:'+{0}% Cold damage.', stats:[['coldPct',16]], relevantElements:['cold'] },
  storm_bond:{ name:'Storm Bond', desc:'+{0}% Lightning damage.', stats:[['lightPct',16]], relevantElements:['light'] },
  grave_bond:{ name:'Grave Bond', desc:'+{0}% Shadow damage.', stats:[['shadowPct',16]], relevantElements:['shadow'] },
  holy_bond:{ name:'Holy Bond', desc:'+{0}% Holy damage.', stats:[['holyPct',16]], relevantElements:['holy'] },
  venom_bond:{ name:'Venom Bond', desc:'+{0}% Poison damage.', stats:[['poisonPct',16]], relevantElements:['poison'] },
  boss_hunter:{ name:'Boss Hunter', desc:'+{0}% damage against bosses.', stats:[['bossDmg',16]], relevantClasses:['lancer','dragon_knight','dragoon'] },
  wayfarer:{ name:'Wayfarer’s Measure', desc:'+{0}% experience gained.', stats:[['xpPct',10]] },
  finder:{ name:'Finder’s Due', desc:'+{0}% equipment find.', stats:[['magicFind',12]] },
  universal_accord:{ name:'Universal Accord', desc:'Your damaging skills deal +{0}% damage.', stats:[['dmgPct',12]] },
  holy_judgment:{ name:'Judgment’s Wake', desc:'Player hits have a 10% chance to release a Holy nova dealing 70% of the triggering hit.', procs:[{on:'hit',chance:0.1,fx:'nova',el:'holy',mult:0.7,r:2.2}], relevantElements:['holy'] },
  cinderfall:{ name:'Cinderfall', desc:'Skill casts have a 10% chance to call a Fire meteor dealing 90% of the recent hit.', procs:[{on:'cast',chance:0.1,fx:'meteor',el:'fire',mult:0.9,r:1.6}], relevantElements:['fire'] },
  storm_arc:{ name:'Storm Arc', desc:'Player hits have a 10% chance to chain Lightning for 65% of the hit.', procs:[{on:'hit',chance:0.1,fx:'chain',el:'light',mult:0.65,r:5}], relevantElements:['light'] },
  void_rift:{ name:'Quiet Rift', desc:'Player hits have a 10% chance to open a Shadow rift dealing 85% of the hit.', procs:[{on:'hit',chance:0.1,fx:'void',el:'shadow',mult:0.85,r:1.8}], relevantElements:['shadow'] },
});
for (const power of Object.values(LEGENDARY)) {
  if (!power.affected) {
    const events = [...new Set((power.procs || []).map((proc) => proc.on).filter(Boolean))];
    power.affected = events.length ? `Player ${events.join(' and ')} effects` : 'Character statistics';
  }
  if (!power.stacking) power.stacking = power.procs?.length
    ? 'Identical copies share one proc stream; passive stat bonuses add together.'
    : 'Stat bonuses from copies add together and remain subject to the usual stat caps.';
}

// Legacy class-themed stat powers remain universal Trinket effects. Named
// ability-bound effects are generated only for the separate Class Relic slot.
const CLASS_RELICS = {
  paladin: ['The Oath of Dawn', 'A consecrated vow hardens the bearer by {0}%.', 'armorPct', 20, 'armor'],
  ranger: ['The Green Hunt', 'The old forest grants {0}% critical chance.', 'critChance', 8, 'percent'],
  wizard: ['The Ember Thesis', 'A forbidden theorem grants {0}% cast speed.', 'castSpeed', 20, 'percent'],
  necromancer: ['The Bone Testament', 'A death-bound covenant grants summons {0}% damage and life.', 'summonPct', 24, 'percent'],
  barbarian: ['The Red Howl', 'Battle fury grants {0}% damage.', 'dmgPct', 22, 'percent'],
  dragoon: ['The Wyrm’s Accord', 'Draconic blood grants {0}% damage against bosses.', 'bossDmg', 20, 'percent'],
  totem_master: ['The Ancestor’s Pact', 'The ancestors grant summons {0}% damage and life.', 'summonPct', 24, 'percent'],
  death_knight: ['The Gravebound Crown', 'A buried king’s malice grants {0}% life steal.', 'lifeSteal', 12, 'percent'],
  arcane_sorcerer: ['The Astral Meridian', 'A measured constellation grants {0}% cooldown reduction.', 'cdr', 14, 'percent'],
  carrion_witch: ['The Mire Matron’s Seal', 'The carrion court expands hostile area effects by {0}%.', 'areaPct', 22, 'percent'],
  bard: ['The Last Refrain', 'An ancient melody grants {0}% echo chance.', 'echoChance', 18, 'percent'],
  slime_lord: ['The Crown of the Deep Pool', 'The primordial ooze grants {0}% maximum life.', 'lifePct', 18, 'percent'],
  boomerang_knight: ['The Returning Oath', 'Every returning arc grants {0} additional projectile.', 'extraProj', 1, 'whole'],
  lancer: ['The Unbroken Pennon', 'A veteran’s standard grants {0}% critical damage.', 'critDmg', 36, 'percent'],
  dragon_knight: ['The Scale Sovereign', 'An elder wyrm’s scale grants {0}% damage.', 'dmgPct', 22, 'percent'],
  gunner: ['The Last Cartridge', 'A gunsmith’s impossible round grants {0} additional projectile.', 'extraProj', 1, 'whole'],
  monk: ['The Still Thunder', 'Perfect stillness grants {0}% attack speed.', 'atkSpeed', 20, 'percent'],
  rogue: ['The Veiled Promise', 'A secret oath grants {0}% critical chance.', 'critChance', 8, 'percent'],
  ninja: ['The Moonless Vow', 'The hidden path grants {0}% movement speed.', 'moveSpeed', 16, 'percent'],
};
const CLASS_RELIC_ART_THEMES = {
  paladin:'sacred-relics', ranger:'martial-natural-charms', wizard:'magical-artifacts', necromancer:'dark-relics',
  barbarian:'martial-natural-charms', dragoon:'martial-natural-charms', totem_master:'sacred-relics', death_knight:'dark-relics',
  arcane_sorcerer:'magical-artifacts', carrion_witch:'dark-relics', bard:'magical-artifacts', slime_lord:'magical-artifacts',
  boomerang_knight:'martial-natural-charms', lancer:'martial-natural-charms', dragon_knight:'dark-relics', gunner:'martial-natural-charms',
  monk:'sacred-relics', rogue:'dark-relics', ninja:'martial-natural-charms',
};
const generatedClassLegendaries = {};
for (const [classId, [name, desc, stat, value, scaleKind]] of Object.entries(CLASS_RELICS)) {
  const className = CLASSES[classId]?.name || classId;
  generatedClassLegendaries[`class_${classId}`] = {
    name, desc, category:'universal', artTheme:CLASS_RELIC_ART_THEMES[classId],
    affected:`${className}-themed universal stat`, stacking:'Usable by every class; the underlying stat retains its normal cap and combat rules.', stats:[[stat, value]],
    scaleProfile:scaleKind === 'whole' ? null : { floor:0.1, start:12, full:90 },
  };
}
Object.assign(LEGENDARY, generatedClassLegendaries);
Object.assign(LEGENDARY, CLASS_RELIC_EFFECTS);
for (const [id, power] of Object.entries(LEGENDARY)) power.category ||= 'universal';

/** Category-weighted roll: catalog size cannot change the 65/25/10 class split. */
const CLASS_PRIMARY_ELEMENT = Object.freeze({ paladin:'holy', ranger:'poison', wizard:'fire', necromancer:'shadow', barbarian:'phys', dragoon:'light', totem_master:'poison', death_knight:'cold', arcane_sorcerer:'arcane', carrion_witch:'poison', bard:'arcane', slime_lord:'poison', boomerang_knight:'phys', lancer:'holy', dragon_knight:'fire', gunner:'phys', monk:'holy', rogue:'shadow', ninja:'shadow' });
export function legendaryPowerWeights(classId) {
  const element = CLASS_PRIMARY_ELEMENT[classId];
  const weights = {};
  for (const [id, power] of Object.entries(LEGENDARY)) {
    if (power.category !== 'universal' || power.classId) continue;
    const classRelevant = power.relevantClasses?.includes(classId);
    const elementRelevant = element && power.relevantElements?.includes(element);
    weights[id] = elementRelevant ? 1.25 : classRelevant ? 1.1 : 1;
  }
  return weights;
}
export function rollLegendaryPower(classId = null) {
  const weights = legendaryPowerWeights(CLASSES[classId] ? classId : null);
  return weighted(Object.entries(weights));
}
export const TRINKET_ART_THEME = {
  thunder: 'magical-artifacts', echo: 'magical-artifacts', split: 'martial-natural-charms', vamp: 'dark-relics',
  inferno: 'martial-natural-charms', bloodbath: 'dark-relics', frostbite: 'magical-artifacts', surge: 'magical-artifacts',
  wraith: 'dark-relics', hammer: 'sacred-relics', orbit: 'magical-artifacts', phoenix: 'sacred-relics', glass: 'magical-artifacts',
  prism: 'magical-artifacts', giant: 'sacred-relics', chain: 'martial-natural-charms', nova: 'magical-artifacts', greed: 'sacred-relics',
  berserk: 'martial-natural-charms', thorns: 'dark-relics', legion: 'dark-relics', crit: 'martial-natural-charms',
};
for (const [id, power] of Object.entries(LEGENDARY)) if (power.artTheme) TRINKET_ART_THEME[id] = power.artTheme;

/**
 * A legendary power's strength by the item's power level: its stats (and the numbers in its text) grow from 15% to
 * full strength at power level 90, so an early Mythic's power is a taste, not a crutch, and a level 25 Rare still
 * beats a level 10 Mythic. Whole-number powers (+1 projectile, +2 chains) don't scale.
 */
export const legendaryScale = (pl) => clamp((pl - 10) / 80, 0.15, 1);
export function legendaryPowerScale(power, pl) {
  const profile = power?.scaleProfile;
  if (!profile) return legendaryScale(pl);
  return clamp(profile.floor + (pl - profile.start) * (1 - profile.floor) / Math.max(1, profile.full - profile.start), profile.floor, 1);
}
const WHOLE = new Set(['extraProj', 'chainPlus', 'pierce']);
export function legendaryStats(item, classId = null) {
  const L = item.legendary && LEGENDARY[item.legendary];
  if (!L || !L.stats || (classId && L.classId && classId !== L.classId)) return [];
  const k = legendaryPowerScale(L, item.slot === 'trinket' || item.slot === 'classRelic'
    ? legendaryPowerLevel(item)
    : powerLevel(item.ilvl, equipmentTierOf(item)));
  return L.stats.map(([st, v]) => [st, WHOLE.has(st) ? v : Math.round(v * k)]);
}
/** The power's text with its scaled numbers. */
export function legendaryDesc(item, classId = null) {
  const L = LEGENDARY[item.legendary], st = legendaryStats(item, classId);
  return L.desc.replace(/\{(\d)\}/g, (_, i) => st[+i] ? String(st[+i][1]) : '?');
}

// ---------------------------------------------------------------- class catalog items
// A class art pack (assets/sprites/classes/<cls>/<cls>.json) names that class's weapons and shields. While a
// hero of that class plays, every drop, vendor item and starting item of those slots is one of the catalog
// pieces of the rolled rarity (with its own name and icon) when one fits the slot and base; everything else
// stays a generic item. (Body armor and helmets look like the class's gear art: core/gearart.js.)
let classPool = null;
const BASE_WORDS = [
  ['sword', /Sword|Sabre|Blade|Edge|Falchion|Estoc|Rapier|Scimitar|Amen/], ['axe', /Axe|Cleaver|Executioner|Reaver/],
  ['hammer', /Hammer|Maul/], ['spear', /Spear|Lance|Trident|Glaive|Halberd|Pike/], ['mace', /Mace|Club|Flail|Scourge/],
];
/** The generic weapon base a catalog weapon behaves as (by its name; swords by default). */
export function catalogBase(name) {
  for (const [b, re] of BASE_WORDS) if (re.test(name)) return b;
  return 'sword';
}
export function setClassItems(cls, meta) {
  if (!meta) { classPool = null; return; }
  // Imported class art catalogs still use their historical six art-band labels;
  // these map to artwork only and do not participate in equipment drop logic.
  const catalogBands = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4, Mythic: EQUIPMENT_TIER_6, Abyssal: EQUIPMENT_TIER_6 };
  const rar = (r) => catalogBands[r] ?? EQUIPMENT_TIER_1;
  classPool = { weapon: [], offhand: [] };
  for (const [id, e] of Object.entries(meta.items)) {
    if (e.kind !== 'weapon' && e.kind !== 'shield') continue;
    const slot = e.kind === 'shield' ? 'offhand' : 'weapon';
    classPool[slot].push({ id, cls, name: e.name, rarity: rar(e.rarity), base: slot === 'offhand' ? 'shield' : catalogBase(e.name) });
  }
}
function classItem(slot, rarity, base) {
  const list = classPool && classPool[slot];
  if (!list) return null;
  const band = Math.min(EQUIPMENT_TIER_6, rarity);
  const fits = list.filter((e) => e.rarity === band && (!base || e.base === base));
  if (fits.length) return pick(fits);
  const nearby = list.filter((e) => (!base || e.base === base)).sort((a, b) => Math.abs(a.rarity - band) - Math.abs(b.rarity - band));
  return nearby.length ? pick(nearby.slice(0, Math.max(1, nearby.filter((e) => e.rarity === nearby[0].rarity).length))) : null;
}

// ---------------------------------------------------------------- gems
export const GEM_TIERS = ['Chipped', 'Flawed', '', 'Flawless', 'Perfect', 'Royal', 'Imperial', 'Celestial', 'Abyssal', 'Eternal'];
export const MAX_GEM_TIER = GEM_TIERS.length - 1;
const GEM_MULT = [1, 1.8, 3, 4.5, 6.5, 9, 13, 18, 25, 35];
/** Gem Forge prices: fusing three gems of a tier into one of the next, or refining a single gem (much dearer). */
export const gemFuseCost = (tier) => Math.round(80 * Math.pow(2.2, tier));
export const gemRefineCost = (tier, special) => Math.round((special ? 2400 : 900) * Math.pow(2.6, tier));
export const GEMS = {
  ruby: { name: 'Ruby', color: '#e0203a', stats: [['life', 8], ['firePct', 4]] },
  sapphire: { name: 'Sapphire', color: '#2a5aff', stats: [['mana', 6], ['coldPct', 4]] },
  topaz: { name: 'Topaz', color: '#ffc020', stats: [['magicFind', 4], ['lightPct', 4]] },
  emerald: { name: 'Emerald', color: '#20c050', stats: [['dex', 2], ['poisonPct', 4]] },
  amethyst: { name: 'Amethyst', color: '#a040e0', stats: [['str', 2], ['armor', 6]] },
  diamond: { name: 'Diamond', color: '#e8f4ff', stats: [['resAll', 2], ['holyPct', 3]] },
  onyx: { name: 'Onyx', color: '#3a3448', stats: [['lifeSteal', 0.4], ['shadowPct', 4]] },
  opal: { name: 'Opal', color: '#f0d0ff', stats: [['int', 2], ['castSpeed', 1.5]] },
  jade: { name: 'Jade', color: '#40d0a0', stats: [['atkSpeed', 1.5], ['critChance', 0.6]] },
  bloodstone: { name: 'Bloodstone', color: '#a00018', stats: [['critDmg', 4], ['bloodPct', 4]] },
  moonstone: { name: 'Moonstone', color: '#c0d8ff', stats: [['cdr', 0.8], ['manaRegen', 0.5]] },
  sunstone: { name: 'Sunstone', color: '#ffa020', stats: [['arcanePct', 4], ['lifeRegen', 0.6]] },
  // shot-pattern / skill gems (rare). Fewer tiers matter: values per tier below.
  prism: { name: 'Prism Shard', color: '#ffffff', special: true, stats: [['extraProj', 0.34]], desc: 'More projectiles' },
  twinsoul: { name: 'Twinsoul Gem', color: '#ff80ff', special: true, stats: [['echoChance', 3]], desc: 'Chance to echo-cast' },
  splitter: { name: 'Splitter Garnet', color: '#ff5030', special: true, stats: [['splitChance', 8]], desc: 'Projectiles split on hit' },
  orbit: { name: 'Orbit Pearl', color: '#e0f0ff', special: true, stats: [['orbitOnCast', 4]], desc: 'Casts spawn orbiting orbs' },
  novacore: { name: 'Nova Core', color: '#ffd040', special: true, stats: [['novaOnCast', 4]], desc: 'Casts release novas' },
  chainlink: { name: 'Chainlink Agate', color: '#a0a0ff', special: true, stats: [['chainPlus', 0.34], ['pierce', 0.34]], desc: 'Extra chains & pierce' },
  titan: { name: 'Titan Heart', color: '#c06030', special: true, stats: [['areaPct', 4]], desc: 'Bigger areas' },
  seeker: { name: 'Seeker\'s Eye', color: '#40ffc0', special: true, stats: [['homing', 0.34], ['projSpeed', 5]], desc: 'Homing projectiles' },
  classgem: { name: 'Tear of the Ancients', color: '#ffe0a0', special: true, stats: [['skillsAll', 0.34]], desc: '+Skill levels' },
  // Sigil Stones (the 'sig' gem; its tier is the rank, 0-19): what a stone gives depends on the slot it sits in, and
  // set in the right order in a plain item they write a Glyphword (data/relics.js). Three fuse into the next rank.
  sig: { name: 'Sigil Stone', color: '#ffd88a', sigil: true, stats: [] },
};
const GEM_KEYS = Object.keys(GEMS);
const NORMAL_GEMS = GEM_KEYS.filter((k) => !GEMS[k].special && !GEMS[k].sigil);
const SPECIAL_GEMS = GEM_KEYS.filter((k) => GEMS[k].special);

// ---------------------------------------------------------------- Sigil Stones
// w: in a weapon, a: in armor (head, body, off-hand, hands, legs, feet), r: in a ring. A rank r stone gives base x
// sigilMult(r): about 1.4x one stat of the best gem that drops at the same depth (a stone gives one stat, a gem two),
// so a Sigil is worth socketing on its own; whole skill levels stay whole. Each rank unlocks every 25 depths.
export const SIGILS = [
  { name: 'Ash', color: '#ff8040', w: ['firePct', 4], a: ['resFire', 3], r: ['life', 6] },
  { name: 'Bryn', color: '#80c8ff', w: ['coldPct', 4], a: ['resCold', 3], r: ['mana', 5] },
  { name: 'Cael', color: '#fff080', w: ['lightPct', 4], a: ['resLight', 3], r: ['magicFind', 2] },
  { name: 'Dov', color: '#80e060', w: ['poisonPct', 4], a: ['resPoison', 3], r: ['goldFind', 4] },
  { name: 'Esk', color: '#c8c0b0', w: ['physPct', 4], a: ['armor', 8], r: ['str', 2] },
  { name: 'Fen', color: '#e05040', w: ['dmgPct', 3], a: ['life', 8], r: ['dex', 2] },
  { name: 'Gur', color: '#a08060', w: ['flatDmg', 1.5], a: ['armorPct', 3], r: ['vit', 2] },
  { name: 'Hask', color: '#ffb060', w: ['atkSpeed', 1.5], a: ['lifeRegen', 0.6], r: ['atkSpeed', 1.2] },
  { name: 'Ivo', color: '#c090ff', w: ['castSpeed', 1.5], a: ['mana', 6], r: ['castSpeed', 1.2] },
  { name: 'Jorn', color: '#f0f0f0', w: ['critChance', 0.6], a: ['block', 0.8], r: ['critChance', 0.5] },
  { name: 'Kesh', color: '#ffc040', w: ['critDmg', 4], a: ['resAll', 1.5], r: ['critDmg', 3] },
  { name: 'Lyr', color: '#fff4c0', w: ['holyPct', 4], a: ['reduce', 0.3], r: ['int', 2] },
  { name: 'Mord', color: '#9060c0', w: ['shadowPct', 4], a: ['lifeSteal', 0.3], r: ['manaSteal', 0.3] },
  { name: 'Nath', color: '#80a0ff', w: ['arcanePct', 4], a: ['cdr', 0.5], r: ['cdr', 0.4] },
  { name: 'Orr', color: '#c02030', w: ['bloodPct', 4], a: ['thorns', 3], r: ['lifePct', 0.5] },
  { name: 'Pell', color: '#60e0c0', w: ['areaPct', 1.2], a: ['lifePct', 0.5], r: ['areaPct', 1] },
  { name: 'Quell', color: '#ff6060', w: ['bossDmg', 3], a: ['resAll', 1.5], r: ['bossDmg', 2] },
  { name: 'Ruv', color: '#e0c080', w: ['allAttr', 1.2], a: ['allAttr', 1.2], r: ['allAttr', 1.2] },
  { name: 'Syl', color: '#ffe0f0', w: ['dmgPct', 4], a: ['reduce', 0.35], r: ['xpPct', 0.5] },
  { name: 'Thane', color: '#ffd700', w: ['skillsAll', 1], a: ['lifePct', 0.45], r: ['skillsAll', 1] },
];
export const SIGIL_MAX = SIGILS.length - 1;
const FIXED = new Set(['skillsAll']);
/** A rank's multiplier on its stones' base values (1.4 at rank 0 up to 49 at rank 19, like the gem grades). */
export const sigilMult = (rank) => 1.4 * (1 + 34 * Math.pow(rank / SIGIL_MAX, 1.3));
/** The slot letter a socket counts as for a Sigil: w(eapon), r(ing) or a(rmor). */
export const sigilSlot = (slot) => (slot === 'weapon' ? 'w' : slot === 'ring' || slot === 'necklace' ? 'r' : 'a');
export function sigilStats(rank, slot) {
  const S = SIGILS[clamp(rank, 0, SIGIL_MAX)];
  if (!slot) return [];
  const [s, b] = S[sigilSlot(slot)];
  const v = FIXED.has(s) ? b : b * sigilMult(rank);
  return [[s, Math.round(v * 10) / 10]];
}
/** The first eligible depth for a Sigil rank (zero-based rank 0 is the Rank 1 Ash Sigil). */
export const sigilMinDepth = (rank) => 1 + clamp(Math.floor(Number(rank) || 0), 0, SIGIL_MAX) * 25;
/** The highest eligible Sigil: rank 1 at Depth 1, each new rank every 25 depths. */
export const sigilCap = (depth) => clamp(Math.floor((Math.max(1, Number(depth) || 1) - 1) / 25), 0, SIGIL_MAX);
/** A Sigil from depth `depth`: mostly the few ranks just under its cap. */
export function rollSigil(depth, bonus = 0) {
  const cap = sigilCap(depth);
  let r = cap;
  while (r > 0 && chance(0.55 - bonus * 0.1)) r--;
  return makeGem('sig', r);
}
/** Gold to fuse three rank r Sigils into one rank r + 1 (follows the gold curve of the depth they drop at). */
export const sigilFuseCost = (rank) => Math.round(goldPile(depthLevelOf(rank * 24 + 12)) * 6);
const depthLevelOf = (d) => (d <= 60 ? d : Math.round(60 + (d - 60) * 0.45));
/** The highest grade a gem kind reaches (Sigils have twenty ranks). */
export const gemMaxTier = (gem) => (GEMS[gem] && GEMS[gem].sigil ? SIGIL_MAX : MAX_GEM_TIER);

export function gemStats(gem, tier, slot) {
  const g = GEMS[gem];
  if (g.sigil) return sigilStats(tier, slot);
  return g.stats.map(([s, v]) => {
    let val = v * GEM_MULT[tier];
    if (['extraProj', 'chainPlus', 'pierce', 'homing', 'skillsAll'].includes(s)) val = Math.max(s === 'chainPlus' || s === 'pierce' ? 1 : 0, Math.floor((tier + 1) * v + 0.0001)); // every Chainlink gives at least +1
    else val = Math.round(val * 10) / 10;
    return [s, val];
  }).filter(([, v]) => v > 0);
}
export function gemName(gem, tier) {
  if (GEMS[gem].sigil) return `${SIGILS[clamp(tier, 0, SIGIL_MAX)].name} Sigil`;
  const t = GEM_TIERS[tier];
  return (t ? t + ' ' : '') + GEMS[gem].name;
}

let UID = Date.now() % 1000000;
export const newUid = () => ++UID;

export function makeGem(gem, tier) {
  const rank = clamp(tier, 0, gemMaxTier(gem));
  return { uid: newUid(), type: 'gem', gem, tier: rank, count: 1, ilvl: GEMS[gem] && GEMS[gem].sigil ? sigilMinDepth(rank) : rank * 15 + 1 };
}
export function rollGem(ilvl, masteryPct = 0) {
  const maxTier = clamp(Math.floor(ilvl / 16), 0, 7); // the top two tiers only come from the Gem Forge
  const lowerTierChance = clamp(0.6 - Math.max(0, masteryPct) / 100, 0, 0.6);
  const tier = clamp(maxTier - (chance(lowerTierChance) ? randi(0, 1) : 0), 0, 7);
  const special = chance(0.08 + ilvl * 0.0012);
  return makeGem(special ? pick(SPECIAL_GEMS) : pick(NORMAL_GEMS), tier);
}

// --------------------------------------------------------------- items
// Affix values of the stats that scale (sc >= 0.01: damage, life, mana, attributes, armor...) grow AFFIX_K times
// faster with power level than (1 + pl * sc), re-anchored to equal it at AFFIX_ANCHOR: deep gear keeps its numbers
// while every level below is a visible step down, so each level up is an upgrade. Capped stats (resistances, speeds,
// crit, block...) keep their gentle growth.
const AFFIX_K = 2, AFFIX_ANCHOR = 80;
export function affixScale(sc, pl) {
  if (sc < 0.01) return 1 + pl * sc;
  return (1 + AFFIX_ANCHOR * sc) * (1 + pl * sc * AFFIX_K) / (1 + AFFIX_ANCHOR * sc * AFFIX_K);
}
// "+N Weapon Damage" rides the weapon damage curve (rollItem: weaponRef of the power level): 18-72% of a Common
// weapon's average at any depth. On the gentle affix curve it read "+0.00" on deep weapons (shownWeapon).
export const FLAT_DMG_K = 0.12;
export const flatDmgValue = (roll, pl, perk) => Math.max(1, Math.round((1 + 3 * roll) * FLAT_DMG_K * weaponRef(pl) * (perk ? PERK_MULT : LINE_MULT)));
export function affixValue(a, ilvl, rarity, roll = Math.random(), valueMultiplier = 1) {
  if (a.s === 'flatDmg') return Math.max(1, Math.round(flatDmgValue(roll, powerLevel(ilvl, rarity), a.perk) * valueMultiplier));
  const base = a.min + (a.max - a.min) * roll;
  const v = base * affixScale(a.sc, powerLevel(ilvl, rarity)) * (a.perk ? PERK_MULT : LINE_MULT);
  return Math.max(1, Math.round((a.min >= 1 && a.max <= 2 && a.sc === 0 ? Math.round(base) : Math.round(v)) * valueMultiplier));
}

/** Roll unique core stats or exactly one ordinary jewelry affix. */
function rollAffixes(item, count, perk = false, kind = 'core') {
  const letter = SLOT_LETTER[item.slot];
  const pl = powerLevel(item.ilvl, equipmentTierOf(item));
  const core = kind !== 'regular';
  const profile = equipmentProfile(item.slot, equipmentTierOf(item));
  const valueMultiplier = kind === 'core' ? profile.coreStatMultiplier : kind === 'enchant' ? ENCHANTER_STAT_VALUE_MULTIPLIER : 1;
  const pool = AFFIXES.filter((a) => {
    if ((a.minPl || 0) > pl || !!a.perk !== !!perk || item.affixes.some((x) => x.s === a.s)) return false;
    if (core) return !perk && (a.s !== 'flatDmg' || item.slot === 'weapon') && item.slot !== 'trinket';
    return a.slots.includes(letter) || (item.slot === 'necklace' && a.slots.includes('R'));
  });
  for (let i = 0; i < count && pool.length; i++) {
    const a = weighted(pool.map((p) => [p, (p.w ?? 1) * equipmentStatWeight(item.slot, p.s)]));
    pool.splice(pool.indexOf(a), 1);
    item.affixes.push({ s: a.s, v: affixValue(a, item.ilvl, equipmentTierOf(item), Math.random(), valueMultiplier), ...(perk ? { perk: true } : {}), ...(kind === 'core' ? { core: true } : kind === 'regular' ? { regular: true } : { enchant: true }) });
  }
}

/**
 * A drop's rarity. mf: magic find (%). bonus: a guardian's, chest's or event's better odds (0 = a plain kill).
 * ilvl: the item's level (rarities unlock with it; equipmentTierUnlock).
 */
export function equipmentTierDropWeights(mf = 0, bonus = 0, ilvl = 999, maxEquipmentTier = EQUIPMENT_TIERS.length - 1, minEquipmentTier = 0, lowerQualityBias = 1, tierWeights = null) {
  const cap = clamp(Math.floor(Number(maxEquipmentTier) || 0), 0, EQUIPMENT_TIERS.length - 1);
  const floor = clamp(Math.floor(Number(minEquipmentTier) || 0), 0, cap);
  const bias = clamp(Number(lowerQualityBias) || 1, 0.01, 1);
  return EQUIPMENT_TIERS.map((r) => {
    if (r.id < floor || r.id > cap) return [r.id, 0];
    const weight = Number.isFinite(tierWeights?.[r.id]) ? Math.max(0, tierWeights[r.id]) : r.weight;
    const progressionBias = Math.pow(bias, r.id - floor);
    return [r.id, (r.id === 0 ? weight / (1 + bonus) : weight * (1 + bonus * r.bonus) * mfMul(mf, r.id) * equipmentTierUnlock(r.id, ilvl)) * progressionBias];
  });
}
export function rollEquipmentTier(mf = 0, bonus = 0, ilvl = 999, maxEquipmentTier = EQUIPMENT_TIERS.length - 1, minEquipmentTier = 0, lowerQualityBias = 1, tierWeights = null) {
  return weighted(equipmentTierDropWeights(mf, bonus, ilvl, maxEquipmentTier, minEquipmentTier, lowerQualityBias, tierWeights));
}
export const rollRarity = rollEquipmentTier;
/** Magic find's multiplier on quality weights (at 100% it raises the share of Epic and above ~1.6x). */
export const mfMul = (mf, id) => 1 + Math.max(0, mf) / 100 * (EQUIPMENT_TIERS[id]?.mfBonus || 0);

const EPIC_A = ['Doom', 'Soul', 'Blood', 'Grim', 'Storm', 'Night', 'Wrath', 'Bone', 'Dread', 'Ember', 'Frost', 'Shadow', 'Hell', 'Star', 'Void', 'Rune', 'Gore', 'Plague', 'Dawn', 'Ash'];
const EPIC_B = ['bringer', 'reaver', 'fang', 'song', 'ward', 'call', 'bane', 'shard', 'heart', 'grasp', 'veil', 'brand', 'mourn', 'fall', 'spire', 'maw', 'crest', 'thorn', 'whisper', 'edge'];

export function rollItem(ilvl, opts = {}) {
  ilvl = Math.max(1, Math.round(ilvl));
  // Accept the old option keys at this boundary for save/data compatibility;
  // all current production callers use equipmentTier/maxEquipmentTier.
  const maxEquipmentTier = clamp(Math.floor(Number(opts.maxEquipmentTier ?? opts.maxRarity ?? EQUIPMENT_TIERS.length - 1) || 0), 0, EQUIPMENT_TIERS.length - 1);
  const minEquipmentTier = clamp(Math.floor(Number(opts.minEquipmentTier ?? opts.minRarity) || 0), 0, maxEquipmentTier);
  const selectedTier = opts.equipmentTier ?? opts.rarity ?? rollEquipmentTier(opts.mf || 0, opts.bonus || 0, ilvl, maxEquipmentTier, minEquipmentTier, opts.lowerQualityBias ?? 1, opts.tierWeights);
  const equipmentTier = clamp(Math.floor(Number(selectedTier) || 0), minEquipmentTier, maxEquipmentTier);
  // Select the category after the tier is known so a low-tier roll can never
  // randomly choose an unavailable trinket and silently lose the drop.
  const dropSlots = ['weapon','weapon','offhand','head','head','body','body','body','hands','legs','feet','shoulders','bracers','belt','cloak','necklace','ring','ring'];
  if (equipmentTier >= EQUIPMENT_TIER_5) dropSlots.push('trinket', 'classRelic');
  const slot = opts.slot || pick(dropSlots);
  if ((slot === 'trinket' || slot === 'classRelic') && equipmentTier < EQUIPMENT_TIER_5) return null;
  const rarity = equipmentTier;
  const profile = equipmentProfile(slot, equipmentTier);
  // Most items derive material tier from item level. A deliberately supplied
  // tier is used only by Completion Chest reward weighting; combat power and
  // item-level requirements remain based on ilvl.
  const tier = Number.isFinite(Number(opts.tier))
    ? clamp(Math.floor(Number(opts.tier)), 0, MATERIALS.length - 1)
    : tierOf(ilvl);
  const pl = powerLevel(ilvl, equipmentTier);
  // Choose a class-weighted base before class catalog art is selected. Explicit bases
  // (unique/set/quest rewards and class-default stock) remain authoritative.
  const generationClassId = opts.classId || ringCtx.classId || null;
  if (slot === 'weapon' && !opts.base && generationClassId) opts = { ...opts, base: smartLootWeaponBase(generationClassId) };
  if (slot === 'offhand' && !opts.base && generationClassId) opts = { ...opts, base: smartLootOffhandBase(generationClassId) };
  const item = { uid: newUid(), type: 'gear', slot, equipmentTier, rarity:equipmentTier, ilvl, tier, upg: 0, affixes: [], gems: [], sockets: 0 };
  const art = opts.generic || slot === 'ring' || slot === 'necklace' || slot === 'trinket' || slot === 'classRelic' ? null : classItem(slot, equipmentTier, opts.base);
  if (art) opts = { ...opts, base: art.base };
  if (slot === 'weapon') {
    item.base = opts.base || (ringCtx.classId ? smartLootWeaponBase(ringCtx.classId) : pick(ACTIVE_WEAPONS));
    const W = WEAPONS[item.base] || WEAPONS.sword;
    const avg = (6 + pl * 1.8 + 0.022 * pl * pl) * W.dmg;
    item.dmg = [Math.max(1, Math.round(avg * 0.8)), Math.max(2, Math.round(avg * 1.2))];
    item.icon = W.icon;
    item.baseName = W.names[Math.min(4, Math.floor(tier / 2))];
    if (W.crit) item.affixes.push({ s: 'critChance', v: W.crit, implicit: true });
    if (W.critDmg) item.affixes.push({ s: 'critDmg', v: W.critDmg, implicit: true });
    if (W.cast) item.affixes.push({ s: 'castSpeed', v: W.cast, implicit: true });
    if (W.atkSpeed) item.affixes.push({ s: 'atkSpeed', v: W.atkSpeed, implicit: true });
    if (W.spell) item.affixes.push({ s: 'dmgPct', v: W.spell, implicit: true });
    if (W.holyPct) item.affixes.push({ s: 'holyPct', v: W.holyPct, implicit: true });
    if (W.areaPct) item.affixes.push({ s: 'areaPct', v: W.areaPct, implicit: true });
    if (W.cdr) item.affixes.push({ s: 'cdr', v: W.cdr, implicit: true });
    if (W.lifeSteal) item.affixes.push({ s: 'lifeSteal', v: W.lifeSteal, implicit: true });
    if (W.pierce) item.affixes.push({ s: 'pierce', v: W.pierce, implicit: true });
  } else if (slot === 'offhand') {
    item.base = opts.base || offhandBase();
    const O = OFFHANDS[item.base] || OFFHANDS.shield;
    item.armor = baseArmorAt(ilvl, equipmentTier, slot, 0.9 + Math.random() * 0.2, item.base);
    item.icon = O.icon;
    item.baseName = O.names[Math.min(4, Math.floor(tier / 2))];
    if (O.block) item.affixes.push({ s: 'block', v: randi(O.block[0], O.block[1]), implicit: true });
    if (O.reduce) item.affixes.push({ s: 'reduce', v: randi(O.reduce[0], O.reduce[1]), implicit: true });
    if (O.spell) item.affixes.push({ s: 'dmgPct', v: randi(O.spell[0], O.spell[1]) + Math.floor(ilvl / 12), implicit: true });
    if (O.summon) item.affixes.push({ s: 'summonPct', v: randi(O.summon[0], O.summon[1]), implicit: true });
    if (O.crit) item.affixes.push({ s: 'critChance', v: randi(O.crit[0], O.crit[1]), implicit: true });
    if (O.cast) item.affixes.push({ s: 'castSpeed', v: randi(O.cast[0], O.cast[1]), implicit: true });
    if (O.cdr) item.affixes.push({ s: 'cdr', v: randi(O.cdr[0], O.cdr[1]), implicit: true });
    if (O.atkSpd) item.affixes.push({ s: 'atkSpeed', v: randi(O.atkSpd[0], O.atkSpd[1]), implicit: true });
    if (O.area) item.affixes.push({ s: 'areaPct', v: randi(O.area[0], O.area[1]), implicit: true });
    if (O.leech) item.affixes.push({ s: 'lifeSteal', v: randi(O.leech[0], O.leech[1]), implicit: true });
  } else if (slot === 'ring' || slot === 'necklace') {
    item.base = 'ring'; item.icon = 'ring';
    item.baseName = slot === 'necklace' ? ['Bone Pendant','Iron Amulet','Silver Locket','Runed Medallion','Abyssal Torque'][Math.min(4, Math.floor(tier / 2))] : RING_NAMES[tier];
    item.aug = rollAugments(rarity, pl, generationClassId, opts.learnedSkills || ringCtx.learned || {});
  } else if (slot === 'trinket') {
    item.base = 'trinket'; item.icon = 'trinket';
    item.baseName = ['Relic','Idol','Charm','Talisman','Artifact'][Math.min(4, Math.floor(tier / 2))];
  } else if (slot === 'classRelic') {
    const relicClassId = opts.relicClassId || rollClassRelicClass(generationClassId);
    const ability = rollClassRelicAbility(relicClassId);
    if (!CLASS_RELIC_TYPES[relicClassId] || !ability) return null;
    item.classId = relicClassId; item.abilityId = ability.id;
    item.base = `class-relic-${relicClassId}`; item.icon = 'class-relic';
    item.baseName = CLASS_RELIC_TYPES[relicClassId].name;
    item.legendary = rollClassRelicEffect(ability);
  } else {
    item.base = slot;
    const A = ARMORS[slot];
    item.armor = baseArmorAt(ilvl, equipmentTier, slot, 0.9 + Math.random() * 0.2);
    item.icon = A.icon;
    item.baseName = A.names[Math.min(4, Math.floor(tier / 2))];
  }
  const R = EQUIPMENT_TIERS[equipmentTier];
  rollAffixes(item, profile.coreStats);
  if (profile.regularAffixes) rollAffixes(item, profile.regularAffixes, true, 'regular');
  item.maxSockets = profile.socketCapacity;
  if (item.maxSockets <= 1 || !chance(0.45)) item.sockets = 0;
  else {
    // Natural generation must always leave room for paid socket upgrades.
    const candidates = Array.from({ length: item.maxSockets }, (_, n) => [n, Math.pow(0.58, n)]);
    item.sockets = weighted(candidates);
  }
  if (profile.legendaryPowers && slot !== 'classRelic') item.legendary = rollLegendaryPower(opts.classId || ringCtx.classId || null);
  if (rarity >= EQUIPMENT_TIER_4) item.title = pick(EPIC_A) + pick(EPIC_B);
  if (art) Object.assign(item, { art: art.id, artCls: art.cls, uname: art.name });
  else if (slot === 'ring' || slot === 'necklace') item.rname = ringName(item);
  else if (rarity >= EQUIPMENT_TIER_2) {
    const pre = item.affixes.find((a) => !a.implicit && AFFIX_BY_STAT[a.s].pre);
    const suf = item.affixes.find((a) => !a.implicit && AFFIX_BY_STAT[a.s].suf);
    item.pre = pre ? AFFIX_BY_STAT[pre.s].pre : null;
    item.suf = rarity >= EQUIPMENT_TIER_3 && suf ? AFFIX_BY_STAT[suf.s].suf : (suf && !pre ? AFFIX_BY_STAT[suf.s].suf : null);
  }
  item.req = Math.min(ilvl, MAX_LEVEL); // a level N item needs a level N hero (never past the cap): each level up opens the next step of gear
  const reqStat = itemReqStat(item);
  if (reqStat) item.reqStat = reqStat;
  if (opts.unid) item.unid = true;
  const classId = opts.classId || ringCtx.classId || 'universal';
  const theme = ['cloak', 'necklace', 'trinket'].includes(slot) ? 'universal' : slot === 'classRelic' ? item.classId : classId;
  const categoryArtwork = ['shoulders', 'bracers', 'belt', 'cloak'].includes(slot) && tier < 9;
  const themedCategoryArt = [];
  if (categoryArtwork) for (let variant = 1; variant <= 18; variant++) {
    const id = `equipment:${slot}:${classId}:material-${tier}:v${variant}`;
    if (equipmentArtworkRecord(id)) themedCategoryArt.push(id);
  }
  const categoryArtworkId = themedCategoryArt.length ? pick(themedCategoryArt) : `equipment:${slot}:universal:material-${tier}:v1`;
  item.artId = opts.artId || (art ? `class:${art.cls}:${art.id}` : slot === 'ring'
    ? `equipment:ring:tier-${String(equipmentTier + 1).padStart(2, '0')}:v1`
    : slot === 'necklace'
      ? `equipment:necklace:material-${tier}:v${tier < 8 ? randi(1, 2) : 1}`
      : slot === 'trinket'
    ? `equipment:trinket:${TRINKET_ART_THEME[item.legendary] || 'magical-artifacts'}:v${randi(1, 9)}`
    : slot === 'classRelic'
      ? `equipment:class-relic:${item.classId}:v${Math.max(1, equipmentTier === 19 ? 9 : Math.floor((Math.max(4, equipmentTier) - 2) / 2))}`
    : categoryArtwork
      ? categoryArtworkId
    : `equipment:${slot}:${theme}:material-${tier}:v${randi(1, 18)}`);
  const usableCategoryArtwork = opts.artId ? null : resolveEquipmentArtworkId(item, classId);
  if (usableCategoryArtwork) item.artId = usableCategoryArtwork;
  return item;
}

// ---------------------------------------------------------------- rings
// rollItem rolls a ring's augments for the hero who plays now (game.startChar sets this): their class, and their
// learned skills, which rings favour.
let ringCtx = {};
export function setRingContext(classId, learned) { ringCtx = { classId, learned }; }
/** What an augment targets, for names and tooltips: a skill's name, "Orbit skills" or "all skills". */
export function augTarget(a) {
  if (a.sk) return SKILLS[a.sk] ? SKILLS[a.sk].name : 'a lost skill';
  if (a.kind) return `${KIND_NAMES[a.kind] || a.kind} skills`;
  return 'all skills';
}
function ringName(item) {
  const a = item.aug[0];
  if (!a) return item.baseName;
  return `${AUGMENTS[a.id].word} ${item.baseName} of ${augTarget(a)}`;
}

/** Class Relics, Covenants and Glyphwords: their colours, and the hook that adds their stats. */
export const RELIC_COLORS = { classRelic:'#d9b45a', cov: '#35e0b8', glyph: '#f2e2b0' };
export const RELIC_NAMES = { classRelic:'Class Relic', cov: 'Covenant', glyph: 'Glyphword' };
export const RELIC_HOOK = { stats: null, glyph: null };

export function itemName(item) {
  if (item.relic && item.uname) return item.uname + (item.upg ? ` +${item.upg}` : '');
  const gw = item.type === 'gear' && RELIC_HOOK.glyph && RELIC_HOOK.glyph(item);
  if (gw) return gw.name + (item.upg ? ` +${item.upg}` : '');
  if (item.type === 'gem') return gemName(item.gem, item.tier);
  if (item.type === 'potion') return item.name;
  if (item.type === 'sheet') return sheetName(item);
  if (item.type === 'banner_kit') return item.name || "Lancer's Banner Kit";
  if (item.type === 'gear' && (item.slot === 'trinket' || item.slot === 'classRelic') && item.legendary && LEGENDARY[item.legendary]) return `${LEGENDARY[item.legendary].name} ${item.baseName || 'Relic'}${item.upg ? ` +${item.upg}` : ''}`;
  if (item.rname) return item.rname + (item.upg ? ` +${item.upg}` : '');
  if (item.uname) return item.uname + (item.upg ? ` +${item.upg}` : '');
  const base = `${MATERIALS[item.tier].name} ${item.baseName}`;
  const upg = item.upg ? ` +${item.upg}` : '';
  if (equipmentTierOf(item) >= EQUIPMENT_TIER_4) return `${item.title}${upg}`;
  return `${item.pre ? item.pre + ' ' : ''}${base}${item.suf ? ' ' + item.suf : ''}${upg}`;
}
export function itemBaseLine(item) {
  if (item.type !== 'gear') return '';
  if (item.slot === 'ring' || item.slot === 'necklace') return item.baseName;
  return `${MATERIALS[item.tier].name} ${item.baseName}`;
}
export function itemColor(item) {
  if (item.type === 'gem') return GEMS[item.gem].sigil ? '#ffd88a' : GEMS[item.gem].special ? '#ff9a2a' : '#c8f0ff';
  if (item.type === 'potion') return '#ffffff';
  if (item.type === 'sheet') return item.inked ? '#ffd88a' : '#e8dcc0';
  if (item.type === 'banner_kit') return '#ffd860';
  if (item.slot === 'classRelic') return RELIC_COLORS.classRelic;
  if (item.type === 'gear' && item.relic === 'cov') return EQUIPMENT_TIERS[equipmentTierOf(item)].color;
  if (item.relic) return RELIC_COLORS[item.relic];
  if (item.type === 'gear' && RELIC_HOOK.glyph && RELIC_HOOK.glyph(item)) return RELIC_COLORS.glyph;
  return EQUIPMENT_TIERS[equipmentTierOf(item)].color;
}

export const upgMult = (item) => 1 + (item.upg || 0) * 0.1;

/** All stat contributions of an item as [stat, value] pairs (excluding base dmg/armor). */
export function itemStats(item, classId = null) {
  const out = [];
  if (item.type !== 'gear') return out;
  const am = 1 + (item.upg || 0) * 0.04;
  for (const a of item.affixes) out.push([a.s, Math.round(a.v * (a.implicit ? 1 : am) * 10) / 10]);
  for (const a of item.enchant || []) out.push([a.s, Math.round(a.v * am * 10) / 10]);
  for (const g of item.gems) for (const s of gemStats(g.gem, g.tier, item.slot)) out.push(s);
  for (const s of legendaryStats(item, classId)) out.push(s);
  if (RELIC_HOOK.stats && (item.relic || item.gems.length)) for (const s of RELIC_HOOK.stats(item)) out.push(s);
  return out;
}

export function itemDmg(item) {
  const m = upgMult(item);
  return [Math.round(item.dmg[0] * m), Math.round(item.dmg[1] * m)];
}
export function itemArmor(item) { return Math.round((item.armor || 0) * upgMult(item)); }

const EQUIPMENT_VALUE_STAT_WEIGHT = Object.freeze({
  dmgPct:1.2, flatDmg:1.15, atkSpeed:1.12, castSpeed:1.08, critChance:1.12, critDmg:1.08,
  lifePct:1.08, reduce:1.12, cdr:1.08, skillsAll:1.25, skillTree0:1.15, skillTree1:1.15, skillTree2:1.15, skillTree3:1.15,
  xpPct:0.9, goldFind:0.9, magicFind:0.9,
});
const EQUIPMENT_VALUE_STAT_REFERENCE = Object.freeze({
  echoChance:20, splitChance:100, novaOnCast:25, extraProj:1, chainPlus:2, pierce:2, homing:1,
});

function equipmentValueStatReference(stat, item) {
  const def = AFFIX_BY_STAT[stat];
  if (def) return Math.max(1, Math.abs(affixValue({ ...def, perk:false }, item.ilvl, equipmentTierOf(item), 0.5)));
  if (String(stat).startsWith('skillDamage:')) return 25;
  if (String(stat).startsWith('skillCooldown:')) return 12;
  return EQUIPMENT_VALUE_STAT_REFERENCE[stat] || 25;
}

function equipmentStatValueScore(item) {
  const safe = {
    ...item,
    affixes:Array.isArray(item.affixes) ? item.affixes : [],
    enchant:Array.isArray(item.enchant) ? item.enchant : [],
    gems:(Array.isArray(item.gems) ? item.gems : []).filter((gem) => gem && GEMS[gem.gem]),
  };
  let stats;
  try { stats = itemStats(safe); } catch { return 0; }
  return stats.reduce((score, [stat, value]) => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return score;
    const normalized = clamp(amount / equipmentValueStatReference(stat, safe), 0, 2.25);
    const slotWeight = clamp(equipmentStatWeight(safe.slot, stat), 0.6, 1.5);
    return score + normalized * slotWeight * (EQUIPMENT_VALUE_STAT_WEIGHT[stat] || 1);
  }, 0);
}

function equipmentPrimaryRollFactor(item) {
  const tier = equipmentTierOf(item), level = Math.max(1, Number(item.ilvl) || 1), pl = powerLevel(level, tier);
  let ratio = 1;
  if (item.slot === 'weapon' && Array.isArray(item.dmg)) {
    const expected = (6 + pl * 1.8 + 0.022 * pl * pl) * (WEAPONS[item.base]?.dmg || 1);
    if (expected > 0) ratio = ((Number(item.dmg[0]) || 0) + (Number(item.dmg[1]) || 0)) / (2 * expected) * upgMult(item);
  } else if (Number(item.armor) > 0 && ['offhand', ...Object.keys(ARMORS)].includes(item.slot)) {
    const expected = baseArmorAt(level, tier, item.slot, 1, item.base);
    if (expected > 0) ratio = itemArmor(item) / expected;
  }
  return clamp(1 + (ratio - 1) * 0.25, 0.92, 1.08);
}

/** Base vendor value before merchant discounts/bonuses, including the item's actual rolled properties. */
export function itemValue(item) {
  if (item.type === 'sheet') return SHEET_PRICE;
  if (item.type === 'banner_kit') return BANNER_KIT_PRICE;
  if (item.type === 'gem') return GEMS[item.gem].sigil ? Math.round(goldPile(depthLevelOf(item.tier * 24 + 12)) * 8) : Math.round((GEMS[item.gem].special ? 400 : 60) * Math.pow(2.6, item.tier));
  if (item?.type !== 'gear') return Math.max(1, Math.round(12 * Math.pow(1.06, goldLvl(item?.ilvl || 1))));
  const tier = equipmentTierOf(item), level = Math.max(1, Number(item.ilvl) || 1);
  const base = 12 * Math.pow(1.06, goldLvl(level)) * EQUIPMENT_TIERS[tier].value;
  const statPremium = Math.min(0.6, equipmentStatValueScore(item) * 0.045);
  let capacity = 0;
  try { capacity = socketCapacityOf(item); } catch { capacity = Math.max(0, Number(item.maxSockets) || 0); }
  const sockets = clamp(Math.floor(Number(item.sockets) || 0), 0, capacity);
  const socketPremium = Math.min(0.22, sockets * 0.025 + capacity * 0.004);
  const augmentPower = (Array.isArray(item.aug) ? item.aug : []).reduce((sum, augment) =>
    sum + 0.035 * clamp(Number(augment?.pow) || 1, 0.5, 2), 0);
  let specialPremium = Math.min(0.15, augmentPower);
  if (item.legendary) specialPremium += 0.12;
  if (item.relic === 'cov') specialPremium += 0.1;
  if (RELIC_HOOK.glyph?.(item)) specialPremium += 0.15;
  return Math.round(base * equipmentPrimaryRollFactor(item) * (1 + statPremium + socketPremium + specialPremium) * Math.max(1, Number(item.vendorValueMult) || 1));
}

/** Vendor payout for selling one item (or one unit of a stack). */
export const itemSellValue = (item) => Math.max(1, Math.floor(itemValue(item) / 4));

/** Actual vendor sale quote; gear sales cannot exceed the current discounted purchase cost. */
export function itemVendorSellPrice(item, { sellBonusPct = 0, buyDiscountPct = 0, quantity = 1 } = {}) {
  const count = Math.max(1, Math.floor(Number(quantity) || 1));
  const raw = Math.max(1, Math.round(itemSellValue(item) * count * (1 + (Number(sellBonusPct) || 0) / 100)));
  if (item?.type !== 'gear') return raw;
  const discountedBuy = Math.max(1, Math.ceil(itemValue(item) * (1 - clamp(Number(buyDiscountPct) || 0, 0, 40) / 100)));
  let ceiling = Math.max(1, discountedBuy - 1);
  const buybackCost = Number(item._vendorBuybackCost);
  if (Number.isFinite(buybackCost) && buybackCost > 0) ceiling = Math.min(ceiling, Math.max(1, Math.floor(buybackCost) - 1));
  return Math.max(1, Math.min(raw, ceiling));
}

const EQUIPMENT_SLOT_ORDER = Object.freeze({ weapon: 0, offhand: 1, head: 2, body: 3, hands: 4, legs: 5, feet: 6, ring: 7 });
function equipmentTierRank(item) {
  const tier = equipmentTierOf(item);
  return EQUIPMENT_TIERS[tier] ? EQUIPMENT_TIERS[tier].id : -1;
}
function equipmentTypeCompare(a, b) {
  const aSlot = EQUIPMENT_SLOT_ORDER[a?.slot] ?? 99, bSlot = EQUIPMENT_SLOT_ORDER[b?.slot] ?? 99;
  if (aSlot !== bSlot) return aSlot - bSlot;
  // Weapon and off-hand bases (sword, bow, shield, focus, etc.) are distinct equipment types.
  const aBase = String(a?.base || a?.slot || ''), bBase = String(b?.base || b?.slot || '');
  return aBase.localeCompare(bBase);
}
function safeEquipmentSellValue(item) {
  try { return itemSellValue(item); } catch { return 0; }
}

/** Shared Backpack/Storage Chest gear ordering: equipment tier, type, item level, armor, then actual vendor payout. */
export function compareEquipmentForStorage(a, b) {
  return equipmentTierRank(b) - equipmentTierRank(a) ||
    equipmentTypeCompare(a, b) ||
    (Number(b?.ilvl) || 0) - (Number(a?.ilvl) || 0) ||
    itemArmor(b) - itemArmor(a) ||
    safeEquipmentSellValue(b) - safeEquipmentSellValue(a);
}

/** A gold pile at monster level `lvl`. Prices grow ~1.06x a level (items, upgrades, sockets, gambling), so past level ~85
 *  piles follow the same curve (1.5 x 1.06^level, a Normal item's price) instead of the old straight line, which left
 *  late-game heroes unable to afford anything. goldScale: how much richer than the line (every gold source uses it). */
export const goldPile = (lvl) => Math.max(3 + lvl * 2.2, 1.5 * Math.pow(1.06, goldLvl(lvl)));
/** The level gold and prices grow from (x1.06 a level): past 600 it slows to a log (level 3000 counts as ~764), or
 *  the deep Endless Torment paid 70-digit piles. Every gold source and price goes through it. */
export function goldLvl(lvl) { return lvl <= 600 ? lvl : 600 + 40 * Math.log(1 + (lvl - 600) / 40); }
export const goldScale = (lvl) => goldPile(lvl) / (3 + lvl * 2.2);

export function upgradeCost(item) { return Math.round(60 * Math.pow(1.06, goldLvl(item.ilvl)) * Math.pow(1.7, item.upg || 0) * (1 + equipmentTierOf(item) * 0.5)); }
export function socketCost(item) { return Math.round(150 * Math.pow(1.05, goldLvl(item.ilvl)) * Math.pow(2, item.sockets) * (1 + equipmentTierOf(item) * 0.3)); }
export function socketCapacityOf(item) { return item?.type === 'gear' ? equipmentProfile(item.slot, equipmentTierOf(item)).socketCapacity : 0; }
export function canAddEquipmentSocket(item) {
  const capacity = socketCapacityOf(item);
  return capacity > 0 && Math.max(0, Math.floor(Number(item.sockets) || 0)) < capacity;
}
export function enchantCost(item, add) { return Math.round((add ? 400 : 180) * Math.pow(1.055, goldLvl(item.ilvl)) * (1 + equipmentTierOf(item) * 0.6)); }
export function unsocketCost(item) { return Math.round(50 * Math.pow(1.04, goldLvl(item.ilvl))); }

export function rerollAffixes(item) {
  if (!Array.isArray(item.affixes)) item.affixes = [];
  const core = item.affixes.filter((a) => a && a.core);
  item.affixes = item.affixes.filter((a) => a && !a.core);
  rollAffixes(item, core.length);
}
/** Re-roll the single Enchanter line without changing the item's inherent core stats or jewelry affix. */
export function rerollEnchanterStat(item) {
  if (!item || item.type !== 'gear' || !ENCHANTER_ELIGIBLE_SLOTS.includes(item.slot) || !Array.isArray(item.enchant) || !item.enchant.length) return false;
  const temp = { ...item, affixes: [...(item.affixes || []), ...item.enchant.map((line) => ({ ...line }))] };
  const before = temp.affixes.length;
  rollAffixes(temp, 1, false, 'enchant');
  if (temp.affixes.length === before) return false;
  const added = temp.affixes[temp.affixes.length - 1];
  item.enchant = [{ s: added.s, v: added.v, enchanted: true }];
  return true;
}
export function addAffix(item) {
  if (!item || item.type !== 'gear' || !ENCHANTER_ELIGIBLE_SLOTS.includes(item.slot)) return false;
  if (!Array.isArray(item.enchant)) item.enchant = [];
  if (item.enchant.length >= 1) return false;
  const temp = { ...item, affixes: [...(item.affixes || [])] };
  const before = temp.affixes.length;
  rollAffixes(temp, 1, false, 'enchant');
  if (temp.affixes.length === before) return false;
  const added = temp.affixes[temp.affixes.length - 1];
  item.enchant.push({ s: added.s, v: added.v, enchanted: true });
  return true;
}

export function statLabel(s, v, classTrees) {
  const a = AFFIX_BY_STAT[s];
  const special = {
    extraProj: `+${v} Projectile${v > 1 ? 's' : ''}`, echoChance: `${v}% chance to Echo-cast skills`, splitChance: `${v}% chance for projectiles to split`,
    orbitOnCast: `${v}% chance on cast to spawn an orbiting orb`, novaOnCast: `${v}% chance on cast to release a nova`,
    chainPlus: `+${v} Chain / Bounce`, pierce: `+${v} Pierce`, homing: 'Projectiles seek enemies', lifePct: `${v > 0 ? '+' : ''}${v}% Maximum Life`,
    summonPct: `+${v}% Summon Damage & Life`,
  };
  if (special[s]) return special[s];
  if (!a) return `${s}: ${v}`;
  let t = a.t.replace('{v}', typeof v === 'number' && Math.abs(v) >= 1e9 ? fmtInt(v) : v); // deep flat affixes: 1.234T, not 13 digits
  if (classTrees) t = t.replace('{tree0}', classTrees[0]).replace('{tree1}', classTrees[1]).replace('{tree2}', classTrees[2]).replace('{tree3}', classTrees[3] || classTrees[0]);
  return t;
}

export function potionItem(kind, rank = 1) {
  const P = {
    hp: { color: 'red' }, mp: { color: 'blue' },
    rejuv: { color: 'purple' }, fury: { color: 'orange' },
  }[kind];
  const r = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || 1)));
  return { uid: newUid(), type: 'potion', kind, rank: r, name: potionName(kind, r), color: P.color };
}
/**
 * A blank Music Sheet (Fortunato sells them): write tablature on it, lock it, and a Bard plays it from his Tabs.
 * `inked` is the sheet's lock (its song is kept as it is); `locked` stays the general keep-it lock.
 */
export function sheetItem() { return { uid: newUid(), type: 'sheet', text: '', title: '', bpm: 0, inked: false }; }
export function sheetName(item) {
  if (item.inked) return `“${item.title || 'Untitled Song'}”`;
  return item.text.trim() ? `Music Sheet: ${item.title || 'Draft'}` : 'Blank Music Sheet';
}
export const POTION_PRICE = { hp: 25, mp: 25, rejuv: 120, fury: 200 };
export { potionName, potionDescription, potionEffects, potionRankAtDepth, potionRankForCharacter, potionRankForDrop, potionRankDropDistribution, potionRankPrice, POTION_RANK_MAX };

export const BANNER_KIT_PRICE = 75;
/**
 * A Lancer's Banner Kit (Fortunato sells them): allows a Lancer to customize their 3D war banner.
 */
export function bannerKitItem() {
  return {
    uid: newUid(),
    type: 'banner_kit',
    name: "Lancer's Banner Kit",
    rarity: 2,
  };
}
