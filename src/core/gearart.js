// Gear art: class armor designs and shared helmet atlases. The six appearance pools
// in gear.json only choose art; equipment progression and drops use Tier 1-20.
import { makeCanvas, spriteCanvas, hexToRgb, clamp, pick, chance } from './util.js';
import { G } from '../state.js';
import { artLoaded } from './classart.js';
import { shownEquip, equipmentTierOf } from '../data/items.js';
import { PALETTES, GEAR_FX, FX_CHANCE } from '../data/gear.js';
import { resolveHelmetFit } from './helmetfit.js';

const BASE = 'assets/sprites/gear/';
const HELMET_DIR = { helmet: BASE + 'helmets/', martial: BASE + 'helmets_martial/' };
const MARTIAL_HELMS = new Set(['monk', 'rogue', 'ninja']);
const helmetDirOf = (cls) => MARTIAL_HELMS.has(cls) ? 'martial' : 'helmet';
const S = { list: null, cls: null, meta: null, armor: null, amask: null, helmetHelms: null, martialHelms: null };
const helmetPromises = { helmet: null, martial: null };
const LOOK_GEN = 2; // item.look[3]: looks rolled before the Grim Nocturne library are rerolled
// Bumped with every rebuild of the gear art: a browser that kept an older gear.json beside a newer atlas read armors
// past the atlas's end, and the hero went invisible once he put one on.
const V = '?v=nocturne-11';
// Classes with dedicated martial helmet art use that atlas; Rogue and Ninja retain
// the fork's intended bare-headed world silhouettes.

// Saved companion previews are drawn repeatedly in the Keep. On desktop Chromium, hand the cropped sprite to the GPU
// as an ImageBitmap once; mobile and other browsers retain the existing HTML-canvas path for compatibility.
let rasterPreviewOK;
function canRasterizePreview() {
  if (rasterPreviewOK !== undefined) return rasterPreviewOK;
  try {
    const touch = !!G.touch || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
      ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    const chromium = navigator.userAgentData
      ? navigator.userAgentData.brands.some((b) => /Chromium/.test(b.brand))
      : /\bChrome\/\d/.test(navigator.userAgent);
    const disabled = globalThis.VELSCOUR_NO_RASTER || /[?&]noraster\b/.test(location.search);
    rasterPreviewOK = !touch && chromium && !disabled && typeof OffscreenCanvas === 'function' &&
      'transferToImageBitmap' in OffscreenCanvas.prototype &&
      !!new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  } catch (e) { rasterPreviewOK = false; }
  return rasterPreviewOK;
}

function previewCanvas(w, h, raster = false) {
  if (!raster || !canRasterizePreview()) return makeCanvas(w, h);
  const c = new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
  c.getContext('2d', { willReadFrequently: true });
  c._keepRaster = true;
  return c;
}

function finishPreviewCanvas(c) {
  if (!c?._keepRaster || typeof c.transferToImageBitmap !== 'function') return c;
  let bitmap = null;
  try {
    const fields = Object.keys(c).filter((k) => k !== '_keepRaster').map((k) => [k, c[k]]);
    bitmap = c.transferToImageBitmap();
    for (const [k, v] of fields) bitmap[k] = v;
    return bitmap;
  } catch (e) {
    if (!bitmap) return c;
    // Keep nonstandard ImageBitmap implementations usable by falling back to a plain canvas if metadata is not writable.
    const fallback = makeCanvas(bitmap.width, bitmap.height), ctx = fallback.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    for (const k of ['_bodyH', '_feetFromBottom', '_centerX']) if (c[k] !== undefined) fallback[k] = c[k];
    bitmap.close?.();
    return fallback;
  }
}
const NO_HELM = new Set(['rogue', 'ninja']);
const FINISH_K = { ninja: 0.35, rogue: 0.5 };
// The hero is composed at HD x its 128x192 frame: armor pixels enlarged as they are, helmets from their HD atlas
// (tools/nocturnegear.py), so the engine's downscale keeps more helmet detail the closer the camera zooms in.
export const HD = 4;

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Failed to load ' + src));
    img.src = src;
  });
}
function pixels(img) {
  const c = makeCanvas(img.width, img.height), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, img.width, img.height);
}
function channel(img) { // one channel of a greyscale mask
  const d = pixels(img).data, out = new Uint8Array(d.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
  return out;
}

function atlasBoxes(atlas, meta) {
  const [cw, ch] = meta.frame, boxes = [];
  for (let row = 0; row < meta.designs.length; row++) for (let col = 0; col < meta.cols; col++) {
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (!atlas.data[((row * ch + y) * atlas.width + col * cw + x) * 4 + 3]) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    boxes[row * meta.cols + col] = x1 >= 0 ? [x0, y0, x1 + 1, y1 + 1] : [0, 0, 0, 0];
  }
  return boxes;
}

async function loadHelmetSet(set) {
  if (!helmetPromises[set]) helmetPromises[set] = Promise.all([
    fetch(HELMET_DIR[set] + 'index.json' + V).then((r) => { if (!r.ok) throw new Error(set + ' helmet index'); return r.json(); }),
    loadImage(HELMET_DIR[set] + 'atlas.webp' + V),
    fetch(HELMET_DIR[set] + 'placements.json' + V, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(set + ' helmet placements');
      return r.json();
    }),
  ]).then(([meta, img, placements]) => {
    if (img.width !== meta.frame[0] * meta.cols || img.height < meta.frame[1] * meta.designs.length) {
      throw new Error(set + ' helmet atlas dimensions do not match its index');
    }
    const atlas = pixels(img);
    return { meta, placements, atlas, boxes: atlasBoxes(atlas, meta) };
  }).catch((e) => { helmetPromises[set] = null; throw e; });
  return helmetPromises[set];
}

