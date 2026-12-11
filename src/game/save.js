// LocalStorage persistence for heroes.
import { CLASSES } from '../data/classes.js';
import { chooseDungeonAffix, normalizeDungeonAffixIds } from '../data/dungeonaffixes.js';
import { MAX_LEVEL, MAX_DEPTH, FINAL_DEPTH, weaponRef } from '../data/depth.js';
import { rollItem, makeGem, WEAPONS, OFFHANDS, ARMORS, MATERIALS, EQUIPMENT_TIERS, SLOTS, EQUIPMENT_TIER_5, TRINKET_ART_THEME, equipmentTierOf, AFFIX_BY_STAT, affixValue, powerLevel, baseArmorAt, tierOf, itemReqStat, charEffectiveStat, armsReason, augTarget, affixScale, flatDmgValue, FLAT_DMG_K, LINE_MULT, PERK_MULT, rollLegendaryPower, LEGENDARY, GEMS, potionName } from '../data/items.js';
import { SCOPE_MUL, augPower, augmentSkillEligible, AUGMENTS, rollAugments } from '../data/rings.js';
import { EQUIPMENT_PROGRESSION_VERSION, EQUIPMENT_STAT_NORMALIZATION_VERSION, EQUIPMENT_PROGRESSION_V3_POWER_BONUS, ENCHANTER_STAT_VALUE_MULTIPLIER, PREVIOUS_POWER_BONUS, equipmentProfile, equipmentSocketCapacity } from '../data/equipment-progression.js';
import { glyphOf, COVENANT_BY_ID } from '../data/relics.js';
import { SKILLS, CLASS_SKILLS, MAX_SKILL_LEVEL } from '../data/skills.js';
import { TALENTS, isTalentLockedByChoice, isTalentPrereqMet } from '../data/talents.js';
import { drawBiome, migrateSavedEndgameRotation } from '../data/biomes.js';
import { migrateBar, BAR_SIZE } from '../data/bar.js';
import { TAB_SLOTS } from '../data/tabs.js';
import { newMacros, migrateMacros } from '../data/macros.js';
import { reliquary, saveReliquary, persistCovenantCodexMigration, acknowledgeReliquaryGoldTransfer, recoverReliquaryGoldTransfer } from './reliquary.js';
import { refundStorageMarks, campaignVictoryRecorded } from './endgame.js';
import { isLegacySanctumDepthCorruption, lastVerifiedCampaignClear, suggestedSanctumRecoveryDepth, restoreHeresyProgression } from './heresyprogression.mjs';
import { stashRaw, listRaw } from './herobackup.js';
import { jewelBoxMigrationComplete } from './jewelboxstorage.mjs';
import { setPotionCounts } from './potionpurchase.js';
import { normalizeDeathTauntHistory } from './deathtaunts.js';
import { migrateRetiredHeirloomItems } from '../data/equipment-migrations.mjs';
import { resolveEquipmentArtworkId } from '../data/equipment-artwork.mjs';
import { TOWN_REWARD_MAX_DEPTH } from './defiance.js';
import { normalizePhobosExpeditionState } from '../data/phobos-expedition.mjs';
import {
  BAG_COLS, BAG_ROWS, GEM_BAG_COLS, GEM_BAG_BASE_ROWS, JEWEL_BOX_COLS, JEWEL_BOX_BASE_ROWS,
  fixBag, fixGemBag, fixStash, fixJewelBox,
} from '../data/bag.js';

const KEY = 'velscour_saves_v1';
const ASIDE = KEY + '_unreadable_';   // + time: save data that couldn't be read, set aside before anything replaced it
let unreadable = false;   // the saves are there but don't parse; preserve them until they can be recovered
const OVERHAUL_RESET_KEY = 'velscour_campaign_overhaul_reset_v1';
const OVERHAUL_BACKUP_KEY = 'velscour_campaign_overhaul_backup_v1';
const SKILL_POINT_LEVEL_RESET = 'skillPointLevelResetV1';
const OVERHAUL_EXTRA_KEYS = ['velscour_bard_heard', 'velscour_taunts_v1'];
const WEAPON_COMPAT_BACKUP_PREFIX = KEY + '_weapon_compat_backup_v1_';
const EQUIPMENT_IDENTITY_BACKUP_PREFIX = KEY + '_equipment_identity_backup_v1_';
const EQUIPMENT_PROFILE_BACKUP_PREFIX = KEY + '_equipment_profile_backup_v2_';
const EQUIPMENT_PROGRESSION_BACKUP_PREFIX = KEY + '_equipment_progression_backup_v3_';
const EQUIPMENT_SOCKET_CAPACITY_BACKUP_PREFIX = KEY + '_equipment_socket_capacity_backup_v1_';
const COVENANT_STANDARDIZATION_BACKUP_PREFIX = KEY + '_covenant_standardization_backup_v1_';
const EQUIPMENT_ARMOR_SCALING_BACKUP_PREFIX = KEY + '_equipment_armor_scaling_backup_v1_';
const RELIQUARY_EQUIPMENT_BACKUP_KEY = 'velscour_reliquary_equipment_identity_backup_v1';
const RELIQUARY_EQUIPMENT_PROGRESSION_BACKUP_KEY = 'velscour_reliquary_equipment_progression_backup_v3';
const RELIQUARY_EQUIPMENT_SOCKET_CAPACITY_BACKUP_KEY = 'velscour_reliquary_equipment_socket_capacity_backup_v1';
const RELIQUARY_COVENANT_STANDARDIZATION_BACKUP_KEY = 'velscour_reliquary_covenant_standardization_backup_v1';
const RELIQUARY_EQUIPMENT_ARMOR_SCALING_BACKUP_KEY = 'velscour_reliquary_equipment_armor_scaling_backup_v1';
const SANCTUM_RECOVERY_BACKUP_PREFIX = KEY + '_sanctum_recovery_backup_v1_';
const RANGER_ACT2_REPAIR_BACKUP_PREFIX = KEY + '_sanctum_ranger_act2_backup_v1_';
const RANGER_ACT2_REPAIR_DONE = 'sanctumRangerAct2RestoreV1';
const RANGER_ACT2_REPAIR_PENDING = 'sanctumRangerAct2RestorePendingV1';
let overhaulResetChecked = false;

function isAffectedRangerSanctumSave(c) {
  return c?.classId === 'ranger'
    && Number(c.level) === 56
    && Number(c.depth) === FINAL_DEPTH + 1
    && Number(c.deepest) >= FINAL_DEPTH
    && !!c.cleared?.[FINAL_DEPTH]
    && !c[RANGER_ACT2_REPAIR_DONE];
}

/** Keep an exact character-only copy before the specifically authorized Ranger repair. */
function backupRangerAct2Repair(c) {
  if (!c?.id) return false;
  const key = RANGER_ACT2_REPAIR_BACKUP_PREFIX + encodeURIComponent(c.id);
  try {
    const prior = JSON.parse(localStorage.getItem(key) || 'null');
    if (prior?.version === 1 && prior.characterId === c.id && prior.character?.id === c.id) return true;
    const backup = { version: 1, characterId: c.id, characterName: c.name || '', savedAt: Date.now(), character: JSON.parse(JSON.stringify(c)) };
    localStorage.setItem(key, JSON.stringify(backup));
    const verified = JSON.parse(localStorage.getItem(key) || 'null');
    return verified?.version === 1 && verified.characterId === c.id && verified.character?.id === c.id
      && verified.character.depth === c.depth && verified.character.level === c.level;
  } catch (error) {
    console.warn('The Ranger campaign repair was not applied because its original character save could not be backed up and verified.', error);
    return false;
  }
}

function applyRangerAct2Progression(c) {
  // Keep earlier valid progress, mark the Act I finale complete, and remove all
  // later per-character campaign clears that the false Depth 100 completion implied.
  const priorClears = c.cleared && typeof c.cleared === 'object' && !Array.isArray(c.cleared) ? c.cleared : {};
  c.cleared = Object.fromEntries(Object.entries(priorClears)
    .filter(([depth, cleared]) => Number.isInteger(Number(depth)) && Number(depth) > 0 && Number(depth) < 25 && !!cleared));
  c.cleared[25] = true;
  c.depth = 26;
  c.deepest = 25;
  // This exact, previously authorized one-time recovery addresses the false
  // Depth 100 clear too. The normal save migration may already have copied
  // that corrupted boundary into this character's explicit Endgame field.
  // The complete pre-repair character was backed up before migration began.
  delete c.endgameHighestUnlockedDepth;
  c.biomeBag = [];
  c.nextBiome = drawBiome(c, 26);
  c.lastTown = 'act2';
  c.visitedAct2Town = true;
  c.act2AutoTravelDone = true;
  c.visitedAct3Town = false;
  c.act3AutoTravelDone = false;
  c.visitedAct4Town = false;
  c.act4AutoTravelDone = false;
  c.greedAffixPreview = null;
  c.dungeonAffixes = [];
  c.nextAffixes = [];
  c[RANGER_ACT2_REPAIR_PENDING] = false;
  c[RANGER_ACT2_REPAIR_DONE] = 1;
}

/** Review for the exact Level 56 Ranger affected by the Sanctum depth bug. */
export function rangerAct2RepairReview(character) {
  const needsReview = !!character?.[RANGER_ACT2_REPAIR_PENDING] || isAffectedRangerSanctumSave(character);
  return { available: needsReview && !character?.[RANGER_ACT2_REPAIR_DONE], targetDepth: 26, characterId: character?.id || null };
}

/** Character-specific confirmation path used only if more than one save matches the exact signature. */
export function repairRangerAct2Progression(character) {
  const review = rangerAct2RepairReview(character);
  if (!review.available || !backupRangerAct2Repair(character)) return false;
  applyRangerAct2Progression(character);
  return true;
}

function prepareAffectedRangerRepair(c) {
  if (!isAffectedRangerSanctumSave(c)) return { auto: false, ambiguous: false };
  // The signature identifies a possible historical incident, not a specific
  // person: a legitimate Level 56 Ranger could also have reached Depth 101.
  // Preserve the exact record and require the character-specific confirmation
  // screen instead of silently reducing campaign progression on load.
  const backedUp = backupRangerAct2Repair(c); // before ordinary migration mutates any fields
  return { auto: false, ambiguous: true, backedUp };
}

/** Verify an exact character snapshot before adding persistent equipment identity metadata. */
function backupEquipmentIdentityMigration(c) {
  if (!c?.id) return false;
  const backupKey = EQUIPMENT_IDENTITY_BACKUP_PREFIX + encodeURIComponent(c.id);
  try {
    let backup = JSON.parse(localStorage.getItem(backupKey) || 'null');
    if (!backup || backup.version !== 1 || backup.characterId !== c.id || backup.character?.id !== c.id) {
      backup = { version: 1, characterId: c.id, characterName: c.name || '', savedAt: Date.now(), character: JSON.parse(JSON.stringify(c)) };
      localStorage.setItem(backupKey, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(backupKey) || 'null');
    }
    return backup?.version === 1 && backup.characterId === c.id && backup.character?.id === c.id;
  } catch (error) {
    console.warn('Equipment appearance migration was skipped because the original character save could not be backed up and verified.', error);
    return false;
  }
}

/** Exact one-time snapshot before the finalized equipment budget migration. */
function backupEquipmentProgressionMigration(c) {
  if (!c?.id) return false;
  const backupKey = EQUIPMENT_PROGRESSION_BACKUP_PREFIX + encodeURIComponent(c.id);
  try {
    let backup = JSON.parse(localStorage.getItem(backupKey) || 'null');
    if (!backup || backup.version !== EQUIPMENT_PROGRESSION_VERSION || backup.characterId !== c.id || backup.character?.id !== c.id) {
      backup = { version:EQUIPMENT_PROGRESSION_VERSION, characterId:c.id, characterName:c.name || '', savedAt:Date.now(), character:JSON.parse(JSON.stringify(c)) };
      localStorage.setItem(backupKey, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(backupKey) || 'null');
    }
    return backup?.version === EQUIPMENT_PROGRESSION_VERSION && backup.characterId === c.id && backup.character?.id === c.id;
  } catch (error) {
    console.warn('Equipment progression migration was skipped because its original character save could not be backed up and verified.', error);
    return false;
  }
}

/** Move newly incompatible equipped weapons without changing the saved item object. */
function migrateClassWeaponEquipment(c) {
  if (c.classWeaponRestrictionsV1) return;
  const displaced = ['weapon', 'offhand']
    .filter((slot) => c.equip?.[slot] && armsReason(c.classId, c.equip[slot], slot))
    .map((slot) => ({ slot, item: c.equip[slot] }));
  if (!displaced.length) { c.classWeaponRestrictionsV1 = 1; return; }

  // Keep a small exact backup before moving anything. The character save itself
  // is also rewritten atomically, so the original saved record remains intact
  // until the migrated record is successfully written.
  const signature = displaced.map(({ slot, item }) => `${slot}-${item.uid || `${item.base}-${item.ilvl}-${item.rarity}`}`).join('_');
  const backupKey = WEAPON_COMPAT_BACKUP_PREFIX + String(c.id || 'unknown') + '_' + encodeURIComponent(signature);
  let backupReady = false;
  try {
    let backup = null;
    const existing = localStorage.getItem(backupKey);
    if (existing) backup = JSON.parse(existing);
    if (!backup || backup.version !== 1 || backup.characterId !== c.id || !Array.isArray(backup.items)) {
      backup = { version: 1, characterId: c.id, characterName: c.name || '', savedAt: Date.now(), items: displaced.map(({ slot, item }) => ({ slot, item })) };
      localStorage.setItem(backupKey, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(backupKey) || 'null');
    }
    const backupUids = new Set((backup?.items || []).map((entry) => entry?.item?.uid).filter(Boolean));
    backupReady = !!backup && backup.version === 1 && backup.characterId === c.id && !displaced.some(({ item }) => item.uid && !backupUids.has(item.uid));
  } catch (error) {
    console.warn('Could not create the optional class weapon recovery copy; the original character save remains untouched until its migrated replacement is written.', error);
  }
  if (!backupReady) console.warn('Class weapon migration is proceeding with the atomic character-save copy as its recovery point.');

  for (const { slot, item } of displaced) {
    const free = c.bag.findIndex((entry) => !entry);
    if (free >= 0) c.bag[free] = item;
    else c.stash.push(item); // Stash renders all occupied rows, including safe migration overflow.
    c.equip[slot] = null;
  }
  c.classWeaponRestrictionsV1 = 1;
}

/** One-time campaign migration: snapshot gameplay progress, then clear it without touching player preferences. */
export function applyCampaignOverhaulReset() {
  if (overhaulResetChecked) return true;
  overhaulResetChecked = true;
  try {
    if (localStorage.getItem(OVERHAUL_RESET_KEY) === '1') return true;
    const saves = localStorage.getItem(KEY);
    const endgame = localStorage.getItem('velscour_endgame_v1');
    const reliquary = localStorage.getItem('velscour_reliquary_v1');
    const extras = Object.fromEntries(OVERHAUL_EXTRA_KEYS.map((key) => [key, localStorage.getItem(key)]));
    const priorBackup = localStorage.getItem(OVERHAUL_BACKUP_KEY);
    if (priorBackup === null) {
      localStorage.setItem(OVERHAUL_BACKUP_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), saves, endgame, reliquary, extras }));
    } else {
      const parsedBackup = JSON.parse(priorBackup);
      if (!parsedBackup || parsedBackup.version !== 1) throw new Error('Existing campaign backup is not valid; keeping current saves untouched.');
    }
    // A pending marker makes the reset recoverable if the browser exits during these localStorage writes.
    localStorage.setItem(OVERHAUL_RESET_KEY, 'pending');
    localStorage.setItem(KEY, '[]');
    localStorage.removeItem('velscour_endgame_v1');
    localStorage.removeItem('velscour_reliquary_v1');
    for (const key of OVERHAUL_EXTRA_KEYS) localStorage.removeItem(key);
    localStorage.setItem(OVERHAUL_RESET_KEY, '1');
    memo = null;
    if (typeof dispatchEvent === 'function') dispatchEvent(new CustomEvent('velscour-overhaul-reset-complete'));
    return true;
  } catch (error) {
    // Restore the saved snapshot if any of the clearing writes failed partway through.
    try {
      const backup = JSON.parse(localStorage.getItem(OVERHAUL_BACKUP_KEY) || 'null');
      if (backup?.version === 1) {
        const snapshot = [[KEY, backup.saves], ['velscour_endgame_v1', backup.endgame], ['velscour_reliquary_v1', backup.reliquary], ...OVERHAUL_EXTRA_KEYS.map((key) => [key, backup.extras?.[key] ?? null])];
        for (const [key, value] of snapshot) {
          if (value === null || value === undefined) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        }
      }
      localStorage.removeItem(OVERHAUL_RESET_KEY);
    } catch (restoreError) { console.error('The campaign reset failed and automatic rollback could not finish; the backup remains available.', restoreError); }
    // Never destroy old progress unless a recoverable copy and reset marker can both be written.
    overhaulResetChecked = false;
    console.error('Campaign reset was not applied because a safe backup could not be created.', error);
    if (typeof dispatchEvent === 'function') dispatchEvent(new CustomEvent('velscour-overhaul-reset-blocked'));
    return false;
  }
}

