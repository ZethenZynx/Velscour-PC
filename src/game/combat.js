// Damage resolution, status effects, deaths, gore.
import { G } from '../state.js';
import { DUNGEON_AFFIX_CONFIG, triggerSoulHarvest } from '../data/dungeonaffixes.js';
import { rand, chance, clamp, angleTo, TAU, mixHex, pick } from '../core/util.js';
import { camera } from '../core/view.js';
import { sfx, markAudioCombatActivity, recordAudioDiagnosticOriginSuppression } from '../core/audio.js';
import { petCorpse } from '../core/petart.js';
import { floatText, damageText, bloodSpray, gibs, addDecal, addEffect, Bolt, Ring, Telegraph, elem, spawn, burst, AffixFieldMarker } from '../gfx/vfx.js';
import { Meter } from './dpsmeter.js';
import { explosionFx, hitSpark } from '../gfx/shapes.js';
import { GORE } from '../data/enemies.js';
import { goreMultiplier } from '../gfx/goresettings.mjs';
import { dropLoot } from './loot.js';
import { augHit } from './augments.js';
import { classHitFx } from '../gfx/classfx.js';
import { astroOnKill } from './astronomer.js';
import { sigKill } from './signature.js';
import { armorDiv, depthLevel, shownDmg, dmgScale } from '../data/depth.js';
import { uniqueDamageAfterDefense } from './uniqueBalance.js';
import { endgameEnemyDamageMultiplier } from './endgame-run.js';
import { relicProc } from './relicprocs.js';
import { commissionKill } from './commissions.js';
import { keepKill } from './keep.js';
import { SKILLS } from '../data/skills.js';
import { skillMorphFor } from '../data/talents.js';
import { EXTRA_AFFIX_DEATHS } from './affixcatalogruntime.js';
import { notifyBossDefeated } from './bosscompletion.js';
import { createCombatSoundGate } from './combat-sound-gate.mjs';
import { applyStun, isPlayerControlledSource } from './stun.mjs';
import { kitHit } from './castlekin.js';
import { recordEndgameForceDeath, recordEndgameEvent } from './endgame-run.js';
import { recordLegacyEvent } from './legacy.mjs';

const PLAYER_RES = { fire: 'fire', cold: 'cold', light: 'light', poison: 'poison', acid: 'poison' };
const LEECH_K = 2; // life/mana leech: a whole monster's life taken returns LEECH_K x leech% of the hero's own
const allowCombatSound = createCombatSoundGate();
function combatSound(name, source, target, category, volume = 1) {
  // Orbiting and multi-target hits can resolve several valid hits in the same simulation
  // instant. Keep their damage/effects, but request only one identical cue per attacker
  // every 45 ms; the audio engine was already suppressing almost all of these duplicates.
  if ((name === 'hit' || name === 'crit') && source && typeof source === 'object') {
    const now = performance.now() / 1000;
    if (!allowCombatSound(source, `${name}:${category}`, now)) {
      recordAudioDiagnosticOriginSuppression(name, category, source.name || (source.team === 'enemy' ? 'Enemy combat' : 'Player combat'), 'combat.hit-multi-target-coalescing');
      return false;
    }
  }
  const enemySource = source?.team === 'enemy';
  return sfx(name, volume, 1, { category, actor: enemySource ? 'enemy' : 'player', source: source?.name || (enemySource ? 'Enemy combat' : 'Player combat'),
    origin: `combatSound:${category}`,
    sourceActive: () => !source || source.dead !== true, x: target?.x ?? source?.x, y: target?.y ?? source?.y, worldId: G.world?.id });
}
/** Heal `who` for leeching `frac` of a hit of dmg on tgt: by the share of tgt's life it took, in `who`'s own life. */
export function leechHeal(who, tgt, dmg, frac) {
  if (who && who.heal && tgt && frac > 0) who.heal(Math.min(1, dmg / Math.max(1, tgt.maxHp)) * LEECH_K * who.maxHp * frac, true);
}

function bloodOf(c) {
  if (c.bloodColor) return c.bloodColor;
  const g = GORE[c.goreType] || GORE.flesh;
  return g.blood || (c.world && c.world.biome && c.world.biome.blood) || '#8a0b08';
}

/**
 * Apply damage. Returns damage actually dealt.
 * o: { dot, crit:false to disallow, knock, ang, burn, poison, bleed, slow, freeze, stun, fear, leech, noArc, melee, aoe, silent, noHitSound, bossMul, noStatus, noVariance, damageCap }
 */
