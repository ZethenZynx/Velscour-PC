// The "gift" Contact Velscour command grants level 100, the best gear of the hero's class (Mythic,
// +10, perfect rolls and an extra enchanted line, Eternal gems, max-power ring augments), every skill and mastery
// maxed, a full potion belt, a fortune in gold, and the way down opened to Velscour's campaign finale. It is a cheat: the hero is marked
// for good (c.cheated) for local rift result tracking.
import { G } from '../state.js';
import { sfx, levelUpFanfare } from '../core/audio.js';
import { CLASSES } from '../data/classes.js';
import { CLASS_SKILLS, MAX_SKILL_LEVEL } from '../data/skills.js';
import { EQUIPMENT_TIERS, AFFIX_BY_STAT, RING_SLOTS, TRINKET_SLOTS, MAX_GEM_TIER, rollItem, affixValue, augTarget, powerLevel, BASE_REQ_STAT, charEffectiveStat } from '../data/items.js';
import { ENCHANTER_STAT_VALUE_MULTIPLIER, equipmentProfile } from '../data/equipment-progression.js';
import { AUGMENTS, SCOPE_MUL, augPower } from '../data/rings.js';
import { FINAL_DEPTH, MAX_LEVEL } from '../data/depth.js';
import { MAX_MASTERY } from './augments.js';
import { addToBag } from './player.js';
import { setPotionCounts } from './potionpurchase.js';

const GIFT_LEVEL = MAX_LEVEL, GIFT_EQUIPMENT_TIER = 5;
const SLOT_LETTER = { weapon: 'W', offhand: 'O', head: 'H', shoulders: 'S', body: 'B', bracers: 'V', hands: 'G', belt: 'E', cloak: 'C', legs: 'L', feet: 'F', necklace: 'N', ring: 'R' };
const RING_AUGS = [['echo', 'haste'], ['storm', 'meteor'], ['detonate', 'smite'], ['colossus', 'blood']];
const PRIMARY_GEM = { str: 'amethyst', dex: 'emerald', int: 'opal', vit: 'ruby' };
const PERK_WISH = ['moveSpeed', 'bossDmg', 'manaSteal', 'xpPct', 'magicFind', 'goldFind', 'projSpeed', 'thorns'];

/** The core stat lines worth having for this class, best first. */
function coreWish(C) {
  const el = C.element === 'phys' ? 'physPct' : C.element + 'Pct';
  return ['skillsAll', 'dmgPct', el, 'critChance', 'critDmg', C.primary === 'int' ? 'castSpeed' : 'atkSpeed', C.primary, 'allAttr', 'lifePct',
    'resAll', 'reduce', 'cdr', 'lifeSteal', 'flatDmg', 'physPct', 'block', 'areaPct', 'life', 'armorPct', 'vit', 'manaRegen', 'lifeRegen'];
}

/** Best gift item within the same category budgets used by ordinary progression. */
export function bestItem(C, slot, base, ilvl, gems, classId = null) {
  const it = rollItem(ilvl, { slot, equipmentTier: GIFT_EQUIPMENT_TIER, base, classId });
  const letter = SLOT_LETTER[slot], profile = equipmentProfile(slot, GIFT_EQUIPMENT_TIER);
  const pl = powerLevel(ilvl, GIFT_EQUIPMENT_TIER);
  it.affixes = it.affixes.filter((a) => a.implicit);
  const take = (wish, n, perk) => {
    for (const s of wish) {
      const a = AFFIX_BY_STAT[s];
      if (!n) break;
      // Core stats use the same category-neutral pool as rollAffixes; perk
      // eligibility remains slot-specific through the existing slot letters.
      if (!a || (perk && !a.slots.includes(letter)) || !a.perk !== !perk || (a.minPl || 0) > pl || it.affixes.some((x) => x.s === s)) continue;
      it.affixes.push({ s, v: affixValue(a, ilvl, GIFT_EQUIPMENT_TIER, 1, perk ? 1 : profile.coreStatMultiplier), ...(perk ? { perk:true, regular:true } : { core:true }) });
      n--;
    }
  };
  take(coreWish(C), profile.coreStats, false);
  take(PERK_WISH, profile.regularAffixes, true);
  it.enchant = profile.enchanterStats ? [{ s:C.primary, v:affixValue(AFFIX_BY_STAT[C.primary], ilvl, GIFT_EQUIPMENT_TIER, 1, ENCHANTER_STAT_VALUE_MULTIPLIER), enchanter:true }] : [];
  it.upg = 10;
  it.sockets = it.maxSockets;
  it.gems = gems.slice(0, it.sockets).map((gem) => ({ gem, tier: MAX_GEM_TIER }));
  delete it.unid;
  return it;
}

