// Spell effects, fire and explosions (docs/SPELL_FX.md): the layered blast, the refracting shockwave, the mushroom
// cloud, meteors with cooling crust, implosions, fireworks, ground slams, fire walls, fire tornadoes, the Wyrmflame
// Serpent, ember drift, burning bodies, flame rings, rolling breath, molten splashes and napalm ground.
import { G } from '../state.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { spawn, elem } from './vfx.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { castOrigin } from './heldart.js';
import { Area } from '../game/hazards.js';
import {
  glow, hot, ring, star, floorGlow, puffSprite, tongueSprite, curl, noise2, refractRing, shimmer, lens, jagPts, onFloor, hitStop,
  addFx, light, flash, fxN, easeOut, easeOut3, lerp, mixHex, rand, randi, TAU, clamp, isoX, isoY, ISO, R2PX, floorEllipse,
  HOSTILE, HOSTILE_DARK, HOSTILE_HOT,
} from './fxkit.js';

// ---------------------------------------------------------------- palettes
const FIREBALL = ['#ffffff', '#fff3c0', '#ffd060', '#ff9a28', '#ff5a10', '#c02806', '#5a1606'];
const SMOKE = ['#7a6c62', '#6a5a50', '#5e5048', '#50443e']; // mid grey with a warm cast: reads on dark and bright floors
const DUST = ['#8a7864', '#766652', '#625444', '#4e4438'];
const SPARK = ['#fff8d0', '#ffc050', '#ff7a18', '#c03008'];
const EMBER = ['#fff0a0', '#ffb030', '#ff6010', '#c02808', '#601004'];
const TONGUE = ['#fff6d0', '#ffd860', '#ffa028', '#ff6010', '#d02808', '#6a0a04'];
const BLOODFIRE = ['#fff0f0', '#ff9090', '#ff3040', '#d01020', '#8a0010', '#3a0008'];
const ACID = ['#f0fff8', '#c0fff0', '#60f0d0', '#30b0d0', '#2070b0', '#103060'];
const ICEFIRE = ['#ffffff', '#e0f8ff', '#90d8ff', '#40a0ff', '#2060d0', '#102870'];
const HEART = ['#ffe9a8', '#ffc45a', '#ff9a30', '#f06a1c', '#c8420e', '#8a2608']; // a fireball's additive heart, cooling
const SOOT = '#3a1408';
const steps = (a, b, n) => Array.from({ length: n }, (_, i) => mixHex(a, b, i / (n - 1)));
const palOf = (el) => (el === 'blood' ? BLOODFIRE : el === 'acid' || el === 'poison' ? ACID : el === 'cold' ? ICEFIRE : TONGUE);
const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const lumpAt = (ctx, img, x, y, r, a) => { if (r > 0.5 && a > 0.01) { ctx.globalAlpha = a; ctx.drawImage(img, x - r, y - r, r * 2, r * 2); } };

function boom(r, o = {}, kind = 'explode') {
  if (o.shake !== false) camera.shake(Math.min(14, 2 + r * 3 * (o.shakeMul ?? 1)));
  if (o.sound !== false) sfx(kind, Math.min(1, 0.5 + r * 0.25));
}
/** a polygon of a polyline widened from w0 to w1 px (tapered seams and cracks), added to a Path2D */
function taperPath(path, p, w0, w1) {
  const n = p.length / 2;
  if (n < 2) return;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = p[b * 2] - p[a * 2], ty = p[b * 2 + 1] - p[a * 2 + 1];
    const d = Math.hypot(tx, ty) || 1, w = lerp(w0, w1, i / (n - 1)) / 2;
    tx /= d; ty /= d;
    L.push(p[i * 2] - ty * w, p[i * 2 + 1] + tx * w); R.push(p[i * 2] + ty * w, p[i * 2 + 1] - tx * w);
  }
  path.moveTo(L[0], L[1]);
  for (let i = 1; i < n; i++) path.lineTo(L[i * 2], L[i * 2 + 1]);
  for (let i = n - 1; i >= 0; i--) path.lineTo(R[i * 2], R[i * 2 + 1]);
  path.closePath();
}

// ---------------------------------------------------------------- F4 ember drift (curl-noise flow, cooling)
const T0 = Math.random() * 100;
function emberUpd(p, dt) {
  const [cx, cy] = curl(p.x * 0.9 + T0, p.y * 0.9 + (G.time || 0) * 0.35);
  p.vx += (cx * 1.6 - p.vx) * dt * 2.2; p.vy += (cy * 1.6 - p.vy) * dt * 2.2;
  p.vz += (p.rise - p.vz) * dt * 1.5;
}
export function emberDrift(x, y, n, r = 0.5, z = 6, ramp = EMBER) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r;
    spawn({ type: 'ember', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: z + rand(0, 14), vx: Math.cos(a) * rand(0.2, 1), vy: Math.sin(a) * rand(0.2, 1), vz: rand(20, 50),
      rise: rand(18, 46), life: rand(0.9, 2.2), size: rand(0.7, 1.3), ramp, add: true, seed: rand(TAU), fl: rand(14, 30), upd: emberUpd });
  }
}

