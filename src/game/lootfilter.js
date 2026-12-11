// Shared loot decisions keep label preferences separate from pickup eligibility.
import { G, saveSettings } from '../state.js';
import { equipmentTierOf } from '../data/items.js';
import { potionAvailabilityVersion, potionPickupCanCollect } from './potionpurchase.js';

export const FILTER_ROWS = [
  { k: 'weapon', name: 'Weapons', test: (it) => it.slot === 'weapon' },
  { k: 'offhand', name: 'Off-hands', test: (it) => it.slot === 'offhand' },
  { k: 'armor', name: 'Armor and clothing', test: (it) => ['head','shoulders','body','bracers','hands','belt','cloak','legs','feet'].includes(it.slot) },
  { k: 'ring', name: 'Jewelry (necklaces and rings)', test: (it) => it.slot === 'ring' || it.slot === 'necklace' },
  { k: 'trinket', name: 'Trinkets', test: (it) => it.slot === 'trinket' },
  { k: 'classRelic', name: 'Class Relics', test: (it) => it.slot === 'classRelic' },
];

export const FILTER_DEFAULT = Object.freeze({
  version: 2,
  weapon: 0, offhand: 0, armor: 0, ring: 0, trinket: 0, classRelic: 0, gems: 0,
  enabled: Object.freeze({ gold: true, gems: true, sigils: true, potions: true, orbs: true, keys: true, other: true }),
  automatic: Object.freeze({ equipment: false, gems: false, sigils: false, gold: true, potions: true, orbs: true, keys: true, other: true }),
});

const FILTER_KEYS = FILTER_ROWS.map((row) => row.k);
const OTHER_KEYS = ['gold', 'gems', 'sigils', 'potions', 'orbs', 'keys', 'other'];
const AUTOMATIC_KEYS = ['equipment', ...OTHER_KEYS];
const filterCache = new WeakMap();
let filterRevision = 0;

const blankFilter = (autoLoot = false) => ({
  version: 2,
  weapon: 0, offhand: 0, armor: 0, ring: 0, trinket: 0, classRelic: 0, gems: 0,
  enabled: Object.fromEntries(OTHER_KEYS.map((key) => [key, true])),
  automatic: Object.fromEntries(AUTOMATIC_KEYS.map((key) => [key, key === 'equipment' || ['gems', 'sigils', 'other'].includes(key) ? !!autoLoot : true])),
});

const boundedTier = (value, max = 20) => Math.max(-1, Math.min(max, Math.floor(Number(value) || 0)));
function normalizedUnifiedFilter(existing, autoLoot = false) {
  const f = existing && typeof existing === 'object' ? existing : blankFilter(autoLoot);
  f.version = 2;
  for (const key of FILTER_KEYS) f[key] = boundedTier(f[key]);
  f.gems = boundedTier(f.gems, 9);
  if (!f.enabled || typeof f.enabled !== 'object') f.enabled = {};
  if (!f.automatic || typeof f.automatic !== 'object') f.automatic = {};
  for (const key of OTHER_KEYS) f.enabled[key] = f.enabled[key] !== false;
  for (const key of AUTOMATIC_KEYS) {
    const fallback = key === 'equipment' || ['gems', 'sigils', 'other'].includes(key) ? (!!autoLoot || !!G.touch) : true;
    f.automatic[key] = f.automatic[key] === undefined ? fallback : f.automatic[key] === true;
  }
  return f;
}

function normalizedLegacyTier(value, maximum = 20) {
  if (value === false) return -1;
  if (value === true) return 0;
  return boundedTier(value, maximum);
}

function applyLegacyVisibility(unified, settings = G.settings) {
  // Old label suppression conflicts with the new one-policy rule, so preserve its
  // restrictive intent by disabling the matching shared eligibility.
  if (settings?.hideItemNames === true) {
    for (const key of [...FILTER_KEYS, 'gems']) unified[key] = -1;
    for (const key of OTHER_KEYS) unified.enabled[key] = false;
  }
  if (Object.hasOwn(settings || {}, 'showGoldLabels') && settings.showGoldLabels === false) unified.enabled.gold = false;
  return unified;
}

