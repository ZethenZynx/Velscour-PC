// The trap family's own explosions (each trap its own beat, the footprint its damage radius r): the Ranger's Explosive
// Trap a big fireball under a dark rolling smoke cap that climbs and lingers, a scorch left; Blast Tags a small fire
// inside a violet seal flashing out to the radius, paper shreds burning down to embers; a Cluster Minefield mine a fast
// chain of small staggered pops (~80 ms apart) with a dust ring at the radius; the Gunner's Landmine a vertical
// column of dirt and shrapnel, a flat fan of shrapnel skimming out to the radius, clods raining back, a scorch.
// Used by spellfx_trap.js (SKILL[...].blast).
import { G } from '../state.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { spawn, addDecal } from './vfx.js';
import { fireBlast, shockwave } from './spellfx_fire.js';
import { glow, hot, puffSprite, onFloor, addFx, light, hitStop, fxN, easeOut, easeOut3, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX } from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const PI = Math.PI;
function boom(r, o = {}, vol = 1) {
  if (o.shake !== false) camera.shake(Math.min(14, (2 + r * 3) * (o.shakeMul ?? 1)));
  if (o.sound !== false) sfx('explode', Math.min(1, (0.5 + r * 0.25) * vol));
}
const floorOk = (x, y) => !G.world || G.world.map.isFloor(x, y);
/** a dark scorch where it went off (a decal that fades over its life) */
const scorchAt = (x, y, r, a = 0.85) => { if (floorOk(x, y)) addDecal(x, y, 'rgba(12,8,5,0.85)', r, 'scorch', a); };
/** run fn(t) every frame for `dur` s (staged blasts) */
function later(dur, fn) { addFx({ t: 0, add: false, update(dt) { this.t += dt; fn(this.t); return this.t < dur; }, draw() {} }); }

// ---------------------------------------------------------------- Explosive Trap: a fireball under a smoke cap
const CAP = ['#2a2420', '#221c18', '#1a1512', '#141010'];
export function explosiveTrapBlast(x, y, r, el, fx, o = {}) {
  fireBlast(x, y, r, { flash: r >= 1.6, smoke: false });
  scorchAt(x, y, r * 0.75);
  let capped = false;
  later(0.3, (t) => { // the cap rolls up out of the ball as it cools: dark, heavy, lingering
    if (capped || t < 0.22) return;
    capped = true;
    for (let i = 0; i < fxN(7); i++) {
      const a = (i / 7) * TAU + rand(-0.3, 0.3), d = i ? rand(0.25, 0.5) * r : 0;
      spawn({ type: 'puff', x: x + Math.cos(a) * d * 0.5, y: y + Math.sin(a) * d * 0.5, z: 60 + r * 14 + rand(-6, 6) + (i ? 0 : 10), vx: Math.cos(a) * rand(0.3, 0.6), vy: Math.sin(a) * rand(0.3, 0.6), vz: rand(12, 22), drag: 0.7,
        life: rand(1.8, 2.6), size: 12 + r * 5, size1: 24 + r * 10, ramp: CAP, alpha: 0.85, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.5, 0.5) });
    }
    for (let i = 0; i < fxN(4); i++) spawn({ type: 'puff', x: x + rand(-0.15, 0.15), y: y + rand(-0.15, 0.15), z: 16 + i * 11, vz: rand(18, 30), drag: 0.6, life: rand(1.2, 1.8), size: 6 + r * 2, size1: 12 + r * 4, ramp: CAP, alpha: 0.6, v: randi(0, 3), rot: rand(TAU) }); // the stem
  });
  boom(r, o);
  return true;
}

