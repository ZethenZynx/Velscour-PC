import assert from 'node:assert/strict';
import { G } from '../../src/state.js';
import { input } from '../../src/core/input.js';
import { controls } from '../../src/game/controls.js';

const saved = { player:G.player, char:G.char, world:G.world, ui:G.ui, paused:G.paused, cine:G.cine, hover:G.hover,
  mouse:{...input.mouse}, pointer:input.lastPointerType, mode:controls.mode, left:controls.leftCombatPress,
  right:controls.rightShiftPress, lastLeft:controls.lastLeftDown, lastRight:controls.lastRightDown };
const player = {
  dead:false, castLock:0.5, channel:null, moveVec:[0,0], moveTarget:null, path:null, attackTarget:null,
  interact:null, lootTarget:null, moving:false, queued:null,
  tryUseSkill(sk, tx, ty, target) {
    if (this.castLock > 0) { this.queued = { sk, tx, ty, target }; return false; }
    return true;
  },
};
G.W=800; G.H=600; G.dpr=1; G.touch=false; G.settings={zoom:1};
G.player=player; G.char={classId:'wizard', bar:Array(15).fill(null), macros:[]};
G.char.bar[0]='wizard.0.0'; G.char.bar[13]='wizard.0.1';
G.world={kind:'dungeon', creatures:[], portals:[], chests:[], npcs:[], interactables:[], worldObjects:[], objectives:[], waystones:[]};
G.ui={modal:false, anyOpen:()=>false}; G.paused=false; G.cine=null; G.hover=null;
input.lastPointerType='mouse'; input.mouse={x:400,y:300,left:false,right:false,leftPressed:false,rightPressed:false,inside:false};
controls.mode='move'; controls.leftCombatPress=false; controls.rightShiftPress=false; controls.lastLeftDown=false; controls.lastRightDown=false;

// Both mouse buttons acquire independent pending casts while an earlier cast is locked.
input.keys.add('ShiftLeft'); input.mouse.left=true; input.mouse.leftPressed=true;
controls.update(1/60);
assert.equal(player.queued.inputButton,'left','LMB tags the cast it queued');
player.queued=null; input.mouse.leftPressed=false; input.mouse.right=true; input.mouse.rightPressed=true;
controls.update(1/60);
assert.equal(player.queued.inputButton,'right','RMB tags its independently queued cast');

// Releasing one button only cancels work owned by that button.
player.queued={sk:{id:'left-pending'},inputButton:'left'};
controls.lastRightDown=true; input.mouse.right=false; input.mouse.rightPressed=false;
controls.update(1/60);
assert.equal(player.queued.inputButton,'left','RMB release preserves LMB-owned queued work');
controls.lastLeftDown=true; input.mouse.left=false; input.mouse.leftPressed=false; input.keys.delete('ShiftLeft');
controls.update(1/60);
assert.equal(player.queued,null,'LMB release clears its pending repeated cast');

// A single click's melee approach is a committed attack order, not a repeated
// attack queue; it continues to range while queued repeats are still cancelled.
controls.mouseAction('right',()=>{ player.attackTarget={sk:{id:'melee'},target:{dead:false}}; });
controls.lastRightDown=true; controls.lastLeftDown=false; input.mouse.right=false;
player.castLock=0.37; controls.update(1/60);
assert.ok(player.attackTarget,'release preserves the committed one-shot melee approach');
assert.equal(player.castLock,0.37,'release does not interrupt an already committed animation');

// Opening a modal interrupts pending mouse work without clearing an unrelated button state.
player.queued={sk:{id:'pending'},inputButton:'left'}; G.ui.modal=true;
input.mouse.right=true; controls.update(1/60);
assert.equal(player.queued,null,'opening a window discards pending mouse-originated casts');

// Explicitly release-cancellable channel abilities terminate; timed channels do not.
player.channel={releaseBehavior:'release',inputButton:'left'};
controls.lastLeftDown=true; input.mouse.left=false; G.ui.modal=false; controls.update(1/60);
assert.equal(player.channel,null,'release-cancellable channels end on the owning button release');
player.channel={releaseBehavior:'duration',inputButton:'left'};
controls.lastLeftDown=true; input.mouse.left=true; controls.update(1/60);
input.mouse.left=false; controls.update(1/60);
assert.equal(player.channel.releaseBehavior,'duration','duration-based channels keep their authored duration');

input.reset();
G.player=saved.player; G.char=saved.char; G.world=saved.world; G.ui=saved.ui; G.paused=saved.paused; G.cine=saved.cine; G.hover=saved.hover;
input.mouse=saved.mouse; input.lastPointerType=saved.pointer; controls.mode=saved.mode; controls.leftCombatPress=saved.left;
controls.rightShiftPress=saved.right; controls.lastLeftDown=saved.lastLeft; controls.lastRightDown=saved.lastRight;
console.log('Mouse attack release ownership and interruption regressions passed.');
