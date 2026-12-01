// Actual mouse-entry smoke checks for Campaign and Unbound Exploration after
// the Legacy notification hitbox change. No entry method or button callback is bypassed.
const assert=require('node:assert/strict');
const {openGame,report}=require('./harness');

async function clickButton(page,selector){
  const rect=await page.locator(selector).boundingBox();
  assert.ok(rect,`${selector} is visible`);
  await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
}

(async()=>{
  const {browser,page,errors}=await openGame({width:1360,height:820});
  try{
    await page.evaluate(async()=>{
      const {G,game}=window.VELSCOUR;await game.newChar('ranger','Legacy modes regression');
      Object.assign(G.char,{level:100,depth:200,deepest:200,endgameHighestUnlockedDepth:200,keys:1});
      G.char.cleared[100]=true;G.char.unboundExploration={depth:1,currentFloor:1,deepest:2,cleared:{}};
    });

    await page.evaluate(()=>window.VELSCOUR.game.confirmDungeon('campaign'));
    await page.waitForSelector('.floor-pick-go');
    await page.locator('.floor-pick-input').fill('1');
    assert.match(await page.locator('.floor-pick-go').textContent(),/Enter Depth 1/);
    await clickButton(page,'.floor-pick-go');
    await page.waitForFunction(()=>window.VELSCOUR.G.world?.kind==='dungeon'&&window.VELSCOUR.G.world.depth===1&&document.querySelector('#loading').classList.contains('hidden'),null,{timeout:120000});
    console.log('PASS: the Campaign entry button receives a real mouse click and enters Depth 1.');
    await page.evaluate(()=>window.VELSCOUR.game.enterTown());
    await page.waitForFunction(()=>window.VELSCOUR.G.world?.kind==='town');

    await page.evaluate(()=>window.VELSCOUR.game.confirmDungeon('unbound'));
    await page.waitForSelector('.floor-pick-go');
    await page.waitForFunction(()=>document.querySelector('.floor-pick-go')?.textContent.includes('Enter Unbound Floor 1'));
    await clickButton(page,'.floor-pick-go');
    await page.waitForFunction(()=>window.VELSCOUR.G.world?.unboundExploration?.floor===1&&document.querySelector('#loading').classList.contains('hidden'),null,{timeout:120000});
    assert.equal(await page.evaluate(()=>window.VELSCOUR.G.char.keys),0,'the normal Unbound key rule still applies');
    console.log('PASS: the Unbound Exploration entry button receives a real mouse click and enters Floor 1.');
    report(errors);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