// ---------------------------------------------------------------- Blast Tags: a violet seal, a small fire, burning paper
const SEAL = '#8a64ff', SEAL_DEEP = '#36188a';
const GLYPH = [[0, -1, 0, 0.9], [-0.55, -0.62, 0.55, -0.62], [-0.45, -0.2, 0.45, -0.05], [-0.55, 0.28, 0, 0.72], [0.55, 0.28, 0.08, 0.72]];
class Seal {
  constructor(x, y, r) { Object.assign(this, { x, y, r, t: 0, dur: 0.34, add: false, rot: rand(-0.3, 0.3) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  shape(c, k, core) { // the seal on the floor: a ring at the radius, the tag's glyph written large inside it
    const [x, y] = P(this.x, this.y), R = this.r * R2PX * (0.88 + 0.12 * easeOut3(Math.min(1, this.t / 0.1))), g = R * 0.55;
    c.save(); c.translate(x, y); c.scale(1, ISO); c.rotate(this.rot);
    c.lineCap = 'round'; c.strokeStyle = core ? '#c8b4ff' : SEAL;
    for (const [lw, a] of core ? [[1, 0.7]] : [[6, 0.2], [2.4, 0.8]]) {
      c.globalAlpha = a * k; c.lineWidth = lw;
      c.beginPath(); for (const [x0, y0, x1, y1] of GLYPH) { c.moveTo(x0 * g, y0 * g); c.lineTo(x1 * g, y1 * g); } c.stroke();
    }
    c.fillStyle = core ? '#c8b4ff' : SEAL; c.globalAlpha = (core ? 0.6 : 0.8) * k; c.beginPath(); // the ring: one brush stroke, swelling and tapering, a gap where the brush lifted
    const n = 36, a0 = this.rot * 3, span = TAU * 0.9, wk = core ? 0.5 : 1;
    for (let i = 0; i <= n; i++) { const f = i / n, a = a0 + span * f, w = (0.6 + 3.2 * Math.pow(Math.sin(PI * f), 0.6) * (0.75 + 0.25 * Math.sin(f * 23 + this.rot * 9))) * wk; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R + w), Math.sin(a) * (R + w)); }
    for (let i = n; i >= 0; i--) { const f = i / n, a = a0 + span * f; c.lineTo(Math.cos(a) * (R - 0.6 * wk), Math.sin(a) * (R - 0.6 * wk)); }
    c.fill();
    c.restore();
  }
  draw(ctx) {
    const k = this.t < 0.05 ? 1 : 1 - easeOut((this.t - 0.05) / (this.dur - 0.05));
    onFloor(ctx, this.x, this.y, this.r + 0.3, () => {
      ctx.globalCompositeOperation = 'source-over'; const [x, y] = P(this.x, this.y);
      ctx.globalAlpha = 0.35 * k; ctx.fillStyle = '#0c0418'; ctx.beginPath(); ctx.ellipse(x, y, this.r * R2PX, this.r * R2PX * ISO, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; this.shape(ctx, k, false);
      glow(ctx, x, y, this.r * R2PX * 0.8, SEAL_DEEP, 0.5 * k);
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t < 0.12) { ctx.globalCompositeOperation = 'lighter'; this.shape(ctx, 1 - this.t / 0.12, true); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } }
}
const PAPER = ['#f4ead0', '#ffd890', '#ff9a38', '#c04a14', '#3a1a10'];
export function blastTagsBlast(x, y, r, el, fx, o = {}) {
  addFx(new Seal(x, y, r), 'top');
  fireBlast(x, y, r * 0.42, { noRing: true, heart: 0.85 });
  for (let i = 0; i < fxN(16); i++) { // shreds of the tag: flung up, burning down to embers as they drift
    const a = rand(TAU), s = rand(0.6, 2.4);
    spawn({ type: 'flake', x, y, z: 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(70, 150), g: 45, drag: 1.5, life: rand(0.9, 1.5), size: rand(1.8, 3), long: 1.3, rot: rand(TAU), vr: rand(-12, 12), ramp: PAPER });
    if (i % 2) spawn({ type: 'ember', x, y, z: 10, vx: Math.cos(a) * s * 0.7, vy: Math.sin(a) * s * 0.7, vz: rand(50, 110), g: 30, drag: 1.2, life: rand(1, 1.7), size: rand(0.8, 1.2), ramp: ['#fff0c0', '#ffb040', '#e05a14', '#5a1a08'], seed: rand(9), add: true });
  }
  light(x, y, 2 + r, 1.1, 14, SEAL);
  boom(r * 0.6, o, 0.8);
  return true;
}

// ---------------------------------------------------------------- Cluster Minefield: a chain of small pops
export function clusterBlast(x, y, r, el, fx, o = {}) {
  const pops = [[x, y, 0]];
  for (let i = 1; i < 4; i++) {
    const a = rand(TAU), d = rand(0.3, 0.62) * r, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (floorOk(px, py)) pops.push([px, py, i * 0.08 + rand(-0.015, 0.015)]);
  }
  shockwave(x, y, r, { k: 0, dust: true, edge: false, dur: 0.4 }); // the footprint: dust kicked up out to the radius
  let n = 0;
  later(0.35, (t) => {
    while (n < pops.length && t >= pops[n][2]) {
      const [px, py] = pops[n++];
      fireBlast(px, py, r * (n === 1 ? 0.36 : 0.28), { noRing: true, smoke: n % 2 === 1 });
      spawn({ type: 'pop', x: px, y: py, z: 0, life: 0.25, size: 3, size1: r * 14, ramp: ['#ffe0a0', '#c08040'], w: 1.6, alpha: 0.7, add: true });
      camera.shake(2.5);
      if (n === 1 || n === pops.length) sfx('explode', 0.45);
    }
  });
  scorchAt(x, y, r * 0.5, 0.7);
  return true;
}

// ---------------------------------------------------------------- Landmine: a column of dirt and shrapnel
const EARTH = ['#8c6c4c', '#70563e', '#564230', '#3e3024'];
const CLOD = ['#5a4a3a', '#46392c', '#2e2520'];
class Column {
  constructor(x, y, r) { Object.assign(this, { x, y, r, t: 0, dur: 0.85, add: false, H: 80 + r * 16, seed: rand(10) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const t = this.t, [x, y] = P(this.x, this.y), up = easeOut3(Math.min(1, t / 0.12)), k = 1 - clamp((t - 0.25) / (this.dur - 0.25), 0, 1), H = this.H * up;
    ctx.globalCompositeOperation = 'source-over'; // the column: dirt thrown straight up, flaring at the top, collapsing
    for (let i = 0; i < 7; i++) { // a loose shell of dirt round a dense dark core
      const f = i / 6, cy = y - H * f - 4, w = (12 + 17 * f * f) * (0.7 + 0.3 * up) + Math.sin(this.seed + i * 2.1) * 2, dx = Math.sin(this.seed * 3 + i * 1.7) * 3 * f;
      const a = k * (1 - f * 0.12) * (f > 0.6 ? 1 - clamp((t - 0.2) / 0.4, 0, 1) * 0.6 : 1);
      if (a > 0.01) { ctx.globalAlpha = a; ctx.drawImage(puffSprite(EARTH[Math.min(3, (i + (t > 0.3)) >> 1)], i % 4), x + dx - w, cy - w * 0.9, w * 2, w * 1.8); ctx.globalAlpha = a * 0.7; ctx.drawImage(puffSprite(EARTH[3], (i + 2) % 4), x + dx - w * 0.55, cy - w * 0.5, w * 1.1, w); }
      if (i < 3 && t < 0.3) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x + dx, cy, w * 1.1, '#c05a18', 0.5 * (1 - t / 0.3) * (1 - i / 3)); ctx.globalCompositeOperation = 'source-over'; } // lit from the blast below
    }
    if (t < 0.1) { // the blast at its foot, swallowed by the dirt
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, x, y - 8, 26, '#ff9a40', 0.6 * (1 - t / 0.1)); hot(ctx, x, y - 6, 7, '#ffe8b8', 0.8 * (1 - t / 0.1));
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t < 0.06) { const [x, y] = P(this.x, this.y); hot(ctx, x, y - 6, 4, '#fff0d0', 1 - this.t / 0.06); ctx.globalAlpha = 1; } }
}
export function landmineBlast(x, y, r, el, fx, o = {}) {
  addFx(new Column(x, y, r), 'top');
  fireBlast(x, y, r * 0.3, { noRing: true, smoke: false, sparks: false, heart: 0.75 });
  shockwave(x, y, r, { k: 0.05, dust: true, edge: false, dur: 0.35 });
  const n = fxN(18);
  for (let i = 0; i < n; i++) { // the shrapnel fan: flat, fast, out to the radius
    const a = (i / n) * TAU + rand(-0.12, 0.12), s = rand(9, 12), life = (r * rand(0.85, 1.05)) / s;
    spawn({ type: 'spark', x, y, z: rand(3, 7), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(0, 30), g: 60, life, size: rand(0.9, 1.2), len: 10, ramp: ['#ffe0a8', '#e0a860', '#8a7058'], add: true });
  }
  for (let i = 0; i < fxN(12); i++) { // clods and shrapnel up the column, raining back down
    const a = rand(TAU), s = rand(0.3, 1.6);
    spawn({ type: 'flake', x, y, z: 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(170, 300), g: 520, drag: 0.3, life: rand(0.9, 1.3), size: rand(1.6, 2.8), long: 1.1, rot: rand(TAU), vr: rand(-14, 14), ramp: i % 3 ? CLOD : ['#9aa0a8', '#5a6068', '#33373c'] });
  }
  for (let i = 0; i < fxN(6); i++) spawn({ type: 'puff', x: x + rand(-0.1, 0.1), y: y + rand(-0.1, 0.1), z: 20 + i * 10, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(30, 60), drag: 1.2, life: rand(1.4, 2), size: 8, size1: 18, ramp: EARTH, alpha: 0.6, v: randi(0, 3), rot: rand(TAU) }); // dust hanging after
  scorchAt(x, y, r * 0.7);
  light(x, y, 2.5 + r, 1.2, 20, '#ffb060');
  hitStop(0.03);
  boom(r * 1.1, o);
  return true;
}
