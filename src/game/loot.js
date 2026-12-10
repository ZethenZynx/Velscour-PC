// Drops on the ground: gold, recovery/blessing orbs, potions, gear and gems.
import { G } from '../state.js';
import { rand, chance, randi, TAU, pick, clamp, measureCtx, fmtInt } from '../core/util.js';
import { isoX, isoY, camera } from '../core/view.js';
import { sfx } from '../core/audio.js';
import { spawn, glowSprite, floatText, addLight, elem } from '../gfx/vfx.js';
import { replacementIcon } from '../core/replacementart.js';
import { pixelSprite, gemIcon, goldIcon, ringIcon, hasPixelSprite } from '../gfx/pixelart.js';
import { rollItem, rollGem, itemName, itemColor, goldPile, goldScale, MATERIALS, GEMS, potionItem, potionRankForDrop, EQUIPMENT_TIERS, EQUIPMENT_TIER_COLORS, equipmentTierOf, equipmentTierAtDepth, equipmentTierAtIlvl, equipmentTierUnlock, tierOf } from '../data/items.js';
import { potionIcon, orbIcon } from '../core/assets.js';
import { ORB_COLORS, ORB_DROP_PROFILE, orbDescription, orbName } from '../data/orbs.mjs';
import { artIcon } from '../core/classart.js';
import { gearIcon } from '../core/gearart.js';
import { heldIcon } from '../gfx/heldart.js';
import { AUGMENTS } from '../data/rings.js';
import { depthLevel } from '../data/depth.js';
import { sheetIcon } from '../gfx/notation.js';
import { automaticPickupEnabled, lootFilterAllows, lootLabelAllows } from './lootfilter.js';
import { rollSigil, SIGILS } from '../data/items.js';
import { equipmentArtworkRecord, requestEquipmentArtwork, resolveEquipmentArtworkId } from '../data/equipment-artwork.mjs';
import { maybeAccountRelic } from './reliquary.js';
import { heresyAllows } from './heresies.js';
import { keyChance } from './unbound.js';
import { CHEST_RARITIES } from '../data/treasurechests.js';
import { greedQuantity } from './greed.js';
import { lifetimeAlpha } from '../core/objectlifetimes.mjs';
import { canDropNaturalSigil, naturalSigilDropChance, recordNaturalSigilDrop } from './sigildrops.mjs';
import { findReachableInteractableSpot, findAccessibleChestPosition, chestPortalHitboxesSeparate } from '../core/interactable-hit.js';
import { recordEndgameLootAccounting } from './endgame-run.js';
import { recordLegacyEvent } from './legacy.mjs';

/** Highest equipment tier unlocked for ground drops at this depth. */
export function groundDropEquipmentTierCap(depth) { return equipmentTierAtDepth(Math.max(1, depth || 1)); }
export const groundDropRarityCap = groundDropEquipmentTierCap; // compatibility alias for external integrations

/** Progression depth for a ground reward. */
export function groundRewardDepth(world = G.world, fallbackDepth = 1) {
  return Math.max(1, Number(world?.phobosExpedition?.depth) || Number(world?.depth) || Number(fallbackDepth) || 1);
}

export function groundRewardSigilDepth(world = G.world, fallbackDepth = world?.depth || G.char?.depth || 1) {
  return groundRewardDepth(world, fallbackDepth);
}

/** Roll a Sigil using the owning world's effective progression depth. */
export function rollGroundSigil(world = G.world, fallbackDepth = world?.depth || G.char?.depth || 1, bonus = 0) {
  return rollSigil(groundRewardSigilDepth(world, fallbackDepth), bonus);
}

const ORB_COLOR = Object.freeze({ orb_hp: ORB_COLORS.health, orb_mp: ORB_COLORS.mana, orb_rejuv: ORB_COLORS.rejuvenation, orb_fury: ORB_COLORS.fury });
const EQUIPMENT_FALLBACK_SPRITE = Object.freeze({ weapon: 'sword', offhand: 'shield', head: 'helm', body: 'armor', hands: 'gloves', legs: 'legs', feet: 'boots' });
function categoryEquipmentIcon(item, size, material) {
  const key = `equipment-category-fallback|${item.slot}|${material}|${size}`;
  let canvas = iconCache.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), scale = size / 48;
  ctx.save(); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const dark = '#171216', shade = '#46352a';
  ctx.fillStyle = dark; ctx.strokeStyle = '#171014'; ctx.lineWidth = 3;
  ctx.beginPath();
  if (item.slot === 'shoulders') {
    ctx.moveTo(5, 14); ctx.lineTo(16, 9); ctx.lineTo(23, 16); ctx.lineTo(18, 30); ctx.lineTo(7, 28); ctx.closePath();
    ctx.moveTo(43, 14); ctx.lineTo(32, 9); ctx.lineTo(25, 16); ctx.lineTo(30, 30); ctx.lineTo(41, 28); ctx.closePath();
  } else if (item.slot === 'bracers') {
    ctx.roundRect(9, 11, 12, 27, 4); ctx.roundRect(27, 11, 12, 27, 4);
  } else if (item.slot === 'belt') {
    ctx.roundRect(5, 17, 38, 14, 4);
  } else if (item.slot === 'cloak') {
    ctx.moveTo(15, 8); ctx.lineTo(33, 8); ctx.lineTo(42, 37); ctx.lineTo(25, 32); ctx.lineTo(7, 37); ctx.closePath();
  } else if (item.slot === 'trinket') {
    ctx.moveTo(24, 7); ctx.lineTo(39, 17); ctx.lineTo(35, 36); ctx.lineTo(24, 42); ctx.lineTo(13, 36); ctx.lineTo(9, 17); ctx.closePath();
  } else {
    ctx.moveTo(11, 10); ctx.lineTo(37, 10); ctx.lineTo(41, 35); ctx.lineTo(24, 41); ctx.lineTo(7, 35); ctx.closePath();
  }
  ctx.fill(); ctx.stroke(); ctx.fillStyle = material; ctx.strokeStyle = shade; ctx.lineWidth = 1.5;
  if (item.slot === 'belt') {
    ctx.fillRect(20, 18, 8, 12); ctx.strokeRect(20, 18, 8, 12); ctx.fillStyle = '#bea466'; ctx.fillRect(22, 21, 4, 6);
  } else if (item.slot === 'cloak') {
    ctx.beginPath(); ctx.moveTo(17, 12); ctx.lineTo(31, 12); ctx.lineTo(35, 32); ctx.lineTo(25, 28); ctx.lineTo(13, 32); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (item.slot === 'trinket') {
    ctx.beginPath(); ctx.arc(24, 24, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#d8c18a'; ctx.beginPath(); ctx.arc(24, 24, 3, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(24, 13); ctx.lineTo(33, 20); ctx.lineTo(30, 31); ctx.lineTo(24, 35); ctx.lineTo(18, 31); ctx.lineTo(15, 20); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore(); iconCache.set(key, canvas); return canvas;
}
/** Roll an orb reward, with a 5% Rejuvenation and 2% Fury chance by default. */
export function rollOrbKind(rejuvenationChance = ORB_DROP_PROFILE.ordinaryMonster.rejuvenation, furyChance = ORB_DROP_PROFILE.ordinaryMonster.fury, healthChance = 0.5) {
  if (chance(furyChance)) return 'orb_fury';
  if (chance(rejuvenationChance)) return 'orb_rejuv';
  return chance(healthChance) ? 'orb_hp' : 'orb_mp';
}

/** Roll gear drops at the character's level and current depth's equipment-tier cap. Keep vendor rolls on rollItem. */
export function rollGroundItem(ilvl, opts = {}) {
  // Use the world that owns the reward, not an unrelated/stale global world.
  // Always use the owning world so queued rewards cannot inherit a stale depth.
  const { world = G.world, ...rollOpts } = opts;
  const level = G.char?.level;
  const depth = groundRewardDepth(world, world?.depth > 0 ? world.depth : G.char?.depth ?? 1);
  const progressionDepth = groundRewardDepth(world, depth);
  const depthCap = groundDropEquipmentTierCap(progressionDepth);
  const requestedCap = Number.isFinite(rollOpts.maxEquipmentTier) ? rollOpts.maxEquipmentTier : Number.isFinite(rollOpts.maxRarity) ? rollOpts.maxRarity : depthCap;
  let tierCap = Math.max(0, Math.min(depthCap, requestedCap));
  const tierFloor = Math.min(tierCap, Number.isFinite(rollOpts.minEquipmentTier) ? rollOpts.minEquipmentTier : Number.isFinite(rollOpts.minRarity) ? rollOpts.minRarity : 0);
  const itemIlvl = level == null ? ilvl : Math.min(ilvl, level);
  const explicitTierRequest = Number.isFinite(rollOpts.equipmentTier) || Number.isFinite(rollOpts.rarity) || Number.isFinite(rollOpts.maxEquipmentTier) || Number.isFinite(rollOpts.minEquipmentTier) || Number.isFinite(rollOpts.maxRarity) || Number.isFinite(rollOpts.minRarity);
  const infiniteRun = world?.kind === 'dungeon' && progressionDepth > 100 && (world.endgameRun?.timed || world.phobosExpedition) && !explicitTierRequest && !rollOpts.skipEndgameTierRebalance;
  let finalOpts = { ...rollOpts, maxEquipmentTier: tierCap, minEquipmentTier: tierFloor };
  if (infiniteRun) {
    // Infinite Endgame treats each of the 20 equipment tiers independently.
    // About 6–14% of eligible equipment rolls select the current tier, ramping
    // across its 25-depth bracket; all other rolls select only eligible lower
    // tiers with an exponentially receding proximity weight. This yields a
    // 10% mean current-tier share before loot quantity/MF modifiers.
    let eligibleCap = -1;
    for (let index = 0; index <= tierCap; index++) if (equipmentTierUnlock(index, itemIlvl) > 0) eligibleCap = index;
    if (eligibleCap >= 0) {
      if (world?.phobosExpedition) finalOpts = { ...finalOpts, ...phobosEquipmentTierRollOptions(world, eligibleCap) };
      else {
        const chanceCurrent = endgameCurrentTierChance(progressionDepth, eligibleCap);
        if (Math.random() < chanceCurrent) finalOpts = { ...finalOpts, equipmentTier:eligibleCap, maxEquipmentTier:eligibleCap };
        else {
          const proximityWeights = Array(EQUIPMENT_TIERS.length).fill(0);
          for (let index = 0; index < eligibleCap; index++) proximityWeights[index] = Math.pow(0.62, eligibleCap - index - 1);
          finalOpts = { ...finalOpts, maxEquipmentTier:eligibleCap - 1, minEquipmentTier:0, tierWeights:proximityWeights };
        }
      }
    }
  }
  return rollItem(itemIlvl, finalOpts);
}

/** Phobos uses its captured character depth, with the same weighted current/lower-tier rules as Endgame. */
export function phobosEquipmentTierRollOptions(world, currentTier, random = Math.random) {
  if (!world?.phobosExpedition) return null;
  const tier = Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, Math.floor(Number(currentTier) || 0)));
  if (random() < endgameCurrentTierChance(groundRewardDepth(world), tier)) return { equipmentTier:tier, maxEquipmentTier:tier };
  const tierWeights = Array(EQUIPMENT_TIERS.length).fill(0);
  for (let index = 0; index < tier; index++) tierWeights[index] = endgameLowerTierWeight(tier, index);
  return { maxEquipmentTier:tier - 1, minEquipmentTier:0, tierWeights };
}

