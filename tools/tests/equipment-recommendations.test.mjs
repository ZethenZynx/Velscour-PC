import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inventoryEquipmentRecommendations, invalidateEquipmentRecommendations, equipmentLoadoutScore, bestRingReplacement, bestJewelryReplacement, bestEquipmentReplacement, equipmentChangeBand, equipmentStatsWithoutSocketedGemBonuses, canRecreateGlyphword, EQUIPMENT_UPGRADE_EPSILON } from '../../src/game/equipment-recommendations.js';
import { itemGearTip, itemTooltip } from '../../src/ui/itemui.js';
import { equipFromBag } from '../../src/ui/inventory.js';
import { COVENANT_BY_ID, GLYPHWORDS } from '../../src/data/relics.js';
import { SKILLS } from '../../src/data/skills.js';
import { G, loadSettings, saveSettings, SETTINGS_KEY } from '../../src/state.js';
import { rollItem } from '../../src/data/items.js';

const gear = (slot, ilvl, armor, extra = {}) => ({
  type: 'gear', slot, base: slot, ilvl, req: 1, tier: 0, equipmentTier: 0, rarity: 0, upg: 0, armor,
  affixes: [], gems: [], aug: [], sockets: 0, ...extra,
});

function character() {
  return {
    classId: 'paladin', level: 80, attrs: { str: 300, dex: 300, int: 300, vit: 300 },
    skills: { 'paladin.0.0': 1 }, bar: ['paladin.0.0'],
    equip: {
      weapon: null, offhand: null, head: gear('head', 10, 100), body: gear('body', 20, 100),
      hands: gear('hands', 20, 150), legs: null, feet: gear('feet', 50, 150),
      ring1: null, ring2: null, ring3: null, ring4: null, trinket1: null, trinket2: null,
    },
    bag: [],
  };
}

function fillRingSlots(c) {
  for (const slot of ['ring1','ring2','ring3','ring4']) c.equip[slot] ||= gear('ring', 30, 0, { affixes: [{ s:'dmgPct', v:1 }] });
}

test('keeps item recommendations exclusive and observes category priority per equipment group', () => {
  const c = character();
  const templar = COVENANT_BY_ID.templar;
  const oldClass = templar.classId;
  templar.classId = 'paladin';
  try {
    c.bag = [
      gear('head', 10, 190, { cset: 'templar', rid: 'templar_head' }),
      gear('ring', 35, 0, { aug: [{ id: 'ignite', sk: 'paladin.0.0', pow: 1 }] }),
      gear('head', 10, 145),
      gear('body', 15, 145),
      gear('hands', 25, 140),
      gear('feet', 20, 45),
    ];
    invalidateEquipmentRecommendations();
    const result = inventoryEquipmentRecommendations(c);
    const colors = [...result.values()].map(({ type }) => type);
    assert.equal(result.size, 3, 'only meaningful score changes receive ordinary highlights');
    assert.ok(colors.includes('purple'), 'set highlighting is independent of effectiveness threshold');
    assert.ok(colors.includes('blue'), 'skill synergy highlighting is independent of effectiveness threshold');
    assert.equal(new Set([...result.keys()]).size, result.size);
    for (const type of new Set(colors)) {
      const groups = [...result.values()].filter((value) => value.type === type).map((value) => value.group);
      assert.equal(new Set(groups).size, groups.length, `${type} is limited to one recommendation per equipment group`);
    }
    assert.match(result.get(0).reason, /Class Set/);
    assert.match(result.get(1).reason, /Holy Bolt/);
  } finally {
    if (oldClass === undefined) delete templar.classId;
    else templar.classId = oldClass;
  }
});

test('does not produce a purple glow for sets without explicit class associations', () => {
  const c = character();
  c.bag = [gear('head', 30, 250, { cset: 'templar', rid: 'templar_head' })];
  const set = COVENANT_BY_ID.templar;
  const previousClassId = set.classId, previousClasses = set.classes;
  delete set.classId; delete set.classes;
  invalidateEquipmentRecommendations();
  try {
    assert.notEqual(inventoryEquipmentRecommendations(c).get(0)?.type, 'purple');
  } finally {
    if (previousClassId === undefined) delete set.classId; else set.classId = previousClassId;
    if (previousClasses === undefined) delete set.classes; else set.classes = previousClasses;
    invalidateEquipmentRecommendations();
  }
});

test('a class-specific set for another class stays on normal upgrade evaluation', () => {
  const c = character();
  c.classId = 'wizard';
  c.bag = [gear('head', 30, 250, { cset: 'templar', rid: 'templar_head' })];
  assert.notEqual(inventoryEquipmentRecommendations(c).get(0)?.type, 'purple');
});