function mergeLegacyIntoUnified(unified, legacy) {
  if (!legacy || typeof legacy !== 'object') return unified;
  if (legacy.on === true) {
    for (const key of [...FILTER_KEYS, 'gems']) {
      const maximum = key === 'gems' ? 9 : 20;
      const old = normalizedLegacyTier(legacy[key], maximum);
      unified[key] = old < 0 ? -1 : unified[key] < 0 ? -1 : Math.max(unified[key], old);
    }
  }
  if (typeof legacy.orbs === 'boolean') unified.enabled.orbs = unified.enabled.orbs && legacy.orbs;
  return unified;
}

function migrateLegacyFilters(pickup, labels, autoLoot = false) {
  const unified = blankFilter(!!autoLoot || !!G.touch);
  const activeSources = [pickup, labels].filter((source) => source && typeof source === 'object' && source.on === true);
  for (const key of [...FILTER_KEYS, 'gems']) {
    if (!activeSources.length) continue;
    const maximum = key === 'gems' ? 9 : 20;
    const tiers = activeSources.map((source) => normalizedLegacyTier(source[key], maximum));
    // A legacy None value meant no drops of this category at all; it is stricter
    // than every numeric minimum and therefore wins a conflicting migration.
    unified[key] = tiers.some((tier) => tier < 0) ? -1 : Math.max(...tiers);
  }
  // An explicit old orb-label opt-out conflicts with old automatic pickup. The unified
  // category follows the safer, more restrictive preference during the one-time migration.
  if (labels && typeof labels.orbs === 'boolean') unified.enabled.orbs = labels.orbs;
  return applyLegacyVisibility(unified);
}

function migrateSharedSettings() {
  const settings = G.settings;
  const hasLegacyVisibility = Object.hasOwn(settings, 'hideItemNames') || Object.hasOwn(settings, 'showGoldLabels');
  if (settings.lootFilter?.version === 2 && !settings.lootLabelFilter && !hasLegacyVisibility) return settings.lootFilter = normalizedUnifiedFilter(settings.lootFilter, settings.autoLoot);
  let unified;
  if (settings.lootFilter?.version === 2) {
    unified = normalizedUnifiedFilter(settings.lootFilter, settings.autoLoot);
    mergeLegacyIntoUnified(unified, settings.lootLabelFilter);
    applyLegacyVisibility(unified, settings);
  } else unified = migrateLegacyFilters(settings.lootFilter, settings.lootLabelFilter, settings.autoLoot);
  settings.lootFilter = unified;
  delete settings.lootLabelFilter;
  delete settings.hideItemNames;
  delete settings.showGoldLabels;
  saveSettings();
  return unified;
}

function cloneFilter(filter) {
  return JSON.parse(JSON.stringify(filter));
}

/** Upgrade old shared and character-specific filters once; retain only the unified record. */
export function initializeCharacterLootFilters(char) {
  if (!char || typeof char !== 'object') return;
  const settings = G.settings || {};
  if (char.lootFilter?.version === 2) {
    char.lootFilter = normalizedUnifiedFilter(char.lootFilter, settings.autoLoot);
    mergeLegacyIntoUnified(char.lootFilter, char.lootLabelFilter);
    applyLegacyVisibility(char.lootFilter, settings);
  } else {
    const pickup = char.lootFilter || settings.lootFilter;
    const labels = char.lootLabelFilter || settings.lootLabelFilter;
    if (pickup?.version === 2) {
      char.lootFilter = normalizedUnifiedFilter(cloneFilter(pickup), settings.autoLoot);
      mergeLegacyIntoUnified(char.lootFilter, labels);
      applyLegacyVisibility(char.lootFilter, settings);
    } else char.lootFilter = migrateLegacyFilters(pickup, labels, settings.autoLoot);
  }
  delete char.lootLabelFilter;
  migrateSharedSettings();
  filterRevision++;
}

function activeFilter() {
  if (!G.settings || typeof G.settings !== 'object') G.settings = {};
  if (G.char) {
    if (!G.char.lootFilter || G.char.lootFilter.version !== 2 || G.char.lootLabelFilter) initializeCharacterLootFilters(G.char);
    else G.char.lootFilter = normalizedUnifiedFilter(G.char.lootFilter, G.settings.autoLoot);
    return G.char.lootFilter;
  }
  const priorVersion = G.settings.lootFilter?.version;
  const filter = migrateSharedSettings();
  if (priorVersion !== 2) filterRevision++;
  return filter;
}

/** Return the one current filter object (per-character after character selection). */
export function lootFilter() { return activeFilter(); }