export function endgameCurrentTierChance(depth, currentTier = equipmentTierAtDepth(depth)) {
  const tier = Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, Math.floor(Number(currentTier) || 0)));
  const start = EQUIPMENT_TIERS[tier].minDepth, next = EQUIPMENT_TIERS[tier + 1]?.minDepth || start + 25;
  const progress = Math.max(0, Math.min(1, (Number(depth) - start) / Math.max(1, next - start)));
  return 0.06 + progress * 0.08;
}

export function endgameLowerTierWeight(currentTier, lowerTier) {
  return lowerTier >= currentTier ? 0 : Math.pow(0.62, currentTier - lowerTier - 1);
}

/** Roll ground gems at a tier available to the character's current level. */
export function rollGroundGem(ilvl, world = G.world) {
  const level = G.char?.level;
  const progressionLevel = world?.phobosExpedition
    ? Math.max(Number(ilvl) || 1, depthLevel(groundRewardDepth(world)))
    : ilvl;
  return rollGem(level == null ? progressionLevel : Math.min(progressionLevel, level), G.player?.st?.markGemTier || 0);
}

// Breakable dungeon clutter can pay out only small, non-equipment rewards. Keep the gem
// chance below every other reward; orb chances match the established rare-orb rates.
export const CLUTTER_DROP_CHANCES = Object.freeze({
  gold: 0.10,
  orbHp: ORB_DROP_PROFILE.clutter.health,
  orbMp: ORB_DROP_PROFILE.clutter.mana,
  orbRejuv: ORB_DROP_PROFILE.clutter.rejuvenation,
  orbFury: ORB_DROP_PROFILE.clutter.fury,
  gem: 0.01,
});

/** Roll the small reward table for a broken dungeon prop. At most one orb can drop. */
export function dropClutterLoot(world, x, y) {
  const p = G.player;
  if (world?.kind !== 'dungeon' || !p || typeof world.addLoot !== 'function') return [];

  const level = depthLevel(groundRewardDepth(world, G.char?.depth || 1));
  const st = p.st || {};
  const dropped = [];
  const add = (kind, data = {}) => {
    const item = new GroundItem(x + rand(-0.2, 0.2), y + rand(-0.2, 0.2), kind, data);
    world.addLoot(item);
    dropped.push(item);
  };

  if (chance(CLUTTER_DROP_CHANCES.gold)) {
    add('gold', { amount: Math.max(1, Math.round(goldPile(level) * rand(0.6, 1.0) * ((1 + ((st.goldFind || 0) + (st.markGold || 0)) / 100) * (world.goldMul || 1) + ((world.greedGoldPct || 0) + (world.heresyGoldPct || 0)) / 100))) });
  }

  if (heresyAllows('orb', p.char || G.char, world)) {
    const roll = Math.random();
    if (roll < CLUTTER_DROP_CHANCES.orbHp) add('orb_hp');
    else if (roll < CLUTTER_DROP_CHANCES.orbHp + CLUTTER_DROP_CHANCES.orbMp) add('orb_mp');
    else if (roll < CLUTTER_DROP_CHANCES.orbHp + CLUTTER_DROP_CHANCES.orbMp + CLUTTER_DROP_CHANCES.orbRejuv) add('orb_rejuv');
    else if (roll < CLUTTER_DROP_CHANCES.orbHp + CLUTTER_DROP_CHANCES.orbMp + CLUTTER_DROP_CHANCES.orbRejuv + CLUTTER_DROP_CHANCES.orbFury) add('orb_fury');
  }

  if (chance(Math.min(1, CLUTTER_DROP_CHANCES.gem * (world.gemDropMul || 1)))) {
    const bonus = 1 + ((world.greedLootPct || 0) + (world.heresyLootPct || 0)) / 100;
    const count = Math.floor(bonus) + (chance(bonus % 1) ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const item = rollGroundGem(level, world);
      add('item', { item, fades: fadeOf(item) });
    }
  }

  return dropped;
}

const sigilCache = new Map();
/** A Sigil Stone's icon: a dark rune slab with its sigil's mark in the stone's colour, more ornate by rank. */
export function sigilIcon(rank, size = 48) {
  const key = rank + '|' + size;
  let c = sigilCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), S = SIGILS[rank] || SIGILS[0], s = size;
  x.translate(s / 2, s / 2);
  const w = s * 0.56, h = s * 0.72, r = s * 0.12;
  const g = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, '#5a5048'); g.addColorStop(1, '#1c1814');
  x.fillStyle = g; x.strokeStyle = '#0a0806'; x.lineWidth = Math.max(2, s / 20);
  x.beginPath(); x.moveTo(-w / 2 + r, -h / 2); x.arcTo(w / 2, -h / 2, w / 2, h / 2, r); x.arcTo(w / 2, h / 2, -w / 2, h / 2, r); x.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r); x.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r); x.closePath();
  x.fill(); x.stroke();
  // the mark: strokes seeded by the rank, so each stone has its own glyph
  x.shadowColor = S.color; x.shadowBlur = s * (0.12 + rank * 0.008);
  x.strokeStyle = S.color; x.lineWidth = Math.max(2, s / 16); x.lineCap = 'round';
  let q = rank * 7919 + 13;
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  x.beginPath(); x.moveTo(0, -h * 0.32); x.lineTo(0, h * 0.32);
  for (let i = 0; i < 2 + (rank % 3); i++) { const y0 = (rnd() - 0.5) * h * 0.55, dx = (rnd() < 0.5 ? -1 : 1) * w * 0.3; x.moveTo(0, y0); x.lineTo(dx, y0 + (rnd() - 0.5) * h * 0.3); }
  x.stroke();
  if (rank >= 10) { x.shadowBlur = 0; x.strokeStyle = 'rgba(255,230,160,.55)'; x.lineWidth = 1; x.strokeRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6); }
  sigilCache.set(key, c);
  return c;
}

// Seconds a monster's lesser drop waits on the ground (Orange, Light Blue, Yellow; a gem). A long fight drops hundreds that
// keys, what the hero dropped, chest and quest rewards don't fade. 0: never.
const FADE = [45, 60, 120];
export const fadeOf = (it) => (it.relic ? 0 : it.type === 'gem' ? (GEMS[it.gem].sigil ? 0 : 180) : it.type === 'gear' ? FADE[equipmentTierOf(it)] || 0 : 0);

