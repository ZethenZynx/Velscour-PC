import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDefaultLayoutState, normalizeLayoutState } from '../../src/ui/ui-layout.mjs';

const [source, styles, html, gameSource, mainSource, portraitSource, chatSource] = await Promise.all([
  readFile(new URL('../../src/ui/layoutcustomizer.js', import.meta.url), 'utf8'),
  readFile(new URL('../../css/style.css', import.meta.url), 'utf8'),
  readFile(new URL('../../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/ui/characterportrait.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/ui/chat.js', import.meta.url), 'utf8'),
]);

const renderAll = source.match(/renderAll\(refresh = true\)\s*\{([\s\S]*?)\r?\n  \},\r?\n\r?\n  renderGuides/);
assert.ok(renderAll, 'layout editor has a shared overlay refresh method');
assert.doesNotMatch(renderAll[1], /overlayNodes\.clear\(/, 'refresh keeps existing outlines instead of recreating them');
assert.match(source, /let box = this\.overlayNodes\.get\(id\)/, 'each outline is reused by its stable element id');
assert.match(source, /before: clone\(this\.state\), changed: false/, 'a drag captures one pre-drag snapshot');
assert.match(source, /this\.pushUndo\(p\.before\)/, 'undo history records the completed drag as one action');
assert.match(source, /event\.buttons !== undefined && \(event\.buttons & 1\) === 0/, 'drag stops if the button is no longer held');
assert.match(source, /window\.addEventListener\('blur', this\.pointerUp\)/, 'window focus loss ends outline dragging');
assert.match(source, /startToolboxDrag\(event\)/, 'the editor panel can be dragged');
assert.match(source, /uiLayoutEditorPosition = \{ x: clamp\(rect\.left \/ innerWidth/, 'the editor panel position persists after a drag');
assert.match(source, /restoreToolboxPosition\(\)/, 'saved editor panel position is restored');
assert.match(source, /this\.pauseScreen\?\.classList\.add\('ui-layout-pause-hidden'\)/, 'the pause menu is hidden during customization');
assert.match(source, /this\.pauseScreen\?\.classList\.remove\('ui-layout-pause-hidden'\)/, 'the pause menu is restored on exit');
assert.match(source, /Environment Information/, 'environment details are registered as one named layout element');
assert.match(source, /migrateEnvironmentInfoLayout\(state\)/, 'legacy environment-affix positioning is migrated without deleting old data');
assert.match(source, /migrateGroupedHudLayout\(state\)/, 'legacy HUD layout entries migrate to the new grouped elements');
assert.match(source, /\['main-action-bar', 'Main Action Bar', '#hud-bar'/, 'the actual action bar is customized as one grouped element');
assert.match(source, /\['statistics', 'Character Stats', '#hero-stats'[^\n]*false\]/, 'Character Stats uses fixed presets instead of a resize handle');
assert.match(source, /\['damage-meter', 'Damage Meter', '#damage-meter'[^\n]*false\]/, 'Damage Meter has its own independently positioned fixed-preset element');
assert.match(source, /\['current-enemy', 'Current \/ previous enemy', '#target-box'[^\n]*false\]/, 'Current / Previous Enemy uses fixed presets and keeps its own persistent layout identifier');
assert.match(source, /data-size-preset/, 'fixed-preset HUD panels expose a compact size selector');
assert.match(source, /selected\?\.mode === 'canvas'[\s\S]*?selected\?\.resizable === false \? '<p class="ui-layout-world-note"[\s\S]*?`<div class="ui-layout-dimensions"/, 'fixed-preset panels have no freeform width or height controls');
assert.match(source, /mode === 'canvas' \|\| resizable === false \? '' : '<i class="ui-layout-resize"/, 'only the two fixed-preset panels lose their resize handles');
assert.match(source, /entry\.scale = value; entry\.width = null; entry\.height = null/, 'preset changes scale the full panel and clear old freeform dimensions');
assert.match(source, /migrateHudSizePresets\(state/, 'existing custom dimensions migrate during settings load');
assert.match(source, /PRESET_SIZE_ELEMENTS\.has\(this\.selected\)[\s\S]*?profile\.characterOverrides\[characterId\]\[this\.selected\] = normalizeLayoutEntry\(\)/, 'resetting a size-preset panel restores default size and placement for the active character');
assert.doesNotMatch(source, /\['(?:ability-hotbar|experience|experience-value|health-value|mana-value)'/, 'grouped child elements are no longer independently registered');
assert.match(source, /data-custom-field="anchor"/, 'buff and debuff groups expose their own anchor selector');
assert.match(source, /data-custom-field="textAlign"/, 'environment information exposes a persisted text alignment selector');
assert.match(source, /node\.style\.textAlign = alignment;[\s\S]*?setEnvironmentAffixAlignment\(node, node\.querySelector\('\.area-affix-list'\), alignment\)/, 'saved environment alignment updates both text and active affix row direction');
assert.match(source, /record\.type === 'attributes'/, 'the layout observer continues to restore visibility and class changes');
assert.match(source, /if \(insertedNodes\.length\) for \(const \[id, , selector\] of DEFINITIONS\)/, 'late-created customizable elements receive their saved layout');
assert.match(source, /const reinserted = node && insertedNodes\.some\(\(added\) => added === node \|\| \(added\.nodeType === 1 && added\.contains\(node\)\)\)/, 'reused UI elements receive their layout again when moved back into the DOM');
assert.match(source, /this\.visibilityObserver\?\.observe\(node, \{ attributes: true, attributeFilter: \['class', 'style'\] \}\)/, 'registered roots track both visibility and inline layout resets');
assert.match(source, /const appliedStyleText = new WeakMap\(\)/, 'layout manager records its own last-applied styles to avoid observer feedback loops');
assert.match(source, /record\.attributeName !== 'style' \|\| layoutStyleWasReset\(record\.target\)/, 'external position and size resets trigger one centralized layout restore');
assert.match(source, /record\.target\.contains\?\.\(child\)/, 'parent HUD class or style changes restore child layout overrides');
assert.match(source, /observe\(document\.body, \{ attributes: true, attributeFilter: \['class'\] \}\)/, 'viewport-wide body layout mode changes restore customized positions');
assert.match(source, /effective\(id, state = this\.state\) \{ return effectiveLayoutEntry\(state, id, characterLayoutId\(G\.char\)\)/, 'customizable UI resolves the active character override with profile-wide fallback');
assert.match(source, /entry\(id\) \{ const state = this\.state; return writableLayoutEntry\(state, id, characterLayoutId\(G\.char\)\)/, 'editing an inherited layout creates a character-specific copy without changing the account profile');
assert.match(source, /const state = this\.state, def = DEFAULTS\.get\(id\), entry = this\.effective\(id, state\)/, 'startup and dynamic UI application use the same resolved saved entry');
assert.match(source, /applyAll\(\) \{ for \(const \[id\] of DEFINITIONS\) this\.applyElement\(id\); \}/, 'every registered UI element is restored through the centralized manager');
assert.match(source, /const POSITION_STYLE_PROPS = \['position', 'left', 'top', 'right', 'bottom', 'translate', 'scale', 'width', 'height', 'transform', 'transform-origin', 'margin', 'box-sizing'\]/, 'central restoration tracks positioning and CSS transform properties');
assert.match(source, /setManagedStyle\(node, 'position', 'fixed', positioned\)/, 'saved positions use stable viewport anchoring instead of parent flow');
assert.match(source, /setManagedStyle\(node, 'transform', 'none', positioned\)/, 'saved positions neutralize competing CSS centering transforms');
assert.match(source, /setManagedStyle\(node, 'transform-origin', positioned \? 'top left' : 'center center'/, 'dynamic dimensions cannot shift a customized top-left anchor');
assert.match(source, /hasSavedPosition\(id, state = this\.state\)/, 'secondary movement systems can defer to saved layout positions');
assert.match(source, /while \(parent && !\(parent\.offsetWidth > 0 && parent\.offsetHeight > 0\)\) parent = parent\.parentElement;/, 'boxless display:contents wrappers resolve their nearest measurable parent scale');
assert.match(source, /factor \*= layoutElementZoom\(getComputedStyle\(current\)\.zoom\);[\s\S]*current = current\.parentElement;/, 'nested HUD zooms are applied only between the element and its measurable layout ancestor');
assert.match(source, /visibilityObserver\?\.observe\(node, \{ attributes: true, attributeFilter: \['class', 'style'\] \}\)/, 'registered roots are observed for runtime style and class changes');
const layoutDefinitionBlock = source.match(/const DEFINITIONS = \[([\s\S]*?)\n\];/)?.[1] || '';
const definitionIds = [...layoutDefinitionBlock.matchAll(/\['([a-z0-9-]+)'/g)].map((match) => match[1]);
assert.ok(definitionIds.length > 0 && new Set(definitionIds).size === definitionIds.length, 'every customizable element uses a unique persistent identifier');
assert.match(portraitSource, /hasSavedPosition\('character-portrait'\)/, 'portrait resize and settings updates respect the centralized position');
assert.match(portraitSource, /UILayoutCustomizer\.applyElement\('character-portrait', this\.root\)/, 'portrait positioning and dimensions use the centralized layout editor');
assert.match(source, /mode === 'canvas' \|\| resizable === false \? '' : '<i class="ui-layout-resize"/, 'the portrait remains resizable in Customize UI');
assert.match(chatSource, /hasSavedPosition\('adventurers-log'\)/, 'chat resize handling respects the centralized position');
assert.match(chatSource, /if\(moved\)\{this\.save\(\);UILayoutCustomizer\.recordPosition\('adventurers-log',this\.root\);\}/, 'a chat title-bar click without an actual drag cannot rewrite its saved position');
assert.match(chatSource, /entry\.width=layout\.width;entry\.height=layout\.height/, 'explicit chat resizing updates the centralized dimensions');
assert.ok(mainSource.indexOf('loadSettings();') < mainSource.indexOf('HUD.init();') && mainSource.indexOf('HUD.init();') < mainSource.indexOf('applyUILayoutSettings();'), 'saved settings load before HUD creation and initial layout application');
assert.doesNotMatch(source, /\['(?:health-orb|mana-orb)'/, 'health and mana orbs are not independently registered');
assert.doesNotMatch(source, /\['panel-[^']+'/, 'temporary interaction windows are not registered as HUD elements');
assert.match(source, /layoutEditorRect\(node\.getBoundingClientRect\(\)\)/, 'outlines use the actual transformed viewport rectangle');
assert.match(source, /layoutViewportAnchorToLocal\(rect\.left, rect\.top, geometry\.rect, geometry\.scale\)/, 'outlines convert viewport anchors into their zoomed editor coordinate system');
assert.match(source, /width: `\$\{rect\.width \/ geometry\.scale\.x\}px`, height: `\$\{rect\.height \/ geometry\.scale\.y\}px`/, 'outline dimensions compensate for responsive editor zoom');
assert.match(source, /this\.resizeFrame = requestAnimationFrame\(\(\) => \{[\s\S]*?this\.applyAll\(\); this\.renderAll\(\); this\.clampToolbox\(\);/, 'a final layout pass follows responsive HUD repositioning after viewport changes');
assert.doesNotMatch(source, /innerWidth \* dx|innerHeight \* dy|present \? rect\.width : 156/, 'placeholders do not fall back to guessed coordinates or dimensions');
assert.match(source, /this\.bind\(\); this\.applyAll\(\); this\.beginPreviews\(\); this\.applyAll\(\); this\.renderAll\(\)/, 'saved transforms and inert content previews are applied before the editor measures HUD elements');
const uiManager = await readFile(new URL('../../src/ui/ui.js', import.meta.url), 'utf8');
assert.doesNotMatch(uiManager, /registerElement\(\{ id: layoutId/, 'temporary panels are not dynamically added to Customize UI');
assert.match(html, /id="hud-bar"[\s\S]*id="life-orb-group"[\s\S]*id="life-cover"[\s\S]*id="life-text"[\s\S]*id="mana-orb-group"[\s\S]*id="mana-cover"[\s\S]*id="mana-text"[\s\S]*id="hud-slots"/, 'each numerical layer stays anchored inside its own globe group within the Main Action Bar');
assert.match(styles, /\.ui-layout-item \{[^}]*box-sizing: border-box/, 'outline borders are included in their measured dimensions');
const startChar = gameSource.match(/startChar\(c, fresh\)\s*\{([\s\S]*?)\n\s*\},\s*autosave/);
assert.ok(startChar, 'character startup lifecycle is present');
const showHudAt = startChar[1].indexOf('HUD.show(true)');
const enterTownAt = startChar[1].indexOf('this.enterTown(');
const applyCalls = [...startChar[1].matchAll(/applyUILayoutSettings\(\)/g)].map((match) => match.index);
assert.ok(showHudAt >= 0 && enterTownAt > showHudAt, 'HUD and initial environment are initialized before the final layout pass');
assert.ok(applyCalls.some((index) => index < enterTownAt), 'layout restoration is registered before the character town transition begins');
assert.match(startChar[1], /const townEntry = this\.enterTown\(true\);[\s\S]*Promise\.resolve\(townEntry\)\.then\(\(\) => \{\s*if \(G\.char === c\) applyUILayoutSettings\(\);/, 'the shared saved-layout apply pass runs after synchronous or asynchronous town initialization completes');
assert.match(gameSource, /if \(fallbackAct2\) await this\.enterAct2Town\(\); else this\.enterTown\(\);/, 'a failed Keep login awaits its fallback town before restoring saved HUD positions');
for (const action of ['save', 'undo', 'redo', 'reset-selected', 'reset-all', 'cancel']) assert.match(source, new RegExp(`data-editor-action="${action}"`), `${action} control is inside the editor panel`);
assert.match(source, /Your interface layout has been saved and applied\./, 'saving confirms the applied layout');
assert.match(styles, /\.screen\.ui-layout-screen[^\n]*pointer-events: none/, 'empty editor overlay areas let underlying interface elements receive input');
assert.match(styles, /\.screen\.ui-layout-pause-hidden\s*\{\s*display:\s*none/, 'hidden pause menu does not cover the editor');
assert.match(styles, /\.ui-layout-toolbox[^\n]*top: 50%[^\n]*transform: translate\(-50%, -50%\)/, 'editor panel opens centered on screen');
assert.match(styles, /\.ui-layout-toolbox header[^\n]*cursor: move/, 'the panel header advertises its drag affordance');
assert.match(styles, /\.ui-layout-toolbox-actions[^\n]*flex: 0 0 auto/, 'the editor action controls remain fixed while panel content scrolls');
assert.doesNotMatch(styles, /\.ui-layout-dialog > \.row/, 'the separate bottom toolbar is removed');
assert.match(html, /class="hud-environment-info"[\s\S]*id="area-name"[\s\S]*id="area-sub"[\s\S]*id="area-affixes"/, 'environment name, description, and affixes share one movable group');
assert.match(html, /id="hero-stats"[\s\S]*id="damage-meter"[\s\S]*id="hs-avg"[\s\S]*id="hs-spark"/, 'Character Stats and the Damage Meter are independent full-content DOM panels');
assert.match(styles, /#hero-stats, #damage-meter\s*\{[^}]*border:/, 'both panels scale their backgrounds and all descendants as complete units');

const definitionBlock = source.slice(source.indexOf('const DEFINITIONS = ['), source.indexOf('const DEFAULTS'));
const registeredIds = [...definitionBlock.matchAll(/\['([^']+)',\s*'([^']+)'/g)].map((match) => match[1]);
assert.ok(registeredIds.length >= 15, 'persistent HUD elements are registered centrally');
assert.equal(new Set(registeredIds).size, registeredIds.length, 'every customizable HUD element has a unique persistent identifier');
const allElementsState = createDefaultLayoutState();
for (const [index, id] of registeredIds.entries()) allElementsState.profiles.default.layouts[id] = {
  x: .1 + index / 100, y: .2 + index / 100, width: 280 + index, height: 90 + index,
  scale: 125, opacity: 75, visible: index % 2 === 0, locked: index % 3 === 0,
  anchor: 'right', textAlign: 'center',
};
const restoredAllElements = normalizeLayoutState(JSON.parse(JSON.stringify(allElementsState)));
for (const id of registeredIds) assert.deepEqual(restoredAllElements.profiles.default.layouts[id], allElementsState.profiles.default.layouts[id], `${id} retains position, size, scale, opacity, visibility, anchoring and alignment after persistence`);

console.log('Passed editor outline reuse, drag lifecycle, environment information grouping, persistent movable toolbox, pause-menu visibility, and in-panel controls checks.');
