/** Read only explicitly owned resource pools; absent pools never reserve UI space. */
const POOLS = Object.freeze([
  ['mana', 'maxMana', 'Mana'], ['energy', 'maxEnergy', 'Energy'], ['focus', 'maxFocus', 'Focus'],
  ['rage', 'maxRage', 'Rage'], ['combo', 'maxCombo', 'Combo'], ['comboPoints', 'maxComboPoints', 'Combo'],
  ['essence', 'maxEssence', 'Essence'], ['holyPower', 'maxHolyPower', 'Holy Power'],
  ['chi', 'maxChi', 'Chi'], ['heat', 'maxHeat', 'Heat'], ['stamina', 'maxStamina', 'Stamina'],
]);

function pool(current, maximum, name, kind = '', color = null) {
  const now = Number(current), max = Number(maximum);
  return Number.isFinite(now) && Number.isFinite(max) && max > 0
    ? { current: Math.max(0, Math.min(max, now)), max, name, kind: kind || name.toLowerCase().replace(/\s+/g, '-'), color }
    : null;
}

export function enemyResourcePools(enemy) {
  if (!enemy || typeof enemy !== 'object') return [];
  const found = [];
  const primary = pool(enemy.primaryResource?.current ?? enemy.mana ?? enemy.energy,
    enemy.primaryResource?.max ?? enemy.maxMana ?? enemy.maxEnergy,
    enemy.primaryResource?.name || enemy.resourceName || (enemy.energy != null && enemy.mana == null ? 'Energy' : 'Mana'),
    enemy.primaryResource?.kind || 'primary-resource', enemy.primaryResource?.color);
  if (primary) found.push(primary);
  const seen = new Set(found.map((item) => item.name.toLowerCase()));
  const append = (item) => {
    if (item && !seen.has(item.name.toLowerCase())) { found.push(item); seen.add(item.name.toLowerCase()); }
  };
  const declared = enemy.resources || enemy.resourcePools || [];
  const entries = Array.isArray(declared) ? declared : Object.entries(declared);
  for (const entry of entries) {
    if (Array.isArray(entry)) append(pool(entry[1]?.current, entry[1]?.max, entry[1]?.name || entry[0], entry[1]?.kind, entry[1]?.color));
    else if (entry && typeof entry === 'object') append(pool(entry.current, entry.max, entry.name || entry.id || 'Resource', entry.kind || entry.id, entry.color));
  }
  if (enemy.secondaryResource && typeof enemy.secondaryResource === 'object') {
    append(pool(enemy.secondaryResource.current, enemy.secondaryResource.max, enemy.secondaryResource.name || 'Resource', enemy.secondaryResource.kind, enemy.secondaryResource.color));
  }
  for (const [currentKey, maxKey, label] of POOLS) {
    if (currentKey === 'mana' || currentKey === 'energy') continue;
    append(pool(enemy[currentKey], enemy[maxKey], label, currentKey));
  }
  if (enemy.classId === 'barbarian' && Number.isFinite(Number(enemy.rage)) && !seen.has('rage')) {
    append(pool(enemy.rage, enemy.maxRage ?? 100, 'Rage', 'rage'));
  }
  if (enemy.classId === 'rogue' && Number.isFinite(Number(enemy.rogue?.cp)) && !seen.has('combo')) {
    const max = enemy.rogue.maxCp ?? enemy.maxComboPoints ?? 5 + (enemy.st?.talents?.deeper_stratagem ? 1 : 0);
    append(pool(enemy.rogue.cp, max, 'Combo', 'combo'));
  }
  return found;
}
