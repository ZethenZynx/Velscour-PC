// Exercise the real Dash update and TileMap sweep against walls at varied angles.
// Run: node tools/tests/dash_wall_termination.mjs
import assert from 'node:assert/strict';
import { TileMap } from '../../src/world/map.js';
import { Dash } from '../../src/game/hazards.js';
import { beginDeveloperSession, clearDeveloperSession, developerSessionReport } from '../../src/core/developer-session.js';
import { G } from '../../src/state.js';
import { input } from '../../src/core/input.js';
import { controls } from '../../src/game/controls.js';
import { CLASS_SKILLS, SKILLS, isMovementSkill } from '../../src/data/skills.js';

function mapWithWall(w = 18, h = 14, wallX = 8) {
  const map = new TileMap(w, h);
  map.t.fill(1);
  for (let y = 0; y < h; y++) map.block[y * w + wallX] = 1;
  return map;
}
function player(map, x, y, r = 0.3) {
  return { x, y, r, isPlayer: true, team: 'player', classId: 'ranger', z: 0,
    channel: null, moving: false, invuln: 0, face() {}, world: null };
}
function beginDash(map, actor, ang, len, options = {}) {
  const world = { map, hostiles: () => [] };
  actor.world = world;
  const dash = new Dash({ world, src: actor, ang, len, speed: options.speed || 16,
    n: options.n || 1, dmg: [1, 1], el: 'phys', fx: 'physical', o: { sk: 'ranger.test' } });
  return { world, dash };
}

// A direct dash stops at the closest full-body-safe point, ends immediately,
// and never transfers movement onto the wall's tangent.
{
  beginDeveloperSession({ test: 'dash wall collision' });
  const map = mapWithWall(), actor = player(map, 6.5, 5.5);
  const { dash } = beginDash(map, actor, 0, 6);
  const before = [actor.x, actor.y];
  assert.equal(dash.update(0.2), false, 'a dash terminates on its first blocked movement step');
  assert.equal(actor.channel, null, 'the movement lock is released on obstacle contact');
  assert.equal(actor.moving, false, 'the movement animation state is cleared');
  assert.ok(map.positionFree(actor, actor.x, actor.y), 'the actor ends at a body-safe collision point');
  assert.ok(actor.x > before[0] && actor.x < 8 - 0.22, 'the sweep reaches the wall without crossing it');
  assert.equal(actor.y, before[1], 'a wall hit does not slowly drag the actor along the wall');
  const events = developerSessionReport().timeline;
  const start = events.find((event) => event.type === 'player-movement-ability-started');
  const stop = events.find((event) => event.type === 'player-movement-ability-terminated');
  assert.ok(start, 'the shared diagnostics recording captures movement ability activation');
  assert.equal(stop?.details?.terminationReason, 'obstacle', 'abnormal termination records the obstacle cause');
  assert.ok(Array.isArray(stop?.details?.collisionNormal), 'collision diagnostics include the surface normal');
  assert.equal(stop?.details?.activeState?.channel, 'Dash', 'termination captures the movement lock before cleanup');
  assert.ok(stop?.details?.wallSlideDistance === 0, 'diagnostics record that the dash did not slide along the wall');
  assert.equal(stop?.details?.controlRestored, true, 'collision diagnostics confirm the movement channel was released');
  clearDeveloperSession();
}

// Exercise the actual controls update path: holding attack during the Dash does
// not repeat it, then the ordinary class attack resumes on the next eligible frame.
{
  const classId = 'paladin', dashSkill = CLASS_SKILLS[classId].find(isMovementSkill);
  const basic = SKILLS[`${classId}.0.0`], casts = [];
  const saved = { player: G.player, char: G.char, world: G.world, ui: G.ui, paused: G.paused, cine: G.cine,
    hover: G.hover, mouse: { ...input.mouse }, pointer: input.lastPointerType, mode: controls.mode, combat: controls.leftCombatPress };
  G.char = { classId, bar: [dashSkill.id] };
  G.world = { creatures: [], portals: [], npcs: [], chests: [] };
  G.ui = { modal: false, anyOpen: () => false }; G.paused = false; G.cine = false;
  G.player = { dead: false, castLock: 0, channel: { constructor: { name: 'Dash' } },
    tryUseSkill(skill) { casts.push(skill.id); return true; } };
  controls.mode = 'attack'; controls.leftCombatPress = true;
  input.mouse = { x: 0, y: 0, left: true, right: false, leftPressed: false, rightPressed: false, inside: false };
  input.lastPointerType = 'mouse';
  controls.update(1 / 60);
  assert.deepEqual(casts, [], 'holding attack does not queue or repeat the active dash');
  G.player.channel = null;
  controls.update(1 / 60);
  assert.deepEqual(casts, [basic.id], 'holding attack resumes the class basic skill after the dash ends');
  G.player = saved.player; G.char = saved.char; G.world = saved.world; G.ui = saved.ui;
  G.paused = saved.paused; G.cine = saved.cine; G.hover = saved.hover;
  input.mouse = saved.mouse; input.lastPointerType = saved.pointer;
  controls.mode = saved.mode; controls.leftCombatPress = saved.combat;
}