/** A class's armor library and the helmets, checked to belong together. */
async function loadClassGear(cls) {
  const dir = BASE + cls + '/';
  const [meta, a, am, helmetHelms] = await Promise.all([
    fetch(dir + 'gear.json' + V).then((r) => { if (!r.ok) throw new Error('gear ' + cls); return r.json(); }),
    loadImage(dir + 'armor.webp' + V), loadImage(dir + 'armor_mask.png' + V), loadHelmetSet(helmetDirOf(cls)),
  ]);
  const [fw, fh] = meta.frame, rows = Math.ceil(meta.armor.n / meta.cols);
  if (a.width < meta.cols * fw || a.height < rows * fh || am.width !== a.width || am.height !== a.height) {
    throw new Error(cls + ' armor atlas does not match its gear.json');
  }
  if (!helmetHelms.meta.classes.includes(cls)) throw new Error('No helmet art for ' + cls);
  const helmetDir = helmetDirOf(cls);
  return { cls, meta, armor: pixels(a), amask: channel(am), helmetHelms, [helmetDir + 'Helms']: helmetHelms };
}

const classGearCache = new Map();

/** Load a class's gear art. Resolves to its meta, or null if the class has none (it then keeps its old sprite). */
export async function loadGearArt(cls, isPrimary = true) {
  if (classGearCache.has(cls)) {
    const data = classGearCache.get(cls);
    if (isPrimary || !S.cls || S.cls === cls) Object.assign(S, data);
    return data.meta;
  }
  try {
    if (!S.list) S.list = await fetch(BASE + 'classes.json' + V).then((r) => (r.ok ? r.json() : []));
    if (!S.list.includes(cls)) {
      classGearCache.set(cls, { cls, meta: null });
      if (isPrimary || !S.cls || S.cls === cls) Object.assign(S, { cls, meta: null });
      return null;
    }
    const data = await loadClassGear(cls);
    classGearCache.set(cls, data);
    if (isPrimary || !S.cls || S.cls === cls) {
      Object.assign(S, data);
      looks.clear(); icons.clear(); recolouredHelms.clear();
    }
    return data.meta;
  } catch (e) {
    console.warn('gear art unavailable for', cls, e);
    classGearCache.set(cls, { cls, meta: null });
    if (isPrimary || !S.cls || S.cls === cls) Object.assign(S, { cls, meta: null });
    return null;
  }
}
export const gearSrc = (cls) => (cls && classGearCache.get(cls)?.meta ? classGearCache.get(cls) : S);
export const gearMeta = (cls) => (S.cls === cls && S.meta ? S.meta : classGearCache.get(cls)?.meta || null);

