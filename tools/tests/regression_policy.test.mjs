import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { extractChangedE2eGroups, extractChangedE2eSelection, selectRegressionPlan } from './select-browser-regressions.mjs';

test('copy and documentation changes use the lightweight release validation scope', () => {
  const plan = selectRegressionPlan({ changedFiles: ['docs/release-notes.md', 'README.md'] });
  assert.equal(plan.level, 'minor');
  assert.equal(plan.full, false);
  assert.equal(plan.browserGrep, '');
  assert.deepEqual(plan.nodeTests, []);
  assert.equal(plan.runtimeGraph, false);
  assert.equal(plan.equipmentArtwork, false);
});

test('UI, gameplay, combat, equipment, and performance changes select focused regressions', () => {
  assert.match(selectRegressionPlan({ changedFiles: ['src/ui/inventory.js'] }).browserGrep, /@ui/);
  const legacy = selectRegressionPlan({ changedFiles: ['src/ui/legacy.mjs'] });
  assert.equal(legacy.full, false);
  assert.equal(legacy.browserGrep, '@legacy');
  assert.equal(legacy.browserGrepInvert, '@performance');
  assert.ok(legacy.nodeTests.includes('tools/tests/recent_changes.mjs'));
  assert.match(selectRegressionPlan({ changedFiles: ['src/game/dungeon-portal.js'] }).browserGrep, /@gameplay/);
  assert.match(selectRegressionPlan({ changedFiles: ['src/game/hazards.js'] }).browserGrep, /@combat/);
  assert.match(selectRegressionPlan({ changedFiles: ['src/data/equipment.mjs'] }).browserGrep, /@equipment/);
  const performance = selectRegressionPlan({ changedFiles: ['src/game/performance-profiler.js'] });
  assert.equal(performance.level, 'performance');
  assert.match(performance.browserGrep, /@performance/);
  const declaredPerformance = selectRegressionPlan({ changedFiles: ['src/game/town.js'], commitMessage: 'Tune Keep\n\nTest-Scope: performance' });
  assert.match(declaredPerformance.browserGrep, /@performance/);
});

test('action bar asset, keybinding, and HUD layout work stays on focused UI regressions', () => {
  const actionBar = selectRegressionPlan({
    changedFiles: [
      'assets/ui/hud.webp',
      'assets/ui/hud-no-keypanels.webp',
      'css/style.css',
      'e2e/game.spec.mjs',
      'src/core/input.js',
      'src/data/recent-changes.js',
      'src/state.js',
      'src/ui/hud.js',
      'src/ui/mana-pool-texture.mjs',
      'src/ui/screens.js',
      'tools/assetmanager/build.mjs',
      'tools/process_assets.py',
      'tools/tests/actionbar_keybind_display.test.mjs',
      'tools/tests/regression_policy.test.mjs',
      'tools/tests/select-browser-regressions.mjs',
    ],
    e2eGroups: ['ui'],
  });
  assert.equal(actionBar.full, false);
  assert.equal(actionBar.level, 'ui');
  assert.equal(actionBar.browserGrep,'@actionbar');
  assert.equal(actionBar.browserGrepInvert, '@performance');
  assert.ok(actionBar.nodeTests.includes('tools/tests/actionbar_keybind_display.test.mjs'));
  assert.ok(actionBar.nodeTests.includes('tools/tests/regression_policy.test.mjs'));
});

