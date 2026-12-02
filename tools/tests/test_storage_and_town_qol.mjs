// Regression test suite for PR #7: Storage Expansions, Gem Bag, Jewel Box, Hearthstone,
// Town Portal Floor Picker, Malakor Wanderer, Walkover Scatter & 10-Grade Gem Filter.
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Minimal DOM / localStorage / Canvas stubs for headless Node imports
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(String(k), String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
globalThis.window = globalThis;
globalThis.CustomEvent = class CustomEvent { constructor(type, detail) { this.type = type; this.detail = detail; } };
globalThis.dispatchEvent = () => true;
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.performance = globalThis.performance || { now: () => Date.now() };

function mockEl(tag = 'div') {
  const children = [];
  const classSet = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    children,
    isConnected: true,
    innerHTML: '',
    textContent: '',
    value: '',
    classList: {
      add: (...cs) => cs.forEach((c) => c && classSet.add(c)),
      remove: (...cs) => cs.forEach((c) => classSet.delete(c)),
      toggle: (c, on) => (on === undefined ? (classSet.has(c) ? (classSet.delete(c), false) : (classSet.add(c), true)) : (on ? classSet.add(c) : classSet.delete(c), !!on)),
      contains: (c) => classSet.has(c),
    },
    appendChild(ch) { children.push(ch); return ch; },
    append(...chs) { children.push(...chs); },
    setAttribute() {},
    removeAttribute() {},
    remove() { node.isConnected = false; },
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => mockEl(),
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }),
    toDataURL: () => 'data:image/png;base64,',
    getContext: () => ({
      canvas: { width: 64, height: 64 },
      save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {}, clip() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {},
      quadraticCurveTo() {}, bezierCurveTo() {}, fill() {}, stroke() {},
      drawImage() {}, translate() {}, scale() {}, rotate() {}, setTransform() {},
      getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4), width: w || 1, height: h || 1 }),
      putImageData() {},
      createImageData: (w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4), width: w || 1, height: h || 1 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: () => ({ width: 10 }),
      fillText() {}, strokeText() {},
    }),
  };
  return node;
}

