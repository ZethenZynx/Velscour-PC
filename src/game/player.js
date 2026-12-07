// The hero.
import { G } from '../state.js';
import { emptyEquipSlot } from './autoequip.js';
import { DUNGEON_AFFIX_CONFIG } from '../data/dungeonaffixes.js';
import { rand, chance, clamp, angleTo, dist, TAU, fmtInt } from '../core/util.js';
import { sfx, levelUpFanfare } from '../core/audio.js';
import { camera } from '../core/view.js';
import { floatText, addEffect, Column, Ring, Sigil, SigilFlames, SkyBolts, sparkle, burst, spawn, elem, bloodSpray, smoke } from '../gfx/vfx.js';
import { Creature } from './creature.js';
import { CLASSES, DMG_TUNE, DMG_TUNE_AT } from '../data/classes.js';
import { SKILLS, CLASS_SKILLS, effLevel, skillBaseDamage, manaCost, rageCost, whirlwindRageCost, cooldown, useTime, weaponCoef, skillRange } from '../data/skills.js';
import { SLOTS, RING_SLOTS, itemStats, itemDmg, itemArmor, GEMS, shownEquip, DUAL_WIELD, potionDescription, potionEffects, equipmentTierOf, LEGENDARY, legendaryPowerScale, legendaryPowerLevel } from '../data/items.js';
import { augHits, augmentable } from '../data/rings.js';
import { allocateMultiplicity, colossusDamagePercent, colossusSizePercent, isEchoCompatible } from '../data/skill-capabilities.mjs';
import { depthLevel, fortitude, logCurve, MAX_LEVEL } from '../data/depth.js';
import { heroBonus } from './defiance.js';
import { MAX_MASTERY, masteryNeed, masteryMul, masteryTier, TIER_NAMES } from './augments.js';
import { castSkill, Timer } from './skillrun.js';
import { Orbit, Area, BeamCh, Whirl, Dash, Leap } from './hazards.js';
import { hit, aoe } from './combat.js';
import { heroLook, heroFrame, gearFxOf, finishOf } from '../core/gearart.js';
import { castArtFx } from '../gfx/artfx.js';
import { drawGearFx, updateGearFx } from '../gfx/gearfx.js';
import { isUsableInteraction } from './targeted-guards.js';
import { ensureAccessibleChest } from '../core/interactable-hit.js';
import { recordDeveloperDiagnosticEvent } from '../core/developer-diagnostics.js';
import { heldHero, drawHeldLayer } from '../gfx/heldart.js';
import { fxColor } from '../data/gear.js';
import { freeSlot } from '../data/bar.js';
import { MAX_TEMPORARY_BUFF_SECONDS, normalizeTemporaryBuff } from './buffduration.mjs';
import { bardCompose, bardUpdate, harmonyMul } from './bard.js';
import { ASTRONOMER, astroAfterCast, astroUpdate } from './astronomer.js';
import { sigCast, sigHit, sigUpdate } from './signature.js';
import { changePotionCount, consumePotion, invalidatePotionAvailability, potionCapacity } from './potionpurchase.js';
import { bladeOnBack } from './sigs/deathknight.js';
import { rogueHit, rogueUpdate } from './rogue.js';
import { ninjaHit, ninjaUpdate } from './ninja.js';
import { ninjaGearLayer } from '../gfx/ninjagear.js';
import { CRIT_OVER } from '../data/statformulas.mjs';
import { clearInterruptedMovement } from './movement-recovery.mjs';
import { performanceProfilerEnabled, profileEnd, profileRecord, profileStart } from '../core/perfdiagnostics.js';
import { recordLegacyEvent, recordLegacyEquipmentState } from './legacy.mjs';
import { orbDescription, orbEffects, orbName } from '../data/orbs.mjs';

const FREE_CAST = new Set(['buff', 'summon']);
import { relicBonuses } from '../data/relics.js';
import { computeTalentBonuses, skillMorphFor, applySkillMorph } from '../data/talents.js';
import { relicProc } from './relicprocs.js';
import { noteFind, codexMf } from './reliquary.js';
import { markBonuses, gainMarkXp } from './marks.js';
import { endgame, saveEndgame } from './endgame.js';
import { heresyHero, heresyAllows, heresyAbilityCostMul, heresyCooldownMul, heresyMovementMul, heresyShrineDurationMul } from './heresies.js';

import { keepBonuses, keepGold, keepItem, keepPotion, keepLevel } from './keep.js';

/** Shared cooldown calculation for casting, anti-stun-lock timing and tooltips. */
export function effectiveSkillCooldown(player, sk, morph = skillMorphFor(player, sk), quickOverride = null) {
  const aug = player?.augFor?.(sk);
  const quick = quickOverride ?? (aug && aug.haste ? 1 - Math.min(0.6, 0.25 * aug.haste) : 1);
  const morphMul = morph?.cdPct ? 1 - morph.cdPct / 100 : 1;
  const dungeonMul = player?.world?.dungeonAffixes?.includes('spell_fatigue') ? 1.25 : 1;
  const relicMul = 1 - clamp(Number(player?.st?.skillCooldown?.[sk.id]) || 0, 0, 20) / 100;
  return cooldown(sk) * (1 - (Number(player?.st?.cdr) || 0) / 100) * quick * morphMul * dungeonMul * relicMul * heresyCooldownMul(player?.char, player?.world);
}

// XP for the next level across the Level 1-100 progression curve.
const xpCurve = (L) => (45 * L * L + 35 * L) * (1 + Math.pow(L / 25, 1.25));
export const xpToNext = (L) => Math.round(xpCurve(Math.max(1, L)));
export { MAX_LEVEL };
/** The class's damage tuning at a hero level (data/classes.js DMG_TUNE). */
export function classTune(cls, level) {
  const T = DMG_TUNE[cls];
  return T ? logCurve(DMG_TUNE_AT.map((L, i) => [L, T[i]]), level) : 1;
}

/** Critical damage for each 1% of crit chance past the 75% cap. */
export { CRIT_OVER };

const ELEM_KEYS = ['fire', 'cold', 'light', 'poison', 'arcane', 'holy', 'shadow', 'blood', 'acid'];
const ELEMENT_NAMES = { fire: 'Fire', cold: 'Cold', light: 'Lightning', poison: 'Poison', arcane: 'Arcane', holy: 'Holy', shadow: 'Shadow', blood: 'Blood', acid: 'Acid' };
const formatPercent = (value) => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
const temporaryBuffDurationText = (buff) => buff.floorOnly
  ? Number(buff.t) > 0 ? ` Lasts ${Math.ceil(buff.t)} seconds or until you leave the floor.` : ' This effect ends when you leave the floor.'
  : Number(buff.t) > 0 ? ` Lasts ${Math.ceil(buff.t)} seconds.` : '';

export class Player extends Creature {
  constructor(char) {
    super({ team: 'player', r: 0.3, speed: 4.2 });
    this.isPlayer = true;
    this.char = char;
    this.classId = char.classId;
    this.cls = CLASSES[char.classId];
    this.rage = char.classId === 'barbarian' ? clamp(Number(char.rage) || 0, 0, 100) : 0;
    this.spriteH = 60;
    this.cooldowns = {};
    this.castLock = 0;
    this.channel = null;
    this.potionCd = 0;
    this.potionRegen = [];
    this.potionRegenSequence = 0;
    this.buffs = [];
    this.moveVec = [0, 0];
    this.moveTarget = null;
    this.path = null;
    this.aim = null;
    this.hitCounter = 0;
    this.bashCastSerial = 0;
    this.bashRageClaim = -1;
    this.whirlAuto = false;
    this.phoenixCd = 0;
    this.phoenixCharges = 0;
    this.talentCheatCd = 0;
    this.morphHealCd = 0;
    this.infernoT = 0;
    this.st = {};
    this.recompute();
    this.hp = this.maxHp;
    this.mana = this.maxMana;
  }

  speedMul() { return super.speedMul() * heresyMovementMul(this.char, this.world); }

