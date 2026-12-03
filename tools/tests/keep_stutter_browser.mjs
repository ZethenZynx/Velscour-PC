// Headless Edge regression: real game startup, Keep town simulation, movement,
// NPC interaction, quest events, unchanged UI refreshes, saves, and unified timing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const browserPath = process.argv[2] || process.env.CHROMIUM_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
assert.ok(fs.existsSync(browserPath), `Edge executable not found: ${browserPath}`);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end('Not found');
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
let edge, socket, seq = 0;
const pending = new Map(), profile = fs.mkdtempSync(path.join(os.tmpdir(), 'velscour-keep-profile-'));
const browserErrors = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  const id = ++seq; socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => { const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 45000); pending.set(id, (m) => { clearTimeout(timer); m.error ? reject(new Error(m.error.message)) : resolve(m.result); }); });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'Browser evaluation failed');
  return r.result?.value;
}
async function waitFor(expression) {
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline) { try { if (await evaluate(expression)) return; } catch { /* wait for the module graph */ } await sleep(200); }
  throw new Error(`Timed out waiting for ${expression}`);
}
async function sampleFrames(milliseconds) {
  return evaluate(`new Promise(resolve=>{const a=[],start=performance.now();let last=0;function f(t){if(last)a.push(t-last);last=t;if(t-start<${milliseconds})requestAnimationFrame(f);else{a.sort((x,y)=>x-y);const q=p=>a[Math.min(a.length-1,Math.floor((a.length-1)*p))]||0;resolve({frames:a.length,p50:+q(.5).toFixed(2),p95:+q(.95).toFixed(2),p99:+q(.99).toFixed(2),max:+q(1).toFixed(2)})}}requestAnimationFrame(f)})`);
}

