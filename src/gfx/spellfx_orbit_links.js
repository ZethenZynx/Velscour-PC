// Spell effects, phase 2b (docs/SPELL_FX.md "Every ability"): the blinks and chains of the orbit family (spellfx_orbit.js).
// A blink: the hero's own silhouette shredding into the element where he stood (bands of it peeling off toward where he
// goes), a streak between the points (a ghostly ribbon for spirits, speed lines for wind), the silhouette drawing in
// again at the arrival; the monk's Zen Dash is ink-brush sweeps in white jade with a splash at each end. A chain: a spirit tether leaping target to target (two strands wound round each other, thickest
// where it bites, its tail drawn in after it), a hollow-eyed wisp at its head, a soul puff on each target; other elements keep the
// tether with their own material (flickering fire, a stiff frost thread, a sagging poison or blood strand, an ink cord).
import { spawn, ELEM } from './vfx.js';
import { SKILLS } from '../data/skills.js';
import { spriteCanvas, frozen } from '../core/util.js';
import { glow, hot, addFx, light, onFloor, fxN, fxK, noise1, easeOut, easeIn, clamp, rand, randi, TAU, isoX, isoY } from './fxkit.js';

const PI = Math.PI;
const NRM = (ctx) => { ctx.globalCompositeOperation = 'source-over'; };
const ADD = (ctx) => { ctx.globalCompositeOperation = 'lighter'; };
// one palette per element (the hero's: never the hostile red-orange): colour, an alternate, near-white, a deep body, ink
export const PAL = {
  holy: { col: '#ffd45a', alt: '#fff0b0', hot: '#fff4c8', deep: '#b87410', ink: '#1a1002', mote: ['#fff6d8', '#ffd860', '#c88a18'] },
  fire: { col: '#ff8a24', alt: '#ffc040', hot: '#ffe6a0', deep: '#c42a00', ink: '#1c0602', mote: ['#fff0b0', '#ffa030', '#e04408', '#5a1404'] },
  cold: { col: '#78d0ff', alt: '#c8f0ff', hot: '#eafaff', deep: '#1c5ed0', ink: '#04121c', mote: ['#f4fdff', '#a8e4ff', '#4a9ae8'] },
  light: { col: '#a8c8ff', alt: '#e0ecff', hot: '#f0f6ff', deep: '#3e5cff', ink: '#060a18', mote: ['#ffffff', '#b8d4ff', '#5a7aff'] },
  poison: { col: '#8ee034', alt: '#c8f070', hot: '#eaffb0', deep: '#2c7810', ink: '#081004', mote: ['#e0ffa0', '#8ee034', '#3a7a14'] },
  acid: { col: '#4aa4ff', alt: '#9ad0ff', hot: '#dcf2ff', deep: '#0e30a8', ink: '#020818', mote: ['#e0f4ff', '#5ab0ff', '#1a48c0'] },
  blood: { col: '#ec2430', alt: '#ff7a70', hot: '#ffb4a8', deep: '#7a0410', ink: '#140002', mote: ['#ffc0b0', '#f03040', '#8a0812'] },
  shadow: { col: '#b070ff', alt: '#4fe8d6', hot: '#ecd8ff', deep: '#3a0a5a', ink: '#06040a', mote: ['#ecd8ff', '#b070ff', '#4a1470'] },
  arcane: { col: '#ff4ad8', alt: '#3ee4ff', hot: '#ffe6fa', deep: '#5a0a58', ink: '#0a0210', mote: ['#ffe6fa', '#ff4ad8', '#3ee4ff'] },
  astral: { col: '#5ab0ff', alt: '#c8a8ff', hot: '#f2fbff', deep: '#1430a0', ink: '#02061a', mote: ['#f2fbff', '#7ac0ff', '#3a5ae0'] },
  phys: { col: '#e8cc90', alt: '#f4ecd8', hot: '#fff2d4', deep: '#8a6430', ink: '#160e04', mote: ['#fff2d4', '#e8cc90', '#9a7a48'] },
};
// the Totem Master's spirits: violet ghosts with a cyan breath (arcane), gold with a pale teal breath (holy)
export const SPIRIT = { col: '#b46cff', alt: '#6ae8ff', hot: '#f4e8ff', deep: '#4a14a0', ink: '#0a0418', mote: ['#f4e8ff', '#c890ff', '#6ae8ff'] };
const SPIRIT_HOLY = { col: '#ffd45a', alt: '#9ff0e0', hot: '#fff4c8', deep: '#a86a10', ink: '#1a1002', mote: ['#fff6d8', '#ffd860', '#9ff0e0'] };
// wind: pale air with the element (the monk's holy wind: saffron and gold)
const WIND_HOLY = { col: '#ffc860', alt: '#f6f8ff', hot: '#fffaf0', deep: '#c87a10', ink: '#1a1002', mote: ['#fffaf0', '#ffd890', '#ff9a1a'] };
const DUST = ['#a89270', '#7a6a50', '#4a4034'];
export const elKey = (E) => { for (const k in ELEM) if (ELEM[k] === E) return k; return 'phys'; };

