// The ground family (phase 2, docs/SPELL_FX.md "Every ability"): the area spells every class shares, each in its
// element's own material. Novas are fronts that end at walls (sonic pressure arcs, a gold ring of light, a dust wave,
// ghostly wisps, gusts, spikes, crackle, ink, liquid); zones, cyclones and walls by fx; fissures that open along their
// line (cracks heaving slabs, marching pressure arcs, a holy wave, saw blades, ice, goo); rains by what falls; strikes
// from above; and the non-fire ground bursts, pillars of light and void blasts. Hooked by fx/element through HOOKS
// (gfx/spellfx.js fxGen); a skill's own handler is always asked first.
import { G } from '../state.js';
import { camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { spawn, addDecal, ELEM, effects, Ring } from './vfx.js';
import { CLASS_SKILLS, SKILLS } from '../data/skills.js';
import { CLASSES } from '../data/classes.js';
import { colourSprites } from '../core/util.js';
import {
  glow, hot, star, streak, floorGlow, floorPath, puffSprite, drawBolt, forkBolt, jagPts, refractRing, noise2, runePath,
  addFx, light, hitStop, fxN, fxK, deep, easeOut, easeOut3, easeIn, lerp, mixHex, rand, randi, TAU, clamp, isoX, isoY, ISO, R2PX, HW, HH,
  HOSTILE,
} from './fxkit.js';
import { OPEN, addTiles, allOpen, rectClip, floorTiles } from './fxkit.js';
import { groundSlam, fireBlast, shockwave } from './spellfx_fire.js';
import { SHADOW } from './spellfx_arcane.js';

// ---------------------------------------------------------------- materials
// hot: the 2-4 px core, lit: the bright edge, body: the additive body (deep enough not to wash out), deep, ink: the dark bed
const MAT = {
  phys: { hot: '#fff6e6', lit: '#e8dcc4', body: '#a8967a', deep: '#4e4232', ink: '#120c08' },
  holy: { hot: '#fffbe6', lit: '#ffe596', body: '#f0a830', deep: '#8a5206', ink: '#1a0e02' },
  shadow: { hot: SHADOW.hot, lit: SHADOW.rim, body: '#1c6a66', deep: SHADOW.deep, ink: SHADOW.ink },
  arcane: { hot: '#ffe6fa', lit: '#ff7ae0', body: '#b03ad0', deep: '#4a0a50', ink: '#14041c', alt: '#3ee4ff' },
  blood: { hot: '#ffd8d8', lit: '#ff5060', body: '#b80e22', deep: '#560010', ink: '#1a0004' },
  acid: { hot: '#e8f4ff', lit: '#80bcff', body: '#2462d0', deep: '#0a1c5a', ink: '#020818' },
  poison: { hot: '#f0ffc0', lit: '#b8ff50', body: '#4a9a18', deep: '#16340a', ink: '#060e02' },
  light: { hot: '#f4f8ff', lit: '#b4d0ff', body: '#5b8cff', deep: '#1a2a80', ink: '#04061a' },
  cold: { hot: '#f4fcff', lit: '#bfe8ff', body: '#4a9ae0', deep: '#0a2a50', ink: '#06142a' },
  fire: { hot: '#fff0c0', lit: '#ffc050', body: '#f06a18', deep: '#7a1c06', ink: '#1a0602' },
};
const SONIC = { hot: '#f4f8ff', lit: '#d4e2f2', body: '#7a90b0', deep: '#2a3850', ink: '#06080e' }; // air under pressure
const GHOST = { hot: '#eafff8', lit: '#8ff5d8', body: '#2aa890', deep: '#0a4a40', ink: '#041210' }; // the ancestors' spirits
const WIND = { hot: '#ffffff', lit: '#eef2f4', body: '#b8c4ca', deep: '#5a646a', ink: '#14181c' };
const mat = (el) => MAT[el] || MAT.phys;
const elKey = (E) => { for (const k in ELEM) if (ELEM[k] === E) return k; return 'phys'; };
const DUST = ['#8a7864', '#766652', '#625444', '#4e4438'];
const SHARD = {
  ice: { foot: '#06142a', body: '#3f8fd8', edge: '#0a2446', lit: '#a8e0ff', tip: '#f4fcff' },
  acid: { foot: '#020818', body: '#2058c8', edge: '#06143a', lit: '#7ab8ff', tip: '#e0f0ff' },
  stone: { foot: '#0c0806', body: '#7a6e60', edge: '#1a140e', lit: '#c8bca8', tip: '#f0e8d8' },
  bone: { foot: '#0c0806', body: '#b4a486', edge: '#2a2014', lit: '#ece2c8', tip: '#fffaf0' },
  shadow: { foot: '#000000', body: '#0a1214', edge: '#000000', lit: '#1a4e4c', tip: SHADOW.rim },
  blood: { foot: '#1a0004', body: '#9a0c1c', edge: '#2a0006', lit: '#ff4a58', tip: '#ffd0d4' },
  arcane: { foot: '#12041a', body: '#7a1a9a', edge: '#200830', lit: '#ff7ae0', tip: '#ffe6fa' },
  holy: { foot: '#1a0e02', body: '#c8901a', edge: '#3a2404', lit: '#ffe08a', tip: '#fffbe6' },
};
const shardOf = (el) => ({ acid: SHARD.acid, shadow: SHARD.shadow, blood: SHARD.blood, arcane: SHARD.arcane, holy: SHARD.holy, cold: SHARD.ice, poison: SHARD.acid }[el] || SHARD.bone);

// ---------------------------------------------------------------- shared helpers
const P = (x, y, z = 0) => [isoX(x, y), isoY(x, y) - z];
const arr = (n, fn) => Array.from({ length: n }, (_, i) => fn(i, n));
const clsOf = (o) => (o && o.sk ? String(o.sk).split('.')[0] : '');
const astro = (o) => clsOf(o) === 'arcane_sorcerer'; // the Astronomer's sky is his own (gfx/cosmos.js)
// The floor's own mean colour: the grit samples of its tiles (gfx/grit.js read them when the atlas was built; no pixel
// reads here), else the biome's ambient. Stone heaved out of it is the same stone, a shade darker.
let toneW = null, toneC = null;
function floorTone() {
  const w = G.world;
  if (w && w === toneW && toneC) return toneC;
  const acc = [0, 0, 0];
  let n = 0;
  const g = w && w.grit;
  if (g && g.cols) for (const cols of g.cols.values()) if (cols) for (const c of cols) { acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; n++; }
  if (n) { toneW = w; return (toneC = acc.map((v) => v / n)); }
  const d = (w && w.biome && w.biome.ambient && w.biome.ambient.color) || '#8a7a68', h = parseInt(mixHex(d, '#5a4c40', 0.6).slice(1), 16);
  return [(h >> 16) & 255, (h >> 8) & 255, h & 255];
}
/** the floor's tone at value f (1 = the floor), as #hex */
const tone = (f, c = floorTone()) => '#' + c.map((v) => clamp(Math.round(v * f), 0, 255).toString(16).padStart(2, '0')).join('');
/** dust kicked up off this floor: lighter than the floor it rose from, darker as it settles */
const litDust = () => { const c = floorTone(); return [mixHex(tone(1.45, c), '#c8b8a0', 0.35), mixHex(tone(1.2, c), '#a89880', 0.3), mixHex(tone(1, c), '#8a7a66', 0.25), tone(0.85, c)]; };
function rocks() { // the floor's own stone: [shaded side, lit side, top] (the top ~3/4 of the floor's value)
  const c = floorTone();
  return [tone(0.3, c), tone(0.48, c), tone(0.8, c), tone(1.55, c)];
}
// a hero's telegraph / zone takes the class's colour (never the hostile red-orange); physical is never blue
const TINT = { dragoon: '#d8c08a', barbarian: '#ffb850', lancer: '#e8e4d4', rogue: '#e8a0b0', gunner: '#e0b870', boomerang_knight: '#9ce8d4' };
function tintOf(o, el) {
  const cls = clsOf(o);
  if (el && el !== 'phys' && MAT[el]) return MAT[el].lit;
  return TINT[cls] || (CLASSES[cls] && CLASSES[cls].color) || MAT.phys.lit;
}
/** (x, y) is floor the camera sees (not under a front wall's face) */
function seen(x, y) {
  const m = G.world && G.world.map;
  if (!m || !m.isFloor(x, y)) return false;
  const tx = Math.floor(x), ty = Math.floor(y), h = tileMask(m, tx, ty);
  return !(h & ((x - tx) - (y - ty) < 0 ? 1 : 2));
}
function boom(r, o = {}, kind = 'explode') {
  if (o.shake !== false) camera.shake(Math.min(12, 2 + r * 2.5 * (o.shakeMul ?? 1)));
  if (o.sound !== false) sfx(kind, Math.min(1, 0.45 + r * 0.22));
}
const done = (ctx) => { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; };
const hold = () => Math.floor((G.time || 0) * 24); // lightning re-jags on 2-3 frame holds
/** e.draw on the top layer (above bodies), e.floor under them */
function dual(e) {
  addFx(e, 'top');
  addFx({ add: false, update: () => e.t < e.end, draw: (ctx) => e.floor(ctx) }, 'ground');
  return e;
}

// rays from a centre: how far the floor runs at each of RN screen angles (index i = screen angle i/RN * TAU)
const RN = 48;
function reach(x, y, R) {
  const m = G.world && G.world.map, out = new Float32Array(RN);
  for (let i = 0; i < RN; i++) out[i] = m ? m.rayLength(x, y, (i / RN) * TAU - Math.PI / 4, R + 0.5) : R + 1;
  return out;
}
const reachAt = (rc, f) => rc[((Math.round((f / TAU) * RN) % RN) + RN) % RN];
/** like reach, but how far the floor the camera sees runs (a pool's outline stays clear of walls and wall faces), eroded
 *  by its neighbours so one ray slipping through a gap makes no spike */
function seenReach(x, y, R) {
  const raw = new Float32Array(RN), out = new Float32Array(RN);
  for (let i = 0; i < RN; i++) { let d = 0; while (d < R + 0.4) { const [px, py] = at(x, y, (i / RN) * TAU, d + 0.12); if (!seen(px, py)) break; d += 0.12; } raw[i] = d; }
  for (let i = 0; i < RN; i++) out[i] = Math.min(raw[(i + RN - 1) % RN], raw[i], raw[(i + 1) % RN]);
  return out;
}
/** a tile point at screen angle f, d tiles out */
const at = (x, y, f, d) => [x + Math.cos(f - Math.PI / 4) * d, y + Math.sin(f - Math.PI / 4) * d];
/** a floor ring of R tiles round (cx, cy) px from screen angle a0 to a1, traced only where the floor reaches that far
 *  (so a front ends at a wall, never runs along its base); wob(f): a radius factor */
function ringPath(ctx, cx, cy, R, rc, a0 = 0, a1 = TAU, wob = null) {
  const Rp = R * R2PX, steps = Math.max(3, Math.ceil(((a1 - a0) / TAU) * 72));
  let on = false;
  ctx.beginPath();
  for (let j = 0; j <= steps; j++) {
    const f = a0 + ((a1 - a0) * j) / steps;
    if (R > reachAt(rc, f) + 0.05) { on = false; continue; }
    const rr = Rp * (wob ? wob(f) : 1), px = cx + Math.cos(f) * rr, py = cy + Math.sin(f) * rr * ISO;
    if (on) ctx.lineTo(px, py); else { ctx.moveTo(px, py); on = true; }
  }
}
/** a front's edge: thick on the near side, thinner at the back (whole-pixel widths) */
function edge(ctx, cx, cy, R, rc, w, wob = null) {
  ctx.lineWidth = Math.max(1, Math.round(w)); ringPath(ctx, cx, cy, R, rc, 0.3, Math.PI - 0.3, wob); ctx.stroke();
  ctx.lineWidth = Math.max(1, Math.round(w * 0.55)); ringPath(ctx, cx, cy, R, rc, Math.PI - 0.3, TAU + 0.3, wob); ctx.stroke();
}
/** a curtain standing on a ring: the ring stroked again higher each pass, fading as it rises (light, dust, ink, liquid) */
function curtain(ctx, cx, cy, R, rc, h, col, a, w = 2, wob = null) {
  const n = Math.max(3, Math.round(h / 2.5));
  ctx.strokeStyle = col; ctx.lineWidth = w;
  for (let j = 1; j <= n; j++) { const u = j / n; ctx.globalAlpha = a * (1 - u) * (1 - u); ringPath(ctx, cx, cy - u * h, R, rc, 0, TAU, wob); ctx.stroke(); }
}
// The seen floor of the room: the floor joined to the centre (fxkit floorPath) less the floor right at a front wall's foot,
// which the wall stands over on screen (OCC: the tiles whose wall covers a floor tile there, and the half of its diamond:
// 1 the left, 2 the right, 3 both). A ring, a pool or a crack drawn there would show on the wall's face.
const OCC = [[0, 1, 1], [1, 0, 2], [1, 1, 3], [1, 2, 1], [2, 1, 2], [2, 2, 3]];
let visW = null, visMap = null, visM = null;
const visCache = new Map();
function tileMask(m, tx, ty) {
  if (G.world !== visW || m !== visMap) { visW = G.world; visMap = m; visM = new Uint8Array(m.w * m.h); visCache.clear(); }
  if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return 3;
  const k = ty * m.w + tx;
  if (!visM[k]) { let h = m.isFloor(tx + 0.5, ty + 0.5) ? 0 : 3; for (const [a, b, q] of OCC) if (!(h & q) && !m.isFloor(tx + a + 0.5, ty + b + 0.5)) h |= q; visM[k] = 1 + h; }
  return visM[k] - 1;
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
// The ground layer is drawn after the walls, and a wall stands ~92 world px over the floor behind it on screen: a mark on
// that floor would paint over the wall's face and crown. wallBoxes: the wall blocks (void tiles beside the floor) that
// stand over the floor within r of (x, y), merged into runs, as their screen silhouettes (cached, world px); noWalls clips
// them all out (walls that overlap on screen go in clips of their own: evenodd would let their overlap back in).
const WALL_H = 92;
let boxW = null;
const boxCache = new Map();
function wallBoxes(x, y, r) {
  const w = G.world, m = w && w.map;
  if (!m || m.sheer) return [];
  if (w !== boxW) { boxW = w; boxCache.clear(); }
  const key = `${Math.round(x * 2)},${Math.round(y * 2)},${Math.round(r * 2)}`;
  let out = boxCache.get(key);
  if (out) return out;
  const wall = (a, b) => { if (!m.inb(a, b) || m.t[b * m.w + a] === 1) return false; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (m.tile(a + i, b + j) === 1) return true; return false; };
  const cover = new Set(), R = Math.ceil(r + 1.5), cx = Math.floor(x), cy = Math.floor(y), lim = (r + 1.2) * (r + 1.2);
  for (let ty = cy - R; ty <= cy + R; ty++) for (let tx = cx - R; tx <= cx + R; tx++) {
    if ((tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 > lim || m.tile(tx, ty) !== 1) continue;
    for (let d = 1; d <= 7; d++) for (const sx of d % 2 ? [-1, 1] : [0]) { // the blocks in front whose silhouette reaches this tile
      const a = (tx + ty + d + tx - ty + sx) / 2, b = (tx + ty + d - (tx - ty + sx)) / 2;
      if (wall(a, b)) cover.add(b * m.w + a);
    }
  }
  const groups = [], used = new Set(), ids = [...cover].sort((p, q) => p - q);
  for (const id of ids) { // runs along x first, then the single blocks joined down y
    if (used.has(id)) continue;
    const a0 = id % m.w, b0 = (id - a0) / m.w;
    let a1 = a0, b1 = b0;
    while (cover.has(b0 * m.w + a1 + 1) && !used.has(b0 * m.w + a1 + 1)) a1++;
    if (a1 === a0) while (cover.has((b1 + 1) * m.w + a0) && !used.has((b1 + 1) * m.w + a0) && !cover.has((b1 + 1) * m.w + a0 + 1) && !cover.has((b1 + 1) * m.w + a0 - 1)) b1++;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) used.add(b * m.w + a);
    const [lx, ly] = P(a0, b1 + 1), [bx, by] = P(a1 + 1, b1 + 1), [rx, ry] = P(a1 + 1, b0), [tx, ty] = P(a0, b0);
    const bb = [lx - 2, ty - WALL_H - 2, rx + 2, by + 2];
    let gr = groups.find((g) => g.bb.every((o) => o[2] < bb[0] || o[0] > bb[2] || o[3] < bb[1] || o[1] > bb[3]));
    if (!gr) { gr = { bb: [], p: new Path2D() }; gr.p.rect(-1e6, -1e6, 2e6, 2e6); groups.push(gr); }
    gr.bb.push(bb);
    const pth = gr.p;
    pth.moveTo(lx - 0.5, ly); pth.lineTo(bx, by + 0.5); pth.lineTo(rx + 0.5, ry); pth.lineTo(rx + 0.5, ry - WALL_H); pth.lineTo(tx, ty - WALL_H); pth.lineTo(lx - 0.5, ly - WALL_H); pth.closePath();
  }
  if (boxCache.size > 96) boxCache.clear();
  boxCache.set(key, (out = groups.map((g) => g.p)));
  return out;
}
function noWalls(ctx, x, y, r) { for (const p of wallBoxes(x, y, r)) ctx.clip(p, 'evenodd'); }
/** draw fn(ctx) clipped to the seen floor of the room within r tiles of (x, y), out from under the walls in front */
const roomClips = new Map();
let roomClipMap = null;
function onRoom(ctx, x, y, r, fn) {
  const m = G.world && G.world.map;
  ctx.save();
  if (m) {
    if (roomClipMap !== m) { roomClipMap = m; roomClips.clear(); }
    const key = `${Math.round(x * 4)},${Math.round(y * 4)},${Math.round(r * 4)}`;
    let p = roomClips.get(key);
    if (!p) {
      if (visPath(x, y, r) === OPEN) p = OPEN;
      else { const T = floorTiles(x, y, r); p = visRect(m, x, y, r, T); if (!p) { p = new Path2D(); visTiles(p, m, x, y, r, T); } } // the joined floor and the seen floor in one clip
      if (roomClips.size > 96) roomClips.clear();
      roomClips.set(key, p);
    }
    if (p !== OPEN) ctx.clip(p);
    noWalls(ctx, x, y, r);
  }
  fn(ctx); ctx.restore();
}
/** a splash column of goo: a tapering neck, a drop swelling at its tip, a gloss down one side */
function goo(ctx, x, y, h, w, lx, M, a) {
  if (h < 2 || a <= 0.02) return;
  const tx = x + lx, ty = y - h, r = Math.max(1.2, w * 0.8);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.25 + lx * 0.5, y - h * 0.5, tx - r * 0.45, ty + r); ctx.lineTo(tx + r * 0.45, ty + r); ctx.quadraticCurveTo(x + w * 0.25 + lx * 0.5, y - h * 0.5, x + w, y); ctx.closePath();
  ctx.fillStyle = M.body; ctx.fill(); ctx.strokeStyle = M.ink; ctx.stroke();
  ctx.beginPath(); ctx.arc(tx, ty + r * 0.3, r, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.6 * a;
  ctx.beginPath(); ctx.moveTo(x - w * 0.45, y - 1); ctx.quadraticCurveTo(x - w * 0.05 + lx * 0.5, y - h * 0.5, tx - r * 0.25, ty + r); ctx.stroke();
  ctx.fillStyle = M.hot; ctx.globalAlpha = 0.9 * a; ctx.fillRect(Math.round(tx - r * 0.45), Math.round(ty), 1, 1);
}
/** spikes, crystals, thorns batched in four passes (a dark foot, the body outlined, the lit face, the tip) */
const shardPaths = () => [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
function shard(S, x, y, h, w, lx = 0, ly = 0) {
  if (h < 1.2) return;
  const tx = x + lx, ty = y - h + ly, f = Math.min(0.42, 2.6 / Math.max(1, h));
  S[0].moveTo(x + w * 1.6 + 0.5, y + 0.6); S[0].ellipse(x, y + 0.6, w * 1.6 + 0.5, w * 0.6 + 0.4, 0, 0, TAU);
  S[1].moveTo(x - w, y); S[1].lineTo(tx, ty); S[1].lineTo(x + w, y); S[1].closePath();
  S[2].moveTo(x - w, y); S[2].lineTo(tx, ty); S[2].lineTo(x + w * 0.1, y); S[2].closePath();
  S[3].moveTo(lerp(tx, x - w, f), lerp(ty, y, f)); S[3].lineTo(tx, ty); S[3].lineTo(lerp(tx, x + w, f), lerp(ty, y, f)); S[3].closePath();
}
function fillShards(ctx, S, a, C) {
  if (a <= 0.01) return;
  ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 1; ctx.lineJoin = 'miter';
  ctx.globalAlpha = 0.5 * a; ctx.fillStyle = C.foot; ctx.fill(S[0]);
  ctx.globalAlpha = 0.95 * a; ctx.fillStyle = C.body; ctx.fill(S[1]);
  ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = C.edge; ctx.stroke(S[1]);
  ctx.globalAlpha = 0.9 * a; ctx.fillStyle = C.lit; ctx.fill(S[2]);
  ctx.globalAlpha = a; ctx.fillStyle = C.tip; ctx.fill(S[3]);
  ctx.globalAlpha = 1;
}
/** an extruded block on the floor: footprint corners c ([x, y] tiles, either winding), top corner heights z (px); the
 *  faces turned to the camera shaded by the light from the upper left, the top lit, a dark outline */
function slab(ctx, c, z, cols, a = 1) {
  if (a <= 0.01) return;
  let mx = 0, my = 0;
  for (const [x, y] of c) { mx += x / c.length; my += y / c.length; }
  const S = c.map(([x, y]) => [isoX(x, y), isoY(x, y)]);
  ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 1; ctx.strokeStyle = '#0a0705'; ctx.lineJoin = 'miter';
  ctx.globalAlpha = a;
  for (let i = 0; i < c.length; i++) {
    const j = (i + 1) % c.length, [x0, y0] = c[i], [x1, y1] = c[j];
    let nx = y1 - y0, ny = x0 - x1;
    if (nx * ((x0 + x1) / 2 - mx) + ny * ((y0 + y1) / 2 - my) < 0) { nx = -nx; ny = -ny; }
    if (nx + ny <= 0.001) continue; // turned away from the camera
    ctx.fillStyle = ny > nx ? cols[1] : cols[0];
    ctx.beginPath(); ctx.moveTo(S[i][0], S[i][1]); ctx.lineTo(S[j][0], S[j][1]); ctx.lineTo(S[j][0], S[j][1] - z[j]); ctx.lineTo(S[i][0], S[i][1] - z[i]); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  ctx.beginPath();
  S.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y - z[i]));
  ctx.closePath(); ctx.fillStyle = cols[2]; ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = cols[3] || mixHex(cols[2], '#ffffff', 0.45); ctx.beginPath(); // the top's lit rim: its far edges, catching the light
  for (let i = 0; i < c.length; i++) {
    const j = (i + 1) % c.length, [x0, y0] = c[i], [x1, y1] = c[j];
    let nx = y1 - y0, ny = x0 - x1;
    if (nx * ((x0 + x1) / 2 - mx) + ny * ((y0 + y1) / 2 - my) < 0) { nx = -nx; ny = -ny; }
    if (nx + ny < 0) { ctx.moveTo(S[i][0], S[i][1] - z[i] + 1); ctx.lineTo(S[j][0], S[j][1] - z[j] + 1); }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}
// a vertical shaft of light (pillars, spotlights, holy walls): bright at its foot, gone at its top, soft at the sides
const shaftSprite = colourSprites(24, 64, (x, r, g, b) => {
  for (let i = 0; i < 64; i++) {
    const side = Math.pow(Math.sin((Math.PI * (i + 0.5)) / 64), 1.8), gr = x.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, `rgba(${r},${g},${b},0)`); gr.addColorStop(0.5, `rgba(${r},${g},${b},${0.5 * side})`); gr.addColorStop(1, `rgba(${r},${g},${b},${side})`);
    x.fillStyle = gr; x.fillRect(i, 0, 1, 64);
  }
});
const dustPuff = (x, y, s = 1, vx = 0, vy = 0, a = 0.38, ramp = DUST) => spawn({ type: 'puff', x, y, z: rand(0, 3), vx, vy, vz: rand(4, 14), drag: 3, life: rand(0.4, 0.75), size: 3 * s, size1: 8 * s, ramp, alpha: a, v: randi(0, 3), rot: rand(TAU), sq: 0.6 });
const mote = (x, y, z, cols, vz = 26, life = 0.9) => spawn({ type: 'ember', x, y, z, vx: rand(-0.15, 0.15), vy: rand(-0.15, 0.15), vz: vz * rand(0.6, 1.3), drag: 1, life: life * rand(0.7, 1.2), size: rand(0.6, 1), ramp: cols, add: true, fl: 9, seed: rand(9) });
// bits: round pebbles and droplets of our own (vfx's dots and flakes are flat squares and diamonds: confetti), lit from the
// upper left, a shadow under each; pebbles bounce once and settle, droplets splash where they land
const BITS = [];
let bitsFx = null;
function bit(o) {
  if (BITS.length > 260) return;
  if (!bitsFx || bitsFx.w !== G.world || !effects.includes(bitsFx)) { BITS.length = 0; bitsFx = addFx({ w: G.world, add: false, update: bitsUpdate, draw: bitsDraw }); }
  o.t = 0; BITS.push(o);
}
function bitsUpdate(dt) {
  const m = G.world && G.world.map;
  for (let i = BITS.length - 1; i >= 0; i--) {
    const b = BITS[i];
    b.t += dt;
    if (b.rest != null) { if ((b.rest -= dt) <= 0) BITS.splice(i, 1); continue; }
    b.vz -= b.g * dt; b.z += b.vz * dt;
    const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
    if (m && !m.isFloor(nx, ny)) { b.vx *= -0.3; b.vy *= -0.3; } else { b.x = nx; b.y = ny; }
    if (b.z <= 0) {
      b.z = 0;
      if (b.kind === 'drop') { BITS.splice(i, 1); if (b.splash !== false && Math.random() < 0.7) pop(b.x, b.y, b.r * 1.2, [b.hi, b.col], 1); if (b.land) b.land(b); continue; }
      if (b.vz < -50 && !b.hop) { b.hop = true; b.vz *= -0.32; b.vx *= 0.45; b.vy *= 0.45; } else b.rest = rand(0.12, 0.3);
    }
    if (b.t > 3) BITS.splice(i, 1);
  }
  if (!BITS.length) bitsFx = null;
  return BITS.length > 0;
}
function bitsDraw(ctx) {
  ctx.globalCompositeOperation = 'source-over';
  for (const b of BITS) {
    const [x, y] = P(b.x, b.y), a = b.rest != null ? Math.min(1, b.rest / 0.12) : 1, r = b.r, sy = y - b.z;
    ctx.globalAlpha = 0.32 * a * clamp(1 - b.z / 70, 0.15, 1); ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(x, y + 0.5, r * 1.1, r * 0.45, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = a; ctx.fillStyle = b.col; ctx.beginPath();
    if (b.kind === 'drop') { const st = clamp(Math.abs(b.vz) / 220, 0, 0.8); ctx.ellipse(x, sy - st * r * 0.6, r * (1 - st * 0.25), r * (1 + st), 0, 0, TAU); } // stretched along its fall
    else ctx.arc(x, sy - r * 0.3, r, 0, TAU);
    ctx.fill();
    if (b.kind !== 'drop') { ctx.fillStyle = b.lit; ctx.beginPath(); ctx.arc(x - r * 0.25, sy - r * 0.55, r * 0.6, 0, TAU); ctx.fill(); }
    ctx.fillStyle = b.hi; ctx.globalAlpha = 0.9 * a; ctx.fillRect(Math.round(x - r * 0.5), Math.round(sy - r * 0.9), 1, 1);
  }
  done(ctx);
}
const chip = (x, y, cols, vx = 0, vy = 0, up = 1) => bit({ kind: 'stone', x, y, z: 2, vx: vx + rand(-0.6, 0.6), vy: vy + rand(-0.6, 0.6), vz: rand(60, 130) * up, g: 520, r: rand(0.8, 1.4), col: cols[0], lit: cols[1] || cols[0], hi: cols[3] || cols[2] || cols[1] || cols[0] });
const hiOf = new Map();
const drop = (x, y, col, vx, vy, vz = 70, r = rand(0.8, 1.3)) => { let hi = hiOf.get(col); if (!hi) hiOf.set(col, (hi = mixHex(col, '#ffffff', 0.7))); bit({ kind: 'drop', x, y, z: 3, vx, vy, vz: vz * rand(0.6, 1.3), g: 420, r, col, hi }); };
const pop = (x, y, s, ramp, w = 1.2) => spawn({ type: 'pop', x, y, z: 1, life: 0.28, size: s, size1: s * 3, ramp, add: true, w });

// ================================================================ novas
// The front reaches the hitbox radius when the damage does, stays a beat as a faint ring there, ends at walls.
const NOVA_FX = { sonic: 'sonic', drum: 'sonic', note: 'sonic', holy: 'holy', spirit: 'spirit', wind: 'wind', spike: 'spike', lightning: 'electric', storm: 'electric' };
const BY_EL = { phys: 'shock', holy: 'holy', shadow: 'shadow', arcane: 'arcane', poison: 'splash', acid: 'splash', blood: 'splash', light: 'electric' };
function novaStyle(fx, el) {
  if (fx === 'shock') return el === 'phys' ? 'shock' : el === 'holy' ? 'sonic' : BY_EL[el] || null;
  if (NOVA_FX[fx]) return NOVA_FX[fx];
  return fx === 'nova' || fx === 'void' || fx === 'blood' ? BY_EL[el] || null : null;
}
function novaMat(style, el) {
  if (style === 'sonic') return el === 'holy' || el === 'fire' || el === 'light' ? MAT[el] : SONIC;
  if (style === 'spirit') return el === 'arcane' ? GHOST : mat(el);
  if (style === 'wind') return el === 'cold' ? MAT.cold : WIND;
  return mat(el);
}
class Nova {
  constructor(o) { // { x, y, r, dur, style, M, foe, pull, el, tail }
    Object.assign(this, { t: 0, add: false, seed: rand(60), tail: 0.3, dust: 1 }, o);
    this.end = this.dur + this.tail;
    this.rc = reach(this.x, this.y, this.r);
    const S = this.style, r = this.r;
    if (S === 'spirit') this.w = arr(fxN(clamp(Math.round(8 + r * 2.5), 10, 20)), (i, AN) => ({ f: ((i + rand(-0.3, 0.3)) / AN) * TAU, sp: rand(0.82, 1.05), ph: rand(TAU), amp: rand(0.1, 0.26), w: rand(2.2, 3.4), z: rand(8, 18) }));
    if (S === 'wind') this.g = arr(fxN(clamp(Math.round(10 + r * 3.5), 12, 28)), (i, AN) => ({ f: ((i + rand(-0.4, 0.4)) / AN) * TAU, span: rand(0.32, 0.62), dr: rand(-0.4, 0.02), w: rand(1.6, 3), sp: rand(0.8, 1.5) }));
    if (S === 'spike') {
      const K = fxN(clamp(Math.round(r * 7), 12, 32)) + 4;
      this.sp = [];
      for (let i = 0; i < K; i++) {
        const f = ((i + rand(-0.3, 0.3)) / K) * TAU, inner = i % 3 === 2, d = r * (inner ? rand(0.45, 0.7) : rand(0.84, 0.98));
        if (d > reachAt(this.rc, f) - 0.1) continue;
        this.sp.push({ f, d, h: rand(18, 28) * (inner ? 0.7 : 1) * clamp(0.7 + r * 0.08, 0.8, 1.15), w: rand(3, 4.4), lean: rand(0.12, 0.35), hold: rand(0.22, 0.34), tb: this.dur * (1 - Math.sqrt(Math.max(0, 1 - d / r))), up: false });
      }
      this.C = shardOf(this.el);
    }
    if (S === 'holy' || S === 'arcane') this.gl = arr(S === 'holy' ? 8 : 10, (i, AN) => ({ f: (i / AN) * TAU + rand(-0.2, 0.2), ph: rand(TAU), s: rand(0.7, 1.1) }));
    if (S === 'electric') { this.hd = -1; this.bolts = []; }
  }
  R(t = this.t) { return this.pull ? this.r * (1 - 0.82 * easeOut(clamp(t / this.dur, 0, 1))) : this.r * easeOut(clamp(t / this.dur, 0, 1)); }
  fade() { return this.t < this.dur ? Math.min(1, this.t / 0.04 + 0.3) : Math.max(0, 1 - (this.t - this.dur) / this.tail); }
  update(dt) {
    this.t += dt;
    const R = this.R(), S = this.style;
    if (this.t < this.dur) {
      const rate = { shock: 30, sonic: 12, wind: 14, spike: 0, splash: 18, shadow: 12, holy: 12, arcane: 9, electric: 12, spirit: 4 }[S] * (0.6 + Math.min(this.r, 5) * 0.35) * this.dust * (G.touch ? 0.5 : 1);
      let n = Math.random() < dt * rate ? 1 + (Math.random() < 0.4) : 0;
      while (n-- > 0) this.emit(R);
    }
    if (S === 'spike') for (const s of this.sp) if (!s.up && this.t >= s.tb) { // a spike breaks the floor
      s.up = true;
      const [x, y] = at(this.x, this.y, s.f, s.d);
      if (Math.random() < 0.5) { if (this.el === 'acid') pop(x, y, 2, [MAT.acid.hot, MAT.acid.lit]); else chip(x, y, rocks()); }
    }
    if (this.t < this.dur + 0.08) light(this.x, this.y, 1.5 + Math.min(R, 6) * 1.2, (S === 'shock' || S === 'wind' ? 0.35 : S === 'shadow' ? 0.4 : 0.9) * this.fade(), 20, this.M.lit);
    return this.t < this.end;
  }
  emit(R) { // material kicked up at the front's foot
    const f = rand(TAU);
    if (R > reachAt(this.rc, f) - 0.05 || R < 0.3) return;
    const [x, y] = at(this.x, this.y, f, R), q = f - Math.PI / 4, ox = Math.cos(q), oy = Math.sin(q), M = this.M;
    switch (this.style) {
      case 'shock': dustPuff(x, y, 1.1, ox * 1.1, oy * 1.1, 0.4); if (Math.random() < 0.55) chip(x, y, rocks(), ox * 1.6, oy * 1.6); break;
      case 'sonic': dustPuff(x, y, 0.9, ox * 1.4, oy * 1.4, 0.24); if (M !== SONIC) mote(x, y, 6, [M.hot, M.lit, M.body], 30, 0.6); break;
      case 'wind': dustPuff(x, y, 0.9, ox * 1.2 - oy * 1.6, oy * 1.2 + ox * 1.6, 0.22);
        if (Math.random() < 0.5) spawn({ type: 'flake', x, y, z: rand(2, 10), vx: ox * 2.4 - oy * 2, vy: oy * 2.4 + ox * 2, vz: rand(25, 60), g: 70, drag: 1.4, life: rand(0.6, 1), size: rand(1.3, 2), long: 1.6, ramp: Math.random() < 0.5 ? ['#7a8a3a', '#5a6a2a'] : ['#9a7a4a', '#6a5232'], rot: rand(TAU), vr: rand(-9, 9) });
        break;
      case 'splash': drop(x, y, Math.random() < 0.5 ? M.body : M.lit, ox * 1.8, oy * 1.8); if (Math.random() < 0.4) pop(x, y, 2.2, [M.hot, M.lit]); break;
      case 'shadow': spawn({ type: 'puff', x, y, z: rand(1, 5), vx: ox * 0.6, vy: oy * 0.6, vz: rand(8, 18), drag: 2, life: rand(0.5, 0.9), size: 4, size1: 10, ramp: [M.deep, '#0a1416', M.ink], alpha: 0.4, v: randi(0, 3), rot: rand(TAU), sq: 0.7 });
        if (Math.random() < 0.4) mote(x, y, 4, [M.hot, M.lit, M.body], 20, 0.6); break;
      case 'holy': mote(x, y, 3, [M.hot, M.lit, M.body], 34, 0.9); break;
      case 'arcane': mote(x, y, 4, [M.hot, Math.random() < 0.5 ? M.lit : M.alt, M.body], 26, 0.6); break;
      case 'electric': spawn({ type: 'spark', x, y, z: 3, vx: ox * rand(2, 5), vy: oy * rand(2, 5), vz: rand(20, 80), g: 300, drag: 1, life: rand(0.12, 0.22), size: 1, ramp: [M.lit, M.body], add: true, hot: M.hot, hotV: 180 }); break;
      case 'spirit': mote(x, y, 12, [M.hot, M.lit, M.body], 14, 0.7); break;
    }
  }
  floor(ctx) { // the ring on the floor (clipped), drawn under the bodies
    const S = this.style;
    if (S === 'spirit' || S === 'spike') return this.thin(ctx);
    const [cx, cy] = P(this.x, this.y), R = this.R(), f = this.fade(), k = clamp(this.t / this.dur, 0, 1), rc = this.rc, M = this.M, Rp = R * R2PX;
    if (f <= 0 || R < 0.08) return;
    onRoom(ctx, this.x, this.y, this.r + 0.45, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      switch (S) {
        case 'shock': { // a dust-and-debris ground wave: a dark trough behind a pale dusty lip
          ctx.globalCompositeOperation = 'source-over';
          floorGlow(ctx, cx, cy, Rp, M.deep, 0.16 * f * (1 - k * 0.6));
          ctx.strokeStyle = M.ink; ctx.lineWidth = 10; ctx.globalAlpha = 0.13 * f; ringPath(ctx, cx, cy, Math.max(0.05, R - 0.15), rc); ctx.stroke();
          ctx.lineWidth = 5; ctx.globalAlpha = 0.14 * f; ringPath(ctx, cx, cy, Math.max(0.05, R - 0.07), rc); ctx.stroke();
          ctx.lineWidth = 2; ctx.globalAlpha = 0.45 * f; ringPath(ctx, cx, cy + 1.3, R, rc); ctx.stroke();
          curtain(ctx, cx, cy, R, rc, 7 + Math.min(this.r, 4) * 1.5, M.body, 0.55 * f, 3); // the dust thrown up as a low wall
          ctx.strokeStyle = this.foe ? HOSTILE : M.lit; ctx.globalAlpha = 0.7 * f; edge(ctx, cx, cy, R, rc, 1 + 2 * f);
          break;
        }
        case 'sonic': { // distorted concentric pressure arcs, the air bending the floor behind them
          if (k < 1 && this.r >= 1.3 && Rp > 16) refractRing(ctx, cx, cy, Rp - 6, 8 + Math.min(this.r, 5) * 1.5, Math.min(0.3, 12 / Rp) * Math.sqrt(f));
          for (let j = 0; j < 3; j++) {
            const Rj = R - j * 0.3 * Math.min(1, this.r / 2.2);
            if (Rj < 0.15) continue;
            const w = (q) => 1 + 0.05 * noise2(Math.cos(q) * 2.3 + this.seed + j * 3.1, Math.sin(q) * 2.3 + this.t * 5), a = [0.95, 0.6, 0.36][j] * f;
            ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.4 * a; ctx.lineWidth = 3;
            ringPath(ctx, cx, cy + 1.5, Rj, rc, 0, TAU, w); ctx.stroke();
            if (!j) { ctx.strokeStyle = M.deep; curtain(ctx, cx, cy, Rj, rc, 10, M.deep, 0.35 * a, 3, w); } // the shell of pushed air, darker than the floor
            ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.foe ? HOSTILE : deep(M.lit, 0.22); ctx.globalAlpha = a * fxK();
            edge(ctx, cx, cy, Rj, rc, (j ? 2 : 3.4) * (0.5 + 0.5 * f), w);
            if (!j) { ctx.strokeStyle = M.hot; ctx.globalAlpha = 0.5 * a; ctx.lineWidth = 1; ringPath(ctx, cx, cy - 1, Rj, rc, 0.35, Math.PI - 0.35, w); ctx.stroke(); }
          }
          break;
        }
        case 'holy': { // a gold ring of light over a dark groove, a warm wash fading behind it
          ctx.globalCompositeOperation = 'lighter';
          floorGlow(ctx, cx, cy, Rp * 1.02, deep(M.body, 0.35), 0.22 * f * (1 - k * 0.55));
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.42 * f; ctx.lineWidth = 4;
          ringPath(ctx, cx, cy + 1, R, rc); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          curtain(ctx, cx, cy, R, rc, 16 + Math.min(this.r, 4) * 2, deep(M.body, 0.25), 0.7 * f * fxK(), 2); // a wall of light rising off it
          ctx.strokeStyle = this.foe ? HOSTILE : M.body; ctx.globalAlpha = 0.6 * f * fxK(); edge(ctx, cx, cy, R, rc, 5);
          ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.95 * f; edge(ctx, cx, cy, R, rc, 2);
          if (R > 0.6) { ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.22 * f; ctx.lineWidth = 1; ringPath(ctx, cx, cy, R * 0.86, rc); ctx.stroke(); }
          break;
        }
        case 'wind': { // curved gusts swirling outward, a pale stroke over a dark hairline
          const spin = this.t * 1.7;
          for (const pass of [0, 1]) {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = pass ? M.lit : M.ink;
            for (const g of this.g) {
              const head = g.f + spin * g.sp, rh = Math.max(0.1, R + g.dr * Math.min(1, R));
              if (rh > reachAt(rc, head) + 0.05) continue;
              const N = 6;
              let px0 = 0, py0 = 0;
              for (let i = 0; i <= N; i++) {
                const u = i / N, q = head - g.span * u, rr = Math.max(0.05, rh - 0.28 * u * Math.min(1, R)) * R2PX, px = cx + Math.cos(q) * rr, py = cy + Math.sin(q) * rr * ISO + (pass ? 0 : 1.2);
                if (i) { ctx.globalAlpha = (pass ? 0.6 : 0.2) * f * (1 - u * 0.8); ctx.lineWidth = Math.max(1, Math.round(g.w * (1 - u * 0.7))); ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px, py); ctx.stroke(); }
                px0 = px; py0 = py;
              }
            }
          }
          ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.28 * f; ctx.lineWidth = 1; ringPath(ctx, cx, cy, R, rc); ctx.stroke();
          break;
        }
        case 'electric': { // a crackling ring re-jagged on holds
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, cx, cy, Rp, deep(M.body, 0.4), 0.16 * f * (1 - k * 0.5));
          const h = hold(), w = (q) => 1 + 0.035 * noise2(q * 7 + h * 13.7, this.seed) + 0.02 * noise2(q * 23 + h * 5.3, this.seed + 4);
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.35 * f; ctx.lineWidth = 2;
          ringPath(ctx, cx, cy + 1.2, R, rc, 0, TAU, w); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = deep(M.lit, 0.3); ctx.globalAlpha = 0.3 * f * fxK(); ctx.lineWidth = 5; ringPath(ctx, cx, cy, R, rc, 0, TAU, w); ctx.stroke();
          curtain(ctx, cx, cy, R, rc, 9, deep(M.body, 0.3), 0.5 * f * fxK(), 2, w); // a charged sheet standing on it
          ctx.strokeStyle = this.foe ? HOSTILE : M.lit; ctx.globalAlpha = 0.9 * f; edge(ctx, cx, cy, R, rc, 2, w);
          if (k < 0.6) { ctx.strokeStyle = M.hot; ctx.globalAlpha = 0.7 * (1 - k / 0.6); ctx.lineWidth = 1; ringPath(ctx, cx, cy, R, rc, 0.4, Math.PI - 0.4, w); ctx.stroke(); }
          break;
        }
        case 'shadow': { // an ink band rolling out, one cold rim accent on its outer edge
          const w = (q) => 1 + 0.06 * noise2(Math.cos(q) * 2 + this.seed, Math.sin(q) * 2 + this.t * 2);
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink;
          ctx.lineWidth = 12; ctx.globalAlpha = 0.32 * f; ringPath(ctx, cx, cy, Math.max(0.05, R - 0.1), rc, 0, TAU, w); ctx.stroke();
          ctx.lineWidth = 6; ctx.globalAlpha = 0.5 * f; ringPath(ctx, cx, cy, Math.max(0.05, R - 0.05), rc, 0, TAU, w); ctx.stroke();
          curtain(ctx, cx, cy, R - 0.04, rc, 18, M.ink, 0.55 * f, 4, w); // a wall of smoke rolling with it
          ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.foe ? HOSTILE : M.lit; ctx.globalAlpha = 0.75 * f;
          edge(ctx, cx, cy, R + 0.04, rc, 1 + f, w);
          break;
        }
        case 'splash': { // a liquid front: a blotchy wet lip, a highlight along its near side
          const w = (q) => 1 + 0.07 * noise2(Math.cos(q) * 2.6 + this.seed, Math.sin(q) * 2.6);
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, cx, cy, Rp, deep(M.body, 0.3), 0.14 * f * (1 - k * 0.6));
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.35 * f; ctx.lineWidth = 3;
          ringPath(ctx, cx, cy + 1.5, R, rc, 0, TAU, w); ctx.stroke();
          curtain(ctx, cx, cy, R, rc, 7, M.body, 0.75 * f, 3, w); // the lip of the wave, standing
          ctx.strokeStyle = M.body; ctx.globalAlpha = 0.8 * f; edge(ctx, cx, cy, R, rc, 4.5, w);
          ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = M.hot; ctx.globalAlpha = 0.55 * f; ctx.lineWidth = 1;
          ringPath(ctx, cx, cy - 1.2, R, rc, 0.45, Math.PI - 0.45, w); ctx.stroke();
          break;
        }
        case 'arcane': { // a magenta ring with a cyan inner line and runes turning along it
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, cx, cy, Rp, deep(M.body, 0.4), 0.16 * f * (1 - k * 0.5));
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.35 * f; ctx.lineWidth = 3; ringPath(ctx, cx, cy + 1, R, rc); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          curtain(ctx, cx, cy, R, rc, 12, deep(M.body, 0.3), 0.55 * f * fxK(), 2);
          ctx.strokeStyle = this.foe ? HOSTILE : deep(M.lit, 0.2); ctx.globalAlpha = 0.9 * f; edge(ctx, cx, cy, R, rc, 2.4);
          if (R > 0.5) { ctx.strokeStyle = deep(M.alt, 0.25); ctx.globalAlpha = 0.6 * f; ctx.lineWidth = 1; ringPath(ctx, cx, cy, R - 0.16, rc); ctx.stroke(); }
          if (R > 0.8) {
            ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.7 * f; ctx.lineWidth = 1; ctx.beginPath();
            const n = Math.min(18, Math.round(R * 4));
            for (let i = 0; i < n; i++) { const q = (i / n) * TAU + this.t * 1.5; if (R - 0.08 > reachAt(rc, q)) continue; runePath(ctx, i, cx + Math.cos(q) * (Rp - 7), cy + Math.sin(q) * (Rp - 7) * ISO, 2.6, q); }
            ctx.stroke();
          }
          break;
        }
      }
    });
    done(ctx);
  }
  thin(ctx) { // spirits and spikes carry themselves: a faint ring marks the reach
    const [cx, cy] = P(this.x, this.y), R = this.R(), f = this.fade(), M = this.M;
    if (R < 0.1) return;
    onRoom(ctx, this.x, this.y, this.r + 0.45, () => {
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = this.style === 'spike' ? this.C.foot : M.ink; ctx.globalAlpha = 0.3 * f; ctx.lineWidth = 3;
      ringPath(ctx, cx, cy + 1, R, this.rc); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.foe ? HOSTILE : this.style === 'spike' ? this.C.lit : deep(M.lit, 0.25); ctx.globalAlpha = 0.45 * f; ctx.lineWidth = 1;
      ringPath(ctx, cx, cy, R, this.rc); ctx.stroke();
    });
    done(ctx);
  }
  draw(ctx) { ctx.save(); noWalls(ctx, this.x, this.y, this.r + 0.45); this.draw0(ctx); ctx.restore(); }
  draw0(ctx) { // what stands above the floor: glints, wisps, spikes, bolts
    const S = this.style, f = this.fade(), M = this.M, [cx, cy] = P(this.x, this.y), R = this.R(), Rp = R * R2PX;
    if (S === 'holy' || S === 'arcane') { // cross-glints riding the ring
      ctx.globalCompositeOperation = 'lighter';
      for (const g of this.gl) {
        if (R < 0.4 || R > reachAt(this.rc, g.f) + 0.05) continue;
        const x = cx + Math.cos(g.f) * Rp, y = cy + Math.sin(g.f) * Rp * ISO - 3, tw = (0.55 + 0.45 * Math.sin(this.t * 16 + g.ph)) * f * g.s, col = S === 'arcane' && g.s > 0.9 ? M.alt : M.lit;
        star(ctx, x, y, 7 * g.s, col, 0.8 * tw);
        streak(ctx, x, y, 20 * g.s, 1.1, deep(col, 0.2), 0.6 * tw);
        streak(ctx, x, y, 12 * g.s, 1, deep(col, 0.2), 0.5 * tw, Math.PI / 2);
      }
    } else if (S === 'spirit') this.wisps(ctx, cx, cy, f);
    else if (S === 'spike') {
      const Sp = shardPaths();
      for (const s of this.sp) {
        const a = this.t - s.tb;
        if (a <= 0) continue;
        const e = a < 0.06 ? easeOut(a / 0.06) * 1.12 : a < 0.06 + s.hold ? 1 : 1 - (a - 0.06 - s.hold) / 0.16;
        if (e <= 0.03) continue;
        const x = cx + Math.cos(s.f) * s.d * R2PX, y = cy + Math.sin(s.f) * s.d * R2PX * ISO, h = s.h * e;
        shard(Sp, x, y, h, s.w * Math.min(1, e * 1.4), Math.cos(s.f) * h * s.lean, Math.sin(s.f) * h * s.lean * 0.4);
      }
      fillShards(ctx, Sp, 1, this.C);
    } else if (S === 'electric') this.arcs(ctx, cx, cy, f);
    done(ctx);
  }
  wisps(ctx, cx, cy, f) { // ghostly wisps racing out (or in, for a pull), tapered comet tails weaving on their own phase
    const M = this.M, dur = this.dur;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const w of this.w) {
      const lim = reachAt(this.rc, w.f) - 0.1, pts = [];
      for (let i = 0; i < 7; i++) {
        const tt = this.t - i * 0.03;
        if (tt < 0) break;
        const k = clamp((tt / dur) * w.sp, 0, 1), d = Math.min(lim, this.pull ? this.r * (1 - 0.85 * easeOut(k)) : 0.3 + (this.r - 0.3) * easeOut(k));
        const q = w.f + w.amp * Math.sin(tt * 10 + w.ph) * (1 - k * 0.5), [x, y] = at(this.x, this.y, q, Math.max(0.2, d));
        pts.push(isoX(x, y), isoY(x, y) - w.z - 5 * Math.sin(tt * 7 + w.ph));
      }
      if (pts.length < 4) continue;
      const n = pts.length / 2;
      for (const [col, ww, al] of [[deep(M.lit, 0.35), 2.6, 0.32], [M.lit, 1, 0.7]]) {
        ctx.strokeStyle = col;
        for (let i = 0; i < n - 1; i++) { const u = i / (n - 1); ctx.globalAlpha = al * f * (1 - u) * fxK(); ctx.lineWidth = Math.max(1, Math.round(w.w * ww * 0.5 * (1 - u * 0.8))); ctx.beginPath(); ctx.moveTo(pts[i * 2], pts[i * 2 + 1]); ctx.lineTo(pts[i * 2 + 2], pts[i * 2 + 3]); ctx.stroke(); }
      }
      glow(ctx, pts[0], pts[1], 7, deep(M.lit, 0.3), 0.5 * f);
      hot(ctx, pts[0], pts[1], 2.4, M.hot, 0.75 * f);
    }
  }
  arcs(ctx, cx, cy, f) { // forked bolts racing out along the floor to the front, re-jagged on holds
    if (this.t > this.dur * 0.8) return;
    const h = hold(), M = this.M, R = this.R();
    if (h !== this.hd) {
      this.hd = h; this.bolts = [];
      const n = Math.min(6, 2 + Math.round(this.r));
      for (let i = 0; i < n; i++) {
        const q = rand(TAU), d = Math.min(R, reachAt(this.rc, q) - 0.05);
        if (d < 0.6) continue;
        const [x0, y0] = at(this.x, this.y, q, 0.35), [x1, y1] = at(this.x, this.y, q + rand(-0.15, 0.15), d);
        this.bolts.push(forkBolt(isoX(x0, y0), isoY(x0, y0) - 8, isoX(x1, y1), isoY(x1, y1) - 1, 2, 0.24, 0.7));
      }
    }
    for (const b of this.bolts) drawBolt(ctx, b, M.lit, 0.8 * f, 1.6, M.hot, 1, 0.8, M.body);
  }
}
function nova(x, y, r, style, el, o = {}) {
  return dual(new Nova({ x, y, r, dur: o.dur ?? 0.38, style, el, M: o.M || novaMat(style, el), foe: !!o.foe, pull: !!o.pull, tail: o.tail ?? 0.3, dust: o.dust ?? 1 }));
}
function novaHook(nw) {
  if (astro(nw.o)) return false;
  const st = novaStyle(nw.fx, nw.el);
  if (!st) return false;
  nova(nw.x, nw.y, nw.r, st, nw.el, { dur: nw.dur, foe: nw.team === 'enemy', pull: nw.pullIn && st === 'spirit', dust: nw.fx === 'drum' ? 1.6 : 1 });
  if (st === 'shock') sfx('thud', 0.5);
  sfx(nw.E.sfx);
  if (st === 'sonic' && nw.r >= 4) camera.shake(3);
  return true;
}

