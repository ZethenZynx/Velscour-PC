import assert from 'node:assert/strict';
import { migrate, newCharData } from '../../src/game/save.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};
globalThis.sessionStorage = globalThis.localStorage;

const c = newCharData('ranger', 'Save compatibility');
c.depth = 38; c.deepest = 37; c.breach = { best: 9, cleared: { 4: 1 }, deaths: 2 };
migrate(c);
assert.equal(c.depth, 38);
assert.equal(c.deepest, 37);
assert.equal(c.breach.best, 9, 'legacy repeatable Breach progress remains intact');
assert.deepEqual(c.breach.cleared, { 4: 1 }, 'legacy repeatable Breach clear records remain intact');
assert.deepEqual(c.breach.campaignCleared, { 1: false, 2: false, 3: false, 4: false }, 'legacy characters receive independent campaign flags without retroactive clears');
assert.equal(c.breach.activeCampaign, null);

c.breach.campaignCleared[2] = true;
c.breach.activeCampaign = { act: 3, depth: 63 };
migrate(c);
assert.equal(c.breach.campaignCleared[2], true, 'existing character campaign progress persists');
assert.deepEqual(c.breach.activeCampaign, { act: 3, depth: 63 }, 'a valid saved campaign encounter can be resumed');
c.breach.activeCampaign = { act: 2, depth: 101 };
migrate(c);
assert.equal(c.breach.activeCampaign, null, 'invalid/stale campaign encounter metadata is safely discarded');
console.log('Passed legacy Breach save migration, per-character campaign state defaults, and active encounter validation.');
