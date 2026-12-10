import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { potionDescription, potionEffects, potionName, potionRankAtDepth, potionRankForCharacter, potionRankForDrop, potionRankDropDistribution, potionRankPrice, POTION_RANK_MAX } from '../../src/data/potions.mjs';
import { changePotionCount, collectPotion, consumePotion, ensurePotionStocks, highestAvailablePotionRank, highestDiscoveredPotionRank, highestPotionRank, latestPotionRank, potionLabelCanCollect, potionPickupCanCollect, potionRankCount, potionStockSummary, setPotionCounts, potionPurchaseQuote, purchasePotions } from '../../src/game/potionpurchase.js';
import { LEGACY_ACHIEVEMENTS } from '../../src/data/legacy-achievements.mjs';
import { potionItem } from '../../src/data/items.js';

test('potion rank unlock follows every 25-depth tier boundary through rank 20', () => {
  assert.equal(potionRankAtDepth(0), 1);
  for (let rank = 1; rank <= POTION_RANK_MAX; rank++) {
    const first = 1 + (rank - 1) * 25;
    assert.equal(potionRankAtDepth(first), rank);
    assert.equal(potionRankAtDepth(first + 24), rank);
  }
  assert.equal(potionRankAtDepth(476), 20);
  assert.equal(potionRankAtDepth(900), 20);
});

test('availability uses character progression and independent endgame/exploration unlocks', () => {
  assert.equal(potionRankForCharacter({ depth: 25, deepest: 24 }), 1);
  assert.equal(potionRankForCharacter({ depth: 26, deepest: 25 }), 2);
  assert.equal(potionRankForCharacter({ depth: 1, deepest: 0, endgameHighestUnlockedDepth: 476 }), 20);
  assert.equal(potionRankForCharacter({ depth: 1, deepest: 0, unboundExploration: { depth: 76, deepest: 75 } }), 4);
});

