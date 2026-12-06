// The Hearthstone: a third special button beside MADNESS and SMITE. It refills over HEARTH_FILL seconds spent in
// the dungeon (like MADNESS) and, when full, the button (or H) carries the hero straight back to town from
// anywhere in a level — opening a two-way portal between the dungeon and town.
// Wiring: game.update -> hearthTick, hud.js shows the button, game.js -> useHearth (H key / button).
import { G } from '../state.js';
import { rand, chance, TAU } from '../core/util.js';
import { sfx, playMusic, setAmbience } from '../core/audio.js';
import { camera } from '../core/view.js';
import { addEffect, Ring, Column, sparkle, spawn, floatText } from '../gfx/vfx.js';
import { UI } from '../ui/ui.js';
import { HUD } from '../ui/hud.js';
import { keepTileSets } from '../core/assets.js';
import { FINAL_DEPTH } from '../data/depth.js';
import { recordDeveloperDiagnosticEvent } from '../core/developer-diagnostics.js';
import { findReachableInteractableSpot } from '../core/interactable-hit.js';

export const HEARTH_FILL = 600; // seconds in the dungeon to refill (10 minutes)
const CHANNEL = 1.6; // seconds of swirling light before the hero is carried home

let channel = null; // { t, world, startX, startY, effects } while the stone is being invoked
let activeHearth = null; // { dungeonWorld, dungeonX, dungeonY, dungeonPortal, townPortal, townWorld, depth }
let finishing = false;
let returning = false;

/** Meter 0..1; a hero who has never used the stone starts with it full. */
export const hearthOf = (c = G.char) => (c ? (c.hearth ?? 1) : 0);
const inDungeon = () => !!G.world && G.world.kind === 'dungeon' && !!G.player && !G.player.dead;
export const hearthReady = () => !!G.char && !finishing && hearthOf() >= 1 && inDungeon();
export const hearthChanneling = () => !!channel;
export const hearthPortalActive = () => !!activeHearth;
export const getActiveHearth = () => activeHearth;
/** Seconds left until the stone is ready again. */
export const hearthSecondsLeft = (c = G.char) => Math.max(0, Math.ceil((1 - hearthOf(c)) * HEARTH_FILL));

/** Cancel active channel if hero moves or leaves. */
export function cancelHearth(reason = 'moved') {
  if (!channel) return;
  const p = G.player;
  if (channel.effects) {
    for (const ef of channel.effects) {
      if (ef) ef.t = ef.dur;
    }
  }
  channel = null;
  if (reason === 'moved' && p) {
    floatText(p.x, p.y, 90, 'Interrupted', '#ff8888', 14, { life: 1.0 });
    UI.log('Hearthstone teleport cancelled: you moved.', '#ff9999');
    sfx('error', 0.8);
  }
}

/** Close active Hearthstone portals in dungeon and town. */
export function closeHearthPortals() {
  if (!activeHearth) { G.hearthSuspendedWorld = null; return; }
  const { dungeonWorld, dungeonPortal, townPortal, townWorld } = activeHearth;
  if (dungeonWorld?.portals && dungeonPortal) {
    const idx = dungeonWorld.portals.indexOf(dungeonPortal);
    if (idx >= 0) dungeonWorld.portals.splice(idx, 1);
  }
  if (G.world?.portals && townPortal) {
    const idx = G.world.portals.indexOf(townPortal);
    if (idx >= 0) G.world.portals.splice(idx, 1);
  }
  if (townWorld?.portals && townPortal && townWorld !== G.world) {
    const idx = townWorld.portals.indexOf(townPortal);
    if (idx >= 0) townWorld.portals.splice(idx, 1);
  }
  activeHearth = null;
  G.hearthSuspendedWorld = null;
}

