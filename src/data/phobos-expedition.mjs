export const PHOBOS_EXPEDITION = Object.freeze({
  version: 2,
  // The source city contains 289 patrol enemies, 42 named bosses and 26 chests.
  durationByKeyMs: Object.freeze([3 * 60_000, 6.5 * 60_000, 10.5 * 60_000, 15 * 60_000, 20 * 60_000]),
  completionGraceMs: 5_000,
  checkpointMs: 2_000,
  warningThresholdsMs: Object.freeze([5 * 60_000, 60_000, 10_000]),
  rewardMultipliers: Object.freeze({ chests: 3, treasureImps: 3, gilded: 3, gold: 2, equipment: 2, gems: 2, sigils: 2 }),
  // The restored city already generates hundreds of hostiles and dozens of named bosses;
  // population is not multiplied again because it would create a measurable AI/rendering spike.
  enemyPopulationMultiplier: 1,
});

export function expeditionDurationMs(keyCount) {
  const keys = Math.floor(Number(keyCount));
  if (!Number.isInteger(keys) || keys < 1 || keys > PHOBOS_EXPEDITION.durationByKeyMs.length) return 0;
  return PHOBOS_EXPEDITION.durationByKeyMs[keys - 1];
}

export function expeditionProgressionDepth(character) {
  const depth = (value) => Number.isSafeInteger(Math.floor(Number(value))) ? Math.max(0, Math.floor(Number(value))) : 0;
  const cleared100 = !!(character?.cleared?.[100] || character?.cleared?.['100']);
  const campaign = Math.max(depth(character?.depth), depth(character?.deepest) + 1, 1);
  const endgame = cleared100 ? Math.max(101, depth(character?.endgameHighestUnlockedDepth), campaign) : campaign;
  return Math.max(1, Math.min(1_000_000, endgame));
}

export function createPhobosExpeditionState({ id, seed, keyCount, depth, now = 0, resumed = false, returnState = null, greedLevel = 0, dungeonAffixes = [], heresyIds = [] } = {}) {
  const durationMs = expeditionDurationMs(keyCount);
  if (!durationMs || !Number.isSafeInteger(Number(seed)) || duration(Number(depth)) < 1) return null;
  return {
    version: PHOBOS_EXPEDITION.version, id: String(id || `phobos-${Number(seed).toString(36)}`), seed: Number(seed) >>> 0,
    keyCount: Math.floor(Number(keyCount)), durationMs, remainingMs: durationMs, depth: Math.floor(Number(depth)),
    equipmentTier: equipmentTierAtDepth(depth), greedLevel: Math.max(0, Math.min(5, Math.floor(Number(greedLevel) || 0))),
    dungeonAffixes: [...new Set((Array.isArray(dungeonAffixes) ? dungeonAffixes : []).filter((id) => typeof id === 'string'))],
    heresyIds: [...new Set((Array.isArray(heresyIds) ? heresyIds : []).filter((id) => typeof id === 'string'))],
    bossGroupMembers: {}, completedBossGroupIds: [], bossTierRollGroups: [], status: 'active', started: false, lastTickAt: Math.max(0, Number(now) || 0),
    checkpointAt: Math.max(0, Number(now) || 0), lastWarningMs: durationMs + 1,
    resumed: !!resumed, returnState: returnState && typeof returnState === 'object' ? { depth: Math.max(1, Math.floor(Number(returnState.depth) || 1)), nextBiome: typeof returnState.nextBiome === 'string' ? returnState.nextBiome : null } : null,
    graceRemainingMs: PHOBOS_EXPEDITION.completionGraceMs, defeatedIds: [], openedChestIds: [], lootSnapshot: [], enemySnapshot: [], treasureImpSnapshot: [], seenTiles: [], playerPosition: null, worldTime: 0,
    treasureImpSpawnsRemaining: PHOBOS_EXPEDITION.rewardMultipliers.treasureImps,
    treasureImpSpawnCount: 0, treasureImpSpawnTimer: 12,
    stats: { enemiesDefeated: 0, treasureChestsOpened: 0, treasureImpsDefeated: 0, gildedCreaturesDefeated: 0,
      goldCollected: 0, experienceCollected: 0, equipmentCollected: 0, gemsCollected: 0, sigilStonesCollected: 0, otherRewardsCollected: 0, tilesExplored: 0 },
  };
}

