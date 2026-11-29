import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  advanceTreeOcclusionAlpha,
  drawTreeParts,
  drawWholeTree,
  TREE_CANOPY_OCCLUSION_ALPHA,
  TREE_WHOLE_OCCLUSION_ALPHA,
  treeOccludesPlayer,
} from '../../src/game/treeocclusion.mjs';

test('only the visible canopy bounds or whole-tree bounds overlapping the player count as occlusion', () => {
  const tree = [100, 100, 220, 300];
  const player = [145, 210, 175, 270];
  assert.equal(treeOccludesPlayer(tree, player, 200), false, 'player below the canopy split keeps the trunk visible');
  assert.equal(treeOccludesPlayer(tree, player, 250), true, 'player silhouette intersects canopy');
  assert.equal(treeOccludesPlayer(tree, [230, 210, 260, 270], null), false, 'nearby non-overlapping tree does not fade');
  assert.equal(TREE_CANOPY_OCCLUSION_ALPHA, 0.4);
  assert.equal(TREE_WHOLE_OCCLUSION_ALPHA, 0.6);
});

test('opacity transitions smoothly toward obstruction and restores smoothly to full opacity', () => {
  let alpha = 1;
  const values = [];
  for (let i = 0; i < 10; i++) { alpha = advanceTreeOcclusionAlpha(alpha, 0.4, 16); values.push(alpha); }
  assert.ok(values.every((value, index) => value >= 0.4 && (!index || value <= values[index - 1])));
  assert.ok(values.at(-1) > 0.4 && values.at(-1) < 0.7, 'fade animates instead of popping to the target');
  const faded = alpha;
  const restored = advanceTreeOcclusionAlpha(faded, 1, 16);
  assert.ok(restored > faded && restored < 1, 'restoration animates instead of popping');
  assert.ok(advanceTreeOcclusionAlpha(1, 0.6, 250) >= 0.6, 'whole-sprite fallback never fades below 60%');
});

test('split artwork draws the canopy at faded opacity and trunk at full opacity', () => {
  const calls = [];
  const ctx = {
    globalAlpha: 1,
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
  };
  drawTreeParts(ctx, 0.4, () => calls.push(['canopy', ctx.globalAlpha]), () => calls.push(['trunk', ctx.globalAlpha]));
  assert.deepEqual(calls, [['save'], ['canopy', 0.4], ['trunk', 1], ['restore']]);
});

test('whole-sprite fallback uses the 60% opacity floor and restores canvas state', () => {
  const calls = [];
  const ctx = {
    globalAlpha: 1,
    save() { this.savedAlpha = this.globalAlpha; },
    restore() { this.globalAlpha = this.savedAlpha; },
  };
  drawWholeTree(ctx, TREE_WHOLE_OCCLUSION_ALPHA, () => calls.push(ctx.globalAlpha));
  assert.deepEqual(calls, [0.6]);
  assert.equal(ctx.globalAlpha, 1);
});

test('game renderer routes classified tree props through player-only opacity without changing collision logic', async () => {
  const [renderer, clutter, world] = await Promise.all([
    readFile(new URL('../../src/game/render.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/game/clutter.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/game/world.js', import.meta.url), 'utf8'),
  ]);
  assert.match(renderer, /isRenderTreeProp\(pr\)/);
  assert.match(renderer, /if \(isRenderTreeProp\(o\)\)/);
  assert.match(renderer, /treeObstructionTarget\(o, it\.d, playerView\)/);
  assert.match(renderer, /if \(split\) drawTree\(ctx, o, opacity\)/);
  assert.match(renderer, /drawProp\(ctx, o, opacity\)/);
  const propDraw = renderer.slice(renderer.indexOf('case 4: {'), renderer.indexOf('case 5: {'));
  assert.doesNotMatch(propDraw, /a = 0\.35/);
  assert.match(clutter, /if \(pr\.tree \|\| pr\.spr\?\.tree\) return true/);
  assert.match(world, /pr\.destructible = false;\s*pr\.tree = true;\s*continue;/);
});

test('tree-overlap checks remain a small per-visible-tree calculation', () => {
  const tree = [0, 0, 128, 256], player = [55, 100, 85, 180];
  const start = performance.now();
  let overlaps = 0;
  for (let i = 0; i < 100_000; i++) if (treeOccludesPlayer(tree, player, 140)) overlaps++;
  const elapsed = performance.now() - start;
  assert.equal(overlaps, 100_000);
  assert.ok(elapsed < 5000, `100,000 overlap checks took ${elapsed.toFixed(1)}ms`);
  console.log(`Tree occlusion microbenchmark: 100,000 checks in ${elapsed.toFixed(1)}ms`);
});
