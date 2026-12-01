// Spell effects, phase 2 (docs/SPELL_FX.md "Every ability"): the missile family. One look per projectile fx name for
// every user (heroes, pets and monsters; orbits and rains draw the same shapes without a trail): fletched arrows on a
// fine ribbon, hot tracers, spears with a wake, lumpy fireballs licking back, arcane orbs with motes, crackling bolts,
// wobbling goo, rockets and fused bombs, faceted ice, ghost skulls and wisps, flapping crows, feathers, moths, stars,
// runes, wind crescents, spinning steel and tumbling stones; light impact bits by family (rate-limited), goo splats.
// Skill looks: the Prism Bolt's crystal and split light, the rockets' billowing blasts under a rising smoke ring. A monster's
// shot keeps its element's colours over a dark bed with a faint hostile halo (a physical orb, bolt or tracer of a
// monster is hostile red-orange).
import { G } from '../state.js';
import { spawn, addDecal } from './vfx.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { Projectile } from '../game/hazards.js';
import { castSkill } from '../game/skillrun.js';
import { SKILLS } from '../data/skills.js';
import { glow, hot, ring, star, floorGlow, onFloor, addFx, streakSprite, puffSprite, tongueSprite, jagPts, runePath, noise1, fxK, fxN, deep, light,
  easeOut, easeOut3, isoX, isoY, ISO, R2PX, rand, randi, TAU, clamp, mixHex, HOSTILE, HOSTILE_DARK, HOSTILE_HOT } from './fxkit.js';

const FIRE = ['#fff8d8', '#ffd860', '#ff9a28', '#ff5a10', '#c02008', '#4a0a04'];
const ICE = ['#f2fcff', '#a8dcff', '#4a9ae8', '#0c2c66'];
const TRACER = ['#fffbe8', '#ffe28a', '#ffa030', '#a8400c'];
const WIND = { core: '#f4fbff', glow: '#9fd4f0', deep: '#2e6a98' };
const ADD = (ctx) => { ctx.globalCompositeOperation = 'lighter'; };
const NRM = (ctx) => { ctx.globalCompositeOperation = 'source-over'; };
const isFoe = (ex) => !!(ex.pr && ex.pr.team === 'enemy');
const pid = (pr) => (pr ? pr._ms ?? (pr._ms = rand(100)) : 0);

// ---------------------------------------------------------------- palettes (by element, a monster's own)
const pals = new Map();
function pal(E, foe) {
  const phys = E.name === 'Physical', k = E.glow + E.core + (foe ? '!' : '');
  let P = pals.get(k);
  if (P) return P;
  const red = foe && phys, core = red ? HOSTILE_HOT : E.core, gl = red ? HOSTILE : E.glow, dark = red ? HOSTILE_DARK : E.dark;
  P = { phys: phys && !foe, foe, core, glow: gl, dark, deep: deep(gl, 0.45), hi: mixHex(core, gl, 0.35), bed: mixHex(dark, '#000000', 0.65),
    fire: E.name === 'Fire' ? FIRE : [mixHex(core, '#ffffff', 0.4), core, mixHex(core, gl, 0.5), gl, deep(gl, 0.35), mixHex(dark, '#000000', 0.5)] };
  pals.set(k, P);
  return P;
}

// ---------------------------------------------------------------- drawing helpers
/** the projectile's past head positions (world px, newest first), one per game frame (none while paused) */
function hist(pr, x, y, n) {
  const h = pr._mh || (pr._mh = { p: [], t: -1 });
  if (h.t !== pr.t) { h.t = pr.t; h.p.unshift(x, y); if (h.p.length > n * 2) h.p.length = n * 2; }
  return h.p;
}
/** a tapered ribbon through flat points (head first): w0 px each side at the head, nothing at the m-th point */
function tail(ctx, p, w0, col, a, m = 99) {
  const n = Math.min(m, p.length >> 1);
  if (n < 2 || a <= 0) return;
  ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
  for (let j = 0; j < 2 * n; j++) {
    const back = j >= n, i = back ? 2 * n - 1 - j : j, i0 = i ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1;
    const dx = p[i0 * 2] - p[i1 * 2], dy = p[i0 * 2 + 1] - p[i1 * 2 + 1], L = Math.hypot(dx, dy) || 1, w = w0 * Math.pow(1 - i / (n - 1), 0.8) * (back ? -1 : 1);
    ctx.lineTo(p[i * 2] - (dy / L) * w, p[i * 2 + 1] + (dx / L) * w);
  }
  ctx.fill();
}
/** a streak in local (rotated) px, bright at (x, y), fading back along -x over L */
function comet(ctx, x, y, L, th, col, a) { if (L <= 0 || a <= 0) return; ctx.globalAlpha = a * fxK(); ctx.drawImage(streakSprite(col), 0, 60, 64, 8, x - L, y - th / 2, L, th); }
function line(ctx, ax, ay, bx, by, col, w, a) { ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
function poly(ctx, col, a, ...p) { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fill(); }
/** a thin tapering sliver along a quadratic curve (wakes, swishes): w px at a, nothing at b */
function sliver(ctx, ax, ay, cx, cy, bx, by, w, col, a) {
  ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
  for (let side = 1; side >= -1; side -= 2) for (let j = 0; j <= 5; j++) {
    const k = side > 0 ? j / 5 : 1 - j / 5, u = 1 - k;
    const x = u * u * ax + 2 * u * k * cx + k * k * bx, y = u * u * ay + 2 * u * k * cy + k * k * by;
    let tx = 2 * u * (cx - ax) + 2 * k * (bx - cx), ty = 2 * u * (cy - ay) + 2 * k * (by - cy); const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
    const ww = w * (1 - k) * side;
    ctx.lineTo(x - ty * ww, y + tx * ww);
  }
  ctx.fill();
}
/** a small shadow on the floor under something flying z px up */
function shadow(ctx, x, y, z, r, a = 0.26) {
  if (z < 4) return;
  NRM(ctx); ctx.globalAlpha = a * clamp(1.2 - z / 140, 0.35, 1); ctx.fillStyle = '#000000';
  ctx.beginPath(); ctx.ellipse(x, y + z, r, r * 0.45, 0, 0, TAU); ctx.fill();
}
/** the dark bed under a bright head (reads on bright floors); a monster's gets the faint hostile halo too */
function bed(ctx, x, y, r, P, a = 0.4) {
  NRM(ctx); ctx.globalAlpha = P.foe ? 0.55 : a; ctx.drawImage(puffSprite(P.foe ? HOSTILE_DARK : P.bed, 1), x - r, y - r, r * 2, r * 2);
  if (P.foe && !LO) { ADD(ctx); ring(ctx, x, y, r * 0.62, HOSTILE, 0.3, 1); }
}

// ---------------------------------------------------------------- the busy-fight throttle and the lights
let bf = -1, bn = 0, bk = 1;
/** a trail's spawn rate share this frame: many projectiles at once each shed less (and phones less again) */
function busy() { if (G.frame !== bf) { bk = clamp(16 / Math.max(16, bn), 0.25, 1) * (G.touch ? 0.6 : 1); bf = G.frame; bn = 0; } bn++; return bk; }
let df = -1, dn = 0, LO = false;
/** a crowded frame (a bullet pattern, a volley: many shots drawn the frame before): the looks drop their finer layers
 *  and dim their glows, so a swarm of shots stays a swarm of shots and doesn't sum to a flat bloom */
function lite() { if (G.frame !== df) { LO = dn > (G.touch ? 14 : 28); df = G.frame; dn = 0; } dn++; return LO; }
let lf = -1, ln = 0;
function lit(x, y, z, r, i, col) { if (G.frame !== lf) { lf = G.frame; ln = 0; } if (ln++ < (G.touch ? 5 : 10)) light(x, y, r, i, z, col); }
const chance = (r) => Math.random() < r;
function embers(x, y, z, ramp, n, o = {}) {
  for (let i = 0; i < n; i++) spawn({ type: 'ember', x: x + rand(-0.05, 0.05), y: y + rand(-0.05, 0.05), z: z + rand(-3, 3), vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-8, 16), drag: 2.5, life: rand(0.2, 0.42), size: rand(0.55, 1), ramp, add: true, seed: rand(9), ...o });
}

// ================================================================ arrows: a fletched shaft, a fine ribbon, an element sheath
function arrowDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), el = !P.phys, K = fxK(), L = 14 * s;
  if (pr) {
    const h = hist(pr, x, y, 7), red = P.foe && E.name === 'Physical';
    ADD(ctx);
    tail(ctx, h, (el ? 2.2 : 1.2) * s, el ? P.deep : red ? deep(HOSTILE) : '#3c4858', 0.55 * K);
    tail(ctx, h, (el ? 0.9 : 0.55) * s, el ? P.glow : red ? HOSTILE : '#c8d4e2', 0.5 * K, 5);
  }
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (Math.cos(a) < 0) ctx.scale(1, -1);
  ADD(ctx);
  comet(ctx, -L * 0.7, 0, L * 1.7, 2 * s, el ? P.glow : '#b8c8d8', el ? 0.6 : 0.32); // the motion streak off the fletching
  if (el) { // the element's sheath round the shaft and head, breathing
    const f = 0.8 + 0.2 * noise1(t * 11, 3);
    glow(ctx, L * 0.6, 0, 9 * s, P.deep, 0.6 * f);
    comet(ctx, L * 1.1, 0, L * 2.2, 4.4 * s, P.glow, 0.5 * f);
  }
  NRM(ctx); ctx.lineCap = 'round';
  line(ctx, -L, 0.3 * s, L * 0.55, 0.3 * s, '#120a04', 2.6 * s, 0.55); // a hairline under it on bright floors
  line(ctx, -L, 0, L * 0.55, 0, '#7a5430', 1.3 * s, 1);
  line(ctx, -L * 0.85, -0.4 * s, L * 0.45, -0.4 * s, '#b88c5a', 0.55 * s, 0.9);
  const fu = el ? P.hi : '#ece2cf', fd = el ? P.glow : '#94826c'; // fletching: the lit vane up, the far one down
  poly(ctx, '#1c120a', 0.7, -L + 5.6 * s, 0, -L + 1.6 * s, -3.6 * s, -L - 1.9 * s, -3.8 * s, -L - 0.6 * s, 0, -L - 1.9 * s, 3.8 * s, -L + 1.6 * s, 3.6 * s);
  poly(ctx, fu, 1, -L + 5 * s, -0.2 * s, -L + 1.5 * s, -3.1 * s, -L - 1.4 * s, -3.2 * s, -L - 0.2 * s, -0.2 * s);
  poly(ctx, fd, 1, -L + 5 * s, 0.2 * s, -L + 1.5 * s, 3.1 * s, -L - 1.4 * s, 3.2 * s, -L - 0.2 * s, 0.2 * s);
  line(ctx, -L + 3.2 * s, -1.4 * s, -L + 0.6 * s, -2.6 * s, P.foe && !el ? HOSTILE : '#a03020', 0.8 * s, 0.85); // a coloured barb
  const T = L + 1.6 * s; // the broadhead: dark outline, lit facet up, shaded facet down
  poly(ctx, '#0e1014', 0.9, T + 1 * s, 0, L * 0.4, -4 * s, L * 0.52, 0, L * 0.4, 4 * s);
  poly(ctx, el ? P.core : '#eef3f8', 1, T, 0, L * 0.44, -3.1 * s, L * 0.55, 0);
  poly(ctx, el ? P.glow : '#717d8c', 1, T, 0, L * 0.55, 0, L * 0.44, 3.1 * s);
  line(ctx, L * 0.5, -1.1 * s, L * 0.5, 1.1 * s, '#a88a4a', 1.1 * s, 1); // the socket's binding
  if (el) { ADD(ctx); hot(ctx, T, 0, 3 * s, P.core, 0.85); }
  ctx.restore();
}
function arrowTrail(x, y, z, E, dt, s) {
  if (E.name === 'Physical') return;
  const q = busy(), P = pal(E, false);
  if (chance(dt * 26 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.5, 0.85) * s, life: rand(0.18, 0.32) });
  if (E.name === 'Poison' && chance(dt * 6 * q)) drip(x, y, z, P.glow, 0.9);
}