  // ------------------------------------------------------------------ stats
  recompute() {
    const c = this.char, C = this.cls;
    const add = {};
    const put = (k, v) => { add[k] = (add[k] || 0) + v; };
    let itemArmorSum = 0;
    let weapon = null;
    const legendary = {};
    const legendaryProcs = [];
    const procPowerIds = new Set();
    const skillDamage = {};
    const skillCooldown = {};
    const equipmentBySlot = {};
    const equipmentStats = {};
    const equipmentSets = {};
    const equipmentSpecialSources = [];
    const addEquipment = (target, key, value) => { target[key] = (target[key] || 0) + value; };
    for (const slot of SLOTS) {
      const it = c.equip[slot];
      if (!it) continue;
      const source = equipmentBySlot[slot] = { stats: {}, armor: itemArmor(it), weapon: null, name: it.uname || it.rname || it.baseName || it.slot, legendary: it.legendary || null, augments: (Array.isArray(it.aug) ? it.aug : []).map((a, sourceIndex) => ({ ...a, sourceSlot: slot, sourceIndex, sourceKey: `${slot}:${sourceIndex}`, itemLevel: Math.max(1, Number(it.ilvl) || 1) })) };
      for (const [k, v] of itemStats(it, this.classId)) {
        if (k.startsWith('skillDamage:')) skillDamage[k.slice('skillDamage:'.length)] = (skillDamage[k.slice('skillDamage:'.length)] || 0) + v;
        else if (k.startsWith('skillCooldown:')) skillCooldown[k.slice('skillCooldown:'.length)] = (skillCooldown[k.slice('skillCooldown:'.length)] || 0) + v;
        else put(k, v);
        addEquipment(source.stats, k, v); addEquipment(equipmentStats, k, v);
      }
      itemArmorSum += source.armor;
      if (source.armor) { addEquipment(source.stats, 'baseArmor', source.armor); addEquipment(equipmentStats, 'baseArmor', source.armor); }
      if (it.slot === 'weapon' && it.dmg) source.weapon = itemDmg(it);
      if (slot === 'weapon') weapon = it;
      if (it.legendary) {
        legendary[it.legendary] = (legendary[it.legendary] || 0) + 1;
        const power = LEGENDARY[it.legendary];
        // Identical proc powers share one proc stream across Trinket slots;
        // passive stat effects retain their documented stacking behavior.
        if (power?.procs?.length && !procPowerIds.has(it.legendary)) {
          procPowerIds.add(it.legendary);
          const scale = legendaryPowerScale(power, legendaryPowerLevel(it));
          for (const proc of power.procs) legendaryProcs.push({ ...proc, mult:Number.isFinite(proc.mult) ? proc.mult * scale : proc.mult, name:power.name, legendaryId:it.legendary });
        }
      }
    }
    // Covenant and Glyphword powers and set bonuses (data/relics.js)
    const rb = relicBonuses(c.equip);
    for (const [k, v] of rb.stats) { put(k, v); addEquipment(equipmentSets, k, v); addEquipment(equipmentStats, k, v); }
    Object.assign(legendary, rb.legs);
    // Talent bonuses (data/talents.js)
    const tb = computeTalentBonuses(c);
    for (const [k, v] of Object.entries(tb.stats)) {
      if (k === 'allStats') put('allAttr', v);
      else if (k === 'manaMax') put('mana', v);
      else put(k, v);
    }
    // buffs
    let buffDmg = 0, buffAs = 0, buffArmor = 0, buffRes = 0, buffRegen = 0, buffSpeed = 0, buffCrit = 0, buffThorns = 0, buffLeech = 0, buffBlock = 0, buffLife = 0, buffCdr = 0, buffProj = 0;
    let buffReduce = 0, buffDamageTaken = 0, buffMf = 0, buffGf = 0, buffXp = 0, buffCritDmg = 0, buffArea = 0, buffEcho = 0, buffManaRegenPct = 0;
    const buffElemental = {}, buffAddedDamage = {}, buffAddedElementalDamage = {};
    for (const b of this.buffs) {
      const s = b.stats;
      buffDmg += s.dmg || 0; buffAs += s.as || 0; buffArmor += s.armor || 0; buffRes += s.res || 0; buffRegen += s.regen || 0;
      buffSpeed += s.speed || 0; buffCrit += s.crit || 0; buffThorns += s.thorns || 0; buffLeech += s.leech || 0; buffBlock += s.block || 0;
      buffLife += s.life || 0; buffCdr += s.cdr || 0; buffProj += s.proj || 0;
      buffReduce += s.reduce || 0; buffDamageTaken += s.damageTakenPct || 0; buffMf += s.mf || 0; buffGf += s.gf || 0; buffXp += s.xp || 0;
      buffCritDmg += s.critDmg || 0; buffArea += s.areaPct || 0; buffEcho += s.echoChance || 0;
      buffManaRegenPct += s.manaRegenPct || 0;
      const legacyAddedElementBuff = b.worldObjectId === 'elements' || b.id === 'world_elements' || b.id === 'mage_aid';
      for (const [el, value] of Object.entries(s.elemental || {})) {
        if (legacyAddedElementBuff) {
          buffAddedElementalDamage[el] = (buffAddedElementalDamage[el] || 0) + value * 0.25;
          const name = ELEMENT_NAMES[el] || el;
          const detail = b.id === 'mage_aid' ? ` Your attacks and damaging skills deal +${formatPercent(value * 0.25)} additional ${name} damage; damage is mitigated separately. Your general damage is also increased by ${formatPercent(s.dmg)}.`
            : ` Your attacks and damaging skills deal +${formatPercent(value * 0.25)} additional ${name} damage. Their original damage type is preserved, and the added damage is mitigated separately.`;
          b.description = `${detail.trim()}${temporaryBuffDurationText(b)}`;
        }
        else buffElemental[el] = (buffElemental[el] || 0) + value;
      }
      for (const [el, value] of Object.entries(s.addedDamage || {})) {
        // Shadow Pact used this legacy channel before elemental components were
        // generalized; keep an already-active saved blessing on the new path.
        if (b.worldObjectId === 'shadows' || b.id === 'world_shadows') {
          buffAddedElementalDamage[el] = (buffAddedElementalDamage[el] || 0) + value;
          b.description = `Your attacks and damaging skills deal +${formatPercent(value)} additional ${ELEMENT_NAMES[el] || el} damage, mitigated separately. You take ${formatPercent(s.damageTakenPct)} more damage from all sources.${temporaryBuffDurationText(b)}`;
        }
        else buffAddedDamage[el] = (buffAddedDamage[el] || 0) + value;
      }
      for (const [el, value] of Object.entries(s.addedElementalDamage || {})) buffAddedElementalDamage[el] = (buffAddedElementalDamage[el] || 0) + value;
    }
    // Defiance (deaths in this five-depth block) and the town's blessing (game/defiance.js)
    const hb = heroBonus(c);
    buffDmg += hb.dmg; buffLife += hb.life; buffReduce += hb.reduce; buffMf += hb.mf + (this.codexMf = codexMf()); buffGf += hb.gf; buffXp += hb.xp;
    const kb = keepBonuses(c);
    buffMf += kb.mf; buffGf += kb.gf; buffXp += kb.xp;
    // the Endgame (docs/ENDGAME.md): Infernal Marks (every hero's) and the Glass Cannon Heresy (this hero's)
    const mk = this.marks = markBonuses(), hh = heresyHero(c);
    buffLife += hh.life; buffDmg += hh.dmg; // (Marks' life multiplies maxHp below; their Fortune is st.drops, game/loot.js)
    const attr = (k) => c.attrs[k] + (add[k] || 0) + (add.allAttr || 0);
    const str = attr('str'), dex = attr('dex'), vit = attr('vit'), int = attr('int');
    // crit chance caps at 75%: what lies past it is not wasted, each 1% becomes CRIT_OVER% critical damage
    const baseCritRaw = 5 + dex * 0.1 + (add.critChance || 0) + buffCrit / 4;
    const critRaw = baseCritRaw + mk.crit;
    // Mark Crit is chance-only. Preserve the game's normal overflow conversion for
    // gear/buffs, but do not turn excess Mark chance into critical damage.
    const critOver = Math.max(0, baseCritRaw - 75);
    const rawAtkSpeed = dex * 0.3 + (add.atkSpeed || 0) + buffAs;
    const rawCastSpeed = int * 0.1 + (add.castSpeed || 0) + buffAs + mk.castSpeed;
    const rawMoveSpeed = (add.moveSpeed || 0) + buffSpeed * 0.6 + mk.moveSpeed;
    const rawBlock = (add.block || 0) + buffBlock / 2;
    const rawReduce = (add.reduce || 0) + buffReduce + mk.reduce;
    const rawCdr = (add.cdr || 0) + buffCdr / 2 + mk.cdr;
    const st = {
      str, dex, vit, int, legendary, skillDamage, skillCooldown, procs: [...rb.procs, ...legendaryProcs],
      armor: Math.round((itemArmorSum + (add.armor || 0) + str + (c.level - 1) * 1.5) * (1 + ((add.armorPct || 0) + buffArmor) / 100) * hh.armorMul),
      res: {
        fire: (add.resFire || 0) + (add.resAll || 0) + buffRes + Math.round((c.level - 1) * 0.2) - hh.resPenalty,
        cold: (add.resCold || 0) + (add.resAll || 0) + buffRes + Math.round((c.level - 1) * 0.2) - hh.resPenalty,
        light: (add.resLight || 0) + (add.resAll || 0) + buffRes + Math.round((c.level - 1) * 0.2) - hh.resPenalty,
        poison: (add.resPoison || 0) + (add.resAll || 0) + buffRes + Math.round((c.level - 1) * 0.2) - hh.resPenalty,
        magic: Math.round(((add.resAll || 0) + buffRes + Math.round((c.level - 1) * 0.2) - hh.resPenalty) * 0.75),
      },
      critChance: clamp(critRaw, 0, 75), critOver,
      critDmg: 50 + (add.critDmg || 0) + buffCritDmg + mk.critDmg + critOver * CRIT_OVER,
      atkSpeed: Math.min(150, dex * 0.3 + (add.atkSpeed || 0) + buffAs),
      castSpeed: Math.min(150, int * 0.1 + (add.castSpeed || 0) + buffAs + mk.castSpeed),
      moveSpeed: Math.min(80, (add.moveSpeed || 0) + buffSpeed * 0.6 + mk.moveSpeed),
      lifeSteal: (add.lifeSteal || 0) + buffLeech / 4,
      manaSteal: add.manaSteal || 0,
      block: Math.min(60, (add.block || 0) + buffBlock / 2),
      // on the shown scale (combat.js), x Fortitude like life: one affix kills a normal in ~40 reflected blows at any depth,
      // a thorns buff (Vengeance Aura...) in ~8-16 (it was level x 0.2 against raw life: nothing past the first depths)
      thorns: ((add.thorns || 0) + buffThorns * c.level * 0.03) * fortitude(c.level),
      goldFind: (add.goldFind || 0) + buffGf,
      magicFind: (add.magicFind || 0) + buffMf,
      drops: mk.abundance,
      xpPct: (add.xpPct || 0) + buffXp,
      reduce: Math.min(60, (add.reduce || 0) + buffReduce + mk.reduce),
      damageTakenPct: buffDamageTaken,
      addedDamage: buffAddedDamage,
      addedElementalDamage: buffAddedElementalDamage,
      fortitude: fortitude(c.level),
      cdr: Math.min(60, (add.cdr || 0) + buffCdr / 2 + mk.cdr),
      areaPct: (add.areaPct || 0) + buffArea + mk.area,
      projSpeed: add.projSpeed || 0,
      extraProj: (add.extraProj || 0) + buffProj,
      pierce: add.pierce || 0,
      chainPlus: add.chainPlus || 0,
      splitChance: add.splitChance || 0,
      echoChance: (add.echoChance || 0) + buffEcho,
      homing: add.homing || 0,
      novaOnCast: add.novaOnCast || 0,
      orbitOnCast: add.orbitOnCast || 0,
      bossDmg: (add.bossDmg || 0) + mk.bossDamage,
      summonPct: add.summonPct || 0,
      skillsAll: add.skillsAll || 0,
      skillTree0: add.skillTree0 || 0, skillTree1: add.skillTree1 || 0, skillTree2: add.skillTree2 || 0, skillTree3: add.skillTree3 || 0,
      dmgPct: (add.dmgPct || 0) + buffDmg + mk.damage,
      physPct: (add.physPct || 0) + str,
      elemPct: {},
      primary: { str, dex, vit, int }[C.primary],
      regenPct: buffRegen / 10 + mk.regen,
      markDamage: mk.damage, markPenetration: mk.penetration,
      markExecution: mk.execution, markEliteDamage: mk.eliteDamage, markBossDamage: mk.bossDamage,
      markFullHealthDamage: mk.fullHealthDamage, markDotDuration: mk.dotDuration,
      markDotReduce: mk.dotReduce, markCcReduce: mk.ccReduce,
      markEvasion: Math.min(20, mk.evasion), markLifeSteal: mk.lifeSteal,
      markHealing: mk.healing, markBossReduce: mk.bossReduce, markLowHpReduce: mk.lowHpReduce,
      markManaCost: mk.manaCost, markManaOnKill: mk.manaOnKill,
      markOrbMana: mk.orbMana, markOrbHeal: mk.orbHeal,
      markGold: mk.gold, markGemChance: mk.gemChance, markGemTier: mk.gemTier,
      markSigilChance: mk.sigilChance, markCollector: mk.collector, markAbundance: mk.drops,
      markImpSpawn: mk.impSpawn, markImpReward: mk.impReward, markChestSpawn: mk.chestSpawn,
      markDiscount: Math.min(40, mk.discount), markSell: mk.sell,
      markPickupRadius: mk.pickupRadius, markShrineDuration: mk.shrineDuration,
      markPotionDuration: mk.potionDuration, markImpDamage: mk.impDamage,
      markBounty: mk.bounty, markEndgameRewards: mk.endgameRewards, markEndgameDamage: mk.endgameDamage,
      markBreachRewards: mk.breachRewards, markHeretic: mk.heretic,
      markAffixReduce: mk.affixReduce, markPhobosDamage: mk.phobosDamage,
      markEfficiency: mk.manaCost, markGemMastery: mk.gemTier,
      // These are the exact pre-cap inputs used immediately below. Keeping them beside
      // the live stats lets the Character & Stats sheet explain caps without reimplementing them.
      rawCritChance: critRaw, rawAtkSpeed, rawCastSpeed, rawMoveSpeed, rawBlock, rawReduce, rawCdr,
    };
    for (const k of ELEM_KEYS) st.elemPct[k] = (add[k + 'Pct'] || 0) + int + (buffElemental[k] || 0);
    st.weapon = weapon ? itemDmg(weapon) : [Math.round(1 + (c.level - 1) * 0.4), Math.round(3 + (c.level - 1) * 0.8)];
    // Barbarians and Rogues can carry a second weapon instead of a shield.
    const second = c.equip.offhand;
    if (DUAL_WIELD.has(this.classId) && second?.slot === 'weapon') {
      const pair = itemDmg(second);
      st.weapon = st.weapon.map((v, i) => (v + pair[i]) * 0.6);
      st.atkSpeed = Math.min(150, st.atkSpeed + 12);
      st.rawAtkSpeed += 12;
      addEquipment(equipmentStats, 'atkSpeed', 12);
      equipmentSpecialSources.push({ name: 'Dual-wielding two weapons', stats: [['atkSpeed', 12]] });
    }
    if (weapon) { const fd = add.flatDmg || 0; st.weapon = [st.weapon[0] + fd, st.weapon[1] + fd]; }
    st.equipmentAudit = {
      bySlot: equipmentBySlot,
      stats: equipmentStats,
      setStats: equipmentSets,
      setSources: (rb.sets || []).map((set) => ({ ...set, stats: set.stats.map(([key, value]) => [key, value]) })),
      itemPowers: (rb.itemPowers || []).map((power) => ({ ...power })),
      specialSources: equipmentSpecialSources,
      armor: itemArmorSum,
      combinedInputs: { ...add },
      formulaInputs: { critChance: { raw: critRaw, convertedOverflow: critOver }, atkSpeed: st.rawAtkSpeed, castSpeed: rawCastSpeed, moveSpeed: rawMoveSpeed, block: rawBlock, reduce: rawReduce, cdr: rawCdr },
    };
    const lifePct = (add.lifePct || 0) + buffLife;
    const baseHp = C.life + (c.level - 1) * C.lifeLvl + Math.round(Math.pow(c.level - 1, 2) * 0.45) + vit * 6 + (add.life || 0);
    this.maxHp = Math.round(baseHp * (1 + lifePct / 100) * st.fortitude * (1 + mk.vitality / 100));
    if (this.world && this.world.kind === 'dungeon' && this.world.dungeonAffixes?.includes('frailty')) this.maxHp = Math.round(this.maxHp * 0.8);
    if (this.world && this.world.kind === 'dungeon' && this.world.dungeonAffixes?.includes('vampiric_blessing')) this.maxHp = Math.round(this.maxHp * 0.8);
    this.maxMana = Math.round((C.mana + (c.level - 1) * C.manaLvl + int * 2 + (add.mana || 0)) * (1 + mk.intellect / 100));
    const inTown = this.world && this.world.kind === 'town';
    st.naturalLifeRegen = (1.2 + c.level * 0.35 + vit * 0.08) * (1 + mk.regeneration / 100);
    st.bonusLifeRegen = (add.lifeRegen || 0) + this.maxHp * st.regenPct / 100;
    st.lifeRegen = heresyAllows('regen', c) ? ((inTown ? st.naturalLifeRegen : 0) + st.bonusLifeRegen) : 0; // Hunger of the Abyss: none
    st.manaRegen = (1.0 + c.level * 0.04 + int * 0.04 + (add.manaRegen || 0)) * (1 + ((add.manaRegenPct || 0) + buffManaRegenPct + mk.manaRegen) / 100);
    st.talents = tb.mods;
    st.talentSkillMults = tb.skillMults;
    st.talentMorphs = tb.morphs;
    st.cheatDeath = tb.cheatDeath;
    st.talentOnKill = tb.onKill;
    st.knightCapPlus = tb.knightCapPlus || 0;
    this.st = st;
      this.augs = ['necklace', ...RING_SLOTS].flatMap((slot) => {
      const item = c.equip[slot];
      return (item?.aug || []).map((augment, sourceIndex) => ({ ...augment, sourceSlot: slot, sourceIndex, sourceKey: `${slot}:${sourceIndex}`, itemLevel: Math.max(1, Number(item.ilvl) || 1) }));
    });
    this.augCache = new Map();
    const allocation = allocateMultiplicity(this.augs, CLASS_SKILLS[this.classId], c.skills || {}, c.bar || []);
    this.multiplicityAllocations = allocation.bonuses;
    this.multiplicityAssignments = allocation.assignments;
    const allocationSignature = JSON.stringify(allocation.assignments.map(({ augment, skill }) => [augment.sourceKey, skill?.id || null]));
    if (allocationSignature !== this._multiplicityAllocationSignature) {
      this._multiplicityAllocationSignature = allocationSignature;
      for (const { augment, skill, reason } of allocation.assignments) recordDeveloperDiagnosticEvent('equipment-affix-multiplicity-allocation', {
        classId: this.classId, affixSource: augment.sourceKey || null, scope: 'skill',
        scopeTarget: augment.sk || null, summonSkillId: skill?.id || null,
        summonType: skill?.m?.sum || null, addedCapacity: skill ? 1 : 0, reason,
      }, skill ? 'info' : 'debug');
    }
    this.morphCache = new Map();
    if (this.hp > this.maxHp) this.hp = this.maxHp;
    if (this.mana > this.maxMana) this.mana = this.maxMana;
    this.speed = 4.2 * (this.classId === 'barbarian' ? 1.25 : 1) * (1 + st.moveSpeed / 100);
    this.ghost = !!legendary.wraith && false;
    this.dirty = false;
    this.refreshSummonAffixBonuses();
    invalidatePotionAvailability(c);
  }

