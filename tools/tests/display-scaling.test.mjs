import test from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_PRESETS, DISPLAY_SCALING_DEFAULTS, normalizeDisplayScaling, resolveDisplayScaling } from '../../src/ui/display-scaling.mjs';

test('display presets include every supported reference layout', () => {
  assert.deepEqual(DISPLAY_PRESETS.map(([id]) => id), ['automatic','720p','1080p','1440p','4k','5k','ultrawide-1080p','ultrawide-1440p','super-ultrawide','custom']);
  assert.equal(DISPLAY_SCALING_DEFAULTS.displayPreset, 'automatic');
});

test('automatic scaling responds to CSS viewport, aspect ratio and fullscreen without world settings', () => {
  const small = resolveDisplayScaling({ displayPreset: 'automatic' }, { width: 1280, height: 720, devicePixelRatio: 2 });
  const large = resolveDisplayScaling({ displayPreset: 'automatic' }, { width: 2560, height: 1440, devicePixelRatio: 1 });
  const ultra = resolveDisplayScaling({ displayPreset: 'automatic' }, { width: 5120, height: 1440 });
  assert.equal(small.layout, 'compact');
  assert.equal(large.layout, 'standard');
  assert.equal(ultra.layout, 'ultrawide');
  assert.ok(small.scale < large.scale);
  assert.ok(large.scale <= 1.16);
  assert.ok(resolveDisplayScaling({ displayPreset: 'automatic' }, { width: 1280, height: 720, fullscreen: true }).scale >= small.scale);
});

test('reference presets resolve independently of the current display and custom values are bounded', () => {
  const fourK = resolveDisplayScaling({ displayPreset: '4k' }, { width: 1280, height: 720 });
  const superwide = resolveDisplayScaling({ displayPreset: 'super-ultrawide' }, { width: 1280, height: 720 });
  assert.equal(fourK.scale, 1.16);
  assert.equal(superwide.scale, 1.155);
  assert.deepEqual(normalizeDisplayScaling({ displayPreset: 'custom', interfaceScale: 999, interfaceFontScale: 5 }), {
    displayPreset: 'custom', interfaceScale: 135, interfaceFontScale: 80,
  });
  assert.equal(resolveDisplayScaling({ displayPreset: 'custom', interfaceScale: 108, interfaceFontScale: 122 }).fontScale, 1.22);
});

test('all requested viewport references classify correctly', () => {
  const viewports = [
    [1280,720,'compact'], [1920,1080,'standard'], [2560,1440,'standard'],
    [3840,2160,'standard'], [5120,2880,'standard'], [2560,1080,'ultrawide'],
    [3440,1440,'ultrawide'], [5120,1440,'ultrawide'],
  ];
  for (const [width, height, layout] of viewports) {
    const result = resolveDisplayScaling({ displayPreset: 'automatic' }, { width, height });
    assert.equal(result.layout, layout, `${width}x${height}`);
    assert.ok(result.scale >= 0.78 && result.scale <= 1.16);
  }
});
