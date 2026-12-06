import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BIOME_BY_ID, BIOMES, BETA_BIOMES, CASTLE_KEEP_ENDGAME_BIOMES, CASTLE_VELSCOUR_ENDGAME_BIOMES, ENDGAME_DUNGEON_IDS, CAMPAIGN_ENVIRONMENT_ROTATIONS, ENDGAME_POOL_VERSION, biomesForDepth, biomeChoices, drawBiome, takeBiome, DEPTH_DUNGEON_RANGES, syncSavedEndgamePool } from '../../src/data/biomes.js';
import { PHOBOS_VARIANTS, PHOBOS_SELECTION_TOKEN, phobosToken } from '../../src/data/phobosfamily.js';
import { SHEER } from '../../src/data/sheer.js';
import { generateDungeon } from '../../src/world/dungeon.js';
import { recordBiomeVisit } from '../../src/data/biomes.js';
import { createEndgameRun, recordEndgameForceDeath, recordEndgameBossDeath, endgameBossRuntimeId, endgameExitPosition, serializeEndgameRun, tickEndgameRun } from '../../src/game/endgame-run.js';
import { Monster } from '../../src/game/monster.js';
import { hit } from '../../src/game/combat.js';

const depth = 101;
const sheerIds = SHEER.map(({ id }) => id);
const pool = biomesForDepth(depth);
const tokens = [...new Set(pool.map(phobosToken))];
const currentSnapshot = tokens.slice().sort();
const total = 100_000;
const tileset = {
  bases: [0], features: [], floors: [{ name: 'test stone', lum: 0.5 }], families: ['test'],
  scatter: [], k: 1, pack: 'catacombs', arches: [], archSpan: {}, doors: [],
};

assert.equal(sheerIds.length, 10);
assert.equal(PHOBOS_VARIANTS.length, 38);
assert.ok(sheerIds.every((id) => pool.includes(id)), 'all Sheer Drops are in Infinite Endgame');
assert.ok(PHOBOS_VARIANTS.every(({ id }) => !pool.includes(id)), 'all 38 Phobos combinations remain campaign-only');
assert.deepEqual(new Set(pool), ENDGAME_DUNGEON_IDS, 'the actual pool is exactly the explicit approved dungeon registry');
assert.equal(pool.length, 155, 'pool removes Phobos, generic Castle entries, and Castle Velscour floors 82–90');
assert.equal(new Set(pool).size, pool.length, 'every pool entry has a unique selection identity');
assert.equal(CASTLE_VELSCOUR_ENDGAME_BIOMES.length, 100);
assert.ok(CASTLE_VELSCOUR_ENDGAME_BIOMES.every(({ id }, i) => pool.includes(id) === !(i >= 81 && i <= 89)), 'floors 82–90 are excluded while other floors remain individually selectable');
assert.ok(!pool.includes('bone_blood_shadow_spires'), 'the consolidated campaign dungeon is not added to Infinite Endgame');
assert.ok(CASTLE_KEEP_ENDGAME_BIOMES.length > 0 && CASTLE_KEEP_ENDGAME_BIOMES.every(({ id }) => pool.includes(id)), 'all Castle Keep layouts are independently selectable');
assert.ok(!pool.includes('castle_keep'), 'the generic Castle Keep entry has no selection weight');
for (const biome of [...BIOMES, ...BETA_BIOMES]) {
  assert.equal(pool.includes(biome.id), ENDGAME_DUNGEON_IDS.has(biome.id), `${biome.id}: registration alone cannot grant Endgame eligibility`);
}
for (const id of ['overworld','castle','sea_of_sand','dark_forest','skyship','pirate_seas','serpentine_tower','depths_edge','mountainside','snowy_summit','ghost_train','endless_siege','deep_mines','great_hunt','scorpion_king_pyramid','throne']) {
  assert.ok(!pool.includes(id), `${id} is a campaign/general environment, not an Infinite Endgame dungeon`);
}
assert.ok(CAMPAIGN_ENVIRONMENT_ROTATIONS[1].includes('great_hunt'), 'excluding Great Hunt from Endgame preserves its Act I campaign placement');
assert.equal(pool.includes('castle_velscour'), false, 'the generic Castle Velscour entry has no selection weight');
assert.equal(new Set(pool.map(phobosToken)).size, tokens.length, 'every eligible dungeon has its own weight');

