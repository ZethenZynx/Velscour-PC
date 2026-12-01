// Spell effects, lightning and holy light (docs/SPELL_FX.md). One canonical bolt (forkBolt in fxkit.js) used everywhere
// lightning shows: struck on ones, held 2-1-3 frames, the branches fading before the trunk, the end eroding into motes.
// The Totem Master's storm tree (Thunderroot, Storm Lattice, Thunderhead) is built on it.
import { G } from '../state.js';
import { spawn, addDecal, addEffect, particles } from './vfx.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { hit } from '../game/combat.js';
import { castSkill } from '../game/skillrun.js';
import { explosionFx } from './shapes.js';
import { SKILLS } from '../data/skills.js';
import { castOrigin } from './heldart.js';
import {
  forkBolt, jagPts, drawBolt, strokePts, hot, glow, ring, streak, star, floorGlow, addFx, light, flash, deep, refractRing,
  puffSprite, rand, randi, clamp, TAU, isoX, isoY, HW, HH, ISO, R2PX, fxN, noise2, hitStop, mixHex, onFloor, fxK,
} from './fxkit.js';
import { spriteCanvas, frozen } from '../core/util.js';

const LIGHT = '#a8ccff', BLUE = '#5b8cff', GOLD = '#ffe08a';
const wp = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const tileOf = (px, py) => [(px / HW + py / HH) / 2, (py / HH - px / HW) / 2];
const roll = (d) => (Array.isArray(d) ? rand(d[0], d[1]) : d);
const fromHero = (src) => src && (src.isPlayer || (src.owner && src.owner.isPlayer));
// Sparks with white-hot heads and coloured tails (their own last few spots, so a fast one stretches and a slow one is a
// dot), thrown on gravity arcs, bouncing twice on the floor, dying in walls. Drawn above the dark: they are the light.
class SparkSpray {
  constructor(x, y, z, n, col, force, up) {
    Object.assign(this, { col, neck: mixHex(col, '#4a7cff', 0.45), mid: mixHex(col, '#2f5cff', 0.7), tail: '#2238c8', head: mixHex(col, '#ffffff', 0.6), add: true, ps: [] });
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), s = rand(1.2, 4.6) * force, z0 = Math.max(0, z + rand(-3, 3));
      this.ps.push({ x, y, z: z0, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 200) * up, age: 0, life: rand(0.3, 0.7), b: 0, h: [isoX(x, y), isoY(x, y) - z0] });
    }
  }
  update(dt) {
    if (dt <= 0) return true; // (a paused frame: the tail must not fill with one spot)
    const map = G.world && G.world.map, dr = Math.exp(-1.3 * dt);
    let live = 0;
    for (const p of this.ps) {
      if (p.age >= p.life) continue;
      p.age += dt; p.vx *= dr; p.vy *= dr; p.vz -= 560 * dt;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (map && p.z < 60 && !map.isFloor(nx, ny)) { p.age = p.life; continue; }
      p.x = nx; p.y = ny; p.z += p.vz * dt;
      if (p.z < 0) { p.z = 0; if (p.vz < -60 && p.b < 2) { p.vz *= -0.36; p.vx *= 0.6; p.vy *= 0.6; p.b++; } else { p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; } }
      p.h.unshift(isoX(p.x, p.y), isoY(p.x, p.y) - p.z); if (p.h.length > 12) p.h.length = 12;
      live++;
    }
    return live > 0;
  }
  draw() {}
  drawCore(ctx) { // the bright head leads (where the spark is now); behind it a short tail thins, cools and fades
    ctx.lineCap = 'square';
    for (const p of this.ps) {
      if (p.age >= p.life || p.h.length < 4) continue;
      const k = p.age / p.life, a = k < 0.6 ? 1 : (1 - k) / 0.4, h = p.h, m = h.length / 2 - 1;
      for (let i = m - 1; i >= 0; i--) {
        const f = i / m;
        ctx.globalAlpha = a * (1 - f) * (1 - f); ctx.strokeStyle = f < 0.2 ? this.neck : f < 0.55 ? this.mid : this.tail;
        ctx.lineWidth = Math.max(0.6, (1.9 - 0.6 * k) * (1 - f * 0.8));
        ctx.beginPath(); ctx.moveTo(h[i * 2], h[i * 2 + 1]); ctx.lineTo(h[i * 2 + 2], h[i * 2 + 3]); ctx.stroke();
      }
      ctx.globalAlpha = a; ctx.fillStyle = k < 0.3 ? this.head : this.neck; ctx.fillRect(Math.round(h[0]) - 1, Math.round(h[1]) - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}
function sparks(x, y, z, n, col, force = 1, up = 1) { n = fxN(n); if (n > 0) addFx(new SparkSpray(x, y, z, n, col, force, up)); }
// lightning's own edge on the floor: a broken ring of crackle at R px, re-jagged on the bolt's frame holds (not a soft halo)
function crackle(ctx, x, y, R, a, col, t, seed = 0) {
  if (R < 3 || a <= 0) return;
  const n = Math.max(14, Math.round(R / 4)), st = Math.floor(t * 30) + seed * 13, op = ctx.globalCompositeOperation, pts = [], map = R >= 40 && G.world && G.world.map, m = Math.ceil(R / 20);
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * TAU, rr = R * (1 + 0.07 * noise2(i * 0.9, st * 1.7) + 0.03 * noise2(i * 2.7, st * 3.1)), px = x + Math.cos(th) * rr, py = y + Math.sin(th) * rr * ISO;
    let ok = noise2(i * 0.31 + seed, st * 0.6) > -0.25;
    for (let j = 1; ok && map && j <= m; j++) ok = map.isFloor(...tileOf(x + ((px - x) * j) / m, y + ((py - y) * j) / m)); // floor all the way from the centre: no rim behind a wall
    pts.push(px, py, ok);
  }
  const run = (w) => { ctx.lineWidth = w; ctx.beginPath(); for (let i = 0; i < n; i++) if (pts[i * 3 + 2]) { ctx.moveTo(pts[i * 3], pts[i * 3 + 1]); ctx.lineTo(pts[i * 3 + 3], pts[i * 3 + 4]); } ctx.stroke(); };
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#060818'; ctx.globalAlpha = 0.35 * a; run(3); // the hairline bed
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(col, 0.3); ctx.globalAlpha = 0.6 * a; run(2.5);
  ctx.strokeStyle = col; ctx.globalAlpha = a; run(1);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
}
// a polyline stroked in a few chunks whose widths follow wf(f) (f: 0 at its start .. 1 at its end)
function strokeProf(ctx, p, wf, N = 6) {
  const n = p.length / 2 - 1;
  N = Math.max(1, Math.min(N, n));
  for (let c = 0; c < N; c++) {
    const i0 = Math.floor((n * c) / N), i1 = Math.floor((n * (c + 1)) / N);
    if (i0 >= i1) continue;
    const lw = wf((c + 0.5) / N);
    if (lw < 0.35) continue; // (thinned to nothing)
    ctx.lineWidth = Math.max(0.6, lw);
    ctx.beginPath(); ctx.moveTo(p[i0 * 2], p[i0 * 2 + 1]); for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]); ctx.stroke();
  }
}
// width profiles: a strike's trunk (thick where it leaves and where it lands), one leaving the hero's weapon (thin at
// the hand, no white knot over the caster; thickest where it strikes), a branch thinning to its tip, a web's link
const SYM = (f) => 0.8 + 0.95 * Math.pow(Math.abs(f - 0.5) * 2, 2), HAND = (f) => 0.3 + 1.45 * f * f, TIP = (f) => 1 - 0.75 * f;
const LINK = (f) => 0.25 + 0.75 * Math.sin(Math.PI * f), SKY = (f) => 0.4 + 0.6 * f * f; // (SKY: a cloud's bolt, thin at the belly)
/** drawBolt (fxkit) with the trunk's own width profile */
function drawBoltP(ctx, segs, col, a, w, core, halo, body, prof = SYM) {
  const K = fxK();
  ctx.lineJoin = 'round'; ctx.lineCap = 'square';
  for (const [c, al, ww] of [[col, 0.34 * halo * K, 4.2], [body, 0.9 * K, 1.5], [core, 1, 0.45]]) {
    if (al <= 0) continue;
    ctx.strokeStyle = c; ctx.globalAlpha = a * al;
    for (const s of segs) { const pf = s.w < 1 ? TIP : prof, k = w * ww * s.w; strokeProf(ctx, s.p, (f) => k * pf(f), 5); }
  }
  ctx.globalAlpha = 1;
}
// a white core line that tapers like the trunk
function coreLine(ctx, p, w, a, prof = SYM) {
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  strokeProf(ctx, p, (f) => Math.max(0.8, w * prof(f)), p.length / 2 - 1 < 10 ? 1 : 5);
}
function puffs(x, y, z, n, col = '#24263a', size = 9, alpha = 0.45) {
  for (let i = 0; i < fxN(n); i++) {
    spawn({ type: 'puff', v: randi(0, 3), x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: z + rand(0, 8), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 26), drag: 1, life: rand(0.9, 1.6), size: size * rand(0.6, 1), size1: size * rand(1.8, 2.4), ramp: [col], alpha, rot: rand(TAU), vr: rand(-0.6, 0.6) });
  }
}
function boltPath(ctx, p) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
function underlay(ctx, segs, w, a, prof = null) { // the dark bed under an additive bolt: it reads on a bright floor
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#060818'; ctx.lineJoin = 'round'; ctx.lineCap = 'square';
  for (const s of segs) {
    ctx.globalAlpha = 0.28 * a * s.w;
    if (prof) strokeProf(ctx, s.p, (f) => w * 2.6 * s.w * prof(f), 5);
    else { ctx.lineWidth = w * 3.4 * s.w; ctx.beginPath(); boltPath(ctx, s.p); ctx.stroke(); }
  }
  ctx.globalCompositeOperation = 'lighter';
}

