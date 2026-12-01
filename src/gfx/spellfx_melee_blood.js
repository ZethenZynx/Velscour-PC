// Blood blows (spellfx_melee.js): what the blade leaves behind. A floor wound where an overhead chop bit (a ragged gash
// with a wet lip and a fan of splatter thrown along the blow, drops still pattering into it), a small crimson hit flash,
// arterial spurts (pulsing ballistic jets of near-black blood breaking into drops that splat), and the Death Knight's
// leech (crimson drops drawn back out of the foe into him). All dark and normal-blend; only a pin of specular red is lit.
import { spawn, addEffect } from './vfx.js';
import { glow, hot, addFx, light, rand, clamp, TAU, isoX, isoY, HW, HH, ISO, fxN, fxK, easeOut3, onFloor, noise1 } from './fxkit.js';

const scrU = (a) => { const x = (Math.cos(a) - Math.sin(a)) * HW, y = (Math.cos(a) + Math.sin(a)) * HH, l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DARK = '#160002', BODY = '#5a0008', MID = '#7a0a16', WET = '#a01020', SPEC = '#ff3040';
/** a teardrop from a point at (tx, ty) to a round head of half-width w at (hx, hy) */
function tear(ctx, tx, ty, hx, hy, w) {
  const dx = hx - tx, dy = hy - ty, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy * w, ny = ux * w;
  ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx + nx, hy + ny);
  ctx.quadraticCurveTo(hx + nx + ux * w * 1.1, hy + ny + uy * w * 1.1, hx + ux * w, hy + uy * w);
  ctx.quadraticCurveTo(hx - nx + ux * w * 1.1, hy - ny + uy * w * 1.1, hx - nx, hy - ny); ctx.closePath();
}
const dot = (ctx, x, y, r) => { ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.62, 0, 0, TAU); ctx.fill(); };