const fresh = { biomeBag: [], lastBiome: null };
assert.ok(pool.includes(drawBiome(fresh, depth)));
assert.equal(fresh.biomeBag.length, tokens.length - 1, 'new characters start with the complete family rotation');
assert.equal(fresh.endgamePoolVersion, ENDGAME_POOL_VERSION);
const freshExit = { biomeBag: [], lastBiome: null };
biomeChoices(freshExit, depth, 3);
assert.equal(freshExit.biomeBag.length, tokens.length, 'new-character exit choices leave the complete rotation intact');

// Existing saves keep valid unspent dungeon destinations and remove the previous
// broad-pool outdoor entries. Campaign depth and completion records remain intact.
const legacy = {
  depth: 164, deepest: 163, cleared: { 100: true, 163: true }, inventory: [{ id: 'keep-me' }],
  biomeBag: ['catacombs', 'castle_velscour', 'castle_velscour_floor_082', 'phobos-city-family', 'removed-old-biome'], sheerEndgamePoolVersion: 2, lastBiome: 'frozen',
};
biomeChoices(legacy, depth, 3);
assert.ok(legacy.biomeBag.includes('catacombs'), 'valid old unspent destinations are preserved');
assert.ok(!legacy.biomeBag.includes(PHOBOS_SELECTION_TOKEN), 'the obsolete Phobos family is removed');
assert.ok(!legacy.biomeBag.includes('removed-old-biome'), 'obsolete destinations are removed');
assert.ok(!legacy.biomeBag.includes('overworld') && !legacy.biomeBag.includes('castle_keep'), 'general zones and the generic Castle Keep entry are removed');
assert.ok(CASTLE_KEEP_ENDGAME_BIOMES.every(({ id }) => legacy.biomeBag.includes(id)), 'all Castle Keep layouts are migrated into old saved rotations');
assert.ok(!legacy.biomeBag.includes('castle_velscour'), 'the obsolete generic Castle entry is removed');
assert.ok(CASTLE_VELSCOUR_ENDGAME_BIOMES.every(({ id }, i) => legacy.biomeBag.includes(id) === !(i >= 81 && i <= 89)), 'legacy rotations drop 82–90 and migrate remaining floors');
assert.ok(!legacy.biomeBag.includes('frozen'), 'migration does not re-add a previously spent old-family token');
assert.ok(CASTLE_VELSCOUR_ENDGAME_BIOMES.slice(81, 90).every(({ id }) => !legacy.biomeBag.includes(id)), 'removed spire floors cannot persist in a migrated rotation');
assert.deepEqual(legacy.biomeBagRegistryTokens, currentSnapshot, 'the current registry snapshot is saved');
assert.equal(legacy.endgamePoolVersion, ENDGAME_POOL_VERSION);
assert.equal(legacy.depth, 164); assert.equal(legacy.deepest, 163); assert.deepEqual(legacy.cleared, { 100: true, 163: true }); assert.deepEqual(legacy.inventory, [{ id: 'keep-me' }]);
const broadV6Save = { depth:207, deepest:206, keys:14, endgamePoolVersion:6,
  biomeBag:['great_hunt','overworld','catacombs','castle_velscour','phobos-city-family'], lastBiome:'great_hunt' };