// ---------------------------------------------------------------- L1 forked lightning
// The canonical bolt: a trunk with peeling branches, re-jagged on a 2-1-3 frame hold pattern, a white-hot core on the
// emissive layer, a dark underlay for bright floors, a contact split, a scorch, sparks spat from the contact.
const HOLDS = [2, 1, 3, 1, 2];
export class ForkStrike {
  constructor(x0, y0, z0, x1, y1, z1, o = {}) {
    Object.assign(this, { x0, y0, z0, x1, y1, z1, t: 0, dur: o.dur || 0.3, col: o.color || LIGHT, w: o.w || 3, n: o.branches ?? 3, add: true, hold: 0, hi: 0, contact: o.contact !== false, wait: o.delay || 0, rough: o.rough || 0.24, prof: o.hand ? HAND : SYM, halo: o.halo ?? 1 });
    this.body = deep(this.col);
    this.build();
    if (this.wait <= 0) this.strike();
  }
  strike() {
    const { x1, y1, z1 } = this;
    this.struck = true;
    if (this.contact) {
      sparks(x1, y1, z1, 5, this.col, 0.8);
      if (z1 < 12) addDecal(x1, y1, 'rgba(10,12,30,0.55)', 0.28, 'scorch', 0.6);
    }
    light(x1, y1, 3.2, 1.3, z1, this.col);
  }
  build() {
    const [ax, ay] = wp(this.x0, this.y0, this.z0), [bx, by] = wp(this.x1, this.y1, this.z1);
    this.segs = forkBolt(ax, ay, bx, by, this.n, this.rough, 0.8);
    this.end = [bx, by];
  }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.strike(); return true; }
    this.t += dt;
    if ((this.hold -= dt * 60) <= 0) { this.hold = HOLDS[this.hi++ % HOLDS.length]; if (this.t < this.dur * 0.7) this.build(); }
    if (this.t > this.dur * 0.75 && !this.eroded) { // the bolt breaks up into motes along its trunk
      this.eroded = true;
      const p = this.segs[0].p, n = p.length / 2;
      for (let i = 1; i < n - 1; i += 2) {
        if (Math.random() < 0.5) continue;
        const [tx, ty] = tileOf(p[i * 2], p[i * 2 + 1]);
        spawn({ type: 'ember', x: tx, y: ty, z: 0, vz: rand(10, 30), life: rand(0.2, 0.4), size: rand(0.8, 1.4), ramp: ['#ffffff', this.col], add: true, seed: i });
      }
    }
    return this.t < this.dur;
  }
  alpha() { const k = this.t / this.dur; return k < 0.06 ? 1 : (1 - k) * (0.75 + 0.25 * Math.sin(this.t * 90)); }
  draw(ctx) {
    if (!this.struck) return;
    const a = this.alpha(), k = this.t / this.dur, branchA = Math.max(0, 1 - k * 2.2);
    underlay(ctx, [this.segs[0]], this.w, a, this.prof);
    drawBoltP(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', this.halo, this.body, this.prof);
    if (branchA > 0 && this.segs.length > 1) drawBoltP(ctx, this.segs.slice(1), this.col, a * branchA, this.w, '#ffffff', 0.8, this.body);
    const [ex, ey] = this.end;
    if (this.contact) { // a small contact: the bolt stays the brightest thing, not the body it strikes
      glow(ctx, ex, ey, 11, this.body, 0.55 * a);
      if (this.t < 0.034) star(ctx, ex, ey, 10, this.col, 0.9, this.t * 3);
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { // the white-hot core above the darkness
    if (!this.struck) return;
    const a = this.alpha();
    coreLine(ctx, this.segs[0].p, Math.max(1, Math.round(this.w * 0.5)), a * 0.95, this.prof);
    if (this.contact && this.t < 0.034) hot(ctx, this.end[0], this.end[1], 6, '#ffffff', 1); // 6 px, two frames
    ctx.globalAlpha = 1;
  }
}
export function forkStrike(x0, y0, z0, x1, y1, z1, o) { return addFx(new ForkStrike(x0, y0, z0, x1, y1, z1, o)); }

// ---------------------------------------------------------------- L2 step-leader sky strike
// Faint step leaders creep down out of the sky, find the ground, and the return stroke answers: a blinding trunk with
// branches, a white flash disc on the floor, a shock ring a beat later, sparks and a scorch. `gold` paints it holy.
class SkyStrike {
  constructor(x, y, o = {}) {
    Object.assign(this, { x, y, t: 0, lead: o.lead ?? 0.12, dur: (o.lead ?? 0.12) + 0.42, r: o.r || 1, col: o.color || LIGHT, w: o.w || 4, big: o.big || 1, add: true, hold: 0, hi: 0 });
    this.disc = Math.min(46 * this.big, o.disc || 1e9); // the impact bloom's radius (Thunderhead caps it at 0.6 of its radius)
    Object.assign(this, { halo: o.halo ?? 0.8, prof: o.prof || null, discCol: o.discCol || '#ffffff', bloom: o.bloom ?? 0.5, bloomT: o.bloomT || 0, spider: o.spider || 0, rough: o.rough || 0.26, lightI: o.light ?? 1.6, hotR: o.hotR || [7 * this.big, 4] });
    this.body = deep(this.col);
    const [gx, gy] = wp(x, y), top = o.from ? gy - o.from : gy - 300 * this.big, sx = o.from ? gx + rand(-5, 5) : gx - 50 * this.big + rand(-20, 20); // (from: out of a cloud's belly o.from px up)
    this.g = [gx, gy];
    this.leaders = [0, 1, 2].map((i) => jagPts(sx + (i - 1) * rand(10, 24), top, gx + (i - 1) * rand(10, 30), gy - rand(20, 60), 0.3, 10)); // never quite reach the ground
    this.top = [sx, top];
    this.build();
  }
  build() {
    const [tx, ty] = this.top;
    this.segs = forkBolt(tx, ty, this.g[0], this.g[1], 3 + Math.round(this.big * 2), this.rough, 0.9);
    for (let i = 0; i < this.spider; i++) { const s = i % 2 ? 1 : -1, l = rand(40, 80); this.segs.push({ p: jagPts(tx, ty, tx + s * l, ty + rand(-6, 10), 0.34, 5), w: 0.5 }); } // (feelers spread along the cloud's belly)
  }
  update(dt) {
    const was = this.t;
    this.t += dt;
    if (was < this.lead && this.t >= this.lead) { // the return stroke
      sparks(this.x, this.y, 2, 16 * this.big, this.col, 1.1 * this.big, 1);
      puffs(this.x, this.y, 2, 3, '#2a2c3c', 10 * this.big, 0.38);
      addDecal(this.x, this.y, 'rgba(8,10,26,0.6)', 0.45 * this.big, 'scorch', 0.7);
      flash(0.05 * this.big); camera.shake(3 + 3 * this.big);
    }
    if (this.t >= this.lead) {
      light(this.x, this.y, 4 * this.big, Math.max(0, this.lightI - (this.t - this.lead) * 5), 30, this.col);
      if ((this.hold -= dt * 60) <= 0 && this.t < this.dur - 0.15) { this.hold = HOLDS[this.hi++ % HOLDS.length]; this.build(); }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const [gx, gy] = this.g;
    ctx.globalCompositeOperation = 'lighter';
    if (this.t < this.lead + 0.04) { // the leaders feel their way down
      const f = Math.min(1, this.t / this.lead);
      ctx.lineJoin = 'round';
      for (const p of this.leaders) {
        const fl = 0.55 + 0.3 * Math.sin(this.t * 120 + p[1]), n = p.length / 2 - 1, e = Math.min(n, Math.floor(n * f * 0.9));
        drawBolt(ctx, [{ p, w: 0.5 }], this.col, fl, 3, '#e8f0ff', f * 0.78, 0.7, this.body); // thinning to the feeling head
        glow(ctx, p[e * 2], p[e * 2 + 1], 10, this.col, fl * 0.8); hot(ctx, p[e * 2], p[e * 2 + 1], 2.5, '#ffffff', fl);
      }
      onFloor(ctx, this.x, this.y, this.r + 0.3, () => floorGlow(ctx, gx, gy, 18 * this.big * f, this.body, 0.45 * f)); // the ground waits for it
    }
    if (this.t >= this.lead) {
      const u = this.t - this.lead, k = u / (this.dur - this.lead), a = u < 0.05 ? 1 : (1 - k) * (0.7 + 0.3 * Math.sin(u * 80));
      const branchA = Math.max(0, 1 - k * 2.4);
      underlay(ctx, [this.segs[0]], this.w, a, this.prof);
      if (this.prof) drawBoltP(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', this.halo, this.body, this.prof);
      else drawBolt(ctx, [this.segs[0]], this.col, a, this.w, '#ffffff', 1, this.halo, this.body);
      if (branchA > 0) drawBolt(ctx, this.segs.slice(1), this.col, a * branchA, this.w, '#ffffff', 1, 1, this.body);
      onFloor(ctx, this.x, this.y, this.r + 0.3, () => { // the flash disc on the floor, then the shock ring a beat later
        if (u < 0.034) floorGlow(ctx, gx, gy, this.disc, this.discCol, 0.6); // two frames of white, no more
        floorGlow(ctx, gx, gy, this.disc * 0.85, this.body, this.bloom * (this.bloomT ? Math.max(0, 1 - u / this.bloomT) : 1 - k));
        if (u > 0.08) { const q = Math.min(1, (u - 0.08) / 0.3), e = 1 - (1 - q) * (1 - q); crackle(ctx, gx, gy, this.r * R2PX * (0.2 + 0.8 * e), 1 - q, this.col, u, 3); }
      });
    }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) {
    if (this.t < this.lead) return;
    const u = this.t - this.lead, a = Math.max(0, 1 - u / (this.dur - this.lead));
    coreLine(ctx, this.segs[0].p, this.prof ? Math.max(1, Math.round(this.w * 0.3)) : Math.round(this.w * 0.55), a, this.prof || SYM);
    hot(ctx, this.g[0], this.g[1] - 3, u < 0.034 ? this.hotR[0] : this.hotR[1], '#ffffff', a);
    ctx.globalAlpha = 1;
  }
}
export function skyStrike(x, y, o) { return addFx(new SkyStrike(x, y, o)); }

// ---------------------------------------------------------------- H3 holy cross flare
// A cruciform impact: an anamorphic cross (long level streak, shorter upright one), an eight-point star and a thin ring.
class CrossFlare {
  constructor(x, y, z, o = {}) { Object.assign(this, { x, y, z, t: 0, dur: o.dur || 0.3, s: o.s || 1, col: o.color || GOLD, vx: o.vx || 0, vy: o.vy || 0, add: true, rot: rand(-0.15, 0.15) }); this.body = deep(this.col, 0.3); }
  update(dt) { this.t += dt; this.x += this.vx * dt; this.y += this.vy * dt; if (this.vx) light(this.x, this.y, 1.6, 0.6, this.z, this.col); return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9, [x, y] = wp(this.x, this.y, this.z), s = this.s * (0.7 + 0.5 * Math.sqrt(k));
    glow(ctx, x, y, 12 * s, this.body, 0.5 * a); // a gold body, not a white blot
    streak(ctx, x, y, 96 * s, 5 * s, this.body, 0.7 * a, this.rot); // the cross: a deep gold band ...
    streak(ctx, x, y, 58 * s, 4.2 * s, this.body, 0.7 * a, this.rot + Math.PI / 2);
    streak(ctx, x, y, 110 * s, 2 * s, this.col, a, this.rot); // ... a bright gold line inside it
    streak(ctx, x, y, 66 * s, 1.8 * s, this.col, a, this.rot + Math.PI / 2);
    star(ctx, x, y, 15 * s, this.col, a * 0.55, Math.PI / 4 + this.rot); // the diagonal spikes of the eight-point star
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const k = this.t / this.dur, [x, y] = wp(this.x, this.y, this.z); hot(ctx, x, y, 3.5 * this.s + 1, '#ffffff', Math.max(0, 1 - k * 2.5)); ctx.globalAlpha = 1; }
}
export function crossFlare(x, y, z, o) { return addFx(new CrossFlare(x, y, z, o)); }

// ---------------------------------------------------------------- L3 Lichtenberg figure on the floor
// A discharge tree crawling along the floor (z 0): a trunk from the caster's feet down the aim, shedding side branches
// that each aim further off the axis, so the figure widens into a fan, and twigs off those. Every step is a small
// jagged span tapering with the budget left; the fresh head blazes (a thin near-white core in a blue halo), then cools
// cyan -> violet -> a steel-blue thread gone within 0.6 s, while the dark burn under it fades slowly (the scorch). Each
// foe it reaches is struck (Thunderroot); `radial` grows n trunks out from the centre (Thunderhead).
class Lichtenberg {
  constructor(o) {
    Object.assign(this, { t: 0, step: 0.2, growT: 0.3, cool: 2, col: LIGHT, segs: [], acc: 0, hitSet: new Set(), add: false, marks: 0 }, o);
    const mk = (a, l) => ({ x: this.x, y: this.y, a, aim: a, left: l, l0: l, g: 0, run: 0 });
    this.tips = this.radial ? Array.from({ length: this.radial }, (_, i) => mk((i / this.radial) * TAU + rand(-0.3, 0.3), this.len * rand(0.75, 1))) : [mk(this.ang, this.len)];
    this.bk = Array.from({ length: 24 }, () => []); // segments sorted per frame into (age band x width) buckets
    this.rate = (this.len / this.step) / this.growT; // rounds of growth a second
  }
  grow() {
    const map = this.w && this.w.map, out = [];
    for (const tp of this.tips) {
      if (tp.left <= 0 || this.segs.length > 260) { tp.left = 0; continue; }
      let a = tp.a + (tp.aim - tp.a) * 0.3 + rand(-0.45, 0.45), nx, ny, ok = false;
      for (let k = 0; k < 3 && !ok; k++) {
        if (k) a = tp.aim + rand(-1.1, 1.1);
        nx = tp.x + Math.cos(a) * this.step; ny = tp.y + Math.sin(a) * this.step;
        ok = !map || map.isFloor(nx, ny);
      }
      if (!ok) { tp.left = 0; continue; }
      const [ax, ay] = wp(tp.x, tp.y), [bx, by] = wp(nx, ny), L = Math.hypot(bx - ax, by - ay) || 1, off = rand(-0.3, 0.3) * L;
      const lw = clamp(Math.round([3, 2, 1][Math.min(2, tp.g)] * (0.45 + 0.75 * tp.left / tp.l0)), 1, 3);
      this.segs.push({ ax, ay, mx: (ax + bx) / 2 - ((by - ay) / L) * off, my: (ay + by) / 2 + ((bx - ax) / L) * off, bx, by, b: this.t, lw, g: tp.g });
      tp.x = nx; tp.y = ny; tp.a = a; tp.left -= this.step; tp.run += this.step;
      this.reach(nx, ny);
      const fork = tp.run < 0.4 ? 0 : tp.g === 0 ? 0.32 : tp.g === 1 ? 0.2 : 0.06;
      if (Math.random() < fork) { // a side branch: off at an angle, aimed further out than its parent (the fan widens)
        const s = (tp.side = -(tp.side || (Math.random() < 0.5 ? 1 : -1))), l = tp.left * (tp.g ? rand(0.35, 0.6) : rand(0.5, 0.8)); // (alternating sides)
        if (l > this.step * 2) out.push({ x: nx, y: ny, a: a + s * rand(0.55, 0.95), aim: tp.aim + s * rand(0.4, 0.75), left: l, l0: l, g: tp.g + 1, run: 0 });
        if (tp.g === 0 && this.marks < 6) { this.marks++; addDecal(nx, ny, 'rgba(8,10,26,0.5)', 0.22, 'scorch', 0.5); }
      }
    }
    this.tips = this.tips.filter((tp) => tp.left > 0).concat(out);
  }
  reach(x, y) {
    if (!this.dmg || !this.w) return;
    for (const c of this.w.hostiles(this.team, x, y, 0.6)) {
      if (this.hitSet.has(c.id)) continue;
      this.hitSet.add(c.id);
      hit(this.src, c, roll(this.dmg), 'light', { ...this.o, ang: Math.atan2(c.y - this.y, c.x - this.x) });
      sparks(x, y, 0, 3, this.col, 0.5, 0.5); // (the strike runs up the body as the hit's crawling arc: no bolt in the air)
    }
  }
  update(dt) {
    this.t += dt;
    if (this.tips.length) {
      for (this.acc += dt * this.rate; this.acc >= 1 && this.tips.length; this.acc--) this.grow();
      const lead = this.tips[0];
      if (lead) light(lead.x, lead.y, 2.6, 1.2, 4, this.col);
      if (!this.tips.length) this.end = this.t;
    }
    if (this.end == null && this.t > this.growT * 3) this.end = this.t;
    if (this.end != null && this.t < this.end + 0.25) light(this.x + Math.cos(this.ang || 0) * this.len * 0.4, this.y + Math.sin(this.ang || 0) * this.len * 0.4, this.len * 0.6, (this.t < this.end + 0.05 ? 1.3 : 0.8) * (1 - (this.t - this.end) / 0.25), 4, this.col);
    return this.end == null || this.t < this.end + this.cool;
  }
  draw(ctx) {
    const fade = this.end == null ? 1 : clamp(1 - (this.t - this.end) / this.cool, 0, 1), bk = this.bk;
    for (const b of bk) b.length = 0;
    // while it grows the trunk stays lit end to end (its branches a step cooler); when it is done the whole figure is struck
    // for three frames (the return stroke), then all of it cools together into threads
    const E = this.end, strike = E != null && this.t - E < 0.06, band = (age) => (age < 0.05 ? 0 : age < 0.2 ? 1 : age < 0.38 ? 2 : age < 0.55 ? 3 : age < 0.7 ? 4 : age < 0.85 ? 5 : 6);
    for (const sg of this.segs) {
      const b = strike ? (sg.g === 0 ? 7 : sg.g === 1 ? 0 : 1) : E != null ? band(this.t - Math.max(sg.b, E)) : Math.min(band(this.t - sg.b), [1, 2, 6][Math.min(2, sg.g)]);
      bk[b * 3 + sg.lw - 1].push(sg);
    }
    const stroke = (list, w) => { if (!list.length) return; ctx.lineWidth = w; ctx.beginPath(); for (const sg of list) { ctx.moveTo(sg.ax, sg.ay); ctx.lineTo(sg.mx, sg.my); ctx.lineTo(sg.bx, sg.by); } ctx.stroke(); };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#05060f'; // the burn left in the stone (and the bed under the bright strands)
    for (let w = 1; w <= 3; w++) { const all = []; for (let b = 0; b < 8; b++) all.push(...bk[b * 3 + w - 1]); ctx.globalAlpha = 0.42 * fade; stroke(all, w + 2); }
    ctx.globalCompositeOperation = 'lighter';
    const K = fxK(), BANDS = [[BLUE, 0.5, 2.6, '#e4f0ff', 1, 0.7], [deep(BLUE, 0.3), 0.45, 2.4, '#86d4ff', 0.95, 0.8], [deep('#7a5cff', 0.35), 0.3, 2, '#9a80ff', 0.8, 0.6], [null, 0, 0, '#6a86b8', 0.45, 0], [null, 0, 0, '#5a72a8', 0.25, 0], [null, 0, 0, '#4a5c88', 0.12, 0]];
    BANDS.forEach(([hc, ha, hw, cc, ca, cw], b) => {
      for (let w = 1; w <= 3; w++) {
        const list = bk[b * 3 + w - 1];
        if (!list.length) continue;
        if (hc) { ctx.strokeStyle = hc; ctx.globalAlpha = ha * K; stroke(list, w * hw); }
        ctx.strokeStyle = cc; ctx.globalAlpha = ca; stroke(list, cw ? Math.max(1, Math.round(w * cw)) : 1);
      }
    });
    for (let w = 1; w <= 3; w++) { // the return stroke: one continuous trunk, blue-white, a thin white core
      const list = bk[21 + w - 1];
      if (!list.length) continue;
      ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.5 * K; stroke(list, w * 2.4 + 1);
      ctx.strokeStyle = '#a8dcff'; ctx.globalAlpha = 0.95; stroke(list, Math.max(1, w));
      ctx.strokeStyle = '#f4faff'; ctx.globalAlpha = 1; stroke(list, 1);
    }
    ctx.fillStyle = '#eef6ff';
    for (const tp of this.tips) { const [x, y] = wp(tp.x, tp.y); glow(ctx, x, y, tp.g ? 5 : 7, BLUE, 0.5); ctx.globalAlpha = 0.9; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2); } // the crawling heads
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- Thunderroot (new: Totem Master)
function thunderroot(p, sk, L, tx, ty, c) {
  const w = p.world, a = c.ang, [ox, oy, oz] = castOrigin(p, a);
  let lx = p.x + Math.cos(a) * 0.45, ly = p.y + Math.sin(a) * 0.45;
  if (!w.map.isFloor(lx, ly)) { lx = p.x; ly = p.y; }
  forkStrike(ox, oy, oz, lx, ly, 0, { color: LIGHT, w: 1.8, branches: 1, dur: 0.18, contact: false, hand: true, halo: 0.6 }); // the one vertical part: staff to floor
  sparks(lx, ly, 0, 4, LIGHT, 0.6, 0.6);
  addFx(new Lichtenberg({ w, src: p, team: p.team, x: lx, y: ly, ang: a, len: 8 * (sk.m.range ?? 1) * Math.sqrt(c.area || 1), dmg: c.dmg, o: c.o, growT: 0.3 }), 'ground');
  sfx('light'); camera.shake(3);
  p.lunge = 0.5;
  return true;
}

// ---------------------------------------------------------------- L4 Storm Lattice (new: Totem Master)
// A web of lightning strung between every foe in reach: the links snap in one after another, then crackle for 1.5 s,
// pulses running along them, the nodes glowing, each node shocked every 0.3 s.
class Lattice {
  constructor(o) { Object.assign(this, { t: 0, dur: 1.5, tick: 0.3, tickT: 0.3, add: true, hold: 0, hi: 0 }, o); this.paths = this.links.map(() => null); this.rebuild(); }
  pos(n) { return n.pt ? n.pt : [n.x, n.y, 26]; }
  rebuild() {
    this.links.forEach(([A, B], i) => {
      const [ax, ay, az] = this.pos(A), [bx, by, bz] = this.pos(B), [x0, y0] = wp(ax, ay, az), [x1, y1] = wp(bx, by, bz);
      this.paths[i] = jagPts(x0, y0, x1, y1, 0.2, 8);
    });
  }
  alive(n) { return n.pt || !n.dead; }
  update(dt) {
    this.t += dt;
    if ((this.hold -= dt * 60) <= 0) { this.hold = HOLDS[this.hi++ % HOLDS.length]; this.rebuild(); }
    if (this.t < this.dur && (this.tickT -= dt) <= 0) {
      this.tickT = this.tick;
      for (const n of this.nodes) if (!n.dead) hit(this.src, n, roll(this.dmg) * 0.4, 'light', { ...this.o, noArc: true, lightFx: true });
      sfx('light', 0.35);
    }
    const c = this.nodes.find((n) => !n.dead);
    if (c && this.t < this.dur) light(c.x, c.y, 4, 0.8, 26, LIGHT);
    return this.t < this.dur + 0.2;
  }
  draw(ctx) { // the links: blue lightning thinning to nothing at the nodes (no knots over the bodies), a pale core mid-span only
    const end = this.t > this.dur ? 1 - (this.t - this.dur) / 0.2 : 1, K = fxK();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    this.links.forEach(([A, B], i) => {
      if (!this.alive(A) || !this.alive(B)) return;
      const on = this.t - i * 0.035; // the web spins in, link by link
      if (on < 0) return;
      const snap = Math.min(1, on / 0.05), a = end * (on < 0.08 ? 1 : 0.75 + 0.25 * Math.sin(this.t * 70 + i * 2)), P = this.paths[i];
      const p = snap < 1 ? P.slice(0, Math.max(4, 2 * Math.ceil((P.length / 2) * snap))) : P;
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#060818'; ctx.globalAlpha = 0.26 * a; strokeProf(ctx, p, (f) => 4.5 * LINK(f));
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = deep(BLUE, 0.4); ctx.globalAlpha = 0.36 * a * K; strokeProf(ctx, p, (f) => 5 * LINK(f));
      ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.8 * a * K; strokeProf(ctx, p, (f) => 2 * LINK(f));
      ctx.strokeStyle = '#a4c4ff'; ctx.globalAlpha = 0.6 * a; strokeProf(ctx, p, (f) => 1.4 * LINK(f) - 0.6);
      const n = P.length / 2 - 1; // pulses run along the link
      for (let j = 0; j < 2; j++) { const f = (this.t * 2.2 + j * 0.5 + i * 0.37) % 1; if (f > snap || f < 0.15 || f > 0.85) continue; const q = Math.round(f * n) * 2; hot(ctx, P[q], P[q + 1], 3, '#8fc0ff', a * 0.75); }
    });
    for (const n of this.nodes) { // each node: a small cold glow at the body, a tight crackle at its feet
      if (n.dead) continue;
      const [x, y] = wp(n.x, n.y, 26), [fx, fy] = wp(n.x, n.y);
      glow(ctx, x, y, 7 + 1.5 * Math.sin(this.t * 20 + n.id), BLUE, 0.3 * end);
      crackle(ctx, fx, fy, 11, 0.45 * end, LIGHT, this.t, n.id % 7);
    }
    ctx.globalAlpha = 1;
  }
}
function stormLattice(p, sk, L, tx, ty, c) {
  const w = p.world, want = (sk.m.n || 5) + 1 + Math.floor((p.st && p.st.chainPlus) || 0);
  const nodes = w.hostiles(p.team, tx, ty, 4.5).filter((n) => n.targetable !== false).sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty)).slice(0, want);
  if (!nodes.length) return undefined;
  const [ox, oy, oz] = castOrigin(p, c.ang), hand = { pt: [ox, oy, oz], id: -1 };
  const pairs = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
    if (d <= 4) pairs.push([d, nodes[i], nodes[j]]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const links = [[hand, nodes[0]]], deg = new Map();
  for (const [, A, B] of pairs) { if (links.length >= 10) break; if ((deg.get(A) || 0) >= 3 || (deg.get(B) || 0) >= 3) continue; links.push([A, B]); deg.set(A, (deg.get(A) || 0) + 1); deg.set(B, (deg.get(B) || 0) + 1); } // (at most three links a node: a web, not a knot)
  for (const n of nodes) if (!deg.has(n) && n !== nodes[0]) { // a loose foe joins its nearest node
    let best = nodes[0], bd = 1e9;
    for (const m of nodes) { if (m === n) continue; const d = Math.hypot(m.x - n.x, m.y - n.y); if (d < bd) { bd = d; best = m; } }
    links.push([best, n]);
  }
  addFx(new Lattice({ src: p, nodes, links, dmg: c.dmg, o: c.o }));
  sfx('light'); p.lunge = 0.4;
  return true;
}

// ---------------------------------------------------------------- L5 Thunderhead (new: Totem Master)
// A cool slate storm cloud masses high over the spot (its belly at 150 px, above every life bar): billows of many sizes
// in a dome, sky-lit tops, undersides lit blue from below by the charge; two or three sheet-lightning flashes inside it
// light whole regions of it (and the floor) during the wait, drizzle falls from it, and on the floor its shadow and a
// ring of its radius fill toward the strike. Then one great forked bolt leaves its belly, the undersides blaze, the
// cloud breaks up; a Lichtenberg spread, a refracting crackle ring, sparks and smoke below.
const SLATE = '#3a4258', SLATE_C = '#34406a', CLOUD_Z = 156; // (SLATE_C: the slate pushed a little cooler, so warm grades keep it slate)
class StormCloud {
  constructor(d) {
    Object.assign(this, { d, t: 0, add: false, st: -1, flashAt: null, bolt: null });
    const R = (this.R = d.r * R2PX * 0.8), nb = fxN(9), n = nb + fxN(22);
    this.puffs = Array.from({ length: n }, (_, i) => {
      if (i < nb) { const rr = R * Math.sqrt(rand(0, 0.8)); return { a: rand(TAU), rr, hz: rand(-3, 4), s: rand(30, 42), sq: rand(0.34, 0.46), v: randi(0, 3), seed: rand(100), belly: true }; } // the flat base
      const u = i < nb + 3 ? rand(0, 0.12) : rand(0.04, 0.8), rr = R * Math.sqrt(u), q = rr / R; // the billowing dome on it
      return { a: rand(TAU), rr, hz: (1 - q * q) * rand(14, 40) + rand(6, 12), s: (32 - 12 * q) * rand(0.7, 1.3), sq: rand(0.58, 0.85), v: randi(0, 3), seed: rand(100) };
    });
    this.puffs.sort((p, q) => Math.sin(p.a) * p.rr * ISO + p.hz * 0.7 - (Math.sin(q.a) * q.rr * ISO + q.hz * 0.7)); // far and low first
    this.fl = [0.28, 0.6, 0.84].map((k, i) => ({ at: d.delay * (k + (i === 1 ? 0 : rand(-0.02, 0.02))), dur: i === 1 ? 0.18 : rand(0.12, 0.16), c: randi(0, n - 1), on: false }));
    this.pos = new Float32Array(n * 2);
  }
  puffAt(p, sp = 1) {
    const d = this.d, n = noise2(p.seed + this.t * 0.5, p.a * 3), a = p.a + this.t * 0.2 + n * 0.25, rr = p.rr * (1 + 0.1 * n) * sp, [x, y] = wp(d.x, d.y, CLOUD_Z);
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr * ISO - p.hz - n * 4 - (sp - 1) * 18];
  }
  flashI() { // a sheet flash: on, a flicker off, on again, a soft tail
    if (this.st >= 0) return 0;
    const T = this.d.t;
    for (const f of this.fl) {
      const u = (T - f.at) / f.dur;
      if (u < 0 || u >= 1) continue;
      if (!f.on) { // where it lights, and the short bolt crawling between two billows
        f.on = true;
        const p = this.puffs[f.c], [x, y] = this.puffAt(p);
        let best = null, bd = 0;
        for (const q of this.puffs) { const [qx, qy] = this.puffAt(q), dd = Math.hypot(qx - x, qy - y); if (dd > 30 && dd < 90 && dd > bd) { bd = dd; best = [qx, qy + q.s * q.sq * 0.3]; } }
        this.flashAt = [x, y];
        this.bolt = best ? jagPts(x, y + p.s * p.sq * 0.3, best[0], best[1], 0.32, 5) : null;
      }
      return u < 0.22 ? 1 : u < 0.4 ? 0.3 : u < 0.55 ? 0.85 : (0.85 * (1 - u)) / 0.45;
    }
    return 0;
  }
  update(dt) {
    this.t += dt;
    const d = this.d, k = clamp(d.t / d.delay, 0, 1), map = G.world && G.world.map;
    if (this.st < 0 && d.t >= d.delay) this.st = 0; else if (this.st >= 0) this.st += dt;
    const I = this.flashI();
    if (I > 0.25) light(d.x, d.y, d.r * 1.8, 0.9 * I, 140, '#8aa8ff'); // the sheet flash lights the floor under it
    if (this.st < 0 && k > 0.15 && Math.random() < dt * 30) { // drizzle from the belly
      const a = rand(TAU), rr = Math.sqrt(Math.random()) * d.r * 0.85, x = d.x + Math.cos(a) * rr, y = d.y + Math.sin(a) * rr;
      if (!map || map.isFloor(x, y)) spawn({ type: 'spark', x, y, z: CLOUD_Z - 6, vz: -480, g: 0, life: 0.3, size: 0.8, ramp: ['#7f94c0'], hot: '#7f94c0', len: 12, add: false });
    }
    light(d.x, d.y, d.r * 1.3, 0.2 + 0.3 * k, 90, '#6080c0');
    return this.st < 0.7 && this.t < d.delay + 3;
  }
  draw(ctx) {
    const d = this.d, k = clamp(d.t / d.delay, 0, 1), st = this.st, grow = Math.min(1, d.t / 0.45), pos = this.pos;
    const fade = st < 0 ? Math.min(1, d.t / 0.2) : Math.max(0, 1 - st / 0.7), sp = st < 0 ? 1.12 - 0.12 * k : 1 + st * 0.9, I = this.flashI(), S = st < 0 ? 0 : Math.max(0, 1 - st / 0.35);
    const Z = st < 0 ? 0 : Math.max(0, 1 - st / 0.1); // the strike frames: the whole underside lit from below
    const [cx, cy] = wp(d.x, d.y, CLOUD_Z), R = this.R * sp, size = (p) => p.s * (0.55 + 0.45 * grow);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.7 * fade * grow; ctx.drawImage(puffSprite('#1a2034', 0), cx - R * 1.02, cy - R * ISO - 16, R * 2.04, R * ISO * 2 + 18); // the heavy mass the billows sit on
    this.puffs.forEach((p, i) => { // each billow: the slate body, a darker self-shadowed underside, cool sky light on the top
      const [x, y] = this.puffAt(p, sp), s = size(p), h = s * p.sq;
      pos[i * 2] = x; pos[i * 2 + 1] = y;
      ctx.globalAlpha = (p.rr > this.R * 0.8 ? 0.85 : 1) * fade; ctx.drawImage(puffSprite(SLATE_C, p.v), x - s, y - h, s * 2, h * 2);
      ctx.globalAlpha = 0.55 * fade; ctx.drawImage(puffSprite('#161a2c', (p.v + 2) % 4), x - s * 0.85, y - h * 0.05, s * 1.7, h * 1.05);
      if (!p.belly) { ctx.globalAlpha = 0.42 * fade; ctx.drawImage(puffSprite('#6474a8', (p.v + 1) % 4), x - s * 0.7, y - h * 1.1, s * 1.25, h * 1.05); }
    });
    ctx.globalCompositeOperation = 'lighter'; // lit from below: the near belly's underside (the lower silhouette) by the charge and the strike; a sheet flash lights the billows round it from inside
    const fc = I > 0 ? this.flashAt : null, K = fxK();
    this.puffs.forEach((p, i) => {
      const x = pos[i * 2], y = pos[i * 2 + 1], s = size(p), h = s * p.sq;
      if (p.belly) {
        const near = clamp((y - cy) / (R * ISO) + 0.35, 0, 1), L = near * ((0.1 + 0.25 * k) + S * 0.9 * Math.max(0.3, 1 - Math.abs(x - cx) / (R * 1.1))) + Z * 0.55 * Math.max(0, 1 - Math.abs(x - cx) / (R * 1.2));
        if (L > 0.02) { ctx.globalAlpha = Math.min(0.85, L) * fade * K; ctx.drawImage(puffSprite('#4466d0', (p.v + 3) % 4), x - s * 0.85, y + h * 0.25, s * 1.7, h * 0.85); }
      }
      if (fc) {
        const L = I * Math.max(0, 1 - Math.hypot(x - fc[0], (y - fc[1]) * 1.6) / 80) * 0.6;
        if (L > 0.02) { ctx.globalAlpha = L * fade * K; ctx.drawImage(puffSprite('#3450b8', p.v), x - s * 0.9, y - h * 0.9, s * 1.8, h * 1.8); }
      }
    });
    if (Z > 0) { ctx.globalAlpha = 0.45 * Z * fade * K; ctx.drawImage(puffSprite('#5878e0', 1), cx - R * 0.85, cy - R * ISO * 0.25, R * 1.7, R * ISO * 1.05); }
    if (fc) {
      glow(ctx, fc[0], fc[1] + 4, 40, '#2a40a8', 0.35 * I * fade);
      if (this.bolt) drawBoltP(ctx, [{ p: this.bolt, w: 0.6 }], LIGHT, I * fade, 2, '#e8f0ff', 0.6, deep(BLUE, 0.3));
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
// its ground telegraph: the cloud's shadow, a clear ring at the strike's radius and a charge filling out to it
function cloudRing(ctx, d) {
  const k = clamp(d.t / d.delay, 0, 1), [x, y] = wp(d.x, d.y), R = d.r * R2PX, grow = Math.min(1, d.t / 0.3), F = R * (0.12 + 0.88 * k);
  onFloor(ctx, d.x, d.y, d.r + 0.25, () => {
    ctx.globalCompositeOperation = 'source-over';
    floorGlow(ctx, x, y, R * 1.2, '#020308', (0.3 + 0.25 * k) * grow); // the cloud's shadow
    ctx.strokeStyle = '#03050c'; ctx.globalAlpha = 0.5 * grow; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, x, y, F * 1.1, deep(BLUE, 0.45), 0.2 + 0.25 * k); // the charge filling toward the strike
    ring(ctx, x, y, F, BLUE, 0.3 + 0.3 * k);
    ctx.strokeStyle = BLUE; ctx.globalAlpha = 0.45 * grow * fxK(); ctx.lineWidth = 3.5; ctx.beginPath(); ctx.ellipse(x, y, R - 1, (R - 1) * ISO, 0, 0, TAU); ctx.stroke(); // the edge: where it will land
    ctx.strokeStyle = '#cfe0ff'; ctx.globalAlpha = 0.55 * grow; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    crackle(ctx, x, y, R, (0.3 + 0.55 * k) * grow, LIGHT, d.t, 5);
  });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
class Refract { // the shock ring bending the scene round it
  constructor(x, y, r, dur = 0.4, k = 0.08) { Object.assign(this, { x, y, r, dur, k, t: 0, add: false }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const q = this.t / this.dur, e = 1 - (1 - q) * (1 - q), [x, y] = wp(this.x, this.y), R = this.r * R2PX * (0.15 + 0.85 * e);
    onFloor(ctx, this.x, this.y, this.r + 0.3, () => {
      refractRing(ctx, x, y, R, 8, this.k * (1 - q));
      ctx.globalCompositeOperation = 'lighter';
      crackle(ctx, x, y, R, 0.9 * (1 - q), LIGHT, this.t, 9);
    });
    ctx.globalAlpha = 1;
  }
}
function thunderheadBlast(x, y, r, el, fx, opts) {
  skyStrike(x, y, { lead: 0.03, from: CLOUD_Z - 8, r, w: 4.6, big: 1.2 + r * 0.06, color: LIGHT, disc: Math.min(34, r * R2PX * 0.4), discCol: '#bcd4ff', bloom: 0.3, bloomT: 0.1, halo: 0.5, prof: SKY, spider: 4, rough: 0.32, light: 1, hotR: [4.5, 2] }); // out of the cloud's belly
  addFx(new Lichtenberg({ w: G.world, x, y, len: r * 0.95, radial: 6, growT: 0.16, cool: 1.6 }), 'ground');
  setTimeout0(() => addFx(new Refract(x, y, r, 0.42, 0.1)), 0.06);
  sparks(x, y, 4, 14, LIGHT, 1.2, 1.1);
  puffs(x, y, 2, 6, '#262838', 14, 0.5);
  flash(0.08); light(x, y, r * 2.2, 0.6, 30, LIGHT); hitStop(0.04);
  if (opts.shake !== false) camera.shake(10);
  if (opts.sound !== false) { sfx('light'); sfx('explode', 0.8); }
  return true;
}
// a delayed call on the effect clock (stepped tests advance it; no real timers)
function setTimeout0(fn, delay) { addFx({ t: 0, update(dt) { this.t += dt; if (this.t >= delay) { fn(); return false; } return true; }, draw() {} }); }

// ---------------------------------------------------------------- L6 plasma (Ball Lightning)
// A churning ball: arcs turning inside a glow, its size breathing +-10%, a halo; every 0.2 s it throws a zap of two
// frames to up to three foes within 1.8 tiles, or to the floor when none is near.
class Zap {
  constructor(x0, y0, z0, x1, y1, z1) { this.t = 0; this.add = true; const [a, b] = wp(x0, y0, z0), [c, d] = wp(x1, y1, z1); this.p = jagPts(a, b, c, d, 0.3, 6); this.e = [c, d]; }
  update(dt) { this.t += dt; return this.t < 0.075; }
  draw(ctx) {
    const s = [{ p: this.p, w: 1 }];
    drawBolt(ctx, s, LIGHT, 1, 2, '#ffffff', 1, 0.8, BLUE);
    glow(ctx, this.e[0], this.e[1], 7, BLUE, 0.5); if (this.t < 0.02) hot(ctx, this.e[0], this.e[1], 3, '#ffffff', 1);
    ctx.globalAlpha = 1;
  }
}
const plasmaShape = {
  draw(ctx, x, y, a, s, E, t, extra) {
    const op = ctx.globalCompositeOperation, b = 1 + 0.1 * noise2(t * 9, 3.1), r = 12 * s * b;
    ctx.globalCompositeOperation = 'source-over'; // a dark bed so the arcs read on any floor
    ctx.globalAlpha = 0.45; ctx.drawImage(puffSprite('#060a24', 1), x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y, 30 * s, deep(BLUE, 0.45), 0.4);
    glow(ctx, x, y, 14 * s * b, '#2c48d8', 0.5);
    for (let i = 0; i < 5; i++) { // arcs churning inside the ball and licking past its skin, on noisy (not even) turns
      const q = t * (6 + i * 2.3) * (i % 2 ? 1 : -1) + i * 1.7 + noise2(t * 3 + i, i * 5.1) * 1.6, q2 = q + 1.8 + noise2(t * 5, i * 3.3) * 0.9, out = i < 2 ? 1.55 : 1;
      const pts = jagPts(x + Math.cos(q) * r * out, y + Math.sin(q) * r * 0.85 * out, x + Math.cos(q2) * r * 0.5, y + Math.sin(q2) * r * 0.5, 0.45, 3);
      drawBolt(ctx, [{ p: pts, w: 0.7 }], LIGHT, 0.9, 2.2, '#e8f0ff', 1, 0.6, deep(BLUE, 0.3));
    }
    hot(ctx, x, y, 7 * s * b, LIGHT, 0.45);
    hot(ctx, x, y, 3 * s, '#ffffff', 1); // the only white: a pinpoint heart
    ctx.globalAlpha = 0.35 + 0.2 * noise2(t * 13, 7); ctx.strokeStyle = LIGHT; ctx.lineWidth = 1; // a broken skin
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.2, r * 1.05, 0, t * 3, t * 3 + 3.6); ctx.stroke();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
  },
  trail(x, y, z, E, dt, s) {
    if (Math.random() < dt * 30) spawn({ type: 'ember', x: x + rand(-0.08, 0.08), y: y + rand(-0.08, 0.08), z: z + rand(-4, 4), vz: rand(-10, 10), life: rand(0.2, 0.4), size: rand(0.6, 1.1), ramp: ['#ffffff', LIGHT, BLUE], add: true, seed: rand(9) });
  },
};
function plasmaTick(pr, dt) {
  if ((pr.zapT = (pr.zapT ?? 0.05) - dt) > 0) return;
  pr.zapT = 0.2;
  const w = pr.world, foes = w.hostiles(pr.team, pr.x, pr.y, 1.8).slice(0, 3);
  if (foes.length) for (const f of foes) addFx(new Zap(pr.x, pr.y, pr.z, f.x, f.y, 24));
  else for (let i = 0; i < 2; i++) { const a = rand(TAU), d = rand(0.5, 1.2), x = pr.x + Math.cos(a) * d, y = pr.y + Math.sin(a) * d; if (w.map.isFloor(x, y)) { addFx(new Zap(pr.x, pr.y, pr.z, x, y, 0)); sparks(x, y, 0, 2, LIGHT, 0.5); } }
  light(pr.x, pr.y, 3, 1, pr.z, LIGHT);
}

// ---------------------------------------------------------------- L7 arcs crawling on shocked bodies
class ArcCrawl { // one crisp arc crawling over the body (and a twig off it), re-jagged every 2-3 frames; its core glows through the dark
  constructor(c) { Object.assign(this, { c, t: 0, left: 0.5, add: true, hold: 0, arc: null, twig: null }); }
  update(dt) {
    const c = this.c;
    this.t += dt; this.left -= dt;
    if (Math.random() < dt * 3) sparks(c.x, c.y, rand(14, 36), 1, LIGHT, 0.4);
    if (c.dead || this.left <= 0) { c._arc = null; return false; }
    if ((this.hold -= dt * 60) <= 0) {
      this.hold = randi(2, 3);
      const sc = c.scale || 1, h = Math.min(110, (c.spriteH || 40) * sc * 0.8), bw = 8 * sc, [x, y] = wp(c.x, c.y);
      const z0 = rand(h * 0.3, h * 0.9), a = rand(TAU), len = h * rand(0.4, 0.6), x0 = x + rand(-bw, bw);
      this.arc = jagPts(x0, y - z0, x0 + Math.cos(a) * len * 0.6, y - clamp(z0 + Math.sin(a) * len, 6, h), 0.45, 3);
      const m = this.arc.length / 2, j = randi(1, Math.max(1, m - 2)) * 2, ta = a + (Math.random() < 0.5 ? 1 : -1) * rand(0.6, 1.2);
      this.twig = m > 3 ? jagPts(this.arc[j], this.arc[j + 1], this.arc[j] + Math.cos(ta) * len * 0.3, this.arc[j + 1] + Math.sin(ta) * len * 0.3, 0.45, 3) : null;
    }
    return true;
  }
  draw(ctx) {
    if (!this.arc) return;
    const a = Math.min(1, this.left / 0.15), K = fxK();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = deep(BLUE, 0.25); ctx.globalAlpha = 0.55 * a * K; ctx.lineWidth = 4; strokePts(ctx, this.arc);
    ctx.strokeStyle = '#6f9cff'; ctx.globalAlpha = 0.95 * a * K; ctx.lineWidth = 2; strokePts(ctx, this.arc);
    if (this.twig) { ctx.lineWidth = 1; strokePts(ctx, this.twig); }
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) {
    if (!this.arc) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = '#e8f2ff'; ctx.globalAlpha = Math.min(1, this.left / 0.15); ctx.lineWidth = 1; strokePts(ctx, this.arc);
    ctx.globalAlpha = 1;
  }
}
function tameHit(tgt, col) { // combat's own hit motes (white 'glow' puffs) for this element: smaller, in its colour
  for (let i = particles.length - 1, n = 0; i >= 0 && n < 30; i--, n++) {
    const q = particles[i];
    if (q.type === 'glow' && q.add && Math.abs(q.x - tgt.x) < 0.7 && Math.abs(q.y - tgt.y) < 0.7 && /^#fff/i.test(q.color || '')) { q.color = col; q.size *= 0.55; q.size1 *= 0.55; }
  }
}
let arcLive = 0;
function arcHit(src, tgt, dmg, el) {
  if (el !== 'light' || !fromHero(src) || tgt.isPlayer || tgt.dead) return;
  tgt.flash = Math.min(tgt.flash || 0, 0.05); // (combat's white silhouette flash: a 3-frame beat, not a cotton ball)
  tameHit(tgt, BLUE);
  if (tgt._arc) { tgt._arc.left = 0.5; return; }
  if (arcLive >= (G.touch ? 6 : 14)) return;
  arcLive++;
  const e = new ArcCrawl(tgt), up = e.update.bind(e);
  e.update = (dt) => { const r = up(dt); if (!r) arcLive--; return r; };
  tgt._arc = addFx(e);
}

// ---------------------------------------------------------------- L8 Static Field dome
// A faint shell at the field's exact radius (a low hemisphere: a whisper of fill, its edge brighter on the near side than
// the far), a crisp ring on the floor at that radius, and 3-6 short jagged arcs at any moment climbing the shell's curve
// toward its crown, where a small star flares as they arrive. The dome stands only over the room: in each direction it
// is cut where the floor ends (a wall, the void), so nothing of it shows over a wall's face or top.
const DOME_N = 48;
function domeReach(x, y, r) { // how far open floor runs from the centre in each direction (shares of r; a doorway stops it)
  const m = G.world && G.world.map;
  return Float32Array.from({ length: DOME_N }, (_, i) => {
    if (!m) return 1;
    const c = Math.cos((i / DOME_N) * TAU), s = Math.sin((i / DOME_N) * TAU), ox = -s * 0.5, oy = c * 0.5;
    for (let d = 0.15; d <= r; d += 0.15) { const px = x + c * d, py = y + s * d; if (!m.isFloor(px, py) || !m.isFloor(px + ox, py + oy) || !m.isFloor(px - ox, py - oy)) return Math.max(0.05, (d - 0.15) / r); }
    return 1;
  });
}
class StaticDome {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.6, add: true, arcs: [], crown: -1 });
    this.R = r * R2PX; this.H = clamp(this.R * 0.5, 36, 92);
    this.reach = domeReach(x, y, r);
    const dome = this;
    addFx({ add: true, update: () => dome.t < dome.dur, draw: (ctx) => dome.floorRing(ctx) }, 'ground'); // bodies stand on it
  }
  e() { const q = Math.min(1, this.t / 0.3); return 1 - (1 - q) * (1 - q); } // the shell spreads with the damage
  a() { const t = this.t; return t < 0.05 ? t / 0.05 : t < 0.36 ? 1 : Math.max(0, 1 - (t - 0.36) / 0.24); }
  rf(th) { return this.reach[Math.round((((th % TAU) + TAU) % TAU) / TAU * DOME_N) % DOME_N]; }
  clip(e) { // the cut dome's footprint on screen: per sector its floor wedge, its cut face and its shell, all wound alike
    if (e >= 1 && this.full) return this.full;
    const p = new Path2D(), [x0, y0] = wp(this.x, this.y), R = this.R, H = this.H * e, mer = [], NB = 40, top = (this.top = new Float32Array(NB + 1).fill(1e9));
    for (let i = 0; i < DOME_N; i++) {
      const th = (i / DOME_N) * TAU, c = Math.cos(th) * R, s = Math.sin(th) * R * ISO, dm = Math.min(e, this.reach[i]), pts = [x0 + c * dm, y0 + s * dm];
      for (let k = 0; k <= 5; k++) { const d = dm * (1 - k / 5); pts.push(x0 + c * d, y0 + s * d - H * Math.sqrt(Math.max(0, 1 - (d / e) ** 2))); }
      mer.push(pts);
      for (let k = 0; k <= 10; k++) { // its skyline: the highest point of the cut dome in each column of the screen
        const d = dm * (1 - k / 10), sx = x0 + c * d, b = Math.round(((sx - x0) / (R * e) + 1) * NB / 2);
        if (b >= 0 && b <= NB) top[b] = Math.min(top[b], y0 + s * d - H * Math.sqrt(Math.max(0, 1 - (d / e) ** 2)));
      }
    }
    const poly = (q) => {
      const n = q.length / 2;
      let A = 0; for (let j = 0; j < n; j++) { const k = ((j + 1) % n) * 2; A += q[j * 2] * q[k + 1] - q[k] * q[j * 2 + 1]; }
      for (let j = 0; j < n; j++) { const i = A >= 0 ? j : n - 1 - j; if (j) p.lineTo(q[i * 2], q[i * 2 + 1]); else p.moveTo(q[i * 2], q[i * 2 + 1]); }
      p.closePath();
    };
    for (let i = 0; i < DOME_N; i++) {
      const a = mer[i], b = mer[(i + 1) % DOME_N], q = a.slice();
      poly([x0, y0, a[0], a[1], b[0], b[1]]);
      for (let j = b.length - 2; j >= 0; j -= 2) q.push(b[j], b[j + 1]);
      poly(q);
    }
    if (e >= 1) { this.full = p; this.fullTop = top; }
    return p;
  }
  at(th, ph) { const [x, y] = wp(this.x, this.y), e = this.e(), q = this.R * e * Math.cos(ph); return [x + Math.cos(th) * q, y + Math.sin(th) * q * ISO - this.H * e * Math.sin(ph)]; }
  floorRing(ctx) { // the exact radius on the floor: bright on the near half, dimmer behind
    const [x, y] = wp(this.x, this.y), R = this.R * this.e(), a = this.a(), K = fxK();
    if (R < 4) return;
    onFloor(ctx, this.x, this.y, this.r + 0.3, () => {
      ctx.lineCap = 'round';
      for (const [a0, a1, s] of [[Math.PI, TAU, 0.45], [0, Math.PI, 1]]) {
        const arc = () => { ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, a0, a1); ctx.stroke(); };
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#03050c'; ctx.globalAlpha = 0.4 * a * s; ctx.lineWidth = 4; arc();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = deep(BLUE, 0.35); ctx.globalAlpha = 0.5 * a * s * K; ctx.lineWidth = 3; arc();
        ctx.strokeStyle = '#bcd8ff'; ctx.globalAlpha = 0.6 * a * s; ctx.lineWidth = 1; arc();
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  path(arc) { // up the shell from ph0 to ph1, every span jagged, a short fork off its middle
    const out = [], n = 4;
    let [px, py] = this.at(arc.th, arc.ph0);
    out.push(px, py);
    for (let i = 1; i <= n; i++) {
      const f = i / n, [x, y] = this.at(arc.th + arc.tw * f, arc.ph0 + (arc.ph1 - arc.ph0) * f);
      const seg = jagPts(px, py, x, y, 0.45, 4); for (let j = 2; j < seg.length; j++) out.push(seg[j]);
      px = x; py = y;
    }
    const segs = [{ p: out, w: 1 }], m = out.length / 2;
    if (arc.fork && m > 4) {
      const j = randi(1, m - 3), fx = out[j * 2], fy = out[j * 2 + 1], dx = out[j * 2 + 2] - fx, dy = out[j * 2 + 3] - fy, b = Math.atan2(dy, dx) + (Math.random() < 0.5 ? -1 : 1) * rand(0.6, 1.1), l = rand(7, 13);
      segs.push({ p: jagPts(fx, fy, fx + Math.cos(b) * l, fy + Math.sin(b) * l, 0.4, 3), w: 0.5 });
    }
    return segs;
  }
  update(dt) {
    this.t += dt;
    if (this.t < 0.42) { // keep 3-6 arcs alive on the shell
      const want = 3 + Math.round(3 * Math.min(1, this.t / 0.1) * (0.5 + 0.5 * Math.sin(this.t * 37)));
      while (this.arcs.length < want) {
        let th = rand(TAU);
        for (let k = 0; k < 6 && this.rf(th) < 0.6; k++) th = rand(TAU); // (on the open side: none crowd the caster where a wall cuts the dome)
        const top = Math.random() < 0.4, ph0 = Math.max(Math.acos(Math.min(1, this.rf(th))), top ? rand(1, 1.25) : rand(0, 0.9)); // (it starts over the floor)
        const arc = { th, ph0, ph1: top ? Math.PI / 2 : Math.min(Math.PI / 2, ph0 + rand(0.25, 0.45)), tw: rand(-0.3, 0.3), t: 0, life: rand(0.06, 0.12), hold: 0, fork: Math.random() < 0.7, top };
        arc.far = Math.sin(th) < -0.15; // behind the caster, seen through the shell: dimmer
        this.arcs.push(arc);
        if (top) this.crown = this.t;
        if (ph0 < 0.12 && Math.random() < 0.4) { const [tx, ty] = tileOf(...this.at(th, 0)); sparks(tx, ty, 0, 2, LIGHT, 0.5); }
      }
    }
    for (const a of this.arcs) { a.t += dt; if ((a.hold -= dt * 60) <= 0) { a.hold = HOLDS[randi(0, 4)]; a.segs = this.path(a); } }
    this.arcs = this.arcs.filter((a) => a.t < a.life);
    light(this.x, this.y, this.r * 1.2, 0.7 * this.a(), 40, LIGHT);
    return this.t < this.dur;
  }
  draw(ctx) {
    const a = this.a(), e = this.e(), [x, y] = wp(this.x, this.y), R = this.R * e, V = Math.hypot(R * ISO, this.H * e), K = fxK();
    if (R < 4) return;
    ctx.save();
    ctx.clip(this.clip(e));
    const top = e >= 1 && this.fullTop ? this.fullTop : this.top, NB = top.length - 1, sky = () => { // (the cut dome's skyline)
      ctx.beginPath(); let on = false;
      for (let b = 0; b <= NB; b++) { if (top[b] > 1e8) continue; const sx = x + (b / NB * 2 - 1) * R; if (on) ctx.lineTo(sx, top[b]); else { ctx.moveTo(sx, top[b]); on = true; } }
      ctx.stroke();
    };
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#3a64d8'; ctx.globalAlpha = 0.09 * a * K; // the shell: a whisper of fill
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, Math.PI); ctx.ellipse(x, y, R, V, 0, Math.PI, TAU); ctx.fill();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = deep(BLUE, 0.3); ctx.globalAlpha = 0.16 * a * K; ctx.lineWidth = 10; sky(); // its skyline: a soft fresnel band, a thin bright edge
    ctx.strokeStyle = '#9cc0ff'; ctx.globalAlpha = 0.3 * a; ctx.lineWidth = 1.5; sky();
    for (const arc of this.arcs) { // the arcs climbing it
      if (!arc.segs) continue;
      const f = arc.t / arc.life, al = (f < 0.2 ? 1 : 1 - (f - 0.2) / 0.8) * (arc.far ? 0.45 : 1) * a;
      underlay(ctx, arc.segs, 1.6, al * 0.8, LINK);
      drawBoltP(ctx, arc.segs, LIGHT, al, 1.7, '#f2f8ff', 0.7, deep(BLUE, 0.25), LINK);
    }
    const [cx, cy] = this.at(0, Math.PI / 2), u = this.t - this.crown, pulse = this.crown >= 0 && u < 0.12 ? 1 - u / 0.12 : 0; // the crown
    glow(ctx, cx, cy, 9, BLUE, (0.25 + 0.35 * pulse) * a);
    star(ctx, cx, cy, 8 + 6 * pulse, LIGHT, (0.35 + 0.5 * pulse) * a, this.t * 3);
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    const u = this.t - this.crown;
    if (this.crown < 0 || u > 0.05 || this.t > 0.45) return;
    const [cx, cy] = this.at(0, Math.PI / 2); hot(ctx, cx, cy, 2.5, '#ffffff', 1 - u / 0.05); ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- L9 spark shower (lightning blasts)
class Pop { // a lightning blast's pop: two frames of white, a short blue star, a crackling edge out to the blast radius
  constructor(x, y, r, col) { Object.assign(this, { x, y, r, col, t: 0, add: true, seed: randi(0, 9) }); }
  update(dt) { this.t += dt; return this.t < 0.3; }
  draw(ctx) {
    const k = this.t / 0.3, [x, y] = wp(this.x, this.y), e = 1 - (1 - k) * (1 - k), rr = Math.min(1.3, this.r);
    if (k < 0.3) star(ctx, x, y - 8, 20 * rr, this.col, 0.85 * (1 - k / 0.3), 0.4);
    glow(ctx, x, y - 6, 14 * rr, BLUE, 0.5 * (1 - k));
    onFloor(ctx, this.x, this.y, this.r + 0.3, () => crackle(ctx, x, y, this.r * R2PX * (0.25 + 0.75 * e), 1 - k, this.col, this.t, this.seed));
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { if (this.t < 0.034) { const [x, y] = wp(this.x, this.y); hot(ctx, x, y - 8, 4 + 3 * Math.min(1.3, this.r), '#ffffff', 1); ctx.globalAlpha = 1; } }
}
function sparkBlast(x, y, r, el, fx, opts) {
  if (el !== 'light' || !(fx === 'explosion' || fx === 'lightning' || fx === 'storm')) return false;
  addFx(new Pop(x, y, r, LIGHT));
  sparks(x, y, 10, Math.min(30, 10 + r * 11), LIGHT, 0.9 + r * 0.45, 1.2);
  light(x, y, 3 + r * 2.5, 1.4, 20, LIGHT);
  if (opts.shake !== false) camera.shake(Math.min(10, 2 + r * 3 * (opts.shakeMul ?? 1)));
  if (opts.sound !== false) sfx(r > 1.2 ? 'explode' : 'light', Math.min(1, 0.5 + r * 0.25));
  return true;
}

// ---------------------------------------------------------------- L10 braided lightning beam
// Three strands of the canonical jagged bolt wound round the beam's line (a helix seen side on: each crosses the line
// and back), each re-jagged on its own 2-1-3 frame hold with 2-3 short side forks, thin at both ends over a dark
// hairline; coloured pulses ride the strands, a small star caps the far end. No white bar: the braid is the beam.
// A strand is built in the beam's own frame (f along it, v px across), so between holds it rides the beam as it swings.
const BRAID_C = ['#7fd8ff', '#5b8cff', '#9a84ff'];
function braidStrand(s, L, amp, t) {
  const n = Math.max(5, Math.round(L / 26)), ph0 = -t * 22 + (s * TAU) / 3, g = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, env = Math.sin(Math.PI * Math.min(1, f * 1.12));
    g.push(f * L, (Math.sin(f * L * 0.045 + ph0 + 0.7 * noise2(f * 3 + s * 7, t * 2)) * amp + rand(-3, 3)) * env);
  }
  const trunk = [g[0], g[1]];
  for (let i = 1; i <= n; i++) jagPts(g[i * 2 - 2], g[i * 2 - 1], g[i * 2], g[i * 2 + 1], 0.36, 5, trunk);
  const segs = [{ p: trunk, w: 1 }], m = trunk.length / 2;
  for (let k = randi(2, 3); k > 0; k--) { // short side forks, leaning forward and out from the line
    const j = randi(Math.floor(m * 0.15), Math.floor(m * 0.85)), u = trunk[j * 2], v = trunk[j * 2 + 1], side = Math.abs(v) > 3 ? Math.sign(v) : Math.random() < 0.5 ? -1 : 1;
    const b = side * rand(0.5, 1.05), l = rand(9, 18);
    segs.push({ p: jagPts(u, v, u + Math.cos(b) * l, v + Math.sin(b) * l, 0.42, 4), w: 0.45 });
  }
  for (const sg of segs) for (let i = 0; i < sg.p.length; i += 2) sg.p[i] /= L; // u px -> share of the beam
  return segs;
}
function braidDraw(ctx, bm, ax, ay, bx, by) {
  const t = bm.t, L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L;
  // (the Lancer's own energy lance fills the line itself: the braid winds round it, never over its middle)
  const lance = !!SKILLS[bm.o?.sk]?.m?.lance, amp = lance ? 18 : 11;
  const st = bm._braid || (bm._braid = { t, s: [0, 1, 2].map((i) => ({ hold: 0, hi: i * 2, segs: null, w: [] })) }), fr = clamp((t - st.t) * 60, 0, 4);
  st.t = t;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (!lance) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(BLUE, 0.5); ctx.globalAlpha = 0.14; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  st.s.forEach((sd, s) => {
    if ((sd.hold -= fr) <= 0 || !sd.segs) { sd.hold = HOLDS[sd.hi++ % HOLDS.length]; sd.segs = braidStrand(s, L, amp, t); }
    const W = sd.segs.map((sg, i) => { // into world px along the beam as it is now
      const q = sd.w[i] || (sd.w[i] = { p: [], w: sg.w }), p = q.p; p.length = sg.p.length;
      for (let k = 0; k < sg.p.length; k += 2) { const f = sg.p[k], v = sg.p[k + 1]; p[k] = ax + (bx - ax) * f + nx * v; p[k + 1] = ay + (by - ay) * f + ny * v; }
      return q;
    });
    W.length = sd.segs.length;
    const a = 0.85 + 0.15 * Math.sin(t * 50 + s * 2);
    underlay(ctx, W, 1.9, 1.1, LINK); // (a dark hairline: crisp over the lance and a bright floor)
    drawBoltP(ctx, W, BRAID_C[s], a, 2.1, '#eef6ff', 0.75, deep(BRAID_C[s], 0.3), LINK);
    const P = W[0].p, n = P.length / 2 - 1, f = 0.12 + ((t * 3 + s / 3) % 1) * 0.76, i = Math.round(f * n) * 2; // a pulse riding the strand
    hot(ctx, P[i], P[i + 1], 3.5, BRAID_C[s], 0.7);
  });
  glow(ctx, bx, by, 13, BLUE, 0.5); star(ctx, bx, by, 11 + 3 * noise2(t * 20, 1), LIGHT, 0.75, t * 5); hot(ctx, bx, by, 2.5, '#ffffff', 0.9); // (nothing at the hand: the hero stays visible)
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
function braidTick(bm, dt) {
  const s = bm.src;
  for (const [ex, ey] of bm.ends) {
    if (Math.random() < dt * 14) { // arcs leap off the beam to the floor
      const f = rand(0.25, 0.9), bx = s.x + (ex - s.x) * f, by = s.y + (ey - s.y) * f, a = Math.atan2(ey - s.y, ex - s.x) + (Math.random() < 0.5 ? 1 : -1) * rand(1, 1.9), d = rand(0.6, 1.3);
      const gx = bx + Math.cos(a) * d, gy = by + Math.sin(a) * d;
      if (bm.world.map.isFloor(gx, gy)) forkStrike(bx, by, 22, gx, gy, 0, { color: LIGHT, w: 1.6, branches: 1, dur: 0.12 });
    }
    if (Math.random() < dt * 40) sparks(ex, ey, 16, 1, LIGHT, 0.7);
    light(ex, ey, 2.8, 1.1, 16, LIGHT);
  }
  return true;
}

// ---------------------------------------------------------------- L11 lightning warp
// The caster's spot squashes into a column of light, a bolt joins both spots for three frames, the arrival bursts.
class Warp {
  constructor(x, y, col) { Object.assign(this, { x, y, col, t: 0, add: true }); }
  update(dt) { this.t += dt; return this.t < 0.22; }
  draw(ctx) {
    const k = this.t / 0.22, [x, y] = wp(this.x, this.y), h = 60 + 110 * k, w = 1.8 * (1 - k) + 0.4;
    streak(ctx, x, y - 30 - h * 0.25, h, w * 2.2, this.col, 1 - k, Math.PI / 2);
    streak(ctx, x, y - 30 - h * 0.25, h * 0.8, w, '#ffffff', 1 - k, Math.PI / 2);
    ctx.globalAlpha = 1;
  }
}
function warpBlink(p, x0, y0, x1, y1) {
  addFx(new Warp(x0, y0, LIGHT));
  forkStrike(x0, y0, 30, x1, y1, 30, { color: LIGHT, w: 2.4, branches: 1, dur: 0.07, contact: false });
  addFx(new Pop(x1, y1, 1.1, LIGHT));
  sparks(x1, y1, 20, 10, LIGHT, 0.9);
  light(x1, y1, 3.5, 1.5, 30, LIGHT);
  return true;
}

// ---------------------------------------------------------------- H1 god rays on holy ground
// Soft shafts of light slant down from above onto the zone, dust motes drifting in them; a clear ring of its radius.
let shaftImg = null;
function shaftSprite() { // 32 x 128: warm light fading down its length, soft at the sides
  if (shaftImg) return shaftImg;
  const c = spriteCanvas(32, 128), x = c.getContext('2d');
  for (let i = 0; i < 32; i++) {
    const side = Math.pow(Math.sin((Math.PI * (i + 0.5)) / 32), 1.6), g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,236,170,0)'); g.addColorStop(0.35, `rgba(255,236,170,${0.55 * side})`); g.addColorStop(1, `rgba(255,248,220,${0.9 * side})`);
    x.fillStyle = g; x.fillRect(i, 0, 1, 128);
  }
  return (shaftImg = frozen(c));
}
class Shafts {
  constructor(ar) {
    Object.assign(this, { ar, t: 0, add: true });
    const map = ar.world && ar.world.map;
    this.s = [];
    for (let i = 0; i < Math.max(3, Math.round(ar.r * 2)); i++) {
      const a = rand(TAU), d = Math.sqrt(Math.random()) * ar.r * 0.8;
      if (map && !map.isFloor(ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d)) continue; // (a shaft never lands on a wall)
      this.s.push({ a, d, ph: rand(TAU), w: rand(9, 17), sp: rand(0.5, 1.1) });
    }
  }
  update(dt) { this.t += dt; const ar = this.ar; return !(ar.t >= ar.dur || (ar.follow && ar.follow.dead) || !ar.world.hazards.includes(ar)); }
  draw(ctx) { // narrow and quiet: a zone the hero stands in all fight must not bury the targets
    const ar = this.ar, k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), img = shaftSprite();
    for (const s of this.s) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.t * s.sp + s.ph)), [x, y] = wp(ar.x + Math.cos(s.a) * s.d, ar.y + Math.sin(s.a) * s.d), h = 170;
      floorGlow(ctx, x, y, s.w * 0.8, '#ffe2a0', 0.12 * k * a); // where the shaft lands
      ctx.globalAlpha = 0.33 * k * a * fxK();
      const T = ctx.getTransform();
      ctx.translate(x, y); ctx.transform(1, 0, -0.32, 1, 0, 0); // slanting in from the upper left
      ctx.drawImage(img, -s.w / 2, -h, s.w, h);
      ctx.setTransform(T);
    }
    ctx.globalAlpha = 1;
  }
}
const godrays = {
  areaTick(ar, dt) {
    if (!ar._shafts) ar._shafts = addFx(new Shafts(ar));
    if (Math.random() < dt * 10 * ar.r) { // dust motes in the light
      const a = rand(TAU), d = Math.sqrt(Math.random()) * ar.r;
      spawn({ type: 'ember', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: rand(20, 90), vx: rand(0.1, 0.25), vy: rand(-0.05, 0.05), vz: rand(-12, -4), life: rand(1, 1.8), size: rand(0.5, 0.8), ramp: ['#fff2d0', '#ffd860'], add: true, fl: 6, seed: rand(9) });
    }
    light(ar.x, ar.y, ar.r * 1.3, 0.22, 20, '#ffd860');
    return true;
  },
  areaDraw(ctx, ar) { // the rim carries the zone; inside, only a faint warm wash
    const k = Math.min(1, ar.t * 4) * Math.min(1, (ar.dur - ar.t) * 2), [x, y] = wp(ar.x, ar.y), R = ar.r * R2PX;
    onFloor(ctx, ar.x, ar.y, ar.r + 0.2, () => {
      ctx.globalCompositeOperation = 'source-over'; // a dark groove under the gold ring: it reads on any floor
      ctx.strokeStyle = '#1a0e02'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      floorGlow(ctx, x, y, R * 1.05, deep('#ffd860', 0.3), 0.1 * k);
      ctx.strokeStyle = '#ffb83a'; ctx.globalAlpha = 0.4 * k * fxK(); ctx.lineWidth = 4; // (a soft gold band under the line: no wide ring sprite, whose band would fill the disc)
      ctx.beginPath(); ctx.ellipse(x, y, R - 1, (R - 1) * ISO, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#fff0b0'; ctx.globalAlpha = 0.85 * k; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1; ctx.globalAlpha = 0.4 * k; // a fine engraved ring inside, turning
      ctx.setLineDash([10, 7]); ctx.lineDashOffset = -ar.t * 14;
      ctx.beginPath(); ctx.ellipse(x, y, R * 0.82, R * 0.82 * ISO, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    return true;
  },
};

// ---------------------------------------------------------------- H2 holy feathers
// Real feathers, not confetti: three painted quills (a curved rachis, soft vanes of fine barbs fading to their edges, a
// split in the vane, down at the base), falling like a feather falls: rocking side to side with the tilt following the
// swing, slowly rolling round the shaft (its width narrows to the edge and the underside shows dimmer), a soft gold
// glow round each and a small shadow on the floor; they settle and fade.
let featherImgs = null;
function featherSprites() {
  if (featherImgs) return featherImgs;
  featherImgs = [0.12, -0.16, 0.22].map((bend, v) => {
    const W = 24, H = 80, c = spriteCanvas(W, H), x = c.getContext('2d');
    let sd = 77 + v * 131;
    const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const at = (f) => [W / 2 + Math.sin(f * Math.PI * 0.85) * bend * W, H - 3 - f * (H - 6)];
    const split = [rnd() < 0.5 ? -1 : 1, 0.4 + rnd() * 0.25]; // one side's vane parts here
    x.lineCap = 'round';
    for (let i = 0; i < 64; i++) { // the barbs, sweeping toward the tip, soft at their ends
      const f = 0.1 + (i / 64) * 0.88, [bx, by] = at(f), prof = Math.pow(Math.sin(Math.PI * Math.min(1, (f - 0.06) / 0.94)), 0.6) * (f > 0.85 ? 1 - (f - 0.85) * 3 : 1);
      for (const side of [-1, 1]) {
        if (side === split[0] && Math.abs(f - split[1]) < 0.025) continue;
        const len = W * 0.44 * prof * (side > 0 ? 1 : 0.78) * (0.85 + 0.3 * rnd()), sw = side === split[0] && f > split[1] ? 0.15 : 0;
        const ex = bx + side * len * (0.8 - sw), ey = by - len * (0.6 + sw);
        const g = x.createLinearGradient(bx, by, ex, ey);
        g.addColorStop(0, 'rgba(255,251,240,0.95)'); g.addColorStop(0.65, 'rgba(255,241,210,0.6)'); g.addColorStop(1, 'rgba(255,224,160,0)');
        x.strokeStyle = g; x.lineWidth = 1.4; x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx + side * len * 0.55, by - len * 0.12, ex, ey); x.stroke();
      }
    }
    for (let i = 0; i < 10; i++) { // down at the base
      const f = 0.04 + rnd() * 0.1, [bx, by] = at(f), side = rnd() < 0.5 ? -1 : 1;
      x.strokeStyle = 'rgba(255,246,228,0.45)'; x.lineWidth = 1; x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx + side * 5, by - 2, bx + side * (5 + rnd() * 4), by - 6 - rnd() * 4); x.stroke();
    }
    x.strokeStyle = 'rgba(190,140,60,0.95)'; x.lineWidth = 1.6; x.beginPath(); // the rachis
    for (let i = 0; i <= 20; i++) { const [px, py] = at(i / 20); if (i) x.lineTo(px, py); else x.moveTo(px, py); }
    x.stroke();
    return frozen(c);
  });
  return featherImgs;
}
class Feathers {
  constructor(x, y, n, spread, z0) {
    Object.assign(this, { add: false, f: [] });
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), d = Math.sqrt(Math.random()) * spread;
      this.f.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: z0 + rand(0, 40), vx: rand(-0.15, 0.15), vy: rand(-0.15, 0.15), vz: rand(-30, -18), ph: rand(TAU), om: rand(2.4, 3.6), sw: rand(5, 10), r0: rand(-0.5, 0.5), tb: rand(TAU), spin: rand(-1.6, 1.6), L: rand(19, 26), v: randi(0, 2), age: 0, life: rand(1.6, 2.4), rest: 0 });
    }
  }
  update(dt) {
    let live = 0;
    for (const q of this.f) {
      if (q.age >= q.life) continue;
      q.age += dt; live++;
      if (q.z > 0) {
        q.ph += q.om * dt; q.tb += q.spin * dt;
        q.x += q.vx * dt; q.y += q.vy * dt;
        q.z = Math.max(0, q.z + (q.vz * (0.75 + 0.45 * Math.abs(Math.cos(q.ph)))) * dt); // fastest through the bottom of each swing
      } else q.rest += dt;
    }
    return live > 0;
  }
  draw(ctx) {
    const imgs = featherSprites(), T = ctx.getTransform();
    for (const q of this.f) {
      if (q.age >= q.life) continue;
      const k = q.age / q.life, a = Math.min(1, q.age / 0.2) * (k > 0.75 ? (1 - k) / 0.25 : 1), sx = Math.sin(q.ph) * q.sw * Math.min(1, q.z / 20);
      const gx = isoX(q.x, q.y), gy = isoY(q.x, q.y), x = gx + sx, y = gy - q.z;
      const rot = q.z > 0 ? q.r0 + 0.75 * Math.cos(q.ph) : q.r0 + 1.3, roll = Math.cos(q.tb), sc = q.z > 0 ? 0.4 + 0.6 * Math.abs(roll) : 1;
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#140c04'; ctx.globalAlpha = 0.22 * a * Math.max(0, 1 - q.z / 140); // its shadow on the floor
      ctx.beginPath(); ctx.ellipse(gx + sx * 0.5, gy, q.L * 0.3, q.L * 0.11, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, q.L * 0.75, '#ffc850', 0.2 * a); // the holy light on it
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a * (roll < 0 && q.z > 0 ? 0.78 : 0.95);
      const c = Math.cos(rot), s = Math.sin(rot), w = q.L * 0.3 * sc;
      ctx.setTransform(T.a * c + T.c * s, T.b * c + T.d * s, -T.a * s + T.c * c, -T.b * s + T.d * c, T.a * x + T.c * y + T.e, T.b * x + T.d * y + T.f);
      if (q.z <= 0) ctx.scale(1, 0.55); // lying on the floor
      ctx.drawImage(imgs[q.v], -w / 2, -q.L / 2, w, q.L);
      ctx.setTransform(T);
    }
    ctx.globalAlpha = 1;
  }
}
function featherFall(x, y, n, spread = 0.9, z0 = 90) {
  n = fxN(n);
  addFx(new Feathers(x, y, n, spread, z0));
  for (let i = 0; i < n; i += 3) spawn({ type: 'ember', x: x + rand(-spread, spread), y: y + rand(-spread, spread), z: z0 * 0.6 + rand(0, 40), vz: rand(-20, -8), life: rand(0.6, 1.1), size: rand(0.5, 0.9), ramp: ['#fff2d0', '#ffd860'], add: true, seed: i });
}
class HolyColumn {
  constructor(x, y) { Object.assign(this, { x, y, t: 0, add: true }); }
  update(dt) { this.t += dt; light(this.x, this.y, 3, 0.8 * (1 - this.t / 0.7), 40, '#ffe9a0'); return this.t < 0.7; }
  draw(ctx) {
    const k = this.t / 0.7, a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85, [x, y] = wp(this.x, this.y), img = shaftSprite();
    ctx.globalAlpha = 0.3 * a * fxK(); ctx.drawImage(img, x - 15, y - 190, 30, 190);
    onFloor(ctx, this.x, this.y, 1, () => floorGlow(ctx, x, y, 30, deep('#ffd860', 0.35), 0.3 * a));
    ctx.globalAlpha = 1;
  }
}
class FeatherTrail { // feathers shed along a dash
  constructor(p) { Object.assign(this, { p, t: 0, add: true, acc: 0 }); }
  update(dt) { this.t += dt; if ((this.acc += dt * 26) >= 1) { this.acc--; featherFall(this.p.x, this.p.y, 1, 0.3, 30); } return this.t < 0.45; }
  draw() {}
}
function featherBlade(ctx, rn, f, x, y) { // a great feather falling quill-first, a streak of light behind it
  const [px, py] = wp(x, y, f.z), op = ctx.globalCompositeOperation, T = ctx.getTransform(), rot = Math.PI + 0.25, c = Math.cos(rot), s = Math.sin(rot);
  ctx.globalCompositeOperation = 'lighter';
  streak(ctx, px + 7, py - 26, 54, 1.2, '#ffc850', 0.55, Math.PI / 2 + 0.25);
  glow(ctx, px + 3, py - 12, 15, '#ffc850', 0.45);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.setTransform(T.a * c + T.c * s, T.b * c + T.d * s, -T.a * s + T.c * c, -T.b * s + T.d * c, T.a * (px + 3) + T.c * (py - 12) + T.e, T.b * (px + 3) + T.d * (py - 12) + T.f);
  ctx.drawImage(featherSprites()[1], -5.5, -16, 11, 32);
  ctx.setTransform(T);
  ctx.globalCompositeOperation = 'lighter'; hot(ctx, px, py + 1, 4, '#fff4d8', 0.9);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
  return true;
}

// ---------------------------------------------------------------- holy crosses on hits, Fist of the Heavens
let lastCross = -1, crossTok = 4;
function crossHit(src, tgt, dmg, el) {
  if (el !== 'holy' || !fromHero(src) || tgt.isPlayer) return;
  tgt.flash = Math.min(tgt.flash || 0, 0.05);
  tameHit(tgt, '#d0a030');
  const now = G.time || 0;
  crossTok = Math.min(3, crossTok + Math.max(0, now - lastCross) * 10); lastCross = now; // a few at once, a dozen a second
  if (crossTok < 1 || (tgt._xf && now - tgt._xf < 0.3)) return;
  crossTok--; tgt._xf = now;
  crossFlare(tgt.x, tgt.y, Math.min(60, (tgt.spriteH || 40) * (tgt.scale || 1) * 0.55), { s: 0.6 });
}
function fistStrike(x, y, E, p, i) {
  skyStrike(x, y, { color: '#ffc040', w: 4, r: 0.95, big: 0.85, halo: 0.6 });
  setTimeout0(() => { // holy bolts radiate out from the strike
    const n = 5, a0 = rand(TAU);
    for (let j = 0; j < n; j++) { const a = a0 + (j / n) * TAU; crossFlare(x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 10, { s: 0.55, dur: 0.38, vx: Math.cos(a) * 4.2, vy: Math.sin(a) * 4.2 }); }
  }, 0.14);
  sfx('light', 0.6); sfx('holy', 0.4);
  return true;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
const near = (foes, i) => foes[i % foes.length];
const sk = (cls, name) => Object.values(SKILLS).find((s) => s.classId === cls && s.name === name);
const cast = (p, cls, name, x, y) => { const s = sk(cls, name); p.aim = [x, y]; p.castLock = 0; return castSkill(p, s, 10, x, y); };
const mid = (foes) => [foes.reduce((a, f) => a + f.x, 0) / foes.length, foes.reduce((a, f) => a + f.y, 0) / foes.length];

export const DEFS = {
  fx: {
    forkbolt: {
      name: 'Forked Chain Lightning', cat: 'lightning', biome: 'storm', cls: 'wizard', at: [3, 9, 18],
      desc: 'The canonical bolt: a trunk with peeling branches re-jagged on a 2-1-3 frame hold; branches fade before the trunk, which erodes into motes. Dark underlay, emissive white core, contact sparks and scorch; chain hops 60 ms apart.',
      uses: 'Every lightning and holy chain (Chain Lightning, Constellation Shot, Radiant Cascade, Storm Wolves, Thundering rings), Lightning Bolt.',
      demo(w, p, foes) { cast(p, 'wizard', 'Chain Lightning', foes[0].x, foes[0].y); },
    },
    stepleader: {
      name: 'Step-Leader Sky Strike', cat: 'lightning', biome: 'void', cls: 'wizard', at: [5, 10, 24],
      desc: 'Faint leaders feel their way down out of the sky; the return stroke answers with a blinding forked trunk, a white flash disc on the floor, a shock ring a beat later, sparks, smoke and a scorch.',
      uses: 'Wrath of the Sky (Wizard), Fist of the Heavens (Paladin, in gold), Thunderhead.',
      demo(w, p, foes) { skyStrike(foes[0].x, foes[0].y, { r: 1 }); skyStrike(foes[3].x, foes[3].y, { r: 1, lead: 0.2 }); },
    },
    lichtenberg: {
      name: 'Thunderroot (Lichtenberg Figure)', cat: 'lightning', biome: 'storm', cls: 'totem_master', at: [6, 13, 60],
      desc: 'NEW ABILITY. One thin arc drops from the staff to the floor (the only vertical part), then a discharge tree crawls ALONG the floor from his feet: a trunk down the aim shedding side branches aimed ever further out (a widening fan) and twigs, the trunk stays lit end to end while it grows (its branches a step cooler); when the figure is done it is all struck at once for three frames (one continuous blue-white trunk, branches forking off it), then it cools cyan -> violet -> a steel thread over a dark burn; foes it reaches are struck (the crawling arc runs up their bodies).',
      uses: 'Thunderroot (Totem Master, replaces his Lightning Bolt).',
      demo(w, p, foes) { cast(p, 'totem_master', 'Thunderroot', foes[1].x, foes[1].y); },
    },
    lattice: {
      name: 'Storm Lattice', cat: 'lightning', biome: 'void', cls: 'totem_master', at: [6, 30, 80],
      desc: 'NEW ABILITY. A web of blue lightning snaps in link by link between the foes in reach (at most three links a node, and the staff), each link thinning to nothing at its nodes (no white knots over bodies) with a pale core only mid-span; it crackles for 1.5 s, pulses running along it, a small cold glow and a tight crackle at each node, shocked every 0.3 s.',
      uses: 'Storm Lattice (Totem Master, replaces his Chain Lightning).',
      demo(w, p, foes) { cast(p, 'totem_master', 'Storm Lattice', foes[0].x, foes[0].y); },
    },
    thunderhead: {
      name: 'Thunderhead', cat: 'lightning', biome: 'storm', cls: 'totem_master', at: [42, 73, 92], focus: [0.9, -3.1],
      desc: 'NEW ABILITY. A cool slate cumulus masses 150 px up (above the life bars): a flat belly of wide billows under a dome of varied ones, sky-lit tops, self-shadowed undersides; three sheet-lightning flashes light regions of it from inside (an intra-cloud bolt, the floor lit below) while drizzle falls and its shadow and a ring of the radius fill toward the strike. The bolt leaves the belly (the canonical forked bolt, thin at the cloud, feelers spreading along its base, thickest at the ground), the whole underside blazes on the strike frames, the cloud breaks up; a blue-white bloom of two frames, Lichtenberg spread, refracting crackle ring, sparks, smoke, a beat of hit-stop.',
      uses: 'Thunderhead (Totem Master, replaces his Earthquake).',
      demo(w, p, foes) { const [x, y] = mid(foes); cast(p, 'totem_master', 'Thunderhead', x, y); },
    },
    plasma: {
      name: 'Plasma Ball Lightning', cat: 'lightning', biome: 'void', cls: 'wizard', at: [12, 24, 40],
      desc: 'A churning plasma ball: tapered arcs on noisy turns inside a deep blue breathing body, white only in a pinpoint heart; every 0.2 s it zaps up to three foes within 1.8 tiles for two frames, or the floor when none is near.',
      uses: 'Ball Lightning (Wizard).',
      demo(w, p, foes) { cast(p, 'wizard', 'Ball Lightning', foes[1].x, foes[1].y); },
    },
    arccrawl: {
      name: 'Electrified Bodies', cat: 'lightning', biome: 'storm', cls: 'wizard', at: [3, 12, 28],
      desc: 'One small, crisp arc crawls over a body for 0.5 s after a lightning hit, re-jagged every 2-3 frames at a new spot on its silhouette, a spark falling now and then.',
      uses: 'Every lightning hit by the hero or his pets.',
      demo(w, p, foes) { for (const f of foes.slice(0, 4)) hit(p, f, 1, 'light', { silent: true }); },
    },
    staticdome: {
      name: 'Static Field Dome', cat: 'lightning', biome: 'storm', cls: 'wizard', at: [6, 14, 26], focus: [0.8, -0.6],
      desc: 'A faint shell at the exact radius (fill <= 0.08, a thin skyline, a fresnel band) over a crisp floor ring at that radius, bright on its near half and dim behind; 3-6 short jagged arcs at any moment (each with a fork) climb the shell toward the crown, re-struck on frame holds, where a small star flares as they arrive. The dome is cut where the floor ends in each direction, so nothing of it shows over a wall.',
      uses: 'Static Field (Wizard).',
      demo(w, p, foes) { cast(p, 'wizard', 'Static Field', foes[0].x, foes[0].y); },
    },
    sparkshower: {
      name: 'Welding Spark Shower', cat: 'lightning', biome: 'void', cls: 'wizard', at: [2, 8, 20],
      desc: 'Lightning blasts pop (two frames of white, a blue star) and throw sparks on gravity arcs that bounce twice: the bright head leads where the spark is, a short tail behind it thins and cools blue -> deep blue and fades; a crackling edge runs out to the blast radius, clipped to the floor.',
      uses: 'Every lightning explosion (Lightning Kick, Storm Dive, shocking procs, monsters).',
      demo(w, p, foes) { explosionFx(foes[0].x, foes[0].y, 1.2, 'light', 'explosion'); explosionFx(foes[3].x, foes[3].y, 0.8, 'light', 'lightning'); },
    },
    braidbeam: {
      name: 'Braided Arc Beam', cat: 'lightning', biome: 'storm', cls: 'lancer', at: [6, 16, 30],
      desc: 'A channelled lightning beam as three strands of the canonical jagged bolt (cyan, blue, violet) wound round its line, each re-jagged on its own 2-1-3 frame hold with 2-3 short side forks, tapering to both ends over dark hairlines (crisp over the Lancer\'s lance), coloured pulses riding the strands, a small star capping the far end and nothing at the hand; arcs leap off it to the floor.',
      uses: 'Storm Lance (Lancer).',
      demo(w, p, foes) { cast(p, 'lancer', 'Storm Lance', foes[0].x, foes[0].y); },
    },
    warpstreak: {
      name: 'Lightning Warp', cat: 'lightning', biome: 'void', cls: 'wizard', at: [2, 5, 12], focus: [2, -0.4],
      desc: 'The caster squashes into a column of light, a bolt joins both spots for three frames, the arrival bursts in sparks and a ring.',
      uses: 'Teleport (Wizard), Tempest Dash (Boomerang Knight).',
      demo(w, p, foes) { cast(p, 'wizard', 'Teleport', p.x + 3.5, p.y + 0.2); },
    },
    godrays: {
      name: 'God Rays', cat: 'holy', biome: 'cathedral', cls: 'paladin', at: [20, 50, 90],
      desc: 'Narrow, quiet shafts of light slant down onto holy ground (alpha <= 0.33, none on walls), dust motes drifting in them; the zone is carried by its rim (a gold line on a dark groove, a fine engraved ring turning inside), the floor inside only faintly warmed, all clipped to the room.',
      uses: 'Consecration, Sanctuary, Lightwell (Paladin), Inner Peace (Monk).',
      demo(w, p, foes) { const [x, y] = mid(foes); cast(p, 'paladin', 'Consecration', x, y); },
    },
    feathers: {
      name: 'Falling Feathers', cat: 'holy', biome: 'cathedral', cls: 'paladin', at: [12, 30, 60], focus: [1.4, -0.4],
      desc: 'Painted feathers, not confetti: a curved quill, soft vanes of fine barbs fading to their edges, a split in the vane, down at the base; they fall like feathers (rocking side to side with the tilt following the swing, rolling round the shaft, the underside dimmer), a soft gold glow and a small floor shadow each, and settle. Wings of Judgment drops great feathers quill-first with streaks of light.',
      uses: 'Guardian Angel, Seraph Wings, Wings of Judgment (Paladin).',
      demo(w, p, foes) { cast(p, 'paladin', 'Guardian Angel', p.x + 1, p.y); const [x, y] = mid(foes); cast(p, 'paladin', 'Wings of Judgment', x, y); },
    },
    crossflare: {
      name: 'Holy Cross Flare', cat: 'holy', biome: 'cathedral', cls: 'paladin', at: [3, 8, 16],
      desc: 'A cruciform impact: a deep gold band with a bright gold line in it, level and (shorter) upright, gold diagonal spikes, white only in a pinpoint for a few frames; holy hits flare with it, and Fist of the Heavens throws them out across the floor.',
      uses: 'Every holy hit by the hero (rate-limited), Fist of the Heavens.',
      demo(w, p, foes) { for (const f of foes.slice(0, 3)) hit(p, f, 1, 'holy', { silent: true }); cast(p, 'paladin', 'Fist of the Heavens', foes[4].x, foes[4].y); },
    },
  },
  shapes: { plasma: plasmaShape },
  skill: {
    'wizard:Lightning Bolt': { beamHit(bm, ox, oy, ex, ey, oz) { forkStrike(ox, oy, oz, ex, ey, 20, { color: LIGHT, w: 3.4, branches: 4, dur: 0.32 }); return true; } },
    'wizard:Wrath of the Sky': { strike(x, y) { skyStrike(x, y, { r: 0.95 }); sfx('light', 0.6); return true; } },
    'Fist of the Heavens': { strike: fistStrike },
    'totem_master:Thunderroot': { cast: thunderroot },
    'totem_master:Storm Lattice': { cast: stormLattice },
    'totem_master:Thunderhead': {
      delayedTick(d) { if (!d._cloud) d._cloud = addEffect(new StormCloud(d), 'emissive'); return false; },
      delayedDraw(ctx, d) { cloudRing(ctx, d); return true; },
      blast: thunderheadBlast,
    },
    'wizard:Ball Lightning': { fx: 'plasma', projTick: plasmaTick },
    'wizard:Static Field': { nova(nw) { addFx(new StaticDome(nw.x, nw.y, nw.r)); sfx('light'); return true; } },
    'lancer:Storm Lance': { beamDraw: braidDraw, beamTick: braidTick },
    'wizard:Teleport': { blink: warpBlink },
    'boomerang_knight:Tempest Dash': { blink: warpBlink },
    Consecration: godrays, Sanctuary: godrays, Lightwell: godrays, 'Inner Peace': godrays,
    'Guardian Angel': { cast(p) { addFx(new HolyColumn(p.x, p.y)); featherFall(p.x, p.y, 16, 1, 70); return undefined; } },
    'Seraph Wings': { cast(p) { featherFall(p.x, p.y, 8, 0.5, 40); addFx(new FeatherTrail(p)); return undefined; } },
    'Wings of Judgment': { rainDraw: featherBlade },
  },
  hooks: {
    // every lightning chain hops on the canonical bolt (holy ones in gold)
    chain: [(x0, y0, z0, x1, y1, z1, color, i, el) => {
      if (el !== 'light' && el !== 'holy') return false;
      forkStrike(x0, y0, z0, x1, y1, z1, { color: el === 'holy' ? GOLD : color || LIGHT, w: 3.2, branches: 2, delay: i * 0.06, hand: i === 0 }); // (the first hop leaves the weapon thin)
      return true;
    }],
    blast: [sparkBlast],
    hit: [arcHit, crossHit],
  },
};
