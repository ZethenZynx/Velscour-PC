import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deathTauntEntries, DEATH_TAUNT_COUNTS, normalizeDeathTauntHistory, randomDeathTaunt, selectDeathTaunt } from '../../src/game/deathtaunts.js';
import { ARCH } from '../../src/data/enemies.js';

const entries = deathTauntEntries();
assert.equal(randomDeathTaunt(() => 0).id, entries[0].id, 'the non-persistent picker uses the shared dialogue library');
assert.equal(randomDeathTaunt(() => 0.999999).id, entries.at(-1).id, 'the non-persistent picker samples the full shared pool');
const byCategory = (category) => entries.filter((entry) => entry.category === category);
assert.equal(entries.length, 1000, 'library must contain exactly 1,000 entries');
for (const [category, expected] of Object.entries(DEATH_TAUNT_COUNTS)) {
  assert.equal(byCategory(category).length, expected, `${category} count`);
}
const ids = entries.map((entry) => entry.id);
assert.equal(new Set(ids).size, 1000, 'dialogue IDs must be unique');
const normalized = entries.map((entry) => entry.text.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
assert.equal(new Set(normalized).size, 1000, 'dialogue must have no duplicate normalized lines');
for (let i = 0; i < entries.length; i++) {
  const a = new Set(normalized[i].split(' '));
  for (let j = i + 1; j < entries.length; j++) {
    const b = new Set(normalized[j].split(' '));
    let shared = 0;
    for (const word of a) if (b.has(word)) shared++;
    assert.ok(shared / (a.size + b.size - shared) <= 0.65, `near-duplicate dialogue: ${entries[i].id} / ${entries[j].id}`);
  }
}
for (const entry of entries) {
  assert.ok(entry.text.trim().length >= 20, `line too short: ${entry.id}`);
  assert.ok(!/[\r\n]/.test(entry.text), `entry must be one or two continuous sentences: ${entry.id}`);
  assert.ok(!/[{}<>]/.test(entry.text), `entry must be safe for escaped display: ${entry.id}`);
  assert.ok(/[.!?]$/.test(entry.text), `entry must end with sentence punctuation: ${entry.id}`);
  const sentenceCount = (entry.text.match(/[.!?](?=\s|$)/g) || []).length;
  assert.ok(sentenceCount >= 1 && sentenceCount <= 2, `entry must be one or two sentences: ${entry.id}`);
  assert.equal(entry.speaker, ['enemy', 'boss'].includes(entry.category) ? 'enemy' : 'velscour');
}

const actor = { team: 'enemy', arch: 'cultist', name: 'The Ash Prelate', canSpeak: true };
const ordinaryEnemy = selectDeathTaunt({}, actor, {}, null, () => 0);
assert.equal(ordinaryEnemy.category, 'enemy');
assert.equal(ordinaryEnemy.speaker, actor.name);
const bossActor = { ...actor, rank: 'boss' };
const bossTaunt = selectDeathTaunt({}, bossActor, {}, null, () => 0);
assert.equal(bossTaunt.category, 'boss');
assert.equal(bossTaunt.speaker, actor.name);
const muteBeast = selectDeathTaunt({}, { team: 'enemy', arch: 'hound', name: 'Dire Hound' }, {}, null, () => 0);
assert.equal(muteBeast.category, 'creature');
assert.equal(muteBeast.speaker, 'Velscour');
const fireDeath = selectDeathTaunt({}, null, { el: 'fire' }, { depth: 27 }, () => 0);
assert.equal(fireDeath.category, 'circumstance');
assert.equal(entries.find((entry) => entry.id === fireDeath.id)?.group, 'fire');
const unknownDeath = selectDeathTaunt({}, null, {}, null, () => 0);
assert.equal(unknownDeath.speaker, 'Velscour');
assert.equal(ARCH.cultist.speaks, true);
assert.equal(ARCH.demon.speaks, true);
assert.equal(ARCH.velscour.speaks, true);
assert.equal(ARCH.skeleton.speaks, undefined, 'non-speaking creatures must not receive spoken enemy lines');
for (const [arch, data] of Object.entries(ARCH)) {
  assert.ok(data.deathTauntGroup, `archetype ${arch} needs a contextual creature family`);
  assert.ok(entries.some((entry) => entry.category === 'creature' && entry.group === data.deathTauntGroup), `archetype ${arch} has no creature taunts`);
}
const enemies = await readFile(new URL('../../src/game/monster.js', import.meta.url), 'utf8');
assert.ok(enemies.includes('canSpeak: A.speaks === true'), 'speaker capability must flow from actual archetype data');

// One character's compact history records identifiers, not dialogue strings.
const character = {};
const seen = new Set();
for (let i = 0; i < 800; i++) {
  const taunt = selectDeathTaunt(character, null, {}, null, () => 0);
  assert.ok(!seen.has(taunt.id), `Velscour repeated before exhausting its pool at ${i}`);
  seen.add(taunt.id);
  assert.ok(!JSON.stringify(character).includes(taunt.quote), 'save history must not duplicate dialogue text');
}
const afterExhaustion = selectDeathTaunt(character, null, {}, null, () => 0);
assert.ok(afterExhaustion.quote && afterExhaustion.id);
const resumed = {};
const firstBeforeReload = selectDeathTaunt(resumed, null, {}, null, () => 0);
const reloadedCharacter = JSON.parse(JSON.stringify(resumed));
normalizeDeathTauntHistory(reloadedCharacter);
const afterReload = selectDeathTaunt(reloadedCharacter, null, {}, null, () => 0);
assert.notEqual(afterReload.id, firstBeforeReload.id, 'dialogue history must continue after save serialization and migration');
const legacyCharacter = { id: 'existing', gold: 456, deathTaunts: { v: 1, used: ['unknown-id'], recent: [], quote: 'should not be saved' } };
normalizeDeathTauntHistory(legacyCharacter);
assert.equal(legacyCharacter.gold, 456, 'history migration must preserve unrelated character data');
assert.deepEqual(legacyCharacter.deathTaunts, { v: 1, used: [], recent: [], decks: {} });

const screens = await readFile(new URL('../../src/ui/screens.js', import.meta.url), 'utf8');
assert.ok(!screens.includes('fight back down from Depth'), 'obsolete death message must be removed');
assert.ok(screens.includes('death-taunt-speaker'), 'death screen must render speaker attribution');
const game = await readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8');
assert.ok(game.includes('selectDeathTaunt(c, src, info, w)'), 'normal death path must select one taunt');
assert.ok(game.includes('breachDeath(src, info)'), 'Breach death path must retain damage context');
assert.ok(game.includes('unboundDeath(src, info)'), 'Unbound death path must retain damage context');

console.log('Death taunt regression passed: 1,000 unique lines, exact category totals, contextual speakers, compact history, no premature repeats, and old death message removed.');