// Optional painted 4x artwork is fetched only for the worn armor and helmet. The bounded
// decoded-image cache avoids loading high-resolution art for every class or item at once.
export const hiResOn = () => G.settings?.hiResHero === true;
const hdImages = new Map();
function hdImage(url) {
  let entry = hdImages.get(url);
  if (entry) { hdImages.delete(url); hdImages.set(url, entry); return entry; }
  entry = { image: null, failed: false };
  entry.promise = loadImage(url + V)
    .then((image) => image.decode().then(() => image, () => image))
    .then((image) => { entry.image = image; artLoaded(); })
    .catch(() => { entry.failed = true; });
  hdImages.set(url, entry);
  if (hdImages.size > 14) hdImages.delete(hdImages.keys().next().value);
  return entry;
}
const hdArmor = (cls, id, meta) => hdImage(BASE + cls + '/hd/' + String(clamp(id | 0, 1, meta.armor.n)).padStart(2, '0') + '.webp');
const hdHelmets = (cls) => hdImage(HELMET_DIR[helmetDirOf(cls)] + 'atlas_hd.webp');
export async function hiResReady(cls, body, head) {
  const src = classGearCache.get(cls);
  if (!hiResOn() || !src?.meta) return;
  const worn = body && itemLook(body, src);
  await Promise.all([hdArmor(cls, worn?.[0] || 1, src.meta).promise, head && !NO_HELM.has(cls) ? hdHelmets(cls).promise : null]);
}

// ------------------------------------------------------------------ looks of items
// These six pools are art collections only. The equipment system itself uses the
// independent Tier 1–20 identity; higher tiers share the last available art finish.
const visualPool = (equipmentTier) => clamp(equipmentTier | 0, 0, 5);
function finishFor(visualTier, forcePalette = false) {
  if (!forcePalette && chance(0.1)) return 0; // armor may keep its original colours
  const ok = PALETTES.map((p, i) => i).filter((i) => i && PALETTES[i].tier <= visualTier && PALETTES[i].tier >= visualTier - 2);
  return pick(ok);
}
function fxFor(visualTier) {
  if (!chance(FX_CHANCE[visualTier])) return -1;
  const tier = visualTier >= 3 && chance(0.2) ? visualTier - 1 : visualTier; // now and then one art set down
  const ok = GEAR_FX.map((f, i) => i).filter((i) => GEAR_FX[i].tier === Math.min(5, tier));
  return ok.length ? pick(ok) : -1;
}

/**
 * The look of a body armor or helm for the played class: [design, finish, effect] (effect -1 = none). Rolled on
 * first use from the item's equipment tier and kept on the item (so saves keep it); null without gear art.
 */
export function itemLook(item, src = S) {
  if (!item || item.type !== 'gear' || (item.slot !== 'body' && item.slot !== 'head')) return null;
  if (typeof src === 'string') src = gearSrc(src);
  // The Monk's expanded appearance atlas gets a one-time look migration; equipment tier and effects are preserved.
  const lookGen = src?.cls === 'monk' ? LOOK_GEN + 1 : LOOK_GEN;
  if (!src || !src.meta) {
    return Array.isArray(item.look) && item.look[3] === lookGen ? item.look : null;
  }
  if (item.slot === 'head') {
      const designs = src[helmetSet(item, src.cls) + 'Helms']?.meta.designs;
    if (!designs?.length) return Array.isArray(item.look) && item.look[3] === lookGen ? item.look : null;
    if (!item.look || item.look[3] !== lookGen || item.look[0] > designs.length) {
      // Helmet appearance designs stay associated with their original visual pool; no gameplay tier is changed here.
      const artTier = visualPool(equipmentTierOf(item)), top = Math.max(...designs.map((d) => d.designPool ?? 0)), r = Math.min(artTier, top);
      const ok = designs.filter((d) => d.designPool === r || (r === 4 && d.designPool === 5));
      item.look = [pick(ok.length ? ok : designs).id, finishFor(artTier, true), -1, lookGen];
    }
  } else {
    const lib = src.meta.armor;
    if (!item.look || item.look[3] !== lookGen || item.look[0] > lib.n) {
      const artTier = visualPool(equipmentTierOf(item));
      const pool = lib.designPools?.[artTier] || lib.designPools?.[0] || [1];
      item.look = [pick(pool), finishFor(artTier), item.look?.[2] ?? fxFor(artTier), lookGen];
    }
  }
  return item.look;
}
const helmetSet = (_item, cls = S.cls) => helmetDirOf(cls);
export const finishOf = (item, cls = null) => { const l = itemLook(item, cls || S); return l && l[1] ? PALETTES[l[1]] : null; };
export const gearFxOf = (item, cls = null) => { const l = itemLook(item, cls || S); return l && l[2] >= 0 ? GEAR_FX[l[2]] || null : null; };

