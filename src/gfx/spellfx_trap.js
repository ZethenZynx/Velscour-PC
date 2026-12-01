// Spell effects, the trap family (phase 2b, docs/SPELL_FX.md "Every ability"): traps, corpse blasts, channelled breath
// cones and the goo beam. A hero's trap is an object on the floor that is thrown down (a hop and a puff of dust), arms
// visibly (bear-trap jaws swinging open, a mine's prongs rising and its light blinking fast, a paper tag's glyph inking
// in, a fire pot's fuse catching), clicks armed (a ring and a glint in the class's colour) and then idles with a small
// tell (a glint running round the teeth, a slow blip, a fuse fizzing round the tag's edge). Hero traps never take the
// hostile red-orange: their lights are the class's (Ranger green, Gunner gold, Ninja violet). When one springs it
// snaps: the jaws slam upright and steel spikes punch up under the victim, mines and pots burst into casing and clay
// shards, a tag tears into burning scraps (their fireballs come through the blast hooks). Corpses and breaths are in
// spellfx_trap_gore.js and spellfx_trap_breath.js.
import { G } from '../state.js';
import { spawn, bloodSpray } from './vfx.js';
import { CLASS_SKILLS } from '../data/skills.js';
import { glow, hot, star, ring, floorGlow, addFx, light, hitStop, fxN, easeOut3, easeIn, clamp, rand, randi, TAU, isoX, isoY, ISO } from './fxkit.js';
import { corpseHook, corpseBlast } from './spellfx_trap_gore.js';
import { beamTickHook, coneDrawHook, beamDrawHook, emit } from './spellfx_trap_breath.js'; // emit: a light drawn again after the darkness
import { explosiveTrapBlast, blastTagsBlast, clusterBlast, landmineBlast } from './spellfx_trap_blast.js';

const PI = Math.PI;
const K = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const ACC = { ranger: '#a8e070', gunner: '#ffd25a', ninja: '#b68cff' };
const accOf = (tr) => ACC[tr.src && tr.src.classId] || '#a8e070';
const hero = (tr) => tr.src && tr.src.team !== 'enemy';
const STEEL = { ink: '#16120e', dark: '#3a342a', body: '#6a6254', lit: '#c4b79c', hot: '#fff6e2' };
const DUST = ['#8a7a66', '#766854', '#5e5444'];
const deepAcc = (c) => (c === ACC.ninja ? '#4a2490' : c === ACC.gunner ? '#8a6010' : '#3a7a18');
const mixA = (c) => (c === ACC.ninja ? '#6a3ab0' : c === ACC.gunner ? '#c8962a' : '#5a8a2e');

// ---------------------------------------------------------------- the beats every trap shares
function st(tr) { return tr._s || (tr._s = { seed: rand(1000), rot: rand(TAU), landed: false, armed: false, armT: 0 }); }
/** the set beat: dropped from a hand's height, a little hop, dust; the armed beat: a ring and a glint. Returns z px. */
function beats(tr, zc = 0) {
  const S = st(tr), t = tr.t;
  if (!S.landed && t >= 0.12) { S.landed = true; landDust(tr.x, tr.y); }
  if (!S.armed && t >= tr.arm) { S.armed = true; S.armT = t; armChirp(tr, zc); }
  return t < 0.12 ? (1 - easeIn(t / 0.12)) * 16 : t < 0.22 ? Math.sin(K(t, 0.12, 0.22) * PI) * 2.5 : 0;
}
function landDust(x, y) {
  for (let i = 0; i < fxN(4); i++) {
    const a = rand(TAU), s = rand(0.4, 0.9);
    spawn({ type: 'puff', x, y, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(6, 14), drag: 2.4, life: rand(0.35, 0.55), size: 2.5, size1: 7, ramp: DUST, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) });
  }
}
function armChirp(tr, z) {
  const col = accOf(tr);
  spawn({ type: 'pop', x: tr.x, y: tr.y, z: 0, life: 0.4, size: 4, size1: 20, ramp: [col], w: 1.8, alpha: 0.85, add: true });
  addFx({ t: 0, add: true, update(dt) { this.t += dt; return this.t < 0.08; }, draw(ctx) { star(ctx, isoX(tr.x, tr.y), isoY(tr.x, tr.y) - z, 9 * (1 - this.t / 0.08) + 3, col, 0.85); ctx.globalAlpha = 1; } }, 'top');
  light(tr.x, tr.y, 1.2, 0.8, 8, col);
}
/** the idle tell: a blip every `per` s once armed (0..1) */
const blip = (tr, per = 1.4, w = 0.22) => { const S = st(tr); if (!S.armed) return 0; const p = ((tr.t - S.armT + (S.seed % per)) % per) / w; return p < 1 ? 1 - p : 0; };
function shadow(ctx, x, y, rx, a = 0.45) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(x, y + 0.5, rx, rx * ISO, 0, 0, TAU); ctx.fill(); }

