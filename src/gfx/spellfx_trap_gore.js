// Corpse blasts (phase 2b, docs/SPELL_FX.md "Every ability"): the corpse swells first (its own sprite bloating, lit from
// inside through glowing cracks or sprouting pustules), then bursts. Gore: a blood-fire ball, bone splinters and real bone
// gibs, a mist of blood, a ring of spatter out to the damage radius. Plague: a sickly cloud rolling out to the radius and
// lingering with a slow toxic rim, bile droplets, flies and rising spores. Used by spellfx_trap.js.
import { G } from '../state.js';
import { spawn, addDecal, gibs } from './vfx.js';
import { pixelSprite } from './pixelart.js';
import { enemyImage } from '../core/enemyart.js';
import {
  glow, hot, ring, floorGlow, onFloor, puffSprite, addFx, light, fxN, easeOut3, easeIn, clamp, rand, randi, TAU, isoX, isoY, ISO, R2PX, noise1, curl,
} from './fxkit.js';
import { fireBlast } from './spellfx_fire.js';

const PI = Math.PI;
const GORE = ['#ffffff', '#ffe2a8', '#ffa850', '#f0602a', '#c02a14', '#7a0c0a', '#2e2420']; // a blood-fire ball
const BLOODBALL = ['#ffffff', '#ffc0c0', '#ff6070', '#e0203a', '#a00c1c', '#5a0010', '#2a1a1c'];
const BONE = ['#fffaf0', '#ecdfc4', '#c8ac84', '#7a5c3c'];
const MIST = ['#6a0c0a', '#4a0808', '#300606', '#1e0404'];
const PLAGUE = { ink: '#0a1004', dark: '#1e2c08', body: '#3e5a12', lit: '#a8e040', hot: '#eeffb0', bile: '#6a8a1a' };
const CLOUD = ['#2e4210', '#26360c', '#1e2a0a', '#141c06'];
const CLOUD_LIT = ['#8acc30', '#5a9a18', '#346a0e', '#1a3a06'];
const SPORE = ['#f0ffc0', '#b8f050', '#6aa820'];
const bloodOf = () => (G.world && G.world.biome && G.world.biome.blood) || '#8a0b08';

// ---------------------------------------------------------------- the corpse's own sprite (as render.js drawCorpse lays it)
function corpseLook(c) {
  let img = c._img;
  if (!img) { try { img = (c.art && enemyImage(c.art, c.swap, 'dark')) || pixelSprite(c.sprite, c.pal || {}, 6, { dark: true }); } catch (e) { img = null; } }
  if (!img || !img.width) return null;
  const px = ((c.px || 2.3) * (c.scale || 1)) / 6;
  const h = img._art ? c.artH * (c.scale || 1) : img.height * px, w = img._art ? (h * img.width) / img.height : img.width * px;
  return h > 0 && w > 0 ? { img, w, h, flip: c.flip } : null;
}
/** the body bloated by s (shaken by sh px); leaves the body's local frame on the context and returns its centre */
function bodyFrame(ctx, L, x, y, s, sh) {
  ctx.translate(x + sh, y - 4); ctx.scale(L.flip ? -1 : 1, 0.62); ctx.rotate((-PI / 2) * 0.92);
  const cx = -L.h * 0.55 + L.w / 2, cy = -L.w / 2 + L.h * 0.475;
  ctx.translate(cx, cy); ctx.scale(s, s * (1 + (s - 1) * 0.6)); ctx.translate(-cx, -cy);
  ctx.drawImage(L.img, -L.h * 0.55, -L.w / 2, L.w, L.h * 0.95);
  return [cx, cy];
}

