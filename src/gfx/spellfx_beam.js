// Spell effects: beams, frost, blood and poison (docs/SPELL_FX.md). The layered laser, the orbital strike, the judgment
// ray, the rail shot's helix, the Prismatic Refractor, the life siphon, the freezing breath and the monsters' charged
// lasers (in the hostile language, fxkit HOSTILE); frost ferns, glassy ice shatters, the blizzard and frost bursts;
// blood drops, toxic pools, plague smoke and contagion.
import { G } from '../state.js';
import { spawn, addDecal, elem } from './vfx.js';
import { sfx } from '../core/audio.js';
import { camera } from '../core/view.js';
import { castOrigin } from './heldart.js';
import { lineTargets, Area } from '../game/hazards.js';
import { hit, kill } from '../game/combat.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { hexToRgb, spriteCanvas, frozen, makeCanvas } from '../core/util.js';
import { OPEN, addTiles, allOpen, rectClip } from './fxkit.js';
import { glow, hot, ring, streak, star, floorGlow, addFx, light, flash, fxN, deep, refractRing, shimmer, noise2, curl, puffSprite, Ribbon,
  rand, randi, TAU, clamp, isoX, isoY, ISO, R2PX, HW, HH, mixHex, easeOut, easeOut3, easeIn, lerp, HOSTILE, HOSTILE_DARK, HOSTILE_HOT } from './fxkit.js';

const ICE = ['#eafaff', '#9ad8ff', '#3a8ae0']; // ice shards over their life: they read blue on the bright floors, not white
const MIST = ['#d8f0ff', '#9ccaf0', '#6a9cd0'];
const RAINBOW = ['#ff3a30', '#ff9a20', '#ffe830', '#48ff60', '#30d8ff', '#4a60ff', '#c440ff'];
const roll = (d) => rand(d[0], d[1]);
/** a channel still running (BeamCh: its caster still holds it) */
const beamOn = (bm) => !bm.src.dead && bm.src.channel === bm && bm.t <= bm.dur;
const line = (ctx, ax, ay, bx, by) => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); };
const done = (ctx) => { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setLineDash([]); };
const gore = () => G.settings.gore !== 0;
const seen = (p) => p.z > 40 || visFloor(p.x, p.y); // a low particle's upd: gone once it drifts behind a front wall

// ================================================================ B1 the layered laser
// A dark underlay, a wide soft glow, a deep body with energy dashes scrolling out along it, a width pulse, a white
// core; a flare where it leaves the weapon and a churning impact at the far end, the brightest point of all.
const LASERS = {
  'Disintegrate Beam': { glow: '#c060ff', body: '#7a20e0', core: '#fff0ff', w: 7 },
  'Inferno Beam': { glow: '#ff8020', body: '#e03800', core: '#fff6c8', w: 8, scorch: true },
  'Prismatic Lance': { rainbow: true, glow: '#ffffff', body: '#8080ff', core: '#ffffff', w: 6 },
  'Lunar Flare': { glow: '#b8d0ff', body: '#5a6ad0', core: '#f6f8ff', w: 6 },
  'Annihilator Beam': { glow: '#80e0ff', body: '#1c60ff', core: '#ffffff', w: 10, scorch: true },
};
function hueOf(pal, t, k = 0) { return pal.rainbow ? RAINBOW[(((t * 10) | 0) + k) % 7] : pal.glow; }
export function drawLaser(ctx, ax, ay, bx, by, pal, t, a = 1, wm = 1) {
  const col = hueOf(pal, t), body = pal.rainbow ? deep(col, 0.35) : pal.body, w = pal.w * wm * (1 + 0.15 * Math.sin(t * 20));
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; // the dark underlay: the beam reads on a bright floor
  ctx.globalAlpha = 0.32 * a; ctx.strokeStyle = '#0a0412'; ctx.lineWidth = w * 3.1; line(ctx, ax, ay, bx, by);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.2 * a; ctx.strokeStyle = col; ctx.lineWidth = w * 3; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = body; ctx.lineWidth = w; line(ctx, ax, ay, bx, by);
  ctx.setLineDash([w * 2.4, w * 1.7]); ctx.lineDashOffset = -t * 460; // energy flowing out along it
  ctx.globalAlpha = 0.8 * a; ctx.strokeStyle = col; ctx.lineWidth = w * 0.6; line(ctx, ax, ay, bx, by);
  ctx.setLineDash([]);
  ctx.globalAlpha = a; ctx.strokeStyle = pal.core; ctx.lineWidth = Math.max(1.2, w * 0.26); line(ctx, ax, ay, bx, by);
  glow(ctx, ax, ay, w * 3.2, col, 0.8 * a); star(ctx, ax, ay, w * 2.2, '#ffffff', 0.75 * a, t * 5);
  glow(ctx, bx, by, w * 5.5, col, a); hot(ctx, bx, by, w * 2.3, '#ffffff', a); // the impact: the focal point
  for (let i = 0; i < 3; i++) streak(ctx, bx, by, w * (5 + 2.5 * Math.sin(t * 13 + i * 2)), 1.1, i ? hueOf(pal, t, i * 2) : '#ffffff', 0.7 * a, t * (5 + i * 3) + i * 2.1);
  done(ctx);
}
function laserTick(bm, dt, pal) {
  const [ox, oy, oz] = castOrigin(bm.src, bm.ang);
  for (const [ex, ey, a] of bm.ends) {
    const col = hueOf(pal, bm.t, randi(0, 6));
    for (let n = Math.random() * dt * 55; n > 0.5 || Math.random() < n; n--) { // sparks spraying back off the impact
      const aa = a + Math.PI + rand(-1.4, 1.4), s = rand(2, 5.5);
      spawn({ type: 'spark', x: ex, y: ey, z: 16, vx: Math.cos(aa) * s, vy: Math.sin(aa) * s, vz: rand(30, 150), g: 380, drag: 1, life: rand(0.2, 0.45), size: rand(1, 1.7), ramp: ['#ffffff', col, deep(col)], add: true });
      if (n < 1) break;
    }
    if (Math.random() < dt * 34) { // motes peeling off its sides
      const u = Math.random(), pa = a + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2, v = rand(0.3, 1);
      spawn({ type: 'ember', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, 16, u), vx: Math.cos(pa) * v, vy: Math.sin(pa) * v, vz: rand(-8, 26), drag: 1.5, life: rand(0.3, 0.6), size: rand(0.7, 1.3), ramp: ['#ffffff', col], add: true, seed: rand(9) });
    }
    if (pal.scorch && Math.random() < dt * 8) addDecal(ex + rand(-0.15, 0.15), ey + rand(-0.15, 0.15), 'rgba(16,8,6,0.6)', rand(0.18, 0.3), 'scorch', 0.7);
    light(ex, ey, 3.2, 1.3, 16, pal.glow); light((ox + ex) / 2, (oy + ey) / 2, 2.4, 0.7, 20, pal.glow);
  }
  return true;
}
const laserSkill = (pal) => ({
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawLaser(ctx, ax, ay, bx, by, pal, bm.t, Math.min(1, bm.t / 0.08)); return true; },
  beamTick: (bm, dt) => laserTick(bm, dt, pal),
});

// ================================================================ B2 the orbital strike
// The caster's beam turns into a thin targeting laser; a column of light falls from the top of the screen onto its
// end, follows the aim, scorches a trail on the floor, flares, and kicks up debris and smoke.
const ORB = { glow: '#ff7a20', body: '#d02800', core: '#ffe8c0', w: 2.2 };
class OrbitalColumn {
  constructor(bm) { const [x, y] = orbitalAt(bm); Object.assign(this, { bm, x, y, t: 0, fade: 0, add: false, lx: x, ly: y }); }
  update(dt) {
    this.t += dt;
    const bm = this.bm;
    if (beamOn(bm) && bm.ends[0]) {
      const [ex, ey] = orbitalAt(bm), k = Math.min(1, dt * 12);
      this.x += (ex - this.x) * k; this.y += (ey - this.y) * k;
      if (Math.hypot(this.x - this.lx, this.y - this.ly) > 0.28) { // the scorched trail it leaves
        this.lx = this.x; this.ly = this.y;
        addDecal(this.x + rand(-0.08, 0.08), this.y + rand(-0.08, 0.08), 'rgba(18,7,3,0.78)', rand(0.34, 0.46), 'scorch', 0.85);
        for (let i = 0; i < 3; i++) spawn({ type: 'ember', x: this.x + rand(-0.3, 0.3), y: this.y + rand(-0.3, 0.3), z: 1, vz: rand(2, 10), life: rand(0.9, 1.8), size: rand(0.8, 1.3), ramp: ['#ffe080', '#ff7020', '#a02000'], add: true, seed: rand(9), fl: 11 });
      }
      if (Math.random() < dt * 40) { const a = rand(TAU), s = rand(2, 5); spawn({ type: 'spark', x: this.x, y: this.y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 220), g: 420, drag: 0.6, life: rand(0.3, 0.6), size: rand(1, 1.8), ramp: ['#ffffff', '#ffb040', '#ff5010'], add: true }); }
      if (Math.random() < dt * 14) spawn({ type: 'shard', x: this.x, y: this.y, z: 2, vx: rand(-2, 2), vy: rand(-2, 2), vz: rand(90, 170), g: 420, life: rand(0.5, 0.8), size: rand(1.6, 2.6), color: '#2a1c14', rot: rand(TAU), vr: rand(-9, 9) });
      if (Math.random() < dt * 9) spawn({ type: 'puff', x: this.x + rand(-0.3, 0.3), y: this.y + rand(-0.3, 0.3), z: 6, vz: rand(18, 34), life: rand(1, 1.6), size: 6, size1: 18, ramp: ['#3a2a22', '#241a16', '#141010'], alpha: 0.45, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.6, 0.6) });
      light(this.x, this.y, 4.5, 1.6, 30, '#ff8030');
    } else this.fade += dt;
    return this.fade < 0.35;
  }
  draw(ctx) {
    const a = Math.min(1, this.t / 0.12) * (1 - this.fade / 0.35), t = this.t;
    const x = isoX(this.x, this.y), y = isoY(this.x, this.y), top = camera.viewRect().y0 - 60;
    const w = 20 * (1 + 0.1 * Math.sin(t * 31)) * (0.35 + 0.65 * easeOut(Math.min(1, t / 0.18)));
    shimmer(ctx, x - w * 2.2, y - 70, w * 4.4, 76, 2.2, t, 0.5); // the air over the strike boils
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.25 * a; ctx.strokeStyle = '#120402'; ctx.lineWidth = w * 2.6; line(ctx, x, top, x, y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16 * a; ctx.strokeStyle = '#ff7020'; ctx.lineWidth = w * 3.4; line(ctx, x, top, x, y);
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = '#d83000'; ctx.lineWidth = w; line(ctx, x, top, x, y);
    for (let i = 0; i < 7; i++) { // knots of light pouring down the shaft, quickening as they near the ground
      const u = ((t * 1.9 + i / 7) % 1), yy = top + (y - top) * u * u;
      glow(ctx, x, yy, w * (0.9 + 0.5 * u), '#ffc070', 0.55 * a * (0.4 + 0.6 * u));
    }
    floorGlow(ctx, x, y, w * 4.4, '#ff6010', 0.9 * a);
    for (let i = 0; i < 2; i++) { const k = ((t * 2.2 + i * 0.5) % 1); ring(ctx, x, y, w * (1 + k * 3.4), '#ffb060', (1 - k) * 0.8 * a); }
    for (let i = 0; i < 3; i++) streak(ctx, x, y - 4, w * (3.5 + Math.sin(t * 17 + i * 2)), 1.4, i ? '#ff9040' : '#ffffff', 0.6 * a, i * 1.05 + Math.sin(t * 3) * 0.2);
    done(ctx);
  }
  drawCore(ctx) {
    const a = Math.min(1, this.t / 0.12) * (1 - this.fade / 0.35), x = isoX(this.x, this.y), y = isoY(this.x, this.y), top = camera.viewRect().y0 - 60;
    ctx.globalAlpha = a; ctx.strokeStyle = '#fff4e0'; ctx.lineWidth = 5 + Math.sin(this.t * 40) * 1.2; ctx.lineCap = 'butt';
    line(ctx, x, top, x, y);
    hot(ctx, x, y, 16, '#ffffff', a);
    ctx.globalAlpha = 1;
  }
}
/** where the strike falls: on the aim, out along the beam (no further than its wall) */
function orbitalAt(bm) {
  const s = bm.src, e = bm.ends[0];
  if (!e) return [s.x, s.y];
  const L = Math.hypot(e[0] - s.x, e[1] - s.y), d = s.aim ? Math.min(L, Math.max(1, Math.hypot(s.aim[0] - s.x, s.aim[1] - s.y))) : L;
  return [s.x + Math.cos(bm.ang) * d, s.y + Math.sin(bm.ang) * d];
}
const orbitalSkill = {
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawLaser(ctx, ax, ay, bx, by, ORB, bm.t, 0.75 * Math.min(1, bm.t / 0.08)); return true; },
  beamTick: (bm) => {
    if (!bm.orbital) { bm.orbital = addFx(new OrbitalColumn(bm)); flash(0.05); sfx('explode', 0.5); }
    return true;
  },
};

// ================================================================ B3 the judgment ray
// A wide soft god-ray widening from the weapon, gold, its edges shimmering on noise, bands of light scrolling down its
// length, dust motes and a few feathers drifting in it, a radiant burst where it lands.
const SUN = { glow: '#ffd860', body: '#d89a10', core: '#fffbe8' };
export function drawSunray(ctx, ax, ay, bx, by, t, a = 1, wide = 1) {
  const len = Math.hypot(bx - ax, by - ay) || 1, nx = (bx - ax) / len, ny = (by - ay) / len, qx = -ny, qy = nx;
  const w0 = 4 * wide, w1 = 22 * wide, N = 14;
  ctx.globalCompositeOperation = 'lighter';
  for (const [wk, al] of [[1.7, 0.05], [1.15, 0.08], [0.6, 0.1]]) { // the soft body in three falling layers, its edges shimmering
    ctx.beginPath();
    for (let i = 0; i <= N; i++) { const u = i / N, h = lerp(w0, w1, u) * wk + noise2(u * 5 - t * 3, 1.7) * 4 * u; ctx[i ? 'lineTo' : 'moveTo'](ax + nx * len * u + qx * h, ay + ny * len * u + qy * h); }
    for (let i = N; i >= 0; i--) { const u = i / N, h = lerp(w0, w1, u) * wk + noise2(u * 5 - t * 3, 4.1) * 4 * u; ctx.lineTo(ax + nx * len * u - qx * h, ay + ny * len * u - qy * h); }
    ctx.closePath();
    const g = ctx.createLinearGradient(ax, ay, bx, by);
    g.addColorStop(0, `rgba(255,236,170,${0.5 * a})`); g.addColorStop(0.15, `rgba(255,220,120,${0.85 * a})`); g.addColorStop(0.75, `rgba(255,200,80,${0.6 * a})`); g.addColorStop(1, `rgba(255,170,40,${0.15 * a})`);
    ctx.globalAlpha = al * 4; ctx.fillStyle = g; ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) { // thin rays fanning inside it, flickering
    const s = (i / 4 - 0.5) * 1.6, f = 0.5 + 0.5 * noise2(t * 4 + i * 3.1, 9.2);
    ctx.globalAlpha = (0.15 + 0.35 * f) * a; ctx.strokeStyle = '#fff2c0'; ctx.lineWidth = 1.2 + f * 1.4;
    line(ctx, ax + qx * s * w0, ay + qy * s * w0, bx + qx * s * w1, by + qy * s * w1);
  }
  ctx.setLineDash([10, 34]); ctx.lineDashOffset = -t * 320; // bands of light running down it
  ctx.globalAlpha = 0.3 * a; ctx.strokeStyle = '#fff6d0'; ctx.lineWidth = 10 * wide; line(ctx, ax, ay, bx, by);
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.6 * a; ctx.strokeStyle = '#ffc840'; ctx.lineWidth = 6 * wide; line(ctx, ax, ay, bx, by);
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#fffdf0'; ctx.lineWidth = 2.2 * wide; line(ctx, ax, ay, bx, by);
  glow(ctx, ax, ay, 12 * wide, '#ffe080', 0.6 * a);
  floorGlow(ctx, bx, by + 12, 70 * wide, '#ffc040', 0.6 * a);
  glow(ctx, bx, by, 34 * wide, '#ffe070', a);
  for (let i = 0; i < 4; i++) streak(ctx, bx, by, 60 * wide * (0.7 + 0.3 * Math.sin(t * 6 + i)), 1.2, '#fff0b0', 0.55 * a, (i * Math.PI) / 4 + t * 0.6);
  star(ctx, bx, by, 26 * wide, '#ffffff', a, t * 1.5);
  done(ctx);
}
function sunTick(bm, dt, wide) {
  const [ox, oy, oz] = castOrigin(bm.src, bm.ang);
  for (const [ex, ey, a] of bm.ends) {
    if (Math.random() < dt * 40 * wide) { // dust motes hanging in the light
      const u = Math.random(), off = rand(-0.4, 0.4) * u * wide, pa = a + Math.PI / 2;
      spawn({ type: 'ember', x: lerp(ox, ex, u) + Math.cos(pa) * off, y: lerp(oy, ey, u) + Math.sin(pa) * off, z: lerp(oz, 16, u) + rand(-6, 6), vx: rand(-0.15, 0.15), vy: rand(-0.15, 0.15), vz: rand(-6, 10), life: rand(0.7, 1.3), size: rand(0.5, 1), ramp: ['#fffbe0', '#ffd860'], add: true, seed: rand(9), fl: 7 });
    }
    if (Math.random() < dt * 2.5) { // a feather now and then
      const u = rand(0.3, 1);
      spawn({ type: 'flake', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, 16, u) + 10, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: -12, g: 0, life: rand(1, 1.6), size: rand(2.2, 3), long: 2.4, color: '#fffaf0', rot: rand(TAU), vr: rand(-3, 3), alpha: 0.85 });
    }
    light(ex, ey, 4, 1.3, 16, SUN.glow); light((ox + ex) / 2, (oy + ey) / 2, 3, 0.8, 20, SUN.glow);
  }
  return true;
}
const sunSkill = (wide = 1) => ({
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawSunray(ctx, ax, ay, bx, by, bm.t, Math.min(1, bm.t / 0.1), wide); return true; },
  beamTick: (bm, dt) => sunTick(bm, dt, wide),
});

