// Automated, non-visual regression for owner-relative back layers (upstream PR #303).
// This intentionally avoids launching the game or producing screenshots.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { drawBehindOwner, rekeyHeightMapItem } from '../../src/game/render.js';

const src = await readFile(new URL('../../src/game/render.js', import.meta.url), 'utf8');
const sig = await readFile(new URL('../../src/game/signature.js', import.meta.url), 'utf8');
assert.match(sig, /t: 0, behind: p/, 'signature back layers remain attached to their owner');
assert.match(src, /else if \(h\.behind\) behind\.push\(h\)/, 'renderer queues back layers separately');
assert.match(src, /drawBehindOwner\(ctx, behind, o\);\s*o\.draw\(ctx\)/, 'normal sorted pass draws effect immediately before owner');
assert.match(src, /drawBehindOwner\(ctx, behind, o\);o\.draw\(ctx\)/, 'cave-clipped pass preserves the same ordering');
assert.match(src, /for \(const it of sorted\) rekeyHeightMapItem\(it\)/, 'height maps re-key owner and orbit items');

for (const heightMapped of [false, true]) {
  const events = [];
  // Movement across terrain may change depth keys, but ownership is identity based,
  // so every owner-associated effect is still adjacent and behind its character.
  const owner = { x: heightMapped ? 17.8 : 2.2, y: heightMapped ? 4.1 : 8.6, z: heightMapped ? 12 : 0 };
  const other = {};
  const effects = [
    { behind: owner, draw() { events.push('wings'); } },
    { behind: other, draw() { events.push('unrelated'); } },
    { behind: owner, draw() { events.push('banner'); } },
  ];
  drawBehindOwner({}, effects, owner);
  events.push('owner');
  assert.deepEqual(events, ['wings', 'banner', 'owner'], `${heightMapped ? 'height-mapped' : 'flat'} terrain owner ordering`);
}

const stand = (x, y) => x + y;
for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
  const item = { f: 11, index: 0, d: -500, o: { src: { x: 8, y: 4 }, pos: [[6, 5, angle]] } };
  assert.equal(rekeyHeightMapItem(item, stand), true);
  const own = stand(6, 5), owner = stand(8, 4), near = Math.cos(angle) + Math.sin(angle) >= 0;
  assert.equal(near ? item.d > owner : item.d < owner, true, `shield side relative to owner at ${angle}`);
  assert.equal(Math.abs(item.d - own) <= 1.01, true, 'shield remains primarily sorted at its own tile');
}

console.log('back-layer ownership, flat/height-map ordering, and cave pass checks passed');
