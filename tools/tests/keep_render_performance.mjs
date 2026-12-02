import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { rasterizeSacredFlame, SACRED_FIRE_DIMENSIONS } from '../../src/gfx/keep-fire.mjs';

const { width: FW, bodyHeight: FH, height, stepRate } = SACRED_FIRE_DIMENSIONS;
const FB = height - FH;
const COLORS = [[6,52,28,215],[12,104,42,255],[34,178,64,255],[112,234,86,255],[206,255,128,255],[255,252,216,255]];
const NOISE = (() => { const n = new Float32Array(4096); let s = 90210; for (let i = 0; i < n.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; n[i] = s / 4294967296; } return n; })();
function oldNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = NOISE[((yi & 63) << 6) | (xi & 63)], b = NOISE[((yi & 63) << 6) | ((xi + 1) & 63)], c = NOISE[(((yi + 1) & 63) << 6) | (xi & 63)], d = NOISE[(((yi + 1) & 63) << 6) | ((xi + 1) & 63)];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function oldRasterize(data, k, step) {
  const ts = step / 20, w0 = 0.273 * Math.min(1, 1.3 / k), e0 = w0 * FW / 2 / FH;
  for (let py = 0; py < FH + FB; py++) {
    const h = (FH - 1 - py) / FH, hh = Math.max(0, h);
    const w = h < 0 ? w0 : h < 0.12 ? w0 + (0.44 - w0) * h / 0.12 : Math.pow((1 - h) / 0.88, 0.9) * 0.44;
    const sway = (oldNoise(h * 3.2 + ts * 0.9, 7.3) - 0.5) * 0.3 * hh;
    for (let px = 0; px < FW; px++) {
      const o = (py * FW + px) * 4, u = (px + 0.5) / FW - 0.5, a = Math.abs(u - sway) / (w + 0.001), q = h < 0 ? Math.hypot(a, h / e0) : a;
      let intensity = 0;
      if (q < 1.3) intensity = (1 - q) * (1.2 - hh * 0.78) + (oldNoise(px * 0.17, py * 0.12 + ts * 5.4) * 0.62 + oldNoise(px * 0.39 + 11, py * 0.27 + ts * 9.5) * 0.38 - 0.5) * (h < 0 ? 0.3 : 0.42 + h * 1.05) + ((px + py) & 1) * 0.045;
      const index = intensity < 0.17 ? -1 : intensity < 0.31 ? 0 : intensity < 0.46 ? 1 : intensity < 0.63 ? 2 : intensity < 0.82 ? 3 : intensity < 1 ? 4 : 5;
      const color = index < 0 ? null : COLORS[index];
      if (!color) { data[o + 3] = 0; continue; }
      data[o] = color[0]; data[o + 1] = color[1]; data[o + 2] = color[2]; data[o + 3] = color[3];
    }
  }
}