export function campaignOverhaulBackup() {
  try { return JSON.parse(localStorage.getItem(OVERHAUL_BACKUP_KEY) || 'null'); } catch (_) { return null; }
}

/** Snapshot a complete character record before changing progression during a Sanctum recovery. */
function backupSanctumRecovery(c) {
  if (!c?.id) return false;
  const key = SANCTUM_RECOVERY_BACKUP_PREFIX + encodeURIComponent(c.id);
  try {
    const prior = JSON.parse(localStorage.getItem(key) || 'null');
    if (prior?.version === 1 && prior.characterId === c.id && prior.character) return true;
    const backup = { version: 1, characterId: c.id, characterName: c.name || '', savedAt: Date.now(), character: JSON.parse(JSON.stringify(c)) };
    localStorage.setItem(key, JSON.stringify(backup));
    const check = JSON.parse(localStorage.getItem(key) || 'null');
    return check?.version === 1 && check.characterId === c.id && check.character?.id === c.id;
  } catch (error) {
    console.warn('Sanctum progression recovery was not applied because its character backup could not be verified.', error);
    return false;
  }
}

/** A character at the artificial Sanctum depth can be ambiguous if another hero unlocked Endgame. */
export function sanctumRecoveryReview(character) {
  if (!isLegacySanctumDepthCorruption(character)) return { available: false };
  const verifiedClear = lastVerifiedCampaignClear(character);
  return {
    available: true,
    suggestedDepth: verifiedClear > 0 ? suggestedSanctumRecoveryDepth(character) : null,
    minimumDepth: Math.min(FINAL_DEPTH, verifiedClear + 1),
    maximumDepth: FINAL_DEPTH,
    verifiedClear,
    accountCampaignVictory: campaignVictoryRecorded(),
  };
}

/** User-confirmed, character-only repair for ambiguous legacy saves. */
export function repairSanctumCampaignDepth(character, depth, { removeDepth100Clear = false } = {}) {
  const review = sanctumRecoveryReview(character);
  const target = Math.floor(Number(depth));
  if (!review.available || !Number.isInteger(target) || target < review.minimumDepth || target > review.maximumDepth) return false;
  if (character.sanctumProgressionRepairV1) return false;
  if (!backupSanctumRecovery(character)) return false;
  character.depth = target;
  character.deepest = review.verifiedClear;
  if (removeDepth100Clear) delete character.cleared[FINAL_DEPTH];
  character.sanctumProgressionRepairV1 = 1;
  return true;
}

function readAll() {
  let list;
  const raw = localStorage.getItem(KEY);
  try { list = JSON.parse(raw || '[]'); } catch (e) { unreadable = true; return []; }
  unreadable = !Array.isArray(list);
  return unreadable ? [] : list;
}
/** False when this device's saves exist but can't be read. */
export function savesReadable() { readAll(); return !unreadable; }
function writeAll(list) {   // callers have just run readAll(), so `unreadable` is current
  if (unreadable && !setAside()) return false;   // never write over saves that couldn't be read until they're copied
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) {
    console.warn('Save failed', e);
    if (unreadable && asideKey) moveAside();   // the copy took the room: move it to IndexedDB, the next save fits
    return false;
  }
}
// Unreadable saves are copied aside (localStorage, or IndexedDB when that's full) before the first write replaces
// them; until a copy exists every write is refused. Settings > Hero backups lists them for download.
let asideDone = null, asidePending = null, asideKey = null;
function setAside() {
  const raw = localStorage.getItem(KEY);
  if (raw === null || raw === asideDone) return true;
  try { const k = ASIDE + Date.now(); localStorage.setItem(k, raw); asideDone = raw; asideKey = k; return true; } catch (e) { /* no room: IndexedDB */ }
  if (!asidePending) asidePending = stashRaw(raw).then(() => { asideDone = raw; }, (e) => { console.warn('Could not set the unreadable saves aside', e); saveBlocked(); }).finally(() => { asidePending = null; });
  saveBlocked();
  return false;
}
function moveAside() {
  const k = asideKey, raw = k && localStorage.getItem(k);
  asideKey = null;
  if (raw !== null && raw !== undefined) stashRaw(raw).then(() => localStorage.removeItem(k), (e) => console.warn(e));   // removed only once IndexedDB holds it
}
let blockedOnce = false;
function saveBlocked() {
  if (blockedOnce || typeof dispatchEvent !== 'function') return;
  blockedOnce = true;
  dispatchEvent(new CustomEvent('velscour-save-blocked'));
}
/** Unreadable save data that was set aside: [{ at, text }], newest first. */
export async function unreadableSaves() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(ASIDE)) out.push({ at: Number(k.slice(ASIDE.length)) || 0, text: localStorage.getItem(k) });
  }
  try { out.push(...(await listRaw()).map((r) => ({ at: r.at, text: r.text }))); } catch (e) { /* no IndexedDB */ }
  return out.sort((a, b) => b.at - a.at);
}

export function listSaves() {
  if (!applyCampaignOverhaulReset()) return [];
  const saves = readAll();
  let changed = false;
  for (const character of saves) if (migrateRetiredHeirloomItems(character)) changed = true;
  if (changed && !unreadable) writeAll(saves);
  return saves.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
}
// The autosave (every 30 s) used to parse and re-encode every hero on the device to change one: with full stashes on
// all classes that was 1.5 MB of JSON and a 100-200 ms freeze on a phone. What this tab last wrote is kept as one JSON
// text per hero; while the stored data is still exactly that, only the hero being saved is encoded again.
let memo = null;   // { raw, parts: Map(id -> JSON) }
export function writeSave(char) {
  if (!applyCampaignOverhaulReset()) return false;
  char.lastPlayed = Date.now();
  const raw = localStorage.getItem(KEY);
  let ok;
  if (memo && raw === memo.raw) {
    const parts = new Map(memo.parts);
    parts.delete(char.id); parts.set(char.id, JSON.stringify(char));   // (to the end, as filter + push did)
    const out = '[' + [...parts.values()].join(',') + ']';
    try { localStorage.setItem(KEY, out); ok = true; memo = { raw: out, parts }; } catch (e) { console.warn('Save failed', e); ok = false; memo = null; }
  } else {
    const list = readAll().filter((c) => c.id !== char.id);
    list.push(char);
    ok = writeAll(list);
    memo = ok && !unreadable ? remember(list) : null;
  }
  if (ok) acknowledgeReliquaryGoldTransfer(char);
  return ok;
}
function remember(list) {
  const parts = new Map(list.map((c) => [c.id, JSON.stringify(c)]));
  const raw = '[' + [...parts.values()].join(',') + ']';
  return raw === localStorage.getItem(KEY) ? { raw, parts } : null;
}
export function deleteSave(id) {
  if (!applyCampaignOverhaulReset()) return false;
  const list = readAll(), gone = list.find((c) => c.id === id);
  writeAll(list.filter((c) => c.id !== id));
}
/** One hero per class: classId -> that class's most recently played hero. (Older saves may hold several heroes of a
 * class; the newest one is the class's hero, and deleting it deletes them all.) */
export function heroesByClass() {
  const out = {};
  for (const c of listSaves()) if (!out[c.classId]) out[c.classId] = c;
  return out;
}
export function deleteClassSaves(classId) {
  if (!applyCampaignOverhaulReset()) return false;
  const list = readAll();
  writeAll(list.filter((c) => c.classId !== classId));
}
/** Every save of a class (old saves may hold several). */
export function classSaves(classId) { if (!applyCampaignOverhaulReset()) return []; return readAll().filter((c) => c.classId === classId); }
export function newCharData(classId, name) {
  const C = CLASSES[classId];
  const c = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    version: 1, rebalancedV1: true, storageMarkRefundV1: true, name, classId, level: 1, xp: 0,
    deathTaunts: { v: 1, used: [], recent: [], decks: {} },
    attrs: { ...C.base }, statPoints: 0, skillPoints: 1, talentPoints: 0,
    skills: {}, talents: {}, granted: {}, skillTutorialSeen: false, skillRespecV1: true, skillRespecV2: true, [SKILL_POINT_LEVEL_RESET]: true, bar: Array(BAR_SIZE).fill(null),
    equip: Object.fromEntries(SLOTS.map((slot) => [slot, null])),
    equipmentRecovery: [], equipmentOverhaulV1: true, equipmentOverhaulV2: true, equipmentIdentityMigrationV1: true, equipmentProgressionV3: EQUIPMENT_PROGRESSION_VERSION, equipmentSocketCapacityV1:1, covenantStandardStatsV1:1, equipmentArmorScalingV1:1,
    vanity: { head: null, body: null, weapon: null, offhand: null }, hideHelm: false,
    macros: newMacros(), // game/macros.js
    mastery: {}, rage: 0, hearth: 1, townSeed: (Math.random() * 1e9) | 0,
    bag: Array(BAG_COLS * BAG_ROWS).fill(null), // more rows are bought in the inventory (data/bag.js)
    gemBag: Array(GEM_BAG_COLS * GEM_BAG_BASE_ROWS).fill(null), // dedicated carrier for gems & runes
    stash: Array(300).fill(null),
    jewelBox: [], // the Jewel Box is account-wide; retained only as a legacy migration field
    tabs: Array(TAB_SLOTS).fill(null), tabAt: 0, // the Bard's Tabs: locked Music Sheets he plays (data/tabs.js)
    gold: 150, potions: { hp: 6, mp: 4, rejuv: 1, fury: 1 },
    depth: 1, deepest: 0, nextBiome: 'catacombs', biomeBag: [], cleared: {}, visitedAct2Town: false, act2AutoTravelDone: false, visitedAct4Town: false, act4AutoTravelDone: false, lastTown: 'act1', dungeonAffixes: [], nextAffixes: [], greedLevel: 0, greed: 0, greedSystemV1: true, greedAffixPreview: null, greedAffixPreviews: {}, greedPortalDestinations: {}, overworldMisses: 0, overworldLastVisit: null, seaOfSandRuns: {}, darkForestRuns: {}, wandererBounties: {}, npcEncounterDepths: {}, treasureImpDepths: [], treasureImpGuaranteedAreas: [], treasureImpRandomAreas: [], treasureImpGuaranteedPending: {}, treasureImpRandomCheckedAreas: [], treasureImpRandomPending: {}, treasureImpTutorialShown: false, townVictoryFireworksPending: false, townVictoryFireworksDone: false, breach: { best: 0, cleared: {}, campaignCleared: {}, activeCampaign: null },
    heresy: { on: [] }, heresyEncounterContext: null, rifts: { open: 1, best: 0, cleared: {}, bestTime: {}, runs: 0, fails: 0, deaths: 0 }, keys: 0, phobosExpedition: { bestDepth: 0, runs: 0, clears: 0, totalKills: 0, totalGold: 0, active: null }, unbound: { wins: 0, best: 0 }, unboundExploration: { depth: 1, deepest: 1, cleared: {} }, sigilDropLevels: [], experienceMarks: { earned: 0, xp: 0 }, experienceMarksAccountMigrationV2: true, infernalMarkReconciliationV1: true, // new heroes use current account-wide rules without a retroactive award
    kills: 0, deaths: 0, created: Date.now(), lastPlayed: Date.now(), tips: {}, critterTutorialSeen: false, critterArrowEncounters: 0, wdmg: 1,
  };
  c.equip.weapon = rollItem(1, { slot: 'weapon', base: C.weapon, equipmentTier: 0 });
  c.equip.weapon.affixes = c.equip.weapon.affixes.filter((a) => a.implicit);
  if (C.offhand) { c.equip.offhand = rollItem(1, { slot: 'offhand', base: C.offhand, equipmentTier: 0 }); }
  else if (classId === 'rogue') {
    c.equip.offhand = rollItem(1, { slot: 'weapon', base: 'dagger', equipmentTier: 0 });
    c.equip.offhand.affixes = c.equip.offhand.affixes.filter((a) => a.implicit);
  }
  c.equip.body = rollItem(1, { slot: 'body', equipmentTier: 0 });
  c.equip.body.affixes = [];
  if (['monk', 'rogue', 'ninja'].includes(classId)) c.equip.body.look = [1, 0, -1, 2];
  c.equip.weapon.sockets = 1;
  c.nextBiome = drawBiome(c, 1); // the first descent is a random biome too
  return c;
}

function migrateLegacyGearItem(it) {
  if (!it || it.type !== 'gear') return;
  const convertedLegacyLevel = it.ilvl > 30;
  if (convertedLegacyLevel) {
    it.ilvl = it.ilvl <= 260
      ? Math.round(30 + 70 * ((it.ilvl - 30) / 230))
      : Math.min(120, 100 + Math.floor((it.ilvl - 260) / 100));
  }
  it.ilvl = Math.max(1, Math.round(it.ilvl || 1));
  const savedTier = Number(it.tier);
  // Current gear can carry a material tier independent of its item level. Keep
  // valid stored tiers (including chest-weighted rewards); only convert legacy
  // item-level formats or repair missing/out-of-range tier values.
  it.tier = !convertedLegacyLevel && Number.isInteger(savedTier) && savedTier >= 0 && savedTier < MATERIALS.length
    ? savedTier : tierOf(it.ilvl);
  it.req = Math.min(it.ilvl, MAX_LEVEL);
  // Tier 1–20 is authoritative. `rarity` remains a synchronized compatibility
  // field for existing saves and imports from older game builds.
  const savedEquipmentTier = Number(it.equipmentTier ?? it.rarity);
  it.equipmentTier = Number.isInteger(savedEquipmentTier) ? Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, savedEquipmentTier)) : 0;
  it.rarity = it.equipmentTier;
  const rar = it.equipmentTier;
  const pl = powerLevel(it.ilvl, rar);
  if (it.slot === 'weapon') {
    const W = WEAPONS[it.base] || WEAPONS.sword;
    const avg = (6 + pl * 1.8 + 0.022 * pl * pl) * W.dmg;
    const maxAllowed = Math.max(2, Math.round(avg * 1.2));
    if (!Array.isArray(it.dmg) || it.dmg[1] > maxAllowed * 1.25) {
      it.dmg = [Math.max(1, Math.round(avg * 0.8)), maxAllowed];
    }
  } else if (it.slot === 'offhand' || ARMORS[it.slot]) {
    const mult = it.slot === 'offhand' ? (OFFHANDS[it.base] || OFFHANDS.shield).armor : ARMORS[it.slot].armor;
    const baseArm = (8 + pl * 2.4 + 0.025 * pl * pl) * mult;
    if (typeof it.armor === 'number' && it.armor > Math.round(baseArm * 1.25)) {
      it.armor = Math.max(1, Math.round(baseArm));
    }
  }
  for (const a of it.affixes || []) {
    if (!a || a.implicit) continue;
    const def = AFFIX_BY_STAT[a.s];
    if (!def || def.sc === 0) continue;
    const cap = it.relic ? affixValue(def, it.ilvl, 5, 1) * 1.8 : affixValue(def, it.ilvl, rar, 1);
    if (a.v > cap) a.v = cap >= 10 ? Math.round(cap) : Math.round(cap * 10) / 10;
  }
  if (it.slot === 'ring' && Array.isArray(it.aug)) {
    for (const a of it.aug) {
      if (!a) continue;
      if (a.id === 'multiply') { a.pow = 1; continue; }
      const scope = a.sk ? SCOPE_MUL.skill : a.kind ? SCOPE_MUL.kind : SCOPE_MUL.all;
      const maxPow = Math.round(augPower(pl) * scope * 1.15 * 100) / 100;
      if (a.pow > maxPow) a.pow = maxPow;
    }
  }
  const reqStat = itemReqStat(it);
  if (reqStat) it.reqStat = reqStat;
  else delete it.reqStat;
}

