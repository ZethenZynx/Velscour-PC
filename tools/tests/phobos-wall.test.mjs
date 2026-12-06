import test from 'node:test';
import assert from 'node:assert/strict';
import { phobosReducedWallGeometry } from '../../src/gfx/phoboswall.js';

test('Phobos ramparts keep intact end sections and remove the middle three fifths', () => {
  const geometry = phobosReducedWallGeometry({ sx: 12, sy: 20, w: 96, h: 500 }, 0.75);
  assert.equal(geometry.height, 150, 'rendered height is 40% of the original');
  assert.equal(geometry.yOffset, 225, 'top section moves down while the ground anchor stays fixed');
  assert.deepEqual(geometry.sections, [
    { sy: 20, h: 100, dy: 0 },
    { sy: 420, h: 100, dy: 75 },
  ]);
  assert.equal(geometry.sections[1].dy + geometry.sections[1].h * 0.75, 150);
});

test('wall geometry rejects invalid source dimensions without changing scale', () => {
  assert.equal(phobosReducedWallGeometry(null), null);
  assert.equal(phobosReducedWallGeometry({ h: 0 }), null);
  assert.equal(phobosReducedWallGeometry({ h: 100 }, 0), null);
});
