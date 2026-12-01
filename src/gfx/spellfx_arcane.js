// Spell effects, arcane / void / shadow (docs/SPELL_FX.md): inscribed glyph circles with each curse's own sigil, rift
// tears, a black hole with its accretion disc and lensing, orbiting rune seals, the glass nova, soul wisps, void tendrils,
// the ink wave, the hex dome in its element skins and the dither dissolve. One palette each: shadow is ink black with a
// cold teal rim, void is black with a white rim, arcane is magenta and cyan.
import { G } from '../state.js';
import { spawn, elem, addDecal } from './vfx.js';
import { SKILLS } from '../data/skills.js';
import { sfx } from '../core/audio.js';
import { camera } from '../core/view.js';
import { kill } from '../game/combat.js';
import { OPEN, addTiles, allOpen, rectClip } from './fxkit.js';
import { NovaWave, AuraFx } from '../game/hazards.js';
import {
  glow, hot, ring, streak, star, floorGlow, floorEllipse, runePath, lens, refractRing, Ribbon, addFx, light, flash, hitStop, fxN, deep, onFloor,
  easeOut, easeOut3, pulse, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, HW, HH, makeCanvas, mixHex, puffSprite, noise1,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const easeIn3 = (k) => k * k * k;
const sstep = (a, b, v) => { const k = K(v, a, b); return k * k * (3 - 2 * k); };
const idOf = (name, cls) => { for (const id in SKILLS) { const s = SKILLS[id]; if (s.name === name && (!cls || s.classId === cls)) return id; } return null; };
export const SHADOW = { rim: '#4fe8d6', hot: '#d4fff8', deep: '#0a4a48', ink: '#04080a' }; // ink black, a cold teal rim
export const VOID = { rim: '#f2f0ff', hot: '#ffffff', deep: '#3a3a5a', ink: '#000000' }; // black, a white rim
export const ARC = { mag: '#ff46d2', cyan: '#3ee4ff', hot: '#ffe6fa', deep: '#5a0a58' }; // arcane: magenta and cyan
/** a spell's palette by element: the glow, a near-white core, a deep body colour */
function pal(el) {
  if (el === 'shadow') return { glow: SHADOW.rim, core: SHADOW.hot, dark: SHADOW.deep };
  if (el === 'arcane') return { glow: ARC.mag, core: ARC.hot, dark: ARC.deep };
  if (el === 'blood') return { glow: '#ff3040', core: '#ffd0d0', dark: '#5a0010' };
  const E = elem(el);
  return { glow: E.glow, core: E.core, dark: deep(E.glow, 0.6) };
}
/** a stroke in whole pixels with a dark hairline 1 px under it (bright lines crossing a bright floor) */
function underline(ctx, path, w, ink, a) {
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = ink; ctx.lineWidth = w + 1; ctx.globalAlpha = a;
  ctx.translate(0, 1.2); path(); ctx.stroke(); ctx.translate(0, -1.2);
}

/** the floor of the room round (x, y) within r tiles: the floor tiles joined to it, so a front ends at the walls and never
 *  runs on into the next room's floor behind them (a cached Path2D of tile diamonds in world px) */
let roomWorld = null;
const roomCache = new Map();
export function roomPath(x, y, r) {
  const w = G.world, m = w && w.map;
  if (!m) return null;
  if (w !== roomWorld) { roomWorld = w; roomCache.clear(); }
  const key = `${Math.round(x * 4)},${Math.round(y * 4)},${Math.round(r * 4)}`;
  let p = roomCache.get(key);
  if (p !== undefined) return p;
  const R = Math.ceil(r + 1.5), cx = Math.floor(x), cy = Math.floor(y), n = R * 2 + 1, lim = (r + 1.2) * (r + 1.2), seen = new Uint8Array(n * n), q = [];
  const ok = (tx, ty) => { const i = (ty - cy + R) * n + (tx - cx + R); if (tx < cx - R || tx > cx + R || ty < cy - R || ty > cy + R || seen[i]) return false; seen[i] = 1; return (tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 <= lim && m.isFloor(tx + 0.5, ty + 0.5); };
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (ok(cx + dx, cy + dy)) { q.push(cx + dx, cy + dy); break; }
  p = null;
  if (q.length) {
    for (let i = 0; i < q.length; i += 2) {
      const tx = q[i], ty = q[i + 1];
      if (ok(tx + 1, ty)) q.push(tx + 1, ty); if (ok(tx - 1, ty)) q.push(tx - 1, ty); if (ok(tx, ty + 1)) q.push(tx, ty + 1); if (ok(tx, ty - 1)) q.push(tx, ty - 1);
    }
    if (allOpen(x, y, r, (tx, ty) => m.isFloor(tx + 0.5, ty + 0.5))) p = OPEN;
    else {
      const T = new Set();
      for (let i = 0; i < q.length; i += 2) T.add(q[i + 1] * 100003 + q[i]);
      const has = (tx, ty) => T.has(ty * 100003 + tx);
      p = rectClip(x, y, r, has);
      if (!p) { p = new Path2D(); addTiles(p, has, cx - R, cy - R, cx + R, cy + R); }
    }
  }
  if (roomCache.size > 96) roomCache.clear();
  roomCache.set(key, p);
  return p;
}
/** draw fn(ctx) clipped to the room's floor within r tiles of (x, y) (fxkit's onFloor where there is no room to find) */
export function inRoom(ctx, x, y, r, fn) {
  const p = roomPath(x, y, r);
  if (!p) return onFloor(ctx, x, y, r, fn);
  ctx.save(); if (p !== OPEN) ctx.clip(p); fn(ctx); ctx.restore();
}

/** an effect's floor part on the 'ground' layer (drawn before the walls and bodies, so a near wall's face hides it) */
const floorPart = (e, end = () => e.dur) => addFx({ add: false, update: () => e.t < end(), draw: (c) => e.drawFloor(c) }, 'ground');

// ================================================================ A1 glyph: an inscribed arcane circle, each curse its sigil
const arrowIn = (c, q, s) => { // an arrow from the rim driving in to the centre
  const ax = Math.cos(q), ay = Math.sin(q), tx = ax * s * 0.32, ty = ay * s * 0.32;
  c.moveTo(ax * s * 1.05, ay * s * 1.05); c.lineTo(tx, ty);
  for (const b of [-0.55, 0.55]) { const bq = q + b; c.moveTo(tx + Math.cos(bq) * s * 0.3, ty + Math.sin(bq) * s * 0.3); c.lineTo(tx, ty); }
};
/** the curses' central sigils, stroked round (0, 0) at size s (unit -1..1; drawn lying on the floor) */
export const SIGILS = {
  amp(c, s) { for (let i = 0; i < 4; i++) { const q = (i * TAU) / 4; c.moveTo(Math.cos(q + 0.35) * s * 0.62, Math.sin(q + 0.35) * s * 0.62); c.arc(0, 0, s * 0.62, q + 0.35, q + 1.22); arrowIn(c, q + Math.PI / 4 + 0.0, s); } },
  decrep(c, s) { for (let j = 0; j < 3; j++) { const y = (-0.85 + j * 0.55) * s; c.moveTo(-0.75 * s, y); c.lineTo(0, y + 0.45 * s); c.lineTo(0.75 * s, y); } c.moveTo(-0.5 * s, 0.95 * s); c.lineTo(0.5 * s, 0.95 * s); },
  tap(c, s) { c.moveTo(0, -s); c.quadraticCurveTo(s * 0.8, -0.05 * s, s * 0.6, s * 0.35); c.arc(0, s * 0.35, s * 0.6, 0, Math.PI); c.quadraticCurveTo(-s * 0.8, -0.05 * s, 0, -s); c.moveTo(-0.22 * s, 0.1 * s); c.lineTo(0, 0.62 * s); c.lineTo(0.22 * s, 0.1 * s); },
  conv(c, s) { c.moveTo(0, -s); c.lineTo(0, s); c.moveTo(-0.6 * s, -0.3 * s); c.lineTo(0.6 * s, -0.3 * s); for (let i = 0; i < 4; i++) { const q = Math.PI / 4 + (i * TAU) / 4; c.moveTo(Math.cos(q) * s * 0.55, Math.sin(q) * s * 0.55 - 0.3 * s); c.lineTo(Math.cos(q) * s * 0.85, Math.sin(q) * s * 0.85 - 0.3 * s); } },
  inq(c, s) { c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.95, s, 0); c.quadraticCurveTo(0, s * 0.95, -s, 0); c.moveTo(s * 0.3, 0); c.arc(0, 0, s * 0.3, 0, TAU); for (const q of [-2.2, -1.57, -0.94]) { c.moveTo(Math.cos(q) * s * 0.62, Math.sin(q) * s * 0.62); c.lineTo(Math.cos(q) * s * 0.95, Math.sin(q) * s * 0.95); } },
  hex(c, s) { c.moveTo(0, 0); for (let i = 1; i <= 30; i++) { const u = i / 30, q = u * TAU * 2.2; c.lineTo(Math.cos(q) * s * u, Math.sin(q) * s * u); } },
  wither(c, s) { c.moveTo(-0.6 * s, -s); c.lineTo(0.6 * s, -s); c.lineTo(-0.6 * s, s); c.lineTo(0.6 * s, s); c.lineTo(-0.6 * s, -s); c.moveTo(0, 0.1 * s); c.lineTo(0, 0.55 * s); },
  bhex(c, s) { c.moveTo(s * 0.55, 0); c.arc(0, 0, s * 0.55, 0, TAU); for (let i = 0; i < 7; i++) { const q = (i * TAU) / 7; c.moveTo(Math.cos(q - 0.2) * s * 0.55, Math.sin(q - 0.2) * s * 0.55); c.lineTo(Math.cos(q) * s, Math.sin(q) * s); c.lineTo(Math.cos(q + 0.2) * s * 0.55, Math.sin(q + 0.2) * s * 0.55); } },
  hyst(c, s) { for (let i = 0; i < 3; i++) { const q = (i * TAU) / 3, cx = Math.cos(q) * s * 0.42, cy = Math.sin(q) * s * 0.42; c.moveTo(cx + Math.cos(q + Math.PI) * s * 0.42, cy + Math.sin(q + Math.PI) * s * 0.42); c.arc(cx, cy, s * 0.42, q + Math.PI, q + Math.PI + 4.2); } },
  pup(c, s) { c.moveTo(-0.85 * s, -0.75 * s); c.lineTo(0.85 * s, -0.75 * s); c.moveTo(0, -s); c.lineTo(0, -0.5 * s); for (const x of [-0.65, 0, 0.65]) { c.moveTo(x * s, -0.75 * s); c.lineTo(x * 0.7 * s, x ? 0.55 * s : 0.1 * s); } c.moveTo(0.2 * s, 0.32 * s); c.arc(0, 0.32 * s, 0.2 * s, 0, TAU); c.moveTo(0, 0.52 * s); c.lineTo(0, 0.95 * s); },
  mark(c, s) { c.moveTo(s * 0.7, 0); c.arc(0, 0, s * 0.7, 0, TAU); for (let i = 0; i < 4; i++) { const q = (i * TAU) / 4; c.moveTo(Math.cos(q) * s * 0.45, Math.sin(q) * s * 0.45); c.lineTo(Math.cos(q) * s, Math.sin(q) * s); } c.moveTo(-0.18 * s, -0.18 * s); c.lineTo(0.18 * s, 0.18 * s); c.moveTo(0.18 * s, -0.18 * s); c.lineTo(-0.18 * s, 0.18 * s); },
  moon(c, s) { c.moveTo(Math.cos(Math.PI * 0.3) * s, Math.sin(Math.PI * 0.3) * s); c.arc(0, 0, s, Math.PI * 0.3, Math.PI * 1.7); c.arc(s * 0.4, 0, s * 0.78, Math.PI * 1.6, Math.PI * 0.4, true); },
  doom(c, s) {
    c.moveTo(-0.62 * s, 0.32 * s); c.arc(0, -0.15 * s, 0.78 * s, Math.PI * 0.8, Math.PI * 2.2); c.lineTo(0.42 * s, 0.8 * s); c.lineTo(-0.42 * s, 0.8 * s); c.closePath();
    for (const x of [-0.32, 0.32]) { c.moveTo((x + 0.2) * s, -0.1 * s); c.arc(x * s, -0.1 * s, 0.2 * s, 0, TAU); }
    c.moveTo(-0.1 * s, 0.32 * s); c.lineTo(0, 0.14 * s); c.lineTo(0.1 * s, 0.32 * s);
    for (const x of [-0.2, 0, 0.2]) { c.moveTo(x * s, 0.55 * s); c.lineTo(x * s, 0.8 * s); }
  },
};
/**
 * Draws a glyph circle on the floor at world px (px, py), outer radius R px. g: { on 0..1 how much is inscribed,
 * a alpha, rot, col, dk (deep colour), ink (the dark hairline), n star points, seed, hot 0..1 the flare, sigil (SIGILS key) }.
 */
export function drawGlyph(ctx, px, py, R, g) {
  const a = g.a ?? 1, on = g.on ?? 1, rot = g.rot || 0, col = g.col, dk = g.dk || deep(col, 0.55), ink = g.ink || '#05030a', n = g.n || 7, hotK = g.hot || 0;
  if (a <= 0.01 || R < 2) return;
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, px, py, R * 1.2, col, (0.14 + 0.26 * hotK) * a * on);
  ctx.save(); ctx.translate(px, py); ctx.scale(1, ISO);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const s1 = K(on, 0, 0.35), s2 = K(on, 0.1, 0.45), s3 = K(on, 0.2, 0.65), s4 = K(on, 0.35, 0.9), sg = easeOut3(K(on, 0.3, 0.7));
  const sig = g.sigil && SIGILS[g.sigil], ss = R * 0.2 * (0.6 + 0.4 * sg);
  const path = () => {
    ctx.beginPath();
    if (s1 > 0) { ctx.moveTo(Math.cos(rot - Math.PI / 2) * R, Math.sin(rot - Math.PI / 2) * R); ctx.arc(0, 0, R, rot - Math.PI / 2, rot - Math.PI / 2 + s1 * TAU); }
    if (s2 > 0) { const r2 = R * 0.78, a0 = -rot * 1.3 + Math.PI / 2; ctx.moveTo(Math.cos(a0) * r2, Math.sin(a0) * r2); ctx.arc(0, 0, r2, a0, a0 - s2 * TAU, true); }
    if (s2 > 0) { const r3 = R * 0.3, a0 = rot * 2; ctx.moveTo(Math.cos(a0) * r3, Math.sin(a0) * r3); ctx.arc(0, 0, r3, a0, a0 + s2 * TAU); }
    if (s3 > 0) { // the polygram {n/k} between the rings, stroke by stroke
      const step = n === 5 ? 2 : 3, r2 = R * 0.78, tot = s3 * n, q0 = -rot * 0.6;
      for (let i = 0; i < Math.ceil(tot); i++) {
        const f = Math.min(1, tot - i), qa = q0 + (i * step * TAU) / n, qb = q0 + ((i + 1) * step * TAU) / n;
        const ax = Math.cos(qa) * r2, ay = Math.sin(qa) * r2, bx = Math.cos(qb) * r2, by = Math.sin(qb) * r2;
        const cut = sig ? 0.32 / 0.78 : 0; // with a sigil, the star's lines stop at the inner ring
        if (!cut) { ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); continue; }
        ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * Math.min(f, 0.5 - cut * 0.5), ay + (by - ay) * Math.min(f, 0.5 - cut * 0.5));
        if (f > 0.5 + cut * 0.5) { ctx.moveTo(ax + (bx - ax) * (0.5 + cut * 0.5), ay + (by - ay) * (0.5 + cut * 0.5)); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); }
      }
    }
    for (let i = 0; i < 24 && s1 >= 1; i++) { // ticks between the rings
      const q = rot + (i * TAU) / 24, r0 = R * 0.8, r1 = R * (i % 3 ? 0.84 : 0.88);
      ctx.moveTo(Math.cos(q) * r0, Math.sin(q) * r0); ctx.lineTo(Math.cos(q) * r1, Math.sin(q) * r1);
    }
  };
  const sigPath = () => { ctx.beginPath(); if (sig && sg > 0) sig(ctx, ss); };
  const stroke = (pth, w, c, al) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al * a; pth(); ctx.stroke(); };
  // a dark hairline under every bright stroke (1 px down on screen), then the deep body, the colour, the white-hot flare
  ctx.globalCompositeOperation = 'source-over'; ctx.translate(0, 1.2 / ISO);
  stroke(path, 2.6, ink, 0.5); if (sig) stroke(sigPath, 3.6, ink, 0.65 * sg);
  ctx.translate(0, -1.2 / ISO); ctx.globalCompositeOperation = 'lighter';
  stroke(path, R > 40 ? 5 : 3.5, dk, 0.55 + 0.3 * hotK);
  stroke(path, 1.4, col, 0.9);
  if (hotK > 0) stroke(path, 0.8, '#ffffff', hotK * 0.8);
  if (sig && sg > 0) { // the curse's own mark, the focal point: thicker, brightest
    stroke(sigPath, 5, dk, 0.7 * sg); stroke(sigPath, 2.2, col, sg); stroke(sigPath, 0.9, g.core || '#ffffff', (0.35 + 0.65 * hotK) * sg);
  }
  // runes popping in one by one round the band, the newest flaring white
  const nr = Math.max(6, Math.min(14, Math.round(R / 7))), shown = s4 * nr, rs = Math.max(2.2, R * 0.055);
  for (let i = 0; i < Math.floor(shown + 0.999); i++) {
    const f = Math.min(1, shown - i), q = rot * 0.7 + (i * TAU) / nr + 0.13, rx = Math.cos(q) * R * 0.92, ry = Math.sin(q) * R * 0.92;
    ctx.globalAlpha = a * f; ctx.strokeStyle = f < 1 ? '#ffffff' : g.runeCol || col; ctx.lineWidth = 1.1;
    ctx.beginPath(); runePath(ctx, (g.seed || 0) + i * 5, rx, ry, rs * (1 + (1 - f) * 0.8), q + Math.PI / 2); ctx.stroke();
  }
  ctx.restore();
  if (hotK > 0) { hot(ctx, px, py, R * 0.22 * (1 + hotK), g.core || '#ffffff', 0.45 * hotK * a); floorGlow(ctx, px, py, R * 1.4, col, 0.4 * hotK * a); }
  ctx.globalAlpha = 1;
}
/** a curse's glyph: inscribed fast, a pulse, a flare at ~0.55 s with motes, fading to a held ring at radius r */
export class Glyph {
  constructor(x, y, r, el, o = {}) {
    const C = o.col ? { glow: o.col, dark: deep(o.col, 0.55), core: mixHex(o.col, '#ffffff', 0.7) } : pal(el);
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 1.25, add: true, col: C.glow, dk: C.dark, core: C.core, sigil: o.sigil, n: o.n || [5, 7, 8][randi(0, 2)], seed: randi(0, 50), spin: rand(0.5, 0.9) * (Math.random() < 0.5 ? -1 : 1), flared: false });
    light(x, y, r * 1.5, 0.8, 4, this.col);
  }
  update(dt) {
    this.t += dt;
    if (!this.flared && this.t > 0.5) {
      this.flared = true;
      const n = fxN(Math.min(40, 10 + this.r * 8));
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), d = this.r * (Math.random() < 0.6 ? 1 : 0.78);
        spawn({ type: 'ember', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: 1, vz: rand(25, 70), life: rand(0.4, 0.8), size: rand(0.8, 1.6), ramp: [this.core, this.col, this.dk], add: true, seed: i });
      }
      if (this.sigil) for (let i = 0; i < fxN(8); i++) spawn({ type: 'ember', x: this.x + rand(-0.25, 0.25), y: this.y + rand(-0.25, 0.25), z: 2, vz: rand(40, 80), life: rand(0.5, 0.9), size: rand(1, 1.6), ramp: [this.core, this.col], add: true, seed: i * 3 });
      light(this.x, this.y, this.r * 2.2, 1.2, 6, this.col);
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y), R = this.r * R2PX;
    const a = Math.min(1, t / 0.05) * (t > this.dur - 0.4 ? (this.dur - t) / 0.4 : 1);
    const beat = 0.5 + 0.5 * Math.sin(t * 18);
    inRoom(ctx, this.x, this.y, this.r + 0.3, (c) => drawGlyph(c, px, py, R * (1 + 0.03 * pulse(K(t, 0.45, 0.8))), { on: K(t, 0, 0.5), a, rot: t * this.spin, col: this.col, dk: this.dk, core: this.core, n: this.n, seed: this.seed, sigil: this.sigil, hot: pulse(K(t, 0.46, 0.8), 0.2) + 0.12 * beat * K(t, 0.2, 0.45) }));
  }
}