function migrateToLv100Rebalance(c) {
  if (c.rebalancedV1) return;
  const oldLevel = Math.max(1, Math.floor(Number(c.level) || 1));
  if (oldLevel > MAX_LEVEL) {
    c.level = MAX_LEVEL;
    c.xp = 0;
    const C = CLASSES[c.classId];
    if (C && c.attrs) {
      const maxPts = (MAX_LEVEL - 1) * 5;
      const keys = ['str', 'dex', 'vit', 'int'];
      const diffs = keys.map((k) => Math.max(0, (c.attrs[k] || 0) - C.base[k]));
      const spent = diffs.reduce((a, b) => a + b, 0);
      const unspent = Math.max(0, c.statPoints || 0);
      const total = spent + unspent;
      if (total > maxPts) {
        const scale = spent > 0 ? Math.min(1, maxPts / total) : 0;
        let newSpent = 0;
        keys.forEach((k, idx) => {
          const add = Math.floor(diffs[idx] * scale);
          c.attrs[k] = C.base[k] + add;
          newSpent += add;
        });
        c.statPoints = Math.max(0, maxPts - newSpent);
      }
    }
    let excessSkills = oldLevel - MAX_LEVEL;
    const takeUnspent = Math.min(Math.max(0, c.skillPoints || 0), excessSkills);
    c.skillPoints = Math.max(0, (c.skillPoints || 0) - takeUnspent);
    excessSkills -= takeUnspent;
    if (excessSkills > 0 && c.skills) {
      const ids = Object.keys(c.skills);
      while (excessSkills > 0) {
        let trimmed = false;
        ids.sort((a, b) => (c.skills[b] || 0) - (c.skills[a] || 0));
        for (const id of ids) {
          const minKeep = c.granted && c.granted[id] ? 1 : 1;
          if ((c.skills[id] || 0) > minKeep) {
            c.skills[id]--;
            excessSkills--;
            trimmed = true;
            if (excessSkills <= 0) break;
          }
        }
        if (!trimmed) break;
      }
    }
  }
  const allItems = [
    ...Object.values(c.equip || {}),
    ...Object.values(c.vanity || {}),
    ...(c.bag || []),
    ...(c.stash || []),
  ];
  for (const it of allItems) migrateLegacyGearItem(it);
  // Ensure already-equipped weapon/offhand remain wearable on migrated saves
  for (const slot of ['weapon', 'offhand']) {
    const eq = c.equip && c.equip[slot];
    if (eq && eq.reqStat) {
      const have = charEffectiveStat(c, eq.reqStat.stat, slot);
      if (have < eq.reqStat.val) eq.reqStat.val = have;
    }
  }
  c.rebalancedV1 = true;
}

/** Every gear item anywhere in a character save (worn, bag, stash, vanity, nested containers). */
function eachGear(o, fn, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 6) return;
  if (o.type === 'gear') fn(o);
  for (const k in o) if (o[k] && typeof o[k] === 'object') eachGear(o[k], fn, depth + 1);
}

function normalizeSkillAugment(item, classId) {
  if (!Array.isArray(item?.aug) || !item.aug.length) return false;
  if (item.slot !== 'ring' && item.slot !== 'necklace') { item.aug = []; return true; }
  const prior = item.aug[0], id = prior?.id;
  if (!AUGMENTS[id]) { item.aug = []; return true; }
  const classSkills = CLASS_SKILLS[classId] || Object.values(CLASS_SKILLS).flat();
  const valid = (skill) => augmentSkillEligible(id, skill);
  let skill = SKILLS[prior.sk];
  const broadScope = !prior.sk;
  if (!valid(skill)) skill = null;
  if (!skill) {
    let candidates = classSkills.filter(valid);
    if (prior.kind) {
      const matchingKind = candidates.filter((candidate) => candidate.kind === prior.kind);
      if (matchingKind.length) candidates = matchingKind;
    }
    candidates.sort((a, b) => a.id.localeCompare(b.id));
    if (!candidates.length) { item.aug = []; return true; }
    const seed = String(item.uid || `${item.slot}:${item.base || item.baseName || ''}:${id}`);
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    skill = candidates[(hash >>> 0) % candidates.length];
  }
  const power = id === 'multiply' ? 1 : Math.max(0.1, Number(prior.pow) || 1)
    * (broadScope ? SCOPE_MUL.skill / (prior.kind ? SCOPE_MUL.kind : SCOPE_MUL.all) : 1);
  const normalized = { id, sk: skill.id, pow: Math.round(power * 100) / 100 };
  const changed = prior.sk !== normalized.sk || prior.kind !== undefined || prior.all !== undefined || prior.pow !== normalized.pow || item.aug.length !== 1;
  item.aug = [normalized];
  if (changed && (item.slot === 'ring' || item.slot === 'necklace') && item.rname && !item.uname) {
    item.rname = `${AUGMENTS[id].word} ${item.baseName} of ${augTarget(normalized)}`;
  }
  return changed;
}

function migrateCharacterSkillAugments(character) {
  if (character.skillSpecificEquipmentAugmentsV1) return 0;
  let changed = 0;
  eachGear(character, (item) => { if (normalizeSkillAugment(item, character.classId || item.artCls || null)) changed++; });
  character.skillSpecificEquipmentAugmentsV1 = 1;
  return changed;
}

function migrateReliquarySkillAugments(character) {
  const vault = reliquary();
  if (vault.skillSpecificEquipmentAugmentsV1) return 0;
  let raw;
  try { raw = localStorage.getItem('velscour_reliquary_v1'); } catch { return 0; }
  const backupKey = 'velscour_equipment_skill_augments_backup_v1';
  let working;
  try {
    if (raw) {
      const backup = { version: 1, raw };
      localStorage.setItem(backupKey, JSON.stringify(backup));
      if (JSON.parse(localStorage.getItem(backupKey) || 'null')?.raw !== raw) return 0;
    }
    working = JSON.parse(JSON.stringify(vault.tabs || []));
  } catch { return 0; }
  let changed = 0;
  eachGear(working, (item) => { if (normalizeSkillAugment(item, item.classId || item.artCls || character.classId || null)) changed++; });
  const original = vault.tabs;
  vault.tabs = working;
  vault.skillSpecificEquipmentAugmentsV1 = 1;
  if (!saveReliquary()) { vault.tabs = original; delete vault.skillSpecificEquipmentAugmentsV1; return 0; }
  let written;
  try { written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null'); } catch { written = null; }
  if (written?.skillSpecificEquipmentAugmentsV1 !== 1) { vault.tabs = original; delete vault.skillSpecificEquipmentAugmentsV1; return 0; }
  return changed;
}

function stableEquipmentArtId(item, fallbackClass = 'universal') {
  if (item.artId) return item.artId;
  const classTheme = item.artCls || fallbackClass || 'universal';
  const variation = String(item.uid || `${item.slot}:${item.base || item.baseName || 'gear'}:${item.ilvl || 1}`)
    .replace(/[^a-zA-Z0-9_-]/g, '').slice(-24) || 'legacy';
  return item.art ? `class:${classTheme}:${item.art}` : `equipment:${item.slot}:${classTheme}:legacy-${variation}`;
}

const ORDINARY_EQUIPMENT_SLOTS = new Set(['weapon','offhand','head','shoulders','body','bracers','hands','belt','legs','feet','cloak','necklace','ring','trinket']);
function isProtectedEquipment(item) {
  return !!(item?.relic || item?.cset || item?.setId || glyphOf(item));
}

function storeRecoveredVaultGem(vault, character, gem) {
  for (const tab of vault?.tabs || []) {
    const same = tab.find((entry) => entry && entry.type === 'gem' && entry.gem === gem.gem && entry.tier === gem.tier);
    if (same) { same.count = (Number(same.count) || 1) + (Number(gem.count) || 1); return; }
  }
  for (const tab of vault?.tabs || []) {
    const free = tab.findIndex((entry) => !entry);
    if (free >= 0) { tab[free] = gem; return; }
  }
  // A full shared vault cannot discard displaced socket contents. Keep them in
  // the existing protected character recovery tray instead.
  if (!Array.isArray(character.equipmentRecovery)) character.equipmentRecovery = [];
  character.equipmentRecovery.push(gem);
}

function recoveredSocketable(value) {
  if (!value || typeof value !== 'object') return null;
  // Socket contents are stored compactly as {gem,tier}; materialize them as
  // ordinary Gem Bag items without losing any future socket metadata.
  if (typeof value.gem === 'string' && GEMS[value.gem]) {
    return { ...makeGem(value.gem, value.tier), ...value, type:'gem', count:Math.max(1, Math.floor(Number(value.count) || 1)) };
  }
  // Unknown socketable records are preserved verbatim in protected recovery.
  return { ...value };
}

function recoverSocketContents(item, character, summary, vault = null) {
  if (!Array.isArray(item.gems)) item.gems = [];
  if (!Array.isArray(character.gemBag)) character.gemBag = Array(GEM_BAG_COLS * GEM_BAG_BASE_ROWS).fill(null);
  const capacity = Math.max(0, Math.floor(Number(item.sockets) || 0));
  const displaced = item.gems.splice(capacity);
  for (const original of displaced) {
    if (!original || typeof original !== 'object') continue;
    const socketable = recoveredSocketable(original);
    if (!socketable) continue;
    const isGem = socketable.type === 'gem' && !!GEMS[socketable.gem];
    if (isGem && vault) storeRecoveredVaultGem(vault, character, socketable);
    else if (isGem) {
      const free = character.gemBag.findIndex((entry) => !entry);
      if (free >= 0) character.gemBag[free] = socketable;
      else {
        if (!Array.isArray(character.equipmentRecovery)) character.equipmentRecovery = [];
        character.equipmentRecovery.push(socketable);
      }
    } else {
      if (!Array.isArray(character.equipmentRecovery)) character.equipmentRecovery = [];
      character.equipmentRecovery.push(socketable);
    }
    const recoveredCount = Math.max(1, Number(socketable.count) || 1);
    if (isGem) {
      summary.recoveredGems += recoveredCount;
      if (GEMS[socketable.gem]?.sigil) summary.recoveredSigils += recoveredCount;
    }
  }
  return displaced.length > 0;
}

function normalizeEquipmentSocketCapacity(item, character, summary, vault = null) {
  if (!item || item.type !== 'gear' || !ORDINARY_EQUIPMENT_SLOTS.has(item.slot)) return false;
  let changed = false;
  const maxSockets = equipmentSocketCapacity(item.slot, equipmentTierOf(item));
  const oldSockets = Math.max(0, Math.floor(Number(item.sockets) || 0));
  const newSockets = Math.min(oldSockets, maxSockets);
  if (newSockets !== oldSockets || Number(item.sockets) !== newSockets) { item.sockets = newSockets; changed = true; }
  if (!Number.isFinite(Number(item.maxSockets)) || Number(item.maxSockets) !== maxSockets) {
    item.maxSockets = maxSockets;
    changed = true;
  }
  if (recoverSocketContents(item, character || {}, summary, vault)) changed = true;
  if (changed) {
    summary.socketCapacityChanges++;
  }
  return changed;
}

function deterministicEquipmentRoll(item, run) {
  const previousRandom = Math.random;
  let seed = 2166136261;
  const text = `${item.uid || ''}|${item.slot}|${item.equipmentTier ?? item.rarity}|${item.ilvl}|${item.base || ''}`;
  for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619) >>> 0;
  Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
  try { return run(); } finally { Math.random = previousRandom; }
}

function legacyRollForAffix(item, line, tier, sourcePowerBonus = PREVIOUS_POWER_BONUS) {
  const definition = AFFIX_BY_STAT[line?.s];
  if (!definition || definition.sc === 0) return null;
  const oldBonus = sourcePowerBonus[tier] || 0;
  const oldPowerLevel = Math.max(1, Number(item.ilvl) || 1) + oldBonus;
  const multiplier = line.perk ? PERK_MULT : LINE_MULT;
  if (line.s === 'flatDmg') {
    const scale = FLAT_DMG_K * weaponRef(oldPowerLevel) * multiplier;
    return Math.max(0, Math.min(1, ((Number(line.v) / Math.max(scale, 1e-9)) - 1) / 3));
  }
  const span = definition.max - definition.min;
  if (!span) return null;
  const oldScale = affixScale(definition.sc, oldPowerLevel) * multiplier;
  return Math.max(0, Math.min(1, (Number(line.v) / Math.max(oldScale, 1e-9) - definition.min) / span));
}

function currentRollForAffix(item, line, tier) {
  const definition = AFFIX_BY_STAT[line?.s];
  if (!definition) return null;
  const pl = powerLevel(Math.max(1, Number(item.ilvl) || 1), tier);
  const multiplier = line.perk ? PERK_MULT : LINE_MULT;
  if (line.s === 'flatDmg') {
    const scale = FLAT_DMG_K * weaponRef(pl) * multiplier;
    return Math.max(0, Math.min(1, ((Number(line.v) / Math.max(scale, 1e-9)) - 1) / 3));
  }
  const span = definition.max - definition.min;
  if (!span) return null;
  if (definition.sc === 0 && definition.min >= 1 && definition.max <= 2)
    return Math.max(0, Math.min(1, (Number(line.v) - definition.min) / span));
  const scale = affixScale(definition.sc, pl) * multiplier;
  return Math.max(0, Math.min(1, (Number(line.v) / Math.max(scale, 1e-9) - definition.min) / span));
}

function normalizeEquipmentStatBudgets(item, summary) {
  if (item?.type !== 'gear' || !ORDINARY_EQUIPMENT_SLOTS.has(item.slot)) return false;
  const tier = equipmentTierOf(item), profile = equipmentProfile(item.slot, tier);
  if (!profile.coreStats) return false;
  if (!Array.isArray(item.affixes)) item.affixes = [];
  const used = new Set(item.affixes.map((line) => line?.s).filter(Boolean));
  const addedCoreLines = new Set();
  let changed = false;
  let coreCount = item.affixes.filter((line) => line?.core && !line.implicit).length;
  if (coreCount < profile.coreStats) {
    const template = rollItem(Math.max(1, Number(item.ilvl) || 1), {
      slot:item.slot, equipmentTier:tier, maxEquipmentTier:tier, minEquipmentTier:tier,
      classId:item.artCls || item.classId || null, generic:true,
    });
    for (const line of template?.affixes || []) {
      if (!line?.core || line.implicit || used.has(line.s) || coreCount >= profile.coreStats) continue;
      const added = { ...line };
      item.affixes.push(added); addedCoreLines.add(added); used.add(line.s); coreCount++; changed = true;
    }
  }
  const revalue = (line, multiplier) => {
    if (!line || line.implicit || !AFFIX_BY_STAT[line.s]) return;
    const roll = currentRollForAffix(item, line, tier);
    if (roll === null) return;
    const next = affixValue(AFFIX_BY_STAT[line.s], item.ilvl, tier, roll, multiplier);
    if (Number.isFinite(next) && next !== line.v) { line.v = next; summary.rescaledProperties++; changed = true; }
  };
  for (const line of item.affixes) if (line?.core && !addedCoreLines.has(line)) revalue(line, profile.coreStatMultiplier);
  if (profile.enchanterStats) for (const line of item.enchant || []) revalue(line, ENCHANTER_STAT_VALUE_MULTIPLIER);
  if (changed) { summary.modifiedItems++; }
  return changed;
}