test('skill synergy recognizes learned-skill modifiers and rejects unrelated skill modifiers', () => {
  const c = character();
  fillRingSlots(c);
  c.bag = [gear('ring', 30, 0, { affixes: [{ s: 'skillDamage:paladin.0.0', v: 12 }] })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue');
  c.bag[0] = gear('ring', 30, 0, { affixes: [{ s: 'skillDamage:wizard.0.0', v: 12 }] });
  assert.equal(inventoryEquipmentRecommendations(c).size, 0);
});

test('skill synergy refreshes immediately when the character learns its affected ability', () => {
  const c = character();
  fillRingSlots(c);
  c.skills = {};
  c.bar = [];
  c.bag = [gear('ring', 30, 0, { affixes: [{ s: 'skillDamage:paladin.0.0', v: 12 }] })];
  assert.equal(inventoryEquipmentRecommendations(c).size, 0);
  c.skills['paladin.0.0'] = 1;
  c.bar = ['paladin.0.0'];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue');
});

test('higher-tier eligible skill synergy takes priority over lower-tier synergy in the same equipment group', () => {
  const c = character();
  fillRingSlots(c);
  c.skills = { 'paladin.0.0': 1, 'paladin.0.1': 1 };
  c.bar = ['paladin.0.0', 'paladin.0.1'];
  c.bag = [
    gear('ring', 100, 0, { equipmentTier: 3, aug: [{ id: 'ignite', sk: 'paladin.0.0', pow: 1 }, { id: 'ignite', sk: 'paladin.0.1', pow: 1 }] }),
    gear('ring', 20, 0, { equipmentTier: 6, affixes: [{ s: 'skillDamage:paladin.0.0', v: 1 }] }),
    gear('ring', 200, 0),
  ];
  const result = inventoryEquipmentRecommendations(c);
  assert.equal(result.get(1)?.type, 'blue', 'the higher equipment tier wins even with a lower synergy score and item level');
  assert.equal(result.get(0)?.type, 'blue', 'a second ring candidate with its own learned-skill match is evaluated independently');
  assert.notEqual(result.get(2)?.type, 'blue', 'unrelated gear remains ineligible');
});

test('skill synergy requires one named learned skill belonging to the current class', () => {
  const c = character();
  fillRingSlots(c);
  const skillId = Object.keys(SKILLS).find((id) => SKILLS[id].classId !== c.classId);
  c.bag = [gear('ring', 30, 0, { aug: [{ id: 'ignite', sk: skillId, pow: 1 }] })];
  assert.equal(inventoryEquipmentRecommendations(c).size, 0);
  c.bag[0].aug[0].sk = 'paladin.0.0';
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue');
  c.bag[0] = gear('ring', 30, 0, { aug: [{ id: 'storm', sk: 'paladin.0.0', pow: 1 }] });
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue', 'a named augment directly improves its learned ability');
  c.bag[0].aug = [{ id: 'storm', kind: SKILLS['paladin.0.0'].kind, pow: 1 }];
  assert.notEqual(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue', 'legacy kind-scoped augments do not imply whole-category synergy');
  c.bag[0].aug = [{ id: 'storm', all: true, pow: 1 }];
  assert.notEqual(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue', 'generic all-skill augments are not a targeted synergy');
});

test('class restrictions and item requirements are respected; disabled recommendations return none', () => {
  const c = character();
  c.bag = [
    gear('weapon', 40, 0, { base: 'axe', dmg: [80, 100] }),
    gear('head', 100, 500, { req: 90 }),
  ];
  assert.equal(inventoryEquipmentRecommendations(c).size, 0);
  assert.equal(inventoryEquipmentRecommendations(c, false).size, 0);
});

test('recommendations refresh after equipment or inventory state changes without mutating items', () => {
  const c = character();
  c.bag = [gear('head', 10, 400)];
  const original = JSON.stringify(c);
  const first = inventoryEquipmentRecommendations(c);
  assert.equal(first.get(0)?.type, 'green');
  assert.equal(JSON.stringify(c), original, 'building recommendations must not mutate inventory or equipment');
  c.equip.head = c.bag[0];
  c.bag[0] = gear('head', 11, 500);
  const next = inventoryEquipmentRecommendations(c);
  assert.equal(next.get(0)?.type, 'orange', 'higher item level is shown as progression when the stat gain is below the Direct Upgrade threshold');
  assert.equal(c.equip.head.armor, 400);
});

test('weapon comparisons use damage ranges and the catalog attack-speed factor', () => {
  const c = character();
  c.equip.weapon = gear('weapon', 20, 0, { base: 'hammer', dmg: [10, 20] });
  c.bag = [gear('weapon', 20, 0, { base: 'sword', dmg: [30, 40] })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green');
});

test('direct upgrade follows positive whole-loadout value even when item tier or level is lower', () => {
  const c = character();
  c.equip.head = gear('head', 100, 100, { tier: 9, equipmentTier: 4, rarity: 4 });
  c.bag = [gear('head', 100, 600, { tier: 8, equipmentTier: 3, rarity: 3 })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green', 'a positive loadout change qualifies regardless of lower tier');
  assert.match(inventoryEquipmentRecommendations(c).get(0).reason, /\+0 item level, -1 equipment tier/);

  c.bag = [gear('head', 99, 600, { tier: 9, equipmentTier: 4, rarity: 4 })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green', 'a positive score is a direct upgrade with lower item level too');

  c.bag = [gear('head', 100, 600, { tier: 9, equipmentTier: 4, rarity: 4 })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green', 'rarity does not affect positive whole-loadout classification');
  c.bag = [gear('head', 100, 600, { tier: 8, equipmentTier: 3, rarity: 3 })];
  const statOnly = inventoryEquipmentRecommendations(c, true, { green:false, yellow:true, orange:false, blue:false, purple:false, red:false });
  assert.equal(statOnly.get(0)?.type, 'yellow', 'the Stat Upgrade filter remains usable independently when Direct Upgrade is disabled');
});

test('progression glows account for either higher item level or higher stored equipment tier', () => {
  const c = character();
  c.equip.head = gear('head', 100, 100, { tier: 8, equipmentTier: 8 });
  c.bag = [gear('head', 100, 90, { tier: 9, equipmentTier: 9 })];
  let result = inventoryEquipmentRecommendations(c);
  assert.equal(result.get(0)?.type, 'orange', 'higher equipment tier qualifies despite equal item level');
  assert.match(result.get(0).reason, /Progression Upgrade/);
  assert.match(result.get(0).reason, /\+0 item level, \+1 equipment tier/);

  c.bag = [gear('head', 101, 90, { tier: 8, equipmentTier: 8 })];
  result = inventoryEquipmentRecommendations(c);
  assert.equal(result.get(0)?.type, 'orange', 'higher item level qualifies with equal equipment tier');
  assert.match(result.get(0).reason, /\+1 item level, \+0 equipment tier/);
});

test('tier alone is not a downgrade, while a stronger lower-tier ring is a direct upgrade', () => {
  const c = character();
  c.equip.head = gear('head', 100, 100, { tier: 9, equipmentTier: 9 });
  c.bag = [gear('head', 100, 100, { tier: 8, equipmentTier: 8 })];
  assert.equal(inventoryEquipmentRecommendations(c).size, 0, 'a tier difference alone is not a downgrade');

  c.equip.ring1 = gear('ring', 100, 0, { tier: 9, equipmentTier: 9, affixes: [{ s: 'dmgPct', v: 4 }] });
  c.equip.ring2 = gear('ring', 100, 0, { tier: 9, equipmentTier: 9, affixes: [{ s: 'dmgPct', v: 4 }] });
  c.equip.ring3 = gear('ring', 100, 0, { tier: 9, equipmentTier: 9, affixes: [{ s: 'dmgPct', v: 4 }] });
  c.equip.ring4 = gear('ring', 100, 0, { tier: 9, equipmentTier: 9, affixes: [{ s: 'dmgPct', v: 4 }] });
  c.bag = [gear('ring', 100, 0, { tier: 8, equipmentTier: 8, affixes: [{ s: 'dmgPct', v: 24 }] })];
  const ring = inventoryEquipmentRecommendations(c).get(0);
  assert.equal(ring?.type, 'green');
  assert.match(ring.reason, /-1 equipment tier/);
});

test('positive tooltip score, Direct Upgrade highlight and smart equipping share one threshold', () => {
  const c = character();
  const equipped = gear('head', 100, 100, { equipmentTier:10 });
  const candidate = gear('head', 99, 500, { equipmentTier:9 });
  c.equip.head = equipped; c.bag = [candidate];
  const previousCharacter = G.char, previousStorage = globalThis.localStorage;
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{ getItem:(key)=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,String(value)), removeItem:(key)=>storage.delete(key) } });
  try {
    G.char = c;
    const choice = bestEquipmentReplacement(c, candidate);
    assert.ok(choice.delta > EQUIPMENT_UPGRADE_EPSILON);
    assert.match(itemGearTip(candidate).compareHtml, /tt-loadout-(?:minor|moderate|major)-up/);
    const recommendation = inventoryEquipmentRecommendations(c).get(0);
    assert.equal(recommendation?.type, 'green');
    assert.equal(recommendation?.slot, choice.slot);
    assert.equal(equipFromBag(0), true);
    assert.equal(c.equip.head, candidate);
    assert.equal(c.bag[0], equipped);

    const neutral = gear('head', 99, 100, { equipmentTier:9 });
    c.bag = [neutral]; invalidateEquipmentRecommendations();
    assert.equal(bestEquipmentReplacement(c, neutral).delta <= EQUIPMENT_UPGRADE_EPSILON, true);
    assert.equal(inventoryEquipmentRecommendations(c).has(0), false, 'neutral candidates receive no upgrade glow');
    assert.equal(equipFromBag(0), true, 'right-click remains available for a neutral item and uses the same chosen slot');
    assert.equal(c.equip.head, neutral);
  } finally {
    G.char = previousCharacter;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:previousStorage });
    invalidateEquipmentRecommendations();
  }
});

test('loadout scoring discounts irrelevant attack speed and rejects the reported defensive downgrade', () => {
  const c = character();
  c.classId = 'necromancer'; c.level = 100;
  c.skills = { 'necromancer.0.0':1 };
  c.bar = ['necromancer.0.0']; // Bone Spear is damaging but not an attack-speed skill.
  const equipped = gear('head',100,400,{ equipmentTier:8, sockets:4, maxSockets:4,
    affixes:[{s:'life',v:324},{s:'poisonPct',v:56},{s:'physPct',v:32},{s:'magicFind',v:14}] });
  const candidate = gear('head',100,366,{ equipmentTier:3, sockets:2, maxSockets:2,
    affixes:[{s:'dex',v:29},{s:'critChance',v:5}] });
  c.equip.head = equipped; c.bag = [candidate];
  const currentScore = equipmentLoadoutScore(c,'head',equipped);
  const candidateScore = equipmentLoadoutScore(c,'head',candidate);
  const replacement = bestEquipmentReplacement(c,candidate);
  assert.ok(candidateScore-currentScore < 0, `reported losses must outweigh non-attack Dexterity speed value; got ${candidateScore-currentScore}`);
  assert.ok(replacement.delta < 0);
  assert.notEqual(inventoryEquipmentRecommendations(c).get(0)?.type,'green','the candidate is not a Direct Upgrade');

  const ranger = { ...c, classId:'ranger', skills:{'ranger.0.0':1}, bar:['ranger.0.0'], equip:{...c.equip} };
  ranger.equip.head = equipped;
  const attackBuildDelta = equipmentLoadoutScore(ranger,'head',candidate)-equipmentLoadoutScore(ranger,'head',equipped);
  assert.ok(attackBuildDelta > candidateScore-currentScore, 'Dexterity speed is counted when the learned damaging skill uses attacks');
});

test('red selects the worst real downgrade without an arbitrary severity cutoff', () => {
  const c = character();
  c.equip.head = gear('head', 100, 1200);
  c.bag = [gear('head', 90, 600), gear('head', 80, 250), gear('head', 100, 1199)];
  const result = inventoryEquipmentRecommendations(c);
  assert.equal(result.get(1)?.type, 'red', 'the weakest item that loses on both primary measures is selected');
  assert.match(result.get(1).reason, /Worst Downgrade/);
  assert.equal(result.has(2), false, 'equal item level is not a double downgrade');
  assert.equal([...result.values()].filter((entry) => entry.type === 'red').length, 1);
});

test('beneficial skill affixes keep an item out of the red downgrade category', () => {
  const c = character();
  c.equip.weapon = gear('weapon', 100, 0, { base: 'sword', dmg: [100, 120] });
  c.bag = [gear('weapon', 80, 0, { base: 'sword', dmg: [80, 90], aug: [{ id: 'ignite', sk: 'paladin.0.0', pow: 1 }] })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue');
});

test('the same glow can appear once in each equipment group, but not twice in a group', () => {
  const c = character();
  c.equip.head = gear('head', 10, 100); c.equip.body = gear('body', 10, 100);
  c.bag = [gear('head', 11, 500), gear('head', 11, 450), gear('body', 11, 500)];
  const result = inventoryEquipmentRecommendations(c);
  const greens = [...result.entries()].filter(([, entry]) => entry.type === 'green');
  assert.equal(greens.length, 2);
  assert.deepEqual(new Set(greens.map(([, entry]) => entry.group)), new Set(['head', 'body']));
});

test('disabled recommendation colors do not reserve candidates from enabled colors', () => {
  const c = character(), set = COVENANT_BY_ID.templar, oldClass = set.classId;
  set.classId = 'paladin';
  try {
    c.equip.head = gear('head', 10, 100);
    c.bag = [gear('head', 11, 500, { cset: 'templar', rid: 'templar_head' }), gear('head', 12, 450)];
    const result = inventoryEquipmentRecommendations(c, true, { purple: false });
    assert.equal(result.get(0)?.type, 'green', 'the set item can receive the next enabled category');
    assert.equal([...result.values()].some((entry) => entry.type === 'purple'), false);
    const allDisabled = inventoryEquipmentRecommendations(c, true, { green: false, yellow: false, orange: false, blue: false, purple: false, red: false });
    assert.equal(allDisabled.size, 0);
  } finally {
    if (oldClass === undefined) delete set.classId; else set.classId = oldClass;
    invalidateEquipmentRecommendations();
  }
});

test('ring recommendations use all four ring slots and choose the strongest genuine replacement', () => {
  const c = character();
  c.equip.ring1 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 10 }] });
  c.equip.ring2 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 8 }] });
  c.equip.ring3 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 6 }] });
  c.equip.ring4 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 4 }] });
  c.bag = [gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 16 }] })];
  const result = inventoryEquipmentRecommendations(c);
  assert.equal(result.get(0)?.type, 'green');
  assert.equal(result.get(0)?.group, 'rings');
  assert.equal(result.get(0)?.slot, 'ring4', 'ring4 is the best effectiveness gain without harming the other slots');

  c.bag = [gear('ring', 31, 0, { affixes: [{ s: 'dmgPct', v: 1 }] })];
  invalidateEquipmentRecommendations();
  const weaker = inventoryEquipmentRecommendations(c);
  assert.notEqual(weaker.get(0)?.type, 'green', 'a higher item level alone cannot claim a direct/stat upgrade');
});

