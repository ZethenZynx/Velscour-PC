const TAU = Math.PI * 2;

function balancedOffsets(count, step, unmatchedSide, unmatchedRadius) {
  const offsets = [];
  const pairs = Math.floor(count / 2);
  for (let layer = 1; layer <= pairs; layer++) {
    offsets.push(-layer * step, layer * step);
  }
  if (count % 2) offsets.push(unmatchedSide * unmatchedRadius);
  return offsets;
}

function ringOffsets(baseCount, bonusCount) {
  const offsets = Array.from({ length: baseCount }, (_, i) => TAU * i / baseCount);
  const perGap = Math.floor(bonusCount / baseCount), remainder = bonusCount % baseCount;
  const gap = TAU / baseCount;
  for (let i = 0; i < baseCount; i++) {
    const count = perGap + (i < remainder ? 1 : 0);
    for (let j = 1; j <= count; j++) offsets.push(gap * (i + j / (count + 1)));
  }
  return offsets;
}

/** Relative projectile directions for additive projectile bonuses. */
export function projectileAngleOffsets({ baseCount = 1, bonusCount = 0, spread = 0, ring = false, random = false, unmatchedSide = 1, randomValue = Math.random } = {}) {
  const base = Math.max(1, Math.floor(Number(baseCount) || 1));
  const bonus = Math.max(0, Math.floor(Number(bonusCount) || 0));
  const total = base + bonus;
  if (ring) return ringOffsets(base, bonus);

  const span = Math.max(0, Number(spread) || 0);
  const native = base === 1 ? [0] : Array.from({ length: base }, (_, i) => (i / (base - 1) - 0.5) * span);
  if (random) {
    const half = span / 2 + 0.1;
    return [...native.map(() => (randomValue() * 2 - 1) * half), ...Array.from({ length: bonus }, () => (randomValue() * 2 - 1) * half)];
  }
  if (!bonus) return native;

  // A single native projectile always stays on the aim line. Its added shots
  // retain the former fan spacing while growing symmetrically around it.
  if (base === 1) {
    const step = total > 1 ? span / (total - 1) : 0;
    return [0, ...balancedOffsets(bonus, step, unmatchedSide, span / 2)];
  }

  // Native multi-shot skills keep their original firing directions. New
  // projectiles extend beyond the existing fan, alternating any unmatched ray.
  const step = span / (base - 1);
  const edge = span / 2;
  const extras = [];
  const pairs = Math.floor(bonus / 2);
  for (let layer = 0; layer < pairs; layer++) {
    const radius = edge + step * (layer + 0.5);
    extras.push(-radius, radius);
  }
  if (bonus % 2) extras.push(unmatchedSide * (edge + step * (pairs + 0.5)));
  return [...native, ...extras];
}