test('action-bar-only releases run only action bar browser and Node regressions', () => {
  const plan=selectRegressionPlan({
    changedFiles:['assets/ui/actionbar-theme/slot-interior-original.webp','css/style.css','e2e/game.spec.mjs','index.html','src/data/recent-changes.js','src/ui/actionbar-theme.mjs','src/ui/hud.js','tools/tests/actionbar_keybind_display.test.mjs','tools/tests/regression_policy.test.mjs','tools/tests/select-browser-regressions.mjs','tools/tests/ui_layout_editor_regression.mjs','tools/tests/ui_layout_grouping.mjs'],
    e2eGroups:['actionbar'],
    commitMessage:'Correct action bar display\n\nTest-Scope: actionbar',
  });
  assert.equal(plan.full,false);
  assert.equal(plan.browserGrep,'@actionbar');
  assert.equal(plan.browserGrepInvert,'@performance');
  for(const file of ['tools/tests/actionbar_keybind_display.test.mjs','tools/tests/mana_pool_colors.mjs','tools/tests/ui_layout_editor_regression.mjs','tools/tests/ui_layout_grouping.mjs','tools/tests/recent_changes.mjs','tools/tests/regression_policy.test.mjs']) assert.ok(plan.nodeTests.includes(file),`${file} remains covered`);
});

test('critical shared runtime and explicit scope requests run the complete suite', () => {
  assert.equal(selectRegressionPlan({ changedFiles: ['src/game/game.js'] }).full, true);
  assert.equal(selectRegressionPlan({ changedFiles: ['src/game/world.js'] }).full, true, 'unscoped shared world changes stay comprehensive');
  assert.equal(selectRegressionPlan({ changedFiles: ['src/ui/inventory.js'], commitMessage: 'Fix UI\n\nTest-Scope: full' }).full, true);
  assert.equal(selectRegressionPlan({ changedFiles: ['README.md'], forceFull: true }).full, true);
  assert.equal(selectRegressionPlan({ changedFiles: ['README.md'], missingBase: true }).full, true);
});

test('isolated loot-filter runtime changes use mapped loot regressions, not unrelated performance suites', () => {
  const changedFiles = [
    'src/game/lootfilter.js', 'src/game/loot.js', 'src/game/player.js', 'src/game/world.js',
    'src/ui/screens.js', 'src/state.js', 'src/data/recent-changes.js', 'e2e/game.spec.mjs',
    'tools/tests/unified_loot_filter.test.mjs', 'tools/tests/lootfilter_profiles.mjs',
    'tools/tests/potion_label_visibility.mjs', 'tools/tests/configuration_secondary_windows.test.mjs',
    'tools/tests/options.js', 'tools/tests/render_regressions.js', 'tools/tests/regression_policy.test.mjs',
  ];
  const plan = selectRegressionPlan({
    changedFiles,
    e2eGroups: ['loot', 'ui', 'actionbar', 'performance'],
    e2eTests: ['settings categories, search, scoped reset, and saved preferences work @ui @loot', 'action bar text and secondary ability states remain correct @actionbar', 'Castle callback-gap benchmark @performance'],
    commitMessage: 'Unify loot filters\n\nTest-Scope: loot',
  });
  assert.equal(plan.full, false);
  assert.equal(plan.browserGrep, 'settings categories, search, scoped reset, and saved preferences work @ui @loot|@loot');
  assert.equal(plan.browserGrepInvert, '@performance');
  for (const file of ['tools/tests/unified_loot_filter.test.mjs', 'tools/tests/lootfilter_profiles.mjs', 'tools/tests/configuration_secondary_windows.test.mjs']) assert.ok(plan.nodeTests.includes(file));
  assert.equal(selectRegressionPlan({ changedFiles: ['src/game/game.js'], commitMessage: 'Change game\n\nTest-Scope: loot' }).full, true,
    'a loot scope cannot waive full validation for unrelated engine changes');
});