  skillLevel(sk) { return effLevel(this, sk); }

  /** The ring augments on skill sk as {id: power} (powers of the same augment add up), or null. */
  augFor(sk) {
    if (!this.augs || !this.augs.length || !sk) return null;
    let a = this.augCache.get(sk.id);
    if (a !== undefined) return a;
    a = null;
    for (const x of this.augs) if (augHits(x, sk)) {
      if (x.id === 'multiply' && sk.capabilities?.summoning
        && !this.multiplicityAssignments?.some((entry) => entry.augment.sourceKey === x.sourceKey && entry.skill?.id === sk.id)) continue;
      a = a || {};
      // Multiplicity is a fixed +1 for each equipped affix, independent of
      // item level or stored legacy power values.
      a[x.id] = (a[x.id] || 0) + (x.id === 'multiply' ? 1 : x.pow);
    }
    this.augCache.set(sk.id, a);
    return a;
  }

  summonCapacityBonus(sk) { return Number(this.multiplicityAllocations?.[sk?.id]) || 0; }

  summonColossusBonus(sk) {
    let damage = 0, size = 0;
    const itemLevels = [];
    for (const augment of this.augs || []) {
      const matches = !!sk && augHits(augment, sk);
      if (augment.id !== 'colossus' || !matches) continue;
      damage += colossusDamagePercent(augment.itemLevel);
      size += colossusSizePercent(augment.pow);
      itemLevels.push(augment.itemLevel);
    }
    return { damage: Math.min(0.25, damage), size: Math.min(0.25, size), sources: itemLevels.length, itemLevels };
  }

  summonTargetForAugment(augment) {
    const assignment = this.multiplicityAssignments?.find((entry) => entry.augment.sourceKey === augment?.sourceKey);
    return assignment?.skill?.name || null;
  }

  _syncEchoWorldEpoch() {
    if (this._echoObservedWorld !== this.world) {
      this._echoObservedWorld = this.world;
      this._echoWorldEpoch = (this._echoWorldEpoch || 0) + 1;
    }
    return this._echoWorldEpoch || 0;
  }

  refreshSummonAffixBonuses() {
    for (const summon of this.world?.creatures || []) {
      if (!summon.summon || summon.shrinePhoenixCompanion || summon.owner !== this || !Number.isFinite(summon.affixBaseDamage) || !Number.isFinite(summon.affixBaseScale)) continue;
      const skill = SKILLS[summon.skillId] || null, bonus = this.summonColossusBonus(skill);
      const nextDamage = summon.affixBaseDamage * (1 + bonus.damage), nextScale = summon.affixBaseScale * (1 + bonus.size);
      if (Math.abs((summon.dmg || 0) - nextDamage) > 1e-9 || Math.abs((summon.scale || 1) - nextScale) > 1e-9) {
        summon.dmg = nextDamage; summon.scale = nextScale;
        recordDeveloperDiagnosticEvent('equipment-affix-colossus-recalculated', {
          summonId: summon.id ?? null, summonSkillId: summon.skillId || null, itemLevelSources: bonus.itemLevels,
          damageBonusPct: Math.round(bonus.damage * 1000) / 10, sizeBonusPct: Math.round(bonus.size * 1000) / 10,
        }, 'debug');
      }
    }
  }