// ================================================================ bullets: a long hot tracer that glows through the dark
// Every bullet is an 18-40 px streak (longer the faster it flies): a 2 px cream core over a 4 px orange falloff tapering to
// the tail, drawn on the emissive layer (after the darkness) by a Tracer that follows the projectile; a 3-frame muzzle star
// at the barrel, a casing flicked out, and sparks plus a kick of dust where it lands (a creature or a wall). The gunner's
// three guns each have their own rhythm: Burst Fire is a tight burst of three short fat slugs 3 frames apart (gaps
// between, a star and a casing each); Full Auto a steady stream of long tracers that join into a line; Minigun Fury a
// dense hose of thin tracers (each bullet with two ghost tracers fanning off it) and a spray of brass at the gun.
const TRACE = ['#fff2c0', '#ffd890', '#ffa040', '#a8400c'];
class Muzzle { // a 3-frame star at the barrel (<= 10 px), a short tongue along the shot
  constructor(x, y, z, a, C) { Object.assign(this, { x, y, z, a, C, t: 0, dur: 0.05, add: true, rot: rand(TAU) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, X = isoX(this.x, this.y), Y = isoY(this.x, this.y) - this.z, f = 1 - k * 0.5, C = this.C;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, X, Y, 5 * f, C[3], 0.4);
    ctx.save(); ctx.translate(X, Y); ctx.rotate(this.a);
    poly(ctx, C[2], 0.8 * f, 10 * f, 0, 2, -2.6 * f, -1, 0, 2, 2.6 * f); // the tongue out of the barrel, two small side jets
    poly(ctx, C[2], 0.5 * f, 3, -4.5 * f, 1.5, -0.8, 4, 0); poly(ctx, C[2], 0.5 * f, 3, 4.5 * f, 1.5, 0.8, 4, 0);
    poly(ctx, C[0], 0.9 * f, 6 * f, 0, 1.5, -1.1 * f, 0, 0, 1.5, 1.1 * f);
    ctx.restore();
    star(ctx, X, Y, 8 * f, C[1], 0.8 * f, this.rot);
    hot(ctx, X, Y, 1.6, C[0], 0.85);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** the streak itself (local frame: the slug at 0, the tail back along -x): an orange falloff 4 px across tapering to the
 *  tail, a 2 px cream core over its front half, a hot tip; k 0..1 fades it */
function streak(ctx, x, y, a, L, C, k = 1, s = 1) {
  if (L < 1 || k <= 0) return;
  const K = fxK();
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ADD(ctx);
  comet(ctx, 0, 0, L * 1.1, 5 * s, C[3], 0.5 * k);
  poly(ctx, C[2], 0.7 * k * K, 1.5 * s, 0, 0.5 * s, -2 * s, -L * 0.35, -1.4 * s, -L, 0, -L * 0.35, 1.4 * s, 0.5 * s, 2 * s);
  poly(ctx, C[1], 0.8 * k * K, 1.2 * s, 0, 0, -1.2 * s, -L * 0.6, -0.5 * s, -L * 0.75, 0, -L * 0.6, 0.5 * s, 0, 1.2 * s);
  poly(ctx, C[0], k, 1.2 * s, 0, 0, -1 * s, -L * 0.55, -0.4 * s, -L * 0.55, 0.4 * s, 0, 1 * s);
  hot(ctx, 0.4 * s, 0, 2.2 * s, C[0], 0.85 * k);
  ctx.restore();
}
const bulletC = (P) => (P.phys ? TRACE : [mixHex(P.core, '#ffffff', 0.4), P.core, P.glow, P.deep]);
const scr = (x, y, z) => [isoX(x, y), isoY(x, y) - z];
const screenAng = (pr) => { const [ax, ay] = scr(pr.x, pr.y, 0), [bx, by] = scr(pr.x + pr.vx, pr.y + pr.vy, 0); return Math.atan2(by - ay, bx - ax); };
let tracers = []; // the live tracers (a cleared effect list on a level change just ages them out: 4 s at most)
const liveTracers = () => { const now = performance.now(); tracers = tracers.filter((e) => !e.gone && now - e.born < 4500); return tracers.length; };
/** the emissive tracer that rides a bullet (lag 0), or one of a burst's followers replaying its path lag seconds behind */
class Tracer { // o: { s thickness, Lk length, off: a ghost's sideways fan (px), ghost: no muzzle, no hit of its own }
  constructor(pr, C, lag, rec, o = {}) {
    Object.assign(this, { pr, C, lag, rec, t: 0, fade: 0, add: true, fired: lag === 0 || !!o.ghost, ghost: !!o.ghost, off: o.off || 0, s: clamp(pr.size || 1, 0.7, 1.4) * (o.s || 1) });
    this.Lmax = clamp((Math.hypot(pr.vx, pr.vy) || 9) * 1.35, 18, 40) * clamp(pr.size || 1, 0.7, 1.4) * (o.Lk || 1);
    this.born = performance.now(); tracers.push(this);
  }
  update(dt) {
    this.t += dt;
    const pr = this.pr, R = this.rec;
    if (this.lag === 0 && !R.end) {
      if (pr.dead || pr.t > pr.life || !pr.world || pr.world.hazards.lastIndexOf(pr) < 0) { R.end = true; const wall = !!pr.world && pr.world.map.solid(pr.x + pr.vx * 0.04, pr.y + pr.vy * 0.04); R.hit = !!pr._mi || wall; if (wall && !pr.exp) wallHit(pr, this.C); }
      else R.p.push(this.t, pr.x, pr.y, pr.z);
    }
    if (!this.fired && this.t >= this.lag && R.p.length) { this.fired = true; addFx(new Muzzle(R.p[1], R.p[2], R.p[3], R.a0, this.C), 'emissive'); casings(R.p[1], R.p[2], R.p[3], Math.atan2(pr.vy, pr.vx), 1); }
    if (R.end && (!R.p.length || this.t - this.lag >= R.p[R.p.length - 4])) { if (!this.fade && this.lag && R.hit && !this.ghost) echoHit(R, this.C); this.fade += dt; }
    if (this.fade > 0.05 || this.t > 4) { this.gone = true; return false; }
    return true;
  }
  /** the head (screen px) and screen angle at time T on the recorded path, and its distance from the muzzle */
  at(T) {
    const p = this.rec.p, n = p.length;
    if (!n) return null;
    let i = 0; while (i + 4 < n && p[i + 4] <= T) i += 4;
    const j = Math.min(n - 4, i + 4), u = j > i ? clamp((T - p[i]) / ((p[j] - p[i]) || 1), 0, 1) : 0;
    const [x, y] = scr(p[i + 1] + (p[j + 1] - p[i + 1]) * u, p[i + 2] + (p[j + 2] - p[i + 2]) * u, p[i + 3] + (p[j + 3] - p[i + 3]) * u);
    const [x0, y0] = scr(p[1], p[2], p[3]), [xa, ya] = scr(p[i + 1], p[i + 2], p[i + 3]), [xb, yb] = scr(p[j + 1], p[j + 2], p[j + 3]);
    return [x, y, j > i ? Math.atan2(yb - ya, xb - xa) : this.rec.sa, Math.hypot(x - x0, y - y0) + 6];
  }
  draw(ctx) {
    const pr = this.pr;
    let h;
    if (this.lag === 0 && !this.rec.end) { const [x, y] = scr(pr.x, pr.y, pr.z), [x0, y0] = scr(pr.sx, pr.sy, this.rec.z0); h = [x, y, this.rec.sa = screenAng(pr), Math.hypot(x - x0, y - y0) + 6]; }
    else { if (this.t < this.lag) return; h = this.at(this.t - this.lag); }
    if (!h) return;
    const k = 1 - this.fade / 0.05;
    if (this.off) { const o = this.off * clamp(h[3] / 70, 0.1, 1.6); h[0] -= Math.sin(h[2]) * o; h[1] += Math.cos(h[2]) * o; } // a ghost fans off the real line
    streak(ctx, h[0], h[1], h[2], Math.min(this.Lmax, h[3]) * k, this.C, k * (this.ghost ? 0.75 : 1), this.s);
    ctx.globalAlpha = 1;
  }
}
/** once per bullet: its tracer (and a burst's two followers); once per shooter a frame: the flash and a casing */
function launch(pr, a, C, foe) {
  pr._mz = true;
  const z = clamp(pr.z || 20, 6, 60), rec = { p: [], end: false, hit: false, sa: a, a0: a, z0: pr.z || 20 };
  const gun = foe ? '' : pr.skin, n = liveTracers(), cap = G.touch ? 32 : 64;
  if (n < cap) {
    if (gun === 'Burst Fire') { // three short fat slugs, 3 frames apart: a gap between each
      const o = { s: 1.3, Lk: 0.62 };
      pr._tr = addFx(new Tracer(pr, C, 0, rec, o), 'emissive');
      for (const lag of [rand(0.038, 0.042), rand(0.078, 0.084)]) addFx(new Tracer(pr, C, lag, rec, o), 'emissive');
    } else if (gun === 'Full Auto') pr._tr = addFx(new Tracer(pr, C, 0, rec, { s: 0.9, Lk: 1.7 }), 'emissive'); // long: the stream joins up
    else if (gun === 'Minigun Fury') { // a hose: thin long tracers, two ghosts fanning off each
      pr._tr = addFx(new Tracer(pr, C, 0, rec, { s: 0.62, Lk: 1.8 }), 'emissive');
      if (n < cap - 8) for (let i = 0; i < fxN(2); i++) addFx(new Tracer(pr, C, rand(0.008, 0.016) * (i + 1), rec, { ghost: true, off: rand(2.5, 6) * (i ? -1 : 1), s: 0.5, Lk: 1.5 }), 'emissive');
    } else pr._tr = addFx(new Tracer(pr, C, 0, rec), 'emissive');
  }
  const src = pr.src, q = Math.atan2(pr.vy, pr.vx);
  if (gun === 'Minigun Fury') { // the brass spray, every round, and a haze of gun smoke building at the barrels
    casings(pr.sx, pr.sy, z, q, fxN(3), true);
    if (chance(0.4)) spawn({ type: 'puff', x: pr.sx + Math.cos(q) * 0.25, y: pr.sy + Math.sin(q) * 0.25, z: z + rand(-2, 2), vx: Math.cos(q) * 0.5, vy: Math.sin(q) * 0.5, vz: rand(6, 14), drag: 2, life: rand(0.5, 0.8), size: 2.5, size1: 7, ramp: ['#9a8e80', '#6e6458', '#4e463e'], v: randi(0, 3), alpha: 0.32, rot: rand(TAU), vr: rand(-1, 1) });
  }
  if (src) { if (src._mzF === G.frame) return; src._mzF = G.frame; }
  addFx(new Muzzle(pr.sx, pr.sy, z, a, C), 'emissive');
  if (foe || gun === 'Minigun Fury') return;
  casings(pr.sx, pr.sy, z, q, 1);
}
/** spent brass flicked out of the gun's right side, spinning, bouncing on the floor (a minigun's: a wider, faster spray) */
const BRASS = ['#fff0b0', '#e8b850', '#b88430', '#80581c'];
function casings(x, y, z, q, n, spray) {
  for (let i = 0; i < n; i++) {
    const v = spray ? rand(1.8, 3.6) : rand(1.6, 2.4), b = spray ? rand(-0.6, 0.5) : 0, bk = spray ? rand(0.2, 1.2) : 0.5; // out sideways, a little back
    spawn({ type: 'flake', x: x - Math.cos(q) * 0.2, y: y - Math.sin(q) * 0.2, z: z - 3, vx: -Math.sin(q + b) * v - Math.cos(q) * bk, vy: Math.cos(q + b) * v - Math.sin(q) * bk,
      vz: spray ? rand(60, 120) : rand(55, 90), g: 420, drag: 0.4, life: rand(0.6, 0.85), size: spray ? rand(1.3, 1.7) : 1.4, long: 2, rot: rand(TAU), vr: rand(16, 30) * (Math.random() < 0.5 ? -1 : 1), ramp: BRASS, free: true });
  }
}
/** where a slug lands: short hot sparks thrown back off the surface, a hot puff, grit and a kick of dust (k: a follower's is smaller) */
function slugHit(x, y, z, back, C, k = 1) {
  const m = (G.touch ? 0.5 : 1) * k;
  for (let i = 0; i < Math.max(2, Math.round(7 * m)); i++) { const q = back + rand(-1.2, 1.2), v = rand(2.5, 5.5); spawn({ type: 'spark', x, y, z, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(-10, 50), g: 320, drag: 2, life: rand(0.1, 0.2), size: rand(0.8, 1.1), ramp: [C[1], C[2], C[3]], hot: C[0], len: 7, add: true }); }
  spawn({ type: 'puff', x, y, z, vx: Math.cos(back) * 0.8, vy: Math.sin(back) * 0.8, vz: rand(2, 8), drag: 3, life: 0.1, size: 2.6, size1: 5, ramp: [C[1], C[2], C[3]], v: randi(0, 3), alpha: 0.65, add: true, rot: rand(TAU) });
  for (let i = 0; i < Math.max(1, Math.round(2 * m)); i++) { const q = back + rand(-1, 1), v = rand(1, 2.2); spawn({ type: 'flake', x, y, z, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(40, 90), g: 380, drag: 1, life: rand(0.4, 0.6), size: rand(0.9, 1.3), long: 1.2, rot: rand(TAU), vr: rand(-18, 18), ramp: ['#a8987e', '#6a5e50'] }); }
  for (let i = 0; i < Math.max(1, Math.round(2 * m)); i++) spawn({ type: 'puff', x: x + rand(-0.06, 0.06), y: y + rand(-0.06, 0.06), z: Math.max(2, z - 6 - i * 4), vx: Math.cos(back + rand(-0.6, 0.6)) * 0.7, vy: Math.sin(back + rand(-0.6, 0.6)) * 0.7, vz: rand(6, 14), drag: 2, life: rand(0.4, 0.6), size: 2.2, size1: 7, ramp: ['#8a7a68', '#5e5246'], v: randi(0, 3), alpha: 0.42, rot: rand(TAU) });
}
function wallHit(pr, C) { slugHit(pr.x - pr.vx * 0.01, pr.y - pr.vy * 0.01, clamp(pr.z || 20, 8, 60), Math.atan2(pr.vy, pr.vx) + Math.PI, C, 0.8); }
function echoHit(R, C) { const p = R.p, n = p.length; if (n < 8) return; slugHit(p[n - 3], p[n - 2], clamp(p[n - 1], 8, 60), Math.atan2(p[n - 2] - p[n - 6], p[n - 3] - p[n - 7]) + Math.PI, C, 0.5); }
function bulletDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, foe = isFoe(ex), P = pal(E, foe), C = bulletC(P);
  if (pr && !pr._mz && pr.t < 0.12) launch(pr, a, C, foe);
  const L = clamp(24 * s, 18, 36) * (pr ? clamp(pr.t * 30, 0.35, 1) : 1);
  if (!pr || !pr._tr) streak(ctx, x, y, a, L, C, LO ? 0.7 : 1, s); // no tracer (a rain, an orbit, a crowded frame): the streak here
}
function bulletTrail(x, y, z, E, dt, s) { // a rare mote off the slug, flat (no vertical streaks)
  const q = busy(), P = pal(E, false), C = P.phys ? TRACE : [P.core, P.core, P.glow, P.deep];
  if (chance(dt * 5 * q)) spawn({ type: 'ember', x, y, z, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-4, 4), drag: 3, life: rand(0.08, 0.16), size: 0.5 * s, ramp: [C[1], C[2], C[3]], add: true, seed: rand(9) });
}

// ================================================================ spears, javelins, bones: a shaft with a wake
function spearDraw(ctx, x, y, a, s, E, t, ex, kind) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), K = fxK(), el = !P.phys, ice = E.name === 'Cold';
  const bone = kind === 'bone' || !!(pr && pr.src && pr.src.classId === 'necromancer'), L = (kind === 'javelin' ? 16 : 19) * s;
  const gh = P.foe ? HOSTILE : '#8a62e0'; // a bone's ghost rim: necromantic violet (a monster's: hostile)
  const wc = el ? P.glow : bone ? '#e4d8c0' : '#c8d8ea', wd = el ? P.deep : bone ? deep(gh, 0.3) : '#34465a';
  if (pr) { const h = hist(pr, x, y, 7); ADD(ctx); tail(ctx, h, 3.6 * s, wd, 0.5 * K); tail(ctx, h, 1.3 * s, wc, 0.42 * K, 5); }
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (Math.cos(a) < 0) ctx.scale(1, -1);
  ADD(ctx); // the wake: slivers peeling back from the point like water round a prow
  for (const sd of [-1, 1]) for (let j = 0; j < 2; j++) {
    const back = L * (1.25 + j * 0.6) * (0.9 + 0.12 * noise1(t * 13 + j * 3 + sd, 7)), wide = (4 + j * 4.5) * s, x0 = L * (0.95 - j * 0.45);
    sliver(ctx, x0, sd * 1.4 * s, x0 - back * 0.45, sd * wide * 0.7, x0 - back, sd * wide, (j ? 1.4 : 1.1) * s, j ? wd : wc, (j ? 0.55 : 0.6) * K);
  }
  if (el) { glow(ctx, L * 0.85, 0, 10 * s, P.deep, 0.6); comet(ctx, L * 1.15, 0, L * 2.2, 4.6 * s, P.glow, 0.5); }
  NRM(ctx); ctx.lineCap = 'round';
  if (ice) { // a long crystal spike: dark edge, a lit upper facet, a deep lower one, a white ridge
    poly(ctx, ICE[3], 0.95, L * 1.2, 0, L * 0.3, -3.4 * s, -L * 0.62, -2.3 * s, -L * 1.08, 0, -L * 0.62, 2.5 * s, L * 0.3, 3.6 * s);
    poly(ctx, ICE[0], 1, L * 1.12, -0.1 * s, L * 0.3, -2.7 * s, -L * 0.6, -1.7 * s, -L, 0, L * 0.1, 0.3 * s);
    poly(ctx, ICE[2], 1, L * 1.12, 0.1 * s, L * 0.1, 0.3 * s, -L, 0.1 * s, -L * 0.6, 1.9 * s, L * 0.3, 2.9 * s);
    poly(ctx, ICE[1], 1, L * 1.12, 0, L * 0.3, -2.7 * s, L * 0.1, 0.3 * s);
    poly(ctx, ICE[0], 0.9, -L * 0.3, -1 * s, -L * 0.65, -4.4 * s, -L * 0.45, -0.8 * s); // a splinter crystal off its back
    line(ctx, L * 1.05, 0, -L * 0.8, 0.2 * s, '#ffffff', 0.7 * s, 0.8);
  } else if (bone) { // a knuckled bone shaft and a sharp ivory point, a faint ghost-violet rim round it
    ADD(ctx); line(ctx, -L * 1.05, 0, L * 1.2, 0, deep(gh, 0.25), 7.5 * s, 0.34 * K); line(ctx, -L * 0.95, 0, L * 1.15, 0, gh, 5 * s, 0.3 * K); glow(ctx, L * 0.9, 0, 9 * s, deep(gh, 0.3), 0.5);
    NRM(ctx);
    line(ctx, -L, 0, L * 0.62, 0, '#2a2018', 3.8 * s, 0.85);
    line(ctx, -L, 0, L * 0.62, 0, '#d4c6a6', 2.4 * s, 1);
    line(ctx, -L * 0.9, -0.7 * s, L * 0.55, -0.7 * s, '#f2e8d2', 0.8 * s, 0.9);
    for (const k of [-0.75, -0.2, 0.35]) { // knuckles: a bulge lit on top, shaded below
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#2a2018'; ctx.beginPath(); ctx.ellipse(L * k, 0, 2.1 * s, 2.6 * s, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = '#b4a486'; ctx.beginPath(); ctx.ellipse(L * k, 0.1 * s, 1.7 * s, 2.2 * s, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f0e6d0'; ctx.beginPath(); ctx.ellipse(L * k - 0.2 * s, -0.5 * s, 1.2 * s, 1.4 * s, 0, 0, TAU); ctx.fill();
    }
    poly(ctx, '#2a2018', 0.9, L * 1.25, 0, L * 0.55, -2.9 * s, L * 0.6, 2.9 * s);
    poly(ctx, '#f6eedc', 1, L * 1.18, 0, L * 0.6, -2.2 * s, L * 0.64, 0);
    poly(ctx, '#ae9e80', 1, L * 1.18, 0, L * 0.64, 0, L * 0.6, 2.2 * s);
  } else { // a wooden shaft and a steel leaf blade (the element's colours when charged)
    line(ctx, -L, 0.3 * s, L * 0.55, 0.3 * s, '#120a04', 3.2 * s, 0.6);
    line(ctx, -L, 0, L * 0.55, 0, '#6a4626', 1.9 * s, 1);
    line(ctx, -L * 0.9, -0.55 * s, L * 0.5, -0.55 * s, '#a87e50', 0.7 * s, 0.9);
    poly(ctx, '#0e1014', 0.9, L * 1.24, 0, L * 0.72, -3.4 * s, L * 0.46, 0, L * 0.72, 3.4 * s);
    poly(ctx, el ? P.core : '#e8eef6', 1, L * 1.17, 0, L * 0.72, -2.7 * s, L * 0.52, 0);
    poly(ctx, el ? P.glow : '#738092', 1, L * 1.17, 0, L * 0.52, 0, L * 0.72, 2.7 * s);
    line(ctx, L * 0.5, -1.4 * s, L * 0.5, 1.4 * s, '#b0904a', 1.4 * s, 1);
  }
  if (el) { ADD(ctx); hot(ctx, L * 1.15, 0, 3.2 * s, P.core, 0.8); }
  ctx.restore();
}
function spearTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, false);
  if (E.name === 'Cold') { if (chance(dt * 14 * q)) frost(x, y, z, s); return; }
  if (E.name !== 'Physical' && chance(dt * 24 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.6, 1) * s });
  if (E.name === 'Poison' && chance(dt * 5 * q)) drip(x, y, z, P.glow, 1);
}

