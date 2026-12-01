// Spell effects, phase 2b (docs/SPELL_FX.md "Every ability"): orbits, blinks and chains. An orbit reads as one weapon ring:
// each piece drags a motion smear along the circle (a vertical sheet for steel and bone, a tube for spirits, goo and fire),
// split by depth so the far half passes behind the hero (a companion drawn just before him) and the near half in front;
// the pieces sit on contact shadows and light pools on a faint track clipped to the floor; they spiral out on the cast
// and drift out and dissolve at the end. Per kind: bone dust and chips with a soul glimmer (Bone Storm), warm steel
// lances with a glint (Lance Barrier), hollow-eyed violet skull wisps on cyan breath (Totem Transmute), ink smears with one violet rim
// behind his runeblades (Blades of the Fallen), round wobbling goo orbs with a short smear, joined by sagging strands that drip (Viscous Orbs), a mala of
// gold beads and small wooden ones on a cord with a saffron tassel (Orbiting Prayer Beads), rolling wheels of fire
// (Art of the Fire Wheels), and element orbs for the gems' proc. The class-identity orbits (wyrms, shields, rangs,
// chakrams, hammers, daggers, shuriken, notes, the Astronomer's) keep their own looks.
// Blinks and chains: spellfx_orbit_links.js.
import { G } from '../state.js';
import { spawn, screenAngle } from './vfx.js';
import { drawShape } from './shapes.js';
import { SKILLS, CLASS_SKILLS } from '../data/skills.js';
import { glow, hot, star, floorGlow, puffSprite, onFloor, addFx, light, fxN, fxK, noise1, easeOut3, clamp, rand, randi, TAU, isoX, isoY, HW, HH } from './fxkit.js';
import { PAL, SPIRIT, blinkHook, chainHook, wisp } from './spellfx_orbit_links.js';

const PI = Math.PI;
const NRM = (ctx) => { ctx.globalCompositeOperation = 'source-over'; };
const ADD = (ctx) => { ctx.globalCompositeOperation = 'lighter'; };
const BONE = { col: '#e8dcc0', alt: '#7affd0', hot: '#fff6e0', deep: '#1a6a52', body: '#cbbf9f', ink: '#140e08', mote: ['#fff6e0', '#e8dcc0', '#9a8a6a'] }; // ivory, a soul-green glimmer
const STEEL = { col: '#d6cab2', alt: '#e8ecf0', hot: '#fff8e8', deep: '#8a7a60', body: '#b8a890', ink: '#140e0a', mote: ['#fff8e8', '#d6cab2', '#8a7a60'] }; // warm steel
const FIRE = ['#fff8d8', '#ffe070', '#ffb030', '#ff7a18', '#e04408', '#a01a04', '#5a0a02'];
const DUST = ['#a89270', '#7a6a50', '#4a4034'];
const SKIP = new Set(['dragon', 'tshield', 'pshield', 'rang', 'chakram', 'hammer', 'dagger3', 'shuriken', 'planet', 'zodiac', 'accretion']);

/** the orbit's kind (null: not ours) */
function kindOf(ob) {
  if (ob._ofk !== undefined) return ob._ofk;
  const fx = ob.fx || '', sk = ob.o && ob.o.sk ? SKILLS[ob.o.sk] : null;
  let k = null;
  if (ob.shieldVariant || SKIP.has(fx) || fx.startsWith('n_')) k = null;
  else if (fx === 'bone') k = 'bone';
  else if (fx === 'spear' || fx === 'javelin') k = 'spear';
  else if (fx === 'spirit') k = 'spirit';
  else if (fx === 'blade' || fx === 'dkblade' || fx === 'axe') k = 'blade';
  else if (fx === 'blob' || fx === 'acid' || fx === 'blood') k = 'goo';
  else if (fx === 'fireball') k = 'wheel';
  else if (fx === 'orb') k = sk && sk.classId === 'monk' ? 'beads' : 'orb';
  return (ob._ofk = k);
}
function colsOf(ob, k) {
  if (ob._ofc) return ob._ofc;
  const el = ob.el || 'phys', P = PAL[el] || PAL.phys;
  let C = P;
  if (k === 'bone') C = el === 'phys' ? BONE : { ...BONE, alt: P.col, deep: P.deep };
  else if ((k === 'spear' || k === 'blade') && el === 'phys') C = STEEL;
  else if (k === 'spirit') C = el === 'arcane' ? SPIRIT : P;
  return (ob._ofc = C);
}
// what each kind draws: the smear (sheet: a vertical smear; span: radians behind the piece; w: px), its height, emissive
const KIND = {
  bone: { sheet: true, span: 0.55, w: 5, z: 24, lit: false },
  spear: { sheet: true, span: 0.8, w: 7, z: 24, lit: false },
  spirit: { sheet: false, span: 0.85, w: 3.8, z: 26, lit: true },
  blade: { sheet: true, span: 1.0, w: 8, z: 24, lit: false },
  goo: { sheet: false, span: 0.2, w: 5.2, z: 22, lit: true },
  wheel: { sheet: false, span: 1.0, w: 4.6, z: 22, lit: true },
  beads: { sheet: false, span: 0.45, w: 3, z: 26, lit: true },
  orb: { sheet: false, span: 0.9, w: 3.4, z: 24, lit: true },
};