  // ------------------------------------------------------------------ skill mastery (1-1000, per skill)
  mastery(sk) { const m = this.char.mastery && this.char.mastery[sk.id || sk]; return m ? m[0] : 1; }
  gainMastery(id, xp) {
    const c = this.char;
    if (!c.skills[id] || xp <= 0) return;
    const m = c.mastery[id] || (c.mastery[id] = [1, 0]);
    if (m[0] >= MAX_MASTERY) return;
    m[1] += xp * (1 + this.st.xpPct / 100);
    let up = 0;
    while (m[0] < MAX_MASTERY && m[1] >= masteryNeed(m[0])) { m[1] -= masteryNeed(m[0]); m[0]++; up++; }
    if (m[0] >= MAX_MASTERY) m[1] = 0;
    if (up) this.masteryUp(SKILLS[id], m[0], masteryTier(m[0]) > masteryTier(m[0] - up));
  }
  masteryUp(sk, M, tierUp) {
    if (!sk) return;
    const E = elem(sk.el);
    floatText(this.x, this.y, 84, `${sk.name} ${M}`, E.glow, tierUp ? 16 : 12, { life: tierUp ? 2 : 1.2, vz: 30 });
    sparkle(this.x, this.y, 30, E.glow, tierUp ? 30 : 8, 0.6);
    if (tierUp) {
      addEffect(new Column(this.x, this.y, E.glow, 0.9, 40, 420));
      addEffect(new Ring(this.x, this.y, 0.2, 3.5, 0.9, E.glow, 6));
      burst(this.x, this.y, 30, sk.el, 30, 4, { up: 2 });
      sfx('levelup', 0.6);
      if (G.ui) G.ui.log(`<b style="color:${E.glow}">${sk.name}</b> reaches mastery ${M}: <b>${TIER_NAMES[masteryTier(M)]}</b>. Its power and effects grow.`, '#ffd860');
    } else if (M % 10 === 0 && G.ui) G.ui.log(`${sk.name} mastery ${M}.`, E.glow);
    if (G.ui) G.ui.refresh();
  }

  synergy(sk) {
    let pts = 0;
    for (const s of CLASS_SKILLS[this.classId]) if (s.tree === sk.tree && s.id !== sk.id) pts += this.char.skills[s.id] || 0;
    return 1 + pts * 0.015;
  }

  skillDamage(sk, L) {
    const st = this.st;
    const morph = skillMorphFor(this, sk);
    const effEl = (morph && morph.el) || sk.el;
    const base = skillBaseDamage(sk, L);
    const wc = weaponCoef(sk);
    const elBonus = (effEl === 'phys' ? st.physPct : st.elemPct[effEl] || 0) * 0.25;
    const primBonus = st.primary * 0.28;
    let mult = (1 + (st.dmgPct * 0.35 + primBonus + elBonus) / 100) * this.synergy(sk) * masteryMul(this.mastery(sk)) * classTune(this.classId, this.char.level) * (sk.m.pow ?? 1);
    if (st.legendary.berserk) mult *= 1 + 0.04 * Math.floor((1 - this.hp / this.maxHp) * 10) * st.legendary.berserk;
    if (this.score) mult *= harmonyMul(this); // the Bard's Harmony
    if (st.talentSkillMult && st.talentSkillMult[sk.id]) mult *= st.talentSkillMult[sk.id];
    if (st.talentSkillMults) {
      for (const tm of st.talentSkillMults) {
        const treeOk = tm.tree === null || tm.tree === undefined || (Array.isArray(tm.tree) ? tm.tree.includes(sk.tree) : tm.tree === sk.tree);
        const kindOk = !tm.kind || (Array.isArray(tm.kind) ? tm.kind.includes(sk.kind) : tm.kind === sk.kind);
        const skOk = !tm.skills || tm.skills.includes(sk.name);
        if (treeOk && kindOk && skOk) mult *= 1 + tm.pct / 100;
      }
    }
    if (morph && morph.dmgPct) mult *= 1 + morph.dmgPct / 100;
    const lo = (base * 0.85 + st.weapon[0] * wc) * mult, hi = (base * 1.15 + st.weapon[1] * wc) * mult;
    return [Math.max(1, Math.round(lo)), Math.max(2, Math.round(hi))];
  }

  heal(n, quiet) {
    if (this.dead || n <= 0) return;
    n *= (1 + Math.max(0, this.st?.markHealing || 0) / 100) * heresyHero(this.char).healingMul;
    const before = this.hp;
    if (G.world?.dungeonAffixes?.includes('cursed_fortune')) n *= 0.75;
    if (this.affixHealPenaltyT > 0) n *= 0.75;
    this.hp = Math.min(this.maxHp, this.hp + n);
    const restored = Math.round(this.hp - before);
    if (restored > 0) G.ui?.event?.({ category: 'combat.healing', text: `Restored ${restored} health.`, meta: { data: { amount: restored } } });
    if (!quiet && this.hp - before > 1) floatText(this.x, this.y, 50, '+' + Math.round(this.hp - before), '#60ff60', 13);
  }

  addBuff(b) {
    if (b && b.t > 0) {
    const scale = b.id?.startsWith('shrine_') ? (1 + (this.st?.markShrineDuration || 0) / 100) * heresyShrineDurationMul(this.char, this.world)
        : b.id === 'fury' ? 1 + (this.st?.markPotionDuration || 0) / 100 : 1;
      if (scale > 1) b = { ...b, t: b.t * scale, max: (b.max || b.t) * scale };
    }
    b = normalizeTemporaryBuff(b);
    if (!b) return null;
    if (!Array.isArray(this.buffs)) this.buffs = [];
    const old = this.buffs.find((x) => x.id === b.id);
    if (old) { Object.assign(old, b); this.recompute(); return old; }
    this.buffs.push(b);
    this.recompute();
    return b;
  }

  // ------------------------------------------------------------------ progression
  gainXp(n, flat = false) { // flat: no penalty for out-levelling the depth (gilded critters pay by hero level)
    const c = this.char;
    const depth = depthLevel((this.world && this.world.depth) || 1);
    const diff = c.level - depth;
    const pen = !flat && diff > 5 ? Math.max(0.1, 1 - (diff - 5) * 0.1) : 1;
    // Greed XP is an additive world bonus, including post-level-cap Mark XP.
    const gain = Math.round(n * pen * (1 + (this.st.xpPct + (this.world?.xpBonusPct || 0)) / 100));
    const expedition = this.world?.phobosExpedition;
    if (gain > 0 && expedition?.status === 'active' && expedition.stats) expedition.stats.experienceCollected = (expedition.stats.experienceCollected || 0) + gain;
    if (gain > 0 && c.level < MAX_LEVEL) G.ui?.event?.({ category: 'experience.gained', text: `Gained ${gain} experience.`, meta: { data: { amount: gain } } });
    if (c.level >= MAX_LEVEL) {
      if (gain > 0) G.ui?.event?.({ category: 'experience.milestone', text: `Added ${gain} shared account progress toward an Infernal Mark.`, meta: { data: { amount: gain, target: 'Infernal Mark', characterId: String(c.id || ''), classId: String(c.classId || '') } } });
      gainMarkXp(gain, this.world, c);
      return;
    } // eligible post-cap XP advances the shared account progression
    c.xp += gain;
    while (c.level < MAX_LEVEL && c.xp >= xpToNext(c.level)) {
      c.xp -= xpToNext(c.level);
      this.levelUp();
    }
    if (c.level >= MAX_LEVEL && c.xp > 0) {
      const overflow = c.xp;
      c.xp = 0;
      gainMarkXp(overflow, this.world, c); // preserve XP left over from the level-100 transition
    }
  }
  levelUp() {
    const c = this.char;
    c.level++;
    recordLegacyEvent('level',{level:c.level,classId:c.classId});
    c.statPoints += 5;
    c.skillPoints += 1;
    const earnedTalent = c.level % 5 === 0;
    G.ui?.event?.({ category: 'experience.levelUp', text: `Reached level ${c.level}.`, color: '#ffe078', meta: { important: true, data: { level: c.level } } });
    G.ui?.event?.({ category: 'experience.skillPoints', text: 'Gained 1 skill point.', meta: { data: { amount: 1 } } });
    if (earnedTalent) {
      c.talentPoints = (c.talentPoints || 0) + 1;
    }
    this.recompute();
    this.hp = this.maxHp; this.mana = this.maxMana;
    this.levelUpFx();
    if (G.ui) {
      if (G.ui.hud) G.ui.hud.levelUp(c.level, levelUpFanfare());
      if (earnedTalent) G.ui.log('You earned an <b>Aptitude Point</b>! Open Aptitude (T) to spend it.', '#ffd860');
      G.ui.refresh();
    }
    keepLevel(c);
    if (G.game?.autosave) G.game.autosave();
  }
  /** Grimdark level-up: a dark sigil bursting into flames, a column of blood-red hellfire, rainbow lightning forking
   *  into the sky, smoke and a blood fountain, a shove. */
  levelUpFx() {
    const { x, y } = this;
    G.hitStop = Math.max(G.hitStop, 0.08);
    camera.shake(7);
    sfx('thunder', 1, 1, { category: 'questAchievement', source: 'Player.levelUpFx', sourceActive: false });
    const sig = addEffect(new Sigil(x, y, 2.6, 3.4, '#8a0a06', '#3a0000'), 'ground');
    addEffect(new SigilFlames(sig), 'ground');
    addEffect(new Column(x, y, '#7a0804', 1.6, 60, 520));
    addEffect(new Column(x, y, '#2a0000', 1.8, 90, 380));
    addEffect(new SkyBolts(x, y));
    addEffect(new Ring(x, y, 0.2, 6, 1.4, '#5a0404', 9, { fill: true }));
    smoke(x, y, 10, '#120606', 14, 14);
    sparkle(x, y, 30, '#a01008', 24, 0.9);
    burst(x, y, 30, 'blood', 36, 5, { up: 2.2 });
    for (let i = 0; i < 10; i++) bloodSpray(x, y, 30, (i * TAU) / 10, 6, '#5a0604', 1.8);
    // the blast throws nearby monsters back
    for (const m of this.world ? this.world.creatures : []) {
      if (m.team !== 'enemy' || m.dead || m.rank === 'boss') continue;
      const d = dist(x, y, m.x, m.y);
      if (d > 4 || d < 0.01) continue;
      const k = 14 * (1 - d / 4) + 4;
      m.kbx += ((m.x - x) / d) * k; m.kby += ((m.y - y) / d) * k;
    }
  }
  // ------------------------------------------------------------------ items & potions
  /** Shared potion/orb effect: restores 35% of each maximum resource. */
  applyRejuvenation(rank = 1) {
    const hpBefore = this.hp, manaBefore = this.mana;
    const effects = potionEffects('rejuv', rank);
    this.heal(this.maxHp * effects.life);
    this.mana = Math.min(this.maxMana, this.mana + this.maxMana * effects.mana);
    return { hp: Math.round(this.hp - hpBefore), mana: Math.round(this.mana - manaBefore) };
  }

