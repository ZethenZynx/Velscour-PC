// Screen-space hit areas for world interactables. Kept independent of input state so
// the geometry can be validated without launching the game or a browser.
import { isoX, isoY } from './view.js';

export function chestSpriteHit(c, sx, sy, zoom, tileToScreen) {
  const [cx, cy] = tileToScreen(c.x, c.y);
  const baseY = cy + 12 * zoom;
  return sx >= cx - 29 * zoom && sx <= cx + 29 * zoom &&
    sy >= baseY - 56 * zoom && sy <= baseY + 5 * zoom;
}

/** True when the visible chest and portal pointer regions overlap in the current
 * world projection. Their common zoom/camera transform cancels out. */
export function chestPortalHitboxesSeparate(chest, portal) {
  if (!chest || !portal || !Number.isFinite(chest.x) || !Number.isFinite(chest.y) ||
      !Number.isFinite(portal.x) || !Number.isFinite(portal.y)) return true;
  const dx = isoX(chest.x, chest.y) - isoX(portal.x, portal.y);
  const dy = isoY(chest.x, chest.y) - isoY(portal.x, portal.y);
  return dx - 29 >= 47 || dx + 29 <= -47 || dy - 44 >= 24 || dy + 17 <= -98;
}

function isTreasureChest(chest) {
  return !!chest && typeof chest.use === 'function' && !chest.inert &&
    (chest.type === 'chest' || chest.chestType || chest.completionChestId || chest.rare != null || chest.rich != null || chest.markBonusChest);
}

function activeInteractable(o) {
  return !!o && !o.hidden && !o.opened && typeof o.use === 'function' && Number.isFinite(o.x) && Number.isFinite(o.y);
}

function nearbyWalkableAnchor(map, x, y, radius = 2.5) {
  if (map.walkable(x, y) && map.circleFree(x, y, 0.34)) return [x, y];
  for (let r = 0.25; r <= radius; r += 0.25) {
    let best = null;
    for (let dy = -r; dy <= r + 1e-6; dy += 0.25) for (let dx = -r; dx <= r + 1e-6; dx += 0.25) {
      if (Math.abs(Math.hypot(dx, dy) - r) > 0.18) continue;
      const px = x + dx, py = y + dy;
      if (!map.walkable(px, py) || !map.circleFree(px, py, 0.34)) continue;
      if (!best || Math.hypot(dx, dy) < Math.hypot(best[0] - x, best[1] - y)) best = [px, py];
    }
    if (best) return best;
  }
  return null;
}

/** Find a nearby chest anchor with a clear footprint and a walkable route. This
 * runs only when a chest is created or an interactable layout changes. */
