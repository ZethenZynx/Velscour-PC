import { G } from '../state.js';
import { POTION_RANK_MAX, potionRankForCharacter } from '../data/potions.mjs';

export const POTION_BELT_CAPACITY = 30;
export const POTION_KINDS = Object.freeze(['hp', 'mp', 'rejuv', 'fury']);
let potionAvailabilityRevision = 0;
const lowestRankCache = new WeakMap();

/** Shared belt-capacity source used by merchant sales and ground loot. */
export function potionCapacity(_character, _kind) {
  return POTION_BELT_CAPACITY;
}

/** Invalidate cached ground-pickup rank eligibility after potion stock changes. */
export function invalidatePotionAvailability(character) {
  potionAvailabilityRevision++;
  if (character && typeof character === 'object') lowestRankCache.delete(character);
}

/** Revision token lets ground-item eligibility cache rank checks between stock changes. */
export function potionAvailabilityVersion() { return potionAvailabilityRevision; }

/** Lowest held rank, cached until this character's potion stock changes. */
function cachedLowestPotionRank(character, kind) {
  const cached = lowestRankCache.get(character);
  if (cached?.revision === potionAvailabilityRevision && Object.hasOwn(cached.ranks, kind)) return cached.ranks[kind];
  const ranks = { ...(cached?.revision === potionAvailabilityRevision ? cached.ranks : {}) };
  let lowest = Infinity;
  for (const rank of character.potionAcquisitionOrder[kind]) if (rank < lowest) lowest = rank;
  ranks[kind] = lowest;
  lowestRankCache.set(character, { revision: potionAvailabilityRevision, ranks });
  return lowest;
}

export function lowestPotionRank(character, kind) {
  if (!character || !POTION_KINDS.includes(kind) || !ensurePotionStocks(character)) return Infinity;
  return cachedLowestPotionRank(character, kind);
}

/** Ground pickup eligibility; a full belt only accepts a strict rank upgrade. */
export function potionPickupCanCollect(character, kind, rank = null, amount = 1) {
  if (!character || !POTION_KINDS.includes(kind)) return false;
  const stocks = ensurePotionStocks(character);
  const incomingRank = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || potionRankForCharacter(character))));
  const quantity = Math.max(0, Math.floor(Number(amount) || 0));
  if (!quantity) return false;
  const held = Math.max(0, Math.floor(Number(character.potions[kind]) || 0));
  const capacity = potionCapacity(character, kind);
  if (held + quantity <= capacity) return true;
  if (quantity === 1) return incomingRank > cachedLowestPotionRank(character, kind);

  // Ground drops are normally one copy. Simulate multi-copy sources so a partial
  // batch is never consumed when the remaining copies fail the strict-rank rule.
  const simulated = character.potionAcquisitionOrder[kind].slice();
  for (let i = 0; i < quantity; i++) {
    if (simulated.length >= capacity) {
      let lowest = Infinity;
      for (const heldRank of simulated) if (heldRank < lowest) lowest = heldRank;
      if (!Number.isFinite(lowest) || incomingRank <= lowest) return false;
      simulated.splice(simulated.indexOf(lowest), 1);
    }
    simulated.push(incomingRank);
  }
  return true;
}

/** Change ranked stock and its saved acquisition-order record together. */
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

/** Backfill old numeric-only saves as Rank I stock without changing their total.
 * Acquisition history is oldest-first; consumption selects the highest rank and
 * removes its newest matching entry. This is saved per individual potion copy. */
