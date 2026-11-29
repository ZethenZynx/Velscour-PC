// Regression coverage for Sea of Sand terrain/path colors on the shared map renderer.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const imp = (p) => import(pathToFileURL(path.join(root, p)));
const pack = JSON.parse(fs.readFileSync(path.join(root, 'assets/tiles/sea_of_sand/pack.json'), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => pack });
globalThis.Image = class { set src(_) { queueMicrotask(() => this.onload?.()); } };
const { SEA_OF_SAND_MAP_PALETTES, seaOfSandMapColor } = await imp('src/gfx/mapcolors.js');
const { DUNE_VARIANTS } = await imp('src/data/dunes.js');
const { generateDunes } = await imp('src/world/dunes.js');
const { BIOME_BY_ID } = await imp('src/data/biomes.js');
const { loadSeaOfSandPack } = await imp('src/gfx/seaofsand.js');
const { generateOverworld } = await imp('src/world/overworld.js');
await loadSeaOfSandPack();

const fail = (message) => { throw new Error(message); };
const relativeLuminance = (hex) => {
  const rgb = hex.match(/[a-f\d]{2}/gi).map((v) => parseInt(v, 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
};
const mapColor = (variant, kind, index = 0) => {
  const map = { seaOfSandVariant: variant, seaOfSandMapClass: Uint8Array.from([kind]) };
  return seaOfSandMapColor({ biome: { id: 'sea_of_sand' } }, map, index);
};

if (Object.keys(SEA_OF_SAND_MAP_PALETTES).length !== DUNE_VARIANTS.length + 1) fail('every dune variant and the flat maze need a palette');
for (const variant of ['flat', ...DUNE_VARIANTS.map((v) => v.id)]) {
  const palette = SEA_OF_SAND_MAP_PALETTES[variant];
  if (!palette) fail(`${variant}: palette missing`);
  const path = mapColor(variant, 1), terrain = mapColor(variant, 0), rock = mapColor(variant, 2);
  if (path !== palette.path || terrain !== palette.terrain || rock !== palette.rock) fail(`${variant}: terrain class color mismatch`);
  if (path === terrain || terrain === rock || path === rock) fail(`${variant}: map classes are not distinct`);
  if (Math.abs(relativeLuminance(path) - relativeLuminance(terrain)) < 0.12) fail(`${variant}: path contrast is too weak`);
  if (Math.abs(relativeLuminance(terrain) - relativeLuminance(rock)) < 0.035) fail(`${variant}: rock contrast is too weak`);
}
if (seaOfSandMapColor({ biome: { id: 'amber' } }, { seaOfSandVariant: 'golden', seaOfSandMapClass: Uint8Array.of(1) }, 0) !== null) fail('desert palette leaked into another biome');

const flat = generateOverworld(75, BIOME_BY_ID.sea_of_sand, 0x53414e44), flatMap = flat.map;
if (flatMap.seaOfSandVariant !== 'flat' || flatMap.seaOfSandMapClass?.length !== flatMap.w * flatMap.h) fail('flat maze classification is missing');
let flatPaths = 0, flatSand = 0, flatRock = 0;
for (let i = 0; i < flatMap.seaOfSandMapClass.length; i++) {
  const kind = flatMap.seaOfSandMapClass[i];
  if (kind === 1) { flatPaths++; if (flatMap.v[i] !== 15) fail('flat path classification diverged from generated caravan trail tile'); }
  else if (kind === 2) flatRock++;
  else flatSand++;
}
if (!flatPaths || !flatSand || !flatRock) fail(`flat maze classes missing: ${flatPaths}/${flatSand}/${flatRock}`);

// Actual generated dune routes must survive on the map object for the existing TAB/minimap renderer.
for (let vi = 0; vi < DUNE_VARIANTS.length; vi++) {
  const variant = DUNE_VARIANTS[vi], gen = generateDunes(75, BIOME_BY_ID.sea_of_sand, 0x51ea000 + vi * 7919, vi), map = gen.map;
  if (map.seaOfSandVariant !== variant.id) fail(`${variant.id}: generated map lost its palette id`);
  const classes = map.seaOfSandMapClass;
  if (!classes || classes.length !== map.w * map.h) fail(`${variant.id}: generated map classification is missing`);
  const counts = [0, 0, 0];
  for (let i = 0; i < classes.length; i++) {
    if (classes[i] > 2) fail(`${variant.id}: invalid terrain class ${classes[i]}`);
    counts[classes[i]]++;
    if (map.dunes.inside(i % map.w) && classes[i] !== 0) fail(`${variant.id}: desert classification spilled into pyramid interior`);
  }
  if (!counts[1] || !counts[0] || !counts[2]) fail(`${variant.id}: expected route, sand and impassable terrain; got ${counts.join('/')}`);
  const routeTile = classes.findIndex((kind) => kind === 1);
  if (seaOfSandMapColor({ biome: BIOME_BY_ID.sea_of_sand }, map, routeTile) !== SEA_OF_SAND_MAP_PALETTES[variant.id].path) fail(`${variant.id}: generated route did not receive its path color`);
}

// Both the nearby minimap and cached TAB map draw through drawMapCell, which resolves the same mapTerrainColor.
const render = fs.readFileSync(path.join(root, 'src/game/render.js'), 'utf8');
if (!/function mapTerrainColor\([\s\S]*?seaOfSandMapColor\(world, map, i\)/.test(render)) fail('shared map color resolver does not consume desert classification');
if (!/function mapCellColor\([\s\S]*?seaOfSandMapClass\?\.\[i\] === 2/.test(render)) fail('impassable desert tiles bypass their generated rock color');
if (!/function drawMapCell\([\s\S]*?mapCellColor\(world, map, i\)/.test(render)) fail('map tile drawing bypasses the shared color resolver');
if (!/function rebuildAutomapTerrainCache\([\s\S]*?drawMapCell\(ctx, world, map/.test(render)) fail('TAB map cache does not use the shared tile renderer');
if (!/export function drawMinimap\([\s\S]*?drawMapCell\(c, world, map/.test(render)) fail('minimap does not use the shared tile renderer');

console.log(`Sea of Sand map colors OK: flat maze (${flatPaths} path, ${flatSand} sand, ${flatRock} rock tiles) + ${DUNE_VARIANTS.length} generated variants; route, sand and rock classes distinct; TAB/minimap share renderer.`);