// ---------------------------------------------------------------- ground marks: molten spots, cooling crust, debris
// One ground effect holds every scorch (a feathered burn, never a hard disc) and every glowing spot a molten droplet
// leaves (cheap: one object, one pass; the burns first, the spots over them).
let spots = null;
class Spots {
  constructor() { this.list = []; this.burns = []; this.add = true; }
  update(dt) {
    for (const s of this.list) s.t += dt;
    for (const b of this.burns) b.t += dt;
    this.list = this.list.filter((s) => s.t < s.life); this.burns = this.burns.filter((b) => b.t < b.life);
    if (!this.list.length && !this.burns.length) { spots = null; return false; }
    return true;
  }
  draw(ctx) {
    ctx.globalCompositeOperation = 'source-over';
    for (const b of this.burns) { // soft dark round the edge, a lumpy char in the middle
      const [x, y] = P(b.x, b.y), a = b.a * Math.min(1, (b.life - b.t) / 2.5, b.t * 12 + 0.3), R = b.R;
      floorGlow(ctx, x, y, R * 1.2, '#0a0503', a * 0.75);
      ctx.globalAlpha = a * 0.7; ctx.drawImage(puffSprite('#100805', b.v), x - R * 0.8, y - R * 0.8 * ISO, R * 1.6, R * 1.6 * ISO);
    }
    for (const s of this.list) {
      const k = s.t / s.life, [x, y] = P(s.x, s.y), r = s.r * (1 - k * 0.3);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.55 * Math.min(1, (1 - k) * 2.5); ctx.fillStyle = '#140806';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * ISO, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      const heat = Math.max(0, 1 - k * 1.5);
      if (heat > 0) floorGlow(ctx, x, y, r * 1.8, heat > 0.6 ? '#ffd060' : heat > 0.3 ? '#ff7a18' : '#c02806', heat);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function spot(x, y, r = 3, life = 2.2) { if (!spots) addFx((spots = new Spots()), 'ground'); if (spots.list.length < 160) spots.list.push({ x, y, r, life: life * rand(0.7, 1.3), t: 0 }); }
/** a scorch of r tiles that fades over `life` s (at most 40 at once: the oldest go first) */
function scorch(x, y, r, a = 0.85, life = 10) {
  if (!spots) addFx((spots = new Spots()), 'ground');
  if (spots.burns.length >= 40) spots.burns.shift();
  spots.burns.push({ x, y, R: r * R2PX, a, life, t: 0, v: randi(0, 3) });
}
// a molten droplet: an arcing ember that leaves a glowing spot where it lands
function dropUpd(p) { if (p.z <= 0.5 && p.vz <= 0) { spot(p.x, p.y, rand(1.6, 3.2) * (p.spot || 1)); return false; } }
function droplets(x, y, z, n, speed, ramp = EMBER, spotK = 1) {
  for (let i = 0; i < fxN(n); i++) {
    const a = rand(TAU), s = rand(0.4, 1) * speed;
    spawn({ type: 'ember', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(90, 220), g: 520, life: 3, size: rand(0.9, 1.6), ramp: [ramp[0], ramp[1], ramp[1], ramp[2]], add: true, seed: i, fl: 40, upd: dropUpd, spot: spotK });
  }
}
// the seams' heat, cold to molten: dull red .. yellow (the ice meteor's in blues)
const HEATR = ['#6a1808', '#9a2609', '#d4500e', '#ff8a1e', '#ffc650'];
const HEATR_ICE = ['#10346a', '#1c58b0', '#3c90f0', '#88d0ff', '#d8f4ff'];
/** a cooling crust: soft-edged slabs of dark basalt (fewer, larger ones at the centre) parted by irregular, kinked seams
 *  3-4 px where they meet tapering to ~1 px, the outer ones open cracks (no closed rim). The seams glow only in the
 *  crater's inner ~40%, brightest at the joints, cooling yellow -> orange -> dull red within ~1 s (the outer ones
 *  first), red embers at the joints to ~2 s. o.pool: a molten puddle the basalt forms over in that many seconds */
class Crust {
  constructor(x, y, r, life = 3.2, pal = EMBER, o = {}) {
    const ice = pal === ICEFIRE, [cx, cy] = P(x, y), R = r * R2PX, o0 = rand(TAU);
    Object.assign(this, { x, y, r, life, t: 0, add: false, cx, cy, R, heat: ice ? HEATR_ICE : HEATR, crackCol: ice ? '#03060c' : '#070302', pool: o.pool || 0 });
    const J = (d, a) => [Math.cos(a) * d * R, Math.sin(a) * d * R * ISO], df = (q) => Math.hypot(q[0], q[1] / ISO) / R;
    const wj = clamp(R / 13, 2, 4);
    const line = (A, B, jit = 1) => { // an irregular run A -> B: jittered across it, one kink
      const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.round(L / 6)), nx = -dy / L, ny = dx / L, kink = 1 + Math.floor(Math.random() * (n - 1)), amp = Math.min(2.6, L * 0.1) * jit;
      const q = [A];
      for (let i = 1; i < n; i++) { const u = i / n, j = (rand(-1, 1) + (i === kink ? (Math.random() < 0.5 ? -1.8 : 1.8) : 0)) * amp; q.push([A[0] + dx * u + nx * j, A[1] + dy * u + ny * j]); }
      q.push(B);
      return q;
    };
    this.cracks = new Path2D(); this.pieces = []; this.joints = []; this.plates = [];
    const seam = (A, B, w0, w1, jit) => { // its outline (full width: the dark crack) and its hot quads (narrower)
      const q = line(A, B, jit), sk = rand(0.35, 1), n = q.length - 1, Lf = [], Rf = [], Lh = [], Rh = [];
      for (let i = 0; i <= n; i++) {
        const a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, u = i / n;
        const w = (w0 * (1 - u) ** 3 + w1 * u ** 3 + 0.9 * (1 - (1 - u) ** 3 - u ** 3)) * rand(0.85, 1.15) / 2, ox = (-dy / l) * w, oy = (dx / l) * w;
        Lf.push([q[i][0] + ox, q[i][1] + oy]); Rf.push([q[i][0] - ox, q[i][1] - oy]); Lh.push([q[i][0] + ox * 0.6, q[i][1] + oy * 0.6]); Rh.push([q[i][0] - ox * 0.6, q[i][1] - oy * 0.6]);
      }
      [...Lf, ...Rf.reverse()].forEach(([px, py], i) => this.cracks[i ? 'lineTo' : 'moveTo'](cx + px, cy + py)); this.cracks.closePath();
      for (let i = 0; i < n; i++) {
        const p = new Path2D(); p.moveTo(cx + Lh[i][0], cy + Lh[i][1]); p.lineTo(cx + Lh[i + 1][0], cy + Lh[i + 1][1]); p.lineTo(cx + Rh[i + 1][0], cy + Rh[i + 1][1]); p.lineTo(cx + Rh[i][0], cy + Rh[i][1]); p.closePath();
        this.pieces.push({ p, d: df([(q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2]), k: sk * (0.55 + 0.45 * Math.sin(Math.PI * (i + 0.5) / n)) }); // (hottest mid-run of its own heat)
      }
    };
    const joint = (q) => this.joints.push({ x: cx + q[0], y: cy + q[1], d: df(q), s: rand(0.8, 1.2) });
    const plate = (q, s, a = 0.66) => this.plates.push({ x: cx + q[0], y: cy + q[1], s: s * R, a, v: randi(0, 3), c: ['#120804', '#1a0c07', '#0e0603'][randi(0, 2)] });
    const small = R < 26, K0 = small ? 3 : R > 44 ? 5 : 4, C = [rand(-2, 2), rand(-1, 1)];
    const V0 = Array.from({ length: K0 }, (_, k) => J(rand(0.28, 0.4), o0 + ((k + rand(-0.18, 0.18)) / K0) * TAU));
    plate(C, 0.4, 0.4);
    for (let i = 0; i < (small ? 1 : 2); i++) { const k = randi(0, K0 - 1); seam(V0[k], [C[0] + rand(-0.1, 0.1) * R, C[1] + rand(-0.05, 0.05) * R], wj * 0.9, 0, 1.4); } // cracks into the heart plate, open ended
    if (small) {
      for (let k = 0; k < K0; k++) {
        seam(V0[k], V0[(k + 1) % K0], wj, wj, 1); joint(V0[k]);
        const a = Math.atan2(V0[k][1] / ISO, V0[k][0]); seam(V0[k], J(rand(0.88, 1.02), a + rand(-0.2, 0.2)), wj, 0, 1);
        plate(J(0.62, a + Math.PI / K0), 0.28, 0.35);
      }
    } else {
      const K1 = K0 * 2, M = [];
      for (let k = 0; k < K0; k++) { // the heart plate's edge, split where the middle ring's seams meet it
        const A = V0[k], B = V0[(k + 1) % K0], m = [(A[0] + B[0]) / 2 * 1.08 + rand(-1.5, 1.5), (A[1] + B[1]) / 2 * 1.08 + rand(-0.8, 0.8)];
        M.push(m); seam(A, m, wj, wj * 0.9, 1); seam(m, B, wj * 0.9, wj, 1); joint(A); joint(m);
      }
      const V1 = Array.from({ length: K1 }, (_, j) => J(rand(0.6, 0.76), o0 + ((j + rand(-0.22, 0.22)) / K1) * TAU));
      for (let j = 0; j < K1; j++) {
        const a = Math.atan2(V1[j][1] / ISO, V1[j][0]);
        seam(j % 2 ? M[(j - 1) / 2] : V0[j / 2], V1[j], wj * 0.9, wj * 0.8, 1.2); joint(V1[j]);
        if (Math.random() < 0.75) seam(V1[j], V1[(j + 1) % K1], wj * 0.8, wj * 0.8, 1.2); // (some left out: plates merge)
        if (Math.random() < 0.8) seam(V1[j], J(rand(0.9, 1.04), a + rand(-0.15, 0.15)), wj * 0.75, 0, 1.3); // open cracks out to the edge
        const am = a + Math.PI / K1;
        plate(J(0.5, am), 0.22, 0.4); if (j % 2) plate(J(0.8, am + rand(-0.2, 0.2)), 0.2, 0.22);
      }
    }
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const t = this.t, H = this.heat, fade = Math.min(1, (this.life - t) * 1.2), pk = this.pool ? clamp(t / this.pool, 0, 1) : 1;
    ctx.globalCompositeOperation = 'source-over';
    floorGlow(ctx, this.cx, this.cy, this.R * 1.3, '#0a0503', 0.5 * fade); // a feathered burn round it
    if (pk < 1) for (const q of this.plates) { // the molten puddle the plates form over, cooling as they do
      const img = puffSprite(H[clamp(Math.round((1 - pk) * 4.4 - 0.2), 0, 4)], q.v);
      ctx.globalAlpha = 0.9 * (1 - pk) ** 0.7 * q.a; ctx.drawImage(img, q.x - q.s * 1.1, q.y - q.s * 1.1 * ISO, q.s * 2.2, q.s * 2.2 * ISO);
    }
    if (!this.g) { this.g = ctx.createRadialGradient(0, 0, 0, 0, 0, this.R); this.g.addColorStop(0, 'rgba(25,12,8,1)'); this.g.addColorStop(0.72, 'rgba(25,12,8,0.92)'); this.g.addColorStop(1, 'rgba(25,12,8,0)'); }
    { const T = ctx.getTransform(); ctx.translate(this.cx, this.cy); ctx.scale(1, ISO); ctx.globalAlpha = 0.7 * fade * pk; ctx.fillStyle = this.g; ctx.beginPath(); ctx.arc(0, 0, this.R, 0, TAU); ctx.fill(); ctx.setTransform(T); } // the basalt, its edge soft
    for (const q of this.plates) { ctx.globalAlpha = q.a * fade * pk; ctx.drawImage(puffSprite(q.c, q.v), q.x - q.s, q.y - q.s * ISO, q.s * 2, q.s * 2 * ISO); } // the slabs' own darker cores
    ctx.globalAlpha = 0.8 * fade * Math.min(1, 0.3 + pk); ctx.fillStyle = this.crackCol; ctx.fill(this.cracks); // the seams, dark when cold
    const tc = (d) => 0.22 + 0.85 * clamp(1 - d / 0.45, 0, 1) ** 0.8, sp = (d) => clamp(1 - (d - 0.38) / 0.28, 0.1, 1); // cooling time; hot only inside ~40%
    if (t < 1.2) {
      ctx.globalCompositeOperation = 'lighter';
      for (const q of this.pieces) {
        const th = 1 - t / tc(q.d);
        if (th <= 0) continue;
        ctx.globalAlpha = 0.6 * sp(q.d) * q.k * Math.min(1, th * 2.2); ctx.fillStyle = H[clamp(Math.round(th * q.k * 4.4 - 0.2), 0, 4)]; ctx.fill(q.p);
      }
    }
    if (t < 2.2) { // brightest where the seams meet; dull red embers there after the heat has gone
      ctx.globalCompositeOperation = 'lighter';
      for (const j of this.joints) {
        const th = 1 - t / tc(j.d), s = sp(j.d);
        if (th > 0.08) { glow(ctx, j.x, j.y, (3 + 6 * th) * j.s, H[clamp(Math.round(th * 4.4 - 0.2), 0, 4)], 0.6 * s * Math.min(1, th * 2)); if (th > 0.5 && j.d < 0.45) hot(ctx, j.x, j.y, 1.6 * j.s, H[4], 0.55 * (th - 0.5) * 2); }
        else if (j.d < 0.5) glow(ctx, j.x, j.y, 3.5 * j.s, H[0], 0.45 * s * clamp((2.2 - t) / 1.2, 0, 1) * (0.75 + 0.25 * Math.sin(t * 9 + j.x)));
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** rock chunks thrown on parabolas, each with its own ground shadow; they bounce once and settle. Angular slabs in the
 *  floor's own grey-brown (from the biome's dust colour): a lit top face over a dark side, a dark edge */
const CHAR = [['#1c120c', '#3a2618'], ['#160e0a', '#2e1e14']];
function rockCols() {
  const d = (G.world && G.world.biome && G.world.biome.ambient && G.world.biome.ambient.color) || '#a09080';
  return [0.5, 0.6, 0.42].map((m) => [mixHex(d, '#0c0907', 0.72 + m * 0.1), mixHex(d, '#2a241e', m)]);
}
class Debris {
  constructor(x, y, n, speed, o = {}) {
    Object.assign(this, { t: 0, life: o.life || 1.8, add: false, world: G.world });
    const cols = o.cols || rockCols();
    this.c = Array.from({ length: fxN(n) }, () => {
      const a = rand(TAU), s = speed * rand(0.35, 1), m = randi(4, 5), a0 = rand(TAU);
      let q = 0; const steps = Array.from({ length: m }, () => (q += rand(0.6, 1.4)));
      return { x, y, z: o.z ?? 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 200) * (o.up || 1), rot: rand(TAU), vr: rand(-12, 12), s: rand(1.6, 3) * (o.size || 1), b: 0,
        pts: steps.map((v) => { const th = a0 + (v / q) * TAU, d = rand(0.72, 1); return [Math.cos(th) * d, Math.sin(th) * d]; }), col: cols[randi(0, cols.length - 1)] };
    });
  }
  update(dt) {
    this.t += dt;
    const map = this.world && this.world.map;
    for (const c of this.c) {
      if (c.rest) continue;
      const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
      if (map && !map.isFloor(nx, ny)) { c.vx *= -0.3; c.vy *= -0.3; } else { c.x = nx; c.y = ny; }
      c.vz -= 560 * dt; c.z += c.vz * dt; c.rot += c.vr * dt;
      if (c.z <= 0) { c.z = 0; if (c.vz < -70 && !c.b) { c.vz *= -0.3; c.vx *= 0.45; c.vy *= 0.45; c.vr *= 0.4; c.b = 1; } else c.rest = true; }
    }
    return this.t < this.life;
  }
  draw(ctx) {
    const fade = Math.min(1, (this.life - this.t) * 2.5);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#060302';
    for (const c of this.c) { // shadows: small and dark under a chunk on the floor, wider and fainter under one in the air
      const [gx, gy] = P(c.x, c.y), h = Math.min(0.65, c.z / 140), s = c.s * (1.2 + h);
      ctx.globalAlpha = 0.45 * fade * (1 - h); ctx.beginPath(); ctx.ellipse(gx, gy + 0.5, s * 1.2, s * 0.55, 0, 0, TAU); ctx.fill();
    }
    ctx.lineWidth = 1; ctx.strokeStyle = '#0c0806'; ctx.lineJoin = 'miter';
    for (const c of this.c) {
      const [x, y] = P(c.x, c.y, c.z + c.s * 0.6), co = Math.cos(c.rot), si = Math.sin(c.rot), s = c.s;
      const path = (dx, dy, k, ky) => { ctx.beginPath(); c.pts.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo'](x + dx + (u * co - v * si) * s * 1.3 * k, y + dy + (u * si + v * co) * s * ky)); ctx.closePath(); };
      ctx.globalAlpha = fade;
      path(0, 0, 1, 1); ctx.fillStyle = c.col[0]; ctx.fill(); ctx.stroke(); // the chunk: its dark side
      path(-s * 0.15, -s * 0.45, 0.86, 0.72); ctx.fillStyle = c.col[1]; ctx.fill(); // the top face, lifted: the side shows below it
      ctx.globalAlpha = 0.5 * fade; ctx.strokeStyle = mixHex(c.col[1], '#ffffff', 0.25); ctx.beginPath(); // a lit top-left edge
      const [u0, v0] = c.pts[0], [u1, v1] = c.pts[c.pts.length - 1];
      ctx.moveTo(x - s * 0.15 + (u1 * co - v1 * si) * s * 1.12, y - s * 0.45 + (u1 * si + v1 * co) * s * 0.72); ctx.lineTo(x - s * 0.15 + (u0 * co - v0 * si) * s * 1.12, y - s * 0.45 + (u0 * si + v0 * co) * s * 0.72); ctx.stroke();
      ctx.strokeStyle = '#0c0806';
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- E2 shockwave (refraction + bright leading edge)
// No disc: a crisp bright leading edge (thick on the near side, thin on the far side) over a dark hairline, a narrow dark
// rarefied band just behind it, the floor and bodies in that band pushed outward 6-10 px (real refraction), and dust kicked
// up only at the foot of the edge as it passes. Clipped to the room's floor: it ends at walls.
class Shock {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: -(o.delay || 0), dur: o.dur || 0.5, add: false, col: o.color || '#ffd8a0', k: o.k ?? 0.07, dust: !!o.dust, edge: o.edge !== false, map: G.world && G.world.map });
  }
  front() { return this.r * (0.1 + 0.9 * easeOut3(clamp(this.t / this.dur, 0, 1))); }
  update(dt) {
    this.t += dt;
    if (this.t >= 0 && this.dust && this.t < this.dur * 0.8) { // dust where the edge passes, low and short-lived
      const rr = this.front(), n = Math.random() < dt * (20 + this.r * 14) * (G.touch ? 0.5 : 1) ? 1 + (Math.random() < 0.4) : 0;
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), px = this.x + Math.cos(a) * rr, py = this.y + Math.sin(a) * rr;
        if (this.map && !this.map.isFloor(px, py)) continue;
        spawn({ type: 'puff', x: px, y: py, z: rand(0, 2), vx: Math.cos(a) * rand(0.5, 1.4), vy: Math.sin(a) * rand(0.5, 1.4), vz: rand(4, 12), drag: 3, life: rand(0.35, 0.6),
          size: rand(3, 4.5), size1: rand(7, 10), ramp: DUST, alpha: 0.38, v: randi(0, 3), rot: rand(TAU), sq: 0.6 });
      }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    if (this.t < 0) return;
    const k = this.t / this.dur, [x, y] = P(this.x, this.y), R = this.front() * R2PX, f = 1 - k;
    const bw = 7 + this.r * 1.5; // the refraction: the floor and bodies in a band behind the front pushed outward by 6-10 px
    if (this.k > 0 && R > 14) refractRing(ctx, x, y, R - bw * 0.6, bw, Math.min(0.3, clamp(this.k * 120, 7, 10) / R) * Math.sqrt(f));
    if (!this.edge) return;
    onFloor(ctx, this.x, this.y, this.r + 0.4, () => {
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#0c0604';
      for (const [w, a] of [[bw, 0.1], [bw * 0.55, 0.12], [bw * 0.25, 0.14]]) { // the rarefied band just behind the front: narrow, soft, dark
        const rb = Math.max(1, R - 2 - bw * 0.5); ctx.lineWidth = w; ctx.globalAlpha = a * f * 1.6;
        ctx.beginPath(); floorEllipse(ctx, x, y, rb); ctx.stroke();
      }
      ctx.lineWidth = 1.5; ctx.globalAlpha = 0.5 * f; ctx.beginPath(); floorEllipse(ctx, x, y + 1.2, R + 1.2); ctx.stroke(); // a dark hairline under the bright edge
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.col; ctx.lineCap = 'round'; // the leading edge: thick near, thin far
      ctx.globalAlpha = 0.95 * f; ctx.lineWidth = Math.round(1 + 2 * f);
      ctx.beginPath(); floorEllipse(ctx, x, y, R, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.lineWidth = Math.round(1 + 1.4 * f); ctx.beginPath(); floorEllipse(ctx, x, y, R, -0.15, 0.15); floorEllipse(ctx, x, y, R, Math.PI - 0.15, Math.PI + 0.15); ctx.stroke();
      ctx.globalAlpha = 0.6 * f; ctx.lineWidth = 1; ctx.beginPath(); floorEllipse(ctx, x, y, R, Math.PI + 0.15, TAU - 0.15); ctx.stroke();
      ctx.strokeStyle = this.col; ctx.globalAlpha = 0.22 * f; ctx.lineWidth = 1; ctx.beginPath(); floorEllipse(ctx, x, y, Math.max(1, R - bw - 3), 0.3, Math.PI - 0.3); ctx.stroke(); // the band's inner face catching light
      if (k < 0.3) { ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.65 * (1 - k / 0.3); ctx.lineWidth = 1; ctx.beginPath(); floorEllipse(ctx, x, y, R, 0.5, Math.PI - 0.5); ctx.stroke(); }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** a refracting shockwave racing out to r tiles (big moments only) */
export function shockwave(x, y, r, o) { return addFx(new Shock(x, y, r, o), 'ground'); }

// ---------------------------------------------------------------- E1 the layered fire explosion
// The fireball is the hero beat (0.35-0.5 s): an additive heart wrapped in soot that swallows it as it cools and climbs,
// then turns to lingering grey smoke. The flash is short and small, and one per 150 ms at most (Fireball spam).
let flashT = -9;
class FireBlast {
  constructor(x, y, r, o = {}) {
    const pal = o.pal || FIREBALL, big = r >= 1, tn = G.time || 0;
    Object.assign(this, { x, y, r, t: 0, add: false, R: r * R2PX, noRing: o.noRing || r < 0.7, fb: clamp(0.3 + r * 0.1, 0.36, 0.5), ha: o.heart ?? 1, smoke: o.smoke !== false });
    this.dur = this.fb + 0.3;
    this.heart = pal === FIREBALL ? HEART : [pal[1], pal[2], pal[3], pal[4], pal[5] || pal[4], pal[pal.length - 1]];
    this.soot = pal === FIREBALL ? SOOT : mixHex(pal[pal.length - 1], '#000000', 0.45);
    this.fl = tn - flashT > 0.15 || tn < flashT ? (r < 1.6 ? 2 : 3) / 60 : 0;
    if (this.fl) flashT = tn;
    this.flR = this.R * (r < 1.6 ? 1.3 : 1.8);
    const n = clamp(Math.round(4 + r * 3), 5, 11);
    this.lumps = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.4, 0.4), d = i ? rand(0.32, 0.62) : 0;
      return { dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.8 - (i ? rand(0, 0.15) : 0.12), s: i ? rand(0.4, 0.55) : 0.66, v: i % 4, up: rand(0.6, 1.4), hs: rand(0.85, 1.1) };
    });
    if (o.sparks !== false) for (let i = 0; i < fxN(Math.min(24, 5 + r * 6)); i++) { // sparks: fast, velocity-stretched, falling
      const a = rand(TAU), s = rand(2.5, 7) * (0.7 + r * 0.25);
      spawn({ type: 'spark', x, y, z: rand(6, 16), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 200), g: 380, drag: 1.4, life: rand(0.25, 0.55), size: rand(1, 1.6), ramp: SPARK, add: true });
    }
    if (big) addFx(new Debris(x, y, Math.min(10, 3 + r * 3), 1.2 + r, { cols: CHAR, size: 0.9, life: 1.4 }));
    if (r >= 0.4) { // the scorch: a dark burn and a few cinders cooling in it
      scorch(x, y, r * 0.9, 0.9);
      for (let i = 0; i < fxN(Math.min(8, 2 + r * 3)); i++) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.6; spot(x + Math.cos(a) * d, y + Math.sin(a) * d, rand(1.6, 3) * (0.8 + r * 0.3), rand(1.2, 2)); }
    }
    if (r >= 0.9) emberDrift(x, y, Math.min(14, 4 + r * 4), r * 0.6, 10);
    if (o.flash && r >= 1.6 && this.fl) flash(Math.min(0.12, 0.04 * r));
  }
  geo() { // the ball: grows in 5 frames, swells and climbs while it burns
    const t = this.t, fbk = Math.min(1, t / this.fb), g = easeOut3(Math.min(1, t / 0.08)), [x, y] = P(this.x, this.y);
    return { x, y, fbk, cy: y - 6 - this.R * (0.34 + 0.3 * easeOut(fbk)), sz: this.R * 0.54 * (0.45 + 0.55 * g + 0.3 * fbk) };
  }
  update(dt) {
    this.t += dt;
    if (!this.smoked && this.t > this.fb * 0.65 && this.smoke) { // the soot becomes the smoke: grey puffs where the lumps are, lingering 1.5-2.5 s
      this.smoked = true;
      const { cy, y, sz } = this.geo();
      for (const L of this.lumps) {
        if (Math.random() < 0.3 && this.r < 1) continue;
        const ox = L.dx * sz, z = y - (cy + L.dy * sz), lr = sz * L.s * 1.15;
        spawn({ type: 'puff', x: this.x + ox / 64, y: this.y - ox / 64, z, vx: rand(-0.15, 0.15), vy: rand(-0.15, 0.15), vz: rand(10, 24) * (0.8 + this.r * 0.2), drag: 0.5, life: rand(1.5, 2.5),
          size: lr * 0.85, size1: lr * 1.7, ramp: SMOKE, alpha: 0.6, v: L.v, rot: rand(TAU), vr: rand(-0.4, 0.4) });
      }
    }
    if (this.t < 0.3) light(this.x, this.y, (2 + this.r * 1.8) * (1 - this.t / 0.3), 1.3, 20, '#ff9040');
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, R = this.R, { x, y, fbk, cy, sz } = this.geo();
    ctx.globalCompositeOperation = 'source-over'; // a feathered dark underlay: the flame reads on bright floors
    floorGlow(ctx, x, y, R * 1.05, '#100604', 0.55 * Math.max(0, 1 - t / (this.fb + 0.2)));
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, x, y, R * 0.9, '#ff6a18', 0.4 * Math.max(0, 1 - t / this.fb)); // its light on the floor
    if (t < this.fl) { glow(ctx, x, cy, this.flR, '#ffcf88', 0.5); hot(ctx, x, cy, R * 0.32, '#fff0c8', 0.7); } // the flash: 2-3 frames
    const rt = (t - 0.06) / 0.26; // the shock ring a beat after the flash, inside the blast radius
    if (!this.noRing && rt > 0 && rt < 1) ring(ctx, x, y, R * (0.35 + 0.65 * easeOut3(rt)), '#ffc890', 0.6 * (1 - rt) * (1 - rt));
    const off = Math.max(0, (t - this.fb) / 0.22), fa = 1 - off;
    if (fa > 0) {
      ctx.globalCompositeOperation = 'source-over'; // the soot rim: heavier as it cools
      const sa = Math.min(0.9, 0.25 + fbk * 0.9) * fa, soot = this.soot;
      for (const L of this.lumps) lumpAt(ctx, puffSprite(soot, L.v), x + L.dx * sz + 2, cy + L.dy * sz - L.up * fbk * R * 0.1 + 3, sz * L.s * 1.38, sa);
      ctx.globalCompositeOperation = 'lighter'; // the heart: yellow-white to deep orange, shrinking inside its soot
      for (const L of this.lumps) {
        const c = this.heart[Math.min(5, Math.floor(fbk * 4.6 + (L.dx || L.dy > -0.1 ? 0.7 : 0)))];
        lumpAt(ctx, puffSprite(c, (L.v + 1) % 4), x + L.dx * sz - 1, cy + L.dy * sz - L.up * fbk * R * 0.1 - 1.5, sz * L.s * (1.05 - 0.5 * fbk) * L.hs, 0.9 * this.ha * (1 - fbk * fbk * 0.5) * fa);
      }
      hot(ctx, x, cy, sz * 0.4 * (1 - fbk), '#ffe8b0', 0.85 * this.ha * (1 - fbk));
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    if (this.t > 0.1) return;
    const { x, cy } = this.geo();
    hot(ctx, x, cy, this.R * 0.18, '#fff0c0', 1 - this.t / 0.1);
    ctx.globalAlpha = 1;
  }
}
export function fireBlast(x, y, r, o = {}) { addFx(new FireBlast(x, y, r, o)); if (r >= 2) shockwave(x, y, r, { delay: 0.06, k: 0.07 }); }

// ---------------------------------------------------------------- E3 mushroom cloud
// Dark smoke lit from below: a narrow stem flaring at its foot, a cap at least twice its width that overhangs it (its
// shadow on the stem's top, the underside of the roll and its rim burning orange for ~1.5 s), the whole cloud greying into
// smoke as it cools.
const CAP = [steps('#241a16', '#5e544c', 6), steps('#36281f', '#6a5a50', 6), steps('#4a3024', '#746258', 6)]; // top, side, underside
const UNDERLIT = ['#ff9a40', '#ff8a30', '#f07020', '#d04e10', '#a0320a', '#6a1e06'];
class Mushroom {
  constructor(x, y, r, pal = FIREBALL) {
    Object.assign(this, { x, y, r, t: 0, dur: 4.6, add: false, pal, hot: pal === FIREBALL ? '#ff8a30' : pal[3] });
    this.lit = pal === FIREBALL ? UNDERLIT : [pal[1], pal[2], pal[3], pal[4], pal[5], pal[6] || pal[5]];
    this.Hm = 100 + r * 26; this.Rc = r * R2PX * 0.42; this.Ws = 7 + r * 2.2; // stem half-width at its waist
    this.stem = Array.from({ length: fxN(18) }, (_, i) => ({ f: i / 17 + rand(-0.02, 0.02), j: rand(-1, 1), v: randi(0, 3), s: rand(0.85, 1.15), w: rand(TAU) }));
    const nc = fxN(44);
    this.cap = Array.from({ length: nc }, (_, i) => ({ th: (i / nc) * TAU * 2 + rand(-0.15, 0.15), ph: rand(TAU), v: randi(0, 3), s: rand(0.8, 1.2) }));
    flash(0.12); hitStop(0.05);
    for (let i = 0; i < fxN(24); i++) { // the ground skirt racing out
      const a = (i / 24) * TAU + rand(0.15), s = r * rand(2.6, 3.4);
      spawn({ type: 'puff', x, y, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(2, 10), drag: 1.5, life: rand(1.4, 2.2), size: 8, size1: 22 + r * 3, ramp: DUST, alpha: 0.45, v: randi(0, 3), rot: rand(TAU), sq: 0.65 });
    }
    scorch(x, y, r * 0.95, 0.9, 14);
    emberDrift(x, y, 26, r * 0.7, 20, pal === FIREBALL ? EMBER : pal);
  }
  update(dt) {
    this.t += dt;
    for (const c of this.cap) c.ph += dt * (2.2 - Math.min(1.4, this.t * 0.4)); // the cap rolls: up the outside, in over the top
    light(this.x, this.y, (3 + this.r * 1.6) * Math.max(0.25, 1 - this.t / this.dur), 1.1 * Math.max(0.3, 1 - this.t / 2.5), 30);
    if (this.t < 2.4) light(this.x, this.y, 1.5 + this.r * 0.6, 0.7 * (1 - this.t / 2.4), 10, this.hot);
    light(this.x, this.y, 2 + this.r * 0.9, 1.2 * Math.max(0.35, 1 - this.t / 3.5), this.Hm * Math.min(1, this.t / 0.9)); // the cap, lit by its own fire
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, k = t / this.dur, [X, Y] = P(this.x, this.y), fade = Math.min(1, (1 - k) * 2.2);
    const heat = t < 1.5 ? 1 : Math.max(0, 1 - (t - 1.5) / 1.3); // the fire inside holds ~1.5 s, then cools
    const H = this.Hm * (easeOut3(Math.min(1, t / 0.9)) + 0.15 * k), Rr = this.Rc * (easeOut3(Math.min(1, t / 0.9)) + 0.18 * k), rt = Rr * 0.6 + 6;
    const age = Math.min(5, Math.round(clamp((t - 1.2) / 3, 0, 1) * 5)), li = Math.min(5, Math.floor((1 - heat) * 5.9)), capY = Y - H;
    if (t > 0.15 && t < 2.8) shimmer(ctx, X - this.Rc * 2, capY - rt * 2, this.Rc * 4, H + rt * 2.5, 2.2 * (1 - t / 2.8), t);
    ctx.globalCompositeOperation = 'lighter';
    onFloor(ctx, this.x, this.y, this.r * 1.5, () => floorGlow(ctx, X, Y, this.Rc * 2.4, this.hot, 0.45 * heat));
    if (t < 0.3) glow(ctx, X, Y - 24, this.Rc * 1.4 * easeOut(t / 0.3 + 0.2), this.lit[1], 0.4 * (1 - t / 0.3));
    // two passes: every puff's dark smoke, back to front; then the fire light on the undersides only (one additive pass
    // over all of it, so the tops stay dark and the light never stacks through a dozen puffs into a tan wash)
    const D = [], Lt = [];
    const puff = (px, py, sz, v, band, lit, a) => { D.push(px, py, sz, v, band, a); if (lit > 0.25 && heat > 0.02) Lt.push(px, py + sz * 0.35, sz * 0.62, v, a * heat * Math.min(1, lit)); };
    const ord = this.cap.slice().sort((a, b) => Math.sin(a.th) - Math.sin(b.th)), cap = (c) => {
      const up = Math.sin(c.ph), rr = Rr + rt * Math.cos(c.ph), px = X + rr * Math.cos(c.th), py = capY - rt * up * 0.8 + rr * Math.sin(c.th) * 0.3;
      // the roll's underside and its outer rim burn (the inside of the vortex and the overhanging lip), its top is dark
      const rim = Math.max(0, Math.cos(c.ph)), under = clamp(-0.1 - up, 0, 1);
      puff(px, py, rt * 0.95 * c.s, c.v, up > 0.35 ? 0 : up < -0.3 ? 2 : 1, under * 1.2 + (up < 0.2 ? rim * 0.5 : 0), fade * Math.min(1, t * 3));
    };
    for (const c of ord) if (Math.sin(c.th) < -0.2) cap(c); // the cap's far side, behind the stem
    for (const s of this.stem) { // the stem: narrow at the waist, flared at the foot and under the cap, fire inside it low down
      const z = H * s.f * 0.92, w = this.Ws * (1.9 - Math.sin(Math.min(1, s.f) * Math.PI) * 0.9 + (s.f < 0.12 ? (0.12 - s.f) * 8 : 0)) * s.s;
      puff(X + s.j * 3 + Math.sin(t * 2 + s.w) * 2.5 * s.f, Y - z, w, s.v, s.f > 0.78 ? 2 : 1, s.f < 0.35 ? 1.2 - s.f * 2.4 : 0, fade * Math.min(1, t * 4));
    }
    const nStem = D.length;
    for (const c of ord) if (Math.sin(c.th) >= -0.2) cap(c);
    ctx.globalCompositeOperation = 'source-over';
    const dark = (i0, i1) => { for (let i = i0; i < i1; i += 6) lumpAt(ctx, puffSprite(CAP[D[i + 4]][age], D[i + 3]), D[i], D[i + 1], D[i + 2], D[i + 5] * 0.95); };
    dark(0, nStem);
    floorGlow(ctx, X, capY + rt * 0.85, Rr * 0.75, '#0c0604', 0.5 * fade * Math.min(1, t * 2)); // the overhang's shadow across the top of the stem
    dark(nStem, D.length);
    if (Lt.length) {
      ctx.globalCompositeOperation = 'lighter';
      floorGlow(ctx, X, capY + rt * 0.45, (Rr + rt) * 1.05, this.lit[li], 0.28 * heat * fade); // fire under the cap
      for (let i = 0; i < Lt.length; i += 5) lumpAt(ctx, puffSprite(this.lit[li], Lt[i + 3]), Lt[i], Lt[i + 1], Lt[i + 2], Lt[i + 4] * 0.42);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) {
    if (this.t > 0.06) return;
    const [X, Y] = P(this.x, this.y, 22);
    hot(ctx, X, Y, 9, '#fff4d0', 1 - this.t / 0.06);
    ctx.globalAlpha = 1;
  }
}
export function mushroom(x, y, r, pal) {
  addFx(new Mushroom(x, y, r, pal));
  addFx(new FireBlast(x, y, r * 0.7, { pal: pal || FIREBALL, noRing: true, heart: 0.6, smoke: false }));
  shockwave(x, y, r * 1.4, { delay: 0.1, k: 0.1, dur: 0.8, dust: true });
}

// ---------------------------------------------------------------- E4 meteor
/** a falling meteor of Delayed d (fx 'meteor'): its rock, ionised streak and the shadow growing under it.
 *  parts: 'all' | 'sky' (rock and streak) | 'ground' (shadow and heat) */
export function drawMeteorFall(ctx, d, parts = 'all') {
  const k = Math.min(1, d.t / d.delay), r = d.r || 1.4, E = d.E || elem(d.el || 'fire');
  const pos = (kk) => P(d.x - (1 - kk) * 4.1, d.y + (1 - kk) * 0.6, (1 - kk) * 250 + 8);
  const [gx, gy] = P(d.x, d.y), op = ctx.globalCompositeOperation;
  if (parts !== 'sky') { // its shadow growing and darkening under it, and its light on the floor in the last moments
    ctx.globalCompositeOperation = 'source-over';
    floorGlow(ctx, gx, gy, r * R2PX * (0.35 + 0.7 * k), '#0a0604', 0.2 + 0.5 * k * k);
    if (k > 0.75) { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, gx, gy, r * R2PX * 0.7, E.glow, 0.35 * ((k - 0.75) / 0.25) ** 2); }
  }
  if (parts !== 'ground' && k < 1) {
    const [x, y] = pos(k), [x2, y2] = pos(Math.max(0, k - 0.08)), a = Math.atan2(y - y2, x - x2), s = 0.8 + r * 0.35;
    meteorRock(ctx, x, y, a, s, E, d.t);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
}
/** a meteor at (x, y) world px heading `a`: a tapering ionised tail, a lumpy dark rock with an incandescent leading face */
function meteorRock(ctx, x, y, a, s, E, t, L = 95) {
  const c = Math.cos(a), sn = Math.sin(a), nx = -sn, ny = c;
  ctx.globalCompositeOperation = 'lighter';
  for (const [col, w, al, f] of [[E.dark, 11, 0.45, 1], [E.glow, 6.5, 0.7, 0.72], ['#fff2c8', 2.6, 0.95, 0.42]]) { // tapered tails
    const tl = L * s * f, tx = x - c * tl, ty = y - sn * tl, g = ctx.createLinearGradient(x, y, tx, ty);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.globalAlpha = al;
    ctx.beginPath(); ctx.moveTo(x + nx * w * s, y + ny * w * s); ctx.lineTo(tx, ty); ctx.lineTo(x - nx * w * s, y - ny * w * s); ctx.closePath(); ctx.fill();
  }
  glow(ctx, x, y, 30 * s, E.glow, 0.85);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.fillStyle = '#24160e'; ctx.beginPath();
  for (let i = 0; i < 9; i++) { const q = (i / 9) * TAU + t * 3, d = 7 * s * (0.78 + 0.22 * Math.sin(i * 2.7)); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, y + Math.sin(q) * d); }
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = E.glow; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(x + c * 2.6 * s, y + sn * 2.6 * s, 4.8 * s, a - 1.3, a + 1.3); ctx.closePath(); ctx.fill();
  hot(ctx, x + c * 4 * s, y + sn * 4 * s, 6 * s, E.core, 0.9);
  ctx.globalAlpha = 1;
}
// the falling rock above everything, while its Delayed lasts
class MeteorSky {
  constructor(d) { this.d = d; this.add = true; }
  update() { return !this.d.dead && this.d.t < this.d.delay && this.d.world && this.d.world.hazards.includes(this.d); }
  draw(ctx) { drawMeteorFall(ctx, this.d, 'sky'); }
}
function meteorTrail(x, y, z, E, dt, s = 1) {
  if (Math.random() < dt * 30) spawn({ type: 'puff', x: x + rand(-0.06, 0.06), y: y + rand(-0.06, 0.06), z, vz: rand(4, 14), drag: 0.8, life: rand(0.6, 1.1), size: 4 * s, size1: 12 * s, ramp: SMOKE, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) });
  if (Math.random() < dt * 45) spawn({ type: 'ember', x, y, z, vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-30, 20), life: rand(0.2, 0.45), size: rand(0.8, 1.3) * s, ramp: EMBER, add: true, seed: rand(TAU) });
}
function meteorImpact(x, y, r, el, o = {}) {
  const E = elem(el), pal = el === 'cold' ? ICEFIRE : FIREBALL;
  addFx(new FireBlast(x, y, r * 1.05, { pal, flash: true }));
  droplets(x, y, 12, Math.min(26, 10 + r * 6), 2.2 + r * 1.2, pal === FIREBALL ? EMBER : ICEFIRE);
  addFx(new Crust(x, y, r * 0.75, 3.4, pal === FIREBALL ? EMBER : ICEFIRE), 'ground');
  shockwave(x, y, r * 1.4, { delay: 0.08, k: 0.08, color: E.core, dust: true });
  addFx(new Debris(x, y, Math.min(14, 6 + r * 3), 1.5 + r, { cols: CHAR }));
  boom(r, o);
}
const meteorDelayed = {
  delayedTick(d, dt) {
    if (!d._sky) d._sky = addFx(new MeteorSky(d));
    const k = d.t / d.delay, [x, y] = [d.x - (1 - k) * 4.1, d.y + (1 - k) * 0.6];
    meteorTrail(x, y, (1 - k) * 250 + 8, d.E, dt, 0.8 + d.r * 0.3);
    return true;
  },
  delayedDraw(ctx, d) { // the hero's own target: a thin gold-white rim (no fill: a monster's telegraph is the filled red one), ticks closing in as it falls
    const k = Math.min(1, d.t / d.delay), [x, y] = P(d.x, d.y), R = d.r * R2PX, a = Math.min(1, d.t * 6);
    onFloor(ctx, d.x, d.y, d.r + 0.3, () => {
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#120a04'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.5 * a;
      ctx.beginPath(); floorEllipse(ctx, x, y + 1, R); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.2; ctx.globalAlpha = (0.55 + 0.35 * k) * a;
      ctx.beginPath(); floorEllipse(ctx, x, y, R); ctx.stroke();
      ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = '#fff8e8'; ctx.globalAlpha = (0.6 + 0.4 * k) * a;
      for (let i = 0; i < 4; i++) { // four ticks on the rim sliding in towards the point of impact
        const q = (i * Math.PI) / 2 + d.t * 0.8, c = Math.cos(q), sn = Math.sin(q), r0 = R * (1 - 0.06), r1 = R * (0.86 - 0.5 * k * k);
        ctx.beginPath(); ctx.moveTo(x + c * r0, y + sn * r0 * ISO); ctx.lineTo(x + c * r1, y + sn * r1 * ISO); ctx.stroke();
      }
    });
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    drawMeteorFall(ctx, d, 'ground');
    return true;
  },
  blast(x, y, r, el, fx, o) { meteorImpact(x, y, r, el, o); return true; },
};
const meteorRain = {
  rainDraw(ctx, rn, f, x, y) {
    const E = rn.E, [px, py] = P(x, y, f.z);
    meteorRock(ctx, px, py, Math.PI / 2 + 0.12, 0.62, E, rn.t + f.x, 80); // (rain falls straight down the screen)
    ctx.globalCompositeOperation = 'source-over';
    const [gx, gy] = P(f.x, f.y), k = 1 - f.z / 300; // its shadow growing as it falls
    ctx.globalAlpha = 0.1 + 0.3 * k; ctx.fillStyle = '#0a0604'; ctx.beginPath(); ctx.ellipse(gx, gy, 6 + 12 * k, (6 + 12 * k) * ISO, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    if (Math.random() < 0.25) spawn({ type: 'ember', x, y, z: f.z, vz: 30, life: 0.3, size: 1, ramp: EMBER, add: true });
    return true;
  },
  blast(x, y, r, el, fx, o) {
    addFx(new FireBlast(x, y, r, { pal: FIREBALL }));
    droplets(x, y, 10, 6, 2.2);
    if (Math.random() < 0.5) addFx(new Crust(x, y, r * 0.6, 2.4), 'ground');
    boom(r, o);
    return true;
  },
};

// ---------------------------------------------------------------- E5 implode -> nova
// In: motes spiral in on staggered, tapered comet paths onto a gathering core (a lensing dark heart for the void, a
// swelling ember for the sun) with a tilted accretion arc; out: a pop grown from nothing, a star, a ring and sparks.
class Implode {
  constructor(x, y, r, pal) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.75, add: false, pal, R: r * R2PX, popT: 0.15, dark: pal === VOIDPAL, tilt: rand(-0.5, 0.5) });
    const tw = Math.random() < 0.5 ? -1 : 1;
    this.motes = Array.from({ length: fxN(20) }, () => ({ a: rand(TAU), d: rand(0.8, 1.7), z: rand(-14, 34), w: rand(1, 2.6), tw: tw * rand(0.9, 2), dl: rand(0, 0.06), c: Math.random() < 0.6 ? 1 : 2 }));
  }
  update(dt) {
    this.t += dt;
    if (!this.popped && this.t >= this.popT) {
      this.popped = true;
      for (let i = 0; i < fxN(26); i++) {
        const a = rand(TAU), s = rand(3, 8) * (0.6 + this.r * 0.25);
        spawn({ type: 'spark', x: this.x, y: this.y, z: 20, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-40, 120), g: 120, drag: 2, life: rand(0.3, 0.6), size: rand(1, 2), ramp: [this.pal[0], this.pal[1], this.pal[2]], add: true });
      }
      flash(0.08);
    }
    light(this.x, this.y, this.popped ? (4 + this.r * 3) * Math.max(0, 1 - (this.t - this.popT) * 2) : 2, this.popped ? 1.6 : 0.6, 20, this.pal[2]);
    return this.t < this.dur;
  }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), z = 20, R = this.R, cy = y - z;
    if (this.t < this.popT) {
      const k = this.t / this.popT, e = easeOut3(k);
      if (this.dark && this.r >= 1.4) lens(ctx, x, cy, R * 0.45 * (0.4 + 0.6 * e), 0.3 + 0.2 * e, 5); // the void bends the room inward
      ctx.globalCompositeOperation = 'source-over'; // the gathering core's dark halo (soft, not a disc)
      glow(ctx, x, cy, R * (0.5 - 0.25 * e), this.dark ? '#06020a' : '#2a0c04', 0.75 * Math.min(1, k * 3));
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      const pos = (m, kk) => { const d = R * m.d * (1 - kk), a = m.a + m.tw * kk * 1.4; return [x + Math.cos(a) * d, cy + Math.sin(a) * d * 0.55 - m.z * (1 - kk)]; };
      for (const m of this.motes) { // comet motes: thick at the head (nearest the core), thin tail, each on its own clock
        const kk = clamp((this.t - m.dl) / (this.popT - m.dl), 0, 1);
        if (kk <= 0) continue;
        const h = easeOut3(kk), tl = Math.max(0, h - 0.22), [hx, hy] = pos(m, h), [mx, my] = pos(m, (h + tl) / 2), [tx, ty] = pos(m, tl);
        ctx.strokeStyle = this.pal[m.c]; ctx.globalAlpha = 0.9 * Math.min(1, kk * 3);
        ctx.lineWidth = m.w * 0.5; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(mx, my); ctx.stroke();
        ctx.lineWidth = m.w; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(hx, hy); ctx.stroke();
      }
      const cr = 3 + 7 * e; // the accretion arc: a tilted, broken ellipse round the core
      ctx.strokeStyle = this.pal[2]; ctx.globalAlpha = 0.85 * e; ctx.lineWidth = 1.5 + e;
      ctx.beginPath(); ctx.ellipse(x, cy, cr * 2.2, cr * 0.7, this.tilt, this.t * 9, this.t * 9 + 3.6); ctx.stroke();
      if (this.dark) { ctx.globalCompositeOperation = 'source-over'; glow(ctx, x, cy, cr * 1.6, '#020004', 0.95); ctx.globalCompositeOperation = 'lighter'; hot(ctx, x + cr * 0.6, cy - cr * 0.2, 2.5, this.pal[1], 0.8 * e); }
      else hot(ctx, x, cy, cr * 1.5, this.pal[1], 0.5 + 0.4 * e);
    } else { // out: a pop grown from nothing, a ring, a star
      const k = (this.t - this.popT) / (this.dur - this.popT), g = k < 0.15 ? k / 0.15 : 1, f = 1 - k;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x, cy, R * 1.0 * g, this.pal[2], 0.55 * f * f);
      hot(ctx, x, cy, R * 0.2 * g * (1 - k * 0.6), this.pal[1], 0.8 * f);
      star(ctx, x, cy, R * 1.1 * g * (1 - k * 0.5), this.pal[2], 0.7 * f, 0.2);
      ring(ctx, x, y, R * (0.2 + 0.8 * easeOut3(k)), this.pal[2], 0.9 * f * f);
      ring(ctx, x, y, R * (0.15 + 0.75 * easeOut3(k)), this.pal[1], 0.5 * f * f);
      floorGlow(ctx, x, y, R * 1.1, this.pal[2], 0.3 * f);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t > this.popT && this.t < this.popT + 0.05) { const [x, y] = P(this.x, this.y, 20); hot(ctx, x, y, this.R * 0.14, '#ffffff', 1 - (this.t - this.popT) / 0.05); ctx.globalAlpha = 1; } }
}
const VOIDPAL = ['#ffffff', '#f0d0ff', '#c060ff', '#5a10c0'];
const SUNPAL = ['#ffffff', '#fff0a0', '#ff9a28', '#c03008'];
export function implode(x, y, r, pal = VOIDPAL) { addFx(new Implode(x, y, r, pal)); if (r >= 2) shockwave(x, y, r, { delay: 0.16, k: 0.07 }); }

