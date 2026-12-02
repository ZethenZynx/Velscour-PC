import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { heresyChallengeMatches, heresyDifficultyDepth, restoreHeresyProgression, snapshotHeresyProgression } from '../../src/game/heresyprogression.mjs';
import { keyChance } from '../../src/game/unbound.js';

const depthCases = [
  [{ id: 'early', depth: 25, deepest: 24 }, 25],
  [{ id: 'finale', depth: 100, deepest: 99 }, 100],
  [{ id: 'endgame', depth: 250, deepest: 249, endgameHighestUnlockedDepth: 250 }, 250],
  [{ id: 'stale-current', depth: 101, deepest: 200, endgameHighestUnlockedDepth: 250 }, 250],
  [{ id: 'new-hero-on-unlocked-account', depth: 1, deepest: 0 }, 1],
];
for (const [character, expected] of depthCases) {
  assert.equal(heresyDifficultyDepth(character), expected, `${character.id} uses only its own portal progression boundary`);
}

const lowHero = { id: 'low-hero', depth: 25, deepest: 24 };
const highHero = { id: 'high-hero', depth: 250, deepest: 249, endgameHighestUnlockedDepth: 250 };
const cached = { heresyOwner: lowHero.id, heresyChallenge: { effectiveDepth: 25, completed: false } };
assert.equal(heresyChallengeMatches(cached, lowHero, 25), true, 'same hero and depth may resume its active Sanctum');
assert.equal(heresyChallengeMatches(cached, highHero, 250), false, 'a different hero cannot reuse another hero\'s challenge');
assert.equal(heresyChallengeMatches(cached, lowHero, 26), false, 'a changed character progression depth cannot reuse stale enemy scaling');
assert.equal(heresyChallengeMatches({ ...cached, heresyChallenge: { ...cached.heresyChallenge, completed: true } }, lowHero, 25), false,
  'a completed challenge generates a fresh run if entered again');

const context = snapshotHeresyProgression(highHero, null, 'sanctum', 250);
const changed = { ...highHero, depth: 101, deepest: 100, endgameHighestUnlockedDepth: 101, cleared: { 100: true } };
assert.equal(restoreHeresyProgression(changed, context), true);
assert.equal(changed.depth, 250);
assert.equal(changed.deepest, 249);
assert.equal(changed.endgameHighestUnlockedDepth, 250, 'challenge return restores the character-specific Endgame boundary');
assert.equal(restoreHeresyProgression({ ...changed, id: 'other-hero' }, context), false, 'a progression snapshot cannot write to another character');
const olderSnapshot = structuredClone(context);
delete olderSnapshot.progression.endgameHighestUnlockedDepth;
const olderSave = { id: highHero.id, depth: 101, deepest: 100, endgameHighestUnlockedDepth: 180 };
assert.equal(restoreHeresyProgression(olderSave, olderSnapshot), true);
assert.equal(olderSave.endgameHighestUnlockedDepth, 180, 'legacy snapshots do not erase an unlock they never captured');

assert.equal(keyChance({ kind: 'dungeon', depth: 500, heresyChallenge: { kind: 'sanctum' } }, { isRaid: true, raid: {} }), 0,
  'Forbidden Sanctum never awards an Abyssal progression key through high-depth raid-drop logic');

const source = await readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8');
assert.match(source, /maxPortalFloor\(c = G\.char\)[\s\S]*?return heresyDifficultyDepth\(c, MAX_DEPTH\)/,
  'the Portal to the Depths and Sanctum share the same character-only progression boundary');
assert.match(source, /const depth = heresyDifficultyDepth\(c, MAX_DEPTH\)/,
  'challenge world generation uses the authoritative effective character depth without a forced 101 floor');
assert.match(source, /if \(!heresyChallengeMatches\(portal\.challengeWorld, G\.char, effectiveDepth\)\)/,
  'cached Sanctum worlds rebuild when character identity or effective scaling changes');
assert.match(source, /heresy-challenge-generated[\s\S]*?authoritativeProgressionDepth[\s\S]*?highestUnlockedDepth[\s\S]*?enemyLevel[\s\S]*?bossLevel/,
  'unified diagnostics records character inputs, effective depth and enemy/boss levels');

console.log('Forbidden Sanctum difficulty regression passed: per-character campaign/Endgame depths, character switching, stale challenge rebuilds, progression restoration, and no Sanctum Abyssal Keys.');
