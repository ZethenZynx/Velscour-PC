// Spell effects, the aura family (phase 2: docs/SPELL_FX.md "Every ability"): the looks every class shares for buffs,
// auras, transformations, shields, wind and shouts, heals, smoke bombs and fear shouts, and summon arrivals. One palette
// and one edge per element; what you stand in all fight stays quiet (a low ring at the feet with its element's own edge:
// gold motes, embers, frost crystals, a toxic lip, a heartbeat, a crackle, a banner's dusty hem), the casts are the
// moments: a pulse rolling out along the floor, a column and its class's motif and a shockwave for a transformation,
// a shell of panes (or a ring of dragon scales) for a shield, wind ribbons wrapping the hero, a shout
// made visible, a smoke bomb rolling out, an arrival per summon.
import { spawn, addDecal } from './vfx.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { colourSprites } from '../core/util.js';
import { AuraFx } from '../game/hazards.js';
import {
  glow, hot, streak, star, floorGlow, addFx, forkBolt, drawBolt, lowFx, curl, light, flash, fxN, fxK, deep, onFloor, floorPath, refractRing, shimmer, glowSprite,
  easeOut, easeOut3, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, HW, HH, noise1, mixHex, puffSprite, runePath, jagPts, strokePts,
} from './fxkit.js';
import { motifOf, motifGeo, drawMotif, drawClaws, drawWings, drawHalo, flameTongues, drawTongues, drawLance, windStreaks, drawStreaks } from './spellfx_aura_motifs.js';
import { G } from '../state.js';

const PI = Math.PI;
const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const wrap = (d) => (((d + PI) % TAU) + TAU) % TAU - PI;
// one palette per element: the colour, its near-white, a deep body colour for additive strokes, the ink under them, motes
const PAL = {
  holy: { col: '#ffd45a', hot: '#fff4c8', deep: '#b87410', ink: '#1a1002', mote: ['#fff6d8', '#ffd860', '#c88a18'] },
  fire: { col: '#ff8a24', hot: '#ffe6a0', deep: '#c42a00', ink: '#1c0602', mote: ['#fff0b0', '#ffa030', '#e04408', '#5a1404'] },
  cold: { col: '#78d0ff', hot: '#eafaff', deep: '#1c5ed0', ink: '#04121c', mote: ['#f4fdff', '#a8e4ff', '#4a9ae8'] },
  light: { col: '#a8c8ff', hot: '#f0f6ff', deep: '#3e5cff', ink: '#060a18', mote: ['#ffffff', '#b8d4ff', '#5a7aff'] },
  poison: { col: '#8ee034', hot: '#eaffb0', deep: '#2c7810', ink: '#081004', mote: ['#e0ffa0', '#8ee034', '#3a7a14'] },
  acid: { col: '#4aa4ff', hot: '#dcf2ff', deep: '#0e30a8', ink: '#020818', mote: ['#e0f4ff', '#5ab0ff', '#1a48c0'] },
  blood: { col: '#ec2430', hot: '#ffb4a8', deep: '#7a0410', ink: '#140002', mote: ['#ffc0b0', '#f03040', '#8a0812'] },
  shadow: { col: '#4fe8d6', hot: '#d4fff8', deep: '#0a4a48', ink: '#04080a', mote: ['#d4fff8', '#4fe8d6', '#147a72'] }, // ink, a cold teal rim
  arcane: { col: '#ff4ad8', alt: '#3ee4ff', hot: '#ffe6fa', deep: '#5a0a58', ink: '#0a0210', mote: ['#ffe6fa', '#ff4ad8', '#3ee4ff'] },
  astral: { col: '#5ab0ff', alt: '#c8a8ff', hot: '#f2fbff', deep: '#1430a0', ink: '#02061a', mote: ['#f2fbff', '#7ac0ff', '#3a5ae0'] },
  phys: { col: '#e8cc90', hot: '#fff2d4', deep: '#8a6430', ink: '#160e04', mote: ['#fff2d4', '#e8cc90', '#9a7a48'] },
};
const DUST = ['#a89270', '#7a6a50', '#4a4034'], INKP = ['#26302e', '#121816', '#060808'], BONE = ['#f2e8d0', '#c8b898', '#8a7a60'];
const SOUL = { col: '#7affd0', hot: '#e8fff6', deep: '#0a5a48', ink: '#020a08', mote: ['#e8fff6', '#7affd0', '#1a8a6a'] }; // the dead's souls
const FEAR = { col: '#c4d0e4', hot: '#f4f8ff', deep: '#4a5a80', ink: '#06080c', mote: ['#f4f8ff', '#c4d0e4', '#6a7aa0'] };
const EARTH = { col: '#ff9a3a', hot: '#ffe0a0', deep: '#a04000', ink: '#140800', mote: ['#ffe0a0', '#ff9a3a', '#8a3a08'] }; // light through cracks in the floor
const TECH = { col: '#ffc050', hot: '#fff0c8', deep: '#a05a00', ink: '#140a00', mote: ['#ffffff', '#ffc050', '#c06a10'] };
const WIND = { col: '#d8eef0', hot: '#ffffff', deep: '#5a8a96', ink: '#081014' };
const SMOKE = ['#c4c8d6', '#a4a8b8', '#8a8ea0', '#72768a', '#5a5e72'];
const palOf = (el, src) => (el === 'arcane' && src && src.classId === 'arcane_sorcerer' ? PAL.astral : PAL[el] || PAL.phys);

// a soft shaft of light (heals, banners, the transformation's column): bright at the foot, fading up, soft at the sides
const shaftSprite = colourSprites(24, 64, (x, r, g, b) => {
  for (let i = 0; i < 64; i++) {
    const side = Math.pow(Math.sin((PI * (i + 0.5)) / 64), 1.8), gr = x.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, `rgba(${r},${g},${b},0)`); gr.addColorStop(0.5, `rgba(${r},${g},${b},${0.45 * side})`); gr.addColorStop(1, `rgba(${r},${g},${b},${0.95 * side})`);
    x.fillStyle = gr; x.fillRect(i, 0, 1, 64);
  }
});
function shaft(ctx, x, y, w, h, col, a) { if (a <= 0.01) return; ctx.globalAlpha = Math.min(1, a * fxK()); ctx.drawImage(shaftSprite(col), x - w / 2, y - h, w, h); }
const ellipse = (ctx, x, y, r) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, r), Math.max(0.1, r * ISO), 0, 0, TAU); };
function groove(ctx, x, y, r, ink, a, w = 3) { // a dark line under a bright ring: it reads on any floor
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = ink; ctx.globalAlpha = Math.min(1, a); ctx.lineWidth = w; ellipse(ctx, x, y + 1, r); ctx.stroke();
}
/** a part drawn in the depth-sorted pass just before `who`: behind him, but in front of the walls behind him (a column
 *  rising behind the hero on the floor layer would be cut off by the wall at his back) */
function behindOf(who, draw, alive) {
  const w = who && who.world;
  if (!w || !w.addHazard) return null;
  const key = () => who.x + who.y - 0.02 + (who.fly ? 0.2 : 0);
  return w.addHazard({ x: who.x, y: who.y, depth: key(),
    update() { if (!alive()) return false; this.x = who.x; this.y = who.y; this.depth = key(); return true; },
    draw(ctx) { draw(ctx); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } });
}
/** effect e in three parts: e.draw(ctx, 'floor') under the bodies, 'back' just behind `who`, 'front' over everything */
function layered(e, who) {
  const back = behindOf(who, (c) => e.draw(c, 'back'), () => !e.done);
  addFx({ add: false, update: (dt) => { const r = e.update(dt); if (!r) e.done = true; return r; }, draw: (c) => { e.draw(c, 'floor'); if (!back) e.draw(c, 'back'); } }, 'ground');
  addFx({ add: false, update: () => !e.done, draw: (c) => e.draw(c, 'front') }, 'top');
  return e;
}

// ---------------------------------------------------------------- motes: the element lifting off the floor
function mote(el, C, x, y, z, s = 1, up = 1) {
  const q = rand(TAU), v = rand(0.05, 0.25), vx = Math.cos(q) * v, vy = Math.sin(q) * v;
  switch (el) {
    case 'cold': return spawn({ type: 'flake', x, y, z, vx, vy, vz: rand(8, 22) * up, vr: rand(-5, 5), rot: rand(TAU), life: rand(0.6, 1.1), size: rand(1, 1.6) * s, ramp: ['#ffffff', '#c8ecff', '#6aaef0'], alpha: 0.9, long: 1.7 });
    case 'poison': return spawn({ type: 'puff', x, y, z, vx, vy, vz: rand(6, 14) * up, life: rand(0.8, 1.3), size: rand(2, 3) * s, size1: rand(6, 9) * s, v: randi(0, 3), rot: rand(TAU), ramp: ['#9ae840', '#4a9a18', '#1a4008'], alpha: 0.3, add: true });
    case 'acid': if (Math.random() < 0.5) return spawn({ type: 'pop', x, y, z: 0, life: rand(0.35, 0.6), size: rand(1, 2) * s, size1: rand(4, 7) * s, ramp: [C.hot, C.col], alpha: 0.7, w: 1.2 }); break;
    case 'phys': if (Math.random() < 0.5) return spawn({ type: 'puff', x, y, z: Math.min(z, 4), vx: vx * 3, vy: vy * 3, drag: 1.5, vz: rand(3, 9), life: rand(0.7, 1.1), size: rand(2.5, 4) * s, size1: rand(7, 11) * s, v: randi(0, 3), rot: rand(TAU), ramp: DUST, alpha: 0.22 }); break;
    case 'shadow': if (Math.random() < 0.4) return spawn({ type: 'puff', x, y, z: Math.min(z, 10), vx, vy, vz: rand(6, 14), life: rand(0.8, 1.2), size: rand(2.5, 4) * s, size1: rand(7, 10) * s, v: randi(0, 3), rot: rand(TAU), ramp: INKP, alpha: 0.32 }); break;
  }
  return spawn({ type: 'ember', x, y, z, vx, vy, vz: rand(16, 34) * up, drag: 0.6, life: rand(0.5, 0.95), size: rand(0.6, 1.1) * s, ramp: C.mote, add: true, fl: rand(10, 20), seed: rand(9) });
}

// ---------------------------------------------------------------- a ring with its element's edge
// fire and shadow break into embers / a torn rim, poison and acid wobble, lightning crackles (a fresh jag each frame)
const VX = new Float32Array(49), VY = new Float32Array(49);
function elemRing(ctx, el, C, x, y, R, a, t, w = 1.4) {
  if (R < 1 || a <= 0.01) return;
  const n = 48, wob = el === 'poison' || el === 'acid' ? 2.2 : 0, jag = el === 'light' ? 2.4 : 0, broken = el === 'fire' || el === 'shadow';
  for (let i = 0; i <= n; i++) {
    const q = (i / n) * TAU, r = R + (wob ? wob * noise1(q * 2.5 + t * 3, 9) : 0) + (jag && i % n ? rand(-jag, jag) : 0);
    VX[i] = x + Math.cos(q) * r; VY[i] = y + Math.sin(q) * r * ISO;
  }
  ctx.lineCap = broken ? 'square' : 'round'; ctx.lineJoin = 'round';
  const passes = [['source-over', C.ink, w + 2.2, 0.35, 1], ['lighter', deep(C.col, 0.25), w + 2, 0.5 * fxK(), 0], ['lighter', el === 'blood' || el === 'fire' ? C.col : C.hot, w, 0.9, 0]];
  for (const [op, col, lw, al, dy] of passes) {
    ctx.globalCompositeOperation = op; ctx.strokeStyle = col; ctx.lineWidth = lw;
    if (!broken) { ctx.globalAlpha = Math.min(1, al * a); ctx.beginPath(); ctx.moveTo(VX[0], VY[0] + dy); for (let i = 1; i <= n; i++) ctx.lineTo(VX[i], VY[i] + dy); ctx.stroke(); continue; }
    for (let i = 0; i < n; i++) {
      const g = clamp(0.5 + 0.8 * noise1(i * 0.7 + t * 5, 13), 0, 1);
      if (g < 0.08) continue;
      ctx.globalAlpha = Math.min(1, al * a * g); ctx.beginPath(); ctx.moveTo(VX[i], VY[i] + dy); ctx.lineTo(VX[i + 1], VY[i + 1] + dy); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

// ================================================================ the auras you stand in (AuraFx: every frame, quiet)
const auKey = (au) => '_auFx_' + (au.buff && au.buff.id);
function newest(au) { const k = auKey(au); if (!au._born) { au._born = true; au.src[k] = au; } return au.src[k] === au; }
const auA = (au) => clamp(au.t / (au._kind === 'shield' || au._kind === 'bone' || au._kind === 'blades' ? 0.05 : 0.4), 0, 1) * clamp((au.buff?.t ?? 1) / 0.6, 0, 1);
/** a 'top' layer part of an aura (the aura itself draws under the bodies): its near half, its motes */
function companion(au, draw, tick, back) {
  if (au._top) return;
  let chk = 0.5, on = true;
  au._top = addFx({ add: false, draw: draw ? (c) => draw(c, au) : () => {},
    update: (dt) => {
      const s = au.src;
      on = !(s.dead || !au.buff || au.buff.t <= 0) && s[auKey(au)] === au;
      if ((chk -= dt) <= 0) { chk = 0.5; if (!au.world || !au.world.hazards.includes(au)) on = false; }
      if (on && tick) tick(au, dt);
      return on;
    } }, 'top');
  if (back) au._back = behindOf(au.src, (c) => back(c, au), () => on);
}
// (a Lancer's shield buffs draw nothing here: his gold spinning shields, gfx/lancershields.js, are the look)
const auraKind = (fx, el, s, b) => (b.transform || fx === 'transform' ? 'transform' : fx === 'bone' ? 'bone' : fx === 'shield' ? (s.classId === 'boomerang_knight' ? 'blades' : s.classId === 'lancer' ? 'none' : 'shield')
  : fx === 'wind' || fx === 'feather' ? 'wind' : fx === 'smoke' ? 'smoke' : 'ring');
const shieldMat = (el) => (el === 'cold' ? 'ice' : el === 'fire' ? 'scale' : el === 'phys' ? 'stone' : 'glass');

// the quiet ring at the feet, one edge per element (clipped to the room)
const CRYST = Array.from({ length: 14 }, (_, i) => ({ q: ((i + 0.3 * Math.sin(i * 7.1)) / 14) * TAU, h: 4 + ((i * 5) % 7), w: 1.6 + ((i * 3) % 3) * 0.45, lean: Math.sin(i * 3.7) * 0.25 }));
function floorRing(ctx, au, el, C, px, gy, R, a, t, loud) {
  const L = ctx;
  L.lineCap = 'round';
  switch (el) {
    case 'fire': { // an ember ring: broken coals breathing in and out of heat
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.3, deep(C.col, 0.3), (loud ? 0.2 : 0.14) * a);
      groove(L, px, gy, R, C.ink, 0.35 * a);
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = C.deep; L.lineWidth = 3; L.globalAlpha = 0.35 * a; ellipse(L, px, gy, R); L.stroke();
      for (let i = 0; i < 18; i++) {
        const q0 = (i / 18) * TAU + t * 0.25, f = clamp(0.5 + 0.6 * noise1(i * 1.9 + t * 2.6, 3), 0, 1), heat = f * f;
        L.strokeStyle = heat > 0.5 ? C.hot : C.col; L.lineWidth = 1 + 1.4 * heat; L.globalAlpha = (0.15 + 0.7 * heat) * a;
        L.beginPath(); L.ellipse(px, gy, R, R * ISO, 0, q0, q0 + (TAU / 18) * (0.4 + 0.45 * f)); L.stroke();
      }
      break;
    }
    case 'cold': { // frost crystals standing round him, a glint running round them
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.2, deep(C.col, 0.3), 0.12 * a);
      groove(L, px, gy, R, C.ink, 0.3 * a, 2);
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = C.col; L.lineWidth = 1; L.globalAlpha = 0.4 * a; ellipse(L, px, gy, R); L.stroke();
      const sw = t * 0.9, hk = loud ? 1.35 : 1;
      for (const c of CRYST) {
        const x = px + Math.cos(c.q) * R, y = gy + Math.sin(c.q) * R * ISO, h = c.h * hk, tx = x + c.lean * h;
        L.globalCompositeOperation = 'source-over';
        L.fillStyle = '#dcf4ff'; L.globalAlpha = 0.62 * a; L.beginPath(); L.moveTo(x - c.w, y); L.lineTo(tx, y - h); L.lineTo(x, y + 0.8); L.fill(); // the lit facet
        L.fillStyle = '#3470b8'; L.globalAlpha = 0.6 * a; L.beginPath(); L.moveTo(x, y + 0.8); L.lineTo(tx, y - h); L.lineTo(x + c.w, y); L.fill(); // the shaded one
        const d = Math.abs(wrap(c.q - sw));
        if (d < 0.45) { L.globalCompositeOperation = 'lighter'; star(L, tx, y - h, 4.5, '#ffffff', (1 - d / 0.45) * 0.75 * a, 0); }
      }
      break;
    }
    case 'poison': { // a toxic lip of mist round the ring, a slow sick pulse in the rim
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.25, deep(C.col, 0.35), 0.13 * a);
      const pc = deep(C.col, 0.2);
      for (let i = 0; i < 11; i++) {
        const q = (i / 11) * TAU + t * 0.16 + noise1(i + t * 0.3, 5) * 0.3, x = px + Math.cos(q) * R, y = gy + Math.sin(q) * R * ISO - 3, s = 8 + 3 * noise1(i * 2.3 + t * 0.7, 6);
        L.globalAlpha = 0.2 * a * fxK(); L.drawImage(puffSprite(pc, i), x - s, y - s * 0.6, s * 2, s * 1.2);
      }
      const pl = 0.5 + 0.5 * Math.sin(t * 2.2);
      groove(L, px, gy, R, C.ink, 0.25 * a, 2);
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = C.col; L.lineWidth = 1.3; L.globalAlpha = (0.25 + 0.35 * pl) * a; ellipse(L, px, gy, R); L.stroke();
      break;
    }
    case 'acid': { // a wobbling lip of ooze
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.2, deep(C.col, 0.3), 0.14 * a);
      elemRing(L, 'acid', C, px, gy, R, 0.75 * a, t, 1.3);
      break;
    }
    case 'blood': { // a stain under him, the rim beating like a heart (two beats, a rest)
      const ph = (t * 0.85) % 1, hb = Math.max(Math.exp(-((ph / 0.05) ** 2)), 0.65 * Math.exp(-(((ph - 0.17) / 0.05) ** 2)), Math.exp(-(((ph - 1) / 0.05) ** 2)));
      L.globalCompositeOperation = 'source-over'; L.fillStyle = C.ink; L.globalAlpha = 0.3 * a; ellipse(L, px, gy, R * 0.96); L.fill();
      const r = R * (1 + 0.07 * hb);
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, r * 1.25, C.deep, (0.12 + 0.22 * hb) * a);
      L.strokeStyle = C.deep; L.lineWidth = 3; L.globalAlpha = (0.35 + 0.35 * hb) * a; ellipse(L, px, gy, r); L.stroke();
      L.strokeStyle = C.col; L.lineWidth = 1.2; L.globalAlpha = (0.3 + 0.55 * hb) * a; ellipse(L, px, gy, r); L.stroke();
      break;
    }
    case 'light': { // a thin ring and a crackle running over it now and then
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.2, deep(C.col, 0.35), 0.1 * a);
      groove(L, px, gy, R, C.ink, 0.3 * a, 2);
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = C.col; L.lineWidth = 1.1; L.globalAlpha = 0.4 * a; ellipse(L, px, gy, R); L.stroke();
      if (noise1(t * 3.1, 21) > -0.15) elemRing(L, 'light', C, px, gy, R, (loud ? 0.75 : 0.5) * a, t, 0.9);
      break;
    }
    case 'shadow': { // an ink stain, a torn teal rim
      L.globalCompositeOperation = 'source-over'; L.fillStyle = C.ink; L.globalAlpha = 0.32 * a; ellipse(L, px, gy, R); L.fill();
      elemRing(L, 'shadow', C, px, gy, R, 0.8 * a, t, 1.2);
      break;
    }
    case 'arcane': case 'astral': { // two counter-turning rings, glints of the second colour riding them
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.2, deep(C.col, 0.3), 0.13 * a);
      groove(L, px, gy, R, C.ink, 0.35 * a);
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = C.col; L.lineWidth = 1.3; L.globalAlpha = 0.55 * a; ellipse(L, px, gy, R); L.stroke();
      L.setLineDash([4, 7]); L.lineDashOffset = t * 9; L.strokeStyle = C.alt; L.lineWidth = 1; L.globalAlpha = 0.45 * a; ellipse(L, px, gy, R * 0.76); L.stroke(); L.setLineDash([]);
      for (let i = 0; i < 4; i++) { const q = -t * 0.8 + (i * TAU) / 4, x = px + Math.cos(q) * R, y = gy + Math.sin(q) * R * ISO; star(L, x, y, 5, i % 2 ? C.alt : C.hot, 0.6 * a, 0); }
      break;
    }
    case 'holy': { // a gold ring, a fine engraved one inside, slow motes of light riding it
      L.globalCompositeOperation = 'lighter'; floorGlow(L, px, gy, R * 1.2, deep(C.col, 0.35), (loud ? 0.2 : 0.14) * a);
      groove(L, px, gy, R, C.ink, 0.32 * a);
      L.globalCompositeOperation = 'lighter';
      L.strokeStyle = deep(C.col, 0.2); L.lineWidth = 3; L.globalAlpha = 0.3 * a * fxK(); ellipse(L, px, gy, R); L.stroke();
      L.strokeStyle = C.hot; L.lineWidth = 1.1; L.globalAlpha = 0.6 * a; ellipse(L, px, gy, R); L.stroke();
      L.setLineDash([5, 6]); L.lineDashOffset = -t * 6; L.strokeStyle = C.col; L.lineWidth = 1; L.globalAlpha = 0.3 * a; ellipse(L, px, gy, R * 0.72); L.stroke(); L.setLineDash([]);
      for (let i = 0; i < 3; i++) { const q = t * 0.7 + (i * TAU) / 3, x = px + Math.cos(q) * R, y = gy + Math.sin(q) * R * ISO; glow(L, x, y, 7, C.col, 0.4 * a); hot(L, x, y, 2, C.hot, 0.8 * a); }
      break;
    }
    default: { // physical: a war banner's dusty hem, pennant notches pointing out, turning slowly
      L.globalCompositeOperation = 'source-over'; L.strokeStyle = '#3a3024'; L.lineWidth = 5; L.globalAlpha = 0.2 * a; ellipse(L, px, gy + 1, R); L.stroke();
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = deep(C.col, 0.3); L.lineWidth = 2.4; L.globalAlpha = 0.3 * a; ellipse(L, px, gy, R); L.stroke();
      L.strokeStyle = C.col; L.lineWidth = 1; L.globalAlpha = 0.5 * a; ellipse(L, px, gy, R); L.stroke();
      const chev = () => {
        L.beginPath();
        for (let i = 0; i < 8; i++) {
          const q = (i / 8) * TAU + t * 0.3, c0 = Math.cos(q - 0.11), s0 = Math.sin(q - 0.11), c1 = Math.cos(q + 0.11), s1 = Math.sin(q + 0.11);
          L.moveTo(px + c0 * (R + 1.5), gy + s0 * (R + 1.5) * ISO); L.lineTo(px + Math.cos(q) * (R + 6), gy + Math.sin(q) * (R + 6) * ISO); L.lineTo(px + c1 * (R + 1.5), gy + s1 * (R + 1.5) * ISO);
        }
      };
      L.globalCompositeOperation = 'source-over'; L.strokeStyle = C.ink; L.lineWidth = 2.6; L.globalAlpha = 0.4 * a; L.translate(0, 1); chev(); L.stroke(); L.translate(0, -1);
      L.globalCompositeOperation = 'lighter'; L.strokeStyle = C.col; L.lineWidth = 1.2; L.globalAlpha = 0.65 * a; chev(); L.stroke();
    }
  }
  L.globalAlpha = 1; L.globalCompositeOperation = 'source-over';
}

