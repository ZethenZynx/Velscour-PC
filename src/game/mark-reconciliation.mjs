// One-time migration from independent character XP-Mark counters to account progression.
// Lifetime counters are exact reward receipts, so unique character IDs are summed. Partial XP
// cannot be reconciled against cloned/imported saves, so only the largest single remainder is
// carried forward; the complete original saves are backed up before anything is changed.
import { endgame, resetEndgameCache } from './endgame.js';
import { applyMarkProgressXp, markXp } from './marks.js';
import { MAX_LEVEL } from '../data/depth.js';
import { developerRecordingActive, recordDeveloperEvent } from '../core/developer-session.js';

const SAVES_KEY = 'velscour_saves_v1';
const ENDGAME_KEY = 'velscour_endgame_v1';
const MIGRATION_KEY = 'velscour_infernal_marks_account_progress_v2';
const BACKUP_PREFIX = `${MIGRATION_KEY}_backup_`;
const VERSION = 2;

function readJson(raw, fallback, label) {
  if (raw == null) return fallback;
  try { return JSON.parse(raw); }
  catch { throw new Error(`Saved ${label} data is unreadable; account-wide Infernal Mark progression was not changed.`); }
}
function writeRaw(key, raw) {
  if (raw == null) localStorage.removeItem(key);
  else localStorage.setItem(key, raw);
  if (localStorage.getItem(key) !== raw) throw new Error(`Could not verify the ${key} save write.`);
}
function restoreBackup(backup) {
  writeRaw(SAVES_KEY, backup.savesRaw);
  writeRaw(ENDGAME_KEY, backup.endgameRaw);
  resetEndgameCache();
}
function checkedBackup(savesRaw, endgameRaw) {
  const backupKey = `${BACKUP_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const backup = { version: VERSION, savedAt: Date.now(), savesRaw, endgameRaw };
  localStorage.setItem(backupKey, JSON.stringify(backup));
  const saved = readJson(localStorage.getItem(backupKey), null, 'migration backup');
  if (saved?.version !== VERSION || saved.savesRaw !== savesRaw || saved.endgameRaw !== endgameRaw) {
    throw new Error('The original character and account saves could not be verified in the recovery backup; no progression was changed.');
  }
  return { backupKey, backup: saved };
}
function legacyProgress(character) {
  const marks = character.experienceMarks && typeof character.experienceMarks === 'object' && !Array.isArray(character.experienceMarks)
    ? character.experienceMarks : {};
  const earned = Math.max(0, Math.floor(Number(marks.earned) || 0));
  const remainder = Math.max(0, Number(marks.xp) || 0);
  const pendingCappedXp = Number(character.level) >= MAX_LEVEL ? Math.max(0, Number(character.xp) || 0) : 0;
  return { earned, xp: Math.min(Number.MAX_VALUE, remainder + pendingCappedXp) };
}
function stableCharacterKey(character) {
  const created = Number(character.created), classId = String(character.classId || '').trim().toLowerCase(), name = String(character.name || '').trim().toLowerCase();
  return Number.isFinite(created) && created > 0 && classId && name ? `origin:${classId}:${created}:${name}` : '';
}

/** Migrate all previously saved hero progress once, and safely absorb later imported legacy heroes by ID. */
export function migrateAccountWideMarkProgression() {
  if (typeof localStorage === 'undefined') return { ok: false, reason: 'storage-unavailable' };
  let journal = null, backup = null;
  try {
    journal = readJson(localStorage.getItem(MIGRATION_KEY), null, 'migration journal');
    if (journal?.version === VERSION && journal.state === 'prepared') {
      backup = readJson(localStorage.getItem(journal.backupKey), null, 'migration backup');
      if (!backup || backup.version !== VERSION) throw new Error('The prepared migration recovery backup is missing or invalid; no save data was changed.');
      restoreBackup(backup);
    }

    const savesRaw = localStorage.getItem(SAVES_KEY), endgameRaw = localStorage.getItem(ENDGAME_KEY);
    const saves = readJson(savesRaw, [], 'character');
    const rawAccount = readJson(endgameRaw, {}, 'account progression');
    if (!Array.isArray(saves)) throw new Error('Character saves have an unexpected format; no progression was changed.');
    if (rawAccount != null && (typeof rawAccount !== 'object' || Array.isArray(rawAccount))) throw new Error('Account progression has an unexpected format; no progression was changed.');

    resetEndgameCache();
    const normalizedAccount = endgame();
    const previousMigration = normalizedAccount.accountMarkProgressMigrationV2;
    const processedIds = new Set(previousMigration?.processedCharacterIds || []);
    const processedKeys = new Set(previousMigration?.processedCharacterKeys || []);
    const pendingIdentityKeys = new Set();
    const pendingById = new Map();
    for (const character of saves) {
      if (!character || typeof character !== 'object' || Array.isArray(character)) continue;
      if (typeof character.id !== 'string' || !character.id) throw new Error('A saved character has no stable ID; migration stopped to avoid duplicate or lost progression.');
      const identity = stableCharacterKey(character);
      if (character.experienceMarksAccountMigrationV2 === true || processedIds.has(character.id)
        || (identity && (processedKeys.has(identity) || pendingIdentityKeys.has(identity)))) continue;
      if (identity) pendingIdentityKeys.add(identity);
      const prior = pendingById.get(character.id);
      const eligible = Number(character.level) >= MAX_LEVEL;
      const progress = legacyProgress(character);
      if (!prior) pendingById.set(character.id, { id: character.id, name: String(character.name || ''), character, identity, eligible, earned: eligible ? progress.earned : 0, xp: eligible ? progress.xp : 0 });
      else {
        // Duplicate rows with one ID are a single hero; preserve their strongest recorded values once.
        prior.eligible ||= eligible;
        if (!prior.identity && identity) prior.identity = identity;
        if (eligible) {
          prior.earned = Math.max(prior.earned, progress.earned);
          prior.xp = Math.max(prior.xp, progress.xp);
        }
      }
    }
    const pending = [...pendingById.values()];
    const hasLegacyAccountXp = normalizedAccount.marks.xp > 0;
    if (previousMigration?.version === VERSION && pending.length === 0 && !hasLegacyAccountXp) {
      return { ok: true, migrated: false, report: previousMigration.report };
    }

    const created = checkedBackup(savesRaw, endgameRaw);
    backup = created.backup;
    journal = { version: VERSION, state: 'prepared', startedAt: Date.now(), backupKey: created.backupKey };
    localStorage.setItem(MIGRATION_KEY, JSON.stringify(journal));
    if (readJson(localStorage.getItem(MIGRATION_KEY), null, 'migration journal')?.state !== 'prepared') {
      throw new Error('Could not save the migration recovery journal; no progression was changed.');
    }

    const progress = normalizedAccount.marks.experienceProgress;
    const before = { earned: progress.earned, xp: progress.xp, balance: normalizedAccount.marks.pts };
    const addedLifetimeMarks = pending.reduce((sum, row) => sum + (row.eligible ? row.earned : 0), 0);
    const characterRemainders = pending.filter((row) => row.eligible).map((row) => row.xp);
    const existingProgressXp = Math.max(0, Number(progress.xp) || 0);
    const legacySharedXp = Math.max(0, Number(normalizedAccount.marks.xp) || 0);
    const largestCharacterRemainder = characterRemainders.reduce((largest, value) => Math.max(largest, value), 0);

    progress.earned = Math.max(0, Math.floor(progress.earned + addedLifetimeMarks));
    // Do not add character remainders: copied/backup characters can contain the same partial XP.
    progress.xp = Math.max(existingProgressXp, legacySharedXp, largestCharacterRemainder);
    const newlyEarnedMarks = applyMarkProgressXp(progress, 0);
    normalizedAccount.marks.pts += newlyEarnedMarks;
    normalizedAccount.marks.xp = 0;
    normalizedAccount.markXpMigrationV1 = true;

    for (const row of pending) {
      const duplicateRows = saves.filter((c) => c && c.id === row.id);
      for (const character of duplicateRows) {
        character.experienceMarksAccountMigrationV2 = true;
        // The old reconciliation was only a pending-XP receipt marker; the new migration
        // accounts for any saved cap XP against the shared threshold instead.
        character.infernalMarkReconciliationV1 = true;
        if (Number(character.level) >= MAX_LEVEL) character.xp = 0;
      }
      processedIds.add(row.id);
      if (row.identity) processedKeys.add(row.identity);
    }
    const report = {
      version: VERSION, migratedAt: Date.now(),
      charactersProcessed: pending.length,
      eligibleCharacterLifetimeMarksAdded: addedLifetimeMarks,
      eligibleCharacterRemainderCandidates: characterRemainders.length,
      largestCharacterRemainder,
      legacySharedRemainder: legacySharedXp,
      remainderPolicy: 'maximum-single-character-remainder; character remainders are not summed',
      newlyAwardedMarksFromPreservedRemainder: newlyEarnedMarks,
      previousAccountProgress: before,
      currentAccountProgress: { earned: progress.earned, xp: progress.xp, need: markXp(progress.earned), balance: normalizedAccount.marks.pts },
      previousReconciliation: normalizedAccount.infernalMarksReconciliationV1?.version === 1 ? normalizedAccount.infernalMarksReconciliationV1 : null,
    };
    normalizedAccount.accountMarkProgressMigrationV2 = { version: VERSION, processedCharacterIds: [...processedIds], processedCharacterKeys: [...processedKeys], report };

    const nextSavesRaw = JSON.stringify(saves);
    // Preserve unrelated raw account fields while replacing only canonical Mark progression and migration metadata.
    const rawMarks = rawAccount?.marks && typeof rawAccount.marks === 'object' && !Array.isArray(rawAccount.marks) ? rawAccount.marks : {};
    const nextAccount = {
      ...(rawAccount || normalizedAccount),
      marks: {
        ...rawMarks,
        pts: normalizedAccount.marks.pts,
        xp: 0,
        experienceProgress: { earned: progress.earned, xp: progress.xp },
      },
      markXpMigrationV1: true,
      accountMarkProgressMigrationV2: normalizedAccount.accountMarkProgressMigrationV2,
    };
    const nextEndgameRaw = JSON.stringify(nextAccount);
    try {
      writeRaw(SAVES_KEY, nextSavesRaw);
      writeRaw(ENDGAME_KEY, nextEndgameRaw);
      const savedAccount = readJson(localStorage.getItem(ENDGAME_KEY), null, 'updated account progression');
      const savedCharacters = readJson(localStorage.getItem(SAVES_KEY), null, 'updated character saves');
      if (savedAccount?.accountMarkProgressMigrationV2?.version !== VERSION || !Array.isArray(savedCharacters)
        || savedAccount.marks?.experienceProgress?.earned !== progress.earned
        || savedAccount.marks?.experienceProgress?.xp !== progress.xp) {
        throw new Error('The migrated account progression did not pass its read-back validation.');
      }
      journal = { version: VERSION, state: 'complete', completedAt: Date.now(), backupKey: created.backupKey, report };
      localStorage.setItem(MIGRATION_KEY, JSON.stringify(journal));
      if (readJson(localStorage.getItem(MIGRATION_KEY), null, 'migration journal')?.state !== 'complete') throw new Error('Could not persist migration completion.');
      resetEndgameCache();
      if (developerRecordingActive()) recordDeveloperEvent('infernal-mark-progression-migration', report, 'progression');
      return { ok: true, migrated: true, report };
    } catch (error) {
      restoreBackup(backup);
      localStorage.setItem(MIGRATION_KEY, JSON.stringify({ version: VERSION, state: 'prepared', failedAt: Date.now(), backupKey: created.backupKey }));
      throw error;
    }
  } catch (error) {
    console.warn('Account-wide Infernal Mark progression migration was not applied; the original saves and verified backup were preserved.', error);
    resetEndgameCache();
    return { ok: false, error };
  }
}

// Backward-compatible export name for tests and any in-repo callers from the prior migration.
export const reconcileInfernalMarksOnce = migrateAccountWideMarkProgression;
