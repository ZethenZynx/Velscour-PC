// Run: node tools/tests/hearthstone_browser.js [path-to-Edge-or-Chromium]
// Automated browser integration test for actual town transitions, return portal
// interaction, retained dungeon state, and cavern renderer ownership.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const browserPath = process.argv[2] || process.env.CHROMIUM_PATH || (process.platform === 'win32'
  ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : '/usr/bin/chromium');
assert.ok(fs.existsSync(browserPath), `Browser executable not found: ${browserPath}`);
const mime = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.webp':'image/webp', '.mp3':'audio/mpeg' };
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end('Not found');
  response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});

let edge, socket, commandId = 0;
const replies = new Map(), errors = [];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'velscour-hearth-browser-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  const id = ++commandId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { replies.delete(id); reject(new Error(`Timed out waiting for ${method}`)); }, 20000);
    replies.set(id, (message) => { clearTimeout(timer); message.error ? reject(new Error(message.error.message)) : resolve(message.result); });
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.result?.description || result.exceptionDetails.exception?.description || 'Browser expression failed');
  return result.result?.value;
}
async function waitFor(expression, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { if (await evaluate(expression)) return; } catch (_) { /* app or promise is still loading */ }
    await sleep(250);
  }
  throw new Error(`Browser condition timed out: ${expression}`);
}

