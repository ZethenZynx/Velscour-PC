// The Reliquary: a vault in Herrington Hollow shared by every hero on this browser (six tabs of 96 slots, two open
// at first), and its Codex of Class Relics, Covenant pieces, Glyphwords and Sigils any hero has found. It lives in its
// own localStorage key, beside the heroes' saves (game/save.js), so deleting a hero keeps the collection.
// Tabs open by collecting (25% and 80% of the Codex) and by Town Commission lines finished (1 and 3; game/commissions.js).
import { G } from '../state.js';
import { recordLegacyEvent } from './legacy.mjs';
import { chance } from '../core/util.js';
import { GEMS, SIGILS, itemName, itemColor, equipmentTierOf } from '../data/items.js';
import { codexKey, CODEX_TOTAL, GLYPHWORDS, PIECE_BY_ID, COVENANTS, makeCovenant, maybeRelic } from '../data/relics.js';
import { CLASS_RELIC_ABILITIES, CLASS_RELIC_TYPES, classRelicEffectId } from '../data/class-relics.js';
import { migrateRetiredReliquaryContent } from '../data/equipment-migrations.mjs';

const KEY = 'velscour_reliquary_v1';
const GOLD_TRANSFER_KEY = 'velscour_reliquary_gold_tx_v1';
const COVENANT_CODEX_BACKUP_KEY = 'velscour_reliquary_covenant_codex_backup_v1';
export const MAX_RELIQUARY_GOLD = Number.MAX_SAFE_INTEGER;
export const VAULT_TABS = 6, VAULT_SIZE = 96;
export const MILESTONES = [
  { pct: 25, text: 'Vault III opens' },
  { pct: 40, text: '+3% Magic Find for every hero', mf: 3 },
  { pct: 60, text: '+5% Magic Find for every hero (in all)', mf: 5 },
  { pct: 80, text: 'Vault VI opens' },
  { pct: 100, text: 'The title "Keeper of Relics" and a golden aura', title: 'Keeper of Relics' },
];
let R = null;
let covenantCodexPendingSave = false;