// ---------------------------------------------------------------- E6 fireworks
// A shell bursts high (z 90+): for a quarter second its stars are radial streaks from the heart, then heads with drooping
// tails, white -> colour -> dim, crackling out. Stars move on drag and gravity in screen px (a sphere seen from afar).
const SHELLS = [['#ffffff', '#ffd0dc', '#ff4060'], ['#ffffff', '#d0f0ff', '#40b0ff'], ['#ffffff', '#fff2b0', '#ffc020'], ['#ffffff', '#d8ffd8', '#40e060'], ['#ffffff', '#f0d8ff', '#b050ff'], ['#ffffff', '#ffe0c0', '#ff8020']];
const SH_DRAG = 3.2, SH_G = 38;
function glitterUpd(p) { if (Math.random() < 0.06) p.seed = rand(TAU); }
class Shell {
  constructor(x, y, z, s, pal) {
    Object.assign(this, { x, y, z, s, pal, t: 0, dur: 2, add: true, dim: mixHex(pal[2], '#000000', 0.45) });
    const n = fxN(Math.min(48, Math.round(38 * s))), S = 250 * s;
    this.st = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.05, 0.05), pr = Math.sqrt(1 - Math.random() ** 2) * rand(0.92, 1.06);
      return { vx: Math.cos(a) * S * pr, vy: Math.sin(a) * S * pr, die: rand(1.3, 1.85), seed: rand(TAU) };
    });
  }
  at(s, t) { const e = (1 - Math.exp(-SH_DRAG * t)) / SH_DRAG; return [s.vx * e, s.vy * e + SH_G * t * t]; }
  update(dt) {
    this.t += dt;
    if (this.t < 0.5) light(this.x, this.y, 4.5, 1.3 * (1 - this.t / 0.5), this.z, this.pal[2]);
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [cx, cy] = P(this.x, this.y, this.z), [gx, gy] = P(this.x, this.y);
    if (t < 0.5) { // the lift charge's trail: from the ground up to the burst, bright at the top, fading
      const f = 1 - t / 0.5;
      ctx.strokeStyle = '#ffc070';
      for (let i = 0; i < 4; i++) { ctx.globalAlpha = 0.45 * f * ((i + 1) / 4); ctx.lineWidth = 0.6 + i * 0.4; ctx.beginPath(); ctx.moveTo(gx, lerp(gy, cy, i / 4)); ctx.lineTo(gx, lerp(gy, cy, (i + 1) / 4)); ctx.stroke(); }
    }
    if (t < 0.15) glow(ctx, cx, cy, 46 * this.s * (0.6 + t * 3), this.pal[2], 0.45 * (1 - t / 0.15)); // the bloom
    if (t < 0.035) hot(ctx, cx, cy, 9, '#ffffff', 1);
    ctx.lineCap = 'round';
    const streak = t < 0.25, col = t < 0.07 ? this.pal[1] : t < 1 ? this.pal[2] : this.dim;
    ctx.strokeStyle = col;
    for (let pass = 0; pass < 2; pass++) { // tails: a faint long one, then a short bright one at the head
      ctx.globalAlpha = (pass ? 0.95 : 0.4) * Math.min(1, 2.2 - t);
      ctx.lineWidth = pass ? 1.6 : 1;
      ctx.beginPath();
      for (const s of this.st) {
        if (t > s.die) continue;
        const [hx, hy] = this.at(s, t), back = streak ? (pass ? t * 0.45 : t * 0.08) : Math.max(0, t - (pass ? 0.06 : 0.22)), [bx, by] = this.at(s, back);
        if (!streak && !pass) { const [mx, my] = this.at(s, (t + back) / 2); ctx.moveTo(cx + bx, cy + by); ctx.lineTo(cx + mx, cy + my); ctx.lineTo(cx + hx, cy + hy); } else { ctx.moveTo(cx + bx, cy + by); ctx.lineTo(cx + hx, cy + hy); }
      }
      ctx.stroke();
    }
    for (const s of this.st) { // the heads: white first, the colour, then crackling out
      if (t > s.die) continue;
      const late = t > s.die - 0.45;
      if (late && Math.sin(t * 47 + s.seed * 9) < 0.1) continue;
      const [hx, hy] = this.at(s, t);
      hot(ctx, cx + hx, cy + hy, late && Math.random() < 0.15 ? 5 : 2.6, t < 0.06 || (late && Math.random() < 0.3) ? '#ffffff' : this.pal[1], late ? 0.9 : 1);
    }
    ctx.globalAlpha = 1;
  }
}
function fireworkShell(x, y, z, s = 1) {
  const pal = SHELLS[randi(0, SHELLS.length - 1)];
  addFx(new Shell(x, y, z, s, pal));
  for (let i = 0; i < fxN(Math.round(12 * s)); i++) { // crackling glitter left hanging and drifting down
    const a = rand(TAU), sp = rand(0.6, 2.4) * s;
    spawn({ type: 'ember', x, y, z: z + rand(-25, 15), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(-30, 10), g: 30, drag: 2.5, life: rand(1.2, 2), size: rand(0.8, 1.2), ramp: ['#ffffff', '#fff4d0', pal[1]], add: true, seed: rand(TAU), fl: 70, upd: glitterUpd, free: true });
  }
}
export function fireworks(x, y, r, o = {}) {
  const n = r >= 1.4 ? 3 : r >= 0.9 ? 2 : 1;
  for (let i = 0; i < n; i++) fireworkShell(x + (i ? rand(-0.7, 0.7) * r : 0), y + (i ? rand(-0.7, 0.7) * r : 0), rand(95, 130) + i * 12, 0.8 + r * 0.25);
  for (let i = 0; i < fxN(8); i++) { const a = rand(TAU), s = rand(1, 3) * r; spawn({ type: 'spark', x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(20, 90), g: 300, drag: 2, life: rand(0.2, 0.4), size: 1.2, ramp: SPARK, add: true }); }
  boom(r * 0.6, o, 'explode');
}

