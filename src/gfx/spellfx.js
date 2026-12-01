// The spell effects pass (docs/SPELL_FX.md): 60 particle effects for heroes and monsters, and the hooks that attach
// them to skills, projectiles, beams, novas, zones, walls, deaths, statuses and monster moves. Each effect lives in a
// themed file (spellfx_storm.js, spellfx_fire.js, spellfx_beam.js, spellfx_arcane.js, spellfx_foe.js) that registers:
//  - FX[id]: the effect's showcase entry { name, cat, desc, uses, demo(world, hero, foes), at: [frames], cls, biome }
//    (tools/tests/spellfx.js shoots every one frame by frame);
//  - SKILL['Skill Name'] (or 'class:Skill Name'): the skill's handlers, all optional:
//      fx                       the projectile / zone fx name to fly instead of the skill's own (look only)
//      cast(p, sk, L, tx, ty, c) true: replaces the kind's cast; false: the cast failed; undefined: adds to it
//                               (c: { dmg, area, o, el, E, vis, ang, echo })
//      blast(x, y, r, el, fx, opts) an explosion of this skill: true = drawn here instead of explosionFx's own
//      nova(nw)                 a NovaWave of this skill was made: true = its default rings and particles skipped
//      projTick(pr, dt)         every frame of its projectiles
//      beamHit(bm, sx, sy, ex, ey) an instant beam's line: true = drawn here;  beamTick(bm, dt) / beamDraw(ctx, bm, ax, ay, bx, by)
//      chainBolt(x0, y0, z0, x1, y1, z1, color, i) one hop of a chain: true = drawn here
//      areaTick(ar, dt) / areaDraw(ctx, ar)  zones, wall segments and cyclones: true = the default look skipped
//      wall(p, segs, info)      a wall was raised (segs: its Area segments)
//      delayedTick(d, dt) / delayedDraw(ctx, d)  a telegraphed blast (Meteor ...): true = default skipped
//      rainStart(rn)            a rain's first drawn frame (its telegraph starts on the cast frame)
//      rainDraw(ctx, rn, f, x, y)  one falling piece of a rain: true = drawn here
//      erupt(fs, x, y)          one step of a fissure: true = default skipped
//      strike(x, y, E, p, i)    one strike of a strike skill: true = default skipped
//      blink(p, x0, y0, x1, y1) a blink: true = default puffs skipped
//      curse(x, y, r, E, p)     a curse landed: true = default ring and sigil skipped
//      auraDraw(ctx, au)        a buff's aura each frame: true = default ring skipped
//  - phase 2b family hooks (fxGen: a skill's own handler of the same name first, then HOOKS[name]):
//      orbit(ctx, ob)           an Orbit's pieces each frame (ob.pos [[x, y, a]], ob.fx, ob.E, ob.t, ob.rad, ob.size): true = default pieces skipped
//      trap(ctx, tr)            a Trap each frame (tr.x/y/t/arm/fx/E/r): true = default look skipped
//      trapSpring(tr, tgt)      a Trap went off (its damage and explosion follow): true = the spike trap's default shards skipped
//      corpse(p, c, el, fx, area) a corpse is blown up (its damage / projectiles follow): true = default blood spray, gibs and pool skipped
//      beamTick(bm, dt) / beamDraw(ctx, bm, ax, ay, bx, by, ex, ey)  a channelled line beam's particles / its line (per end)
//      coneDraw(ctx, bm)        a channelled breath cone each frame (bm.ends [[ex, ey, a]], bm.len, bm.el, bm.fx); its particles go through beamTick
//      beamHit(bm, ox, oy, ex, ey, oz)  an instant line beam: true = drawn here
//  - HOOKS: lists the generic effects join: blast (by element / fx), death, status, foe (monster moves), elite.
import { G } from '../state.js';
import { SKILLS } from '../data/skills.js';

export const FX = {};
export const SKILL = {};
export const SHAPES = {}; // projectile looks by fx name: { draw(ctx, x, y, a, s, E, t, extra), trail(x, y, z, E, dt, s) }
export const HOOKS = { blast: [], death: [], status: [], foe: [], elite: [], area: [], delayed: [], chain: [], hit: [],
  // the families every class shares (phase 2: docs/SPELL_FX.md "Every ability"): a skill's own handler of the same name
  // is asked first (fxGen), then these, then the game's default look
  melee: [], buffCast: [], aura: [], heal: [], summonCast: [], leapTick: [], dashTick: [], dashHit: [], nova: [], erupt: [], rainStart: [], rainDraw: [], strike: [], curse: [], blink: [],
  // phase 2b: orbits, traps, corpses, channelled beams and breath cones (see the header for their arguments)
  orbit: [], trap: [], trapSpring: [], corpse: [], beamTick: [], beamDraw: [], coneDraw: [], beamHit: [] };