test('focused equipment migrations exclude unrelated campaign and Legacy browser suites', () => {
  const plan = selectRegressionPlan({
    changedFiles: [
      'src/data/equipment-progression.js', 'src/data/recent-changes.js',
      'src/game/equipment-recommendations.js', 'src/game/save.js',
      'tools/tests/equipment-tier-evaluation-regression.test.mjs',
      'tools/tests/equipment-migration.test.mjs', 'tools/tests/equipment-overhaul.test.mjs',
      'tools/tests/equipment-recommendations.test.mjs',
    ],
    commitMessage: 'Fix equipment tier evaluation\n\nTest-Scope: equipment',
  });
  assert.equal(plan.full, false);
  assert.equal(plan.level, 'ui');
  assert.equal(plan.browserGrep, '@equipment|@inventory');
  assert.equal(plan.browserGrepInvert, '@performance');
  assert.ok(plan.nodeTests.includes('tools/tests/equipment-migration.test.mjs'));
  assert.ok(plan.nodeTests.includes('tools/tests/equipment-overhaul.test.mjs'));
  assert.ok(plan.nodeTests.includes('tools/tests/equipment-recommendations.test.mjs'));
  assert.ok(plan.nodeTests.includes('tools/tests/equipment-tier-evaluation-regression.test.mjs'));
  assert.ok(!plan.browserGrep.includes('@gameplay'));
  assert.ok(!plan.browserGrep.includes('@legacy'));

  assert.equal(selectRegressionPlan({
    changedFiles: ['src/game/save.js', 'src/game/world.js'],
    commitMessage: 'Fix equipment save migration\n\nTest-Scope: equipment',
  }).full, true, 'an equipment scope cannot hide unrelated shared world changes');

  const equipmentCases = [
    'Covenant set drops use ordinary equipment profiles while set bonuses remain separate @equipment',
    'armor progression stays monotonic across equipment tiers and capped item levels @equipment',
    'equipment comparison score, Direct Upgrade glow, and smart equip stay in sync @equipment @inventory',
  ];
  const focusedBrowser = selectRegressionPlan({
    changedFiles: [
      'e2e/game.spec.mjs', 'src/data/equipment-progression.js', 'src/data/recent-changes.js',
      'src/game/equipment-recommendations.js', 'src/game/save.js',
    ],
    e2eGroups: ['equipment', 'inventory'],
    e2eTests: equipmentCases,
    commitMessage: 'Recover equipment deployment\n\nTest-Scope: equipment',
  });
  assert.equal(focusedBrowser.full, false);
  assert.equal(focusedBrowser.browserGrep, equipmentCases.join('|'));
  assert.match(focusedBrowser.browserGrep, /Covenant set drops use ordinary equipment profiles/);
  assert.match(focusedBrowser.browserGrep, /armor progression stays monotonic/);
  assert.match(focusedBrowser.browserGrep, /equipment comparison score, Direct Upgrade glow, and smart equip stay in sync/);
  assert.doesNotMatch(focusedBrowser.browserGrep, /vendors retain isolated buyback/);
  assert.ok(!focusedBrowser.nodeTests.includes('tools/tests/dungeon_event_hazards.mjs'));
});

test('an explicit focused test scope selects its matching regression group', () => {
  const ui = selectRegressionPlan({ changedFiles: ['README.md'], commitMessage: 'Polish HUD validation\n\nTest-Scope: ui' });
  assert.equal(ui.full, false);
  assert.equal(ui.level, 'ui');
  assert.match(ui.browserGrep, /@ui/);
  assert.equal(ui.browserGrepInvert, '@performance');
});

test('a focused UI scope can cover a settings default without forcing the full suite', () => {
  const plan = selectRegressionPlan({
    changedFiles: ['src/state.js', 'src/ui/layoutcustomizer.js', 'src/ui/screens.js', 'e2e/game.spec.mjs'],
    e2eGroups: ['ui'],
    e2eTests: ['Show Enemy Information defaults on and hides details when disabled @ui'],
    commitMessage: 'Add enemy information preference\n\nTest-Scope: ui',
  });
  assert.equal(plan.full, false);
  assert.equal(plan.browserGrep, 'Show Enemy Information defaults on and hides details when disabled @ui');
  assert.equal(plan.browserGrepInvert, '@performance');
  assert.ok(plan.nodeTests.includes('tools/tests/layout_customizer_previews.mjs'));
  assert.equal(selectRegressionPlan({ changedFiles: ['src/state.js', 'src/game/hazards.js'] }).full, true,
    'unscoped shared state changes remain comprehensive');
});

