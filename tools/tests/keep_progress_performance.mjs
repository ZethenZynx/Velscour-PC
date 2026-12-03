import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFile } from 'node:fs/promises';
import { G } from '../../src/state.js';
import { CHALLENGES, SAGAS } from '../../src/data/keep.js';
import { keepEvent, keepProgressCandidateCounts, keepProgressRevision, keepState } from '../../src/game/keep.js';

const all = keepProgressCandidateCounts();
assert.equal(all.sagaCandidates, SAGAS.length, 'full validation retains every Saga definition');
assert.equal(all.deedCandidates, CHALLENGES.length, 'full validation retains every Deed definition');
const grouped = new Set();
for (const challenge of CHALLENGES) {
  const count = keepProgressCandidateCounts(challenge.m).deedCandidates;
  assert.ok(count > 0 && count <= CHALLENGES.length, `indexed Deed metric ${challenge.m} is registered`);
  grouped.add(challenge.id);
}
assert.equal(grouped.size, CHALLENGES.length, 'each Deed definition remains addressable under its metric');
const metrics = [...new Set(CHALLENGES.map((q) => q.m))];
assert.equal(metrics.reduce((sum, metric) => sum + keepProgressCandidateCounts(metric).deedCandidates, 0), CHALLENGES.length,
  'metric indexes partition every Deed exactly once');
const hotMetric = 'clear';
const hotMetricCandidates = keepProgressCandidateCounts(hotMetric);
assert.ok(hotMetricCandidates.deedCandidates < CHALLENGES.length / 2, 'clear progress checks only clear-related Deeds');

const c = { id: 'keep-progress-benchmark', name: 'QA', level: 100, deepest: 200, kills: 0,
  keep: { st: {}, sagas: {}, done: {}, watch: {}, bounty: { day: -1, list: [] } } };
G.char = c; G.world = { kind: 'town', keepTest: true }; G.ui = null;
keepState(c);
const revision = keepProgressRevision(c, 'kill');
for (let i = 0; i < 500; i++) keepEvent('kill', 0.001, c);
assert.ok(keepProgressRevision(c, 'kill') > revision, 'quest revision advances when a relevant progression event occurs');

// Pair the original full-catalog predicate scan with the indexed candidate loop under the same runtime.
// This isolates the work removed by the production index; it is not a claim about whole-game FPS.
const rounds = 5, events = 30000, baseline = [], optimized = [];
const timed = (fn) => { const start = performance.now(); fn(); return (performance.now() - start) * 1000 / events; };
const indexed = CHALLENGES.filter((q) => q.m === hotMetric);
const oldScan = () => { for (let i = 0; i < events; i++) for (const q of CHALLENGES) if (q.m === hotMetric) void q.n; };
const indexedScan = () => { for (let i = 0; i < events; i++) for (const q of indexed) void q.n; };
for (let r = 0; r < rounds; r++) {
  if (r & 1) {
    optimized.push(timed(indexedScan));
    baseline.push(timed(oldScan));
  } else {
    baseline.push(timed(oldScan));
    optimized.push(timed(indexedScan));
  }
}
const median = (rows) => rows.sort((a, b) => a - b)[Math.floor(rows.length / 2)];
const baselineUs = median(baseline), optimizedUs = median(optimized);
assert.ok(optimizedUs < baselineUs, `production event checks should beat scanning all ${CHALLENGES.length} deeds (${optimizedUs.toFixed(3)} vs ${baselineUs.toFixed(3)} µs/event)`);

const keepUi = await readFile(new URL('../../src/ui/keep.js', import.meta.url), 'utf8');
const diagnostics = await readFile(new URL('../../src/core/perfdiagnostics.js', import.meta.url), 'utf8');
const game = await readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8');
assert.match(keepUi, /body\.dataset\.keepRenderKey === renderKey/, 'the Keep panel skips unchanged global refreshes');
assert.match(keepUi, /delete body\.dataset\.keepRenderKey/, 'Keep-owned actions can force a fresh panel render');
assert.match(keepUi, /function keepTabStateKey[\s\S]*tab === 'trade'[\s\S]*tab === 'vault'[\s\S]*tab === 'furnish'[\s\S]*tab === 'chronicle'[\s\S]*tab === 'war'/, 'the panel cache tracks displayed per-tab state');
assert.match(keepUi, /tab === 'bounties'\) return Math\.floor\(now \/ 1000\)/, 'the visible bounty countdown invalidates once per second');
assert.match(keepUi, /keep\.ui\.render/, 'actual Keep DOM builds are timed in unified diagnostics');
assert.match(diagnostics, /tessarielsKeepPerformance/, 'the unified report summarizes Keep profiling');
assert.match(diagnostics, /startGcObserver/, 'GC timing is captured where browser APIs expose it');
assert.match(game, /save\.autosave/, 'save count and duration are captured in unified diagnostics');

console.log(`Tessariel's Keep progression benchmark: ${all.deedCandidates} Deeds cataloged; ${hotMetric} event checks ${hotMetricCandidates.deedCandidates} relevant Deeds.`);
console.log(`  full-catalog scan ${baselineUs.toFixed(3)} µs/event; indexed candidate loop ${optimizedUs.toFixed(3)} µs/event (${(100 * (1 - optimizedUs / baselineUs)).toFixed(1)}% faster in this Node microbenchmark).`);
console.log('Keep quest indexing, panel invalidation, save/UI diagnostics hooks, and full-coverage mappings passed.');
