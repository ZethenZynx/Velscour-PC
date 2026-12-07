// THE SEA OF SAND'S DUNES (docs/SEA_OF_SAND_DUNES.md): the run. The level (world/dunes.js) is drawn in three.js behind
// the sprites (gfx/dunes3d.js); this file lifts everything onto its height field, picks through it, hides whoever
// stands behind higher ground, and keeps creatures, props and the mouse to the region the hero is in (the dunes, or the
// tomb inside the pyramid; they share screen space). It directs the level:
//  - the trek: a checkpoint (camp) at each waystone along the caravan route, each its own fight (ENCOUNTERS);
//  - the surface: each obelisk waystone is a fight; after the last, a plaza guardian opens the surface exit;
//  - the separate pyramid level: room after room, each a step down, with sealed ways and a burial-chamber master.
import { G } from '../state.js';
import { UI } from '../ui/ui.js';
import { HUD } from '../ui/hud.js';
import { camera, setElevation, HW, HH, isoX, isoY } from '../core/view.js';
import { rand, chance, pick, clamp, shuffle } from '../core/util.js';
import { sfx, setAmbience } from '../core/audio.js';
import { VZ } from '../world/caverns.js';
import { DREG } from '../world/dunes.js';
import { DUNE_ROSTER } from '../data/dunes.js';
import { drawDunes3D, tickDunes3D, buildDunes3D, disposeDunes3D, duneSprite, dunesScene, openSeal, BRAZIER_TOP } from '../gfx/dunes3d.js';
import { makeMonster } from './monster.js';
import { makeRaidBoss, RAID_BOSSES } from './raid.js';
import { depthLevel } from '../data/depth.js';
import { addEffect, Ring, Column, Telegraph, burst, smoke, floatText, addLight, spawn, sparkle, glowSprite } from '../gfx/vfx.js';
import { hit } from './combat.js';
import { enter } from './mayhem.js';
import { dropChest } from './loot.js';
import { ART_BY_ID } from '../data/bestiary.js';

const K = HH / VZ;   // rise per tile of depth seen edge-on

/** A brazier's live fire (x, y: the bowl's middle on screen): a heat bloom, then tongues from dark red to a white core,
 *  each swaying and leaping on its own beat, and a spray of sparks. */
function brazierFlame(ctx, x, y, t, s, a) {
  const op = ctx.globalCompositeOperation, ga = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  const pul = 0.8 + 0.2 * Math.sin(t * 11 + s) * Math.sin(t * 4.3 + s * 2);
  ctx.globalAlpha = a * 0.55 * pul; ctx.drawImage(glowSprite('#ff7020'), x - 46, y - 52, 92, 70);
  ctx.globalAlpha = a * 0.5; ctx.drawImage(glowSprite('#ffd080'), x - 18, y - 10, 36, 16);   // the coals' bed
  const tongue = (cx, w, h, lean, c, al) => {
    const by = y + 1, tx = cx + lean, ty = by - h;
    ctx.globalAlpha = a * al; ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(cx - w, by);
    ctx.bezierCurveTo(cx - w * 1.15, by - h * 0.45, tx - w * 0.35 - lean * 0.3, by - h * 0.72, tx, ty);
    ctx.bezierCurveTo(tx + w * 0.35 - lean * 0.3, by - h * 0.72, cx + w * 1.15, by - h * 0.45, cx + w, by);
    ctx.quadraticCurveTo(cx, by + w * 0.45, cx - w, by); ctx.fill();
  };
  const L = [['#c8240a', 1.0, 0.55], ['#ff6a14', 0.8, 0.6], ['#ffb030', 0.6, 0.65], ['#ffe880', 0.4, 0.75], ['#fffbe8', 0.22, 0.8]];
  for (let i = 0; i < L.length; i++) {
    const [c, f, al] = L[i];
    for (let j = -1; j <= 1; j++) {
      if (i === L.length - 1 && j) continue;
      const ph = s + j * 2.1 + i * 0.7, lp = 0.5 + 0.5 * Math.sin(t * (7 + j) + ph);   // each tongue leaps on its own
      const h = (40 - Math.abs(j) * 11) * f * (0.75 + 0.35 * lp * Math.sin(t * 13.7 + ph * 1.3) + 0.2 * lp);
      tongue(x + j * 7 * f, (j ? 5 : 8) * f + 1, h, Math.sin(t * 3.1 + ph) * 4 * f + j * 2, c, al);
    }
  }
  for (let i = 0; i < 5; i++) {   // sparks spiralling up out of it
    const life = (t * 0.9 + i * 0.2 + s * 0.13) % 1, r = 1 - life;
    ctx.globalAlpha = a * r * 0.9; ctx.fillStyle = life < 0.5 ? '#fff0a0' : '#ff8030';
    ctx.fillRect(x + Math.sin(t * 2 + i * 1.9 + life * 6) * (4 + life * 9) - 1, y - 22 - life * 46, 2, 2);
  }
  ctx.globalCompositeOperation = op; ctx.globalAlpha = ga;
}

/** The checkpoints' fights and the tomb's (name, what the quest log says). */
export const ENCOUNTERS = {
  ambush: ['Buried Ambush', 'Things wait under the sand round the waystone. Survive three waves.'],
  raiders: ["Raiders' Camp", 'Tomb raiders hold the waystone. Kill them and their captain.'],
  obelisks: ['The Singing Obelisks', 'Three obelisks sing the dead back to strength. Break them.'],
  storm: ['Sandstorm', 'A sandstorm rolls over the waystone. Hold out, then kill what rides it.'],
  dig: ['The Dig', 'Stand still inside each glowing gold circle until its buried cache surfaces.'],
  nest: ['Scarab Nest', 'Scarab egg sacs spill a swarm. Burst every sac.'],
  duel: ['Champion of the Sands', 'A champion of the sands waits at the waystone with its guard.'],
  oasis: ['Hold the Oasis', 'They come for the water. Kill sixteen of them.'],
  guardians: ['Hall of Guardians', 'The statues in this hall are not statues. They wake two by two.'],
  sealed: ['The Sealed Gallery', 'The slab drops behind you. Hold the gallery through three waves.'],
  sandfall: ['Sandfall', 'The ceiling pours sand. Fight, and keep out from under it.'],
  canopic: ['The Canopic Vault', 'Each canopic jar raises a mummy until it is broken.'],
  swarm: ['Scarab Tide', 'The walls are full of scarabs. They come out all at once.'],
  priests: ['Priests of the Dead', 'The tomb\'s priests still keep it, and their guards with them.'],
  tombboss: ['The Warden of the Tomb', 'Something guards the way down.'],
};
const CAMP_KINDS = ['ambush', 'raiders', 'obelisks', 'storm', 'dig', 'nest', 'duel', 'oasis'];
const ROOM_KINDS = ['guardians', 'sealed', 'sandfall', 'canopic', 'swarm', 'priests'];

/** Lift the ground onto the dunes' height field for a dune level; tear the 3D down for any other (game.js setWorld). */
export function useDunes(world) {
  const cr = world && world.cave;
  if (!cr || !cr.dv) { if (dunesScene() && !G.hearthSuspendedWorld?.cave?.dv) disposeDunes3D(); return; }
  setElevation(cr.elev, cr.pick);
  cr.frame(0, true);
}

