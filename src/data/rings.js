// Rings and their skill augments. Each jewelry augment names one ability; the
// ability's own hits carry it through game/augments.js.
import { pick, chance, rand } from '../core/util.js';
import { CLASS_SKILLS, SKILLS } from './skills.js';
import { colossusDamagePercent, colossusSizePercent, isEchoCompatible, isMultiplicityCompatible, skillCapabilities } from './skill-capabilities.mjs';

const pc = (v) => `${Math.round(v * 100)}%`;

/** id: { name, el (colour), word (ring name prefix), desc(pow), hit(pow): [share of the skill's hit, what it is] for the
 *  tooltip's damage figure (ui/itemui.js) } */
export const AUGMENTS = {
  ignite: { name: 'Immolation', el: 'fire', word: 'Smouldering', desc: (p) => `Hits set enemies ablaze for ${pc(1.1 * p)} of the hit as fire over 3s. The skill burns with flame.`, hit: (p) => [1.1 * p, 'burning over 3 s'] },
  venom: { name: 'Venomous', el: 'poison', word: 'Venomous', desc: (p) => `Hits inflict a stacking poison: ${pc(0.8 * p)} of the hit over 4s. The skill drips venom.`, hit: (p) => [0.8 * p, 'of poison a hit, over 4 s'] },
  frost: { name: 'Rime', el: 'cold', word: 'Rimed', desc: (p) => `Hits chill, with a ${pc(Math.min(0.5, 0.14 * p))} chance to freeze solid and ${pc(0.25 * p)} bonus cold damage.`, hit: (p) => [0.25 * p, 'bonus cold a hit'] },
  storm: { name: 'Chain Lightning', el: 'light', word: 'Thundering', desc: (p) => `${pc(Math.min(0.85, 0.32 * p))} chance on hit to arc chain lightning through ${3 + Math.round(p)} enemies for ${pc(0.6 * p)} of the hit.`, hit: (p) => [0.6 * p, 'an arc'] },
  tether: { name: 'Storm Tether', el: 'light', word: 'Storm-Bound', desc: (p) => `Lightning tethers you to the skill's projectiles and orbiting weapons, shocking enemies caught in the arcs for ${pc(0.3 * p)} of its damage 4x a second.`, hit: (p) => [0.3 * p, 'a shock, 4 a second'] },
  detonate: { name: 'Detonation', el: 'fire', word: 'Volatile', desc: (p) => `${pc(Math.min(0.7, 0.22 * p))} chance on hit to explode for ${pc(0.75 * p)} of the hit around the target.`, hit: (p) => [0.75 * p, 'an explosion'] },
  smite: { name: 'Divine Smite', el: 'holy', word: 'Hallowed', desc: (p) => `${pc(Math.min(0.6, 0.18 * p))} chance on hit to call down a pillar of holy light for ${pc(1.2 * p)} of the hit.`, hit: (p) => [1.2 * p, 'a pillar'] },
  meteor: { name: 'Starfall', el: 'fire', word: 'Starfallen', desc: (p) => `${pc(Math.min(0.4, 0.08 * p))} chance on hit to call a meteor onto the target for ${pc(2.2 * p)} of the hit.`, hit: (p) => [2.2 * p, 'a meteor'] },
  rift: { name: 'Void Rift', el: 'shadow', word: 'Hollow', desc: (p) => `${pc(Math.min(0.4, 0.1 * p))} chance on hit to tear open a void rift for 2.6s that drags enemies in and shreds those at its heart for ${pc(0.3 * p)} of the hit 3x a second (~${pc(2.7 * p)} in all).`, hit: (p) => [0.3 * p, 'a pulse, 3 a second for 2.6 s'] },
  blood: { name: 'Blood Pact', el: 'blood', word: 'Sanguine', desc: (p) => `Hits make enemies bleed for ${pc(0.25 * p)} of the hit a second for 3s, and heal you for ${(2 * p).toFixed(1)}% of the damage dealt.`, hit: (p) => [0.25 * p, 'of bleeding a second, 3 s'] },
  shatter: { name: 'Shrapnel', el: 'phys', word: 'Splintering', desc: (p) => `${pc(Math.min(0.6, 0.2 * p))} chance on hit to burst into ${4 + Math.round(p)} shards for ${pc(0.35 * p)} of the hit each.`, hit: (p) => [0.35 * p, 'a shard'] },
  multiply: { name: 'Multiplicity', el: 'arcane', word: 'Manifold', desc: (_p, context = {}) => {
    const skill = context.skill;
    if (skill?.capabilities?.summoning) return `+1 ${skill.name} maximum.`;
    if (skill?.kind === 'rain') return '+1 volley.';
    if (skill?.kind === 'chain') return '+1 chain repeat.';
    if (skill?.kind === 'orbit') return '+1 orbiting weapon.';
    return `+1 ${skill?.kind === 'proj' ? 'projectile' : 'effect'}${skill?.kind === 'proj' ? '' : ' count'}.`;
  } },
  colossus: { name: 'Colossus', el: 'arcane', word: 'Colossal', desc: (p, itemLevel = null) => {
    const size = colossusSizePercent(p), damage = itemLevel == null ? null : colossusDamagePercent(itemLevel);
    return `+${pc(0.35 * p)} area/effect size. Summons from this item grow ${pc(size)}; summon damage gains ${damage == null ? '2.1%–14% based on this item’s level' : pc(damage)}. Combined Colossus summon damage caps at 25%.`;
  } },
  haste: { name: 'Quickening', el: 'cold', word: 'Quickened', desc: (p) => `${pc(Math.min(0.6, 0.25 * p))} lower mana cost and cooldown.` },
  echo: { name: 'Echo', el: 'arcane', word: 'Echoing', desc: (p) => `${pc(Math.min(0.6, 0.2 * p))} chance to cast twice for free.` },
};
export const AUG_IDS = Object.keys(AUGMENTS);
// Multiplicity is a count of affixes, never a power-level-derived value.
export const multN = (affixCount) => Math.max(0, Math.floor(Number(affixCount) || 0));

