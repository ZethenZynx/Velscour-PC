// Authoritative property budgets for ordinary equipment. Tier ids are zero-based
// in saves; the table is presented as human tiers 1-20.
export const EQUIPMENT_PROGRESSION_VERSION = 1;
export const EQUIPMENT_PROGRESSION = Object.freeze([
  { standardCore:1, standardSockets:1, cloakCore:1, jewelryCore:1, jewelryAffixes:0, jewelrySockets:0, trinket:0 },
  { standardCore:2, standardSockets:2, cloakCore:2, jewelryCore:1, jewelryAffixes:0, jewelrySockets:0, trinket:0 },
  { standardCore:2, standardSockets:3, cloakCore:2, jewelryCore:1, jewelryAffixes:0, jewelrySockets:1, trinket:0 },
  { standardCore:2, standardSockets:3, cloakCore:2, jewelryCore:1, jewelryAffixes:0, jewelrySockets:1, trinket:0 },
  { standardCore:2, standardSockets:4, cloakCore:2, jewelryCore:1, jewelryAffixes:1, jewelrySockets:2, trinket:1 },
  { standardCore:2, standardSockets:4, cloakCore:2, jewelryCore:1, jewelryAffixes:1, jewelrySockets:2, trinket:1 },
  { standardCore:3, standardSockets:5, cloakCore:3, jewelryCore:2, jewelryAffixes:1, jewelrySockets:3, trinket:1 },
  { standardCore:3, standardSockets:5, cloakCore:3, jewelryCore:2, jewelryAffixes:1, jewelrySockets:3, trinket:1 },
  { standardCore:3, standardSockets:6, cloakCore:3, jewelryCore:2, jewelryAffixes:1, jewelrySockets:3, trinket:1 },
  { standardCore:3, standardSockets:6, cloakCore:3, jewelryCore:2, jewelryAffixes:1, jewelrySockets:4, trinket:1 },
  { standardCore:3, standardSockets:7, cloakCore:3, jewelryCore:2, jewelryAffixes:1, jewelrySockets:4, trinket:1 },
  { standardCore:3, standardSockets:8, cloakCore:3, jewelryCore:2, jewelryAffixes:1, jewelrySockets:4, trinket:1 },
  { standardCore:4, standardSockets:9, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:5, trinket:1 },
  { standardCore:4, standardSockets:10, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:5, trinket:1 },
  { standardCore:4, standardSockets:11, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:5, trinket:1 },
  { standardCore:4, standardSockets:12, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:6, trinket:1 },
  { standardCore:4, standardSockets:13, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:6, trinket:1 },
  { standardCore:4, standardSockets:14, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:7, trinket:1 },
  { standardCore:4, standardSockets:15, cloakCore:4, jewelryCore:2, jewelryAffixes:1, jewelrySockets:7, trinket:1 },
  { standardCore:5, standardSockets:16, cloakCore:5, jewelryCore:3, jewelryAffixes:1, jewelrySockets:8, trinket:1 },
].map(Object.freeze));

export const EQUIPMENT_PROFILES = Object.freeze({
  standard: Object.freeze(['weapon','offhand','head','shoulders','body','bracers','hands','belt','legs','feet']),
  cloak: Object.freeze(['cloak']),
  jewelry: Object.freeze(['necklace','ring']),
  trinket: Object.freeze(['trinket']),
});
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
export const equipmentProfile = (slot, tierId) => {
  const row = EQUIPMENT_PROGRESSION[Math.max(0, Math.min(19, Math.floor(Number(tierId) || 0)))];
  if (EQUIPMENT_PROFILES.trinket.includes(slot)) return { coreStats:0, regularAffixes:0, legendaryPowers:row.trinket, skillAugments:0, socketCapacity:0, profile:'trinket' };
  if (EQUIPMENT_PROFILES.jewelry.includes(slot)) return { coreStats:row.jewelryCore, regularAffixes:row.jewelryAffixes, legendaryPowers:0, skillAugments:1, socketCapacity:row.jewelrySockets, profile:'jewelry' };
  if (EQUIPMENT_PROFILES.cloak.includes(slot)) return { coreStats:row.cloakCore, regularAffixes:0, legendaryPowers:0, skillAugments:0, socketCapacity:0, profile:'cloak' };
  return { coreStats:row.standardCore, regularAffixes:0, legendaryPowers:0, skillAugments:0, socketCapacity:row.standardSockets, profile:'standard' };
};
export const equipmentStatWeight = (slot, stat) => EQUIPMENT_SLOT_WEIGHTS[slot]?.[stat] || 1;