  /** Shared potion/orb effect: a 15-second haste and critical-hit blessing. */
  applyFury(rank = 1, source = 'potion') {
    // Crit is stored in quarter-percent units; 40 adds 10 percentage points before the 75% cap.
    const effects = potionEffects('fury', rank);
    const fromOrb = source === 'orb';
    this.addBuff({ id: 'fury', name: fromOrb ? orbName('fury', rank) : 'Elixir of Fury', description: fromOrb ? orbDescription('fury', rank) : potionDescription('fury', rank), iconItem: fromOrb ? { type: 'orb', kind: 'orb_fury', rank } : { type: 'potion', kind: 'fury', rank }, el: 'fire', stats: { as: 30, speed: 30, cdr: 30, crit: 40 }, t: effects.duration, max: effects.duration });
    burst(this.x, this.y, 20, 'fire', 20, 3);
  }

  pickup(g) {
    const c = this.char;
    switch (g.kind) {
      case 'gold':
        c.gold += g.amount; keepGold(g.amount); sfx('gold');
        if (G.world?.phobosExpedition?.stats) {
          const amount = Math.max(0, Math.floor(Number(g.amount) || 0));
          G.world.phobosExpedition.stats.goldCollected += amount;
          recordLegacyEvent('phobosExpeditionProgress', { stat: 'gold', amount });
        }
        G.ui?.event?.({ category: 'loot.gold', text: `Picked up ${fmtInt(g.amount)} gold.`, color: '#ffd34a', meta: { data: { amount: g.amount } } });
        floatText(this.x, this.y, 46, `+${fmtInt(g.amount)} gold`, '#ffd34a', 12);
        return true;
      case 'orb_hp': {
        const rank = g.rank || 1, effect = orbEffects(g.kind, rank);
        const healAmt = Math.round(this.maxHp * effect.life * (1 + (this.st.markOrbHeal || 0) / 100));
        this.heal(healAmt);
        floatText(this.x, this.y, 46, `+${fmtInt(healAmt)} life`, '#ff6a6a', 12);
        sfx('orb');
        recordLegacyEvent('orbCollected', { orbType: 'health', rank });
        return true;
      }
      case 'orb_mp': {
        const rank = g.rank || 1, effect = orbEffects(g.kind, rank);
        const manaAmt = Math.round(this.maxMana * effect.mana * (1 + (this.st.markOrbMana || 0) / 100));
        this.mana = Math.min(this.maxMana, this.mana + manaAmt);
        sfx('orb');
        floatText(this.x, this.y, 46, `+${fmtInt(manaAmt)} mana`, '#6a8aff', 11);
        recordLegacyEvent('orbCollected', { orbType: 'mana', rank });
        return true;
      }
      case 'orb_rejuv': {
        const rank = g.rank || 1, effect = orbEffects(g.kind, rank);
        const hpBefore = this.hp, mpBefore = this.mana;
        this.heal(this.maxHp * effect.life * (1 + (this.st.markOrbHeal || 0) / 100));
        this.mana = Math.min(this.maxMana, this.mana + this.maxMana * effect.mana * (1 + (this.st.markOrbMana || 0) / 100));
        const restored = { hp: Math.round(this.hp - hpBefore), mana: Math.round(this.mana - mpBefore) };
        sfx('orb');
        sparkle(this.x, this.y, 20, '#c040ff', 12, 0.4);
        if (restored.hp || restored.mana) floatText(this.x, this.y, 46, `+${fmtInt(restored.hp)} life · +${fmtInt(restored.mana)} mana`, '#c040ff', 12);
        recordLegacyEvent('orbCollected', { orbType: 'rejuvenation', rank });
        return true;
      }
      case 'orb_fury': {
        const rank = g.rank || 1;
        this.applyFury(rank, 'orb');
        sfx('orb');
        sparkle(this.x, this.y, 20, '#ffa020', 12, 0.4);
        floatText(this.x, this.y, 46, `Fury · ${orbEffects(g.kind, rank).duration}s`, '#ffa020', 13);
        recordLegacyEvent('orbCollected', { orbType: 'fury', rank });
        return true;
      }
      case 'key': { // Abyssal Keys are reserved for Phobos Expeditions.
        c.keys = (c.keys | 0) + 1; endgame().keysFound++; saveEndgame();
        sfx('levelup', 0.5); floatText(this.x, this.y, 56, `ABYSSAL KEY ${c.keys}`, '#20e0ff', 15, { life: 2 });
        if (G.ui) { G.ui.log(`An <b style="color:#20e0ff">Abyssal Key</b>: ${c.keys} held. Commit 1–5 at the Portal to the Depths for a Phobos Expedition.`, '#a0f0ff', { category: 'loot.reward', important: true }); G.ui.refresh(); }
        return true;
      }
      case 'potion':
        if ((c.potions[g.item.kind] || 0) >= potionCapacity(c, g.item.kind)) { if (g.t > 0.6 && !g.warned) { g.warned = true; floatText(this.x, this.y, 50, 'Potion belt full', '#ccc', 11); G.ui?.event?.({ category: 'loot.inventoryFull', text: 'Potion belt full.', color: '#ff7777', meta: { important: true } }); } return false; }
        changePotionCount(c, g.item.kind, 1, g.item.rank || 1); sfx('pickup');
        if (G.world?.phobosExpedition?.stats) G.world.phobosExpedition.stats.otherRewardsCollected++;
        G.ui?.event?.({ category: 'loot.consumable', text: `Picked up ${g.item.name || g.item.kind}.` });
        G.ui && G.ui.refresh();
        return true;
      case 'item': {
        const slot = G.settings.autoEquip !== false ? emptyEquipSlot(c, g.item) : null;
        if (slot) {
          noteFind(g.item);
          c.equip[slot] = g.item;
          this.recompute();
          if (G.game) G.game.autosave();
        } else if (!addToBag(c, g.item)) {
          if (!g.warned) { g.warned = true; const reason = g.item.type === 'gem' ? 'Gem Bag full' : 'Inventory full'; floatText(this.x, this.y, 50, reason, '#ff8080', 12); G.ui?.event?.({ category: 'loot.inventoryFull', text: `${reason}.`, color: '#ff7777', meta: { important: true } }); sfx('error'); }
          return false;
        }
        if (G.world?.phobosExpedition?.stats) {
          const stats = G.world.phobosExpedition.stats;
          if (g.item?.type === 'gear') { stats.equipmentCollected++; recordLegacyEvent('phobosExpeditionProgress', { stat: 'equipment' }); }
          else if (g.item?.type === 'gem') { stats.gemsCollected++; recordLegacyEvent('phobosExpeditionProgress', { stat: 'gems' }); }
          else if (g.item?.type === 'sigil') { stats.sigilStonesCollected++; recordLegacyEvent('phobosExpeditionProgress', { stat: 'sigils' }); }
          else stats.otherRewardsCollected++;
        }
        keepItem(g.item);
        if (g.item.type === 'gear') {
          const tier=equipmentTierOf(g.item);
          recordLegacyEvent('tierAcquire',{tier});
          if (slot) { recordLegacyEvent('tierEquip',{tier}); recordLegacyEquipmentState(c); }
        }
        sfx('pickup');
        if (G.ui) { G.ui.log(`${slot ? 'Equipped' : 'Picked up'} <span style="color:${g.color}">${g.label}</span>`, g.color, { category: g.item.type === 'gem' ? 'loot.gem' : 'loot.equipment', important: g.item.type === 'gear' && equipmentTierOf(g.item) >= 4, data: { rarity: equipmentTierOf(g.item), equipmentTier: equipmentTierOf(g.item) } }); G.ui.refresh(); }
        return true;
      }
    }
    return false;
  }

  usePotion(kind) {
    const c = this.char;
    if (this.dead || this.potionCd > 0) return;
    if (!heresyAllows('potion', c)) { floatText(this.x, this.y, 50, 'The Heresy forbids it', '#ff8060', 11); sfx('error'); return; } // Dry Throat
    if (!c.potions[kind]) { floatText(this.x, this.y, 50, 'No potions', '#ccc', 11); sfx('error'); return; }
    const rank = consumePotion(c, kind);
    if (!rank) return;
    recordLegacyEvent('potionUse',{potionId:kind, rank});
    keepPotion();
    this.potionCd = 0.9;
    sfx('potion', 1, 1, { category: 'playerBuff', source: 'Player potion use', sourceActive: false });
    switch (kind) {
      case 'hp': { const effect = potionEffects('hp', rank); const t = effect.duration * (1 + (this.st.markPotionDuration || 0) / 100); this.potionRegen.push({ id: ++this.potionRegenSequence, kind: 'hp', hp: this.maxHp * effect.life / t, mp: 0, t, max: t }); break; }
      case 'mp': { const effect = potionEffects('mp', rank); const t = effect.duration * (1 + (this.st.markPotionDuration || 0) / 100); this.potionRegen.push({ id: ++this.potionRegenSequence, kind: 'mp', hp: 0, mp: this.maxMana * effect.mana / t, t, max: t }); break; }
      case 'rejuv': this.applyRejuvenation(rank); break;
      case 'fury': this.applyFury(rank); break;
    }
    const col = { hp: '#ff3030', mp: '#4060ff', rejuv: '#c040ff', fury: '#ffa020' }[kind];
    sparkle(this.x, this.y, 20, col, 12, 0.4);
    G.ui && G.ui.refresh();
  }

  // ------------------------------------------------------------------ skills
  /** Casting an offensive spell roots the hero for its use time; buffs, summons, totems and turrets don't. */
  get rooted() { return this.castLock > 0 && !this.castFree; }