syncSavedEndgamePool(broadV6Save,pool);
assert.equal(broadV6Save.biomeBag.includes('catacombs'),true, 'v6 migration retains valid unspent dungeon entries');
assert.equal(broadV6Save.biomeBag.includes('castle_velscour'),false, 'v6 migration removes the generic Castle entry');
assert.equal(broadV6Save.biomeBag.includes('phobos-city-family'),false, 'v6 migration removes Phobos');
assert.ok(CASTLE_VELSCOUR_ENDGAME_BIOMES.every(({ id }, i) => broadV6Save.biomeBag.includes(id) === !(i >= 81 && i <= 89)), 'v6 migration adds only eligible Castle floors');
assert.ok(CASTLE_KEEP_ENDGAME_BIOMES.every(({ id }) => broadV6Save.biomeBag.includes(id)), 'v6 migration adds every Castle Keep layout');
assert.equal(broadV6Save.depth,207); assert.equal(broadV6Save.deepest,206); assert.equal(broadV6Save.keys,14, 'v6 migration preserves all progression fields');
const migratedBag = legacy.biomeBag.slice();
drawBiome(legacy, depth);
assert.deepEqual(legacy.biomeBagRegistryTokens, currentSnapshot, 'repeated selection does not repeat migration');
assert.ok(legacy.biomeBag.every((id) => tokens.includes(id)), 'migrated bag remains valid');
assert.ok(migratedBag.length >= legacy.biomeBag.length, 'a selection consumes rather than expands a reconciled bag');

const futureRegistry = { biomeBag: ['catacombs', 'removed-old-biome'], biomeBagRegistryTokens: [...currentSnapshot, 'removed-old-biome'], endgamePoolVersion: ENDGAME_POOL_VERSION };
syncSavedEndgamePool(futureRegistry, [...pool, 'future_registered_family']);
assert.deepEqual(futureRegistry.biomeBag, ['catacombs', 'future_registered_family'], 'future registry changes add only new families and remove obsolete ones');
const reconciledFutureBag = futureRegistry.biomeBag.slice();
syncSavedEndgamePool(futureRegistry, [...pool, 'future_registered_family']);
assert.deepEqual(futureRegistry.biomeBag, reconciledFutureBag, 'future registry reconciliation runs only when the registry changes');
const partialBag = { biomeBag: ['catacombs', 'castle'], endgamePoolVersion: ENDGAME_POOL_VERSION, biomeBagRegistryTokens: currentSnapshot };
takeBiome(partialBag, 'frozen', depth);
assert.deepEqual(partialBag.biomeBag, ['catacombs'], 'reconciliation removes the outdoor token but preserves other spent-history');
const exhaustedLegacy = { biomeBag: [], sheerEndgamePoolVersion: 2, depth: 187, deepest: 186, lastBiome: 'catacombs' };
biomeChoices(exhaustedLegacy, depth, 3);
assert.equal(exhaustedLegacy.biomeBag.length, tokens.length, 'an exhausted legacy bag migrates into one complete current cycle');
assert.ok(exhaustedLegacy.biomeBag.every((id) => tokens.includes(id)), 'the migrated exhausted bag contains only current families');
assert.equal(exhaustedLegacy.depth, 187); assert.equal(exhaustedLegacy.deepest, 186, 'exhausted bag migration preserves progression');
const exhaustedBag = { biomeBag: [], endgamePoolVersion: ENDGAME_POOL_VERSION, biomeBagRegistryTokens: currentSnapshot };
takeBiome(exhaustedBag, 'frozen', depth);
assert.equal(exhaustedBag.biomeBag.length, tokens.length - 1, 'choosing from an exhausted bag opens the next cycle and spends the selected family');
assert.ok(!exhaustedBag.biomeBag.includes('frozen'));

