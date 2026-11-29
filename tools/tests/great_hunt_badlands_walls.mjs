// Regression test for indestructible structural terrain in Great Hunt's Red Badlands.
// Run: node tools/tests/great_hunt_badlands_walls.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { World } from '../../src/game/world.js';
import { Clutter, breakClutter } from '../../src/game/clutter.js';
import { hit } from '../../src/game/combat.js';
import { G } from '../../src/state.js';
import { CAMPAIGN_ENVIRONMENT_ROTATIONS, CAMPAIGN_VARIANT_ACTS, campaignActForBiome, chooseCampaignVariant } from '../../src/data/biomes.js';
import { HUNT_LANDS } from '../../src/data/huntlands.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const seaPack = JSON.parse(fs.readFileSync(path.join(root, 'assets/tiles/sea_of_sand/pack.json'), 'utf8'));
const darkForestPack = JSON.parse(fs.readFileSync(path.join(root, 'assets/tiles/dark_forest/pack.json'), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => seaPack });
globalThis.Image = class { set src(_) { queueMicrotask(() => this.onload?.()); } };
const { A } = await import('../../src/core/assets.js');
A.biomeSets['dark_forest|catacombs|catacombs'] = darkForestPack;
const townMeta = JSON.parse(fs.readFileSync(path.join(root, 'assets/tiles/town/town.json'), 'utf8'));
A.town = { meta:townMeta, ground:{}, objects:{} };
const ctx = new Proxy({ getImageData:()=>({data:new Uint8ClampedArray([0,0,0,255])}) }, { get:(obj,key)=>key in obj ? obj[key] : (()=>{}), set:(obj,key,value)=>(obj[key]=value,true) });
globalThis.document = { createElement:()=>({width:1,height:1,getContext:()=>ctx}), querySelector:()=>null, dispatchEvent:()=>true, addEventListener:()=>{} };
const { loadSeaOfSandPack } = await import('../../src/gfx/seaofsand.js');
await loadSeaOfSandPack();
const { generateHunt } = await import('../../src/world/hunt.js');
const { BIOME_BY_ID } = await import('../../src/data/biomes.js');
await import('../../src/game/regions/hunt.js');
const { REGIONS } = await import('../../src/game/regions.js');

assert.ok(CAMPAIGN_ENVIRONMENT_ROTATIONS[1].includes('great_hunt'), 'Act I rotation contains The Great Hunt');
const huntDepth = Array.from({ length: 25 }, (_, i) => i + 1).find((depth) => campaignActForBiome(depth, 'great_hunt') === 1);
assert.ok(huntDepth, 'Great Hunt is scheduled in the Act I campaign');
assert.ok(CAMPAIGN_VARIANT_ACTS.great_hunt.wood === 1, 'Black Wood is assigned to Act I');
assert.equal(chooseCampaignVariant('great_hunt', 1, HUNT_LANDS, { requestedId:'wood' })?.id, 'wood', 'Act I can select Black Wood');
const originalChar = G.char, originalNext = G.regionNext, originalWant = G.regionWant, oldRandom = Math.random;
try {
  G.char = { depth:huntDepth, lastRegionVariant:{} }; G.regionNext = {}; G.regionWant = { great_hunt:'wood' };
  const campaignHunt = REGIONS.great_hunt.generate(huntDepth, BIOME_BY_ID.great_hunt, 0x51a7);
  assert.equal(campaignHunt.variant.id, 'wood', 'the actual Act I campaign region generator loads Black Wood');
  assert.ok(campaignHunt.map && campaignHunt.start && campaignHunt.exit, 'Black Wood generates its playable map and exit');
  G.char.depth = 101; G.regionNext = {}; G.regionWant = { great_hunt:'wood' }; Math.random = () => 0;
  const endgameHunt = REGIONS.great_hunt.generate(101, BIOME_BY_ID.great_hunt, 0x51a8);
  assert.notEqual(endgameHunt.variant.id, 'wood', 'saved Black Wood requests cannot leak into Infinite Endgame');
  assert.ok(endgameHunt.map && endgameHunt.start && endgameHunt.exit, 'the remaining Great Hunt territory still generates in Endgame');
} finally { G.char = originalChar; G.regionNext = originalNext; G.regionWant = originalWant; Math.random = oldRandom; }

// Exercise the production generators (not just hand-authored prop markers) over
// repeatable badlands seeds and confirm every generated structural wall is tagged.
let generatedCliffs = 0, generatedRockBarriers = 0;
for (let seed = 1; seed <= 20; seed++) {
  const generated = generateHunt(13, BIOME_BY_ID.great_hunt, seed * 6151 + 3, 'badlands');
  const map = generated.map, I = (x, y) => Math.floor(y) * map.w + Math.floor(x);
  const cliffs = generated.props.filter((prop) => prop.spr?.cliff);
  assert.ok(cliffs.length > 0, `Great Hunt Red Badlands seed ${seed} generates structural cliffs`);
  assert.equal(cliffs.every((prop) => prop.indestructible), true, `Great Hunt Red Badlands seed ${seed} marks every cliff indestructible`);
  const rockBarriers = generated.props.filter((prop) => map.block[I(prop.x, prop.y)] && /(?:boulder|rock|stone|spires|bedrock|outcrop)/i.test(prop.spr?.name || ''));
  assert.equal(rockBarriers.every((prop) => prop.indestructible), true,
    `Great Hunt Red Badlands seed ${seed} marks all blocked rock barriers indestructible (${rockBarriers.filter((prop) => !prop.indestructible).map((prop) => prop.spr?.name).join(', ')})`);
  generatedCliffs += cliffs.length;
  generatedRockBarriers += rockBarriers.length;
}

