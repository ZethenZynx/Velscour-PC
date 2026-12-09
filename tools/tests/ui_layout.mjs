import assert from 'node:assert/strict';
import {
  activeLayoutMap, characterLayoutId, clampUILayoutAnchor, cloneLayoutValue, createDefaultLayoutState, effectiveLayoutEntry, layoutEditorRect, layoutElementZoom, layoutParentScale, layoutViewportAnchorToLocal,
  exportLayoutProfile, importLayoutProfile, migrateEnvironmentInfoLayout, migrateGroupedHudLayout, migrateHudSizePresets, HUD_SIZE_PRESETS, normalizeLayoutEntry, normalizeLayoutState,
  snapUILayoutPosition, writableLayoutEntry,
} from '../../src/ui/ui-layout.mjs';

const defaults = normalizeLayoutEntry();
assert.deepEqual(defaults, { x: null, y: null, width: null, height: null, scale: 100, opacity: 100, visible: true, locked: false, anchor: 'left', textAlign: 'left' });
assert.equal(normalizeLayoutEntry({ scale: 1000, opacity: -10 }).scale, 200);
assert.equal(normalizeLayoutEntry({ scale: 1000, opacity: -10 }).opacity, 10);
assert.equal(normalizeLayoutEntry({ textAlign: 'center' }).textAlign, 'center');
assert.equal(normalizeLayoutEntry({ textAlign: 'right' }).textAlign, 'right');
assert.equal(normalizeLayoutEntry({ textAlign: 'justify' }).textAlign, 'left', 'invalid alignment safely falls back to left');

const state = createDefaultLayoutState();
state.profiles.default.layouts.minimap = { x: .8, y: .05, scale: 125, opacity: 80 };
state.profiles.default.layouts['environment-info'] = { x: .24, y: .12, textAlign: 'center', scale: 110, opacity: 85 };
state.profiles.default.layouts['buff-icons'] = { x: .18, y: .41, scale: 125, opacity: 80, anchor: 'right', visible: true, locked: true };
state.profiles.default.layouts['debuff-icons'] = { x: .62, y: .57, scale: 90, opacity: 70, anchor: 'center', visible: true, locked: false };
const accountMap = activeLayoutMap(state, 'hero-a');
assert.equal(accountMap.minimap.scale, 125);
assert.equal(accountMap['environment-info'].textAlign, 'center', 'environment text alignment persists in the active layout');
state.characterSpecific = true;
const characterMap = activeLayoutMap(state, 'hero-a');
characterMap.minimap = { x: .3, y: .4, scale: 75, visible: false };
assert.equal(characterMap.minimap.visible, false);
assert.equal(activeLayoutMap(state, 'hero-b').minimap, undefined, 'character overrides stay isolated');
assert.equal(characterLayoutId({ id: 'hero-a', name: 'A' }), 'hero-a');
assert.equal(normalizeLayoutState(state).activeProfile, 'default');