// ---------------------------------------------------------------- the bear trap (Spike Trap)
// Two half-ring jaws hinged across the plate, teeth standing up off them: th 0 = lying open, 1 = slammed upright.
function jawPt(x, y, R, f, k, th, side) { // a point at angle f (0..PI) on the jaw, k of its radius, the jaw turned up by th
  const c = Math.cos((th * PI) / 2), s = Math.sin((th * PI) / 2), u = R * k * Math.cos(f), v = R * k * Math.sin(f);
  return [x + u, y + side * v * c * ISO - v * s];
}
function jaw(ctx, x, y, R, th, side, glintAt = -1) {
  const N = 12, s = Math.sin((th * PI) / 2), nv = -side * s, nz = Math.cos((th * PI) / 2), tl = R * 0.42;
  ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const a0 = ctx.globalAlpha;
  // the teeth: stand straight up off the open jaw, point across at the other jaw once shut
  for (let i = 1; i < N; i += 2) {
    const f = (i / N) * PI, [x0, y0] = jawPt(x, y, R, f - 0.13, 1, th, side), [x1, y1] = jawPt(x, y, R, f + 0.13, 1, th, side), [xm, ym] = jawPt(x, y, R, f, 0.97, th, side);
    const xt = xm, yt = ym + nv * tl * ISO - nz * tl;
    ctx.fillStyle = STEEL.ink; ctx.beginPath(); ctx.moveTo(x0 - 0.6, y0 + 0.5); ctx.lineTo(xt, yt - 0.8); ctx.lineTo(x1 + 0.6, y1 + 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = i === glintAt ? STEEL.hot : STEEL.lit; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(xt, yt); ctx.lineTo(xm, ym); ctx.closePath(); ctx.fill();
    ctx.fillStyle = STEEL.body; ctx.beginPath(); ctx.moveTo(xm, ym); ctx.lineTo(xt, yt); ctx.lineTo(x1, y1); ctx.closePath(); ctx.fill();
  }
  // the bar: a dark bed, the steel, a lit edge on top
  for (const [col, w, dy] of [[STEEL.ink, 3.6, 0.4], [STEEL.body, 2.2, 0], [STEEL.lit, 0.9, -0.7]]) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = a0; ctx.beginPath();
    for (let i = 0; i <= N; i++) { const [px, py] = jawPt(x, y, R, (i / N) * PI, 1, th, side); i ? ctx.lineTo(px, py + dy) : ctx.moveTo(px, py + dy); }
    ctx.stroke();
  }
}
function bearTrap(ctx, x, y, z, th, s, acc, a = 1, leaves = null, glintAt = -1, pan = 0) {
  const R = 10 * s, Y = y - z;
  shadow(ctx, x, y, R * 1.35, 0.42 * a);
  ctx.globalAlpha = a; ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'round';
  for (const sd of [-1, 1]) { // the springs out to each side
    ctx.strokeStyle = STEEL.ink; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(x + sd * R * 0.7, Y); ctx.lineTo(x + sd * R * 1.5, Y + 0.5); ctx.stroke();
    ctx.strokeStyle = STEEL.dark; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = STEEL.lit; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.8 * a;
    ctx.beginPath(); for (let j = 0; j < 3; j++) { const px = x + sd * R * (0.95 + j * 0.18); ctx.moveTo(px, Y - 1.2); ctx.lineTo(px + sd * 0.8, Y + 1.2); } ctx.stroke();
    ctx.globalAlpha = a;
  }
  ctx.fillStyle = STEEL.ink; ctx.beginPath(); ctx.ellipse(x, Y, R * 0.98, R * 0.98 * ISO, 0, 0, TAU); ctx.fill(); // the plate
  ctx.fillStyle = '#2c2620'; ctx.beginPath(); ctx.ellipse(x, Y, R * 0.86, R * 0.86 * ISO, 0, 0, TAU); ctx.fill();
  jaw(ctx, x, Y, R, th, -1, glintAt); // the far jaw first
  ctx.globalAlpha = a; // the pan, with the class's light on it
  ctx.fillStyle = STEEL.ink; ctx.beginPath(); ctx.ellipse(x, Y + 0.6, R * 0.38, R * 0.38 * ISO, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = STEEL.dark; ctx.beginPath(); ctx.ellipse(x, Y, R * 0.34, R * 0.34 * ISO, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = STEEL.lit; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(x, Y, R * 0.34, R * 0.34 * ISO, 0, PI * 1.05, PI * 1.8); ctx.stroke();
  if (pan > 0) emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, x, Y, 8 + 4 * pan, acc, 0.45 * pan * a); hot(c, x, Y - 0.5, 1.8, acc, 0.9 * pan * a); });
  if (leaves) for (const L of leaves) { // the ranger's leaves strewn over it
    const lx = x + Math.cos(L.a) * R * L.d, ly = Y + Math.sin(L.a) * R * L.d * ISO, c = Math.cos(L.r), sn = Math.sin(L.r);
    ctx.globalAlpha = a; ctx.fillStyle = L.dark ? '#34501c' : '#4e7028';
    ctx.beginPath(); ctx.moveTo(lx - c * 4.5, ly - sn * 2.2); ctx.quadraticCurveTo(lx - sn * 2.4, ly + c * 1.6, lx + c * 4.5, ly + sn * 2.2); ctx.quadraticCurveTo(lx + sn * 2.4, ly - c * 1.6, lx - c * 4.5, ly - sn * 2.2); ctx.fill();
    ctx.strokeStyle = '#8ab050'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(lx - c * 3.5, ly - sn * 1.7); ctx.lineTo(lx + c * 3.5, ly + sn * 1.7); ctx.stroke();
  }
  ctx.globalAlpha = a;
  jaw(ctx, x, Y, R, th, 1, glintAt);
  ctx.globalAlpha = 1;
}
/** the class's light pooled under an armed trap: a hero's trap, at a glance, never an enemy's */
function armedGlow(ctx, tr, x, y, r) {
  const S = st(tr);
  if (!S.armed) return;
  const k = Math.min(1, (tr.t - S.armT) / 0.15), acc = accOf(tr), b = blip(tr, 1.4, 0.4);
  emit((c) => { c.globalCompositeOperation = 'lighter'; floorGlow(c, x, y, r * (1.1 + 0.15 * b), deepAcc(acc), (0.42 + 0.3 * b) * k); });
}
const leavesOf = (S) => S.leaves || (S.leaves = Array.from({ length: 3 }, (_, i) => ({ a: S.rot + i * 2.1 + rand(-0.4, 0.4), d: rand(0.45, 0.85), r: rand(TAU), dark: i % 2 })));
function drawSpike(ctx, tr) {
  const S = st(tr), t = tr.t, z = beats(tr, 4), x = isoX(tr.x, tr.y), y = isoY(tr.x, tr.y), acc = accOf(tr);
  const th = t < 0.16 ? 1 : 1 - easeOut3(K(t, 0.16, tr.arm - 0.04)); // jaws swing open while it arms
  const b = blip(tr, 1.7, 0.3), g = b > 0 ? 1 + 2 * Math.floor((1 - b) * 6) : -1; // the idle glint running round the teeth
  armedGlow(ctx, tr, x, y, 26);
  bearTrap(ctx, x, y, z, th, 1.45, acc, 1, tr.src && tr.src.classId === 'ranger' ? leavesOf(S) : null, g, S.armed ? 0.35 + 0.65 * b : 0);
}
class SpikeSnap { // the jaws slam shut, spikes punch up under the victim, blood
  constructor(tr, tgt) {
    const S = st(tr), w = G.world;
    Object.assign(this, { x: tr.x, y: tr.y, t: 0, dur: 1.05, add: false, acc: accOf(tr) });
    const dx = tgt.x - tr.x, dy = tgt.y - tr.y, d = Math.hypot(dx, dy), n = 4;
    this.spikes = [];
    for (let i = 0; i < n; i++) { // a run of spikes from the trap to the victim, then a crown round its feet
      const f = (i + 1) / (n + 0.5), sx = tr.x + dx * f + rand(-0.08, 0.08), sy = tr.y + dy * f + rand(-0.08, 0.08);
      if (d > 0.3 && (!w || w.map.isFloor(sx, sy))) this.spikes.push({ x: sx, y: sy, h: 13 + 6 * f, w: 3.2, d: i * 0.018, lean: rand(-0.25, 0.25), blood: false });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rand(-0.3, 0.3), r = (tgt.r || 0.35) * rand(0.7, 1.1), sx = tgt.x + Math.cos(a) * r, sy = tgt.y + Math.sin(a) * r;
      if (!w || w.map.isFloor(sx, sy)) this.spikes.push({ x: sx, y: sy, h: rand(18, 26), w: 3.8, d: 0.07 + rand(0, 0.03), lean: -Math.cos(a) * 0.35, blood: true });
    }
    this.spikes.sort((a, b) => a.x + a.y - (b.x + b.y));
    for (let i = 0; i < fxN(10); i++) { // sparks where the jaws bite
      const a = rand(TAU), s = rand(2, 5);
      spawn({ type: 'spark', x: tr.x, y: tr.y, z: 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 140), g: 360, drag: 1.5, life: rand(0.18, 0.32), size: 1.1, ramp: ['#fff2d0', '#ffc860', '#c07a30'], add: true });
    }
    if (S.leaves) for (const L of S.leaves) spawn({ type: 'flake', x: tr.x + Math.cos(L.a) * 0.15, y: tr.y + Math.sin(L.a) * 0.15, z: 4, vx: Math.cos(L.a) * 1.6, vy: Math.sin(L.a) * 1.6, vz: rand(60, 110), g: 120, drag: 1.2, life: rand(0.8, 1.2), size: 2.6, long: 1.8, rot: L.r, vr: rand(-9, 9), ramp: ['#5a7e2c', '#4a6a24', '#34501c'] });
    bloodSpray(tgt.x, tgt.y, 22, Math.atan2(dy, dx), 12, (w && w.biome && w.biome.blood) || '#8a0b08', 1.1);
    for (const sp of this.spikes) if (sp.blood) spawn({ type: 'puff', x: sp.x, y: sp.y, z: 2, vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), vz: rand(8, 16), drag: 2, life: 0.5, size: 3, size1: 8, ramp: DUST, alpha: 0.4, v: randi(0, 3), rot: rand(TAU) });
    light(tgt.x, tgt.y, 1.4, 0.7, 12, '#ffe0b0');
    hitStop(0.035);
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const t = this.t, x = isoX(this.x, this.y), y = isoY(this.x, this.y), a = 1 - K(t, this.dur - 0.25, this.dur);
    // the jaws: slammed upright in 3 frames, a rebound, held, then the whole thing fades
    const th = t < 0.05 ? easeIn(t / 0.05) : 1 - 0.14 * Math.sin(K(t, 0.05, 0.16) * PI);
    bearTrap(ctx, x, y, 0, th, 1.45, this.acc, a, null, t < 0.06 ? 5 : -1);
    if (t < 0.06) { ctx.globalCompositeOperation = 'lighter'; star(ctx, x, y - 9, 12, '#fff0d0', 0.8 * (1 - t / 0.06), 0.4); ctx.globalCompositeOperation = 'source-over'; }
    for (const sp of this.spikes) { // the spikes: punch up in 2 frames, hold, draw back down
      const lt = t - sp.d;
      if (lt <= 0) continue;
      const up = lt < 0.035 ? easeOut3(lt / 0.035) : lt < 0.42 ? 1 : 1 - K(lt, 0.42, 0.6);
      if (up <= 0) continue;
      const px = isoX(sp.x, sp.y), py = isoY(sp.x, sp.y), h = sp.h * up, w = sp.w, tx = px + sp.lean * h, ty = py - h;
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#0c0806'; ctx.beginPath(); ctx.ellipse(px, py + 0.5, w * 1.5, w * 0.75, 0, 0, TAU); ctx.fill(); // the hole it came out of
      ctx.globalAlpha = 1; ctx.fillStyle = STEEL.ink; ctx.beginPath(); ctx.moveTo(px - w - 0.8, py + 0.5); ctx.lineTo(tx, ty - 1); ctx.lineTo(px + w + 0.8, py + 0.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = STEEL.lit; ctx.beginPath(); ctx.moveTo(px - w, py); ctx.lineTo(tx, ty); ctx.lineTo(px, py + 0.4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = STEEL.body; ctx.beginPath(); ctx.moveTo(px, py + 0.4); ctx.lineTo(tx, ty); ctx.lineTo(px + w, py); ctx.closePath(); ctx.fill();
      if (sp.blood && lt > 0.03) { ctx.fillStyle = '#7a0808'; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + (px - w - tx) * 0.38, ty + (py - ty) * 0.38); ctx.lineTo(tx + (px + w - tx) * 0.3, ty + (py - ty) * 0.3); ctx.closePath(); ctx.fill(); }
      if (lt < 0.06) { ctx.globalCompositeOperation = 'lighter'; hot(ctx, tx, ty, 2.4, '#fff4dc', 0.9 * (1 - lt / 0.06)); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- mines (Cluster Minefield, Landmine)
const CASE = {
  gunner: { side: '#33373c', top: '#545a62', rim: '#a4acb4', mark: '#e0b430' }, // gunmetal with hazard stripes
  ranger: { side: '#4a3824', top: '#6c5434', rim: '#c4a26c', mark: '#2a1c10' }, // bronze bound in leather
};
function mineBody(ctx, x, y, z, s, kind, acc, led, prong, a = 1) {
  const C = CASE[kind] || CASE.gunner, R = 8 * s, H = 3.6 * s, Y = y - z;
  shadow(ctx, x, y, R * 1.25, 0.45 * a);
  ctx.globalAlpha = a; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0c0c0e'; ctx.beginPath(); ctx.ellipse(x, Y + 0.6, R + 0.8, (R + 0.8) * ISO, 0, 0, PI); ctx.lineTo(x - R - 0.8, Y - H); ctx.ellipse(x, Y - H, R + 0.8, (R + 0.8) * ISO, 0, PI, TAU); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.side; ctx.beginPath(); ctx.ellipse(x, Y, R, R * ISO, 0, 0, PI); ctx.lineTo(x - R, Y - H); ctx.ellipse(x, Y - H, R, R * ISO, 0, PI, 0, true); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.clip(); // stripes on the side band
  ctx.fillStyle = C.mark;
  for (let i = -3; i <= 3; i++) { if (kind !== 'gunner' && i % 2) continue; const u = i * R * 0.3; ctx.beginPath(); ctx.moveTo(x + u - 1.6, Y + 4); ctx.lineTo(x + u + 0.6, Y + 4); ctx.lineTo(x + u + 3, Y - H - 4); ctx.lineTo(x + u + 0.8, Y - H - 4); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  ctx.globalAlpha = a;
  ctx.fillStyle = C.top; ctx.beginPath(); ctx.ellipse(x, Y - H, R, R * ISO, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = C.rim; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, Y - H, R - 0.5, (R - 0.5) * ISO, 0, PI * 1.02, PI * 1.9); ctx.stroke();
  if (kind === 'ranger') { const q = R * 0.35 * ISO * 1.4; ctx.strokeStyle = '#24180c'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - R * 0.7, Y - H - q); ctx.lineTo(x + R * 0.7, Y - H + q); ctx.moveTo(x + R * 0.7, Y - H - q); ctx.lineTo(x - R * 0.7, Y - H + q); ctx.stroke(); }
  ctx.fillStyle = C.rim; // bolts round the rim
  for (let i = 0; i < 6; i++) { const f = (i / 6) * TAU + 0.3; ctx.fillRect(x + Math.cos(f) * R * 0.78 - 0.6, Y - H + Math.sin(f) * R * 0.78 * ISO - 0.6, 1.3, 1.3); }
  if (prong > 0) { // the trigger prongs rising as it arms
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const f = (i / 3) * TAU - PI / 2, bx = x + Math.cos(f) * R * 0.3, by = Y - H + Math.sin(f) * R * 0.3 * ISO, l = 5 * s * prong;
      ctx.strokeStyle = '#101012'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(f) * 1.5, by - l); ctx.stroke();
      ctx.fillStyle = C.rim; ctx.fillRect(bx + Math.cos(f) * 1.5 - 0.6, by - l - 0.6, 1.3, 1.3);
    }
  }
  // the pressure cap and its light
  ctx.fillStyle = '#16181a'; ctx.beginPath(); ctx.ellipse(x, Y - H - 1.2, R * 0.32, R * 0.32 * ISO, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a3e44'; ctx.beginPath(); ctx.ellipse(x - 0.4, Y - H - 1.6, R * 0.24, R * 0.24 * ISO, 0, 0, TAU); ctx.fill();
  const lx = x, ly = Y - H - 1.6;
  ctx.fillStyle = '#08080a'; ctx.fillRect(lx - 2, ly - 1.4, 4, 2.8); // the lamp's housing
  ctx.fillStyle = led > 0.5 ? acc : deepAcc(acc); ctx.fillRect(lx - 1.4, ly - 0.9, 2.8, 1.8);
  if (led > 0) emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, lx, ly, 8 + 8 * led, acc, 0.6 * led * a); hot(c, lx, ly, 2.4 + led, acc, 0.95 * led * a); });
  ctx.globalAlpha = 1;
}
const mineKind = (tr) => (tr.src && tr.src.classId === 'ranger' ? 'ranger' : 'gunner');
const mineSize = (tr) => (tr.src && tr.src.classId === 'ranger' ? 1.12 : 1.4);
function drawMine(ctx, tr) {
  const S = st(tr), t = tr.t, z = beats(tr, 6), x = isoX(tr.x, tr.y), y = isoY(tr.x, tr.y), acc = accOf(tr);
  const per = 1.1, b = blip(tr, per, 0.22), led = !S.armed ? (t > 0.15 && ((t * 12) | 0) % 2 ? 0.8 : 0) : b > 0 ? 0.55 + 0.45 * b : 0.12; // armed: a hard blink
  armedGlow(ctx, tr, x, y, 22 * mineSize(tr));
  if (S.armed) { // a faint ring pulsing out across the floor with each blink, in the class's colour
    const q = ((t - S.armT + (S.seed % per)) % per) / per, R = (8 + 22 * easeOut3(q)) * mineSize(tr);
    emit((c) => { c.globalCompositeOperation = 'lighter'; ring(c, x, y, R, acc, 0.5 * (1 - q) * Math.min(1, (t - S.armT) / 0.2)); });
  }
  mineBody(ctx, x, y, z, mineSize(tr), mineKind(tr), acc, led, easeOut3(K(t, 0.15, tr.arm)));
  if (S.armed && ((G.frame || 0) + (S.seed | 0)) % 20 === 0) light(tr.x, tr.y, 0.9, 0.5, 6, acc);
}
function mineBurst(tr) {
  const C = CASE[mineKind(tr)], acc = accOf(tr);
  for (let i = 0; i < fxN(12); i++) {
    const a = rand(TAU), s = rand(2.5, 6);
    spawn({ type: 'flake', x: tr.x, y: tr.y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 220), g: 420, drag: 0.8, life: rand(0.5, 0.8), size: rand(1.6, 2.6), long: 1.2, rot: rand(TAU), vr: rand(-18, 18), ramp: i % 3 ? [C.rim, C.top, C.side] : [C.mark, C.mark, C.side] });
  }
  addFx({ t: 0, add: true, update(dt) { this.t += dt; return this.t < 0.06; }, draw(ctx) { star(ctx, isoX(tr.x, tr.y), isoY(tr.x, tr.y) - 8, 14, acc, 0.9 * (1 - this.t / 0.06)); ctx.globalAlpha = 1; } }, 'top');
}

