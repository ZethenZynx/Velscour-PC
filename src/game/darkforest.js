// The Dark Forest is a straightforward overworld dungeon: reach the guardian, defeat it, and leave through the opened portal.
import { G } from '../state.js';
import { UI } from '../ui/ui.js';
import { sfx } from '../core/audio.js';
import { recordDeveloperDiagnosticEvent } from '../core/developer-diagnostics.js';

export function createDarkForestRun(world, gen, biome, onSuccess = () => {}) {
  const guardian = world.boss;
  if (!guardian || guardian.rank !== 'boss') throw new Error('The Dark Forest must contain its guardian boss.');
  const runs = G.char?.darkForestRuns || (G.char && (G.char.darkForestRuns = {}));
  if (runs) { const record = runs[String(world.depth)] || (runs[String(world.depth)] = { seed: gen.seed }); record.seed ??= gen.seed; }
  const run = {
    runtimeMode: 'static',
    id: 'dark_forest',
    title: 'The Forest Guardian',
    description: 'Follow the forest path to its guardian. Optional labyrinths north and south hide deep treasure and may shelter an altar or shrine; defeat the guardian to open the exit.',
    type: 'forest',
    completed: false,
    failed: false,
    active: true,
    guardian,
    get target() { return guardian.dead ? null : guardian; },
    get shrine() { return guardian; },
    get markers() { return []; },
    get route() { return []; },
    get stage() { return guardian.dead ? 1 : 0; },
    get escort() { return null; },
    get routeIndex() { return 0; },
    get objective() { return guardian.dead ? undefined : guardian; },
    get hud() { return { title: 'Forest Guardian', beat: guardian.dead ? 1 : 0, total: 1, timer: '', progress: guardian.dead ? 'The exit is open' : 'Defeat the guardian to open the exit' }; },
    bossDefeated() {
      if (run.completed || !guardian.dead || world.creatures?.some((enemy) => enemy.team === 'enemy' && enemy.rank === 'boss' && !enemy.dead)) return;
      run.completed = true;
      run.active = false;
      onSuccess?.(run);
    },
  };
  return run;
}