function blank() { return { tabs: Array.from({ length: VAULT_TABS }, () => Array(VAULT_SIZE).fill(null)), codex: {}, lines: 0, gold: 0 }; }
function safeGold(value) { return Number.isSafeInteger(value) && value >= 0 ? value : null; }
/** The Codex stores the zero-based equipment tier, matching equipmentTierOf(). */
export function covenantCodexTier(record) {
  const value = record && typeof record === 'object' ? Number(record.equipmentTier) : 0;
  return Math.max(0, Math.min(19, Number.isFinite(value) ? Math.trunc(value) : 0));
}
function migrateCovenantCodex(r) {
  if (!r || Number(r.covenantCodexTierV1) >= 1) return false;
  const codex = r.codex ||= {};
  try {
    if (localStorage.getItem(COVENANT_CODEX_BACKUP_KEY) === null) {
      localStorage.setItem(COVENANT_CODEX_BACKUP_KEY, JSON.stringify({ version:1, savedAt:Date.now(), codex }));
      if (!JSON.parse(localStorage.getItem(COVENANT_CODEX_BACKUP_KEY) || 'null')?.codex) return false;
    }
  } catch { return false; }

  const found = new Map();
  const keep = (id, tier, at = 0) => {
    if (!PIECE_BY_ID[id]) return;
    const prior = found.get(id) || { equipmentTier:0, discoveredAt:0 };
    found.set(id, {
      equipmentTier:Math.max(prior.equipmentTier, Math.max(0, Math.min(19, Math.trunc(Number(tier) || 0)))),
      discoveredAt:prior.discoveredAt && at ? Math.min(prior.discoveredAt, at) : prior.discoveredAt || at || 0,
    });
  };
  const visit = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (node.type === 'gear' && node.relic === 'cov' && PIECE_BY_ID[node.rid]) keep(node.rid, equipmentTierOf(node));
    for (const value of Object.values(node)) if (value && typeof value === 'object') visit(value, depth + 1);
  };
  for (const tab of r.tabs || []) visit(tab);
  // Recover the best tier from currently saved heroes once. Normal discovery updates
  // happen in noteFind(), so this scan is never repeated during regular play.
  try {
    const saves = JSON.parse(localStorage.getItem('velscour_saves_v1') || '[]');
    if (Array.isArray(saves)) for (const save of saves) visit(save);
  } catch { /* Keep the Reliquary discovery records even if a save is unreadable. */ }

  for (const [key, record] of Object.entries(codex)) {
    const match = /^c:([^:]+?)(?::(tier[-_]?\d+|t\d+|\d+))?$/.exec(key);
    if (!match || !PIECE_BY_ID[match[1]]) continue;
    const suffix = match[2];
    let tier = covenantCodexTier(record);
    if (suffix) {
      const n = Number(suffix.replace(/^(?:tier[-_]?|t)/, ''));
      tier = /^(?:tier|t)/.test(suffix) ? n - 1 : (n === 20 ? 19 : n);
    }
    const at = typeof record === 'number' ? record : Number(record?.discoveredAt || record?.at) || 0;
    keep(match[1], tier, at);
    if (suffix) delete codex[key];
  }
  for (const [id, record] of found) codex[`c:${id}`] = {
    discoveredAt:record.discoveredAt || Date.now(), equipmentTier:record.equipmentTier,
  };
  r.covenantCodexTierV1 = 1;
  return true;
}
function readGoldTransfer() {
  try { return JSON.parse(localStorage.getItem(GOLD_TRANSFER_KEY) || 'null'); } catch { return null; }
}
function writeGoldTransfer(tx) {
  try { localStorage.setItem(GOLD_TRANSFER_KEY, JSON.stringify(tx)); return true; } catch { return false; }
}
function finishGoldTransfer(tx) {
  if (!writeGoldTransfer({ ...tx, state: 'committed' })) return false;
  try { localStorage.removeItem(GOLD_TRANSFER_KEY); return true; } catch { return false; }
}
function unsealLegacyGear(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return false;
  let changed = false;
  if (value.type === 'gear' && Object.prototype.hasOwnProperty.call(value, 'sealed')) { delete value.sealed; changed = true; }
  for (const child of Object.values(value)) if (child && typeof child === 'object' && unsealLegacyGear(child, depth + 1)) changed = true;
  return changed;
}
/** The shared Reliquary (loaded once). */
export function reliquary() {
  if (R) return R;
  try { R = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { R = null; }
  if (!R || !Array.isArray(R.tabs)) R = blank();
  while (R.tabs.length < VAULT_TABS) R.tabs.push([]);
  for (const t of R.tabs) while (t.length < VAULT_SIZE || t.length % 12 !== 0) t.push(null);
  const goldChanged = safeGold(R.gold) === null;
  if (goldChanged) R.gold = 0;
  let legacyGearChanged = false;
  for (const tab of R.tabs) if (unsealLegacyGear(tab)) legacyGearChanged = true;
  R.codex = R.codex || {};
  R.lines = R.lines || 0;
  const retiredMigration = migrateRetiredReliquaryContent(R);
  const covenantCodexMigration = migrateCovenantCodex(R);
  if (covenantCodexMigration) covenantCodexPendingSave = true;
  // Let established account-equipment migrations capture their exact
  // pre-change backup before persisting this metadata-only Codex migration.
  if (legacyGearChanged || goldChanged || retiredMigration) saveReliquary();
  return R;
}
export function saveReliquary() { try { localStorage.setItem(KEY, JSON.stringify(reliquary())); covenantCodexPendingSave = false; return true; } catch (e) { /* storage full or blocked: the vault lives on for this visit */ return false; } }
/** Persist the deferred Codex migration after account equipment has taken its exact backup. */
export function persistCovenantCodexMigration() { return covenantCodexPendingSave ? saveReliquary() : true; }
/** Tests: forget the cached copy (the next call reads localStorage again). */
export function resetReliquaryCache() { R = null; }
if (typeof addEventListener === 'function') addEventListener('velscour-overhaul-reset-complete', resetReliquaryCache);

/** A completed hero save can finish a previously interrupted two-key gold transaction. */
export function acknowledgeReliquaryGoldTransfer(character) {
  const tx = readGoldTransfer();
  if (!tx || tx.version !== 1 || tx.state !== 'prepared' || tx.heroId !== character?.id) return false;
  let storedGold = null;
  try { storedGold = JSON.parse(localStorage.getItem(KEY) || 'null')?.gold; } catch { /* retry on next save */ }
  if (storedGold !== tx.reliquaryAfter || safeGold(character.gold) === null) return false;
  return finishGoldTransfer(tx);
}

/** Move gold between a character and the account vault using a recoverable write-ahead transaction. */
export function transferReliquaryGold(character, direction, amount, persistCharacter) {
  const r = reliquary();
  const txBefore = readGoldTransfer();
  if (txBefore?.state === 'committed') {
    try { localStorage.removeItem(GOLD_TRANSFER_KEY); } catch { /* the next action will retry cleanup */ }
  } else if (txBefore) {
    return { ok: false, reason: 'pending' };
  }
  if (!character?.id || !['deposit', 'withdraw'].includes(direction)) return { ok: false, reason: 'invalid' };
  if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: 'invalid' };
  const characterGold = safeGold(character.gold), sharedGold = safeGold(r.gold);
  if (characterGold === null || sharedGold === null) return { ok: false, reason: 'invalid' };
  let characterAfter, reliquaryAfter;
  if (direction === 'deposit') {
    if (amount > characterGold) return { ok: false, reason: 'insufficient-character' };
    characterAfter = characterGold - amount;
    reliquaryAfter = sharedGold + amount;
  } else {
    if (amount > sharedGold) return { ok: false, reason: 'insufficient-reliquary' };
    characterAfter = characterGold + amount;
    reliquaryAfter = sharedGold - amount;
  }
  if (!Number.isSafeInteger(characterAfter) || characterAfter < 0 || !Number.isSafeInteger(reliquaryAfter) || reliquaryAfter < 0) return { ok: false, reason: 'overflow' };
  const tx = {
    version: 1, state: 'prepared', heroId: character.id, direction, amount,
    characterBefore: characterGold, characterAfter, reliquaryBefore: sharedGold, reliquaryAfter,
  };
  if (!writeGoldTransfer(tx)) return { ok: false, reason: 'storage' };

  // The prepared record makes these writes recoverable if the page closes between either save.
  character.gold = characterAfter;
  r.gold = reliquaryAfter;
  recordLegacyEvent('reliquaryGold',{amount:r.gold});
  const sharedSaved = saveReliquary();
  let characterSaved = false;
  try { characterSaved = !!persistCharacter?.(character); } catch { characterSaved = false; }
  if (sharedSaved && characterSaved) finishGoldTransfer(tx);
  return { ok: true, persisted: sharedSaved && characterSaved, amount, direction };
}