export class GroundItem {
  constructor(x, y, kind, data = {}) {
    this.x = x; this.y = y; this.z = 0;
    this.kind = kind; // gold | orb_hp | orb_mp | orb_rejuv | orb_fury | item | potion
    Object.assign(this, data);
    const a = rand(TAU), s = rand(0.5, 1.6);
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s; this.vz = rand(90, 150);
    this.t = 0;
    this.r = 0.35;
  }
  get label() {
    if (this.kind === 'gold') return `${fmtInt(this.amount)} Gold`;
    if (this.kind === 'item') return itemName(this.item);
    if (this.kind === 'potion') return this.item.name;
    if (ORB_COLOR[this.kind]) return orbName(this.kind, this.rank || 1);
    if (this.kind === 'key') return 'Abyssal Key';
    return null;
  }
  get description() { return ORB_COLOR[this.kind] ? orbDescription(this.kind, this.rank || 1) : ''; }
  get color() {
    if (this.kind === 'gold') return '#ffd34a';
    if (this.kind === 'key') return KEY_COLOR;
    if (ORB_COLOR[this.kind]) return ORB_COLOR[this.kind];
    if (this.kind === 'item' || this.kind === 'potion') return itemColor(this.item);
    return '#fff';
  }
  update(dt, world) {
    if (this._lootRemoved) return false;
    const lootAllowed = lootFilterAllows(this);
    if (!lootAllowed && world.player?.lootTarget === this) {
      world.player.lootTarget = null;
      world.player.moveTarget = null;
      world.player.path = null;
    }
    if (Number.isFinite(this._lootExpiryAt) && world.time >= this._lootExpiryAt) return false;
    // Items outside the active pickup/movement area may be asleep for many frames.
    // Derive their age from world time when they wake so expiry stays exact.
    if (Number.isFinite(this._lootBornAt) && Number.isFinite(world.time)) this.t = Math.max(this.t || 0, world.time - this._lootBornAt);
    else this.t += dt;
    if (this._lootLandingArc) {
      const arc = this._lootLandingArc;
      arc.elapsed = Math.min(arc.duration, arc.elapsed + dt);
      const progress = arc.duration > 0 ? arc.elapsed / arc.duration : 1;
      this.z = Math.sin(Math.PI * progress) * arc.height;
      if (progress >= 1) {
        this.z = 0;
        this._lootLandingArc = null;
        if (this.kind === 'item' && this.item?.type === 'gear' && equipmentTierOf(this.item) >= 3) sfx('pickup');
      }
    } else if (this.z > 0 || this.vz > 0) {
      this.vz -= 420 * dt; this.z += this.vz * dt;
      const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      const canLand = world.cave
        ? world.map.circleFree(nx, ny, Math.min((this.r || 0.35) * 0.8, 0.42))
        : world.map.walkable(nx, ny);
      if (canLand) { this.x = nx; this.y = ny; }
      if (this.z <= 0) { this.z = 0; this.vz = this.vz < -60 ? -this.vz * 0.3 : 0; if (this.kind === 'item' && this.item.type === 'gear' && equipmentTierOf(this.item) >= 3) sfx('pickup'); }
    }
    const p = world.player;
    if (!p || p.dead) return true;
    let dx = p.x - this.x, dy = p.y - this.y, d2 = dx * dx + dy * dy;
    let magnetArrived = false;
    if (lootAllowed && this.endgameDungeonMagnet && !this._lootLandingArc) {
      const d = Math.sqrt(d2);
      if (d > 0.45) {
        // The completion pull is a one-time dungeon-wide attraction. It uses no
        // path search and ground items are nonblocking, so walls cannot strand loot.
        // Elapsed world time keeps movement smooth when the bounded update queue
        // visits a large loot pile less often than once per frame.
        const magnetDt = Number.isFinite(world.time) && Number.isFinite(this._endgameMagnetLastAt)
          ? Math.max(0, world.time - this._endgameMagnetLastAt) : Math.max(0, dt);
        this._endgameMagnetLastAt = Number.isFinite(world.time) ? world.time : this._endgameMagnetLastAt;
        const k = 1 - Math.exp(-2.4 * magnetDt);
        if (world.cave) world.map.move(this, dx * k, dy * k);
        else { this.x += dx * k; this.y += dy * k; }
        if (k > 0) recordEndgameLootAccounting(world, this, 'attracted');
      } else { this.endgameDungeonMagnet = false; magnetArrived = true; }
    }
    // Recompute after the dungeon-wide pull. Using the pre-pull distance delayed
    // collection/deposit decisions and left items appearing to stop short.
    dx = p.x - this.x; dy = p.y - this.y; d2 = dx * dx + dy * dy;
    const magnet = Math.max(this.kind === 'gold' ? 2.2 : this.kind.startsWith('orb') || this.kind === 'key' ? 3.2 : 0, p.st?.markPickupRadius || 0);
    if (lootAllowed && !this._lootLandingArc && magnet && d2 < magnet * magnet && this.t > 0.4) {
      const k = Math.min(1, dt * 9);
      if (world.cave) world.map.move(this, dx * k, dy * k);
      else { this.x += dx * k; this.y += dy * k; }
    }
    // Completion Chest rewards use the same auto-loot rules as ordinary drops.
    // Keep the exception for legacy chest rewards that were saved with the old
    // suppression flag, but never make that flag override the gear filter.
    const auto = lootAllowed && !this.dropped && (!this.suppressAutoPickup || this.endgameCompletionChestItem) && automaticPickupEnabled(this);
    const pickupRadius = 0.55 + (p.st?.markPickupRadius || 0), targetPickupRadius = 1.2 + (p.st?.markPickupRadius || 0);
    if (lootAllowed && !this._lootLandingArc && this.t > 0.35 && (d2 < pickupRadius * pickupRadius || (p.lootTarget === this && d2 < targetPickupRadius * targetPickupRadius)) && (auto || p.lootTarget === this)) {
      if (p.pickup(this)) {
        recordEndgameLootAccounting(world, this, 'collected');
        if (p.lootTarget === this) p.lootTarget = null;
        return false;
      } else recordEndgameLootAccounting(world, this, 'failed');
    }
    // When auto-loot is off, filtered, or pickup otherwise fails, leave the item
    // on accessible ground beside the player instead of deleting or hiding it.
    if (magnetArrived) recordEndgameLootAccounting(world, this, 'deposited');
    if (Number.isFinite(this._lootExpiryAt) && world.time >= this._lootExpiryAt) return false;
    if (this.kind.startsWith('orb')) addLight(this.x, this.y, 1.55, 0.56);
    return true;
  }
  icon() {
    if (this.kind === 'item') return itemIcon(this.item);
    if (this.kind === 'key') return keyIcon(48);
    if (this.kind === 'potion') return potionIcon(this.item.color || this.item.kind, 48, this.item.rank || 1);
    if (ORB_COLOR[this.kind]) return orbIcon(this.kind, this.rank || 1, 48, this.coreColors || null);
    if (this.kind === 'gold') return goldIcon(48, this.amount);
    return null;
  }
  draw(ctx) {
    const arc = this._lootLandingArc;
    const progress = arc ? Math.min(1, arc.elapsed / arc.duration) : 1;
    const visualX = arc ? arc.fromX + (this.x - arc.fromX) * progress : this.x;
    const visualY = arc ? arc.fromY + (this.y - arc.fromY) * progress : this.y;
    const px = isoX(visualX, visualY), py = isoY(visualX, visualY) - this.z;
    const alpha = lifetimeAlpha(G.world?.time ?? this._lootBornAt ?? 0, this._lootExpiryAt, this._lootFadeAt);
    if (alpha <= 0) return;
    const priorAlpha = ctx.globalAlpha;
    ctx.globalAlpha = priorAlpha * alpha;
    if (ORB_COLOR[this.kind]) {
      const c = ORB_COLOR[this.kind];
      const b = 6.5 + Math.sin(this.t * 6) * 0.9;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha *= 0.76;
      ctx.drawImage(glowSprite(c), px - b * 1.8, py - 10 - b * 1.8, b * 3.6, b * 3.6);
      ctx.globalAlpha = priorAlpha * alpha;
      ctx.globalCompositeOperation = 'source-over';
      const orb = orbIcon(this.kind, this.rank || 1, 24, this.coreColors || null);
      if (orb) {
        // orbIcon includes transparent ornament gutter; keep its liquid core
        // centered at the original world position and preserve its diameter.
        ctx.drawImage(orb, px - orb.width / 2, py - 10 - Math.sin(this.t * 4) * 2 - orb.height / 2);
        ctx.globalAlpha = priorAlpha; return;
      }
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(px, py - 10 - Math.sin(this.t * 4) * 2, 4.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(px - 2, py - 13 - Math.sin(this.t * 4) * 2, 2, 2);
      ctx.globalAlpha = priorAlpha; return;
    }
    const img = this.icon();
    if (!img) { ctx.globalAlpha = priorAlpha; return; }
    const art = this.kind === 'item' && ((this.item.art && artIcon(this.item)) || gearIcon(this.item) || heldIcon(this.item));
    const s = this.kind === 'gold' ? 20 : art ? 30 : this.kind === 'key' ? 26 : 22;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(px, isoY(visualX, visualY) + 1, 9, 4, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(px, py - s * 0.45);
    if (this.kind === 'item' && this.item.type === 'gear' && !art) ctx.rotate(-0.6); // catalog and gear art are drawn upright / diagonal already
    ctx.drawImage(img, -s / 2, -s / 2, s, s);
    ctx.restore();
    ctx.globalAlpha = priorAlpha;
  }
}

const iconCache = new Map();
export const KEY_COLOR = '#20e0ff';
/** An Abyssal Key (docs/ENDGAME.md): a skeleton key of black iron with a cyan void-stone in its bow. */
export function keyIcon(size = 48) {
  const key = 'key|' + size;
  let c = iconCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), s = size / 48;
  x.save(); x.translate(24 * s, 24 * s); x.rotate(-0.7);
  x.strokeStyle = '#1a1c24'; x.lineWidth = 5 * s; x.lineCap = 'round';
  x.beginPath(); x.moveTo(-6 * s, 0); x.lineTo(17 * s, 0); x.stroke(); // the shaft
  x.beginPath(); x.moveTo(12 * s, 0); x.lineTo(12 * s, 6 * s); x.moveTo(17 * s, 0); x.lineTo(17 * s, 7 * s); x.stroke(); // the bit
  x.strokeStyle = '#3a3e4c'; x.lineWidth = 2 * s;
  x.beginPath(); x.moveTo(-6 * s, -1 * s); x.lineTo(17 * s, -1 * s); x.stroke();
  x.fillStyle = '#1a1c24'; x.beginPath(); x.arc(-12 * s, 0, 8 * s, 0, TAU); x.fill(); // the bow
  x.fillStyle = '#0a0c12'; x.beginPath(); x.arc(-12 * s, 0, 4.5 * s, 0, TAU); x.fill();
  x.fillStyle = KEY_COLOR; x.beginPath(); x.arc(-12 * s, 0, 3 * s, 0, TAU); x.fill(); // the void-stone
  x.fillStyle = '#ffffff'; x.fillRect(-13.5 * s, -1.5 * s, 1.5 * s, 1.5 * s);
  x.restore();
  iconCache.set(key, c);
  return c;
}
export function bannerKitIcon(size = 48) {
  const key = 'item_banner_kit|' + size;
  let c = iconCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), s = size / 48;
  x.save();
  const bg = x.createRadialGradient(24 * s, 24 * s, 3 * s, 24 * s, 24 * s, 24 * s);
  bg.addColorStop(0, 'rgba(70, 114, 207, 0.45)');
  bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  x.fillStyle = bg;
  x.fillRect(0, 0, size, size);
  x.strokeStyle = '#7c5a32'; x.lineWidth = 2.4 * s; x.lineCap = 'round';
  x.beginPath(); x.moveTo(24 * s, 6 * s); x.lineTo(24 * s, 44 * s); x.stroke();
  x.strokeStyle = '#d4af37'; x.lineWidth = 2 * s;
  x.beginPath(); x.moveTo(8 * s, 11 * s); x.lineTo(40 * s, 11 * s); x.stroke();
  x.fillStyle = '#ffd860';
  x.beginPath(); x.moveTo(24 * s, 3 * s); x.lineTo(27 * s, 8 * s); x.lineTo(21 * s, 8 * s); x.closePath(); x.fill();
  x.fillStyle = '#224488';
  x.beginPath();
  x.moveTo(10 * s, 11 * s);
  x.lineTo(38 * s, 11 * s);
  x.lineTo(38 * s, 35 * s);
  x.lineTo(24 * s, 42 * s);
  x.lineTo(10 * s, 35 * s);
  x.closePath();
  x.fill();
  x.strokeStyle = '#e6be44'; x.lineWidth = 1.2 * s; x.stroke();
  x.fillStyle = '#edf2fa';
  x.beginPath();
  x.moveTo(24 * s, 18 * s); x.lineTo(27 * s, 23 * s); x.lineTo(24 * s, 30 * s); x.lineTo(21 * s, 23 * s);
  x.closePath();
  x.fill();
  x.strokeStyle = '#ffdf68'; x.lineWidth = 1 * s;
  x.beginPath(); x.moveTo(17 * s, 30 * s); x.lineTo(31 * s, 18 * s); x.stroke();
  x.restore();
  iconCache.set(key, c);
  return c;
}
/** Compact, category-accurate Velscour relic emblem used when no dedicated trinket art is registered. */
export function trinketIcon(item, size = 48) {
  const key = `trinket|${item?.artId || item?.legendary || 'relic'}|${size}`;
  let c = iconCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), s = size / 48;
  const theme = String(item?.artId || '').split(':')[2] || 'magical-artifacts';
  const colors = theme === 'sacred-relics' ? ['#a9863b','#f2d98b','#5b351f']
    : theme === 'dark-relics' ? ['#55454b','#c5b2a0','#21161c']
      : theme === 'martial-natural-charms' ? ['#80613e','#d0b783','#29352b']
        : ['#496b85','#a8d8e8','#241c38'];
  x.save(); x.translate(size / 2, size / 2); x.scale(s, s);
  x.fillStyle = 'rgba(8,7,10,.82)'; x.beginPath(); x.arc(0,0,21,0,TAU); x.fill();
  x.strokeStyle = '#120e10'; x.lineWidth = 5; x.beginPath(); x.arc(0,0,18,0,TAU); x.stroke();
  x.strokeStyle = colors[0]; x.lineWidth = 2.4; x.beginPath(); x.arc(0,0,17,0,TAU); x.stroke();
  x.strokeStyle = colors[1]; x.lineWidth = 1; x.beginPath(); x.arc(0,0,13.5,-2.5,2.5); x.stroke();
  x.fillStyle = colors[2]; x.beginPath(); x.moveTo(0,-12); x.lineTo(10,-2); x.lineTo(7,10); x.lineTo(0,15); x.lineTo(-7,10); x.lineTo(-10,-2); x.closePath(); x.fill();
  x.strokeStyle = colors[1]; x.lineWidth = 1.6; x.stroke();
  x.fillStyle = colors[1];
  if (theme === 'dark-relics') {
    x.beginPath(); x.arc(0,-2,4.3,Math.PI,0); x.lineTo(4,7); x.lineTo(-4,7); x.closePath(); x.fill();
    x.fillStyle = '#100d12'; x.fillRect(-2.5,-3,1.3,2); x.fillRect(1.2,-3,1.3,2);
  } else if (theme === 'martial-natural-charms') {
    x.beginPath(); x.moveTo(0,7); x.quadraticCurveTo(-9,-1,-1,-8); x.quadraticCurveTo(2,-11,4,-7); x.quadraticCurveTo(10,0,0,7); x.fill();
  } else {
    x.beginPath(); x.moveTo(0,-8); x.lineTo(2,-2); x.lineTo(8,0); x.lineTo(2,2); x.lineTo(0,8); x.lineTo(-2,2); x.lineTo(-8,0); x.lineTo(-2,-2); x.closePath(); x.fill();
  }
  x.restore(); iconCache.set(key,c); return c;
}
/** Inventory icon canvas for any item. */
export function itemIcon(item, size = 48) {
  if (!item || typeof item !== 'object') return pixelSprite('sword', {}, 4);
  if (item.type === 'orb') return orbIcon(item.kind, item.rank || 1, size, item.coreColors || null);
  if (item.type === 'gem' && GEMS[item.gem].sigil) return sigilIcon(item.tier, size);
  if (item.type === 'gem') return gemIcon(item.gem, GEMS[item.gem].color, item.tier, size);
  if (item.type === 'potion') return potionIcon(item.color || item.kind, size, item.rank || 1);
  if (item.type === 'sheet') return sheetIcon(item, size);
  if (item.type === 'banner_kit') return bannerKitIcon(size);
  const equipmentTier = equipmentTierOf(item);
  const resolvedArtId = item.type === 'gear' ? (resolveEquipmentArtworkId(item) || item.artId) : item.artId;
  const artwork = resolvedArtId && equipmentArtworkRecord(resolvedArtId);
  const material = MATERIALS[clamp(Number.isFinite(Number(item.tier)) ? Math.floor(Number(item.tier)) : 0, 0, MATERIALS.length - 1)] || MATERIALS[0];
  if ((item.slot === 'ring' || item.slot === 'necklace') && !artwork) return ringIcon(material.color, elem((AUGMENTS[(item.aug && item.aug[0] || {}).id] || {}).el || 'arcane').glow, equipmentTier, size);
  if (item.slot === 'trinket' && !artwork) return trinketIcon(item, size);
  const key = artwork ? `equipment-art|${resolvedArtId}|${size}` : `${item.icon}|${item.tier}|${equipmentTier}|${item.base}|${item.artId || ''}|${size}`;
  let c = iconCache.get(key);
  if (c) return c;
  if (artwork) {
    const image = requestEquipmentArtwork(resolvedArtId, () => iconCache.delete(key));
    if (image?.complete && image.naturalWidth > 0) {
      c = document.createElement('canvas'); c.width = c.height = size;
      const ctx = c.getContext('2d');
      const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
      const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
      ctx.drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
      iconCache.set(key, c);
      return c;
    }
  }
  if (item.art) { const a = artIcon(item, size); if (a) return a; }
  { const g = gearIcon(item, size) || heldIcon(item, size); if (g) return g; } // body/head gear art, the held weapon designs
  // Registered jewelry art is lazy-loaded; use the existing jewelry renderer
  // while its image is pending or unavailable instead of asking pixelart for a
  // legacy "ring" sprite (which was never part of that atlas).
  if (item.slot === 'ring' || item.slot === 'necklace')
    return ringIcon(material.color, elem((AUGMENTS[(item.aug && item.aug[0] || {}).id] || {}).el || 'arcane').glow, equipmentTier, size);
  const mat = material.color;
  const gearTier = equipmentTier;
  const pal = { m: mat, w: '#ffffff', b: item.icon === 'shield' ? '#5a2a1a' : '#5a3a20', g: gearTier >= 4 ? '#ffd040' : '#b08a3a', c: gearTier >= 2 ? EQUIPMENT_TIER_COLORS[gearTier] : '#8a6a40', e: '#ff4040', k: '#101010' };
  if (item.icon === 'orb') { pal.c = mat; pal.e = '#c060ff'; }
  if (item.icon === 'staff' || item.icon === 'wand') { pal.c = EQUIPMENT_TIER_COLORS[equipmentTier] || '#ffffff'; pal.b = '#6a4a2a'; pal.e = '#ffffff'; }
  if (!hasPixelSprite(item.icon) && !EQUIPMENT_FALLBACK_SPRITE[item.slot]) {
    c = categoryEquipmentIcon(item, size, mat);
  } else {
    const sprite = hasPixelSprite(item.icon) ? item.icon : EQUIPMENT_FALLBACK_SPRITE[item.slot];
    c = replacementIcon(typeof item.icon === 'string' ? 'item_' + item.icon : '', size, mat) || pixelSprite(sprite, pal, 4);
  }
  iconCache.set(key, c);
  return c;
}

