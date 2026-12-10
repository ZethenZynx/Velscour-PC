// Headless pixel-level regression checks for overlays and the shared 3D creature path.
// Run: NODE_PATH=<path-to-playwright> CHROMIUM_PATH=<browser> node tools/tests/render_regressions.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const root = path.resolve(__dirname, '../..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const server = http.createServer((req, res) => {
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.resolve(root, '.' + name);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

async function run() {
  process.env.BASE_URL = `http://127.0.0.1:${server.address().port}`;
  const { openGame } = require('./harness');
  const { browser, page, errors } = await openGame({ width: 1280, height: 800 });
  try {
    const result = await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      const { Creature } = await import('/src/game/creature.js');
      const { registerBeastLook } = await import('/src/gfx/beastlooks.js');
      const { GroundItem, drawLootLabels } = await import('/src/game/loot.js');
      const { drawBehindOwner } = await import('/src/game/render.js');
      const { normalizeHealthBarSettings } = await import('/src/ui/healthbars.mjs');
      const { HUD } = await import('/src/ui/hud.js');
      const { rollItem, rollSigil, potionItem } = await import('/src/data/items.js');
      const { camera, isoX, isoY } = await import('/src/core/view.js');

      await game.newChar('paladin', 'Render regression test');
      await game.enterDungeon();
      // Dungeon construction is intentionally asynchronous behind the loading
      // screen. Wait for the real playable world instead of injecting into the
      // outgoing town scene.
      const deadline = performance.now() + 30000;
      while (performance.now() < deadline && (G.world?.kind !== 'dungeon' || !document.querySelector('#loading')?.classList.contains('hidden'))) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const p = G.player, world = G.world;
      if (!p || !world || !G.ctx || world.kind !== 'dungeon' || !document.querySelector('#loading')?.classList.contains('hidden')) throw new Error(`playable dungeon/canvas did not initialize (world=${world?.kind}, loading=${!document.querySelector('#loading')?.classList.contains('hidden')})`);

      G.settings.healthBars = normalizeHealthBarSettings({
        theme: 'velscour',
        overhead: { visibility: 'always', width: 60, smoothHealthDepletion: false },
        classes: { normal: true, companion: true, player: true },
        info: { showEnemyName: true, showEnemyLevel: true, showClassificationIconsOverhead: false },
      });
      G.settings.lifeBars = true;
      G.settings.allItemNames = true;
      G.settings.autoLoot = false;

      // Exercise the same Creature.draw -> shared registered-look -> common
      // health-bar path used by every imported 3D creature family. The look
      // deliberately dirties Canvas state; drawBeastLook must isolate it.
      let beastDrawCalls = 0;
      registerBeastLook(['render-regression-3d'], (ctx, creature) => {
        beastDrawCalls++;
        creature.screenTop = isoY(creature.x, creature.y) - 40;
        creature.screenBarWidth = 76;
        ctx.globalAlpha = 0.03;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.setTransform(4, 0, 0, 4, 0, 0);
        ctx.beginPath(); ctx.rect(0, 0, 4, 4); ctx.clip();
        ctx.fillRect(0, 0, 100, 100);
        return true;
      });
      const creature = new Creature({
        x: p.x + 1.5, y: p.y + 1.5, z: 0, team: 'enemy', rank: 'normal',
        name: 'Overlay Test Beast', level: 40, hp: 60, maxHp: 100,
        summonKey: 'render-regression-3d', targetable: true, spawnT: 1, sprite: 'demon', update() {},
      });
      creature.world = world;
      world.creatures.push(creature);

      // Run the live boss-banner layout in portrait, no-portrait and classic
      // modes; every text row must share the health track's actual bounds.
      const bossBar = document.querySelector('#boss-bar'), bossEmblem = document.querySelector('#boss-emblem');
      creature.rank = 'boss'; creature.awake = true; world.boss = creature;
      const bossTextAlignment = (iconVisible) => {
        bossEmblem.style.display = iconVisible ? '' : 'none';
        HUD.update(1 / 60);
        const track = document.querySelector('#boss-track').getBoundingClientRect();
        return ['#boss-name', '#boss-sub', '#boss-extra'].map((selector) => {
          const text = document.querySelector(selector).getBoundingClientRect();
          return Math.max(Math.abs(text.left - track.left), Math.abs(text.right - track.right));
        });
      };
      const bossWithIcon = bossTextAlignment(true);
      G.settings.healthBars.theme = 'classic';
      const bossClassicWithoutIcon = bossTextAlignment(false);
      G.settings.healthBars.theme = 'velscour';
      G.settings.healthBars.target.decorativeBorders = false;
      const bossFrameless = bossTextAlignment(true);
      G.settings.healthBars.target.decorativeBorders = true;
      bossEmblem.style.display = '';
      HUD.update(1 / 60);

      // Mixed representative loot uses production item construction and the
      // production label pass, including the normal filter and hitbox path.
      const addLoot = (kind, data) => {
        const item = new GroundItem(p.x + 3.5, p.y + 1.5, kind, data);
        item.z = 0; item.vz = 0; item.t = 1; item.dropped = true;
        world.addLoot(item);
        return item;
      };
      const gold = addLoot('gold', { amount: 1234 });
      const potion = addLoot('potion', { item: potionItem('hp') });
      const sigil = addLoot('item', { item: rollSigil(40) });
      const equipment = addLoot('item', { item: rollItem(40, { rarity: 4 }) });

      // Exercise owner-relative effect state restoration with an intentionally
      // hostile effect before checking real canvas pixels.
      const testCanvas = document.createElement('canvas'); testCanvas.width = 64; testCanvas.height = 64;
      const testCtx = testCanvas.getContext('2d');
      testCtx.fillStyle = '#fff'; testCtx.fillRect(0, 0, 64, 64);
      const owner = {};
      drawBehindOwner(testCtx, [{ behind: owner, draw(ctx) {
        ctx.globalAlpha = 0; ctx.globalCompositeOperation = 'destination-out';
        ctx.translate(20, 20); ctx.beginPath(); ctx.rect(0, 0, 2, 2); ctx.clip();
      } }], owner);
      testCtx.fillStyle = '#f00'; testCtx.fillRect(28, 28, 8, 8);
      const restoredPixel = testCtx.getImageData(32, 32, 1, 1).data;
      const helperStateRestored = restoredPixel[0] > 200 && restoredPixel[3] === 255 && testCtx.globalAlpha === 1 && testCtx.globalCompositeOperation === 'source-over';

      // Let the real animation-frame world renderer draw the new entity and
      // loot labels, then inspect the actual game canvas (no screenshots).
      await new Promise((resolve) => setTimeout(resolve, 650));
      // Run the same screen-space production label pass explicitly after the
      // asynchronous world transition; this keeps the assertion independent
      // of whether the current menu transition has emitted its next RAF yet.
      const boxes = drawLootLabels(G.ctx, world, null);
      const named = world.loot.filter((l) => l.named);
      const boxFor = (loot) => boxes.find((b) => b.loot === loot && b.loot.named && b.h === 16);
      const labelBoxes = [gold, potion, sigil, equipment].map(boxFor);
      const canvas = G.ctx.canvas, dpr = G.dpr || 1;
      const brightPixelsIn = (box) => {
        if (!box) return 0;
        const x = Math.max(0, Math.floor((box.x - box.w / 2) * dpr)), y = Math.max(0, Math.floor((box.y - box.h / 2) * dpr));
        const w = Math.min(canvas.width - x, Math.ceil(box.w * dpr)), h = Math.min(canvas.height - y, Math.ceil(box.h * dpr));
        if (w <= 0 || h <= 0) return 0;
        const pixels = G.ctx.getImageData(x, y, w, h).data;
        let n = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 200 && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 150) n++;
        return n;
      };
      const labelPixels = labelBoxes.map(brightPixelsIn);

      // Exercise the Ranger's established procedural Phoenix path directly.
      // It must still produce pixels whether its WebGL renderer is available
      // or it selects its built-in painted fallback.
      const ranger = (await import('/src/game/sigs/ranger.js')).default;
      const phoenixCanvas = document.createElement('canvas'); phoenixCanvas.width = 640; phoenixCanvas.height = 480;
      const phoenixCtx = phoenixCanvas.getContext('2d'); camera.apply(phoenixCtx);
      const phoenixState = ranger.init(p); phoenixState.hx = p.x; phoenixState.hy = p.y; phoenixState.hz = 35;
      phoenixCtx.save(); ranger.draw(phoenixCtx, p, phoenixState, G.time || 0); phoenixCtx.restore();
      const phoenixPixels = phoenixCtx.getImageData(0, 0, phoenixCanvas.width, phoenixCanvas.height).data;
      let phoenixVisiblePixels = 0;
      for (let i = 0; i < phoenixPixels.length; i += 4) if (phoenixPixels[i + 3] > 50 && (phoenixPixels[i] > 150 || phoenixPixels[i + 1] > 100)) phoenixVisiblePixels++;

      // Exercise Creature.draw directly through the registered 3D callback,
      // then inspect its own computed bounds as well as pixels from the live
      // game canvas.
      G.ctx.save();
      camera.apply(G.ctx);
      creature.draw(G.ctx);
      G.ctx.restore();
      G.ctx.save();
      camera.apply(G.ctx);
      p.draw(G.ctx);
      G.ctx.restore();
      const playerBarGap = p.screenTop - (p.barTop + p.barHeight);
      const expectedBarGap = Math.max(1, 2 * (G.barK || 1));
      const center = camera.toScreen(isoX(creature.x, creature.y), creature.barTop);
      const bx = Math.max(0, Math.floor((center[0] - 100) * dpr)), by = Math.max(0, Math.floor((center[1] - 12) * dpr));
      const bw = Math.min(canvas.width - bx, Math.ceil(200 * dpr)), bh = Math.min(canvas.height - by, Math.ceil(24 * dpr));
      let redHealthPixels = 0;
      if (bw > 0 && bh > 0) {
        const pixels = G.ctx.getImageData(bx, by, bw, bh).data;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 180 && pixels[i] > pixels[i + 1] * 1.25 && pixels[i] > pixels[i + 2] * 1.2 && pixels[i] > 75) redHealthPixels++;
      }

      return {
        creatureBarQueuedAndAnchored: beastDrawCalls > 0 && Number.isFinite(creature.barTop) && creature.barHeight > 0,
        playerBarGap, expectedBarGap,
        bossWithIcon, bossClassicWithoutIcon, bossFrameless,
        redHealthPixels,
        labelCount: named.length,
        lootCandidates: world.queryLootRect(p.x - 14, p.y - 14, p.x + 14, p.y + 14, []).length,
        lootPresent: world.loot.filter((l) => !l._lootRemoved).length,
        labelPixelCounts: labelPixels,
        labelsNamed: labelBoxes.map(Boolean),
        phoenixVisiblePixels,
        helperStateRestored,
        canvasTransform: (() => { const t = G.ctx.getTransform(); return [t.a, t.b, t.c, t.d].every(Number.isFinite); })(),
      };
    });

    fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
    await page.screenshot({ path: path.join(root, 'test-results', 'healthbar-layout.png') });
    console.log('render regression details:', JSON.stringify(result), errors);
    assert(result.creatureBarQueuedAndAnchored, 'shared 3D creature reaches the live overhead bar path with finite bounds');
    assert(Math.abs(result.playerBarGap - result.expectedBarGap) < 0.05, `player overhead bar stays ${result.expectedBarGap}px above the rendered character head (${result.playerBarGap}px)`);
    for (const [mode, errors] of Object.entries({ bossWithIcon: result.bossWithIcon, bossClassicWithoutIcon: result.bossClassicWithoutIcon, bossFrameless: result.bossFrameless })) {
      assert(errors.every((error) => error < 0.75), `boss name, rank, and status text align to the health track in ${mode} (${errors})`);
    }
    assert(result.redHealthPixels > 0, `the in-game canvas contains health-bar pixels (${result.redHealthPixels})`);
    assert(result.labelCount >= 4, `the in-game renderer names mixed ground loot (${result.labelCount})`);
    assert(result.labelsNamed.every(Boolean), `equipment, gold, potion and Sigil labels all have live hitboxes (${result.labelsNamed})`);
    assert(result.labelPixelCounts.every((n) => n > 0), `each ground label paints visible pixels (${result.labelPixelCounts})`);
    assert(result.phoenixVisiblePixels > 0, `Ranger's procedural Phoenix path paints visible pixels (${result.phoenixVisiblePixels})`);
    assert(result.helperStateRestored, 'owner-relative effects cannot leak clip, alpha or compositing state');
    assert(result.canvasTransform, 'the running game canvas retains a valid transform after rendering');

    console.log('PASS live rendering pixel checks:', JSON.stringify(result));
    if (errors.length) throw new Error('browser reported errors: ' + errors.join('\n'));
  } finally {
    await browser.close();
  }
}

server.listen(0, '127.0.0.1', () => run().catch((error) => { console.error(error.stack || error); process.exitCode = 1; }).finally(() => server.close()));
