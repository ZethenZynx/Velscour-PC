import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { actSelectionRows, act2Unlocked, act3Unlocked, act4Unlocked, campaignLoginTown, actFinaleExit, recordActFinaleProgress } from '../../src/game/actselection.js';
import { G } from '../../src/state.js';
import { game } from '../../src/game/game.js';
import { UI } from '../../src/ui/ui.js';
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { migrate, newCharData } = await import('../../src/game/save.js');

assert.deepEqual(actSelectionRows({ depth: 1, deepest: 0 }).map((a) => a.unlocked), [true, false, false, false]);
assert.deepEqual(actSelectionRows({ depth: 25, deepest: 24 }).map((a) => a.unlocked), [true, false, false, false], 'reaching depth 25 without clearing it does not unlock Act II');
assert.deepEqual(actSelectionRows({ depth: 26, deepest: 25 }).map((a) => a.unlocked), [true, true, false, false]);
assert.deepEqual(actSelectionRows({ depth: 76, deepest: 75 }).map((a) => a.unlocked), [true, true, true, true], 'Act III town remains available after the Act IV finale');
assert.deepEqual(actSelectionRows({ depth: 2, deepest: 0, visitedAct2Town: true }).map((a) => a.unlocked), [true, true, false, false]);
assert.equal(actSelectionRows({ depth: 1, deepest: 24, cleared: { 25: true } })[1].unlocked, true, 'legacy clear records unlock Act II');
assert.equal(actSelectionRows({ depth: 30, deepest: 29 })[1].requirement, 'Defeat Ossuarch and complete Depth 25 to unlock Act 2.');
assert.equal(actSelectionRows({ deepest: 74 })[3].requirement, "Complete the Act III finale at Depth 75 to unlock Tessariel's Keep.");
assert.equal(act2Unlocked({ depth: 25, deepest: 24 }), false);
assert.equal(act3Unlocked({ deepest: 49, cleared: {} }), false);
assert.equal(act3Unlocked({ deepest: 50 }), true);
assert.equal(act4Unlocked({ depth: 76, deepest: 74 }), false, 'display depth alone does not bypass the unlock milestone');
assert.equal(act4Unlocked({ deepest: 75 }), true);
assert.equal(act4Unlocked({ cleared: { 75: true } }), true);
assert.equal(campaignLoginTown({ deepest: 0 }), 'act1');
assert.equal(campaignLoginTown({ deepest: 25, cleared: { 25: true } }), 'act2');
assert.equal(campaignLoginTown({ deepest: 50, cleared: { 25: true, 50: true }, lastTown: 'act2' }), 'act3', 'Act III unlock takes precedence over an older saved town');
assert.equal(campaignLoginTown({ deepest: 75, cleared: { 75: true }, lastTown: 'act3' }), 'act4');
assert.equal(campaignLoginTown({ deepest: 100, cleared: { 100: true }, lastTown: 'act4' }), 'act4', 'post-campaign characters retain the Keep as their home');

for (const [depth, nextDepth, town] of [[25, 26, 'act2'], [50, 51, 'act3'], [75, 76, 'act4'], [100, 101, 'post-campaign']]) {
  const before = { depth, deepest: depth - 1, lastTown: 'act1', cleared: {} };
  assert.deepEqual(actFinaleExit(depth), { depth: nextDepth, town, townName: actFinaleExit(depth).townName });
  const destination = recordActFinaleProgress(before, depth);
  assert.equal(destination.town, town);
  assert.equal(before.depth, nextDepth, `Depth ${depth} progression is recorded without leaving the active level`);
  assert.equal(before.deepest, depth);
  assert.equal(before.cleared[depth], true);
  assert.equal(before.lastTown, 'act1', 'recording a finale does not change the character location');
  recordActFinaleProgress(before, depth);
  assert.equal(before.depth, nextDepth, 'repeated completion does not advance beyond the next campaign depth');
}
for (const depth of [24, 26, 49, 51, 74, 76, 99, 101]) assert.equal(actFinaleExit(depth), null, `${depth} is not an Act finale`);
assert.equal(recordActFinaleProgress({}, 24), null, 'non-finale progression is unchanged');

