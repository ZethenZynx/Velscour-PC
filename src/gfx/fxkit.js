// The spell effects' shared kit (docs/SPELL_FX.md): cached sprites (hot cores, soft rings, textured puffs, flame tongues,
// anamorphic streaks, star flares), branching lightning, ribbons, value noise and curl, the screen-space distortion pass
// (shockwave refraction, lensing, heat shimmer) and small helpers the effect files share.
import { G } from '../state.js';
import { TAU, rand, randi, clamp, colourSprites, makeCanvas, mixHex, shade } from '../core/util.js';
import { isoX, isoY, HW, HH } from '../core/view.js';
import { glowSprite, addLight, addEffect, spawn as spawnP } from './vfx.js';

export { glowSprite };
export const ISO = HH / HW; // a floor circle's squash
export const R2PX = HW * 1.41; // tiles of radius -> world px on the ground ellipse's long axis
/** world px of a tile point lifted z px */
export const px = (x, y) => isoX(x, y);
export const py = (x, y, z = 0) => isoY(x, y) - z;
export const lowFx = () => !!G.touch; // phones: fewer particles, no distortion passes beyond the budget
export const fxN = (n) => Math.max(1, Math.round(n * (G.touch ? 0.5 : 1)));
export function flash(a) { if (!G.settings?.reduceFlashing) G.flash = Math.max(G.flash || 0, a); }
/** a beat of hit-stop on a big landing (the game holds still s seconds; capped) */
export function hitStop(s) { G.hitStop = Math.max(G.hitStop || 0, Math.min(0.06, s)); }
/** one language for every monster's attack: this red-orange, a dark hairline round it, never used by the hero's spells */
export const HOSTILE = '#ff5418', HOSTILE_DARK = '#2a0602', HOSTILE_HOT = '#ffd0a0';
export function light(x, y, r, i = 1, z = 20, color = null) { addLight(x, y, r, i, z, color); }
/** ease curves */
export const easeOut = (k) => 1 - (1 - k) * (1 - k);
export const easeOut3 = (k) => 1 - Math.pow(1 - k, 3);
export const easeIn = (k) => k * k;
export const pulse = (k, a = 0.15) => (k < a ? k / a : 1 - (k - a) / (1 - a)); // up fast, down slow
export const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- sprites (colour-keyed, raster, bounded)
/** a tight, hot glow: a near-solid centre falling off fast (the white-hot cores the soft glowSprite can't give) */
export const hotSprite = colourSprites(96, 64, (x, r, g, b) => {
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`); grad.addColorStop(0.18, `rgba(${r},${g},${b},0.95)`);
  grad.addColorStop(0.42, `rgba(${r},${g},${b},0.32)`); grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad; x.fillRect(0, 0, 64, 64);
});
/** a soft-edged ring (shockwaves, halos): drawn squashed to the floor */
export const ringSprite = colourSprites(64, 128, (x, r, g, b) => {
  const grad = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${r},${g},${b},0)`); grad.addColorStop(0.62, `rgba(${r},${g},${b},0)`);
  grad.addColorStop(0.84, `rgba(${r},${g},${b},0.85)`); grad.addColorStop(0.9, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad; x.fillRect(0, 0, 128, 128);
});
/** a horizontal anamorphic streak (lens flares, spark heads): 128 x 16 */
export const streakSprite = colourSprites(64, 128, (x, r, g, b) => {
  const h = x.createLinearGradient(0, 0, 128, 0);
  h.addColorStop(0, `rgba(${r},${g},${b},0)`); h.addColorStop(0.5, `rgba(${r},${g},${b},1)`); h.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = h;
  for (let i = 0; i < 8; i++) { x.globalAlpha = Math.pow(1 - Math.abs(i - 3.5) / 4, 2.2); x.fillRect(0, 60 + i, 128, 1); }
  x.globalAlpha = 1;
});
/** a four-spiked star flare with a hot centre */
export const starSprite = colourSprites(64, 64, (x, r, g, b) => {
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 14);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`); grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad; x.fillRect(0, 0, 64, 64);
  x.fillStyle = `rgb(${r},${g},${b})`;
  for (const [w, h] of [[64, 2.4], [2.4, 64]]) {
    x.beginPath(); x.moveTo(32 - w / 2, 32); x.lineTo(32, 32 - h / 2); x.lineTo(32 + w / 2, 32); x.lineTo(32, 32 + h / 2); x.closePath(); x.fill();
  }
});

// textured puffs: four lumpy white masks (seeded), tinted per colour. Smoke drawn normally gets a lit top-left.
const PUFF_N = 4;
const puffMasks = [];
function puffMask(v) {
  if (puffMasks[v]) return puffMasks[v];
  const c = makeCanvas(64, 64), x = c.getContext('2d');
  let s = 1013 + v * 7919;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blob = (cx, cy, r, a) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.55, `rgba(255,255,255,${a * 0.7})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
  };
  blob(32, 32, 26, 0.85);
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU, d = 6 + rnd() * 12; blob(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 8 + rnd() * 9, 0.35 + rnd() * 0.4); }
  for (let i = 0; i < 14; i++) { const a = rnd() * TAU, d = rnd() * 18; blob(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 2 + rnd() * 4, 0.25); }
  // The fork's canvas cache already retains this tiny mask; avoid importing the
  // upstream raster bitmap wrapper, which is not used by this renderer.
  puffMasks[v] = c;
  return puffMasks[v];
}
const puffCaches = Array.from({ length: PUFF_N }, (_, v) => colourSprites(48, 64, (x, r, g, b) => {
  x.drawImage(puffMask(v), 0, 0);
  x.globalCompositeOperation = 'source-in';
  const grad = x.createLinearGradient(14, 10, 50, 56);
  grad.addColorStop(0, `rgb(${Math.min(255, r + 40)},${Math.min(255, g + 36)},${Math.min(255, b + 30)})`); grad.addColorStop(1, `rgb(${r * 0.7 | 0},${g * 0.7 | 0},${b * 0.7 | 0})`);
  x.fillStyle = grad; x.fillRect(0, 0, 64, 64);
}));
export const puffSprite = (col, v = 0) => puffCaches[v % PUFF_N](col);

