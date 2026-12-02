// TESSARIEL'S KEEP's art (docs/TESSARIELS_KEEP.md): the baked hall (assets/tiles/tkeep/, gfx/castle3dart.js loadBaked)
// and what the hero hangs in it: banners and stained glass laid onto the wall planes (one canvas each, made once, an
// ordinary prop sprite after that, so the depth sort and the Castle's occlusion treat them like any other prop), rugs
// drawn into the floor tile by tile (world/keepworld.js dressTile), the trophies' baked sprites, the Castle Keep pack's
// painted furniture, the Sacred Flame and the windows' light.
import { G } from '../state.js';
import { makeCanvas, clamp, TAU } from '../core/util.js';
import { HW, HH, camera } from '../core/view.js';
import { loadBaked, castle3dState } from './castle3dart.js';
import { glowSprite } from './vfx.js';
import { developerRecordingActive } from '../core/developer-session.js';
import { rasterizeSacredFlame, SACRED_FIRE_DIMENSIONS } from './keep-fire.mjs';

export const KEEP_DIR = 'assets/tiles/tkeep/';
export const KEEP_BAKE_VERSION = '2026-11-26-keep-raster-1';
const DECOR_DIR = KEEP_DIR + 'decor/';
const R = 2;   // decoration canvases are drawn at 2x (k = 0.5) so they stay crisp zoomed in
let A = null, loading = null;
let generation = 0;
let keepCacheDiagnostics = null;
// Static Keep decorations are uploaded once as ImageBitmaps on desktop Chromium. Keep the existing
// HTML-canvas path on touch devices and other browsers, where this optimization is not reliable.
let rasterKeepArt;
function keepRasterCanvas(w, h, source = null) {
  if (rasterKeepArt === undefined) {
    try {
      const touch = !!G.touch || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
        ('ontouchstart' in window && navigator.maxTouchPoints > 0);
      const chromium = navigator.userAgentData
        ? navigator.userAgentData.brands.some((b) => /Chromium/.test(b.brand))
        : /\bChrome\/\d/.test(navigator.userAgent);
      rasterKeepArt = !touch && chromium && !globalThis.VELSCOUR_NO_RASTER &&
        !/[?&]noraster\b/.test(location.search) && typeof OffscreenCanvas === 'function' &&
        'transferToImageBitmap' in OffscreenCanvas.prototype;
    } catch { rasterKeepArt = false; }
  }
  if (!rasterKeepArt) return makeCanvas(w, h);
  try {
    const c = new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
    if (!c.getContext('2d', { willReadFrequently: !!source })) return makeCanvas(w, h);
    c._keepRaster = true;
    return c;
  } catch { return makeCanvas(w, h); }
}
function finishKeepCanvas(canvas) {
  if (!canvas?._keepRaster || typeof canvas.transferToImageBitmap !== 'function') return canvas;
  try { return canvas.transferToImageBitmap(); } catch { return canvas; }
}
export function resetKeepCacheDiagnostics() { keepCacheDiagnostics = { loads: 0, cachedLoads: 0, inFlightJoins: 0, releases: 0, cacheEvictions: 0, spriteCacheHits: 0, spriteCacheMisses: 0, residentSpritesAtRelease: 0, brazierFrameSetsBaked: 0, brazierFramesBaked: 0, brazierFrameBakeMs: 0, sacredFlameRasterUpdates: 0, sacredFlameRasterMs: 0, lightShaftBakes: 0, lightShaftBakeMs: 0, lightShaftDraws: 0, lightShaftDrawMs: 0 }; }
export function keepCacheDiagnosticReport() { return keepCacheDiagnostics ? { ...keepCacheDiagnostics, recordingActive: developerRecordingActive(), residentSpritesNow: A?.cache?.size || 0, assetsResident: !!A, loadInFlight: !!loading, brazierFireCacheEntries: brazierFireFrames.size } : { enabled: false }; }
const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

