// Spell effects, monsters (docs/SPELL_FX.md): the hostile telegraph, elite enchantments, the summoning gate and a boss
// gathering itself (with rifts for monsters that blink or phase). Every monster attack speaks one colour language: fxkit's
// HOSTILE red-orange with a HOSTILE_DARK hairline round it (never used by the hero's spells).
import { G } from '../state.js';
import { spawn, elem, addDecal } from './vfx.js';
import { sfx } from '../core/audio.js';
import { drawShape } from './shapes.js';
import { Delayed } from '../game/hazards.js';
import * as FIRE from './spellfx_fire.js';
import { drawGlyph, Rift, riftPair, ARC, inRoom } from './spellfx_arcane.js';
import {
  glow, hot, ring, streak, star, floorGlow, glowSprite, hotSprite, tongueSprite, floorEllipse, runePath, forkBolt, drawBolt, addFx, light, flash, fxN, deep,
  easeOut, easeOut3, pulse, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, mixHex, noise1, HOSTILE, HOSTILE_DARK, HOSTILE_HOT,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const HOSTILE_DEEP = mixHex(HOSTILE, '#000000', 0.55); // the glyph's wide additive under-stroke
const bodyH = (m) => (m.artH || m.spriteH || 40) * (m.scale || 1);
const near = (m) => { const p = m.world && m.world.player; return !p || Math.abs(p.x - m.x) + Math.abs(p.y - m.y) < 22; };
/** the dark hairline round a hostile shape on the floor */
function hairline(ctx, px, py, R, a) {
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = HOSTILE_DARK; ctx.lineWidth = 2; ctx.globalAlpha = a;
  ctx.beginPath(); floorEllipse(ctx, px, py, R + 2); ctx.stroke();
}

// ================================================================ X1 telegraph: where a monster's blow will land
function telegraph(ctx, d) {
  if (d.team !== 'enemy') return false;
  const k = clamp(d.t / d.delay, 0, 1), [px, py] = P(d.x, d.y), R = d.r * R2PX, t = d.t;
  if (!d.drawEdge) d.drawEdge = (c) => teleEdge(c, d); // its outline and leading edge again over every hero effect (render.js)
  inRoom(ctx, d.x, d.y, d.r + 0.3, (c) => { // on the room's floor only
    if (d.glyph) { // a cultist's rune circle, inscribed in the hostile palette, flaring as it strikes
      drawGlyph(c, px, py, R, { on: Math.min(1, k * 1.8), a: Math.min(1, t / 0.08), rot: t * 0.8, col: HOSTILE, dk: HOSTILE_DEEP, ink: HOSTILE_DARK, core: HOSTILE_HOT, n: 5, seed: (d.x * 7) | 0, hot: K(k, 0.82, 1), runeCol: HOSTILE_HOT });
      edgeRing(c, px, py, R, k, t);
      return;
    }
    c.globalCompositeOperation = 'source-over'; // a dark hostile wash over the footprint
    c.globalAlpha = 0.24 + 0.12 * k; c.fillStyle = HOSTILE_DARK;
    c.beginPath(); floorEllipse(c, px, py, R); c.fill();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.2 + 0.24 * k; c.fillStyle = HOSTILE; // the fill sweeping out to the edge right as it lands
    c.beginPath(); floorEllipse(c, px, py, R * easeOut(k)); c.fill();
    c.strokeStyle = HOSTILE_HOT; c.lineWidth = 1.6; c.globalAlpha = 0.5 + 0.5 * k; // its leading edge
    c.beginPath(); floorEllipse(c, px, py, Math.max(1, R * easeOut(k))); c.stroke();
    edgeRing(c, px, py, R, k, t);
  });
  if (d.fx === 'meteor' && !d.glyph) {
    if (!(FIRE.drawMeteorFall && FIRE.drawMeteorFall(ctx, d) !== false)) { // the fire worker's falling rock, else the plain one
      const mx = isoX(d.x - (1 - k) * 2.5, d.y - (1 - k) * 2.5), my = isoY(d.x - (1 - k) * 2.5, d.y - (1 - k) * 2.5) - (1 - k) * 320;
      ctx.globalCompositeOperation = 'source-over';
      drawShape(ctx, 'meteor', mx, my, 0.8, 0.8 + d.r * 0.5, d.E, d.t);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}
/** the telegraph's edge alone, drawn after every effect: the hostile outline and the fill's leading edge, each over a
 *  2 px dark hairline, so a blow's footprint and timing stay readable under the hero's own spells */
function teleEdge(ctx, d) {
  if (!(d.t < d.delay)) return;
  const k = clamp(d.t / d.delay, 0, 1), [px, py] = P(d.x, d.y), R = d.r * R2PX, Rf = Math.max(1, R * easeOut(k));
  inRoom(ctx, d.x, d.y, d.r + 0.3, (c) => {
    c.globalCompositeOperation = 'source-over'; c.strokeStyle = HOSTILE_DARK; c.lineWidth = 4; c.globalAlpha = 0.7;
    c.beginPath(); floorEllipse(c, px, py, R); c.stroke();
    if (Rf < R - 3) { c.beginPath(); floorEllipse(c, px, py, Rf); c.stroke(); }
    c.strokeStyle = HOSTILE; c.lineWidth = 2; c.globalAlpha = 0.6 + 0.4 * k;
    c.beginPath(); floorEllipse(c, px, py, R); c.stroke();
    if (Rf < R - 3) { c.strokeStyle = HOSTILE_HOT; c.lineWidth = 1.5; c.globalAlpha = 0.55 + 0.45 * k; c.beginPath(); floorEllipse(c, px, py, Rf); c.stroke(); }
  });
}
/** the bright hostile outline: a dark hairline round it, sparks crawling round it, a snap flash in the last frames */
function edgeRing(ctx, px, py, R, k, t) {
  hairline(ctx, px, py, R, 0.6 + 0.3 * k);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = HOSTILE; ctx.lineWidth = 3; ctx.globalAlpha = 0.35 + 0.35 * k;
  ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke();
  ctx.strokeStyle = HOSTILE_HOT; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6 + 0.4 * k;
  ctx.setLineDash([R * 0.18, R * 0.12]); ctx.lineDashOffset = -t * R * 0.9;
  ctx.beginPath(); floorEllipse(ctx, px, py, R); ctx.stroke(); ctx.setLineDash([]);
  for (let i = 0; i < 3; i++) { // sparks running round the rim
    const q = t * (3 + i) + (i * TAU) / 3, x = px + Math.cos(q) * R, y = py + Math.sin(q) * R * ISO;
    hot(ctx, x, y, 5 + 3 * k, HOSTILE_HOT, 0.8);
  }
  if (k > 0.88) { const f = K(k, 0.88, 1); ring(ctx, px, py, R / 0.87, HOSTILE_HOT, 0.7 * f); floorGlow(ctx, px, py, R * 1.1, HOSTILE, 0.5 * f); }
}

// ================================================================ X2 enchant: elite affixes burning, freezing, crackling round them
class BodyArc { // a short arc crawling over a body
  constructor(m, col) {
    const h = bodyH(m), [px, gy] = P(m.x, m.y), w = h * 0.35;
    const ax = px + rand(-w, w), ay = gy - rand(h * 0.15, h * 0.9), bx = ax + rand(-w, w), by = ay + rand(-h * 0.35, h * 0.35);
    Object.assign(this, { segs: forkBolt(ax, ay, bx, by, 1, 0.3, 0.9), t: 0, dur: rand(0.06, 0.12), col, add: true });
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) { drawBolt(ctx, this.segs, this.col, 1 - this.t / this.dur, 1.4, '#ffffff', 1, 0.8, deep(this.col)); }
}
/** an affix's shape round the elite's feet, readable at play zoom: drawn twice, the far half under it and the near half over it */
class EliteMarks {
  constructor(m, front) { Object.assign(this, { m, front, t: 0, add: false, sd: rand(TAU), arcs: null, arcT: 0 }); }
  update(dt) {
    this.t += dt;
    const m = this.m;
    if (!this.front) m._encSeen = (m._encSeen || 0) + dt;
    const on = !m.dead && m.affixes && m.affixes.length && m._encSeen < 0.3 && m._encFx && m._encFx.includes(this);
    if (!on) { if (m._encFx && m._encFx.includes(this)) m._encFx = null; return false; }
    if (this.front && m.affixes.includes('shocking') && (this.arcT -= dt) <= 0) { // the crackle round its feet, redrawn every few frames
      this.arcT = rand(0.05, 0.1);
      const [px, gy] = P(m.x, m.y), rf = footR(m);
      this.arcs = [0, 1].map(() => { const q = rand(TAU), q1 = q + rand(0.6, 1.2); return forkBolt(px + Math.cos(q) * rf, gy + Math.sin(q) * rf * ISO - 2, px + Math.cos(q1) * rf, gy + Math.sin(q1) * rf * ISO - 2, 1, 0.35, 0.8); });
    }
    return true;
  }
  draw(ctx) {
    const m = this.m, A = m.affixes, t = this.t, [px, gy] = P(m.x, m.y), rf = footR(m), h = bodyH(m), fr = this.front;
    const a = Math.min(1, t / 0.3), half = (q) => (Math.sin(q) > 0) === fr; // which ring points this pass draws
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (A.includes('fiery')) { // a crown of flame licks round its feet over a burning ring
      if (!fr) { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, gy, rf * 1.5, '#ff5a10', 0.4 * a); ring(ctx, px, gy, rf / 0.87, '#ff7a20', 0.5 * a); }
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 10; i++) {
        const q = (i * TAU) / 10 + t * 0.5 + this.sd; if (!half(q)) continue;
        const x = px + Math.cos(q) * rf, y = gy + Math.sin(q) * rf * ISO, fl = 0.7 + 0.3 * noise1(t * 6 + i * 3.1, i), hh = (19 + (i % 3) * 4) * fl, w = 10;
        ctx.globalAlpha = 0.85 * a; ctx.drawImage(tongueSprite('#ff6a10', i % 3), x - w / 2, y - hh, w, hh);
        ctx.globalAlpha = 0.8 * a; ctx.drawImage(tongueSprite('#ffc860', (i + 1) % 3), x - w * 0.3, y - hh * 0.6, w * 0.6, hh * 0.6);
      }
    }
    if (A.includes('frozen')) {
      if (!fr) { // a frost star on the floor, slowly turning
        ctx.save(); ctx.translate(px, gy); ctx.scale(1, ISO);
        const R = rf * 1.3, q0 = t * 0.25 + this.sd;
        const flake = () => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const q = q0 + (i * TAU) / 6, c = Math.cos(q), s = Math.sin(q); ctx.moveTo(c * R * 0.25, s * R * 0.25); ctx.lineTo(c * R, s * R); for (const u of [0.5, 0.75]) { const bx = c * R * u, by = s * R * u, L = R * (1 - u) * 0.6; for (const b of [-0.7, 0.7]) { ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(q + b) * L, by + Math.sin(q + b) * L); } } } ctx.moveTo(R * 0.25, 0); ctx.arc(0, 0, R * 0.25, 0, TAU); };
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#02101a'; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 * a; ctx.translate(0, 1.2 / ISO); flake(); ctx.stroke(); ctx.translate(0, -1.2 / ISO);
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#7ac8ff'; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.6 * a; flake(); ctx.stroke();
        ctx.strokeStyle = '#e8faff'; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.8 * a; flake(); ctx.stroke();
        ctx.restore();
        floorGlow(ctx, px, gy, rf * 1.4, '#60b8ff', 0.25 * a);
      }
      for (let i = 0; i < 6; i++) { // ice crystals standing round its feet
        const q = (i * TAU) / 6 + this.sd * 2 + 0.4; if (!half(q)) continue;
        const x = px + Math.cos(q) * rf * 0.95, y = gy + Math.sin(q) * rf * 0.95 * ISO, ch = (9 + (i * 5) % 8) * a, w = 3, lean = Math.cos(q) * 3;
        const shape = () => { ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x - w + lean * 0.6, y - ch * 0.7); ctx.lineTo(x + lean, y - ch); ctx.lineTo(x + w + lean * 0.6, y - ch * 0.7); ctx.lineTo(x + w, y); ctx.closePath(); };
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#8ccdf0'; ctx.globalAlpha = 0.7 * a; shape(); ctx.fill();
        ctx.strokeStyle = '#0a2a40'; ctx.lineWidth = 1; ctx.globalAlpha = 0.6 * a; ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.8 * a;
        ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x - w + lean * 0.6, y - ch * 0.7); ctx.lineTo(x + lean, y - ch); ctx.stroke();
      }
    }
    if (A.includes('shocking')) {
      if (!fr) { ctx.globalCompositeOperation = 'lighter'; ring(ctx, px, gy, rf / 0.87, '#6a9cff', 0.45 * a); floorGlow(ctx, px, gy, rf * 1.3, '#6a9cff', 0.25 * a); }
      else if (this.arcs) { ctx.globalCompositeOperation = 'lighter'; for (const s of this.arcs) drawBolt(ctx, s, '#9cc8ff', 0.9 * a, 1.3, '#ffffff', 1, 0.8, '#5a8cff'); }
    }
    if (A.includes('vampiric')) { // blood drops circling its chest, a dark red ring under it
      if (!fr) {
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#2a0004'; ctx.globalAlpha = 0.35 * a; ctx.beginPath(); floorEllipse(ctx, px, gy, rf * 1.1); ctx.fill();
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#e01828'; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.6 * a; ctx.beginPath(); floorEllipse(ctx, px, gy, rf * 1.1); ctx.stroke();
      }
      const cy = gy - h * 0.55, r = rf * 1.1;
      for (let i = 0; i < 3; i++) {
        const q = t * 2.2 + (i * TAU) / 3 + this.sd; if (!half(q)) continue;
        const x = px + Math.cos(q) * r, y = cy + Math.sin(q) * r * 0.35, tx = -Math.sin(q), ty = Math.cos(q) * 0.35, tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ff2030'; // its trail
        for (let k = 0; k < 3; k++) { ctx.lineWidth = 3 - k; ctx.globalAlpha = 0.45 * (1 - k / 3) * a; ctx.beginPath(); ctx.ellipse(px, cy, r, r * 0.35, 0, q - 0.12 - k * 0.14, q - k * 0.14); ctx.stroke(); }
        glow(ctx, x, y, 12, '#ff1828', 0.55 * a);
        ctx.globalCompositeOperation = 'source-over'; // the drop: round head leading, point trailing
        ctx.fillStyle = '#c80a1c'; ctx.strokeStyle = '#1a0003'; ctx.lineWidth = 1; ctx.globalAlpha = a;
        ctx.beginPath(); ctx.moveTo(x - ux * 12, y - uy * 12); ctx.quadraticCurveTo(x - ux * 3 - uy * 5, y - uy * 3 + ux * 5, x, y); ctx.arc(x, y, 4.6, Math.atan2(uy, ux) - 1.6, Math.atan2(uy, ux) + 1.6); ctx.quadraticCurveTo(x - ux * 3 + uy * 5, y - uy * 3 - ux * 5, x - ux * 12, y - uy * 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffb0b8'; ctx.fillRect(Math.round(x + ux * 1.5 - 1), Math.round(y - 3), 2, 2);
      }
    }
    if (A.includes('teleport') && !fr) { // an unstable ring of arcane runes at its feet, flickering
      const fl = 0.6 + 0.4 * Math.max(0, noise1(t * 7, 5));
      ctx.save(); ctx.translate(px, gy); ctx.scale(1, ISO);
      const R = rf * 1.25, rs = () => { ctx.beginPath(); ctx.moveTo(R, 0); ctx.arc(0, 0, R, 0, TAU); for (let i = 0; i < 6; i++) { const q = -t * 0.9 + (i * TAU) / 6; runePath(ctx, i * 5 + 2, Math.cos(q) * R * 0.75, Math.sin(q) * R * 0.75, 4, q + Math.PI / 2); } };
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#0c0210'; ctx.lineWidth = 2.6; ctx.globalAlpha = 0.45 * a; ctx.translate(0, 1.2 / ISO); rs(); ctx.stroke(); ctx.translate(0, -1.2 / ISO);
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = ARC.mag; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.85 * a * fl; rs(); ctx.stroke();
      ctx.strokeStyle = ARC.cyan; ctx.lineWidth = 1; ctx.globalAlpha = 0.6 * a * fl; ctx.beginPath(); ctx.arc(0, 0, R * 0.5, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (A.includes('thorns')) { // dark spikes bristling round its feet
      for (let i = 0; i < 9; i++) {
        const q = (i * TAU) / 9 + this.sd; if (!half(q)) continue;
        const x = px + Math.cos(q) * rf * 0.9, y = gy + Math.sin(q) * rf * 0.9 * ISO, th = (15 + (i * 7) % 7) * (0.8 + 0.2 * Math.sin(t * 3 + i)) * a, w = 3.4, lx = Math.cos(q) * 6;
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#1a100c'; ctx.globalAlpha = 0.95;
        ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.3 + lx * 0.3, y - th * 0.6, x + lx, y - th); ctx.quadraticCurveTo(x + w * 0.3 + lx * 0.5, y - th * 0.5, x + w, y); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#d87850'; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.95; // the lit edge
        ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.3 + lx * 0.3, y - th * 0.6, x + lx, y - th); ctx.stroke();
        ctx.fillStyle = '#e8d4b0'; ctx.fillRect(Math.round(x + lx - 0.5), Math.round(y - th), 1.5, 1.5);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
const footR = (m) => clamp((m.r || 0.4) * R2PX * 1.4, 16, 42);
const SHAPED = ['fiery', 'frozen', 'shocking', 'vampiric', 'teleport', 'thorns'];
function enchant(m, dt) {
  if (m.dead || !near(m)) return;
  const h = bodyH(m), A = m.affixes;
  m._encSeen = 0;
  if (!m._encFx && A.some((x) => SHAPED.includes(x))) { const g = new EliteMarks(m, false), f = new EliteMarks(m, true); m._encFx = [g, f]; addFx(g, 'ground'); addFx(f, 'top'); }
  const at = (lo, hi) => ({ x: m.x + rand(-0.25, 0.25), y: m.y + rand(-0.25, 0.25), z: rand(h * lo, h * hi) });
  // an enchanted elite carries its own light (the dungeon's dark would swallow its flames and frost otherwise)
  const glowCol = A.includes('fiery') ? '#ff7a20' : A.includes('frozen') ? '#8ad0ff' : A.includes('vampiric') ? '#ff3040' : A.includes('teleport') ? ARC.mag : A.includes('shocking') ? '#9cc8ff' : null;
  if (glowCol) light(m.x, m.y, 2.2, 0.85 + 0.15 * Math.sin((G.time || 0) * 7 + (+m.id || 0)), h * 0.5, glowCol);
  if (A.includes('fiery') && Math.random() < dt * 28) { // flame tongues licking off the body, embers above
    const s = at(0.05, 0.7);
    spawn({ type: 'tongue', ...s, vz: rand(18, 40), life: rand(0.3, 0.5), size: rand(4, 7), size1: 1.5, v: randi(0, 2), ramp: ['#fff2b0', '#ffb030', '#ff5a10', '#a01808'], add: true, seed: rand(9) });
    if (Math.random() < 0.4) spawn({ type: 'ember', ...at(0.6, 1), vz: rand(30, 60), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), life: rand(0.5, 1), size: rand(0.8, 1.3), ramp: ['#fff0a0', '#ff8020', '#a02010'], add: true, seed: rand(9) });
  }
  if (A.includes('frozen') && Math.random() < dt * 12) { // snow circling it
    const a0 = rand(TAU), r0 = rand(0.5, 0.9), w0 = rand(1.5, 2.6), z0 = rand(h * 0.1, h * 0.9);
    spawn({ type: 'flake', x: m.x, y: m.y, z: z0, life: rand(0.8, 1.3), size: rand(1, 1.8), color: '#e8f8ff', rot: rand(TAU), vr: rand(-5, 5), drag: 0, alpha: 0.9,
      upd: (p, d) => { const q = a0 + w0 * (p.max - p.life); p.vx = (m.x + Math.cos(q) * r0 - p.x) / Math.max(d, 1e-3) * 0.5; p.vy = (m.y + Math.sin(q) * r0 - p.y) / Math.max(d, 1e-3) * 0.5; p.vz = -6; } });
  }
  if (A.includes('shocking') && Math.random() < dt * 11) { addFx(new BodyArc(m, '#9cc8ff')); if (Math.random() < 0.3) light(m.x, m.y, 1.6, 0.9, h * 0.5, '#9cc8ff'); }
  if (A.includes('vampiric') && Math.random() < dt * 18) { // blood motes drawn in to it
    const a0 = rand(TAU), d0 = rand(1.2, 2), z1 = h * 0.55;
    spawn({ type: 'ember', x: m.x + Math.cos(a0) * d0, y: m.y + Math.sin(a0) * d0, z: rand(4, 24), life: 0.55, size: rand(1.2, 1.9), ramp: ['#ff4050', '#c01020', '#600008'], add: true, seed: a0, drag: 0,
      upd: (p) => { p.vx = (m.x - p.x) * 3.2; p.vy = (m.y - p.y) * 3.2; p.vz = (z1 - p.z) * 3.2; } });
  }
  if (A.includes('teleport') && Math.random() < dt * 8) spawn({ type: 'ember', ...at(0.1, 1), vz: rand(5, 18), life: rand(0.4, 0.7), size: rand(0.8, 1.2), ramp: [ARC.hot, Math.random() < 0.5 ? ARC.mag : ARC.cyan], add: true, seed: rand(9) });
}

// ================================================================ X3 summongate: monsters arriving through a burning ring
class SummonGate {
  constructor(x, y, m) {
    Object.assign(this, { x, y, m, t: 0, dur: 1.1, add: false, n: randi(0, 50) });
    if (m) m.alpha = 0;
    for (let i = 0; i < fxN(8); i++) spawn({ type: 'puff', x: x + rand(-0.5, 0.5), y: y + rand(-0.5, 0.5), z: rand(0, 6), vz: rand(12, 30), life: rand(0.8, 1.3), size: rand(5, 8), size1: 15, v: randi(0, 3), rot: rand(TAU), ramp: ['#2a0806', '#180404', '#0a0303'], alpha: 0.6 });
    addDecal(x, y, 'rgba(30,4,2,0.6)', 0.7, 'scorch', 0.7);
    light(x, y, 3, 1.2, 10, HOSTILE);
  }
  update(dt) {
    this.t += dt;
    const m = this.m, k = K(this.t, 0.25, 0.75);
    if (m && !m.dead) m.alpha = k >= 1 ? undefined : k;
    if (Math.random() < dt * 30 && this.t < 0.8) {
      const a = rand(TAU);
      spawn({ type: 'tongue', x: this.x + Math.cos(a) * 0.9, y: this.y + Math.sin(a) * 0.9, z: 0, vz: rand(10, 30), life: rand(0.3, 0.45), size: rand(2.5, 4), size1: 1, v: randi(0, 2), ramp: [HOSTILE_HOT, '#ff8020', HOSTILE, '#801006'], add: true, seed: a });
    }
    if (this.t >= this.dur && m && m.alpha !== undefined) m.alpha = undefined;
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, [px, py] = P(this.x, this.y), R = 0.95 * R2PX, a = Math.min(1, t / 0.1) * (1 - K(t, 0.8, this.dur));
    inRoom(ctx, this.x, this.y, 1.25, (c) => {
      drawGlyph(c, px, py, R, { on: Math.min(1, t / 0.3), a, rot: -t * 1.2, col: HOSTILE, dk: HOSTILE_DEEP, ink: HOSTILE_DARK, core: HOSTILE_HOT, n: 5, seed: this.n, hot: pulse(K(t, 0.15, 0.6), 0.3) * 0.8, runeCol: HOSTILE_HOT });
      hairline(c, px, py, R, 0.6 * a);
    });
    ctx.globalCompositeOperation = 'lighter'; // a column of light the thing rises through
    const h = 150 * easeOut(Math.min(1, t / 0.25)), cw = 18 * (1 - K(t, 0.5, this.dur));
    if (cw > 0.5) { // soft-edged: a wide glow and a hot core, both fading up into the dark
      ctx.globalAlpha = 0.5 * a; ctx.drawImage(glowSprite(HOSTILE), px - cw * 1.6, py - h, cw * 3.2, h * 1.15);
      ctx.globalAlpha = 0.6 * a; ctx.drawImage(hotSprite(HOSTILE_HOT), px - cw * 0.4, py - h * 0.95, cw * 0.8, h * 1.05);
      streak(ctx, px, py - 2, 64, 1.4, HOSTILE_HOT, 0.6 * a);
    }
    ctx.globalAlpha = 1;
  }
}

// ================================================================ X4 windup: a boss gathering itself before a great blow
/** the reach of the coming blow in tiles, from the action's kind (the ring shows its real footprint) */
function blowR(m, a) {
  const k = a.kind || '', sc = m.scale || 1.6;
  if (k === 'boss_slam' || k === 'slam') return 3.2 * (sc / 1.6);
  if (k === 'boss_nova' || k === 'nova') return a.r || 2.5;
  if (k === 'mv_whirl' || k === 'mv_quake') return 1.8 * Math.max(1, sc / 1.3);
  return 2;
}
class Windup {
  constructor(m, a) {
    const el = m.el && m.el !== 'phys' ? m.el : null, E = elem(el || 'fire');
    Object.assign(this, { m, a, t: 0, dur: a.windup, col: el ? (el === 'arcane' ? ARC.mag : E.glow) : HOSTILE, add: false, fired: false, R: blowR(m, a), x: m.x, y: m.y });
    this.ramp = [el ? mixHex(this.col, '#ffffff', 0.35) : HOSTILE_HOT, this.col, el ? deep(this.col, 0.5) : '#801006'];
  }
  update(dt) {
    this.t += dt;
    const m = this.m, alive = !m.dead && m.action === this.a && m.state === 'windup';
    const h = bodyH(m);
    if (alive) { this.x = m.x; this.y = m.y; }
    if (alive && Math.random() < dt * 46) { // embers in its element drawn in from the edge of the blow's reach
      const a0 = rand(TAU), d0 = this.R * rand(0.75, 1), z1 = h * 0.55, sp = rand(2.6, 3.6);
      spawn({ type: 'ember', x: m.x + Math.cos(a0) * d0, y: m.y + Math.sin(a0) * d0, z: rand(2, h * 0.5), life: rand(0.45, 0.6), size: rand(1, 1.6), ramp: this.ramp, add: true, drag: 0, seed: a0,
        upd: (p) => { p.vx = (m.x - p.x) * sp; p.vy = (m.y - p.y) * sp; p.vz = (z1 - p.z) * sp; } });
    }
    if (!alive || this.t >= this.dur) {
      if (!this.fired && !m.dead && this.t >= this.dur - 0.05) { // the release
        this.fired = true;
        light(m.x, m.y, Math.max(3, this.R * 1.4), 1.6, h * 0.5, this.col); flash(0.05);
        for (let i = 0; i < fxN(16); i++) { const q = rand(TAU), s = rand(2, 4.5); spawn({ type: 'ember', x: m.x, y: m.y, z: h * 0.5, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(-20, 60), g: 120, drag: 2.5, life: rand(0.25, 0.45), size: rand(1, 1.5), ramp: this.ramp, add: true, seed: q }); }
        this.rel = 0;
      }
      if (this.rel === undefined) return false;
      this.rel += dt;
      return this.rel < 0.3;
    }
    light(m.x, m.y, 2 + 2 * (this.t / this.dur), 0.6 + 0.6 * (this.t / this.dur), 20, this.col);
    return true;
  }
  draw(ctx) {
    const m = this.m, [px, gy] = P(this.x, this.y), h = bodyH(m), R = this.R * R2PX;
    if (this.rel !== undefined) { // the release: the reach lights up and a ring snaps out to its edge (never past it)
      const k = this.rel / 0.3;
      inRoom(ctx, this.x, this.y, this.R + 0.3, (c) => {
        hairline(c, px, gy, R, 0.6 * (1 - k));
        c.globalCompositeOperation = 'lighter';
        ring(c, px, gy, (R * (0.75 + 0.25 * easeOut3(k))) / 0.87, this.col, 1 - k);
        floorGlow(c, px, gy, R * 1.05, this.col, 0.4 * (1 - k));
      });
      ctx.globalCompositeOperation = 'lighter';
      star(ctx, px, gy - h * 0.55, 22 * (1 - k) + 6, HOSTILE_HOT, (1 - k) * 0.8);
      ctx.globalAlpha = 1;
      return;
    }
    const k = clamp(this.t / this.dur, 0, 1), beat = 0.5 + 0.5 * Math.sin(this.t * (10 + 14 * k));
    inRoom(ctx, this.x, this.y, this.R + 0.3, (c) => {
      hairline(c, px, gy, R, 0.35 + 0.4 * k); // the footprint of the blow: a hostile edge at its real reach
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = HOSTILE; c.lineWidth = 1.5; c.globalAlpha = (0.3 + 0.45 * k) * (0.8 + 0.2 * beat);
      c.beginPath(); floorEllipse(c, px, gy, R); c.stroke();
      floorGlow(c, px, gy, R * 0.9, this.col, (0.12 + 0.28 * k) * (0.7 + 0.3 * beat));
      const rr = R * (1.5 - 0.5 * easeOut(k)); // a ring closing in from outside, meeting the edge as the blow lands
      c.globalAlpha = 0.25 + 0.55 * k; c.strokeStyle = this.col; c.lineWidth = 2.5 - k;
      c.beginPath(); floorEllipse(c, px, gy, Math.min(rr, R * 1.5)); c.stroke();
    });
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, px, gy - h * 0.55, h * (0.45 + 0.35 * k), deep(this.col, 0.4), 0.3 * k * beat);
    ctx.globalAlpha = 1;
  }
  /** its reach and the closing ring again over every effect (a hazard's drawEdge pass in render.js): the blow's edge stays readable */
  drawEdge(ctx) {
    if (this.rel !== undefined || this.m.dead) return;
    const [px, gy] = P(this.x, this.y), R = this.R * R2PX, k = clamp(this.t / this.dur, 0, 1), rr = R * (1.5 - 0.5 * easeOut(k));
    inRoom(ctx, this.x, this.y, this.R + 0.3, (c) => {
      c.globalCompositeOperation = 'source-over'; c.strokeStyle = HOSTILE_DARK; c.lineWidth = 4; c.globalAlpha = 0.65;
      c.beginPath(); floorEllipse(c, px, gy, R); c.stroke();
      c.strokeStyle = HOSTILE; c.lineWidth = 2; c.globalAlpha = 0.5 + 0.5 * k; c.beginPath(); floorEllipse(c, px, gy, R); c.stroke();
      if (rr > R + 3) { c.strokeStyle = HOSTILE_HOT; c.lineWidth = 1.2; c.globalAlpha = 0.3 + 0.5 * k; c.beginPath(); floorEllipse(c, px, gy, rr); c.stroke(); }
    });
  }
}

// ================================================================ wiring
function onFoe(kind, m, a) {
  if (kind === 'summon') { addFx(new SummonGate(a.x, a.y, a.m), 'ground'); return true; }
  if (kind === 'blink' || kind === 'phase') {
    const el = m.el && m.el !== 'phys' ? m.el : 'arcane', col = el === 'arcane' ? ARC.mag : el === 'shadow' ? '#4fe8d6' : elem(el).glow;
    riftPair(a.x0, a.y0, a.x1, a.y1, col, Math.min(1.5, 0.75 + bodyH(m) / 120));
    if (kind === 'phase') light(a.x1, a.y1, 3, 1, 30, col);
    return true;
  }
  if (kind === 'windup') {
    if (!(m.rank === 'boss' || m.ai === 'boss' || m.ai === 'raid' || m.raid) || !(a.windup >= 0.4)) return false;
    const wu = addFx(new Windup(m, a), 'ground');
    if (m.world) m.world.addHazard({ x: m.x, y: m.y, ground: true, wu, t: 0, update(dt) { this.t += dt; this.x = wu.x; this.y = wu.y; return wu.rel === undefined && !m.dead && m.action === a && m.state === 'windup' && this.t < wu.dur + 0.1; }, draw() {}, drawEdge: (c) => wu.drawEdge(c) }); // (no team: nothing reads it as a danger)
    return false;
  }
  return false;
}

// ================================================================ showcase
const setAffix = (f, list) => { f.affixes = list; };
export const DEFS = {
  fx: {
    telegraph: {
      name: 'Hostile Telegraph', cat: 'enemy', cls: 'paladin', biome: 'shadow', at: [24, 52, 64], focus: [3.5, -0.2],
      desc: 'Monsters\' blasts mark the floor in the one hostile red-orange only foes use (fxkit HOSTILE, a HOSTILE_DARK hairline round it): a dark wash, a bright outline with sparks crawling round it, a fill that reaches the edge exactly when the blow lands, a hot snap; cultist runes inscribe a hostile glyph, meteors fall into theirs.',
      uses: 'Every monster Delayed blast: rune casters, meteor and rain moves, bosses\' meteors, raid wards.',
      demo(w, p, foes) {
        const f = foes[0], spots = [[p.x + 3.4, p.y - 1.3, 'explosion', false], [p.x + 4.6, p.y + 1.2, 'explosion', true], [p.x + 2.2, p.y + 0.8, 'meteor', false]];
        spots.forEach(([x, y, fx, glyph], i) => w.addHazard(new Delayed({ world: w, src: f, x, y, r: 1.3, delay: 1.05 + i * 0.05, fx, el: 'fire', dmg: [1, 1], glyph, o: glyph ? { glyph: true } : {} })));
      },
    },
    enchant: {
      name: 'Elite Enchantments', cat: 'enemy', cls: 'paladin', biome: 'shadow', at: [30, 60, 90], focus: [4, -0.2],
      desc: 'Each elite affix has its own shape round the feet, the far half under the body and the near half over it: Fire Enchanted a crown of flame licks, Cold Aura a turning frost star with ice crystals, Lightning Enchanted arcs crackling round a blue ring, Vampiric blood drops circling its chest, Teleporting an unstable magenta rune ring, Thorns dark spikes bristling; plus their particles and light.',
      uses: 'Champions and uniques with the fiery, frozen, shocking, vampiric, teleport and thorns affixes.',
      demo(w, p, foes) { [['fiery'], ['frozen'], ['shocking'], ['vampiric'], ['teleport'], ['thorns']].forEach((a, i) => foes[i] && setAffix(foes[i], a)); },
    },
    summongate: {
      name: 'Summoning Gate', cat: 'enemy', cls: 'paladin', biome: 'shadow', at: [8, 24, 44], focus: [3.5, -0.2],
      desc: 'Each summoned monster arrives through a hostile glyph ring (dark hairline under every stroke) licked with flames, under a column of light, fading in out of dark smoke over half a second.',
      uses: 'Boss summons (and Velscour\'s).',
      demo(w, p, foes) {
        const f = foes[0]; f.rank = 'boss';
        try { f.bossPerform({ kind: 'boss_summon' }); } catch (e) { /* fallback below */ }
        if (!w.hazards.length && !foes.length) addFx(new SummonGate(p.x + 3, p.y, null), 'ground');
      },
    },
    windup: {
      name: 'Boss Wind-up', cat: 'enemy', cls: 'paladin', biome: 'shadow', at: [20, 52, 64], focus: [3.5, -0.4],
      desc: 'A boss gathers itself before a great blow: embers in its element stream in from the edge of the blow\'s reach, a hostile ring with a dark hairline marks that reach on the floor (slam ~3.2 x scale/1.6 tiles, nova its ring, else ~2), a second ring closes in onto it as the blow nears, then the reach lights up and snaps at the release.',
      uses: 'Bosses and raid bosses\' wind-ups of 0.4 s or more (slams, meteors, novas, beams, summons...).',
      demo(w, p, foes) { const f = foes[0]; f.rank = 'boss'; f.el = 'fire'; f.atkCd = 999; f.startAction('boss_slam', 1.0); },
    },
  },
  skill: {},
  hooks: { delayed: [telegraph], elite: [enchant], foe: [onFoe] },
};
export { Rift };
