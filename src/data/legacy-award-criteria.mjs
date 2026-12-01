import { AWARD_FAMILIES, AWARD_RANK_THRESHOLDS } from './endgame-awards.js';
import { AWARD_METRIC_THRESHOLDS } from './endgame-award-scoring.js';

const metrics = Object.freeze({
  completionSpeed: ['time remaining', 'Complete the timed dungeon before its limit; score is the fraction of the time limit remaining when the final objective is completed.'],
  combatEfficiency: ['combat efficiency', 'Score is min(damage dealt, expected damage) ÷ (expected damage + damage taken); the run must record damage dealt and expected damage.'],
  enemyClearance: ['enemy clearance', 'Defeat the required share of the generated enemy forces; score is forces defeated ÷ forces generated.'],
  overall: ['overall performance', 'Score is 35% time remaining + 40% enemy forces cleared + 25% boss performance; a boss and required enemy forces must be present.'],
  rareEnemies: ['rare enemy defeats', 'Defeat the required share of available rare enemies; at least 8 must be generated. Score uses the run’s sample-adjusted defeat rate.'],
  destructibles: ['destructible objects', 'Destroy the required share of available destructible objects; at least 5 must be generated. Score uses the sample-adjusted destruction rate.'],
  optionalObjectives: ['optional objectives', 'Complete the required share of available optional objectives; at least 3 must be generated. Score uses the sample-adjusted completion rate.'],
  eliteEnemies: ['elite enemies', 'Defeat the required share of available elite enemies; at least 10 must be generated. Score uses the sample-adjusted defeat rate.'],
  bossPerformance: ['boss performance', 'Defeat every required boss. Score is the encounter’s final boss-performance score.'],
  enemyGroups: ['enemy groups', 'Defeat the required share of generated enemy groups; at least 10 groups must be generated. Score uses the sample-adjusted group defeat rate.'],
  skillVariety: ['skill variety', 'Use the required share of available skill slots; at least 3 slots must be available. Score is distinct skills used ÷ available skill slots.'],
  combatUptime: ['combat uptime', 'Remain in combat for the required share of elapsed dungeon time; the run requires at least 30 seconds elapsed and 15 seconds in combat.'],
  effectiveDamage: ['effective damage', 'Score is damage dealt ÷ damage attempted; the run must record successful damage.'],
  enemyVariety: ['enemy variety', 'Defeat the required share of generated enemy kinds; at least 12 kinds must be available. Score uses the sample-adjusted variety rate.'],
  areaDamage: ['area damage', 'Deal the required share of damage with area attacks; area damage must be at least 8% of total damage. Score is area damage ÷ total damage.'],
  rapidKills: ['kill rate', 'Defeat at least 12 required forces. Score is kills per minute divided by 15, capped at 100%.'],
  defense: ['damage prevention', 'Prevent the required share of incoming damage; both damage taken and damage prevented must be greater than zero.'],
  traversal: ['distance traveled', 'Travel the required share of the expected dungeon distance; the run must include recorded travel.'],
  beastEnemies: ['beast defeats', 'Defeat the required share of available beast enemies; at least 8 must be generated. Score uses the sample-adjusted defeat rate.'],
  dragonEnemies: ['dragon defeats', 'Defeat the required share of available dragon enemies; at least 8 must be generated. Score uses the sample-adjusted defeat rate.'],
  undeadEnemies: ['undead defeats', 'Defeat the required share of available undead enemies; at least 8 must be generated. Score uses the sample-adjusted defeat rate.'],
  celestialEnemies: ['celestial enemy defeats', 'Defeat the required share of available celestial enemies; at least 8 must be generated. Score uses the sample-adjusted defeat rate.'],
  demonEnemies: ['demon defeats', 'Defeat the required share of available demon enemies; at least 8 must be generated. Score uses the sample-adjusted defeat rate.'],
  flyingEnemies: ['flying enemy defeats', 'Defeat the required share of available flying enemies; at least 8 must be generated. Score uses the sample-adjusted defeat rate.'],
  killStreak: ['kill streak', 'Reach the required uninterrupted kill streak; score is the streak divided by 40, capped at 100%.'],
  criticalPerformance: ['critical hit rate', 'Land the required share of hits as critical hits; score is critical hits ÷ hits.'],
  cooldownEfficiency: ['skill activation rate', 'Use skills across the required cooldown opportunities; the run requires at least 3 skill activations and 6 opportunities. Score is activations ÷ opportunities.'],
  exploration: ['exploration rate', 'Visit the required share of generated exploration opportunities; at least 6 must be available. Score uses the run’s sample-adjusted visit rate.'],
  goldCollected: ['gold collected', 'Collect the required share of the gold available in this dungeon; at least one gold opportunity must exist. Score is gold collected ÷ gold available.'],
  treasureDiscoveries: ['treasure discoveries', 'Discover the required share of available treasure objects; at least 4 must be generated. Score uses the run’s sample-adjusted discovery rate.'],
});

