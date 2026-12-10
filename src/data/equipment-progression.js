// Authoritative ordinary equipment progression. Tiers are zero-based in saves;
// all progression budgets and socket limits live here so every subsystem agrees.
export const EQUIPMENT_PROGRESSION_VERSION = 4;
export const EQUIPMENT_STAT_NORMALIZATION_VERSION = 1;

// Version 3's effective item-level bonuses are used only to preserve existing
// roll quality when saves are migrated to the continuous tier curve below.
export const EQUIPMENT_PROGRESSION_V3_POWER_BONUS = Object.freeze([
  0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
]);

export const EQUIPMENT_PROGRESSION = Object.freeze([
  { majorPerks:0, standardPerks:0, minorPerks:0, jewelryPerks:0, powerBonus:0 },
  { majorPerks:0, standardPerks:0, minorPerks:0, jewelryPerks:0, powerBonus:1 },
  { majorPerks:0, standardPerks:0, minorPerks:0, jewelryPerks:0, powerBonus:2 },
  { majorPerks:0, standardPerks:0, minorPerks:0, jewelryPerks:0, powerBonus:3 },
  { majorPerks:0, standardPerks:0, minorPerks:0, jewelryPerks:0, powerBonus:4 },
  { majorPerks:0, standardPerks:0, minorPerks:0, jewelryPerks:0, powerBonus:5 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:6 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:7 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:8 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:9 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:10 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:11 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:12 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:13 },
  { majorPerks:1, standardPerks:1, minorPerks:0, jewelryPerks:1, powerBonus:14 },
  { majorPerks:2, standardPerks:2, minorPerks:1, jewelryPerks:2, powerBonus:15 },
  { majorPerks:2, standardPerks:2, minorPerks:1, jewelryPerks:2, powerBonus:16 },
  { majorPerks:2, standardPerks:2, minorPerks:1, jewelryPerks:2, powerBonus:17 },
  { majorPerks:3, standardPerks:2, minorPerks:2, jewelryPerks:2, powerBonus:18 },
  { majorPerks:3, standardPerks:2, minorPerks:2, jewelryPerks:2, powerBonus:19 },
].map(Object.freeze));