// ------------------------------------------------------------------ drops
export const SCORPION_PYRAMID_EQUIPMENT_SCALES = Object.freeze({
  ordinary: 0.7,
  champion: 0.7,
  unique: 1,
  boss: 1,
  chest: 0.4,
});
export const DEPTHS_EDGE_EQUIPMENT_SCALES = Object.freeze({
  ordinary: 0.35,
  champion: 0.35,
  unique: 0.6,
  boss: 1,
  chest: 0.2,
});

function scaledEquipmentCount(count, scale) {
  const scaled = Math.max(0, Number(count) || 0) * Math.max(0, Math.min(1, Number(scale) || 0));
  const whole = Math.floor(scaled);
  return whole + (chance(scaled - whole) ? 1 : 0);
}

export function dropLoot(world, m, { equipmentScale = 1 } = {}) {
  if (m.chestMimic) return; // the disguised chest pays its own stored reward when the mimic dies
  const p = G.player;
  if (!p) return;
  const st = p.st;
  const breachScale = world.breach ? 1 + (st.markBreachRewards || 0) / 100 : 1;
  const rewardDepth = groundRewardDepth(world, world.depth || G.char?.depth || 1);
  const lvl = world.phobosExpedition ? depthLevel(rewardDepth) : m.level;
  const rank = m.rank || 'normal';
  const pyramid = world.biome?.id === 'scorpion_king_pyramid';
  const depthsEdge = world.biome?.id === 'depths_edge';
  const sourceScale = Math.max(0, Math.min(1, equipmentScale)) *
    (pyramid ? SCORPION_PYRAMID_EQUIPMENT_SCALES[rank] ?? 1 : depthsEdge ? DEPTHS_EDGE_EQUIPMENT_SCALES[rank] ?? 1 : 1);
  const R = { normal: 1, champion: 3, unique: 5, boss: 10 }[rank];
  const add = (kind, data) => {
    const loot = new GroundItem(m.x + rand(-0.2, 0.2), m.y + rand(-0.2, 0.2), kind, data);
    if (world.cave && rank === 'boss') loot._requireReachability = true;
    world.addLoot(loot);
  };
  const lootBonusPct = (world.greedLootPct || 0) + (world.heresyLootPct || 0);
  const more = (n) => greedQuantity(n, (st.drops || 0) + lootBonusPct, chance);
  const greedMore = (n) => greedQuantity(n, lootBonusPct, chance);
  // Gold is awarded through the ordinary drop table in every Infinite Endgame dungeon.
  if (chance(rank === 'normal' ? 0.45 : 1)) {
    const n = rank === 'boss' ? 5 : 1;
    for (let i = 0; i < n; i++) add('gold', { amount: Math.max(1, Math.round(goldPile(lvl) * rand(0.6, 1.4) * Math.sqrt(R) * breachScale * ((1 + (st.goldFind + (st.markGold || 0)) / 100) * (world.goldMul || 1) + ((world.greedGoldPct || 0) + (world.heresyGoldPct || 0)) / 100))) });
  }
  for (let stack = 0; stack < (st.legendary.greed || 0); stack++) if (chance(0.15)) for (let i = 0; i < 4; i++) add('gold', { amount: Math.round((2 + lvl) * goldScale(lvl) * (1 + (st.goldFind + (st.markGold || 0)) / 100) * breachScale) });
  // Orbs (none under the Hunger of the Abyss Heresy).
  if (heresyAllows('orb', p.char, world)) {
    // Health orbs: primary recovery in dungeons with natural HP regen removed outside of town.
    if (rank === 'boss') {
      const nOrbs = randi(...ORB_DROP_PROFILE.boss.health);
      for (let i = 0; i < nOrbs; i++) add('orb_hp', {});
      for (let i = 0; i < ORB_DROP_PROFILE.boss.mana; i++) add('orb_mp', {});
    } else if (rank === 'unique') {
      add('orb_hp', {});
      if (chance(ORB_DROP_PROFILE.unique.extraHealth)) add('orb_hp', {});
      if (chance(ORB_DROP_PROFILE.unique.mana)) add('orb_mp', {});
    } else if (rank === 'champion') {
      add('orb_hp', {});
      if (chance(ORB_DROP_PROFILE.champion.extraHealth)) add('orb_hp', {});
      if (chance(ORB_DROP_PROFILE.champion.mana)) add('orb_mp', {});
    } else {
      // Normal monsters: 30% base chance, increased to 50% if hero is wounded (<50% life)
      const lowHpBonus = p.hp < p.maxHp * 0.5 ? 0.20 : 0;
      if (chance(ORB_DROP_PROFILE.ordinaryMonster.health + lowHpBonus)) add('orb_hp', {});
      if (chance(ORB_DROP_PROFILE.ordinaryMonster.mana)) add('orb_mp', {});
    }
    const profile = ORB_DROP_PROFILE[rank] || ORB_DROP_PROFILE.ordinaryMonster;
    const probabilityScale = profile.probabilityMultiplier === 'sqrt' ? Math.sqrt(R) : 1;
    if (chance(profile.rejuvenation * probabilityScale)) add('orb_rejuv', {});
    if (chance(profile.fury * probabilityScale)) add('orb_fury', {});
  }
  // potions
  if (chance(0.035 * R)) add('potion', { item: potionItem(pick(['hp', 'hp', 'mp', 'mp', 'rejuv', 'fury']), potionRankForDrop(rewardDepth)) });
  // gear
  // Loot quantity adds extra generated rewards once; it must not also inflate the
  // underlying chance that a normal monster drops its first item.
  const baseItemCount = rank === 'boss' ? randi(2, 3) + (rewardDepth % 10 === 0 ? 1 : 0) : rank === 'unique' ? randi(1, 2) : rank === 'champion' ? (chance(0.3) ? randi(1, 2) : 0) : (chance(0.0425 * (world.lootMul || 1)) ? 1 : 0);
  const itemCount = scaledEquipmentCount(baseItemCount, sourceScale);
  const phobosEquipmentBonus = world.phobosRewardMultipliers?.equipment || 1;
  const items = more(itemCount * (rank === 'normal' ? 1 : phobosEquipmentBonus) * breachScale);
  const bonus = rank === 'boss' ? 1.8 : rank === 'unique' ? 0.7 : rank === 'champion' ? 0.35 : 0;
  const boost = (world.raid || m.isRaid || m.isVelscour ? 3 : 1) * (world.relicMul || 1) * (1 + (st.markCollector || 0) / 100); // Collector only modifies eligible Covenant chance
  for (let i = 0; i < items; i++) {
    const ilvl = lvl + (rank === 'boss' ? 2 : rank === 'normal' ? 0 : 1) + randi(-1, 1);
    const item = maybeAccountRelic(rollGroundItem(ilvl, { world, mf: st.magicFind + (world.mfAdd || 0), bonus }), boost, world);
    add('item', { item, fades: fadeOf(item) });
  }
  // Natural Sigils use the tuned 95% reduction and share a persisted one-per-generated-level
  // cap across ordinary drops, bosses, chests, and random encounters.
  const sigilBase = { normal: 0.004, champion: 0.03, unique: 0.08, boss: 0.45 }[rank];
  if (sigilBase && rewardDepth && canDropNaturalSigil(world, G.char)
      && chance(naturalSigilDropChance(sigilBase, world, st, { includeBreachReward: true }))) {
    const dropped = add('item', { item: rollGroundSigil(world, rewardDepth, rank === 'boss' ? 1 : 0) });
    if (dropped && recordNaturalSigilDrop(world, G.char)) G.game?.autosave?.();
  }
  // An Abyssal Key can drop from eligible raid bosses; only timed Infinite Endgame clears grant progression keys.
  if (m.isRaid && !world.phobosExpedition && chance(keyChance(world, m))) add('key', {}); // keys never drop inside Phobos.
  // rings: a guardian usually drops one
  if ((rank === 'boss' && chance(0.6 * sourceScale)) || (rank === 'unique' && chance(0.2 * sourceScale))) add('item', { item: rollGroundItem(lvl + 2, { world, slot: 'ring', mf: st.magicFind + (world.mfAdd || 0), bonus }) });
  // gems
  const gemChance = Math.min(1, (rank === 'normal' ? 0.025 : 0.25) * (world.gemDropMul || 1) * (1 + (st.markGemChance || 0) / 100) * breachScale);
  const gems = greedMore(rank === 'boss' ? randi(1, 3) * (world.phobosRewardMultipliers?.gems || 1) : chance(gemChance) ? 1 : 0);
  for (let i = 0; i < gems; i++) { const item = rollGroundGem(lvl + (rank === 'boss' ? 6 : 0), world); add('item', { item, fades: fadeOf(item) }); }
}