const secretCriteria = Object.freeze({
  'secret.untouchable': 'Take no damage, generate at least 50 required forces, and clear at least 99% of them.',
  'secret.one_against_all': 'Reach a 45-kill streak, have at least 20 enemy groups available, and clear at least 97% of required forces.',
  'secret.deathless': 'Record zero deaths, generate at least 75 required forces, clear at least 99% of them, and earn a boss score of at least 95%.',
  'secret.the_last_second': 'Complete before timer expiration with 1,000 milliseconds or less remaining.',
  'secret.perfect_storm': 'Clear at least 99.5% of required forces, reach at least 97% damage efficiency, and spend at least 80% of elapsed time in combat.',
  'secret.absolute_dominion': 'Generate at least 16 elite enemies, defeat every one, and earn a boss score of at least 99%.',
  'secret.beyond_mortal_limits': 'Generate at least 60 required forces, clear at least 99.5%, finish with at least 80% of the timer remaining, and reach at least 98% damage efficiency.',
  'secret.the_collector': 'Discover every treasure object in a dungeon that generated at least 10 treasures.',
  'secret.walking_apocalypse': 'Deal area damage equal to at least 90% of all damage, reach a 30-kill streak, and clear at least 95% of required forces.',
  'secret.fatebreaker': 'Complete with at least 4 modifiers, at least 50 required forces, a boss score of at least 98%, at least 97% enemy clearance, and at least 30% of the timer remaining.',
  'secret.against_all_odds': 'Recover from a recorded danger state, clear at least 85% of required forces, and earn a boss score of at least 75%.',
  'secret.velscour_s_bane': 'Complete the Velscour encounter with a boss score of at least 98% and at least 40% of the timer remaining.',
});

const percent = (value) => `${Number(value * 100).toFixed(Number.isInteger(value * 100) ? 0 : 1)}%`;

export function legacyAwardCriteria(award) {
  if (!award) return '';
  if (secretCriteria[award.id]) return secretCriteria[award.id];
  if (award.id === 'unranked') return 'This record is granted when the dungeon timer expires or the run does not qualify for a timed performance award.';
  const family = AWARD_FAMILIES.find((item) => item.ranks.some((rank) => rank.id === award.id));
  if (!family || !Number.isInteger(award.rank)) return 'Earn the award by meeting its recorded Infinite Endgame performance qualification.';
  const [label, explanation] = metrics[family.metric] || [family.metric, 'Meet the recorded performance threshold for this award.'];
  const thresholds = AWARD_METRIC_THRESHOLDS[family.metric] || AWARD_RANK_THRESHOLDS;
  const threshold = thresholds[award.rank - 1] ?? AWARD_RANK_THRESHOLDS[award.rank - 1] ?? 0;
  const result = family.metric === 'completionSpeed' && award.rank === 1
    ? 'Finish before the timer expires (any positive time remaining qualifies for Copper).'
    : `For rank ${award.rank} (${award.name}), reach a ${percent(threshold)} ${label} score.`;
  return `${explanation} ${result}`;
}

export const LEGACY_AWARD_CRITERIA_COUNT = AWARD_FAMILIES.reduce((count, family) => count + family.ranks.length, 0) + Object.keys(secretCriteria).length + 1;
