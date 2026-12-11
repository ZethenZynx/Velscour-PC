import { appendFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const NODE_TESTS = {
  actionbar: [
    'tools/tests/actionbar_keybind_display.test.mjs',
    'tools/tests/mana_pool_colors.mjs',
    'tools/tests/ui_layout_editor_regression.mjs',
    'tools/tests/ui_layout_grouping.mjs',
    'tools/tests/recent_changes.mjs',
  ],
  combat: [
    'tools/tests/grouped_damage_numbers.test.mjs',
    'tools/tests/combat_environment_retaliation.mjs',
    'tools/tests/dungeon_event_hazards.mjs',
    'tools/tests/world-hazard-lifecycle.test.mjs',
    'tools/tests/simulation_hitstop.mjs',
    'tools/tests/runtime_errors.mjs',
  ],
  ui: [
    'tools/tests/actionbar_keybind_display.test.mjs',
    'tools/tests/configuration_secondary_windows.test.mjs',
    'tools/tests/environment_affix_alignment.mjs',
    'tools/tests/layout_customizer_previews.mjs',
    'tools/tests/ui_layout_editor_regression.mjs',
  ],
  inventory: [
    'tools/tests/equipment_sort.mjs',
    'tools/tests/equipment-recommendations.test.mjs',
    'tools/tests/equipment-socket-capacity.test.mjs',
  ],
  gameplay: [
    'tools/tests/portal_entry_flow.mjs',
    'tools/tests/dungeon_event_hazards.mjs',
    'tools/tests/runtime_errors.mjs',
  ],
  performance: [
    'tools/tests/performance-targeted.mjs',
    'tools/tests/extreme_performance.mjs',
    'tools/tests/performance_profiler.mjs',
    'tools/tests/performance-analysis.test.mjs',
    'tools/tests/keep_progress_performance.mjs',
    'tools/tests/keep_render_performance.mjs',
  ],
  loot: [
    'tools/tests/unified_loot_filter.test.mjs',
    'tools/tests/lootfilter_profiles.mjs',
    'tools/tests/potion_label_visibility.mjs',
    'tools/tests/configuration_secondary_windows.test.mjs',
  ],
  equipment: [
    'tools/tests/equipment-tier-evaluation-regression.test.mjs',
    'tools/tests/equipment-overhaul.test.mjs',
    'tools/tests/equipment-migration.test.mjs',
    'tools/tests/equipment-artwork-progress.test.mjs',
  ],
  legacy: ['tools/tests/recent_changes.mjs', 'tools/tests/death_taunts.mjs'],
};

const sortPaths = (paths) => [...new Set(paths)].sort();
const isFullTestRequest = (message) =>
  /(?:^|\n)Test-Scope:\s*(?:full|major|critical)\b/i.test(message) || /\[(?:major|critical)\]/i.test(message);

export function selectRegressionPlan({ changedFiles = [], commitMessage = '', forceFull = false, missingBase = false, e2eGroups = [], e2eTests = [] } = {}) {
  const paths = sortPaths(changedFiles);
  const message = String(commitMessage);
  const explicitFocusedScope = message.match(/(?:^|\n)Test-Scope:\s*(actionbar|ui|gameplay|combat|inventory|equipment|loot|legacy|performance)\b/i)?.[1]?.toLowerCase();
  const groups = new Set();
  const nodeTests = new Set();
  const addGroup = (name) => {
    groups.add(name);
    for (const file of NODE_TESTS[name] || []) nodeTests.add(file);
  };

  const applicableE2eGroups = explicitFocusedScope === 'loot' ? e2eGroups.filter((group) => group === 'loot') : e2eGroups;
  for (const group of applicableE2eGroups) if (NODE_TESTS[group]) addGroup(group);
  if (explicitFocusedScope) addGroup(explicitFocusedScope);
  if (explicitFocusedScope === 'equipment') addGroup('inventory');

  const changedE2eSpecs = paths.filter((path) => path.startsWith('e2e/') && /\.spec\.[cm]?js$/i.test(path));

  const pagesWorkflowChanged = paths.includes('.github/workflows/pages.yml');
  const selectorChanged = paths.includes('tools/tests/select-browser-regressions.mjs');
  const policyTestsUpdated = paths.includes('tools/tests/regression_policy.test.mjs');
  const testInfrastructureChanged = paths.some((path) =>
    (path.startsWith('.github/workflows/') && path !== '.github/workflows/pages.yml') ||
    path === 'playwright.config.mjs' || path.startsWith('playwright.') ||
    path === 'package.json' || path === 'package-lock.json' ||
    path.startsWith('tools/playwright/') || (selectorChanged && !policyTestsUpdated)
  );
  const sharedRuntimeChanged = paths.some((path) =>
    ['src/main.js', 'src/game/game.js', 'src/game/world.js', 'src/game/combat.js'].includes(path)
  );
  const lootRuntimeFiles = new Set([
    'src/game/lootfilter.js', 'src/game/loot.js', 'src/game/player.js', 'src/game/world.js',
    'src/ui/screens.js', 'src/state.js', 'src/data/recent-changes.js', 'e2e/game.spec.mjs',
    'tools/tests/unified_loot_filter.test.mjs', 'tools/tests/lootfilter_profiles.mjs',
    'tools/tests/potion_label_visibility.mjs', 'tools/tests/configuration_secondary_windows.test.mjs',
    'tools/tests/options.js', 'tools/tests/render_regressions.js', 'tools/tests/regression_policy.test.mjs',
  ]);
  const explicitlyScopedLootRuntime = explicitFocusedScope === 'loot' && paths.includes('src/game/lootfilter.js') && paths.every((path) => lootRuntimeFiles.has(path));
  const equipmentRuntimeFiles = new Set([
    'e2e/game.spec.mjs',
    'src/data/equipment-progression.js', 'src/data/items.js', 'src/data/recent-changes.js',
    'src/game/equipment-recommendations.js', 'src/game/save.js', 'src/game/rings.js', 'src/ui/inventory.js',
    'tools/tests/equipment-migration.test.mjs', 'tools/tests/equipment-overhaul.test.mjs',
    'tools/tests/equipment-recommendations.test.mjs', 'tools/tests/equipment-tier-evaluation-regression.test.mjs',
    'tools/tests/equipment-artwork-progress.test.mjs',
    'tools/tests/equipment-socket-capacity.test.mjs', 'tools/tests/equipment_sort.mjs',
    'tools/tests/regression_policy.test.mjs', 'tools/tests/select-browser-regressions.mjs',
  ]);
  const scopedEquipmentCases = !paths.includes('e2e/game.spec.mjs') ||
    (e2eTests.length > 0 && e2eTests.every((title) => /@equipment\b/i.test(title)));
  const explicitlyScopedEquipmentRuntime = explicitFocusedScope === 'equipment' &&
    paths.some((path) => ['src/data/equipment-progression.js', 'src/data/items.js', 'src/game/equipment-recommendations.js'].includes(path)) &&
    paths.every((path) => equipmentRuntimeFiles.has(path)) && scopedEquipmentCases;
  const actionBarFocusedFiles = new Set([
    'css/style.css',
    'e2e/game.spec.mjs',
    'index.html',
    'src/core/input.js',
    'src/data/recent-changes.js',
    'src/state.js',
    'src/ui/actionbar-theme.mjs',
    'src/ui/hud.js',
    'src/ui/mana-pool-texture.mjs',
    'src/ui/screens.js',
    'tools/assetmanager/build.mjs',
    'tools/process_assets.py',
    'tools/tests/actionbar_keybind_display.test.mjs',
    'tools/tests/mana_pool_colors.mjs',
    'tools/tests/ui_layout_editor_regression.mjs',
    'tools/tests/ui_layout_grouping.mjs',
  ]);
  const coveredSelectorPolicyEdit = paths.includes('tools/tests/select-browser-regressions.mjs') && paths.includes('tools/tests/regression_policy.test.mjs');
  const actionBarOnlyChange = (!explicitFocusedScope || explicitFocusedScope === 'actionbar' || explicitFocusedScope === 'ui') && paths.length > 0 && paths.every((path) =>
    actionBarFocusedFiles.has(path) || path.startsWith('assets/ui/hud') || path.startsWith('assets/ui/actionbar-theme/') || (coveredSelectorPolicyEdit && ['tools/tests/select-browser-regressions.mjs','tools/tests/regression_policy.test.mjs'].includes(path))
  );
  if (actionBarOnlyChange && e2eGroups.every((group) => group === 'actionbar' || group === 'ui')) {
    groups.clear();
    nodeTests.clear();
    addGroup('actionbar');
  }
  // An explicit focused scope is a developer risk decision for non-runtime state
  // edits (for example a saved UI preference default). Runtime/infrastructure
  // changes and explicit full/major/critical requests remain comprehensive.
  const sharedStateChanged = paths.includes('src/state.js') && !actionBarOnlyChange && !explicitFocusedScope;
  const full = !!forceFull || !!missingBase || isFullTestRequest(message) || testInfrastructureChanged || (sharedRuntimeChanged && !explicitlyScopedLootRuntime) || sharedStateChanged || (changedE2eSpecs.length > 0 && e2eGroups.length === 0 && !explicitlyScopedLootRuntime);
  const runtimeGraph = full || paths.some((path) =>
    path.startsWith('src/gfx/') || path.startsWith('tools/seaship') || path.startsWith('tools/airship')
  );
  const equipmentArtwork = full || paths.some((path) =>
    path.startsWith('assets/equipment/') || /equipment[-_]artwork/i.test(path)
  );
  if (full) {
    for (const name of Object.keys(NODE_TESTS)) addGroup(name);
    return { level: 'full', full: true, browserGrep: '', browserGrepInvert: '', nodeTests: sortPaths(nodeTests), runtimeGraph, equipmentArtwork, changedFiles: paths };
  }

  if (actionBarOnlyChange) addGroup('actionbar');

  for (const path of paths) {
    if (explicitlyScopedEquipmentRuntime && equipmentRuntimeFiles.has(path)) {
      const standaloneTest = path.match(/^(tools\/tests\/[^/]+\.mjs)$/)?.[1];
      if (standaloneTest) nodeTests.add(standaloneTest);
      continue;
    }
    if (explicitlyScopedLootRuntime && lootRuntimeFiles.has(path)) {
      const standaloneTest = path.match(/^(tools\/tests\/[^/]+\.mjs)$/)?.[1];
      if (standaloneTest) nodeTests.add(standaloneTest);
      continue;
    }
    if (actionBarOnlyChange) {
      const standaloneTest = path.match(/^(tools\/tests\/[^/]+\.mjs)$/)?.[1];
      if (standaloneTest) nodeTests.add(standaloneTest);
      continue;
    }
    if (path === 'src/ui/legacy.mjs') { addGroup('legacy'); continue; }
    const basename = path.split('/').at(-1) || path;
    if (/^(?:docs\/|wiki\/)/.test(path) || /\.(?:md|txt)$/i.test(path)) continue;
    // Node regression files run themselves; their filenames (for example,
    // audio_report_regressions.mjs) must not broaden the browser test scope.
    const standaloneTest = path.match(/^(tools\/tests\/[^/]+\.mjs)$/)?.[1];
    if (standaloneTest) { nodeTests.add(standaloneTest); continue; }
    // Static artwork is checked by the production integrity steps and release smoke.
    if (path.startsWith('assets/') || path.startsWith('vendor/')) continue;
    if (path === 'src/data/recent-changes.js') { addGroup('legacy'); continue; }
    if (/src\/(?:styles|css)\//.test(path) || path.startsWith('src/ui/') || /(?:hud|window|inventory|tooltip|menu)/i.test(basename)) {
      addGroup('ui');
      if (/inventory|equipment|menu/i.test(basename)) addGroup('inventory');
      continue;
    }
    if (/equipment|loot|inventory|gem|socket|affix/i.test(basename) || path.startsWith('src/data/equipment')) {
      addGroup('equipment');
      if (/inventory|equipment|loot/i.test(basename)) addGroup('inventory');
      continue;
    }
    if (/combat|hazard|projectile|summon|skill|damage|monster|enemy/i.test(basename)) {
      addGroup('combat');
      if (/performance|render|vfx|damage/i.test(basename) || /Test-Scope:\s*performance\b/i.test(message)) addGroup('performance');
      continue;
    }
    if (/perf|render|vfx|audio/i.test(basename) || /Test-Scope:\s*performance\b/i.test(message)) { addGroup('performance'); continue; }
    if (/portal|dungeon|biome|town|act|campaign|endgame|sanctum|boss/i.test(basename) || path.startsWith('src/world/')) { addGroup('gameplay'); continue; }
    if (path.startsWith('src/')) { addGroup('gameplay'); continue; }
    if (changedE2eSpecs.includes(path)) continue;
  }

  // The Pages orchestration and scope selector are validated by this focused
  // policy suite; production is then checked once with the live smoke test.
  if (pagesWorkflowChanged || (selectorChanged && policyTestsUpdated)) {
    nodeTests.add('tools/tests/regression_policy.test.mjs');
  }

  if (/Test-Scope:\s*performance\b/i.test(message)) addGroup('performance');

  const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const applicableE2eTests = explicitFocusedScope === 'loot' ? e2eTests.filter((title) => /@loot\b/i.test(title)) : e2eTests;
  const changedCaseGrep = applicableE2eTests.length ? applicableE2eTests.map(escapeRegex).join('|') : '';
  const browserGrep = explicitFocusedScope === 'loot'
    ? [...new Set([changedCaseGrep, '@loot'].filter(Boolean))].join('|')
    : changedCaseGrep || [...groups].map((name) => `@${name}`).join('|');
  const level = groups.has('performance') ? 'performance' : groups.has('actionbar') || groups.has('ui') || groups.has('inventory') ? 'ui' : groups.size ? 'gameplay' : 'minor';
  const browserGrepInvert = browserGrep && !groups.has('performance') ? '@performance' : '';
  return { level, full: false, browserGrep, browserGrepInvert, nodeTests: sortPaths(nodeTests), runtimeGraph, equipmentArtwork, changedFiles: paths };
}

function readChangedFiles(base, head) {
  if (base && /^0+$/.test(base)) return { changedFiles: [], missingBase: true };
  try {
    const actualBase = base && !/^0+$/.test(base)
      ? base
      : execFileSync('git', ['rev-parse', `${head}^`], { encoding: 'utf8' }).trim();
    try { execFileSync('git', ['cat-file', '-e', `${actualBase}^{commit}`], { stdio: 'ignore' }); }
    catch { execFileSync('git', ['fetch', '--no-tags', '--depth=1', 'origin', actualBase], { stdio: 'ignore' }); }
    return { changedFiles: execFileSync('git', ['diff', '--name-only', actualBase, head], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean), missingBase: false };
  } catch {
    // A shallow or force-pushed checkout cannot be classified safely; run the full suite.
    return { changedFiles: [], missingBase: true };
  }
}

export function extractChangedE2eSelection(diff) {
  const hunks = [];
  let file = '';
  const changedTitleFiles = new Set();
  const changedTitleGroups = new Set();
  const changedTitles = new Set();
  for (const line of String(diff).split(/\r?\n/)) {
    const fileMatch = line.match(/^\+\+\+ b\/(.+)$/);
    if (fileMatch) { file = fileMatch[1]; continue; }
    if (/^[+-]\s*test(?:\.(?:only|skip|fixme))?\s*\(/.test(line)) {
      changedTitleFiles.add(file);
      for (const [, tag] of line.matchAll(/@([a-z][a-z0-9-]*)/gi)) if (NODE_TESTS[tag]) changedTitleGroups.add(tag);
      if (line.startsWith('+')) {
        const title = line.match(/^\+\s*test(?:\.(?:only|skip|fixme))?\s*\(\s*(['"`])(.+?)\1/);
        if (title) changedTitles.add(title[2]);
      }
    }
    const hunkMatch = line.match(/^@@ .* \+(\d+)(?:,(\d+))? @@/);
    if (hunkMatch && file) hunks.push({ file, line: Number(hunkMatch[1]) });
  }
  const groups = new Set(changedTitleGroups);
  for (const hunk of hunks) {
    // A changed or removed test declaration identifies its own scope. Do not
    // attribute an end-of-file deletion to the preceding test in the file.
    if (changedTitleFiles.has(hunk.file)) continue;
    const lines = readFileSync(hunk.file, 'utf8').split(/\r?\n/);
    let start = Math.min(lines.length - 1, Math.max(0, hunk.line - 1));
    while (start >= 0 && !/^\s*test(?:\.(?:only|skip|fixme))?\s*\(/.test(lines[start])) start--;
    if (start < 0) continue;
    const title = lines.slice(start, Math.min(lines.length, start + 8)).join(' ');
    for (const [, tag] of title.matchAll(/@([a-z][a-z0-9-]*)/gi)) if (NODE_TESTS[tag]) groups.add(tag);
    const caseTitle = title.match(/\btest(?:\.(?:only|skip|fixme))?\s*\(\s*(['"`])(.+?)\1/);
    if (caseTitle) changedTitles.add(caseTitle[2]);
  }
  return { groups: [...groups], tests: [...changedTitles] };
}

export function extractChangedE2eGroups(diff) {
  return extractChangedE2eSelection(diff).groups;
}

function readChangedE2eSelection(base, head, paths) {
  const specs = paths.filter((path) => path.startsWith('e2e/') && /\.spec\.[cm]?js$/i.test(path));
  if (!specs.length || !base || !head) return { groups: [], tests: [] };
  try {
    const diff = execFileSync('git', ['diff', '--unified=0', base, head, '--', ...specs], { encoding: 'utf8' });
    return extractChangedE2eSelection(diff);
  } catch { return { groups: [], tests: [] }; }
}

function main() {
  const [base = '', head = 'HEAD'] = process.argv.slice(2);
  const forceFull = /^(?:1|true|yes)$/i.test(process.env.FULL_REGRESSION || '');
  const { changedFiles, missingBase } = readChangedFiles(base, head);
  const commitMessage = execFileSync('git', ['log', '-1', '--format=%B', head], { encoding: 'utf8' });
  const { groups: e2eGroups, tests: e2eTests } = readChangedE2eSelection(base, head, changedFiles);
  const plan = selectRegressionPlan({ changedFiles, commitMessage, forceFull, missingBase, e2eGroups, e2eTests });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `level=${plan.level}\nfull=${plan.full}\nbrowser_grep=${plan.browserGrep}\nbrowser_grep_invert=${plan.browserGrepInvert}\nnode_tests=${plan.nodeTests.join(' ')}\nruntime_graph=${plan.runtimeGraph}\nequipment_artwork=${plan.equipmentArtwork}\n`);
  }
  console.log(JSON.stringify(plan));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