// ------------------------------------------------------------------ palettes
const lutCache = new Map();
/** Per palette and material a 256-entry RGB lookup by luminance (src/gfx/heldart.js recolours held gear with them too). */
export function paletteLuts(pi) { return luts(pi); }
function luts(pi) {
  let L = lutCache.get(pi);
  if (L) return L;
  L = {};
  for (const [m, stops] of Object.entries(PALETTES[pi].ramps)) {
    const rgb = stops.map(hexToRgb), n = rgb.length - 1, t = new Float32Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const u = (i / 255) * n, j = Math.min(n - 1, Math.floor(u)), f = u - j;
      for (let c = 0; c < 3; c++) t[i * 3 + c] = (rgb[j][c] * (1 - f) + rgb[j + 1][c] * f) / 255;
    }
    L[m] = t;
  }
  lutCache.set(pi, L);
  return L;
}
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Recolour pixel i of `d` (RGBA bytes) in place with palette `pi`: every material is mapped through its ramp by
 * luminance, then rescaled to the original luminance so the artist's shading survives.
 */
function recolorPx(d, i, pi, L, k) {
  const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn;
  const s = mx > 0 ? dd / mx : 0;
  let h = 0;
  if (dd > 1e-6) h = mx === r ? (((g - b) / dd) % 6 + 6) % 6 * 60 : mx === g ? ((b - r) / dd + 2) * 60 : ((r - g) / dd + 4) * 60;
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  const warm = h >= 12 && h <= 62 ? 1 : 0;
  let wT = ss(0.35, 0.55, s) * ss(0.42, 0.62, mx) * warm;
  let wL = ss(0.25, 0.45, s) * (1 - ss(0.42, 0.62, mx)) * warm;
  const wN = (1 - ss(0.2, 0.42, s)) * (1 - wT) * (1 - wL);
  // what's left is cloth only for cool hues and reds; warm leftovers (parchment, pale bronze) go to trim or base
  const rest = Math.max(0, 1 - wT - wN - wL), bright = ss(0.42, 0.62, mx);
  const wC = rest * (1 - warm);
  wT += rest * warm * bright; wL += rest * warm * (1 - bright);
  const li = Math.round(clamp((lum - 0.02) * 1.2, 0, 1) * 255) * 3;
  let nr = 0, ng = 0, nb = 0;
  for (const [t, w] of [[L.metal, wN], [L.cloth, wC], [L.trim, wT], [L.leather, wL]]) {
    if (w <= 0) continue;
    nr += t[li] * w; ng += t[li + 1] * w; nb += t[li + 2] * w;
  }
  const nl = nr * 0.299 + ng * 0.587 + nb * 0.114, f = (lum + 0.01) / (nl + 0.01);
  d[i] = (r * (1 - k) + Math.min(1, nr * f) * k) * 255;
  d[i + 1] = (g * (1 - k) + Math.min(1, ng * f) * k) * 255;
  d[i + 2] = (b * (1 - k) + Math.min(1, nb * f) * k) * 255;
}

/** One armor frame (1-based id) as RGBA bytes, recoloured by palette `pi`. */
function armorPixels(id, pi, src = S) {
  const { meta, armor, amask } = src, [fw, fh] = meta.frame;
  id = clamp(id | 0, 1, meta.armor.n); // never past the atlas: that is an invisible hero
  const sx = ((id - 1) % meta.cols) * fw, sy = Math.floor((id - 1) / meta.cols) * fh, aw = armor.width;
  const out = new Uint8ClampedArray(fw * fh * 4);
  const pal = PALETTES[pi] || PALETTES[0], L = pal.k ? luts(pi) : null;
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const si = (sy + y) * aw + sx + x, o = (y * fw + x) * 4;
      if (!armor.data[si * 4 + 3]) continue;
      out[o] = armor.data[si * 4]; out[o + 1] = armor.data[si * 4 + 1]; out[o + 2] = armor.data[si * 4 + 2]; out[o + 3] = 255;
      if (L && !amask[si]) recolorPx(out, o, pi, L, pal.k * (FINISH_K[src.cls] ?? 1));
    }
  }
  return out;
}

