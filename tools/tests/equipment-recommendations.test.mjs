import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inventoryEquipmentRecommendations, invalidateEquipmentRecommendations } from '../../src/game/equipment-recommendations.js';
import { COVENANT_BY_ID } from '../../src/data/relics.js';
import { SKILLS } from '../../src/data/skills.js';

const gear = (slot, ilvl, armor, extra = {}) => ({
  type: 'gear', slot, base: slot, ilvl, req: 1, tier: 0, rarity: 0, upg: 0, armor,
  affixes: [], gems: [], aug: [], sockets: 0, ...extra,
});

function character() {
  return {
    classId: 'paladin', level: 80, attrs: { str: 300, dex: 300, int: 300, vit: 300 },
    skills: { 'paladin.0.0': 1 }, bar: ['paladin.0.0'],
    equip: {
      weapon: null, offhand: null, head: gear('head', 10, 100), body: gear('body', 20, 100),
      hands: gear('hands', 20, 150), legs: null, feet: gear('feet', 50, 150),
      ring1: null, ring2: null, ring3: null, ring4: null,
    },
    bag: [],
  };
}

test('selects at most one item per category, prevents multi-color items, and observes priority', () => {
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
    assert.equal(result.size, 6);
    assert.deepEqual(new Set(colors), new Set(['purple', 'blue', 'green', 'yellow', 'orange', 'red']));
    assert.equal(new Set([...result.keys()]).size, result.size);
    for (const type of colors) assert.equal(colors.filter((value) => value === type).length, 1);
    assert.match(result.get(0).reason, /Class Set/);
    assert.match(result.get(1).reason, /Holy Bolt/);
    assert.match(result.get(2).reason, /Direct Upgrade/);
    assert.match(result.get(3).reason, /Stat Upgrade/);
    assert.match(result.get(4).reason, /Item Level Upgrade/);
    assert.match(result.get(5).reason, /Worst Downgrade/);
  } finally {
    if (oldClass === undefined) delete templar.classId;
    else templar.classId = oldClass;
  }
});

test('does not produce a purple glow for sets without explicit class associations', () => {
  const c = character();
  c.bag = [gear('head', 30, 250, { cset: 'templar', rid: 'templar_head' })];
  assert.equal(COVENANT_BY_ID.templar.classId, undefined);
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green');
});

test('skill synergy requires a learned skill belonging to the current class', () => {
  const c = character();
  const skillId = Object.keys(SKILLS).find((id) => SKILLS[id].classId !== c.classId);
  c.bag = [gear('ring', 30, 0, { aug: [{ id: 'ignite', sk: skillId, pow: 1 }] })];
  assert.equal(inventoryEquipmentRecommendations(c).size, 0);
  c.bag[0].aug[0].sk = 'paladin.0.0';
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue');
  c.bag[0] = gear('ring', 30, 0, { aug: [{ id: 'storm', kind: SKILLS['paladin.0.0'].kind, pow: 1 }] });
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'blue', 'kind-scoped augment directly improves learned matching skills');
  c.bag[0].aug = [{ id: 'storm', all: true, pow: 1 }];
  assert.equal(inventoryEquipmentRecommendations(c).size, 0, 'generic all-skill augments are not a targeted synergy');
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
  c.bag = [gear('head', 10, 140)];
  const original = JSON.stringify(c);
  const first = inventoryEquipmentRecommendations(c);
  assert.equal(first.get(0)?.type, 'green');
  assert.equal(JSON.stringify(c), original, 'building recommendations must not mutate inventory or equipment');
  c.equip.head = c.bag[0];
  c.bag[0] = gear('head', 11, 160);
  const next = inventoryEquipmentRecommendations(c);
  assert.equal(next.get(0)?.type, 'green');
  assert.equal(c.equip.head.armor, 140);
});

test('weapon comparisons use damage ranges and the catalog attack-speed factor', () => {
  const c = character();
  c.equip.weapon = gear('weapon', 20, 0, { base: 'hammer', dmg: [10, 20] });
  c.bag = [gear('weapon', 20, 0, { base: 'sword', dmg: [13, 20] })];
  assert.equal(inventoryEquipmentRecommendations(c).get(0)?.type, 'green');
});

test('red selects the worst real downgrade without an arbitrary severity cutoff', () => {
  const c = character();
  c.equip.head = gear('head', 100, 100);
  c.bag = [gear('head', 90, 90), gear('head', 80, 80), gear('head', 100, 99)];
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

test('recommendation presentation uses animated starbursts and a removable fade-out layer', async () => {
  const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const css = await readFile(resolve(root, 'css/style.css'), 'utf8');
  const inventory = await readFile(resolve(root, 'src/ui/inventory.js'), 'utf8');
  assert.match(css, /background:\s*conic-gradient[\s\S]*?mask:/);
  assert.match(css, /equipment-rec-ray-pulse 1\.8s/);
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
  assert.match(screens, /Inventory Equipment Recommendation Glows[\s\S]*?data-k="inventoryEquipmentRecommendationGlows"[\s\S]*?st\.inventoryEquipmentRecommendationGlows !== false/);
  assert.match(screens, /if \(k === 'inventoryEquipmentRecommendationGlows'\) UI\.refresh\(\)/);
  assert.match(inventory, /inventoryEquipmentRecommendations\(c, G\.settings\.inventoryEquipmentRecommendationGlows !== false\)/);
});
