// Exercise the reported Infinite Endgame portal path through the real UI.
// Run with a local game server plus the Playwright/Edge environment documented
// in harness.js.
const assert = require('node:assert/strict');
const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1440, height: 1000 });
  try {
    await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      await game.newChar('ranger', 'Portal entry regression');
      const c = G.char;
      c.level = 100;
      c.depth = 200;
      c.deepest = 200;
      c.endgameHighestUnlockedDepth = 200;
      c.cleared[100] = true;
      c.nextBiome = 'castle_velscour_floor_088';
      c.greedLevel = 5;
      c.greed = 5;
      const affixes = ['doom_clock', 'teleporting', 'summoning_bosses', 'multishot', 'bloodmoon'];
      c.greedAffixPreviews = { '200|castle_velscour_floor_088|5': [...affixes] };
      c.greedAffixPreview = { level: 5, depth: 200, environment: c.nextBiome, ids: [...affixes] };
      const { getGreedAffixPreview } = await import('/src/game/greed.js');
      c.nextAffixes = getGreedAffixPreview(c, 200, c.nextBiome, 5);
      c.dungeonAffixes = [...c.nextAffixes];
      game.confirmDungeon('campaign');
    });
    await page.waitForSelector('.floor-pick-go');
    assert.match(await page.locator('.floor-pick-go').textContent(), /Enter Depth 200/);
    await page.click('.floor-pick-go');
    await page.waitForFunction(() => {
      const { G } = window.VELSCOUR;
      return G.world?.kind === 'dungeon' && G.world?.depth === 200 && G.world?.biome?.id === 'castle_velscour_floor_088'
        && document.querySelector('#loading').classList.contains('hidden');
    }, null, { timeout: 120000 });
    const state = await page.evaluate(() => {
      const world = window.VELSCOUR.G.world;
      return {
        depth: world.depth,
        biome: world.biome.id,
        endgameRun: !!world.endgameRun,
        greed: window.VELSCOUR.G.char.greedLevel,
        affixes: (window.VELSCOUR.G.char.dungeonAffixes || []).map((affix) => typeof affix === 'string' ? affix : affix?.id),
      };
    });
    assert.equal(state.depth, 200);
    assert.equal(state.biome, 'castle_velscour_floor_088');
    assert.equal(state.endgameRun, true);
    assert.equal(state.greed, 5);
    assert.equal(state.affixes.length, 5);
    assert.deepEqual(state.affixes, ['doom_clock', 'teleporting', 'summoning_bosses', 'multishot', 'bloodmoon']);
    console.log('PASS: the Portal to the Depths entered Castle Velscour Floor 88 at Depth 200 with Greed 5 and all five displayed affixes.');
    report(errors);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