export function findAccessibleChestPosition(world, chest, {
  start = Number.isFinite(world?.player?.x) && Number.isFinite(world?.player?.y)
    ? [world.player.x, world.player.y] : world?.startPos || [world?.player?.x, world?.player?.y],
  maxRadius = 8, step = 0.5, bodyRadius = 0.34, portalClearance = 2.35,
  chestClearance = 1.8, region = null, ignoreChest = chest,
} = {}) {
  const map = world?.map, x = Number(chest?.x), y = Number(chest?.y);
  if (!map || !Number.isFinite(x) || !Number.isFinite(y) || !Array.isArray(start) ||
      !Number.isFinite(start[0]) || !Number.isFinite(start[1]) ||
      typeof map.walkable !== 'function' || typeof map.circleFree !== 'function' || typeof map.findPath !== 'function') return null;
  const otherChests = (world.chests || []).filter((other) => other !== ignoreChest && isTreasureChest(other) && !other.opened && !other.hidden);
  const portals = (world.portals || []).filter((portal) => portal && !portal.hidden && Number.isFinite(portal.x) && Number.isFinite(portal.y));
  const interactables = [...(world.npcs || []), ...(world.interactables || []), ...(world.worldObjects || []),
    ...(world.objectives || []), ...(world.waystones || []), ...(world.map?.doors || [])].filter(activeInteractable);
  const scenery = [...(world.buildings || []).map((building) => ({ ...building, x:building.x ?? building.cx, y:building.y ?? building.cy, _building:true })),
    ...(world.props || []).filter((prop) => prop?.solid || prop?.destructible || prop?.tree)]
    .filter((o) => Number.isFinite(o?.x) && Number.isFinite(o?.y));
  const clearOfInteractables = (px, py) =>
    !portals.some((portal) => Math.hypot(px - portal.x, py - portal.y) < portalClearance || !chestPortalHitboxesSeparate({ x: px, y: py }, portal)) &&
    !otherChests.some((other) => Math.hypot(px - other.x, py - other.y) < chestClearance || !chestPortalHitboxesSeparate({ x: px, y: py }, other)) &&
    !interactables.some((o) => Math.hypot(px - o.x, py - o.y) < Math.max(1.15, Number(o.reach) || 1.4) + 0.35) &&
    !scenery.some((o) => Math.hypot(px - o.x, py - o.y) < (o._building ? 1.2 : Math.max(0.82, Number(o.r) || 0) + 0.35));
  const physicallyValid = (px, py) => map.walkable(px, py) && map.circleFree(px, py, bodyRadius) &&
    (!region || region(px, py)) && clearOfInteractables(px, py);

  // Most generated chests already have a clear, reachable placement. Validate
  // that anchor once and return immediately. Previously the fallback search
  // was entered even for chests behind closed progression gates; every nearby
  // candidate then repeated two bounded A* searches before the caller deferred
  // the unchanged chest. Large Castle maps made that wasted work take seconds.
  if (physicallyValid(x, y)) return map.findPath(start[0], start[1], x, y, 9000, Math.max(0.28, bodyRadius)) ? [x, y] : null;

  const localAnchor = nearbyWalkableAnchor(map, x, y);
  if (!localAnchor) return null;
  const localReachable = typeof map.movementReachable === 'function'
    ? map.movementReachable(localAnchor, Math.max(0.28, bodyRadius)) : null;
  const valid = (px, py) => {
    if (!physicallyValid(px, py)) return false;
    if (localReachable) {
      if (typeof map.movementCanReach === 'function') return map.movementCanReach(localAnchor, [px, py], Math.max(0.28, bodyRadius), localReachable);
      const tx = Math.floor(px), ty = Math.floor(py);
      return !!localReachable[ty * map.w + tx];
    }
    if (!map.findPath(localAnchor[0], localAnchor[1], px, py, 4500, Math.max(0.28, bodyRadius))) return false;
    // Keep recovery inside the chest's local navigable area. This prevents a
    // blocked chest behind a locked gate from being moved to the player side.
    return true;
  };
  if (valid(x, y)) return [x, y];
  const increment = Math.max(0.2, Number(step) || 0.5), limit = Math.max(increment, Number(maxRadius) || 8);
  for (let radius = increment; radius <= limit + 1e-6; radius += increment) {
    let best = null, bestDistance = Infinity;
    for (let dy = -radius; dy <= radius + 1e-6; dy += increment) for (let dx = -radius; dx <= radius + 1e-6; dx += increment) {
      if (Math.abs(Math.hypot(dx, dy) - radius) > increment * 0.72) continue;
      const distance = dx * dx + dy * dy;
      if (distance >= bestDistance || !valid(x + dx, y + dy)) continue;
      best = [x + dx, y + dy]; bestDistance = distance;
    }
    if (best) return best;
  }
  return null;
}