// ================================================================ A2 rift: a tear in the world
export class Rift {
  constructor(x, y, o = {}) {
    Object.assign(this, { x, y, t: 0, dur: o.dur || 0.6, h: o.h || 74, w: o.w || 20, z: o.z ?? 4, col: o.col || SHADOW.rim, add: false, wait: o.delay || 0 });
    const n = 14;
    this.jl = Array.from({ length: n + 1 }, () => rand(0.55, 1.15)); this.jr = Array.from({ length: n + 1 }, () => rand(0.55, 1.15));
    this.jx = Array.from({ length: n + 1 }, () => rand(-1.6, 1.6));
    this.stars = Array.from({ length: 7 }, () => [rand(0.15, 0.85), rand(-0.5, 0.5), rand(0.6, 1.6), rand(TAU)]);
    this.started = false;
  }
  start() {
    this.started = true;
    const c = this.col;
    for (let i = 0; i < fxN(16); i++) { // drawn in from round about
      const a = rand(TAU), d = rand(0.6, 1.4);
      spawn({ type: 'ember', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: rand(5, this.h), life: rand(0.3, 0.5), size: rand(0.7, 1.3), ramp: [c, mixHex(c, '#ffffff', 0.6)], add: true, seed: i,
        drag: 0, upd: (p) => { p.vx = (this.x - p.x) * 6; p.vy = (this.y - p.y) * 6; p.vz = (this.z + this.h / 2 - p.z) * 6; } });
    }
    light(this.x, this.y, 2.6, 1.1, this.h / 2, c);
  }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; return true; }
    if (!this.started) this.start();
    this.t += dt;
    const k = this.t / this.dur;
    if (k > 0.15 && k < 0.8 && Math.random() < dt * 40) { // sparks spilling off the lips
      const u = rand(0.2, 0.8), side = Math.random() < 0.5 ? -1 : 1;
      spawn({ type: 'spark', x: this.x, y: this.y, z: this.z + this.h * (1 - u), vx: side * rand(0.6, 1.8), vy: -side * rand(0.6, 1.8), vz: rand(-10, 60), g: 260, drag: 1, life: rand(0.25, 0.45), size: rand(0.8, 1.3), ramp: [mixHex(this.col, '#ffffff', 0.6), this.col, deep(this.col)], hot: mixHex(this.col, '#ffffff', 0.6), add: true });
    }
    if (!this.snapped && k > 0.82) { this.snapped = true; light(this.x, this.y, 3.2, 1.5, this.h / 2, mixHex(this.col, '#ffffff', 0.5)); }
    return this.t < this.dur;
  }
  open() { const k = this.t / this.dur; return k < 0.25 ? easeOut3(k / 0.25) : k < 0.8 ? 1 + 0.06 * Math.sin(this.t * 30) : Math.max(0, 1 - (k - 0.8) / 0.08); }
  edge(px, top, side) {
    const n = this.jl.length - 1, o = this.open(), out = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, hw = (this.w / 2) * Math.sin(Math.PI * u) * o * (side < 0 ? this.jl[i] : this.jr[i]);
      out.push(px + this.jx[i] * Math.sin(Math.PI * u) + side * hw, top + this.h * u);
    }
    return out;
  }
  draw(ctx) {
    if (!this.started) return;
    const [px, gy] = P(this.x, this.y), top = gy - this.z - this.h, k = this.t / this.dur, o = this.open();
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, px, gy, 26 * (0.4 + o), this.col, 0.4 * o);
    glow(ctx, px, top + this.h / 2, this.h * 0.5, deep(this.col, 0.5), 0.4 * o);
    if (o > 0.02) {
      const L = this.edge(px, top, -1), Rr = this.edge(px, top, 1);
      const shape = () => { ctx.beginPath(); ctx.moveTo(L[0], L[1]); for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]); for (let i = Rr.length - 2; i >= 0; i -= 2) ctx.lineTo(Rr[i], Rr[i + 1]); ctx.closePath(); };
      ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.55; ctx.strokeStyle = '#020104'; ctx.lineWidth = 3.5; shape(); ctx.stroke(); // a dark outline: reads on any floor
      ctx.globalAlpha = 0.96; ctx.fillStyle = '#030206'; shape(); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.4; ctx.fillStyle = deep(this.col, 0.75); shape(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (const [u, v, s, ph] of this.stars) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.t * 9 + ph); ctx.fillRect(Math.round(px + v * this.w * o * 0.6), Math.round(top + this.h * u), s, s); }
      const lip = (pts, dx, c, w, al) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al; ctx.beginPath(); ctx.moveTo(pts[0] + dx, pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] + dx, pts[i + 1]); ctx.stroke(); };
      lip(L, -1.5, '#ff2a6a', 2, 0.75); lip(Rr, 1.5, '#2ae0ff', 2, 0.75); // the chromatic lips
      lip(L, 0, this.col, 4, 0.4); lip(Rr, 0, this.col, 4, 0.4);
      lip(L, 0, mixHex(this.col, '#ffffff', 0.75), 1, 0.9); lip(Rr, 0, mixHex(this.col, '#ffffff', 0.75), 1, 0.9);
    }
    if (k > 0.78) { // snapped shut: a flash line down the seam
      const f = 1 - K(k, 0.8, 1);
      streak(ctx, px, top + this.h / 2, this.h * 1.3 * (0.6 + f * 0.6), 1.2, mixHex(this.col, '#ffffff', 0.7), f, Math.PI / 2);
      streak(ctx, px, top + this.h / 2, this.h * 1.1, 0.9, this.col, f * 0.8);
      star(ctx, px, top + this.h / 2, 14 * f + 5, '#ffffff', f);
    }
    ctx.globalAlpha = 1;
  }
}
/** a rift at (x0, y0) as one leaves, and at (x1, y1) as one arrives */
export function riftPair(x0, y0, x1, y1, col, s = 1) {
  addFx(new Rift(x0, y0, { col, h: 74 * s, w: 20 * s, dur: 0.5 }));
  addFx(new Rift(x1, y1, { col, h: 74 * s, w: 20 * s, dur: 0.6, delay: 0.08 }));
}