// ================================================================ pillars of light, ground bursts, void and concussion blasts
class Pillar { // a column of light from the sky: a thin ray feels its way down for 3 frames, then the shaft slams (a fat gold
  // body, a hot core) and holds while light floods the floor to the blast radius; then its foot lifts and it thins away
  constructor(x, y, r, M) {
    Object.assign(this, { x, y, r, M, t: 0, a0: 0.05, hold: 0.3, dur: 0.82, add: true, W: clamp(11 + r * 3, 14, 20), H: 320, rc: reach(x, y, r), rot: rand(-0.12, 0.12), hit: false });
    this.end = this.dur;
    const n = clamp(Math.round(6 + r * 2), 8, 12), a0 = rand(TAU);
    this.rays = arr(n, (i) => ({ f: a0 + (i / n) * TAU + rand(-0.15, 0.15), l: rand(0.55, 0.95), w: rand(3, 6) })); // light thrown across the floor
  }
  update(dt) {
    this.t += dt;
    const { x, y, r, M } = this;
    if (!this.hit && this.t >= this.a0) { // the slam: motes up, gold sparks skating out, the floor's dust lifted
      this.hit = true;
      for (let i = 0; i < fxN(Math.min(22, 8 + r * 4)); i++) { const [mx, my] = at(x, y, rand(TAU), Math.sqrt(Math.random()) * r * 0.9); mote(mx, my, rand(2, 10), [M.hot, M.lit, M.body], 44, 1.2); }
      for (let i = 0; i < fxN(10); i++) { const q = rand(TAU), s = rand(2.5, 5.5); spawn({ type: 'spark', x, y, z: 4, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(30, 110), g: 380, drag: 1.2, life: rand(0.22, 0.4), size: 1.1, ramp: [M.lit, M.body, M.deep], add: true, hot: M.hot, hotV: 220 }); }
      for (let i = 0; i < fxN(5); i++) { const q = rand(TAU); dustPuff(x, y, 1.5, Math.cos(q) * 1.8, Math.sin(q) * 1.8, 0.34); }
    }
    const s = this.t - this.a0, f = s < 0 ? 0.3 : s < this.hold ? 1 : Math.pow(1 - (s - this.hold) / (this.dur - this.a0 - this.hold), 1.5);
    light(x, y, 2.5 + r * 1.6, (s >= 0 && s < 0.08 ? 1.8 : 1.3) * f, 40, M.lit);
    return this.t < this.dur;
  }
  floor(ctx) { // the floor flooded with light: a glow to the blast radius, rays thrown out, a ring out to the edge that stays a beat
    const t = this.t, s = t - this.a0, [x, y] = P(this.x, this.y), M = this.M;
    if (s < 0) { ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, 10 + 10 * (t / this.a0), deep(M.lit, 0.3), 0.5); done(ctx); return; } // where it will land
    const tail = this.dur - this.a0 - this.hold, fade = s < this.hold ? 1 : 1 - (s - this.hold) / tail, R = this.r * (0.3 + 0.7 * easeOut3(Math.min(1, s / 0.14))), k = Math.min(1, s / 0.5);
    onRoom(ctx, this.x, this.y, this.r + 0.3, () => {
      ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, x, y, this.r * R2PX * 0.9, '#000000', 0.18 * fade); // a dark bed: the gold reads on a bright floor
      ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, this.r * R2PX, deep(M.body, 0.35), (s < 0.1 ? 0.6 : 0.45) * fade);
      floorGlow(ctx, x, y, this.W * 2.2, deep(M.lit, 0.15), 0.6 * fade);
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.4 * fade; ctx.lineWidth = 4; ringPath(ctx, x, y + 1, R, this.rc); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = deep(M.body, 0.2);
      for (const q of this.rays) { // rays of light thrown across the floor from its foot
        const L = Math.min(R, reachAt(this.rc, q.f)) * q.l * R2PX, c = Math.cos(q.f), sn = Math.sin(q.f), w = q.w * (1 - k * 0.5);
        ctx.globalAlpha = 0.5 * fade * fxK(); ctx.beginPath(); ctx.moveTo(x - sn * w, y + c * w * ISO); ctx.lineTo(x + c * L, y + sn * L * ISO); ctx.lineTo(x + sn * w, y - c * w * ISO); ctx.closePath(); ctx.fill();
      }
      curtain(ctx, x, y, R, this.rc, 16, deep(M.body, 0.25), 0.6 * fade * fxK(), 2);
      ctx.strokeStyle = M.body; ctx.globalAlpha = 0.55 * fade * fxK(); edge(ctx, x, y, R, this.rc, 5);
      ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.95 * fade; edge(ctx, x, y, R, this.rc, 2);
    });
    done(ctx);
  }
  draw(ctx) {
    const t = this.t, [x, y] = P(this.x, this.y), M = this.M, top = y - this.H, s = t - this.a0, W0 = this.W;
    ctx.globalCompositeOperation = 'lighter';
    if (s < 0) { // the seeking ray: a thin line of light feeling down from the sky, wavering
      const k = easeOut(t / this.a0), bot = top + (this.H + 4) * k, wx = Math.sin(t * 90) * 1.2;
      ctx.globalAlpha = 0.5 * fxK(); ctx.drawImage(shaftSprite(deep(M.body, 0.3)), x - 5 + wx, top, 10, bot - top);
      ctx.globalAlpha = 0.9 * fxK(); ctx.drawImage(shaftSprite(M.lit), x - 1.5 + wx, top, 3, bot - top);
      done(ctx); return;
    }
    const tail = this.dur - this.a0 - this.hold, u = s < this.hold ? 0 : (s - this.hold) / tail, fade = 1 - easeIn(u);
    const W = W0 * (s < 0.06 ? 1.25 - 0.25 * (s / 0.06) : 1) * (1 - 0.7 * easeIn(u)) * (1 + 0.05 * Math.sin(t * 40)), foot = y - this.H * 0.9 * easeIn(u);
    if (foot - top > 4) {
      const h = foot - top;
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.22 * fade; ctx.drawImage(shaftSprite('#000000'), x - W * 1.5, top, W * 3, h); // a dark bed under the light
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.36 * fade * fxK(); ctx.drawImage(shaftSprite(deep(M.body, 0.45)), x - W * 1.9, top, W * 3.8, h); // its soft halo
      ctx.globalAlpha = 0.82 * fade * fxK(); ctx.drawImage(shaftSprite(deep(M.body, 0.18)), x - W, top, W * 2, h); // the body
      ctx.globalAlpha = 0.8 * fade * fxK(); ctx.drawImage(shaftSprite(M.lit), x - W * 0.42, top, W * 0.84, h); // the lit heart
      ctx.globalAlpha = 0.85 * fade; ctx.drawImage(shaftSprite(M.hot), x - 2, top, 4, h); // the hot core (4 px)
      for (let i = 0; i < 2; i++) { const ph = (t * 2.6 + i * 0.5) % 1; ctx.globalAlpha = 0.3 * fade * fxK(); ctx.drawImage(shaftSprite(M.lit), x - W * 0.6, top + h * ph * 0.7, W * 1.2, h * 0.3); } // light pouring down it
    }
    if (s < 0.16) { // the foot's flare on the slam (bounded: a star and a flat streak, no white disc)
      const q = 1 - s / 0.16;
      floorGlow(ctx, x, y, W * 2.4, deep(M.lit, 0.2), 0.55 * q); star(ctx, x, y - 4, 16 + this.r * 4, M.lit, 0.7 * q, this.rot); streak(ctx, x, y - 2, 50 + this.r * 14, 2, deep(M.lit, 0.2), 0.65 * q);
    }
    done(ctx);
  }
  drawCore(ctx) { const s = this.t - this.a0; if (s >= 0 && s < 0.05) { const [x, y] = P(this.x, this.y); ctx.globalCompositeOperation = 'lighter'; hot(ctx, x, y - 8, 3.5, '#ffffff', 0.9); done(ctx); } }
}
function pillar(x, y, r, el, o = {}) {
  dual(new Pillar(x, y, r, mat(el === 'phys' ? 'holy' : el)));
  if (r >= 2.2) hitStop(0.035);
  boom(r * 0.7, o, 'holy');
}