// ================================================================ the fireball: a lumpy burning head licking up and back,
// a trail of puffs cooling yellow -> orange -> red -> smoke, a pool of its light on the floor
/** the point d px back along a head-first path (and the path's direction there), or null past its end */
function along(h, d) {
  for (let i = 0; i + 3 < h.length; i += 2) {
    const dx = h[i] - h[i + 2], dy = h[i + 1] - h[i + 3], L = Math.hypot(dx, dy);
    if (d <= L) { const k = L ? d / L : 0; return [h[i] - dx * k, h[i + 1] - dy * k, L ? dx / L : 1, L ? dy / L : 0]; }
    d -= L;
  }
  return null;
}
const FBT = ['#ffd860', '#ffbc40', '#ff9426', '#ff6a18', '#e8400e', '#b02a0a']; // the trail's puffs, cooling back
function fireballDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), F = P.fire, K = fxK(), r = 10 * s, sd = pid(pr), ca = Math.cos(a), sa = Math.sin(a), lo = LO, nt = lo ? 3 : 5;
  const ramp = E.name === 'Fire' ? FBT : [F[1], F[1], F[2], F[2], F[3], F[4]], fr = ((t * 14) | 0);
  if (pr && pr.z > 4 && !lo && G.world && G.world.map.isFloor(pr.x, pr.y)) { ADD(ctx); floorGlow(ctx, x, y + pr.z, r * 2.8, deep(F[3], 0.3), 0.42 * clamp(1.3 - pr.z / 90, 0.4, 1)); } // its light on the floor
  bed(ctx, x - ca * r * 0.3, y - sa * r * 0.3 + r * 0.15, r * 1.6, P, 0.3);
  if (pr) { // the trail: puffs at even steps back along its path, each on its own noisy offset, cooling into smoke
    const h = hist(pr, x, y, 14), n = lo ? 5 : 8, pts = [];
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), q = along(h, r * 0.45 + i * 6 * s * (lo ? 1.5 : 1));
      if (!q) break;
      const o = noise1(t * 5 + i * 1.7, sd) * r * 0.55 * (0.3 + k), rr = r * (0.55 + 0.6 * k) * (0.7 + 0.5 * Math.abs(noise1(t * 9 + i * 2.3, sd + 3)));
      pts.push(q[0] - q[3] * o, q[1] + q[2] * o - k * k * 8 * s, rr, k, i);
    }
    const puff = (j, col, sc, al, ox = 0, oy = 0) => { // a lumpy puff, turned on its own spin so no two read as the same round bead
      const rr = pts[j + 2] * sc; if (rr < 0.6) return;
      ctx.save(); ctx.translate(pts[j] + ox, pts[j + 1] + oy); ctx.rotate(pts[j + 4] * 2.1 + t * (pts[j + 4] % 2 ? 3 : -3)); ctx.globalAlpha = al;
      ctx.drawImage(puffSprite(col, (pts[j + 4] + fr) % 4), -rr, -rr * 0.85, rr * 2, rr * 1.7); ctx.restore();
    };
    NRM(ctx); // the cooled part: grey smoke with volume (normal blend), and soot under the older flame so the trail has dark gaps
    for (let j = pts.length - 5; j >= 0; j -= 5) {
      const k = pts[j + 3];
      if (k > 0.6) puff(j, k > 0.85 ? '#5a4c44' : '#6a5a4e', 1.2, 0.55 * (1.3 - k));
      else if (k > 0.2) puff(j, '#2a1008', 1.1, 0.4 * k + 0.1, 1.5 * s, 2 * s);
    }
    ADD(ctx); // the fire puffs, back to front, cooling yellow -> orange -> red
    for (let j = pts.length - 5; j >= 0; j -= 5) {
      const k = pts[j + 3]; if (k > 0.86) continue;
      puff(j, ramp[Math.min(5, (k * 6.4) | 0)], 1 - 0.4 * k, (0.78 - 0.5 * k) * K * (pts[j + 4] % 2 ? 0.8 : 1));
    }
  }
  ADD(ctx);
  glow(ctx, x, y, r * 2.6, deep(F[3], 0.22), lo ? 0.4 : 0.75); // the ball's halo: as big and warm as the old look's
  const T = ctx.getTransform();
  for (let i = 5 - nt; i < 5; i++) { // licks streaming back: pointed tips, round bellies, each on its own noisy beat
    const off = (i - 2) * 0.3 + noise1(t * 6 + i * 3.1, sd) * 0.28, mid = i === 1 || i === 2 || i === 3;
    const len = r * (mid ? 2 : 1.4) * (0.8 + 0.35 * noise1(t * 9 + i * 1.7, sd + 5)), w = r * (mid ? 1.1 : 0.8), q = a + Math.PI + off;
    ctx.setTransform(T); ctx.translate(x + Math.cos(q) * r * 0.25, y + Math.sin(q) * r * 0.25); ctx.rotate(q + Math.PI / 2);
    ctx.globalAlpha = (mid ? 0.8 : 0.65) * K; ctx.drawImage(tongueSprite(F[i === 2 ? 2 : 3], i % 3), -w / 2, -len, w, len);
  }
  if (!lo) for (let i = 0; i < 4; i++) { // licks off the ball's rim, bent upward (flame rises)
    const b = a + Math.PI + (i - 1.5) * 0.85 + noise1(t * 7 + i * 2.2, sd + 9) * 0.35, q = Math.atan2(Math.sin(b) - 0.9, Math.cos(b));
    const len = r * (0.9 + 0.6 * Math.max(0, noise1(t * 11 + i * 1.3, sd + 11))), w = r * 0.62;
    ctx.setTransform(T); ctx.translate(x + Math.cos(b) * r * 0.55, y + Math.sin(b) * r * 0.5); ctx.rotate(q + Math.PI / 2);
    ctx.globalAlpha = 0.75 * K; ctx.drawImage(tongueSprite(F[i % 2 ? 2 : 1], (i + fr) % 3), -w / 2, -len, w, len);
  }
  ctx.setTransform(T);
  for (let i = 0; i < nt; i++) { // the churning body: lumpy puffs rolling round a leading core
    const q = t * (5 + i * 1.3) * (i % 2 ? 1 : -1) + i * 1.26 + noise1(t * 4 + i, sd) * 1.2, d = r * (0.28 + 0.1 * noise1(t * 7 + i * 2, sd + 1)), rr = r * (0.72 + 0.12 * noise1(t * 8 + i, sd + 2));
    ctx.globalAlpha = 0.66 * K; ctx.drawImage(puffSprite(F[1 + (i % 3)], i % 4), x + Math.cos(q) * d - rr, y + Math.sin(q) * d * 0.85 - rr, rr * 2, rr * 2);
  }
  hot(ctx, x + ca * r * 0.16, y + sa * r * 0.16, r * 0.8, F[1], 0.85);
  hot(ctx, x + ca * r * 0.3, y + sa * r * 0.3, Math.max(1.6, r * 0.22), F[0], 0.9); // the only white-hot: a small heart at the front
  NRM(ctx);
}
function fireballTrail(x, y, z, E, dt, s) {
  const q = busy(), F = pal(E, false).fire;
  if (chance(dt * 34 * q)) embers(x, y, z, [F[1], F[2], F[3], F[4]], 1, { vz: rand(8, 34), life: rand(0.25, 0.55), size: rand(0.6, 1.1) * s, fl: rand(18, 30) });
  if (chance(dt * 24 * q)) spawn({ type: 'puff', x: x + rand(-0.04, 0.04), y: y + rand(-0.04, 0.04), z: z + rand(-2, 2), vz: rand(4, 16), life: rand(0.12, 0.22), size: rand(3.5, 5.5) * s, size1: rand(1, 2) * s, ramp: [F[1], F[2], F[3], F[4]], v: randi(0, 3), alpha: 0.5, add: true });
  if (chance(dt * 13 * q)) spawn({ type: 'puff', x: x + rand(-0.04, 0.04), y: y + rand(-0.04, 0.04), z: z + rand(2, 6), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: rand(10, 22), drag: 1, life: rand(0.6, 1), size: rand(3, 4.5) * s, size1: rand(8, 12) * s, ramp: ['#5a4a40', '#3e3430', '#2a2420'], v: randi(0, 3), alpha: 0.36, rot: rand(TAU), vr: rand(-1, 1) });
  lit(x, y, z, 2.6, 0.8, F[2]);
}

// ================================================================ orbs: an inner swirl, a broken skin, orbiting motes
function orbDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex) || E.name === 'Physical'), K = fxK(), r = 7.5 * s, sd = pid(pr), dark = E.name === 'Shadow', lo = LO;
  bed(ctx, x, y, r * 1.7, P, dark ? 0.6 : 0.4);
  ADD(ctx);
  if (pr) { const h = hist(pr, x, y, 5); tail(ctx, h, r * 0.6, P.deep, 0.32 * K); tail(ctx, h, r * 0.25, P.glow, 0.35 * K, 4); }
  glow(ctx, x, y, r * 2.8, P.deep, lo ? 0.25 : 0.5);
  glow(ctx, x, y, r * 1.5, P.glow, lo ? 0.3 : dark ? 0.35 : 0.45);
  NRM(ctx); // a body of the element's mid tone: the swirl reads against it like veins in a marble
  ctx.globalAlpha = 0.92; ctx.fillStyle = mixHex(P.dark, '#000000', 0.55); ctx.beginPath(); ctx.arc(x, y, r * 1.02, 0, TAU); ctx.fill();
  ctx.globalAlpha = dark ? 0.9 : 0.85; ctx.fillStyle = dark ? '#0c0012' : mixHex(P.dark, P.glow, 0.45); ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, TAU); ctx.fill();
  ADD(ctx); ctx.lineCap = 'round';
  const arms = lo ? 2 : 3;
  for (let k = 0; k < arms; k++) { // the swirl: arms winding out of the heart, widening to the rim
    const b = t * 6.5 + (k * TAU) / arms + sd;
    let x0 = x, y0 = y;
    for (let j = 1; j <= 6; j++) {
      const u = j / 6, q = b + u * 2.4, rr = r * 0.9 * u, x1 = x + Math.cos(q) * rr, y1 = y + Math.sin(q) * rr * 0.88;
      ctx.strokeStyle = u < 0.5 ? P.hi : P.glow; ctx.globalAlpha = (0.7 - u * 0.3) * K; ctx.lineWidth = (0.6 + u * 1.5) * s;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); x0 = x1; y0 = y1;
    }
  }
  ctx.strokeStyle = P.glow; ctx.globalAlpha = 0.7 * K; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.arc(x, y, r * 0.95, 0, TAU); ctx.stroke(); // its rim, lit
  glow(ctx, x, y, r * 1.1, P.glow, 0.3); // a veil of its own light over the swirl, so it reads as depth in a sphere, not a printed spiral
  hot(ctx, x, y, r * 0.55, P.core, dark ? 0.6 : 0.8);
  hot(ctx, x, y, Math.max(1.4, r * 0.18), '#ffffff', 0.9);
  ctx.strokeStyle = dark ? P.glow : P.core; ctx.globalAlpha = (dark ? 0.85 : 0.45) * K; ctx.lineWidth = dark ? 1.4 : 1; // the broken skin
  ctx.beginPath(); ctx.ellipse(x, y, r * 1.08, r, 0, t * 3 + sd, t * 3 + sd + (dark ? 4.2 : 3.4)); ctx.stroke();
  for (let i = 0; i < (lo ? 1 : 3); i++) { // motes on tilted orbits, dimmer behind
    const q = t * (5 + i * 1.4) + i * 2.1 + sd, mx = x + Math.cos(q) * r * 1.5, my = y + Math.sin(q) * r * 0.5 + Math.cos(q) * (i - 1) * r * 0.35, f = Math.sin(q) > 0 ? 1 : 0.4;
    glow(ctx, mx, my, 4 * s, P.glow, 0.5 * f); hot(ctx, mx, my, 1.8 * s, P.core, 0.9 * f);
  }
  NRM(ctx);
}
function orbTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, E.name === 'Physical');
  if (chance(dt * 26 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.6, 1) * s });
  lit(x, y, z, 2, 0.5, P.glow);
}

// ================================================================ the prism bolt: a spinning crystal splitting its light
const RGB = [['#ff2848', '#a00818'], ['#38ff70', '#0a8030'], ['#3c70ff', '#1028b0']];
/** a head-first path pushed sideways by d px, more the further back (light fanning out of a prism) */
function fan(h, d, grow) {
  const n = h.length >> 1, o = [];
  for (let i = 0; i < n; i++) {
    const i0 = i ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1, dx = h[i0 * 2] - h[i1 * 2], dy = h[i0 * 2 + 1] - h[i1 * 2 + 1], L = Math.hypot(dx, dy) || 1, k = d * (1 + i * grow);
    o.push(h[i * 2] - (dy / L) * k, h[i * 2 + 1] + (dx / L) * k);
  }
  return o;
}
function prismDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), K = fxK(), r = 6.2 * s, sp = t * 8 + pid(pr) * 3, lo = LO;
  bed(ctx, x, y, r * 1.9, P, 0.45);
  ADD(ctx);
  if (pr) { // the trail split into red, green and blue fringes, fanning apart behind it; white only where they still overlap
    const h = hist(pr, x, y, 9);
    for (let c = 0; c < 3; c++) { const f = fan(h, (c - 1) * 1.6 * s, 0.22); tail(ctx, f, 2.4 * s, RGB[c][1], 0.5 * K); tail(ctx, f, 1.2 * s, RGB[c][0], 0.75 * K, 7); }
    tail(ctx, h, 0.9 * s, '#ffffff', 0.4 * K, 3);
  }
  glow(ctx, x, y, r * 2.5, P.deep, lo ? 0.3 : 0.55);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  const cw = Math.cos(sp), hw = r * 0.62 * (0.3 + 0.7 * Math.abs(cw)), L = r * 1.25; // a spinning bipyramid: its width beats as it turns
  NRM(ctx);
  poly(ctx, '#1a0830', 0.95, L + 1.5 * s, 0, 0, -hw - 1.4 * s, -L * 0.75 - 1.5 * s, 0, 0, hw + 1.4 * s);
  const lit = cw > 0; // the facet facing the light swaps sides as it turns
  poly(ctx, lit ? '#fff4ff' : P.hi, 1, L, 0, 0, -hw, 0, 0);
  poly(ctx, lit ? P.hi : '#fff4ff', 1, L, 0, 0, 0, 0, hw);
  poly(ctx, lit ? P.glow : mixHex(P.glow, P.dark, 0.4), 1, -L * 0.75, 0, 0, -hw, 0, 0);
  poly(ctx, lit ? mixHex(P.glow, P.dark, 0.4) : P.glow, 1, -L * 0.75, 0, 0, 0, 0, hw);
  ADD(ctx); // the colours running along its edges
  line(ctx, L, 0, 0, -hw, RGB[0][0], 0.8 * s, 0.7); line(ctx, 0, hw, -L * 0.75, 0, RGB[2][0], 0.8 * s, 0.7); line(ctx, 0, -hw, -L * 0.75, 0, RGB[1][0], 0.7 * s, 0.55);
  ctx.restore();
  if (!lo) for (let c = 0; c < 3; c++) { const q = sp * 0.8 + (c * TAU) / 3, mx = x + Math.cos(q) * r * 1.5, my = y + Math.sin(q) * r * 0.6, f = Math.sin(q) > 0 ? 1 : 0.45; hot(ctx, mx, my, 2.2 * s, RGB[c][0], 0.85 * f); } // three coloured motes round it
  const gl = Math.pow(Math.abs(Math.sin(sp * 0.5)), 6); // the facet glint: a sharp star each half turn
  star(ctx, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * (1.2 + 1.8 * gl), '#ffffff', 0.35 + 0.6 * gl, sp * 0.3);
  hot(ctx, x, y, Math.max(1.4, r * 0.22), '#ffffff', 0.85);
  NRM(ctx);
}
function prismTrail(x, y, z, E, dt, s) {
  const q = busy();
  if (chance(dt * 30 * q)) { const c = RGB[randi(0, 2)]; embers(x, y, z, ['#ffffff', c[0], c[1]], 1, { size: rand(0.55, 0.9) * s, vz: rand(-8, 12) }); }
  lit(x, y, z, 2, 0.5, E.glow);
}

