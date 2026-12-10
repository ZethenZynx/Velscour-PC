// Base class for every living thing: player, monsters, summons.
import { G } from '../state.js';
import { isoX, isoY, screenDirToTile } from '../core/view.js';
import { TAU, rand, chance, clamp, makeCanvas, drawFiltered } from '../core/util.js';
import { spawn, glowSprite, ELEM, Sigil } from '../gfx/vfx.js';
import { pixelSprite } from '../gfx/pixelart.js';
import { classSprite } from '../core/assets.js';
import { enemyImage } from '../core/enemyart.js';
import { petAnimation, petTintImage } from '../core/petart.js';
import { drawRuneWeapon } from '../gfx/runeweapon.js';
import { drawSlime } from '../gfx/slimeart.js';
import { drawBeastLook } from '../gfx/beastlooks.js';
import { TURRET3D, drawTurret3D } from '../gfx/gunner3d.js';
import { isPlayerHostile } from './targeting.js';
import { MAX_TEMPORARY_BUFF_SECONDS, normalizeTemporaryBuff } from './buffduration.mjs';
import { RectGrid } from './rectgrid.mjs';
import { goesOver, sheerCount } from '../gfx/sheer.js';
import { drawOverheadHealthBar, healthBarSettings, healthBarVisible, overheadHealthBarDrawEligible, overheadHealthBarEligible, overheadHealthBarTop } from '../ui/healthbars.mjs';

// Bounds for the visible sprite after its local flip/rotation/scale transforms.
// Kept in world-pixel coordinates and projected by render.js with the current camera.
function transformedSpriteBounds(x, y, dx, dy, w, h, { flip = false, rot = 0, sx = 1, sy = 1, outerPivot = null, outerRot = 0, outerScale = 1 } = {}) {
  const cos = Math.cos(rot), sin = Math.sin(rot), outerCos = Math.cos(outerRot), outerSin = Math.sin(outerRot);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < 4; i++) {
    let px = dx + (i & 1 ? w : 0), py = dy + (i & 2 ? h : 0);
    px *= sx; py *= sy;
    const rx = px * cos - py * sin;
    const ry = px * sin + py * cos;
    px = flip ? -rx : rx; py = ry;
    px += x; py += y;
    if (outerPivot) {
      const ox = px - outerPivot[0], oy = py - outerPivot[1];
      px = outerPivot[0] + (ox * outerCos - oy * outerSin) * outerScale;
      py = outerPivot[1] + (ox * outerSin + oy * outerCos) * outerScale;
    }
    minX = Math.min(minX, px); minY = Math.min(minY, py);
    maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
  }
  return [minX, minY, maxX, maxY];
}

let UID = 0;
let healthBarRenderErrorReported = false;

// frozen / charmed tints: the CSS filter runs once into a cached copy of the image, not on every draw (a per-draw
// ctx.filter is a slow software path, in Safari above all); without ctx.filter support it is put through by hand
const FREEZE = 'hue-rotate(180deg) saturate(1.6) brightness(1.2)', CHARM = 'hue-rotate(90deg)';
const tints = { [FREEZE]: new WeakMap(), [CHARM]: new WeakMap() };
function drawPackLeaderRune(ctx, creature, px, py) {
  if (!creature.packLeaderType || creature.dead) return;
  const r = Math.max(13, Math.min(24, (creature.r || 0.35) * 48));
  const color = creature.packLeaderRuneColor || '#d8c080';
  const pulse = (creature.packRunePulseUntil || 0) > (creature.world?.time || 0);
  ctx.save(); ctx.translate(px, py + 1.5); ctx.scale(1, 0.42);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = pulse ? 0.58 : 0.3;
  ctx.lineJoin = 'round';
  if (creature.packLeaderRuneSprite) {
    try { ctx.drawImage(creature.packLeaderRuneSprite, -r, -r, r * 2, r * 2); } catch { /* keep the built-in fallback */ }
  } else {
    const sigil = creature._packLeaderSigil || (creature._packLeaderSigil = new Sigil(0, 0, 0, 1, color, color));
    ctx.strokeStyle = color; ctx.lineWidth = pulse ? 3.4 : 2.4;
    sigil.trace(ctx, r, creature.animT * 0.34);
    ctx.globalAlpha = pulse ? 0.66 : 0.4; ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#f5dfb2'; sigil.trace(ctx, r * 0.92, -creature.animT * 0.22);
  }
  ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function tinted(img, f) {
  if (!f) return img;
  let c = tints[f].get(img);
  if (!c) {
    c = makeCanvas(img.width, img.height);
    const x = c.getContext('2d');
    drawFiltered(x, f, img, 0, 0);
    c._art = img._art;
    tints[f].set(img, c);
  }
  return c;
}

// A 1px screen-space rim round every monster, coloured like the target window's name (normal red, champion blue,
// unique gold, boss orange), green round the hero's summons and pale gold round the hero; in town and on the roads
// townsfolk get violet and vendors (shops, crafters) cyan (drawNpc in render.js). Each sprite frame's rim
// (its silhouette stamped 8 ways, in source px) is baked once per colour and thickness: one extra draw per creature.
export const RIM = { normal: '#e0302a', champion: '#5a9aff', unique: '#ffc040', boss: '#ff7a1a', ally: '#48e868', hero: '#ffe9a8', folk: '#c08cff', vendor: '#3ee0e0' };
const RIM_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]];
// One LRU over every sprite's rims (img id + frame/colour/thickness -> padded rim canvas): per-image maps kept every
// rim of every look ever seen, ~100 MB after a few levels, more than iOS lets a page hold in canvases. The see-through
// layer's rings (ringCanvas) share it, so it holds a frame's rim and ring for a screen of monsters and pets.
const rims = new Map(), rimIds = new WeakMap(), RIM_MAX = 384;
let rimSeq = 0, rimT = null, rimO = 0, scratch = null;
function rimKey(img, sx, sy, sw, sh, col, o) {
  let id = rimIds.get(img);
  if (!id) rimIds.set(img, (id = ++rimSeq));
  const key = id + ':' + sx + ',' + sy + ',' + sw + ',' + sh + col + o;
  const c = rims.get(key);
  if (c) { rims.delete(key); rims.set(key, c); return c; }
  if (rims.size >= RIM_MAX) rims.delete(rims.keys().next().value);
  return key;
}
// the sprite's silhouette stamped 8 ways o source px out, filled with col (x: a canvas padded p round the sprite)
function stamp(x, img, sx, sy, sw, sh, p, o, col) {
  x.globalCompositeOperation = 'source-over';
  for (const [ux, uy] of RIM_DIRS) x.drawImage(img, sx, sy, sw, sh, p + ux * o, p + uy * o, sw, sh);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, sw + p * 2, sh + p * 2);
}
function rimCanvas(img, sx, sy, sw, sh, col, o) {
  const key = rimKey(img, sx, sy, sw, sh, col, o);
  if (typeof key !== 'string') return key;
  const p = Math.ceil(o) + 1, c = makeCanvas(sw + p * 2, sh + p * 2);
  stamp(c.getContext('2d'), img, sx, sy, sw, sh, p, o, col);
  c._pad = p;
  rims.set(key, c);
  return c;
}
/** The see-through ring: col 1.4x the rim's thickness o in a dark halo out to 2.4x (both on its 2^(n/4) steps), the
 * body cut out of it, so the layer draws it in one go. */