// ---------------------------------------------------------------- E7 ground slam
/** a straight-legged crack from (x, y) px heading a: straight legs turning sharply at each joint (flat point list) */
function crackLegs(x, y, a, len, legs) {
  const out = [x, y];
  let side = Math.random() < 0.5 ? -1 : 1;
  for (let i = 0; i < legs; i++) {
    if (i) { a += side * rand(0.3, 0.75); side = -side; } // zig, then zag back
    const l = (len / legs) * rand(0.6, 1.4);
    x += Math.cos(a) * l; y += Math.sin(a) * l * ISO; out.push(x, y);
  }
  return out;
}
/** a slam's mark: a dent of broken, tilted floor slabs at the centre and angular cracks racing out to r tiles in a few
 *  frames (straight legs, branches forking off the joints, tapered dark seams with a lit near lip); clipped to the floor */
class Cracks {
  constructor(x, y, r, life = 4) {
    Object.assign(this, { x, y, r, life, t: 0, add: false });
    const [cx, cy] = P(x, y), R = r * R2PX, nc = 6 + Math.round(r * 2.4), w = clamp(2.6 + r * 0.6, 3, 4.6);
    this.path = new Path2D(); this.lip = new Path2D(); this.lit = new Path2D(); this.shade = new Path2D();
    const seam = (pts, w0, w1) => { taperPath(this.path, pts, w0, w1); taperPath(this.lip, pts.map((v, j) => (j % 2 ? v + 1.3 : v + 0.4)), w0 * 0.35, 0.2); };
    const o = rand(TAU), K = 7, r0 = R * 0.07, r1 = R * rand(0.26, 0.32);
    for (let i = 0; i < K; i++) { // the slabs round the dent, alternately tipped towards and away from the light
      const a0 = o + (i / K) * TAU + 0.04, a1 = o + ((i + 1) / K) * TAU - 0.04, rr = r1 * rand(0.8, 1.15), pth = i % 2 ? this.lit : this.shade;
      pth.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0 * ISO); pth.lineTo(cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr * ISO);
      pth.lineTo(cx + Math.cos((a0 + a1) / 2) * rr * 1.08, cy + Math.sin((a0 + a1) / 2) * rr * 1.08 * ISO); pth.lineTo(cx + Math.cos(a1) * rr, cy + Math.sin(a1) * rr * ISO);
      pth.lineTo(cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0 * ISO); pth.closePath();
      seam([cx + Math.cos(a0 - 0.04) * r0, cy + Math.sin(a0 - 0.04) * r0 * ISO, cx + Math.cos(a0 - 0.04) * rr, cy + Math.sin(a0 - 0.04) * rr * ISO], w * 0.8, w * 0.6);
    }
    for (let i = 0; i < nc; i++) { // the cracks, long and short, from the slabs' rim
      const a = (i / nc) * TAU + rand(-0.3, 0.3), d = R * (i % 3 === 2 ? rand(0.3, 0.5) : rand(0.6, 0.97)) - r1, legs = randi(3, 5);
      const pts = crackLegs(cx + Math.cos(a) * r1 * 0.95, cy + Math.sin(a) * r1 * 0.95 * ISO, a, d, legs);
      seam(pts, w, 0.6);
      for (let j = 1; j < legs - 1; j++) if (Math.random() < 0.45) { // branches forking off the joints at 30-60 degrees
        const bx = pts[j * 2], by = pts[j * 2 + 1], b = a + (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 1);
        seam(crackLegs(bx, by, b, d * rand(0.18, 0.35), 2), w * 0.5, 0.4);
      }
    }
    this.cx = cx; this.cy = cy; this.R = R;
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(ctx) {
    const k = this.t / this.life, grow = easeOut3(Math.min(1, this.t / 0.14)), fade = Math.min(1, (1 - k) * 3);
    onFloor(ctx, this.x, this.y, this.r + 0.3, () => {
      ctx.globalCompositeOperation = 'source-over';
      floorGlow(ctx, this.cx, this.cy, this.R * 0.36, '#0a0604', 0.55 * fade); // the dent
      ctx.globalAlpha = 0.3 * fade; ctx.fillStyle = '#000000'; ctx.fill(this.shade);
      ctx.globalAlpha = 0.16 * fade; ctx.fillStyle = '#fff0dc'; ctx.fill(this.lit);
      ctx.beginPath(); ctx.ellipse(this.cx, this.cy, this.R * 1.08 * grow + 2, (this.R * 1.08 * grow + 2) * ISO, 0, 0, TAU); ctx.clip();
      ctx.globalAlpha = 0.92 * fade; ctx.fillStyle = '#0a0604'; ctx.fill(this.path);
      ctx.globalAlpha = 0.45 * fade; ctx.fillStyle = '#f0e0c8'; ctx.fill(this.lip);
    });
    ctx.globalAlpha = 1;
  }
}
/** a ground slam out to r tiles over `dur` s: radial cracks, rock chunks on parabolas with shadows, low dust where it breaks */
export function groundSlam(x, y, r, o = {}) {
  const dur = o.dur || 0.45;
  for (let i = 0; i < fxN(Math.min(14, 5 + r * 3)); i++) { // low dust kicked up along the cracks (no ring)
    const a = rand(TAU), d = r * rand(0.05, 0.3), s = r * rand(1.2, 2.4);
    spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(0, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(10, 26), drag: 3, life: rand(0.8, 1.4),
      size: 7 + r * 1.5, size1: 16 + r * 4, ramp: o.dust || DUST, alpha: 0.55, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.7 });
  }
  addFx(new Debris(x, y, Math.min(18, 8 + r * 4), 1 + r * 0.8, { size: 1.35 + r * 0.15 }));
  addFx(new Cracks(x, y, r * 0.95, 3.8), 'ground');
  if (r >= 2) addFx(new Shock(x, y, r, { dur, k: 0.06, edge: false }), 'ground');
  light(x, y, 2 + r, 0.6);
  if (o.boom !== false) boom(r, o, 'thud');
}

// ---------------------------------------------------------------- F1 fire wall of tongues
function tongueAt(x, y, h, pal = TONGUE, z = 0) {
  spawn({ type: 'tongue', x: x + rand(-0.12, 0.12), y: y + rand(-0.12, 0.12), z, vz: rand(16, 40), life: rand(0.3, 0.55), size: h * rand(0.75, 1.1), size1: h * 0.35, ramp: pal, add: true, v: randi(0, 2), seed: rand(TAU) });
}
function wallTick(ar, dt) {
  const w = ar.wall || { born: 0, env: 1 }, age = ar.t - (w.born || 0);
  if (age < 0) return true;
  const grow = Math.min(1, age / 0.18) * Math.min(1, (ar.dur - ar.t) * 1.8), h = 7 * w.env * grow;
  if (Math.random() < dt * 22 * grow) tongueAt(ar.x, ar.y, h + 2, palOf(ar.el));
  if (Math.random() < dt * 4 * grow) spawn({ type: 'ember', x: ar.x + rand(-0.2, 0.2), y: ar.y + rand(-0.2, 0.2), z: 20 * w.env, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(30, 60), rise: 40, life: rand(0.6, 1.2), size: 0.9, ramp: EMBER, add: true, seed: rand(TAU), upd: emberUpd });
  if (w.mid && Math.random() < dt * 2) spawn({ type: 'puff', x: ar.x, y: ar.y, z: 34 * w.env, vz: rand(14, 28), life: rand(1, 1.6), size: 6, size1: 18, ramp: SMOKE, alpha: 0.28, v: randi(0, 3), rot: rand(TAU) });
  light(ar.x, ar.y, 1.8, 0.55 * grow, 20, '#ff8020');
  return true;
}
function wallDraw(ctx, ar) {
  const w = ar.wall || { born: 0, env: 1, ph: 0 }, age = ar.t - (w.born || 0);
  if (age < 0) return true;
  const grow = easeOut(Math.min(1, age / 0.2)) * Math.min(1, (ar.dur - ar.t) * 1.8), [x, y] = P(ar.x, ar.y), pal = palOf(ar.el);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * grow; ctx.fillStyle = '#140a06'; // ash and char under the flames
  ctx.beginPath(); ctx.ellipse(x, y, 17, 8, 0, 0, TAU); ctx.fill();
  if (w.mid && w.box && ar.t < ar.dur - 0.3) shimmer(ctx, w.box[0], w.box[1], w.box[2], w.box[3], 1.6, ar.t, 0.5);
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, x, y, 34, pal[3], 0.6 * grow);
  hot(ctx, x, y - 4, 12, pal[1], 0.5 * grow);
  for (let i = 0; i < 5; i++) { // out-of-phase tongues: long and short tips taking turns over a steady base, overlapping the next segment's
    const ph = ar.t * (6.5 + i * 1.3) + (w.ph || 0) + i * 1.9, h = (26 + 15 * Math.sin(ph) + 8 * Math.sin(ph * 2.3)) * w.env * grow * (i === 2 ? 1.2 : i % 4 === 0 ? 0.75 : 1), ox = (i - 2) * 8 + Math.sin(ph * 0.7) * 2, oy = (i % 2) * 3 - 1.5;
    if (h <= 2) continue;
    ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[3 - (i % 2)], i % 3), x + ox - h * 0.3, y + oy - h + 4, h * 0.6, h);
    ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[1], (i + 1) % 3), x + ox - h * 0.15, y + oy - h * 0.62 + 3, h * 0.3, h * 0.62);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const fireWall = {
  wall(p, segs, info) {
    const n = segs.length, mid = (n - 1) / 2;
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    segs.forEach((s, i) => {
      const d = info.ring ? 0 : Math.abs(i - mid) / Math.max(1, mid);
      s.wall = { born: d * 0.32, env: info.ring ? 0.9 : 1.05 - 0.45 * d * d, ph: rand(TAU), mid: Math.abs(i - mid) < 0.6 };
      const [x, y] = P(s.x, s.y); bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y);
    });
    const m = segs[Math.round(mid)];
    if (m) { m.wall.mid = true; m.wall.box = [bx0 - 20, by0 - 70, bx1 - bx0 + 40, by1 - by0 + 76]; }
    sfx('fire', 0.8);
  },
  areaTick: wallTick,
  areaDraw: wallDraw,
};