// ================================================================ the rocket's blast: orange-red billows, a rising smoke ring
const BILLOW = ['#ffae40', '#ff8c26', '#ff6a18', '#e84810', '#b82c0a', '#7a1a06'];
class RocketBlast {
  constructor(x, y, r, o = {}) {
    const R = r * R2PX, n = r >= 1.2 ? 9 : 7;
    Object.assign(this, { x, y, r, R, t: 0, dur: 1.7, add: false });
    this.lumps = Array.from({ length: n }, (_, i) => { // a cauliflower: big lumps low in the middle, smaller ones higher and further out, rising faster
      const d = i ? Math.sqrt(rand(0.15, 1)) : 0, h = i ? rand(0, 1) : 0.2;
      return { q: rand(TAU), d, h, s: (i ? 0.58 - d * 0.2 - h * 0.12 : 0.66) * rand(0.9, 1.1), v: i % 4, up: 0.5 + h * 1.1 + rand(0, 0.3), lag: i ? rand(0, 0.06) : 0 };
    }).sort((a, b) => a.h - b.h);
    const np = fxN(r >= 1.2 ? 12 : 9);
    this.puffs = Array.from({ length: np }, (_, i) => ({ q: (i / np) * TAU + rand(-0.12, 0.12), s: rand(0.8, 1.2), v: i % 4, rot: rand(TAU), vr: rand(0.6, 1.4) * (i % 2 ? 1 : -1) }));
    this.chunks = Array.from({ length: fxN(7) }, () => { const vz = rand(80, 160); return { q: rand(TAU), v: rand(0.6, 1.3) * r, vz, tl: (vz + Math.sqrt(vz * vz + 8400)) / 420, s: rand(1.3, 2.3), rot: rand(TAU), vr: rand(-14, 14) }; });
    for (let i = 0; i < fxN(14); i++) { // sparks: fast and flat-ish, falling (no vertical hairlines)
      const q = rand(TAU), v = rand(2.5, 6.5) * (0.7 + r * 0.25);
      spawn({ type: 'spark', x, y, z: rand(8, 18), vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(20, 90), g: 420, drag: 1.4, life: rand(0.22, 0.45), size: rand(1, 1.5), ramp: ['#ffe8a0', '#ffa030', '#e05010'], hot: '#fff0c8', len: 12, add: true });
    }
    embers(x, y, 18, ['#ffe07a', '#ffa030', '#e05010', '#601004'], fxN(8), { vx: rand(-1, 1), vy: rand(-1, 1), vz: rand(30, 70), life: rand(0.6, 1.1), fl: rand(14, 24) });
    if (G.world && G.world.map.isFloor(x, y)) addDecal(x, y, 'rgba(14,8,4,0.8)', r * 0.85, 'scorch', 0.85);
    if (o.shake !== false) camera.shake(Math.min(12, 2 + r * 3 * (o.shakeMul ?? 1)));
    if (o.sound !== false) sfx('explode', Math.min(1, 0.5 + r * 0.25));
  }
  update(dt) {
    const t0 = this.t; this.t += dt;
    if (t0 < 0.07 && this.t >= 0.07) for (let i = 0; i < fxN(8); i++) { // dust kicked out along the floor by the shock
      const q = rand(TAU), d = this.r * rand(0.5, 0.8);
      spawn({ type: 'puff', x: this.x + Math.cos(q) * d, y: this.y + Math.sin(q) * d, z: 3, vx: Math.cos(q) * 1.4, vy: Math.sin(q) * 1.4, vz: rand(4, 12), drag: 2.2, life: rand(0.7, 1.1), size: 4, size1: 10, ramp: ['#8a7864', '#6a5a4a', '#4e4438'], v: randi(0, 3), alpha: 0.42, rot: rand(TAU) });
    }
    if (this.t < 0.35) light(this.x, this.y, (2.4 + this.r * 1.8) * (1 - this.t / 0.35), 1.3, 24, '#ff8a3a');
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, R = this.R, x = isoX(this.x, this.y), y = isoY(this.x, this.y), K = fxK();
    const fb = Math.min(1, t / 0.55), fade = clamp(1 - (t - 0.5) / 0.3, 0, 1), rt = (t - 0.04) / 0.24;
    onFloor(ctx, this.x, this.y, this.r * 1.15, (c) => { // on the floor: a dark underlay, the fire's light, the shock ring inside the blast radius
      c.globalCompositeOperation = 'source-over'; floorGlow(c, x, y, R * 1.05, '#120604', 0.5 * clamp(1 - t / 0.9, 0, 1));
      c.globalCompositeOperation = 'lighter'; floorGlow(c, x, y, R * 1.1, '#ff5a14', 0.5 * clamp(1 - t / 0.5, 0, 1));
      if (rt > 0 && rt < 1) ring(c, x, y, R * (0.3 + 0.7 * easeOut3(rt)), '#ffb070', 0.6 * (1 - rt) * (1 - rt));
    });
    ctx.globalCompositeOperation = 'lighter';
    if (t < 0.034) { glow(ctx, x, y - 14, R * 0.75, '#c85a18', 0.45); hot(ctx, x, y - 14, 5, '#fff0cc', 0.8); } // the flash: two frames, never a white sheet
    const ks = clamp((t - 0.14) / 1.5, 0, 1), rr = R * (0.36 + 0.5 * easeOut(ks)), rz = 10 + R * 0.55 + R * 0.55 * easeOut(ks); // the smoke ring, born from the billows' top
    const ringPuff = (front) => {
      if (ks <= 0) return;
      ctx.globalCompositeOperation = 'source-over';
      const al = 0.9 * Math.min(1, ks * 5) * Math.min(1, (1 - ks) * 2.2);
      for (const p of this.puffs) {
        const sn = Math.sin(p.q); if ((sn > 0) !== front) continue;
        const px = x + Math.cos(p.q) * rr, py = y - rz + sn * rr * 0.42, sz = R * 0.2 * p.s * (0.85 + 0.5 * ks);
        ctx.save(); ctx.translate(px, py); ctx.rotate(p.rot + t * p.vr * 1.6); ctx.globalAlpha = al * (front ? 1 : 0.8);
        ctx.drawImage(puffSprite(ks < 0.25 ? '#34221a' : '#3a3230', p.v), -sz, -sz, sz * 2, sz * 2);
        ctx.globalAlpha = al * 0.55; ctx.drawImage(puffSprite('#9a8676', (p.v + 1) % 4), -sz * 0.6, -sz * 0.95, sz * 1.2, sz * 1.1); ctx.restore(); // the torus's lit top
        if (t < 0.6 && front) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, px, py + sz * 0.4, sz * 0.9, '#c04010', 0.3 * (1 - t / 0.6)); ctx.globalCompositeOperation = 'source-over'; } // lit from below
      }
    };
    ringPuff(false);
    if (fade > 0) { // the billows: soot rims behind, orange-red fire puffs cooling and shrinking into them
      const g = (L) => easeOut3(clamp((t - L.lag) / 0.16, 0, 1));
      const at = (L) => { const gg = g(L), d = L.d * R * 0.5 * (0.45 + 0.55 * gg + 0.25 * fb); return [x + Math.cos(L.q) * d, y - 8 - R * (0.18 + L.h * 0.42) * (0.5 + 0.5 * gg) - L.up * R * 0.3 * easeOut(fb) + Math.sin(L.q) * d * 0.35, R * L.s * (0.45 + 0.55 * gg) * (1 + 0.3 * fb)]; };
      ctx.globalCompositeOperation = 'source-over';
      for (const L of this.lumps) { const [lx, ly, sz] = at(L); ctx.globalAlpha = Math.min(0.9, 0.45 + fb * 0.9) * fade; ctx.drawImage(puffSprite('#2a0e06', L.v), lx - sz * 1.15 + 2, ly - sz * 1.15 + 2, sz * 2.3, sz * 2.3); }
      ctx.globalCompositeOperation = 'lighter';
      for (const L of this.lumps) {
        const [lx, ly, sz] = at(L), ci = Math.min(5, ((fb * 0.9 + L.d * 0.3) * 5.5) | 0), fs = sz * (0.82 - 0.4 * fb); // smaller than its soot: a dark rim round every billow
        ctx.globalAlpha = 0.46 * (1 - fb * 0.5) * fade * K; ctx.drawImage(puffSprite(BILLOW[ci], L.v), lx - fs, ly - fs, fs * 2, fs * 2);
      }
      hot(ctx, x, y - 10 - R * 0.3, R * 0.22 * (1 - fb), '#ffc060', 0.5 * (1 - fb)); // a heart, not a white sheet
    }
    ringPuff(true);
    ctx.globalCompositeOperation = 'source-over'; // debris on parabolas, each over its shadow, glowing while hot
    for (const c of this.chunks) {
      const tt = Math.min(t, c.tl), d = c.v * (1 - Math.exp(-tt * 2.6)), z = Math.max(0, 10 + c.vz * tt - 210 * tt * tt);
      const gx = this.x + Math.cos(c.q) * d, gy = this.y + Math.sin(c.q) * d, sx = isoX(gx, gy), sy = isoY(gx, gy), ca = clamp(1.6 - t, 0, 1);
      if (ca <= 0) continue;
      ctx.globalAlpha = 0.3 * ca; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(sx, sy, c.s * 1.4, c.s * 0.6, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(sx, sy - z); ctx.rotate(c.rot + c.vr * tt); ctx.globalAlpha = ca; ctx.fillStyle = '#1e1610'; ctx.fillRect(-c.s, -c.s * 0.7, c.s * 2, c.s * 1.4);
      if (t < 0.7) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * (1 - t / 0.7); ctx.fillStyle = '#ff7a20'; ctx.fillRect(-c.s * 0.5, -c.s * 0.35, c.s, c.s * 0.7); ctx.globalCompositeOperation = 'source-over'; }
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
const rocketBlast = { blast(x, y, r, el, fx, o) { if (o && o.lightFx) return false; addFx(new RocketBlast(x, y, r, o || {})); return true; } };

// ================================================================ bolts and sparks: a crackling head, a short forked trail
function boltDraw(ctx, x, y, a, s, E, t, ex, spark) {
  const pr = ex.pr, P = pal(E, isFoe(ex) || E.name === 'Physical'), K = fxK(), r = (spark ? 4.6 : 6.5) * s, lo = LO;
  bed(ctx, x, y, r * 1.8, P, 0.35);
  ADD(ctx); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const J = pr ? pr._mj || (pr._mj = { hold: 0, off: [], arcs: [] }) : { hold: 0, off: [], arcs: [] };
  if (pr && pr.t !== J.t) { J.t = pr.t; if (--J.hold <= 0) { J.hold = randi(2, 3); J.off = Array.from({ length: 8 }, () => rand(-1, 1)); J.arcs = Array.from({ length: spark ? 3 : 2 }, () => [rand(TAU), rand(0.9, 1.7)]); } }
  if (!pr) { J.off = Array.from({ length: 8 }, () => rand(-1, 1)); J.arcs = [[rand(TAU), 1.4], [rand(TAU), 1.2]]; }
  if (pr) { // the jagged trail through its path (a fork off it), thinning back, re-struck on frame holds
    const h = hist(pr, x, y, spark ? 6 : 7), n = h.length >> 1;
    if (n >= 3) {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const i0 = i ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1, dx = h[i0 * 2] - h[i1 * 2], dy = h[i0 * 2 + 1] - h[i1 * 2 + 1], L = Math.hypot(dx, dy) || 1, o = (J.off[i] || 0) * (i ? 1.5 + i * 0.9 : 0) * s;
        pts.push(h[i * 2] - (dy / L) * o, h[i * 2 + 1] + (dx / L) * o);
      }
      for (const [c, w, al] of lo ? [[P.glow, 1.6, 0.85]] : [[P.deep, 3.4, 0.5], [P.glow, 1.4, 0.85], [P.core, 0.5, 0.6]]) {
        ctx.strokeStyle = c;
        for (let i = 0; i < n - 1; i++) { ctx.globalAlpha = al * K * (1 - i / (n - 1)); ctx.lineWidth = Math.max(0.5, w * s * (1 - i / n)); ctx.beginPath(); ctx.moveTo(pts[i * 2], pts[i * 2 + 1]); ctx.lineTo(pts[i * 2 + 2], pts[i * 2 + 3]); ctx.stroke(); }
      }
      if (n >= 4 && J.off[7] > -0.3) { const fx = pts[4], fy = pts[5], q = Math.atan2(fy - y, fx - x) + J.off[6] * 0.9, ln = (6 + 4 * Math.abs(J.off[5])) * s; line(ctx, fx, fy, fx + Math.cos(q) * ln, fy + Math.sin(q) * ln, P.glow, 0.9 * s, 0.7 * K); }
    }
  }
  glow(ctx, x, y, r * 2.6, P.deep, lo ? 0.28 : 0.55);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); comet(ctx, r * 0.6, 0, r * 3, r * 0.9, P.glow, 0.8); ctx.restore();
  if (!lo) for (const [q, k] of J.arcs) { // crackles jumping off the head
    const p = jagPts(x, y, x + Math.cos(q) * r * k, y + Math.sin(q) * r * k * 0.8, 0.45, 2.5);
    ctx.strokeStyle = P.glow; ctx.globalAlpha = 0.5 * K; ctx.lineWidth = 2.2 * s; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke();
    ctx.strokeStyle = P.hi; ctx.globalAlpha = 0.85; ctx.lineWidth = 0.8 * s; ctx.stroke();
  }
  if (!lo) star(ctx, x, y, r * 1.5, P.glow, 0.4 + 0.25 * noise1(t * 17, 2), t * 2);
  hot(ctx, x, y, r * 0.6, P.hi, 0.75);
  hot(ctx, x, y, Math.max(1.2, 1.4 * s), '#ffffff', 1);
  NRM(ctx);
}
function boltTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, E.name === 'Physical');
  if (chance(dt * 18 * q)) { const a = rand(TAU), v = rand(0.6, 1.8); spawn({ type: 'spark', x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(-20, 30), g: 100, drag: 2, life: rand(0.1, 0.2), size: 0.7 * s, ramp: [P.core, P.glow, P.deep], hotV: 140, len: 6, add: true }); }
  lit(x, y, z, 1.8, 0.55, P.glow);
}

