// Event-driven Infinite Endgame objectives and hidden performance scoring.
// No enemy/object scans are performed per frame; only the frozen final run
// counters are evaluated when both required objectives are satisfied.
import { AWARD_FAMILIES, SECRET_AWARDS, UNRANKED_AWARD, AWARD_RANK_THRESHOLDS } from '../data/endgame-awards.js';
import { AWARD_METRIC_THRESHOLDS } from '../data/endgame-award-scoring.js';
import { endgameRunConfig } from '../data/endgame-run-config.js';
import { findReachableInteractableSpot } from '../core/interactable-hit.js';
import { G } from '../state.js';

const finite = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
let nextEndgameRunSerial = 0;

export function endgameLootCategory(loot) {
  if (loot?.kind === 'item') {
    const item = loot.item, type = String(item?.type || 'unknown');
    if (type === 'gear') return `gear:${item.slot || 'other'}`;
    if (type === 'gem') return `gem:${item.gem || 'unknown'}`;
    return `item:${type}`;
  }
  return String(loot?.kind || 'unknown');
}
function countEndgameLoot(loot) {
  const counts = {};
  for (const item of loot || []) if (item && !item._lootRemoved && !item.endgameCompletionChestItem) {
    const category = endgameLootCategory(item);
    counts[category] = (counts[category] || 0) + 1;
  }
  return counts;
}
function incrementLootCount(counts, category, amount = 1) {
  counts ||= {};
  counts[category] = Math.max(0, Number(counts[category]) || 0) + amount;
  if (!counts[category]) delete counts[category];
  return counts;
}
/** Feed the existing run/diagnostic record with outcomes for magnetized ground items. */
export function recordEndgameLootAccounting(world, loot, outcome) {
  const run = world?.endgameRun, accounting = run?.lootMagnetAccounting;
  if (!accounting || !loot || loot._endgameMagnetRunId !== run.id) return false;
  const category = endgameLootCategory(loot);
  if (outcome === 'attracted') {
    if (loot._endgameMagnetAttracted) return false;
    loot._endgameMagnetAttracted = true;
    incrementLootCount(accounting.attracted, category);
  } else if (outcome === 'failed') {
    if (loot._endgameMagnetPickupFailed) return false;
    loot._endgameMagnetPickupFailed = true;
    incrementLootCount(accounting.failedPickup, category);
  } else if (outcome === 'deposited') {
    if (loot._endgameMagnetDeposited) return false;
    loot._endgameMagnetDeposited = true;
    incrementLootCount(accounting.deposited, category);
  } else if (outcome === 'collected') {
    if (loot._endgameMagnetDeposited) {
      incrementLootCount(accounting.deposited, category, -1);
      loot._endgameMagnetDeposited = false;
    }
    if (loot._endgameMagnetCollected) return false;
    loot._endgameMagnetCollected = true;
    incrementLootCount(accounting.collected, category);
  } else return false;
  return true;
}
/** Close the accounting pass once every selected item was collected or placed nearby. */
export function finishEndgameLootMagnetAccounting(world) {
  const run = world?.endgameRun, accounting = run?.lootMagnetAccounting;
  if (!accounting?.started) return false;
  const elsewhere = (world.loot || []).filter((loot) => loot && !loot._lootRemoved && loot._endgameMagnetRunId === run.id && loot.endgameDungeonMagnet);
  accounting.remainingElsewhere = countEndgameLoot(elsewhere);
  accounting.unaccounted = {};
  const categories = new Set([...Object.keys(accounting.selected || {}), ...Object.keys(accounting.collected || {}),
    ...Object.keys(accounting.deposited || {}), ...Object.keys(accounting.remainingElsewhere || {})]);
  for (const category of categories) {
    const count = (accounting.selected?.[category] || 0) - (accounting.collected?.[category] || 0)
      - (accounting.deposited?.[category] || 0) - (accounting.remainingElsewhere?.[category] || 0);
    if (count) accounting.unaccounted[category] = count;
  }
  accounting.finalized = Object.keys(accounting.remainingElsewhere).length === 0;
  world.endgameLootAccountingReported ||= false;
  if (accounting.finalized && !world.endgameLootAccountingReported) {
    world.endgameLootAccountingReported = true;
    G.ui?.event?.({ category:'loot.magnet', text:'Infinite Endgame ground loot accounted for after completion.', meta:{ data:accounting } });
  }
  return accounting.finalized;
}

/** A completed attempt is a receipt, never a resumable dungeon instance. */
export function endgameRunResumeCandidate(activeRun, depth, biomeId) {
  if (activeRun?.version !== 1 || activeRun.depth !== depth || activeRun.biome !== biomeId) return null;
  const state = activeRun.state && typeof activeRun.state === 'object' ? activeRun.state : activeRun;
  // Before death retries were made fresh, onPlayerDeath persisted an otherwise
  // resumable run after incrementing this counter. Treat those legacy snapshots
  // as abandoned attempts too, so an update cannot resurrect their seed/state.
  if (state.version !== 1 || state.complete === true || Number(state.stats?.deaths) > 0) return null;
  return activeRun;
}

function retainWorldHazards(world, predicate) {
  if (typeof world?.retainHazards === 'function') return world.retainHazards(predicate);
  const hazards = Array.isArray(world?.hazards) ? world.hazards : [];
  const retained = [];
  for (const hazard of hazards) {
    if (predicate(hazard)) { retained.push(hazard); continue; }
    if (hazard?.world === world) hazard.world = null;
    if (world?.lifecycle) world.lifecycle.hazardsRemoved = (world.lifecycle.hazardsRemoved || 0) + 1;
  }
  if (world && Array.isArray(world.hazards)) world.hazards = retained;
  return retained;
}

/** Discard an Endgame attempt after death without touching collected character data. */
export function abandonEndgameRunAfterDeath(character, world) {
  const run = world?.endgameRun;
  if (!run) return false;
  if (character) character.activeEndgameRun = null;
  // Clear the runtime receipt before removeLoot: completion rewards can trigger
  // an immediate autosave, which must not snapshot this abandoned attempt back.
  world.endgameRun = null;
  // These are world-owned, uncollected objects. The character's bags, currencies,
  // earned progression and account storage are not touched.
  for (const loot of [...(world.loot || [])]) world.removeLoot?.(loot);
  for (const creature of [...(world.creatures || [])]) if (creature?.team === 'enemy') world.remove?.(creature);
  retainWorldHazards(world, (hazard) => {
    hazard.dead = true;
    return false;
  });
  world.endgameMagnetQueue = null;
  world.endgameMagnetQueueCursor = 0;
  world.endgameCompletionApplied = false;
  world.endgameCompletionFinalized = false;
  world.endgameLootMagnetActive = false;
  world.endgameLootMagnetStarted = false;
  world.completionPortalChoice = null;
  return true;
}

