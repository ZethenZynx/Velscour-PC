import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrateMinimapSquareBounds, normalizeLayoutState } from '../../src/ui/ui-layout.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../../index.html');
const hud = read('../../src/ui/hud.js');
const css = read('../../css/style.css');
const layout = read('../../src/ui/layoutcustomizer.js');
const names = read('../../src/ui/talents.js') + read('../../src/ui/skills.js') + read('../../src/ui/screens.js') + read('../../src/game/player.js') + read('../../talents.html') + read('../../classes.html') + read('../../skills.html') + read('../../wiki.html');

const group = html.match(/<div id="hud-buttons">([\s\S]*?)<\/div>/)?.[1] || '';
const actions = [...group.matchAll(/data-act="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(actions, ['character', 'inventory', 'skills', 'talents', 'quest', 'contact', 'achievements', 'menu']);
const buttonMarkup = [...group.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)];
assert.equal(buttonMarkup.length, 8);
assert.ok(buttonMarkup.every(([, inner]) => !/<(?:text|span)\b/i.test(inner)), 'buttons contain icon artwork only');
for (const [, inner] of buttonMarkup) {
  const icon = inner.match(/src="(assets\/ui\/menu_[^"]+\.svg)"/);
  assert.ok(icon, 'each menu action uses its redesigned vector icon');
  const svg = read(`../../${icon[1]}`);
  assert.match(svg, /viewBox="0 0 52 56"/);
  assert.doesNotMatch(svg, /<text\b|<image\b/, 'icons have no lettering or external artwork dependencies');
  assert.match(svg, /linearGradient/);
}

assert.match(hud, /ensureMenuButtons\(\)/);
assert.match(hud, /this\.ensureMenuButtons\(\);[\s\S]*?CharacterPortrait\.init/);
assert.match(hud, /update\(dt\) \{\s*this\.ensureMenuButtons\(\);/);
assert.match(hud, /root\.addEventListener\('click'/, 'delegated click handling survives runtime button repair');
assert.match(hud, /}, 900\)/, 'menu tooltips use the requested hover delay');
assert.match(hud, /Open|Coming Soon|description: 'Achievement tracking is coming soon'/);

assert.match(layout, /\['minimap', 'Minimap and markers', '#minimap-wrap'/);
assert.match(layout, /\['hud-buttons', 'Menu Buttons'/);
assert.match(css, /#minimap-wrap[^\n]*width: 210px; height: 210px/);
assert.doesNotMatch(css, /#minimap-row[^\n]*padding-right:\s*(60|40)px/);
assert.match(css, /body\.touch\.portrait #minimap-wrap[^\n]*width: 152px; height: 152px/);
assert.match(hud, /const diameter = Math\.min\(holeW, holeH\)/, 'the drawn minimap remains circular and centered in the frame');

const migrated = normalizeLayoutState({ profiles: { default: { layouts: { minimap: { x: .31, y: .07, width: 274, height: 203 } } } } });
assert.equal(migrateMinimapSquareBounds(migrated), true);
assert.equal(migrated.profiles.default.layouts.minimap.x, .31, 'saved horizontal position is preserved');
assert.equal(migrated.profiles.default.layouts.minimap.y, .07, 'saved vertical position is preserved');
assert.equal(migrated.profiles.default.layouts.minimap.width, 210, 'legacy row padding and margins are removed from saved width');
assert.equal(migrated.profiles.default.layouts.minimap.height, 203);
assert.equal(migrateMinimapSquareBounds(migrated), false, 'layout conversion runs only once');
assert.doesNotMatch(names, /Passive Talents|Passive Talent Tree|passive talent tree/i, 'player-facing name is Talents');

console.log('Menu buttons, icon assets, delayed tooltips, login-time Contact recovery, Talents labels, and square minimap layout checks passed.');