/** Fills while the hero is in the dungeon; carries out the channel once it finishes. */
export function hearthTick(dt) {
  const c = G.char;
  if (!c) return;

  // Keep town portal present if activeHearth is open in town
  if (activeHearth) {
    if (G.world?.kind === 'town') {
      let placementFailed = false;
      if (activeHearth.townWorld && activeHearth.townWorld !== G.world) {
        // A congested/randomized town can have no valid pad on its first
        // frame. Retry periodically rather than running pathfinding every
        // frame, and never copy the old town coordinates into the new town.
        const now = Date.now();
        const position = activeHearth.placementRetryAt > now ? null : findPortalPosition(G.world, G.player);
        if (position) {
          const oldPortals = activeHearth.townWorld.portals || [];
          const oldIndex = oldPortals.indexOf(activeHearth.townPortal);
          if (oldIndex >= 0) oldPortals.splice(oldIndex, 1);
          [activeHearth.townPortal.x, activeHearth.townPortal.y] = position;
          activeHearth.townWorld = G.world;
          activeHearth.placementRetryAt = 0;
          activeHearth.placementFailureTown = null;
        } else {
          placementFailed = true;
          activeHearth.placementRetryAt = now + 2000;
          const key = G.world.townId || G.world.biome?.id || G.world.id || 'town';
          if (activeHearth.placementFailureTown !== key) {
            activeHearth.placementFailureTown = key;
            recordDeveloperDiagnosticEvent('hearthstone-portal-placement-failed', {
              townId: String(key).slice(0, 100), depth: Number(activeHearth.depth) || null,
            }, 'error');
          }
          // Keep the old portal reference intact until a valid replacement is
          // found. A transiently obstructed randomized town must not destroy
          // the only route back to the suspended dungeon.
        }
      }
      if (!placementFailed && !G.world.portals.includes(activeHearth.townPortal)) {
        G.world.portals.push(activeHearth.townPortal);
      }
    } else if (G.world?.kind === 'dungeon' && G.world !== activeHearth.dungeonWorld) {
      // Left for a different dungeon without taking the portal; close the old portals
      closeHearthPortals();
    }
  }

  if (channel) {
    const p = G.player;
    if (G.world !== channel.world || !p || p.dead) {
      cancelHearth('lost');
      return;
    }

    // Check if player moved
    const moved = p.moving || (Math.hypot(p.x - channel.startX, p.y - channel.startY) > 0.05);
    if (moved) {
      cancelHearth('moved');
      return;
    }

    channel.t += dt;
    if (chance(dt * 40)) {
      const a = rand(TAU), r = rand(0.4, 1.1);
      spawn({ type: 'glow', x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, z: rand(0, 20), vz: rand(60, 140), life: rand(0.5, 0.9), size: rand(2, 4), size1: 0, color: chance(0.5) ? '#7fd8ff' : '#ffffff', add: true });
    }
    if (channel.t >= CHANNEL) void finish();
    return;
  }

  if (inDungeon() && hearthOf(c) < 1) {
    c.hearth = Math.min(1, hearthOf(c) + dt / HEARTH_FILL);
    if (c.hearth >= 1) {
      sfx('ready_hearth', 0.5);
      UI.log('Your <b style="color:#7fd8ff">Hearthstone</b> is ready: press HEARTH (H) to return to town from anywhere.', '#9fe4ff');
    }
  }
}

