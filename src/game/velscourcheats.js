import { BIOMES, BETA_BIOMES, BREACH_BIOME, BIOME_BY_ID } from '../data/biomes.js';
import { CASTLE_VARIANTS } from '../data/castles.js';
import { CASTLE_KEEP_LAYOUTS } from '../data/castlekeeplayouts.js';
import { DUNE_VARIANTS } from '../data/dunes.js';
import { CAVE_VARIANTS } from '../world/caverns.js';
import { SEA_VARIANTS } from '../data/seabattle.js';
import { SKY_ALL } from '../data/skybattle.js';
import { TOWER_VARIANTS } from '../world/tower.js';
import { REGIONS } from './regions.js';
import './regions/index.js';
import { CASTLE_VELSCOUR_FLOORS } from './regions/castle_velscour.js';
import { wingOf } from '../data/phobos.js';

const ARTICLES = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'to', 'for']);
const cleanWords = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter((w) => w && !ARTICLES.has(w));

/** Accepts only standardized passwords: case-insensitive, punctuation/spacing ignored. */
export function normalizeContactPassword(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function abbreviation(value, limit = 4) {
  const words = cleanWords(value);
  if (!words.length) return 'x';
  let code = words.map((w) => w[0]).join('');
  if (code.length < 3) code += words[0].slice(1, 4 - code.length);
  return code.slice(0, limit);
}

function uniqueCode(seed, used) {
  let code = normalizeContactPassword(seed).slice(0, 10) || 'x';
  if (!used.has(code)) { used.add(code); return code; }
  // Numeric suffixes are a deterministic collision escape for abbreviations.
  for (let i = 2; ; i++) { const candidate = `${code}${i}`; if (!used.has(candidate)) { used.add(candidate); return candidate; } }
}

function makeEntry(used, { name, biomeId, variantName = null, variantId = null, params = {}, category = 'environment', codeSeed = null }) {
  const seed = codeSeed || `${abbreviation(name, 4)}${variantName ? abbreviation(variantName, 3) : ''}`;
  return Object.freeze({ password: uniqueCode(seed, used), name, biomeId, variantName, variantId, params: Object.freeze({ ...params }), category });
}

/** Build the one authoritative, source-backed Contact Velscour password catalog. */
export function createContactPasswordRegistry({ regions = REGIONS, biomes = BIOME_BY_ID } = {}) {
  const used = new Set(), entries = [];
  const add = (entry) => { entries.push(makeEntry(used, entry)); };
  const allBiomes = [...new Map([...BIOMES, ...BETA_BIOMES, BREACH_BIOME].filter(Boolean).map((b) => [b.id, b])).values()];
  for (const biome of allBiomes) add({ name: biome.name, biomeId: biome.id, category: 'environment', codeSeed: abbreviation(biome.name, 5) });

  // Every region is registered from the active region system, including its selectable variants.
  for (const region of Object.values(regions || {})) {
    const biome = biomes[region.id];
    // Future expedition environments are deliberately absent from Contact Velscour
    // until their entry/cost progression is implemented.
    if (biome?.phobosExpedition) continue;
    if (biome && !allBiomes.some((b) => b.id === biome.id)) add({ name: biome.name, biomeId: biome.id, category: 'environment' });
    if (!biome) continue;
    for (const variant of region.variants || []) add({ name: biome.name, biomeId: biome.id, variantName: variant.name, variantId: variant.id,
      params: { regionId: region.id, regionVariantId: variant.id }, category: 'variant' });
  }

  for (const v of CASTLE_VARIANTS) add({ name: 'Castle', biomeId: 'castle', variantName: v.name, variantId: v.id, params: { castleVariant: v.id }, category: 'variant' });
  for (const v of CASTLE_KEEP_LAYOUTS) add({ name: 'Castle Keep', biomeId: 'castle_keep', variantName: v.name, variantId: v.id, params: { castleKeepLayout: v.id }, category: 'variant' });
  for (const v of DUNE_VARIANTS) add({ name: 'Sea of Sand', biomeId: 'sea_of_sand', variantName: v.name, variantId: v.id, params: { duneVariantId: v.id }, category: 'variant' });
  for (const v of CAVE_VARIANTS) add({ name: "Depth's Edge Caverns", biomeId: 'depths_edge', variantName: v.name, variantId: v.id, params: { caveVariantId: v.id }, category: 'variant' });
  for (const v of SEA_VARIANTS) add({ name: 'Pirate Seas', biomeId: 'pirate_seas', variantName: v.name, variantId: v.id, params: { seaVariantId: v.id }, category: 'variant' });
  for (const v of SKY_ALL) add({ name: 'Sky Lanes', biomeId: 'skyship', variantName: v.name, variantId: v.id, params: { skyVariantId: v.id }, category: 'variant' });
  for (const v of TOWER_VARIANTS) add({ name: 'Serpentine Tower', biomeId: 'serpentine_tower', variantName: v.name, variantId: v.id, params: { towerVariantId: v.id }, category: 'variant' });
  // Castle Velscour has five authored Broken Spires rooms. The floor index is
  // the authoritative selector for the entire themed configuration.
  add({ name: 'Castle Velscour', biomeId: 'castle_velscour', variantName: 'Broken Spires', variantId: 'spires', params: { depthOverride: 109 }, category: 'variant', codeSeed: 'cvs' });
  // Castle Velscour cycles 100 authored floor/wing/layout configurations by endgame depth.
  const castleVelscour = biomes.castle_velscour;
  for (let floor = 1; floor <= CASTLE_VELSCOUR_FLOORS; floor++) {
    const wing = wingOf(floor);
    const variantName = `Floor ${String(floor).padStart(3, '0')} - ${wing?.name || 'Wing'}`;
    add({ name: "Castle Velscour", biomeId: 'castle_velscour', variantName, variantId: `floor_${String(floor).padStart(3, '0')}`,
      params: { depthOverride: 100 + floor }, category: 'variant', codeSeed: `cv${String(floor).padStart(3, '0')}` });
  }
  if (castleVelscour && !allBiomes.some((b) => b.id === castleVelscour.id)) add({ name: castleVelscour.name, biomeId: castleVelscour.id, category: 'environment' });

  const functions = [
    { name: 'Open environment chooser', functionId: 'chooser', codeSeed: 'choose' },
    { name: 'Act II town', functionId: 'act2town', codeSeed: 'a2t' },
    { name: 'Velscour encounter', functionId: 'finalboss', codeSeed: 'vfb' },
    { name: 'Velscour Unbound rematch', functionId: 'unbound', codeSeed: 'vub' },
    { name: 'Altar of Heresy', functionId: 'heresy', codeSeed: 'aoh' },
    { name: 'Infernal Marks', functionId: 'marks', codeSeed: 'imk' },
    { name: 'Macros', functionId: 'macros', codeSeed: 'mac' },
    { name: 'Claim Velscour gift', functionId: 'gift', codeSeed: 'gift' },
  ].map((entry) => Object.freeze({ ...entry, password: uniqueCode(entry.codeSeed, used), category: 'function' }));
  const bosses = [
    { name: 'Act I - Depth 25 - Ossuarch, the Bone Colossus', depth: 25, codeSeed: 'a1d25oc' },
    { name: 'Act II - Depth 50 - Pharaoh Sekhmun', depth: 50, codeSeed: 'a2d50ps' },
    { name: 'Act III - Depth 75 - Hollowmere', depth: 75, codeSeed: 'a3d75ho' },
    { name: 'Act IV - Depth 100 - Velscour', depth: 100, codeSeed: 'a4d100v' },
  ].map((entry) => Object.freeze({ ...entry, params: Object.freeze({ depth: entry.depth }), functionId: 'actFinale', category: 'boss', password: uniqueCode(entry.codeSeed, used) }));
  return Object.freeze({ entries: Object.freeze(entries), functions: Object.freeze(functions), bosses: Object.freeze(bosses), byPassword: new Map([...entries, ...functions, ...bosses].map((entry) => [entry.password, entry])) });
}

export const CONTACT_VELSCOUR_REGISTRY = createContactPasswordRegistry();
export function resolveContactPassword(value, registry = CONTACT_VELSCOUR_REGISTRY) {
  return registry.byPassword.get(normalizeContactPassword(value)) || null;
}

export function validateContactPasswordRegistry(registry = CONTACT_VELSCOUR_REGISTRY) {
  const problems = [], all = [...registry.entries, ...registry.functions, ...registry.bosses], codes = new Set();
  for (const entry of all) {
    if (!/^[a-z0-9]+$/.test(entry.password)) problems.push(`invalid password ${entry.password}`);
    if (codes.has(entry.password)) problems.push(`duplicate password ${entry.password}`);
    codes.add(entry.password);
    if (['environment', 'variant'].includes(entry.category) && !BIOME_BY_ID[entry.biomeId]) problems.push(`${entry.password} points to missing biome ${entry.biomeId}`);
    if (entry.params?.regionId && !registry.entries.some((candidate) => candidate.biomeId === entry.params.regionId && candidate.variantId === entry.params.regionVariantId)) problems.push(`${entry.password} points to missing region variant ${entry.params.regionId}:${entry.params.regionVariantId}`);
    if (entry.category === 'boss' && ![25, 50, 75, 100].includes(entry.params?.depth)) problems.push(`${entry.password} points to an unsupported act finale depth`);
    if (entry.variantId && !entry.params.regionId && entry.variantId !== 'spires') {
      const source = entry.biomeId === 'castle' ? CASTLE_VARIANTS
        : entry.biomeId === 'castle_keep' ? CASTLE_KEEP_LAYOUTS
          : entry.biomeId === 'sea_of_sand' ? DUNE_VARIANTS
            : entry.biomeId === 'depths_edge' ? CAVE_VARIANTS
              : entry.biomeId === 'pirate_seas' ? SEA_VARIANTS
                : entry.biomeId === 'skyship' ? SKY_ALL
                  : entry.biomeId === 'serpentine_tower' ? TOWER_VARIANTS : null;
      if (source && !source.some((variant) => variant.id === entry.variantId)) problems.push(`${entry.password} points to missing variant ${entry.biomeId}:${entry.variantId}`);
    }
  }
  return problems;
}