const inheritedState = createDefaultLayoutState();
inheritedState.profiles.default.layouts['buff-icons'] = { x: .18, y: .41, scale: 125, opacity: 80, anchor: 'right', visible: true, locked: true };
inheritedState.profiles.default.layouts['debuff-icons'] = { x: .62, y: .57, scale: 90, opacity: 70, anchor: 'center', visible: true, locked: false };
inheritedState.profiles.default.layouts.minimap = {
  x: .7, y: .08, width: 320, height: 240, scale: 125, opacity: 65,
  visible: false, locked: true, anchor: 'right', textAlign: 'center',
};
inheritedState.profiles.alternate = { name: 'Alternate', layouts: { minimap: { x: .2, y: .3 } }, characterOverrides: {} };
inheritedState.characterSpecific = true;
const inherited = effectiveLayoutEntry(inheritedState, 'minimap', 'hero-a');
assert.equal(inherited.scale, 125, 'character layouts inherit account profile scale when they have no override');
assert.equal(inherited.opacity, 65, 'character layouts inherit account profile opacity');
assert.equal(inherited.visible, false, 'character layouts inherit account profile visibility');
assert.equal(inherited.locked, true, 'character layouts inherit account profile lock state');
assert.equal(inherited.anchor, 'right', 'character layouts inherit account profile anchoring');
assert.equal(inherited.textAlign, 'center', 'character layouts inherit account profile alignment');
assert.equal('attachment' in inherited, false, 'obsolete orb attachment preferences are no longer part of layout entries');
const characterEdit = writableLayoutEntry(inheritedState, 'minimap', 'hero-a');
characterEdit.x = .4;
assert.equal(inheritedState.profiles.default.layouts.minimap.x, .7, 'editing a character override does not mutate account layout');
assert.equal(effectiveLayoutEntry(inheritedState, 'minimap', 'hero-b').x, .7, 'other characters continue inheriting the account layout');
assert.equal(effectiveLayoutEntry(inheritedState, 'minimap', 'hero-a').x, .4, 'the active character override takes precedence');
inheritedState.activeProfile = 'alternate';
assert.equal(effectiveLayoutEntry(inheritedState, 'minimap', 'hero-a').x, .2, 'profile selection changes the inherited layout source');
inheritedState.activeProfile = 'default';
const persistedState = normalizeLayoutState(JSON.parse(JSON.stringify(inheritedState)));
assert.deepEqual(persistedState.profiles.default.layouts.minimap, inheritedState.profiles.default.layouts.minimap, 'account layout properties survive serialization and normalization');
assert.deepEqual(
  Object.fromEntries(['x', 'y', 'scale', 'opacity', 'anchor', 'visible', 'locked'].map((key) => [key, persistedState.profiles.default.layouts['buff-icons'][key]])),
  { x: .18, y: .41, scale: 125, opacity: 80, anchor: 'right', visible: true, locked: true },
  'buff position and display preferences survive save/load normalization',
);
assert.deepEqual(
  Object.fromEntries(['x', 'y', 'scale', 'opacity', 'anchor', 'visible', 'locked'].map((key) => [key, persistedState.profiles.default.layouts['debuff-icons'][key]])),
  { x: .62, y: .57, scale: 90, opacity: 70, anchor: 'center', visible: true, locked: false },
  'debuff preferences persist independently from buff preferences',
);
assert.notEqual(persistedState.profiles.default.layouts['buff-icons'].x, persistedState.profiles.default.layouts['debuff-icons'].x, 'buff and debuff positions never share one saved coordinate');
assert.deepEqual(persistedState.profiles.default.characterOverrides['hero-a'].minimap, characterEdit, 'character override properties survive serialization and normalization');
assert.equal(effectiveLayoutEntry(persistedState, 'minimap', 'hero-a').scale, 125, 'new character snapshots preserve inherited account settings');

const legacyOverrideState = normalizeLayoutState({
  characterSpecific: true,
  profiles: { default: {
    layouts: { minimap: { x: .7, y: .08, scale: 125, opacity: 65, visible: false, locked: true } },
    characterOverrides: { 'hero-old': { minimap: { x: .35, y: .4 } } },
  } },
});
assert.equal(effectiveLayoutEntry(legacyOverrideState, 'minimap', 'hero-old').x, .35, 'legacy character-specific positions remain selected');
assert.equal(effectiveLayoutEntry(legacyOverrideState, 'minimap', 'hero-old').scale, 125, 'legacy default-filled overrides inherit customized account scale');
assert.equal(effectiveLayoutEntry(legacyOverrideState, 'minimap', 'hero-old').opacity, 65, 'legacy default-filled overrides inherit customized account opacity');
assert.equal(effectiveLayoutEntry(legacyOverrideState, 'minimap', 'hero-old').visible, false, 'legacy default-filled overrides inherit customized account visibility');

