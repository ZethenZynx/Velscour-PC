import { potionDescription, potionEffects, potionRankAtDepth, POTION_RANK_MAX } from './potions.mjs';

export const ORB_RANK_MAX = POTION_RANK_MAX;
export const ORB_KIND_BY_TYPE = Object.freeze({ health: 'orb_hp', mana: 'orb_mp', rejuvenation: 'orb_rejuv', fury: 'orb_fury' });
export const ORB_TYPE_BY_KIND = Object.freeze(Object.fromEntries(Object.entries(ORB_KIND_BY_TYPE).map(([type, kind]) => [kind, type])));
export const ORB_COLORS = Object.freeze({
  health: '#ff2a2a', mana: '#3a6aff', rejuvenation: '#c040ff', fury: '#ffa020',
});
export const ORB_DROP_PROFILE = Object.freeze({
  // Type odds remain those of the existing game. Rank is awarded by depth;
  // the existing source-specific drop rates are intentionally unchanged.
  clutter: Object.freeze({ health: 0.08, mana: 0.08, rejuvenation: 0.05, fury: 0.02 }),
  ordinaryMonster: Object.freeze({ health: 0.30, lowHealthBonus: 0.20, mana: 0.12, rejuvenation: 0.05, fury: 0.02, probabilityMultiplier: 'sqrt' }),
  champion: Object.freeze({ health: 1, extraHealth: 0.50, mana: 0.40, rejuvenation: 0.05, fury: 0.02, probabilityMultiplier: 'sqrt' }),
  unique: Object.freeze({ health: 1, extraHealth: 0.75, mana: 0.60, rejuvenation: 0.05, fury: 0.02, probabilityMultiplier: 'sqrt' }),
  boss: Object.freeze({ health: Object.freeze([2, 4]), mana: 1, rejuvenation: 0.05, fury: 0.02, probabilityMultiplier: 'sqrt' }),
  treasureChest: Object.freeze({ health: 0.75, rejuvenation: 0.05 }),
});

const ROMAN = Object.freeze(['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX']);
const clampRank = (rank) => Math.max(1, Math.min(ORB_RANK_MAX, Math.floor(Number(rank) || 1)));
export const ORB_PROGRESSION = Object.freeze(Array.from({ length: ORB_RANK_MAX }, (_, index) => {
  const rank = index + 1;
  const rejuv = potionEffects('rejuv', rank), fury = potionEffects('fury', rank);
  return Object.freeze({ rank,
    health: Object.freeze({ life: 0.20 + index * 0.01, mana: 0, duration: 0 }),
    mana: Object.freeze({ life: 0, mana: 0.15 + index * 0.01, duration: 0 }),
    rejuvenation: Object.freeze({ life: rejuv.life, mana: rejuv.mana, duration: 0 }),
    fury: Object.freeze({ ...fury, life: 0, mana: 0 }),
  });
}));
export function orbRankAtDepth(depth) { return potionRankAtDepth(depth); }
export function assignOrbRank(loot, depth) {
  if (!loot || !ORB_TYPE_BY_KIND[loot.kind]) return false;
  if (Number.isInteger(loot.rank) && loot.rank >= 1 && loot.rank <= ORB_RANK_MAX) return false;
  loot.rank = orbRankAtDepth(depth);
  return true;
}
export function orbName(kind, rank = 1) {
  const type = ORB_TYPE_BY_KIND[kind] || kind;
  const title = ({ health: 'Health Orb', mana: 'Mana Orb', rejuvenation: 'Rejuvenation Orb', fury: 'Fury Orb' })[type];
  if (!title) return 'Orb';
  const r = clampRank(rank);
  return r === 1 ? title : `${title} · Rank ${ROMAN[r - 1]}`;
}
export function orbEffects(kind, rank = 1) {
  const type = ORB_TYPE_BY_KIND[kind] || kind;
  const r = clampRank(rank);
  return ORB_PROGRESSION[r - 1]?.[type] || Object.freeze({ life: 0, mana: 0, duration: 0 });
}
export function orbDescription(kind, rank = 1) {
  const type = ORB_TYPE_BY_KIND[kind] || kind, e = orbEffects(type, rank);
  switch (type) {
    case 'health': return `Immediately restores ${+(e.life * 100).toFixed(2)}% of maximum Life.`;
    case 'mana': return `Immediately restores ${+(e.mana * 100).toFixed(2)}% of maximum Mana.`;
    case 'rejuvenation': return `Immediately restores ${+(e.life * 100).toFixed(2)}% of maximum Life and Mana.`;
    case 'fury': return potionDescription('fury', rank);
    default: return '';
  }
}
export function orbCoreColors(kind, override = null) {
  if (Array.isArray(override)) return [String(override[0] || ORB_COLORS[ORB_TYPE_BY_KIND[kind] || kind]), String(override[1] || override[0] || ORB_COLORS[ORB_TYPE_BY_KIND[kind] || kind])];
  if (typeof override === 'string' && override) return [override, override];
  const color = ORB_COLORS[ORB_TYPE_BY_KIND[kind] || kind] || '#d7c39a';
  return [color, color];
}
export function orbCoreCacheKey(kind, rank, size, colors = null) {
  return `${ORB_KIND_BY_TYPE[ORB_TYPE_BY_KIND[kind] || kind] || kind}|${clampRank(rank)}|${Math.max(1, Math.floor(Number(size) || 48))}|${orbCoreColors(kind, colors).join('|')}`;
}