// a transformation hugs the hero: a faint body of its light behind and round him, motes (tongues, flakes...) lifting off
function hugDraw(ctx, au, part) {
  const s = au.src, C = au._C, a = auA(au), t = au.t, [px, gy] = P(s.x, s.y);
  if (a <= 0.01) return;
  const br = 0.75 + 0.25 * noise1(t * 1.3, 11);
  ctx.globalCompositeOperation = 'lighter';
  if (part === 'back') { ctx.globalAlpha = 0.3 * a * br * fxK(); ctx.drawImage(glowSprite(deep(C.col, 0.2)), px - 30, gy - 84, 60, 96); } // a halo behind his silhouette
  else if (au.el === 'light' && noise1(t * 6, 3) > 0.35) { // little arcs crawling over him
    const f = Math.floor(t * 12);
    if (au._af !== f) { au._af = f; const q = rand(TAU), z0 = rand(14, 50), ax = Math.cos(q) * 9, ay = -z0; au._arc = jagPts(ax, ay, ax + Math.cos(q) * rand(8, 14), ay + rand(-10, 6), 0.35, 3); }
    ctx.translate(px, gy); ctx.lineCap = 'round';
    ctx.strokeStyle = C.deep; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.5 * a; strokePts(ctx, au._arc);
    ctx.strokeStyle = C.hot; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.9 * a; strokePts(ctx, au._arc);
    ctx.translate(-px, -gy);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function hugTick(au, dt) {
  const s = au.src, C = au._C, el = au.el;
  light(s.x, s.y, 1.5, 0.3 * auA(au), 50, C.col); // he glows a little
  if (Math.random() < dt * 9) { const q = rand(TAU), d = rand(0.12, 0.32); mote(el, C, s.x + Math.cos(q) * d, s.y + Math.sin(q) * d, rand(4, 46), 0.9, 0.8); }
  if (el === 'fire' && Math.random() < dt * 6) {
    const q = rand(TAU);
    spawn({ type: 'tongue', x: s.x + Math.cos(q) * 0.3, y: s.y + Math.sin(q) * 0.3, z: 1, vz: rand(8, 16), life: rand(0.35, 0.55), size: rand(2, 3), ramp: ['#fff0b0', '#ff9a28', '#d83a06', '#601204'], v: randi(0, 2), alpha: 0.5, add: true, seed: q });
  }
}
function ringTick(au, dt) {
  const s = au.src;
  if (Math.random() < dt * (au._kind === 'smoke' ? 4 : 2.5)) {
    const q = rand(TAU), R = (au._R || 25) / R2PX;
    if (au._kind === 'smoke') spawn({ type: 'puff', x: s.x + Math.cos(q) * 0.2, y: s.y + Math.sin(q) * 0.2, z: 2, vz: rand(8, 16), life: rand(0.8, 1.2), size: rand(3, 5), size1: rand(9, 13), v: randi(0, 3), rot: rand(TAU), ramp: SMOKE.slice(2), alpha: 0.28 });
    else mote(au.el, au._C, s.x + Math.cos(q) * R, s.y + Math.sin(q) * R, 2, 0.8, 0.7);
  }
}

// a shield: a crown of panes round his feet (its own material), first shooting up into a shell round him, then settling
const PN = 10, PQ = Array.from({ length: PN }, (_, i) => ((i + 0.5) * TAU) / PN + 0.3);
const PORD = PQ.map((q, i) => i).sort((i, j) => Math.sin(PQ[i]) - Math.sin(PQ[j]));
function drawPanes(ctx, au, part) {
  const s = au.src, C = au._C, mat = au._mat, t = au.t, a = auA(au), [px, gy] = P(s.x, s.y);
  if (a <= 0.01) return;
  const settle = easeOut(K(t, 0.6, 1.15)), H0 = mat === 'stone' ? 42 : 58, Hc = mat === 'stone' ? 12 : 15, R = 23, boost = 1 - settle, sw = t * 1.4;
  const front = part === 'front', dq = (PI / PN) * (mat === 'scale' ? 1.06 : 0.84), fk = front ? 0.65 : 1;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (part === 'floor') { // the foot of the shell on the floor
    ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, gy, R * 1.25, deep(C.col, 0.3), (0.12 + 0.2 * boost) * a);
    ctx.strokeStyle = C.col; ctx.lineWidth = 1; ctx.globalAlpha = 0.4 * a; ellipse(ctx, px, gy, R); ctx.stroke();
    ctx.globalAlpha = 1; return;
  }
  for (const i of PORD) {
    const q = PQ[i];
    if ((Math.sin(q) > 0) !== front) continue;
    const ord = Math.abs(wrap(q - PI / 2)) / PI, rise = easeOut3(K(t, ord * 0.22, ord * 0.22 + 0.16)); // from the front round to the back
    if (rise <= 0) continue;
    const h = (H0 + (Hc - H0) * settle) * rise + (mat === 'ice' ? (i % 3) * 2 : 0);
    const x0 = px + Math.cos(q - dq) * R, y0 = gy + Math.sin(q - dq) * R * ISO, x1 = px + Math.cos(q + dq) * R, y1 = gy + Math.sin(q + dq) * R * ISO, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const edge = Math.abs(Math.cos(q)), gl = Math.max(0, 1 - Math.abs(wrap(q - sw)) / 0.6) * settle, top = rise < 1 ? 1 : 0.6 + 0.4 * boost;
    const tipX = mx + (x1 - x0) * 0.12, tipY = my - h - 6;
    const outline = () => {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 - h);
      if (mat === 'ice') ctx.lineTo(tipX, tipY);
      else if (mat === 'scale') ctx.quadraticCurveTo(mx, my - h - 8, x1, y1 - h);
      else if (mat === 'stone') ctx.lineTo(mx, my - h + 3);
      ctx.lineTo(x1, y1 - h); ctx.lineTo(x1, y1);
      ctx.closePath();
    };
    const topEdge = () => {
      ctx.beginPath(); ctx.moveTo(x0, y0 - h);
      if (mat === 'ice') ctx.lineTo(tipX, tipY);
      else if (mat === 'scale') ctx.quadraticCurveTo(mx, my - h - 8, x1, y1 - h);
      else if (mat === 'stone') ctx.lineTo(mx, my - h + 3);
      ctx.lineTo(x1, y1 - h);
    };
    if (mat === 'stone') { // solid stuff: normal blend, lit from the top-left
      const lit = Math.cos(q) < 0; // the left-hand faces catch the light
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = lit ? '#8a7e68' : '#5a5040'; ctx.globalAlpha = Math.min(1, (0.5 + 0.25 * settle) * a * (front ? 0.6 : 1)); outline(); ctx.fill();
      ctx.strokeStyle = '#1c1610'; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6 * a * fk; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#e0d0b0'; ctx.lineWidth = 1.3 + 0.4 * boost; ctx.globalAlpha = Math.min(1, (0.5 + 0.4 * gl + 0.3 * boost) * a * top); topEdge(); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#140e08'; ctx.lineWidth = 1; ctx.globalAlpha = 0.7 * a * fk; ctx.beginPath(); ctx.moveTo(mx - 1, my - h + 3); ctx.lineTo(mx + 1.5, my - h * 0.6); ctx.lineTo(mx - 0.5, my - h * 0.3); ctx.stroke();
    } else if (mat === 'ice') { // two facets each, a cold glint on the tip
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#cdeeff'; ctx.globalAlpha = (0.2 + 0.2 * boost) * a * fk; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 - h); ctx.lineTo(tipX, tipY); ctx.lineTo(mx, my); ctx.fill();
      ctx.fillStyle = '#3a72b8'; ctx.globalAlpha = (0.26 + 0.14 * boost) * a * fk; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(tipX, tipY); ctx.lineTo(x1, y1 - h); ctx.lineTo(x1, y1); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#eafaff'; ctx.lineWidth = 1.1 + 0.5 * boost; ctx.globalAlpha = Math.min(1, (0.55 + 0.3 * edge + 0.3 * gl) * a * top); topEdge(); ctx.stroke();
      ctx.strokeStyle = '#7ab8ff'; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.4 * a * fk; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(tipX, tipY); ctx.stroke(); // the ridge between the facets
      if (gl > 0.2) star(ctx, tipX, tipY, 6, '#ffffff', gl * 0.8 * a, 0);
    } else { // light: glass panes, bright where seen edge on (fresnel), a glint running round
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = deep(C.col, 0.3); ctx.globalAlpha = Math.min(0.15 + 0.2 * boost, (0.06 + 0.06 * edge + 0.2 * boost + 0.04 * gl) * a * fk * fxK()); outline(); ctx.fill();
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = C.ink; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.2 * a; topEdge(); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(C.col, 0.15); ctx.lineWidth = 3.2; ctx.globalAlpha = Math.min(1, (0.25 + 0.35 * boost) * a * fxK()); topEdge(); ctx.stroke();
      ctx.strokeStyle = C.hot; ctx.lineWidth = (mat === 'scale' ? 1.4 : 1.2) + 0.6 * boost; ctx.globalAlpha = Math.min(1, (0.5 + 0.3 * edge + 0.35 * gl) * a * top); topEdge(); ctx.stroke();
      ctx.strokeStyle = C.col; ctx.lineWidth = 0.9; ctx.globalAlpha = (0.25 + 0.35 * edge) * a; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 - h); ctx.moveTo(x1, y1); ctx.lineTo(x1, y1 - h); ctx.stroke();
      if (mat === 'scale') { ctx.strokeStyle = C.col; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.35 * a; ctx.beginPath(); ctx.moveTo(x0, y0 - h * 0.45); ctx.quadraticCurveTo(mx, my - h * 0.45 - 5, x1, y1 - h * 0.45); ctx.stroke(); }
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// opaque plates in a ring at his knees: a dragon's scales fanning up out of the floor round his legs. Painted metal, a rim light along the top, a dark edge.
const PLATE = {
  scale: { n: 8, R: 22, w: 6.5, h: 14, z0: 7, side: '#1c0804', lit: '#a8482a', shade: '#521c0e', back: '#3a140a', rim: '#ffb060', edge: '#140402', spin: -0.5 },
};
const plateShape = (mat, M) => (c, f = 1, o = 0) => { const m = (u, v) => M(u * f, v * f + o); c.moveTo(...m(-0.72, 1)); c.lineTo(...m(0.72, 1)); c.quadraticCurveTo(...m(1.1, 0.62), ...m(0.7, 0.22)); c.quadraticCurveTo(...m(0.3, -0.04), ...m(0, 0)); c.quadraticCurveTo(...m(-0.3, -0.04), ...m(-0.7, 0.22)); c.quadraticCurveTo(...m(-1.1, 0.62), ...m(-0.72, 1)); c.closePath(); }; // (u -1..1 across, v 0 at the bottom tip .. 1 at the top), to M(u, v) -> [x, y]
function plateAt(au, i, D) { // where plate i is: its angle round him, how high it floats, how far it has dropped / risen
  const t = au.t, n = D.n, q = ((i + 0.5) / n) * TAU + 0.25 + D.spin * Math.max(0, t - 0.6);
  const rise = easeOut3(K(t, 0.03 * D.ord[i], 0.03 * D.ord[i] + 0.25));
  return [q, D.z0 + 1.2 * Math.sin(t * 2.4 + i * 1.3), rise, rise];
}
function drawPlates(ctx, au, part) {
  const s = au.src, mat = au._mat, D = PLATE[mat], a = auA(au), [px, gy] = P(s.x, s.y), front = part === 'front';
  if (a <= 0.01) return;
  if (!D.ord) { D.ord = Array.from({ length: D.n }, (_, i) => i).sort((i, j) => Math.sin(((j + 0.5) / D.n) * TAU + 0.25) - Math.sin(((i + 0.5) / D.n) * TAU + 0.25)).reduce((o, i, r) => ((o[i] = r), o), []); }
  if (part === 'floor') { // only a faint glow and a fine ring under them (no tube of light)
    onFloor(ctx, s.x, s.y, 1, () => { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, gy, D.R * 1.3, deep(au._C.col, 0.3), 0.14 * a); ctx.strokeStyle = D.rim; ctx.lineWidth = 1; ctx.globalAlpha = 0.18 * a; ellipse(ctx, px, gy, D.R); ctx.stroke(); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; return;
  }
  const L = [];
  for (let i = 0; i < D.n; i++) { const [q, z, rise, al] = plateAt(au, i, D); if (al > 0.01 && (Math.sin(q) > 0) === front) L.push([Math.sin(q), q, z, rise, al, i]); }
  L.sort((u, v) => u[0] - v[0]);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [sn, q, z, rise, al, i] of L) {
    const r = D.R * (0.7 + 0.3 * rise), cx = px + Math.cos(q) * r, cy = gy + sn * r * ISO, tx = -Math.sin(q) * D.w, ty = Math.cos(q) * D.w * ISO, h = D.h * rise;
    const M = (u, v) => [cx + tx * u, cy + ty * u - z - v * h], shape = plateShape(mat, M), A = a * al;
    const lit = clamp(0.5 - 0.55 * Math.cos(q) + 0.25 * sn, 0, 1), face = sn > 0; // the faces turned to the top-left light are lit
    ctx.globalCompositeOperation = 'source-over';
    const th = 2.6, ox = -Math.cos(q) * th, oy = -Math.sin(q) * th * ISO; // its thickness: the same outline a little toward him, dark (a side rim)
    ctx.beginPath(); plateShape(mat, (u, v) => { const m = M(u, v); return [m[0] + ox, m[1] + oy]; })(ctx); ctx.fillStyle = D.side; ctx.globalAlpha = A; ctx.fill();
    ctx.beginPath(); shape(ctx); ctx.fillStyle = face ? mixHex(D.shade, D.lit, lit) : D.back; ctx.globalAlpha = A; ctx.fill();
    ctx.strokeStyle = D.edge; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.85 * A; ctx.stroke();
    if (face) { ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); ctx.moveTo(...M(-0.62, 0.86)); ctx.lineTo(...M(-0.5, 0.4)); ctx.strokeStyle = D.rim; ctx.lineWidth = 1; ctx.globalAlpha = 0.3 * lit * A; ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; } // a glint down its lit side
    if (face) { ctx.beginPath(); ctx.moveTo(...M(0, 0.12)); ctx.lineTo(...M(0, 0.9)); ctx.strokeStyle = D.edge; ctx.lineWidth = 1; ctx.globalAlpha = 0.6 * A; ctx.stroke(); } // the scale's keel
    const gl = Math.max(0, 1 - Math.abs(wrap(q - au.t * 1.6)) / 0.7); // a glint running round them
    ctx.globalCompositeOperation = 'lighter'; ctx.beginPath();
    ctx.moveTo(...M(-0.72, 1)); ctx.lineTo(...M(0.72, 1));
    ctx.strokeStyle = D.rim; ctx.lineWidth = 1.2; ctx.globalAlpha = Math.min(1, (face ? 0.5 + 0.3 * lit : 0.3) * A + 0.4 * gl * A); ctx.stroke(); // the rim light along the top
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function shellTick(au, dt) { // light (frost, embers, grit) shed off the shell's top while it stands tall
  const s = au.src, t = au.t;
  if (t > 0.9 || Math.random() > dt * 40) return;
  const q = rand(TAU), H = 58 * (1 - easeOut(K(t, 0.6, 1.15))), el = au._mat === 'stone' ? 'phys' : au.el;
  const C = au._C;
  if (au._mat === 'stone') spawn({ type: 'flake', x: s.x + Math.cos(q) * 0.36, y: s.y + Math.sin(q) * 0.36, z: H, vx: Math.cos(q) * 0.6, vy: Math.sin(q) * 0.6, vz: rand(10, 40), g: 260, life: rand(0.35, 0.6), size: rand(1, 1.6), long: 1.1, rot: rand(TAU), vr: rand(-9, 9), ramp: ['#9a8c74', '#5a4e3e'], alpha: 1 });
  else spawn({ type: 'ember', x: s.x + Math.cos(q) * 0.36, y: s.y + Math.sin(q) * 0.36, z: H, vz: rand(-10, 20), drag: 1, life: rand(0.3, 0.6), size: rand(0.6, 1), ramp: el === 'phys' ? ['#fff2d4', '#c8b898'] : C.mote, add: true, seed: q });
  if (t < 0.6 && au._mat !== 'stone') light(s.x, s.y, 1.6, 0.5, 50, C.col);
}
// bones (Bone Armor, Bone Shield) or blades (Blade Barrier, Chakram Shield) spiralling up out of the floor into an orbit
function bone(ctx, x, y, L, rot, a, glowCol) {
  const ux = Math.cos(rot), uy = Math.sin(rot), nx = -uy, ny = ux;
  if (glowCol) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, L * 1.8, glowCol, 0.22 * a); }
  ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
  for (const [col, w, k] of [['#1a140c', 3.6, 2.1], ['#e6dcc2', 2, 1.4]]) { // a dark outline, then the bone: a shaft, two knobs each end
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w; ctx.globalAlpha = 0.95 * a;
    ctx.beginPath(); ctx.moveTo(x - ux * L, y - uy * L); ctx.lineTo(x + ux * L, y + uy * L); ctx.stroke();
    ctx.beginPath();
    for (const e of [-1, 1]) for (const f of [-1, 1]) { const cx = x + ux * L * e + nx * k * 0.55 * f, cy = y + uy * L * e + ny * k * 0.55 * f; ctx.moveTo(cx + k * 0.8, cy); ctx.arc(cx, cy, k * 0.8, 0, TAU); }
    ctx.fill();
  }
  ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 0.7; ctx.globalAlpha = 0.7 * a; ctx.beginPath(); ctx.moveTo(x - ux * L * 0.7, y - uy * L * 0.7 - 0.6); ctx.lineTo(x + ux * L * 0.7, y + uy * L * 0.7 - 0.6); ctx.stroke();
}
function blade(ctx, x, y, r, rot, a) {
  ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
  for (const [col, w] of [['#10141a', 3.8], ['#b8c2d0', 2.2]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = 0.95 * a; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, rot, -1.3, 1.3); ctx.stroke(); }
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.7 * a; ctx.beginPath(); ctx.ellipse(x, y, r + 0.8, (r + 0.8) * 0.6, rot, -1, 1); ctx.stroke();
}
function drawOrbit(ctx, au, part) {
  const s = au.src, C = au._C, t = au.t, a = auA(au), [px, gy] = P(s.x, s.y), bl = au._kind === 'blades';
  if (a <= 0.01) return;
  const n = bl ? 4 : 6, sp = bl ? 3.4 : 1.2, form = easeOut3(K(t, 0, 0.7)), r = 62 - 40 * form, z0 = 3 + (bl ? 22 : 26) * form;
  if (part === 'floor') { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, gy, 30, deep(bl ? '#c8d8f0' : C.col, 0.35), 0.14 * a); ctx.globalAlpha = 1; return; }
  const front = part === 'front';
  for (let i = 0; i < n; i++) {
    const q = t * sp + (i * TAU) / n + (1 - form) * 4, sn = Math.sin(q);
    if ((sn > 0) !== front) continue;
    const x = px + Math.cos(q) * r, y = gy + sn * r * ISO - z0 - 3 * Math.sin(t * 2 + i * 1.7), dim = front ? 1 : 0.7;
    if (bl) { // a smear along the orbit behind each blade
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#c8d8f0'; ctx.lineCap = 'round';
      for (let m = 0; m < 3; m++) { ctx.lineWidth = 2.4 - m * 0.7; ctx.globalAlpha = 0.25 * (1 - m / 3) * a * dim; ctx.beginPath(); ctx.ellipse(px, gy - z0, r, r * ISO, 0, q - 0.25 - m * 0.22, q - m * 0.22); ctx.stroke(); }
      blade(ctx, x, y, 6, t * 14 + i, a * dim);
    } else bone(ctx, x, y, 5, q + PI / 2 + 0.5 * Math.sin(t * 1.3 + i), a * dim, C.col);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// wind: pale green-white streamlines climbing a helix round the body, feet to over the head (the near turns over him,
// the far ones behind), each with a fainter ribbon beside it, tapered and fading at both ends; leaves and dust ride
// them; when he runs, speed lines are left in the air behind him (a short burst as he sets off)
// per class: n lines, wMax their width, rib/ribL the ribbon's width/length, wav how much they wander, sl/idle the speed
// lines when he runs / stands (idle ones stream past him), feather/drop what rides them
const AIR = { line: '#e2f4d6', head: '#f6ffee', body: '#3a6a46', ink: '#08100a', ia: 0.3, leaf: ['#d0e290', '#7aa040', '#3e5e1c'], dust: ['#ece6d0', '#bcb294', '#7a7260'], n: 2, wMax: 1.7, rib: 0.9, ribL: 0.4, wav: 2.4, sl: 1, idle: 0 };
const AIRD = { ...AIR, line: PAL.shadow.col, head: PAL.shadow.hot, body: PAL.shadow.deep, ink: '#06080a', ia: 0.55, leaf: ['#2a2632', '#141018', '#08060a'], dust: ['#3a3640', '#1a1820', '#08060a'], feather: true }; // a cloak of feathers
const AIRC = {
  ranger: { ...AIR, line: '#eefce2', head: '#fdfff4', body: '#4a8a56', wMax: 2.1, rib: 1.1, sl: 1.6, idle: 6 }, // Windrunner: the boldest, he is fast
  boomerang_knight: { ...AIR, line: '#9cf0d6', head: '#e0fff4', body: '#147060', ink: '#02100c', leaf: ['#d4fff0', '#6ad4b4', '#1e7a64'], dust: ['#c8ece0', '#8ab8aa', '#4a7a6e'], n: 3, wMax: 1.25, rib: 0.7, ribL: 0.34, sl: 1.2, idle: 1.6 }, // teal, more and finer
  dragoon: { ...AIR, line: '#f0dca8', head: '#fff6dc', body: '#7a5a24', ink: '#120c02', ia: 0.34, leaf: ['#fbf4e2', '#d8c08a', '#8a7246'], dust: ['#e8dcc0', '#b8a47e', '#7a6a4e'], wMax: 2.3, rib: 1, ribL: 0.36, sl: 0.9, idle: 1.2, feather: true }, // steel-gold, broad, feathers ride it
  ninja: { ...AIR, line: '#c2e6ff', head: '#eef8ff', body: '#1e5a9a', ink: '#020a14', ia: 0.34, leaf: ['#f0faff', '#8cccf6', '#2e70b8'], dust: ['#e0f2ff', '#8cc4ec', '#3a78b8'], wMax: 1.4, rib: 2.4, ribL: 0.66, wav: 6, sl: 0.8, idle: 1, drop: true }, // pale water: wide flowing ribbons, droplets
};
const airOf = (fx, s) => (fx === 'feather' ? AIRD : AIRC[s && s.classId] || AIR);
const HX = 72; // how high the helix climbs, px (a hero is ~60-70 px tall)
const helixAt = (g, u, t) => [g.q0 + u * g.turns * TAU + t * g.spin, g.R * (1 - 0.3 * u) + (g.wav || 2.4) * noise1(u * 3.1 + g.seed + t * 0.5, 7), 2 + u * HX * g.h]; // [q, r px, z px]
const SX = new Float32Array(24), SY = new Float32Array(24), SW = new Float32Array(24), SA = new Float32Array(24), SF = new Uint8Array(24);
/** one streamline: the window [u1 - L, u1] of helix g, thickest and brightest toward its head, fading at both ends */
function streamline(ctx, px, gy, g, t, u1, L, a, front, wMax, A, ink, head) {
  if (a <= 0.01) return;
  const n = 18, u0 = u1 - L;
  let m = 0, x0 = 0, y0 = 0, q0 = 0, fl = 0;
  for (let j = 0; j <= n; j++) {
    const f = j / n, u = u0 + f * L, [q, r, z] = helixAt(g, u, t), x = px + Math.cos(q) * r, y = gy - z + Math.sin(q) * r * ISO;
    if (j && u > 0 && u < 1.06) {
      const env = Math.pow(Math.sin(PI * f), 0.6) * K(u, 0, 0.1) * (1 - K(u, 0.84, 1.06));
      SX[m] = x0; SY[m] = y0; SX[m + 12] = x; SY[m + 12] = y; // (from, to)
      SW[m] = (0.3 + wMax * Math.sin(PI * Math.pow(f, 1.5))) * env; SA[m] = a * Math.min(1, env * 1.4) * (0.4 + 0.6 * f); SF[m] = (Math.sin((q + q0) / 2) > 0) === front ? 1 : 0;
      if (SA[m] > 0.02 && SF[m]) { fl = f; if (++m >= 12) break; }
    }
    x0 = x; y0 = y; q0 = q;
  }
  ctx.lineCap = 'square';
  const seg = (i, dy) => { ctx.beginPath(); ctx.moveTo(SX[i], SY[i] + dy); ctx.lineTo(SX[i + 12], SY[i + 12] + dy); ctx.stroke(); };
  if (ink) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = A.ink; for (let i = 0; i < m; i++) { ctx.lineWidth = SW[i] + 1; ctx.globalAlpha = A.ia * SA[i]; seg(i, 1); } }
  ctx.globalCompositeOperation = A === AIRD ? 'source-over' : 'lighter';
  ctx.strokeStyle = A.body; for (let i = 0; i < m; i++) { ctx.lineWidth = SW[i] + 1.6; ctx.globalAlpha = Math.min(1, 0.6 * SA[i] * fxK()); seg(i, 0); }
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = A.line; for (let i = 0; i < m; i++) { ctx.lineWidth = Math.max(0.7, SW[i] * 0.75); ctx.globalAlpha = Math.min(1, SA[i]); seg(i, 0); }
  if (head && m > 1 && fl > 0.8) { // the head: its last two segments near-white, a small glow on the tip
    ctx.strokeStyle = A.head; for (let i = m - 2; i < m; i++) { ctx.lineWidth = Math.max(0.8, SW[i] * 0.6); ctx.globalAlpha = Math.min(1, 1.2 * SA[i]); seg(i, 0); }
    glow(ctx, SX[m + 11], SY[m + 11], 5, A.line, 0.32 * SA[m - 1]);
  }
}
/** a leaf (or a mote of dust) riding helix g up from u0 at speed su per second */
function rider(s, g, u0, su, t0, A, dust) {
  return spawn({ type: 'flake', x: s.x, y: s.y, z: 2, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, free: true, life: (1 - u0) / su + 0.05, size: dust || A.drop ? rand(0.6, 0.95) : A.feather ? rand(1.7, 2.3) : rand(1.3, 1.9), long: dust || A.drop ? 1 : A.feather ? 3.3 : 2.2, rot: rand(TAU), vr: rand(-9, 9),
    ramp: dust ? A.dust : A.leaf, alpha: dust ? 0.7 : 0.95, u: u0, tt: t0, off: rand(-3, 3),
    upd: (p, dt) => { p.u += su * dt; p.tt += dt; if (p.u > 1) return false; const [q, r, z] = helixAt(g, p.u, p.tt), qq = q - PI / 4, rr = (r + p.off) / R2PX; p.x = s.x + Math.cos(qq) * rr; p.y = s.y + Math.sin(qq) * rr; p.z = z; return true; } });
}
const helix = (j, n, R, A) => ({ q0: (j / n) * TAU + rand(-0.3, 0.3), turns: rand(1.05, 1.3), spin: rand(1.6, 2.2) * (A && A.feather ? 0.8 : 1), R: R + rand(-1.5, 1.5), h: rand(0.92, 1.04), seed: rand(9), wav: A ? A.wav : 2.4 });
const ribbonOf = (g) => ({ ...g, q0: g.q0 + 0.55, R: g.R - 3.5, h: g.h * 0.94, seed: g.seed + 3 }); // the fainter one riding beside it

function drawGusts(ctx, au, part) {
  const s = au.src, t = au.t, a = auA(au), [px, gy] = P(s.x, s.y), front = part === 'front', A = airOf(au.buff.fx, s), n = A.n;
  if (a <= 0.01 || part === 'floor') return;
  if (!au._g) au._g = Array.from({ length: n }, (_, j) => helix(j, n, 21, A));
  for (let j = 0; j < n; j++) { // lines climbing over and over, each time from somewhere else round him
    const g = au._g[j], ph = t * 0.62 + j / n, cyc = Math.floor(ph), u1 = -0.05 + 1.65 * (ph - cyc), gq = { ...g, q0: g.q0 + cyc * 2.3 };
    streamline(ctx, px, gy, gq, t, u1, 0.52, 0.85 * a, front, A.wMax, A, true, true);
    streamline(ctx, px, gy, ribbonOf(gq), t, u1 - 0.07, A.ribL, (A.drop ? 0.6 : 0.45) * a, front, A.rib, A, A.drop);
  }
  if (front && au._sl && au._sl.length) { // speed lines: tapered, fat at the front, left where he was
    for (const l of au._sl) {
      const k = l.t / l.life, al = a * (1 - k) * Math.min(1, l.t * 30), L = l.len * (1 - 0.4 * k), x1 = l.x - l.nx * L, y1 = l.y - l.ny * L, w = 2 * (1 - 0.5 * k);
      const path = (dy) => { ctx.beginPath(); ctx.moveTo(l.x - l.ny * w, l.y + l.nx * w + dy); ctx.lineTo(l.x + l.ny * w, l.y - l.nx * w + dy); ctx.lineTo(x1, y1 + dy); ctx.closePath(); };
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = A.ink; ctx.globalAlpha = A.ia * al; path(1); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = A.body; ctx.globalAlpha = 0.5 * al * fxK(); path(-0.5); ctx.fill(); path(0.5); ctx.fill();
      ctx.fillStyle = A.line; ctx.globalAlpha = 0.95 * al; path(0); ctx.fill();
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function gustTick(au, dt) {
  const s = au.src, A = airOf(au.buff.fx, s), n = A.n;
  if (au._g && Math.random() < dt * (A.feather ? 2.6 : 1.6)) { const j = Math.floor(Math.random() * n), g = au._g[j], ph = au.t * 0.62 + j / n, c = Math.floor(ph); rider(s, { ...g, q0: g.q0 + c * 2.3 }, rand(0, 0.3), 0.85, au.t, A, !A.feather && Math.random() < 0.5); }
  // speed lines: he moves -> lines hang in the air behind him (a burst as he sets off, then a trickle); standing, a few
  // stream past him the way he faces
  const L = (au._sl = au._sl || []), cap = Math.round(16 * A.sl);
  for (let i = L.length - 1; i >= 0; i--) { const l = L[i]; if ((l.t += dt) >= l.life) L.splice(i, 1); else if (l.vx) { l.x += l.vx * dt; l.y += l.vy * dt; } }
  const dx = au._lx == null ? 0 : s.x - au._lx, dy = au._lx == null ? 0 : s.y - au._ly, v = dt > 0 ? Math.hypot(dx, dy) / dt : 0;
  au._lx = s.x; au._ly = s.y;
  if (v < 1.2 || v > 40) {
    au._still = (au._still || 0) + dt;
    if (A.idle && L.length < cap && Math.random() < dt * A.idle) {
      const f = s.facing || 0, fx = (Math.cos(f) - Math.sin(f)) * HW, fy = (Math.cos(f) + Math.sin(f)) * HH, fl = Math.hypot(fx, fy) || 1, nx = -fx / fl, ny = -fy / fl, [px, gy] = P(s.x, s.y);
      const side = (Math.random() < 0.5 ? -1 : 1) * rand(11, 19), sp = rand(150, 210), ahead = rand(14, 24);
      L.push({ x: px - nx * ahead - ny * side, y: gy - rand(8, 58) + nx * side - ny * ahead, nx, ny, vx: nx * sp, vy: ny * sp, len: rand(18, 32), t: 0, life: rand(0.22, 0.32) });
    }
    return;
  }
  const burst = au._still > 0.3; au._still = 0;
  const sx = (dx - dy) * HW, sy = (dx + dy) * HH, sl = Math.hypot(sx, sy) || 1, nx = sx / sl, ny = sy / sl, [px, gy] = P(s.x, s.y);
  for (let i = burst ? fxN(Math.round(7 * A.sl)) : Math.random() < dt * 14 * A.sl ? 1 : 0; i > 0 && L.length < cap; i--) {
    const side = rand(-16, 16), back = rand(6, 22) + (burst ? rand(0, 10) : 0);
    L.push({ x: px - nx * back - ny * side, y: gy - rand(10, 58) + nx * side - ny * back, nx, ny, len: rand(20, 38), t: 0, life: rand(0.28, 0.42) });
  }
}

function auraHook(ctx, au) {
  const b = au.buff, s = au.src;
  if (!b || !s || b.fx === 'note') return false; // (the Bard's songs keep his notation)
  if (!newest(au)) return true;
  const fx = b.fx || 'aura';
  if (!au._kind) {
    au._kind = auraKind(fx, au.el, s, b); au._C = palOf(au.el, s); au._mat = shieldMat(au.el);
    if (au._kind === 'none') return true;
    if (au._kind === 'ring') { // auras stacked on one hero: each its own ring
      const L = (s._auRings = (s._auRings || []).filter((o) => o !== au && o.buff && o.buff.t > 0 && o.world && o.world.hazards.includes(o)));
      au._R = 25 + 5 * Math.min(2, L.length); L.push(au);
    }
    const k = au._kind;
    const part = (fn, p) => (c, a) => fn(c, a, p);
    if (k === 'transform') companion(au, part(hugDraw, 'front'), hugTick, part(hugDraw, 'back'));
    else if (k === 'shield' && PLATE[au._mat]) companion(au, part(drawPlates, 'front'), null, part(drawPlates, 'back'));
    else if (k === 'shield') companion(au, part(drawPanes, 'front'), shellTick, part(drawPanes, 'back'));
    else if (k === 'bone' || k === 'blades') companion(au, part(drawOrbit, 'front'), null, part(drawOrbit, 'back'));
    else if (k === 'wind') companion(au, part(drawGusts, 'front'), gustTick, part(drawGusts, 'back'));
    else companion(au, null, ringTick);
  }
  const k = au._kind, C = au._C, a = auA(au), t = au.t, [px, gy] = P(s.x, s.y);
  if (k === 'none' || a <= 0.01) return true;
  if (k === 'shield' && PLATE[au._mat]) { drawPlates(ctx, au, 'floor'); if (!au._back) drawPlates(ctx, au, 'back'); }
  else if (k === 'shield') { drawPanes(ctx, au, 'floor'); if (!au._back) drawPanes(ctx, au, 'back'); }
  else if (k === 'bone' || k === 'blades') { drawOrbit(ctx, au, 'floor'); if (!au._back) drawOrbit(ctx, au, 'back'); }
  else if (k === 'wind') { if (!au._back) drawGusts(ctx, au, 'back'); }
  else if (k === 'smoke') onFloor(ctx, s.x, s.y, 1, () => { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#06080a'; ctx.globalAlpha = 0.22 * a; ellipse(ctx, px, gy, 22); ctx.fill(); elemRing(ctx, 'shadow', PAL.shadow, px, gy, 22, 0.45 * a, t, 1); });
  else {
    const R = k === 'transform' ? 31 : au._R || 25, el = C === PAL.astral ? 'astral' : au.el;
    onFloor(ctx, s.x, s.y, R / R2PX + 0.3, () => floorRing(ctx, au, el, C, px, gy, R, k === 'transform' ? a : 0.8 * a, t, k === 'transform'));
    if (k === 'transform' && !au._back) hugDraw(ctx, au, 'back');
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return true;
}

// ================================================================ the casts
// a buff rolls out along the floor from his feet: a ring of its element, motes lifting where it passes
class AuraPulse {
  constructor(x, y, el, C, R, dur) { Object.assign(this, { x, y, el, C, R, dur, t: 0, add: false }); light(x, y, R + 1, 0.8, 20, C.col); }
  update(dt) {
    this.t += dt;
    const k = this.t / this.dur;
    if (k < 0.75) { const r = this.R * easeOut3(k); for (let i = 0; i < fxN(2); i++) { const q = rand(TAU); mote(this.el, this.C, this.x + Math.cos(q) * r, this.y + Math.sin(q) * r, 2, 0.9); } }
    return this.t < this.dur;
  }
  draw(ctx) {
    const k = this.t / this.dur, R = this.R * R2PX * easeOut3(k), [x, y] = P(this.x, this.y), a = Math.pow(1 - k, 1.3) * Math.min(1, k * 14), C = this.C;
    onFloor(ctx, this.x, this.y, this.R + 0.3, () => {
      ctx.globalCompositeOperation = 'lighter';
      if (k < 0.35) floorGlow(ctx, x, y, 34 + R * 0.5, deep(C.col, 0.3), 0.32 * (1 - k / 0.35));
      for (let j = 1; j <= 3; j++) { ctx.strokeStyle = deep(C.col, 0.2); ctx.lineWidth = 3; ctx.globalAlpha = 0.22 * a * (1 - j / 4) * fxK(); ellipse(ctx, x, y, Math.max(1, R - j * 4)); ctx.stroke(); } // the trailing band
      elemRing(ctx, this.el, C, x, y, R, a, this.t, 1.6 * (1 - k) + 0.6);
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// a transformation: motes drawn in, its class's motif inscribed under him (spellfx_aura_motifs.js), then the moment: a
// column rising round him (a fire vortex and flame wings for a dragon, a halo for the holy), the motif flaring, a
// shockwave out along the floor (bending what it passes) and the element bursting out of the ring
const VORTEX = ['#fff0b0', '#ffb030', '#f05a08', '#7a1a04'];
const STEEL = { col: '#8ab8f0', alt: '#ffd070', hot: '#eef6ff', deep: '#24448a', ink: '#040a1a', mote: ['#eef6ff', '#9ac0f0', '#ffd070'] }; // the Dragoon's sky
class Transform {
  constructor(p, el, C, big, motif) {
    if (motif === 'lance') { C = STEEL; el = 'sky'; }
    Object.assign(this, { p, el, C, motif, t: 0, dur: 1.4, T0: 0.2, R: big ? 2.8 : 2.3, hit: false, x: p.x, y: p.y, sk: [], spun: 0 });
    this.geo = motifGeo(motif, 1.3 * R2PX);
    this.ramp = motif === 'dragon' ? (el === 'fire' ? VORTEX : [C.hot, C.col, C.deep, C.ink]) : null;
    if (motif === 'dragon') { this.tongues = flameTongues(lowFx() ? 6 : 9); this.wings = G.settings && G.settings.signatures === false; } // (her signature wears dragon wings of its own)
    if (motif === 'lance') this.streaks = windStreaks(lowFx() ? 5 : 8);
    if (motif !== 'dragon' && motif !== 'lance') for (let i = 0; i < 16; i++) this.sk.push({ q: (i / 16) * TAU + rand(-0.2, 0.2), r: rand(14, 28), d: rand(0, 0.22), h: rand(90, 170), w: rand(1.4, 2.8) });
    for (let i = 0; i < fxN(24); i++) { // anticipation: motes sucked in off the floor
      const q = rand(TAU), d = rand(1, 1.8);
      spawn({ type: 'ember', x: p.x + Math.cos(q) * d, y: p.y + Math.sin(q) * d, z: rand(2, 24), vx: (-Math.cos(q) * d) / 0.22, vy: (-Math.sin(q) * d) / 0.22, vz: rand(20, 60), life: 0.22, size: rand(0.7, 1.2), ramp: C.mote, add: true });
    }
    light(p.x, p.y, 2.5, 0.5, 30, C.col);
  }
  update(dt) {
    this.t += dt;
    const p = this.p, t = this.t; this.x = p.x; this.y = p.y;
    const lc = this.motif === 'lance' ? '#4a7ad0' : this.C.col, li = this.motif === 'lance' ? 0.6 : 1; // (a pale sky light would wash the floor white)
    if (!this.hit && t >= this.T0) { this.hit = true; flash(0.08); light(this.x, this.y, this.R + 2.5, 1.7 * li, 40, lc); burstOf(this.el, this.C, this.x, this.y, this.R); }
    else if (this.hit && t < 1) { const f = 1 - t; light(this.x, this.y, this.R + 1, 1.1 * f * li, 40, lc); light(this.x, this.y, 2, 1.1 * f * li, 140, lc); }
    if (this.ramp && t > this.T0 - 0.05 && t < this.T0 + 0.5) { // sparks of flame swirling up round her
      for (let want = Math.floor(K(t, this.T0 - 0.05, this.T0 + 0.5) * fxN(26)); this.spun < want; this.spun++) {
        const q0 = rand(TAU), r0 = rand(0.3, 0.5), x = p.x, y = p.y;
        spawn({ type: 'tongue', x: x + Math.cos(q0) * r0, y: y + Math.sin(q0) * r0, z: rand(0, 30), vz: rand(70, 130), life: rand(0.4, 0.6), size: rand(2.6, 4), ramp: this.ramp, v: randi(0, 2), alpha: 0.75, add: true, seed: q0, q: q0, rr: r0,
          upd: (pp, d) => { pp.q += 7 * d; pp.rr = Math.max(0.08, pp.rr - 0.35 * d); pp.x = p.x + Math.cos(pp.q) * pp.rr; pp.y = p.y + Math.sin(pp.q) * pp.rr; return true; } });
      }
    }
    return t < this.dur;
  }
  draw(ctx, part) {
    const t = this.t, C = this.C, [x, y] = P(this.x, this.y), k1 = K(t, this.T0, this.T0 + 0.4), col = K(t, this.T0 - 0.05, this.T0 + 0.1) * (1 - K(t, this.T0 + 0.3, 1.2)), front = part === 'front', dragon = this.motif === 'dragon';
    if (part === 'floor') {
      // the motif under him: inscribed through the wind-up, flaring at the moment, fading slowly
      const sw = easeOut(K(t, 0, this.T0)), fl = Math.exp(-Math.pow((t - this.T0) / 0.12, 2)), a = Math.min(1, t * 10) * (1 - K(t, 0.45, this.dur));
      onFloor(ctx, this.x, this.y, this.R + 0.3, () => {
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, 70, deep(C.col, 0.3), (0.2 + 0.4 * fl) * a);
        drawMotif(ctx, this.motif, this.geo, x, y, 1.3 * R2PX, C, sw, a, t, fl);
        if (dragon) drawClaws(ctx, x, y, 1.3 * R2PX, C, easeOut3(K(t, this.T0 - 0.06, this.T0 + 0.04)), a, fl);
        if (k1 > 0 && k1 < 1) { const R = this.R * R2PX * easeOut3(k1), a1 = Math.pow(1 - k1, 1.2); for (let j = 1; j <= 3; j++) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(C.col, 0.2); ctx.lineWidth = 4; ctx.globalAlpha = 0.25 * a1 * (1 - j / 4) * fxK(); ellipse(ctx, x, y, Math.max(1, R - j * 6)); ctx.stroke(); } elemRing(ctx, this.el, C, x, y, R, a1, t, 2.4 * (1 - k1) + 0.8); }
      });
      return;
    }
    const kt = t - this.T0;
    const lance = this.motif === 'lance';
    if (!front) {
      if (this.wings) drawWings(ctx, x, y, C, easeOut3(K(t, this.T0 - 0.02, this.T0 + 0.22)), 1 - K(t, this.T0 + 0.3, this.T0 + 0.55), t);
      if (lance) drawLance(ctx, x, y, C, K(t, this.T0 - 0.06, this.T0 + 0.3), 1 - K(t, 0.6, 1.1)); // a spear of light rising behind him
      else { // the column, behind him: he stands dark against it
        const ch = 230 * easeOut3(K(t, this.T0 - 0.05, this.T0 + 0.22));
        ctx.globalCompositeOperation = 'lighter'; shaft(ctx, x, y + 3, dragon ? 50 : 62, ch, deep(C.col, 0.25), (dragon ? 0.6 : 0.55) * col); shaft(ctx, x, y + 2, dragon ? 22 : 26, ch * 0.9, C.col, 0.5 * col);
      }
    } else if (k1 > 0.04 && k1 < 0.7) refractRing(ctx, x, y, this.R * R2PX * easeOut3(k1), 9, 0.07 * (1 - k1));
    if (dragon) drawTongues(ctx, x, y, C, kt + 0.12, front, this.tongues); // (licking up from just before the moment)
    if (lance) drawStreaks(ctx, x, y, C, kt + 0.08, front, this.streaks);
    // (the Paladin wears his own Halo of Judgement: no second one)
    if ((this.motif === 'cross' || this.motif === 'lotus') && this.p.classId !== 'paladin') drawHalo(ctx, x, y, C, K(t, this.T0 - 0.04, this.T0 + 0.08) * (1 - K(t, 0.95, this.dur)), K(t, this.T0, this.T0 + 0.5), front);
    for (const s of this.sk) { // the streaks of the column round him, the near ones over him
      if ((Math.sin(s.q) > 0) !== front) continue;
      const kk = K(t, this.T0 + s.d * 0.4, this.T0 + 0.5 + s.d), lift = easeOut(K(t, this.T0 + 0.3 + s.d, this.T0 + 0.95 + s.d));
      if (kk <= 0 || lift >= 1) continue;
      const bx = x + Math.cos(s.q) * s.r, by = y + Math.sin(s.q) * s.r * ISO, zt = s.h * easeOut3(kk), zb = s.h * 0.85 * lift, len = zt - zb, a = (front ? 0.5 : 0.7) * (1 - lift) * Math.min(1, kk * 4);
      if (len < 2) continue;
      ctx.globalCompositeOperation = 'lighter';
      streak(ctx, bx, by - (zt + zb) / 2, len, s.w, deep(C.col, 0.15), a, PI / 2);
      streak(ctx, bx, by - (zt + zb) / 2 - len * 0.1, len * 0.7, s.w * 0.35, front ? C.col : C.hot, a * 0.8, PI / 2); // (the near ones never white over him)
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
/** the element bursting out of a transformation's ring */
function burstOf(el, C, x, y, R) {
  const n = fxN(22);
  for (let i = 0; i < n; i++) {
    const q = rand(TAU), d = rand(0.3, 0.8), sp = rand(1.2, 3.2), cx = x + Math.cos(q) * d, cy = y + Math.sin(q) * d, vx = Math.cos(q) * sp, vy = Math.sin(q) * sp;
    switch (el) {
      case 'fire': spawn({ type: 'tongue', x: cx, y: cy, z: 0, vx: vx * 0.3, vy: vy * 0.3, vz: rand(20, 50), drag: 2, life: rand(0.35, 0.6), size: rand(2.5, 4), ramp: ['#fff0b0', '#ffa030', '#e04408', '#6a1404'], v: randi(0, 2), alpha: 0.7, add: true, seed: q }); break;
      case 'cold': spawn({ type: 'flake', x: cx, y: cy, z: rand(0, 6), vx, vy, vz: rand(60, 130), g: 280, drag: 1, life: rand(0.5, 0.8), size: rand(1.6, 2.6), long: 2.8, rot: rand(TAU), vr: rand(-10, 10), ramp: ['#ffffff', '#c8ecff', '#5a9ae0'] }); break;
      case 'phys': spawn({ type: 'puff', x: cx, y: cy, z: 2, vx: vx * 0.8, vy: vy * 0.8, drag: 2.4, vz: rand(4, 12), life: rand(0.9, 1.4), size: rand(4, 6), size1: rand(12, 18), v: randi(0, 3), rot: rand(TAU), ramp: DUST, alpha: 0.32 }); break;
      case 'shadow': spawn({ type: 'puff', x: cx, y: cy, z: 4, vx: vx * 0.8, vy: vy * 0.8, drag: 2.4, vz: rand(6, 16), life: rand(0.8, 1.2), size: rand(4, 6), size1: rand(10, 15), v: randi(0, 3), rot: rand(TAU), ramp: INKP, alpha: 0.45 }); break;
      case 'blood': spawn({ type: 'puff', x: cx, y: cy, z: 4, vx: vx * 0.7, vy: vy * 0.7, drag: 2.4, vz: rand(6, 16), life: rand(0.7, 1.1), size: rand(3, 5), size1: rand(9, 13), v: randi(0, 3), rot: rand(TAU), ramp: ['#c01020', '#6a0410', '#2a0004'], alpha: 0.45, add: i % 3 === 0 }); break;
      case 'poison': spawn({ type: 'puff', x: cx, y: cy, z: 3, vx: vx * 0.6, vy: vy * 0.6, drag: 2, vz: rand(8, 20), life: rand(0.8, 1.3), size: rand(3, 5), size1: rand(9, 14), v: randi(0, 3), rot: rand(TAU), ramp: ['#9ae840', '#4a9a18', '#1a4008'], alpha: 0.35, add: true }); break;
      case 'light': spawn({ type: 'spark', x: cx, y: cy, z: rand(4, 30), vx: vx * 1.6, vy: vy * 1.6, vz: rand(-20, 80), g: 200, drag: 1.5, life: rand(0.2, 0.4), size: rand(0.8, 1.3), ramp: C.mote, hot: '#ffffff', add: true }); break;
      default: spawn({ type: 'ember', x: cx, y: cy, z: rand(4, 40), vx: vx * 0.5, vy: vy * 0.5, vz: rand(30, 70), drag: 1.2, life: rand(0.6, 1), size: rand(0.8, 1.4), ramp: C.mote, add: true, seed: q });
    }
  }
  if (el === 'cold') addDecal(x, y, '#bfe8ff', 1.1, 'frost', 0.45);
  if (el === 'light') for (let i = 0; i < 3; i++) { const q = (i / 3) * TAU + rand(0.6); addFx(new SkyArc(x + Math.cos(q) * 0.5, y + Math.sin(q) * 0.5, C, 0.03 * i)); }
}
class SkyArc { // a forked bolt down out of the dark onto the ring
  constructor(x, y, C, d) { Object.assign(this, { x, y, C, d, t: 0, add: true, segs: null }); }
  update(dt) { this.t += dt; return this.t < this.d + 0.16; }
  draw(ctx) {
    const k = this.t - this.d;
    if (k < 0) return;
    const [x, y] = P(this.x, this.y);
    if (!this.segs || (k > 0.05 && !this.re)) { this.re = k > 0.05; this.segs = forkBoltLite(x + rand(-20, 20), y - 170, x, y); }
    drawBoltLite(ctx, this.segs, this.C, (1 - k / 0.16) * (k < 0.03 || k > 0.06 ? 1 : 0.5));
  }
}
const forkBoltLite = (ax, ay, bx, by) => [jagPts(ax, ay, bx, by, 0.22, 8)];
function drawBoltLite(ctx, segs, C, a) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [col, w, al] of [[C.deep, 5, 0.35], [C.col, 2.2, 0.8], ['#ffffff', 0.8, 1]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = al * a * (col === '#ffffff' ? 1 : fxK()); for (const p of segs) strokePts(ctx, p); }
  ctx.globalAlpha = 1;
}

// a shout made visible: rings of air thrown out from his chest, warped and broken, settling onto the floor as they
// spread, kicking dust off it; a fear shout leaves each foe it passes shivering in a contracting ripple
class SoundWave {
  constructor(src, x, y, R, el, C, fear) {
    Object.assign(this, { src, x, y, R, el, C, fear, t: 0, add: false, hitSet: new Set(), targets: fear ? fear : null });
    light(x, y, R, 0.6, 30, C.col);
  }
  update(dt) {
    this.t += dt;
    const k = K(this.t, 0, 0.42), r = this.R * easeOut(k);
    if (k < 1) for (let i = 0; i < fxN(5); i++) { // dust kicked off the floor at the front
      const q = rand(TAU), sp = rand(0.6, 1.4);
      spawn({ type: 'puff', x: this.x + Math.cos(q) * r, y: this.y + Math.sin(q) * r, z: 1, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, drag: 2.5, vz: rand(3, 8), life: rand(0.5, 0.9), size: rand(3, 5), size1: rand(10, 15), v: randi(0, 3), rot: rand(TAU), ramp: this.el === 'fire' ? ['#6a4a30', '#3a2a1e', '#1a120c'] : ['#c8b898', '#8a7a60', '#4a4034'], alpha: 0.34 });
      if (this.el === 'fire' && i === 0) spawn({ type: 'ember', x: this.x + Math.cos(q) * r, y: this.y + Math.sin(q) * r, z: rand(2, 14), vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(10, 30), drag: 1, life: rand(0.4, 0.8), size: rand(0.7, 1.1), ramp: PAL.fire.mote, add: true });
    }
    if (this.targets) for (const c of this.targets) if (!this.hitSet.has(c) && Math.hypot(c.x - this.x, c.y - this.y) <= r + 0.3) { this.hitSet.add(c); layered(new FearRipple(c, this.C), c); }
    return this.t < 0.75;
  }
  draw(ctx, part) {
    const [x, gy] = P(this.x, this.y), C = this.C, k0 = K(this.t, 0, 0.42);
    if (part === 'back') return;
    if (part === 'front') { if (k0 > 0.05 && k0 < 0.75) refractRing(ctx, x, gy, this.R * R2PX * easeOut(k0), 8, 0.06 * (1 - k0)); return; } // the air bends over the bodies it passes
    onFloor(ctx, this.x, this.y, this.R + 0.3, () => {
      for (let i = 0; i < 3; i++) {
        const d = i * 0.08, k = K(this.t, d, d + 0.42 + i * 0.05);
        if (k <= 0 || k >= 1) continue;
        const R = this.R * R2PX * easeOut(k), z = 30 * Math.pow(1 - k, 2), a = Math.pow(1 - k, 1.1) * Math.min(1, k * 10) * (1 - i * 0.25), y = gy - z;
        ctx.lineCap = 'round';
        for (const [op, col, lw, al, dy] of [['source-over', C.ink, 4.5 * (1 - k) + 2, 0.4, 1.5], ['lighter', deep(C.col, 0.2), 7 * (1 - k) + 2, 0.55 * fxK(), 0], ['lighter', C.col, 3 * (1 - k) + 1, 0.6, 0], ['lighter', C.hot, 1.4 * (1 - k) + 0.5, 0.9, 0]]) {
          ctx.globalCompositeOperation = op; ctx.strokeStyle = col; ctx.lineWidth = lw;
          for (let j = 0; j < 20; j++) { // broken arcs, each bulging out of round (the air warping)
            const q0 = (j / 20) * TAU + i * 0.4, g = clamp(0.75 + 0.7 * noise1(j * 0.9 + i * 7, 3 + this.t * 2), 0, 1), rr = Math.max(1, R + 4 * noise1(j * 1.3 + i * 3.1, 8) * Math.min(1, R / 20));
            if (g < 0.15) continue;
            ctx.globalAlpha = Math.min(1, al * a * g); ctx.beginPath(); ctx.ellipse(x, y + dy, rr, rr * ISO, 0, q0, q0 + (TAU / 20) * 0.82); ctx.stroke();
          }
        }
      }
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
class FearRipple { // rings contracting round a foe's body, shivering
  constructor(c, C) { Object.assign(this, { c, C, t: 0 }); }
  update(dt) { this.t += dt; return this.t < 0.6 && !this.c.dead; }
  draw(ctx, part) {
    if (part === 'floor') return;
    const front = part === 'front', k = this.t / 0.6, c = this.c, [x, gy] = P(c.x, c.y), C = this.C, j = (1 - k) * 1.6;
    for (let i = 0; i < 2; i++) {
      const kk = (k + i * 0.35) % 1, r = 22 * (1 - kk) + 6, a = Math.sin(PI * kk) * (1 - k * 0.6), y = gy - 26 + rand(-j, j);
      ctx.lineCap = 'round';
      for (const [op, col, lw, al] of [['source-over', C.ink, 2.6, 0.3], ['lighter', C.col, 1.2, 0.7]]) {
        ctx.globalCompositeOperation = op; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.globalAlpha = al * a;
        ctx.beginPath(); ctx.ellipse(x + rand(-j, j), y, r * 0.75, r * 0.5, 0, front ? 0 : PI, front ? PI : TAU); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// the wind's cast: three streamlines and their ribbons sweep up round him one after another, feet to over the head,
// leaves and dust carried up on them, a kick of dust off the floor round his feet
class Swirl {
  constructor(p, fx) {
    const A = airOf(fx, p), k = A.n + 1;
    Object.assign(this, { p, A, t: 0, g: Array.from({ length: k }, (_, j) => ({ ...helix(j, k, 21, A), d: j * (0.3 / k) + rand(0, 0.03), dur: rand(1.15, 1.3) })) });
    const n = fxN(A.feather ? 10 : A.drop ? 7 : 4);
    for (let i = 0; i < n; i++) { const g = this.g[i % k]; rider(p, g, rand(0, 0.15), 1.05, 0, A, !A.feather && i % 2 === 1); }
    for (let i = 0; i < fxN(8); i++) { // dust kicked off the floor, outward and round
      const q = rand(TAU), sp = rand(0.6, 1.3);
      spawn({ type: 'puff', x: p.x + Math.cos(q) * 0.25, y: p.y + Math.sin(q) * 0.25, z: 1, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, drag: 2.6, vz: rand(4, 10), life: rand(0.5, 0.8), size: rand(2, 3), size1: rand(6, 9), v: randi(0, 3), rot: rand(TAU), ramp: A === AIRD ? INKP : DUST, alpha: 0.22 });
    }
  }
  update(dt) { this.t += dt; if (this.t < 0.6) light(this.p.x, this.p.y, 1.6, 0.3, 60, this.A.line); return this.t < 1.65; }
  draw(ctx, part) {
    if (part === 'floor') return;
    const [px, gy] = P(this.p.x, this.p.y), t = this.t, front = part === 'front';
    for (const g of this.g) {
      const k = K(t, g.d, g.d + g.dur);
      if (k <= 0 || k >= 1) continue;
      const u1 = -0.05 + 1.62 * easeOut(k), a = Math.min(1, k * 8) * (1 - K(k, 0.85, 1)), tt = t - g.d;
      streamline(ctx, px, gy, g, tt, u1, 0.6, a, front, this.A.wMax * 1.45, this.A, true, true);
      streamline(ctx, px, gy, ribbonOf(g), tt, u1 - 0.08, this.A.ribL + 0.06, 0.6 * a, front, this.A.rib * 1.3, this.A, this.A.drop);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// a smoke bomb: a flash and a crack at the centre, then one cloud rolling out to the zone's edge. Lumps of 0.6-1.6x
// size gather round a few clumps (a dome, taller in the middle), drift up and spread so they run together; all the
// lumps' undersides go down first in a dark violet-grey, then the lit bodies over them, so the dark shows only under
// the cloud as a whole; the edges boil (each lump breathes on its own noise) and a few wisps curl off the rim
class FlashPop {
  constructor(x, y, r) { Object.assign(this, { x, y, r, t: 0, add: false }); light(x, y, 3, 1.6, 20, '#ffd8a0'); }
  update(dt) { this.t += dt; return this.t < 0.6; }
  draw(ctx) {
    const [x, y] = P(this.x, this.y), t = this.t;
    if (t < 0.12) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y - 8, 34 * (1 - t / 0.12) + 10, '#ff9a40', 0.5 * (1 - t / 0.12)); }
    const k = K(t, 0, 0.35), R = this.r * R2PX * easeOut3(k);
    if (k < 1) onFloor(ctx, this.x, this.y, this.r + 0.2, () => { groove(ctx, x, y, R, '#0a0a0c', 0.4 * (1 - k), 3); ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#9a948c'; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.55 * (1 - k); ellipse(ctx, x, y, R); ctx.stroke(); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  drawCore(ctx) { if (this.t < 0.05) { const [x, y] = P(this.x, this.y); ctx.globalCompositeOperation = 'lighter'; hot(ctx, x, y - 8, 9, '#fff4e0', 1 - this.t / 0.05); ctx.globalAlpha = 1; } }
}
// cool grey-violet (under the torches' warm light it still reads as smoke); the whole cloud is painted into one scratch
// canvas and laid down at SMK.a, so it is evenly see-through: foes inside stay faint silhouettes
const SMK = { under: '#141626', body: ['#8e94aa', '#7a8096', '#686c84', '#565a72'], cap: '#b6bed0', floor: '#05060c', skirt: '#6c7288', wisp: '#848aa0', a: 0.66 };
let SCR = null;
function scratch(w, h) {
  if (!SCR) SCR = document.createElement('canvas');
  if (SCR.width < w || SCR.height < h) { SCR.width = Math.max(SCR.width, w); SCR.height = Math.max(SCR.height, h); }
  return SCR;
}
class SmokeCloud {
  constructor(x, y, r, n, bang, who) {
    Object.assign(this, { x, y, r, who, t: 0, add: false, b: [], o: [], sk: [], tw: [] });
    const m = G.world && G.world.map, base = clamp(r * R2PX * 0.24, 9, 26), dome = clamp(r * R2PX * 0.32, 6, 34), fl = (tx, ty) => !m || m.isFloor(tx, ty);
    Object.assign(this, { base, dome });
    const cl = Array.from({ length: randi(4, 6) }, () => { const q = rand(TAU), d = r * Math.sqrt(rand(0.05, 1)) * 0.6; return [x + Math.cos(q) * d, y + Math.sin(q) * d]; });
    for (let i = 0, tries = 0; i < n && tries < n * 3; tries++) {
      let tx, ty, rim = i >= n * 0.72;
      if (rim) { const q = (i / n) * TAU * 3.7 + rand(-0.3, 0.3), d = r * rand(0.66, 0.82); tx = x + Math.cos(q) * d; ty = y + Math.sin(q) * d; } // the edge: the zone's
      else if (i % 3) { const c = cl[i % cl.length], q = rand(TAU), d = r * rand(0, 0.3); tx = c[0] + Math.cos(q) * d; ty = c[1] + Math.sin(q) * d; }
      else { const q = rand(TAU), d = r * Math.sqrt(rand(0, 1)) * 0.7; tx = x + Math.cos(q) * d; ty = y + Math.sin(q) * d; }
      for (let j = 0; j < 3 && !fl(tx, ty); j++) { tx = x + (tx - x) * 0.55; ty = y + (ty - y) * 0.55; } // by a wall: pulled in, so the floor side fills up
      if (!fl(tx, ty)) continue;
      const d = Math.hypot(tx - x, ty - y) / r, sc = rim ? rand(0.6, 1) : rand(0.6, 1.5) * (1.1 - 0.3 * d);
      this.b.push({ x0: tx, y0: ty, ux: d > 0.01 ? (tx - x) / (d * r) : 0, uy: d > 0.01 ? (ty - y) / (d * r) : 0, s: base * sc, z0: dome * Math.max(0, 1 - d * d) * rand(0.6, 1) + rand(0, 3),
        rim, fy: rim ? rand(0.62, 0.74) : rand(0.78, 0.9), vz: rand(2, 5.5), out: rim ? rand(0.02, 0.05) : rand(0.04, 0.1), del: bang ? d * 0.1 + rand(0, 0.05) : rand(0, 0.12), life: rand(2.2, 3.1), v: randi(0, 4), rot: rand(TAU), vr: rand(-0.3, 0.3), seed: rand(9), sx: 0, sy: 0, ss: 0, al: 0 });
      i++;
    }
    // the skirt: flat sheets hugging the floor, spreading out to the zone's edge (clipped to the floor)
    for (let i = 0, N = fxN(bang ? 12 : 5); i < N; i++) {
      const q = (i / N) * TAU + rand(-0.4, 0.4), d = r * (i < N * 0.6 ? rand(0.5, 0.86) : rand(0, 0.45));
      this.sk.push({ q, d, s: base * rand(1.4, 2), del: bang ? 0.04 + rand(0, 0.1) : rand(0, 0.1), life: rand(2.5, 3.3), v: randi(0, 4), rot: rand(TAU), seed: rand(9) });
    }
    // tendrils curling off the rim: a chain of stretched wisps along a bending path, the tail letting go last
    for (let i = 0, N = fxN(bang ? 8 : 3), tries = 0; this.tw.length < N && tries < N * 2; i++, tries++) {
      const q = (i / N) * TAU + rand(-0.25, 0.25), d0 = r * rand(0.6, 0.78), sx = x + Math.cos(q) * d0, sy = y + Math.sin(q) * d0, sg = Math.random() < 0.5 ? -1 : 1;
      let len = r * rand(0.3, 0.46);
      const bend = rand(0.9, 1.7), end = (L) => [sx + Math.cos(q + sg * bend * 0.5) * L, sy + Math.sin(q + sg * bend * 0.5) * L];
      if (!fl(sx, sy)) continue;
      if (!fl(...end(len))) { len *= 0.5; if (!fl(...end(len))) continue; }
      this.tw.push({ q, sx, sy, sg, len, bend, z0: rand(3, 16), rise: rand(6, 16), w: base * rand(0.34, 0.46), del: (bang ? 0.22 : 0.08) + rand(0, 0.55), life: rand(1.5, 2.3), v: randi(0, 4) });
    }
    this.dur = Math.max(0.5, ...this.b.map((o) => o.del + o.life), ...this.sk.map((o) => o.del + o.life), ...this.tw.map((o) => o.del + o.life));
    const curly = (seed) => (pp, dt) => { const [cx, cy] = curl(pp.x * 0.8 + seed, pp.y * 0.8 + pp.life * 0.15, 0.4); pp.vx += cx * 0.5 * dt; pp.vy += cy * 0.5 * dt; return true; };
    for (let i = 0; i < fxN(bang ? 6 : 2); i++) { // a few loose wisps drifting off, late
      const q = rand(TAU), d = r * rand(0.6, 0.85), tx = x + Math.cos(q) * d, ty = y + Math.sin(q) * d;
      if (fl(tx, ty)) this.o.push([rand(0.6, 1.6), () => spawn({ type: 'puff', x: tx, y: ty, z: rand(4, 14), vx: Math.cos(q) * 0.15, vy: Math.sin(q) * 0.15, vz: rand(6, 12), life: rand(1.4, 2), size: base * 0.3, size1: base * rand(0.7, 1), v: randi(0, 4), rot: rand(TAU), vr: rand(-0.8, 0.8), ramp: SMK.body.slice(1), alpha: 0.22, sq: 0.7, upd: curly(rand(9)) })]);
    }
  }
  update(dt) {
    this.t += dt;
    for (const o of this.b) o.rot += o.vr * dt;
    for (let i = this.o.length - 1; i >= 0; i--) if ((this.o[i][0] -= dt) <= 0) { this.o[i][1](); this.o.splice(i, 1); }
    return this.t < this.dur;
  }
  draw(ctx) {
    const t = this.t, B = this.b, wh = this.who, hx = wh && !wh.dead ? isoX(wh.x, wh.y) : null, hy = hx != null ? isoY(wh.x, wh.y) - 30 : 0;
    let fa = 0;
    for (const o of B) { // where each lump is: rolled out from the centre, then drifting up and out, breathing
      const tt = t - o.del;
      if (tt <= 0) { o.al = 0; continue; }
      const k = easeOut3(K(tt, 0, 0.4)), sp = o.out * tt, wx = this.x + (o.x0 - this.x) * k + o.ux * sp, wy = this.y + (o.y0 - this.y) * k + o.uy * sp;
      o.sx = isoX(wx, wy); o.sy = isoY(wx, wy) - (o.z0 * (0.35 + 0.65 * k) + o.vz * tt);
      o.ss = o.s * (0.55 + 0.45 * k) * (1 + 0.24 * tt) * (1 + 0.09 * noise1(tt * 1.4 + o.seed, 3));
      o.al = K(tt, 0, 0.08) * (1 - Math.pow(K(tt, o.life * 0.45, o.life), 1.3)) * (o.rim ? 0.7 + 0.3 * noise1(tt * 1.1 + o.seed, 5) : 1); // the edge frays
      if (hx != null) { const d = Math.hypot(o.sx - hx, (o.sy - hy) * 0.8); if (d < o.ss + 16) o.al *= 0.45 + 0.55 * K(d, 0, o.ss + 16); } // thinner over the caster: he stays visible
      fa = Math.max(fa, o.al);
    }
    B.sort((a, b) => a.sy - b.sy);
    const [cx, cy] = P(this.x, this.y), Rp = this.r * R2PX, base = this.base;
    ctx.globalCompositeOperation = 'source-over';
    if (fa > 0.01) onFloor(ctx, this.x, this.y, this.r + 0.2, () => { ctx.globalAlpha = 0.36 * fa; ctx.drawImage(glowSprite(SMK.floor), cx - Rp * 1.1, cy - Rp * ISO * 1.1, Rp * 2.2, Rp * ISO * 2.2); }); // its shade on the floor
    // the scratch canvas: this cloud's box at the screen's resolution
    const tf = ctx.getTransform(), sc = clamp(Math.hypot(tf.a, tf.b), 0.5, 3), ex = Rp * 1.5 + base * 2.2;
    const bx = cx - ex, by = cy - Rp * ISO * 1.5 - this.dome - base * 2.5 - 34, bw = ex * 2, bh = cy + Rp * ISO * 1.5 + base - by;
    const W = Math.min(1600, Math.ceil(bw * sc) + 2), H = Math.min(1200, Math.ceil(bh * sc) + 2), cv = scratch(W, H), g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W, H);
    const put = (img, X, Y, ang, sxx, syy, fy, a) => { // img centred at (X, Y) world px: rotated by ang, scaled (sxx, syy), then squashed by fy on screen
      if (a <= 0.01) return;
      const c = Math.cos(ang), s = Math.sin(ang);
      g.globalAlpha = Math.min(1, a); g.setTransform(sc * c * sxx, sc * fy * s * sxx, -sc * s * syy, sc * fy * c * syy, sc * (X - bx), sc * (Y - by));
      g.drawImage(img, -1, -1, 2, 2);
    };
    const fp = floorPath(this.x, this.y, this.r + 0.25);
    if (fp) { g.save(); g.setTransform(sc, 0, 0, sc, -sc * bx, -sc * by); g.clip(fp); }
    for (const o of this.sk) { // the skirt
      const tt = t - o.del;
      if (tt <= 0) continue;
      const k = easeOut3(K(tt, 0, 0.6)), d = o.d * k + 0.05 * tt, wx = this.x + Math.cos(o.q) * d, wy = this.y + Math.sin(o.q) * d, S = o.s * (0.6 + 0.4 * k) * (1 + 0.12 * tt);
      const a = K(tt, 0, 0.15) * (1 - Math.pow(K(tt, o.life * 0.5, o.life), 1.2)) * (0.8 + 0.2 * noise1(tt + o.seed, 4));
      put(puffSprite(SMK.skirt, o.v), isoX(wx, wy), isoY(wx, wy) - 1, o.rot + 0.1 * tt, S, S, 0.36, 0.62 * a);
    }
    if (fp) g.restore();
    for (const o of B) put(puffSprite(SMK.under, o.v), o.sx + 0.06 * o.ss, o.sy + 0.42 * o.ss, o.rot, o.ss * 1.08, o.ss * 1.08, o.fy, 0.72 * o.al); // the undersides: one dark base
    for (const o of B) { const tt = t - o.del, col = SMK.body[Math.min(3, Math.floor(clamp(tt / o.life, 0, 0.99) * 4))]; put(puffSprite(col, o.v), o.sx - 0.02 * o.ss, o.sy - 0.14 * o.ss, o.rot, o.ss * 0.9, o.ss * 0.9, o.fy, 0.5 * o.al); }
    for (let i = 0; i < B.length * 0.45; i++) { const o = B[i]; put(puffSprite(SMK.cap, o.v), o.sx - 0.24 * o.ss, o.sy - 0.4 * o.ss, o.rot, o.ss * 0.48, o.ss * 0.48, o.fy, 0.16 * o.al); } // light on the highest lumps' tops
    for (const w of this.tw) { // the tendrils
      const tt = t - w.del;
      if (tt <= 0 || tt >= w.life) continue;
      const grow = easeOut(K(tt, 0, 0.7)), tail = 0.85 * K(tt, w.life * 0.4, w.life), a = K(tt, 0, 0.2) * (1 - K(tt, w.life * 0.6, w.life)), cu = 1 + 0.35 * tt;
      const at = (s) => { const L = w.len * s * (1 + 0.08 * tt), qq = w.q + w.sg * w.bend * 0.5 * s * cu, X = w.sx + Math.cos(qq) * L, Y = w.sy + Math.sin(qq) * L; return [isoX(X, Y), isoY(X, Y) - w.z0 - w.rise * s - 5 * tt]; };
      for (let j = 0; j < 9; j++) {
        const s = tail * grow + (grow - tail * grow) * (j / 8), [X, Y] = at(s), [X2, Y2] = at(s + 0.05), ang = Math.atan2(Y2 - Y, X2 - X), S = w.w * (1 - 0.7 * s) * (1 + 0.25 * tt);
        put(puffSprite(SMK.wisp, w.v + j), X, Y, ang, S * 1.5, S * 0.78, 1, 0.38 * a * (1 - 0.55 * s));
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    ctx.globalAlpha = SMK.a; ctx.drawImage(cv, 0, 0, W, H, bx, by, W / sc, H / sc);
    ctx.globalAlpha = 1;
  }
}
function smokeBomb(x, y, r, n = 40, bang = true, who = null) {
  if (bang) {
    addFx(new FlashPop(x, y, r));
    for (let i = 0; i < fxN(10); i++) { const q = rand(TAU), sp = rand(2, 4.5); spawn({ type: 'spark', x, y, z: 6, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(30, 110), g: 320, drag: 1.2, life: rand(0.2, 0.4), size: rand(0.8, 1.2), ramp: ['#ffe0a0', '#ff8a30', '#a03008'], hot: '#fff4d0', add: true }); }
  }
  addFx(new SmokeCloud(x, y, r, fxN(n), bang, who), 'top');
}

// ================================================================ heals
// a shaft of light drops onto him (a hot core for a few frames), then a hero-wide column, the element's colour at the
// floor going to a second one up high, a flare on the floor where it lands, motes and leaves (or drops, bubbles, bones,
// cogs) rising in it; he stands dark against it, lit, not whited out
const HEALS = {
  holy: { col: '#ffd060', top: '#62e8b0', mote: ['#fffbe0', '#ffe48a', '#9ae070'], tok: 'leaf', tc: '#c8e868' },
  phys: { col: '#c8e858', top: '#4ad890', mote: ['#f0ffd8', '#a8f070', '#4aa020'], tok: 'leaf', tc: '#8ee050' },
  blood: { col: '#ff5a4a', top: '#ff7aa8', mote: ['#ffd8d0', '#ff5a5a', '#a01020'], tok: 'drop', tc: '#e82838' },
  acid: { col: '#5ab0ff', top: '#70f0f0', mote: ['#e0f4ff', '#6ab8ff', '#1a48c0'], tok: 'bubble', tc: '#a8dcff' },
  shadow: { col: '#5af0c0', top: '#a8b8ff', mote: ['#e8fff6', '#7affd0', '#1a8a6a'], tok: 'bone', tc: '#e6dcc2' },
  gunner: { col: '#ffb840', top: '#a8f070', mote: ['#ffffff', '#ffd070', '#ff8a20'], tok: 'cog', tc: '#ffd070' },
};
for (const k in HEALS) { const H = HEALS[k]; H.hot = mixHex(H.col, '#ffffff', 0.65); H.ink = mixHex(H.col, '#000000', 0.88); H.veil = k === 'holy' || k === 'phys' ? '#b8ffd0' : mixHex(H.top, '#ffffff', 0.25); } // (veil: the column over his body)
// an even column (a soft top, soft sides): the heal's upper colour over the shaft's bright foot
const beamSprite = colourSprites(24, 64, (x, r, g, b) => {
  for (let i = 0; i < 64; i++) {
    const side = Math.pow(Math.sin((PI * (i + 0.5)) / 64), 1.1), gr = x.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, `rgba(${r},${g},${b},0)`); gr.addColorStop(0.3, `rgba(${r},${g},${b},${0.75 * side})`); gr.addColorStop(1, `rgba(${r},${g},${b},${0.9 * side})`);
    x.fillStyle = gr; x.fillRect(i, 0, 1, 64);
  }
});
function beam(ctx, x, y, w, h, col, a) { if (a <= 0.01) return; ctx.globalAlpha = Math.min(1, a * fxK()); ctx.drawImage(beamSprite(col), x - w / 2, y - h, w, h); }
const HD = 0.07, HEAD = 78; // the drop: four frames; his head, px over his feet
class HealColumn {
  constructor(p, H) {
    Object.assign(this, { p, H, t: 0, dur: 1.25, q0: rand(TAU), hit: false, rose: 0 });
    light(p.x, p.y, 1.6, 0.6, 140, H.col);
  }
  update(dt) { // the column lights what it stands in, high up too (the dark would swallow it above his head)
    this.t += dt;
    const p = this.p, H = this.H, t = this.t;
    if (!this.hit && t >= HD) { // the shaft lands: a flare, a ring of light out along the floor, a burst of motes
      this.hit = true;
      light(p.x, p.y, 3, 0.8, 30, H.col);
      spawn({ type: 'pop', x: p.x, y: p.y, z: 0, life: 0.4, size: 4, size1: 30, ramp: [H.col, deep(H.col, 0.3)], alpha: 0.5, w: 2 });
      if (H.tok === 'cog') for (let i = 0; i < fxN(8); i++) { const q = rand(TAU), sp = rand(1, 2.4); spawn({ type: 'spark', x: p.x, y: p.y, z: 26, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(20, 80), g: 300, drag: 1, life: rand(0.25, 0.45), size: 1, ramp: ['#ffe0a0', '#ff8a30'], hot: '#fff4d0', add: true }); }
      for (let i = 0; i < fxN(12); i++) { const q = rand(TAU), sp = rand(0.8, 2); spawn({ type: 'ember', x: p.x + Math.cos(q) * 0.15, y: p.y + Math.sin(q) * 0.15, z: 2, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(30, 70), drag: 2.2, life: rand(0.5, 0.8), size: rand(0.7, 1.1), ramp: H.mote, add: true, seed: q }); }
    }
    if (t < 0.9) { const f = 1 - t / 0.9; light(p.x, p.y, 2.2, 0.45 * f, 34, H.col); light(p.x, p.y, 1.7, 0.6 * f, 120, H.top); }
    if (this.hit && t < 0.75) for (let want = Math.floor(K(t, HD, 0.75) * fxN(34)); this.rose < want; this.rose++) { // motes rising in the column
      const q = rand(TAU), d = Math.sqrt(Math.random()) * 0.32, leaf = H.tok === 'leaf' && this.rose % 5 === 0;
      if (leaf) spawn({ type: 'flake', x: p.x + Math.cos(q) * 0.4, y: p.y + Math.sin(q) * 0.4, z: rand(2, 12), vz: rand(30, 50), drag: 0.5, life: rand(0.8, 1.1), size: rand(1.4, 1.9), long: 2, rot: rand(TAU), vr: rand(-6, 6), ramp: [H.tc, '#5a9a28'], alpha: 0.95, q, rr: 0.4,
        upd: (pp, dd) => { pp.q += 3.5 * dd; pp.rr = Math.max(0.1, pp.rr - 0.25 * dd); pp.x = p.x + Math.cos(pp.q) * pp.rr; pp.y = p.y + Math.sin(pp.q) * pp.rr; return true; } });
      else spawn({ type: 'ember', x: p.x + Math.cos(q) * d, y: p.y + Math.sin(q) * d, z: rand(0, 30), vz: rand(40, 90), drag: 0.4, life: rand(0.6, 1), size: rand(0.7, 1.2), ramp: H.mote, add: true, seed: q });
    }
    return t < this.dur;
  }
  draw(ctx, part) {
    const t = this.t, H = this.H, [px, gy] = P(this.p.x, this.p.y), front = part === 'front';
    const body = K(t, HD - 0.01, HD + 0.04) * (1 - easeOut(K(t, 0.42, 1.1))), fl = K(t, HD - 0.01, HD) * (1 - K(t, HD, HD + 0.3)), drop = K(t, 0, HD), core = t < HD + 0.05 ? 1 : 1 - K(t, HD + 0.05, 0.5);
    if (part === 'floor') {
      onFloor(ctx, this.p.x, this.p.y, 1.2, () => {
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = H.ink; ctx.globalAlpha = 0.3 * body; ellipse(ctx, px, gy, 26); ctx.fill(); // a dark underlay: it reads on a bright floor
        ctx.globalCompositeOperation = 'lighter';
        floorGlow(ctx, px, gy, 40 + 26 * fl, deep(H.col, 0.25), 0.45 * body + 0.5 * fl);
        const kr = K(t, HD, HD + 0.45);
        if (kr > 0 && kr < 1) { const r = 12 + 40 * easeOut3(kr), a = Math.pow(1 - kr, 1.3); groove(ctx, px, gy, r, H.ink, 0.35 * a, 2.5); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(H.col, 0.2); ctx.lineWidth = 3; ctx.globalAlpha = 0.5 * a * fxK(); ellipse(ctx, px, gy, r); ctx.stroke(); ctx.strokeStyle = H.col; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.85 * a; ellipse(ctx, px, gy, r); ctx.stroke(); }
      });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      return;
    }
    ctx.globalCompositeOperation = 'lighter';
    if (drop < 1) { // the shaft dropping onto him: its head races down, a hot core in it
      const top = gy - 250, head = top + (gy - top) * drop * drop, len = head - top;
      if (!front) beam(ctx, px, head, 30, len, H.top, 0.85);
      else { // its white core only above his head (never over his body), a hot flash at his feet as it lands
        const hy = Math.min(head, gy - HEAD), cl = hy - top;
        if (cl > 2) streak(ctx, px, top + cl / 2, cl, 1.6, H.hot, 0.95, PI / 2);
        if (head < gy - HEAD) glow(ctx, px, head, 16, H.col, 0.7); else if (drop > 0.8) { floorGlow(ctx, px, gy, 30, H.col, 0.6); hot(ctx, px, gy - 1, 4, H.hot, 0.9); }
      }
    } else if (!front) { // behind him: the column, the upper colour over the bright foot of the floor colour
      beam(ctx, px, gy + 3, 40, 240, H.top, 0.8 * body);
      shaft(ctx, px, gy + 3, 46, 160, H.col, 0.72 * body);
      shaft(ctx, px, gy + 2, 14, 210, H.hot, 0.25 * body);
    } else { // over him, a little: lit, not hidden; a fine hot core for the first beats
      beam(ctx, px, gy + 2, 32, 240, H.veil, 0.32 * body); // a single tinted veil over his body (<= 0.3): lit, never whited out
      if (core > 0.01) streak(ctx, px, gy - HEAD - 85, 170, 1.6 * core + 0.6, H.hot, 0.75 * core * body, PI / 2); // the white core: above his head only
      if (fl > 0.01) { floorGlow(ctx, px, gy, 30, H.col, 0.4 * fl); hot(ctx, px, gy - 1, 3.5, H.hot, 0.85 * fl); } // white at his feet
    }
    if (H.tok !== 'leaf') { // the element's tokens spiralling up round him (a few)
      const n = 6;
      for (let i = 0; i < n; i++) {
        const d = HD + (i % 3) * 0.06, k = K(t, d, d + 0.9), q = this.q0 + (i * TAU) / n + k * 3.2, sn = Math.sin(q);
        if (k <= 0 || k >= 1 || (sn > 0) !== front) continue;
        const r = 24 - 10 * k, x = px + Math.cos(q) * r, y = gy + sn * r * ISO - (6 + 70 * easeOut(k)), al = Math.sin(PI * Math.min(1, k * 1.2)) * (front ? 0.9 : 0.6);
        token(ctx, H.tok, x, y, H.tc, al, q + t * 3);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
function token(ctx, tok, x, y, col, a, rot) {
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, 7, col, 0.35 * a);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  switch (tok) {
    case 'cross': ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#3a2808'; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 * a; plus(ctx, x, y + 0.6, 3.2); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.globalAlpha = a; plus(ctx, x, y, 3.2); break;
    case 'leaf': {
      const c = Math.cos(rot), s = Math.sin(rot) * 0.5;
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#2a6a10'; ctx.globalAlpha = 0.9 * a; ctx.beginPath(); ctx.moveTo(x - c * 4, y - s * 4); ctx.quadraticCurveTo(x - s * 4, y + c * 2.4, x + c * 4, y + s * 4); ctx.quadraticCurveTo(x + s * 4, y - c * 2.4, x - c * 4, y - s * 4); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.9 * a; ctx.beginPath(); ctx.moveTo(x - c * 3.6, y - s * 3.6); ctx.lineTo(x + c * 3.6, y + s * 3.6); ctx.stroke();
      break;
    }
    case 'drop': ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#5a0008'; ctx.globalAlpha = 0.8 * a; ctx.beginPath(); ctx.moveTo(x, y - 4.2); ctx.quadraticCurveTo(x + 3, y, x, y + 2.4); ctx.quadraticCurveTo(x - 3, y, x, y - 4.2); ctx.fill(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = col; ctx.globalAlpha = 0.8 * a; ctx.beginPath(); ctx.arc(x - 0.6, y, 1.3, 0, TAU); ctx.fill(); break;
    case 'bubble': ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = 0.85 * a; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.stroke(); hot(ctx, x - 0.9, y - 0.9, 1.1, '#ffffff', 0.8 * a); break;
    case 'bone': bone(ctx, x, y, 3.2, rot, a, null); break;
    default: { // a little cog
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#2a1a04'; ctx.lineWidth = 3.2; ctx.globalAlpha = 0.5 * a; ctx.beginPath(); ctx.arc(x, y + 0.6, 2.4, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU);
      for (let i = 0; i < 6; i++) { const q = rot + (i * TAU) / 6; ctx.moveTo(x + Math.cos(q) * 2.4, y + Math.sin(q) * 2.4); ctx.lineTo(x + Math.cos(q) * 3.8, y + Math.sin(q) * 3.8); }
      ctx.stroke();
    }
  }
}
function plus(ctx, x, y, s) { ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s * 1.2); ctx.lineTo(x, y + s * 1.2); ctx.stroke(); }

// ================================================================ summon arrivals (one per kind of summon)
const ARRIVE = {
  skeleton: 'bone', ghoul: 'bone', revive: 'bone', wraith: 'bone', abomination: 'bone', blade: 'bone',
  totem: 'earth', ancient: 'earth', golem: 'earth', scarecrow: 'earth', cauldron: 'earth', hive: 'earth', bear: 'earth',
  slime: 'goo', grub: 'goo', dragon: 'flame', hydra: 'flame', lantern: 'flame',
  knight: 'banner', banner: 'banner', guardian: 'banner', tesla: 'tech', turret: 'tech', drone: 'tech', mech: 'tech', drum: 'tech',
  bird: 'feather', clone: 'mirror',
};
const arrivePal = (kind, el, src) => (kind === 'bone' && (el === 'phys' || el === 'shadow') ? SOUL : kind === 'tech' && el === 'phys' ? TECH : kind === 'earth' && el === 'phys' ? EARTH : palOf(el, src));
class Arrival {
  constructor(kind, x, y, R, el, C, n, src) {
    Object.assign(this, { kind, x, y, R, el, C, n, w: src && src.world, t: 0, dur: { bone: 1.15, earth: 1.2, goo: 1.1, flame: 1, banner: 1, tech: 0.9, feather: 1, mirror: 0.8 }[kind] || 0.9, spawned: 0, cr: null, drops: null });
    light(x, y, R + 1.5, 1, 30, C.col);
    const N = (m) => fxN(m + Math.min(6, n) * 2);
    if (kind === 'bone') {
      for (let i = 0; i < N(8); i++) { const q = rand(TAU), sp = rand(0.3, 1.1); spawn({ type: 'flake', x: x + rand(-0.25, 0.25), y: y + rand(-0.25, 0.25), z: 2, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(70, 140), g: 320, life: rand(0.5, 0.8), size: rand(1.3, 2), long: 2.4, rot: rand(TAU), vr: rand(-12, 12), ramp: BONE, alpha: 1 }); }
      for (let i = 0; i < fxN(6); i++) { const q = rand(TAU), d = rand(0, R * 0.6); spawn({ type: 'puff', x: x + Math.cos(q) * d, y: y + Math.sin(q) * d, z: 2, vz: rand(4, 10), life: rand(0.8, 1.2), size: rand(4, 6), size1: rand(10, 15), v: randi(0, 3), rot: rand(TAU), ramp: INKP, alpha: 0.35 }); }
    } else if (kind === 'earth') {
      this.cr = [];
      for (let i = 0; i < 7; i++) { const q = (i / 7) * TAU + rand(-0.3, 0.3), L = R * R2PX * rand(0.65, 1.05); this.cr.push(jagPts(0, 0, Math.cos(q) * L, Math.sin(q) * L * ISO, 0.28, 5)); }
      for (let i = 0; i < N(8); i++) { const q = rand(TAU), sp = rand(0.4, 1.4); spawn({ type: 'flake', x, y, z: 2, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(80, 160), g: 360, life: rand(0.5, 0.9), size: rand(1.5, 2.4), long: 1.2, rot: rand(TAU), vr: rand(-10, 10), ramp: ['#8a7a60', '#5a4a38', '#3a2e22'], alpha: 1 }); }
      for (let i = 0; i < fxN(8); i++) { const q = rand(TAU), sp = rand(0.6, 1.4); spawn({ type: 'puff', x, y, z: 2, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, drag: 2.2, vz: rand(4, 12), life: rand(0.8, 1.3), size: rand(4, 6), size1: rand(11, 16), v: randi(0, 3), rot: rand(TAU), ramp: DUST, alpha: 0.32 }); }
      addDecal(x, y, 'rgba(12,9,6,0.5)', 0.7, 'scorch', 0.5);
    } else if (kind === 'goo') {
      this.drops = [];
      for (let i = 0; i < fxN(16); i++) { const q = rand(TAU), sp = i < 5 ? rand(0.2, 0.5) : rand(0.8, 2.2); this.drops.push({ x, y, z: 4, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: i < 5 ? rand(120, 170) : rand(50, 110), s: rand(1.6, 3.2), lt: -1 }); }
      for (let i = 0; i < 3; i++) spawn({ type: 'pop', x, y, z: 0, life: 0.4 + i * 0.12, size: 3, size1: R * R2PX * (0.6 + i * 0.25), ramp: [C.hot, C.col], alpha: 0.75, w: 2 });
    } else if (kind === 'flame') {
      addDecal(x, y, 'rgba(14,8,4,0.55)', 0.8, 'scorch', 0.6);
    } else if (kind === 'tech') { // electric ones are struck down by a bolt, the rest dropped in: sparks, a scorch either way
      this.elec = el === 'light' || el === 'arcane';
      this.dur = this.elec ? 0.8 : 0.9; this.land = this.elec ? 0 : 0.09;
      if (this.elec) { light(x, y, R + 3, 1.8, 60, C.col); light(x, y, 2, 1.4, 160, C.col); this.burst(); }
      addDecal(x, y, 'rgba(10,8,10,0.55)', 0.65, 'scorch', 0.55);
    } else if (kind === 'feather') {
      const dark = el === 'shadow';
      for (let i = 0; i < N(10); i++) { const q = rand(TAU), sp = rand(0.6, 1.8); spawn({ type: 'flake', x, y, z: rand(6, 26), vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(30, 80), g: 50, drag: 1.6, life: rand(0.9, 1.4), size: rand(1.6, 2.4), long: 3.2, rot: rand(TAU), vr: rand(-7, 7), ramp: dark ? ['#2a2234', '#141018', '#0a080c'] : ['#fff8e0', '#e8d8b0', '#a89470'], alpha: 0.95 }); }
    }
    if (kind !== 'goo' && kind !== 'tech') for (let i = 0; i < fxN(kind === 'bone' ? 14 : 8); i++) { const q = rand(TAU), d = rand(0, R * 0.7); spawn({ type: 'ember', x: x + Math.cos(q) * d, y: y + Math.sin(q) * d, z: 2, vz: rand(28, 60), drag: 1.2, life: rand(0.7, 1.2), size: rand(0.8, 1.3), ramp: C.mote, add: true, seed: q }); }
  }
  burst() { // sparks and grit thrown off where it lands
    const { x, y, C } = this;
    for (let i = 0; i < fxN(14); i++) { const q = rand(TAU), sp = rand(1, 3.2); spawn({ type: 'spark', x, y, z: rand(2, 10), vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, vz: rand(40, 130), g: 300, drag: 1, life: rand(0.2, 0.5), size: rand(0.8, 1.3), ramp: this.elec ? [C.hot, C.col, C.deep] : ['#fff0c8', '#ffb040', '#a04000'], hot: '#ffffff', add: true }); }
    for (let i = 0; i < fxN(6); i++) { const q = rand(TAU), sp = rand(0.6, 1.3); spawn({ type: 'puff', x, y, z: 1, vx: Math.cos(q) * sp, vy: Math.sin(q) * sp, drag: 2.6, vz: rand(2, 7), life: rand(0.5, 0.9), size: rand(3, 4), size1: rand(9, 13), v: randi(0, 3), rot: rand(TAU), ramp: this.elec ? INKP : DUST, alpha: 0.3 }); }
  }
  update(dt) {
    this.t += dt;
    const { x, y, t, C } = this;
    if (this.land && t >= this.land && !this.landed) { this.landed = true; light(x, y, this.R + 2, 1.2, 30, C.col); this.burst(); }
    if (this.elec && t < 0.22) light(x, y, this.R + 2, t < 0.06 || (t > 0.1 && t < 0.15) ? 1.6 : 0.6, 60, C.col);
    if (this.kind === 'flame' && t < 0.45) { // tongues swirling up round the spot
      for (let want = Math.floor((t / 0.45) * fxN(24)); this.spawned < want; this.spawned++) {
        const q0 = rand(TAU), r0 = this.R * rand(0.5, 0.85);
        spawn({ type: 'tongue', x: x + Math.cos(q0) * r0, y: y + Math.sin(q0) * r0, z: 0, vz: rand(30, 60), life: rand(0.45, 0.65), size: rand(2.4, 3.6), ramp: ['#fff0b0', '#ffb030', '#f05a08', '#7a1a04'], v: randi(0, 2), alpha: 0.75, add: true, seed: q0, q: q0, rr: r0,
          upd: (p, d) => { p.q += 6.5 * d; p.rr = Math.max(0.05, p.rr - 0.7 * d); p.x = x + Math.cos(p.q) * p.rr; p.y = y + Math.sin(p.q) * p.rr; return true; } });
        if (this.spawned % 2) spawn({ type: 'ember', x: x + Math.cos(q0) * r0, y: y + Math.sin(q0) * r0, z: 4, vz: rand(30, 60), drag: 1, life: rand(0.6, 1), size: rand(0.7, 1.1), ramp: PAL.fire.mote, add: true, seed: q0 });
      }
    }
    if (this.drops) for (const d of this.drops) {
      if (d.lt >= 0) continue;
      d.vz -= 380 * dt; d.z += d.vz * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.z <= 0) { d.z = 0; d.lt = t; const m = this.w && this.w.map; if (m && !m.isFloor(d.x, d.y)) d.lt = -2; } // (none land in a wall)
    }
    if (t < 0.5 && this.kind !== 'goo') { light(x, y, this.R + 1, 0.8 * (1 - t / 0.5), 30, C.col); if (this.kind === 'banner' || this.kind === 'earth') light(x, y, 1.5, 0.8 * (1 - t / 0.5), 110, C.col); }
    return t < this.dur;
  }
  draw(ctx, part) {
    if (part === 'back') return;
    const front = part === 'front', { x: tx, y: ty, t, C, R: Rt } = this, [x, y] = P(tx, ty), R = Rt * R2PX, a = Math.min(1, t * 14) * (1 - K(t, this.dur * 0.55, this.dur));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (this.kind) {
      case 'bone': { // a circle of the dead's souls inscribed in the floor, bones thrown up out of it
        if (front) { const fl = Math.exp(-Math.pow((t - 0.25) / 0.1, 2)); ctx.globalCompositeOperation = 'lighter'; streak(ctx, x, y - 34, 74, 2.4, deep(C.col, 0.2), 0.6 * fl, PI / 2); streak(ctx, x, y - 34, 50, 0.8, C.hot, 0.6 * fl, PI / 2); break; }
        onFloor(ctx, tx, ty, Rt + 0.3, () => {
          ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = C.ink; ctx.globalAlpha = 0.42 * a; ellipse(ctx, x, y, R * 0.92); ctx.fill();
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R * 0.9, deep(C.col, 0.3), 0.3 * a);
          circleGlyph(ctx, x, y, R * 0.85, C, easeOut(K(t, 0, 0.28)), a, t, 6);
        });
        break;
      }
      case 'earth': { // the floor cracks open, light seeping up the seams, a pillar of it rising
        if (front) {
          const hk = easeOut3(K(t, 0.04, 0.28)), pa = 1 - K(t, 0.3, 0.95), h = 140 * hk;
          ctx.globalCompositeOperation = 'lighter'; shaft(ctx, x, y + 2, 26, h, deep(C.col, 0.15), 0.55 * pa); streak(ctx, x, y - h / 2, h, 1, C.hot, 0.5 * pa, PI / 2);
          break;
        }
        const fr = easeOut3(K(t, 0, 0.16)), seam = Math.min(1, t * 8) * (1 - K(t, 0.25, 0.9));
        onFloor(ctx, tx, ty, Rt + 0.3, () => {
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R * 0.8, deep(C.col, 0.3), 0.35 * seam);
          ctx.translate(x, y);
          for (const [op, col, lw, al] of [['source-over', '#0c0806', 2.6, 0.85 * a], ['lighter', deep(C.col, 0.2), 2.2, 0.6 * seam], ['lighter', C.hot, 0.8, 0.9 * seam]]) { ctx.globalCompositeOperation = op; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.globalAlpha = Math.min(1, al); for (const p of this.cr) strokePts(ctx, p, fr); }
          ctx.translate(-x, -y);
        });
        break;
      }
      case 'goo': { // blobs of ooze thrown out on arcs, splatting flat where they land
        const body = mixHex(C.col, '#000000', 0.3), rim = mixHex(C.col, '#000000', 0.75);
        if (!front) onFloor(ctx, tx, ty, Rt + 1, () => { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R, deep(C.col, 0.3), 0.3 * a); });
        for (const d of this.drops) {
          if (d.lt === -2 || (d.lt >= 0) === front) continue;
          const [dx, dy] = P(d.x, d.y, d.z), s = d.s, fa = d.lt >= 0 ? a * (1 - K(t - d.lt, 0.3, 0.7)) : 1;
          if (fa <= 0.01) continue;
          const st = d.lt >= 0 ? 0 : Math.min(0.7, Math.abs(d.vz) / 300);
          ctx.globalCompositeOperation = 'source-over';
          if (d.lt >= 0) { ctx.fillStyle = rim; ctx.globalAlpha = 0.6 * fa; ctx.beginPath(); ctx.ellipse(dx, dy, s * 1.9, s * 0.75, 0, 0, TAU); ctx.fill(); ctx.fillStyle = body; ctx.globalAlpha = 0.75 * fa; ctx.beginPath(); ctx.ellipse(dx, dy - 0.4, s * 1.5, s * 0.55, 0, 0, TAU); ctx.fill(); }
          else { ctx.fillStyle = rim; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(dx, dy, s + 0.8, s * (1 + st) + 0.8, 0, 0, TAU); ctx.fill(); ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(dx, dy, s, s * (1 + st), 0, 0, TAU); ctx.fill(); }
          ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = C.hot; ctx.globalAlpha = 0.75 * fa; ctx.beginPath(); ctx.arc(dx - s * 0.35, dy - s * 0.4, Math.max(0.6, s * 0.35), 0, TAU); ctx.fill();
        }
        break;
      }
      case 'flame': { // a ring of fire on the floor round a heat haze
        if (front) { if (t > 0.08 && t < 0.6) shimmer(ctx, x - 30, y - 90, 60, 90, 1.6, t); break; }
        const k = easeOut3(K(t, 0, 0.35));
        onFloor(ctx, tx, ty, Rt + 0.3, () => { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R * 1.1, deep(C.col, 0.3), 0.4 * a); elemRing(ctx, 'fire', C, x, y, R * k, a, t, 2); });
        break;
      }
      case 'banner': { // a beam of light down onto the spot, a crest flaring in it
        const fl = Math.exp(-Math.pow((t - 0.2) / 0.08, 2)), pa = 1 - K(t, 0.25, 0.85);
        if (front) {
          ctx.globalCompositeOperation = 'lighter'; shaft(ctx, x, y + 2, 26, 220, deep(C.col, 0.15), 0.5 * pa * Math.min(1, t * 8));
          star(ctx, x, y - 38, 24, C.col, 0.7 * fl, 0); star(ctx, x, y - 38, 10, C.hot, 0.8 * fl, PI / 4);
          break;
        }
        onFloor(ctx, tx, ty, Rt + 0.3, () => {
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R, deep(C.col, 0.3), 0.35 * a);
          elemRing(ctx, 'holy', C, x, y, R * easeOut3(K(t, 0.1, 0.4)), a, t, 1.4);
          ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 20; ctx.strokeStyle = C.col; ctx.lineWidth = 1; ctx.globalAlpha = 0.45 * a; ellipse(ctx, x, y, R * 0.7); ctx.stroke(); ctx.setLineDash([]);
        });
        break;
      }
      case 'tech': {
        const kr = K(t, this.land, this.land + 0.32), ra = (1 - kr) * Math.min(1, (t - this.land) * 30);
        if (front) {
          ctx.globalCompositeOperation = 'lighter';
          if (this.elec) { // a forked bolt down onto the spot: a strike, a dim beat, a second strike, a last flicker
            const on = t < 0.06 ? 1 : t < 0.09 ? 0.25 : t < 0.15 ? 0.85 : t < 0.2 ? 0.3 * (1 - K(t, 0.15, 0.2)) : 0;
            if (!this.segs || (t > 0.09 && !this.re)) { this.re = t > 0.09; this.segs = forkBolt(x + rand(-26, 26), y - 230, x, y - 3, 3, 0.24, 0.7); }
            if (on > 0) drawBolt(ctx, this.segs, C.col, on, 3, C.hot, 1, 1.1, C.col);
            if (t < 0.25) { glow(ctx, x, y - 4, 22, deep(C.col, 0.2), 0.55 * (1 - t / 0.25)); hot(ctx, x, y - 3, 3, C.hot, 0.9 * (1 - t / 0.25)); }
          } else if (t < this.land) { // dropped in: a falling streak
            const k = t / this.land, hy = y - 170 * (1 - k * k);
            streak(ctx, x, hy - 28, 56, 2, deep(C.col, 0.1), 0.7, PI / 2); streak(ctx, x, hy - 18, 36, 0.7, C.hot, 0.8, PI / 2);
          } else if (t < this.land + 0.12) glow(ctx, x, y - 6, 20, deep(C.col, 0.2), 0.5 * (1 - (t - this.land) / 0.12));
          break;
        }
        onFloor(ctx, tx, ty, Rt + 0.3, () => { // a scorch ring, its element crackling round it
          const on = K(t, this.land, this.land + 0.04);
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R * 1.2, deep(C.col, 0.3), 0.45 * a * on * (1 - K(t, this.land, this.land + 0.5)));
          ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#0a0806'; ctx.globalAlpha = 0.35 * a * on; ellipse(ctx, x, y, R * 0.42); ctx.fill();
          if (kr > 0 && kr < 1) {
            const r = R * (0.3 + 0.7 * easeOut3(kr));
            if (this.elec) elemRing(ctx, 'light', C, x, y, r, ra, t, 1.4);
            else { groove(ctx, x, y, r, C.ink, 0.45 * ra, 3); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C.col; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.75 * ra; ellipse(ctx, x, y, r); ctx.stroke(); }
          }
        });
        break;
      }
      case 'feather': { // a gust ring blowing out with the feathers
        if (front) break;
        const k = easeOut(K(t, 0, 0.5));
        onFloor(ctx, tx, ty, Rt + 0.4, () => elemRing(ctx, 'phys', el2(this.el), x, y, R * (0.4 + 0.6 * k), (1 - k) * a, t, 1.2));
        break;
      }
      case 'mirror': { // slivers of glass flickering upright on the spot, the air bending
        if (!front) { onFloor(ctx, tx, ty, Rt + 0.3, () => elemRing(ctx, 'arcane', C, x, y, R * easeOut3(K(t, 0, 0.3)), a, t, 1.2)); break; }
        if (t < 0.4) shimmer(ctx, x - 30, y - 84, 60, 84, 2.2, t);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) { const ox = (i - 2) * 9 + noise1(i * 3 + t * 4, 2) * 3, fl = clamp(0.5 + noise1(i * 5.3 + t * 9, 4), 0, 1), h = 50 + ((i * 17) % 30); streak(ctx, x + ox, y - h / 2 - 4, h, 1.1, i % 2 ? C.alt || C.hot : C.col, 0.7 * fl * a, PI / 2); }
        break;
      }
      default: { // a spirit: a ring of its element opening, a soft flare rising out of it
        if (front) { const fl = Math.exp(-Math.pow((t - 0.15) / 0.12, 2)); ctx.globalCompositeOperation = 'lighter'; streak(ctx, x, y - 30, 64, 2.2, deep(C.col, 0.2), 0.6 * fl, PI / 2); break; }
        onFloor(ctx, tx, ty, Rt + 0.3, () => { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R, deep(C.col, 0.3), 0.3 * a); elemRing(ctx, this.el, C, x, y, R * easeOut3(K(t, 0, 0.35)), a, t, 1.4); });
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}
const el2 = (el) => (el === 'shadow' ? PAL.shadow : WIND);
/** a ring glyph drawn on by a sweep: two rings, an n-point star between them, runes round the band */
function circleGlyph(ctx, x, y, R, C, sw, a, t, n) {
  if (sw <= 0) return;
  const path = () => {
    ctx.beginPath(); ctx.arc(0, 0, R, -PI / 2, -PI / 2 + sw * TAU); ctx.moveTo(0, -R * 0.74); ctx.arc(0, 0, R * 0.74, -PI / 2, -PI / 2 + sw * TAU);
    for (let i = 0; i < Math.floor(sw * n); i++) { const q0 = -PI / 2 + (i * TAU) / n, q1 = q0 + (2 * TAU) / n; ctx.moveTo(Math.cos(q0) * R * 0.74, Math.sin(q0) * R * 0.74); ctx.lineTo(Math.cos(q1) * R * 0.74, Math.sin(q1) * R * 0.74); }
    for (let i = 0; i < Math.floor(sw * 10); i++) { const q = -PI / 2 + ((i + 0.5) * TAU) / 10; runePath(ctx, i * 3 + 2, Math.cos(q) * R * 0.87, Math.sin(q) * R * 0.87, 2.8, q + PI / 2); }
  };
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ISO);
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 * a; ctx.translate(0, 1.2 / ISO); path(); ctx.stroke(); ctx.translate(0, -1.2 / ISO);
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(C.col, 0.25); ctx.lineWidth = 2.8; ctx.globalAlpha = 0.45 * a * fxK(); path(); ctx.stroke();
  ctx.strokeStyle = C.col; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.9 * a; path(); ctx.stroke();
  ctx.restore();
}

// ================================================================ the hooks
function buffCast(p, sk, E, el, fx, buff) {
  if (!p || fx === 'note') return false; // (the Bard's songs keep his notation)
  const C = palOf(el, p), m = (sk && sk.m) || {};
  switch (fx) {
    case 'transform': layered(new Transform(p, C === PAL.astral ? 'astral' : el, C, (m.cd || 0) >= 45, motifOf(p, el)), p); return true;
    case 'shield': case 'bone': if (p.classId !== 'lancer' && (!PLATE[shieldMat(el)] || fx === 'bone')) addFx(new AuraPulse(p.x, p.y, el, C, 1.3, 0.5), 'ground'); return true; // (the aura raises the shell / the plates itself)
    case 'wind': case 'feather': layered(new Swirl(p, fx), p); return true;
    case 'shout': layered(new SoundWave(p, p.x, p.y, 2.4, el, el === 'phys' ? PAL.phys : C, null), null); addFx(new AuraPulse(p.x, p.y, el, C, 1.6, 0.6), 'ground'); return true;
    case 'smoke': smokeBomb(p.x, p.y, 0.8, 10, false, p); return true;
    default: addFx(new AuraPulse(p.x, p.y, C === PAL.astral ? 'astral' : el, C, m.party ? 2.6 : 2, 0.7), 'ground'); return true;
  }
}
function healHook(p, sk, E, el) {
  if (!p) return false;
  const H = p.classId === 'gunner' ? HEALS.gunner : HEALS[el] || HEALS.phys;
  layered(new HealColumn(p, H), p);
  return true;
}
function curseHook(x, y, r, E, p, fx, el) {
  if (fx === 'smoke') { smokeBomb(x, y, r, 30, true, p); return true; }
  if (fx === 'shout') {
    const w = p && p.world, foes = w ? w.hostiles(p.team, x, y, r) : [];
    layered(new SoundWave(p, x, y, r, el, el === 'fire' ? PAL.fire : el === 'blood' ? PAL.blood : FEAR, foes), null);
    return true;
  }
  return false;
}
function summonHook(p, sk, x, y, E, n) {
  if (!sk) return false;
  const kind = ARRIVE[sk.fx] || 'spirit', el = sk.el || 'phys', C = arrivePal(kind, el, p);
  const R = kind === 'bone' ? 0.75 + 0.12 * Math.min(6, n) : kind === 'tech' ? 0.7 : 0.8 + 0.08 * Math.min(6, n);
  layered(new Arrival(kind, x, y, R, el, C, n, p), null);
  return true;
}

// ================================================================ showcase (tools/tests/spellfx.js)
function castNamed(p, name, foes) {
  const sk = (CLASS_SKILLS[p.classId] || []).find((s) => s.name === name);
  if (!sk) return;
  const t = foes[0] || p;
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999;
  p.tryUseSkill(sk, t.x, t.y, t);
}
export const DEFS = {
  fx: {
    aura_buff: {
      name: 'Element Auras', cat: 'aura', cls: 'paladin', biome: 'cathedral', at: [6, 24, 80], focus: [2.2, 0.2],
      desc: 'The cast rolls a ring of the element out along the floor from his feet (a soft trailing band, motes lifting where it passes); then a quiet ring at the feet for the whole buff, each element with its own edge: gold with riding motes (holy), breathing coals (fire), standing frost crystals with a running glint (cold), a toxic mist lip (poison), a heartbeat (blood), a crackle (lightning), a torn teal rim on an ink stain (shadow), a banner hem of pennant notches (physical).',
      uses: 'Every aura and shout buff without a look of its own (Fanaticism, Holy Freeze Aura, Bloodlust, Horn of Winter, Hunter\'s Call, Heart of the Oak, Battle Orders...); stacked auras take rings of their own.',
      demo(w, p, foes) {
        castNamed(p, 'Fanaticism', foes);
        ['fire', 'cold', 'poison', 'blood', 'light', 'phys'].forEach((el, i) => { const f = foes[i]; if (f) w.addHazard(new AuraFx({ world: w, src: f, el, buff: { id: 'demo_' + el, fx: 'aura', t: 12, max: 12 } })); });
      },
    },
    aura_transform: {
      name: 'Transformation', cat: 'aura', cls: 'barbarian', biome: 'shadow', at: [8, 20, 70], focus: [1.4, -0.6],
      desc: 'Motes sucked in while his class\'s motif is inscribed under him (spellfx_aura_motifs.js: a cross rosette in a halo for the holy, a lotus for the monk, scales raked by three claws for dragons, hexagonal frost, crackling spokes, blood cracks, an ink splash, a thorn wreath, ooze rings, a cog, the arcane rune circle), then the moment: a column of light behind him (a fire vortex and flame wings for a dragon, a halo over a holy head), streaks rising round him, the motif flaring, a shockwave of the element\'s edge out along the floor bending what it passes, the element bursting out; then a louder ring and a faint body of light round him.',
      uses: 'Every transformation without its own look: Crusade, Avatar of Dawn, Lich Form, Wrath of the Berserker, Dragonsoul, Avatar of Storms, Purgatory, Nevermore, Mech Suit, Colossal Form...',
      demo(w, p, foes) { castNamed(p, 'Wrath of the Berserker', foes); },
    },
    aura_heal: {
      name: 'Healing Light', cat: 'aura', cls: 'totem_master', biome: 'plague', at: [6, 22, 50], focus: [1.2, -0.8],
      desc: 'A shaft drops onto him in four frames (a hot core), then a hero-wide column, gold at the floor going teal-green up high (red to rose for blood, teal to violet for bones...), behind him and fainter over him; a flare and a ring of light on the floor where it lands, motes and spiralling leaves rising in it (blood drops, bubbles, bones, cogs and sparks for the Rune Tap, the Slime Lord, Mend Bones and the Repair Kit).',
      uses: 'Every heal: Rebirth, Rallying Cry, Rune Tap, Cannibalize, Repair Kit, Mantra of Healing, Crimson Vial, Mend Bones.',
      demo(w, p, foes) { castNamed(p, 'Rebirth', foes); },
    },
    aura_summon: {
      name: 'Summon Arrivals', cat: 'aura', cls: 'necromancer', biome: 'catacombs', at: [6, 18, 44], focus: [2.6, -0.2],
      desc: 'An arrival per kind of summon: a circle of souls inscribed in the floor with bones thrown up (the dead), cracks of light and a pillar (totems, ancients), a goo splash of blobs that splat flat (slimes), fire swirling up (dragons), a beam and a crest (knights, banners), a forked bolt striking the spot with a scorch and a crackling ring (teslas, pylons, drones) or a drop-in streak with dust and sparks (turrets, war machines), feathers and a gust (birds), slivers of glass and bent air (clones), an element ring for the rest.',
      uses: 'Every summon without its own arrival (Raise Skeleton, Army of the Dead, the totems, the slimes, the drakes, the knights, the turrets, the ravens, Mirror Images...).',
      demo(w, p, foes) { // the cast, and three more kinds of arrival beside the pack
        castNamed(p, 'Raise Skeleton', foes);
        [['earth', 'phys', EARTH, 3], ['goo', 'acid', PAL.acid, 4], ['tech', 'light', PAL.light, 5]].forEach(([k, el, C, i]) => { const f = foes[i]; if (f) layered(new Arrival(k, f.x - 0.9, f.y + 0.5, k === 'tech' ? 0.7 : 0.9, el, C, 1, p), null); });
      },
    },
    aura_wind: {
      name: 'Wind Buffs', cat: 'aura', cls: 'ranger', biome: 'catacombs', at: [16, 52, 80], focus: [1.6, -0.4],
      desc: 'Three pale green-white streamlines climb a helix round the body from the feet to over the head, each tapered and fading at both ends with a fainter ribbon beside it, leaves and dust riding them up; then two lines keep climbing round him for the whole buff, and when he runs, tapered speed lines hang in the air behind him (a burst as he sets off).',
      uses: 'Every wind buff: Windrunner, Tailwind Aura, Feather Fall, Flowing Water... (a cloak of feathers takes the same lines in ink and teal).',
      demo(w, p, foes) { // the cast, then a run toward the pack
        castNamed(p, 'Windrunner', foes);
        let t = 0; addFx({ add: false, update: (dt) => { t += dt; if (t > 0.6 && t < 1.25) p.x += 3.2 * dt; return t < 1.4; }, draw() {} });
      },
    },
    aura_smoke: {
      name: 'Smoke Bombs', cat: 'aura', cls: 'rogue', biome: 'cathedral', at: [6, 30, 100], focus: [1.4, -0.2],
      desc: 'A flash and a crack, then one cloud rolling out to the edge of the zone: lumps of 0.6-1.6x size gather round a few clumps in a dome, drift up and spread so they run together; the undersides of all the lumps go down first in a dark violet-grey, then the lit bodies over them, so the dark shows only under the cloud as a whole; the rim frays and wisps curl off it; thinner over the caster.',
      uses: 'Smoke Bomb, Smoke Grenade, Smoke Screen and every smoke curse; a smoke buff puffs a small one round the hero.',
      demo(w, p, foes) { castNamed(p, 'Smoke Bomb', foes); },
    },
  },
  hooks: { buffCast, aura: auraHook, heal: healHook, curse: curseHook, summonCast: summonHook },
};