test('ring replacement chooses the first eligible empty slot and shares its choice with recommendation highlights', () => {
  const c = character();
  c.equip.ring1 = gear('ring', 20, 0);
  c.equip.ring2 = null; c.equip.ring3 = null; c.equip.ring4 = null;
  const candidate = gear('ring', 25, 0, { affixes: [{ s: 'dmgPct', v: 12 }] });
  assert.equal(bestRingReplacement(c, candidate)?.slot, 'ring2');
  c.bag = [candidate];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.slot, 'ring2');
});

test('ring replacement evaluates all four loadouts, protects locked rings, and agrees with the highlight slot', () => {
  const c = character();
  c.equip.ring1 = gear('ring', 30, 0, { uid: 'locked-ring', locked: true, affixes: [{ s: 'dmgPct', v: 0 }] });
  c.equip.ring2 = gear('ring', 30, 0, { uid: 'ring-two', affixes: [{ s: 'dmgPct', v: 4 }] });
  c.equip.ring3 = gear('ring', 30, 0, { uid: 'ring-three', affixes: [{ s: 'dmgPct', v: 8 }] });
  c.equip.ring4 = gear('ring', 30, 0, { uid: 'ring-four', affixes: [{ s: 'dmgPct', v: 16 }] });
  const candidate = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 16 }] });
  const choice = bestRingReplacement(c, candidate);
  assert.equal(choice?.slot, 'ring2', 'ring2 has the largest whole-loadout gain; the locked ring is never a candidate');
  c.bag = [candidate]; invalidateEquipmentRecommendations();
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.slot, choice.slot);
  const previousCharacter = G.char;
  try {
    G.char = c;
    const tip = itemGearTip(candidate);
    assert.match(tip.compareHtml, /Best replacement: Ring 2/);
    assert.match(tip.compareHtml, /Estimated whole-loadout change/);
    assert.doesNotMatch(tip.compareHtml, /effectiveness/);
    assert.match(tip.compareHtml, /Estimated whole-loadout change:<\/div>|Estimated whole-loadout change: <span class="tt-loadout-/);
  } finally { G.char = previousCharacter; }
});