const fresh = newCharData('paladin', 'Fresh');
migrate(fresh);
assert.equal(fresh.act2AutoTravelDone, false, 'new characters retain the pending Act II arrival');
assert.equal(fresh.act4AutoTravelDone, false, 'new characters retain the pending Act IV arrival');
const legacy = newCharData('paladin', 'Legacy');
delete legacy.act2AutoTravelDone;
legacy.deepest = 25;
migrate(legacy);
assert.equal(legacy.act2AutoTravelDone, true, 'existing Act II progress migrates without an unsolicited teleport');
const legacyAct4 = newCharData('paladin', 'Legacy Act IV');
legacyAct4.deepest = 76;
legacyAct4.lastTown = 'act2';
delete legacyAct4.act4AutoTravelDone;
migrate(legacyAct4);
assert.equal(legacyAct4.lastTown, 'act4', 'legacy endgame characters return to the new official home');
assert.equal(legacyAct4.act4AutoTravelDone, true, 'legacy Act IV progress does not trigger a first-arrival teleport');
const legacyAct3 = newCharData('paladin', 'Legacy Act III');
legacyAct3.depth = 51;
legacyAct3.deepest = 50;
legacyAct3.cleared = { 25: true, 50: true };
legacyAct3.visitedAct3Town = true;
legacyAct3.lastTown = 'act2';
migrate(legacyAct3);
assert.equal(legacyAct3.lastTown, 'act2', 'migration preserves the actual last visited town');
assert.equal(legacyAct3.act3AutoTravelDone, true, 'existing Act III progress does not trigger an unsolicited teleport');
assert.equal(campaignLoginTown(legacyAct3), 'act3', 'login home repairs from the character’s saved campaign milestone');
legacyAct3.lastTown = 'act3';
migrate(legacyAct3);
assert.equal(legacyAct3.lastTown, 'act3', 'Act III is a valid saved town and remains intact during migration');
const repairedAct2 = newCharData('ranger', 'Huntress');
Object.assign(repairedAct2, {
  level: 87, depth: 46, deepest: 45, cleared: { 25: true, 45: true },
  lastTown: 'act2', visitedAct2Town: true, act2AutoTravelDone: true,
  visitedAct3Town: false, act3AutoTravelDone: false,
  visitedAct4Town: false, act4AutoTravelDone: false,
  endgameHighestUnlockedDepth: 101,
});
migrate(repairedAct2);
assert.equal(repairedAct2.depth, 46, 'separate Endgame access does not rewrite the Ranger campaign depth on load');
assert.equal(repairedAct2.deepest, 45);
assert.equal(repairedAct2.lastTown, 'act2', 'depth-46 campaign save resumes in Act II town');
assert.equal(act3Unlocked(repairedAct2), false, 'Depth 46 does not unlock Act III');
assert.equal(act4Unlocked(repairedAct2), false, 'Depth 46 does not unlock Act IV');
assert.equal(repairedAct2.endgameHighestUnlockedDepth, 101, 'separate Endgame access is preserved');

const [gameSource, townSource, act2TownSource, keepWorldSource, keepGameSource, rendererSource] = await Promise.all([
  readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/world/town.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/world/act2town.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/world/keepworld.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/game/tessarielskeep.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/game/render.js', import.meta.url), 'utf8'),
]);
assert.match(gameSource, /x: t\.breach\.x, y: t\.breach\.y, active: true, color: '#3a8aff', reach: 2\.0,[\s\S]*?label: 'Portal to the Acts'/,
  'Herrington Hollow uses the original blue portal at the former Breach pad');
