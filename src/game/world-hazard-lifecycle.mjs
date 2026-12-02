/**
 * Update the hazards that belonged to a world at the start of a frame.
 * Callbacks may remove hazards (combat/death cleanup) or add new ones; removals
 * are honored immediately and additions begin on the next frame.
 */
export function updateWorldHazards(world, dt, { isRecording = () => false, onAugment = () => {} } = {}) {
  if (!Array.isArray(world?.hazards) || !world.hazards.length) return 0;
  const frame = [...new Set(world.hazards)];
  let updated = 0;
  for (let i = frame.length - 1; i >= 0; i--) {
    const hazard = frame[i];
    if (!hazard || hazard.world !== world) continue;
    // Also tolerate legacy callbacks that replace/filter the public collection
    // directly without calling removeHazard first.
    if (!world.hazards.includes(hazard)) { hazard.world = null; continue; }
    const keep = hazard.update(dt);
    updated++;
    if (hazard.world !== world) continue;
    if (keep === false || hazard.dead) {
      if (typeof world.removeHazard === 'function') world.removeHazard(hazard);
      else {
        const index = world.hazards.indexOf(hazard);
        if (index !== -1) { world.hazards.splice(index, 1); if (isRecording() && world.lifecycle) world.lifecycle.hazardsRemoved++; }
        if (hazard.world === world) hazard.world = null;
      }
    } else if (hazard.o?.aug) onAugment(hazard, dt);
  }
  return updated;
}
