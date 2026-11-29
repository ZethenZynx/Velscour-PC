import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateAct2Town } from '../../src/world/act2town.js';

const gameSource = await readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const townSource = await readFile(new URL('../../src/world/act2town.js', import.meta.url), 'utf8');
assert.doesNotMatch(townSource, /\brift\s*,/, 'the removed Rift entrance is not referenced by Act II town state');
assert.match(gameSource, /act2TownCache = generateAct2Town\(tileset, seed\)/,
  'campaign, town-return, portal and password entry use the same seeded Act II generator');

for (let seed = 0; seed < 256; seed++) {
  const town = generateAct2Town({}, seed);
  assert.ok(town && town.map && town.map.w >= 54 && town.map.h >= 54, `town generation succeeds for seed ${seed}`);
  assert.ok(town.portal && town.act1Portal && town.breach && town.altar, `all current Act II town destinations exist for seed ${seed}`);
  assert.equal(Object.hasOwn(town, 'rift'), false, `obsolete Rift destination is not returned for seed ${seed}`);
  for (const [name, destination] of Object.entries({ portal: town.portal, act1Portal: town.act1Portal, breach: town.breach, altar: town.altar })) {
    assert.ok(town.map.walkable(destination.x, destination.y), `${name} is reachable ground in seed ${seed}`);
  }
  assert.ok(town.npcs.length > 0 && Array.isArray(town.props), `town services and scenery collections generate for seed ${seed}`);
}

console.log('PASS: Act II town generation succeeded for 256 seeds with no obsolete Rift destination; current portals, breach, altar, services and scenery remain present.');