/** Smooth 4x painted armor with the existing pixel-art skin mask applied at matching coordinates. */
function hdArmorCanvas(image, id, pi, src) {
  const { meta, armor, amask } = src, [fw, fh] = meta.frame, w = fw * HD, h = fh * HD;
  const palette = PALETTES[pi] || PALETTES[0], canvas = spriteCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, w, h);
  if (!palette.k) return canvas;
  const work = makeCanvas(w, h).getContext('2d', { willReadFrequently: true });
  work.drawImage(image, 0, 0, w, h);
  const pixels = work.getImageData(0, 0, w, h), data = pixels.data, lut = luts(pi), k = palette.k * (FINISH_K[src.cls] ?? 1);
  id = clamp(id | 0, 1, meta.armor.n);
  const ox = ((id - 1) % meta.cols) * fw, oy = Math.floor((id - 1) / meta.cols) * fh;
  const maskAt = (x, y) => amask[(oy + clamp(y, 0, fh - 1)) * armor.width + ox + clamp(x, 0, fw - 1)] / 255;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / HD - 0.5, y0 = Math.floor(v), fy = v - y0;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!data[o + 3]) continue;
      const u = (x + 0.5) / HD - 0.5, x0 = Math.floor(u), fx = u - x0;
      const skin = (maskAt(x0, y0) * (1 - fx) + maskAt(x0 + 1, y0) * fx) * (1 - fy) +
        (maskAt(x0, y0 + 1) * (1 - fx) + maskAt(x0 + 1, y0 + 1) * fx) * fy;
      if (skin < 0.99) recolorPx(data, o, pi, lut, k * (1 - skin));
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

const recolouredHelms = new Map();
/** The shared atlas cell for this class and design, with the item's finish applied. */
function helmetPixels(cls, id, pi, set, src = S, hdImageAsset = null) {
  const actualSrc = (src && src.cls) ? src : (S.cls ? S : classGearCache.get(cls) || S);
  const data = actualSrc?.[set + 'Helms'] || S[set + 'Helms'];
  if (!data?.meta || !data?.atlas) return { px: new Uint8ClampedArray(0), box: [0, 0, 0, 0] };
  const [cw, ch] = data.meta.frame;
  const helmCls = data.meta.classes.includes(cls) ? cls : 'barbarian';
  const col = data.meta.classes.indexOf(helmCls), sx = Math.max(0, col) * cw, sy = (id - 1) * ch, aw = data.atlas.width;
  if (col < 0) return { px: new Uint8ClampedArray(cw * ch * 4), box: [0, 0, 0, 0] };
  const key = set + '|' + cls + '|' + id + '|' + pi + (hdImageAsset ? '|hd' : '');
  let result = recolouredHelms.get(key);
  if (result) return result;
  const out = new Uint8ClampedArray(cw * ch * 4), pal = PALETTES[pi] || PALETTES[0], L = pal.k ? luts(pi) : null;
  let canvas = null;
  let art = data.atlas.data, artW = aw, artX = sx, artY = sy;
  if (hdImageAsset) {
    // The painted cells already use the indexed atlas's 160px resolution (4x the
    // in-world helmet). Keep that detail through the 4x outfit composite.
    const w = cw, h = ch;
    const hd = makeCanvas(w, h), hx = hd.getContext('2d', { willReadFrequently: true });
    hx.drawImage(hdImageAsset, sx, sy, w, h, 0, 0, w, h);
    if (L) {
      const image = hx.getImageData(0, 0, w, h), pixels = image.data;
      for (let o = 0; o < pixels.length; o += 4) if (pixels[o + 3]) recolorPx(pixels, o, pi, L, pal.k);
      hx.putImageData(image, 0, 0);
    }
    canvas = hd;
  }
  if (!canvas) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const si = (artY + y) * artW + artX + x, o = (y * cw + x) * 4;
    if (!art[si * 4 + 3]) continue;
    out[o] = art[si * 4]; out[o + 1] = art[si * 4 + 1];
    out[o + 2] = art[si * 4 + 2]; out[o + 3] = art[si * 4 + 3];
    if (L) recolorPx(out, o, pi, L, pal.k);
  }
  result = { px: out, canvas, box: data.boxes[(id - 1) * data.meta.cols + col] || [0, 0, cw, ch] };
  if (recolouredHelms.size >= 24) recolouredHelms.delete(recolouredHelms.keys().next().value);
  recolouredHelms.set(key, result);
  return result;
}