test('event and hunt potion drops resolve rank from effective reward depth', () => {
  const root = resolve(import.meta.dirname, '../..');
  for (const path of ['src/game/happenings.js', 'src/game/hunt.js']) {
    const source = readFileSync(resolve(root, path), 'utf8');
    assert.match(source, /potionRankForDrop\(groundRewardDepth\(/, `${path} uses the active reward depth`);
    assert.doesNotMatch(source, /potionRankForDrop\(\w+\.depth\)/, `${path} does not use a dungeon floor directly`);
  }
});

test('weighted potion drops favor the highest eligible rank and never exceed its depth bracket', () => {
  for (let depth = 1; depth <= 500; depth++) {
    const max = potionRankAtDepth(depth), distribution = potionRankDropDistribution(depth);
    assert.equal(distribution.length, max);
    assert.equal(distribution.at(-1).rank, max);
    assert.ok(distribution.every((entry, index) => entry.probability > 0 && (!index || entry.probability > distribution[index - 1].probability)));
    assert.ok(Math.abs(distribution.reduce((sum, entry) => sum + entry.probability, 0) - 1) < 1e-12);
    assert.ok(potionRankForDrop(depth, () => 0.999999) <= max);
  }
  assert.equal(potionRankForDrop(1, () => 0.5), 1);
  assert.equal(potionRankForDrop(25, () => 0.999999), 1);
  assert.equal(potionRankForDrop(26, () => 0.999999), 2, 'depths in the Rank II bracket can generate Rank II drops');
  assert.ok(potionRankDropDistribution(26).at(-1).probability > 0.5, 'Rank II drops are more likely than Rank I in the Rank II bracket');
  assert.equal(potionRankForDrop(476, () => 0.999999), 20);
  assert.ok(potionRankDropDistribution(476).at(-1).probability > potionRankDropDistribution(476)[0].probability);
});

test('legacy numeric potion saves migrate once to Rank I with totals preserved', () => {
  const character = { potions: { hp: 6, mp: 4, rejuv: 1, fury: 1 } };
  ensurePotionStocks(character);
  assert.deepEqual(character.potionStocks.hp, { 1: 6 });
  assert.deepEqual(character.potionStocks.mp, { 1: 4 });
  assert.deepEqual(character.potions, { hp: 6, mp: 4, rejuv: 1, fury: 1 });
  assert.deepEqual(character.potionAcquisitionOrder.hp, [1, 1, 1, 1, 1, 1]);
  ensurePotionStocks(character);
  assert.equal(potionRankCount(character, 'hp', 1), 6);
});

test('new potion items are always created from the ranked definition, including Rank I', () => {
  for (const kind of ['hp', 'mp', 'rejuv', 'fury']) {
    const rankOne = potionItem(kind);
    assert.equal(rankOne.type, 'potion');
    assert.equal(rankOne.kind, kind);
    assert.equal(rankOne.rank, 1);
    assert.equal(potionItem(kind, 20).rank, 20);
  }
  assert.doesNotMatch(readFileSync(resolve(import.meta.dirname, '../../src/data/items.js'), 'utf8'), /POTION_INFO/,
    'the retired unranked static description table is not kept alongside the 20-rank source');
});

test('ranked stock consumes highest rank first and newest copy first among ties', () => {
  const character = { depth: 101, deepest: 100, potions: { hp: 2, mp: 0, rejuv: 0, fury: 0 } };
  ensurePotionStocks(character);
  changePotionCount(character, 'hp', 1, 4);
  changePotionCount(character, 'hp', 1, 2);
  changePotionCount(character, 'hp', 1, 4);
  assert.equal(character.potions.hp, 5);
  assert.equal(highestPotionRank(character, 'hp'), 4);
  assert.equal(latestPotionRank(character, 'hp'), 4);
  assert.deepEqual([consumePotion(character, 'hp'), consumePotion(character, 'hp'), consumePotion(character, 'hp'), consumePotion(character, 'hp'), consumePotion(character, 'hp')], [4, 4, 2, 1, 1]);
  assert.equal(character.potions.hp, 0);
  assert.equal(character.potionAcquisitionOrder.hp.length, 0);
  assert.equal(potionRankCount(character, 'hp', 1), 0);
});

test('discovery is tracked per type from loot, not merchant purchases', () => {
  const character = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
  ensurePotionStocks(character);
  changePotionCount(character, 'hp', 1, 7, 'purchase');
  assert.equal(highestDiscoveredPotionRank(character, 'hp'), 1);
  changePotionCount(character, 'hp', 1, 7, 'loot');
  assert.equal(highestDiscoveredPotionRank(character, 'hp'), 7);
  assert.equal(highestDiscoveredPotionRank(character, 'mp'), 1);
  assert.equal(character.potions.hp, 2);
});

test('legacy total setters adjust rank stock without losing higher-rank identity', () => {
  const character = { depth: 126, deepest: 125, potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
  setPotionCounts(character, { hp: 3 });
  assert.equal(potionRankCount(character, 'hp', 6), 3);
  setPotionCounts(character, { hp: 4 });
  assert.equal(potionRankCount(character, 'hp', 6), 4);
  setPotionCounts(character, { hp: 2 });
  assert.equal(character.potions.hp, 2);
  assert.equal(potionRankCount(character, 'hp', 6), 2);
});

test('belt capacity, label eligibility, and rank-aware stock display use total holdings', () => {
  const character = { depth: 476, deepest: 475, potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
  changePotionCount(character, 'hp', 29, 1);
  changePotionCount(character, 'hp', 1, 20);
  assert.equal(character.potions.hp, 30);
  assert.equal(potionLabelCanCollect(character, 'hp'), true);
  assert.equal(potionPurchaseQuote(character.potions.hp, 9999, potionRankPrice(25, 20), 1).canBuy, true, 'a fixed purchase at capacity replaces the lowest rank');
  assert.equal(potionPurchaseQuote(character.potions.hp, 9999, potionRankPrice(25, 20), 'max').canBuy, false, 'Buy Max means free room rather than replacing the whole belt');
  assert.equal(potionStockSummary(character, 'hp'), 'Rank 20: 1, Rank 1: 29');
  consumePotion(character, 'hp');
  assert.equal(character.potions.hp, 29);
  assert.equal(potionLabelCanCollect(character, 'hp'), true);
  assert.equal(potionPurchaseQuote(29, 9999, potionRankPrice(25, 20), 1).total, 63);
  assert.equal(potionPurchaseQuote(29, 9999, 10, 5).canBuy, false, 'partial space does not permit exceeding capacity');
});

test('full belts reject lower and equal ranks, while strict upgrades replace the oldest minimum for every potion type', () => {
  for (const kind of ['hp', 'mp', 'rejuv', 'fury']) {
    const character = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
    changePotionCount(character, kind, 20, 2);
    changePotionCount(character, kind, 10, 1);
    assert.equal(character.potions[kind], 30);
    const before = character.potionAcquisitionOrder[kind].slice();
    assert.equal(potionPickupCanCollect(character, kind, 1), false);
    assert.equal(collectPotion(character, kind, 1), false, 'a lower-rank drop remains uncollected');
    assert.equal(collectPotion(character, kind, 1), false, 'rejection does not repeatedly change stored ranks');
    assert.deepEqual(character.potionAcquisitionOrder[kind], before, 'rejected drops do not mutate the acquisition queue');
    assert.equal(potionPickupCanCollect(character, kind, 2), true, 'same rank is an upgrade over the lowest stored rank');
    assert.equal(collectPotion(character, kind, 2), true);
    assert.equal(character.potions[kind], 30);
    assert.equal(potionRankCount(character, kind, 1), 9);
    assert.equal(potionRankCount(character, kind, 2), 21);
    assert.equal(character.potionAcquisitionOrder[kind].indexOf(1), 20, 'replacement removes the oldest of the tied lowest ranks');
    for (let i = 0; i < 9; i++) assert.equal(collectPotion(character, kind, 2), true);
    assert.equal(potionRankCount(character, kind, 1), 0);
    assert.equal(character.potionAcquisitionOrder[kind].includes(1), false, 'removed ranks are pruned from persisted acquisition history');
    assert.equal(potionPickupCanCollect(character, kind, 2), false, 'a full belt rejects equal-rank drops once all stock is rank 2');
    assert.equal(potionPickupCanCollect(character, kind, 1), false);
    for (let rank = 1; rank <= POTION_RANK_MAX; rank++) {
      assert.equal(potionPickupCanCollect(character, kind, rank), rank > 2, `Rank ${rank} eligibility follows the current Rank 2 minimum`);
    }
    assert.equal(collectPotion(character, kind, 2), false);
    assert.equal(potionPickupCanCollect(character, kind, 3), true);
    assert.equal(collectPotion(character, kind, 3), true);
    assert.equal(character.potions[kind], 30);
    assert.equal(potionRankCount(character, kind, 2), 29);
    assert.equal(potionRankCount(character, kind, 3), 1);
    assert.equal(latestPotionRank(character, kind), 3, 'HUD and consumption show the highest held rank');
    assert.equal(consumePotion(character, kind), 3);
    assert.equal(character.potions[kind], 29);
    assert.equal(consumePotion(character, kind), 2);
    assert.equal(character.potionAcquisitionOrder[kind].length, 28);
  }
});

test('equal-rank ground drops are rejected and stored priority survives save/load', () => {
  const character = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
  changePotionCount(character, 'hp', 30, 5);
  const before = character.potionAcquisitionOrder.hp.slice();
  assert.equal(collectPotion(character, 'hp', 5), false, 'a full belt rejects an incoming potion tied with its lowest rank');
  assert.deepEqual(character.potionAcquisitionOrder.hp, before);
  const loaded = JSON.parse(JSON.stringify(character));
  ensurePotionStocks(loaded);
  assert.equal(latestPotionRank(loaded, 'hp'), 5);
  assert.equal(consumePotion(loaded, 'hp'), 5);
  assert.equal(loaded.potions.hp, 29);
  assert.equal(potionPurchaseQuote(30, 9999, 10, 1).canBuy, true, 'a fixed merchant purchase replaces one potion at capacity');
});

test('partial collection accepts any rank and full equal-rank rejection preserves history for all four types', () => {
  for (const kind of ['hp', 'mp', 'rejuv', 'fury']) {
    const partial = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
    changePotionCount(partial, kind, 1, 6);
    assert.equal(collectPotion(partial, kind, 2), true);
    assert.equal(partial.potions[kind], 2);
    assert.equal(highestAvailablePotionRank(partial, kind), 6);
    assert.equal(consumePotion(partial, kind), 6);
    assert.equal(consumePotion(partial, kind), 2);

    const full = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
    changePotionCount(full, kind, 30, 5);
    const priorOrder = full.potionAcquisitionOrder[kind].slice();
    assert.equal(collectPotion(full, kind, 5), false);
    assert.deepEqual(full.potionAcquisitionOrder[kind], priorOrder);
    const loaded = JSON.parse(JSON.stringify(full));
    ensurePotionStocks(loaded);
    assert.equal(latestPotionRank(loaded, kind), 5);
    assert.equal(consumePotion(loaded, kind), 5);
    assert.equal(loaded.potions[kind], 29);
  }
});

test('merchant purchases share full-belt replacement and ordering without unlocking undiscovered ranks', () => {
  for (const kind of ['hp', 'mp', 'rejuv', 'fury']) {
    const character = { gold: 1000, potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
    changePotionCount(character, kind, 30, 5);
    const priorDiscovery = character.potionDiscoveredRanks[kind].slice();
    const result = purchasePotions(character, kind, 7, 1, 20);
    assert.equal(result.purchased, true);
    assert.equal(character.gold, 980);
    assert.equal(character.potions[kind], 30);
    assert.equal(potionRankCount(character, kind, 5), 29);
    assert.equal(potionRankCount(character, kind, 7), 1);
    assert.deepEqual(character.potionDiscoveredRanks[kind], priorDiscovery, 'purchases do not unlock new ranks');
    assert.equal(consumePotion(character, kind), 7);

    const failed = purchasePotions(character, kind, 7, 5, 1000);
    assert.equal(failed.purchased, false);
    assert.equal(character.gold, 980, 'unaffordable purchase leaves gold and stock unchanged');
  }
});

test('newest copy of the highest rank is removed first, while different-rank priority survives save/load', () => {
  const character = { potions: { hp: 0, mp: 0, rejuv: 0, fury: 0 } };
  collectPotion(character, 'hp', 8);
  collectPotion(character, 'hp', 3);
  collectPotion(character, 'hp', 8);
  assert.equal(consumePotion(character, 'hp'), 8);
  assert.deepEqual(character.potionAcquisitionOrder.hp, [8, 3]);
  const loaded = JSON.parse(JSON.stringify(character));
  ensurePotionStocks(loaded);
  assert.equal(consumePotion(loaded, 'hp'), 8);
  assert.equal(consumePotion(loaded, 'hp'), 3);
});

test('rank scaling remains bounded, class-independent and accurately described', () => {
  assert.equal(potionEffects('hp', 1).life, 0.45);
  assert.equal(potionEffects('hp', 20).life, 0.64);
  assert.equal(potionEffects('mp', 20).mana, 0.69);
  assert.ok(Math.abs(potionEffects('rejuv', 20).life - 0.4925) < 1e-12);
  assert.equal(potionEffects('fury', 1).duration, 15);
  assert.equal(potionEffects('fury', 20).duration, 24.5);
  assert.equal(potionName('hp', 20), 'Healing Potion · Rank XX');
  assert.match(potionDescription('hp', 20), /64% Life/);
  assert.equal(potionRankPrice(100, 20), 252);
});

test('artwork manifest covers every potion rank with unique transparent PNG assets', () => {
  const root = resolve(import.meta.dirname, '../..');
  const manifest = JSON.parse(readFileSync(resolve(root, 'assets/ui/potions/artwork-manifest.json'), 'utf8'));
  assert.equal(manifest.assets.length, 80);
  assert.equal(new Set(manifest.assets.map((entry) => entry.id)).size, 80);
  assert.equal(new Set(manifest.assets.map((entry) => entry.path)).size, 80);
  for (const kind of ['hp', 'mp', 'rejuv', 'fury']) {
    const entries = manifest.assets.filter((entry) => entry.kind === kind).sort((a, b) => a.rank - b.rank);
    assert.deepEqual(entries.map((entry) => entry.rank), Array.from({ length: 20 }, (_, index) => index + 1));
    for (const entry of entries) {
      assert.equal(entry.alpha, true);
      assert.equal(entry.width, 96);
      assert.equal(entry.height, 96);
      assert.ok(existsSync(resolve(root, entry.path)), `${entry.path} exists`);
    }
  }
});

test('retired unranked potion artwork is not shipped or referenced as a fallback', () => {
  const root = resolve(import.meta.dirname, '../..');
  for (const color of ['red', 'blue', 'purple', 'orange']) assert.equal(existsSync(resolve(root, `assets/ui/potion_${color}.png`)), false);
  const source = readFileSync(resolve(root, 'src/core/assets.js'), 'utf8');
  assert.doesNotMatch(source, /assets\/ui\/potion_(?:red|blue|purple|orange)\.png|A\.potions/);
  const oldArtReferences = readFileSync(resolve(root, 'src/data/legacy-achievements.mjs'), 'utf8');
  assert.doesNotMatch(oldArtReferences, /assets\/ui\/potion_(?:red|blue|purple|orange)\.png/);
  const assetManifest = readFileSync(resolve(root, 'tools/assetmanager/manifest.json'), 'utf8');
  assert.doesNotMatch(assetManifest, /assets\/ui\/potion_(?:red|blue|purple|orange)\.png/);
  const potionAchievements = LEGACY_ACHIEVEMENTS.filter((entry) => entry.potionId || entry.potionRank);
  assert.ok(potionAchievements.length > 0);
  for (const entry of potionAchievements) assert.match(entry.icon, /^assets\/ui\/potions\/(?:hp|mp|rejuv|fury)\/rank-\d{2}\.png$/);
});