class Burst { // a ground eruption in a material: liquid fountains with a splash crown, or ink tendrils, or crystals
  constructor(x, y, r, el) {
    Object.assign(this, { x, y, r, el, M: mat(el), t: 0, add: false, liquid: el === 'blood' || el === 'acid' || el === 'poison' });
    this.dur = this.liquid ? 1.1 : 0.7; this.end = this.dur;
    this.d = []; // droplets: x, y tiles, z px, vx, vy, vz
    if (this.liquid) for (let i = 0; i < fxN(Math.min(40, 14 + r * 7)); i++) {
      const q = rand(TAU), s = rand(0.2, 1.3) * Math.min(1.6, r * 0.6), [sx, sy] = [x + Math.cos(q) * rand(0, 0.3) * r, y + Math.sin(q) * rand(0, 0.3) * r];
      this.d.push({ x: sx, y: sy, z: 2, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(120, 240) * (0.8 + Math.min(r, 3) * 0.12), s: rand(1.6, 3.4), on: true });
    }
    const n = clamp(Math.round(r * 5), 8, 20), rc = reach(x, y, r);
    this.sp = []; // the crown (liquid) or tendrils and crystals (others), round the burst
    for (let i = 0; i < n; i++) {
      const f = ((i + rand(-0.3, 0.3)) / n) * TAU, d = r * (this.liquid ? rand(0.25, 0.5) : rand(0.3, 0.85));
      if (d > reachAt(rc, f) - 0.1) continue;
      this.sp.push({ f, d, h: rand(12, 24) * clamp(0.6 + r * 0.15, 0.7, 1.3), w: rand(2.2, 3.6), lean: rand(0.25, 0.6), tb: rand(0, 0.08) * (d / r), hold: rand(0.12, 0.26) });
    }
    this.C = shardOf(el === 'light' ? 'holy' : el);
    if (this.liquid) this.sp.sort((a, b) => Math.sin(a.f) - Math.sin(b.f));
    if (el === 'light') { this.sp.length = 0; nova(x, y, r, 'electric', 'light', { dur: 0.26, tail: 0.2 }); }
  }
  jet(ctx, cx, cy) { // the geyser itself: a column of goo shooting up and slumping back
    const t = this.t, e = t < 0.07 ? easeOut(t / 0.07) : 1 - easeIn(clamp((t - 0.07) / 0.3, 0, 1));
    if (e > 0.02) goo(ctx, cx, cy, (26 + Math.min(this.r, 3.5) * 12) * e, (3.5 + Math.min(this.r, 3) * 1.2) * (0.7 + 0.3 * e), 0, this.M, Math.min(1, e * 3));
  }
  update(dt) {
    this.t += dt;
    const map = G.world && G.world.map;
    for (const d of this.d) {
      if (!d.on) continue;
      d.vz -= 560 * dt; d.z += d.vz * dt;
      const nx = d.x + d.vx * dt, ny = d.y + d.vy * dt;
      if (map && !map.isFloor(nx, ny)) { d.vx *= -0.3; d.vy *= -0.3; } else { d.x = nx; d.y = ny; }
      if (d.z <= 0) { d.on = false; if (Math.random() < 0.45) pop(d.x, d.y, 1.6, [this.M.hot, this.M.lit]); if (this.el === 'blood' && Math.random() < 0.4) addDecal(d.x, d.y, '#5a0008', rand(0.12, 0.25)); }
    }
    if (this.el === 'shadow' && this.t < 0.4 && Math.random() < dt * 30) { const [x, y] = at(this.x, this.y, rand(TAU), rand(0, this.r * 0.8)); spawn({ type: 'puff', x, y, z: rand(2, 12), vz: rand(14, 30), drag: 1.5, life: rand(0.6, 1.1), size: 5, size1: 13, ramp: [this.M.deep, '#0a1416', this.M.ink], alpha: 0.42, v: randi(0, 3), rot: rand(TAU), sq: 0.8 }); }
    light(this.x, this.y, 2 + this.r * 1.3, (this.el === 'shadow' ? 0.5 : 1) * Math.max(0, 1 - this.t / 0.5), 20, this.M.lit);
    return this.t < this.dur;
  }
  floor(ctx) { // the wet mark (liquids) or the ring of the burst
    const [cx, cy] = P(this.x, this.y), M = this.M, k = this.t / this.dur, f = 1 - k;
    onRoom(ctx, this.x, this.y, this.r + 0.3, () => {
      if (this.liquid) {
        const R = this.r * 0.55 * R2PX * easeOut(Math.min(1, this.t / 0.2));
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.5 * f; ctx.fillStyle = M.deep;
        ctx.beginPath(); ctx.ellipse(cx, cy, R, R * ISO, 0, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 * f; ctx.strokeStyle = M.lit; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(cx, cy - 1, R * 0.9, R * 0.9 * ISO, 0, 0.4, Math.PI - 0.4); ctx.stroke();
      }
      const R = this.r * R2PX * easeOut3(Math.min(1, this.t / 0.16)), a = Math.max(0, 1 - this.t / 0.45);
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.4 * a; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy + 1, R, R * ISO, 0, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = this.el === 'shadow' ? M.lit : deep(M.lit, 0.2); ctx.globalAlpha = 0.7 * a; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(cx, cy, R, R * ISO, 0, 0.2, Math.PI - 0.2); ctx.stroke();
      ctx.globalAlpha = 0.35 * a; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(cx, cy, R, R * ISO, 0, Math.PI - 0.2, TAU + 0.2); ctx.stroke();
    });
    done(ctx);
  }
  draw(ctx) {
    const [cx, cy] = P(this.x, this.y), M = this.M, S = shardPaths();
    let jet = this.liquid;
    for (const s of this.sp) { // the crown / tendrils: up fast, a short hold, down (the far side first, the jet, the near side)
      if (jet && Math.sin(s.f) > 0) { jet = false; this.jet(ctx, cx, cy); }
      const a = this.t - s.tb;
      if (a <= 0) continue;
      const e = a < 0.05 ? easeOut(a / 0.05) * 1.1 : a < 0.05 + s.hold ? 1 : 1 - (a - 0.05 - s.hold) / 0.18;
      if (e <= 0.03) continue;
      const x = cx + Math.cos(s.f) * s.d * R2PX, y = cy + Math.sin(s.f) * s.d * R2PX * ISO, h = s.h * e * (this.liquid ? 0.8 : 1);
      if (this.liquid) goo(ctx, x, y, h, s.w * 0.9 * Math.min(1, e * 1.4), Math.cos(s.f) * h * s.lean, M, Math.min(1, e * 2)); // a crown of goo
      else shard(S, x, y, h, s.w * Math.min(1, e * 1.4), Math.cos(s.f) * h * s.lean, Math.sin(s.f) * h * s.lean * 0.4);
    }
    if (jet) this.jet(ctx, cx, cy);
    fillShards(ctx, S, 1, this.C);
    if (this.liquid) { // glossy drops, stretched along their fall
      ctx.lineCap = 'round';
      for (const d of this.d) {
        if (!d.on) continue;
        const [x, y] = P(d.x, d.y, d.z), st = clamp(Math.abs(d.vz) / 260, 0.3, 1.6);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9; ctx.strokeStyle = M.ink; ctx.lineWidth = d.s + 1.4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - d.vx * 2, y + Math.sign(d.vz) * d.s * st * 1.8); ctx.stroke();
        ctx.strokeStyle = M.body; ctx.lineWidth = d.s; ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8; ctx.fillStyle = M.hot; ctx.fillRect(Math.round(x - d.s * 0.3), Math.round(y - d.s * 0.3), 1, 1);
      }
    }
    if (this.el === 'light' && this.t < 0.3) { // an electric burst: crackle out to the edge
      const k = this.t / 0.3;
      for (let i = 0; i < 2; i++) { const q = rand(TAU), [x1, y1] = at(this.x, this.y, q, this.r * rand(0.6, 1)); drawBolt(ctx, forkBolt(cx, cy - 6, isoX(x1, y1), isoY(x1, y1), 1, 0.25), M.lit, 0.8 * (1 - k), 1.4, M.hot, 1, 0.7, M.body); }
    }
    done(ctx);
  }
}
// a liquid geyser (acid, blood, poison): each jet one smooth column, flared where it leaves the floor, thinning up its neck
// to a round bulbous head with a few drops breaking off above it; it stretches as it shoots up, squashes and wobbles at
// the top, then slumps into its foot as the head bursts into drops. Translucent: a dark body, a bright core lit from
// within, a specular streak; foam churning at its foot, steam curling off, drops arcing down into a spreading puddle.
const GOO = {
  acid: { murky: true, ink: '#02080e', deep: '#0a2238', body: '#183f62', core: '#2c6482', lit: '#7fe0a0', spec: '#9ad8a8', hot: '#c8f0c0', steam: ['#9ab4a4', '#62807a', '#36504e'] },
  blood: { ink: '#1a0004', deep: '#4a000c', body: '#940c1e', core: '#ff3848', lit: '#ff8a92', spec: '#ffe0e4', steam: ['#c8a0a0', '#8a6060', '#4a3030'] },
  poison: { ink: '#060e02', deep: '#163a0a', body: '#3a8414', core: '#98ff40', lit: '#ccff88', spec: '#f6ffc8', steam: ['#c0d8a0', '#80a060', '#40582c'] },
};
const ph0 = (b, j) => { const ph = b.phase(j); return ph ? ph[3] : 1; }; // how far a jet has slumped
class GooBurst {
  constructor(x, y, r, el) {
    const M = GOO[el] || GOO.acid;
    Object.assign(this, { x, y, r, el, M, t: 0, add: false, dur: 1.45, sd: rand(60), rc: seenReach(x, y, r * 0.7), bub: [] });
    this.end = this.dur;
    const k = clamp(r, 0.8, 2.4), jets = [{ q: 0, d: 0, H: 26 + 10 * k, W: 6 + 2 * k, t0: 0, lean: rand(-3, 3) }];
    for (let i = 0, n = 2 + (r > 1.3), a0 = rand(TAU); i < n; i++) { // smaller jets round it
      const q = a0 + (i / n) * TAU + rand(-0.4, 0.4), d = Math.min(r * rand(0.28, 0.45), reachAt(this.rc, q) - 0.2);
      if (d > 0.1) jets.push({ q, d, H: (15 + 6 * k) * rand(0.75, 1.1), W: (4 + 1.3 * k) * rand(0.85, 1.1), t0: rand(0.04, 0.12), lean: Math.cos(q) * rand(4, 8) });
    }
    for (const j of jets) { if (M.murky) { j.W *= 0.68; j.H *= 1.25; } [j.x, j.y] = at(x, y, j.q, j.d); j.rise = 0.11; j.hold = rand(0.14, 0.2); j.fall = 0.34; j.broke = false; j.ph = rand(TAU); }
    this.jets = jets;
    for (let i = 0; i < fxN(Math.min(20, 8 + r * 5)); i++) { const q = rand(TAU), s = rand(0.6, 2) * Math.min(1.5, r * 0.6); bit({ kind: 'drop', x, y, z: 3, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(150, 250), g: 420, r: rand(1, 1.6), col: i % 3 ? M.body : M.core, hi: M.spec }); } // the spray as it bursts
  }
  phase(j) { // [height, head squash x, head squash y, slump 0..1] of a jet now
    const a = this.t - j.t0;
    if (a <= 0) return null;
    if (a < j.rise) { const u = easeOut(a / j.rise); return [j.H * u, 0.78, 1.32, 0]; } // stretched as it shoots up
    const b = a - j.rise;
    if (b < j.hold) { const w = Math.exp(-b * 9) * Math.cos(b * 32); return [j.H * (1 - 0.06 * w), 1 + 0.28 * w, 1 - 0.24 * w, 0]; } // squash on top, wobbling back
    const p = (b - j.hold) / j.fall;
    if (p >= 1) return null;
    return [j.H * (1 - easeIn(p)), 1 + 0.3 * p, 1 - 0.3 * p, p]; // slumping into its foot
  }
  update(dt) {
    this.t += dt;
    const M = this.M;
    for (const j of this.jets) {
      const a = this.t - j.t0, ph = this.phase(j);
      if (!j.broke && a >= j.rise + j.hold) { // the head bursts into drops that arc back down
        j.broke = true;
        for (let i = 0, n = fxN(j.d ? 4 : 7); i < n; i++) { const q = (i / n) * TAU + rand(-0.3, 0.3), s = rand(0.7, 1.5); bit({ kind: 'drop', x: j.x, y: j.y, z: j.H, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(30, 90), g: 520, r: rand(1.1, 1.8), col: i % 2 ? M.body : M.core, hi: M.spec }); }
        if (M.murky) for (let i = 0, n = fxN(j.d ? 4 : 6); i < n; i++) { const q = (i / n) * TAU + rand(-0.3, 0.3), s = rand(1.4, 2.2); bit({ kind: 'drop', x: j.x, y: j.y, z: 6, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(50, 90), g: 480, r: rand(1, 1.5), col: M.body, hi: M.lit }); } // the splash crown thrown outward as it falls
      }
      if (ph && ph[3] > 0 && Math.random() < dt * 14) bit({ kind: 'drop', x: j.x + rand(-0.05, 0.05), y: j.y + rand(-0.05, 0.05), z: ph[0] * rand(0.4, 0.9), vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-20, 30), g: 480, r: rand(1, 1.4), col: M.body, hi: M.spec }); // shed as it slumps
      if (ph && Math.random() < dt * (j.d ? 3 : 6)) spawn({ type: 'puff', x: j.x + rand(-0.1, 0.1), y: j.y + rand(-0.1, 0.1), z: rand(2, ph[0] * 0.8), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: rand(16, 30), drag: 1, life: rand(0.8, 1.2), size: 3, size1: 11, ramp: M.steam, alpha: M.murky ? 0.3 : 0.2, v: randi(0, 3), rot: rand(TAU), vr: rand(-1.5, 1.5), sq: 0.8 }); // steam curling off it
    }
    if (this.t > 0.2 && this.t < this.dur - 0.3 && this.bub.length < (M.murky ? 6 : 4) && Math.random() < dt * (M.murky ? 10 : 5)) { const q = rand(TAU), [bx, by] = at(this.x, this.y, q, Math.max(0, Math.min(this.r * 0.45, reachAt(this.rc, q) - 0.25)) * Math.sqrt(Math.random())); this.bub.push({ x: bx, y: by, t: 0, life: rand(0.3, 0.55), s: rand(2, 3.4) }); }
    for (let i = this.bub.length - 1; i >= 0; i--) { const b = this.bub[i]; if ((b.t += dt) >= b.life) { this.bub.splice(i, 1); pop(b.x, b.y, b.s * 0.6, [M.lit, M.core], 1); } }
    light(this.x, this.y, 2 + this.r * 1.3, Math.max(0, 1 - this.t / 0.6), 20, M.core);
    return this.t < this.dur;
  }
  floor(ctx) { // the puddle: lobed, translucent, darker at its heart, a lit lip, glints, bubbles
    const [cx, cy] = P(this.x, this.y), M = this.M, t = this.t, f = Math.min(1, (this.dur - t) / 0.4), R0 = this.r * 0.6 * R2PX * easeOut(Math.min(1, t / 0.3));
    if (R0 < 2 || f <= 0) return;
    const N = 28, pts = arr(N, (i) => { const q = (i / N) * TAU, rr = Math.min(R0, Math.max(0, reachAt(this.rc, q) - 0.15) * R2PX) * (0.86 + 0.1 * noise2(Math.cos(q) * 1.6 + this.sd, Math.sin(q) * 1.6 + t * 0.4)); return [cx + Math.cos(q) * rr, cy + Math.sin(q) * rr * ISO]; });
    onRoom(ctx, this.x, this.y, this.r + 0.3, () => {
      ctx.globalCompositeOperation = 'source-over'; ctx.beginPath(); pts.forEach(([a, b], i) => ctx[i ? 'lineTo' : 'moveTo'](a, b)); ctx.closePath();
      if (M.murky) { // murky: a dark rim, an opaque body, a thin chartreuse line just inside the rim
        ctx.globalAlpha = 0.85 * f; ctx.strokeStyle = M.ink; ctx.lineWidth = 3; ctx.stroke();
        ctx.globalAlpha = 0.82 * f; ctx.fillStyle = M.deep; ctx.fill();
        ctx.globalAlpha = 0.55 * f; ctx.fillStyle = M.body; ctx.save(); ctx.translate(cx, cy - 1); ctx.scale(0.7, 0.7); ctx.translate(-cx, -cy); ctx.fill(); ctx.restore();
        ctx.globalAlpha = 0.4 * f; ctx.strokeStyle = M.lit; ctx.lineWidth = 1; ctx.save(); ctx.translate(cx, cy); ctx.scale(0.9, 0.86); ctx.translate(-cx, -cy); ctx.stroke(); ctx.restore();
      } else {
        ctx.globalAlpha = 0.6 * f; ctx.fillStyle = M.deep; ctx.fill();
        ctx.globalAlpha = 0.4 * f; ctx.fillStyle = M.body; ctx.save(); ctx.translate(cx, cy); ctx.scale(0.72, 0.72); ctx.translate(-cx, -cy); ctx.fill(); ctx.restore();
        ctx.globalAlpha = 0.6 * f; ctx.strokeStyle = M.lit; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = M.spec;
      for (let i = 0; i < (M.murky ? 0 : 2); i++) { const q = this.sd + i * 2.4 + t * 0.4, gx = Math.round(cx + Math.cos(q) * R0 * 0.45), gy = Math.round(cy + Math.sin(q) * R0 * 0.45 * ISO); ctx.globalAlpha = 0.6 * f; ctx.fillRect(gx - 1, gy, 3, 1); }
      for (const b of this.bub) { const e = easeOut(Math.min(1, b.t / b.life)), [bx, by] = P(b.x, b.y), s = b.s * e; if (s < 0.8) continue; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.75 * f; ctx.fillStyle = M.body; ctx.beginPath(); ctx.ellipse(bx, by - s * 0.4, s, s * 0.75, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = M.murky ? M.ink : M.lit; ctx.stroke(); if (M.murky) { ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.6 * f; ctx.beginPath(); ctx.ellipse(bx, by - s * 0.45, s * 0.7, s * 0.5, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke(); continue; } ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = M.spec; ctx.fillRect(Math.round(bx - s * 0.4), Math.round(by - s * 0.9), 1, 1); }
    });
    done(ctx);
  }
  foam(ctx, j, bx, by, W, back, ph) { // froth churning round its foot: small round bubbles, the far ones dimmer
    const M = this.M, n = j.d ? 6 : 9, t = this.t, a = ph ? 1 : 0;
    if (!a) return;
    for (let i = 0; i < n; i++) {
      const q = (i / n) * TAU + t * (2 + (i % 3)) * (i % 2 ? 1 : -1) + j.ph, sn = Math.sin(q);
      if ((sn < 0) !== back) continue;
      const rr = W * (1.45 + 0.25 * Math.sin(t * 7 + i * 2.1)), x = bx + Math.cos(q) * rr, y = by + sn * rr * 0.4 - 1, s = (1.3 + 1.1 * (0.5 + 0.5 * Math.sin(t * 11 + i * 1.7 + j.ph))) * (j.d ? 0.8 : 1) * (1 - 0.5 * ph[3]);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = back ? 0.6 : 0.85; ctx.fillStyle = M.deep; ctx.beginPath(); ctx.arc(x + 0.5, y + 0.6, s, 0, TAU); ctx.fill();
      ctx.fillStyle = back ? M.body : M.lit; ctx.beginPath(); ctx.arc(x, y, s * 0.85, 0, TAU); ctx.fill();
      if (!back) { ctx.fillStyle = M.spec; ctx.globalAlpha = 0.8; ctx.fillRect(Math.round(x - s * 0.4), Math.round(y - s * 0.6), 1, 1); }
    }
  }
  crown(ctx, j, bx, by, back, ph) { // murky: as the column falls, a splash crown of goo petals opens outward round its foot
    if (!ph || ph[3] <= 0) return;
    const M = this.M, p = ph[3], e = Math.sin(Math.PI * Math.min(1, p * 1.25)), n = j.d ? 6 : 9;
    if (e <= 0.04) return;
    ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      const f = (i / n) * TAU + j.ph, sn = Math.sin(f);
      if ((sn < 0) !== back) continue;
      const rr = j.W * (1.2 + 1.8 * easeOut(p)), x = bx + Math.cos(f) * rr, y = by + sn * rr * 0.4, hh = (j.d ? 7 : 10) * e * (0.75 + 0.35 * Math.sin(i * 2.7 + j.ph)), lx = Math.cos(f) * hh * 0.7, w = 1.8 * (j.d ? 0.8 : 1);
      ctx.globalAlpha = back ? 0.75 : 0.95; ctx.fillStyle = back ? M.deep : M.body; ctx.strokeStyle = M.ink; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x + lx * 0.3, y - hh * 0.5, x + lx, y - hh); ctx.quadraticCurveTo(x + lx * 0.3 + w * 0.6, y - hh * 0.4, x + w, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + lx, y - hh, w * 0.75, 0, TAU); ctx.fill(); // a bead at each petal's tip
      if (!back) { ctx.globalAlpha = 0.7; ctx.fillStyle = M.lit; ctx.fillRect(Math.round(x + lx - 0.5), Math.round(y - hh - 1), 1, 1); }
    }
  }
  murk(ctx, j, C, W, hx, hy, rx, ry, h, top, axis) { // murky goo: opaque, a dull inner glow, bubbles rising through it, a chartreuse rim, a sagging drip
    const M = this.M, t = this.t, a = t - j.t0;
    axis(-0.15, W * 0.9, M.core, 0.5); // the murk lit dully from within (no glass), a soft lit band toward the light
    axis(-0.5, Math.max(1, W * 0.4), mixHex(M.core, M.lit, 0.45), 0.4);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45; ctx.fillStyle = M.core; ctx.beginPath(); ctx.ellipse(hx - rx * 0.2, hy - ry * 0.1, rx * 0.6, ry * 0.55, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < (j.d ? 3 : 5); i++) { // bubbles rising through the body
      const u = (t * (1.4 + i * 0.13) + i * 0.23 + j.ph) % 1, idx = Math.min(C.length - 1, Math.floor(u * (C.length - 1))), [x, y, hw] = C[idx], bxx = x + Math.sin(i * 2.1 + t * 5) * hw * 0.45, br = 0.8 + (1 - u) * 1.4 * (j.d ? 0.8 : 1);
      const byy = y - ((u * (C.length - 1)) % 1) * top / (C.length - 1);
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#5aa4bc'; ctx.beginPath(); ctx.arc(bxx, byy, br, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.7; ctx.fillStyle = M.lit; ctx.fillRect(Math.round(bxx - br * 0.5), Math.round(byy - br * 0.6), 1, 1);
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round'; ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.55; ctx.lineWidth = 1; // the rim light: chartreuse down the lit edge
    ctx.beginPath(); for (let i = 1; i < C.length; i++) { const [x, y, hw] = C[i]; ctx[i > 1 ? 'lineTo' : 'moveTo'](Math.round(x - hw * 0.82) + 0.5, y); } ctx.stroke();
    ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.ellipse(hx, hy, rx * 0.85, ry * 0.85, 0, Math.PI * 1.05, Math.PI * 1.5); ctx.stroke();
    if (a > j.rise * 0.7 && ph0(this, j) < 0.85) { // the fountain's cap: goo spilling over the top and arcing down outside the column
      const n = j.d ? 5 : 8, Hc = Math.min(h, 30);
      for (let i = 0; i < n; i++) {
        const u = ((a - j.rise * 0.7) * 2.4 + i * 0.37) % 1, f = j.ph + i * 2.4, sx = Math.cos(f) * (0.6 + 0.4 * ((i * 0.618) % 1)), x = hx + sx * (rx + W * 1.6 * u), y = hy - ry * 0.6 - 6 * Math.sin(Math.PI * Math.min(1, u * 1.6)) + u * u * Hc * 0.7, r = (1.9 - u * 0.7) * (j.d ? 0.8 : 1);
        const st = 1.1 + 1.2 * clamp((u - 0.3) / 0.7, 0, 1); // stretched as it falls
        ctx.globalAlpha = 0.85; ctx.fillStyle = M.ink; ctx.beginPath(); ctx.ellipse(x, y - r * (st - 1) * 0.5 + 0.4, r * 0.9 + 0.5, r * st + 0.5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = i % 2 ? M.body : M.core; ctx.beginPath(); ctx.ellipse(x, y - r * (st - 1) * 0.5, r * 0.9, r * st, 0, 0, TAU); ctx.fill();
        if (i % 3 === 0) { ctx.fillStyle = M.lit; ctx.globalAlpha = 0.6; ctx.fillRect(Math.round(x - r * 0.4), Math.round(y - r * 0.7), 1, 1); }
      }
    }
    if (a < j.rise + 0.03) { // shooting up: streaks of spray above the head
      const u = clamp(a / j.rise, 0, 1);
      for (let i = 0; i < 3; i++) { const dx = (i - 1) * rx * 0.6, L = (8 + i * 3) * (1 - u * 0.4), y0 = hy - ry - 2 - i * 2; ctx.globalAlpha = 0.6; ctx.strokeStyle = M.ink; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(hx + dx, y0); ctx.lineTo(hx + dx * 1.3, y0 - L); ctx.stroke(); ctx.strokeStyle = i === 1 ? M.lit : M.body; ctx.lineWidth = 1.2; ctx.stroke(); }
    } else { // a drip sagging off the head's lip, stretching as the head wobbles and slumps
      const u = clamp((a - j.rise) / (j.hold + j.fall * 0.6), 0, 1), dl = 2 + 7 * easeIn(u) * (j.d ? 0.7 : 1), px = hx + rx * 0.55 * (j.lean >= 0 ? 1 : -1), py = hy + ry * 0.6, br = 1.3 + 0.6 * u;
      ctx.globalAlpha = 0.95; ctx.fillStyle = M.body; ctx.strokeStyle = M.ink; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px - 1.6, py - 1); ctx.quadraticCurveTo(px - 0.6, py + dl * 0.6, px - br, py + dl); ctx.arc(px, py + dl, br, Math.PI, 0, true); ctx.quadraticCurveTo(px + 0.6, py + dl * 0.6, px + 1.6, py - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = M.lit; ctx.globalAlpha = 0.7; ctx.fillRect(Math.round(px - br * 0.5), Math.round(py + dl - br * 0.4), 1, 1);
    }
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, hx, hy + h * 0.3, W * 2 + h * 0.25, deep(M.lit, 0.55), 0.1); // a faint sickly light round it
  }
  jet(ctx, j) {
    const ph = this.phase(j), [bx, by] = P(j.x, j.y), M = this.M;
    this.foam(ctx, j, bx, by, j.W, true, ph);
    if (M.murky) this.crown(ctx, j, bx, by, true, ph);
    if (!ph || ph[0] < 2) { this.foam(ctx, j, bx, by, j.W, false, ph); if (M.murky) this.crown(ctx, j, bx, by, false, ph); return; }
    const [h, sx, sy, slump] = ph, W = j.W, t = this.t, lean = j.lean * (h / j.H);
    const hr = Math.max(1.5, W * 0.95 * (1 - 0.5 * slump)), rx = hr * sx, ry = hr * sy, hx = bx + lean, hy = by - h + ry, top = Math.max(1, h - ry), N = 8, C = [];
    for (let i = 0; i <= N; i++) { // the column's profile: a wide flared foot, thinning up its neck, bulges travelling up it
      const u = i / N, cx = bx + lean * u * u + noise2(t * 6 - u * 3, j.ph) * 1.5 * u;
      let hw = W * (0.6 + (M.murky ? 0.6 : 0.95) * Math.exp(-u * (M.murky ? 5 : 7)) + 0.2 * (1 - u)) * (1 + 0.6 * slump * (1 - u)) * (1 + (M.murky ? 0.2 : 0.1) * Math.sin(u * 10 - t * 28 + j.ph));
      if (i === N) hw = Math.min(hw, rx * 0.8);
      C.push([cx, by - u * top, hw]);
    }
    const side = (path, sg, up) => { const pts = C.map(([x, y, w]) => [x + sg * w, y]); if (!up) pts.reverse(); path.lineTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) path.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); path.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); };
    const path = new Path2D(); // the column and its round head (both wound the same way: one shape)
    path.moveTo(C[0][0] - C[0][2], by); side(path, -1, true); side(path, 1, false); path.closePath();
    path.moveTo(hx + rx, hy); path.ellipse(hx, hy, rx, ry, 0, 0, TAU);
    const Wf = C[0][2];
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.35; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(bx + 2, by + 1, Wf * 1.2, Wf * 0.45, 0, 0, TAU); ctx.fill(); // its shadow at the foot
    ctx.globalAlpha = 0.8; ctx.strokeStyle = M.ink; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(path); // a dark edge so it holds on any floor
    ctx.globalAlpha = 0.95; ctx.fillStyle = M.body; ctx.fill(path);
    ctx.save(); ctx.clip(path); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const axis = (f, w, col, al, op = 'source-over') => { ctx.globalCompositeOperation = op; ctx.globalAlpha = al; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); C.forEach(([x, y, hw], i) => ctx[i ? 'lineTo' : 'moveTo'](x + f * hw, y + (i ? 0 : 3))); ctx.lineTo(hx + f * rx * 0.6, hy); ctx.stroke(); };
    axis(0.85, W * 1.1, M.deep, 0.8); // the shaded right side
    if (M.murky) { this.murk(ctx, j, C, W, hx, hy, rx, ry, h, top, axis); this.foam(ctx, j, bx, by, j.W, false, ph); this.crown(ctx, j, bx, by, false, ph); done(ctx); return; }
    axis(-0.1, W * 0.9, deep(M.core, 0.35), 0.55 * fxK(), 'lighter'); // the bright core, lit from within
    axis(-0.25, Math.max(1, W * 0.32), M.core, 0.5, 'lighter');
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.55; ctx.fillStyle = M.core; ctx.beginPath(); ctx.ellipse(hx - rx * 0.2, hy - ry * 0.15, rx * 0.6, ry * 0.58, 0, 0, TAU); ctx.fill(); // the head, fuller and lit
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.strokeStyle = M.spec; ctx.globalAlpha = 0.8; ctx.lineWidth = 1; // the toxic specular: a streak up the lit side, a crescent on the head
    ctx.beginPath(); for (let i = 1; i < N; i++) { const [x, y, hw] = C[i]; ctx[i > 1 ? 'lineTo' : 'moveTo'](Math.round(x - hw * 0.6) + 0.5, y); } ctx.stroke();
    ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(hx, hy, rx * 0.7, ry * 0.7, 0, Math.PI * 1.05, Math.PI * 1.45); ctx.stroke();
    ctx.globalAlpha = 0.95; ctx.fillStyle = M.spec; ctx.fillRect(Math.round(hx - rx * 0.45), Math.round(hy - ry * 0.6), 2, 1);
    if (!slump && h > j.H * 0.6) { // drops breaking off above the head, rounder and smaller the higher they are
      const a = this.t - j.t0;
      for (let i = 0; i < (j.d ? 2 : 3); i++) {
        const u = clamp((a - 0.04 - i * 0.03) / 0.2, 0, 1); if (u <= 0) continue;
        const s = hr * (0.6 - i * 0.14), dx = lean * 0.3 + Math.sin(j.ph + i * 2.3) * 2, dy = hy - ry - s - 2 - (3 + i * 5) * easeOut(u) - i * s * 1.4;
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.75; ctx.fillStyle = M.ink; ctx.beginPath(); ctx.ellipse(hx + dx, dy + 0.6, s + 0.7, s * 1.1 + 0.7, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.95; ctx.fillStyle = M.body; ctx.beginPath(); ctx.ellipse(hx + dx, dy, s, s * 1.1, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = M.core; ctx.beginPath(); ctx.ellipse(hx + dx - s * 0.2, dy - s * 0.1, s * 0.6, s * 0.65, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = M.spec; ctx.fillRect(Math.round(hx + dx - s * 0.45), Math.round(dy - s * 0.6), 1, 1);
      }
    }
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, hx, by - h * 0.5, W * 2 + h * 0.3, deep(M.core, 0.3), 0.22); // light thrown round it
    this.foam(ctx, j, bx, by, j.W, false, ph);
    done(ctx);
  }
  draw(ctx) { // the far jets first, the near ones over them
    const js = this.jets.slice().sort((p, q) => (p.x + p.y) - (q.x + q.y));
    for (const j of js) this.jet(ctx, j);
  }
}
function groundBurst(x, y, r, el, o = {}) {
  if (el === 'blood' || el === 'acid' || el === 'poison') { dual(new GooBurst(x, y, r, el)); if (r >= 2.4) hitStop(0.03); boom(r, o, ELEM[el] ? ELEM[el].sfx : 'thud'); return; }
  groundSlam(x, y, Math.min(2.4, r * 0.75), { boom: false }); // the floor breaks first
  dual(new Burst(x, y, r, el));
  if (el === 'light') for (let i = 0; i < fxN(10); i++) { const q = rand(TAU), s = rand(2, 5); spawn({ type: 'spark', x, y, z: 6, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(60, 160), g: 400, drag: 1, life: rand(0.2, 0.35), size: 1.1, ramp: [MAT.light.lit, MAT.light.body], add: true, hot: '#ffffff', hotV: 200 }); }
  if (r >= 2.4) hitStop(0.03);
  boom(r, o, el === 'shadow' ? 'shadow' : 'thud');
}

class VoidBurst { // an ink ring collapsing to a point, a beat, then black shards and smoke flung out under a cold rim
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 0.75, add: false, rc: reach(x, y, r), fired: false });
    this.end = this.dur;
  }
  update(dt) {
    this.t += dt;
    if (!this.fired && this.t >= 0.16) {
      this.fired = true;
      nova(this.x, this.y, this.r, 'shadow', 'shadow', { dur: 0.3, tail: 0.25 });
      const M = MAT.shadow;
      for (let i = 0; i < fxN(Math.min(18, 8 + this.r * 3)); i++) {
        const q = rand(TAU), s = rand(1, 3) * Math.min(1.6, this.r * 0.6);
        spawn({ type: 'puff', x: this.x, y: this.y, z: rand(4, 14), vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(6, 20), drag: 2.6, life: rand(0.6, 1.1), size: 6, size1: 15, ramp: [M.deep, '#0a1416', M.ink], alpha: 0.5, v: randi(0, 3), rot: rand(TAU), sq: 0.75 });
        if (i % 2) spawn({ type: 'flake', x: this.x, y: this.y, z: 8, vx: Math.cos(q) * s * 1.6, vy: Math.sin(q) * s * 1.6, vz: rand(60, 140), g: 420, life: rand(0.4, 0.7), size: rand(1.5, 2.4), long: 1.6, ramp: ['#0a1214', '#000000'], rot: rand(TAU), vr: rand(-12, 12) });
        mote(this.x, this.y, 8, [M.hot, M.lit, M.body], 30, 0.6);
      }
      light(this.x, this.y, 3 + this.r * 1.5, 1, 20, MAT.shadow.lit);
      if (this.r >= 2.4) hitStop(0.035);
    }
    return this.t < this.dur;
  }
  floor(ctx) {
    if (this.t >= 0.18) return;
    const k = this.t / 0.16, R = Math.max(0.08, this.r * (1 - easeIn(Math.min(1, k)))), [cx, cy] = P(this.x, this.y), M = MAT.shadow;
    onRoom(ctx, this.x, this.y, this.r + 0.4, () => {
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.5; ctx.lineWidth = 8; ringPath(ctx, cx, cy, R, this.rc); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.7 * k; edge(ctx, cx, cy, R, this.rc, 1.5);
    });
    done(ctx);
  }
  draw(ctx) {
    if (this.t >= 0.18) return;
    const [cx, cy] = P(this.x, this.y), k = this.t / 0.16;
    ctx.globalCompositeOperation = 'source-over'; glow(ctx, cx, cy - 10, 10 + 16 * k, '#000000', 0.6 * k);
    ctx.globalCompositeOperation = 'lighter'; hot(ctx, cx, cy - 10, 2 + 2 * k, SHADOW.hot, 0.7 * k);
    done(ctx);
  }
}

const BLAST_EL = { phys: 'shock', holy: 'holy', shadow: 'shadow', arcane: 'arcane', blood: 'splash', acid: 'splash', poison: 'splash' };
function matBurst(x, y, r, el, o) { // a plain explosion in its element's material (small, cheap: these come by the dozen)
  const st = BLAST_EL[el], M = mat(el);
  nova(x, y, r, st, el, { dur: 0.16 + Math.min(r, 3) * 0.05, tail: 0.18, foe: o.src && o.src.team === 'enemy', dust: 0.6 });
  const n = fxN(Math.min(12, 4 + Math.round(r * 3)));
  for (let i = 0; i < n; i++) {
    const q = rand(TAU), s = rand(1, 2.6) * Math.min(1.5, 0.5 + r * 0.5), vx = Math.cos(q) * s, vy = Math.sin(q) * s;
    if (st === 'shock') { if (i % 2) dustPuff(x, y, 1.3, vx * 0.5, vy * 0.5, 0.4); else chip(x, y, rocks(), vx, vy); }
    else if (st === 'splash') { drop(x, y, i % 2 ? M.body : M.lit, vx, vy, 90); if (el === 'blood' && i % 3 === 0) spawn({ type: 'blood', x, y, z: 8, vx, vy, vz: rand(30, 80), g: 260, life: 1, size: 1.6, color: '#8a0010' }); }
    else if (st === 'shadow') spawn({ type: 'puff', x, y, z: rand(4, 12), vx: vx * 0.6, vy: vy * 0.6, vz: rand(6, 16), drag: 2.4, life: rand(0.5, 0.9), size: 5, size1: 11, ramp: [M.deep, '#0a1416', M.ink], alpha: 0.42, v: randi(0, 3), rot: rand(TAU), sq: 0.8 });
    else mote(x, y, rand(6, 14), [M.hot, el === 'arcane' && i % 2 ? M.alt : M.lit, M.body], 30, 0.6);
  }
  if (st === 'holy' || st === 'arcane') addFx({ t: 0, end: 0.12, add: true, update(dt) { this.t += dt; return this.t < this.end; },
    draw(ctx) { const k = this.t / this.end, [px, py] = P(x, y, 10); star(ctx, px, py, (10 + r * 6) * (0.7 + 0.3 * k), M.lit, 0.75 * (1 - k)); streak(ctx, px, py, 30 + r * 14, 1.6, deep(M.lit, 0.2), 0.6 * (1 - k)); done(ctx); } });
  light(x, y, 2 + r * 2.2, 1, 20, M.lit);
  boom(r, o, r > 1.2 ? 'explode' : ELEM[el] ? ELEM[el].sfx : 'phys');
}

