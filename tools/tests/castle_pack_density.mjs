// Compare Castle pack counts and placement safety across every generated variant.
// Run: node tools/tests/castle_pack_density.mjs [seeds per variant]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }) }),
  querySelector: () => null, dispatchEvent() {}, addEventListener() {},
};
const pack = read('assets/tiles/castle/pack.json'), ramparts = read('assets/tiles/castle/ramparts.json');
globalThis.fetch = async (url) => ({ ok: true, json: async () => String(url).includes('ramparts.json') ? ramparts : pack });
globalThis.Image = class { constructor() { this.width = 16384; this.height = 16384; } set src(_) { queueMicrotask(() => this.onload?.()); } };
const imp = (p) => import(pathToFileURL(path.join(root, p)));
const { loadCastlePack } = await imp('src/gfx/castle.js');
const { BIOME_BY_ID } = await imp('src/data/biomes.js');
const { generateOverworld } = await imp('src/world/overworld.js');
const { CASTLE_VARIANTS } = await imp('src/data/castles.js');
const { depthLevel } = await imp('src/data/depth.js');
const { makeMonster } = await imp('src/game/monster.js');
const { createCastleRun } = await imp('src/game/darkforest.js');
const { castle3dTick } = await imp('src/game/castle3d.js');
const { UI } = await imp('src/ui/ui.js');
await loadCastlePack();
UI.msgEl = { innerHTML: '', classList: { toggle() {} }, style: {} };
UI.logEl = null;

const seeds = Math.max(1, Number(process.argv[2]) || 2), biome = BIOME_BY_ID.castle;
let oldPacks = 0, newPacks = 0, oldEnemies = 0, newEnemies = 0, densityEnemies = 0, environmentalEnemies = 0,
  newNormalPacks = 0, championPacks = 0, elapsed = 0;
