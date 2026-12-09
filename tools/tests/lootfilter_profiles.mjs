// Unified filter migration, per-character persistence, and restrictive-conflict handling.
import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { initializeCharacterLootFilters, lootFilter, saveLootFilterSettings } from '../../src/game/lootfilter.js';
import { listSaves, writeSave } from '../../src/game/save.js';

const local = new Map();
globalThis.localStorage = {
  getItem: (key) => local.get(key) ?? null,
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
};

G.settings = {
  autoLoot: true,
  lootFilter: { on: true, weapon: 3, offhand: 1, armor: 2, ring: 4, gems: 4 },
  lootLabelFilter: { on: true, weapon: 2, offhand: 1, armor: -1, ring: 1, gems: 2, orbs: false },
  showGoldLabels: false,
};
G.touch = false;
G.char = null;

const first = { id: 'hero-one', classId: 'paladin' };
initializeCharacterLootFilters(first);
assert.equal(first.lootFilter.version, 2);
assert.equal(first.lootFilter.weapon, 3, 'the stricter old equipment threshold wins');
assert.equal(first.lootFilter.armor, -1, 'legacy None wins over conflicting thresholds');
assert.equal(first.lootFilter.gems, 4, 'the stricter old gem rank wins');
assert.equal(first.lootFilter.enabled.gold, false, 'a saved gold-label opt-out migrates to the restrictive shared filter');
assert.equal(first.lootFilter.enabled.orbs, false, 'an explicit old orb-label opt-out migrates to the shared filter');
assert.equal(Object.hasOwn(first, 'lootLabelFilter'), false, 'the redundant per-character filter is removed');
assert.equal(first.lootFilter.automatic.equipment, true, 'legacy auto pickup is retained');
const migrated = JSON.stringify(first.lootFilter);
initializeCharacterLootFilters(first);
assert.equal(JSON.stringify(first.lootFilter), migrated, 'migration is idempotent');

let refreshes = 0, saves = 0;
G.char = first;
G.world = { refreshLootFilter() { refreshes++; } };
G.game = { autosave() { saves++; } };
const f = lootFilter();
f.enabled.gold = false;
f.automatic.equipment = false;
saveLootFilterSettings();
assert.equal(refreshes, 1, 'changes refresh labels and pickup eligibility for existing drops');
assert.equal(saves, 1, 'character settings are persisted');

const second = { id: 'hero-two', classId: 'wizard' };
initializeCharacterLootFilters(second);
assert.equal(second.lootFilter.version, 2);
assert.equal(second.lootFilter.weapon, 3, 'new characters inherit the shared legacy policy');
assert.equal(Object.hasOwn(second, 'lootLabelFilter'), false);
writeSave(first); writeSave(second);
const savedFirst = listSaves().find((hero) => hero.id === first.id);
const savedSecond = listSaves().find((hero) => hero.id === second.id);
assert.equal(savedFirst.lootFilter.enabled.gold, false);
assert.equal(savedFirst.lootFilter.automatic.equipment, false);
assert.equal(savedSecond.lootFilter.automatic.equipment, false, 'the legacy automatic-pickup preference remains shared');

G.char = JSON.parse(JSON.stringify(savedFirst));
assert.equal(lootFilter().enabled.gold, false, 'the unified configuration survives save/load');
assert.equal(lootFilter().automatic.equipment, false);
assert.equal(Object.hasOwn(G.char, 'lootLabelFilter'), false);
G.char = null; G.game = null; G.world = null;
G.settings = { lootFilter: { on: false }, hideItemNames: true, showGoldLabels: true };
const hiddenLabelsHero = { id: 'hero-hidden-labels' };
initializeCharacterLootFilters(hiddenLabelsHero);
assert.ok(['weapon', 'offhand', 'armor', 'ring', 'trinket', 'classRelic', 'gems'].every((key) => hiddenLabelsHero.lootFilter[key] === -1));
assert.ok(Object.values(hiddenLabelsHero.lootFilter.enabled).every((enabled) => enabled === false), 'legacy hidden labels migrate to non-collectible categories');
assert.equal(Object.hasOwn(G.settings, 'hideItemNames'), false, 'the retired hide-names setting is removed after migration');
console.log('OK: unified filter migration, restrictive conflicts, idempotence, character persistence, and immediate refresh');
