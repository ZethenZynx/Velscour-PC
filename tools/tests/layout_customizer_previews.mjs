import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [customizer, hud] = await Promise.all([
  readFile(new URL('../../src/ui/layoutcustomizer.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8'),
]);

const requirements = [
  ["['boss-health', 'Boss health bar', '#boss-bar'", 'boss health'],
  ["['quest-tracker', 'Objective and event tracker', '#sand-objective'", 'objective and event tracker'],
  ["['rift-tracker', 'Endgame objectives', '#rift-bar'", 'endgame objectives'],
  ["['notifications', 'Notifications and event announcements', '#center-msg'", 'notifications'],
];
for (const [definition, label] of requirements) {
  assert.ok(customizer.includes(definition), `${label} retains its registered gameplay element`);
  assert.doesNotMatch(customizer.slice(customizer.indexOf(definition), customizer.indexOf('\n', customizer.indexOf(definition))), /false\]/, `${label} remains freely resizable`);
}

assert.match(customizer, /beginPreviews\(\)[\s\S]*?attributes: \[\.\.\.node\.attributes\][\s\S]*?this\.refreshPreviews\(\)/,
  'the editor snapshots real UI and provides inert samples without creating duplicate interfaces');
assert.match(customizer, /Velscour, the Eternal[\s\S]*72% · 49 \/ 68[\s\S]*The First Flame/,
  'the boss bar preview includes a representative boss name, health fill, values, and encounter text');
assert.match(customizer, /WAYSTONE ASSAULT[\s\S]*Area 2\/4[\s\S]*Enemies remaining 12[\s\S]*Time 02:30/,
  'the objective preview shows objective and event progress');
assert.match(customizer, /Depth 101[\s\S]*12:34[\s\S]*64% cleared · Boss dormant/,
  'the Endgame preview shows a timer, progress, and objective state');
assert.match(customizer, /THE WARD IS BROKEN[\s\S]*THE GATE STANDS OPEN/,
  'the notification preview demonstrates an announcement and its supporting message');
assert.match(customizer, /restorePreviews\(\)[\s\S]*node\.innerHTML = snapshot\.html[\s\S]*this\.applyAll\(\)/,
  'temporary preview state is restored before saved gameplay layout is reapplied');
assert.match(customizer, /this\.previewing && PREVIEW_ELEMENTS\.has\(id\)/,
  'inactive and preference-hidden elements remain available to select while the editor is open');
const previewRefresh = customizer.slice(customizer.indexOf('refreshPreviews() {'), customizer.indexOf('\n  open() {', customizer.indexOf('refreshPreviews() {')));
assert.doesNotMatch(previewRefresh, /\b(?:sfx|UI\.event|UI\.log|G\.game|world\.)\b/,
  'static preview content cannot create gameplay events, sounds, rewards, or world changes');
assert.match(hud, /G\.uiLayoutCustomizer\?\.refreshPreviews\?\.\(\)/,
  'the editor reasserts inert previews after normal HUD updates');
assert.match(customizer, /DEFAULTS\.get\(id\)\?\.resizable !== false[\s\S]*?mode: 'resize'/,
  'the shared editor pointer path retains move and resize controls for resizable elements');
assert.match(customizer, /resetSelected\(\)[\s\S]*?else delete map\[this\.selected\]/,
  'each affected element continues to reset its own saved position, size, and appearance');
assert.match(customizer, /G\.settings\.uiLayouts = normalizeLayoutState\(this\.working\); saveSettings\(\)/,
  'customized positions and dimensions persist through the existing saved layout profile');

console.log('Inactive HUD preview regression passed: four representative samples, ordinary drag/resize controls, state restoration, and live layout application.');