try {
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', (e) => e ? reject(e) : resolve()));
  edge = spawn(browserPath, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-allow-origins=*', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const active = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120 && !fs.existsSync(active); i++) await sleep(100);
  assert.ok(fs.existsSync(active), 'headless Edge started');
  const port = Number(fs.readFileSync(active, 'utf8').split(/\r?\n/)[0]);
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  socket.addEventListener('message', (event) => { const m = JSON.parse(event.data); if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') browserErrors.push(m.params.args?.map((a) => a.value || a.description || '').join(' ')); if (m.id && pending.has(m.id)) pending.get(m.id)(m); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__keepErrors=[];addEventListener('error',e=>__keepErrors.push(String(e.error?.stack||e.message)));addEventListener('unhandledrejection',e=>__keepErrors.push(String(e.reason?.stack||e.reason)));" });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html` });
  await waitFor("window.VELSCOUR&&document.querySelector('#loading').classList.contains('hidden')");
  const startup = await evaluate(`(async()=>{const {game}=await import('/src/game/game.js'),S=await import('/src/game/save.js');const c=S.newCharData('paladin','KeepPerfTest');c.level=100;c.deepest=75;c.visitedAct4Town=true;c.lastTown='act4';game.startChar(c,false);await new Promise(resolve=>setTimeout(resolve,10000));const {G}=window.VELSCOUR;return {character:G.char?.name,act4:G.char?.visitedAct4Town,lastTown:G.char?.lastTown,world:G.world?.kind,keep:G.world?.keep===true,keepFolk:!!G.world?.keepFolk}})()`);
  assert.equal(startup.keep, true, `test character reached Tessariel's Keep: ${JSON.stringify({ startup, browserErrors })}`);
  const setup = await evaluate(`(async()=>{const {G}=window.VELSCOUR;const D=await import('/src/core/developer-diagnostics.js');G.settings.developerMode=true;const started=D.startUnifiedDiagnosticRecording();return {started,npcs:G.world.npcs.length,companions:G.world.keepFolk.heroes.length,folk:G.world.keepFolk.agents.length}})()`);
  assert.equal(setup.started, true, 'existing unified diagnostic recording starts in the isolated test session');
  const idle = await sampleFrames(2200);
  const actions = await evaluate(`(async()=>{const {G}=window.VELSCOUR;G.ui.keep.open('sagas');const body=G.ui.panels.get('keep').body;let before=performance.now();for(let i=0;i<100;i++)G.ui.refresh();const unchangedRefreshMs=performance.now()-before;before=performance.now();for(let i=0;i<20;i++){body.dataset.keepRenderKey='forced-baseline-'+i;G.ui.refresh()}const forcedRebuildMs=performance.now()-before;const npc=G.world.npcs.find(n=>n.keepCastellan),npcAvailable=!!npc?.use;return {unchangedRefreshMs:+unchangedRefreshMs.toFixed(2),forcedRebuildMs:+forcedRebuildMs.toFixed(2),npcAvailable}})()`);
  const activeUiFrames = await sampleFrames(1600);
  const npcAction = await evaluate(`(()=>{const {G}=window.VELSCOUR;const npc=G.world.npcs.find(n=>n.keepCastellan);if(!npc?.use)return false;npc.use();return true})()`);
  const npcInteractionFrames = await sampleFrames(1200);
  const closeDurationMs = await evaluate(`(()=>{const {G}=window.VELSCOUR,t=performance.now();G.ui.closeAll();return +(performance.now()-t).toFixed(2)})()`);
  const panelClosedFrames = await sampleFrames(1200);
  const movementStarted = await evaluate(`(()=>{const {G}=window.VELSCOUR,p=G.player,target=G.world.map.randomNear(p.x,p.y,4);if(!target)return false;p.moveTarget=target;return true})()`);
  const movementFrames = await sampleFrames(1200);
  await evaluate(`(()=>{window.VELSCOUR.G.player.moveTarget=null})()`);
  const questAction = await evaluate(`(async()=>{const {G}=window.VELSCOUR,{keepEvent,checkProgress}=await import('/src/game/keep.js');const closedBefore=G.ui.isOpen('keep');keepEvent('kill',1);const backgroundProgress=G.char.keep.st.kill||0;for(let i=0;i<8;i++)keepEvent('clear',1);G.char.kills+=1000;checkProgress(G.char,'kills');G.ui.keep.open('deeds');return {closedBefore,backgroundProgress,questText:document.querySelector('.kp-page')?.textContent?.slice(0,150)||''}})()`);
  const questCompletionFrames = await sampleFrames(1200);
  const saveDurationMs = await evaluate(`(()=>{const {G}=window.VELSCOUR,t=performance.now();G.game.autosave();return +(performance.now()-t).toFixed(2)})()`);
  const report = await evaluate(`(async()=>{const D=await import('/src/core/developer-diagnostics.js');const {stopUnifiedDiagnosticRecording,unifiedDiagnosticReport}=D;stopUnifiedDiagnosticRecording('keep-stutter-automated-test');const r=unifiedDiagnosticReport().sections.performance;return {keep:r.tessarielsKeepPerformance,framePacing:r.framePacing.frameTimeMs,keepAI:{director:r.completeSessionStatistics.timingMs.keepDirectorUpdateMs,companions:r.completeSessionStatistics.timingMs.keepCompanionUpdateMs,folk:r.completeSessionStatistics.timingMs.keepFolkUpdateMs,lighting:r.completeSessionStatistics.timingMs.keepLightingUpdateMs},gc:r.garbageCollection,longTasks:r.longTasks.observedCount,external:Object.keys(r.externalTimingSummary).filter(k=>k.startsWith('keep.')||k==='save.autosave').map(k=>[k,r.externalTimingSummary[k]])}})()`);
  const errors = await evaluate('window.__keepErrors');
  assert.deepEqual(errors, [], `no uncaught browser errors: ${JSON.stringify(errors)}`);
  assert.ok(report.external.some(([name]) => name === 'keep.progress.evaluate'), 'quest evaluation timing was recorded');
  assert.ok(report.external.some(([name]) => name === 'keep.ui.render'), 'Keep DOM build timing was recorded');
  assert.ok(report.external.some(([name]) => name === 'keep.ui.refresh.skipped'), 'unchanged global refreshes skipped DOM rebuilding');
  assert.ok(report.external.some(([name]) => name === 'save.autosave'), 'save frequency and duration were recorded');
  assert.equal(questAction.closedBefore, false, 'quest progression runs while the Keep UI is closed');
  assert.ok(questAction.backgroundProgress > 0, 'background progression advanced without opening the Keep panel');
  console.log(JSON.stringify({ environment: 'headless Edge / local source / software-rendered browser; not a user-GPU benchmark', setup, idle, actions: { ...actions, npcAction, closeDurationMs, movementStarted, quest: questAction, saveDurationMs }, frameIntervals: { idlePanelClosed: idle, keepPanelOpen: activeUiFrames, npcInteraction: npcInteractionFrames, afterPanelClose: panelClosedFrames, movement: movementFrames, questCompletion: questCompletionFrames }, report }, null, 2));
} finally {
  socket?.close();
  if (edge && edge.exitCode === null) { const exited = new Promise((resolve) => edge.once('exit', resolve)); edge.kill(); await Promise.race([exited, sleep(2500)]); }
  await new Promise((resolve) => server.close(resolve));
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* temporary profile cleanup */ }
}