/** Replay a prepared transfer idempotently when its character save is loaded after interruption. */
export function recoverReliquaryGoldTransfer(character, persistCharacter) {
  const tx = readGoldTransfer();
  if (!tx || tx.version !== 1) return false;
  if (tx.state === 'committed') {
    try { localStorage.removeItem(GOLD_TRANSFER_KEY); } catch { /* harmless stale commit marker */ }
    return false;
  }
  if (tx.state !== 'prepared' || tx.heroId !== character?.id || safeGold(tx.characterAfter) === null || safeGold(tx.reliquaryAfter) === null) return false;
  character.gold = tx.characterAfter;
  const r = reliquary();
  r.gold = tx.reliquaryAfter;
  const sharedSaved = saveReliquary();
  let characterSaved = false;
  try { characterSaved = !!persistCharacter?.(character); } catch { characterSaved = false; }
  if (sharedSaved && characterSaved) finishGoldTransfer(tx);
  return true;
}

/** Codex progress: {by: {h, c, g, s}, have, total, pct}. */
export function codexProgress() {
  const r = reliquary(), by = { h: 0, c: 0, g: 0, s: 0 };
  for (const k of Object.keys(r.codex)) if (by[k[0]] !== undefined) by[k[0]]++;
  const total = CODEX_TOTAL.h + CODEX_TOTAL.c + CODEX_TOTAL.g + CODEX_TOTAL.s;
  const have = by.h + by.c + by.g + by.s;
  return { by, have, total, pct: Math.floor((have / total) * 100) };
}
/** How many vault tabs are open. */
export function openTabs() {
  const pct = codexProgress().pct, lines = reliquary().lines;
  return 2 + (pct >= 25) + (lines >= 1) + (lines >= 3) + (pct >= 80);
}
/** Magic find every hero gets from the Codex. */
export function codexMf() { const pct = codexProgress().pct; return pct >= 60 ? 5 : pct >= 40 ? 3 : 0; }
export function codexTitle() { return codexProgress().pct >= 100 ? 'Keeper of Relics' : null; }

