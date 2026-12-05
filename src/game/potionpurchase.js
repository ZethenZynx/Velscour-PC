import { G } from '../state.js';
import { POTION_RANK_MAX, potionRankForCharacter } from '../data/potions.mjs';

export const POTION_BELT_CAPACITY = 30;
export const POTION_KINDS = Object.freeze(['hp', 'mp', 'rejuv', 'fury']);

const potionAvailabilityVersions = new WeakMap();
const potionAvailabilityCache = new WeakMap();

/** The single capacity source used by pickup, purchase, and ground-label rules. */
export function potionCapacity(_character, _kind) {
  return POTION_BELT_CAPACITY;
}

/** Call after a capacity-affecting stat/equipment recomputation. */
export function invalidatePotionAvailability(character) {
  if (character && typeof character === 'object') {
    potionAvailabilityVersions.set(character, (potionAvailabilityVersions.get(character) || 0) + 1);
  }
}

/** Change potion counts through this helper so cached ground-label eligibility stays current. */
export function setPotionCounts(character, updates) {
  if (!character || !updates || typeof updates !== 'object') return false;
  ensurePotionStocks(character);
  let changed = false;
  for (const [kind, value] of Object.entries(updates)) {
    if (!POTION_KINDS.includes(kind) || !Number.isFinite(Number(value))) continue;
    const target = Math.max(0, Math.floor(Number(value)));
    const current = Number(character.potions[kind]) || 0;
    if (target > current) changed = changePotionCount(character, kind, target - current, potionRankForCharacter(character)) || changed;
    else if (target < current) changed = changePotionCount(character, kind, target - current) || changed;
  }
  return changed;
}

/** Backfill old numeric-only saves as Rank I stock without changing their total. */
export function ensurePotionStocks(character) {
  if (!character || typeof character !== 'object') return null;
  character.potions ||= {};
  if (!character.potionStocks || typeof character.potionStocks !== 'object' || Array.isArray(character.potionStocks)) {
    character.potionStocks = Object.create(null);
    for (const kind of POTION_KINDS) {
      const count = Math.max(0, Math.floor(Number(character.potions[kind]) || 0));
      character.potionStocks[kind] = count ? { 1: count } : {};
    }
    return character.potionStocks;
  }
  let migrated = false;
  for (const kind of POTION_KINDS) {
    const prior = character.potionStocks[kind] && typeof character.potionStocks[kind] === 'object' ? character.potionStocks[kind] : {};
    const stock = Object.create(null);
    for (const [rankText, countValue] of Object.entries(prior)) {
      const rank = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rankText) || 1)));
      const count = Math.max(0, Math.floor(Number(countValue) || 0));
      if (count) stock[rank] = (Number(stock[rank]) || 0) + count;
    }
    character.potionStocks[kind] = stock;
    const total = Object.values(stock).reduce((sum, count) => sum + Math.max(0, Math.floor(Number(count) || 0)), 0);
    const legacyTotal = Math.max(0, Math.floor(Number(character.potions[kind]) || 0));
    if (!total && legacyTotal) { stock[1] = legacyTotal; migrated = true; }
    else if (total !== legacyTotal) character.potions[kind] = total;
  }
  if (migrated) for (const kind of POTION_KINDS) character.potions[kind] = Object.values(character.potionStocks[kind]).reduce((sum, n) => sum + (Number(n) || 0), 0);
  return character.potionStocks;
}

export function potionRankCount(character, kind, rank) {
  const stocks = ensurePotionStocks(character);
  return Math.max(0, Math.floor(Number(stocks?.[kind]?.[rank]) || 0));
}

export function highestPotionRank(character, kind) {
  const stocks = ensurePotionStocks(character);
  const ranks = Object.keys(stocks?.[kind] || {}).map(Number).filter((rank) => rank >= 1 && rank <= POTION_RANK_MAX && Number(stocks[kind][rank]) > 0);
  return ranks.length ? Math.max(...ranks) : 1;
}

export function potionStockSummary(character, kind) {
  const stocks = ensurePotionStocks(character);
  return Object.entries(stocks?.[kind] || {}).map(([rank, count]) => [Number(rank), Math.max(0, Math.floor(Number(count) || 0))])
    .filter(([rank, count]) => rank >= 1 && rank <= POTION_RANK_MAX && count > 0)
    .sort((a, b) => b[0] - a[0]).map(([rank, count]) => `Rank ${rank}: ${count}`).join(', ') || 'No potions';
}

export function changePotionCount(character, kind, amount, rank = null) {
  if (!POTION_KINDS.includes(kind) || !Number.isFinite(Number(amount))) return false;
  const stocks = ensurePotionStocks(character);
  if (!stocks) return false;
  let remaining = Math.abs(Math.floor(Number(amount)));
  if (!remaining) return false;
  if (Number(amount) > 0) {
    const targetRank = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || potionRankForCharacter(character))));
    stocks[kind][targetRank] = (Number(stocks[kind][targetRank]) || 0) + remaining;
  } else {
    for (const r of Object.keys(stocks[kind]).map(Number).sort((a, b) => b - a)) {
      const take = Math.min(remaining, Number(stocks[kind][r]) || 0);
      stocks[kind][r] -= take; remaining -= take;
      if (stocks[kind][r] <= 0) delete stocks[kind][r];
      if (!remaining) break;
    }
  }
  character.potions[kind] = Object.values(stocks[kind]).reduce((sum, count) => sum + (Number(count) || 0), 0);
  invalidatePotionAvailability(character);
  if (character === G.char) G.ui?.hud?.refreshStatic?.();
  return true;
}

export function consumePotion(character, kind) {
  const rank = highestPotionRank(character, kind);
  if (!character?.potions?.[kind] || !potionRankCount(character, kind, rank)) return 0;
  return changePotionCount(character, kind, -1, rank) ? rank : 0;
}

/** Cached once per count/capacity change, then a constant-time lookup per label pass. */
export function potionLabelCanCollect(character, kind) {
  if (!character || !POTION_KINDS.includes(kind)) return true;
  const version = potionAvailabilityVersions.get(character) || 0;
  let entry = potionAvailabilityCache.get(character);
  if (!entry || entry.version !== version) {
    const available = Object.create(null);
    for (const potionKind of POTION_KINDS) {
      const held = Math.max(0, Number(character.potions?.[potionKind]) || 0);
      available[potionKind] = held < potionCapacity(character, potionKind);
    }
    entry = { version, available };
    potionAvailabilityCache.set(character, entry);
  }
  return entry.available[kind];
}

/** Quote one fixed purchase or an all-or-nothing purchase to belt capacity. */
export function potionPurchaseQuote(current, gold, unitPrice, requested = 'max', capacity = POTION_BELT_CAPACITY) {
  const held = Math.max(0, Number(current) || 0);
  const maxCapacity = Math.max(0, Math.floor(Number(capacity) || 0));
  const available = Math.max(0, maxCapacity - held);
  const quantity = requested === 'max' ? available : Math.max(0, Math.floor(Number(requested) || 0));
  const total = Math.max(0, Math.ceil(Number(unitPrice) || 0)) * quantity;
  return {
    quantity,
    total,
    remaining: available,
    canBuy: quantity > 0 && quantity <= available && Number(gold) >= total,
  };
}