// ================================================================ A3 lens: a black hole, its disc and the light bent round it
const DOP_HOT = '#e0fcff', DOP_NEAR = '#46dcff', DOP_FAR = '#e83ac4'; // the disc: blue-shifted where it comes at us, red-shifted where it goes
class Singularity {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 1.12, add: false, popped: false, z: 26, spin: Math.random() < 0.5 ? 1 : -1, tilt: rand(-0.12, 0.12) });
    const n = fxN(Math.min(90, 40 + r * 18));
    for (let i = 0; i < n; i++) {
      const p0 = { ang: rand(TAU), rad: r * rand(0.45, 1.05), w: rand(1.6, 2.6), wait: rand(0, 0.35) }, near = Math.random() < 0.5;
      spawn({ type: 'spark', x, y, z: this.z + rand(-3, 3), life: rand(0.55, 0.7), size: rand(1, 1.8), len: 22, stretch: 0.06, ramp: near ? [DOP_HOT, DOP_NEAR, deep(DOP_NEAR)] : [DOP_HOT, DOP_FAR, deep(DOP_FAR)], hot: DOP_HOT, add: true, drag: 0, free: true,
        upd: (p, dt) => {
          if (p0.wait > 0) { p0.wait -= dt; p.vx = p.vy = 0; p.life = Math.max(p.life, 0.3); return true; }
          p0.rad -= dt * (0.6 + 1.6 / Math.max(0.25, p0.rad)) * r * 0.45; p0.ang += this.spin * dt * p0.w * 1.6 / Math.max(0.2, p0.rad);
          if (p0.rad < 0.22) return false;
          const nx = x + Math.cos(p0.ang) * p0.rad, ny = y + Math.sin(p0.ang) * p0.rad;
          p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; p.vz = 0;
          return true;
        } });
    }
    light(x, y, r * 2, 0.9, 20, DOP_NEAR);
    floorPart(this);
  }
  update(dt) {
    this.t += dt;
    if (!this.popped && this.t > 0.76) {
      this.popped = true;
      for (let i = 0; i < fxN(30); i++) {
        const a = rand(TAU), s = rand(3, 6.5) * Math.min(1, this.r / 1.6);
        spawn({ type: 'spark', x: this.x, y: this.y, z: this.z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-30, 60), g: 0, drag: 2.5, life: rand(0.25, 0.45), size: rand(1, 1.7), ramp: [DOP_HOT, i % 2 ? DOP_NEAR : DOP_FAR, '#1a1030'], hot: DOP_HOT, add: true });
      }
      light(this.x, this.y, this.r * 3, 1.8, 20, DOP_NEAR); flash(0.08); camera.shake(5); hitStop(0.04);
      sfx('arcane', 0.8);
    }
    return this.t < this.dur;
  }
  /** the Doppler ramp across the disc (local x): blue-white where it comes at us, violet, then a dim magenta going away */
  dopGrad(ctx, R) {
    const g = ctx.createLinearGradient(-R * this.spin, 0, R * this.spin, 0);
    g.addColorStop(0, 'rgba(150,236,255,0.9)'); g.addColorStop(0.22, 'rgba(60,205,255,0.82)'); g.addColorStop(0.55, 'rgba(138,120,255,0.52)'); g.addColorStop(1, 'rgba(232,58,196,0.36)');
    return g;
  }
  /** the accretion disc seen nearly edge on (rings and bands foreshortened): its far half behind the hole or its near half over it */
  disc(ctx, rh, s, front, G0) {
    const bands = 6, rin = rh * 1.45, rout = rh * 5.6, w = ((rout - rin) / bands) * 1.05, t = this.t, sq = 0.3, q0 = front ? 0 : Math.PI;
    ctx.save(); ctx.rotate(this.tilt); ctx.scale(1, sq);
    ctx.lineCap = 'butt'; ctx.strokeStyle = G0;
    for (let b = 0; b < bands; b++) { // the bands, the inner ones hottest, gaps between them
      const rr = rin + ((b + 0.5) / bands) * (rout - rin);
      ctx.lineWidth = w * (b % 2 ? 0.7 : 1); ctx.globalAlpha = (0.25 + 0.75 * Math.pow(1 - b / bands, 1.4)) * 0.85 * s;
      ctx.beginPath(); ctx.arc(0, 0, rr, q0, q0 + Math.PI); ctx.stroke();
      ctx.setLineDash([rr * 0.42, rr * 0.3]); ctx.lineDashOffset = -t * 80 * this.spin * (1.6 - b * 0.2); // streaks of gas flowing round
      ctx.lineWidth = w * 0.35; ctx.globalAlpha = 0.5 * s; ctx.beginPath(); ctx.arc(0, 0, rr - w * 0.2, q0, q0 + Math.PI); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.lineWidth = 2; ctx.globalAlpha = 0.8 * s; ctx.strokeStyle = DOP_HOT; // the white-hot inner edge (a pixel or two)
    ctx.beginPath(); ctx.arc(0, 0, rin, q0, q0 + Math.PI); ctx.stroke();
    ctx.restore();
  }
  drawFloor(ctx) { // its shadow on the floor (the floor under it loses its light), then the pop's rings at the pull radius
    const t = this.t, [px, gy] = P(this.x, this.y), R = this.r * R2PX;
    inRoom(ctx, this.x, this.y, this.r + 0.1, (c) => {
      if (t < 0.76) { const s = easeOut(K(t, 0, 0.2)) * (1 - easeIn3(K(t, 0.6, 0.76)) * 0.85), rh = Math.max(2, Math.min(12, 5.5 + R * 0.07) * s); c.globalCompositeOperation = 'source-over'; floorGlow(c, px, gy, rh * 7, '#000000', 0.55 * s); return; }
      const k = K(t, 0.76, this.dur), e = easeOut3(k);
      c.globalCompositeOperation = 'lighter';
      ring(c, px, gy, (R * (0.25 + 0.75 * e)) / 0.87, DOP_NEAR, (1 - k) * 0.7);
      ring(c, px, gy, (R * (0.2 + 0.6 * e)) / 0.87, DOP_FAR, (1 - k) * 0.5);
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y, this.z), R = this.r * R2PX;
    const grow = easeOut(K(t, 0, 0.2)), collapse = easeIn3(K(t, 0.6, 0.76)), live = t < 0.76;
    if (live) {
      const s = grow * (1 - collapse * 0.85), on = grow * (1 - collapse), rh = Math.max(2, Math.min(12, 5.5 + R * 0.07) * s);
      // the light bent round it: everything behind it (floor, foes) pulled in towards the hole in steps, the strongest
      // bend at the Einstein ring, where the world is shoved outwards round a thin circle of gathered light
      lens(ctx, px, py, Math.max(rh * 7.5, R * 0.8) * s, 0.62 * on, 11);
      refractRing(ctx, px, py, rh * 4, rh * 1.7, 0.42 * on);
      ctx.globalCompositeOperation = 'source-over'; // a dark halo: the hole reads on the brightest floor
      glow(ctx, px, py, rh * 4.2, '#000000', 0.65 * s);
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, px, py, rh * 8, deep(DOP_NEAR, 0.6), 0.32 * s);
      ctx.lineWidth = 1; ctx.strokeStyle = '#cfeeff'; // the Einstein ring: broken, glinting where the bent light gathers
      for (let i = 0; i < 24; i++) {
        const q0 = (i / 24) * TAU, g = Math.max(0, noise1(i * 0.6 + t * 4, 7));
        ctx.globalAlpha = (0.12 + 0.6 * g) * on; ctx.beginPath(); ctx.ellipse(px, py, rh * 3.3, rh * 3.05, 0, q0, q0 + TAU / 24 + 0.01); ctx.stroke();
      }
      ctx.save(); ctx.translate(px, py);
      const G0 = this.dopGrad(ctx, rh * 5.6);
      this.disc(ctx, rh, s, false, G0); // the far half, behind the hole
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#000000';
      ctx.beginPath(); ctx.arc(0, 0, rh, 0, TAU); ctx.fill(); // the event horizon
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = G0; ctx.lineCap = 'butt';
      // the far side of the disc seen bent up over the top of the hole, and a thin image of its underside below it
      for (const [rr, lw, al] of [[2.3, 3, 0.55], [1.85, 4, 1], [1.45, 1.6, 1]]) { ctx.lineWidth = lw; ctx.globalAlpha = al * s; ctx.beginPath(); ctx.ellipse(0, 0, rh * rr, rh * rr * 0.92, 0, Math.PI, TAU); ctx.stroke(); }
      ctx.lineWidth = 1.2; ctx.globalAlpha = 0.5 * s; ctx.beginPath(); ctx.ellipse(0, 0, rh * 1.4, rh * 1.18, 0, 0.2, Math.PI - 0.2); ctx.stroke();
      ctx.strokeStyle = DOP_HOT; ctx.lineWidth = 1; ctx.globalAlpha = 0.5 * s; // the photon ring
      ctx.beginPath(); ctx.arc(0, 0, rh + 0.7, 0, TAU); ctx.stroke();
      this.disc(ctx, rh, s, true, G0); // the near half, over the hole
      ctx.restore();
    } else {
      const k = K(t, 0.76, this.dur);
      ctx.globalCompositeOperation = 'lighter';
      star(ctx, px, py, 10 * (1 - k) + 3, DOP_HOT, (1 - k) * (k < 0.1 ? 1 : 0.55), t);
      glow(ctx, px, py, R * 0.45 * (1 - k), deep(DOP_NEAR, 0.4), 0.8 * (1 - k));
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ A4 orbitrunes: each empowerment's own runes on its own orbit
// glyphs stroked round (0, 0) at size s (unit -1..1, y down): staves, branches, arcs and dots, never a letter or a button
const PI = Math.PI;
const L = (c, s, ...p) => { c.moveTo(p[0] * s, p[1] * s); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * s, p[i + 1] * s); };
const O = (c, s, x, y, r, a0 = 0, a1 = 2, ccw = false) => { c.moveTo((x + Math.cos(a0 * PI) * r) * s, (y + Math.sin(a0 * PI) * r) * s); c.arc(x * s, y * s, r * s, a0 * PI, a1 * PI, ccw); };
const RUNE = {
  tri: (c, s) => { L(c, s, 0, -1, 0.87, 0.55, -0.87, 0.55, 0, -1); O(c, s, 0, 0.12, 0.2); }, // Archon Form: arcane geometry
  eye: (c, s) => { O(c, s, 0, 0.9, 1.345, -0.767, -0.233); O(c, s, 0, -0.9, 1.345, 0.233, 0.767); O(c, s, 0, 0, 0.3); },
  orb: (c, s) => { O(c, s, 0, 0, 0.55); L(c, s, 0, -1.05, 0, 1.05); L(c, s, -0.95, 0, -0.62, 0); L(c, s, 0.62, 0, 0.95, 0); },
  sun: (c, s) => { O(c, s, 0, 0, 0.36); for (let i = 0; i < 8; i++) { const q = (i * PI) / 4, r1 = i & 1 ? 0.78 : 1.05; L(c, s, Math.cos(q) * 0.56, Math.sin(q) * 0.56, Math.cos(q) * r1, Math.sin(q) * r1); } }, // Soul Drum: the spirit signs
  antler: (c, s) => { L(c, s, 0, 1, 0, -1); L(c, s, 0, -0.15, -0.65, -0.88); L(c, s, 0, -0.15, 0.65, -0.88); L(c, s, 0, 0.42, -0.45, 0.02); L(c, s, 0, 0.42, 0.45, 0.02); },
  spiral: (c, s) => { c.moveTo(0, 0); for (let i = 1; i <= 24; i++) { const u = i / 24, q = u * PI * 4; c.lineTo(Math.cos(q) * u * s, Math.sin(q) * u * s); } },
  ingdot: (c, s) => { L(c, s, 0, -1, 0.68, 0, 0, 1, -0.68, 0, 0, -1); O(c, s, 0, 0, 0.17); L(c, s, -0.68, 0, -1.05, 0); L(c, s, 0.68, 0, 1.05, 0); },
  crescent: (c, s) => { O(c, s, 0, 0, 0.92, 0.3, 1.7); O(c, s, 0.42, 0, 0.75, -0.45, 0.45, true); }, // Witching Hour: the moon's faces
  triple: (c, s) => { O(c, s, 0, 0, 0.36); O(c, s, -0.62, 0, 0.42, 0.55, 1.45); O(c, s, 0.62, 0, 0.42, -0.45, 0.45); },
  star4: (c, s) => { L(c, s, 0, -1.1, 0.16, -0.16, 1, 0, 0.16, 0.16, 0, 1.1, -0.16, 0.16, -1, 0, -0.16, -0.16, 0, -1.1); },
  sulfur: (c, s) => { L(c, s, 0, -1, 0.62, 0.05, -0.62, 0.05, 0, -1); L(c, s, 0, 0.05, 0, 1.05); L(c, s, -0.45, 0.55, 0.45, 0.55); }, // Dark Pact: the alchemist's pact
  brim: (c, s) => { L(c, s, -0.82, -0.62, 0.82, -0.62, 0, 0.9, -0.82, -0.62); L(c, s, -0.36, -0.05, 0.36, -0.05); O(c, s, 0, -0.95, 0.16); },
  eihwaz: (c, s) => { L(c, s, 0.48, -0.68, 0, -1, 0, 1, -0.48, 0.68); },
  seal: (c, s) => { O(c, s, 0, 0, 0.82); L(c, s, 0, -0.82, 0, 0.82); O(c, s, -0.42, 0.1, 0.12); O(c, s, 0.42, 0.1, 0.12); },
  skull: (c, s) => { O(c, s, 0, -0.2, 0.72, 0.8, 2.2); L(c, s, -0.56, 0.26, -0.42, 0.82, 0.42, 0.82, 0.56, 0.26); O(c, s, -0.28, -0.16, 0.19); O(c, s, 0.28, -0.16, 0.19); L(c, s, -0.15, 0.56, -0.15, 0.82); L(c, s, 0.15, 0.56, 0.15, 0.82); }, // Unholy Command: grave runes
  thorn: (c, s) => { L(c, s, -0.3, -1, -0.3, 1); L(c, s, -0.3, -0.5, 0.45, 0, -0.3, 0.5); },
  othala: (c, s) => { L(c, s, 0, -1, 0.55, -0.42, -0.62, 1); L(c, s, 0, -1, -0.55, -0.42, 0.62, 1); },
  calc: (c, s) => { L(c, s, 0, -1, 0, 1); L(c, s, 0, 0.05, -0.62, 0.82); L(c, s, 0, 0.05, 0.62, 0.82); O(c, s, 0, -0.62, 0.2); },
  perthro: (c, s) => { L(c, s, 0.45, -1, 0, -0.6, -0.48, -1, -0.48, 1, 0, 0.6, 0.45, 1); },
};
// per skill: colour, glyphs, orbits [tilt, radius px, half turns a second, runes], height, the floor's mark and the orbit's manner
const ORBITS = {
  'Archon Form': { col: '#ff4ad8', hot: '#ffe8fa', trail: '#3ee4ff', ink: '#0c0210', set: ['tri', 'eye', 'orb'], rings: [[-1.0, 30, 2.2, 1], [0, 34, -1.8, 1], [1.0, 30, 2, 1]], z: 38, s: 6.5, floor: 'ring' }, // an atom: three crossing orbits
  'Soul Drum': { col: '#ffb43c', hot: '#fff2cc', trail: '#36dcc0', ink: '#0e0602', set: ['sun', 'antler', 'spiral', 'ingdot'], rings: [[0.06, 38, 0.85, 4]], z: 24, s: 7, floor: 'beat', drum: true }, // kicked out on the beat
  'Witching Hour': { col: '#cdb8ff', hot: '#f6f0ff', trail: '#6a48c8', ink: '#06040e', set: ['crescent', 'triple', 'star4'], rings: [[0, 22, 0.5, 3]], z: 74, s: 7.5, floor: 'moon', bob: true }, // slow moons over her head
  'Dark Pact': { col: '#ff2e4c', hot: '#ffd8de', trail: '#86101e', ink: '#0a0002', set: ['sulfur', 'brim', 'eihwaz', 'seal'], rings: [[-0.2, 37, 0.8, 2], [0.24, 27, -1.3, 2]], z: 22, s: 6.5, floor: 'pact' }, // two counter-turning bands at the waist
  'Unholy Command': { col: '#8aff50', hot: '#ecffdc', trail: '#2e8a12', ink: '#040a02', set: ['skull', 'thorn', 'othala', 'calc', 'perthro'], rings: [[0, 20, 0.6, 5]], z: 70, s: 5.6, flat: 0.3, floor: 'mist' }, // a crown of grave runes
};
function runeStyle(au) {
  const sk = au.buff && SKILLS[au.buff.id], C = sk && ORBITS[sk.name];
  if (C) return C;
  if (au.el === 'shadow') return { ...ORBITS['Dark Pact'], col: SHADOW.rim, hot: SHADOW.hot, trail: '#1aa098', ink: SHADOW.ink };
  if (au.el === 'arcane') return ORBITS['Archon Form'];
  const E = elem(au.el); return { ...ORBITS['Archon Form'], col: E.glow, hot: E.core, trail: E.dark, ink: '#06040a' };
}
/** one rune, no plate: a dark hairline under it, a deep stroke, the colour, a white-hot spine */
function drawRune(ctx, g, x, y, s, rot, C, a) {
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, s * 2.8, C.col, 0.3 * a);
  const T = ctx.getTransform(), path = () => { ctx.beginPath(); RUNE[g](ctx, s); };
  ctx.translate(Math.round(x), Math.round(y)); if (rot) ctx.rotate(rot);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.globalAlpha = 0.6 * a;
  ctx.translate(0, 1); path(); ctx.stroke(); ctx.translate(0, -1);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = deep(C.col, 0.3); ctx.lineWidth = 3.4; ctx.globalAlpha = 0.5 * a; path(); ctx.stroke();
  ctx.strokeStyle = C.col; ctx.lineWidth = 1.8; ctx.globalAlpha = 0.95 * a; path(); ctx.stroke();
  ctx.strokeStyle = C.hot; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.85 * a; path(); ctx.stroke();
  ctx.setTransform(T);
}
/** the skill's mark on the floor round his feet (clipped to the room) */
function floorMark(ctx, au, C, px, gy, a, beat) {
  const s = au.src, t = au.t;
  inRoom(ctx, s.x, s.y, 1.5, (c) => {
    c.lineCap = 'round';
    if (C.floor === 'ring') { // Archon Form: a slow double ring lettered with its glyphs
      c.globalCompositeOperation = 'lighter'; floorGlow(c, px, gy, 48, C.col, 0.18 * a);
      c.save(); c.translate(px, gy); c.scale(1, ISO);
      const rings = () => { c.beginPath(); c.arc(0, 0, 42, 0, TAU); c.moveTo(31, 0); c.arc(0, 0, 31, 0, TAU); };
      const runes = () => { c.beginPath(); for (let i = 0; i < 9; i++) { const q = -t * 0.35 + (i * TAU) / 9; c.save(); c.translate(Math.cos(q) * 36.5, Math.sin(q) * 36.5); c.rotate(q + PI / 2); RUNE[C.set[i % 3]](c, 3); c.restore(); } };
      c.globalCompositeOperation = 'source-over'; c.strokeStyle = C.ink; c.lineWidth = 2.6; c.globalAlpha = 0.45 * a;
      c.translate(0, 1.2 / ISO); rings(); c.stroke(); runes(); c.stroke(); c.translate(0, -1.2 / ISO);
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = C.trail; c.globalAlpha = 0.5 * a; c.lineWidth = 1.3; rings(); c.stroke();
      c.strokeStyle = C.col; c.globalAlpha = 0.9 * a; c.lineWidth = 1.2; runes(); c.stroke();
      c.restore();
    } else if (C.floor === 'beat') { // Soul Drum: a ripple out from his feet on every beat
      const ph = (t * 2) % 1, rr = 14 + 36 * easeOut3(ph);
      c.globalCompositeOperation = 'lighter'; floorGlow(c, px, gy, 40 + 14 * beat, C.col, (0.12 + 0.2 * beat) * a);
      c.globalCompositeOperation = 'source-over'; c.strokeStyle = C.ink; c.lineWidth = 3; c.globalAlpha = 0.4 * (1 - ph) * a; c.beginPath(); floorEllipse(c, px, gy + 1.2, rr); c.stroke();
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = C.col; c.lineWidth = 2 * (1 - ph) + 0.6; c.globalAlpha = 0.85 * (1 - ph) * a; c.beginPath(); floorEllipse(c, px, gy, rr); c.stroke();
      c.strokeStyle = C.trail; c.lineWidth = 1; c.globalAlpha = 0.6 * (1 - ph) * a; c.beginPath(); floorEllipse(c, px, gy, rr * 0.7); c.stroke();
    } else if (C.floor === 'moon') { // Witching Hour: a pool of cold moonlight, a crescent of shadow across it
      c.globalCompositeOperation = 'lighter'; floorGlow(c, px, gy, 54, C.col, 0.3 * a); floorGlow(c, px, gy, 30, C.hot, 0.14 * a);
      c.globalCompositeOperation = 'source-over'; c.fillStyle = C.ink; c.globalAlpha = 0.35 * a;
      c.beginPath(); floorEllipse(c, px, gy, 40); c.ellipse(px + 8, gy - 2, 33, 33 * ISO, 0, 0, TAU); c.fill('evenodd');
    } else if (C.floor === 'pact') { // Dark Pact: a stain of blood under him, a broken crimson rim
      c.globalCompositeOperation = 'source-over'; c.fillStyle = '#1a0004'; c.globalAlpha = 0.35 * a; c.beginPath(); floorEllipse(c, px, gy, 36); c.fill();
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = C.col; c.lineWidth = 1.6;
      for (let i = 0; i < 14; i++) { const q0 = (i / 14) * TAU + t * 0.2, g = Math.max(0, noise1(i * 0.8 + t * 1.5, 4)); c.globalAlpha = (0.15 + 0.7 * g) * a; c.beginPath(); c.ellipse(px, gy, 36, 36 * ISO, 0, q0, q0 + TAU / 14 - 0.08); c.stroke(); }
    } else { // Unholy Command: a sickly glow the grave mist rises out of
      c.globalCompositeOperation = 'lighter'; floorGlow(c, px, gy, 46, C.col, 0.22 * a); floorGlow(c, px, gy, 24, C.trail, 0.3 * a);
    }
  });
}
function orbitRunes(ctx, au, front) {
  const s = au.src, t = au.t, C = au._rc || (au._rc = runeStyle(au));
  const a = Math.min(1, t / 0.35) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
  if (a <= 0.01) return;
  const [px, gy] = P(s.x, s.y), beat = C.drum ? Math.pow(1 - ((t * 2) % 1), 4) : 0; // Soul Drum: two beats a second
  if (!front) floorMark(ctx, au, C, px, gy, a, beat);
  let k = 0;
  C.rings.forEach(([tilt, r0, sp, nr], j) => {
    const r = r0 + beat * 8, fl = C.flat || 0.34, c = Math.cos(tilt), sn = Math.sin(tilt);
    for (let i = 0; i < nr; i++, k++) {
      const q = t * sp * TAU * 0.5 + (i * TAU) / nr + j * 1.3, cy = gy - C.z - (C.bob ? 5 * Math.sin(t * 1.6 + i * 2.1) : 0);
      if ((Math.sin(q) > 0) !== front) continue; // the near half in front of him, the far half behind
      const ex = Math.cos(q) * r, ey = Math.sin(q) * r * fl, x = px + ex * c - ey * sn, y = cy + ex * sn + ey * c, dim = front ? 1 : 0.55;
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C.trail; ctx.lineCap = 'round'; // a comet tail along its orbit, thinning
      for (let m = 0; m < 4; m++) {
        const b0 = q - Math.sign(sp) * m * 0.2, b1 = b0 - Math.sign(sp) * 0.22;
        ctx.lineWidth = 3 - m * 0.6; ctx.globalAlpha = 0.55 * (1 - m / 4) * a * dim;
        ctx.beginPath(); ctx.ellipse(px, cy, r, r * fl, tilt, Math.min(b0, b1), Math.max(b0, b1)); ctx.stroke();
      }
      drawRune(ctx, C.set[k % C.set.length], x, y, C.s * (front ? 1 : 0.85), Math.sin(t * 0.9 + k) * 0.3, C, a * dim);
    }
  });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function runeTick(au, dt) { // motes off the runes (the grave mist for Unholy Command)
  const C = au._rc, s = au.src;
  if (!C || Math.random() > dt * (C.floor === 'mist' ? 14 : 5)) return;
  const q = rand(TAU), d = rand(0.1, 0.5);
  if (C.floor === 'mist') spawn({ type: 'puff', x: s.x + Math.cos(q) * d, y: s.y + Math.sin(q) * d, z: 2, vz: rand(10, 22), life: rand(0.7, 1.1), size: rand(3, 5), size1: rand(8, 11), v: randi(0, 3), rot: rand(TAU), ramp: ['#40a020', '#1e5a10', '#0a1a06'], alpha: 0.35, add: true });
  else spawn({ type: 'ember', x: s.x + Math.cos(q) * 0.5, y: s.y + Math.sin(q) * 0.5, z: C.z + rand(-8, 8), vz: rand(-6, 14), life: rand(0.4, 0.8), size: rand(0.7, 1.1), ramp: [C.hot, C.col, C.trail], add: true, seed: q });
}
/** a recast makes a second AuraFx on the same buff: only the newest draws */
function newest(au, key) { if (!au._born) { au._born = true; au.src[key] = au; } return au.src[key] === au; }
function companion(au, key, draw, tick) { // a 'top' layer part of an aura (the aura itself draws under the bodies)
  if (au[key]) return;
  au[key] = addFx({ add: true, update: (dt) => { const on = !(au.src.dead || !au.buff || au.buff.t <= 0 || au.gone); if (on && tick) tick(au, dt); return on; }, draw: (ctx) => draw(ctx, au) });
}

// ================================================================ A5 chromawave: a wave of glass running out over the floor, shards flung off it
const SPEC = ['#ff5ad8', '#5ae8ff', '#fff0a0', '#9affc8', '#b48cff']; // the glints' spectral colours
const floorAt = (x, y) => { const m = G.world && G.world.map; return !m || m.isFloor(x, y); };
class ChromaWave {
  constructor(x, y, r, dur, o = {}) {
    Object.assign(this, { x, y, r, rd: dur, dur: dur + 0.35, t: 0, add: false, z: o.z ?? 2, burst: o.burst ?? 1, a0: rand(TAU), refr: o.refr ?? true });
    const n = Math.max(2, fxN(Math.round(8 * this.burst)));
    this.shards = Array.from({ length: n }, (_, i) => {
      const a = this.a0 + (i / n) * TAU + rand(-0.3, 0.3), sz = rand(11, 18) * (0.6 + 0.4 * this.burst), pts = [];
      for (let k = 0; k < 4; k++) { const q = (k / 4) * TAU + rand(-0.3, 0.3); pts.push(Math.cos(q) * sz * (k ? rand(0.4, 0.75) : 1), Math.sin(q) * sz * rand(0.3, 0.55)); } // long slivers
      return { a, d: 0.15, sp: (r / Math.max(0.2, dur)) * rand(0.5, 0.85), z: rand(16, 28), vz: rand(50, 120), rot: rand(TAU), vr: rand(-9, 9), pts, ph: rand(TAU), hue: i % SPEC.length, land: -1 };
    });
    // the wave's glass: facets round the band, each with its own depth, hue and glint
    this.fac = Array.from({ length: 40 }, (_, i) => ({ ri: rand(0.5, 1), ro: rand(0.6, 1.3), h: (i * 3 + randi(0, 1)) % SPEC.length, lit: rand(0.35, 1), sd: rand(9) }));
    light(x, y, r * 1.4, 1, 20, '#d4e4ff');
    floorPart(this);
  }
  update(dt) {
    this.t += dt;
    for (const s of this.shards) {
      if (s.land >= 0) continue;
      const d0 = s.d;
      s.d = Math.min(this.r * 0.92, s.d + s.sp * dt); s.z += s.vz * dt; s.vz -= 380 * dt; s.rot += s.vr * dt;
      const wall = !floorAt(this.x + Math.cos(s.a) * s.d, this.y + Math.sin(s.a) * s.d);
      if (wall) s.d = d0; // it strikes the wall and shatters there
      if (s.z <= 0 || wall) { // it lands and shivers into chips
        s.z = Math.max(0, s.z); s.land = this.t;
        const gx = this.x + Math.cos(s.a) * s.d, gy = this.y + Math.sin(s.a) * s.d;
        for (let i = 0; i < 4; i++) { const q = rand(TAU), v = rand(0.4, 1.2); spawn({ type: 'flake', x: gx, y: gy, z: s.z + 1, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(20, 50), g: 220, drag: 1.5, life: rand(0.25, 0.45), size: rand(0.8, 1.4), long: 1.8, color: i ? '#cfe8ff' : SPEC[(s.hue + i) % SPEC.length], rot: rand(TAU), vr: rand(-12, 12), add: true }); }
      }
    }
    return this.t < this.dur;
  }
  /** the wave: a band of glass facets bending the floor under it, magenta outside and cyan inside, a glinting crest */
  band(ctx, px, py, R, bw, f, t) {
    if (this.refr && R > 12 && f > 0.05) refractRing(ctx, px, py, R, bw * 1.4, 0.14 * f);
    const pt = (q, rr) => [px + Math.cos(q) * rr, py + Math.sin(q) * rr * ISO], nf = this.fac.length;
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#06040c'; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 * f; // a dark hairline under its outer edge
    ctx.beginPath(); floorEllipse(ctx, px, py + 1.5, R + bw * 1.1); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    for (let i = 0; i < nf; i++) { // each facet split along a ridge: one face holds a spectral hue, the other the pale glass
      const F = this.fac[i], F1 = this.fac[(i + 1) % nf], q0 = this.a0 + (i / nf) * TAU, q1 = this.a0 + ((i + 1) / nf) * TAU, tw = 0.55 + 0.45 * Math.sin(t * 8 + F.sd);
      const [ax, ay] = pt(q0, R - bw * F.ri), [bx, by] = pt(q0, R + bw * F.ro), [cx, cy] = pt(q1, R + bw * F1.ro), [dx, dy] = pt(q1, R - bw * F1.ri);
      ctx.fillStyle = SPEC[F.h]; ctx.globalAlpha = 0.34 * f * F.lit * tw;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c8dcff'; ctx.globalAlpha = 0.14 * f;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.lineTo(dx, dy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.globalAlpha = 0.4 * f * tw; // the ridge catching the light
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
    }
    ctx.lineWidth = 2; // the chromatic fringes either side
    ctx.strokeStyle = ARC.mag; ctx.globalAlpha = 0.6 * f; ctx.beginPath(); floorEllipse(ctx, px, py, R + bw * 1.2); ctx.stroke();
    ctx.strokeStyle = ARC.cyan; ctx.globalAlpha = 0.55 * f; ctx.beginPath(); floorEllipse(ctx, px, py, Math.max(1, R - bw * 1.05)); ctx.stroke();
    ctx.strokeStyle = '#f4f8ff'; ctx.lineWidth = 1.5; // the crest, glinting unevenly round
    { // (one stroke through a conic gradient)
      const cg = ctx.createConicGradient(0, px, py);
      for (let i = 0; i <= 30; i++) cg.addColorStop(i / 30, `rgba(244,248,255,${(0.1 + 0.85 * Math.max(0, noise1((i % 30) * 0.7 + t * 5, 3))).toFixed(3)})`);
      ctx.strokeStyle = cg; ctx.globalAlpha = f; ctx.beginPath(); floorEllipse(ctx, px, py, R + bw * 0.4); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) { const q = this.a0 + t * 1.4 + (i * TAU) / 5, [x, y] = pt(q, R + bw * 0.4); star(ctx, x, y, 8 * f, SPEC[i], 0.75 * f, 0.3); }
  }
  drawFloor(ctx) {
    const t = this.t, k = Math.min(1, t / this.rd), f = 1 - K(t, this.rd * 0.75, this.dur), [px, py] = P(this.x, this.y), R = this.r * R2PX * easeOut3(k);
    const bw = clamp(R * 0.075, 3, 12) * (0.7 + 0.3 * f);
    if (R > 3) inRoom(ctx, this.x, this.y, this.r + 0.15, (c) => this.band(c, px, py, R, bw, f, t));
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) {
    const t = this.t, f = 1 - K(t, this.rd * 0.75, this.dur), [px, py] = P(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter';
    if (t < 0.2) { // the heart: a prism's spectral flare, white only for a frame or two and small
      const sb = 1 - t / 0.2;
      star(ctx, px, py - 14, t < 0.035 ? 12 : 8 * sb + 3, '#ffffff', t < 0.035 ? 0.9 : sb * 0.6, this.a0);
      streak(ctx, px, py - 14, 50 * sb + 10, 0.8, ARC.mag, sb * 0.6); streak(ctx, px, py - 12, 40 * sb + 8, 0.7, ARC.cyan, sb * 0.5);
    }
    for (const s of this.shards) { // the glass: two faces (one in a spectral hue), a lit ridge and edge, a glint when a facet turns to us
      const gx = this.x + Math.cos(s.a) * s.d, gy = this.y + Math.sin(s.a) * s.d, [sx, sy] = P(gx, gy), a = f * (s.land >= 0 ? 1 - K(t, s.land, s.land + 0.3) : 1);
      if (a <= 0.01) continue;
      if (s.z > 1) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000000'; ctx.globalAlpha = 0.3 * a * (1 - Math.min(1, s.z / 60)); ctx.beginPath(); ctx.ellipse(sx, sy, 5, 2.2, 0, 0, TAU); ctx.fill(); }
      const T = ctx.getTransform(), c = Math.cos(s.rot), sn = Math.sin(s.rot), p = s.pts;
      const tri = (i, j, k2) => { ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[j * 2], p[j * 2 + 1]); ctx.lineTo(p[k2 * 2], p[k2 * 2 + 1]); ctx.closePath(); };
      ctx.translate(sx, sy - s.z); ctx.transform(c, sn, -sn, c, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
      ctx.fillStyle = '#9ab4d8'; ctx.globalAlpha = 0.3 * a; tri(0, 2, 3); ctx.fill(); // the pale face
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 1; i < 4; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]); ctx.closePath();
      ctx.strokeStyle = '#0a0814'; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.55 * a; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      const flick = 0.6 + 0.4 * Math.cos(s.rot * 2 + s.ph);
      ctx.fillStyle = SPEC[s.hue]; ctx.globalAlpha = 0.5 * a * flick; tri(0, 1, 2); ctx.fill(); // the hued face
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.globalAlpha = 0.9 * a; // the edge highlight: its leading edge and the ridge
      ctx.beginPath(); ctx.moveTo(p[2], p[3]); ctx.lineTo(p[0], p[1]); ctx.lineTo(p[4], p[5]); ctx.stroke();
      ctx.strokeStyle = '#a8dcff'; ctx.globalAlpha = 0.45 * a; ctx.beginPath(); ctx.moveTo(p[4], p[5]); ctx.lineTo(p[6], p[7]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      ctx.setTransform(T);
      const g = Math.pow(Math.max(0, Math.cos(s.rot * 2 + s.ph)), 6);
      if (g > 0.05) { const vx = sx + p[0] * c - p[1] * sn, vy = sy - s.z + p[0] * sn + p[1] * c; star(ctx, vx, vy, 4 + 8 * g, SPEC[(s.hue + ((t * 4) | 0)) % SPEC.length], g * a, 0.4); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ================================================================ A6 souls: wisps drawn out of the fallen into the hero
let wisps = 0, wispT = -1, wispN = 0;
class Wisp {
  constructor(x, y, hero, col) {
    Object.assign(this, { x, y, z: 22, hero, col, t: 0, add: true, vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), ph: rand(TAU), rib: new Ribbon(18), done: false, pop: 0 });
    wisps++;
  }
  update(dt) {
    this.t += dt;
    if (this.pop > 0) { this.pop -= dt; if (this.pop <= 0) { wisps--; return false; } return true; }
    const h = this.hero;
    if (this.t < 0.45 || !h || h.dead) { // rising, swaying
      this.z += (58 - this.z) * dt * 3; this.x += this.vx * dt; this.y += this.vy * dt; this.vx *= 0.96; this.vy *= 0.96;
      if (this.t > 2.4 || !h || h.dead) { wisps--; return false; }
    } else { // to the hero, ever faster
      const dx = h.x - this.x, dy = h.y - this.y, d = Math.hypot(dx, dy), sp = 2 + (this.t - 0.45) * 14;
      if (d < 0.25 || this.t > 2.4) { this.pop = 0.25; light(h.x, h.y, 1.8, 1, 36, this.col); return true; }
      this.x += (dx / d) * Math.min(d, sp * dt); this.y += (dy / d) * Math.min(d, sp * dt); this.z += (38 - this.z) * dt * 5;
    }
    const sw = Math.sin(this.t * 11 + this.ph) * 6 + Math.sin(this.t * 4.3 + this.ph * 2) * 3; // the sinuous tail
    this.rib.push(isoX(this.x, this.y) + sw, isoY(this.x, this.y) - this.z);
    if (Math.random() < dt * 20) spawn({ type: 'ember', x: this.x, y: this.y, z: this.z, vz: rand(-5, 10), life: rand(0.2, 0.4), size: 0.8, ramp: [this.col, deep(this.col)], add: true });
    return true;
  }
  draw(ctx) {
    if (this.pop > 0) {
      const k = 1 - this.pop / 0.25, [hx, hy] = P(this.hero.x, this.hero.y, 38);
      ring(ctx, hx, hy, 6 + 16 * k, this.col, 1 - k, 0.8); glow(ctx, hx, hy, 16 * (1 - k), this.col, 0.8 * (1 - k));
      ctx.globalAlpha = 1;
      return;
    }
    const a = Math.min(1, this.t / 0.15);
    this.rib.draw(ctx, [[deep(this.col, 0.45), 11, 0.45 * a], [this.col, 5, 0.8 * a], [mixHex(this.col, '#ffffff', 0.7), 1.6, 0.85 * a]]);
    const p = this.rib.p;
    if (p.length >= 2) { glow(ctx, p[0], p[1], 16, this.col, 0.8 * a); hot(ctx, p[0], p[1], 5, mixHex(this.col, '#ffffff', 0.6), a); }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const p = this.rib.p; if (this.pop <= 0 && p.length >= 2) hot(ctx, p[0], p[1], 2.5, '#ffffff', Math.min(1, this.t / 0.15)); ctx.globalAlpha = 1; }
}
function soulsOnDeath(tgt, src, info) {
  const hero = src && (src.isPlayer ? src : src.owner && src.owner.isPlayer ? src.owner : null);
  if (!hero || !(info.el === 'shadow' || hero.classId === 'necromancer' || hero.classId === 'death_knight')) return false;
  const now = G.time || 0;
  if (now - wispT > 0.25) { wispT = now; wispN = 0; } // at most 4 bodies give up souls a quarter second
  if (wisps >= (G.touch ? 4 : 8) || wispN++ >= 4) return false;
  const col = hero.classId === 'death_knight' && info.el !== 'shadow' ? '#8ad4ff' : '#62f0d4'; // a cold soul-light: teal, the Death Knight's frost blue
  const n = tgt.rank && tgt.rank !== 'normal' ? 2 : 1;
  for (let i = 0; i < n; i++) addFx(new Wisp(tgt.x + rand(-0.2, 0.2), tgt.y + rand(-0.2, 0.2), hero, col));
  return false;
}

// ================================================================ A7 tendrils: void tentacles out of cracks in the floor
class Crack { // a jagged crack in the floor with light seeping out of it, under a tendril's root
  constructor(x, y, wait, dur, C, s = 1) {
    Object.assign(this, { x, y, t: -wait, dur, C, s, add: false });
    const nb = randi(3, 5);
    this.br = Array.from({ length: nb }, (_, i) => {
      const q = (i / nb) * TAU + rand(-0.4, 0.4), L = rand(9, 18) * s, pts = [0, 0];
      let x0 = 0, y0 = 0;
      for (let k = 1; k <= 4; k++) { const qq = q + rand(-0.5, 0.5); x0 += Math.cos(qq) * L / 4; y0 += Math.sin(qq) * L / 4 * ISO; pts.push(Math.round(x0), Math.round(y0)); }
      return pts;
    });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    if (this.t < 0) return;
    const [px, py] = P(this.x, this.y), open = easeOut(K(this.t, 0, 0.12)), fade = 1 - K(this.t, this.dur - 0.6, this.dur), seep = (1 - K(this.t, 0.3, 1.4) * 0.7) * fade;
    const path = () => { ctx.beginPath(); for (const p of this.br) { ctx.moveTo(px, py); for (let k = 1; k <= Math.ceil(4 * open); k++) ctx.lineTo(px + p[k * 2], py + p[k * 2 + 1]); } };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#020304'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.85 * fade; path(); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.C.rim; ctx.lineWidth = 1; ctx.globalAlpha = 0.75 * seep; path(); ctx.stroke();
    floorGlow(ctx, px, py, 14 * this.s, this.C.rim, 0.25 * seep);
    ctx.globalAlpha = 1;
  }
}
const TN = 18; // spine points
// the four manners: a grabber rises, arches over its foe and coils round it; a whip lashes; a stub writhes in a coil; a
// reacher leans in to the middle and curls down. Each its own length, girth, lean, bend, curl, ripple and timing.
const TKIND = {
  grab: () => ({ len: rand(80, 100), w: rand(9.5, 12), lean: rand(0.05, 0.25), bend: rand(2.3, 2.8), curl: rand(3.2, 4.4), wave: 0.5 }),
  whip: () => ({ len: rand(70, 96), w: rand(5, 6.5), lean: rand(-0.35, 0.35), bend: rand(1.5, 2.3), curl: rand(0.5, 1.3), wave: 1.7 }),
  stub: () => ({ len: rand(16, 30), w: rand(11, 14), lean: rand(-0.5, 0.5), bend: rand(0.2, 0.8), curl: rand(3, 5), wave: 0.7 }),
  reach: () => ({ len: rand(40, 58), w: rand(7.5, 9.5), lean: rand(0.15, 0.35), bend: rand(1.1, 1.7), curl: rand(1.4, 2.4), wave: 1 }),
};
class Tendrils {
  constructor(x, y, r, o = {}) {
    const n = o.n || Math.round(Math.min(11, 6 + r * 1.5)), W = G.world, m = W && W.map;
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 1.1, add: false, hold: o.hold || 0, C: o.C || SHADOW, Lp: new Float32Array((TN + 1) * 2), Rp: new Float32Array((TN + 1) * 2), S: new Float32Array((TN + 1) * 2), lit: new Uint8Array(TN + 1) });
    const foes = W ? W.creatures.filter((c) => c.team === 'enemy' && !c.dead && Math.hypot(c.x - x, c.y - y) < r + 0.4).slice(0, 3) : [];
    const order = ['whip', 'stub', 'reach', 'stub', 'whip', 'reach', 'stub', 'reach'], [cx] = P(x, y);
    this.ts = [];
    for (let i = 0; i < n; i++) {
      const f = foes[i], kind = f ? 'grab' : order[(i - foes.length + 8) % 8];
      let side = Math.random() < 0.5 ? -1 : 1, bx = x, by = y;
      if (f) { const d = rand(0.38, 0.52); bx = f.x - d * side; by = f.y + d * side; } // beside its foe on screen, arching over it
      else for (let k = 0; k < 8; k++) { const a = rand(TAU), d = r * Math.sqrt(rand(0.04, 0.85)); bx = x + Math.cos(a) * d; by = y + Math.sin(a) * d; if (this.ts.every((T) => Math.hypot(T.bx - bx, T.by - by) > 0.55)) break; }
      if (m && !m.isFloor(bx, by)) { if (!f) continue; bx = f.x; by = f.y; }
      if (kind === 'reach') side = Math.sign(cx - isoX(bx, by)) || side; // it leans in to the middle
      const T = { kind, bx, by, side, wait: rand(0, 0.28), rt: rand(0.13, 0.3), st: rand(0.22, 0.45), ph: rand(TAU), sd: rand(100), ...TKIND[kind]() };
      T.lean *= kind === 'grab' || kind === 'reach' ? side : 1; T.bend *= side; T.curl *= side * (kind === 'stub' && Math.random() < 0.5 ? -1 : 1);
      this.ts.push(T);
    }
    this.ts.sort((a, b) => a.bx + a.by - (b.bx + b.by)); // the far ones drawn first
    for (const T of this.ts) {
      addFx(new Crack(T.bx, T.by, T.wait, this.dur + this.hold + 0.9, this.C, T.kind === 'stub' ? 0.7 : 1), 'ground');
      for (let i = 0; i < 2; i++) spawn({ type: 'puff', x: T.bx, y: T.by, z: 2, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 20), life: rand(0.6, 1), size: rand(5, 8), size1: 13, v: randi(0, 3), ramp: ['#000000', '#020304', '#060809'], alpha: 0.7, rot: rand(TAU) });
    }
    light(x, y, r * 1.6, 0.7, 10, this.C.rim);
  }
  update(dt) { this.t += dt; return this.t < this.dur + this.hold; }
  spine(T, t) { // a turtle walk from the root: the heading turns by its bend (more towards the top), its curl (at the tip) and a travelling ripple
    const u = t - T.wait;
    if (u <= 0) return 0;
    const end = this.dur + this.hold, rise = easeOut3(K(u, 0, T.rt)), sk = K(t, end - T.st, end), len = T.len * rise * (1 - sk * sk * (3 - 2 * sk));
    if (len < 2) return 0;
    let bend, curl, wv = T.wave;
    if (T.kind === 'grab') { const g = easeOut(K(u, T.rt * 0.7, T.rt + 0.3)); bend = T.bend * (0.12 + 0.88 * g); curl = T.curl * g; }
    else if (T.kind === 'whip') { const d = Math.exp(-u * 1.8); bend = T.bend * Math.sin(u * 7.5 + T.ph) * (0.3 + 0.7 * d); curl = T.curl * Math.sin(u * 5 + T.ph); wv *= 0.4 + d; }
    else if (T.kind === 'stub') { bend = T.bend * Math.sin(u * 3 + T.ph); curl = T.curl * (0.55 + 0.45 * Math.sin(u * 4.2 + T.ph)); }
    else { const g = easeOut(K(u, T.rt, T.rt + 0.4)); bend = T.bend * (0.3 + 0.7 * g); curl = T.curl * g * (0.8 + 0.2 * Math.sin(u * 5 + T.ph)); }
    const [gx, gy] = P(T.bx, T.by), S = this.S, seg = len / TN;
    let x = gx, y = gy, ang = -PI / 2 + T.lean;
    S[0] = x; S[1] = y;
    for (let i = 1; i <= TN; i++) {
      const s = (i - 0.5) / TN;
      ang += (bend * 2 * s + curl * 4 * s * s * s + wv * 2.4 * s * Math.sin(s * 9 - u * 11 + T.ph) + noise1(u * 1.4 + s * 2, T.sd)) / TN;
      x += Math.cos(ang) * seg; y += Math.sin(ang) * seg;
      S[i * 2] = x; S[i * 2 + 1] = y;
    }
    return len;
  }
  draw(ctx) {
    const { S, Lp, Rp, C, lit } = this;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const T of this.ts) {
      if (this.spine(T, this.t) < 2) continue;
      for (let i = 0; i <= TN; i++) { // the outline: thick and flared at the root, a point at the tip
        const i0 = Math.max(0, i - 1), i1 = Math.min(TN, i + 1), dx = S[i1 * 2] - S[i0 * 2], dy = S[i1 * 2 + 1] - S[i0 * 2 + 1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
        const s = i / TN, hw = (0.8 + (T.w - 0.8) * Math.pow(1 - s, 0.85) * (1 + 0.4 * Math.pow(1 - s, 6))) / 2;
        Lp[i * 2] = S[i * 2] + nx * hw; Lp[i * 2 + 1] = S[i * 2 + 1] + ny * hw; Rp[i * 2] = S[i * 2] - nx * hw; Rp[i * 2 + 1] = S[i * 2 + 1] - ny * hw;
        lit[i] = nx + ny < 0 ? 1 : 0; // the side facing the light (up and left)
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.97; ctx.fillStyle = C.ink;
      ctx.beginPath(); ctx.moveTo(Lp[0], Lp[1]); for (let i = 1; i <= TN; i++) ctx.lineTo(Lp[i * 2], Lp[i * 2 + 1]); for (let i = TN; i >= 0; i--) ctx.lineTo(Rp[i * 2], Rp[i * 2 + 1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = C.deep; ctx.lineWidth = 1; ctx.globalAlpha = 0.55; // a dull sheen down the middle: it has volume
      ctx.beginPath(); for (let i = 1; i < TN - 2; i++) { const j = i * 2, k = lit[i] ? 0.45 : -0.45, E = lit[i] ? Lp : Rp; const px = S[j] + (E[j] - S[j]) * Math.abs(k), py = S[j + 1] + (E[j + 1] - S[j + 1]) * Math.abs(k); i > 1 ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke();
      if (T.w > 8) { // suckers down its shadowed side
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = C.rim;
        for (let i = 4; i < TN - 3; i += 2) { const j = i * 2, E = lit[i] ? Rp : Lp, sx = S[j] + (E[j] - S[j]) * 0.55, sy = S[j + 1] + (E[j + 1] - S[j + 1]) * 0.55; ctx.globalAlpha = 0.35; ctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 2, 2); }
      }
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C.rim; // the rim light on its lit edge, tapering
      for (let i = 0; i < TN; i++) {
        const E0 = lit[i] ? Lp : Rp, E1 = lit[i + 1] ? Lp : Rp, s = i / TN;
        ctx.lineWidth = Math.max(0.6, 1.9 * (1 - s)); ctx.globalAlpha = 0.9 - 0.3 * s;
        ctx.beginPath(); ctx.moveTo(E0[i * 2], E0[i * 2 + 1]); ctx.lineTo(E1[i * 2 + 2], E1[i * 2 + 3]); ctx.stroke();
      }
      hot(ctx, S[TN * 2], S[TN * 2 + 1], 2.5, C.hot, 0.7);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ================================================================ A8 inkwave: a nova of darkness
class InkWave {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: 0, dur: o.dur || 0.95, add: false, C: o.C || SHADOW, feathers: o.feathers, emit: 0 });
    const nb = fxN(44);
    this.blobs = Array.from({ length: nb }, (_, i) => { const a = (i / nb) * TAU + rand(-0.06, 0.06); return { a, ca: Math.cos(a - PI / 4) / R2PX, sa: Math.sin(a - PI / 4) / R2PX, off: rand(0, 1), s: rand(0.75, 1.3), v: randi(0, 3), rot: rand(TAU), sd: rand(50) }; }); // (ca, sa: the floor tile under a blob)
    if (this.feathers) for (let i = 0; i < fxN(14); i++) { const a = rand(TAU), s = rand(1.5, 4); spawn({ type: 'flake', x, y, z: rand(10, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(20, 60), g: 30, drag: 1.4, life: rand(0.8, 1.3), size: rand(2, 3), long: 2.4, color: '#0a0c10', rot: rand(TAU), vr: rand(-6, 6) }); }
    light(x, y, r * 1.4, 0.6, 10, this.C.rim);
    floorPart(this, () => this.dur + 0.5);
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.dur);
    if (k < 1) { // ink lifting off the front as it passes
      this.emit += dt * fxN(64);
      const Rf = this.r * easeOut3(k);
      for (; this.emit >= 1; this.emit--) {
        const a = rand(TAU), d = Rf * rand(0.78, 1);
        spawn({ type: 'puff', x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d, z: rand(0, 4), vx: Math.cos(a) * 0.3, vy: Math.sin(a) * 0.3, vz: rand(16, 38), drag: 0.8, life: rand(0.7, 1.3), size: rand(3, 5), size1: rand(9, 14), v: randi(0, 3), rot: rand(TAU), ramp: ['#000000', '#020304', '#050607'], alpha: 0.75 });
      }
    }
    return this.t < this.dur + 0.5;
  }
  drawFloor(ctx) { // the wake (the floor stays a shade darker) and the rim, on the room's floor under the walls and bodies
    const t = this.t, k = Math.min(1, t / this.dur), fade = 1 - K(t, this.dur, this.dur + 0.5), [px, py] = P(this.x, this.y), R = this.r * R2PX * easeOut3(k), lift = K(t, this.dur * 0.85, this.dur + 0.5);
    if (R < 2) return;
    inRoom(ctx, this.x, this.y, this.r + 0.2, (c) => { c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.3 * fade; c.fillStyle = '#000000'; c.beginPath(); floorEllipse(c, px, py, R * 0.9); c.fill(); });
    inRoom(ctx, this.x, this.y, this.r + 0.2, (c) => { // a thin, broken rim of cold light on the leading edge, a dark hairline under it
      c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#000000'; c.lineWidth = 2; c.globalAlpha = 0.5 * fade * (1 - lift);
      c.beginPath(); floorEllipse(c, px, py + 1.2, R); c.stroke();
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = this.C.rim; c.lineWidth = 1.2;
      for (let i = 0; i < 32; i++) {
        const q0 = (i / 32) * TAU, g = 0.25 + 0.75 * Math.max(0, noise1(i * 0.55 + t * 3, 11));
        c.globalAlpha = 0.9 * g * fade * (1 - lift * 0.8); c.beginPath(); c.ellipse(px, py, R, R * ISO, 0, q0, q0 + TAU / 32 + 0.01); c.stroke();
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) {
    const t = this.t, k = Math.min(1, t / this.dur), fade = 1 - K(t, this.dur, this.dur + 0.5), [px, py] = P(this.x, this.y), R = this.r * R2PX * easeOut3(k), band = 0.3 * R, lift = K(t, this.dur * 0.85, this.dur + 0.5);
    if (R < 2) return;
    const m = G.world && G.world.map;
    ctx.globalCompositeOperation = 'source-over';
    for (const b of this.blobs) { // the front: a turbulent band of black ink puffs, ~0.3 R deep (a dense black core, a lumpy puff over it)
      const n = noise1(b.a * 3 + t * 2.2, b.sd), rr = R - band * (0.1 + 0.8 * b.off) + n * band * 0.22, sz = band * 0.62 * b.s * (0.85 + 0.3 * n) + 3;
      if (m && !m.isFloor(this.x + b.ca * rr, this.y + b.sa * rr)) continue; // the front ends at the walls
      const x = px + Math.cos(b.a) * rr, y = py + Math.sin(b.a) * rr * ISO - sz * 0.3 - lift * 18 * (1 - b.off), al = fade * (1 - 0.3 * b.off) * (1 - lift * 0.6);
      hot(ctx, x, y, sz * 0.95, '#000000', 0.5 * al);
      ctx.globalAlpha = 0.85 * al;
      const T = ctx.getTransform(), c = Math.cos(b.rot + t * 0.8), s = Math.sin(b.rot + t * 0.8);
      ctx.transform(c, s, -s, c, x, y); ctx.drawImage(puffSprite('#000000', b.v), -sz, -sz * 0.8, sz * 2, sz * 1.6); ctx.setTransform(T);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ================================================================ A9 hexshield: a dome of hex cells, skinned by its element
const HEX = (() => { // hex cell centres in a unit disc (the dome seen face on)
  const out = [], s = 0.135;
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
    const x = (i + (j & 1) * 0.5) * s * Math.sqrt(3), y = j * s * 1.5;
    if (x * x + y * y < 1.02) out.push([x, y, Math.hypot(x, y), (i * 7 + j * 13) & 15]);
  }
  return out;
})();
const HEXR = 0.135 * 0.97; // a cell's corner radius in the disc
const DOMES = { // per skill: the dome's skin
  shadow: { col: SHADOW.rim, hot: SHADOW.hot, ink: SHADOW.ink, veil: 0.22 },
  runic: { col: '#5fd8ff', hot: '#e0f8ff', ink: '#020810', veil: 0.18, runes: true },
  arcane: { col: ARC.mag, alt: ARC.cyan, hot: ARC.hot, ink: '#0a0210', veil: 0.08 },
  ice: { col: '#8ad8ff', hot: '#f0fcff', ink: '#04121c', veil: 0.06, facet: true, frost: '#d8f6ff' },
  fire: { col: '#ff9a30', hot: '#fff0c0', ink: '#1a0602', veil: 0.05, scale: true, heat: '#ff6a10' },
  holy: { col: '#ffd860', hot: '#fffbe0', ink: '#1a1002', veil: 0.04, rays: true },
  storm: { col: '#a8d0ff', hot: '#ffffff', ink: '#060a18', veil: 0.04, wind: true },
};
/** a point of the dome from the face-on disc: a sphere's foreshortening (cells thin out towards the rim) */
function domePt(D, hx, hy) {
  let r = Math.hypot(hx, hy);
  if (r > 1) { hx /= r; hy /= r; r = 1; }
  const k = r > 1e-4 ? Math.sin(r * Math.PI / 2) / r : Math.PI / 2;
  return [D.px + hx * k * D.rx, D.cy + hy * k * (hy < 0 ? D.su : D.sd)];
}
function domeOf(s) {
  const [px, gy] = P(s.x, s.y), rx = 38, H = 68, cy = gy - H * 0.12;
  return { px, gy, rx, cy, su: H * 0.88, sd: H * 0.12 + rx * ISO, H };
}
function silhouette(ctx, D, f = 1) { ctx.beginPath(); ctx.ellipse(D.px, D.cy, D.rx * f, D.su * f, 0, Math.PI, TAU); ctx.ellipse(D.px, D.cy, D.rx * f, D.sd * f, 0, 0, Math.PI); }
function hexDome(ctx, au) {
  const s = au.src, t = au.t, Sk = au._skin || DOMES.shadow;
  const a = Math.min(1, t / 0.3) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
  if (a <= 0.01) return;
  const D = domeOf(s), hits = s._hexHits || [], now = au.t, rise = easeOut3(Math.min(1, t / 0.3));
  const col = Sk.col;
  // the shell: a faint veil, then the rim far brighter than the middle (fresnel), as strokes stepping in from the edge
  if (Sk.veil) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Sk.veil * a; ctx.fillStyle = Sk.ink; silhouette(ctx, D); ctx.fill(); }
  ctx.globalCompositeOperation = 'lighter';
  if (Sk.heat) { ctx.globalAlpha = 0.07 * a; ctx.fillStyle = Sk.heat; silhouette(ctx, D); ctx.fill(); }
  for (const [f, w, al] of [[0.95, 5, 0.14], [0.88, 7, 0.07], [0.985, 2.5, 0.32]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = al * a; silhouette(ctx, D, f); ctx.stroke(); }
  // the cells: only towards the rim, squeezed by the sphere, flaring where a blow lands
  ctx.lineJoin = 'round'; ctx.lineWidth = 1;
  for (const [hx, hy, r, n] of HEX) {
    const rim = sstep(0.5, 0.95, r) * rise;
    let fl = 0, white = false;
    for (const hb of hits) { const age = now - hb.t; if (age < 0 || age > 0.45) continue; const d = Math.hypot(hx - hb.x, hy - hb.y); if (d < 0.5) { fl += (1 - age / 0.45) * (1 - d / 0.5) * 1.6; if (age < 0.05 && d < 0.25) white = true; } }
    const al = Math.min(1, rim * (0.55 + 0.15 * Math.sin(t * 2.6 + n)) + fl);
    if (al < 0.04) continue;
    const c = Sk.alt ? (Math.sin(Math.atan2(hy, hx) + t * 0.8) > 0 ? col : Sk.alt) : col;
    const cell = () => {
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) { const q = (k * TAU) / 6 + Math.PI / 6, [X, Y] = domePt(D, hx + Math.cos(q) * HEXR, hy + Math.sin(q) * HEXR); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    };
    if (Sk.scale) { // the wyrm's scales: overlapping arcs
      const [X0, Y0] = domePt(D, hx - HEXR * 0.9, hy), [X1, Y1] = domePt(D, hx + HEXR * 0.9, hy), [Xb, Yb] = domePt(D, hx, hy + HEXR * 1.15);
      ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.quadraticCurveTo((X0 + X1) / 2 + (Xb - (X0 + X1) / 2) * 2, Yb + (Yb - (Y0 + Y1) / 2), X1, Y1);
    } else cell();
    ctx.strokeStyle = white ? '#ffffff' : fl > 0.6 ? Sk.hot : c; ctx.globalAlpha = al * a; ctx.stroke();
    if (fl > 0.15) { ctx.fillStyle = white ? Sk.hot : c; ctx.globalAlpha = Math.min(0.45, fl * 0.3) * a; if (Sk.scale) cell(); ctx.fill(); }
    if (Sk.facet && (n & 1) && rim > 0.2) { // ice: each cell split into crystal facets, a few glinting
      const [X, Y] = domePt(D, hx, hy);
      ctx.beginPath(); for (let k = 0; k < 3; k++) { const q = (k * TAU) / 3 + Math.PI / 6 + (n & 2 ? Math.PI / 3 : 0), [Xv, Yv] = domePt(D, hx + Math.cos(q) * HEXR, hy + Math.sin(q) * HEXR); ctx.moveTo(X, Y); ctx.lineTo(Xv, Yv); }
      ctx.globalAlpha = al * 0.6 * a; ctx.stroke();
      if (((n + ((t * 3) | 0)) & 15) === 0) star(ctx, X, Y, 6, Sk.frost, 0.8 * a * rim, 0.2);
    }
    if (Sk.runes && n % 5 === 0 && rim > 0.4) { const [X, Y] = domePt(D, hx, hy); ctx.beginPath(); runePath(ctx, n, X, Y, 2.4, 0); ctx.globalAlpha = al * 0.9 * a; ctx.strokeStyle = Sk.hot; ctx.stroke(); }
  }
  // the outline and a specular arc at its upper left
  ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85 * a; ctx.beginPath(); ctx.ellipse(D.px, D.cy, D.rx, D.su, 0, Math.PI, TAU); ctx.stroke();
  ctx.strokeStyle = Sk.hot; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6 * a; ctx.beginPath(); ctx.ellipse(D.px, D.cy, D.rx - 4, D.su - 4, 0, Math.PI * 1.12, Math.PI * 1.42); ctx.stroke();
  glow(ctx, D.px - D.rx * 0.45, D.cy - D.su * 0.55, 9, Sk.hot, 0.25 * a);
  ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.7 * a; // its foot on the floor, the near half (in front of him)
  ctx.beginPath(); ctx.ellipse(D.px, D.gy, D.rx, D.rx * ISO, 0, 0.1, Math.PI - 0.1); ctx.stroke();
  if (Sk.facet) { // icicles standing round its foot
    for (let i = 0; i < 7; i++) {
      const q = 0.25 + (i / 6) * (Math.PI - 0.5), x = D.px + Math.cos(q) * D.rx, y = D.gy + Math.sin(q) * D.rx * ISO, h = (8 + ((i * 5) % 7)) * rise, w = 2.5;
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#bfeaff'; ctx.globalAlpha = 0.5 * a;
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + (i & 1 ? 1 : -1), y - h); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.globalAlpha = 0.7 * a; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + (i & 1 ? 1 : -1), y - h); ctx.stroke();
    }
  }
  if (Sk.rays) for (let i = 0; i < 4; i++) { const x = D.px + (i - 1.5) * 9, f = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7); streak(ctx, x, D.cy - D.su - 10, 34, 0.9, col, 0.35 * f * a, Math.PI / 2); }
  if (Sk.wind) { // gusts curling round it at three heights
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const z = D.H * (0.2 + i * 0.25), w = D.rx * Math.sqrt(1 - Math.pow(z / D.H, 2)) + 3, q = t * (2.4 + i * 0.5) + i * 2.1;
      for (let m = 0; m < 4; m++) { ctx.strokeStyle = m ? col : Sk.hot; ctx.lineWidth = 2 - m * 0.4; ctx.globalAlpha = (0.6 - m * 0.12) * a; ctx.beginPath(); ctx.ellipse(D.px, D.gy - z, w, w * 0.3, 0, q - m * 0.3, q - m * 0.3 + 0.35); ctx.stroke(); }
    }
  }
  for (const hb of hits) { // a ripple running over the shell from where he was struck
    const age = now - hb.t; if (age < 0 || age > 0.45) continue;
    const k = age / 0.45, rr = 0.08 + 0.5 * easeOut(k);
    ctx.beginPath(); for (let i = 0; i <= 16; i++) { const q = (i * TAU) / 16, [X, Y] = domePt(D, hb.x + Math.cos(q) * rr, hb.y + Math.sin(q) * rr); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.strokeStyle = Sk.hot; ctx.lineWidth = 1.4; ctx.globalAlpha = (1 - k) * a; ctx.stroke();
    const [X, Y] = domePt(D, hb.x, hb.y); hot(ctx, X, Y, 7 * (1 - k), col, 0.8 * (1 - k) * a);
  }
  ctx.globalAlpha = 1;
}
function domeTick(au, dt) { // the skins' particles: flames licking up the fire dome's foot, frost, motes of holy light
  const Sk = au._skin, s = au.src;
  if (!Sk || !(Sk.heat || Sk.facet || Sk.rays) || Math.random() > dt * (Sk.heat ? 16 : 5)) return;
  const q = rand(TAU), x = s.x + Math.cos(q) * 0.72, y = s.y + Math.sin(q) * 0.72;
  if (Sk.heat) spawn({ type: 'tongue', x, y, z: 0, vz: rand(10, 24), life: rand(0.3, 0.45), size: rand(2.5, 4), size1: 1, v: randi(0, 2), ramp: ['#fff0b0', '#ffb030', '#ff5a10', '#801808'], add: true, seed: q });
  else if (Sk.facet) spawn({ type: 'flake', x, y, z: rand(10, 60), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: rand(-8, 4), life: rand(0.8, 1.2), size: rand(0.9, 1.5), color: '#e8faff', rot: rand(TAU), vr: rand(-4, 4), alpha: 0.85 });
  else spawn({ type: 'ember', x, y, z: rand(4, 40), vz: rand(20, 40), life: rand(0.6, 1), size: rand(0.8, 1.2), ramp: ['#fffbe0', '#ffd860', '#a07000'], add: true, seed: q });
}
function hexHit(src, tgt) {
  if (!tgt || !tgt._hexAu || tgt._hexAu.gone || !(tgt._hexAu.buff?.t > 0)) return;
  const a = src && src !== tgt ? Math.atan2((isoY(src.x, src.y) - 30) - (isoY(tgt.x, tgt.y) - 30), isoX(src.x, src.y) - isoX(tgt.x, tgt.y)) : rand(TAU);
  const hits = tgt._hexHits || (tgt._hexHits = []);
  hits.push({ x: Math.cos(a) * 0.8, y: Math.sin(a) * 0.8, t: tgt._hexAu.t }); // (the aura's own clock)
  if (hits.length > 6) hits.shift();
}

// ================================================================ A10 dissolve: a pixel-dither erosion, the lost cells streaming up as light or ash
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], CELL = 3;
let dissolving = 0;
function bayerPats(ctx) { // 17 levels: level L keeps the cells whose Bayer value is >= L (3 px cells, chunky like pixel art)
  const out = [];
  for (let L = 0; L <= 16; L++) {
    const c = makeCanvas(CELL * 4, CELL * 4), x = c.getContext('2d');
    x.fillStyle = '#fff';
    for (let i = 0; i < 16; i++) if (BAYER[i] >= L) x.fillRect((i % 4) * CELL, ((i / 4) | 0) * CELL, CELL, CELL);
    out.push(ctx.createPattern(c, 'repeat'));
  }
  return out;
}
const dissolveCv = [];
function dissolveCanvases(W, H, old) {
  if (old) dissolveCv.push(old);
  const i = dissolveCv.findIndex((c) => c.W >= W && c.H >= H);
  if (i >= 0) return dissolveCv.splice(i, 1)[0];
  if (dissolveCv.length > 5) dissolveCv.shift();
  const w = Math.max(W, 96), h = Math.max(H, 96), c = { W: w, H: h, scratch: makeCanvas(w, h), maskC: makeCanvas(w, h), edgeC: makeCanvas(w, h), lostC: makeCanvas(w, h) };
  c.pats = bayerPats(c.maskC.getContext('2d'));
  return c;
}
class Dissolve {
  constructor(c, ash) {
    const img = c.spriteImage(), [w, h] = c.spriteDims(img), ax = img._art ? (c.flip ? 1 - img._art.fx / img.width : img._art.fx / img.width) : 0.5;
    const z = (c.z || 0) + (c.fly ? 16 : 0);
    Object.assign(this, { x: c.x, y: c.y, img, w, h, ax, z, flip: c.flip, ash, t: 0, dur: ash ? 1 : 0.9, add: false, col: ash ? '#ff7a20' : ARC.mag, chips: [], sd: rand(50) });
    dissolving++;
    light(c.x, c.y, 2, 1, h * 0.5, this.col);
  }
  front(k) { return this.h * (k * 1.3 - 0.15); } // the eroding edge, world px down from the sprite's top
  update(dt) {
    this.t += dt;
    const k = this.t / this.dur, fy = this.front(k);
    if (fy > 0 && fy < this.h) {
      light(this.x, this.y, 1.8, 0.8, this.z + this.h - fy, this.col);
      for (let n = fxN(this.ash ? 50 : 70) * dt + Math.random(); n >= 1 && this.chips.length < 60; n--) { // cells torn off the front
        const C = this.ash ? (Math.random() < 0.35 ? '#ffb050' : '#3a2e28') : [ARC.hot, ARC.mag, ARC.cyan, ARC.mag][randi(0, 3)];
        this.chips.push({ x: rand(0.12, 0.88) * this.w, y: fy, vx: rand(-16, 16), vy: rand(-60, -22), l: 0, max: rand(0.35, 0.75), c: C, s: Math.random() < 0.6 ? CELL : CELL - 1 });
      }
      if (Math.random() < dt * 22) {
        const ox = rand(-0.5, 0.5) * this.w * 0.6, d = ox / (2 * HW), zf = this.z + this.h - fy;
        if (this.ash) spawn({ type: 'flake', x: this.x + d, y: this.y - d, z: zf, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-10, 20), g: 40, drag: 1, life: rand(0.6, 1.1), size: rand(1.2, 2.2), color: Math.random() < 0.3 ? '#ff8030' : '#2a221e', rot: rand(TAU), vr: rand(-6, 6) });
        else spawn({ type: 'ember', x: this.x + d, y: this.y - d, z: zf, vz: rand(25, 55), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), life: rand(0.4, 0.8), size: rand(0.7, 1.2), ramp: [ARC.hot, Math.random() < 0.5 ? ARC.mag : ARC.cyan, ARC.deep], add: true, seed: this.t * 99 });
      }
    }
    for (let i = this.chips.length - 1; i >= 0; i--) { const q = this.chips[i]; q.l += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy -= 40 * dt; if (q.l >= q.max) this.chips.splice(i, 1); }
    if (this.t >= this.dur + 0.3) { dissolving--; if (this.cv) { dissolveCv.push(this.cv); this.cv = null; } return false; }
    return true;
  }
  draw(ctx) {
    const k = clamp(this.t / this.dur, 0, 1), W = Math.ceil(this.w), H = Math.ceil(this.h);
    if (!this.img || W < 2 || H < 2) return;
    // Canvases of its own (pooled), their cells worked out 30 times a second; what moves is drawn every frame. Four
    // canvases shared by every Dissolve and reworked by each in turn made the GPU copy them again and again (6 ms apiece).
    let cv = this.cv, work = false;
    if (!cv || cv.W < W || cv.H < H) { cv = this.cv = dissolveCanvases(W, H, cv); this.step = -1; }
    const { scratch, maskC, edgeC, lostC } = cv;
    const step = Math.floor(this.t * 30 + this.sd);
    if (step !== this.step) { this.step = step; work = true; this.fr = this.front(clamp(this.t / this.dur, 0, 1)); }
    const sx = scratch.getContext('2d'), mx = maskC.getContext('2d'), ex = edgeC.getContext('2d'), lx = lostC.getContext('2d');
    const [px, py] = P(this.x, this.y), dx = Math.round(px - this.w * this.ax), dy = Math.round(py - this.h - this.z), sc = this.w / W;
    const front = this.front(k) * (H / this.h), band = H * 0.3, mf = this.fr * (H / this.h); // (mf: where the cells were last worked out)
    const e0 = Math.max(0, mf), e1 = Math.min(H, mf + band * 0.5);
    if (work) {
    sx.globalCompositeOperation = 'copy'; sx.globalAlpha = 1;
    if (this.flip) { sx.setTransform(-1, 0, 0, 1, W, 0); sx.drawImage(this.img, 0, 0, W, H); sx.setTransform(1, 0, 0, 1, 0, 0); } else sx.drawImage(this.img, 0, 0, W, H);
    if (this.ash) { sx.globalCompositeOperation = 'source-atop'; sx.globalAlpha = 0.3 + 0.5 * k; sx.fillStyle = '#1a120e'; sx.fillRect(0, 0, W, H); sx.globalAlpha = 1; } // charring as it goes
    lx.globalCompositeOperation = 'copy'; lx.drawImage(scratch, 0, 0, W, H, 0, 0, W, H);
    // the mask of what stays: nothing above the front, a band of thinning dither levels below it, solid under that
    const levels = (top, span) => { // rows from `top` for `span` px through the dither levels, none kept at the top to all at the bottom
      for (let L = 1; L <= 16; L++) {
        const y0 = Math.max(0, top + ((L - 1) / 16) * span), y1 = Math.min(H, top + (L / 16) * span);
        if (y1 > y0) { mx.fillStyle = cv.pats[17 - L]; mx.fillRect(0, y0, W, y1 - y0); }
      }
    };
    const mask = (top, span) => {
      mx.globalCompositeOperation = 'copy'; mx.fillStyle = 'rgba(0,0,0,0)'; mx.fillRect(0, 0, W, H);
      mx.globalCompositeOperation = 'source-over'; levels(top, span);
      if (top + span < H) { mx.fillStyle = '#fff'; mx.fillRect(0, Math.max(0, top + span), W, H - Math.max(0, top + span)); }
    };
    mask(mf, band); // what stays: nothing above the front, a band of thinning dither below it, solid under that
    sx.globalCompositeOperation = 'destination-in'; sx.drawImage(maskC, 0, 0);
    lx.globalCompositeOperation = 'destination-out'; lx.drawImage(maskC, 0, 0); // the lost cells: the sprite less what stays
    mask(mf - band * 1.6, band * 1.6); // they thin out as they rise, lit white-hot at the front, then the colour
    lx.globalCompositeOperation = 'destination-in'; lx.drawImage(maskC, 0, 0);
    lx.globalCompositeOperation = 'source-in';
    const gl = lx.createLinearGradient(0, mf + band * 0.4, 0, mf - band * 1.6);
    if (this.ash) { gl.addColorStop(0, '#ffd090'); gl.addColorStop(0.25, '#ff7a20'); gl.addColorStop(0.6, '#3a2a22'); gl.addColorStop(1, '#1a1412'); }
    else { gl.addColorStop(0, '#ffd8f6'); gl.addColorStop(0.22, '#ff46d2'); gl.addColorStop(0.65, '#7a30e0'); gl.addColorStop(1, '#2ab8e0'); }
    lx.fillStyle = gl; lx.fillRect(0, 0, W, H);
    // the edge: only the cells on the eroding edge, white-hot at the front, the colour down the band
    if (e1 > e0 + 1) {
      ex.globalCompositeOperation = 'copy'; ex.drawImage(scratch, 0, 0, W, H, 0, 0, W, H);
      ex.globalCompositeOperation = 'source-in';
      const gr = ex.createLinearGradient(0, e0, 0, e1);
      gr.addColorStop(0, this.ash ? 'rgba(255,220,150,1)' : 'rgba(255,236,252,1)'); gr.addColorStop(0.3, this.ash ? 'rgba(255,122,32,0.95)' : 'rgba(255,70,210,0.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ex.fillStyle = gr; ex.fillRect(0, 0, W, H);
    }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(scratch, 0, 0, W, H, dx, dy, this.w, this.h);
    if (this.t < 0.1) { // the blow: the whole body flashes once
      if (work) { ex.globalCompositeOperation = 'copy'; ex.drawImage(scratch, 0, 0, W, H, 0, 0, W, H); ex.globalCompositeOperation = 'source-in'; ex.fillStyle = this.col; ex.fillRect(0, 0, W, H); this.flashed = true; }
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7 * (1 - this.t / 0.1); ctx.drawImage(edgeC, 0, 0, W, H, dx, dy, this.w, this.h);
    } else if (e1 > e0 + 1 && (!this.flashed || (work && !(this.flashed = false)))) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1; ctx.drawImage(edgeC, 0, 0, W, H, dx, dy, this.w, this.h); ctx.drawImage(edgeC, 0, 0, W, H, dx, dy, this.w, this.h); }
    // the lost cells blown upwards in little runs: the longer ago a run went, the higher, the further aside and the fainter
    ctx.globalCompositeOperation = this.ash ? 'source-over' : 'lighter';
    const SW = CELL * 3;
    for (let y0 = 0; y0 < Math.min(H, front + band); y0 += CELL) {
      const d = front - y0, a = clamp(1 - d / (H * 0.6), 0, 1) * (this.ash ? 0.85 : 0.7), dd = Math.max(0, d), r = (y0 / CELL) | 0;
      if (a <= 0.02) continue;
      for (let x0 = 0; x0 < W; x0 += SW) {
        const h1 = Math.sin(r * 12.9898 + x0 * 7.233 + this.sd) * 43758.5453, j = h1 - Math.floor(h1), sw = Math.min(SW, W - x0); // a fixed random per run
        const lift = dd * (0.5 + 0.9 * j) + 1, side = (j - 0.5) * dd * 0.9 + noise1(r * 0.4, this.sd) * dd * 0.25;
        ctx.globalAlpha = a * (0.6 + 0.4 * j); ctx.drawImage(lostC, x0, y0, sw, CELL, Math.round(dx + (x0 + side) * sc), Math.round(dy + (y0 - lift) * sc), sw * sc, CELL * sc);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    if (front > 0 && front < H) { const fy = dy + front * sc; streak(ctx, px, fy, this.w * 1.3, 0.9, this.col, 0.6 * (1 - k)); glow(ctx, px, fy, this.w * 0.35, this.col, 0.3); }
    for (const q of this.chips) { ctx.globalAlpha = (this.ash ? 0.9 : 1) * (1 - q.l / q.max); ctx.globalCompositeOperation = this.ash && q.c !== '#ffb050' ? 'source-over' : 'lighter'; ctx.fillStyle = q.c; ctx.fillRect(Math.round(dx + q.x), Math.round(dy + q.y), q.s, q.s); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function dissolveOnDeath(tgt, src, info) {
  const hero = src && (src.isPlayer ? src : src.owner && src.owner.isPlayer ? src.owner : null);
  if (!hero || dissolving >= (G.touch ? 2 : 4) || tgt.isPlayer || tgt.summonKey || tgt.beastKey || tgt.slime || (tgt.artFrame && tgt.artFrame())) return false;
  const beam = hero.channel && hero.channel.o && hero.channel.o.sk && SKILLS[hero.channel.o.sk];
  const arcane = info.el === 'arcane' || (beam && (beam.name === 'Disintegrate Beam' || beam.name === 'Annihilator Beam'));
  const ash = !arcane && info.el === 'fire' && tgt.rank !== 'boss' && (info.ash || Math.random() < 0.3);
  if (!arcane && !ash) return false;
  if (arcane && tgt.rank === 'boss') return false;
  try { addFx(new Dissolve(tgt, ash)); } catch (e) { return false; }
  return true;
}

// ================================================================ wiring
const glyphCurse = (el, sigil, col) => ({ curse(x, y, r, E, p) { addFx(new Glyph(x, y, r, el, { sigil, col }), 'ground'); return true; } });
const shadowBlink = { blink(p, x0, y0, x1, y1) { riftPair(x0, y0, x1, y1, SHADOW.rim); sfx('shadow', 0.5); return true; } };
const runesAura = { auraDraw(ctx, au) { if (!newest(au, '_runesAu')) return true; companion(au, '_front', (c, a) => au.src._runesAu === a && orbitRunes(c, a, true), runeTick); orbitRunes(ctx, au, false); return true; } };
const hexAura = (skin) => ({
  auraDraw(ctx, au) {
    if (!newest(au, '_hexAu')) return true;
    au._skin = DOMES[skin];
    companion(au, '_dome', (c, a) => au.src._hexAu === a && hexDome(c, a), domeTick);
    const D = domeOf(au.src), col = au._skin.col, a = Math.min(1, au.t / 0.3) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, D.px, D.gy, D.rx * 1.1, col, 0.3 * a); // its foot on the floor, under him
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.55 * a; ctx.beginPath(); ctx.ellipse(D.px, D.gy, D.rx, D.rx * ISO, 0, Math.PI, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    return true;
  },
});
const inkCurse = { curse(x, y, r, E, p) { addFx(new InkWave(x, y, r)); sfx('shadow', 0.7); return true; } };
const tendrilNova = { nova(nw) { addFx(new Tendrils(nw.x, nw.y, nw.r), 'top'); light(nw.x, nw.y, nw.r * 1.5, 1, 10, SHADOW.rim); sfx('shadow'); return true; } };
const DOOM = '#5cffb0';

const skill = {
  'Amplify Damage': glyphCurse('shadow', 'amp', '#ff3d6e'), Decrepify: glyphCurse('shadow', 'decrep', '#c8c24a'), 'Life Tap': glyphCurse('blood', 'tap', '#ff2a3a'),
  Conviction: glyphCurse('holy', 'conv', '#ffd860'), Inquisition: glyphCurse('fire', 'inq', '#ffae3a'), Hex: glyphCurse('shadow', 'hex', SHADOW.rim),
  'Withering Hex': glyphCurse('poison', 'wither', '#9ad040'), 'Blood Hex': glyphCurse('blood', 'bhex', '#e8203e'), 'Mass Hysteria': glyphCurse('shadow', 'hyst', '#b47aff'),
  Puppeteer: glyphCurse('arcane', 'pup', ARC.mag), 'Marked for Death': glyphCurse('blood', 'mark', '#ff3a52'), 'Blood Moon Hex': glyphCurse('blood', 'moon', '#ff4a66'),
  Terror: inkCurse,
  Doom: { curse(x, y, r, E, p) { addFx(new InkWave(x, y, Math.max(1.4, r), { C: { ...SHADOW, rim: DOOM } })); addFx(new Glyph(x, y, r, 'shadow', { dur: 1.4, sigil: 'doom', col: DOOM }), 'ground'); sfx('shadow', 0.8); return true; } },
  'Eclipse of Wings': { nova(nw) { addFx(new InkWave(nw.x, nw.y, nw.r, { dur: nw.dur + 0.4, feathers: true })); sfx('shadow', 0.6); return true; } },
  "Gorefiend's Grasp": tendrilNova,
  'Shadow Bind': { curse(x, y, r, E, p) { addFx(new Tendrils(x, y, Math.max(0.9, r * 0.8), { n: 7, grab: 0.2, hold: 0.8 })); sfx('shadow', 0.6); return true; } },
  Backstab: shadowBlink, Shadowstep: shadowBlink, 'ranger:Shadow Step': shadowBlink, 'ninja:Shadow Step': shadowBlink, 'Night Wings': shadowBlink,
  'Ancestral Step': { blink(p, x0, y0, x1, y1) { riftPair(x0, y0, x1, y1, '#80c8ff'); sfx('arcane', 0.5); return true; } },
  'Singularity Lens': { blast(x, y, r, el, fx, opts) { addFx(new Singularity(x, y, r)); sfx('shadow', 0.6); return true; } },
  'Archon Form': runesAura, 'Soul Drum': runesAura, 'Witching Hour': runesAura, 'Dark Pact': runesAura, 'Unholy Command': runesAura,
  'Anti-Magic Shell': hexAura('shadow'), 'Runic Shield': hexAura('runic'), 'Spirit Shield': hexAura('holy'), 'Prismatic Ward': hexAura('arcane'),
  'Ice Armor': hexAura('ice'), 'Wyrmfire Barrier': hexAura('fire'), 'Gale Barrier': hexAura('storm'),
  'Chromatic Wave': { nova(nw) { addFx(new ChromaWave(nw.x, nw.y, nw.r, nw.dur)); sfx('arcane'); return true; } },
  'Prismatic Cataclysm': { blast(x, y, r, el, fx, opts) {
    addFx(new ChromaWave(x, y, r, 0.3, { burst: 0.45, z: 2, refr: false }));
    addDecal(x, y, 'rgba(30,10,40,0.5)', r * 0.5, 'scorch', 0.6); camera.shake(3);
    if (opts.sound !== false && Math.random() < 0.5) sfx('arcane', 0.6);
    return true;
  } },
};

// ================================================================ showcase (tools/tests/spellfx.js)
const mid = (p, foes) => { let x = 0, y = 0; for (const f of foes) { x += f.x; y += f.y; } return foes.length ? [x / foes.length, y / foes.length] : [p.x + 4, p.y]; };
const aura = (w, p, name, el, cls) => { const id = idOf(name, cls); w.addHazard(new AuraFx({ world: w, src: p, el, buff: { id, t: 12, max: 12 } })); };
export const DEFS = {
  fx: {
    glyph: {
      name: 'Inscribed Glyph Circle', cat: 'arcane', cls: 'necromancer', biome: 'crystal', at: [8, 26, 44], focus: [3.2, 0.2],
      desc: 'Rings drawn on by a 0->360 sweep, a polygram stroked edge by edge, runes popping in round the band, and in the middle the curse\'s own sigil in its own colour (arrows in for Amplify Damage, chevrons for Decrepify, a skull for Doom...); a dark hairline under every bright stroke, a flare with rising motes, then the ring holds and fades.',
      uses: 'The sigil curses (Amplify Damage, Decrepify, Life Tap, Conviction, Inquisition, Hex, Withering/Blood/Blood Moon Hex, Mass Hysteria, Puppeteer, Marked for Death, Doom); cultists\' rune blasts in the hostile palette.',
      demo(w, p, foes) {
        const [x, y] = mid(p, foes);
        addFx(new Glyph(x, y, 1.6, 'shadow', { sigil: 'amp', col: '#ff3d6e' }), 'ground');
        addFx(new Glyph(p.x + 1.4, p.y + 1.4, 1.0, 'shadow', { n: 5, sigil: 'decrep', col: '#c8c24a' }), 'ground');
        addFx(new Glyph(x + 1.6, y + 1.6, 1.1, 'shadow', { dur: 1.4, sigil: 'doom', col: DOOM }), 'ground');
      },
    },
    rift: {
      name: 'Rift Tear', cat: 'shadow', cls: 'rogue', biome: 'void', at: [6, 16, 32], focus: [2, -0.6],
      desc: 'A ragged lens-shaped slit tears open standing on the floor: a dark outline, black inside with twinkling stars and a cold haze, red and cyan chromatic lips round a pale seam, sparks spilling off, motes sucked in; it snaps shut with a flash line down the seam.',
      uses: 'Shadow blinks (Backstab, Shadowstep, Shadow Step, Night Wings, Ancestral Step) at both ends; monsters\' blink and phase in their element.',
      demo(w, p, foes) { riftPair(p.x, p.y, p.x + 3.6, p.y - 0.4, SHADOW.rim); const f = foes[1]; if (f) addFx(new Rift(f.x + 0.6, f.y + 1, { col: ARC.mag, delay: 0.05 })); },
    },
    lens: {
      name: 'Gravitational Lens', cat: 'void', cls: 'wizard', biome: 'crystal', at: [14, 34, 50], focus: [4, -0.6],
      desc: 'A black event horizon (<= 24 px) in a wide banded accretion disc (~11 horizon radii across), blue-white on the side that comes at us and magenta going away (Doppler), its far half bent up over the hole; the floor darkens under it, an 11-band screen-space lens pulls everything behind it in towards the hole in steps and a strong refracting Einstein ring with a broken thin ring of gathered light shoves the floor and foes outward; streaks spiral in; it collapses with a beat of hit-stop and pops in a ring at the pull radius (clipped to the room).',
      uses: 'Singularity Lens (Wizard). (The Astronomer\'s black holes keep their own cosmic look.)',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Singularity(x, y, 1.7 * 1.3)); },
    },
    orbitrunes: {
      name: 'Orbiting Runes', cat: 'arcane', cls: 'wizard', biome: 'crystal', at: [20, 50, 90], focus: [2.6, 0],
      desc: 'Each empowerment its own runes (staves, branches, arcs and dots stroked with a dark hairline, a deep stroke, the colour and a white-hot spine: no plates, no letters), colour and orbit, the far half behind the body: Archon Form magenta geometry on three crossing atom orbits; Soul Drum amber spirit signs kicked out on a drum beat with a ripple at the feet; Witching Hour slow lilac moons bobbing over the head in a pool of moonlight; Dark Pact crimson alchemical seals on two counter-turning bands over a blood stain; Unholy Command a green crown of grave runes over a rising mist.',
      uses: 'Arcane and shadow empowerments: Archon Form, Soul Drum, Witching Hour, Dark Pact, Unholy Command.',
      demo(w, p, foes) {
        aura(w, p, 'Archon Form', 'arcane', 'wizard');
        [['Soul Drum', 'arcane', 'totem_master'], ['Witching Hour', 'shadow', 'carrion_witch'], ['Dark Pact', 'shadow', 'necromancer'], ['Unholy Command', 'shadow', 'necromancer']].forEach(([nm, el, cls], i) => {
          const f = foes[i]; if (f) w.addHazard(new AuraFx({ world: w, src: f, el, buff: { id: idOf(nm, cls), t: 12, max: 12 } }));
        });
      },
    },
    chromawave: {
      name: 'Chromatic Nova', cat: 'arcane', cls: 'wizard', biome: 'void', at: [5, 14, 24], focus: [1.4, -0.2],
      desc: 'A wave of glass running out to the hitbox radius, clipped to the room: a band of 40 facets, each split along a lit ridge into a spectral-hued face and a pale one, bending the floor under it (refraction), magenta fringe outside and cyan inside, a crest glinting unevenly with spectral stars; big two-faced glass shards (a hue on one face, white edge highlights) flung out on arcs, shivering into chips where they land or strike a wall.',
      uses: 'Chromatic Wave (nova), Prismatic Cataclysm (each falling prism\'s impact).',
      demo(w, p) { const id = idOf('Chromatic Wave', 'wizard'); w.addHazard(new NovaWave({ world: w, src: p, x: p.x, y: p.y, r: 3 * 1.65, dmg: [1, 1], el: 'arcane', fx: 'prism', o: { sk: id } })); },
    },
    souls: {
      name: 'Soul Wisps', cat: 'shadow', cls: 'necromancer', biome: 'shadow', at: [14, 36, 62], focus: [2, -0.6],
      desc: 'Cold teal wisps with sinuous ribbon tails rise out of the slain, sway a moment, then streak home to the hero ever faster and pop into him in a ring of light (frost blue for the Death Knight).',
      uses: 'Kills by the hero with shadow, and every Necromancer and Death Knight kill (rate-limited).',
      demo(w, p, foes) { foes.slice(0, 3).forEach((f) => kill(f, p, { el: 'shadow' })); },
    },
    tendrils: {
      name: 'Void Tendrils', cat: 'shadow', cls: 'death_knight', biome: 'catacombs', at: [8, 24, 44], focus: [4, -0.4],
      desc: 'Ink-black tentacles out of glowing cracks, each with its own manner, length, girth, curl and timing (a heading walked from the root: bend, tip curl and a travelling ripple): grabbers rise beside a foe, arch over it and coil round it; whips lash and settle; short thick stubs writhe in a coil; reachers lean in and curl down. Filled silhouettes flared at the root, a teal rim light on the lit edge, suckers down the shaded side; they retract into the floor at staggered times.',
      uses: "Gorefiend's Grasp (Death Knight), Shadow Bind (Ninja).",
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new Tendrils(x, y, 1.9 * 1.4)); },
    },
    inkwave: {
      name: 'Ink Wave', cat: 'shadow', cls: 'necromancer', biome: 'cathedral', at: [10, 30, 58], focus: [3, -0.2],
      desc: 'A negative nova: a turbulent front band (~0.3 R deep) of black ink puffs (normal blend) rolls out to the curse radius under a thin broken rim of cold teal light, ink lifting off it as it passes; the band lifts and thins away.',
      uses: 'Terror, Doom (with its skull glyph), Eclipse of Wings (with black feathers).',
      demo(w, p, foes) { const [x, y] = mid(p, foes); addFx(new InkWave(x, y, 2.6)); },
    },
    hexshield: {
      name: 'Hex Shield', cat: 'arcane', cls: 'death_knight', biome: 'shadow', at: [12, 30, 52], focus: [1.8, -0.6],
      desc: 'A dome on the floor round him: a veil, a rim far brighter than the middle (fresnel), hex cells foreshortened by the sphere and shown only towards the rim, flaring (and filling) where a blow lands with a ripple running over the shell; skins per skill: teal ink (Anti-Magic Shell), runes (Runic Shield), magenta/cyan (Prismatic Ward), ice facets and icicles (Ice Armor), wyrm scales and flames (Wyrmfire Barrier), gold rays (Spirit Shield), gusts (Gale Barrier).',
      uses: 'Shield buffs: Anti-Magic Shell, Runic Shield, Spirit Shield, Prismatic Ward, Ice Armor, Wyrmfire Barrier, Gale Barrier.',
      demo(w, p, foes) {
        aura(w, p, 'Anti-Magic Shell', 'shadow', 'death_knight');
        [['Ice Armor', 'cold', 'wizard'], ['Wyrmfire Barrier', 'arcane', null], ['Spirit Shield', 'holy', null]].forEach(([nm, el, cls], i) => {
          const f = foes[i]; if (!f) return;
          const id = idOf(nm, cls); w.addHazard(new AuraFx({ world: w, src: f, el, buff: { id, t: 12, max: 12 } }));
        });
        let n = 0;
        w.addHazard({ t: 0, update(dt) { this.t += dt; if (this.t > 0.12 * (n + 1) && n < 6) { const f = foes[(n % 3) + 3] || foes[0]; hexHit(f, p); if (foes[n % 3]) hexHit(p, foes[n % 3]); n++; } return this.t < 1; }, draw() {} });
      },
    },
    dissolve: {
      name: 'Dither Dissolve', cat: 'arcane', cls: 'wizard', biome: 'crystal', at: [12, 28, 44], focus: [3.8, -0.2],
      desc: 'A foe slain by arcane flashes once, then is eaten from the head down through a band of 16 Bayer dither levels (3 px cells, pixel-art crisp) under a scanning line of light: the cells on the eroding edge glow white-hot then magenta, and the lost cells stream upwards in rows (the longer gone, the higher, further aside, sparser and fainter), lit white -> magenta -> violet -> cyan, with square chips torn off the front; fire kills sometimes char and crumble the same way into black ash with an ember edge.',
      uses: 'Hero kills with arcane damage (Disintegrate, Annihilator Beam, arcane spells); 30% of fire kills crumble to ash. No gore, no corpse.',
      demo(w, p, foes) { const ok = foes.filter((f) => !(f.artFrame && f.artFrame())), sg = G.settings.signatures; G.settings.signatures = false; ok.slice(0, 2).forEach((f) => kill(f, p, { el: 'arcane' })); if (ok[2]) kill(ok[2], p, { el: 'fire', ash: true }); G.settings.signatures = sg; },
    },
  },
  skill,
  hooks: { death: [dissolveOnDeath, soulsOnDeath], hit: [hexHit] },
};