/** The codex key of anything collectable (relics, and Sigils by rank). */
export function findKey(it) {
  if (!it) return null;
  if (it.type === 'gem' && GEMS[it.gem] && GEMS[it.gem].sigil) return 's:' + it.tier;
  if (it.type === 'gear' && it.slot === 'classRelic' && it.classId && it.abilityId) return `h:${it.classId}:${it.abilityId}`;
  return codexKey(it);
}
/** Record a find in the Codex; true when it's new (with a log line and any milestone it reached). */
export function noteFind(it) {
  const k = findKey(it);
  if (!k) return false;
  const r = reliquary();
  const covenant = it.type === 'gear' && it.relic === 'cov';
  const existing = r.codex[k];
  const isNew = !existing;
  const tier = covenant ? equipmentTierOf(it) : -1;
  if (existing && (!covenant || tier <= covenantCodexTier(existing))) return false;
  const before = isNew ? codexProgress().pct : 0, tabs = isNew ? openTabs() : 0;
  r.codex[k] = covenant
    ? { discoveredAt:Number(existing?.discoveredAt) || Date.now(), equipmentTier:tier }
    : Date.now();
  saveReliquary();
  const after = codexProgress();
  if (G.ui && G.ui.log) {
    G.ui.log(`${isNew ? 'New in the Codex' : `Covenant Codex improved to Tier ${tier + 1}`}: <span style="color:${itemColor(it)}">${itemName(it)}</span> <span class="dim">(${after.have}/${after.total})</span>`, '#e8d8a0');
    if (isNew) {
      for (const m of MILESTONES) if (before < m.pct && after.pct >= m.pct) G.ui.log(`<b style="color:#ffe2a0">Codex ${m.pct}%:</b> ${m.text}.`, '#ffe2a0');
      if (openTabs() > tabs) G.ui.log('A new vault opens in the Reliquary.', '#ffe2a0');
    }
  }
  if (G.player && codexMf() !== (G.player.codexMf || 0)) G.player.recompute();
  return true;
}
/** Apply current Covenant conversion odds to an eligible ordinary equipment drop. */
export function maybeAccountRelic(item, boost = 1, world = G.world) {
  // Castle Velscour's household pieces replace an eligible gear result; they
  // never add a second item or affect ordinary Covenant eligibility elsewhere.
  const household = world?.castleVelscour ? ({ gold: 'v_gold', red: 'v_red', blue: 'v_blue', green: 'v_green' }[world.castleWingColor]) : null;
  if (household && item?.type === 'gear' && chance(0.04 * Math.max(0, Number(boost) || 0))) {
    const equipmentTier = equipmentTierOf(item);
    const piece = makeCovenant(item.ilvl, { setId: household, slot: item.slot, equipmentTier,
      maxEquipmentTier: equipmentTier, depth: Number(world.depth) || item.ilvl, world });
    if (piece) return piece;
  }
  return maybeRelic(item, boost, world);
}
/** A Town Commission line finished (by any hero): may open a vault. */
export function noteLineDone() {
  const r = reliquary(), tabs = openTabs();
  r.lines++;
  saveReliquary();
  if (openTabs() > tabs && G.ui && G.ui.log) G.ui.log('A new vault opens in the Reliquary.', '#ffe2a0');
}
/** Every collectable entry for the Codex page: [{key, kind, name, slot}]. */
export function codexEntries() {
  return [
    ...Object.entries(CLASS_RELIC_ABILITIES).flatMap(([classId, abilities]) => abilities.map((ability) => ({ key:`h:${classId}:${ability.id}`, kind:'h', name:ability.name, classId, abilityId:ability.id, slot:'classRelic', effectId:classRelicEffectId(ability.id) }))),
    ...Object.values(PIECE_BY_ID).map((p) => ({ key: 'c:' + p.id, kind: 'c', name: p.name, slot: p.slot, set: p.set })),
    ...GLYPHWORDS.map((g) => ({ key: 'g:' + g.id, kind: 'g', name: g.name, slot: g.slots[0], sig: g.sig, slots: g.slots })),
    ...SIGILS.map((s, i) => ({ key: 's:' + i, kind: 's', name: s.name + ' Sigil', rank: i })),
  ];
}
/** Put an item in the first free slot of an open vault tab (gems stack). */
export function addToVault(it, tab = null) {
  const r = reliquary(), n = openTabs();
  const order = tab != null ? [tab] : [...Array(n).keys()];
  if (it.type === 'gem') for (const t of order) { const same = r.tabs[t].find((b) => b && b.type === 'gem' && b.gem === it.gem && b.tier === it.tier); if (same) { same.count = (same.count || 1) + (it.count || 1); saveReliquary(); return true; } }
  for (const t of order) {
    if (t >= n) continue;
    const i = r.tabs[t].findIndex((b) => !b);
    if (i >= 0) { r.tabs[t][i] = it; saveReliquary(); return true; }
  }
  return false;
}
