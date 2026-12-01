// Transformation motifs (spellfx_aura.js): the emblem a transformation inscribes on the floor, one per class or element,
// so no two kinds of hero share one sigil: a holy knight's cross rosette inside a halo (and a halo over his head), a
// monk's lotus, a dragon's ring of scales raked by three claws (with flame tongues licking up round her), a Dragoon's
// sky emblem (a spear of light rising, wind streaks, steel-blue and gold), a lich's snowflake, a storm avatar's crackling spokes, a berserker's blood cracks, an ink splash, a thorn wreath, ooze rings, a
// mech's cog, and the arcane circle of runes for the arcane. Paths are built in floor units (the caller scales y by ISO).
import { spawn } from './vfx.js';
import { glow, hot, fxK, deep, runePath, jagPts, clamp, rand, TAU, ISO, HW, noise1, easeOut, easeOut3 } from './fxkit.js';

const PI = Math.PI;
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const BY_EL = { holy: 'cross', cold: 'frost', light: 'storm', blood: 'rage', shadow: 'ink', poison: 'thorn', acid: 'ooze', phys: 'cog' };
/** the motif of a hero's transformation: by class first (dragons, the monk), else by element */
export function motifOf(p, el) {
  const c = p && p.classId;
  if (c === 'dragon_knight') return 'dragon';
  if (c === 'dragoon') return 'lance';
  if (c === 'monk') return 'lotus';
  return BY_EL[el] || 'rune';
}

function trace(c, p, frac = 1) {
  const n = p.length / 2 - 1, end = n * frac, last = Math.floor(end), f = end - last;
  if (end <= 0) return;
  c.moveTo(p[0], p[1]);
  for (let i = 1; i <= last; i++) c.lineTo(p[i * 2], p[i * 2 + 1]);
  if (last < n && f > 0) c.lineTo(p[last * 2] + (p[last * 2 + 2] - p[last * 2]) * f, p[last * 2 + 1] + (p[last * 2 + 3] - p[last * 2 + 1]) * f);
}
const arcSweep = (c, r, sw) => { c.moveTo(0, -r); c.arc(0, 0, r, -PI / 2, -PI / 2 + sw * TAU); };
const circ = (c, x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); };
function poly(c, R, n, q0, sw) { // a polygon drawn on by a sweep
  const m = sw * n;
  c.moveTo(Math.cos(q0) * R, Math.sin(q0) * R);
  for (let i = 1; i <= Math.ceil(m); i++) {
    const f = Math.min(1, m - (i - 1)), qa = q0 + ((i - 1) * TAU) / n, qb = q0 + (i * TAU) / n, ax = Math.cos(qa) * R, ay = Math.sin(qa) * R;
    c.lineTo(ax + (Math.cos(qb) * R - ax) * f, ay + (Math.sin(qb) * R - ay) * f);
  }
}
function arm(c, R, q, sw) { // a flared cross arm (pattee), concave at the end
  const ux = Math.cos(q), uy = Math.sin(q), r0 = R * 0.17, r1 = r0 + (R * 0.84 - r0) * sw, w0 = R * 0.045, w1 = R * (0.06 + 0.13 * sw);
  const X = (r, w) => ux * r - uy * w, Y = (r, w) => uy * r + ux * w;
  c.moveTo(X(r0, -w0), Y(r0, -w0)); c.lineTo(X(r1, -w1), Y(r1, -w1)); c.quadraticCurveTo(X(r1 - R * 0.09, 0), Y(r1 - R * 0.09, 0), X(r1, w1), Y(r1, w1)); c.lineTo(X(r0, w0), Y(r0, w0)); c.closePath();
}
function petals(c, R, sw, n, q0, a, b, w) {
  for (let i = 0; i < n; i++) {
    const q = q0 + (i / n) * TAU, ux = Math.cos(q), uy = Math.sin(q), r0 = R * a, r1 = r0 + (R * b - r0) * sw, m = (r0 + r1) / 2, ww = 2 * R * w * sw;
    c.moveTo(ux * r0, uy * r0); c.quadraticCurveTo(ux * m - uy * ww, uy * m + ux * ww, ux * r1, uy * r1); c.quadraticCurveTo(ux * m + uy * ww, uy * m - ux * ww, ux * r0, uy * r0);
  }
}
function scales(c, R, sw) { // two staggered rows of scallops, facing out
  for (const [n, rr, s, o] of [[16, 0.86, 0.15, 0], [16, 0.7, 0.13, 0.5]]) {
    const m = Math.floor(sw * n + 0.001);
    for (let i = 0; i < m; i++) { const q = -PI / 2 + ((i + o) / n) * TAU, cx = Math.cos(q) * R * rr, cy = Math.sin(q) * R * rr; c.moveTo(cx + Math.cos(q - PI / 2) * R * s, cy + Math.sin(q - PI / 2) * R * s); c.arc(cx, cy, R * s, q - PI / 2, q + PI / 2); c.closePath(); }
  }
}
function splash(c, R, sw, g) { // an ink splat: spikes of different reach, rounded notches between
  const n = g.sp.length, k = easeOut(sw), h = PI / n;
  for (let j = 0; j < n; j++) {
    const q = (j / n) * TAU + g.q0, r = g.sp[j] * R * k, rv = g.va[j] * R * k;
    if (!j) c.moveTo(Math.cos(q) * r, Math.sin(q) * r); else c.lineTo(Math.cos(q) * r, Math.sin(q) * r);
    c.quadraticCurveTo(Math.cos(q + h * 0.5) * rv * 1.15, Math.sin(q + h * 0.5) * rv * 1.15, Math.cos(q + h) * rv, Math.sin(q + h) * rv);
  }
  c.closePath();
}
function star4(c, R, sw) { // long points back and front (the spear), short ones to the sides
  const k = easeOut(sw), w = R * 0.11;
  c.moveTo(0, -R * 0.98 * k); c.lineTo(w, -w); c.lineTo(R * 0.55 * k, 0); c.lineTo(w, w); c.lineTo(0, R * 0.98 * k); c.lineTo(-w, w); c.lineTo(-R * 0.55 * k, 0); c.lineTo(-w, -w); c.closePath();
}
function gear(c, R, rot, n, sw) {
  const s = TAU / n, r0 = R * 0.84, m = Math.ceil(sw * n);
  c.moveTo(Math.cos(rot) * r0, Math.sin(rot) * r0);
  for (let i = 0; i < m; i++) {
    const a = rot + i * s;
    for (const [r, f] of [[r0, 0.42], [R, 0.54], [R, 0.88], [r0, 1]]) c.lineTo(Math.cos(a + f * s) * r, Math.sin(a + f * s) * r);
  }
}

