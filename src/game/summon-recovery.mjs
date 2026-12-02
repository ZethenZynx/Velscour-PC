import { bodyR } from '../world/map.js';

const INITIAL_COMPONENT_NODES = 14000;
const CHECK_INTERVAL = 1.25;
const MIN_SEPARATION = 0.08;

export function isRecoverableOwnedSummon(summon, world) {
  return !!summon && !!world && summon.world === world && world.player === summon.owner
    && summon.summon === true && summon.team === 'player' && !summon.dead && !summon.expired
    && Number(summon.hp) > 0 && (!summon.life || (summon.lifeT || 0) < summon.life)
    && !summon.static && !summon.ghost && !(summon.voidFly && world.map?.sheer)
    && Number.isFinite(summon.x) && Number.isFinite(summon.y)
    && summon.owner && !summon.owner.dead && summon.owner.world === world;
}

function componentContains(map, start, target, radius, limit = MAX_COMPONENT_NODES) {
  const sx = Math.floor(start[0]), sy = Math.floor(start[1]);
  const tx = Math.floor(target[0]), ty = Math.floor(target[1]);
  if (!map.inb(sx, sy) || !map.inb(tx, ty) || !map.circleFree(start[0], start[1], radius)) return { reachable: false, conclusive: true, visited: 0 };
  const n = map.w * map.h;
  let scratch = map._summonReachScratch;
  if (!scratch || scratch.stamp.length !== n) {
    scratch = map._summonReachScratch = { stamp: new Uint32Array(n), queue: new Int32Array(n), generation: 0 };
  }
  let generation = (scratch.generation + 1) >>> 0;
  if (!generation) { scratch.stamp.fill(0); generation = 1; }
  scratch.generation = generation;
  const source = sy * map.w + sx, goal = ty * map.w + tx;
  if (!map.circleFree(sx + 0.5, sy + 0.5, radius, source)) return { reachable: false, conclusive: true, visited: 0 };
  let head = 0, tail = 1;
  scratch.queue[0] = source; scratch.stamp[source] = generation;
  let visited = 0;
  while (head < tail && visited < limit) {
    const i = scratch.queue[head++]; visited++;
    if (i === goal) return { reachable: true, conclusive: true, visited };
    const x = i % map.w, y = (i / map.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!map.inb(nx, ny)) continue;
      const j = ny * map.w + nx;
      if (scratch.stamp[j] === generation || !map.walkableTile(nx, ny) || (map.hgt && !map.stepOk(i, j))) continue;
      if (!map.circleFree(nx + 0.5, ny + 0.5, radius, i)) continue;
      scratch.stamp[j] = generation; scratch.queue[tail++] = j;
    }
  }
  return { reachable: false, conclusive: head === tail, visited };
}

function occupied(world, summon, x, y, reservations) {
  const r = bodyR(summon);
  if (Math.hypot(x - world.player.x, y - world.player.y) < r + bodyR(world.player) + MIN_SEPARATION) return true;
  for (const c of world.creatures || []) {
    if (c === summon || c.dead || c.world !== world) continue;
    if (Math.hypot(x - c.x, y - c.y) < r + bodyR(c) + MIN_SEPARATION) return true;
  }
  return reservations.some(([rx, ry, rr]) => Math.hypot(x - rx, y - ry) < r + rr + MIN_SEPARATION);
}

function safeDestination(summon, world) {
  const map = world.map, owner = summon.owner, radius = bodyR(summon) + 0.03;
  const now = world.time || 0;
  const claims = world._summonRecoveryClaims;
  const reservations = claims?.time === now ? claims.points : [];
  const seed = Number.isInteger(summon.id) ? summon.id : Math.round(Math.abs(summon.x * 97 + summon.y * 193));
  const startAngle = ((seed % 24) / 24) * Math.PI * 2;
  const candidates = [];
  for (const distance of [1.15, 1.55, 2, 2.5, 3.1, 3.8, 4.6]) {
    for (let i = 0; i < 12; i++) {
      const angle = startAngle + i * Math.PI / 6;
      candidates.push([owner.x + Math.cos(angle) * distance, owner.y + Math.sin(angle) * distance]);
    }
  }
  for (const [x, y] of candidates) {
    if (!map.positionFree(summon, x, y) || occupied(world, summon, x, y, reservations)) continue;
    // A* uses the game's live gate, collision and height rules. A near-owner route is
    // deliberately small; fail closed if the route cannot be established.
    if (!map.findPath(owner.x, owner.y, x, y, 512, radius)) continue;
    if (!world._summonRecoveryClaims || world._summonRecoveryClaims.time !== now) {
      world._summonRecoveryClaims = { time: now, points: [] };
    }
    world._summonRecoveryClaims.points.push([x, y, bodyR(summon)]);
    return [x, y];
  }
  return null;
}

function nearbyClosedDoor(map, x, y) {
  let best = null, bestDistance = Infinity;
  for (const door of map.doors || []) {
    if (door.open === true || door.open > 0) continue;
    const distance = Math.hypot(x - door.x, y - door.y);
    if (distance < bestDistance && distance < 8) { best = door; bestDistance = distance; }
  }
  return best ? { kind: best.kind || 'door', id: best.id || best.design || null, x: best.x, y: best.y, distance: +bestDistance.toFixed(2) } : null;
}