test('tier metadata alone is not a Direct Upgrade; ring replacement and progression labels stay consistent', () => {
  const c = character();
  for (const slot of ['ring1', 'ring2', 'ring3', 'ring4']) c.equip[slot] = gear('ring', 50, 0, { equipmentTier: 0, affixes: [{ s: 'dmgPct', v: 12 }] });
  const previousCharacter = G.char;
  const previousStorage = globalThis.localStorage;
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key) } });
  try {
    G.char = c;
    for (const target of ['ring1', 'ring2', 'ring3', 'ring4']) {
      const candidate = gear('ring', 50, 0, { equipmentTier: 1, affixes: [{ s: 'dmgPct', v: 12 }] });
      c.bag = [candidate];
      invalidateEquipmentRecommendations();
      const choice = bestRingReplacement(c, candidate);
      assert.equal(choice?.slot, target, 'the lowest remaining tier slot should be considered next');
      assert.ok(Math.abs(choice.delta) <= EQUIPMENT_UPGRADE_EPSILON, 'tier metadata alone adds no invented score');
      const highlight = inventoryEquipmentRecommendations(c).get(0);
      assert.equal(highlight?.slot, target);
      assert.equal(highlight?.type, 'orange', 'higher tier remains visible as a progression marker');
      assert.match(itemGearTip(candidate).compareHtml, new RegExp(`Best replacement: Ring ${target.slice(-1)}`));
      assert.equal(equipFromBag(0), true, 'right-click equipping remains available while the progression label stays neutral');
      assert.equal(c.equip[target], candidate);
      assert.ok(c.bag.includes(choice.equipped), 'the replaced ring is returned to inventory');
    }
  } finally {
    G.char = previousCharacter;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previousStorage });
    invalidateEquipmentRecommendations();
  }
});

