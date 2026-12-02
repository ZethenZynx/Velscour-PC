import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SEA_VARIANTS } from '../../src/data/seabattle.js';

const artifactRoot = path.resolve(process.argv[2] || '');
assert.ok(artifactRoot && path.isAbsolute(artifactRoot), 'pass the prepared Pages artifact directory');
const registryUrl = pathToFileURL(path.join(artifactRoot, 'src/gfx/seabattle3d.js')).href;
const [{ FLEET, RUNTIME_MODULE_URLS, SEA3D_CORE_MODULE_IDS }, { GAME_BUILD_ID }, { importRuntimeModule }] = await Promise.all([
  import(registryUrl), import(pathToFileURL(path.join(artifactRoot, 'src/data/build-version.js')).href),
  import(pathToFileURL(path.join(artifactRoot, 'src/gfx/runtime-module-loader.mjs')).href),
]);
assert.match(GAME_BUILD_ID, /^pages-[a-f0-9]{40}$/, 'artifact registry and manifest are build stamped');
assert.equal(SEA_VARIANTS.length, 11, 'all Pirate Seas variants remain registered');
for (const variant of SEA_VARIANTS) for (const kind of variant.fleet || []) {
  assert.ok(FLEET[kind], `${variant.id} has a registered ${kind} fleet entry`);
}

const moduleIds = [...new Set([...SEA3D_CORE_MODULE_IDS, ...Object.values(FLEET).map(([id]) => id)])];
const namespaces = new Map();
for (const moduleId of moduleIds) {
  const url = RUNTIME_MODULE_URLS[moduleId];
  assert.equal(typeof url, 'string', `${moduleId} has a nonempty registry path`);
  assert.ok(url.trim() && !/undefined|null/i.test(url), `${moduleId} path is not undefined or null`);
  assert.match(url, new RegExp(`\\?v=${GAME_BUILD_ID}$`), `${moduleId} keeps the Pages cache stamp`);
  const module = await importRuntimeModule({ moduleId, url, baseUrl: registryUrl, buildId: GAME_BUILD_ID,
    context: { biomeId: 'pirate_seas', variantId: 'smoke-test' }, fetchImpl: null });
  assert.ok(Object.keys(module).length, `${moduleId} dynamically imports and evaluates`);
  namespaces.set(moduleId, module);
}

assert.equal(typeof namespaces.get('sea3d')?.buildSea, 'function', 'sea3d exports its runtime sea builder');
assert.equal(typeof namespaces.get('seaship3d')?.seaMaterials, 'function', 'seaship3d exports shared fleet materials');
for (const [kind, [moduleId, builder]] of Object.entries(FLEET)) {
  assert.equal(typeof namespaces.get(moduleId)?.[builder], 'function', `${kind} resolves to ${moduleId}.${builder}`);
}
console.log(`Production module execution passed: ${moduleIds.length} stamped runtime modules evaluated, all fleet builders resolved.`);
