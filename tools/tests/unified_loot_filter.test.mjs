import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { G } from '../../src/state.js';
import { automaticPickupEnabled, lootFilter, lootFilterAllows, saveLootFilterSettings } from '../../src/game/lootfilter.js';

test('one category decision gates labels/manual eligibility and automatic pickup independently', () => {
  G.settings = { autoLoot: false, lootFilter: { version: 2 } };
  G.char = { lootFilter: { version: 2 } };
  G.touch = false;
  const f = lootFilter();
  const drops = [
    { name: 'gear', loot: { kind: 'item', item: { type: 'gear', slot: 'weapon', equipmentTier: 0 } }, category: 'equipment', auto: 'equipment' },
    { name: 'gem', loot: { kind: 'item', item: { type: 'gem', tier: 1 } }, category: 'gems', auto: 'gems' },
    { name: 'sigil', loot: { kind: 'item', item: { type: 'sigil', gem: 'sig' } }, category: 'sigils', auto: 'sigils' },
    { name: 'gold', loot: { kind: 'gold', amount: 20 }, category: 'gold', auto: 'gold' },
    { name: 'potion', loot: { kind: 'potion', item: { type: 'potion', kind: 'hp', rank: 20 } }, category: 'potions', auto: 'potions' },
    { name: 'orb', loot: { kind: 'orb_hp', rank: 20 }, category: 'orbs', auto: 'orbs' },
    { name: 'key', loot: { kind: 'key' }, category: 'keys', auto: 'keys' },
    { name: 'other', loot: { kind: 'item', item: { type: 'misc', id: 'test' } }, category: 'other', auto: 'other' },
  ];

  for (const { loot, category, auto } of drops) {
    f.enabled[category] = true;
    f.automatic[auto] = true;
    saveLootFilterSettings();
    assert.equal(lootFilterAllows(loot), true, `${category}: enabled and auto pickup enabled`);
    assert.equal(automaticPickupEnabled(loot), true);

    f.automatic[auto] = false;
    saveLootFilterSettings();
    assert.equal(lootFilterAllows(loot), true, `${category}: manual collection remains allowed when auto is off`);
    assert.equal(automaticPickupEnabled(loot), false);

    f.automatic[auto] = true;
    f.enabled[category] = false;
    saveLootFilterSettings();
    assert.equal(lootFilterAllows(loot), false, `${category}: disabled category hides and prohibits pickup`);
    assert.equal(automaticPickupEnabled(loot), false, 'disabled categories prohibit automatic pickup regardless of its checkbox');
  }

  // Equipment and gem thresholds also share the same label/manual/auto gate.
  f.enabled.equipment = true;
  f.weapon = 2;
  f.enabled.gems = true;
  f.gems = 3;
  saveLootFilterSettings();
  const lowerWeapon = { kind: 'item', item: { type: 'gear', slot: 'weapon', equipmentTier: 1 } };
  const eligibleWeapon = { kind: 'item', item: { type: 'gear', slot: 'weapon', equipmentTier: 2 } };
  const lowerGem = { kind: 'item', item: { type: 'gem', tier: 2 } };
  const eligibleGem = { kind: 'item', item: { type: 'gem', tier: 3 } };
  assert.equal(lootFilterAllows(lowerWeapon), false);
  assert.equal(lootFilterAllows(eligibleWeapon), true);
  assert.equal(lootFilterAllows(lowerGem), false);
  assert.equal(lootFilterAllows(eligibleGem), true);

  // The same loot object is cached; saving a changed policy invalidates it immediately.
  f.weapon = -1; saveLootFilterSettings();
  assert.equal(lootFilterAllows(eligibleWeapon), false);
  f.weapon = 0; saveLootFilterSettings();
  assert.equal(lootFilterAllows(eligibleWeapon), true);
  G.char = null; G.world = null;
});

test('filtered ground items cannot be auto-collected, targeted, or magnet-recovered', async () => {
  const [loot, player, world] = await Promise.all([
    readFile(new URL('../../src/game/loot.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/game/player.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/game/world.js', import.meta.url), 'utf8'),
  ]);
  assert.match(loot, /const auto = lootAllowed &&/);
  assert.match(loot, /if \(lootAllowed && !this\._lootLandingArc[\s\S]*?p\.pickup\(this\)/);
  assert.match(loot, /lootAllowed && this\.endgameDungeonMagnet/);
  assert.match(player, /pickup\(g\)\s*\{\s*const c = this\.char;\s*if \(!lootFilterAllows\(g\)\) return false;/);
  assert.match(world, /refreshLootFilter\(\)[\s\S]*?this\._syncLootFilter\(loot\)/);
  assert.match(world, /if \(!lootFilterAllows\(l\)\) \{ this\._syncLootFilter\(l\); continue; \}/);
});

test('filtered drops pause expiration and restore their remaining lifetime when re-enabled', async () => {
  const { World } = await import('../../src/game/world.js');
  const f = { version: 2, enabled: { gold: false }, automatic: { gold: true } };
  G.settings = { lootFilter: { version: 2 } }; G.char = { lootFilter: f }; G.touch = false;
  const world = Object.create(World.prototype);
  Object.assign(world, { time: 100, loot: [], fadingLoot: new Set(), fadingLootOrder: [], lootExpiry: [], player: null });
  G.world = world;
  const drop = { kind: 'gold', amount: 10, _lootExpiryAt: 150, _lootFadeAt: 140, _lootMaxLifetime: 100, fades: 8 };
  world.loot.push(drop);
  assert.equal(world._syncLootFilter(drop), false);
  assert.equal(drop._lootExpiryAt, Infinity);
  assert.equal(drop._lootFilterRemaining, 50);
  f.enabled.gold = true;
  saveLootFilterSettings();
  assert.equal(drop._lootFilterPersistent, false);
  assert.equal(drop._lootExpiryAt, 150, 'remaining lifetime resumes instead of deleting or resetting the drop');
  assert.equal(drop._lootFadeAt, 140);
  assert.equal(drop.fades, 8);
  G.char = null; G.world = null;
});

test('the single Loot Filter window exposes exactly the three unified tabs', async () => {
  const screens = await readFile(new URL('../../src/ui/screens.js', import.meta.url), 'utf8');
  assert.match(screens, /\['equipment', 'Equipment'\][\s\S]*?\['other', 'Other Loot'\][\s\S]*?\['automatic', 'Automatic Pickup'\]/);
  assert.match(screens, /checkbox\('enabled\.gold'/);
  assert.match(screens, /checkbox\('automatic\.equipment'/);
  assert.doesNotMatch(screens, /data-label-filter|Ground Loot Label Filter|groundLabelFilterDialog/);
});