// each motif: path (stroked: ink under, the element's body, a fine bright line, white-hot on the flare), fill (optional)
const MOTIFS = {
  cross: {
    bright: true,
    fill(c, R, sw) { for (let k = 0; k < 4; k++) arm(c, R, (k * PI) / 2, sw); },
    path(c, R, sw) { arcSweep(c, R, sw); arcSweep(c, R * 0.9, sw); circ(c, 0, 0, R * 0.15); for (let k = 0; k < 4; k++) arm(c, R, (k * PI) / 2, sw); },
    fine(c, R, sw) { // the rays of light between the arms
      for (let i = 0; i < 16; i++) { if (i % 4 === 0) continue; const q = (i / 16) * TAU, r0 = R * 0.22, r1 = r0 + (R * (i % 2 ? 0.58 : 0.8) - r0) * sw; c.moveTo(Math.cos(q) * r0, Math.sin(q) * r0); c.lineTo(Math.cos(q) * r1, Math.sin(q) * r1); }
    },
  },
  lotus: {
    fill(c, R, sw) { petals(c, R, sw, 8, -PI / 2, 0.2, 0.86, 0.15); },
    path(c, R, sw) { arcSweep(c, R, sw); circ(c, 0, 0, R * 0.18); petals(c, R, sw, 8, -PI / 2, 0.2, 0.86, 0.15); petals(c, R, sw, 8, -PI / 2 + PI / 8, 0.2, 0.56, 0.11); },
  },
  frost: { // a snowflake: six barbed arms off a small hexagon, a fine hexagonal rim with crystals at its corners
    fine(c, R, sw) {
      poly(c, R * 0.97, 6, 0, sw);
      for (let i = 0; i < 6; i++) { if (i / 6 >= sw) break; const q = (i * PI) / 3, x = Math.cos(q) * R * 0.97, y = Math.sin(q) * R * 0.97, d = R * 0.07; c.moveTo(x + Math.cos(q) * d, y + Math.sin(q) * d); c.lineTo(x + Math.cos(q + PI / 2) * d, y + Math.sin(q + PI / 2) * d); c.lineTo(x - Math.cos(q) * d, y - Math.sin(q) * d); c.lineTo(x - Math.cos(q + PI / 2) * d, y - Math.sin(q + PI / 2) * d); c.closePath(); }
    },
    path(c, R, sw) {
      poly(c, R * 0.3, 6, 0, Math.min(1, sw * 2));
      const L0 = R * 0.6;
      for (let i = 0; i < 6; i++) {
        const q = (i * PI) / 3, ux = Math.cos(q), uy = Math.sin(q), r0 = R * 0.3, L = L0 * sw;
        c.moveTo(ux * r0, uy * r0); c.lineTo(ux * (r0 + L), uy * (r0 + L));
        for (const f of [0.4, 0.7]) {
          if (f * L0 > L) continue;
          const r = r0 + f * L0, b = R * (f > 0.5 ? 0.11 : 0.16);
          for (const sg of [-1, 1]) { const qb = q + sg * 0.62; c.moveTo(ux * r, uy * r); c.lineTo(ux * r + Math.cos(qb) * b, uy * r + Math.sin(qb) * b); }
        }
      }
    },
  },
  storm: {
    path(c, R, sw, t, g) {
      if (!g.jag || t - g.at > 0.07) { // a fresh crackle every few frames
        g.at = t; g.jag = [];
        for (let i = 0; i < 7; i++) { const q = (i / 7) * TAU + g.q0 + rand(-0.15, 0.15), q1 = q + rand(-0.25, 0.25); g.jag.push(jagPts(Math.cos(q) * R * 0.2, Math.sin(q) * R * 0.2, Math.cos(q1) * R * 0.9, Math.sin(q1) * R * 0.9, 0.3, 6)); }
        for (let i = 0; i <= 48; i++) g.ring[i] = i % 48 ? rand(-0.035, 0.035) : 0;
      }
      const m = Math.floor(48 * sw);
      for (let i = 0; i <= m; i++) { const q = -PI / 2 + (i / 48) * TAU, r = R * (0.95 + g.ring[i]); if (!i) c.moveTo(Math.cos(q) * r, Math.sin(q) * r); else c.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
      circ(c, 0, 0, R * 0.2);
      for (const p of g.jag) trace(c, p, sw);
    },
  },
  rage: {
    path(c, R, sw, t, g) {
      for (const p of g.cr) trace(c, p, sw);
      for (let i = 0; i < 14; i++) { if (i / 14 >= sw) break; const q0 = (i / 14) * TAU + g.q0, r = R * (0.93 + 0.03 * Math.sin(i * 2.7)); c.moveTo(Math.cos(q0) * r, Math.sin(q0) * r); c.arc(0, 0, r, q0, q0 + (TAU / 14) * (0.45 + 0.3 * ((i * 7) % 3) / 2)); }
    },
  },
  ink: {
    dark: true,
    fill(c, R, sw, t, g) { splash(c, R, sw, g); if (sw > 0.5) for (const [q, r, s] of g.drops) circ(c, Math.cos(q) * r * R, Math.sin(q) * r * R, s * R * K(sw, 0.5, 1)); },
    path(c, R, sw, t, g) { splash(c, R, sw, g); },
  },
  thorn: {
    fill(c, R, sw) {
      for (let i = 0; i < 8; i++) {
        if (i / 8 >= sw) break;
        const q = -PI / 2 + ((i + 0.3) / 8) * TAU, r = R * 0.84, x = Math.cos(q) * r, y = Math.sin(q) * r, d = q + 2.2, ux = Math.cos(d), uy = Math.sin(d), L = R * 0.17, w = R * 0.12;
        c.moveTo(x, y); c.quadraticCurveTo(x + ux * L * 0.5 - uy * w, y + uy * L * 0.5 + ux * w, x + ux * L, y + uy * L); c.quadraticCurveTo(x + ux * L * 0.5 + uy * w, y + uy * L * 0.5 - ux * w, x, y);
      }
    },
    path(c, R, sw, t) {
      for (const s of [1, -1]) {
        const m = Math.floor(72 * sw);
        for (let i = 0; i <= m; i++) { const q = -PI / 2 + (i / 72) * TAU, r = R * (0.86 + s * 0.045 * Math.sin(7 * q + t * 0.8)); if (!i) c.moveTo(Math.cos(q) * r, Math.sin(q) * r); else c.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
      }
      for (let i = 0; i < 21; i++) { // thorns pointing out
        if (i / 21 >= sw) break;
        const q = -PI / 2 + ((i + 0.5) / 21) * TAU, r = R * 0.88, x = Math.cos(q) * r, y = Math.sin(q) * r, tq = q + 0.5;
        c.moveTo(x - Math.sin(q) * R * 0.03, y + Math.cos(q) * R * 0.03); c.lineTo(x + Math.cos(tq) * R * 0.1, y + Math.sin(tq) * R * 0.1); c.lineTo(x + Math.sin(q) * R * 0.03, y - Math.cos(q) * R * 0.03);
      }
    },
  },
  ooze: {
    path(c, R, sw, t, g) {
      for (const [rr, ph] of [[0.94, 0], [0.7, 2], [0.46, 4]]) {
        const m = Math.floor(40 * sw);
        for (let i = 0; i <= m; i++) { const q = -PI / 2 + (i / 40) * TAU, r = R * rr * (1 + 0.06 * noise1(q * 2.4 + t * 1.6, ph + 3)); if (!i) c.moveTo(Math.cos(q) * r, Math.sin(q) * r); else c.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
      }
      for (const b of g.bub) { const k = (t * b[3] + b[4]) % 1, s = b[2] * R * Math.sin(PI * k) * sw; if (s > 0.6) circ(c, Math.cos(b[0]) * b[1] * R, Math.sin(b[0]) * b[1] * R, s); }
    },
  },
  cog: {
    rule: 'evenodd',
    fill(c, R, sw, t) { gear(c, R, (1 - sw) * 0.9 + t * 0.2, 22, 1); c.closePath(); circ(c, 0, 0, R * 0.56); },
    path(c, R, sw, t) {
      const rot = (1 - sw) * 0.9 + t * 0.2;
      gear(c, R, rot, 22, sw); circ(c, 0, 0, R * 0.56); circ(c, 0, 0, R * 0.16);
      for (let i = 0; i < 6; i++) { const q = rot * 1.5 + (i * TAU) / 6; c.moveTo(Math.cos(q) * R * 0.16, Math.sin(q) * R * 0.16); c.lineTo(Math.cos(q) * R * 0.56, Math.sin(q) * R * 0.56); }
      for (let i = 0; i < 11; i++) { const q = rot + (i * TAU) / 11; circ(c, Math.cos(q) * R * 0.7, Math.sin(q) * R * 0.7, R * 0.028); }
    },
  },
  dragon: {
    fill(c, R, sw) { scales(c, R, sw); },
    path(c, R, sw) { scales(c, R, sw); arcSweep(c, R * 0.56, sw); },
  },
  lance: { // the Dragoon's sky emblem: a four-point star, its long points spear heads; gold wing chevrons (accent)
    fill(c, R, sw) { star4(c, R, sw); },
    path(c, R, sw) { arcSweep(c, R, sw); circ(c, 0, 0, R * 0.2); star4(c, R, sw); },
    fine(c, R, sw) { arcSweep(c, R * 0.88, sw); },
    accent(c, R, sw) {
      for (const sg of [-1, 1]) for (const o of [0.3, 0.48]) { const k = Math.min(1, sw * 1.4); c.moveTo(sg * R * o, -R * 0.1 * k); c.lineTo(sg * R * (o + 0.14), 0); c.lineTo(sg * R * o, R * 0.1 * k); }
    },
  },
  rune: { // the arcane circle: two rings, an eight-point star, runes round the band
    path(c, R, sw, t) {
      arcSweep(c, R, sw); arcSweep(c, R * 0.8, sw);
      const m = Math.floor(sw * 8);
      for (let i = 0; i < m; i++) { const q0 = -PI / 2 + (i * TAU) / 8, q1 = q0 + (3 * TAU) / 8; c.moveTo(Math.cos(q0) * R * 0.8, Math.sin(q0) * R * 0.8); c.lineTo(Math.cos(q1) * R * 0.8, Math.sin(q1) * R * 0.8); }
      for (let i = 0; i < Math.floor(sw * 12); i++) { const q = -PI / 2 + ((i + 0.5) * TAU) / 12 + t * 0.15; runePath(c, i * 5 + 1, Math.cos(q) * R * 0.9, Math.sin(q) * R * 0.9, 3.2, q + PI / 2); }
    },
  },
};

/** the per-cast random parts of a motif (cracks, splash, bubbles), R px */
export function motifGeo(kind, R) {
  const g = { q0: rand(TAU), at: -1, ring: new Float32Array(49) };
  if (kind === 'rage') {
    g.cr = [];
    for (let i = 0; i < 9; i++) {
      const q = (i / 9) * TAU + rand(-0.2, 0.2), q1 = q + rand(-0.25, 0.25), r1 = R * rand(0.72, 0.95), p = jagPts(Math.cos(q) * R * 0.1, Math.sin(q) * R * 0.1, Math.cos(q1) * r1, Math.sin(q1) * r1, 0.28, 5);
      g.cr.push(p);
      if (Math.random() < 0.65) { const j = 2 * Math.floor(p.length / 4), sx = p[j], sy = p[j + 1], b = q1 + (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 0.9), L = R * rand(0.2, 0.32); g.cr.push(jagPts(sx, sy, sx + Math.cos(b) * L, sy + Math.sin(b) * L, 0.3, 4)); }
    }
  } else if (kind === 'ink') {
    const n = 15;
    g.sp = Array.from({ length: n }, (_, i) => (i % 3 === 0 ? rand(0.9, 1.02) : rand(0.62, 0.8)));
    g.va = Array.from({ length: n }, () => rand(0.42, 0.55));
    g.drops = Array.from({ length: 6 }, () => [rand(TAU), rand(0.95, 1.08), rand(0.025, 0.05)]);
  } else if (kind === 'ooze') g.bub = Array.from({ length: 12 }, () => [rand(TAU), rand(0.5, 0.92), rand(0.03, 0.07), rand(0.8, 1.6), rand(1)]);
  return g;
}

/** the motif on the floor at (x, y) world px, R px: sw the sweep that draws it on (0..1), fl the flare */
export function drawMotif(ctx, kind, g, x, y, R, C, sw, a, t, fl) {
  const M = MOTIFS[kind] || MOTIFS.rune;
  if (sw <= 0 || a <= 0.01) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ISO); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (M.fill) { // what it is cut into: dark under, the element's light in it
    ctx.beginPath(); M.fill(ctx, R, sw, t, g);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = C.ink; ctx.globalAlpha = (M.dark ? 0.62 : 0.4) * a; ctx.fill(M.rule || 'nonzero');
    if (!M.dark) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = M.bright ? C.col : deep(C.col, 0.3); ctx.globalAlpha = Math.min(1, ((M.bright ? 0.3 : 0.14) + 0.3 * fl) * a * fxK()); ctx.fill(M.rule || 'nonzero'); }
  }
  ctx.beginPath(); M.path(ctx, R, sw, t, g);
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = C.ink; ctx.lineWidth = 3.2; ctx.globalAlpha = 0.45 * a; ctx.translate(0, 1.4 / ISO); ctx.stroke(); ctx.translate(0, -1.4 / ISO);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = deep(C.col, 0.25); ctx.lineWidth = 3; ctx.globalAlpha = Math.min(1, (0.35 + 0.4 * fl) * a * fxK()); ctx.stroke();
  ctx.strokeStyle = C.col; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.85 * a; ctx.stroke();
  if (fl > 0.05) { ctx.strokeStyle = C.hot; ctx.lineWidth = 0.7; ctx.globalAlpha = fl * a; ctx.stroke(); }
  if (M.fine) { ctx.beginPath(); M.fine(ctx, R, sw, t, g); ctx.strokeStyle = C.col; ctx.lineWidth = 0.9; ctx.globalAlpha = (0.45 + 0.4 * fl) * a; ctx.stroke(); }
  if (M.accent && C.alt) { ctx.beginPath(); M.accent(ctx, R, sw, t, g); ctx.strokeStyle = deep(C.alt, 0.2); ctx.lineWidth = 3; ctx.globalAlpha = Math.min(1, 0.45 * a * fxK()); ctx.stroke(); ctx.strokeStyle = C.alt; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.9 * a; ctx.stroke(); }
  ctx.restore();
}

/** three claw rakes across a dragon's motif: dark gashes with the fire in them; rk 0..1 the rake, a its fade */
export function drawClaws(ctx, x, y, R, C, rk, a, fl) {
  if (rk <= 0 || a <= 0.01) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ISO);
  const q = -0.62, ux = Math.cos(q), uy = Math.sin(q), nx = -uy, ny = ux;
  const gash = (o, L, stroke) => {
    const ax = -ux * L * 0.5 + nx * o, ay = -uy * L * 0.5 + ny * o, bx = ax + ux * L * rk, by = ay + uy * L * rk, mx = (ax + bx) / 2 + nx * R * 0.1, my = (ay + by) / 2 + ny * R * 0.1, w = R * 0.1 * Math.min(1, rk * 1.6);
    ctx.moveTo(ax, ay);
    if (stroke) { ctx.quadraticCurveTo(mx, my, bx, by); return; }
    ctx.quadraticCurveTo(mx + nx * w * 2, my + ny * w * 2, bx, by); ctx.quadraticCurveTo(mx - nx * w * 2, my - ny * w * 2, ax, ay);
  };
  const claws = (stroke) => { ctx.beginPath(); for (const [o, L] of [[-R * 0.3, R * 1.3], [0, R * 1.6], [R * 0.3, R * 1.3]]) gash(o, L, stroke); };
  claws(false);
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = C.ink; ctx.globalAlpha = 0.9 * a; ctx.translate(0, 2 / ISO); ctx.fill(); ctx.translate(0, -2 / ISO);
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = C.col; ctx.globalAlpha = Math.min(1, 0.7 * a * fxK()); ctx.fill();
  claws(true); ctx.lineCap = 'round';
  ctx.strokeStyle = C.hot; ctx.lineWidth = 1.1; ctx.globalAlpha = (0.55 + 0.45 * fl) * a; ctx.stroke();
  ctx.restore();
}