export function createCastleRun(world, gen, biome, onSuccess = () => {}) {
  const guardian = world.boss;
  if (!guardian || guardian.rank !== 'boss') throw new Error('The Castle must contain its guardian boss.');
  const objectiveKeys = new Set((gen.castleObjectives || []).map((site) => site.key));
  world.portals = (world.portals || []).filter((portal) => !objectiveKeys.has(portal.castleObjective));
  const objectives = (gen.castleObjectives || []).map((site) => {
    const guardianId = site.guardianId || `castle-gate-guardian:${site.key}`;
    const target = world.creatures.find((m) => m.castleGateGuardianId === guardianId)
      || world.creatures.find((m) => m.castleObjective === site.key);
    if (!target) throw new Error(`The Castle ${site.key} objective did not spawn.`);
    target.castleGateGuardianId ||= guardianId; // retain compatibility with restored pre-ID encounter instances
    if (target.rank !== 'unique') throw new Error(`The Castle gate guardian ${guardianId} must be Unique.`);
    const accessible = !!(world.map.movementCanReach?.(gen.start, [target.x, target.y], 0.24)
      && world.map.walkable(target.x, target.y) && world.map.circleFree(target.x, target.y, 0.35));
    if (!accessible) throw new Error(`The Castle gate guardian ${guardianId} is not reachable on walkable ground.`);
    const marker = {
      x: target.x, y: target.y, type: 'objective', active: true,
      color: site.key === 'graveyard' ? '#b98aff' : '#ffb45e',
      label: site.label, castleObjective: site.key,
    };
    const complete = !!(target.dead || target.hp <= 0 || world.map.castleGateCompletedGuardians?.includes(guardianId));
    if (!complete) world.portals.push(marker);
    recordDeveloperDiagnosticEvent('castle-gate-guardian-spawned', {
      environmentId: biome?.id || world.biome?.id || 'castle', variantId: gen.variant?.id || biome?.variant || null,
      depth: world.depth ?? null, guardianId, rank: target.rank,
      position: { x: Number(target.x?.toFixed?.(2) ?? target.x), y: Number(target.y?.toFixed?.(2) ?? target.y) },
      accessible,
      gateId: 'castle-main-drawbridge', alreadyDefeated: complete,
    }, 'info');
    return { ...site, guardianId, target, marker, complete };
  });
  if (objectives.length !== 2) throw new Error('Every Castle must contain both outside objectives.');
  const unlockGate = (guardianId) => {
    const map = world.map;
    if (map.castleGateUnlocked) return;
    map.castleGateCompletedGuardians ||= [];
    if (!map.castleGateCompletedGuardians.includes(guardianId)) map.castleGateCompletedGuardians.push(guardianId);
    map.castleGateUnlocked = true; map.castleGateLocked = false;
    for (const i of map.castlePosternTiles || []) map.block[i] = 0;
    map.touchMinimapTerrain?.();
    map._stepMask = null; map._terr = null; map.flowFrom = [-999, -999]; world.flowTimer = 0; world.castleFlow = null;
    map.castleGateUnlockGuardianId = guardianId;
    recordDeveloperDiagnosticEvent('castle-gate-unlocked', {
      environmentId: biome?.id || world.biome?.id || 'castle', variantId: gen.variant?.id || biome?.variant || null,
      depth: world.depth ?? null, gateId: 'castle-main-drawbridge', guardianId,
      posternCollisionRemaining: (map.castlePosternTiles || []).filter((i) => map.block[i]).length,
      drawbridgeCollisionRemaining: (map.drawbridge?.tiles || []).filter((i) => map.block[i]).length,
    }, 'info');
    UI.centerMsg('CASTLE GATE OPEN', 'The outer gate and postern are unsealed. The second side objective is optional.', 3.2);
    UI.log('The Castle Gate opens. You may enter the keep; the other outside objective remains optional.', '#ffd080');
    sfx('gate');
  };
  // If an active instance was restored after the guardian's lethal hit but
  // before the scenario tick ran, complete that already-earned gate event.
  if (!world.map.castleGateUnlocked) {
    const defeatedGuardian = objectives.find((o) => o.complete);
    if (defeatedGuardian) unlockGate(defeatedGuardian.guardianId);
  }
  const run = {
    id: 'castle',
    title: 'Castle Gate',
    description: 'Complete either the siege camp or graveyard objective to open the castle gate. The second objective is optional.',
    type: 'castle',
    completed: false,
    failed: false,
    active: true,
    guardian,
    objectives,
    get target() { return guardian.dead ? null : guardian; },
    get shrine() { return objectives.find((o) => !o.complete)?.target || guardian; },
    get markers() { return objectives.filter((o) => !o.complete).map((o) => o.marker); },
    get route() { return []; },
    get stage() { return world.map.castleGateUnlocked ? 1 : 0; },
    get escort() { return null; },
    get routeIndex() { return 0; },
    get objective() { const o = objectives.find((q) => !q.complete); return o ? { x: o.target.x, y: o.target.y, reach: 2 } : guardian.dead ? undefined : guardian; },
    get hud() {
      const done = objectives.filter((o) => o.complete).length;
      const status = objectives.map((o) => `${o.label}: ${o.complete ? 'complete' : 'open'}`).join(' · ');
      return {
        title: 'Castle Gate',
        beat: world.map.castleGateUnlocked ? 1 : 0,
        total: 1,
        timer: '',
        progress: world.map.castleGateUnlocked ? `The gate is open · ${status}` : `${status} · complete either objective to open the gate`,
      };
    },
    update() {
      for (const o of objectives) if (!o.complete && (o.target.dead || o.target.hp <= 0)) {
        o.complete = true;
        world.map.castleGateCompletedGuardians ||= [];
        if (!world.map.castleGateCompletedGuardians.includes(o.guardianId)) world.map.castleGateCompletedGuardians.push(o.guardianId);
        world.portals = world.portals.filter((p) => p !== o.marker);
        recordDeveloperDiagnosticEvent('castle-gate-guardian-defeated', {
          environmentId: biome?.id || world.biome?.id || 'castle', variantId: gen.variant?.id || biome?.variant || null,
          depth: world.depth ?? null, gateId: 'castle-main-drawbridge', guardianId: o.guardianId,
          rank: o.target.rank, health: Number(o.target.hp) || 0,
        }, 'info');
        UI.centerMsg(`${o.label} DEFEATED`, world.map.castleGateUnlocked ? 'The other outside objective remains optional.' : 'The Castle Gate is opening.', 2.6);
        if (!world.map.castleGateUnlocked) unlockGate(o.guardianId);
      }
    },
    bossDefeated() {
      if (run.completed || !guardian.dead || world.creatures?.some((enemy) => enemy.team === 'enemy' && enemy.rank === 'boss' && !enemy.dead)) return;
      run.completed = true;
      run.active = false;
      onSuccess?.(run);
    },
  };
  return run;
}
