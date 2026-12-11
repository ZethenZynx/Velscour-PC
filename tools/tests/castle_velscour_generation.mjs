import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BIOME_BY_ID, BONE_BLOOD_SHADOW_SPIRE_FLOORS, BONE_BLOOD_SHADOW_SPIRES_BIOME, CAMPAIGN_SPECIAL_DEPTHS, ENDGAME_POOL_VERSION, biomesForDepth, biomeChoices, drawBiome, migrateSavedEndgameRotation, syncSavedEndgamePool, takeBiome } from '../../src/data/biomes.js';
import { phobosToken } from '../../src/data/phobosfamily.js';
import { WINGS, placeLayout, wingOf } from '../../src/data/phobos.js';
import { REGIONS, regionOf } from '../../src/game/regions.js';
import { castleFloorAtDepth, selectedCastleFloor } from '../../src/game/regions/castle_velscour.js';
import { WING_RAIDS, VELSCOUR_RAIDS } from '../../src/game/phobosraids.js';
import { SIGS, SIG_NAMES, PASSIVES } from '../../src/game/raidsigs.js';
import { ART_BY_ID } from '../../src/data/bestiary.js';
import { MECHS } from '../../src/game/phobosbosses.js';
import { G } from '../../src/state.js';
import { spawnHeresyEncounters } from '../../src/game/heresies.js';
import { selectInteractableByPointer } from '../../src/core/interactable-hit.js';

const pack = JSON.parse(readFileSync(new URL('../../assets/tiles/ph_keep/pack.json', import.meta.url), 'utf8'));
const families = Object.keys(pack.walls);
const tileset = {
  floors: pack.floors.map((f) => ({ ...f })), bases: [0], features: [], families,
  walls: Object.fromEntries(families.map((family) => [family, Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 1, [[]]]))])),
  scatter: [], k: 1, arches: pack.arches, archSpan: pack.archSpan, doors: pack.doors, pack: 'ph_keep',
};
const depth = 101, biome = BIOME_BY_ID.castle_velscour, region = REGIONS.castle_velscour;
const compositeSpire = BIOME_BY_ID.bone_blood_shadow_spires, spireSelection = {};
assert.equal(compositeSpire.name, 'The Bone, Blood and Shadow Spires');
const firstSpire = selectedCastleFloor(compositeSpire, 82, spireSelection);
assert.ok(firstSpire >= 82 && firstSpire <= 90);
assert.equal(selectedCastleFloor(compositeSpire, 82, spireSelection), firstSpire, 'the chosen variant is stable through load and generation');
const secondSpire = selectedCastleFloor(compositeSpire, 94, spireSelection);
assert.ok(secondSpire >= 82 && secondSpire <= 90 && secondSpire !== firstSpire, 'consecutive campaign appearances avoid repeating the same variant');
assert.deepEqual(BONE_BLOOD_SHADOW_SPIRE_FLOORS, [82,83,84,85,86,87,88,89,90]);
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[82].biomeId, BONE_BLOOD_SHADOW_SPIRES_BIOME.id);
assert.equal(CAMPAIGN_SPECIAL_DEPTHS[94], undefined);
assert.equal(Array.from({ length: 100 }, (_, i) => biomesForDepth(i + 1)).flat().filter((id) => id === BONE_BLOOD_SHADOW_SPIRES_BIOME.id).length, 1,
  'the consolidated Spires dungeon occupies exactly one Act IV campaign entry');