function helmetPlacement(meta, box, design, set, src = S) {
  const actualSrc = (src && src.cls) ? src : (S.cls ? S : classGearCache.get(S.cls));
  const helmets = actualSrc?.[set + 'Helms'] || S[set + 'Helms'];
  const headTop = meta?.headTop ?? 75;
  if (!helmets?.meta || !box) {
    return { dx: 0, dy: 0, dw: 0, dh: 0, rotation: 0, center: [0, 0], box: box || [0, 0, 0, 0] };
  }
  const [cw, ch] = helmets.meta.frame;
  const targetCls = actualSrc?.cls || S.cls;
  const helmCls = helmets.meta.classes.includes(targetCls) ? targetCls : 'barbarian';
  const f = resolveHelmetFit(helmets.meta, helmets.placements, helmCls, design, headTop);
  const { x: dx, y: dy, scaleX: sx, scaleY: sy, rotation = 0 } = f;
  const [x0, y0, x1, y1] = box;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const mx = dx + cx * sx, my = dy + cy * sy, rad = rotation * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad), corners = [[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(([x,y]) => {
    const vx = (x - cx) * sx, vy = (y - cy) * sy;
    return [mx + vx * cos - vy * sin, my + vx * sin + vy * cos];
  });
  const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
  return { dx, dy, dw: cw * sx, dh: ch * sy, rotation,
    center: [mx, my], box: [Math.floor(Math.min(...xs)), Math.floor(Math.min(...ys)), Math.ceil(Math.max(...xs)), Math.ceil(Math.max(...ys))] };
}

function rotatedHelmetCanvas(px, frame, box, rotation) {
  const [w, h] = frame, [x0, y0, x1, y1] = box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const rad = rotation * Math.PI / 180, bw = x1 - x0, bh = y1 - y0;
  const rw = Math.max(1, Math.ceil(Math.abs(bw * Math.cos(rad)) + Math.abs(bh * Math.sin(rad))));
  const rh = Math.max(1, Math.ceil(Math.abs(bw * Math.sin(rad)) + Math.abs(bh * Math.cos(rad))));
  const c = makeCanvas(rw + 2, rh + 2), x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(rad);
  x.drawImage(toCanvas(px, w, h), -cx, -cy);
  return c;
}

function toCanvas(px, w, h) {
  const c = makeCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  return c;
}

// ------------------------------------------------------------------ the hero
const looks = new Map();
/** The hero's full-frame canvas wearing `body` and the new class-matched head overlay. */
export function heroLook(cls, body, head, src = null, outCache = looks) {
  const actualSrc = (src && src.cls === cls) ? src : (S.cls === cls && S.meta ? S : classGearCache.get(cls));
  if (!actualSrc || !actualSrc.meta || actualSrc.cls !== cls) return null;
  const bl = (body && itemLook(body, actualSrc)) || [1, 0, -1];
  const hl = head && !NO_HELM.has(cls) ? itemLook(head, actualSrc) : null;
  const set = head ? helmetSet(head, cls) : 'common';
  const hdAEntry = hiResOn() ? hdArmor(cls, bl[0], actualSrc.meta) : null;
  const hdHEntry = hiResOn() && hl ? hdHelmets(cls) : null;
  const hdA = hdAEntry?.image || null, hdH = hdHEntry?.image || null;
  const key = cls + '|' + bl[0] + '|' + bl[1] + '|' + (hl ? set + '|' + hl[0] + '|' + hl[1] : '-') + (hdA ? '|hdA' : '') + (hdH ? '|hdH' : '');
  let c = outCache.get(key);
  if (c) return c;
  const { meta } = actualSrc, [fw, fh] = meta.frame;
  c = makeCanvas(fw * HD, fh * HD);
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  if (hdA) x.drawImage(hdArmorCanvas(hdA, bl[0], bl[1], actualSrc), 0, 0);
  else x.drawImage(toCanvas(armorPixels(bl[0], bl[1], actualSrc), fw, fh), 0, 0, fw * HD, fh * HD);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.scale(HD, HD);
  c._res = HD;
  if (hl && actualSrc?.[set + 'Helms']?.meta) {
    const { px: hp, canvas: hCanvas, box } = helmetPixels(cls, hl[0], hl[1], set, actualSrc, hdH);
    const place = helmetPlacement(meta, box, hl[0], set, actualSrc), [x0,y0,x1,y1] = box;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const [hdx, hdy] = meta.armor?.head?.[bl[0] - 1] || [0, 0]; // the helmet follows this armor's head
    x.save(); x.translate(place.center[0] + hdx, place.center[1] + hdy); x.rotate(place.rotation * Math.PI / 180);
    x.scale(place.dw / actualSrc[set + 'Helms'].meta.frame[0], place.dh / actualSrc[set + 'Helms'].meta.frame[1]);
    const [hw, hh] = actualSrc[set + 'Helms'].meta.frame;
    x.drawImage(hCanvas || toCanvas(hp, hw, hh), -cx, -cy, hw, hh); x.restore();
  }
  if (outCache.size >= 32) outCache.delete(outCache.keys().next().value);
  outCache.set(key, c);
  return c;
}

/** Draw parameters of the hero canvas: feet anchor and world px per art px for a hero `spriteH` tall. */
export function heroFrame(cls, spriteH) {
  const m = gearMeta(cls);
  return m && m.headTop != null && { ax: m.frame[0] / 2 * HD, ay: m.feet * HD, k: spriteH / (m.feet - m.headTop) / HD };
}

// ------------------------------------------------------------------ icons
const icons = new Map();
function fitCanvas(src, box, w, h) {
  const [x0, y0, x1, y1] = box, bw = x1 - x0, bh = y1 - y0;
  const k = Math.min(w / bw, h / bh) * 0.94;
  const c = makeCanvas(w, h), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, x0, y0, bw, bh, (w - bw * k) / 2, (h - bh * k) / 2, bw * k, bh * k);
  return c;
}
/** Icon canvas (w x h) of a body armor or helm in its finish, or null without gear art. */
export function gearIcon(item, w = 48, h = w) {
  const l = itemLook(item);
  if (!l) return null;
  const set = helmetSet(item, S.cls);
  const key = item.slot + set + l[0] + '|' + l[1] + '|' + w + 'x' + h;
  let c = icons.get(key);
  if (!c) {
    const actualSrc = gearSrc(S.cls);
    const meta = actualSrc?.meta || S.meta;
    if (!meta || !meta.armor?.box) return null;
    if (item.slot === 'body') {
      if (!actualSrc?.armor) return null;
      c = fitCanvas(toCanvas(armorPixels(l[0], l[1], actualSrc), meta.frame[0], meta.frame[1]), meta.armor.box[l[0] - 1] || [0, 0, meta.frame[0], meta.frame[1]], w, h);
    } else {
      const helms = actualSrc?.[set + 'Helms'] || S[set + 'Helms'];
      if (!helms?.meta) return null;
      const { px, box } = helmetPixels(actualSrc?.cls || S.cls, l[0], l[1], set, actualSrc);
      const placement = helmetPlacement(meta, box, l[0], set, actualSrc);
      const rotated = rotatedHelmetCanvas(px, helms.meta.frame, box, placement.rotation);
      c = fitCanvas(rotated, [0, 0, rotated.width, rotated.height], w, h);
    }
    if (icons.size > 300) icons.clear();
    icons.set(key, c);
  }
  return c;
}