// a dragon's flame wings (only for a dragon without wings of its own): shoulder, elbow, wrist, tip; the membrane's
// trailing edge scalloped between three fingers, dark red at the body going to flame at the edge, licks along it
const WS = [5, -48], WE = [30, -78], WW = [54, -96], WT = [90, -88], WF = [[80, -52], [62, -34], [36, -28]], WB = [8, -30];
function wingPts(x, y, s, k, flap) {
  const m = ([u, v]) => { const fu = (u - WS[0]) / 90; return [x + s * (WS[0] + (u - WS[0]) * k), y + WS[1] + (v - WS[1]) * k * (0.75 + 0.25 * k) + flap * fu * fu * 14]; };
  return { S: m(WS), E: m(WE), W: m(WW), T: m(WT), F: WF.map(m), B: m(WB) };
}
/** the wings, behind him: k 0..1 unfolding, a their fade */
export function drawWings(ctx, x, y, C, k, a, t) {
  if (k <= 0.02 || a <= 0.01) return;
  const flap = Math.sin(t * 6) * (1 - k * 0.6);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const P = wingPts(x, y, s, k, flap), F = P.F, W = P.W, edge = [P.T, ...F, P.B];
    ctx.beginPath(); ctx.moveTo(P.S[0], P.S[1]); ctx.quadraticCurveTo(P.E[0], P.E[1] - 4, P.W[0], P.W[1]); ctx.lineTo(P.T[0], P.T[1]);
    for (let i = 1; i < edge.length; i++) { const p0 = edge[i - 1], f = edge[i], mx = (p0[0] + f[0]) / 2, my = (p0[1] + f[1]) / 2; ctx.quadraticCurveTo(mx + (W[0] - mx) * 0.32, my + (W[1] - my) * 0.32, f[0], f[1]); }
    ctx.closePath();
    const gr = ctx.createLinearGradient(P.S[0], P.S[1], (P.T[0] + F[1][0]) / 2, (P.T[1] + F[1][1]) / 2); // the membrane: dark at the body, flame at the edge
    gr.addColorStop(0, '#5a1004'); gr.addColorStop(0.55, '#a8300a'); gr.addColorStop(1, C.col);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = gr; ctx.globalAlpha = 0.45 * a; ctx.fill();
    ctx.strokeStyle = deep(C.col, 0.1); ctx.lineWidth = 2; ctx.globalAlpha = 0.6 * a; ctx.stroke(); // its edge
    ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); // the bones, rim-lit
    ctx.moveTo(P.S[0], P.S[1]); ctx.quadraticCurveTo(P.E[0], P.E[1] - 4, P.W[0], P.W[1]); ctx.lineTo(P.T[0], P.T[1]);
    for (const [f, o] of [[F[0], W], [F[1], W], [F[2], P.E]]) { ctx.moveTo(o[0], o[1]); ctx.lineTo(f[0], f[1]); }
    ctx.strokeStyle = C.col; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 * a; ctx.stroke();
    ctx.strokeStyle = C.hot; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.7 * a; ctx.stroke();
    ctx.beginPath(); // flame licks flickering off the trailing edge
    for (let i = 1; i < edge.length; i++) for (let j = 0; j < 3; j++) {
      const p0 = edge[i - 1], f = edge[i], u = (j + 0.5) / 3, bx = p0[0] + (f[0] - p0[0]) * u, by = p0[1] + (f[1] - p0[1]) * u, h = 4 + 7 * Math.max(0, noise1(i * 3.1 + j * 1.7 + t * 9, 4) + 0.3), lean = s * 2;
      ctx.moveTo(bx - 2, by); ctx.quadraticCurveTo(bx - 1, by - h * 0.5, bx + lean, by - h); ctx.quadraticCurveTo(bx + 1, by - h * 0.5, bx + 2, by);
    }
    ctx.fillStyle = C.col; ctx.globalAlpha = 0.55 * a; ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/** flame tongues for a dragon's moment: 6-10 tapered licks round her, swaying on noise, rising and dying within 0.6 s */