/** Compact evidence captured only on a rejected or recovered placement. */
export function inspectChestPosition(world, chest, point = [chest?.x, chest?.y], { bodyRadius = 0.34, portalClearance = 2.35, chestClearance = 1.8 } = {}) {
  const map = world?.map, [x, y] = point || [];
  if (!map || !Number.isFinite(x) || !Number.isFinite(y)) return { walkable:false, collisionFree:false, reachable:false, reasons:['invalid-position'] };
  const portals = (world.portals || []).filter((p) => p && !p.hidden && Number.isFinite(p.x) && Number.isFinite(p.y));
  const otherChests = (world.chests || []).filter((p) => p !== chest && isTreasureChest(p) && !p.opened && !p.hidden);
  const interactables = [...(world.npcs || []), ...(world.interactables || []), ...(world.worldObjects || []),
    ...(world.objectives || []), ...(world.waystones || []), ...(map.doors || [])].filter(activeInteractable);
  const scenery = [...(world.buildings || []).map((building) => ({ ...building, x:building.x ?? building.cx, y:building.y ?? building.cy, _building:true })),
    ...(world.props || []).filter((prop) => prop?.solid || prop?.destructible || prop?.tree)]
    .filter((o) => Number.isFinite(o?.x) && Number.isFinite(o?.y));
  const walkable = !!map.walkable?.(x, y), collisionFree = !!map.circleFree?.(x, y, bodyRadius);
  const start = Number.isFinite(world.player?.x) && Number.isFinite(world.player?.y) ? [world.player.x, world.player.y] : world.startPos;
  const reachable = Array.isArray(start) && !!map.findPath?.(start[0], start[1], x, y, 9000, Math.max(0.28, bodyRadius));
  const overlap = (items, predicate, kind) => items.filter(predicate).slice(0, 8).map((item) => ({
    kind, id:item.id || item.name || item.type || item.chestType || null,
    position:[item.x,item.y], distance:Number(Math.hypot(x - item.x, y - item.y).toFixed(2)),
  }));
  const overlaps = [
    ...overlap(portals, (p) => Math.hypot(x - p.x, y - p.y) < portalClearance || !chestPortalHitboxesSeparate({ x, y }, p), 'portal'),
    ...overlap(otherChests, (p) => Math.hypot(x - p.x, y - p.y) < chestClearance || !chestPortalHitboxesSeparate({ x, y }, p), 'chest'),
    ...overlap(interactables, (p) => Math.hypot(x - p.x, y - p.y) < Math.max(1.15, Number(p.reach) || 1.4) + 0.35, 'interactable'),
    ...overlap(scenery, (p) => Math.hypot(x - p.x, y - p.y) < (p._building ? 1.2 : Math.max(0.82, Number(p.r) || 0) + 0.35), 'scenery'),
  ];
  const reasons = [];
  if (!walkable) reasons.push('terrain-not-walkable');
  if (!collisionFree) reasons.push('physical-collision');
  if (overlaps.length) reasons.push('interactable-clearance');
  if (!reachable) reasons.push('no-current-navigation-route');
  return { walkable, collisionFree, reachable, elevation:map.levelAt?.(x, y) ?? null,
    overlaps:overlaps.slice(0, 12), reasons };
}

/** Place a chest safely while retaining the original reward object and identity.
 * Failure is reported to the world's existing unified diagnostic recorder; the
 * chest itself remains present for a later retry instead of being discarded. */
export function ensureAccessibleChest(world, chest, options = {}) {
  if (!world || !chest) return { ok: false, moved: false, reason: 'missing-world-or-chest' };
  const original = [chest.x, chest.y];
  const point = findAccessibleChestPosition(world, chest, options);
  if (!point) {
    const originalValidation = inspectChestPosition(world, chest, original, options);
    // A route can be temporarily absent because this reward is intentionally
    // behind a progression gate. Leave a physically clear chest in its room;
    // gate collision remains authoritative and recovery will retry on change.
    if (originalValidation.walkable && originalValidation.collisionFree &&
        !originalValidation.overlaps.length && originalValidation.reasons.includes('no-current-navigation-route')) {
      chest.placementUnresolved = false;
      world.onChestPlacementDiagnostic?.('chest-placement-deferred', {
        chestId:chest.id || chest.endgameChestId || chest.completionChestId || null,
        chestType:chest.chestType || chest.type || 'treasure', environment:world.biome?.id || world.biome?.name || null,
        variant:world.environmentVariant || null, seed:world.environmentTrapSeed ?? world.chestSeed ?? null,
        intended:original, validation:originalValidation, reason:'preserved-progression-gated-room',
      }, 'warning');
      return { ok:true, moved:false, deferred:true, reason:'preserved-progression-gated-room' };
    }
    const details = { chestId: chest.id || chest.endgameChestId || chest.completionChestId || null,
      chestType: chest.chestType || chest.type || 'treasure', environment: world.biome?.id || world.biome?.name || null,
      variant: world.environmentVariant || null, seed: world.environmentTrapSeed ?? world.chestSeed ?? null,
      intended: original, elevation:originalValidation.elevation, validation:originalValidation,
      search:{ maxRadius:options.maxRadius ?? 8, step:options.step ?? 0.5, result:'no-candidate' }, reason: 'no-accessible-candidate' };
    world.onChestPlacementDiagnostic?.('chest-placement-unresolved', details, 'error');
    chest.placementUnresolved = true;
    return { ok: false, moved: false, reason: details.reason };
  }
  const moved = Math.hypot(point[0] - chest.x, point[1] - chest.y) > 1e-5;
  if (moved) {
    const intended = original, intendedValidation = inspectChestPosition(world, chest, intended, options);
    chest.x = point[0]; chest.y = point[1]; chest.placementUnresolved = false;
    if (chest.completionChestId && world.endgameRun?.completionChest?.id === chest.completionChestId) {
      world.endgameRun.completionChest.x = point[0]; world.endgameRun.completionChest.y = point[1];
    }
    world.onChestPlacementDiagnostic?.('chest-placement-recovered', {
      chestId: chest.id || chest.endgameChestId || chest.completionChestId || null,
      chestType: chest.chestType || chest.type || 'treasure', environment: world.biome?.id || world.biome?.name || null,
      variant: world.environmentVariant || null, seed: world.environmentTrapSeed ?? world.chestSeed ?? null,
      intended, intendedValidation, actual: point, finalValidation:inspectChestPosition(world, chest, point, options),
    }, 'warning');
  }
  return { ok: true, moved, point };
}