// ---------------------------------------------------------------- the fire pot (Explosive Trap) and the paper tag (Blast Tags)
function pot(ctx, X0, Y0, z, acc, fuse, a = 1, t = 0, k = 1.45) {
  ctx.save(); ctx.translate(X0, Y0); ctx.scale(k, k);
  const x = 0, y = 0, Y = -z / k;
  shadow(ctx, x, y, 9, 0.45 * a);
  ctx.globalAlpha = a; ctx.globalCompositeOperation = 'source-over';
  // a cast-iron bomb pot: a black iron belly, a riveted band, a lit rim on the top-left, a collar and plug
  ctx.fillStyle = '#060608'; ctx.beginPath(); ctx.ellipse(x, Y - 6.5, 8.4, 7.4, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#26282e'; ctx.beginPath(); ctx.ellipse(x, Y - 6.5, 7.4, 6.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#131418'; ctx.beginPath(); ctx.ellipse(x + 2, Y - 5, 5.2, 5, 0, -0.9, 2.2); ctx.fill(); // the shaded side
  ctx.strokeStyle = '#5c626e'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.ellipse(x, Y - 6.5, 6.6, 5.8, 0, PI * 1.05, PI * 1.55); ctx.stroke(); // the lit rim
  ctx.fillStyle = '#9aa2ae'; ctx.fillRect(x - 3.8, Y - 10.2, 1.4, 1.1); // a hard glint
  ctx.strokeStyle = '#0c0c0e'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(x, Y - 6, 7.3, 2.4, 0, 0.05, PI - 0.05); ctx.stroke(); // the band
  ctx.strokeStyle = '#4a4e58'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(x, Y - 6.6, 7.2, 2.4, 0, 0.25, PI - 0.25); ctx.stroke();
  ctx.fillStyle = '#7a808a'; for (let i = 0; i < 5; i++) { const f = 0.35 + i * 0.6; ctx.fillRect(x + Math.cos(f) * 7 - 0.6, Y - 6 + Math.sin(f) * 2.3 - 0.6, 1.2, 1.2); } // its rivets
  ctx.fillStyle = mixA(acc); ctx.globalAlpha = 0.75 * a; ctx.fillRect(x + 1.5, Y - 4.6, 1.2, 3.4); ctx.fillRect(x + 3.4, Y - 4.4, 1.2, 3); ctx.globalAlpha = a; // the class's tally marks
  ctx.fillStyle = '#0c0c0e'; ctx.beginPath(); ctx.ellipse(x, Y - 12.4, 3.4, 1.7, 0, 0, TAU); ctx.fill(); // the collar
  ctx.fillStyle = '#3a3e46'; ctx.beginPath(); ctx.ellipse(x - 0.3, Y - 12.9, 2.6, 1.2, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1a1b20'; ctx.fillRect(x - 1.2, Y - 15.4, 2.4, 2.8); // the plug
  const fx = x + 3.6, fy = Y - 20; // the fuse, curling up out of the stopper
  ctx.strokeStyle = '#1a1008'; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, Y - 15.4); ctx.quadraticCurveTo(x - 1.5, Y - 20, fx, fy); ctx.stroke();
  ctx.strokeStyle = '#8a7050'; ctx.lineWidth = 0.7; ctx.stroke();
  if (fuse > 0) { // the ember on its tip, fizzing
    const f = 0.7 + 0.3 * Math.sin(t * 37) * Math.sin(t * 23), wx = X0 + fx * k, wy = Y0 + fy * k;
    emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, wx, wy, 11 * fuse, '#ff8a28', 0.55 * f * a); hot(c, wx, wy, 3 * fuse, '#ffe8b0', f * a); });
  }
  ctx.restore(); ctx.globalAlpha = 1;
  return [X0 + fx * k, Y0 + fy * k];
}
function tag(ctx, x, y, z, rot, acc, ink, fire, glowK, a = 1, t = 0, char = 0) {
  const w = 6.5, l = 14;
  ctx.save(); ctx.translate(x, y - z); ctx.scale(1, ISO); ctx.rotate(rot);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.4 * a; ctx.fillStyle = '#000'; ctx.fillRect(-w + 1.5, -l + 2.5, w * 2, l * 2); // its shadow
  ctx.globalAlpha = a; ctx.fillStyle = '#9a8a68'; ctx.fillRect(-w - 0.8, -l - 0.8, w * 2 + 1.6, l * 2 + 1.6);
  ctx.fillStyle = '#ece2c6'; ctx.fillRect(-w, -l, w * 2, l * 2);
  ctx.fillStyle = '#d4c6a2'; ctx.fillRect(w - 1.6, -l, 1.6, l * 2); // the paper's shade
  // the glyph: a spine and strokes inked in one after another, a violet seal at the foot
  ctx.strokeStyle = '#1e1028'; ctx.lineCap = 'round'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, -l + 2.5); ctx.lineTo(0, -l + 2.5 + (l * 2 - 8) * Math.min(1, ink * 1.6)); ctx.stroke();
  const strokes = [[-4, -8, 4, -8], [-3.2, -3, 3.2, -1.6], [-4, 2.5, 0, 6], [4, 2.5, 0.6, 6]];
  ctx.beginPath(); strokes.forEach(([x0, y0, x1, y1], i) => { const f = clamp(ink * 5 - 1 - i, 0, 1); if (f > 0) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f); } }); ctx.stroke();
  if (ink > 0.85) { ctx.fillStyle = mixA(acc); ctx.beginPath(); ctx.arc(0, l - 3.6, 2.8, 0, TAU); ctx.fill(); }
  if (glowK > 0) emit((c) => { // the glyph lit from within once armed
    c.save(); c.translate(x, y - z); c.scale(1, ISO); c.rotate(rot);
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.strokeStyle = acc;
    for (const [lw, al] of [[3.2, 0.3], [1.2, 0.85]]) {
      c.globalAlpha = al * glowK * a; c.lineWidth = lw;
      c.beginPath(); c.moveTo(0, -l + 2.5); c.lineTo(0, l - 7); for (const [x0, y0, x1, y1] of strokes) { c.moveTo(x0, y0); c.lineTo(x1, y1); } c.stroke();
    }
    c.restore();
  });
  let sx = 0, sy = 0; // the fuse: a spark crawling round the edge, a charred trail behind it
  if (fire >= 0) {
    const per = (w + l) * 4, at = (p) => { p = ((p % per) + per) % per; if (p < w * 2) return [-w + p, -l]; p -= w * 2; if (p < l * 2) return [w, -l + p]; p -= l * 2; if (p < w * 2) return [w - p, l]; p -= w * 2; return [-w, l - p]; };
    const head = fire * per;
    ctx.strokeStyle = '#2a1608'; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.85 * a; ctx.beginPath();
    for (let i = 0; i <= 8; i++) { const [px, py] = at(head - (i / 8) * per * 0.22 * char); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
    [sx, sy] = at(head);
  }
  const T = ctx.getTransform(), hx = T.a * sx + T.c * sy + T.e, hy = T.b * sx + T.d * sy + T.f;
  ctx.restore();
  ctx.globalAlpha = 1;
  if (fire < 0) return null;
  // the spark in screen space (round, not squashed): back through the camera's own transform
  const inv = ctx.getTransform().inverse(), X = inv.a * hx + inv.c * hy + inv.e, Y = inv.b * hx + inv.d * hy + inv.f, f = 0.7 + 0.3 * Math.sin(t * 41);
  emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, X, Y, 7, '#ff9a30', 0.5 * f * a); hot(c, X, Y, 2.4, '#fff0c0', 0.95 * f * a); });
  return [X, Y];
}
function drawFireTrap(ctx, tr) {
  const S = st(tr), t = tr.t, acc = accOf(tr), x = isoX(tr.x, tr.y), y = isoY(tr.x, tr.y), ran = t > (S.lt ?? -1); // (no sparks while the game stands still)
  S.lt = t;
  if (tr.src && tr.src.classId === 'ninja') { // the paper tag flutters down, its glyph inks in, its fuse catches
    const fall = K(t, 0, 0.2), z = (1 - easeOut3(fall)) * 20, rot = S.rot + Math.sin(t * 22) * 0.5 * (1 - fall);
    if (!S.landed && t >= 0.2) { S.landed = true; landDust(tr.x, tr.y); }
    if (!S.armed && t >= tr.arm) { S.armed = true; S.armT = t; armChirp(tr, 2); }
    const ink = K(t, 0.18, tr.arm), lit = S.armed ? 0.45 + 0.55 * blip(tr, 1.6, 0.5) : 0;
    const head = S.armed ? (t - S.armT) / 2.4 + 0.1 : -1;
    armedGlow(ctx, tr, x, y, 24);
    const sp = tag(ctx, x, y, z, rot, acc, ink, head, lit, 1, t, S.armed ? Math.min(1, (t - S.armT) * 2) : 0);
    if (sp && ran && Math.random() < 0.3) { const a = rand(TAU); spawn({ type: 'spark', x: tr.x + rand(-0.1, 0.1), y: tr.y + rand(-0.1, 0.1), z: 2, vx: Math.cos(a) * 0.8, vy: Math.sin(a) * 0.8, vz: rand(30, 70), g: 160, life: rand(0.15, 0.3), size: 0.9, ramp: ['#fff0c0', '#ffa030'], add: true }); }
    return;
  }
  const z = beats(tr, 18), fuse = S.armed ? 1 : K(t, 0.25, tr.arm) * 0.6;
  armedGlow(ctx, tr, x, y, 24);
  const [, fy] = pot(ctx, x, y, z, acc, fuse, 1, t);
  if (S.armed && ran && Math.random() < 0.25) { // the fuse spits
    const a = rand(TAU);
    spawn({ type: 'spark', x: tr.x + 0.05, y: tr.y - 0.05, z: y - fy, vx: Math.cos(a) * 0.9, vy: Math.sin(a) * 0.9, vz: rand(20, 60), g: 200, life: rand(0.15, 0.3), size: 0.9, ramp: ['#fff0c0', '#ffa030', '#c04010'], add: true });
  }
}
function fireSpring(tr) {
  const ninja = tr.src && tr.src.classId === 'ninja';
  for (let i = 0; i < fxN(ninja ? 12 : 10); i++) {
    const a = rand(TAU), s = ninja ? rand(1, 3) : rand(2.5, 5.5);
    if (ninja) spawn({ type: 'flake', x: tr.x, y: tr.y, z: 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(60, 140), g: 50, drag: 1.4, life: rand(0.9, 1.5), size: rand(2, 3.2), long: 1.3, rot: rand(TAU), vr: rand(-10, 10), ramp: ['#fff4d0', '#ffc060', '#e06018', '#5a2a14', '#2a1a10'] });
    else spawn({ type: 'flake', x: tr.x, y: tr.y, z: 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(90, 220), g: 440, drag: 0.7, life: rand(0.5, 0.8), size: rand(1.8, 2.8), long: 1.1, rot: rand(TAU), vr: rand(-16, 16), ramp: i % 3 ? ['#7a808a', '#3a3e46', '#16171b'] : ['#ffd080', '#c0581c', '#26282e'] }); // iron shards, some red-hot
  }
}