const legacyState = createDefaultLayoutState();
legacyState.profiles.default.layouts['area-affixes'] = { x: .35, y: .16, scale: 110 };
legacyState.profiles.default.characterOverrides['hero-a'] = { 'area-affixes': { x: .6, y: .2, opacity: 70 } };
assert.equal(migrateEnvironmentInfoLayout(legacyState), true, 'legacy environment layouts migrate once');
assert.deepEqual(legacyState.profiles.default.layouts['environment-info'], legacyState.profiles.default.layouts['area-affixes']);
assert.deepEqual(legacyState.profiles.default.characterOverrides['hero-a']['environment-info'], legacyState.profiles.default.characterOverrides['hero-a']['area-affixes']);
assert.equal(migrateEnvironmentInfoLayout(legacyState), false, 'existing migrated positions are not overwritten');

const shadowedEnvironmentState = createDefaultLayoutState();
shadowedEnvironmentState.characterSpecific = true;
const shadowedProfile = shadowedEnvironmentState.profiles.default;
shadowedProfile.layouts['area-affixes'] = { x: .43, y: .21, scale: 110 };
shadowedProfile.layouts['environment-info'] = { x: null, y: null, scale: 125, textAlign: 'center' };
shadowedProfile.characterOverrides['hero-a'] = {
  'area-affixes': { x: .62, y: .18, scale: 100 },
  'environment-info': { x: null, y: null, scale: 90, textAlign: 'right' },
};
shadowedProfile.characterOverrideFields['hero-a'] = {
  'area-affixes': ['x', 'y'],
  'environment-info': ['scale', 'textAlign'],
};
assert.equal(migrateEnvironmentInfoLayout(shadowedEnvironmentState), true, 'empty grouped entries do not shadow saved legacy coordinates');
assert.deepEqual([shadowedProfile.layouts['environment-info'].x, shadowedProfile.layouts['environment-info'].y], [.43, .21]);
assert.equal(shadowedProfile.layouts['environment-info'].scale, 125, 'new grouped scaling remains unchanged');
assert.deepEqual([effectiveLayoutEntry(shadowedEnvironmentState, 'environment-info', 'hero-a').x, effectiveLayoutEntry(shadowedEnvironmentState, 'environment-info', 'hero-a').y], [.62, .18], 'character-specific legacy coordinates remain distinct after migration');
assert.equal(migrateEnvironmentInfoLayout(shadowedEnvironmentState), false, 'coordinate migration remains idempotent');

const groupedLegacy = normalizeLayoutState({ profiles: { default: {
  layouts: {
    'main-action-bar': { x: .42, y: .88, scale: 125 }, 'ability-hotbar': { x: .7, y: .8, scale: 90 },
    'health-orb': { x: .1, y: .2, scale: 80 }, mana: { x: .9, y: .3, scale: 75 },
  },
  characterOverrides: { hero: { 'mana-orb': { x: .8, y: .4 }, health: { x: .2, y: .5 } } },
  characterOverrideFields: { hero: { 'mana-orb': ['x', 'y', 'attachment'], health: ['x', 'y'] } },
} } });
assert.equal(migrateGroupedHudLayout(groupedLegacy), true, 'legacy separately positioned orb settings are migrated out');
const grouped = groupedLegacy.profiles.default;
assert.deepEqual([grouped.layouts['main-action-bar'].x, grouped.layouts['main-action-bar'].y, grouped.layouts['main-action-bar'].scale], [.42, .88, 125], 'existing action bar placement and scale take priority');
for (const obsolete of ['health-orb', 'mana-orb', 'health', 'mana', 'ability-hotbar']) assert.equal(obsolete in grouped.layouts, false, `${obsolete} legacy layout is removed`);
for (const obsolete of ['mana-orb', 'health']) assert.equal(obsolete in grouped.characterOverrides.hero, false, `${obsolete} character override is removed`);
assert.equal('attachment' in grouped.characterOverrideFields.hero, false, 'legacy attachment field metadata is removed');
assert.equal(migrateGroupedHudLayout(groupedLegacy), false, 'grouped HUD migration is idempotent');

