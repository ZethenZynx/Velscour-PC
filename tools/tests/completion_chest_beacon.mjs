import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const render = await readFile(new URL('../../src/game/render.js', import.meta.url), 'utf8');
const loot = await readFile(new URL('../../src/game/loot.js', import.meta.url), 'utf8');
const cachedSprite = render.slice(render.indexOf('function completionChestBeaconSprite'), render.indexOf('function drawCompletionChestBeacon'));
const beacon = render.slice(render.indexOf('function drawCompletionChestBeacon'), render.indexOf('function trapGroundAnchor'));
const completionChestRenderer = render.slice(render.indexOf('function drawChest(ctx, c)'), render.indexOf('\nfunction ', render.indexOf('function drawChest(ctx, c)') + 10));

assert.ok(cachedSprite.includes('if (completionChestBeacon) return completionChestBeacon'), 'beam artwork must be cached and reused');
assert.ok(cachedSprite.includes('makeCanvas(48, 210)'), 'beam texture is a single small reusable canvas');
assert.ok(cachedSprite.includes('ctx.createLinearGradient(0, 0, 0, canvas.height)'), 'beam fades vertically toward its top');
assert.ok(completionChestRenderer.includes("c.chestType === 'completion' && A.completionChest"), 'beacon is exclusive to the Completion Chest');
assert.ok(completionChestRenderer.includes('drawCompletionChestBeacon(ctx, c, x, floorY, size)'), 'beacon shares the chest screen anchor');
assert.ok(completionChestRenderer.indexOf('drawCompletionChestBeacon') < completionChestRenderer.indexOf('ctx.drawImage(frame.img'), 'beam renders behind the chest artwork');
assert.ok(beacon.includes('chest.opened') && beacon.includes('completionBeaconFadeStarted'), 'opened chest fades its beacon');
assert.ok(beacon.includes('/ 0.72'), 'beacon fades smoothly after opening');
assert.ok(beacon.includes('for (let i = 0; i < 4; i++)'), 'only a small fixed set of rising motes is drawn');
assert.ok(!beacon.includes('spawn('), 'rendering does not create particles every frame');
assert.ok(loot.includes('this.completionBeaconFadeStarted = G.time || 0'), 'opening starts the visual fade');
assert.ok(loot.includes("chestType:'completion'"), 'beacon owner remains the dedicated completion chest object');

console.log('Completion Chest beacon regression passed: cached beam, chest-relative alignment, gold pulse/motes, open fade, and exclusive rendering.');