test('generated ring candidates are evaluated and highlighted independently, then recomputed after each exact replacement', () => {
  const c = character();
  const generatedJewelry = (slot, tier, uid, value) => {
    const item = rollItem(80, { slot, equipmentTier: tier, generic: true });
    item.uid = uid; item.affixes = [{ s: 'dmgPct', v: value }]; item.gems = []; item.enchant = []; item.aug = [];
    return item;
  };
  for (const slot of ['ring1','ring2','ring3','ring4']) c.equip[slot] = generatedJewelry('ring', 0, `worn-${slot}`, 2);
  c.bag = Array.from({ length: 4 }, (_, index) => generatedJewelry('ring', 1, `drop-${index + 1}`, 16));
  const previousCharacter = G.char, previousStorage = globalThis.localStorage;
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{ getItem:(key)=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,String(value)), removeItem:(key)=>storage.delete(key) } });
  try {
    G.char = c;
    const first = inventoryEquipmentRecommendations(c);
    assert.equal(first.size, 4, 'each generated ring candidate gets its own recommendation instead of the ring group hiding three upgrades');
    assert.ok([...first.values()].every((entry)=>entry.type==='green'&&entry.slot==='ring1'));
    for (let index = 0; index < 4; index++) {
      const candidate = c.bag[index];
      const choice = bestRingReplacement(c, candidate);
      assert.ok(choice?.delta > 0.000001);
      assert.equal(choice.slot, `ring${index + 1}`, 'each successive generated ring targets the next weakest equipped slot');
      assert.equal(inventoryEquipmentRecommendations(c).get(index)?.slot, choice.slot);
      assert.equal(equipFromBag(index), true);
      assert.equal(c.equip[choice.slot], candidate);
      assert.equal(c.bag[index], choice.equipped, 'the exact replaced ring returns to the candidate backpack index');
      if (index < 3) {
        const refreshed = inventoryEquipmentRecommendations(c);
        for (let remaining = index + 1; remaining < 4; remaining++) assert.equal(refreshed.get(remaining)?.slot, `ring${index + 2}`, 'the next comparison uses the newly equipped ring configuration');
      }
    }
  } finally {
    G.char = previousCharacter;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:previousStorage });
    invalidateEquipmentRecommendations();
  }
});

test('generated necklaces share recommendation, comparison tooltip and smart-equip evaluation', () => {
  const c = character();
  const generatedNecklace = (tier, uid, value) => {
    const item = rollItem(80, { slot:'necklace', equipmentTier:tier, generic:true });
    item.uid = uid; item.affixes = [{ s:'dmgPct', v:value }]; item.gems=[]; item.enchant=[]; item.aug=[];
    return item;
  };
  const worn = generatedNecklace(0, 'necklace-tier-one', 10);
  const candidate = generatedNecklace(1, 'necklace-tier-two', 20);
  c.equip.necklace = worn; c.bag = [candidate];
  const previousCharacter = G.char, previousStorage = globalThis.localStorage;
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{ getItem:(key)=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,String(value)), removeItem:(key)=>storage.delete(key) } });
  try {
    G.char = c;
    const choice = bestJewelryReplacement(c, candidate);
    assert.equal(choice.slot, 'necklace'); assert.ok(choice.delta > 0.000001);
    assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green');
    assert.equal(inventoryEquipmentRecommendations(c).get(0)?.slot, choice.slot);
    const tip = itemGearTip(candidate);
    assert.match(tip.compareHtml, /Best replacement: Necklace/);
    assert.match(tip.compareHtml, /Estimated whole-loadout change/);
    assert.match(tip.compareHtml, /Net item stat changes/);
    assert.match(tip.compareHtml, /Equipment Tier: Tier 1 → Tier 2/);
    assert.doesNotMatch(tip.compareHtml, /This comparison uses|This is the same slot comparison/);
    assert.match(tip.compareHtml, /tt-loadout-(?:neutral|minor-up|moderate-up|major-up)/);
    assert.equal(equipFromBag(0), true);
    assert.equal(c.equip.necklace, candidate);
    assert.equal(c.bag[0], worn);

    const downgrade = generatedNecklace(0, 'necklace-downgrade', 1);
    c.bag = [downgrade]; invalidateEquipmentRecommendations();
    assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'red', 'a necklace that smart equip rejects is clearly marked as a downgrade, never an upgrade');
    assert.equal(equipFromBag(0), true, 'smart equip remains available for eligible downgrades as well as upgrades');
    assert.equal(c.equip.necklace, downgrade, 'smart equip uses the shared best-replacement slot even for a downgrade');
    assert.equal(c.bag[0], candidate);
  } finally {
    G.char = previousCharacter;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:previousStorage });
    invalidateEquipmentRecommendations();
  }
});

test('comparison excludes transferable gem stats, keeps completed Glyphword stats, and uses stable magnitude bands', () => {
  const item = gear('weapon', 50, 0, { affixes: [{ s:'dmgPct', v:12 }], sockets:1, gems:[{ gem:'ruby', tier:0 }] });
  const stats = new Map(equipmentStatsWithoutSocketedGemBonuses(item));
  assert.equal(stats.get('dmgPct'), 12);
  assert.equal(stats.has('life'), false, 'Ruby life stays transferable and is excluded from item comparison');
  assert.equal(stats.has('firePct'), false, 'Ruby damage stays transferable and is excluded from item comparison');

  const kindle = GLYPHWORDS.find((glyph) => glyph.id === 'kindle');
  const legacyGlyph = gear('weapon', 20, 0, { sockets:kindle.sig.length, gems:kindle.sig.map((tier) => ({gem:'sig',tier})) });
  assert.ok(new Map(equipmentStatsWithoutSocketedGemBonuses(legacyGlyph)).has('firePct'), 'completed Glyphword bonuses remain item effects after ordinary gem stats are removed');
  const currentCapacityReplacement = gear('weapon', 20, 0, { equipmentTier:0, sockets:1 });
  assert.equal(canRecreateGlyphword(currentCapacityReplacement, legacyGlyph), false, 'a Tier 1 replacement with one socket cannot recreate a two-sigil Glyphword');

  assert.equal(equipmentChangeBand(0.0000005, 1), 'neutral');
  assert.equal(equipmentChangeBand(0.01, 1), 'minor-up');
  assert.equal(equipmentChangeBand(0.03, 1), 'moderate-up');
  assert.equal(equipmentChangeBand(0.09, 1), 'major-up');
  assert.equal(equipmentChangeBand(-0.01, 1), 'minor-down');
  assert.equal(equipmentChangeBand(-0.03, 1), 'moderate-down');
  assert.equal(equipmentChangeBand(-0.09, 1), 'severe-down');
});