// ================================================================ shared strokes and edges
// The seen floor: the walls stand on the floor's edges and rise ~94 world px (the packs' slices), so a front wall (on
// a floor tile's +x / +y edge) stands over the floor behind it on screen; a front, a ring or a splat drawn at its foot
// shows on its face. The renderer fades a front wall over anyone behind it, so the ground marks only keep off the floor
// right at a front wall's foot (OCC: the tiles whose wall stands over a floor tile there, and the half of its diamond
// each covers: 1 the left, 2 the right, 3 both); a monster's beam end keeps off all of it (hiddenAt) unless someone
// stands there.
const WALL_H = 92, OCC = [[0, 1, 1], [1, 0, 2], [1, 1, 3], [1, 2, 1], [2, 1, 2], [2, 2, 3]];
function hiddenAt(m, x, y, z = 0) { // is the floor point (x, y), z px up, behind a front wall on screen?
  const sx = x - y, sy = (x + y) * HH, tx = Math.floor(x), ty = Math.floor(y);
  for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) {
    if (Math.abs(a - b) > 2) continue;
    const i = tx + a, j = ty + b;
    if (!m.isFloor(i + 0.5, j + 0.5)) continue;
    if (!m.isFloor(i + 0.5, j + 1.5)) { const u = sx + j + 1; if (u >= i && u <= i + 1) { const d = (u + j + 1) * HH - sy; if (d >= 0 && d <= WALL_H - z) return true; } } // its +y edge
    if (!m.isFloor(i + 1.5, j + 0.5)) { const v = i + 1 - sx; if (v >= j && v <= j + 1) { const d = (i + 1 + v) * HH - sy; if (d >= 0 && d <= WALL_H - z) return true; } } // its +x edge
  }
  return false;
}
let visW = null, visMap = null, visM = null;
const visCache = new Map();
function tileMask(m, tx, ty) { // 3: not seen at all; bit 1 its left half hidden, bit 2 its right
  if (G.world !== visW || m !== visMap) { visW = G.world; visMap = m; visM = new Uint8Array(m.w * m.h); visCache.clear(); }
  if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return 3;
  const k = ty * m.w + tx;
  if (!visM[k]) { let h = m.isFloor(tx + 0.5, ty + 0.5) ? 0 : 3; for (const [a, b, q] of OCC) if (!(h & q) && !m.isFloor(tx + a + 0.5, ty + b + 0.5)) h |= q; visM[k] = 1 + h; }
  return visM[k] - 1;
}
function visFloor(x, y) {
  const m = G.world && G.world.map;
  if (!m) return true;
  const tx = Math.floor(x), ty = Math.floor(y);
  return !(tileMask(m, tx, ty) & (x - tx < y - ty ? 1 : 2));
}
function visPath(x, y, r) { // the clip's Path2D; OPEN: nothing to cut
  const m = G.world && G.world.map;
  if (!m) return null;
  tileMask(m, 0, 0);
  const key = `${Math.round(x * 4)},${Math.round(y * 4)},${Math.round(r * 4)}`;
  let p = visCache.get(key);
  if (p) return p;
  if (allOpen(x, y, r, (tx, ty) => !tileMask(m, tx, ty))) p = OPEN;
  else if (!(p = visRect(m, x, y, r, null))) { p = new Path2D(); visTiles(p, m, x, y, r, null); }
  if (visCache.size > 96) visCache.clear();
  visCache.set(key, p);
  return p;
}
/** the seen floor tiles within r of (x, y) (of the set `only`, where given): whole ones merged, half-hidden ones halved */
function visRect(m, x, y, r, only) { // a plain rectangle of it, where it is one
  const has = (tx, ty) => (!only || only.has(ty * 100003 + tx)) && !tileMask(m, tx, ty);
  return rectClip(x, y, r, has);
}
function visTiles(p, m, x, y, r, only) {
  const R = Math.ceil(r + 1.5), cx = Math.floor(x), cy = Math.floor(y), lim = (r + 1.2) * (r + 1.2);
  const mask = (tx, ty) => ((tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 > lim || (only && !only.has(ty * 100003 + tx)) ? 3 : tileMask(m, tx, ty));
  addTiles(p, (tx, ty) => !mask(tx, ty), cx - R, cy - R, cx + R, cy + R);
  for (let ty = cy - R; ty <= cy + R; ty++) for (let tx = cx - R; tx <= cx + R; tx++) {
    const h = mask(tx, ty), px = isoX(tx, ty), py = isoY(tx, ty);
    if (h !== 1 && h !== 2) continue;
    p.moveTo(px, py - 0.6);
    if (h !== 2) p.lineTo(px + HW + 0.6, py + HH);
    p.lineTo(px, py + 2 * HH + 0.6);
    if (h !== 1) p.lineTo(px - HW - 0.6, py + HH);
    p.closePath();
  }
}
/** draw fn(ctx) clipped to the seen floor within r tiles of (x, y) */
function onVis(ctx, x, y, r, fn) {
  const p = visPath(x, y, r);
  if (!p) return fn(ctx);
  ctx.save(); if (p !== OPEN) ctx.clip(p); fn(ctx); ctx.restore();
}
/** the patchy rime round a ring as one conic gradient (it was 64 strokes a band, every frame) */
function rimeSweep(ctx, N, seed, row, col, al) {
  const g = ctx.createConicGradient(0, 0, 0), [r, gr, b] = hexToRgb(col);
  for (let i = 0; i <= N; i++) { const v = noise2((i % N) * 0.42 + seed, row), a = v < -0.2 ? 0 : al * Math.min(1, (v + 0.2) * 2.2); g.addColorStop(i / N, `rgba(${r},${gr},${b},${a.toFixed(3)})`); }
  return g;
}
/** how far a beam from (x, y) along ang shows before its end goes behind a front wall (L: its reach to the wall) */
function visLen(x, y, ang, L) {
  const c = Math.cos(ang), s = Math.sin(ang), w = G.world, m = w && w.map;
  if (!m) return L;
  const cut = (d) => { const ex = x + c * d, ey = y + s * d; return w.creatures.some((q) => !q.dead && Math.hypot(q.x - ex, q.y - ey) < (q.isPlayer ? 2.2 : 1.3)); }; // a wall over someone is cut away
  if (cut(L)) return L;
  let d = L;
  while (d > 1 && (!visFloor(x + c * d, y + s * d) || hiddenAt(m, x + c * d, y + s * d, 6))) d -= 0.15;
  return d;
}
/** a polyline (flat px list) stroked in runs of whole-pixel widths: wf(u) is the width at u (0..1 along it) */
function taper(ctx, p, wf, dy = 0, extra = 0) {
  const n = p.length / 2 - 1, W = (i) => Math.max(1, Math.round(wf((i + 0.5) / n))) + extra;
  let i = 0;
  while (i < n) {
    const w = W(i);
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[i * 2], p[i * 2 + 1] + dy);
    while (i < n && W(i) === w) { i++; ctx.lineTo(p[i * 2], p[i * 2 + 1] + dy); }
    ctx.stroke();
  }
}
/** how far the floor runs from (x, y) at n angles round it: a ring clipped to it stops at the walls, never crosses them */
function reachRound(x, y, R, n = 48) {
  const map = G.world && G.world.map, out = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) out[i] = map ? map.rayLength(x, y, (i / n) * TAU, R + 0.4) : R + 1;
  return out;
}
/** a ring of R tiles round (x, y), traced only where the floor reaches (reach: reachRound); wob: a noise wobble of the
 *  radius (an organic edge). Builds the path; the caller strokes it. */
function floorRingPath(ctx, x, y, R, reach, wob = 0, seed = 0, jag = 0) {
  const n = reach.length - 1;
  ctx.beginPath();
  let on = false;
  for (let i = 0; i <= n; i++) {
    const q = (i / n) * TAU, rr = R * (1 + (wob ? wob * noise2(Math.cos(q) * 1.7 + seed, Math.sin(q) * 1.7) : 0) + (i % 3 === 1 && i < n ? jag * (0.4 + 0.6 * Math.abs(noise2(i * 0.9, seed + 5))) : 0)), tx = x + Math.cos(q) * rr, ty = y + Math.sin(q) * rr;
    const f = rr <= reach[i] + 0.15;
    if (f) ctx[on ? 'lineTo' : 'moveTo'](isoX(tx, ty), isoY(tx, ty));
    on = f;
  }
}
/** a blotchy edge of R tiles: thick and thin by turns on noise, over a dark underline, stopping at walls */
function blotchRing(ctx, x, y, R, reach, seed, a, col, dark, wmax = 3) {
  const n = reach.length - 1, P = [];
  for (let i = 0; i <= n; i++) {
    const q = (i / n) * TAU, rr = R * (1 + 0.07 * noise2(Math.cos(q) * 1.8 + seed, Math.sin(q) * 1.8)), tx = x + Math.cos(q) * rr, ty = y + Math.sin(q) * rr;
    P.push(isoX(tx, ty), isoY(tx, ty), rr <= reach[i] + 0.15);
  }
  ctx.lineCap = 'round';
  for (const [c, dy, extra, al] of [[dark, 1, 1, 0.55], [col, 0, 0, 0.85]]) {
    ctx.strokeStyle = c; ctx.globalAlpha = a * al;
    for (let i = 0; i < n; i++) {
      if (!P[i * 3 + 2] || !P[i * 3 + 5]) continue;
      ctx.lineWidth = Math.max(1, Math.round(wmax * (0.5 + 0.5 * noise2(i * 0.45, seed + 9)))) + extra;
      ctx.beginPath(); ctx.moveTo(P[i * 3], P[i * 3 + 1] + dy); ctx.lineTo(P[i * 3 + 3], P[i * 3 + 4] + dy); ctx.stroke();
    }
  }
}
/** a glossy drop of blood at (x, y) px heading along d (radians), s px across, its tail st times s behind */
function drawDrop(ctx, x, y, d, s, st, a) {
  const c = Math.cos(d), sn = Math.sin(d), tx = x - c * s * st, ty = y - sn * s * st, mx = x - c * s * st * 0.45, my = y - sn * s * st * 0.45;
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a;
  ctx.beginPath(); ctx.arc(x, y, s, d - Math.PI / 2, d + Math.PI / 2);
  ctx.quadraticCurveTo(mx - sn * s * 0.55, my + c * s * 0.55, tx, ty);
  ctx.quadraticCurveTo(mx + sn * s * 0.55, my - c * s * 0.55, x + sn * s, y - c * s);
  ctx.fillStyle = '#5a0008'; ctx.fill();
  ctx.globalAlpha = 0.55 * a; ctx.strokeStyle = '#140002'; ctx.lineWidth = 1; ctx.stroke();
  ctx.globalAlpha = 0.8 * a; ctx.fillStyle = '#8e0c16'; ctx.beginPath(); ctx.arc(x - c * s * 0.15 - s * 0.12, y - sn * s * 0.15 - s * 0.18, s * 0.58, 0, TAU); ctx.fill();
  ctx.globalAlpha = a; ctx.fillStyle = '#ffd6d6'; ctx.beginPath(); ctx.arc(x + c * s * 0.2 - s * 0.32, y + sn * s * 0.2 - s * 0.38, Math.max(0.7, s * 0.2), 0, TAU); ctx.fill();
}

// ================================================================ B4 the rail shot
// A white-hot line tapering from the muzzle, wound with a double helix of two cyan strands corkscrewing out (their phase
// and reach wandering on noise), a flash cone and rings standing across the barrel, a punch-through flare at the far
// end; it leaves an ionised trail that breaks up into motes.
export function drawRail(ctx, ax, ay, bx, by, t, a = 1) {
  const len = Math.hypot(bx - ax, by - ay) || 1, nx = (bx - ax) / len, ny = (by - ay) / len, qx = -ny, qy = nx, ang = Math.atan2(ny, nx);
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.3 * a; ctx.strokeStyle = '#02080e'; ctx.lineWidth = 12; line(ctx, ax, ay, bx, by);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.2 * a; ctx.strokeStyle = '#40c8ff'; ctx.lineWidth = 14; line(ctx, ax, ay, bx, by);
  ctx.lineCap = 'butt';
  for (let c = 0; c < 4; c++) { // the body and core taper from the muzzle out
    const x0 = ax + nx * len * c / 4, y0 = ay + ny * len * c / 4, x1 = ax + nx * len * (c + 1) / 4, y1 = ay + ny * len * (c + 1) / 4;
    ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#1878ff'; ctx.lineWidth = 5 - c; line(ctx, x0, y0, x1, y1);
    ctx.globalAlpha = a; ctx.strokeStyle = '#e8fcff'; ctx.lineWidth = c < 2 ? 2 : 1; line(ctx, x0, y0, x1, y1);
  }
  const n = Math.max(14, (len / 6) | 0), T = Math.floor(t * 30) / 30; // the ions crackle in steps, not a smooth slide
  for (let s = 0; s < 3; s++) { // two strands and a stray: each turn its own reach and pitch, kinked, torn into pieces
    let px = ax, py = ay, gap = false;
    for (let i = 1; i <= n; i++) {
      const u = i / n, ph = u * len * (0.07 + 0.03 * noise2(s * 3.1, T * 2)) - T * 24 + s * 2.3 + noise2(u * 4 + T * 3, s * 4.3) * 2.2;
      const amp = (s < 2 ? 7 : 4) * Math.min(1, u * 5) * (0.3 + 1.1 * Math.abs(noise2(u * 6.5 - T * 5, 7 + s))), c = Math.cos(ph);
      const kink = noise2(u * 31 + T * 47, 11 + s) * 2.6; // the crackle off the curve
      const x = ax + nx * len * u + qx * (Math.sin(ph) * amp + kink), y = ay + ny * len * u + qy * (Math.sin(ph) * amp + kink);
      const torn = noise2(u * 8.3 - T * 7, 21 + s * 5) > (s < 2 ? 0.28 : 0.05) || (s === 2 && u > 0.6);
      if (!torn && !gap) {
        ctx.globalAlpha = a * (0.3 + 0.6 * Math.max(0, c)) * (1 - 0.45 * u) * (s < 2 ? 1 : 0.6); ctx.strokeStyle = c > 0 ? '#d8faff' : '#2a90f0'; ctx.lineWidth = c > 0.3 && u < 0.6 && s < 2 ? 2 : 1;
        line(ctx, px, py, x, y);
      }
      gap = torn; px = x; py = y;
    }
  }
  // the muzzle: a flash cone thrown forward, and rings standing across the barrel, running out along it
  const fl = 22 + 8 * noise2(t * 30, 1.3), g = ctx.createLinearGradient(ax, ay, ax + nx * fl, ay + ny * fl);
  g.addColorStop(0, 'rgba(110,200,255,0.55)'); g.addColorStop(0.4, 'rgba(40,140,255,0.35)'); g.addColorStop(1, 'rgba(24,100,255,0)'); // (cool, never white over the gunner)
  ctx.globalAlpha = a; ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(ax - nx * 2 + qx * 2, ay - ny * 2 + qy * 2); ctx.lineTo(ax + nx * fl + qx * 9, ay + ny * fl + qy * 9); ctx.lineTo(ax + nx * fl * 1.2, ay + ny * fl * 1.2);
  ctx.lineTo(ax + nx * fl - qx * 9, ay + ny * fl - qy * 9); ctx.lineTo(ax - nx * 2 - qx * 2, ay - ny * 2 - qy * 2); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 2; i++) {
    const k = (t * 3.2 + i * 0.5) % 1, d = 5 + k * 28, R = 6 + k * 10;
    ctx.globalAlpha = (1 - k) * 0.9 * a; ctx.strokeStyle = '#7ad8ff'; ctx.lineWidth = k < 0.5 ? 2 : 1;
    ctx.beginPath(); ctx.ellipse(ax + nx * d, ay + ny * d, R * 0.32, R, ang, 0, TAU); ctx.stroke();
  }
  glow(ctx, ax, ay, 8, '#1a70e0', 0.5 * a);
  streak(ctx, bx, by, 64, 1.6, '#a8ecff', 0.8 * a, ang + Math.PI / 2); // the punch-through
  glow(ctx, bx, by, 24, '#2a90ff', a); star(ctx, bx, by, 16, '#ffffff', 0.9 * a, t * 6);
  done(ctx);
}
class RailTrail { // the ionised trail after the shot: the line fades, the helix loosens, motes break off
  constructor(ox, oy, oz, ex, ey, ez = 16, dur = 0.4) {
    Object.assign(this, { t: 0, dur, add: true, ax: isoX(ox, oy), ay: isoY(ox, oy) - oz, bx: isoX(ex, ey), by: isoY(ex, ey) - ez });
    for (let i = 0; i < fxN(26); i++) { const u = Math.random(); spawn({ type: 'ember', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, ez, u) + rand(-4, 4), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(4, 18), drag: 1, life: rand(0.4, 0.9), size: rand(0.6, 1.2), ramp: ['#ffffff', '#7ae0ff', '#2060ff'], add: true, seed: rand(9) }); }
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, a = (1 - k) * (1 - k);
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    ctx.globalAlpha = 0.45 * a; ctx.strokeStyle = '#2a90ff'; ctx.lineWidth = 6 + k * 10; line(ctx, this.ax, this.ay, this.bx, this.by);
    ctx.globalAlpha = a; ctx.strokeStyle = '#bff2ff'; ctx.lineWidth = 1; line(ctx, this.ax, this.ay, this.bx, this.by);
    done(ctx);
  }
}
const railSkill = {
  beamDraw: (ctx, bm, ax, ay, bx, by) => { drawRail(ctx, ax, ay, bx, by, bm.t, Math.min(1, bm.t / 0.05)); return true; },
  beamTick: (bm, dt) => {
    const [ox, oy, oz] = castOrigin(bm.src, bm.ang);
    if (!bm.railFx) bm.railFx = addFx({ t: 0, update(d) { this.t += d; if (beamOn(bm)) { const e = bm.ends[0]; if (e) this.last = [...castOrigin(bm.src, bm.ang), e[0], e[1]]; return true; } if (this.last) addFx(new RailTrail(...this.last)); return false; }, draw() {} });
    for (const [ex, ey] of bm.ends) {
      if (Math.random() < dt * 30) { const u = Math.random(); spawn({ type: 'ember', x: lerp(ox, ex, u), y: lerp(oy, ey, u), z: lerp(oz, 16, u), vz: rand(2, 12), life: rand(0.35, 0.7), size: rand(0.6, 1.1), ramp: ['#ffffff', '#7ae0ff'], add: true, seed: rand(9) }); }
      if (Math.random() < dt * 40) { const a = rand(TAU), s = rand(2, 4); spawn({ type: 'spark', x: ex, y: ey, z: 16, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 140), g: 400, life: rand(0.2, 0.4), size: 1.2, ramp: ['#ffffff', '#60d0ff'], add: true }); }
      light(ex, ey, 3, 1.2, 16, '#60d0ff'); light((ox + ex) / 2, (oy + ey) / 2, 2.4, 0.7, 20, '#60d0ff');
    }
    return true;
  },
  beamHit: (bm, ox, oy, ex, ey, oz = 26) => { addFx(new RailShot(ox, oy, oz, ex, ey)); return true; },
};
class RailShot { // an instant rail shot: the helix line for a few frames, then its ionised trail
  constructor(ox, oy, oz, ex, ey) { Object.assign(this, { ox, oy, oz, ex, ey, t: 0, dur: 0.12, add: true }); light(ex, ey, 3.5, 1.4, 16, '#60d0ff'); }
  update(dt) { this.t += dt; if (this.t >= this.dur) { addFx(new RailTrail(this.ox, this.oy, this.oz, this.ex, this.ey)); return false; } return true; }
  draw(ctx) { drawRail(ctx, isoX(this.ox, this.oy), isoY(this.ox, this.oy) - this.oz, isoX(this.ex, this.ey), isoY(this.ex, this.ey) - 16, this.t, 1); }
}