function ringCanvas(img, sx, sy, sw, sh, col, o) {
  const key = rimKey(img, sx, sy, sw, sh, 'ring' + col, o);
  if (typeof key !== 'string') return key;
  const dO = Math.min(32, o * 2.378), cO = Math.min(32, o * 1.414), p = Math.ceil(dO) + 1, W = sw + p * 2, H = sh + p * 2;
  const c = makeCanvas(W, H), x = c.getContext('2d');
  stamp(x, img, sx, sy, sw, sh, p, dO, 'rgba(0,0,0,0.8)');
  if (!scratch || scratch.width < W || scratch.height < H) scratch = makeCanvas(Math.max(W, scratch ? scratch.width : 0), Math.max(H, scratch ? scratch.height : 0));
  const s = scratch.getContext('2d');
  s.globalCompositeOperation = 'source-over'; s.clearRect(0, 0, W, H);
  stamp(s, img, sx, sy, sw, sh, p, cO, col);
  x.globalCompositeOperation = 'source-over'; x.drawImage(scratch, 0, 0, W, H, 0, 0, W, H);
  x.globalCompositeOperation = 'destination-out'; x.drawImage(img, sx, sy, sw, sh, p, p, sw, sh);
  c._pad = p;
  rims.set(key, c);
  return c;
}

/** Forget the rims and rings baked from img (an image redrawn in place, such as a live 3D render). */
export function dropRims(img) {
  const id = rimIds.get(img);
  if (!id) return;
  for (const k of rims.keys()) if (k.startsWith(id + ':')) rims.delete(k);
}

/** A new level starts the rim cache over (rims are cheap GPU bakes; the last level's would just sit there). */
export function clearRims() { rims.clear(); }

/** A col rim under a sprite: drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) args in the sprite's current transform.
 * grow: how far a spawning creature has grown in (0..1); the rim keeps its full-size thickness meanwhile (it shrinks
 * with the sprite): a thickness per growth step baked ~20 rims per spawn, some padded 33 px. under false: only work out
 * the thickness and transform (rimO, rimT), for a see-through ring that stands in for it. */
export function drawRim(ctx, col, img, sx, sy, sw, sh, dx, dy, dw, dh, grow = 1, under = true) {
  if (!col || !img || !img.width || dw < 4 || dh < 4) return false;
  // 1 CSS px in the sprite's source px, snapped to 2^(n/4) steps so zoom, squash and spawn growth reuse a few bakes
  const t = ctx.getTransform(), kx = dw / sw, ky = dh / sh, g = Math.max(0.1, Math.min(1, grow));
  const o = Math.min(32, Math.max(0.25, 2 ** (Math.round(Math.log2(G.dpr / ((Math.hypot(t.a, t.b) || 1) * (kx + ky) / 2 / g)) * 4) / 4)));
  if (under) { const c = rimCanvas(img, sx, sy, sw, sh, col, o), p = c._pad; ctx.drawImage(c, dx - p * kx, dy - p * ky, dw + p * 2 * kx, dh + p * 2 * ky); }
  rimT = t; rimO = o;
  return true;
}

// The see-through layer (render.js drawSeeThrough). While the world draws, each creature's rim and life bar are noted
// in depth order; after the spells and the lighting they are laid over the whole scene again, every body cutting out
// what was laid before it, so a hero, monster or pet shows through novas, walls and darkness but never over a nearer
// body. on: noting (the world's depth pass only); list[0..n): {who, t (transform), a (alpha), col, o, img, src/dst rect, bar}.
export const xray = { on: false, n: 0, list: [], barN: 0, bars: [] };
// the device px bounds of rect (x, y, w, h) under transform t, written to out at i
const bounds = (out, i, t, x, y, w, h) => {
  out[i] = out[i + 1] = Infinity; out[i + 2] = out[i + 3] = -Infinity;
  for (let k = 0; k < 4; k++) {
    const u = k & 1 ? x + w : x, v = k & 2 ? y + h : y, X = t.a * u + t.c * v + t.e, Y = t.b * u + t.d * v + t.f;
    if (X < out[i]) out[i] = X; if (X > out[i + 2]) out[i + 2] = X; if (Y < out[i + 1]) out[i + 1] = Y; if (Y > out[i + 3]) out[i + 3] = Y;
  }
};
const at = [0, 0, 0, 0], laid = [], laidGrid = new RectGrid(); // prior ring/bar bounds indexed in reusable screen-space cells

/** Lays the noted rims (rings: Settings › see-through outlines) and life bars on oc, which has the canvas's device
 * px; camT is the camera's transform; under: wall lines already lie everywhere. Grows box [x0, y0, x1, y1] round it. */