/** Resolve overlapping chest/portal art by the part actually clicked, rather
 * than always giving either object global priority. */
export function closerChestOrPortal(chest, portal, sx, sy, zoom, tileToScreen) {
  const chestHit = chestSpriteHit(chest, sx, sy, zoom, tileToScreen);
  const portalHit = portalSpriteHit(portal, sx, sy, zoom, tileToScreen);
  if (!chestHit) return portalHit ? 'portal' : null;
  if (!portalHit) return 'chest';
  const [cx, cy] = tileToScreen(chest.x, chest.y), [px, py] = tileToScreen(portal.x, portal.y);
  const z = Math.max(0.1, Number(zoom) || 1);
  const chestScore = ((sx - cx) / (29 * z)) ** 2 + ((sy - (cy - 13.5 * z)) / (30.5 * z)) ** 2;
  const portalScore = ((sx - px) / (47 * z)) ** 2 + ((sy - (py - 37 * z)) / (61 * z)) ** 2;
  return chestScore <= portalScore ? 'chest' : 'portal';
}

/** Score an interactable's actual visible hit region for pointer selection.
 * Lower scores mean the pointer is nearer the center of that region. This lets
 * partially overlapping NPC, chest, and portal artwork remain independently
 * selectable without giving one class a global priority. */
export function interactablePointerScore(object, kind, sx, sy, zoom, tileToScreen, toScreen, tilePoint) {
  if (!object || !Number.isFinite(object.x) || !Number.isFinite(object.y)) return null;
  const z = Math.max(0.1, Number(zoom) || 1);
  if (kind === 'chest') {
    if (!chestSpriteHit(object, sx, sy, z, tileToScreen)) {
      const d = Math.hypot((tilePoint || [])[0] - object.x, (tilePoint || [])[1] - object.y), reach = 0.8;
      return d < reach ? 1 + (d / reach) ** 2 : null;
    }
    const [x, y] = tileToScreen(object.x, object.y);
    return ((sx - x) / (29 * z)) ** 2 + ((sy - (y - 13.5 * z)) / (30.5 * z)) ** 2;
  }
  if (kind === 'portal') {
    if (!portalSpriteHit(object, sx, sy, z, tileToScreen)) {
      const d = Math.hypot((tilePoint || [])[0] - object.x, (tilePoint || [])[1] - object.y);
      const reach = Math.max(0.35, Number(object.reach) || 1.2);
      return d < reach ? 1 + (d / reach) ** 2 : null;
    }
    const [x, y] = tileToScreen(object.x, object.y);
    return ((sx - x) / (47 * z)) ** 2 + ((sy - (y - 37 * z)) / (61 * z)) ** 2;
  }
  if (kind === 'npc' && Array.isArray(object.sbox) && object.sbox.length >= 4 && typeof toScreen === 'function') {
    const [x0, y0, x1, y1] = object.sbox;
    const [ax, ay] = toScreen(x0, y0), [bx, by] = toScreen(x1, y1);
    const left = Math.min(ax, bx) - 4, right = Math.max(ax, bx) + 4;
    const top = Math.min(ay, by) - 4, bottom = Math.max(ay, by) + 4;
    if (sx < left || sx > right || sy < top || sy > bottom) return null;
    const hw = Math.max(1, (right - left) / 2), hh = Math.max(1, (bottom - top) / 2);
    return ((sx - (left + right) / 2) / hw) ** 2 + ((sy - (top + bottom) / 2) / hh) ** 2;
  }
  const [x, y] = tilePoint || [];
  const reach = Math.max(0.35, Number(object.reach) || 1.2);
  const distance = Math.hypot(x - object.x, y - object.y);
  return distance <= reach ? (distance / reach) ** 2 : null;
}

