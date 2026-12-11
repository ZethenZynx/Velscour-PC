// Potion category visibility stays independent from rank-aware belt pickup eligibility.
import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { automaticPickupEnabled, lootFilter, lootFilterAllows, lootLabelAllows, saveLootFilterSettings } from '../../src/game/lootfilter.js';
import { changePotionCount, collectPotion, invalidatePotionAvailability, potionCapacity, potionPickupCanCollect } from '../../src/game/potionpurchase.js';

const kinds = ['hp', 'mp', 'rejuv', 'fury'];
const character = { potions: {} };
G.settings = { lootFilter: { version: 2 } };
G.char = character;
G.touch = false;
for (const kind of kinds) character.potions[kind] = 0;
const policy = lootFilter();
assert.deepEqual(kinds.map((kind) => potionCapacity(character, kind)), [30, 30, 30, 30]);

const drop = (kind, rank) => ({ kind: 'potion', item: { type: 'potion', kind, rank } });
function setBelt(kind, ranks) {
  const stocks = Object.create(null);
  for (const rank of ranks) stocks[rank] = (stocks[rank] || 0) + 1;
  character.potions[kind] = ranks.length;
  character.potionStocks ||= Object.create(null);
  character.potionAcquisitionOrder ||= Object.create(null);
  character.potionStocks[kind] = stocks;
  character.potionAcquisitionOrder[kind] = [...ranks];
  invalidatePotionAvailability(character);
}

// Free capacity accepts every rank; strict upgrades only when full, for each belt.
for (const kind of kinds) {
  setBelt(kind, [...Array(20).fill(2), ...Array(9).fill(2)]);
  assert.equal(character.potions[kind], 29);
  for (let rank = 1; rank <= 20; rank++) {
    const item = drop(kind, rank);
    assert.equal(potionPickupCanCollect(character, kind, rank), true, `${kind} partial belt rank ${rank}`);
    assert.equal(lootFilterAllows(item), true);
    assert.equal(lootLabelAllows(item), true);
  }

  setBelt(kind, [...Array(20).fill(2), ...Array(10).fill(1)]);
  assert.equal(lootFilterAllows(drop(kind, 1)), false, `${kind} mixed belt rejects rank 1`);
  assert.equal(lootLabelAllows(drop(kind, 1)), false, `${kind} mixed belt hides rank 1`);
  for (let rank = 2; rank <= 20; rank++) {
    assert.equal(lootFilterAllows(drop(kind, rank)), true, `${kind} mixed belt accepts rank ${rank}`);
    assert.equal(lootLabelAllows(drop(kind, rank)), true);
  }
  const existingRankTwoDrop = drop(kind, 2);
  assert.equal(lootLabelAllows(existingRankTwoDrop), true);
  assert.equal(collectPotion(character, kind, 2, 10), true, `${kind} replacement removes the oldest low-rank stock`);
  assert.equal(lootLabelAllows(existingRankTwoDrop), false, `${kind} existing rank-2 label updates after replacement fills the belt with rank 2`);

  setBelt(kind, Array(30).fill(2));
  for (let rank = 1; rank <= 2; rank++) {
    assert.equal(lootFilterAllows(drop(kind, rank)), false, `${kind} uniform belt rejects rank ${rank}`);
    assert.equal(lootLabelAllows(drop(kind, rank)), false, `${kind} uniform belt hides rank ${rank}`);
  }
  for (let rank = 3; rank <= 20; rank++) {
    assert.equal(lootFilterAllows(drop(kind, rank)), true);
    assert.equal(lootLabelAllows(drop(kind, rank)), true);
  }

  setBelt(kind, Array(30).fill(20));
  for (let rank = 1; rank <= 20; rank++) {
    assert.equal(lootFilterAllows(drop(kind, rank)), false, `${kind} rank-20 belt rejects rank ${rank}`);
    assert.equal(lootLabelAllows(drop(kind, rank)), false, `${kind} rank-20 belt hides rank ${rank}`);
  }
  const existingRankOneDrop = drop(kind, 1);
  assert.equal(changePotionCount(character, kind, -1, 20), true, `${kind} consumption frees capacity`);
  assert.equal(lootLabelAllows(existingRankOneDrop), true, `${kind} existing low-rank label refreshes immediately after consumption`);
}

// A visual-only potion label preference does not block manual or automatic collection.
setBelt('hp', Array(29).fill(20));
policy.enabled.potions = false;
policy.automatic.potions = false;
saveLootFilterSettings();
const eligibleHidden = drop('hp', 20);
assert.equal(lootLabelAllows(eligibleHidden), false);
assert.equal(lootFilterAllows(eligibleHidden), true);
assert.equal(automaticPickupEnabled(eligibleHidden), false);
policy.automatic.potions = true;
saveLootFilterSettings();
assert.equal(automaticPickupEnabled(eligibleHidden), true);

G.char = null; G.world = null;
console.log('Potion label visibility and manual/automatic eligibility match strict belt capacity rules across all ranks and categories.');
