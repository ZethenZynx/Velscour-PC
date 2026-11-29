export const TREE_CANOPY_OCCLUSION_ALPHA = 0.4;
export const TREE_WHOLE_OCCLUSION_ALPHA = 0.6;

/** Returns whether the visible part of a tree overlaps the player's screen-space body. */
export function treeOccludesPlayer(treeRect, playerRect, canopyBottom = null) {
  if (!treeRect || !playerRect) return false;
  const [left, top, right, bottom] = treeRect;
  const [playerLeft, playerTop, playerRight, playerBottom] = playerRect;
  const visibleBottom = Number.isFinite(canopyBottom) ? Math.min(bottom, canopyBottom) : bottom;
  return left < playerRight && right > playerLeft && top < playerBottom && visibleBottom > playerTop;
}

/** Ease tree opacity toward its target without popping when the player enters/leaves its silhouette. */
export function advanceTreeOcclusionAlpha(current, target, elapsedMs, responseMs = 120) {
  const from = Number.isFinite(current) ? Math.max(0, Math.min(1, current)) : 1;
  const to = Number.isFinite(target) ? Math.max(0, Math.min(1, target)) : 1;
  const dt = Math.max(0, Math.min(250, Number(elapsedMs) || 0));
  if (dt === 0 || responseMs <= 0) return from;
  return from + (to - from) * (1 - Math.exp(-dt / responseMs));
}

export function drawTreeParts(ctx, opacity, drawCanopy, drawTrunk) {
  ctx.save();
  ctx.globalAlpha = opacity;
  drawCanopy();
  ctx.globalAlpha = 1;
  drawTrunk();
  ctx.restore();
}

export function drawWholeTree(ctx, opacity, draw) {
  ctx.save();
  ctx.globalAlpha = opacity;
  draw();
  ctx.restore();
}
