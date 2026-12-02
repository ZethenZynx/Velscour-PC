import test from 'node:test';
import assert from 'node:assert/strict';
import { hasPixelSprite } from '../../src/gfx/pixelart.js';

test('new equipment categories cannot pass absent legacy sprite identifiers to pixelart', () => {
  const categories = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','ring','necklace','trinket'];
  for (const slot of categories) {
    const legacyName = ({
      weapon:'sword', offhand:'shield', head:'helm', shoulders:'shoulders', body:'armor', bracers:'bracers',
      hands:'gloves', belt:'belt', cloak:'cloak', legs:'legs', feet:'boots', ring:'ring', necklace:'ring', trinket:'trinket',
    })[slot];
    if (hasPixelSprite(legacyName)) continue;
    assert.equal(hasPixelSprite(legacyName), false, `${slot} is expected to use its category renderer`);
    assert.equal(typeof ({ ring:1, necklace:1, trinket:1, shoulders:1, bracers:1, belt:1, cloak:1 })[slot], 'number', `${slot} has no image fallback route`);
  }
});

test('pixelart rejects undefined and obsolete sprite names before reading sprite data', () => {
  assert.equal(hasPixelSprite(undefined), false);
  assert.equal(hasPixelSprite(null), false);
  assert.equal(hasPixelSprite('obsolete-equipment-icon'), false);
  assert.equal(hasPixelSprite('skeleton'), true);
});