  /** Settings > Auto-cast summons: re-raise any summon on the skill bar the moment one of its pets is missing. */
  autoSummon(dt) {
    if (G.settings.autoSummon === false || G.cine || !this.world || this.world.kind === 'town' || this.dead) return;
    if ((this.autoSumT = (this.autoSumT || 0) - dt) > 0) return;
    this.autoSumT = 0.2;
    if (this.channel) return;
    const w = this.world, mine = w.creatures.filter((c) => c.summon && !c.shrinePhoenixCompanion && c.owner === this && !c.dead);
    let foe;
    for (const id of new Set(this.char.bar || [])) {
      const baseSk = id && SKILLS[id];
      if (!baseSk || baseSk.kind !== 'summon' || this.canUse(baseSk)) continue;
      const sk = applySkillMorph(baseSk, skillMorphFor(this, baseSk));
      const m = sk.m, L = this.skillLevel(baseSk), grow = m.grow ? Math.floor((L - 1) / 5) : 0, n = (m.n || 1) + grow;
      const cap = (m.max || (m.dur ? 99 : (m.n || 1))) + grow + this.summonCapacityBonus(sk); // the same cap createSummon enforces
      if (mine.filter((c) => c.skillId === sk.id).length >= cap || mine.length + n > 40) continue;
      let tx = this.x + Math.cos(this.facing) * 1.2, ty = this.y + Math.sin(this.facing) * 1.2;
      if (m.sum === 'revive') {
        const c = w.corpses.find((c) => !c.used && dist(c.x, c.y, this.x, this.y) < 5);
        if (!c) continue;
        tx = c.x; ty = c.y;
      } else if (m.dur) { // timed summons wait for a fight
        if (foe === undefined) foe = w.nearestHostile(this.team, this.x, this.y, 10) || null;
        if (!foe) continue;
      }
      // raised at once, between the hero's own casts: keep whatever attack he is in the middle of
      const lock = this.castLock, free = this.castFree, aim = this.aim;
      this.castLock = 0;
      const ok = this.tryUseSkill(baseSk, tx, ty);
      if (lock > 0) { this.castLock = lock; this.castFree = free; this.aim = aim; }
      if (ok) return;
    }
  }

  canUse(skOrId) {
    const sk = typeof skOrId === 'string' ? SKILLS[skOrId] : skOrId;
    if (!sk) return 'unlearned';
    const L = this.skillLevel(sk);
    if (!L) return 'unlearned';
    if ((this.cooldowns[sk.id] || 0) > 0) return 'cooldown';
    const heresyCost = heresyAbilityCostMul(this.char, this.world);
    if (sk.classId === 'barbarian' && ((sk.kind === 'whirl' && this.rage < whirlwindRageCost(L) * heresyCost) || this.rage < rageCost(sk, L) * heresyCost)) return 'rage';
    if (this.mana < Math.max(1, Math.round(manaCost(sk, L) * heresyCost * (1 - Math.min(80, this.st.markManaCost || 0) / 100) * 10) / 10)) return 'mana';
    return null;
  }

  tryUseSkill(skOrId, tx, ty, target = null) {
    const started = profileStart();
    try { return this._tryUseSkill(skOrId, tx, ty, target); }
    finally { profileRecord('playerSkillAttempt', profileEnd(started)); }
  }

  _tryUseSkill(skOrId, tx, ty, target = null) {
    const sk = typeof skOrId === 'string' ? SKILLS[skOrId] : skOrId;
    if (this.dead || !sk) return false;
    if (sk.kind === 'dash' && (!Number.isFinite(tx) || !Number.isFinite(ty) || dist(this.x, this.y, tx, ty) <= 0.05)) return false;
    const L = this.skillLevel(sk);
    const heresyCostMul = heresyAbilityCostMul(this.char, this.world);
    if (sk.classId === 'barbarian' && ((sk.kind === 'whirl' && this.rage < whirlwindRageCost(L) * heresyCostMul) || this.rage < rageCost(sk, L) * heresyCostMul)) {
      if ((this.noRageT || 0) <= 0) { floatText(this.x, this.y, 60, 'Need Rage', '#ff9933', 12); this.noRageT = 0.8; }
      return false;
    }
    if (this.world.kind === 'town') {
      if ((this.noManaT || 0) <= 0) { floatText(this.x, this.y, 60, 'You cannot fight in town', '#c0b090', 12); this.noManaT = 1; }
      return false;
    }
    if (this.castLock > 0) { this.queued = { sk, tx, ty, target }; return false; }
    if (this.channel) {
      if (!(this.channel instanceof BeamCh)) return false;
      this.channel = null; // re-casting cancels a channelled beam
    }
    if ((this.cooldowns[sk.id] || 0) > 0) return false;
    const aug = this.augFor(sk), quick = aug && aug.haste ? 1 - Math.min(0.6, 0.25 * aug.haste) : 1;
    const cost = Math.max(1, Math.round(manaCost(sk, L) * heresyCostMul * (1 - Math.min(80, this.st.markManaCost || 0) / 100) * quick * 10) / 10);
    if (this.mana < cost) {
      if ((this.noManaT || 0) <= 0) { floatText(this.x, this.y, 60, 'Not enough mana', '#6a8aff', 12); sfx('error'); this.noManaT = 0.8; }
      return false;
    }
    // melee needs to be in range of a clicked monster
    if (sk.kind === 'melee' && target && !target.dead) {
      const reach = skillRange(sk) + target.r;
      if (dist(this.x, this.y, target.x, target.y) > reach + 0.2) {
        this.attackTarget = { sk, target };
        this.moveTarget = null; this.path = null;
        return false;
      }
      tx = target.x; ty = target.y;
    }
    this.mana -= cost;
    if (this.st.legendary.surge && chance(1 - Math.pow(0.85, this.st.legendary.surge))) { this.mana += cost; sparkle(this.x, this.y, 30, '#c060ff', 6, 0.3); }
    if (this.st.procs.length) relicProc(this, 'cast', target && !target.dead ? target : null, 0);
    const spd = sk.attack ? this.st.atkSpeed : this.st.castSpeed;
    this.castLock = useTime(sk) / (1 + spd / 100);
    this.castFree = FREE_CAST.has(sk.kind); // Diablo style: buffs, summons, totems and turrets don't root the hero
    const morph = skillMorphFor(this, sk);
    const effectiveCooldown = effectiveSkillCooldown(this, sk, morph, quick);
    this.cooldowns[sk.id] = effectiveCooldown;
    this.aim = [tx, ty];
    this.lastEl = (morph && morph.el) || sk.el;
    if (sk.id === 'barbarian.0.0') this.bashCastSerial++;
    const ok = castSkill(this, sk, L, tx, ty, { stunCooldown: effectiveCooldown });
    if (ok === false) { this.mana += cost; this.cooldowns[sk.id] = 0; return false; }
    if (rageCost(sk, L)) { this.rage -= rageCost(sk, L) * heresyCostMul; this.char.rage = this.rage; }
    if (this.world && this.world.dungeonAffixes?.includes('curse_of_slowness')) this.affixSlowUntil = (this.world.time || 0) + DUNGEON_AFFIX_CONFIG.playerCurses.slowDuration;
    // Attacks build Rage; no passive regeneration. Hits award most of the resource.
    if (this.classId === 'barbarian' && sk.attack) this.gainRage(sk.id === 'barbarian.0.0' ? 3 : sk.kind === 'whirl' ? 0 : 0.7);
    castArtFx(this, sk, tx, ty);
    if (this.classId === 'bard') bardCompose(this, sk, L); // write the note into the measure (may play a Cadence)
    if (this.classId === ASTRONOMER) astroAfterCast(this, sk, L, tx, ty); // chart the star the spell lands on
    sigCast(this, sk, L, tx, ty); // the class signature (game/signature.js) charges
    // casting trains the skill a little (kills with it train it more: combat.kill); skills that deal no damage train on casts alone
    const dl = depthLevel(this.world.depth || 1);
    this.gainMastery(sk.id, 4 * Math.pow(dl, 1.5) * (augmentable(sk) ? 0.15 : 1.2));
    const echo = (this.st.echoChance || 0) / 100 + (aug && aug.echo ? Math.min(0.6, 0.2 * aug.echo) : 0);
    const echoCompatible = isEchoCompatible(sk);
    if (echo && !echoCompatible) recordDeveloperDiagnosticEvent('equipment-affix-activation-rejected', {
      affix: 'Echo', skillId: sk.id, capabilities: sk.capabilities?.tags || [],
      reason: sk.capabilities?.movement ? 'movement ability' : sk.capabilities?.summoning ? 'summoning ability' : 'primary buff ability',
    }, 'debug');
    if (echo && echoCompatible && chance(echo)) {
      const castWorld = this.world, castX = tx, castY = ty, castWorldEpoch = this._syncEchoWorldEpoch();
      recordDeveloperDiagnosticEvent('equipment-affix-echo-scheduled', { skillId: sk.id, worldId: castWorld?.id || null, chance: echo }, 'info');
      castWorld.addHazard(new Timer(0.2, () => {
        const currentEpoch = this._syncEchoWorldEpoch();
        if (this.dead || this.world !== castWorld || currentEpoch !== castWorldEpoch || castWorld.kind === 'town') {
          recordDeveloperDiagnosticEvent('equipment-affix-echo-cancelled', { skillId: sk.id, reason: this.dead ? 'caster dead' : this.world !== castWorld || currentEpoch !== castWorldEpoch ? 'world changed' : 'town state' }, 'debug');
          return;
        }
        castSkill(this, sk, L, castX, castY, { echo: true, stunCooldown: effectiveCooldown });
        floatText(this.x, this.y, 64, 'Echo!', '#ff80ff', 11);
      }));
    }
    this.moving = false;
    return true;
  }

  gainRage(amount) {
    if (this.classId !== 'barbarian' || amount <= 0) return;
    this.rage = Math.min(100, this.rage + amount);
    this.char.rage = this.rage;
  }

  onHit(tgt, dmg, el, o = {}) {
    sigHit(this, tgt, dmg, el, o);
    if (this.classId === 'rogue') rogueHit(this, tgt, dmg, el, o);
    else if (this.classId === 'ninja') ninjaHit(this, tgt, dmg, el, o);
    if (this.classId === 'barbarian' && !o.dot && o.sk?.startsWith('barbarian.')) {
      if (o.sk === 'barbarian.0.0') {
        // One large payout per landed Bash, not one payout for each lightning-fan bolt.
        if (this.bashRageClaim !== o.rageCast) {
          this.bashRageClaim = o.rageCast;
          this.gainRage(15);
        }
      } else this.gainRage(SKILLS[o.sk]?.kind === 'whirl' ? 0.35 : 2.5);
    }
    // Bash must not inherit the Paladin-like spiralling hammer from legendary procs.
    const hammerStacks = this.st.legendary.hammer || 0;
    if (hammerStacks && !(this.classId === 'barbarian' && o.sk === 'barbarian.0.0') && ++this.hitCounter % 6 === 0) {
      this.world.addHazard(new Orbit({ world: this.world, src: this, n: hammerStacks, radius: 1.6, dur: 2.5, spiral: true, fx: 'hammer', el: 'holy', dmg: [dmg * 0.5, dmg * 0.7], o: {}, speed: 5 }));
    }
    if (!o.proc && this.st.procs.length) relicProc(this, 'hit', tgt, dmg);
  }

