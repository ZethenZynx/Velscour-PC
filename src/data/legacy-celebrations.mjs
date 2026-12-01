export const LEGACY_CELEBRATIONS = Object.freeze({
  5: Object.freeze({ duration: 1000, rings: 1, bursts: 1, sparks: 10, runes: 0 }),
  10: Object.freeze({ duration: 1500, rings: 1, bursts: 2, sparks: 18, runes: 0 }),
  25: Object.freeze({ duration: 2000, rings: 2, bursts: 3, sparks: 28, runes: 0 }),
  50: Object.freeze({ duration: 2500, rings: 2, bursts: 4, sparks: 38, runes: 4 }),
  100: Object.freeze({ duration: 3500, rings: 3, bursts: 5, sparks: 50, runes: 8 }),
  250: Object.freeze({ duration: 5000, rings: 4, bursts: 7, sparks: 64, runes: 12 }),
});

export function legacyCelebrationPreset(points) {
  const value = Number(points) || 5;
  const tier = [5, 10, 25, 50, 100, 250].filter((candidate) => candidate <= value).pop() || 5;
  return Object.freeze({ points: tier, ...LEGACY_CELEBRATIONS[tier] });
}