export function hit(src, tgt, amount, el = 'phys', o = {}) {
  const targetWorld = tgt?.world || src?.world || G.world;
  if (targetWorld?.phobosExpedition?.status === 'grace') return 0;
  // Reject NaN as well as non-positive hits. NaN HP never reaches the death check.
  if (!tgt || tgt.dead || tgt.invuln > 0 || !(amount > 0)) return 0;
  // Minecart transport is a finite, world-scoped protected state. Check before
  // force hits, damage modifiers, status effects, procs, or feedback can run.
  if (tgt.isPlayer && tgt.minecartTransportToken) return 0;
  // A delayed projectile can retain a reference after a transition or despawn.
  // Such impacts must not mutate an entity in a detached/previous world.
  const sourceWorld = src?.owner?.world || src?.world || null;
  if (tgt.world && sourceWorld && tgt.world !== sourceWorld) return 0;
  if (!tgt.world && tgt.team !== 'player') {
    const candidateWorld = sourceWorld || G.world;
    if (candidateWorld?.creatures && !candidateWorld.creatures.includes(tgt)) return 0;
    if (candidateWorld?.creatures?.includes(tgt)) tgt.world = candidateWorld;
  }
  // Infinite Endgame guardians are objective-gated; even forced/incidental hits
  // cannot damage them before the finite enemy-forces target activates the fight.
  if (tgt.endgameBossDormant) return 0;
  // Structural Great Hunt terrain may have a defensive Clutter wrapper in
  // legacy/runtime paths; neither forced nor environmental damage can break it.
  if (tgt.clutter && (tgt.indestructible || tgt.prop?.indestructible)) return 0;
  if (tgt.targetable === false && !o.force) return 0;
  if (tgt.clutter) {
    tgt.hp = 0;
    kill(tgt, src, { ...o, crit: false, overkill: 0 });
    return 1;
  }
  // Only health-bearing entities can receive combat damage. This also prevents
  // retaliation against lightweight environmental source records from entering
  // the creature-only modifier path below.
  if (!Number.isFinite(tgt.hp) || !Number.isFinite(tgt.maxHp) || tgt.maxHp <= 0) return 0;
  // Older or purpose-built combatants may omit optional effect containers.
  tgt.curses ||= {};
  tgt.status ||= {};
  const world = tgt.world || G.world;
  const worldAffixes = new Set(Array.isArray(world && world.dungeonAffixes) ? world.dungeonAffixes : []);
  let dmg = amount;
  // Keep the source-side multiplier separate from target defenses. Secondary
  // elemental components reuse this scale, then pass through their own element
  // resistance/mitigation without replaying offensive modifiers or procs.
  let outgoingScale = 1;
  const scaleOutgoing = (factor) => {
    dmg *= factor;
    if (!o.elementalComponent) outgoingScale *= factor;
  };
  const owner = src && src.owner ? src.owner : src;
  const fromPlayer = owner && owner.isPlayer;
  // Spell-bound trinket powers apply once to the originating skill hit. Player
  // summons inherit their source skill when supplied by the summon runtime.
  const originatingSkill = o.sk || src?.skillId || src?.summonSkillId || null;
  const skillDamageBonus = !o.elementalComponent && fromPlayer && originatingSkill
    ? Math.max(0, Number(owner.st?.skillDamage?.[originatingSkill]) || 0) : 0;
  if (skillDamageBonus) scaleOutgoing(1 + skillDamageBonus / 100);
  const leaderBuff = src?.enemyLeaderBuff?.until > (world?.time || 0) ? src.enemyLeaderBuff : null;
  if (leaderBuff && !o.elementalComponent) {
    dmg *= 1 + (leaderBuff.damage || 0);
    if (leaderBuff.element) el = leaderBuff.element;
    if (leaderBuff.status === 'slow') o = { ...o, slow: true };
    else if (leaderBuff.status === 'burn') o = { ...o, burn: true };
  }
  let crit = false;
  if (!o.elementalComponent && src && src.summon && src.partyBuff && src.partyBuff.stats.dmg) {
    const factor = 1 + src.partyBuff.stats.dmg / 100;
    dmg *= factor; if (fromPlayer && !o.elementalComponent) outgoingScale *= factor; // banners, party buffs
  }
  const legacyHitElementBonuses = !o.dot && !o.worldObjectBonus && !o.elementalComponent && fromPlayer && !tgt.isPlayer
    ? owner.st?.addedDamage
    : null;
  const addedElementalBonuses = !o.elementalComponent && !o.worldObjectBonus && fromPlayer && !tgt.isPlayer
    ? owner.st?.addedElementalDamage
    : null;
  if (!o.elementalComponent && fromPlayer && !tgt.isPlayer && G.char && G.char.madT > 0) scaleOutgoing(2); // MADNESS
  if (!o.elementalComponent && fromPlayer && world && world.dungeonAffixes && world.dungeonAffixes.includes('weakness')) scaleOutgoing(DUNGEON_AFFIX_CONFIG.weakness.playerDamageMultiplier);
  if (!o.elementalComponent && fromPlayer && worldAffixes.has('glass_cannon')) scaleOutgoing(1.5);
  if (!o.elementalComponent && fromPlayer && worldAffixes.has('blood_sacrifice')) scaleOutgoing(1.25);
  if (!o.elementalComponent && fromPlayer && (owner?.affixDamageDownT > 0 || owner?.packLeaderDamageDownUntil > (world?.time || 0))) scaleOutgoing(0.85);
  if (tgt.isPlayer && worldAffixes.has('glass_cannon')) dmg *= 1.5;
  if (tgt.isPlayer && worldAffixes.has('mana_surge') && el !== 'phys') dmg *= 1.2;
  if (tgt.isPlayer && (tgt.affixSunderT || 0) > 0) dmg *= 1.15;

  const sourceAffixes = src && src.team === 'enemy' ? (src.dungeonAffixIds || []) : [];
  const enemyAttack = sourceAffixes.length > 0 && !o.dot;
  const worldElements = { eternal_winter: 'cold', scorched_earth: 'fire', plague_season: 'poison',
    arcane_instability: 'arcane', shadow_dominion: 'shadow', thunder_dominion: 'light',
    cursed_armory: 'shadow', divine_judgment: 'holy' };
  for (const [id, element] of Object.entries(worldElements)) if (enemyAttack && sourceAffixes.includes(id)) { el = element; break; }
  if (enemyAttack && sourceAffixes.includes('elemental_weapons')) {
    const cycle = ['fire', 'cold', 'light'];
    if ((src.affixElementUntil || 0) <= (world?.time || 0)) {
      src.affixElementIndex = ((src.affixElementIndex || 0) + 1) % cycle.length;
      src.affixElement = cycle[src.affixElementIndex];
      src.affixElementUntil = (world?.time || 0) + 5;
    }
    el = src.affixElement || 'fire';
  }
  if (enemyAttack && sourceAffixes.includes('unholy_weapons')) { el = 'shadow'; o.poison = true; }
  if (enemyAttack) {
    if (worldAffixes.has('explosive_attacks')) o.explosive = true;
    if (worldAffixes.has('poisonous_strikes')) o.poison = true;
    if (worldAffixes.has('burning_strikes')) o.burn = true;
    if (worldAffixes.has('freezing_strikes') || worldAffixes.has('crippling_blows')) o.slow = true;
    if (worldAffixes.has('shocking_strikes') && chance(DUNGEON_AFFIX_CONFIG.enemyAttack.chance)) o.stun = true;
    if (worldAffixes.has('knockback')) o.knock = o.knock || 0.7;
  }
  if (sourceAffixes.includes('elemental_bosses') && src.rank === 'boss') {
    el = src.affixElement || pick(['fire', 'cold', 'light', 'poison', 'shadow']);
  }
  if (sourceAffixes.includes('doom_clock')) dmg *= world.affixDoomMul || 1;
  if (worldAffixes.has('coordinated_assault') && (world.affixCoordinatedUntil || 0) > world.time) dmg *= 1.25;
  if (src && (src.affixBloodPactT || 0) > 0) dmg *= 1.1;
  if (src && (src.affixSoulHarvestT || 0) > 0) dmg *= DUNGEON_AFFIX_CONFIG.soul_harvest.damageMultiplier;
  if (src && (src.affixSummonerPactT || 0) > 0) dmg *= 1.2;
  if (src && src.rank === 'boss' && src.affixVengefulStacks) dmg *= 1 + Math.min(0.5, src.affixVengefulStacks * 0.05);
  if (src && src.rank === 'boss' && sourceAffixes.includes('final_stand') && src.hp < src.maxHp * 0.1) dmg *= 1.5;
  if (src?.team === 'enemy' && world?.heresy?.ids?.includes('blood_frenzy') && src.hp < src.maxHp * 0.5) dmg *= 1.15;
  if (src?.team === 'enemy' && src.rank === 'boss' && world?.heresy?.ids?.includes('final_defiance') && src.hp < src.maxHp * 0.25) dmg *= 1.25;
  if (world.affixSurgeUntil > world.time && world.affixSurgeId && sourceAffixes.includes(world.affixSurgeId)) dmg *= 1.25;
  if (enemyAttack && sourceAffixes.includes('critical') && tgt.team !== 'enemy' &&
      chance(DUNGEON_AFFIX_CONFIG.critical.chance)) {
    crit = true;
    dmg *= DUNGEON_AFFIX_CONFIG.critical.damageMultiplier;
  }
  if (sourceAffixes.includes('empowered') && src.world) {
    const cfg = DUNGEON_AFFIX_CONFIG.empowered;
    const nearbyEnemies = src.world.query(src.x, src.y, cfg.radius,
      (creature) => creature !== src && creature.team === 'enemy' && !creature.dead).length;
    dmg *= 1 + Math.min(cfg.maxDamageBonus, nearbyEnemies * cfg.perEnemyDamageBonus);
  }

  if (tgt.isPlayer) {
    const st = tgt.st;
    if (!o.dot && (st.markEvasion || 0) > 0 && chance(Math.min(0.2, st.markEvasion / 100))) {
      floatText(tgt.x, tgt.y, 42, 'Evaded', '#a8e8ff', 12);
      return 0;
    }
    if (!o.dot && st.block > 0 && chance(Math.min(0.6, st.block / 100))) {
      floatText(tgt.x, tgt.y, 40, 'Blocked', '#c0c8d0', 12);
      combatSound('block', src, tgt, 'playerDamage');
      return 0;
    }
    if (el === 'phys') {
      const lvl = (src && src.level) || (world && world.depth) || 1;
      let armor = st.armor;
      if (worldAffixes.has('fragile_armor')) armor *= 0.75;
      if ((tgt.affixArmorShredT || 0) > 0) armor *= 0.75;
      dmg *= 1 - armor / (armor + armorDiv(lvl));
      if (worldAffixes.has('physical_vulnerability')) dmg *= 1.25;
    } else if (worldAffixes.has('arcane_vulnerability')) dmg *= 1.25;
    const rk = PLAYER_RES[el];
    const res = rk ? st.res[rk] : st.res.magic;
    dmg *= 1 - clamp(res, -100, 75) / 100;
    dmg *= 1 - clamp(st.reduce || 0, 0, 60) / 100;
    if (o.dot && st.markDotReduce) dmg *= 1 - Math.min(60, st.markDotReduce) / 100;
    if (o.affixHazard && st.markAffixReduce) dmg *= 1 - Math.min(60, st.markAffixReduce) / 100;
    if (src?.rank === 'boss' && st.markBossReduce) dmg *= 1 - Math.min(60, st.markBossReduce) / 100;
    if (tgt.hp < tgt.maxHp * 0.35 && st.markLowHpReduce) dmg *= 1 - Math.min(60, st.markLowHpReduce) / 100;
    dmg *= 1 + clamp(st.damageTakenPct || 0, 0, 100) / 100;
    if (worldAffixes.has('mortal_vulnerability') && (tgt.affixCritVulnerableT || 0) > 0) dmg *= 1.1;
    if (tgt.affixShieldT > 0) dmg *= 1 - (tgt.affixShield || 0.25);
    if (tgt.raidTakenMul) dmg *= tgt.raidTakenMul; // raid mechanics (game/raidsigs.js): sunder stacks
    if (src && src.curses && src.curses.weaken && src.curses.weaken.t > 0) dmg *= 1 - src.curses.weaken.amt / 100;
    if (G.godMode) dmg = 0;
    if ((tgt.affixRemainsT || 0) > 0) dmg *= 0.8;
    // thorns: the affix's value and the reflected hit are on the shown scale (hero life), so they land as that times
    // the attacker's dmgScale; raw, they grew with levels while monster life grew 1.068 a level (0.00 by depth 600)
    if (src && !src.isPlayer && !o.dot && (st.thorns > 0 || st.legendary.thorns) && !src.dead) {
      const th = (st.thorns + dmg * 1.5 * (st.legendary.thorns || 0)) * dmgScale(Math.max(1, src.level || depthLevel((world && world.depth) || 1)));
      if (th > 0) hit(tgt, src, th, 'phys', { dot: true, silent: false, crit: false, noArc: true });
    }
  } else {
    // monster / summon
    if (!o.dot && !o.force && tgt.team === 'enemy' && (tgt.dungeonAffixIds || []).includes('elusive') &&
        chance(DUNGEON_AFFIX_CONFIG.elusive.dodgeChance)) {
      floatText(tgt.x, tgt.y, 38, 'Dodged', '#d9e8f2', 12);
      return 0;
    }
    const uniqueDamageBeforeDefense = tgt.rank === 'unique' ? dmg : 0;
    let res = (tgt.res && tgt.res[el === 'astral' ? 'arcane' : el]) || 0;
    if (fromPlayer && owner.st?.markPenetration) res -= Math.min(40, owner.st.markPenetration) / 100;
    if (el === 'arcane' || el === 'astral') res *= 0.5;
    dmg *= 1 - clamp(res, -1, 0.9);
    if (tgt.affixAdaptiveRes?.[el]) dmg *= 1 - Math.min(0.3, tgt.affixAdaptiveRes[el]);
    if (tgt.affixLastStand && tgt.hp < tgt.maxHp * 0.35) { dmg *= 0.7; if (!tgt.affixLastStandShown) { tgt.affixLastStandShown = true; addEffect(new Ring(tgt.x, tgt.y, 0.35, 0.9, 0.25, '#ff6262', 2)); floatText(tgt.x, tgt.y, 48, 'LAST STAND', '#ff6262', 9); } }
    if (tgt.dmgReduce) dmg *= 1 - clamp(tgt.dmgReduce, 0, 0.75);
    if (tgt.team === 'enemy' && tgt.heresyDamageReduction) dmg *= 1 - clamp(tgt.heresyDamageReduction, 0, 0.5);
    if (el === 'holy' && (tgt.undead || tgt.demon)) dmg *= 1.5;
    const C = tgt.curses;
    if (C.amp && C.amp.t > 0) dmg *= 1 + C.amp.amt / 100;
    if (C.mark && C.mark.t > 0) dmg *= 1 + C.mark.amt / 100;
    if (tgt.status.shred && tgt.status.shred.t > 0) dmg *= 1 + tgt.status.shred.amt;
    if (tgt.ward !== undefined) dmg *= tgt.ward; // a raid boss behind its warding crystals
    if (tgt.team === 'enemy' && tgt.reduceIncomingDamage) dmg = tgt.reduceIncomingDamage(src, dmg, el, o);
    dmg = uniqueDamageAfterDefense(tgt.rank, uniqueDamageBeforeDefense, dmg);
    if (tgt.guardedBy && !o.guarded) {
      const guard = tgt.guardedBy;
      if (!guard.dead && guard.world === tgt.world && Math.hypot(guard.x - tgt.x, guard.y - tgt.y) < 6) {
        hit(src, guard, dmg * 0.5, el, { ...o, guarded: true, silent: true });
        dmg *= 0.5;
      } else tgt.guardedBy = null;
    }
    if (src && src.curses && src.curses.weaken && src.curses.weaken.t > 0 && !fromPlayer) dmg *= 1 - src.curses.weaken.amt / 100;
    if (tgt.reflect && src && src.isPlayer && !o.dot && !o.force) {
      // a raid boss's riposte (game/raidsigs.js): the hero's own blow comes back (minions' don't)
      hit(tgt, owner, Math.min(dmg * 0.4, owner.maxHp * 0.08), el, { force: true, crit: false, noArc: true });
      floatText(tgt.x, tgt.y, 90, 'RIPOSTE', '#e0f0ff', 13);
      return 0;
    }
    if (!o.elementalComponent && fromPlayer && owner.raidDmgMul) scaleOutgoing(owner.raidDmgMul);
    if (!o.elementalComponent && owner?.status?.disarm?.t > 0) scaleOutgoing(0.5);
    if (fromPlayer && !o.elementalComponent) {
      const st = owner.st;
      if (['elite', 'champion', 'unique'].includes(tgt.rank) && tgt.rank !== 'boss') scaleOutgoing(1 + Math.max(0, st.markEliteDamage || 0) / 100);
      if (tgt.hp >= tgt.maxHp - 1e-8) scaleOutgoing(1 + Math.max(0, st.markFullHealthDamage || 0) / 100);
      if (tgt.hp <= tgt.maxHp * 0.3) scaleOutgoing(1 + Math.max(0, st.markExecution || 0) / 100);
      scaleOutgoing(endgameEnemyDamageMultiplier(st, world));
      if (world?.phobosExpedition) scaleOutgoing(1 + Math.max(0, st.markPhobosDamage || 0) / 100);
      if (tgt.impVariant) scaleOutgoing(1 + Math.max(0, st.markImpDamage || 0) / 100);
      if (tgt.rank === 'boss' && st.bossDmg) scaleOutgoing(1 + st.bossDmg / 100);
      if (worldAffixes.has('cursed_fortune')) scaleOutgoing(1.15);
      if (src.isPlayer && !o.dot && o.crit !== false && chance(st.critChance / 100)) {
        crit = true;
        scaleOutgoing(1 + st.critDmg / 100);
      }
      if (crit && worldAffixes.has('legendary_resistance') && tgt.rank === 'boss') scaleOutgoing(0.7);
    }
    if (tgt.rank === 'boss' && (o.freeze || o.stun)) { o = { ...o, freeze: false, stun: o.stun && chance(0.15) }; }
  }
  if (tgt.isPlayer && enemyAttack) {
    if (worldAffixes.has('bloodthirsty') && tgt.hp < tgt.maxHp * 0.5) dmg *= 1.25;
    if (worldAffixes.has('executioner') && tgt.hp < tgt.maxHp * 0.25) dmg = Math.min(tgt.maxHp * 0.08, dmg * 2);
    if (worldAffixes.has('soul_rend')) dmg += (tgt.maxHp - tgt.hp) * 0.025;
    if (worldAffixes.has('crushing_blows') && chance(0.12)) dmg = Math.min(tgt.maxHp * 0.08, Math.max(dmg, tgt.maxHp * 0.03));
  }
    if (Number.isFinite(o.damageCap)) dmg = Math.min(dmg, Math.max(0, o.damageCap));
  const rust = tgt.status?.rust;
  if (rust?.t > 0) dmg *= 1 + Math.max(0, Number(rust.amt) || 0);
    const variance = o.noVariance ? 1 : rand(0.92, 1.08);
    if (!o.elementalComponent) outgoingScale *= variance;
    dmg = tgt.isPlayer && G.godMode ? 0 : Math.max(o.noVariance ? 0 : 1, dmg * variance);
  if (tgt.vel) dmg = tgt.vel.absorb(dmg); // Velscour's life gates and damage cap (game/velscour.js)

  const byHero = !tgt.isPlayer && tgt.team !== 'player' && (fromPlayer || (src && src.team === 'player'));
  // o.lightFx: a rapid multi-hit (the Lancer's tower-shield rings) shows its full feedback on about one hit in sixteen,
  // a damage number on about one in three; the damage itself is untouched
  const showFx = !o.lightFx || chance(0.06), showNum = !o.lightFx || crit || chance(0.35);
  const tLvl = tgt.level || depthLevel((world && world.depth) || 1); // what the hero sees is shownDmg (data/depth.js), not raw power
  if (byHero) Meter.add(shownDmg(Math.min(dmg, Math.max(0, tgt.hp)), tLvl));
  if (byHero && src && src.isPlayer && !o.dot) G.lastHit = tgt; // the HUD's target window
  if (byHero && src && src.isPlayer && o.sk && !o.dot && showFx && !o.noClassHitFx) classHitFx(src, tgt, o.sk, el); // the class's own splash (gfx/classfx.js)
  const actualDamage = Math.min(dmg, Math.max(0, tgt.hp));
  if (byHero && actualDamage > 0 && !tgt.isPlayer) recordLegacyEvent('damageDealt',{element:el||'phys',amount:actualDamage});
  if (world?.endgameRun && actualDamage > 0) {
    if (byHero) recordEndgameEvent(world, 'damage-dealt', { amount: actualDamage, attempted: dmg, critical: crit, aoe: !!o.aoe, elementalComponent: !!o.elementalComponent });
    else if (tgt.isPlayer) recordEndgameEvent(world, 'damage-taken', { amount: actualDamage, maxHp: tgt.maxHp });
  }
  if (actualDamage > 0 && src && src.team !== tgt.team && (src.team === 'enemy' || tgt.team === 'enemy')) {
    markAudioCombatActivity(world, 4, o.dot ? 'persistent-damage-tick' : 'hostile-damage');
  }
  if (!o.silent && actualDamage > 0 && G.ui?.event) {
    const attacker = src?.isPlayer ? 'You' : (src?.name || src?.arch || 'Enemy');
    const target = tgt?.isPlayer ? 'you' : (tgt?.name || tgt?.arch || 'enemy');
    const category = tgt.isPlayer ? 'combat.damageReceived' : byHero ? (crit ? 'combat.critical' : 'combat.damageDealt') : null;
    if (category) G.ui.event({ category, text: `${attacker} hit ${target} for ${Math.round(actualDamage)} ${el || 'physical'} damage${crit ? ' (critical)' : ''}.`, color: crit ? '#ffd76b' : '', meta: { important: !!crit, data: { amount: actualDamage, type: el || 'physical', critical: !!crit } } });
  }
  if (worldAffixes.has('mirror_world') && tgt.team === 'enemy' && fromPlayer && !o.dot && !o.force &&
      owner && !owner.dead && chance(DUNGEON_AFFIX_CONFIG.mirror_world.reflectChance)) {
    const reflected = Math.min(
      actualDamage * DUNGEON_AFFIX_CONFIG.mirror_world.reflectDamageFraction,
      owner.maxHp * DUNGEON_AFFIX_CONFIG.mirror_world.maxReflectedHealthFraction,
    );
    if (reflected > 0) {
      hit(tgt, owner, reflected, el, { dot: true, crit: false, noArc: true });
      floatText(tgt.x, tgt.y, 46, 'REFLECT', '#d8c0ff', 10);
    }
  }
  tgt.hp -= dmg;
  let altarBonusDamage = 0;
  if (legacyHitElementBonuses && actualDamage > 0 && tgt.hp > 0 && !tgt.dead) for (const [element, value] of Object.entries(legacyHitElementBonuses)) {
    if (tgt.hp <= 0 || tgt.dead) break;
    const bonusPct = Math.min(30, value);
    if (bonusPct > 0) altarBonusDamage += hit(src, tgt, amount * bonusPct / 100, element, {
      dot: true, crit: false, noArc: true, worldObjectBonus: true, deferKill: true, proc: true,
    });
  }
  if (addedElementalBonuses && Object.keys(addedElementalBonuses).length && actualDamage > 0 && !tgt.dead) {
    for (const [element, value] of Object.entries(addedElementalBonuses)) {
      const bonusPct = Math.max(0, Number(value) || 0);
      if (!bonusPct || tgt.hp <= 0 || tgt.dead) continue;
      altarBonusDamage += hit(src, tgt, amount * outgoingScale * bonusPct / 100, element, {
        dot: true, crit: false, noArc: true, noVariance: true, elementalComponent: true,
        worldObjectBonus: true, deferKill: true, proc: true, aoe: !!o.aoe,
      });
    }
  }
  if (!tgt.isPlayer && tgt.team === 'enemy' && fromPlayer && !o.dot) {
    if (worldAffixes.has('adaptive_resistance')) {
      tgt.affixAdaptiveRes ||= {};
      // Adaptive resistance observes each element in the attack once. A
      // supplemental component should teach its own element, but an attack
      // that already uses that element must not count it twice.
      const bonusElements = Object.entries(addedElementalBonuses || {}).filter(([, value]) => Number(value) > 0).map(([element]) => element);
      const adaptedElements = new Set([el, ...bonusElements]);
      for (const adaptedElement of adaptedElements) {
        tgt.affixAdaptiveRes[adaptedElement] = Math.min(0.3, (tgt.affixAdaptiveRes[adaptedElement] || 0) + 0.04);
      }
      if (!tgt.affixAdaptiveShown) { tgt.affixAdaptiveShown = true; addEffect(new Ring(tgt.x, tgt.y, 0.35, 0.8, 0.22, '#c080ff', 2)); floatText(tgt.x, tgt.y, 42, 'ADAPTING', '#c080ff', 9); }
    }
    if (worldAffixes.has('thorns') && el === 'phys' && actualDamage > 0 && owner && !owner.dead) {
      hit(tgt, owner, Math.min(actualDamage * 0.1, owner.maxHp * 0.04), 'phys', { dot: true, crit: false, noArc: true });
    }
    if (worldAffixes.has('shared_health') && !o.sharedTransfer && tgt.world) {
      const ally = tgt.world.query(tgt.x, tgt.y, 4, (m) => m !== tgt && m.team === 'enemy' && !m.dead)[0];
      if (ally) { addEffect(Bolt(tgt.x, tgt.y, 24, ally.x, ally.y, 24, '#b080e8', 0.2, 2)); hit(src, ally, actualDamage * 0.2, el, { dot: true, crit: false, sharedTransfer: true, silent: true }); }
    }
    if (worldAffixes.has('blood_sacrifice') && owner?.isPlayer && !o.affixSacrifice) {
      owner.hp = Math.max(1, owner.hp - owner.maxHp * 0.005);
    }
    if (worldAffixes.has('vampiric_blessing') && owner?.isPlayer && actualDamage > 0) owner.heal(actualDamage * 0.04, true);
  }
  if (tgt.isPlayer && o.affixId) {
    const id = o.affixId;
    if (['arcane_pools', 'soul_pools', 'arcane_explosion', 'soul_explosion'].includes(id)) {
      tgt.mana = Math.max(0, (tgt.mana || 0) - Math.max(1, (tgt.maxMana || 0) * 0.08));
      floatText(tgt.x, tgt.y, 28, 'MANA DRAIN', '#a77aff', 9);
    }
    if (['shadow_pools', 'shadow_explosion'].includes(id)) tgt.affixHealPenaltyT = Math.max(tgt.affixHealPenaltyT || 0, 4);
    if (id === 'plague_pools') tgt.affixHealPenaltyT = Math.max(tgt.affixHealPenaltyT || 0, 4);
    if (id === 'necrotic_pools') {
      if (!tgt.affixNecroticBaseMaxHp) tgt.affixNecroticBaseMaxHp = tgt.maxHp;
      tgt.maxHp = Math.max(tgt.affixNecroticBaseMaxHp * 0.75, tgt.maxHp * 0.95);
      tgt.hp = Math.min(tgt.hp, tgt.maxHp);
      tgt.affixNecroticT = 6;
    }
    if (['corruption_pools', 'corruption_explosion', 'void_pools', 'void_explosion'].includes(id)) {
      tgt.affixVulnerabilityStacks = Math.min(6, (tgt.affixVulnerabilityStacks || 0) + 1);
      tgt.affixVulnerabilityT = Math.max(tgt.affixVulnerabilityT || 0, 5);
    }
    if (id === 'venom_pools') {
      tgt.affixVulnerabilityStacks = Math.min(6, (tgt.affixVulnerabilityStacks || 0) + 1);
      tgt.affixVulnerabilityT = Math.max(tgt.affixVulnerabilityT || 0, 5);
    }
    if (['cursed_pools', 'psychic_pools', 'steam_pools'].includes(id)) tgt.affixDamageDownT = Math.max(tgt.affixDamageDownT || 0, 4);
    if (['holy_pools', 'acid_explosion'].includes(id)) tgt.affixSunderT = Math.max(tgt.affixSunderT || 0, 4);
  }
  if (tgt.isPlayer && enemyAttack) {
    if (tgt.status?.hunted?.t > 0) dmg *= 1.15;
    if (worldAffixes.has('sunder')) tgt.affixSunderT = 5;
    if (worldAffixes.has('arcane_leech') && src) {
      const stolen = Math.min(tgt.mana || 0, Math.max(1, (tgt.maxMana || 0) * 0.05));
      tgt.mana = Math.max(0, (tgt.mana || 0) - stolen);
      if (src.heal) src.heal(Math.max(1, actualDamage * 0.15));
      addEffect(Bolt(src.x, src.y, 25, tgt.x, tgt.y, 25, '#a77aff', 0.2, 2));
    }

    if (src.rank === 'boss' && worldAffixes.has('legendary_hunt') && chance(0.15) && !o.affixBossEcho) {
      world.affixEchoes ||= [];
      world.affixEchoes.push({ t: 0.45, target: tgt, src, damage: amount * 0.3, el, o: { affixBossEcho: true } });
    }
    if (worldAffixes.has('triple_strike') && chance(0.12) && !o.affixTriple) {
      world.affixEchoes ||= [];
      for (let n = 1; n <= 2; n++) world.affixEchoes.push({ t: 0.28 * n, target: tgt, src, damage: amount * 0.28, el, o: { affixTriple: true } });
    }
  }
  if (tgt.isPlayer && enemyAttack && (worldAffixes.has('plague_season') || worldAffixes.has('cursed_fortune'))) {
    if (worldAffixes.has('plague_season')) o.poison = true;
  }
  if (tgt.isPlayer && enemyAttack && worldAffixes.has('armor_shred')) tgt.affixArmorShredT = Math.max(tgt.affixArmorShredT || 0, DUNGEON_AFFIX_CONFIG.enemyAttack.statusDuration);
  if (tgt.isPlayer && enemyAttack && worldAffixes.has('mortal_vulnerability') && crit) tgt.affixCritVulnerableT = 5;
  if (tgt.isPlayer && enemyAttack && worldAffixes.has('mana_burn')) {
    tgt.mana = Math.max(0, (tgt.mana || 0) - Math.max(1, tgt.maxMana * 0.08));
  }
  if (enemyAttack && worldAffixes.has('echoing_attacks') && !o.affixEcho) {
    world.affixEchoes ||= [];
    world.affixEchoes.push({ t: 0.55, target: tgt, src, damage: amount * 0.65, el, o: { affixEcho: true } });
  }
  if (enemyAttack && o.explosive && tgt.isPlayer && actualDamage > 0) {
    aoe(world, src, tgt.x, tgt.y, 1.1, actualDamage * 0.3, 'fire', { team: 'enemy', dot: true, crit: false });
  }
  if (enemyAttack && src.rank === 'boss' && sourceAffixes.includes('boss_aftershock') && tgt.isPlayer && actualDamage > 0) {
    world.affixFields ||= [];
    world.affixFields.push({ src, x: tgt.x, y: tgt.y, radius: 1.5, damage: actualDamage * 0.28, el: el || 'phys', t: 0.65,
      delayT: 0.35, tickT: 0, interval: 1, label: 'Aftershock', color: '#ff8040', o: { affixHazard: true } });
    world.addHazard(new AffixFieldMarker({ x: tgt.x, y: tgt.y, r: 1.5, dur: 0.65, warning: 0.35, color: '#ff8040', fx: el === 'fire' ? 'fire' : el === 'cold' ? 'frost' : el === 'poison' ? 'poison' : el === 'shadow' ? 'void' : null }));
  }
  if (tgt.isPlayer && enemyAttack && worldAffixes.has('lingering_wounds')) {
    if (!tgt.affixWoundBaseMaxHp) tgt.affixWoundBaseMaxHp = tgt.maxHp;
    tgt.maxHp = Math.max(1, Math.round(tgt.maxHp * 0.9));
    tgt.hp = Math.min(tgt.hp, tgt.maxHp);
    tgt.affixWoundT = Math.max(tgt.affixWoundT || 0, 6);
  }
  if (worldAffixes.has('arcane_overload') && fromPlayer && src && src.isPlayer && !o.dot) world.affixOverloadT = 0.45;
  if (sourceAffixes.includes('vampiric') && actualDamage > 0 && src && src.heal) {
    src.heal(actualDamage * DUNGEON_AFFIX_CONFIG.vampiric.healFraction);
  }
  if (tgt.isPlayer && !o.dot && src && src !== tgt && tgt.st.procs && tgt.st.procs.length) relicProc(tgt, 'hurt', src, dmg);
  const shouldFlash = !o.multiHit || o.hitIndex === 0 || o.hitIndex === (o.hitCount - 1);
  if (shouldFlash) tgt.flash = 0.10;
  if (tgt.team === 'enemy') tgt.regenSuppress = o.dot ? Math.max(tgt.regenSuppress || 0, 3.0) : 6.0;
  if (src?.kit && !o.dot && src !== tgt) kitHit(src, tgt, actualDamage, targetWorld);
  if (tgt.onDamaged && !o.dot) tgt.onDamaged(src, dmg);
  tgt.hpShow = 3;
  if (!tgt.isPlayer && !o.dot) tgt.awake = true;
  if (!tgt.isPlayer && src && !src.dead && src.team !== tgt.team) tgt.aggro = src;

  // ---- feedback
  if (!o.silent) {
    const z = clamp((tgt.artH || tgt.spriteH || 40) * (tgt.scale || 1) * 0.85, 26, 150) + (tgt.fly ? 18 : 0);
    if (tgt.isPlayer) {
      damageText(tgt.x, tgt.y, z, dmg, o.dot ? 'dot' : 'hurt', elem(el).glow, tgt, actualDamage);
      if (!o.dot) {
        combatSound('hurt', src, tgt, 'playerDamage');
        const hurtMax = G.settings?.reduceFlashing ? 0.2 : 0.4;
        G.hurtFlash = Math.min(hurtMax, (G.hurtFlash || 0) + (dmg / tgt.maxHp) * (G.settings?.reduceFlashing ? 0.8 : 1.5));
        camera.shake(Math.min(G.settings?.shake ? 8 : 0, 2 + (dmg / tgt.maxHp) * 20));
      }
    } else if (byHero && showNum && dmg > 0) {
      damageText(tgt.x, tgt.y, z, Math.max(1, shownDmg(dmg, tLvl)), crit ? 'crit' : o.dot ? 'dot' : 'hit', elem(el).glow, tgt, actualDamage);
    }
  }
  if ((!o.dot || chance(0.15)) && showFx && !o.noHitFx) {
    const ang = o.ang ?? (src ? angleTo(src.x, src.y, tgt.x, tgt.y) : rand(TAU));
    const force = clamp(dmg / tgt.maxHp, 0.05, 1);
    if (!(tgt.goreType === 'spark' || tgt.goreType === 'ecto') || chance(0.5)) bloodSpray(tgt.x, tgt.y, 28, ang, Math.round(4 + force * 18), bloodOf(tgt), 0.7 + force);
    if (!o.dot) hitSpark(tgt.x, tgt.y, 28, el);
    if (!o.dot && !o.silent && !o.noHitSound) combatSound(crit ? 'crit' : 'hit', src, tgt, crit ? 'critical' : 'weaponImpact', 0.5);
    if (crit && dmg > tgt.maxHp * 0.3) G.hitStop = Math.max(G.hitStop, 0.035);
  }

  // ---- status effects
  if (!o.noStatus && (!o.dot || o.affixStatus) && !tgt.dead) applyStatus(src, tgt, dmg, el, o);

  // ---- leech: by the share of the target's life the hit took (LEECH_K of the hero's own life a whole life's worth),
  // not raw damage, which runs far ahead of hero life (it healed whole life bars a hit)
  if (fromPlayer && src.isPlayer && !tgt.isPlayer && !o.worldObjectBonus) {
    const st = src.st, share = Math.min(1, dmg / Math.max(1, tgt.maxHp)) * LEECH_K;
    const ls = (st.lifeSteal + (st.markLifeSteal || 0) + (worldAffixes.has('vampiric_blessing') ? 4 : 0) + (o.leech ? 4 : 0) + (el === 'shadow' ? 2 : 0) + (el === 'blood' ? 3 : 0)) / 100;
    if (ls > 0) src.heal(share * src.maxHp * ls * (o.dot ? 0.3 : 1), true);
    if (st.manaSteal > 0) src.mana = Math.min(src.maxMana, src.mana + share * src.maxMana * st.manaSteal / 100);
    if (tgt.curses.leech && tgt.curses.leech.t > 0) src.heal(share * src.maxHp * tgt.curses.leech.amt / 100 * 0.3, true);
    // Proc damage is a terminal effect: it must not enter the attacker's
    // on-hit pipeline (class signatures/passives and relic procs). The ring
    // augment path already observes this boundary below; without the same
    // guard here persistent procs such as Storm Tether can repeatedly charge
    // signature attacks and replay their activation sounds on every pulse.
    if (!o.proc && src.onHit) src.onHit(tgt, dmg, el, o);
  } else if (!o.worldObjectBonus && src && src.summon && (src.leech || src.selfLeech) && src.owner) {
    if (src.leech) leechHeal(src.owner, tgt, dmg, src.leech * 0.25);
    if (src.selfLeech && !src.dead) {
      const share = Math.min(1, dmg / Math.max(1, tgt.maxHp)) * LEECH_K;
      src.hp = Math.min(src.maxHp, src.hp + share * src.maxHp * src.selfLeech);
    }
  }
  // ring augments ride on skill hits (o.aug) and on the hits of a skill's minions; the skill earns mastery for kills
  if (byHero && !o.proc && !o.worldObjectBonus) {
    const sk = o.sk || (src && src.summon && src.skillId);
    if (sk) tgt.lastSk = sk;
    const aug = o.aug || (src && src.summon && src.aug);
    if (aug && owner && owner.isPlayer) augHit(src, owner, tgt, dmg, el, o.aug ? o : { aug, sk });
  } else if (byHero && o.sk && !o.worldObjectBonus) tgt.lastSk = o.sk;
  if (tgt.curses.thorns && tgt.curses.thorns.t > 0 && tgt.isPlayer === false && src && src.team === 'player') { /* handled when monster attacks */ }

  if (tgt.hp <= 0 && !o.deferKill) kill(tgt, src, { el, overkill: -tgt.hp / tgt.maxHp, crit, aoe: o.aoe, sig: o.sig, proc: o.proc });
  return dmg + altarBonusDamage;
}