// ---------------------------------------------------------------- life: the cast spirals out, the end drifts out and dissolves
function life(ob) {
  const kin = easeOut3(clamp(ob.t / 0.45, 0, 1)), kout = clamp((ob.dur - ob.t) / 0.5, 0, 1);
  return { kin, kout, vr: ob.rad * (1 + (1 - kout) * 0.35), lag: (1 - kin) * 1.5, A: Math.min(1, kin * 1.4) * kout, ps: (0.55 + 0.45 * kin) * (0.45 + 0.55 * kout) };
}
const angOf = (ob, i, S) => ob.pos[i][2] - S.lag;
const front = (a) => (Math.cos(a) + Math.sin(a) >= 0 ? 1 : 0); // in iso, a point is in front of the hero when cos + sin > 0

// ---------------------------------------------------------------- arcs along the circle, ribbons over them
const WX = new Float32Array(48), WY = new Float32Array(48), WF = new Uint8Array(48);
/** n + 1 points from a - span (tail) to a (head) on the circle r round (sx, sy) at z px (+ dz(f)), with their side */
function arcPts(sx, sy, a, span, r, z, n, dz) {
  for (let i = 0; i <= n; i++) {
    const f = i / n, th = a - span * (1 - f), c = Math.cos(th), s = Math.sin(th), x = sx + c * r, y = sy + s * r;
    WX[i] = isoX(x, y); WY[i] = isoY(x, y) - z - (dz ? dz(f) : 0); WF[i] = c + s >= 0 ? 1 : 0;
  }
}
const OFF = [0, 0];
function offAt(i, n, wf, sheet) {
  const w = wf(i / n);
  if (sheet) { OFF[0] = 0; OFF[1] = -w; return OFF; }
  const a = Math.max(0, i - 1), b = Math.min(n, i + 1), dx = WX[b] - WX[a], dy = WY[b] - WY[a], L = Math.hypot(dx, dy) || 1;
  OFF[0] = (-dy / L) * w; OFF[1] = (dx / L) * w;
  return OFF;
}
/** fill a ribbon over the segments on one side (side < 0: all) from point i0, width wf(f) at each point (f 0 tail .. 1 head).
 *  sheet: a vertical smear (more above the path than below), else a tube along the screen normal */
function ribbon(ctx, n, side, wf, sheet, i0 = 0) {
  let s = i0;
  while (s < n) {
    while (s < n && side >= 0 && WF[s + 1] !== side) s++;
    if (s >= n) break;
    let e = s;
    while (e < n && (side < 0 || WF[e + 1] === side)) e++;
    ctx.beginPath();
    for (let i = s; i <= e; i++) { const o = offAt(i, n, wf, sheet); ctx.lineTo(WX[i] + o[0], WY[i] + o[1]); }
    for (let i = e; i >= s; i--) { const o = offAt(i, n, wf, sheet); ctx.lineTo(WX[i] - o[0], WY[i] - (sheet ? -0.55 * o[1] : o[1])); }
    ctx.fill();
    s = e;
  }
}
/** a tapered line along the points on one side (the bright edge of a smear: up(f) px above the path) */
function edge(ctx, n, side, lw, i0, up = null) {
  ctx.lineCap = 'round';
  for (let i = i0; i < n; i++) {
    if (side >= 0 && WF[i + 1] !== side) continue;
    const w = lw((i + 0.5) / n);
    if (w < 0.4) continue;
    ctx.lineWidth = Math.max(1, Math.round(w * 2) / 2);
    const u0 = up ? up(i / n) : 0, u1 = up ? up((i + 1) / n) : 0;
    ctx.beginPath(); ctx.moveTo(WX[i], WY[i] - u0); ctx.lineTo(WX[i + 1], WY[i + 1] - u1); ctx.stroke();
  }
}