const COMPLETION_CHEST_PORTAL_CLEARANCE = 2.7;
const COMPLETION_CHEST_SPACING = 1.15;

export function completionChestPortalHitboxesSeparate(point, portal) {
  return chestPortalHitboxesSeparate({ x:point?.[0], y:point?.[1] }, portal);
}

function completionChestTooCloseToPortal(world, point) {
  return (world?.portals || []).some((portal) => portal?.type === 'exit' &&
    (Math.hypot(point[0] - portal.x, point[1] - portal.y) < COMPLETION_CHEST_PORTAL_CLEARANCE ||
     !completionChestPortalHitboxesSeparate(point, portal)));
}

/** Choose an accessible chest point beside the completed-run exit, outside both
 * the portal's interaction footprint and nearby chest footprints. */
export function completionChestPosition(world, player, ignoreChest = null) {
  const x = Number(player?.x) || 0, y = Number(player?.y) || 0, map = world?.map;
  const exit = world?.portals?.find((portal) => portal?.type === 'exit');
  const anchor = exit && Number.isFinite(exit.x) && Number.isFinite(exit.y) ? [exit.x, exit.y] : [x, y];
  const preferred = { x:anchor[0], y:anchor[1], type:'chest', chestType:'completion' };
  if (map && typeof map.walkable === 'function' && typeof map.circleFree === 'function' && typeof map.findPath === 'function') {
    const rotation = rand(0, TAU);
    for (let i = 0; i < 12; i++) {
      const angle = rotation + i * TAU / 12;
      preferred.x = anchor[0] + Math.cos(angle) * 4.35;
      preferred.y = anchor[1] + Math.sin(angle) * 4.35;
      const point = findAccessibleChestPosition(world, preferred, { start:[x,y], maxRadius:1.25, step:0.25,
        bodyRadius:0.32, portalClearance:COMPLETION_CHEST_PORTAL_CLEARANCE,
        chestClearance:COMPLETION_CHEST_SPACING, ignoreChest });
      if (point && Math.hypot(point[0] - anchor[0], point[1] - anchor[1]) < 7) return point;
    }
    // A tight exit alcove may not have room at the preferred radius. Search a
    // wider ring, still in the player's reachable part of the encounter.
    for (let radius = 3; radius <= 9; radius += 0.5) {
      preferred.x = anchor[0] + radius; preferred.y = anchor[1];
      const point = findAccessibleChestPosition(world, preferred, { start:[x,y], maxRadius:0.75, step:0.25,
        bodyRadius:0.32, portalClearance:COMPLETION_CHEST_PORTAL_CLEARANCE,
        chestClearance:COMPLETION_CHEST_SPACING, ignoreChest });
      if (point && Math.hypot(point[0] - anchor[0], point[1] - anchor[1]) < 10) return point;
    }
    // Last bounded fallback: keep the mandatory reward in the player's current
    // reachable room, still separated from the exit and every other chest.
    const nearbyPlayerPoint = findAccessibleChestPosition(world, { x, y, type:'chest', chestType:'completion' }, {
      start:[x,y], maxRadius:12, step:0.5, bodyRadius:0.32,
      portalClearance:COMPLETION_CHEST_PORTAL_CLEARANCE, chestClearance:COMPLETION_CHEST_SPACING, ignoreChest,
    });
    if (nearbyPlayerPoint) return nearbyPlayerPoint;
    world?.onChestPlacementDiagnostic?.('completion-chest-placement-unresolved', {
      environment:world?.biome?.id || null, variant:world?.environmentVariant || null,
      seed:world?.environmentTrapSeed ?? world?.chestSeed ?? null, exit:anchor,
      reason:'no-reachable-clear-exit-adjacent-location',
    }, 'error');
    // Keep the reward object and its contents even for a malformed legacy map;
    // the next world reconciliation can retry once geometry changes.
    return [x, y];
  }
  return [x + 4.35, y];
}

function completionRewardPosition(world, player, index, count) {
  const x = Number(player?.x) || 0, y = Number(player?.y) || 0, map = world?.map;
  const angle = count === 1 ? 0 : TAU * index / count;
  // Put contents within the ordinary ground auto-pickup radius. The player
  // should not need to walk away and back after opening the chest.
  const radius = 0.34 + (index % 3) * 0.055;
  const wantedX = x + Math.cos(angle) * radius, wantedY = y + Math.sin(angle) * radius;
  if (map && typeof map.walkable === 'function' && typeof map.circleFree === 'function' && typeof map.findPath === 'function') {
    const point = findReachableInteractableSpot(map, [x,y], wantedX, wantedY, 0.5, 0.1, 0.18);
    if (point) return point;
    if (map.walkable(x,y) && map.circleFree(x,y,0.18)) return [x,y];
  }
  return [wantedX, wantedY];
}

