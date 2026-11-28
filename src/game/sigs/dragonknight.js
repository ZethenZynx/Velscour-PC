// Dragon Knight: the Dragonheart. Battle stokes the wyrm's blood in him (fire hits twice as much); as it heats, wings
// of living flame unfold from his back, wider and brighter, shedding embers. At full heat the heart wakes: a great
// spectral dragon's head rears up over him, opens its jaws and pours a river of fire over the foes in front, and he
// is left burning with Wyrmblood (damage, resistances) as the wings gutter out.
import { G, stat, power, sigO, crowd, foesNear, rand, TAU } from './common.js';
import { isoX, isoY, HW, HH, camera } from '../../core/view.js';
import { sfx } from '../../core/audio.js';
import { addEffect, Ring, floatText, spawn } from '../../gfx/vfx.js';
import { hit } from '../combat.js';
import { coneTargets } from '../hazards.js';
import { drawDkWings, drawSpectre, preloadDragons } from '../../gfx/dragons3d.js';
import { preloadBeasts } from '../../gfx/beasts3d.js';

const MAX = 100, EMBER = '#ff7a10', CORE = '#fff3a0', DEEP = '#a01808';
const screenDir = (a) => Math.atan2((Math.cos(a) + Math.sin(a)) * HH, (Math.cos(a) - Math.sin(a)) * HW);

/** One flame wing from the shoulder (x, y), side -1/1, span in px, flap 0..1. */
function wing(ctx, x, y, side, span, flap, t) {
  if (span < 2) return;
  const lift = -span * (0.55 + 0.15 * flap), tipX = x + side * span, tipY = y + lift;
  const g = ctx.createLinearGradient(x, y, tipX, tipY);
  g.addColorStop(0, 'rgba(160,24,8,0.85)'); g.addColorStop(0.55, 'rgba(255,122,16,0.75)'); g.addColorStop(1, 'rgba(255,243,160,0.9)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + side * span * 0.35, y + lift * 1.15, tipX, tipY);              // the leading edge (the arm)
  for (let i = 3; i >= 0; i--) { // scalloped trailing edge between three fingers
    const k = i / 3, fx = x + side * span * (0.25 + 0.75 * k), fy = y + lift * k * 0.85 + span * 0.35 * (1 - k * 0.6) + Math.sin(t * 9 + i) * 1.5;
    ctx.quadraticCurveTo(fx - side * span * 0.12, fy - span * 0.14, fx, fy);
  }
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = CORE; ctx.lineWidth = 1; ctx.globalAlpha = 0.8;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + side * span * 0.35, y + lift * 1.15, tipX, tipY);
  for (let i = 1; i <= 3; i++) { const k = i / 3; ctx.moveTo(x + side * span * 0.3 * k + side * 2, y + lift * 0.9 * k); ctx.lineTo(x + side * span * (0.25 + 0.75 * k), y + lift * k * 0.85 + span * 0.35 * (1 - k * 0.6)); }
  ctx.stroke(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/** The spectral dragon's head in profile at (x, y) facing dir, jaw open 0..1, scale s. */
function dragonHead(ctx, x, y, dir, jaw, s, a) {
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s); ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'lighter';
  const fill = (c) => { ctx.fillStyle = c; ctx.fill(); };
  ctx.beginPath(); // the neck rising from below
  ctx.moveTo(-26, 40); ctx.quadraticCurveTo(-30, 10, -12, -6); ctx.lineTo(4, 2); ctx.quadraticCurveTo(-10, 18, -6, 40); ctx.closePath(); fill('rgba(200,40,10,0.55)');
  ctx.save(); ctx.translate(-2, 2); ctx.rotate(jaw * 0.55); // the lower jaw
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(34, 2); ctx.lineTo(30, 7); ctx.lineTo(4, 9); ctx.closePath(); fill('rgba(220,60,10,0.75)');
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(10 + i * 6, 2); ctx.lineTo(12 + i * 6, -2); ctx.lineTo(14 + i * 6, 2); fill('rgba(255,243,200,0.9)'); }
  ctx.restore();
  ctx.beginPath(); // the skull and snout
  ctx.moveTo(-16, -8); ctx.quadraticCurveTo(-4, -20, 14, -12); ctx.lineTo(40, -4); ctx.lineTo(38, 1); ctx.lineTo(-2, 3); ctx.quadraticCurveTo(-14, 2, -16, -8); fill('rgba(255,110,20,0.75)');
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(14 + i * 6, 0.5); ctx.lineTo(16 + i * 6, 5); ctx.lineTo(18 + i * 6, 0.5); fill('rgba(255,243,200,0.9)'); }
  ctx.beginPath(); ctx.moveTo(-8, -14); ctx.quadraticCurveTo(-26, -26, -34, -18); ctx.quadraticCurveTo(-22, -18, -12, -9); fill('rgba(255,180,60,0.8)'); // horns
  ctx.beginPath(); ctx.moveTo(-2, -15); ctx.quadraticCurveTo(-14, -34, -26, -32); ctx.quadraticCurveTo(-14, -26, -6, -12); fill('rgba(255,150,40,0.7)');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(10, -9, 3, 1.6, -0.3, 0, TAU); ctx.fill(); // the eye
  ctx.fillStyle = '#ffe040'; ctx.fillRect(9.5, -10, 1.5, 2);
  ctx.restore(); ctx.globalAlpha = 1;
}