function newEndgameRunId(world, now) {
  const uuid = globalThis.crypto?.randomUUID?.();
  const unique = uuid || `${Math.floor(finite(now))}-${Math.floor(endgameClockNow()*1000)}-${++nextEndgameRunSerial}-${Math.floor(Math.random()*0x100000000).toString(36)}`;
  return `ie-${world.depth}-${world.environmentTrapSeed ?? now}-${world.id ?? ''}-${unique}`;
}

export function endgameEnemyDamageMultiplier(stats, world) {
  return world?.endgameRun ? 1 + Math.max(0, finite(stats?.markEndgameDamage)) / 100 : 1;
}
export const endgameClockNow = () => typeof performance !== 'undefined' && Number.isFinite(performance.now()) ? performance.now() : Date.now();
const idFor = (m) => String(m?.endgameForceId || m?.endgameBossId || `${m?.arch || m?.name || 'enemy'}:${Math.round(finite(m?.x)*100)}:${Math.round(finite(m?.y)*100)}`);
export const endgameBossRuntimeId = (monster) => idFor(monster);
export function endgameExitPosition(world, run = world?.endgameRun) {
  const death = run?.bossDeathPosition, start = world?.startPos || (world?.player ? [world.player.x, world.player.y] : null);
  if (!world?.map || !death || !Number.isFinite(death.x) || !Number.isFinite(death.y) ||
      !Number.isFinite(start?.[0]) || !Number.isFinite(start?.[1])) return null;
  const nearLoot = [death.x + 1.5, death.y - 1.5];
  return findReachableInteractableSpot(world.map, start, nearLoot[0], nearLoot[1], 16, 0.4, 0.42)
    || findReachableInteractableSpot(world.map, start, death.x, death.y, 16, 0.4, 0.42);
}
export function isEndgameForce(m, includeDead = false) {
  if (!m || (!includeDead && m.dead) || m.inactive || m.pendingSpawn || m.removed || m.team !== 'enemy' || m.noLoot || m.summon || m.companion || m.friendly || m.chestMimic || m.mimic || m.impVariant || m.goblin) return false;
  if (m.infiniteSpawn || m.infiniteRespawn || m.cosmetic || m.environmental || m.affixSummon || m.owner?.team === 'enemy') return false;
  return ['normal','champion','elite','unique','nemesis','boss','raid'].includes(m.rank || 'normal');
}

function reachabilityFor(world) {
  const map = world?.map, start = world?.startPos || (world?.player ? [world.player.x, world.player.y] : null);
  if (!map?.movementReachable || !map?.movementCanReach || !start) return null;
  if (world._endgameForceReachability?.map === map && world._endgameForceReachability.start?.[0] === start[0]
    && world._endgameForceReachability.start?.[1] === start[1]) return world._endgameForceReachability;
  const value = { map, start: [...start], reachable: map.movementReachable(start, 0.24) };
  world._endgameForceReachability = value;
  return value;
}
function isForceReachable(world, monster) {
  const route = reachabilityFor(world);
  return !route || route.map.movementCanReach(route.start, [monster.x, monster.y], 0.24, route.reachable);
}

/** Snapshot only generated forces with a player-sized route from the dungeon entrance. */
export function collectReachableEndgameForces(world) {
  const candidates = (world?.creatures || []).filter((m) => isEndgameForce(m) && m.rank !== 'boss' && m.rank !== 'raid');
  return candidates.filter((monster) => isForceReachable(world, monster));
}

export function requiredEndgameForceKills(total, requiredForces) {
  const eligible = Math.max(0, Math.floor(finite(total)));
  if (!eligible) return 0;
  const fraction = clamp01(requiredForces);
  return Math.min(eligible, Math.max(1, Math.ceil(eligible * fraction)));
}

export function endgameForceObjectiveComplete(run) {
  return !!run && Number(run.requiredForceKills) > 0 && Number(run.forcesDefeated) >= Number(run.requiredForceKills);
}

/** Keep required bosses inert until the finite force objective is actually satisfied. */
export function configureEndgameBosses(world, run, { announce = false } = {}) {
  if (!world || !run) return false;
  const active = endgameForceObjectiveComplete(run);
  const required = new Set(run.bossIds || []);
  let changed = false;
  for (const boss of world.creatures || []) {
    if (!required.has(idFor(boss)) || boss.dead) continue;
    boss.endgameRequiredBoss = true;
    if (active) {
      if (!boss.endgameBossActive) {
        boss.endgameBossActive = true; boss.endgameBossDormant = false;
        boss.awake = true; boss.targetable = boss._endgameTargetableBeforeDormancy !== false;
        boss.hunter = true; boss.nav = null; boss.aggro = null; boss.target = null;
        changed = true;
        world.onEndgameBossActivated?.(boss);
        if (announce && !boss.endgameBossAwakeAnnounced) {
          boss.endgameBossAwakeAnnounced = true;
          world.onEndgameBossAwake?.(boss);
        }
      }
    } else if (!boss.endgameBossActive) {
      if (!Object.hasOwn(boss, '_endgameTargetableBeforeDormancy')) boss._endgameTargetableBeforeDormancy = boss.targetable !== false;
      boss.endgameBossDormant = true; boss.awake = false; boss.targetable = false;
      boss.moving = false; boss.action = null; boss.state = 'idle';
      boss.kbx = 0; boss.kby = 0; boss.aggro = null; boss.target = null;
    }
  }
  run.bossActivated = active;
  return changed;
}