/** the handlers of a skill (object or id), or null */
export function spellOf(sk) {
  if (!sk) return null;
  if (typeof sk === 'string') sk = SKILLS[sk];
  if (!sk) return null;
  return SKILL[sk.classId + ':' + sk.name] || SKILL[sk.name] || null;
}
const on = () => !(G.settings && G.settings.spellFx === false);
export const spellOn = on;

// ---------------------------------------------------------------- dispatch (called from the game's own code)
export function fxCast(p, sk, L, tx, ty, c) {
  const H = on() && spellOf(sk);
  return H && H.cast ? H.cast(p, sk, L, tx, ty, c) : undefined;
}
export function fxFor(sk, fx) { const H = on() && spellOf(sk); return H && H.fx ? H.fx : fx; }
/** explosionFx's hook: the skill's own blast, else a generic one for its element / fx */
export function fxBlast(x, y, r, el, fx, opts) {
  if (!on()) return false;
  const H = opts && opts.sk ? spellOf(opts.sk) : null;
  if (H && H.blast && H.blast(x, y, r, el, fx, opts)) return true;
  for (const f of HOOKS.blast) if (f(x, y, r, el, fx, opts || {})) return true;
  return false;
}
/** one hop of a chain (chainHit): the skill's own bolt, else a generic one for its element; true = drawn */
export function fxChain(x0, y0, z0, x1, y1, z1, color, i, el, o) {
  if (!on()) return false;
  const H = o && o.sk ? spellOf(o.sk) : null;
  if (H && H.chainBolt && H.chainBolt(x0, y0, z0, x1, y1, z1, color, i)) return true;
  for (const f of HOOKS.chain) if (f(x0, y0, z0, x1, y1, z1, color, i, el, o || {})) return true;
  return false;
}
export function fxDeath(tgt, src, info) {
  if (!on()) return false;
  for (const f of HOOKS.death) if (f(tgt, src, info)) return true;
  return false;
}
/** a blow landed (combat.hit, after the damage, when its effects show): looks only */
export function fxHit(src, tgt, dmg, el, o) { if (on()) for (const f of HOOKS.hit) f(src, tgt, dmg, el, o); }
export function fxStatus(c, dt) { if (on()) for (const f of HOOKS.status) f(c, dt); }
/** a monster's move: kind 'sweep' | 'boss_beam' | 'runes' | 'blink' | 'phase' | 'summon' | 'windup' ...; true = drawn here */
export function fxFoe(kind, m, a) {
  if (!on()) return false;
  for (const f of HOOKS.foe) if (f(kind, m, a)) return true;
  return false;
}
export function fxElite(m, dt) { if (on() && m.affixes && m.affixes.length) for (const f of HOOKS.elite) f(m, dt); }
/** generic zones (by fx/element) for areas no skill claims: true = default skipped */
export function fxArea(ar, dt) {
  if (!on()) return false;
  if (ar.H && ar.H.areaTick) return ar.H.areaTick(ar, dt);
  for (const f of HOOKS.area) if (f(ar, dt)) return true;
  return false;
}
export function fxDelayed(d, ctx) {
  if (!on()) return false;
  if (d.H && d.H.delayedDraw && d.H.delayedDraw(ctx, d)) return true;
  for (const f of HOOKS.delayed) if (f(ctx, d)) return true;
  return false;
}
export function fxShape(ctx, fx, x, y, a, s, E, t, extra) {
  const S = SHAPES[fx];
  if (!S || !on()) return false;
  S.draw(ctx, x, y, a, s, E, t, extra || {});
  return true;
}
export function fxTrail(fx, x, y, z, E, dt, s) {
  const S = SHAPES[fx];
  if (!S || !on()) return false;
  if (S.trail) S.trail(x, y, z, E, dt, s);
  return true;
}

/** a family hook: the skill's own handler `name` (sk: object or id, or null), then HOOKS[name]; true = drawn here */
export function fxGen(name, sk, ...args) {
  if (!on()) return false;
  const H = sk ? spellOf(sk) : null;
  if (H && H[name] && H[name](...args)) return true;
  const L = HOOKS[name];
  if (L) for (const f of L) if (f(...args)) return true;
  return false;
}

/** registration, from the themed files */
export function register({ fx = {}, skill = {}, shapes = {}, hooks = {} }) {
  Object.assign(FX, fx); Object.assign(SKILL, skill); Object.assign(SHAPES, shapes);
  for (const k in hooks) HOOKS[k].push(...[].concat(hooks[k]));
}