class Wake {
  constructor(p, ang) { Object.assign(this, { p, ang, t: 0, dur: 2.1, breathFrom: 0.55, breathTo: 1.75, tick: 0 }); }
  update(dt) {
    const p = this.p, w = this.world;
    this.t += dt;
    if (this.t > this.breathFrom && this.t < this.breathTo) {
      const c = crowd(p, 7); if (c) { const want = Math.atan2(c[1] - p.y, c[0] - p.x), d = Math.atan2(Math.sin(want - this.ang), Math.cos(want - this.ang)); this.ang += Math.max(-dt * 1.5, Math.min(dt * 1.5, d)); } // the head follows the crowd
      if ((this.tick -= dt) <= 0) { this.tick = 0.12; for (const f of coneTargets(w, p.team, p.x, p.y, this.ang, 6.5, 0.45)) hit(p, f, power(p) * 0.9, 'fire', sigO({ burn: true, crit: false })); }
      for (let i = 0; i < (G.touch ? 3 : 5); i++) { // the river of fire
        const a = this.ang + rand(-0.35, 0.35), v = rand(7, 11), hz = 70;
        spawn({ type: 'glow', x: p.x + Math.cos(this.ang) * 0.6, y: p.y + Math.sin(this.ang) * 0.6, z: hz, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: -hz * 1.4, drag: 0.6, life: rand(0.45, 0.7), size: rand(3, 5), size1: 7, color: i % 4 ? (i % 2 ? EMBER : '#ff4a08') : CORE, add: true });
      }
    }
    return this.t < this.dur && !p.dead;
  }
  draw(ctx) {
    const p = this.p, t = this.t, sa = screenDir(this.ang), dir = Math.cos(sa) >= 0 ? 1 : -1;
    const rise = Math.min(1, t / 0.5), out = Math.min(1, (this.dur - t) / 0.35), jaw = t < this.breathFrom ? (t / this.breathFrom) * 0.4 : t < this.breathTo ? 0.9 + Math.sin(t * 20) * 0.08 : 0.3;
    const px = isoX(p.x, p.y) - dir * 14, py = isoY(p.x, p.y) - 70 - 30 * rise;
    const breathing = t >= this.breathFrom && t < this.breathTo;
    const rendered = drawSpectre(ctx, px, py, { key: 'dk-wake-' + (p.id || 'player'), k: (G.touch ? 105 : 125) * (0.8 + 0.2 * rise), yaw: this.ang,
      clip: breathing ? 'hover_breath_hold' : 'roar', t: breathing ? (t - this.breathFrom) * 1.3 : 1.75 + t * 1.5,
      pitch: breathing ? -0.12 : 0.1, alpha: 0.9 * out, heat: breathing ? 1 : 0.55, points: ['mouth'] });
    if (!rendered) dragonHead(ctx, px, py, dir, jaw, (G.touch ? 1.3 : 1.6) * (0.6 + 0.4 * rise), 0.9 * out);
  }
}

/** Brief visual echo for the Dragon Knight's roar/fear casts; combat is resolved by the ability itself. */
class RoarGhost {
  constructor(p) { Object.assign(this, { p, t: 0, dur: 0.95, key: 'dkroar-' + (p.id || 'player') }); }
  update(dt) { this.t += dt; return this.t < this.dur && !this.p.dead; }
  draw(ctx) {
    const p = this.p, u = this.t / this.dur, a = Math.min(1, u * 5, (1 - u) * 2.5);
    const x = p.x - Math.cos(p.facing) * 0.5, y = p.y - Math.sin(p.facing) * 0.5;
    const px = isoX(x, y), py = isoY(x, y) - 4, dir = Math.cos(screenDir(p.facing)) >= 0 ? 1 : -1;
    if (!drawSpectre(ctx, px, py, { key: this.key, k: (G.touch ? 105 : 125) * (0.8 + 0.2 * Math.min(1, u * 4)),
      yaw: p.facing, clip: 'roar', t: 1.75 + this.t * 1.5, alpha: 0.85 * a, heat: 0.6 }))
      dragonHead(ctx, px, py, dir, 0.7, G.touch ? 1.3 : 1.6, 0.8 * a);
  }
}

function dragonForm(p) {
  const b = (p.buffs || []).find((x) => x.transform && (x.name === 'True Dragon Form' || x.name === 'Ironclad Wyrmform'));
  return b ? (b.name === 'True Dragon Form' ? 'true' : 'iron') : null;
}

