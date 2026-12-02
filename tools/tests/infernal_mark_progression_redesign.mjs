import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { G } from '../../src/state.js';

const data = new Map();
globalThis.localStorage = {
  getItem: (key) => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: (key) => data.delete(key),
  key: (index) => [...data.keys()][index] ?? null,
  get length() { return data.size; },
};
data.set('velscour_campaign_overhaul_reset_v1', '1');
data.set('velscour_saves_v1', '[]');
data.set('velscour_endgame_v1', JSON.stringify({
  marksResetVersion: 2, unlocked: 0, markXpMigrationV1: false,
  marks: { pts: 10, xp: 42, spentValue: 0, spent: {}, rewardRemainder: 0 },
}));

const { MAX_LEVEL, xpToNext, Player } = await import('../../src/game/player.js');
const { CLASSES } = await import('../../src/data/classes.js');
const Marks = await import('../../src/game/marks.js');
const Endgame = await import('../../src/game/endgame.js');
const Save = await import('../../src/game/save.js');
const { migrateAccountWideMarkProgression } = await import('../../src/game/mark-reconciliation.mjs');
G.settings = {};
G.ui = { event() {}, refresh() {}, log() {} };
G.world = { kind: 'town', depth: 1, xpBonusPct: 0 };

const migration = migrateAccountWideMarkProgression();
assert.equal(migration.ok, true);
assert.equal(migration.migrated, true);
const hero = { id: 'progress-hero', name: 'Progress Hero', classId: 'ranger', level: MAX_LEVEL, xp: 0, depth: 503, deepest: 502, experienceMarks: { earned: 0, xp: 0 } };
G.char = hero;
G.player = { x: 2, y: 3, recompute() {} };

assert.equal(Marks.markXp(), xpToNext(MAX_LEVEL), 'the first Mark continues the existing level-100 XP curve');
for (let earned = 0; earned < 100; earned++) assert.ok(Marks.markXp(earned + 1) > Marks.markXp(earned), `cost rises after account Mark ${earned + 1}`);
assert.equal(Marks.accountMarkXp().xp, 42, 'legacy shared XP remains account-owned through migration');
assert.equal(Endgame.endgame().marks.xp, 0, 'legacy shared remainder is moved once into the canonical progression field');
assert.equal(Endgame.endgame().markXpMigrationV1, true);
assert.equal(Marks.gainMarkXp(Marks.markXp(0) - 42, G.world, hero), 1, 'level-100 XP earns Marks through the shared progression');
assert.equal(Marks.accountMarkXp().earned, 1);
assert.equal(Marks.accountMarkXp().xp, 0);
assert.equal(hero.experienceMarks.earned, 0, 'current account progression no longer mutates per-character counters');
assert.equal(Endgame.endgame().marks.pts, 11, 'earned XP Mark is added to the existing account wallet');
assert.equal(hero.depth, 503);
assert.equal(hero.deepest, 502);

// Exercise the real Player.gainXp award route for all 19 class definitions.
const classIds = Object.keys(CLASSES);
assert.equal(classIds.length, 19, 'the test covers every registered character class');
for (const classId of classIds) {
  const c = { id: `class-${classId}`, classId, level: MAX_LEVEL, xp: 0, experienceMarks: { earned: 0, xp: 0 } };
  G.char = c;
  const player = Object.create(Player.prototype);
  player.char = c; player.world = G.world; player.st = { xpPct: 0 };
  player.recompute = () => {};
  player.levelUp = () => { throw new Error('level-cap XP must not level the character past 100'); };
  G.player = player;
  const before = Marks.accountMarkXp();
  player.gainXp(Marks.markXp(before.earned) - before.xp, true);
  assert.equal(Marks.accountMarkXp().earned, before.earned + 1, `${classId} advances the shared account counter`);
  assert.equal(Marks.accountMarkXp().xp, 0, `${classId} shares exact threshold handling`);
}

const accountAfterNineteenClasses = Marks.accountMarkXp();
G.char = { id: 'switch-to', classId: classIds[1], level: MAX_LEVEL, experienceMarks: { earned: 900, xp: 900 } };
assert.deepEqual(Marks.capXp(G.char), accountAfterNineteenClasses, 'switching heroes cannot restore stale character counters');
assert.deepEqual(Marks.accountMarkXp(), accountAfterNineteenClasses, 'newly eligible heroes inherit current account progress');

const belowCap = { id: 'below-cap', classId: 'ranger', level: MAX_LEVEL - 1, xp: 0, experienceMarks: { earned: 0, xp: 0 } };
G.char = belowCap;
const ordinaryPlayer = Object.create(Player.prototype);
ordinaryPlayer.char = belowCap; ordinaryPlayer.world = G.world; ordinaryPlayer.st = { xpPct: 0 };
ordinaryPlayer.recompute = () => {};
ordinaryPlayer.levelUp = function () { this.char.level++; };
G.player = ordinaryPlayer;
const beforeBelowCap = Marks.accountMarkXp();
ordinaryPlayer.gainXp(1, true);
assert.equal(belowCap.xp, 1, 'below-cap heroes keep ordinary character XP');
assert.deepEqual(Marks.accountMarkXp(), beforeBelowCap, 'below-cap XP never enters account Mark progression');

