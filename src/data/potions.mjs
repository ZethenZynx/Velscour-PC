export const POTION_KINDS = Object.freeze(['hp', 'mp', 'rejuv', 'fury']);
export const POTION_RANK_MAX = 20;
const ROMAN = Object.freeze(['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX']);
export const POTION_TITLES = Object.freeze({ hp: 'Healing Potion', mp: 'Mana Potion', rejuv: 'Rejuvenation Potion', fury: 'Elixir of Fury' });

export function potionRankAtDepth(depth) {
  const d = Math.max(1, Math.floor(Number(depth) || 1));
  return Math.min(POTION_RANK_MAX, Math.floor((d - 1) / 25) + 1);
}

/** Ordinary potion drops favor the newest rank while retaining a small, nonzero chance for every earlier rank. */
export function potionRankDropDistribution(depthOrRank, { isRank = false, recede = 0.55 } = {}) {
  const maxRank = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(isRank ? Number(depthOrRank) || 1 : potionRankAtDepth(depthOrRank))));
  const decay = Math.max(0.01, Math.min(0.99, Number(recede) || 0.55));
  const weights = Array.from({ length: maxRank }, (_, index) => Math.pow(decay, maxRank - index - 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight, index) => Object.freeze({ rank: index + 1, weight, probability: weight / total }));
}

export function potionRankForDrop(depth, random = Math.random) {
  const distribution = potionRankDropDistribution(depth);
  let roll = Math.max(0, Math.min(0.999999999999, Number(random()) || 0));
  for (const entry of distribution) {
    roll -= entry.probability;
    if (roll < 0) return entry.rank;
  }
  return distribution[distribution.length - 1].rank;
}

/** Best rank legitimately reached by this character; current/next depth and separate mode progress are considered. */
export function potionRankForCharacter(character) {
  if (!character) return 1;
  const campaignUnlocked = Math.max(Number(character.depth) || 1, (Number(character.deepest) || 0) + 1);
  const availableDepth = Math.max(campaignUnlocked, Number(character.endgameHighestUnlockedDepth) || 0,
    Number(character.unboundExploration?.deepest) || 0, Number(character.unboundExploration?.depth) || 0);
  return potionRankAtDepth(availableDepth);
}

export function potionName(kind, rank = 1) {
  const title = POTION_TITLES[kind] || 'Potion';
  const r = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || 1)));
  return r === 1 ? title : `${title} · Rank ${ROMAN[r - 1]}`;
}

export function potionEffects(kind, rank = 1) {
  const r = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || 1)));
  switch (kind) {
    case 'hp': return { life: 0.45 + (r - 1) * 0.01, duration: 2 };
    case 'mp': return { mana: 0.50 + (r - 1) * 0.01, duration: 2 };
    case 'rejuv': return { life: 0.35 + (r - 1) * 0.0075, mana: 0.35 + (r - 1) * 0.0075 };
    case 'fury': return { life: 0, mana: 0, duration: 15 + (r - 1) * 0.5, attackSpeed: 30, castSpeed: 30, movementSpeed: 18, cooldownReduction: 15, criticalChancePoints: 10 };
    default: return {};
  }
}

export function potionDescription(kind, rank = 1) {
  const e = potionEffects(kind, rank);
  switch (kind) {
    case 'hp': return `Restores ${+(e.life * 100).toFixed(2)}% Life over ${e.duration} seconds.`;
    case 'mp': return `Restores ${+(e.mana * 100).toFixed(2)}% Mana over ${e.duration} seconds.`;
    case 'rejuv': return `Instantly restores ${+(e.life * 100).toFixed(2)}% Life and Mana.`;
    case 'fury': return `+30% Attack and Cast Speed, +18% Movement Speed, +15% Cooldown Reduction, and +10 percentage points of critical-hit chance for ${e.duration} seconds. Critical-hit chance is capped at 75%; excess converts to critical damage.`;
    default: return '';
  }
}

export function potionRankPrice(basePrice, rank) {
  const r = Math.max(1, Math.min(POTION_RANK_MAX, Math.floor(Number(rank) || 1)));
  return Math.round((Number(basePrice) || 0) * (1 + 0.08 * (r - 1)));
}