// ---------------------------------------------------------------- the hero's silhouette (cached per frame image, colour, scale)
const SIL = new Map();
function silhouette(img, col, k) {
  if (!img || !img.width) return null;
  const sc = clamp(Math.round(k * 2 * 20) / 20, 0.05, 1), key = col + sc;
  let m = SIL.get(key);
  if (!m) SIL.set(key, (m = new WeakMap()));
  let c = m.get(img);
  if (!c) {
    const W = Math.ceil(img.width * sc), H = Math.ceil(img.height * sc), s = spriteCanvas(W, H, img), x = s.getContext('2d');
    x.drawImage(img, 0, 0, W, H); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, W, H);
    c = frozen(s); c._s = sc; m.set(img, c);
  }
  return c;
}
const BANDS = 7;
/** band b of the hero's art (L: his lastArt) as a tinted silhouette at (ox, oy) px from where it was drawn */
function band(ctx, L, sil, b, ox, oy, a, sx = 1) {
  if (!sil || a <= 0.01) return;
  const A = L.a, k = L.k, sc = sil._s || 1, bh = (A.ch * sc) / BANDS, bd = (A.ch * k) / BANDS;
  ctx.save();
  ctx.translate(L.x + ox, L.y + oy);
  if (L.flip) ctx.scale(-1, 1);
  if (L.rot) ctx.rotate(L.rot);
  ctx.globalAlpha = a;
  ctx.drawImage(sil, L.fr * A.cw * sc, b * bh, A.cw * sc, bh, -A.ax * k * sx, -A.ay * k + b * bd, A.cw * k * sx, bd + 0.5);
  ctx.restore();
}

// ---------------------------------------------------------------- strands (a polyline drawn tapered, a stroke per segment)
const SX = new Float32Array(48), SY = new Float32Array(48);
function strand(ctx, n, i0, wf, col, a, lw = 1) {
  if (a <= 0.01) return;
  ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineCap = 'round';
  for (let i = i0; i < n; i++) {
    const w = wf((i + 0.5) / n) * lw;
    if (w < 0.35) continue;
    ctx.lineWidth = Math.max(1, Math.round(w * 2) / 2);
    ctx.beginPath(); ctx.moveTo(SX[i], SY[i]); ctx.lineTo(SX[i + 1], SY[i + 1]); ctx.stroke();
  }
}

// ---------------------------------------------------------------- a spirit wisp: a hollow-eyed skull mask on a tail of breath
// (Totem Transmute's pieces, Spirit Chain's head). a: its screen heading (the tail streams the other way); the face stays upright.
function skullPath(ctx, X, Y, r) {
  ctx.beginPath(); ctx.arc(X, Y - r * 0.25, r, 0.8 * PI, 0.2 * PI);
  ctx.quadraticCurveTo(X + r * 0.62, Y + r * 0.5, X + r * 0.4, Y + r * 1.0); ctx.quadraticCurveTo(X, Y + r * 1.25, X - r * 0.4, Y + r * 1.0); ctx.quadraticCurveTo(X - r * 0.62, Y + r * 0.5, X - r * 0.81, Y + r * 0.34); ctx.closePath();
}
export function wisp(ctx, X, Y, a, s, C, t, A, sd = 0) {
  if (A <= 0.01) return;
  const bx = -Math.cos(a), by = -Math.sin(a), L = 17 * s, N = 10, r = 5.2 * s;
  for (let i = 0; i <= N; i++) { // the tail: breath streaming back, curling, rising a little as it thins
    const f = i / N, w = Math.sin(f * PI * 2.3 + t * 11 + sd) * 2.6 * s * f;
    SX[i] = X + bx * L * f - by * w; SY[i] = Y + r * 0.35 + by * L * f + bx * w - f * 4 * s;
  }
  ADD(ctx);
  strand(ctx, N, 0, (f) => Math.pow(1 - f, 0.8) * 9 * s, C.deep, 0.45 * A * fxK());
  strand(ctx, N, 0, (f) => Math.pow(1 - f, 1.1) * 5 * s, C.col, 0.42 * A * fxK());
  strand(ctx, N, 1, (f) => Math.pow(1 - f, 1.4) * 2 * s, C.alt, 0.55 * A);
  glow(ctx, X, Y, 13 * s, C.deep, 0.5 * A);
  NRM(ctx); // the mask: dim, matter more than light, a dark outline under it
  ctx.fillStyle = C.ink; ctx.globalAlpha = 0.45 * A; skullPath(ctx, X, Y + 0.8, r + 0.9); ctx.fill();
  ctx.fillStyle = C.deep; ctx.globalAlpha = 0.72 * A; skullPath(ctx, X, Y, r); ctx.fill();
  ctx.fillStyle = C.col; ctx.globalAlpha = 0.4 * A; ctx.beginPath(); ctx.arc(X - r * 0.06, Y - r * 0.32, r * 0.84, 0, TAU); ctx.fill(); // lit crown, the jaw left in shadow
  ADD(ctx); ctx.fillStyle = C.hot; ctx.globalAlpha = 0.22 * A; ctx.beginPath(); ctx.ellipse(X - r * 0.3, Y - r * 0.62, r * 0.42, r * 0.22, -0.4, 0, TAU); ctx.fill(); // the brow catches the light
  NRM(ctx); ctx.fillStyle = C.ink; ctx.globalAlpha = 0.95 * A; // hollow eye sockets slanting in, a nose notch, a shut jaw line
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(X + d * r * 0.4, Y + r * 0.02, r * 0.29, r * 0.36, d * -0.35, 0, TAU); ctx.fill(); }
  ctx.beginPath(); ctx.moveTo(X, Y + r * 0.34); ctx.lineTo(X - r * 0.13, Y + r * 0.56); ctx.lineTo(X + r * 0.13, Y + r * 0.56); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 0.6 * A; ctx.fillRect(Math.round(X - r * 0.36), Math.round(Y + r * 0.76), Math.max(1, Math.round(r * 0.72)), 1);
  ADD(ctx); const fl = 0.65 + 0.35 * noise1(t * 6, sd + 3); // a faint ember deep in each socket
  for (const d of [-1, 1]) glow(ctx, X + d * r * 0.4, Y + r * 0.06, r * 0.75, C.alt, 0.4 * A * fl);
  NRM(ctx); ctx.fillStyle = C.alt; ctx.globalAlpha = 0.85 * A * fl; // a pinpoint of cold light low in each socket
  for (const d of [-1, 1]) ctx.fillRect(Math.round(X + d * r * 0.38 - 0.75), Math.round(Y + r * 0.1), Math.max(1, Math.round(r * 0.26)), Math.max(1, Math.round(r * 0.22)));
  ctx.globalAlpha = 1; NRM(ctx);
}

