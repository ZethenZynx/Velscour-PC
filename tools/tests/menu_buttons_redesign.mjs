import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { migrateMinimapSquareBounds, normalizeLayoutState } from '../../src/ui/ui-layout.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../../index.html');
const hud = read('../../src/ui/hud.js');
const input = read('../../src/core/input.js');
const game = read('../../src/game/game.js');
const css = read('../../css/style.css');
const layout = read('../../src/ui/layoutcustomizer.js');
const screens = read('../../src/ui/screens.js');
const names = read('../../src/ui/talents.js') + read('../../src/ui/skills.js') + screens + read('../../src/game/player.js') + read('../../talents.html') + read('../../classes.html') + read('../../skills.html') + read('../../wiki.html');
const { G } = await import('../../src/state.js');
const { getKeyBinding, input: liveInput, keyBindingConflict, resetKeyBindings, setKeyBinding } = await import('../../src/core/input.js');

const group = html.match(/<div id="hud-buttons">([\s\S]*?)<\/div>/)?.[1] || '';
const actions = [...group.matchAll(/data-act="([^"]+)"/g)].map((match) => match[1]);
const expectedActions = ['character', 'inventory', 'skills', 'talents', 'quest', 'achievements', 'contact', 'menu'];
assert.deepEqual(actions, expectedActions, 'all eight buttons have the permanent requested order');
assert.deepEqual([...hud.matchAll(/\{ act: '([^']+)'/g)].map((match) => match[1]), expectedActions, 'runtime repairs use the same button order');

const markupButtons = [...group.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)];
assert.equal(markupButtons.length, 8);
for (const [, inner] of markupButtons) {
  const icon = inner.match(/src="(assets\/ui\/menu_[^\"]+\.webp)"/);
  assert.ok(icon, 'each menu action uses its dedicated raster icon');
  const asset = new URL(`../../${icon[1]}`, import.meta.url);
  assert.ok(existsSync(asset), `${icon[1]} exists`);
  assert.ok(statSync(asset).size > 1000, `${icon[1]} is a substantive image asset`);
  assert.doesNotMatch(inner, /<(?:text|span)\b/i, 'buttons remain icon-only');
}

assert.match(hud, /ensureMenuButtons\(\)/);
assert.match(hud, /this\.ensureMenuButtons\(\);[\s\S]*?CharacterPortrait\.init/);
assert.match(hud, /root\.addEventListener\('click'/, 'delegated click handling survives runtime button repair');
assert.match(hud, /}, 900\)/, 'menu tooltips keep the requested hover delay');
assert.match(hud, /getKeyBinding\(item\.shortcutAction\)/, 'tooltip keys reflect current bindings');
assert.match(hud, /keyBindingConflict\(item\.shortcutAction\)/, 'tooltip surfaces a real key conflict');
assert.match(hud, /icon\.src = `assets\/ui\/\$\{item\.icon\}\?v=/, 'runtime-repaired icons carry the deployment stamp');
assert.match(hud, /description: 'Your legacy and achievements are coming soon\.'/);
assert.match(html, /aria-label="Velscour"/);
assert.match(html, /aria-label="Legacy"/);

assert.match(input, /id: 'legacy',[^\n]*defaultKey: 'KeyY'/);
assert.match(input, /id: 'velscourContact',[^\n]*defaultKey: 'KeyB'/);
assert.match(input, /id: 'furyPotion',[^\n]*defaultKey: 'KeyV'/, 'V remains reserved for Fury Potion');
assert.match(input, /function setKeyBinding\(action, code\)/);
assert.match(input, /code !== null/);
assert.match(input, /if \(isTyping\(e\) && e\.code !== 'Escape'\) return/, 'shortcuts are suppressed in text inputs');
assert.match(input, /t\.tagName === 'SELECT'/, 'select controls are treated as typing/focus targets');
assert.match(screens, /e\.code === "Backspace" \|\| e\.code === "Delete"[\s\S]*setKeyBinding\(capturingKeybind, null\)/, 'keyboard shortcuts can be unbound');
assert.match(game, /input\.consumeAction\('legacy'\)[\s\S]*?hudAction\('achievements'\)/);
assert.match(game, /input\.consumeAction\('velscourContact'\)[\s\S]*?hudAction\('contact'\)/);
assert.match(game, /requestAnimationFrame\(\(\) => \{ if \(inputEl\.isConnected\) \{ inputEl\.focus\(\); inputEl\.select\(\); \} \}\)/, 'Velscour dialog automatically focuses its password field');
assert.doesNotMatch(css, /body\.in-keep\s+#velscour-skull\s*\{/i, 'Velscour button is not hidden in Tessariel’s Keep');
assert.match(layout, /\['hud-buttons', 'Menu'/, 'customizer exposes the renamed Menu element');

G.settings.keybinds = {};
G.char = { macros: [] };
assert.equal(getKeyBinding('legacy'), 'KeyY');
assert.equal(getKeyBinding('velscourContact'), 'KeyB', 'Velscour defaults to unused B');
assert.equal(getKeyBinding('furyPotion'), 'KeyV', 'V remains Fury Potion');
liveInput.pressed.add('KeyB');
assert.equal(liveInput.consumeAction('velscourContact'), true, 'configured Velscour shortcut consumes its key');
liveInput.pressed.add('KeyY');
assert.equal(liveInput.consumeAction('legacy'), true, 'configured Legacy shortcut consumes its key');
assert.equal(setKeyBinding('velscourContact', null), true, 'shortcut can be unbound');
assert.equal(getKeyBinding('velscourContact'), null);
assert.equal(liveInput.consumeAction('velscourContact'), false, 'unbound shortcut cannot trigger');
G.settings.keybinds = { velscourContact: 'KeyV' };
assert.deepEqual(keyBindingConflict('velscourContact'), { code: 'KeyV', label: 'Fury potion' }, 'a pre-existing customization conflict is reported');
liveInput.pressed.add('KeyV');
assert.equal(liveInput.consumeAction('velscourContact'), false, 'a conflicting customized shortcut does not steal Fury Potion');
resetKeyBindings();

assert.match(css, /#hud-buttons \{ display: flex; gap: 2px; \}/);
assert.match(css, /\.hbtn \{[^}]*display: grid; place-items: center/);
assert.match(css, /\.hbtn img \{[^}]*aspect-ratio: 1/);
assert.match(css, /body\.touch #hud-buttons \{[^}]*flex-wrap: wrap/);
assert.match(html, /id="minimap-wrap"/);

const migrated = normalizeLayoutState({ profiles: { default: { layouts: { minimap: { x: .31, y: .07, width: 274, height: 203 } } } } });
assert.equal(migrateMinimapSquareBounds(migrated), true);
assert.equal(migrated.profiles.default.layouts.minimap.x, .31, 'saved horizontal position is preserved');
assert.equal(migrated.profiles.default.layouts.minimap.y, .07, 'saved vertical position is preserved');
assert.equal(migrated.profiles.default.layouts.minimap.width, 210, 'legacy row padding and margins are removed from saved width');
assert.equal(migrated.profiles.default.layouts.minimap.height, 203);
assert.equal(migrateMinimapSquareBounds(migrated), false, 'layout conversion runs only once');

assert.doesNotMatch(names, /Passive Talents|Passive Talent Tree|passive talent tree/i, 'retired talent label is absent from checked player-facing content');
assert.match(screens, /<kbd>\$\{key\('velscourContact'\)\}<\/kbd> Velscour/);

console.log('Menu order, icons, stamped runtime repair, Keep visibility, dynamic/unbindable shortcuts, text-input suppression, nomenclature, and saved-layout behavior passed.');