/** The hero's portrait (w x h) for the inventory, or null without gear art. */
export function heroPortrait(cls, body, head, w, h, over = null, extra = null) {
  const c0 = heroLook(cls, body, head);
  if (!c0) return null;
  const c = over || c0; // `over`: the hero holding his gear (src/gfx/heldart.js heldPortraitArgs), `extra` its box
  const actualSrc = gearSrc(cls);
  const m = gearMeta(cls) || actualSrc?.meta || S.meta;
  if (!m || !m.armor?.box) return null;
  const b = [0, Infinity, 0, 0];
  // the armor box widened by the helm's
  const ab = m.armor.box[(body ? itemLook(body, actualSrc)?.[0] || 1 : 1) - 1] || [0, 0, m.frame?.[0] || 128, m.frame?.[1] || 192];
  b[0] = ab[0]; b[1] = ab[1]; b[2] = ab[2]; b[3] = ab[3];
  if (head) {
    const set = helmetSet(head, cls);
    const hl = itemLook(head, actualSrc);
    if (hl && (actualSrc?.[set + 'Helms'] || S[set + 'Helms'])) {
      const { box } = helmetPixels(cls, hl[0], hl[1], set, actualSrc);
      const hb = helmetPlacement(m, box, hl[0], set, actualSrc).box;
      b[0] = Math.min(b[0], hb[0]); b[1] = Math.min(b[1], hb[1]);
      b[2] = Math.max(b[2], hb[2]); b[3] = Math.max(b[3], hb[3]);
    }
  }
  if (extra) { b[0] = Math.min(b[0], extra[0]); b[2] = Math.max(b[2], extra[2]); b[3] = Math.max(b[3], extra[3]); b[1] = Math.min(b[1], Math.max(extra[1], b[1] - 14)); }
  return fitCanvas(c, b.map((v) => v * HD), w, h);
}