assert.ok(!biomesForDepth(depth).includes(BONE_BLOOD_SHADOW_SPIRES_BIOME.id));
const originalVariantRandom = Math.random, selectedVariants = new Set();
try {
  for (let i = 0; i < BONE_BLOOD_SHADOW_SPIRE_FLOORS.length; i++) {
    Math.random = () => i / BONE_BLOOD_SHADOW_SPIRE_FLOORS.length;
    selectedVariants.add(selectedCastleFloor(compositeSpire, 82, {}));
  }
} finally { Math.random = originalVariantRandom; }
assert.deepEqual([...selectedVariants].sort((a, b) => a - b), [...BONE_BLOOD_SHADOW_SPIRE_FLOORS], 'all nine Spires variants can be selected by the Act IV composite');
assert.ok(region, 'Castle Velscour is registered in the production region registry');
assert.equal(castleFloorAtDepth(101), 1);
assert.equal(castleFloorAtDepth(200), 100);
assert.equal(castleFloorAtDepth(201), 1, 'Castle configurations cycle on Infinite Endgame depth without adding a new progression track');
assert.ok(!biomesForDepth(depth).includes(biome.id), 'the generic Castle Velscour entry is not weighted in Infinite Endgame');
assert.ok(biomesForDepth(depth).filter((id) => id.startsWith('castle_velscour_floor_')).length === 91, 'the 91 non-spire Castle floors remain individually identified in Infinite Endgame');
assert.ok([82,83,84,85,86,87,88,89,90].every((floor) => !biomesForDepth(depth).includes(`castle_velscour_floor_${String(floor).padStart(3, '0')}`)), 'Castle floors 82–90 are removed from Infinite Endgame');
assert.ok(!biomesForDepth(100).includes(biome.id), 'Castle Velscour is not in campaign progression');
const staleRotation = { biomeBag: ['castle_velscour_floor_082', 'castle_velscour_floor_090', 'bone_blood_shadow_spires', 'catacombs'], biomeBagRegistryTokens: [], endgamePoolVersion: 10 };
syncSavedEndgamePool(staleRotation, biomesForDepth(depth));
assert.ok(!staleRotation.biomeBag.some((id) => /^(?:castle_velscour_floor_08[2-9]|castle_velscour_floor_090|bone_blood_shadow_spires)$/.test(id)),
  'saved rotation pools cannot restore campaign-only Spires floor IDs or their composite');
const loadedStaleSave = {
  depth, nextBiome: 'castle_velscour_floor_085',
  biomeBag: ['castle_velscour_floor_082', 'castle_velscour_floor_090', 'catacombs'],
  biomeBagRegistryTokens: [], endgamePoolVersion: 10,
  greedPortalDestinations: { [depth]: 'castle_velscour_floor_089', [depth + 1]: 'catacombs' },
  greedAffixPreview: { depth, environment: 'bone_blood_shadow_spires', ids: ['fire'] },
};
assert.equal(migrateSavedEndgameRotation(loadedStaleSave), true, 'loading an existing save actively refreshes retired Endgame rotation caches');
const eligibleEndgame = new Set(biomesForDepth(depth));
assert.ok(eligibleEndgame.has(loadedStaleSave.nextBiome), 'a retired saved next dungeon is replaced with an eligible dungeon');
assert.ok(loadedStaleSave.biomeBag.every((id) => eligibleEndgame.has(id)), 'the saved random rotation retains only currently eligible dungeons');
assert.ok(!Object.values(loadedStaleSave.greedPortalDestinations).some((id) => /castle_velscour_floor_08[2-9]|castle_velscour_floor_090|bone_blood_shadow_spires/.test(id)),
  'cached portal choices cannot restore retired Spires variants');
assert.ok(eligibleEndgame.has(loadedStaleSave.greedAffixPreview.environment), 'a saved affix preview cannot point at a retired Spires variant');
for (const spire of BONE_BLOOD_SHADOW_SPIRE_FLOORS) {
  const stale = { depth, nextBiome: `castle_velscour_floor_${String(spire).padStart(3, '0')}`, biomeBag: [`castle_velscour_floor_${String(spire).padStart(3, '0')}`] };
  migrateSavedEndgameRotation(stale);
  assert.ok(eligibleEndgame.has(stale.nextBiome), `saved Castle Spires floor ${spire} is replaced during load migration`);
  assert.ok(!stale.biomeBag.includes(`castle_velscour_floor_${String(spire).padStart(3, '0')}`), `saved Castle Spires floor ${spire} is removed from its rotation`);
}

function reachableWithLinks(gen) {
  const map = gen.map;
  const links = (gen.leaps || []).filter((l) => map.circleFree(l.x, l.y, 0.24) && map.circleFree(l.tx, l.ty, 0.24));
  const reach = map.movementReachable(gen.start, 0.24);
  let changed = true;
  for (let pass = 0; pass <= links.length && changed; pass++) {
    changed = false;
    for (const link of links) {
      const from = map.tileIdx(link.x, link.y), to = map.tileIdx(link.tx, link.ty);
      if (reach[from] && !reach[to]) {
        const next = map.movementReachable([link.tx, link.ty], 0.24);
        for (let i = 0; i < reach.length; i++) if (next[i] && !reach[i]) { reach[i] = 1; changed = true; }
      }
    }
  }
  return reach;
}

