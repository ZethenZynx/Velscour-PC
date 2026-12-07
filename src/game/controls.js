// Translates raw input into hero actions.
import { G } from '../state.js';
import { input } from '../core/input.js';
import { camera, screenDirToTile } from '../core/view.js';
import { dist, angleTo } from '../core/util.js';
import { SKILLS, isMovementSkill } from '../data/skills.js';
import { SLOT_KEYS, RMB } from '../data/bar.js';
import { Macros } from './macros.js';
import { isPlayerHostile, isPlayerTargetable, pickPlayerTarget } from './targeting.js';
import { selectInteractableByPointer, portalSpriteHit } from '../core/interactable-hit.js';
import { isUsableInteraction } from './targeted-guards.js';
import { recordDeveloperDiagnosticEvent } from '../core/developer-diagnostics.js';

const chestLike = (object) => !!object && (object.type === 'chest' || object.chestType || object.completionChestId || object.rare != null || object.rich != null || object.markBonusChest);

function creatureAt(sx, sy) {
  const w = G.world;
  return pickPlayerTarget(w?.creatures, sx, sy);
}

function interactableAt(tx, ty, sx, sy) {
  const w = G.world;
  const usable = isUsableInteraction;
  const project = (x, y, z) => camera.tileToScreen(x, y, z);
  const candidates = [];
  const add = (object, kind) => {
    if (!usable(object) || object.hidden || object.opened || object.inert) return;
    candidates.push({ object, kind });
  };
  // Use the actual click region for each visible object. In particular, an NPC
  // bounding box no longer steals every click in that box from a nearby chest.
  for (const n of w.npcs || []) add(n, 'npc');
  for (const c of w.chests || []) {
    if (!isUsableInteraction(c) || c.opened || c.hidden || c.inert) continue;
    add(c, chestLike(c) ? 'chest' : (c.sbox ? 'npc' : 'world'));
  }
  for (const p of w.portals || []) {
    add(p, 'portal');
  }
  for (const object of [...(w.interactables || []), ...(w.worldObjects || []), ...(w.objectives || []), ...(w.waystones || [])]) {
    if (object?.sbox) add(object, 'npc');
    else add(object, 'world');
  }
  return selectInteractableByPointer(candidates, sx, sy, camera.zoom, project,
    (x, y) => camera.toScreen(x, y), [tx, ty]);
}

function lootAt(sx, sy) {
  for (const b of G.lootBoxes || []) if (Math.abs(sx - b.x) < b.w / 2 && Math.abs(sy - b.y) < b.h / 2) return b.loot;
  return null;
}

/** A held attack must not repeat a dash. Resume the class's first ordinary
 * attack skill after movement instead, while preserving normal assigned skills. */
export function heldRepeatSkill(char, selected = SKILLS[char?.bar?.[0]]) {
  if (!selected || !isMovementSkill(selected)) return selected || null;
  const basic = SKILLS[`${char?.classId}.0.0`];
  return basic && !isMovementSkill(basic) ? basic : null;
}