// ---------------------------------------------------------------- the smear behind each piece
function smear(ctx, ob, k, C, S, side, a) {
  const K = KIND[k], s = ob.size * S.ps, sx = ob.src.x, sy = ob.src.y, n = 12, span = K.span * (0.35 + 0.65 * S.kin), A = S.A;
  const w0 = K.w * s, t = ob.t, sd = a * 3.1;
  const prof = (f) => w0 * Math.pow(f, 0.75); // nothing at the tail, full at the piece
  switch (k) {
    case 'bone': case 'spear': case 'blade': {
      arcPts(sx, sy, a, span, S.vr, K.z - 2, n);
      if (k === 'blade') { // void: a dark smear, one bright rim along its top edge
        NRM(ctx); ctx.fillStyle = C.ink; ctx.globalAlpha = 0.55 * A; ribbon(ctx, n, side, (f) => prof(f) + 1, true);
        ADD(ctx); ctx.fillStyle = C.deep; ctx.globalAlpha = 0.6 * A * fxK(); ribbon(ctx, n, side, (f) => prof(f) * 0.7, true, 2);
        ctx.strokeStyle = C.col; ctx.globalAlpha = 0.9 * A; edge(ctx, n, side, (f) => 2.4 * f, 3, prof);
        ctx.strokeStyle = C.hot; ctx.globalAlpha = 0.7 * A; edge(ctx, n, side, (f) => 1 * f, 8, prof);
      } else { // bone dust and steel: a pale smear (normal: matter, not light), a dark hairline under, a hot edge up top
        NRM(ctx); ctx.fillStyle = C.ink; ctx.globalAlpha = 0.16 * A; ribbon(ctx, n, side, (f) => prof(f) + 1.2, true);
        ctx.fillStyle = C.body; ctx.globalAlpha = (k === 'bone' ? 0.42 : 0.5) * A; ribbon(ctx, n, side, prof, true);
        ADD(ctx);
        if (k === 'bone') { ctx.fillStyle = C.deep; ctx.globalAlpha = 0.5 * A * fxK(); ribbon(ctx, n, side, (f) => prof(f) * 0.45, true, 4); }
        ctx.strokeStyle = C.hot; ctx.globalAlpha = 0.8 * A; edge(ctx, n, side, (f) => (k === 'spear' ? 2 : 1.4) * f * f, 4, prof);
      }
      break;
    }
    case 'spirit': { // a wisp of breath that writhes as it trails
      arcPts(sx, sy, a, span, S.vr, K.z, n, (f) => (1 - f) * 5 * noise1(f * 3 + t * 2.4, sd) + Math.sin(f * 7 + t * 9 + sd) * 2 * (1 - f));
      ADD(ctx); ctx.fillStyle = C.deep; ctx.globalAlpha = 0.55 * A * fxK(); ribbon(ctx, n, side, (f) => prof(f) * 1.9, false);
      ctx.fillStyle = C.col; ctx.globalAlpha = 0.42 * A * fxK(); ribbon(ctx, n, side, prof, false, 2);
      ctx.strokeStyle = C.alt; ctx.globalAlpha = 0.7 * A; edge(ctx, n, side, (f) => 1.3 * f, 5);
      break;
    }
    case 'goo': { // a short wet smear, blunt at the back (no thin tail): dark body, a lit lip
      arcPts(sx, sy, a, span, S.vr, K.z, n, (f) => -(1 - f) * 1.5);
      const gp = (f) => w0 * (0.55 + 0.45 * Math.sqrt(f));
      NRM(ctx); ctx.fillStyle = C.ink; ctx.globalAlpha = 0.3 * A; ribbon(ctx, n, side, (f) => gp(f) + 1, false);
      ctx.fillStyle = C.deep; ctx.globalAlpha = 0.5 * A; ribbon(ctx, n, side, gp, false);
      ADD(ctx); ctx.strokeStyle = C.col; ctx.globalAlpha = 0.4 * A * fxK(); edge(ctx, n, side, (f) => 1.2 * f, 2, (f) => gp(f) * 0.5);
      break;
    }
    case 'wheel': { // a comet of fire: lumps cooling from white-yellow at the wheel to red, smoke rising off the tail
      arcPts(sx, sy, a, span, S.vr, K.z, n, (f) => (1 - f) * (1 - f) * 8 + noise1(f * 6 - t * 9, sd) * 2.5 * (1 - f));
      for (let i = 0; i <= n; i++) {
        if (WF[i] !== side) continue;
        const f = i / n, j = noise1(i * 1.7 + t * 11, sd), r = (2.5 + 5.5 * f) * s * (0.8 + 0.35 * j);
        if (f < 0.45) { NRM(ctx); ctx.globalAlpha = 0.22 * A * (1 - f); ctx.drawImage(puffSprite('#2a140c', i % 4), WX[i] - r * 1.4, WY[i] - r * 1.6, r * 2.8, r * 2.8); }
        ADD(ctx);
        glow(ctx, WX[i], WY[i], r * 1.9, FIRE[Math.min(6, 2 + Math.round((1 - f) * 4))], 0.5 * A * Math.pow(f, 0.6));
        if (f > 0.35) hot(ctx, WX[i] + j * 1.5, WY[i] - j, r * 0.85, FIRE[Math.min(6, Math.round((1 - f) * 5))], 0.6 * A * f);
      }
      ADD(ctx); ctx.strokeStyle = '#ffd070'; ctx.globalAlpha = 0.6 * A; edge(ctx, n, side, (f) => 1.6 * f * f, 7);
      break;
    }
    default: { // beads and orbs: a light ribbon
      arcPts(sx, sy, a, span, S.vr, K.z, n);
      ADD(ctx); ctx.fillStyle = C.deep; ctx.globalAlpha = 0.45 * A * fxK(); ribbon(ctx, n, side, (f) => prof(f) * 1.7, false);
      ctx.fillStyle = C.col; ctx.globalAlpha = 0.35 * A * fxK(); ribbon(ctx, n, side, prof, false, 4);
      ctx.strokeStyle = C.hot; ctx.globalAlpha = 0.55 * A; edge(ctx, n, side, (f) => 1 * f, 8);
    }
  }
}