/** Persist edits, invalidate item decisions, and immediately synchronize existing ground loot. */
export function saveLootFilterSettings() {
  const filter = activeFilter();
  filterRevision++;
  G.settings.autoLoot = filter.automatic.equipment;
  if (G.char) {
    // Automatic-pickup preferences remain shared defaults for newly created
    // heroes, while their category and tier filters stay character-specific.
    const template = G.settings.lootFilter?.version === 2 ? G.settings.lootFilter : blankFilter(G.settings.autoLoot);
    template.automatic = cloneFilter(filter.automatic);
    G.settings.lootFilter = template;
    saveSettings();
    if (typeof G.game?.autosave === 'function') G.game.autosave();
  } else {
    G.settings.lootFilter = cloneFilter(filter);
    saveSettings();
  }
  G.world?.refreshLootFilter?.();
}

export function lootFilterVersion() { return filterRevision; }

function itemFor(loot) {
  if (!loot || typeof loot !== 'object') return null;
  return loot.kind === 'item' || loot.kind === 'potion' ? loot.item : loot.item?.type ? loot.item : loot;
}

function classify(loot) {
  const item = itemFor(loot);
  if (loot?.kind === 'gold') return { category: 'gold', automatic: 'gold' };
  if (loot?.kind === 'potion' || item?.type === 'potion') return { category: 'potions', automatic: 'potions' };
  if (loot?.kind?.startsWith?.('orb_')) return { category: 'orbs', automatic: 'orbs' };
  if (loot?.kind === 'key') return { category: 'keys', automatic: 'keys' };
  if (item?.type === 'gear') return { category: 'equipment', automatic: 'equipment', row: FILTER_ROWS.find((row) => row.test(item)) };
  if (item?.type === 'sigil' || (item?.type === 'gem' && (item.gem === 'sig' || item.sigil))) return { category: 'sigils', automatic: 'sigils' };
  if (item?.type === 'gem') return { category: 'gems', automatic: 'gems' };
  return { category: 'other', automatic: 'other' };
}

function filterDecision(loot) {
  if (!loot || typeof loot !== 'object') return { allowed: true, labelVisible: true };
  const cached = filterCache.get(loot);
  if (cached?.revision === filterRevision && cached?.character === G.char) {
    if (cached.category !== 'potions' || cached.potionRevision === potionAvailabilityVersion()) return cached;
  }
  const found = classify(loot);
  const potionRevision = found.category === 'potions' ? potionAvailabilityVersion() : -1;
  const filter = activeFilter();
  let labelVisible = filter.enabled[found.category] !== false;
  if (labelVisible && found.category === 'equipment' && found.row) {
    labelVisible = filter[found.row.k] >= 0 && equipmentTierOf(itemFor(loot)) >= filter[found.row.k];
  } else if (labelVisible && found.category === 'gems') {
    labelVisible = filter.gems >= 0 && (Number(itemFor(loot).tier) || 0) >= filter.gems;
  }
  const potionEligible = found.category !== 'potions' || potionPickupCanCollect(G.char, itemFor(loot)?.kind, itemFor(loot)?.rank || 1);
  if (found.category === 'potions') labelVisible = labelVisible && potionEligible;
  const decision = {
    revision: filterRevision, character: G.char, category: found.category, potionRevision,
    // Potion label settings only hide names. Eligible potions remain manually
    // collectible, and the automatic preference independently gates auto-pickup.
    allowed: found.category === 'orbs' || (found.category === 'potions' ? potionEligible : labelVisible), labelVisible,
  };
  filterCache.set(loot, decision);
  return decision;
}

/** Pickup gate shared by manual collection, automatic collection, and recovery. Orbs are always eligible. */
export function lootFilterAllows(loot) { return filterDecision(loot).allowed; }

/** Ground-label preference only. Disabling orb labels never prevents their collection. */
export function lootLabelAllows(loot) { return filterDecision(loot).labelVisible; }

/** Automatic pickup remains independently controlled, after the pickup eligibility check. */
export function automaticPickupEnabled(loot) {
  const key = classify(loot).automatic;
  const filter = activeFilter();
  return lootFilterAllows(loot) && filter.automatic[key] === true;
}

// Legacy function names retained for callers/tests; they expose pickup eligibility.
export const filterPasses = lootFilterAllows;
export const filterKeeps = (loot) => lootFilterAllows(loot);