/** The shared pointer decision used by normal mouse interaction. */
export function selectInteractableByPointer(candidates, sx, sy, zoom, tileToScreen, toScreen, tilePoint) {
  let selected = null, best = Infinity;
  const chestVisibleAtPointer = (candidates || []).some((candidate) => candidate?.kind === 'chest' &&
    interactablePointerScore(candidate?.object, 'chest', sx, sy, zoom, tileToScreen, toScreen, tilePoint) != null);
  for (const candidate of candidates || []) {
    // A locked exit may still be clicked in its exposed artwork for feedback,
    // but its inactive hit area must not steal a click on a visible chest.
    if (candidate?.kind === 'portal' && candidate.object?.active === false && chestVisibleAtPointer) continue;
    const score = interactablePointerScore(candidate?.object, candidate?.kind, sx, sy, zoom, tileToScreen, toScreen, tilePoint);
    if (score != null && score < best) { best = score; selected = candidate.object; }
  }
  return selected;
}

export function portalSpriteHit(p, sx, sy, zoom, tileToScreen) {
  const [px, py] = tileToScreen(p.x, p.y);
  // drawPortal renders a 1.3x floor ring (44.2 px radius) and a raised
  // portal whose glow reaches about 94 px above its ground anchor. Include a
  // small margin so the visible outer ring and foot are not dead click zones.
  const scale = Math.max(0.1, Number(zoom) || 1);
  return sx >= px - 47 * scale && sx <= px + 47 * scale &&
    sy >= py - 98 * scale && sy <= py + 24 * scale;
}

export function exitPortalIsOpen(p) {
  return !!(p && !p.hidden && p.active);
}

/** Completed exit artwork wins over overlapping ground-loot labels when clicked. */
export function activeExitSpriteAt(portals, sx, sy, zoom, tileToScreen) {
  return (portals || []).find((p) => p?.type === 'exit' && exitPortalIsOpen(p) &&
    portalSpriteHit(p, sx, sy, zoom, tileToScreen)) || null;
}

export function findNearbyInteractableSpot(x, y, isValid, maxRadius = 5, step = 0.25) {
  for (let radius = step; radius <= maxRadius; radius += step) {
    let best = null, bestDistance = Infinity;
    for (let dy = -radius; dy <= radius + 1e-6; dy += step) for (let dx = -radius; dx <= radius + 1e-6; dx += step) {
      if (Math.abs(Math.hypot(dx, dy) - radius) > step * 0.72) continue;
      const distance = dx * dx + dy * dy;
      if (distance >= bestDistance || !isValid(x + dx, y + dy)) continue;
      best = [x + dx, y + dy]; bestDistance = distance;
    }
    if (best) return best;
  }
  return null;
}

/** Find a portal anchor with enough room for the player and a path from the level start. */
export function findReachableInteractableSpot(map, start, x, y, maxRadius = 10, step = 0.5, bodyRadius = 0.42) {
  const valid = (px, py) => map.walkable(px, py) && map.circleFree(px, py, bodyRadius) &&
    !!map.findPath(start[0], start[1], px, py, 9000, bodyRadius - 0.04);
  if (valid(x, y)) return [x, y];
  return findNearbyInteractableSpot(x, y, valid, maxRadius, step);
}
