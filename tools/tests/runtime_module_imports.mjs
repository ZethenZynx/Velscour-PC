import assert from 'node:assert/strict';
import { importRuntimeModule } from '../../src/gfx/runtime-module-loader.mjs';
import { FLEET, RUNTIME_MODULE_URLS, SEA3D_CORE_MODULE_IDS, runtimeModuleUrl } from '../../src/gfx/seabattle3d.js';
import { SEA_VARIANTS } from '../../src/data/seabattle.js';

assert.equal(SEA_VARIANTS.length, 11, 'all registered Pirate Seas variants remain present');
for (const variant of SEA_VARIANTS) for (const kind of variant.fleet || []) {
  assert.ok(FLEET[kind], `${variant.id} uses the registered ${kind} fleet entry`);
}
for (const moduleId of [...SEA3D_CORE_MODULE_IDS, ...new Set(Object.values(FLEET).map(([id]) => id))]) {
  assert.equal(typeof runtimeModuleUrl(moduleId), 'string', `${moduleId} has a registered runtime URL`);
  assert.match(runtimeModuleUrl(moduleId), /^\.\.\/\.\.\/tools\/[\w.-]+\.js$/, `${moduleId} resolves to a relative production file path`);
}
assert.equal(runtimeModuleUrl('sea3d'), '../../tools/sea3d.js');
assert.equal(runtimeModuleUrl('seaship3d'), '../../tools/seaship3d.js');
assert.equal(RUNTIME_MODULE_URLS.sea3d, '../../tools/sea3d.js');
assert.equal(RUNTIME_MODULE_URLS.seaship3d, '../../tools/seaship3d.js');

const baseUrl = 'https://zethenzynx.github.io/Velscour-PC/src/gfx/seabattle3d.js?v=pages-' + 'a'.repeat(40);
const events = [];
const event = (...args) => events.push(args);
const response = (status, contentType = 'text/javascript') => ({ status, headers: { get: () => contentType }, body: { cancel: async () => {} } });

let attempts = [];
const recovered = await importRuntimeModule({
  moduleId: 'seaship3d_brig', url: '../../tools/seaship3d_brig.js?v=pages-' + 'a'.repeat(40), baseUrl,
  buildId: 'pages-' + 'a'.repeat(40), context: { biomeId: 'pirate_seas', variantId: 'black_tide' },
  importModule: async (url) => { attempts.push(url); if (attempts.length === 1) throw new TypeError('transient network failure'); return { buildBrig() {} }; },
  fetchImpl: async () => response(503), recordEvent: event,
});
assert.equal(typeof recovered.buildBrig, 'function');
assert.equal(attempts.length, 2, 'a transient module load receives one bounded retry');
assert.match(attempts[0], /\?v=pages-[a-f0-9]{40}$/);
assert.match(attempts[1], /\?v=pages-[a-f0-9]{40}&_runtime_retry=1$/);
assert.equal(events.at(-1)[0], 'runtime-module-import-recovered');
assert.equal(events.at(-1)[1].variantId, 'black_tide');

attempts = [];
await assert.rejects(importRuntimeModule({
  moduleId: 'seaship3d_brig', url: '../../tools/seaship3d_brig.js?v=pages-' + 'b'.repeat(40), baseUrl,
  buildId: 'pages-' + 'b'.repeat(40), context: { biomeId: 'pirate_seas', depth: 187 },
  importModule: async (url) => { attempts.push(url); throw new TypeError('module unavailable'); },
  fetchImpl: async () => response(404, 'text/html'), recordEvent: event,
}), (error) => {
  assert.equal(error.dungeonEntryContext.stage, 'runtime-module-import');
  assert.equal(error.dungeonEntryContext.moduleId, 'seaship3d_brig');
  assert.equal(error.dungeonEntryContext.httpStatus, 404);
  assert.equal(error.dungeonEntryContext.contentType, 'text/html');
  assert.equal(error.dungeonEntryContext.attempts, 1);
  assert.match(error.message, /HTTP 404/);
  return true;
});
assert.equal(attempts.length, 1, 'missing modules are not retried indefinitely or needlessly');
assert.equal(events.at(-1)[0], 'runtime-module-import-failed');
assert.equal(events.at(-1)[1].buildId, 'pages-' + 'b'.repeat(40));

attempts = [];
let fetchCalls = 0;
await assert.rejects(importRuntimeModule({
  moduleId: 'sea3d', url: undefined, baseUrl,
  buildId: 'pages-' + 'c'.repeat(40),
  importModule: async (url) => { attempts.push(url); },
  fetchImpl: async () => { fetchCalls++; return response(404, 'text/html'); }, recordEvent: event,
}), (error) => {
  assert.equal(error.dungeonEntryContext.stage, 'runtime-module-registry');
  assert.equal(error.dungeonEntryContext.moduleId, 'sea3d');
  assert.equal(error.dungeonEntryContext.attempts, 0);
  return true;
});
assert.equal(attempts.length, 0, 'undefined registry paths are rejected before import()');
assert.equal(fetchCalls, 0, 'invalid registry paths do not make a request');
assert.equal(events.at(-1)[0], 'runtime-module-resolution-failed');

await assert.rejects(importRuntimeModule({
  moduleId: 'sea3d', url: '../../src/gfx/undefined', baseUrl,
  importModule: async (url) => { attempts.push(url); },
  fetchImpl: async () => { fetchCalls++; return response(404, 'text/html'); }, recordEvent: event,
}), (error) => error.dungeonEntryContext.stage === 'runtime-module-registry');
assert.equal(attempts.length, 0, 'a path resolving to /undefined is rejected before import()');
assert.equal(fetchCalls, 0, 'undefined filenames never reach the network');

attempts = [];
await assert.rejects(importRuntimeModule({
  moduleId: 'seaship3d_brig', url: '../../tools/seaship3d_brig.js', baseUrl,
  buildId: 'local-dev', importModule: async (url) => { attempts.push(url); throw new SyntaxError('parse error'); },
  fetchImpl: async () => response(200), recordEvent: event,
}), (error) => error.dungeonEntryContext.attempts === 2);
assert.equal(attempts.length, 2, 'a potentially stale successful response gets at most one cache-busted retry');
console.log('Runtime module retry bounds, URL resolution, HTTP diagnostics, build identity, and entry context passed.');
