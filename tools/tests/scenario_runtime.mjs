// Regression coverage for the overworld scenario update contract.
// Run: node tools/tests/scenario_runtime.mjs
import assert from 'node:assert/strict';
import { createOverworldScenario, SCENARIOS } from '../../src/game/overworld.js';
import { REGIONS } from '../../src/game/regions.js';
import { tickScenarioRuntime, assertScenarioRuntime } from '../../src/game/scenario-runtime.js';

// Register every region definition used by the live game so its factory is held
// to the same runtime contract as the general scenario registry.
for (const id of ['ghosttrain', 'siege', 'mines', 'hunt', 'mountain', 'summit', 'phobos', 'castle_velscour']) {
  await import(`../../src/game/regions/${id}.js`);
}

const biome = { id: 'overworld', roster: ['skeleton'] };
for (let id = 0; id < SCENARIOS.length; id++) {
  const gen = { seed: 90210 + id, scenarioId: id, shrine: [36.5, 35.5], sites: [[36.5, 35.5]] };
  const world = { portals: [], map: {} };
  const run = createOverworldScenario(world, gen, biome, () => {});
  assert.equal(typeof run.update, 'function', `scenario ${id} (${SCENARIOS[id][0]}) is dynamic`);
  assert.equal(tickScenarioRuntime({ overworldScenario: run }, 1 / 60), true,
    `scenario ${id} (${SCENARIOS[id][0]}) advances through the shared loop`);
}

for (const [id, region] of Object.entries(REGIONS)) {
  assert.equal(typeof region.createRun, 'function', `region ${id} registers a run factory`);
}

// Phobos is event-driven: the Ward Lord death callback completes it, and it has
// no timer, escort, phase, or other per-frame simulation to advance.
const phobos = REGIONS.phobos_city_family;
assert.ok(phobos, 'Phobos region is registered');
let wins = 0;
const phobosWorld = {};
const phobosRun = phobos.createRun(phobosWorld, {}, { phobosDistrict: 'market', phobosEnvironment: 'sunlit' }, 26, () => wins++);
assert.equal(phobosRun.runtimeMode, 'static');
assert.equal(phobosWorld.phobosDistrictRun, phobosRun);
assert.equal(phobosWorld.noAmbushRespawn, true);
assert.equal(tickScenarioRuntime({ overworldScenario: phobosRun }, 1 / 60), false);
phobosRun.bossDefeated(); phobosRun.bossDefeated();
assert.equal(phobosRun.completed, true);
assert.equal(wins, 1, 'event-driven boss completion remains one-shot');

// Dark Forest has the same static, event-driven lifecycle; no empty update()
// method is needed to satisfy the frame loop.
const darkForest = assertScenarioRuntime({ runtimeMode: 'static', bossDefeated() {} }, 'Dark Forest');
assert.equal(tickScenarioRuntime({ overworldScenario: darkForest }, 1 / 60), false);

let dynamicTicks = 0;
assert.equal(tickScenarioRuntime({ overworldScenario: { update(dt) { dynamicTicks += dt; } } }, 0.25), true);
assert.equal(dynamicTicks, 0.25);

// Corrupt external state is reported once per run instead of flooding every
// frame. Registered factories fail fast at creation via assertScenarioRuntime.
assert.throws(() => assertScenarioRuntime({ id: 'broken' }, 'Test region'), /must return a dynamic run/);
const originalError = console.error;
let errorCount = 0;
console.error = () => { errorCount++; };
try {
  const invalid = { id: 'broken' }, world = { overworldScenario: invalid };
  assert.equal(tickScenarioRuntime(world, 1 / 60), false);
  assert.equal(tickScenarioRuntime(world, 1 / 60), false);
  assert.equal(errorCount, 1);
} finally { console.error = originalError; }

console.log(`Scenario runtime OK: ${SCENARIOS.length} general scenarios updated; ${Object.keys(REGIONS).length} region factories registered; Phobos static lifecycle and loop safeguards verified.`);