// ================================================================ blinks
class BlinkFx {
  constructor(p, x0, y0, x1, y1, C, kind) {
    const L = p.lastArt;
    this.L = L && L.a && L.a.img && L.a.cw ? { ...L, fr: L.a.frame || 0 } : null;
    Object.assign(this, { C, kind, t: 0, dur: 0.75, seed: rand(100), x0, y0, x1, y1 });
    this.ax = isoX(x0, y0); this.ay = isoY(x0, y0); this.bx = isoX(x1, y1); this.by = isoY(x1, y1);
    const dx = this.bx - this.ax, dy = this.by - this.ay; this.D = Math.hypot(dx, dy) || 1; this.ux = dx / this.D; this.uy = dy / this.D;
    if (this.L) { this.silD = silhouette(this.L.a.img, C.deep, this.L.k); this.silC = silhouette(this.L.a.img, C.col, this.L.k); this.silH = silhouette(this.L.a.img, C.alt, this.L.k); }
    this.del = Array.from({ length: BANDS }, (_, b) => (kind === 'wind' ? 0.012 * (BANDS - b) : 0.02 * b) + rand(0.02)); // wind tears the head off first, spirits lift from the feet
    // wind: speed lines at their own heights and offsets
    this.lines = kind === 'wind' ? Array.from({ length: fxN(7) }, (_, j) => ({ o: rand(-15, 15), z: rand(6, 54), s: rand(0, 0.12), e: rand(0, 0.1), w: rand(1.6, 2.8), d: rand(0, 0.05), acc: j % 3 === 0 })) : null;
    light(x1, y1, 2.2, 0.7, 30, C.col);
  }
  update(dt) {
    this.t += dt;
    const t = this.t, C = this.C;
    if (t < 0.16 && Math.random() < dt * 60 * 0.5) { // motes shed along the way
      const f = rand(), x = this.x0 + (this.x1 - this.x0) * f, y = this.y0 + (this.y1 - this.y0) * f;
      if (this.kind === 'wind') spawn({ type: 'flake', x, y, z: rand(8, 50), vx: (this.x1 - this.x0) * 0.4, vy: (this.y1 - this.y0) * 0.4, vz: rand(-10, 10), drag: 2.5, life: rand(0.3, 0.55), size: rand(1.2, 2), long: 1.8, rot: rand(TAU), vr: rand(-14, 14), ramp: [C.alt, C.col, C.deep], alpha: 0.85 });
      else spawn({ type: 'ember', x, y, z: rand(16, 44), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 26), drag: 1.5, life: rand(0.35, 0.6), size: rand(0.8, 1.3), ramp: C.mote, add: true, seed: rand(TAU) });
    }
    return t < this.dur;
  }
  /** the streak between the points */
  path(ctx) {
    const t = this.t, C = this.C, ax = this.ax, ay = this.ay - 30, bx = this.bx, by = this.by - 30, D = this.D;
    if (this.kind === 'wind') {
      const px = -this.uy, py = this.ux;
      for (const l of this.lines) {
        const head = easeOut(clamp((t - l.d) / 0.08, 0, 1)), tail = easeIn(clamp((t - l.d - 0.06) / 0.42, 0, 1));
        if (head <= tail + 0.01) continue;
        const f0 = l.s + (1 - l.s - l.e) * tail, f1 = l.s + (1 - l.s - l.e) * head, zz = l.z - 30;
        const x0 = ax + (bx - ax) * f0 + px * l.o, y0 = ay + (by - ay) * f0 + py * l.o * 0.5 - zz, x1 = ax + (bx - ax) * f1 + px * l.o, y1 = ay + (by - ay) * f1 + py * l.o * 0.5 - zz;
        const w = l.w * (1 - tail * 0.6), al = 1 - tail;
        // a tapered blade of air: thin tail, round head, a dark hairline under it on the bright floors
        for (const [col, ww, a, dy, add] of [[C.ink, w + 1, 0.28 * al, 1, false], [l.acc ? C.col : C.alt, w, (l.acc ? 0.65 : 0.6) * al, 0, !!l.acc]]) {
          add ? ADD(ctx) : NRM(ctx);
          ctx.globalAlpha = a; ctx.fillStyle = col;
          ctx.beginPath(); ctx.moveTo(x0, y0 + dy); ctx.lineTo(x1 + px * ww * 0.5, y1 + py * ww * 0.5 + dy); ctx.arc(x1, y1 + dy, ww * 0.5, Math.atan2(py, px), Math.atan2(py, px) + PI, true); ctx.closePath(); ctx.fill();
        }
      }
      // a gust curling round where he stood
      const g = clamp(t / 0.32, 0, 1);
      if (g < 1) {
        ADD(ctx);
        for (let j = 0; j < 2; j++) {
          const r0 = 10 + g * 22 + j * 6, a0 = this.seed + j * PI + g * 4.2;
          for (let i = 0; i <= 10; i++) { const q = a0 + (i / 10) * 2.2; SX[i] = this.ax + Math.cos(q) * r0; SY[i] = this.ay - 18 - j * 14 + Math.sin(q) * r0 * 0.42; }
          strand(ctx, 10, 0, (f) => 2.4 * Math.sin(PI * f), j ? C.col : C.alt, 0.55 * (1 - g));
        }
      }
      return;
    }
    // spirit (and the default by element): a ghostly ribbon leaping in a low arc, two strands wound round each other
    const head = easeOut(clamp(t / 0.1, 0, 1)), tail = easeIn(clamp((t - 0.1) / 0.55, 0, 1));
    if (head <= tail + 0.01) return;
    const N = 20, lift = Math.min(24, D * 0.16), al = 1 - tail * 0.8, px = -this.uy, py = this.ux;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i <= N; i++) {
        const f = tail + (head - tail) * (i / N), wv = Math.sin(PI * f) * (5 + 3 * noise1(f * 4 + t * 3, this.seed + s)) * Math.sin(f * PI * 4 + s * PI + t * 14);
        SX[i] = ax + (bx - ax) * f + px * wv; SY[i] = ay + (by - ay) * f - lift * 4 * f * (1 - f) + py * wv * 0.6;
      }
      const wf = (f) => 4.2 * Math.pow(f, 0.7) * (s ? 0.7 : 1);
      NRM(ctx); strand(ctx, N, 0, (f) => wf(f) + 1.6, C.ink, 0.22 * al);
      ADD(ctx); if (!s) strand(ctx, N, 0, (f) => wf(f) * 4.5 + 3, C.deep, 0.2 * al * fxK());
      strand(ctx, N, 0, (f) => wf(f) * 2.2, C.deep, 0.5 * al * fxK());
      strand(ctx, N, 0, wf, s ? C.alt : C.col, 0.62 * al * fxK());
      if (!s) strand(ctx, N, Math.floor(N * 0.5), (f) => wf(f) * 0.32, C.hot, 0.75 * al);
    }
    if (t < 0.12) { const k = t / 0.12; ADD(ctx); glow(ctx, SX[N], SY[N], 14, C.deep, 0.7 * (1 - k)); hot(ctx, SX[N], SY[N], 5, C.col, 0.8 * (1 - k)); }
  }
  draw(ctx) {
    const t = this.t, L = this.L, C = this.C, wind = this.kind === 'wind';
    this.path(ctx);
    if (L) {
      // the departure: bands of his silhouette peel off toward where he goes (wind: torn sideways and stretched; spirits: lifted)
      for (let b = 0; b < BANDS; b++) {
        const u = clamp((t - this.del[b]) / (wind ? 0.3 : 0.4), 0, 1);
        if (u >= 1) continue;
        const e = easeIn(u), wob = Math.sin(b * 1.7 + t * 20) * 3 * u;
        const ox = this.ux * this.D * e * (wind ? 0.5 : 0.22) + wob, oy = this.uy * this.D * e * (wind ? 0.5 : 0.22) - (wind ? 0 : 16 * e);
        NRM(ctx); band(ctx, L, this.silD, b, ox, oy, 0.55 * Math.pow(1 - u, 1.4));
        ADD(ctx); band(ctx, L, this.silC, b, ox, oy, 0.5 * Math.pow(1 - u, 1.2) * fxK(), wind ? 1 + u * 0.5 : 1);
        if (wind && u > 0.1) band(ctx, L, this.silH, b, ox * 0.55, oy * 0.55, 0.22 * (1 - u) * fxK(), 1 + u);
      }
      // the arrival: the bands draw in onto him from behind (additive, brief: he stays visible)
      const ox0 = this.bx - this.ax, oy0 = this.by - this.ay;
      ADD(ctx);
      for (let b = 0; b < BANDS; b++) {
        const u = clamp((t - 0.05 - this.del[b] * 0.6) / 0.2, 0, 1);
        if (u <= 0 || u >= 1) continue;
        const k = 1 - easeOut(u);
        band(ctx, L, this.silC, b, ox0 - this.ux * 22 * k, oy0 - this.uy * 22 * k, 0.42 * Math.sin(PI * u) * fxK());
      }
    }
    ctx.globalAlpha = 1; NRM(ctx);
  }
}
// ================================================================ the monk's Zen Dash: ink-brush sweeps in white jade
// Calm, not ghostly: three tapered calligraphic strokes laid along the path (a press at the start, a long thinning sweep,
// the tail breaking into dry-brush bristles), a splash of ink at the departure and the arrival, the place he left
// washing away as a pale afterimage band by band.
const INK = { col: '#e2f4ec', alt: '#a6dcc6', hot: '#f6fffb', deep: '#2f6e5c', ink: '#06120e', mote: ['#f6fffb', '#c8ecdc', '#6aa894'] };
class InkSplat {
  constructor(x, y, R, C, d, ux, uy) {
    Object.assign(this, { x, y, R, C, d, t: 0, dur: 1.05 });
    this.X = isoX(x, y); this.Y = isoY(x, y);
    const sd = rand(100), fa = Math.atan2(uy, ux);
    this.rim = Array.from({ length: 16 }, (_, j) => 0.78 + 0.3 * noise1(j * 0.9, sd)); // a soft ragged edge
    this.drops = Array.from({ length: 8 }, (_, j) => { const a = j < 5 ? fa + rand(-0.5, 0.5) : rand(TAU), r = rand(1.25, j < 5 ? 2.6 : 1.8); return [Math.cos(a) * r, Math.sin(a) * r * 2, rand(0.9, 2.2)]; }); // most flung on along his way
  }
  update(dt) { this.t += dt; return this.t < this.dur + this.d; }
  blob(ctx, k) {
    const { X, Y, R } = this;
    ctx.beginPath();
    for (let j = 0; j <= 16; j++) { const a = (j / 16) * TAU, r = R * k * this.rim[j % 16]; ctx.lineTo(X + Math.cos(a) * r, Y + Math.sin(a) * r * 0.5); }
    ctx.fill();
    for (const [dx, dy, r] of this.drops) { ctx.beginPath(); ctx.ellipse(X + dx * R * k, Y + dy * R * k * 0.5, r * k, r * k * 0.6, 0, 0, TAU); ctx.fill(); }
  }
  draw(ctx) {
    const t = this.t - this.d;
    if (t <= 0) return;
    const C = this.C, k = easeOut(clamp(t / 0.09, 0, 1)), a = 1 - easeIn(clamp((t - 0.3) / (this.dur - 0.3), 0, 1));
    onFloor(ctx, this.x, this.y, this.R / 20 + 1, (ctx) => {
      NRM(ctx); ctx.fillStyle = C.ink; ctx.globalAlpha = 0.4 * a; this.blob(ctx, k * 1.08);
      ctx.fillStyle = C.deep; ctx.globalAlpha = 0.55 * a; this.blob(ctx, k);
      ctx.fillStyle = C.alt; ctx.globalAlpha = 0.6 * a; this.blob(ctx, k * 0.8);
      ADD(ctx); ctx.fillStyle = C.col; ctx.globalAlpha = 0.18 * a * fxK(); this.blob(ctx, k * 0.5);
    });
    ctx.globalAlpha = 1; NRM(ctx);
  }
}
class InkDash {
  constructor(p, x0, y0, x1, y1, C) {
    const L = p.lastArt;
    this.L = L && L.a && L.a.img && L.a.cw ? { ...L, fr: L.a.frame || 0 } : null;
    Object.assign(this, { C, t: 0, dur: 0.95, x0, y0, x1, y1 });
    this.ax = isoX(x0, y0); this.ay = isoY(x0, y0); this.bx = isoX(x1, y1); this.by = isoY(x1, y1);
    const dx = this.bx - this.ax, dy = this.by - this.ay; this.D = Math.hypot(dx, dy) || 1; this.ux = dx / this.D; this.uy = dy / this.D;
    if (this.L) this.sil = silhouette(this.L.a.img, C.alt, this.L.k);
    const bow = rand() < 0.5 ? -1 : 1; // the sweeps: height, width, bow, delay, where each starts and ends along the path
    this.strokes = [
      { z: 30, W: 10, bow: bow * Math.min(14, this.D * 0.09), d: 0, f0: -0.08, f1: 1.06 },
      { z: 15, W: 6, bow: -bow * Math.min(10, this.D * 0.06), d: 0.035, f0: 0.06, f1: 0.98 },
      { z: 46, W: 4.2, bow: bow * Math.min(18, this.D * 0.12), d: 0.06, f0: 0.22, f1: 0.9 },
    ].map((s) => ({ ...s, sd: rand(100), br: Array.from({ length: 5 }, (_, j) => ({ o: (j / 4 - 0.5) * 0.8 + rand(-0.06, 0.06), e: rand(0.84, 1), a: rand(0.45, 0.8) })) }));
    light(x1, y1, 2, 0.45, 30, C.alt);
  }
  update(dt) {
    this.t += dt;
    if (this.t < 0.14 && Math.random() < dt * 60 * 0.35) { // a few wet drops shaken off the brush
      const f = rand(), x = this.x0 + (this.x1 - this.x0) * f, y = this.y0 + (this.y1 - this.y0) * f;
      spawn({ type: 'dot', x, y, z: rand(14, 44), vx: (this.x1 - this.x0) * 0.25, vy: (this.y1 - this.y0) * 0.25, vz: rand(0, 20), g: 260, life: rand(0.3, 0.5), size: rand(1, 1.6), size1: 0.8, color: Math.random() < 0.6 ? this.C.alt : this.C.deep });
    }
    return this.t < this.dur;
  }
  pt(s, f) { // a point of a sweep in screen px (a low bow off the straight line)
    const b = s.bow * 4 * f * (1 - f) + noise1(f * 3, s.sd) * 1.5;
    return [this.ax + (this.bx - this.ax) * f - this.uy * b, this.ay + (this.by - this.ay) * f + this.ux * b * 0.6 - s.z];
  }
  stroke(ctx, s) {
    const t = this.t - s.d;
    if (t <= 0) return;
    const C = this.C, head = easeOut(clamp(t / 0.13, 0, 1)), al = 1 - easeIn(clamp((t - 0.2) / 0.62, 0, 1));
    const ero = easeIn(clamp((t - 0.26) / 0.55, 0, 1)) * 0.55; // the start dries and lifts first
    if (al <= 0.01) return;
    const N = 22, body = 0.7, f0 = s.f0, span = s.f1 - s.f0, hb = Math.min(head, body);
    const wf = (u) => (u < 0.09 ? 0.62 + 0.38 * Math.sin((u / 0.09) * PI * 0.5) : 1 - 0.55 * Math.pow((u - 0.09) / 0.8, 1.2)) * s.W * (0.9 + 0.2 * noise1(u * 5, s.sd + 7)); // press, then a long thinning sweep
    if (hb > ero + 0.01) {
      const pts = [];
      for (let j = 0; j <= N; j++) {
        const u = ero + (hb - ero) * (j / N), [x, y] = this.pt(s, f0 + span * u), [x2, y2] = this.pt(s, f0 + span * (u + 0.01)), dx = x2 - x, dy = y2 - y, l = Math.hypot(dx, dy) || 1;
        const w = wf(u) * 0.5 * (u < ero + 0.06 ? clamp((u - ero) / 0.06, 0.15, 1) : 1) * (1 + 0.16 * noise1(u * 38, s.sd + 11)); // a rough, dragged edge
        pts.push([x, y, (-dy / l) * w, (dx / l) * w]);
      }
      const blot = ero < 0.02 ? Math.hypot(pts[0][2], pts[0][3]) * 1.15 : 0; // the press: a round blot where the brush came down
      const fill = (col, a, k, oy) => {
        ctx.fillStyle = col; ctx.globalAlpha = a; ctx.beginPath();
        for (const [x, y, nx, ny] of pts) ctx.lineTo(x + nx * k, y + ny * k + oy);
        for (let j = N; j >= 0; j--) { const [x, y, nx, ny] = pts[j]; ctx.lineTo(x - nx * k, y - ny * k + oy); }
        ctx.fill();
        if (blot) { ctx.beginPath(); ctx.ellipse(pts[0][0] - this.ux * blot * 0.3, pts[0][1] + oy, blot * k, blot * k * 0.85, 0, 0, TAU); ctx.fill(); }
      };
      NRM(ctx); fill(C.ink, 0.32 * al, 1.25, 1.5); // a dark hairline under it on the bright floors
      fill(C.deep, 0.5 * al, 1.08, 0.4);
      fill(C.alt, 0.62 * al, 0.88, 0);
      ADD(ctx); fill(C.col, 0.32 * al * fxK(), 0.38, -0.4); // a cool wet core down the middle
      NRM(ctx); ctx.strokeStyle = C.deep; ctx.lineWidth = 1; ctx.lineCap = 'butt'; // flying white: dry streaks along the back half of the body
      for (const [o, j0, a] of [[0.4, 7, 0.6], [-0.28, 10, 0.5], [0.12, 13, 0.45], [-0.05, 17, 0.4]]) {
        if (j0 >= N - 1) continue;
        ctx.globalAlpha = a * al; ctx.beginPath();
        for (let j = j0; j <= N; j++) { const [x, y, nx, ny] = pts[j]; ctx.lineTo(x + nx * o * 2, y + ny * o * 2); }
        ctx.stroke();
      }
    }
    if (head > body) { // the tail: dry-brush bristles running out at their own lengths
      const u0 = body, w0 = wf(u0) * 0.5;
      ctx.lineCap = 'round'; NRM(ctx);
      for (const b of s.br) {
        const ue = Math.min(head, body + (1 - body) * b.e);
        if (ue <= u0) continue;
        for (const [col, lw, a, oy] of [[C.ink, 2.5, 0.3, 1], [C.alt, 1.5, b.a, 0]]) {
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.globalAlpha = a * al;
          ctx.beginPath();
          for (let j = 0; j <= 6; j++) { const u = u0 + (ue - u0) * (j / 6), [x, y] = this.pt(s, f0 + span * u), sq = 1 - 0.5 * ((u - u0) / (1 - u0)); ctx.lineTo(x - this.uy * w0 * 2 * b.o * sq, y + this.ux * w0 * 2 * b.o * sq + oy); }
          ctx.stroke();
        }
      }
    }
  }
  draw(ctx) {
    const t = this.t, L = this.L;
    if (L && this.sil) { // where he stood: a pale afterimage washing away from the head down
      NRM(ctx);
      for (let b = 0; b < BANDS; b++) {
        const u = clamp((t - 0.04 * b) / 0.42, 0, 1);
        if (u < 1) band(ctx, L, this.sil, b, this.ux * 6 * u, this.uy * 6 * u - 4 * u, 0.42 * Math.pow(1 - u, 1.3));
      }
    }
    for (const s of this.strokes) this.stroke(ctx, s);
    ctx.globalAlpha = 1; NRM(ctx);
  }
}
function inkDash(p, x0, y0, x1, y1) {
  const C = INK;
  addFx(new InkDash(p, x0, y0, x1, y1, C));
  const ux = isoX(x1, y1) - isoX(x0, y0), uy = isoY(x1, y1) - isoY(x0, y0);
  addFx(new InkSplat(x0, y0, 14, C, 0, ux, uy), 'ground'); addFx(new InkSplat(x1, y1, 20, C, 0.1, ux, uy), 'ground');
  for (const [x, y, d] of [[x0, y0, 0], [x1, y1, 1]]) for (let i = 0; i < fxN(d ? 9 : 6); i++) { // the splash: drops flung up and out
    const a = rand(TAU), v = rand(0.8, 2.2);
    spawn({ type: 'dot', x, y, z: rand(2, 10), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(30, 70), g: 320, life: rand(0.3, 0.5), size: rand(1.1, 2), size1: 0.8, color: i % 3 ? C.alt : C.deep });
  }
  return true;
}