// ================================================================ goo: a wobbling, glossy ball dropping strings and drips
function blobDraw(ctx, x, y, a, s, E, t, ex, kind) {
  if (E.name === 'Poison' && kind !== 'blood') return rotDraw(ctx, x, y, a, s, E, t, ex);
  const pr = ex.pr, foe = isFoe(ex), slime = E.name === 'Acid' && !foe, P = kind === 'blood' ? BLOOD : slime ? SLIME : pal(E, foe), r = (slime ? 6 : 6.4) * s, sd = pid(pr), ink = mixHex(P.dark, '#000000', 0.7);
  // squash and stretch along its line of travel (1.35x along, 0.8x across, wobbling); squashed flat for a few frames when it bounces.
  // The Slime Lord's ball is a rounder drop (a fat round head, the tail drawn to a point) so it reads as a teardrop, not a pill
  const wb = Math.sin(t * 17 + sd * 3);
  let SA = slime ? 1.1 + 0.05 * wb : 1.32 + 0.07 * wb, SC = slime ? 0.95 - 0.04 * wb : 0.8 - 0.05 * wb;
  if (pr) {
    const B = pr._mb || (pr._mb = { a, t0: -9 });
    let d = Math.abs(a - B.a); if (d > Math.PI) d = TAU - d;
    if (d > 0.6) B.t0 = pr.t; B.a = a;
    const k = clamp(1 - (pr.t - B.t0) / 0.14, 0, 1); if (k > 0) { SA = SA * (1 - k) + 0.75 * k; SC = SC * (1 - k) + 1.2 * k; }
    shadow(ctx, x, y, pr.z, r * 0.95, 0.24);
    const h = hist(pr, x, y, 9);
    NRM(ctx);
    for (const [j, rr] of [[4, 0.36], [6, 0.27], [8, 0.2]]) if (h.length > j * 2 + 1) { // drops shed behind it, sagging as they fall
      const dx = h[j * 2], dy = h[j * 2 + 1] + (j - 2) * 1.6 * s + noise1(t * 3 + j, sd) * 1.5 * s, R = r * rr;
      ctx.globalAlpha = 0.9; ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(dx, dy + R * 0.25, R * 1.05, R * 1.3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = P.glow; ctx.beginPath(); ctx.ellipse(dx, dy, R * 0.9, R * 1.1, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.7; ctx.fillRect(dx - R * 0.45, dy - R * 0.6, Math.max(1, R * 0.4), Math.max(1, R * 0.4));
    }
  }
  if (foe) bed(ctx, x, y, r * 1.8, pal(E, true));
  ADD(ctx); if (!LO) glow(ctx, x, y, r * 2.2, P.deep, 0.45);
  const ca = Math.cos(a), sa = Math.sin(a), dn = [sa / SA, ca / SC]; // the screen's down, in its stretched frame
  const tear = (k, ox = 0, oy = 0) => { // a round front, a tail drawn out behind it to a point
    const R = r * k * (1 + 0.05 * noise1(t * 8, sd)), tl = R * (2 + 0.3 * noise1(t * 6, sd + 2)), wv = noise1(t * 9, sd + 4) * R * 0.3;
    ctx.beginPath(); ctx.moveTo(ox - tl, oy + wv);
    ctx.quadraticCurveTo(ox - R * 0.95, oy - R * 0.98 + wv * 0.4, ox, oy - R);
    ctx.arc(ox, oy, R, -Math.PI / 2, Math.PI / 2);
    ctx.quadraticCurveTo(ox - R * 0.95, oy + R * 0.98 + wv * 0.4, ox - tl, oy + wv); ctx.closePath();
  };
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(SA, SC);
  NRM(ctx);
  tear(1.02, dn[0] * 1.6 * s, dn[1] * 1.6 * s); ctx.globalAlpha = 0.85; ctx.fillStyle = ink; ctx.fill(); // a dark lip under it only (no ring round it)
  tear(1); ctx.globalAlpha = 1; ctx.fillStyle = P.dark; ctx.fill(); // the darker underside
  ctx.save(); tear(1); ctx.clip();
  tear(0.96, -dn[0] * r * 0.42, -dn[1] * r * 0.42); ctx.fillStyle = P.glow; ctx.fill(); // the lit upper body
  tear(0.55, r * 0.15 - dn[0] * r * 0.62, -dn[1] * r * 0.62); ctx.globalAlpha = 0.55; ctx.fillStyle = P.hi; ctx.fill();
  ctx.restore(); ctx.restore();
  const dc = (t * 1.9 + sd) % 1, dl = r * (0.2 + 1.1 * dc * dc), dy0 = y + r * 0.55 * SC; // a drop swelling under it, stretching, letting go
  NRM(ctx); ctx.globalAlpha = 0.9 * (dc < 0.9 ? 1 : (1 - dc) * 10);
  ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(x - 1.4 * s, dy0); ctx.quadraticCurveTo(x, dy0 + dl * 0.6, x - 1.2 * s, dy0 + dl); ctx.arc(x, dy0 + dl, 1.6 * s, Math.PI, 0, true); ctx.quadraticCurveTo(x, dy0 + dl * 0.6, x + 1.4 * s, dy0); ctx.fill();
  ctx.fillStyle = P.glow; ctx.beginPath(); ctx.arc(x, dy0 + dl, 1 * s, 0, TAU); ctx.fill();
  ADD(ctx);
  hot(ctx, x, y, r * 0.7, P.glow, LO ? 0.18 : 0.3); // lit from inside
  if (!LO) for (let i = 0; i < 2; i++) { const q = t * (3 + i) + i * 2.5 + sd; hot(ctx, x + Math.cos(q) * r * 0.4, y + Math.sin(q) * r * 0.3, 1.1 * s, P.core, 0.5); } // bubbles
  NRM(ctx); // the specular: a crisp dot on its upper front, a small second one
  const lx = r * 0.42, sp = (u, v) => [x + u * SA * ca - v * SC * sa, y + u * SA * sa + v * SC * ca], up = r * 0.5, [hx, hy] = sp(lx - dn[0] * up, -dn[1] * up);
  ctx.globalAlpha = 0.95; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(hx, hy, r * 0.2, r * 0.13, a, 0, TAU); ctx.fill();
  const [gx, gy] = sp(lx * 0.2 - dn[0] * up * 1.1, -dn[1] * up * 1.1); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(gx, gy, r * 0.08, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}
// ================================================================ rot: a murky lump of bile, not a sweet
// An irregular lumpy outline that wobbles on its own noise (no clean ellipse), olive going to bile on the lit top, a dark
// rotten core showing through, a few pale pustules, a soft dull sheen (no white), a string of drips sagging behind it and
// a couple of flies buzzing round it on erratic loops.
const ROT = { ink: '#0e1206', dark: '#323a0c', body: '#5e6a16', bile: '#8a9a20', pus: '#b8be48', hi: '#cdd27a', core: '#161a04', glow: '#56660c', drip: '#6e7c18' };
function lump(ctx, x, y, R, sa, sc, a, t, sd, n = 9) { // a wobbling lumpy outline, stretched sa along its flight, sc across
  const ca = Math.cos(a), si = Math.sin(a), pt = (q, rr) => { const lx = Math.cos(q) * rr * sa * (Math.cos(q) < 0 ? 1.25 : 1), ly = Math.sin(q) * rr * sc; return [x + lx * ca - ly * si, y + lx * si + ly * ca]; };
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const [px, py] = pt((i / n) * TAU, R * (1 + 0.2 * noise1(t * 5 + (i % n) * 1.9, sd) + 0.08 * noise1(t * 13 + (i % n) * 3.7, sd + 7)));
    if (!i) ctx.moveTo(px, py);
    else { const [mx, my] = pt(((i - 0.5) / n) * TAU, R * (1.04 + 0.22 * noise1(t * 5 + i * 1.9 - 0.95, sd + 3))); ctx.quadraticCurveTo(mx, my, px, py); }
  }
  ctx.closePath();
}
function rotDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, foe = isFoe(ex), sd = pid(pr), r = 6.4 * s, wb = Math.sin(t * 11 + sd * 3) * 0.06, SA = 1.18 + wb, SC = 0.9 - wb;
  if (pr) {
    shadow(ctx, x, y, pr.z, r * 1.05, 0.26);
    const h = hist(pr, x, y, 12);
    NRM(ctx);
    for (const [j, rr] of [[3, 0.42], [5, 0.33], [7, 0.27], [10, 0.2]]) if (h.length > j * 2 + 1) { // drips hanging off its path, sagging as they fall
      const dx = h[j * 2] + noise1(t * 4 + j, sd + 1) * 1.2 * s, dy = h[j * 2 + 1] + (j - 2) * 1.8 * s, R = r * rr;
      ctx.globalAlpha = 0.85; ctx.fillStyle = ROT.ink; ctx.beginPath(); ctx.ellipse(dx, dy + R * 0.3, R * 1.05, R * 1.4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = j < 7 ? ROT.body : ROT.dark; ctx.beginPath(); ctx.ellipse(dx, dy, R * 0.85, R * 1.15, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.fillStyle = ROT.pus; ctx.fillRect(Math.round(dx - R * 0.4), Math.round(dy - R * 0.5), 1, 1);
    }
  }
  if (foe) bed(ctx, x, y, r * 1.8, pal(E, true));
  ADD(ctx); if (!LO) glow(ctx, x, y, r * 2.1, ROT.glow, 0.28); // a sickly breath round it, so it reads on a dark floor
  NRM(ctx);
  lump(ctx, x + 0.6 * s, y + 1.4 * s, r * 1.08, SA, SC, a, t, sd); ctx.globalAlpha = 0.9; ctx.fillStyle = ROT.ink; ctx.fill(); // a dark lip under it
  lump(ctx, x, y, r, SA, SC, a, t, sd); ctx.globalAlpha = 1; ctx.fillStyle = ROT.dark; ctx.fill();
  ctx.save(); ctx.clip();
  lump(ctx, x - 0.4 * s, y - r * 0.32, r * 0.86, SA, SC, a, t * 1.1, sd + 11, 7); ctx.fillStyle = ROT.body; ctx.fill(); // the lit upper body
  lump(ctx, x - 0.8 * s, y - r * 0.55, r * 0.5, SA, SC, a, t * 1.3, sd + 17, 6); ctx.globalAlpha = 0.85; ctx.fillStyle = ROT.bile; ctx.fill(); // bile where the light falls
  const cx = x - Math.cos(a) * r * 0.25 + noise1(t * 3, sd + 5) * r * 0.15, cy = y + r * 0.2; // the rotten core showing through
  lump(ctx, cx, cy, r * 0.42, 1, 0.8, a, t * 0.8, sd + 23, 6); ctx.globalAlpha = 0.8; ctx.fillStyle = ROT.core; ctx.fill();
  ctx.restore();
  for (let i = 0; i < 3; i++) { // pustules swelling and going down on their own beats
    const q = sd * 3 + i * 2.3, d = r * (0.35 + 0.2 * i) * 0.8, px = x + Math.cos(q) * d * SA, py = y + Math.sin(q) * d * SC * 0.8 - r * 0.1, pr2 = s * (0.9 + 0.5 * Math.max(0, Math.sin(t * (3 + i) + q)));
    ctx.globalAlpha = 0.8; ctx.fillStyle = ROT.ink; ctx.beginPath(); ctx.arc(px, py + 0.5, pr2 + 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = ROT.pus; ctx.beginPath(); ctx.arc(px, py, pr2, 0, TAU); ctx.fill();
  }
  const hx = x + Math.cos(a) * r * 0.2 - r * 0.15, hy = y - r * 0.5; // a soft dull sheen: a smear, not a white dot
  ctx.globalAlpha = 0.45; ctx.fillStyle = ROT.hi; ctx.beginPath(); ctx.ellipse(hx, hy, r * 0.34, r * 0.14, -0.3, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(hx + r * 0.45, hy + r * 0.08, r * 0.08, 0, TAU); ctx.fill();
  const dc = (t * 1.7 + sd) % 1, dl = r * (0.25 + 1.2 * dc * dc), dy0 = y + r * 0.75; // a drop of rot swelling under it, letting go
  ctx.globalAlpha = 0.9 * (dc < 0.9 ? 1 : (1 - dc) * 10);
  ctx.fillStyle = ROT.ink; ctx.beginPath(); ctx.moveTo(x - 1.6 * s, dy0); ctx.quadraticCurveTo(x, dy0 + dl * 0.6, x - 1.3 * s, dy0 + dl); ctx.arc(x, dy0 + dl, 1.8 * s, Math.PI, 0, true); ctx.quadraticCurveTo(x, dy0 + dl * 0.6, x + 1.6 * s, dy0); ctx.fill();
  ctx.fillStyle = ROT.body; ctx.beginPath(); ctx.arc(x, dy0 + dl, 1.1 * s, 0, TAU); ctx.fill();
  if (!LO) for (let i = 0; i < 2; i++) { // flies: black specks on erratic loops round it, a pale flicker of wing
    const u = t * (7 + i * 2.3) + sd * 5 + i * 3, fx = x + (Math.cos(u) * 1.7 + noise1(t * 9 + i * 4, sd + 31) * 0.8) * r, fy = y - r * 0.4 + (Math.sin(u * 1.3) * 0.9 + noise1(t * 8 + i * 4, sd + 37) * 0.6) * r;
    ctx.globalAlpha = 1; ctx.fillStyle = '#060604'; ctx.fillRect(Math.round(fx) - 1, Math.round(fy), 2, 2);
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 90 + i); ctx.fillStyle = '#d8dcc8'; ctx.fillRect(Math.round(fx) - (((t * 60) | 0) % 2 ? 1 : 0), Math.round(fy) - 1, 1, 1);
  }
  ctx.globalAlpha = 1;
}
const SLIME = { core: '#e4f6ff', glow: '#4a9cff', dark: '#0c2490', deep: '#123aa8', hi: '#b8e2ff', bed: '#040a24' }; // the Slime Lord's blue
const ROTS = { dark: ROT.dark, glow: ROT.body, gloss: ROT.hi, ga: 0.4 }; // a rot splat: olive, a dull sheen
const BLOOD = { core: '#ffb0a0', glow: '#c01010', dark: '#4a0000', deep: '#5a0404', hi: '#ff6050', bed: '#1a0000' };
/** a drop falling off goo: a splash ring where it lands */
function drip(x, y, z, col, s = 1, o = {}) {
  spawn({ type: 'dot', x: x + rand(-0.05, 0.05), y: y + rand(-0.05, 0.05), z: z - 2, vz: rand(-30, -5), g: 320, life: 1.2, size: rand(1.5, 2.3) * s, color: col, ...o,
    upd: (p) => { if (p.z > 0 || p.vz > 0) return true; spawn({ type: 'pop', x: p.x, y: p.y, z: 0, life: rand(0.25, 0.4), size: 1, size1: rand(3, 5), ramp: [col], w: 1.2, alpha: 0.75 }); return false; } });
}
function blobTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, false);
  if (E.name === 'Poison') { if (chance(dt * 16 * q)) drip(x, y, z, ROT.drip, s * 1.1); if (chance(dt * 4 * q)) spawn({ type: 'puff', x, y, z: z - 2, vz: rand(-4, 4), drag: 2, life: rand(0.4, 0.6), size: 2, size1: 5, ramp: ['#3e4614', '#262a0c'], v: randi(0, 3), alpha: 0.3, rot: rand(TAU) }); return; }
  if (chance(dt * 14 * q)) drip(x, y, z, E.name === 'Physical' ? '#a00808' : P.glow, s);
  if (chance(dt * 10 * q)) spawn({ type: 'ember', x, y, z, vz: rand(-6, 10), drag: 2, life: rand(0.2, 0.35), size: rand(0.5, 0.8) * s, ramp: [P.core, P.glow], add: true, seed: rand(9) });
}
/** goo bursting on what it hit: a lumpy splat on the floor (dark rim, lit body, a gloss), satellite drops, a crown */
class GooSplat {
  constructor(x, y, P, s = 1) {
    Object.assign(this, { x, y, P, s, t: 0, dur: rand(1.4, 1.9), add: false, ink: mixHex(P.dark, '#000000', 0.6) });
    this.lobes = Array.from({ length: 11 }, () => rand(0.6, 1.25));
    this.sats = Array.from({ length: 5 }, () => [rand(TAU), rand(1.4, 2.1), rand(0.14, 0.28)]);
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, g = easeOut3(Math.min(1, this.t / 0.09)), fa = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45, R = 8.5 * this.s * g, x = isoX(this.x, this.y), y = isoY(this.x, this.y), P = this.P;
    const blob = (sc, ox, oy) => { ctx.beginPath(); for (let i = 0; i <= 11; i++) { const q = (i / 11) * TAU, rr = R * sc * this.lobes[i % 11]; ctx.lineTo(x + ox + Math.cos(q) * rr, y + oy + Math.sin(q) * rr * ISO); } ctx.closePath(); };
    ctx.globalCompositeOperation = 'source-over';
    blob(1.18, 0, 0.5); ctx.globalAlpha = 0.75 * fa; ctx.fillStyle = this.ink; ctx.fill();
    blob(1, 0, 0); ctx.globalAlpha = 0.85 * fa; ctx.fillStyle = P.dark; ctx.fill();
    blob(0.72, -0.8, -0.6); ctx.globalAlpha = 0.8 * fa; ctx.fillStyle = P.glow; ctx.fill();
    for (const [q, d, rr] of this.sats) { // drops thrown out round it
      const sx = x + Math.cos(q) * R * d, sy = y + Math.sin(q) * R * d * ISO, sr = R * rr;
      ctx.globalAlpha = 0.8 * fa; ctx.fillStyle = this.ink; ctx.beginPath(); ctx.ellipse(sx, sy + 0.4, sr * 1.3, sr * 0.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = P.glow; ctx.beginPath(); ctx.ellipse(sx, sy, sr, sr * 0.6, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = (P.ga ?? 0.7) * fa; ctx.fillStyle = P.gloss || '#ffffff'; ctx.beginPath(); ctx.ellipse(x - R * 0.3, y - R * 0.18, R * 0.22, R * 0.08, -0.2, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ================================================================ rockets: a flame jet, a smoke contrail; bombs: a fuse spark
function rocketDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, K = fxK(), L = 8 * s, sd = pid(pr);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (Math.cos(a) < 0) ctx.scale(1, -1);
  ADD(ctx);
  glow(ctx, -L - 2 * s, 0, 10 * s, deep('#ff7a10', 0.4), 0.6);
  const T = ctx.getTransform();
  for (let i = 0; i < 3; i++) { // the jet: flame tongues pointing back, flickering on their own beats
    const len = (i === 1 ? 13 : 9) * s * (0.75 + 0.35 * noise1(t * 14 + i * 2.3, sd)), w = (i === 1 ? 5.2 : 3.8) * s;
    ctx.setTransform(T); ctx.translate(-L, (i - 1) * 0.9 * s); ctx.rotate(-Math.PI / 2 + (i - 1) * 0.16);
    ctx.globalAlpha = 0.9 * K; ctx.drawImage(tongueSprite(FIRE[i === 1 ? 1 : 3], i), -w / 2, -len, w, len);
  }
  ctx.setTransform(T);
  hot(ctx, -L - 0.5 * s, 0, 3.4 * s, '#fff0c0', 0.95);
  NRM(ctx);
  poly(ctx, '#3e4048', 1, -L, -2.6 * s, -L - 2.8 * s, -5.6 * s, -L * 0.45, -2.6 * s); // fins
  poly(ctx, '#2a2c32', 1, -L, 2.6 * s, -L - 2.8 * s, 5.6 * s, -L * 0.45, 2.6 * s);
  poly(ctx, '#0c0c10', 1, -L - 0.5 * s, -3.1 * s, L * 0.62, -3.1 * s, L * 1.35, 0, L * 0.62, 3.1 * s, -L - 0.5 * s, 3.1 * s); // the outline
  poly(ctx, '#80848e', 1, -L, -2.5 * s, L * 0.6, -2.5 * s, L * 0.6, 2.5 * s, -L, 2.5 * s); // the body, lit from above
  poly(ctx, '#c4c8d0', 1, -L, -2.5 * s, L * 0.6, -2.5 * s, L * 0.6, -1 * s, -L, -1 * s);
  poly(ctx, '#4c5058', 1, -L, 1.2 * s, L * 0.6, 1.2 * s, L * 0.6, 2.5 * s, -L, 2.5 * s);
  poly(ctx, '#b82818', 1, L * 0.6, -2.5 * s, L * 1.25, 0, L * 0.6, 2.5 * s); // the nose
  poly(ctx, '#f06040', 1, L * 0.6, -2.5 * s, L * 1.25, 0, L * 0.6, -0.6 * s);
  poly(ctx, '#e8c040', 1, -L * 0.1, -2.5 * s, L * 0.12, -2.5 * s, L * 0.12, 2.5 * s, -L * 0.1, 2.5 * s); // a hazard band
  ctx.restore();
}
function rocketTrail(x, y, z, E, dt, s) {
  const q = busy();
  if (chance(dt * 36 * q)) spawn({ type: 'puff', x: x + rand(-0.03, 0.03), y: y + rand(-0.03, 0.03), z: z + rand(-1, 1), vz: rand(3, 10), drag: 2.5, life: rand(0.45, 0.8), size: rand(2, 3) * s, size1: rand(6, 9) * s, ramp: ['#c8c0b8', '#8a8480', '#565250'], v: randi(0, 3), alpha: 0.32, rot: rand(TAU) });
  if (chance(dt * 26 * q)) embers(x, y, z, ['#fff0c0', FIRE[2], FIRE[4]], 1, { life: rand(0.12, 0.25), vz: rand(-10, 20) });
  lit(x, y, z, 2.2, 0.7, FIRE[2]);
}
function bombDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, K = fxK(), r = 5.4 * s, sp = t * 7 + pid(pr), fx = x + Math.cos(sp - 1.9) * r * 1.5, fy = y + Math.sin(sp - 1.9) * r * 1.5;
  NRM(ctx); ctx.lineCap = 'round';
  ctx.globalAlpha = 1; ctx.fillStyle = '#060608'; ctx.beginPath(); ctx.arc(x, y, r + 1, 0, TAU); ctx.fill();
  ctx.fillStyle = '#26262c'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#141418'; ctx.beginPath(); ctx.arc(x + r * 0.22, y + r * 0.26, r * 0.78, 0, TAU); ctx.fill(); // its shaded side
  ctx.fillStyle = '#6a6a78'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.38, r * 0.34, r * 0.22, -0.6, 0, TAU); ctx.fill(); // iron sheen
  ctx.fillStyle = '#d0d0dc'; ctx.beginPath(); ctx.arc(x - r * 0.42, y - r * 0.44, r * 0.1, 0, TAU); ctx.fill();
  const cx = x + Math.cos(sp - 1.9) * r * 0.95, cy = y + Math.sin(sp - 1.9) * r * 0.95; // the cap and the burning fuse
  ctx.fillStyle = '#4c4c56'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.32, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#a88a58'; ctx.lineWidth = 1.1 * s; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(sp - 1.2) * r * 0.5, cy + Math.sin(sp - 1.2) * r * 0.5, fx, fy); ctx.stroke();
  ADD(ctx);
  const f = 0.7 + 0.3 * noise1(t * 23, pid(pr));
  glow(ctx, fx, fy, 7 * s, deep('#ff8020', 0.35), 0.7 * f);
  star(ctx, fx, fy, 6 * s * f, '#ffc050', 0.9, t * 19);
  hot(ctx, fx, fy, 2 * s, '#fff4d0', 1);
  NRM(ctx);
}
function bombTrail(x, y, z, E, dt, s) {
  const q = busy();
  if (chance(dt * 34 * q)) { const a = rand(TAU), v = rand(0.4, 1.4); spawn({ type: 'spark', x, y, z: z + 8 * s, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(30, 80), g: 300, drag: 1.5, life: rand(0.16, 0.3), size: 0.7, ramp: ['#fff0c0', '#ffb040', '#ff6010'], hotV: 120, len: 5, add: true }); }
  if (chance(dt * 8 * q)) spawn({ type: 'puff', x, y, z: z + 8 * s, vz: rand(8, 18), drag: 1, life: rand(0.35, 0.55), size: 1.2 * s, size1: 3.5 * s, ramp: ['#9a948e', '#5a5652'], v: randi(0, 3), alpha: 0.28 });
}

// ================================================================ ice: a faceted shard on a frost trail
function shardDraw(ctx, x, y, a, s, E, t, ex, kind) {
  const pr = ex.pr, foe = isFoe(ex), cold = E.name === 'Cold', tooth = kind === 'tooth', P = pal(E, foe), K = fxK(), L = 8.5 * s;
  const C = tooth ? ['#fffaf0', '#e6dac2', '#a8987a', '#2a2018'] : cold ? ICE : [mixHex(P.core, '#ffffff', 0.4), P.hi, P.glow, mixHex(P.dark, '#000000', 0.5)];
  if (foe) bed(ctx, x, y, L * 1.3, P);
  ADD(ctx);
  if (pr && !tooth) { const h = hist(pr, x, y, 5); tail(ctx, h, 2.6 * s, deep(C[2], 0.3), 0.5 * K); tail(ctx, h, 1 * s, C[1], 0.45 * K, 3); }
  if (!tooth && !LO) glow(ctx, x, y, 11 * s, deep(C[2], 0.35), 0.45);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (Math.cos(a) < 0) ctx.scale(1, -1);
  NRM(ctx);
  poly(ctx, C[3], 0.95, L * 1.2, 0, L * 0.1, -3.7 * s, -L * 0.8, -1.8 * s, -L * 1.12, 0.2 * s, -L * 0.7, 2.2 * s, L * 0.12, 3.8 * s); // the dark edge
  poly(ctx, C[0], 1, L * 1.1, -0.1 * s, L * 0.1, -3 * s, -L * 0.75, -1.3 * s, -L, 0.1 * s, L * 0.05, 0.4 * s); // the lit facet
  poly(ctx, C[2], 1, L * 1.1, 0.1 * s, L * 0.05, 0.4 * s, -L, 0.2 * s, -L * 0.65, 1.7 * s, L * 0.12, 3.1 * s); // the deep one
  poly(ctx, C[1], 1, L * 1.1, 0, L * 0.1, -3 * s, L * 0.05, 0.4 * s); // a mid facet at the shoulder
  if (!tooth) {
    poly(ctx, C[1], 0.95, -L * 0.25, -1 * s, -L * 0.7, -3.8 * s, -L * 0.48, -0.7 * s); // a splinter crystal
    line(ctx, L * 1.02, 0, -L * 0.85, 0.15 * s, '#ffffff', 0.6 * s, 0.85);
    if ((t * 3 + pid(pr)) % 1 < 0.22) { ADD(ctx); star(ctx, L, -0.3 * s, 6 * s, C[0], 0.85, 0.3); } // a glint runs to its tip
  }
  ctx.restore();
}
function frost(x, y, z, s) {
  spawn({ type: 'flake', x: x + rand(-0.06, 0.06), y: y + rand(-0.06, 0.06), z: z + rand(-3, 3), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-12, 6), g: 18, drag: 2, life: rand(0.4, 0.7), size: rand(0.8, 1.3) * s, long: 1.7, rot: rand(TAU), vr: rand(-10, 10), ramp: ICE.slice(0, 3) });
}
function shardTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, false);
  if (E.name === 'Cold') {
    if (chance(dt * 16 * q)) frost(x, y, z, s);
    if (chance(dt * 9 * q)) spawn({ type: 'puff', x, y, z, vz: rand(-4, 6), drag: 1, life: rand(0.3, 0.45), size: 2 * s, size1: 5 * s, ramp: ['#d8f0ff', '#9ccaf0', '#6a9cd0'], v: randi(0, 3), alpha: 0.2, add: true });
  } else if (E.name !== 'Physical' && chance(dt * 18 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.5, 0.9) * s });
}

// ================================================================ the ghost skull and the wisp: a wispy tail
function ghostTail(ctx, x, y, a, s, t, pr, P, r) {
  const h = [], ca = Math.cos(a), sa = Math.sin(a), sd = pid(pr);
  if (pr) { // its path, wavering side to side more the further back
    const p = hist(pr, x, y, 8), n = p.length >> 1;
    for (let i = 0; i < n; i++) {
      const i0 = i ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1, dx = p[i0 * 2] - p[i1 * 2], dy = p[i0 * 2 + 1] - p[i1 * 2 + 1], L = Math.hypot(dx, dy) || 1, w = Math.sin(t * 11 - i * 0.9 + sd) * i * 0.55 * s;
      h.push(p[i * 2] - (dy / L) * w, p[i * 2 + 1] + (dx / L) * w);
    }
  } else for (let i = 0; i < 6; i++) { const w = Math.sin(t * 12 - i) * i * 0.6 * s; h.push(x - ca * i * 4 * s - sa * w, y - sa * i * 4 * s + ca * w); }
  const K = fxK(); ADD(ctx);
  tail(ctx, h, r * 0.95, P.deep, 0.55 * K); tail(ctx, h, r * 0.5, P.glow, 0.42 * K, 6); tail(ctx, h, r * 0.2, P.core, 0.38 * K, 4);
}
function skullDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex) || E.name === 'Physical'), sd = pid(pr), r = 5.2 * s, lo = LO;
  y += Math.sin(t * 9 + sd) * 1.4 * s; // it bobs as it flies
  if (pr) shadow(ctx, x, y, pr.z, r * 0.9, 0.18);
  bed(ctx, x, y, r * 2.2, P, 0.45);
  ghostTail(ctx, x, y, a, s, t, pr, P, r);
  glow(ctx, x, y, r * 2.8, P.deep, lo ? 0.28 : 0.55);
  ctx.save(); ctx.translate(x, y); if (Math.cos(a) < 0) ctx.scale(-1, 1);
  ctx.rotate(clamp(Math.sin(a), -1, 1) * 0.3 * (Math.cos(a) < 0 ? -1 : 1));
  NRM(ctx);
  const sk = (k) => { ctx.beginPath(); ctx.ellipse(-0.05 * r, -0.25 * r, r * k, r * 0.92 * k, 0, 0, TAU); ctx.moveTo(-0.38 * r * k, 0.4 * r); ctx.lineTo(0.78 * r * k, 0.4 * r); ctx.lineTo(0.62 * r * k, 1.05 * r * k); ctx.lineTo(-0.22 * r * k, 1.05 * r * k); ctx.closePath(); };
  ctx.globalAlpha = 0.95; ctx.fillStyle = '#12061a'; sk(1.16); ctx.fill(); // the dark rim
  ctx.fillStyle = '#e8e0d0'; sk(1); ctx.fill();
  if (!lo) { ctx.save(); sk(1); ctx.clip(); ctx.fillStyle = '#9a8c84'; ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.ellipse(-0.45 * r, 0.45 * r, r * 0.95, r * 0.75, 0, 0, TAU); ctx.fill(); ctx.restore(); } // shaded underside
  ctx.globalAlpha = 1; ctx.fillStyle = '#16081e'; // sockets, nose, the grin
  ctx.beginPath(); ctx.ellipse(0.4 * r, -0.12 * r, 0.27 * r, 0.31 * r, 0.2, 0, TAU); ctx.ellipse(-0.12 * r, -0.12 * r, 0.21 * r, 0.29 * r, -0.1, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0.58 * r, 0.18 * r); ctx.lineTo(0.48 * r, 0.42 * r); ctx.lineTo(0.7 * r, 0.42 * r); ctx.fill();
  ctx.fillRect(-0.12 * r, 0.66 * r, 0.75 * r, 0.12 * r);
  for (let i = 0; i < 4; i++) ctx.fillRect((-0.05 + i * 0.2) * r, 0.56 * r, 0.06 * r, 0.42 * r);
  ADD(ctx); // eyes burning in the sockets
  const f = 0.8 + 0.2 * noise1(t * 12, sd);
  hot(ctx, 0.42 * r, -0.1 * r, r * 0.42 * f, P.glow, 0.9); hot(ctx, -0.12 * r, -0.1 * r, r * 0.32 * f, P.glow, 0.75);
  hot(ctx, 0.42 * r, -0.1 * r, r * 0.14, P.core, 1);
  ctx.restore(); NRM(ctx);
}
function spiritDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex) || E.name === 'Physical'), sd = pid(pr), r = 5 * s, ca = Math.cos(a), sa = Math.sin(a);
  y += Math.sin(t * 7 + sd) * 1.6 * s;
  bed(ctx, x, y, r * 2, P, 0.35);
  ghostTail(ctx, x, y, a, s, t, pr, P, r * 1.1);
  glow(ctx, x, y, r * 2.6, P.deep, 0.55);
  NRM(ctx); ctx.globalAlpha = 0.7; ctx.fillStyle = P.hi; ctx.beginPath(); ctx.ellipse(x, y, r * 0.95, r * 0.88, 0, 0, TAU); ctx.fill(); // a head of glowing mist
  ADD(ctx); hot(ctx, x, y, r * 1.3, P.glow, 0.55); hot(ctx, x + ca * r * 0.2, y + sa * r * 0.2 - r * 0.2, r * 0.7, P.core, 0.7);
  NRM(ctx); // a face: two dark eyes and a small mouth, looking where it flies
  const ex0 = x + ca * r * 0.3, ey = y - r * 0.12 + sa * r * 0.12;
  ctx.globalAlpha = 0.85; ctx.fillStyle = mixHex(P.dark, '#000000', 0.5);
  ctx.beginPath(); ctx.ellipse(ex0 - r * 0.32, ey, r * 0.17, r * 0.26, 0, 0, TAU); ctx.ellipse(ex0 + r * 0.32, ey, r * 0.17, r * 0.26, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.ellipse(ex0, ey + r * 0.45, r * 0.12, r * 0.16, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}
function ghostTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, E.name === 'Physical');
  if (chance(dt * 12 * q)) spawn({ type: 'puff', x: x + rand(-0.05, 0.05), y: y + rand(-0.05, 0.05), z, vz: rand(4, 14), drag: 1.5, life: rand(0.3, 0.5), size: 2.5 * s, size1: 5 * s, ramp: [P.glow, P.deep], v: randi(0, 3), alpha: 0.28, add: true });
  if (chance(dt * 14 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { vz: rand(5, 20), size: rand(0.5, 0.9) * s });
}