// ================================================================ B5 the Prismatic Refractor
// A spinning faceted crystal (a hexagonal bipyramid, its facets lit from the upper left, gem glints orbiting it); on the
// first foe it strikes, the light it carries splits into seven gem-toned rays of differing reach fanning forward, each
// widening as it disperses and a hit on whatever stands on it.
const GEMS = ['#d8104a', '#f07214', '#f2c01c', '#14b45e', '#12a8d0', '#2a4ae6', '#9228d8']; // ruby, fire opal, citrine, emerald, aquamarine, sapphire, amethyst
const RAY_LEN = [0.66, 0.86, 1.02, 1.1, 0.94, 0.78, 0.6]; // the middle rays reach furthest
function drawPrism(ctx, x, y, a, s, E, t) {
  const r = 12 * s, spin = t * 5;
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, y, r * 2.2, '#6a50d0', 0.4);
  for (let i = 0; i < 3; i++) glow(ctx, x + Math.cos(spin * 1.3 + i * 2.1) * r * 1.1, y + Math.sin(spin * 1.3 + i * 2.1) * r * 0.6, r * 0.6, GEMS[(i * 2 + ((t * 6) | 0)) % 7], 0.45);
  ctx.globalCompositeOperation = 'source-over';
  const pts = [];
  for (let i = 0; i < 6; i++) { const q = spin + (i * TAU) / 6; pts.push([x + Math.cos(q) * r * 0.64, y + Math.sin(q) * r * 0.26 - r * 0.08]); }
  const top = [x, y - r * 0.92], bot = [x, y + r * 1.12];
  ctx.lineJoin = 'round';
  for (const near of [false, true]) for (let i = 0; i < 6; i++) { // back facets first (seen through the glass), then the near ones
    const mid = spin + ((i + 0.5) * TAU) / 6;
    if (Math.sin(mid) > 0 !== near) continue;
    const p = pts[i], q = pts[(i + 1) % 6], lit = 0.5 + 0.5 * Math.cos(mid + 2.4);
    for (const [tip, up] of [[top, 1], [bot, 0]]) {
      const v = up ? lit : lit * 0.55;
      ctx.fillStyle = mixHex(mixHex('#1c1450', '#eef2ff', v), GEMS[(i + up * 3 + ((t * 2) | 0)) % 7], 0.22);
      ctx.globalAlpha = near ? 0.92 : 0.55;
      ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill();
      if (near) { ctx.globalAlpha = 0.7; ctx.strokeStyle = '#120626'; ctx.lineWidth = 1; ctx.stroke(); }
      if (near && up && lit > 0.8) { ctx.globalAlpha = 0.95; ctx.strokeStyle = '#ffffff'; line(ctx, tip[0], tip[1], p[0], p[1]); } // the lit edge
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  hot(ctx, x, y + r * 0.05, r * 0.42, '#f4eeff', 0.8);
  const g = pts[((t * 4) | 0) % 6];
  star(ctx, g[0], g[1], r * 1.1, GEMS[((t * 7) | 0) % 7], 0.9, t * 3);
  done(ctx);
}
class Refraction {
  constructor(x, y, rays, base) {
    Object.assign(this, { x, y, rays, base, t: 0, dur: 0.42, add: true });
    const bx = x - Math.cos(base) * 1.7, by = y - Math.sin(base) * 1.7;
    this.in = [isoX(bx, by), isoY(bx, by) - 26]; this.at = [isoX(x, y), isoY(x, y) - 26];
    for (const r of rays) { r.px = [isoX(r.ex, r.ey), isoY(r.ex, r.ey) - 16]; r.hi = mixHex(r.col, '#ffffff', 0.55); r.rot = rand(TAU); r.tw = rand(TAU); }
    light(x, y, 3.5, 1.4, 26, '#e0d8ff');
    for (let i = 0; i < fxN(18); i++) { const c = GEMS[i % 7], q = base + rand(-0.8, 0.8), v = rand(1.5, 4); spawn({ type: 'ember', x, y, z: 26, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(-20, 50), drag: 2, life: rand(0.25, 0.55), size: rand(0.8, 1.4), ramp: [mixHex(c, '#ffffff', 0.5), c], add: true, seed: i }); }
  }
  update(dt) {
    this.t += dt;
    if (this.t < 0.22) for (const r of this.rays) light(lerp(this.x, r.ex, 0.6), lerp(this.y, r.ey, 0.6), 1.8, 0.6, 18, r.col);
    return this.t < this.dur;
  }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.12 ? 1 : 1 - (k - 0.12) / 0.88, grow = easeOut3(Math.min(1, this.t / 0.08));
    const [sx, sy] = this.at;
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.35 * a; ctx.strokeStyle = '#a090ff'; ctx.lineWidth = 7; line(ctx, this.in[0], this.in[1], sx, sy); // the white light coming in
    ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#f2eeff'; ctx.lineWidth = 2; line(ctx, this.in[0], this.in[1], sx, sy);
    for (const r of this.rays) {
      const bx = lerp(sx, r.px[0], grow), by = lerp(sy, r.px[1], grow);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.28 * a; ctx.strokeStyle = '#0a0418'; ctx.lineWidth = 4; line(ctx, sx, sy + 2, bx, by + 2);
      ctx.globalCompositeOperation = 'lighter';
      for (let c = 0; c < 4; c++) { // the ray widens as its light disperses, and fades toward its end
        const x0 = lerp(sx, bx, c / 4), y0 = lerp(sy, by, c / 4), x1 = lerp(sx, bx, (c + 1) / 4), y1 = lerp(sy, by, (c + 1) / 4), al = a * (1 - c * 0.2);
        ctx.globalAlpha = 0.22 * al; ctx.strokeStyle = r.col; ctx.lineWidth = 5 + c * 3; line(ctx, x0, y0, x1, y1);
        ctx.globalAlpha = 0.95 * al; ctx.lineWidth = c < 2 ? 2 : 3; line(ctx, x0, y0, x1, y1);
        if (c < 2) { ctx.globalAlpha = 0.7 * al; ctx.strokeStyle = r.hi; ctx.lineWidth = 1; line(ctx, x0, y0, x1, y1); }
      }
      if (grow >= 1) { const tw = 0.5 + 0.5 * Math.sin(this.t * 30 + r.tw); glow(ctx, bx, by, 9, r.col, 0.75 * a); star(ctx, bx, by, 6 + 5 * tw, r.hi, 0.8 * a, r.rot); }
    }
    for (let i = 0; i < 3; i++) glow(ctx, sx + (i - 1) * 2.5, sy, 16, [GEMS[0], GEMS[3], GEMS[5]][i], 0.4 * a); // a chromatic split
    star(ctx, sx, sy, 12 * (1 + k), '#f4eeff', 0.8 * a, this.base);
    done(ctx);
  }
  drawCore(ctx) { const a = 1 - this.t / this.dur; hot(ctx, this.at[0], this.at[1], 8, '#ffffff', a); ctx.globalAlpha = 1; }
}
/** split the crystal's light at (x, y): 7 rays over ~70 degrees ahead of `base`, 4-6.6 tiles each (the middle ones
 *  longest), a hit each (2 at most per foe) */
export function refract(w, src, team, x, y, base, dmg, o, skip) {
  const rays = [], hits = new Map();
  for (let i = 0; i < 7; i++) {
    const a = base + (i / 6 - 0.5) * 1.22, L = w.map.rayLength(x, y, a, 6 * RAY_LEN[i] * rand(0.92, 1.06)), ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L;
    rays.push({ ex, ey, col: GEMS[i] });
    if (!src || !dmg) continue;
    for (const c of lineTargets(w, team, x, y, ex, ey, 0.45)) {
      if (skip && skip.has(c.id)) continue;
      const n = hits.get(c) || 0;
      if (n >= 2 || c.dead) continue;
      hits.set(c, n + 1);
      hit(src, c, roll(dmg) * 0.5, 'arcane', { ...o, ang: a });
    }
  }
  addFx(new Refraction(x, y, rays, base));
  sfx('arcane', 0.8);
}
const refractorSkill = {
  projTick: (pr) => {
    if (pr.refracted || !pr.hitSet.size) return;
    pr.refracted = true;
    refract(pr.world, pr.src, pr.team, pr.x, pr.y, Math.atan2(pr.vy, pr.vx), pr.dmg, pr.o, pr.hitSet);
  },
};

// ================================================================ B6 the life siphon
// Two dark-red strands wandering on noise from the victim to the caster, thick at the victim and thinning toward the
// hand over a dark underline, glossy blood drops running along them, a pulse at the caster as each one arrives.
function siphonVictim(bm) {
  const s = bm.src, e = bm.ends[0];
  if (!e) return null;
  const L = lineTargets(bm.world, bm.team, s.x, s.y, e[0], e[1], 0.55);
  let best = null, bd = 1e9;
  for (const c of L) { const d = (c.x - s.x) ** 2 + (c.y - s.y) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}
const siphonPt = (ax, ay, vx, vy, u, t, ph) => { // a point on a strand, u = 0 at the caster
  const len = Math.hypot(vx - ax, vy - ay) || 1, qx = -(vy - ay) / len, qy = (vx - ax) / len;
  const off = (noise2(u * 2.6 - t * 1.9, ph) * 7 + Math.sin(u * 8 - t * 10 + ph + noise2(t * 1.3, ph + 3) * 2.5) * 2.5) * Math.sin(u * Math.PI);
  return [lerp(ax, vx, u) + qx * off, lerp(ay, vy, u) + qy * off];
};
const siphonSkill = {
  beamTick: (bm, dt) => {
    const v = siphonVictim(bm);
    bm.vic = v;
    bm.drops = bm.drops || [];
    if ((bm.dropT = (bm.dropT || 0) - dt) <= 0 && v) { bm.dropT = rand(0.06, 0.11); bm.drops.push({ u: 1, sp: rand(1.6, 2.4), s: rand(2.2, 3.2) }); }
    for (let i = bm.drops.length - 1; i >= 0; i--) { const d = bm.drops[i]; d.u -= d.sp * dt; if (d.u <= 0) { bm.drops.splice(i, 1); bm.pulse = 1; } }
    bm.pulse = Math.max(0, (bm.pulse || 0) - dt * 4);
    const s = bm.src;
    if (v) {
      light(v.x, v.y, 2.5, 1, 26, '#ff2020');
      if (Math.random() < dt * 10) { if (gore()) spawn({ type: 'blood', x: v.x, y: v.y, z: 26, vx: rand(-1, 1), vy: rand(-1, 1), vz: rand(10, 50), g: 260, life: 1, size: rand(1.2, 2), color: v.bloodColor || '#8a0b08' }); }
    }
    if (bm.pulse > 0.9) for (let i = 0; i < 3; i++) spawn({ type: 'ember', x: s.x + rand(-0.2, 0.2), y: s.y + rand(-0.2, 0.2), z: rand(18, 40), vz: rand(10, 30), life: 0.5, size: 1, ramp: ['#ffb0b0', '#ff2020'], add: true, seed: i });
    light(s.x, s.y, 2.2, 0.7 + 0.5 * bm.pulse, 26, '#ff3030');
    return true;
  },
  beamDraw: (ctx, bm, ax, ay, bx, by) => {
    const v = bm.vic, t = bm.t, a = Math.min(1, t / 0.12);
    const vx = v ? isoX(v.x, v.y) : bx, vy = v ? isoY(v.x, v.y) - 26 : by, n = 20;
    const strand = (ph) => { const p = []; for (let i = 0; i <= n; i++) p.push(...siphonPt(ax, ay, vx, vy, i / n, t, ph)); return p; };
    const s0 = strand(0), s1 = strand(2.4);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#1a0004'; // the dark underline
    ctx.globalAlpha = 0.6 * a; taper(ctx, s0, (u) => 1.5 + 3 * u, 1, 2);
    ctx.globalAlpha = 0.45 * a; taper(ctx, s1, (u) => 1 + 1.5 * u, 1, 1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.95 * a; ctx.strokeStyle = '#a00c1c'; taper(ctx, s0, (u) => 1.5 + 3 * u);
    ctx.globalAlpha = 0.8 * a; ctx.strokeStyle = '#d01a28'; taper(ctx, s1, (u) => 1 + 1.5 * u);
    ctx.globalAlpha = 0.7 * a; ctx.strokeStyle = '#ff9a9a'; taper(ctx, s0.slice(n), () => 1); // a bright thread along the victim's half
    for (const d of bm.drops || []) { // glossy drops running to the caster
      const [x, y] = siphonPt(ax, ay, vx, vy, d.u, t, 0), [x2, y2] = siphonPt(ax, ay, vx, vy, Math.max(0, d.u - 0.04), t, 0);
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, 8, '#c01020', 0.5 * a);
      drawDrop(ctx, x, y, Math.atan2(y2 - y, x2 - x), d.s, 2, a);
    }
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, vx, vy, 18 + Math.sin(t * 9) * 3, '#a00010', 0.85 * a);
    const pz = bm.pulse || 0;
    glow(ctx, ax, ay, 12 + pz * 12, '#e02030', (0.45 + 0.45 * pz) * a);
    if (pz > 0) ring(ctx, isoX(bm.src.x, bm.src.y), isoY(bm.src.x, bm.src.y), 14 + (1 - pz) * 22, '#d02030', pz * 0.7 * a);
    done(ctx);
    return true;
  },
};

// ================================================================ B7 the freezing breath
// A cone of cold air (a pale body, a deep cyan heart, its far edge billowing on noise), wind lines racing out of the
// weapon, mist rolling out in a cyan ramp and settling low on the floor, rime crystals forming in the air (six-spoked,
// glinting now and then), frost spreading under it. White only at the mouth.
/** an irregular splinter of ice (4 corners round its long axis, s px long), traced at (x, y) turned rot, squashed sq across */
function shardPath(ctx, x, y, p, s, rot, sq) {
  const c = Math.cos(rot), sn = Math.sin(rot);
  for (let i = 0; i < 8; i += 2) { const u = p[i] * s, v = p[i + 1] * s * sq; ctx[i ? 'lineTo' : 'moveTo'](x + c * u - sn * v, y + sn * u + c * v); }
  ctx.closePath();
}
const shardPts = () => [1, rand(-0.08, 0.08), rand(-0.1, 0.25), rand(0.26, 0.42), -rand(0.55, 0.85), rand(-0.08, 0.08), rand(-0.05, 0.3), -rand(0.22, 0.4)];
class FrostCone {
  constructor(bm) { Object.assign(this, { bm, t: 0, fade: 0, add: true, rime: [] }); }
  update(dt) {
    this.t += dt;
    const bm = this.bm, on = beamOn(bm);
    if (!on) this.fade += dt;
    if (on && this.rime.length < (G.touch ? 12 : 26) && Math.random() < dt * 34) {
      const [ox, oy] = castOrigin(bm.src, bm.ang), q = bm.ang + rand(-0.36, 0.36), r = rand(0.25, 0.95) * bm.len * 0.7;
      this.rime.push({ x: ox + Math.cos(q) * r, y: oy + Math.sin(q) * r, vx: Math.cos(q) * 0.5, vy: Math.sin(q) * 0.5, z: rand(4, 30), t: 0, life: rand(0.6, 1.1), s: rand(3, 6.5), rot: rand(TAU), vr: rand(-4, 4), tilt: rand(TAU), vt: rand(-9, 9), p: shardPts() });
    }
    for (let i = this.rime.length - 1; i >= 0; i--) { const c = this.rime[i]; c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z = Math.max(2, c.z - dt * 6); c.rot += c.vr * dt; c.tilt += c.vt * dt; if (c.t > c.life) this.rime.splice(i, 1); }
    return this.fade < 0.3;
  }
  draw(ctx) {
    const bm = this.bm, a = Math.min(1, this.t / 0.12) * (1 - this.fade / 0.3), [ox, oy, oz] = castOrigin(bm.src, bm.ang), L = bm.len * 0.75, t = this.t;
    const ax = isoX(ox, oy), ay = isoY(ox, oy) - oz;
    const cone = (half, Lk, zf) => {
      ctx.beginPath(); ctx.moveTo(ax, ay);
      for (let i = 0; i <= 12; i++) {
        const q = bm.ang - half + (i / 12) * half * 2, r = L * Lk * (0.8 + 0.2 * noise2(i * 0.8 + t * 3, 3.3)), x = ox + Math.cos(q) * r, y = oy + Math.sin(q) * r;
        ctx.lineTo(isoX(x, y), isoY(x, y) - zf);
      }
      ctx.closePath();
    };
    ctx.globalCompositeOperation = 'source-over';
    cone(0.42, 1, 8); ctx.globalAlpha = 0.13 * a; ctx.fillStyle = '#a8daf2'; ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    cone(0.24, 0.85, 12); ctx.globalAlpha = 0.18 * a; ctx.fillStyle = '#1660c8'; ctx.fill();
    for (let i = 0; i < 10; i++) { // wind lines racing out of the mouth
      const u = (t * 1.7 + i * 0.137 + noise2(i, 5.5) * 0.3) % 1, q = bm.ang + noise2(i * 1.9, t * 0.8) * 0.32, r0 = u * L * 0.9, r1 = r0 + L * (0.12 + 0.06 * (i % 3));
      const z0 = lerp(oz, 10, u), x0 = ox + Math.cos(q) * r0, y0 = oy + Math.sin(q) * r0, x1 = ox + Math.cos(q) * r1, y1 = oy + Math.sin(q) * r1;
      ctx.globalAlpha = 0.6 * a * (1 - u); ctx.strokeStyle = u < 0.35 ? '#c8f0ff' : '#4aa8f0'; ctx.lineWidth = u < 0.3 ? 2 : 1; ctx.lineCap = 'round';
      line(ctx, isoX(x0, y0), isoY(x0, y0) - z0, isoX(x1, y1), isoY(x1, y1) - z0 + 2);
    }
    const ex = ox + Math.cos(bm.ang) * L * 0.55, ey = oy + Math.sin(bm.ang) * L * 0.55, bx = isoX(ex, ey), by = isoY(ex, ey) - 12;
    ctx.globalAlpha = 0.45 * a; ctx.strokeStyle = '#1a70d8'; ctx.lineWidth = 8; line(ctx, ax, ay, bx, by);
    ctx.globalAlpha = 0.75 * a; ctx.strokeStyle = '#6ac8ff'; ctx.lineWidth = 3; line(ctx, ax, ay, lerp(ax, bx, 0.6), lerp(ay, by, 0.6));
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = '#dff6ff'; ctx.lineWidth = 2; line(ctx, ax, ay, lerp(ax, bx, 0.1), lerp(ay, by, 0.1));
    glow(ctx, ax, ay, 12, '#3a9cff', 0.8 * a);
    for (const c of this.rime) { // ice splinters forming in the air and tumbling: a dark outline, a pale body, a shadowed facet, a lit edge
      const k = c.t / c.life, s = c.s * Math.min(1, c.t / 0.15), al = a * Math.min(1, (1 - k) * 3), x = isoX(c.x, c.y), y = isoY(c.x, c.y) - c.z, sq = 0.35 + 0.65 * Math.abs(Math.cos(c.tilt)), P = c.p;
      ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 1; ctx.lineJoin = 'miter';
      ctx.beginPath(); shardPath(ctx, x, y, P, s, c.rot, sq);
      ctx.globalAlpha = 0.9 * al; ctx.fillStyle = '#9ad6f6'; ctx.fill();
      ctx.globalAlpha = 0.7 * al; ctx.strokeStyle = '#0c2a50'; ctx.stroke();
      ctx.beginPath(); shardPath(ctx, x, y, [P[0], P[1], P[4], P[5], P[6], P[7], P[0], P[1]], s, c.rot, sq); ctx.globalAlpha = 0.65 * al; ctx.fillStyle = '#2c6cb8'; ctx.fill();
      const cr = Math.cos(c.rot), sr = Math.sin(c.rot);
      ctx.globalAlpha = al; ctx.strokeStyle = '#f2fbff'; line(ctx, x + cr * s - sr * P[1] * s * sq, y + sr * s + cr * P[1] * s * sq, x + cr * P[2] * s - sr * P[3] * s * sq, y + sr * P[2] * s + cr * P[3] * s * sq);
      const gl = Math.cos(c.tilt);
      if (gl > 0.93) { ctx.globalCompositeOperation = 'lighter'; star(ctx, x + cr * s * 0.6, y + sr * s * 0.6, 4, '#ffffff', (gl - 0.93) * 10 * al, c.rot); }
    }
    done(ctx);
  }
}
const MIST_CY = ['#c4eeff', '#86d0f4', '#4aa0d8', '#2a6aa8']; // the breath's mist cooling to deep cyan as it travels
const frostBreathSkill = {
  beamTick: (bm, dt) => {
    if (!bm.frostCone) bm.frostCone = addFx(new FrostCone(bm));
    const [ox, oy, oz] = castOrigin(bm.src, bm.ang), a = bm.ang;
    for (let i = 0; i < (G.touch ? 1 : 2); i++) { // mist rolling out, growing and slowing
      const q = a + rand(-0.4, 0.4), sp = rand(5, 8.5), add = Math.random() < 0.3;
      spawn({ type: 'puff', x: ox, y: oy, z: oz, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(-16, 2), drag: 1.6, life: bm.len / sp * rand(0.7, 1), size: 3, size1: rand(11, 17), ramp: add ? ['#3aa8ff', '#1a70d8', '#0c3a90'] : MIST_CY, alpha: add ? 0.32 : 0.4, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), add });
    }
    if (Math.random() < dt * 9) { // mist settling low on the floor
      const q = a + rand(-0.35, 0.35), r = rand(0.3, 0.9) * bm.len * 0.75;
      spawn({ type: 'puff', x: ox + Math.cos(q) * r, y: oy + Math.sin(q) * r, z: 1, vx: Math.cos(q) * 0.4, vy: Math.sin(q) * 0.4, vz: 2, life: rand(1, 1.5), size: 8, size1: 20, ramp: ['#a8dcf6', '#6aaee0', '#3a78b8'], alpha: 0.2, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.4, 0.4) });
    }
    if (Math.random() < dt * 9) { const q = a + rand(-0.4, 0.4), r = rand(0.4, 0.95) * bm.len * 0.75; addDecal(ox + Math.cos(q) * r, oy + Math.sin(q) * r, '#b0e0ff', rand(0.35, 0.6), 'frost', 0.55); }
    const ex = ox + Math.cos(a) * bm.len * 0.5, ey = oy + Math.sin(a) * bm.len * 0.5;
    light(ex, ey, 3.5, 1.1, 18, '#8ad8ff');
    return true;
  },
};

