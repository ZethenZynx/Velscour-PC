// Browser regression for Legacy achievement notifications blocking modal UI.
// Uses real mouse coordinates and the actual Portal to the Depths button.
const assert = require('node:assert/strict');
const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1440, height: 1000 });
  try {
    await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      await game.newChar('ranger', 'Legacy hitbox regression');
      const hiddenHud = ['#boss-bar', '#sand-objective', '#rift-bar', '#target-box'];
      window.__hiddenHudAudit = hiddenHud.map((selector) => {
        const node = document.querySelector(selector);
        return { selector, hidden:node.classList.contains('hidden'), display:getComputedStyle(node).display };
      });
      const c = G.char;
      c.level = 100; c.depth = 200; c.deepest = 200; c.endgameHighestUnlockedDepth = 200;
      c.cleared[100] = true; c.nextBiome = 'castle_velscour_floor_088';
      c.greedLevel = 5; c.greed = 5;
      const { getGreedAffixPreview } = await import(new URL('src/game/greed.js', document.baseURI).href);
      const affixes = ['doom_clock', 'teleporting', 'summoning_bosses', 'multishot', 'bloodmoon'];
      c.greedAffixPreviews = { '200|castle_velscour_floor_088|5': [...affixes] };
      c.nextAffixes = getGreedAffixPreview(c, 200, c.nextBiome, 5);
      const runtimeModuleUrl = (path) => {
        const buildStamp = document.querySelector('meta[name="velscour-build-id"]')?.content || null;
        const url = new URL(path, document.baseURI);
        if (buildStamp) url.searchParams.set('v', buildStamp);
        return url.href;
      };
      // Reuse the game's stamped module instance on Pages; importing an
      // unstamped copy duplicates the notification queue and fakes stale UI.
      const legacy = await import(runtimeModuleUrl('src/game/legacy.mjs'));
      legacy.recordLegacyEvent('campaignEnter');
      window.__legacyRegression = { G, game, legacy };
    });
    assert.ok((await page.evaluate(() => window.__hiddenHudAudit)).every((item) => item.hidden && item.display === 'none'), 'inactive boss/objective/enemy HUD regions are display-hidden and cannot hit-test');
    await page.waitForFunction(() => document.querySelector('#legacy-notification')?.classList.contains('legacy-visible'));
    const hiddenState = await page.evaluate(() => {
      const host = document.querySelector('#legacy-notification');
      return { inert: host.inert, ariaHidden: host.getAttribute('aria-hidden'), cardPointer: getComputedStyle(host.querySelector('.legacy-notification-card')).pointerEvents };
    });
    assert.deepEqual(hiddenState, { inert: false, ariaHidden: 'false', cardPointer: 'auto' }, 'an active Legacy notice is accessible and clickable');

    // Ordinary panels (Inventory, merchant and Configuration windows) also
    // outrank the notice. Verify an actual panel button wins hit-testing while
    // the notification remains visible beneath it.
    const panelHit = await page.evaluate(async () => {
      const { G } = window.__legacyRegression;
      G.ui.openPanel('legacy-priority-probe', 'Interaction Priority', (body) => {
        body.innerHTML = '<button type="button" class="btn" data-priority-probe>Panel control</button>';
        body.querySelector('[data-priority-probe]').addEventListener('click', () => { window.__priorityProbeClicks = (window.__priorityProbeClicks || 0) + 1; });
      });
      const button = document.querySelector('[data-priority-probe]'), rect = button.getBoundingClientRect();
      const { createDefaultLayoutState } = await import(new URL('src/ui/ui-layout.mjs', document.baseURI).href);
      G.settings.uiLayouts ||= createDefaultLayoutState();
      const entry = G.settings.uiLayouts.profiles.default.layouts['legacy-notification'] ||= {};
      entry.x = rect.left / innerWidth; entry.y = rect.top / innerHeight; entry.visible = true; entry.scale = 100;
      G.uiLayoutCustomizer.applyElement('legacy-notification');
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, ownsHit:top === button, z:getComputedStyle(document.querySelector('#legacy-notification')).zIndex,
        notificationVisible:document.querySelector('#legacy-notification').classList.contains('legacy-visible') };
    });
    assert.equal(panelHit.ownsHit, true, 'a visible panel control keeps click priority over an overlapping notice');
    assert.equal(panelHit.z, '20');
    assert.equal(panelHit.notificationVisible, true, 'modal priority does not dismiss the visible achievement notice');
    await page.mouse.click(panelHit.x, panelHit.y);
    assert.equal(await page.evaluate(() => window.__priorityProbeClicks), 1, 'actual mouse input reaches the overlapping panel control');
    await page.evaluate(() => window.__legacyRegression.G.ui.closePanel('legacy-priority-probe'));
    console.log('PASS: regular panels retain click priority over an overlapping visible notice.');

    // Open the actual portal dialog, then place the active, saved-position notice
    // directly over its Enter button through the normal layout application path.
    await page.evaluate(() => window.__legacyRegression.game.confirmDungeon('campaign'));
    await page.waitForSelector('.floor-pick-go');
    const portalRect = await page.locator('.floor-pick-go').boundingBox();
    await page.getByRole('button', { name:'Cancel' }).click();
    const persisted = await page.evaluate(({ rect }) => {
      const { G } = window.__legacyRegression;
      const editor = G.uiLayoutCustomizer;
      editor.open();
      const entry = editor.working.profiles.default.layouts['legacy-notification'] ||= {};
      entry.x = rect.x / innerWidth; entry.y = rect.y / innerHeight; entry.visible = true; entry.scale = 140;
      editor.applyElement('legacy-notification');
      editor.save();
      G.ui.closeAllDialogs();
      const settingsRaw = localStorage.getItem('velscour_settings_v1');
      const settingsObject = settingsRaw ? JSON.parse(settingsRaw) : {};
      const saved = settingsObject?.uiLayouts?.profiles?.default?.layouts?.['legacy-notification'];
      return saved && { x:saved.x, y:saved.y, scale:saved.scale };
    }, { rect:portalRect });
    await page.evaluate(() => window.__legacyRegression.game.confirmDungeon('campaign'));
    await page.waitForSelector('.floor-pick-go');
    const hit = await page.evaluate(() => {
      const button = document.querySelector('.floor-pick-go'), rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, topClass: top?.className || '', buttonOwnsHit: top === button || top?.closest('.floor-pick-go') === button,
        z: getComputedStyle(document.querySelector('#legacy-notification')).zIndex };
    });
    assert.equal(hit.buttonOwnsHit, true, `the portal Enter button must win hit-testing even under an active notice (hit ${hit.topClass})`);
    assert.equal(hit.z, '20', 'Legacy notices render beneath modal dialogs and regular settings panels');
    assert.ok(Number.isFinite(persisted?.x) && Number.isFinite(persisted?.y) && persisted.scale === 140,
      'the customized notice placement and scale are persisted');
    await page.mouse.click(hit.x, hit.y);
    await page.waitForFunction(() => {
      const { G } = window.__legacyRegression;
      return G.world?.kind === 'dungeon' && G.world?.depth === 200 && G.world?.biome?.id === 'castle_velscour_floor_088'
        && document.querySelector('#loading').classList.contains('hidden');
    }, null, { timeout: 120000 });
    console.log('PASS: mouse click on the real Portal to the Depths Enter button entered Depth 200 with Greed 5 and all five affixes while a saved-position Legacy notification overlapped it.');
    await page.evaluate(() => window.__legacyRegression.game.enterTown());
    await page.waitForFunction(() => window.__legacyRegression.G.world?.kind === 'town');

    // Active notices remain deliberately clickable when no modal is above them.
    await page.evaluate(() => {
      const { G, legacy } = window.__legacyRegression;
      G.settings.uiLayouts.profiles.default.layouts['legacy-notification'].x = .5;
      G.settings.uiLayouts.profiles.default.layouts['legacy-notification'].y = .35;
      G.settings.uiLayouts.profiles.default.layouts['legacy-notification'].scale = 60;
      G.uiLayoutCustomizer.applyElement('legacy-notification');
      legacy.recordLegacyEvent('campaignAct', { act:1, classId:'ranger' });
    });
    await page.waitForFunction(() => document.querySelector('#legacy-notification')?.classList.contains('legacy-visible'));
    const card = page.locator('#legacy-notification .legacy-notification-card');
    await card.click();
    await page.waitForFunction(() => window.__legacyRegression.G.ui.isOpen('legacy'));
    assert.ok(await page.locator('#legacy-notification').evaluate((host) => host.inert), 'the dismissed notice is immediately inert');
    assert.equal(await page.locator('#legacy-notification').getAttribute('aria-hidden'), 'true');
    await page.evaluate(() => {
      const { G, legacy }=window.__legacyRegression;G.ui.closePanel('legacy');
      // Isolate the hidden-hitbox assertion from legitimate follow-up unlocks;
      // the queue behavior is exercised separately below.
      legacy.setLegacyNotificationsEnabled(false);
      for(const id of legacy.pendingLegacyNotifications())legacy.acknowledgeLegacyNotification(id);
    });
    const passThrough = await page.evaluate(() => {
      const host=document.querySelector('#legacy-notification'), rect=host.getBoundingClientRect();
      const button=document.createElement('button');button.type='button';button.textContent='Underlying click target';
      Object.assign(button.style,{position:'fixed',left:`${rect.left+20}px`,top:`${rect.top+24}px`,zIndex:'34',width:'230px',height:'48px'});
      window.__underlyingClicks=0;button.addEventListener('click',()=>{window.__underlyingClicks++;});document.querySelector('#app').append(button);
      const x=rect.left+45,y=rect.top+40,top=document.elementFromPoint(x,y);
      window.__underlyingTarget=button;
      return {x,y,underlyingOwnsHit:top===button,cardPointer:getComputedStyle(host.querySelector('.legacy-notification-card')).pointerEvents,
        fading:host.classList.contains('legacy-fading')};
    });
    assert.equal(passThrough.underlyingOwnsHit,true,'a dismissed notice is click-through at its customized screen position');
    assert.equal(passThrough.cardPointer,'none');
    assert.equal(passThrough.fading,true,'the transition window is tested before the fade ends');
    await page.mouse.click(passThrough.x,passThrough.y);
    assert.equal(await page.evaluate(()=>window.__underlyingClicks),1,'actual mouse input passes through a dismissed notice to the underlying control');
    await page.waitForTimeout(350);
    const hiddenHit=await page.evaluate(({x,y})=>({topIsTarget:document.elementFromPoint(x,y)===window.__underlyingTarget,
      visible:document.querySelector('#legacy-notification').classList.contains('legacy-visible'),
      inert:document.querySelector('#legacy-notification').inert}),passThrough);
    assert.deepEqual(hiddenHit,{topIsTarget:true,visible:false,inert:true},'after fade, the inactive notification has no hitbox or focusability');
    await page.mouse.click(passThrough.x,passThrough.y);
    assert.equal(await page.evaluate(()=>window.__underlyingClicks),2,'actual input reaches the underlying control after fade as well');
    await page.evaluate(()=>window.__underlyingTarget.remove());
    console.log('PASS: clicking a visible notice opens its Legacy entry and immediately removes its hitbox.');

    // Queue several independent unlocks. Every follow-up notice must initialize
    // its own timer and interaction state after the prior notice is dismissed.
    await page.evaluate(() => {
      const { legacy } = window.__legacyRegression;
      legacy.setLegacyNotificationsEnabled(true);
      legacy.recordLegacyEvent('campaignDepthClear', { depth:1, classId:'ranger' });
      legacy.recordLegacyEvent('campaignAct', { act:2, classId:'ranger' });
      legacy.recordLegacyEvent('level', { level:25, classId:'ranger' });
      window.__queuedLegacyCount = legacy.pendingLegacyNotifications().length;
    });
    assert.ok(await page.evaluate(() => window.__queuedLegacyCount >= 2), 'multiple achievements are queued for sequential display');
    await page.waitForFunction(() => document.querySelector('#legacy-notification')?.classList.contains('legacy-visible'));
    const hover = await page.locator('#legacy-notification .legacy-notification-card').boundingBox();
    const hoveredName = await page.locator('#legacy-notification .legacy-notification-name').textContent();
    await page.mouse.move(hover.x + hover.width / 2, hover.y + hover.height / 2);
    await page.waitForTimeout(3600);
    assert.ok(await page.locator('#legacy-notification').evaluate((host) => host.classList.contains('legacy-visible')), 'pointer hover pauses the timeout');
    await page.mouse.move(2, 2);
    await page.waitForTimeout(2600);
    await page.mouse.move(hover.x + hover.width / 2, hover.y + hover.height / 2);
    await page.waitForTimeout(300);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(4200);
    assert.ok(await page.locator('#legacy-notification').evaluate((host) => host.classList.contains('legacy-visible')), 'each pointer leave starts a fresh five-second delay');
    await page.waitForTimeout(1100);
    const afterDismissal = await page.locator('#legacy-notification').evaluate((host) => ({ visible:host.classList.contains('legacy-visible'), name:host.querySelector('.legacy-notification-name')?.textContent }));
    assert.ok(afterDismissal.visible && afterDismissal.name !== hoveredName, 'the next queued notice appears with independent state after the first notice dismisses');
    const queuedCard = await page.locator('#legacy-notification .legacy-notification-card').boundingBox();
    const queuedName = await page.locator('#legacy-notification .legacy-notification-name').textContent();
    await page.mouse.move(queuedCard.x + queuedCard.width / 2, queuedCard.y + queuedCard.height / 2);
    await page.waitForTimeout(3400);
    assert.ok(await page.locator('#legacy-notification').evaluate((host) => host.classList.contains('legacy-visible')), 'the queued notice has its own hover pause');
    await page.mouse.move(2, 2);
    await page.waitForTimeout(5300);
    const afterQueuedDismissal = await page.locator('#legacy-notification').evaluate((host) => ({ visible:host.classList.contains('legacy-visible'), name:host.querySelector('.legacy-notification-name')?.textContent }));
    assert.ok(!afterQueuedDismissal.visible || afterQueuedDismissal.name !== queuedName, 'the queued notice dismisses after its own full five-second leave timer; another queued notice may follow');
    console.log('PASS: queued notices display sequentially, each gets independent hover handling, and each pointer leave starts a fresh five-second delay.');

    await page.evaluate(() => {
      const { legacy } = window.__legacyRegression;
      for (const id of legacy.pendingLegacyNotifications()) legacy.acknowledgeLegacyNotification(id);
    });
    await page.waitForFunction(() => !document.querySelector('#legacy-notification')?.classList.contains('legacy-visible'));
    await page.evaluate(() => window.__legacyRegression.G.uiLayoutCustomizer.open());
    await page.waitForFunction(() => document.querySelector('#legacy-notification')?.classList.contains('legacy-layout-preview'));
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#legacy-notification')).opacity) > .99);
    const preview = await page.locator('#legacy-notification').evaluate((host) => ({ inert:host.inert, ariaHidden:host.getAttribute('aria-hidden'), opacity:getComputedStyle(host).opacity,
      cardPointer:getComputedStyle(host.querySelector('.legacy-notification-card')).pointerEvents }));
    assert.deepEqual({ inert:preview.inert, ariaHidden:preview.ariaHidden, cardPointer:preview.cardPointer },
      { inert:true, ariaHidden:'true', cardPointer:'none' }, 'the editor preview is visible but cannot capture input');
    assert.ok(Number(preview.opacity) > .99, 'the notification preview is visibly rendered');
    await page.evaluate(() => window.__legacyRegression.G.uiLayoutCustomizer.cancel());
    await page.waitForFunction(() => !document.querySelector('#legacy-notification')?.classList.contains('legacy-layout-preview'));
    const restored = await page.locator('#legacy-notification').evaluate((host) => ({ inert:host.inert, ariaHidden:host.getAttribute('aria-hidden'), pointer:getComputedStyle(host.querySelector('.legacy-notification-card')).pointerEvents }));
    assert.deepEqual(restored, { inert:true, ariaHidden:'true', pointer:'none' }, 'closing Customize UI leaves no stale preview click target');
    console.log('PASS: Customize UI shows a noninteractive notification sample and restores the hidden state on close.');
    if (/github\.io$/i.test(new URL(process.env.BASE_URL || 'http://localhost:8768').hostname)) {
      const live = await page.evaluate(async () => {
        const version = await import(new URL('src/data/build-version.js', document.baseURI).href);
        const updater = await import(new URL('src/game/updater.js', document.baseURI).href);
        const changes = await import(new URL('src/game/recentchanges.js', document.baseURI).href);
        const status = await updater.checkForGameUpdates({ runningBuildId:version.GAME_BUILD_ID });
        const recent = await changes.loadRecentChanges({ forceRefresh:true });
        return { version:version.GAME_VERSION, buildId:version.GAME_BUILD_ID, commit:version.GAME_GIT_COMMIT,
          updateStatus:status.status, deployedBuildId:status.deployedBuildId,
          recentKind:changes.getRecentChangesState().kind, latestRecentSha:recent[0]?.sha || null };
      });
      assert.equal(live.buildId, `pages-${live.commit}`);
      assert.equal(live.updateStatus, 'latest');
      assert.equal(live.deployedBuildId, live.buildId);
      assert.equal(live.recentKind, 'live');
      assert.equal(live.latestRecentSha, live.commit);
      console.log(`PASS: public Pages build ${live.buildId}, Check for Updates, and fresh Recent Changes all match the live commit.`);
    }
    report(errors);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