function applyStatus(src, tgt, dmg, el, o) {
  const s = tgt.status;
  const priorActive = new Set(Object.keys(s).filter((key) => s[key]?.t > 0));
  const boss = tgt.rank === 'boss';
  const leaderBuff = tgt.enemyLeaderBuff?.until > (tgt.world?.time || 0) ? tgt.enemyLeaderBuff : null;
  const crowdControlLands = !leaderBuff?.ccResist || !chance(leaderBuff.ccResist);
  const leg = src && src.isPlayer ? src.st.legendary : {};
  const dotTime = src?.isPlayer ? 1 + Math.max(0, src.st?.markDotDuration || 0) / 100 : 1;
  const ccTime = tgt.isPlayer ? 1 - Math.min(60, tgt.st?.markCcReduce || 0) / 100 : 1;
  const unyielding = tgt.team === 'enemy' && (tgt.dungeonAffixIds || []).includes('unyielding');
  if (el === 'fire' && (o.burn || chance(0.25))) s.burn = { t: (s.burn && s.burn.t > 0 ? Math.max(s.burn.t, 3 * dotTime) : 3 * dotTime), dps: Math.max(s.burn && s.burn.t > 0 ? s.burn.dps : 0, dmg * (o.burn ? 0.35 : 0.2)), src };
  if (el === 'poison' || o.poison) {
    const prior = s.poison && s.poison.t > 0 ? s.poison.dps : 0;
    const stack = src && src.team === 'enemy' && src.dungeonAffixIds?.includes('poisonous_strikes') ? prior * 0.15 : 0;
    s.poison = { t: Math.max(s.poison?.t || 0, 3.5 * dotTime), dps: Math.max(prior, dmg * (o.poison ? 0.45 : 0.3)) + stack, src };
  }
  if (el === 'blood' || o.bleed) s.bleed = { t: Math.max(s.bleed?.t || 0, 3 * dotTime), dps: Math.max(s.bleed && s.bleed.t > 0 ? s.bleed.dps : 0, dmg * 0.3), src };
  if (crowdControlLands && !unyielding && (el === 'cold' || o.slow || leg.frostbite)) s.chill = { t: 2.2 * (tgt.isPlayer ? ccTime : 1), amt: o.slow ? 0.45 : 0.3 };
  let freezeProc = false;
  if (crowdControlLands && !unyielding) {
    freezeProc = !!o.freeze && chance(boss ? 0 : 0.35);
    if (!freezeProc && leg.frostbite && !boss) {
      for (let copy = 0; copy < Math.min(5, leg.frostbite); copy++) if (chance(0.1)) { freezeProc = true; break; }
    }
  }
  if (freezeProc) s.freeze = { t: (tgt.isPlayer ? 0.8 : 1.4) * (tgt.isPlayer ? ccTime : 1) };
  if (crowdControlLands && !unyielding && o.stun && (!boss || chance(0.15))) {
    // Player-vs-player stuns use the same PvE base (1.1s), then apply the
    // centralized 50% PvP factor and the target's existing CC resistance.
    // Enemy attacks keep their historical 0.5s base against players.
    const baseDuration = tgt.isPlayer && !isPlayerControlledSource(src) ? 0.5 : (o.stunDuration > 0 ? o.stunDuration : 1.1);
    applyStun(src, tgt, baseDuration, { cooldown: o.stunCooldown, key: o.stunKey || o.sk, skipGate: o.stunSkipGate });
  }
  if (crowdControlLands && o.fear && !boss) s.fear = { t: 2.5 * (tgt.isPlayer ? ccTime : 1) };
  if (el === 'acid') { s.shred = { t: 3 * dotTime, amt: 0.15 }; s.slow = { t: 2 * (tgt.isPlayer ? ccTime : 1), amt: 0.15 }; }
  if (o.curse && !tgt.isPlayer) for (const c of o.curse) tgt.curses[c] = { t: 5, amt: 25, src };
  if (o.knock && !unyielding && !tgt.static && !boss) {
    const a = o.ang ?? (src ? angleTo(src.x, src.y, tgt.x, tgt.y) : 0);
    const k = (o.knock === true ? 1 : o.knock) * 7 * (tgt.isPlayer ? 0.4 : 1) / Math.max(0.6, tgt.r / 0.35);
    tgt.kbx += Math.cos(a) * k; tgt.kby += Math.sin(a) * k;
  }
  if (o.pull && src && !tgt.static && !boss) {
    const a = angleTo(tgt.x, tgt.y, src.x, src.y);
    tgt.kbx += Math.cos(a) * 9; tgt.kby += Math.sin(a) * 9;
  }
  // lightning arcs to a nearby enemy
  if (el === 'light' && !o.noArc && chance(0.22)) {
    const w = tgt.world;
    if (w) {
      const team = src ? src.team : 'player';
      const n = w.hostiles(team, tgt.x, tgt.y, 3.5).filter((c) => c !== tgt && !c.clutter)[0];
      if (n) {
        addEffect(Bolt(tgt.x, tgt.y, 28, n.x, n.y, 28, '#a8ccff', 0.18, 2));
        hit(src, n, dmg * 0.35, 'light', { noArc: true, silent: false, crit: false });
      }
    }
  }
  if (src && src.isPlayer && leg.thunder && !o.noArc) {
    for (let copy = 0; copy < leg.thunder; copy++) if (chance(0.12)) {
      addEffect(Bolt(tgt.x - 0.3, tgt.y - 0.3, 260, tgt.x, tgt.y, 0, '#c0d8ff', 0.25, 3));
      hit(src, tgt, dmg * 0.6, 'light', { noArc: true, crit: false });
    }
  }
  if (src?.isPlayer || tgt?.isPlayer) {
    const newlyApplied = Object.keys(s).filter((key) => s[key]?.t > 0 && !priorActive.has(key));
    if (newlyApplied.length) G.ui?.event?.({ category: 'combat.status', text: `${newlyApplied.join(', ')} applied to ${tgt.isPlayer ? 'you' : (tgt.name || tgt.arch || 'enemy')}.`, meta: { data: { effects: newlyApplied } } });
  }
}

