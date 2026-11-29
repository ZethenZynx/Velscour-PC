// Scores are normalized from 0..1. Each dimension is calibrated separately:
// tier 1 requires a meaningful result, while ranks 8-9 require near-perfect or
// exceptional performance. The completion-speed family is the sole guarantee
// for a successful timed clear, as required by the progression rules.
const bands = (values) => Object.freeze(values);
export const AWARD_METRIC_THRESHOLDS = Object.freeze({
  completionSpeed: bands([0,0.24,0.36,0.48,0.58,0.67,0.75,0.82,0.9]),
  combatEfficiency: bands([0.97,0.98,0.985,0.99,0.995,0.998,0.999,1,1]),
  enemyClearance: bands([0.98,0.985,0.99,0.995,0.998,0.999,1,1,1]),
  overall: bands([0.9,0.93,0.95,0.97,0.98,0.99,0.995,0.998,1]),
  rareEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  destructibles: bands([0.65,0.75,0.85,0.92,0.96,0.985,0.995,0.999,1]),
  optionalObjectives: bands([0.7,0.8,0.88,0.94,0.97,0.99,0.995,0.999,1]),
  eliteEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  bossPerformance: bands([0.95,0.97,0.985,0.993,0.997,0.999,1,1,1]),
  enemyGroups: bands([0.95,0.97,0.985,0.993,0.997,0.999,1,1,1]),
  skillVariety: bands([0.45,0.55,0.65,0.75,0.82,0.89,0.94,0.98,1]),
  combatUptime: bands([0.55,0.64,0.72,0.8,0.86,0.91,0.95,0.98,0.995]),
  effectiveDamage: bands([0.82,0.88,0.92,0.95,0.97,0.985,0.992,0.997,1]),
  enemyVariety: bands([0.95,0.97,0.985,0.993,0.997,0.999,1,1,1]),
  areaDamage: bands([0.72,0.8,0.86,0.91,0.95,0.975,0.99,0.997,1]),
  rapidKills: bands([0.5,0.6,0.68,0.75,0.82,0.88,0.93,0.97,0.995]),
  defense: bands([0.55,0.65,0.75,0.82,0.88,0.93,0.97,0.99,0.999]),
  traversal: bands([0.65,0.75,0.82,0.88,0.93,0.97,0.99,0.997,1]),
  beastEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  dragonEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  undeadEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  celestialEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  demonEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  flyingEnemies: bands([0.93,0.96,0.98,0.99,0.995,0.998,0.999,1,1]),
  killStreak: bands([0.75,0.81,0.87,0.92,0.96,0.985,0.995,0.999,1]),
  criticalPerformance: bands([0.45,0.52,0.6,0.68,0.75,0.82,0.89,0.95,0.99]),
  cooldownEfficiency: bands([0.65,0.72,0.78,0.84,0.89,0.93,0.96,0.985,0.995]),
  exploration: bands([0.65,0.75,0.82,0.88,0.93,0.97,0.99,0.997,1]),
  goldCollected: bands([0.65,0.75,0.82,0.88,0.93,0.97,0.99,0.997,1]),
  treasureDiscoveries: bands([0.75,0.85,0.92,0.96,0.985,0.995,0.998,0.999,1]),
});