// Diagonal impacts terminate too; unobstructed diagonal movement remains aligned.
for (const angle of [Math.PI / 4, Math.PI * 0.62, Math.PI * 1.4]) {
  const map = mapWithWall(), actor = player(map, Math.cos(angle) > 0 ? 6.5 : 9.5, 4.5), { dash } = beginDash(map, actor, angle, 7);
  const start = [actor.x, actor.y];
  dash.update(0.3);
  assert.equal(actor.channel, null, `angle ${angle} releases the dash channel when blocked`);
  assert.ok(map.positionFree(actor, actor.x, actor.y), `angle ${angle} retains a valid body footprint`);
  const dx = actor.x - start[0], dy = actor.y - start[1];
  assert.ok(Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle)) < 0.02,
    `angle ${angle} follows the original vector instead of wall-sliding`);
}

// Parameterized angle sweep catches wall corners and unusual diagonal samples.
for (let i = 0; i <= 120; i++) {
  const angle = -1.3 + i * (2.6 / 120), map = mapWithWall(18, 20), actor = player(map, 6.5, 10);
  const { dash } = beginDash(map, actor, angle, 8);
  const start = [actor.x, actor.y];
  assert.equal(dash.update(0.5), false, `seeded angle sweep ${i} terminates at the wall`);
  assert.ok(map.positionFree(actor, actor.x, actor.y), `seeded angle sweep ${i} ends with a valid collision footprint`);
  assert.ok(actor.x < 8 - 0.22, `seeded angle sweep ${i} cannot cross the wall`);
  const dx = actor.x - start[0], dy = actor.y - start[1];
  assert.ok(Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle)) < 0.02,
    `seeded angle sweep ${i} ends on its intended straight path`);
}

// A dash parallel to a wall is not falsely stopped.
{
  const map = mapWithWall(), actor = player(map, 7.5, 2.5), { dash } = beginDash(map, actor, Math.PI / 2, 1);
  assert.equal(dash.update(0.04), true, 'an unobstructed parallel dash remains active while traveling');
  for (let i = 0; i < 8 && actor.channel; i++) dash.update(0.04);
  assert.equal(actor.channel, null, 'a parallel dash ends at its intended distance');
  assert.ok(actor.y > 3.45, 'the valid parallel movement completes');
  assert.ok(map.positionFree(actor, actor.x, actor.y));
}

// Closed progression gates are collision geometry for Dash, including at a corner.
{
  const map = mapWithWall();
  map.castleGateLocked = true;
  map.castleGateTiles = [5 * map.w + 8];
  const actor = player(map, 7.5, 5.5), { dash } = beginDash(map, actor, 0, 4);
  assert.equal(dash.update(0.2), false, 'a locked gate terminates the dash at contact');
  assert.ok(map.positionFree(actor, actor.x, actor.y));
  assert.ok(actor.x < 8 - 0.22, 'a locked gate cannot be crossed by an ability dash');
}

// Multiple segments preserve their total intended distance and have a hard time bound.
for (const dt of [1 / 240, 1 / 60, 0.1]) {
  const map = new TileMap(30, 12); map.t.fill(1);
  const actor = player(map, 3.5, 5.5), { dash } = beginDash(map, actor, 0, 4, { n: 2 });
  let frames = 0, active = true;
  while (active && frames < 200) { active = dash.update(dt); frames++; }
  assert.equal(active, false, `two-segment dash terminates at dt=${dt}`);
  assert.equal(actor.channel, null);
  assert.ok(Math.abs(actor.x - 7.5) < 0.02, `total dash distance is preserved at dt=${dt}`);
  assert.ok(dash.t <= dash.maxDuration + dt, `duration remains bounded at dt=${dt}`);
  assert.ok(frames < 200, 'dash cannot stay active indefinitely');
  assert.ok(map.positionFree(actor, actor.x, actor.y));
}

// Partial and zero progress both release control without clearing legitimate cooldowns.
{
  const map = mapWithWall(), actor = player(map, 7.75, 5.5);
  actor.cooldowns = { dash: 3.5 }; actor.castLock = 0.2;
  const { dash } = beginDash(map, actor, 0, 4);
  assert.equal(dash.update(0.05), false, 'zero-progress collision ends immediately');
  assert.equal(actor.channel, null);
  assert.equal(actor.cooldowns.dash, 3.5, 'normal termination does not reset cooldowns');
  assert.equal(actor.castLock, 0.2, 'normal termination preserves the legitimate cast lock');
}

console.log('dash_wall_termination.mjs: all checks passed');