const render = await readFile(new URL('../../src/game/render.js', import.meta.url), 'utf8');
const keepArt = await readFile(new URL('../../src/gfx/keepart.js', import.meta.url), 'utf8');
const keepBuilder = await readFile(new URL('../../src/game/tessarielskeep.js', import.meta.url), 'utf8');
const diagnostics = await readFile(new URL('../../src/core/perfdiagnostics.js', import.meta.url), 'utf8');
const recent = await readFile(new URL('../../src/data/recent-changes.js', import.meta.url), 'utf8');
assert.match(keepBuilder, /await prewarmKeepFireFrames\(A\.braziers\)/, 'all four seeded brazier frame caches are prepared during Keep construction under its loading screen');
assert.match(keepBuilder, /await prewarmKeepLightShafts\(world\.keepWindows\)/, 'static window shafts are prepared before the Keep enters active rendering');
assert.match(keepArt, /count = 24/, 'the existing 24-step brazier animation quality is retained');
assert.match(keepArt, /Math\.floor\(t \* frames\.length\)/, 'all cached animation frames are used at 24 frames per second');
assert.match(keepArt, /drawImage\(bake\.img, sx, sy, \(x1 - x0\) \* bake\.scale, \(y1 - y0\) \* bake\.scale, x0, y0/, 'light-shaft raster draws only the visible source crop');
assert.match(keepArt, /brazierFrameBakeMs.*sacredFlameRasterMs.*lightShaftBakeMs.*lightShaftDrawMs/s, 'Keep effect counters retain bake and raster timings');
assert.match(keepArt, /export async function prewarmKeepLightShafts\(windows = \[\]\)[\s\S]*?bakeKeepShafts\(windows\)/, 'shaft rasterization is moved into the loading transition');
assert.match(diagnostics, /keepArt: keepCacheDiagnosticReport\(\)/, 'frame-spike and sampled telemetry correlate with Keep asset-cache activity');
assert.match(recent, /Tessariel.s Keep frame pacing/, 'Recent Changes documents this Keep-specific correction');
const column = render.slice(render.indexOf('case 14:'), render.indexOf('case 15:'));
assert.match(column, /drawColumn\(/, 'render queue kind 14 is the overdrawn column pass, not a mipmap or texture upload path');
assert.doesNotMatch(column, /generateMipmap|texImage2D|texture/i, 'kind 14 does not trigger texture mipmap work');

const size = FW * height * 4, oldData = new Uint8ClampedArray(size), newData = new Uint8ClampedArray(size);
for (const k of [0.72, 1, 1.43]) for (const step of [0, 1, 17, 231]) {
  oldRasterize(oldData, k, step);
  rasterizeSacredFlame(newData, k, step);
  assert.deepEqual(newData, oldData, `optimized fire raster is pixel-identical at scale ${k}, step ${step}`);
}

const rounds = 160, batchSize = 24, baseline = [], optimized = [];
for (let i = 0; i < 40; i++) { oldRasterize(oldData, 1, i); rasterizeSacredFlame(newData, 1, i); }
for (let i = 0; i < rounds; i++) {
  const start = performance.now();
  if (i & 1) {
    for (let j = 0; j < batchSize; j++) rasterizeSacredFlame(newData, 1, i * batchSize + j + 100);
    optimized.push((performance.now() - start) / batchSize);
    const next = performance.now();
    for (let j = 0; j < batchSize; j++) oldRasterize(oldData, 1, i * batchSize + j + 100);
    baseline.push((performance.now() - next) / batchSize);
  } else {
    for (let j = 0; j < batchSize; j++) oldRasterize(oldData, 1, i * batchSize + j + 100);
    baseline.push((performance.now() - start) / batchSize);
    const next = performance.now();
    for (let j = 0; j < batchSize; j++) rasterizeSacredFlame(newData, 1, i * batchSize + j + 100);
    optimized.push((performance.now() - next) / batchSize);
  }
}
const summarize = (values) => { values.sort((a, b) => a - b); const q = (p) => +values[Math.min(values.length - 1, Math.floor((values.length - 1) * p))].toFixed(3); return { p50: q(0.5), p95: q(0.95), p99: q(0.99), p99_9: q(0.999), max: q(1) }; };
const before = summarize(baseline), after = summarize(optimized);
const medianGain = +(100 * (1 - after.p50 / before.p50)).toFixed(1);
assert.ok(after.p50 < before.p50, `optimized flame raster median must improve (before ${before.p50} ms, after ${after.p50} ms)`);
console.log(`Sacred Flame raster CPU benchmark (${rounds} paired samples, ${batchSize} raster calls/sample; pixel-identical output):`);
console.log(`  before p50/p95/p99/p99.9/max ${before.p50}/${before.p95}/${before.p99}/${before.p99_9}/${before.max} ms`);
console.log(`  after  p50/p95/p99/p99.9/max ${after.p50}/${after.p95}/${after.p99}/${after.p99_9}/${after.max} ms; p50 improvement ${medianGain}%`);
console.log('Keep-specific cache warm-up, visible shaft cropping, diagnostics correlation, and render-pass audit passed.');
