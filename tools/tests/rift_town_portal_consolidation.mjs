import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateAct2Town } from '../../src/world/act2town.js';

// The former standalone Rift entrance was removed when the town's endgame
// entry was consolidated. Ensure no generator still returns its deleted spot.
const townModules = ['town.js', 'act2town.js', 'bellmourn.js', 'keepworld.js'];
for (const file of townModules) {
  const source = await readFile(new URL(`../../src/world/${file}`, import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^\s*rift\s*,\s*$/m, `${file} has no stale shorthand reference to the deleted Rift entrance`);
}

for (let seed = 1; seed <= 64; seed++) {
  const town = generateAct2Town({}, seed * 7919);
  assert.ok(town.breach && town.portal && town.act1Portal, `the current town destinations remain generated for seed ${seed}`);
  assert.equal(Object.hasOwn(town, 'rift'), false, `no obsolete Rift destination is exposed for seed ${seed}`);
}
console.log('PASS: town generators contain no deleted Rift-location reference; Act II retains its current portal destinations across 64 seeds.');