// ================================================================ B8 the monsters' charged lasers
// One hostile language (fxkit HOSTILE): the eye charges through the wind-up while the path is marked on the floor (the
// fan a sweep's foot will trace, the strip a boss's beam will burn), filling up to the damage moment. The beam itself
// is hollow: serrated red-orange edges round a dark heart over a dark hairline, nothing like the hero's white-cored
// beams. Contact flares stay on the floor, never on the hero.
const eyeZ = (m) => clamp((m.artH || m.spriteH || 40) * (m.scale || 1) * 0.72, 22, 140) + (m.fly ? 18 : 0);
const eyeXY = (m) => [m.x + Math.cos(m.facing || 0) * 0.2, m.y + Math.sin(m.facing || 0) * 0.2];
class EyeCharge {
  constructor(m, act) { Object.assign(this, { m, act, t: 0, add: true, dur: act.windup || 0.6 }); }
  update(dt) {
    this.t += dt;
    const m = this.m, alive = !m.dead && m.action === this.act && m.state === 'windup';
    if (alive && Math.random() < dt * 40) {
      const [x, y] = eyeXY(m), z = eyeZ(m), q = rand(TAU), r = rand(0.7, 1.3);
      spawn({ type: 'ember', x: x + Math.cos(q) * r, y: y + Math.sin(q) * r, z: z + rand(-20, 20), life: 0.3, size: rand(0.8, 1.3), ramp: [HOSTILE_HOT, HOSTILE], add: true, seed: q,
        upd: (p, d) => { p.x += (x - p.x) * d * 9; p.y += (y - p.y) * d * 9; p.z += (z - p.z) * d * 9; } });
    }
    return alive && this.t < this.dur + 0.1;
  }
  draw(ctx) {
    const m = this.m, [x, y] = eyeXY(m), k = Math.min(1, this.t / this.dur), px = isoX(x, y), py = isoY(x, y) - eyeZ(m);
    glow(ctx, px, py, 8 + 18 * k, HOSTILE, 0.35 + 0.45 * k);
    hot(ctx, px, py, 2 + 4 * k, HOSTILE_HOT, 0.5 + 0.5 * k);
    if (k > 0.6) star(ctx, px, py, 8 + 14 * k, HOSTILE_HOT, (k - 0.6) * 2, this.t * 6);
    done(ctx);
  }
}
class SweepPath { // the floor under a sweep: the arc its foot will trace, marked through the wind-up, burnt as it passes
  constructor(m, act) {
    const w = G.world, N = 28, len = act.len || 7, span = (act.dir || 1) * act.left;
    this.pts = []; this.full = [];
    for (let i = 0; i <= N; i++) { // the fan stops at the walls; its arc is only drawn where nothing cuts it short
      const q = act.a + (span * i) / N, L = w ? w.map.rayLength(m.x, m.y, q, len) : len;
      this.pts.push(m.x + Math.cos(q) * L, m.y + Math.sin(q) * L); this.full.push(L >= len - 0.25 && visFloor(m.x + Math.cos(q) * L, m.y + Math.sin(q) * L));
    }
    Object.assign(this, { m, act, x: m.x, y: m.y, N, len, total: act.left, t: 0, fade: 0, add: false, wind: act.windup || 0.6 });
  }
  update(dt) { this.t += dt; if (this.m.dead || this.m.action !== this.act || this.m.state === 'idle') this.fade += dt; return this.fade < 0.4; }
  draw(ctx) { onVis(ctx, this.x, this.y, this.len + 0.5, (c) => this.paint(c)); }
  paint(ctx) {
    const { pts, N, full } = this, cx = isoX(this.x, this.y), cy = isoY(this.x, this.y), wk = Math.min(1, this.t / this.wind), a = 1 - this.fade / 0.4;
    const prog = this.m.state === 'windup' && this.fade <= 0 ? 0 : this.fade > 0 ? 1 : clamp((this.total - this.act.left) / this.total, 0, 1), cut = Math.round(prog * N);
    const P = (i) => [isoX(pts[i * 2], pts[i * 2 + 1]), isoY(pts[i * 2], pts[i * 2 + 1])];
    const fan = (i0, i1) => { ctx.beginPath(); ctx.moveTo(cx, cy); for (let i = i0; i <= i1; i++) { const [x, y] = P(i); ctx.lineTo(x, y); } ctx.closePath(); };
    ctx.globalCompositeOperation = 'source-over';
    if (cut < N) { fan(cut, N); ctx.globalAlpha = (0.03 + 0.07 * wk) * a; ctx.fillStyle = HOSTILE; ctx.fill(); } // still to come: filling to the moment it fires
    if (cut > 0) { fan(0, cut); ctx.globalAlpha = 0.18 * a; ctx.fillStyle = HOSTILE_DARK; ctx.fill(); } // already burnt
    const upto = Math.max(cut, Math.round(N * easeOut(wk)));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [c, w, al] of [[HOSTILE_DARK, 5, 0.75], [HOSTILE, 2, 0.95]]) { // the arc, drawn out from the start through the wind-up
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al * a;
      if (upto > cut) { // in runs: a wall in the way ends it, it never follows the wall's foot
        ctx.beginPath();
        for (let i = cut; i <= upto; i++) { const [x, y] = P(i); ctx[i === cut || !full[i] || !full[i - 1] ? 'moveTo' : 'lineTo'](x, y); }
        ctx.stroke();
      }
      ctx.lineWidth = w - 1; ctx.globalAlpha = al * a * 0.6;
      const [ex, ey] = P(cut); line(ctx, cx, cy, ex, ey); // the edge it opens from
      for (let i = cut + 3; i < upto; i += 5) { // chevrons along the arc, pointing the way it turns
        if (!full[i] || !full[i + 1]) continue;
        const [x0, y0] = P(i), [x1, y1] = P(i + 1), d = Math.atan2(y1 - y0, x1 - x0), s = 5;
        ctx.lineWidth = w; ctx.globalAlpha = al * a;
        ctx.beginPath(); ctx.moveTo(x0 - Math.cos(d - 0.7) * s, y0 - Math.sin(d - 0.7) * s); ctx.lineTo(x0, y0); ctx.lineTo(x0 - Math.cos(d + 0.7) * s, y0 - Math.sin(d + 0.7) * s); ctx.stroke();
      }
    }
    done(ctx);
  }
}
class BeamPath { // the strip a boss's beam will burn: outlined at once, filling from the boss out to the damage moment
  constructor(m, act) {
    const w = G.world, L = w ? visLen(m.x, m.y, act.ang, w.map.rayLength(m.x, m.y, act.ang, 11)) : 11;
    Object.assign(this, { m, act, x: m.x, y: m.y, ang: act.ang, L, hw: 0.75, t: 0, dur: act.windup || 1, fade: 0, add: false });
  }
  update(dt) { this.t += dt; if (this.m.dead || this.m.action !== this.act || this.m.state !== 'windup') this.fade += dt; return this.fade < 0.15; }
  draw(ctx) {
    const k = Math.min(1, this.t / this.dur), a = 1 - this.fade / 0.15, c = Math.cos(this.ang), s = Math.sin(this.ang), qx = -s * this.hw, qy = c * this.hw;
    const strip = (L0, L1) => {
      ctx.beginPath();
      [[L0, 1], [L1, 1], [L1, -1], [L0, -1]].forEach(([l, sd], i) => { const x = this.x + c * l + qx * sd, y = this.y + s * l + qy * sd; ctx[i ? 'lineTo' : 'moveTo'](isoX(x, y), isoY(x, y)); });
      ctx.closePath();
    };
    ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
    strip(0.4, this.L); ctx.globalAlpha = 0.07 * a; ctx.fillStyle = HOSTILE; ctx.fill();
    ctx.globalAlpha = 0.75 * a; ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = 4; ctx.stroke();
    ctx.globalAlpha = (0.55 + 0.4 * k) * a; ctx.strokeStyle = HOSTILE; ctx.lineWidth = 2; ctx.stroke();
    strip(0.4, 0.4 + (this.L - 0.4) * easeIn(k)); ctx.globalAlpha = (0.14 + 0.2 * k) * a; ctx.fillStyle = HOSTILE; ctx.fill();
    done(ctx);
  }
}
/** the hostile beam's saw-toothed edges either side of its heart, the teeth running out toward the target */
function foeEdges(ctx, ax, ay, bx, by, t, w, wm, a) {
  const len = Math.hypot(bx - ax, by - ay) || 1, nx = (bx - ax) / len, ny = (by - ay) / len, qx = -ny, qy = nx, tooth = 6 * wm, amp = 1.6 * wm, ph = (t * 140 * wm) % (tooth * 2);
  ctx.strokeStyle = HOSTILE; ctx.lineWidth = Math.max(1, Math.round(1.5 * wm)); ctx.globalAlpha = 0.95 * a; ctx.lineJoin = 'miter';
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    let i = 0;
    for (let d = ph - tooth * 2; d < len + tooth; d += tooth, i++) {
      const dd = clamp(d, 0, len), o = sd * (w / 2 + (i & 1 ? amp : 0) * Math.min(1, dd / (tooth * 2)));
      ctx[i ? 'lineTo' : 'moveTo'](ax + nx * dd + qx * o, ay + ny * dd + qy * o);
    }
    ctx.stroke();
  }
}
/** a hostile laser from (ax, ay) to (bx, by) world px: a dark hairline, a red-orange haze, serrated edges, a dark heart */
export function drawFoeLaser(ctx, ax, ay, bx, by, t, a = 1, wm = 1, end = true) {
  const w = Math.max(3, Math.round(4 * wm * (1 + 0.1 * Math.sin(t * 40))));
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.65 * a; ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = w + 5 * wm; line(ctx, ax, ay, bx, by);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.18 * a; ctx.strokeStyle = HOSTILE; ctx.lineWidth = w * 3.5; line(ctx, ax, ay, bx, by);
  foeEdges(ctx, ax, ay, bx, by, t, w, wm, a);
  ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt';
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = Math.max(1, w - Math.round(1.5 * wm)); line(ctx, ax, ay, bx, by); // the dark heart
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, ax, ay, 12 * wm, HOSTILE, 0.8 * a); hot(ctx, ax, ay, 3 * wm, HOSTILE_HOT, a);
  if (end) { glow(ctx, bx, by, 12 * wm, HOSTILE, 0.75 * a); hot(ctx, bx, by, 2.5 * wm, HOSTILE_HOT, 0.85 * a); }
  done(ctx);
}
class EyeSweep {
  constructor(m, act) { Object.assign(this, { m, act, t: 0, seen: 0, fade: 0, add: true, ex: m.x, ey: m.y, lx: null, ly: null }); }
  feed(a) { const m = this.m, q = Math.atan2(a.ey - m.y, a.ex - m.x), L = visLen(m.x, m.y, q, Math.hypot(a.ex - m.x, a.ey - m.y)); this.ex = m.x + Math.cos(q) * L; this.ey = m.y + Math.sin(q) * L; this.seen = 0; } // (it ends where the wall hides the floor)
  update(dt) {
    this.t += dt; this.seen += dt;
    if (this.seen > 0.08 || this.m.dead) { this.fade += dt; return this.fade < 0.15; }
    const { ex, ey } = this;
    if (this.lx == null || Math.hypot(ex - this.lx, ey - this.ly) > 0.3) {
      this.lx = ex; this.ly = ey;
      addDecal(ex, ey, 'rgba(30,8,2,0.7)', rand(0.18, 0.26), 'scorch', 0.75);
      spawn({ type: 'ember', x: ex, y: ey, z: 1, vz: 4, life: rand(0.6, 1.2), size: 1, ramp: [HOSTILE_HOT, HOSTILE, '#5a0c00'], add: true, seed: rand(9), fl: 13 });
    }
    if (Math.random() < dt * 45) { const a = rand(TAU), s = rand(1.5, 4); spawn({ type: 'spark', x: ex, y: ey, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(50, 150), g: 420, life: rand(0.2, 0.4), size: 1.2, ramp: [HOSTILE_HOT, HOSTILE, '#6a1000'], hot: HOSTILE_HOT, add: true }); }
    light(ex, ey, 2.6, 1.1, 8, HOSTILE);
    return true;
  }
  ends() { const [x, y] = eyeXY(this.m); return [isoX(x, y), isoY(x, y) - eyeZ(this.m), isoX(this.ex, this.ey), isoY(this.ex, this.ey) - 4]; }
  draw(ctx) { // (no contact flare on the hero's sprite)
    const a = (1 - this.fade / 0.15) * Math.min(1, this.t / 0.06), [ax, ay, bx, by] = this.ends(), p = G.player;
    drawFoeLaser(ctx, ax, ay, bx, by, this.t, a, 1, !(p && Math.hypot(p.x - this.ex, p.y - this.ey) < 1.1));
  }
  drawCore(ctx) { const [ax, ay, bx, by] = this.ends(); ctx.globalCompositeOperation = 'lighter'; foeEdges(ctx, ax, ay, bx, by, this.t, 4, 1, 0.5 * (1 - this.fade / 0.15)); done(ctx); }
}
class BossBeam {
  constructor(m, a) {
    const [x, y] = eyeXY(m), z = eyeZ(m), p = G.player, q = Math.atan2(a.ey - m.y, a.ex - m.x), VL = visLen(m.x, m.y, q, Math.hypot(a.ex - m.x, a.ey - m.y));
    a = { ...a, ex: m.x + Math.cos(q) * VL, ey: m.y + Math.sin(q) * VL }; // (its end stays on floor the eye can see, never on a wall's face)
    Object.assign(this, { m, x, y, z, ex: a.ex, ey: a.ey, t: 0, dur: 0.45, add: true, endFlare: !(p && Math.hypot(p.x - a.ex, p.y - a.ey) < 1.4) });
    flash(0.12);
    const L = Math.hypot(a.ex - x, a.ey - y);
    for (let d = 0.6; d < L; d += 0.5) { const u = d / L; addDecal(lerp(x, a.ex, u) + rand(-0.1, 0.1), lerp(y, a.ey, u) + rand(-0.1, 0.1), 'rgba(30,8,2,0.72)', rand(0.3, 0.45), 'scorch', 0.8); }
    for (let i = 0; i < fxN(40); i++) { const u = Math.random(), q = rand(TAU), s = rand(1.5, 5); spawn({ type: 'spark', x: lerp(x, a.ex, u), y: lerp(y, a.ey, u), z: lerp(z, 6, u), vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(40, 180), g: 420, life: rand(0.3, 0.6), size: rand(1.2, 2), ramp: [HOSTILE_HOT, HOSTILE, '#5a0c00'], hot: HOSTILE_HOT, add: true }); }
    for (let i = 0; i < fxN(10); i++) spawn({ type: 'puff', x: a.ex + rand(-0.5, 0.5), y: a.ey + rand(-0.5, 0.5), z: 6, vz: rand(14, 30), life: rand(0.9, 1.5), size: 8, size1: 20, ramp: ['#3a2420', '#1a1010'], alpha: 0.5, v: randi(0, 3), rot: rand(TAU) });
  }
  update(dt) {
    this.t += dt;
    const k = 1 - this.t / this.dur;
    for (let u = 0; u <= 1; u += 0.34) light(lerp(this.x, this.ex, u), lerp(this.y, this.ey, u), 3.5, 1.6 * k, 20, HOSTILE);
    return this.t < this.dur;
  }
  ends() { return [isoX(this.x, this.y), isoY(this.x, this.y) - this.z, isoX(this.ex, this.ey), isoY(this.ex, this.ey) - 6]; }
  draw(ctx) {
    const k = this.t / this.dur, a = k < 0.1 ? 1 : 1 - (k - 0.1) / 0.9, wm = 3 * (1 - k * 0.5), [ax, ay, bx, by] = this.ends();
    if (k < 0.5 && this.endFlare) refractRing(ctx, bx, by + 6, 24 + k * 90, 12, 0.08 * (1 - k * 2));
    drawFoeLaser(ctx, ax, ay, bx, by, this.t, a, wm, this.endFlare);
    if (this.endFlare) { ctx.globalCompositeOperation = 'lighter'; ring(ctx, bx, by + 6, 12 + easeOut(k) * 30, HOSTILE, 0.7 * a); }
    done(ctx);
  }
  drawCore(ctx) { const a = 1 - this.t / this.dur, [ax, ay, bx, by] = this.ends(); ctx.globalCompositeOperation = 'lighter'; foeEdges(ctx, ax, ay, bx, by, this.t, Math.round(12 * (1 - this.t / this.dur * 0.5)), 3 * (1 - this.t / this.dur * 0.5), 0.5 * a); done(ctx); }
}
function foeBeams(kind, m, a) {
  if (kind === 'windup') {
    if (!a) return false;
    if (a.kind === 'mv_sweep') { addFx(new EyeCharge(m, a)); if (a.a != null && a.left) addFx(new SweepPath(m, a), 'ground'); }
    else if (a.kind === 'boss_beam') { addFx(new EyeCharge(m, a)); if (a.ang != null) addFx(new BeamPath(m, a), 'ground'); }
    return false;
  }
  if (kind === 'sweep') {
    const act = a.act;
    if (!act.eyeFx || act.eyeFx.fade > 0) act.eyeFx = addFx(new EyeSweep(m, act));
    act.eyeFx.feed(a);
    return true;
  }
  if (kind === 'boss_beam') { addFx(new BossBeam(m, a)); return true; }
  return false;
}