const environmentalCounts = new Map();
for (const variant of CASTLE_VARIANTS) for (let seed = 1; seed <= seeds; seed++) {
  const t0 = performance.now(), gen = generateOverworld(30, biome, seed * 7717 + 3, variant.id), map = gen.map;
  elapsed += performance.now() - t0;
  const regular = gen.spawns.filter((s) => s.rank !== 'boss');
  const added = regular.filter((s) => s.castleDensityBonus);
  const environmental = regular.filter((s) => s.castleEnvironmentalBonus);
  for (const s of environmental) environmentalCounts.set(s.castleEnvironment, (environmentalCounts.get(s.castleEnvironment) || 0) + 1);
  const baseline = regular.filter((s) => !s.castleDensityBonus && !s.castleEnvironmentalBonus);
  if (added.length !== 22) throw new Error(`${variant.id} seed ${seed}: expected 22 bonus packs, got ${added.length}`);
  if (added.some((s) => s.rank !== 'normal')) throw new Error(`${variant.id} seed ${seed}: density increase added an elite pack`);
  if (environmental.length !== map.castleEnvironmentalPackCount) throw new Error(`${variant.id} seed ${seed}: environmental count metadata is inconsistent`);
  if (environmental.some((s) => s.rank !== 'normal' || s.n < 2 || s.n > 5)) throw new Error(`${variant.id} seed ${seed}: an environmental group has an invalid rank or size`);
  for (const required of ['siege-camp', 'graveyard', 'courtyard']) {
    if (!environmental.some((s) => s.castleEnvironment === required)) throw new Error(`${variant.id} seed ${seed}: no ${required} group spawned`);
  }
  for (const s of environmental) {
    if (!s.castleEnvironmentAnchor || Math.hypot(s.x - s.castleEnvironmentAnchor[0], s.y - s.castleEnvironmentAnchor[1]) > 9.01)
      throw new Error(`${variant.id} seed ${seed}: ${s.castleEnvironment} group is not near its environmental anchor`);
    if (!map.circleFree(s.x, s.y, 0.35) || !map.walkable(s.x, s.y)) throw new Error(`${variant.id} seed ${seed}: environmental group is blocked or unreachable`);
    if (regular.some((other) => other !== s && Math.hypot(other.x - s.x, other.y - s.y) < 6.99))
      throw new Error(`${variant.id} seed ${seed}: environmental groups overlap`);
  }
  const increase = added.length / baseline.length * 100;
  if (increase < 25 || increase > 35) throw new Error(`${variant.id} seed ${seed}: pack increase ${increase.toFixed(1)}% is outside 25–35%`);
  for (const s of added) {
    if (!map.circleFree(s.x, s.y, 0.35)) throw new Error(`${variant.id} seed ${seed}: added pack is inside a wall or obstacle`);
    if (regular.some((other) => other !== s && Math.hypot(other.x - s.x, other.y - s.y) < 6.99)) throw new Error(`${variant.id} seed ${seed}: added pack overlaps another group`);
  }

  // These are the same reachability and collision checks used by the Castle generator before its gate tiles are sealed.
  const objectiveSpawns = regular.filter((s) => s.castleObjective);
  if (objectiveSpawns.length !== 2) throw new Error(`${variant.id} seed ${seed}: expected both side objectives`);
  if (objectiveSpawns.some((s) => s.rank !== 'unique' || s.n !== 1 || s.castleGateGuardianId !== `castle-gate-guardian:${s.castleObjective}`))
    throw new Error(`${variant.id} seed ${seed}: gate objective leads must have the explicit Unique guardian identity`);
  if (regular.some((s) => s.rank === 'unique' && !s.castleGateGuardianId))
    throw new Error(`${variant.id} seed ${seed}: an unrelated Castle Unique was tagged as a gate guardian`);
  if (regular.some((s) => s.castleGateGuardianId && s.rank !== 'unique'))
    throw new Error(`${variant.id} seed ${seed}: gate guardian rank drifted from Unique`);
  for (const spawn of objectiveSpawns) {
    const world = { kind: 'dungeon', depth: 30, biome, dungeonAffixes: [] };
    const monster = makeMonster(world, spawn.arch, biome, depthLevel(30), spawn.rank, spawn.x, spawn.y, 0, spawn.look);
    monster.name = spawn.name; monster.castleGateGuardianId = spawn.castleGateGuardianId;
    if (monster.rank !== 'unique' || monster.castleGateGuardianId !== `castle-gate-guardian:${spawn.castleObjective}`
      || !(monster.maxHp > 0 && monster.dmg > 0 && monster.xp > 0 && monster.scale >= 1.3 && monster.aura === '#ffb030' && monster.affixes?.length))
      throw new Error(`${variant.id} seed ${seed}: ${spawn.castleGateGuardianId} did not receive the actual Unique-rank attributes`);
  }
  const closedGateReach = map.movementReachable(gen.start, 0.24);
  for (const s of [...added, ...objectiveSpawns]) {
    if (!map.walkable(s.x, s.y) || !map.circleFree(s.x, s.y, 0.35)) throw new Error(`${variant.id} seed ${seed}: blocked spawn ${s.name || s.arch}`);
  }
  for (const s of objectiveSpawns) if (!map.movementCanReach(gen.start, [s.x, s.y], 0.24, closedGateReach))
    throw new Error(`${variant.id} seed ${seed}: ${s.castleGateGuardianId} is unreachable without passing its locked gate`);
  if (gen.spawns.filter((s) => s.rank === 'boss').length !== 1) throw new Error(`${variant.id} seed ${seed}: guardian count changed`);
  for (const s of regular) {
    const tile = Math.floor(s.y) * map.w + Math.floor(s.x);
    if (map.castleGateTiles.includes(tile)) throw new Error(`${variant.id} seed ${seed}: ${s.name || s.arch} spawned on a sealed gate crossing`);
  }
  for (const completeKey of ['siege', 'graveyard']) {
    const testMap = Object.assign(Object.create(Object.getPrototypeOf(map)), map, { block: map.block.slice(), drawbridge: { ...map.drawbridge, tiles: [...map.drawbridge.tiles], down: false, lowering: false, t: 0 }, castleGateLocked: true, castleGateUnlocked: false, castleGateCompletedGuardians: [], castleGateUnlockGuardianId: null });
    const objectiveTargets = objectiveSpawns.map((s) => ({ castleObjective: s.castleObjective, castleGateGuardianId: s.castleGateGuardianId, rank: s.rank, x: s.x, y: s.y, dead: false, hp: 100 }));
    const guardian = { rank: 'boss', dead: false };
    const unrelatedUnique = { rank: 'unique', dead: false, hp: 100, x: 7, y: 7 };
    const world = { map: testMap, boss: guardian, creatures: [...objectiveTargets, unrelatedUnique], portals: [], props: [], flowTimer: 0, castleFlow: null };
    const run = createCastleRun(world, { start: gen.start, castleObjectives: gen.castleObjectives, variant }, biome);
    if (!testMap.castleGateLocked || testMap.castleGateUnlocked) throw new Error(`${variant.id} seed ${seed}: gate did not start locked`);
    if (run.objectives.some((o) => o.target.rank !== 'unique')) throw new Error(`${variant.id} seed ${seed}: runtime gate guardian did not retain Unique rank attributes`);
    run.update();
    if (testMap.castleGateUnlocked) throw new Error(`${variant.id} seed ${seed}: an unrelated Unique opened the gate`);
    const completedTarget = objectiveTargets.find((s) => s.castleObjective === completeKey);
    if (seed % 2) { completedTarget.hp = 0; completedTarget.dead = false; }
    else { completedTarget.hp = 0; completedTarget.dead = true; }
    run.update();
    if (testMap.castleGateLocked || !testMap.castleGateUnlocked) throw new Error(`${variant.id} seed ${seed}: completing ${completeKey} did not unlock the gate`);
    if (run.objectives.filter((o) => o.complete).length !== 1) throw new Error(`${variant.id} seed ${seed}: completing one objective incorrectly completed both`);
    if (testMap.castleGateUnlockGuardianId !== `castle-gate-guardian:${completeKey}`
      || !testMap.castleGateCompletedGuardians.includes(testMap.castleGateUnlockGuardianId))
      throw new Error(`${variant.id} seed ${seed}: gate unlock was not recorded against the defeated guardian ID`);
    if (testMap.drawbridge.tiles.some((i) => testMap.block[i] !== 1)) throw new Error(`${variant.id} seed ${seed}: drawbridge collision released before its opening animation`);
    castle3dTick(world, 3);
    if (!testMap.drawbridge.down || testMap.drawbridge.tiles.some((i) => testMap.block[i] !== 0))
      throw new Error(`${variant.id} seed ${seed}: the opened gate did not remove drawbridge collision`);
    const portalsAfterDefeat = world.portals.length;
    run.update();
    if (world.portals.length !== portalsAfterDefeat || run.objectives.filter((o) => o.complete).length !== 1)
      throw new Error(`${variant.id} seed ${seed}: duplicate guardian completion processing`);
    const restored = createCastleRun(world, { start: gen.start, castleObjectives: gen.castleObjectives, variant }, biome);
    if (!testMap.castleGateUnlocked || testMap.castleGateLocked || restored.objectives.find((o) => o.guardianId === `castle-gate-guardian:${completeKey}`)?.complete !== true)
      throw new Error(`${variant.id} seed ${seed}: active-instance restoration lost gate or guardian state`);
    if (world.portals.some((p) => p.castleObjective === completeKey))
      throw new Error(`${variant.id} seed ${seed}: defeated guardian marker returned after restoration`);
  }

  const before = baseline.reduce((sum, s) => sum + s.n, 0), after = regular.reduce((sum, s) => sum + s.n, 0);
  densityEnemies += added.reduce((sum, s) => sum + s.n, 0);
  environmentalEnemies += environmental.reduce((sum, s) => sum + s.n, 0);
  oldPacks += baseline.length; newPacks += regular.length; oldEnemies += before; newEnemies += after;
  championPacks += regular.filter((s) => s.rank === 'champion').length; newNormalPacks += added.length;
}
const layouts = CASTLE_VARIANTS.length * seeds;
console.log(`Castle density: ${layouts} layouts across ${CASTLE_VARIANTS.length} variants.`);
const previousPackAverage = oldPacks / layouts + 22, nextPackAverage = newPacks / layouts;
console.log(`Pack records average: ${previousPackAverage.toFixed(1)} with the existing density update -> ${nextPackAverage.toFixed(1)} now (+${((nextPackAverage / previousPackAverage - 1) * 100).toFixed(1)}%).`);
console.log(`Regular enemy bodies average: ${((oldEnemies + densityEnemies) / layouts).toFixed(1)} with the existing density update -> ${(newEnemies / layouts).toFixed(1)} now (+${(environmentalEnemies / layouts).toFixed(1)} from environmental groups).`);
console.log(`Unrelated Champion patrols remain unchanged by the gate guardian rank change: ${(championPacks / layouts).toFixed(1)} average; gate leads are 2 Unique guardians per layout.`);
console.log(`Average Castle generation time: ${(elapsed / layouts).toFixed(1)} ms per layout.`);
const environmentalAverage = [...environmentalCounts.values()].reduce((sum, n) => sum + n, 0) / layouts;
console.log(`Supplemental environmental packs: ${[...environmentalCounts].map(([k, v]) => `${k}=${(v / layouts).toFixed(1)}`).join(', ') || 'none'} (total ${environmentalAverage.toFixed(1)} per layout).`);
console.log(`Pack-count breakdown: ${(oldPacks / layouts).toFixed(1)} existing packs + 22 prior density packs + ${environmentalAverage.toFixed(1)} environmental packs = ${nextPackAverage.toFixed(1)} average total.`);
