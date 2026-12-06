import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const geo = JSON.parse(readFileSync(new URL('../../assets/ui/hud.json', import.meta.url), 'utf8'));
const hud = readFileSync(new URL('../../src/ui/hud.js', import.meta.url), 'utf8');
const screens = readFileSync(new URL('../../src/ui/screens.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../css/style.css', import.meta.url), 'utf8');
const generator = readFileSync(new URL('../process_assets.py', import.meta.url), 'utf8');

assert.equal(geo.slots.length, 18, 'the obsolete backtick slot is absent');
assert.equal(geo.slotKeys.length, 18, 'shortcut art metadata matches interactive slots');
assert.deepEqual(geo.slotKeys, ['LMB','1','2','3','4','5','6','7','8','9','0','-','=','Z','X','C','V','RMB']);
assert.ok(geo.slots.every(({ w, h }) => w === 67 && h === 67), 'all slots have matching frame dimensions');
assert.ok(geo.slots.every((slot, i, slots) => i === 0 || Math.abs((slot.x - slots[i - 1].x) - 81) <= 1), 'slot spacing is uniform without clipped neighboring frames');
assert.ok(existsSync(new URL('../../assets/ui/hud-no-keypanels.webp', import.meta.url)), 'compact-mode source art is generated');
assert.match(generator, /Remove the obsolete\s+# backtick cell and rebuild the row from complete source cells/);
assert.match(generator, /Potion belt slots contain no baked bottle, silhouette or quantity/);
assert.match(generator, /range\(18\)/, 'the rebuilt HUD generates exactly eighteen slots');
assert.match(generator, /source_slots = .*range\(19\)/, 'source extraction accounts for, then omits, the obsolete cell');
assert.doesNotMatch(hud, /potion-art-mask|potionArtMasks/, 'the old visual concealment mask is removed');
assert.match(hud, /getKeyBinding\(`skill\$\{map\}`\)/, 'corner labels follow the active skill binding');
assert.match(hud, /getKeyBinding\(action\)/, 'potion panels and corner labels use active potion bindings');
assert.match(hud, /hud-no-keypanels\.webp/, 'compact mode uses clean artwork');
assert.match(screens, /Show Action Bar Keybind Panels[\s\S]*?data-k="showActionBarKeybindPanels"[\s\S]*?st\.showActionBarKeybindPanels !== false/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.actionbar-shortcut-corner/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.actionbar-potion-key-panel \{ display: none; \}/);
assert.doesNotMatch(css, /\.potion-art-mask/);

console.log('Action bar art geometry, shortcut mode and legacy-mask checks passed.');
