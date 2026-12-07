/** Idempotent one-time migration for retired equipment and Trinket effects. */
export function migrateRetiredHeirloomItems(character) {
  if (!character || character.heirloomRemovalMigrationV1) return false;
  const visit = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return;
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (value?.type === 'gear' && value.relic === 'heir') { node[key] = null; continue; }
      if (value?.type === 'gear' && value.slot === 'trinket' && /^spell_/.test(value.legendary || '')) {
        value.legendary = 'universal_accord';
        delete value.classId; delete value.skillId;
      }
      if (value && typeof value === 'object') visit(value, depth + 1);
    }
  };
  visit(character);
  character.heirloomRemovalMigrationV1 = true;
  return true;
}

/** Remove only retired Heirloom vault gear and discoveries; preserve the new
 * structured Class Relic keys (h:<class-id>:<skill-id>). */
export function migrateRetiredReliquaryContent(reliquary) {
  if (!reliquary || reliquary.heirloomRemovalMigrationV1) return false;
  const visit = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return;
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (value?.type === 'gear' && value.relic === 'heir') node[key] = null;
      else if (value && typeof value === 'object') visit(value, depth + 1);
    }
  };
  visit(reliquary.tabs || []);
  reliquary.codex ||= {};
  for (const key of Object.keys(reliquary.codex)) if (/^h:[^:]+$/.test(key)) delete reliquary.codex[key];
  reliquary.heirloomRemovalMigrationV1 = true;
  return true;
}

/** Remove retired Heirloom-only Legacy identifiers while leaving every
 * unrelated achievement and measured progression value untouched. */
export function removeRetiredHeirloomLegacyProgress(legacy) {
  if (!legacy || typeof legacy !== 'object') return false;
  let changed = false;
  for (const key of ['earned', 'recent', 'notificationQueue', 'pendingNotifications']) if (Array.isArray(legacy[key])) {
    const kept = legacy[key].filter((id) => !/heirloom/i.test(String(id)));
    if (kept.length !== legacy[key].length) { legacy[key] = kept; changed = true; }
  }
  if (legacy.stats && typeof legacy.stats === 'object') for (const key of Object.keys(legacy.stats)) if (/heirloom/i.test(key)) { delete legacy.stats[key]; changed = true; }
  return changed;
}
