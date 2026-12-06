import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ACTION_BAR_THEMES, actionBarLayout, actionBarSvg, resourceOrbSvg } from '../../src/ui/actionbar-theme.mjs';
import { MANA_POOL_COLORS } from '../../src/data/mana-pool-colors.js';

const keys = ['LMB','1','2','3','4','5','6','7','8','9','0','-','=','Z','X','C','V','RMB'];
for (const mode of ['standard', 'compact']) {
  const layout = actionBarLayout(mode, keys.length);
  assert.equal(layout.slots.length, 18, `${mode} layout provides the exact action-bar slot count`);
  assert.ok(layout.slots.every((slot) => slot.w === 68 && slot.h > 0), `${mode} uses one consistent reusable slot frame size`);
  assert.ok(layout.slots.every((slot, i, all) => i === 0 || Math.abs((slot.x - all[i - 1].x) - 80.76) < 0.1), `${mode} evenly distributes all 18 slots`);
  assert.equal(layout.slotPanel !== null, mode === 'standard', `${mode} panel geometry is intentionally present or absent`);
}
assert.ok(actionBarLayout('compact').h < actionBarLayout('standard').h, 'compact artwork has a genuinely shorter layout');
assert.equal(ACTION_BAR_THEMES.velscour.id, 'velscour', 'all classes currently share a data-driven theme');
assert.equal(Object.keys(ACTION_BAR_THEMES).length, 1, 'future class themes do not duplicate HUD behavior');

const standard = decodeURIComponent(actionBarSvg({ mode: 'standard', slotCount: 18 }));
const compact = decodeURIComponent(actionBarSvg({ mode: 'compact', slotCount: 18 }));
assert.equal((standard.match(/id="action-slot-/g) || []).length, 18);
assert.equal((standard.match(/id="action-slot-/g) || []).length, (compact.match(/id="action-slot-/g) || []).length);
assert.doesNotMatch(standard, /<text|LMB|RMB|>1</, 'key lettering is not baked into art');
assert.doesNotMatch(standard, /potion|progress|#4169e1/i, 'potion art, experience fill and class resource color are separate layers');
assert.ok(standard.includes('orb-resource') && compact.includes('orb-resource'), 'both modes retain a neutral resource-globe frame');
assert.match(standard, /r="100" fill="none" stroke="url\(#metal\)" stroke-width="12"/, 'orb bezels are rings that leave the dynamic resource fill visible');
assert.notEqual(standard, compact, 'standard and compact are separately composed layouts');

for (const [classId, color] of Object.entries(MANA_POOL_COLORS)) {
  const fill = decodeURIComponent(resourceOrbSvg(color));
  assert.ok(fill.toLowerCase().includes(color.toLowerCase()), `${classId} resource fill uses its established class color`);
  if (classId !== 'wizard') assert.doesNotMatch(fill, /#4169e1/i, `${classId} fill has no baked blue source layer`);
}

const hud = await readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8');
assert.match(hud, /const SLOT_MAP = \[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 'hp', 'mp', 'rejuv', 'fury', 13\]/, 'the four potion slots sit between = and RMB; the removed backtick slot is absent');
const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../../css/style.css', import.meta.url), 'utf8');
const screens = await readFile(new URL('../../src/ui/screens.js', import.meta.url), 'utf8');
assert.match(hud, /actionBarSvg\(\{ mode: this\.actionBarMode, slotCount: SLOT_MAP\.length \}\)/);
assert.match(hud, /#life-orb-fill/);
assert.match(hud, /#mana-orb-fill/);
assert.match(hud, /panelLabel\.dataset\.slot/);
assert.match(html, /id="life-orb-fill"[\s\S]*id="mana-orb-fill"/);
assert.match(screens, /Show Action Bar Keybind Panels[\s\S]*?data-k="showActionBarKeybindPanels"/);
assert.match(css, /\.actionbar-shortcut-panel-label/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.actionbar-shortcut-corner/);
assert.doesNotMatch(css, /\.actionbar-potion-key-panel|potion-art-mask/);

console.log('Modular action-bar layouts, 18 slot frames, key panels and all 19 separate resource fills passed.');