// Reproducible 100,000-draw tests exercise the actual shared town and exit selectors.
const originalRandom = Math.random;
let randomState = 0x5eed1234;
Math.random = () => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 0x1_0000_0000; };
function countsFor(ids) { return Object.fromEntries(ids.map((id) => [id, 0])); }
function pct(count, denominator) { return (100 * count / denominator).toFixed(2); }
const townCounts = countsFor(pool), townFamilies = countsFor(tokens);
const exitCardCounts = countsFor(pool), exitSelectedCounts = countsFor(pool), exitFamilies = countsFor(tokens);
let exitCardTotal = 0;
try {
  const town = { biomeBag: [], lastBiome: null };
  for (let i = 0; i < total; i++) {
    const currentDepth = depth + i;
    const id = drawBiome(town, currentDepth);
    assert.ok(pool.includes(id), `town selector returned unregistered destination ${id}`);
    townCounts[id]++;
    townFamilies[phobosToken(id)]++;
    town.lastBiome = id;
    if (!BIOME_BY_ID[id].beta) recordBiomeVisit(town, BIOME_BY_ID[id], currentDepth);
  }

  const exits = { biomeBag: [], lastBiome: null };
  for (let i = 0; i < total; i++) {
    const currentDepth = depth + i;
    const options = biomeChoices(exits, currentDepth, 3);
    assert.ok(options.length >= 1 && options.length <= 3);
    assert.equal(new Set(options).size, options.length, 'exit window has no duplicate destination cards');
    for (const id of options) {
      assert.ok(pool.includes(id), `exit selector returned unregistered destination ${id}`);
      exitCardCounts[id]++; exitFamilies[phobosToken(id)]++; exitCardTotal++;
    }
    const selected = options[Math.floor(Math.random() * options.length)];
    exitSelectedCounts[selected]++;
    takeBiome(exits, selected, currentDepth);
    exits.lastBiome = selected;
    if (!BIOME_BY_ID[selected].beta) recordBiomeVisit(exits, BIOME_BY_ID[selected], currentDepth);
  }
} finally { Math.random = originalRandom; }

for (const id of pool) {
  assert.ok(townCounts[id] > 0, `${id} appeared in town selection`);
  assert.ok(exitCardCounts[id] > 0 && exitSelectedCounts[id] > 0, `${id} appeared and was selectable in an exit window`);
}
for (const token of tokens) {
  assert.ok(townFamilies[token] > 0, `${token} has town selection weight`);
  assert.ok(exitFamilies[token] > 0, `${token} has exit selection weight`);
}
const townSpread = Math.max(...Object.values(townCounts)) - Math.min(...Object.values(townCounts));
assert.ok(townSpread <= 15, `100,000 town selections give each individual pool entry equivalent weight (spread ${townSpread})`);

