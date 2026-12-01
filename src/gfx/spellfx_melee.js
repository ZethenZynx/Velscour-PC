// Melee swings and motion, every class (phase 2: docs/SPELL_FX.md "Every ability"). A swing leaves a weapon SMEAR: a
// crescent pivoting near the weapon, its inner edge at the hand and its outer edge swept through the foe, fat most of its
// length, held ~60 ms, then its tail chases the head as it fades; normal-blend bands (a thin body, a denser mid band, the
// bright leading edge) so it reads on any floor, faint speed lines in its own hue, the rim in the class's accent. Physical
// blows are warm steel (Barbarian ember, Monk saffron, Paladin gold, Dragoon steel rims), blood near-black crimson with a
// crimson mid-tone and a 2 px hot lip (drops fanned on the hit, a floor splat, a dark crescent after-image), elements their own colour (blue is cold only); its far half sorts behind the hero, and as
// the edge passes each foe a thin cut flashes across it and sparks fly. Smashes come down overhead into cracked floor and
// a dust ring (holy ones raise a gold shaft and cross-glint), palms push a shock front (a Monk's flurry shoots knuckle
// streaks into a small held flash and a broken pop ring instead), the Slime Lord's slam spreads a goo wave, thrusts fire a 3 px spear streak with a tip glint, spins
// draw one full ring, claws rake three times, jaws snap; flurries alternate sides, quick, the finisher biggest. Dashes and
// leaps leave 3-4 after-images (rims of the hero's own art in the class tint, 30 ms apart, fading fast, the oldest
// stretched), speed lines, a scuff and dust at the push-off and a skid at the stop; a leap lands like a small quake: a crack burst under
// the feet, a ragged dust front out to its blast radius, floor chunks kicked up (plus the blast hooks' ground slam).
import { G } from '../state.js';
import { spawn, elem, addEffect, effects } from './vfx.js';
import { CutLine } from './shadowfx.js';
import { camera } from '../core/view.js';
import { castOrigin } from './heldart.js';
import { SKILLS } from '../data/skills.js';
import { castSkill } from '../game/skillrun.js';
import { coneTargets } from '../game/hazards.js';
import { groundSlam } from './spellfx_fire.js';
import { FloorWound, dripInto, HitFlash, Spurts, Leech } from './spellfx_melee_blood.js';
import { spriteCanvas, frozen } from '../core/util.js';
import {
  glow, hot, star, ring, streak, floorGlow, addFx, light, deep, mixHex, rand, randi, clamp, TAU, isoX, isoY, HW, HH, ISO, R2PX, fxN, fxK,
  easeOut3, onFloor, noise1, refractRing, hitStop,
} from './fxkit.js';

// ---------------------------------------------------------------- palettes
const DUST = ['#8a7864', '#766652', '#625444', '#4e4438'];
const STEEL_SPARK = ['#fffbe8', '#ffe2a0', '#ffb050', '#c86a20'];
const PALS = {};
// a physical blow is warm steel; its rim (and after-images) take the class's accent so classes keep their identity
const ACCENT = { barbarian: '#ff7a32', monk: '#ffac36', paladin: '#ffd060', dragoon: '#a8b6c6', dragon_knight: '#ff6a3a', rogue: '#a07ad8', ninja: '#a07ad8',
  death_knight: '#9ab6d4', lancer: '#e0c47a', boomerang_knight: '#6ad4b4', totem_master: '#72d4a8', gunner: '#ffc060', bard: '#ff7c9c', slime_lord: '#5aa0ff',
  carrion_witch: '#a8d060', necromancer: '#a88aff', ranger: '#a8d880', wizard: '#ff9a50' };
/** a swing's colours (all normal-blend bands but the rim): body (inner, thin) -> mid -> edge (the bright leading band),
 *  rim (additive, the class accent on steel), dark (a hairline bed), deep (additive bodies of streaks and fronts), lit */
function palOf(el, cls) {
  el = el || 'phys';
  const key = el === 'phys' ? 'phys:' + (cls || '') : el;
  if (PALS[key]) return PALS[key];
  let P;
  if (el === 'phys') {
    const ac = ACCENT[cls] || '#e2b878';
    P = { body: mixHex('#b8a890', ac, 0.1), mid: mixHex('#d6cab2', ac, 0.14), edge: '#f4ecd8', rim: ac, dark: '#140e0a', glow: mixHex('#f4ecd8', ac, 0.45), ghost: ac, spark: STEEL_SPARK };
    P.deep = mixHex(P.body, '#000000', 0.35);
  } else if (el === 'blood') {
    // three values, much darker than bright: a near-black crimson body, a crimson mid-tone, a 2 px hot edge (pink-white at the lip)
    P = { body: '#2a0006', mid: '#8a0c1c', edge: '#ff5a5a', core: '#ffd0d8', rim: '#c8101e', dark: '#120002', glow: '#a01828', ghost: '#ff3a4a', spark: ['#ffd0d8', '#ff5a5a', '#a00c1a', '#3a0408'], deep: '#3a0008' };
  } else {
    const E = elem(el), sh = el === 'shadow';
    P = { body: sh ? mixHex(E.dark, '#000000', 0.3) : mixHex(E.glow, E.dark, 0.55), mid: sh ? mixHex(E.dark, E.glow, 0.35) : E.glow, edge: mixHex(E.core, E.glow, sh ? 0.5 : 0.3), rim: E.glow,
      dark: mixHex(E.dark, '#000000', 0.7), glow: E.glow, ghost: mixHex(E.glow, E.dark, 0.2), spark: [E.core, mixHex(E.core, E.glow, 0.5), E.glow, E.dark], deep: sh ? mixHex(E.dark, E.glow, 0.3) : deep(E.glow, 0.3) };
  }
  P.lit = mixHex(P.edge, P.rim, 0.3); P.ink = el === 'blood'; P.holy = el === 'holy'; P.blood = el === 'blood';
  return (PALS[key] = P);
}