export const controls = {
  holdLeft: 0,
  leftCombatPress: false,
  rightShiftPress: false,
  lastLeftDown: false,
  lastRightDown: false,

  /** Tag only pending work created by this mouse action; committed casts finish normally. */
  mouseAction(button, action) {
    const p = G.player;
    const queued = p?.queued, attackTarget = p?.attackTarget, channel = p?.channel;
    const result = action();
    if (p?.queued && p.queued !== queued) p.queued.inputButton = button;
    if (p?.attackTarget && p.attackTarget !== attackTarget) p.attackTarget.inputButton = button;
    if (p?.channel && p.channel !== channel && p.channel.releaseBehavior === 'release') p.channel.inputButton = button;
    return result;
  },

  cancelMouseIntent(button) {
    const p = G.player;
    if (!p) return;
    if (p.queued?.inputButton === button) p.queued = null;
    if (p.attackTarget?.inputButton === button) {
      p.attackTarget = null;
      p.moveTarget = null;
      p.path = null;
    }
    if (p.channel?.inputButton === button && p.channel.releaseBehavior === 'release') {
      p.channel = null;
    }
  },

  /** Use the skill on bar slot i. */
  useSlot(i, at) {
    const id = G.char.bar[i];
    if (id && SKILLS[id]) this.castSkill(SKILLS[id], at);
  },
  /** Cast a skill aimed at the mouse or at an explicit tile.
   *  True if it went off (game/macros.js moves on to the next skill). */
  castSkill(sk, at) {
    const p = G.player;
    if (!p || p.dead || G.ui.modal || !sk) return false;
    let tx, ty, target = null;
    if (at) { [tx, ty] = at; target = isPlayerHostile(G.hover) ? G.hover : null; }
    else {
      [tx, ty] = camera.screenToTile(input.mouse.x, input.mouse.y);
      target = G.hover && G.hover.team !== 'player' ? G.hover : null;
    }
    if (['blink', 'dash', 'leap'].includes(sk.kind)) {
      Macros.clearKeep();
    }
    if (sk.kind === 'melee' && target && !at) return p.tryUseSkill(sk, target.x, target.y, target);
    return p.tryUseSkill(sk, tx, ty, null);
  },

  update(dt) {
    const p = G.player, w = G.world;
    if (!p || !w) return;
    const ui = G.ui;
    const blocked = ui.modal || G.paused || G.cine;
    // ---- hover
    const mouse = input.mouse;
    const useMouse = input.lastPointerType === 'mouse';
    G.hover = useMouse && mouse.inside ? creatureAt(mouse.x, mouse.y) : null;
    if (G.hover && G.hover.team === 'player') G.hover = null;
    if (this.lastLeftDown && !mouse.left) this.cancelMouseIntent('left');
    if (this.lastRightDown && !mouse.right) this.cancelMouseIntent('right');
    this.lastLeftDown = !!mouse.left;
    this.lastRightDown = !!mouse.right;
    if (p.dead || blocked) {
      this.leftCombatPress = false; this.rightShiftPress = false;
      // Opening a window interrupts mouse-originated queued attacks and pursuits,
      // while keyboard/macro work and already committed animations remain intact.
      this.cancelMouseIntent('left'); this.cancelMouseIntent('right');
      p.moveVec = [0, 0]; p.moveTarget = null; p.path = null; p.attackTarget = null; p.interact = null; p.moving = false; input.endFrame(); return;
    }

    // ---- direct movement (WASD / joystick)
    let mx = 0, my = 0;
    if (!ui.anyOpen()) {
      if (input.down('KeyW') || input.down('ArrowUp')) my -= 1;
      if (input.down('KeyS') || input.down('ArrowDown')) my += 1;
      if (input.down('KeyA') || input.down('ArrowLeft')) mx -= 1;
      if (input.down('KeyD') || input.down('ArrowRight')) mx += 1;
    }
    let mag = Math.hypot(mx, my);
    if (mag > 0.15) {
      let [tx, ty] = screenDirToTile(mx, my);
      const l = Math.hypot(tx, ty);
      const k = Math.min(1, mag) / (l || 1);
      p.moveVec = [tx * k, ty * k];
    } else p.moveVec = [0, 0];

    // ---- aim point for channels / whirlwind
    if (mouse.inside) p.aim = camera.screenToTile(mouse.x, mouse.y);

    // ---- mouse
    if (!mouse.left) this.leftCombatPress = false;
    if (!mouse.right) this.rightShiftPress = false;
    if (useMouse) {
      const [tx, ty] = camera.screenToTile(mouse.x, mouse.y);
      const shift = input.down('ShiftLeft') || input.down('ShiftRight');
      if (mouse.leftPressed) {
        this.cancelMouseIntent('left');
        this.holdLeft = 0;
        // Lock the press's intent at mouse-down. Modifier changes and loot labels
        // under the cursor must not turn an ongoing combat press into pickup.
        this.leftCombatPress = shift;
        if (shift) {
          // Shift-click is an explicit combat command: cancel any prior loot walk
          // before choosing the primary target or firing at the cursor.
          p.lootTarget = null; p.interact = null; p.moveTarget = null; p.path = null; p.attackTarget = null;
          this.mode = 'attack';
          if (isPlayerTargetable(G.hover)) this.mouseAction('left', () => this.attack(G.hover, tx, ty));
          else this.mouseAction('left', () => this.useSlot(0, [tx, ty]));
        } else {
          const project = (x, y, z) => camera.tileToScreen(x, y, z);
          const loot = lootAt(mouse.x, mouse.y);
          const it = interactableAt(tx, ty, mouse.x, mouse.y);
          if (it && (it.type === 'chest' || it.chestType || it.completionChestId || it.rare != null || it.rich != null)) {
            recordDeveloperDiagnosticEvent('chest-interaction-target-selected', {
              chestId:it.id || it.endgameChestId || it.completionChestId || null,
              chestType:it.chestType || it.type || 'treasure', environment:G.world?.biome?.id || null,
              variant:G.world?.environmentVariant || null, depth:G.world?.depth || null,
              chestPosition:[it.x,it.y], pointerTile:[tx,ty], pointerScreen:[mouse.x,mouse.y],
              overlappingPortal:(G.world?.portals || []).some((portal) => portal !== it && portalSpriteHit(portal, mouse.x, mouse.y, camera.zoom, project)),
            }, 'debug');
          }
          // A clicked chest or portal wins over a nearby loot-label hitbox only
          // where its actual visible interaction region was selected.
          const selectedPortal = (G.world?.portals || []).includes(it);
          if (it && (selectedPortal || it.type === 'chest' || it.chestType || it.completionChestId || it.rare != null || it.rich != null)) {
            this.mode = 'interact'; p.attackTarget = null; p.lootTarget = null; p.interact = it;
          }
          else if (loot) { p.lootTarget = loot; p.interact = null; p.attackTarget = null; p.setMoveTarget(loot.x, loot.y); this.mode = 'loot'; }
          // A visible hostile body owns its click even when a chest, portal, trap,
          // or decoration overlaps it. Interactables remain clickable elsewhere.
          else if (isPlayerTargetable(G.hover)) { this.mode = 'attack'; this.leftCombatPress = true; this.mouseAction('left', () => this.attack(G.hover, tx, ty)); }
          else if (it) { this.mode = 'interact'; p.attackTarget = null; p.interact = it; }
          else { this.mode = 'move'; p.attackTarget = null; p.interact = null; p.setMoveTarget(tx, ty); }
        }
      } else if (mouse.left) {
        this.holdLeft += dt;
        if (this.leftCombatPress) {
          if (this.mode === 'attack' && p.castLock <= 0 && !p.attackTarget) {
            const selected = SKILLS[G.char.bar[0]];
            if (isMovementSkill(selected)) {
              if (!p.channel) this.mouseAction('left', () => this.repeatHeldAttack(tx, ty, 0));
            } else if (isPlayerHostile(G.hover)) this.mouseAction('left', () => this.attack(G.hover, tx, ty));
            else this.mouseAction('left', () => this.useSlot(0, [tx, ty]));
          }
        } else {
          if (this.mode === 'move' && this.holdLeft > 0.12) {
            if (isPlayerHostile(G.hover) && this.holdLeft > 0.4) { this.mode = 'attack'; this.leftCombatPress = true; }
            else if (!p.moveTarget || dist(p.moveTarget[0], p.moveTarget[1], tx, ty) > 0.6) p.setMoveTarget(tx, ty);
          } else if (this.mode === 'attack' && p.castLock <= 0 && !p.attackTarget) {
            const selected = SKILLS[G.char.bar[0]];
            if (isMovementSkill(selected)) {
              if (!p.channel) this.mouseAction('left', () => this.repeatHeldAttack(tx, ty, 0));
            } else if (isPlayerHostile(G.hover)) this.mouseAction('left', () => this.attack(G.hover, tx, ty));
            else this.mouseAction('left', () => this.useSlot(0, [tx, ty]));
          }
        }
      }
      const id = G.char.bar[RMB];
      const sk = id && SKILLS[id];
      const repeatRight = mouse.right && p.castLock <= 0 && (!isMovementSkill(sk) || this.rightShiftPress);
      if (mouse.rightPressed || repeatRight) {
        if (mouse.rightPressed) { this.cancelMouseIntent('right'); this.rightShiftPress = shift; }
        if (id) {
          if (this.rightShiftPress) { p.lootTarget = null; p.interact = null; p.moveTarget = null; p.path = null; p.attackTarget = null; this.mode = 'attack'; }
          p.moveTarget = null;
          if (repeatRight && this.rightShiftPress && isMovementSkill(sk)) {
            if (!p.channel) this.mouseAction('right', () => this.repeatHeldAttack(tx, ty, RMB));
          } else this.mouseAction('right', () => this.useSlotAt(RMB, tx, ty));
        }
      }
    }

    // ---- macros (their keys, the queue, Keep up), then number keys & potions
    Macros.tick(dt);
    SLOT_KEYS.forEach((k, i) => {
      const id = G.char.bar[i];
      const sk = id && SKILLS[id];
      if (k && (input.consume(k) || (input.down(k) && p.castLock <= 0 && !isMovementSkill(sk)))) this.useSlot(i);
    });
    if (input.consume('KeyZ')) p.usePotion('hp');
    if (input.consume('KeyX')) p.usePotion('mp');
    if (input.consume('KeyR')) p.usePotion('rejuv');
    if (input.consume('KeyV')) p.usePotion('fury');

    input.endFrame();
  },

  useSlotAt(i, tx, ty) {
    const id = G.char.bar[i];
    const sk = id && SKILLS[id];
    if (!sk) return;
    const target = isPlayerHostile(G.hover) ? G.hover : null;
    if (sk.kind === 'melee' && target) G.player.tryUseSkill(sk, target.x, target.y, target);
    else G.player.tryUseSkill(sk, tx, ty, null);
  },

  attack(target, tx, ty) {
    const p = G.player;
    const id = G.char.bar[0];
    const sk = id && SKILLS[id];
    p.interact = null; p.moveTarget = null; p.path = null;
    if (!sk) return;
    if (isMovementSkill(sk)) {
      // A direct enemy click still means "move toward this cursor point" for directional skills.
      // Keep the sampled cursor coordinates and never pass the hovered enemy as a steering target.
      p.tryUseSkill(sk, tx, ty, null);
      return;
    }
    if (sk.kind === 'melee') p.tryUseSkill(sk, target.x, target.y, target);
    else p.tryUseSkill(sk, target ? target.x : tx, target ? target.y : ty, target);
    p.face(angleTo(p.x, p.y, target.x, target.y));
  },

  repeatHeldAttack(tx, ty, slot = 0) {
    const p = G.player, id = G.char?.bar?.[slot], selected = id && SKILLS[id];
    const sk = heldRepeatSkill(G.char, selected);
    if (!p || !sk) return false;
    const target = isPlayerTargetable(G.hover) ? G.hover : null;
    return sk.kind === 'melee' && target
      ? p.tryUseSkill(sk, target.x, target.y, target)
      : p.tryUseSkill(sk, target ? target.x : tx, target ? target.y : ty, target);
  },
};