/** Split the exact completion payout into weighted ground piles for the chest. */
export function splitEndgameCompletionGold(amount, random = Math.random) {
  const total = Math.max(0, Math.floor(Number(amount) || 0));
  if (!total) return [];
  const order = Math.max(0, Math.floor(Math.log10(total / 1000)) + 1);
  const count = Math.min(total, Math.max(5, Math.min(10, 5 + order)));
  const weights = Array.from({ length:count }, () => 0.9 + Math.max(0, Math.min(0.999999, Number(random()) || 0)) * 0.2);
  const weightTotal = weights.reduce((sum, value) => sum + value, 0);
  const piles = weights.map((weight) => Math.floor(total * weight / weightTotal));
  let remaining = total - piles.reduce((sum, value) => sum + value, 0);
  const fractions = weights.map((weight, index) => ({ index, fraction:total * weight / weightTotal - piles[index] }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; remaining > 0; i++, remaining--) piles[fractions[i % fractions.length].index]++;
  return piles;
}

/** Recreate the visual/interaction object from the run's saved chest receipt. */
export function ensureEndgameCompletionChest(world) {
  const state = world?.endgameRun?.completionChest;
  if (!world || !state || !Number.isFinite(state.x) || !Number.isFinite(state.y)) return null;
  normalizeLegacyCompletionChest(world, state);
  const existing = (world.chests || []).find((chest) => chest?.completionChestId === state.id);
  if (existing) {
    if (!state.opened && completionChestTooCloseToPortal(world, [existing.x, existing.y])) {
      const point = completionChestPosition(world, world.player || G.player, existing);
      if (point) { existing.x = state.x = point[0]; existing.y = state.y = point[1]; }
    }
    existing.opened = !!state.opened;
    return existing;
  }
  if (!state.opened && completionChestTooCloseToPortal(world, [state.x, state.y])) {
    const point = completionChestPosition(world, world.player || G.player);
    if (point) { state.x = point[0]; state.y = point[1]; }
  }
  const chest = {
    x:state.x, y:state.y, type:'chest', chestType:'completion', completionChestId:state.id,
    noMimic:true, rare:true, glow:'#42d5c5', label:'Completion Chest', labelColor:'#b8fff0',
    opened:!!state.opened, reach:1.35,
    use() {
      const current = world.endgameRun?.completionChest;
      if (this.opened || !current || current.id !== this.completionChestId || current.opened || current.released || (G.world && G.world !== world)) return false;
      // Persist the one-shot state before materializing any item. The normal save
      // snapshot immediately records both this receipt and the released ground loot.
      const items = Array.isArray(current.items) ? [...current.items] : [];
      const goldPiles = splitEndgameCompletionGold(current.gold);
      const currentTier=endgameCompletionChestMaxEquipmentTier(world.endgameRun?.depth||world.depth,G.char?.level);
      recordLegacyEvent('chestOpen',{completionChest:true,eventId:`completion-chest:${current.id}`});
      recordLegacyEvent('completionChest',{itemCount:items.length,currentTierItem:items.some((item)=>item?.type==='gear'&&equipmentTierOf(item)>=currentTier),eventId:`completion-chest-reward:${current.id}`});
      current.opened = true; current.released = true; current.items = []; current.gold = 0;
      this.opened = true;
      this.completionBeaconFadeStarted = G.time || 0;
      sfx('chest'); sfx('gold');
      const player = world.player || G.player;
      const px = Number(player?.x ?? this.x), py = Number(player?.y ?? this.y);
      const rewardCount = items.length + goldPiles.length;
      for (let i=0;i<items.length;i++) {
        const item = items[i];
        const [ix, iy] = completionRewardPosition(world, { x:px, y:py }, i, rewardCount);
        const loot = new GroundItem(ix, iy, 'item', {
          item, fades:fadeOf(item), endgameCompletionReward:true, endgameCompletionChestItem:true,
        });
        // Preserve the normal GroundItem update, filter, capacity and pickup
        // path while preventing the constructor's random toss from carrying a
        // nearby reward outside the pickup radius before that path runs.
        loot.vx = 0; loot.vy = 0;
        world.addLoot(loot);
      }
      for (let i=0;i<goldPiles.length;i++) {
        const [gx, gy] = completionRewardPosition(world, { x:this.x, y:this.y }, items.length + i, rewardCount);
        const gold = new GroundItem(gx, gy, 'gold', { amount:goldPiles[i], endgameCompletionReward:true,
          endgameCompletionChestGold:true, completionChestId:this.completionChestId });
        // Let the normal gold pickup radius and attraction work; remove only the
        // constructor's random horizontal toss so each pile stays by the chest.
        gold.vx = 0; gold.vy = 0;
        world.addLoot(gold);
      }
      G.game?.snapshotEndgameRun?.(G.char);
      G.game?.autosave?.();
      G.ui?.event?.({ category:'loot.reward', text:`Completion Chest opened: ${items.length} guaranteed item${items.length===1?'':'s'} and ${goldPiles.reduce((sum, amount) => sum + amount, 0)} gold released nearby.`, meta:{ important:true, data:{ runId:world.endgameRun?.id, count:items.length, gold:goldPiles.reduce((sum, amount) => sum + amount, 0) } } });
      return true;
    },
  };
  world.chests ||= [];
  world.chests.push(chest);
  return chest;
}

/** One-time, depth-scaled payout for a successful Infinite Endgame run. */
export function dropEndgameCompletionRewards(world, bonus = {}) {
  if (world?.kind === 'dungeon' && world.endgameRun?.rewardsGranted)
    return world.endgameRun.rewardPayout || { gold:0, xp:0, bonusChestItems:0 };
  const player = G.player;
  if (!world || !player || world.kind !== 'dungeon' || !world.endgameRun?.timed) return { gold:0, xp:0, bonusChestItems:0 };
  const run = world.endgameRun;
  const completedDepth = Math.max(101, Math.floor(Number(world.endgameRun.depth || world.depth || G.char?.depth) || 101));
  const level = depthLevel(completedDepth);
  const st = player.st || {};
  const goldScaleFactor = (1 + ((st.goldFind || 0) + (st.markGold || 0)) / 100) * (world.goldMul || 1) +
    ((world.greedGoldPct || 0) + (world.heresyGoldPct || 0)) / 100;
  const baseGold = Math.max(1, Math.round(goldPile(level) * Math.sqrt(10) * 5 * goldScaleFactor));
  const gold = Math.max(1, Math.round(baseGold * (1 + Math.max(0, Number(bonus.goldPct) || 0) / 100)));
  const baseXp = Math.max(1, Number(world.boss?.xp) || Math.round((level + 1) * 10));
  const xp = Math.max(1, Math.round(baseXp * (1 + Math.max(0, Number(bonus.xpPct) || 0) / 100)));
  const exit = world.portals?.find((portal) => portal.type === 'exit');
  const x = Number(exit?.x ?? player.x), y = Number(exit?.y ?? player.y);
  player.gainXp(xp);
  // Accept the legacy field only for callers built against an older serialized
  // reward object; new calculations and all presentation use Bonus Chest Items.
  const bonusChestItems = Math.max(0, Math.min(10, Math.floor(Number(bonus.bonusChestItems ?? bonus.lootRolls) || 0)));
  const performanceRank = Math.max(0, Math.min(10, Math.floor(Number(bonus.performanceRewardRank) || bonusChestItems)));
  if (bonusChestItems > 0) {
    const contents = [];
    const currentTier = endgameCompletionChestMaxEquipmentTier(completedDepth, G.char?.level);
    const rewardPlan = endgameCompletionChestPlan(bonusChestItems, currentTier);
    for (const entry of rewardPlan) {
      if (entry.equipmentTier == null) {
        // At the first tier, retain the exact earned reward quantity without
        // inventing a negative equipment tier.
        contents.push(rollGroundGem(level + 2, world));
        continue;
      }
      const item = rollGroundItem(level + 2, {
        world, mf:(st.magicFind || 0) + (world.mfAdd || 0), bonus:0.35,
        equipmentTier:entry.equipmentTier, maxEquipmentTier:currentTier, skipEndgameTierRebalance:true,
      });
      contents.push(item);
    }
    const [cx,cy] = completionChestPosition(world, player);
    run.completionChest = { id:`${run.id}:completion-chest`, x:cx, y:cy, count:contents.length, gold, opened:false, released:false, tierRulesVersion:3, performanceRank, currentTierChance:endgameCompletionChestCurrentTierChance(bonusChestItems, currentTier), items:contents };
    ensureEndgameCompletionChest(world);
  } else {
    // Preserve the original direct-drop reward when this clear earned no chest.
    world.addLoot(new GroundItem(x, y, 'gold', { amount:gold, endgameCompletionReward:true }));
  }
  run.rewardsGranted = true;
  const payout = { gold, xp, performanceRewardRank:performanceRank, bonusChestItems };
  run.rewardPayout = payout;
  G.ui?.event?.({ category:'loot.reward', text:`Infinite Endgame completion rewards: ${gold} gold, ${xp} experience and ${bonusChestItems} guaranteed Bonus Chest Item${bonusChestItems===1?'':'s'}.`, meta:{ important:true, data:payout } });
  return payout;
}

/** Highest material tier a chest may award, based only on the just-completed
 * dungeon's established depth-to-item-level curve and the character's item
 * level eligibility. Account-wide/unlocked depth is deliberately irrelevant. */
export function endgameCompletionChestMaxMaterialTier(completedDepth, characterLevel) {
  const depth = Math.max(101, Math.floor(Number(completedDepth) || 101));
  const depthIlvl = depthLevel(depth) + 2;
  const levelCap = Math.max(1, Math.floor(Number(characterLevel) || depthIlvl));
  return Math.min(tierOf(depthIlvl), tierOf(Math.min(depthIlvl, levelCap)));
}
export const endgameCompletionChestMaxTier = endgameCompletionChestMaxMaterialTier; // compatibility alias

/** Highest equipment tier in the authoritative Tier 1-20 ladder eligible
 * from the completed depth and the character's item-level eligibility. */
export function endgameCompletionChestMaxEquipmentTier(completedDepth, characterLevel) {
  const depth = Math.max(101, Math.floor(Number(completedDepth) || 101));
  const depthCap = equipmentTierAtDepth(depth);
  const itemLevel = Math.max(1, Math.min(depthLevel(depth) + 2, Math.floor(Number(characterLevel) || depthLevel(depth) + 2)));
  let cap = -1;
  for (let id = 0; id <= depthCap; id++) if (equipmentTierUnlock(id, itemLevel) > 0) cap = id;
  return Math.max(0, cap);
}
export const endgameCompletionChestMaxRarity = endgameCompletionChestMaxEquipmentTier; // compatibility alias

/** Each successive equipment tier is less likely than the one above it. */
export function endgameCompletionChestTierWeight(maxTier, tier) {
  const highest = Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, Math.floor(Number(maxTier) || 0)));
  const selected = Math.max(0, Math.min(highest, Math.floor(Number(tier) || 0)));
  return Math.pow(0.9, highest - selected);
}