// ================================================================ crows, feathers, moths
/** one crow as the eye reads a bird in flight: a near-black silhouette (normal blend, darker than any floor), wings in
 *  three poses (up: a V; glide: level; down: drooping), a thin violet rim on its top edge, one glowing violet eye.
 *  Beats (right wing, px at w 1, y up negative): [wrist x, wrist y, tip x, tip y] */
const FLAP = [[2.2, -2.4, 5, -4.6], [2.7, -1.8, 5.8, -2.2], [2.9, -1.3, 5.9, -0.3], [2.7, -1.8, 5.8, -2.2]]; // up, glide, down, glide
const CROW = '#140c18';
function crow(ctx, x, y, a, w, pose, rim, eye, eyeG) {
  const [wx, wy, tx, ty] = FLAP[pose], f = Math.cos(a) < 0 ? -1 : 1, tilt = clamp(Math.sin(a), -1, 1) * 0.3 * f;
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(tilt); ctx.scale(f * w, w);
  NRM(ctx); ctx.globalAlpha = 1; ctx.fillStyle = CROW;
  ctx.beginPath(); // both wings in one shape: thick at the shoulders, ragged primaries at the tips
  ctx.moveTo(-tx, ty - 0.3); ctx.lineTo(-wx, wy - 0.8); ctx.lineTo(-0.8, -1.6); ctx.lineTo(1, -1.6); ctx.lineTo(wx, wy - 0.8); ctx.lineTo(tx, ty - 0.3);
  ctx.lineTo(tx - 0.3, ty + 1); ctx.lineTo(tx - 1.1, ty + 0.9); ctx.lineTo(tx - 1.5, ty + 2); ctx.lineTo(wx + 0.1, wy + 3.1); ctx.lineTo(1, 1.6); ctx.lineTo(-0.9, 1.6);
  ctx.lineTo(-wx - 0.1, wy + 3.1); ctx.lineTo(-tx + 1.5, ty + 2); ctx.lineTo(-tx + 1.1, ty + 0.9); ctx.lineTo(-tx + 0.3, ty + 1); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0.2, 0.4, 2.6, 1.8, 0, 0, TAU); ctx.fill(); // the body, the head, the tail fan
  ctx.beginPath(); ctx.arc(2.3, -0.4, 1.05, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-1.5, -0.2); ctx.lineTo(-3.9, -1.1); ctx.lineTo(-3.4, 0.2); ctx.lineTo(-3.9, 1.2); ctx.closePath(); ctx.fill();
  poly(ctx, '#2e2430', 1, 3.2, -0.75, 4.4, -0.3, 3.2, 0.15); // the beak
  ctx.strokeStyle = rim; ctx.globalAlpha = 0.75; ctx.lineWidth = 0.6 / w; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; // the rim: a hairline on the wings' leading edge (not the tips) and the head
  ctx.beginPath(); ctx.moveTo(-(wx + tx) / 2, (wy + ty) / 2 - 0.6); ctx.lineTo(-wx, wy - 0.8); ctx.lineTo(-0.8, -1.6); ctx.lineTo(1, -1.6); ctx.lineTo(wx, wy - 0.8); ctx.lineTo((wx + tx) / 2, (wy + ty) / 2 - 0.6); ctx.stroke();
  ctx.beginPath(); ctx.arc(2.3, -0.4, 1.05, -2.6, -0.4); ctx.stroke();
  ctx.restore();
  const lx = 2.5 * f * w, ly = -0.6 * w, X = Math.round(x), Y = Math.round(y);
  const ex = Math.round(X + lx * Math.cos(tilt) - ly * Math.sin(tilt)), ey = Math.round(Y + lx * Math.sin(tilt) + ly * Math.cos(tilt));
  ADD(ctx); glow(ctx, ex + 0.5, ey + 0.5, 2.4, eyeG, 0.6); // the eye: one lit pixel with a small glow round it
  ctx.globalAlpha = 1; ctx.fillStyle = eye; ctx.fillRect(ex, ey, 1, 1);
  NRM(ctx); ctx.globalAlpha = 1;
}
/** a short feather trail: two small dark vanes falling off behind a bird, flickering on its beat */
function quills(ctx, x, y, dx, dy, w, t, ph) {
  NRM(ctx); ctx.fillStyle = '#20142a';
  for (let i = 1; i <= 2; i++) {
    const d = (4 + i * 4.5) * w, wob = Math.sin(t * 9 + ph + i * 1.9) * 1.6 * w, fx = x - dx * d - dy * wob, fy = y - dy * d + dx * wob + i * 0.8 * w, q = t * 5 + ph + i;
    ctx.globalAlpha = 0.7 - i * 0.2; ctx.save(); ctx.translate(fx, fy); ctx.rotate(q);
    ctx.beginPath(); ctx.ellipse(0, 0, 2.2 * w, 0.75 * w, 0, 0, TAU); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = 1;
}
// a shot is a small murder: the lead and three in its wake on loose sine arcs, each its own size and wingbeat
// [distance back px, side, scale, phase, sway rate, sway px]
const MURDER = [[11, 1, 0.92, 1.7, 5.3, 7], [20, -1, 0.8, 3.1, 4.1, 10], [30, 1, 0.72, 4.6, 6.2, 8]];
/** a shot's flock flies on the emissive layer (after the darkness and the coloured light wash, which would lift the
 *  near-black birds to a flat violet): the bodies stay black, the rim and the eye carry them on a dark floor */
class Flock {
  constructor(pr) { Object.assign(this, { pr, add: false }); }
  update() { const pr = this.pr; return !(pr.dead || pr.t > pr.life + 0.05 || !pr.world || pr.world.hazards.lastIndexOf(pr) < 0); }
  draw(ctx) { const pr = this.pr, [x, y] = scr(pr.x, pr.y, pr.z); birds(ctx, x, y, screenAng(pr), pr.size || 1, pr.t, pr, pr.team === 'enemy'); ctx.globalAlpha = 1; }
}
function crowDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr;
  if (pr && pr.light) pr.light = false; // no pool of violet light on the floor: the birds are dark shapes, any glow stays on them
  if (pr && pr.world) { if (!pr._cf) pr._cf = addFx(new Flock(pr), 'emissive') || true; return; }
  birds(ctx, x, y, a, s, t, pr, isFoe(ex));
}
function birds(ctx, x, y, a, s, t, pr, foe) {
  const sd = pid(pr), w = 1.6 * clamp(s, 0.8, 1.1), rim = foe ? HOSTILE : '#9a6ae6', eye = foe ? HOSTILE_HOT : '#f0d8ff', eyeG = foe ? HOSTILE : '#9a50ff', ca = Math.cos(a), sa = Math.sin(a);
  const fl = [[x, y, a, 0.95 + 0.25 * ((sd * 7.3) % 1), 0, ca, sa]];
  const h = pr ? hist(pr, x, y, 16) : null, fol = LO ? 1 : 3;
  for (let i = 0; i < fol; i++) {
    const [d, side, sc0, ph, om, amp] = MURDER[i], sc = sc0 * (0.9 + 0.25 * ((sd * (3.1 + i * 1.7)) % 1));
    const q = h && along(h, d * s), o = side * (3 + amp * (0.5 + 0.5 * Math.sin(t * om + ph + sd))) * s, bx = q ? q[0] : x - ca * d * s, by = q ? q[1] : y - sa * d * s, dx = q ? q[2] : ca, dy = q ? q[3] : sa;
    fl.unshift([bx - dy * o, by + dx * o + Math.sin(t * (om + 1.3) + ph) * 2.5 * s, Math.atan2(dy, dx) + Math.cos(t * om + ph) * 0.25, sc, ph, dx, dy]);
  }
  const lead = fl[fl.length - 1]; lead[1] += Math.sin(t * 6.3 + sd) * 1.5 * s; lead[2] += Math.sin(t * 4.7 + sd) * 0.15;
  for (const [bx, by, ba, sc, ph, dx, dy] of fl) {
    if (pr) shadow(ctx, bx, by, pr.z, 3.6 * s * sc, 0.18);
    if (!LO && sc > 0.8) quills(ctx, bx, by, dx, dy, w * sc, t, ph + sd);
    crow(ctx, bx, by, ba, w * sc, ((t * (10 + ph) + ph * 1.37 + sd) | 0) % 4, rim, eye, eyeG); // each on its own beat: up, glide, down, glide
  }
  NRM(ctx);
}
function crowTrail(x, y, z, E, dt, s) { // a few dark feathers shed behind the flock (no fog: nothing lights or tints the floor)
  if (chance(dt * 7 * busy())) spawn({ type: 'flake', x: x + rand(-0.15, 0.15), y: y + rand(-0.15, 0.15), z: z + rand(-4, 3), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(-4, 10), g: 30, drag: 3, life: rand(0.6, 1), size: 1.5 * s, long: 2.6, rot: rand(TAU), vr: rand(-6, 6), ramp: ['#3a2a48', '#140c18'] });
}
function featherDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), el = !P.phys, K = fxK(), L = 9 * s;
  if (pr) { const h = hist(pr, x, y, 6); ADD(ctx); tail(ctx, h, 2.2 * s, el ? P.deep : '#3a4250', 0.5 * K); }
  ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.sin(t * 13 + pid(pr)) * 0.14); if (Math.cos(a) < 0) ctx.scale(1, -1);
  ADD(ctx); comet(ctx, -L * 0.4, 0, L * 2.2, 3 * s, el ? P.glow : '#b8c4d4', el ? 0.6 : 0.35);
  if (el) glow(ctx, 0, 0, 11 * s, P.deep, 0.55);
  NRM(ctx);
  const vane = el ? '#2a1640' : '#6a6878', lit = el ? '#5a3480' : '#a4a2b4';
  ctx.globalAlpha = 1; ctx.fillStyle = '#0a060e'; // the vane: a curved blade of a feather
  ctx.beginPath(); ctx.moveTo(-L - 1 * s, 0); ctx.quadraticCurveTo(-L * 0.1, -4.4 * s, L + 1.5 * s, 0); ctx.quadraticCurveTo(-L * 0.1, 3.4 * s, -L - 1 * s, 0); ctx.fill();
  ctx.fillStyle = vane; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.quadraticCurveTo(-L * 0.1, -3.6 * s, L + 0.6 * s, 0); ctx.quadraticCurveTo(-L * 0.1, 2.6 * s, -L, 0); ctx.fill();
  ctx.fillStyle = lit; ctx.beginPath(); ctx.moveTo(-L * 0.8, -0.3 * s); ctx.quadraticCurveTo(-L * 0.1, -3.4 * s, L * 0.9, -0.3 * s); ctx.fill();
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) line(ctx, -L * 0.55 + i * L * 0.38, -0.2 * s, -L * 0.85 + i * L * 0.38, -2.3 * s + Math.abs(i - 1.5) * 0.5 * s, '#0a060e', 0.6 * s, 0.7); // splits in the vane
  line(ctx, -L * 1.3, 0, L * 0.95, 0, '#d8d0e0', 0.7 * s, 0.9); // the quill
  ctx.strokeStyle = el ? P.glow : '#d8e4f4'; ctx.globalAlpha = 0.95; ctx.lineWidth = 0.8 * s; // the honed edge
  ctx.beginPath(); ctx.moveTo(-L * 0.5, -2.5 * s); ctx.quadraticCurveTo(L * 0.2, -3.4 * s, L + 0.6 * s, 0); ctx.stroke();
  if (el) { ADD(ctx); hot(ctx, L, 0, 2.4 * s, P.core, 0.8); }
  ctx.restore(); NRM(ctx);
}
function featherTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, false);
  if (chance(dt * 5 * q)) spawn({ type: 'flake', x, y, z, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-4, 8), g: 30, drag: 3, life: rand(0.5, 0.9), size: 1 * s, long: 2.4, rot: rand(TAU), vr: rand(-6, 6), ramp: E.name === 'Physical' ? ['#6a6676', '#3a3644'] : ['#4a2a6a', '#24123a'] });
  if (E.name !== 'Physical' && chance(dt * 16 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.5, 0.8) * s });
}
function mothDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), sd = pid(pr);
  ADD(ctx); glow(ctx, x, y, 13 * s, P.deep, 0.4);
  for (let i = 0; i < 5; i++) { // pale moon moths fluttering round one another
    const q = t * (7 + i) + (i * TAU) / 5 + sd, mx = x + Math.cos(q) * (5 + (i % 3) * 2.2) * s + noise1(t * 5 + i, sd) * 2 * s, my = y + Math.sin(q * 1.3) * 3.6 * s, f = 0.25 + 0.75 * Math.abs(Math.sin(t * 30 + i * 2.1));
    ADD(ctx); glow(ctx, mx, my, 6 * s, P.glow, 0.45);
    NRM(ctx); ctx.globalAlpha = 0.92; ctx.fillStyle = '#163010';
    ctx.beginPath(); ctx.ellipse(mx - 2.2 * s * f, my - 0.3 * s, 2.6 * s * f + 0.4, 2 * s, 0.35, 0, TAU); ctx.ellipse(mx + 2.2 * s * f, my - 0.3 * s, 2.6 * s * f + 0.4, 2 * s, -0.35, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ecffd8';
    ctx.beginPath(); ctx.ellipse(mx - 2 * s * f, my - 0.4 * s, 2.1 * s * f + 0.3, 1.6 * s, 0.35, 0, TAU); ctx.ellipse(mx + 2 * s * f, my - 0.4 * s, 2.1 * s * f + 0.3, 1.6 * s, -0.35, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a2410'; ctx.fillRect(mx - 0.5 * s, my - 1.3 * s, 1 * s, 2.6 * s);
  }
  ctx.globalAlpha = 1;
}
function mothTrail(x, y, z, E, dt, s) { if (chance(dt * 14 * busy())) { const P = pal(E, false); embers(x, y, z, ['#f4ffe0', P.glow, P.deep], 1, { size: rand(0.5, 0.8) * s, vz: rand(-12, 4) }); } }

// ================================================================ stars and runes
function starDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex) || E.name === 'Physical'), K = fxK(), r = 7 * s, sp = t * 5 + pid(pr);
  bed(ctx, x, y, r * 1.8, P, 0.35);
  ADD(ctx);
  if (pr) { const h = hist(pr, x, y, 6); tail(ctx, h, r * 0.6, P.deep, 0.45 * K); tail(ctx, h, r * 0.25, P.glow, 0.5 * K, 4); }
  glow(ctx, x, y, r * 2.4, P.deep, 0.55);
  star(ctx, x, y, r * 2.2, P.glow, 0.55, -sp * 0.4);
  NRM(ctx);
  const pt = (i) => { const q = sp + (i * TAU) / 10 - Math.PI / 2, rr = i % 2 ? r * 0.42 : r; return [x + Math.cos(q) * rr, y + Math.sin(q) * rr]; };
  ctx.globalAlpha = 0.95; ctx.fillStyle = mixHex(P.dark, '#000000', 0.5); ctx.beginPath(); for (let i = 0; i < 10; i++) { const [px, py] = pt(i); ctx.lineTo(x + (px - x) * 1.22, y + (py - y) * 1.22); } ctx.fill();
  for (let i = 0; i < 10; i++) { // bevelled points: each facet lit by where it faces
    const [ax, ay] = pt(i), [bx, by] = pt(i + 1), m = Math.atan2((ay + by) / 2 - y, (ax + bx) / 2 - x), lit = Math.cos(m + 2.3);
    ctx.globalAlpha = 1; ctx.fillStyle = lit > 0.2 ? P.core : lit > -0.4 ? P.hi : P.glow;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ax, ay); ctx.lineTo(bx, by); ctx.closePath(); ctx.fill();
  }
  ADD(ctx); hot(ctx, x, y, r * 0.4, P.core, 0.7);
  NRM(ctx);
}
function runeDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), K = fxK(), r = 6.5 * s, sp = t * 3, idx = pr ? pr._mr ?? (pr._mr = randi(0, 11)) : 3;
  bed(ctx, x, y, r * 1.9, P, 0.55);
  ADD(ctx); ctx.lineCap = 'round';
  if (pr) { const h = hist(pr, x, y, 9); for (const [j, al] of [[4, 0.3], [8, 0.15]]) if (h.length > j * 2 + 1) { ctx.strokeStyle = P.glow; ctx.globalAlpha = al * K; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.ellipse(h[j * 2], h[j * 2 + 1], r, r * 0.9, 0, 0, TAU); ctx.stroke(); } } // afterimages
  glow(ctx, x, y, r * 2.5, P.deep, 0.6);
  ctx.strokeStyle = P.deep; ctx.globalAlpha = 0.7 * K; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.9, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = P.glow; ctx.globalAlpha = 0.95; ctx.lineWidth = 1.3 * s; ctx.stroke();
  ctx.strokeStyle = P.core; ctx.globalAlpha = 0.6; ctx.lineWidth = 0.7 * s; ctx.beginPath(); ctx.ellipse(x, y, r * 0.72, r * 0.65, 0, sp, sp + 4.6); ctx.stroke();
  ctx.beginPath(); for (let i = 0; i < 6; i++) { const q = -sp * 1.4 + (i * TAU) / 6, c = Math.cos(q), n = Math.sin(q); ctx.moveTo(x + c * r * 1.05, y + n * r * 0.95); ctx.lineTo(x + c * r * 1.3, y + n * r * 1.17); } ctx.strokeStyle = P.glow; ctx.lineWidth = 1 * s; ctx.globalAlpha = 0.8; ctx.stroke(); // ticks
  ctx.beginPath(); runePath(ctx, idx, x, y, r * 0.46, sp * 0.5); ctx.strokeStyle = P.deep; ctx.globalAlpha = 0.8 * K; ctx.lineWidth = 2.6 * s; ctx.stroke();
  ctx.strokeStyle = P.core; ctx.globalAlpha = 1; ctx.lineWidth = 1 * s; ctx.stroke();
  NRM(ctx); ctx.globalAlpha = 1;
}
function sparkleTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, E.name === 'Physical');
  if (chance(dt * 22 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.5, 1) * s, vz: rand(-6, 14) });
}