const layouts = new Set(), wings = new Set(), generated = [];
const familyTokens = [...new Set(biomesForDepth(depth).map(phobosToken))].sort();
const forcedCastle = (id) => ({ biomeBag: [id], biomeBagRegistryTokens: familyTokens, endgamePoolVersion: ENDGAME_POOL_VERSION, sheerEndgamePoolVersion: ENDGAME_POOL_VERSION, lastBiome: familyTokens.find((token) => token !== id) || null });
for (let floor = 1; floor <= 100; floor++) {
  const id = `castle_velscour_floor_${String(floor).padStart(3, '0')}`, floorBiome = BIOME_BY_ID[id];
  assert.ok(floorBiome && regionOf(floorBiome) === region, `Castle floor ${floor} resolves to the existing production region`);
  const endgameEligible = floor < 82 || floor > 90;
  const autoCharacter = forcedCastle(id);
  if (endgameEligible) assert.equal(drawBiome(autoCharacter, depth), id, `Castle configuration ${floor} is selectable from town`);
  else assert.notEqual(drawBiome(autoCharacter, depth), id, `Castle configuration ${floor} is not selectable in Infinite Endgame`);
  const exitCharacter = forcedCastle(id);
  const cards = biomeChoices(exitCharacter, depth, 3);
  assert.equal(cards.includes(id), endgameEligible, `Castle configuration ${floor} exit eligibility matches the approved pool`);
  takeBiome(exitCharacter, id, depth);
  const gen = region.generate(depth, floorBiome, (floor * 0x9e3779b1) >>> 0, tileset);
  assert.equal(gen.castleFloor, floor, `floor ${floor} retains its authored configuration identity`);
  assert.ok(gen.castleWing && WINGS.some((w) => w.id === gen.castleWing), `floor ${floor} maps to a registered wing`);
  const bosses = gen.spawns.filter((s) => s.rank === 'boss' || s.rank === 'raid');
  assert.equal(bosses.length, 1, `floor ${floor} has one completion boss`);
  assert.equal(gen.accessibility?.validated, true, `floor ${floor} passed the runtime movement validator`);
  assert.equal(gen.leaps.length, 0, `Castle floor ${floor} has no launch traversal triggers`);
  const footReach = gen.map.movementReachable(gen.start, 0.24);
  assert.ok(gen.map.movementCanReach(gen.start, gen.exit, 0.24, footReach), `floor ${floor} exit is reachable by continuous walking`);
  if (['spires', 'bridges', 'outerstair', 'leaps'].includes(gen.castleLayout)) {
    const unreachableSpawns = gen.spawns.filter((spawn) => !gen.map.movementCanReach(gen.start, [spawn.x, spawn.y], 0.24, footReach));
    const unreachableChests = gen.chests.filter((chest) => !gen.map.movementCanReach(gen.start, [chest.x, chest.y], 0.24, footReach));
    assert.deepEqual(unreachableSpawns, [], `floor ${floor} ${gen.castleLayout} enemy routes are reachable on foot`);
    assert.deepEqual(unreachableChests, [], `floor ${floor} ${gen.castleLayout} chests are reachable on foot`);
  }
  if (gen.spires) {
    assert.ok(gen.spires.bridges.length > 0, `Spire floor ${floor} retains its bridge architecture`);
    assert.ok(gen.spires.bridges.every((bridge) => bridge.kind === 'bridge' && bridge.gap === 0), `Spire floor ${floor} has continuous physical stone bridges`);
    for (const bridge of gen.spires.bridges) {
      for (let s = bridge.s0 + 1; s < bridge.s1 - 1; s += 1) {
        const p = [gen.spires.X1 - s, gen.spires.YC];
        assert.ok(gen.map.circleFree(...p, 0.24), `floor ${floor} bridge deck is physically walkable across s=${s}`);
        assert.ok(Math.abs(gen.spires.rb.h(s + 1) - gen.spires.rb.h(s)) <= 0.12, `floor ${floor} bridge elevation is a gradual walkable grade`);
      }
    }
    for (const stair of gen.spires.towers.filter((tower) => tower.kind === 'helix')) {
      assert.ok(gen.map.movementCanReach(gen.start, [gen.spires.X1 - (stair.s0 + 2), gen.spires.YC], 0.24, footReach), `floor ${floor} stair foot is reachable on foot`);
      assert.ok(gen.map.movementCanReach(gen.start, [gen.spires.X1 - (stair.s1 - 2), gen.spires.YC], 0.24, footReach), `floor ${floor} stair crown is reachable on foot`);
      for (let s = stair.s0 + 1; s < stair.s1 - 1; s += 1) assert.ok(Math.abs(gen.spires.rb.h(s + 1) - gen.spires.rb.h(s)) <= 0.24, `floor ${floor} stair has a continuous elevation transition`);
    }
  }
  const boss = bosses[0];
  const bossPosition = boss.rank === 'raid' ? [boss.x + 4, boss.y] : [boss.x, boss.y];
  assert.ok(gen.map.movementCanReach(gen.start, bossPosition, 0.24, reachableWithLinks(gen)), `floor ${floor} boss is reachable by its walk/leap routes`);
  if (boss.rank === 'raid') {
    assert.ok(gen.castleRaidTemplate?.phases?.length === 4, `floor ${floor} raid has four configured phases`);
    assert.ok(gen.castleRaidTemplate.art.every((id) => ART_BY_ID[id]), `floor ${floor} raid artwork is registered`);
    assert.ok(gen.castleRaidTemplate.phases.every((p) => Object.keys(p.pool).every((key) => key === 'adds' || SIGS[key] || gen.castleRaidTemplate.mech.includes(key))), `floor ${floor} raid attack pool is registered`);
  }
  assert.ok(Array.isArray(gen.castleFloorEntries) && gen.castleFloorEntries.length > 0, `floor ${floor} supplies local floor artwork indices`);
  assert.ok(gen.castleFloorEntries.length < 256, `floor ${floor} keeps floor material IDs byte-safe`);
  layouts.add(gen.castleLayout); wings.add(gen.castleWing); generated.push(gen);
}
assert.equal(wings.size, 10, 'all ten Castle wings are represented');
assert.equal(generated.filter((g) => g.spawns.some((s) => s.rank === 'raid')).length, 10, 'all ten authored raid floor slots use a raid boss');
assert.equal(generated.filter((g) => g.spawns.some((s) => s.rank === 'boss')).length, 90, 'the other 90 floors retain a single normal guardian');
assert.ok(layouts.size >= 20, `authored layouts retain room identity (found ${layouts.size})`);
assert.equal(generated.filter((g) => g.castleFloor === 73)[0]?.castleLayout, 'spires', 'the reported Floor 73 resolves through the shared Spires layout fallback');
assert.ok(generated.some((g) => g.castleLayout === 'spires' && g.spires.bridges.every((bridge) => bridge.gap === 0)), 'all Broken Spires layouts retain continuous physical bridges');
assert.ok(generated.some((g) => g.raid), 'authored raid arena layouts remain represented');