const W = 8, H = 8;
const wallIndex = 2 * W + 2, crateIndex = 2 * W + 4;
const map = { w: W, h: H, block: new Uint8Array(W * H), clutter: new Uint8Array(W * H), flowFrom: [-999, -999], blockKey: 0 };
map.block[wallIndex] = map.block[crateIndex] = 1;
const cliff = { kind: 'scatter', x: 2.5, y: 2.5, spr: { name: 'sunbaked_sandstone_cliff', cliff: true }, indestructible: true };
const crate = { kind: 'scatter', x: 4.5, y: 2.5, spr: { name: 'crate' } };
const world = new World('dungeon', { map, biome: { id: 'great_hunt' }, environmentVariant: 'badlands', props: [cliff, crate] });

assert.equal(world.map.block[wallIndex], 1, 'wall collision remains blocked');
assert.equal(world.map.clutter[wallIndex], 0, 'structural wall is not registered as destructible clutter');
assert.equal(world.creatures.some((entity) => entity.clutter && entity.prop === cliff), false, 'structural wall has no attackable clutter entity');
assert.equal(world.map.clutter[crateIndex], 1, 'breakable container remains registered as clutter');
const crateTarget = world.creatures.find((entity) => entity.clutter && entity.prop === crate);
assert.ok(crateTarget instanceof Clutter && crateTarget.targetable, 'crate remains an attackable Clutter target');
assert.equal(cliff.indestructible, true, 'generator metadata is preserved on the structural prop');

// Defend against legacy/direct clutter wrappers as well as normal combat paths.
const wallTarget = new Clutter(world, cliff);
world.creatures.push(wallTarget);
const originalHp = wallTarget.hp;
for (const element of ['phys', 'fire', 'cold', 'poison', 'light', 'acid', 'arcane']) {
  for (const amount of [1, 1000, 1e12]) {
    for (const source of [null, { team: 'player', isPlayer: true }, { team: 'enemy' },
      { team: 'player', summon: true, owner: { isPlayer: true } }, { team: 'environment', isEnvironmentHazard: true }]) {
      assert.equal(hit(source, wallTarget, amount, element, { force: true, aoe: true }), 0,
        `${element} damage (${amount}) from any source cannot damage structural terrain, even when forced`);
    }
    assert.equal(wallTarget.hp, originalHp);
    assert.equal(wallTarget.dead, false);
    assert.equal(wallTarget.clutterBroken, undefined);
  }
}
breakClutter(wallTarget);
wallTarget.die(null);
assert.equal(world.props.includes(cliff), true, 'wall art is retained');
assert.equal(world.map.block[wallIndex], 1, 'wall remains solid after direct break attempts');
assert.equal(world.map.clutter[wallIndex], 0, 'wall never becomes a breakable clutter tile');
assert.equal(world.map.blockKey, 0, 'failed damage does not invalidate pathfinding');
assert.equal(world.creatures.includes(wallTarget), true, 'failed damage does not remove the defensive wrapper');

// The flat Sea of Sand variant uses the same modular cliff atlas and damageable
// clutter path; its separate map marker keeps dune/pyramid variants untouched.
const sandMap = { w: W, h: H, block: new Uint8Array(W * H), clutter: new Uint8Array(W * H), seaOfSandVariant: 'flat', flowFrom: [-999, -999], blockKey: 0 };
const sandWallIndex = 3 * W + 3;
sandMap.block[sandWallIndex] = 1;
const sandCliff = { kind: 'scatter', x: 3.5, y: 3.5, spr: { name: 'sunbaked_sandstone_cliff', cliff: true }, indestructible: true };
const sandCrate = { kind: 'scatter', x: 5.5, y: 3.5, spr: { name: 'reed_crate' } };
sandMap.block[3 * W + 5] = 1;
const sandWorld = new World('dungeon', { map: sandMap, biome: { id: 'sea_of_sand' }, environmentVariant: 'sea_of_sand', props: [sandCliff, sandCrate] });
assert.equal(sandWorld.map.block[sandWallIndex], 1, 'flat Sea of Sand cliff remains solid');
assert.equal(sandWorld.map.clutter[sandWallIndex], 0, 'flat Sea of Sand cliff is not registered as breakable clutter');
assert.equal(sandWorld.creatures.some((entity) => entity.clutter && entity.prop === sandCliff), false, 'flat Sea of Sand structural cliff is not targetable');
assert.ok(sandWorld.creatures.some((entity) => entity.clutter && entity.prop === sandCrate), 'flat Sea of Sand crates remain breakable');
const sandWallTarget = new Clutter(sandWorld, sandCliff);
for (const element of ['phys', 'fire', 'cold', 'poison', 'light', 'acid', 'arcane']) {
  assert.equal(hit(null, sandWallTarget, 1e12, element, { force: true, aoe: true }), 0,
    `flat Sea of Sand ${element} damage cannot break the structural wall`);
}
breakClutter(sandWallTarget);
assert.equal(sandWorld.props.includes(sandCliff), true, 'flat Sea of Sand wall art remains after direct break attempts');
assert.equal(sandWorld.map.block[sandWallIndex], 1, 'flat Sea of Sand collision stays intact');

console.log(`PASS: 20 generated Red Badlands seeds (${generatedCliffs} cliff props, ${generatedRockBarriers} blocked rock barriers) and flat Sea of Sand structural walls reject tested damage while collision remains solid and crates remain breakable.`);