const legacyHudSizes = normalizeLayoutState({ characterSpecific: true, profiles: { default: {
  layouts: { statistics: { x: .14, y: .21, width: 214, height: 168, scale: 100 }, 'damage-meter': { x: .2, y: .4, width: 142, height: 42, scale: 100 }, 'current-enemy': { x: .06, y: .3, width: 152, height: 184, scale: 100 } },
  characterOverrides: { hero: { statistics: { x: .31, y: .28, width: 207, height: 163, scale: 100 } } },
} } });
assert.equal(migrateHudSizePresets(legacyHudSizes, { statistics: { width: 178, height: 142 }, 'damage-meter': { width: 150, height: 45 }, 'current-enemy': { width: 190, height: 230 } }), true, 'legacy freeform stats, meter, and enemy panel dimensions migrate to supported presets');
assert.equal(legacyHudSizes.profiles.default.layouts.statistics.scale, 120, 'legacy Character Stats dimensions select the nearest preset');
assert.equal(legacyHudSizes.profiles.default.layouts['damage-meter'].scale, 100, 'Damage Meter dimensions independently select their nearest preset');
assert.equal(legacyHudSizes.profiles.default.layouts['current-enemy'].scale, 80, 'Current / Previous Enemy dimensions migrate independently to Small');
assert.deepEqual([legacyHudSizes.profiles.default.layouts.statistics.x, legacyHudSizes.profiles.default.layouts.statistics.y], [.14, .21], 'legacy Character Stats position is preserved');
assert.deepEqual([legacyHudSizes.profiles.default.layouts['damage-meter'].x, legacyHudSizes.profiles.default.layouts['damage-meter'].y], [.2, .4], 'legacy Damage Meter position is preserved');
assert.deepEqual([legacyHudSizes.profiles.default.layouts['current-enemy'].x, legacyHudSizes.profiles.default.layouts['current-enemy'].y], [.06, .3], 'legacy Current / Previous Enemy position is preserved');
assert.equal(legacyHudSizes.profiles.default.characterOverrides.hero.statistics.scale, 120, 'character-specific size overrides migrate independently');
assert.deepEqual([legacyHudSizes.profiles.default.characterOverrides.hero.statistics.x, legacyHudSizes.profiles.default.characterOverrides.hero.statistics.y], [.31, .28], 'character-specific position survives size migration');
assert.ok(!legacyHudSizes.profiles.default.characterOverrideFields.hero.statistics.includes('width') && !legacyHudSizes.profiles.default.characterOverrideFields.hero.statistics.includes('height'), 'character override metadata no longer applies obsolete freeform dimensions');
assert.equal(legacyHudSizes.profiles.default.layouts.statistics.width, null, 'freeform Character Stats width is removed');
assert.equal(legacyHudSizes.profiles.default.layouts.statistics.height, null, 'freeform Character Stats height is removed');
assert.equal(legacyHudSizes.profiles.default.layouts['current-enemy'].width, null, 'freeform Current / Previous Enemy width is removed');
const savedHudPresetSizes = normalizeLayoutState(JSON.parse(JSON.stringify({
  profiles: { default: { layouts: {
    statistics: { scale: 60 }, 'damage-meter': { scale: 120 }, 'current-enemy': { scale: 140 },
  } } },
})));
assert.deepEqual([savedHudPresetSizes.profiles.default.layouts.statistics.scale, savedHudPresetSizes.profiles.default.layouts['damage-meter'].scale, savedHudPresetSizes.profiles.default.layouts['current-enemy'].scale], [60, 120, 140], 'all three panel sizes persist independently across save/load');
assert.equal(migrateHudSizePresets(legacyHudSizes, {}), false, 'HUD size migration is idempotent');
assert.deepEqual(HUD_SIZE_PRESETS, [60, 80, 100, 120, 140], 'only the five requested size presets are available');