// The optional Sanctum can appear on any of the nine campaign-only spire
// variants. Its placement must use player-sized route clearance, and the
// actual pointer selector must hit the rendered anchor on the raised ribbon.
const oldCharacter = G.char;
const projected = (gen, x, y) => {
  const q = [0, 0, 0]; gen.spires.rb.pos(gen.spires.rb.sOf(x), gen.spires.rb.uOf(y), q);
  return [(q[0] - q[1]) * 32, (q[0] + q[1]) * 16 - q[2] * 39.19];
};
try {
  G.char = { heresyRewards: { sanctumAttempts: {}, sanctumClaims: {} } };
  for (let floor = 82; floor <= 90; floor++) {
    const gen = generated.find((entry) => entry.castleFloor === floor);
    assert.ok(gen?.spires, `cv${floor} retains the elevated Spires route`);
    const world = { map: gen.map, startPos: gen.start, player: { x:gen.start[0], y:gen.start[1] },
      portals:[], chests:gen.chests, npcs:[], environmentTraps:[], roster:[], depth:floor,
      biome:{ id:`castle_velscour_floor_${String(floor).padStart(3,'0')}`, roster:[] },
      heresy:{ rank:50, ids:[], encounters:{ bounty:false, hunt:false, sanctum:true, retribution:false } } };
    spawnHeresyEncounters(world, ([x,y]) => {
      const portal = { x,y,type:'heresy-sanctum',active:true,reach:1.7,use() { return true; } };
      world.portals.push(portal); return portal;
    });
    const portal = world.portals.find((entry) => entry.type === 'heresy-sanctum');
    assert.ok(portal, `cv${floor} creates the Sanctum portal`);
    assert.ok(gen.map.movementCanReach(gen.start, [portal.x,portal.y], 0.42), `cv${floor} portal is reachable with player collision clearance`);
    assert.ok(gen.map.circleFree(portal.x, portal.y, 0.45), `cv${floor} portal anchor is clear of physical collision`);
    const [sx,sy] = projected(gen, portal.x, portal.y);
    assert.equal(selectInteractableByPointer([{object:portal,kind:'portal'}], sx, sy - 44, 1, (x,y) => projected(gen,x,y), (x,y) => projected(gen,x,y), [portal.x,portal.y]),
      portal, `cv${floor} portal artwork selects correctly on its elevated platform`);
  }
} finally { G.char = oldCharacter; }
const floor73 = generated.find((g) => g.castleFloor === 73), bridge73 = floor73.spires.bridges[0];
const walkingPlayer = { x: floor73.spires.X1 - (bridge73.s0 + bridge73.s1) / 2, y: floor73.spires.YC, z: 0, leaping: false };
const walkingWorld = { player: walkingPlayer, map: floor73.map };
const walkingRun = region.createRun(walkingWorld, floor73, BIOME_BY_ID.castle_velscour_floor_073, 111, () => {});
const beforeUpdate = [walkingPlayer.x, walkingPlayer.y, walkingPlayer.z];
walkingRun.update(1);
assert.deepEqual([walkingPlayer.x, walkingPlayer.y, walkingPlayer.z], beforeUpdate, 'Castle Velscour runtime does not launch or reposition a player on the bridge');
assert.equal(walkingPlayer._castleLeap, undefined, 'Castle Velscour runtime does not schedule airborne movement');
assert.equal(Object.keys(WING_RAIDS).length, 9, 'nine wing lords have raid templates');
assert.equal(Object.keys(VELSCOUR_RAIDS).length, 3, 'three Velscour finale variants exist');
for (const [id, template] of Object.entries({ ...WING_RAIDS, ...VELSCOUR_RAIDS })) {
  assert.equal(template.phases.length, 4, `${id} has four phases`);
  assert.ok(template.art.length && template.art.every((art) => ART_BY_ID[art]), `${id} has registered artwork`);
  if (template.passive) assert.equal(typeof PASSIVES[template.passive], 'function', `${id} passive is registered`);
  for (const phase of template.phases) for (const key of Object.keys(phase.pool)) {
    if (key === 'adds' || template.mech.includes(key)) continue;
    assert.equal(typeof SIGS[key], 'function', `${id} ability ${key} is executable (${SIG_NAMES[key] || key})`);
  }
}
let castleWins = 0;
const castleRun = region.createRun({ player: null, map: { circleFree: () => true } }, generated[0], biome, depth, () => castleWins++);
castleRun.bossDefeated(); castleRun.bossDefeated();
assert.equal(castleWins, 1, 'Castle boss completion advances Infinite Endgame exactly once');
assert.equal(castleRun.completed, true);

