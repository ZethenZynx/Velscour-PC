import { CLASSES } from './classes.js';
import { CLASS_SKILLS, cooldown } from './skills.js';

export const CLASS_RELIC_TYPES = Object.freeze({
  paladin:{ name:'Holy Tome', concept:'sacred prayers and battlefield oaths' },
  ranger:{ name:'Quiver', concept:'specialized arrows and hunting craft' },
  wizard:{ name:'Spellbook', concept:'magical formulae and arcane runes' },
  necromancer:{ name:'Phylactery', concept:'a vessel of souls, bones and ashes' },
  barbarian:{ name:'War Trophy', concept:'trophies of bone, iron and hide' },
  dragoon:{ name:'Dragon Crest', concept:'draconic heraldry and battle insignia' },
  totem_master:{ name:'Spirit Idol', concept:'carved ancestral spirits' },
  death_knight:{ name:'Soul Chain', concept:'enchanted links binding the dead' },
  arcane_sorcerer:{ name:'Orrery', concept:'a folding instrument of celestial motion' },
  carrion_witch:{ name:'Fetish', concept:'ritual bone, feather and organic bindings' },
  bard:{ name:'Songbook', concept:'enchanted music and supernatural verses' },
  slime_lord:{ name:'Slime Core', concept:'concentrated living primordial ooze' },
  boomerang_knight:{ name:'Throwing Harness', concept:'a balanced weapon carrying and retrieval rig' },
  lancer:{ name:'Battle Standard', concept:'a martial banner of battlefield prowess' },
  dragon_knight:{ name:'Dragon Heart', concept:'a vessel of concentrated draconic power' },
  gunner:{ name:'Ammunition Case', concept:'a crafted case for specialized rounds' },
  monk:{ name:'Prayer Beads', concept:'sacred beads of martial discipline' },
  rogue:{ name:'Poison Kit', concept:'compact toxins, vials and tools' },
  ninja:{ name:'Shadow Seal', concept:'inscribed talismans containing shadow power' },
});

// Eligible abilities are authoritative damaging skills. The same skillDamage
// pipeline applies to direct hits and player-owned summons carrying their
// originating skill ID. Selection deliberately ignores the character's build.
export const CLASS_RELIC_ABILITIES = Object.freeze(Object.fromEntries(
  Object.keys(CLASSES).map((classId) => [classId, Object.freeze((CLASS_SKILLS[classId] || [])
    .filter((skill) => skill?.id && skill.capabilities?.damage)
    .map((skill) => Object.freeze({ id:skill.id, name:skill.name, classId, hasCooldown:Boolean(skill.m && cooldown(skill) > 0) })))]),
));

const safeSkillId = (skillId) => String(skillId).replaceAll('.', '_');
export const CLASS_RELIC_EFFECTS = Object.freeze(Object.fromEntries(
  Object.entries(CLASS_RELIC_ABILITIES).flatMap(([classId, skills]) => skills.flatMap((skill) => {
    const prefix = `classrelic_${safeSkillId(skill.id)}`;
    const shared = { classId, abilityId:skill.id, category:'classRelic', affected:skill.name, scaleProfile:{ floor:0.1, start:10, full:90 } };
    const effects = [[`${prefix}_damage`, Object.freeze({
      ...shared, name:`${CLASS_RELIC_TYPES[classId].name} · ${skill.name} Attunement`,
      desc:`${skill.name} deals +{0}% damage.`,
      stacking:'One Class Relic is equipped; this damage bonus affects only the named ability and does not increase its projectile or summon count.',
      stats:[[`skillDamage:${skill.id}`, 25]],
    })]];
    if (skill.hasCooldown) effects.push([`${prefix}_quickening`, Object.freeze({
      ...shared, name:`${CLASS_RELIC_TYPES[classId].name} · ${skill.name} Quickening`,
      desc:`${skill.name} recovers its cooldown {0}% faster.`,
      stacking:'One Class Relic is equipped; cooldown recovery affects only the named ability and multiplies with global cooldown recovery.',
      stats:[[`skillCooldown:${skill.id}`, 12]],
    })]);
    return effects;
  })),
));
export const CLASS_RELIC_EFFECT_IDS = Object.freeze(Object.fromEntries(
  Object.values(CLASS_RELIC_ABILITIES).flat().map((skill) => [skill.id, Object.freeze(Object.keys(CLASS_RELIC_EFFECTS).filter((id) => id.startsWith(`classrelic_${safeSkillId(skill.id)}_`)))]),
));

export const classRelicEffectId = (skillId, variant = 'damage') => `classrelic_${safeSkillId(skillId || '')}_${variant}`;
export function rollClassRelicEffect(skill, rng = Math.random) {
  const choices = CLASS_RELIC_EFFECT_IDS[skill?.id] || [];
  return choices.length ? choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))] : null;
}
export function rollClassRelicAbility(classId, rng = Math.random) {
  const pool = CLASS_RELIC_ABILITIES[classId] || [];
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] : null;
}
export function rollClassRelicClass(currentClassId, rng = Math.random) {
  const classes = Object.keys(CLASS_RELIC_TYPES);
  if (!CLASS_RELIC_TYPES[currentClassId] || classes.length < 2) return classes[0] || null;
  if (rng() < 0.9) return currentClassId;
  const others = classes.filter((id) => id !== currentClassId);
  return others[Math.min(others.length - 1, Math.floor(rng() * others.length))];
}
export const CLASS_RELIC_ABILITY_COUNTS = Object.freeze(Object.fromEntries(
  Object.entries(CLASS_RELIC_ABILITIES).map(([id, abilities]) => [id, abilities.length]),
));
export const CLASS_RELIC_EFFECT_COUNTS = Object.freeze(Object.fromEntries(
  Object.entries(CLASS_RELIC_ABILITIES).map(([classId, abilities]) => [classId, abilities.reduce((count, skill) => count + CLASS_RELIC_EFFECT_IDS[skill.id].length, 0)]),
));