/**
 * Recover only a mobile, living, player-owned summon whose actual collision-aware
 * route to its owner has been blocked for a sustained interval. Search and retries
 * are bounded and throttled across the world; no stats or lifetime are refreshed.
 */
export function recoverStrandedSummon(summon, world, onDiagnostic = null) {
  if (!isRecoverableOwnedSummon(summon, world)) return { status: 'ineligible' };
  const owner = summon.owner, map = world.map;
  if (!map?.findPath || !map?.positionFree || !map?.movementReachable) return { status: 'unsupported-map' };
  const separation = Math.hypot(summon.x - owner.x, summon.y - owner.y);
  const nav = summon.nav;
  const stalled = !!nav && (nav.stuck || 0) >= 2 && separation > 1.1;
  if (!stalled) { summon._summonStrandedSince = null; return { status: 'not-stranded' }; }
  if (summon._summonStrandedSince == null) summon._summonStrandedSince = world.time || 0;
  if ((world.time || 0) - summon._summonStrandedSince < 0.35) return { status: 'confirming' };
  if ((world.time || 0) < (summon._summonRecoveryAfter || 0)) return { status: 'rate-limited' };
  if ((world.time || 0) < (world._summonRecoveryCheckAfter || 0)) return { status: 'world-throttled' };
  world._summonRecoveryCheckAfter = (world.time || 0) + 0.12;
  summon._summonRecoveryAfter = (world.time || 0) + CHECK_INTERVAL;

  const radius = bodyR(summon) + 0.03;
  const route = map.findPath(summon.x, summon.y, owner.x, owner.y, 3000, radius);
  if (route?.length) { summon._summonStrandedSince = null; return { status: 'route-exists', visited: null }; }
  const mapNodes = map.w * map.h;
  const nodeLimit = Math.min(mapNodes, Math.max(INITIAL_COMPONENT_NODES, summon._summonReachNodeLimit || 0));
  const reach = componentContains(map, [summon.x, summon.y], [owner.x, owner.y], radius, nodeLimit);
  if (!reach.conclusive) {
    // Enlarge only after a bounded search proves inconclusive. This supports larger
    // procedural maps without repeatedly doing a full-map flood every frame.
    summon._summonReachNodeLimit = Math.min(mapNodes, nodeLimit * 2);
    return { status: 'search-inconclusive', visited: reach.visited, nodeLimit };
  }
  summon._summonReachNodeLimit = 0;
  if (reach.reachable) { summon._summonStrandedSince = null; return { status: 'route-exists', visited: reach.visited }; }

  const from = { x: summon.x, y: summon.y };
  const before = { hp: summon.hp, maxHp: summon.maxHp, life: summon.life, lifeT: summon.lifeT, cd: summon.cd,
    spellCd: summon.spellCd, atkCd: summon.atkCd, buffs: summon.buffs?.length || 0, debuffs: summon.status ? Object.keys(summon.status).filter((key) => summon.status[key]).sort() : [] };
  const destination = safeDestination(summon, world);
  const diagnostic = (status) => {
    if (status !== 'recovered' && (world.time || 0) < (summon._summonRecoveryDiagnosticAfter || 0)) return;
    if (status !== 'recovered') summon._summonRecoveryDiagnosticAfter = (world.time || 0) + 8;
    onDiagnostic?.({ status, summon, world, from, owner: { x: owner.x, y: owner.y },
    elevationFrom: map.hgt ? map.hgt[map.tileIdx(from.x, from.y)] : null,
    elevationOwner: map.hgt ? map.hgt[map.tileIdx(owner.x, owner.y)] : null,
    gate: nearbyClosedDoor(map, (from.x + owner.x) / 2, (from.y + owner.y) / 2),
    path: { navStuck: nav?.stuck || 0, navNone: !!nav?.none, searchNodes: reach.visited, componentLimit: nodeLimit }, before,
    after: { hp: summon.hp, maxHp: summon.maxHp, life: summon.life, lifeT: summon.lifeT, cd: summon.cd,
      spellCd: summon.spellCd, atkCd: summon.atkCd, buffs: summon.buffs?.length || 0 },
    biome: world.biome?.id || world.biome?.name || null, variant: world.variant?.id || world.biome?.variant || null });
  };
  if (!destination) {
    diagnostic('no-safe-destination');
    return { status: 'no-safe-destination', visited: reach.visited };
  }

  summon.x = destination[0]; summon.y = destination[1];
  summon.moving = false; summon.moveVec = [0, 0]; summon.moveTarget = null;
  summon.nav = null; summon.foe = null; summon.aggro = null; summon.target = null;
  summon.action = null; summon.state = 'idle';
  if (summon.fol) { summon.fol.at = false; summon.fol.go = false; summon.fol.ox = owner.x; summon.fol.oy = owner.y; }
  summon._summonStrandedSince = null;
  summon._summonRecoveryAfter = (world.time || 0) + 0.6;
  diagnostic('recovered');
  return { status: 'recovered', from, to: destination, visited: reach.visited };
}