/** Damage all hostiles of `team` in radius. */
export function aoe(world, src, x, y, r, amount, el, o = {}) {
  const team = o.team || (src ? src.team : 'player');
  const targets = world.hostiles(team, x, y, r);
  let n = 0;
  for (const t of targets) {
    if (o.exclude && o.exclude.has(t.id)) continue;
    if (o.exclude) o.exclude.add(t.id);
    hit(src, t, amount * (o.falloff ? 1 - 0.4 * Math.hypot(t.x - x, t.y - y) / (r + 0.01) : 1), el, { ...o, aoe: true, ang: angleTo(x, y, t.x, t.y) });
    n++;
  }
  return n;
}

export function kill(tgt, src, info = {}) {
  if (tgt.dead || tgt.endgameBossDormant) return;
  if (tgt.isPlayer) { tgt.hp = 0; tgt.die(src, info); return; }
  tgt.dead = true;
  tgt.hp = 0;
  const world = tgt.world || src?.owner?.world || src?.world || (G.world?.creatures?.includes(tgt) ? G.world : null);
  const worldAffixes = new Set(Array.isArray(world && world.dungeonAffixes) ? world.dungeonAffixes : []);
  const heresyIds = world?.heresy?.ids || [];
  if (tgt.team === 'enemy' && heresyIds.includes('death_echo') && !tgt.heresyEchoed && chance(0.18)) {
    tgt.heresyEchoed = true;
    tgt.dead = false; tgt.hp = Math.max(1, tgt.maxHp * 0.3); tgt.status = {}; tgt.regenSuppress = 0;
    floatText(tgt.x, tgt.y, 68, 'DEATH ECHO', '#bb8aff', 10);
    addEffect(new Ring(tgt.x, tgt.y, 0.2, 1.8, 0.55, '#a25bd8', 3));
    return;
  }
  if (tgt.team === 'enemy' && worldAffixes.has('reanimation') && !tgt.affixReanimated && chance(DUNGEON_AFFIX_CONFIG.onDeath.reanimateChance)) {
    tgt.affixReanimated = true; tgt.dead = false; tgt.hp = Math.max(1, tgt.maxHp * 0.35); tgt.status = {}; tgt.regenSuppress = 0;
    floatText(tgt.x, tgt.y, 65, 'REANIMATED', '#8feaff', 11);
    return;
  }
  if (tgt.team === 'enemy' && worldAffixes.has('unholy_resurrection') && ['champion', 'unique', 'elite'].includes(tgt.rank) &&
      !tgt.affixUnholyRevived && chance(0.12)) {
    tgt.affixUnholyRevived = true; tgt.dead = false; tgt.hp = Math.max(1, tgt.maxHp * 0.3); tgt.status = {}; tgt.el = 'shadow';
    floatText(tgt.x, tgt.y, 68, 'UNHOLY RESURRECTION', '#c080ff', 10);
    return;
  }
  const owner = src && src.owner ? src.owner : src;
  const byPlayer = owner && (owner.isPlayer || owner.team === 'player');
  if (byPlayer && tgt.team === 'enemy') G.ui?.event?.({ category: 'combat.enemyDeath', text: `${tgt.name || tgt.arch || 'Enemy'} was slain.`, meta: { categories: [...(tgt.rank === 'boss' ? ['dungeon.boss'] : []), ...(tgt.packLeaderType ? ['dungeon.packLeader'] : [])], important: tgt.rank === 'boss' || !!tgt.packLeaderType, data: { target: tgt.name || tgt.arch || 'Enemy' } } });
  if (tgt.clutter) {
    if (typeof tgt.die === 'function') tgt.die(src);
    return;
  }
  if (tgt.onDeath) tgt.onDeath(src);
  if (tgt.onKilled) tgt.onKilled(src, info);
  if (world?.endgameRun && recordEndgameForceDeath(world, tgt)) tgt._endgameForceRecorded = true;

  if (tgt.team === 'enemy' && heresyIds.includes('unstable_remains') && chance(0.22) && world) {
    const x = tgt.x, y = tgt.y, radius = 2.0;
    addEffect(new Telegraph({ kind: 'circle', x, y, r: radius, dur: 1.1, color: '#ff6738' }), 'ground');
    world.addHazard({ t: 1.1, update(dt) {
      this.t -= dt;
      if (this.t > 0) return true;
      const source = { team: 'enemy', world, x, y, level: tgt.level || world.depth || 1, dmg: tgt.dmg || 0, rank: 'normal' };
      for (const target of world.query(x, y, radius + 0.7, (creature) => creature.team !== 'enemy' && !creature.dead)) {
        const cap = target.maxHp * (target.rank === 'boss' ? 0.0125 : 0.05);
        hit(source, target, cap, 'fire', { aoe: true, affixHazard: true, crit: false, noVariance: true, noArc: true });
      }
      explosionFx(x, y, radius, 'fire', 'explosion');
      combatSound('fire', source, { x, y }, 'damageOverTime', 0.25);
      return false;
    }, draw() {} });
  }

  if (world && tgt.team === 'enemy' && !tgt.affixNoDeathEffects) {
    const pushField = (id, el, radius, damage, duration = 3.5, delayT = 0, o = {}, fxOverride = null) => {
      world.affixFields ||= [];
      world.affixFields.push({ id, x: tgt.x, y: tgt.y, radius, damage, el, t: duration, delayT,
        tickT: delayT, interval: id === 'static_discharge' || id === 'shrapnel' ? 10 : 0.65,
        label: id.replaceAll('_', ' '), color: elem(el).glow, o: { ...o, affixHazard: true } });
      world.addHazard(new AffixFieldMarker({ x: tgt.x, y: tgt.y, r: radius, dur: duration, warning: delayT, color: elem(el).glow, fx: fxOverride || (id === 'toxic_remains' ? 'poison' : id === 'frostburst' ? 'frost' : ['corpse_explosion', 'burning_ground', 'chain_reaction'].includes(id) ? 'fire' : id === 'death_nova' ? 'nova' : id === 'necrotic_remains' ? 'void' : null) }));
    };
    if (worldAffixes.has('toxic_remains')) pushField('toxic_remains', 'poison', 2.1, tgt.maxHp * 0.035, 4, 0, { poison: true });
    if (worldAffixes.has('static_discharge')) {
      world.affixProjectileBursts ||= [];
      const delayT = 0.4;
      world.affixProjectileBursts.push({ x: tgt.x, y: tgt.y, el: 'light', fx: 'spark', count: 8, speed: 7, range: 5, damage: Math.max(1, tgt.dmg * 0.45), delayT, affixHazard: true });
      world.addHazard(new AffixFieldMarker({ x: tgt.x, y: tgt.y, r: 5, dur: delayT, warning: delayT, color: elem('light').glow, fx: 'storm', spokes: true }));
    }
    if (worldAffixes.has('frostburst')) pushField('frostburst', 'cold', 2.2, tgt.dmg * 0.8, 0.9, 0.35, { slow: true, freeze: true });
    if (worldAffixes.has('corpse_explosion')) pushField('corpse_explosion', 'fire', 2.2, tgt.maxHp * 0.22, 0.8, 0.75);
    if (worldAffixes.has('necrotic_remains')) pushField('necrotic_remains', 'shadow', 2, tgt.maxHp * 0.035, 4);
    if (worldAffixes.has('vengeful_spirits')) {
      world.affixSpawnQueue ||= [];
      world.affixSpawnQueue.push({ id: 'vengeful_spirits', x: tgt.x, y: tgt.y, t: 0.2 });
    }
    if (worldAffixes.has('burning_ground')) pushField('burning_ground', 'fire', 2, tgt.maxHp * 0.04, 4, 0, { burn: true });
    if (worldAffixes.has('shrapnel')) {
      world.affixProjectileBursts ||= [];
      const delayT = 0.4;
      world.affixProjectileBursts.push({ x: tgt.x, y: tgt.y, el: 'phys', fx: 'spike', count: 10, speed: 8, range: 4, damage: Math.max(1, tgt.dmg * 0.4), delayT });
      world.addHazard(new AffixFieldMarker({ x: tgt.x, y: tgt.y, r: 4, dur: delayT, warning: delayT, color: '#c0c0c0', fx: 'shrapnel', spokes: true }));
    }
    if (worldAffixes.has('healing_burst')) {
      addEffect(new Ring(tgt.x, tgt.y, 0.2, 2.8, 0.42, '#86e84f', 3, { fill: true }));
      for (const ally of world.query(tgt.x, tgt.y, 4, (c) => c.team === 'enemy' && !c.dead)) ally.heal(ally.maxHp * 0.2);
    }
    if (worldAffixes.has('chain_reaction')) {
      world.affixCorpseMarkers ||= [];
      const near = world.affixCorpseMarkers.filter((marker) => Math.hypot(marker.x - tgt.x, marker.y - tgt.y) <= 3);
      if (near.length) {
        for (const marker of near) pushField('chain_reaction', 'fire', 2.2, tgt.maxHp * 0.18, 0.7, 0.2);
        world.affixCorpseMarkers = world.affixCorpseMarkers.filter((marker) => !near.includes(marker));
      }
      world.affixCorpseMarkers.push({ x: tgt.x, y: tgt.y, t: 8 });
      if (world.affixCorpseMarkers.length > 20) world.affixCorpseMarkers.shift();
    }
    if (worldAffixes.has('cursed_remains') && world.player) world.player.affixRemainsT = Math.max(world.player.affixRemainsT || 0, 6);
    if (worldAffixes.has('death_nova')) pushField('death_nova', 'shadow', 3.2, tgt.maxHp * 0.12, 0.9, 0.35, {});
    if (worldAffixes.has('blood_pact')) for (const ally of world.query(tgt.x, tgt.y, 5, (c) => c.team === 'enemy' && !c.dead)) ally.affixBloodPactT = Math.max(ally.affixBloodPactT || 0, 8);
    if (worldAffixes.has('soul_harvest')) {
      const cfg = DUNGEON_AFFIX_CONFIG.soul_harvest;
      triggerSoulHarvest(world.query(tgt.x, tgt.y, cfg.radius, (c) => c.team === 'enemy' && !c.dead));
    }
    if (worldAffixes.has('summoner_s_pact')) {
      const summoner = world.query(tgt.x, tgt.y, 8, (c) => c.team === 'enemy' && !c.dead && c !== tgt)[0];
      if (summoner) summoner.affixSummonerPactT = Math.max(summoner.affixSummonerPactT || 0, 10);
    }
    if (worldAffixes.has('vengeful_guardians') && world.boss && !world.boss.dead) world.boss.affixVengefulStacks = Math.min(10, (world.boss.affixVengefulStacks || 0) + 1);
    for (const [id, [el, fx, radius, status]] of Object.entries(EXTRA_AFFIX_DEATHS)) {
      if (worldAffixes.has(id)) {
        const dmg = (world.player?.maxHp || tgt.maxHp) * 0.035;
        pushField(id, el, radius, dmg, 1.25, 0.35, { ...status, affixStatus: true, affixId: id }, fx);
      }
    }
  }
  if (tgt.summon) {
    burst(tgt.x, tgt.y, 20, tgt.el || 'arcane', 10, 2);
    const fell = world && petCorpse(tgt); // its dead pose stays down a moment
    if (fell) world.fallen.push(fell);
    return;
  }
  if (src && src.summon && !src.dead) src.cheerT = 1; // a pet that lands the killing blow cheers
  // gore
  const gore = GORE[tgt.goreType] || GORE.flesh;
  const blood = bloodOf(tgt);
  const big = tgt.r > 0.45 || tgt.rank === 'boss';
  const overkill = info.overkill > 0.5 || info.aoe && info.overkill > 0.25 || (info.crit && info.overkill > 0.3);
  const goreMul = goreMultiplier('death', G.settings);
  if (G.settings.gore > 0) {
    bloodSpray(tgt.x, tgt.y, 26, src ? angleTo(src.x, src.y, tgt.x, tgt.y) : rand(TAU), Math.round((big ? 40 : 22) * goreMul), blood, big ? 1.6 : 1.2);
    if (overkill || big || chance(0.35)) {
      gibs(tgt.x, tgt.y, 16, Math.round((overkill ? 14 : 6) * (big ? 1.8 : 1)), gore.gib || shade3(blood), gore.bones ? '#e8dcc0' : '#d8ccb0', overkill ? 1.4 : 1, gibSets(tgt),
        { blood: gore.bones ? null : blood, scale: big ? 1.3 : 1 });   // a skeleton's bones come out clean
    }
    if (gore.blood !== '#ffcc40') addDecal(tgt.x, tgt.y, blood, (big ? 1.1 : 0.7) * rand(0.8, 1.2), 'pool', 0.92, { gore: true });
  }
  combatSound(gore.bones ? 'bones' : overkill ? 'gore' : 'squish', src, tgt, tgt.team === 'enemy' ? 'enemyDeath' : 'playerDamage', 0.8);
  if ((!overkill || tgt.enemyPackId) && tgt.sprite && world && world.corpses) world.corpses.push({ x: tgt.x, y: tgt.y, sprite: tgt.sprite, pal: tgt.pal, art: tgt.art, swap: tgt.swap, artH: tgt.artH, px: tgt.px, scale: tgt.scale, flip: tgt.flip, t: 0, maxHp: tgt.maxHp, arch: tgt.arch, level: tgt.level, fly: tgt.fly, enemyPackId: tgt.enemyPackId || null });
  // elite death affix
  if (tgt.affixes && tgt.affixes.includes('fiery')) {
    explosionFx(tgt.x, tgt.y, 1.6, 'fire', 'explosion');
    const nearbyPlayer = world?.player;
    if (nearbyPlayer && Math.hypot(nearbyPlayer.x - tgt.x, nearbyPlayer.y - tgt.y) < 1.8) hit(tgt, nearbyPlayer, tgt.dmg * 1.5, 'fire', {});
  }
  if (tgt.split && tgt.scale > 0.6 && tgt.spawnChild) { tgt.spawnChild(); tgt.spawnChild(); }
  if (byPlayer && world) {
    if (!tgt.noLoot) world.kills++;
    const p = G.player;
    if (p && !tgt.noLoot) {
      if (tgt.team === 'enemy' && !tgt.noLoot) { p.gainXp(tgt.xp || 0); if (tgt.lastSk) p.gainMastery(tgt.lastSk, tgt.xp || 0); }
      if (tgt.team === 'enemy' && !tgt.noLoot && p.maxMana > 0 && p.st.markManaOnKill > 0) p.mana = Math.min(p.maxMana, p.mana + p.maxMana * Math.min(50, p.st.markManaOnKill) / 100);
      if (!tgt.noLoot) p.char.kills = (p.char.kills || 0) + 1;
      const leg = p.st.legendary;
      if (leg.bloodbath) {
        explosionFx(tgt.x, tgt.y, 1.4, 'blood', 'explosion', { sound: false });
        aoe(world, p, tgt.x, tgt.y, 1.6, tgt.maxHp * 0.35 * leg.bloodbath, 'blood', { dot: true, crit: false });
      }
      if (leg.vamp) p.heal(p.maxHp * 0.02 * leg.vamp, true);
      if (tgt.lastSk && SKILLS[tgt.lastSk]) {
        const km = skillMorphFor(p, SKILLS[tgt.lastSk]);
        if (km && km.resetOnKill && p.cooldowns && p.cooldowns[tgt.lastSk] > 0) {
          p.cooldowns[tgt.lastSk] = 0;
          floatText(p.x, p.y, 62, 'Reset!', '#ffd860', 11);
        }
      }
      if (p.st && p.st.talentOnKill && p.st.talentOnKill.length && !info.proc) {
        for (const ok of p.st.talentOnKill) {
          const stKey = ok.status === 'slow' ? 'chill' : ok.status;
          const hasSt = tgt.status && ((tgt.status[ok.status] && tgt.status[ok.status].t > 0) || (tgt.status[stKey] && tgt.status[stKey].t > 0));
          if (hasSt) {
            explosionFx(tgt.x, tgt.y, 1.35, ok.el, ok.el === 'poison' || ok.el === 'shadow' ? 'void' : 'explosion', { sound: false });
            aoe(world, p, tgt.x, tgt.y, 1.65, tgt.maxHp * (ok.pctMaxHp || 0.2), ok.el, {
              dot: true, crit: false, proc: true,
              burn: ok.el === 'fire', poison: ok.el === 'poison', bleed: ok.el === 'blood', slow: ok.el === 'cold',
            });
          }
        }
      }
      if (p.st.procs && p.st.procs.length && !info.proc) relicProc(p, 'kill', tgt, 0);
      if (p.chart && tgt.team === 'enemy') astroOnKill(p, tgt); // the fallen may become a star on the Astronomer's chart
      if (p.sig && !info.sig) sigKill(p, tgt, src); // the class signature (game/signature.js); its own kills never feed it
    }
      if (tgt.team === 'enemy' && !tgt.noLoot) { dropLoot(world, tgt); commissionKill(world, tgt); keepKill(world, tgt); }
    if (world.onKill && !tgt.noLoot) world.onKill(tgt); // streaks, challenges (game/happenings.js)
    if (world.endgameRun && tgt._endgameForceRecorded) G.game?.checkEndgameCompletion?.(world);
  }
  if ((tgt.rank === 'boss' || tgt.rank === 'raid' || tgt === world?.boss) && world) {
    for (const c of world.creatures) if (c.summon && !c.dead) c.cheerT = 2.5;
    notifyBossDefeated(world, tgt);
  }
}

