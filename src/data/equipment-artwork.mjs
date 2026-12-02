// Central, lazy equipment artwork registry. Asset manifests register only files
// that ship in the build; requesting one ID never loads an entire category.
import { GAME_BUILD_ID } from './build-version.js';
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
  match = /^class:([a-z0-9_-]+):([a-z0-9_-]+)$/.exec(id);
  if (match) return Object.freeze({ category: 'class-catalog', theme: match[1], materialGrade: null, variant: match[2] });
  match = /^equipment:([a-z0-9_-]+):([a-z0-9_-]+):legacy-([a-zA-Z0-9_-]+)$/.exec(id);
  if (match) return Object.freeze({ category: match[1], theme: match[2], materialGrade: null, variant: `legacy-${match[3]}` });
  return null;
}

const equipmentRoot = 'assets/equipment/generated/';
for (let tier = 1; tier <= 20; tier++) {
  const id = `equipment:ring:tier-${String(tier).padStart(2, '0')}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}rings/ring_tier_${String(tier).padStart(2, '0')}.png`);
}
for (let grade = 0; grade < 8; grade++) for (let variant = 1; variant <= 2; variant++) {
  const id = `equipment:necklace:material-${grade}:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}necklaces/necklace_grade_${String(grade).padStart(2, '0')}_v${variant}.png`);
}
registerEquipmentArtwork('equipment:necklace:material-8:v1', `${equipmentRoot}necklaces/necklace_grade_08_v1.png`);
registerEquipmentArtwork('equipment:necklace:material-9:v1', `${equipmentRoot}necklaces/necklace_grade_09_v1.png`);

// Universal first-pass coverage for the new equipment categories. Every icon
// remains lazy-loaded through the same bounded registry cache.
for (const [category, folder] of [['shoulders', 'shoulders'], ['bracers', 'bracers'], ['belt', 'belts'], ['cloak', 'cloaks']]) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:${category}:universal:material-${grade}:v1`;
    registerEquipmentArtwork(id, `${equipmentRoot}${folder}/${category}_grade_${String(grade).padStart(2, '0')}_v1.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, visualScope: 'universal-category-coverage',
    });
  }
}
for (let variant = 1; variant <= 9; variant++) {
  const id = `equipment:trinket:magical-artifacts:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}trinkets/trinket_grade_${String(variant - 1).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', visualScope: 'universal-trinket-theme',
  });
}
for (let grade = 0; grade < 9; grade++) for (let variant = 1; variant <= 2; variant++) {
  const id = `equipment:shoulders:paladin:material-${grade}:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/paladin/shoulders_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'paladin-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) for (let variant = 1; variant <= 2; variant++) {
  const id = `equipment:bracers:paladin:material-${grade}:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/paladin/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'paladin-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:belt:paladin:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}belts/paladin/belt_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'paladin-themed-visual-only',
  });
}

export function registerEquipmentArtwork(id, url, metadata = {}) {
  if (typeof id !== 'string' || !id || typeof url !== 'string' || !url) throw new TypeError('Equipment artwork needs a stable ID and URL.');
  const facets = parseEquipmentArtworkId(id);
  if (!facets && metadata.allowCustomId !== true) throw new TypeError(`Unrecognized equipment artwork ID: ${id}`);
  const existing = assets.get(id);
  if (existing && existing.url !== url) throw new Error(`Equipment artwork ID already maps to another file: ${id}`);
  assets.set(id, Object.freeze({ id, ...facets, url, ...metadata }));
}

/** Register a static manifest without loading any bitmap until an item is rendered. */
export function registerEquipmentArtworkManifest(records) {
  if (!Array.isArray(records)) throw new TypeError('Equipment artwork manifest must be an array.');
  for (const record of records) registerEquipmentArtwork(record.id, record.url, record);
  return records.length;
}

export function equipmentArtworkRecord(id) { return assets.get(id) || null; }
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