const elById = new Map();
globalThis.document = {
  body: mockEl('body'),
  documentElement: mockEl('html'),
  createElement: (tag) => mockEl(tag),
  getElementById: (id) => {
    if (!elById.has(id)) elById.set(id, mockEl('div'));
    return elById.get(id);
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  dispatchEvent: () => true,
};
globalThis.Image = class Image {
  constructor() { this.style = {}; this.draggable = false; }
  set src(_v) { if (this.onload) setTimeout(() => this.onload(), 0); }
};

const { G } = await import('../../src/state.js');
const { A } = await import('../../src/core/assets.js');
A.town = {
  ground: mockEl('canvas'),
  objects: mockEl('canvas'),
  meta: JSON.parse(fs.readFileSync(new URL('../../assets/tiles/town/town.json', import.meta.url), 'utf8')),
};
const { newCharData, writeSave, listSaves, migrate } = await import('../../src/game/save.js');
const { makeGem, rollItem, GEM_TIERS } = await import('../../src/data/items.js');
const { Player, addToBag } = await import('../../src/game/player.js');
const { addToJewelBox, sortJewelBox } = await import('../../src/ui/jewelbox.js');
const { jewelBoxAccount, saveJewelBoxAccount } = await import('../../src/game/jewelboxstorage.mjs');
const { socketGem, renderInventory } = await import('../../src/ui/inventory.js');
const { Vendor, fuseAll, fuseGem } = await import('../../src/ui/vendor.js');
const { GroundItem } = await import('../../src/game/loot.js');
const {
  BAG_ROW_COST, GEM_BAG_COLS, GEM_BAG_BASE_ROWS, GEM_BAG_MAX_ROWS, GEM_BAG_ROW_GOLD_COST, gemBagRows, nextGemBagRowCost, buyGemBagRow,
  buyStashRow, buyJewelBoxRow, buyReliquaryRow,
} = await import('../../src/data/bag.js');
const { grantMarks, marksFree, deductMarks, markBonuses } = await import('../../src/game/marks.js');
const { endgame, resetEndgameCache, unlockEndgame } = await import('../../src/game/endgame.js');
const { reliquary, saveReliquary, resetReliquaryCache } = await import('../../src/game/reliquary.js');
const { generateTown, VENDORS } = await import('../../src/world/town.js');
const { MALAKOR_LINES, nextMalakorLine } = await import('../../src/data/malakor.js');
const { startTownLife } = await import('../../src/game/townlife.js');
const { walkOverProp } = await import('../../src/data/walkover.js');
const { filterPasses } = await import('../../src/game/lootfilter.js');
const {
  HEARTH_FILL, hearthOf, hearthReady, hearthChanneling, hearthPortalActive,
  hearthTick, useHearth, returnFromHearth, closeHearthPortals,
} = await import('../../src/game/hearth.js');
const { game } = await import('../../src/game/game.js');
const { UI } = await import('../../src/ui/ui.js');
const { HUD } = await import('../../src/ui/hud.js');

UI.log = () => {};
UI.refresh = () => {};
UI.centerMsg = () => {};
HUD.setArea = () => {};
G.ui = UI;
G.game = game;

// 0. Backpack UI regression: creating the Gem Bag expansion control must not abort the whole render.
{
  const c = newCharData('paladin', 'Backpack Regression');
  c.bag[0] = rollItem(10, { slot: 'head', rarity: 0 });
  c.gemBag[1] = makeGem('ruby', 1);
  for (const level of [1, 100]) {
    c.level = level;
    G.char = c;
    G.player = new Player(c);
    for (const world of [{ kind: 'dungeon', depth: 14 }, { kind: 'dungeon', depth: 101 }]) {
      G.world = world;
      const body = document.createElement('div');
      assert.doesNotThrow(() => renderInventory(body), `Backpack renders at level ${level} in depth ${world.depth}`);
      assert.equal(body.children.length, 1, 'inventory content is attached to the visible panel body');
      const mid = body.children[0].children[0];
      const backpack = mid.children.find((node) => node.children.length === c.bag.length);
      const gemBag = mid.children.find((node) => node.children.length === c.gemBag.length && node !== backpack);
      assert.equal(backpack.children.length, c.bag.length, 'all Backpack slots render');
      assert.equal(gemBag.children.length, c.gemBag.length, 'all Gem Bag slots render');
      assert.equal(backpack.children[0].children.length, 1, 'existing equipment renders as an item icon');
      assert.equal(gemBag.children[1].children.length, 1, 'existing gems render as item icons');
    }
  }
  const empty = newCharData('wizard', 'Empty Backpack');
  G.char = empty; G.player = new Player(empty); G.world = { kind: 'dungeon', depth: 14 };
  const emptyBody = document.createElement('div');
  assert.doesNotThrow(() => renderInventory(emptyBody), 'empty inventory renders without requiring item data');
  assert.equal(emptyBody.children[0].children[0].children.find((node) => node.children.length === empty.bag.length).children.length, empty.bag.length, 'empty Backpack still shows every slot');
  writeSave(c);
  const saved = listSaves().find((hero) => hero.name === c.name);
  assert.ok(saved?.bag[0] && saved.gemBag[1], 'saved equipment and gems remain available to render');
  const savedBody = document.createElement('div');
  G.char = saved; G.player = new Player(saved);
  assert.doesNotThrow(() => renderInventory(savedBody), 'inventory from an existing save renders');
}

// 1. Save migration, lowercase keys, Gem Bag (30) + Jewel Box (300) + Hearthstone (1)
{
  store.clear();
  const c = newCharData('paladin', 'Sir Test');
  assert.equal(c.gemBag.length, GEM_BAG_COLS * GEM_BAG_BASE_ROWS, 'new hero starts with 30-slot gemBag');
  assert.equal(c.jewelBox.length, 0, 'new heroes do not duplicate the account-wide Jewel Box in each character save');
  assert.equal(c.stash.length, 300, 'new hero starts with 300-slot stash');
  assert.equal(c.hearth, 1, 'new hero starts with full Hearthstone');

  writeSave(c);
  assert.ok(store.has('velscour_saves_v1'), 'saves use lowercase velscour_saves_v1 key');

  // Legacy hero with 35 distinct gem stacks in c.bag and no gemBag/jewelBox:
  // first 30 migrate to gemBag, remaining 5 overflow cleanly to jewelBox!
  const legacy = newCharData('wizard', 'Legacy');
  delete legacy.gemBag;
  delete legacy.jewelBox;
  delete legacy.hearth;
  legacy.bag = Array(60).fill(null);
  const gemKinds = ['ruby', 'sapphire', 'topaz', 'emerald', 'amethyst', 'diamond', 'skull'];
  for (let i = 0; i < 35; i++) {
    legacy.bag[i] = makeGem(gemKinds[i % gemKinds.length], Math.floor(i / gemKinds.length));
  }
  const sword = rollItem(10, 'weapon', 2);
  legacy.bag[40] = sword;
  localStorage.setItem('velscour_saves_v1', JSON.stringify([legacy]));

  const loaded = migrate(listSaves()[0]);
  assert.equal(loaded.hearth, 1, 'migrated hero receives hearth = 1');
  assert.equal(loaded.gemBag.filter(Boolean).length, 30, 'first 30 legacy gem stacks migrate into gemBag');
  assert.equal(loaded.jewelBox.filter(Boolean).length, 5, 'overflow legacy gems migrate into jewelBox');
  assert.equal(loaded.bag.filter((x) => x && x.type === 'gem').length, 0, 'no gems left stranded in gear bag');
  assert.ok(loaded.bag.some((x) => x && x.uid === sword.uid), 'gear remains intact in c.bag');
}

// 2. Gem routing in addToBag, Jewel Box stacking/sorting, and socketing from gemBag
{
  const c = newCharData('paladin', 'Gemmer');
  G.char = c;
  G.player = new Player(c);

  const g1 = makeGem('ruby', 2);
  const g2 = makeGem('ruby', 2);
  assert.ok(addToBag(c, g1), 'ruby added');
  assert.ok(addToBag(c, g2), 'second identical ruby stacks');
  assert.equal(c.bag.filter(Boolean).length, 0, 'gems never land in c.bag');
  assert.equal(c.gemBag[0].gem, 'ruby');
  assert.equal(c.gemBag[0].count, 2, 'identical gems stack in c.gemBag');

  const helm = rollItem(10, 'head', 2);
  helm.sockets = 1;
  helm.gems = [];
  c.equip.head = helm;
  socketGem(0, { where: 'equip', slot: 'head' }, 'gemBag');
  assert.equal(helm.gems.length, 1, 'socketGem sockets directly from gemBag');
  assert.equal(c.gemBag[0].count, 1, 'gemBag stack decrements by 1 on socket');

  assert.equal(addToJewelBox(c, helm), false, 'Jewel Box rejects non-gem gear');
  assert.equal(addToJewelBox(c, makeGem('emerald', 1)), true);
  assert.equal(addToJewelBox(c, makeGem('sig', 4)), true);
  assert.equal(addToJewelBox(c, makeGem('prism', 0)), true);
  assert.equal(addToJewelBox(c, makeGem('emerald', 5)), true);

  sortJewelBox(c, 'kind');
  assert.equal(c.jewelBox[0].gem, 'sig', 'sort by kind puts Sigils first');
  assert.equal(c.jewelBox[1].gem, 'prism', 'sort by kind puts Prisms second');
  assert.equal(c.jewelBox[2].tier, 5, 'sort by kind orders gems highest tier first');

  sortJewelBox(c, 'grade');
  assert.equal(c.jewelBox[0].tier, 5, 'sort by grade puts highest tier first');
}

// 3. Endgame-only Infernal Marks, one-time mark reset, and gold-priced Gem Bag rows
{
  store.clear();
  store.set('velscour_endgame_v1', JSON.stringify({ v: 1, unlocked: 123, marks: { pts: 40, xp: 1234, spent: { life: 10, crit: 10, mf: 10, rift: 10 } }, bests: { wizard: { tier: 8, time: 60 } }, keysFound: 4, unboundWins: 2 }));
  resetEndgameCache();
  const migrated = endgame();
  assert.equal(migrated.marks.pts, 0, 'one-time migration removes all previously held Marks account-wide');
  assert.ok(Object.values(migrated.marks.spent).every((rank) => rank === 0), 'spent Marks and their permanent bonuses are reset');
  assert.equal(migrated.marks.xp, 0, 'pre-policy Mark XP cannot carry campaign progress into endgame');
  assert.ok(Object.values(markBonuses()).every((bonus) => bonus === 0), 'no old permanent Mark bonuses remain active');
  assert.equal(migrated.unlocked, 123, 'endgame unlock remains intact');
  assert.equal(migrated.bests.wizard.tier, 8, 'rift records remain intact');
  assert.equal(JSON.parse(store.get('velscour_endgame_v1')).marksResetVersion, 2, 'Mark reset is persisted exactly once');

  const c = newCharData('paladin', 'Expander');
  c.endgameHighestUnlockedDepth = 101; // Endgame rewards require this character's own progression, not the account victory flag.
  G.char = c;
  G.world = { kind: 'dungeon', depth: 101 };
  unlockEndgame();
  grantMarks(100, 'test');
  const m0 = marksFree();
  assert.equal(m0, 100);

  const savedGem = makeGem('ruby', 1); c.gemBag[0] = savedGem;
  assert.deepEqual(BAG_ROW_COST, [5000, 10000, 20000, 40000, 80000, 160000], 'Backpack expansion prices remain unchanged');
  const gemCosts = [1250, 2500, 5000, 10000, 20000];
  assert.deepEqual(GEM_BAG_ROW_GOLD_COST, gemCosts, 'Gem Bag prices are 25% of equivalent Backpack expansion prices, rounded up');
  for (const [index, cost] of gemCosts.entries()) {
    c.gold = cost - 1;
    const beforeGold = c.gold, beforeSlots = c.gemBag.length;
    assert.equal(buyGemBagRow(c), false, `row ${index + 4} cannot be bought without enough gold`);
    assert.equal(c.gold, beforeGold, 'a failed purchase does not deduct gold');
    assert.equal(c.gemBag.length, beforeSlots, 'a failed purchase does not add slots');
    c.gold = cost;
    assert.equal(nextGemBagRowCost(c), cost, `row ${index + 4} costs ${cost} gold`);
    assert.equal(buyGemBagRow(c), true, `row ${index + 4} buys for its exact cost`);
    assert.equal(c.gold, 0, 'successful purchase deducts exactly the displayed amount');
    assert.equal(c.gemBag.length, beforeSlots + 10, 'each purchase adds exactly ten slots');
    assert.equal(c.gemBag[0], savedGem, 'existing gems remain in place');
  }
  assert.equal(gemBagRows(c), GEM_BAG_MAX_ROWS, 'Gem Bag reaches its existing eight-row maximum');
  assert.equal(nextGemBagRowCost(c), 0, 'no price is shown after reaching maximum capacity');
  assert.equal(buyGemBagRow(c), false, 'maximum capacity cannot be expanded again');
  assert.equal(marksFree(), m0, 'Gem Bag expansions no longer consume Infernal Marks');
  writeSave(c);
  const reloadedExpander = listSaves().find((save) => save.name === c.name);
  assert.equal(reloadedExpander.gemBag.length, 80, 'purchased capacity survives save/load');
  assert.deepEqual(reloadedExpander.gemBag[0], savedGem, 'stored gems survive save/load');
  assert.equal(reloadedExpander.gold, c.gold, 'the post-purchase gold balance survives save/load');

  // Direct clear rewards remain gated, while capped-level XP advances shared account Mark progression.
  G.world = { kind: 'dungeon', depth: 100 };
  assert.equal(grantMarks(3, 'campaign test'), 0, 'direct Mark rewards are blocked in campaign depths');
  game.awardFloorClear(51);
  assert.equal(marksFree(), m0, 'campaign depth-clear rewards cannot grant Marks');
  c.level = 100;
  const { gainMarkXp, markXp, accountMarkXp } = await import('../../src/game/marks.js');
  const player = new Player(c); G.player = player;
  const earnedBefore = accountMarkXp().earned;
  const oldProgressXp = accountMarkXp().xp;
  player.gainXp(markXp(), true);
  assert.equal(marksFree(), m0 + 1, 'level-100 campaign XP can award an experience-earned Mark before endgame unlock');
  assert.equal(accountMarkXp().earned, earnedBefore + 1, 'the earned lifetime count advances account-wide');
  assert.equal(accountMarkXp().xp, oldProgressXp, 'exact XP pays the current shared threshold');
  G.world = { kind: 'dungeon', depth: 101 };
  game.awardFloorClear(101);
  assert.equal(marksFree(), m0 + 2, 'an eligible endgame depth clear still grants its direct Mark reward');
  assert.equal(gainMarkXp(markXp(), G.world), 1, 'eligible post-campaign endgame XP can award a Mark');
  assert.equal(grantMarks(1, 'endgame test', { kind: 'dungeon', depth: 100, endgameRun: true }), 1, 'an unlocked timed endgame run is an eligible endgame activity');
  assert.equal(grantMarks(2, 'Unbound test', { kind: 'dungeon', depth: 100, unbound: true }), 2, 'Velscour Unbound is an eligible endgame activity');
  assert.equal(marksFree(), m0 + 6, 'XP and eligible activity rewards share the account-wide Mark wallet');
  G.world = { kind: 'dungeon', depth: 100 };

  endgame().unlocked = Date.now();
  c.gold = 1000000;
  const marksBeforeStorage = marksFree();
  assert.equal(buyStashRow(c), true);
  assert.equal(c.stash.length, 310, 'buyStashRow adds 10 slots');
  assert.equal(c.gold, 900000, 'Storage Chest costs 100,000 gold');
  assert.equal(marksFree(), marksBeforeStorage, 'Storage Chest no longer spends Infernal Marks');

  const accountJewelBox = { jewelBox: Array(300).fill(null) };
  assert.equal(saveJewelBoxAccount(accountJewelBox), true, 'account-wide Jewel Box is initialized');
  const jewelBoxPurchase = { gold: c.gold, jewelBox: jewelBoxAccount().jewelBox };
  assert.equal(buyJewelBoxRow(jewelBoxPurchase), true);
  accountJewelBox.jewelBox = jewelBoxPurchase.jewelBox;
  assert.equal(saveJewelBoxAccount(accountJewelBox), true);
  c.gold = jewelBoxPurchase.gold;
  assert.equal(jewelBoxAccount().jewelBox.length, 310, 'buyJewelBoxRow adds 10 slots to account-wide Jewel Box');
  assert.equal(c.gold, 750000, 'Jewel Box costs 150,000 gold');
  assert.equal(marksFree(), marksBeforeStorage, 'Jewel Box no longer spends Infernal Marks');

  const r = reliquary(); // initialize
  const beforeTab = r.tabs[0].length;
  assert.equal(buyReliquaryRow(0, c), true);
  assert.equal(r.tabs[0].length, beforeTab + 12, 'buyReliquaryRow adds 12 slots to reliquary tab');
  assert.equal(c.gold, 500000, 'Reliquary costs 250,000 gold');
  assert.equal(marksFree(), marksBeforeStorage, 'Reliquary no longer spends Infernal Marks');
  assert.ok(store.has('velscour_reliquary_v1'), 'reliquary saves to lowercase velscour_reliquary_v1');

  assert.equal(deductMarks(999), false, 'deductMarks refuses overspending');
}

// 4. 10-Grade Gem Fusion across gemBag & bag
{
  assert.equal(GEM_TIERS.length, 10, '10 gem grades (Chipped..Starlight)');
  const c = newCharData('ranger', 'Fuser');
  c.gold = 1_000_000;
  G.char = c;
  const r0 = makeGem('topaz', 0);
  r0.count = 9;
  addToBag(c, r0);
  assert.equal(fuseGem(c, 0, 'gemBag'), true, 'fuseGem fuses 3 Chipped Topazes in gemBag');
  const fused = fuseAll(c, c.gold, false);
  assert.ok(fused >= 2, 'fuseAll cascades remaining triples in gemBag');
  assert.ok(c.gemBag.some((g) => g && g.gem === 'topaz' && g.tier === 2), '9 tier-0 gems fuse up to a tier-2 gem');
}

// 5. Malakor is a post-campaign wandering NPC; sealed gear is migrated intact.
{
  store.clear();
  const c = newCharData('necromancer', 'Shopper');
  G.char = c;
  G.player = new Player(c);
  G.world = { kind: 'dungeon', depth: 101 };
  assert.ok(!VENDORS.some((v) => v.id === 'infernal'), 'Malakor is no longer registered as a merchant');
  const town = generateTown(null, 12345);
  const malakor = town.npcs.find((n) => n.malakor);
  assert.ok(malakor && !malakor.vendor && !malakor.sign, 'Malakor spawns as a non-vendor visitor');
  assert.ok(town.map.walkable(malakor.x, malakor.y), 'Malakor starts on accessible terrain');
  assert.ok(MALAKOR_LINES.length >= 50, 'Malakor has at least 50 cryptic lines');
  assert.equal(new Set(MALAKOR_LINES).size, MALAKOR_LINES.length, 'all Malakor dialogue entries are unique');
  const firstLine = nextMalakorLine(-1, () => 0);
  const nextLine = nextMalakorLine(firstLine.index, () => firstLine.index / MALAKOR_LINES.length);
  assert.notEqual(firstLine.index, nextLine.index, 'Malakor does not repeat the immediately previous line');

  const townWorld = {
    kind: 'town', map: town.map, props: town.props.slice(), portals: [town.portal], creatures: [],
    npcs: town.npcs.map((n) => n.malakor ? { ...n } : { vendor: n.vendor, x: n.x, y: n.y }),
  };
  const life = startTownLife(townWorld, town, c, 0);
  const townMalakor = townWorld.npcs.find((n) => n.malakor);
  townMalakor.nextT = 0;
  life.update(0.01); life.update(0.01);
  assert.ok(townMalakor.goal && town.map.walkable(...townMalakor.goal), 'Malakor begins wandering on walkable terrain');
  assert.equal(typeof townMalakor.vendor, 'undefined', 'the wandering NPC has no vendor registration');
  townMalakor.use();
  assert.ok(MALAKOR_LINES.includes(townMalakor.talkText) && townMalakor.talkT > 0, 'interacting displays a timed cryptic speech bubble');

  const newDrop = rollItem(80, { rarity: 4 });
  new GroundItem(1, 1, 'item', { item: newDrop });
  assert.equal(Object.hasOwn(newDrop, 'sealed'), false, 'new Epic gear drops are immediately usable');

  const oldGear = { type: 'gear', name: 'Kept Blade', affixes: [{ s: 'flatDmg', v: 77 }], sealed: true, ilvl: 42, rarity: 4 };
  const wornGear = { type: 'gear', name: 'Kept Helm', affixes: [{ s: 'armor', v: 12 }], sealed: true, ilvl: 9, rarity: 2 };
  const storedGear = { type: 'gear', name: 'Kept Ring', affixes: [{ s: 'life', v: 21 }], sealed: true, ilvl: 25, rarity: 3 };
  c.bag[0] = oldGear; c.sealT = 9; c.unsealed = 2;
  c.equip.head = wornGear; c.stash[0] = storedGear;
  migrate(c);
  assert.equal(c.bag[0], oldGear, 'legacy item object remains in its original slot');
  assert.deepEqual(oldGear.affixes, [{ s: 'flatDmg', v: 77 }], 'legacy item rolls are preserved exactly');
  assert.equal(oldGear.ilvl, 42, 'legacy item level is unchanged');
  assert.equal(oldGear.rarity, 4, 'legacy item rarity is unchanged');
  assert.equal(Object.hasOwn(oldGear, 'sealed'), false, 'legacy gear becomes ordinary usable equipment');
  assert.equal(Object.hasOwn(wornGear, 'sealed'), false, 'equipped legacy gear migrates without rerolling');
  assert.equal(Object.hasOwn(storedGear, 'sealed'), false, 'character storage gear migrates without rerolling');
  assert.equal(Object.hasOwn(c, 'sealT'), false, 'obsolete sealing timer is removed');
  assert.equal(Object.hasOwn(c, 'unsealed'), false, 'obsolete opening counter is removed');

  resetReliquaryCache();
  const vault = reliquary();
  const vaultGear = { type: 'gear', name: 'Kept Vault Blade', affixes: [{ s: 'flatDmg', v: 19 }], sealed: true, ilvl: 16, rarity: 3 };
  vault.tabs[0][0] = vaultGear; saveReliquary(); resetReliquaryCache();
  assert.equal(Object.hasOwn(reliquary().tabs[0][0], 'sealed'), false, 'account Reliquary gear migrates on load');
  assert.equal(reliquary().tabs[0][0].affixes[0].v, 19, 'Reliquary gear stats are preserved');
}

// 6. Hearthstone channel, movement interruption, two-way portal, refill & return
{
  closeHearthPortals();
  const c = newCharData('ranger', 'Wayfarer');
  c.depth = 17;
  G.char = c;
  const p = new Player(c);
  p.x = 12.5; p.y = 14.5;
  G.player = p;

  const walkMap = {
    walkable: () => true,
    circleFree: () => true,
    findPath: (x1, y1, x2, y2) => [[x1, y1], [x2, y2]],
    randomNear: (x, y) => [x + 1, y],
  };
  const dungeonWorld = { kind: 'dungeon', depth: 17, biome: { id: 'catacombs', name: 'Catacombs' }, map: walkMap, portals: [], creatures: [p] };
  const townWorld = { kind: 'town', map: walkMap, portals: [{ x: 5, y: 5, type: 'dungeon' }], creatures: [] };
  G.world = dungeonWorld;

  let enteredTown = 0, setWorldCalls = 0;
  const origEnterTown = game.enterTown;
  const origSetWorld = game.setWorld;
  const origPrepareHearthWorld = game.prepareWorldForHearthReturn;
  const origWarmArt = game.warmArt;
  game.enterTown = () => { enteredTown++; G.world = townWorld; p.x = 20; p.y = 20; };
  game.setWorld = (w, arrive) => { setWorldCalls++; G.world = w; [p.x, p.y] = arrive; };
  game.prepareWorldForHearthReturn = async () => true;
  game.warmArt = async () => true;

  try {
    assert.equal(hearthReady(), true, 'Hearthstone ready at full charge in dungeon');
    assert.equal(useHearth(), true, 'useHearth starts 1.6s channel');
    assert.equal(hearthChanneling(), true);

    // Move slightly -> cancels channel without consuming charge!
    p.x += 0.5;
    hearthTick(0.2);
    assert.equal(hearthChanneling(), false, 'movement cancels Hearthstone channel');
    assert.equal(hearthOf(c), 1, 'cancelled channel preserves full Hearthstone charge');

    // Re-cast and hold still for 1.6s -> teleports to town and opens both portals!
    assert.equal(useHearth(), true);
    hearthTick(1.7);
    await new Promise((resolve) => setTimeout(resolve, 0)); // town entry and portal placement complete asynchronously
    assert.equal(enteredTown, 1, 'completed channel carries hero to town');
    assert.equal(hearthOf(c), 0, 'completed teleport consumes Hearthstone charge');
    assert.equal(hearthPortalActive(), true, 'two-way Hearthstone portals active');
    assert.equal(dungeonWorld.portals.some((q) => q.hearth), true, 'departure portal placed in dungeon');
    assert.equal(townWorld.portals.some((q) => q.hearth), true, 'return portal placed in town');

    // Step back through town Hearthstone portal -> returns to exact spot and closes both portals!
    await returnFromHearth();
    assert.equal(setWorldCalls, 1, 'returnFromHearth restores cached dungeon world');
    assert.equal(G.world, dungeonWorld);
    assert.equal(p.x, 13.0);
    assert.equal(p.y, 14.5);
    assert.equal(hearthPortalActive(), false, 'returning closes Hearthstone portals');
    assert.equal(dungeonWorld.portals.some((q) => q.hearth), false);
    assert.equal(townWorld.portals.some((q) => q.hearth), false);

    // Refills over HEARTH_FILL seconds in dungeon
    hearthTick(HEARTH_FILL / 2);
    assert.ok(Math.abs(hearthOf(c) - 0.5) < 1e-6, 'Hearthstone refills proportionally in dungeon');
    hearthTick(HEARTH_FILL / 2 + 1);
    assert.equal(hearthOf(c), 1, 'Hearthstone reaches full charge after 10 minutes');
  } finally {
    game.enterTown = origEnterTown;
    game.setWorld = origSetWorld;
    game.prepareWorldForHearthReturn = origPrepareHearthWorld;
    game.warmArt = origWarmArt;
    closeHearthPortals();
  }
}

// 7. Town Portal Floor Picker & Endless Torment (> 500) support
{
  const c = newCharData('barbarian', 'Delver');
  assert.equal(game.maxPortalFloor(c), 1, 'fresh hero max portal floor is 1');
  c.deepest = 42;
  c.depth = 38;
  assert.equal(game.maxPortalFloor(c), 43, 'hero who cleared 42 can open up to floor 43');
  c.deepest = 500;
  c.depth = 500;
  c.endgameHighestUnlockedDepth = 501;
  assert.equal(game.maxPortalFloor(c), 501, 'hero who beat Depth 500 can open Endless Torment Depth 501');
  c.deepest = 515;
  c.depth = 515;
  c.endgameHighestUnlockedDepth = 516;
  assert.equal(game.maxPortalFloor(c), 516, 'Endless Torment progression preserved past 500');
}

// 8. Walkover ground scatter & 10-grade gem loot filter
{
  assert.equal(walkOverProp('skull_waymarker_pile'), true, 'skull pile scatter is walkable');
  assert.equal(walkOverProp('gothic_rubble_2'), true, 'numbered gothic rubble is walkable');
  assert.equal(walkOverProp('dead_shrub'), true, 'low dead shrub is walkable');
  assert.equal(walkOverProp('barrel_closed'), false, 'barrels stay solid');
  assert.equal(walkOverProp('bookshelf_tall'), false, 'bookshelves stay solid');

  G.settings.lootFilter = { on: true, weapon: 0, offhand: 0, armor: 0, ring: 0, gems: 7, upgrades: true, keep: false };
  assert.equal(filterPasses(makeGem('ruby', 6)), false, 'grade 6 gem hidden when gems threshold is 7 (Royal)');
  assert.equal(filterPasses(makeGem('ruby', 7)), true, 'grade 7 (Royal) gem passes');
  assert.equal(filterPasses(makeGem('ruby', 9)), true, 'grade 9 (Starlight) gem passes');
  assert.equal(filterPasses(makeGem('sig', 0)), true, 'Sigil stones pass whenever gem pickup is enabled');
  G.settings.lootFilter = { on: false };
}

console.log('test_storage_and_town_qol.mjs: ALL CHECKS PASSED');
