// Run after serving the repository root: node tools/tests/hearthstone_browser.js
// Exercises the actual WebGL cavern renderer while Hearthstone visits each Act town.
const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1024, height: 768 });
  try {
    for (const [act, townId] of [[1,'act1'],[2,'act2'],[3,'act3'],[4,'act4']]) {
      await page.evaluate(async ({ act }) => {
        const { G, game } = window.VELSCOUR;
        const { BIOME_BY_ID } = await import('/src/data/biomes.js');
        const { caveScene } = await import('/src/gfx/cave3d.js');
        const depth = act === 4 ? 76 : 17;
        if (!G.char) await game.newChar('ranger', `Hearth Act ${act}`);
        G.char.depth = depth;
        G.char.deepest = 0;
        G.char.cleared = [];
        G.char.lastTown = `act${act}`;
        G.char.visitedAct2Town = act >= 2;
        G.char.visitedAct3Town = act >= 3;
        G.char.visitedAct4Town = act >= 4;
        G.char.hearth = 1;
        G.caveVariant = 0;
        await game.teleportToBiome(BIOME_BY_ID.depths_edge, { depthOverride: depth, ignoreLevelGate: true });
        const w = G.world;
        if (!w?.cave?.cv || !caveScene()) throw new Error('Test cave generation did not finish.');
        window.__hearthExpected = { world: w, cave: w.cave, scene: caveScene(), x: G.player.x, y: G.player.y, depth: G.char.depth };
        const { useHearth, hearthTick } = await import('/src/game/hearth.js');
        if (!useHearth()) throw new Error('Hearthstone did not start.');
        hearthTick(1.7);
      }, { act });
      await page.waitForFunction((act) => {
        const { G } = window.VELSCOUR;
        const id = G.world?.townId || (G.world?.biome?.id === 'town' ? 'town' : '');
        return G.world?.kind === 'town' && id === ({1:'town',2:'act2_town',3:'bellmourn',4:'tessariel_keep'})[act]
          && G.world.portals?.some((p) => p.hearth) && document.querySelector('#loading')?.classList.contains('hidden');
      }, act, { timeout: 90000 });
      const entered = await page.evaluate(async () => {
        const { G } = window.VELSCOUR, { getActiveHearth } = await import('/src/game/hearth.js');
        const h = getActiveHearth(), p = G.world.portals.find((q) => q.hearth);
        return { town: G.world.townId || 'act1', portalCount: G.world.portals.filter((q) => q.hearth).length,
          reachable: !!G.world.map.walkable(p.x,p.y), depth: G.char.depth, sameWorld: !!h?.dungeonWorld };
      });
      if (entered.portalCount !== 1 || !entered.reachable || !entered.sameWorld) errors.push(`[Act ${act}] town portal setup failed: ${JSON.stringify(entered)}`);
      await page.evaluate(async () => {
        const { returnFromHearth } = await import('/src/game/hearth.js');
        if (!await returnFromHearth()) throw new Error('Cached dungeon return failed.');
      });
      await page.waitForFunction(() => window.VELSCOUR.G.world?.kind === 'dungeon' && document.querySelector('#loading')?.classList.contains('hidden'));
      const resumed = await page.evaluate(async () => {
        const { G, game } = window.VELSCOUR, e = window.__hearthExpected;
        const { caveScene } = await import('/src/gfx/cave3d.js');
        game.render();
        return { sameWorld:G.world===e.world, sameCave:G.world.cave===e.cave, sameScene:caveScene()===e.scene,
          x:G.player.x,y:G.player.y,depth:G.char.depth,hearth:G.hearthSuspendedWorld===null };
      });
      if (!resumed.sameWorld || !resumed.sameCave || Math.abs(resumed.x - (await page.evaluate(()=>window.__hearthExpected.x))) > 0.001 ||
          Math.abs(resumed.y - (await page.evaluate(()=>window.__hearthExpected.y))) > 0.001 || !resumed.sameScene || resumed.depth !== entered.depth || !resumed.hearth) {
        errors.push(`[Act ${act}] cached return mismatch: ${JSON.stringify(resumed)}`);
      }
      console.log(`Act ${act} ${townId}:`, JSON.stringify({ ...entered, resumed }));
    }
  } catch (e) {
    console.error(e.stack || e); errors.push(e.message || String(e));
  } finally {
    report(errors);
    await browser.close();
  }
})();