test('comparison stat changes use one sign and never include socketed gem bonuses', () => {
  const c = character();
  c.equip.necklace = gear('necklace', 40, 0, { affixes:[{s:'critDmg',v:26}], gems:[{gem:'bloodstone',tier:0}], sockets:1 });
  const candidate = gear('necklace', 41, 0, { equipmentTier:1, affixes:[], gems:[], sockets:1 });
  const previousCharacter = G.char;
  try {
    G.char = c;
    const tip = itemGearTip(candidate).compareHtml;
    assert.match(tip, /-26% Critical Damage/);
    assert.doesNotMatch(tip, /\+-26%/);
    assert.doesNotMatch(tip, /Critical Damage[^<]*Bloodstone|Bloodstone[^<]*Critical Damage/);
  } finally { G.char = previousCharacter; }
});

test('socket capacity affects jewelry potential and Shift comparison reports Glyphword capacity loss', () => {
  const c = character();
  for (const slot of ['ring1','ring2','ring3','ring4']) c.equip[slot] = gear('ring', 50, 0, { equipmentTier:2, affixes:[{s:'dmgPct',v:10}], sockets:1 });
  c.equip.ring1.sockets = 0;
  const candidateRing = gear('ring', 50, 0, { equipmentTier:2, affixes:[{s:'dmgPct',v:10}], sockets:1 });
  const socketChoice = bestRingReplacement(c, candidateRing);
  assert.equal(socketChoice.slot, 'ring1');
  assert.ok(socketChoice.delta > 0, 'a replacement with the same rolls but more socket potential is valued');

  const glyph = GLYPHWORDS.find((entry) => entry.id === 'kindle');
  c.equip.weapon = gear('weapon', 20, 0, { equipmentTier:0, sockets:glyph.sig.length, gems:glyph.sig.map((tier) => ({gem:'sig',tier})), dmg:[10,20] });
  const replacement = gear('weapon', 20, 0, { equipmentTier:0, sockets:1, gems:[], dmg:[12,22] });
  const previousCharacter = G.char;
  try {
    G.char = c;
    assert.match(itemGearTip(replacement).compareHtml, /Glyphword: Kindle → cannot be recreated/);
  } finally { G.char = previousCharacter; }
});