test('standalone Node test edits stay Node-only and non-performance browser scopes exclude performance cases', () => {
  const nodeOnly = selectRegressionPlan({ changedFiles: ['tools/tests/audio_report_regressions.mjs'] });
  assert.equal(nodeOnly.level, 'minor');
  assert.equal(nodeOnly.browserGrep, '');
  assert.deepEqual(nodeOnly.nodeTests, ['tools/tests/audio_report_regressions.mjs']);

  const gameplay = selectRegressionPlan({ changedFiles: ['src/game/happenings.js'] });
  assert.match(gameplay.browserGrep, /@gameplay/);
  assert.equal(gameplay.browserGrepInvert, '@performance');

  const performance = selectRegressionPlan({ changedFiles: ['src/game/performance-profiler.js'] });
  assert.match(performance.browserGrep, /@performance/);
  assert.equal(performance.browserGrepInvert, '');
});

test('Pages workflow and covered scope-policy edits use focused checks instead of the full game suite', () => {
  const workflow = selectRegressionPlan({ changedFiles: ['.github/workflows/pages.yml'] });
  assert.equal(workflow.full, false);
  assert.deepEqual(workflow.nodeTests, ['tools/tests/regression_policy.test.mjs']);

  const selector = selectRegressionPlan({
    changedFiles: ['tools/tests/select-browser-regressions.mjs', 'tools/tests/regression_policy.test.mjs'],
  });
  assert.equal(selector.full, false);
  assert.deepEqual(selector.nodeTests, [
    'tools/tests/actionbar_keybind_display.test.mjs',
    'tools/tests/mana_pool_colors.mjs',
    'tools/tests/recent_changes.mjs',
    'tools/tests/regression_policy.test.mjs',
    'tools/tests/select-browser-regressions.mjs',
    'tools/tests/ui_layout_editor_regression.mjs',
    'tools/tests/ui_layout_grouping.mjs',
  ]);

  assert.equal(selectRegressionPlan({ changedFiles: ['tools/tests/select-browser-regressions.mjs'] }).full, true,
    'selector edits without matching policy tests remain conservative');

  const equipmentPolicy = selectRegressionPlan({
    changedFiles: ['tools/tests/select-browser-regressions.mjs', 'tools/tests/regression_policy.test.mjs'],
    commitMessage: 'Scope equipment release regressions correctly\n\nTest-Scope: equipment',
  });
  assert.equal(equipmentPolicy.full, false);
  assert.equal(equipmentPolicy.browserGrep, '@equipment|@inventory');
  assert.ok(equipmentPolicy.nodeTests.includes('tools/tests/regression_policy.test.mjs'));
});

test('Pages coalesces stale pushes, skips documentation-only publishes, and bounds deployment waits', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/pages.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /paths-ignore:[\s\S]*?'\*\*\/\*\.md'[\s\S]*?'docs\/\*\*'[\s\S]*?'wiki\/\*\*'/);
  assert.match(workflow, /group: github-pages-\$\{\{ github\.ref \}\}[\s\S]*?cancel-in-progress: true/);
  assert.match(workflow, /prepare:[\s\S]*?timeout-minutes: 15/);
  assert.match(workflow, /shard: \[1, 2, 3, 4\]/);
  assert.match(workflow, /timeout-minutes: 18/);
  assert.match(workflow, /compression-level: 0/);
  assert.match(workflow, /name: github-pages-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/);
  assert.match(workflow, /Deploy Pages\n\s+id: deployment\n\s+timeout-minutes: 25/);
  assert.match(workflow, /Smoke-test the deployed Pages build\n\s+timeout-minutes: 10/);
  assert.match(workflow, /Run shard serially on its isolated runner/);
  assert.match(workflow, /npm run test:browser:production:regular -- --shard=\$\{\{ matrix\.shard \}\}\/4/);
  assert.doesNotMatch(workflow, /test:browser:production:smoke/);
  const packageJson = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.match(packageJson.scripts['test:browser:production:regular'], /--grep-invert "@performance\|@release-smoke"/);
  const playwrightConfig = readFileSync(new URL('../../playwright.config.mjs', import.meta.url), 'utf8');
  assert.match(playwrightConfig, /fullyParallel: process\.env\.CI === 'true'/);
});

