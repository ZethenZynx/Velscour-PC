import { RNG } from '../core/util.js';
import { BIOME_BY_ID } from '../data/biomes.js';
import { CASTLE_VARIANTS } from '../data/castles.js';
import { rollLooks } from '../data/bestiary.js';
import { TileMap } from './map.js';
import { castleLayoutTownTiles } from './castleworld.js';
import { castleObject, castleTent, castleScaled, castleFlipped, castleRampartTops } from '../gfx/castle.js';
import { castleSpan, castlePanel } from '../gfx/castlewalls.js';
import { castle3dState, roofStrip } from '../gfx/castle3dart.js';
import { darkForestTree, darkForestTreesReady } from '../gfx/darkforest.js';
import { townObject } from './town.js';

function hydrate(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  if (seen.has(value)) return seen.get(value);
  if (value.workerArt) {
    const descriptor = value;
    let sprite;
    switch (descriptor.workerArt) {
      case 'castle': {
        const base = descriptor.category === 'tent'
          ? castleTent(descriptor.variant)
          : castleObject(descriptor.name, descriptor.category, descriptor.palette);
        if (!base) throw new Error(`Castle worker returned unknown asset ${descriptor.name}`);
        if (descriptor.scaleInput != null && descriptor.scaleOutput != null) sprite = castleScaled(base, descriptor.scaleInput)[0];
        else sprite = descriptor.flipped ? castleFlipped(base) : base;
        break;
      }
      case 'castle-rampart': sprite = castleRampartTops(descriptor.palette)[descriptor.k]; break;
      case 'castle3d-roof': sprite = roofStrip(descriptor.roofId); break;
      case 'castle-span': sprite = castleSpan(hydrate(descriptor.workerParams, seen)); break;
      case 'castle-panel': sprite = castlePanel(hydrate(descriptor.workerArtSource, seen), hydrate(descriptor.workerParams, seen)); break;
      case 'darkforest-tree': sprite = darkForestTree(descriptor.name); break;
      case 'town': sprite = townObject(descriptor.name); break;
      default: throw new Error(`Unknown Castle worker artwork descriptor ${descriptor.workerArt}`);
    }
    if (!sprite) throw new Error(`Could not restore Castle worker artwork ${descriptor.name || descriptor.roofId || descriptor.workerArt}`);
    seen.set(value, sprite);
    for (const [key, child] of Object.entries(descriptor)) {
      if (key === 'workerArt' || key === 'workerArtSource' || key === 'workerParams' || key === 'img') continue;
      if (key === 'scaleInput' || key === 'scaleOutput') continue;
      sprite[key] = hydrate(child, seen);
    }
    return sprite;
  }
  const out = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, out);
  for (const [key, child] of Object.entries(value)) out[key] = hydrate(child, seen);
  return out;
}

/** Build a Castle map on a module worker while keeping its decoded art and renderer caches on the page thread. */
export function prepareCastleLayout(depth, variantIndex, seed, timeoutMs = 45_000) {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('Module workers are unavailable.'));
  const variant = CASTLE_VARIANTS[variantIndex];
  if (!variant) return Promise.reject(new Error(`Castle variant index ${variantIndex} is invalid.`));
  const worker = new Worker(new URL('./castle-layout.worker.js', import.meta.url), { type: 'module' });
  const assetBase = new URL('../../', import.meta.url).href;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Castle layout worker timed out.')), timeoutMs);
    const finish = (error, result) => {
      clearTimeout(timeout); worker.terminate();
      if (error) reject(error); else resolve(result);
    };
    worker.onerror = (event) => finish(new Error(event.message || 'Castle layout worker failed to initialize.'));
    worker.onmessage = ({ data }) => {
      if (!data?.ok) return finish(new Error(data?.error || 'Castle layout worker returned no map.'));
      try {
        const gen = hydrate(data.payload);
        gen.looks = rollLooks({ ...BIOME_BY_ID.castle, variant: gen.variant.id }, new RNG(data.looksSeed).fn());
        gen.townTiles = castleLayoutTownTiles(gen.variant.look?.ground || null);
        Object.setPrototypeOf(gen.map, TileMap.prototype);
        const bridge = gen.map.drawbridge;
        gen.map.planOpen = (x, y) => !bridge.down && x >= bridge.x0 && x < bridge.x1 && y >= bridge.hinge && y < bridge.y1;
        finish(null, { gen, seed: gen.seed, elapsedMs: data.elapsedMs });
      } catch (error) { finish(error); }
    };
    worker.postMessage({ depth, variantId: variantIndex, seed, assetBase, useDarkForestTrees: darkForestTreesReady() });
  });
}