export function drawXray(oc, camT, rings, box, under) {
  let nl = 0;
  const useGrid = !under && xray.n >= 400;
  if (useGrid) laidGrid.reset(oc.canvas.width, oc.canvas.height);
  const lay = (t, x, y, w, h) => {
    bounds(laid, nl, t, x, y, w, h);
    if (laid[nl] < box[0]) box[0] = laid[nl]; if (laid[nl + 1] < box[1]) box[1] = laid[nl + 1];
    if (laid[nl + 2] > box[2]) box[2] = laid[nl + 2]; if (laid[nl + 3] > box[3]) box[3] = laid[nl + 3];
    if (useGrid) laidGrid.insert(nl >> 2, laid, nl);
    nl += 4;
  };
  for (let i = 0; i < xray.n; i++) {
    const e = xray.list[i], kx = e.dw / e.sw, ky = e.dh / e.sh;
    oc.setTransform(e.t);
    oc.globalAlpha = e.a;
    // the body cuts out whatever farther rims, bars and wall lines lie under it; nothing laid there, nothing to cut
    let cut = under || nl > 4096;
    if (!cut) {
      bounds(at, 0, e.t, e.dx, e.dy, e.dw, e.dh);
      if (useGrid) cut = laidGrid.overlapsAny(at, laid);
      else for (let j = 0; j < nl && !cut; j += 4) cut = at[0] < laid[j + 2] && at[2] > laid[j] && at[1] < laid[j + 3] && at[3] > laid[j + 1];
    }
    if (cut) {
      oc.globalCompositeOperation = 'destination-out';
      oc.drawImage(e.img, e.sx, e.sy, e.sw, e.sh, e.dx, e.dy, e.dw, e.dh);
    }
    if (rings) {
      oc.globalCompositeOperation = 'source-over';
      const c = ringCanvas(e.img, e.sx, e.sy, e.sw, e.sh, e.col, e.o), p = c._pad;
      oc.drawImage(c, e.dx - p * kx, e.dy - p * ky, e.dw + p * 2 * kx, e.dh + p * 2 * ky);
      lay(e.t, e.dx - p * kx, e.dy - p * ky, e.dw + p * 2 * kx, e.dh + p * 2 * ky);
    }
    if (e.bar) {
      oc.setTransform(camT);
      oc.globalCompositeOperation = 'source-over';
      oc.globalAlpha = Math.max(0.5, e.a);
      try {
        drawOverheadHealthBar(oc, e.barCreature, e.bx, e.by, e.bw, e.bh);
        lay(camT, e.bx - 1, e.by, e.bw + 2, e.bh);
      } catch (error) {
        if (!healthBarRenderErrorReported) {
          healthBarRenderErrorReported = true;
          console.error('[health-bar] overhead bar failed; continuing world rendering', error);
        }
      }
    }
    e.who = e.img = e.t = e.barCreature = null; e.bar = false; // nothing held past the frame
  }
  // Bars without a matching outline record need their own queue. A creature
  // can legitimately have no outline record (Treasure Imps while untargetable
  // are one case), so drawing its bar back into the depth pass lets walls and
  // top-layer effects cover it. Bars attached to normal outline records retain
  // their existing depth/occlusion behavior above.
  for (let i = 0; i < xray.barN; i++) {
    const bar = xray.bars[i];
    if (!bar?.entity) continue;
    oc.setTransform(camT);
    oc.globalCompositeOperation = 'source-over';
    oc.globalAlpha = Math.max(0.5, bar.alpha);
    try {
      drawOverheadHealthBar(oc, bar.entity, bar.x, bar.y, bar.w, bar.h);
      lay(camT, bar.x - 1, bar.y, bar.w + 2, bar.h);
    } catch (error) {
      if (!healthBarRenderErrorReported) {
        healthBarRenderErrorReported = true;
        console.error('[health-bar] overhead bar failed; continuing world rendering', error);
      }
    }
    bar.entity = null;
  }
  oc.globalCompositeOperation = 'source-over'; oc.globalAlpha = 1;
  xray.n = 0; xray.barN = 0;
}
export class Creature {
  constructor(o = {}) {
    this.id = ++UID;
    this.x = 0; this.y = 0; this.z = 0;
    this.r = 0.32;
    this.team = 'enemy';
    this.maxHp = 10; this.hp = 10;
    this.speed = 2.5;
    this.facing = 0;
    this.flip = false;
    this.flash = 0;
    this.hpShow = 0;
    this.animT = Math.random() * 10;
    this.moving = false;
    this.lunge = 0;
    this.attackAnimT = 0;
    this.kbx = 0; this.kby = 0;
    this.dead = false;
    this.level = 1;
    this.res = {};
    this.st = { status: null };
    this.status = {}; // burn, poison, bleed: {t, dps, src}; chill/slow: {t, amt}; freeze/stun/fear/confuse: {t}
    this.curses = {}; // amp, weaken, leech, thorns, decay, mark, bomb, doom: {t, amt, src}
    this.buffs = [];
    this.spawnT = 0;
    this.scale = 1;
    Object.assign(this, o);
    this.hp = this.hp > this.maxHp ? this.maxHp : this.hp;
  }

  get alive() { return !this.dead; }