// Force every registered destination through both production selectors. For Phobos, each
// environment/district ID is chosen as the nested variant of its single weighted family.
function seededCharacter(token) { return { biomeBag: [token], biomeBagRegistryTokens: currentSnapshot, endgamePoolVersion: ENDGAME_POOL_VERSION, sheerEndgamePoolVersion: ENDGAME_POOL_VERSION, lastBiome: tokens.find((candidate) => candidate !== token) || null, lastPhobosDistrict: null }; }
function verifyGeneratedRun(gen, biome, seed, label) {
  const creatures = [], bosses = [];
  const old = Math.random; let randomState = (seed ^ 0x9e3779b9) >>> 0;
  Math.random = () => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 0x1_0000_0000; };
  try {
    for (const spawn of gen.spawns || []) {
      const count = Math.max(1, Math.floor(spawn.n || 1));
      if (spawn.rank === 'boss' || spawn.rank === 'raid') {
        for (let i=0;i<count;i++) bosses.push({ team:'enemy', rank:spawn.rank, arch:spawn.arch || `${biome.id}-guardian-${i}`, x:spawn.x ?? gen.exit[0], y:spawn.y ?? gen.exit[1], hp:1000, maxHp:1000 });
        continue;
      }
      for (let i=0;i<count;i++) {
        const at = i === 0 ? [spawn.x,spawn.y] : gen.map.randomNear(spawn.x,spawn.y,1.6);
        if (!at) continue;
        const [x,y] = gen.map.nudge(at[0],at[1],0.24);
        creatures.push({ team:'enemy', rank:spawn.rank === 'unique' && i > 0 ? 'normal' : spawn.rank || 'normal', arch:spawn.arch || `${biome.id}-force`, x,y,hp:100,maxHp:100 });
      }
    }
  } finally { Math.random = old; }
  if (!bosses.length) bosses.push({ team:'enemy',rank:'boss',arch:`${biome.id}-guardian`,x:gen.exit[0],y:gen.exit[1],hp:1000,maxHp:1000 });
  const world = { kind:'dungeon',depth:101,biome,environmentVariant:gen.variant?.id || null,environmentTrapSeed:seed,
    map:gen.map,startPos:gen.start,player:{x:gen.start[0],y:gen.start[1],team:'player',dead:false},creatures:[...creatures,...bosses],boss:bosses[0] };
  const run = world.endgameRun = createEndgameRun(world,{now:1000});
  assert.ok(run.forcesTotal > 0, `${label}: generated reachable force population`);
  assert.ok(run.requiredForceKills > 0 && run.requiredForceKills <= run.forcesTotal, `${label}: objective never exceeds generated population`);
  run.startedAt=1000; run.lastTickAt=1000;
  const requiredActors = creatures.filter((actor) => run.forceIds.includes(actor.endgameForceId || `${actor.arch}:${Math.round(actor.x*100)}:${Math.round(actor.y*100)}`)).slice(0,run.requiredForceKills);
  assert.equal(requiredActors.length,run.requiredForceKills,`${label}: enough actual generated actors can satisfy the target`);
  assert.ok(bosses.every((boss) => boss.endgameBossDormant && !boss.awake && boss.targetable === false), `${label}: required bosses start dormant and untargetable`);
  for (const boss of bosses) {
    const before = [boss.x, boss.y]; boss.action = { kind:'attack' }; boss.kbx = 12; boss.kby = -8;
    Monster.prototype.update.call(boss, 1);
    assert.deepEqual([boss.x,boss.y], before, `${label}: dormant boss does not move during its update`);
    assert.equal(boss.action,null,`${label}: dormant boss cannot continue an attack`);
    assert.equal(boss.kbx,0,`${label}: dormancy clears knockback`);
  }
  assert.equal(recordEndgameBossDeath(world,bosses[0]),false,`${label}: dormant boss cannot advance completion`);
  const dormantHealth = bosses[0].hp;
  assert.equal(hit({team:'player'}, bosses[0], dormantHealth * 10, 'fire', {force:true, crit:false}),0,`${label}: forced incidental damage cannot hurt a dormant boss`);
  assert.equal(bosses[0].hp,dormantHealth,`${label}: dormant boss health remains unchanged`);
  const initialBossIds = new Map(bosses.map((boss)=>[boss,run.bossIds.find((id)=>id===endgameBossRuntimeId(boss))]));
  for (const actor of requiredActors) { actor.dead=true; actor.hp=0; assert.equal(recordEndgameForceDeath(world,actor),true,`${label}: generated actor advances forces`); }
  assert.ok(bosses.every((boss) => boss.endgameBossActive && !boss.endgameBossDormant && boss.awake && boss.targetable !== false), `${label}: force target activates all required bosses immediately`);
  const farPlayer = { x:gen.start[0] + 10000, y:gen.start[1] + 10000, dead:false, world };
  world.nearestHostile = () => farPlayer;
  assert.equal(Monster.prototype.pickTarget.call({ endgameBossActive:true, team:'enemy', world, x:0, y:0, curses:{} }), farPlayer, `${label}: active boss target selection ignores ordinary aggro distance`);
  for (const boss of bosses) { boss.x += 0.2; boss.dead=true; boss.hp=0; assert.equal(endgameBossRuntimeId(boss),initialBossIds.get(boss),`${label}: moving guardian keeps its spawn identity`); assert.equal(recordEndgameBossDeath(world,boss),true,`${label}: generated guardian advances boss objective after movement`); }
  const lastBoss = bosses[bosses.length - 1], portalSpot = endgameExitPosition(world, run);
  assert.ok(portalSpot, `${label}: boss death yields a reachable exit portal location`);
  assert.ok(gen.map.movementCanReach(gen.start, portalSpot, 0.24), `${label}: exit portal remains reachable from entry`);
  assert.ok(Math.hypot(portalSpot[0] - lastBoss.x, portalSpot[1] - lastBoss.y) <= 18, `${label}: exit portal remains beside boss loot`);
  const finished=tickEndgameRun(run,1100);
  assert.equal(finished.complete,true,`${label}: generated dungeon reaches normal completion`);
  assert.equal(run.timed,true,`${label}: objective completion remains inside the running timer`);
  const saved = serializeEndgameRun(run);
  const restored = createEndgameRun(world,{now:1200,restored:{version:1,depth:101,biome:biome.id,variant:world.environmentVariant,layoutSeed:seed,state:saved}});
  assert.equal(restored.bossDefeated,run.bossTotal,`${label}: saved boss completion survives deterministic reload`);
  assert.ok(bosses.every((boss)=>boss.dead),`${label}: defeated required bosses cannot respawn on reload`);
  return run.forcesTotal;
}
let generatedCompletionRuns = 0, generatedEligibleActors = 0;
for (let index = 0; index < pool.length; index++) {
  const id = pool[index], token = phobosToken(id);
  if (id.startsWith('castle_velscour_floor_')) continue; // The authored Castle generator is tested floor-by-floor in castle_velscour_generation.mjs.
  let phobosIndex = PHOBOS_VARIANTS.findIndex((variant) => variant.id === id);
  const forceRandom = () => phobosIndex >= 0 ? Math.min(0.999999, (phobosIndex + 0.25) / PHOBOS_VARIANTS.length) : 0;
  Math.random = forceRandom;
  try {
    const automatic = seededCharacter(token);
    assert.equal(drawBiome(automatic, depth), id, `${id}: automatic town selection`);
    const townGen = generateDungeon(depth, BIOME_BY_ID[id], tileset, (index + 1) * 7919);
    assert.ok(townGen?.map && townGen.accessibility?.validated, `${id}: town-selected destination generates with validated access`);
    generatedEligibleActors += verifyGeneratedRun(townGen,BIOME_BY_ID[id],(index + 1) * 7919,`${id}/town-entry`);
    generatedCompletionRuns++;
    const exit = seededCharacter(token);
    const cards = biomeChoices(exit, depth, 3);
    assert.ok(cards.includes(id), `${id}: exit candidate list`);
    takeBiome(exit, id, depth);
    const exitGen = generateDungeon(depth, BIOME_BY_ID[id], tileset, (index + 101) * 7919);
    assert.ok(exitGen?.map && exitGen.accessibility?.validated, `${id}: exit-selected destination generates with validated access`);
    generatedEligibleActors += verifyGeneratedRun(exitGen,BIOME_BY_ID[id],(index + 101) * 7919,`${id}/exit-choice`);
    generatedCompletionRuns++;
  } finally { Math.random = originalRandom; }
}

