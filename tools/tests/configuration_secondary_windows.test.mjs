import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const screens = await readFile(new URL('../../src/ui/screens.js', import.meta.url), 'utf8');
const input = await readFile(new URL('../../src/core/input.js', import.meta.url), 'utf8');

test('Configuration imports every keybinding helper used during dialog initialization', () => {
  const imports = screens.match(/import\s*\{([^}]+)\}\s*from\s*['"]\.\.\/core\/input\.js['"]/);
  assert.ok(imports, 'screens.js imports its keybinding helpers');
  for (const helper of ['KEY_BINDING_ACTIONS', 'getKeyBinding', 'keyBindingLabel', 'keyBindingConflict', 'setKeyBinding', 'resetKeyBindings']) {
    assert.match(imports[1], new RegExp(`\\b${helper}\\b`), `${helper} is imported by screens.js`);
  }
  assert.match(input, /export\s+function\s+keyBindingConflict\s*\(/);
});

test('Configuration wires the unified Loot Filter and retains other secondary-window launchers', () => {
  const launchers = [
    /querySelector\('\[data-backups\]'\)\.onclick\s*=\s*\(\)\s*=>\s*\{[^}]*backupsDialog\(\)/s,
    /querySelector\('\[data-loot-filter\]'\)[\s\S]{0,160}?\.onclick\s*=\s*\(\)\s*=>\s*\{[^}]*lootFilterDialog\(/,
    /querySelector\('\[data-health-bars-open\]'\)\.onclick\s*=\s*\(event\)\s*=>\s*\{[\s\S]{0,300}?openHealthBarSettings\(/,
  ];
  for (const launcher of launchers) assert.match(screens, launcher);
  assert.doesNotMatch(screens, /data-label-filter|groundLabelFilterDialog|Ground Loot Label Filter/);
  assert.match(screens, /\['equipment', 'Equipment'\][\s\S]*?\['other', 'Other Loot'\][\s\S]*?\['automatic', 'Automatic Pickup'\]/);

  const initCheck = screens.indexOf('showKeyBindingConflicts();');
  const firstLauncher = screens.indexOf("d.box.querySelector('[data-backups]').onclick");
  assert.ok(initCheck >= 0 && firstLauncher > initCheck, 'the conflict check executes before secondary-window handlers are attached');
});