test('changed Playwright scenarios select their tagged areas without treating test content as infrastructure', () => {
  const focused = selectRegressionPlan({ changedFiles: ['e2e/game.spec.mjs'], e2eGroups: ['inventory', 'gameplay'] });
  assert.equal(focused.full, false);
  assert.match(focused.browserGrep, /@inventory/);
  assert.match(focused.browserGrep, /@gameplay/);
  assert.ok(focused.nodeTests.includes('tools/tests/equipment-recommendations.test.mjs'));
  assert.equal(selectRegressionPlan({ changedFiles: ['e2e/game.spec.mjs'] }).full, true, 'unclassified browser test edits fail conservatively');
});

test('removed end-of-file browser tests do not inherit the preceding test tag', () => {
  const diff = [
    'diff --git a/e2e/game.spec.mjs b/e2e/game.spec.mjs',
    '--- a/e2e/game.spec.mjs',
    '+++ b/e2e/game.spec.mjs',
    '@@ -10 +10,0 @@',
    "-test('ranked potion artwork loads with alpha and rank-specific icons @potions @ui', async ({ page }) => {",
  ].join('\n');
  assert.deepEqual(extractChangedE2eGroups(diff), ['ui']);
  assert.deepEqual(extractChangedE2eSelection(diff), { groups: ['ui'], tests: [] });
});

test('changed Playwright test bodies select their exact existing case', () => {
  const diff = [
    'diff --git a/e2e/game.spec.mjs b/e2e/game.spec.mjs',
    '--- a/e2e/game.spec.mjs',
    '+++ b/e2e/game.spec.mjs',
    '@@ -12,0 +12,2 @@',
    '+test(\'Enemy frame mirrors the character frame @ui\', async ({ page }) => {',
    '+  await expect(page.locator(\'#target-box\')).toBeVisible();',
  ].join('\n');
  assert.deepEqual(extractChangedE2eSelection(diff), {
    groups: ['ui'],
    tests: ['Enemy frame mirrors the character frame @ui'],
  });
  const plan = selectRegressionPlan({
    changedFiles: ['e2e/game.spec.mjs', 'src/ui/hud.js'],
    e2eGroups: ['ui'],
    e2eTests: ['Enemy frame mirrors the character frame @ui'],
  });
  assert.equal(plan.full, false);
  assert.equal(plan.browserGrep, 'Enemy frame mirrors the character frame @ui');
});

test('specialized production integrity scans run only for affected asset families or full validation', () => {
  const equipmentAsset = selectRegressionPlan({ changedFiles: ['assets/equipment/generated/item.png'] });
  assert.equal(equipmentAsset.equipmentArtwork, true);
  assert.equal(equipmentAsset.runtimeGraph, false);
  const runtimeModule = selectRegressionPlan({ changedFiles: ['src/gfx/seabattle3d.js'] });
  assert.equal(runtimeModule.runtimeGraph, true);
  assert.equal(runtimeModule.equipmentArtwork, false);
  const full = selectRegressionPlan({ changedFiles: ['README.md'], forceFull: true });
  assert.equal(full.runtimeGraph, true);
  assert.equal(full.equipmentArtwork, true);
});

test('every selected named Node regression exists in the repository', () => {
  const plan = selectRegressionPlan({ changedFiles: ['src/game/hazards.js'] });
  assert.ok(plan.nodeTests.length > 0);
  for (const file of plan.nodeTests) assert.equal(existsSync(file), true, `${file} must exist`);
});