function blinkHook(p, x0, y0, x1, y1, E, fx) {
  if (fx === 'smoke' || fx === 'lightning' || fx === 'feather' || fx === 'wormhole' || !p) return false;
  const el = elKey(E), wind = fx === 'wind';
  if (wind && el === 'holy') return inkDash(p, x0, y0, x1, y1); // the monk's Zen Dash
  const C = wind ? (el === 'holy' ? WIND_HOLY : { ...(PAL[el] || PAL.phys), alt: '#f4fbff' }) : fx === 'spirit' ? (el === 'holy' ? SPIRIT_HOLY : el === 'arcane' ? SPIRIT : PAL[el] || SPIRIT) : PAL[el] || PAL.phys;
  addFx(new BlinkFx(p, x0, y0, x1, y1, C, wind ? 'wind' : 'spirit'));
  // the push-off and the arrival
  if (wind) {
    for (let i = 0; i < fxN(5); i++) { const a = rand(TAU); spawn({ type: 'puff', x: x0 + Math.cos(a) * 0.2, y: y0 + Math.sin(a) * 0.2, z: 3, vx: Math.cos(a) * rand(0.6, 1.4) - (x1 - x0) * 0.15, vy: Math.sin(a) * rand(0.6, 1.4) - (y1 - y0) * 0.15, vz: rand(4, 14), drag: 3, life: rand(0.45, 0.7), size: rand(4, 6), size1: rand(9, 13), ramp: DUST, v: randi(0, 3), alpha: 0.35, rot: rand(TAU) }); }
    for (let i = 0; i < fxN(6); i++) { const a = rand(TAU); spawn({ type: 'flake', x: x1, y: y1, z: rand(10, 40), vx: Math.cos(a) * rand(1.5, 3), vy: Math.sin(a) * rand(1.5, 3), vz: rand(10, 40), g: 40, drag: 2.5, life: rand(0.4, 0.7), size: rand(1.2, 2), long: 1.8, rot: rand(TAU), vr: rand(-16, 16), ramp: [C.alt, C.col, C.deep], alpha: 0.9 }); }
    spawn({ type: 'pop', x: x1, y: y1, z: 1, life: 0.32, size: 6, size1: 30, ramp: [C.alt, C.col], w: 2, alpha: 0.6, add: true });
  } else {
    for (let i = 0; i < fxN(6); i++) spawn({ type: 'puff', x: x0 + rand(-0.15, 0.15), y: y0 + rand(-0.15, 0.15), z: rand(10, 40), vx: (x1 - x0) * 0.12, vy: (y1 - y0) * 0.12, vz: rand(10, 30), drag: 2, life: rand(0.4, 0.65), size: rand(3, 5), size1: rand(8, 11), ramp: [C.col, C.deep], v: randi(0, 3), alpha: 0.3, add: true, rot: rand(TAU) });
    for (let i = 0; i < fxN(8); i++) { const a = rand(TAU); spawn({ type: 'ember', x: x1, y: y1, z: rand(14, 40), vx: Math.cos(a) * rand(1, 2.4), vy: Math.sin(a) * rand(1, 2.4), vz: rand(10, 40), drag: 2.5, life: rand(0.35, 0.6), size: rand(0.8, 1.3), ramp: C.mote, add: true, seed: rand(TAU) }); }
  }
  return true;
}

