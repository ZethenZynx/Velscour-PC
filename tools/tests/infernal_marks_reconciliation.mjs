import assert from 'node:assert/strict';
import { G } from '../../src/state.js';

const data = new Map();
let failEndgameWriteOnce = false;
globalThis.localStorage = {
  getItem: (key) => data.get(key) ?? null,
  setItem(key, value) {
    if (failEndgameWriteOnce && key === 'velscour_endgame_v1') { failEndgameWriteOnce = false; throw new Error('simulated storage interruption'); }
    data.set(key, String(value));
  },
  removeItem: (key) => data.delete(key),
  key: (index) => [...data.keys()][index] ?? null,
  get length() { return data.size; },
};
data.set('velscour_campaign_overhaul_reset_v1', '1');

const { MAX_LEVEL, xpToNext } = await import('../../src/game/player.js');
const { markXp } = await import('../../src/game/marks.js');
const { resetEndgameCache, endgame } = await import('../../src/game/endgame.js');
const { migrateAccountWideMarkProgression } = await import('../../src/game/mark-reconciliation.mjs');
const { newCharData } = await import('../../src/game/save.js');
G.settings = {}; G.char = null; G.player = null;
assert.equal(newCharData('ranger', 'Fresh Hero').experienceMarksAccountMigrationV2, true, 'new characters never enter legacy reconciliation');

const firstNeed = markXp(0), legacyNext = markXp(2);
const originalSaves = [
  { id: 'cap-a', name: 'Cap A', classId: 'ranger', created: 1001, level: MAX_LEVEL, xp: 25, experienceMarks: { earned: 2, xp: 500 }, gold: 20 },
  { id: 'cap-b', name: 'Cap B', classId: 'mage', created: 1002, level: MAX_LEVEL, xp: 75, experienceMarks: { earned: 3, xp: 700 }, gold: 30 },
  { id: 'below-cap', name: 'Below Cap', classId: 'paladin', created: 1003, level: MAX_LEVEL - 1, xp: 500, experienceMarks: { earned: 9, xp: 900 }, gold: 40 },
];
const originalEndgame = {
  marksResetVersion: 2, unlocked: 1, markXpMigrationV1: false,
  marks: { pts: 15, xp: 600, spentValue: 6, rewardRemainder: 0.4, spent: { might: 2 } },
};
data.set('velscour_saves_v1', JSON.stringify(originalSaves));
data.set('velscour_endgame_v1', JSON.stringify(originalEndgame));
const originalSavesRaw = data.get('velscour_saves_v1'), originalEndgameRaw = data.get('velscour_endgame_v1');

const migrated = migrateAccountWideMarkProgression();
assert.equal(migrated.ok, true);
assert.equal(migrated.migrated, true);
assert.equal(migrated.report.eligibleCharacterLifetimeMarksAdded, 5, 'unique level-100 earned counters combine; below-cap history does not contribute');
assert.equal(migrated.report.largestCharacterRemainder, 775, 'pending capped character XP is included in its remainder');
const savedSaves = JSON.parse(data.get('velscour_saves_v1'));
assert.equal(savedSaves[0].experienceMarksAccountMigrationV2, true);
assert.equal(savedSaves[1].experienceMarksAccountMigrationV2, true);
assert.equal(savedSaves[2].experienceMarksAccountMigrationV2, true);
assert.deepEqual(savedSaves[0].experienceMarks, originalSaves[0].experienceMarks, 'old records remain archived in the character save and backup');
assert.equal(savedSaves[0].xp, 0, 'invalid post-cap character XP is transferred once');
assert.equal(savedSaves[2].experienceMarks.earned, 9, 'below-cap historical fields are preserved but excluded from the account progression');

const savedAccount = JSON.parse(data.get('velscour_endgame_v1'));
assert.equal(savedAccount.marks.pts, 15, 'migration does not infer earned Marks from wallet balance');
assert.equal(savedAccount.marks.spentValue, 6, 'purchased upgrades remain intact');
assert.equal(savedAccount.marks.rewardRemainder, 0.4);
assert.equal(savedAccount.marks.xp, 0, 'the obsolete shared remainder is retired');
assert.deepEqual(savedAccount.marks.experienceProgress, { earned: 5, xp: 775 }, 'the highest single character remainder is retained without summing duplicates');
assert.equal(savedAccount.markXpMigrationV1, true);
const migrationFlag = savedAccount.accountMarkProgressMigrationV2;
assert.equal(migrationFlag.version, 2);
assert.equal(migrationFlag.processedCharacterIds.length, 3);
assert.equal(migrationFlag.processedCharacterKeys.length, 3, 'immutable creation fingerprints help suppress copies with changed IDs');
const firstJournal = JSON.parse(data.get('velscour_infernal_marks_account_progress_v2'));
const firstBackup = JSON.parse(data.get(firstJournal.backupKey));
assert.equal(firstBackup.savesRaw, originalSavesRaw);
assert.equal(firstBackup.endgameRaw, originalEndgameRaw);
assert.ok(firstNeed > 0 && legacyNext > firstNeed, 'the existing increasing threshold curve remains in force');