function blastHook(x, y, r, el, fx, o) {
  if (o.lightFx || el === 'astral' || astro(o) || el === 'fire' || el === 'cold') return false; // (fire and frost blasts: their own files)
  switch (fx) {
    case 'pillar': case 'holy': pillar(x, y, r, el, o); return true;
    case 'eruption': if (el === 'phys') return false; if (el === 'holy') { pillar(x, y, r, el, o); return true; } groundBurst(x, y, r, el, o); return true;
    case 'void': dual(new VoidBurst(x, y, r)); boom(r, o, 'shadow'); return true;
    case 'bomb': // a concussion: a pop, the air bending out to the edge, dust thrown in a ring
      shockwave(x, y, r, { k: 0.1, dur: 0.32, dust: true, color: '#f0e6d8' });
      nova(x, y, r, 'shock', 'phys', { dur: 0.3, tail: 0.2 });
      addFx({ t: 0, end: 0.07, add: true, update(dt) { this.t += dt; return this.t < this.end; }, draw(ctx) { const [px, py] = P(x, y, 8); glow(ctx, px, py, 26 + r * 8, '#c8b8a0', 0.5 * (1 - this.t / this.end)); hot(ctx, px, py, 4, '#ffffff', 0.8 * (1 - this.t / this.end)); done(ctx); } });
      boom(r, o); return true;
    case 'sonic': nova(x, y, r, 'sonic', el, { dur: 0.3 }); boom(r * 0.6, o, ELEM[el] ? ELEM[el].sfx : 'phys'); return true;
    case 'explosion': if (el === 'light' || !BLAST_EL[el]) return false; matBurst(x, y, r, el, o); return true;
  }
  return false;
}

// ================================================================ zones
const zk = (ar) => Math.min(1, ar.t * 3) * Math.min(1, (ar.dur - ar.t) * 2);
const QUAKE_P = 0.7; // a quake's pulse: three heave rings and a jolt
const ZONES = {
  holy: { // a gold circle of light: a groove, a band and a bright line, small crosses turning inside, motes rising
    tick(ar, dt) { if (Math.random() < dt * 7 * ar.r) { const [x, y] = at(ar.x, ar.y, rand(TAU), Math.sqrt(Math.random()) * ar.r); mote(x, y, rand(2, 12), ['#fffbe6', '#ffe596', '#f0a830'], 22, 1.4); } light(ar.x, ar.y, ar.r * 1.4, 0.3 * zk(ar), 20, '#ffd860'); },
    draw(ctx, ar) {
      const k = zk(ar), [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, M = MAT.holy, rc = ar._gz.rc;
      onRoom(ctx, ar.x, ar.y, ar.r + 0.3, () => {
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R, deep(M.body, 0.35), 0.12 * k);
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = 0.4 * k; ctx.lineWidth = 4; ringPath(ctx, x, y + 1, ar.r, rc); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = M.body; ctx.globalAlpha = 0.38 * k * fxK(); ctx.lineWidth = 3; ringPath(ctx, x, y, ar.r - 0.03, rc); ctx.stroke();
        ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.85 * k; ctx.lineWidth = 1; ringPath(ctx, x, y, ar.r, rc); ctx.stroke();
        const n = 8, rr = R * 0.7; // the small crosses of the inner ring, turning
        for (let i = 0; i < n; i++) {
          const q = (i / n) * TAU + ar.t * 0.4, px = x + Math.cos(q) * rr, py = y + Math.sin(q) * rr * ISO, tw = 0.5 + 0.5 * Math.sin(ar.t * 3 + i * 1.7);
          streak(ctx, px, py, 10, 1, deep(M.lit, 0.2), 0.55 * k * tw); streak(ctx, px, py - 1, 7, 1, deep(M.lit, 0.2), 0.5 * k * tw, Math.PI / 2);
        }
      });
      done(ctx); return true;
    },
  },
  shield: { // a shield dome: its silhouette and a scan band of cyan light, sparkles where it flickers, the emitter at its heart
    tick(ar) { light(ar.x, ar.y, ar.r * 1.4, 0.35 * zk(ar), 30, '#7fe0ff'); },
    draw(ctx, ar) {
      const k = zk(ar), [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, H = R * 0.62, t = ar.t, C = '#7fe0ff', D = '#1a5a8a';
      onRoom(ctx, ar.x, ar.y, ar.r + 0.3, () => {
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R, D, 0.18 * k);
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#04101a'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y + 1, R, R * ISO, 0, 0, TAU); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = C; ctx.globalAlpha = 0.85 * k; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
      });
      ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#04101a'; ctx.globalAlpha = 0.3 * k; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, R + 1, H + 1, 0, Math.PI, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.12 * k; ctx.fillStyle = D; ctx.beginPath(); ctx.ellipse(x, y, R, H, 0, Math.PI, TAU); ctx.ellipse(x, y, R, R * ISO, 0, 0, Math.PI); ctx.fill();
      ctx.strokeStyle = deep(C, 0.15); ctx.lineWidth = 2; ctx.globalAlpha = 0.8 * k; ctx.beginPath(); ctx.ellipse(x, y, R, H, 0, Math.PI, TAU); ctx.stroke();
      ctx.strokeStyle = deep(C, 0.3); ctx.globalAlpha = 0.3 * k; ctx.lineWidth = 1; // meridians and parallels: the shield's lattice
      for (const m of [0.35, 0.7]) { ctx.beginPath(); ctx.ellipse(x, y, R * m, H, 0, Math.PI, TAU); ctx.stroke(); }
      for (const m of [0.4, 0.75]) { const w = R * Math.sqrt(1 - m * m); ctx.beginPath(); ctx.ellipse(x, y - H * m, w, w * ISO, 0, 0, TAU); ctx.stroke(); }
      const s = (t * 0.6) % 1, bh = H * Math.sin(Math.PI * 0.5 * s), bw = R * Math.cos(Math.asin(Math.min(1, bh / H))); // the scan band climbing
      ctx.strokeStyle = C; ctx.globalAlpha = 0.5 * k * (1 - s); ctx.beginPath(); ctx.ellipse(x, y - bh, Math.max(1, bw), Math.max(1, bw * ISO), 0, 0, TAU); ctx.stroke();
      for (let i = 0; i < 5; i++) { const q = Math.PI + ((i * 0.61803 + Math.floor(t * 3) * 0.37) % 1) * Math.PI, f = Math.max(0, Math.sin(t * 9 + i * 2)); star(ctx, x + Math.cos(q) * R * 0.9, y + Math.sin(q) * H * 0.9, 5, C, 0.7 * k * f); }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = k; ctx.fillStyle = '#1a2028'; ctx.beginPath(); ctx.ellipse(x, y, 7, 3.5, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; hot(ctx, x, y - 2, 3, C, 0.8 * k);
      done(ctx); return true;
    },
  },
  slime: { // a living pool of gel: a lobed outline that keeps clear of the walls, translucent and darker at its heart, a
    // lighter meniscus, glints drifting over it, bubbles swelling and popping, drips beading at its edge, motes rising
    init(ar) {
      const g = ar._gz;
      g.bub = []; g.vr = seenReach(ar.x, ar.y, ar.r);
      g.lumps = Array.from({ length: fxN(clamp(Math.round(ar.r * 2), 2, 5)) }, () => ({ q: rand(TAU), d: Math.sqrt(Math.random()) * 0.6, ph: rand(TAU), sp: rand(0.8, 1.5), s: rand(5, 8) }));
      g.drip = Array.from({ length: fxN(clamp(Math.round(ar.r * 3), 3, 7)) }, () => ({ q: rand(TAU), ph: rand(TAU), sp: rand(1.2, 2.2), s: rand(2, 3.2) }));
    },
    tick(ar, dt) {
      const g = ar._gz, k = zk(ar), M = MAT.acid;
      if (g.bub.length < 4 && ar.t < ar.dur - 0.6 && Math.random() < dt * 2.4 * clamp(ar.r * 0.6, 0.7, 1.4)) { // 3-4 big bubbles surfacing slowly at a time
        const q = rand(TAU), d = Math.sqrt(Math.random()) * Math.min(ar.r, reachAt(g.vr, q) - 0.45) * 0.75;
        if (d > 0) { const [x, y] = at(ar.x, ar.y, q, d); g.bub.push({ x, y, t: 0, life: rand(1.1, 1.8), s: rand(5, 8) }); }
      }
      for (let i = g.bub.length - 1; i >= 0; i--) {
        const b = g.bub[i];
        if ((b.t += dt) < b.life) continue;
        g.bub.splice(i, 1); pop(b.x, b.y, b.s * 0.8, [M.hot, M.lit], 1.4);
        for (let j = 0; j < 3; j++) { const q = rand(TAU), sp = rand(0.4, 1); drop(b.x, b.y, j ? M.lit : M.body, Math.cos(q) * sp, Math.sin(q) * sp, 50); }
      }
      if (Math.random() < dt * 6 * ar.r * k) { const q = rand(TAU), [x, y] = at(ar.x, ar.y, q, Math.sqrt(Math.random()) * Math.max(0, Math.min(ar.r, reachAt(g.vr, q) - 0.3)) * 0.85); mote(x, y, rand(1, 4), [M.hot, M.lit, M.body], 16, 1.3); } // glowing motes rising off it
      light(ar.x, ar.y, ar.r * 1.4, 0.4 * k, 10, '#4a90ff');
    },
    draw(ctx, ar) {
      const k = zk(ar), g = ar._gz, [x, y] = P(ar.x, ar.y), grow = easeOut(Math.min(1, ar.t * 2.4)), R = ar.r * R2PX * (0.35 + 0.65 * grow), t = ar.t, sd = g.seed, M = MAT.acid;
      // the radius at screen angle q: the floor's reach less a margin (it never runs into a wall's base), lobed by two noises
      const rad = (q) => Math.max(4, Math.min(R, (reachAt(g.vr, q) - 0.22) * R2PX)) * (0.88 + 0.08 * noise2(Math.cos(q) * 1.4 + sd, Math.sin(q) * 1.4 + t * 0.35) + 0.035 * noise2(Math.cos(q) * 4 + sd, Math.sin(q) * 4 - t * 0.6)); // lobes only ever shrink it
      const N = 44, pts = arr(N, (i) => { const q = (i / N) * TAU, r = rad(q); return [Math.cos(q) * r, Math.sin(q) * r]; }); // local, unsquashed
      const path = (s = 1) => { const p = new Path2D(); pts.forEach(([a, b], i) => p[i ? 'lineTo' : 'moveTo'](a * s, b * s)); p.closePath(); return p; };
      const body = path(), Rg = R * 1.02;
      ctx.save(); noWalls(ctx, ar.x, ar.y, ar.r + 0.3); { // (the outline itself keeps to the seen floor; only the walls in front are clipped out)
        ctx.save(); ctx.translate(x, y + 1.5); ctx.scale(1, ISO);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * k; ctx.fillStyle = M.ink; ctx.fill(body); // its thickness: a dark under-edge
        ctx.translate(0, -1.5 / ISO);
        const gr = ctx.createRadialGradient(-R * 0.1, -R * 0.15, R * 0.05, 0, 0, Rg); // dark at its heart, lighter toward the meniscus
        gr.addColorStop(0, 'rgba(24,70,150,0.78)'); gr.addColorStop(0.45, 'rgba(18,58,138,0.7)'); gr.addColorStop(0.78, 'rgba(34,98,200,0.56)'); gr.addColorStop(0.92, 'rgba(70,140,235,0.6)'); gr.addColorStop(1, 'rgba(150,205,255,0.72)');
        ctx.globalAlpha = k; ctx.fillStyle = gr; ctx.fill(body);
        ctx.globalAlpha = 0.5 * k; ctx.strokeStyle = M.lit; ctx.lineWidth = 1.5; ctx.stroke(body); // the meniscus
        ctx.globalAlpha = 0.85 * k; ctx.strokeStyle = M.ink; ctx.lineWidth = 1; ctx.save(); ctx.scale(1.012, 1.012); ctx.stroke(body); ctx.restore(); // a dark hairline outside it, so the edge holds on any floor
        ctx.restore();
        ctx.save(); ctx.translate(x, y); ctx.scale(1, ISO); ctx.clip(body); ctx.scale(1, 1 / ISO); ctx.translate(-x, -y);
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x + R * 0.1, y - 2, R * 0.85, M.body, 0.24 * k); // the gel's own glow, so it reads as lit liquid, not a hole
        ctx.save(); ctx.translate(x, y); ctx.scale(1, ISO); // the meniscus: a band of light just inside the rim where the gel climbs the floor, brightest on the far side
        ctx.strokeStyle = M.lit; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.28 * k * fxK(); ctx.lineWidth = 5; ctx.stroke(path(0.95));
        ctx.globalAlpha = 0.5 * k * fxK(); ctx.lineWidth = 1.5; ctx.stroke(path(0.965));
        ctx.restore();
        const sh = 0.75 + 0.25 * Math.sin(t * 1.3 + sd); // a soft wet specular streak across its far side, shimmering slowly
        for (const [w, al, col] of [[8, 0.12, M.lit], [4, 0.24, M.lit], [1.5, 0.55, M.hot]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.globalAlpha = al * sh * k * fxK(); ctx.beginPath(); ctx.ellipse(x - R * 0.06, y - R * 0.04 * ISO, R * 0.6, R * 0.6 * ISO, 0, Math.PI * (1.12 + 0.02 * w), Math.PI * (1.5 - 0.02 * w)); ctx.stroke(); }
        ctx.restore(); ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5 * k * fxK(); ctx.strokeStyle = deep(M.lit, 0.1); ctx.lineWidth = 1; ctx.beginPath(); // light caught on its near lip, inset a little
        for (let i = 2; i <= N / 2 - 2; i++) { const [a, b] = pts[i]; ctx[i > 2 ? 'lineTo' : 'moveTo'](x + a * 0.93, y + b * 0.93 * ISO - 1); }
        ctx.stroke();
        for (const l of g.lumps) { // slow bulges: a lit dome rising, then sinking back
          const e = 0.5 + 0.5 * Math.sin(t * l.sp + l.ph), r0 = Math.min(rad(l.q) * 0.8, l.d * R), lx = x + Math.cos(l.q) * r0, ly = y + Math.sin(l.q) * r0 * ISO, s = l.s * (0.6 + 0.5 * e);
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.32 * k * e; ctx.fillStyle = M.body; ctx.beginPath(); ctx.ellipse(lx, ly - s * 0.25, s, s * 0.55, 0, 0, TAU); ctx.fill();
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * k * e; ctx.strokeStyle = M.lit; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(lx, ly - s * 0.3, s * 0.8, s * 0.42, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
        }
        for (let i = 0; i < 3; i++) { // glints drifting over the surface
          const q = sd + i * 2.1 + t * (0.25 + i * 0.07), d = (0.25 + 0.4 * (0.5 + 0.5 * noise2(i * 3.3, t * 0.3 + sd))) * rad(q), gx = Math.round(x + Math.cos(q) * d), gy = Math.round(y + Math.sin(q) * d * ISO), a = 0.55 + 0.45 * Math.sin(t * 3 + i * 2);
          ctx.globalAlpha = 0.75 * a * k; ctx.fillStyle = M.hot; ctx.fillRect(gx - 1, gy, 3, 1); ctx.fillRect(gx, gy - 1, 1, 1);
          ctx.globalAlpha = 0.35 * a * k * fxK(); ctx.fillStyle = M.lit; ctx.fillRect(gx - 3, gy, 7, 1);
        }
        for (const b of g.bub) { // bubbles surfacing: a dark ring of disturbed gel, a dome swelling slowly, its lit rim and a crescent of light, then it pops (tick)
          const u = b.t / b.life, e = easeOut(Math.min(1, u * 1.25)), [bx, by] = P(b.x, b.y), s = b.s * e, wob = 1 + 0.06 * Math.sin(b.t * 14);
          if (s < 0.8) continue;
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * k; ctx.strokeStyle = M.ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(bx, by + 0.5, s * 1.5, s * 0.6, 0, 0, TAU); ctx.stroke();
          ctx.globalAlpha = 0.8 * k; ctx.fillStyle = M.deep; ctx.beginPath(); ctx.ellipse(bx, by - s * 0.45, s * wob, s * 0.8 / wob, 0, 0, TAU); ctx.fill();
          ctx.globalAlpha = 0.45 * k; ctx.fillStyle = M.body; ctx.beginPath(); ctx.ellipse(bx + s * 0.15, by - s * 0.3, s * 0.6, s * 0.45, 0, 0, TAU); ctx.fill(); // light through its far wall
          ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.8 * k; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(bx, by - s * 0.45, s * wob, s * 0.8 / wob, 0, 0, TAU); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = M.hot; ctx.globalAlpha = 0.7 * k; ctx.beginPath(); ctx.ellipse(bx, by - s * 0.45, s * 0.68, s * 0.55, 0, Math.PI * 1.1, Math.PI * 1.55); ctx.stroke();
          ctx.fillStyle = M.hot; ctx.globalAlpha = 0.95 * k; ctx.fillRect(Math.round(bx - s * 0.45), Math.round(by - s * 0.95), 2, 1);
        }
        ctx.globalCompositeOperation = 'source-over';
        for (const d of g.drip) { // drips beading at the edge, swelling out and drawn back
          const e = 0.5 + 0.5 * Math.sin(t * d.sp + d.ph), q = d.q + t * 0.05, r0 = rad(q) * (0.97 + 0.08 * e), dx = x + Math.cos(q) * r0, dy = y + Math.sin(q) * r0 * ISO, s = d.s * (0.6 + 0.4 * e);
          ctx.globalAlpha = 0.7 * k; ctx.fillStyle = M.body; ctx.beginPath(); ctx.ellipse(dx, dy, s, s * 0.6, 0, 0, TAU); ctx.fill();
          ctx.globalAlpha = 0.6 * k; ctx.strokeStyle = M.ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(dx, dy + 0.5, s, s * 0.6, 0, 0.2, Math.PI - 0.2); ctx.stroke();
          ctx.fillStyle = M.hot; ctx.globalAlpha = 0.85 * k; ctx.fillRect(Math.round(dx - s * 0.4), Math.round(dy - s * 0.3), 1, 1);
        }
      }
      ctx.restore(); done(ctx); return true;
    },
  },
  storm: { // a crackle field: gusts circling its rim, small arcs snapping across the floor inside on holds
    tick(ar, dt) {
      const g = ar._gz;
      if (hold() !== g.h) {
        g.h = hold(); g.arcs = [];
        const n = Math.random() < 0.7 ? 1 + (Math.random() < 0.4) : 0;
        for (let i = 0; i < n; i++) { const q = rand(TAU), d = rand(0.2, 0.9) * ar.r, [x0, y0] = at(ar.x, ar.y, q, d), [x1, y1] = at(ar.x, ar.y, q + rand(0.4, 1.1), d * rand(0.6, 1.1)); if (ar.world.map.isFloor(x0, y0) && ar.world.map.isFloor(x1, y1)) g.arcs.push({ x0, y0, x1, y1 }); }
        if (g.arcs.length) light(ar.x, ar.y, ar.r * 1.6, 0.8, 20, '#a8ccff');
      }
      if (Math.random() < dt * 6) { const q = rand(TAU), [x, y] = at(ar.x, ar.y, q, ar.r * rand(0.85, 1)); dustPuff(x, y, 0.8, -Math.sin(q) * 2, Math.cos(q) * 2, 0.2); }
    },
    draw(ctx, ar) {
      const k = zk(ar), [x, y] = P(ar.x, ar.y), M = MAT.light, rc = ar._gz.rc, t = ar.t;
      onRoom(ctx, ar.x, ar.y, ar.r + 0.3, () => {
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, ar.r * R2PX, deep(M.body, 0.5), 0.1 * k);
        for (let i = 0; i < 16; i++) { // gusts circling the rim (and a second, faster band inside it)
          const inner = i >= 10, rr = ar.r * (inner ? 0.72 : 1) * R2PX, q = (i / (inner ? 6 : 10)) * TAU + t * (inner ? 3.4 : 2.2), sp = inner ? 0.6 : 0.45;
          if (ar.r * (inner ? 0.72 : 1) > reachAt(rc, q) + 0.05) continue;
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#0a0e18'; ctx.globalAlpha = 0.3 * k; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(x, y + 1.3, rr, rr * ISO, 0, q, q + sp); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(M.lit, 0.2); ctx.globalAlpha = (inner ? 0.5 : 0.85) * k; ctx.lineWidth = inner ? 1.5 : 2.4;
          ctx.beginPath(); ctx.ellipse(x, y, rr, rr * ISO, 0, q, q + sp); ctx.stroke();
          ctx.lineWidth = 1; ctx.globalAlpha = 0.6 * k; ctx.beginPath(); ctx.ellipse(x, y, rr, rr * ISO, 0, q + sp, q + sp * 1.6); ctx.stroke();
        }
      });
      for (const a of ar._gz.arcs || []) drawBolt(ctx, [{ p: jagPts(isoX(a.x0, a.y0), isoY(a.x0, a.y0) - 2, isoX(a.x1, a.y1), isoY(a.x1, a.y1) - 2, 0.3, 6), w: 1 }], M.lit, 0.85 * k, 1.3, M.hot, 1, 0.8, M.body);
      done(ctx); return true;
    },
  },
  spike: { // a field of caltrops: dark iron points with lit tips, one or two glinting at a time
    init(ar) {
      const g = ar._gz, n = fxN(clamp(Math.round(ar.r * ar.r * 7), 10, 40)), map = ar.world.map;
      g.dark = new Path2D(); g.lit = new Path2D(); g.pts = [];
      for (let i = 0; i < n; i++) {
        const [cx, cy] = at(ar.x, ar.y, rand(TAU), Math.sqrt(Math.random()) * ar.r * 0.95);
        if (!map.isFloor(cx, cy)) continue;
        const [px, py] = P(cx, cy), s = rand(3.2, 4.4), a = rand(TAU);
        for (let j = 0; j < 3; j++) { const q = a + (j / 3) * TAU; g.dark.moveTo(px, py); g.dark.lineTo(px + Math.cos(q) * s * 1.3, py + Math.sin(q) * s * 0.6 + 0.5); }
        g.dark.moveTo(px, py); g.dark.lineTo(px + rand(-0.5, 0.5), py - s * 1.3);
        g.lit.moveTo(px, py - s * 0.6); g.lit.lineTo(px, py - s * 1.3);
        g.pts.push([px, py - s * 1.3]);
      }
    },
    tick() {},
    draw(ctx, ar) {
      const g = ar._gz, k = zk(ar), [x, y] = P(ar.x, ar.y);
      onRoom(ctx, ar.x, ar.y, ar.r + 0.3, () => { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.22 * k; ctx.lineWidth = 2; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.ellipse(x, y, ar.r * R2PX, ar.r * R2PX * ISO, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]); });
      ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
      ctx.globalAlpha = 0.55 * k; ctx.strokeStyle = '#000000'; ctx.lineWidth = 3.2; ctx.translate(0, 1); ctx.stroke(g.dark); ctx.translate(0, -1);
      ctx.globalAlpha = k; ctx.strokeStyle = '#4a4e56'; ctx.lineWidth = 1.8; ctx.stroke(g.dark);
      ctx.strokeStyle = '#e4e8f0'; ctx.lineWidth = 1.2; ctx.stroke(g.lit);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < g.pts.length; i++) { const tw = Math.sin(ar.t * 2.3 + i * 2.39); if (tw > 0.88) star(ctx, g.pts[i][0], g.pts[i][1], 7, '#e8f0ff', k * Math.min(1, (tw - 0.88) * 10)); }
      done(ctx); return true;
    },
  },
  flash: { // a spotlight: a cone of light down from above onto a crisp pool, motes turning in the beam
    tick(ar, dt) { if (Math.random() < dt * 8) { const [x, y] = at(ar.x, ar.y, rand(TAU), Math.sqrt(Math.random()) * ar.r * 0.8); spawn({ type: 'ember', x, y, z: rand(20, 120), vx: rand(-0.1, 0.1), vy: rand(-0.1, 0.1), vz: rand(-8, 8), life: rand(1, 1.8), size: rand(0.5, 0.8), ramp: ['#fff8e8', '#ffe8b8'], add: true, fl: 5, seed: rand(9) }); } light(ar.x, ar.y, ar.r * 1.5, 0.5 * zk(ar), 40, '#fff0d0'); },
    draw(ctx, ar) {
      const k = zk(ar), [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, top = y - 230, C = '#fff0d0';
      onRoom(ctx, ar.x, ar.y, ar.r + 0.3, () => {
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.4 * k; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(x, y, R + 3, (R + 3) * ISO, 0, 0, TAU); ctx.stroke(); // the dark round it
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, R * 1.05, deep(C, 0.3), 0.8 * k); floorGlow(ctx, x, y, R * 0.7, deep(C, 0.15), 0.35 * k);
        ctx.strokeStyle = C; ctx.globalAlpha = 0.9 * k; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
      });
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * k * fxK();
      ctx.save(); ctx.beginPath(); ctx.moveTo(x - R * 0.22, top); ctx.lineTo(x + R * 0.22, top); ctx.lineTo(x + R, y); ctx.ellipse(x, y, R, R * ISO, 0, 0, Math.PI); ctx.closePath(); ctx.clip();
      ctx.drawImage(shaftSprite(deep(C, 0.3)), x - R * 1.1, top, R * 2.2, y - top + R * ISO); ctx.restore();
      done(ctx); return true;
    },
  },
  wind: { // a gale vortex: gust streaks and leaves spiralling in to its eye
    tick(ar, dt) {
      if (Math.random() < dt * 6 * ar.r) { const q = rand(TAU), [x, y] = at(ar.x, ar.y, q, ar.r * rand(0.6, 1)); dustPuff(x, y, 1, -Math.sin(q - Math.PI / 4) * 2.5, Math.cos(q - Math.PI / 4) * 2.5, 0.3); }
      if (Math.random() < dt * 9 * ar.r) {
        const q = rand(TAU), d = ar.r * rand(0.7, 1), [x, y] = at(ar.x, ar.y, q, d);
        spawn({ type: 'flake', x, y, z: rand(2, 16), vx: 0, vy: 0, vz: 0, life: rand(0.8, 1.3), size: rand(1.2, 2), long: 1.6, ramp: Math.random() < 0.6 ? ['#7a8a3a', '#5a6a2a'] : ['#9a7a4a', '#6a5232'], rot: rand(TAU), vr: rand(-10, 10),
          vortex: { owner: ar, angle: q - Math.PI / 4, omega: 4.5, radius: d, radial: -d * 0.7, rise: 12 } });
      }
    },
    draw(ctx, ar) {
      const k = zk(ar), [x, y] = P(ar.x, ar.y), R = ar.r * R2PX, t = ar.t, M = WIND;
      onRoom(ctx, ar.x, ar.y, ar.r + 0.3, () => {
        for (const pass of [0, 1]) {
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = pass ? M.lit : M.ink;
          for (let i = 0; i < 14; i++) { // log-spiral gusts drawn in to the eye
            const ph = ((t * 0.7 + i / 14) % 1), q0 = (i / 14) * TAU * 1.618 + t * 3, r0 = R * (1 - ph * 0.75);
            let px0 = 0, py0 = 0;
            for (let j = 0; j <= 5; j++) { const u = j / 5, q = q0 - u * 0.7, rr = r0 * (1 + u * 0.18), px = x + Math.cos(q) * rr, py = y + Math.sin(q) * rr * ISO + (pass ? 0 : 1.2); if (j) { ctx.globalAlpha = (pass ? 0.8 : 0.3) * k * Math.sin(Math.PI * ph) * (1 - u * 0.8); ctx.lineWidth = Math.max(1, Math.round((pass ? 3.4 : 4) * (1 - u * 0.6))); ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px, py); ctx.stroke(); } px0 = px; py0 = py; }
          }
        }
        ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.25 * k; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
      });
      done(ctx); return true;
    },
  },
  void: { // defiled ground: an ink blot with a ragged edge, a cold rim in broken blotches, cracks glowing, dark wisps rising
    init(ar) { const g = ar._gz; g.cr = new Path2D(); const [cx, cy] = P(ar.x, ar.y); for (let i = 0; i < 7; i++) { const q = rand(TAU); let px = cx + Math.cos(q) * 6, py = cy + Math.sin(q) * 3; g.cr.moveTo(px, py); for (let j = 0; j < 4; j++) { const d = ar.r * R2PX * 0.2; px += Math.cos(q + rand(-0.5, 0.5)) * d; py += Math.sin(q + rand(-0.5, 0.5)) * d * ISO; g.cr.lineTo(px, py); } } },
    tick(ar, dt) {
      if (Math.random() < dt * 5 * ar.r) { const [x, y] = at(ar.x, ar.y, rand(TAU), Math.sqrt(Math.random()) * ar.r * 0.85); spawn({ type: 'puff', x, y, z: 1, vz: rand(8, 16), drag: 1, life: rand(1, 1.6), size: 4, size1: 12, ramp: [SHADOW.deep, '#0a1416', SHADOW.ink], alpha: 0.36, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.5, 0.5), sq: 0.8 }); }
      if (Math.random() < dt * 3 * ar.r) { const [x, y] = at(ar.x, ar.y, rand(TAU), Math.sqrt(Math.random()) * ar.r); mote(x, y, 2, [SHADOW.hot, SHADOW.rim, MAT.shadow.body], 16, 1); }
      light(ar.x, ar.y, ar.r * 1.2, 0.25 * zk(ar), 10, SHADOW.rim);
    },
    draw(ctx, ar) {
      const k = zk(ar), [x, y] = P(ar.x, ar.y), R = ar.r * R2PX * Math.min(1, 0.3 + ar.t * 2.5), sd = ar._gz.seed, t = ar.t;
      const outline = (s) => { ctx.beginPath(); for (let i = 0; i <= 40; i++) { const q = (i / 40) * TAU, rr = R * s * (1 + 0.12 * noise2(Math.cos(q) * 2 + sd, Math.sin(q) * 2 + t * 0.2)); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * rr, y + Math.sin(q) * rr * ISO); } ctx.closePath(); };
      onRoom(ctx, ar.x, ar.y, ar.r + 0.4, () => {
        ctx.globalCompositeOperation = 'source-over'; outline(1); ctx.globalAlpha = 0.42 * k; ctx.fillStyle = SHADOW.ink; ctx.fill();
        outline(0.75); ctx.globalAlpha = 0.3 * k; ctx.fill();
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (0.35 + 0.15 * Math.sin(t * 2)) * k; ctx.strokeStyle = MAT.shadow.body; ctx.lineWidth = 1; ctx.stroke(ar._gz.cr);
        outline(1); ctx.strokeStyle = SHADOW.rim; ctx.lineWidth = 1;
        ctx.setLineDash([9, 6, 3, 8]); ctx.lineDashOffset = -t * 6; ctx.globalAlpha = 0.6 * k; ctx.stroke(); ctx.setLineDash([]);
      });
      done(ctx); return true;
    },
  },
  earth: { // a quake: the floor splits at once along radial cracks that glow hot in their seams (a lit lip on the far side
    // of each), a dark shock ring races out under the pack, chunks of floor are thrown up out of the cracks and fall back,
    // a two-tone dust ring is flung out; then the ground heaves in waves (each pulse re-lights the cracks), rubble jitters
    init(ar) {
      const g = ar._gz, R = ar.r, map = ar.world.map;
      g.ember = clsOf(ar.o) === 'barbarian' ? '#ff9a38' : tintOf(ar.o, ar.el); g.pt = -9;
      g.cr = []; // crack segments in tiles: a -> b, d = distance of b from the centre, w = width px
      const walk = (x, y, q, len, w0, d0, br) => {
        const st = 0.32, n = Math.max(2, Math.round(len / st)), bi = Math.round(n * rand(0.35, 0.6));
        for (let i = 1; i <= n; i++) {
          q += rand(-0.38, 0.38) * (i > 1 ? 1 : 0.4);
          const nx = x + Math.cos(q) * st, ny = y + Math.sin(q) * st;
          if (!map.isFloor(nx, ny) || !seen(nx, ny)) break;
          const u = i / n, d = d0 + i * st;
          g.cr.push({ ax: x, ay: y, bx: nx, by: ny, d, w: Math.max(1, w0 * (1 - u * 0.8)) });
          if (br && i === bi) walk(nx, ny, q + (Math.random() < 0.5 ? -1 : 1) * rand(0.6, 0.95), len * rand(0.3, 0.45), w0 * 0.55, d, false);
          x = nx; y = ny;
        }
      };
      const n = 6 + (R > 2.4), a0 = rand(TAU);
      for (let i = 0; i < n; i++) {
        const q = a0 + ((i + rand(-0.28, 0.28)) / n) * TAU; // (a tile-space angle; reach is indexed by at()'s screen-turned angle)
        const len = Math.min(R * rand(0.72, 0.95), reachAt(g.rc, q + Math.PI / 4) - 0.3);
        if (len > 0.4) walk(ar.x, ar.y, q, len, rand(4.4, 6), 0, true);
      }
      g.rub = [];
      for (let i = 0; i < fxN(clamp(Math.round(R * 7), 10, 24)); i++) {
        const q = rand(TAU), d = Math.min(R, reachAt(g.rc, q) - 0.25) * rand(0.86, 1.02);
        if (d < 0.5) continue;
        const [x, y] = at(ar.x, ar.y, q, d);
        if (seen(x, y)) g.rub.push({ x, y, s: rand(2.6, 4.6), r: rand(TAU), n: randi(5, 7), ph: rand(TAU) });
      }
      // chunks of floor thrown up out of the cracks (drawn over the bodies: they fly 20-30 px)
      const cols = [tone(0.3), tone(0.95), tone(1.45), tone(2.1)], ch = []; // lighter than the floor they leave, so they read against it in flight
      g.toss = (n, h0, h1, t0) => {
        const segs = g.cr.filter((s) => s.d > R * 0.2 && s.d < R * 0.8);
        for (let i = 0; i < n && segs.length && ch.length < 14; i++) {
          const s = segs[randi(0, segs.length - 1)], out = Math.atan2(s.by - ar.y, s.bx - ar.x), sp = rand(0.4, 1.1), h = rand(h0, h1);
          ch.push({ x: s.bx, y: s.by, z: 0, vx: Math.cos(out) * sp, vy: Math.sin(out) * sp, vz: Math.sqrt(2 * 560 * h), t0: ar.t + t0 + rand(0, 0.08), s: rand(6.5, 8.5) * (h0 > 15 ? 1 : 0.6), n: randi(5, 6), rot: rand(TAU), vr: rand(-9, 9), hop: false, rest: -1, sd: rand(9) });
        }
      };
      g.toss(fxN(randi(4, 6)), 20, 30, 0.03);
      addFx({ update(dt) {
        const m = G.world && G.world.map;
        for (let i = ch.length - 1; i >= 0; i--) {
          const c = ch[i];
          if (ar.t < c.t0) continue;
          if (c.rest >= 0) { if ((c.rest += dt) > 1.3) ch.splice(i, 1); continue; }
          c.vz -= 560 * dt; c.z += c.vz * dt; c.rot += c.vr * dt;
          const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
          if (m && !m.isFloor(nx, ny)) { c.vx *= -0.3; c.vy *= -0.3; } else { c.x = nx; c.y = ny; }
          if (c.z <= 0) { c.z = 0; if (!c.hop) { c.hop = true; c.vz *= -0.28; c.vx *= 0.4; c.vy *= 0.4; c.vr *= 0.3; dustPuff(c.x, c.y, 1, 0, 0, 0.4, litDust()); } else c.rest = 0; }
        }
        return ch.length > 0 && ar.t < ar.dur + 1.5;
      }, draw(ctx) {
        ctx.globalCompositeOperation = 'source-over';
        for (const c of ch) {
          if (ar.t < c.t0) continue;
          const [x, y] = P(c.x, c.y), a = c.rest >= 0 ? clamp(1 - (c.rest - 0.9) / 0.4, 0, 1) : 1, s = c.s, sy = y - c.z;
          ctx.globalAlpha = 0.45 * a * clamp(1 - c.z / 50, 0.25, 1); ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(x + 1, y + 0.5, s * (1.2 - Math.min(0.5, c.z / 60)), s * 0.5, 0, 0, TAU); ctx.fill(); // its shadow on the floor
          ctx.globalAlpha = a; ctx.beginPath();
          for (let i = 0; i < c.n; i++) { const q = c.rot + (i / c.n) * TAU, d = s * (0.72 + 0.28 * Math.sin(i * 2.7 + c.sd)); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, sy - s * 0.5 + Math.sin(q) * d * 0.8); }
          ctx.closePath(); ctx.fillStyle = cols[1]; ctx.fill(); ctx.strokeStyle = '#0a0705'; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = cols[2]; ctx.beginPath(); // its lit top face, a smaller facet of the same outline
          for (let i = 0; i < c.n; i++) { const q = c.rot + (i / c.n) * TAU, d = s * 0.55 * (0.72 + 0.28 * Math.sin(i * 2.7 + c.sd)); ctx[i ? 'lineTo' : 'moveTo'](x - s * 0.15 + Math.cos(q) * d, sy - s * 0.85 + Math.sin(q) * d * 0.6); }
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = cols[3]; ctx.fillRect(Math.round(x - s * 0.5), Math.round(sy - s * 1.1), 2, 1);
          if (c.z > 4 && c.t0 + 0.4 > ar.t) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55 * a * fxK(); ctx.fillStyle = deep(g.ember, 0.3); ctx.fillRect(Math.round(x - s * 0.6), Math.round(sy + s * 0.05), Math.round(s * 1.2), 1); ctx.globalCompositeOperation = 'source-over'; } // its underside, still hot from the seam
        }
        done(ctx);
      } }, 'top');
      // the dust ring flung out: two tones of the floor's own dust, alternating
      const lit = litDust(), dk = [tone(0.78), tone(0.62), tone(0.5), tone(0.4)], nD = fxN(18);
      for (let i = 0; i < nD; i++) {
        const q = (i / nD) * TAU + rand(-0.12, 0.12), rD = Math.max(0.4, reachAt(g.rc, q) - 0.2), [sx, sy] = at(ar.x, ar.y, q, Math.min(0.35, rD * 0.5)), sp = Math.min(R, rD) * rand(2.1, 2.6), f = q - Math.PI / 4;
        spawn({ type: 'puff', x: sx, y: sy, z: rand(0, 4), vx: Math.cos(f) * sp, vy: Math.sin(f) * sp, vz: rand(6, 18), drag: 2.6, life: rand(0.7, 1.1), size: 5, size1: 16, ramp: i % 2 ? dk : lit, alpha: i % 2 ? 0.5 : 0.45, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.65 });
      }
      camera.shake(4); sfx('thud', 0.8);
    },
    tick(ar, dt) {
      const g = ar._gz, k = zk(ar), R = ar.r;
      const pn = Math.floor(ar.t / QUAKE_P); if (pn !== g.pulse && ar.t < ar.dur - 0.3) { g.pulse = pn; camera.shake(rand(2, 4)); if (pn) { sfx('thud', 0.35); g.pt = ar.t; g.toss(fxN(2), 10, 16, 0); } } // each pulse jolts the view, re-lights the seams, throws a chunk or two
      const heat = Math.max(Math.max(0, 1 - ar.t / 0.5), 0.4 * Math.max(0, 1 - (ar.t - g.pt) / 0.35));
      if (heat > 0) light(ar.x, ar.y, R * 1.5, 0.9 * heat, 20, g.ember);
      if (Math.random() < dt * 10 * R) { const [x, y] = at(ar.x, ar.y, rand(TAU), Math.sqrt(Math.random()) * R); if (seen(x, y)) { chip(x, y, rocks(), 0, 0, rand(0.4, 0.8)); if (Math.random() < 0.3) dustPuff(x, y, 1.2, 0, 0, 0.32, litDust()); } }
      if (Math.random() < dt * 9 * R * k) { // dust rolling along its edge
        const q = rand(TAU), d = Math.min(R, reachAt(g.rc, q) - 0.2) * rand(0.82, 1), [x, y] = at(ar.x, ar.y, q, d);
        if (d > 0.4 && seen(x, y)) spawn({ type: 'puff', x, y, z: rand(0, 4), vx: -Math.sin(q - Math.PI / 4) * 0.5, vy: Math.cos(q - Math.PI / 4) * 0.5, vz: rand(6, 16), drag: 1.4, life: rand(0.9, 1.5), size: 6, size1: 15, ramp: litDust(), alpha: 0.4, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.65 });
      }
      if (ar.t < 0.4 && g.cr.length && Math.random() < dt * 30) { const s = g.cr[randi(0, g.cr.length - 1)]; if (s.d < ar.t * 12) spawn({ type: 'ember', x: s.bx, y: s.by, z: 1, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(30, 70), g: 120, drag: 1, life: rand(0.3, 0.6), size: rand(0.6, 1), ramp: ['#ffd890', g.ember, '#7a2a08'], add: true, fl: 9, seed: rand(9) }); } // sparks spat from the seams
    },
    draw(ctx, ar) {
      const k = zk(ar), g = ar._gz, [x, y] = P(ar.x, ar.y), t = ar.t, R = ar.r, sd = g.seed, sh = Math.sin(t * 40) * 0.8, du = litDust();
      const wob = (f) => 1 + 0.05 * noise2(Math.cos(f) * 2 + sd, Math.sin(f) * 2 + t * 0.5);
      const glowK = Math.max(Math.max(0, 1 - t / 0.45), 0.45 * Math.max(0, 1 - (t - g.pt) / 0.35)), lip = '#c89060';
      onRoom(ctx, ar.x, ar.y, R + 0.3, () => {
        ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, x, y, R * R2PX * 1.05, '#000000', 0.22 * k); // the shaken ground, sunk a shade
        if (t < 0.5) { // the shock ring: a dark band racing out under the pack, its leading edge catching the light
          const u = t / 0.42, rr = R * easeOut(Math.min(1, u)), a = Math.max(0, 1 - u);
          if (a > 0 && rr > 0.1) {
            ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.5 * a; ctx.lineWidth = Math.round(3 + 7 * a); ringPath(ctx, x, y + 2, rr * 0.97, g.rc, 0, TAU, wob); ctx.stroke();
            ctx.strokeStyle = du[0]; ctx.globalAlpha = 0.55 * a; ctx.lineWidth = 2; ringPath(ctx, x, y - 1, rr, g.rc, 0, TAU, wob); ctx.stroke();
          }
        }
        const trav = 0.8;
        for (let n = Math.max(1, Math.floor((t - trav - 0.2) / QUAKE_P) + 1); n <= Math.floor(t / QUAKE_P); n++) for (let j = 0; j < 3; j++) { // each later pulse: three heave rings rolling out
          const u = (t - n * QUAKE_P - j * 0.09) / trav, rr = R * (0.12 + 0.88 * u), a = k * (1 - u) * Math.min(1, u * 6) * (1 - j * 0.22);
          if (u <= 0 || u >= 1 || a <= 0.02) continue;
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#050302'; ctx.globalAlpha = 0.6 * a; ctx.lineWidth = 8 - j * 2; ringPath(ctx, x + sh, y + 3, rr * 0.95, g.rc, 0, TAU, wob); ctx.stroke(); // the trough
          ctx.strokeStyle = du[0]; ctx.globalAlpha = 0.8 * a; ctx.lineWidth = 4 - j; ringPath(ctx, x + sh, y - 1, rr, g.rc, 0, TAU, wob); ctx.stroke(); // the heaved crest
          ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#b8946a'; ctx.globalAlpha = 0.8 * a * fxK(); ctx.lineWidth = 3 - Math.min(1, j); ringPath(ctx, x + sh, y - 2, rr, g.rc, 0.2, Math.PI - 0.2, wob); ctx.stroke(); // catching the light
        }
        // the cracks: opening out from the centre (12 tiles/s), a sunk shadow round each, a black seam, the hot rim, a lit far lip
        ctx.lineCap = 'square'; ctx.lineJoin = 'round';
        const seg = (s, dy = 0, dx = 0) => { const [ax, ay] = P(s.ax, s.ay), [bx, by] = P(s.bx, s.by); ctx.beginPath(); ctx.moveTo(ax + dx + sh * k, ay + dy); ctx.lineTo(bx + dx + sh * k, by + dy); };
        const open = (s) => easeOut(clamp((t - s.d / 12) / 0.08, 0, 1));
        for (let pass = 0; pass < 5; pass++) {
          if ((pass === 2 || pass === 3) && glowK <= 0.01) continue;
          for (const s of g.cr) {
            const wd = s.w * open(s);
            if (wd < 0.4) continue;
            if (pass === 0) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.32 * k; ctx.lineWidth = Math.round(wd * 2.8 + 2); seg(s, 1); }
            else if (pass === 1) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#040201'; ctx.globalAlpha = 0.95 * k; ctx.lineWidth = Math.max(1, Math.round(wd)); seg(s); }
            else if (pass === 2) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(g.ember, 0.32); ctx.globalAlpha = 0.6 * glowK * k * fxK(); ctx.lineWidth = Math.max(2, Math.round(wd * 2.1)); seg(s); } // the hot rim along both edges
            else if (pass === 3) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = mixHex(g.ember, '#ffe0a0', 0.4); ctx.globalAlpha = 0.9 * glowK * k; ctx.lineWidth = Math.max(1, Math.round(wd * 0.4)); seg(s); } // the seam's glowing heart
            else { if (wd < 1.6) continue; ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = lip; ctx.globalAlpha = 0.85 * k; ctx.lineWidth = 1; seg(s, -Math.round(wd * 0.5 + 1), 0.5); } // the far lip, lit
            ctx.stroke();
          }
        }
      });
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 14; i++) { // dust churned up along its edge (only where the floor reaches that far)
        const q = (i / 14) * TAU + t * 0.35 + sd, rr = R * (0.92 + 0.1 * noise2(i * 1.9, t * 0.7 + sd));
        if (rr > reachAt(g.rc, q) - 0.15) continue;
        const s = 9 + 5 * (0.5 + 0.5 * noise2(i * 2.7 + sd, t * 1.1)), px = x + Math.cos(q) * rr * R2PX, py = y + Math.sin(q) * rr * R2PX * ISO - s * 0.4;
        ctx.globalAlpha = (0.28 + 0.14 * Math.sin(t * 3 + i)) * k * Math.min(1, t * 2); ctx.drawImage(puffSprite(du[i % 3], i % 3), px - s, py - s * 0.6, s * 2, s * 1.2);
      }
      const c = rocks(); c[2] = tone(1.06); c[3] = tone(1.7);
      for (const b of g.rub) { // loose rubble along its edge, jittering as the ground shakes
        const [bx0, by0] = P(b.x, b.y), j = Math.sin(t * 37 + b.ph) * 0.8 * k, bx = bx0 + j, by = by0 - Math.abs(Math.sin(t * 23 + b.ph)) * 1.2 * k, s = b.s;
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * k; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(bx0 + 1, by0 + 0.5, s * 1.2, s * 0.5, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = k; ctx.beginPath();
        for (let i = 0; i < b.n; i++) { const q = b.r + (i / b.n) * TAU, d = s * (0.75 + 0.25 * Math.sin(i * 2.7 + b.ph)); ctx[i ? 'lineTo' : 'moveTo'](bx + Math.cos(q) * d, by - s * 0.4 + Math.sin(q) * d * 0.7); }
        ctx.closePath(); ctx.fillStyle = c[1]; ctx.fill(); ctx.strokeStyle = '#0a0705'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.ellipse(bx - s * 0.15, by - s * 0.7, s * 0.6, s * 0.35, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = c[3]; ctx.fillRect(Math.round(bx - s * 0.5), Math.round(by - s * 0.95), 1, 1);
      }
      done(ctx); return true;
    },
  },
};
ZONES.caltrop = ZONES.spike;
function zoneTick(ar, dt) {
  if (ar.team === 'enemy') return false;
  const key = ar.fx === 'holy' && ar.el !== 'holy' ? 'shield' : ar.fx, Z = ZONES[key];
  if (!Z || (key === 'caltrop' && clsOf(ar.o) === 'ninja')) return false;
  if (!ar._gz) { ar._gz = { seed: rand(60), rc: reach(ar.x, ar.y, ar.r) }; if (Z.init) Z.init(ar); ar.fxDraw = Z.draw; }
  if (ar.follow && (G.frame || 0) % 6 === 0) { ar._gz.rc = reach(ar.x, ar.y, ar.r); if (ar._gz.vr) ar._gz.vr = seenReach(ar.x, ar.y, ar.r); } // (a zone that moves with its caster)
  Z.tick(ar, dt);
  return true;
}