export function createDuneRun(world, gen, biome, onSuccess) {
  const dv = gen.dunes, v = gen.variant, map = world.map, depth = world.depth || 1, lvl = depthLevel(depth), W = map.w, H = map.h;
  const pyramidOnly = biome.id === 'scorpion_king_pyramid';
  world.ambushT = Infinity;   // the dunes direct their own fights
  const exit = world.portals.find((q) => q.type === 'exit');
  if (exit) { exit.x = exit.y = -100; }   // each route places its exit only after its guardian falls
  const floorLo = map.minLevel / (VZ / 4) - 1.5, floorHi = map.maxLevel / (VZ / 4) + 8;
  const surfAt = (x, y) => { const i = map.tileIdx(x, y); return map.t[i] ? null : Number.isNaN(dv.lvl[i]) ? null : dv.lvl[i]; };
  const groundT = (x, y) => { const s = surfAt(x, y), h = dv.H2(x, y); return s != null && s > h ? s : h; };
  const tomb = (x) => x >= dv.OXI - 2;
  /** Does ground in front of the hero (his sprite's width, nearer the camera) rise over 6 px or more of him? */
  const heroHidden = (p, h0) => {
    const fy = (p.x + p.y) * HH - h0 * VZ;
    for (const d of [-0.25, 0, 0.25]) for (let s = 0.25, sMax = (floorHi - h0) / (2 * K) + 1; s < sMax; s += s < 2 ? 0.25 : 0.5) {
      const sx = p.x + s + d, sy = p.y + s - d;
      if (sx >= W || sy >= H || sx < 0 || sy < 0 || !cr.inRegion(sx)) break;
      const g = groundT(sx, sy), py = (sx + sy) * HH - g * VZ;
      if (g >= h0 + 0.75 && py < fy - 6) return true; // its face, from py down to the floor in front, crosses his sprite
    }
    return false;
  };

  const cr = world.cave = {
    dv, v, focus: [0, 0, 0], cut: true, inside: false, zoomK: 1,
    elev: (x, y) => groundT(x, y) * VZ,
    inRegion: (x) => tomb(x) === cr.inside,
    cutAt(x, y, h) {
      const f = cr.focus;
      if (!cr.cut || (x + y) - (f[0] + f[2]) < 0.35 || h < f[1] + 0.75) return false;
      const sx = (x - y) * HW - (f[0] - f[2]) * HW, sy = (x + y) * HH - h * VZ - ((f[0] + f[2]) * HH - f[1] * VZ - 30);
      return (sx / 150) ** 2 + (sy / 120) ** 2 < 0.8;
    },
    /** World px back to the tile position whose ground shows there, in the hero's region (game/caverns.js pick). */
    pick(wx, wy) {
      let rock = null, inRock = false;
      const at = (h) => { const yy = wy + h * VZ; return [(wx / HW + yy / HH) / 2, (yy / HH - wx / HW) / 2]; };
      const open = (x, y) => { const i = map.tileIdx(x, y); return map.t[i] || map.wet[i]; };
      const below = (h) => { const [x, y] = at(h); if (x < 0 || y < 0 || x >= W || y >= H || !cr.inRegion(x)) return false; const g = groundT(x, y); return g >= h && !cr.cutAt(x, y, g); };
      for (let h = floorHi + 6; h >= floorLo; h -= 0.05) {
        if (!below(h)) { inRock = false; continue; }
        const [x, y] = at(h);
        if (inRock) { if (open(x, y)) return [x, y]; continue; }
        let a = h + 0.05, b = h;
        for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
        const q = at(b);
        if (open(q[0], q[1])) return q;
        if (!rock) rock = q;
        inRock = true;
      }
      if (rock) return rock;
      const p = world.player, h = p ? groundT(p.x, p.y) : 0, yy = wy + h * VZ;
      return [(wx / HW + yy / HH) / 2, (yy / HH - wx / HW) / 2];
    },
    /** Where the ground in front of a creature hides it (null: nothing; -Infinity: all of it, or it's in the other region). */
    horizon(o) {
      if (!cr.inRegion(o.x)) return -Infinity;
      if (o === world.player) return null;
      const x = o.x, y = o.y, h0 = groundT(x, y), fy = (x + y) * HH - h0 * VZ - (o.z || 0);
      let top = Infinity;
      for (let s = 0.25, sMax = (floorHi - h0) / (2 * K) + 1; s < sMax; s += s < 2 ? 0.25 : 0.5) {
        const sx = x + s, sy = y + s;
        if (sx >= W || sy >= H || !cr.inRegion(sx)) break;
        const g = groundT(sx, sy), py = (sx + sy) * HH - g * VZ;
        if (py < top && !cr.cutAt(sx, sy, g)) top = py;
      }
      if (top >= fy - 3) return null;
      const hgt = o.viewH || 46 * (o.scale || 1);
      return top <= fy - hgt ? -Infinity : top;
    },
    /** A baked obelisk, column, urn or sarcophagus, or a 2D sprite from the Sea of Sand pack; it fades where it hides someone. */
    drawProp(ctx, o, d, views) {
      if (!cr.inRegion(o.x)) return;
      const spr = o.caveProp === 'sprite' ? o.spr : duneSprite(o.caveProp, o.m);
      if (!spr) return;
      const k = o.caveProp === 'sprite' ? o.k : (o.s || 1), x = isoX(o.x, o.y), y = isoY(o.x, o.y) - (o.z || 0);
      const rx = x + (o.flip ? -spr.ox - spr.w : spr.ox) * k, ry = y + spr.oy * k, rw = spr.w * k, rh = spr.h * k;
      let a = 1;
      for (const vw of views) {
        if (vw.d >= d || vw.x + vw.hw < rx || vw.x - vw.hw > rx + rw || vw.y1 < ry || vw.y0 > ry + rh) continue;
        a = Math.min(a, vw.hero ? 0.3 : 0.6);
      }
      if (a < 1) ctx.globalAlpha = a;
      if (o.flip) { ctx.save(); ctx.translate(x, 0); ctx.scale(-1, 1); ctx.drawImage(spr.img, spr.sx || 0, spr.sy || 0, spr.w, spr.h, spr.ox * k, ry, rw, rh); ctx.restore(); }
      else ctx.drawImage(spr.img, spr.sx || 0, spr.sy || 0, spr.w, spr.h, rx, ry, rw, rh);
      if (o.caveProp === 'brazier') brazierFlame(ctx, x, y - BRAZIER_TOP * VZ * k + 2, world.time, o.x * 1.7 + o.y, a);
      if (a < 1) ctx.globalAlpha = 1;
    },
    frame(dt, snap = false) {
      const p = world.player;
      if (!p) return;
      cr.inside = tomb(p.x);
      const h = groundT(p.x, p.y);
      cr.focus[0] = p.x; cr.focus[1] = h; cr.focus[2] = p.y;
      // the cutaway only while ground in front really covers the hero: always on, it punched a dark hole in any tomb wall
      // standing near him (a player took it for a strange shadow); held 0.4 s so it doesn't flicker at a wall's edge
      cr.cutT = heroHidden(p, h) ? 0.4 : Math.max(0, (cr.cutT || 0) - dt);
      cr.cut = cr.cutT > 0;
      const r = dv.reg[map.tileIdx(p.x, p.y)];
      const zk = !cr.inside ? 0.9 : r === DREG.chamber ? 0.86 : 1;
      if (snap || Math.abs(cr.zoomK - zk) > 0.002) {
        cr.zoomK = snap ? zk : cr.zoomK + (zk - cr.zoomK) * Math.min(1, dt * 1.6);
        camera.zoomK = cr.zoomK; camera.computeZoom();
      }
      if (cr.look && cr.lookT > 0) {
        cr.lookT -= dt;
        const kk = clamp(Math.min(cr.lookT, cr.lookDur - cr.lookT) / 0.8, 0, 1), [lx, ly, lh] = cr.look;
        camera.leadX = (isoX(lx, ly) - isoX(p.x, p.y)) * kk; camera.leadY = (isoY(lx, ly) - lh * VZ - isoY(p.x, p.y)) * kk;
      } else { camera.leadX = 0; camera.leadY = 0; }
    },
    draw(ctx) { drawDunes3D(ctx, cr); },
  };
  void buildDunes3D(dv).catch((e) => console.warn(e));
  world.biome = { ...world.biome, dark: v.sky.night ? 0.42 : 0.06 };   // the Sea of Sand's own darkness (0.58) is for its flat maze: this is daylight
  const lighting = () => {   // the 2D light map: the variant's day or night outside, the dark inside
    world.darkK = cr.inside ? 0.7 : v.sky.night ? 0.5 : 0;
    world.night = cr.inside || !!v.sky.night;
    world.raining = false;
  };
  lighting();

  // ---------------------------------------------------------------- the fights
  const order = (list, n) => { const s = shuffle(list.slice()), out = []; for (let i = 0; i < n; i++) out.push(s[i % s.length]); return out; };
  const campKinds = order(CAMP_KINDS, dv.camps.length);
  const camps = dv.camps.map((c, i) => ({ kind: campKinds[i], label: ENCOUNTERS[campKinds[i]][0], name: c.name, x: c.x, y: c.y, r: c.r, h: c.h, marker: c.marker, i, state: 'idle', t: 0, foes: [], objs: [], marks: [], wave: 0, got: 0, camp: true }));
  if (pyramidOnly) camps.forEach((e) => { e.state = 'done'; });
  const roomKinds = order(ROOM_KINDS, 5);
  const rooms = dv.rooms.map((rm) => {
    if (!rm.room) return null;
    const kind = rm.k === 0 ? null : rm.k === 6 ? 'tombboss' : roomKinds.shift();
    return { kind, label: kind ? ENCOUNTERS[kind][0] : '', name: rm.name, rm, x: rm.cx, y: rm.cy, r: Math.min(rm.x1 - rm.x0, rm.y1 - rm.y0) / 2, h: rm.h, k: rm.k, state: kind ? 'idle' : 'done', t: 0, foes: [], objs: [], marks: [], wave: 0, got: 0 };
  }).filter(Boolean);
  const chamber = dv.chamber;
  for (const s of dv.seals) for (const i of s.tiles) map.block[i] = 1;   // every way on is sealed until its room is won
  if (pyramidOnly) {
    openSeal(0);
    const entranceSeal = dv.seals.find((s) => s.k === 0);
    if (entranceSeal) for (const i of entranceSeal.tiles) map.block[i] = 0;
  }
  if (world.looks) { const ids = world.looks.ids.bind(world.looks); world.looks.ids = () => [...ids(), 'va_crystal', 'eb_m105', 'gold_chalice']; }   // the things to break
  const inRoom = (e, x, y) => x >= e.rm.x0 - 0.2 && x <= e.rm.x1 + 1.2 && y >= e.rm.y0 - 0.2 && y <= e.rm.y1 + 1.2;
  const deepIn = (e, x, y) => x >= e.rm.x0 + 1 && x < e.rm.x1 && y >= e.rm.y0 + 1 && y < e.rm.y1;   // a tile in: clear of the slab's tiles
  const roomIn = (e, x, y) => x >= e.rm.x0 + 0.5 && x <= e.rm.x1 + 0.5 && y >= e.rm.y0 + 0.5 && y <= e.rm.y1 + 0.5;
  const inside = (e) => spotNear(e.x, e.y, 0, Math.max(2, e.r - 1), 60, (x, y) => roomIn(e, x, y));
  const alive = (list) => list.filter((m) => !m.dead && world.creatures.includes(m));

  const run = {
    id: 'sea_of_sand_dunes', type: 'dunes', completed: false, failed: false, active: true, markers: [], route: [], stage: 0, escort: null, routeIndex: 0,
    shrine: { x: gen.start[0], y: gen.start[1], reach: 2, label: pyramidOnly ? v.pyramid.name : biome.name, use() {} },
    variant: v, phase: pyramidOnly ? 'tomb' : 'trek', camps, rooms, top: null, surfaceBoss: null, warnT: 0,
    get campsDone() { return camps.filter((e) => e.state === 'done').length; },
    get roomsDone() { return rooms.filter((e) => e.kind && e.state === 'done').length; },
    get current() { return [...camps, ...rooms].find((e) => e.state === 'active') || null; },
    get title() {
      if (run.completed) return pyramidOnly ? 'The Tomb Is Won' : 'The Sea of Sand Is Won';
      const c = run.current;
      if (c) return c.name + ' — ' + ENCOUNTERS[c.kind][0];
      return run.phase === 'trek' ? 'Win the Waystones' : run.phase === 'surface_boss' ? 'The Sand Guardian' : run.phase === 'chamber' ? 'The Burial Chamber' : 'Down Into the Tomb';
    },
    get description() {
      if (run.completed) return pyramidOnly ? 'A portal burns in the burial chamber. The way on is open.' : 'The Sea of Sand guardian is slain. A portal has opened across the dunes.';
      const c = run.current;
      if (c) return ENCOUNTERS[c.kind][1];
      if (run.phase === 'trek') return `Win every waystone across the dunes (${run.campsDone} of ${camps.length}); then defeat the guardian to open the exit.`;
      if (run.phase === 'surface_boss') return 'Defeat the guardian in the plaza to open the exit portal.';
      if (run.phase === 'chamber') return run.top && run.top.boss ? 'The master of the pyramid has risen.' : 'The burial chamber lies ahead, at the heart of the pyramid.';
      return `Go down through the tomb, room by room (${run.roomsDone} of ${rooms.filter((e) => e.kind).length} won), to the burial chamber.`;
    },
    get hud() {
      const c = run.current, enc = c && ENCOUNTERS[c.kind];
      const total = pyramidOnly ? rooms.filter((e) => e.kind).length + 1 : camps.length + 1;
      const beat = pyramidOnly ? Math.min(total, run.roomsDone + 1) : Math.min(total, run.campsDone + 1);
      let progress = c ? progressOf(c) : run.phase === 'trek' ? `Waystones ${run.campsDone}/${camps.length}` : run.phase === 'surface_boss' ? (run.surfaceBoss?.dead ? 'Guardian defeated' : 'Defeat the guardian') : run.completed ? 'The way on is open' : `Rooms ${run.roomsDone}/${total - 1}`;
      const timer = c && c.limit ? `${Math.max(0, Math.ceil(c.limit - c.t))}s` : '';
      return { title: enc ? c.name : run.title, beat, total, timer, progress };
    },
    /**
     * stand on (`hold`), the nearest relic to break, or back inside the fight's ring when kiting has drawn him out.
     */
    get duty() {
      const c = run.current, p = world.player;
      if (!c || !p) return null;
      const mk = c.marks.find((m) => !m.done);
      if (mk) return { x: mk.x, y: mk.y, reach: 1.1, hold: true, label: 'Stand in the gold circle to dig' };
      const o = alive(c.objs).reduce((a, m) => !a || Math.hypot(m.x - p.x, m.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? m : a, null);
      if (o) return { x: o.x, y: o.y, reach: 1.6, label: 'Breaking the ' + o.name };
      return Math.hypot(p.x - c.x, p.y - c.y) > c.r + 5 ? { x: c.x, y: c.y, reach: c.r * 0.5, label: 'Back to ' + c.name } : null;
    },
    get objective() {
      if (run.completed) return undefined;
      const p = world.player, c = run.current;
      if (c) {
        const mk = c.marks.find((m) => !m.done);
        if (mk) return { x: mk.x, y: mk.y, reach: 1.1 };
        const o = alive(c.objs)[0];
        if (o) return { x: o.x, y: o.y, reach: 1.6 };
        // its own foes, nearest first, else hold its ground for the next wave (never off hunting the far dunes)
        const f = alive(c.foes).filter((m) => m.targetable !== false).reduce((a, m) => !a || Math.hypot(m.x - p.x, m.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? m : a, null);
        return f ? { x: f.x, y: f.y, reach: 1.5 } : { x: c.x, y: c.y, reach: Math.max(1.5, c.r * 0.4) };
      }
      if (run.phase === 'trek') { const e = camps.find((q) => q.state !== 'done'); return e ? { x: e.x, y: e.y, reach: 2.5 } : null; }
      if (run.phase === 'surface_boss') { const b = run.surfaceBoss; return b && !b.dead ? { x: b.x, y: b.y, reach: 1.5 } : null; }
      if (run.phase === 'tomb') {
        const e = rooms.find((q) => q.kind && q.state !== 'done');
        if (e) return { x: e.x, y: e.y, reach: 2 };
        return { x: chamber.cx + 0.5, y: chamber.cy + 6, reach: 2 };
      }
      if (run.phase === 'chamber') { const b = run.top && run.top.boss; return b ? (b.dead ? null : { x: b.x, y: b.y, reach: 1.5 }) : { x: chamber.cx + 0.5, y: chamber.cy + 6, reach: 2 }; }
      return null;
    },
    update(dt) {
      const p = world.player;
      if (!p) return;
      cr.frame(dt);
      tickDunes3D(dt, cr);
      if (p.dead) return;
      for (const e of [...camps, ...rooms]) if (e.state === 'active') tickEnc(e, dt);
      if (run.phase === 'trek') {
        for (const e of camps) if (e.state === 'idle' && Math.hypot(p.x - e.x, p.y - e.y) < e.r - 1) startEnc(e);
        if (run.campsDone === camps.length) startSurfaceBoss();
      } else if (run.phase === 'tomb') {
        for (const e of rooms) if (e.state === 'idle' && deepIn(e, p.x, p.y)) startEnc(e);
        const reg = dv.reg[map.tileIdx(p.x, p.y)];
        if (reg === DREG.chamber) startChamber();
        if (!run.treasury && p.x >= dv.treasury.x0 && p.x <= dv.treasury.x1 + 1 && p.y >= dv.treasury.y0 && p.y <= dv.treasury.y1 + 1) treasury();
      } else if (run.phase === 'surface_boss') {
        if (run.surfaceBoss?.dead && !run.completed) winSurface();
      } else if (run.phase === 'chamber') chamberTick(dt);
      dressing(dt);
    },
  };

  // The Dig uses a hold-to-excavate radius. Keep a persistent ground marker on
  // every cache so the player can see exactly where to stand until each is found.
  world.addHazard({ keep: true, ground: true, draw(ctx) {
    const e = run.current;
    if (!e || e.kind !== 'dig' || e.state !== 'active') return;
    for (const m of e.marks) {
      const px = isoX(m.x, m.y), py = isoY(m.x, m.y), done = m.done;
      const pulse = done ? 0 : 0.88 + Math.sin(G.time * 4.5) * 0.12;
      const color = done ? '#8caa73' : '#ffd05a';
      ctx.save(); ctx.translate(px, py); ctx.scale(1, HH / HW);
      ctx.globalAlpha = done ? 0.46 : 0.78 * pulse;
      ctx.fillStyle = done ? 'rgba(115,155,90,0.12)' : 'rgba(255,190,55,0.15)';
      ctx.beginPath(); ctx.arc(0, 0, 1.1 * HW * 1.41, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = done ? 2 : 2.8;
      ctx.setLineDash(done ? [] : [7, 5]);
      ctx.beginPath(); ctx.arc(0, 0, 1.1 * HW * 1.41, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = done ? 0.55 : 0.9;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 0.3 * HW * 1.41, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke();
      ctx.restore();
    }
  }, update() { return world === G.world; } });

  // ---------------------------------------------------------------- spawning
  function spotNear(x0, y0, r0, r1, tries = 40, keep = null) {
    for (let t = 0; t < tries; t++) {
      const a = rand(0, 6.283), r = rand(r0, r1), x = x0 + Math.cos(a) * r, y = y0 + Math.sin(a) * r, i = map.tileIdx(x, y);
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || !cr.inRegion(x) || (keep && !keep(x, y))) continue;
      if (map.t[i] && !map.block[i] && Math.abs(map.hgt[i] - map.hgt[map.tileIdx(x0, y0)]) < 8 && map.circleFree(x, y, 0.4)) return [x, y];
    }
    return [null, null];
  }
  /** A monster of `arch` (or of the variant's roster) entering by `how` (drop, burrow, teleport, wall) after `delay`. */
  function foe(e, x, y, { arch = pick(DUNE_ROSTER), rank = 'normal', how = 'burrow', delay = 0, look = null, lv = lvl } = {}) {
    if (e && !e.camp && !roomIn(e, x, y)) {   // a room's foes arrive in the room (a radius can reach past its slab)
      const [rx, ry] = inside(e); if (rx == null) return null; x = rx; y = ry;
    }
    const m = makeMonster(world, arch, biome, lv, rank, x, y, 0, look || world.looks.pick(arch));
    world.add(m); m.hunter = true; m.awake = true;
    const from = how === 'wall' ? wallNear(x, y) : null;   // it tears itself out of the nearest wall
    if (how === 'wall' && !from) how = 'burrow';
    if (delay <= 0) enter(m, how, from);
    else { m.targetable = false; m.alpha = 0; let d = delay; m.entering = (t) => { if ((d -= t) <= 0) enter(m, how, from); }; }
    if (e) e.foes.push(m);
    return m;
  }
  function wallNear(x, y) {
    for (let r = 1; r <= 4; r++) for (let a = 0; a < 8; a++) {
      const tx = Math.floor(x + Math.cos(a * 0.785) * r), ty = Math.floor(y + Math.sin(a * 0.785) * r);
      if (tx > 0 && ty > 0 && tx < W - 1 && ty < H - 1 && !map.t[map.tileIdx(tx, ty)] && !map.wet[map.tileIdx(tx, ty)] && cr.inRegion(tx)) return [tx + 0.5, ty + 0.5];
    }
    return null;
  }
  function wave(e, n, { how = 'burrow', r0 = 3, r1 = 8, at = null, arch = null, rank = null } = {}) {
    const p = world.player, [cx, cy] = at || [p.x, p.y];
    for (let k = 0; k < n; k++) {
      const [x, y] = spotNear(cx, cy, r0, r1);
      if (x == null) continue;
      foe(e, x, y, { arch: arch || pick(DUNE_ROSTER), rank: rank || (k === 0 && depth > 8 ? 'champion' : 'normal'), how, delay: k * rand(0.12, 0.3) });
    }
  }
  /** A still object to break (an obelisk, a canopic jar, an egg sac): a monster that never moves, its tick its power. */
  function relic(e, x, y, name, art, tick) {
    const m = makeMonster(world, 'golem', biome, lvl, 'champion', x, y, 0, { art, swap: v.swap, tint: v.tint });
    m.name = name; m.static = true; m.speed = 0; m.maxHp *= 0.9; m.hp = m.maxHp; m.scale = (m.scale || 1) * 1.15; m.awake = true; m.xp *= 0.5;
    m.wardTick = (dt) => { m.moving = false; tick && tick(m, dt); };
    world.add(m); e.objs.push(m);
    burst(x, y, 10, 'arcane', 20, 4);
    return m;
  }
  const progressOf = (e) => {
    switch (e.kind) {
      case 'ambush': case 'sealed': return `Wave ${Math.max(1, e.wave)}/3`;
      case 'obelisks': return `Obelisks ${e.objs.filter((o) => o.dead).length}/${e.objs.length}`;
      case 'canopic': return `Jars ${e.objs.filter((o) => o.dead).length}/${e.objs.length}`;
      case 'nest': return `Egg sacs ${e.objs.filter((o) => o.dead).length}/${e.objs.length}`;
      case 'dig': return `Caches ${e.marks.filter((m) => m.done).length}/${e.marks.length}`;
      case 'oasis': return `Slain ${Math.min(16, e.got)}/16`;
      case 'storm': return e.t < e.limit ? 'Hold out' : 'Kill the storm-rider';
      default: { const n = alive(e.foes).length; return n ? `${n} foes left` : 'Clear'; }
    }
  };

  // ---------------------------------------------------------------- encounters
  function startEnc(e) {
    e.state = 'active'; e.t = 0; e.wave = 0;
    const [nm, desc] = ENCOUNTERS[e.kind];
    UI.centerMsg(e.name.toUpperCase(), nm, 2.6);
    UI.log(`<b style="color:#ffd080">${e.name}</b> — ${desc}`, '#ffe2a0');
    sfx(e.camp ? 'boss' : 'door', 0.5);
    const p = world.player, c = [e.x, e.y], R = e.camp ? e.r : Math.max(4, e.r - 1);
    switch (e.kind) {
      case 'ambush': case 'sealed': e.wave = 1; wave(e, 4 + Math.min(3, depth / 25 | 0), { how: e.kind === 'sealed' ? 'wall' : 'burrow' }); break;
      case 'raiders': {
        for (let k = 0; k < 6 + Math.min(4, depth / 20 | 0); k++) { const [x, y] = spotNear(e.x, e.y, 2, R); if (x != null) foe(e, x, y, { arch: pick(['skeleton', 'archer', 'knight', 'cultist']), how: 'teleport', delay: k * 0.15 }); }
        const [x, y] = spotNear(e.x, e.y, 1, 3); if (x != null) { const cap = foe(e, x, y, { arch: 'knight', rank: 'unique', how: 'drop' }); if (cap) { cap.name = `${v.tint} Raider Captain`; cap.scale = 1.3; } }
        break;
      }
      case 'obelisks': for (let k = 0; k < 3; k++) {
        const a = k / 3 * 6.283 + 0.5, [x, y] = spotNear(e.x + Math.cos(a) * R * 0.6, e.y + Math.sin(a) * R * 0.6, 0, 2.5);
        if (x != null) relic(e, x, y, 'Singing Obelisk', 'va_crystal', (o, dt) => {
          if ((o.pulse = (o.pulse || 0) - dt) > 0) return;
          o.pulse = 4;
          for (const m of alive(e.foes)) if (Math.hypot(m.x - o.x, m.y - o.y) < 8) { m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.12); addEffect(new Ring(m.x, m.y, 0.2, 1, 0.4, v.pyramid.glyph, 2)); }
          addEffect(new Ring(o.x, o.y, 0.3, 8, 0.8, v.pyramid.glyph, 3));
        });
      }
        wave(e, 4, { how: 'burrow', at: c, r1: R }); break;
      case 'storm': e.limit = 34; storm(e); break;
      case 'dig': for (let k = 0; k < 3; k++) {
        const a = k / 3 * 6.283 + rand(0, 1), [x, y] = spotNear(e.x + Math.cos(a) * R * 0.55, e.y + Math.sin(a) * R * 0.55, 0, 2);
        if (x != null) e.marks.push({ x, y, t: 0, done: false });
      }
        wave(e, 3, { at: c, r1: R }); break;
      case 'nest': for (let k = 0; k < 3; k++) {
        const a = k / 3 * 6.283, [x, y] = spotNear(e.x + Math.cos(a) * R * 0.5, e.y + Math.sin(a) * R * 0.5, 0, 2);
        if (x != null) relic(e, x, y, 'Scarab Egg Sac', 'eb_m105', (o, dt) => {
          if ((o.brood = (o.brood || 2) - dt) > 0 || alive(e.foes).length > 10) return;
          o.brood = 5;
          const [sx, sy] = spotNear(o.x, o.y, 0.8, 2.5); if (sx != null) foe(e, sx, sy, { arch: 'beetle', how: 'burrow' });
        });
      }
        wave(e, 5, { arch: 'beetle', at: c, r1: R }); break;
      case 'duel': {
        const [x, y] = spotNear(e.x, e.y, 0.5, 2.5);
        if (x != null) { const ch = foe(e, x, y, { arch: pick(['knight', 'golem', 'scorpion', 'hound']), rank: 'unique', how: 'drop', lv: lvl + 2 }); if (ch) { ch.scale = 1.45; ch.name = `${v.tint} Champion of ${e.name.replace(/^The /, '')}`; e.boss = ch; } }
        wave(e, 2, { rank: 'champion', at: c, r1: 4, how: 'teleport' }); break;
      }
      case 'oasis': e.got = 0; e.spawnT = 0; break;
      case 'guardians': for (let k = 0; k < 4; k++) {
        const rm = e.rm, x = k % 2 ? rm.x1 - 1.5 : rm.x0 + 2.5, y = k < 2 ? rm.y0 + 2.5 : rm.y1 - 1.5;
        const m = foe(e, x, y, { arch: pick(['golem', 'knight']), rank: 'champion', how: 'teleport', delay: 99 });
        if (m) m.entering = null, m.alpha = 1, m.targetable = false, m.static = true, m.dormant = true, m.awake = false, m.hunter = false, m.swap = { sat: 0.1, light: -0.05 };
      }
        e.nextWake = 1.5; break;
      case 'sandfall': e.wave = 1; wave(e, 5, { how: 'drop' }); e.fallT = 2; break;
      case 'canopic': for (let k = 0; k < 4; k++) {
        const rm = e.rm, x = k % 2 ? rm.x1 - 1 : rm.x0 + 2, y = k < 2 ? rm.y0 + 2 : rm.y1 - 1;
        relic(e, x, y, 'Canopic Jar', 'gold_chalice', (o, dt) => {
          if ((o.raise = (o.raise || 5) - dt) > 0 || alive(e.foes).length > 8) return;
          o.raise = 9;
          const [sx, sy] = spotNear(o.x, o.y, 1, 3); if (sx != null) { const m = foe(e, sx, sy, { arch: 'zombie', how: 'burrow' }); if (m) m.name = 'Risen ' + (m.name || 'Mummy'); }
        });
      }
        wave(e, 3, { arch: 'zombie' }); break;
      case 'swarm': e.wave = 1; wave(e, 10, { arch: 'beetle', how: 'wall', r0: 2, r1: 9 }); break;
      case 'priests': {
        for (let k = 0; k < 3; k++) { const [x, y] = spotNear(e.x, e.y, R * 0.5, R); if (x != null) foe(e, x, y, { arch: 'cultist', rank: 'champion', how: 'teleport', delay: k * 0.3 }); }
        wave(e, 4, { arch: pick(['skeleton', 'zombie']), r0: 2, r1: R });
        break;
      }
      case 'tombboss': tombBoss(e); break;
    }
    if (!e.camp) {   // the slab behind closes too: no running back out of a fight
      e.lock = [];
      for (const cor of dv.corridors) if (cor.k === e.k - 1) for (const i of cor.tiles) { const x = i % W, y = (i / W) | 0; if (!inRoom(e, x + 0.5, y + 0.5) && Math.min(Math.abs(x - e.rm.x0), Math.abs(x - e.rm.x1), Math.abs(y - e.rm.y0), Math.abs(y - e.rm.y1)) <= 1) { e.lock.push(i); map.block[i] = 1; } }
      for (const m of world.creatures) if (m.team === 'player' && !m.dead && e.lock.includes(Math.floor(m.y) * W + Math.floor(m.x))) {   // no one shut out
        const [x, y] = spotNear(e.x, e.y, 0.5, 3); if (x != null) { m.x = x; m.y = y; m.path = null; }
      }
      map.flowFrom = [-9, -9];
    }
    area();
  }
  function tickEnc(e, dt) {
    e.t += dt;
    const p = world.player, live = alive(e.foes), objs = alive(e.objs);
    if (!e.camp) for (const m of live) if (!m.entering && !roomIn(e, m.x, m.y)) { const [x, y] = inside(e); if (x != null) { m.x = x; m.y = y; m.path = null; } }
    switch (e.kind) {
      case 'ambush': case 'sealed':
        if (!live.length || e.t > 26 * e.wave) {
          if (e.wave >= 3) { if (!live.length) return finishEnc(e); break; }
          e.wave++; wave(e, 4 + e.wave + Math.min(3, depth / 25 | 0), { how: e.kind === 'sealed' ? (e.wave === 2 ? 'drop' : 'wall') : e.wave === 2 ? 'drop' : 'burrow' });
        }
        break;
      case 'raiders': case 'priests': case 'swarm':
        if (e.kind === 'swarm' && !live.length && e.wave < 3) { e.wave++; wave(e, 9 + e.wave * 2, { arch: 'beetle', how: e.wave === 2 ? 'drop' : 'wall', r0: 2, r1: 9 }); break; }
        if (!live.length) return finishEnc(e);
        break;
      case 'obelisks': case 'nest': case 'canopic':
        if (e.kind === 'obelisks' && objs.length && (e.spawnT = (e.spawnT ?? 12) - dt) <= 0) { e.spawnT = 12; wave(e, 3, { at: [e.x, e.y], r1: e.r, how: 'drop' }); }
        if (!objs.length && !live.length) return finishEnc(e);
        break;
      case 'storm': {
        if (e.t < e.limit) {
          if (!live.length) e.spawnT = Math.min(e.spawnT ?? 3, 0.6); // nothing left to fight in the storm: the next pair now
          if ((e.spawnT = (e.spawnT ?? 3) - dt) <= 0 && live.length < 9) { e.spawnT = 5; wave(e, 2, { how: 'drop', r0: 3, r1: 7 }); }
        } else if (!e.rider) {
          const [x, y] = spotNear(p.x, p.y, 3, 6);
          if (x != null) { const rider = foe(e, x, y, { arch: pick(['golem', 'wraith']), rank: 'unique', how: 'drop', lv: lvl + 1 }); if (rider) { e.rider = rider; rider.name = 'Storm-Rider'; rider.scale = 1.5; } }
        } else if (e.rider.dead && !live.length) { e.storm.end = true; return finishEnc(e); }
        break;
      }
      case 'dig': {
        for (const m of e.marks) {
          if (m.done) continue;
          if (Math.hypot(p.x - m.x, p.y - m.y) < 1.1) {
            m.t += dt;
            if (Math.random() < dt * 8) spawn({ type: 'smoke', x: m.x + rand(-0.4, 0.4), y: m.y + rand(-0.4, 0.4), z: 4, vz: rand(10, 30), life: rand(0.6, 1.2), size: rand(4, 7), size1: 14, color: '#c8a870', alpha: 0.4 });
            if (m.t >= 3.5) { m.done = true; sfx('chest'); sparkle(m.x, m.y, 16, '#ffd060', 16, 0.5); dropChest(world, { x: m.x, y: m.y }, depth); floatText(m.x, m.y, 60, 'Cache unearthed!', '#ffd060', 13); }
          }
        }
        if ((e.spawnT = (e.spawnT ?? 8) - dt) <= 0 && live.length < 7) { e.spawnT = 8; wave(e, 2, { how: 'burrow', r0: 3, r1: 6 }); }
        if (e.marks.every((m) => m.done) && !live.length) return finishEnc(e);
        break;
      }
      case 'duel': if (e.boss && e.boss.dead && !live.length) return finishEnc(e); break;
      case 'oasis': {
        e.got = e.foes.filter((m) => m.dead).length;
        if (!live.length) e.spawnT = Math.min(e.spawnT ?? 0, 0.5);
        if (e.got < 16 && (e.spawnT = (e.spawnT ?? 0) - dt) <= 0 && live.length < 8) { e.spawnT = 3.2; const a = rand(0, 6.283); wave(e, 3, { at: [e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r], r0: 0, r1: 3, how: 'burrow' }); }
        if (e.got >= 16 && !live.length) return finishEnc(e);
        break;
      }
      case 'guardians': {
        const dorm = e.foes.filter((m) => m.dormant && !m.dead);
        if (!live.some((m) => !m.dormant)) e.nextWake = Math.min(e.nextWake, 0.6); // the woken pair cut down: the next stirs at once
        if (dorm.length && (e.nextWake -= dt) <= 0) {
          e.nextWake = 9;
          for (const m of dorm.slice(0, 2)) { m.dormant = false; m.static = false; m.targetable = true; m.awake = true; m.hunter = true; m.swap = null; addEffect(new Ring(m.x, m.y, 0.3, 2.5, 0.6, v.pyramid.glyph, 4)); burst(m.x, m.y, 12, 'arcane', 24, 4); camera.shake(3); sfx('roar', 0.5); }
          wave(e, 2, { how: 'wall' });
        }
        if (!dorm.length && !live.length) return finishEnc(e);
        break;
      }
      case 'sandfall': {
        if ((e.fallT -= dt) <= 0) {
          e.fallT = rand(1.6, 2.6);
          for (let k = 0; k < 2; k++) {
            const [x, y] = k ? spotNear(p.x, p.y, 1.5, 4) : [p.x + rand(-0.6, 0.6), p.y + rand(-0.6, 0.6)];
            if (x == null) continue;
            addEffect(new Telegraph({ kind: 'circle', x, y, r: 1.5, dur: 1.15, color: '#e8c070' }), 'ground');
            setTimeout(() => {
              if (world !== G.world) return;
              smoke(x, y, 10, '#d8b878', 10, 18); burst(x, y, 8, 'phys', 30, 3); sfx('thud', 0.4);
              const q = world.player; if (q && !q.dead && Math.hypot(q.x - x, q.y - y) < 1.6) hit(null, q, q.maxHp * 0.11, 'phys');
              for (const m of alive(e.foes)) if (Math.hypot(m.x - x, m.y - y) < 1.6) hit(null, m, m.maxHp * 0.25, 'phys');
            }, 1150);
          }
        }
        if (!live.length) { if (e.wave >= 3) return finishEnc(e); e.wave++; wave(e, 5 + e.wave, { how: e.wave === 2 ? 'wall' : 'drop' }); }
        break;
      }
      case 'tombboss': if (e.boss && e.boss.dead && !live.length) { world.raid = null; world.boss = null; return finishEnc(e); } break;
    }
  }
  function finishEnc(e) {
    e.state = 'done';
    const where = e.camp ? [e.x, e.y] : [e.x, e.y];
    UI.centerMsg(e.camp ? `${e.name.toUpperCase()} WON` : `${e.name.toUpperCase()}`, e.camp ? `Waystone ${run.campsDone} of ${camps.length}` : 'The slab ahead sinks into the floor', 2.4);
    sfx('gate', 0.6);
    const [cx, cy] = map.randomNear(where[0], where[1], 2);
    world.chests.push({ x: cx, y: cy, opened: false, reach: 1.3, rich: e.kind === 'tombboss' || e.kind === 'duel', use() { if (this.opened) return; this.opened = true; sfx('chest'); sfx('gold'); dropChest(world, this, depth); sparkle(this.x, this.y, 20, '#ffd060', 20, 0.5); } });
    if (e.camp && e.marker) { addEffect(new Column(e.marker[0], e.marker[1], v.pyramid.glyph, 0.8, 30, 260)); burst(e.marker[0], e.marker[1], 18, 'arcane', 24, 5); }
    if (!e.camp) {
      openSeal(e.k);
      const seal = dv.seals.find((s) => s.k === e.k);
      if (seal) setTimeout(() => { for (const i of seal.tiles) map.block[i] = 0; map.touchMinimapTerrain?.(); map.flowFrom = [-9, -9]; }, 1500);
      for (const i of e.lock || []) map.block[i] = 0;
      map.touchMinimapTerrain?.();
    }
    for (const m of alive(e.foes)) m.hunter = true;
    if (G.game?.autosave) G.game.autosave();
    area(); UI.refresh();
  }
  function storm(e) {   // a wall of sand over the waystone: a haze over the view, streaming grit
    e.storm = { t: 0, end: false };
    world.addHazard({ fadeLayer: true, draw(ctx) {
      const s = e.storm, a = clamp(Math.min(s.t / 2, s.end ? 1 - (s.t2 || 0) / 2 : 1), 0, 1) * 0.42, vr = camera.viewRect(200);
      if (a <= 0) return;
      ctx.fillStyle = `rgba(214,176,112,${a})`; ctx.fillRect(vr.x0, vr.y0, vr.x1 - vr.x0, vr.y1 - vr.y0);
    }, update(dt) {
      const s = e.storm; s.t += dt; if (s.end) s.t2 = (s.t2 || 0) + dt;
      const p = world.player;
      if (p && Math.random() < dt * 30) spawn({ type: 'smoke', x: p.x + rand(-9, 3), y: p.y + rand(-9, 3), z: rand(4, 60), vx: 2.2, vy: -0.8, vz: rand(-4, 4), life: rand(0.8, 1.6), size: rand(3, 6), size1: rand(10, 18), color: '#d8b878', alpha: 0.35 });
      return world === G.world && !(s.end && s.t2 > 2);
    } });
    sfx('wind', 0.6);
  }

  // ---------------------------------------------------------------- the surface guardian and the tomb
  function startSurfaceBoss() {
    if (run.phase !== 'trek') return;
    run.phase = 'surface_boss';
    UI.centerMsg('THE LAST WAYSTONE FALLS SILENT', 'The guardian waits at the plaza. Prepare before approaching.', 3.2);
    UI.log('The obelisk trials are complete. The guardian waits at the pyramid plaza; approach when you are ready.', '#ffe2a0');
    const x0 = dv.pyramid.plaza.x0, y0 = dv.pyramid.plaza.y0, x1 = dv.pyramid.plaza.x1, y1 = dv.pyramid.plaza.y1;
    const arena = { cx: dv.pyramid.plazaC[0], cy: dv.pyramid.plazaC[1], x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, gate: { x: -40, y0: -40, y1: -39 } };
    const [artId, tplId, title] = v.bosses[1] || v.bosses[0];
    run.surfaceBoss = boss(arena, artId, tplId, title, 1, 2.1, { dormant: true });
    [run.surfaceBoss.x, run.surfaceBoss.y] = map.randomNear(arena.cx, arena.cy + 1.5, 2);
    area(); UI.refresh();
  }

  function treasury() {
    run.treasury = true;
    const T = dv.treasury;
    UI.centerMsg('THE TREASURY', 'Gold, and something that guards it', 2.4);
    for (let k = 0; k < 2; k++) { const [x, y] = spotNear(T.cx, T.cy, 0.5, 2.5); if (x != null) foe(null, x, y, { arch: pick(['golem', 'knight', 'scorpion']), rank: 'champion', how: 'teleport', delay: k * 0.4 }); }
  }
  function tombBoss(e) {
    const [artId, tplId, title] = v.bosses[1] || v.bosses[0], rm = e.rm;
    const arena = { cx: rm.cx, cy: rm.cy, x: rm.x0, y: rm.y0, w: rm.x1 - rm.x0 + 1, h: rm.y1 - rm.y0 + 1, gate: { x: -40, y0: -40, y1: -39 } };
    const m = boss(arena, artId, tplId, title, 0.5, 2.0);
    e.boss = m; e.foes.push(m);
    UI.log(`<b style="color:#ff8050">${m.name}</b>, ${title}, bars the way down.`, '#ffc0a0');
  }
  function boss(arena, artId, tplId, title, hpK, scale, options = {}) {
    const tpl = RAID_BOSSES.find((b) => b.id === tplId) || pick(RAID_BOSSES.filter((b) => !b.sigs));
    const name = options.name || artName(artId) || tpl.name;
    const m = makeRaidBoss(world, arena, depth, lvl + 3, { tpl: { ...tpl, name, title, adds: DUNE_ROSTER.slice(0, 6) }, art: artId });
    m.scale = scale; m.maxHp *= hpK; m.hp = m.maxHp; m.swap = v.swap;
    m.raid.execT = Infinity;   // no execute timer in the tomb: the descent was the clock
    world.add(m); world.boss = m; world.raid = m.raid;
    [m.x, m.y] = map.randomNear(arena.cx + 0.5, arena.cy + 0.5, 2);
    if (options.dormant) {
      // The surface guardian is revealed by the waystone trials, but stays at its plaza spawn until approached or hit.
      // Raid bosses normally wake when the player enters their arena; this one uses its ordinary aggro radius instead.
      m.duneGuardian = true; m.aggroRange = 9; m.awake = false; m.moving = false;
    } else enter(m, 'burrow');
    UI.centerMsg(name.toUpperCase(), title, 3);
    if (!options.dormant) { sfx('roar', 0.7); camera.shake(6); }
    return m;
  }
  function artName(id) { return ART_BY_ID[id]?.name || id.replace(/^ss_boss_|^ss_/, '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()); }

  // ---------------------------------------------------------------- the burial chamber
  function startChamber() {
    if (run.phase === 'chamber') return;
    run.phase = 'chamber';
    run.top = { t: 0, boss: null, adds: [] };
    UI.centerMsg('THE BURIAL CHAMBER', `The heart of ${v.pyramid.name}`, 3.2);
    UI.log(`<b style="color:#ffc070">The burial chamber.</b> The sarcophagus lid grinds aside.`, '#ffe2a0');
    sfx('boss', 0.6);
    area();
  }
  function chamberTick(dt) {
    const T = run.top;
    T.t += dt;
    if (!T.boss && T.t > 2.6) {
      const [artId, tplId, title] = v.bosses[0];
      const arena = { cx: chamber.cx, cy: chamber.cy, x: chamber.x0, y: chamber.y0, w: chamber.x1 - chamber.x0 + 1, h: chamber.y1 - chamber.y0 + 1, gate: { x: -40, y0: -40, y1: -39 } };
      const actFinale = world.contactTravel && world.contactBossDepth === 50;
      T.boss = boss(arena, actFinale ? 'hv_templar_5' : artId, actFinale ? 'sekhmun' : tplId,
        actFinale ? 'the Exchanged King' : title, 1, 2.6, actFinale ? { name: 'Pharaoh Sekhmun' } : {});
      [T.boss.x, T.boss.y] = map.randomNear(chamber.cx + 0.5, chamber.cy + 2.5, 1.5);
      for (let k = 0; k < 3 + Math.min(4, depth / 25 | 0); k++) { const [x, y] = spotNear(chamber.cx, chamber.cy, 4, 12); if (x != null) T.adds.push(foe(null, x, y, { how: 'burrow', delay: 1 + k * 0.3 })); }
      area();
    }
    if (T.boss && T.boss.dead && !run.completed && T.t > 3) win();
  }
  function win() {
    run.completed = true; run.phase = 'done';
    world.raid = null; world.boss = null;
    UI.centerMsg(`${v.pyramid.name.toUpperCase()} IS WON`, 'A portal opens over the sarcophagus', 3.5);
    sfx('gate');
    let [x, y] = [chamber.cx + 0.5, chamber.cy + 5];
    if (!map.walkable(x, y)) [x, y] = map.randomNear(x, y, 3);
    if (exit) { exit.x = x; exit.y = y; addEffect(new Column(x, y, '#40a0ff', 1.2, 40, 400)); burst(x, y, 30, 'arcane', 30, 5); }
    for (let k = 0; k < 3; k++) {
      const [cx, cy] = map.randomNear(chamber.cx + (k - 1) * 4, chamber.cy - 4, 2);
      world.chests.push({ x: cx, y: cy, opened: false, reach: 1.3, rich: true, ...(pyramidOnly ? { pyramidFinalBossReward: true } : {}), use() { if (this.opened) return; this.opened = true; sfx('chest'); sfx('gold'); dropChest(world, this, depth); sparkle(this.x, this.y, 20, '#ffd060', 20, 0.5); } });
    }
    onSuccess();
    area();
    UI.refresh();
  }
  function winSurface() {
    run.completed = true; run.phase = 'done';
    world.raid = null; world.boss = null;
    UI.centerMsg('THE SEA OF SAND IS WON', 'A portal opens beside the plaza', 3.5);
    sfx('gate');
    let [x, y] = [dv.pyramid.plaza.x0 + 3, dv.pyramid.plazaC[1] + 2];
    if (!map.walkable(x, y)) [x, y] = map.randomNear(dv.pyramid.plazaC[0], dv.pyramid.plazaC[1], 5);
    if (exit) { exit.x = x; exit.y = y; addEffect(new Column(x, y, '#40a0ff', 1.2, 40, 400)); burst(x, y, 30, 'arcane', 30, 5); }
    const [cx, cy] = map.randomNear(dv.pyramid.plazaC[0], dv.pyramid.plazaC[1], 4);
    world.chests.push({ x: cx, y: cy, opened: false, reach: 1.3, rich: true, use() { if (this.opened) return; this.opened = true; sfx('chest'); sfx('gold'); dropChest(world, this, depth); sparkle(this.x, this.y, 20, '#ffd060', 20, 0.5); } });
    onSuccess(); area(); UI.refresh();
  }
  const area = () => HUD.setArea(`Depth ${depth}`, `${pyramidOnly ? biome.name : v.name} · ${run.title}`);

  // Keep the revealed surface guardian marked even when it is outside the minimap's nearby-enemy range.
  cr.mapMarks = () => {
    const b = run.surfaceBoss;
    return run.phase === 'surface_boss' && b && !b.dead ? [[b.x, b.y, '#ff7040', 4, 'Sand Guardian']] : [];
  };

  // ---------------------------------------------------------------- light, dust, sound
  let ambKey = '';
  function dressing(dt) {
    const vr = camera.viewRect(80), p = world.player;
    for (const t of dv.torches) {
      if (tomb(t.x) !== cr.inside) continue;
      const px = isoX(t.x, t.y), py = isoY(t.x, t.y);
      if (px < vr.x0 || px > vr.x1 || py < vr.y0 - 80 || py > vr.y1 + 80) continue;
      const z = (t.h - groundT(t.x, t.y)) * VZ + (t.stand ? BRAZIER_TOP * VZ + 14 : 16);
      if (cr.inside || v.sky.night) addLight(t.x, t.y, t.stand ? 7 : 6 + Math.sin(world.time * 9 + t.x) * 0.3, 0.95, z, cr.inside ? v.pyramid.torch : '#ffb050');
      if (chance(dt * 5)) spawn({ type: 'glow', x: t.x, y: t.y, z, vz: rand(15, 35), life: rand(0.3, 0.6), size: rand(1.5, 3), size1: 0.4, color: chance(0.5) ? v.pyramid.torch : '#fff0a0', add: true });
    }
    if (!cr.inside && chance(dt * 3)) spawn({ type: 'smoke', x: p.x + rand(-12, 6), y: p.y + rand(-12, 6), z: rand(0, 8), vx: Math.cos(v.dune.wind) * 1.4, vy: Math.sin(v.dune.wind) * 1.4, vz: rand(-2, 3), life: rand(1.2, 2.4), size: rand(3, 5), size1: rand(8, 14), color: '#d8c090', alpha: 0.16 });
    const k = cr.inside ? 'sea_of_sand_tomb' : 'sea_of_sand';
    if (k !== ambKey) { ambKey = k; setAmbience(cr.inside ? 'catacombs' : 'sea_of_sand'); }
  }

  world.overworldScenario = run;
  area();
  return run;
}
