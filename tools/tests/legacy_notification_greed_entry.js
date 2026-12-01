// Six real Portal to the Depths clicks with a hidden notification saved over
// the Enter button. Varies depth, notification scale/position and viewport.
const assert=require('node:assert/strict');
const {openGame,report}=require('./harness');
const RUNS=[{depth:101,greed:0,scale:60},{depth:120,greed:1,scale:80},{depth:150,greed:2,scale:100},
  {depth:175,greed:3,scale:120},{depth:199,greed:4,scale:140},{depth:200,greed:5,scale:90}];

(async()=>{
  const {browser,page,errors}=await openGame({width:1440,height:1000});
  try{
    await page.evaluate(async()=>{
      const {G,game}=window.VELSCOUR;G.settings.legacyNotifications=false;
      await game.newChar('ranger','Legacy Greed entry regression');
      Object.assign(G.char,{level:100,depth:200,deepest:200,endgameHighestUnlockedDepth:200,keys:3});
      G.char.cleared[100]=true;G.char.nextBiome='castle_velscour_floor_088';
      const {saveSettings}=await import(new URL('src/state.js',document.baseURI).href);saveSettings();
    });
    for(let i=0;i<RUNS.length;i++){
      const run=RUNS[i];
      if(i===2)await page.setViewportSize({width:1280,height:720});
      if(i===4)await page.evaluate(()=>{document.body.style.zoom='90%';});
      if(i===5)await page.evaluate(()=>{document.body.style.zoom='100%';});
      await page.evaluate(()=>window.VELSCOUR.game.confirmDungeon('campaign'));
      await page.waitForSelector('.floor-pick-go');
      await page.locator('.floor-pick-input').fill(String(run.depth));
      await page.locator('.greed-inline-range').evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},run.greed);
      const hit=await page.evaluate(async({scale,offset})=>{
        const {G}=window.VELSCOUR,button=document.querySelector('.floor-pick-go'),rect=button.getBoundingClientRect();
        const {createDefaultLayoutState}=await import(new URL('src/ui/ui-layout.mjs',document.baseURI).href);
        G.settings.uiLayouts ||= createDefaultLayoutState();
        const entry=G.settings.uiLayouts.profiles.default.layouts['legacy-notification'] ||= {};
        entry.x=Math.max(0,rect.left+offset)/innerWidth;entry.y=Math.max(0,rect.top+offset)/innerHeight;entry.scale=scale;entry.visible=true;
        const {saveSettings}=await import(new URL('src/state.js',document.baseURI).href);saveSettings();
        G.uiLayoutCustomizer.applyElement('legacy-notification');
        const x=rect.left+rect.width/2,y=rect.top+rect.height/2,top=document.elementFromPoint(x,y);
        const host=document.querySelector('#legacy-notification');
        return {x,y,buttonHit:top===button||top?.closest('.floor-pick-go')===button,visible:host.classList.contains('legacy-visible'),
          inert:host.inert,cardPointer:getComputedStyle(host.querySelector('.legacy-notification-card')).pointerEvents};
      },{scale:run.scale,offset:(i%2?8:-8)});
      assert.deepEqual({buttonHit:hit.buttonHit,visible:hit.visible,inert:hit.inert,cardPointer:hit.cardPointer},
        {buttonHit:true,visible:false,inert:true,cardPointer:'none'},`depth ${run.depth}, Greed ${run.greed}: hidden notice must not intercept the actual Enter button`);
      await page.mouse.click(hit.x,hit.y);
      await page.waitForFunction(({depth})=>{
        const {G}=window.VELSCOUR;
        return G.world?.kind==='dungeon'&&G.world.depth===depth&&!!G.world.endgameRun&&document.querySelector('#loading').classList.contains('hidden');
      },{depth:run.depth},{timeout:120000});
      const state=await page.evaluate(()=>({greed:window.VELSCOUR.G.char.greedLevel,affixes:window.VELSCOUR.G.char.dungeonAffixes||[]}));
      assert.equal(state.greed,run.greed,`the selected Greed level ${run.greed} is retained`);
      assert.equal(state.affixes.length,run.greed,`Greed ${run.greed} loads the displayed affix count`);
      console.log(`PASS: actual mouse entry at Depth ${run.depth}, Greed ${run.greed}, notification scale ${run.scale}%.`);
      await page.evaluate(()=>window.VELSCOUR.game.enterTown());
      await page.waitForFunction(()=>window.VELSCOUR.G.world?.kind==='town');
    }
    report(errors);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