// ================================================================ cyclones
// A funnel of wind: stacked streak arcs narrowing to its foot, each layer turning at its own rate, the back half dim and
// the front bright, a dust skirt and debris riding up it; variants carry blades, lightning, frost, spirits, a swarm, crows.
const NADO = {
  wind: { col: '#e4eaee', ink: '#1a2024', add: false, dust: DUST, dusty: true, chips: true },
  cold: { col: '#d4ecff', ink: '#0a2030', add: false, dust: ['#c8e0f0', '#a8c8e0', '#88a8c8', '#6888a8'], flakes: true },
  arcane: { col: '#8ff5d8', ink: '#041210', add: true, dust: null, wisps: true },
  storm: { col: '#9aa6c0', ink: '#0a0e18', add: false, dust: ['#6a7080', '#585e6c', '#4a505c', '#3c424c'], bolts: true },
  blade: { col: '#e4eaee', ink: '#1a2024', add: false, dust: DUST, dusty: true, blades: true },
  locust: { swarm: '#3a4214', wing: '#e8f0a0', dust: null },
  crow: { crows: true, dust: null },
};
function nadoKind(ar) {
  if (ar.fx === 'locust') return 'locust';
  if (ar.fx === 'crow') return 'crow';
  if (ar.fx === 'blade') return 'blade';
  if (ar.fx === 'storm') return 'storm';
  if (ar.fx === 'wind') return ar.el === 'cold' ? 'cold' : ar.el === 'arcane' ? 'arcane' : ar.el === 'light' ? 'storm' : 'wind';
  return null;
}
function nadoTick(ar, dt) {
  const kind = nadoKind(ar);
  if (!kind) return false;
  if (!ar._gc) {
    const name = (SKILLS[ar.o && ar.o.sk] || {}).name || '', dir = Math.random() < 0.5 ? -1 : 1;
    ar._gc = { V: NADO[kind], kind, H: 62 + ar.r * 28, seed: rand(60), h: -1, bolts: [], lean: rand(12, 20) * (Math.random() < 0.5 ? -1 : 1) };
    ar._gc.acc = clsOf(ar.o) === 'boomerang_knight' ? '#6ad4b4' : null; // the class's accent on its blades
    if (kind !== 'blade' && /Razor|Blade|Saw|Shred|Scyth|Slic/i.test(name)) { // steel boomerangs whirled at three heights (low ones fastest)
      const n = fxN(8), q0 = rand(TAU);
      ar._gc.razor = Array.from({ length: n }, (_, i) => { const lv = i % 3, u = [0.2, 0.48, 0.76][lv]; return { u, w: (9.5 - lv * 1.6) * dir * rand(0.92, 1.08), s: rand(8, 9.4), q: q0 + (i / n) * TAU * 2.6 + rand(-0.2, 0.2), ph: rand(TAU), sp: rand(18, 26) * dir }; });
    }
    if (NADO[kind].dusty) ar._gc.deb = Array.from({ length: fxN(12) }, () => ({ q: rand(TAU), rr: rand(0.78, 1.05), h: rand(1, 10), s: rand(1.6, 3), sp: rand(2.6, 4.2) * dir, ph: rand(TAU), n: randi(4, 5) })); // a ring of debris whirled round its foot
    if (kind === 'locust' || kind === 'crow') ar._gc.b = Array.from({ length: fxN(kind === 'crow' ? 8 : 60) }, () => ({ q: rand(TAU), h: Math.random(), sp: rand(3.5, 6.5) * (Math.random() < 0.15 ? -1 : 1), ph: rand(TAU), r: rand(0.5, 1.15) }));
    ar.fxDraw = nadoDraw;
  }
  const g = ar._gc, V = g.V, k = zk(ar);
  if (V.dust && Math.random() < dt * 16) { const q = rand(TAU), [x, y] = at(ar.x, ar.y, q, ar.r * rand(0.6, 1)); dustPuff(x, y, 1.2, -Math.sin(q) * 2.6, Math.cos(q) * 2.6, 0.36, V.dusty ? litDust() : V.dust); }
  if ((V.chips || V.flakes || V.blades) && Math.random() < dt * 10) { // debris riding up the funnel
    const q = rand(TAU);
    spawn({ type: 'flake', x: ar.x, y: ar.y, z: rand(0, 10), life: rand(0.7, 1.1), size: V.flakes ? rand(0.9, 1.4) : rand(1.1, 1.8), long: V.flakes ? 1.2 : 1.5, ramp: V.flakes ? ['#ffffff', '#d8f0ff'] : Math.random() < 0.5 ? ['#7a8a3a', '#5a6a2a'] : rocks().slice(1, 3), rot: rand(TAU), vr: rand(-12, 12), alpha: 0.9,
      vortex: { owner: ar, angle: q, omega: 8, radius: ar.r * 0.35, radial: ar.r * 0.5, rise: g.H * 0.9 } });
  }
  if (V.wisps && Math.random() < dt * 8) spawn({ type: 'ember', x: ar.x, y: ar.y, z: rand(5, 30), life: rand(0.6, 1), size: rand(0.7, 1.1), ramp: [GHOST.hot, GHOST.lit, GHOST.body], add: true, fl: 8, seed: rand(9), vortex: { owner: ar, angle: rand(TAU), omega: 6, radius: ar.r * 0.4, radial: ar.r * 0.5, rise: g.H } });
  if (V.bolts && hold() !== g.h) { g.h = hold(); g.bolts = Math.random() < 0.45 ? [Math.random()] : []; if (g.bolts.length) light(ar.x, ar.y, 3, 1, 50, '#a8ccff'); }
  light(ar.x, ar.y, ar.r * 1.6, (V.add ? 0.5 : V.bolts ? 0.25 : 0.12) * k, 30, V.col || '#808080');
  return true;
}
function nadoDraw(ctx, ar) {
  const g = ar._gc, V = g.V, k = zk(ar), [cx, cy] = P(ar.x, ar.y), R = ar.r * R2PX, H = g.H, t = ar.t, sd = g.seed;
  ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, cx, cy, R * 1.15, '#000000', 0.28 * k); // its shadow
  if (V.swarm || V.crows) { swarmDraw(ctx, ar, cx, cy, R, H, k); return true; }
  // the axis leans and a sway travels up it; each layer's radius breathes on noise (no perfect stack)
  const L = 8, rz = !!g.razor, col = rz ? mixHex('#d0c4b0', tone(1.8), 0.25) : V.dusty ? mixHex(V.col, tone(1.6), 0.35) : V.col; // razors: a dusty umber funnel so the steel pops
  const layer = (i) => { const u = i / (L - 1), sway = (noise2(t * 1.7 - u * 2.3, sd) * 8 + Math.sin(t * 2.3 + u * 2.6) * 3) * u; return [u, cx + g.lean * u * u + sway, cy - u * H, R * (0.17 + 0.83 * Math.pow(u, 0.8)) * (1 + 0.16 * noise2(u * 3.1 + sd, t * 1.4))]; };
  const dust = V.dusty ? litDust() : V.dust, body = rz ? ['#6a5e52', '#62574b', '#4e453c'] : dust;
  const sCol = V.add ? deep(col, 0.25) : col;
  for (const back of [true, false]) { // the far half of every layer first, then the near half over it
    if (dust) skirt(ctx, ar, cx, cy, R, k, dust, back);
    if (g.deb) debrisDraw(ctx, ar, cx, cy, R, k, back);
    if (rz && back) razorsDraw(ctx, ar, layer, L, k, true); // the far razors behind the column
    if (back && V.dusty) { // the body: a column of churned dust behind the streaks, so it has volume, and a dark core of dirt at its foot
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 10; i++) { const [u, x, y, rr] = layer(i * 0.75 + 0.2), s2 = rr * (1.05 + 0.15 * noise2(i, t * 2 + sd)) + 3; ctx.globalAlpha = (rz ? 0.8 - u * 0.22 : 0.38 - u * 0.14) * k; ctx.drawImage(puffSprite(body[1 + (i % 2)], (i + Math.floor(t * 6)) % 3), x - s2, y - s2 * 0.75, s2 * 2, s2 * 1.5); }
      if (rz) { // a teal core down its axis, the wind lit by the steel
        ctx.globalCompositeOperation = 'lighter'; const tc = deep(g.acc || '#9cc8d0', 0.35);
        for (let i = 0; i < 5; i++) { const [u, x, y, rr] = layer(0.4 + i * 1.5); glow(ctx, x, y, rr * 0.6 + 5, tc, (0.5 - u * 0.18) * k * (0.85 + 0.15 * Math.sin(t * 9 + i))); }
      }
    }
    if (!back && V.dusty) { // a dark core of churned dirt at its foot, over the near skirt, under the near streaks
      ctx.globalCompositeOperation = 'source-over';
      const dk = tone(0.4), dk2 = tone(0.28);
      for (let i = 0; i < 5; i++) { const [u, x, y, rr] = layer(i * 0.4), s2 = R * 0.32 + rr * 0.6 + 4 - i; ctx.globalAlpha = (0.6 - u * 0.6) * k; ctx.drawImage(puffSprite(i % 2 ? dk : dk2, (i + Math.floor(t * 8)) % 3), x - s2, y - s2 * 0.55, s2 * 2, s2 * 1.1); }
    }
    ctx.lineCap = 'butt';
    for (let i = 0; i < L; i++) {
      const [u, x, y, rr] = layer(i), ry = rr * 0.34, spin = t * (10 - u * 4) + i * 1.7 + sd, arcs = 2 + (i % 3 === 1);
      for (let j = 0; j < arcs; j++) {
        const span = 1.3 + 1.3 * (0.5 + 0.5 * noise2(i * 1.9 + j * 4.1, t * 0.9 + sd)), a0 = spin + (j / arcs) * TAU + 0.5 * noise2(j, i + sd), N = 5;
        for (let c = 0; c < N; c++) { // a tapered streak: thick at its head, ragged in radius
          const q0 = a0 + (span * c) / N, q1 = a0 + (span * (c + 1)) / N, mid = (q0 + q1) / 2;
          if ((Math.sin(mid) < 0) !== back) continue;
          const jr = 1 + 0.09 * noise2(c * 0.9 + j * 3, i * 1.3 + t * 3), jy = noise2(c + i, t * 4 + j) * 1.2;
          const w = Math.max(1, Math.round((1 - c / N) * (2.4 + u * 2.4))), al = Math.min(1, (back ? 0.42 : 0.92) * k * (1 - (c / N) * 0.6) * (0.6 + 0.4 * u)) * (rz ? 0.4 : 1);
          // (straight chords, not ellipse arcs: the GPU batches lone lines, and each streak's bend is in its five pieces)
          const ax = x + Math.cos(q0) * rr * jr, ay = y + jy + Math.sin(q0) * ry * jr, bx = x + Math.cos(q1) * rr * jr, by = y + jy + Math.sin(q1) * ry * jr;
          if (!V.add) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = V.ink; ctx.globalAlpha = al * 0.65; ctx.lineWidth = w + 2; ctx.beginPath(); ctx.moveTo(ax, ay + 1.4); ctx.lineTo(bx, by + 1.4); ctx.stroke(); }
          ctx.globalCompositeOperation = V.add ? 'lighter' : 'source-over'; ctx.strokeStyle = sCol; ctx.globalAlpha = al * (V.add ? fxK() : 1); ctx.lineWidth = w;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        }
      }
    }
    if (V.blades) bladesDraw(ctx, ar, cx, cy, R, H, k, back);
    if (rz && !back) razorsDraw(ctx, ar, layer, L, k, false);
  }
  if (V.bolts && g.bolts.length) { // lightning inside the funnel
    const [, x0, y0] = layer(L - 1), [, x1, y1] = layer(1);
    drawBolt(ctx, forkBolt(x0 + rand(-R * 0.4, R * 0.4), y0, x1 + rand(-6, 6), y1, 2, 0.26), MAT.light.lit, 0.85 * k, 1.6, MAT.light.hot, 1, 0.8, MAT.light.body);
  }
  done(ctx);
  return true;
}
/** the dust skirt round its foot: soft puffs of the floor's dust churning round, the far ones dimmer */
function skirt(ctx, ar, cx, cy, R, k, ramp, back) {
  const t = ar.t, sd = ar._gc.seed, n = 10;
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < n; i++) {
    const q = (i / n) * TAU + t * 3.2 + sd, sn = Math.sin(q);
    if ((sn < 0) !== back) continue;
    const rr = R * (0.7 + 0.25 * noise2(i * 1.7, t * 0.8 + sd)), s = R * (0.42 + 0.14 * noise2(i * 2.3 + sd, t)), x = cx + Math.cos(q) * rr, y = cy + sn * rr * 0.34 - s * 0.35;
    ctx.globalAlpha = (back ? 0.4 : 0.6) * k; ctx.drawImage(puffSprite(ramp[(i % 2) + (back ? 1 : 0)], i % 3), x - s, y - s * 0.7, s * 2, s * 1.4);
  }
}
/** razors in the wind: small steel boomerangs orbiting at three heights, each spinning on itself, a smear of ghost
 *  copies and a tapered trail behind it, a dark outline, bright steel, the class accent along its leading edge, glints */
const RZ = [[-1, 0.36], [-0.46, -0.62], [0, -0.56], [0.46, -0.62], [1, 0.36], [0.76, 0.5], [0.3, 0.02], [0, 0.04], [-0.3, 0.02], [-0.76, 0.5]];
function rzPath(x, y, s, rot) { // a boomerang: its outer edge (0-4), round the tip, the inner edge back (5-9)
  const c = Math.cos(rot), sn = Math.sin(rot), p = RZ.map(([u, v]) => [x + (u * c - v * sn) * s, y + (u * sn + v * c) * s * 0.72]), B = new Path2D();
  B.moveTo(...p[0]); B.quadraticCurveTo(...p[1], ...p[2]); B.quadraticCurveTo(...p[3], ...p[4]); B.quadraticCurveTo(x + (1.02 * c - 0.42 * sn) * s, y + (1.02 * sn + 0.42 * c) * s * 0.72, ...p[5]);
  B.quadraticCurveTo(...p[6], ...p[7]); B.quadraticCurveTo(...p[8], ...p[9]); B.closePath();
  const E = new Path2D(); E.moveTo(...p[0]); E.quadraticCurveTo(...p[1], ...p[2]); E.quadraticCurveTo(...p[3], ...p[4]); // the leading (outer) edge
  return [B, E, p];
}
function razorsDraw(ctx, ar, layer, L, k, back) {
  const g = ar._gc, t = ar.t, acc = g.acc || '#a8d0d8', steel = '#e8f0f0';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const b of g.razor) {
    const [, ax, ay, rr0] = layer(b.u * (L - 1)), rr = rr0 * 1.12 + 3, q = b.q + t * b.w, sn = Math.sin(q);
    if ((sn < 0) !== back) continue;
    const x = ax + Math.cos(q) * rr, y = ay + sn * rr * 0.34, dir = Math.sign(b.w), a = k * (back ? 0.62 : 1), rot = b.ph + t * b.sp, s = b.s;
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(acc, 0.3); // the motion trail: a tapered arc of the orbit behind it
    for (let j = 1; j <= 5; j++) { const q0 = q - dir * 0.13 * j, q1 = q - dir * 0.13 * (j + 1); ctx.globalAlpha = 0.6 * a * (1 - j / 6) * fxK(); ctx.lineWidth = Math.max(1, 4 - j * 0.7); ctx.beginPath(); ctx.ellipse(ax, ay, rr, rr * 0.34, 0, Math.min(q0, q1), Math.max(q0, q1)); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over';
    for (let j = 3; j >= 1; j--) { // the smear: ghost copies a step back along the orbit, fading
      const qg = q - dir * 0.2 * j, [G2] = rzPath(ax + Math.cos(qg) * rr, ay + Math.sin(qg) * rr * 0.34, s, rot - b.sp * 0.012 * j);
      ctx.globalAlpha = (0.26 - j * 0.07) * a; ctx.fillStyle = back ? '#6a7a7a' : mixHex(steel, acc, 0.2); ctx.fill(G2);
    }
    const [B, E, p] = rzPath(x, y, s, rot);
    ctx.globalAlpha = 0.95 * a; ctx.strokeStyle = '#061010'; ctx.lineWidth = 1.6; ctx.stroke(B); // a dark outline: it holds on any floor
    ctx.fillStyle = back ? '#8e9c9c' : steel; ctx.fill(B);
    ctx.fillStyle = back ? '#5a6868' : '#a8b8b8'; ctx.globalAlpha = 0.5 * a; ctx.beginPath(); ctx.moveTo(...p[7]); ctx.lineTo(...p[5]); ctx.lineTo(...p[4]); ctx.lineTo(...p[2]); ctx.closePath(); ctx.fill(); // its shaded inner bevel
    ctx.globalAlpha = a; ctx.strokeStyle = back ? mixHex(acc, '#304040', 0.45) : acc; ctx.lineWidth = back ? 1 : 1.6; ctx.stroke(E); // the honed edge in the accent
    if (!back) {
      const gl = Math.sin(t * 11 + b.ph * 3);
      if (gl > 0.3) { ctx.globalCompositeOperation = 'lighter'; const tp = p[gl > 0.75 ? 4 : 0]; star(ctx, tp[0], tp[1], 7, '#f4fffc', 0.8 * k * (gl - 0.3) / 0.7, 0.4); star(ctx, tp[0], tp[1], 3, acc, 0.6 * k); ctx.globalCompositeOperation = 'source-over'; }
    }
  }
  done(ctx);
}
/** debris whirled round the foot on an ellipse: small stones of the floor's own rock, a shadow under each */
function debrisDraw(ctx, ar, cx, cy, R, k, back) {
  const g = ar._gc, t = ar.t, C = rocks();
  ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 1;
  for (const d of g.deb) {
    const q = d.q + t * d.sp, sn = Math.sin(q);
    if ((sn < 0) !== back) continue;
    const rr = R * d.rr, x = cx + Math.cos(q) * rr, y0 = cy + sn * rr * 0.4, h = d.h * (0.6 + 0.4 * Math.sin(t * 5 + d.ph)), s = d.s;
    ctx.globalAlpha = 0.35 * k; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(x, y0 + 0.5, s * 1.1, s * 0.45, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = k * (back ? 0.75 : 1); ctx.beginPath();
    for (let i = 0; i < d.n; i++) { const a = t * 6 * Math.sign(d.sp) + d.ph + (i / d.n) * TAU, r = s * (0.7 + 0.3 * Math.sin(i * 2.3 + d.ph)); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y0 - h + Math.sin(a) * r * 0.8); }
    ctx.closePath(); ctx.fillStyle = back ? C[0] : C[1]; ctx.fill(); ctx.strokeStyle = '#0a0705'; ctx.stroke();
    if (!back) { ctx.fillStyle = C[3]; ctx.fillRect(Math.round(x - s * 0.4), Math.round(y0 - h - s * 0.6), 1, 1); }
  }
  done(ctx);
}
function bladesDraw(ctx, ar, cx, cy, R, H, k, back) { // spears and blades whirled round the funnel, glinting
  const n = 5;
  for (let i = 0; i < n; i++) {
    const q = ar.t * 7 + (i / n) * TAU, u = 0.25 + 0.55 * ((i * 0.618) % 1), rr = R * (0.3 + 0.7 * u) * 0.9, sn = Math.sin(q);
    if ((sn < 0) !== back) continue;
    const x = cx + Math.cos(q) * rr, y = cy - u * H + sn * rr * 0.34, tx = -Math.sin(q), ty = Math.cos(q) * 0.34, L = 11;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = k; ctx.lineCap = 'round';
    ctx.strokeStyle = '#14181c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - tx * L, y - ty * L); ctx.lineTo(x + tx * L, y + ty * L); ctx.stroke();
    ctx.strokeStyle = back ? '#7a828c' : '#c8d0d8'; ctx.lineWidth = 1.5; ctx.stroke();
    if (!back && Math.sin(ar.t * 13 + i * 2) > 0.7) { ctx.globalCompositeOperation = 'lighter'; star(ctx, x + tx * L, y + ty * L, 6, '#f0f6ff', 0.8 * k); }
  }
  done(ctx);
}
function swarmDraw(ctx, ar, cx, cy, R, H, k) { // a locust swarm (motes buzzing round a column) or crows wheeling
  const g = ar._gc, V = g.V, t = ar.t;
  ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) glow(ctx, cx + Math.sin(t * 2 + i * 2) * 4, cy - 12 - i * H * 0.24, R * (0.45 + 0.2 * i), V.crows ? '#1a1024' : '#161a06', 0.5 * k); // the swarm's own murk
  for (const b of g.b) {
    const q = b.q + t * b.sp, u = b.h, rr = R * (V.crows ? 0.45 + 0.55 * u : 0.18 + 0.5 * u) * b.r * (1 + 0.15 * Math.sin(t * 3 + b.ph)), x = cx + Math.cos(q) * rr + Math.sin(t * 17 + b.ph) * 1.5, y = cy - 8 - u * H * (V.crows ? 0.85 : 0.7) + Math.sin(q) * rr * 0.34 + Math.cos(t * 13 + b.ph) * 1.5;
    if (V.crows) { // a crow: two wings beating, a body
      const fl = Math.sin(t * 16 + b.ph), w = 8, dir = Math.sign(b.sp) * (Math.cos(q) > 0 ? 1 : -1);
      const wing = () => { ctx.beginPath(); ctx.moveTo(x - w, y - fl * 3.5); ctx.quadraticCurveTo(x - w * 0.4, y - 2.5 - fl, x, y); ctx.quadraticCurveTo(x + w * 0.4, y - 2.5 - fl, x + w, y - fl * 3.5); };
      ctx.globalAlpha = k; ctx.strokeStyle = '#a090c0'; ctx.lineWidth = 4; wing(); ctx.globalAlpha = 0.35 * k; ctx.stroke(); // a pale rim (they read on a dark floor)
      ctx.globalAlpha = k; ctx.strokeStyle = '#0c0810'; ctx.lineWidth = 2.4; wing(); ctx.stroke();
      ctx.fillStyle = '#0c0810'; ctx.beginPath(); ctx.ellipse(x + dir, y + 0.5, 2.8, 1.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff5a40'; ctx.fillRect(Math.round(x + dir * 2.4), Math.round(y - 0.5), 1, 1); // an eye
    } else {
      ctx.globalAlpha = 0.95 * k; ctx.fillStyle = V.swarm; ctx.fillRect(Math.round(x) - 1, Math.round(y), 3, 2);
      ctx.fillStyle = V.wing; ctx.globalAlpha = (Math.sin(t * 30 + b.ph) > 0.2 ? 0.85 : 0.35) * k; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 1); // wings catching the light
    }
  }
  done(ctx);
}