// ================================================================ C1 frost ferns
// Dendritic ice: six feathered dendrites from the centre, each a gently curving spine tapering 3 px -> 1 px with short
// barbs either side (shorter toward the tip), fading with the radius, over a dark underline; they grow out over the
// nova's time at alpha 0.6, fall to 0.35 by 0.3 s and are gone by ~1 s. Stopped by walls.
export class FrostFern {
  constructor(x, y, r, o = {}) {
    Object.assign(this, { x, y, r, t: 0, grow: Math.max(0.12, o.grow || 0.3), dur: o.dur || 1.05, add: false, a: o.alpha ?? 1, arms: [], cache: null });
    this.map = o.map || (G.world && G.world.map);
    const n = o.arms || 6, a0 = rand(TAU);
    for (let i = 0; i < n; i++) this.arms.push(this.dendrite(a0 + (i * TAU) / n + rand(-0.12, 0.12), r * rand(0.62, 0.86)));
  }
  dendrite(a, len) { // a curving spine with feathered barbs either side, shorter toward the tip
    const n = 5 + Math.min(9, Math.round(len * 2.2)), bend = (rand(0.95, 1.45) * (Math.random() < 0.5 ? -1 : 1)) / n, spine = [0, 0]; // a sweeping curve, not a spoke
    let x = 0, y = 0, q = a;
    for (let s = 1; s <= n; s++) {
      q += bend + rand(-0.05, 0.05);
      const nx = x + Math.cos(q) * (len / n), ny = y + Math.sin(q) * (len / n);
      if (this.map && !this.map.isFloor(this.x + nx, this.y + ny)) break;
      spine.push(nx, ny); x = nx; y = ny;
    }
    const m = spine.length / 2 - 1, barbs = [];
    for (let i = 1; i <= m; i++) for (const h of [0.5, 1]) {
      if (i === m && h === 1) continue; // the tip bare
      const u = (i - 1 + h) / m, x0 = lerp(spine[i * 2 - 2], spine[i * 2], h), y0 = lerp(spine[i * 2 - 1], spine[i * 2 + 1], h), d = Math.atan2(spine[i * 2 + 1] - spine[i * 2 - 1], spine[i * 2] - spine[i * 2 - 2]);
      for (const sd of [-1, 1]) {
        const bl = len * 0.24 * (1 - u) * rand(0.55, 1.1) * (u < 0.12 ? 0.5 : 1);
        if (bl < 0.05) continue;
        const ba = d + sd * rand(0.55, 0.8), x1 = x0 + Math.cos(ba) * bl, y1 = y0 + Math.sin(ba) * bl;
        if (this.map && !this.map.isFloor(this.x + x1, this.y + y1)) continue;
        barbs.push(u, x0, y0, x1, y1);
      }
    }
    return { spine, m, barbs };
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  /** the strokes grown out to frac, as 12 paths: [bright | underline][spine | barbs][band by radius] (cached once grown) */
  build(frac) {
    if (frac >= 1 && this.cache) return this.cache;
    const P = Array.from({ length: 12 }, () => new Path2D()), X = this.x, Y = this.y;
    const seg = (p, x0, y0, x1, y1, dy) => { p.moveTo(isoX(X + x0, Y + y0), isoY(X + x0, Y + y0) + dy); p.lineTo(isoX(X + x1, Y + y1), isoY(X + x1, Y + y1) + dy); };
    for (const arm of this.arms) {
      const sp = arm.spine, m = arm.m;
      for (let i = 1; i <= m; i++) {
        const ua = (i - 1) / m;
        if (ua > frac) break;
        const b = Math.min(2, (((i - 0.5) / m) * 3) | 0), f = Math.min(1, (frac - ua) * m), x0 = sp[i * 2 - 2], y0 = sp[i * 2 - 1];
        const x1 = lerp(x0, sp[i * 2], f), y1 = lerp(y0, sp[i * 2 + 1], f);
        seg(P[b], x0, y0, x1, y1, 0); seg(P[6 + b], x0, y0, x1, y1, 1);
      }
      const bb = arm.barbs;
      for (let j = 0; j < bb.length; j += 5) {
        const u = bb[j];
        if (u > frac) continue;
        const b = Math.min(2, (u * 3) | 0), f = Math.min(1, (frac - u) * 5), x1 = lerp(bb[j + 1], bb[j + 3], f), y1 = lerp(bb[j + 2], bb[j + 4], f);
        seg(P[3 + b], bb[j + 1], bb[j + 2], x1, y1, 0); seg(P[9 + b], bb[j + 1], bb[j + 2], x1, y1, 1);
      }
    }
    if (frac >= 1) this.cache = P;
    return P;
  }
  draw(ctx) {
    const t = this.t, frac = Math.min(1, easeOut(Math.min(1, t / this.grow)) * 1.02);
    const env = t < 0.3 ? 0.35 * Math.min(1, t / 0.05) : 0.35 * Math.max(0, 1 - (t - 0.3) / (this.dur - 0.3)); // floor frost: never above 0.35
    const A = env * this.a;
    if (A <= 0.005) return;
    const P = this.build(frac), W = this.r >= 1 ? [3, 2, 1] : [2, 1, 1], AL = [1, 0.72, 0.45], cx = isoX(this.x, this.y), cy = isoY(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter';
    floorGlow(ctx, cx, cy, this.r * R2PX * 0.7 * frac, '#1a5ad0', 0.4 * A); // a faint cold sheen (deep blue: it never washes out)
    ctx.globalCompositeOperation = 'source-over';
    if (frac >= 1) this.picture(ctx, P, W, AL, A, cx, cy); else this.strokes(ctx, P, W, AL, A);
    this.tips(ctx, frac, A);
    done(ctx);
  }
  /** the grown fern never changes again: its twelve wide strokes as one picture (at the peak of its alpha, 0.35) */
  picture(ctx, P, W, AL, A, cx, cy) {
    const T = ctx.getTransform(), z = T.a, peak = 0.35 * this.a;
    if (Math.abs(T.b) > 1e-6 || Math.abs(T.c) > 1e-6 || peak <= 0) return this.strokes(ctx, P, W, AL, A);
    if (!this.pic || this.picZ !== z) {
      const rx = this.r * R2PX + 8, ry = rx * ISO + 6, c = this.pic = makeCanvas(Math.ceil(rx * 2 * z), Math.ceil(ry * 2 * z)), g = c.getContext('2d');
      this.picZ = z; this.rx = rx; this.ry = ry;
      g.setTransform(z, 0, 0, z, -(cx - rx) * z, -(cy - ry) * z);
      this.strokes(g, P, W, AL, peak);
    }
    ctx.globalAlpha = A / peak;
    ctx.drawImage(this.pic, cx - this.rx, cy - this.ry, this.pic.width / z, this.pic.height / z);
  }
  strokes(ctx, P, W, AL, A) {
    ctx.lineCap = 'round';
    for (let b = 0; b < 3; b++) { // the dark underline: the ice reads on a bright floor
      ctx.globalAlpha = A * AL[b] * 0.55; ctx.strokeStyle = '#0c2848';
      ctx.lineWidth = W[b] + 1; ctx.stroke(P[6 + b]); ctx.lineWidth = b ? 1 : 2; ctx.stroke(P[9 + b]);
    }
    for (let b = 0; b < 3; b++) {
      ctx.globalAlpha = A * AL[b];
      ctx.strokeStyle = b ? '#bfe6ff' : '#e6f7ff'; ctx.lineWidth = W[b]; ctx.stroke(P[b]);
      ctx.strokeStyle = '#a6d8fa'; ctx.lineWidth = b ? 1 : 2; ctx.stroke(P[3 + b]);
    }
  }
  tips(ctx, frac, A) {
    const t = this.t;
    if (t < this.grow + 0.12) { // the growing tips glint
      ctx.globalCompositeOperation = 'lighter';
      this.arms.forEach((arm, i) => {
        const j = Math.min(arm.m, Math.max(1, Math.ceil(frac * arm.m))) * 2, x = this.x + arm.spine[j], y = this.y + arm.spine[j + 1];
        star(ctx, isoX(x, y), isoY(x, y), 4 + 1.5 * Math.sin(t * 40 + i), '#cfeeff', A * 1.6, i);
      });
    }
  }
}
// The frost front: a ring of discrete ice crystals (filled cyan blades, lit faces, white tips, a dark foot) erupting
// along the wave as it runs out, a sparse field of smaller ones left behind it sinking again, and a pale rime band
// trailing the front, torn on noise. A crystal never stands off the seen floor: the front ENDS at a wall.
const GOLD = 0.6180339887;
class IceFront {
  constructor(x, y, r, dur, o = {}) {
    Object.assign(this, { x, y, r, dur, t: 0, add: false, seed: rand(40), hold: o.hold ?? 0.55, cr: [], sl: [] });
    const sz = clamp(0.75 + r * 0.12, 0.8, 1.2), dens = G.touch ? 1.5 : 1, inner = o.inner ?? 0.45;
    const out = (q) => { const ux = Math.cos(q) - Math.sin(q), uy = (Math.cos(q) + Math.sin(q)) * 0.5, l = Math.hypot(ux, uy) || 1; return [ux / l, uy / l]; }; // outward, on screen
    const n = Math.max(12, Math.round((TAU * r) / (0.22 * dens)));
    for (let i = 0; i < n; i++) { // the front's slots: each its own crystal (and a smaller twin), as far as the seen floor runs that way
      const q = ((i + rand(-0.35, 0.35)) / n) * TAU, c = Math.cos(q), sn = Math.sin(q), [ux, uy] = out(q), h = rand(6, 10) * sz;
      let d = 0.15;
      while (d < r + 0.1 && visFloor(x + c * d, y + sn * d)) d += 0.12;
      this.sl.push({ c, s: sn, off: rand(0, 0.24), h, w: rand(1.7, 2.6) * sz, lx: ux * h * rand(0.15, 0.4), ly: uy * h * 0.2, ph: rand(1), vr: d - 0.12, twin: Math.random() < 0.6 ? rand(-1, 1) : 0, key: (i * GOLD) % 1 });
    }
    const step = 0.5 * dens * Math.max(1, r / 4.5);
    for (let d = Math.min(0.5, r * 0.35); d < r - 0.45; d += step) { // the field left behind: sparse, small, short-lived
      const m = Math.max(5, Math.round((TAU * d) / (0.55 * dens * Math.max(1, r / 4.5))));
      for (let i = 0; i < m; i++) {
        if (Math.random() > inner) continue;
        const q = ((i + rand(-0.4, 0.4)) / m) * TAU, dd = d + rand(-0.15, 0.15), sx = x + Math.cos(q) * dd, sy = y + Math.sin(q) * dd;
        if (!visFloor(sx, sy)) continue;
        const [ux, uy] = out(q), h = rand(3, 5.5) * sz;
        this.cr.push({ px: isoX(sx, sy), py: isoY(sx, sy), h, w: rand(1.3, 2) * sz, lx: ux * h * 0.25, ly: uy * h * 0.15, born: dur * (1 - Math.sqrt(Math.max(0, 1 - dd / r))) + 0.02, life: rand(0.2, 0.4) });
      }
    }
    this.end = dur + this.hold + 0.3;
  }
  update(dt) { this.t += dt; return this.t < this.end; }
  draw(ctx) {
    const t = this.t, k = Math.min(1, t / this.dur), R = this.r * (1 - (1 - k) * (1 - k)), fin = clamp((t - this.dur - this.hold) / 0.3, 0, 1), cx = isoX(this.x, this.y), cy = isoY(this.x, this.y);
    onVis(ctx, this.x, this.y, this.r + 0.4, () => { // a cold sheen ahead of it, the rime band trailing it
      if (k < 1) { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, cx, cy, R * R2PX, '#1a5ad0', 0.14 * (1 - k)); }
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ISO);
      const N = 64, rr = R * R2PX, fade = (1 - fin) * Math.min(1, t / 0.06);
      for (const [d0, bw, col, al] of [[0.42, 0.5, '#7ab8e8', 0.14], [0.2, 0.22, '#d8f2ff', 0.3]]) {
        const rad = rr - d0 * R2PX * 0.5 - 2;
        if (rad <= bw * R2PX * 0.5) continue;
        ctx.lineWidth = bw * R2PX;
        const g = (this.rime ||= {})[d0] ||= rimeSweep(ctx, N, this.seed, 3.7 + d0 * 9, col, al);
        ctx.strokeStyle = g; ctx.globalAlpha = fade;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    });
    const P = crystalPaths();
    for (const c of this.cr) { // the field behind: shoots up, settles, sinks
      const age = t - c.born;
      if (age <= 0 || age > c.life + 0.15) continue;
      const g = age < 0.05 ? easeOut(age / 0.05) * 1.1 : age < c.life ? 1 : 1 - (age - c.life) / 0.15;
      addCrystal(P, c.px, c.py, c.h * g, c.w * Math.min(1, g * 1.4), c.lx * g, c.ly * g);
    }
    const shown = R / this.r, grow = Math.min(1, t / 0.05);
    for (const c of this.sl) { // the front: crystals erupting in turn as it runs, standing once it stops, then sinking
      if (c.key > shown + 0.04) continue;
      const d = R - c.off;
      if (d < 0.2 || d > c.vr) continue;
      let e;
      if (k < 1) { const sw = (R / 0.32 + c.ph) % 1; e = sw < 0.3 ? 0.55 + 0.55 * easeOut(sw / 0.3) : 1.1 - 0.5 * ((sw - 0.3) / 0.7); }
      else e = 1 - fin;
      e *= grow;
      if (e <= 0.04) continue;
      const x = isoX(this.x + c.c * d, this.y + c.s * d), y = isoY(this.x + c.c * d, this.y + c.s * d);
      addCrystal(P, x, y, c.h * e, c.w * Math.min(1, e * 1.3), c.lx * e, c.ly * e);
      if (c.twin) addCrystal(P, x + c.twin * 3, y + 0.8, c.h * e * 0.58, c.w * 0.8, c.lx * e + c.twin * c.h * 0.25, c.ly * e);
    }
    fillCrystals(ctx, P, 1);
  }
}
/** ice crystals: a dark foot, a blue body outlined, a lit face, a white tip, baked once and laid on each one's axes */
const crystalPaths = () => [];
function addCrystal(P, x, y, h, w, lx, ly) { P.push(x, y, h, w, lx, ly); }
let crystalImg = null, footImg = null;
function crystalSprites() { // the body spans u -1..1 (16 px a unit) and v 0..1 (72 px), its tip 4 px from the top
  const c = spriteCanvas(40, 80), x = c.getContext('2d'), X = (u) => 20 + u * 16, Y = (v) => 77 - v * 72, f = 0.17;
  x.lineJoin = 'miter';
  const tri = (a, b, d) => { x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...d); x.closePath(); };
  x.globalAlpha = 0.95; x.fillStyle = '#3f8fd8'; tri([X(-1), Y(0)], [X(0), Y(1)], [X(1), Y(0)]); x.fill();
  x.globalAlpha = 0.85; x.strokeStyle = '#0a2446'; x.lineWidth = 4.6; x.lineJoin = 'round'; x.stroke();
  x.globalAlpha = 0.9; x.fillStyle = '#a8e0ff'; tri([X(-1), Y(0)], [X(0), Y(1)], [X(0.1), Y(0)]); x.fill();
  x.globalAlpha = 1; x.fillStyle = '#f4fcff'; tri([X(-f), Y(1 - f)], [X(0), Y(1)], [X(f), Y(1 - f)]); x.fill();
  crystalImg = frozen(c);
  const g = spriteCanvas(32, 16), gx = g.getContext('2d');
  gx.fillStyle = '#06142a'; gx.beginPath(); gx.ellipse(16, 8, 15.5, 7.5, 0, 0, TAU); gx.fill();
  footImg = frozen(g);
}
function fillCrystals(ctx, P, a) {
  if (!P.length) return;
  if (!crystalImg) crystalSprites();
  const B = ctx.getTransform(), { a: ba, b: bb, c: bc, d: bd, e: be, f: bf } = B;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.5 * a;
  for (let i = 0; i < P.length; i += 6) { const rx = P[i + 3] * 1.6 + 0.5, ry = P[i + 3] * 0.6 + 0.4; ctx.drawImage(footImg, P[i] - rx, P[i + 1] + 0.6 - ry, rx * 2, ry * 2); }
  ctx.globalAlpha = a;
  for (let i = 0; i < P.length; i += 6) { // u runs along the foot (x only), v up the crystal's own leaning axis
    const x = P[i], y = P[i + 1], vx = P[i + 4], vy = P[i + 5] - P[i + 2], ux = P[i + 3];
    ctx.setTransform(ba * ux, bb * ux, ba * vx + bc * vy, bb * vx + bd * vy, ba * x + bc * y + be, bb * x + bd * y + bf);
    ctx.drawImage(crystalImg, -20 / 16, 77 / 72, 40 / 16, -80 / 72);
  }
  ctx.setTransform(B);
  done(ctx);
}
let lastFern = null; // (a skill's second nova on the same spot adds no second fern or front)
function frostNova(x, y, r, dur) {
  const now = G.time || 0;
  if (lastFern && now - lastFern[2] < 0.6 && Math.hypot(x - lastFern[0], y - lastFern[1]) < 0.6) { addFx(new IceFront(x, y, r, dur, { inner: 0.12, hold: 0.35 })); return; } // the second pulse: a front only
  lastFern = [x, y, now];
  addFx(new FrostFern(x, y, r, { grow: dur, dur: Math.max(0.95, dur + 0.75) }), 'ground');
  addFx(new IceFront(x, y, r, dur));
  addFx(new IceShards(x, y, 10, fxN(Math.min(14, 4 + Math.round(r * 2.5))), 1.4, 3.2 + r * 0.4, 0.7)); // chips flung off the burst
  const n = fxN(Math.min(36, 10 + r * 6));
  for (let i = 0; i < n; i++) { // cold air rolling out with the front: a few tumbling flakes and mist on the floor
    const a = (i / n) * TAU + rand(-0.15, 0.15), sp = (r / dur) * rand(0.55, 0.95);
    if (i % 2) spawn({ type: 'flake', x, y, z: rand(6, 18), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(10, 40), g: 90, drag: 1.4, life: dur * rand(1, 1.5), size: rand(0.8, 1.3), long: 1.4, ramp: ICE, rot: a, vr: rand(-6, 6), alpha: 0.75, upd: seen });
    if (i % 3 === 0 && visFloor(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8)) spawn({ type: 'puff', x: x + Math.cos(a) * r * 0.8, y: y + Math.sin(a) * r * 0.8, z: 3, vx: Math.cos(a) * 0.5, vy: Math.sin(a) * 0.5, vz: rand(4, 12), life: rand(0.8, 1.2), size: 4, size1: 12, ramp: MIST, alpha: 0.28, v: randi(0, 3), rot: rand(TAU) });
  }
  light(x, y, r * 1.7, 1.2, 20, '#8ad0ff');
}
const frostNovaSkill = { nova: (nw) => { frostNova(nw.x, nw.y, nw.r, nw.dur); sfx('cold'); return true; } };