function rescaleExistingPowerProperties(item, tier, summary, sourcePowerBonus = PREVIOUS_POWER_BONUS) {
  const newBonus = equipmentProfile(item.slot, tier).powerBonus;
  const oldBonus = sourcePowerBonus[tier] || 0;
  if (newBonus === oldBonus) return false;
  let changed = false;
  const oldPl = Math.max(1, Number(item.ilvl) || 1) + oldBonus;
  const newPl = Math.max(1, Number(item.ilvl) || 1) + newBonus;
  if (item.slot === 'weapon' && Array.isArray(item.dmg) && item.dmg.length === 2) {
    const weapon = WEAPONS[item.base] || WEAPONS.sword;
    const oldAverage = (6 + oldPl * 1.8 + 0.022 * oldPl * oldPl) * weapon.dmg;
    const newAverage = (6 + newPl * 1.8 + 0.022 * newPl * newPl) * weapon.dmg;
    const ratio = newAverage / Math.max(oldAverage, 1e-9);
    const scaled = item.dmg.map((value) => Math.max(1, Math.round(Number(value) * ratio)));
    if (scaled.some((value, index) => value !== item.dmg[index])) { item.dmg = scaled; summary.rescaledProperties++; changed = true; }
  } else if ((item.slot === 'offhand' || ARMORS[item.slot]) && Number.isFinite(Number(item.armor))) {
    const armorMultiplier = item.slot === 'offhand' ? (OFFHANDS[item.base] || OFFHANDS.shield).armor : ARMORS[item.slot].armor;
    const oldBase = (8 + oldPl * 2.4 + 0.025 * oldPl * oldPl) * armorMultiplier;
    const newBase = (8 + newPl * 2.4 + 0.025 * newPl * newPl) * armorMultiplier;
    const scaled = Math.max(1, Math.round(Number(item.armor) * newBase / Math.max(oldBase, 1e-9)));
    if (scaled !== item.armor) { item.armor = scaled; summary.rescaledProperties++; changed = true; }
  }
  const rescale = (line) => {
    if (!line || line.implicit || !AFFIX_BY_STAT[line.s]) return;
    const roll = legacyRollForAffix(item, line, tier, sourcePowerBonus);
    if (roll === null) return;
    const value = affixValue(AFFIX_BY_STAT[line.s], item.ilvl, tier, roll);
    if (Number.isFinite(value) && value !== line.v) { line.v = value; summary.rescaledProperties++; changed = true; }
  };
  for (const line of item.affixes || []) rescale(line);
  for (const line of item.enchant || []) rescale(line);
  for (const augment of item.aug || []) {
    if (!augment || augment.id === 'multiply' || !Number.isFinite(Number(augment.pow))) continue;
    const scope = augment.sk ? SCOPE_MUL.skill : augment.kind ? SCOPE_MUL.kind : SCOPE_MUL.all;
    const roll = Number(augment.pow) / Math.max(0.0001, augPower(oldPl) * scope);
    const power = Math.round(augPower(newPl) * scope * roll * 100) / 100;
    if (power !== augment.pow) { augment.pow = power; summary.rescaledProperties++; changed = true; }
  }
  return changed;
}

function normalizeOrdinaryEquipment(item, character, summary, { rescaleFromPreviousPower = false, rescaleFromPowerBonus = null, vault = null } = {}) {
  if (!item || item.type !== 'gear' || !ORDINARY_EQUIPMENT_SLOTS.has(item.slot)) return;
  const protectedBeforeSocketMigration = isProtectedEquipment(item);
  const socketChanged = normalizeEquipmentSocketCapacity(item, character, summary, vault);
  const tier = Math.max(item.slot === 'trinket' ? EQUIPMENT_TIER_5 : 0, equipmentTierOf(item));
  const sourcePowerBonus = Array.isArray(rescaleFromPowerBonus) ? rescaleFromPowerBonus : rescaleFromPreviousPower ? PREVIOUS_POWER_BONUS : null;
  const powerChanged = sourcePowerBonus ? rescaleExistingPowerProperties(item, tier, summary, sourcePowerBonus) : false;
  if (protectedBeforeSocketMigration) { if (socketChanged || powerChanged) summary.modifiedItems++; return; }
  item.equipmentTier = item.rarity = tier;
  const profile = equipmentProfile(item.slot, tier);
  const pl = powerLevel(Math.max(1, Number(item.ilvl) || 1), tier);
  let changed = socketChanged || powerChanged;
  const affixesBefore = JSON.stringify(item.affixes || []);
  const augmentsBefore = Array.isArray(item.aug) ? item.aug.length : 0;

  if (!Array.isArray(item.affixes)) item.affixes = [];
  const implicit = item.slot === 'trinket' ? [] : item.affixes.filter((line) => line?.implicit);
  const explicitCore = item.affixes.filter((line) => line && !line.implicit && line.core && !line.relic);
  const explicitRegular = item.affixes.filter((line) => line && !line.implicit && line.regular && !line.relic);
  const existingPerks = item.affixes.filter((line) => line && !line.implicit && !line.relic && (line.perk || (line.regular && AFFIX_BY_STAT[line.s]?.perk)));
  const legacyLines = item.affixes.filter((line) => line && !line.implicit && !line.core && !line.regular && !line.relic);
  const candidates = [...explicitCore, ...legacyLines.filter((line) => !line.perk && !AFFIX_BY_STAT[line.s]?.perk), ...explicitRegular.filter((line) => !line.perk && !AFFIX_BY_STAT[line.s]?.perk)];
  const core = [];
  const usedStats = new Set();
  for (const line of candidates) {
    if (!line.s || usedStats.has(line.s) || core.length >= profile.coreStats) continue;
    usedStats.add(line.s);
    core.push({ ...line, core: true, regular: undefined });
  }
  while (core.length < profile.coreStats) {
    const template = rollItem(Math.max(1, Number(item.ilvl) || 1), { slot: item.slot, equipmentTier: tier, classId: character?.classId || item.artCls, generic: true });
    const line = template?.affixes?.find((entry) => entry.core && !entry.implicit && !usedStats.has(entry.s));
    if (!line) break;
    usedStats.add(line.s);
    core.push({ ...line });
    changed = true;
  }
  const regular = [];
  if (profile.regularAffixes) {
    for (const line of existingPerks) {
      if (!line.s || usedStats.has(line.s) || regular.length >= profile.regularAffixes) continue;
      usedStats.add(line.s);
      regular.push({ ...line, core: undefined, perk: true, regular: true });
    }
    while (regular.length < profile.regularAffixes) {
      const template = rollItem(Math.max(1, Number(item.ilvl) || 1), { slot: item.slot, equipmentTier: tier, classId: character?.classId || item.artCls, generic: true });
      const line = template?.affixes?.find((entry) => entry.perk && entry.regular && !usedStats.has(entry.s));
      if (!line) break;
      usedStats.add(line.s);
      regular.push({ ...line });
      changed = true;
    }
  }
  item.affixes = [...implicit, ...core, ...regular];
  if (JSON.stringify(item.affixes) !== affixesBefore) {
    summary.removedProperties += Math.max(0, (JSON.parse(affixesBefore)?.length || 0) - item.affixes.length);
    changed = true;
  }

  if (item.slot === 'trinket') {
    if (!item.legendary || !LEGENDARY[item.legendary]) { item.legendary = rollLegendaryPower(character?.classId || null); changed = true; }
    if (item.affixes.length) { summary.removedProperties += item.affixes.length; changed = true; }
    item.affixes = [];
  } else if (item.legendary) {
    // This can only be reached for an already-overhauled character with a stale
    // misplaced power; the normal legacy path converts it before normalization.
    delete item.legendary; summary.removedProperties++; changed = true;
  }

  if (item.slot === 'ring' || item.slot === 'necklace') {
    const validAug = (item.aug || []).find((entry) => entry && AUGMENTS[entry.id] && entry.sk && SKILLS[entry.sk] && augmentSkillEligible(entry.id, SKILLS[entry.sk]));
    if (!validAug) {
      item.aug = rollAugments(tier, pl, character?.classId || item.artCls || null, character?.skills || {});
      changed = true;
    } else {
      item.aug = [validAug];
      if (validAug.id === 'multiply' && validAug.pow !== 1) { validAug.pow = 1; changed = true; }
      if (augmentsBefore > 1) { summary.removedProperties += augmentsBefore - 1; changed = true; }
    }
  } else if (item.aug?.length) { summary.removedProperties += item.aug.length; item.aug = []; changed = true; }

  const enchantEligible = profile.enchanterStats > 0;
  const validEnchants = enchantEligible && Array.isArray(item.enchant) ? item.enchant.slice(0, 1) : [];
  if ((item.enchant?.length || 0) !== validEnchants.length) { summary.removedProperties += Math.max(1, (item.enchant?.length || 0) - validEnchants.length); changed = true; }
  item.enchant = validEnchants;

  if (changed) summary.modifiedItems++;
}

function equipmentMigrationSummary() {
  return { version: EQUIPMENT_PROGRESSION_VERSION, acknowledged: false, appearanceIdentifiers: 0, modifiedItems: 0, socketCapacityChanges:0, armorBaseChanges:0, removedProperties: 0, rescaledProperties: 0, recoveredGems: 0, recoveredSigils: 0, convertedTrinkets: 0, recoveryItems: 0, accountStoredArtworks: 0, covenantItemsStandardized:0 };
}

function standardizeBaseArmor(item, summary) {
  if (item?.type !== 'gear' || !Number.isFinite(Number(item.armor))
    || !(item.slot === 'offhand' || ARMORS[item.slot])) return false;
  const tier = equipmentTierOf(item), level = Math.max(1, Number(item.ilvl) || 1);
  const scale = item.slot === 'offhand' ? (OFFHANDS[item.base] || OFFHANDS.shield).armor : ARMORS[item.slot].armor;
  const pl = powerLevel(level, tier);
  const oldBase = (8 + pl * 2.4 + 0.025 * pl * pl) * scale;
  const oldRoll = Number(item.armor) / Math.max(oldBase, 1e-9);
  const roll = Math.max(0.9, Math.min(1.1, oldRoll));
  const adjusted = baseArmorAt(level, tier, item.slot, roll, item.base);
  if (adjusted === item.armor) return false;
  item.armor = adjusted;
  summary.modifiedItems++;
  summary.armorBaseChanges++;
  summary.rescaledProperties++;
  return true;
}

function migrateCharacterArmorScaling(character) {
  if (!character?.id || Number(character.equipmentArmorScalingV1) >= 1) return null;
  const key = EQUIPMENT_ARMOR_SCALING_BACKUP_PREFIX + encodeURIComponent(character.id);
  let before;
  try {
    before = JSON.parse(JSON.stringify(character));
    let backup = JSON.parse(localStorage.getItem(key) || 'null');
    if (!backup || backup.version !== 1 || backup.characterId !== character.id || backup.character?.id !== character.id) {
      backup = { version:1, characterId:character.id, characterName:character.name || '', savedAt:Date.now(), character:before };
      localStorage.setItem(key, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(key) || 'null');
    }
    if (backup?.version !== 1 || backup.characterId !== character.id || backup.character?.id !== character.id) return null;
  } catch (error) {
    console.warn('Base armor migration was skipped because its original character save could not be backed up and verified.', error);
    return null;
  }
  const summary = equipmentMigrationSummary();
  try {
    eachGear(character, (item) => standardizeBaseArmor(item, summary));
    character.equipmentArmorScalingV1 = 1;
    return summary.armorBaseChanges ? summary : null;
  } catch (error) {
    for (const key of Object.keys(character)) delete character[key];
    Object.assign(character, before);
    console.warn('Base armor migration was rolled back after an unexpected error.', error);
    return null;
  }
}

function backupCovenantStandardization(character) {
  if (!character?.id) return false;
  const key = COVENANT_STANDARDIZATION_BACKUP_PREFIX + encodeURIComponent(character.id);
  try {
    let backup = JSON.parse(localStorage.getItem(key) || 'null');
    if (!backup || backup.version !== 1 || backup.characterId !== character.id || backup.character?.id !== character.id) {
      backup = { version:1, characterId:character.id, characterName:character.name || '', savedAt:Date.now(), character:JSON.parse(JSON.stringify(character)) };
      localStorage.setItem(key, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(key) || 'null');
    }
    return backup?.version === 1 && backup.characterId === character.id && backup.character?.id === character.id;
  } catch (error) {
    console.warn('Set-item standardization was skipped because its original character save could not be backed up and verified.', error);
    return false;
  }
}

/** Replace old reduced Covenant-only stat lines with the ordinary slot/tier affix profile. */
function standardizeCovenantItem(item, summary) {
  if (item?.type !== 'gear' || item.relic !== 'cov' || !COVENANT_BY_ID[item.cset]
    || !Array.isArray(item.affixes) || !item.affixes.some((line) => line?.relic)) return false;
  const tier = equipmentTierOf(item);
  const profile = equipmentProfile(item.slot, tier);
  const set = COVENANT_BY_ID[item.cset];
  const rolled = deterministicEquipmentRoll(item, () => rollItem(item.ilvl, {
    slot:item.slot, equipmentTier:tier, maxEquipmentTier:tier, minEquipmentTier:tier,
    base:item.base, classId:set.classId || item.artCls || 'universal', generic:true,
  }));
  if (!rolled) return false;

  const original = item.affixes;
  const implicit = original.filter((line) => line?.implicit && !line.relic);
  const existing = original.filter((line) => line && !line.implicit && !line.relic);
  const isCore = (line) => !!line.core || (!line.regular && !line.perk);
  const isRegular = (line) => !!line.regular || !!line.perk;
  const keptCore = existing.filter(isCore).slice(0, profile.coreStats);
  const keptRegular = existing.filter(isRegular).slice(0, profile.regularAffixes);
  const known = new Set([...implicit, ...keptCore, ...keptRegular].map((line) => line.s));
  const generated = rolled.affixes.filter((line) => line && !line.implicit);
  const fill = (kind, count, kept) => {
    const result = [...kept];
    for (const line of generated) {
      if (result.length >= count) break;
      if (known.has(line.s) || (kind === 'core' ? !isCore(line) : !isRegular(line))) continue;
      result.push(line); known.add(line.s);
    }
    return result;
  };
  const ordinaryCore = fill('core', profile.coreStats, keptCore);
  const ordinaryRegular = fill('regular', profile.regularAffixes, keptRegular);
  const repaired = [...implicit, ...ordinaryCore, ...ordinaryRegular];
  if (JSON.stringify(original) === JSON.stringify(repaired)) return false;
  item.affixes = repaired;
  summary.modifiedItems++;
  summary.covenantItemsStandardized++;
  summary.removedProperties += original.filter((line) => line?.relic).length;
  return true;
}

function migrateCharacterCovenantStats(character) {
  if (!character || Number(character.covenantStandardStatsV1) >= 1 || !backupCovenantStandardization(character)) return null;
  let before;
  try { before = JSON.parse(JSON.stringify(character)); } catch { return null; }
  const summary = equipmentMigrationSummary();
  try {
    eachGear(character, (item) => standardizeCovenantItem(item, summary));
    character.covenantStandardStatsV1 = 1;
    return summary.covenantItemsStandardized ? summary : null;
  } catch (error) {
    for (const key of Object.keys(character)) delete character[key];
    Object.assign(character, before);
    console.warn('Set-item standardization was rolled back after an unexpected error.', error);
    return null;
  }
}

function backupEquipmentSocketCapacityMigration(character) {
  if (!character?.id) return false;
  const key = EQUIPMENT_SOCKET_CAPACITY_BACKUP_PREFIX + encodeURIComponent(character.id);
  try {
    let backup = JSON.parse(localStorage.getItem(key) || 'null');
    if (!backup || backup.version !== 1 || backup.characterId !== character.id || backup.character?.id !== character.id) {
      backup = { version:1, characterId:character.id, characterName:character.name || '', savedAt:Date.now(), character:JSON.parse(JSON.stringify(character)) };
      localStorage.setItem(key, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(key) || 'null');
    }
    return backup?.version === 1 && backup.characterId === character.id && backup.character?.id === character.id;
  } catch (error) {
    console.warn('Socket capacity migration was skipped because its original character save could not be backed up and verified.', error);
    return false;
  }
}

