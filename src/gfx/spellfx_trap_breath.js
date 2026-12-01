// Channelled breath cones and the goo beam (phase 2b, docs/SPELL_FX.md "Every ability"), for the hero's beams that have
// no look of their own (bm.H null): a poison cone is a dense yellow-green jet out of the weapon widening into a bounded
// cone of miasma (its edges curling fume along the hitbox's sides, droplets streaking through it and staining the floor
// where they settle, flies and spores in it); an arcane cone is white light caught in a floating prism and spread into a
// white-hot cone whose outer edges split into a muted spectrum that fans apart with distance, prismatic shards
// glinting in it; a goo beam is a thick glossy stream sagging under its own weight, bulges pumping down it, highlights
// sliding along it, globs dripping off it every ~40 px and splatting on the floor, a gush at the hand, a splash crown
// and a spreading puddle where it lands. Used by spellfx_trap.js (which also uses emit()).
import { G } from '../state.js';
import { spawn, addDecal } from './vfx.js';
import { castOrigin } from './heldart.js';
import {
  glow, hot, star, floorGlow, floorPath, puffSprite, addFx, light, lowFx, easeOut, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, noise1, curl,
} from './fxkit.js';

const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const PI = Math.PI;
const HALF = 0.5; // the cone's hitbox half-angle (hazards.js BeamCh.fire)
const ray = (x, y, a, L) => (G.world ? G.world.map.rayLength(x, y, a, L) : L);
/** in fast, out over the channel's last moments */
const fadeOf = (bm, tin = 0.12, tout = 0.22) => clamp(Math.min(bm.t / tin, (bm.dur - bm.t) / tout), 0, 1);
const mine = (bm) => !bm.H && !bm.instant && bm.src && bm.src.isPlayer;
const hash = (n) => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- lights that shine through the dark
// Floor-level effects are drawn under the dungeon's darkness; their lights (a trap's glow, a mine's light, a stream's
// highlights) are queued here and drawn again on the emissive layer after it, so they read in the darkest rooms.
const glows = [];
let glowFx = null, lastEmit = 0;
export function emit(fn) {
  if (glows.length < 240) glows.push(fn);
  lastEmit = G.frame || 0;
  if (!glowFx) glowFx = addFx({ add: true, update() { if ((G.frame || 0) - lastEmit > 30) { glowFx = null; glows.length = 0; return false; } return true; },
    draw(ctx) { for (const f of glows) { f(ctx); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } glows.length = 0; } }, 'emissive');
}

// ---------------------------------------------------------------- the floor wedge a cone covers (walls stop each ray)
function wedge(bm, n = 10, f = 1, half = HALF) {
  const s = bm.src, p = new Path2D(), [x0, y0] = P(s.x, s.y);
  p.moveTo(x0, y0);
  for (let i = 0; i <= n; i++) { const a = bm.ang - half + (2 * half * i) / n, l = ray(s.x, s.y, a, bm.len) * f; p.lineTo(...P(s.x + Math.cos(a) * l, s.y + Math.sin(a) * l)); }
  p.closePath();
  return p;
}
/** a radial gradient on the floor ellipse round (x, y) px, radius R px: stops [[k, 'rgba()'], ...] */
function floorRadial(ctx, x, y, R, stops, a = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ISO);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  for (const [k, c] of stops) g.addColorStop(k, c);
  ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(-R, -R, R * 2, R * 2);
  ctx.restore();
}