function bestRing(C, i, ilvl, classId) {
  const it = bestItem(C, 'ring', null, ilvl, ['diamond', 'bloodstone'], classId);
  const pow = Math.round(augPower(powerLevel(ilvl, GIFT_EQUIPMENT_TIER)) * 0.55 * SCOPE_MUL.all * 1.1 * 100) / 100;
  it.aug = [{ id:RING_AUGS[i][0], all:true, pow }];
  it.rname = `${AUGMENTS[it.aug[0].id].word} ${it.baseName} of ${augTarget(it.aug[0])}`;
  return it;
}

/** Grant the whole gift to the hero playing now. */
export function grantDeathGift() {
  const c = G.char, p = G.player;
  if (!c || !p) return;
  const C = CLASSES[c.classId];
  c.cheated = true; // retained locally for gameplay and rift result messaging
  const ilvl = Math.max(c.level, GIFT_LEVEL); // items of the hero's own level are the best they can wear
  // level 100, its attribute points spent on required weapon/offhand stats, the class's attribute and vitality
  const prevLevel = c.level;
  const gained = Math.max(0, GIFT_LEVEL - c.level);
  c.level = Math.max(c.level, GIFT_LEVEL); c.xp = 0;
  c.talentPoints = (c.talentPoints || 0) + Math.max(0, Math.floor(c.level / 5) - Math.floor(prevLevel / 5));
  let pts = c.statPoints + gained * 5;
  const offBase = C.offhand || (C.primary === 'int' ? 'orb' : 'shield');
  const targetReq = 20 + (GIFT_LEVEL - 1) * 2;
  for (const stKey of [...new Set([BASE_REQ_STAT[C.weapon], BASE_REQ_STAT[offBase]].filter(Boolean))]) {
    const need = Math.max(0, targetReq - charEffectiveStat(c, stKey));
    const add = Math.min(pts, need);
    c.attrs[stKey] += add;
    pts -= add;
  }
  const main = C.primary === 'vit' ? pts : Math.round(pts * 0.6);
  c.attrs[C.primary] += main; c.attrs.vit += pts - main; c.statPoints = 0;
  p.applyGrants();
  // every skill of the class maxed and mastered
  for (const sk of CLASS_SKILLS[c.classId]) { c.skills[sk.id] = MAX_SKILL_LEVEL; c.mastery[sk.id] = [MAX_MASTERY, 0]; }
  c.skillPoints = 0;
  // the gear; what the hero wore goes to the bag (or the chest when the bag is full)
  const pg = PRIMARY_GEM[C.primary];
  const armorGems = ['ruby', 'diamond', pg, 'bloodstone'];
  const gear = {
    weapon: bestItem(C, 'weapon', C.weapon, ilvl, ['classgem', 'chainlink', 'bloodstone', pg], c.classId),
    offhand: c.classId === 'barbarian' && !C.offhand
      ? bestItem(C, 'weapon', 'axe', ilvl, ['classgem', 'bloodstone', 'jade', pg], c.classId) // a second axe
      : bestItem(C, 'offhand', offBase, ilvl, armorGems, c.classId),
  };
  for (const s of ['head','shoulders','body','bracers','hands','belt','cloak','legs','feet']) gear[s] = bestItem(C, s, null, ilvl, armorGems, c.classId);
  gear.necklace = bestItem(C, 'necklace', null, ilvl, ['diamond', 'bloodstone'], c.classId);
  RING_SLOTS.forEach((s, i) => { gear[s] = bestRing(C, i, ilvl, c.classId); });
  for (const [i, slot] of TRINKET_SLOTS.entries()) {
    const relic = rollItem(ilvl, { slot:'trinket', equipmentTier:GIFT_EQUIPMENT_TIER, classId:c.classId });
    relic.legendary = i === 0 ? 'crit' : 'phoenix';
    gear[slot] = relic;
  }
  for (const [s, it] of Object.entries(gear)) {
    const old = c.equip[s];
    if (old && !addToBag(c, old)) { const k = c.stash.findIndex((x) => !x); if (k >= 0) c.stash[k] = old; }
    c.equip[s] = it;
  }
  // the rest of the best: a full belt, a fortune, and the way to Velscour
  setPotionCounts(c, { hp: 30, mp: 30, rejuv: 30, fury: 30 });
  c.gold = Math.max(c.gold, 999999999);
  c.depth = FINAL_DEPTH;
  c.deepest = Math.max(c.deepest || 0, FINAL_DEPTH - 1);
  p.recompute();
  p.hp = p.maxHp; p.mana = p.maxMana;
  p.levelUpFx();
  sfx('levelup', 1);
  if (G.ui) {
    if (G.ui.hud) G.ui.hud.levelUp(c.level, levelUpFanfare());
    G.ui.log(`<b style="color:#ff3020">Velscour answers.</b> Level 100, his finest arms, and the road to Depth ${FINAL_DEPTH}. Come die properly.`, '#ffd860');
    G.ui.log('This hero took Velscour\'s gift: it will never be listed on the Honour Board.', '#ff9070');
    G.ui.refresh();
  }
}
