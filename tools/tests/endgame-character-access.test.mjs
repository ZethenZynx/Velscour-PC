import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignVictoryRecorded, endgameUnlocked, resetEndgameCache } from '../../src/game/endgame.js';
import { migrate } from '../../src/game/save.js';

const withAccount = async (unlocked, fn) => {
  const prior = globalThis.localStorage;
  const values = new Map([['velscour_endgame_v1', JSON.stringify({ unlocked })]]);
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  resetEndgameCache();
  try { await fn(); }
  finally {
    resetEndgameCache();
    if (prior === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prior;
  }
};

test('account-wide Velscour victory keeps account features unlocked without granting a new hero Endgame access', async () => {
  await withAccount(Date.now(), () => {
    assert.equal(campaignVictoryRecorded(), true, 'account-wide altar unlock remains available');
    assert.equal(endgameUnlocked({ depth: 1, deepest: 0, cleared: {} }), false);
  });
});

test('a character gains Endgame access from their own campaign finale or saved Endgame progression', async () => {
  await withAccount(Date.now(), () => {
    assert.equal(endgameUnlocked({ depth: 101, deepest: 100, cleared: { 100: true } }), true);
    assert.equal(endgameUnlocked({ depth: 46, deepest: 45, endgameHighestUnlockedDepth: 102, cleared: {} }), true);
    assert.equal(endgameUnlocked({ depth: 46, deepest: 45, cleared: {} }), false);
  });
});

test('the account-wide unlock timestamp alone is not treated as character campaign depth', async () => {
  await withAccount(1, () => {
    const newCharacter = { id: 'new', depth: 1, deepest: 0, cleared: {} };
    assert.equal(endgameUnlocked(newCharacter), false);
    assert.equal(newCharacter.depth, 1);
    assert.equal(newCharacter.deepest, 0);
  });
});

test('save migration does not grant a new character Depth 101 from another hero’s account-wide victory', async () => {
  await withAccount(Date.now(), () => {
    const character = migrate({
      id: 'new-ranger', name: 'New Ranger', classId: 'ranger',
      depth: 1, deepest: 0, cleared: {}, equip: {}, bag: [], stash: [],
      skills: {}, talents: {}, attributes: {},
    });
    assert.equal(character.depth, 1);
    assert.equal(character.deepest, 0);
    assert.equal(character.endgameHighestUnlockedDepth, undefined);
    assert.equal(character.cleared[100], undefined);
    assert.equal(endgameUnlocked(character), false);
    assert.equal(campaignVictoryRecorded(), true, 'account-wide victory remains preserved');
  });
});