  // ------------------------------------------------------------------ gear look
  /**
   * The hero image (gear art: the body armor's design and finish with the helm over the head; null = the class
   * has no gear art, and the old class sprite stands in). A single frame, drawn with the usual bob.
   */
  artFrame() {
    const eq = shownEquip(this.char), base = heroLook(this.classId, eq.body, eq.head); // the vanity looks over the real gear
    if (!base) return null;
    // the weapon and off-hand in his fists (src/gfx/heldart.js), unless the settings turn held gear off
    const held = G.settings.heldGear !== false ? heldHero(base, this.classId, eq) : null, img = held ? held.img : base;
    this.heldArt = { held, base };
    const f = heroFrame(this.classId, this.spriteH);
    return { img, frame: 0, cw: img.width, ch: img.height, ax: f.ax, ay: f.ay, k: f.k };
  }

  /** The body armor's effect and its colour (null below Rare, and for most Rares). */
  gearFx() {
    const b = shownEquip(this.char).body, fx = b && gearFxOf(b);
    return fx ? { fx, col: fxColor(fx, finishOf(b), equipmentTierOf(b)) } : null;
  }
  /** Called by Creature.drawArt around the hero image: 'back' before it, 'front' after. */
  drawArtLayer(ctx, layer, art) {
    const g = this.gearFx();
    if (g) drawGearFx(ctx, this, g.fx, g.col, layer, art);
    if (layer === 'front' && this.heldArt && G.settings.heldGear !== false) drawHeldLayer(ctx, this, this.heldArt.held, this.heldArt.base, art);
    if (layer === 'back' && this.classId === 'death_knight') bladeOnBack(ctx, this, art, this.heldArt?.base); // his flying sword at rest
    if (this.classId === 'ninja' && G.settings.heldGear !== false && !this.ghostDraw) ninjaGearLayer(ctx, this, layer, art);
  }

  // ------------------------------------------------------------------ death
  die(src, info = {}) {
    if (this.world?.phobosExpedition?.status === 'grace') { this.hp = Math.max(1, this.hp || 1); return; }
    const phoenixStacks = this.st.legendary.phoenix || 0;
    if (phoenixStacks && (this.phoenixCd <= 0 || this.phoenixCharges > 0)) {
      if (this.phoenixCharges > 0) this.phoenixCharges--;
      else this.phoenixCharges = Math.max(0, phoenixStacks - 1);
      this.phoenixCd = this.phoenixCharges > 0 ? 0 : 90;
      this.hp = this.maxHp * 0.5;
      addEffect(new Column(this.x, this.y, '#ff8020', 1, 50, 300));
      burst(this.x, this.y, 20, 'fire', 40, 5);
      floatText(this.x, this.y, 70, 'PHOENIX!', '#ffa020', 20, { life: 1.5 });
      sfx('roar', 1, 1, { category: 'playerBuff', source: 'Phoenix passive', sourceActive: false });
      return;
    }
    const cdCheat = this.st && this.st.cheatDeath;
    if (cdCheat && !(this.talentCheatCd > 0)) {
      this.talentCheatCd = cdCheat.cd || 120;
      this.hp = Math.max(1, Math.round(this.maxHp * (cdCheat.healPct || 0.45)));
      this.invuln = Math.max(this.invuln || 0, 1.5);
      const cEl = cdCheat.el || 'holy', E = elem(cEl);
      addEffect(new Column(this.x, this.y, E.glow, 0.9, 46, 280));
      burst(this.x, this.y, 20, cEl, 36, 4.5);
      floatText(this.x, this.y, 70, cdCheat.name || 'SECOND CHANCE!', E.glow, 18, { life: 1.5 });
      sfx('roar', 1, 1, { category: 'playerBuff', source: 'Cheat death passive', sourceActive: false });
      return;
    }
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    this.channel = null;
    G.ui?.event?.({ category: 'combat.playerDeath', text: 'You have fallen.', color: '#ff5a5a', meta: { important: true } });
    sfx('die', 1, 1, { category: 'playerDamage', source: 'Player death', sourceActive: false });
    if (G.game) G.game.onPlayerDeath(src, info);
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    if (!performanceProfilerEnabled()) return this._update(dt, null);
    const updateStarted = profileStart(), timing = { explicitMs: 0 };
    try { return this._update(dt, timing); }
    finally {
      const wallMs = profileEnd(updateStarted);
      profileRecord('playerUpdateWall', wallMs);
      profileRecord('playerUpdateUnattributed', Math.max(0, wallMs - timing.explicitMs));
    }
  }