// ---------------------------------------------------------------- the swell (both kinds), then the burst
class Swell {
  constructor(c, el, r, kind) {
    Object.assign(this, { x: c.x, y: c.y, r, el, kind, t: 0, add: false, L: corpseLook(c) });
    this.sw = kind === 'plague' ? 0.14 : 0.11;
    const n = kind === 'plague' ? 6 : 5;
    this.bits = Array.from({ length: n }, (_, i) => { // cracks (gore) or pustules (plague) across the body, local px
      const a = (i / n) * TAU + rand(-0.4, 0.4), d = rand(0.15, 0.4);
      return { a, d, len: rand(0.35, 0.6), s: rand(0.7, 1.2), k: rand(0, 0.35), j: rand(-0.6, 0.6) };
    });
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.sw);
    light(this.x, this.y, 0.8 + k * 1.4, 0.4 + k * 0.8, 10, this.kind === 'plague' ? '#9ae040' : '#ff7a30');
    if (this.t >= this.sw && !this.done) { this.done = true; (this.kind === 'plague' ? plagueBurst : goreBurst)(this.x, this.y, this.r, this.el); }
    return this.t < this.sw;
  }
  draw(ctx) {
    const k = Math.min(1, this.t / this.sw), e = easeIn(k), X = isoX(this.x, this.y), Y = isoY(this.x, this.y), pl = this.kind === 'plague';
    const sh = k > 0.4 ? rand(-1, 1) * k * 1.4 : 0, L = this.L;
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    let cx = 0, cy = 0, S = 14;
    if (L) { [cx, cy] = bodyFrame(ctx, L, X, Y, 1 + 0.32 * e, sh); S = Math.min(L.w, L.h) * 0.5; }
    else { ctx.translate(X + sh, Y - 5); ctx.scale(1 + 0.3 * e, 0.62 * (1 + 0.3 * e)); ctx.fillStyle = '#3a1c14'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 9, 0, 0, TAU); ctx.fill(); }
    // swellings of flesh pushing the skin out
    for (const b of this.bits) {
      const bx = cx + Math.cos(b.a) * b.d * S * 1.6, by = cy + Math.sin(b.a) * b.d * S, br = S * 0.34 * b.s * clamp((k - b.k) / 0.6, 0, 1);
      if (br < 0.5) continue;
      ctx.globalAlpha = 0.85; ctx.fillStyle = pl ? PLAGUE.dark : '#4a0c0a';
      ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill();
      ctx.fillStyle = pl ? PLAGUE.body : '#8a2418'; ctx.beginPath(); ctx.arc(bx - br * 0.25, by - br * 0.25, br * 0.62, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, cx, cy, S * (1.2 + e * 1.1), pl ? '#3a7a10' : '#c03a10', 0.35 + 0.45 * e); // lit from inside
    if (!pl) { // the heat splitting the skin: dark seams with a molten line in them
      ctx.lineCap = 'round';
      for (const pass of [0, 1]) {
        ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
        ctx.strokeStyle = pass ? (k > 0.7 ? '#ffe6a0' : '#ffa040') : '#1a0402'; ctx.lineWidth = pass ? 1.2 : 2.6; ctx.globalAlpha = pass ? 0.9 : 0.7;
        ctx.beginPath();
        for (const b of this.bits) {
          const l = S * 1.5 * b.len * clamp((k - b.k * 0.5) / 0.5, 0, 1);
          if (l < 1) continue;
          ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(b.a + b.j) * l * 0.5, cy + Math.sin(b.a + b.j) * l * 0.32); ctx.lineTo(cx + Math.cos(b.a) * l, cy + Math.sin(b.a) * l * 0.62);
        }
        ctx.stroke();
      }
    } else { // pustules ripening: a lit bead on each swelling
      for (const b of this.bits) {
        const bk = clamp((k - b.k) / 0.6, 0, 1);
        if (bk <= 0) continue;
        const bx = cx + Math.cos(b.a) * b.d * S * 1.6 - S * 0.06, by = cy + Math.sin(b.a) * b.d * S - S * 0.06;
        hot(ctx, bx, by, 2 + 2.2 * bk * b.s, bk > 0.8 ? PLAGUE.hot : PLAGUE.lit, 0.8);
      }
    }
    hot(ctx, cx, cy, S * 0.22 * e, pl ? '#d8ff80' : '#ffd890', 0.7 * e); // the heart about to go
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- gore: blood-fire, bone and spatter
function goreBurst(x, y, r, el) {
  const blood = el === 'blood', bl = bloodOf();
  fireBlast(x, y, r * 0.92, { pal: blood ? BLOODBALL : GORE, flash: false, smoke: false });
  addFx(new GoreRing(x, y, r, blood), 'ground');
  gibs(x, y, 12, 7, '#6a0c0a', '#e8dcc0', 1.5, ['bone', 'flesh'], { blood: bl });
  for (let i = 0; i < fxN(12); i++) { // bone splinters, flung to the edge of the blast
    const a = rand(TAU), s = r * rand(2.4, 3.4);
    spawn({ type: 'spark', x, y, z: rand(8, 18), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(50, 150), g: 360, drag: 1.2, life: rand(0.4, 0.6), size: rand(1.5, 2.2), len: 14, ramp: BONE, hot: '#fff4dc', hotV: 300, add: false });
  }
  for (let i = 0; i < fxN(7); i++) { // burning scraps
    const a = rand(TAU), s = r * rand(1.2, 2.4);
    spawn({ type: 'ember', x, y, z: rand(10, 20), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 110), g: 160, drag: 1.4, life: rand(0.5, 0.9), size: rand(1, 1.5), ramp: ['#ffe0a0', '#ff8030', '#c02a10', '#4a0804'], seed: rand(9), add: true });
  }
  for (let i = 0; i < fxN(4); i++) { // a little charnel smoke, late and low
    const a = rand(TAU), d = rand(0, 0.4) * r;
    spawn({ type: 'puff', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(14, 26), vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), vz: rand(10, 20), drag: 0.6, life: rand(1, 1.6), size: 5, size1: 11, ramp: ['#4a4038', '#3e3430', '#322a26', '#26201c'], alpha: 0.45, v: randi(0, 3), rot: rand(TAU), vr: rand(-0.4, 0.4) });
  }
  for (let i = 0; i < fxN(4); i++) { // a mist of blood, low and brief
    const a = rand(TAU), s = rand(0.6, 1.4) * r;
    spawn({ type: 'puff', x, y, z: rand(4, 12), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(2, 8), drag: 2, life: rand(0.5, 0.8), size: 5, size1: 12, ramp: MIST, alpha: 0.35, v: randi(0, 3), rot: rand(TAU), vr: rand(-1, 1) });
  }
  const w = G.world;
  if (w) {
    addDecal(x, y, bl, 1.1, 'pool');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rand(-0.3, 0.3), d = r * rand(0.45, 0.95), sx = x + Math.cos(a) * d, sy = y + Math.sin(a) * d;
      if (w.map.isFloor(sx, sy)) addDecal(sx, sy, bl, rand(0.3, 0.55), 'splat');
    }
  }
}
class GoreRing { // the spatter front: a ragged dark-red ring running out to the blast radius and soaking in
  constructor(x, y, r, blood) { Object.assign(this, { x, y, r, t: 0, add: false, dur: 0.7, blood, lobes: Array.from({ length: 22 }, () => rand(0.82, 1.08)), ph: rand(TAU) }); }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const k = this.t / this.dur, g = easeOut3(Math.min(1, this.t / 0.2)), X = isoX(this.x, this.y), Y = isoY(this.x, this.y), R = this.r * R2PX * g, a = (1 - k) * (1 - k);
    onFloor(ctx, this.x, this.y, this.r + 0.3, (c) => {
      c.globalCompositeOperation = 'source-over';
      floorGlow(c, X, Y, R * 1.05, '#1a0202', 0.45 * a); // the scorched, soaked ground
      c.globalAlpha = 0.85 * a; c.fillStyle = this.blood ? '#7a0a14' : '#5a0a06'; // drops along the front
      const n = this.lobes.length;
      for (let i = 0; i < n; i++) {
        const an = (i / n) * TAU + this.ph, d = R * this.lobes[i], s = 1.5 + 2.2 * this.lobes[i] * (1 - k * 0.5);
        c.beginPath(); c.ellipse(X + Math.cos(an) * d, Y + Math.sin(an) * d * ISO, s * 1.4, s * 0.8, 0, 0, TAU); c.fill();
      }
      c.globalCompositeOperation = 'lighter';
      if (k < 0.5) ring(c, X, Y, R, this.blood ? '#c01828' : '#c8401a', 0.55 * (1 - k * 2));
    });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- plague: a bursting bloat, a sick cloud, flies
function plagueBurst(x, y, r) {
  addFx(new PlagueCloud(x, y, r), 'top');
  for (let i = 0; i < fxN(16); i++) { // bile flung out to the edge
    const a = rand(TAU), s = r * rand(2, 3.2);
    spawn({ type: 'spark', x, y, z: rand(8, 16), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(40, 130), g: 340, drag: 1.1, life: rand(0.4, 0.6), size: rand(1.6, 2.4), len: 10, ramp: ['#d8ff70', '#8ac828', '#4a7a10'], hotV: 9999, add: false });
  }
  for (let i = 0; i < fxN(10); i++) { // spores rising out of it for a while
    const a = rand(TAU), d = Math.sqrt(Math.random()) * r * 0.7;
    spawn({ type: 'ember', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: rand(4, 16), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(8, 22), drag: 0.6, life: rand(1.2, 2.2), size: rand(0.8, 1.3), ramp: SPORE, seed: rand(9), fl: 9, add: true });
  }
  const w = G.world;
  if (w) {
    addDecal(x, y, '#4a6a12', 0.9, 'pool');
    for (let i = 0; i < 7; i++) {
      const a = rand(TAU), d = r * rand(0.4, 0.9), sx = x + Math.cos(a) * d, sy = y + Math.sin(a) * d;
      if (w.map.isFloor(sx, sy)) addDecal(sx, sy, i % 2 ? '#5a7a16' : '#3a5410', rand(0.3, 0.5), 'splat');
    }
  }
  light(x, y, r * 1.4, 1, 14, '#9ae040');
}
class PlagueCloud {
  constructor(x, y, r) {
    Object.assign(this, { x, y, r, t: 0, dur: 2.6, add: false });
    const n = fxN(16), w = G.world;
    this.blobs = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + rand(-0.25, 0.25), lim = w ? w.map.rayLength(x, y, a, r) : r;
      return { a, d: Math.min(lim, r * rand(0.35, 0.92)), s: rand(0.7, 1.15), z: rand(4, 16), v: i % 4, rot: rand(TAU), vr: rand(-0.6, 0.6), lit: i % 3 === 0, ph: rand(9) };
    });
    this.flies = Array.from({ length: fxN(12) }, () => ({ ph: rand(99), rr: rand(0.25, 0.85), sp: rand(2.2, 4), z: rand(8, 30), dir: Math.random() < 0.5 ? -1 : 1 }));
  }
  update(dt) { this.t += dt; return this.t < this.dur; }
  draw(ctx) {
    const t = this.t, X = isoX(this.x, this.y), Y = isoY(this.x, this.y), R = this.r * R2PX;
    const grow = easeOut3(Math.min(1, t / 0.45)), fade = t < 0.06 ? t / 0.06 : t > this.dur - 1 ? (this.dur - t) : 1;
    onFloor(ctx, this.x, this.y, this.r + 0.5, (c) => {
      c.globalCompositeOperation = 'source-over';
      floorGlow(c, X, Y, R * 1.1 * grow, '#0a1204', 0.5 * fade); // the stained floor under it
      c.globalCompositeOperation = 'lighter'; // the toxic rim at the blast radius: a front, then a slow pulse
      const fr = t < 0.45 ? 0.75 * (1 - t / 0.45) + 0.25 : 0.22 + 0.12 * Math.sin(t * 5);
      ring(c, X, Y, R * grow, '#7ac020', fr * fade);
      ring(c, X, Y, R * grow * 0.96, '#2e6a0c', 0.4 * fade);
      for (const b of this.blobs) { // the cloud: dark volume and a sick glow inside it
        const d = b.d * grow * R2PX + noise1(t * 0.7 + b.ph, 2) * 4, bx = X + Math.cos(b.a + t * 0.12) * d, by = Y + Math.sin(b.a + t * 0.12) * d * ISO - b.z - t * 3;
        const s = (12 + this.r * 6) * b.s * (0.5 + 0.5 * grow) * (1 + t * 0.12);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.55 * fade;
        c.drawImage(puffSprite(CLOUD[Math.min(3, (t / 0.8) | 0)], b.v), bx - s, by - s * 0.8, s * 2, s * 1.6);
        if (b.lit) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = (t < 0.3 ? 0.55 : 0.28) * fade; c.drawImage(puffSprite(CLOUD_LIT[Math.min(3, (t / 0.7) | 0)], (b.v + 1) % 4), bx - s * 0.7, by - s * 0.6, s * 1.4, s * 1.1); }
      }
      c.globalCompositeOperation = 'lighter';
      if (t < 0.12) hot(c, X, Y - 10, R * 0.28 * (1 - t / 0.12), '#d8ff90', 0.6); // the bloat popping
    });
    ctx.globalCompositeOperation = 'source-over'; // flies over it all, buzzing on noise paths
    const fa = t < 0.3 ? t / 0.3 : fade;
    for (const f of this.flies) {
      const a = f.ph + t * f.sp * f.dir, rr = f.rr * this.r * R2PX * (0.7 + 0.3 * noise1(t * 3 + f.ph, 5)), z = f.z + noise1(t * 4 + f.ph, 7) * 6;
      const fx = X + Math.cos(a) * rr + noise1(t * 9 + f.ph, 1) * 3, fy = Y + Math.sin(a) * rr * ISO - z;
      ctx.globalAlpha = 0.9 * fa; ctx.fillStyle = '#080a04'; ctx.fillRect(fx - 1, fy - 0.8, 2.2, 1.6);
      ctx.globalAlpha = 0.5 * fa; ctx.fillStyle = '#c8d0c0'; ctx.fillRect(fx - 1.5 + ((G.frame || 0) % 2) * 2, fy - 2, 1, 1); // a wing flick
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- hooks
const pend = []; // the corpse bursts whose explosion (explode() right after the hook) is drawn here instead
export function corpseHook(p, c, el, fx, area) {
  if (!p || p.team === 'enemy' || (fx !== 'gore' && fx !== 'plague')) return false;
  const r = 1.9 * (area || 1), kind = fx === 'plague' || el === 'poison' || el === 'acid' ? 'plague' : 'gore';
  addFx(new Swell(c, el, r, kind), 'top');
  pend.push({ x: c.x, y: c.y, t: G.time || 0 });
  return true;
}
export function corpseBlast(x, y) {
  const now = G.time || 0;
  for (let i = pend.length - 1; i >= 0; i--) {
    const q = pend[i];
    if (now - q.t > 0.5 || now < q.t) { pend.splice(i, 1); continue; }
    if (Math.abs(q.x - x) < 0.02 && Math.abs(q.y - y) < 0.02) { pend.splice(i, 1); return true; }
  }
  return false;
}