const nextNeed = Marks.markXp(accountAfterNineteenClasses.earned);
const preOverflow = Marks.accountMarkXp().xp;
G.char = { id: 'level-transition', classId: 'ranger', level: MAX_LEVEL - 1, xp: xpToNext(MAX_LEVEL - 1) - 10, experienceMarks: { earned: 0, xp: 0 } };
const transition = Object.create(Player.prototype);
transition.char = G.char; transition.world = G.world; transition.st = { xpPct: 0 };
transition.recompute = () => {};
transition.levelUp = function () { this.char.level++; };
G.player = transition;
transition.gainXp(14, true);
assert.equal(G.char.level, MAX_LEVEL);
assert.equal(G.char.xp, 0);
assert.equal(Marks.accountMarkXp().xp, preOverflow + 4, 'level-100 overflow carries into shared account progress');
assert.ok(nextNeed > 0);

// Existing XP modifiers remain part of the amount entering the account progression.
const modifiedHero = { id: 'modified', classId: 'mage', level: MAX_LEVEL, xp: 0, depth: 101 };
G.char = modifiedHero; G.world = { kind: 'dungeon', depth: 101, xpBonusPct: 30 };
const modified = Object.create(Player.prototype);
modified.char = modifiedHero; modified.world = G.world; modified.st = { xpPct: 20 };
modified.recompute = () => {};
modified.gainXp(100, true);
assert.equal(Marks.accountMarkXp().xp, preOverflow + 154, 'existing player and world XP modifiers apply unchanged to post-cap XP');

// Spending Marks and non-XP rewards affect only currency, not the account-wide XP curve.
Endgame.endgame().unlocked = Date.now();
const earnedBeforeDirect = Marks.accountMarkXp().earned, xpBeforeDirect = Marks.accountMarkXp().xp;
assert.equal(Marks.grantMarks(2, 'direct reward', G.world), 2);
assert.equal(Marks.accountMarkXp().earned, earnedBeforeDirect);
assert.equal(Marks.accountMarkXp().xp, xpBeforeDirect);
assert.equal(Marks.purchaseUpgrade('might', 1), 1);
assert.ok(Marks.refundUpgrade('might', 1));
assert.equal(Marks.accountMarkXp().earned, earnedBeforeDirect, 'spending/refunding does not move the XP progression');

const bigHero = { id: 'big', classId: 'mage', level: MAX_LEVEL, xp: 0 };
G.char = bigHero; G.player = { x: 0, y: 0, recompute() {} };
const largeAward = Marks.gainMarkXp(1e30, G.world, bigHero);
assert.ok(largeAward > 50000, 'one large XP award correctly crosses many rising account thresholds');
assert.ok(Number.isFinite(Marks.accountMarkXp().xp) && Marks.accountMarkXp().xp < Marks.markXp(), 'large awards retain a finite sub-threshold remainder');

assert.equal(Save.writeSave(bigHero), true, 'character saves remain writable independently of account progress');
const saved = JSON.parse(data.get('velscour_saves_v1')).find((entry) => entry.id === bigHero.id);
assert.ok(saved, 'the character save pipeline persists the active character');
const savedAccount = JSON.parse(data.get('velscour_endgame_v1'));
const accountSnapshot = structuredClone(savedAccount.marks.experienceProgress);
Endgame.resetEndgameCache();
assert.deepEqual(Marks.accountMarkXp(), { xp: accountSnapshot.xp, earned: accountSnapshot.earned, need: Marks.markXp(accountSnapshot.earned) }, 'account progression survives a save reload');
const progressBeforeDelete = Marks.accountMarkXp();
Save.deleteSave(bigHero.id);
assert.deepEqual(Marks.accountMarkXp(), progressBeforeDelete, 'deleting a character cannot delete account progression');
assert.equal(Save.listSaves().some((entry) => entry.id === bigHero.id), false, 'the character deletion itself still succeeds');

const newHero = Save.newCharData('ranger', 'New Hero');
assert.equal(newHero.experienceMarksAccountMigrationV2, true, 'new characters do not enter the historical migration');
assert.deepEqual(newHero.experienceMarks, { earned: 0, xp: 0 }, 'new characters carry no independent progression counters');
for (const value of [0, 1, 1000, 1e6, 1e12, Number.MAX_SAFE_INTEGER]) assert.ok(Number.isFinite(Marks.markXp(value)) && Marks.markXp(value) > 0, 'the unchanged requirement curve remains finite');

const [hudSource, inventorySource, marksUiSource] = await Promise.all([
  readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/ui/inventory.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/ui/marks.js', import.meta.url), 'utf8'),
]);
assert.match(hudSource, /account-wide experience Marks/, 'the HUD explains account-wide progression');
assert.match(inventorySource, /Next shared Infernal Mark/, 'Character information reads shared progress');
assert.match(marksUiSource, /const xpProgress = accountMarkXp\(\)/, 'the Marks panel remains populated from below-cap characters');
assert.match(marksUiSource, /share one account progression/, 'the Marks panel tells players progress is shared');

console.log('Account-wide Infernal Mark progression: all 19 Player.gainXp paths, eligibility, XP modifiers, shared switching, overflow, multiple awards, currency independence, migration, persistence, and UI-source checks passed.');