export function normalizePhobosExpeditionState(value) {
  if (!value || ![1, PHOBOS_EXPEDITION.version].includes(value.version) || !['active', 'grace'].includes(value.status)) return null;
  const durationMs = expeditionDurationMs(value.keyCount);
  if (!durationMs || !Number.isSafeInteger(Number(value.seed)) || !Number.isSafeInteger(Number(value.depth)) || value.depth < 1) return null;
  const stats = Object.fromEntries(Object.keys(createPhobosExpeditionState({ ...value, now: 0 })?.stats || {}).map((key) =>
    [key, Math.max(0, Math.floor(Number(value.stats?.[key]) || 0))]));
  const bossGroupMembers = value.bossGroupMembers && typeof value.bossGroupMembers === 'object' ? Object.fromEntries(Object.entries(value.bossGroupMembers)
    .filter(([id, members]) => typeof id === 'string' && Array.isArray(members)).map(([id, members]) => [id, [...new Set(members.filter((member) => typeof member === 'string'))]])) : {};
  return { ...value, version: PHOBOS_EXPEDITION.version, seed: Number(value.seed) >>> 0, durationMs, remainingMs: Math.max(0, Math.min(durationMs, Number(value.remainingMs) || 0)),
    keyCount: Math.floor(Number(value.keyCount)), depth: Math.floor(Number(value.depth)), status: value.status,
    greedLevel: Math.max(0, Math.min(5, Math.floor(Number(value.greedLevel) || 0))),
    dungeonAffixes: Array.isArray(value.dungeonAffixes) ? [...new Set(value.dungeonAffixes.filter((id) => typeof id === 'string'))] : [],
    heresyIds: Array.isArray(value.heresyIds) ? [...new Set(value.heresyIds.filter((id) => typeof id === 'string'))] : [],
    bossGroupMembers, completedBossGroupIds: Array.isArray(value.completedBossGroupIds) ? [...new Set(value.completedBossGroupIds.filter((id) => typeof id === 'string'))] : [],
    bossTierRollGroups: Array.isArray(value.bossTierRollGroups) ? [...new Set(value.bossTierRollGroups.filter((id) => typeof id === 'string'))] : [],
    treasureImpSpawnsRemaining: Math.max(0, Math.min(PHOBOS_EXPEDITION.rewardMultipliers.treasureImps, Math.floor(Number(value.treasureImpSpawnsRemaining) || 0))),
    treasureImpSpawnCount: Math.max(0, Math.floor(Number(value.treasureImpSpawnCount) || 0)),
    treasureImpSpawnTimer: Math.max(0, Math.min(600, Number(value.treasureImpSpawnTimer) || 0)),
    returnState: value.returnState && typeof value.returnState === 'object' ? { depth: Math.max(1, Math.floor(Number(value.returnState.depth) || 1)), nextBiome: typeof value.returnState.nextBiome === 'string' ? value.returnState.nextBiome : null } : null,
    lastTickAt: 0, checkpointAt: 0, stats,
    defeatedIds: Array.isArray(value.defeatedIds) ? [...new Set(value.defeatedIds.filter((id) => typeof id === 'string'))].slice(-5000) : [],
    openedChestIds: Array.isArray(value.openedChestIds) ? [...new Set(value.openedChestIds.filter((id) => typeof id === 'string'))].slice(-500) : [],
    lootSnapshot: Array.isArray(value.lootSnapshot) ? value.lootSnapshot.slice(0, 4000) : [],
    enemySnapshot: Array.isArray(value.enemySnapshot) ? value.enemySnapshot.filter((e) => typeof e?.id === 'string' && Number.isFinite(e.x) && Number.isFinite(e.y)).slice(0, 5000) : [],
    treasureImpSnapshot: Array.isArray(value.treasureImpSnapshot) ? value.treasureImpSnapshot.filter((imp) => typeof imp?.id === 'string' && typeof imp.variant === 'string' && Number.isFinite(imp.x) && Number.isFinite(imp.y)).slice(0, 8) : [],
    seenTiles: Array.isArray(value.seenTiles) ? value.seenTiles.filter((i) => Number.isSafeInteger(i) && i >= 0).slice(0, 70_176) : [],
  };
}

/** Turn a fatal expedition failure into a compact, non-resumable character receipt. */
export function failPhobosExpedition(run, reason = 'character-death') {
  if (!run || !['active', 'grace'].includes(run.status)) return null;
  run.status = 'failed';
  run.failureReason = String(reason || 'unknown').slice(0, 48);
  run.graceRemainingMs = 0;
  run.lootSnapshot = [];
  run.enemySnapshot = [];
  run.treasureImpSnapshot = [];
  run.completed = false;
  return {
    status: 'failed', reason: run.failureReason,
    keysSpent: Math.max(0, Math.floor(Number(run.keyCount) || 0)),
    remainingMs: Math.max(0, Math.floor(Number(run.remainingMs) || 0)),
    depth: Math.max(1, Math.floor(Number(run.depth) || 1)),
    stats: Object.fromEntries(Object.keys(run.stats || {}).map((key) => [key, Math.max(0, Math.floor(Number(run.stats[key]) || 0))])),
  };
}