// Remorseless Winter: snow wheeling round the knight, small ferns crazing the floor about him
const winterSkill = {
  areaTick: (ar, dt) => {
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2);
    if (Math.random() < dt * 40 * k) {
      const q0 = rand(TAU), r0 = ar.r * rand(0.5, 1), w = rand(2.2, 3.4);
      spawn({ type: 'flake', x: ar.x, y: ar.y, z: rand(4, 50), life: rand(0.8, 1.4), size: rand(1.2, 2.2), long: 1.3, ramp: ['#ffffff', '#d0f0ff'], rot: rand(TAU), vr: rand(-5, 5), alpha: 0.9,
        upd: (p, d) => { const q = q0 + w * (p.max - p.life); p.x = ar.x + Math.cos(q) * r0; p.y = ar.y + Math.sin(q) * r0; p.vx = p.vy = 0; p.z += 6 * d; } });
    }
    if ((ar.fernT = (ar.fernT || 0) - dt) <= 0 && k > 0.5) {
      ar.fernT = 0.45;
      const q = rand(TAU), d = rand(0.3, ar.r * 0.85);
      addFx(new FrostFern(ar.x + Math.cos(q) * d, ar.y + Math.sin(q) * d, rand(0.45, 0.7), { grow: 0.25, dur: 0.9, arms: 6, alpha: 1 }), 'ground');
    }
    light(ar.x, ar.y, ar.r * 1.6, 0.6 * k, 20, '#9ad8ff');
    return true;
  },
  areaDraw: (ctx, ar) => {
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), px = isoX(ar.x, ar.y), py = isoY(ar.x, ar.y), R = ar.r * R2PX;
    onVis(ctx, ar.x, ar.y, ar.r + 0.3, () => { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.16 * k; ctx.fillStyle = '#d8f2ff'; ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.fill(); });
    const spk = ar.spk || (ar.spk = Array.from({ length: Math.round(ar.r * 14) }, (_, i) => [((i + rand(-0.3, 0.3)) / Math.round(ar.r * 14)) * TAU, rand(-0.15, 0.02), rand(3.5, 6.5), rand(1.3, 2), rand(-1.5, 1.5)]));
    const P = crystalPaths(); // the frost's edge: a ring of ice crystals, none off the seen floor
    for (const [q, dr, h, w, lx] of spk) { const x = ar.x + Math.cos(q) * (ar.r + dr), y = ar.y + Math.sin(q) * (ar.r + dr); if (visFloor(x, y)) addCrystal(P, isoX(x, y), isoY(x, y), h * k, w, lx, 0); }
    fillCrystals(ctx, P, k);
    onVis(ctx, ar.x, ar.y, ar.r, () => {
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#e8f8ff'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) { const a0 = ar.t * 2.6 + i * 2.1; ctx.globalAlpha = 0.35 * k; ctx.beginPath(); ctx.ellipse(px, py, R * (0.6 + i * 0.15), R * (0.6 + i * 0.15) * ISO, 0, a0, a0 + 1.4); ctx.stroke(); }
    });
    done(ctx);
    return true;
  },
};

// ================================================================ C2 freeze shatter
// A frozen foe killed bursts into angular glassy ice: irregular splinters (a pale body, a shadowed facet, a white lit
// edge, a dark outline) tumbling on parabolas with ground shadows, glinting as a face turns to the light, skidding to
// rest and melting away; a snow puff and frost on the floor. No blood, no corpse.
class IceShards {
  constructor(x, y, z, n, v0, v1, s = 1, tint = '#8ccff5') {
    Object.assign(this, { t: 0, add: false, tint, sh: [], map: G.world && G.world.map, dur: 1.4 });
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), v = rand(v0, v1), L = rand(3.4, 7.6) * s, W = L * rand(0.32, 0.55);
      this.sh.push({ x, y, z: z + rand(-8, 8) * s, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(50, 170), rot: rand(TAU), vr: rand(-10, 10), tilt: rand(TAU), vt: rand(-14, 14), life: rand(0.8, 1.35), rest: false,
        p: [L, 0, rand(-0.3, 0.3) * L, W, -L * rand(0.5, 0.9), rand(-0.25, 0.25) * W, rand(-0.2, 0.3) * L, -W * rand(0.6, 1)] });
    }
  }
  update(dt) {
    this.t += dt;
    for (const s of this.sh) {
      if (s.rest) continue;
      s.vz -= 420 * dt;
      let nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
      if (this.map && !this.map.isFloor(nx, ny)) { s.vx *= -0.35; s.vy *= -0.35; nx = s.x; ny = s.y; } // they bounce off walls, never sail through
      s.x = nx; s.y = ny; s.z += s.vz * dt; s.rot += s.vr * dt; s.tilt += s.vt * dt;
      if (s.z <= 0) { s.z = 0; if (s.vz < -70) { s.vz *= -0.3; s.vx *= 0.5; s.vy *= 0.5; s.vr *= 0.5; s.vt *= 0.4; } else s.rest = true; }
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const B = ctx.getTransform();
    const m = G.world && G.world.map;
    for (const s of this.sh) {
      const a = clamp((s.life - this.t) / 0.3, 0, 1);
      if (a <= 0 || (m && s.z < 30 && !visFloor(s.x, s.y))) continue; // (at a front wall's foot)
      const x = isoX(s.x, s.y), y = isoY(s.x, s.y), p = s.p, L = p[0];
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.3 * a * clamp(1 - s.z / 120, 0.2, 1); ctx.fillStyle = '#06101c'; // its shadow on the floor
      ctx.beginPath(); ctx.ellipse(x, y, L * 0.7, L * 0.28, 0, 0, TAU); ctx.fill();
      ctx.translate(x, y - s.z); ctx.rotate(s.rot); ctx.scale(1, s.rest ? 0.45 : 0.3 + 0.7 * Math.abs(Math.cos(s.tilt)));
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.lineTo(p[6], p[7]); ctx.closePath();
      ctx.globalAlpha = 0.85 * a; ctx.fillStyle = this.tint; ctx.fill();
      ctx.globalAlpha = 0.6 * a; ctx.strokeStyle = '#0c2440'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[4], p[5]); ctx.lineTo(p[6], p[7]); ctx.closePath(); // the shadowed facet
      ctx.globalAlpha = 0.55 * a; ctx.fillStyle = '#2a64b0'; ctx.fill();
      ctx.globalAlpha = 0.95 * a; ctx.strokeStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke(); // the lit edge
      ctx.setTransform(B);
      const gl = Math.cos(s.tilt);
      if (gl > 0.92 && !s.rest) { ctx.globalCompositeOperation = 'lighter'; star(ctx, x, y - s.z, 4 + L * 0.6, '#ffffff', (gl - 0.92) * 12 * a, 0.3); }
    }
    done(ctx);
  }
}
export function shatter(x, y, z = 24, s = 1, tint = '#8ccff5') {
  const k = Math.sqrt(s);
  addFx(new IceShards(x, y, z, fxN(Math.round(16 * s)), 1.5 * k, 4.6 * k, k, tint));
  for (let i = 0; i < fxN(6); i++) { const a = rand(TAU), sp = rand(1, 3); spawn({ type: 'ember', x, y, z: z + rand(-10, 10), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(30, 110), g: 300, life: rand(0.25, 0.5), size: rand(0.9, 1.4), ramp: ['#ffffff', '#9ad8ff'], add: true, seed: i }); }
  for (let i = 0; i < fxN(6); i++) spawn({ type: 'puff', x: x + rand(-0.3, 0.3), y: y + rand(-0.3, 0.3), z: z * 0.6, vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), vz: rand(4, 18), life: rand(0.6, 1), size: 5 * s, size1: 14 * s, ramp: MIST, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) });
  addFx(new ShatterFlash(x, y, z, s));
  addDecal(x, y, '#b0e0ff', 0.7 * s, 'frost', 0.7);
  light(x, y, 2.5 * s, 1.2, z, '#a8e0ff');
}
class ShatterFlash {
  constructor(x, y, z, s) { Object.assign(this, { x, y, z, s, t: 0, dur: 0.08, add: true }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) { const k = this.t / this.dur, x = isoX(this.x, this.y), y = isoY(this.x, this.y) - this.z; glow(ctx, x, y, 16 * this.s, '#1a5ad0', 0.8 * (1 - k)); star(ctx, x, y, 16 * this.s * (0.6 + k), '#a8dcff', 0.8 * (1 - k), 0.4); hot(ctx, x, y, 3, '#ffffff', 1 - k); done(ctx); }
}
function shatterDeath(tgt, src, info) {
  const frozen = tgt.status && tgt.status.freeze && tgt.status.freeze.t > 0;
  const own = src && (src.isPlayer || (src.owner && src.owner.isPlayer));
  if (!frozen && !(own && info.el === 'cold' && Math.random() < 0.25)) return false;
  const s = clamp((tgt.r || 0.4) / 0.4, 0.8, 2.2), z = clamp((tgt.artH || tgt.spriteH || 40) * (tgt.scale || 1) * 0.45, 14, 70);
  shatter(tgt.x, tgt.y, z, s);
  sfx('cold', 0.9); sfx('crit', 0.4);
  return true;
}

// ================================================================ C3 the blizzard
// Wind-driven snow: short streaks slanting down, denser flakes of every size wobbling and eddying on curl noise, ice
// shards falling fast with a cyan trail and bursting into a ring, a puff, chips and a glint where they land, a haze of
// blown snow inside the zone, rime crystals on its edge (broken where the floor ends).
const WX = 2.6, WY = -1.2; // the blizzard's wind (tiles/s): it drives the snow slanting across the screen
const blizzardSkill = {
  areaTick: (ar, dt) => {
    ar.onTick = null; // (castSkill's falling-shard flavour: this draws its own)
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), r = ar.r, few = G.touch ? 0.5 : 1;
    const pick = () => { // a spot on the zone's seen floor (the snow never lands on a wall or behind one)
      for (let i = 0; i < 6; i++) { const a = rand(TAU), d = Math.sqrt(Math.random()) * r, x = ar.x + Math.cos(a) * d, y = ar.y + Math.sin(a) * d; if (visFloor(x, y)) return [x, y]; }
      return [ar.x, ar.y];
    };
    for (let n = dt * 40 * k * few; n > 0; n--) { // short streaks driven slanting by the wind
      if (n < 1 && Math.random() > n) break;
      const [x, y] = pick(), z = rand(30, 90), vz = -rand(130, 200), T = z / -vz;
      spawn({ type: 'spark', x: x - WX * T, y: y - WY * T, z, vx: WX, vy: WY, vz, g: 0, life: T, size: rand(0.8, 1.6), stretch: 0.025, len: rand(4, 8), ramp: ['#ffffff', '#cdeeff'], hot: '#ffffff', hotV: 9999, add: true });
    }
    for (let n = dt * 62 * k * few; n > 0; n--) { // flakes of every size, wobbling and eddying as they come down
      if (n < 1 && Math.random() > n) break;
      const [x, y] = pick(), z = rand(16, 70), vz = rand(30, 60), T = z / vz, seed = rand(TAU), wob = rand(0.6, 1.6);
      spawn({ type: 'flake', x: x - WX * 0.4 * T, y: y - WY * 0.4 * T, z, vz: -vz, life: T + rand(0.15, 0.4), size: rand(0.8, 2.4), long: rand(1, 1.5), ramp: ['#ffffff', '#e4f6ff', '#b8e0ff'], rot: rand(TAU), vr: rand(-6, 6), alpha: 0.95,
        upd: (p) => { if (p.z <= 1) { p.z = 1; p.vz = p.vx = p.vy = 0; return true; } if (p.z < 30 && !visFloor(p.x, p.y)) return false; const c = curl(p.x * 0.8 + ar.t * 0.4, p.y * 0.8), w = Math.sin(p.life * 6 * wob + seed); p.vx = WX * 0.4 + c[0] * 1.2 + w * 0.8; p.vy = WY * 0.4 + c[1] * 1.2 - w * 0.8; return true; } });
    }
    const sh = ar.shards || (ar.shards = []);
    if (sh.length < 8 && Math.random() < dt * 7 * k) { const [x, y] = pick(), z = rand(110, 150), T = z / 380; sh.push({ x: x - WX * T, y: y - WY * T, z }); }
    for (let i = sh.length - 1; i >= 0; i--) { // the shards falling; where one lands: a ring, a puff, chips, a glint
      const s = sh[i];
      s.x += WX * dt; s.y += WY * dt; s.z -= 380 * dt;
      if (s.z > 2) continue;
      sh.splice(i, 1);
      spawn({ type: 'pop', x: s.x, y: s.y, z: 1, life: 0.35, size: 3, size1: 16, ramp: ['#e8f8ff', '#5ab0f0'], add: true, w: 1.6 });
      spawn({ type: 'puff', x: s.x, y: s.y, z: 3, vz: 12, life: 0.55, size: 3, size1: 10, ramp: ['#f2faff', '#b8dcf4'], alpha: 0.55, v: randi(0, 3), rot: rand(TAU) });
      for (let j = 0; j < 3; j++) { const q = rand(TAU), v = rand(0.8, 1.8); spawn({ type: 'flake', x: s.x, y: s.y, z: 2, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(40, 80), g: 320, life: 0.4, size: rand(1, 1.6), long: 1.8, ramp: ICE, rot: q, vr: rand(-10, 10) }); }
      addFx(new Glint(s.x, s.y, 4));
      if (Math.random() < 0.5) addDecal(s.x, s.y, '#c8ecff', rand(0.2, 0.32), 'frost', 0.5);
    }
    light(ar.x, ar.y, r * 1.6, 0.55 * k, 30, '#a8dcff');
    return true;
  },
  areaDraw: (ctx, ar) => {
    const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), px = isoX(ar.x, ar.y), py = isoY(ar.x, ar.y), R = ar.r * R2PX, t = ar.t, reach = ar.reach || (ar.reach = reachRound(ar.x, ar.y, ar.r, 56));
    onVis(ctx, ar.x, ar.y, ar.r + 0.3, () => { // the haze, the drift, the rime and the gusts lie on the seen floor only
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 6; i++) { // a haze of blown snow inside the zone (lit puffs: it has volume)
        const q = t * (0.25 + i * 0.05) + i * 1.05, d = R * (0.15 + 0.4 * ((i * 0.37) % 1)), s = R * (0.42 + 0.08 * Math.sin(t + i));
        ctx.globalAlpha = 0.15 * k; ctx.drawImage(puffSprite('#e6f4ff', i % 4), px + Math.cos(q) * d - s, py + Math.sin(q) * d * ISO - 8 - s * 0.55, s * 2, s * 1.1);
      }
      floorRingPath(ctx, ar.x, ar.y, ar.r * 0.96, reach, 0.05, 3.1); // a drift of snow just inside the edge
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha = 0.2 * k; ctx.strokeStyle = '#f2faff'; ctx.lineWidth = 6; ctx.stroke();
      const rime = ar.rime || (ar.rime = Array.from({ length: 44 }, (_, i) => [((i + rand(-0.35, 0.35)) / 44) * TAU, rand(0.05, 0.22), rand(2.5, 5), rand(1.1, 1.8), rand(-1.5, 1.5)]));
      const P = crystalPaths(); // rime crystals standing along the edge, none off the seen floor
      for (const [q, l, h, w, lx] of rime) { const x = ar.x + Math.cos(q) * (ar.r - l), y = ar.y + Math.sin(q) * (ar.r - l); if (visFloor(x, y)) addCrystal(P, isoX(x, y), isoY(x, y), h * Math.min(1, ar.t * 2.5), w, lx, 0); }
      fillCrystals(ctx, P, k);
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#dff4ff';
      for (let i = 0; i < 3; i++) { // gusts turning inside it, thick at their heads
        const a0 = t * 1.8 + i * 2.1, rr = R * (0.42 + i * 0.18);
        for (let j = 0; j < 6; j++) { const q0 = a0 - j * 0.17; ctx.globalAlpha = 0.3 * k * (1 - j / 6); ctx.lineWidth = j < 2 ? 2 : 1; ctx.beginPath(); ctx.ellipse(px, py, rr, rr * ISO, 0, q0 - 0.17, q0); ctx.stroke(); }
      }
    });
    const vx = (WX - WY) * HW, vy = (WX + WY) * HH + 380, sp = Math.hypot(vx, vy), nx = vx / sp, ny = vy / sp;
    for (const s of ar.shards || []) { // the shards: a cyan trail tapering behind a pale splinter
      const x = isoX(s.x, s.y), y = isoY(s.x, s.y) - s.z;
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt';
      for (let c = 0; c < 3; c++) { ctx.globalAlpha = (0.6 - c * 0.17) * k; ctx.strokeStyle = '#2a8ae8'; ctx.lineWidth = 4 - c; line(ctx, x - nx * c * 14, y - ny * c * 14, x - nx * (c + 1) * 14, y - ny * (c + 1) * 14); }
      ctx.globalAlpha = 0.85 * k; ctx.strokeStyle = '#bfeeff'; ctx.lineWidth = 1; line(ctx, x, y, x - nx * 18, y - ny * 18);
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath(); ctx.moveTo(x + nx * 7, y + ny * 7); ctx.lineTo(x - ny * 3, y + nx * 3); ctx.lineTo(x - nx * 10, y - ny * 10); ctx.lineTo(x + ny * 3, y - nx * 3); ctx.closePath();
      ctx.globalAlpha = 0.95 * k; ctx.fillStyle = '#e4f8ff'; ctx.fill(); ctx.globalAlpha = 0.55 * k; ctx.strokeStyle = '#0c2a50'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + nx * 7, y + ny * 7); ctx.lineTo(x + ny * 3, y - nx * 3); ctx.lineTo(x - nx * 10, y - ny * 10); ctx.closePath(); ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#4a90d8'; ctx.fill();
    }
    done(ctx);
    return true;
  },
};
class Glint { // a frost star for a few frames
  constructor(x, y, z) { Object.assign(this, { x, y, z, t: 0, dur: 0.22, add: true, rot: rand(TAU) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) { const k = this.t / this.dur; star(ctx, isoX(this.x, this.y), isoY(this.x, this.y) - this.z, 10 * (1 - k * 0.5), '#ffffff', 1 - k, this.rot); ctx.globalAlpha = 1; }
}

// ================================================================ E8 frost burst
// A cold explosion: a short star flash, glassy ice splinters flung out glinting, a ring of frost, ferns crazing the
// floor, frost vapour that lingers and rises.
export function frostBurst(x, y, r, opts = {}) {
  if (opts.lightFx) { addFx(new IceShards(x, y, 14, 4, 1.2, 2.4, 0.7)); return; }
  addFx(new FrostFern(x, y, r * 0.95, { grow: 0.22, dur: 0.95 }), 'ground');
  addFx(new IceFront(x, y, r, 0.22, { hold: 0.4 }));
  addFx(new ShatterFlash(x, y, 14, Math.min(2.2, 0.7 + r * 0.5)));
  addFx(new IceShards(x, y, 12, fxN(Math.min(22, 8 + Math.round(r * 6))), 1.4 * (0.6 + r * 0.4), 4.2 * (0.6 + r * 0.4), 0.8 + r * 0.15));
  for (let i = 0; i < fxN(Math.min(8, 2 + r * 2)); i++) { const a = rand(TAU), sp = rand(2, 5) * (0.6 + r * 0.4); spawn({ type: 'spark', x, y, z: 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(30, 110), g: 300, life: rand(0.2, 0.4), size: 1.1, ramp: ['#d8f2ff', '#5aa8e8'], add: true, upd: seen }); }
  for (let i = 0; i < fxN(Math.round(5 + r * 3)); i++) { const a = rand(TAU), d = rand(0, r * 0.8); if (visFloor(x + Math.cos(a) * d, y + Math.sin(a) * d)) spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: 6, vx: Math.cos(a) * 0.4, vy: Math.sin(a) * 0.4, vz: rand(6, 18), life: rand(0.9, 1.5), size: 5, size1: 12 + r * 4, ramp: MIST, alpha: 0.36, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.5, 0.5) }); }
  addDecal(x, y, '#b0e0ff', r * 0.8, 'frost', 0.6);
  light(x, y, 3 + r * 2.5, 1.4, 20, '#9ad8ff');
  if (r >= 1.6) flash(0.05);
  if (opts.shake !== false) camera.shake(Math.min(12, 2 + r * 2.6 * (opts.shakeMul ?? 1)));
  if (opts.sound !== false) sfx(r > 1.2 ? 'explode' : 'cold', Math.min(1, 0.5 + r * 0.25));
}
function coldBlast(x, y, r, el, fx, opts) {
  if (el !== 'cold') return false;
  if (opts.sk && String(opts.sk).startsWith('arcane_sorcerer')) return false; // the Astronomer's moons and comets are his own
  frostBurst(x, y, r, opts);
  return true;
}