// ---------------------------------------------------------------- F2 fire tornado
// A funnel silhouette: a ~12 px white-yellow foot widening ~3.5x to the top; flame ribbons spiral round it (the far side
// drawn behind the column, dim, the near side over it, bright, thick where they face us and thin where they wrap round),
// flame tongues riding the near ribbons, a dark smoke crown rolling over the rim, a ring of dust and stones whirling at
// its foot; the column sways and leans away from where it travels.
const NADO_DARK = ['#2c201a', '#3a2e27', '#4c4038', '#5e5249'], NADO_SMOKE = ['#3a2e28', '#463a33', '#54483f', '#5e5249'];
function nadoTick(ar, dt) {
  const r = ar.r, pal = palOf(ar.el);
  if (Math.random() < dt * 10) { // embers flung off the funnel
    const a = rand(TAU), h = rand(20, 90), rr = (0.15 + h / 130) * r;
    spawn({ type: 'ember', x: ar.x + Math.cos(a) * rr, y: ar.y + Math.sin(a) * rr, z: h, vx: -Math.sin(a) * 3 + Math.cos(a), vy: Math.cos(a) * 3 + Math.sin(a), vz: rand(10, 40), drag: 1.2, life: rand(0.5, 1), size: rand(0.8, 1.3), ramp: pal.slice(1), add: true, seed: rand(TAU) });
  }
  if (Math.random() < dt * 3) spawn({ type: 'puff', x: ar.x + rand(-0.3, 0.3), y: ar.y + rand(-0.3, 0.3), z: 112 + ar.r * 18, vz: rand(10, 22), vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), life: rand(1.2, 2), size: 10, size1: 22, ramp: NADO_SMOKE, alpha: 0.45, v: randi(0, 3), rot: rand(TAU), free: true });
  light(ar.x, ar.y, r * 2.4, 0.9, 40); light(ar.x, ar.y, r * 1.6, 0.8, 100); light(ar.x, ar.y, r * 1.2, 0.5, 8, pal[3]);
  return true;
}
function nadoDraw(ctx, ar) {
  const t = ar.t, grow = easeOut3(Math.min(1, t / 0.35)), k = Math.min(1, t * 5) * Math.min(1, (ar.dur - t) * 1.6), [X, Y] = P(ar.x, ar.y), R = ar.r * R2PX, pal = palOf(ar.el);
  if (k <= 0) return true;
  const ph = ar._ph ?? (ar._ph = rand(TAU)), H = (100 + ar.r * 22) * (0.2 + 0.8 * grow), rf = 6, rt = clamp(R * 0.72, 24, 44), Yf = Y - 3;
  const svx = (ar.vx - ar.vy) * 32, svl = Math.hypot(svx, (ar.vx + ar.vy) * 16) || 1, lean = (-svx / svl) * 12;
  const rad = (f) => (rf + (rt - rf) * Math.pow(f, 1.5)) * (0.55 + 0.45 * grow) * (1 + 0.06 * Math.sin(t * 9 + f * 7));
  const cxAt = (f) => X + (Math.sin(t * 2.3 + f * 2.8 + ph) * 7 + lean) * f * f, cyAt = (f) => Yf - H * f;
  const spin = t * 7.5 + ph, ribs = 3;
  const rib = (b, f) => spin * (1.25 - f * 0.5) + f * 9 + (b * TAU) / ribs; // a ribbon's angle at height f (the foot spins fastest)
  const at = (b, f) => { const th = rib(b, f), rr = rad(f); return [cxAt(f) + Math.cos(th) * rr, cyAt(f) + Math.sin(th) * rr * 0.34, Math.sin(th)]; };
  const ribbons = (front) => { // flame ribbons wrapping the funnel: thick facing us, thin where they turn away, cooling up the column
    ctx.lineCap = 'round';
    for (let b = 0; b < ribs; b++) for (let i = 0; i < 16; i++) {
      const f0 = (i / 16) * 0.92 + 0.03, f1 = f0 + 0.92 / 16, [x0, y0, s0] = at(b, f0), [x1, y1, s1] = at(b, f1), sm = (s0 + s1) / 2;
      if (front !== sm > 0) continue;
      const face = Math.sqrt(Math.abs(sm)), fm = (f0 + f1) / 2;
      ctx.strokeStyle = pal[fm < 0.18 ? 1 : fm < 0.45 ? 2 : fm < 0.7 ? 3 : 4];
      ctx.globalAlpha = k * (front ? 0.9 : 0.4) * (1 - fm * 0.55);
      ctx.lineWidth = Math.max(1, Math.round((front ? 1.2 + 4 * face : 1 + 2 * face) * (0.5 + rad(fm) / rt * 0.7) * (0.7 + 0.45 * Math.abs(noise2(fm * 6 - t * 5, b * 3.1)))));
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  };
  const crown = (front) => { // the smoke crown rolling over the rim
    ctx.globalCompositeOperation = 'source-over';
    for (let j = 0; j < 8; j++) {
      const th = t * 1.6 + (j / 8) * TAU + ph, sn = Math.sin(th);
      if (front !== sn > 0) continue;
      const px = cxAt(1) + Math.cos(th) * rt * 0.95, py = cyAt(1) + sn * rt * 0.34 - 4 - 3 * Math.cos(th * 2 + t);
      lumpAt(ctx, puffSprite(NADO_DARK[1 + (j % 3)], j % 4), px, py, rt * (0.42 + 0.08 * (j % 3)), 0.9 * k * grow);
    }
  };
  const debris = (front) => { // stones and dust whirling round the foot
    for (let j = 0; j < 9; j++) {
      const th = t * (6 + (j % 3)) + (j / 9) * TAU + ph, sn = Math.sin(th);
      if (front !== sn > 0) continue;
      const rr = R * (0.48 + 0.14 * ((j * 7) % 3)), px = X + Math.cos(th) * rr, py = Y + sn * rr * ISO - 2 - 7 * Math.abs(Math.sin(th * 1.5 + j)), q = 1.6 + (j % 3) * 0.7;
      ctx.globalCompositeOperation = 'source-over';
      if (j % 3 === 0) { lumpAt(ctx, puffSprite(DUST[j % 4], j % 4), px, py, 7, 0.4 * k); continue; }
      ctx.globalAlpha = 0.95 * k; ctx.fillStyle = '#1e1510';
      ctx.beginPath(); ctx.moveTo(px - q * 1.3, py); ctx.lineTo(px - q * 0.2, py - q); ctx.lineTo(px + q * 1.2, py - q * 0.3); ctx.lineTo(px + q * 0.4, py + q * 0.8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6a5a4a'; ctx.fillRect(Math.round(px - q * 0.5), Math.round(py - q * 0.7), Math.max(1, Math.round(q * 0.8)), 1);
    }
  };
  onFloor(ctx, ar.x, ar.y, ar.r + 0.3, () => { // char under its foot and the floor lit
    ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, X, Y, R * 0.95, '#140a06', 0.6 * k);
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, X, Y, R * 0.75, pal[3], 0.4 * k);
  });
  if (ar.r >= 0.8) shimmer(ctx, X - rt * 1.4, Yf - H - 16, rt * 2.8, H + 18, 1.6, t, 0.35 * k);
  debris(false);
  crown(false);
  ctx.globalCompositeOperation = 'lighter'; ribbons(false);
  // the column: a dark funnel silhouette (it reads on snow and sand), the fire inside it glowing through the lower part
  const N = 14, edge = (f, side) => cxAt(f) + side * rad(f);
  const shape = (w) => { ctx.beginPath(); for (let i = 0; i <= N; i++) ctx.lineTo(cxAt(i / N) - (rad(i / N) * w), cyAt(i / N)); for (let i = N; i >= 0; i--) ctx.lineTo(cxAt(i / N) + rad(i / N) * w, cyAt(i / N)); ctx.closePath(); };
  let g = ctx.createLinearGradient(0, Yf, 0, Yf - H);
  g.addColorStop(0, 'rgba(70,20,6,0.25)'); g.addColorStop(0.35, 'rgba(60,18,8,0.6)'); g.addColorStop(0.7, 'rgba(40,26,20,0.82)'); g.addColorStop(1, 'rgba(46,36,30,0.9)');
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = k; ctx.fillStyle = g; shape(1); ctx.fill();
  g = ctx.createLinearGradient(0, Yf, 0, Yf - H);
  g.addColorStop(0, pal[2]); g.addColorStop(0.2, pal[2]); g.addColorStop(0.5, pal[4]); g.addColorStop(0.85, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 * k; ctx.fillStyle = g; shape(0.62); ctx.fill();
  ctx.lineJoin = 'round'; // its flanks lit by the fire inside, fading up the funnel
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const f0 = i / N, f1 = (i + 1) / N;
    ctx.strokeStyle = pal[i < 3 ? 2 : 3]; ctx.globalAlpha = 0.6 * k * (1 - i / 9); ctx.lineWidth = Math.max(1, Math.round(2.5 - i * 0.2));
    ctx.beginPath(); ctx.moveTo(edge(f0, side), cyAt(f0)); ctx.lineTo(edge(f1, side), cyAt(f1)); ctx.stroke();
  }
  ribbons(true);
  for (let b = 0; b < ribs; b++) for (let i = 1; i < 13; i++) { // flame tongues riding the near ribbons, leaning with the spin
    const f = i / 15, [px, py, sn] = at(b, f);
    if (sn < 0.2) continue;
    const L = (8 + 7 * (1 - f)) * (0.65 + 0.35 * Math.sin(t * 17 + i * 1.7 + b * 2)) * (0.6 + 0.4 * grow), T = ctx.getTransform();
    ctx.globalAlpha = 0.85 * k * (1 - f * 0.6);
    ctx.translate(px, py); ctx.rotate(0.45 + 0.25 * sn);
    ctx.drawImage(tongueSprite(pal[f < 0.25 ? 1 : f < 0.5 ? 2 : 3], (i + b) % 3), -L * 0.45, -L, L * 0.9, L);
    ctx.setTransform(T);
  }
  hot(ctx, X, Yf - 4, 4.5, pal[0], 0.7 * k); glow(ctx, X, Yf - 6, 10, pal[2], 0.38 * k); // the white-yellow foot, small (its targets stay in view)
  crown(true);
  debris(true);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const firenado = { areaTick: nadoTick, areaDraw: nadoDraw };

// ---------------------------------------------------------------- F3 the Wyrmflame Serpent
// The projectile itself weaves on a wide S (34 px either side on screen, ~1.5-2 tiles from crest to crest); its body follows
// the head's own path: a thick tapered tube of fire on a heat ramp (white-yellow at the neck, red, smoke at the tail), a
// dark dorsal ridge whose every plate streams a flame tongue back, a horned dragon head in profile with open fanged jaws
// and fire in its throat; a wake of scorch and low flame patches.
const SERP_A = 34, SERP_L = 150, SERP_SEG = 4.6, SERP_N = 36, SERP_IN = 50;
const serpLat = (dd, wph) => SERP_A * Math.sin((TAU * dd) / SERP_L + wph) * Math.min(1, dd / SERP_IN);
const tileOf = (ox, oy) => [(ox / 32 + oy / 16) / 2, (oy / 16 - ox / 32) / 2]; // screen px offset -> tiles
const RAMPS = new Map();
function serpRamp(pal) { // the body's heat ramp, neck to tail: lit (dorsal) and shaded (belly) tones
  let r = RAMPS.get(pal);
  if (r) return r;
  const keys = [mixHex(pal[1], pal[2], 0.6), pal[3], pal[4], pal[5], '#3a2c26', '#2a221e'], N = 24;
  const top = Array.from({ length: N }, (_, i) => { const u = (i / (N - 1)) * (keys.length - 1), j = Math.min(keys.length - 2, Math.floor(u)); return mixHex(keys[j], keys[j + 1], u - j); });
  r = { top, belly: top.map((c, i) => mixHex(c, '#1a0502', 0.55 + 0.2 * (i / N))) };
  RAMPS.set(pal, r);
  return r;
}
class Wake { // scorch and low flame patches where the serpent passed
  constructor(pal) { Object.assign(this, { list: [], pal, add: false, idle: 0, open: true }); }
  push(x, y) { this.list.push({ x, y, t: 0, life: rand(1.3, 1.8), ph: rand(TAU), h: rand(0.8, 1.2), v: randi(0, 2) }); scorch(x, y, 0.34, 0.7, 5); }
  update(dt) {
    this.idle += dt;
    if (this.idle > 0.25) this.open = false;
    for (const w of this.list) w.t += dt;
    this.list = this.list.filter((w) => w.t < w.life);
    return this.open || this.list.length > 0;
  }
  draw(ctx) {
    const pal = this.pal;
    ctx.globalCompositeOperation = 'lighter';
    for (const w of this.list) { const [x, y] = P(w.x, w.y), k = w.t / w.life; floorGlow(ctx, x, y, 15, pal[3], 0.5 * Math.min(1, w.t * 8) * (1 - k)); }
    for (const w of this.list) { // three short, wide licks side by side, guttering out
      const k = w.t / w.life, env = Math.min(1, w.t * 8) * (1 - k) ** 0.8, [x, y] = P(w.x, w.y);
      for (let j = 0; j < 3; j++) {
        const h = (5 + 5 * w.h * (j === 1 ? 1.2 : 0.8)) * env * (0.7 + 0.3 * Math.sin(w.t * (11 + j * 3) + w.ph + j * 2)), ww = h * 0.9 + 3, ox = (j - 1) * 6, oy = (j % 2) * 2 - 1;
        if (h < 1.5) continue;
        ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[j === 1 ? 2 : 3], (w.v + j) % 3), x + ox - ww / 2, y + oy - h + 1, ww, h);
        if (j === 1) { ctx.globalAlpha = 0.7; ctx.drawImage(tongueSprite(pal[1], w.v), x + ox - ww * 0.25, y + oy - h * 0.55 + 1, ww * 0.5, h * 0.55); }
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function serpentTick(pr, dt) {
  const pal = palOf(pr.el);
  if (!pr.wake) { pr.wph = Math.random() < 0.5 ? 0 : Math.PI; pr.wakeD = 0.2; pr.dmgT = 0.1; pr.wake = addFx(new Wake(pal), 'ground'); }
  // on the S, laid out on the screen (an S in tiles would be flattened or turned to a zigzag by the iso view): held to its
  // point on the path whatever else steered it this frame, its velocity the path's tangent; the forward speed is the
  // skill's, so its range is too
  const c = Math.cos(pr.ang), s = Math.sin(pr.ang), sx = (c - s) * 32, sy = (c + s) * 16, sl = Math.hypot(sx, sy), ux = sx / sl, uy = sy / sl;
  const V = pr.speed * sl, d = V * pr.t, w = (TAU * d) / SERP_L + pr.wph, ramp = Math.min(1, d / SERP_IN);
  const lat = SERP_A * Math.sin(w) * ramp, dl = SERP_A * ((TAU / SERP_L) * Math.cos(w) * ramp + (d < SERP_IN ? Math.sin(w) / SERP_IN : 0)) * V;
  const [ox, oy] = tileOf(ux * d - uy * lat, uy * d + ux * lat), [vx, vy] = tileOf(ux * V - uy * dl, uy * V + ux * dl);
  const mv = Math.hypot(pr.vx, pr.vy) * dt, nx = pr.sx + ox, ny = pr.sy + oy;
  if (!pr.world || !pr.world.map.solid(nx, ny)) { pr.x = nx; pr.y = ny; }
  pr.vx = vx; pr.vy = vy;
  pr.path = { ux, uy, V, d }; // the body is drawn along this same path behind the head
  const along = (dd) => { const l = serpLat(dd, pr.wph), [tx, ty] = tileOf(ux * dd - uy * l, uy * dd + ux * l); return [pr.sx + tx, pr.sy + ty]; };
  const body = SERP_N * SERP_SEG * (pr.size || 1);
  if (Math.random() < dt * 34) { // embers shed along the body, smoke off the tail
    const [ex, ey] = along(Math.max(0, d - rand(0, 0.7) * body));
    spawn({ type: 'ember', x: ex + rand(-0.1, 0.1), y: ey + rand(-0.1, 0.1), z: pr.z + rand(-2, 8), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(14, 40), rise: 30, life: rand(0.4, 0.9), size: rand(0.8, 1.3), ramp: pal.slice(1), add: true, seed: rand(TAU), upd: emberUpd });
  }
  if (d > body * 0.6 && Math.random() < dt * 16) {
    const [ex, ey] = along(Math.max(0, d - body * rand(0.75, 0.95)));
    spawn({ type: 'puff', x: ex, y: ey, z: pr.z + 2, vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: rand(10, 22), drag: 0.8, life: rand(0.7, 1.1), size: 4, size1: 11, ramp: SMOKE, alpha: 0.42, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1) });
  }
  const onF = pr.world && pr.world.map.isFloor(pr.x, pr.y);
  pr.wake.idle = 0;
  if ((pr.wakeD -= mv) <= 0 && onF) { pr.wakeD = 0.45; pr.wake.push(pr.x, pr.y); } // the wake's look: a patch every 0.45 tiles
  if ((pr.dmgT -= dt) <= 0 && onF && pr.src) { // the wake's bite (unchanged: a small burning patch every 0.25 s)
    pr.dmgT = 0.25;
    const w = new Area({ world: pr.world, src: pr.src, x: pr.x, y: pr.y, r: 0.6, dur: 1.6, tick: 0.5, dmg: pr.dmg.map((v) => v * 0.15), el: pr.el, fx: 'fire', o: { burn: pr.el === 'fire' } });
    w.serpentWake = true;
    pr.world.addHazard(w);
  }
  light(pr.x, pr.y, 2.6, 0.95, pr.z, pal[3]);
}
const SB = { P: new Float32Array(96) };
// the head in profile (u forward, v down; one unit = 24 px at size 1): the skull with its upper jaw, the lower jaw on its hinge
const HEAD_UP = [[-0.52, 0.06], [-0.46, -0.24], [-0.26, -0.44], [0.06, -0.5], [0.24, -0.46], [0.36, -0.36], [0.62, -0.3], [0.88, -0.22], [1.06, -0.1], [1.04, 0.03], [0.62, 0.06], [0.12, 0.1], [-0.18, 0.26], [-0.44, 0.26]];
const HEAD_LO = [[-0.06, 0.08], [0.9, 0.08], [0.94, 0.16], [0.6, 0.26], [0.2, 0.32], [-0.14, 0.26]];
const FANGS = [[0.94, 0.03, 0.88, 0.2, 0.82, 0.04], [0.56, 0.06, 0.5, 0.18, 0.45, 0.06]], LFANGS = [[0.8, 0.09, 0.74, -0.04, 0.69, 0.09], [0.4, 0.09, 0.35, -0.02, 0.3, 0.09]];
const HORNS = [[-0.2, -0.42, -0.62, -0.86, -1.12, -0.74, -0.42, -0.3], [-0.38, -0.2, -0.78, -0.36, -1.02, -0.22, -0.48, -0.08], [-0.28, 0.24, -0.66, 0.44, -0.86, 0.36, -0.46, 0.16]];
function serpentDraw(ctx, x, y, a, s, E, t, extra) {
  const pr = extra.pr, pal = palOf(pr ? pr.el : 'fire'), Q = pr && pr.path, p = SB.P, RMP = serpRamp(pal);
  let n = 0;
  if (Q) { // the body: points back along the head's own path (exactly on it, however fast the frames come)
    const [x0, y0] = P(pr.sx, pr.sy, pr.z), sk = SERP_SEG * (pr.size || 1);
    for (let i = 0; i < SERP_N; i++) {
      const dd = Q.d - i * sk;
      if (dd < 0) break;
      const lat = serpLat(dd, pr.wph);
      p[i * 2] = i ? x0 + Q.ux * dd - Q.uy * lat : x; p[i * 2 + 1] = i ? y0 + Q.uy * dd + Q.ux * lat : y; n++;
    }
  }
  const W = (f) => s * (2.2 + 7 * (1 - Math.pow(f, 1.3))), col = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(Math.pow(f, 1.35) * (arr.length - 1))))];
  const gz = pr ? pr.z : 20;
  ctx.globalCompositeOperation = 'source-over'; // its shadow on the floor under the head and neck
  floorGlow(ctx, x, y + gz, 22 * s, '#0a0402', 0.45);
  if (n >= 3) {
    const seg = (i, w, dy = 0) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1] + dy); ctx.lineTo(p[i * 2 + 2], p[i * 2 + 3] + dy); ctx.stroke(); };
    ctx.globalCompositeOperation = 'lighter'; // the heat round it, kept low
    for (let i = 1; i < n; i += 3) glow(ctx, p[i * 2], p[i * 2 + 1], W(i / n) * 2.4 + 4, pal[3], 0.22 * (1 - i / n));
    ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
    for (let i = n - 2; i >= 0; i -= 2) glow(ctx, p[i * 2], p[i * 2 + 1] + 3, W(i / n) * 1.7 + 3, '#140502', 0.3 * Math.min(1, (1 - i / n) * 3)); // a soft shadow under it (no outline)
    for (let i = n - 2; i >= 0; i--) { const f = i / (n - 1); ctx.strokeStyle = col(RMP.belly, f); ctx.globalAlpha = Math.min(1, (1 - f) * 3.5); seg(i, W(f) * 1.8); } // the shaded belly, then the lit back
    for (let i = n - 2; i >= 0; i--) { const f = i / (n - 1); ctx.strokeStyle = col(RMP.top, f); ctx.globalAlpha = Math.min(1, (1 - f) * 3.5); seg(i, W(f) * 0.9, -W(f) * 0.4); }
    for (let i = 1; i < n - 1; i++) { // its plates: a dark seam across the body between each two, a bright centre on each
      const f = i / (n - 1);
      if (f > 0.8) break;
      let tx = p[i * 2 + 2] - p[i * 2 - 2], ty = p[i * 2 + 3] - p[i * 2 - 1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const w = W(f), cx = p[i * 2], cy = p[i * 2 + 1] - w * 0.3;
      if (i % 2) {
        let nx = ty, ny = -tx; if (ny > 0) { nx = -nx; ny = -ny; } // (towards the lit back)
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#4a1006'; ctx.globalAlpha = 0.42 * (1 - f * 0.6); ctx.lineWidth = Math.max(1, Math.round(w * 0.24));
        ctx.beginPath(); ctx.moveTo(cx + nx * w * 0.85 + tx * 1.5, cy + ny * w * 0.85 + ty * 1.5); ctx.quadraticCurveTo(cx + nx * w * 0.2 - tx, cy + ny * w * 0.2 - ty, cx - nx * w * 0.35 + tx * 1.2, cy - ny * w * 0.35 + ty * 1.2); ctx.stroke();
      } else { ctx.globalCompositeOperation = 'lighter'; glow(ctx, cx, cy - w * 0.15, w * 1.1, f < 0.35 ? pal[1] : pal[2], 0.6 * (1 - f)); }
    }
    // the dorsal ridge: a dark plate every other point; flame tongues stream back off every plate and between them (~0.25 s
    // licks, each on its own clock), smaller ones off the belly: the silhouette is flame, not a tube
    for (let i = 1; i < n - 2; i++) {
      const f = i / (n - 1);
      if (f > 0.86) break;
      let tx = p[i * 2 + 2] - p[i * 2 - 2], ty = p[i * 2 + 3] - p[i * 2 - 1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; // towards the tail
      let nx = ty, ny = -tx; if (ny > 0 || (Math.abs(ny) < 0.2 && nx > 0)) { nx = -nx; ny = -ny; } // the side facing up the screen
      const w = W(f), plate = i % 2 === 0, bx = p[i * 2] + nx * w * 0.6, by = p[i * 2 + 1] + ny * w * 0.6 - w * 0.2;
      const hx = bx + nx * (2.5 + 2.5 * (1 - f)) * s + tx * 2.5 * s, hy = by + ny * (2.5 + 2.5 * (1 - f)) * s + ty * 2.5 * s;
      const T = ctx.getTransform(), lick = (ox, oy, L, dx, dy, c, v, al) => { if (L < 2) return; ctx.globalAlpha = al; ctx.translate(ox, oy); ctx.rotate(Math.atan2(dx, -dy)); ctx.drawImage(tongueSprite(c, v), -L * 0.45, -L, L * 0.9, L); ctx.setTransform(T); };
      const u = (t * 4 + i * 0.37) % 1, cyc = 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.25));
      if (plate) {
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.95; ctx.fillStyle = '#2a0a04';
        ctx.beginPath(); ctx.moveTo(bx - tx * w * 0.5, by - ty * w * 0.5); ctx.lineTo(hx, hy); ctx.lineTo(bx + tx * w * 0.55, by + ty * w * 0.55); ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      const L = s * (plate ? 14 + 10 * (1 - f) : 9 + 6 * (1 - f)) * cyc, c1 = col(RMP.top, f * 0.6 + (plate ? 0.02 : 0.1));
      lick(plate ? hx : bx, plate ? hy : by, L, tx * 0.8 + nx * 0.6, ty * 0.8 + ny * 0.6, c1, i % 3, 0.9 * (1 - f * 0.45));
      if (plate && f < 0.5) lick(hx, hy, L * 0.55, tx * 0.7 + nx * 0.7, ty * 0.7 + ny * 0.7, col(RMP.top, Math.max(0, f * 0.85 - 0.05)), (i + 1) % 3, 0.8);
      if (i % 3 === 1) { const u2 = (t * 4.6 + i * 0.61) % 1; lick(p[i * 2] - nx * w * 0.7, p[i * 2 + 1] - ny * w * 0.7, s * (5 + 3 * (1 - f)) * (0.4 + 0.6 * Math.sin(Math.PI * u2)), tx * 0.9 - nx * 0.4, ty * 0.9 - ny * 0.4, col(RMP.top, f * 0.85 + 0.25), (i + 2) % 3, 0.6 * (1 - f)); }
    }
  }
  // the head, in profile (flipped to stay upright facing left), larger than the body: dark horns, open fanged jaws, fire in the throat
  const c = Math.cos(a), sn = Math.sin(a), fl = c < 0 ? -1 : 1, S = 29 * s, jaw = 0.38 + 0.2 * Math.sin(t * 11);
  const pt = (u, v) => [x + (c * u - sn * v * fl) * S, y + (sn * u + c * v * fl) * S];
  const lo = (u, v) => { const du = u + 0.06, dv = v - 0.08, cj = Math.cos(jaw), sj = Math.sin(jaw); return pt(-0.06 + du * cj - dv * sj, 0.08 + du * sj + dv * cj); };
  const poly = (q, f = pt) => { ctx.beginPath(); q.forEach(([u, v], i) => { const [qx, qy] = f(u, v); ctx[i ? 'lineTo' : 'moveTo'](qx, qy); }); ctx.closePath(); };
  const tri = (q, f = pt) => { const [ax, ay] = f(q[0], q[1]), [bx, by] = f(q[2], q[3]), [dx, dy] = f(q[4], q[5]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(dx, dy); ctx.closePath(); };
  ctx.globalCompositeOperation = 'lighter';
  const [gx, gy] = pt(0.35, 0.05), [hx0, hy0] = pt(-0.6, -0.5);
  glow(ctx, gx, gy, 30 * s, pal[3], 0.36); // its glow: under 1.5x the head
  glow(ctx, hx0, hy0, 22 * s, pal[4], 0.4); // the fire behind the horns: they stand dark against it on any floor
  { const T = ctx.getTransform(); // flames licking back off the crown, behind the skull: the silhouette is fire
    for (let j = 0; j < 4; j++) {
      const [fx, fy] = pt(-0.42 + j * 0.2, -0.4 - 0.06 * Math.sin(j * 2.1)), L = (16 + 6 * Math.sin(t * (13 + j * 3) + j * 1.9)) * s * (j === 3 ? 0.6 : 1);
      ctx.translate(fx, fy); ctx.rotate(Math.atan2(-c * (0.5 + 0.12 * j), sn * 0.5 + 0.75)); /* back along it and up */ ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(j % 2 ? pal[3] : pal[2], j % 3), -L * 0.32, -L, L * 0.64, L); ctx.setTransform(T);
    }
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#160602';
  for (const h of HORNS) { // horns and a jaw spike swept back, dark
    const [ax, ay] = pt(h[0], h[1]), [bx, by] = pt(h[2], h[3]), [tx2, ty2] = pt(h[4], h[5]), [dx, dy] = pt(h[6], h[7]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(bx, by, tx2, ty2); ctx.quadraticCurveTo((bx + dx) / 2, (by + dy) / 2, dx, dy); ctx.closePath(); ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = pal[3]; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.globalAlpha = 0.5; // their undersides lit from the fire below
  for (const h of HORNS.slice(0, 2)) { const [tx2, ty2] = pt(h[4], h[5]), [dx, dy] = pt(h[6], h[7]), [bx, by] = pt(h[2], h[3]); ctx.beginPath(); ctx.moveTo(dx, dy); ctx.quadraticCurveTo((bx + dx) / 2, (by + dy) / 2, tx2, ty2); ctx.stroke(); }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  { const [ax, ay] = lo(0.4, 0.08), [bx, by] = lo(0.4, 0.3), g = ctx.createLinearGradient(ax, ay, bx, by); // the lower jaw, dropped: hot inside, dark below
    g.addColorStop(0, pal[3]); g.addColorStop(0.45, pal[5]); g.addColorStop(1, '#2a0c05'); ctx.fillStyle = g; poly(HEAD_LO, lo); ctx.fill(); }
  ctx.globalCompositeOperation = 'lighter'; // the fire in its throat, between the jaws, and a lick of it out of the mouth
  const [mx, my] = pt(0.5, 0.2);
  glow(ctx, mx, my, 11 * s, pal[2], 0.7); hot(ctx, mx, my, 5 * s, pal[1], 0.75);
  { const T = ctx.getTransform(), [fx, fy] = pt(0.8, 0.16), L = (13 + 4 * Math.sin(t * 23)) * s; ctx.translate(fx, fy); ctx.rotate(a + Math.PI / 2 + 0.25 * fl); ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[2], 1), -L * 0.3, -L, L * 0.6, L); ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[1], 2), -L * 0.14, -L * 0.6, L * 0.28, L * 0.6); ctx.setTransform(T); }
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#f2dcb0'; ctx.globalAlpha = 0.95; // fangs, catching the fire's light
  for (const q of LFANGS) { tri(q, lo); ctx.fill(); }
  { // the skull: a dark crown, lit hot along the jaw line and underside from the fire in its throat
    const [ax, ay] = pt(0.3, -0.5), [bx, by] = pt(0.3, 0.12), g = ctx.createLinearGradient(ax, ay, bx, by);
    g.addColorStop(0, '#1a0703'); g.addColorStop(0.42, '#3a1006'); g.addColorStop(0.75, pal[5]); g.addColorStop(1, pal[3]);
    ctx.globalAlpha = 1; ctx.fillStyle = g; poly(HEAD_UP); ctx.fill();
    const [nx0, ny0] = pt(-0.42, 0.06); ctx.globalCompositeOperation = 'lighter'; glow(ctx, nx0, ny0, 12 * s, pal[3], 0.45); ctx.globalCompositeOperation = 'source-over'; // the neck's heat on the back of it
  }
  ctx.fillStyle = '#f2dcb0'; for (const q of FANGS) { tri(q); ctx.fill(); }
  ctx.fillStyle = '#4e1a0a'; poly([[0.06, -0.42], [0.62, -0.26], [0.98, -0.12], [0.6, -0.16], [0.2, -0.24]]); ctx.fill(); // the snout ridge catching light
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; // the burning eye slit
  { const [e0x, e0y] = pt(0.12, -0.3), [e1x, e1y] = pt(0.32, -0.25); ctx.strokeStyle = pal[1]; ctx.lineWidth = 2; ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(e0x, e0y); ctx.lineTo(e1x, e1y); ctx.stroke(); hot(ctx, (e0x + e1x) / 2, (e0y + e1y) / 2, 3.5 * s, '#fff2b0', 0.9); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
const serpent = { projTick: serpentTick };

// ---------------------------------------------------------------- F5 burning bodies
function burningStatus(c, dt) {
  const b = c.status && c.status.burn;
  if (!b || b.t <= 0 || c.dead) return;
  const h = Math.min(70, (c.spriteH || 40) * (c.scale || 1));
  light(c.x, c.y, 1.6, 0.7 + 0.2 * Math.random(), h * 0.5, '#ff7020'); // it lights the dark round it
  if (Math.random() < dt * 13) {
    spawn({ type: 'tongue', x: c.x + rand(-0.16, 0.16), y: c.y + rand(-0.16, 0.16), z: rand(2, h * 0.65), vz: rand(20, 45), life: rand(0.25, 0.42), size: rand(3.5, 6) * Math.min(1.5, 0.8 + h / 90), size1: 1.5, ramp: TONGUE, add: true, v: randi(0, 2), seed: rand(TAU) });
  }
  if (Math.random() < dt * 2.2) spawn({ type: 'puff', x: c.x + rand(-0.1, 0.1), y: c.y + rand(-0.1, 0.1), z: h * 0.8, vz: rand(14, 26), life: rand(0.8, 1.3), size: 3, size1: 9, ramp: SMOKE, alpha: 0.25, v: randi(0, 3), rot: rand(TAU) });
}

// ---------------------------------------------------------------- F6 flame ring nova
// A ring of flame tongues riding the nova's own front at its speed (no plate behind it): a tall front row, a low red row
// trailing it, a thin band of embers and char where it has passed; tongues only on floor tiles (none on wall faces) and
// the band clipped to the room.
class FlameRing {
  constructor(nw, pal) {
    Object.assign(this, { nw, x: nw.x, y: nw.y, r: nw.r, dur: nw.dur + 0.3, run: nw.dur, t: 0, add: true, pal, map: G.world && G.world.map });
    const M = clamp(Math.round(this.r * 20), 18, 72);
    this.tg = Array.from({ length: M }, (_, i) => ({ a: (i / M) * TAU + rand(-0.06, 0.06), ph: rand(TAU), v: i % 3, h: rand(0.8, 1.2), ok: 1 }));
    for (let i = 0; i < fxN(8); i++) { const a = rand(TAU), s = rand(3, 6); spawn({ type: 'spark', x: nw.x, y: nw.y, z: 10, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(30, 100), g: 300, drag: 1, life: rand(0.25, 0.4), size: 1.2, ramp: SPARK, add: true }); }
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.run), rr = this.r * easeOut(k);
    if (this.map) for (const g of this.tg) if (g.ok && !this.map.isFloor(this.x + Math.cos(g.a) * rr, this.y + Math.sin(g.a) * rr)) g.ok = 0; // the front ends at walls
    if (this.t < this.run && Math.random() < dt * 20) { const g = this.tg[randi(0, this.tg.length - 1)]; if (g.ok) emberDrift(this.x + Math.cos(g.a) * rr, this.y + Math.sin(g.a) * rr, 1, 0.1, 4, this.pal); }
    light(this.x, this.y, 2 + rr * 1.5, 1.2 * (1 - this.t / this.dur), 20, this.pal[3]);
    return this.t < this.dur;
  }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), k = Math.min(1, this.t / this.run), f = 1 - this.t / this.dur, rr = this.r * easeOut(k), R = rr * R2PX, pal = this.pal;
    const env = Math.min(1, this.t * 12) * (this.t < this.run ? 1 : Math.max(0, 1 - (this.t - this.run) / (this.dur - this.run)));
    if (env <= 0) return;
    onFloor(ctx, this.x, this.y, this.r + 0.3, () => { // where it has passed: a thin band of char and embers just behind the front
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#120806'; ctx.lineWidth = 7; ctx.globalAlpha = 0.35 * env;
      ctx.beginPath(); floorEllipse(ctx, x, y, Math.max(1, R - 6)); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = pal[4]; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 * env;
      ctx.beginPath(); floorEllipse(ctx, x, y, Math.max(1, R - 5)); ctx.stroke();
      ctx.strokeStyle = pal[3]; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.7 * env;
      ctx.beginPath(); floorEllipse(ctx, x, y, Math.max(1, R - 1)); ctx.stroke();
    });
    if (this.t < 0.1) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y - 10, 22, pal[3], 0.5 * (1 - this.t / 0.1)); }
    ctx.globalCompositeOperation = 'lighter';
    const draw = (back) => { // the far half first (it sits behind the near half), then the near half
      for (const g of this.tg) {
        const sn = Math.sin(g.a);
        if (!g.ok || back !== sn < 0) continue;
        const px = x + Math.cos(g.a) * R, py = y + sn * R * ISO, fl = 0.7 + 0.3 * Math.sin(this.t * 19 + g.ph);
        const h = (14 + 8 * (1 - k * 0.4)) * g.h * fl * env, w = h * 1.25;
        if (h < 2) continue;
        ctx.globalAlpha = 0.65 * env; ctx.drawImage(tongueSprite(pal[4], (g.v + 1) % 3), px - w * 0.5 - Math.cos(g.a) * 5, py - h * 0.55 - sn * 2.5, w, h * 0.55); // the trailing low red row
        ctx.globalAlpha = 0.85; ctx.drawImage(tongueSprite(pal[3 - (g.v % 2)], g.v), px - w / 2, py - h + 1, w, h); // the front row
        ctx.globalAlpha = 0.75; ctx.drawImage(tongueSprite(pal[1], (g.v + 2) % 3), px - w * 0.22, py - h * 0.5 + 1, w * 0.44, h * 0.5); // its hot root
      }
    };
    draw(true); draw(false);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- F7 rolling breath