// ---------------------------------------------------------------- poison: the jet and its miasma
const MIASMA = ['#3a5a14', '#2c4610', '#20340c', '#141f08'];
const MIASMA_LIT = ['#d8ff70', '#a0dc34', '#5a9a18', '#285a0c'];
const SPRAY = ['#f6ffb8', '#d0f448', '#86c424', '#3e7010'];
const swirl = (p, dt) => { const [cx, cy] = curl(p.x * 0.9 + p.max * 3, p.y * 0.9); p.vx += cx * dt * 5; p.vy += cy * dt * 5; };
const buzz = (p, dt) => { p.vx += rand(-1, 1) * 70 * dt; p.vy += rand(-1, 1) * 70 * dt; p.vz += rand(-1, 1) * 900 * dt; p.vz *= 0.9; };
let stains = 0, stainT = 0;
function settle(p) { // a droplet lands: a little ring, now and then a stain left on the floor
  if (p.z > 0.5 || p.vz > 0) return;
  spawn({ type: 'pop', x: p.x, y: p.y, z: 0, life: 0.35, size: 1, size1: 5, ramp: ['#c8f040', '#5a9a18'], w: 1.2, alpha: 0.75, add: true });
  const now = G.time || 0;
  if (now - stainT > 1 || now < stainT) { stainT = now; stains = 0; }
  if (stains < 14 && Math.random() < 0.3 && G.world && G.world.map.isFloor(p.x, p.y)) { stains++; addDecal(p.x, p.y, Math.random() < 0.5 ? '#3a6a12' : '#24440c', rand(0.12, 0.24), 'splat', 0.75); }
  return false;
}
function miasmaTick(bm, dt) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), L = bm.len, lo = lowFx();
  bm._m = (bm._m || 0) + dt * 60;
  while (bm._m >= 1) {
    bm._m -= 1; bm._n = (bm._n || 0) + 1;
    const n = bm._n;
    if (lo && n % 2) continue;
    if (n % 2) for (const lit of [false, true]) { // the miasma's volume, and a sick glow inside it
      const a = bm.ang + rand(-0.44, 0.44), sp = rand(4.6, 6.4), life = (L / sp) * rand(0.8, 1);
      spawn({ type: 'puff', x: ox + Math.cos(a) * 0.15, y: oy + Math.sin(a) * 0.15, z: oz - 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: -(oz - 12) / life, drag: 0.3, life,
        size: 4, size1: lit ? 12 + L * 2.2 : 15 + L * 2.6, ramp: lit ? MIASMA_LIT : MIASMA, alpha: lit ? 0.5 : 0.5, add: lit, v: randi(0, 3), rot: rand(TAU), vr: rand(-1.4, 1.4), upd: swirl });
    }
    { // the jet: dense and bright at the mouth, thinning fast
      const a = bm.ang + rand(-0.2, 0.2), sp = rand(6, 8);
      spawn({ type: 'puff', x: ox, y: oy, z: oz - 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: -rand(10, 30), drag: 1.6, life: rand(0.22, 0.32), size: 3, size1: rand(9, 13), ramp: SPRAY.slice(1), alpha: 0.42, add: true, v: randi(0, 3), rot: rand(TAU) });
    }
    if (!lo || n % 4 === 0) { // droplets streaking through it, arcing down and settling on the floor
      const a = bm.ang + rand(-0.46, 0.46), sp = rand(4, 7);
      spawn({ type: 'spark', x: ox, y: oy, z: oz - 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(0, 70), g: 300, drag: 0.4, life: 1.2, size: rand(1, 1.4), len: 5, ramp: ['#d8f450', '#a0d834', '#5a9a18'], hotV: 9999, add: true, upd: settle });
    }
    if (n % 3 === 0) { // flies riding the cloud
      const a = bm.ang + rand(-0.42, 0.42), sp = rand(2.5, 4.5);
      spawn({ type: 'spark', x: ox + Math.cos(a) * 0.5, y: oy + Math.sin(a) * 0.5, z: rand(12, 30), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2, life: rand(0.8, 1.2), size: 1.8, len: 3, stretch: 0.02, ramp: ['#0a0c04'], hotV: 9999, add: false, upd: buzz });
    }
    if (n % 3 === 1) { const a = bm.ang + rand(-0.46, 0.46), d = rand(0.3, 1) * L; spawn({ type: 'ember', x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, z: rand(4, 16), vz: rand(10, 24), drag: 0.5, life: rand(0.6, 1.1), size: rand(0.9, 1.3), ramp: ['#f4ffb8', '#b8ec48', '#4a8a14'], seed: rand(9), add: true }); }
  }
  if ((bm._n || 0) % 6 === 0) { light(s.x + Math.cos(bm.ang) * L * 0.5, s.y + Math.sin(bm.ang) * L * 0.5, L * 0.55, 0.75, 12, '#9ae030'); light(ox, oy, 1.4, 0.8, 16, '#c8f060'); }
  return true;
}
function miasmaDraw(ctx, bm) {
  const s = bm.src, k = fadeOf(bm), L = bm.len, t = bm.t, fp = floorPath(s.x, s.y, L + 0.5), reach = easeOut(Math.min(1, t / 0.28));
  const [mx, my] = P(s.x, s.y), Rp = L * R2PX * reach + 6;
  ctx.save();
  if (fp) ctx.clip(fp);
  ctx.save();
  ctx.clip(wedge(bm, 14, reach));
  // the floor it covers: a dark bed, then the sick light, densest at the mouth
  ctx.globalCompositeOperation = 'source-over';
  floorRadial(ctx, mx, my, Rp, [[0, 'rgba(8,18,4,0.55)'], [0.75, 'rgba(8,18,4,0.42)'], [1, 'rgba(8,18,4,0.1)']], k);
  ctx.globalCompositeOperation = 'lighter';
  floorRadial(ctx, mx, my, Rp, [[0, 'rgba(214,255,110,0.6)'], [0.16, 'rgba(160,226,56,0.42)'], [0.5, 'rgba(92,160,24,0.24)'], [0.88, 'rgba(60,112,14,0.16)'], [1, 'rgba(40,80,10,0.04)']], k);
  for (let i = 0; i < 7; i++) { // rolling lumps of fume along the floor, out to the lip
    const f = ((t * 0.9 + i / 7) % 1) * reach, a = bm.ang + noise1(i * 3.7 + t * 0.6, 4) * 0.42, [x, y] = P(s.x + Math.cos(a) * L * f, s.y + Math.sin(a) * L * f);
    const r = 6 + f * L * 6;
    ctx.globalAlpha = 0.42 * k * Math.sin(PI * f); ctx.drawImage(puffSprite('#6aac1c', i % 4), x - r, y - r * ISO, r * 2, r * 2 * ISO);
  }
  ctx.globalCompositeOperation = 'source-over'; // dark eddies mottling it: a gas with volume, not a flat wash
  for (let i = 0; i < 6; i++) {
    const f = ((t * 0.55 + i / 6 + 0.08) % 1) * reach, a = bm.ang + noise1(i * 5.1 + t * 0.5, 6) * 0.4, [x, y] = P(s.x + Math.cos(a) * L * f, s.y + Math.sin(a) * L * f);
    const r = 8 + f * L * 5;
    ctx.globalAlpha = 0.3 * k * Math.sin(PI * f); ctx.drawImage(puffSprite('#0c1a04', (i + 2) % 4), x - r, y - r * ISO, r * 2, r * 2 * ISO);
  }
  ctx.restore();
  // its edges: the hitbox's sides as curling fume lines, a dark hairline outside, fading toward the lip
  ctx.lineCap = 'round';
  for (const sd of [-1, 1]) {
    const a = bm.ang + sd * HALF, l = ray(s.x, s.y, a, L) * reach, nx = -Math.sin(a) * sd, ny = Math.cos(a) * sd, pts = [];
    for (let i = 0; i <= 10; i++) { const f = 0.08 + (i / 10) * 0.92, w = noise1(i * 0.8 - t * 4 + sd * 5, 3) * 0.13; pts.push(P(s.x + Math.cos(a) * l * f + nx * w, s.y + Math.sin(a) * l * f + ny * w)); }
    for (let i = 0; i < 10; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], f = i / 10, fa = k * Math.min(1, f * 4) * (1 - f * 0.55);
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#050a02'; ctx.globalAlpha = 0.45 * fa; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x0, y0 + 1.5); ctx.lineTo(x1, y1 + 1.5); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#b8f050'; ctx.globalAlpha = 0.6 * fa; ctx.lineWidth = Math.round(3 - f * 2);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    for (let j = 0; j < 4; j++) { // curls of fume rolling outward along the edge
      const f = (t * 0.7 + j / 4 + (sd > 0 ? 0.12 : 0)) % 1, [x, y] = P(s.x + Math.cos(a - sd * 0.06) * l * f, s.y + Math.sin(a - sd * 0.06) * l * f), r = 7 + f * 14;
      ctx.globalAlpha = 0.4 * k * Math.sin(PI * f); ctx.drawImage(puffSprite('#8ad030', (j + 1) % 4), x - r, y - r * ISO, r * 2, r * 2 * ISO);
    }
  }
  ctx.restore();
  // billows of it hanging in the air over the wedge: a dark body with a sick glow inside, rolling outward
  for (let i = 0; i < 8; i++) {
    const f = 0.15 + ((t * 0.5 + i / 8) % 1) * 0.85 * reach, a = bm.ang + noise1(i * 2.9 + t * 0.4, 8) * 0.36, l = Math.min(L * f, ray(s.x, s.y, a, L) - 0.3);
    if (l <= 0.2) continue;
    const [x, y] = P(s.x + Math.cos(a) * l, s.y + Math.sin(a) * l, 12 + 10 * (1 - f)), r = 8 + f * 16, fa = k * Math.sin(PI * Math.min(1, (f - 0.15) / 0.85));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.34 * fa; ctx.drawImage(puffSprite('#16280a', i % 4), x - r, y - r * 0.8, r * 2, r * 1.6);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * fa; ctx.drawImage(puffSprite('#7ab828', (i + 1) % 4), x - r * 0.7, y - r * 0.6, r * 1.4, r * 1.1);
  }
  // the jet in the air: a dense bright tongue out of the weapon, widening into the cone
  const [ox, oy, oz] = castOrigin(s, bm.ang), [ax, ay] = P(ox, oy, oz), jl = Math.min(1.8, L * 0.45);
  for (let j = 0; j < 3; j++) {
    const sw = 0.26 - j * 0.06, wob = noise1(t * 7 + j * 3.1, 7) * 0.08, far = jl * (1 - j * 0.18);
    const [lx, ly] = P(ox + Math.cos(bm.ang - sw + wob) * far, oy + Math.sin(bm.ang - sw + wob) * far, oz * 0.45), [rx, ry] = P(ox + Math.cos(bm.ang + sw + wob) * far, oy + Math.sin(bm.ang + sw + wob) * far, oz * 0.45);
    const [fx, fy] = P(ox + Math.cos(bm.ang + wob) * far * 1.08, oy + Math.sin(bm.ang + wob) * far * 1.08, oz * 0.42);
    const g = ctx.createLinearGradient(ax, ay, fx, fy);
    if (j === 0) { g.addColorStop(0, 'rgba(20,40,6,0.5)'); g.addColorStop(1, 'rgba(20,40,6,0)'); ctx.globalCompositeOperation = 'source-over'; }
    else { g.addColorStop(0, j === 2 ? 'rgba(226,250,140,0.6)' : 'rgba(190,236,64,0.6)'); g.addColorStop(0.45, 'rgba(130,200,36,0.35)'); g.addColorStop(1, 'rgba(70,130,16,0)'); ctx.globalCompositeOperation = 'lighter'; }
    ctx.globalAlpha = k; ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + lx) / 2, (ay + ly) / 2 - 2, lx, ly); ctx.quadraticCurveTo(fx, fy, rx, ry); ctx.quadraticCurveTo((ax + rx) / 2, (ay + ry) / 2 + 2, ax, ay); ctx.fill();
  }
  emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, ax, ay, 10, '#a8e040', 0.4 * k); hot(c, ax, ay, 2.6, '#f0ffb0', 0.85 * k); });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- arcane: the prism, its white cone and the split spectrum
