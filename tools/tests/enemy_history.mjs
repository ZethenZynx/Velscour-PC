import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { syncTargetPanelVisibility } from '../../src/ui/hud-visibility.mjs';
import { enemyResourcePools } from '../../src/ui/enemy-resources.mjs';
import {
  appendEnemyHistory, createEnemyHistorySaveQueue, ENEMY_HISTORY_LIMIT, ENEMY_HISTORY_STORAGE_KEY,
  loadEnemyHistory, normalizeEnemyHistory, saveEnemyHistory,
} from '../../src/ui/enemyhistory.js';

const history = [];
const targetClasses = new Set(['hidden', 'ui-layout-hidden']);
const targetPanel = { classList: { toggle(name, force) { if (force) targetClasses.add(name); else targetClasses.delete(name); } } };
assert.equal(syncTargetPanelVisibility(targetPanel, true, true), true, 'a valid target appears when enabled');
assert.equal(targetClasses.has('hidden'), false, 'show clears the stale hidden state');
assert.equal(targetClasses.has('ui-layout-hidden'), true, 'settings visibility does not erase customized layout visibility');
assert.equal(syncTargetPanelVisibility(targetPanel, false, true), false, 'disabling immediately hides a currently visible target');
assert.equal(syncTargetPanelVisibility(targetPanel, true, true), true, 're-enabling immediately restores the same current target');
assert.equal(syncTargetPanelVisibility(targetPanel, true, false), false, 'the panel remains hidden when its normal display conditions are not met');
for (let i = 0; i < 105; i++) appendEnemyHistory(history, {
  key: `enemy-${i}`, name: `Enemy ${i}`, art: `art-${i}`, level: i + 1,
  maxHp: 100 + i, hp: 75 + i, dmg: 12 + i, affixes: ['strong'],
  dungeonAffixes: ['fortified'], res: { fire: 0.4 }, classId: 'paladin', classPal: { armor: '#aabbcc' }, thumbnail: 'data:image/png;base64,abc',
});
assert.equal(history.length, ENEMY_HISTORY_LIMIT, 'history retains no more than 100 encounters');
assert.equal(history[0].key, 'enemy-5', 'oldest encounter is discarded first');
assert.equal(history.at(-1).key, 'enemy-104', 'newest encounter remains last');
assert.equal(appendEnemyHistory(history, { key: 'enemy-104', name: 'Repeated target' }).added, false, 'the same enemy cannot create duplicate history entries');

const stored = new Map();
const storage = { getItem: (key) => stored.get(key) || null, setItem: (key, value) => stored.set(key, value) };
assert.equal(saveEnemyHistory(history, storage), true, 'history persists to local storage');
const restored = loadEnemyHistory(storage);
assert.equal(restored.length, 100, 'saved history restores with its bound');
assert.equal(restored[4].art, 'art-9', 'artwork reference survives saving');
assert.equal(restored[4].maxHp, 109, 'enemy statistics survive saving');
assert.deepEqual(restored[4].affixes, ['strong'], 'elite affixes survive saving');
assert.deepEqual(restored[4].dungeonAffixes, ['fortified'], 'dungeon affixes survive saving');
assert.deepEqual(restored[4].res, { fire: 0.4 }, 'resistances survive saving');
assert.equal(restored[4].classId, 'paladin', 'enemy class identifier survives saving');
assert.deepEqual(restored[4].classPal, { armor: '#aabbcc' }, 'enemy palette survives saving');
assert.equal(restored[4].thumbnail, 'data:image/png;base64,abc', 'recorded artwork thumbnail survives saving');
assert.equal(stored.has(ENEMY_HISTORY_STORAGE_KEY), true);
assert.deepEqual(normalizeEnemyHistory('invalid'), [], 'invalid stored data safely falls back to empty history');
assert.deepEqual(enemyResourcePools({ mana: 18, maxMana: 40, rage: 25, maxRage: 100 }).map(({ name, current, max }) => ({ name, current, max })), [
  { name: 'Mana', current: 18, max: 40 }, { name: 'Rage', current: 25, max: 100 },
], 'primary and class-specific pools are read without inventing absent resources');
assert.deepEqual(enemyResourcePools({ hp: 1, maxHp: 1 }), [], 'enemies without resource pools reserve no extra bars');
assert.deepEqual(enemyResourcePools({ primaryResource: { name: 'Aether', current: 100, max: 50, color: '#a080ff' }, secondaryResource: { name: 'Resolve', current: 2, max: 4 } }).map(({ name, current, max, color }) => ({ name, current, max, color })), [
  { name: 'Aether', current: 50, max: 50, color: '#a080ff' }, { name: 'Resolve', current: 2, max: 4, color: null },
], 'generic resources are clamped and support future player targets');