// ================================================================ P1 blood orbs
// Droplets gather into two rings of glossy blood drops turning against each other (teardrops stretched along their
// path, one specular dot, tapered curving tails), then lash out to the nova's edge, never past a wall, and burst into
// spatter where they land.
class BloodOrbit {
  constructor(x, y, r, n = 8) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.62, add: false, orbs: [] });
    const map = G.world && G.world.map, A = 0.24;
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
      const o = { a: (i / n) * TAU + ring * (Math.PI / n), dir: ring ? -1 : 1, rr: ring ? 0.32 : 0.52, s: rand(0.8, 1.2), burst: false, at: null };
      const end = o.a + o.dir * (A * 6 + 0.16 * 2); // where it lashes out: no further than the wall that way
      o.max = map ? Math.max(0.4, Math.min(r, map.rayLength(x, y, end, r) - 0.25)) : r;
      this.orbs.push(o);
    }
    this.reach = reachRound(x, y, r * 1.05);
    light(x, y, r * 1.6, 1, 20, '#ff2020');
  }
  pos(o, t = this.t) {
    t = Math.max(0, t);
    const A = 0.24, ang = o.a + o.dir * (t < A ? t * 6 : A * 6 + (t - A) * 2);
    const g = Math.min(this.r * o.rr, 0.8 + o.rr * 1.2, o.max), rad = t < A ? g * easeOut(t / A) : lerp(g, o.max, easeOut3(Math.min(1, (t - A) / 0.16)));
    return [this.x + Math.cos(ang) * rad, this.y + Math.sin(ang) * rad, ang, rad];
  }
  pop(o, x, y, ang) { // an orb bursts: spatter that only lands on the floor, a ring on it
    o.burst = true; o.at = [x, y];
    if (gore()) for (let i = 0; i < 4; i++) { const q = ang + rand(-0.6, 0.6), s = rand(1, 3); spawn({ type: 'blood', x, y, z: 16, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(20, 80), g: 260, drag: 0.6, life: 2, size: rand(1.2, 2.4), color: i % 2 ? '#8a0b08' : '#5a0404', upd: (p) => visFloor(p.x, p.y) }); }
    spawn({ type: 'pop', x, y, z: 1, life: 0.35, size: 2, size1: 10, ramp: ['#e02030', '#7a0010'], add: true, w: 1.6 });
  }
  update(dt) {
    this.t += dt;
    for (const o of this.orbs) {
      if (o.burst) continue;
      const [x, y, ang] = this.pos(o);
      if (!visFloor(x, y)) { const [lx, ly] = o.last || [this.x, this.y]; this.pop(o, lx, ly, ang); continue; } // a wall (or the floor it hides) stops it
      o.last = [x, y];
      if (this.t >= 0.4) this.pop(o, x, y, ang);
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, fade = t > 0.4 ? 1 - (t - 0.4) / (this.dur - 0.4) : Math.min(1, t / 0.08);
    const cx = isoX(this.x, this.y), cy = isoY(this.x, this.y);
    onVis(ctx, this.x, this.y, this.r + 0.4, () => {
      ctx.globalCompositeOperation = 'lighter';
      floorGlow(ctx, cx, cy, Math.min(this.r, 1.6) * R2PX * Math.min(1, t * 3), '#a00010', 0.3 * fade);
      if (t > 0.3) { // the edge it lashes to, only where there is floor
        floorRingPath(ctx, this.x, this.y, this.r * easeOut(Math.min(1, (t - 0.24) / 0.2)), this.reach, 0.04, 7.7);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * fade; ctx.strokeStyle = '#1a0004'; ctx.lineWidth = 4; ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * fade; ctx.strokeStyle = '#c01020'; ctx.lineWidth = 2; ctx.stroke();
      }
    });
    const N = 11, H = (x, y, ang) => [isoX(x, y), isoY(x, y) - 18 - Math.sin(ang * 2 + t * 6) * 3];
    for (const o of this.orbs) {
      if (o.burst) continue;
      const s = 3 * o.s, tail = [];
      let run = 0, lx = 0, ly = 0;
      for (let j = 0; j <= N; j++) { // the tail: the orb's own path just behind it, at most ~0.8 tile of it (never through a wall)
        const tt = t - j * 0.014;
        if (tt < 0) break;
        const [x, y, ang] = this.pos(o, tt);
        if (j && (!visFloor(x, y) || (run += Math.hypot(x - lx, y - ly)) > 0.8)) break;
        lx = x; ly = y;
        tail.push(...H(x, y, ang));
      }
      const [px, py] = tail.length ? [tail[0], tail[1]] : H(...this.pos(o).slice(0, 2), 0);
      const d = tail.length >= 4 ? Math.atan2(py - tail[3], px - tail[2]) : 0, v = tail.length >= 4 ? Math.hypot(px - tail[2], py - tail[3]) : 0;
      if (tail.length >= 6) {
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.55 * fade; ctx.strokeStyle = '#1a0004'; taper(ctx, tail, (u) => s * 1.5 * (1 - u) + 0.5, 1, 1);
        ctx.globalAlpha = 0.95 * fade; ctx.strokeStyle = '#8c0a18'; taper(ctx, tail, (u) => s * 1.5 * (1 - u) + 0.5);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.7 * fade; ctx.strokeStyle = '#ff3a48'; taper(ctx, tail.slice(0, Math.max(4, (tail.length * 0.6) & ~1)), () => 1); // a lit thread along its near half
      }
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, px, py, s * 2.4, '#c00c1c', 0.3 * fade);
      drawDrop(ctx, px, py, d, s, 1.4 + Math.min(1.6, v * 0.15), fade);
    }
    done(ctx);
  }
}
const bloodNovaSkill = { nova: (nw) => { addFx(new BloodOrbit(nw.x, nw.y, nw.r, nw.r > 1.8 ? 10 : 8)); sfx('blood'); return true; } };

// ================================================================ P2 the bubbling pool
// A toxic pool: a dark body, a slow sheen, bubbles swelling and popping (rings and droplets), low wisps curling off
// it. The hero's pools have a soft organic edge with a meniscus catching the light on the near side (nothing like an
// enemy telegraph); monsters' pools wear the hostile language: a crisp 3 px red-orange rim over a dark hairline,
// sparks crawling round it.
const POOLS = {
  poison: { dark: '#10280a', mid: '#3a7a14', rim: '#a8ff40', hi: '#eaffb0', wisp: '#5a8a20' },
  witch: { dark: '#16200a', mid: '#6a9a10', rim: '#d8ff50', hi: '#f8ffc0', wisp: '#8a9a30' },
  acid: { dark: '#06143a', mid: '#1c50c0', rim: '#5aa8ff', hi: '#d8eeff', wisp: '#3a70c0' },
  foe: { dark: '#1c2406', mid: '#5a6e10', rim: '#c8d838', hi: '#fff0b0', wisp: '#6a7020', hostile: true },
};
function poolTick(ar, dt, P) {
  const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), r = ar.r;
  if (ar.seedN == null) ar.seedN = rand(1, 60);
  const bub = ar.bub || (ar.bub = []);
  if (bub.length < (G.touch ? 6 : 12) && Math.random() < dt * 14 * k * Math.min(2, r)) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.85;
    bub.push({ x: ar.x + Math.cos(a) * d - (ar.follow ? ar.x : 0), y: ar.y + Math.sin(a) * d - (ar.follow ? ar.y : 0), t: 0, life: rand(0.5, 1.1), s: rand(4, 8.5) });
  }
  for (let i = bub.length - 1; i >= 0; i--) {
    const b = bub[i];
    b.t += dt;
    if (b.t < b.life) continue;
    bub.splice(i, 1);
    const x = b.x + (ar.follow ? ar.x : 0), y = b.y + (ar.follow ? ar.y : 0);
    spawn({ type: 'pop', x, y, z: 1, life: 0.3, size: b.s * 0.8, size1: b.s * 3.2, ramp: [P.hi, P.rim], add: true, w: 1.3 });
    for (let j = 0; j < 3; j++) { const q = rand(TAU), v = rand(0.4, 1); spawn({ type: 'dot', x, y, z: 2, vx: Math.cos(q) * v, vy: Math.sin(q) * v, vz: rand(30, 60), g: 200, life: 0.4, size: 1.4, color: P.rim }); }
  }
  if (Math.random() < dt * 5 * k) { // low wisps curling off
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.8;
    spawn({ type: 'puff', x: ar.x + Math.cos(a) * d, y: ar.y + Math.sin(a) * d, z: 2, vz: rand(5, 12), life: rand(1, 1.6), size: 4, size1: 13, ramp: [P.wisp, P.mid, P.dark], alpha: 0.32, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.5, 0.5),
      upd: (p) => { const c = curl(p.x * 0.7, p.y * 0.7 + ar.t * 0.3); p.vx = c[0] * 0.8; p.vy = c[1] * 0.8; } });
  }
  light(ar.x, ar.y, r * 1.5, 0.7 * k, 10, P.hostile ? HOSTILE : P.rim);
  return true;
}
function poolDraw(ctx, ar, P) {
  const k = Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2), px = isoX(ar.x, ar.y), py = isoY(ar.x, ar.y), R = ar.r * R2PX, pu = 0.5 + 0.5 * Math.sin(ar.t * 2.6), t = ar.t, sd = ar.seedN || 1;
  const edge = (wob, q0 = 0, q1 = TAU, n = 40) => { // the pool's outline: a crisp ellipse (wob 0) or an organic puddle
    ctx.beginPath();
    for (let i = 0; i <= n; i++) { const q = q0 + ((q1 - q0) * i) / n, rr = R * (1 + wob * noise2(Math.cos(q) * 1.6 + sd, Math.sin(q) * 1.6 + t * 0.25)); ctx[i ? 'lineTo' : 'moveTo'](px + Math.cos(q) * rr, py + Math.sin(q) * rr * ISO); }
  };
  const wob = P.hostile ? 0 : 0.08;
  ctx.globalCompositeOperation = 'source-over';
  edge(wob); ctx.closePath(); ctx.globalAlpha = 0.5 * k; ctx.fillStyle = P.dark; ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  floorGlow(ctx, px, py, R * 1.0, P.mid, (0.5 + 0.2 * pu) * k);
  for (let i = 0; i < 3; i++) { // a slow sheen sliding over the surface
    const q = t * (0.4 + i * 0.17) + i * 2.1, d = R * 0.45;
    floorGlow(ctx, px + Math.cos(q) * d, py + Math.sin(q) * d * ISO, R * 0.45, P.rim, 0.1 * k);
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (P.hostile) { // the hostile language: a dark hairline, a 3 px red-orange rim pulsing, sparks crawling round it
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.75 * k; ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(px, py, R + 1, (R + 1) * ISO, 0, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (0.7 + 0.25 * pu) * k; ctx.strokeStyle = HOSTILE; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = HOSTILE_HOT;
    for (let i = 0; i < 7; i++) {
      const q = t * (1 + (i % 3) * 0.2) + (i * TAU) / 7 + noise2(i, t * 0.5) * 0.4;
      for (let j = 0; j < 4; j++) { ctx.globalAlpha = k * (1 - j / 4) * 0.9; ctx.lineWidth = j ? 1 : 2; ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, q - (j + 1) * 0.06, q - j * 0.06); ctx.stroke(); }
      hot(ctx, px + Math.cos(q) * R, py + Math.sin(q) * R * ISO, 3, HOSTILE_HOT, 0.8 * k);
    }
  } else { // the hero's: a soft organic edge, a meniscus catching the light along the near side, no hard rim
    edge(wob); ctx.closePath(); ctx.globalAlpha = (0.2 + 0.1 * pu) * k; ctx.strokeStyle = P.rim; ctx.lineWidth = 4; ctx.stroke();
    edge(wob, 0.25, Math.PI - 0.25, 20); ctx.globalAlpha = (0.45 + 0.2 * pu) * k; ctx.strokeStyle = P.hi; ctx.lineWidth = 1; ctx.stroke();
  }
  for (const b of ar.bub || []) { // the bubbles swelling
    const x = isoX(b.x + (ar.follow ? ar.x : 0), b.y + (ar.follow ? ar.y : 0)), y = isoY(b.x + (ar.follow ? ar.x : 0), b.y + (ar.follow ? ar.y : 0)), s = b.s * easeOut(Math.min(1, b.t / b.life));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.85 * k; ctx.fillStyle = P.mid;
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.4, s, s * 0.75, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * k; ctx.fillStyle = P.hi;
    ctx.beginPath(); ctx.arc(x - s * 0.35, y - s * 0.75, Math.max(0.6, s * 0.25), 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.6 * k; ctx.strokeStyle = P.rim; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y - s * 0.4, s, s * 0.75, 0, 0, TAU); ctx.stroke();
  }
  done(ctx);
  return true;
}
const poolSkill = (P) => ({ areaTick: (ar, dt) => poolTick(ar, dt, P), areaDraw: (ctx, ar) => poolDraw(ctx, ar, P) });
function foePool(ar, dt) {
  if (ar.fx !== 'poison' || ar.mode !== 'zone' || ar.team !== 'enemy') return false;
  if (!ar.fxDraw) ar.fxDraw = (ctx, a) => poolDraw(ctx, a, POOLS.foe);
  return poolTick(ar, dt, POOLS.foe);
}

// ================================================================ P3 miasma
// A rolling cloud of plague smoke: big lit puffs racing out to the nova's edge (never past a wall), slowing and turning
// as they roll, a dark underbelly, the middle filling in, a few toxic glints, a shadow on the floor under it and a low
// haze lingering after.
const PLAGUE = ['#b4cc58', '#86a030', '#56701c', '#2c3c10'];
function miasma(x, y, r, dur, P = POOLS.poison) {
  const n = fxN(Math.min(28, 12 + r * 6)), map = G.world && G.world.map;
  const swirl = (p, d) => { const c = curl(p.x * 0.9, p.y * 0.9 + (G.time || 0) * 0.5); p.vx += c[0] * d * 4; p.vy += c[1] * d * 4; };
  const reach = (a) => Math.max(0.3, Math.min(r, map ? map.rayLength(x, y, a, r) - 0.2 : r));
  for (let i = 0; i < n; i++) { // the rolling front
    const a = (i / n) * TAU + rand(-0.15, 0.15), R = reach(a) * rand(0.62, 0.95), drag = 2.6, v = R * drag * 1.1;
    spawn({ type: 'puff', x, y, z: rand(5, 16), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(-2, 8), drag, life: rand(1.3, 1.9), size: rand(9, 12), size1: rand(28, 40), v: randi(0, 3), rot: rand(TAU), vr: rand(-1.6, 1.6), ramp: PLAGUE, alpha: rand(0.42, 0.55), upd: swirl });
    const R2 = reach(a) * Math.sqrt(rand(0.02, 0.5)), q = a + rand(-0.4, 0.4); // the body filling in, heaped up in the middle
    spawn({ type: 'puff', x, y, z: rand(8, 30), vx: Math.cos(q) * R2 * drag, vy: Math.sin(q) * R2 * drag, vz: rand(4, 12), drag, life: rand(1.2, 1.8), size: 10, size1: rand(28, 40), v: randi(0, 3), rot: rand(TAU), vr: rand(-1.2, 1.2), ramp: i % 2 ? PLAGUE : ['#c8dc70', '#9ab840', '#6a8a24', '#34481a'], alpha: 0.42, upd: swirl });
    if (i % 2 === 0) { const R3 = reach(a) * rand(0.4, 0.85); spawn({ type: 'puff', x, y, z: 2, vx: Math.cos(a) * R3 * drag, vy: Math.sin(a) * R3 * drag, vz: 2, drag, life: rand(1.4, 2), size: 10, size1: rand(30, 40), v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), ramp: ['#2a3a0c', '#1c280a', '#101806'], alpha: 0.42, upd: swirl }); } // the dark underbelly
  }
  for (let i = 0; i < fxN(8); i++) { const a = rand(TAU), d = reach(a) * rand(0.2, 0.8); spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(8, 18), vz: rand(4, 10), life: rand(0.8, 1.2), size: 5, size1: 12, ramp: [P.rim, P.mid], alpha: 0.2, v: randi(0, 3), rot: rand(TAU), add: true, upd: swirl }); }
  for (let i = 0; i < fxN(8); i++) { const a = rand(TAU), d = reach(a) * rand(0.3, 0.9); spawn({ type: 'ember', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(6, 20), vz: rand(6, 16), life: rand(0.8, 1.4), size: rand(0.7, 1.1), ramp: [P.hi, P.rim], add: true, seed: rand(9), fl: 9 }); }
  for (let i = 0; i < fxN(8); i++) { const a = rand(TAU), d = reach(a) * rand(0.3, 0.9); spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: 2, vz: rand(1, 4), life: rand(2, 2.6), size: 12, size1: 28, ramp: [P.mid, P.wisp, P.dark], alpha: 0.28, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.3, 0.3), upd: swirl }); } // the low haze after
  addFx({ t: 0, add: false, update(dt) { this.t += dt; return this.t < dur + 1.4; }, draw(ctx) { // its shadow on the floor, a faint toxic glow in it
    const k = easeOut(Math.min(1, this.t / (dur + 0.3))), f = 1 - Math.max(0, (this.t - dur - 0.4) / 1), px = isoX(x, y), py = isoY(x, y);
    ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, px, py, r * R2PX * 1.05 * k, '#0a1404', 0.4 * f);
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, py, r * R2PX * 0.9 * k, P.mid, 0.2 * f);
    done(ctx);
  } }, 'ground');
  light(x, y, r * 1.6, 1, 16, P.rim);
}
const miasmaSkill = { nova: (nw) => { miasma(nw.x, nw.y, nw.r, nw.dur); sfx('poison'); return true; } };