(async () => {
  try {
    await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', (error) => error ? reject(error) : resolve()));
    edge = spawn(browserPath, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--enable-webgl', '--ignore-gpu-blocklist',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--remote-allow-origins=*', '--remote-debugging-port=0',
      `--user-data-dir=${profile}`, 'about:blank'], { stdio:'ignore' });
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let attempt = 0; attempt < 150 && !fs.existsSync(portFile); attempt++) await sleep(100);
    assert.ok(fs.existsSync(portFile), 'Headless browser did not start');
    const port = Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method:'PUT' })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once:true }); socket.addEventListener('error', reject, { once:true }); });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && replies.has(message.id)) replies.get(message.id)(message);
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args?.map((arg) => arg.value || arg.description).join(' '));
    });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source:`window.VELSCOUR_TEST_MENU=true;window.__hearthErrors=[];addEventListener('error',e=>__hearthErrors.push(String(e.error?.stack||e.message)));addEventListener('unhandledrejection',e=>__hearthErrors.push(String(e.reason?.stack||e.reason)));` });
    await send('Page.navigate', { url:`http://127.0.0.1:${server.address().port}/index.html` });
    await waitFor("window.VELSCOUR && document.querySelector('#loading').classList.contains('hidden')", 45000);
    await evaluate('window.gc?.()'); await sleep(300);
    const heapBefore = await evaluate('performance.memory?.usedJSHeapSize ?? null');
    const keepResources = await evaluate(`(async()=>{
      const {game}=window.VELSCOUR;
      const art=await import('/src/gfx/keepart.js');
      const baked=await import('/src/gfx/castle3dart.js');
      art.releaseKeepArt();baked.releaseCastle3D();
      const world={kind:'dungeon',keep:true,map:{c3struct:new Uint8Array(1)},creatures:[],keepFolk:{heroes:[]}};
      await game.prepareWorldForHearthReturn(world);
      return {keepArt:!!art.keepArt(),keepBake:baked.castle3dState()?.dir===art.KEEP_DIR};
    })()`);
    assert.deepEqual(keepResources,{keepArt:true,keepBake:true},
      `Hearthstone restores released Tessariel Keep rendering assets: ${JSON.stringify(keepResources)}`);
    console.log('PASS Tessariel Keep render resource restoration');
    const bakedResources = await evaluate(`(async()=>{
      const {game}=window.VELSCOUR;
      const baked=await import('/src/gfx/castle3dart.js');
      const {CASTLE_VARIANTS}=await import('/src/data/castles.js');
      const castleId=CASTLE_VARIANTS[0].id;
      baked.releaseCastle3D();
      await game.prepareWorldForHearthReturn({kind:'dungeon',map:{castleVariant:castleId},creatures:[]});
      const castle=baked.castle3dState(0)?.dir;
      baked.releaseCastle3D();
      await game.prepareWorldForHearthReturn({kind:'dungeon',map:{sky:true},creatures:[]});
      return {castleLoaded:!!castle,skyLoaded:baked.castle3dState()?.dir==='assets/tiles/skyship/'};
    })()`);
    assert.deepEqual(bakedResources,{castleLoaded:true,skyLoaded:true},
      `Hearthstone restores Castle and Sky Lanes baked render resources: ${JSON.stringify(bakedResources)}`);
    console.log('PASS Castle and Sky Lanes render resource restoration');
    const transitionSamples = [];

    const townCases = process.env.HEARTH_ACTS
      ? process.env.HEARTH_ACTS.split(',').map(Number).map((act) => [act,({1:'town',2:'act2_town',3:'bellmourn',4:'act4_town'})[act]])
      : [[1,'town'],[2,'act2_town'],[3,'bellmourn'],[4,'act4_town']];
    for (const [act, townId] of townCases) {
      const townStart = Date.now();
      const setup = await evaluate(`(async()=>{
        const {G,game}=window.VELSCOUR; const {BIOME_BY_ID}=await import('/src/data/biomes.js');
        if(!G.char) await game.newChar('ranger','HearthBrowserAct${act}');
        const c=G.char; c.deepest=((${act}-1)*25); c.depth=17; c.cleared=[];
        c.lastTown='act${act}'; c.visitedAct2Town=${act}>=2; c.visitedAct3Town=${act}>=3; c.visitedAct4Town=${act}>=4; c.hearth=1;
        G.caveVariant=0;
        await game.teleportToBiome(BIOME_BY_ID.depths_edge,{depthOverride:17,ignoreLevelGate:true});
        const w=G.world; const {caveScene}=await import('/src/gfx/cave3d.js');
        if(!w?.cave?.cv || caveScene()?.cv!==w.cave.cv) throw new Error('Cavern world or its owned renderer did not initialize.');
        const testState={marker:'hearth-state-sentinel-${act}'}; w._hearthTestState=testState;
        const enemy=w.creatures.find(m=>m!==G.player&&!m.summon&&!m.dead)||null;
        if(enemy) enemy.hp=Math.max(1,enemy.hp-1);
        const expected={world:w,map:w.map,cave:w.cave,scene:caveScene(),testState,lootArray:w.loot,lootBefore:[...(w.loot||[])],enemy,enemyHp:enemy?.hp,x:G.player.x,y:G.player.y,depth:c.depth};
        window.__hearthExpected=expected;
        const {useHearth,hearthTick}=await import('/src/game/hearth.js');
        if(!useHearth()) throw new Error('Hearthstone was not ready.'); hearthTick(1.7);
        return {depth:expected.depth,duplicateRejected:!useHearth()};
      })()`);
      assert.equal(setup.duplicateRejected,true,`Act ${act} rejects another Hearthstone activation during town loading`);
      try {
        await waitFor(`(()=>{const {G}=window.VELSCOUR;return G.world?.kind==='town'&&(G.world.townId||G.world.biome?.id)==='${townId}'&&G.world.portals?.some(p=>p.hearth)&&document.querySelector('#loading').classList.contains('hidden')})()`);
      } catch (error) {
        console.error('Town setup state:', JSON.stringify(await evaluate(`(async()=>{const {G}=window.VELSCOUR;const {getActiveHearth}=await import('/src/game/hearth.js');return {kind:G.world?.kind,townId:G.world?.townId,biome:G.world?.biome?.id,depth:G.char?.depth,loading:document.querySelector('#loading')?.className,portalCount:G.world?.portals?.filter(p=>p.hearth).length,active:!!getActiveHearth(),diagnostics:window.__hearthErrors}})()`)));
        throw error;
      }
      transitionSamples.push({act,phase:'town-entry',elapsedMs:Date.now()-townStart});
      const setupState = await evaluate(`(()=>{const {G}=window.VELSCOUR;const p=G.world.portals.find(q=>q.hearth);return {portalCount:G.world.portals.filter(q=>q.hearth).length,walkable:G.world.map.walkable(p.x,p.y),characterDepth:G.char.depth}})()`);
      assert.equal(setupState.portalCount,1,`Act ${act} creates exactly one return portal`);
      assert.equal(setupState.walkable,true,`Act ${act} portal is on walkable town ground`);
      assert.equal(setupState.characterDepth,17,`Act ${act} Hearthstone town visit preserves the selected depth`);
      if (act === 2) {
        const rehomed = await evaluate(`(async()=>{const {G,game}=window.VELSCOUR;const oldTown=G.world;G.char.visitedAct3Town=true;await game.enterAct3Town();const {hearthTick,getActiveHearth}=await import('/src/game/hearth.js');hearthTick(1/60);const h=getActiveHearth(),p=G.world.portals.find(q=>q.hearth);return {townId:G.world.townId,count:G.world.portals.filter(q=>q.hearth).length,walkable:!!p&&G.world.map.walkable(p.x,p.y),moved:h?.townWorld===G.world,oldTownPortalRemoved:!oldTown.portals.some(q=>q.hearth)}})()`);
        assert.deepEqual(rehomed,{townId:'bellmourn',count:1,walkable:true,moved:true,oldTownPortalRemoved:true},
          `an active Hearthstone portal follows a town-to-town transition: ${JSON.stringify(rehomed)}`);
      }

      const returnStart = Date.now();
      await evaluate(`(()=>{const p=window.VELSCOUR.G.world.portals.find(q=>q.hearth);if(!p)throw new Error('Return portal missing');p.use()})()`);
      await waitFor("window.VELSCOUR.G.world?.kind==='dungeon'&&!window.VELSCOUR.G.hearthSuspendedWorld&&!window.VELSCOUR.G.world.portals.some(p=>p.hearth)&&document.querySelector('#loading').classList.contains('hidden')");
      transitionSamples.push({act,phase:'dungeon-return',elapsedMs:Date.now()-returnStart});
      const resumed = await evaluate(`(async()=>{const {G,game}=window.VELSCOUR;const {caveScene}=await import('/src/gfx/cave3d.js');const e=window.__hearthExpected;game.render();return {
        sameWorld:G.world===e.world,sameMap:G.world.map===e.map,sameCave:G.world.cave===e.cave,rendererMatches:caveScene()?.cv===G.world.cave.cv,
        atDeparture:Math.abs(G.player.x-e.x)<.001&&Math.abs(G.player.y-e.y)<.001,depth:G.char.depth,
        stateKept:G.world._hearthTestState===e.testState,lootKept:G.world.loot===e.lootArray&&e.lootBefore.length===G.world.loot.length&&e.lootBefore.every((loot,i)=>G.world.loot[i]===loot),
        enemyKept:!e.enemy||G.world.creatures.includes(e.enemy),enemyHpKept:!e.enemy||e.enemy.hp===e.enemyHp,
        portalRemoved:!G.world.portals.some(p=>p.hearth)&&!G.hearthSuspendedWorld,
        remainingHearthPortals:G.world.portals.filter(p=>p.hearth).length,suspendedWorldCleared:!G.hearthSuspendedWorld
      }})()`);
      for (const [key, value] of Object.entries({sameWorld:true,sameMap:true,sameCave:true,rendererMatches:true,atDeparture:true,depth:17,stateKept:true,lootKept:true,enemyKept:true,enemyHpKept:true,portalRemoved:true})) {
        assert.equal(resumed[key], value, `Act ${act} return preserves ${key}: ${JSON.stringify(resumed)}`);
      }
      console.log(`PASS Act ${act} (${townId})`, JSON.stringify({ ...setupState, ...resumed }));
      if (act === 2) {
        const repeatTownStart = Date.now();
        await evaluate(`(async()=>{const {G}=window.VELSCOUR;const {useHearth,hearthTick}=await import('/src/game/hearth.js');G.char.hearth=1;if(!useHearth())throw new Error('Second Hearthstone activation failed');hearthTick(1.7)})()`);
        await waitFor(`(()=>{const {G}=window.VELSCOUR;return G.world?.kind==='town'&&G.world.townId==='bellmourn'&&G.world.portals?.some(p=>p.hearth)&&document.querySelector('#loading').classList.contains('hidden')})()`);
        transitionSamples.push({act,phase:'repeat-town-entry',elapsedMs:Date.now()-repeatTownStart});
        const sameDestination = await evaluate(`(async()=>{const {getActiveHearth}=await import('/src/game/hearth.js');return getActiveHearth()?.dungeonWorld===window.__hearthExpected.world})()`);
        assert.equal(sameDestination,true,'a repeated town visit keeps the latest portal attached to the same active dungeon instance');
        const repeatReturnStart = Date.now();
        await evaluate(`(()=>window.VELSCOUR.G.world.portals.find(p=>p.hearth).use())()`);
        await waitFor("window.VELSCOUR.G.world?.kind==='dungeon'&&!window.VELSCOUR.G.hearthSuspendedWorld&&!window.VELSCOUR.G.world.portals.some(p=>p.hearth)&&document.querySelector('#loading').classList.contains('hidden')");
        transitionSamples.push({act,phase:'repeat-dungeon-return',elapsedMs:Date.now()-repeatReturnStart});
        const repeated = await evaluate(`(()=>{const {G}=window.VELSCOUR;const e=window.__hearthExpected;return G.world===e.world&&G.world._hearthTestState===e.testState&&G.world.loot===e.lootArray&&G.player.x===e.x&&G.player.y===e.y})()`);
        assert.equal(repeated,true,'a second town visit returns to the same dungeon position without replacing state');
        console.log('PASS repeated Act II Hearthstone visit');
      }
    }
    await evaluate('window.gc?.()'); await sleep(300);
    const repeatedHeapBefore = await evaluate('performance.memory?.usedJSHeapSize ?? null');
    const soakSamples = [];
    for (let cycle = 1; cycle <= 3; cycle++) {
      const townStart=Date.now();
      await evaluate(`(async()=>{const {G}=window.VELSCOUR;const {useHearth,hearthTick}=await import('/src/game/hearth.js');G.char.hearth=1;if(!useHearth())throw new Error('Soak activation failed');hearthTick(1.7)})()`);
      await waitFor("(()=>{const {G}=window.VELSCOUR;return G.world?.kind==='town'&&G.world.townId==='act4_town'&&G.world.portals?.some(p=>p.hearth)&&document.querySelector('#loading').classList.contains('hidden')})()");
      const townMs=Date.now()-townStart, returnStart=Date.now();
      await evaluate('window.VELSCOUR.G.world.portals.find(p=>p.hearth).use()');
      await waitFor("window.VELSCOUR.G.world?.kind==='dungeon'&&!window.VELSCOUR.G.hearthSuspendedWorld&&!window.VELSCOUR.G.world.portals.some(p=>p.hearth)&&document.querySelector('#loading').classList.contains('hidden')");
      const same=await evaluate('window.VELSCOUR.G.world===window.__hearthExpected.world');
      assert.equal(same,true,`repeated transition soak ${cycle} retains the original dungeon instance`);
      soakSamples.push({cycle,townEntryMs:townMs,dungeonReturnMs:Date.now()-returnStart});
    }
    await evaluate('window.gc?.()'); await sleep(300);
    const repeatedHeapAfter = await evaluate('performance.memory?.usedJSHeapSize ?? null');
    if (Number.isFinite(repeatedHeapBefore) && Number.isFinite(repeatedHeapAfter)) {
      assert.ok(repeatedHeapAfter-repeatedHeapBefore<32*1024*1024,
        `three warmed Hearthstone cycles should not retain more than 32 MiB JS heap (${repeatedHeapBefore} -> ${repeatedHeapAfter})`);
    }
    const pageErrors = await evaluate('window.__hearthErrors');
    assert.deepEqual(pageErrors, [], 'no uncaught browser exceptions during Hearthstone town/return cycles');
    assert.equal(errors.length,0,`no browser console/runtime errors: ${errors.slice(0,5).join(' | ')}`);
    await evaluate('window.gc?.()'); await sleep(300);
    const heapAfter = await evaluate('performance.memory?.usedJSHeapSize ?? null');
    console.log('PASS: four real town transitions, portal interactions, preserved dungeon instance/state, and cavern renderer ownership.',
      JSON.stringify({transitionSamples,soakSamples,heapBeforeBytes:heapBefore,heapAfterBytes:heapAfter,
        repeatedHeapBeforeBytes:repeatedHeapBefore,repeatedHeapAfterBytes:repeatedHeapAfter}));
  } catch (error) {
    console.error(error.stack || error); process.exitCode=1;
  } finally {
    socket?.close();
    if (edge && edge.exitCode === null) { const exited=new Promise((resolve)=>edge.once('exit',resolve)); edge.kill(); await Promise.race([exited,sleep(3000)]); }
    await new Promise((resolve)=>server.close(resolve));
    try { fs.rmSync(profile,{recursive:true,force:true}); } catch (_) { /* browser may still be releasing its profile */ }
  }
})();