const onceSaves = data.get('velscour_saves_v1'), onceEndgame = data.get('velscour_endgame_v1');
assert.equal(migrateAccountWideMarkProgression().migrated, false);
assert.equal(data.get('velscour_saves_v1'), onceSaves, 'the same character history is not migrated twice');
assert.equal(data.get('velscour_endgame_v1'), onceEndgame, 'a second pass does not duplicate Marks or XP');

// A later imported character contributes its confirmed lifetime count once; its remainder competes by max.
const imported = JSON.parse(onceSaves);
imported.push({ id: 'imported-old', name: 'Imported', classId: 'wizard', created: 2001, level: MAX_LEVEL, xp: 0, experienceMarks: { earned: 4, xp: 900 } });
data.set('velscour_saves_v1', JSON.stringify(imported));
const importedResult = migrateAccountWideMarkProgression();
assert.equal(importedResult.migrated, true);
assert.equal(importedResult.report.eligibleCharacterLifetimeMarksAdded, 4);
assert.deepEqual(JSON.parse(data.get('velscour_endgame_v1')).marks.experienceProgress, { earned: 9, xp: 900 });
assert.equal(migrateAccountWideMarkProgression().migrated, false, 'imported character IDs are recorded exactly once');

// Re-importing a backup with the same ID cannot duplicate its lifetime count.
const duplicate = JSON.parse(data.get('velscour_saves_v1'));
duplicate.push({ id: 'cap-a', level: MAX_LEVEL, experienceMarks: { earned: 100, xp: 999999 } });
duplicate.push({ id: 'cap-a-restored-with-new-id', name: 'Cap A', classId: 'ranger', created: 1001, level: MAX_LEVEL, experienceMarks: { earned: 200, xp: 999999 } });
data.set('velscour_saves_v1', JSON.stringify(duplicate));
assert.equal(migrateAccountWideMarkProgression().migrated, false, 'processed character IDs and creation fingerprints suppress restored duplicate backups');
assert.equal(JSON.parse(data.get('velscour_endgame_v1')).marks.experienceProgress.earned, 9);

// Interrupted multi-record writes restore both source records before retrying.
data.clear();
data.set('velscour_campaign_overhaul_reset_v1', '1');
data.set('velscour_saves_v1', JSON.stringify([{ id: 'recovery', level: MAX_LEVEL, xp: firstNeed, experienceMarks: { earned: 0, xp: 0 } }]));
data.set('velscour_endgame_v1', JSON.stringify({ marksResetVersion: 2, marks: { pts: 4, spentValue: 1, spent: {} } }));
const recoverySaves = data.get('velscour_saves_v1'), recoveryEndgame = data.get('velscour_endgame_v1');
resetEndgameCache(); failEndgameWriteOnce = true;
const originalWarn = console.warn; console.warn = () => {};
const interrupted = migrateAccountWideMarkProgression();
console.warn = originalWarn;
assert.equal(interrupted.ok, false, 'a failed save write stops migration');
assert.equal(data.get('velscour_saves_v1'), recoverySaves, 'saved characters are rolled back after account write failure');
assert.equal(data.get('velscour_endgame_v1'), recoveryEndgame, 'account data is rolled back after account write failure');
resetEndgameCache();
const recovered = migrateAccountWideMarkProgression();
assert.equal(recovered.ok, true);
assert.equal(JSON.parse(data.get('velscour_endgame_v1')).marks.pts, 5, 'capped saved XP is awarded once using account threshold progress');
assert.equal(JSON.parse(data.get('velscour_endgame_v1')).marks.experienceProgress.earned, 1);
assert.equal(migrateAccountWideMarkProgression().migrated, false);

console.log('Account Mark migration: lifetime counter reconciliation, highest-remainder policy, backups, rollback/retry, save preservation, late imports, and duplicate suppression passed.');
