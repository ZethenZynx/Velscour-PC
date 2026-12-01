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
      const greedUrl = new URL('src/game/greed.js', document.baseURI);
      const { getGreedAffixPreview } = await import(greedUrl.href);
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
    if (/github\.io$/i.test(new URL(process.env.BASE_URL || 'http://localhost:8123').hostname)) {
      const live = await page.evaluate(async () => {
        const versionUrl = new URL('src/data/build-version.js', document.baseURI);
        const updateUrl = new URL('src/game/updater.js', document.baseURI);
        const changesUrl = new URL('src/game/recentchanges.js', document.baseURI);
        const version = await import(versionUrl.href);
        const updater = await import(updateUrl.href);
        const changes = await import(changesUrl.href);
        const status = await updater.checkForGameUpdates({ runningBuildId: version.GAME_BUILD_ID });
        const recent = await changes.loadRecentChanges({ forceRefresh: true });
        return { version: version.GAME_VERSION, buildId: version.GAME_BUILD_ID, commit: version.GAME_GIT_COMMIT,
          status: status.status, deployedBuildId: status.deployedBuildId, recentKind: changes.getRecentChangesState().kind,
          latestRecentSha: recent[0]?.sha || null };
      });
      assert.equal(live.buildId, `pages-${live.commit}`);
      assert.equal(live.status, 'latest');
      assert.equal(live.deployedBuildId, live.buildId);
      assert.equal(live.recentKind, 'live');
      assert.equal(live.latestRecentSha, live.commit);
      console.log('PASS: the live stamped build, update check, and fresh Recent Changes all match the current commit.');
    }
    report(errors);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