// Light yellow only in the first fifth of the cone; the puffs cool through orange and red (additive, deep colours,
// low alpha so they never stack to white) and a normal-blend smoke stream takes over at the far end.
const BREATH = ['#ffe2a0', '#ffb848', '#ff8a24', '#e85a14', '#b83a0c', '#7a2208', '#3a1004'];
const BREATH_BLOOD = ['#ffc8c8', '#ff7080', '#ff3040', '#d01020', '#a00818', '#600010', '#2a0008'];
const BREATH_SMOKE = ['#4a3a32', '#564840', '#62544c', '#6a5c54'];
class BreathRoot {
  constructor(bm, pal) { this.bm = bm; this.pal = pal; this.add = true; this.t = 0; }
  update(dt) { this.t += dt; const bm = this.bm; return !bm.src.dead && bm.t < bm.dur && (!bm.src.channel || bm.src.channel === bm); }
  mouth() { const bm = this.bm, s = bm.src; return s.isPlayer ? castOrigin(s, bm.ang) : [s.x + Math.cos(bm.ang) * 0.4, s.y + Math.sin(bm.ang) * 0.4, 24]; }
  draw(ctx) {
    const [mx, my, mz] = this.mouth(), [x, y] = P(mx, my, mz), bm = this.bm, a = bm.ang;
    const [ex, ey] = P(mx + Math.cos(a) * bm.len * 0.55, my + Math.sin(a) * bm.len * 0.55, 10);
    shimmer(ctx, Math.min(x, ex) - 40, Math.min(y, ey) - 50, Math.abs(ex - x) + 80, Math.abs(ey - y) + 80, 1.6, this.t, 0.45);
    glow(ctx, x, y, 16, this.pal[2], 0.75);
    ctx.globalAlpha = 1;
  }
  drawCore(ctx) { const [mx, my, mz] = this.mouth(), [x, y] = P(mx, my, mz); hot(ctx, x, y, 6 + Math.sin(this.t * 40), '#fff6e0', 0.9); ctx.globalAlpha = 1; }
}
function breathTick(bm, dt) {
  if (bm.el !== 'fire' && bm.el !== 'blood') return false;
  const blood = bm.el === 'blood', pal = blood ? BREATH_BLOOD : BREATH;
  if (!bm._root) bm._root = addFx(new BreathRoot(bm, pal));
  const s = bm.src, [mx, my, mz] = s.isPlayer ? castOrigin(s, bm.ang) : [s.x + Math.cos(bm.ang) * 0.4, s.y + Math.sin(bm.ang) * 0.4, 24];
  for (const [, , a] of bm.ends) {
    const n = fxN(G.touch ? 1 : 2);
    for (let i = 0; i < n; i++) { // turbulent puffs: launched fast, braking, growing and cooling along the cone
      const aa = a + rand(-0.3, 0.3), sp = rand(8, 12), life = rand(0.5, 0.75);
      spawn({ type: 'puff', x: mx + Math.cos(aa) * 0.15, y: my + Math.sin(aa) * 0.15, z: mz, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, vz: rand(-mz * 0.9, 10), drag: 2.4, life,
        size: rand(3, 5), size1: rand(16, 23), ramp: pal, add: true, alpha: 0.48, v: randi(0, 3), rot: rand(TAU), vr: rand(-3, 3) });
    }
    if (Math.random() < dt * 26) { // smoke rolling off the back half of the cone and on past its end
      const d = bm.len * rand(0.45, 0.8), aa = a + rand(-0.3, 0.3);
      spawn({ type: 'puff', x: mx + Math.cos(aa) * d, y: my + Math.sin(aa) * d, z: rand(8, 20), vx: Math.cos(aa) * 2.4, vy: Math.sin(aa) * 2.4, vz: rand(10, 26), drag: 1.6, life: rand(0.9, 1.4), size: 8, size1: 22, ramp: BREATH_SMOKE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1) });
    }
    if (Math.random() < dt * 14) { const d = bm.len * rand(0.2, 0.9), aa = a + rand(-0.4, 0.4); emberDrift(mx + Math.cos(aa) * d, my + Math.sin(aa) * d, 1, 0.2, 14, blood ? BLOODFIRE : EMBER); }
    light(mx + Math.cos(a) * bm.len * 0.5, my + Math.sin(a) * bm.len * 0.5, bm.len * 0.5, 1.1, 20, pal[3]);
  }
  return true;
}

