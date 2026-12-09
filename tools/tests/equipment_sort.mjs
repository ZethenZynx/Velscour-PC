import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { compareEquipmentForStorage } from '../../src/data/items.js';
import { UI } from '../../src/ui/ui.js';
import { INVENTORY_SORT_MODES, nextInventorySortMode, normalizeInventorySortMode, sortBag, sortGemBag } from '../../src/ui/inventory.js';
import { sortStash } from '../../src/ui/stash.js';

const testStorage = new Map();
globalThis.localStorage = {
  getItem(key) { return testStorage.has(key) ? testStorage.get(key) : null; },
  setItem(key, value) { testStorage.set(key, String(value)); },
  removeItem(key) { testStorage.delete(key); },
};

function gear(id, values = {}) {
  return { uid: id, id, type: 'gear', slot: 'body', base: 'body', rarity: 0, equipmentTier: 0, tier: 0, ilvl: 1, affixes: [], gems: [], sockets: 0, upg: 0, ...values };
}

function placedBag(items, length = 60) {
  const bag = Array(length).fill(null);
  items.forEach(({ item, index }) => { bag[index] = item; });
  return bag;
}

const originalRefresh = UI.refresh;
UI.refresh = () => {};
try {
  const paladinMace = gear('paladin-mace', { slot: 'weapon', base: 'mace', equipmentTier: 2, ilvl: 45, dmg: [70, 90] });
  const paladinMaceLowerTier = gear('paladin-mace-low', { slot: 'weapon', base: 'mace', equipmentTier: 1, ilvl: 80, dmg: [100, 120] });
  const rangerBow = gear('ranger-bow', { slot: 'weapon', base: 'bow', equipmentTier: 5, ilvl: 100, dmg: [200, 240] });
  const headHigh = gear('head-high', { slot: 'head', base: 'helm', equipmentTier: 3, ilvl: 50, armor: 100 });
  const headLow = gear('head-low', { slot: 'head', base: 'helm', equipmentTier: 3, ilvl: 25, armor: 900 });
  const templarA = gear('templar-a', { slot: 'body', equipmentTier: 2, ilvl: 33, cset: 'templar', rid: 'templar_body' });
  const templarB = gear('templar-b', { slot: 'body', equipmentTier: 2, ilvl: 33, cset: 'templar', rid: 'templar_head' });
  const genericBody = gear('generic-body', { slot: 'body', equipmentTier: 2, ilvl: 33, armor: 50 });
  const locked = gear('locked-slot', { slot: 'belt', locked: true, equipmentTier: 0, ilvl: 1 });
  const sigilLow = { uid: 'sigil-low', type: 'gem', gem: 'sig', tier: 2, count: 1 };
  const sigilHigh = { uid: 'sigil-high', type: 'gem', gem: 'sig', tier: 7, count: 1 };
  const rubyLow = { uid: 'ruby-low', type: 'gem', gem: 'ruby', tier: 1, count: 2 };
  const rubyHigh = { uid: 'ruby-high', type: 'gem', gem: 'ruby', tier: 5, count: 1 };
  const amethyst = { uid: 'amethyst', type: 'gem', gem: 'amethyst', tier: 3, count: 1 };
  const hpLow = { uid: 'hp-low', type: 'potion', kind: 'hp', rank: 1, name: 'Healing Potion' };
  const hpHigh = { uid: 'hp-high', type: 'potion', kind: 'hp', rank: 2, name: 'Healing Potion' };
  const mana = { uid: 'mana', type: 'potion', kind: 'mp', rank: 1, name: 'Mana Potion' };
  const sheet = { uid: 'sheet', type: 'sheet', name: 'Blank Music Sheet' };
  const token = { uid: 'token', type: 'token', name: 'Depth Token' };
  const bagItems = [paladinMace, paladinMaceLowerTier, rangerBow, headHigh, headLow, templarA, templarB, genericBody,
    sigilLow, sigilHigh, rubyLow, rubyHigh, amethyst, hpLow, hpHigh, mana, sheet, token, locked];
  const snapshots = new Map(bagItems.map((item) => [item, JSON.stringify(item)]));
  G.char = { classId: 'paladin', equip: {}, bag: placedBag(bagItems.map((item, index) => ({ item, index: (index * 3 + 4) % 60 }))) };
  const lockedIndex = G.char.bag.indexOf(locked);
  sortBag('type');
  const sorted = G.char.bag.filter(Boolean);
  const sortedGear = sorted.filter((item) => item.type === 'gear' && !item.locked);
  assert.deepEqual(sortedGear.slice(0, 3), [paladinMace, paladinMaceLowerTier, rangerBow], 'within the weapon slot, class-compatible choices come first, then tiers descend');
  assert.deepEqual(sortedGear.slice(3, 5), [headHigh, headLow], 'equipment tier precedes item level, and item level precedes armor');
  assert.ok(sortedGear.indexOf(templarA) < sortedGear.indexOf(templarB), 'pieces from one set stay adjacent in otherwise equivalent sort groups');
  assert.deepEqual(sortedGear.slice(5, 8), [genericBody, templarA, templarB], 'slot grouping and deterministic set tie-breaks are consistent');
  assert.equal(G.char.bag[lockedIndex], locked, 'a locked item remains in its exact slot');
  assert.deepEqual(sorted.filter((item) => item.type === 'gem').map((item) => item.uid), ['sigil-high', 'sigil-low', 'amethyst', 'ruby-high', 'ruby-low'], 'gems group by type and descend by rank');
  assert.deepEqual(sorted.filter((item) => item.type === 'potion').map((item) => item.uid), ['hp-high', 'hp-low', 'mana'], 'potions group by potion type and descend by rank');
  assert.deepEqual(sorted.filter((item) => item.type === 'sheet' || item.type === 'token').map((item) => item.type), ['sheet', 'token'], 'consumable and miscellaneous categories have stable grouping');
  assert.equal(sorted.length, bagItems.length, 'sorting retains every item');
  assert.equal(new Set(sorted).size, bagItems.length, 'sorting does not duplicate object references');
  for (const item of bagItems) assert.equal(JSON.stringify(item), snapshots.get(item), `sorting preserves item data for ${item.uid}`);
  const firstSort = JSON.stringify(G.char.bag);
  sortBag('type');
  assert.equal(JSON.stringify(G.char.bag), firstSort, 'repeated sorting without content changes is deterministic');

  assert.deepEqual(INVENTORY_SORT_MODES.map(({ id }) => id), ['tier', 'type', 'itemLevel', 'class', 'set', 'value'], 'six documented sorting modes are available');
  assert.equal(normalizeInventorySortMode('unknown'), 'tier', 'invalid persisted modes recover to By Tier');
  let cycle = 'tier';
  const cycled = [];
  for (let i = 0; i < INVENTORY_SORT_MODES.length; i++) { cycle = nextInventorySortMode(cycle); cycled.push(cycle); }
  assert.deepEqual(cycled, ['type', 'itemLevel', 'class', 'set', 'value', 'tier'], 'mode cycling wraps from Value to Tier');

  const modeItems = [
    gear('tier-2', { slot: 'body', equipmentTier: 2, ilvl: 30, cset: 'zeta', armor: 30 }),
    gear('tier-5-low-level', { slot: 'head', equipmentTier: 5, ilvl: 10, cset: 'alpha', armor: 10 }),
    gear('tier-1-high-level', { slot: 'weapon', equipmentTier: 1, ilvl: 90, dmg: [30, 40], classId: 'paladin' }),
    gear('foreign-class', { slot: 'weapon', equipmentTier: 9, ilvl: 100, dmg: [999, 999], classId: 'ranger' }),
    { uid: 'cheap-gem', type: 'gem', gem: 'ruby', tier: 1, count: 1 },
  ];
  const sortMode = (mode, character = { classId: 'paladin', equip: {}, bag: [] }) => {
    G.char = { ...character, classId: 'paladin', equip: character.equip || {}, bag: placedBag(modeItems.map((item, index) => ({ item, index: index * 2 }))) };
    sortBag(mode);
    return G.char.bag.filter(Boolean).map((item) => item.uid);
  };
  assert.deepEqual(sortMode('tier').slice(0, 4), ['foreign-class', 'tier-5-low-level', 'tier-2', 'tier-1-high-level'], 'By Tier sorts eligible and ineligible equipment by descending tier');
  assert.deepEqual(sortMode('type').slice(0, 4), ['tier-1-high-level', 'foreign-class', 'tier-5-low-level', 'tier-2'], 'By Item Type groups gear by slot');
  assert.deepEqual(sortMode('itemLevel').slice(0, 4), ['foreign-class', 'tier-1-high-level', 'tier-2', 'tier-5-low-level'], 'By Item Level sorts descending within equipment');
  const relevanceOrder = sortMode('class');
  assert.ok(relevanceOrder.indexOf('foreign-class') > relevanceOrder.indexOf('tier-1-high-level') && relevanceOrder.indexOf('foreign-class') < relevanceOrder.indexOf('cheap-gem'), 'By Class Relevance puts class-ineligible gear behind eligible equipment');
  assert.deepEqual(relevanceOrder.slice(0, 3).sort(), ['tier-1-high-level', 'tier-2', 'tier-5-low-level'], 'By Class Relevance compares all eligible equipment');
  assert.deepEqual(sortMode('set').slice(0, 2), ['tier-5-low-level', 'tier-2'], 'By Set groups Covenant pieces by set before non-set equipment');
  const valueOrder = sortMode('value');
  assert.equal(valueOrder[0], 'foreign-class', 'By Value places the item with the highest merchant sell value first');
  const classEquip = { weapon: gear('equipped-paladin', { slot: 'weapon', equipmentTier: 1, ilvl: 40, classId: 'paladin', dmg: [10, 10] }) };
  const classRelevant = sortMode('class', { classId: 'paladin', equip: classEquip, skills: [], bar: [] });
  assert.ok(classRelevant.indexOf('foreign-class') > classRelevant.indexOf('tier-1-high-level'), 'By Class Relevance keeps class-ineligible gear behind the eligible weapon even with an equipped loadout');

  const gemA = { uid: 'stack-a', type: 'gem', gem: 'ruby', tier: 2, count: 3 };
  const gemB = { uid: 'stack-b', type: 'gem', gem: 'ruby', tier: 2, count: 4 };
  const lockedGem = { uid: 'stack-locked', type: 'gem', gem: 'ruby', tier: 2, count: 5, locked: true };
  const cappedA = { uid: 'material-a', type: 'material', id: 'ore', name: 'Iron Ore', maxStack: 10, count: 7 };
  const cappedB = { uid: 'material-b', type: 'material', id: 'ore', name: 'Iron Ore', maxStack: 10, count: 9 };
  G.char = { classId: 'paladin', equip: {}, bag: placedBag([gemA, gemB, lockedGem, cappedA, cappedB].map((item, index) => ({ item, index: index * 2 }))) };
  const protectedGemIndex = G.char.bag.indexOf(lockedGem);
  sortBag();
  const stackResult = G.char.bag.filter(Boolean);
  assert.equal(stackResult.find((item) => item.type === 'gem' && !item.locked).count, 7, 'compatible unlocked gems consolidate');
  assert.equal(G.char.bag[protectedGemIndex], lockedGem, 'locked stack is not consolidated or moved');
  const oreStacks = stackResult.filter((item) => item.type === 'material');
  assert.deepEqual(oreStacks.map((item) => item.count).sort((a, b) => a - b), [6, 10], 'compatible stacks split at their declared maximum');
  assert.ok(oreStacks.every((item) => item.count <= item.maxStack), 'no stack exceeds its maximum');
  assert.equal(oreStacks.reduce((sum, item) => sum + item.count, 0), 16, 'stack consolidation preserves total quantity');
  assert.equal(new Set(oreStacks.map((item) => item.uid)).size, oreStacks.length, 'split stacks receive distinct stable identities');

  const overflowA = { uid: 'overflow-a', type: 'material', stackKey: 'same-ore', stackable: true, maxStack: 10, count: 8 };
  const overflowB = { uid: 'overflow-b', type: 'material', stackKey: 'same-ore', stackable: true, maxStack: 10, count: 8 };
  G.char = { classId: 'paladin', equip: {}, bag: placedBag([{ item: overflowA, index: 5 }, { item: overflowB, index: 2 }]) };
  sortBag();
  const overflowStacks = G.char.bag.filter(Boolean);
  assert.deepEqual(overflowStacks.map((item) => item.count), [10, 6], 'overflow after filling a compatible stack remains as a second bounded stack');
  assert.equal(new Set(overflowStacks.map((item) => item.uid)).size, 2, 'overflow stack receives a fresh identity after partial merge');
  assert.equal(overflowStacks.reduce((sum, item) => sum + item.count, 0), 16, 'partial merge preserves total quantity');

  const capFive = { uid: 'cap-five', type: 'material', name: 'Bounded Dust', maxStack: 5, count: 4 };
  const capTen = { uid: 'cap-ten', type: 'material', name: 'Bounded Dust', maxStack: 10, count: 4 };
  G.char = { classId: 'paladin', equip: {}, bag: placedBag([{ item: capFive, index: 1 }, { item: capTen, index: 3 }]) };
  sortBag();
  assert.deepEqual(G.char.bag.filter(Boolean).map((item) => [item.maxStack, item.count]), [[5, 4], [10, 4]], 'stacks with different declared limits are not considered compatible');

  const fullInventory = Array.from({ length: 60 }, (_, index) => ({
    uid: `full-${index}`, type: 'token', name: `Token ${String(59 - index).padStart(2, '0')}`, ...(index % 13 === 0 ? { locked: true } : {}),
  }));
  const fullLocks = new Map(fullInventory.flatMap((item, index) => item.locked ? [[index, item]] : []));
  G.char = { classId: 'paladin', equip: {}, bag: fullInventory };
  sortBag();
  assert.equal(G.char.bag.length, 60, 'a full inventory retains its capacity');
  assert.equal(G.char.bag.filter(Boolean).length, 60, 'sorting a full inventory leaves no empty slots');
  assert.deepEqual(new Set(G.char.bag.map((item) => item.uid)), new Set(fullInventory.map((item) => item.uid)), 'a full inventory retains every unique item');
  for (const [index, item] of fullLocks) assert.equal(G.char.bag[index], item, 'locked items remain pinned in a full inventory');

  const rubyA = { uid: 'gem-bag-a', type: 'gem', gem: 'ruby', tier: 1, count: 4 };
  const rubyB = { uid: 'gem-bag-b', type: 'gem', gem: 'ruby', tier: 1, count: 6 };
  const sigil = { uid: 'gem-bag-sigil', type: 'gem', gem: 'sig', tier: 9, count: 1 };
  G.char = { classId: 'paladin', equip: {}, bag: Array(60).fill(null), gemBag: placedBag([rubyA, rubyB, sigil].map((item, index) => ({ item, index: index * 4 })), 30) };
  sortGemBag();
  assert.deepEqual(G.char.gemBag.filter(Boolean).map((item) => [item.gem, item.tier, item.count]), [['sig', 9, 1], ['ruby', 1, 10]], 'Gem Bag groups gem type, prioritizes higher rank, and consolidates stacks');
  const firstGemSort = JSON.stringify(G.char.gemBag);
  sortGemBag();
  assert.equal(JSON.stringify(G.char.gemBag), firstGemSort, 'Gem Bag sorting is repeatable');

  const stashCommon = gear('stash-common', { rarity: 0, slot: 'weapon', base: 'sword', ilvl: 50 });
  const stashRare = gear('stash-rare', { rarity: 4, slot: 'body', ilvl: 1, armor: 1 });
  const stashGear = [stashCommon, stashRare, ...sortedGear.slice(1, 4)];
  const stashGem = { id: 'stash-gem', type: 'gem', gem: 'ruby', tier: 1 };
  const stashToken = { id: 'stash-token', type: 'token', name: 'Depth Token' };
  const originalStashItems = [...stashGear, stashGem, stashToken];
  G.char.stash = Array(24).fill(null);
  for (const [index, item] of originalStashItems.entries()) G.char.stash[(index * 2) % G.char.stash.length] = item;
  sortStash(G.char, 'type');
  const stored = G.char.stash.filter(Boolean);
  const sortedStashGear = stored.filter((item) => item.type === 'gear');
  assert.deepEqual(sortedStashGear, [...stashGear].sort(compareEquipmentForStorage), 'Storage Chest sorting remains unchanged');
  assert.equal(stored.length, originalStashItems.length, 'Storage Chest retains every item');
} finally {
  UI.refresh = originalRefresh;
}

console.log('Inventory and Gem Bag sorting, deterministic grouping, stack limits, locks, data integrity, and unchanged Storage Chest ordering passed.');