/** Everything the keep draws: the baked set, the decor atlases, the Castle Keep pack's props. Safe to call again. */
export function loadKeepArt() {
  // The baked pages are shared with Castle/Skyship and may be replaced while the Keep pack is cached.
  if (A && A.baked !== castle3dState()) { clearKeepCache(A); A = null; loading = null; generation++; }
  if (A) { if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.cachedLoads++; return Promise.resolve(A); }
  if (loading) { if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.inFlightJoins++; return loading; }
  if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.loads++;
  const requestGeneration = generation;
  const pending = Promise.all([
    loadBaked(KEEP_DIR, KEEP_BAKE_VERSION),
    fetch(DECOR_DIR + 'decor.json').then((r) => r.json()),
    loadImg(DECOR_DIR + 'banners.webp'), loadImg(DECOR_DIR + 'glass.webp'), loadImg(DECOR_DIR + 'rugs.webp'),
    loadImg('assets/tiles/castle_keep/scatter.webp'), fetch('assets/tiles/castle_keep/pack.json').then((r) => r.json()),
    fetch(KEEP_DIR + 'brazier_front.json').then((r) => r.json()).then((f) => loadImg(f.png).then((img) => ({ ...f, img }))).catch(() => null),
  ]).then(([baked, meta, banners, glass, rugs, scat, pack, front]) => {
    // Tessariel's Azure/Ivory and The Ember's Blue/White are replaced in their
    // original atlas frames, so all callers (including saved decoration IDs)
    // resolve the new art through the same established atlas path.
    const art = { baked, meta, banners, glass, rugs, scat, pack, front, cache: new Map() };
    // A load that finishes after leaving the Keep may satisfy its old caller, but must not repopulate the live cache.
    if (requestGeneration === generation) A = art;
    return art;
  }).catch((e) => { if (requestGeneration === generation) loading = null; throw e; });
  loading = pending;
  return loading;
}
export const keepArt = () => A;
function clearKeepCache(art) {
  for (const sprite of art?.cache?.values?.() || []) (sprite?.img || sprite?.spr?.img)?.close?.();
  art?.cache?.clear?.();
}
/** Release Keep-owned canvases and let the shared baked pages reload on the next visit. */
export function releaseKeepArt() {
  generation++;
  if (developerRecordingActive() && keepCacheDiagnostics) { keepCacheDiagnostics.releases++; keepCacheDiagnostics.residentSpritesAtRelease += A?.cache?.size || 0; keepCacheDiagnostics.cacheEvictions += A?.cache?.size || 0; }
  clearKeepCache(A);
  A = null;
  loading = null;
}

// ------------------------------------------------------------------ helpers
const ground = (x, y, lv) => [(x - y) * HW, (x + y) * HH - lv * 4];
/** A canvas covering world-px box [x0, y0, x1, y1] at R, and the sprite record for a prop standing at ground point g. */
function spriteCanvas(box, g, draw) {
  const [x0, y0, x1, y1] = box.map((v, i) => (i < 2 ? Math.floor(v) - 2 : Math.ceil(v) + 2));
  const c = keepRasterCanvas(Math.max(2, (x1 - x0) * R), Math.max(2, (y1 - y0) * R)), x = c.getContext('2d');
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  draw(x, x0, y0);
  const w = c.width, h = c.height;
  return { img: finishKeepCanvas(c), sx: 0, sy: 0, w, h, ox: (x0 - g[0]) * R, oy: (y0 - g[1]) * R };
}
/** The corner, along and down vectors (world px) of a w-wide face rect on plane `axis` = c, from level zt down to zb.
 *  A face along x (plane y = c) faces +y; one along y (plane x = c) faces +x; both read left to right on screen. */