export function flameTongues(n) {
  return Array.from({ length: n }, (_, i) => ({ q: (i / n) * TAU + rand(-0.3, 0.3), r: rand(9, 20), d: rand(0, 0.14), life: rand(0.36, 0.46), h: rand(55, 110), w: rand(5, 8.5), s: rand(9) }));
}
const TX = new Float32Array(12), TY = new Float32Array(12), TW = new Float32Array(12);
export function drawTongues(ctx, x, y, C, k, front, list) {
  ctx.globalCompositeOperation = 'lighter';
  const n = 10;
  for (const g of list) {
    const kt = (k - g.d) / g.life;
    if (kt <= 0 || kt >= 1 || (Math.sin(g.q) > 0) !== front) continue;
    const grow = easeOut3(Math.min(1, kt * 2.5)), H = g.h * (0.35 + 0.65 * grow), zb = g.h * 0.45 * kt * kt, W = g.w * (1 - 0.55 * kt), al = Math.sqrt(Math.sin(Math.PI * kt));
    const bx = x + Math.cos(g.q) * g.r, by = y + Math.sin(g.q) * g.r * ISO;
    for (let j = 0; j <= n; j++) { // the spine, swaying more toward the tip
      const f = j / n;
      TX[j] = bx + (noise1(f * 2.2 - k * 6, g.s) * 7 + noise1(f * 4.5 - k * 11, g.s + 3) * 2.5) * f;
      TY[j] = by - zb - H * f;
      TW[j] = W * (f < 0.28 ? 0.55 + 1.6 * f : (1 - f) * 1.4);
    }
    for (const [col, ws, a0] of [[deep(C.col, 0.15), 1, 0.5], [C.col, 0.62, 0.6], [C.hot, 0.28, 0.55]]) {
      ctx.beginPath(); ctx.moveTo(TX[0] - TW[0] * ws, TY[0]);
      for (let j = 1; j <= n; j++) ctx.lineTo(TX[j] - TW[j] * ws, TY[j]);
      for (let j = n; j >= 0; j--) ctx.lineTo(TX[j] + TW[j] * ws, TY[j]);
      ctx.fillStyle = col; ctx.globalAlpha = Math.min(1, a0 * al * (ws < 0.5 ? 1 - kt : 1) * fxK()); ctx.fill();
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/** the Dragoon's spear of light rising behind him: a lance head, gold wings at its guard, a shaft to the floor */
export function drawLance(ctx, x, y, C, k, a) {
  if (k <= 0 || a <= 0.01) return;
  const ty = y - 40 - 115 * easeOut3(k), hw = 7, L = 50;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  glow(ctx, x, ty + L * 0.6, 34, deep(C.col, 0.25), 0.5 * a);
  ctx.strokeStyle = deep(C.col, 0.2); ctx.lineWidth = 5; ctx.globalAlpha = Math.min(1, 0.5 * a * fxK()); ctx.beginPath(); ctx.moveTo(x, ty + L); ctx.lineTo(x, y); ctx.stroke(); // the shaft
  ctx.strokeStyle = C.col; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.7 * a; ctx.stroke();
  const head = () => { ctx.beginPath(); ctx.moveTo(x, ty); ctx.lineTo(x + hw, ty + L * 0.66); ctx.lineTo(x, ty + L); ctx.lineTo(x - hw, ty + L * 0.66); ctx.closePath(); };
  head(); ctx.fillStyle = deep(C.col, 0.2); ctx.globalAlpha = Math.min(1, 0.55 * a * fxK()); ctx.fill();
  ctx.strokeStyle = C.col; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.85 * a; ctx.stroke();
  ctx.strokeStyle = C.alt; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.8 * a; ctx.stroke();
  ctx.strokeStyle = C.hot; ctx.lineWidth = 1; ctx.globalAlpha = 0.8 * a; ctx.beginPath(); ctx.moveTo(x, ty + 4); ctx.lineTo(x, ty + L - 4); ctx.stroke(); // the ridge
  ctx.beginPath(); // gold wings at the guard
  for (const s of [-1, 1]) { ctx.moveTo(x + s * 3, ty + L + 1); ctx.quadraticCurveTo(x + s * 14, ty + L - 2, x + s * 26, ty + L - 12); ctx.quadraticCurveTo(x + s * 18, ty + L + 2, x + s * 10, ty + L + 8); }
  ctx.strokeStyle = deep(C.alt, 0.2); ctx.lineWidth = 3.4; ctx.globalAlpha = Math.min(1, 0.5 * a * fxK()); ctx.stroke();
  ctx.strokeStyle = C.alt; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.9 * a; ctx.stroke();
  hot(ctx, x, ty + 2, 3, C.hot, 0.8 * a);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
/** wind streaks swept round him: tapered arcs at several heights, the near ones over him */
export function windStreaks(n) { return Array.from({ length: n }, (_, i) => ({ z: 8 + (i / n) * 80 + rand(-4, 4), q0: rand(TAU), A: rand(1.3, 2.2), r: rand(22, 34), d: rand(0, 0.25), life: rand(0.35, 0.5), spin: rand(7, 10) * (i % 2 ? 1 : -1) })); }
export function drawStreaks(ctx, x, y, C, k, front, list) {
  ctx.lineCap = 'round';
  for (const g of list) {
    const kt = (k - g.d) / g.life;
    if (kt <= 0 || kt >= 1) continue;
    const env = Math.sin(Math.PI * kt), qh = g.q0 + g.spin * (k - g.d), n = 9;
    let x0 = 0, y0 = 0, q0 = 0;
    for (let j = 0; j <= n; j++) {
      const f = j / n, q = qh - Math.sign(g.spin) * (1 - f) * g.A, px = x + Math.cos(q) * g.r, py = y - g.z - 4 * kt + Math.sin(q) * g.r * ISO;
      if (j && (Math.sin((q + q0) / 2) > 0) === front) {
        const w = (0.5 + 2 * Math.sin(Math.PI * f)) * env;
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(C.col, 0.2); ctx.lineWidth = w + 1.4; ctx.globalAlpha = Math.min(1, 0.4 * env * fxK()); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(px, py); ctx.stroke();
        ctx.strokeStyle = f > 0.7 ? C.hot : C.col; ctx.lineWidth = Math.max(0.6, w * 0.6); ctx.globalAlpha = 0.85 * env * (0.4 + 0.6 * f); ctx.stroke();
      }
      x0 = px; y0 = py; q0 = q;
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/** a halo over his head: its back half (front=false) behind him, its front half over him */
export function drawHalo(ctx, x, y, C, a, k, front) {
  if (a <= 0.01) return;
  const cy = y - 70 - 4 * easeOut(k), r = 11 + 3 * easeOut(k);
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  if (!front) glow(ctx, x, cy, 16, deep(C.col, 0.2), 0.45 * a);
  for (const [col, w, al] of [[deep(C.col, 0.2), 3.2, 0.6 * fxK()], [C.col, 1.6, 0.9], [C.hot, 0.8, 0.9]]) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = Math.min(1, al * a); ctx.beginPath(); ctx.ellipse(x, cy, r, r * 0.32, 0, front ? 0 : PI, front ? PI : TAU); ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