  heal(n) {
    if (this.isPlayer && this.world && this.world.kind === 'dungeon') {
      const affixes = this.world.dungeonAffixes || [];
      if (affixes.includes('healing_suppression')) n *= 0.7;
      if (affixes.includes('unstable_healing') && chance(0.3)) n *= 0.5;
    }
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  addBuff(b) {
    if (!this.buffs) this.buffs = [];
    b = normalizeTemporaryBuff(b);
    if (!b) return null;
    const old = this.buffs.find((x) => x.id === b.id);
    if (old) {
      Object.assign(old, b);
      if (typeof this.recompute === 'function') this.recompute();
      return old;
    }
    this.buffs.push(b);
    if (typeof this.recompute === 'function') this.recompute();
    return b;
  }

  /** Movement speed multiplier from status effects. */
  speedMul() {
    let m = 1;
    const s = this.status;
    if (s.chill && s.chill.t > 0) m *= 1 - s.chill.amt;
    if (s.slow && s.slow.t > 0) m *= 1 - s.slow.amt;
    if (this.curses.slow && this.curses.slow.t > 0) m *= 1 - this.curses.slow.amt;
    if (this.isPlayer && G.char && G.char.madT > 0) m *= 2; // MADNESS
    if (this.isPlayer && this.pylonBuff?.id === 'velocity' && this.pylonBuff.timer > 0) m *= 1.8;
    if (this.isPlayer && this.world && this.world.dungeonAffixes && this.world.dungeonAffixes.includes('exhaustion')) m *= 0.85;
    if (this.affixSlowUntil > (this.world && this.world.time || 0)) m *= 0.7;
    if (this.dungeonSpeedMul) m *= this.dungeonSpeedMul;
    if (this.hopGait) m *= this.hopGait; // court slimes move in hops (game/slimecourt.js)
    return Math.max(0.15, m);
  }
  disabled() {
    const s = this.status;
    return (s.freeze && s.freeze.t > 0) || (s.stun && s.stun.t > 0);
  }

  /** Tick status effects. Returns true if creature can act this frame. */
  tickStatus(dt, onDot) {
    const s = this.status;
    for (const k in s) {
      const e = s[k];
      if (!e || e.t <= 0) continue;
      e.t -= dt;
      if (e.dps) {
        e.acc = (e.acc || 0) + dt;
        if (e.acc >= 0.5) {
          e.acc -= 0.5;
          onDot && onDot(k, e.dps * 0.5, e.src);
        }
        // visuals
        if (k === 'burn' && chance(dt * 12)) spawn({ type: 'glow', x: this.x + rand(-0.2, 0.2), y: this.y + rand(-0.2, 0.2), z: rand(10, 40), vz: 30, life: 0.5, size: 3, size1: 0, color: chance(0.5) ? '#ff8020' : '#ffd040', add: true });
        if (k === 'poison' && chance(dt * 8)) spawn({ type: 'glow', x: this.x + rand(-0.2, 0.2), y: this.y + rand(-0.2, 0.2), z: rand(10, 40), vz: 15, life: 0.7, size: 2, size1: 3, color: '#80ff30', add: true });
        if (k === 'bleed' && chance(dt * 10)) spawn({ type: 'blood', x: this.x, y: this.y, z: rand(15, 30), vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: 10, g: 260, life: 1, size: 1.6, color: this.bloodColor || '#8a0b08' });
      }
      if (k === 'chill' && chance(dt * 6)) spawn({ type: 'dot', x: this.x + rand(-0.3, 0.3), y: this.y + rand(-0.3, 0.3), z: rand(10, 40), vz: -10, life: 0.6, size: 1.5, color: '#c8f0ff' });
    }
    for (const k in this.curses) {
      const c = this.curses[k];
      if (!c || c.t <= 0) continue;
      c.t -= dt;
      if (k === 'decay') {
        c.acc = (c.acc || 0) + dt;
        if (c.acc >= 0.5) { c.acc -= 0.5; onDot && onDot('decay', c.dps * 0.5, c.src); }
      }
      if ((k === 'bomb' || k === 'doom') && c.t <= 0 && c.onExpire) c.onExpire(this);
    }
    if (this.buffs && this.buffs.length && !this.isPlayer) {
      for (let i = this.buffs.length - 1; i >= 0; i--) {
        const b = this.buffs[i];
        if (!Number.isFinite(b?.t) || b.t <= 0) { this.buffs.splice(i, 1); continue; }
        if (b.t > MAX_TEMPORARY_BUFF_SECONDS) { b.t = MAX_TEMPORARY_BUFF_SECONDS; b.max = MAX_TEMPORARY_BUFF_SECONDS; }
        else if (!Number.isFinite(b.max) || b.max <= 0 || b.max > MAX_TEMPORARY_BUFF_SECONDS) b.max = Math.min(MAX_TEMPORARY_BUFF_SECONDS, Number.isFinite(b.max) && b.max > 0 ? b.max : b.t);
        b.t -= dt;
        if (b.t <= 0) this.buffs.splice(i, 1);
      }
    }
    // knockback
    if (this.kbx || this.kby) {
      const map = this.world?.map;
      if (map?.sheer && !this.ghost) {
        if (goesOver(this)) {
          if (map.shove(this, this.kbx * dt, this.kby * dt)) this.shoveT = 0.25;
        } else if (!map.move(this, this.kbx * dt, this.kby * dt) && this.isPlayer && !this.braceT && !map.isFloor(this.x + this.kbx * 0.08, this.y + this.kby * 0.08)) {
          this.braceT = 0.5; sheerCount(this.world, 'braced');
        }
      } else if (map) map.move(this, this.kbx * dt, this.kby * dt, this.ghost);
      const f = Math.pow(0.0015, dt);
      this.kbx *= f; this.kby *= f;
      if (Math.abs(this.kbx) + Math.abs(this.kby) < 0.05) this.kbx = this.kby = 0;
    }
    if (this.braceT > 0) this.braceT -= dt;
    if (this.shoveT > 0) this.shoveT -= dt;
    if (this.flash > 0) this.flash -= dt;
    if (this.hpShow > 0) this.hpShow -= dt;
    if (this.lunge > 0) this.lunge = Math.max(0, this.lunge - dt * 4);
    if (this.acro && (this.acro.t += dt) >= this.acro.dur) this.acro = null;
    if (this.attackAnimT > 0) this.attackAnimT = Math.max(0, this.attackAnimT - dt);
    if (this.cheerT > 0) this.cheerT -= dt;
    this.spawnT += dt;
    if (this.idleArt) { this.stillT = this.x === this._sx && this.y === this._sy ? (this.stillT || 0) + dt : 0; this._sx = this.x; this._sy = this.y; }
    return !this.disabled();
  }

  /** Move toward a point, returns remaining distance. */
  moveToward(tx, ty, dt, speed = this.speed) {
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.02) { this.moving = false; return 0; }
    const step = Math.min(d, speed * this.speedMul() * dt);
    const moved = this.world.map.move(this, (dx / d) * step, (dy / d) * step, this.ghost);
    this.moving = moved;
    this.face(Math.atan2(dy, dx));
    return d - step;
  }