function facePlane(axis, a, c, w, zt, zb) {
  if (axis === 'x') { const [ox, oy] = ground(a - w / 2, c, zt); return { O: [ox, oy], U: [HW * w, HH * w], V: [0, 4 * (zt - zb)] }; }
  const [ox, oy] = ground(c, a + w / 2, zt);
  return { O: [ox, oy], U: [HW * w, -HH * w], V: [0, 4 * (zt - zb)] };
}
const rectOf = (P) => { const xs = [P.O[0], P.O[0] + P.U[0], P.O[0] + P.V[0], P.O[0] + P.U[0] + P.V[0]], ys = [P.O[1], P.O[1] + P.U[1], P.O[1] + P.V[1], P.O[1] + P.U[1] + P.V[1]]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
/** Draw atlas rect r of img onto face P (canvas origin x0, y0, scale R). */
function onFace(x, img, r, P, x0, y0) {
  const [sx, sy, sw, sh] = r;
  x.setTransform(R * P.U[0] / sw, R * P.U[1] / sw, R * P.V[0] / sh, R * P.V[1] / sh, R * (P.O[0] - x0), R * (P.O[1] - y0));
  x.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  x.setTransform(1, 0, 0, 1, 0, 0);
}
const findMeta = (list, id) => list.find((d) => d.id === id);
/** Average colour of an atlas rect (for a window's glow). */
function avgColour(img, r) {
  const c = makeCanvas(8, 8), x = c.getContext('2d'); x.drawImage(img, r[0], r[1], r[2], r[3], 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data; let rr = 0, gg = 0, bb = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100) { rr += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
  n ||= 1; const k = 255 / Math.max(1, Math.max(rr, gg, bb) / n);
  return `rgb(${Math.round(rr / n * k * 0.9)},${Math.round(gg / n * k * 0.9)},${Math.round(bb / n * k * 0.9)})`;
}

// ------------------------------------------------------------------ banners
/** A banner hung on face slot `s` (layout anchors.banners) as a prop sprite: its height from the cloth's own aspect. */
export function bannerSprite(id, s, standLv) {
  const m = A && findMeta(A.meta.banners, id);
  if (!m) return null;
  const key = 'b|' + id + '|' + s.axis + s.a + s.c + s.z0;
  if (A.cache.has(key)) { if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheHits++; return A.cache.get(key); }
  if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheMisses++;
  const [, , rw, rh] = m.r, w = s.w, faceLen = w * Math.hypot(HW, HH), hLv = Math.min(s.z0 - s.z1 + 6, faceLen * (rh / rw) / 4);
  const zt = s.z0, zb = zt - hLv;
  const P = facePlane(s.axis, s.a, s.c + 0.04, w, zt, zb);
  const g = s.axis === 'x' ? ground(s.a, s.c + 0.08, standLv) : ground(s.c + 0.08, s.a, standLv);
  const box = rectOf(P); box[0] -= 6; box[2] += 6; box[3] += 6;
  const spr = spriteCanvas(box, g, (x, x0, y0) => {
    const img = m.img || A.banners;
    // its shadow on the stone, then the cloth, shaded darker toward its foot and at the edges
    x.globalAlpha = 0.38; x.filter = 'brightness(0)';
    onFace(x, img, m.r, { O: [P.O[0] + 2.5, P.O[1] + 2], U: P.U, V: P.V }, x0, y0);
    x.filter = 'none'; x.globalAlpha = 1;
    onFace(x, img, m.r, P, x0, y0);
    x.globalCompositeOperation = 'source-atop';
    const gr = x.createLinearGradient(0, 0, 0, x.canvas.height);
    gr.addColorStop(0, 'rgba(255,240,210,0.06)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.34)');
    x.fillStyle = gr; x.fillRect(0, 0, x.canvas.width, x.canvas.height);
    x.globalCompositeOperation = 'source-over';
  });
  A.cache.set(key, spr);
  return spr;
}

// ------------------------------------------------------------------ stained glass
/** A window's glass laid into its opening (layout anchors.windows), lit from behind; the great window takes two panes. */
export function glassSprite(id, win, standLv) {
  const m = A && findMeta(A.meta.glass, id);
  if (!m) return null;
  const key = 'g|' + id + '|' + win.axis + win.a;
  if (A.cache.has(key)) { if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheHits++; return A.cache.get(key); }
  if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheMisses++;
  const panes = win.wide ? 2 : 1, gap = win.wide ? 0.22 : 0, pw = (win.w - gap * (panes - 1)) / panes;
  const g = win.axis === 'x' ? ground(win.a, win.c + 0.1, standLv) : ground(win.c + 0.1, win.a, standLv);
  const all = []; for (let p = 0; p < panes; p++) all.push(facePlane(win.axis, win.a - win.w / 2 + pw / 2 + p * (pw + gap), win.c + 0.02, pw, win.z1 + 1.2, win.z0 - 0.2));
  const boxes = all.map(rectOf), box = [Math.min(...boxes.map((b) => b[0])) - 18, Math.min(...boxes.map((b) => b[1])) - 18, Math.max(...boxes.map((b) => b[2])) + 18, Math.max(...boxes.map((b) => b[3])) + 18];
  const col = avgColour(A.glass, m.r);
  const spr = spriteCanvas(box, g, (x, x0, y0) => {
    // a soft bloom of the glass's colour round the opening, the glass, then the glass again added for its light
    const cx = ((box[0] + box[2]) / 2 - x0) * R, cy = ((box[1] + box[3]) / 2 - y0) * R;
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.22;
    x.drawImage(glowSprite(col), cx - (box[2] - box[0]) * R * 0.62, cy - (box[3] - box[1]) * R * 0.6, (box[2] - box[0]) * R * 1.24, (box[3] - box[1]) * R * 1.2);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    for (const P of all) onFace(x, A.glass, m.r, P, x0, y0);
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.28;
    for (const P of all) onFace(x, A.glass, m.r, P, x0, y0);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  });
  spr.glow = col;
  A.cache.set(key, spr);
  return spr;
}

// ------------------------------------------------------------------ rugs
/** A runner laid on rect [x0, y0, x1, y1] (tiles) at level lv: one canvas in world px, gold-bordered, tiled with the
 *  weave one repeat a tile. The floor draws it tile by tile, each clipped to its own diamond. */
export function rugCanvas(id, rect) {
  const m = A && findMeta(A.meta.rugs, id);
  if (!m) return null;
  const key = 'r|' + id + '|' + rect.x0 + rect.y0 + rect.x1 + rect.y1;
  if (A.cache.has(key)) { if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheHits++; return A.cache.get(key); }
  if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheMisses++;
  const { x0, y0, x1, y1 } = rect, z = rect.z || 0;
  const pts = [ground(x0, y0, z), ground(x1, y0, z), ground(x1, y1, z), ground(x0, y1, z)];
  const bx0 = Math.floor(Math.min(...pts.map((p) => p[0]))) - 2, by0 = Math.floor(Math.min(...pts.map((p) => p[1]))) - 2;
  const bx1 = Math.ceil(Math.max(...pts.map((p) => p[0]))) + 2, by1 = Math.ceil(Math.max(...pts.map((p) => p[1]))) + 2;
  const c = keepRasterCanvas((bx1 - bx0) * R, (by1 - by0) * R), x = c.getContext('2d');
  // the weave: pattern space (u, v) in tiles -> world px, one 192 px swatch per tile
  const sw = makeCanvas(m.r[2], m.r[3]); sw.getContext('2d').drawImage(A.rugs, m.r[0], m.r[1], m.r[2], m.r[3], 0, 0, m.r[2], m.r[3]);
  const pat = x.createPattern(sw, 'repeat'), s = 1 / m.r[2];
  pat.setTransform(new DOMMatrix([HW * s * R, HH * s * R, -HW * s * R, HH * s * R, (pts[0][0] - bx0) * R, (pts[0][1] - by0) * R]));
  const poly = (inset) => {
    const q = [ground(x0 + inset, y0 + inset, z), ground(x1 - inset, y0 + inset, z), ground(x1 - inset, y1 - inset, z), ground(x0 + inset, y1 - inset, z)];
    x.beginPath(); q.forEach(([px, py], i) => (i ? x.lineTo((px - bx0) * R, (py - by0) * R) : x.moveTo((px - bx0) * R, (py - by0) * R))); x.closePath();
  };
  x.fillStyle = 'rgba(0,0,0,0.35)'; poly(-0.05); x.fill();
  x.fillStyle = pat; poly(0.02); x.fill();
  x.globalCompositeOperation = 'screen'; x.fillStyle = 'rgba(70,64,52,0.9)'; poly(0.02); x.fill(); x.globalCompositeOperation = 'source-over';   // lifts the dark weaves, so a blue runner reads as blue on the floor
  x.lineWidth = 2.2 * R; x.strokeStyle = '#a8843c'; poly(0.13); x.stroke();
  x.lineWidth = 0.8 * R; x.strokeStyle = '#e8cc7a'; poly(0.13); x.stroke();
  x.lineWidth = 1 * R; x.strokeStyle = 'rgba(30,20,8,0.6)'; poly(0.03); x.stroke();
  const out = { img: finishKeepCanvas(c), x0: bx0, y0: by0, w: bx1 - bx0, h: by1 - by0, rect };
  A.cache.set(key, out);
  return out;
}
/** Draw the part of rug r over tile (tx, ty) at its level: the rug clipped to that tile's diamond. */
export function drawRugTile(ctx, r, tx, ty, lv) {
  const [px, py] = ground(tx, ty, lv);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(px, py - 0.3); ctx.lineTo(px + HW + 0.3, py + HH); ctx.lineTo(px, py + 2 * HH + 0.3); ctx.lineTo(px - HW - 0.3, py + HH); ctx.closePath(); ctx.clip();
  ctx.drawImage(r.img, r.x0, r.y0, r.w, r.h);
  ctx.restore();
}

// ------------------------------------------------------------------ trophies and furniture
/** A trophy's baked sprite (data/keepart.js art id), as a prop sprite record and its k. */
export function trophySprite(art) {
  const st = castle3dState(), S = st && st.sprites && st.sprites['trophy_' + art];
  if (!S) return null;
  const [pg, sx, sy, w, h, ox, oy] = S.f[0];
  return { spr: { img: st.imgs[pg], sx, sy, w, h, ox: ox * S.S, oy: oy * S.S }, k: 1 / S.S };
}
/** A baked Keep sprite by name, using the same pivot and scale as the shared castle bake. */
export function bakedSprite(name) {
  const st = castle3dState(), S = st?.sprites?.[name];
  if (!S) return null;
  const [pg, sx, sy, w, h, ox, oy] = S.f[0];
  return { spr: { img: st.imgs[pg], sx, sy, w, h, ox: ox * S.S, oy: oy * S.S }, k: 1 / S.S };
}
/** A painted Castle Keep prop by name (assets/tiles/castle_keep/pack.json scatter), at the packs' scale. */
export function keepProp(name) {
  const s = A && A.pack.scatter.find((q) => q.name === name);
  if (!s) return null;
  return { spr: { img: A.scat, sx: s.x, sy: s.y, w: s.w, h: s.h, ox: s.ox, oy: s.oy }, k: 64 / A.pack.tile[0] };
}

const FIRE = {
  sacred: { out: ['#35d24c', '#0f6a2c'], mid: ['#d6ff84', '#3fe050'], core: ['#fffbe6', '#ffe27a'], glow: '#7dff5a', spark: ['#b8ff70', '#fff4b0'] },
  ember: { out: ['#f0701c', '#8a2408'], mid: ['#ffc848', '#f0781c'], core: ['#fff6d0', '#ffd860'], glow: '#ff9a40', spark: ['#ffb050', '#fff0b0'] },
};
function fireTongue(ctx, x, y, w, h, t, ph) {
  const N = 9;
  ctx.beginPath(); ctx.moveTo(x - w, y);
  for (let side = -1; side <= 1; side += 2) for (let k = 1; k <= N; k++) {
    const q = side < 0 ? k / N : 1 - k / N;
    const prof = (q < 0.18 ? 0.8 + q / 0.18 * 0.2 : Math.pow((1 - q) / 0.82, 0.78)) * (1 + 0.2 * Math.sin(q * 8 - t * 9 + ph + side));
    const sway = Math.sin(t * 2.6 + ph + q * 2.4) * q * w * 0.9 + Math.sin(t * 6.1 + ph * 2 + q * 5) * q * w * 0.32;
    ctx.lineTo(x + sway + side * w * prof, y - q * h);
  }
  ctx.closePath(); ctx.fill();
}
// Brazier body flames are a tiny finite set of palette/size/seed combinations.
// Rasterizing their animation frames once removes gradients and paths from
// the per-frame Keep draw while retaining the existing flame shape and sparks.
const brazierFireFrames = new Map();
function getBrazierFireFrames(h, w, pal, seed) {
  const key = `${pal}|${h}|${w}|${seed}`;
  if (brazierFireFrames.has(key)) return brazierFireFrames.get(key);
  const bakeStarted = developerRecordingActive() && keepCacheDiagnostics ? performance.now() : 0;
  const P = FIRE[pal] || FIRE.ember, count = 24;
  const padX = Math.ceil(w * 4.5), top = Math.ceil(h * 1.45), bottom = Math.ceil(h * 0.35);
  const frames = [];
  for (let i = 0; i < count; i++) {
    const t = i / count, canvas = keepRasterCanvas(padX * 2, top + bottom), g = canvas.getContext('2d');
    const x = padX, y = top;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.3 + Math.sin(t * 3.1 + seed) * 0.05;
    g.drawImage(glowSprite(P.glow), x - w * 4.2, y - h * 1.25, w * 8.4, h * 1.55);
    g.globalCompositeOperation = 'source-over';
    const grad = (colors, height) => {
      const gradient = g.createLinearGradient(0, y, 0, y - height);
      gradient.addColorStop(0, colors[0]); gradient.addColorStop(0.7, colors[1]); gradient.addColorStop(1, colors[1] + '66');
      return gradient;
    };
    const layer = (n, spread, hk, wk, colors, alpha, off) => {
      g.fillStyle = grad(colors, h * hk * 1.08); g.globalAlpha = alpha;
      for (let j = 0; j < n; j++) {
        const u = n > 1 ? j / (n - 1) * 2 - 1 : 0, phase = seed + off + j * 2.39;
        fireTongue(g, x + u * w * spread, y, w * wk * (1 - Math.abs(u) * 0.25),
          h * hk * (1 - Math.abs(u) * 0.42) * (0.9 + 0.1 * Math.sin(t * 5.3 + phase * 1.7)), t, phase);
      }
    };
    layer(5, 0.6, 1, 0.62, P.out, 0.96, 0);
    layer(4, 0.42, 0.78, 0.46, P.mid, 0.97, 1.3);
    layer(3, 0.22, 0.52, 0.36, P.core, 1, 2.1);
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5;
    g.drawImage(glowSprite(P.core[1]), x - w * 1.5, y - h * 0.5, w * 3, h * 0.6);
    frames.push({ img: finishKeepCanvas(canvas), x, y, w: padX * 2, h: top + bottom });
  }
  brazierFireFrames.set(key, frames);
  if (keepCacheDiagnostics) {
    keepCacheDiagnostics.brazierFrameSetsBaked++;
    keepCacheDiagnostics.brazierFramesBaked += frames.length;
    if (bakeStarted) keepCacheDiagnostics.brazierFrameBakeMs += performance.now() - bakeStarted;
  }
  return frames;
}
/** Bake the finite Keep brazier animations while the entry loading screen still owns the frame. */
export async function prewarmKeepFireFrames(braziers = []) {
  let warmed = 0;
  for (let index = 0; index < braziers.length; index++) {
    const [x, y] = braziers[index];
    const before = brazierFireFrames.size;
    getBrazierFireFrames(30, 9, 'ember', x * 7 + y);
    warmed += brazierFireFrames.size - before;
    // Let the loading screen paint between independent brazier atlases, while
    // keeping all expensive rasterization outside active gameplay frames.
    if (index + 1 < braziers.length) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return warmed;
}
/** A warm Ember flame on the Keep's wall braziers. */
export function drawFire(ctx, x, y, t, h, w, pal = 'sacred', seed = 0, sparks = 0) {
  const P = FIRE[pal] || FIRE.ember;
  const frames = getBrazierFireFrames(h, w, pal, seed);
  const frame = frames[((Math.floor(t * frames.length) % frames.length) + frames.length) % frames.length];
  ctx.save(); ctx.drawImage(frame.img, x - frame.x, y - frame.y, frame.w, frame.h);
  for (let i = 0; i < sparks; i++) { const f = (t * (0.22 + (i % 5) * 0.03) + i * 0.618 + seed), u = f - Math.floor(f), a = i * 2.39 + seed;
    ctx.globalAlpha = (1 - u) * (1 - u) * 0.95; ctx.fillStyle = P.spark[i % 3 ? 0 : 1]; ctx.fillRect(x + Math.sin(a + t * 1.3 + u * 4) * (w * 0.5 + u * w * 1.6), y - h * (0.3 + u * 1.25), 1 + (i % 3 === 0), 1 + (i % 3 === 0)); }
  ctx.restore();
}

/** The Keeper's chandelier, with baked candle offsets attached for its small animated flames. */
export function chandelierSprite() {
  const r = bakedSprite('chandelier');
  const st = castle3dState();
  return r && { ...r, candles: st?.idx?.candles || [] };
}

/** A subdued, raster-cached silhouette for an unearned trophy on its empty plinth. */
export function ghostSprite(art) {
  const r = trophySprite(art);
  if (!r || !A) return null;
  const key = 'ghost|' + art;
  if (A.cache.has(key)) { if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheHits++; return A.cache.get(key); }
  if (developerRecordingActive() && keepCacheDiagnostics) keepCacheDiagnostics.spriteCacheMisses++;
  const s = r.spr, c = keepRasterCanvas(s.w, s.h, s.img), x = c.getContext('2d');
  x.filter = 'grayscale(1) contrast(0.8) brightness(1.25)'; x.drawImage(s.img, s.sx, s.sy, s.w, s.h, 0, 0, s.w, s.h); x.filter = 'none';
  x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(120,128,140,0.28)'; x.fillRect(0, 0, s.w, s.h);
  const img = finishKeepCanvas(c);
  const out = { spr: { img, sx: 0, sy: 0, w: s.w, h: s.h, ox: s.ox, oy: s.oy }, k: r.k };
  A.cache.set(key, out);
  return out;
}

/** Restore the near edge of the Sacred Flame's brazier over the animated fire. Its mask and pieces come from the same
 *  Keep bake, so this overlay shares world coordinates and stays aligned at every camera zoom. */
export function brazierFront() {
  const F = A?.front, st = F && castle3dState();
  if (!F || !st || st.dir !== KEEP_DIR || st.S !== F.S) return null;
  const key = 'front';
  if (A.cache.has(key)) return A.cache.get(key);
  const c = keepRasterCanvas(F.w, F.h, st.imgs[0]), x = c.getContext('2d'), W = st.idx.W;
  for (const tile of F.tiles || []) for (const id of [st.base.get(tile), st.over.get(tile)]) {
    if (id === undefined) continue;
    const [pg, sx, sy, w, h, ox, oy] = st.pieces[id], tx = tile % W, ty = (tile / W) | 0;
    x.drawImage(st.imgs[pg], sx, sy, w, h, Math.round((ox + (tx - ty) * HW) * st.S) - F.x,
      Math.round((oy + (tx + ty) * HH) * st.S) - F.y, w, h);
  }
  x.globalCompositeOperation = 'destination-in'; x.drawImage(F.img, 0, 0);
  const out = { img: finishKeepCanvas(c), x: F.x / st.S, y: F.y / st.S, w: F.w / st.S, h: F.h / st.S };
  A.cache.set(key, out);
  return out;
}
export function drawBrazierFront(ctx) { const f = brazierFront(); if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h); }

/** Light animated candle flames on the Keep's chandeliers and candelabra. */
export function drawCandle(ctx, x, y, t, seed = 0) {
  const f = Math.sin(t * 11 + seed * 3) * 0.5 + Math.sin(t * 17 + seed) * 0.3;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 + f * 0.1;
  ctx.drawImage(glowSprite('#ffb050'), x - 13, y - 16, 26, 26); ctx.restore();
  ctx.save(); ctx.fillStyle = '#ff9a30'; ctx.beginPath(); ctx.ellipse(x, y - 2.6 - f * 0.5, 1.5, 3.2 + f * 0.6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff0a8'; ctx.beginPath(); ctx.ellipse(x, y - 1.8, 0.8, 1.7, 0, 0, TAU); ctx.fill(); ctx.restore();
}

/** Draw a group of candles with one glow blend pass and one flame pass. */
export function drawCandles(ctx, points, x, y, t, seedBase = 0) {
  if (!points?.length) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < points.length; i++) {
    const [dx, dy, seedOffset = 0] = points[i], seed = seedBase + (seedOffset || i);
    const f = Math.sin(t * 11 + seed * 3) * 0.5 + Math.sin(t * 17 + seed) * 0.3;
    ctx.globalAlpha = 0.5 + f * 0.1;
    ctx.drawImage(glowSprite('#ffb050'), x + dx - 13, y + dy - 16, 26, 26);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  for (let i = 0; i < points.length; i++) {
    const [dx, dy, seedOffset = 0] = points[i], seed = seedBase + (seedOffset || i);
    const f = Math.sin(t * 11 + seed * 3) * 0.5 + Math.sin(t * 17 + seed) * 0.3;
    ctx.fillStyle = '#ff9a30'; ctx.beginPath(); ctx.ellipse(x + dx, y + dy - 2.6 - f * 0.5, 1.5, 3.2 + f * 0.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff0a8'; ctx.beginPath(); ctx.ellipse(x + dx, y + dy - 1.8, 0.8, 1.7, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ the Sacred Flame
// Deterministic noise drives the upstream pixel-fire animation without allocating particles each frame.
const { width: FW, bodyHeight: FH, height: FIRE_HEIGHT, stepRate: FIRE_STEP_RATE } = SACRED_FIRE_DIMENSIONS;
let fireCanvas = null, firePixels = null, fireCtx = null, fireStep = -1, fireK = -1;
function drawPixelFire(ctx, x, y, t, k) {
  if (!fireCanvas) { fireCanvas = makeCanvas(FW, FIRE_HEIGHT); fireCtx = fireCanvas.getContext('2d', { willReadFrequently: true }); firePixels = fireCtx.createImageData(FW, FIRE_HEIGHT); }
  const step = Math.floor(t * FIRE_STEP_RATE);
  if (step !== fireStep || Math.abs(k - fireK) > 0.02) {
    fireStep = step; fireK = k;
    const rasterStarted = developerRecordingActive() && keepCacheDiagnostics ? performance.now() : 0;
    rasterizeSacredFlame(firePixels.data, k, step);
    if (keepCacheDiagnostics) {
      keepCacheDiagnostics.sacredFlameRasterUpdates++;
      if (rasterStarted) keepCacheDiagnostics.sacredFlameRasterMs += performance.now() - rasterStarted;
    }
    fireCtx.putImageData(firePixels, 0, 0);
  }
  const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(fireCanvas, x - FW * k, y - FH * 2 * k, FW * 2 * k, FIRE_HEIGHT * 2 * k); ctx.imageSmoothingEnabled = sm;
  for (let i = 0; i < 22; i++) { const f = (t * (0.2 + (i % 5) * 0.035) + i * 0.618) % 1, a = i * 2.39, s = i % 4 === 0 ? 3 : 2;
    ctx.globalAlpha = (1 - f) * (1 - f); ctx.fillStyle = i % 3 ? '#b8ff70' : '#fff4b0';
    ctx.fillRect(Math.round(x + Math.sin(a + t * 1.2 + f * 5) * (10 + f * 30) * k), Math.round(y - (64 + f * 140) * k), s, s); }
  ctx.globalAlpha = 1;
}
/** Upstream pixel-art Sacred Flame. The optional front callback restores the baked brazier rim over the fire. */
export function drawSacredFlame(ctx, x, y, t, k = 1, front = null) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(0, y, 0, y - 260 * k);
  g.addColorStop(0, 'rgba(150,255,120,0.20)'); g.addColorStop(0.5, 'rgba(150,255,120,0.07)'); g.addColorStop(1, 'rgba(150,255,120,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 16 * k, y); ctx.lineTo(x - 30 * k, y - 260 * k); ctx.lineTo(x + 30 * k, y - 260 * k); ctx.lineTo(x + 16 * k, y); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.26 + Math.sin(t * 3.1) * 0.04; ctx.drawImage(glowSprite('#7dff5a'), x - 80 * k, y - 170 * k, 160 * k, 200 * k); ctx.restore();
  drawPixelFire(ctx, x, y + 4, t, k);
  const motes = (far) => { ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) { const a = t * (i % 2 ? 0.9 : -0.6) + i * TAU / 12, r = i % 2 ? 44 : 34, lift = 14 + (i % 3) * 16 + Math.sin(t * 1.3 + i) * 4;
      if ((Math.sin(a) < 0) !== far) continue; ctx.globalAlpha = (far ? 0.3 : 0.9) * (0.7 + 0.3 * Math.sin(t * 3 + i * 1.7));
      ctx.drawImage(glowSprite(i % 3 ? '#b8ff70' : '#fff0a0'), x + Math.cos(a) * r * k - 5, y - lift * k + Math.sin(a) * r * 0.45 * k - 5, 10, 10); }
    ctx.restore(); };
  motes(true); if (front) front(ctx); motes(false);
}

// ------------------------------------------------------------------ the windows' light
/** Shafts of coloured light from the windows down into the hall, laid over everything very faintly (lighter). */
const keepShaftBake = new WeakMap();
function bakeKeepShafts(windows) {
  const cached = keepShaftBake.get(windows);
  if (cached) return cached;
  const bakeStarted = developerRecordingActive() && keepCacheDiagnostics ? performance.now() : 0;
  const quads = windows.flatMap((win) => win.glow ? win.shaft.map((q) => ({ glow: win.glow, q })) : []);
  if (!quads.length) return null;
  const x0 = Math.floor(Math.min(...quads.flatMap(({ q }) => [q[0][0], q[1][0], q[2][0], q[3][0]])));
  const y0 = Math.floor(Math.min(...quads.flatMap(({ q }) => [q[0][1], q[1][1], q[2][1], q[3][1]])));
  const x1 = Math.ceil(Math.max(...quads.flatMap(({ q }) => [q[0][0], q[1][0], q[2][0], q[3][0]])));
  const y1 = Math.ceil(Math.max(...quads.flatMap(({ q }) => [q[0][1], q[1][1], q[2][1], q[3][1]])));
  const scale = 0.25, img = makeCanvas(Math.max(1, Math.ceil((x1 - x0) * scale)), Math.max(1, Math.ceil((y1 - y0) * scale))), g = img.getContext('2d');
  g.scale(scale, scale); g.translate(-x0, -y0); g.globalCompositeOperation = 'lighter';
  for (const { glow, q } of quads) {
    const gr = g.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]);
    gr.addColorStop(0, glow.replace('rgb', 'rgba').replace(')', ',0.06)')); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); q.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fill();
  }
  const result = { img, x0, y0, w: x1 - x0, h: y1 - y0, scale };
  keepShaftBake.set(windows, result);
  if (keepCacheDiagnostics) {
    keepCacheDiagnostics.lightShaftBakes++;
    if (bakeStarted) keepCacheDiagnostics.lightShaftBakeMs += performance.now() - bakeStarted;
  }
  return result;
}
/** Bake the static Keep window-light raster while the entry loading screen is still active. */
export async function prewarmKeepLightShafts(windows = []) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  return bakeKeepShafts(windows);
}
export function drawLightShafts(ctx, world, t) {
  const w = world.keepWindows;
  if (!w || G.settings?.reduceFlashing) return;
  const bake = bakeKeepShafts(w);
  if (!bake) return;
  const vr = camera.viewRect(40);
  const x0 = Math.max(bake.x0, vr.x0), y0 = Math.max(bake.y0, vr.y0);
  const x1 = Math.min(bake.x0 + bake.w, vr.x1), y1 = Math.min(bake.y0 + bake.h, vr.y1);
  if (x1 <= x0 || y1 <= y0) return;
  const drawStarted = developerRecordingActive() && keepCacheDiagnostics ? performance.now() : 0;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 1 + Math.sin(t * 0.6) / 3;
  const sx = (x0 - bake.x0) * bake.scale, sy = (y0 - bake.y0) * bake.scale;
  ctx.drawImage(bake.img, sx, sy, (x1 - x0) * bake.scale, (y1 - y0) * bake.scale, x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = '#fff6d8';
  for (const s of w) {
    if (!s.glow) continue;
    for (const q of s.shaft) {
      const x0 = Math.min(q[0][0], q[3][0]), x1 = Math.max(q[1][0], q[2][0]);
      const y0 = Math.min(q[0][1], q[1][1]), y1 = Math.max(q[2][1], q[3][1]);
      if (x1 < vr.x0 || x0 > vr.x1 || y1 < vr.y0 || y0 > vr.y1) continue;
      for (let i = 0; i < 7; i++) {
        const u = 0.12 + 0.76 * ((i * 0.381 + s.phase * 0.17 + Math.sin(t * 0.21 + i * 1.9) * 0.06) % 1), v = (t * (0.018 + (i % 3) * 0.007) + i * 0.23 + s.phase) % 1;
        const ax = q[0][0] + (q[1][0] - q[0][0]) * u, ay = q[0][1] + (q[1][1] - q[0][1]) * u;
        const bx = q[3][0] + (q[2][0] - q[3][0]) * u, by = q[3][1] + (q[2][1] - q[3][1]) * u;
        ctx.globalAlpha = Math.sin(v * Math.PI) * (0.35 + 0.25 * Math.sin(t * 1.7 + i * 2.1));
        ctx.fillRect(ax + (bx - ax) * v + Math.sin(t * 0.7 + i) * 3, ay + (by - ay) * v, 1.5, 1.5);
      }
    }
  }
  ctx.restore();
  if (keepCacheDiagnostics) {
    keepCacheDiagnostics.lightShaftDraws++;
    if (drawStarted) keepCacheDiagnostics.lightShaftDrawMs += performance.now() - drawStarted;
  }
}
/** The shaft polygons (world px) of a window: the opening's foot swept down and out along the light. */
export function windowShaft(win) {
  // the light comes into the hall: +y off the north wall, +x off the west; s along the wall, d out from it
  const hw = win.w / 2 * 0.8, reach = 9, drop = win.z0 + 4;
  const P = (s, d, lv) => (win.axis === 'x' ? ground(win.a + s, win.c + d, lv) : ground(win.c + d, win.a + s, lv));
  return [[P(-hw, 0.1, win.z1 - 6), P(hw, 0.1, win.z1 - 6), P(hw * 1.3, reach, Math.max(0, win.z0 - drop)), P(-hw * 1.3, reach, Math.max(0, win.z0 - drop))]];
}
export { clamp, TAU };
