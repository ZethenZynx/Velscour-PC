import { SUMMONS } from './summons.js';

const MOVEMENT_KINDS = new Set(['blink', 'dash', 'leap']);
const PROJECTILE_KINDS = new Set(['proj', 'rain', 'chain']);
const AREA_KINDS = new Set(['nova', 'aoe', 'wall', 'zone', 'orbit', 'cyclone', 'whirl', 'trap', 'rain', 'strike', 'fissure']);
const PERSISTENT_KINDS = new Set(['wall', 'zone', 'orbit', 'cyclone', 'whirl', 'trap', 'rain', 'fissure', 'beam']);
const DAMAGE_CURSES = new Set(['decay', 'bomb', 'doom']);
const DAMAGE_KINDS = new Set(['melee', 'proj', 'nova', 'aoe', 'beam', 'chain', 'wall', 'zone', 'orbit', 'cyclone', 'whirl', 'leap', 'dash', 'trap', 'rain', 'strike', 'fissure', 'corpse']);

/**
 * Canonical gameplay capabilities derived from structured skill data, not display names.
 * The returned metadata intentionally supports multiple capabilities for hybrid skills.
 */
export function classifySkillCapabilities(skill) {
  if (!skill) return Object.freeze({ tags: Object.freeze([]) });
  const m = skill.m || {}, kind = skill.kind || '', summonDef = m.sum ? SUMMONS[m.sum] : null;
  const movement = MOVEMENT_KINDS.has(kind) || !!(m.movement || m.teleport || m.charge || m.blink);
  const summoning = kind === 'summon' || typeof m.sum === 'string' || !!m.summon;
  const healing = kind === 'heal' || !!m.heal || !!m.healing;
  const buff = kind === 'buff' || !!m.buff;
  const debuff = kind === 'curse' || !!m.curse;
  const damagingCurse = Array.isArray(m.curse) && m.curse.some((curse) => DAMAGE_CURSES.has(curse));
  const damage = skill.attack === true || DAMAGE_KINDS.has(kind) || !!m.pulse || damagingCurse;
  const projectile = PROJECTILE_KINDS.has(kind) || !!(m.projectile || m.projectiles);
  const area = AREA_KINDS.has(kind) || Number.isFinite(m.r) || Number.isFinite(m.aoe) || Number.isFinite(m.area);
  const damageOverTime = !!(m.dot || m.dps || m.tickDamage) || damagingCurse || PERSISTENT_KINDS.has(kind);
  const defensive = !!(m.guard || m.defensive || m.shield || m.block || m.barrier);
  const channelled = kind === 'beam' || !!(m.channel || m.channelled);
  const persistent = (Number(m.dur) > 0 && !summoning) || PERSISTENT_KINDS.has(kind);
  const stationaryConstruct = summoning && !!summonDef?.static;
  const temporarySummon = summoning && Number(m.dur) > 0;
  const permanentSummon = summoning && !temporarySummon;
  const multiStage = !!(m.multiStage || m.stage) || Number(m.n) > 1 || kind === 'chain' || kind === 'rain';
  const hybrid = !!(m.hybrid || m.multiStage) || (movement && (damage || summoning || buff || debuff || healing))
    || (summoning && (damage || buff || debuff || healing)) || (damage && (buff || debuff || healing || defensive));
  const tags = Object.freeze(Object.entries({
    attack: skill.attack === true, projectile, area, damageOverTime, summoning, movement,
    defensive, healing, buff, debuff, channelled, persistent, stationaryConstruct,
    temporarySummon, permanentSummon, hybrid, multiStage,
    damage,
  }).filter(([, enabled]) => enabled).map(([name]) => name));
  return Object.freeze({ attack: skill.attack === true, projectile, area, damageOverTime, summoning, movement,
    defensive, healing, buff, debuff, channelled, persistent, stationaryConstruct,
    temporarySummon, permanentSummon, hybrid, multiStage, damage, summonKey: m.sum || null,
    summonPool: summonDef?.pool ? Object.freeze([...summonDef.pool]) : null, tags });
}

export function skillCapabilities(skill) {
  return skill?.capabilities || classifySkillCapabilities(skill);
}

/** Echo never repeats movement or summon behavior; buff casts remain excluded as before. */
export function isEchoCompatible(skill) {
  const c = skillCapabilities(skill);
  return !!skill && !c.movement && !c.summoning && skill.kind !== 'buff';
}

/** Multiplicity affects bounded summons or countable multi-effect abilities. */
export function isMultiplicityCompatible(skill) {
  const c = skillCapabilities(skill), max = Number(skill?.m?.max);
  const bounded = (Number.isFinite(max) && max > 0) || !(Number(skill?.m?.dur) > 0);
  if (c.summoning) return !c.movement && bounded;
  // Multiplicity is meaningful only where the cast has a native count/pattern
  // the skill runner can extend; this keeps it off ordinary single-hit skills.
  return !!skill && c.damage && !c.movement && (
    ['proj', 'rain', 'chain', 'orbit', 'strike', 'nova', 'cyclone', 'fissure', 'trap', 'melee', 'corpse'].includes(skill.kind)
    || Number(skill.m?.n) > 0
  );
}

export function colossusDamagePercent(itemLevel) {
  const level = Math.max(1, Number(itemLevel) || 1);
  return Math.min(0.14, 0.02 + level * 0.001);
}

export function colossusSizePercent(power) {
  return Math.min(0.25, Math.max(0, Number(power) || 0) * 0.08);
}

/** Allocate each individual summon Multiplicity affix to its named learned summon skill. */
export function allocateMultiplicity(augments, skills, learned = {}, bar = []) {
  const candidates = (skills || []).filter((skill) => learned[skill.id] && skillCapabilities(skill).summoning && isMultiplicityCompatible(skill));
  const barOrder = new Map((bar || []).filter(Boolean).map((id, index) => [id, index]));
  const bonuses = Object.create(null), assignments = [];
  const sourceAugments = (augments || []).filter((augment) => augment?.id === 'multiply');
  for (const augment of sourceAugments) {
    const matching = candidates.filter((skill) => augment?.sk === skill.id);
    if (!matching.length) {
      assignments.push({ augment, skill: null, reason: 'the named summon ability is not learned or is not eligible' });
      continue;
    }
    matching.sort((a, b) => (bonuses[a.id] || 0) - (bonuses[b.id] || 0)
      || (barOrder.has(a.id) ? barOrder.get(a.id) : Infinity) - (barOrder.has(b.id) ? barOrder.get(b.id) : Infinity)
      || (Number(learned[b.id]) || 0) - (Number(learned[a.id]) || 0)
      || a.id.localeCompare(b.id));
    const skill = matching[0];
    bonuses[skill.id] = (bonuses[skill.id] || 0) + 1;
    assignments.push({ augment, skill, reason: 'assigned one capacity slot to the named summon ability' });
  }
  return Object.freeze({ bonuses: Object.freeze({ ...bonuses }), assignments: Object.freeze(assignments) });
}