// ================================================================ wind crescents
function crescent(ctx, R, th, span) { // local: the convex front at x 0, the horns trailing back
  const tx = -R * (1 - Math.cos(span)), ty = R * Math.sin(span);
  ctx.beginPath(); ctx.moveTo(tx, -ty); ctx.quadraticCurveTo(-tx, 0, tx, ty); ctx.quadraticCurveTo(-2 * th - tx, 0, tx, -ty); ctx.closePath();
}
function waveDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = E.name === 'Physical' ? WIND : pal(E, isFoe(ex)), K = fxK(), R = 14 * s, j = 1 + 0.08 * noise1(t * 14, pid(pr));
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  NRM(ctx); crescent(ctx, R * j, 1.6 * s, 1.05); ctx.translate(-0.8 * s, 1 * s); ctx.globalAlpha = 0.28; ctx.fillStyle = '#081420'; ctx.fill(); ctx.translate(0.8 * s, -1 * s); // a hairline under the edge
  ADD(ctx);
  for (const [k, back, a1] of [[0.85, 11, 0.16], [0.92, 6, 0.3]]) { ctx.save(); ctx.translate(-back * s, 0); crescent(ctx, R * k * j, 1.2 * s, 0.95); ctx.globalAlpha = a1 * K; ctx.fillStyle = P.glow; ctx.fill(); ctx.restore(); } // turbulence behind
  crescent(ctx, R * 1.06 * j, 6 * s, 1.1); ctx.globalAlpha = 0.5 * K; ctx.fillStyle = P.deep; ctx.fill();
  crescent(ctx, R * j, 4 * s, 1.05); ctx.globalAlpha = 0.6 * K; ctx.fillStyle = P.glow; ctx.fill();
  crescent(ctx, R * 0.98 * j, 1.5 * s, 0.98); ctx.globalAlpha = 0.95 * K; ctx.fillStyle = P.core; ctx.fill(); // the leading edge, brightest
  ctx.restore(); NRM(ctx);
}
function waveTrail(x, y, z, E, dt, s) {
  const q = busy(), C = E.name === 'Physical' ? WIND : pal(E, false);
  if (chance(dt * 20 * q)) { const a = rand(TAU), v = rand(0.4, 1.2); spawn({ type: 'spark', x: x + rand(-0.15, 0.15), y: y + rand(-0.15, 0.15), z: z + rand(-6, 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(-6, 6), drag: 3, life: rand(0.15, 0.3), size: 0.6 * s, ramp: [C.core, C.glow, C.deep], hotV: 999, len: 8, stretch: 0.08, add: true }); }
}

// ================================================================ axes and blades: spinning steel over a motion-blur disc
function spinDraw(ctx, x, y, a, s, E, t, ex, kind) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), el = !P.phys, K = fxK(), R = 9.5 * s, sp = t * 21 + pid(pr), dir = Math.cos(a) < 0 ? -1 : 1;
  if (pr) shadow(ctx, x, y, pr.z, R * 0.7, 0.18);
  ADD(ctx);
  glow(ctx, x, y, R * 1.6, el ? P.deep : '#1a2230', el ? 0.4 : 0.35);
  ctx.globalAlpha = (el ? 0.05 : 0.07) * K; ctx.fillStyle = el ? P.glow : '#8898b0'; ctx.beginPath(); ctx.ellipse(x, y, R, R * 0.8, 0, 0, TAU); ctx.fill(); // the blur disc
  ring(ctx, x, y, R * 1.02, el ? P.glow : '#7888a0', el ? 0.15 : 0.2, 0.8);
  for (let i = 0; i < 2; i++) { // swishes: the edge's path just behind it, thinning back
    const b = sp * dir + i * Math.PI - Math.PI / 2;
    for (let j = 0; j < 4; j++) { ctx.strokeStyle = j ? (el ? P.glow : '#9aaac0') : (el ? P.core : '#e8f0ff'); ctx.globalAlpha = (0.7 - j * 0.16) * K; ctx.lineWidth = (2.2 - j * 0.45) * s; ctx.beginPath(); ctx.ellipse(x, y, R * 0.95, R * 0.76, 0, b - dir * (j + 1) * 0.38, b - dir * j * 0.38, dir < 0); ctx.stroke(); }
  }
  NRM(ctx);
  for (const [off, al] of [[-0.5, 0.35], [0, 1]]) { // a ghost a moment behind, then the crisp steel
    ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.8); ctx.rotate((sp + off) * dir); ctx.globalAlpha = al;
    if (kind === 'axe') {
      line(ctx, 0, 8 * s, 0, -7 * s, '#140c06', 3.4 * s, al); line(ctx, 0, 8 * s, 0, -7 * s, '#6a4626', 2 * s, al);
      poly(ctx, '#100c0a', al, 0, -9.2 * s, 8.8 * s, -11 * s, 9.4 * s, -1 * s, 0, -3.4 * s);
      poly(ctx, el ? P.hi : '#c4ccd6', al, 0.6 * s, -8.4 * s, 7.8 * s, -10 * s, 8.4 * s, -1.8 * s, 0.6 * s, -4 * s);
      poly(ctx, el ? P.glow : '#7c8898', al, 0.6 * s, -6.2 * s, 8.1 * s, -5.9 * s, 8.4 * s, -1.8 * s, 0.6 * s, -4 * s);
      line(ctx, 7.9 * s, -9.8 * s, 8.5 * s, -2 * s, el ? P.core : '#ffffff', 0.9 * s, al); // the edge
    } else {
      poly(ctx, '#0e1014', al, 0, -12 * s, 2.2 * s, -9 * s, 2 * s, 3 * s, -2 * s, 3 * s, -2.2 * s, -9 * s);
      poly(ctx, el ? P.core : '#eef2f8', al, 0, -11.2 * s, 1.5 * s, -8.6 * s, 0, 2.6 * s);
      poly(ctx, el ? P.glow : '#8894a4', al, 0, -11.2 * s, 0, 2.6 * s, -1.5 * s, 2.6 * s, -1.5 * s, -8.6 * s);
      poly(ctx, '#c8a040', al, -4.2 * s, 2.6 * s, 4.2 * s, 2.6 * s, 4.2 * s, 4.2 * s, -4.2 * s, 4.2 * s); // the guard, the grip
      line(ctx, 0, 4.2 * s, 0, 8.4 * s, '#4a2c18', 1.8 * s, al);
    }
    ctx.restore();
  }
  if (el) { ADD(ctx); glow(ctx, x, y, R * 0.9, P.glow, 0.22); }
  NRM(ctx); ctx.globalAlpha = 1;
}
function spinTrail(x, y, z, E, dt, s) {
  const q = busy(), P = pal(E, false);
  if (E.name !== 'Physical' && chance(dt * 22 * q)) embers(x, y, z, [P.core, P.glow, P.deep], 1, { size: rand(0.6, 1) * s });
}