// ================================================================ walls (one material per segment)
function wallSibs(ar) { // the wall's direction from its nearest sibling segment, and the next one along for links
  let best = null, bd = 9, next = null, nd = 9;
  const hz = ar.world.hazards, me = hz.indexOf(ar);
  for (let i = 0; i < hz.length; i++) {
    const h = hz[i];
    if (h === ar || h.mode !== 'wallseg' || h.src !== ar.src || h.fx !== ar.fx || Math.abs(h.t - ar.t) > 0.1) continue;
    const d = Math.hypot(h.x - ar.x, h.y - ar.y);
    if (d < bd) { bd = d; best = h; }
    if (i > me && d < nd && d < 1.3) { nd = d; next = h; }
  }
  const dx = best ? best.x - ar.x : 1, dy = best ? best.y - ar.y : 0, l = Math.hypot(dx, dy) || 1;
  return { ux: dx / l, uy: dy / l, next };
}
/** the segments of a ring wall (one cast's bone segments round a centre) share one ring of ribs: null for a line wall */
function boneRing(ar) {
  if (ar._ring !== undefined) return ar._ring;
  const sib = ar.world.hazards.filter((h) => h.mode === 'wallseg' && h.src === ar.src && h.fx === ar.fx && Math.abs(h.t - ar.t) < 0.1);
  let grp = null;
  const src = ar.src;
  if (src && sib.length >= 2) { // a ring is raised round its caster (skillrun 'wall' with ring): every segment as far from him
    const cx = src.x, cy = src.y, ds = sib.map((h) => Math.hypot(h.x - cx, h.y - cy)), R = ds.reduce((a, d) => a + d, 0) / ds.length;
    if (R > 1.2 && Math.max(...ds.map((d) => Math.abs(d - R))) < 0.25) {
      const n = clamp(Math.round((TAU * R) / 1.15), 10, 14), q0 = rand(TAU), from = rand(TAU);
      grp = { cx, cy, R, ribs: [], rc: reach(cx, cy, R) };
      addFx({ t: 0, dur: ar.dur, add: false, update(dt) { this.t += dt; return this.t < this.dur; }, draw(ctx) { boneGroove(ctx, grp, this.t, this.dur); } }, 'ground');
      for (let i = 0; i < n; i++) {
        const q = q0 + (i / n) * TAU, x = cx + Math.cos(q) * R, y = cy + Math.sin(q) * R;
        if (!seen(x, y)) continue;
        let seg = sib[0], bd = 99;
        for (const h of sib) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; seg = h; } }
        const around = ((q - from) % TAU + TAU) % TAU; // the ripple runs round the ring
        grp.ribs.push({ x, y, seg, d: 0.02 + (around / TAU) * 0.34, h: rand(40, 52), w: rand(4.6, 6), lean: rand(16, 22), bow: rand(5, 8), kick: false });
      }
    }
  }
  for (const h of sib) h._ring = grp;
  return grp;
}
/** the ring's groove in the floor: a dark trench round it, bone dust lying along its lip, ending at walls */
function boneGroove(ctx, grp, t, dur) {
  const k = Math.min(1, t / 0.3) * Math.min(1, (dur - t) / 0.4), [cx, cy] = P(grp.cx, grp.cy), R = grp.R;
  if (k <= 0.01) return;
  onRoom(ctx, grp.cx, grp.cy, R + 0.5, () => {
    ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
    ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 6; ringPath(ctx, cx, cy + 1, R, grp.rc); ctx.stroke();
    ctx.strokeStyle = '#140c06'; ctx.globalAlpha = 0.8 * k; ctx.lineWidth = 2; ringPath(ctx, cx, cy, R, grp.rc); ctx.stroke();
    ctx.strokeStyle = '#d8ccb0'; ctx.globalAlpha = 0.4 * k; ctx.lineWidth = 1; ringPath(ctx, cx, cy + 3, R * 1.03, grp.rc, 0.2, Math.PI - 0.2); ctx.stroke(); // bone dust on its near lip
  });
  done(ctx);
}
/** a segment's ribs: each a tapered curve up and over toward the ring's heart, shaded side, lit side, a dark outline */
function ribsDraw(ctx, ar, g) {
  const [cx, cy] = P(g.grp.cx, g.grp.cy), out = Math.min(1, (ar.dur - ar.t) / 0.35);
  ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
  for (const r of g.ribs) {
    const a = ar.t - r.d;
    if (a <= 0) continue;
    const up = a < 0.12 ? easeOut(a / 0.12) * 1.08 : a < 0.2 ? 1.08 - 0.08 * ((a - 0.12) / 0.08) : 1, e = up * easeOut(Math.max(0, out));
    if (e <= 0.02) continue;
    const [bx, by] = P(r.x, r.y), dl = Math.hypot(cx - bx, cy - by) || 1, ix = (cx - bx) / dl, iy = (cy - by) / dl, H = r.h * e;
    const pt = (u) => [bx + ix * (r.lean * u * u - r.bow * u * (1 - u)) * e, by + iy * (r.lean * u * u - r.bow * u * (1 - u)) * e * 0.5 - H * Math.sin((u * Math.PI) / 2)];
    const L = [], Rr = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, [px, py] = pt(u), [qx, qy] = pt(Math.min(1, u + 0.05)), [ox, oy] = pt(Math.max(0, u - 0.05)), tx = qx - ox, ty = qy - oy, tl = Math.hypot(tx, ty) || 1, w = r.w * Math.pow(1 - u, 0.6) + 0.7;
      L.push([px - (ty / tl) * w, py + (tx / tl) * w]); Rr.push([px + (ty / tl) * w, py - (tx / tl) * w]);
    }
    ctx.globalAlpha = 0.45 * e; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(bx + 1, by + 0.5, r.w * 1.6, r.w * 0.6, 0, 0, TAU); ctx.fill(); // its foot in the floor
    const poly = (A, B) => { ctx.beginPath(); A.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); for (let i = B.length - 1; i >= 0; i--) ctx.lineTo(B[i][0], B[i][1]); ctx.closePath(); };
    ctx.globalAlpha = Math.min(1, e * 1.5);
    poly(L, Rr); ctx.fillStyle = '#8a7c60'; ctx.fill(); ctx.strokeStyle = '#241a10'; ctx.lineWidth = 1; ctx.stroke(); // the shaded bone
    const lx = L[0][0] < Rr[0][0] ? L : Rr, mid = L.map(([x, y], i) => [(x + Rr[i][0]) / 2, (y + Rr[i][1]) / 2]);
    poly(lx, mid); ctx.fillStyle = '#d4c8a8'; ctx.fill(); // its lit half (the light from the upper left)
    ctx.strokeStyle = '#f4ecd6'; ctx.lineWidth = 1; ctx.beginPath(); lx.slice(1, 5).forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x + 0.6, y)); ctx.stroke();
    const [kx, ky] = pt(0.3); ctx.fillStyle = '#e4dac0'; ctx.beginPath(); ctx.ellipse(kx, ky, r.w * 0.9, 1.4, 0, 0, TAU); ctx.fill(); // a knuckle
  }
  ctx.globalAlpha = 1;
}
const wk = (ar, up = 0.18) => easeOut(Math.min(1, ar.t / up)) * Math.min(1, (ar.dur - ar.t) / 0.35);
const WALLS = {
  ice: {
    init(ar, g) { g.cr = [[0, 0, 30, 4], [-7, 2, 20, 3.2], [7, 1.5, 22, 3.4], [-2, 3.5, 13, 2.6], [4, -2, 15, 2.8]].map(([dx, dy, h, w]) => ({ dx: dx + rand(-1.5, 1.5), dy, h: h * rand(0.8, 1.15), w, lx: rand(-4, 4) })); },
    tick(ar, dt) { if (Math.random() < dt * 1.2) spawn({ type: 'puff', x: ar.x, y: ar.y, z: rand(4, 20), vz: rand(4, 10), drag: 1, life: rand(1, 1.6), size: 4, size1: 11, ramp: ['#d8f0ff', '#a8d0f0'], alpha: 0.18, v: randi(0, 3), rot: rand(TAU) }); },
    draw(ctx, ar, g) {
      const [x, y] = P(ar.x, ar.y), e = wk(ar, 0.14), S = shardPaths();
      ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, 18, '#1a5ad0', 0.2 * e);
      for (const c of g.cr) shard(S, x + c.dx, y + c.dy, c.h * e, c.w, c.lx * e, 0);
      fillShards(ctx, S, Math.min(1, e * 1.6), SHARD.ice);
    },
  },
  bone: { // ribs of bone. A ring wall (Bone Prison) shares one closed ring of 10-14 ribs leaning and curling inward, rising
    // in a ripple round it with a dust kick at each foot; each segment draws the ribs nearest it (so they sort with bodies)
    init(ar, g) {
      const grp = boneRing(ar);
      if (grp) { g.ribs = grp.ribs.filter((r) => r.seg === ar); g.grp = grp; return; }
      g.b = [-8, 0, 8].map((dx, i) => ({ dx: dx + rand(-1, 1), h: rand(28, 38) * (i === 1 ? 1.15 : 1), c: (i - 1) * rand(5, 9) + rand(-2, 2), w: rand(3.2, 4.4) }));
    },
    tick(ar, dt, g) {
      if (!g.ribs) return;
      for (const r of g.ribs) if (!r.kick && ar.t >= r.d) {
        r.kick = true;
        for (let i = 0, n = fxN(4); i < n; i++) { const q = (i / n) * TAU + rand(-0.4, 0.4); dustPuff(r.x, r.y, 1, Math.cos(q) * 1.4, Math.sin(q) * 1.4, 0.42, litDust()); }
        if (Math.random() < 0.6) chip(r.x, r.y, rocks(), rand(-1, 1), rand(-1, 1), 0.7);
      }
    },
    draw(ctx, ar, g) {
      if (g.ribs) { ribsDraw(ctx, ar, g); return; }
      const [x, y] = P(ar.x, ar.y), e = wk(ar); // a line wall: curved tusks rising like a ribcage
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * e; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(x, y + 1, 12, 4.5, 0, 0, TAU); ctx.fill();
      for (const b of g.b) {
        const bx = x + b.dx, h = b.h * e, tx = bx + b.c * e, ty = y - h, w = b.w;
        ctx.globalAlpha = Math.min(1, e * 1.5);
        ctx.beginPath(); ctx.moveTo(bx - w, y); ctx.quadraticCurveTo(bx - w * 0.8 + b.c * 0.2, y - h * 0.6, tx, ty); ctx.quadraticCurveTo(bx + w * 0.8 + b.c * 0.3, y - h * 0.55, bx + w, y); ctx.closePath();
        ctx.fillStyle = '#a8987a'; ctx.fill(); ctx.strokeStyle = '#2a2014'; ctx.lineWidth = 1; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx - w * 0.6, y - 1); ctx.quadraticCurveTo(bx - w * 0.5 + b.c * 0.2, y - h * 0.6, tx, ty + 1); ctx.strokeStyle = '#ece2c8'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#d8ccb0'; ctx.beginPath(); ctx.ellipse(bx + b.c * 0.25, y - h * 0.42, w * 0.9, 1.6, 0, 0, TAU); ctx.fill(); // a knuckle
      }
      ctx.globalAlpha = 1;
    },
  },
  earth: {
    init(ar, g) {
      const { ux, uy } = g, nx = -uy, ny = ux, a = 0.4, b = 0.17;
      g.c = [[a, b], [a, -b], [-a, -b], [-a, b]].map(([s, t]) => [ar.x + ux * s + nx * t, ar.y + uy * s + ny * t]);
      g.z = [rand(0.85, 1.05), rand(0.9, 1.1), rand(0.8, 1), rand(0.95, 1.15)].map((v) => v * 26);
      g.col = rocks(); g.dusted = false;
    },
    tick(ar) { const g = ar._gw; if (!g.dusted) { g.dusted = true; for (let i = 0; i < fxN(3); i++) dustPuff(ar.x + rand(-0.3, 0.3), ar.y + rand(-0.3, 0.3), 1.3, rand(-0.6, 0.6), rand(-0.6, 0.6), 0.42); chip(ar.x, ar.y, g.col); } },
    draw(ctx, ar, g) { // a stone slab shoved up out of the floor
      const e = wk(ar, 0.16), [x, y] = P(ar.x, ar.y);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * e; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(x, y + 2, 18, 7, 0, 0, TAU); ctx.fill();
      slab(ctx, g.c, g.z.map((z) => z * e), g.col, Math.min(1, e * 2));
    },
  },
  holy: {
    init(ar, g) { g.ph = rand(TAU); },
    tick(ar, dt) { if (Math.random() < dt * 4) mote(ar.x + rand(-0.3, 0.3), ar.y + rand(-0.3, 0.3), rand(2, 20), ['#fffbe6', '#ffe596', '#f0a830'], 30, 1); light(ar.x, ar.y, 1.6, 0.4 * wk(ar), 20, '#ffd860'); },
    draw(ctx, ar, g) { // a sheet of golden light to the next segment, a brighter post at each, a cross floating in it
      const [x, y] = P(ar.x, ar.y), e = wk(ar, 0.22), fl = 0.8 + 0.2 * Math.sin(ar.t * 5 + g.ph), h = 54 * e, M = MAT.holy, n = g.next;
      ctx.globalCompositeOperation = 'lighter';
      floorGlow(ctx, x, y, 22, deep(M.body, 0.3), 0.5 * e);
      if (n && ar.world.hazards.includes(n) && h > 2) {
        const [nx, ny] = P(n.x, n.y), T = ctx.getTransform();
        ctx.transform((nx - x) / 64, (ny - y) / 64, 0, h / 64, x, y - h); // the sprite's 64 x 64 square laid on the sheet between the posts
        ctx.globalAlpha = 0.32 * e * fl * fxK(); ctx.drawImage(shaftSprite(deep(M.body, 0.3)), 0, 0, 64, 64);
        ctx.setTransform(T);
        ctx.strokeStyle = M.lit; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.8 * e; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke(); // its seam on the floor
        ctx.globalAlpha = 0.35 * e * fl; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - h * 0.62); ctx.lineTo(nx, ny - h * 0.62); ctx.stroke();
      }
      ctx.globalAlpha = 0.42 * e * fl * fxK(); ctx.drawImage(shaftSprite(deep(M.body, 0.3)), x - 12, y - h, 24, h);
      ctx.globalAlpha = 0.5 * e * fl * fxK(); ctx.drawImage(shaftSprite(M.lit), x - 3, y - h, 6, h);
      const cyy = y - 30 * e + Math.sin(ar.t * 2 + g.ph) * 2;
      streak(ctx, x, cyy, 10, 1.2, M.lit, 0.7 * e * fl, Math.PI / 2); streak(ctx, x, cyy - 2, 7, 1.1, M.lit, 0.7 * e * fl);
      done(ctx);
    },
  },
  storm: {
    init() {},
    tick(ar) { const g = ar._gw; if (hold() !== g.h) { g.h = hold(); g.j = null; } if (Math.random() < 0.05) light(ar.x, ar.y, 1.5, 0.6, 20, '#a8ccff'); },
    draw(ctx, ar, g) { // a pylon with a glowing cap; arcs crackling to the next one on holds
      const [x, y] = P(ar.x, ar.y), e = wk(ar, 0.12), M = MAT.light, h = 20 * e;
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * e; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(x, y + 1, 6, 2.5, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = e; ctx.fillStyle = '#262c38'; ctx.fillRect(Math.round(x - 2), Math.round(y - h), 4, Math.round(h)); ctx.fillStyle = '#8a96aa'; ctx.fillRect(Math.round(x - 2), Math.round(y - h), 1, Math.round(h));
      ctx.fillStyle = '#3a4252'; ctx.fillRect(Math.round(x - 3), Math.round(y - h - 2), 6, 3);
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y - h - 1, 7, deep(M.lit, 0.3), 0.6 * e); hot(ctx, x, y - h - 1, 2, M.hot, 0.9 * e);
      const n = g.next;
      if (n && n.t < n.dur && ar.world.hazards.includes(n) && e > 0.6) {
        const [nx, ny] = P(n.x, n.y);
        if (!g.j) g.j = [8, 15].map((z) => [{ p: jagPts(x, y - z, nx, ny - z, 0.22, 6), w: 1 }]);
        for (const s of g.j) drawBolt(ctx, s, M.lit, 0.85 * e, 1.3, M.hot, 1, 0.7, M.body);
      }
      done(ctx);
    },
  },
  sonic: {
    init(ar, g) { g.ph = rand(1); },
    tick() {},
    draw(ctx, ar, g) { // pressure arcs radiating off both faces of the wall, a shimmer standing where it stands
      const [x, y] = P(ar.x, ar.y), e = wk(ar), M = SONIC, nx = -g.uy, ny = g.ux, sx = (nx - ny) * HW, sy = (nx + ny) * HH, l = Math.hypot(sx, sy) || 1, Nx = sx / l, Ny = sy / l, cy = y - 16;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * e * fxK(); ctx.drawImage(shaftSprite(deep(M.lit, 0.4)), x - 10, y - 44, 20, 44);
      ctx.lineCap = 'round';
      for (const sd of [1, -1]) for (let j = 0; j < 3; j++) {
        const u = (ar.t * 1.5 + j / 3 + g.ph) % 1, rho = 4 + u * 22, a = (1 - u) * 0.85 * e;
        ctx.beginPath();
        for (let i = 0; i <= 8; i++) { const al = -0.9 + (1.8 * i) / 8, px = x + sd * Nx * rho * Math.cos(al), py = cy + sd * Ny * rho * Math.cos(al) - rho * 1.3 * Math.sin(al); ctx[i ? 'lineTo' : 'moveTo'](px, py); }
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = M.ink; ctx.globalAlpha = a * 0.3; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(M.lit, 0.2); ctx.globalAlpha = a; ctx.lineWidth = u < 0.4 ? 3 : u < 0.7 ? 2 : 1; ctx.stroke();
      }
      done(ctx);
    },
  },
  slime: {
    init(ar, g) { g.ph = rand(TAU); g.s = rand(0.9, 1.1); },
    tick(ar, dt) { if (Math.random() < dt * 1.5) pop(ar.x + rand(-0.2, 0.2), ar.y + rand(-0.2, 0.2), 2, ['#e0f0ff', '#5aa8ff'], 1); },
    draw(ctx, ar, g) { // a block of jelly: translucent, jiggling, a gloss on its shoulder
      const [x, y] = P(ar.x, ar.y), e = wk(ar, 0.25), j = Math.sin(ar.t * 5 + g.ph) * 0.07, rx = 16 * g.s * (1 + j), ry = 15 * e * (1 - j), M = MAT.acid, by = y - ry * 0.75;
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.4 * e; ctx.fillStyle = M.ink; ctx.beginPath(); ctx.ellipse(x, y + 1, rx * 1.05, 6, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.rect(x - 30, y - 60, 60, 60 + 2); ctx.clip(); // (its foot sits on the floor)
      ctx.globalAlpha = 0.72 * e; ctx.fillStyle = M.deep; ctx.beginPath(); ctx.ellipse(x, by, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, by + ry * 0.15, rx * 0.95, M.body, 0.5 * e);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.8 * e; ctx.strokeStyle = M.ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, by, rx, ry, 0, Math.PI, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.75 * e; ctx.strokeStyle = M.hot; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, by, rx * 0.72, ry * 0.72, 0, Math.PI * 1.15, Math.PI * 1.45); ctx.stroke();
      ctx.fillStyle = M.hot; ctx.fillRect(Math.round(x - rx * 0.5), Math.round(by - ry * 0.5), 2, 1);
      done(ctx);
    },
  },
  spike: {
    init(ar, g) { g.s = [-9, -3, 3, 9].map((dx, i) => ({ dx: dx + rand(-1.5, 1.5), side: i % 2 ? 1 : -1, l: rand(30, 40), lean: rand(0.3, 0.5) })); },
    tick() {},
    draw(ctx, ar, g) { // planted spears, points out
      const [x, y] = P(ar.x, ar.y), e = wk(ar, 0.15), nx = -g.uy, ny = g.ux, Nx = (nx - ny) * HW, Ny = (nx + ny) * HH, l = Math.hypot(Nx, Ny) || 1;
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45 * e; ctx.fillStyle = '#1a120a'; ctx.beginPath(); ctx.ellipse(x, y + 1, 13, 5, 0, 0, TAU); ctx.fill();
      ctx.lineCap = 'round';
      for (const s of g.s) {
        const bx = x + s.dx, L = s.l * e, ex = bx + (s.side * Nx / l) * L * s.lean, ey = y - L + (s.side * Ny / l) * L * s.lean * 0.5, ux = (ex - bx) / L, uy = (ey - y) / L;
        ctx.globalAlpha = Math.min(1, e * 1.6);
        ctx.strokeStyle = '#120c06'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 1.4; ctx.stroke();
        const hx = ex + ux * 7, hy = ey + uy * 7;
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex - uy * 2.6, ey + ux * 2.6); ctx.lineTo(ex + uy * 2.6, ey - ux * 2.6); ctx.closePath();
        ctx.fillStyle = '#8a929c'; ctx.fill(); ctx.strokeStyle = '#14181c'; ctx.lineWidth = 1; ctx.stroke();
        ctx.strokeStyle = '#eef2f6'; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex - uy * 2, ey + ux * 2); ctx.stroke();
        if (Math.sin(ar.t * 3 + s.dx) > 0.96) { ctx.globalCompositeOperation = 'lighter'; star(ctx, hx, hy, 6, '#f0f6ff', 0.8 * e); ctx.globalCompositeOperation = 'source-over'; }
      }
      ctx.globalAlpha = 1;
    },
  },
};
function wallTick(ar, dt) {
  const W = WALLS[ar.fx];
  if (!W) return false;
  if (!ar._gw) {
    ar._gw = { h: -1, ...wallSibs(ar) };
    W.init(ar, ar._gw);
    ar.draw = function (ctx) { W.draw(ctx, this, this._gw); done(ctx); };
  }
  W.tick(ar, dt, ar._gw);
  return true;
}

function areaHook(ar, dt) {
  if (astro(ar.o)) return false;
  if (ar.mode === 'cyclone') return nadoTick(ar, dt);
  if (ar.mode === 'wallseg') return wallTick(ar, dt);
  if (ar.mode === 'zone') return zoneTick(ar, dt);
  return false;
}

