// Scenario runtimes are either dynamic (with an update(dt) lifecycle) or explicitly
// static (event-driven runs whose state changes only through encounters/interactions).
const invalidRunsReported = new WeakSet();

export function assertScenarioRuntime(run, owner = 'overworld scenario') {
  if (run?.runtimeMode === 'static') return run;
  if (!run || typeof run.update !== 'function') {
    throw new TypeError(`${owner} must return a dynamic run with update(dt), or declare runtimeMode: 'static'`);
  }
  return run;
}

/** Advance one dynamic scenario. Static runs are intentionally event-driven. */
export function tickScenarioRuntime(world, dt) {
  const run = world?.overworldScenario;
  if (!run || run.runtimeMode === 'static') return false;
  if (typeof run.update === 'function') {
    run.update(dt);
    return true;
  }

  // Runtime corruption should not throw on every animation frame. Region factories
  // are validated when they construct a run; this is a one-time secondary guard for
  // objects attached by external integrations or malformed restored state.
  if ((typeof run === 'object' || typeof run === 'function') && !invalidRunsReported.has(run)) {
    invalidRunsReported.add(run);
    console.error(`Invalid scenario runtime '${run.id || run.type || 'unknown'}': expected update(dt) or runtimeMode 'static'.`);
  }
  return false;
}