/** A copy of canvas `c` cropped to its opaque pixels (null stays null), so a card can fill its frame with the hero. */
export function trimCanvas(c, meta = null, raster = false) {
  if (!c) return c;
  const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return c;
  const t = previewCanvas(x1 - x0 + 1, y1 - y0 + 1, raster);
  t.getContext('2d').drawImage(c, -x0, -y0);
  if (meta && meta.frame && meta.feet && meta.headTop) {
    const scale = w / meta.frame[0];
    t._bodyH = (meta.feet - meta.headTop) * scale;
    t._feetFromBottom = Math.max(0, y1 - meta.feet * scale);
    t._centerX = (meta.frame[0] / 2) * scale - x0;
  }
  return finishPreviewCanvas(t);
}

// Independent, sequential save previews: never replace the active game's gear state
// while class cards are loading. Decode one class at a time and discard full atlases
// immediately after composing its body/helm. Existing saved item looks are reused.
const savedPreviews = new Map();
let previewQueue = Promise.resolve();
export function savedGearPreview(cls, body, head, weapon = null, offhand = null, raster = false) {
  if (body && typeof body === 'object' && ('body' in body || 'head' in body || 'weapon' in body)) {
    const eq = body;
    body = eq.body;
    head = eq.head;
    weapon = eq.weapon;
    offhand = eq.offhand;
  }
  const signature = cls + (raster ? '|keep-raster|' : '|') + JSON.stringify([
    body && [body.look, body.ilvl, body.rarity, body.base],
    head && [head.look, head.ilvl, head.rarity, head.base],
    weapon && [weapon.base, weapon.rarity, weapon.ilvl, weapon.look],
    offhand && [offhand.base, offhand.rarity, offhand.ilvl, offhand.look]
  ]);
  if (savedPreviews.has(signature)) return savedPreviews.get(signature);
  const work = previewQueue.then(async () => {
    const src = await loadClassGear(cls);
    if (src && !classGearCache.has(cls)) classGearCache.set(cls, src);
    const base = heroLook(cls, body, head, src, new Map());
    if (!base) return null;
    let finalArt = base;
    if (weapon || offhand) {
      try {
        const { heldHero, loadHeld } = await import('../gfx/heldart.js');
        await loadHeld(cls, { equip: { weapon, offhand, body } });
        const held = heldHero(base, cls, { weapon, offhand, body, _preview: true });
        if (held && held.img) finalArt = held.img;
      } catch (e) {
        console.warn('Held gear preview unavailable for', cls, e);
      }
    }
    return trimCanvas(finalArt, src.meta, raster);
  });
  previewQueue = work.catch(() => {});
  const result = work.catch(e => {
    savedPreviews.delete(signature);
    console.warn('Saved hero preview unavailable for', cls, e);
    return null;
  });
  savedPreviews.set(signature, result);
  if (savedPreviews.size > 24) savedPreviews.delete(savedPreviews.keys().next().value);
  return result;
}

/**
 * Resolves the hero's full paperdoll portrait with their current equipped gear and held weapons.
 * Yields a fitted canvas portrait, or falls back to saved preview.
 */
export async function characterPaperdollPortrait(char, w = 130, h = 260) {
  if (!char || !char.classId) return null;
  const cls = char.classId;
  const eq = shownEquip(char);
  try {
    const { loadHeld, heldPortraitArgs } = await import('../gfx/heldart.js');
    await Promise.all([
      loadGearArt(cls, false),
      loadHeld(cls, { equip: eq })
    ]);
    const base = heroLook(cls, eq?.body, eq?.head);
    const held = heldPortraitArgs(base, cls, eq);
    const portrait = heroPortrait(cls, eq?.body, eq?.head, w, h, ...held);
    if (portrait) return portrait;
  } catch (e) {
    console.warn('Paperdoll portrait failed for', cls, e);
  }
  return savedGearPreview(cls, eq?.body, eq?.head, eq?.weapon, eq?.offhand);
}
