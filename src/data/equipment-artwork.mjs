// Central, lazy equipment artwork registry. Asset manifests register only files
// that ship in the build; requesting one ID never loads an entire category.
import { GAME_BUILD_ID } from './build-version.js';
import { EQUIPMENT_ARTWORK_RUNTIME_MANIFEST } from './equipment-artwork-runtime-manifest.js';
export const EQUIPMENT_ARTWORK_CACHE_LIMIT = 48;
const assets = new Map();
const images = new Map();
let cacheClock = 0;

/** Parse the stable, persisted equipment artwork identifier into its lookup facets. */
export function parseEquipmentArtworkId(id) {
  if (typeof id !== 'string') return null;
  let match = /^equipment:ring:tier-(\d{2}):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'ring', theme: 'universal', rarityTier: Number(match[1]), variant: Number(match[2]) });
  match = /^equipment:necklace:material-(\d+):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'necklace', theme: 'universal', materialGrade: Number(match[1]), variant: Number(match[2]) });
  match = /^equipment:(weapon|offhand|head|shoulders|body|bracers|hands|belt|cloak|legs|feet):(universal|[a-z0-9_-]+):material-(\d+):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: match[1], theme: match[2], materialGrade: Number(match[3]), variant: Number(match[4]) });
  match = /^equipment:trinket:(sacred-relics|dark-relics|magical-artifacts|martial-natural-charms):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'trinket', theme: match[1], materialGrade: null, variant: Number(match[2]) });
  match = /^equipment:class-relic:([a-z0-9_-]+):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'class-relic', theme: match[1], materialGrade: null, variant: Number(match[2]) });
  match = /^class:([a-z0-9_-]+):([a-z0-9_-]+)$/.exec(id);
  if (match) return Object.freeze({ category: 'class-catalog', theme: match[1], materialGrade: null, variant: match[2] });
  match = /^equipment:([a-z0-9_-]+):([a-z0-9_-]+):legacy-([a-zA-Z0-9_-]+)$/.exec(id);
  if (match) return Object.freeze({ category: match[1], theme: match[2], materialGrade: null, variant: `legacy-${match[3]}` });
  return null;
}

function registerEquipmentArtwork(id, url, metadata = {}) {
  if (typeof id !== 'string' || !id || typeof url !== 'string' || !url) throw new TypeError('Equipment artwork needs a stable ID and URL.');
  const facets = parseEquipmentArtworkId(id);
  if (!facets && metadata.allowCustomId !== true) throw new TypeError(`Unrecognized equipment artwork ID: ${id}`);
  artworkPathForValidation(url, id);
  const existing = assets.get(id);
  if (existing) throw new Error(`Equipment artwork ID is already registered: ${id} (${existing.url})`);
  assets.set(id, Object.freeze({ ...metadata, id, ...facets, url }));
}