// ---------------------------------------------------------------- the floor wound (Executioner's chop)
// A ragged lens cut into the floor along the blow (dark bed, crimson body, a wet red seam, a 1 px specular tick while it's
// fresh), opening from the near end in ~60 ms; a fan of splatter thrown ahead of it (teardrops thin at the root, beaded
// at the tips); drops that land later add spots. It lingers ~1.8 s, darkening as it dries, then soaks away.
export class FloorWound {
  constructor(x, y, a, k = 1, o = {}) {
    const [ux, uy] = scrU(a);
    Object.assign(this, { x, y, a, k, ux, uy, t: 0, dur: o.dur || 2, add: false, seed: rand(50), L: (o.len || 1.5) * k, W: (o.w || 8) * k, spots: [] });
    const nf = o.fan ?? 12;
    this.fan = Array.from({ length: nf }, (_, i) => { // splatter rays thrown along the blow (screen px from the wound's far half)
      const q = (i / (nf - 1) - 0.5) * 2.2 + rand(-0.1, 0.1), c = Math.cos(q), s = Math.sin(q);
      const dx = ux * c - uy * s, dy = (uy * c + ux * s) * 0.75, len = rand(10, 34) * k * (1 - 0.4 * Math.abs(q) / 1.1);
      return { dx, dy, len, w: rand(0.9, 1.8) * k, o: rand(0.55, 0.85), beads: Array.from({ length: 3 }, () => [len * rand(1.1, 1.9), rand(-5, 5), rand(0.7, 1.7) * k]) };
    });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  spot(x, y, r) { if (this.spots.length < 40) this.spots.push({ x, y, r, t: this.t }); }
  lens(ctx, X, Y, L, W, oy, grow, sd) { // a ragged lens from the near end (f=-1) to grow
    const n = 14, ux = this.ux, uy = this.uy, nx = -uy, ny = ux * 0.9, top = [], bot = [];
    for (let i = 0; i <= n; i++) {
      const f = -1 + 2 * (i / n) * grow, w = W * Math.pow(Math.max(0, 1 - f * f), 0.6) * (1 + 0.32 * noise1(f * 3.3, sd)), px = X + ux * f * L, py = Y + uy * f * L * 0.62 + oy;
      top.push([px + nx * w, py + ny * w * 0.6]); bot.push([px - nx * w, py - ny * w * 0.6]);
    }
    ctx.beginPath(); for (const [x, y] of top) ctx.lineTo(x, y); for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]); ctx.closePath();
  }
  draw(ctx) {
    const t = this.t, X = isoX(this.x, this.y), Y = isoY(this.x, this.y), f = 1 - smooth(this.dur * 0.62, this.dur, t), grow = easeOut3(Math.min(1, t / 0.06));
    if (f <= 0) return;
    const dry = smooth(0.25, 1.2, t), L = this.L * HW * 0.85, W = this.W, fg = easeOut3(Math.min(1, t / 0.13)), sd = this.seed;
    onFloor(ctx, this.x, this.y, this.L + 0.9, () => {
      ctx.globalCompositeOperation = 'source-over';
      for (const r of this.fan) { // the splatter fan: dark teardrops, beads at their tips
        const ox = X + this.ux * L * r.o, oy = Y + this.uy * L * r.o * 0.62 + 0, hx = ox + r.dx * r.len * fg, hy = oy + r.dy * r.len * fg;
        ctx.globalAlpha = 0.85 * f; ctx.fillStyle = DARK; tear(ctx, ox, oy + 1, hx, hy + 1, r.w + 0.7); ctx.fill();
        ctx.fillStyle = MID; tear(ctx, ox, oy, hx, hy, r.w); ctx.fill();
        if (fg > 0.9) for (const [d, o, br] of r.beads) { const bx = ox + r.dx * d - r.dy * o, by = oy + r.dy * d + r.dx * o * 0.6; ctx.fillStyle = DARK; dot(ctx, bx, by + 0.5, br + 0.5); ctx.fillStyle = MID; dot(ctx, bx, by, br * 0.6); }
      }
      ctx.globalAlpha = 0.9 * f; ctx.fillStyle = DARK; this.lens(ctx, X, Y, L, W + 2, 1, grow, sd); ctx.fill(); // the gash
      ctx.globalAlpha = f; ctx.fillStyle = MID; this.lens(ctx, X, Y, L * 0.97, W, 0, grow, sd); ctx.fill();
      ctx.globalAlpha = f * (1 - 0.4 * dry); ctx.fillStyle = WET; this.lens(ctx, X, Y, L * 0.85, W * 0.55, -0.5, grow, sd + 2); ctx.fill();
      ctx.globalAlpha = f; ctx.fillStyle = DARK; this.lens(ctx, X, Y, L * 0.7, Math.max(0.8, W * 0.18), 0.3, grow, sd + 4); ctx.fill(); // the cut's dark depth
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.4 * f * (1 - 0.6 * dry) * fxK(); ctx.fillStyle = '#8a0a18'; this.lens(ctx, X, Y, L, W + 1.5, 0, grow, sd); ctx.fill(); // a dull crimson sheen (dark floors)
      ctx.globalCompositeOperation = 'source-over';
      for (const s of this.spots) { // drops pattering in
        const g = easeOut3(Math.min(1, (t - s.t) / 0.05)), sx = isoX(s.x, s.y), sy = isoY(s.x, s.y);
        ctx.globalAlpha = 0.85 * f; ctx.fillStyle = DARK; dot(ctx, sx, sy + 0.5, s.r * g + 0.6);
        ctx.fillStyle = MID; dot(ctx, sx, sy, s.r * g * 0.6);
      }
      if (t < 0.6) { // the specular tick along the lip while it's fresh
        const a = (1 - smooth(0.15, 0.6, t)) * grow, nx = -this.uy, ny = this.ux * 0.9;
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85 * a * fxK(); ctx.fillStyle = SPEC;
        const x0 = X - this.ux * L * 0.35 + nx * W * 0.45, y0 = Y - this.uy * L * 0.22 + ny * W * 0.27 - 1;
        tear(ctx, x0, y0, x0 + this.ux * L * 0.6, y0 + this.uy * L * 0.37, 0.7);
        ctx.fill();
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** drops shaken off the blade over the next half second, falling from (x, y, z) into the wound (each one adds a spot) */
export function dripInto(wound, x, y, z, n, spread = 0.35, t0 = 0.04, t1 = 0.6) {
  for (let i = 0; i < fxN(n); i++) {
    const d = rand(t0, t1), q = rand(TAU), r = rand(0, spread);
    setTimeoutGame(d, () => spawn({ type: 'spark', x: x + Math.cos(q) * r, y: y + Math.sin(q) * r, z: z * rand(0.6, 1.1), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(-20, 30), g: 560, drag: 0.4, life: 1.2,
      size: rand(1.2, 2), len: rand(3, 5), ramp: i % 5 ? [MID, BODY, BODY, DARK] : [SPEC, WET, BODY, DARK], add: false,
      upd(p) { if (p.z <= 1 && p.vz < 0) { wound.spot(p.x, p.y, rand(1.2, 2.2)); return false; } return true; } }));
  }
}
/** run fn after s seconds of game time */
function setTimeoutGame(s, fn) { addEffect({ t: 0, update(dt) { this.t += dt; if (this.t >= s) { fn(); return false; } return true; }, draw() {} }); }

// ---------------------------------------------------------------- hit flash (small, 2-3 frames, no white blowout)
export class HitFlash {
  constructor(c, z, wid, k = 1, ang = 0) { Object.assign(this, { c, x: c.x, y: c.y, z, R: clamp(wid * 0.9, 8, 15) * k, t: 0, add: false, ang }); }
  update(dt) { this.t += dt; if (this.t < 0.05) light(this.x, this.y, 1.2, 0.6, this.z, '#c01020'); return this.t < 0.09; }
  draw(ctx) {
    const t = this.t, X = isoX(this.x, this.y), Y = isoY(this.x, this.y) - this.z, f = t < 0.035 ? 1 : 1 - smooth(0.035, 0.09, t), R = this.R * (t < 0.035 ? 1 : 1 - 0.4 * smooth(0.035, 0.09, t));
    if (f <= 0) return;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * f; ctx.strokeStyle = DARK; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.75, R * 0.5, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, X, Y, R * 0.9, '#a00c1a', 0.5 * f);
    const c = Math.cos(this.ang), s = Math.sin(this.ang), w = R * 0.16, P = (u, v) => ctx.lineTo(X + u * c - v * s, Y + u * s + v * c);
    for (const [r, col, a] of [[R, '#e0283a', 0.75], [R * 0.55, '#ff8a96', 0.8]]) {
      ctx.globalAlpha = a * f * fxK(); ctx.fillStyle = col; ctx.beginPath();
      P(r, 0); P(w, w); P(0, r * 0.7); P(-w, w); P(-r, 0); P(-w, -w); P(0, -r * 0.7); P(w, -w); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t < 0.034) { hot(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - this.z, 2.5, '#ffe0e6', 0.8); ctx.globalAlpha = 1; } }
}

// ---------------------------------------------------------------- arterial spurts (Hemorrhage)
// From a wound on the foe's near side 2-3 jets pulse three times (each weaker), every pulse a stream of blood on a
// ballistic arc: the attached stream a ragged tapered ribbon (near-black crimson, a 1 px specular tick on its top while
// young), its older part broken into drops that land as splats on the floor (which soak away last).
const SG = 620; // px/s^2
export class Spurts {
  constructor(c, from, z, k = 1) {
    const away = Math.atan2(c.y - from.y, c.x - from.x), wx = c.x - Math.cos(away) * 0.12, wy = c.y - Math.sin(away) * 0.12;
    Object.assign(this, { x: wx, y: wy, z, t: 0, dur: 1.8, add: false, seed: rand(50) });
    this.jets = [];
    const nj = 4;
    for (let j = 0; j < nj; j++) {
      const q = away + (j - (nj - 1) / 2) * rand(0.45, 0.7) + rand(-0.15, 0.15) + (j === 1 ? Math.PI * rand(0.35, 0.5) * (Math.random() < 0.5 ? -1 : 1) : 0);
      const hs = rand(2.4, 3.6) * k, vz = rand(170, 250);
      for (let pu = 0; pu < 3; pu++) {
        const s = [1, 0.7, 0.45][pu], t0 = j * 0.025 + pu * rand(0.17, 0.21), vx = Math.cos(q) * hs * (0.6 + 0.4 * s), vy = Math.sin(q) * hs * (0.6 + 0.4 * s);
        this.jets.push({ t0, d: 0.13 * (0.7 + 0.3 * s), vx, vy, vz: vz * (0.65 + 0.35 * s), w: 2.1 * (0.45 + 0.55 * s) * k, sd: rand(50) });
      }
    }
    for (const jt of this.jets) jt.land = (jt.vz + Math.sqrt(jt.vz * jt.vz + 2 * SG * z)) / SG; // airtime of its drops
    this.floor = { t: 0, add: false, s: this, update() { return this.s.t < this.s.dur; }, draw: (ctx) => this.drawFloor(ctx) };
    addFx(this.floor, 'ground');
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  at(jt, e, a) { // world px of the drop emitted at e, a seconds later
    const x = this.x + jt.vx * a, y = this.y + jt.vy * a, z = this.z + jt.vz * a - 0.5 * SG * a * a;
    return [isoX(x, y), isoY(x, y) - Math.max(0, z), z];
  }
  draw(ctx) {
    const t = this.t;
    for (const jt of this.jets) {
      if (t < jt.t0 || t > jt.t0 + jt.d + jt.land) continue;
      const N = 9, pts = [];
      for (let i = 0; i <= N; i++) { // newest (at the wound) to oldest
        const e = Math.min(t, jt.t0 + jt.d) - (jt.d * i) / N;
        if (e < jt.t0 - 1e-6) break;
        const a = t - e, [px, py, z] = this.at(jt, e, a);
        pts.push([px, py, z, a, i / N]);
      }
      const ribbon = pts.filter((p) => p[3] < 0.24 && p[2] > 0); // the attached stream
      ctx.globalCompositeOperation = 'source-over';
      if (ribbon.length >= 2) {
        const side = (o) => ribbon.map(([x, y, , , f], i) => { // ragged half-widths: thin at the wound, thickest mid-stream
          const [x2, y2] = ribbon[Math.min(ribbon.length - 1, i + 1)], [x1, y1] = ribbon[Math.max(0, i - 1)], dl = Math.hypot(x2 - x1, y2 - y1) || 1;
          const w = jt.w * (0.45 + Math.sin(Math.PI * Math.min(1, 0.15 + f * 1.4)) * 0.75) * (1 + 0.4 * noise1(f * 5 + t * 9, jt.sd)) + o;
          return [x - ((y2 - y1) / dl) * w, y + ((x2 - x1) / dl) * w, x + ((y2 - y1) / dl) * w, y - ((x2 - x1) / dl) * w];
        });
        for (const [col, o, oy, al] of [[DARK, 1, 1, 0.8], [BODY, 0, 0, 1], [MID, -0.4 * jt.w, -0.6, 0.9]]) {
          const S = side(o);
          ctx.globalAlpha = al; ctx.fillStyle = col; ctx.beginPath();
          for (const s of S) ctx.lineTo(s[0], s[1] + oy); for (let i = S.length - 1; i >= 0; i--) ctx.lineTo(S[i][2], S[i][3] + oy); ctx.closePath(); ctx.fill();
        }
        const young = 1 - smooth(0.05, 0.16, t - jt.t0); // the specular tick on its top
        if (young > 0 && ribbon.length >= 3) {
          const S = side(0), i0 = 1, i1 = Math.min(S.length - 1, 3), top = S[i0][1] < S[i0][3] ? 0 : 2;
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * young * fxK(); ctx.strokeStyle = SPEC; ctx.lineWidth = 1; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(S[i0][top], S[i0][top + 1] + 0.5); ctx.lineTo(S[i1][top], S[i1][top + 1] + 0.5); ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
        }
      }
      for (const [x, y, z, a, f] of pts) { // the stream breaking up into drops
        if (a < 0.22 || z <= 0) continue;
        const r = jt.w * (0.55 + 0.4 * noise1(f * 7, jt.sd));
        ctx.globalAlpha = 0.95; ctx.fillStyle = DARK; dot(ctx, x, y + 0.8, r + 0.5);
        ctx.fillStyle = BODY; dot(ctx, x, y, r); ctx.fillStyle = MID; dot(ctx, x - 0.3, y - 0.4, r * 0.55);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawFloor(ctx) {
    const t = this.t, f = 1 - smooth(this.dur - 0.5, this.dur, t);
    if (f <= 0) return;
    onFloor(ctx, this.x, this.y, 1.6, () => {
      ctx.globalCompositeOperation = 'source-over';
      for (const jt of this.jets) {
        for (let i = 0; i <= 5; i++) { // where its drops landed
          const e = jt.t0 + (jt.d * i) / 5, tl = e + jt.land;
          if (t < tl) continue;
          const g = easeOut3(Math.min(1, (t - tl) / 0.06)), x = this.x + jt.vx * jt.land, y = this.y + jt.vy * jt.land, X = isoX(x, y), Y = isoY(x, y), r = (1.2 + jt.w * 0.7) * (1 + 0.3 * noise1(i, jt.sd));
          const ox = (i - 2.5) * jt.vx * 2.2, oy = (i - 2.5) * jt.vy * 1.1; // spread a little along the throw
          ctx.globalAlpha = 0.85 * f; ctx.fillStyle = DARK; dot(ctx, X + ox, Y + oy + 0.6, r * g * 1.3 + 0.5);
          ctx.fillStyle = BODY; dot(ctx, X + ox, Y + oy, r * g);
          if (t - tl < 0.25) { ctx.globalAlpha = 0.6 * f * (1 - (t - tl) / 0.25); ctx.fillStyle = WET; dot(ctx, X + ox - 0.5, Y + oy - 0.5, r * g * 0.4); }
        }
      }
    });
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- the Death Knight's leech
// Crimson drops pulled out of the foe in a loose stream that curves up and into his chest over ~0.4 s (a dark body, a red
// head), a faint crimson glow where they reach him.
export class Leech {
  constructor(c, p, z, n = 9) {
    Object.assign(this, { c, p, z, t: 0, add: false, x: c.x, y: c.y, done: false,
      m: Array.from({ length: fxN(n) }, () => ({ d: rand(0.03, 0.3), dur: rand(0.32, 0.48), lat: rand(-26, 26), up: rand(10, 34), r: rand(1.2, 2.1), sd: rand(TAU) })) });
    this.dur = 0.85;
  }
  update(dt) { this.t += dt; if (!this.c.dead) { this.x = this.c.x; this.y = this.c.y; } return this.t < this.dur; }
  draw(ctx) {
    const t = this.t, ax = isoX(this.x, this.y), ay = isoY(this.x, this.y) - this.z, P = this.p, L = P.lastArt, bx = L ? L.x : isoX(P.x, P.y), by = (L ? L.y - (L.mid || 30) * 0.95 : isoY(P.x, P.y) - 34);
    const dx = bx - ax, dy = by - ay, dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl;
    let arrived = 0;
    ctx.globalCompositeOperation = 'source-over';
    for (const m of this.m) {
      const k = (t - m.d) / m.dur;
      if (k <= 0 || k >= 1.05) { if (k >= 1) arrived++; continue; }
      const pos = (u) => { const e = u * u * (3 - 2 * u), b = Math.sin(Math.PI * u); return [ax + dx * e + nx * m.lat * b, ay + dy * e + ny * m.lat * b - m.up * b]; };
      const u = Math.min(1, k), [hx, hy] = pos(u), [tx, ty] = pos(Math.max(0, u - 0.16)), a = Math.min(1, k * 6) * (1 - smooth(0.85, 1.05, k));
      ctx.globalAlpha = 0.9 * a; ctx.fillStyle = DARK; tear(ctx, tx, ty + 1, hx, hy + 1, m.r + 0.6); ctx.fill();
      ctx.fillStyle = MID; tear(ctx, tx, ty, hx, hy, m.r); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8 * a * fxK(); ctx.fillStyle = SPEC; dot(ctx, hx + 0.3, hy - 0.4, m.r * 0.45); ctx.globalCompositeOperation = 'source-over';
    }
    if (arrived) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, bx, by, 14, '#a00c1a', 0.35 * (1 - smooth(0.45, this.dur, t))); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