const CORE = 0.32, BW = 0.06; // the white core's half-angle; each spectral band's width (3 a side, out to ~HALF)
const WARM = ['#ecd884', '#e8a068', '#d86876']; // muted: yellow, orange, red from the core outward
const COOL = ['#80d8c0', '#70a6e8', '#a280e0']; // muted: sea-green, blue, violet
function prismGeo(bm) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), d = 0.5;
  return { ox, oy, oz, cx: ox + Math.cos(bm.ang) * d, cy: oy + Math.sin(bm.ang) * d, cz: oz + 3 };
}
function prismTick(bm, dt) {
  const s = bm.src, L = bm.len, g = prismGeo(bm);
  bm._m = (bm._m || 0) + dt * 60;
  while (bm._m >= 1) {
    bm._m -= 1; bm._n = (bm._n || 0) + 1;
    if (bm._n % 2 || (lowFx() && bm._n % 4)) continue;
    const edge = Math.random() < 0.6, sd = Math.random() < 0.5 ? 1 : -1, i = randi(0, 2); // motes: in the bands' colours, or pale in the core
    const a = bm.ang + (edge ? sd * (CORE + (i + 0.5) * BW) : rand(-CORE, CORE) * 0.8), sp = rand(6, 8.5), l = ray(s.x, s.y, a, L), col = edge ? (sd > 0 ? WARM : COOL)[i] : '#f0eaff';
    spawn({ type: 'flake', x: g.cx, y: g.cy, z: g.cz, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: -((g.cz - 10) * sp) / Math.max(1, l), life: Math.max(0.1, (l - 0.5) / sp), size: rand(1.3, 2), long: 1.8, rot: rand(TAU), vr: rand(-14, 14), ramp: [col, col, '#3a2a6a'], add: true });
  }
  if (bm._n % 5 === 0) light(s.x + Math.cos(bm.ang) * L * 0.5, s.y + Math.sin(bm.ang) * L * 0.5, L * 0.55, 0.8, 14, '#e0d8ff');
  return true;
}
function prismDraw(ctx, bm) {
  const s = bm.src, k = fadeOf(bm, 0.1, 0.25), L = bm.len, t = bm.t, g = prismGeo(bm), reach = easeOut(Math.min(1, t / 0.16));
  const [ax, ay] = P(g.ox, g.oy, g.oz), [cx, cy] = P(g.cx, g.cy, g.cz), fp = floorPath(s.x, s.y, L + 0.5);
  const end = (a, f = 1, z = 10) => { const l = ray(s.x, s.y, a, L) * reach * f; return P(s.x + Math.cos(a) * l, s.y + Math.sin(a) * l, z * (1 - f * 0.6)); };
  const [mx, my] = P(s.x, s.y), Rp = L * R2PX * reach + 6;
  ctx.save();
  { // the floor under it: a dark bed, a pale wash, the spectrum's tints at the edges
    ctx.save(); if (fp) ctx.clip(fp); ctx.clip(wedge(bm, 14, reach));
    ctx.globalCompositeOperation = 'source-over';
    floorRadial(ctx, mx, my, Rp, [[0, 'rgba(6,4,26,0.4)'], [1, 'rgba(6,4,26,0.12)']], k);
    ctx.globalCompositeOperation = 'lighter';
    floorRadial(ctx, mx, my, Rp, [[0, 'rgba(200,190,240,0.32)'], [0.5, 'rgba(120,108,180,0.16)'], [1, 'rgba(60,50,110,0)']], k);
    for (const [sd, pal] of [[1, WARM], [-1, COOL]]) for (let i = 0; i < 3; i++) {
      const a = bm.ang + sd * (CORE + (i + 0.5) * BW), l = ray(s.x, s.y, a, L) * reach, [x, y] = P(s.x + Math.cos(a) * l * 0.7, s.y + Math.sin(a) * l * 0.7);
      floorGlow(ctx, x, y, 8 + l * 7, pal[i], 0.12 * k);
    }
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'lighter';
  const fl = (0.85 + 0.15 * noise1(t * 8, 2)) * k;
  const cone = (half, f, stops, a) => { // a cone of light from the prism to the walls
    const [fx, fy] = end(bm.ang, f), gr = ctx.createLinearGradient(cx, cy, fx, fy);
    for (const [q, c] of stops) gr.addColorStop(q, c);
    ctx.globalAlpha = a; ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(cx, cy);
    for (let i = 0; i <= 8; i++) ctx.lineTo(...end(bm.ang - half + (2 * half * i) / 8, f));
    ctx.closePath(); ctx.fill();
  };
  cone(CORE, 1, [[0, 'rgba(255,248,236,0.7)'], [0.12, 'rgba(236,228,255,0.46)'], [0.5, 'rgba(184,170,232,0.24)'], [1, 'rgba(110,96,180,0)']], fl);
  cone(0.11, 0.45, [[0, 'rgba(255,252,244,0.6)'], [0.4, 'rgba(255,246,232,0.22)'], [1, 'rgba(255,240,220,0)']], fl);
  ctx.lineCap = 'round'; ctx.strokeStyle = '#fff4e4'; // god-rays drifting inside the core
  for (let j = 0; j < 5; j++) {
    const a = bm.ang + noise1(t * 0.9 + j * 4.3, 5) * CORE * 0.85, f = 0.6 + 0.35 * hash(j), [fx, fy] = end(a, f), dx = fx - cx, dy = fy - cy;
    for (let q = 0; q < 3; q++) { ctx.globalAlpha = 0.22 * fl * (1 - q / 3); ctx.lineWidth = 2 - q * 0.5; ctx.beginPath(); ctx.moveTo(cx + dx * (q / 3), cy + dy * (q / 3)); ctx.lineTo(cx + dx * ((q + 1) / 3), cy + dy * ((q + 1) / 3)); ctx.stroke(); }
  }
  // the split: three muted bands at each edge, emerging out of the white with distance and fanning apart
  for (const [sd, pal] of [[1, WARM], [-1, COOL]]) for (let i = 0; i < 3; i++) {
    const a0 = bm.ang + sd * (CORE - 0.03 + i * BW + 0.01 * i), a1 = bm.ang + sd * (CORE - 0.03 + (i + 1) * BW + 0.004 * i), f0 = 0.08 + i * 0.08;
    const [n0x, n0y] = end(a0, f0), [n1x, n1y] = end(a1, f0), [e0x, e0y] = end(a0), [e1x, e1y] = end(a1), [mfx, mfy] = end((a0 + a1) / 2);
    const gr = ctx.createLinearGradient((n0x + n1x) / 2, (n0y + n1y) / 2, mfx, mfy);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.3, pal[i]); gr.addColorStop(0.85, pal[i]); gr.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.globalAlpha = 0.72 * (0.8 + 0.2 * noise1(t * 9 + i * 5.3 + sd, 6)) * k; ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(n0x, n0y); ctx.lineTo(e0x, e0y); ctx.lineTo(e1x, e1y); ctx.lineTo(n1x, n1y); ctx.closePath(); ctx.fill();
  }
  for (let j = 0; j < 6; j++) { // prismatic shards glinting in the light
    const ph = t * 5 + j * 0.41, cyc = Math.floor(ph), h = hash(cyc * 7 + j), off = (hash(cyc * 13 + j * 3) * 2 - 1) * (HALF - 0.02), u = 0.25 + 0.7 * h, life = ph - cyc;
    const ao = Math.abs(off), col = ao < CORE ? '#f4eeff' : (off > 0 ? WARM : COOL)[Math.min(2, Math.floor((ao - CORE) / BW))], [x, y] = end(bm.ang + off, u, 12);
    star(ctx, x, y, 4 + 3 * hash(cyc + j * 5), col, 0.75 * Math.sin(PI * life) * k, h * TAU);
  }
  // the white thread from the weapon into the prism
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d8c8ff'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.85 * k; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
  // the prism: a turning crystal, a lit face and a violet one, a dark edge
  const spin = t * 5, w = 5.5, h = 8, sx = Math.cos(spin) * w;
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.95 * k;
  const top = [cx, cy - h], bot = [cx, cy + h * 0.75], l0 = [cx - Math.abs(sx) - 1.5, cy], r0 = [cx + Math.abs(sx) + 1.5, cy], m0 = [cx + sx * 0.4, cy + 1];
  const face = (p, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(...p[0]); for (let i = 1; i < p.length; i++) ctx.lineTo(...p[i]); ctx.closePath(); ctx.fill(); };
  face([top, l0, bot, r0], '#1a0e3a');
  face([top, l0, m0], '#e8f0ff'); face([top, m0, r0], '#a890ff'); face([l0, bot, m0], '#7a5ad8'); face([m0, bot, r0], '#3a2490');
  ctx.globalCompositeOperation = 'lighter';
  star(ctx, cx, cy - 1, 9 + Math.sin(t * 13) * 1.5, '#e8d8ff', 0.6 * k, spin * 0.3);
  emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, cx, cy, 12, '#b8a8ff', 0.4 * k); hot(c, cx, cy - 1, 3, '#ffffff', 0.8 * k); });
  ctx.restore();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- acid: the sludge stream
