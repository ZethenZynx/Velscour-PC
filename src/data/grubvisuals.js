// Shared Carrion Grub appearance and animation metadata. Kept separate from
// the gameplay module so creature rendering does not pull combat modules into
// the Creature/Player initialization cycle.
export const GRUB_CLIPS = {
  idle: [3.2], slither: [1.2], slither_fast: [0.62], hit: [0.4], death: [1.3],
  bite: [0.72, 0.42], slam: [1.0, 0.55], whip: [0.9, 0.5],
  spit: [0.85, 0.5], barrage: [1.3, 0.3, 0.5, 0.7], lob: [1.1, 0.55],
  pulse: [1.2, 0.6], heal: [1.5, 0.6], ward: [1.4, 0.6],
};

// Role and visual colors are shared with the gameplay definitions in
// game/carriongrubs.js; do not put gameplay mechanics in this module.
export const GRUBS = {
  white: { role: 'melee', el: 'phys', glow: '#c8ffa0', fx: 'blob' },
  yellow: { role: 'ranged', el: 'poison', glow: '#f4f060', fx: 'acid' },
  green: { role: 'ranged', el: 'poison', glow: '#96ff3c', fx: 'blob' },
  orange: { role: 'melee', el: 'fire', glow: '#ff9a30', fx: 'blob' },
  brown: { role: 'melee', el: 'blood', glow: '#ff3020', fx: 'blob' },
  pink: { role: 'support', el: 'shadow', glow: '#ff80dc', fx: 'blob' },
};
