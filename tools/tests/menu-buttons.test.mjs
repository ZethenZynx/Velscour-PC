import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MENU_BUTTONS } from '../../src/ui/menu-button-config.js';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));

test('the eight primary buttons keep their approved order, names, and unique artwork', async () => {
  assert.deepEqual(MENU_BUTTONS.map(({ label }) => label), [
    'Character', 'Inventory', 'Mastery', 'Aptitude', 'Journal', 'Legacy', 'Velscour', 'Configuration',
  ]);
  assert.deepEqual(MENU_BUTTONS.map(({ act }) => act), [
    'character', 'inventory', 'skills', 'talents', 'quest', 'achievements', 'contact', 'configuration',
  ]);
  assert.deepEqual(MENU_BUTTONS.slice(0, 7).map(({ shortcutAction }) => shortcutAction), [
    'character', 'inventory', 'skillTree', 'talents', 'questLog', 'legacy', 'velscourContact',
  ]);
  assert.equal(new Set(MENU_BUTTONS.map(({ icon }) => icon)).size, 8);
  for (const item of MENU_BUTTONS) {
    assert.ok(item.alt && item.description);
    const path = resolve(root, 'assets/ui', item.icon);
    const data = await readFile(path);
    assert.equal(data.toString('ascii', 0, 4), 'RIFF', `${item.icon} is a WebP file`);
    assert.equal(data.toString('ascii', 8, 12), 'WEBP', `${item.icon} is a WebP file`);
    assert.ok(data.length > 1000, `${item.icon} contains the new artwork`);
  }
  const frame = await readFile(resolve(root, 'assets/ui/actionbar-theme/slot-frame-gritty.webp'));
  assert.equal(frame.toString('ascii', 0, 4), 'RIFF');
  assert.equal(frame.toString('ascii', 8, 12), 'WEBP');
});

test('button presentation reuses an equal square action-slot frame at desktop and compact sizes', async () => {
  const css = await readFile(resolve(root, 'css/style.css'), 'utf8');
  assert.match(css, /\.hbtn\s*\{[^}]*width:\s*52px;[^}]*height:\s*52px/s);
  assert.match(css, /body\.touch \.hbtn\s*\{[^}]*width:\s*38px;[^}]*height:\s*38px/s);
  assert.match(css, /body\.touch\.portrait \.hbtn\s*\{[^}]*width:\s*32px;[^}]*height:\s*32px/s);
  assert.match(css, /\.hbtn img\s*\{[^}]*width:\s*90%;[^}]*height:\s*90%;[^}]*object-fit:\s*contain/s);
  assert.match(css, /\.hbtn\s*\{[^}]*background-image:\s*var\(--actionbar-slot-interior/s);
  assert.match(css, /\.hbtn::before\s*\{[^}]*background:\s*var\(--actionbar-slot-frame/s);
});

test('Configuration, Paused, Settings, and the customizable HUD element use their distinct names', async () => {
  const screens = await readFile(resolve(root, 'src/ui/screens.js'), 'utf8');
  const customizer = await readFile(resolve(root, 'src/ui/layoutcustomizer.js'), 'utf8');
  const game = await readFile(resolve(root, 'src/game/game.js'), 'utf8');
  const hud = await readFile(resolve(root, 'src/ui/hud.js'), 'utf8');
  const html = await readFile(resolve(root, 'index.html'), 'utf8');
  assert.match(screens, /title:\s*'Paused'/);
  assert.match(screens, /\{\s*label:\s*'Settings',\s*fn:\s*settingsDialog\s*\}/);
  assert.match(screens, /title:\s*'Configuration'/);
  assert.match(customizer, /'hud-buttons',\s*'Menu Buttons'/);
  assert.match(game, /case 'configuration':\s*settingsDialog\(\)/);
  assert.match(game, /case 'menu':\s*pauseMenu\(\)/);
  assert.match(hud, /init\(\)\s*\{\s*UI\.hud = this;\s*initLegacy\(\);\s*bindLegacyGameEvents\(\);\s*initLegacyUI\(\);\s*this\.ensureMenuButtons\(\)/);
  assert.match(html, /data-act="configuration" aria-label="Configuration"/);
});