/** Socket-only migration: keep the wider equipment progression migration untouched. */
function migrateEquipmentSocketCapacity(character) {
  if (!character || Number(character.equipmentSocketCapacityV1) >= 1 || !backupEquipmentSocketCapacityMigration(character)) return null;
  let before;
  try { before = JSON.parse(JSON.stringify(character)); } catch { return null; }
  const summary = equipmentMigrationSummary();
  try {
    if (!Array.isArray(character.equipmentRecovery)) character.equipmentRecovery = [];
    eachGear(character, (item) => normalizeEquipmentSocketCapacity(item, character, summary));
    character.equipmentSocketCapacityV1 = 1;
    summary.recoveryItems = character.equipmentRecovery.length;
    return summary.socketCapacityChanges || summary.recoveredGems ? summary : null;
  } catch (error) {
    for (const key of Object.keys(character)) delete character[key];
    Object.assign(character, before);
    console.warn('Socket capacity migration was rolled back after an unexpected error.', error);
    return null;
  }
}

/** Account storage has its own exact backup and atomic tab replacement. */
function migrateReliquarySocketCapacity(character) {
  const vault = reliquary();
  if (Number(vault.equipmentSocketCapacityV1) >= 1) return equipmentMigrationSummary();
  let originalTabs = vault.tabs;
  const originalRecovery = Array.isArray(character?.equipmentRecovery) ? JSON.stringify(character.equipmentRecovery) : null;
  try {
    const raw = localStorage.getItem('velscour_reliquary_v1');
    if (!raw) {
      vault.equipmentSocketCapacityV1 = 1;
      if (!saveReliquary()) { delete vault.equipmentSocketCapacityV1; return equipmentMigrationSummary(); }
      return equipmentMigrationSummary();
    }
    let backup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_SOCKET_CAPACITY_BACKUP_KEY) || 'null');
    if (!backup || backup.version !== 1 || typeof backup.raw !== 'string' || backup.raw !== raw) {
      backup = { version:1, savedAt:Date.now(), raw };
      localStorage.setItem(RELIQUARY_EQUIPMENT_SOCKET_CAPACITY_BACKUP_KEY, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_SOCKET_CAPACITY_BACKUP_KEY) || 'null');
    }
    if (backup?.version !== 1 || backup.raw !== raw) return equipmentMigrationSummary();
    if (!Array.isArray(character.equipmentRecovery)) character.equipmentRecovery = [];
    const summary = equipmentMigrationSummary();
    const workingTabs = JSON.parse(JSON.stringify(originalTabs || []));
    vault.tabs = workingTabs;
    eachGear(vault.tabs, (item) => normalizeEquipmentSocketCapacity(item, character, summary, vault));
    vault.equipmentSocketCapacityV1 = 1;
    summary.recoveryItems = character.equipmentRecovery.length;
    if (!saveReliquary()) throw new Error('Reliquary save did not complete');
    const written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null');
    if (Number(written?.equipmentSocketCapacityV1) !== 1) throw new Error('Reliquary socket migration marker did not persist');
    return summary;
  } catch (error) {
    vault.tabs = originalTabs;
    if (originalRecovery !== null) character.equipmentRecovery = JSON.parse(originalRecovery); else delete character.equipmentRecovery;
    delete vault.equipmentSocketCapacityV1;
    console.warn('Reliquary socket migration was rolled back because its verified save could not be completed.', error);
    return equipmentMigrationSummary();
  }
}

/** Account-wide set equipment uses the same exact-backup and atomic-save rule as other Reliquary migrations. */
function migrateReliquaryCovenantStats(character) {
  const vault = reliquary();
  if (Number(vault.covenantStandardStatsV1) >= 1) return equipmentMigrationSummary();
  const originalTabs = vault.tabs;
  const originalMarker = vault.covenantStandardStatsV1;
  try {
    const raw = localStorage.getItem('velscour_reliquary_v1');
    let backup = JSON.parse(localStorage.getItem(RELIQUARY_COVENANT_STANDARDIZATION_BACKUP_KEY) || 'null');
    if (!backup || backup.version !== 1 || backup.raw !== raw) {
      backup = { version:1, savedAt:Date.now(), raw, tabs:JSON.parse(JSON.stringify(originalTabs || [])) };
      localStorage.setItem(RELIQUARY_COVENANT_STANDARDIZATION_BACKUP_KEY, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(RELIQUARY_COVENANT_STANDARDIZATION_BACKUP_KEY) || 'null');
    }
    if (backup?.version !== 1 || backup.raw !== raw || !Array.isArray(backup.tabs)) return equipmentMigrationSummary();
    if (!Array.isArray(character?.equipmentRecovery)) character.equipmentRecovery = [];
    const summary = equipmentMigrationSummary();
    vault.tabs = JSON.parse(JSON.stringify(originalTabs || []));
    eachGear(vault.tabs, (item) => standardizeCovenantItem(item, summary));
    vault.covenantStandardStatsV1 = 1;
    if (!saveReliquary()) throw new Error('Reliquary save did not complete');
    const written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null');
    if (Number(written?.covenantStandardStatsV1) !== 1) throw new Error('Reliquary set-item migration marker did not persist');
    return summary;
  } catch (error) {
    vault.tabs = originalTabs;
    if (originalMarker === undefined) delete vault.covenantStandardStatsV1;
    else vault.covenantStandardStatsV1 = originalMarker;
    console.warn('Reliquary set-item standardization was rolled back because its verified save could not be completed.', error);
    return equipmentMigrationSummary();
  }
}

function migrateReliquaryArmorScaling(character) {
  const vault = reliquary();
  if (Number(vault.equipmentArmorScalingV1) >= 1) return equipmentMigrationSummary();
  const originalTabs = vault.tabs, originalMarker = vault.equipmentArmorScalingV1;
  try {
    const raw = localStorage.getItem('velscour_reliquary_v1');
    let backup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_ARMOR_SCALING_BACKUP_KEY) || 'null');
    if (!backup || backup.version !== 1 || backup.raw !== raw) {
      backup = { version:1, savedAt:Date.now(), raw, tabs:JSON.parse(JSON.stringify(originalTabs || [])) };
      localStorage.setItem(RELIQUARY_EQUIPMENT_ARMOR_SCALING_BACKUP_KEY, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_ARMOR_SCALING_BACKUP_KEY) || 'null');
    }
    if (backup?.version !== 1 || backup.raw !== raw || !Array.isArray(backup.tabs)) return equipmentMigrationSummary();
    const summary = equipmentMigrationSummary();
    vault.tabs = JSON.parse(JSON.stringify(originalTabs || []));
    eachGear(vault.tabs, (item) => standardizeBaseArmor(item, summary));
    vault.equipmentArmorScalingV1 = 1;
    if (!saveReliquary()) throw new Error('Reliquary save did not complete');
    const written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null');
    if (Number(written?.equipmentArmorScalingV1) !== 1) throw new Error('Reliquary armor migration marker did not persist');
    return summary;
  } catch (error) {
    vault.tabs = originalTabs;
    if (originalMarker === undefined) delete vault.equipmentArmorScalingV1;
    else vault.equipmentArmorScalingV1 = originalMarker;
    console.warn('Reliquary armor migration was rolled back because its verified save could not be completed.', error);
    return equipmentMigrationSummary();
  }
}

/** The Reliquary is account-wide; migrate persisted ordinary gear after an exact verified snapshot. */
function migrateReliquaryEquipmentArtwork(character) {
  const vault = reliquary();
  if (vault.equipmentProfileMigrationV2) {
    const summary = equipmentMigrationSummary();
    eachGear(vault.tabs, (item) => {
      const preferred = resolveEquipmentArtworkId(item, item.artCls || item.classId);
      if (preferred && preferred !== item.artId) { item.artId = preferred; summary.accountStoredArtworks++; }
    });
    if (summary.accountStoredArtworks && !saveReliquary()) return equipmentMigrationSummary();
    return summary;
  }
  const originalTabs = vault.tabs;
  const originalRecovery = Array.isArray(character.equipmentRecovery) ? JSON.stringify(character.equipmentRecovery) : null;
  try {
    const raw = localStorage.getItem('velscour_reliquary_v1');
    if (!raw) { vault.equipmentArtworkIdentityV1 = 1; vault.equipmentProfileMigrationV2 = 1; vault.equipmentProfileMigrationV3 = EQUIPMENT_PROGRESSION_VERSION; saveReliquary(); return equipmentMigrationSummary(); }
    let backup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_BACKUP_KEY) || 'null');
    if (!backup || backup.version !== 1 || typeof backup.raw !== 'string') {
      backup = { version:1, savedAt:Date.now(), raw };
      localStorage.setItem(RELIQUARY_EQUIPMENT_BACKUP_KEY, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_BACKUP_KEY) || 'null');
    }
    if (backup?.version !== 1 || backup.raw !== raw) return equipmentMigrationSummary();
    // The legacy V2 path also normalizes item mechanics. Require and verify the
    // V3 exact snapshot before it touches shared equipment or recovery storage.
    const progressionBackup = { version:EQUIPMENT_PROGRESSION_VERSION, savedAt:Date.now(), raw };
    localStorage.setItem(RELIQUARY_EQUIPMENT_PROGRESSION_BACKUP_KEY, JSON.stringify(progressionBackup));
    const verifiedProgressionBackup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_PROGRESSION_BACKUP_KEY) || 'null');
    if (verifiedProgressionBackup?.version !== EQUIPMENT_PROGRESSION_VERSION || verifiedProgressionBackup.raw !== raw) return equipmentMigrationSummary();
    const summary = equipmentMigrationSummary();
    if (!Array.isArray(character.equipmentRecovery)) character.equipmentRecovery = [];
    const misplacedPowers = [];
    eachGear(vault.tabs, (item) => { if (item.legendary && item.slot !== 'trinket' && !isProtectedEquipment(item)) misplacedPowers.push(item); });
    for (const source of misplacedPowers) {
      const tier = Math.max(EQUIPMENT_TIER_5, equipmentTierOf(source));
      const relic = rollItem(Math.max(1, Number(source.ilvl) || 1), { slot:'trinket', equipmentTier:tier, maxEquipmentTier:EQUIPMENT_TIERS.length - 1, classId:character.classId, generic:true });
      if (!relic) continue;
      relic.legendary = source.legendary;
      relic.artId = `equipment:trinket:${TRINKET_ART_THEME[relic.legendary] || 'magical-artifacts'}:v${Math.max(1, Math.min(9, Number(source.uid) || 1))}`;
      delete source.legendary;
      let stored = false;
      for (const tab of vault.tabs) {
        const free = Array.isArray(tab) ? tab.findIndex((entry) => !entry) : -1;
        if (free >= 0) { tab[free] = relic; stored = true; break; }
      }
      if (!stored) character.equipmentRecovery.push(relic);
      summary.convertedTrinkets++;
      summary.modifiedItems++;
    }
    const workingTabs = JSON.parse(JSON.stringify(vault.tabs));
    vault.tabs = workingTabs;
    eachGear(vault.tabs, (item) => {
      if (!item.artId) { item.artId = stableEquipmentArtId(item); summary.appearanceIdentifiers++; }
      const preferred = resolveEquipmentArtworkId(item, item.artCls || item.classId);
      if (preferred && preferred !== item.artId) { item.artId = preferred; summary.accountStoredArtworks++; }
      if (!Array.isArray(item.enchant)) item.enchant = [];
      deterministicEquipmentRoll(item, () => normalizeOrdinaryEquipment(item, character, summary, { rescaleFromPreviousPower:true, vault }));
    });
    summary.recoveryItems = character.equipmentRecovery.length;
    vault.equipmentArtworkIdentityV1 = 1;
    vault.equipmentProfileMigrationV2 = 1;
    vault.equipmentProfileMigrationV3 = EQUIPMENT_PROGRESSION_VERSION;
    if (!saveReliquary()) {
      vault.tabs = originalTabs;
      if (originalRecovery !== null) character.equipmentRecovery = JSON.parse(originalRecovery); else delete character.equipmentRecovery;
      delete vault.equipmentArtworkIdentityV1; delete vault.equipmentProfileMigrationV2; delete vault.equipmentProfileMigrationV3;
      return equipmentMigrationSummary();
    }
    const written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null');
    if (written?.equipmentArtworkIdentityV1 !== 1 || written?.equipmentProfileMigrationV2 !== 1 || written?.equipmentProfileMigrationV3 !== EQUIPMENT_PROGRESSION_VERSION) {
      vault.tabs = originalTabs;
      if (originalRecovery !== null) character.equipmentRecovery = JSON.parse(originalRecovery); else delete character.equipmentRecovery;
      delete vault.equipmentArtworkIdentityV1; delete vault.equipmentProfileMigrationV2; delete vault.equipmentProfileMigrationV3;
      return equipmentMigrationSummary();
    }
    return summary;
  } catch (error) {
    vault.tabs = originalTabs;
    if (originalRecovery !== null) character.equipmentRecovery = JSON.parse(originalRecovery); else delete character.equipmentRecovery;
    delete vault.equipmentArtworkIdentityV1; delete vault.equipmentProfileMigrationV2; delete vault.equipmentProfileMigrationV3;
    console.warn('Account-wide equipment appearance migration was deferred because its verified backup or save could not be completed.', error);
    return equipmentMigrationSummary();
  }
}

/** Versioned account-storage progression migration with an exact raw backup and atomic tab replacement. */
function migrateReliquaryEquipmentProgression(character) {
  const vault = reliquary();
  if (vault.equipmentProfileMigrationV3 === EQUIPMENT_PROGRESSION_VERSION) return equipmentMigrationSummary();
  let originalTabs = null;
  const originalRecovery = Array.isArray(character.equipmentRecovery) ? JSON.stringify(character.equipmentRecovery) : null;
  try {
    const raw = localStorage.getItem('velscour_reliquary_v1');
    if (!raw) {
      vault.equipmentProfileMigrationV3 = EQUIPMENT_PROGRESSION_VERSION;
      if (!saveReliquary()) { delete vault.equipmentProfileMigrationV3; return equipmentMigrationSummary(); }
      return equipmentMigrationSummary();
    }
    const backup = { version:EQUIPMENT_PROGRESSION_VERSION, savedAt:Date.now(), raw };
    localStorage.setItem(RELIQUARY_EQUIPMENT_PROGRESSION_BACKUP_KEY, JSON.stringify(backup));
    const verifiedBackup = JSON.parse(localStorage.getItem(RELIQUARY_EQUIPMENT_PROGRESSION_BACKUP_KEY) || 'null');
    if (verifiedBackup?.version !== EQUIPMENT_PROGRESSION_VERSION || verifiedBackup.raw !== raw) return equipmentMigrationSummary();

    const summary = equipmentMigrationSummary();
    originalTabs = vault.tabs;
    let workingTabs;
    try { workingTabs = JSON.parse(JSON.stringify(originalTabs)); }
    catch { return equipmentMigrationSummary(); }
    vault.tabs = workingTabs;
    const v3PowerCurve = Number(vault.equipmentProfileMigrationV3) === 3 ? EQUIPMENT_PROGRESSION_V3_POWER_BONUS : null;
    eachGear(vault.tabs, (item) => deterministicEquipmentRoll(item, () => normalizeOrdinaryEquipment(item, character, summary, {
      rescaleFromPreviousPower:!v3PowerCurve, rescaleFromPowerBonus:v3PowerCurve, vault,
    })));
    summary.recoveryItems = character.equipmentRecovery?.length || 0;
    vault.equipmentProfileMigrationV3 = EQUIPMENT_PROGRESSION_VERSION;
    const saved = saveReliquary();
    const written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null');
    if (!saved || written?.equipmentProfileMigrationV3 !== EQUIPMENT_PROGRESSION_VERSION) {
      vault.tabs = originalTabs;
      if (originalRecovery !== null) character.equipmentRecovery = JSON.parse(originalRecovery); else delete character.equipmentRecovery;
      delete vault.equipmentProfileMigrationV3;
      return equipmentMigrationSummary();
    }
    return summary;
  } catch (error) {
    if (originalTabs) vault.tabs = originalTabs;
    if (originalRecovery !== null) character.equipmentRecovery = JSON.parse(originalRecovery); else delete character.equipmentRecovery;
    delete vault.equipmentProfileMigrationV3;
    console.warn('Account-wide equipment progression migration was deferred because its backup or transactional save could not be verified.', error);
    return equipmentMigrationSummary();
  }
}