/** The button / H key: begin the trip home. */
export function useHearth() {
  if (G.world?.phobosExpedition) {
    UI.dialog({ title: 'Conclude Phobos Expedition?', html: '<p>Using your Hearthstone leaves Phobos and permanently ends this expedition. Keys are not refunded.</p>', buttons: [
      { label: 'Stay' }, { label: 'Return to Town', cls: 'red', fn: () => G.game?.enterTown?.(false, { phobosConclude: true }) },
    ] });
    return false;
  }
  if (channel || finishing || !hearthReady()) {
    if (!channel && G.char && G.world?.kind === 'dungeon' && hearthOf() < 1) {
      const s = hearthSecondsLeft();
      UI.log(`The Hearthstone is still cold: ready in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.`, '#8aa8c0');
      sfx('error');
    }
    return false;
  }
  const p = G.player;
  const ring = new Ring(p.x, p.y, 1.4, 0.2, CHANNEL, '#7fd8ff', 4);
  const col = new Column(p.x, p.y, '#9fe4ff', CHANNEL, 26, 280);
  addEffect(ring);
  addEffect(col);

  channel = {
    t: 0,
    world: G.world,
    startX: p.x,
    startY: p.y,
    effects: [ring, col],
  };

  G.smiteArmed = false;
  p.path = null; p.moveTarget = null; p.attackTarget = null;
  p.moving = false;

  floatText(p.x, p.y, 90, 'Hearthstone', '#9fe4ff', 16, { life: 1.6 });
  sfx('portal', 0.8);
  return true;
}