// ================================================================ fissures
// One effect per fissure gathers its steps: a crack opening along the line with slabs heaving up beside it, pressure
// arcs marching, a holy wave rolling, saw blades erupting, ice crystals, goo geysers.
const FIS = { earth: 'earth', shadow: 'earth', sonic: 'sonic', wave: 'wave', holy: 'wave', blade: 'blade', ice: 'ice', slime: 'slime' };
const FIS_LIFE = { earth: 2.2, sonic: 0.5, wave: 0.7, blade: 0.5, ice: 1, slime: 1.5 };
class Crack {
  constructor(fs, style) {
    Object.assign(this, { fs, style, t: 0, end: 9, add: false, st: [], last: 0, el: fs.el, M: style === 'sonic' && fs.el === 'phys' ? SONIC : mat(fs.fx === 'shadow' ? 'shadow' : fs.el), life: FIS_LIFE[style], w: fs.w || 0.85 });
    this.ux = Math.cos(fs.ang); this.uy = Math.sin(fs.ang); this.nx = -this.uy; this.ny = this.ux;
    this.pts = []; this.slabs = []; this.col = rocks(); this.ink = style === 'earth' && fs.fx === 'shadow';
    this.sc = [this.col[0], this.col[1], tone(1.06), tone(1.7)]; // thrown slabs: their tops catch the light
    this.ember = clsOf(fs.o) === 'barbarian' ? '#ff9a38' : tintOf(fs.o, fs.el); // the glow in the fresh seam: the class's accent
  }
  step(x, y) {
    const t = this.t, w = this.w, S = this.style, M = this.M;
    this.last = t; this.end = t + this.life + 0.1;
    const s = { x, y, t, ph: rand(TAU), sd: rand(9) };
    this.st.push(s);
    switch (S) {
      case 'earth': {
        const p0 = this.pts.length ? this.pts[this.pts.length - 1] : { x: x - this.ux * 0.65, y: y - this.uy * 0.65, t };
        for (let i = 1; i <= 3; i++) { const u = i / 3, o = i < 3 ? rand(-0.16, 0.16) * w : rand(-0.05, 0.05); this.pts.push({ x: lerp(p0.x, x, u) + this.nx * o, y: lerp(p0.y, y, u) + this.ny * o, t: t + u * 0.03 }); }
        if (!this.ink) for (const sd of [-1, 1]) { // a slab either side, heaved up along its inner edge
          const o = w * rand(0.32, 0.42), cx = x + this.nx * sd * o + this.ux * rand(-0.1, 0.1), cy = y + this.ny * sd * o + this.uy * rand(-0.1, 0.1), a = rand(TAU), r0 = w * rand(0.17, 0.23), n = randi(4, 5);
          if (!seen(cx, cy)) continue;
          const c = Array.from({ length: n }, (_, i) => { const q = a + (i / n) * TAU, rr = r0 * rand(0.75, 1.1); return [cx + Math.cos(q) * rr, cy + Math.sin(q) * rr]; });
          const inn = c.map(([px, py]) => clamp(1 - ((px - x) * this.nx + (py - y) * this.ny) * sd / (w * 0.5), 0.2, 1));
          this.slabs.push({ c, inn, t, h: rand(8, 13) * clamp(w, 0.8, 1.5) });
          for (let i = 0, n = fxN(5); i < n; i++) { const q = (i / n) * TAU + rand(-0.3, 0.3); dustPuff(cx, cy, 0.9, Math.cos(q) * 1.6, Math.sin(q) * 1.6, 0.42, litDust()); } // a ring of dust bursting out under it
        }
        const dr = this.ink ? [MAT.shadow.deep, '#0a1416', SHADOW.ink, SHADOW.ink] : litDust(), sw = clamp(w, 0.8, 1.4);
        for (let i = 0; i < fxN(2); i++) dustPuff(x + this.nx * rand(-0.3, 0.3), y + this.ny * rand(-0.3, 0.3), 1.3 * sw, this.nx * rand(-1, 1), this.ny * rand(-1, 1), this.ink ? 0.3 : 0.45, dr);
        if (!this.ink && Math.random() < 0.7) spawn({ type: 'puff', x: x + this.nx * rand(-0.25, 0.25), y: y + this.ny * rand(-0.25, 0.25), z: 2, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(26, 44), drag: 1.6, life: rand(0.9, 1.4), size: 6 * sw, size1: 19 * sw, ramp: dr, alpha: 0.5, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1), sq: 0.8 }); // a plume rising from the seam
        if (!this.ink) for (let i = 0; i < fxN(2); i++) chip(x, y, this.col, this.nx * rand(-1.8, 1.8), this.ny * rand(-1.8, 1.8)); else mote(x, y, 3, [SHADOW.hot, SHADOW.rim, MAT.shadow.body], 24, 0.7);
        break;
      }
      case 'sonic': dustPuff(x + this.nx * w * 0.5, y + this.ny * w * 0.5, 0.9, this.nx, this.ny, 0.22); dustPuff(x - this.nx * w * 0.5, y - this.ny * w * 0.5, 0.9, -this.nx, -this.ny, 0.22); break;
      case 'wave': for (let i = 0; i < fxN(4); i++) { const o = rand(-1, 1) * w; mote(x + this.nx * o + this.ux * 0.2, y + this.ny * o + this.uy * 0.2, rand(4, 12), [M.hot, M.lit, M.body], 50, 0.6); } break;
      case 'blade': s.rot = rand(TAU); for (let i = 0; i < fxN(3); i++) spawn({ type: 'spark', x, y, z: 2, vx: -this.ux * rand(2, 5) + rand(-1, 1), vy: -this.uy * rand(2, 5) + rand(-1, 1), vz: rand(40, 110), g: 380, drag: 1, life: rand(0.18, 0.3), size: 1, ramp: ['#fff2c0', '#ffb040', '#a04010'], add: true, hot: '#ffffff', hotV: 200 }); break;
      case 'ice': s.cr = Array.from({ length: 3 + (Math.random() < 0.6) }, (_, i) => { const big = i === 0 || Math.random() < 0.25, h = (big ? rand(24, 36) : rand(9, 20)) * clamp(w, 0.8, 1.3); return { o: rand(-0.32, 0.32) * w, a: rand(-0.12, 0.12), h, wd: big ? rand(3.4, 4.6) : rand(2, 3.2), lx: rand(-0.3, 0.3) * h, hold: rand(0.4, 0.6) }; }).filter((c) => seen(x + this.nx * c.o, y + this.ny * c.o));
        for (let i = 0; i < fxN(2); i++) chip(x, y, ['#4a9ae0', '#a8e0ff', '#f4fcff'], this.nx * rand(-1.5, 1.5), this.ny * rand(-1.5, 1.5)); break;
      case 'slime': s.b = Array.from({ length: fxN(3) + 1 }, () => ({ x, y, z: 2, vx: this.nx * rand(-1, 1) + this.ux * rand(0, 1), vy: this.ny * rand(-1, 1) + this.uy * rand(0, 1), vz: rand(130, 230), s: rand(2.4, 4), on: true })); break;
    }
    if (Math.random() < 0.25) sfx(S === 'earth' ? 'thud' : S === 'blade' ? 'hit' : ELEM[this.el] ? ELEM[this.el].sfx : 'phys', 0.35);
  }
  wallHit(x, y) { // ice shatters off the wall, earth throws dust and rubble back, the rest a puff
    const S = this.style, ux = this.ux, uy = this.uy;
    if (S === 'ice') {
      for (let i = 0; i < fxN(12); i++) { const q = rand(TAU), sp = rand(0.8, 2.6); spawn({ type: 'flake', x, y, z: rand(4, 16), vx: Math.cos(q) * sp - ux * 1.5, vy: Math.sin(q) * sp - uy * 1.5, vz: rand(70, 160), g: 480, life: rand(0.4, 0.7), size: rand(1.2, 2.2), long: 1.8, ramp: ['#f4fcff', '#a8e0ff', '#4a9ae0'], rot: rand(TAU), vr: rand(-16, 16) }); }
      for (let i = 0; i < fxN(4); i++) spawn({ type: 'puff', x, y, z: rand(2, 10), vx: -ux * rand(0.5, 1.5) + rand(-0.5, 0.5), vy: -uy * rand(0.5, 1.5) + rand(-0.5, 0.5), vz: rand(8, 20), drag: 2.4, life: rand(0.6, 1), size: 5, size1: 13, ramp: ['#e8f6ff', '#a8d0f0', '#6a9ac8', '#3a5a80'], alpha: 0.45, v: randi(0, 3), rot: rand(TAU) });
      for (let i = 0; i < fxN(5); i++) mote(x, y, rand(4, 16), ['#ffffff', '#bfe8ff', '#4a9ae0'], 30, 0.6);
      this.burst = { x, y, t: this.t, q: rand(TAU) };
      light(x, y, 2.5, 1.2, 20, '#a8e0ff');
    } else if (S === 'earth' && !this.ink) {
      for (let i = 0; i < fxN(4); i++) dustPuff(x, y, 1.7, -ux * rand(0.5, 2) + rand(-0.8, 0.8), -uy * rand(0.5, 2) + rand(-0.8, 0.8), 0.5, litDust());
      for (let i = 0; i < fxN(6); i++) chip(x, y, this.col, -ux * rand(0.5, 2.5), -uy * rand(0.5, 2.5), 1.1);
      camera.shake(2);
    } else for (let i = 0; i < fxN(3); i++) dustPuff(x, y, 1.2, -ux * rand(0.5, 1.5), -uy * rand(0.5, 1.5), 0.35);
    sfx(S === 'earth' ? 'thud' : ELEM[this.el] ? ELEM[this.el].sfx : 'phys', 0.45);
  }
  update(dt) {
    this.t += dt;
    if (this.style === 'slime') for (const s of this.st) for (const b of s.b) {
      if (!b.on) continue;
      b.vz -= 600 * dt; b.z += b.vz * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.z <= 0) { b.on = false; pop(b.x, b.y, 1.8, [MAT.acid.hot, MAT.acid.lit]); }
    }
    if (this.style === 'blade' && Math.random() < dt * 20) { const s = this.st[this.st.length - 1]; if (s && this.t - s.t < 0.3) spawn({ type: 'spark', x: s.x, y: s.y, z: 1, vx: -this.ux * rand(2, 4) + rand(-1, 1), vy: -this.uy * rand(2, 4) + rand(-1, 1), vz: rand(40, 90), g: 380, life: rand(0.15, 0.25), size: 1, ramp: ['#fff2c0', '#ffb040'], add: true }); }
    if (this.t - this.last < 0.1 && this.st.length) { const s = this.st[this.st.length - 1]; light(s.x, s.y, 2.2, this.style === 'earth' && !this.ink ? 0.55 : 0.8, 20, this.M.lit); }
    if (this.style === 'earth' && !this.ink) for (let i = this.st.length - 1; i >= 0 && i >= this.st.length - 12; i -= 4) { const s = this.st[i], a = 1 - (this.t - s.t) / 1.2; if (a > 0) light(s.x, s.y, 1.8, 0.35 * a, 16, '#d8c8b0'); } // the heaved slabs read in a dark room
    if (!this.ended && this.st.length && this.t - this.last > 0.1) { // the front has stopped: at a wall, it bursts against it
      this.ended = true;
      const s = this.st[this.st.length - 1], m = G.world && G.world.map, st = this.fs.step || 0.65;
      if (m && !m.isFloor(s.x + this.ux * st, s.y + this.uy * st)) {
        let d = Math.max(0, m.rayLength(s.x, s.y, this.fs.ang, st + 0.1) - 0.18), x = s.x + this.ux * d, y = s.y + this.uy * d;
        while (d > 0 && !seen(x, y)) { d -= 0.1; x = s.x + this.ux * d; y = s.y + this.uy * d; }
        this.wallHit(x, y);
      }
    }
    return this.t < this.end;
  }
  draw(ctx) { // out from under the walls in front of the line so far
    const f = this.fs, l = this.st[this.st.length - 1] || f, mx = (f.x + l.x) / 2, my = (f.y + l.y) / 2;
    ctx.save(); noWalls(ctx, mx, my, Math.hypot(l.x - f.x, l.y - f.y) / 2 + 1.5); this.draw0(ctx); ctx.restore();
  }
  draw0(ctx) {
    const t = this.t, M = this.M;
    switch (this.style) {
      case 'earth': { // the seam: opening fast, a lit near lip; slabs heaving and settling beside it
        const fade = (b) => clamp((this.life - (t - b)) / 0.6, 0, 1);
        ctx.lineCap = 'square'; ctx.lineJoin = 'round';
        for (const pass of [-1, 0, 1]) {
          for (let i = 1; i < this.pts.length; i++) {
            const a = this.pts[i - 1], b = this.pts[i], age = t - b.t;
            if (age < 0) break;
            const op = easeOut(Math.min(1, age / 0.1)), f = fade(b.t), wd = (2.6 + 3 * clamp(this.w, 0.8, 1.6)) * op * (0.7 + 0.3 * noise2(i * 0.7, 3));
            let [ax, ay] = P(a.x, a.y), [bx, by] = P(b.x, b.y);
            if (f <= 0 || wd < 0.5) continue;
            if (pass === -1) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.3 * f; ctx.lineWidth = Math.round(wd * 3.2); } // the broken floor round it, sunk in shadow
            else if (pass === 0) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#040201'; ctx.globalAlpha = 0.95 * f; ctx.lineWidth = Math.max(1, Math.round(wd)); }
            else if (pass === 1) { if (this.ink) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(SHADOW.rim, 0.2); ctx.globalAlpha = 0.55 * f * (0.6 + 0.4 * Math.sin(t * 5 + i)); ctx.lineWidth = Math.max(1, Math.round(wd * 0.4)); } else { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = this.col[3]; ctx.globalAlpha = 0.6 * f; ctx.lineWidth = wd > 3 ? 2 : 1; ax += 0.5; bx += 0.5; ay += wd * 0.5 + 0.8; by += wd * 0.5 + 0.8; } }
            ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
          }
        }
        for (const s of this.slabs) {
          const age = t - s.t, f = fade(s.t);
          if (f <= 0) continue;
          const lift = age < 0.07 ? easeOut(age / 0.07) : 0.4 + 0.6 * Math.exp(-(age - 0.07) * 3.5);
          slab(ctx, s.c, s.inn.map((v) => Math.max(1, v * s.h * lift)), this.sc, f);
        }
        if (!this.ink) { // embers glowing in the fresh seam for its first ~0.4 s
          ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'square';
          for (let i = 1; i < this.pts.length; i++) {
            const a = this.pts[i - 1], b = this.pts[i], age = t - b.t, e = 1 - age / 0.45;
            if (age < 0 || e <= 0) continue;
            const [ax, ay] = P(a.x, a.y), [bx, by] = P(b.x, b.y), wd = (2.6 + 3 * clamp(this.w, 0.8, 1.6)) * easeOut(Math.min(1, age / 0.1));
            ctx.strokeStyle = deep(this.ember, 0.3); ctx.globalAlpha = 0.45 * e * fxK(); ctx.lineWidth = Math.max(2, Math.round(wd * 1.6)); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
            ctx.strokeStyle = this.ember; ctx.globalAlpha = 0.9 * e; ctx.lineWidth = Math.max(1, Math.round(wd * 0.4)); ctx.stroke();
          }
          done(ctx);
        }
        break;
      }
      case 'sonic': { // chevrons of pressure bowed forward, marching down the line
        const add = this.el !== 'phys';
        for (const s of this.st) {
          const a = t - s.t;
          if (a < 0 || a > this.life) continue;
          for (const echo of [0, 1]) {
            const u = a / this.life, half = (0.5 + u * 0.6 - echo * 0.15) * this.w, bow = 0.34 * this.w, al = (1 - u) * (echo ? 0.5 : 1), back = echo * 0.28, pts = [];
            for (let i = 0; i <= 8; i++) { const v = -1 + i / 4, o = bow * (1 - v * v) + u * 0.3 - back, px = s.x + this.nx * v * half + this.ux * o, py = s.y + this.ny * v * half + this.uy * o; pts.push(isoX(px, py), isoY(px, py) - 3); }
            for (const pass of [0, 1, 2]) { // a dark shell of pushed air, the pale front, its bright crest
              ctx.globalCompositeOperation = pass === 0 || !add ? 'source-over' : 'lighter';
              ctx.strokeStyle = pass === 0 ? M.ink : pass === 1 ? (add ? deep(M.lit, 0.2) : M.lit) : M.hot;
              if (pass === 2 && (echo || u > 0.5)) continue;
              for (let i = 0; i < 8; i++) { const mid = 1 - Math.abs(i - 3.5) / 4; ctx.globalAlpha = [0.4, 1, 0.6][pass] * al * (0.35 + 0.65 * mid); ctx.lineWidth = Math.max(1, Math.round([2.6, 1.6, 0.6][pass] * (1 + 1.4 * mid))); ctx.beginPath(); ctx.moveTo(pts[i * 2], pts[i * 2 + 1] + (pass ? 0 : 1.6)); ctx.lineTo(pts[i * 2 + 2], pts[i * 2 + 3] + (pass ? 0 : 1.6)); ctx.stroke(); }
            }
          }
        }
        break;
      }
      case 'wave': { // a crescent of gold light rolling forward, its wake glowing behind it
        ctx.lineCap = 'round';
        for (const s of this.st) {
          const a = t - s.t;
          if (a < 0 || a > this.life) continue;
          const u = a / this.life, f = 1 - u, half = this.w * 1.15, [px, py] = P(s.x, s.y);
          ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, py, this.w * R2PX * 0.9, deep(M.body, 0.35), 0.3 * f * f);
          if (a > 0.16) continue; // only the fresh crest stands
          const k = a / 0.16, pts = [];
          for (let i = 0; i <= 10; i++) { const v = -1 + i / 5, qx = s.x + this.nx * v * half + this.ux * 0.35 * (1 - v * v), qy = s.y + this.ny * v * half + this.uy * 0.35 * (1 - v * v); pts.push(isoX(qx, qy), isoY(qx, qy)); }
          for (const [col, w, al, z] of [[M.ink, 4, 0.25, -1], [deep(M.body, 0.3), 7, 0.4, 4], [M.lit, 2, 0.9, 6], [M.hot, 1, 0.6, 7]]) {
            ctx.globalCompositeOperation = z < 0 ? 'source-over' : 'lighter'; ctx.strokeStyle = col;
            for (let i = 0; i < 10; i++) { const mid = 1 - Math.abs(i - 4.5) / 5; ctx.globalAlpha = al * (1 - k) * (0.3 + 0.7 * mid) * (z < 0 ? 1 : fxK()); ctx.lineWidth = Math.max(1, Math.round(w * (0.4 + 0.6 * mid))); ctx.beginPath(); ctx.moveTo(pts[i * 2], pts[i * 2 + 1] - (z < 0 ? -1 : z * (0.5 + mid))); ctx.lineTo(pts[i * 2 + 2], pts[i * 2 + 3] - (z < 0 ? -1 : z * (0.5 + mid))); ctx.stroke(); }
          }
        }
        break;
      }
      case 'blade': { // saw blades erupting out of the floor, spinning, sinking; a cut scored along the line
        if (this.st.length > 1) {
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#080604'; ctx.lineCap = 'round';
          for (let i = 1; i < this.st.length; i++) { const a = this.st[i - 1], b = this.st[i], f = clamp(1 - (t - b.t) / 1.2, 0, 1); if (f <= 0 || t < b.t) continue; ctx.globalAlpha = 0.6 * f; ctx.lineWidth = 2; const [ax, ay] = P(a.x, a.y), [bx, by] = P(b.x, b.y); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
        }
        const ux = (this.ux - this.uy) * HW, uy = (this.ux + this.uy) * HH, ul = 10 / R2PX;
        for (const s of this.st) {
          const a = t - s.t;
          if (a < 0 || a > this.life) continue;
          const lift = a < 0.08 ? easeOut(a / 0.08) : a < 0.3 ? 1 : 1 - (a - 0.3) / 0.2, [px, py] = P(s.x, s.y), r = 10, cz = -r + (r * 1.3) * lift, cx = px, cyy = py - cz, spin = s.rot + t * 38;
          ctx.save(); ctx.beginPath(); ctx.rect(px - 30, py - 50, 60, 50 + 1); ctx.clip();
          const pt = (th, m) => [cx + ux * ul * Math.cos(th) * m, cyy + uy * ul * Math.cos(th) * m - r * Math.sin(th) * m];
          ctx.globalCompositeOperation = 'source-over'; ctx.beginPath();
          for (let i = 0; i < 24; i++) { const th = spin + (i / 24) * TAU, [qx, qy] = pt(th, i % 2 ? 1.28 : 1); ctx[i ? 'lineTo' : 'moveTo'](qx, qy); }
          ctx.closePath(); ctx.fillStyle = '#7a828e'; ctx.fill(); ctx.strokeStyle = '#101418'; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); for (let i = 0; i <= 16; i++) { const [qx, qy] = pt((i / 16) * TAU, 0.82); ctx[i ? 'lineTo' : 'moveTo'](qx, qy); } ctx.fillStyle = '#b8c0ca'; ctx.fill();
          ctx.beginPath(); for (let i = 0; i <= 12; i++) { const [qx, qy] = pt((i / 12) * TAU, 0.3); ctx[i ? 'lineTo' : 'moveTo'](qx, qy); } ctx.fillStyle = '#2a3038'; ctx.fill();
          const [gx, gy] = pt(spin * 0.5 + 2.2, 0.86); ctx.globalCompositeOperation = 'lighter'; star(ctx, gx, gy, 5, '#f0f6ff', 0.7);
          ctx.restore();
        }
        break;
      }
      case 'ice': {
        const S = shardPaths();
        for (const s of this.st) for (const c of s.cr) {
          const a = t - s.t;
          if (a < 0) continue;
          const e = a < 0.05 ? easeOut(a / 0.05) * 1.1 : a < 0.05 + c.hold ? 1 : 1 - (a - 0.05 - c.hold) / 0.2;
          if (e <= 0.03) continue;
          const qx = s.x + this.nx * c.o, qy = s.y + this.ny * c.o, [px, py] = P(qx, qy);
          shard(S, px, py, c.h * e, c.wd * Math.min(1, e * 1.3), c.lx * e, 0);
        }
        for (const s of this.st) { const a = t - s.t; if (a >= 0 && a < this.life) { const [px, py] = P(s.x, s.y); ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, px, py, this.w * R2PX * 0.7, '#1a5ad0', 0.22 * (1 - a / this.life)); } }
        fillShards(ctx, S, 1, SHARD.ice);
        const b = this.burst;
        if (b && t - b.t < 0.2) { // the shatter: splinters flung back off the wall, a cold glint
          const k = (t - b.t) / 0.2, [bx, by] = P(b.x, b.y, 8), S2 = shardPaths();
          for (let i = 0; i < 7; i++) { const q = b.q + (i / 7) * TAU, d = 4 + 18 * easeOut(k), L = 7 * (1 - k); shard(S2, bx + Math.cos(q) * d, by + Math.sin(q) * d * 0.6 + 6, L + 2, 1.6, Math.cos(q) * L, Math.sin(q) * L * 0.3 - L * 0.5); }
          fillShards(ctx, S2, 1 - k, SHARD.ice);
          ctx.globalCompositeOperation = 'lighter'; star(ctx, bx, by, 14 * (1 - k * 0.5), '#bfe8ff', 0.85 * (1 - k)); floorGlow(ctx, bx, by + 8, 22, '#1a5ad0', 0.4 * (1 - k));
        }
        break;
      }
      case 'slime': { // goo geysers: a jet, globs arcing out, a glossy puddle left behind
        const A = MAT.acid;
        for (const s of this.st) {
          const a = t - s.t;
          if (a < 0 || a > this.life) continue;
          const [px, py] = P(s.x, s.y), f = 1 - a / this.life, R = this.w * R2PX * 0.45 * easeOut(Math.min(1, a / 0.15));
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.55 * f; ctx.fillStyle = A.deep; ctx.beginPath(); ctx.ellipse(px, py, R, R * ISO, 0, 0, TAU); ctx.fill();
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * f; ctx.strokeStyle = A.lit; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(px, py - 0.5, R * 0.85, R * 0.85 * ISO, 0, 0.4, Math.PI - 0.4); ctx.stroke();
          if (a < 0.14) { const k = a / 0.14, h = 26 * Math.sin(Math.PI * k); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9; ctx.fillStyle = A.body; ctx.beginPath(); ctx.moveTo(px - 4, py); ctx.quadraticCurveTo(px - 1.5, py - h * 0.6, px, py - h); ctx.quadraticCurveTo(px + 1.5, py - h * 0.6, px + 4, py); ctx.closePath(); ctx.fill(); ctx.strokeStyle = A.ink; ctx.lineWidth = 1; ctx.stroke(); }
        }
        ctx.lineCap = 'round';
        for (const s of this.st) for (const b of s.b) {
          if (!b.on) continue;
          const [x, y] = P(b.x, b.y, b.z), st = clamp(Math.abs(b.vz) / 300, 0.2, 1.2);
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.95; ctx.strokeStyle = A.ink; ctx.lineWidth = b.s + 1.4;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + Math.sign(b.vz) * b.s * st * 1.6); ctx.stroke();
          ctx.strokeStyle = A.body; ctx.lineWidth = b.s; ctx.stroke();
          ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = A.hot; ctx.fillRect(Math.round(x - b.s * 0.3), Math.round(y - b.s * 0.3), 1, 1);
        }
        break;
      }
    }
    done(ctx);
  }
}
function eruptHook(fs, x, y) {
  const st = FIS[fs.fx];
  if (!st || astro(fs.o)) return false;
  if (!fs._g) fs._g = addFx(new Crack(fs, st), st === 'blade' || st === 'ice' || st === 'slime' ? 'top' : 'ground');
  fs._g.step(x, y);
  return true;
}

// ================================================================ rains
// The zone is telegraphed in the class's colour (a brushed rim, an inner ring closing to the landing moment); each piece
// falls with a streak and a growing shadow, and lands in its own way: arrows and spears stick (dust, a hole, heavy spears
// crack the floor) and stay a while, globs splat, rocks break the floor, bombs blow. A volley of arrows or spears is
// thickened with looks-only pieces (no damage: the game's own pieces deal it) so it reads as a volley at once. Axes keep
// their projectile shape (gfx/shapes.js): only the streak, shadow and landing are drawn here.
const RAINS = {
  arrow: { own: true, len: 38, stick: 'arrow', L: 19, decoy: 16 },
  javelin: { own: true, len: 48, stick: 'javelin', L: 26, decoy: 6, heavy: true, whole: true },
  axe: { keep: true, len: 16, stick: 'axe' },
  spear: { len: 54, stick: 'light' },
  star: { len: 70 },
  acid: { len: 16, glob: 2.6 },
  blob: { len: 20, glob: 4.4 },
  rock: { len: 0, rock: true },
  bomb: { len: 8, bomb: true },
  meteor: { len: 64, met: true },
};
function rainKind(rn) {
  const K = RAINS[rn.fx];
  if (!K || astro(rn.o)) return null;
  if (K.met && (rn.el === 'fire' || rn.el === 'cold')) return null;
  return K;
}
/** the cast's plain target ring (skillrun 'rain' adds one): the telegraph here replaces it */
function hushRing(x, y) {
  for (let i = effects.length - 1, n = 0; i >= 0 && n < 60; i--, n++) { const e = effects[i]; if (e instanceof Ring && Math.abs(e.x - x) < 1e-6 && Math.abs(e.y - y) < 1e-6) { e.draw = () => {}; return; } }
}
/** a shaft falling point first along screen direction (dx, dy) with its tip at (sx, sy): a tapered streak behind it, a dark
 *  outline, the wood, a lit steel head, fletching (arrows) or a butt cap (spears) */