test('all equippable item types share full-loadout Shift comparisons and regular tooltips omit relative deltas', () => {
  const c = character();
  c.equip.weapon = gear('weapon', 40, 0, { dmg:[24,36], affixes:[{s:'dmgPct',v:5}], sockets:1, maxSockets:1 });
  c.equip.head = gear('head', 40, 120, { affixes:[{s:'armorPct',v:4}] });
  c.equip.trinket1 = gear('trinket', 60, 0, { equipmentTier:5, legendary:'thunder', affixes:[{s:'critChance',v:2}] });
  c.equip.trinket2 = gear('trinket', 55, 0, { equipmentTier:5, legendary:'phoenix', affixes:[{s:'lifePct',v:2}] });
  c.equip.classRelic = gear('classRelic', 60, 0, { equipmentTier:5, classId:'paladin', legendary:'classrelic_paladin_0_0_damage' });
  const cases = [
    ['weapon', gear('weapon', 41, 0, { dmg:[30,44], affixes:[{s:'dmgPct',v:8}], equipmentTier:1, sockets:2, maxSockets:2 })],
    ['head', gear('head', 41, 155, { affixes:[{s:'armorPct',v:7}], equipmentTier:1 })],
    ['trinket1', gear('trinket', 61, 0, { equipmentTier:6, legendary:'echo', affixes:[{s:'critChance',v:4}] })],
    ['classRelic', gear('classRelic', 61, 0, { equipmentTier:6, classId:'paladin', legendary:'classrelic_paladin_0_0_damage' })],
  ];
  const previous = G.char;
  try {
    G.char = c;
    for (const [slot, candidate] of cases) {
      const choice = bestEquipmentReplacement(c, candidate);
      assert.equal(choice?.slot, slot, `${slot} resolves to its actual replacement slot`);
      const tooltip = itemGearTip(candidate);
      assert.match(tooltip.compareHtml, /Best replacement:/, `${slot} has the shared Shift comparison`);
      assert.match(tooltip.compareHtml, /Estimated whole-loadout change: <span class="tt-loadout-/, `${slot} shows a scored loadout change`);
      assert.match(tooltip.compareHtml, /Net item stat changes/);
      assert.doesNotMatch(tooltip.compareHtml, /effectiveness/);
    }
    const weapon = cases[0][1];
    assert.match(itemGearTip(weapon).compareHtml, /\+.*Minimum Weapon Damage/);
    assert.match(itemGearTip(weapon).compareHtml, /\+.*Maximum Weapon Damage/);
    assert.match(itemGearTip(cases[1][1]).compareHtml, /Armor/);
    assert.match(itemGearTip(cases[2][1]).compareHtml, /Special effect:/);
    assert.doesNotMatch(itemGearTip(cases[1][1]).compareHtml, /Currently Equipped|Requires Level|Vendor value/);
    const regularTooltip = itemTooltip(cases[1][1], { compare:c.equip.head });
    assert.ok(!regularTooltip.includes('Armor: <b>155</b> (+'), 'regular tooltip omits comparison deltas');
    const regularWeapon = itemTooltip(weapon, { compare:c.equip.weapon });
    assert.doesNotMatch(regularWeapon, /Damage: <b>[^<]+<\/b> \(/, 'regular weapon tooltip omits relative damage deltas');
  } finally { G.char = previous; }
});

test('special effect comparisons list concise names with red removals and green acquisitions', () => {
  const c = character();
  c.equip.necklace = gear('necklace', 40, 0, { legendary: 'thunder', aug: [{ id: 'meteor', sk: 'paladin.0.0', pow: 1 }] });
  const replacement = gear('necklace', 41, 0, { legendary: 'echo', aug: [{ id: 'blood', sk: 'paladin.0.0', pow: 1 }] });
  const previous = G.char;
  try {
    G.char = c; invalidateEquipmentRecommendations();
    const html = itemGearTip(replacement).compareHtml;
    assert.match(html, /Special effect changes/);
    assert.match(html, /tt-effect-removed">Thunderstruck — Player hits/);
    assert.match(html, /tt-effect-gained">The Remembering — Compatible active skills/);
    assert.match(html, /tt-effect-removed">Starfall — Holy Bolt/);
    assert.match(html, /tt-effect-gained">Blood Pact — Holy Bolt/);
    assert.doesNotMatch(html, /chance on hit|of the hit|stacks|cast twice/i, 'comparison omits full effect descriptions');
  } finally { G.char = previous; invalidateEquipmentRecommendations(); }
});

test('special effect comparison uses None for gains and losses and omits unchanged effects', () => {
  const c = character();
  c.equip.necklace = gear('necklace', 40, 0, { legendary: 'thunder' });
  const withoutPower = gear('necklace', 41, 0);
  const samePower = gear('necklace', 41, 0, { legendary: 'thunder' });
  const withPower = gear('necklace', 41, 0, { legendary: 'echo' });
  const previous = G.char;
  try {
    G.char = c; invalidateEquipmentRecommendations();
    assert.match(itemGearTip(withoutPower).compareHtml, /tt-effect-removed">Thunderstruck — Player hits<\/span> → <span class="tt-effect-none">None/);
    assert.doesNotMatch(itemGearTip(samePower).compareHtml, /Special effect changes/);
    c.equip.necklace = gear('necklace', 40, 0);
    invalidateEquipmentRecommendations();
    assert.match(itemGearTip(withPower).compareHtml, /tt-effect-none">None<\/span> → <span class="tt-effect-gained">The Remembering/);
  } finally { G.char = previous; invalidateEquipmentRecommendations(); }
});

test('Covenant threshold and Class Relic changes use names rather than descriptions', async () => {
  const c = character();
  c.equip.head = gear('head', 30, 0, { relic: 'cov', cset: 'templar', rid: 'templar-head' });
  c.equip.necklace = gear('necklace', 30, 0, { relic: 'cov', cset: 'templar', rid: 'templar-neck' });
  const plainNecklace = gear('necklace', 31, 0);
  const previous = G.char;
  try {
    G.char = c; invalidateEquipmentRecommendations();
    const covenantHtml = itemGearTip(plainNecklace).compareHtml;
    assert.match(covenantHtml, /tt-effect-removed">Vows of the Ashen Templar — 2-piece bonus<\/span> → <span class="tt-effect-none">None/);

    const relicIds = Object.keys((await import('../../src/data/items.js')).LEGENDARY)
      .filter((id) => id.startsWith('classrelic_paladin_') && id.endsWith('_damage'));
    assert.ok(relicIds.length > 1);
    c.equip.classRelic = gear('classRelic', 60, 0, { classId: 'paladin', abilityId: 'paladin.0.0', legendary: relicIds[0] });
    const relicReplacement = gear('classRelic', 61, 0, { classId: 'paladin', abilityId: 'paladin.0.0', legendary: relicIds[1] });
    invalidateEquipmentRecommendations();
    const relicHtml = itemGearTip(relicReplacement).compareHtml;
    assert.match(relicHtml, /Class Relic effect:/);
    assert.match(relicHtml, /tt-effect-removed">.* — .*<\/span> → <span class="tt-effect-gained">/);
    assert.doesNotMatch(relicHtml, /deals \+|cooldown faster/);
  } finally { G.char = previous; invalidateEquipmentRecommendations(); }
});

test('comparison reports capacity only when maximum socket capacity changes', () => {
  const c = character();
  c.equip.necklace = gear('necklace', 40, 0, { equipmentTier:0, sockets:0, affixes:[{s:'critDmg',v:10}] });
  const sameCapacity = gear('necklace', 41, 0, { equipmentTier:0, sockets:1, affixes:[{s:'critDmg',v:12}] });
  const largerCapacity = gear('necklace', 41, 0, { equipmentTier:2, sockets:1, affixes:[{s:'critDmg',v:12}] });
  const previousCharacter = G.char;
  try {
    G.char = c;
    assert.doesNotMatch(itemGearTip(sameCapacity).compareHtml, /Socket Capacity:/, 'unlocked socket occupancy is not capacity');
    assert.match(itemGearTip(largerCapacity).compareHtml, /Socket Capacity: 1 → 2/);
  } finally { G.char = previousCharacter; }
});

test('tier progression does not score a genuinely superior lower-tier ring as an upgrade while manual equip remains unrestricted', () => {
  const c = character();
  for (const slot of ['ring1', 'ring2', 'ring3', 'ring4']) c.equip[slot] = gear('ring', 100, 0, { equipmentTier: 0, affixes: [{ s: 'dmgPct', v: 100 }] });
  const candidate = gear('ring', 100, 0, { equipmentTier: 19, affixes: [] });
  const choice = bestRingReplacement(c, candidate);
  assert.ok(choice.delta < 0, 'large effectiveness loss outweighs maximum tier progression');
  const previousCharacter = G.char;
  try {
    G.char = c; c.bag = [candidate];
    assert.equal(equipFromBag(0), true, 'eligible gear can still be manually equipped regardless of score');
    assert.equal(c.equip.ring1, candidate, 'smart equip selects the shared best replacement slot');
  }
  finally { G.char = previousCharacter; invalidateEquipmentRecommendations(); }
});

test('locked ring candidates do not receive an equip recommendation', () => {
  const c = character();
  c.equip.ring1 = gear('ring', 20, 0);
  c.bag = [gear('ring', 50, 0, { locked: true, affixes: [{ s: 'dmgPct', v: 50 }] })];
  assert.equal(inventoryEquipmentRecommendations(c).has(0), false);
  assert.equal(bestRingReplacement(c, c.bag[0]), null);
});

test('ring replacement accounts for set bonus thresholds instead of raw ring stats alone', () => {
  const c = character();
  const set = COVENANT_BY_ID.templar, previousBonus = set.bonus;
  set.bonus = [['dmgPct', 1], ['dmgPct', 2], ['dmgPct', 5000]];
  const covenant = (slot, rid) => gear(slot, 30, 0, { relic: 'cov', cset: 'templar', rid, affixes: [] });
  try {
    c.equip.head = covenant('head', 'piece-head');
    c.equip.body = covenant('body', 'piece-body');
    c.equip.hands = covenant('hands', 'piece-hands');
    c.equip.ring1 = covenant('ring', 'piece-ring');
    c.equip.ring2 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 2 }] });
    c.equip.ring3 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 4 }] });
    c.equip.ring4 = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 8 }] });
    const candidate = gear('ring', 30, 0, { affixes: [{ s: 'dmgPct', v: 40 }] });
    assert.equal(bestRingReplacement(c, candidate)?.slot, 'ring2', 'replace a weaker non-set ring and preserve the active four-piece bonus');
  } finally { set.bonus = previousBonus; invalidateEquipmentRecommendations(); }
});