// flame tongues: a teardrop with a wavy lick, white-hot at the root (tinted per colour); 32 x 64, base at the bottom
const tongueCaches = [0, 1, 2].map((v) => colourSprites(48, 64, (x, r, g, b) => {
  x.save(); x.scale(0.5, 1);
  const lean = [-6, 4, 9][v], waist = [13, 11, 15][v];
  x.beginPath(); x.moveTo(32, 62);
  x.bezierCurveTo(32 - waist - 8, 58, 32 - waist, 30, 32 + lean * 0.4 - 4, 18);
  x.quadraticCurveTo(32 + lean, 8, 32 + lean * 1.6, 1);
  x.quadraticCurveTo(32 + lean * 0.5 + 8, 20, 32 + waist, 36);
  x.bezierCurveTo(32 + waist + 6, 50, 32 + waist + 4, 60, 32, 62);
  const grad = x.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`); grad.addColorStop(0.55, `rgba(${r},${g},${b},0.85)`); grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad; x.fill();
  x.restore();
}));
export const tongueSprite = (col, v = 0) => tongueCaches[v % 3](col);

// ---------------------------------------------------------------- the additive budget
// Many big effects at once each glow a little less, so a busy fight doesn't sum to white soup (and phones, whose small
// screens pack the same effects tighter, a little less again). Set once a frame from the live effect count (render.js).
let addK = 1;
export function fxBudget(n) { addK = Math.max(0.6, Math.min(1, 1.1 - 0.012 * n)) * (G.touch ? 0.82 : 1); }
export const fxK = () => addK;

// ---------------------------------------------------------------- drawing helpers
export function glow(ctx, x, y, r, col, a = 1) { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a * addK; ctx.drawImage(glowSprite(col), x - r, y - r, r * 2, r * 2); }
export function hot(ctx, x, y, r, col, a = 1) { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a * addK; ctx.drawImage(hotSprite(col), x - r, y - r, r * 2, r * 2); }
/** a glow squashed onto the floor */
export function floorGlow(ctx, x, y, r, col, a = 1) { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a * addK; ctx.drawImage(glowSprite(col), x - r, y - r * ISO, r * 2, r * 2 * ISO); }
export function ring(ctx, x, y, r, col, a = 1, squash = ISO) { if (r <= 0 || a <= 0) return; ctx.globalAlpha = a * addK; ctx.drawImage(ringSprite(col), x - r, y - r * squash, r * 2, r * 2 * squash); }
export function streak(ctx, x, y, len, thick, col, a = 1, rot = 0) {
  if (len <= 0 || a <= 0) return;
  ctx.globalAlpha = a * addK;
  if (!rot) { ctx.drawImage(streakSprite(col), x - len / 2, y - thick * 4, len, thick * 8); return; }
  const T = ctx.getTransform();
  ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(streakSprite(col), -len / 2, -thick * 4, len, thick * 8);
  ctx.setTransform(T);
}
export function star(ctx, x, y, r, col, a = 1, rot = 0) {
  if (r <= 0 || a <= 0) return;
  ctx.globalAlpha = a * addK;
  if (!rot) { ctx.drawImage(starSprite(col), x - r, y - r, r * 2, r * 2); return; }
  const T = ctx.getTransform();
  ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(starSprite(col), -r, -r, r * 2, r * 2);
  ctx.setTransform(T);
}
/** an ellipse path on the floor round (x, y) world px, r px on the long axis */
export function floorEllipse(ctx, x, y, r, a0 = 0, a1 = TAU) { ctx.ellipse(x, y, Math.max(0.01, r), Math.max(0.01, r * ISO), 0, a0, a1); }
/** additive on / off, keeping whatever mode the caller had */
export function additive(ctx, on = true) { ctx.globalCompositeOperation = on ? 'lighter' : 'source-over'; }

// ---------------------------------------------------------------- lightning
/** a jagged path a -> b by midpoint displacement (flat [x, y, ...] in px); rough = sideways share of each span */
export function jagPts(ax, ay, bx, by, rough = 0.22, min = 9, out = null) {
  out = out || [ax, ay];
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  if (len < min) { out.push(bx, by); return out; }
  const off = rand(-rough, rough) * len, mx = (ax + bx) / 2 - (dy / len) * off, my = (ay + by) / 2 + (dx / len) * off;
  jagPts(ax, ay, mx, my, rough, min, out);
  return jagPts(mx, my, bx, by, rough, min, out);
}
/** a forked bolt: the trunk plus `n` branches peeling off it (and twigs off those). [{ p: pts, w: width share }] */
export function forkBolt(ax, ay, bx, by, n = 3, rough = 0.24, spread = 0.75) {
  const trunk = jagPts(ax, ay, bx, by, rough);
  const out = [{ p: trunk, w: 1 }];
  const segs = trunk.length / 2 - 1;
  if (segs < 3) return out;
  const L = Math.hypot(bx - ax, by - ay), base = Math.atan2(by - ay, bx - ax);
  for (let i = 0; i < n; i++) {
    const at = randi(1, Math.max(1, segs - 2)), sx = trunk[at * 2], sy = trunk[at * 2 + 1];
    const left = 1 - at / segs, a = base + (Math.random() < 0.5 ? -1 : 1) * rand(0.35, spread), len = L * left * rand(0.25, 0.55);
    if (len < 8) continue;
    const ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len;
    const br = jagPts(sx, sy, ex, ey, rough * 1.2, 7);
    out.push({ p: br, w: 0.5 });
    if (Math.random() < 0.6 && br.length > 8) {
      const j = randi(1, br.length / 2 - 2), tx = br[j * 2], ty = br[j * 2 + 1], b2 = a + (Math.random() < 0.5 ? -1 : 1) * rand(0.4, 0.9), l2 = len * rand(0.25, 0.45);
      out.push({ p: jagPts(tx, ty, tx + Math.cos(b2) * l2, ty + Math.sin(b2) * l2, rough * 1.3, 6), w: 0.28 });
    }
  }
  return out;
}
function tracePts(ctx, p, frac = 1) {
  const n = p.length / 2 - 1, end = n * frac, last = Math.floor(end), f = end - last;
  ctx.moveTo(p[0], p[1]);
  for (let i = 1; i <= last; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]);
  if (last < n && f > 0) ctx.lineTo(p[last * 2] + (p[last * 2 + 2] - p[last * 2]) * f, p[last * 2 + 1] + (p[last * 2 + 3] - p[last * 2 + 1]) * f);
}
/** a forked bolt in three passes: a wide coloured halo, the coloured body, a white-hot core. frac grows it out.
 *  Strokes taper: a trunk is thickest where it leaves and where it strikes, a branch thins to its tip. */
const TAPER_N = 5;
const trunkW = (f) => 0.8 + 0.95 * Math.pow(Math.abs(f - 0.5) * 2, 2), branchW = (f) => 1 - 0.75 * f;
export function drawBolt(ctx, segs, col, a = 1, w = 3, core = '#ffffff', frac = 1, halo = 1, body = col) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'square';
  const passes = [[col, 0.34 * halo * addK, 4.2], [body, 0.9 * addK, 1.5], [core, 1, 0.45]];
  for (const [c, al, ww] of passes) {
    if (al <= 0) continue;
    ctx.strokeStyle = c; ctx.globalAlpha = a * al;
    for (const s of segs) {
      const p = s.p, n = p.length / 2 - 1, fr = s.w < 1 ? Math.min(1, frac * 1.15) : frac, last = Math.max(1, Math.ceil(n * fr)), prof = s.w < 1 ? branchW : trunkW;
      if (n < TAPER_N * 2) { ctx.lineWidth = Math.max(0.6, w * ww * s.w); ctx.beginPath(); tracePts(ctx, p, fr); ctx.stroke(); continue; }
      for (let c0 = 0; c0 < TAPER_N; c0++) { // a few chunks of even width along it
        const i0 = Math.floor((n * c0) / TAPER_N), i1 = Math.min(last, Math.floor((n * (c0 + 1)) / TAPER_N));
        if (i0 >= i1) break;
        ctx.lineWidth = Math.max(0.6, w * ww * s.w * prof((c0 + 0.5) / TAPER_N));
        ctx.beginPath(); ctx.moveTo(p[i0 * 2], p[i0 * 2 + 1]);
        for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}
/** a plain polyline through a flat point list */
export function strokePts(ctx, p, frac = 1) { ctx.beginPath(); tracePts(ctx, p, frac); ctx.stroke(); }

// ---------------------------------------------------------------- ribbons (tapered trails through past positions)
export class Ribbon {
  constructor(max = 14) { this.max = max; this.p = []; }
  push(x, y) { this.p.unshift(x, y); if (this.p.length > this.max * 2) this.p.length = this.max * 2; }
  /** the head is thick and bright, the tail thin and clear; passes: [[colour, width, alpha], ...] */
  draw(ctx, passes) {
    const p = this.p, n = p.length / 2;
    if (n < 2) return;
    ctx.lineCap = 'square';
    for (const [c, w, a] of passes) {
      ctx.strokeStyle = c;
      for (let i = 0; i < n - 1; i++) {
        const k = 1 - i / (n - 1);
        ctx.globalAlpha = a * k; ctx.lineWidth = Math.max(0.5, w * k);
        ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[i * 2 + 2], p[i * 2 + 3]); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- noise
const PERM = new Uint8Array(512);
{ let s = 1337; const a = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) PERM[i] = a[i & 255]; }
const fade = (t) => t * t * (3 - 2 * t);
/** smooth value noise in [-1, 1] */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (i, j) => PERM[(PERM[(xi + i) & 255] + yi + j) & 511] / 127.5 - 1;
  const u = fade(xf), v = fade(yf);
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
}
export const noise1 = (x, seed = 0) => noise2(x, seed * 17.13);
/** a divergence-free swirl at (x, y): the curl of the noise field (for smoke and miasma drifting in eddies) */
export function curl(x, y, e = 0.35) {
  const dx = (noise2(x, y + e) - noise2(x, y - e)) / (2 * e), dy = (noise2(x + e, y) - noise2(x - e, y)) / (2 * e);
  return [dx, -dy];
}

// ---------------------------------------------------------------- screen-space distortion
// A shockwave's refraction, a black hole's lensing and fire's heat shimmer bend what is already drawn: the region is
// copied GPU to GPU into a scratch canvas (no pixel read back) and drawn back scaled or sliced inside a clip. Budgeted
// per frame (cheap on desktop, two on phones), off with Settings > Graphics "Distortion" (G.settings.distort === false).
let grab = null, grabCtx = null, budgetFrame = -1, budget = 0;
function take(ctx, x0, y0, w, h) {
  if (G.settings && G.settings.distort === false) return null;
  if (budgetFrame !== G.frame) { budgetFrame = G.frame; budget = G.touch ? 2 : 6; }
  if (budget <= 0) return null;
  const T = ctx.getTransform();
  if (Math.abs(T.b) > 1e-6 || Math.abs(T.c) > 1e-6 || T.a <= 0) return null; // (a warped or turned view: leave it alone)
  const cv = ctx.canvas;
  let sx = Math.floor(T.a * x0 + T.e), sy = Math.floor(T.d * y0 + T.f), sw = Math.ceil(T.a * w), sh = Math.ceil(T.d * h);
  const cx0 = Math.max(0, sx), cy0 = Math.max(0, sy), cx1 = Math.min(cv.width, sx + sw), cy1 = Math.min(cv.height, sy + sh);
  if (cx1 - cx0 < 4 || cy1 - cy0 < 4) return null;
  sx = cx0; sy = cy0; sw = cx1 - cx0; sh = cy1 - cy0;
  if (sw * sh > (G.touch ? 360000 : 1400000)) return null;
  budget--;
  if (!grab || grab.width < sw || grab.height < sh) { grab = makeCanvas(Math.max(sw, grab ? grab.width : 0), Math.max(sh, grab ? grab.height : 0)); grabCtx = grab.getContext('2d'); }
  grabCtx.globalCompositeOperation = 'copy';
  grabCtx.drawImage(cv, sx, sy, sw, sh, 0, 0, sw, sh);
  grabCtx.globalCompositeOperation = 'source-over';
  return { T, sx, sy, sw, sh };
}
/** a refracting ring round (x, y) world px: radius r (long axis), band width bw, strength k (0.04 subtle .. 0.15 strong).
 *  It is only noted here: flushDistort bends them all from one copy of the scene (a copy each broke the frame's batch up
 *  to six times). */
const rings = [];
export function refractRing(ctx, x, y, r, bw, k) {
  if (G.settings && G.settings.distort === false) return false;
  const T = ctx.getTransform();
  if (Math.abs(T.b) > 1e-6 || Math.abs(T.c) > 1e-6 || T.a <= 0 || rings.length >= (G.touch ? 2 : 6)) return false;
  rings.push({ cx: T.a * x + T.e, cy: T.d * y + T.f, r: r * T.a, bw: bw * T.a, k });
  return true;
}
/** the frame's refracting rings, after the effects (render.js) */
export function flushDistort(ctx) {
  if (!rings.length) return;
  const cv = ctx.canvas;
  let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
  for (const g of rings) { const R = (g.r + g.bw) * (1 + g.k); x0 = Math.min(x0, g.cx - R); x1 = Math.max(x1, g.cx + R); y0 = Math.min(y0, g.cy - R * ISO); y1 = Math.max(y1, g.cy + R * ISO); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(cv.width, Math.ceil(x1)); y1 = Math.min(cv.height, Math.ceil(y1));
  const sw = x1 - x0, sh = y1 - y0;
  if (sw >= 4 && sh >= 4 && (!G.touch || sw * sh <= 720000)) {
    if (!grab || grab.width < sw || grab.height < sh) { grab = makeCanvas(Math.max(sw, grab ? grab.width : 0), Math.max(sh, grab ? grab.height : 0)); grabCtx = grab.getContext('2d'); }
    grabCtx.globalCompositeOperation = 'copy';
    grabCtx.drawImage(cv, x0, y0, sw, sh, 0, 0, sw, sh);
    grabCtx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingQuality = 'low';
    for (const { cx, cy, r, bw, k } of rings) {
      const R = r + bw, bx0 = Math.max(x0, cx - R * (1 + k)), by0 = Math.max(y0, cy - R * ISO * (1 + k)), bx1 = Math.min(x1, cx + R * (1 + k)), by1 = Math.min(y1, cy + R * ISO * (1 + k)), w = bx1 - bx0, h = by1 - by0, m = 1 + k;
      if (w < 4 || h < 4) continue;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(cx, cy, R, R * ISO, 0, 0, TAU); ctx.ellipse(cx, cy, Math.max(1, r - bw), Math.max(1, (r - bw) * ISO), 0, 0, TAU, true); ctx.clip();
      ctx.drawImage(grab, bx0 - x0, by0 - y0, w, h, cx - (cx - bx0) * m, cy - (cy - by0) * m, w * m, h * m);
      ctx.restore();
    }
    ctx.restore();
  }
  rings.length = 0;
}
/** gravitational lensing round (x, y): bands that sample from further out the nearer the centre (an Einstein ring) */
export function lens(ctx, x, y, r, k = 0.35, bands = 6) {
  const g = take(ctx, x - r * 1.6, y - r * 1.6 * ISO, r * 3.2, r * 3.2 * ISO);
  if (!g) return false;
  const { T } = g, cx = T.a * x + T.e, cy = T.d * y + T.f, s = T.a;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingQuality = 'low';
  for (let i = 0; i < bands; i++) {
    const r0 = (r * i) / bands, r1 = (r * (i + 1)) / bands, m = 1 - k * (1 - i / bands); // inner bands shrink the most
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, cy, r1 * s, r1 * s * ISO, 0, 0, TAU);
    if (r0 > 0) ctx.ellipse(cx, cy, r0 * s, r0 * s * ISO, 0, 0, TAU, true);
    ctx.clip();
    const ox = cx - (cx - g.sx) * m, oy = cy - (cy - g.sy) * m;
    ctx.drawImage(grab, 0, 0, g.sw, g.sh, ox, oy, g.sw * m, g.sh * m);
    ctx.restore();
  }
  ctx.restore();
  return true;
}
/** heat shimmer over a box (world px): thin horizontal bands nudged sideways by a travelling wave */
export function shimmer(ctx, x, y, w, h, amp, t, a = 0.55) {
  const g = take(ctx, x, y, w, h);
  if (!g) return false;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingQuality = 'low';
  const band = G.touch ? 6 : 4, s = g.T.a;
  for (let by = 0; by < g.sh; by += band) {
    const k = by / g.sh, edge = Math.sin(Math.PI * k);
    ctx.globalAlpha = a * edge;
    const off = Math.sin(t * 9 + by * 0.11) * amp * s * edge;
    ctx.drawImage(grab, 0, by, g.sw, band, g.sx + off, g.sy + by, g.sw, band);
  }
  ctx.restore();
  return true;
}

// ---------------------------------------------------------------- runes
// stroke glyphs on a unit square (-1..1), drawn with lines: the arcane circles' lettering
const RUNES = [
  [[-1, -1, 1, 1], [-1, 1, 0, 0], [0, -1, 0, 1]], [[-1, -1, -1, 1], [-1, 0, 1, -1], [-1, 0, 1, 1]], [[0, -1, 0, 1], [-1, -0.4, 1, -0.4], [-0.6, 0.4, 0.6, 0.4]],
  [[-1, 1, 0, -1], [0, -1, 1, 1], [-0.5, 0.2, 0.5, 0.2]], [[-1, -1, 1, -1], [1, -1, -1, 1], [-1, 1, 1, 1]], [[0, -1, -1, 0], [-1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, -1]],
  [[-1, -1, 0, 0], [1, -1, 0, 0], [0, 0, 0, 1]], [[-1, 0, 1, 0], [0, -1, 0, 1], [-1, -1, 1, 1]], [[-1, 1, -1, -1], [-1, -1, 1, 0], [1, 0, -1, 1]],
  [[-1, -1, 1, -1], [0, -1, 0, 1], [-1, 1, 1, 1]], [[-1, 0, 0, -1], [0, -1, 1, 0], [-1, 0, 1, 0], [0, 0, 0, 1]], [[-1, -1, 1, 1], [1, -1, -1, 1], [-1, 0, -0.5, 0]],
];
export const RUNE_N = RUNES.length;
/** rune i at (x, y) px, size s, turned rot (strokes added to the current path; the caller strokes) */
export function runePath(ctx, i, x, y, s, rot = 0) {
  const c = Math.cos(rot), sn = Math.sin(rot);
  for (const [x0, y0, x1, y1] of RUNES[((i % RUNE_N) + RUNE_N) % RUNE_N]) {
    ctx.moveTo(x + (x0 * c - y0 * sn) * s, y + (x0 * sn + y0 * c) * s);
    ctx.lineTo(x + (x1 * c - y1 * sn) * s, y + (x1 * sn + y1 * c) * s);
  }
}

export { TAU, rand, randi, clamp, makeCanvas, mixHex, shade, HW, HH, isoX, isoY };
/** a deeper, more saturated body colour for an additive stroke (a light colour on 'lighter' washes out to white) */
export const deep = (col, k = 0.42) => mixHex(col, '#0a0830', k);

// ---------------------------------------------------------------- particle types (drawn by vfx.drawParticles)
// spark: a hot streak stretched along its velocity, white when fast, the ramp's colour as it slows
// puff: a lumpy textured puff (smoke, fire balls, dust), colour by life from p.ramp, turned by p.rot
// ember: a flickering pinpoint glow cooling through p.ramp
// flake: a fluttering chip (snow, ash, feathers, glass): a rhombus whose width beats with its spin
// tongue: a flame tongue standing up from its point, colour by life
// pop: a ring on the floor opening out (bubble pops, ripples, splashes)
const rampAt = (p, k) => (p.ramp ? p.ramp[Math.min(p.ramp.length - 1, (k * p.ramp.length) | 0)] : p.color);
export function drawFxParticle(ctx, p, x, y, k, size, B) {
  switch (p.type) {
    case 'spark': {
      const sx = (p.vx - p.vy) * HW, sy = (p.vx + p.vy) * HH - p.vz, sp = Math.hypot(sx, sy);
      const L = Math.min(p.len || 26, sp * (p.stretch || 0.045)) + 1, nx = sp ? sx / sp : 0, ny = sp ? sy / sp : 0;
      ctx.globalAlpha = Math.min(1, (1 - k) * 1.6);
      ctx.strokeStyle = sp > (p.hotV || 260) ? (p.hot || '#ffffff') : rampAt(p, k);
      ctx.lineWidth = size; ctx.lineCap = 'square'; // (a lone line with round caps costs the GPU 3x a square-capped one)
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - nx * L, y - ny * L); ctx.stroke();
      return true;
    }
    case 'puff': {
      const a = (p.alpha ?? 0.6) * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88);
      if (a <= 0.01 || size <= 0.2) return true;
      ctx.globalAlpha = a;
      const img = puffSprite(rampAt(p, k), p.v || 0);
      if (p.rot) {
        const c = Math.cos(p.rot), s = Math.sin(p.rot);
        ctx.setTransform(B.a * c + B.c * s, B.b * c + B.d * s, -B.a * s + B.c * c, -B.b * s + B.d * c, B.a * x + B.c * y + B.e, B.b * x + B.d * y + B.f);
        ctx.drawImage(img, -size, -size * (p.sq || 1), size * 2, size * 2 * (p.sq || 1));
        ctx.setTransform(B.a, B.b, B.c, B.d, B.e, B.f);
      } else ctx.drawImage(img, x - size, y - size * (p.sq || 1), size * 2, size * 2 * (p.sq || 1));
      return true;
    }
    case 'ember': {
      const f = 0.55 + 0.45 * Math.sin(p.life * (p.fl || 23) + (p.seed || 0));
      ctx.globalAlpha = Math.min(1, (1 - k) * 2) * f * addK;
      const s = size * 2.4;
      ctx.drawImage(hotSprite(rampAt(p, k)), x - s, y - s, s * 2, s * 2);
      return true;
    }
    case 'flake': {
      ctx.globalAlpha = (p.alpha ?? 1) * Math.min(1, (1 - k) * 2.5);
      ctx.fillStyle = rampAt(p, k);
      const w = size * (0.25 + 0.75 * Math.abs(Math.cos(p.rot * 1.7))), h = size * (p.long || 1.4), c = Math.cos(p.rot), s = Math.sin(p.rot);
      ctx.beginPath();
      ctx.moveTo(x - s * h, y + c * h * 0.8); ctx.lineTo(x + c * w, y + s * w); ctx.lineTo(x + s * h, y - c * h * 0.8); ctx.lineTo(x - c * w, y - s * w);
      ctx.fill();
      return true;
    }
    case 'tongue': {
      ctx.globalAlpha = (p.alpha ?? 0.9) * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
      const h = size * 3 * (0.7 + 0.3 * Math.sin(p.life * 31 + (p.seed || 0))), w = size * 1.1;
      ctx.drawImage(tongueSprite(rampAt(p, k), p.v || 0), x - w / 2, y - h, w, h);
      return true;
    }
    case 'pop': {
      ctx.globalAlpha = (p.alpha ?? 0.9) * (1 - k);
      ctx.strokeStyle = rampAt(p, k); ctx.lineWidth = Math.max(0.6, (p.w || 1.4) * (1 - k));
      ctx.beginPath(); ctx.ellipse(x, y, size, size * ISO, 0, 0, TAU); ctx.stroke();
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- adding effects
/** add an effect on its layer ('top' by default; 'ground' under bodies). An effect with drawCore(ctx) also gets that
 *  drawn on the 'emissive' layer after the lighting pass: its white-hot core shines through the dungeon's dark. */
export function addFx(e, layer = 'top') {
  if (e.drawCore) {
    const up = e.update.bind(e);
    e.update = (dt) => { const r = up(dt); if (!r) e.done = true; return r; };
    addEffect({ add: true, update: () => !e.done, draw: (ctx) => e.drawCore(ctx) }, 'emissive');
  }
  addEffect(e, layer);
  return e;
}

// ---------------------------------------------------------------- the flare at the weapon as a spell leaves it
class CastFlare { // small and brief (<= 10 px, 3 frames): the hero must never vanish behind his own cast
  constructor(x, y, z, col, s) { Object.assign(this, { x, y, z, col, s: Math.min(1, s), t: 0, dur: 0.05, add: true, rot: rand(TAU) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, x = isoX(this.x, this.y), y = isoY(this.x, this.y) - this.z, s = this.s * (0.7 + 0.3 * k);
    glow(ctx, x, y, 10 * s, this.col, 0.7 * (1 - k));
    star(ctx, x, y, 9 * s, '#ffffff', 0.7 * (1 - k), this.rot);
    ctx.globalAlpha = 1;
  }
}
/** a muzzle flash where a spell leaves the weapon (tiles, z px): a star and a glow for a few frames, a spit of motes */
export function castFlare(x, y, z, col, s = 1) {
  addEffect(new CastFlare(x, y, z, col, s), 'emissive');
  for (let i = 0; i < (G.touch ? 2 : 4); i++) {
    const a = rand(TAU), v = rand(0.6, 1.6);
    spawnP({ type: 'ember', x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(-20, 40), drag: 3, life: rand(0.15, 0.3), size: rand(0.7, 1.2), ramp: ['#ffffff', col], add: true });
  }
}

// ---------------------------------------------------------------- floor clips
// A ring, a frost front or a ground glow drawn round (x, y) stays on the room's floor: clip it to the floor tiles within
// its radius (a cached Path2D of tile diamonds in world px; the cache empties with the level).
// A path clip is expensive (the GPU masks the whole region), so: no clip at all where the floor is open all round (OPEN),
// and the diamonds are merged into long strips, then strips into slabs.
export const OPEN = { open: true };
/** Add the tiles has(tx, ty) says yes to, in [x0..x1] x [y0..y1], to path p as merged floor parallelograms. */
export function addTiles(p, has, x0, y0, x1, y1) {
  let runs = [];
  const put = (a, b, y, ye) => {
    p.moveTo(isoX(a, y), isoY(a, y) - 0.6); p.lineTo(isoX(b, y) + 0.6, isoY(b, y)); p.lineTo(isoX(b, ye), isoY(b, ye) + 0.6); p.lineTo(isoX(a, ye) - 0.6, isoY(a, ye)); p.closePath();
  };
  for (let ty = y0; ty <= y1 + 1; ty++) {
    const next = [];
    for (let tx = x0; ty <= y1 && tx <= x1; tx++) {
      if (!has(tx, ty)) continue;
      const a = tx;
      while (tx + 1 <= x1 && has(tx + 1, ty)) tx++;
      const i = runs.findIndex((r) => r[0] === a && r[1] === tx + 1);
      if (i >= 0) next.push(runs.splice(i, 1)[0]); else next.push([a, tx + 1, ty]);
    }
    for (const [a, b, y] of runs) put(a, b, y, ty);
    runs = next;
  }
}
/** is every tile within r + 2 of (x, y) one ok(tx, ty) accepts? (then a clip to them would cut nothing) */
export function allOpen(x, y, r, ok) {
  const n = Math.ceil(r + 2), cx = Math.floor(x), cy = Math.floor(y), lim = (r + 2) * (r + 2);
  for (let ty = cy - n; ty <= cy + n; ty++) for (let tx = cx - n; tx <= cx + n; tx++) if ((tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 <= lim && !ok(tx, ty)) return false;
  return true;
}
/** A room's corner or side: where the tiles has() accepts are just the disc of r round (x, y) cut by a rectangle, the
 *  clip is that rectangle alone (one parallelogram: the GPU clips to it for next to nothing). null where they aren't. */
export function rectClip(x, y, r, has) {
  const n = Math.ceil(r + 1.5), cx = Math.floor(x), cy = Math.floor(y), lim = (r + 1.2) * (r + 1.2), inDisc = (tx, ty) => (tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 <= lim;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let ty = cy - n; ty <= cy + n; ty++) for (let tx = cx - n; tx <= cx + n; tx++) if (inDisc(tx, ty) && has(tx, ty)) { x0 = Math.min(x0, tx); x1 = Math.max(x1, tx); y0 = Math.min(y0, ty); y1 = Math.max(y1, ty); }
  if (x1 < x0) return null;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (inDisc(tx, ty) && !has(tx, ty)) return null;
  const p = new Path2D();
  p.moveTo(isoX(x0, y0), isoY(x0, y0) - 0.6); p.lineTo(isoX(x1 + 1, y0) + 0.6, isoY(x1 + 1, y0)); p.lineTo(isoX(x1 + 1, y1 + 1), isoY(x1 + 1, y1 + 1) + 0.6); p.lineTo(isoX(x0, y1 + 1) - 0.6, isoY(x0, y1 + 1)); p.closePath();
  return p;
}
let clipWorld = null;
const clipCache = new Map();
export function floorClipReset(w) { if (w !== clipWorld) { clipWorld = w; clipCache.clear(); } }
/** the tiles of the floor joined to (x, y) within r of it, as a Set of ty * 100003 + tx */
export function floorTiles(x, y, r) {
  const m = G.world.map, cx = Math.floor(x), cy = Math.floor(y), lim = (r + 1.2) * (r + 1.2), seen = new Set(), out = new Set(), q = [[cx, cy]];
  if (!m.isFloor(cx + 0.5, cy + 0.5)) return out;
  while (q.length) {
    const [tx, ty] = q.pop(), k = ty * 100003 + tx;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!m.isFloor(tx + 0.5, ty + 0.5) || (tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 > lim) continue;
    out.add(k);
    q.push([tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]);
  }
  return out;
}
/** the clip's Path2D, OPEN where none is needed, null with no map */
export function floorClip(x, y, r) {
  const w = clipWorld || G.world;
  if (!w || !w.map) return null;
  const key = `${Math.round(x * 4)},${Math.round(y * 4)},${Math.round(r * 4)}`;
  let p = clipCache.get(key);
  if (p) return p;
  const m = w.map;
  if (allOpen(x, y, r, (tx, ty) => m.isFloor(tx + 0.5, ty + 0.5))) p = OPEN;
  else { // the floor joined to the centre (flood fill), so a ring never shows on another room's floor behind a wall
    const T = floorTiles(x, y, r), has = (tx, ty) => T.has(ty * 100003 + tx), n = Math.ceil(r + 1.5), cx = Math.floor(x), cy = Math.floor(y);
    p = rectClip(x, y, r, has);
    if (!p) { p = new Path2D(); addTiles(p, has, cx - n, cy - n, cx + n, cy + n); }
  }
  if (clipCache.size > 96) clipCache.clear();
  clipCache.set(key, p);
  return p;
}
/** a Path2D of the floor within r tiles of (x, y) to clip with (null: nothing to clip) */
export function floorPath(x, y, r) { const p = floorClip(x, y, r); return p === OPEN ? null : p; }
/** draw fn(ctx) clipped to the floor within r tiles of (x, y) */
export function onFloor(ctx, x, y, r, fn) {
  const p = floorClip(x, y, r);
  if (!p || p === OPEN) { ctx.save(); fn(ctx); ctx.restore(); return; }
  ctx.save(); ctx.clip(p); fn(ctx); ctx.restore();
}