  face(ang) {
    this.facing = ang;
    // screen-space horizontal component decides sprite flip
    const sx = Math.cos(ang) - Math.sin(ang);
    if (Math.abs(sx) <= 0.15) return;
    // Deliberate turns (a held direction) still land within a tenth of a second.
    const want = sx < 0;
    if (want === this.flip) { this.flipAt = -1; return; }
    const t = G.time || 0;
    if (!(this.flipAt >= 0) || t < this.flipAt) this.flipAt = t;
    if (t - this.flipAt >= 0.06) { this.flip = want; this.flipAt = -1; }
  }

  // ------------------------------------------------------------- drawing
  spriteImage() {
    // memoised per creature: building cache keys every frame is surprisingly costly
    const art = this.idleArt && this.stillT > 0.8 ? this.idleArt : this.art; // a pet that sits when it stands still
    const id = art || this.classId || this.sprite, pal = art ? this.swap : this.classPal || this.pal;
    if (this._img && this._imgSprite === id && this._imgPal === pal) return this._img;
    if (art) {
      const img = enemyImage(art, this.swap);
      if (!img) return pixelSprite(this.sprite, this.pal, 6); // monster art still loading: the old pixel look
      this._imgSprite = id; this._imgPal = pal; this._flashImg = null;
      return (this._img = img);
    }
    this._imgSprite = id;
    this._imgPal = pal;
    this._flashImg = null;
    this._img = this.classId ? classSprite(this.classId, this.spriteH * 3, this.classPal || null) : pixelSprite(this.sprite, this.pal, 6, this.dark ? { dark: true } : null);
    return this._img;
  }
  tintFilter() {
    return this.status.freeze && this.status.freeze.t > 0 ? FREEZE : this.curses.charm && this.curses.charm.t > 0 ? CHARM : '';
  }
  flashImage(img) {
    if (img && img._art) return enemyImage(img === this._img ? this._imgSprite : this.riseArt, this.swap, 'flash');
    if (this.classId) return null;
    if (!this._flashImg) this._flashImg = pixelSprite(this.sprite, this.pal, 6, { flash: true });
    return this._flashImg;
  }
  rimColor() {
    if (this.dead || this.targetable === false) return null;
    if (this.isPlayer) return RIM.hero;
    return isPlayerHostile(this) ? RIM[this.rank] || RIM.normal : this.summon ? RIM.ally : null;
  }
  /** The rim under the sprite: drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) args in the sprite's current transform. */
  drawRim(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh) {
    const col = this.rimColor(), note = xray.on && !this.ghostDraw && xray.n < 2000; // the cap: noting left on outside a world frame
    // with see-through outlines on, the ring laid over the scene stands in for the rim under the sprite
    if (!drawRim(ctx, col, img, sx, sy, sw, sh, dx, dy, dw, dh, this.spawnT < 0.3 ? this.spawnT / 0.3 : 1, !note || G.settings.outlines === false) || !note) return;
    const e = xray.list[xray.n] || (xray.list[xray.n] = { bar: false });
    xray.n++;
    e.who = this; e.t = rimT; e.o = rimO; e.a = ctx.globalAlpha; e.col = col; e.img = img;
    e.sx = sx; e.sy = sy; e.sw = sw; e.sh = sh; e.dx = dx; e.dy = dy; e.dw = dw; e.dh = dh;
  }
  /** World-px size of the sprite. */
  spriteDims(img) {
    if (!img) return [32, 32];
    if (img._art) { const h = this.artH * this.scale * (this.artRef ? img.height / this.artRef : 1); return [h * img.width / img.height, h]; }
    if (this.classId) { const h = this.spriteH * this.scale; return [h * img.width / img.height, h]; }
    const px = (this.px || 2.3) * this.scale / 6;
    return [img.width * px, img.height * px];
  }