export function tickPhobosExpedition(run, now, paused = false) {
  if (!run || !['active', 'grace'].includes(run.status)) return { changed: false, expired: false, warnings: [] };
  const time = Math.max(0, Number(now) || 0), previous = Math.max(0, Number(run.remainingMs) || 0);
  if (!run.started || !Number.isFinite(Number(run.lastTickAt)) || Number(run.lastTickAt) <= 0) {
    run.started = true; run.lastTickAt = time; run.resumed = false;
    return { changed: true, expired: false, warnings: [] };
  }
  if (paused) { run.lastTickAt = time; return { changed: false, expired: false, warnings: [] }; }
  const last = Number.isFinite(Number(run.lastTickAt)) ? Number(run.lastTickAt) : time;
  const delta = Math.max(0, time - last);
  run.lastTickAt = time;
  if (run.status === 'active') run.remainingMs = Math.max(0, previous - delta);
  else run.graceRemainingMs = Math.max(0, (Number(run.graceRemainingMs) || PHOBOS_EXPEDITION.completionGraceMs) - delta);
  const warnings = PHOBOS_EXPEDITION.warningThresholdsMs.filter((threshold) => previous > threshold && run.remainingMs <= threshold);
  const expired = run.status === 'active' && previous > 0 && run.remainingMs <= 0;
  if (expired) run.status = 'grace';
  return { changed: delta > 0 || expired, expired, graceFinished: run.status === 'grace' && run.graceRemainingMs <= 0, warnings };
}

export function addPhobosExpeditionStat(run, key, amount = 1) {
  if (!run?.stats || !Object.hasOwn(run.stats, key)) return 0;
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  run.stats[key] += add;
  return add;
}

export function capturePhobosExpeditionWorld(run, world, player) {
  if (!run || !world?.phobosExpedition || !player) return false;
  run.defeatedIds = [...new Set([...(run.defeatedIds || []), ...(world.creatures || [])
    .filter((enemy) => enemy.dead && enemy.phobosExpeditionId).map((enemy) => enemy.phobosExpeditionId)])].slice(-5000);
  run.openedChestIds = [...new Set([...(run.openedChestIds || []), ...(world.chests || [])
    .filter((chest) => chest.opened && chest.phobosExpeditionChestId).map((chest) => chest.phobosExpeditionChestId)])].slice(-500);
  run.lootSnapshot = (world.loot || []).filter((loot) => loot && !loot._lootRemoved && typeof loot.kind === 'string')
    .map((loot) => ({ x: loot.x, y: loot.y, z: loot.z, vx: loot.vx, vy: loot.vy, vz: loot.vz,
      kind: loot.kind, amount: loot.amount, item: loot.item ? JSON.parse(JSON.stringify(loot.item)) : null,
      t: loot.t, dropped: !!loot.dropped, fades: loot.fades }))
    .filter((loot) => Number.isFinite(loot.x) && Number.isFinite(loot.y)).slice(0, 4000);
  run.seenTiles = (Array.isArray(world.map?.seen) || ArrayBuffer.isView(world.map?.seen))
    ? Array.from(world.map.seen, (v, i) => v ? i : -1).filter((i) => i >= 0).slice(0, 70176) : [];
  run.enemySnapshot = (world.creatures || []).filter((enemy) => enemy.phobosExpeditionId).map((enemy) => ({
    id: enemy.phobosExpeditionId, x: enemy.x, y: enemy.y, hp: enemy.hp, dead: !!enemy.dead,
    awake: !!enemy.awake, rank: enemy.rank, affixes: Array.isArray(enemy.affixes) ? [...enemy.affixes] : [],
  })).slice(0, 5000);
  run.treasureImpSnapshot = (world.happen?.imps || []).filter((imp) => imp.phobosExpeditionId && !imp.dead).map((imp) => ({
    id: imp.phobosExpeditionId, variant: imp.impVariant, x: imp.x, y: imp.y, hp: imp.hp, maxHp: imp.maxHp,
    impGoldReserve: imp.impGoldReserve, impGoldOriginalReserve: imp.impGoldOriginalReserve, impGoldModifier: imp.impGoldModifier,
    impGoldForfeited: !!imp.impGoldForfeited, impLeft: imp.impLeft, impDiscovered: !!imp.impDiscovered,
    impEscapeWarned: !!imp.impEscapeWarned, impTrailTimer: imp.impTrailTimer, impTrailGemDrops: imp.impTrailGemDrops,
    impMovementPattern: imp.impMovementPattern, impPatternTimer: imp.impPatternTimer, impPatternSign: imp.impPatternSign,
  })).slice(0, 8);
  run.playerPosition = [Number(player.x) || 0, Number(player.y) || 0];
  run.worldTime = Math.max(0, Number(world.time) || 0);
  return true;
}

function duration(value) { return Number.isFinite(Number(value)) ? Number(value) : 0; }
import { equipmentTierAtDepth } from './items.js';