const clamp01 = (n) => Math.max(0, Math.min(1, finite(n)));
const divide = (a,b) => b > 0 ? clamp01(a/b) : 0;
// A perfect ratio from only a handful of opportunities is weak evidence. Use
// a one-sided 90% Wilson lower bound for count-based awards so small eligible
// populations cannot jump straight to the highest ranks.
const sampleAdjustedRatio = (successes, total) => {
  const n=Math.max(0,Math.floor(finite(total)));
  if(!n) return 0;
  const p=clamp01(finite(successes)/n), z=1.28, z2=z*z, denominator=1+z2/n;
  const center=p+z2/(2*n), margin=z*Math.sqrt((p*(1-p)/n)+(z2/(4*n*n)));
  return clamp01((center-margin)/denominator);
};
const metricScore = (metric, s) => {
  switch (metric) {
    case 'completionSpeed': return { eligible:s.limitMs>0 && s.elapsedMs<s.limitMs, score:divide(s.limitMs-s.elapsedMs,s.limitMs) };
    case 'combatEfficiency': return { eligible:s.damageDealt>0 && s.expectedDamage>0, score:divide(Math.min(s.damageDealt,s.expectedDamage),s.expectedDamage+s.damageTaken) };
    case 'enemyClearance': return { eligible:s.forcesTotal>0, score:divide(s.forcesDefeated,s.forcesTotal) };
    case 'overall': return { eligible:s.forcesTotal>0 && s.bossTotal>0, score:clamp01(s.speedRatio*.35+s.forceRatio*.4+s.bossScore*.25) };
    case 'rareEnemies': return { eligible:s.rareAvailable>=8, score:sampleAdjustedRatio(s.rareDefeated,s.rareAvailable) };
    case 'destructibles': return { eligible:s.destructiblesAvailable>=5, score:sampleAdjustedRatio(s.destructiblesDestroyed,s.destructiblesAvailable) };
    case 'optionalObjectives': return { eligible:s.optionalAvailable>=3, score:sampleAdjustedRatio(s.optionalCompleted,s.optionalAvailable) };
    case 'eliteEnemies': return { eligible:s.elitesAvailable>=10, score:sampleAdjustedRatio(s.elitesDefeated,s.elitesAvailable) };
    case 'bossPerformance': return { eligible:s.bossTotal>0 && s.bossDefeated>=s.bossTotal, score:s.bossScore };
    case 'enemyGroups': return { eligible:s.groupsAvailable>=10, score:sampleAdjustedRatio(s.groupsDefeated,s.groupsAvailable) };
    case 'skillVariety': return { eligible:s.skillSlotsAvailable>=3, score:divide(s.skillsUsed.size,s.skillSlotsAvailable) };
    case 'combatUptime': return { eligible:s.elapsedMs>=30000 && s.combatMs>=15000, score:divide(s.combatMs,s.elapsedMs) };
    case 'effectiveDamage': return { eligible:s.damageAttempted>0 && s.damageDealt>0, score:divide(s.damageDealt,s.damageAttempted) };
    case 'enemyVariety': return { eligible:s.enemyKindsAvailable>=12, score:sampleAdjustedRatio(s.enemyKindsDefeated,s.enemyKindsAvailable) };
    case 'areaDamage': return { eligible:s.damageDealt>0 && s.aoeDamage>=s.damageDealt*0.08, score:divide(s.aoeDamage,s.damageDealt) };
    case 'rapidKills': return { eligible:s.forcesDefeated>=12 && s.elapsedMs>0, score:clamp01((s.forcesDefeated/(s.elapsedMs/60000))/15) };
    case 'defense': return { eligible:s.damageTaken>0 && s.damagePrevented>0, score:divide(s.damagePrevented,s.damageTaken+s.damagePrevented) };
    case 'traversal': return { eligible:s.elapsedMs>0 && s.distanceTravelled>0, score:clamp01(s.distanceTravelled/Math.max(1,s.expectedDistance)) };
    case 'beastEnemies': case 'dragonEnemies': case 'undeadEnemies': case 'celestialEnemies': case 'demonEnemies': case 'flyingEnemies': {
      const key = metric === 'beastEnemies' ? 'beast' : metric === 'dragonEnemies' ? 'dragon' : metric === 'undeadEnemies' ? 'undead' : metric === 'celestialEnemies' ? 'celestial' : metric === 'demonEnemies' ? 'demon' : 'flying';
      const tag = s.enemyKindsByTag?.[key];
      return { eligible:tag?.available>=8, score:sampleAdjustedRatio(tag?.defeated,tag?.available) };
    }
    case 'killStreak': return { eligible:s.maxKillStreak>0, score:clamp01(s.maxKillStreak/40) };
    case 'criticalPerformance': return { eligible:s.criticalHits>0 && s.hits>0, score:divide(s.criticalHits,s.hits) };
    case 'cooldownEfficiency': return { eligible:s.skillActivations>=3 && s.cooldownOpportunities>=6, score:divide(s.skillActivations,s.cooldownOpportunities) };
    case 'exploration': return { eligible:s.explorationAvailable>=6, score:sampleAdjustedRatio(s.explorationVisited,s.explorationAvailable) };
    case 'goldCollected': return { eligible:s.goldAvailable>0, score:divide(s.goldCollected,s.goldAvailable) };
    case 'treasureDiscoveries': return { eligible:s.treasureAvailable>=4, score:sampleAdjustedRatio(s.treasureDiscovered,s.treasureAvailable) };
    default: return { eligible:false, score:0 };
  }
};

