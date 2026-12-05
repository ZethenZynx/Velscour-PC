import assert from 'node:assert/strict';
import test from 'node:test';
import { castleGritPalette } from '../../src/gfx/grit.js';

test('Castle grit palette uses floor metadata and the variant palette without canvas access', () => {
  const meadow = castleGritPalette({ name: 'floor_01_courtyard_meadow' });
  const fen = castleGritPalette({ name: 'floor_01_courtyard_meadow' }, 'castle', { hue: -12, sat: 0.78, light: -0.03 });
  const slate = castleGritPalette({ name: 'floor_16_wheel_worn_stone' });
  assert.equal(meadow.length, 6);
  assert.equal(slate.length, 6);
  assert.ok(meadow.every((rgb) => rgb.length === 3 && rgb.every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 255)));
  assert.ok(meadow[0][1] > meadow[0][0], 'meadow grit retains its green material identity');
  assert.notDeepEqual(fen, meadow, 'the active Castle ground palette tints the derived grit colors');
  assert.ok(slate[3][0] > meadow[3][0], 'stone is distinct from meadow');
});
