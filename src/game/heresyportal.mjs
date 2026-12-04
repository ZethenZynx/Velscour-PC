/** Capture the optional challenge's portal position before the shared player
 * object is moved into the challenge world. */
export function heresyOriginEntryLocation(origin) {
  const x = Number(origin?.player?.x), y = Number(origin?.player?.y);
  if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  const start = origin?.startPos;
  return Array.isArray(start) && Number.isFinite(Number(start[0])) && Number.isFinite(Number(start[1]))
    ? { x:Number(start[0]), y:Number(start[1]) } : null;
}

/** Restore to the recorded location when possible, searching only nearby clear
 * floor if terrain/collision validation rejects the saved coordinate. */
export function heresyOriginReturnPosition(origin, challengeState, findReachableSpot) {
  if (!origin?.map || typeof findReachableSpot !== 'function') return null;
  const saved = challengeState?.returnLocation || challengeState?.progression?.origin || heresyOriginEntryLocation(origin);
  const x = Number(saved?.x), y = Number(saved?.y);
  const anchor = Array.isArray(origin.startPos) && origin.startPos.length >= 2
    ? [Number(origin.startPos[0]), Number(origin.startPos[1])] : [x, y];
  if (!Number.isFinite(x) || !Number.isFinite(y) || !anchor.every(Number.isFinite)) return null;
  return findReachableSpot(origin.map, anchor, x, y, 0, 0.25, 0.42)
    || findReachableSpot(origin.map, anchor, x, y, 6, 0.25, 0.42)
    || findReachableSpot(origin.map, anchor, anchor[0], anchor[1], 6, 0.25, 0.42);
}

/** Position a Sanctum exit beside the final boss's defeat point, using the
 * shared walkability, collision-footprint, and route validator. */
export function placeHeresyExitAtBoss(world, exitPortal, boss, findReachableSpot) {
  if (!world?.map || !exitPortal || !Number.isFinite(Number(boss?.x)) || !Number.isFinite(Number(boss?.y)) ||
      typeof findReachableSpot !== 'function') return null;
  const player = world.player;
  const anchor = Array.isArray(world.startPos) ? world.startPos
    : Number.isFinite(Number(player?.x)) && Number.isFinite(Number(player?.y)) ? [player.x, player.y] : null;
  if (!anchor) return null;
  const point = findReachableSpot(world.map, anchor, Number(boss.x), Number(boss.y), 8, 0.25, 0.42);
  if (!point) return null;
  exitPortal.x = point[0]; exitPortal.y = point[1];
  return point;
}

/** Remove every live interaction surface for a consumed encounter portal. */
export function consumeHeresySanctumPortal(world, portal) {
  if (!world || !portal) return false;
  portal.active = false;
  portal.hidden = true;
  portal.consumed = true;
  portal.use = () => false;
  const index = world.portals?.indexOf(portal) ?? -1;
  if (index >= 0) world.portals.splice(index, 1);
  if (world.player?.interact === portal) world.player.interact = null;
  if (world.player?.moveTarget === portal) { world.player.moveTarget = null; world.player.path = null; }
  portal.challengeWorld = null;
  return true;
}
