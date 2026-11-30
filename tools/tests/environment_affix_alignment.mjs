import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setEnvironmentAffixAlignment } from '../../src/ui/environment-affix-alignment.mjs';

const environment = { dataset: {} }, list = { dataset: {} };
assert.equal(setEnvironmentAffixAlignment(environment, list, 'left'), 'left');
assert.equal(environment.dataset.textAlign, 'left');
assert.equal(list.dataset.alignment, 'left');
assert.equal(setEnvironmentAffixAlignment(environment, list, 'right'), 'right');
assert.equal(environment.dataset.textAlign, 'right');
assert.equal(list.dataset.alignment, 'right', 'right alignment is applied immediately to an existing affix list');
assert.equal(setEnvironmentAffixAlignment(environment, list, 'invalid'), 'left', 'invalid or missing alignment safely defaults left');

const [hud, layout, css] = await Promise.all([
  readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/ui/layoutcustomizer.js', import.meta.url), 'utf8'),
  readFile(new URL('../../css/style.css', import.meta.url), 'utf8'),
]);
assert.match(hud, /setEnvironmentAffixAlignment\(environment, list, environment\?\.dataset\.textAlign \|\| 'left'\)/, 'new affix rows inherit the selected environment alignment');
assert.match(layout, /setEnvironmentAffixAlignment\(node, node\.querySelector\('\.area-affix-list'\), alignment\)/, 'changing alignment updates the current preview without requiring a zone refresh');
assert.match(css, /\.area-affix-list\[data-alignment="right"\] \.area-affix-row\s*\{\s*flex-direction:\s*row-reverse;\s*text-align:\s*right;/, 'right alignment places icons at the row end and aligns text to the right');
assert.match(css, /\.area-affix-list\s*\{[^}]*display:\s*grid[^}]*width:\s*100%/s, 'affix rows share a common width for consistent icon alignment');
assert.match(css, /\.area-affix-row\s*\{[^}]*align-items:\s*center[^}]*width:\s*100%/s, 'all affix icons share a vertical alignment and full-width row');
assert.match(css, /\.area-affix-name\s*\{[^}]*min-width:\s*0[^}]*overflow-wrap:\s*anywhere/s, 'long affix names wrap instead of being clipped');

console.log('Environment affix left/right alignment, immediate update, shared icon edge, and wrapping checks passed.');