export function ensurePotionStocks(character) {
  if (!character || typeof character !== 'object') return null;
  character.potions ||= {};
  if (!character.potionStocks || typeof character.potionStocks !== 'object' || Array.isArray(character.potionStocks)) {
    character.potionStocks = Object.create(null);
    for (const kind of POTION_KINDS) {
      const count = Math.max(0, Math.floor(Number(character.potions[kind]) || 0));
      character.potionStocks[kind] = count ? { 1: count } : {};
    }
  } else {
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
  }

  character.potionAcquisitionOrder ||= Object.create(null);
  character.potionDiscoveredRanks ||= Object.create(null);
  for (const kind of POTION_KINDS) {
    const stock = character.potionStocks[kind] || {};
    const counts = Object.fromEntries(Object.entries(stock).map(([rank, count]) => [Number(rank), Math.max(0, Math.floor(Number(count) || 0))]).filter(([rank, count]) => rank >= 1 && rank <= POTION_RANK_MAX && count));
    const order = Array.isArray(character.potionAcquisitionOrder[kind]) ? character.potionAcquisitionOrder[kind].map((rank) => Math.floor(Number(rank))).filter((rank) => rank >= 1 && rank <= POTION_RANK_MAX) : [];
    const orderedCounts = Object.create(null);
    for (const rank of order) orderedCounts[rank] = (orderedCounts[rank] || 0) + 1;
    const adjusted = order.slice();
    // Older versions could leave removed ranks in the history. Prune those
    // stale entries before deriving pickup priority or consumption order.
    for (const rank of new Set(adjusted)) if (!counts[rank]) {
      for (let i = adjusted.length - 1; i >= 0; i--) if (adjusted[i] === rank) adjusted.splice(i, 1);
    }
    for (const rank of Object.keys(counts).map(Number).sort((a, b) => a - b)) {
      const missing = counts[rank] - (orderedCounts[rank] || 0);
      if (missing > 0) for (let i = 0; i < missing; i++) adjusted.push(rank);
      else if (missing < 0) {
        let remove = -missing;
        for (let i = adjusted.length - 1; i >= 0 && remove > 0; i--) if (adjusted[i] === rank) { adjusted.splice(i, 1); remove--; }
      }
    }
    character.potionAcquisitionOrder[kind] = adjusted;
    const hadDiscoveryRecord = Array.isArray(character.potionDiscoveredRanks[kind]);
    const discovered = new Set((hadDiscoveryRecord ? character.potionDiscoveredRanks[kind] : Object.keys(counts)).map((rank) => Math.floor(Number(rank))).filter((rank) => rank >= 1 && rank <= POTION_RANK_MAX));
    character.potionDiscoveredRanks[kind] = [...discovered].sort((a, b) => a - b);
  }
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

/** Highest-ranked potion currently available to consume; newest ties are consumed first. */
export function highestAvailablePotionRank(character, kind) {
  ensurePotionStocks(character);
  const order = character?.potionAcquisitionOrder?.[kind];
  return order?.length ? Math.max(...order) : 1;
}

// Keep the established import name for UI callers while changing its meaning to
// the potion that will actually be consumed next.
export const latestPotionRank = highestAvailablePotionRank;

export function highestDiscoveredPotionRank(character, kind) {
  ensurePotionStocks(character);
  return Math.max(1, ...(character?.potionDiscoveredRanks?.[kind] || []));
}

export function potionStockSummary(character, kind) {
  const stocks = ensurePotionStocks(character);
  return Object.entries(stocks?.[kind] || {}).map(([rank, count]) => [Number(rank), Math.max(0, Math.floor(Number(count) || 0))])
    .filter(([rank, count]) => rank >= 1 && rank <= POTION_RANK_MAX && count > 0)
    .sort((a, b) => b[0] - a[0]).map(([rank, count]) => `Rank ${rank}: ${count}`).join(', ') || 'No potions';
}

export function changePotionCount(character, kind, amount, rank = null, source = 'loot') {
  if (!POTION_KINDS.includes(kind) || !Number.isFinite(Number(amount))) return false;
  const stocks = ensurePotionStocks(character);
  if (!stocks) return false;
  let remaining = Math.abs(Math.floor(Number(amount)));
  if (!remaining) return false;
  if (Number(amount) > 0) {
    const targetRank = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || potionRankForCharacter(character))));
    stocks[kind][targetRank] = (Number(stocks[kind][targetRank]) || 0) + remaining;
    const order = character.potionAcquisitionOrder[kind];
    for (let i = 0; i < remaining; i++) order.push(targetRank);
    if (source !== 'purchase') {
      const discovered = new Set(character.potionDiscoveredRanks[kind]); discovered.add(targetRank);
      character.potionDiscoveredRanks[kind] = [...discovered].sort((a, b) => a - b);
    }
  } else {
    const order = character.potionAcquisitionOrder[kind];
    const available = rank == null
      ? order.length
      : order.reduce((count, heldRank) => count + (heldRank === Math.floor(Number(rank)) ? 1 : 0), 0);
    if (remaining > available) return false;
    for (let i = order.length - 1; i >= 0 && remaining > 0; i--) {
      if (rank != null && order[i] !== Math.floor(Number(rank))) continue;
      const removedRank = order.splice(i, 1)[0];
      stocks[kind][removedRank] = Math.max(0, (Number(stocks[kind][removedRank]) || 0) - 1);
      if (!stocks[kind][removedRank]) delete stocks[kind][removedRank];
      remaining--;
    }
  }
  character.potions[kind] = Object.values(stocks[kind]).reduce((sum, count) => sum + (Number(count) || 0), 0);
  invalidatePotionAvailability(character);
  if (character === G.char) G.ui?.hud?.refreshStatic?.();
  return true;
}