// ---------------------------------------------------------------- pieces of their own: beads, fire wheels
function bead(ctx, X, Y, r, a, C, main) {
  if (main) { ADD(ctx); glow(ctx, X, Y, r * 3.2, C.deep, 0.5 * a); }
  NRM(ctx); ctx.globalAlpha = a;
  ctx.fillStyle = main ? '#2a1404' : '#1a0c04'; ctx.beginPath(); ctx.arc(X, Y + 0.6, r + 0.8, 0, TAU); ctx.fill(); // its dark outline
  ctx.fillStyle = main ? '#e0a030' : '#7a4420'; ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = main ? '#9a5a10' : '#4a2410'; ctx.beginPath(); ctx.arc(X, Y, r, 0.15 * PI, 0.85 * PI); ctx.fill(); // the shaded underside
  ctx.fillStyle = main ? '#fff4c8' : '#d8a070'; ctx.globalAlpha = a * 0.9; ctx.beginPath(); ctx.arc(X - r * 0.35, Y - r * 0.4, Math.max(0.8, r * 0.32), 0, TAU); ctx.fill(); // a glint
  if (main) { ADD(ctx); hot(ctx, X, Y, r * 1.3, C.col, 0.4 * a); }
}
function wheel(ctx, X, Y, av, R, t, a, sd) {
  const dx = -Math.sin(av), dy = Math.cos(av);
  let tx = (dx - dy) * HW, ty = (dx + dy) * HH;
  const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
  const px = (ph, r) => X + tx * Math.cos(ph) * r, py = (ph, r) => Y + ty * Math.cos(ph) * r - Math.sin(ph) * r, spin = -t * 15 + sd;
  NRM(ctx); ctx.globalAlpha = 0.55 * a; ctx.fillStyle = '#1c0804'; // a charred disc and four spokes
  ctx.beginPath(); for (let j = 0; j < 12; j++) { const ph = (j / 12) * TAU; ctx.lineTo(px(ph, R * 0.82), py(ph, R * 0.82)); } ctx.fill();
  ctx.lineCap = 'round';
  for (const [col, w, al, add] of [['#2a0e04', 2, 0.9, false], ['#ff8a24', 1, 0.7, true]]) {
    add ? ADD(ctx) : NRM(ctx); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = al * a;
    ctx.beginPath(); for (let j = 0; j < 4; j++) { const ph = spin + (j * PI) / 2; ctx.moveTo(px(ph, R * 0.2), py(ph, R * 0.2)); ctx.lineTo(px(ph, R * 0.85), py(ph, R * 0.85)); } ctx.stroke();
  }
  ADD(ctx); // the rim burning all round, three flame heads chasing round it, each cooling back along it
  glow(ctx, X, Y, R * 2.2, '#c42a00', 0.4 * a);
  ctx.strokeStyle = '#e04408'; ctx.lineWidth = 2; ctx.globalAlpha = 0.7 * a * fxK();
  ctx.beginPath(); for (let j = 0; j <= 16; j++) { const ph = (j / 16) * TAU; ctx.lineTo(px(ph, R), py(ph, R)); } ctx.stroke();
  for (let h = 0; h < 3; h++) {
    const base = spin + (h * TAU) / 3;
    for (let j = 6; j >= 0; j--) {
      const ph = base + j * 0.26, r = R * (1 + 0.12 * noise1(ph * 2 + t * 6, sd + h)), s = (4.6 - j * 0.5) * (R / 8);
      hot(ctx, px(ph, r), py(ph, r), s, FIRE[Math.min(6, j + 1)], (j ? 0.75 : 0.95) * a);
    }
  }
  hot(ctx, X, Y, 2.5 * (R / 8), '#ffe6a0', 0.8 * a);
}