// ================================================================ stones: tumbling, shaded, shedding dust
function rockDraw(ctx, x, y, a, s, E, t, ex) {
  const pr = ex.pr, P = pal(E, isFoe(ex)), R = 6.6 * s, sp = t * 6 + pid(pr), rk = pr ? pr._mk || (pr._mk = Array.from({ length: 7 }, () => rand(0.75, 1.1))) : ROCK;
  if (pr && !pr.lob) shadow(ctx, x, y, pr.z, R * 0.9, 0.24);
  if (P.foe) bed(ctx, x, y, R * 1.8, P);
  if (pr) { const h = hist(pr, x, y, 5); NRM(ctx); tail(ctx, h, R * 0.85, '#8a7c68', 0.22); }
  if (!P.phys && !P.foe) { ADD(ctx); glow(ctx, x, y, R * 2.2, P.deep, 0.5); }
  NRM(ctx);
  const shape = (k) => { ctx.beginPath(); for (let i = 0; i < 7; i++) { const q = sp + (i * TAU) / 7, rr = R * rk[i] * k; ctx.lineTo(x + Math.cos(q) * rr, y + Math.sin(q) * rr * 0.9); } ctx.closePath(); };
  ctx.globalAlpha = 1; ctx.fillStyle = '#14100c'; shape(1.16); ctx.fill();
  ctx.fillStyle = '#625850'; shape(1); ctx.fill();
  ctx.save(); shape(1); ctx.clip(); // lit from the upper left, shaded below
  ctx.fillStyle = '#958a7c'; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(x - R * 0.45, y - R * 0.5, R * 0.75, 0, TAU); ctx.fill();
  ctx.fillStyle = '#342c26'; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(x + R * 0.5, y + R * 0.6, R * 0.8, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2a221c'; ctx.globalAlpha = 0.8; ctx.lineWidth = 0.8 * s; ctx.beginPath(); // cracks turning with it
  ctx.moveTo(x + Math.cos(sp) * R * 0.1, y + Math.sin(sp) * R * 0.1); ctx.lineTo(x + Math.cos(sp + 0.6) * R * 0.7, y + Math.sin(sp + 0.6) * R * 0.65);
  ctx.moveTo(x + Math.cos(sp + 2.6) * R * 0.2, y + Math.sin(sp + 2.6) * R * 0.2); ctx.lineTo(x + Math.cos(sp + 3.2) * R * 0.8, y + Math.sin(sp + 3.2) * R * 0.7); ctx.stroke();
  if (!P.phys) { ADD(ctx); ctx.strokeStyle = P.glow; ctx.globalAlpha = 0.8 * fxK(); ctx.lineWidth = 0.9 * s; ctx.stroke(); } // an element smoulders in the cracks
  ctx.restore(); NRM(ctx); ctx.globalAlpha = 1;
}
const ROCK = [1, 0.85, 1.05, 0.8, 0.95, 1.1, 0.9];
function rockTrail(x, y, z, E, dt, s) {
  const q = busy();
  if (chance(dt * 18 * q)) spawn({ type: 'puff', x: x + rand(-0.04, 0.04), y: y + rand(-0.04, 0.04), z, vz: rand(2, 8), drag: 2, life: rand(0.4, 0.65), size: 2 * s, size1: 5 * s, ramp: ['#b0a28c', '#7a6e5e'], v: randi(0, 3), alpha: 0.32, rot: rand(TAU) });
  if (chance(dt * 4 * q)) spawn({ type: 'dot', x, y, z, vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-10, 20), g: 300, life: 0.8, size: 1.2, color: '#5a5048' });
}

// ================================================================ impacts by family (combat.hit, rate-limited)
const FAM = { arrow: 'pierce', spear: 'pierce', javelin: 'pierce', bone: 'pierce', bullet: 'bullet', shard: 'ice', ice: 'ice', tooth: 'rock', blob: 'goo', acid: 'goo', blood: 'goo',
  skull: 'ghost', spirit: 'ghost', rock: 'rock', crow: 'crow', feather: 'feather', locust: 'magic', orb: 'magic', bolt: 'magic', spark: 'magic', missile: 'magic', star: 'magic', rune: 'magic',
  axe: 'steel', blade: 'steel', wave: 'steel', fireball: 'fire', prismbolt: 'prism' };
let live = [], liveF = -1, hitF = -1, hitN = 0;
/** remember what flew this frame (its hits look for it) */
function track(pr) { if (G.frame !== liveF) { liveF = G.frame; live = []; } if (live.length < 160) live.push(pr); }
function missileHit(src, tgt, dmg, el, o) {
  if (!src || !live.length) return;
  if (G.frame !== hitF) { hitF = G.frame; hitN = 0; }
  if (hitN >= (G.touch ? 3 : 6)) return;
  for (const pr of live) {
    if (pr.src !== src || !pr.hitSet || !pr.hitSet.has(tgt.id) || Math.abs(pr.x - tgt.x) + Math.abs(pr.y - tgt.y) > 2.5) continue;
    const seen = pr._mi || (pr._mi = new Set());
    if (seen.has(tgt.id)) continue;
    seen.add(tgt.id); hitN++; impact(pr, tgt);
    return;
  }
}
function impact(pr, tgt) {
  const fam = FAM[pr.fx], P = pal(pr.E, pr.team === 'enemy'), x = pr.x, y = pr.y, z = clamp(pr.z || 26, 12, 70), back = Math.atan2(pr.vy, pr.vx) + Math.PI, m = G.touch ? 0.5 : 1;
  const sparks = (k, ramp, sp, life, g = 260, o = {}) => { for (let i = 0; i < Math.max(1, Math.round(k * m)); i++) { const q = back + rand(-1.1, 1.1), v = rand(sp * 0.5, sp); spawn({ type: 'spark', x, y, z, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(-20, 60), g, drag: 2, life: rand(life * 0.6, life), size: rand(0.7, 1.1), ramp, len: 8, add: true, ...o }); } };
  const bits = (k, ramp, o = {}) => { for (let i = 0; i < Math.max(1, Math.round(k * m)); i++) { const q = back + rand(-1.4, 1.4), v = rand(1, 3); spawn({ type: 'flake', x, y, z, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(20, 70), g: 240, drag: 1.5, life: rand(0.35, 0.6), size: rand(0.8, 1.3), long: 1.6, rot: rand(TAU), vr: rand(-14, 14), ramp, ...o }); } };
  const puffs = (k, ramp, a, add, sz = 3) => { for (let i = 0; i < Math.max(1, Math.round(k * m)); i++) spawn({ type: 'puff', x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), z: z + rand(-4, 4), vx: Math.cos(back) * 0.6, vy: Math.sin(back) * 0.6, vz: rand(6, 18), drag: 2, life: rand(0.3, 0.5), size: sz, size1: sz * 2.2, ramp, v: randi(0, 3), alpha: a, add, rot: rand(TAU) }); };
  switch (fam) {
    case 'pierce': sparks(4, P.phys ? ['#ffffff', '#d8dce4', '#8a90a0'] : [P.core, P.glow, P.deep], 3.5, 0.18); if (pr.fx === 'arrow') bits(2, ['#a07850', '#5a3a20']); break;
    case 'bullet': slugHit(x, y, z, back, bulletC(P)); break;
    case 'ice': bits(5, ICE.slice(0, 3)); puffs(1, ['#d8f0ff', '#9ccaf0'], 0.25, true); break;
    case 'goo': {
      const rot = pr.E.name === 'Poison' && pr.fx !== 'blood', col = pr.fx === 'blood' ? '#a00808' : rot ? ROT.drip : P.glow;
      for (let i = 0; i < Math.round(5 * m); i++) { const q = rand(TAU), v = rand(1, 2.4); drip(x, y, z, col, 1.2, { vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(30, 80), drag: 1 }); }
      spawn({ type: 'pop', x, y, z: 0, life: 0.35, size: 2, size1: 10, ramp: [rot ? ROT.bile : P.glow], w: 1.8, alpha: 0.85 });
      if (G.world && G.world.map.isFloor(x, y)) addFx(new GooSplat(x, y, pr.fx === 'blood' ? BLOOD : rot ? ROTS : P, clamp(pr.size || 1, 0.7, 1.6)), 'ground');
      break;
    }
    case 'ghost': puffs(3, [P.glow, P.deep], 0.32, true, 3.5); embers(x, y, z, [P.core, P.glow, P.deep], Math.round(3 * m), { vz: rand(10, 30) }); break;
    case 'rock': puffs(3, ['#a89a84', '#6a5e50'], 0.35, false, 3.5); bits(3, ['#7a7068', '#4a4038'], { long: 1 }); break;
    case 'crow': { // a puff of feathers: dark vanes thrown out all round, drifting down slowly, a dusky puff, a violet glint
      for (let i = 0; i < Math.round(9 * m); i++) { const q = rand(TAU), v = rand(1.2, 3); spawn({ type: 'flake', x, y, z: z + rand(-4, 4), vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(15, 55), g: 45, drag: 3.2, life: rand(0.8, 1.3), size: rand(1.4, 2), long: 2.8, rot: rand(TAU), vr: rand(-9, 9), ramp: i % 3 ? ['#2a1c38', '#140c18'] : ['#5a3c80', '#2a1c38', '#140c18'] }); }
      puffs(2, ['#2a2030', '#1a1420'], 0.4, false, 3);
      embers(x, y, z, ['#e8d0ff', '#9a6ae6', '#3a1a60'], Math.round(2 * m), { vz: rand(10, 25), life: rand(0.2, 0.35) });
      break;
    }
    case 'feather': bits(4, ['#3a2a48', '#1a1020'], { long: 2.6, g: 60, life: rand(0.6, 0.9) }); break;
    case 'steel': sparks(5, P.phys ? ['#ffffff', '#ffe0a0', '#c07030'] : [P.core, P.glow, P.deep], 4, 0.22); break;
    case 'fire': if (!pr.exp) { embers(x, y, z, [FIRE[1], FIRE[2], FIRE[3], FIRE[4]], Math.round(6 * m), { vz: rand(20, 50) }); puffs(2, [FIRE[1], FIRE[2], FIRE[3]], 0.5, true, 4); } break;
    case 'magic': sparks(3, [P.core, P.glow, P.deep], 3, 0.16, 120); embers(x, y, z, [P.core, P.glow, P.deep], Math.round(3 * m)); break;
    case 'prism': for (const c of RGB) { sparks(2, ['#ffffff', c[0], c[1]], 3.4, 0.2, 120, { vz: rand(-10, 30) }); embers(x, y, z, ['#ffffff', c[0], c[1]], Math.round(2 * m), { vz: rand(5, 25) }); } break;
  }
}

// ---------------------------------------------------------------- the registry
/** wrap a look: the projectile's own (a hit looks it up), and the caller's alpha and blend kept */
function shape(draw, trail, kind) {
  return {
    draw(ctx, x, y, a, s, E, t, ex) {
      const op = ctx.globalCompositeOperation, al = ctx.globalAlpha;
      if (ex.pr) track(ex.pr);
      lite();
      draw(ctx, x, y, a, s, E, t, ex, kind);
      ctx.globalCompositeOperation = op; ctx.globalAlpha = al;
    },
    trail,
  };
}
const SH = {
  arrow: shape(arrowDraw, arrowTrail),
  bullet: shape(bulletDraw, bulletTrail),
  spear: shape(spearDraw, spearTrail, 'spear'), javelin: shape(spearDraw, spearTrail, 'javelin'), bone: shape(spearDraw, spearTrail, 'bone'),
  fireball: shape(fireballDraw, fireballTrail),
  orb: shape(orbDraw, orbTrail),
  bolt: shape(boltDraw, boltTrail, false), missile: shape(boltDraw, boltTrail, false), spark: shape(boltDraw, boltTrail, true),
  blob: shape(blobDraw, blobTrail, 'blob'), acid: shape(blobDraw, blobTrail, 'acid'), blood: shape(blobDraw, blobTrail, 'blood'),
  rocket: shape(rocketDraw, rocketTrail), bomb: shape(bombDraw, bombTrail), prismbolt: shape(prismDraw, prismTrail),
  shard: shape(shardDraw, shardTrail, 'shard'), ice: shape(shardDraw, shardTrail, 'ice'), tooth: shape(shardDraw, () => {}, 'tooth'),
  skull: shape(skullDraw, ghostTrail), spirit: shape(spiritDraw, ghostTrail),
  crow: shape(crowDraw, crowTrail), feather: shape(featherDraw, featherTrail), locust: shape(mothDraw, mothTrail),
  star: shape(starDraw, sparkleTrail), rune: shape(runeDraw, sparkleTrail),
  wave: shape(waveDraw, waveTrail),
  axe: shape(spinDraw, spinTrail, 'axe'), blade: shape(spinDraw, spinTrail, 'blade'),
  rock: shape(rockDraw, rockTrail),
};

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
const skOf = (cls, name) => Object.values(SKILLS).find((s) => s.classId === cls && s.name === name);
const cast = (p, cls, name, x, y) => { const s = skOf(cls, name); p.aim = [x, y]; p.castLock = 0; return castSkill(p, s, 10, x, y); };
/** a bare projectile from the hero at a foe (no cast flourish: the showcase fires several at once) */
function shot(w, p, f, fx, el, o = {}) { const ang = Math.atan2(f.y - p.y, f.x - p.x); w.addHazard(new Projectile({ world: w, src: p, x: p.x + Math.cos(ang) * 0.4, y: p.y + Math.sin(ang) * 0.4, z: 26, ang, speed: 9, range: 9, fx, el, dmg: [1, 1], ...o })); }
/** four monsters shoot at the hero, spread apart: an archer's arrow, a crackling bolt, a poison glob, a gunner's tracer */
function volley(w, p, foes) {
  const kinds = [['arrow', 'phys'], ['bolt', 'phys'], ['blob', 'poison'], ['bullet', 'phys']];
  kinds.forEach(([fx, el], i) => {
    const f = foes[i % foes.length], ang = Math.atan2(p.y - f.y, p.x - f.x);
    w.addHazard(new Projectile({ world: w, src: f, x: f.x + Math.cos(ang) * 0.4, y: f.y + Math.sin(ang) * 0.4, z: 26, ang, speed: fx === 'bullet' ? 5.5 : 3.4, range: 9, fx, el, dmg: [1, 1] }));
  });
}

export const DEFS = {
  fx: {
    missile_arrow: {
      name: 'Fletched Arrows', cat: 'missile', biome: 'catacombs', cls: 'ranger', at: [5, 10, 18], focus: [1.8, -0.3],
      desc: 'A wooden shaft over a dark hairline, a steel broadhead with a lit facet up and a shaded one down, two vanes and a coloured barb; a motion streak off the fletching and a fine tapered ribbon through its path; an element arrow wears a breathing sheath of its colour and sheds motes. Hits splinter into short sparks.',
      uses: 'Every arrow: the Ranger\'s shots (Quick Shot, Multishot, Strafe, Poison Ivy, Starlight...), archer monsters, Rain of Arrows.',
      demo(w, p, foes) { cast(p, 'ranger', 'Multishot', foes[1].x, foes[1].y); cast(p, 'ranger', 'Starlight Arrow', foes[3].x, foes[3].y); cast(p, 'ranger', 'Poison Ivy Shot', foes[2].x, foes[2].y); },
    },
    missile_fireball: {
      name: 'Burning Fireball', cat: 'missile', biome: 'void', cls: 'wizard', at: [6, 14, 26],
      desc: 'A lumpy head of five fire puffs rolling round a yellow core with a white-hot heart at the front only, flame tongues streaming back and licks bent upward off its rim, a pool of its light on the floor under it; behind it eight noise-offset puffs along its path cooling yellow -> orange -> red -> grey smoke (soot in the gaps), embers on curl and a smoke trail.',
      uses: 'Fireball (Wizard), Fireball Spit (Dragon Knight), Flaming Lotus (Monk), Art of the Inferno and Fire Wheels (Ninja), every fire monster\'s shot.',
      demo(w, p, foes) { cast(p, 'wizard', 'Fireball', foes[3].x, foes[3].y); shot(w, p, foes[4], 'fireball', 'fire', { speed: 7 }); },
    },
    missile_orb: {
      name: 'Arcane Orbs and Bolts', cat: 'missile', biome: 'crystal', cls: 'wizard', at: [6, 14, 26],
      desc: 'Orbs: a mid-tone body with three swirl arms widening out of a hot heart under a veil of its light, a lit rim, a broken skin and three motes on tilted orbits; a shadow orb is a dark body with a bright rim. The Prism Bolt: a spinning crystal bipyramid with a facet glint, its trail split into red, green and blue fringes fanning apart. Bolts and sparks: a crackling head with arcs and a short forked trail.',
      uses: 'Frozen Orb, Prism Bolt, Charged Bolt (Wizard), Arcane Orb, Holy Bolt, Chi Bolt, Elemental Shock, Piercing Void, arcane/holy/lightning monsters.',
      demo(w, p, foes) {
        cast(p, 'wizard', 'Frozen Orb', foes[4].x, foes[4].y); cast(p, 'wizard', 'Prism Bolt', foes[1].x, foes[1].y);
        shot(w, p, foes[0], 'orb', 'arcane', { speed: 6 }); shot(w, p, foes[3], 'orb', 'shadow', { speed: 6 }); shot(w, p, foes[5], 'bolt', 'holy', { speed: 7 });
        for (let i = 0; i < 3; i++) shot(w, p, foes[2], 'spark', 'light', { speed: 6, wander: 1, size: 0.8 });
      },
    },
    missile_foe: {
      name: 'Monster Shots', cat: 'missile', biome: 'catacombs', cls: 'wizard', at: [16, 30, 44],
      desc: 'Monster shots at the hero in the hostile palette: an archer\'s arrow trailing red, a physical bolt crackling hostile red-orange, a poison glob keeping its green over a dark bed with a faint hostile halo, a gunner\'s tracer in red-orange with its muzzle flash. Every element\'s shot keeps its own look the same way.',
      uses: 'Every monster projectile (monster.js PROJ_FX, archers, bullet patterns).',
      demo(w, p, foes) { volley(w, p, foes); },
    },
  },
  shapes: SH,
  skill: { // the missile family's own few: the Prism Bolt flies its prism, the rockets burst in billows and a smoke ring
    'wizard:Prism Bolt': { fx: 'prismbolt' },
    'gunner:Rocket Launcher': rocketBlast, 'gunner:Rocket Barrage': rocketBlast, 'gunner:Incendiary Shell': rocketBlast,
  },
  hooks: { hit: [missileHit] },
};
