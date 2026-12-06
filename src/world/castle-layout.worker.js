import { A } from '../core/assets.js';
import { loadCastleLayoutMetadata } from '../gfx/castle.js';
import { loadCastle3DLayoutMetadata } from '../gfx/castle3dart.js';
import { loadDarkForestTreeMetadata } from '../gfx/darkforest.js';
import { preloadIsoFixMetadata } from '../gfx/isofix.js';
import { BIOME_BY_ID } from '../data/biomes.js';
import { generateCastle } from './castleworld.js';
import { assetUrl } from '../core/asset-url.js';

function stripRuntimeResources(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return typeof value === 'function' ? undefined : value;
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  if (seen.has(value)) return seen.get(value);
  const out = Array.isArray(value) ? [] : {};
  seen.set(value, out);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || key === 'img' || key === 'looks') continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || typeof descriptor.value === 'function') continue;
    const child = stripRuntimeResources(descriptor.value, seen);
    if (child !== undefined) out[key] = child;
  }
  return out;
}

function collectTransferableBuffers(value, seen = new WeakSet(), buffers = new Set()) {
  if (value == null || typeof value !== 'object' || seen.has(value)) return buffers;
  seen.add(value);
  if (ArrayBuffer.isView(value)) { if (value.buffer instanceof ArrayBuffer) buffers.add(value.buffer); return buffers; }
  if (value instanceof ArrayBuffer) { buffers.add(value); return buffers; }
  for (const key of Object.keys(value)) collectTransferableBuffers(value[key], seen, buffers);
  return buffers;
}

self.onmessage = async ({ data }) => {
  const started = performance.now();
  try {
    globalThis.__VELSCOUR_ASSET_BASE__ = data.assetBase;
    await Promise.all([loadCastleLayoutMetadata(), preloadIsoFixMetadata(), data.useDarkForestTrees ? loadDarkForestTreeMetadata() : null, loadCastle3DLayoutMetadata(data.variantId)]);
    const townResponse = await fetch(assetUrl('assets/tiles/town/town.json'));
    if (!townResponse.ok) throw new Error('Town object metadata missing for Castle layout generation.');
    A.town = { meta: await townResponse.json(), ground: null, objects: null };
    const gen = generateCastle(data.depth, BIOME_BY_ID.castle, data.seed, data.variantId);
    const looksSeed = gen._castleLooksSeed;
    const payload = stripRuntimeResources({ ...gen, looks: null, townTiles: null, _castleLooksSeed: undefined });
    self.postMessage({ ok: true, payload, looksSeed, elapsedMs: performance.now() - started }, [...collectTransferableBuffers(payload)]);
  } catch (error) {
    self.postMessage({ ok: false, error: String(error?.stack || error), elapsedMs: performance.now() - started });
  }
};