/** a round wobbling orb of goo: a dark outline, a deep body, a lighter core pooled low, a lit lip underneath, one glint */
function gooOrb(ctx, X, Y, r, t, a, C, sd) {
  const q = Math.sin(t * 7.5 + sd) * 0.09 + Math.sin(t * 12.3 + sd * 2) * 0.04, rx = r * (1 + q), ry = r * (1 - q * 0.9), oy = q * r * 0.5;
  ADD(ctx); glow(ctx, X, Y, r * 2.6, C.deep, 0.45 * a);
  NRM(ctx); ctx.globalAlpha = 0.6 * a; ctx.fillStyle = C.ink; ctx.beginPath(); ctx.ellipse(X, Y + oy + 0.8, rx + 1, ry + 1, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.92 * a; ctx.fillStyle = C.deep; ctx.beginPath(); ctx.ellipse(X, Y + oy, rx, ry, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.75 * a; ctx.fillStyle = C.col; ctx.beginPath(); ctx.ellipse(X + rx * 0.05, Y + oy + ry * 0.22, rx * 0.7, ry * 0.62, 0, 0, TAU); ctx.fill(); // light pooled low in the goo
  ADD(ctx); ctx.strokeStyle = C.alt; ctx.lineWidth = 1; ctx.globalAlpha = 0.55 * a * fxK(); ctx.beginPath(); ctx.ellipse(X, Y + oy, rx - 0.8, ry - 0.8, 0, 0.2 * PI, 0.8 * PI); ctx.stroke(); // the lit lip
  NRM(ctx); ctx.globalAlpha = 0.85 * a; ctx.fillStyle = C.hot; ctx.beginPath(); ctx.ellipse(X - rx * 0.38, Y + oy - ry * 0.42, Math.max(1, rx * 0.22), Math.max(0.8, ry * 0.14), -0.5, 0, TAU); ctx.fill(); // one wet glint
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- one depth pass: the far half (before the hero) or the near half
const ORD = [];
function pass(ctx, ob, side) {
  const k = kindOf(ob), C = colsOf(ob, k), S = life(ob), K = KIND[k], n = ob.pos.length;
  if (!n || S.A <= 0.01) return;
  const sx = ob.src.x, sy = ob.src.y;
  ORD.length = 0;
  for (let i = 0; i < n; i++) { const a = angOf(ob, i, S); if (front(a) === side) ORD.push(i); }
  ORD.sort((i, j) => { const a = angOf(ob, i, S), b = angOf(ob, j, S); return Math.cos(a) + Math.sin(a) - Math.cos(b) - Math.sin(b); });
  if (k === 'beads') cord(ctx, ob, C, S, side);
  if (k === 'goo') strands(ctx, ob, C, S, side);
  for (let i = 0; i < n; i++) smear(ctx, ob, k, C, S, side, angOf(ob, i, S)); // (a smear's far part may sit on the other side)
  for (const i of ORD) {
    const a = angOf(ob, i, S), x = sx + Math.cos(a) * S.vr, y = sy + Math.sin(a) * S.vr, bob = k === 'spirit' ? Math.sin(ob.t * 5 + i * 1.7) * 2.5 : 0;
    const X = isoX(x, y), Y = isoY(x, y) - K.z - bob, s = ob.size * S.ps;
    if (k === 'beads') { bead(ctx, X, Y, 4.6 * s, S.A, C, true); if (i === 0) tassel(ctx, X, Y, s, ob.t, S.A); continue; }
    if (k === 'wheel') { wheel(ctx, X, Y, a, 10 * s, ob.t, S.A, i * 2.3); continue; }
    if (k === 'goo') { gooOrb(ctx, X, Y, 6.2 * s, ob.t, S.A, C, i * 1.9); continue; }
    if (k === 'spirit') { wisp(ctx, X, Y, screenAngle(a + PI / 2), s, C, ob.t, S.A, i * 1.9); continue; }
    if (k === 'spear' && ((ob.t * 2.2 + i * 0.37) % 1) < 0.07) { ADD(ctx); const q = screenAngle(a + PI / 2); star(ctx, X + Math.cos(q) * 14 * s, Y + Math.sin(q) * 14 * s, 7, '#fff8e8', 0.7 * S.A, 0.4); } // a glint runs down each lance in turn
    NRM(ctx); ctx.globalAlpha = 1;
    const ang = k === 'bone' ? ob.t * 9 + i * 2.1 : screenAngle(a + PI / 2 - (k === 'spear' ? 0.55 : 0)); // bones tumble end over end, lances lean out
    drawShape(ctx, ob.fx, X, Y, ang, s * (k === 'bone' ? 0.95 : 1), ob.E, ob.t, ob.o);
  }
  ctx.globalAlpha = 1; NRM(ctx);
}
/** the prayer beads' cord: sagging between the big beads, three small wooden beads strung on each span */
function cord(ctx, ob, C, S, side) {
  const n = ob.pos.length, gap = TAU / n, sx = ob.src.x, sy = ob.src.y, A = S.A, m = 8, s = ob.size * S.ps;
  for (let i = 0; i < n; i++) {
    arcPts(sx, sy, angOf(ob, i, S) + gap, gap, S.vr, 26, m, (f) => -Math.sin(PI * f) * 4 * S.kin);
    ctx.lineCap = 'round';
    NRM(ctx); ctx.strokeStyle = '#2a1404'; ctx.globalAlpha = 0.55 * A; ctx.lineWidth = 2.5;
    ctx.beginPath(); for (let j = 0; j < m; j++) if (WF[j + 1] === side) { ctx.moveTo(WX[j], WY[j] + 0.5); ctx.lineTo(WX[j + 1], WY[j + 1] + 0.5); } ctx.stroke();
    ctx.strokeStyle = '#d8a040'; ctx.globalAlpha = 0.9 * A; ctx.lineWidth = 1;
    ctx.beginPath(); for (let j = 0; j < m; j++) if (WF[j + 1] === side) { ctx.moveTo(WX[j], WY[j]); ctx.lineTo(WX[j + 1], WY[j + 1]); } ctx.stroke();
    for (const j of [2, 4, 6]) if (WF[j] === side) bead(ctx, WX[j], WY[j], 2.3 * s, A, C, false);
  }
}
function tassel(ctx, X, Y, s, t, a) {
  NRM(ctx); ctx.lineCap = 'round'; ctx.lineWidth = 1;
  const sw = Math.sin(t * 5) * 0.35;
  for (let j = -2; j <= 2; j++) {
    const q = sw + j * 0.12, L = (9 + Math.abs(j)) * s;
    ctx.strokeStyle = j % 2 ? '#c85a08' : '#ff9a1a'; ctx.globalAlpha = 0.95 * a;
    ctx.beginPath(); ctx.moveTo(X + j * 0.6, Y + 4 * s); ctx.lineTo(X + Math.sin(q) * L + j * 0.8, Y + 4 * s + Math.cos(q) * L); ctx.stroke();
  }
  ctx.fillStyle = '#e07a10'; ctx.fillRect(Math.round(X - 1.5), Math.round(Y + 3.5 * s), 3, 2);
}
/** goo strands joining each blob to the next: sagging, thinnest in the middle; now and then one snaps */
function strands(ctx, ob, C, S, side) {
  const n = ob.pos.length, gap = TAU / n, sx = ob.src.x, sy = ob.src.y, A = S.A * S.kin, trim = 0.16, m = 10;
  for (let i = 0; i < n; i++) {
    const brk = (ob.t * 0.7 + i * 0.37) % 1;
    if (brk > 0.8) continue;
    const thin = 0.25 + 0.75 * (1 - brk / 0.8);
    arcPts(sx, sy, angOf(ob, i, S) + gap - trim, gap - 2 * trim, S.vr, 22, m, (f) => -Math.sin(PI * f) * 6 * S.kin);
    const wf = (f) => 2.4 * (1 - 0.82 * Math.sin(PI * f) * (1.2 - thin * 0.2)) * thin;
    NRM(ctx); ctx.fillStyle = C.ink; ctx.globalAlpha = 0.4 * A; ribbon(ctx, m, side, (f) => wf(f) + 0.8, false);
    ctx.fillStyle = C.deep; ctx.globalAlpha = 0.75 * A; ribbon(ctx, m, side, wf, false);
    ADD(ctx); ctx.strokeStyle = C.col; ctx.globalAlpha = 0.45 * A * fxK(); edge(ctx, m, side, (f) => wf(f) * 0.4, 0);
  }
}

// ---------------------------------------------------------------- the floor under it (the 'ground' layer: under every body)
function floor(ctx, ob) {
  const k = kindOf(ob), C = colsOf(ob, k), S = life(ob), K = KIND[k], n = ob.pos.length;
  if (!n || S.A <= 0.01) return;
  const sx = ob.src.x, sy = ob.src.y, s = ob.size * S.ps, A = S.A, steel = k === 'blade' || k === 'bone' || k === 'spear';
  onFloor(ctx, sx, sy, S.vr + 0.7, (ctx) => {
    for (let i = 0; i < n; i++) {
      const a = angOf(ob, i, S), x = sx + Math.cos(a) * S.vr, y = sy + Math.sin(a) * S.vr, X = isoX(x, y), Y = isoY(x, y);
      NRM(ctx); ctx.fillStyle = '#000000'; ctx.globalAlpha = 0.24 * A; ctx.beginPath(); ctx.ellipse(X, Y, 6 * s, 3 * s, 0, 0, TAU); ctx.fill(); // a contact shadow
      // a faint track behind it on the floor, in its own material
      arcPts(sx, sy, a, K.span * 0.9 * S.kin, S.vr, 0, 8);
      const tw = (f) => (steel ? 2.6 : 3.2) * s * Math.pow(f, 0.8);
      if (steel) { NRM(ctx); ctx.fillStyle = k === 'blade' ? C.ink : '#2a2014'; ctx.globalAlpha = (k === 'blade' ? 0.28 : 0.14) * A; ribbon(ctx, 8, -1, tw, false); }
      else { ADD(ctx); ctx.fillStyle = k === 'wheel' ? '#c42a00' : C.deep; ctx.globalAlpha = 0.3 * A * fxK(); ribbon(ctx, 8, -1, tw, false); }
      if (K.lit) { ADD(ctx); floorGlow(ctx, X, Y, (k === 'wheel' ? 22 : 16) * s, k === 'wheel' ? '#ff7a18' : C.col, (k === 'wheel' ? 0.34 : 0.24) * A); }
    }
    if (ob.t < 0.55) { // the cast: each piece's spiral out from his feet burnt faintly into the floor
      const g = 1 - ob.t / 0.55;
      ADD(ctx);
      for (let i = 0; i < n; i++) {
        const a = angOf(ob, i, S);
        for (let j = 0; j <= 10; j++) { const f = j / 10, th = a - (1 - f) * 2.2, r = S.vr * f, x = sx + Math.cos(th) * r, y = sy + Math.sin(th) * r; WX[j] = isoX(x, y); WY[j] = isoY(x, y); WF[j] = 1; }
        ctx.fillStyle = k === 'wheel' ? '#ff7a18' : C.col; ctx.globalAlpha = 0.4 * g * fxK(); ribbon(ctx, 10, -1, (f) => 2.6 * Math.sin(PI * Math.min(1, f * 1.1)), false);
      }
    }
  });
  ctx.globalAlpha = 1; NRM(ctx);
}

// ---------------------------------------------------------------- companions: the far half (just before the hero), the floor
// Each ends with its orbit, or as soon as the orbit stops being updated or drawn (a level change filtering the hazards)
class Companion {
  constructor(ob) { Object.assign(this, { ob, u: ob.t, idle: 0, gone: false }); }
  live(dt, w) {
    const ob = this.ob;
    this.idle = dt > 0 && ob.t === this.u ? this.idle + dt : 0;
    this.u = ob.t;
    const on = !ob.dead && !ob.src.dead && ob.t < ob.dur && ob.world === w && this.idle < 0.2 && ob.t - (ob._ofSeen ?? ob.t) < 0.3;
    if (!on) this.gone = true;
    return on;
  }
}
class OrbitBack extends Companion {
  get behind() { return this.ob.src; }
  update(dt) { return this.live(dt, this.world); }
  draw(ctx) { pass(ctx, this.ob, 0); }
}
class OrbitFloor extends Companion {
  update(dt) { return this.live(dt, G.world); }
  draw(ctx) { floor(ctx, this.ob); }
}

// ---------------------------------------------------------------- particles: the cast, the run, the end
function emit(ob, k, C, S) {
  const n = ob.pos.length, sx = ob.src.x, sy = ob.src.y, K = KIND[k];
  const at = (i) => { const a = angOf(ob, i, S); return [sx + Math.cos(a) * S.vr, sy + Math.sin(a) * S.vr, a]; };
  if (!ob._ofS) { // the cast: a puff of the material at his feet, motes flung out along the spiral
    ob._ofS = 1;
    for (let i = 0; i < fxN(10); i++) {
      const a = rand(TAU), v = rand(1.5, 3.2);
      if (k === 'bone' || k === 'spear' || k === 'blade') spawn({ type: 'puff', x: sx, y: sy, z: 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(4, 12), drag: 3, life: rand(0.4, 0.7), size: rand(3, 5), size1: rand(8, 12), ramp: k === 'blade' ? ['#2a1a3a', '#120a1a'] : DUST, v: randi(0, 3), alpha: k === 'blade' ? 0.45 : 0.3, rot: rand(TAU) });
      else spawn({ type: 'ember', x: sx, y: sy, z: rand(10, 30), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(10, 40), drag: 2.5, life: rand(0.35, 0.6), size: rand(0.8, 1.3), ramp: k === 'wheel' ? ['#fff0b0', '#ffa030', '#e04408'] : C.mote, add: true, seed: rand(TAU) });
    }
  }
  if (S.kout < 0.35 && !ob._ofX) { // the end: each piece breaks up in its own material
    ob._ofX = 1;
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i);
      for (let j = 0; j < fxN(3); j++) {
        const a = rand(TAU), v = rand(0.4, 1.2);
        if (k === 'bone') spawn({ type: 'flake', x, y, z: K.z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(10, 40), g: 240, drag: 1, life: rand(0.4, 0.7), size: rand(1.2, 1.8), long: 1.3, rot: rand(TAU), vr: rand(-14, 14), ramp: C.mote });
        else if (k === 'wheel') spawn({ type: 'puff', x, y, z: K.z, vx: Math.cos(a) * v * 0.5, vy: Math.sin(a) * v * 0.5, vz: rand(14, 30), drag: 2, life: rand(0.5, 0.8), size: rand(3, 4), size1: rand(8, 11), ramp: ['#ffb030', '#c42a00', '#3a1a10', '#1a1010'], v: randi(0, 3), alpha: 0.4, rot: rand(TAU) });
        else if (k === 'goo') spawn({ type: 'dot', x, y, z: K.z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(10, 30), g: 280, life: rand(0.35, 0.55), size: rand(1.5, 2.4), size1: 1, color: j % 2 ? C.col : C.deep });
        else if (k === 'blade') spawn({ type: 'puff', x, y, z: K.z, vx: Math.cos(a) * v * 0.5, vy: Math.sin(a) * v * 0.5, vz: rand(6, 18), drag: 2, life: rand(0.4, 0.7), size: rand(3, 4), size1: rand(7, 10), ramp: ['#2a1640', '#0a0610'], v: randi(0, 3), alpha: 0.5, rot: rand(TAU) });
        else spawn({ type: 'ember', x, y, z: K.z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(6, 30), drag: 2, life: rand(0.35, 0.6), size: rand(0.8, 1.3), ramp: C.mote, add: true, seed: rand(TAU) });
      }
    }
  }
  if (ob.t - (ob._ofE ?? -1) < 0.06 || S.A < 0.3) return;
  ob._ofE = ob.t;
  const i = (Math.random() * n) | 0, [x, y, a] = at(i), vt = 1.2; // something sheds off a piece now and then, flung along its way
  const vx = -Math.sin(a) * vt, vy = Math.cos(a) * vt;
  if (k === 'bone') spawn({ type: 'flake', x, y, z: K.z, vx, vy, vz: rand(0, 20), g: 260, drag: 1, life: rand(0.4, 0.6), size: rand(1, 1.5), long: 1.3, rot: rand(TAU), vr: rand(-14, 14), ramp: C.mote });
  else if (k === 'goo') spawn({ type: 'dot', x, y, z: K.z - 3, vx: vx * 0.2, vy: vy * 0.2, vz: -5, g: 300, life: 0.4, size: rand(1.6, 2.4), size1: 1.2, color: C.deep });
  else if (k === 'wheel') spawn({ type: 'ember', x, y, z: K.z + 6, vx: vx * 1.5 + rand(-0.4, 0.4), vy: vy * 1.5 + rand(-0.4, 0.4), vz: rand(20, 50), g: 60, drag: 1.5, life: rand(0.3, 0.5), size: rand(0.8, 1.2), ramp: ['#fff0b0', '#ffa030', '#e04408', '#5a1404'], add: true, seed: rand(TAU) });
  else if (k === 'beads' || k === 'orb' || k === 'spirit') spawn({ type: 'ember', x, y, z: K.z, vx: vx * 0.3, vy: vy * 0.3, vz: rand(8, 24), drag: 1.5, life: rand(0.4, 0.7), size: rand(0.7, 1.1), ramp: C.mote, add: true, seed: rand(TAU) });
  else if (k === 'blade') spawn({ type: 'puff', x, y, z: K.z, vx: vx * 0.3, vy: vy * 0.3, vz: rand(2, 10), drag: 2, life: rand(0.35, 0.55), size: 2.5, size1: 6, ramp: ['#2a1640', '#0a0610'], v: randi(0, 3), alpha: 0.35, rot: rand(TAU) });
}

// ---------------------------------------------------------------- the hook (Orbit.draw: its depth is in front of the hero)
function orbitHook(ctx, ob) {
  const k = kindOf(ob);
  if (!k || !ob.src || !ob.world) return false;
  ob._ofSeen = ob.t;
  const B = ob._ofB, F = ob._ofG;
  if (!B || B.gone || B.world !== ob.world || ob.t - B.u > 0.25) { ob._ofB = new OrbitBack(ob); ob.world.addHazard(ob._ofB); }
  if (!F || F.gone || ob.t - F.u > 0.25) { ob._ofG = new OrbitFloor(ob); addFx(ob._ofG, 'ground'); }
  const C = colsOf(ob, k), S = life(ob);
  if (KIND[k].lit && S.A > 0.05) light(ob.src.x, ob.src.y, S.vr + 1.4, 0.4 * S.A, 24, k === 'wheel' ? '#ff7a18' : C.col);
  emit(ob, k, C, S);
  pass(ctx, ob, 1);
  return true;
}

// ---------------------------------------------------------------- demos (tools/tests/spellfx.js)
function castNamed(p, name, t) {
  const sk = (CLASS_SKILLS[p.classId] || []).find((s) => s.name === name);
  if (!sk) return;
  t = t || p;
  p.castLock = 0; p.cooldowns = {}; p.mana = 99999;
  p.tryUseSkill(sk, t.x, t.y, t);
}
export const DEFS = {
  fx: {
    orbit_ring: {
      name: 'Orbit Ring', cat: 'orbit', cls: 'necromancer', biome: 'catacombs', at: [8, 24, 60], focus: [0.6, -0.4],
      desc: 'Each piece drags a smear along the circle (a vertical sheet of bone dust with a hot top edge and a soul-green glimmer), the far half drawn just before the hero so it passes behind him; contact shadows and a faint scuffed track on the floor (clipped to it); on the cast the pieces spiral out from his feet, at the end they drift out and break into chips.',
      uses: 'Every orbit without a class look: Bone Storm, Lance Barrier, Totem Transmute, Blades of the Fallen, Viscous Orbs, Orbiting Prayer Beads, Art of the Fire Wheels, the gems\' orb proc.',
      demo(w, p, foes) { castNamed(p, 'Bone Storm', foes[0]); },
    },
    orbit_wheels: {
      name: 'Fire Wheels', cat: 'orbit', cls: 'ninja', biome: 'shadow', at: [8, 24, 60], focus: [0.6, -0.4],
      desc: 'Four wheels of fire rolling round him: a charred disc and spokes, three flame heads chasing round each rim cooling white-yellow to red, a smoke-dark trail rising as it cools behind a fire ribbon, scorch light and embers on the floor.',
      uses: 'Art of the Fire Wheels (ninja).',
      demo(w, p, foes) { castNamed(p, 'Art of the Fire Wheels', foes[0]); },
    },
    orbit_beads: {
      name: 'Prayer Beads', cat: 'orbit', cls: 'monk', biome: 'cathedral', at: [8, 24, 60], focus: [0.6, -0.4],
      desc: 'A mala round him: six glowing gold beads on a sagging cord with three small wooden beads on each span, a saffron tassel on the guru bead, gold ribbons behind the big beads, warm light pools on the floor; the cord passes behind him on the far side.',
      uses: 'Orbiting Prayer Beads (monk).',
      demo(w, p, foes) { castNamed(p, 'Orbiting Prayer Beads', foes[0]); },
    },
    blink_spirit: {
      name: 'Spirit Blink', cat: 'orbit', cls: 'totem_master', biome: 'frozen', at: [2, 8, 20], focus: [1.6, -0.4],
      desc: 'His own silhouette shreds into the element band by band (lifted for spirits, torn sideways for wind) toward where he goes; a ghostly ribbon of two wound strands leaps between the points (wind: speed lines with dark hairlines and a gust curl); the bands draw in onto him at the arrival.',
      uses: 'Spirit Walk, Tempest Dash (Zen Dash: ink-brush sweeps) and any blink without a look of its own (not smoke, lightning, feathers or the wormhole).',
      demo(w, p, foes) { castNamed(p, 'Spirit Walk', foes[1] || foes[0]); },
    },
    chain_spirit: {
      name: 'Spirit Chain', cat: 'orbit', cls: 'totem_master', biome: 'void', at: [4, 12, 26], focus: [2.6, -0.4],
      desc: 'A spirit tether leaps target to target: two strands wound round each other, thickest where it bites, a wisp with a face at its head, a soul puff and a pop ring on each target, the tail drawn in after it. Other elements keep the tether in their material (fire flickers, frost stiff, poison and blood sag and drip, shadow an ink cord with a violet thread).',
      uses: 'Spirit Chain and every hero chain that is not lightning or holy.',
      demo(w, p, foes) { castNamed(p, 'Spirit Chain', foes[0]); },
    },
  },
  hooks: { orbit: orbitHook, blink: blinkHook, chain: chainHook },
};