async function finish() {
  if (finishing) return;
  const p = G.player, w = G.world;
  channel = null;
  if (!p || !w) return;
  const dungeonX = p.x, dungeonY = p.y, dungeonWorld = w, depth = w.depth;
  const departure = { x: p.x, y: p.y, z: Number(p.z) || 0, facing: Number(p.facing) || 0,
    cameraX: Number(camera.x) || 0, cameraY: Number(camera.y) || 0 };
  const character = G.char, oldHearth = hearthOf(character), townTransition = G.game?.enterTown;
  if (!character || typeof townTransition !== 'function') return;
  finishing = true;
  const townEntryKeys = ['depth', 'lastTown', 'townVisitCount', 'visitedAct2Town', 'visitedAct3Town', 'visitedAct4Town',
    'act2AutoTravelDone', 'act3AutoTravelDone', 'act4AutoTravelDone'];
  const oldTownEntry = Object.fromEntries(townEntryKeys.map((key) => [key, {
    present: Object.prototype.hasOwnProperty.call(character, key), value: character[key],
  }]));
  closeHearthPortals();
  G.hearthSuspendedWorld = dungeonWorld;
  try {
    // Town transitions for Acts II–IV load asynchronously. Wait for the actual
    // town world before attaching the return portal; otherwise it is attached
    // to the departing world and a later tick has to guess which town to fix.
    const entered = await townTransition.call(G.game, false, { preserveHearthPortals: true });
    const townWorld = G.world;
    if (entered === false || !townWorld || townWorld.kind !== 'town' || townWorld === dungeonWorld) {
      throw new Error('The destination town did not finish loading.');
    }
    const dungeonPortal = {
      x: dungeonX, y: dungeonY, type: 'town', active: true, color: '#7fd8ff', reach: 1.6,
      label: 'Return to Town', hearth: true,
      use: () => { sfx('portal'); void G.game?.enterTown?.(false, { preserveHearthPortals: true }); },
    };
    (dungeonWorld.portals ||= []).push(dungeonPortal);
    const townPortalPosition = findPortalPosition(townWorld, G.player);
    if (!townPortalPosition) throw new Error('No clear, walkable Hearthstone portal pad was available in town.');
    const [tx, ty] = townPortalPosition;
    const isExploration = !!dungeonWorld.unboundExploration, uFloor = dungeonWorld.unboundExploration?.floor;
    const portalLabel = isExploration ? `Return to Unbound Floor ${uFloor}`
      : (dungeonWorld.unbound ? 'Return to Velscour Unbound' : `Return to Depth ${depth || 1}`);
    const townPortal = {
      x: tx, y: ty, type: 'dungeon', active: true, color: '#7fd8ff', reach: 1.6,
      label: portalLabel, hearth: true,
      use: () => { void returnFromHearth(); },
    };
    (townWorld.portals ||= []).push(townPortal);
    activeHearth = { dungeonWorld, dungeonX, dungeonY, departure, dungeonPortal, townPortal, townWorld,
      townX: p.x, townY: p.y, depth, characterId: character.id || character.uid || character.name || null,
      instanceId: `hearth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` };
    character.hearth = 0;
    // Hearthstone is a location transition only. It must not mark the current
    // floor clear or advance campaign/endgame progression.
    G.game.autosave?.();
    addEffect(new Ring(dungeonX, dungeonY, 0.2, 3, 0.4, '#ffffff', 6));
    sparkle(dungeonX, dungeonY, 30, '#bfeaff', 26, 0.8);
    addEffect(new Ring(tx, ty, 0.2, 2.5, 0.5, '#7fd8ff', 5));
    sparkle(tx, ty, 25, '#bfeaff', 20, 0.6);
    camera.shake(3); sfx('portal');
    const logLabel = isExploration ? `Unbound Floor ${uFloor}`
      : (dungeonWorld.unbound ? 'Velscour Unbound' : `Depth ${depth || 1}`);
    UI.log(`A portal to <b>${logLabel}</b> remains open in town.`, '#9fe4ff');
    recordDeveloperDiagnosticEvent('hearthstone-portal-created', {
      characterId: String(activeHearth.characterId || '').slice(0, 100), instanceId: activeHearth.instanceId,
      dungeonWorldId: String(dungeonWorld.id || '').slice(0, 100), biome: String(dungeonWorld.biome?.id || '').slice(0, 100),
      mode: isExploration ? 'unbound-exploration' : dungeonWorld.unbound ? 'unbound' : dungeonWorld.endgameRun ? 'infinite-endgame' : 'campaign-or-special',
      depth: Number(depth) || null, townId: String(townWorld.townId || townWorld.biome?.id || '').slice(0, 100),
      departure: { x: departure.x, y: departure.y, z: departure.z }, townPosition: { x: tx, y: ty },
      renderer: hearthRendererKind(dungeonWorld), dungeonSuspended: G.hearthSuspendedWorld === dungeonWorld,
    }, 'info');
  } catch (error) {
    character.hearth = oldHearth;
    if (G.char === character) for (const [key, saved] of Object.entries(oldTownEntry)) {
      if (saved.present) character[key] = saved.value; else delete character[key];
    }
    for (const target of [dungeonWorld, G.world, activeHearth?.townWorld]) {
      if (target?.portals) target.portals = target.portals.filter((portal) => !portal.hearth);
    }
    if (activeHearth?.dungeonWorld === dungeonWorld) activeHearth = null;
    if (G.char === character && G.world !== dungeonWorld) {
      try { G.game.setWorld(dungeonWorld, [dungeonX, dungeonY], G.world); }
      catch (restoreError) { console.error('Hearthstone could not restore its departure world.', restoreError); }
    }
    G.hearthSuspendedWorld = null;
    recordDeveloperDiagnosticEvent('hearthstone-transition-failed', {
      stage: 'town-entry', characterId: String(character.id || character.uid || character.name || '').slice(0, 100),
      instanceId: activeHearth?.instanceId || null, dungeonWorldId: String(dungeonWorld.id || '').slice(0, 100),
      townId: String(G.world?.townId || G.world?.biome?.id || '').slice(0, 100),
      departure: { x: departure.x, y: departure.y, z: departure.z }, renderer: hearthRendererKind(dungeonWorld),
      depth: Number(depth) || null, biome: dungeonWorld.biome?.id || null,
      message: String(error?.message || error).slice(0, 500),
    }, 'error');
    console.error('Hearthstone could not complete the town transition.', error);
    UI.log('The Hearthstone could not open the town. Your charge and dungeon are preserved; try again.', '#ff8060');
    G.game?.autosave?.();
  } finally {
    finishing = false;
  }
}