/** Strip cache-busting queries/fragments for checks, while callers retain the original URL. */
function artworkPathForValidation(url, id) {
  if (typeof url !== 'string' || !url) throw new TypeError(`Equipment artwork needs a stable ID and URL: ${id}`);
  const path = url.split(/[?#]/, 1)[0];
  if (!path.startsWith('assets/equipment/generated/') || path.includes('\\')
      || path.split('/').includes('..') || /^[a-z][a-z0-9+.-]*:/i.test(path)) {
    throw new TypeError(`Equipment artwork path must be a local generated asset path: ${id}`);
  }
  return path;
}

const ARTWORK_FOLDERS = Object.freeze({ shoulders: 'shoulders', bracers: 'bracers', belt: 'belts', cloak: 'cloaks' });
const GENERATED_ARTWORK_ROOT = ['assets', 'equipment', 'generated'].join('/');

/** Validate the authoritative manifest before mutating the runtime registry. */
export function validateEquipmentArtworkManifest(records) {
  if (!Array.isArray(records)) throw new TypeError('Equipment artwork manifest must be an array.');
  const seen = new Set();
  for (const record of records) {
    if (!record || typeof record !== 'object') throw new TypeError('Equipment artwork manifest entries must be objects.');
    if (seen.has(record.id)) throw new Error(`Equipment artwork manifest contains a duplicate ID: ${record.id}`);
    seen.add(record.id);
    const path = artworkPathForValidation(record.url, record.id);
    const facets = parseEquipmentArtworkId(record.id);
    if (!facets) throw new TypeError(`Equipment artwork manifest has an invalid stable ID: ${record.id}`);
    const grade = String(facets.materialGrade).padStart(2, '0');
    const variant = facets.variant;
    let expectedPath = null;
    if (facets.category === 'ring') expectedPath = [GENERATED_ARTWORK_ROOT, 'rings', `ring_tier_${String(facets.rarityTier).padStart(2, '0')}.png`].join('/');
    else if (facets.category === 'necklace') expectedPath = [GENERATED_ARTWORK_ROOT, 'necklaces', `necklace_grade_${grade}_v${variant}.png`].join('/');
    else if (facets.category === 'trinket') {
      const file = `trinket_grade_${String(variant - 1).padStart(2, '0')}_v${variant}.png`;
      expectedPath = facets.theme === 'magical-artifacts'
        ? [GENERATED_ARTWORK_ROOT, 'trinkets', file].join('/')
        : [GENERATED_ARTWORK_ROOT, 'trinkets', facets.theme, file].join('/');
    } else if (facets.category === 'class-relic') {
      const file = `class_relic_v${variant}.png`;
      expectedPath = [GENERATED_ARTWORK_ROOT, 'class-relics', facets.theme, file].join('/');
    } else if (ARTWORK_FOLDERS[facets.category]) {
      const file = `${facets.category}_grade_${grade}_v${variant}.png`;
      const folder = ARTWORK_FOLDERS[facets.category];
      expectedPath = facets.theme === 'universal'
        ? [GENERATED_ARTWORK_ROOT, folder, file].join('/')
        : [GENERATED_ARTWORK_ROOT, folder, facets.theme, file].join('/');
    }
    if (!expectedPath || path !== expectedPath) {
      throw new TypeError(`Equipment artwork ID does not match its category, class, or grade path: ${record.id} -> ${record.url}`);
    }
  }
  return true;
}

/** Register the static manifest without loading any bitmap until an item is rendered. */
function registerEquipmentArtworkManifest(records) {
  validateEquipmentArtworkManifest(records);
  for (const record of records) registerEquipmentArtwork(record.id, record.url, record);
  return records.length;
}

// The provenance manifest is the authoritative registration source. These
// entries are metadata-only; requestEquipmentArtwork remains lazy and bounded.
registerEquipmentArtworkManifest(EQUIPMENT_ARTWORK_RUNTIME_MANIFEST);

export function equipmentArtworkRecord(id) { return assets.get(id) || null; }
const ARTWORK_CATEGORIES = new Set(['shoulders', 'bracers', 'belt', 'cloak']);
const clampGrade = (value) => Math.max(0, Math.min(9, Math.floor(Number(value) || 0)));
const CLASS_ART_THEME = Object.freeze({ arcane_sorcerer: 'astronomer' });

/** Choose the best registered category artwork for one saved/generated item.
 * The result is deterministic; callers persist it on the item so later loads
 * retain the same art. A newly registered class design can supersede a saved
 * universal fallback, while an already suitable class design stays stable.
 */
export function resolveEquipmentArtworkId(item, classTheme = null) {
  if (!item || item.type !== 'gear') return null;
  if (item.slot === 'classRelic' && item.classId) {
    const tierIndex = Math.max(4, Math.min(19, Number(item.equipmentTier ?? item.rarity) || 4));
    const variant = tierIndex === 19 ? 9 : Math.floor((tierIndex - 2) / 2);
    const id = `equipment:class-relic:${item.classId}:v${variant}`;
    return assets.has(id) ? id : null;
  }
  if (!ARTWORK_CATEGORIES.has(item.slot)) return null;
  const category = item.slot;
  const current = parseEquipmentArtworkId(item.artId);
  const currentTheme = current?.category === category && current.theme !== 'universal' ? current.theme : '';
  const requestedTheme = String(item.artCls || item.classId || classTheme || currentTheme || 'universal');
  const theme = CLASS_ART_THEME[requestedTheme] || requestedTheme;
  const grade = clampGrade(item.tier);
  const rarityTier = Number(item.equipmentTier ?? item.rarity);
  const applicable = (record) => {
    const range = record.rarityRange;
    if (!range) return true;
    const low = Array.isArray(range) ? Number(range[0]) : Number(range.min);
    const high = Array.isArray(range) ? Number(range[1]) : Number(range.max);
    return !Number.isFinite(rarityTier) || ((!Number.isFinite(low) || rarityTier >= low) && (!Number.isFinite(high) || rarityTier <= high));
  };
  const matching = [...assets.values()].filter(record => record.category === category && applicable(record));
  if (!matching.length) return null;
  const score = (record) => {
    const classSpecific = record.theme === theme && theme !== 'universal';
    const universal = record.theme === 'universal';
    const rank = classSpecific ? 0 : universal ? 1 : 2;
    const gradeDistance = record.materialGrade == null ? 0 : Math.abs(record.materialGrade - grade);
    return [rank, gradeDistance];
  };
  matching.sort((a, b) => {
    const sa = score(a), sb = score(b);
    return sa[0] - sb[0] || sa[1] - sb[1] || String(a.id).localeCompare(String(b.id));
  });
  const best = matching[0];
  // Keep a currently selected variation whenever it is tied with the best
  // available visual priority and grade. This avoids rerolling stable art IDs.
  const currentRecord = assets.get(item.artId);
  if (currentRecord?.category === category) {
    const oldScore = score(currentRecord), bestScore = score(best);
    if (oldScore[0] === bestScore[0] && oldScore[1] === bestScore[1]) return currentRecord.id;
  }
  return best.id;
}
/** A stable renderer contract for categories whose dedicated artwork is deferred. */
export function equipmentArtworkFallback(id) {
  const facets = parseEquipmentArtworkId(id);
  if (!facets) return null;
  const renderer = facets.category === 'trinket' ? 'trinket-medallion'
    : facets.category === 'ring' ? 'ring-band'
      : facets.category === 'necklace' ? 'necklace-pendant'
        : facets.category === 'class-catalog' ? 'class-catalog-art'
          : 'slot-art';
  return Object.freeze({ id, ...facets, renderer, fallback: true });
}
export function registeredEquipmentArtworkIds() { return [...assets.keys()]; }
export function equipmentArtworkCacheStats() {
  return { registered: assets.size, cached: images.size, limit: EQUIPMENT_ARTWORK_CACHE_LIMIT };
}

function trimImageCache() {
  while (images.size > EQUIPMENT_ARTWORK_CACHE_LIMIT) {
    let oldestId = null, oldestUse = Infinity;
    for (const [id, entry] of images) if (entry.lastUse < oldestUse) { oldestUse = entry.lastUse; oldestId = id; }
    if (oldestId === null) break;
    const entry = images.get(oldestId);
    if (entry?.image) { entry.image.onload = entry.image.onerror = null; entry.image.src = ''; }
    images.delete(oldestId);
  }
}

/** Start loading one registered icon and return its eventual bitmap; unregistered artwork stays on the existing fallback. */
export function requestEquipmentArtwork(id, onReady = null) {
  const asset = assets.get(id);
  if (!asset || typeof Image === 'undefined') return null;
  let entry = images.get(id);
  if (entry) { entry.lastUse = ++cacheClock; return entry.status === 'ready' ? entry.image : null; }
  const image = new Image();
  entry = { image, status: 'loading', lastUse: ++cacheClock };
  images.set(id, entry);
  image.onload = () => {
    entry.status = 'ready'; entry.lastUse = ++cacheClock; trimImageCache();
    if (typeof onReady === 'function') onReady(image, asset);
  };
  image.onerror = () => { entry.status = 'failed'; entry.lastUse = ++cacheClock; trimImageCache(); };
  image.decoding = 'async';
  image.src = `${asset.url}${asset.url.includes('?') ? '&' : '?'}v=${encodeURIComponent(GAME_BUILD_ID)}`;
  trimImageCache();
  return null;
}

export function clearEquipmentArtworkCache() {
  for (const entry of images.values()) if (entry?.image) { entry.image.onload = entry.image.onerror = null; entry.image.src = ''; }
  images.clear();
}