export function createEndgameRun(world, { character = null, now = Date.now(), restored = null } = {}) {
  if (!world || world.kind !== 'dungeon' || Number(world.depth) <= 100 || world.unbound || world.unboundExploration || world.practice || world.breach) return null;
  const cfg = endgameRunConfig(world.biome, world.environmentVariant);
  if (!cfg) throw new Error(`No Infinite Endgame rules are registered for ${world.biome?.id || 'unknown environment'}.`);
  const forceCandidates = collectReachableEndgameForces(world);
  const sameLayout = restored && restored.version === 1 && restored.depth === world.depth &&
    restored.biome === world.biome.id && (!restored.variant || restored.variant === (world.environmentVariant || null)) &&
    Number(restored.layoutSeed) === Number(world.environmentTrapSeed);
  const state = sameLayout ? restored : null;
  const savedRun = state?.state || state;
  const bosses = [...new Set([world.boss, ...(world.creatures || []).filter((m)=>m.rank==='boss'||m.rank==='raid')]
    .filter((m)=>m && m.team==='enemy' && !m.raid?.court))];
  if (!bosses.length) throw new Error(`Infinite Endgame environment ${world.biome.id} has no required boss encounter.`);
  const usedBossIds = new Set();
  const currentBossIds = bosses.map((boss) => {
    const base = boss.endgameBossId || `${boss.arch || boss.name || 'enemy'}:${Math.round(finite(boss.x)*100)}:${Math.round(finite(boss.y)*100)}`;
    let id = String(base), suffix = 2;
    while (usedBossIds.has(id)) id = `${base}#${suffix++}`;
    boss.endgameBossId = id; usedBossIds.add(id);
    return id;
  });
  const savedBossIds = Array.isArray(savedRun?.bossIds) ? [...new Set(savedRun.bossIds.map(String).filter((id)=>currentBossIds.includes(id)))] : [];
  const bossIds = savedBossIds.length ? savedBossIds : currentBossIds;
  const bossDefeatedIds = [...new Set(Array.isArray(savedRun?.bossDefeatedIds) ? savedRun.bossDefeatedIds.map(String) : [])].filter((id)=>bossIds.includes(id));
  for (const boss of bosses) if (bossDefeatedIds.includes(idFor(boss))) { boss.dead = true; boss.hp = 0; boss.endgameRestoredDefeat = true; }
  const forces = new Map(), usedForceIds = new Set();
  const savedForceIds = new Set(Array.isArray(savedRun?.forceIds) ? savedRun.forceIds.map(String) : []);
  for (const monster of forceCandidates) {
    const baseId = idFor(monster);
    let id = baseId, suffix = 2;
    // Preserve the old coordinate ID when it existed in a saved layout, then
    // give true co-located actors independent deterministic IDs.
    while (usedForceIds.has(id)) id = `${baseId}#${suffix++}`;
    if (usedForceIds.has(baseId) && savedForceIds.has(baseId)) while (usedForceIds.has(id)) id = `${baseId}#${suffix++}`;
    monster.endgameForceId = id; usedForceIds.add(id); forces.set(id, monster);
  }
  const savedElapsed = Math.max(0, finite(savedRun?.elapsedMs));
  // Loading and time spent with the game closed are not gameplay time. The
  // explicit control-handoff in enterDungeon starts (or resumes) the clock.
  const restoredElapsed = Math.min(Number.MAX_SAFE_INTEGER, savedElapsed);
  const defeatedIds = [...new Set(Array.isArray(savedRun?.defeatedIds) ? savedRun.defeatedIds.map(String) : [])];
  // Regenerated worlds can omit an actor that was saved as a pending force.
  // Keep previously defeated actors (their kill was legitimate), retain live
  // actors only when they exist in the generated reachable population, and
  // discard stale IDs that would otherwise be impossible to kill.
  const forceIds = [...new Set([...forces.keys(), ...defeatedIds])];
  const forceDefeated = defeatedIds.filter((id) => forceIds.includes(id));
  const run = {
    version: 1, id: state?.id || newEndgameRunId(world, now),
    depth: Number(world.depth), biome: world.biome.id, variant: world.environmentVariant || null,
    config: cfg, startedAt: 0, lastTickAt: 0, savedAtWall: Date.now(), elapsedMs: restoredElapsed,
    limitMs: cfg.limitMs, expired: !!savedRun?.expired || restoredElapsed >= cfg.limitMs, complete: !!savedRun?.complete,
    timed: !!savedRun?.timed, forcesTotal: forceIds.length,
    forcesDefeated: forceDefeated.length, requiredForces: cfg.requiredForces,
    requiredForceKills: requiredEndgameForceKills(forceIds.length, cfg.requiredForces),
    forceIds, defeatedIds: forceDefeated,
    bossIds, bossDefeatedIds,
    bossDefeated: Math.min(bossIds.length, Math.max(bossDefeatedIds.length, finite(savedRun?.bossDefeated))), bossTotal: bossIds.length,
    bossActivated: false, bossDeathPosition: savedRun?.bossDeathPosition && Number.isFinite(savedRun.bossDeathPosition.x) && Number.isFinite(savedRun.bossDeathPosition.y) ? { ...savedRun.bossDeathPosition } : null,
    stats: savedRun?.stats && typeof savedRun.stats === 'object' ? { ...savedRun.stats } : {
      damageDealt:0, damageAttempted:0, damageTaken:0, damagePrevented:0, aoeDamage:0, hits:0, criticalHits:0,
      skillsUsed:[], skillActivations:0, cooldownOpportunities:0, combatMs:0, distanceTravelled:0,
      expectedDistance:Math.max(1, finite(world.expectedTraversalDistance)), maxKillStreak:0, currentKillStreak:0,
      rareAvailable:0, rareDefeated:0, elitesAvailable:0, elitesDefeated:0, groupsAvailable:0, groupsDefeated:0,
      enemyKindsAvailable:0, enemyKindsDefeated:0, enemyKindsByTag:{}, expectedDamage:0,
      destructiblesAvailable:0, destructiblesDestroyed:0, optionalAvailable:0, optionalCompleted:0,
      explorationAvailable:0, explorationVisited:0, goldAvailable:0, goldCollected:0,
      treasureAvailable:0, treasureDiscovered:0, deaths:0, bossScore:0, bossScoreTotal:0, bossScoreCount:0, modifierCount:world.dungeonAffixes?.length||0,
      recoveredFromDanger:false, _enemyKinds:[], _enemyKindsDefeated:[], _deadPacks:[],
    },
    rewardsGranted: !!savedRun?.rewardsGranted, progressionGranted: !!savedRun?.progressionGranted, rewardPayout: savedRun?.rewardPayout || null, result: savedRun?.result || null,
    completionChest: savedRun?.completionChest && typeof savedRun.completionChest === 'object' ? {
      id:String(savedRun.completionChest.id || `${savedRun?.id || state?.id || 'legacy-run'}:completion-chest`),
      x:finite(savedRun.completionChest.x), y:finite(savedRun.completionChest.y),
      count:Math.max(0, Math.floor(Number.isFinite(Number(savedRun.completionChest.count))
        ? Number(savedRun.completionChest.count)
        : Array.isArray(savedRun.completionChest.items) ? savedRun.completionChest.items.length : finite(savedRun.rewardPayout?.bonusChestItems))),
      gold:Math.max(0, Math.floor(finite(savedRun.completionChest.gold))),
      opened:!!savedRun.completionChest.opened, released:!!savedRun.completionChest.released,
      tierRulesVersion:Math.max(0, Math.floor(Number(savedRun.completionChest.tierRulesVersion) || 0)),
      items:Array.isArray(savedRun.completionChest.items) ? savedRun.completionChest.items.filter((item)=>item && typeof item === 'object').map((item)=>({...item})) : [],
    } : null,
    openedChestIds: Array.isArray(savedRun?.openedChestIds) ? [...new Set(savedRun.openedChestIds.map(String))] : [],
    lootMagnetAccounting: savedRun?.lootMagnetAccounting && typeof savedRun.lootMagnetAccounting === 'object'
      ? JSON.parse(JSON.stringify(savedRun.lootMagnetAccounting)) : null,
    lootSnapshot: Array.isArray(savedRun?.lootSnapshot) ? savedRun.lootSnapshot : [],
    lootSnapshotCaptured: !!savedRun?.lootSnapshotCaptured,
  };
  for (const m of forces.values()) {
    if (savedRun) continue;
    const s=run.stats;
    s.expectedDamage += Math.max(0,finite(m.maxHp));
    if (m.rank==='champion'||m.rank==='elite'||m.rank==='unique'||m.rank==='nemesis'||m.rank==='boss'||m.rank==='raid') s.elitesAvailable++;
    if (m.rank==='unique'||m.rank==='nemesis'||m.rank==='boss'||m.rank==='raid') s.rareAvailable++;
    const kind=String(m.arch||m.name||'').toLowerCase();
    s._enemyKinds ||= []; if (!s._enemyKinds.includes(kind)) s._enemyKinds.push(kind);
    const tags=[...(m.beast?['beast']:[]),...(m.dragon?['dragon']:[]),...(m.undead?['undead']:[]),...(m.celestial||m.holy?['celestial']:[]),...(m.demon?['demon']:[]),...(m.fly?['flying']:[])];
    for (const tag of tags) { const q=s.enemyKindsByTag[tag] ||= {available:0,defeated:0}; q.available++; }
  }
  if (!savedRun) {
    run.stats.enemyKindsAvailable = run.stats._enemyKinds?.length || 0;
    run.stats._knownPacks = [...new Set([...forces.values()].map(m=>m.enemyPackId || idFor(m)))];
    run.stats.groupsAvailable = run.stats._knownPacks.length;
  }
  run.stats.damageAttempted = Math.max(0, finite(run.stats.damageAttempted ?? run.stats.damageDealt));
  const defeated = new Set(run.defeatedIds);
  run.forcesDefeated = [...defeated].filter((id)=>run.forceIds.includes(id)).length;
  // Deterministic level regeneration reconstructs defeated actors. Remove them
  // before control is returned so reloading cannot duplicate their loot/XP.
  for (const m of world.creatures || []) {
    const id = idFor(m);
    if ((isEndgameForce(m) && defeated.has(id)) || (m.team === 'enemy' && (m.rank === 'boss' || m.rank === 'raid') && run.bossIds.includes(id) && (run.bossDefeatedIds.includes(id) || run.bossDefeated >= run.bossTotal))) {
      m.dead = true; m.hp = 0; m.endgameRestoredDefeat = true;
    }
  }
  configureEndgameBosses(world, run);
  world.onEndgameForcesUpdated = () => configureEndgameBosses(world, run, { announce: true });
  return run;
}