test('distinct legendary trinket powers remain unranked instead of being promoted by tier alone', () => {
  const c = character();
  c.equip.trinket1 = gear('trinket', 40, 0, { equipmentTier: 8, legendary: 'thunder' });
  c.equip.trinket2 = gear('trinket', 40, 0, { equipmentTier: 8, legendary: 'phoenix' });
  c.bag = [gear('trinket', 80, 0, { equipmentTier: 18, legendary: 'orbit' })];
  assert.equal(inventoryEquipmentRecommendations(c).has(0), false, 'tier alone does not claim a different situational power is better');

  c.bag = [gear('trinket', 40, 0, { equipmentTier: 8, legendary: 'orbit', affixes:[{s:'dmgPct',v:80}] })];
  invalidateEquipmentRecommendations();
  const replacement = bestEquipmentReplacement(c, c.bag[0]);
  assert.ok(replacement.delta > EQUIPMENT_UPGRADE_EPSILON, 'real statistical gains can still make a different-power trinket a positive comparison');
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green', 'a displayed positive result receives Direct Upgrade');
  const previousCharacter = G.char;
  try { G.char = c; assert.match(itemGearTip(c.bag[0]).compareHtml, /tt-loadout-(?:minor|moderate|major)-up/); }
  finally { G.char = previousCharacter; }
});

test('accessory effectiveness accounts for character-relevant capped stats and skill bonuses', () => {
  const c = character();
  c.skills = { 'paladin.0.0': 1 };
  c.equip.ring1 = gear('ring', 30, 0, { affixes: [{ s: 'resFire', v: 74 }, { s: 'critChance', v: 75 }] });
  c.equip.ring2 = gear('ring', 30, 0, { affixes: [{ s: 'resFire', v: 74 }, { s: 'critChance', v: 75 }] });
  c.equip.ring3 = gear('ring', 30, 0, { affixes: [{ s: 'resFire', v: 74 }, { s: 'critChance', v: 75 }] });
  c.equip.ring4 = gear('ring', 30, 0, { affixes: [{ s: 'resFire', v: 74 }, { s: 'critChance', v: 75 }] });
  c.bag = [gear('ring', 35, 0, { affixes: [{ s: 'skillTree0', v: 2 }] })];
  const result = inventoryEquipmentRecommendations(c);
  assert.ok(result.has(0), 'learned skill-tree bonuses remain relevant even where capped defenses add little value');
});

test('recommendation presentation uses animated starbursts and a removable fade-out layer', async () => {
  const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const css = await readFile(resolve(root, 'css/style.css'), 'utf8');
  const inventory = await readFile(resolve(root, 'src/ui/inventory.js'), 'utf8');
  assert.match(css, /background:\s*repeating-conic-gradient[\s\S]*?mask:/);
  assert.match(css, /equipment-rec-ray-pulse 1\.8s/);
  assert.match(css, /13\.85deg/);
  assert.match(inventory, /orange: 'Progression Upgrade'/);
  assert.match(css, /@keyframes equipment-rec-fade-out/);
  assert.match(inventory, /appendRecommendationFades\(body, previousRecommendationGlows\)/);
  assert.match(inventory, /fade\.addEventListener\('animationend', \(\) => fade\.remove\(\)/);
});

test('the recommendation setting is enabled by default, persistent, and immediately refreshes an open inventory', async () => {
  const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const state = await readFile(resolve(root, 'src/state.js'), 'utf8');
  const screens = await readFile(resolve(root, 'src/ui/screens.js'), 'utf8');
  const inventory = await readFile(resolve(root, 'src/ui/inventory.js'), 'utf8');
  assert.match(state, /inventoryEquipmentRecommendationGlows:\s*true/);
  assert.match(state, /inventoryEquipmentRecommendationCategories:\s*\{\s*green:\s*true,\s*yellow:\s*true,\s*orange:\s*true,\s*blue:\s*true,\s*purple:\s*true,\s*red:\s*true/);
  assert.match(screens, /Inventory Equipment Recommendation Glows[\s\S]*?data-k="inventoryEquipmentRecommendationGlows"[\s\S]*?st\.inventoryEquipmentRecommendationGlows !== false/);
  assert.match(screens, /if \(k === 'inventoryEquipmentRecommendationGlows'\) UI\.refresh\(\)/);
  assert.match(inventory, /inventoryEquipmentRecommendations\(c, G\.settings\.inventoryEquipmentRecommendationGlows !== false, G\.settings\.inventoryEquipmentRecommendationCategories\)/);
  assert.match(inventory, /checkbox\.addEventListener\('change'/);
  assert.match(inventory, /G\.settings\.inventoryEquipmentRecommendationCategories = \{/);
  assert.match(inventory, /saveSettings\(\)/);
});

test('individual recommendation categories persist through settings save and reload', () => {
  const previousStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    G.settings.inventoryEquipmentRecommendationCategories = { green: true, yellow: false, orange: true, blue: false, purple: true, red: true };
    saveSettings();
    assert.ok(values.has(SETTINGS_KEY));
    G.settings.inventoryEquipmentRecommendationCategories = {};
    loadSettings();
    assert.deepEqual(G.settings.inventoryEquipmentRecommendationCategories, { green: true, yellow: false, orange: true, blue: false, purple: true, red: true });
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});