let timerId = 0;
const timersPending = new Map();
const fakeTimers = {
  setTimeout(fn) { const id = ++timerId; timersPending.set(id, fn); return id; },
  clearTimeout(id) { timersPending.delete(id); },
};
let writes = 0;
const countedStorage = { setItem(key, value) { writes++; stored.set(key, value); } };
const queuedHistory = [];
const saver = createEnemyHistorySaveQueue(queuedHistory, countedStorage, 750, fakeTimers);
saver.schedule(); saver.schedule();
assert.equal(timersPending.size, 1, 'encounter saves coalesce into one pending write');
assert.equal(writes, 0, 'queued writes do not synchronously serialize during target updates');
const [timer, runSave] = [...timersPending.entries()][0];
timersPending.delete(timer); runSave();
assert.equal(writes, 1, 'coalesced history is persisted once after the delay');
saver.schedule();
assert.equal(saver.flush(), true, 'pending save can be flushed before the page is hidden');
assert.equal(saver.pending(), false, 'flush clears its scheduled timer');
assert.equal(writes, 2, 'flush persists the most recent history immediately');

const hud = await readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8');
assert.match(hud, /if \(cur\) \{[\s\S]*?this\.recordEnemy\(cur\)/, 'encounters are recorded during target updates');
assert.match(hud, /thumbnail: ''/, 'new encounter recording avoids synchronous thumbnail generation');
assert.doesNotMatch(hud, /toDataURL\('image\/png'\)/, 'recording an encounter does not encode a thumbnail synchronously');
assert.match(hud, /record\.classId && classSprite\(record\.classId, 150, record\.classPal \|\| null\)/, 'history artwork is reconstructed from saved class identifiers');
assert.match(hud, /this\.enemyHistorySaver\?\.schedule\(\)/, 'new encounters batch local-storage writes');
assert.match(hud, /enemyHistorySaver\?\.flush\(\)/, 'pending encounter history flushes when leaving the page');
assert.match(hud, /if \(cur && !this\.enemyHistoryReviewing\) this\.tb = cur/, 'new targets do not interrupt history review');
assert.match(hud, /syncTargetPanelVisibility\(box, G\.settings\.showTargetBox, !!t\)/, 'target visibility is reconciled in both directions even when the target is cached');
assert.match(hud, /applyVisibilitySettings\(\)\s*\{[\s\S]*?if \(G\.world\) this\.updateTarget\(\)/, 'configuration changes refresh the target panel immediately');
assert.match(hud, /G\.settings\.showEnemyInformation === false/, 'supplementary enemy information has an independently persisted visibility setting');
assert.match(hud, /set\('tbLevel', t\.level \? String\(t\.level\) : ''/, 'the portrait level is a standalone number');
assert.match(hud, /if \(targetContentChanged\) G\.uiLayoutCustomizer\?\.refreshElement\?\.\('current-enemy'\)/, 'customizer selection bounds refresh only when target content changes');
assert.match(hud, /box\.classList\.remove\('dead', 'big', 'no-pic', 'no-info', \.\.\.ranks\)/, 'target updates preserve unrelated layout visibility classes');
assert.match(hud, /const meter = \$\('#damage-meter'\);[\s\S]*?meter\.classList\.toggle\('hidden', G\.settings\.showHeroStats === false\)/, 'the existing Battle Ledger visibility preference continues to control both separated panels');
assert.match(hud, /tb-history-position/, 'history position is displayed');
const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
assert.match(html, /id="tb-portrait-wrap"[\s\S]*?id="tb-level"/, 'the right-hand portrait owns its level overlay');
assert.match(html, /id="tb-previous"[^>]*aria-label="Previous enemy"[^>]*>◀<\/button>/, 'previous control uses an accessible arrow-only button');
assert.match(html, /id="tb-history-position"[^>]*>0 of 0<\/span>/, 'history counter sits between navigation controls');
assert.match(html, /id="tb-next"[^>]*aria-label="Next enemy"[^>]*>▶<\/button>/, 'next control uses an accessible arrow-only button');
const css = await readFile(new URL('../../css/style.css', import.meta.url), 'utf8');
assert.match(css, /#tb-history-controls\s*\{[^}]*justify-content:\s*center/s, 'history footer centers its controls');
assert.match(css, /#tb-history-controls button\s*\{[^}]*flex:\s*0 0 26px[^}]*width:\s*26px[^}]*height:\s*22px/s, 'arrow buttons share compact fixed dimensions');
assert.match(css, /#target-box\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) 76px[^}]*width:\s*min\(270px,[^}]*height:\s*auto[^}]*background:\s*transparent[^}]*box-shadow:\s*none/s, 'the enemy frame mirrors the transparent character-frame dimensions');
assert.match(css, /#target-box\s*\{\s*zoom:\s*calc\(1 \/ var\(--interface-scale\)\)/s, 'enemy frame counteracts its parent UI zoom to match the independent character frame');
assert.match(css, /#tb-portrait-wrap\s*\{[^}]*grid-column:\s*2[^}]*grid-row:\s*1[^}]*width:\s*76px[^}]*height:\s*72px[^}]*background-image:\s*var\(--actionbar-slot-interior\)/s, 'the enemy portrait reuses the empty slot interior at character-frame dimensions');
assert.match(css, /\.character-portrait-meter\.health i\s*\{[^}]*hud-liquid-life\.webp/s, 'health meters use the extracted gritty globe liquid texture');
for (const file of ['hud-liquid-life.webp', 'hud-liquid-mana.webp']) {
  const asset = await readFile(new URL(`../../assets/ui/${file}`, import.meta.url));
  assert.equal(asset.toString('ascii', 0, 4), 'RIFF', `${file} is a WebP asset`);
  assert.equal(asset.toString('ascii', 8, 12), 'WEBP', `${file} loads through the Pages asset pipeline`);
}
assert.match(css, /#tb-level\s*\{[^}]*position:\s*absolute[^}]*top:\s*1px[^}]*right:\s*2px/s, 'the level badge is anchored to the portrait corner');
assert.match(css, /#target-box\.no-info #tb-name, #target-box\.no-info #tb-sub, #target-box\.no-info #tb-history-details, #target-box\.no-info #tb-history-controls\s*\{\s*display:\s*none/s, 'turning information off removes all supplementary rows');
assert.match(css, /#tb-pic\s*\{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*background:\s*transparent/s, 'portrait artwork keeps its transparent rendering');
assert.match(css, /#tb-name\s*\{[^}]*14px[^}]*overflow-wrap:\s*anywhere/s, 'enemy names are larger and can wrap without clipping');
assert.match(css, /#tb-history-details\s*\{[^}]*10px\/1\.3[^}]*overflow-wrap:\s*anywhere/s, 'statistics, affixes, and resistances use larger wrapping text');
assert.match(css, /body\.touch #tb-history-details\s*\{[^}]*font-size:\s*9px/s, 'small-screen history text stays readable');
assert.match(css, /body\.touch\.portrait #target-box\s*\{[^}]*width:\s*min\(220px, 47vw\)/s, 'portrait layout stays within the left HUD width');
const settings = await readFile(new URL('../../src/ui/screens.js', import.meta.url), 'utf8');
assert.match(settings, /<label>Show Enemy Information<\/label><input type="checkbox" data-k="showEnemyInformation" \$\{st\.showEnemyInformation !== false \? 'checked' : ''\}/, 'the enemy information preference defaults on');
console.log('Enemy history retention, deduplication, persistence, data fidelity, and review checks passed.');