export function endgameRunProgress(run) {
  if (!run) return { forces:0, required:0, forceFill:0, bossDone:false, elapsedMs:0, remainingMs:0, expired:false, complete:false };
  const elapsedMs = run.complete ? run.elapsedMs : run.startedAt
    ? run.elapsedMs + (run.clockPaused ? 0 : Math.max(0, endgameClockNow() - (Number(run.lastTickAt) || Number(run.startedAt))))
    : run.elapsedMs;
  const forces = run.forcesTotal ? Math.min(1,run.forcesDefeated/run.forcesTotal) : 0;
  const requiredForceKills = Math.min(run.forcesTotal, Math.max(0, Number(run.requiredForceKills) || requiredEndgameForceKills(run.forcesTotal, run.requiredForces)));
  const forceFill = requiredForceKills ? Math.min(1, run.forcesDefeated / requiredForceKills) : 0;
  return { forces, required:run.requiredForces, requiredForceKills, forceFill, bossDone:run.bossDefeated>=run.bossTotal,
    elapsedMs, remainingMs:Math.max(0,run.limitMs-elapsedMs), expired:run.expired||elapsedMs>=run.limitMs, complete:run.complete };
}

export function tickEndgameRun(run, now = endgameClockNow(), paused = false) {
  if (!run || run.complete || !run.startedAt) return { expired:!!run?.expired, justExpired:false, ready:false, notStarted:!!run && !run.startedAt };
  now = Number(now);
  if (!Number.isFinite(now)) now = endgameClockNow();
  if (paused) {
    // Count active time up to the frame that first observes the pause. Subsequent
    // paused frames contribute nothing, preserving the precise remaining timer.
    const previous = Number(run.lastTickAt) || Number(run.startedAt) || now;
    const delta = run.clockPaused ? 0 : Math.max(0, now - previous);
    run.elapsedMs += delta;
    const justExpired = !run.expired && run.elapsedMs >= run.limitMs;
    run.expired ||= run.elapsedMs >= run.limitMs;
    run.clockPaused = true;
    run.lastTickAt = now;
    return { expired:!!run.expired, justExpired, ready:false, paused:true, complete:false };
  }
  if (run.clockPaused) {
    // Drop the wall-clock interval spent paused, then resume from the exact saved
    // remaining time on the following frame.
    run.clockPaused = false;
    run.lastTickAt = now;
    return { expired:!!run.expired, justExpired:false, ready:false, resumed:true, complete:false };
  }
  const previous = Number(run.lastTickAt) || Number(run.startedAt) || now;
  const delta = Math.max(0, Number(now) - previous);
  run.elapsedMs += delta;
  run.lastTickAt = Math.max(previous, Number(now));
  const justExpired = !run.expired && run.elapsedMs >= run.limitMs;
  if (justExpired) run.expired = true;
  const ready = run.bossDefeated>=run.bossTotal && run.requiredForceKills>0 && run.forcesDefeated>=run.requiredForceKills;
  if (ready) completeEndgameRun(run, now);
  return { expired:run.expired, justExpired, ready, complete:run.complete };
}

export function completeEndgameRun(run, now = Date.now()) {
  if (!run || run.complete || run.clockPaused || !run.startedAt) return false;
  if (now > run.lastTickAt) run.elapsedMs += now - run.lastTickAt;
  run.lastTickAt = Math.max(Number(run.lastTickAt) || 0, now);
  run.expired ||= run.elapsedMs >= run.limitMs;
  if (run.bossDefeated < run.bossTotal || !run.requiredForceKills || run.forcesDefeated < run.requiredForceKills) return false;
  const bossHealth = Math.max(1, finite(run.stats?.bossEncounterPlayerMaxHp));
  const bossDamage = Math.max(0, finite(run.stats?.bossEncounterDamage));
  // Boss performance is based on player damage received while the required
  // boss phase was active. Legacy bossScore values were derived from an
  // unpopulated enemy field and cannot be trusted after save restoration.
  run.stats.bossScore = run.stats.bossEncounterPlayerMaxHp > 0 ? clamp01(1 - bossDamage / (bossHealth * 2)) : 0;
  run.stats.bossScoreTotal = run.stats.bossScore;
  run.stats.bossScoreCount = 1;
  run.stats.bossScoreVersion = 2;
  run.timed = !run.expired && run.elapsedMs < run.limitMs;
  run.complete = true;
  run.result = evaluateEndgameAwards(run);
  return true;
}