/** Legacy scope weights are retained only for save migration/rescaling. */
export const SCOPE_MUL = { skill: 1.6, kind: 1.0, all: 0.6 };
/** An augment's power by the ring's power level (item level + rarity worth, data/items.js powerLevel). */
export const augPower = (pl) => 0.6 + pl * 0.008;
export const RING_NAMES = ['Copper Band', 'Iron Ring', 'Silver Ring', 'Gold Ring', 'Jeweled Ring', 'Signet', 'Runed Seal', 'Star Loop', 'Abyssal Coil', 'Crown Ring'];
export const KIND_NAMES = {
  melee: 'Melee', proj: 'Projectile', nova: 'Nova', aoe: 'Blast', beam: 'Beam', chain: 'Chain', wall: 'Wall', zone: 'Field', orbit: 'Orbit',
  cyclone: 'Cyclone', whirl: 'Whirlwind', leap: 'Leap', dash: 'Dash', summon: 'Summon', trap: 'Trap', rain: 'Rain', strike: 'Strike', fissure: 'Fissure', corpse: 'Corpse',
};

/** Skills a ring can name: anything that deals damage (heals, plain buffs and blinks have nothing to augment). */
export function augmentable(sk) {
  const capabilities = skillCapabilities(sk);
  // Summon attacks receive the ring augment on their hit payload even though
  // the summon command itself does not deal direct damage.
  return !!sk && (capabilities.damage || capabilities.summoning || (capabilities.buff && !!sk.m?.pulse));
}

export function augmentSkillEligible(id, skill) {
  if (!augmentable(skill)) return false;
  if (id === 'multiply') return isMultiplicityCompatible(skill);
  if (id === 'echo') return isEchoCompatible(skill);
  if (id === 'colossus') return !!skillCapabilities(skill).summoning;
  return true;
}

/** Concise effect text names the one ability modified by this jewelry augment. */
export function describeAugment(augment, context = {}) {
  const def = AUGMENTS[augment?.id], skill = SKILLS[augment?.sk];
  if (!def) return '';
  if (augment.id === 'colossus' && skill) {
    const damage = context.itemLevel ? `${pc(colossusDamagePercent(context.itemLevel))} summon damage` : 'summon damage based on item level';
    return `${skill.name}: +${pc(colossusSizePercent(augment.pow))} summon size and ${damage}; combined damage bonus caps at 25%.`;
  }
  const text = def.desc(augment.pow || 1, augment.id === 'multiply' ? { skill } : undefined);
  return skill ? `${skill.name}: ${text}` : text;
}

/**
 * Roll one jewelry augment at power level pl. Learned skills in use receive a
 * modest preference when selecting its named ability.
 */
export function rollAugments(rarity, pl, classId, learned = {}) {
  // Generic equipment rolls may not have a character context. Still give the
  // augment a real named ability so it never falls back to a broad skill scope.
  const pool = (CLASS_SKILLS[classId] || Object.values(CLASS_SKILLS).flat()).filter(augmentable);
  const available = AUG_IDS.filter((id) => pool.some((skill) => augmentSkillEligible(id, skill)));
  if (!available.length || !pool.length) return [];
  const id = pick(available), eligible = pool.filter((skill) => augmentSkillEligible(id, skill));
  const learnedEligible = eligible.filter((skill) => learned[skill.id]);
  const skill = learnedEligible.length && chance(0.7) ? pick(learnedEligible) : pick(eligible);
  const augment = { id, sk: skill.id };
  // Multiplicity contributes one count per affix; other effects retain their
  // existing power scaling, now without weaker kind/all-skill scope penalties.
  augment.pow = id === 'multiply' ? 1 : Math.round(augPower(pl) * SCOPE_MUL.skill * rand(0.9, 1.1) * 100) / 100;
  return [augment];
}

/** Every newly migrated jewelry augment names exactly one ability. */
export const augHits = (a, sk) => !!a?.sk && a.sk === sk?.id;