// ================================================================ chains: a tether leaping target to target
// per element: how the tether hangs (lift > 0 leaps up, < 0 sags), how much it writhes, its ink, what it sheds
const CH = {
  spirit: { lift: 1, amp: 6, freq: 3, sp: 14, ink: false, shed: 'mote' },
  arcane: { lift: 0.8, amp: 5, freq: 3.5, sp: 16, ink: false, shed: 'mote' },
  fire: { lift: 0.6, amp: 4, freq: 5, sp: 30, ink: false, shed: 'ember' },
  cold: { lift: 0.3, amp: 1.5, freq: 7, sp: 4, ink: false, shed: 'flake' },
  poison: { lift: -0.7, amp: 2.5, freq: 2, sp: 6, ink: false, shed: 'drip' },
  acid: { lift: -0.7, amp: 2.5, freq: 2, sp: 6, ink: false, shed: 'drip' },
  blood: { lift: -0.8, amp: 2, freq: 2, sp: 6, ink: false, shed: 'drip' },
  shadow: { lift: 0.5, amp: 4, freq: 3, sp: 10, ink: true, shed: 'mote' },
};
class Tether {
  constructor(x0, y0, z0, x1, y1, z1, C, M, i, E, spirit) {
    Object.assign(this, { x0, y0, z0, x1, y1, z1, C, M, E, spirit, t: -i * 0.075, fly: 0.11, dur: 0.52, seed: rand(100), hit: false, add: true });
    this.A = [isoX(x0, y0), isoY(x0, y0) - z0]; this.B = [isoX(x1, y1), isoY(x1, y1) - z1];
    const dx = this.B[0] - this.A[0], dy = this.B[1] - this.A[1], L = Math.hypot(dx, dy) || 1;
    this.L = L; this.px = -dy / L; this.py = dx / L; this.lift = M.lift * Math.min(26, L * 0.2);
  }
  update(dt) {
    this.t += dt;
    const C = this.C, M = this.M;
    if (!this.hit && this.t >= this.fly) { // it bites: a puff of its element on the target
      this.hit = true;
      const { x1: x, y1: y, z1: z } = this;
      light(x, y, 1.8, 0.6, z, C.col);
      spawn({ type: 'pop', x, y, z: 2, life: 0.3, size: 4, size1: 20, ramp: [C.alt, C.col], w: 1.6, alpha: 0.55, add: true });
      for (let i = 0; i < fxN(6); i++) { const a = rand(TAU); spawn({ type: M.shed === 'drip' ? 'dot' : 'ember', x, y, z: z + rand(-6, 6), vx: Math.cos(a) * rand(0.8, 2), vy: Math.sin(a) * rand(0.8, 2), vz: rand(10, 50), g: M.shed === 'drip' ? 260 : 0, drag: 2, life: rand(0.3, 0.55), size: rand(0.8, 1.4), size1: 0.4, color: C.col, ramp: C.mote, add: M.shed !== 'drip', seed: rand(TAU) }); }
      if (this.spirit || M.shed === 'mote') spawn({ type: 'puff', x, y, z, vz: 18, drag: 2, life: 0.45, size: 4, size1: 10, ramp: [C.col, C.deep], v: randi(0, 3), alpha: 0.35, add: true, rot: rand(TAU) });
    }
    if (this.t > 0 && this.t < this.dur * 0.6 && Math.random() < dt * 24) { // it sheds along its length
      const f = rand(), x = this.x0 + (this.x1 - this.x0) * f, y = this.y0 + (this.y1 - this.y0) * f, z = this.z0 + (this.z1 - this.z0) * f + this.lift * 4 * f * (1 - f);
      if (M.shed === 'drip') spawn({ type: 'dot', x, y, z, vz: rand(-10, 0), g: 280, life: rand(0.3, 0.5), size: rand(1.2, 2), size1: 1, color: C.col });
      else if (M.shed === 'flake') spawn({ type: 'flake', x, y, z, vz: rand(-6, 6), g: 30, drag: 2, life: rand(0.35, 0.6), size: rand(1, 1.6), long: 1.6, rot: rand(TAU), vr: rand(-10, 10), ramp: C.mote, alpha: 0.9 });
      else spawn({ type: 'ember', x, y, z, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(M.shed === 'ember' ? 30 : 8, M.shed === 'ember' ? 60 : 24), drag: 1.5, life: rand(0.3, 0.55), size: rand(0.7, 1.2), ramp: C.mote, add: true, seed: rand(TAU) });
    }
    return this.t < this.dur;
  }
  pts(s) {
    const t = this.t, M = this.M, head = easeOut(clamp(t / this.fly, 0, 1)), tail = easeIn(clamp((t - this.fly * 0.9) / (this.dur - this.fly), 0, 1)), N = 18;
    const [ax, ay] = this.A, [bx, by] = this.B;
    for (let i = 0; i <= N; i++) {
      const f = tail + (head - tail) * (i / N), env = Math.sin(PI * f);
      const wv = env * M.amp * (0.7 + 0.5 * noise1(f * 5 + t * 4, this.seed + s * 3)) * Math.sin(f * PI * M.freq + s * PI + t * M.sp + this.seed);
      SX[i] = ax + (bx - ax) * f + this.px * wv; SY[i] = ay + (by - ay) * f - this.lift * 4 * f * (1 - f) + this.py * wv;
    }
    return [N, head, tail];
  }
  draw(ctx) {
    if (this.t <= 0) return;
    const C = this.C, M = this.M;
    let hx = 0, hy = 0, head = 0, tail = 0;
    for (let s = 0; s < 2; s++) {
      const [N, h, tl] = this.pts(s);
      head = h; tail = tl;
      const al = 1 - tail * 0.85, wf = (f) => (s ? 2 : 3) * (0.35 + 0.65 * Math.pow(f, 0.8)); // thickest where it bites
      if (!s) { hx = SX[N]; hy = SY[N]; }
      NRM(ctx); strand(ctx, N, 0, (f) => wf(f) + 1.5, C.ink, (M.ink ? 0.7 : 0.25) * al);
      if (M.ink) strand(ctx, N, 0, wf, '#120818', 0.85 * al);
      ADD(ctx);
      if (!M.ink) { if (!s) strand(ctx, N, 0, (f) => wf(f) * 4.5 + 3, C.deep, 0.18 * al * fxK()); strand(ctx, N, 0, (f) => wf(f) * 2.2, C.deep, 0.45 * al * fxK()); }
      strand(ctx, N, 0, (f) => wf(f) * (M.ink ? 0.45 : s ? 0.9 : 0.75), s ? C.alt : C.col, (M.ink ? 0.8 : s ? 0.7 : 0.55) * al * fxK());
      if (!s && !M.ink) strand(ctx, N, Math.floor(N * 0.4), (f) => wf(f) * 0.3, C.hot, 0.7 * al);
    }
    if (head < 1 || this.t < this.fly + 0.04) { // the wisp at its head (a spirit wears its face)
      const a = Math.atan2(this.B[1] - this.A[1], this.B[0] - this.A[0]);
      if (this.spirit) wisp(ctx, hx, hy, a, 1.3, C, this.t, 1, this.seed);
      else { ADD(ctx); glow(ctx, hx, hy, 12, C.deep, 0.6); hot(ctx, hx, hy, 4.5, C.col, 0.75); }
    } else if (this.t < this.fly + 0.12) { ADD(ctx); const k = (this.t - this.fly) / 0.12; glow(ctx, this.B[0], this.B[1], 16 * (0.6 + 0.4 * k), C.deep, 0.6 * (1 - k)); hot(ctx, this.B[0], this.B[1], 6, C.col, 0.6 * (1 - k)); }
    ctx.globalAlpha = 1; NRM(ctx);
  }
}
function chainHook(x0, y0, z0, x1, y1, z1, color, i, el, o) {
  if (el === 'light' || el === 'holy' || !o || !o.sk) return false; // (lightning and holy chains: spellfx_storm.js; monsters' and procs' keep the bolt)
  const sk = SKILLS[o.sk];
  if (!sk || !sk.classId || el === 'phys') return false;
  const spirit = sk.fx === 'spirit', M = CH[spirit ? 'spirit' : el] || CH.arcane;
  const C = spirit ? (el === 'arcane' ? SPIRIT : PAL[el] || SPIRIT) : PAL[el] || PAL.arcane;
  addFx(new Tether(x0, y0, z0, x1, y1, z1, C, M, i, ELEM[el] || ELEM.arcane, spirit));
  return true;
}

export { blinkHook, chainHook };