export function recordEndgameForceDeath(world, monster) {
  const run=world?.endgameRun;
  if (!run || run.complete || !isEndgameForce(monster, true)) return false;
  const id=idFor(monster);
  if (!run.forceIds.includes(id) || run.defeatedIds.includes(id)) return false;
  run.defeatedIds.push(id); run.forcesDefeated++;
  const s=run.stats;
  if (monster.rank==='champion'||monster.rank==='elite'||monster.rank==='unique'||monster.rank==='nemesis'||monster.rank==='boss'||monster.rank==='raid') s.elitesDefeated++;
  if (monster.rank==='unique'||monster.rank==='nemesis'||monster.rank==='boss'||monster.rank==='raid') s.rareDefeated++;
  const tags=[...(monster.beast?['beast']:[]),...(monster.dragon?['dragon']:[]),...(monster.undead?['undead']:[]),...(monster.celestial||monster.holy?['celestial']:[]),...(monster.demon?['demon']:[]),...(monster.fly?['flying']:[])];
  for (const tag of tags) if (s.enemyKindsByTag?.[tag]) s.enemyKindsByTag[tag].defeated++;
  if (s._enemyKinds?.includes(String(monster.arch||monster.name||'').toLowerCase())) {
    // Only mark a type defeated after the last finite instance of that type dies.
    const stillAlive=world.creatures?.some(m=>isEndgameForce(m)&&m!==monster&&(m.arch||m.name)===(monster.arch||monster.name));
    s._enemyKindsDefeated ||= []; const kind=String(monster.arch||monster.name||'').toLowerCase(); if (!stillAlive && !s._enemyKindsDefeated.includes(kind)) s._enemyKindsDefeated.push(kind);
    s.enemyKindsDefeated=s._enemyKindsDefeated.length;
  }
  const pack=monster.enemyPackId || id;
  s._deadPacks ||= [];
  const packAlive=world.creatures?.some(m=>isEndgameForce(m)&&m!==monster&&(m.enemyPackId||idFor(m))===pack);
  if (!packAlive && !s._deadPacks.includes(pack)) { s._deadPacks.push(pack); s.groupsDefeated++; }
  s.currentKillStreak++; s.maxKillStreak=Math.max(s.maxKillStreak,s.currentKillStreak);
  if (endgameForceObjectiveComplete(run)) world.onEndgameForcesUpdated?.();
  return true;
}

export function recordEndgameBossDeath(world, boss) {
  const run=world?.endgameRun;
  if(!run||run.complete||!boss) return false;
  if (boss.endgameBossDormant || !boss.endgameBossActive) return false;
  const id=idFor(boss);
  if(!run.bossIds.includes(id)) return false;
  if(boss.endgameBossDefeatRecorded || run.bossDefeatedIds?.includes(id)) return false;
  boss.endgameBossDefeatRecorded=true;
  run.bossDefeatedIds ||= [];
  run.bossDefeatedIds.push(id);
  run.bossDeathPosition = { x:Number(boss.x), y:Number(boss.y) };
  run.bossDefeated=Math.min(run.bossTotal,run.bossDefeated+1);
  if(boss.isVelscour) run.stats.velscourEncounter=true;
  return true;
}

/** Add only explicitly planned, finite later waves; summons and infinite spawns stay out. */
export function registerEndgameForceSpawn(world, monster, { finiteEncounter=false, groupId=null } = {}) {
  const run=world?.endgameRun;
  if(!run||run.complete||!finiteEncounter||!isEndgameForce(monster)||monster.rank==='boss'||monster.rank==='raid'||!isForceReachable(world, monster)) return false;
  const id=idFor(monster);
  if(run.forceIds.includes(id)) return false;
  run.forceIds.push(id); run.forcesTotal++; monster.endgameForceId=id;
  run.requiredForceKills = requiredEndgameForceKills(run.forcesTotal, run.requiredForces);
  if(groupId) monster.enemyPackId=groupId;
  const s=run.stats, kind=String(monster.arch||monster.name||'').toLowerCase();
  s.expectedDamage+=Math.max(0,finite(monster.maxHp));
  if(['champion','elite','unique','nemesis'].includes(monster.rank)) s.elitesAvailable++;
  if(['unique','nemesis'].includes(monster.rank)) s.rareAvailable++;
  s._enemyKinds ||= [];
  if (!s._enemyKinds.includes(kind)) { s._enemyKinds.push(kind); s.enemyKindsAvailable=s._enemyKinds.length; }
  const tags=[...(monster.beast?['beast']:[]),...(monster.dragon?['dragon']:[]),...(monster.undead?['undead']:[]),...(monster.celestial||monster.holy?['celestial']:[]),...(monster.demon?['demon']:[]),...(monster.fly?['flying']:[])];
  for (const tag of tags) { const q=s.enemyKindsByTag[tag] ||= {available:0,defeated:0}; q.available++; }
  s._knownPacks ||= [];
  const pack=monster.enemyPackId || id;
  if (!s._knownPacks.includes(pack)) { s._knownPacks.push(pack); s.groupsAvailable++; }
  return true;
}

export function recordEndgameEvent(world, type, data = {}) {
  const run=world?.endgameRun;
  if (!run || run.complete) return false;
  const s=run.stats, n=Math.max(0,finite(data.amount ?? data.value));
  switch(type) {
    case 'damage-dealt':
      s.damageDealt+=n; s.damageAttempted+=Math.max(n,finite(data.attempted)); if(data.aoe) s.aoeDamage+=n;
      // A supplemental damage type belongs to its originating attack. Count
      // its damage, but do not inflate hit count or distort critical accuracy.
      if (!data.elementalComponent) { s.hits++; if(data.critical) s.criticalHits++; }
      break;
    case 'damage-taken':
      s.damageTaken+=n;
      if (run.bossActivated && run.bossDefeated < run.bossTotal) {
        s.bossEncounterDamage=Math.max(0,finite(s.bossEncounterDamage))+n;
        s.bossEncounterPlayerMaxHp=Math.max(finite(s.bossEncounterPlayerMaxHp),finite(data.maxHp));
      }
      break;
    case 'damage-prevented': s.damagePrevented+=n; break;
    case 'skill': s.skillActivations++; if(data.id) { const set=new Set(s.skillsUsed||[]); set.add(String(data.id)); s.skillsUsed=[...set]; } break;
    case 'cooldown-opportunity': s.cooldownOpportunities++; break;
    case 'combat-time': s.combatMs+=n; break;
    case 'distance': s.distanceTravelled+=n; break;
    case 'death': s.deaths++; s.currentKillStreak=0; break;
    case 'destructible': if(data.available) s.destructiblesAvailable++; else s.destructiblesDestroyed++; break;
    case 'optional': if(data.available) s.optionalAvailable++; else s.optionalCompleted++; break;
    case 'exploration': if(data.available) s.explorationAvailable++; else s.explorationVisited++; break;
    case 'gold': s.goldCollected+=n; break;
    case 'treasure': if(data.available) s.treasureAvailable++; else s.treasureDiscovered++; break;
    default: return false;
  }
  return true;
}