const GOO = { ink: '#071440', under: '#0e2c7c', dark: '#1c4aac', body: '#3070dc', mid: '#62a2f8', lit: '#b8deff', hot: '#eef8ff' };
function streamPt(ox, oy, oz, ex, ey, u, sag) { // tiles + z along the sagging stream
  return [ox + (ex - ox) * u, oy + (ey - oy) * u, oz + (16 - oz) * u - sag * 4 * u * (1 - u)];
}
const sagOf = (L) => 6 + L * 1.2;
const pxLen = (ox, oy, ex, ey) => Math.hypot(isoX(ex, ey) - isoX(ox, oy), isoY(ex, ey) - isoY(ox, oy));
/** the drip points (~40 px apart) along the stream: [u, its cycle now] */
function drips(ox, oy, ex, ey, t) {
  const n = Math.max(2, Math.floor(pxLen(ox, oy, ex, ey) / 40)), out = [];
  for (let j = 0; j < n; j++) out.push([0.1 + ((j + 0.5) / n) * 0.82, t * (0.9 + 0.3 * hash(j)) + hash(j * 3 + 1)]);
  return out;
}
let gooSplats = 0, gooT = 0;
function globLand(p) {
  if (p.z > 0.5 || p.vz > 0) return;
  spawn({ type: 'pop', x: p.x, y: p.y, z: 0, life: 0.35, size: 1.5, size1: 8, ramp: [GOO.lit, GOO.mid], w: 1.5, alpha: 0.85 });
  for (let i = 0; i < 3; i++) { const a = rand(TAU), s = rand(0.4, 1.1); spawn({ type: 'spark', x: p.x, y: p.y, z: 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 80), g: 420, life: rand(0.2, 0.3), size: 1.4, len: 4, ramp: [GOO.lit, GOO.mid], hotV: 9999, add: false }); }
  const now = G.time || 0;
  if (now - gooT > 1 || now < gooT) { gooT = now; gooSplats = 0; }
  if (gooSplats < 6 && G.world && G.world.map.isFloor(p.x, p.y)) { gooSplats++; addDecal(p.x, p.y, '#1a3c96', rand(0.14, 0.24), 'splat', 0.8); }
  return false;
}
function sludgeTick(bm, dt) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), t = bm.t;
  bm._m = (bm._m || 0) + dt * 60;
  while (bm._m >= 1) {
    bm._m -= 1; bm._n = (bm._n || 0) + 1;
    const n = bm._n;
    if (lowFx() && n % 2) continue;
    if (n % 2) { // the gush at the hand: goo spitting out round the stream's root
      const a = bm.ang + rand(-0.7, 0.7), sp = rand(1, 2.4);
      spawn({ type: 'spark', x: ox, y: oy, z: oz - 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(10, 60), g: 420, drag: 0.6, life: rand(0.25, 0.4), size: rand(1.6, 2.3), len: 5, ramp: [GOO.lit, GOO.mid, GOO.body], hotV: 9999, add: false });
    }
    for (const [ex, ey] of bm.ends) {
      const L = Math.hypot(ex - ox, ey - oy), sag = sagOf(L);
      if (!bm._dr) bm._dr = {};
      drips(ox, oy, ex, ey, t).forEach(([u, cyc], j) => { // a glob lets go of the stream when its drip's cycle wraps
        const c = Math.floor(cyc);
        if (bm._dr[j] === undefined) bm._dr[j] = c;
        if (c > bm._dr[j]) {
          bm._dr[j] = c;
          const [x, y, z] = streamPt(ox, oy, oz, ex, ey, u, sag);
          if (!G.world || G.world.map.isFloor(x, y)) spawn({ type: 'spark', x, y, z: z - 8, vz: -15, g: 560, life: 1, size: 2.6, len: 7, ramp: [GOO.mid, GOO.body], hotV: 9999, add: false, upd: globLand });
        }
      });
      for (let j = 0; j < 2; j++) { // the splash where it lands
        const a = rand(TAU), sp = rand(0.6, 2.2);
        spawn({ type: 'spark', x: ex, y: ey, z: 10, vx: Math.cos(a) * sp - Math.cos(bm.ang) * 0.8, vy: Math.sin(a) * sp - Math.sin(bm.ang) * 0.8, vz: rand(60, 140), g: 460, drag: 0.5, life: rand(0.3, 0.45), size: rand(1.6, 2.4), len: 6, ramp: [GOO.lit, GOO.mid, GOO.body], hotV: 9999, add: false });
      }
      if (n % 8 === 0) spawn({ type: 'pop', x: ex + rand(-0.2, 0.2), y: ey + rand(-0.2, 0.2), z: 0, life: 0.45, size: 3, size1: 16, ramp: [GOO.lit, GOO.mid], w: 1.6, alpha: 0.85 });
      if (n % 20 === 0 && G.world && G.world.map.isFloor(ex, ey)) addDecal(ex + rand(-0.25, 0.25), ey + rand(-0.25, 0.25), '#1a3c96', rand(0.3, 0.45), 'splat');
      if (n % 3 === 0) { light(ex, ey, 1.8, 0.85, 14, '#5a9cff'); light((ox + ex) / 2, (oy + ey) / 2, 1.6, 0.5, 20, '#4a88f0'); }
    }
  }
  return true;
}
function sludgeDraw(ctx, bm, ax, ay, bx, by, ex, ey) {
  const s = bm.src, [ox, oy, oz] = castOrigin(s, bm.ang), t = bm.t, k = fadeOf(bm, 0.08, 0.15);
  const reach = easeOut(Math.min(1, t / 0.14)), L = Math.hypot(ex - ox, ey - oy), sag = sagOf(L), N = 24, Lpx = pxLen(ox, oy, ex, ey);
  const land = reach >= 1;
  // the puddle spreading where it lands (on the floor, under the stream)
  if (land) {
    const [px, py] = P(ex, ey), pr = (8 + 20 * Math.min(1, (t - 0.14) / 0.6)) * (0.4 + 0.6 * k), fp = floorPath(ex, ey, 1.4);
    ctx.save(); if (fp) ctx.clip(fp);
    ctx.globalCompositeOperation = 'source-over';
    const lobe = (r0, col, a, dx = 0, dy = 0) => {
      ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
      for (let i = 0; i <= 16; i++) { const an = (i / 16) * TAU, rr = r0 * (1 + 0.18 * noise1(i * 1.7 + t * 0.8, 3)); const X = px + dx + Math.cos(an) * rr, Y = py + dy + Math.sin(an) * rr * ISO; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.closePath(); ctx.fill();
    };
    lobe(pr + 3, GOO.mid, 0.3); lobe(pr + 1, GOO.ink, 0.55); lobe(pr, GOO.under, 0.85); lobe(pr * 0.78, GOO.dark, 0.85, -1, -0.5); lobe(pr * 0.5, GOO.body, 0.75, -2, -1);
    ctx.strokeStyle = GOO.lit; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(px - pr * 0.12, py - pr * 0.12 * ISO, pr * 0.66, pr * 0.66 * ISO, 0, PI * 1.1, PI * 1.65); ctx.stroke();
    ctx.lineWidth = 1; // ripples running out from where it lands
    for (let j = 0; j < 2; j++) { const q = (t * 1.6 + j * 0.5) % 1, rr = 4 + q * pr * 0.9; ctx.globalAlpha = 0.5 * (1 - q) * k; ctx.beginPath(); ctx.ellipse(px, py, rr, rr * ISO, 0, PI * 1.05, PI * 1.95); ctx.stroke(); }
    ctx.restore();
  }
  // the stream: a ribbon along the sagging curve, bulges pumping down it
  const left = [], right = [], mid = [];
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * reach, [x, y, z] = streamPt(ox, oy, oz, ex, ey, u, sag), [X, Y] = P(x, y, z);
    mid.push(X, Y);
  }
  for (let i = 0; i <= N; i++) {
    const j = Math.min(N, i + 1), h = Math.max(0, i - 1), tx = mid[j * 2] - mid[h * 2], ty = mid[j * 2 + 1] - mid[h * 2 + 1], tl = Math.hypot(tx, ty) || 1, u = (i / N) * reach;
    const ph = (u * Lpx) / 46 - t * 2.6, bulge = Math.pow(Math.max(0, Math.sin(ph * TAU)), 2) * 0.55; // peristalsis: bulges ~46 px apart, travelling out
    let w = (3.4 + 4.4 * Math.pow(u, 0.6)) * (1 + bulge) + noise1(u * 15 - t * 11, 4.1) * 0.8;
    if (u < 0.08) w += 3.5 * (1 - u / 0.08) * (0.8 + 0.2 * Math.sin(t * 19)); // the gush at the hand
    w *= 0.35 + 0.65 * k;
    left.push(mid[i * 2] - (ty / tl) * w, mid[i * 2 + 1] + (tx / tl) * w); right.push(mid[i * 2] + (ty / tl) * w, mid[i * 2 + 1] - (tx / tl) * w);
  }
  let up = 0; // 'left' is the upper edge (the lit side)
  for (let i = 0; i <= N; i++) up += left[i * 2 + 1] - right[i * 2 + 1];
  if (up > 0) for (let i = 0; i < left.length; i++) { const v = left[i]; left[i] = right[i]; right[i] = v; }
  const at = (i, f) => [mid[i * 2] + (left[i * 2] - mid[i * 2]) * f, mid[i * 2 + 1] + (left[i * 2 + 1] - mid[i * 2 + 1]) * f]; // f > 0 toward the top edge, < 0 the bottom
  const ribbon = (hiF, loF, col, a) => { // the band between the top edge scaled by hiF and the bottom one by loF
    ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
    for (let i = 0; i <= N; i++) ctx[i ? 'lineTo' : 'moveTo'](...at(i, hiF));
    for (let i = N; i >= 0; i--) ctx.lineTo(...at(i, -loF));
    ctx.closePath(); ctx.fill();
  };
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ribbon(1.22, 1.22, GOO.mid, 0.28 * k); // a translucent skin round it
  ribbon(1.06, 1.06, GOO.ink, 0.6);
  ribbon(1, 1, GOO.under, 0.95); // the dark underside
  ribbon(1, 0.45, GOO.dark, 0.95);
  ribbon(0.92, 0.05, GOO.body, 0.95); // the body, lit toward the top
  ribbon(0.82, -0.3, GOO.mid, 0.9);
  ctx.globalCompositeOperation = 'lighter';
  ribbon(0.72, -0.42, '#6aa8ff', 0.4 * k); // the core highlight band
  ctx.globalCompositeOperation = 'source-over'; // drips hanging off its underside, stretching till they let go
  for (const [u, cyc] of drips(ox, oy, ex, ey, t)) {
    if (u > reach) continue;
    const c = cyc - Math.floor(cyc), i = Math.min(N, Math.round((u / reach) * N)), [hx, hy0] = at(i, -0.95), hy = hy0 - 1, l = 2 + 9 * c * c, br = 1.5 + 1.4 * c;
    ctx.globalAlpha = 0.95 * k; ctx.fillStyle = GOO.ink; ctx.beginPath(); ctx.moveTo(hx - 2.4, hy); ctx.quadraticCurveTo(hx - 0.6, hy + l * 0.6, hx - br - 0.6, hy + l); ctx.arc(hx, hy + l, br + 0.6, PI, 0, true); ctx.quadraticCurveTo(hx + 0.6, hy + l * 0.6, hx + 2.4, hy); ctx.fill();
    ctx.fillStyle = GOO.body; ctx.beginPath(); ctx.moveTo(hx - 1.5, hy); ctx.quadraticCurveTo(hx - 0.3, hy + l * 0.6, hx - br, hy + l); ctx.arc(hx, hy + l, br, PI, 0, true); ctx.quadraticCurveTo(hx + 0.3, hy + l * 0.6, hx + 1.5, hy); ctx.fill();
    ctx.fillStyle = GOO.lit; ctx.fillRect(hx - br * 0.5, hy + l - br * 0.5, 1, 1);
  }
  ctx.strokeStyle = GOO.lit; ctx.lineWidth = 0.8; // bubbles carried along inside it
  for (let j = 0; j < 6; j++) {
    const u = (t * (0.5 + j * 0.09) + j * 0.17) % 1, i = Math.min(N, Math.round(u * N)), off = (j % 3 - 1) * 0.35;
    ctx.globalAlpha = 0.55 * k; ctx.beginPath(); ctx.arc(...at(i, off), 1 + (j % 2), 0, TAU); ctx.stroke();
  }
  // the specular highlights sliding down it (also on the emissive layer, so the stream reads in the dark)
  const spec = [];
  for (let j = 0; j < 6; j++) { const u = (t * 0.85 + j / 6 + 0.05 * hash(j)) % 1, i = Math.min(N - 2, Math.round(u * N)); spec.push([at(i, 0.55), at(i + 1, 0.58), at(i + 2, 0.55), 1 - Math.abs(u - 0.5)]); }
  const core = [];
  for (let i = 1; i < N; i++) core.push(...at(i, 0.5));
  const shine = (c, a) => {
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    c.strokeStyle = '#4a88f0'; c.globalAlpha = 0.3 * a; c.lineWidth = 2.4; c.beginPath();
    for (let i = 0; i < core.length; i += 2) c[i ? 'lineTo' : 'moveTo'](core[i], core[i + 1]);
    c.stroke();
    c.strokeStyle = GOO.hot;
    for (const [p0, p1, p2, f] of spec) { c.globalAlpha = 0.85 * a * (0.5 + 0.5 * f); c.lineWidth = 1.6; c.beginPath(); c.moveTo(...p0); c.lineTo(...p1); c.lineTo(...p2); c.stroke(); hot(c, p1[0], p1[1], 2.2, GOO.hot, 0.6 * a); }
  };
  shine(ctx, k);
  emit((c) => shine(c, 0.5 * k));
  if (land) { // the splash crown at the end: tapered goo fingers with drops at their tips
    const [hx, hy] = P(ex, ey, 6);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 7; i++) {
      const a = -PI / 2 + (i - 3) * 0.38 + noise1(t * 6 + i, 9) * 0.22, l = 8 + 7 * (0.5 + 0.5 * noise1(t * 8 + i * 2.3, 11)), tx = hx + Math.cos(a) * l, ty = hy + Math.sin(a) * l, nx = -Math.sin(a), ny = Math.cos(a);
      for (const [col, bw, al] of [[GOO.ink, 3.2, 0.8], [GOO.body, 2.2, 0.95], [GOO.mid, 1, 0.9]]) {
        ctx.fillStyle = col; ctx.globalAlpha = al * k; ctx.beginPath(); ctx.moveTo(hx + nx * bw, hy + ny * bw); ctx.lineTo(tx, ty); ctx.lineTo(hx - nx * bw, hy - ny * bw); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = GOO.mid; ctx.globalAlpha = 0.95 * k; ctx.beginPath(); ctx.arc(tx + Math.cos(a) * 2, ty + Math.sin(a) * 2, 1.4, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 0.95 * k; ctx.fillStyle = GOO.under; ctx.beginPath(); ctx.ellipse(hx, hy + 2, 8, 5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = GOO.body; ctx.beginPath(); ctx.ellipse(hx - 1, hy + 1, 6, 3.4, 0, 0, TAU); ctx.fill();
    emit((c) => { c.globalCompositeOperation = 'lighter'; glow(c, hx, hy + 2, 16, '#3a70e0', 0.35 * k); hot(c, hx - 2, hy, 2.4, GOO.hot, 0.75 * k); });
  }
  ctx.restore();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- hooks
export function beamTickHook(bm, dt) {
  if (!mine(bm)) return false;
  if (bm.cone) return bm.el === 'poison' ? miasmaTick(bm, dt) : bm.el === 'arcane' ? prismTick(bm, dt) : false;
  return bm.fx === 'slime' ? sludgeTick(bm, dt) : false;
}
export function coneDrawHook(ctx, bm) {
  if (!mine(bm)) return false;
  if (bm.el === 'poison') { miasmaDraw(ctx, bm); return true; }
  if (bm.el === 'arcane') { prismDraw(ctx, bm); return true; }
  return false;
}
export function beamDrawHook(ctx, bm, ax, ay, bx, by, ex, ey) {
  if (!mine(bm) || bm.cone || bm.fx !== 'slime') return false;
  sludgeDraw(ctx, bm, ax, ay, bx, by, ex, ey);
  return true;
}