  draw(ctx) {
    this.lastTargetBounds = null;
    if (this.alpha === 0) return;
    if (this.summonKey === 'runeweapon' && drawRuneWeapon(ctx, this)) return; // the Death Knight's 3D Runeblade
    if (TURRET3D.has(this.summonKey) && drawTurret3D(ctx, this)) return; // the Gunner's 3D turrets
    if ((this.summonKey || this.beastKey) && drawBeastLook(ctx, this)) {
      // Keep overlays and targeting metadata in the common Creature path.
      // Family renderers only report their projected anchor and width; an
      // early return here used to make these otherwise-visible creatures skip
      // the same overhead bar/name setup performed by the 2D renderers.
      const px = isoX(this.x, this.y);
      const top = Number.isFinite(this.screenTop) ? this.screenTop : isoY(this.x, this.y) - 32 * (this.scale || 1);
      const barWidth = Number.isFinite(this.screenBarWidth) ? this.screenBarWidth : 32 * (this.scale || 1);
      this.drawOverhead(ctx, px, top, barWidth);
      return;
    }
    const art = this.artFrame && this.artFrame();
    if (art) return this.drawArt(ctx, art);
    if (this.slime && drawSlime(ctx, this)) return;
    const pet = petAnimation(this);
    if (pet) return this.drawPet(ctx, pet);
    const px = isoX(this.x, this.y), py = isoY(this.x, this.y);
    let img = this.spriteImage();
    const rising = this.riseArt && this.spawnT < 0.5 && enemyImage(this.riseArt);
    if (rising && this.spawnT < 0.22) img = rising; // a blue slime pools up as a puddle, then pops up out of it
    let [w, h] = this.spriteDims(img);
    // appear animation
    if (rising) { const k = this.spawnT < 0.22 ? 0.35 + this.spawnT / 0.22 * 0.65 : 1; w *= k; if (this.spawnT >= 0.22) { const t = (this.spawnT - 0.22) / 0.28; h *= 1 + 0.3 * Math.sin(t * Math.PI); w *= 1 - 0.15 * Math.sin(t * Math.PI); } }
    else if (this.spawnT < 0.3) { const k = this.spawnT / 0.3; w *= k; h *= k; }
    let bob, squash, sx = 1, sy = 1, rot = 0, lean = 0;
    const isHero = !!this.isPlayer;
    let overheadBobClearance = 0.6;
    if (isHero) {
      const running = this.moving && ((this.speed * (this.speedMul ? this.speedMul() : 1) > 5.5) || (this.char && this.char.madT > 0));
      overheadBobClearance = this.moving ? (running ? 4.2 : 2.8) : 0.6;
      const f = running ? 13 : 9;
      if (this.moving) {
        bob = Math.abs(Math.sin(this.animT * f)) * (running ? 4.2 : 2.8);
        const s = Math.sin(this.animT * f * 2) * (running ? 0.05 : 0.035);
        sy = 1 + s;
        sx = 1 - s * 0.6;
        rot = Math.sin(this.animT * f) * (running ? 0.035 : 0.045);
        lean = running ? 0.07 : 0.02;
      } else {
        const b = Math.sin(this.animT * 2.1);
        sy = 1 + b * 0.012;
        sx = 1 - b * 0.006;
        bob = Math.sin(this.animT * 2) * 0.6;
      }
      squash = sy;
    } else {
      overheadBobClearance = this.hop ? 7 * (this.scale || 1) : this.moving ? 2.2 : 0.6;
      bob = this.moving ? Math.abs(Math.sin(this.animT * 9)) * 2.2 : Math.sin(this.animT * 2) * 0.6;
      squash = this.moving ? 1 + Math.sin(this.animT * 18) * 0.03 : 1;
      if (this.hop) { // slimes: stretch in the air, splat on landing; a slow wobble at rest
        const s = this.moving ? Math.sin(this.animT * 8) : 0;
        bob = Math.max(0, s) * 7 * this.scale;
        squash = this.moving ? 1 + (s > 0 ? s * 0.14 : s * 0.22) : 1 + Math.sin(this.animT * 3) * 0.04;
        w *= 2 - squash;
      }
    }
    const fly = this.fly ? 16 + Math.sin(this.animT * 3) * 4 : 0;
    const z = this.z + fly + bob;
    // shadow (none under Velscour's Mirror of Sin copies: game/velscour.js)
    drawPackLeaderRune(ctx, this, px, py);
    if (!this.noShadow) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      const sw = Math.max(8, Math.min(w, h) * 0.32);
      const sh = Math.max(4, Math.min(w, h) * 0.14);
      const bobR = isHero ? bob * 0.5 : 0;
      ctx.beginPath(); ctx.ellipse(px, py, Math.max(4, sw - bobR), Math.max(2, sh - bobR * 0.35), 0, 0, TAU); ctx.fill();
    }
    // elite aura
    if (this.aura) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + Math.sin(this.animT * 4) * 0.2;
      const g = glowSprite(this.aura);
      ctx.drawImage(g, px - w * 0.8, py - h * 0.75 - z, w * 1.6, h * 1.3);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    // lunge offset (screen-space direction of facing)
    const lx = this.lunge > 0 ? (Math.cos(this.facing) - Math.sin(this.facing)) * this.lunge * 8 : 0;
    const ly = this.lunge > 0 ? (Math.cos(this.facing) + Math.sin(this.facing)) * this.lunge * 4 : 0;
    // monster art is anchored at its feet (weapons stick out to one side), mirrored with the sprite
    const ax = img._art ? (this.flip ? 1 - img._art.fx / img.width : img._art.fx / img.width) : 0.5;
    const dx = px - w * ax + lx, dy = py - h * squash - z + ly;
    if (!isHero) this.lastTargetBounds = [dx, dy, dx + w, dy + h * squash];
    ctx.save();
    if (this.alpha !== undefined) ctx.globalAlpha = this.alpha;
    const ti = tinted(img, this.tintFilter());
    if (isHero) {
      ctx.translate(px + lx, py + ly - z);
      if (this.flip) ctx.scale(-1, 1);
      ctx.rotate(rot + (this.moving ? lean : 0));
      ctx.scale(sx, sy);
      this.drawRim(ctx, img, 0, 0, img.width, img.height, -w * 0.5, -h, w, h);
      ctx.drawImage(ti, -w * 0.5, -h, w, h);
      if (this.flash > 0) {
        const f = this.flashImage(img);
        const flashMax = G.settings?.reduceFlashing ? 0.32 : 0.60;
        ctx.globalAlpha = Math.min(1, this.flash * 8) * flashMax;
        if (f) ctx.drawImage(f, -w * 0.5, -h, w, h);
        else { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(img, -w * 0.5, -h, w, h); }
      }
    } else {
      if (this.flip) {
        ctx.translate(dx + w, dy); ctx.scale(-1, 1);
        this.drawRim(ctx, img, 0, 0, img.width, img.height, 0, 0, w, h * squash);
        ctx.drawImage(ti, 0, 0, w, h * squash);
      } else { this.drawRim(ctx, img, 0, 0, img.width, img.height, dx, dy, w, h * squash); ctx.drawImage(ti, dx, dy, w, h * squash); }
      if (this.flash > 0) {
        const f = this.flashImage(img);
        const flashMax = G.settings?.reduceFlashing ? 0.32 : 0.60;
        ctx.globalAlpha = Math.min(1, this.flash * 8) * flashMax;
        if (f) {
          if (this.flip) ctx.drawImage(f, 0, 0, w, h * squash); else ctx.drawImage(f, dx, dy, w, h * squash);
        } else {
          ctx.globalCompositeOperation = 'lighter';
          if (this.flip) ctx.drawImage(img, 0, 0, w, h * squash); else ctx.drawImage(img, dx, dy, w, h * squash);
        }
      }
    }
    ctx.restore();
    // Use the upper animation envelope instead of following idle bob, so the
    // bar remains steady while still clearing the sprite at its highest point.
    this.screenTop = py - h - this.z - (this.fly ? 20 : 0) - overheadBobClearance;
    this.drawOverhead(ctx, px, this.screenTop, w);
  }

  /** Draw an animal or humanoid summon from its dedicated animation atlas. */
  drawPet(ctx, a) {
    if (this.alpha === 0) return;
    const px = isoX(this.x, this.y), py = isoY(this.x, this.y);
    // the atlas has its own summon frames, so the pet only fades in; it stands on the cell's floor line
    const k = a.k * this.scale, dw = a.cw * k, dh = a.ch * k, foot = a.floor * k;
    const z = this.z + (this.fly ? 16 + Math.sin(this.animT * 3) * 4 : 0) +
      (this.moving ? Math.abs(Math.sin(this.animT * 9)) * 2.2 : Math.sin(this.animT * 2) * 0.6);
    const rest = a.restH * k; // the rest pose's height: the body's size for the shadow, aura and overhead bar
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(px, py, Math.max(8, rest * 0.32), Math.max(4, rest * 0.14), 0, 0, TAU); ctx.fill();
    if (this.aura) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + Math.sin(this.animT * 4) * 0.2;
      const g = glowSprite(this.aura);
      ctx.drawImage(g, px - rest * 0.8, py - rest * 0.75 - z, rest * 1.6, rest * 1.3);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    const lx = this.lunge > 0 ? (Math.cos(this.facing) - Math.sin(this.facing)) * this.lunge * 8 : 0;
    const ly = this.lunge > 0 ? (Math.cos(this.facing) + Math.sin(this.facing)) * this.lunge * 4 : 0;
    ctx.save();
    ctx.globalAlpha = (this.alpha ?? 1) * (this.spawnT < 0.15 ? this.spawnT / 0.15 : 1);
    // humanoids have no walk frames: they rock from foot to foot round the feet instead
    ctx.translate(px + lx, py - z + ly);
    if (a.walk) ctx.rotate(Math.sin(this.animT * 9) * 0.05);
    if (this.flip) ctx.scale(-1, 1);
    const dx = -dw / 2, dy = -foot;
    if (isPlayerHostile(this)) this.lastTargetBounds = transformedSpriteBounds(px + lx, py - z + ly, dx, dy, dw, dh, { flip: this.flip, rot: a.walk ? Math.sin(this.animT * 9) * 0.05 : 0 });
    const img = petTintImage(a.img, this.tintFilter());
    this.drawRim(ctx, a.img, a.sx, a.sy, a.cw, a.ch, dx, dy, dw, dh);
    ctx.drawImage(img, a.sx, a.sy, a.cw, a.ch, dx, dy, dw, dh);
    if (this.flash > 0) {
      ctx.globalAlpha = Math.min(1, this.flash * 8) * (G.settings?.reduceFlashing ? 0.25 : 0.45);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(a.img, a.sx, a.sy, a.cw, a.ch, dx, dy, dw, dh);
    }
    ctx.restore();
    const top = py - this.z - (this.fly ? 20 : 0) - rest - (this.moving ? 2.2 : 0.6);
    this.screenTop = top;
    this.drawOverhead(ctx, px, top, rest);
  }

  /**
   * Draw a single-image hero ({img, frame, cw, ch, ax, ay, k}: cell size, feet anchor in the cell, world px
   * per image px), with the same bob and squash as the class sprites. The art faces right; it is mirrored
   * when the creature faces left. drawArtLayer(ctx, 'back' | 'front', where), if defined, draws effects
   * behind and in front of it.
   */
  drawArt(ctx, a) {
    if (this.alpha === 0) return;
    const px = isoX(this.x, this.y), py = isoY(this.x, this.y);
    let k = a.k * this.scale;
    if (this.spawnT < 0.3) k *= this.spawnT / 0.3;
    const isHero = !!this.isPlayer;
    let bob, sx = 1, sy = 1, rot = 0, lean = 0;
    if (isHero) {
      const running = this.moving && ((this.speed * (this.speedMul ? this.speedMul() : 1) > 5.5) || (this.char && this.char.madT > 0));
      const f = running ? 13 : 9;
      if (this.moving) {
        bob = Math.abs(Math.sin(this.animT * f)) * (running ? 4.2 : 2.8);
        const s = Math.sin(this.animT * f * 2) * (running ? 0.05 : 0.035);
        sy = 1 + s;
        sx = 1 - s * 0.6;
        rot = Math.sin(this.animT * f) * (running ? 0.035 : 0.045);
        lean = running ? 0.07 : 0.02;
      } else {
        const b = Math.sin(this.animT * 2.1);
        sy = 1 + b * 0.012;
        sx = 1 - b * 0.006;
        bob = Math.sin(this.animT * 2) * 0.6;
      }
    } else {
      bob = this.moving ? Math.abs(Math.sin(this.animT * 9)) * 2.2 : Math.sin(this.animT * 2) * 0.6;
      sy = this.moving ? 1 + Math.sin(this.animT * 18) * 0.03 : 1;
    }
    const A = this.acro, au = A ? clamp(A.t / A.dur, 0, 1) : 0;
    const az = A ? (A.h || 0) * 4 * au * (1 - au) : 0;
    const ar = A ? (A.spins ?? 1) * TAU * (au * au * (3 - 2 * au)) * (A.dir || 1) * (this.flip ? -1 : 1) : 0;
    const z = this.z + bob + az;
    const w = a.cw * k, h = a.ch * k * (isHero ? 1 : sy);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    const sw = 13 * this.scale;
    const sh = 5.5 * this.scale;
    const bobR = isHero ? bob * 0.5 : 0;
    ctx.beginPath(); ctx.ellipse(px, py, Math.max(5, sw - bobR), Math.max(2.5, sh - bobR * 0.35), 0, 0, TAU); ctx.fill();
    const lx = this.lunge > 0 ? (Math.cos(this.facing) - Math.sin(this.facing)) * this.lunge * 8 : 0;
    const ly = this.lunge > 0 ? (Math.cos(this.facing) + Math.sin(this.facing)) * this.lunge * 4 : 0;
    const squash = isHero ? 1 : sy;
    const dx = -a.ax * k, dy = -a.ay * k * squash;
    const where = { img: a.img, x: px + lx, y: py + ly - z, dx, dy, k, sq: squash, flip: this.flip, rot: rot + (this.moving ? lean : 0), sx, sy };
    if (!isHero) {
      const pivot = [where.x, where.y - this.spriteH * this.scale * 0.5];
      const tuck = ar ? 1 - 0.16 * Math.sin(Math.PI * au) : 1;
      this.lastTargetBounds = transformedSpriteBounds(where.x, where.y, dx, dy, w, h, {
        flip: this.flip, rot: where.rot, sx, sy,
        outerPivot: ar ? pivot : null, outerRot: ar, outerScale: tuck,
      });
    }
    const mid = h * 0.5;
    this.lastArt = { a, x: where.x, y: where.y, k, flip: this.flip, rot: where.rot, ar, mid };
    if (ar) { const tuck = 1 - 0.16 * Math.sin(Math.PI * au); ctx.save(); ctx.translate(where.x, where.y - mid); ctx.rotate(ar); ctx.scale(tuck, tuck); ctx.translate(-where.x, -(where.y - mid)); }
    if (this.drawArtLayer) this.drawArtLayer(ctx, 'back', where);
    ctx.save();
    if (this.alpha !== undefined) ctx.globalAlpha = this.alpha;
    ctx.translate(where.x, where.y);
    if (this.flip) ctx.scale(-1, 1);
    ctx.rotate(rot + (this.moving ? lean : 0));
    ctx.scale(sx, sy);
    this.drawRim(ctx, a.img, a.frame * a.cw, 0, a.cw, a.ch, dx, dy, w, h);
    ctx.drawImage(tinted(a.img, this.tintFilter()), a.frame * a.cw, 0, a.cw, a.ch, dx, dy, w, h);
    if (this.flash > 0) {
      ctx.globalAlpha = Math.min(1, this.flash * 8) * (G.settings?.reduceFlashing ? 0.25 : 0.45);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(a.img, a.frame * a.cw, 0, a.cw, a.ch, dx, dy, w, h);
    }
    ctx.restore();
    if (this.drawArtLayer) this.drawArtLayer(ctx, 'front', where);
    if (ar) ctx.restore();
    // Use the exact rendered artwork anchor, not Creature.spriteH: custom
    // artFrame entities may not define spriteH (Treasure Imps are one such
    // family), which previously produced a NaN overhead-bar Y coordinate.
    const top = where.y + dy + bob + az;
    this.screenTop = top;
    this.drawOverhead(ctx, px, top, w * 0.6);
  }

  drawOverhead(ctx, px, py, w) {
    if (this.endgameBossDormant) {
      const scale = G.barK || 1;
      ctx.save();
      ctx.font = `700 ${Math.max(10, 11 * scale)}px Cinzel, Georgia, serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.strokeStyle = 'rgba(5,8,12,.94)'; ctx.fillStyle = '#b9c7d1';
      ctx.strokeText('DORMANT', px, py - 3 * scale);
      ctx.fillText('DORMANT', px, py - 3 * scale);
      ctx.restore();
      return;
    }
    if (!overheadHealthBarDrawEligible(this)) return; // a see-through copy carries no overhead marks
    // stun stars / curse marks
    const s = this.status;
    if ((s.stun && s.stun.t > 0) || (s.fear && s.fear.t > 0)) {
      const fear = s.fear && s.fear.t > 0;
      for (let i = 0; i < 3; i++) {
        const a = this.animT * 5 + (i * TAU) / 3;
        ctx.fillStyle = fear ? '#c080ff' : '#ffe060';
        ctx.fillRect(px + Math.cos(a) * 9 - 1.5, py + Math.sin(a) * 3 - 1.5, 3, 3);
      }
    }
    const cursed = Object.keys(this.curses).filter((k) => this.curses[k] && this.curses[k].t > 0);
    if (cursed.length) {
      ctx.strokeStyle = this.curses.mark || this.curses.doom ? '#ff3030' : '#b060ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(px, py - 6, 4 + Math.sin(this.animT * 6), 0, TAU); ctx.stroke();
    }
    // life bars: over every enemy, bosses too (Settings › life bars; off, one only flashes up over a monster that was
    // hit, bosses aside) and over hurt summons. In the world's frame they go on the see-through layer, over the spells.
    this.barTop = null; this.barHeight = 0;
    try {
      let bw = 24, bh = 4;
      const showHealth = healthBarVisible(this, 'overhead') && overheadHealthBarEligible(this);
      if (!showHealth) return;
      const appearance = healthBarSettings().overhead;
      // Match the reference's long, thin creature bar; the boss-only overhead frame
      // gets wider end caps without changing the top-of-screen encounter banner.
      bw = Math.max(70, Math.min(144, w * 1.85)) * appearance.width / 100;
      bh = 12 * appearance.height / 100;
      const kb = G.barK || 1;
      bw *= kb; bh *= kb;
      const x = px - bw / 2, y = overheadHealthBarTop(py, bh, kb, appearance.verticalOffset);
      this.barTop = y; this.barHeight = bh;
      if (xray.on) {
        const outline = xray.n && xray.list[xray.n - 1];
        if (outline?.who === this) {
          outline.bar = true; outline.barCreature = this;
          outline.bx = x; outline.by = y; outline.bw = bw; outline.bh = bh;
        } else {
          const i = xray.barN++;
          const bar = xray.bars[i] || (xray.bars[i] = {});
          bar.entity = this; bar.x = x; bar.y = y; bar.w = bw; bar.h = bh;
          bar.alpha = this.alpha === undefined ? 1 : this.alpha;
        }
      } else drawOverheadHealthBar(ctx, this, x, y, bw, bh);
    } catch (error) {
      this.barTop = null; this.barHeight = 0;
      if (!healthBarRenderErrorReported) {
        healthBarRenderErrorReported = true;
        console.error('[health-bar] overhead setup failed; continuing creature rendering', error);
      }
    }
  }
}

export { screenDirToTile, ELEM };