export default {
  id: 'dragon_knight', name: 'Dragonheart', color: EMBER,
  desc: 'Battle stokes the wyrm\'s blood; wings of living flame unfold from his back as it heats. At full heat a spectral dragon\'s head rears over him and pours a river of fire on the foes in front, leaving him with Wyrmblood.',
  init: () => ({ heat: 0, gap: 0, busy: 0, flap: 0, vent: 0 }),
  enter() { preloadBeasts('dkwings'); preloadDragons('elderwyrm'); },
  cast(p, s, sk) {
    if (!['buff', 'heal', 'summon'].includes(sk.kind)) this.add(s, sk.m.free ? 2 : 4);
    if (sk.name === 'Draconic Roar' || sk.name === 'Dragon Fear') addEffect(new RoarGhost(p));
  },
  hit(p, s, tgt, dmg, el) { if (s.gap > 0) return; s.gap = 0.1; this.add(s, el === 'fire' ? 3 : 2); },
  kill(p, s) { this.add(s, 3); },
  add(s, n) { if (s.busy <= 0) s.heat = Math.min(MAX, s.heat + n); },
  update(p, s, dt) {
    s.gap -= dt; s.busy = Math.max(0, s.busy - dt); s.vent = Math.max(0, s.vent - dt);
    const f = s.heat / MAX;
    s.flap += dt * (2 + f * 4); s.wt = (s.wt || 0) + dt * (0.8 + 0.5 * f);
    if (f > 0.25 && Math.random() < dt * 30 * f) { // embers off the wings
      const side = Math.random() < 0.5 ? -1 : 1, nx = -0.7 * side, ny = 0.7 * side;
      spawn({ type: 'glow', x: p.x + nx * rand(0.3, 1.2 * f), y: p.y + ny * rand(0.3, 1.2 * f), z: rand(50, 90), vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(30, 70), life: rand(0.5, 1), size: rand(1.5, 3), size1: 0, color: Math.random() < 0.5 ? EMBER : CORE, add: true });
    }
    if (s.heat >= MAX && s.busy <= 0 && (s.wait = (s.wait || 0) - dt) <= 0) { s.wait = 0.3; if (foesNear(p, p.x, p.y, 6.5).length) this.fire(p, s); }
  },
  fill: (s) => s.heat / MAX,
  fire(p, s) {
    const c = crowd(p, 7), ang = c ? Math.atan2(c[1] - p.y, c[0] - p.x) : p.facing || 0;
    s.busy = 2.2; s.vent = 2.2; s.heat = 0;
    p.world.addHazard(new Wake(p, ang));
    if (typeof p?.addBuff === 'function') p.addBuff({ id: 'sig_wyrmblood', name: 'Wyrmblood: +25% damage, +30 resistances', el: 'fire', fx: 'aura', stats: { dmg: 25, res: 30 }, t: 7, max: 7 });
    addEffect(new Ring(p.x, p.y, 0.2, 2.5, 0.5, EMBER, 6, { fill: true }));
    floatText(p.x, p.y, 120, 'DRAGONHEART', CORE, 19, { life: 1.8, vz: 16 });
    sfx('roar', 1); sfx('fire', 0.9);
    camera.shake(6);
    stat('dragon_knight', 'fire');
  },
  back(ctx, p, s, t) {
    let f = s.heat / MAX;
    if (s.vent > 0) f = Math.max(f, Math.min(1, Math.max(0, s.vent - 0.4) / 1.8)); // the wings gutter out after the breath
    const px = isoX(p.x, p.y), py = isoY(p.x, p.y) - (p.z || 0) - 38 * (p.scale || 1), span = 8 + 40 * f, flap = 0.5 + 0.5 * Math.sin(s.flap);
    const size = (G.touch ? 0.9 : 1) * (33 + 17 * f) * (p.scale || 1), form = dragonForm(p);
    if (form) drawSpectre(ctx, px - Math.cos(p.facing) * 14, py - 3, { key: 'dkform-' + (p.id || 'player'), k: 100 * (p.scale || 1),
      yaw: p.facing, clip: 'fly_hover', t: (s.wt || t) * 1.2, alpha: 0.46, heat: 0.4, body: 0.35,
      tint: form === 'iron' ? [0.6, 0.66, 0.8] : undefined });
    if (drawDkWings(ctx, px, py, { key: 'dkw-' + (p.id || 'player'), flip: p.flip, open: 0.14 + 0.86 * f,
      k: size, light: 1.25, t: s.flap, flap: p.moving || (p.z || 0) > 6 ? flap : 0,
      flapClip: (p.z || 0) > 6 ? 'dash' : 'flap', flapT: s.flap,
      ember: 0.08 + 2.1 * f * f + (f > 0.5 ? 0.25 * Math.sin(s.flap * 2.3) : 0), tint: form === 'iron' ? [0.75, 0.8, 0.95] : undefined })) return;
    if (f <= 0.02) return;
    wing(ctx, px - 3, py, -1, span, flap, t);
    wing(ctx, px + 3, py, 1, span, flap, t + 1);
  },
};