function fallingShaft(ctx, sx, sy, dx, dy, L, K, a, heavy) {
  const bx = sx - dx * L, by = sy - dy * L, nx = -dy, ny = dx, S = K.len * (heavy ? 1.3 : 1);
  ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) { // the motion streak: wide and pale near the tail, thin and gone far behind
    const u0 = i / 4, u1 = (i + 1) / 4;
    ctx.globalAlpha = a * 0.42 * (1 - u0); ctx.strokeStyle = '#f4ecdc'; ctx.lineWidth = Math.max(1, Math.round((heavy ? 3 : 2) * (1 - u0)));
    ctx.beginPath(); ctx.moveTo(bx - dx * S * u0, by - dy * S * u0); ctx.lineTo(bx - dx * S * u1, by - dy * S * u1); ctx.stroke();
  }
  ctx.globalAlpha = a; ctx.strokeStyle = '#120a04'; ctx.lineWidth = heavy ? 4.4 : 2.6;
  ctx.beginPath(); ctx.moveTo(sx - dx * 3, sy - dy * 3); ctx.lineTo(bx, by); ctx.stroke();
  ctx.strokeStyle = heavy ? '#a08c6a' : '#8e6c44'; ctx.lineWidth = heavy ? 3 : 1.1; ctx.stroke();
  if (heavy) { ctx.strokeStyle = '#d8c8a4'; ctx.globalAlpha = 0.7 * a; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx - dx * 4 - dy, sy - dy * 4 + dx); ctx.lineTo(bx - dy, by + dx); ctx.stroke(); ctx.globalAlpha = a; } // the lit side of the shaft
  const hl = heavy ? 9 : 5, hw = heavy ? 3 : 2;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - dx * hl + nx * hw, sy - dy * hl + ny * hw); ctx.lineTo(sx - dx * hl * 0.8, sy - dy * hl * 0.8); ctx.lineTo(sx - dx * hl - nx * hw, sy - dy * hl - ny * hw); ctx.closePath();
  ctx.fillStyle = '#8a929c'; ctx.fill(); ctx.strokeStyle = '#0e1012'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#eef2f6'; ctx.fillRect(Math.round(sx - dx * 2 - nx), Math.round(sy - dy * 2 - ny), 1, 1);
  if (heavy) { ctx.fillStyle = '#3a3026'; ctx.beginPath(); ctx.arc(bx, by, 1.8, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'lighter'; star(ctx, sx - dx * 3, sy - dy * 3, 6, '#f0f6ff', 0.85 * a, 0.4); ctx.globalCompositeOperation = 'source-over'; } // a butt cap; the steel head glinting
  else { // fletching: two pale vanes
    ctx.strokeStyle = '#d8d0c0'; ctx.lineWidth = 1.2;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(bx + dx * 3, by + dy * 3); ctx.lineTo(bx - dx * 1 + nx * s * 2.4, by - dy * 1 + ny * s * 2.4); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
}
class RainFx {
  constructor(rn, K) {
    const sx = rn.src ? isoX(rn.src.x, rn.src.y) : -1e9, side = isoX(rn.x, rn.y) >= sx ? 1 : -1;
    const foe = rn.team === 'enemy';
    Object.assign(this, { rn, K, t: 0, add: false, seen: new Set(), stuck: [], spots: [], decoys: [], col: foe ? HOSTILE : tintOf(rn.o, rn.el), rc: reach(rn.x, rn.y, rn.r), sd: rand(60),
      lean: K.own ? side * rand(0.26, 0.34) : 0, M: mat(rn.fx === 'star' || rn.fx === 'spear' ? (rn.el === 'phys' ? 'holy' : rn.el) : rn.el) });
    this.end = 99;
    hushRing(rn.x, rn.y);
    if (K.decoy && !foe) { // the volley's looks-only pieces (a hero's only: a monster's volley shows only what hurts): staggered over ~0.45 s, falling fast from not so high
      const n = fxN(K.decoy);
      for (let i = 0; i < n; i++) {
        let p = null;
        for (let k = 0; k < 8 && !p; k++) { const [x, y] = at(rn.x, rn.y, rand(TAU), Math.sqrt(Math.random()) * rn.r * 0.92); if (seen(x, y)) p = [x, y]; }
        if (p) this.decoys.push({ x: p[0], y: p[1], t0: 0.01 + 0.4 * Math.pow(i / n, 0.9) + rand(0, 0.04), z: rand(95, 145), vz: -rand(K.heavy ? 620 : 680, K.heavy ? 760 : 840), on: false });
      }
    }
    this.land0 = this.decoys.length ? Math.min(...this.decoys.map((d) => d.t0 - d.z / d.vz)) : 0.42; // the first landing
  }
  update(dt) {
    this.t += dt;
    const K = this.K, M = this.M;
    for (const f of this.seen) {
      if (f.z <= 0) { this.seen.delete(f); this.land(f); continue; }
      if (K.rock && Math.random() < dt * 8) dustPuff(f.x, f.y, 0.8, 0, 0, 0.18);
      if (K.met && Math.random() < dt * 30) { const k = f.z / 300; if (this.rn.el === 'shadow') spawn({ type: 'puff', x: f.x + f.ox * k * 0.5, y: f.y + f.ox * k * 0.5, z: f.z + 6, vz: 10, drag: 1, life: rand(0.4, 0.7), size: 3, size1: 8, ramp: [MAT.shadow.deep, SHADOW.ink], alpha: 0.4, v: randi(0, 3), rot: rand(TAU), free: true }); else mote(f.x + f.ox * k * 0.5, f.y + f.ox * k * 0.5, f.z + 4, [M.hot, M.lit, M.body], -10, 0.35); }
    }
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const d = this.decoys[i];
      if (this.t < d.t0) continue;
      d.on = true; d.z += d.vz * dt;
      if (d.z <= 0) { this.decoys.splice(i, 1); this.land(d, true); }
    }
    for (const L of [this.stuck, this.spots]) for (let i = L.length - 1; i >= 0; i--) { L[i].t += dt; if (L[i].t > L[i].life) L.splice(i, 1); }
    const rn = this.rn, live = (rn.spawned < rn.n || rn.fallers.length > 0) && this.t < rn.dur + 4;
    const ok = live || this.seen.size > 0 || this.decoys.length > 0 || this.stuck.length > 0 || this.spots.length > 0 || this.t < this.tEnd() + 0.45;
    if (!ok) this.end = 0;
    return ok;
  }
  tEnd() { return this.rn.dur + 0.55; } // the telegraph holds while pieces still fall
  land(f, decoy = false) {
    const K = this.K, M = this.M, x = f.x, y = f.y, el = this.rn.el;
    if (K.own) { // it sticks: a dust puff, chips, a hole; a heavy spear cracks the floor and jolts it
      const heavy = K.heavy && decoy, sg = Math.sign(this.lean) || 1;
      this.stuck.push({ x, y, t: 0, life: rand(1.3, 1.7), kind: K.stick, heavy, L: (heavy ? 34 : K.L) * rand(0.9, 1.1), tw: rand(-0.06, 0.06), tl: K.heavy ? Math.tan(rand(0.17, 0.35)) * (Math.random() < 0.7 ? sg : -sg) : null });
      if (K.heavy) { this.spots.push({ x, y, t: 0, life: 0.034, kind: 'flash' }); if (!heavy) this.spots.push({ x, y, t: 0, life: rand(1.4, 1.7), kind: 'crack', q: rand(TAU), n: randi(3, 4), s: rand(0.6, 0.8) }); } // a 2-frame flash; every spear cracks the floor
      const dr = litDust();
      dustPuff(x, y, heavy ? 2 : 1.3, 0, 0, heavy ? 0.6 : 0.5, dr);
      if (heavy || Math.random() < 0.6) dustPuff(x - this.lean * 0.2, y - this.lean * 0.2, heavy ? 1.4 : 0.9, rand(-0.6, 0.6), rand(-0.6, 0.6), 0.35, dr);
      for (let i = 0; i < (heavy ? fxN(4) : Math.random() < 0.5 ? 1 : 0); i++) chip(x, y, rocks(), rand(-1, 1), rand(-1, 1), heavy ? 0.9 : 0.6);
      this.spots.push({ x, y, t: 0, life: 0.07, kind: 'glint' });
      if (heavy) { this.spots.push({ x, y, t: 0, life: rand(1.6, 1.9), kind: 'crack', q: rand(TAU), n: randi(4, 5), s: rand(0.9, 1.15) }); camera.shake(1.2); if (Math.random() < 0.5) sfx('thud', 0.35); }
      else if (Math.random() < 0.15) sfx('hit', 0.2);
    } else if (K.stick) {
      this.stuck.push({ x, y, t: 0, life: rand(0.6, 0.95), tilt: rand(-0.3, 0.3), kind: K.stick });
      dustPuff(x, y, K.stick === 'light' ? 0.8 : 1, 0, 0, K.stick === 'light' ? 0.15 : 0.32);
      if (K.stick === 'light') { for (let i = 0; i < fxN(4); i++) mote(x, y, rand(2, 10), [M.hot, M.lit, M.body], 30, 0.7); this.spots.push({ x, y, t: 0, life: 0.35, kind: 'flare' }); }
      else { if (Math.random() < 0.5) chip(x, y, rocks(), 0, 0, 0.6); this.spots.push({ x, y, t: 0, life: 0.08, kind: 'glint' }); }
    } else if (K.glob) {
      this.spots.push({ x, y, t: 0, life: rand(0.9, 1.4), kind: 'pool', s: K.glob * rand(1.4, 2) });
      pop(x, y, K.glob * 0.8, [M.hot, M.lit]);
      for (let i = 0; i < fxN(K.glob > 3 ? 6 : 4); i++) { const q = rand(TAU), s = rand(0.8, 1.8); drop(x, y, i % 2 ? M.body : M.lit, Math.cos(q) * s, Math.sin(q) * s, 60); }
      if (el === 'poison' && Math.random() < 0.3) spawn({ type: 'puff', x, y, z: 2, vz: 8, drag: 1, life: rand(0.8, 1.2), size: 3, size1: 9, ramp: ['#86a030', '#56701c', '#2c3c10'], alpha: 0.3, v: randi(0, 3), rot: rand(TAU) });
    } else if (K.rock) { groundSlam(x, y, 0.65, { boom: false }); camera.shake(1.5); if (Math.random() < 0.4) sfx('thud', 0.45); }
    else if (K.bomb) { fireBlast(x, y, 0.7, { flash: false }); camera.shake(2); if (Math.random() < 0.5) sfx('explode', 0.45); }
    else if (this.rn.fx === 'star') { this.spots.push({ x, y, t: 0, life: 0.4, kind: 'flare' }); nova(x, y, 0.75, 'holy', 'holy', { dur: 0.16, tail: 0.16 }); for (let i = 0; i < fxN(5); i++) mote(x, y, rand(2, 8), [M.hot, M.lit, M.body], 40, 0.7); }
  }
  telegraph(ctx) { // the zone in the class's colour: a faint wash, a brushed uneven rim, a ring closing to the first landing
    const rn = this.rn, t = this.t, R = rn.r, col = this.col, rc = this.rc, sd = this.sd, [cx, cy] = P(rn.x, rn.y);
    const k = Math.min(1, t / 0.1) * clamp((this.tEnd() + 0.45 - t) / 0.45, 0, 1) * (t < this.land0 ? 1 : 0.6 + 0.4 * Math.max(0, 1 - (t - this.land0) / 0.3));
    if (k <= 0.01) return;
    const wob = (f) => 1 + 0.035 * noise2(Math.cos(f) * 1.7 + sd, Math.sin(f) * 1.7 + t * 0.4);
    onRoom(ctx, rn.x, rn.y, R + 0.4, () => {
      ctx.globalCompositeOperation = 'source-over'; floorGlow(ctx, cx, cy, R * R2PX, '#000000', 0.16 * k); // a dark bed so the colour reads on bright floors
      ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, cx, cy, R * R2PX * 1.05, deep(col, 0.5), 0.36 * k);
      const N = this.K.whole ? 0 : 13, rot = sd + t * 0.25;
      const ell = (rr, dy = 0, a0 = 0, a1 = TAU) => { ctx.beginPath(); ctx.ellipse(cx, cy + dy, rr * R2PX, rr * R2PX * ISO, 0, a0, a1); };
      if (this.K.whole) { // a closed iso ellipse on the impact area at the hitbox radius (the room's floor clips it), a faint fill, a dark line under the rim
        const Rp = R * R2PX, prog = clamp(rn.spawned / Math.max(1, rn.n), 0, 1);
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = col; ctx.globalAlpha = 0.06 * k; ell(R); ctx.fill();
        ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 4; ell(R, 1); ctx.stroke();
        ctx.strokeStyle = col; ctx.globalAlpha = 0.8 * k; ctx.lineWidth = 2; ell(R); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = mixHex(col, '#fff4d8', 0.5); ctx.globalAlpha = 0.4 * k * fxK(); ctx.lineWidth = 1; ell(R, -0.5, 0.25, Math.PI - 0.25); ctx.stroke(); // its near edge catching the light
        const NT = clamp(Math.round(R * 6), 12, 26), tl = (4 + 14 * (1 - prog)) * (t < this.land0 ? 0.6 + 0.4 * clamp(t / this.land0, 0, 1) : 1); // inward ticks, shrinking as the spears come down
        ctx.lineCap = 'round';
        for (let i = 0; i < NT; i++) {
          const f = (i / NT) * TAU + sd, c = Math.cos(f), sn = Math.sin(f), x0 = cx + c * Rp, y0 = cy + sn * Rp * ISO, x1 = cx + c * (Rp - tl), y1 = cy + sn * (Rp - tl) * ISO;
          ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(x0, y0 + 1); ctx.lineTo(x1, y1 + 1); ctx.stroke();
          ctx.strokeStyle = col; ctx.globalAlpha = 0.9 * k; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo((x0 + x1) / 2, (y0 + y1) / 2); ctx.stroke();
          ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, (y0 + y1) / 2); ctx.lineTo(x1, y1); ctx.stroke(); // tapering to its point
        }
      }
      for (let j = 0; j < N; j++) { // brush strokes round the rim: their own length, width and wobble
        const a0 = rot + (j / N) * TAU + 0.2 * noise2(j * 2.1, sd), span = (TAU / N) * (0.35 + 0.5 * (0.5 + 0.5 * noise2(j * 1.3, sd))), w = 1 + ((j * 7 + Math.floor(sd)) % 3 === 0);
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#000000'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = w + 2; ringPath(ctx, cx, cy + 1, R, rc, a0, a0 + span, wob); ctx.stroke();
        ctx.strokeStyle = col; ctx.globalAlpha = 0.75 * k; ctx.lineWidth = w; ringPath(ctx, cx, cy, R, rc, a0, a0 + span, wob); ctx.stroke();
        ctx.lineWidth = w + 1; ringPath(ctx, cx, cy, R, rc, a0 + span * 0.25, a0 + span * 0.75, wob); ctx.stroke(); // its thick middle
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 * k * fxK(); ctx.lineWidth = 1; ringPath(ctx, cx, cy - 0.5, R, rc, a0 + span * 0.15, a0 + span * 0.85, wob); ctx.stroke();
      }
      const L0 = this.land0, u = clamp(t / L0, 0, 1);
      if (t < L0 + 0.1) { // the closing ring: in from the rim, brighter as it tightens, gone as the first piece lands
        const rr = R * (1 - 0.9 * easeIn(u)), a = (0.3 + 0.6 * u) * (t < L0 ? 1 : 1 - (t - L0) / 0.1) * k;
        const W = this.K.whole, rp = () => W ? ell(rr) : ringPath(ctx, cx, cy, rr, rc, 0, TAU, wob);
        if (W) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = col; ctx.globalAlpha = 0.12 * (t < L0 ? 1 : 1 - (t - L0) / 0.1) * k; ell(rr); ctx.fill(); } // a faint disc closing in with it
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(col, 0.25); ctx.globalAlpha = (W ? 0.25 : 0.5) * a * fxK(); ctx.lineWidth = 3; rp(); ctx.stroke();
        ctx.strokeStyle = col; ctx.globalAlpha = (W ? 0.45 : 0.8) * a; ctx.lineWidth = 1; rp(); ctx.stroke(); // (a volley's: a thin line on the closing fill, the rim stays the main shape)
      } else if (t < L0 + 0.3) { const p = 1 - (t - L0) / 0.3; floorGlow(ctx, cx, cy, R * R2PX * 0.8, deep(col, 0.35), 0.35 * p * k); } // the landing pulse
    });
    done(ctx);
  }
  floor(ctx) { ctx.save(); noWalls(ctx, this.rn.x, this.rn.y, this.rn.r + 0.6); this.floor0(ctx); ctx.restore(); }
  floor0(ctx) { // the telegraph, shadows of what is falling, cracks, splat pools, landing flares, pieces stuck in the floor
    this.telegraph(ctx);
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000000';
    const shadow = (f) => { const [x, y] = P(f.x, f.y), k = clamp(1 - f.z / 300, 0, 1), s = 2 + k * (this.K.rock ? 6 : this.K.glob ? this.K.glob : this.K.heavy ? 4 : 3); ctx.globalAlpha = 0.12 + 0.3 * k; ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.5, 0, 0, TAU); ctx.fill(); };
    for (const f of this.seen) shadow(f);
    for (const d of this.decoys) if (d.on) shadow(d);
    const M = this.M;
    for (const s of this.spots) {
      const [x, y] = P(s.x, s.y), k = s.t / s.life, f = 1 - k;
      if (s.kind === 'pool') {
        const R = s.s * easeOut(Math.min(1, s.t / 0.12));
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.6 * f; ctx.fillStyle = M.deep; ctx.beginPath(); ctx.ellipse(x, y, R, R * 0.5, 0, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * f; ctx.fillStyle = M.lit; ctx.fillRect(Math.round(x - R * 0.4), Math.round(y - R * 0.2), 2, 1);
      } else if (s.kind === 'flare') {
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, 16, deep(M.body, 0.3), 0.6 * f);
        ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.8 * f; ctx.lineWidth = 1; const R = 4 + 14 * easeOut(k); ctx.beginPath(); ctx.ellipse(x, y, R, R * ISO, 0, 0, TAU); ctx.stroke();
      } else if (s.kind === 'flash') { // a spear's landing: two frames of steel light at the point
        ctx.globalCompositeOperation = 'lighter'; floorGlow(ctx, x, y, 14, '#c8d8f0', 0.7); star(ctx, x, y - 3, 11, '#f4f8ff', 0.9, 0.3); ctx.globalCompositeOperation = 'source-over';
      } else if (s.kind === 'crack') { // a heavy spear's crack: dark jagged rays from the hole, opening fast, a lit lip under each
        const op = easeOut(Math.min(1, s.t / 0.08)), fa = Math.min(1, (s.life - s.t) / 0.5);
        ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let i = 0; i < s.n; i++) {
          const q = s.q + (i / s.n) * TAU + Math.sin(i * 2.3) * 0.4, L = (11 + 5 * Math.sin(i * 3.7 + s.q)) * s.s * op;
          const p1 = [x + Math.cos(q) * L * 0.5 + Math.sin(i * 5.1) * 1.5, y + Math.sin(q) * L * 0.5 * ISO], p2 = [x + Math.cos(q + 0.3) * L, y + Math.sin(q + 0.3) * L * ISO];
          ctx.strokeStyle = tone(1.3); ctx.globalAlpha = 0.35 * fa; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(p1[0], p1[1] + 1); ctx.lineTo(p2[0], p2[1] + 1); ctx.stroke();
          ctx.strokeStyle = '#050302'; ctx.globalAlpha = 0.9 * fa; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
          ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
        }
      }
    }
    for (const s of this.stuck) this.stick(ctx, s);
    done(ctx);
  }
  stick(ctx, s) {
    const [x, y] = P(s.x, s.y), f = Math.min(1, (s.life - s.t) / (s.L ? 0.4 : 0.25)), M = this.M;
    if (s.kind === 'light') { // a spear of light standing a moment, breaking into motes
      ctx.globalCompositeOperation = 'lighter'; const h = 26 * f;
      ctx.globalAlpha = 0.6 * f * fxK(); ctx.drawImage(shaftSprite(deep(M.lit, 0.2)), x - 3, y - h, 6, h);
      ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.8 * f; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + s.tilt * 3, y - h); ctx.lineTo(x, y); ctx.stroke();
      return;
    }
    if (s.L) { // an arrow or spear in the floor, leaning back the way it came, quivering a moment
      const q = s.t < 0.3 ? Math.sin(s.t * 70) * 1.6 * (1 - s.t / 0.3) : 0, lx = s.tl != null ? s.tl : this.lean + s.tw, Lv = s.L * 0.72;
      const n = Math.hypot(lx, 1), dx = lx / n, dy = 1 / n, tx = x - dx * Lv + q, ty = y - dy * Lv, heavy = s.heavy || this.K.heavy;
      ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round';
      ctx.fillStyle = '#000000'; ctx.globalAlpha = 0.4 * f; ctx.beginPath(); ctx.ellipse(x - dx * 4, y + 0.5, heavy ? 5 : 3.5, heavy ? 1.8 : 1.3, 0, 0, TAU); ctx.fill(); // its shadow and the hole
      ctx.globalAlpha = 0.8 * f; ctx.beginPath(); ctx.ellipse(x, y, heavy ? 2 : 1.4, heavy ? 1 : 0.7, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = f; ctx.strokeStyle = '#120a04'; ctx.lineWidth = heavy ? 4.4 : 2.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = heavy ? '#a08c6a' : '#8e6c44'; ctx.lineWidth = heavy ? 3 : 1.1; ctx.stroke();
      ctx.strokeStyle = heavy ? '#d8c8a8' : '#b89468'; ctx.globalAlpha = 0.6 * f; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 0.6, y - 2); ctx.lineTo(tx - 0.6, ty + 1); ctx.stroke(); // the lit side
      ctx.globalAlpha = f;
      if (heavy) { ctx.fillStyle = '#3a3026'; ctx.fillRect(Math.round(tx - 1.5), Math.round(ty - 1.5), 3, 3); ctx.fillStyle = '#8a929c'; ctx.fillRect(Math.round(tx - 1), Math.round(ty - 1), 1, 1); }
      else { ctx.strokeStyle = '#d8d0c0'; ctx.lineWidth = 1.2; for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(tx + dx * 3, ty + dy * 3); ctx.lineTo(tx - dx + dy * sg * 2.4, ty - dy - dx * sg * 2.4); ctx.stroke(); } }
      if (s.t < 0.07) { ctx.globalCompositeOperation = 'lighter'; star(ctx, x, y - 1, heavy ? 8 : 6, '#fff8e8', 0.75 * (1 - s.t / 0.07)); }
      ctx.globalAlpha = 1;
      return;
    }
    const L = s.kind === 'javelin' ? 20 : s.kind === 'axe' ? 11 : 13, tx = x + s.tilt * L, ty = y - L;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = f; ctx.lineCap = 'round';
    ctx.fillStyle = '#000000'; ctx.globalAlpha = 0.35 * f; ctx.beginPath(); ctx.ellipse(x + 1, y, 3.5, 1.4, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = f;
    ctx.strokeStyle = '#140c06'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 1.2; ctx.stroke();
    if (s.kind === 'axe') { ctx.fillStyle = '#8a929c'; ctx.strokeStyle = '#14181c'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 1, y - 2); ctx.lineTo(x - 6, y + 1); ctx.lineTo(x - 5, y - 5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (s.t < 0.08) { ctx.globalCompositeOperation = 'lighter'; star(ctx, x, y - 1, 6, '#fff8e8', 0.8 * (1 - s.t / 0.08)); }
    ctx.globalAlpha = 1;
  }
  draw(ctx) { // the looks-only pieces in flight
    const K = this.K;
    if (!K.own) return;
    const n = Math.hypot(this.lean, 1), dx = this.lean / n, dy = 1 / n;
    for (const d of this.decoys) if (d.on) fallingShaft(ctx, isoX(d.x, d.y) - this.lean * d.z, isoY(d.x, d.y) - d.z, dx, dy, K.heavy ? 34 : K.L, K, Math.min(1, (this.t - d.t0) * 12), !!K.heavy);
    done(ctx);
  }
}
function rainStart(rn) { const K = rainKind(rn); if (K && !rn._g) rn._g = dual(new RainFx(rn, K)); return false; }
function rainDraw(ctx, rn, f, x, y) {
  const K = rainKind(rn);
  if (!K) return false;
  if (!rn._g) rn._g = dual(new RainFx(rn, K));
  rn._g.seen.add(f);
  if (K.own) { // arrows and javelins: drawn here at the volley's slant (landing where the game's piece lands)
    const g = rn._g, n = Math.hypot(g.lean, 1);
    fallingShaft(ctx, isoX(f.x, f.y) - g.lean * f.z, isoY(f.x, f.y) - f.z, g.lean / n, 1 / n, K.L, K, 1, !!K.heavy);
    done(ctx); return true;
  }
  const sx = isoX(x, y), sy = isoY(x, y) - f.z, M = rn._g.M;
  if (K.len) { // the streak behind it: a pale motion line over a dark one (light pieces: a deep band of their light)
    if (K.keep || K.glob || K.bomb) { ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = K.glob ? M.lit : '#f0e8d8'; ctx.globalAlpha = 0.3; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx, sy - 4); ctx.lineTo(sx - 2, sy - 4 - K.len); ctx.stroke(); }
    else { ctx.globalCompositeOperation = 'lighter'; streak(ctx, sx - 1, sy - K.len * 0.5, K.len, 2.2, deep(rn.el === 'shadow' ? SHADOW.rim : M.lit, 0.3), 0.6, Math.PI / 2 + 0.04); }
  }
  if (K.keep) { done(ctx); return false; } // the projectile's own shape draws the piece
  ctx.lineCap = 'round';
  if (rn.fx === 'star') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, sx, sy, 14, deep(M.body, 0.3), 0.6); star(ctx, sx, sy, 15, M.lit, 0.9, f.z * 0.04); star(ctx, sx, sy, 9, M.lit, 0.6, f.z * 0.04 + Math.PI / 4); hot(ctx, sx, sy, 2.5, M.hot, 0.85); }
  else if (rn.fx === 'spear') { // a spear of light, point first
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = deep(M.lit, 0.25); ctx.globalAlpha = 0.6; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(sx - 1, sy - 30); ctx.lineTo(sx, sy); ctx.stroke();
    ctx.strokeStyle = M.lit; ctx.globalAlpha = 0.95; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = M.hot; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(sx, sy + 3); ctx.lineTo(sx - 2.5, sy - 4); ctx.lineTo(sx, sy - 8); ctx.lineTo(sx + 2.5, sy - 4); ctx.closePath(); ctx.fill();
  } else if (K.glob) { // a glossy glob, its tail drawn out upward
    const s = K.glob;
    ctx.globalCompositeOperation = 'source-over'; ctx.beginPath(); ctx.moveTo(sx, sy - s * 3.4); ctx.bezierCurveTo(sx + s * 0.35, sy - s * 1.6, sx + s, sy - s * 0.9, sx + s, sy); ctx.arc(sx, sy, s, 0, Math.PI); ctx.bezierCurveTo(sx - s, sy - s * 0.9, sx - s * 0.35, sy - s * 1.6, sx, sy - s * 3.4); ctx.closePath();
    ctx.globalAlpha = 0.95; ctx.fillStyle = M.body; ctx.fill(); ctx.strokeStyle = M.ink; ctx.lineWidth = 1; ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = M.hot; ctx.globalAlpha = 0.85; ctx.fillRect(Math.round(sx - s * 0.45), Math.round(sy - s * 0.4), Math.max(1, Math.round(s * 0.4)), Math.max(1, Math.round(s * 0.4)));
  } else if (K.rock || K.met) { // a tumbling rock (a shadow meteor: black with a cold rim; a light one: a star head)
    if (K.met && rn.el !== 'shadow') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, sx, sy, 12, deep(M.lit, 0.3), 0.7); star(ctx, sx, sy, 11, M.lit, 0.8, f.z * 0.03); hot(ctx, sx, sy, 3, M.hot, 0.9); done(ctx); return true; }
    const s = K.met ? 6 : 6.5, rot = f.z * 0.05 + (f.ox || 0) * 7, col = K.met ? ['#06080a', '#10181a', '#1a2426'] : rocks();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.beginPath();
    for (let i = 0; i < 6; i++) { const q = rot + (i / 6) * TAU, d = s * (0.78 + 0.22 * Math.sin(i * 2.7 + 1)); ctx[i ? 'lineTo' : 'moveTo'](sx + Math.cos(q) * d, sy + Math.sin(q) * d * 0.85); }
    ctx.closePath(); ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = '#0a0705'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = col[2]; ctx.beginPath(); ctx.ellipse(sx - s * 0.2, sy - s * 0.3, s * 0.55, s * 0.4, rot, 0, TAU); ctx.fill();
    if (K.met) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = SHADOW.rim; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(sx, sy, s + 0.5, Math.PI * 1.05, Math.PI * 1.7); ctx.stroke(); glow(ctx, sx, sy, 10, MAT.shadow.deep, 0.6); }
  } else if (K.bomb) { // an iron bomb, fins up, its fuse spitting
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#1a1c20'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx - 3.5, sy - 7); ctx.lineTo(sx - 5, sy - 12); ctx.lineTo(sx, sy - 9); ctx.lineTo(sx + 5, sy - 12); ctx.lineTo(sx + 3.5, sy - 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(sx, sy - 2, 4.5, 6, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a606a'; ctx.fillRect(Math.round(sx - 3), Math.round(sy - 5), 2, 3);
    ctx.globalCompositeOperation = 'lighter'; hot(ctx, sx + 1, sy - 13, 2.5, '#ffb040', 0.9);
  }
  done(ctx);
  return true;
}
function rainImpact(el) { // a light or shadow meteor's landing (the fire file draws fire meteors)
  return (x, y, r, e, fx, o) => {
    if (fx !== 'meteor') return false;
    if (el === 'shadow') { dual(new VoidBurst(x, y, r * 0.9)); boom(r * 0.6, o, 'shadow'); }
    else { nova(x, y, r, 'electric', 'light', { dur: 0.22, tail: 0.15 }); for (let i = 0; i < fxN(8); i++) { const q = rand(TAU), s = rand(2, 4.5); spawn({ type: 'spark', x, y, z: 6, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(40, 120), g: 380, drag: 1, life: rand(0.18, 0.3), size: 1.1, ramp: [MAT.light.lit, MAT.light.body], add: true, hot: '#ffffff', hotV: 200 }); } light(x, y, 4, 1.4, 20, MAT.light.lit); boom(r * 0.6, o, 'light'); }
    return true;
  };
}

// ================================================================ strikes from above
class Drop { // a spectral blade falling point-first (spirit), or a saw blade from the sky (blade), or a thorn of blood from below
  constructor(x, y, kind, el) {
    Object.assign(this, { x, y, kind, el, t: 0, add: false, M: kind === 'spirit' ? (el === 'arcane' ? GHOST : mat(el)) : mat(el), fall: kind === 'blood' ? 0 : 0.09, hit: false, rot: rand(TAU) });
    this.end = this.fall + (kind === 'blood' ? 0.36 : 0.3);
  }
  update(dt) {
    this.t += dt;
    if (!this.hit && this.t >= this.fall) { this.hit = true; this.land(); }
    return this.t < this.end;
  }
  land() {
    const { x, y, M } = this;
    if (this.kind === 'spirit') {
      nova(x, y, 0.95, this.el === 'shadow' ? 'shadow' : 'arcane', this.el === 'shadow' ? 'shadow' : 'arcane', { dur: 0.16, tail: 0.14, M: this.el === 'shadow' ? MAT.shadow : M });
      for (let i = 0; i < fxN(5); i++) mote(x + rand(-0.2, 0.2), y + rand(-0.2, 0.2), rand(4, 20), [M.hot, M.lit, M.body], 30, 0.6);
      if (this.el === 'shadow') for (let i = 0; i < fxN(3); i++) spawn({ type: 'puff', x, y, z: rand(4, 14), vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), vz: rand(10, 20), drag: 2, life: rand(0.5, 0.8), size: 4, size1: 10, ramp: [M.deep, SHADOW.ink], alpha: 0.42, v: randi(0, 3), rot: rand(TAU) });
      sfx(this.el === 'shadow' ? 'shadow' : 'arcane', 0.5);
    } else if (this.kind === 'blade') {
      for (let i = 0; i < fxN(8); i++) { const q = rand(TAU), s = rand(2, 5); spawn({ type: 'spark', x, y, z: 14, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(20, 110), g: 380, drag: 1, life: rand(0.15, 0.28), size: 1, ramp: ['#fff2c0', '#ffb040', '#a04010'], add: true, hot: '#ffffff', hotV: 200 }); }
      dustPuff(x, y, 1, 0, 0, 0.3); sfx('hit', 0.5);
    } else {
      for (let i = 0; i < fxN(6); i++) { const q = rand(TAU), s = rand(0.6, 2); spawn({ type: 'blood', x, y, z: rand(10, 30), vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: rand(40, 120), g: 300, life: 1, size: rand(1.4, 2.2), color: '#8a0010' }); }
      nova(x, y, 0.7, 'splash', 'blood', { dur: 0.14, tail: 0.12 }); sfx('blood', 0.5);
    }
  }
  floor(ctx) {}
  draw(ctx) {
    const [px, py] = P(this.x, this.y), M = this.M, t = this.t;
    if (this.kind === 'blood') { // the thorn of blood out of the floor, and two smaller beside it
      const e = t < 0.06 ? easeOut(t / 0.06) * 1.12 : t < 0.18 ? 1 : 1 - (t - 0.18) / 0.18, S = shardPaths();
      shard(S, px, py, 34 * e, 4, 2, 0); shard(S, px - 6, py + 2, 18 * e, 2.6, -4, 0); shard(S, px + 6, py + 1, 22 * e, 2.8, 4, 0);
      fillShards(ctx, S, Math.min(1, e * 1.5), SHARD.blood);
      return;
    }
    const k = Math.min(1, t / this.fall), z = 190 * (1 - easeIn(k)), a = this.hit ? Math.max(0, 1 - (t - this.fall) / (this.end - this.fall)) : 1;
    if (this.kind === 'spirit') { // a ghostly blade, point down: an ink body with a cold rim (or a body of light)
      const tipY = py - z, L = 30, top = tipY - L, dark = this.el === 'shadow', sink = this.hit ? Math.min(8, (t - this.fall) * 60) : 0;
      if (!this.hit) { ctx.globalCompositeOperation = 'lighter'; streak(ctx, px, top - 30, 70, 3, deep(M.lit, 0.35), 0.5, Math.PI / 2); }
      ctx.save(); if (this.hit) { ctx.beginPath(); ctx.rect(px - 20, top - 20, 40, py - top + 20); ctx.clip(); }
      const yy = tipY + sink;
      ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(px - 3, yy - L * 0.25); ctx.lineTo(px - 2.4, yy - L); ctx.lineTo(px + 2.4, yy - L); ctx.lineTo(px + 3, yy - L * 0.25); ctx.closePath();
      ctx.globalCompositeOperation = dark ? 'source-over' : 'lighter'; ctx.globalAlpha = (dark ? 0.85 : 0.55) * a; ctx.fillStyle = dark ? SHADOW.ink : deep(M.lit, 0.3); ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = M.lit; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 7, yy - L); ctx.lineTo(px + 7, yy - L); ctx.lineWidth = 2; ctx.stroke(); // the guard
      ctx.beginPath(); ctx.moveTo(px, yy - L); ctx.lineTo(px, yy - L - 8); ctx.lineWidth = 1.5; ctx.stroke(); // the grip
      ctx.restore();
    } else { // a saw blade dropping out of the sky, spinning
      const x = px + (1 - k) * 40, y = py - z * 0.9 - 8, r = 13, sp = this.rot + t * 40;
      if (!this.hit) {
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#e8eef4'; ctx.globalAlpha = 0.3; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 8, y - 16); ctx.lineTo(x + 40, y - 120); ctx.stroke();
        ctx.beginPath(); for (let i = 0; i < 20; i++) { const q = sp + (i / 20) * TAU, d = i % 2 ? r * 1.25 : r; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, y + Math.sin(q) * d * 0.5); } ctx.closePath();
        ctx.globalAlpha = 1; ctx.fillStyle = '#8a929c'; ctx.fill(); ctx.strokeStyle = '#101418'; ctx.stroke();
        ctx.fillStyle = '#c8d0d8'; ctx.beginPath(); ctx.ellipse(x, y, r * 0.75, r * 0.37, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#2a3038'; ctx.beginPath(); ctx.ellipse(x, y, r * 0.25, r * 0.13, 0, 0, TAU); ctx.fill();
      } else { // the cut: an X of steel light where it went through
        const u = (t - this.fall) / (this.end - this.fall), L = 22 + 10 * u;
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#0a0e14'; ctx.lineCap = 'round';
        for (const r0 of [-0.7, 0.7]) { ctx.globalAlpha = 0.5 * (1 - u); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(px - Math.cos(r0) * L, py - 16 - Math.sin(r0) * L + 1.5); ctx.lineTo(px + Math.cos(r0) * L, py - 16 + Math.sin(r0) * L + 1.5); ctx.stroke(); }
        ctx.globalCompositeOperation = 'lighter';
        for (const r0 of [-0.7, 0.7]) { streak(ctx, px, py - 16, L * 2, 3, '#8aa8d0', 0.7 * (1 - u), r0); streak(ctx, px, py - 16, L * 1.6, 1.4, '#eef4ff', 0.9 * (1 - u), r0); }
        star(ctx, px, py - 16, 12, '#f0f6ff', 0.75 * (1 - u));
      }
    }
    done(ctx);
  }
}
const STRIKES = { spirit: 'spirit', blade: 'blade', blood: 'blood' };
function strikeHook(x, y, E, p, i, fx) {
  const kind = STRIKES[fx];
  if (!kind) return false;
  dual(new Drop(x, y, kind, elKey(E)));
  camera.shake(2);
  return true;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
function cast(p, name, tx, ty) {
  const sk = (CLASS_SKILLS[p.classId] || []).find((s) => s.name === name);
  if (!sk) throw new Error('no skill ' + name + ' for ' + p.classId);
  G.char.skills[sk.id] = Math.max(10, G.char.skills[sk.id] || 0);
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null; p.aim = [tx, ty];
  return p.tryUseSkill(sk, tx, ty, null);
}
const mid = (foes) => [foes.reduce((a, f) => a + f.x, 0) / foes.length, foes.reduce((a, f) => a + f.y, 0) / foes.length];

export const DEFS = {
  fx: {
    ground_nova: {
      name: 'Element-true Novas', cat: 'nova', cls: 'paladin', biome: 'cathedral', at: [5, 14, 26], focus: [1, -0.2],
      desc: 'Fronts in their material that reach the hitbox radius with the damage and end at walls (rays per angle): a gold ring of light over a dark groove with cross-glints riding it; sonic pressure arcs that bend the floor; a dust wave with chips; ghostly wisps; gusts; spikes erupting as it passes; crackle; ink; a liquid lip.',
      uses: 'Purifying Nova, Condemn, Nirvana Flash (holy); Sonic Boom, Shout of Valor, Draconic/Sovereign Roar, Drum Roll, Rhapsody Nova, Resonating Bellstrike (sonic); Bulwark Nova and monsters\' slams (dust); Totemic Recall, Spirit Chains (wisps); Gust, Skyward Sweep (wind); Spike Mutation; Storm of Barbs; generic novas by element.',
      demo(w, p) { cast(p, 'Purifying Nova', p.x + 2, p.y); },
    },
    ground_pillar: {
      name: 'Pillar of Light', cat: 'nova', cls: 'paladin', biome: 'void', at: [2, 6, 22], focus: [3, -1.4],
      desc: 'A thin ray feels its way down for 3 frames, then the shaft slams and holds ~0.3 s: a 28-40 px deep-gold body over a dark bed, a lit heart and a 4 px hot core, light pouring down it; the floor floods gold to the blast radius (clipped) with rays and a ring, sparks skate out, motes rise; then the foot lifts and it thins away.',
      uses: 'Heaven\'s Fury, Solar Hammer, Ancestral Wrath, Radiant Bell, Heavenly Palm; holy eruptions and holy blasts.',
      demo(w, p, foes) { const [x, y] = mid(foes); pillar(x, y, 2, 'holy'); },
    },
    ground_fissure: {
      name: 'Opening Fissure', cat: 'fissure', cls: 'barbarian', biome: 'catacombs', at: [8, 20, 60], focus: [3, -0.4],
      desc: 'One effect gathers the fissure\'s steps: a near-black seam 3-5 px wide zig-zagging open with a lit near lip, tilted slabs of the floor\'s own stone (3/4 of its value, sampled from the floor tiles) with dark side faces and lit far edges, dust plumes and pebbles along the line; a front that meets a wall bursts against it (ice shatters); crystals only on floor the camera sees.',
      uses: 'Fissure, Worldsplitter, Ghost Stampede (earth); Shockwave Riff, Crescendo Wave (sonic); Purifying Wave, Wave of Light (holy); Buzzsaw, Razor Ring Fissure (blades); Glacial Advance (ice); Ooze Wave (goo); monsters\' and raid bosses\' fissures.',
      demo(w, p, foes) { cast(p, 'Fissure', foes[0].x, foes[0].y); },
    },
    ground_rain: {
      name: 'Volley from the Sky', cat: 'rain', cls: 'ranger', biome: 'cathedral', at: [14, 34, 70], focus: [3, -0.6],
      desc: 'The zone is telegraphed in the class\'s colour (brushed uneven rim strokes, a ring closing to the first landing); arrow and spear volleys are thickened with looks-only pieces falling at a steep slant with streaks, each sticking for ~1.5 s (quivering, a hole, a dust puff; heavy spears crack the floor); globs splat into glossy pools, stars and light spears flare, rocks break the floor, bombs blow, meteors land in their material.',
      uses: 'Rain of Arrows, Arrow Storm, Spear Rain, Sovereign Spearstorm, Axe Rain, Solar Lancestorm, Apocalypse of Light, Acid Rain, Rain of Rot, Primeval Downpour, Avalanche, Saturation Bombing, Falling Stars, Moonfall Cataclysm.',
      demo(w, p, foes) { cast(p, 'Rain of Arrows', foes[1].x, foes[1].y); },
    },
    ground_zone: {
      name: 'Zones by Material', cat: 'zone', cls: 'slime_lord', biome: 'crystal', at: [20, 60, 120], focus: [3, -0.4],
      desc: 'Quiet enough to stand in: a gel pool (a noise-lobed outline kept clear of walls, translucent and darker at its heart, a lighter meniscus, drifting glints, bubbles swelling and popping, drips beading at the edge, motes rising), a gold circle with turning crosses and motes, a crackle field, a caltrop field glinting, a spotlight cone, a gale spiral, defiled ink ground, a shield dome, a quake.',
      uses: 'Slime Pool, Primordial Flood (jelly); Shield Generator (dome); Eye of the Hurricane (crackle); Caltrops (Ranger); Spotlight; Gale Vortex; Defile; Earthquake; holy zones.',
      demo(w, p, foes) { cast(p, 'Slime Pool', foes[0].x, foes[0].y); },
    },
    ground_quake: {
      name: 'Quake Zone', cat: 'zone', cls: 'barbarian', biome: 'catacombs', at: [12, 20, 70], focus: [3, -0.4],
      desc: 'The floor splits along radial branching cracks opening out from the centre, their seams glowing hot ember for ~0.4 s with a lit lip on the far side; a dark shock ring races out under the pack, 4-6 chunks of floor arc 20-30 px up out of the cracks and fall back with shadows, a two-tone dust ring is flung out; then the ground heaves every 0.7 s (a dark trough behind a lit crest, each pulse re-lighting the seams and throwing a chunk), dust churns along the edge where loose rubble jitters.',
      uses: 'Earthquake (Barbarian).',
      demo(w, p, foes) { p.rage = 100; cast(p, 'Earthquake', foes[0].x, foes[0].y); },
    },
    ground_cyclone: {
      name: 'Wind Funnel', cat: 'zone', cls: 'boomerang_knight', biome: 'catacombs', at: [12, 40, 90], focus: [2.6, -0.8],
      desc: 'A leaning funnel: broken streak arcs with ragged radii narrowing to the foot (the far half dim, the near half bright, tapered heads), a sway travelling up it, a column of churned dust for volume and a dust skirt at its base; a dark core of churned dirt at its foot and a ring of debris whirled round it; razor skills carry four steel crescents orbiting at their own heights with trails, edges and glints in the class accent (the Boomerang Knight teal); variants carry blades, lightning, frost, spirits, a locust swarm or wheeling crows.',
      uses: 'Razor Tornado, Updraft Cyclone, Spinning Crane Kick, Sweeping Gale, Cataclysmic Typhoon (frost), Ghostly Gale (spirits), Spear Vortex (blades), Tempest Cyclone (lightning), Locust Swarm, Murder of Crows.',
      demo(w, p, foes) { cast(p, 'Razor Tornado', foes[0].x, foes[0].y); },
    },
  },
  skill: {
    'ranger:Falling Stars': { blast: rainImpact('light') },
    'carrion_witch:Moonfall Cataclysm': { blast: rainImpact('shadow') },
  },
  hooks: { nova: [novaHook], area: [areaHook], erupt: [eruptHook], rainStart: [rainStart], rainDraw: [rainDraw], strike: [strikeHook], blast: [blastHook] },
};