/** Move legacy powers onto the dedicated trinket slot family after a verified original-save backup. */
function migrateEquipmentPowerIdentity(c, canMigrate) {
  if (c.equipmentOverhaulV2 || !canMigrate) return null;
  if (!backupEquipmentProgressionMigration(c)) return null;
  const powers = [];
  eachGear(c, (item) => { if (item.legendary && item.slot !== 'trinket' && !isProtectedEquipment(item)) powers.push(item); });
  if (!Array.isArray(c.equipmentRecovery)) c.equipmentRecovery = [];
  const summary = equipmentMigrationSummary();
  for (const source of powers) {
    const powerId = source.legendary;
    const tier = Math.max(EQUIPMENT_TIER_5, equipmentTierOf(source));
    const relic = rollItem(Math.max(1, Number(source.ilvl) || 1), { slot: 'trinket', equipmentTier: tier, maxEquipmentTier: EQUIPMENT_TIERS.length - 1, classId: c.classId, generic: true });
    if (!relic) continue;
    relic.legendary = powerId;
    const theme = TRINKET_ART_THEME[powerId] || 'magical-artifacts';
    const variation = 1 + Math.floor(Math.random() * 9);
    relic.artId = `equipment:trinket:${theme}:v${variation}`;
    delete source.legendary;
    const free = Array.isArray(c.bag) ? c.bag.findIndex((item) => !item) : -1;
    if (free >= 0) c.bag[free] = relic;
    else c.equipmentRecovery.push(relic);
    summary.convertedTrinkets++;
    summary.modifiedItems++;
  }
  eachGear(c, (item) => {
    if (!item.artId) { item.artId = stableEquipmentArtId(item, c.classId); summary.appearanceIdentifiers++; }
    deterministicEquipmentRoll(item, () => normalizeOrdinaryEquipment(item, c, summary, { rescaleFromPreviousPower:true }));
  });
  c.equipmentOverhaulV1 = 1;
  c.equipmentOverhaulV2 = 1;
  c.equipmentProgressionV3 = EQUIPMENT_PROGRESSION_VERSION;
  summary.version = EQUIPMENT_PROGRESSION_VERSION;
  summary.recoveryItems = c.equipmentRecovery.length;
  return summary;
}

/** One-time, backup-gated migration to the finalized category budgets. */
function migrateEquipmentProgressionV3(c, canMigrate) {
  if (Number(c.equipmentProgressionV3) >= EQUIPMENT_PROGRESSION_VERSION || !canMigrate) return null;
  if (!backupEquipmentProgressionMigration(c)) return null;
  const summary = equipmentMigrationSummary();
  let before;
  try { before = JSON.parse(JSON.stringify(c)); } catch { return null; }
  try {
    if (!Array.isArray(c.equipmentRecovery)) c.equipmentRecovery = [];
    const knownPreviousProfile = !!(c.equipmentOverhaulV2 || c.equipmentProfileMigrationV2);
    const v3PowerCurve = Number(c.equipmentProgressionV3) === 3 ? EQUIPMENT_PROGRESSION_V3_POWER_BONUS : null;
    eachGear(c, (item) => deterministicEquipmentRoll(item, () => normalizeOrdinaryEquipment(item, c, summary, {
      rescaleFromPreviousPower:knownPreviousProfile && !v3PowerCurve,
      rescaleFromPowerBonus:v3PowerCurve,
    })));
    c.equipmentProgressionV3 = EQUIPMENT_PROGRESSION_VERSION;
    summary.recoveryItems = c.equipmentRecovery.length;
    return summary.modifiedItems || summary.recoveredGems || summary.rescaledProperties ? summary : null;
  } catch (error) {
    for (const key of Object.keys(c)) delete c[key];
    Object.assign(c, before);
    console.warn('Equipment progression migration was rolled back after an unexpected error.', error);
    return null;
  }
}

/** One-time, verified migration adds newly allocated core lines and preserves roll quality. */
function migrateCharacterStatNormalization(c, canMigrate) {
  if (Number(c.equipmentStatNormalizationV1) >= EQUIPMENT_STAT_NORMALIZATION_VERSION || !canMigrate || !backupEquipmentIdentityMigration(c)) return null;
  let before;
  try { before = JSON.parse(JSON.stringify(c)); } catch { return null; }
  const summary = equipmentMigrationSummary();
  try {
    eachGear(c, (item) => deterministicEquipmentRoll(item, () => normalizeEquipmentStatBudgets(item, summary)));
    c.equipmentStatNormalizationV1 = EQUIPMENT_STAT_NORMALIZATION_VERSION;
    return summary.modifiedItems ? summary : null;
  } catch (error) {
    for (const key of Object.keys(c)) delete c[key];
    Object.assign(c, before);
    console.warn('Equipment stat normalization was rolled back after an unexpected error.', error);
    return null;
  }
}

/** Account storage uses an exact raw snapshot and verifies its atomic save marker. */
function migrateReliquaryEquipmentStatNormalization(character) {
  const vault = reliquary();
  if (Number(vault.equipmentStatNormalizationV1) >= EQUIPMENT_STAT_NORMALIZATION_VERSION) return equipmentMigrationSummary();
  const originalTabs = vault.tabs, originalMarker = vault.equipmentStatNormalizationV1;
  try {
    const raw = localStorage.getItem('velscour_reliquary_v1');
    if (!raw) {
      vault.equipmentStatNormalizationV1 = EQUIPMENT_STAT_NORMALIZATION_VERSION;
      if (!saveReliquary()) throw new Error('Reliquary marker save failed');
      return equipmentMigrationSummary();
    }
    const key = 'velscour_reliquary_equipment_stat_normalization_backup_v1';
    let backup = JSON.parse(localStorage.getItem(key) || 'null');
    if (!backup || backup.version !== EQUIPMENT_STAT_NORMALIZATION_VERSION || backup.raw !== raw) {
      backup = { version:EQUIPMENT_STAT_NORMALIZATION_VERSION, savedAt:Date.now(), raw };
      localStorage.setItem(key, JSON.stringify(backup));
      backup = JSON.parse(localStorage.getItem(key) || 'null');
    }
    if (backup?.version !== EQUIPMENT_STAT_NORMALIZATION_VERSION || backup.raw !== raw) return equipmentMigrationSummary();
    const summary = equipmentMigrationSummary();
    vault.tabs = JSON.parse(JSON.stringify(originalTabs || []));
    eachGear(vault.tabs, (item) => deterministicEquipmentRoll(item, () => normalizeEquipmentStatBudgets(item, summary)));
    vault.equipmentStatNormalizationV1 = EQUIPMENT_STAT_NORMALIZATION_VERSION;
    if (!saveReliquary()) throw new Error('Reliquary normalization save failed');
    const written = JSON.parse(localStorage.getItem('velscour_reliquary_v1') || 'null');
    if (Number(written?.equipmentStatNormalizationV1) !== EQUIPMENT_STAT_NORMALIZATION_VERSION) throw new Error('Reliquary normalization marker did not persist');
    return summary;
  } catch (error) {
    vault.tabs = originalTabs;
    if (originalMarker === undefined) delete vault.equipmentStatNormalizationV1;
    else vault.equipmentStatNormalizationV1 = originalMarker;
    console.warn('Reliquary stat normalization was rolled back because its backup or save could not be verified.', error);
    return equipmentMigrationSummary();
  }
}

function rescaleFlatDmg(it, a) {
  const pl = powerLevel(it.ilvl || 1, equipmentTierOf(it)), A = AFFIX_BY_STAT.flatDmg;
  const roll = Math.max(0, Math.min(1, ((a.v || 1) / (affixScale(A.sc, pl) * (a.perk ? PERK_MULT : LINE_MULT)) - A.min) / (A.max - A.min)));
  a.v = flatDmgValue(roll, pl, a.perk);
}