function completionChestEquipmentCount(count, tierCount) {
  if (!count || !tierCount) return 0;
  // Leave at least one eligible tier out. This keeps current-tier equipment
  // possible, never required, even when the rank rewards more items than there
  // are distinct equipment tiers available.
  return tierCount === 1 ? Math.min(1, count) : Math.min(count, tierCount - 1);
}

/** Exact current-tier inclusion probability for weighted sampling without
 * replacement. A single eligible tier uses a 50/50 gear-or-gem decision. */
export function endgameCompletionChestCurrentTierChance(bonusChestItems, maxTier = 19) {
  const count = Math.max(0, Math.min(10, Math.floor(Number(bonusChestItems) || 0)));
  if (!count) return 0;
  const highest = Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, Math.floor(Number(maxTier) || 0)));
  const tierCount = highest + 1;
  const draws = completionChestEquipmentCount(count, tierCount);
  if (!draws) return 0;
  if (tierCount === 1) return 0.5;
  const currentWeight = endgameCompletionChestTierWeight(highest, highest);
  const lower = Array.from({ length:highest }, (_, tier) => endgameCompletionChestTierWeight(highest, tier));
  const memo = new Map();
  const noCurrentAfter = (mask, remaining) => {
    if (!remaining) return 1;
    const key = `${mask}:${remaining}`;
    if (memo.has(key)) return memo.get(key);
    let availableWeight = currentWeight;
    for (let tier = 0; tier < lower.length; tier++) if (!(mask & (1 << tier))) availableWeight += lower[tier];
    let probability = 0;
    for (let tier = 0; tier < lower.length; tier++) {
      if (mask & (1 << tier)) continue;
      probability += lower[tier] / availableWeight * noCurrentAfter(mask | (1 << tier), remaining - 1);
    }
    memo.set(key, probability);
    return probability;
  };
  return Math.max(0, Math.min(1, 1 - noCurrentAfter(0, draws)));
}

/** Sampling uses an exponential race, which is weighted sampling without
 * replacement. A null equipmentTier denotes a guaranteed gem item filling a
 * reward slot when fewer distinct eligible tiers can be drawn. */
export function endgameCompletionChestPlan(bonusChestItems, maxTier, random = Math.random) {
  const count = Math.max(0, Math.min(10, Math.floor(Number(bonusChestItems) || 0)));
  if (!count) return [];
  const highest = Math.max(0, Math.min(EQUIPMENT_TIERS.length - 1, Math.floor(Number(maxTier) || 0)));
  const tiers = Array.from({ length:highest + 1 }, (_, tier) => tier);
  const equipmentCount = tiers.length === 1
    ? (count > 0 && random() < 0.5 ? 1 : 0)
    : completionChestEquipmentCount(count, tiers.length);
  const candidates = tiers.map((tier) => {
    const sample = Math.max(Number.MIN_VALUE, Math.min(1 - Number.EPSILON, Number(random()) || 0));
    return { tier, score:-Math.log1p(-sample) / endgameCompletionChestTierWeight(highest, tier) };
  }).sort((a, b) => a.score - b.score).slice(0, equipmentCount);
  const plan = candidates.map(({ tier }) => ({
    equipmentTier:tier, currentTier:tier === highest,
    category:tier === highest ? 'current' : tier === highest - 1 ? 'one-below' : tier === highest - 2 ? 'two-below' : 'older',
  }));
  while (plan.length < count) plan.push({ equipmentTier:null, currentTier:false, fallback:'gem' });
  return plan;
}

function seededChestMigrationRandom(seedText) {
  let seed = 2166136261;
  for (const char of String(seedText)) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = seed;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

/** One-time in-place normalization for unopened chests generated by the former
 * per-item weighting system. It preserves item count and their rolled stats. */
function normalizeLegacyCompletionChest(world, state) {
  if (Number(state.tierRulesVersion) >= 3 || state.opened || state.released) return false;
  const items = Array.isArray(state.items) ? state.items : [];
  const run = world.endgameRun;
  const depth = Math.max(101, Math.floor(Number(run.depth || world.depth || G.char?.depth) || 101));
  const maxTier = endgameCompletionChestMaxEquipmentTier(depth, G.char?.level);
  const count = Math.max(1, Math.floor(Number(state.count) || items.length || 1));
  const usedTiers = new Set();
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item?.type !== 'gear') continue;
    // Older chest records used `tier` for equipment quality before material
    // tier and equipment tier were separated. Read that legacy value only
    // during this versioned migration; live gear uses equipmentTier.
    let itemTier = Math.max(0, Math.floor(Number(item.equipmentTier ?? item.rarity ?? item.tier) || 0));
    if (itemTier > maxTier || usedTiers.has(itemTier)) {
      const available = Array.from({ length:maxTier + 1 }, (_, tier) => tier).filter((tier) => !usedTiers.has(tier));
      if (!available.length) { items[index] = rollGroundGem(depthLevel(depth) + 2, world); continue; }
      const random = seededChestMigrationRandom(`${run.id || state.id || 'run'}:${item.uid || index}:${index}`);
      const weighted = available.map((tier) => ({ tier, score:-Math.log1p(-Math.min(1 - Number.EPSILON, random())) / endgameCompletionChestTierWeight(maxTier, tier) }))
        .sort((a, b) => a.score - b.score);
      itemTier = weighted[0].tier;
    }
    item.equipmentTier = itemTier;
    item.rarity = itemTier; // serialized compatibility mirror for older clients
    usedTiers.add(itemTier);
  }
  state.tierRulesVersion = 3;
  state.currentTierChance = endgameCompletionChestCurrentTierChance(count, maxTier);
  return true;
}

export function dropChest(world, chest, depth) {
  depth = groundRewardDepth(world, depth);
  if(chest?.opened===true&&!chest._legacyAchievementCounted){
    chest._legacyAchievementCounted=true;
    // This per-object guard is the exact-once boundary. Coordinates and depth
    // can recur in a later generated run, so they must not be used as a lifetime
    // event identity for account collection totals.
    recordLegacyEvent('chestOpen');
  }
  const st = G.player ? G.player.st : { magicFind: 0, goldFind: 0 };
  const breachScale = world.breach ? 1 + (st.markBreachRewards || 0) / 100 : 1;
  const breachCount = (n) => Math.floor(n * breachScale) + (chance((n * breachScale) % 1) ? 1 : 0);
  const lootBonusPct = (world.greedLootPct || 0) + (world.heresyLootPct || 0);
  const greedCount = (n) => greedQuantity(n, lootBonusPct, chance);
  const add = (kind, data) => world.addLoot(new GroundItem(chest.x, chest.y + 0.3, kind, data));
  const rarity = Number.isInteger(chest.chestRarity) ? CHEST_RARITIES[chest.chestRarity] : null;
  const goldOnly = chest.chestType === 'gilded';
  const gemsOnly = chest.chestType === 'jeweled';
  // Special map caches and event chests keep their original rare/ordinary reward rules.
  const gearRange = rarity ? rarity.gear : chest.rare ? [2, 3] : [1, 2];
  const goldRange = rarity ? rarity.gold : [2, 4];
  const baseGearCount = goldOnly || gemsOnly ? 0 : randi(gearRange[0], gearRange[1]);
  const abundantGear = baseGearCount * (1 + ((st.markAbundance || 0) + lootBonusPct) / 100);
  let gearCount = goldOnly || gemsOnly ? 0 : Math.floor(abundantGear) + (chance(abundantGear % 1) ? 1 : 0);
  if (chest.heretical && !goldOnly && !gemsOnly) gearCount = Math.max(chest.heresyPool === 'retribution' ? 3 : 2, gearCount);
  gearCount = breachCount(gearCount);
  gearCount *= world.phobosRewardMultipliers?.equipment || 1;
  if (!goldOnly && !gemsOnly && (chest.chestType === 'explosive' || chest.chestType === 'mimic')) gearCount++;
  if ((world.biome?.id === 'scorpion_king_pyramid' && !chest.pyramidFinalBossReward) || world.biome?.id === 'depths_edge') {
    const scale = world.biome?.id === 'depths_edge' ? DEPTHS_EDGE_EQUIPMENT_SCALES.chest : SCORPION_PYRAMID_EQUIPMENT_SCALES.chest;
    gearCount = scaledEquipmentCount(gearCount, scale);
  }
    const chestQualityBonus = chest.heretical ? 2.1 : rarity ? [0.35, 0.65, 1.2, 1.5, 1.8, 2.1][rarity.id] : chest.rare ? 1.2 : 0.35;
  for (let i = 0; i < gearCount; i++) {
    const itemDepth = depthLevel(depth) + 1;
    const item = rollGroundItem(itemDepth, { world, mf: st.magicFind + (world.mfAdd || 0), bonus: chestQualityBonus,
      ...(chest.heretical ? { equipmentTier: equipmentTierAtIlvl(itemDepth, Math.min(4, groundDropEquipmentTierCap(groundRewardDepth(world, depth)))) } : {}) });
    add('item', { item: maybeAccountRelic(item, (1 + (st.markCollector || 0) / 100) * (world.relicMul || 1), world) });
  }
  const sigilChance = (rarity ? rarity.sigilChance : chest.rare ? 0.25 : 0.06) * (world.phobosRewardMultipliers?.sigils || 1);
  if (!goldOnly && !gemsOnly && canDropNaturalSigil(world, G.char)
      && chance(naturalSigilDropChance(sigilChance, world, st))) {
    const dropped = add('item', { item: rollGroundSigil(world, depth) });
    if (dropped && recordNaturalSigilDrop(world, G.char)) G.game?.autosave?.();
  }
  if (chest.heresyPool === 'hunt' || chest.heresyPool === 'retribution') {
    const count = chest.heresyPool === 'retribution' ? 2 : 1;
    for (let i = 0; i < count; i++) add('item', { item: rollGroundSigil(world, depth, 1) });
    if (!goldOnly) add('item', { item: rollGroundGem(depthLevel(depth) + 4, world) });
  }
  const goldPiles = gemsOnly ? 0 : greedCount(breachCount(randi(goldRange[0], goldRange[1])) + (goldOnly ? 2 : 0));
  if (!gemsOnly) for (let i = 0; i < goldPiles; i++) add('gold', { amount: Math.round((10 + depthLevel(depth) * 4) * goldScale(depthLevel(depth)) * rand(0.6, 1.4) * ((1 + (st.goldFind + (st.markGold || 0)) / 100) * (world.goldMul || 1) + ((world.greedGoldPct || 0) + (world.heresyGoldPct || 0)) / 100)) });
  const gemChance = Math.min(1, (rarity ? rarity.gemChance : chest.rare ? 0.8 : 0.3) * (world.gemDropMul || 1) * (1 + (st.markGemChance || 0) / 100));
  const guaranteedGems = Math.max(gemsOnly ? 1 : 0, rarity ? rarity.guaranteedGems : 0);
  if (!goldOnly) {
    for (let i = 0; i < greedCount(breachCount(guaranteedGems + (chance(rarity?.extraGemChance || 0) ? 1 : 0))); i++) {
      add('item', { item: rollGroundGem(depthLevel(depth) + 4, world) });
    }
    if (guaranteedGems === 0 && chance(gemChance)) for (let i = 0, count = greedCount(1); i < count; i++) add('item', { item: rollGroundGem(depthLevel(depth) + 4, world) });
  }
  if (!goldOnly && !gemsOnly) {
    if (chance(0.5)) add('potion', { item: potionItem(pick(['hp', 'mp', 'rejuv']), potionRankForDrop(depth)) });
    if (heresyAllows('orb', G.player?.char, world) && chance(ORB_DROP_PROFILE.treasureChest.health)) add('orb_hp', {});
    if (heresyAllows('orb', G.player?.char, world) && chance(ORB_DROP_PROFILE.treasureChest.rejuvenation)) add('orb_rejuv', {});
  }
}