// Maximum unlocked socket capacity by the item's equipment slot and tier.
// Tier values are stored zero-based; each row below is written Tier 1 to Tier 20.
export const EQUIPMENT_SOCKET_CAPACITY = Object.freeze(Object.fromEntries(Object.entries({
  weapon:    [1,2,3,3,4,4,5,5,5,6,6,6,6,7,7,7,7,8,8,8],
  head:      [1,2,3,3,4,4,5,5,5,5,5,6,6,6,6,6,7,7,7,7],
  shoulders: [1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
  body:      [1,2,3,3,4,4,5,5,5,6,6,6,6,7,7,7,7,8,8,8],
  offhand:   [1,2,3,3,4,4,5,5,5,5,5,6,6,6,6,6,7,7,7,7],
  bracers:   [1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
  hands:     [1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
  belt:      [1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
  cloak:     Array(20).fill(0),
  legs:      [1,2,3,3,4,4,5,5,5,5,5,6,6,6,6,6,7,7,7,7],
  feet:      [1,2,3,3,4,4,5,5,5,5,5,5,5,5,6,6,6,6,6,6],
  necklace:  [1,1,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,5,5,5],
  ring:      [0,0,1,1,2,2,3,3,3,3,3,3,3,3,3,4,4,4,4,4],
  trinket:   Array(20).fill(0),
  classRelic:Array(20).fill(0),
}).map(([slot, capacities]) => [slot, Object.freeze(capacities)])));

export function equipmentSocketCapacity(slot, tierId) {
  const tier = Math.max(0, Math.min(19, Math.floor(Number(tierId) || 0)));
  return EQUIPMENT_SOCKET_CAPACITY[slot]?.[tier] ?? 0;
}

// The immediately previous configuration used these tier power additions.
// They are retained only to preserve existing roll quality during migration.
export const PREVIOUS_POWER_BONUS = Object.freeze([
  0, 2, 4, 6, 9, 12, 12.286, 12.571, 12.857, 13.143,
  13.429, 13.714, 14, 14.286, 14.571, 14.857, 15.143, 15.429, 15.714, 16,
]);

export const EQUIPMENT_PROFILES = Object.freeze({
  major: Object.freeze(['weapon','body']),
  standard: Object.freeze(['offhand','head','legs']),
  minor: Object.freeze(['shoulders','bracers','hands','belt','feet']),
  cloak: Object.freeze(['cloak']),
  jewelry: Object.freeze(['necklace','ring']),
  trinket: Object.freeze(['trinket','classRelic']),
});

export const EQUIPMENT_CORE_STATS = Object.freeze({
  weapon:2, offhand:2, head:2, shoulders:2, body:3, bracers:2, hands:2,
  belt:2, cloak:1, legs:2, feet:2, necklace:2, ring:1, trinket:0, classRelic:0,
});
// Preserve the former total core-stat budget per equipment piece while dividing
// it across more lines. Slot counts add choice, not free statistical power.
export const EQUIPMENT_CORE_STAT_BUDGET = Object.freeze({
  weapon:2, offhand:2, head:2, shoulders:1, body:2, bracers:1, hands:1,
  belt:1, cloak:1, legs:2, feet:1, necklace:2, ring:1, trinket:0, classRelic:0,
});
export const ENCHANTER_ELIGIBLE_SLOTS = Object.freeze([
  'weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','necklace','ring',
]);
// At one line per eligible equipment piece, keep the sum at the former 11-line
// loadout budget (16 eligible pieces after opening the five missing armor slots).
export const ENCHANTER_STAT_VALUE_MULTIPLIER = 11 / 16;
export const EQUIPMENT_SLOT_WEIGHTS = Object.freeze({
  weapon: { dmgPct:1.5, flatDmg:1.4, atkSpeed:1.35, castSpeed:1.25, critChance:1.35, critDmg:1.3, physPct:1.2 },
  offhand: { life:1.3, lifePct:1.25, armor:1.4, armorPct:1.3, reduce:1.35, resAll:1.35, mana:1.15, block:1.3 },
  head: { mana:1.25, manaRegen:1.2, cdr:1.25, castSpeed:1.15, life:1.1 },
  shoulders: { armor:1.35, armorPct:1.25, life:1.25, lifePct:1.2, reduce:1.15, resAll:1.15 },
  body: { armor:1.45, armorPct:1.4, life:1.4, lifePct:1.35, reduce:1.3, resAll:1.2 },
  bracers: { atkSpeed:1.25, castSpeed:1.25, critChance:1.25, critDmg:1.2, dmgPct:1.15 },
  hands: { atkSpeed:1.35, castSpeed:1.25, critChance:1.35, critDmg:1.3, projSpeed:1.15 },
  belt: { life:1.3, lifePct:1.25, mana:1.25, manaRegen:1.25, armor:1.15, resAll:1.1 },
  legs: { armor:1.3, armorPct:1.25, life:1.35, lifePct:1.3, reduce:1.15, resAll:1.1 },
  feet: { moveSpeed:1.45, life:1.1, armor:1.1, resAll:1.1 },
  cloak: { moveSpeed:1.25, resAll:1.25, resFire:1.15, resCold:1.15, resLight:1.15, resPoison:1.15, life:1.1 },
  necklace: { allAttr:1.3, skillsAll:1.2, cdr:1.15, resAll:1.1 },
  ring: { dmgPct:1.2, critChance:1.15, critDmg:1.15, life:1.1, mana:1.1, allAttr:1.1 },
});

export function equipmentProfile(slot, tierId) {
  const tier = Math.max(0, Math.min(19, Math.floor(Number(tierId) || 0)));
  const row = EQUIPMENT_PROGRESSION[tier];
  let profile = 'minor';
  let regularAffixes = row.minorPerks;
  const socketCapacity = equipmentSocketCapacity(slot, tier);
  if (EQUIPMENT_PROFILES.major.includes(slot)) { profile = 'major'; regularAffixes = row.majorPerks; }
  else if (EQUIPMENT_PROFILES.standard.includes(slot)) { profile = 'standard'; regularAffixes = row.standardPerks; }
  else if (EQUIPMENT_PROFILES.cloak.includes(slot)) { profile = 'cloak'; regularAffixes = row.minorPerks; }
  else if (EQUIPMENT_PROFILES.jewelry.includes(slot)) { profile = 'jewelry'; regularAffixes = row.jewelryPerks; }
  else if (EQUIPMENT_PROFILES.trinket.includes(slot)) {
    return { coreStats:0, coreStatBudget:0, coreStatMultiplier:0, regularAffixes:0, legendaryPowers:tier >= 4 ? 1 : 0, skillAugments:0, enchanterStats:0, enchanterStatMultiplier:0, socketCapacity:0, powerBonus:0, profile:'trinket' };
  }
  const coreStats = EQUIPMENT_CORE_STATS[slot] ?? 0;
  return {
    coreStats,
    coreStatBudget:EQUIPMENT_CORE_STAT_BUDGET[slot] ?? 0,
    coreStatMultiplier:coreStats ? (EQUIPMENT_CORE_STAT_BUDGET[slot] ?? 0) / coreStats : 0,
    regularAffixes,
    legendaryPowers:0,
    skillAugments:profile === 'jewelry' ? 1 : 0,
    enchanterStats:ENCHANTER_ELIGIBLE_SLOTS.includes(slot) ? 1 : 0,
    enchanterStatMultiplier:ENCHANTER_ELIGIBLE_SLOTS.includes(slot) ? ENCHANTER_STAT_VALUE_MULTIPLIER : 0,
    socketCapacity,
    powerBonus:row.powerBonus,
    profile,
  };
}

export const equipmentStatWeight = (slot, stat) => EQUIPMENT_SLOT_WEIGHTS[slot]?.[stat] || 1;
