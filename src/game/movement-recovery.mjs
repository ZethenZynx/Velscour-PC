import { developerRecordingActive, recordDeveloperEvent } from '../core/developer-session.js';

/** Clear movement state after collision recovery without bypassing unrelated action locks. */
export function clearInterruptedMovement(entity, { releaseMovementChannel = false } = {}) {
  if (!entity) return false;
  if (entity.isPlayer && developerRecordingActive()) recordDeveloperEvent('player-attack-interruption-cleared', {
    channel: entity.channel?.constructor?.name || null, castLock: Number(entity.castLock) || 0, queuedCast: !!entity.queued,
    attackTarget: !!entity.attackTarget, moving: !!entity.moving, moveTarget: !!entity.moveTarget,
    lootTarget: !!entity.lootTarget, z: Number(entity.z) || 0,
  }, 'movement-input');
  if (releaseMovementChannel && entity.channel?.movementAbility === true) {
    entity.channel = null;
    entity.z = 0;
    entity.leaping = false;
    entity.lunge = 0;
  }
  entity.moving = false;
  entity.moveVec = [0, 0];
  entity.moveTarget = null;
  entity.path = null;
  entity.pathFor = null;
  return true;
}