// ---------------------------------------------------------------- F8 molten splash
// The column: overlapping lumpy blobs of lava punching up and falling back, each with a dark crust rim (heavier on its
// shadowed lower right) round a hot core, hottest at the root; a ragged top flinging globs of 2-8 px on arcs, stretched
// along their flight, that land as glowing spots; a flat splash at its foot and a cooling puddle the crust forms over.
const LAVA = ['#fff0a0', '#ffc850', '#ff9428', '#f0601a', '#c8380c', '#8a2008'];
const LAVA_CRUST = ['#24090a', '#1c0803', '#140602'];
const gTop = (g, t) => g.H * easeOut3(Math.min(1, t / 0.16)) * (1 - clamp((t - 0.32) / 0.6, 0, 1) ** 2);
class Geyser {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 1.1, add: false, H: 40 + r * 30, W: clamp(9 + r * 4, 9, 16), ph: rand(9), globs: [], made: 0, nGlob: fxN(Math.round(Math.min(12, 5 + r * 4))) });
    const nb = 16;
    this.blobs = Array.from({ length: nb }, (_, i) => ({ f: i / (nb - 1), v: randi(0, 3), j: rand(-1, 1), s: rand(0.65, 1.35) * (i > nb - 4 ? rand(0.55, 0.85) : 1), dx: i > nb - 4 ? rand(-0.6, 0.6) : 0, c: Math.random() < 0.3 ? 1 : 0 }));
    this.floes = Array.from({ length: 5 }, (_, i) => ({ f: rand(0.2, 0.9), x: rand(-0.5, 0.5), v: i % 4, s: rand(0.16, 0.26) }));
    this.foot = Array.from({ length: 15 }, (_, i) => ({ a: (i / 15) * TAU + rand(-0.2, 0.2), d: rand(0.6, 1.15), s: rand(0.3, 0.55) }));
  }
  update(dt) {
    const t = (this.t += dt), k = Math.max(0, 1 - t / this.dur);
    if (k > 0) { light(this.x, this.y, 2 + this.r * 2, 1.3 * k, 30, '#ff7a18'); light(this.x, this.y, 1.2 + this.r, 0.9 * k, this.H * 0.7); }
    const want = Math.round(this.nGlob * clamp((t - 0.06) / 0.34, 0, 1)), top = gTop(this, t);
    while (this.made < want) { // globs flung off the ragged top
      this.made++;
      const a = rand(TAU), sp = rand(0.5, 2.1), s = 1 + 3 * Math.random() ** 1.6;
      this.globs.push({ x: this.x + Math.cos(a) * 0.08, y: this.y + Math.sin(a) * 0.08, z: top * rand(0.8, 1), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(40, 140), s, age: 0 });
    }
    const map = G.world && G.world.map;
    this.globs = this.globs.filter((q) => {
      q.age += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 430 * dt;
      if (map && map.solid(q.x, q.y)) return false;
      if (q.z <= 0) { spot(q.x, q.y, 1 + q.s * 0.9, 1.6); return false; }
      return true;
    });
    return (t < this.dur || this.globs.length > 0) && t < 3;
  }
  draw(ctx) {
    const t = this.t, [x, y] = P(this.x, this.y), fall = clamp((t - 0.32) / 0.6, 0, 1), top = gTop(this, t), a = 1 - fall ** 3, heat = Math.max(0, 1 - t / 0.95), W = this.W;
    const cool = Math.min(2, Math.floor((1 - heat) * 2.4)), sk = easeOut3(Math.min(1, t / 0.28)), sa = Math.min(1, (this.dur - t) * 3);
    if (t < this.dur) {
      ctx.globalCompositeOperation = 'source-over';
      floorGlow(ctx, x, y, W * 2.6, '#140806', 0.55 * (1 - fall * 0.6));
      ctx.globalCompositeOperation = 'lighter';
      floorGlow(ctx, x, y, W * 2.6, LAVA[3], 0.35 * heat);
      // lumps: [x, y, w, h, variant, core colour, alpha]; each drawn as a dark crust (offset down-right) and its hot core
      // lumps [x, y, w, h, variant, core colour, alpha]: all the crust shells first (a lumpy dark silhouette, its rim heavier
      // on the shadowed lower right), then the molten bodies inside them, each its own value: one mass of overlapping blobs
      const L = [];
      const foot = (near) => { // the flat splash: low lumps sliding out over the floor and settling
        for (const q of this.foot) if ((Math.sin(q.a) >= 0) === near) {
          const d = W * (0.4 + 1.1 * sk) * q.d, w = W * q.s * (1 - fall * 0.5);
          L.push([x + Math.cos(q.a) * d, y + Math.sin(q.a) * d * ISO - 1, w, w * 0.5, (q.a * 3) & 3, Math.min(5, 3 + cool + (q.d > 1 ? 1 : 0)), sa]);
        }
      };
      foot(false);
      if (top > 3) for (let bi = this.blobs.length - 1; bi >= 0; bi--) { // the column: lumps up a wobbling spine, narrowing and cooling up it, the top ones ragged
        const b = this.blobs[bi], z = top * b.f, w = W * (1 - 0.3 * b.f) * (0.85 + 0.2 * noise2(t * 6 + b.f * 3, this.ph)) * b.s * 0.78;
        L.push([x + Math.sin(t * 7 + b.f * 4 + this.ph) * 4 * b.f + b.j * W * 0.2 + b.dx * W, y - 3 - z, w, w * 0.95, b.v, Math.min(5, 2 + cool + Math.floor(b.f * 2.2) + b.c), a]);
      }
      foot(true);
      ctx.globalCompositeOperation = 'source-over';
      for (const [px, py, w, h, v, , al] of L) { ctx.globalAlpha = al; ctx.drawImage(puffSprite(LAVA_CRUST[v % 3], v), px - w * 1.12 + 1, py - h * 1.12 + 1.2, w * 2.24, h * 2.24); }
      for (const [px, py, w, h, v, ci, al] of L) { ctx.globalAlpha = al; ctx.drawImage(puffSprite(LAVA[ci], (v + 1) % 4), px - w * 0.72 - 0.6, py - h * 0.72 - 0.8, w * 1.44, h * 1.44); }
      ctx.globalCompositeOperation = 'lighter';
      for (const [px, py, w, , , ci, al] of L) if (ci < 4) glow(ctx, px - 0.6, py - 1, w * 0.75, LAVA[ci], 0.28 * al);
      ctx.globalCompositeOperation = 'source-over';
      if (top > 3) for (const q of this.floes) { // crust floes riding its surface
        const z = top * q.f, w = W * (1 - 0.32 * q.f) * 0.62;
        ctx.globalAlpha = 0.85 * a; ctx.drawImage(puffSprite(LAVA_CRUST[0], q.v), x + q.x * w + Math.sin(t * 7 + q.f * 4 + this.ph) * 4 * q.f - w * q.s * 1.2, y - 3 - z - w * q.s, w * q.s * 2.4, w * q.s * 2);
      }
      ctx.globalCompositeOperation = 'lighter'; // the white-yellow heart at the root, small
      if (heat > 0) for (const b of this.blobs) { if (b.f > 0.5 || top < 3) break; const z = top * b.f; hot(ctx, x + b.j * 1.5, y - 3 - z, W * 0.34 * (1 - b.f), LAVA[0], 0.7 * heat * (1 - b.f * 1.6)); }
    }
    for (const q of this.globs) { // globs: crusted ellipses stretched along their flight, a hot core leading; a shadow under each
      const [gx, gy] = P(q.x, q.y, q.z), [fx, fy] = P(q.x, q.y), vx = (q.vx - q.vy) * 32, vy = (q.vx + q.vy) * 16 - q.vz, v = Math.hypot(vx, vy) || 1;
      const st = 1 + Math.min(1.3, v / 170), ang = Math.atan2(vy, vx), ux = vx / v, uy = vy / v, h = Math.max(0, 1 - q.age / 1.1);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.3; ctx.fillStyle = '#0a0402'; ctx.beginPath(); ctx.ellipse(fx, fy, q.s + 1, (q.s + 1) * ISO, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.95; ctx.fillStyle = LAVA_CRUST[1]; ctx.beginPath(); ctx.ellipse(gx, gy, q.s * st + 0.7, q.s + 0.7, ang, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.7 * h; ctx.fillStyle = LAVA[3]; ctx.beginPath(); ctx.moveTo(gx - uy * q.s * 0.5, gy + ux * q.s * 0.5); ctx.lineTo(gx - ux * q.s * st * 2.6, gy - uy * q.s * st * 2.6); ctx.lineTo(gx + uy * q.s * 0.5, gy - ux * q.s * 0.5); ctx.closePath(); ctx.fill(); // its trail
      ctx.globalAlpha = 1; ctx.fillStyle = LAVA[Math.min(5, 2 + Math.round((1 - h) * 3))]; ctx.beginPath(); ctx.ellipse(gx + ux * q.s * 0.3, gy + uy * q.s * 0.3, q.s * st * 0.68, q.s * 0.58, ang, 0, TAU); ctx.fill();
      if (q.s > 2.4 && h > 0.3) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * h; ctx.fillStyle = LAVA[1]; ctx.beginPath(); ctx.ellipse(gx + ux * q.s * 0.45, gy + uy * q.s * 0.45, q.s * st * 0.32, q.s * 0.28, ang, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function magmaSplash(x, y, r, o = {}) {
  addFx(new Geyser(x, y, r));
  addFx(new FireBlast(x, y, r * 0.5, { noRing: true, sparks: false, heart: 0.45 })); // (molten globs, not sparks)
  addFx(new Crust(x, y, r * 0.7, 3, EMBER, { pool: 0.9 }), 'ground'); // the puddle at its foot, crusting over
  for (let i = 0; i < fxN(4); i++) spawn({ type: 'puff', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: 20, vz: rand(18, 36), life: rand(1.2, 2), size: 6, size1: 18, ramp: SMOKE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU) });
  boom(r, o, 'explode');
}

// ---------------------------------------------------------------- F9 napalm / fire ground
// The hero's fire ground: charred blotches, standing flame patches and a burning edge of small tongues (no fill, no
// bright rim). A monster's fire pool gets the same fire plus the hostile outline (HOSTILE, 3 px, crawling sparks).
function infernoInit(ar) {
  const r = ar.r, hostile = ar.team === 'enemy', np = Math.round(clamp(4 + r * 4, 5, 14) * (G.touch ? 0.6 : 1) * (hostile ? 0.7 : 1)), ne = Math.round(clamp(8 + r * 9, 10, 30) * (G.touch ? 0.6 : 1));
  ar._inf = {
    hostile, seed: rand(9),
    char: Array.from({ length: 6 }, (_, i) => { const a = rand(TAU), d = i ? Math.sqrt(Math.random()) * r * 0.6 : 0; return [Math.cos(a) * d, Math.sin(a) * d, r * (i ? rand(0.4, 0.6) : 0.85)]; }),
    patch: Array.from({ length: np }, () => { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.78; return { x: Math.cos(a) * d, y: Math.sin(a) * d, h: rand(18, 30) * (1.1 - d / r * 0.4), ph: rand(TAU), v: randi(0, 2) }; }),
    edge: Array.from({ length: ne }, (_, i) => ({ a: (i / ne) * TAU + rand(-0.1, 0.1), h: rand(9, 15), ph: rand(TAU), v: i % 3 })),
  };
  return ar._inf;
}
function infernoTick(ar, dt) {
  const r = ar.r, k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 1.5), pal = palOf(ar.el), rate = Math.min(10, 2 + r * r * 2) * (G.touch ? 0.5 : 1);
  if (Math.random() < dt * rate * k) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.9; tongueAt(ar.x + Math.cos(a) * d, ar.y + Math.sin(a) * d, rand(4, 7), pal); }
  if (Math.random() < dt * (1 + r) * k) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.8; spawn({ type: 'puff', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: 24, vz: rand(14, 28), life: rand(1.3, 2.1), size: 7, size1: 20, ramp: SMOKE, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) }); }
  if (Math.random() < dt * 4 * k) emberDrift(ar.x + rand(-r, r) * 0.6, ar.y + rand(-r, r) * 0.6, 1, 0.2, 6);
  light(ar.x, ar.y, r * 1.6, 0.7 * k, 20, pal[3]);
  return true;
}
function infernoDraw(ctx, ar) {
  const [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, t = ar.t, k = Math.min(1, t * 3) * Math.min(1, (ar.dur - t) * 1.5), pal = palOf(ar.el), I = ar._inf || infernoInit(ar);
  ctx.globalCompositeOperation = 'source-over'; // char: feathered dark blotches, not a filled ellipse
  for (const [cx, cy, cr] of I.char) floorGlow(ctx, x + (cx - cy) * 32, y + (cx + cy) * 16, cr * R2PX, '#120806', 0.7 * k);
  if (ar.r >= 1.2 && I.seed < 4) shimmer(ctx, x - R, y - 46, R * 2, 46 + R * ISO, 1.3, t, 0.4 * k);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) { // embers breathing in the char
    const c = I.char[i + 1], f = 0.55 + 0.45 * noise2(t * 1.3 + i * 7, I.seed);
    floorGlow(ctx, x + (c[0] - c[1]) * 32, y + (c[0] + c[1]) * 16, c[2] * R2PX * 0.8, pal[4], 0.55 * k * f);
  }
  for (const q of I.patch) floorGlow(ctx, x + (q.x - q.y) * 32, y + (q.x + q.y) * 16, q.h * 0.9, pal[3], 0.4 * k); // the ground lit where it burns
  for (const q of I.patch) { // standing flames
    const px = x + (q.x - q.y) * 32, py = y + (q.x + q.y) * 16, n = 0.75 + 0.25 * noise2(t * 3 + q.ph, q.ph), h = q.h * n * k;
    if (h < 3) continue;
    ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[3], q.v), px - h * 0.32, py - h + 2, h * 0.64, h);
    ctx.globalAlpha = 0.8; ctx.drawImage(tongueSprite(pal[1], (q.v + 1) % 3), px - h * 0.14, py - h * 0.55 + 2, h * 0.28, h * 0.55);
  }
  for (const e of I.edge) { // the burning edge: small tongues taking turns round the rim
    const ex = Math.cos(e.a) * ar.r * 0.96, ey = Math.sin(e.a) * ar.r * 0.96, px = x + (ex - ey) * 32, py = y + (ex + ey) * 16, h = e.h * k * (0.55 + 0.45 * Math.sin(t * 7 + e.ph));
    if (h < 2.5) continue;
    ctx.globalAlpha = 0.75; ctx.drawImage(tongueSprite(I.hostile ? pal[4] : pal[3], e.v), px - h * 0.3, py - h + 1, h * 0.6, h);
  }
  if (I.hostile) { // a monster's pool: the hostile outline and sparks crawling round it
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = 1; ctx.globalAlpha = 0.85 * k;
    ctx.beginPath(); ctx.ellipse(x, y, R + 2, (R + 2) * ISO, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = HOSTILE; ctx.lineWidth = 3; ctx.globalAlpha = (0.7 + 0.2 * Math.sin(t * 6)) * k;
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = HOSTILE_HOT; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9 * k;
    ctx.setLineDash([3, 13]); ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
const inferno = { areaTick: infernoTick, areaDraw: infernoDraw };
const noDraw = () => true;

// ---------------------------------------------------------------- the generic hooks
function blastHook(x, y, r, el, fx, o) {
  if (o.lightFx) return false;
  if (el === 'fire' && fx === 'explosion') { fireBlast(x, y, r, { flash: r >= 1.6 }); boom(r, o); return true; }
  if (el === 'fire' && fx === 'eruption') { magmaSplash(x, y, r, o); return true; }
  if (fx === 'meteor') { // monsters' meteors and other meteor blasts: lighter than the hero's own
    addFx(new FireBlast(x, y, r, { pal: el === 'cold' ? ICEFIRE : FIREBALL, flash: false }));
    droplets(x, y, 10, 8, 2.4);
    addFx(new Crust(x, y, r * 0.6, 2.6), 'ground');
    boom(r, o);
    return true;
  }
  if (fx === 'firework') { fireworks(x, y, r, o); return true; }
  if (fx === 'eruption' && el === 'phys') { groundSlam(x, y, r, { ...o, dur: 0.4 }); return true; }
  return false;
}
function areaHook(ar, dt) {
  if (ar.serpentWake) { ar.fxDraw = noDraw; return true; } // (drawn by the serpent's own Wake)
  if (ar.fx !== 'fire') return false;
  if (ar.mode === 'zone' && (ar.r >= 1 || (ar.team === 'enemy' && ar.r >= 0.5))) { if (!ar.fxDraw) ar.fxDraw = infernoDraw; return infernoTick(ar, dt); }
  if (ar.mode === 'wallseg') { // other walls of fire: the same tongues, lighter
    if (!ar._fw) { ar._fw = true; ar.wall = { born: 0, env: 0.85, ph: rand(TAU) }; ar.draw = function (ctx) { wallDraw(ctx, this); }; }
    if (Math.random() < 0.5) return wallTick(ar, dt * 2);
    return true;
  }
  return false;
}
const shockNova = {
  nova(nw) {
    groundSlam(nw.x, nw.y, nw.r, { dur: nw.dur + 0.05, sound: false, shakeMul: 0.6 });
    sfx(nw.E.sfx); sfx('thud', 0.6);
    return true;
  },
};
const flameNova = (pal) => ({ nova(nw) { addFx(new FlameRing(nw, pal || palOf(nw.el)), 'ground'); sfx('fire'); return true; } });

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
function cast(p, name, tx, ty, t = null) {
  const sk = (CLASS_SKILLS[p.classId] || []).find((s) => s.name === name);
  if (!sk) throw new Error('no skill ' + name + ' for ' + p.classId);
  G.char.skills[sk.id] = Math.max(10, G.char.skills[sk.id] || 0);
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null; p.aim = [tx, ty];
  return p.tryUseSkill(sk, tx, ty, t);
}
const mid = (foes) => { let x = 0, y = 0; for (const f of foes) { x += f.x; y += f.y; } return [x / foes.length, y / foes.length]; };
const near = (foes, i) => foes[i % foes.length];

export const DEFS = {
  fx: {
    layered: {
      name: 'Layered Fire Explosion', cat: 'explosion', biome: 'cathedral', at: [2, 16, 70],
      desc: 'A 2-3 frame flash at 1.3x radius (one per 150 ms), then the hero beat: a fireball of lumps, an additive yellow-white heart wrapped in a normal-blend soot rim that swallows it as it climbs and cools, over a feathered dark underlay; a shock ring inside the radius, sparks, charred debris with shadows, grey smoke lingering 1.5-2.5 s, a scorch with cooling cinders.',
      uses: 'Every fire explosion: Combustion, Fireball and rocket impacts, grenades, mines, Explosive Trap, monsters\' fire blasts.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireBlast(x, y, 1.6, { flash: true }); boom(1.6, {}); const f = near(foes, 4); fireBlast(f.x, f.y, 0.8); },
    },
    shockwave: {
      name: 'Refraction Shockwave', cat: 'explosion', biome: 'crystal', at: [6, 14, 26], focus: [3, 0],
      desc: 'No disc: a crisp bright leading edge (thick near, thin far) over a dark hairline, a narrow dark rarefied band just behind it with the floor in it pushed outward 6-10 px (real refraction), dust kicked up only at the foot of the edge; on the ground layer, clipped to the floor.',
      uses: 'Big blasts only: meteors, the nuke, fire blasts of radius 2+, Supernova Barrage, Black Hole Arrow, Thunderhead.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireBlast(x, y, 0.7); shockwave(x, y, 3, { k: 0.1, dur: 0.6, delay: 0.03, dust: true }); },
    },
    mushroom: {
      name: 'Mushroom Cloud', cat: 'explosion', cls: 'gunner', biome: 'ashen', at: [6, 50, 150], focus: [3.2, -2.4],
      desc: 'A fireball at the foot, a narrow stem of dark smoke flaring at its foot, a cap over twice its width whose puffs circulate round a vortex ring: dark on top, its overhang shadowing the stem, the roll\'s underside and rim burning #ff8a30 for ~1.5 s (one additive pass, no tan wash), greying into smoke; a light at the cap, a dust skirt, heat shimmer, hit-stop.',
      uses: 'Tactical Nuke, The Grand Finale, Primordial Singularity (in acid green).',
      demo(w, p, foes) { const [x, y] = mid(foes); mushroom(x, y, 2.6); boom(3, {}); },
    },
    meteor: {
      name: 'Meteor and Cooling Crust', cat: 'explosion', biome: 'molten', at: [36, 52, 130], focus: [3, -1.2],
      desc: 'An incandescent rock with an ionised streak and smoke contrail falls steeply while its shadow grows inside a thin gold-white target rim with ticks closing in (no fill: the hero\'s); the impact\'s fireball, molten droplets landing as glowing spots, angular rocks, a refracting shockwave and dark basalt plates parted by tapered 2-5 px seams that glow orange and cool to black.',
      uses: 'Meteor, Meteor Impact, Cataclysmic Dragon Slam; Armageddon, Cataclysm of Flame, Judgment of the Dragon King (rain); monsters\' meteors (lighter).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Meteor', f.x + 0.5, f.y); },
    },
    implode: {
      name: 'Implode to Nova', cat: 'explosion', biome: 'void', at: [5, 11, 26],
      desc: 'Motes spiral in on staggered, tapered comet paths onto a gathering core (a lensing dark heart for the void, a swelling ember for the sun) circled by a tilted accretion arc, then a pop grown from nothing, a star, a ring and sparks.',
      uses: 'Supernova Barrage (sun palette), Black Hole Arrow (void palette, as its pull ends).',
      demo(w, p, foes) { const [x, y] = mid(foes); implode(x, y, 2.5, SUNPAL); const f = near(foes, 5); implode(f.x, f.y, 1.6, VOIDPAL); },
    },
    firework: {
      name: 'Peony Fireworks', cat: 'explosion', cls: 'bard', biome: 'shadow', at: [6, 30, 90], focus: [3, -2.4],
      desc: 'A lift trail, then shells bursting at z 95+: radial streaks from the heart for a quarter second, then star heads with drooping tails on drag and gravity, white -> colour -> dim, crackling out; glitter drifting down.',
      uses: 'Pyrotechnics, Firework Finale, every firework blast.',
      demo(w, p, foes) { const [x, y] = mid(foes); fireworks(x, y, 1.6, {}); },
    },
    groundslam: {
      name: 'Ground Slam', cat: 'explosion', cls: 'barbarian', at: [4, 16, 60],
      desc: 'A dent of broken floor slabs tipped towards and away from the light, angular cracks of straight zig-zag legs with branches forking off the joints (tapered dark seams, a lit near lip), angular rock chunks in the floor\'s own grey-brown with a dark side and their own shadows, low dust; clipped to the floor.',
      uses: 'Ground Stomp, Primal Stomp, War Cry, Tiger Roar (sized to their radius and timing); monsters\' slams and quakes (phys eruptions).',
      demo(w, p, foes) { const [x, y] = mid(foes); groundSlam(x, y, 2.6, {}); },
    },
    tongues: {
      name: 'Fire Wall of Tongues', cat: 'fire', at: [8, 30, 90],
      desc: 'The wall grows from its middle out, tallest in the middle; each segment burns three out-of-phase flame tongues over char and ash, with sparks, a smoke column and heat shimmer.',
      uses: 'Fire Wall (and, lighter, any other wall of fire).',
      demo(w, p, foes) { cast(p, 'Fire Wall', p.x + 2.2, p.y - 0.2); },
    },
    firenado: {
      name: 'Fire Tornado', cat: 'fire', cls: 'monk', biome: 'frozen', at: [20, 60, 110], focus: [2.6, -1.4],
      desc: 'A funnel: a ~12 px white-yellow foot widening ~3.5x to the top as a dark silhouette with fire glowing through its lower half; three flame ribbons spiral round it (the far side dim behind the column, the near side bright over it, thick facing us), flame tongues riding them, a dark smoke crown rolling over the rim, stones and dust whirling at its foot; it sways and leans from its travel.',
      uses: 'Dragon Tempest (Monk and Dragon Knight).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Dragon Tempest', f.x, f.y); },
    },
    serpent: {
      name: 'Wyrmflame Serpent', cat: 'fire', cls: 'dragon_knight', biome: 'obsidian', at: [14, 30, 50],
      desc: 'NEW ABILITY. A fire serpent weaving a wide S (34 px either side on screen, ~1.5-2 tiles crest to crest), its body on the head\'s own path: a thick tapered tube on a heat ramp (yellow at the neck, red, smoke at the tail), a dark dorsal ridge whose every plate streams a 12-24 px flame tongue back (~0.25 s licks), a horned dragon head in profile larger than the body with open fanged jaws and fire in its throat; a wake of scorch and low flame patches.',
      uses: 'Wyrmflame Serpent (Dragon Knight, replaces the second breath, Inferno Breath).',
      demo(w, p, foes) { const f = near(foes, 1); cast(p, 'Wyrmflame Serpent', f.x, f.y); },
    },
    embers: {
      name: 'Ember Drift', cat: 'fire', at: [10, 40, 90],
      desc: 'Embers flicker on a sine and ride a curl-noise flow (swirling without clumping), rising and cooling yellow to orange to red.',
      uses: 'After every big fire blast, over burning ground, off breath and the serpent.',
      demo(w, p, foes) { const [x, y] = mid(foes); emberDrift(x, y, 90, 1.6, 4); addFx(new FireBlast(x, y, 0.6, { noRing: true })); },
    },
    burning: {
      name: 'Burning Bodies', cat: 'fire', at: [20, 40, 70],
      desc: 'Flame tongues lick up a burning body from foot to shoulder, sized to its height, with a thin smoke above.',
      uses: 'Every creature with the Burn status (fire skills, monsters\' fire).',
      demo(w, p, foes) { for (const f of foes) f.status.burn = { t: 5, dps: 0.0001, src: p }; },
    },
    flamering: {
      name: 'Ring of Fire Nova', cat: 'fire', cls: 'dragon_knight', at: [4, 13, 26], focus: [1.2, 0],
      desc: 'A ring of fat flame tongues riding the nova\'s own front at its speed (a tall front row, a low red row trailing it), a thin band of char and embers just behind; no plate, no flash; on the ground layer, tongues only on floor tiles and the band clipped to the floor.',
      uses: 'Flame Nova, Solar Flare, Bloodfire Nova (blood-red flames).',
      demo(w, p, foes) { const f = near(foes, 0); p.x = f.x - 1.6; p.y = f.y; cast(p, 'Flame Nova', f.x, f.y); },
    },
    breath: {
      name: 'Rolling Dragon Breath', cat: 'fire', cls: 'dragon_knight', biome: 'cathedral', at: [12, 34, 66],
      desc: 'Turbulent puffs from a small white-hot mouth: light yellow only in the first fifth, cooling orange -> red at low additive alpha (no white stacking), a normal-blend smoke stream rolling off the back half and past the end, embers, heat shimmer over the cone.',
      uses: 'Fire Breath, Dragon Breath, Breath of the Wyrm, Flame Wave (the hero\'s own mouth/weapon as the root).',
      demo(w, p, foes) { const f = near(foes, 0); cast(p, 'Fire Breath', f.x, f.y); },
    },
    magma: {
      name: 'Molten Splash', cat: 'fire', biome: 'molten', at: [8, 24, 100],
      desc: 'One mass of lava: the crust shells of every lump drawn first (a lumpy dark silhouette), then a continuous molten tube yellow at the root cooling up the jet, crust floes riding it, a ragged crown of lumps splashing off the top and a round splash of lumps at its foot; droplets land as glowing spots, a basalt crust with glowing seams.',
      uses: 'Magma Geyser, Volcano, Lava Burst impacts, Molten Fissure, every fire eruption.',
      demo(w, p, foes) { const [x, y] = mid(foes); magmaSplash(x, y, 1.4, {}); const f = near(foes, 4); magmaSplash(f.x, f.y, 0.9, { sound: false }); },
    },
    inferno: {
      name: 'Napalm Firestorm', cat: 'fire', cls: 'gunner', biome: 'ashen', at: [24, 70, 160],
      desc: 'The hero\'s fire ground: charred blotches with embers breathing in them, standing flame patches, a burning edge of small tongues taking turns (no fill, no bright rim), dark smoke, heat shimmer. A monster\'s fire pool (left) adds the hostile outline: 3 px HOSTILE, a dark hairline, sparks crawling round it.',
      uses: 'Napalm Zone, every fire zone of radius 1+ (meteor burns, morph trails); monsters\' fire pools (hostile outline).',
      demo(w, p, foes) {
        const f = near(foes, 0); cast(p, 'Napalm Zone', f.x, f.y);
        const g = near(foes, 5); w.addHazard(new Area({ world: w, src: g, x: p.x + 1.2, y: p.y - 2.8, r: 1.1, dur: 4, tick: 99, dmg: [0, 0], el: 'fire', fx: 'fire' }));
      },
    },
  },
  shapes: { serpent: { draw: serpentDraw, trail() {} } },
  skill: {
    'Tactical Nuke': { blast(x, y, r, el, fx, o) { mushroom(x, y, r); boom(r, o); return true; } },
    'The Grand Finale': { blast(x, y, r, el, fx, o) { mushroom(x, y, r); boom(r, o); return true; } },
    'Primordial Singularity': { blast(x, y, r, el, fx, o) { mushroom(x, y, r, ACID); boom(r, o); return true; } },
    Meteor: meteorDelayed,
    'Meteor Impact': meteorDelayed,
    'Cataclysmic Dragon Slam': meteorDelayed,
    Armageddon: meteorRain,
    'Cataclysm of Flame': meteorRain,
    'Judgment of the Dragon King': meteorRain,
    'Black Hole Arrow': { blast(x, y, r, el, fx, o) { implode(x, y, r, VOIDPAL); boom(r * 0.6, o, 'arcane'); return true; } },
    'Supernova Barrage': { blast(x, y, r, el, fx, o) { implode(x, y, r, SUNPAL); fireBlast(x, y, r * 0.6, { noRing: true }); boom(r, o); return true; } },
    Pyrotechnics: { blast(x, y, r, el, fx, o) { fireworks(x, y, r, o); return true; } },
    'Firework Finale': {
      rainDraw(ctx, rn, f) { if (f.z < 40 && !f.fw) { f.fw = true; fireworkShell(f.x, f.y, 95, 0.65); } return false; },
    },
    'Ground Stomp': shockNova, 'Primal Stomp': shockNova, 'War Cry': shockNova, 'Tiger Roar': shockNova,
    'Fire Wall': fireWall,
    'Dragon Tempest': firenado,
    'dragon_knight:Wyrmflame Serpent': serpent,
    'Flame Nova': flameNova(), 'Solar Flare': flameNova(), 'Bloodfire Nova': flameNova(BLOODFIRE),
    'Fire Breath': { beamTick: breathTick }, 'Dragon Breath': { beamTick: breathTick }, 'Breath of the Wyrm': { beamTick: breathTick }, 'Flame Wave': { beamTick: breathTick },
    'Magma Geyser': { blast(x, y, r, el, fx, o) { magmaSplash(x, y, r, o); return true; } },
    Volcano: { blast(x, y, r, el, fx, o) { magmaSplash(x, y, r, o); return true; } },
    'Lava Burst': { blast(x, y, r, el, fx, o) { magmaSplash(x, y, r * 0.8, o); return true; } },
    'Molten Fissure': {
      erupt(fs, x, y) {
        addFx(new Geyser(x, y, 0.5));
        droplets(x, y, 8, 3, 1.4);
        if (Math.random() < 0.5) addFx(new Crust(x, y, 0.45, 2.4), 'ground');
        if (Math.random() < 0.3) sfx('fire', 0.4);
        return true;
      },
    },
    'Napalm Zone': inferno,
  },
  hooks: { blast: [blastHook], area: [areaHook], status: [burningStatus] },
};
