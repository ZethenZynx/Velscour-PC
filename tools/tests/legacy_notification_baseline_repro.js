// Run this against the pre-fix checkout to demonstrate the real saved-position
// failure using the old notification DOM, CSS, and retained click handler.
const assert = require('node:assert/strict');
const { openGame } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1440, height: 1000 });
  try {
    await page.evaluate(async () => {
      const { G, game }=window.VELSCOUR;
      await game.newChar('ranger','Legacy baseline hitbox');
      Object.assign(G.char,{level:100,depth:200,deepest:200,endgameHighestUnlockedDepth:200});
      G.char.cleared[100]=true;G.char.nextBiome='castle_velscour_floor_088';
      const legacy=await import(new URL('src/game/legacy.mjs',document.baseURI).href);
      legacy.recordLegacyEvent('campaignEnter');
    });
    await page.waitForFunction(()=>document.querySelector('#legacy-notification')?.classList.contains('legacy-visible'));
    await page.waitForFunction(()=>!document.querySelector('#legacy-notification')?.classList.contains('legacy-visible'),null,{timeout:12000});
    await page.evaluate(()=>window.VELSCOUR.game.confirmDungeon('campaign'));
    await page.waitForSelector('.floor-pick-go');
    const reproduced=await page.evaluate(async()=>{
      const {G}=window.VELSCOUR,host=document.querySelector('#legacy-notification'),button=document.querySelector('.floor-pick-go');
      const rect=button.getBoundingClientRect();
      const {createDefaultLayoutState}=await import(new URL('src/ui/ui-layout.mjs',document.baseURI).href);
      G.settings.uiLayouts ||= createDefaultLayoutState();
      const entry=G.settings.uiLayouts.profiles.default.layouts['legacy-notification'] ||= {};
      entry.x=rect.left/innerWidth;entry.y=rect.top/innerHeight;
      G.uiLayoutCustomizer.applyElement('legacy-notification');
      const card=host.querySelector('.legacy-notification-card');
      // This is the exact pre-fix hidden state from 0ede2af: body-level host at
      // z-index 1500, auto-hit-testable card, and the old click handler retained.
      host.remove();document.body.append(host);host.style.zIndex='1500';host.style.pointerEvents='none';
      host.inert=false;host.removeAttribute('aria-hidden');host.removeAttribute('tabindex');
      card.style.pointerEvents='auto';
      const x=rect.left+rect.width/2,y=rect.top+rect.height/2,top=document.elementFromPoint(x,y);
      return {x,y,buttonHit:top===button||top?.closest('.floor-pick-go')===button,topClass:top?.className||'',oldHostParent:host.parentElement===document.body};
    });
    assert.equal(reproduced.oldHostParent,true);
    assert.equal(reproduced.buttonHit,false,`pre-fix hidden card must intercept portal hit-testing (got ${reproduced.topClass})`);
    await page.mouse.click(reproduced.x,reproduced.y);
    await page.waitForFunction(()=>window.VELSCOUR.G.ui.isOpen('legacy'));
    assert.ok(await page.locator('.floor-pick-go').count(),'the portal remains open because the hidden notice intercepted the click');
    assert.equal(errors.length,0,`baseline should reproduce silently without unrelated runtime errors: ${errors.join('\n')}`);
    console.log(`REPRODUCED before the fix: a real click hit hidden Legacy content (${reproduced.topClass}) and opened Legacy instead of Enter Depth.`);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