  _update(dt, timing) {
    this._syncEchoWorldEpoch();
    const c = this.char, st = this.st;
    const recoveryStarted = profileStart();
    if (!this.dead && this.world?.map?.recoverEmbedded?.(this)) {
      if (this.channel?.movementAbility === true) {
        const movement = this.channel;
        if (movement instanceof Dash) movement.finish('position-recovery', false);
        else { this.channel = null; this.z = 0; this.leaping = false; this.lunge = 0; }
      }
      clearInterruptedMovement(this, { releaseMovementChannel: true });
    }
    const recoveryMs = profileEnd(recoveryStarted); profileRecord('playerRecovery', recoveryMs); if (timing) timing.explicitMs += recoveryMs;
    const timersStarted = profileStart();
    this.animT += dt;
    const gfx = this.gearFx();
    if (gfx) updateGearFx(this, gfx.fx, gfx.col, dt);
    if (this.invuln > 0) this.invuln -= dt;
    if (this.noManaT > 0) this.noManaT -= dt;
    if (this.phoenixCd > 0) this.phoenixCd -= dt;
    if (this.talentCheatCd > 0) this.talentCheatCd -= dt;
    if (this.morphHealCd > 0) this.morphHealCd -= dt;
    if (this.affixArmorShredT > 0) this.affixArmorShredT -= dt;
    if (this.affixSunderT > 0) this.affixSunderT -= dt;
    if (this.affixHealPenaltyT > 0) this.affixHealPenaltyT -= dt;
    if (this.affixDamageDownT > 0) this.affixDamageDownT -= dt;
    if (this.affixNecroticT > 0 && (this.affixNecroticT -= dt) <= 0 && this.affixNecroticBaseMaxHp) {
      this.recompute(); this.affixNecroticBaseMaxHp = 0; this.hp = Math.min(this.hp, this.maxHp);
    }
    if (this.affixVulnerabilityT > 0 && (this.affixVulnerabilityT -= dt) <= 0) this.affixVulnerabilityStacks = 0;
    if (this.affixCritVulnerableT > 0) this.affixCritVulnerableT -= dt;
    if (this.affixRemainsT > 0) this.affixRemainsT -= dt;
    if (this.affixSlowUntil && this.affixSlowUntil <= (this.world?.time || 0)) this.affixSlowUntil = 0;
    if (this.affixWoundT > 0 && (this.affixWoundT -= dt) <= 0 && this.affixWoundBaseMaxHp) {
      this.recompute();
      this.affixWoundBaseMaxHp = 0;
      this.hp = Math.min(this.hp, this.maxHp);
    }
    if (this.noRageT > 0) this.noRageT -= dt;
    const timersMs = profileEnd(timersStarted); profileRecord('playerTimersGearAffixes', timersMs); if (timing) timing.explicitMs += timersMs;
    const passivesStarted = profileStart();
    if (this.classId === 'bard' && this.world) bardUpdate(this, dt);
    if (this.classId === ASTRONOMER && this.world) astroUpdate(this, dt);
    if (this.classId === 'rogue' && this.world) rogueUpdate(this, dt);
    else if (this.classId === 'ninja' && this.world) ninjaUpdate(this, dt);
    if (this.world) sigUpdate(this, dt);
    const passivesMs = profileEnd(passivesStarted); profileRecord('playerClassPassives', passivesMs); if (timing) timing.explicitMs += passivesMs;
    const statusStarted = profileStart();
    const canAct = this.tickStatus(dt, (k, amount, src) => {
      hit(src, this, amount, k === 'burn' ? 'fire' : k === 'poison' ? 'poison' : 'blood', { dot: true });
    });
    if (this.world?.phobosExpedition?.status === 'grace') {
      this.moveVec = [0, 0]; this.moveTarget = null; this.path = null; this.attackTarget = null; this.interact = null; this.moving = false;
      if (this.channel?.movementAbility === true) { const channel = this.channel; if (channel instanceof Dash) channel.finish('phobos-expired', false); else { this.channel = null; this.z = 0; this.leaping = false; this.lunge = 0; } }
    }
    const statusMs = profileEnd(statusStarted); profileRecord('playerStatus', statusMs); if (timing) timing.explicitMs += statusMs;
    if (this.dead) return;
    // a dash, leap or beam whose effect was swept away under him (a level section changing round him: game/caverns.js,
    // dunes.js, tower.js) would hold him channelling for good, unable to move or fight: let it go
    if (this.channel && this.world && !this.world.hazards.includes(this.channel)) {
      const interrupted = this.channel;
      if (interrupted instanceof Dash) interrupted.finish('effect-removed', false);
      else {
        if (interrupted instanceof Leap) { this.z = 0; this.leaping = false; }
        this.channel = null;
      }
      if (interrupted?.movementAbility === true) clearInterruptedMovement(this, { releaseMovementChannel: true });
    }
    const resourcesStarted = profileStart();
    // regen: natural baseline HP regen only recovers in town; outside town only gear/buff regen applies
    const inTown = this.world && this.world.kind === 'town';
    const healingMul = (this.world && this.world.dungeonAffixes?.includes('healing_suppression') ? 0.7 : this.world && this.world.dungeonAffixes?.includes('cursed_fortune') ? 0.75 : 1) * heresyHero(c).healingMul;
    const effectiveRegen = (heresyAllows('regen', c) ? ((inTown ? Math.max(st.naturalLifeRegen || 0, this.maxHp * 0.25) : 0) + (st.bonusLifeRegen || 0)) : 0) * healingMul;
    st.lifeRegen = (inTown ? ((st.naturalLifeRegen || 0) + (st.bonusLifeRegen || 0)) : (st.bonusLifeRegen || 0)) * healingMul;
    if (this.hp < this.maxHp && effectiveRegen > 0) this.hp = Math.min(this.maxHp, this.hp + effectiveRegen * dt);
    const manaRegenMul = this.world ? (this.world.dungeonAffixes?.includes('mana_drought') ? 0.5 : 1) * (this.world.dungeonAffixes?.includes('mana_surge') ? 2 : 1) : 1;
    if (this.mana < this.maxMana) this.mana = Math.min(this.maxMana, this.mana + st.manaRegen * manaRegenMul * dt);
    for (let i = this.potionRegen.length - 1; i >= 0; i--) {
      const r = this.potionRegen[i];
      const k = Math.min(dt, r.t);
      this.hp = Math.min(this.maxHp, this.hp + r.hp * k * healingMul);
      this.mana = Math.min(this.maxMana, this.mana + r.mp * k);
      r.t -= dt;
      if (r.t <= 0) this.potionRegen.splice(i, 1);
    }
    if (this.potionCd > 0) this.potionCd -= dt;
    // buffs
    let changed = false;
    for (let i = this.buffs.length - 1; i >= 0; i--) {
      const b = this.buffs[i];
      if (!Number.isFinite(b?.t) || b.t <= 0) { this.buffs.splice(i, 1); changed = true; continue; }
      if (b.t > MAX_TEMPORARY_BUFF_SECONDS) { b.t = MAX_TEMPORARY_BUFF_SECONDS; b.max = MAX_TEMPORARY_BUFF_SECONDS; changed = true; }
      else if (!Number.isFinite(b.max) || b.max <= 0 || b.max > MAX_TEMPORARY_BUFF_SECONDS) { b.max = Math.min(MAX_TEMPORARY_BUFF_SECONDS, Number.isFinite(b.max) && b.max > 0 ? b.max : b.t); changed = true; }
      b.t -= dt;
      if (b.selfDrain) {
        b.drainT = (b.drainT || 0) + dt;
        while (b.drainT >= 1) { b.drainT -= 1; this.hp = Math.max(1, this.hp - Math.max(1, this.maxHp * b.selfDrain)); }
      }
      if (b.pulse) {
        b.pulse.acc += dt;
        if (b.pulse.acc >= 1) {
          b.pulse.acc -= 1;
          const E = elem(b.el);
          addEffect(new Ring(this.x, this.y, 0.3, 2.6, 0.4, E.glow, 3));
          aoe(this.world, this, this.x, this.y, 2.6, rand(b.pulse.dmg[0], b.pulse.dmg[1]), b.el, { dot: false, slow: b.slowPulse });
        }
      }
      if (b.t <= 0) { this.buffs.splice(i, 1); changed = true; }
    }
    if (changed) this.recompute();
    this.scale = (this.buffs.some((b) => b.transform) ? 1.22 : 1) * (this.sigScale || 1); // sigScale: the Slime Lord's mass
    const resourcesMs = profileEnd(resourcesStarted); profileRecord('playerResourcesBuffs', resourcesMs); if (timing) timing.explicitMs += resourcesMs;
    const cooldownsStarted = profileStart();
    for (const k in this.cooldowns) if (this.cooldowns[k] > 0) this.cooldowns[k] -= dt;
    const summonStarted = profileStart();
    this.autoSummon(dt);
    profileRecord('playerAutoSummon', profileEnd(summonStarted));
    if (this.castLock > 0) {
      this.castLock -= dt;
      if (this.castLock <= 0 && this.queued) { const q = this.queued; this.queued = null; this.tryUseSkill(q.sk, q.tx, q.ty, q.target); }
    }
    // legendary passives
    if (st.legendary.orbit && !this.world.hazards.some((h) => h.legendaryOrbit && !h.dead)) {
      const d = this.skillDamage(SKILLS[`${this.classId}.0.0`], Math.max(1, this.char.skills[`${this.classId}.0.0`] || 1));
      const o = new Orbit({ world: this.world, src: this, n: 3 * st.legendary.orbit, radius: 1.5, dur: 1e9, fx: 'blade', el: 'arcane', dmg: d.map((v) => v * 0.4), o: {} });
      o.legendaryOrbit = true;
      this.world.addHazard(o);
    }
    if (st.legendary.inferno && this.moving) {
      this.infernoT -= dt;
      if (this.infernoT <= 0) {
        this.infernoT = 0.3;
        const d = this.skillDamage(SKILLS[`${this.classId}.0.0`], 1);
        this.world.addHazard(new Area({ world: this.world, src: this, x: this.x, y: this.y, r: 0.7, dur: 2, tick: 0.5, dmg: d.map((v) => v * 0.3 * st.legendary.inferno), el: 'fire', fx: 'fire' }));
      }
    }
    const cooldownsMs = profileEnd(cooldownsStarted); profileRecord('playerCooldownsLegendary', cooldownsMs); if (timing) timing.explicitMs += cooldownsMs;
    const actionMovementStarted = profileStart();
    try {
    if (!canAct) { this.moving = false; return; }
    if (this.channel) return;
    // movement: completely frozen during cutscenes
    if (G.cine) {
      this.moveVec = [0, 0];
      this.moveTarget = null;
      this.path = null;
      this.attackTarget = null;
      this.interact = null;
      this.moving = false;
      return;
    }
    this.moving = false;
    if (this.rooted) return;
    const [vx, vy] = this.moveVec;
    if (vx || vy) {
      this.moveTarget = null; this.path = null; this.attackTarget = null; this.interact = null;
      const sp = this.speed * this.speedMul();
      const moveStarted = profileStart();
      const moved = this.world.map.move(this, vx * sp * dt, vy * sp * dt, false);
      profileRecord('playerMoveCollision', profileEnd(moveStarted));
      this.moving = moved;
      this.face(Math.atan2(vy, vx));
      return;
    }
    if (this.attackTarget) {
      const { sk, target } = this.attackTarget;
      if (target.dead) { this.attackTarget = null; return; }
      if (dist(this.x, this.y, target.x, target.y) <= skillRange(sk) + target.r) {
        this.attackTarget = null;
        this.tryUseSkill(sk, target.x, target.y, target);
        return;
      }
      this.walkTo(target.x, target.y, dt);
      return;
    }
    if (this.interact) {
      const t = this.interact;
      // Interactions can be invalidated after selection (for example, an opened
      // chest or removed portal). Revalidate immediately before invoking them.
      if (!isUsableInteraction(t)) {
        if (t.type === 'chest' || t.chestType || t.completionChestId || t.rare != null || t.rich != null)
          recordDeveloperDiagnosticEvent('chest-interaction-invalidated', { chestId:t.id || t.endgameChestId || t.completionChestId || null,
            chestType:t.chestType || t.type || 'treasure', environment:this.world?.biome?.id || null, position:[t.x,t.y], opened:!!t.opened, hidden:!!t.hidden }, 'warning');
        this.interact = null; return;
      }
      if (dist(this.x, this.y, t.x, t.y) <= (t.reach || 1.4)) {
        this.interact = null; this.moveTarget = null; this.path = null;
        const town=G.world?.kind==='town';
        const npcId=town&&(t.npcId||t.vendor?.id||t.npc?.id||(t.isNpc||t.type==='npc'?t.id:null));
        if(npcId)recordLegacyEvent('townInteraction',{npcId:String(npcId),amount:1});
        t.use(); return;
      }
      const chestInteraction = t.type === 'chest' || t.chestType || t.completionChestId || t.rare != null || t.rich != null;
      if (chestInteraction) {
        const key = Math.floor(t.x) + ',' + Math.floor(t.y), map = this.world.map;
        const path = map.losWide(this.x, this.y, t.x, t.y) ? [[t.x, t.y]] : map.findPath(this.x, this.y, t.x, t.y, 9000, 0.34);
        if (!path) {
          const recovered = ensureAccessibleChest(this.world, t, { start:[this.x,this.y], maxRadius:8, step:0.4,
            bodyRadius:0.34, portalClearance:t.completionChestId ? 2.7 : 2.35, chestClearance:1.65 });
          recordDeveloperDiagnosticEvent(recovered.moved ? 'chest-interaction-recovered' : 'chest-interaction-unreachable', {
            chestId:t.id || t.endgameChestId || t.completionChestId || null, chestType:t.chestType || t.type || 'treasure',
            environment:this.world?.biome?.id || null, variant:this.world?.environmentVariant || null,
            seed:this.world?.environmentTrapSeed ?? this.world?.chestSeed ?? null, player:[this.x,this.y], chest:[t.x,t.y],
            recovered:!!recovered.moved, reason:recovered.reason || null,
          }, recovered.moved ? 'warning' : 'error');
          this.path = null; this.pathFor = null;
          if (!recovered.moved) this.interact = null;
          return;
        }
        this.path = path; this.pathFor = key;
      }
      this.walkTo(t.x, t.y, dt);
      return;
    }
    if (this.moveTarget) this.walkTo(this.moveTarget[0], this.moveTarget[1], dt);
    } finally { const actionMs = profileEnd(actionMovementStarted); profileRecord('playerActionMovement', actionMs); if (timing) timing.explicitMs += actionMs; }
  }

  setMoveTarget(x, y) {
    this.moveTarget = [x, y];
    this.path = null;
    this.pathFor = null;
  }

  walkTo(x, y, dt) {
    const started = profileStart();
    try { return this._walkTo(x, y, dt); }
    finally { profileRecord('playerWalkTo', profileEnd(started)); }
  }

  _walkTo(x, y, dt) {
    const m = this.world.map;
    const key = Math.floor(x) + ',' + Math.floor(y);
    const pathStarted = profileStart();
    if (!this.path || this.pathFor !== key) {
      this.pathFor = key;
      this.path = m.losWide(this.x, this.y, x, y) ? [[x, y]] : m.findPath(this.x, this.y, x, y, 2500) || [[x, y]];
    }
    profileRecord('playerPath', profileEnd(pathStarted));
    const node = this.path[0];
    if (!node) { this.moveTarget = null; return; }
    const sp = this.speed * this.speedMul();
    const moveStarted = profileStart();
    const rem = this.moveToward(node[0], node[1], dt, sp);
    profileRecord('playerMoveCollision', profileEnd(moveStarted));
    if (rem < 0.08 || (!this.moving && rem < 0.6)) {
      this.path.shift();
      if (!this.path.length) { this.moveTarget = null; this.path = null; }
    } else if (!this.moving) {
      this.stuckT = (this.stuckT || 0) + dt;
      if (this.stuckT > 0.4) { this.stuckT = 0; this.moveTarget = null; this.path = null; }
    }
  }
}

/** Put an item in the first free bag slot (gems & runes go into the dedicated Gem Bag and stack). */
export function addToBag(c, item) {
  if (c === G.char) noteFind(item); // the Codex (game/reliquary.js) records relics and Sigils as they come in
  if (item.type === 'gem') {
    if (!Array.isArray(c.gemBag)) c.gemBag = Array(30).fill(null);
    const same = c.gemBag.find((b) => b && b.type === 'gem' && b.gem === item.gem && b.tier === item.tier);
    if (same) { same.count = (same.count || 1) + (item.count || 1); return true; }
    const gi = c.gemBag.findIndex((b) => !b);
    if (gi < 0) return false;
    c.gemBag[gi] = item;
    return true;
  }
  const i = c.bag.findIndex((b) => !b);
  if (i < 0) return false;
  c.bag[i] = item;
  return true;
}

export { GEMS, TAU, angleTo, spawn };