/** Fill in fields added by later versions. */
export function migrate(c) {
  migrateRetiredHeirloomItems(c);
  normalizeDeathTauntHistory(c);
  const rangerRepair = prepareAffectedRangerRepair(c);
  const canMigrateEquipmentIdentity = c.equipmentIdentityMigrationV1 || backupEquipmentIdentityMigration(c);
  const canMigrateEquipmentOverhaul = backupEquipmentIdentityMigration(c);
  const accountEquipmentMigration = migrateReliquaryEquipmentArtwork(c);
  migrateCharacterSkillAugments(c);
  migrateReliquarySkillAugments(c);
  const accountProgressionMigration = migrateReliquaryEquipmentProgression(c);
  const accountSocketMigration = migrateReliquarySocketCapacity(c);
  const accountCovenantMigration = migrateReliquaryCovenantStats(c);
  const accountArmorMigration = migrateReliquaryArmorScaling(c);
  const accountStatNormalizationMigration = migrateReliquaryEquipmentStatNormalization(c);
  // Legacy sealed gear is already fully rolled equipment; removing the flag
  // restores ordinary use without changing its stats, identity, or location.
  eachGear(c, (item) => { delete item.sealed; });
  if (!c.equip || typeof c.equip !== 'object' || Array.isArray(c.equip)) c.equip = {};
  for (const slot of SLOTS) if (!(slot in c.equip)) c.equip[slot] = null;
  if (!Array.isArray(c.equipmentRecovery)) c.equipmentRecovery = [];
  // Existing items receive their visual identity once during migration. The
  // stable identifier is based on saved item identity and properties so an
  // existing save never rerolls appearance while loading.
  let equipmentIdentityCount = 0;
  if (canMigrateEquipmentIdentity) eachGear(c, (item) => {
    if (!item.artId) {
      const classTheme = item.artCls || c.classId || 'universal';
      item.artId = stableEquipmentArtId(item, classTheme);
      equipmentIdentityCount++;
    }
    if (!Array.isArray(item.enchant)) item.enchant = [];
  });
  if (canMigrateEquipmentIdentity && !c.equipmentIdentityMigrationV1) {
    c.equipmentIdentityMigrationV1 = 1;
    if (equipmentIdentityCount) c.equipmentMigrationSummary = {
      version: 1, acknowledged: false, appearanceIdentifiers: equipmentIdentityCount,
      modifiedItems: 0, removedProperties: 0, rescaledProperties: 0, recoveredGems: 0, recoveredSigils: 0,
      convertedTrinkets: 0, recoveryItems: 0, accountStoredArtworks: accountEquipmentMigration.appearanceIdentifiers,
    };
  }
  if (accountEquipmentMigration.appearanceIdentifiers || accountEquipmentMigration.modifiedItems || accountEquipmentMigration.convertedTrinkets || accountEquipmentMigration.recoveredGems || accountEquipmentMigration.rescaledProperties || accountProgressionMigration.modifiedItems || accountProgressionMigration.recoveredGems || accountProgressionMigration.rescaledProperties || accountSocketMigration.socketCapacityChanges || accountSocketMigration.recoveredGems || accountCovenantMigration.covenantItemsStandardized || accountArmorMigration.armorBaseChanges || accountStatNormalizationMigration.modifiedItems || accountStatNormalizationMigration.rescaledProperties) {
    const prior = c.equipmentMigrationSummary || equipmentMigrationSummary();
    c.equipmentMigrationSummary = {
      ...prior,
      appearanceIdentifiers: (Number(prior.appearanceIdentifiers) || 0) + accountEquipmentMigration.appearanceIdentifiers,
      modifiedItems: (Number(prior.modifiedItems) || 0) + accountEquipmentMigration.modifiedItems + accountProgressionMigration.modifiedItems + accountCovenantMigration.modifiedItems + accountArmorMigration.modifiedItems + accountStatNormalizationMigration.modifiedItems,
      socketCapacityChanges:(Number(prior.socketCapacityChanges) || 0) + accountEquipmentMigration.socketCapacityChanges + accountProgressionMigration.socketCapacityChanges + accountSocketMigration.socketCapacityChanges,
      armorBaseChanges:(Number(prior.armorBaseChanges) || 0) + accountArmorMigration.armorBaseChanges,
      removedProperties: (Number(prior.removedProperties) || 0) + accountEquipmentMigration.removedProperties + accountProgressionMigration.removedProperties,
      rescaledProperties: (Number(prior.rescaledProperties) || 0) + accountEquipmentMigration.rescaledProperties + accountProgressionMigration.rescaledProperties + accountArmorMigration.rescaledProperties + accountStatNormalizationMigration.rescaledProperties,
      recoveredGems: (Number(prior.recoveredGems) || 0) + accountEquipmentMigration.recoveredGems + accountProgressionMigration.recoveredGems + accountSocketMigration.recoveredGems,
      recoveredSigils: (Number(prior.recoveredSigils) || 0) + accountEquipmentMigration.recoveredSigils + accountProgressionMigration.recoveredSigils + accountSocketMigration.recoveredSigils,
      convertedTrinkets: (Number(prior.convertedTrinkets) || 0) + accountEquipmentMigration.convertedTrinkets,
      covenantItemsStandardized:(Number(prior.covenantItemsStandardized) || 0) + accountCovenantMigration.covenantItemsStandardized,
      accountStoredArtworks: (Number(prior.accountStoredArtworks) || 0) + accountEquipmentMigration.accountStoredArtworks + accountProgressionMigration.accountStoredArtworks,
      recoveryItems: c.equipmentRecovery.length,
      acknowledged: false,
    };
  }
  // One-time visual-only remap: generated jewelry now uses its full rarity
  // ring art and material-grade necklace art. Preserve a legacy necklace's
  // former variation bit where possible, without changing item mechanics.
  if (!c.equipmentJewelryArtworkV1) {
    eachGear(c, (item) => {
      if (item.slot === 'ring') item.artId = `equipment:ring:tier-${String(equipmentTierOf(item) + 1).padStart(2, '0')}:v1`;
      else if (item.slot === 'necklace') {
        const grade = Math.max(0, Math.min(9, Math.floor(Number(item.tier) || 0)));
        const previous = /:v(\d+)$/.exec(String(item.artId || ''));
        const variant = grade >= 8 ? 1 : previous ? ((Math.max(1, Number(previous[1])) - 1) % 2) + 1 : (Number(item.uid) || 1) % 2 + 1;
        item.artId = `equipment:necklace:material-${grade}:v${variant}`;
      }
    });
    c.equipmentJewelryArtworkV1 = 1;
  }
  // Reconcile every load, not only the old one-time migration: previously
  // saved placeholder IDs and newly registered class artwork both need a
  // deterministic visual-only upgrade. No item properties are recalculated.
  if (canMigrateEquipmentIdentity) eachGear(c, (item) => {
    const preferred = resolveEquipmentArtworkId(item, item.artCls || item.classId || c.classId);
    if (preferred && preferred !== item.artId) item.artId = preferred;
  });
  c.equipmentUniversalCategoryArtworkV1 = 1;
  const equipmentSummary = migrateEquipmentPowerIdentity(c, canMigrateEquipmentOverhaul);
  if (equipmentSummary) {
    const prior = c.equipmentMigrationSummary;
    c.equipmentMigrationSummary = {
      ...equipmentSummary,
      appearanceIdentifiers: Number(prior?.appearanceIdentifiers) || 0,
      modifiedItems: (Number(prior?.modifiedItems) || 0) + equipmentSummary.modifiedItems,
      socketCapacityChanges:(Number(prior?.socketCapacityChanges) || 0) + equipmentSummary.socketCapacityChanges,
      removedProperties: (Number(prior?.removedProperties) || 0) + equipmentSummary.removedProperties,
      rescaledProperties: (Number(prior?.rescaledProperties) || 0) + equipmentSummary.rescaledProperties,
      recoveredGems: (Number(prior?.recoveredGems) || 0) + equipmentSummary.recoveredGems,
      recoveredSigils: (Number(prior?.recoveredSigils) || 0) + equipmentSummary.recoveredSigils,
      convertedTrinkets: (Number(prior?.convertedTrinkets) || 0) + equipmentSummary.convertedTrinkets,
      accountStoredArtworks: Number(prior?.accountStoredArtworks) || accountEquipmentMigration.appearanceIdentifiers,
      recoveryItems: c.equipmentRecovery.length,
      acknowledged: false,
    };
  }
  const progressionSummary = migrateEquipmentProgressionV3(c, canMigrateEquipmentOverhaul);
  if (progressionSummary) {
    const prior = c.equipmentMigrationSummary || equipmentMigrationSummary();
    c.equipmentMigrationSummary = {
      ...prior,
      version:EQUIPMENT_PROGRESSION_VERSION,
      modifiedItems:(Number(prior.modifiedItems) || 0) + progressionSummary.modifiedItems,
      socketCapacityChanges:(Number(prior.socketCapacityChanges) || 0) + progressionSummary.socketCapacityChanges,
      removedProperties:(Number(prior.removedProperties) || 0) + progressionSummary.removedProperties,
      rescaledProperties:(Number(prior.rescaledProperties) || 0) + progressionSummary.rescaledProperties,
      recoveredGems:(Number(prior.recoveredGems) || 0) + progressionSummary.recoveredGems,
      recoveredSigils:(Number(prior.recoveredSigils) || 0) + progressionSummary.recoveredSigils,
      recoveryItems:c.equipmentRecovery.length,
      acknowledged:false,
    };
  }
  const covenantSummary = migrateCharacterCovenantStats(c);
  if (covenantSummary) {
    const prior = c.equipmentMigrationSummary || equipmentMigrationSummary();
    c.equipmentMigrationSummary = {
      ...prior,
      modifiedItems:(Number(prior.modifiedItems) || 0) + covenantSummary.modifiedItems,
      removedProperties:(Number(prior.removedProperties) || 0) + covenantSummary.removedProperties,
      covenantItemsStandardized:(Number(prior.covenantItemsStandardized) || 0) + covenantSummary.covenantItemsStandardized,
      recoveryItems:c.equipmentRecovery.length,
      acknowledged:false,
    };
  }
  const armorSummary = migrateCharacterArmorScaling(c);
  if (armorSummary) {
    const prior = c.equipmentMigrationSummary || equipmentMigrationSummary();
    c.equipmentMigrationSummary = {
      ...prior,
      modifiedItems:(Number(prior.modifiedItems) || 0) + armorSummary.modifiedItems,
      rescaledProperties:(Number(prior.rescaledProperties) || 0) + armorSummary.rescaledProperties,
      armorBaseChanges:(Number(prior.armorBaseChanges) || 0) + armorSummary.armorBaseChanges,
      recoveryItems:c.equipmentRecovery.length,
      acknowledged:false,
    };
  }
  const statNormalizationSummary = migrateCharacterStatNormalization(c, canMigrateEquipmentOverhaul);
  if (statNormalizationSummary) {
    const prior = c.equipmentMigrationSummary || equipmentMigrationSummary();
    c.equipmentMigrationSummary = {
      ...prior,
      modifiedItems:(Number(prior.modifiedItems) || 0) + statNormalizationSummary.modifiedItems,
      rescaledProperties:(Number(prior.rescaledProperties) || 0) + statNormalizationSummary.rescaledProperties,
      recoveryItems:c.equipmentRecovery.length,
      acknowledged:false,
    };
  }
  delete c.sealT;
  delete c.unsealed;
  c.townVictoryFireworksDone = !!c.townVictoryFireworksDone;
  c.townVictoryFireworksPending = !!c.townVictoryFireworksPending && !c.townVictoryFireworksDone;
  const savedDepth = Number(c.depth);
  c.depth = Number.isFinite(savedDepth) ? Math.max(1, Math.min(MAX_DEPTH, Math.floor(savedDepth))) : 1;
  if (c.depth > TOWN_REWARD_MAX_DEPTH) c.blessing = null;
  if (!Array.isArray(c.sigilDropLevels)) c.sigilDropLevels = [];
  else c.sigilDropLevels = c.sigilDropLevels.filter((key) => typeof key === 'string');
  const savedDeepest = Number(c.deepest);
  c.deepest = Number.isFinite(savedDeepest) ? Math.max(0, Math.min(MAX_DEPTH, Math.floor(savedDeepest))) : 0;
  // Preserve this character's pre-timer Endgame access exactly once. Older
  // builds advanced the regular depth fields on exit, so migrate that
  // character's already-earned boundary into the dedicated key before the new
  // timed-completion rules take over. The account-wide Velscour victory record
  // unlocks account features, but must never grant campaign depth to a hero.
  const savedEndgameUnlock = Number(c.endgameHighestUnlockedDepth);
  const legacyEndgameProgress = Math.max(c.depth > FINAL_DEPTH ? c.depth : 0, c.deepest > FINAL_DEPTH ? c.deepest + 1 : 0);
  const endgameUnlock = Math.min(MAX_DEPTH, Math.max(
    Number.isFinite(savedEndgameUnlock) ? Math.floor(savedEndgameUnlock) : 0,
    legacyEndgameProgress,
  ));
  if (endgameUnlock > FINAL_DEPTH) c.endgameHighestUnlockedDepth = endgameUnlock;
  else delete c.endgameHighestUnlockedDepth;
  migrateToLv100Rebalance(c);
  const expMarks = c.experienceMarks && typeof c.experienceMarks === 'object' && !Array.isArray(c.experienceMarks) ? c.experienceMarks : {};
  const earnedMarks = Number(expMarks.earned), progressXp = Number(expMarks.xp);
  c.experienceMarks = {
    earned: Number.isFinite(earnedMarks) ? Math.max(0, Math.floor(earnedMarks)) : 0,
    xp: Number.isFinite(progressXp) ? Math.max(0, progressXp) : 0,
  };
  c.experienceMarksAccountMigrationV2 = c.experienceMarksAccountMigrationV2 === true;
  c.infernalMarkReconciliationV1 = c.infernalMarkReconciliationV1 === true;
  c.dungeonAffixes = normalizeDungeonAffixIds(c.dungeonAffixes);
  c.nextAffixes = normalizeDungeonAffixIds(c.nextAffixes);
  const greedLevel = Math.max(0, Math.min(5, Math.floor(Number(c.greedLevel ?? c.greed) || 0)));
  c.greedLevel = c.greed = greedLevel;
  if (!c.greedSystemV1) {
    const existing = c.dungeonAffixes.length ? c.dungeonAffixes : c.nextAffixes;
    let ids = normalizeDungeonAffixIds(existing).slice(0, greedLevel);
    while (ids.length < greedLevel) {
      const next = chooseDungeonAffix(ids);
      if (!next) break;
      ids.push(next.id);
    }
    c.dungeonAffixes = ids;
    c.nextAffixes = [...ids];
    c.greedSystemV1 = true;
  }
  delete c.affixStreak;
  delete c.affixBiome;
  if (c.depth <= FINAL_DEPTH) { c.dungeonAffixes = []; c.nextAffixes = []; c.greedAffixPreview = null; }
  if (c.greedAffixPreview && typeof c.greedAffixPreview === 'object') {
    const preview = c.greedAffixPreview;
    const level = Math.max(0, Math.min(5, Math.floor(Number(preview.level) || 0)));
    const depth = Math.floor(Number(preview.depth) || 0);
    const environment = typeof preview.environment === 'string' ? preview.environment : '';
    let ids = normalizeDungeonAffixIds(preview.ids).slice(0, level);
    while (depth > FINAL_DEPTH && ids.length < level) {
      const next = chooseDungeonAffix(ids);
      if (!next) break;
      ids.push(next.id);
    }
    c.greedAffixPreview = depth > FINAL_DEPTH && level === greedLevel && environment ? { level, depth, environment, ids } : null;
  } else c.greedAffixPreview = null;
  if (c.depth > FINAL_DEPTH && greedLevel > 0 && !c.greedAffixPreview) {
    let ids = normalizeDungeonAffixIds(c.dungeonAffixes.length ? c.dungeonAffixes : c.nextAffixes).slice(0, greedLevel);
    while (ids.length < greedLevel) {
      const next = chooseDungeonAffix(ids);
      if (!next) break;
      ids.push(next.id);
    }
    c.dungeonAffixes = [...ids];
    c.nextAffixes = [...ids];
    c.greedAffixPreview = { level: greedLevel, depth: c.depth, environment: c.nextBiome || 'random', ids: [...ids] };
  }
  const cleanGreedPreviews = {};
  const savedGreedPreviews = c.greedAffixPreviews && typeof c.greedAffixPreviews === 'object' && !Array.isArray(c.greedAffixPreviews) ? c.greedAffixPreviews : {};
  for (const [key, value] of Object.entries(savedGreedPreviews).slice(-72)) {
    const match = /^(\d+)\|([^|]+)\|([0-5])$/.exec(key);
    if (!match || Number(match[1]) <= FINAL_DEPTH || !Array.isArray(value)) continue;
    const level = Number(match[3]);
    const ids = normalizeDungeonAffixIds(value).slice(0, level);
    while (ids.length < level) {
      const next = chooseDungeonAffix(ids);
      if (!next) break;
      ids.push(next.id);
    }
    if (ids.length === level) cleanGreedPreviews[key] = ids;
  }
  c.greedAffixPreviews = cleanGreedPreviews;
  const savedGreedDestinations = c.greedPortalDestinations && typeof c.greedPortalDestinations === 'object' && !Array.isArray(c.greedPortalDestinations) ? c.greedPortalDestinations : {};
  c.greedPortalDestinations = Object.fromEntries(Object.entries(savedGreedDestinations)
    .filter(([depth, environment]) => Number.isInteger(Number(depth)) && Number(depth) > FINAL_DEPTH && typeof environment === 'string' && environment.length > 0 && !environment.includes('|'))
    .slice(-32));
  c.potions = Object.assign({ hp: 0, mp: 0, rejuv: 0, fury: 0 }, c.potions);
  setPotionCounts(c, c.potions);
  c.cleared = c.cleared || {};
  // If the browser closed mid-challenge, the temporary world is not resumed on reload.
  // Restore the saved progression context before town entry can infer any campaign clears.
  if (c.heresyEncounterContext) restoreHeresyProgression(c, c.heresyEncounterContext);
  c.heresyEncounterContext = null;
  // Existing characters who already reached the Act II milestone should never be auto-teleported
  // by this update. Fresh characters keep the one-time arrival available until their first clear.
  if (typeof c.act2AutoTravelDone !== 'boolean') {
    c.act2AutoTravelDone = !!(c.visitedAct2Town || c.deepest >= 25 || c.cleared[25]);
  }
  c.act2AutoTravelDone = !!c.act2AutoTravelDone;
  c.visitedAct2Town = !!c.visitedAct2Town;
  c.visitedAct3Town = !!c.visitedAct3Town;
  c.visitedAct4Town = !!c.visitedAct4Town;
  if (typeof c.act3AutoTravelDone !== 'boolean') {
    c.act3AutoTravelDone = !!(c.visitedAct3Town || c.deepest >= 50 || c.cleared[50]);
  }
  c.act3AutoTravelDone = !!c.act3AutoTravelDone;
  if (typeof c.act4AutoTravelDone !== 'boolean') {
    c.act4AutoTravelDone = !!(c.visitedAct4Town || c.deepest >= 75 || c.cleared[75]);
  }
  c.act4AutoTravelDone = !!c.act4AutoTravelDone;
  if (!['act1', 'act2', 'act3', 'act4'].includes(c.lastTown)) c.lastTown = c.deepest >= 75 ? 'act4' : c.deepest >= 50 || c.cleared[50] ? 'act3' : c.visitedAct2Town ? 'act2' : 'act1';
  // Existing endgame characters already passed the Act IV unlock milestone;
  // return them to the new official Act IV home without changing progression.
  if (c.deepest >= 75 || c.cleared[75]) c.lastTown = 'act4';
  c.wandererBounties = c.wandererBounties && typeof c.wandererBounties === 'object' && !Array.isArray(c.wandererBounties) ? c.wandererBounties : {};
  c.npcEncounterDepths = c.npcEncounterDepths && typeof c.npcEncounterDepths === 'object' && !Array.isArray(c.npcEncounterDepths) ? c.npcEncounterDepths : {};
  c.treasureImpDepths = Array.isArray(c.treasureImpDepths)
    ? [...new Set(c.treasureImpDepths.map(Number).filter((depth) => Number.isInteger(depth) && depth > 0))]
    : [];
  c.treasureImpGuaranteedAreas = Array.isArray(c.treasureImpGuaranteedAreas)
    ? [...new Set(c.treasureImpGuaranteedAreas.filter((key) => typeof key === 'string' && key.length > 0))]
    : [];
  c.treasureImpRandomAreas = Array.isArray(c.treasureImpRandomAreas)
    ? [...new Set(c.treasureImpRandomAreas.filter((key) => typeof key === 'string' && key.length > 0))]
    : [];
  const cleanImpTimers = (timers) => Object.fromEntries(Object.entries(timers && typeof timers === 'object' && !Array.isArray(timers) ? timers : {})
    .filter(([key, seconds]) => typeof key === 'string' && key.length > 0 && Number.isFinite(Number(seconds)) && Number(seconds) >= 0)
    .map(([key, seconds]) => [key, Math.min(120, Number(seconds))]));
  c.treasureImpGuaranteedPending = cleanImpTimers(c.treasureImpGuaranteedPending);
  c.treasureImpRandomCheckedAreas = Array.isArray(c.treasureImpRandomCheckedAreas)
    ? [...new Set(c.treasureImpRandomCheckedAreas.filter((key) => typeof key === 'string' && key.length > 0))]
    : [];
  c.treasureImpRandomPending = cleanImpTimers(c.treasureImpRandomPending);
  c.treasureImpTutorialShown = !!c.treasureImpTutorialShown;
  c.seaOfSandRuns = c.seaOfSandRuns || {};
  c.darkForestRuns = c.darkForestRuns || {};
  c.breach = Object.assign({ best: 0, cleared: {}, campaignCleared: {}, activeCampaign: null }, c.breach); // THE ETERNAL BREACH: per-character progress
  if (!c.breach.cleared || typeof c.breach.cleared !== 'object' || Array.isArray(c.breach.cleared)) c.breach.cleared = {};
  if (!c.breach.campaignCleared || typeof c.breach.campaignCleared !== 'object' || Array.isArray(c.breach.campaignCleared)) c.breach.campaignCleared = {};
  for (const act of [1, 2, 3, 4]) c.breach.campaignCleared[act] = !!c.breach.campaignCleared[act];
  const breachActDepth = { 1: 13, 2: 38, 3: 63, 4: 88 };
  if (!c.breach.activeCampaign || breachActDepth[c.breach.activeCampaign.act] !== c.breach.activeCampaign.depth) c.breach.activeCampaign = null;
  if (c.breach.activeCampaign && c.breach.campaignCleared[c.breach.activeCampaign.act]) c.breach.activeCampaign = null;
  // Preserve legacy Rift history during the Infinite Endgame migration.
  c.heresy = Object.assign({ on: [] }, c.heresy); if (!Array.isArray(c.heresy.on)) c.heresy.on = [];
  c.rifts = Object.assign({ open: 1, best: 0, cleared: {}, bestTime: {}, runs: 0, fails: 0, deaths: 0 }, c.rifts); c.rifts.open = Math.max(1, c.rifts.open | 0);
  c.keys = Math.max(0, c.keys | 0);
  c.phobosExpedition = Object.assign({ bestDepth: 0, runs: 0, clears: 0, totalKills: 0, totalGold: 0, active: null }, c.phobosExpedition);
  c.phobosExpedition.bestDepth = Math.max(0, Math.floor(Number(c.phobosExpedition.bestDepth) || 0));
  c.phobosExpedition.runs = Math.max(0, Math.floor(Number(c.phobosExpedition.runs) || 0));
  c.phobosExpedition.clears = Math.max(0, Math.floor(Number(c.phobosExpedition.clears) || 0));
  c.phobosExpedition.totalKills = Math.max(0, Math.floor(Number(c.phobosExpedition.totalKills) || 0));
  c.phobosExpedition.totalGold = Math.max(0, Math.floor(Number(c.phobosExpedition.totalGold) || 0));
  c.phobosExpedition.active = normalizePhobosExpeditionState(c.phobosExpedition.active);
  c.unbound = Object.assign({ wins: 0, best: 0 }, c.unbound);
  c.unboundExploration = Object.assign({ depth: 1, deepest: 1, cleared: {} }, c.unboundExploration);
  c.unboundExploration.depth = Math.min(100, Math.max(1, c.unboundExploration.depth | 0 || 1));
  c.unboundExploration.deepest = Math.min(100, Math.max(1, c.unboundExploration.deepest | 0 || 1));
  if (c.marks && typeof c.marks === 'object') {
    c.marks = {
      pts: Math.max(0, Math.floor(Number(c.marks.pts) || 0)),
      xp: Math.max(0, Number(c.marks.xp) || 0),
      spent: {
        life: Math.max(0, Math.floor(Number(c.marks.spent?.life) || 0)),
        crit: Math.max(0, Math.floor(Number(c.marks.spent?.crit) || 0)),
        mf: Math.max(0, Math.floor(Number(c.marks.spent?.mf) || 0)),
        rift: Math.max(0, Math.floor(Number(c.marks.spent?.rift) || 0)),
      }
    };
  }
  c.granted = c.granted || {};
  c.skills = c.skills || {};
  c.skillPoints = Math.max(0, c.skillPoints | 0);
  // Migrate pruned or out-of-class skill IDs: refund spent skill points, preserve free grants on valid skills
  for (const [id, rawLv] of Object.entries(c.skills)) {
    const lv = Math.max(0, rawLv | 0);
    const sk = SKILLS[id];
    if (!sk || sk.classId !== c.classId || lv <= 0) {
      const paid = Math.max(0, lv - (c.granted[id] ? 1 : 0));
      c.skillPoints += paid;
      delete c.skills[id];
      delete c.granted[id];
    } else if (lv > MAX_SKILL_LEVEL) {
      c.skillPoints += lv - MAX_SKILL_LEVEL;
      c.skills[id] = MAX_SKILL_LEVEL;
    } else {
      c.skills[id] = lv;
    }
  }
  for (const gid of Object.keys(c.granted)) {
    if (!SKILLS[gid] || SKILLS[gid].classId !== c.classId) delete c.granted[gid];
  }
  // Legacy one-time reset from the older boss-clear skill point system.
  if (!c.skillRespecV1) {
    c.skills = {};
    c.granted = {};
    c.skillPoints = Math.max(1, Math.min(MAX_LEVEL, Number(c.level) | 0));
    c.bar = Array(BAR_SIZE).fill(null);
    c.skillRespecV1 = true;
  }
  // One-time free respec for the skill requirement update. Preserve unspent points,
  // refund paid ranks, and clear stale bar assignments to skills that are no longer learned.
  if (!c.skillRespecV2) {
    const spentPoints = Object.entries(c.skills).reduce((total, [id, rawLv]) => {
      const lv = Math.max(0, rawLv | 0);
      const freeRanks = c.granted[id] ? Math.min(1, lv) : 0;
      return total + Math.max(0, lv - freeRanks);
    }, 0);
    c.skillPoints += spentPoints;
    c.skills = {};
    c.granted = {};
    c.bar = Array(BAR_SIZE).fill(null);
    c.skillRespecV2 = true;
  }
  // One-time level-only skill progression reset. Earlier versions granted skill points for
  // boss/depth clears, so reset allocations and derive the balance solely from the hero's level.
  // Level 1 retains its original starting point; every subsequent point comes from a level-up.
  if (!c[SKILL_POINT_LEVEL_RESET]) {
    c.skills = {};
    c.granted = {};
    const level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(c.level) || 1)));
    c.skillPoints = level;
    c.bar = Array(BAR_SIZE).fill(null);
    c[SKILL_POINT_LEVEL_RESET] = true;
  }
  c.talents = c.talents || {};
  if (!Number.isInteger(c.talentPoints)) {
    const earnedTalents = Math.floor((c.level || 1) / 5);
    const spentTalents = Object.values(c.talents).reduce((acc, v) => acc + (Number(v) || 0), 0);
    c.talentPoints = Math.max(0, earnedTalents - spentTalents);
  }
  c.talentPoints = Math.max(0, c.talentPoints | 0);
  // Migrate overhauled talent IDs, ranks, and prerequisite/choice constraints: refund orphaned points cleanly
  for (const [tid, rawRk] of Object.entries(c.talents)) {
    const rk = Math.max(0, rawRk | 0);
    const node = TALENTS[tid];
    if (!node || node.classId !== c.classId || rk <= 0) {
      c.talentPoints += rk;
      delete c.talents[tid];
    } else if (rk > node.maxRank) {
      c.talentPoints += rk - node.maxRank;
      c.talents[tid] = node.maxRank;
    } else {
      c.talents[tid] = rk;
    }
  }
  for (let row = 0; row <= 4; row++) {
    for (const [tid, rk] of Object.entries(c.talents)) {
      const node = TALENTS[tid];
      if (!node || node.row !== row) continue;
      if ((c.level || 1) < node.reqLevel || isTalentLockedByChoice(c, node) || !isTalentPrereqMet(c, node)) {
        c.talentPoints += rk;
        delete c.talents[tid];
      }
    }
  }
  c.tips = c.tips || {};
  c.skillTutorialSeen = !!c.skillTutorialSeen && Object.values(c.skills || {}).some((level) => level > 0);
  c.critterTutorialSeen = c.critterTutorialSeen ?? !!c.tips.critter;
  c.critterArrowEncounters = Math.max(0, Math.min(8, c.critterArrowEncounters | 0));
  if (c.classId === 'barbarian') c.rage = Math.max(0, Math.min(100, Number(c.rage) || 0));
  if (c.hearth === undefined) c.hearth = 1;
  c.homunculus = c.homunculus || { talks: 0, chapter: 0, told: [], recap: [] }; // the blacksmith's axe story (game/homunculus.js)
  c.mastery = c.mastery || {}; // skill mastery: {skillId: [level 1-1000, xp]}
  c.comm = c.comm || { open: [], done: [] }; // Town Commissions (game/commissions.js)
  // "+N Weapon Damage" moved onto the weapon damage curve: old lines keep their roll, at the new scale
  if (!c.wdmg) { eachGear(c, (it) => { for (const a of it.affixes || []) if (a.s === 'flatDmg') rescaleFlatDmg(it, a); }); c.wdmg = 1; }
  // Sky Battle cut scenes watched ('<story or base>:<scene>'): seen ones play at 20x. A hero who fought one before this
  // was kept has seen the weathers' scenes.
  if (!c.skySeen) c.skySeen = c.lastSkyVariant ? Object.fromEntries(['intro', 'mid', 'parley', 'hooks', 'victory'].map((n) => [`base:${n}`, 1])) : {};
  // the Pirate Seas (game/seabattle.js): sea battles won ('<id>': 1, one of Tolland's bells each) and cut scenes watched
  // ('cine:<scene>'); the count of bells rung; the battle fought last (never the next one, if there's a choice)
  if (!c.seaSeen || typeof c.seaSeen !== 'object') c.seaSeen = {};
  c.seaBells = Math.max(0, Math.floor(Number(c.seaBells) || 0));
  // sea battles won in all (Brask's first-win line plays once): a hero from before this kept counts the ones in seaSeen
  if (!(c.seaWins >= 0)) c.seaWins = Object.keys(c.seaSeen).filter((k) => !k.startsWith('cine:')).length;
  if (typeof c.lastSeaVariant !== 'string') c.lastSeaVariant = null;
  for (const s of ['ring1', 'ring2', 'ring3', 'ring4']) if (!(s in c.equip)) c.equip[s] = null;
  c.vanity = Object.assign({ head: null, body: null, weapon: null, offhand: null }, c.vanity); // looks only: worn over the real gear, no stats
  c.hideHelm = !!c.hideHelm;
  c.macros = migrateMacros(c.macros);
  for (const m of c.macros) {
    if (Array.isArray(m.skills)) m.skills = m.skills.filter((id) => SKILLS[id] && SKILLS[id].classId === c.classId);
  }
  if (c.townSeed === undefined) c.townSeed = (Math.random() * 1e9) | 0;
  if (!Array.isArray(c.biomeBag)) c.biomeBag = [];
  if (!Number.isInteger(c.overworldMisses)) c.overworldMisses = 0;
  c.overworldMisses = Math.max(0, Math.min(3, c.overworldMisses));
  if (!('overworldLastVisit' in c)) c.overworldLastVisit = c.lastBiome ? String(c.depth) + ':' + c.lastBiome : null;
  c.bar = migrateBar(c.bar); // old 10- and 15-slot bars -> 14 (LMB, 1-9, 0, -, =, RMB)
  c.bar = c.bar.map((id) => (id && SKILLS[id] && SKILLS[id].classId === c.classId && c.skills[id] > 0 ? id : null));
  if (!c.bar[0]) {
    const clsSkills = CLASS_SKILLS[c.classId] || [];
    const def = clsSkills.find((s) => s.m.free && c.skills[s.id] > 0) || clsSkills.find((s) => c.skills[s.id] > 0);
    if (def) c.bar[0] = def.id;
  }
  fixBag(c); // 6 rows, plus any bought
  fixGemBag(c);
  fixStash(c);
  fixJewelBox(c);
  for (const item of [...Object.values(c.equip || {}), ...(c.bag || []), ...(c.stash || [])]) if (item?.type === 'potion') {
    item.rank = Math.max(1, Math.min(20, Math.floor(Number(item.rank) || 1)));
    item.name = potionName(item.kind, item.rank);
  }
  const socketMigration = migrateEquipmentSocketCapacity(c);
  if (socketMigration) {
    const prior = c.equipmentMigrationSummary || equipmentMigrationSummary();
    c.equipmentMigrationSummary = {
      ...prior,
      version:EQUIPMENT_PROGRESSION_VERSION,
      modifiedItems:(Number(prior.modifiedItems) || 0) + socketMigration.modifiedItems,
      socketCapacityChanges:(Number(prior.socketCapacityChanges) || 0) + socketMigration.socketCapacityChanges,
      recoveredGems:(Number(prior.recoveredGems) || 0) + socketMigration.recoveredGems,
      recoveredSigils:(Number(prior.recoveredSigils) || 0) + socketMigration.recoveredSigils,
      recoveryItems:c.equipmentRecovery.length,
      acknowledged:false,
    };
  }
  migrateCharacterSkillAugments(c);
  migrateClassWeaponEquipment(c);
  // Existing Covenant item properties retain their own one-time compatibility migration above.
  // Migrate legacy gems from c.bag into c.gemBag (or overflow into c.jewelBox)
  for (let i = 0; i < c.bag.length; i++) {
    const it = c.bag[i];
    if (!it || it.type !== 'gem') continue;
    const same = c.gemBag.find((b) => b && b.type === 'gem' && b.gem === it.gem && b.tier === it.tier);
    if (same) {
      same.count = (same.count || 1) + (it.count || 1);
      c.bag[i] = null;
      continue;
    }
    const freeGem = c.gemBag.findIndex((b) => !b);
    if (freeGem >= 0) {
      c.gemBag[freeGem] = it;
      c.bag[i] = null;
      continue;
    }
    // Once the shared Jewel Box migration is complete, keep overflow in the
    // character's bag. It remains visible and can be deposited manually; this
    // avoids writing it to a retired per-character vault during save loading.
    if (!jewelBoxMigrationComplete()) {
      const sameJb = c.jewelBox.find((b) => b && b.type === 'gem' && b.gem === it.gem && b.tier === it.tier);
      if (sameJb) {
        sameJb.count = (sameJb.count || 1) + (it.count || 1);
        c.bag[i] = null;
        continue;
      }
      const freeJb = c.jewelBox.findIndex((b) => !b);
      if (freeJb >= 0) {
        c.jewelBox[freeJb] = it;
        c.bag[i] = null;
      }
    }
  }
  // Remap orphaned ring skill augments from pruned 80-skill trees onto valid augmentable skills in the same tree/class
  for (const it of [...Object.values(c.equip || {}), ...(c.bag || []), ...(c.stash || [])]) {
    if (!it || !Array.isArray(it.aug)) continue;
    let remapped = false;
    for (const a of it.aug) {
      if (a && a.sk && !SKILLS[a.sk]) {
        const parts = String(a.sk).split('.');
        const targetCls = CLASS_SKILLS[parts[0]] ? parts[0] : c.classId;
        const targetTree = Number(parts[1]) || 0;
        const oldIdx = Number(parts[2]) || 0;
        const allPool = (CLASS_SKILLS[targetCls] || []).filter((skill) => augmentSkillEligible(a.id, skill));
        const treePool = allPool.filter((s) => s.tree === targetTree);
        const pool = treePool.length ? treePool : allPool;
        if (pool.length) {
          a.sk = pool[oldIdx % pool.length].id;
          remapped = true;
        }
      }
    }
    if (remapped && (it.slot === 'ring' || it.slot === 'necklace') && it.rname && !it.uname && it.aug[0] && AUGMENTS[it.aug[0].id]) {
      it.rname = `${AUGMENTS[it.aug[0].id].word} ${it.baseName} of ${augTarget(it.aug[0])}`;
    }
  }
  if (!Array.isArray(c.tabs)) c.tabs = [];
  while (c.tabs.length < TAB_SLOTS) c.tabs.push(null);
  if (!Number.isInteger(c.tabAt) || c.tabAt < 0 || c.tabAt >= TAB_SLOTS) c.tabAt = 0;
  // body armor and helmets of the first Paladin art pack: their look now comes from the gear art
  for (const it of [...Object.values(c.equip), ...c.bag]) if (it && it.art && (it.slot === 'body' || it.slot === 'head')) { delete it.art; delete it.artCls; }
  // the generated biome natives (bn_) are gone: a nemesis wearing one takes a look from its next level
  if (c.nemesis && typeof c.nemesis.art === 'string' && c.nemesis.art.startsWith('bn_')) { c.nemesis.art = null; c.nemesis.swap = null; }
  // Refund the legacy Mark price for town-vault rows once per hero and once for
  // the shared Reliquary. The account-wide ledger and Mark wallet are written together.
  const expandedRows = (items, cols, base, max) => Math.max(0, Math.min(max, Math.ceil((Array.isArray(items) ? items.length : 0) / cols)) - base);
  const heroMarks = c.storageMarkRefundV1 ? 0 : expandedRows(c.stash, 10, 30, 60) * 10 + expandedRows(c.jewelBox, 10, 30, 60) * 5;
  // This account-wide portion runs even for a newly created hero: the Reliquary is
  // shared, so it must not depend on which character is loaded first after the update.
  const vault = reliquary();
  const reliquaryMarks = (vault.tabs || []).reduce((sum, tab) => sum + expandedRows(tab, 12, 8, 16) * 10, 0);
  refundStorageMarks({ heroId: c.id, heroMarks, reliquaryMarks });
  c.storageMarkRefundV1 = true;
  if (jewelBoxMigrationComplete()) c.jewelBox = [];
  if (rangerRepair.ambiguous) c[RANGER_ACT2_REPAIR_PENDING] = true;
  if (rangerRepair.auto && !c[RANGER_ACT2_REPAIR_DONE]) {
    applyRangerAct2Progression(c);
    // The migrated copy is written immediately. If storage rejects it, the
    // original save remains intact and the verified backup allows a safe retry.
    if (!writeSave(c)) console.warn('The Ranger progression repair is backed up but could not yet be saved; it will retry on the next load.');
  } else if (rangerRepair.ambiguous) {
    // Persist only a review marker; the character-specific confirmation screen
    // performs the repair after the player selects the correct Ranger.
    writeSave(c);
  }
  const endgameRotationChanged = migrateSavedEndgameRotation(c);
  recoverReliquaryGoldTransfer(c, writeSave);
  persistCovenantCodexMigration();
  if (endgameRotationChanged && !writeSave(c)) console.warn('The saved Endgame dungeon rotation could not be refreshed yet; it will be sanitized again on the next load.');
  return c;
}
