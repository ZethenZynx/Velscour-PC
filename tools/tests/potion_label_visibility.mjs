// Potion category visibility stays independent from rank-aware belt pickup eligibility.
import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { automaticPickupEnabled, lootFilter, lootFilterAllows, lootLabelAllows, saveLootFilterSettings } from '../../src/game/lootfilter.js';
import { changePotionCount, potionCapacity, potionLabelCanCollect, setPotionCounts } from '../../src/game/potionpurchase.js';

const kinds = ['hp', 'mp', 'rejuv', 'fury'];
const character = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
G.settings = { lootFilter: { version: 2 } };
G.char = character;
G.touch = false;
assert.equal(potionCapacity(character, 'hp'), 30);
assert.deepEqual(kinds.map((kind) => potionLabelCanCollect(character, kind)), [true, true, true, true]);
const f = lootFilter();
const drops = kinds.map((kind, index) => ({ kind: 'potion', item: { type: 'potion', kind, rank: index + 1 } }));
for (const drop of drops) {
  assert.equal(lootFilterAllows(drop), true, 'eligible potion ranks use the shared enabled category');
  f.automatic.potions = false;
  saveLootFilterSettings();
  assert.equal(lootFilterAllows(drop), true, 'manual collection stays available with automatic pickup off');
  assert.equal(automaticPickupEnabled(drop), false);
  f.enabled.potions = false;
  saveLootFilterSettings();
  assert.equal(lootFilterAllows(drop), false, 'disabled potions are hidden and cannot be manually collected');
  assert.equal(automaticPickupEnabled(drop), false);
  f.enabled.potions = true;
}
f.automatic.potions = true;
saveLootFilterSettings();
setPotionCounts(character, { hp: 30 });
assert.equal(potionLabelCanCollect(character, 'hp', 1), false, 'a full rank-1 belt rejects an equal-rank drop');
assert.equal(potionLabelCanCollect(character, 'hp', 2), true, 'a full belt accepts a strictly higher rank');
const rankOne = { kind: 'potion', item: { type: 'potion', kind: 'hp', rank: 1 } };
const rankTwo = { kind: 'potion', item: { type: 'potion', kind: 'hp', rank: 2 } };
assert.equal(lootFilterAllows(rankOne), false, 'a full belt rejects equal-rank pickup');
assert.equal(lootFilterAllows(rankTwo), true, 'strict rank upgrades remain pickup eligible');
assert.equal(lootLabelAllows(rankOne), true, 'rank rejection does not hide an enabled loot label');
assert.equal(automaticPickupEnabled(rankOne), false, 'auto pickup cannot collect a rejected rank');
assert.equal(automaticPickupEnabled(rankTwo), true, 'auto pickup can collect a qualifying rank');
changePotionCount(character, 'hp', -1);
assert.equal(potionLabelCanCollect(character, 'hp', 1), true, 'any rank can fill newly freed capacity');
assert.equal(lootFilterAllows(rankOne), true, 'stock changes invalidate the cached ground eligibility');
G.char = null; G.world = null;
console.log('Potion ranks and categories follow unified visibility/manual/automatic rules independently of belt capacity.');
