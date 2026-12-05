/** Runtime-only vendor buyback records. The ledger belongs to one zone and character. */
export function copyBuybackItem(item) {
  if (typeof structuredClone === 'function') return structuredClone(item);
  return JSON.parse(JSON.stringify(item));
}

export function recordBuybackSale(ledger, vendorId, item, goldReceived, quantity = 1) {
  const gold = Math.max(0, Math.floor(Number(goldReceived) || 0));
  const count = item?.type === 'gem' ? Math.max(1, Math.floor(Number(quantity) || Number(item.count) || 1)) : 1;
  if (!ledger || !vendorId || !item || gold <= 0) return null;
  const snapshot = copyBuybackItem(item);
  if (snapshot.type === 'gem') snapshot.count = count;
  const entry = { item: snapshot, remainingCount: count, remainingGold: gold, originalCount: count, originalGold: gold };
  (ledger[vendorId] ||= []).unshift(entry);
  return entry;
}

export function buybackQuote(entry, requested = 1) {
  const remaining = Math.max(0, Math.floor(Number(entry?.remainingCount) || 0));
  const quantity = Math.min(remaining, Math.max(1, Math.floor(Number(requested) || 1)));
  const gold = Math.max(0, Math.floor(Number(entry?.remainingGold) || 0));
  const price = quantity >= remaining ? gold : Math.floor(gold * quantity / Math.max(1, remaining));
  return { quantity, price, remainingCount: remaining, remainingGold: gold };
}

/** Commit only after affordability and capacity checks; failed stores leave the entry and wallet untouched. */
export function completeBuyback(entry, character, requested, { canStore, store }) {
  if (!entry || !character || typeof canStore !== 'function' || typeof store !== 'function') return { ok: false, reason: 'invalid' };
  const quote = buybackQuote(entry, requested);
  if (!quote.remainingCount || quote.price > Math.max(0, Number(character.gold) || 0)) return { ok: false, reason: 'gold', quote };
  if (!canStore(entry.item)) return { ok: false, reason: 'capacity', quote };
  const item = copyBuybackItem(entry.item);
  if (item.type === 'gem') item.count = quote.quantity;
  if (item.type === 'gear') item._vendorBuybackCost = quote.price;
  if (!store(item)) return { ok: false, reason: 'capacity', quote };
  character.gold -= quote.price;
  entry.remainingCount -= quote.quantity;
  entry.remainingGold -= quote.price;
  if (item.type === 'gem') entry.item.count = entry.remainingCount;
  return { ok: true, item, ...quote };
}
