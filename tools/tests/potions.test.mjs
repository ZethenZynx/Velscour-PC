import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { potionDescription, potionEffects, potionName, potionRankAtDepth, potionRankForCharacter, potionRankPrice, POTION_RANK_MAX } from '../../src/data/potions.mjs';
import { changePotionCount, consumePotion, ensurePotionStocks, highestPotionRank, potionLabelCanCollect, potionRankCount, potionStockSummary, setPotionCounts, potionPurchaseQuote } from '../../src/game/potionpurchase.js';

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

test('legacy numeric potion saves migrate once to Rank I with totals preserved', () => {
  const character = { potions: { hp: 6, mp: 4, rejuv: 1, fury: 1 } };
  ensurePotionStocks(character);
  assert.deepEqual(character.potionStocks.hp, { 1: 6 });
  assert.deepEqual(character.potionStocks.mp, { 1: 4 });
  assert.deepEqual(character.potions, { hp: 6, mp: 4, rejuv: 1, fury: 1 });
  ensurePotionStocks(character);
  assert.equal(potionRankCount(character, 'hp', 1), 6);
});

test('ranked stock preserves belt totals and consumes the strongest held rank first', () => {
  const character = { depth: 101, deepest: 100, potions: { hp: 2, mp: 0, rejuv: 0, fury: 0 } };
  ensurePotionStocks(character);
  changePotionCount(character, 'hp', 2, 4);
  assert.equal(character.potions.hp, 4);
  assert.equal(highestPotionRank(character, 'hp'), 4);
  assert.equal(consumePotion(character, 'hp'), 4);
  assert.equal(consumePotion(character, 'hp'), 4);
  assert.equal(consumePotion(character, 'hp'), 1);
  assert.equal(character.potions.hp, 1);
  assert.equal(potionRankCount(character, 'hp', 1), 1);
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
  assert.equal(potionLabelCanCollect(character, 'hp'), false);
  assert.equal(potionPurchaseQuote(character.potions.hp, 9999, potionRankPrice(25, 20), 1).canBuy, false);
  assert.equal(potionStockSummary(character, 'hp'), 'Rank 20: 1, Rank 1: 29');
  consumePotion(character, 'hp');
  assert.equal(character.potions.hp, 29);
  assert.equal(potionLabelCanCollect(character, 'hp'), true);
  assert.equal(potionPurchaseQuote(29, 9999, potionRankPrice(25, 20), 1).total, 63);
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
