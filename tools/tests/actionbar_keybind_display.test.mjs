import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { ACTION_BAR_ASSETS, ACTION_BAR_THEMES, actionBarLayout, actionBarSvg, resourceOrbSvg, resourceOrbReflectionSvg } from '../../src/ui/actionbar-theme.mjs';
import { MANA_POOL_COLORS } from '../../src/data/mana-pool-colors.js';

const keys = ['LMB','1','2','3','4','5','6','7','8','9','0','-','=','Z','X','C','V','RMB'];
for (const mode of ['standard', 'compact']) {
  const layout = actionBarLayout(mode, keys.length);
  assert.equal(layout.slots.length, 18, `${mode} layout provides the exact action-bar slot count`);
  assert.ok(layout.slots.every((slot) => slot.w === 77.5 && slot.h === 77.5), `${mode} uses true square reusable slots`);
  assert.ok(layout.slots.every((slot, i, all) => i === 0 || Math.abs((slot.x - all[i - 1].x) - 80.147) < 0.1), `${mode} has narrow, even gaps for all 18 slots`);
  const defaultScale = 1170 / layout.w;
  assert.ok(layout.slots.slice(1).every((slot, i) => {
    const gap = (slot.x - (layout.slots[i].x + layout.slots[i].w)) * defaultScale;
    return gap >= 1 && gap <= 2;
  }), `${mode} gaps render at 1–2 screen pixels at the default 1440×900 HUD scale`);
  assert.equal(layout.slotPanel !== null, mode === 'standard', `${mode} panel geometry is intentionally present or absent`);
}
assert.ok(actionBarLayout('compact').h < actionBarLayout('standard').h, 'compact artwork has a genuinely shorter layout');
assert.equal(ACTION_BAR_THEMES.velscour.id, 'velscour', 'all classes currently share a data-driven theme');
assert.equal(Object.keys(ACTION_BAR_THEMES).length, 1, 'future class themes do not duplicate HUD behavior');
for (const orb of actionBarLayout('standard').orbs) assert.ok(orb.r / orb.frameR >= 0.85 && orb.r / orb.frameR <= 0.9, 'colored orb fills 85–90% of its decorative surround');

const standard = decodeURIComponent(actionBarSvg({ mode: 'standard', slotCount: 18 }));
const compact = decodeURIComponent(actionBarSvg({ mode: 'compact', slotCount: 18 }));
assert.doesNotMatch(standard, /<text|LMB|RMB|>1</, 'key lettering is not baked into art');
assert.doesNotMatch(standard, /potion|progress|#4169e1/i, 'potion art, experience fill and class resource color are separate layers');
assert.doesNotMatch(standard, /r="100"|id="orb-/, 'orb art is composited as a separate reusable component');
assert.notEqual(standard, compact, 'standard and compact are separately composed layouts');
assert.deepEqual(Object.keys(ACTION_BAR_ASSETS).sort(), ['keyPanel','orbBezel','orbGlassTexture','primordialFrame','progressEndcap','railCenter','railCap','railTexture','slotFrame'].sort());
for (const [name, url] of Object.entries(ACTION_BAR_ASSETS)) {
  const file = new URL(url).pathname.split('/').at(-1);
  const info = await stat(new URL(`../../assets/ui/actionbar-theme/${file}`, import.meta.url));
  assert.ok(info.size > 8_000 && info.size < 80_000, `${name} is present and production-lightweight`);
}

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
assert.match(hud, /resourceOrbReflectionSvg/);
assert.match(decodeURIComponent(resourceOrbReflectionSvg()), /<ellipse/);
assert.doesNotMatch(decodeURIComponent(resourceOrbSvg('#aa0000')), /<ellipse|<path/, 'liquid art contains no baked glass reflections');
assert.match(hud, /panelLabel\.dataset\.slot/);
assert.match(html, /id="life-orb-fill"[\s\S]*id="mana-orb-fill"[\s\S]*id="life-orb-texture"[\s\S]*id="mana-orb-texture"[\s\S]*id="life-orb-frame"[\s\S]*id="mana-orb-frame"/);
assert.match(html, /id="life-orb-base"[\s\S]*id="life-orb-fill"[\s\S]*id="life-orb-texture"[\s\S]*id="life-orb-reflection"[\s\S]*id="life-orb-frame"[\s\S]*id="life-cover"[\s\S]*id="life-text"[\s\S]*id="mana-orb-group"[\s\S]*id="mana-text"/, 'each globe has separate base, liquid, gritty texture, reflection, frame, clipped mask and centered text layers');
const gritAsset = await stat(new URL('../../assets/ui/actionbar-theme/orb-liquid-grit.webp', import.meta.url));
assert.ok(gritAsset.size > 10_000 && gritAsset.size < 80_000, 'the reusable gritty liquid surface remains production-lightweight');
assert.match(screens, /Show Action Bar Keybind Panels[\s\S]*?data-k="showActionBarKeybindPanels"/);
assert.match(css, /\.actionbar-shortcut-panel-label/);
assert.match(css, /actionbar-xp-cap/);
assert.match(css, /\.hud-orb-texture[\s\S]*mix-blend-mode: soft-light/);
assert.match(css, /\.hud-orb-reflection \{[^}]*z-index: 6/);
assert.match(css, /\.hud-orb-background \{[^}]*z-index: 3/);
assert.match(css, /\.hud-orb-fill \{[^}]*z-index: 4/);
assert.match(css, /\.orb-cover[\s\S]*clip-path: circle\(50% at 50% 50%\)/);
assert.match(css, /\.hud-orb-frame \{[^}]*z-index: 8/);
assert.match(css, /\.orb-text \{[^}]*z-index: 10/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.actionbar-shortcut-corner/);
assert.match(css, /\.special-btn::before[\s\S]*actionbar-special-frame/);
assert.doesNotMatch(css, /\.actionbar-potion-key-panel|potion-art-mask/);

console.log('Modular action-bar layouts, 18 slot frames, key panels and all 19 separate resource fills passed.');