const actualBox = { left: 123.5, top: 46.25, width: 386.75, height: 91.5 };
assert.deepEqual(layoutEditorRect(actualBox), actualBox, 'editor outline uses the live transformed viewport box without scaling or offset approximations');
assert.equal(layoutEditorRect({ left: 0, top: 0, width: 0, height: 20 }), null, 'unmeasurable elements do not receive guessed placeholder dimensions');
assert.deepEqual(layoutParentScale({ width: 300, height: 75 }, 200, 50), { x: 1.5, y: 1.5 }, 'nested editing converts between CSS and viewport dimensions through parent scaling');
assert.deepEqual(layoutParentScale({ width: 300, height: 50 }, 200, 50), { x: 1.5, y: 1 }, 'nonuniform parent scaling is preserved per axis');
assert.equal(layoutElementZoom('1.25'), 1.25, 'element CSS zoom is included independently from ancestor scaling');
assert.equal(layoutElementZoom('auto'), 1, 'invalid CSS zoom values safely use the unscaled coordinate system');
const localAnchor = layoutViewportAnchorToLocal(900, 700, { left: 600, top: 100 }, { x: 1.5, y: 1.25 }, 1.2);
assert.ok(Math.abs(localAnchor.x - (300 / 1.8)) < 1e-10 && Math.abs(localAnchor.y - 400) < 1e-10, 'viewport anchors translate into a transformed containing block plus the element zoom');
assert.ok(Math.abs((600 + localAnchor.x * 1.5 * 1.2) - 900) < 1e-8 && Math.abs((100 + localAnchor.y * 1.25 * 1.2) - 700) < 1e-8, 'screen anchors round-trip without drift across parent and element zoom');
assert.deepEqual(clampUILayoutAnchor(950, 540, 200, 80, 1.25, { width: 1000, height: 600}), { x: 750, y: 500 }, 'rendered coordinates clamp to a resized viewport without rewriting saved coordinates');
assert.deepEqual(clampUILayoutAnchor(240, 120, 200, 80, 1, { width: 1600, height: 900}), { x: 240, y: 120 }, 'a normalized saved position maps consistently at another screen size');

const exported = exportLayoutProfile(state);
const imported = importLayoutProfile(exported);
assert.equal(imported.layouts.minimap.scale, 125);
assert.equal(imported.layouts['environment-info'].textAlign, 'center', 'environment alignment survives profile export and import');
assert.equal(imported.characterOverrides['hero-a'].minimap.scale, 75);
assert.throws(() => importLayoutProfile({ format: 'other', version: 1, profile: {} }), /supported Velscour/);
assert.deepEqual(importLayoutProfile(JSON.stringify(exported)), imported, 'JSON export/import round trips');

const grid = snapUILayoutPosition(53, 39, 100, 80, { width: 800, height: 600 }, { snapGrid: true, grid: 16 });
assert.deepEqual({ x: grid.x, y: grid.y }, { x: 48, y: 32 }, 'drag positions snap to the selected grid');
const edge = snapUILayoutPosition(4, 5, 180, 80, { width: 800, height: 600 }, { snapEdges: true });
assert.deepEqual({ x: edge.x, y: edge.y }, { x: 0, y: 0 }, 'panels snap to screen edges');
const neighbor = snapUILayoutPosition(202, 103, 100, 50, { width: 800, height: 600 }, { snapNeighbors: true }, [{ left: 100, top: 50, right: 200, bottom: 100, width: 100, height: 50 }]);
assert.deepEqual({ x: neighbor.x, y: neighbor.y }, { x: 200, y: 100 }, 'panels snap to neighboring edges');
assert.ok(neighbor.guides.length > 0, 'alignment guides are produced for neighbor snapping');
const clamped = snapUILayoutPosition(-200, 900, 180, 80, { width: 800, height: 600 });
assert.deepEqual({ x: clamped.x, y: clamped.y }, { x: 0, y: 520 }, 'panels stay reachable after a resize or invalid imported position');

console.log('Passed UI layout defaults, scale bounds, profile persistence, character overrides, import/export, snap guides, and screen-boundary checks.');