/** Draw D2-style ground labels for nearby items (screen space). Returns hit boxes. */
// Loot label text baked once per text/colour/font (measureText + fillText every frame for every label on the ground
// added up on phones); the box behind it still draws live (it lights up under the mouse).
const labelCache = new Map();
function labelSprite(text, color, font) {
  const key = font + '|' + color + '|' + text;
  let e = labelCache.get(key);
  if (e) return e;
  const tw = measureCtx(font).measureText(text).width, fs = parseFloat(font), pad = 2;
  const c = document.createElement('canvas'); c.width = Math.ceil(tw) + pad * 2; c.height = Math.ceil(fs * 1.6) + pad * 2;
  const g = c.getContext('2d'); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
  g.fillText(text, c.width / 2, c.height / 2);
  e = { c, tw };
  // the fallback face draws until the web font loads: don't keep that one
  if (!document.fonts || document.fonts.check(font)) { labelCache.set(key, e); if (labelCache.size > 256) labelCache.delete(labelCache.keys().next().value); }
  return e;
}

// Which drops get a name: a budget by screen height, the best first, and lesser ones only close by. The rest show a name
// under the mouse and take a click on the item, like Settings > Hide dropped item names (Show every item name: no limit).
const labelRank = (l) => {
  if (!lootLabelAllows(l)) return -1;
  if (l.kind === 'key') return 9;
  if (ORB_COLOR[l.kind]) return 2 + Math.ceil((Number(l.rank) || 1) / 4);
  if (l.kind !== 'item') return 0; // gold, potions
  const it = l.item;
  if (it.type === 'gem') return 3;
  if (it.type !== 'gear') return 3; // other collectible items
  return equipmentTierOf(it);
};
const labelReach = (r) => (r < 0 ? 0 : r < 2 ? 5 : r === 2 ? 9 : 14);
export const labelBudget = (screenH) => clamp(Math.floor(screenH / 48), 8, 20);

function drawLabel(ctx, spr, sx, sy, w, h, hover) {
  ctx.fillStyle = hover ? 'rgba(40,30,80,0.9)' : 'rgba(0,0,0,0.72)';
  ctx.fillRect((sx - w / 2) * G.dpr, (sy - h / 2) * G.dpr, w * G.dpr, h * G.dpr);
  ctx.drawImage(spr.c, Math.round(sx * G.dpr - spr.c.width / 2), Math.round((sy + 1) * G.dpr - spr.c.height / 2));
}

export function drawLootLabels(ctx, world, mouse) {
  const boxes = [], silent = [], hiddenOrbPickups = [], cand = [], labelGrid = new Map();
  const p = world.player, S = G.settings, all = S.allItemNames;
  const labelScale = Math.max(0.8, Math.min(1.35, (Number(S.interfaceFontScale) || 100) / 100));
  const font = `${Math.round(12 * labelScale * G.dpr)}px "Alegreya Sans", sans-serif`;
  const h = 16 * labelScale;
  const candidates = p && world.queryLootRect
    ? world.queryLootRect(p.x - 14, p.y - 14, p.x + 14, p.y + 14, world._labelLootBuffer || (world._labelLootBuffer = []))
    : world.loot;
  for (const l of candidates) {
    if (l._lootRemoved) continue;
    if (l.kind !== 'item' && l.kind !== 'potion' && l.kind !== 'key' && !ORB_COLOR[l.kind] && !(l.kind === 'gold' && l.amount > 0)) continue;
    const dx = p ? p.x - l.x : 0, dy = p ? p.y - l.y : 0, d2 = dx * dx + dy * dy;
    if (d2 > 196) continue;
    if (!lootLabelAllows(l)) {
      l.named = false; l._lootFilterSuppressed = true;
      // Hidden orb labels are still manually targetable. Keep the invisible
      // pickup hitbox separate from `silent`, which may reveal a name on hover.
      if (ORB_COLOR[l.kind]) hiddenOrbPickups.push(l);
      continue;
    }
    l._lootFilterSuppressed = false;
    const d = Math.sqrt(d2);
    const r = labelRank(l);
    if (r < 0 || (!all && d > labelReach(r))) { l.named = false; silent.push(l); continue; }
    l.nameScore = r * 100 - d + (l.named ? 2 : 0); // (a name keeps its place until something clearly better comes along)
    cand.push(l);
  }
  const budget = all ? Infinity : labelBudget(ctx.canvas.height / G.dpr);
  const keep = cand.length > budget ? new Set([...cand].sort((a, b) => b.nameScore - a.nameScore).slice(0, budget)) : null;
  let labelCheckId = 0;
  const eachLabelCell = (x, y, w, visit) => {
    const x0 = Math.floor((x - w / 2) / 48), x1 = Math.floor((x + w / 2) / 48);
    const y0 = Math.floor((y - h / 2) / 24), y1 = Math.floor((y + h / 2) / 24);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (visit(`${cx},${cy}`) === false) return false;
    return true;
  };
  for (const l of cand) { // (in ground order, so the stacks hold still as the hero walks)
    if (keep && !keep.has(l)) { l.named = false; silent.push(l); continue; }
    const [sx, sy0] = camera.tileToScreen(l.x, l.y, 26);
    let sy = sy0, free = false;
    const spr = labelSprite(l.label, l.color, font), w = spr.tw / G.dpr + 10;
    // avoid overlapping labels
    for (let k = 0; k < 8; k++) {
      const id = ++labelCheckId;
      free = true;
      eachLabelCell(sx, sy, w, (cellKey) => {
        const bucket = labelGrid.get(cellKey);
        if (!bucket) return true;
        for (const b of bucket) {
          if (b._checkId === id) continue;
          b._checkId = id;
          if (Math.abs(b.x - sx) < (b.w + w) / 2 && Math.abs(b.y - sy) < h) { free = false; return false; }
        }
        return true;
      });
      if (free) break;
      sy -= h + 1;
    }
    if (!free && !all) { l.named = false; silent.push(l); continue; } // a wall of names reads as nothing: no room, no name
    l.named = true;
    const box = { x: sx, y: sy, w, h, loot: l };
    eachLabelCell(sx, sy, w, (cellKey) => {
      let bucket = labelGrid.get(cellKey);
      if (!bucket) labelGrid.set(cellKey, (bucket = []));
      bucket.push(box);
      return true;
    });
    drawLabel(ctx, spr, sx, sy, w, h, mouse && Math.abs(mouse.x - sx) < w / 2 && Math.abs(mouse.y - sy) < h / 2);
    boxes.push(box);
  }
  // no name: an unseen hit box on the item itself (after the labels: a label under the mouse wins), its name under the mouse
  let shown = !mouse || boxes.some((b) => Math.abs(mouse.x - b.x) < b.w / 2 && Math.abs(mouse.y - b.y) < b.h / 2);
  const z = camera.zoom || 1;
  for (const l of silent) {
    const [gx, gy] = camera.tileToScreen(l.x, l.y, 6);
    const box = { x: gx, y: gy, w: 30 * z, h: 24 * z, loot: l };
    boxes.push(box);
    if (shown || Math.abs(mouse.x - gx) >= box.w / 2 || Math.abs(mouse.y - gy) >= box.h / 2) continue;
    shown = true;
    const [sx, sy] = camera.tileToScreen(l.x, l.y, 26), spr = labelSprite(l.label, l.color, font), w = spr.tw / G.dpr + 10;
    drawLabel(ctx, spr, sx, sy, w, h, true);
  }
  // Labels are a visual preference; they must not remove manual interaction.
  // Automatic pickup still follows its independent category setting.
  for (const l of hiddenOrbPickups) {
    const [x, y] = camera.tileToScreen(l.x, l.y, 6);
    boxes.push({ x, y, w: 30 * z, h: 24 * z, loot: l, invisible: true });
  }
  return boxes;
}

export { clamp, floatText, spawn };