assert.match(gameSource, /if \(t\.breach\) world\.portals\.push\(\{[\s\S]*?x: t\.breach\.x, y: t\.breach\.y, active: true, color: '#3a8aff', reach: 2\.0,[\s\S]*?label: 'Portal to the Acts'/,
  'Sunscorch Oasis uses the same original blue portal at its former Breach pad');
assert.equal((gameSource.match(/keepGate: true/g) || []).length, 0, 'no Act portal is redirected to the green Keep gate renderer');
assert.match(gameSource, /async enterTessarielKeep\(\)[\s\S]*?buildTessarielKeep\(this/,
  'Act IV builds the new town through the game entry flow');
assert.match(gameSource, /this\.enterTown\(true\)/, 'character login uses progression-based town selection');
const bossHandler = gameSource.match(/world\.onBossKilled = \(m\) => \{([\s\S]*?)\n    \};/);
assert.ok(bossHandler, 'campaign boss completion handler exists');
assert.doesNotMatch(bossHandler[1], /void this\.enterAct2Town\(|void this\.enterAct3Town\(|void this\.enterTessarielKeep\(|setTimeout\(\(\) => victoryScreen/,
  'defeating an Act finale never forces a town transition or victory-screen transition');
assert.match(bossHandler[1], /recordActFinaleProgress\(c, depth\)/, 'finale progression is recorded while the dungeon stays loaded');
assert.match(bossHandler[1], /if \(world\.practice\) \{[\s\S]*?exit\.active = true;[\s\S]*?return;\s*\}\s*if \(biome\.overworld[\s\S]*?this\.awardHeresyBounty\(world, m\)/,
  'practice boss defeats open an exit and return before any campaign rewards or clears are recorded');
assert.match(bossHandler[1], /if \(m\.isVelscour && !world\.practice && depth === FINAL_DEPTH\)/, 'only the true Depth 100 Velscour encounter unlocks endgame');
assert.match(gameSource, /world\.practice = biome\.id === 'throne' && practiceFinalBoss && !world\.unbound/,
  'an explicitly requested practice fight remains practice even when entered at Depth 100');
assert.match(gameSource, /const canUseExit = !!exit\?\.active;[\s\S]*?const actFinale = actFinaleExit\(world\.depth\);[\s\S]*?if \(actFinale && world\.depth < FINAL_DEPTH[\s\S]*?void this\.enterAct2Town\(\)[\s\S]*?void this\.enterAct3Town\(\)[\s\S]*?void this\.enterTessarielKeep\(\)/,
  'Depths 25, 50 and 75 transition only through their active exit portal');
assert.match(gameSource, /openVendor: \(id\) => Vendor\.open\(id\)[\s\S]*?openStash: \(\) => Stash\.open\(\)[\s\S]*?openReliquary: \(\) => G\.ui\.reliquary\.open\(\)[\s\S]*?openJewelBox: \(\) => JewelBox\.open\(\)/,
  'Keep merchants and storage use fork-native interfaces');
assert.match(keepGameSource, /use: \(\) => game\.confirmDungeon\(\)/, 'Keep depth gate uses the existing portal-to-depths flow');
assert.match(keepGameSource, /color: '#3a8aff', reach: 2, label: 'Portal to the Acts', use: \(\) => game\.openActSelection\(\)[\s\S]*?label: `Portal - Depth \$\{game\.maxPortalFloor\(G\.char\)\}`[\s\S]*?game\.confirmDungeon\(\)/,
  'the Keep uses the original blue Acts portal and preserves its separate Depths portal');
assert.match(keepWorldSource, /map\.c3only = true[\s\S]*?map\.keep = true/, 'the original isometric Keep terrain and collision data are retained');
assert.match(rendererSource, /if \(p\.keepGate\) return drawKeepGate\(ctx, p\)/, 'the renderer retains the Keep gate for any other intended callers');
assert.match(rendererSource, /if \(n\.keepFlame\)[\s\S]*?drawSacredFlame/, 'the original central Sacred Flame animation is rendered');
assert.doesNotMatch(gameSource, /Travel to Current Town/, 'the misleading current-town action remains removed');
const saveSource = await readFile(new URL('../../src/game/save.js', import.meta.url), 'utf8');
assert.match(saveSource, /c\.act4AutoTravelDone = !!\(c\.visitedAct4Town \|\| c\.deepest >= 75 \|\| c\.cleared\[75\]\)/, 'legacy saves at the Act IV milestone do not auto-teleport');
const act1TownEntry = gameSource.match(/enterTown\(login = false\) \{([\s\S]*?)const tileset = biomeTileSet\(TOWN_BIOME\)/)?.[1] || '';
const act2TownEntry = gameSource.match(/async enterAct2Town\(fromCheat = false\) \{([\s\S]*?)await loadSeaOfSandPack\(\)/)?.[1] || '';
const act3TownEntry = gameSource.match(/async enterAct3Town\(fromCheat = false\) \{([\s\S]*?)await loadBiomeArt\(ACT3_TOWN_BIOME\)/)?.[1] || '';
for (const [act, entry] of [[1, act1TownEntry], [2, act2TownEntry], [3, act3TownEntry]]) {
  assert.ok(entry, `Act ${act} town entry path exists`);
  assert.doesNotMatch(entry, /maxPortalFloor\(c\)|c\.depth\s*=|c\.cleared\[|c\.deepest\s*=/,
    `entering Act ${act} town cannot convert an Endgame portal depth into campaign progress`);
}

const oldDialog = UI.dialog;
const oldTown = game.enterTown;
const oldAct2Town = game.enterAct2Town;
const oldAct3Town = game.enterAct3Town;
const oldKeep = game.enterTessarielKeep;
let dialogSpec, clicked = [];
const buttons = [1, 2, 3, 4].map((act) => ({ dataset: { act: String(act) }, addEventListener(type, fn) { this.click = fn; } }));
UI.dialog = (spec) => {
  dialogSpec = spec;
  return { close() { clicked.push('closed'); }, box: { querySelectorAll: () => buttons.filter((button) => actSelectionRows(G.char).find((row) => row.act === Number(button.dataset.act))?.unlocked) } };
};
// Exercise the real login resolver without generating town worlds.
game.enterAct2Town = () => clicked.push('act2-login');
game.enterAct3Town = () => clicked.push('act3-login');
game.enterTessarielKeep = () => clicked.push('act4-login');
G.world = null;
G.char = { depth: 51, deepest: 50, cleared: { 25: true, 50: true }, lastTown: 'act2', visitedAct3Town: true };
oldTown.call(game, true);
assert.deepEqual(clicked, ['act3-login'], 'login picks Act III even when stale last-town data points to Act II');
clicked = [];
G.char = { depth: 26, deepest: 25, cleared: { 25: true }, lastTown: 'act1' };
oldTown.call(game, true);
assert.deepEqual(clicked, ['act2-login'], 'Act I finale progression selects Act II at login');
clicked = [];
G.char = { depth: 101, deepest: 100, cleared: { 25: true, 50: true, 75: true, 100: true }, lastTown: 'act3' };
oldTown.call(game, true);
assert.deepEqual(clicked, ['act4-login'], 'post-campaign login remains at Tessariel’s Keep');
clicked = [];
G.char = { depth: 30, deepest: 50, cleared: { 25: true, 50: true }, lastTown: 'act2', visitedAct2Town: true };
oldTown.call(game, true);
assert.deepEqual(clicked, ['act3-login'], 'a revisit to an earlier town cannot lower the progression-based login destination');
clicked = [];
oldTown.call(game, false);
assert.deepEqual(clicked, ['act2-login'], 'ordinary return-to-town keeps the last town the player chose');
clicked = [];
game.enterTown = () => clicked.push('act1-town');
game.enterAct2Town = () => clicked.push('act2-town');
game.enterAct3Town = () => clicked.push('act3-town');
game.enterTessarielKeep = () => clicked.push('act4-town');
G.char = { depth: 25, deepest: 24, cleared: { 24: true } };
try {
  game.openActSelection();
  assert.match(dialogSpec.html, /ACT 2[\s\S]*?The Scorched Wastes[\s\S]*?Locked/);
  assert.match(dialogSpec.html, /data-act="2" disabled>Locked/);
  assert.equal(buttons[1].click, undefined, 'locked Act II has no travel handler');
  assert.match(dialogSpec.html, /data-act="3" disabled>Locked/);
  assert.match(dialogSpec.html, /data-act="4" disabled>Locked/);
  assert.match(dialogSpec.html, /Tessariel&#39;s Keep/);

  G.char = { depth: 51, deepest: 50, cleared: { 25: true, 50: true } };
  clicked = [];
  game.openActSelection();
  assert.equal(dialogSpec.title, 'PORTAL TO THE ACTS');
  assert.equal(dialogSpec.buttons[0].label, 'Cancel');
  assert.match(dialogSpec.html, /ACT 3[\s\S]*?The Frozen Peaks/);
  assert.match(dialogSpec.html, /Depths 51[\s\S]*?75/);
  assert.match(dialogSpec.html, /Town: Bellmourn/);
  assert.match(dialogSpec.html, /ACT 4[\s\S]*?Velscour&#39;s Throne/);
  assert.doesNotMatch(dialogSpec.html, /Travel to Current Town/);
  buttons[1].click();
  assert.deepEqual(clicked, ['closed', 'act2-town'], 'unlocked Act II travel remains available');
  buttons[2].click();
  assert.deepEqual(clicked.slice(-2), ['closed', 'act3-town'], 'unlocked Act III travel routes to Bellmourn');

  G.char = { depth: 26, deepest: 25, cleared: { 25: true } };
  clicked = [];
  game.openActSelection();
  buttons[0].click();
  assert.deepEqual(clicked, ['closed', 'act1-town'], 'travel from Act II back to Act I remains available');

  G.char = { depth: 76, deepest: 75, cleared: { 75: true } };
  clicked = [];
  game.openActSelection();
  assert.match(dialogSpec.html, /ACT 4[\s\S]*?Velscour&#39;s Throne[\s\S]*?Tessariel&#39;s Keep/);
  buttons[3].click();
  assert.deepEqual(clicked, ['closed', 'act4-town'], 'Act IV travel routes to Tessariel’s Keep');
  // Exercise the real active-exit dispatch for each Act finale.
  clicked = [];
  for (const [depth, expected] of [[25, 'act2-town'], [50, 'act3-town'], [75, 'act4-town']]) {
    game.useExit({ depth }, { active: true });
    assert.deepEqual(clicked, [expected], `Depth ${depth} exit routes to its Act town only after use`);
    clicked = [];
  }

  // Depth 100 retains the explicit Return to Town choice.
  G.char = { depth: 101, deepest: 100, cleared: { 100: true }, lastTown: 'act4' };
  let finaleDialog;
  UI.dialog = (spec) => { finaleDialog = spec; return {}; };
  game.enterTown = () => clicked.push('post-campaign-town');
  game.useExit({ depth: 100, boss: { isVelscour: true } }, { active: true });
  assert.equal(finaleDialog.title, 'Demon Lord Velscour Defeated');
  assert.deepEqual(clicked, [], 'Depth 100 does not transition until the player chooses Return to Town');
  finaleDialog.buttons[0].fn();
  assert.deepEqual(clicked, ['post-campaign-town']);

  // A skull-command practice encounter is not a campaign clear, even when it
  // is entered while the character's current depth is the Depth 100 finale.
  G.char = { depth: 45, deepest: 44, cleared: { 25: true, 44: true }, lastTown: 'act2' };
  clicked = [];
  game.enterTown = () => clicked.push('practice-town');
  game.useExit({ depth: 45, practice: true, boss: { isVelscour: true }, biome: { id: 'throne' } }, { active: true });
  assert.equal(finaleDialog.title, 'Practice Encounter Complete');
  finaleDialog.buttons[0].fn();
  assert.deepEqual(clicked, ['practice-town']);
  assert.equal(G.char.depth, 45, 'practice return preserves the character depth');
  assert.equal(G.char.deepest, 44, 'practice return does not unlock campaign depths');
  assert.deepEqual(G.char.cleared, { 25: true, 44: true }, 'practice return does not create campaign clear flags');
} finally {
  UI.dialog = oldDialog;
  game.enterTown = oldTown;
  game.enterAct2Town = oldAct2Town;
  game.enterAct3Town = oldAct3Town;
  game.enterTessarielKeep = oldKeep;
  G.char = null;
}

console.log('Act selection portal checks passed.');