function frozenScoreStats(run) {
  const s=run.stats, elapsed=run.elapsedMs, defeated=new Set(run.defeatedIds);
  const remaining=Math.max(0,run.limitMs-elapsed);
  const bossScore=run.bossTotal > 0 && run.bossDefeated >= run.bossTotal && Number(s.bossScoreVersion) === 2
    ? clamp01(Number(s.bossScoreCount) > 0 ? finite(s.bossScoreTotal) / s.bossScoreCount : finite(s.bossScore))
    : 0;
  return { ...s, skillsUsed:new Set(s.skillsUsed||[]), elapsedMs:elapsed, limitMs:run.limitMs,
    speedRatio:divide(remaining,run.limitMs), forceRatio:divide(run.forcesDefeated,run.forcesTotal),
    damageEfficiency:divide(Math.min(s.damageDealt,s.expectedDamage),s.expectedDamage+s.damageTaken),bossScore,
    forcesTotal:run.forcesTotal,forcesDefeated:run.forcesDefeated,bossTotal:run.bossTotal,bossDefeated:run.bossDefeated,
    _defeated: defeated,
  };
}

export function evaluateEndgameAwards(run) {
  if (!run) return { awards:[UNRANKED_AWARD], timed:false };
  if (run.expired || run.elapsedMs>=run.limitMs) return { awards:[UNRANKED_AWARD], timed:false };
  const s=frozenScoreStats(run), awards=[];
  for (const family of AWARD_FAMILIES) {
    const result=metricScore(family.metric,s);
    if (!result.eligible) continue;
    let rank=0;
    const thresholds = AWARD_METRIC_THRESHOLDS[family.metric] || AWARD_RANK_THRESHOLDS;
    for(let i=0;i<thresholds.length;i++) if(result.score>=thresholds[i]) rank=i+1;
    if (family.metric==='completionSpeed' && result.score>0) rank=Math.max(1,rank);
    if (rank) awards.push(family.ranks[rank-1]);
  }
  // Rare standalone recognitions are deterministic predicates, never random rolls.
  const checks={
    'secret.untouchable': s.damageTaken<=0 && s.forcesTotal>=50 && s.forceRatio>=0.99,
    'secret.one_against_all': s.maxKillStreak>=45 && s.groupsAvailable>=20 && s.forceRatio>=0.97,
    'secret.deathless': s.deaths===0 && s.forcesTotal>=75 && s.forceRatio>=0.99 && s.bossScore>=0.95,
    'secret.the_last_second': s.elapsedMs<run.limitMs && run.limitMs-s.elapsedMs<=1000,
    'secret.perfect_storm': s.forceRatio>=0.995 && s.damageEfficiency>=0.97 && divide(s.combatMs,s.elapsedMs)>=0.8,
    'secret.absolute_dominion': s.elitesAvailable>=16 && s.elitesDefeated===s.elitesAvailable && s.bossScore>=0.99,
    'secret.beyond_mortal_limits': s.forcesTotal>=60 && s.forceRatio>=0.995 && s.speedRatio>=0.8 && s.damageEfficiency>=0.98,
    'secret.the_collector': s.treasureAvailable>=10 && s.treasureDiscovered===s.treasureAvailable,
    'secret.walking_apocalypse': s.damageDealt>0 && divide(s.aoeDamage,s.damageDealt)>=0.9 && s.maxKillStreak>=30 && s.forceRatio>=0.95,
    'secret.fatebreaker': s.modifierCount>=4 && s.forcesTotal>=50 && s.bossScore>=0.98 && s.forceRatio>=0.97 && s.speedRatio>=0.3,
    'secret.velscour_s_bane': s.velscourEncounter===true && s.bossScore>=0.98 && s.speedRatio>=0.4,
  };
  if (s.recoveredFromDanger===true && s.forceRatio>=0.85 && s.bossScore>=0.75) checks['secret.against_all_odds']=true;
  for(const award of SECRET_AWARDS) if(checks[award.id]) awards.push(award);
  return { awards, timed:true };
}

export function endgameRewardBonus(awards, { upgradePct = 0 } = {}) {
  const ranked=(awards||[]).filter(a=>Number.isInteger(a?.rank));
  const secret=(awards||[]).filter(a=>String(a?.id||'').startsWith('secret.')).length;
  const best=ranked.reduce((n,a)=>Math.max(n,a.rank),0);
  const base=[0,5,10,20,30,40,50,65,80,100][best]||0;
  const extra=ranked.length>1 ? ranked.slice().sort((a,b)=>b.rank-a.rank).slice(1).reduce((sum,a,i)=>sum+Math.max(1,a.rank*1.25/(i+2)),0) : 0;
  const secretBonus=Math.min(10,secret*2.5);
  const upgrade = Math.max(0, Math.min(12.5, finite(upgradePct)));
  const awardPct = Math.max(0, Math.round(base+extra+secretBonus));
  // The established award families remain nine ranks. Completion Chest
  // performance is a separate ten-rank ladder earned from the breadth and
  // quality of those awards. Triangular point gates make each added rank
  // harder; Rank 10 requires 64 award points before any Marks bonus.
  const performancePoints = ranked.reduce((sum, award) => sum + Math.max(0, Math.min(9, Math.floor(award.rank))), 0);
  const rewardRankGates = [1,4,8,13,19,26,34,43,53,64];
  let performanceRewardRank = 0;
  for (let i=0;i<rewardRankGates.length;i++) if (performancePoints >= rewardRankGates[i]) performanceRewardRank=i+1;
  performanceRewardRank = Math.min(10, performanceRewardRank + Math.min(2,Math.floor(upgrade/5)));
  const bonusChestItems = performanceRewardRank;
  return Object.freeze({ goldPct:Math.min(150,Math.round(awardPct+upgrade)), xpPct:Math.min(150,Math.round(awardPct+upgrade)),
    performancePoints, performanceRewardRank, bonusChestItems });
}