// Exercise both actual endgame destination methods and confirm that a stored castle choice resolves to this region.
const originalRandom = Math.random;
let seed = 0x4c415354;
Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x1_0000_0000; };
try {
  const pool = biomesForDepth(depth), total = 10_000;
  let townHits = 0, exitCards = 0, exitSelections = 0;
  const town = { biomeBag: [], lastBiome: null }, exits = { biomeBag: [], lastBiome: null };
  for (let i = 0; i < total; i++) {
    const id = drawBiome(town, depth);
    assert.ok(pool.includes(id));
    if (id.startsWith('castle_velscour_floor_')) townHits++;
    const choices = biomeChoices(exits, depth, 3);
    if (choices.some((choice) => choice.startsWith('castle_velscour_floor_'))) exitCards++;
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    if (chosen.startsWith('castle_velscour_floor_')) exitSelections++;
    takeBiome(exits, chosen, depth);
  }
  assert.ok(townHits > 0, 'Castle Velscour floors are selectable from town');
  assert.ok(exitCards > 0, 'Castle Velscour floors appear in exit destination choices');
  assert.ok(exitSelections > 0, 'Castle Velscour floors can be selected from exit destination choices');
  console.log(`PASS: 91 eligible Castle floors, all 100 layouts generated without launch triggers; ${wings.size} wings; ${layouts.size} authored layouts. 10,000 town draws: ${townHits}; 10,000 exit windows: ${exitCards} card appearances, ${exitSelections} selections.`);
} finally { Math.random = originalRandom; }