/** Which gib-sprite sets a corpse bursts into (null: plain rects for rock, spark, ecto). */
const BUG = new Set(['spider', 'scorpion', 'beetle', 'worm']);
function gibSets(c) {
  const g = c.goreType || 'flesh', a = c.arch;
  if (g === 'bone') return ['bone'];
  if (a === 'eye') return ['eye', 'demon'];
  if (BUG.has(a)) return ['bug'];
  if (g === 'goo') return ['bug', 'eye'];
  if (g !== 'flesh') return null;
  if (c.demon || a === 'imp' || a === 'demon' || a === 'velscour') return ['demon', 'flesh'];
  if (a === 'bat' || a === 'hound') return ['flesh', 'bug'];
  return ['flesh', 'limb'];
}

/** Gib colour: blood tinted toward raw meat so chunks read as flesh, not confetti. */
function shade3(c) { return mixHex(c, '#5a1410', 0.55); }

/** Lightning/spirit chain from a source point through up to n targets. */
export function chainHit(world, src, x0, y0, first, n, dmg, el, color, o = {}) {
  const hitSet = new Set();
  let cur = first, px = x0, py = y0, pz = 30;
  for (let i = 0; i <= n && cur; i++) {
    hitSet.add(cur.id);
    addEffect(Bolt(px, py, pz, cur.x, cur.y, 28, color, 0.22, 2.5));
    hit(src, cur, dmg, el, { ...o, noArc: true });
    px = cur.x; py = cur.y; pz = 28;
    const team = src ? src.team : 'player';
    let best = null, bd = 6 * 6;
    for (const c of world.hostiles(team, cur.x, cur.y, 6)) {
      if (hitSet.has(c.id)) continue;
      const d = (c.x - cur.x) ** 2 + (c.y - cur.y) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    cur = best;
  }
}

export { spawn };