/** Acquire potions, evicting the oldest lowest-rank copy when a source permits replacement. */
export function collectPotion(character, kind, rank = null, amount = 1, source = 'loot') {
  if (!character || !POTION_KINDS.includes(kind) || !Number.isFinite(Number(amount))) return false;
  const quantity = Math.max(0, Math.floor(Number(amount)));
  if (!quantity) return false;
  const incomingRank = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || potionRankForCharacter(character))));
  const capacity = potionCapacity(character, kind);
  const stocks = ensurePotionStocks(character);
  if (!stocks) return false;
  if (source !== 'purchase' && !potionPickupCanCollect(character, kind, incomingRank, quantity)) return false;
  const order = character.potionAcquisitionOrder[kind];

  for (let i = 0; i < quantity; i++) {
    const held = Math.max(0, Math.floor(Number(character.potions[kind]) || 0));
    if (held >= capacity) {
      const lowestRank = Math.min(...order);
      const oldestLowestIndex = order.indexOf(lowestRank);
      if (Number.isFinite(lowestRank) && oldestLowestIndex >= 0) {
        order.splice(oldestLowestIndex, 1);
        stocks[kind][lowestRank] = Math.max(0, (Number(stocks[kind][lowestRank]) || 0) - 1);
        if (!stocks[kind][lowestRank]) delete stocks[kind][lowestRank];
        character.potions[kind] = Math.max(0, held - 1);
      }
    }
    stocks[kind][incomingRank] = (Number(stocks[kind][incomingRank]) || 0) + 1;
    order.push(incomingRank);
    character.potions[kind] = Math.max(0, Math.floor(Number(character.potions[kind]) || 0)) + 1;
  }

  if (source !== 'purchase') {
    const discovered = new Set(character.potionDiscoveredRanks[kind]);
    discovered.add(incomingRank);
    character.potionDiscoveredRanks[kind] = [...discovered].sort((a, b) => a - b);
  }
  invalidatePotionAvailability(character);
  if (character === G.char) G.ui?.hud?.refreshStatic?.();
  return true;
}

export function consumePotion(character, kind) {
  const stocks = ensurePotionStocks(character);
  const order = character?.potionAcquisitionOrder?.[kind];
  const rank = order?.length ? Math.max(...order) : 0;
  if (!rank || !character?.potions?.[kind] || !potionRankCount(character, kind, rank)) return 0;
  // changePotionCount removes the newest matching rank from the oldest-first history.
  return changePotionCount(character, kind, -1, rank) ? rank : 0;
}

/** Legacy pickup-eligibility name retained for callers; labels remain independently visible. */
export function potionLabelCanCollect(character, kind, rank = null, amount = 1) {
  return potionPickupCanCollect(character, kind, rank, amount);
}

/** Quote a fixed purchase or Buy Max (the remaining free capacity). At a full belt,
 * fixed purchases remain possible and use the same lowest-rank replacement as loot. */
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
    replacements: Math.max(0, held + quantity - maxCapacity),
    canBuy: quantity > 0 && maxCapacity > 0 && (quantity <= available || held >= maxCapacity) && Number(gold) >= total,
  };
}

/** Complete an affordable merchant purchase through the same ordered replacement path as pickup. */
export function purchasePotions(character, kind, rank, requested, unitPrice) {
  const held = Math.max(0, Number(character?.potions?.[kind]) || 0);
  const quote = potionPurchaseQuote(held, character?.gold, unitPrice, requested, potionCapacity(character, kind));
  if (!quote.canBuy || !collectPotion(character, kind, rank, quote.quantity, 'purchase')) return { ...quote, purchased: false };
  character.gold -= quote.total;
  return { ...quote, purchased: true };
}