// ---------------------------------------------------------------- hooks
function trapHook(ctx, tr) {
  if (!hero(tr)) return false;
  switch (tr.fx) {
    case 'spike': drawSpike(ctx, tr); return true;
    case 'mine': drawMine(ctx, tr); return true;
    case 'fire': drawFireTrap(ctx, tr); return true;
  }
  return false;
}
function springHook(tr, tgt) {
  if (!hero(tr)) return false;
  switch (tr.fx) {
    case 'spike': addFx(new SpikeSnap(tr, tgt), 'top'); return true;
    case 'mine': mineBurst(tr); return true;
    case 'fire': fireSpring(tr); return true;
  }
  return false;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
function cast(p, name, tx, ty) {
  const sk = (CLASS_SKILLS[p.classId] || []).find((s) => s.name === name);
  if (!sk) throw new Error('no skill ' + name + ' for ' + p.classId);
  G.char.skills[sk.id] = Math.max(10, G.char.skills[sk.id] || 0);
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null; p.aim = [tx, ty];
  return p.tryUseSkill(sk, tx, ty, null);
}
const corpse = (w, x, y) => w.corpses.push({ x, y, sprite: 'zombie', pal: {}, px: 2.3, scale: 1, t: 0, maxHp: 50, arch: 'zombie', level: 8 });

export const DEFS = {
  fx: {
    trap_spike: {
      name: 'Bear Trap', cat: 'trap', cls: 'ranger', biome: 'catacombs', at: [10, 33, 58], focus: [2.6, -0.5],
      desc: 'Thrown down with a hop and a puff of dust, the steel jaws swing open flat while it arms (teeth standing up off them, the Ranger\'s leaves strewn over the plate), a green ring and glint click it armed, a glint runs round the teeth now and then. Sprung: the jaws slam upright in 3 frames and rebound, a run of steel spikes punches up from the trap to the victim and a crown of bloodied spikes round its feet, sparks, blood, the leaves flung off.',
      uses: 'Spike Trap (Ranger); any hero spike trap.',
      demo(w, p, foes) { cast(p, 'Spike Trap', foes[0].x, foes[0].y); },
    },
    trap_tags: {
      name: 'Blast Tags', cat: 'trap', cls: 'ninja', biome: 'shadow', at: [8, 24, 70], focus: [1, 1.6],
      desc: 'Paper tags flutter down to the floor, their glyphs ink in stroke by stroke and a violet seal is stamped, the glyph lights from within when armed (a violet ring and glint), then a fuse spark crawls round each tag\'s edge leaving a charred trail and spitting sparks. Sprung, the tag tears into burning scraps drifting down (the fire blast follows).',
      uses: 'Blast Tags (Ninja); Explosive Trap draws a clay fire pot with a fizzing fuse instead (Ranger).',
      demo(w, p) { cast(p, 'Blast Tags', p.x + 0.8, p.y + 2.2); },
    },
    trap_mine: {
      name: 'Pressure Mines', cat: 'trap', cls: 'gunner', biome: 'storm', at: [14, 30, 38], focus: [2.6, -0.4],
      desc: 'A squat mine lands with a hop and dust: a gunmetal casing with hazard stripes (the Ranger\'s: bronze bound in leather), bolts round the rim, three trigger prongs rising as it arms while its light blinks fast, a gold ring clicks it armed, then a slow blip. Sprung: casing shards and stripes fly, its light flares, and the fire blast follows.',
      uses: 'Landmine (Gunner), Cluster Minefield (Ranger).',
      demo(w, p, foes) { cast(p, 'Landmine', foes[0].x, foes[0].y); },
    },
    corpse_gore: {
      name: 'Corpse Explosion', cat: 'corpse', cls: 'necromancer', biome: 'catacombs', at: [4, 14, 46], focus: [3, -0.4],
      desc: 'The corpse swells for ~0.1 s (its own sprite bloating and shaking, flesh pushing out, molten cracks splitting the skin, lit from inside), then bursts: a blood-fire ball, bone splinters and real bone gibs flung to the radius, burning scraps, a hanging blood mist, a ragged spatter front running out to the damage radius over a soaked floor, a pool and splats left.',
      uses: 'Corpse Explosion (Necromancer; blood when morphed).',
      demo(w, p, foes) { corpse(w, foes[0].x + 0.5, foes[0].y); corpse(w, foes[2].x + 0.4, foes[2].y - 0.3); cast(p, 'Corpse Explosion', foes[0].x, foes[0].y); },
    },
    corpse_plague: {
      name: 'Corpse Burst', cat: 'corpse', cls: 'carrion_witch', biome: 'plague', at: [5, 20, 75], focus: [3, -0.4],
      desc: 'The corpse bloats green, pustules ripening on it, then pops: bile flung to the radius, a sick cloud rolling out to the damage radius (dark volume with a sick glow inside, clipped to the floor) under a toxic rim that pulses slowly while it lingers, flies buzzing through it, spores rising, green splats left.',
      uses: 'Corpse Burst (Carrion Witch); Corpse Explosion morphed to poison.',
      demo(w, p, foes) { corpse(w, foes[0].x + 0.5, foes[0].y); cast(p, 'Corpse Burst', foes[0].x, foes[0].y); },
    },
    breath_prism: {
      name: 'Prism Breath', cat: 'beam', cls: 'dragon_knight', biome: 'void', at: [8, 40, 80], focus: [2.4, -0.4],
      desc: 'A white thread from the weapon into a small turning crystal that fans it into six spectral bands across the cone (narrow at the prism, widening, each stopped by the walls, flickering, a bright tapering spine), glints riding the bands, a faint spectral wash on the floor over a dark bed.',
      uses: 'Prism Breath (Dragon Knight); any hero arcane breath cone without its own look.',
      demo(w, p, foes) { cast(p, 'Prism Breath', foes[1].x, foes[1].y); },
    },
    breath_miasma: {
      name: 'Pestilent Spray', cat: 'beam', cls: 'carrion_witch', biome: 'cathedral', at: [8, 40, 80], focus: [2.4, -0.4],
      desc: 'A churning miasma out of the weapon: dark green-black puffs swelling and eddying on curl noise with a sick glow inside them, bile spat with it, flies buzzing in it, spores; the floor wedge it covers is stained and rolling with fume to the cone\'s reach, each ray stopped by the walls.',
      uses: 'Pestilent Spray (Carrion Witch); any hero poison breath cone without its own look.',
      demo(w, p, foes) { cast(p, 'Pestilent Spray', foes[1].x, foes[1].y); },
    },
    beam_sludge: {
      name: 'Sludge Beam', cat: 'beam', cls: 'slime_lord', biome: 'frozen', at: [6, 30, 80], focus: [2.4, -0.4],
      desc: 'A thick ropy stream of blue goo sagging under its own weight from the weapon: a dark skin, a body lit toward the top, lumps travelling down it, a broken wet highlight sliding along and glints riding it; drips fall off it and pop on the floor, a splash crown and a spreading lobed pool where it lands, splats left behind.',
      uses: 'Sludge Beam (Slime Lord); any hero goo beam.',
      demo(w, p, foes) { cast(p, 'Sludge Beam', foes[1].x, foes[1].y); },
    },
  },
  skill: {
    'necromancer:Corpse Explosion': { blast: corpseBlast },
    'ranger:Explosive Trap': { blast: explosiveTrapBlast },
    'ninja:Blast Tags': { blast: blastTagsBlast },
    'ranger:Cluster Minefield': { blast: clusterBlast },
    'gunner:Landmine': { blast: landmineBlast },
    'carrion_witch:Corpse Burst': { blast: corpseBlast },
  },
  hooks: { trap: [trapHook], trapSpring: [springHook], corpse: [corpseHook], beamTick: [beamTickHook], coneDraw: [coneDrawHook], beamDraw: [beamDrawHook] },
};
