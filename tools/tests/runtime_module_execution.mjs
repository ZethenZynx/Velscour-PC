import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SEA_VARIANTS } from '../../src/data/seabattle.js';

const artifactRoot = path.resolve(process.argv[2] || '');
assert.ok(artifactRoot && path.isAbsolute(artifactRoot), 'pass the prepared Pages artifact directory');
const registryUrl = pathToFileURL(path.join(artifactRoot, 'src/gfx/seabattle3d.js')).href;
const [{ FLEET, RUNTIME_MODULE_URLS, SEA3D_CORE_MODULE_IDS, loadFleet, fleetReady, sea3dReady }, { GAME_BUILD_ID }, { importRuntimeModule }] = await Promise.all([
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

// Exercise the shipped Pirate Seas preparation path in Node: the real Three.js
// materials and module registry run, while texture pixels are stubbed to avoid a GPU.
const THREE = await import('three');
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'canvas');
    return { width: 1, height: 1, getContext: () => ({
      drawImage() {}, fillRect() {}, clearRect() {},
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      getImageData: (x, y, width = 1, height = 1) => ({ data: new Uint8ClampedArray(width * height * 4).fill(96) }),
      putImageData() {},
    }) };
  },
};
THREE.TextureLoader.prototype.loadAsync = async () => {
  const texture = new THREE.Texture({ width: 1, height: 1 });
  texture.repeat.set(1, 1);
  return texture;
};
await loadFleet(Object.keys(FLEET), { biomeId: 'pirate_seas', variantId: 'runtime-smoke', depth: 1, mode: 'campaign' });
assert.equal(sea3dReady(), true, 'the sea material initialization completed');
for (const kind of Object.keys(FLEET)) assert.equal(fleetReady(kind), true, `${kind} is ready after actual loadFleet preparation`);
console.log(`Production module execution passed: ${moduleIds.length} stamped modules evaluated and Pirate Seas loadFleet prepared every fleet kind.`);