export function serializeEndgameRun(run) {
  if(!run) return null;
  return { version:1,id:run.id,depth:run.depth,biome:run.biome,variant:run.variant,layoutSeed:run.layoutSeed,savedAtWall:Date.now(),
    elapsedMs:run.elapsedMs,limitMs:run.limitMs,expired:run.expired,complete:run.complete,timed:run.timed,
    forcesTotal:run.forcesTotal,forcesDefeated:run.forcesDefeated,requiredForces:run.requiredForces,requiredForceKills:run.requiredForceKills,
    forceIds:run.forceIds.slice(),defeatedIds:run.defeatedIds.slice(),bossIds:run.bossIds.slice(),bossDefeatedIds:[...(run.bossDefeatedIds||[])],
    bossDefeated:run.bossDefeated,bossTotal:run.bossTotal,bossActivated:!!run.bossActivated,bossDeathPosition:run.bossDeathPosition?{...run.bossDeathPosition}:null,stats:{...run.stats,skillsUsed:[...(run.stats.skillsUsed||[])],
      _enemyKinds:[...(run.stats._enemyKinds||[])],_enemyKindsDefeated:[...(run.stats._enemyKindsDefeated||[])],_deadPacks:[...(run.stats._deadPacks||[])],_knownPacks:[...(run.stats._knownPacks||[])]},
    rewardsGranted:run.rewardsGranted,progressionGranted:run.progressionGranted,rewardPayout:run.rewardPayout||null,result:run.result,
    completionChest:run.completionChest ? { ...run.completionChest, tierRulesVersion:Math.max(0,Math.floor(Number(run.completionChest.tierRulesVersion)||0)), items:(run.completionChest.items||[]).map((item)=>item ? ({...item}) : null) } : null,
    openedChestIds:run.openedChestIds.slice(),lootMagnetAccounting:run.lootMagnetAccounting ? JSON.parse(JSON.stringify(run.lootMagnetAccounting)) : null,
    lootSnapshot:run.lootSnapshot||[],lootSnapshotCaptured:!!run.lootSnapshotCaptured };
}

/** Freeze a completed dungeon: remove surviving hostiles without kill callbacks and begin a one-time loot pull. */
export function finalizeEndgameWorld(world) {
  if (!world || world.kind !== 'dungeon' || !world.endgameRun?.complete) return false;
  world.endgameCompletionSafe = true;
  if (!world.endgameCompletionFinalized) {
    for (const creature of [...(world.creatures || [])]) {
      if (creature?.team === 'enemy') world.remove?.(creature);
    }
    retainWorldHazards(world, (hazard) => {
      if ((hazard?.team || hazard?.src?.team || hazard?.owner?.team) !== 'enemy') return true;
      hazard.dead = true;
      return false;
    });
    world.endgameCompletionFinalized = true;
  }
  world.endgameLootMagnetActive = true;
  if (!world.endgameLootMagnetStarted) {
    const queue = [];
    const run = world.endgameRun;
    // Restored completed runs already carry per-item magnet flags and accounting.
    // Only the first completion pass selects new items, so an opened Completion
    // Chest's released contents are never swept into the dungeon-wide pull.
    if (!run.lootMagnetAccounting?.started) {
      const selected = (world.loot || []).filter((loot) => loot && !loot._lootRemoved && !loot.endgameCompletionChestItem);
      const counts = countEndgameLoot(selected);
      run.lootMagnetAccounting = { started:true, before:{...counts}, selected:{...counts}, attracted:{}, collected:{}, deposited:{},
        remainingElsewhere:{}, failedPickup:{}, unaccounted:{}, finalized:false };
      for (const loot of selected) {
        loot.endgameDungeonMagnet = true;
        loot._endgameMagnetRunId = run.id;
        loot._endgameMagnetLastAt = Number(world.time) || 0;
      }
    }
    for (const loot of world.loot || []) {
      if (!loot || loot._lootRemoved || loot.endgameCompletionChestItem || !loot.endgameDungeonMagnet) continue;
      // A completed run keeps uncollected loot available while the player decides
      // when to leave. Invalidate the old expiry-heap entry rather than rescanning it.
      loot.fades = 0; loot._lootExpiryAt = Infinity; loot._lootFadeAt = Infinity;
      loot._lootTimerToken = (loot._lootTimerToken || 0) + 1;
      world.fadingLoot?.delete(loot);
      if (!Number.isFinite(loot._endgameMagnetLastAt)) loot._endgameMagnetLastAt = Number(world.time) || 0;
      queue.push(loot);
      if (loot.z > 0 || loot.vz > 0 || loot._lootLandingArc) world.movingLoot?.add(loot);
    }
    world.endgameMagnetQueue = queue;
    world.endgameMagnetQueueCursor = 0;
    world.endgameLootMagnetStarted = true;
  }
  return true;
}

/** Restore the exact captured live ground-loot set after deterministic map generation. */
export function restoreEndgameLootSnapshot(world, createLoot) {
  const run = world?.endgameRun;
  if (!run?.lootSnapshotCaptured || !Array.isArray(run.lootSnapshot) || typeof createLoot !== 'function') return 0;
  for (const loot of [...(world.loot || [])]) world.removeLoot?.(loot);
  let restored = 0;
  for (const saved of run.lootSnapshot) {
    if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y) || typeof saved.kind !== 'string' || !saved.kind.length) continue;
    if (saved.kind === 'item' && !saved.item) continue;
    const loot = createLoot(saved);
    if (!loot) continue;
    loot.t = Math.max(0, Number(saved.t) || 0);
    world.addLoot(loot);
    restored++;
  }
  return restored;
}

/** Idempotent per-character completion receipt shared by all completion rewards. */
export function claimEndgameRun(character, run) {
  if (!character || !run?.id) return false;
  character.endgameRunClaims ||= {};
  if (character.endgameRunClaims[run.id]) return false;
  character.endgameRunClaims[run.id] = true;
  const ids = Object.keys(character.endgameRunClaims);
  if (ids.length > 128) for (const oldId of ids.slice(0, ids.length - 128)) delete character.endgameRunClaims[oldId];
  return true;
}

/** A timed clear grants exactly one key and at most the next depth, never an award-scaled amount. */
export function advanceTimedEndgameProgression(character, run) {
  const depth = Math.floor(Number(run?.depth));
  if (!character || !run?.timed || run.progressionGranted || !Number.isSafeInteger(depth) || depth <= 100) return null;
  run.progressionGranted = true;
  character.keys = Math.max(0, Math.floor(Number(character.keys) || 0)) + 1;
  character.endgameHighestUnlockedDepth = Math.max(100, Math.floor(Number(character.endgameHighestUnlockedDepth) || 100), depth + 1);
  return { keys:1, nextDepth:depth + 1, highestUnlockedDepth:character.endgameHighestUnlockedDepth };
}