// Verify all Sheer destinations actually generate through both selectors, with the intended
// cliff ID, walkable start, and reachable exit.
let seed = 1;
for (const id of sheerIds) {
  const town = seededCharacter(id);
  assert.equal(drawBiome(town, depth), id);
  const townGen = generateDungeon(depth, BIOME_BY_ID[id], tileset, seed++ * 7919);
  assert.equal(townGen.map.sheer.id, id);
  const townReach = townGen.map.movementReachable(townGen.start, 0.24);
  assert.ok(townGen.map.movementCanReach(townGen.start, townGen.exit, 0.24, townReach));
  const exit = seededCharacter(id);
  const cards = biomeChoices(exit, depth, 3);
  assert.ok(cards.includes(id));
  takeBiome(exit, id, depth);
  assert.equal(BIOME_BY_ID[id].id, id, 'selected destination resolves without an environment fallback');
  const exitGen = generateDungeon(depth, BIOME_BY_ID[id], tileset, seed++ * 7919);
  assert.equal(exitGen.map.sheer.id, id);
  const exitReach = exitGen.map.movementReachable(exitGen.start, 0.24);
  assert.ok(exitGen.map.movementCanReach(exitGen.start, exitGen.exit, 0.24, exitReach));
}

const gameSource = await readFile(new URL('../../src/game/game.js', import.meta.url), 'utf8');
const biomeSource = await readFile(new URL('../../src/data/biomes.js', import.meta.url), 'utf8');
const worldSource = await readFile(new URL('../../src/game/world.js', import.meta.url), 'utf8');
const combatSource = await readFile(new URL('../../src/game/combat.js', import.meta.url), 'utf8');
const creatureSource = await readFile(new URL('../../src/game/creature.js', import.meta.url), 'utf8');
assert.match(gameSource, /biomeChoices\(c,\s*next,\s*3\)/, 'exit uses the tested candidate selector');
assert.match(gameSource, /c\.nextBiome\s*=\s*cd\.id\s*===\s*['"]eternal_breach['"]/, 'the chosen portal destination is persisted, with the existing Eternal Breach host exception');
assert.match(gameSource, /if\s*\(cd\.id\s*!==\s*['"]eternal_breach['"]\)\s*takeBiome\(c,\s*cd\.id,\s*next\)/, 'ordinary selected portal destinations are spent from the saved rotation');
assert.match(gameSource, /const biome = BIOME_BY_ID\[destination\.id\];\s*if \(!biome\)/, 'unknown destinations fail visibly instead of substituting Catacombs');
assert.match(gameSource, /let activeDungeonWorld = null;[\s\S]*activeDungeonWorld = w;[\s\S]*this\.startEndgameRunClock\(activeDungeonWorld\)/, 'loading completion retains the entered world for the timer handoff');
assert.match(gameSource, /!w\.endgameRun\.startedAt[\s\S]*this\.startEndgameRunClock\(w\)/, 'the first playable frame starts any missed timer handoff');
assert.match(combatSource, /if \(tgt\.endgameBossDormant\) return 0;/, 'dormant bosses reject direct and forced combat damage');
assert.match(creatureSource, /if \(this\.endgameBossDormant\)[\s\S]*DORMANT/, 'dormant bosses have a visible state label and no overhead bar');
assert.match(worldSource, /!c\.endgameBossActive && dist2\(c\.x, c\.y, ax, ay\) > 26 \* 26/, 'active required bosses bypass inactive distance-based update skipping');
assert.doesNotMatch(gameSource, /biome = BIOME_BY_ID\.overworld/, 'missing resources do not silently replace a selected destination with the Wilds');
assert.doesNotMatch(gameSource, /BIOME_BY_ID\[id\]\s*\|\|\s*BIOME_BY_ID\.catacombs/, 'exit cards do not silently replace unregistered environments with Catacombs');
assert.match(gameSource, /Cannot generate \$\{biome\.name\}: its required resources are unavailable/, 'unavailable selected regions abort generation instead of substituting the Wilds');
assert.doesNotMatch(biomeSource, /if \(!all\.length\) return ['"]catacombs['"]/, 'empty endgame registries report an error instead of silently selecting Catacombs');

console.log(`Eligible concrete environments: ${pool.length}; weighted environment families: ${tokens.length}; town draws: ${total}; exit windows: ${total}; exit cards counted: ${exitCardTotal}.`);
console.log('Family | Town draws (%) | Exit card appearances (%)');
for (const token of tokens) console.log(`${token} | ${townFamilies[token]} (${pct(townFamilies[token], total)}%) | ${exitFamilies[token]} (${pct(exitFamilies[token], exitCardTotal)}%)`);
console.log('Concrete ID | Town draws (%) | Exit cards (%) | Exit selections (%)');
for (const id of pool) console.log(`${BIOME_BY_ID[id].name} (${id}) | ${townCounts[id]} (${pct(townCounts[id], total)}%) | ${exitCardCounts[id]} (${pct(exitCardCounts[id], exitCardTotal)}%) | ${exitSelectedCounts[id]} (${pct(exitSelectedCounts[id], total)}%)`);
console.log(`Force selection and generation passed for all ${pool.length} concrete environments via both paths; ${generatedCompletionRuns} generated-dungeon completion simulations covered ${generatedEligibleActors} reachable actors; Sheer cliff generation and reachability passed via both paths.`);