// ================================================================ P4 contagion
// Green tendrils draw out from the cursed point to every foe the curse took, wriggling on noise, tapering 4 px -> 1 px
// over a dark underline with a pale core along their first half, a puff of plague on each host; the curse's reach a
// blotchy edge, thick and thin by turns.
class Contagion {
  constructor(x, y, r, hosts) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.85, add: false, seed: rand(50), reach: reachRound(x, y, r), hosts: hosts.slice(0, 10).map((h) => ({ h, bend: rand(-1, 1) * 0.9, hit: false, ph: rand(50) })) });
    light(x, y, r * 1.5, 0.9, 10, '#a8ff40');
  }
  update(dt) {
    this.t += dt;
    for (const o of this.hosts) if (!o.hit && this.t > 0.15) {
      o.hit = true;
      const h = o.h;
      for (let i = 0; i < fxN(5); i++) spawn({ type: 'puff', x: h.x + rand(-0.2, 0.2), y: h.y + rand(-0.2, 0.2), z: rand(16, 32), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(6, 16), life: rand(0.6, 1), size: 4, size1: 11, ramp: PLAGUE, alpha: 0.5, v: randi(0, 3), rot: rand(TAU) });
      spawn({ type: 'pop', x: h.x, y: h.y, z: 1, life: 0.35, size: 3, size1: 16, ramp: ['#d8ff80', '#70c020'], add: true, w: 1.8 });
    }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, grow = easeOut(Math.min(1, t / 0.15)), a = t < 0.5 ? 1 : 1 - (t - 0.5) / (this.dur - 0.5);
    const ax = isoX(this.x, this.y), ay = isoY(this.x, this.y) - 4;
    ctx.globalCompositeOperation = 'lighter';
    onVis(ctx, this.x, this.y, this.r + 0.4, () => {
      floorGlow(ctx, ax, ay + 4, this.r * R2PX * 0.8, '#3a7a10', 0.25 * a);
      ctx.globalCompositeOperation = 'source-over';
      blotchRing(ctx, this.x, this.y, this.r * easeOut(Math.min(1, t / 0.25)), this.reach, this.seed, 0.85 * a, '#7ac428', '#0e1a04', 4);
    });
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const o of this.hosts) {
      const h = o.h, bx = isoX(h.x, h.y), by = isoY(h.x, h.y) - 24, len = Math.hypot(bx - ax, by - ay) || 1, qx = -(by - ay) / len, qy = (bx - ax) / len;
      const N = 14, pts = [];
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * grow, bend = Math.sin(u * Math.PI) * (o.bend * len * 0.3 + noise2(u * 3.2 - t * 2.4, o.ph) * 7);
        pts.push(lerp(ax, bx, u) + qx * bend, lerp(ay, by, u) + qy * bend);
      }
      const wf = (u) => 1.2 + 4.8 * (1 - u) * (0.85 + 0.15 * Math.sin(u * 19 - t * 14 + o.ph)); // swelling as it feeds
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.7 * a; ctx.strokeStyle = '#0c1604'; taper(ctx, pts, wf, 1, 2);
      ctx.globalAlpha = 0.95 * a; ctx.strokeStyle = '#4e9a14'; taper(ctx, pts, wf);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.8 * a; ctx.strokeStyle = '#c8f080'; taper(ctx, pts.slice(0, N + 2), (u) => (u < 0.5 ? 2 : 1));
      if (o.hit) glow(ctx, bx, by, 12, '#7ad020', 0.6 * a);
    }
    done(ctx);
  }
}
const infestSkill = { curse: (x, y, r, E, p) => { addFx(new Contagion(x, y, r, p.world ? p.world.hostiles(p.team, x, y, r) : [])); sfx('poison', 0.7); return true; } };

// ================================================================ demos (tools/tests/spellfx.js)
/** the demos cast the real skill at foe f (aimed there: channels follow the aim) */
function cast(p, name, f) {
  const sk = CLASS_SKILLS[p.classId].find((s) => s.name === name);
  if (!sk) throw new Error('no skill ' + name + ' for ' + p.classId);
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null;
  p.aim = [f.x, f.y];
  p.tryUseSkill(sk, f.x, f.y, f);
}
const far = (foes) => foes.reduce((b, f) => (f.x > b.x ? f : b), foes[0]);
class Driver { // runs fn(t, dt) every frame for dur seconds (the demos' fake monster moves)
  constructor(dur, fn) { Object.assign(this, { dur, fn, t: 0 }); }
  update(dt) { this.t += dt; this.fn(this.t, dt); return this.t < this.dur; }
  draw() {}
}

export const DEFS = {
  fx: {
    disintegrate: { name: 'Layered Laser', cat: 'beam', cls: 'wizard', at: [8, 30, 70], focus: [2.4, -0.4],
      desc: 'Dark underlay, wide soft glow, deep body with energy dashes scrolling out along it, a width pulse, a white core; a flare at the staff tip and a churning impact (the brightest point) spraying sparks, motes peeling off its sides.',
      uses: 'Disintegrate Beam, Inferno Beam (fire), Prismatic Lance (hue-shifting), Lunar Flare, Annihilator Beam.',
      demo(w, p, foes) { cast(p, 'Disintegrate Beam', foes[1]); } },
    orbital: { name: 'Orbital Strike', cat: 'beam', cls: 'gunner', at: [10, 40, 100], focus: [2.6, -1.2],
      desc: 'The beam becomes a thin targeting laser; a column of light falls from the top of the screen onto its end, follows the aim, scorches a trail of glowing embers, flares, and kicks up debris and smoke.',
      uses: 'Orbital Death Laser (Gunner).',
      demo(w, p, foes) { cast(p, 'Orbital Death Laser', foes[0]); const a = foes[0], b = foes[4]; w.addHazard(new Driver(2.6, (t) => { const k = Math.min(1, t / 2); p.aim = [lerp(a.x, b.x, k), lerp(a.y, b.y, k)]; })); } },
    sunray: { name: 'Judgment Ray', cat: 'beam', cls: 'paladin', at: [10, 40, 80], focus: [2.4, -0.6],
      desc: 'A wide soft god-ray widening from the weapon, its edges shimmering on noise, bands of light running down it, dust motes and feathers drifting in it, a radiant burst where it lands.',
      uses: 'Judgment Beam, Pillar of Nirvana, Lance of Light, Final Lance.',
      demo(w, p, foes) { cast(p, 'Judgment Beam', foes[1]); } },
    railgun: { name: 'Rail Shot', cat: 'beam', cls: 'gunner', biome: 'storm', at: [6, 30, 75], focus: [2.6, -0.4],
      desc: 'A white-hot line tapering from the muzzle, wound with a double helix whose phase and reach wander on noise (the near half of each turn bright, the far half dim), a flash cone and rings standing across the barrel, a punch-through flare; it leaves an ionised trail that breaks into motes.',
      uses: 'Rail Shot (Gunner); any instant laser beam.',
      demo(w, p, foes) { cast(p, 'Rail Shot', foes[1]); } },
    refractor: { name: 'Prismatic Refractor', cat: 'beam', cls: 'wizard', biome: 'crystal', at: [12, 26, 42], focus: [3, -0.4],
      desc: 'NEW ABILITY. A spinning faceted crystal (a hexagonal bipyramid lit from the upper left, dark-outlined, gem glints orbiting); on its first foe its light splits into seven gem-toned rays (ruby to amethyst) of differing reach, each widening as it disperses and a hit, with a chromatic flare at the split.',
      uses: 'Prismatic Refractor (Wizard, replaces Chromatic Orb).',
      demo(w, p, foes) { cast(p, 'Prismatic Refractor', foes[0]); } },
    siphon: { name: 'Life Siphon', cat: 'beam', cls: 'necromancer', biome: 'void', at: [10, 36, 70], focus: [1.8, -0.4],
      desc: 'Two dark-red strands wandering on noise from the victim to the caster, thick at the victim and thinning to the hand over a dark underline, glossy blood drops running along them, a pulse at the caster as each arrives.',
      uses: 'Blood Drain (Necromancer).',
      demo(w, p, foes) { cast(p, 'Blood Drain', foes[0]); } },
    frostray: { name: 'Freezing Breath', cat: 'beam', cls: 'death_knight', biome: 'frozen', at: [12, 50, 110], focus: [2.2, -0.4],
      desc: 'A cone of cold air (pale body, deep cyan heart, billowing edge), wind lines racing out of the weapon, mist in a cyan ramp rolling out and settling low, six-spoked rime crystals forming in the air and glinting, frost spreading on the floor; white only at the mouth.',
      uses: "Sindragosa's Fury (Death Knight).",
      demo(w, p, foes) { cast(p, "Sindragosa's Fury", foes[0]); } },
    eyelaser: { name: 'Charged Eye Laser', cat: 'enemy', cls: 'wizard', biome: 'cathedral', at: [16, 46, 62], focus: [2.5, -0.6],
      desc: "The hostile language: through the wind-up the eye charges and the floor is marked (a sweep's fan with its arc and chevrons, a boss beam's strip filling to the damage moment); then a hollow beam (serrated red-orange edges round a dark heart over a dark hairline) sweeps, burning the floor it crosses. A boss's beam is one huge blast with a refracting shock where it lands (never on the hero).",
      uses: "Monsters' sweep move (eyes), boss_beam pattern.",
      demo(w, p, foes) {
        // stand-ins for the monsters (a real one handed a half-made action would run it)
        const stand = (f) => ({ x: f.x, y: f.y, facing: Math.atan2(p.y - f.y, p.x - f.x), artH: f.artH, spriteH: f.spriteH, scale: f.scale, fly: f.fly, el: 'phys' });
        const m = stand(far(foes)), act = { kind: 'mv_sweep', t: 0, windup: 0.5, a: Math.atan2(p.y - m.y, p.x - m.x) - 0.9, dir: 1, left: 1.8, len: 7 };
        m.action = act; m.state = 'windup';
        foeBeams('windup', m, act);
        w.addHazard(new Driver(1.6, (t, dt) => {
          if (t < 0.5) return;
          if (act.left <= 0) { m.action = null; m.state = 'idle'; return; }
          m.state = 'act';
          act.a += act.dir * 2 * dt; act.left -= 2 * dt; m.facing = act.a;
          const L = w.map.rayLength(m.x, m.y, act.a, act.len);
          foeBeams('sweep', m, { ex: m.x + Math.cos(act.a) * L, ey: m.y + Math.sin(act.a) * L, el: 'phys', act, dt });
        }));
        const b = stand(foes[0]), a1 = Math.atan2(p.y - b.y, p.x - b.x), ang = [0.6, -0.6, 0.9, -0.9].map((o) => a1 + o).reduce((u, v) => (w.map.rayLength(b.x, b.y, v, 11) > w.map.rayLength(b.x, b.y, u, 11) ? v : u)), bact = { kind: 'boss_beam', t: 0, windup: 0.9, ang };
        b.action = bact; b.state = 'windup';
        foeBeams('windup', b, bact);
        w.addHazard(new Driver(0.95, (t) => {
          if (t < 0.9 || b.fired) return;
          b.fired = true; b.state = 'act'; b.action = null;
          const L = w.map.rayLength(b.x, b.y, ang, 11);
          foeBeams('boss_beam', b, { ex: b.x + Math.cos(ang) * L, ey: b.y + Math.sin(ang) * L, el: 'fire', ang });
        }));
      } },
    frostfern: { name: 'Frost Ferns', cat: 'frost', cls: 'wizard', biome: 'frozen', at: [6, 18, 45], focus: [0.6, -0.2],
      desc: 'Dendritic ice: six feathered dendrites, each a gently curving spine tapering 3 px to 1 px with short barbs either side (shorter toward the tip) over a dark underline, fading with the radius; grown out over the nova\'s time at alpha 0.6, down to 0.35 by 0.3 s, gone by ~1 s; a crystalline ring on the front, broken at walls.',
      uses: 'Frost Nova, Absolute Zero, Howling Blast; Remorseless Winter (small ferns crazing the floor round the knight); every frost burst.',
      demo(w, p, foes) { cast(p, 'Absolute Zero', foes[0]); } },
    shatter: { name: 'Freeze Shatter', cat: 'frost', cls: 'wizard', biome: 'frozen', at: [3, 14, 40], focus: [3.6, -0.2],
      desc: 'A frozen foe killed bursts into angular glassy splinters (pale body, shadowed facet, white lit edge, dark outline) tumbling on parabolas with ground shadows, glinting as a face turns to the light, bouncing off walls and skidding to rest; a star flash, a snow puff and frost on the floor; no blood and no corpse.',
      uses: 'Every kill of a frozen foe; 25% of the hero\'s cold kills.',
      demo(w, p, foes) { for (const f of foes.slice(0, 3)) { f.status.freeze = { t: 2 }; kill(f, p, { el: 'cold' }); } } },
    blizzard: { name: 'Wind-driven Blizzard', cat: 'frost', cls: 'wizard', biome: 'frozen', at: [30, 90, 160], focus: [3.4, -0.4],
      desc: 'Short wind-driven streaks, dense flakes of every size wobbling and eddying on curl noise, ice shards falling with a cyan trail and bursting into a ring, a puff, chips and a glint, a haze of blown snow inside the zone, rime crystals growing in from its edge.',
      uses: 'Blizzard (Wizard).',
      demo(w, p, foes) { cast(p, 'Blizzard', foes[2]); } },
    frostburst: { name: 'Frost Burst', cat: 'frost', cls: 'wizard', biome: 'frozen', at: [3, 12, 40], focus: [3.4, -0.2],
      desc: 'A cold explosion: a short star flash, glassy ice splinters flung out glinting, a crystalline ring of frost, ferns crazing the floor, frost vapour that lingers and rises.',
      uses: 'Every cold explosion (Frozen Orb, cold traps, Glacial Frost morphs, monsters\' cold blasts).',
      demo(w, p, foes) { frostBurst(foes[1].x, foes[1].y, 1.8); } },
    bloodorbit: { name: 'Blood Orbs', cat: 'blood', cls: 'necromancer', biome: 'shadow', at: [8, 20, 30], focus: [0.6, -0.4],
      desc: 'Two rings of glossy blood drops (teardrops stretched along their path, one specular dot, tapered curving tails) gather and turn against each other, then lash out to the nova\'s edge (never past a wall) and burst into spatter and rings.',
      uses: 'Blood Nova, Exsanguinate, Blood Boil, Bloodletting Nova, Crimson Tempest.',
      demo(w, p, foes) { cast(p, 'Exsanguinate', foes[0]); } },
    bubbles: { name: 'Bubbling Toxic Pool', cat: 'poison', cls: 'necromancer', biome: 'plague', at: [30, 90, 180], focus: [3.2, -0.4],
      desc: 'A dark pool with a slow sheen, bubbles swelling and popping into rings and droplets, low wisps curling on curl noise. The hero\'s pools have a soft organic edge and a meniscus of light on the near side; monsters\' pools wear the hostile rim (3 px red-orange over a dark hairline, sparks crawling round it).',
      uses: 'Plague Cloud (both), Witchlight Zone, Pestilence Aura, Primordial Soup (blue acid); monsters\' poison pools.',
      demo(w, p, foes) { cast(p, 'Plague Cloud', foes[2]); const f = foes[5] || foes[3]; w.addHazard(new Area({ world: w, src: f, x: f.x, y: f.y, r: 1.1, dur: 6, tick: 1, fx: 'poison', el: 'poison', mode: 'zone', dmg: [0, 0] })); } },
    miasma: { name: 'Curl-noise Miasma', cat: 'poison', cls: 'necromancer', biome: 'fungal', at: [6, 20, 50], focus: [0.8, -0.4],
      desc: 'A rolling cloud of plague smoke: big lit puffs racing out to the nova\'s edge (never past a wall), slowing and turning as they roll on curl noise, a dark underbelly, the middle filling in, toxic glints, a shadow on the floor and a low haze lingering after.',
      uses: 'Poison Nova, Pestilence, Pandemic.',
      demo(w, p, foes) { cast(p, 'Poison Nova', foes[0]); } },
    contagion: { name: 'Contagion Tendrils', cat: 'poison', cls: 'carrion_witch', biome: 'plague', at: [5, 12, 30], focus: [3.4, -0.4],
      desc: 'Green tendrils wriggle out on noise from the cursed point to every foe the curse took, tapering 4 px to 1 px over a dark underline with a pale core, a puff of plague and a ring on each host; the curse\'s reach a blotchy edge, thick and thin by turns.',
      uses: 'Infest (Carrion Witch).',
      demo(w, p, foes) { cast(p, 'Infest', foes[2]); } },
  },
  skill: {
    ...Object.fromEntries(Object.entries(LASERS).map(([k, pal]) => [k, laserSkill(pal)])),
    'gunner:Orbital Death Laser': orbitalSkill,
    'Judgment Beam': sunSkill(1), 'Pillar of Nirvana': sunSkill(1.2), 'Lance of Light': sunSkill(0.8), 'Final Lance': sunSkill(1.3),
    'gunner:Rail Shot': railSkill,
    'wizard:Prismatic Refractor': refractorSkill,
    'Blood Drain': siphonSkill,
    "Sindragosa's Fury": frostBreathSkill,
    'Frost Nova': frostNovaSkill, 'Absolute Zero': frostNovaSkill, 'Howling Blast': frostNovaSkill,
    'Remorseless Winter': winterSkill,
    'wizard:Blizzard': blizzardSkill,
    'Blood Nova': bloodNovaSkill, 'necromancer:Exsanguinate': bloodNovaSkill, 'Blood Boil': bloodNovaSkill, 'Bloodletting Nova': bloodNovaSkill, 'Crimson Tempest': bloodNovaSkill,
    'Plague Cloud': poolSkill(POOLS.poison), 'Pestilence Aura': poolSkill(POOLS.poison), 'Witchlight Zone': poolSkill(POOLS.witch), 'Primordial Soup': poolSkill(POOLS.acid),
    'Poison Nova': miasmaSkill, 'Pestilence': miasmaSkill, 'Pandemic': miasmaSkill,
    'Infest': infestSkill,
  },
  shapes: {
    prism: { draw: drawPrism, trail: (x, y, z, E, dt, s) => { if (Math.random() < dt * 45) { const c = GEMS[randi(0, 6)]; spawn({ type: 'ember', x, y, z, vz: rand(-6, 10), life: rand(0.2, 0.4), size: rand(0.7, 1.2) * s, ramp: [mixHex(c, '#ffffff', 0.5), c], add: true, seed: rand(9) }); } } },
  },
  hooks: { blast: [coldBlast], death: [shatterDeath], area: [foePool], foe: [foeBeams] },
};