export function findPortalPosition(world, player) {
  const map = world?.map;
  if (!map || !player || typeof map.walkable !== 'function' || typeof map.circleFree !== 'function' || typeof map.findPath !== 'function') return null;
  const blocked = [...(world.portals || []), ...(world.npcs || []), ...(world.props || []), ...(world.buildings || [])]
    .filter((o) => Number.isFinite(o?.x) && Number.isFinite(o?.y));
  const start = [player.x, player.y];
  const valid = (x, y) => map.walkable(x, y) && map.circleFree(x, y, 0.38)
    && blocked.every((o) => Math.hypot(x - o.x, y - o.y) >= 1.5)
    && !!map.findPath(start[0], start[1], x, y, 9000, 0.34);
  // Search a deterministic spiral over a wider area than the original local
  // guesses. Each returned point is walkable, collision-free and reachable.
  for (let radius = 0; radius <= 12; radius += 1) {
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (radius && Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
      const x = Math.floor(player.x) + dx + 0.5, y = Math.floor(player.y) + dy + 0.5;
      if (!valid(x, y)) continue;
      // The anchor itself is a valid standing point and the path query above
      // confirms the portal can be reached with ordinary player navigation.
      return [x, y];
    }
  }
  return null;
}

export async function returnFromHearth() {
  if (!activeHearth || returning) return false;
  const hearth = activeHearth, { dungeonWorld, dungeonX, dungeonY, depth } = hearth;
  if (!G.game || !dungeonWorld || !G.world || G.world.kind !== 'town') return false;
  const currentCharacterId = G.char?.id || G.char?.uid || G.char?.name || null;
  if (hearth.characterId && currentCharacterId && hearth.characterId !== currentCharacterId) {
    recordDeveloperDiagnosticEvent('hearthstone-transition-failed', {
      stage: 'character-mismatch', depth: Number(depth) || null, worldId: String(dungeonWorld.id || '').slice(0, 100),
    }, 'error');
    return false;
  }
  const returnTown = G.world, returnPosition = [G.player?.x ?? hearth.townX, G.player?.y ?? hearth.townY];
  const startedAt = performance.now();
  returning = true;
  try {
    // Restore any released biome/3D renderer resources before handing control
    // back to the cached world. The world itself is never regenerated.
    await G.game.prepareWorldForHearthReturn?.(dungeonWorld);
    if (activeHearth !== hearth || G.world !== returnTown) {
      throw new Error('The Hearthstone destination changed before the return could complete.');
    }
    const dungeonMap = dungeonWorld.map;
    let [restoreX, restoreY] = [dungeonX, dungeonY];
    if (!dungeonMap?.walkable?.(restoreX, restoreY) || !dungeonMap?.circleFree?.(restoreX, restoreY, 0.38)) {
      const nearby = findReachableInteractableSpot(dungeonMap, dungeonWorld.startPos || [dungeonX, dungeonY], dungeonX, dungeonY, 8, 0.25, 0.38);
      if (!nearby) throw new Error('The saved departure position is no longer reachable in the suspended dungeon.');
      [restoreX, restoreY] = nearby;
    }
    if (G.game.reconcileDungeonWorld) G.game.reconcileDungeonWorld(dungeonWorld);
    const p = G.player;
    if (dungeonWorld.creatures && p) dungeonWorld.creatures = dungeonWorld.creatures.filter((c) => c !== p && !(c.summon && c.owner === p));
    keepTileSets(dungeonWorld.tileset);
    const townWorld = G.world, townX = p?.x ?? hearth.townX, townY = p?.y ?? hearth.townY;
    dungeonWorld._hearthResumePending = true;
    G.game.setWorld(dungeonWorld, [restoreX, restoreY], townWorld);
    if (G.world !== dungeonWorld) throw new Error('The cached dungeon did not become the active world.');
    if (hearth.departure) {
      p.z = hearth.departure.z;
      p.facing = hearth.departure.facing;
      if (restoreX === dungeonX && restoreY === dungeonY) {
        camera.x = hearth.departure.cameraX;
        camera.y = hearth.departure.cameraY;
      } else camera.follow(p.x, p.y, 0, true);
    }
    await G.game.warmArt?.();
    if (dungeonWorld.endgameRun && !dungeonWorld.endgameRun.complete) G.game.startEndgameRunClock?.(dungeonWorld);
    addEffect(new Ring(dungeonX, dungeonY, 0.2, 3, 0.4, '#ffffff', 6));
    sparkle(dungeonX, dungeonY, 30, '#bfeaff', 26, 0.8);
    camera.shake(3); sfx('portal');
    const title = dungeonWorld.unbound ? 'Velscour Unbound'
      : (dungeonWorld.unboundExploration ? `Unbound Floor ${dungeonWorld.unboundExploration.floor}`
        : `Depth ${dungeonWorld.depth}${dungeonWorld.depth > FINAL_DEPTH ? ' - Endless Torment' : ''}`);
    HUD.setArea(title, dungeonWorld.biome ? dungeonWorld.biome.name : 'Dungeon');
    playMusic('wilds', { delay: 2 });
    if (dungeonWorld.biome) setAmbience(dungeonWorld.biome.id);
    UI.log('Returned to the depths. The portals have closed.', '#9fe4ff');
    recordDeveloperDiagnosticEvent('hearthstone-transition-restored', {
      stage: 'complete', characterId: String(hearth.characterId || '').slice(0, 100), instanceId: hearth.instanceId || null,
      depth: Number(depth) || null, worldId: String(dungeonWorld.id || '').slice(0, 100),
      townId: String(returnTown.townId || returnTown.biome?.id || '').slice(0, 100),
      sameInstance: G.world === dungeonWorld, renderer: hearthRendererKind(dungeonWorld),
      departure: { x: hearth.departure?.x ?? dungeonX, y: hearth.departure?.y ?? dungeonY },
      restored: { x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)), z: Number(p.z) || 0 },
      elapsedMs: Math.round(performance.now() - startedAt),
    }, 'debug');
    closeHearthPortals();
    return true;
  } catch (error) {
    // Keep both portal references alive on failure so the player can retry.
    if (G.world === dungeonWorld) {
      try {
        G.game.setWorld(returnTown, returnPosition, dungeonWorld);
        await G.game.warmArt?.();
      } catch (restoreError) {
        console.error('Hearthstone could not return the character to town after a failed dungeon restore.', restoreError);
      }
    }
    recordDeveloperDiagnosticEvent('hearthstone-transition-failed', {
      stage: 'dungeon-resume', depth: Number(depth) || null, biome: dungeonWorld.biome?.id || null,
      characterId: String(hearth.characterId || '').slice(0, 100), instanceId: hearth.instanceId || null,
      worldId: String(dungeonWorld.id || '').slice(0, 100), townId: String(returnTown.townId || returnTown.biome?.id || '').slice(0, 100),
      departure: { x: hearth.departure?.x ?? dungeonX, y: hearth.departure?.y ?? dungeonY },
      renderer: hearthRendererKind(dungeonWorld), sameInstance: G.world === dungeonWorld,
      suspendedInstanceRetained: G.hearthSuspendedWorld === dungeonWorld || activeHearth?.dungeonWorld === dungeonWorld,
      message: String(error?.message || error).slice(0, 500),
    }, 'error');
    console.error('Hearthstone could not restore the original dungeon.', error);
    UI.log('The return portal could not restore the dungeon. Your portal and dungeon state are preserved; try again.', '#ff8060');
    return false;
  } finally {
    returning = false;
  }
}

function hearthRendererKind(world) {
  if (world?.seaRun) return 'sea-3d';
  if (world?.tower?.sp) return 'spires-3d';
  if (world?.tower?.g) return 'tower-3d';
  if (world?.cave?.cv) return 'cavern-3d';
  if (world?.cave?.dv) return 'dunes-3d';
  if (world?.cave?.av) return 'alpine-3d';
  return '2d';
}