// ---------------------------------------------------------------- helpers
const scr = (a) => [(Math.cos(a) - Math.sin(a)) * HW, (Math.cos(a) + Math.sin(a)) * HH]; // a tile direction in world px
const sAng = (a) => { const [x, y] = scr(a); return Math.atan2(y, x); };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RGB = new Map();
function rgba(h, a) {
  let v = RGB.get(h);
  if (!v) { const n = parseInt(h.slice(1), 16); v = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},`; RGB.set(h, v); }
  return v + clamp(a, 0, 1).toFixed(3) + ')';
}
const isHero = (s) => !!(s && s.isPlayer);
const ownShadows = (s) => s.classId === 'ninja' || s.classId === 'rogue'; // their own after-images (game/ninja.js, rogue.js)
const bodyH = (c) => { const h = c.screenTop != null ? isoY(c.x, c.y) - c.screenTop : 0; return h > 10 && h < 260 ? h : 46; };
const weaponZ = (p, a) => clamp(castOrigin(p, a)[2] - 2, 18, 34);
/** run fn after s seconds of game time (an effect that waits) */
function after(s, fn) { addEffect({ t: 0, update(dt) { this.t += dt; if (this.t >= s) { fn(); return false; } return true; }, draw() {} }); }

/** thickness along a smear: nothing at the tail, swelling to the leading edge, a short rounded nose */
const prof = (f) => (f < 0.82 ? Math.pow(f / 0.82, 1.45) : 1 - 0.55 * ((f - 0.82) / 0.18) ** 2);
const full = (f) => (f < 0.84 ? Math.pow(f / 0.84, 0.62) : 1 - 0.5 * ((f - 0.84) / 0.16) ** 2); // a slash: fat most of its length, the tail tapering
const heavy = (f) => (f < 0.86 ? Math.pow(f / 0.86, 0.75) : 1 - 0.5 * ((f - 0.86) / 0.14) ** 2); // a smash: full-bodied most of the way
const sym = (f) => Math.pow(Math.sin(Math.PI * clamp(f, 0, 1)), 0.8);
/** a crescent in a unit circle's space: the outer edge from angle ta (tail) to ha (head) at r0, the inner edge in by th * pf */
function crescent(ctx, ta, ha, r0, th, seed, pf = prof, nose = true, n = 18) {
  const d = ha - ta, sg = d >= 0 ? 1 : -1;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) { const f = i / n, q = ta + d * f, r = r0 * (1 + (nose ? 0.03 * f : 0)); ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
  if (nose) { const q = ha + sg * 0.06, r = r0 * (1 - th * 0.3); ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
  for (let i = n; i >= 0; i--) {
    const f = i / n, q = ta + d * f, r = r0 * (1 - th * pf(f) * (1 + 0.14 * noise1(f * 4.5, seed)));
    ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r);
  }
  ctx.closePath();
}
/** a conic ramp along an arc (stops: [f 0 tail .. 1 head, alpha]), a little past the head for the nose */
function arcGrad(ctx, ta, ha, col, stops) {
  const span = Math.min(TAU - 0.1, Math.abs(ha - ta)), N = 0.08;
  if (!ctx.createConicGradient || span < 1e-3) return rgba(col, stops[stops.length - 1][1] * 0.5);
  const fw = ha >= ta, g = ctx.createConicGradient(fw ? ta : ha - N, 0, 0), last = stops[stops.length - 1][1];
  if (fw) { for (const [f, a] of stops) g.addColorStop((f * span) / TAU, rgba(col, a)); g.addColorStop((span + N) / TAU, rgba(col, last)); }
  else { g.addColorStop(0, rgba(col, last)); for (let i = stops.length - 1; i >= 0; i--) g.addColorStop((N + (1 - stops[i][0]) * span) / TAU, rgba(col, stops[i][1])); }
  return g;
}
/** a thin tapered sliver x0 -> x1 (widest a little before the middle) */
function sliver(ctx, x0, y0, x1, y1, w, op, col, a) {
  if (a <= 0.01 || w <= 0.2) return;
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = (-dy / L) * w, ny = (dx / L) * w, mx = x0 + dx * 0.42, my = y0 + dy * 0.42;
  ctx.globalCompositeOperation = op; ctx.globalAlpha = a; ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx + nx, my + ny, x1, y1); ctx.quadraticCurveTo(mx - nx, my - ny, x0, y0); ctx.fill();
}

// The far half of an effect, sorted with the bodies: what lies behind the hero is drawn before him (his body covers it).
class Back {
  constructor(e) { this.e = e; this.x = e.x; this.y = e.y; }
  get depth() { return this.e.x + this.e.y - 0.05; }
  update() { this.x = this.e.x; this.y = this.e.y; return !this.e.done; }
  draw(ctx) { this.e.drawPart(ctx, -1); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
}

// ---------------------------------------------------------------- the weapon smear
// A crescent in a unit circle mapped onto the swing's plane (u down the aim, v across it; a flat swing tilted T px, or
// an overhead one standing up rz px), pivoting near the weapon: its inner edge reaches the hand, its outer edge sweeps
// through the foe. The head sweeps fast (ease out), the whole crescent holds ~60 ms, then the tail chases the head as it
// fades. Bands, all normal blend so it reads on any floor: a thin body, a denser mid band, the bright leading edge band
// (warm steel on a physical blow), faint speed lines in the body's hue; then the rim (the class accent) and a hot line
// on the very edge added on top; a 3 px white glint rides the head on the emissive layer.
class Smear {
  constructor(o) {
    Object.assign(this, { t: 0, z: 26, th: 0.65, k: 1, sweep: 0.08, hold: 0.06, fade: 0.13, T: 0, vert: false, rz: 44, side: 1, span: 1, seed: rand(50), add: false, done: false, delay: 0, pf: prof, ox: 0, oy: 0, seg: 18, ghost: 0 }, o);
    this.t = -this.delay; this.dur = this.sweep + this.hold + this.fade; this.life = Math.max(this.dur, this.sweep + this.ghost);
    const a = this.a, R = this.r, [ux, uy] = scr(a), [vx, vy] = scr(a + Math.PI / 2), sv = 0.35 * this.side;
    this.M = this.vert ? [ux * R, uy * R, vx * R * sv, vy * R * sv - this.rz] : [ux * R, uy * R, vx * R, vy * R - this.T];
    this.px = 0.5 * (Math.hypot(this.M[0], this.M[1]) + Math.hypot(this.M[2], this.M[3])); // px per unit of the crescent's space (for whole-pixel bands)
    const nu = Math.cos(a) + Math.sin(a), nv = (Math.cos(a) - Math.sin(a)) * (this.vert ? sv : 1), nl = Math.hypot(nu, nv) || 1;
    this.n = [nu / nl, nv / nl]; // the depth of the plane's axes: n . (u, v) < 0 lies behind the hero
    this.x = this.p.x + this.ox; this.y = this.p.y + this.oy; this.cg = null;
  }
  state() {
    const t = this.t;
    if (t <= 0) return null;
    const h = easeOut3(Math.min(1, t / this.sweep)), c = clamp((t - this.sweep - this.hold * 0.5) / (this.dur - this.sweep - this.hold * 0.5), 0, 1);
    const tl = Math.max(0, Math.min(Math.max(c * c * 0.92, h - this.span), h - 0.02)); // held, then the tail chases the head
    const al = Math.min(1, t / 0.02) * (1 - smooth(this.sweep + this.hold, this.dur, t)), d = this.a1 - this.a0;
    return [this.a0 + d * tl, this.a0 + d * h, al];
  }
  /** world px of local angle q at radius r */
  pt(q, r = 1) {
    const M = this.M, c = Math.cos(q) * r, s = Math.sin(q) * r;
    return [isoX(this.x, this.y) + M[0] * c + M[2] * s, isoY(this.x, this.y) - this.z + M[1] * c + M[3] * s];
  }
  tileAt(q) { // tiles + z of local angle q (its light)
    const a = this.a, c = Math.cos(q) * this.r, s = Math.sin(q) * this.r * (this.vert ? 0.35 * this.side : 1);
    return [this.x + Math.cos(a) * c - Math.sin(a) * s, this.y + Math.sin(a) * c + Math.cos(a) * s, this.z + (this.vert ? this.rz * Math.sin(q) : 0)];
  }
  update(dt) {
    this.t += dt;
    if (!this.p.dead) { this.x = this.p.x + this.ox; this.y = this.p.y + this.oy; }
    const s = this.state();
    if (s && this.t < this.sweep + this.hold) { const [x, y, z] = this.tileAt(s[1]); light(x, y, 1.3 + this.k * 0.4, (this.pal.blood ? 0.18 : 0.45) * this.k * s[2], z, this.pal.glow); }
    if (this.t >= this.life) { this.done = true; return false; }
    return true;
  }
  /** the after-image left where the blade passed (blood): alpha, and its tail creeping toward the head as it fades */
  ghostState() {
    if (!this.ghost || this.t <= this.sweep * 0.7) return null;
    const t0 = this.sweep + this.hold, a = 0.75 * smooth(this.sweep * 0.7, t0 + this.fade * 0.35, this.t) * (1 - smooth(t0 + this.fade * 0.3, this.life, this.t));
    if (a <= 0.01) return null;
    const d = this.a1 - this.a0, g = clamp((this.t - t0) / (this.life - t0), 0, 1);
    return [this.a0 + d * (0.08 + 0.55 * g * g), this.a1, a, g];
  }
  grads(ctx, ta, ha) {
    if (this.cg && this.cta === ta && this.cha === ha) return this.cg;
    const P = this.pal, k = this.k;
    this.cta = ta; this.cha = ha;
    if (P.blood) return (this.cg = { // value first: dark mass, a crimson mid-tone toward the edge, then only a hot lip is bright
      bed: arcGrad(ctx, ta, ha, P.dark, [[0, 0], [0.5, 0.2], [1, 0.45]]),
      body: arcGrad(ctx, ta, ha, P.body, [[0, 0], [0.12, 0.5], [0.45, 0.8], [1, 0.88]]),
      mid: arcGrad(ctx, ta, ha, P.mid, [[0.15, 0], [0.5, 0.3], [0.8, 0.55], [1, 0.66]]),
      lines: arcGrad(ctx, ta, ha, '#6a0a14', [[0, 0], [0.4, 0.25], [1, 0.5]]),
      edge: arcGrad(ctx, ta, ha, P.edge, [[0.1, 0], [0.45, 0.4], [0.8, 0.85], [1, 1]]),
      hot: arcGrad(ctx, ta, ha, P.core, [[0.55, 0], [0.88, 0.7], [1, 0.95]]),
    });
    return (this.cg = {
      bed: arcGrad(ctx, ta, ha, P.dark, [[0, 0], [0.6, 0.05], [1, 0.2]]),
      body: arcGrad(ctx, ta, ha, P.body, [[0, 0], [0.15, 0.2 * (P.aB || 1)], [0.55, 0.38 * (P.aB || 1)], [1, 0.5 * (P.aB || 1)]]), // (blood: a dark body, denser)
      mid: arcGrad(ctx, ta, ha, P.mid, [[0, 0], [0.2, 0.18 * (P.aM || 1)], [0.6, 0.44 * (P.aM || 1)], [1, 0.62 * (P.aM || 1)]]),
      lines: arcGrad(ctx, ta, ha, P.edge, [[0, 0], [0.4, 0.08], [1, 0.2]]),
      edge: arcGrad(ctx, ta, ha, P.edge, [[0, 0], [0.3, 0.26 + 0.08 * k], [0.7, 0.8], [1, 0.96]]),
      rim: arcGrad(ctx, ta, ha, P.rim, [[0.2, 0], [0.75, 0.45], [1, 0.75]]),
      hot: arcGrad(ctx, ta, ha, P.core || '#ffffff', [[0.5, 0], [0.9, P.core ? 0.75 : 0.45], [1, 0.9]]),
    });
  }
  drawPart(ctx, which) {
    const s = this.state();
    if (!s) return;
    const [ta, ha, al] = s, n = this.n, gs = this.ghostState(), main = al > 0.01 && Math.abs(ha - ta) >= 0.01;
    if (!main && !gs) return;
    const qa = gs ? gs[0] : ta, qb = gs ? this.a1 : ha;
    let any = false;
    for (let i = 0; i <= 8 && !any; i++) { const q = qa + ((qb - qa) * i) / 8; any = (n[0] * Math.cos(q) + n[1] * Math.sin(q)) * which > -0.03; }
    if (!any) return;
    const T = ctx.getTransform(), ox = isoX(this.x, this.y), oy = isoY(this.x, this.y) - this.z, M = this.M;
    const at = (dy) => { ctx.setTransform(T); ctx.translate(ox, oy + dy); ctx.transform(M[0], M[1], M[2], M[3], 0, 0); };
    ctx.save();
    at(0);
    const L = 4, tx = -n[1] * L, ty = n[0] * L, sx = n[0] * L * which, sy = n[1] * L * which; // this half of the plane
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + sx, ty + sy); ctx.lineTo(-tx + sx, -ty + sy); ctx.lineTo(-tx, -ty); ctx.closePath(); ctx.clip();
    const P = this.pal, th = this.th, sd = this.seed, pf = this.pf, m = this.seg, cr = (r0, t0, s0, f = pf, a0 = ta) => crescent(ctx, a0, ha, r0, t0, s0, f, true, m);
    if (gs) { // the dark crescent after-image where the blade passed: thinning, its tail creeping up to the head as it fades
      const [ga, gb, gA, gg] = gs, gth = th * (0.62 - 0.3 * gg), gr = 1 + 0.04 * gg;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = gA; ctx.fillStyle = arcGrad(ctx, ga, gb, '#240005', [[0, 0], [0.35, 0.55], [1, 0.8]]); crescent(ctx, ga, gb, gr, gth, sd + 5, full, false, m); ctx.fill();
      ctx.globalAlpha = gA; ctx.fillStyle = arcGrad(ctx, ga, gb, '#9a0e1c', [[0, 0], [0.45, 0.6], [1, 0.95]]); crescent(ctx, ga, gb, gr, 2.2 / this.px, sd + 6, full, false, m); ctx.fill(); // its dull crimson lip (dark floors)
      if (P.ghostLit) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = gA * 0.7 * fxK(); ctx.fillStyle = arcGrad(ctx, ga, gb, P.ghostLit, [[0, 0], [0.5, 0.45], [1, 0.8]]); crescent(ctx, ga, gb, gr, 3.5 / this.px, sd + 6, full, false, m); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
    }
    if (!main) { ctx.restore(); return; }
    const g = this.grads(ctx, ta, ha);
    if (P.blood) { // near-black crimson mass, a crimson mid-tone, a 2 px hot edge with a pink-white lip: far more dark than bright
      const px = this.px;
      at(1.5); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = al;
      ctx.fillStyle = g.bed; cr(1, th * 0.4, sd + 1); ctx.fill();
      at(0);
      ctx.fillStyle = g.body; cr(1, th, sd); ctx.fill();
      ctx.fillStyle = g.mid; cr(1, Math.min(th * (P.midW ? 0.4 : 0.22), (P.midW || 9) / px), sd + 4); ctx.fill();
      ctx.fillStyle = g.lines; crescent(ctx, ta + (ha - ta) * 0.3, ha, 1 - th * 0.55, 0.018, sd + 3, prof, false, m); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK();
      ctx.fillStyle = g.edge; cr(1, Math.min(th * 0.2, (P.edgeW || 2) / px), sd + 1, full); ctx.fill();
      ctx.fillStyle = g.hot; cr(1.004, Math.min(th * 0.1, (P.hotW || 0.9) / px), sd + 2, prof, ta + (ha - ta) * (P.hotW ? 0.3 : 0.45)); ctx.fill();
      ctx.restore();
      return;
    }
    at(1.5); // a hairline bed under the bright band (bright floors)
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = al;
    ctx.fillStyle = g.bed; cr(1, th * 0.3, sd + 1); ctx.fill();
    at(0);
    ctx.fillStyle = g.body; cr(1, th, sd); ctx.fill();
    ctx.fillStyle = g.mid; cr(1, th * 0.62, sd + 4); ctx.fill();
    ctx.fillStyle = g.lines; // speed lines along the arc, in the body's hue
    crescent(ctx, ta + (ha - ta) * 0.25, ha, 1 - th * 0.42, 0.022, sd + 3, prof, false, m); ctx.fill();
    crescent(ctx, ta + (ha - ta) * 0.45, ha, 1 - th * 0.7, 0.018, sd + 7, prof, false, m); ctx.fill();
    ctx.fillStyle = g.edge; cr(1, th * 0.26, sd + 1); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK();
    ctx.fillStyle = g.rim; cr(1.045, 0.055, sd); ctx.fill();
    ctx.fillStyle = g.hot; cr(1.0, P.core ? 0.026 : Math.min(0.04, th * 0.06), sd + 2, prof, ta + (ha - ta) * 0.5); ctx.fill(); // the white-hot line on the leading edge (a pixel or two)
    ctx.restore();
  }
  draw(ctx) { this.drawPart(ctx, 1); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  drawCore(ctx) { // the white-hot glint riding the head (not where it passes behind the hero)
    const s = this.state();
    if (!s || this.t > this.sweep + 0.03 || this.n[0] * Math.cos(s[1]) + this.n[1] * Math.sin(s[1]) < 0) return;
    const [hx, hy] = this.pt(s[1], 1 - this.th * 0.1);
    glow(ctx, hx, hy, 7 * this.k, this.pal.rim, 0.3 * s[2]);
    hot(ctx, hx, hy, 2.4 + this.k, this.pal.core || '#ffffff', 0.7 * s[2]);
    ctx.globalAlpha = 1;
  }
}
function smear(o) {
  const s = new Smear(o);
  if (o.p.world) o.p.world.addHazard(new Back(s));
  return addFx(s);
}

// ---------------------------------------------------------------- contact: a cut across the foe and sparks
class Impact {
  constructor(c, cut, dir, P, k, delay, o = {}) { // cut: the cut's screen angle; dir: the tile angle the sparks fly along
    const H = bodyH(c);
    Object.assign(this, { c, x: c.x, y: c.y, z: clamp(H * 0.5, 12, 60), cut, dir, P, k, t: -delay, len: clamp(H * 0.7, 24, 58) * (0.75 + 0.3 * k), w: 1.6 + 1.2 * k, add: false, done: false, fired: false, up: 1, round: false, soft: false, stop: 0 }, o);
    this.wid = clamp(H * 0.32, 8, 22);
  }
  update(dt) {
    this.t += dt;
    if (this.t >= 0 && !this.fired) {
      this.fired = true;
      if (!this.c.dead) { this.x = this.c.x; this.y = this.c.y; }
      if (this.P.blood) { bloodHit(this.c, this.x, this.y, this.z, this.dir, this.k); if (this.stop) hitStop(this.stop); }
      else sparks(this.x, this.y, this.z, this.dir, fxN(Math.round((this.soft ? 2 : 4) + 4 * this.k)), this.P, this.up);
    }
    if (this.t >= 0 && this.t < 0.06) light(this.x, this.y, 1.1, 0.45 * this.k, this.z, this.P.glow);
    if (this.t >= 0.22) { this.done = true; return false; }
    return true;
  }
  draw(ctx) {
    const t = this.t;
    if (t < 0) return;
    const fade = 1 - smooth(0.05, 0.22, t), cx = isoX(this.x, this.y), cy = isoY(this.x, this.y) - this.z;
    if (fade <= 0) return;
    if (this.round) { // a blow that lands flat: a tight shock ring round the contact (<= 0.6 of the body's width)
      const r = this.wid * (0.35 + 0.65 * easeOut3(Math.min(1, t / 0.1)));
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.35 * fade; ctx.strokeStyle = this.P.dark; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy + 1, r, r * 0.7, 0, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.7 * fade * fxK(); ctx.strokeStyle = this.P.rim; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.7, 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.8 * fade * fxK(); ctx.strokeStyle = this.P.edge; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.94, r * 0.66, 0, 0, TAU); ctx.stroke();
    } else {
      const grow = easeOut3(Math.min(1, t / 0.035)), L = this.len, ca = Math.cos(this.cut), sa = Math.sin(this.cut);
      const x0 = cx - (ca * L) / 2, y0 = cy - (sa * L) / 2, x1 = x0 + ca * L * grow, y1 = y0 + sa * L * grow, w = this.w * (0.45 + 0.55 * fade);
      if (this.P.blood) { // a dark wet cut, lit only by a short specular tick for a few frames (never a neon line)
        sliver(ctx, x0, y0 + 1, x1, y1 + 1, w * 1.7, 'source-over', '#160002', 0.6 * fade);
        sliver(ctx, x0, y0, x1, y1, w * 1.1, 'source-over', '#7a0a16', 0.85 * fade);
        if (t < 0.08) sliver(ctx, x0 + (x1 - x0) * 0.35, y0 + (y1 - y0) * 0.35 - 0.5, x0 + (x1 - x0) * 0.62, y0 + (y1 - y0) * 0.62 - 0.5, w * 0.35, 'lighter', '#ff3040', 0.9 * (1 - t / 0.08) * fxK());
      } else {
        sliver(ctx, x0, y0 + 1, x1, y1 + 1, w * 1.4, 'source-over', this.P.dark, 0.45 * fade);
        sliver(ctx, x0, y0, x1, y1, w * 2.2, this.P.ink ? 'source-over' : 'lighter', this.P.deep, (this.P.ink ? 0.6 : 0.5 * fxK()) * fade);
        sliver(ctx, x0, y0, x1, y1, w * 0.75, 'lighter', this.P.edge, 0.95 * fade * fxK());
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    const t = this.t;
    if (t < 0 || t > 0.05) return;
    const cx = isoX(this.x, this.y), cy = isoY(this.x, this.y) - this.z, f = 1 - t / 0.05;
    if (!this.soft) glow(ctx, cx, cy, Math.min(this.wid, 9 * this.k), this.P.rim, 0.25 * f);
    hot(ctx, cx, cy, (this.soft ? 1.6 : 2.5) + this.k, this.P.core || '#ffffff', (this.soft ? 0.5 : 0.8) * f);
    ctx.globalAlpha = 1;
  }
}
/** hot streaks thrown along tile angle dir: white heads, the palette's ramp as they slow, gravity, short */
function sparks(x, y, z, dir, n, P, up = 1, spread = 0.75, sp = 1) {
  for (let i = 0; i < n; i++) {
    const a = dir + rand(-spread, spread), s = rand(2.2, 5.2) * sp;
    spawn({ type: 'spark', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-10, 90) * up, g: 320, drag: 2.2, life: rand(0.16, 0.34), size: rand(0.9, 1.5), len: 14, ramp: P.spark, hot: '#ffffff', hotV: 240, add: true });
  }
}
// A blood blow lands: a fan of 8-12 drops thrown along the swing (dark crimson, gravity, short streaks, a few hot red
// heads), and a splat on the floor beside the foe that spreads in a few frames and soaks away over ~0.6 s.
function bloodHit(c, x, y, z, dir, k) {
  const n = fxN(Math.round(8 + 3 * Math.min(1.3, k)));
  for (let i = 0; i < n; i++) {
    const a = dir + rand(-0.55, 0.55), s = rand(1.6, 4.2) * (0.8 + 0.2 * k);
    spawn({ type: 'spark', x, y, z: z + rand(-6, 6), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(30, 120), g: 520, drag: 1, life: rand(0.32, 0.55), size: rand(1.3, 2.4), len: rand(3, 6),
      ramp: i % 4 ? ['#a00c1a', '#6a0812', '#3a0408', '#240205'] : ['#ff5a5a', '#c01020', '#6a0812', '#3a0408'], add: false });
  }
  const w = c && c.world;
  if (w && w.map.isFloor(x + Math.cos(dir) * 0.35, y + Math.sin(dir) * 0.35)) addFx(new Splat(x + Math.cos(dir) * 0.35, y + Math.sin(dir) * 0.35, dir, 0.85 + 0.25 * Math.min(1.3, k)), 'ground');
}
class Splat {
  constructor(x, y, dir, k) {
    const [ux, uy] = scr(dir), ul = Math.hypot(ux, uy) || 1;
    Object.assign(this, { x, y, k, t: 0, dur: 0.62, add: false, ux: ux / ul, uy: uy / ul, seed: rand(50),
      drops: Array.from({ length: 5 }, () => ({ d: rand(10, 24) * k, o: rand(-7, 7), r: rand(1.2, 2.6) * k, t: rand(0.04, 0.14) })) });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  blob(ctx, X, Y, R) { // a lumpy puddle stretched along the throw
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const q = (i / 14) * TAU, r = R * (1 + 0.28 * noise1(q * 1.7, this.seed)), c = Math.cos(q), s = Math.sin(q), e = 1 + 0.45 * Math.max(0, c);
      ctx.lineTo(X + (c * this.ux * e - s * this.uy * 0.6) * r, Y + (c * this.uy * e + s * this.ux * 0.6) * r * ISO * 1.2);
    }
    ctx.closePath();
  }
  draw(ctx) {
    const t = this.t, g = easeOut3(Math.min(1, t / 0.08)), f = 1 - smooth(0.25, this.dur, t), X = isoX(this.x, this.y), Y = isoY(this.x, this.y);
    if (f <= 0) return;
    onFloor(ctx, this.x, this.y, 0.9, () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.78 * f; ctx.fillStyle = '#2a0306'; this.blob(ctx, X, Y, 8 * this.k * (0.4 + 0.6 * g)); ctx.fill();
      ctx.globalAlpha = 0.55 * f; ctx.fillStyle = '#6a0812'; this.blob(ctx, X - this.ux, Y - 1, 5 * this.k * (0.4 + 0.6 * g)); ctx.fill();
      for (const d of this.drops) {
        if (t < d.t) continue;
        const px = X + this.ux * d.d - this.uy * d.o, py = Y + (this.uy * d.d + this.ux * d.o) * 0.6;
        ctx.globalAlpha = 0.75 * f; ctx.fillStyle = '#2a0306'; ctx.beginPath(); ctx.ellipse(px, py, d.r, d.r * 0.6, 0, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 0.5 * f * (1 - g * 0.5); ctx.fillStyle = '#c01828'; ctx.fillRect(Math.round(X - 2), Math.round(Y - 2), 3, 1); // a wet glint
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** the foes a swing reaches get their contact when its edge gets to them (o: a0/a1 local angles + sweep, or delay) */
function contacts(p, a, range, arc, P, k, o = {}) {
  const w = p.world;
  if (!w) return;
  const list = arc >= TAU * 0.95 ? w.hostiles(p.team, p.x, p.y, range) : coneTargets(w, p.team, p.x, p.y, a, range + 0.25, arc / 2);
  let n = 0;
  for (const c of list) {
    if (c.dead) continue;
    if (n++ >= (o.max || 3)) break;
    const q = wrapA(Math.atan2(c.y - p.y, c.x - p.x) - a), sg = Math.sign((o.a1 ?? 0) - (o.a0 ?? 0)) || 1, span = Math.abs((o.a1 ?? 0) - (o.a0 ?? 0));
    let delay = o.delay ?? 0;
    if (o.delay == null && span > 0.01) {
      const f = clamp(span > TAU * 0.9 ? (((((q - o.a0) * sg) % TAU) + TAU) % TAU) / span : ((q - o.a0) * sg) / span, 0, 1);
      delay = o.sweep * (1 - Math.cbrt(1 - f)); // the moment the eased head passes it
    }
    const tan = a + q + sg * Math.PI / 2, cut = o.cut ?? sAng(tan) + (o.slant || 0);
    addFx(new Impact(c, cut, o.dir ?? tan, P, k, delay + n * 0.012, { up: o.up || 1, round: !!o.round, soft: !!o.soft, stop: n === 1 ? o.stop || 0 : 0 }));
  }
}

// ---------------------------------------------------------------- lance streak (thrusts) and shock front (palms)
class Thrust {
  constructor(p, a, range, P, k, o = {}) {
    const [ox, oy, oz] = castOrigin(p, a), lat = o.lat || 0, nx = -Math.sin(a) * lat, ny = Math.cos(a) * lat;
    Object.assign(this, { p, a, P, k, t: 0, dur: o.dur || 0.24, ext: o.ext || 0.055, add: false, done: false, lance: !!o.lance, wake: o.wake !== false, x: p.x, y: p.y,
      bx: ox - p.x + nx, by: oy - p.y + ny, z: clamp(oz, 16, 40), tx: Math.cos(a) * range * 0.97 + nx, ty: Math.sin(a) * range * 0.97 + ny, W: (o.w || 4) + 2.5 * k });
    this.behind = Math.cos(a) + Math.sin(a) < -0.25;
    if (this.behind && p.world) p.world.addHazard(new Back(this));
  }
  update(dt) {
    this.t += dt;
    if (!this.p.dead) { this.x = this.p.x; this.y = this.p.y; }
    if (this.t > this.ext * 0.7 && this.t < this.ext + 0.06) light(this.x + this.tx, this.y + this.ty, 1.2, 0.5 * this.k, this.z, this.P.glow);
    if (this.t >= this.dur) { this.done = true; return false; }
    return true;
  }
  ends() {
    const bx = isoX(this.x + this.bx, this.y + this.by), by = isoY(this.x + this.bx, this.y + this.by) - this.z;
    const ex = isoX(this.x + this.tx, this.y + this.ty), ey = isoY(this.x + this.tx, this.y + this.ty) - this.z;
    return [bx, by, ex, ey];
  }
  drawPart(ctx, which) {
    if ((which < 0) !== this.behind) return;
    const t = this.t, [bx, by, ex, ey] = this.ends(), e = easeOut3(Math.min(1, t / this.ext));
    const hx = bx + (ex - bx) * e, hy = by + (ey - by) * e, s = Math.pow(clamp((t - this.ext * 1.3) / (this.dur - this.ext * 1.3), 0, 1), 0.7);
    const tx = bx + (hx - bx) * s, ty = by + (hy - by) * s, al = Math.min(1, t / 0.02) * (1 - smooth(0.55, 1, t / this.dur));
    const L = Math.hypot(hx - tx, hy - ty), dx = (ex - bx) / (Math.hypot(ex - bx, ey - by) || 1), dy = (ey - by) / (Math.hypot(ex - bx, ey - by) || 1), nx = -dy, ny = dx;
    const P = this.P;
    if (!this.lance && L > 2 && al > 0.01) {
      const spear = (w, oy = 0) => { // tail (a point) -> neck (widest) -> tip (a point)
        const kx = tx + (hx - tx) * 0.8, ky = ty + (hy - ty) * 0.8;
        ctx.beginPath(); ctx.moveTo(tx, ty + oy); ctx.lineTo(kx + nx * w, ky + ny * w + oy); ctx.lineTo(hx, hy + oy); ctx.lineTo(kx - nx * w, ky - ny * w + oy); ctx.closePath();
      };
      const shaft = (w, oy = 0) => { // a spear-streak: a point at the tail, full width from a quarter of the way to near the tip, a point at the tip
        const k0x = tx + (hx - tx) * 0.25, k0y = ty + (hy - ty) * 0.25, k1x = tx + (hx - tx) * 0.86, k1y = ty + (hy - ty) * 0.86;
        ctx.beginPath(); ctx.moveTo(tx, ty + oy); ctx.lineTo(k0x + nx * w * 0.7, k0y + ny * w * 0.7 + oy); ctx.lineTo(k1x + nx * w, k1y + ny * w + oy); ctx.lineTo(hx, hy + oy);
        ctx.lineTo(k1x - nx * w, k1y - ny * w + oy); ctx.lineTo(k0x - nx * w * 0.7, k0y - ny * w * 0.7 + oy); ctx.closePath();
      };
      const W = this.W * (0.6 + 0.4 * al);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * al; ctx.fillStyle = P.dark; spear(W * 0.7, 1.5); ctx.fill();
      const gb = ctx.createLinearGradient(tx, ty, hx, hy); // the body: normal blend so it reads on bright floors (blood: its dark mass)
      gb.addColorStop(0, rgba(P.ink ? P.deep : P.body, 0)); gb.addColorStop(0.6, rgba(P.ink ? P.deep : P.body, 0.28)); gb.addColorStop(1, rgba(P.ink ? P.deep : P.body, 0.45));
      ctx.globalAlpha = al; ctx.fillStyle = gb; spear(W * 0.8); ctx.fill();
      const gr = ctx.createLinearGradient(tx, ty, hx, hy);
      gr.addColorStop(0, rgba(P.rim, 0)); gr.addColorStop(0.5, rgba(P.rim, 0.3)); gr.addColorStop(1, rgba(P.rim, 0.6));
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK(); ctx.fillStyle = gr; shaft(2.6); ctx.fill(); // the class's tint round the core
      const ge = ctx.createLinearGradient(tx, ty, hx, hy);
      ge.addColorStop(0, rgba(P.edge, 0)); ge.addColorStop(0.35, rgba(P.edge, 0.5)); ge.addColorStop(1, rgba(P.edge, 1));
      ctx.fillStyle = ge; shaft(1.5); ctx.fill(); // the 3 px core
      for (const sd of [-1, 1]) { // speed lines riding beside it
        const o = W * 1.7 * sd, a0 = 0.35 + 0.1 * sd, a1 = 0.86;
        sliver(ctx, tx + (hx - tx) * a0 + nx * o, ty + (hy - ty) * a0 + ny * o, tx + (hx - tx) * a1 + nx * o, ty + (hy - ty) * a1 + ny * o, 0.9, 'lighter', P.edge, 0.4 * al * fxK());
      }
      const fl = 1 - smooth(this.ext + 0.03, this.ext + 0.1, t); // the tip's glint as it reaches its length, held a few frames
      if (t > this.ext * 0.6 && fl > 0) {
        const gR = (5 + 4 * this.k) * (0.6 + 0.4 * Math.min(1, t / this.ext)), ga = Math.atan2(dy, dx);
        ctx.globalCompositeOperation = 'lighter'; glow(ctx, hx, hy, gR * 1.3, P.rim, 0.3 * fl);
        flare4(ctx, hx, hy, gR * 1.4, P.rim, 0.75 * fl * fxK(), ga); flare4(ctx, hx, hy, gR * 0.75, P.edge, 0.95 * fl * fxK(), ga);
      }
    }
    if (this.wake && t > this.ext * 0.8) { // the air it parts: two chevrons opening behind the tip
      const wk = clamp((t - this.ext * 0.8) / 0.17, 0, 1), px = bx + (ex - bx) * Math.min(1, e), py = by + (ey - by) * Math.min(1, e);
      ctx.lineCap = 'round';
      for (let j = 0; j < 2; j++) {
        const ap = 4 + j * 11 + wk * 8, sp = (4 + wk * 12) * (1 + j * 0.5), bk = 8 + wk * 10, a = 0.55 * (1 - wk) * (1 - j * 0.35) * (0.6 + 0.4 * this.k);
        if (a <= 0.01) continue;
        const qx = px - dx * ap, qy = py - dy * ap, lx = qx - dx * bk + nx * sp, ly = qy - dy * bk + ny * sp, rx = qx - dx * bk - nx * sp, ry = qy - dy * bk - ny * sp;
        for (const [op, col, al2, lw, oy] of [['source-over', P.dark, a * 0.5, 2.5, 1], ['lighter', P.edge, a * fxK(), 1.5, 0]]) {
          ctx.globalCompositeOperation = op; ctx.globalAlpha = al2; ctx.strokeStyle = col; ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(lx, ly + oy); ctx.quadraticCurveTo(qx + dx * 3, qy + dy * 3 + oy, rx, ry + oy); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) { this.drawPart(ctx, 1); }
  drawCore(ctx) {
    if (this.lance || this.behind || this.t < this.ext * 0.6 || this.t > this.ext + 0.04) return;
    const [, , ex, ey] = this.ends();
    hot(ctx, ex, ey, 2.4 + this.k, '#ffffff', 0.8);
    ctx.globalAlpha = 1;
  }
}

// A palm (or a shield) pushes the air: a lens-shaped front, widest at its middle, opens out ahead of the blow.
class Front {
  constructor(p, a, range, P, k, o = {}) {
    const lat = o.lat || 0;
    Object.assign(this, { p, a, P, k, t: 0, dur: 0.22, add: false, done: false, big: !!o.big, z: o.z || 26, h: o.h || 0.85, r1: range * 0.85, seed: rand(50),
      ox: Math.cos(a) * 0.3 - Math.sin(a) * lat, oy: Math.sin(a) * 0.3 + Math.cos(a) * lat, x: p.x, y: p.y });
    this.behind = Math.cos(a) + Math.sin(a) < -0.25;
    if (this.behind && p.world) p.world.addHazard(new Back(this));
  }
  update(dt) { this.t += dt; if (!this.p.dead) { this.x = this.p.x; this.y = this.p.y; } if (this.t >= this.dur) { this.done = true; return false; } return true; }
  drawPart(ctx, which) {
    if ((which < 0) !== this.behind) return;
    const t = this.t, g = easeOut3(Math.min(1, t / 0.16)), R = 0.2 + (this.r1 - 0.2) * g, al = Math.min(1, t / 0.02) * (1 - smooth(0.35, 1, t / this.dur));
    if (al <= 0.01) return;
    const cx = isoX(this.x + this.ox, this.y + this.oy), cy = isoY(this.x + this.ox, this.y + this.oy) - this.z, [ux, uy] = scr(this.a), [vx, vy] = scr(this.a + Math.PI / 2), P = this.P;
    if (this.big && t > 0.03 && t < 0.16) refractRing(ctx, cx, cy, R * R2PX * 0.8, 6, 0.05);
    const T = ctx.getTransform(), h = this.h, th = 0.34 * (1 - 0.4 * g);
    const at = (dy) => { ctx.setTransform(T); ctx.translate(cx, cy + dy); ctx.transform(ux * R, uy * R, vx * R, vy * R, 0, 0); };
    ctx.save();
    at(1.5);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = al;
    ctx.fillStyle = arcGrad(ctx, -h, h, P.dark, [[0, 0], [0.5, 0.3], [1, 0]]); crescent(ctx, -h, h, 1, th, this.seed, sym, false); ctx.fill();
    at(0);
    ctx.globalCompositeOperation = P.ink ? 'source-over' : 'lighter'; ctx.globalAlpha = al * (P.ink ? 1 : fxK());
    ctx.fillStyle = arcGrad(ctx, -h, h, P.deep, [[0, 0], [0.5, P.ink ? 0.55 : 0.45], [1, 0]]); crescent(ctx, -h, h, 1, th, this.seed, sym, false); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * fxK();
    ctx.fillStyle = arcGrad(ctx, -h, h, P.lit, [[0, 0], [0.5, 0.85], [1, 0]]); crescent(ctx, -h, h, 1, th * 0.3, this.seed + 1, sym, false); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  draw(ctx) { this.drawPart(ctx, 1); }
}

// ---------------------------------------------------------------- claws and jaws (screen-space marks at the foe)
class Rakes {
  constructor(p, a, range, P, k, side) {
    const d = range * 0.62, sa = sAng(a);
    Object.assign(this, { P, k, t: 0, dur: 0.3, add: false, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, z: 26, ang: sa + side * 1.15, step: [Math.cos(sa) * 8, Math.sin(sa) * 8], len: 46 * (0.8 + 0.25 * k), W: 3 + 1.6 * k, bow: side * 6 });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  mark(ctx, sx, sy, ex, ey, cx, cy, grow, w, op, col, a, oy = 0) {
    if (a <= 0.01) return;
    const n = 9, pts = [];
    for (let i = 0; i <= n; i++) { const v = i / n, f = v * grow, u = 1 - f; pts.push([u * u * sx + 2 * u * f * cx + f * f * ex, u * u * sy + 2 * u * f * cy + f * f * ey + oy, w * Math.pow(Math.sin(Math.PI * v), 0.7) * (1.15 - 0.3 * v)]); }
    ctx.globalCompositeOperation = op; ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
    for (let i = 0; i <= n; i++) { const [x, y, ww] = pts[i], [x2, y2] = pts[Math.min(n, i + 1)], [x1, y1] = pts[Math.max(0, i - 1)], dl = Math.hypot(x2 - x1, y2 - y1) || 1; ctx.lineTo(x - ((y2 - y1) / dl) * ww, y + ((x2 - x1) / dl) * ww); }
    for (let i = n; i >= 0; i--) { const [x, y, ww] = pts[i], [x2, y2] = pts[Math.min(n, i + 1)], [x1, y1] = pts[Math.max(0, i - 1)], dl = Math.hypot(x2 - x1, y2 - y1) || 1; ctx.lineTo(x + ((y2 - y1) / dl) * ww, y - ((x2 - x1) / dl) * ww); }
    ctx.fill();
  }
  draw(ctx) {
    const P = this.P, ca = Math.cos(this.ang), sa = Math.sin(this.ang), X = isoX(this.x, this.y), Y = isoY(this.x, this.y) - this.z;
    for (let j = 0; j < 3; j++) {
      const t = this.t - j * 0.028;
      if (t <= 0) continue;
      const grow = easeOut3(Math.min(1, t / 0.05)), fade = 1 - smooth(0.08, this.dur - j * 0.028, t), L = this.len * (j === 1 ? 1.08 : 0.94);
      const ox = X + this.step[0] * (j - 1), oy = Y + this.step[1] * (j - 1), sx = ox - (ca * L) / 2, sy = oy - (sa * L) / 2, ex = ox + (ca * L) / 2, ey = oy + (sa * L) / 2;
      const cx = ox - sa * this.bow, cy = oy + ca * this.bow, w = this.W * (0.5 + 0.5 * fade);
      this.mark(ctx, sx, sy, ex, ey, cx, cy, grow, w * 1.2, 'source-over', P.dark, 0.45 * fade, 1.5);
      this.mark(ctx, sx, sy, ex, ey, cx, cy, grow, w * 1.5, P.ink ? 'source-over' : 'lighter', P.deep, (P.ink ? 0.65 : 0.6 * fxK()) * fade);
      this.mark(ctx, sx, sy, ex, ey, cx, cy, grow, w * 0.32, 'lighter', P.lit, 0.9 * fade * fxK());
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
class Jaws {
  constructor(p, a, range, P, k) {
    const d = range * 0.6;
    Object.assign(this, { P, k, t: 0, dur: 0.3, snap: 0.075, add: false, x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, z: 22, hw: 18 * (0.8 + 0.3 * k), fired: false });
  }
  update(dt) {
    this.t += dt;
    if (this.t >= this.snap && !this.fired) { this.fired = true; sparks(this.x, this.y, this.z, rand(TAU), fxN(7), this.P, 1.2, Math.PI); light(this.x, this.y, 1.2, 0.5, this.z, this.P.glow); }
    return this.t < this.dur;
  }
  draw(ctx) {
    const P = this.P, t = this.t, X = isoX(this.x, this.y), Y = isoY(this.x, this.y) - this.z, hw = this.hw;
    const c = Math.min(1, t / this.snap), gap = 3 + 15 * (1 - c * c), fade = 1 - smooth(this.snap + 0.04, this.dur, t), al = Math.min(1, t / 0.02) * fade;
    if (al <= 0.01) return;
    const jaw = (sg, oy) => { // a band bowed toward the other jaw, teeth along its inner edge
      const y0 = Y + sg * gap + oy;
      ctx.beginPath(); ctx.moveTo(X - hw, y0 + sg * 5);
      ctx.quadraticCurveTo(X, y0 - sg * 10, X + hw, y0 + sg * 5); ctx.quadraticCurveTo(X, y0 - sg * 3, X - hw, y0 + sg * 5);
      for (let i = 0; i < 4; i++) { const f = (i + 0.5) / 4, tx = X - hw + 2 * hw * f, ty = y0 + sg * 5 - sg * 13 * f * (1 - f) * 1.55; ctx.moveTo(tx - 3, ty); ctx.lineTo(tx, ty - sg * 6); ctx.lineTo(tx + 3, ty); ctx.closePath(); }
    };
    for (const sg of [-1, 1]) {
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * al; ctx.fillStyle = P.dark; jaw(sg, 1.5); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * al * fxK(); ctx.fillStyle = P.deep; jaw(sg, 0); ctx.fill();
      ctx.globalAlpha = 0.85 * al * fxK(); ctx.strokeStyle = P.edge; ctx.lineWidth = 1; jaw(sg, 0); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    const t = this.t - this.snap;
    if (t < 0 || t > 0.05) return;
    hot(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - this.z, 3.5, '#ffffff', 0.8 * (1 - t / 0.05));
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- ground: dust, rings, cracks, skids
function dust(x, y, n, ang, spread, speed, size = 6) {
  for (let i = 0; i < fxN(n); i++) {
    const a = ang + rand(-spread, spread), s = speed * rand(0.45, 1.15);
    spawn({ type: 'puff', x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), z: rand(0, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(6, 22), drag: 3.2, life: rand(0.5, 0.95),
      size: size * rand(0.7, 1), size1: size * rand(1.8, 2.4), ramp: DUST, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1.5, 1.5), sq: 0.7 });
  }
}
/** a ring of dust thrown out low from (x, y) to about r tiles, a floor ripple in the swing's colour */
function dustRing(x, y, r, P, n = 9) {
  for (let i = 0; i < fxN(n); i++) {
    const a = (i / n) * TAU + rand(-0.25, 0.25), s = r * rand(2.2, 3);
    spawn({ type: 'puff', x: x + Math.cos(a) * 0.15, y: y + Math.sin(a) * 0.15, z: rand(0, 2), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(4, 16), drag: 4, life: rand(0.55, 0.9),
      size: 5 + r * 2, size1: 11 + r * 5, ramp: DUST, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.65 });
  }
  spawn({ type: 'pop', x, y, z: 1, size: 3, size1: r * R2PX, life: 0.28, w: 2.2, ramp: [P.edge, P.rim], add: true, alpha: 0.7 });
}
function chips(x, y, n, up = 1) { // floor grit flicked up
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), s = rand(0.6, 2);
    spawn({ type: 'flake', x, y, z: 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(60, 150) * up, g: 420, drag: 0.8, life: rand(0.4, 0.7), size: rand(1, 1.8), long: 1.1, rot: rand(TAU), vr: rand(-14, 14), color: '#5e5040', ramp: ['#8a7a64', '#5e5040'] });
  }
}
// two dark marks the feet drag where a dash brakes, a glint of the dash's colour along them at first
class Skid {
  constructor(x, y, ang, P, L = 0.75) {
    const nx = -Math.sin(ang) * 0.11, ny = Math.cos(ang) * 0.11;
    this.m = [-1, 1].map((s) => [x + nx * s - Math.cos(ang) * L, y + ny * s - Math.sin(ang) * L, x + nx * s, y + ny * s]);
    Object.assign(this, { x, y, P, t: 0, life: 1.4, add: false });
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, fade = Math.min(1, (1 - k) * 2.5), P = this.P;
    onFloor(ctx, this.x, this.y, 1.1, () => {
      for (const [x0, y0, x1, y1] of this.m) {
        const ax = isoX(x0, y0), ay = isoY(x0, y0), bx = isoX(x1, y1), by = isoY(x1, y1);
        sliver(ctx, ax, ay, bx, by, 1.6, 'source-over', '#0c0806', 0.32 * fade);
        if (this.t < 0.3) sliver(ctx, ax, ay, bx, by, 1, 'lighter', P.edge, 0.4 * (1 - this.t / 0.3) * fxK());
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** where a smash comes down: cracked floor (the fire file's ground slam), a dust ring, grit, a shake */
function groundHit(w, x, y, P, k, exp) {
  if (!w || !w.map.isFloor(x, y)) return;
  if (!exp) groundSlam(x, y, 0.5 + 0.15 * k, { boom: false, dur: 0.3 });
  dustRing(x, y, 0.7 * k, P);
  chips(x, y, 5);
  light(x, y, 1.6, 0.5 * k, 6, P.glow);
  camera.shake(1.5 + 2 * k);
  if (P.holy) holyFlare(x, y, k);
}
// A holy blow's mark: a gold cross-glint over the cracks (a white pin of a core for two frames), light seeping up out of
// the seams as a gold floor glow, a few motes rising.
function holyFlare(x, y, k) {
  const R = 0.55 + 0.15 * k;
  addFx({ t: 0, add: false, update(dt) { this.t += dt; return this.t < 0.6; }, draw(ctx) {
    const f = 1 - smooth(0.05, 0.6, this.t), X = isoX(x, y), Y = isoY(x, y);
    onFloor(ctx, x, y, R + 0.3, () => { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, X, Y, R * R2PX * 1.2, '#d08a00', 0.6 * f); floorGlow(ctx, X, Y, R * R2PX * 0.6, '#ffd860', 0.55 * f); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  } }, 'ground');
  addFx({ t: 0, add: false, update(dt) { this.t += dt; if (this.t < 0.1) light(x, y, 2.8, 0.9, 14, '#ffd860'); return this.t < 0.42; },
    draw(ctx) { // a shaft of light standing up out of the cracks, a gold cross-glint on it
      const t = this.t, g = easeOut3(Math.min(1, t / 0.06)), f = 1 - smooth(0.08, 0.42, t), X = isoX(x, y), Y = isoY(x, y), H = (54 + 18 * k) * g, w = (7 + 3 * k) * (1 - 0.5 * smooth(0.05, 0.42, t));
      if (f <= 0) return;
      const sh = ctx.createLinearGradient(X, Y, X, Y - H);
      sh.addColorStop(0, rgba('#ffd860', 0.75 * f)); sh.addColorStop(0.35, rgba('#ffc040', 0.45 * f)); sh.addColorStop(1, rgba('#d08a00', 0));
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fxK(); ctx.fillStyle = sh;
      ctx.beginPath(); ctx.moveTo(X - w, Y); ctx.quadraticCurveTo(X - w * 0.5, Y - H * 0.5, X - 1, Y - H); ctx.lineTo(X + 1, Y - H); ctx.quadraticCurveTo(X + w * 0.5, Y - H * 0.5, X + w, Y); ctx.closePath(); ctx.fill();
      const gy = Y - 12 - 6 * g; // the glint
      glow(ctx, X, gy, 20 * k, '#d08a00', 0.45 * f);
      streak(ctx, X, gy, 86 * k * g * (0.7 + 0.3 * f), 2.4, '#ffe28a', f);
      streak(ctx, X, gy, 60 * k * g * (0.7 + 0.3 * f), 2.2, '#ffe28a', 0.95 * f, Math.PI / 2);
      star(ctx, X, gy, 16 * k * g, '#fff2b0', 0.85 * f, Math.PI / 4);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    },
    drawCore(ctx) { if (this.t < 0.04) { hot(ctx, isoX(x, y), isoY(x, y) - 16, 3.5, '#ffffff', 0.9); ctx.globalAlpha = 1; } } });
  for (let i = 0; i < fxN(8); i++) { const q = rand(TAU), d = rand(0.1, R); spawn({ type: 'ember', x: x + Math.cos(q) * d, y: y + Math.sin(q) * d, z: 2, vx: 0, vy: 0, vz: rand(30, 70), drag: 1.5, life: rand(0.5, 0.9), size: rand(0.9, 1.4), ramp: ['#fffff0', '#ffd860', '#d08a00'], add: true, seed: rand(TAU) }); }
}

// ---------------------------------------------------------------- after-images, speed lines, the leap's streak
const sils = new Map();
/** the hero's art as a rim of light in col (an outline ~1.5 px as drawn, the body a faint wash), built at about twice
 *  the size it's drawn at (k: the art's scale; the hero's paintings are big): what an after-image keeps. c._s: its scale */
function rimArt(img, col, k) {
  if (!img || !img.width) return null;
  const sc = clamp(Math.round(k * 2.2 * 20) / 20, 0.05, 1), key = col + sc;
  let m = sils.get(key);
  if (!m) sils.set(key, (m = new WeakMap()));
  let c = m.get(img);
  if (!c) {
    const W = Math.ceil(img.width * sc), H = Math.ceil(img.height * sc), s = spriteCanvas(W, H, img), x = s.getContext('2d'), e = spriteCanvas(W, H, img), ex = e.getContext('2d');
    x.drawImage(img, 0, 0, W, H); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, W, H);
    ex.drawImage(img, 0, 0, W, H); ex.globalCompositeOperation = 'destination-in'; // the body eroded by 3 px
    for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) ex.drawImage(img, dx, dy, W, H);
    x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 0.82; x.drawImage(e, 0, 0);
    c = frozen(s); c._s = sc; m.set(img, c);
  }
  return c;
}
// A dash's (or a leap's) after-images: the hero's spots kept a frame at a time; 3-4 copies show where he was 30, 60, 90,
// 120 ms ago, newest brightest (0.45 / 0.25 / 0.12 / 0.05), additive rims in the class's tint, the oldest stretched along
// the motion. Each copy is a hazard (it sorts with the bodies); they fade as soon as the move ends.
const TRAIL_A = [0.45, 0.25, 0.12, 0.05], TRAIL_GAP = 0.03;
class Trail {
  constructor(s, P, live, n = 4) {
    Object.assign(this, { s, P, live, h: [], t: 0 });
    for (let i = 0; i < n; i++) s.world.addHazard(new TrailCopy(this, i));
  }
  tick(dt) {
    const L = this.s.lastArt;
    this.t += dt;
    if (L && L.a && L.a.img) this.h.push({ t: this.t, x: this.s.x, y: this.s.y, L: { ...L }, fr: L.a.frame || 0 });
    if (this.h.length > 30) this.h.shift();
  }
  at(back) { const T = this.t - back; for (let i = this.h.length - 1; i >= 0; i--) if (this.h[i].t <= T + 1e-4) return this.h[i]; return null; }
}
class TrailCopy {
  constructor(tr, i) { Object.assign(this, { tr, i, r: null, nx: null, x: tr.s.x, y: tr.s.y, f: 0, life: 0 }); }
  get depth() { return this.x + this.y - 0.03; }
  update(dt) {
    const tr = this.tr, live = tr.live() && !tr.s.dead;
    this.life += dt;
    if (live) { const r = tr.at(TRAIL_GAP * (this.i + 1)); if (r) { this.r = r; this.nx = tr.at(TRAIL_GAP * this.i); this.x = r.x; this.y = r.y; } }
    else this.f += dt;
    return this.f < 0.12 && this.life < 4;
  }
  draw(ctx) {
    const r = this.r, a = TRAIL_A[this.i] * (1 - this.f / 0.12);
    if (!r || a <= 0.01) return;
    const L = r.L, A = L.a, img = rimArt(A.img, this.tr.P.ghost, L.k);
    if (!img) return;
    ctx.save();
    ctx.translate(L.x, L.y);
    const nx = this.nx && this.nx.L, st = this.i >= 2 ? 1 + 0.25 * (this.i - 1) : 1;
    if (st > 1 && nx) { // stretched back along the motion, about the body's middle
      const dx = nx.x - L.x, dy = nx.y - L.y, dl = Math.hypot(dx, dy);
      if (dl > 0.5) { const ux = dx / dl, uy = dy / dl, e = st - 1, m = L.mid || 28; ctx.translate(-ux * e * 8, -m - uy * e * 8); ctx.transform(1 + e * ux * ux, e * ux * uy, e * ux * uy, 1 + e * uy * uy, 0, 0); ctx.translate(0, m); }
    }
    if (L.ar) { ctx.translate(0, -L.mid); ctx.rotate(L.ar); ctx.translate(0, L.mid); }
    if (L.flip) ctx.scale(-1, 1);
    if (L.rot) ctx.rotate(L.rot);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * fxK();
    const sc = img._s || 1;
    ctx.drawImage(img, r.fr * A.cw * sc, 0, A.cw * sc, A.ch * sc, -A.ax * L.k, -A.ay * L.k, A.cw * L.k, A.ch * L.k);
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
// Lines the body leaves hanging in the air behind it (world px, still): bright at the front, thinning back, fading.
class SpeedLines {
  constructor(P) { Object.assign(this, { P, list: [], fed: 0, t: 0, add: false }); }
  line(x, y, dx, dy, len, w, life) { if (this.list.length < 40) this.list.push({ x, y, dx, dy, len, w, life, t: 0 }); }
  feed(s, ang, n = 1) { // the body moving along tile angle ang
    this.fed = this.t;
    const [ux, uy] = scr(ang), ul = Math.hypot(ux, uy), dx = ux / ul, dy = uy / ul, L = s.lastArt, bx = L ? L.x : isoX(s.x, s.y), by = L ? L.y : isoY(s.x, s.y) - (s.z || 0);
    for (let i = 0; i < n; i++) {
      const off = rand(-13, 13), z = rand(6, 50);
      this.line(bx - dy * off + dx * rand(-4, 6), by - z + dx * off * 0.5, dx, dy, rand(22, 46), rand(1.3, 2.2), rand(0.14, 0.24));
    }
  }
  update(dt) {
    this.t += dt;
    for (const l of this.list) l.t += dt;
    this.list = this.list.filter((l) => l.t < l.life);
    return this.list.length > 0 || this.t - this.fed < 0.1;
  }
  draw(ctx) {
    const P = this.P;
    for (const l of this.list) {
      const k = l.t / l.life, a = (1 - k) * (1 - k), len = l.len * (1 - 0.6 * k), x1 = l.x, y1 = l.y, x0 = x1 - l.dx * len, y0 = y1 - l.dy * len;
      sliver(ctx, x0, y0 + 1, x1, y1 + 1, l.w * 0.9, 'source-over', P.dark, 0.3 * a);
      sliver(ctx, x0, y0, x1, y1, l.w * 0.7, 'lighter', P.lit, 0.55 * a * fxK());
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
// The leap's streak: a ribbon through the body's past spots in the air, tapering back, cut off from the tail on landing.
class LeapTrail {
  constructor(lp, P) { Object.assign(this, { lp, P, p: [], t: 0, add: false }); }
  update(dt) {
    this.t += dt;
    const s = this.lp.src, L = s.lastArt;
    if (dt <= 0) return true; // (a paused frame)
    if (!this.lp.done && !s.dead && L) { this.p.unshift(L.x, L.y - (L.mid || 30) * 0.9); if (this.p.length > 40) this.p.length = 40; }
    else if (this.p.length) this.p.length = Math.max(0, this.p.length - 4);
    return this.p.length >= 4 || (!this.lp.done && this.t < 2);
  }
  draw(ctx) {
    const p = this.p, n = p.length / 2, P = this.P;
    if (n < 2) return;
    ctx.lineCap = 'round';
    for (const [op, col, w, a] of [['source-over', P.dark, 8, 0.18], ['lighter', P.deep, 11, 0.4], ['lighter', P.edge, 3, 0.7]]) {
      ctx.globalCompositeOperation = op; ctx.strokeStyle = col;
      for (let i = 0; i < n - 1; i++) {
        const f = 1 - i / (n - 1);
        ctx.globalAlpha = a * f * (op === 'lighter' ? fxK() : 1); ctx.lineWidth = Math.max(0.6, Math.round(w * f * 2) / 2);
        ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1]); ctx.lineTo(p[i * 2 + 2], p[i * 2 + 3]); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- the swings
/** which side the first blow starts from: the side his weapon is on (+1: the aim's +90 side), else from above */
function weaponSide(p, a) {
  const [ox, oy] = castOrigin(p, a), wx = isoX(ox, oy) - isoX(p.x, p.y), sw = Math.abs(wx) > 1 ? Math.sign(wx) : p.flip ? -1 : 1;
  const [ax, ay] = scr(a + Math.PI / 2), [bx, by] = scr(a - Math.PI / 2);
  return ax * sw - ay * 0.4 >= bx * sw - by * 0.4 ? 1 : -1;
}
/** the smear's pivot: part way from his body to the weapon in his hand (the inner edge then reaches the hand) */
function pivot(p, a, f = 0.45) { const [x, y] = castOrigin(p, a); return { ox: (x - p.x) * f, oy: (y - p.y) * f }; }
function slash(p, a, range, arc, P, k, side, fx, fin, n, big) { // (a big blow, Executioner's, swings wider and fatter)
  const axe = fx === 'axe', scythe = fx === 'blade', h = Math.min(Math.PI * 0.96, arc / 2 + 0.14), kk = Math.min(1.2, k), r = range * (fin ? 1.1 : 1.02) * (0.9 + 0.1 * kk) * (big ? 1.12 : 1);
  const sweep = clamp(0.05 + h * 0.025, 0.065, 0.1) * (axe ? 1.15 : 1), fl = n >= 3 && !fin; // a flurry's blows are quick so each one reads on its own
  const S = smear({ p, a, r, a0: side * h, a1: -side * h, pal: P, k, sweep, hold: fl ? 0.035 : 0.06, fade: fl ? 0.085 : 0.13 + (scythe ? 0.05 : 0) + (big ? 0.07 : 0), z: weaponZ(p, a), T: side * (axe ? 28 : 18) * (0.7 + 0.3 * Math.min(1.2, k)), // (a slant: high on the weapon side, low across)
    th: Math.min(0.74, (axe ? 0.7 : scythe ? 0.52 : 0.64) * (0.88 + 0.12 * kk) * (fl ? 0.85 : 1) * (big ? 1.08 : 1)), span: 0.95, pf: full, ...pivot(p, a),
    ghost: P.blood ? (fl ? 0.3 : big ? 0.62 : 0.46) : 0 }); // (blood leaves a dark crescent hanging where the edge went)
  contacts(p, a, range, arc, P, k, { a0: side * h, a1: -side * h, sweep, slant: side * 0.3, stop: P.blood && big && n === 1 ? 0.035 : 0 });
  if (P.blood) after(sweep * 0.55, () => { // blood flung off the edge along the swing: dark drops on gravity
    for (let i = 0; i < fxN(big ? 16 : 8); i++) {
      const q = side * h * (1 - 2 * rand(0.2, 1)), [x, y, z] = S.tileAt(q), d = a + q - side * Math.PI / 2 + rand(-0.3, 0.3), v = rand(1.8, 4.6);
      spawn({ type: 'spark', x, y, z, vx: Math.cos(d) * v, vy: Math.sin(d) * v, vz: rand(20, 90), g: 440, drag: 1.2, life: rand(0.35, 0.6), size: rand(1.3, 2.2), len: 6, ramp: ['#c01020', '#7a0a14', '#3a0408', '#240205'], add: false });
    }
  });
}
function spin(p, a, range, arc, P, k, side) { // a whole turn whatever the hit arc: a ring smear, full-bodied, lit at its head
  const r = Math.min(1.65, range * 0.88), sweep = 0.15, z = weaponZ(p, a) - 6, a1 = -side * 0.7, a0 = a1 + side * TAU * 1.06; // the head ends just past the foes
  smear({ p, a, r, a0, a1, pal: P, k, sweep, fade: 0.16, z, T: side * 5, th: 0.46, span: 0.88, seg: 40, pf: heavy });
  const x = p.x, y = p.y, R = range; // the reach marked low on the floor
  addFx({ t: 0, add: false, update(dt) { this.t += dt; return this.t < 0.32; }, draw(ctx) {
    const g = easeOut3(Math.min(1, this.t / 0.18)), al = 0.3 * (1 - this.t / 0.32);
    onFloor(ctx, x, y, R + 0.2, () => { ctx.globalCompositeOperation = 'lighter'; ring(ctx, isoX(x, y), isoY(x, y), R * R2PX * (0.75 + 0.25 * g), P.rim, al); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  } }, 'ground');
  for (let i = 0; i < fxN(6); i++) { const q = rand(TAU); dust(p.x + Math.cos(q) * r * 0.8, p.y + Math.sin(q) * r * 0.8, 1, q + side * 1.2, 0.4, 1.2, 5); }
  contacts(p, a, range, arc >= TAU * 0.95 ? TAU : arc, P, k * 0.85, { a0, a1, sweep, max: 4, slant: side * 0.2, soft: true });
}
function smash(p, a, range, P, k, side, exp) {
  const r = range * 0.76, a0 = 2.1, a1 = -0.8, z = 36, rz = 52, sweep = 0.1;
  smear({ p, a, r, a0, a1, vert: true, rz, side, z, pal: P, k: k * 1.1, th: 0.56, sweep, hold: 0.05, fade: 0.16, span: 1, pf: heavy, ...pivot(p, a, 0.3) });
  const cu = Math.cos(a1) * r, sv = Math.sin(a1) * r * 0.35 * side, w = p.world;
  const hx = p.x + Math.cos(a) * cu - Math.sin(a) * sv, hy = p.y + Math.sin(a) * cu + Math.cos(a) * sv;
  after(sweep * 0.92, () => groundHit(w, hx, hy, P, k, exp));
  contacts(p, a, range, 1.3, P, k, { delay: sweep * 0.85, cut: Math.PI / 2 + side * 0.35, dir: a, up: 1.4 });
}
function palm(p, a, range, P, k, side, big) {
  const lat = side * 0.15;
  addFx(new Thrust(p, a, range * 0.5, P, k * 0.7, { lat, dur: 0.15, ext: 0.04, wake: false, w: 2.5 }));
  addFx(new Front(p, a, range, P, k, { lat, big }));
  contacts(p, a, range, 1.4, P, k, { delay: 0.04, dir: a, round: true });
}
// A flurry of fists (the Monk's multi-hit blows): before each blow 3-4 knuckle streaks (thick-to-thin, ~10 px, the
// knuckles' spacing apart) shoot in toward the foe, alternating left and right of his line; on contact a small flash that
// holds full size for two frames (the blow's pop) before it shrinks, a tight ring and four short impact ticks thrown out
// round it. The finisher is twice the size with a shock ring and a beat of real hit-stop. No gold spark showers.
/** a crisp 4-point flare (whole-pixel spikes the soft star sprite can't give at 10 px): long across, a little shorter up */
function flare4(ctx, x, y, R, col, a, rot = 0) {
  if (R <= 0.5 || a <= 0.01) return;
  const c = Math.cos(rot), s = Math.sin(rot), w = R * 0.17, P = (u, v) => ctx.lineTo(x + u * c - v * s, y + u * s + v * c);
  ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
  P(R, 0); P(w, w); P(0, R * 0.8); P(-w, w); P(-R, 0); P(-w, -w); P(0, -R * 0.8); P(w, -w); ctx.closePath(); ctx.fill();
}
/** a teardrop from a point at (tx, ty) to a round head of half-width w at (hx, hy): thick at the head, thin behind */
function drop(ctx, tx, ty, hx, hy, w) {
  const dx = hx - tx, dy = hy - ty, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy * w, ny = ux * w;
  ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx + nx, hy + ny);
  ctx.quadraticCurveTo(hx + nx + ux * w * 1.1, hy + ny + uy * w * 1.1, hx + ux * w, hy + uy * w);
  ctx.quadraticCurveTo(hx - nx + ux * w * 1.1, hy - ny + uy * w * 1.1, hx - nx, hy - ny); ctx.closePath();
}
const KNUCKLES = [[-4.5, 9, 0.6], [-1.5, 13, 1], [1.5, 12, 0.95], [4.5, 8, 0.55]], KNUCKLES3 = [[-3, 10, 0.7], [0, 13, 1], [3, 10, 0.7]]; // lateral px, length px, weight
class Knock {
  constructor(p, a, at, P, j, big, delay) {
    const [ox, oy, oz] = castOrigin(p, a), sd = j % 2 ? -1 : 1, lat = big ? 0 : sd * 0.12;
    const H = at.c ? bodyH(at.c) : 44;
    Object.assign(this, { p, a, P, big, sd, t: -delay, add: false, fired: false, c: at.c, x: at.x, y: at.y, z: clamp(H * 0.55, 14, 48) + (big ? 0 : rand(-6, 6)),
      fx: ox - p.x - Math.sin(a) * lat, fy: oy - p.y + Math.cos(a) * lat, fz: clamp(oz, 16, 40), sl: big ? 0 : sd * rand(6, 10), rot: rand(-0.25, 0.25), life: big ? 0.3 : 0.16, hit: big ? 0.06 : 0.05,
      kn: G.touch ? 3 : 4, tick: rand(TAU) });
    const [vx, vy] = scr(a + Math.PI / 2), vl = Math.hypot(vx, vy) || 1;
    this.nx = vx / vl; this.ny = vy / vl;
  }
  pts() { // where the streaks start (part way from the fist) and the impact point on the foe
    const ix = isoX(this.x, this.y) + this.nx * this.sl, iy = isoY(this.x, this.y) - this.z + this.ny * this.sl * 0.5;
    const fx = isoX(this.p.x + this.fx, this.p.y + this.fy), fy = isoY(this.p.x + this.fx, this.p.y + this.fy) - this.fz;
    return [fx + (ix - fx) * 0.35, fy + (iy - fy) * 0.35, ix, iy];
  }
  update(dt) {
    this.t += dt;
    if (this.t >= this.hit && !this.fired) {
      this.fired = true;
      if (this.c && !this.c.dead) { this.x = this.c.x; this.y = this.c.y; }
      if (this.big) { sparks(this.x, this.y, this.z, this.a, fxN(5), this.P, 0.8, 1.1, 1.1); camera.shake(2); hitStop(0.04); }
      else camera.shake(0.6);
    }
    if (this.t >= this.hit && this.t < this.hit + 0.05) light(this.x, this.y, this.big ? 1.6 : 1, this.big ? 0.7 : 0.4, this.z, this.P.glow);
    return this.t < this.hit + this.life;
  }
  draw(ctx) {
    const t = this.t, P = this.P, B = this.big ? 1.5 : 1;
    if (t < 0) return;
    const [sx, sy, ix, iy] = this.pts(), dx = ix - sx, dy = iy - sy, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    if (t < this.hit + 0.04) { // the knuckle streaks: shot in toward the foe, then swallowed into the impact
      const fa = 1 - smooth(this.hit, this.hit + 0.04, t);
      for (let q = 0; q < this.kn; q++) {
        const [lo, len0, wt] = (this.kn === 3 ? KNUCKLES3 : KNUCKLES)[q], st = q * 0.006;
        const hp = easeOut3(clamp((t - st) / (this.hit - st), 0, 1)), len = len0 * B * (1 - 0.7 * (1 - fa)), off = lo * B * (0.7 + 0.3 * hp);
        if (hp <= 0) continue;
        const hx = sx + dx * hp - ux * 3 * B + nx * off, hy = sy + dy * hp - uy * 3 * B + ny * off, tx = hx - ux * len, ty = hy - uy * len, w = (1.1 + 0.9 * wt) * B;
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * fa; ctx.fillStyle = P.dark; drop(ctx, tx, ty + 1.5, hx, hy + 1.5, w * 1.15); ctx.fill();
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.75 * fa * wt * fxK(); ctx.fillStyle = P.rim; drop(ctx, tx, ty, hx, hy, w); ctx.fill();
        ctx.globalAlpha = 0.9 * fa * fxK(); ctx.fillStyle = P.edge; drop(ctx, tx + ux * len * 0.4, ty + uy * len * 0.4, hx, hy, w * 0.45); ctx.fill();
      }
    }
    const u = t - this.hit;
    if (u >= 0) {
      const hold = 0.035, g = u < hold ? 1 : 1 - smooth(hold, this.life, u), f = 1 - smooth(hold, this.life * 0.85, u), R = (this.big ? 15 : 7) * (0.35 + 0.65 * g);
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, ix, iy, R * 1.2, P.rim, 0.22 * f);
      flare4(ctx, ix, iy, R * 1.3, P.rim, 0.85 * f * fxK(), this.rot);
      flare4(ctx, ix, iy, R * 0.7, '#fff4dc', 0.95 * f * fxK(), this.rot);
      const q = easeOut3(Math.min(1, u / (this.big ? 0.13 : 0.07))), f2 = 1 - smooth(0.02, this.big ? 0.26 : 0.13, u), r = (this.big ? 6 : 3) + (this.big ? 22 : 9) * q;
      if (f2 > 0) {
        for (const [op, col, a, lw, o] of [['source-over', P.dark, 0.3, this.big ? 3 : 2, 1], ['lighter', P.rim, 0.8 * fxK(), 2, 0], ['lighter', P.edge, 0.5 * fxK(), 1, 0]]) { // the pop's tight ring
          ctx.globalCompositeOperation = op; ctx.globalAlpha = a * f2; ctx.strokeStyle = col; ctx.lineWidth = lw;
          for (let m = 0; m < 3; m++) { const a0 = this.tick + m * (TAU / 3) + 0.3; ctx.beginPath(); ctx.ellipse(ix, iy + o, r, r * 0.62, Math.atan2(uy, ux) * 0.25, a0, a0 + TAU / 3 - 0.75 + 0.2 * Math.sin(m * 2.1 + this.tick)); ctx.stroke(); }
        }
        for (let m = 0; m < 4; m++) { // four short impact ticks thrown out round it, thick at their outer end
          const qa = this.tick + m * (TAU / 4) + (m % 2) * 0.3, r0 = r * 0.9 + 2, r1 = r0 + (this.big ? 10 : 6) * (0.4 + 0.6 * q), ca = Math.cos(qa), sa = Math.sin(qa) * 0.7;
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85 * f2 * fxK(); ctx.fillStyle = P.edge;
          drop(ctx, ix + ca * r0, iy + sa * r0, ix + ca * r1, iy + sa * r1, this.big ? 1.5 : 1); ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    const u = this.t - this.hit;
    if (u < 0 || u > 0.05) return;
    const [, , ix, iy] = this.pts();
    hot(ctx, ix, iy, this.big ? 3.5 : 2, '#ffffff', 0.85 * (1 - u / 0.05));
    ctx.globalAlpha = 1;
  }
}
function fists(p, a, range, arc, P, k, i, n, fin) {
  const w = p.world;
  if (!w) return;
  const list = coneTargets(w, p.team, p.x, p.y, a, range + 0.25, arc / 2).filter((c) => !c.dead).sort((u, v) => Math.hypot(u.x - p.x, u.y - p.y) - Math.hypot(v.x - p.x, v.y - p.y));
  const c = list[0], at = c ? { c, x: c.x, y: c.y } : { c: null, x: p.x + Math.cos(a) * range * 0.7, y: p.y + Math.sin(a) * range * 0.7 };
  const per = fin ? 1 : n <= 3 ? 2 : 1;
  for (let s = 0; s < per; s++) addFx(new Knock(p, a, at, P, i * 2 + s, fin, s * 0.042));
}
// The Slime Lord comes down with his whole body: a flat sheet of goo spreads 1.2 tiles from where he lands, its edge a
// squashed blue wave crest (a dark lip under it, a wet glint along its far side), droplets thrown out on arcs.
class GooWave {
  constructor(x, y, R, P) { Object.assign(this, { x, y, R, P, t: 0, dur: 0.62, add: false, seed: rand(50) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  path(ctx, X, Y, r, oy = 0, crest = 0) { // crest > 0: a band whose thickness swells toward the front (screen down)
    ctx.beginPath();
    const rr = (q) => r * (1 + 0.1 * noise1(q * 2.2, this.seed) + 0.03 * Math.sin(q * 5 + this.t * 9));
    for (let i = 0; i <= 32; i++) { const q = (i / 32) * TAU, R = rr(q); ctx.lineTo(X + Math.cos(q) * R, Y + Math.sin(q) * R * ISO + oy); }
    if (crest) for (let i = 32; i >= 0; i--) { const q = (i / 32) * TAU, R = rr(q) - crest * (0.6 + 0.4 * Math.sin(q)); ctx.lineTo(X + Math.cos(q) * R, Y + Math.sin(q) * R * ISO + oy - crest * 0.5); }
    ctx.closePath();
  }
  draw(ctx) {
    const t = this.t, g = easeOut3(Math.min(1, t / 0.34)), f = 1 - smooth(0.3, this.dur, t), P = this.P, X = isoX(this.x, this.y), Y = isoY(this.x, this.y);
    if (f <= 0) return;
    const r = this.R * R2PX * (0.25 + 0.75 * g), cw = Math.max(3, r * 0.16 * (1 - 0.4 * g));
    onFloor(ctx, this.x, this.y, this.R + 0.2, () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.32 * f; ctx.fillStyle = P.film; this.path(ctx, X, Y, r - cw * 0.5); ctx.fill(); // the thin sheet left behind
      if (g > 0.35) { ctx.globalAlpha = 0.35 * f; ctx.strokeStyle = P.mid; ctx.lineWidth = 1.5; this.path(ctx, X, Y, r * 0.62); ctx.stroke(); } // a ripple trailing it
      ctx.globalAlpha = 0.5 * f; ctx.strokeStyle = P.dark; ctx.lineWidth = 2; this.path(ctx, X, Y, r, 1.5); ctx.stroke(); // the lip's shadow
      ctx.globalAlpha = 0.75 * f; ctx.fillStyle = P.mid; this.path(ctx, X, Y, r, 0, cw * 1.6); ctx.fill(); // the crest, fatter in front
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * f * fxK(); ctx.strokeStyle = P.rim; ctx.lineWidth = Math.max(1, cw * 0.4); this.path(ctx, X, Y, r - cw * 0.3, -cw * 0.55); ctx.stroke();
      ctx.globalAlpha = 0.75 * f * fxK(); ctx.strokeStyle = P.edge; ctx.lineWidth = 1; // the wet glint on the far side
      ctx.beginPath(); ctx.ellipse(X, Y - cw * 0.7, r * 0.96, r * ISO * 0.96, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function slam(p, a, range, P, k) {
  const d = range * 0.55, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d, G2 = { ...P, film: mixHex(P.body, '#000000', 0.2) };
  after(0.05, () => {
    if (!p.world || !p.world.map.isFloor(x, y)) return;
    addFx(new GooWave(x, y, 1.2 * Math.min(1.2, k), G2), 'ground');
    for (let i = 0; i < fxN(14); i++) { // droplets on arcs
      const q = rand(TAU), s = rand(1.6, 3.6);
      spawn({ type: 'spark', x: x + Math.cos(q) * 0.2, y: y + Math.sin(q) * 0.2, z: 4, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(70, 150), g: 420, drag: 0.5, life: rand(0.4, 0.65), size: rand(2, 3), len: 2.5, ramp: [P.edge, P.rim, P.mid, P.body], add: false });
    }
    light(x, y, 2, 0.5, 6, P.glow);
    camera.shake(2 + k);
  });
}
function thrust(p, a, range, P, k, side, lance, n, i) {
  const lat = n > 1 ? side * (0.06 + 0.05 * (i % 3)) : 0, jit = n > 1 && i < n - 1 ? rand(-0.06, 0.06) : 0;
  addFx(new Thrust(p, a + jit, range, P, k, { lat, lance }));
  contacts(p, a, range, 0.7, P, k, { delay: 0.045, cut: sAng(a) + side * 0.25, dir: a });
}

// ---------------------------------------------------------------- the blood blows, each its own shape
// Executioner a heavy vertical chop into the floor (a gash and a fan of splatter left there, drops still falling);
// Massacre a wide flurry of thin crossing arcs; Blood Strike the Death Knight's heavy diagonal, a long crimson after-image
// and the leech drawn back into him; Hemorrhage a quick flick and arterial spurts out of each foe.
const firstFoes = (p, a, range, arc, max = 2) => (p.world ? coneTargets(p.world, p.team, p.x, p.y, a, range + 0.25, arc / 2).filter((c) => !c.dead).slice(0, max) : []);
function bloodPal(id, o) { return PALS[id] || (PALS[id] = { ...palOf('blood'), ...o }); }
function chop(p, a, range, k, side) {
  const P = bloodPal('exe', { edge: '#ff6070', core: '#ffe0e8', edgeW: 3.5, hotW: 1.6, midW: 13, ghostLit: '#a00c1a' });
  const r = range * 0.84, a0 = 2.3, a1 = -0.85, z = 40, rz = 66, sweep = 0.1;
  smear({ p, a, r, a0, a1, vert: true, rz, side, z, pal: P, k: k * 1.15, th: 0.62, sweep, hold: 0.07, fade: 0.2, span: 1, pf: heavy, ghost: 0.75, ...pivot(p, a, 0.3) });
  const cu = Math.cos(a1) * r, sv = Math.sin(a1) * r * 0.35 * side, w = p.world;
  const hx = p.x + Math.cos(a) * cu - Math.sin(a) * sv, hy = p.y + Math.sin(a) * cu + Math.cos(a) * sv;
  contacts(p, a, range, 1.3, P, k, { delay: sweep * 0.85, cut: Math.PI / 2 + side * 0.2, dir: a, up: 1.4, stop: 0.045 });
  after(sweep * 0.85, () => {
    for (const c of firstFoes(p, a, range, 1.3)) addFx(new HitFlash(c, clamp(bodyH(c) * 0.5, 12, 60), clamp(bodyH(c) * 0.32, 8, 22), 1, sAng(a) + Math.PI / 2));
    if (!w || !w.map.isFloor(hx, hy)) return;
    const gx = hx - Math.cos(a) * 0.22, gy = hy - Math.sin(a) * 0.22, wd = addFx(new FloorWound(gx, gy, a, Math.min(1.25, k)), 'ground');
    dripInto(wd, gx - Math.cos(a) * 0.25, gy - Math.sin(a) * 0.25, 44, 12, 0.45);
    chips(hx, hy, 5); light(hx, hy, 1.8, 0.45, 6, '#a00c1a'); camera.shake(3 + k);
  });
}
function flurry(p, a, range, arc, k, side, i, fin) { // Massacre: thin arcs crossing, a flat sweep then a down-cut, lit after-images
  const P = bloodPal('mas', { ghostLit: '#b00c1c', edgeW: 2.5 }), sweep = 0.07, aa = a + (fin ? 0 : rand(-0.12, 0.12)), down = i % 2 === 1;
  if (down) { // a slanting down-cut across the last sweep
    const a0 = 2.1, a1 = -0.7;
    smear({ p, a: aa, r: range * 0.92 * (fin ? 1.1 : 1), a0, a1, vert: true, rz: 50, side: -side, z: 34, pal: P, k, th: fin ? 0.5 : 0.34, sweep, hold: 0.05, fade: 0.15, span: 1, pf: full, ghost: fin ? 0.65 : 0.45, ...pivot(p, a, 0.3) });
    contacts(p, a, range, arc, P, k, { delay: sweep * 0.8, cut: Math.PI / 2 - side * 0.5, dir: a, stop: fin ? 0.03 : 0 });
    return;
  }
  const h = Math.min(Math.PI * 0.96, arc / 2 + 0.4), r = range * (1.0 + 0.06 * (i % 3)) * (fin ? 1.1 : 1);
  smear({ p, a: aa, r, a0: side * h, a1: -side * h, pal: P, k, sweep, hold: 0.05, fade: fin ? 0.18 : 0.15, z: weaponZ(p, a), T: side * 26, th: fin ? 0.5 : 0.32, span: 0.95, pf: full, ...pivot(p, a), ghost: fin ? 0.65 : 0.45 });
  contacts(p, a, range, arc, P, k, { a0: side * h, a1: -side * h, sweep, slant: side * 0.3, stop: fin ? 0.03 : 0 });
}
function diag(p, a, range, arc, k, side) { // Blood Strike: the Death Knight's heavy diagonal, a long crimson after-image, the leech
  const P = bloodPal('dk', { edgeW: 3, hotW: 1.2, midW: 12, ghostLit: '#c01020' }), h = Math.min(Math.PI * 0.9, arc / 2 + 0.1), r = range * 1.08, sweep = 0.09;
  smear({ p, a, r, a0: side * h, a1: -side * h, pal: P, k: k * 1.1, sweep, hold: 0.07, fade: 0.18, z: weaponZ(p, a) + 6, T: side * 40, th: 0.74, span: 0.95, pf: full, ...pivot(p, a), ghost: 0.85 });
  contacts(p, a, range, arc, P, k, { a0: side * h, a1: -side * h, sweep, slant: side * 0.55, stop: 0.03 });
  after(sweep * 0.8, () => { for (const c of firstFoes(p, a, range, arc, 3)) addFx(new Leech(c, p, clamp(bodyH(c) * 0.5, 12, 60))); });
}
function hemorrhage(p, a, range, arc, k, side) { // a quick flick of the dagger; the foes it opens spurt
  const P = palOf('blood');
  smear({ p, a, r: range * 0.78, a0: side * 0.9, a1: -side * 0.9, pal: P, k: k * 0.8, sweep: 0.055, hold: 0.025, fade: 0.08, z: weaponZ(p, a), T: side * 10, th: 0.3, span: 0.9, pf: full, ...pivot(p, a) });
  const foes = firstFoes(p, a, range, arc, 3);
  for (let j = effects.length - 1, n = 0; j >= 0 && n < 12; j--, n++) { // her class's straight cut line on this hit: the spurts replace it
    const e = effects[j];
    if (e instanceof CutLine && e.t === 0 && foes.some((c) => c.x === e.x && c.y === e.y)) e.dur = e.t = -1;
  }
  after(0.03, () => { for (const c of foes) addFx(new Spurts(c, p, clamp(bodyH(c) * 0.55, 24, 60), k)); });
}

/** every melee strike of the hero's skills (skillrun.js 'melee'): true = drawn here */
function meleeHook(p, a, range, arc, fx, E, i, sk, el) {
  if (!isHero(p) || !sk || sk.classId === 'arcane_sorcerer') return false;
  const m = sk.m || {}, cls = sk.classId, n = Math.max(1, m.n || 1), P = palOf(el, cls);
  const fin = n > 1 && i === n - 1, k = n === 1 ? 1 : fin ? 1.2 : 0.95 - 0.2 * (i / (n - 1)), side = weaponSide(p, a) * (i % 2 ? -1 : 1);
  const big = !!(m.cd || (m.dmg || 0) >= 2);
  if (cls === 'ninja' && m.nin) { contacts(p, a, range, arc, P, k, { delay: 0.05, slant: side * 0.3 }); return true; } // his katana's own crescents (game/ninja.js)
  if (el === 'blood') {
    const id = cls + ':' + sk.name;
    if (id === 'barbarian:Executioner') { chop(p, a, range, k, side); return true; }
    if (id === 'barbarian:Massacre') { flurry(p, a, range, arc, k, side, i, fin); return true; }
    if (id === 'death_knight:Blood Strike') { diag(p, a, range, arc, k, side); return true; }
    if (id === 'rogue:Hemorrhage') { hemorrhage(p, a, range, arc, k, side); return true; }
  }
  switch (fx) {
    case 'smash':
      if (cls === 'slime_lord') slam(p, a, range, P, k);
      else if (cls === 'monk' && n > 1) fists(p, a, range, arc, P, k, i, n, fin);
      else if (cls === 'monk' || cls === 'totem_master' || cls === 'lancer' || cls === 'rogue') palm(p, a, range, P, k * (big ? 1.25 : 1), side, big);
      else smash(p, a, range, P, k * (big ? 1.15 : 1), side, !!m.exp);
      break;
    case 'thrust': thrust(p, a, range, P, k * (big ? 1.15 : 1), side, !!m.lance, n, i); break;
    case 'spin': spin(p, a, range, arc, P, k, side); break;
    case 'claw': addFx(new Rakes(p, a, range, P, k, side)); contacts(p, a, range, arc, P, k, { delay: 0.04, cut: sAng(a) + side * 1.15, dir: a }); break;
    case 'bite': addFx(new Jaws(p, a, range, P, k)); contacts(p, a, range, arc, P, k, { delay: 0.075, dir: a, round: true }); break;
    default: slash(p, a + (n > 1 && !fin ? rand(-0.12, 0.12) : 0), range, arc, P, k * (big ? 1.12 : 1), side, fx, fin, n, big);
  }
  return true;
}

// ---------------------------------------------------------------- dashes and leaps
function kick(x, y, ang, P, k = 1) { // the push-off: dust thrown back, grit, a scuff behind the start
  dust(x, y, 7 * k, ang + Math.PI, 0.9, 2.4);
  chips(x, y, 3 * k, 0.7);
  addFx(new Skid(x, y, ang, P, 0.45), 'ground');
}
function dashTick(d, dt) {
  const s = d.src;
  if (!isHero(s) || s.classId === 'arcane_sorcerer') return false; // (the Astronomer's Shooting Star is his cosmos')
  if (dt <= 0) return true; // (a paused frame)
  const P = palOf(d.el, s.classId);
  let M = d._mfx;
  if (!M) {
    M = d._mfx = { lx: s.x, ly: s.y, ang: d.ang, lines: addFx(new SpeedLines(P)), tr: ownShadows(s) || !s.world ? null : new Trail(s, P, () => s.channel === d) };
    kick(s.x, s.y, d.ang, P);
  }
  if (M.ang !== d.ang) { M.ang = d.ang; kick(s.x, s.y, d.ang, P, 0.6); } // a multi-dash turns: a new push-off
  if (M.tr) M.tr.tick(dt);
  M.lines.feed(s, d.ang, G.touch ? 1 : 2);
  if (d.el !== 'phys' && Math.random() < 0.5) spawn({ type: 'ember', x: s.x + rand(-0.15, 0.15), y: s.y + rand(-0.15, 0.15), z: rand(10, 44), vx: -Math.cos(d.ang) * 1.5, vy: -Math.sin(d.ang) * 1.5, vz: rand(10, 40), drag: 2, life: rand(0.25, 0.45), size: rand(0.8, 1.3), ramp: P.spark, add: true, seed: rand(TAU) });
  const moved = Math.hypot(s.x - M.lx, s.y - M.ly) > 1e-4;
  M.lx = s.x; M.ly = s.y;
  if (d.left <= 0.01 || (!moved && d.t > dt * 1.5)) { // the brakes: a skid and dust thrown ahead
    dust(s.x, s.y, 6, d.ang, 1.1, 1.8, 5);
    addFx(new Skid(s.x, s.y, d.ang, P), 'ground');
  }
  return true;
}
function dashHit(d, c) {
  if (!isHero(d.src)) return false;
  const P = palOf(d.el, d.src.classId), side = Math.random() < 0.5 ? -1 : 1;
  addFx(new Impact(c, sAng(d.ang) + side * 0.75, d.ang, P, 1, 0, { up: 1 }));
  return true;
}
// A leap comes down like a small earthquake: a crack burst opens under his feet (jagged seams, hot in the class's tint for a
// moment, then dark), a dust front rolls out low to the blast's radius (a ragged band, not a ring; clipped to the floor),
// chunks of floor are kicked up high on parabolas with their own shadows, dust billows round it, a beat of hit-stop and a
// bump; the blast hooks add their own ground slam (spellfx_fire.js groundSlam).
class Landing {
  constructor(x, y, r, P) {
    Object.assign(this, { x, y, r, P, t: 0, dur: 1, add: false, seed: rand(50) });
    const n = 7, a0 = rand(TAU);
    this.legs = Array.from({ length: n }, (_, i) => { // each crack: a zig-zag of 3-4 legs out from the feet, a fork off one joint
      const q = a0 + (i / n) * TAU + rand(-0.3, 0.3), L = r * rand(0.5, 0.78), m = randi(3, 4), pts = [[0, 0]];
      for (let j = 1; j <= m; j++) { const d = (L * j) / m, qq = q + rand(-0.35, 0.35); pts.push([Math.cos(qq) * d, Math.sin(qq) * d]); }
      const fj = randi(1, m - 1), fq = q + (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 0.9), fl = L * rand(0.2, 0.35), [fx, fy] = pts[fj];
      return { pts, fork: [[fx, fy], [fx + Math.cos(fq) * fl, fy + Math.sin(fq) * fl]], w: rand(1.6, 2.6) };
    });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  seam(ctx, pts, w, grow, op, col, a, oy = 0) { // a crack polyline, tapering from w at its root to a point at its tip
    if (a <= 0.01) return;
    const X = isoX(this.x, this.y), Y = isoY(this.x, this.y), n = pts.length - 1, upto = grow * n;
    ctx.globalCompositeOperation = op; ctx.globalAlpha = a; ctx.fillStyle = col;
    for (let i = 0; i < n && i < upto; i++) {
      const f = Math.min(1, upto - i), [u0, v0] = pts[i], [u1, v1] = pts[i + 1], ex = u0 + (u1 - u0) * f, ey = v0 + (v1 - v0) * f;
      const ax = X + (u0 - v0) * HW, ay = Y + (u0 + v0) * HH + oy, bx = X + (ex - ey) * HW, by = Y + (ex + ey) * HH + oy;
      const w0 = w * (1 - i / n), w1 = w * (1 - (i + f) / n), dl = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / dl, ny = (bx - ax) / dl;
      ctx.beginPath(); ctx.moveTo(ax + nx * w0, ay + ny * w0); ctx.lineTo(bx + nx * w1, by + ny * w1); ctx.lineTo(bx - nx * w1, by - ny * w1); ctx.lineTo(ax - nx * w0, ay - ny * w0); ctx.closePath(); ctx.fill();
    }
  }
  draw(ctx) {
    const t = this.t, P = this.P, X = isoX(this.x, this.y), Y = isoY(this.x, this.y), r = this.r;
    const grow = easeOut3(Math.min(1, t / 0.07)), dark = 1 - smooth(0.45, this.dur, t), heat = 1 - smooth(0.04, 0.3, t);
    onFloor(ctx, this.x, this.y, r + 0.15, () => {
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * dark; ctx.fillStyle = '#0a0705'; // the dent under his feet
      ctx.beginPath(); ctx.ellipse(X, Y, r * R2PX * 0.24, r * R2PX * 0.24 * ISO, 0, 0, TAU); ctx.fill();
      for (const c of this.legs) { // the cracks: dark seams, a hot line in them for a moment, then a lit lip
        this.seam(ctx, c.pts, c.w + 1, grow, 'source-over', '#0a0604', 0.85 * dark);
        this.seam(ctx, c.fork, c.w * 0.6 + 0.6, grow, 'source-over', '#0a0604', 0.7 * dark);
        this.seam(ctx, c.pts, c.w * 0.5, grow, 'lighter', P.rim, 0.95 * heat * fxK());
        this.seam(ctx, c.pts, c.w * 0.22, grow, 'lighter', P.edge, 0.8 * heat * fxK());
        this.seam(ctx, c.pts, c.w * 0.5, grow, 'source-over', mixHex(DUST[0], '#ffffff', 0.15), 0.35 * dark * (1 - heat), -1);
      }
      if (heat > 0) { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, X, Y, r * R2PX * 0.4, P.rim, 0.35 * heat); }
      const g = easeOut3(clamp(t / 0.3, 0, 1)), f = 1 - smooth(0.12, 0.55, t), R = r * R2PX * (0.2 + 0.8 * g); // the dust front: a ragged band
      if (f > 0) {
        const path = (rr, oy) => { ctx.beginPath(); for (let i = 0; i <= 36; i++) { const q = (i / 36) * TAU, k = 1 + 0.09 * noise1(q * 2.6, this.seed) + 0.04 * noise1(q * 7, this.seed + 3); ctx.lineTo(X + Math.cos(q) * rr * k, Y + Math.sin(q) * rr * k * ISO + oy); } ctx.closePath(); };
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.3 * f; ctx.strokeStyle = DUST[3]; ctx.lineWidth = Math.max(2, 9 * (1 - g) + 3); path(R * 0.96, 1.5); ctx.stroke();
        ctx.globalAlpha = 0.5 * f; ctx.strokeStyle = DUST[1]; ctx.lineWidth = Math.max(1.5, 5 * (1 - g) + 2); path(R, 0); ctx.stroke();
        ctx.globalAlpha = 0.55 * f; ctx.strokeStyle = mixHex(DUST[0], P.rim, 0.2); ctx.lineWidth = 1; path(R * 1.01, -1.5); ctx.stroke();
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t < 0.035) { hot(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - 3, 3, '#ffffff', 0.7); ctx.globalAlpha = 1; } }
}
// floor chunks kicked up high from round his feet: angular slabs (a dark side, a lit top), spinning, a shadow each
class Chunks {
  constructor(x, y, r, n) {
    const d = (G.world && G.world.biome && G.world.biome.ambient && G.world.biome.ambient.color) || '#a09080', cols = [[mixHex(d, '#0c0907', 0.78), mixHex(d, '#2a241e', 0.5)], [mixHex(d, '#0c0907', 0.82), mixHex(d, '#2a241e', 0.6)]];
    Object.assign(this, { t: 0, life: 1.3, add: false, map: G.world && G.world.map });
    this.c = Array.from({ length: fxN(n) }, () => {
      const a = rand(TAU), s = r * rand(1.1, 2), m = randi(4, 5), a0 = rand(TAU), d0 = rand(0.25, 0.5);
      return { x: x + Math.cos(a) * d0, y: y + Math.sin(a) * d0, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(150, 240), rot: rand(TAU), vr: rand(-14, 14), s: rand(2, 3.6),
        pts: Array.from({ length: m }, (_, i) => { const th = a0 + ((i + rand(-0.3, 0.3)) / m) * TAU, q = rand(0.7, 1); return [Math.cos(th) * q, Math.sin(th) * q]; }), col: cols[randi(0, 1)] };
    });
  }
  update(dt) {
    this.t += dt;
    for (const c of this.c) {
      if (c.rest) continue;
      const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
      if (this.map && !this.map.isFloor(nx, ny)) { c.vx *= -0.3; c.vy *= -0.3; } else { c.x = nx; c.y = ny; }
      c.vz -= 620 * dt; c.z += c.vz * dt; c.rot += c.vr * dt;
      if (c.z <= 0) { c.z = 0; if (c.vz < -80 && !c.b) { c.vz *= -0.28; c.vx *= 0.4; c.vy *= 0.4; c.vr *= 0.4; c.b = 1; } else c.rest = true; }
    }
    return this.t < this.life;
  }
  draw(ctx) {
    const fade = Math.min(1, (this.life - this.t) * 3);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#060302';
    for (const c of this.c) { const gx = isoX(c.x, c.y), gy = isoY(c.x, c.y), h = Math.min(0.7, c.z / 150), s = c.s * (1.2 + h); ctx.globalAlpha = 0.45 * fade * (1 - h); ctx.beginPath(); ctx.ellipse(gx, gy + 0.5, s * 1.2, s * 0.55, 0, 0, TAU); ctx.fill(); }
    ctx.lineWidth = 1; ctx.strokeStyle = '#0c0806';
    for (const c of this.c) {
      const x = isoX(c.x, c.y), y = isoY(c.x, c.y) - c.z - c.s * 0.6, co = Math.cos(c.rot), si = Math.sin(c.rot), s = c.s;
      const path = (dx, dy, k, ky) => { ctx.beginPath(); c.pts.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo'](x + dx + (u * co - v * si) * s * 1.3 * k, y + dy + (u * si + v * co) * s * ky)); ctx.closePath(); };
      ctx.globalAlpha = fade; path(0, 0, 1, 1); ctx.fillStyle = c.col[0]; ctx.fill(); ctx.stroke();
      path(-s * 0.15, -s * 0.45, 0.86, 0.72); ctx.fillStyle = c.col[1]; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
function landing(lp, P) {
  const s = lp.src, x = s.x, y = s.y, r = Math.max(0.8, lp.r || 1.6);
  if (!s.world || !s.world.map.isFloor(x, y)) return;
  addFx(new Landing(x, y, r, P), 'ground');
  addFx(new Chunks(x, y, r, 8));
  for (let i = 0; i < fxN(16); i++) { // dust thrown out low round the front
    const q = (i / 16) * TAU + rand(-0.2, 0.2), sp = r * rand(2.4, 3.4);
    spawn({ type: 'puff', x: x + Math.cos(q) * 0.25, y: y + Math.sin(q) * 0.25, z: rand(0, 2), vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(4, 16), drag: 4.2, life: rand(0.6, 1),
      size: 7 + r * 2, size1: 14 + r * 6, ramp: DUST, alpha: 0.6, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.65 });
  }
  for (let i = 0; i < fxN(5); i++) { // and billowing up where he came down
    const q = rand(TAU);
    spawn({ type: 'puff', x: x + Math.cos(q) * 0.3, y: y + Math.sin(q) * 0.3, z: rand(2, 8), vx: Math.cos(q) * 0.5, vy: Math.sin(q) * 0.5, vz: rand(24, 50), drag: 2.5, life: rand(0.7, 1.1), size: 8 + r * 2, size1: 18 + r * 5, ramp: DUST, alpha: 0.45, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1) });
  }
  chips(x, y, 9, 1.4);
  light(x, y, 2 + r, 0.8, 8, P.glow);
  camera.shake(4);
  hitStop(0.045);
}
function leapTick(lp, dt) {
  const s = lp.src;
  if (!isHero(s)) return false;
  if (dt <= 0 && lp._mfx) return true;
  const P = palOf(lp.el, s.classId), own = lp.lance || ownShadows(s); // the Dragoon's lances and the Ninja's and Rogue's shadows are their own
  let M = lp._mfx;
  if (!M) { // the take-off: a dust ring, grit, lines rising from the spot
    M = lp._mfx = { landed: false, tr: own || !s.world ? null : new Trail(s, P, () => !lp.done && lp.k < 1, 3) };
    dustRing(lp.sx, lp.sy, 0.75, P, 8); chips(lp.sx, lp.sy, 5);
    const S = addFx(new SpeedLines(P)), bx = isoX(lp.sx, lp.sy), by = isoY(lp.sx, lp.sy);
    for (let i = 0; i < (G.touch ? 2 : 4); i++) S.line(bx + rand(-14, 14), by - rand(10, 30), 0, -1, rand(26, 44), rand(1.4, 2), rand(0.2, 0.3));
    if (!own) addFx(new LeapTrail(lp, P));
  }
  if (M.tr && dt > 0) M.tr.tick(dt);
  if (lp.k >= 1 && !M.landed) { M.landed = true; if (!lp.lance) landing(lp, P); }
  return true;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
const skOf = (cls, name) => Object.values(SKILLS).find((s) => s.classId === cls && s.name === name);
const cast = (p, cls, name, x, y) => { const s = skOf(cls, name); p.aim = [x, y]; p.castLock = 0; p.cooldowns = {}; return castSkill(p, s, 10, x, y); };
// The swing demos bring the first foe (grown in already) to arm's length, a few more round him for spins, and hold his
// aim on it for a second of game time (the showcase parks the mouse once; the camera then drifts and would steer a
// flurry's later blows off): the pin lets go of itself.
const closeIn = (p, foes, ring = 0) => {
  for (const c of foes) c.spawnT = 9;
  foes[0].x = p.x + 1.1; foes[0].y = p.y - 0.12;
  for (let i = 1; i <= ring && i < foes.length; i++) { const q = -0.1 + (i * TAU) / (ring + 1); foes[i].x = p.x + Math.cos(q) * 1.2; foes[i].y = p.y + Math.sin(q) * 1.2; }
  if (p.world) p.world.rebuildGrid();
};
function pinAim(p, x, y, secs = 1) {
  const own = Object.getOwnPropertyDescriptor(p, 'aim');
  if (own && own.get) delete p.aim;
  const w = p.world, now = () => (w && w.time) || 0, until = now() + secs, v = [x, y], free = (n) => { delete p.aim; p.aim = n; return n; };
  Object.defineProperty(p, 'aim', { configurable: true, enumerable: true, get: () => (now() > until || p.world !== w ? free(v) : v), set: (n) => { if (now() > until || p.world !== w) free(n); } });
}
const swingDemo = (cls, name, ring = 0) => (w, p, foes) => { closeIn(p, foes, ring); pinAim(p, foes[0].x, foes[0].y); cast(p, cls, name, foes[0].x, foes[0].y); };
// (the showcase steps the game by hand and holds it with dt = 0 between shots, which a Dash takes for a wall: let it wait)
const holdDash = (w, p) => { for (const h of w.hazards) if (h.src === p && h.hitSet && h.left !== undefined && !h._held) { const up = h.update.bind(h); h.update = (dt) => (dt > 0 ? up(dt) : true); h._held = true; } };

export const DEFS = {
  fx: {
    melee_slash: {
      name: 'Weapon Smear', cat: 'melee', biome: 'catacombs', cls: 'barbarian', at: [3, 7, 14], focus: [0.6, -0.4],
      desc: 'A crescent pivoting near his weapon, its inner edge at the hand and its outer edge swept through the foe (radius ~1.5 tiles), fat most of its length: normal-blend bands (thin body, denser mid, a bright leading edge >= 8 px) in warm steel with the class\'s accent on the rim (the element\'s colour otherwise, blood dark red to a hot red edge, flinging drops), faint speed lines in its hue, held ~60 ms before the tail chases the head; the far half sorts behind him, a 3 px glint rides the head. As the edge reaches each foe a thin cut flashes across it and sparks fly along the swing. Flurries alternate sides, quick, the finisher biggest.',
      uses: 'Every melee slash, axe and scythe swing of the heroes (Frenzy, Cleave, Zeal, Frost Strike, Executioner, Massacre, Flame Lash, Blood Strike...); spins (Sweep, Whirling Slash, Tail Swipe) as one full ring smear; thrusts as a lance streak with a tip flare and a wake; claws as three rakes; Engulf as snapping jaws.',
      demo: swingDemo('barbarian', 'Frenzy'),
    },
    melee_smash: {
      name: 'Overhead Smash', cat: 'melee', biome: 'cathedral', cls: 'paladin', at: [5, 9, 20], focus: [0.6, -0.4],
      desc: 'The smear stands up: an overhead arc from behind his shoulder down to the floor ahead, thick and gold for holy; where it comes down the floor cracks (the ground slam\'s seams and slabs), a low dust ring and a ripple run out, grit flies, the camera bumps; a holy blow raises a gold shaft of light out of the cracks with a cross-glint on it and a gold glow in the seams. Monks, Totem Masters, Lancers\' shields and Rogues land a palm instead: a short streak and a lens-shaped shock front opening ahead, a tight ring on the foe.',
      uses: 'Smite, Vengeance, Final Judgment, Bash, Obliterate, Death Strike (smash); Fist of Fury, Hundred Fists, Iron Palm, Quivering Palm, Ghostpalm Strike, Shield Slam (palm); Body Slam (an ooze splash).',
      demo: swingDemo('paladin', 'Smite'),
    },
    melee_dash: {
      name: 'Dash After-images', cat: 'melee', biome: 'molten', cls: 'barbarian', at: [6, 12, 24], focus: [1.6, -0.4],
      desc: 'Three or four after-images where he was 30, 60, 90 and 120 ms ago (alpha 0.45 / 0.25 / 0.12 / 0.05): additive rims of his own art in the class\'s tint (the element\'s otherwise), the oldest stretched along the motion, gone as soon as he stops; speed lines hang in the air behind him; a scuff and dust kicked back at the push-off, a skid with dust thrown ahead at the stop. Each foe he runs through gets a slash flash and sparks.',
      uses: 'Every hero dash and charge (Furious Charge, Crusader\'s Charge, Lance Charge, Flying Kick, Tiger Pounce, Spearstep, Phalanx Breaker, Dragon Charge, Gale Rush, Swashbuckle, Rolling Blob...); the Ninja and Rogue keep their own shadows.',
      demo(w, p, foes) { for (const c of foes) c.spawnT = 9; cast(p, 'barbarian', 'Furious Charge', foes[1].x, foes[1].y); holdDash(w, p); },
    },
    melee_leap: {
      name: 'Leap Streak', cat: 'melee', biome: 'frozen', cls: 'barbarian', at: [8, 18, 31], focus: [1.6, -0.9],
      desc: 'A dust ring, grit and rising lines at take-off; in the air a tapered ribbon through his body\'s past spots and three rim after-images in the class tint; on landing a crack burst opens under his feet (seams hot in the class tint for a moment, then dark), a ragged dust front rolls out to the blast radius (clipped to the floor), floor chunks are kicked up high with shadows, dust billows, a beat of hit-stop and a bump; the blast hooks add their own ground slam.',
      uses: 'Every hero leap (Leap Attack, Falling Sword, Valiant Leap, Fiery Ascent, Dragon Leap, Stage Dive, Bounce...); the Dragoon\'s leaps keep their lances (take-off dust only).',
      demo(w, p, foes) { for (const c of foes) c.spawnT = 9; cast(p, 'barbarian', 'Leap Attack', foes[1].x, foes[1].y); },
    },
    melee_chop: {
      name: 'Executioner\'s Chop', cat: 'melee', biome: 'catacombs', cls: 'barbarian', at: [4, 9, 26], focus: [0.8, -0.3],
      desc: 'A blood blow standing up: a heavy vertical crescent from overhead to the floor, a near-black crimson body with a 3-4 px white-pink hot edge; where it bites a small crimson flash (two frames) and a beat of hit-stop; then a ragged gash cut into the floor along the blow, a fan of splatter thrown ahead of it, and drops shaken off the blade still pattering into it for half a second; it lingers ~2 s, drying darker.',
      uses: 'Executioner (Barbarian). The other blood blows each have their own shape: Massacre a flurry of thin crossing arcs with lit after-images, Blood Strike the Death Knight\'s heavy diagonal and leech, Hemorrhage arterial spurts.',
      demo: swingDemo('barbarian', 'Executioner'),
    },
    melee_spurt: {
      name: 'Arterial Spurts', cat: 'melee', biome: 'cathedral', cls: 'rogue', at: [6, 16, 34], focus: [1.2, -0.3],
      desc: 'A quick dagger flick, then from a wound on the foe\'s near side three jets pulse three times, each weaker: ballistic streams of near-black blood (#5a0008) with a crimson inner band and a 1 px #ff3040 specular tick while young, breaking into drops that land as splats and soak away.',
      uses: 'Hemorrhage (Rogue).',
      demo: swingDemo('rogue', 'Hemorrhage'),
    },
  },
  hooks: { melee: [meleeHook], dashTick: [dashTick], dashHit: [dashHit], leapTick: [leapTick] },
};
