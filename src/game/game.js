// Game flow: characters, town, dungeon depths, death, victory.
import { G } from '../state.js';
import { setupEnvironmentalTraps } from './environmenttraps.js';
import { DUNGEON_AFFIX_BY_ID, DUNGEON_AFFIX_CONFIG, normalizeDungeonAffixIds, applyDungeonAffix } from '../data/dungeonaffixes.js';
import { rollTreasureChest } from '../data/treasurechests.js';
import { addMarkBonusChest } from './markchests.js';
import { input, getKeyBinding, keyBindingLabel } from '../core/input.js';
import { camera } from '../core/view.js';
import { performanceProfilerEnabled, profileEnd, profileExternalTiming, profileRecord, profileStart } from '../core/perfdiagnostics.js';
import { sfx, playMusic, stopMusic, setAmbience, stopAmbience, footsteps, stopIronExpressWhistleSfx, audioDiagnosticsEnabled, isAudioCombatActive, recordAudioDiagnosticMarker } from '../core/audio.js';
import { rand, pick, randi, chance, escapeHtml, dist, dist2, RNG, makeCanvas, fmtInt, swapKey, hexToRgb, clamp, shuffle } from '../core/util.js';
import { biomeTileSet, loadBiomeArt, mixedTileSet, keepTileSets } from '../core/assets.js';
import { loadArtFor, loadEnemySheets, enemyImage, markArtCaches, trimArtCaches } from '../core/enemyart.js';
import { loadClassArt } from '../core/classart.js';
import { preloadSkillSheets } from '../ui/icons.js';
import { dungeonAffixIconHTML } from '../ui/dungeonaffixicons.js';
import { developerRecordingActive } from '../core/developer-session.js';
import { applyUILayoutSettings } from '../ui/layoutcustomizer.js';
import { loadGearArt } from '../core/gearart.js';
import { loadHeld } from '../gfx/heldart.js';
import { preloadBarFx } from '../gfx/artfx.js';
import { SKILLS } from '../data/skills.js';
import { setClassItems, setRingContext, equipmentTierAtDepth } from '../data/items.js';
import { BREACH_BIOME, BREACH_WALLS } from '../data/biomes.js';
import { BIOMES, BETA_BIOMES, BIOME_BY_ID, TOWN_BIOME, ACT2_TOWN_BIOME, ACT3_TOWN_BIOME, drawBiome, biomeChoices, biomesForDepth, takeBiome, mixPartner, recordBiomeVisit, campaignActForBiome, campaignBiomeForDepth, campaignSpecialForDepth, chooseCampaignVariant, eligibleCampaignVariants } from '../data/biomes.js';
import { ARCH } from '../data/enemies.js';
import { resolveContactPassword } from './velscourcheats.js';
import { CLASSES } from '../data/classes.js';
import { generateDungeon, isRaidDepth } from '../world/dungeon.js';
import { findReachableInteractableSpot } from '../core/interactable-hit.js';
import { FINAL_DEPTH, MAX_DEPTH, depthLevel, blockStart, isSuperbossDepth, superbossForDepth, getActForDepth, isActFinaleDepth, ACTS } from '../data/depth.js';
import { addDefiance, clearDefiance, defianceText, tickBlessing } from './defiance.js';
import { snapshotHeresyProgression, restoreHeresyProgression, heresyDeathProgression, heresyDifficultyDepth, heresyChallengeMatches } from './heresyprogression.mjs';
import { heresyOriginEntryLocation, heresyOriginReturnPosition, placeHeresyExitAtBoss, consumeHeresySanctumPortal } from './heresyportal.mjs';
import { setupHappenings, announceDungeonAffixes, happeningsTick, eventImpsTick, spawnGuaranteedImp, townHappening, townTick, beginVictoryTownCelebration, recordDepth, markNemesis } from './happenings.js';
import { createTreasureImp } from './happenings.js';
import { IMP_BY_ID } from '../data/treasureimps.js';
import { setupWorldObjects, worldObjectsTick, clearWorldObjectBuffs } from './worldobjects.js';
import { setupDungeonEvent, dungeonEventTick } from './dungeonevents.js';
import { GREED_LEVELS, greedOf, greedWorld, greedPacks, setGreed, rollGreedAffixes, getGreedAffixPreview, getEndgameDungeonAffixes } from './greed.js';
import { assignPackLeader } from './packleaders.js';
import { pickMonsterArchetype } from './monsterroster.js';
import { findMimicSpawn } from './mimic.mjs';
import { spectateTick } from './spectate.js';
import { toggleSmite, getUltimate, executeUltimate } from './smite.js';
import { hearthTick, useHearth, hearthPortalActive, closeHearthPortals, getActiveHearth, returnFromHearth } from './hearth.js';
import { generateTown, makeTownTiles, rollTownWeather } from '../world/town.js';
import { generateBellmourn } from '../world/bellmourn.js';
import { generateAct2Town, makeAct2TownTiles, ACT2_TOWN_NAME } from '../world/act2town.js';
import { actSelectionRows, actFinaleExit, recordActFinaleProgress, act3Unlocked, act4Unlocked, campaignLoginTown } from './actselection.js';
import { buildTessarielKeep } from './tessarielskeep.js';
import { warmKeepHeroes } from './keepfolk.js';
import { releaseKeepArt, loadKeepArt } from '../gfx/keepart.js';
import { keepClear, keepDeath, keepBreach } from './keep.js';
import { isCurrentWorldForArtRelease, shouldReleaseCastle3D, shouldReleaseTownSheets } from './levelart.mjs';
import { generateOverworld } from '../world/overworld.js';
import { prepareCastleLayout } from '../world/castle-layout.js';
import { createOverworldScenario } from './overworld.js';
import { tickScenarioRuntime } from './scenario-runtime.js';
import { addWanderers } from './wanderers.js';
import { createSeaOfSandScenario } from './seaofsand.js';
import { loadSeaOfSandPack, releaseSeaOfSandPack } from '../gfx/seaofsand.js';
import { createDarkForestRun, createCastleRun } from './darkforest.js';
import { generateDarkForest } from '../world/darkforest.js';
import { loadDarkForestTrees } from '../gfx/darkforest.js';
import { generateBreach } from '../world/breach.js';
import { createBreachRun, chestAt, breachMonster } from './breach.js';
import { breachDepth, breachLevel, BREACH_ART, BREACH_ARCHS, MAX_BREACH_FLOOR, resolveDepthDestination } from '../data/breach.js';
import { useAlpine } from './alpine.js';
import { alpineScene, buildAlpine3D, loadAlpine3D } from '../gfx/alpine3d.js';
import { castle3dTick } from './castle3d.js';
import { useTerrain, prepareCastleTerrain, prepareHeightmapTerrain, prepareRockTextures } from '../gfx/terrain.js';
import { generateTower, TOWER_VARIANTS } from '../world/tower.js';
import { createTowerRun, useTower } from './tower.js';
import { buildTower3D, loadTower3D, tower3dReady, towerScene } from '../gfx/tower3d.js';
import { generateCaverns, CAVE_VARIANTS } from '../world/caverns.js';
import { createCaveRun, useCaverns } from './caverns.js';
import { buildCave3D, loadCave3D, cave3dReady, caveScene } from '../gfx/cave3d.js';
import { buildSpires3D, spiresScene, useSpires } from '../gfx/spires3d.js';
import { generateDunes } from '../world/dunes.js';
import { createDuneRun, useDunes } from './dunes.js';
import { buildDunes3D, loadDunes3D, dunes3dReady, dunesScene } from '../gfx/dunes3d.js';
import { DUNE_VARIANTS } from '../data/dunes.js';
import { loadCastlePack, releaseCastlePack } from '../gfx/castle.js';
import { loadCastle3D, releaseCastle3D, loadBaked, castle3dState, warmBaked } from '../gfx/castle3dart.js';
import { CASTLE_VARIANTS } from '../data/castles.js';
import { locationMusicKind } from './musicrouting.mjs';
import { recordLegacyEvent, recordLegacyEnvironmentCompletion, recordLegacySkillState } from './legacy.mjs';
import { toggleLegacy } from '../ui/legacy.mjs';

import { generateSkyship } from '../world/skyship.js';
import { warmSky } from '../gfx/skyship.js';
import { createSkyBattle } from './skybattle.js';
import { SKY_ALL } from '../data/skybattle.js';
import { generateSeaship } from '../world/seaship.js';
import { ensureAccessibleTargets, nearestReachableStand } from '../world/accessibility.js';
import { createSeaBattle, useSea, pickSeaVariant } from './seabattle.js';
import { loadFleet, loadSea3D, sea3dReady, seaScene } from '../gfx/seabattle3d.js';
import { SEA_VARIANTS } from '../data/seabattle.js';
import { TOWNSFOLK } from '../data/townsfolk.js';
const TOWNSFOLK_KNIGHTS = TOWNSFOLK.filter((q) => q.knight).map((q) => q.spriteId);
function applyDungeonAffixWorldEffects(world, ids = world?.dungeonAffixes || []) {
  if (!world || world.dungeonAffixWorldEffectsApplied) return false;
  world.dungeonAffixWorldEffectsApplied = true;
  const affixes = new Set(ids);
  if (affixes.has('bloodmoon')) {
    world.lootMul = (world.lootMul || 1) * DUNGEON_AFFIX_CONFIG.bloodmoon.lootMultiplier;
    world.darkK = Math.max(world.darkK || 0, DUNGEON_AFFIX_CONFIG.bloodmoon.darkness);
  }
  if (affixes.has('golden')) world.goldMul = (world.goldMul || 1) * DUNGEON_AFFIX_CONFIG.golden.goldMultiplier;
  if (affixes.has('treasure_hoard')) world.goldMul = (world.goldMul || 1) * 1.25;
  if (affixes.has('champions_bounty')) world.lootMul = (world.lootMul || 1) * 1.2;
  if (affixes.has('cursed_fortune')) world.lootMul = (world.lootMul || 1) * 1.2;
  if (affixes.has('legendary_hunt')) world.lootMul = (world.lootMul || 1) * 1.25;
  if (affixes.has('gemstone_infusion')) world.gemDropMul = 1.5;
  if (affixes.has('darkness')) world.darkK = Math.max(world.darkK || 0, DUNGEON_AFFIX_CONFIG.darkness.darkness);
  if (affixes.has('dense_fog')) world.darkK = Math.max(world.darkK || 0, DUNGEON_AFFIX_CONFIG.darkness.darkness + 0.2);
  return true;
}
const DUNGEON_ELEMENTAL_HAZARDS = {
      wildfire: { el: 'fire', radius: 1.6, damage: 0.07, interval: [11, 17], fx: 'fire' },
      blizzard: { el: 'cold', radius: 2.3, damage: 0.045, interval: [12, 18], fx: 'frost', o: { slow: true } },
      acid_rain: { el: 'acid', radius: 3.2, damage: 0.04, interval: [9, 14], fx: 'poison', area: true, duration: 3, o: { poison: true } },
      lava_pools: { el: 'fire', radius: 1.8, damage: 0.055, interval: [10, 16], fx: 'fire', area: true, duration: 4 },
      frozen_ground: { el: 'cold', radius: 2.1, damage: 0.025, interval: [12, 19], fx: 'frost', area: true, duration: 5, o: { slow: true } },
      chain_lightning: { el: 'light', radius: 2, damage: 0.06, interval: [8, 13], fx: 'storm', o: { stun: true } },
      toxic_fog: { el: 'poison', radius: 2.2, damage: 0.035, interval: [11, 16], fx: 'poison', area: true, duration: 5, o: { poison: true } },
      meteor_shower: { el: 'fire', radius: 1.8, damage: 0.09, interval: [12, 19], fx: 'meteor', warning: 1.25 },
      arcane_storm: { el: 'arcane', radius: 2.1, damage: 0.06, interval: [10, 16], fx: 'nova' },
      electrified_ground: { el: 'light', radius: 2.4, damage: 0.04, interval: [12, 18], fx: 'storm', area: true, duration: 3, o: { stun: true } },
      inferno: { el: 'fire', radius: 2, damage: 0.035, interval: [10, 15], fx: 'explosion' },
      hailstorm: { el: 'cold', radius: 1.8, damage: 0.05, interval: [9, 15], fx: 'frost', o: { slow: true } },
      elemental_chaos: { randomElement: true, radius: 2, damage: 0.055, interval: [10, 16], fx: 'nova' },
      unstable_elements: { randomElement: true, radius: 1.8, damage: 0.05, interval: [8, 14], fx: 'explosion' },
    };
const DUNGEON_ENVIRONMENT_HAZARDS = {
      earthquake: { el: 'phys', radius: 3, damage: 0.055, interval: [12, 18], fx: 'earth', o: { stun: true } },
      falling_debris: { el: 'phys', radius: 1.7, damage: 0.075, interval: [9, 14], fx: 'meteor', warning: 1.1 },
      collapsing_ground: { el: 'phys', radius: 2.4, damage: 0.06, interval: [13, 20], fx: 'earth', area: true, duration: 3 },
      spike_traps: { el: 'phys', radius: 1.3, damage: 0.08, interval: [8, 14], fx: 'spike', warning: 0.8 },
      cursed_totems: { el: 'shadow', radius: 2.2, damage: 0.04, interval: [14, 20], fx: 'void', area: true, duration: 4 },
      explosive_barrels: { el: 'fire', radius: 2.1, damage: 0.1, interval: [13, 20], fx: 'explosion', warning: 1.2 },
      haunted_grounds: { el: 'shadow', radius: 2.2, damage: 0.055, interval: [12, 18], fx: 'void', area: true, duration: 3 },
      blood_pools: { el: 'phys', radius: 1.9, damage: 0.04, interval: [12, 19], fx: 'blood', area: true, duration: 5, o: { bleed: true, slow: true } },
      unstable_rifts: { el: 'arcane', radius: 2.4, damage: 0.07, interval: [14, 20], fx: 'nova' },
      gravity_wells: { el: 'arcane', radius: 2.5, damage: 0.035, interval: [15, 22], fx: 'void', area: true, duration: 4 },
      corrupted_shrines: { el: 'shadow', radius: 2.1, damage: 0.05, interval: [16, 23], fx: 'void', area: true, duration: 3 },
      arcane_mines: { el: 'arcane', radius: 1.6, damage: 0.085, interval: [9, 15], fx: 'nova', warning: 1.25 },
      living_dungeon: { el: 'shadow', radius: 2.2, damage: 0.06, interval: [15, 22], fx: 'void' },
    };
const DUNGEON_CHAOS_HAZARDS = {
      wild_magic: { randomElement: true, radius: 1.9, damage: 0.06, interval: [10, 16], fx: 'nova' },
      chaos_orbs: { el: 'arcane', radius: 1.4, damage: 0.04, interval: [8, 13], fx: 'nova', area: true, duration: 4 },
      unstable_reality: { randomElement: true, radius: 2.2, damage: 0.045, interval: [11, 17], fx: 'void', area: true, duration: 3 },
      cataclysm: { randomElement: true, radius: 3.4, damage: 0.12, interval: [18, 26], fx: 'meteor', warning: 1.35, spread: 8, log: 'A cataclysmic force gathers nearby.' },
      velscour_s_wrath: { el: 'shadow', radius: 2.5, damage: 0.09, interval: [16, 24], fx: 'void', warning: 1.1 },
    };
const DUNGEON_SPAWN_SCHEDULES = {
      endless_horde: [18, 28, 2, 'normal'], necromantic_ritual: [22, 32, 1, 'normal'],
      demonic_portals: [20, 31, 2, 'champion'], broodmother: [18, 26, 1, 'normal'],
      shadow_clones: [19, 28, 1, 'normal'], swarm_infestation: [14, 21, 3, 'normal'],
      bone_legion: [22, 34, 2, 'normal'], infernal_invasion: [20, 30, 2, 'champion'],
      elemental_convergence: [19, 29, 1, 'normal'], reinforced_packs: [24, 34, 3, 'normal'],
      doppelgangers: [24, 36, 1, 'champion'], swarming: [18, 28, 2, 'normal'],
      summoning_bosses: [18, 28, 2, 'normal'], double_champions: [22, 34, 2, 'champion'], elite_reinforcements: [20, 32, 1, 'champion'], haunted_grounds: [21, 32, 1, 'normal'], unstable_rifts: [18, 28, 1, 'normal'],
      ambushing: [20, 30, 1, 'normal'], living_dungeon: [22, 34, 1, 'normal'],
    };
import { Cine, CINE_FAST } from './cinema.js';
import { lights, updateVfx } from '../gfx/vfx.js';
import { World } from './world.js';
import { Player } from './player.js';
import { makeMonster, makeElite, Monster, removeShrinePhoenixCompanions } from './monster.js';
import { Area, Delayed, Projectile } from './hazards.js';
import { EXTRA_AFFIX_HAZARDS } from './affixcatalogruntime.js';
import { clearRims } from './creature.js';
import { applyTrait, rollTrait, ambushTick, madnessTick, unleashMadness, enter } from './mayhem.js';
import { hit, kill } from './combat.js';
import { makeRaidBoss, RAID_BOSSES } from './raid.js';
import { ART_BY_ID } from '../data/bestiary.js';
import { applyBossMechanics } from './phobosbosses.js';
import { recordDeveloperDiagnosticEvent } from '../core/developer-diagnostics.js';
import { dropChest, GroundItem, dropEndgameCompletionRewards, ensureEndgameCompletionChest, endgameCompletionChestCurrentTierChance, endgameCompletionChestMaxEquipmentTier, endgameCurrentTierChance, rollGroundItem } from './loot.js';
import { initializeCharacterLootFilters } from './lootfilter.js';
import { renderWorld, drawMinimap, preloadTownSheets, releaseTownSheets, propReach, warmCastleFloorChunks, warmVisibleFloorChunks } from './render.js';
import { controls } from './controls.js';
import { writeSave, newCharData, migrate } from './save.js';
import { selectDeathTaunt, randomDeathTaunt } from './deathtaunts.js';
import { grantDeathGift } from './deathgift.js';
import { clearVfx, floatText, sparkle, addEffect, Ring, Bolt } from '../gfx/vfx.js';
import { Meter } from './dpsmeter.js';
import { UI } from '../ui/ui.js';
import { HUD } from '../ui/hud.js';
import { Vendor } from '../ui/vendor.js';
import { Stash } from '../ui/stash.js';
import { JewelBox } from '../ui/jewelbox.js';
import { startTownLife } from './townlife.js';
import { startAct2AmbientCritters } from './townanimals.js';
import { toggleInventory, toggleCharacter } from '../ui/inventory.js';
import { toggleTree, showFirstSkillTutorial } from '../ui/skills.js';
import { toggleTalents } from '../ui/talents.js';
import { toggleQuest } from '../ui/quest.js';
import { setupVelscour } from './velscour.js';
import { canReceiveMovementAffix, shouldSpawnTwinGuardian } from './targeted-guards.js';
import { loadVelscourThrone } from '../gfx/velscourthrone.js';
import { offerCommissions, setupCommissions, commissionClear, wantedBiomes, LINE_BY_ID, commState } from './commissions.js';
import { titleScreen, hide as hideScreen, deathScreen, pauseMenu, settingsDialog, helpDialog } from '../ui/screens.js';
import { LoadingScreen } from '../ui/loading.js';
// Infinite Endgame and shared endgame progression systems.
import { endgameUnlocked, campaignVictoryRecorded, unlockEndgame, endgame, canEarnInfernalMarks } from './endgame.js';
import { heresySpawns, heresyWorld, heresyBegin, heresyTick, heresyMonster, heresiesOf, heresyRank, HERESY_MAX_RANK, worldRank, MARKS_RANK, spawnHeresyEncounters } from './heresies.js';
import { unboundReady, spendKeys, keysOf, canEnterUnbound, spendUnboundKey, unboundWaypoints, MAX_UNBOUND_DEPTH, isUnboundCheckpointFloor, unboundDepth } from './unbound.js';
import { PHOBOS_EXPEDITION, createPhobosExpeditionState, expeditionDurationMs, expeditionProgressionDepth, tickPhobosExpedition, capturePhobosExpeditionWorld, addPhobosExpeditionStat, failPhobosExpedition } from '../data/phobos-expedition.mjs';
import { grantMarksWithBonus, saveMarkXp, prepareCharacterMarkProgress } from './marks.js';
import { createEndgameRun, endgameRunResumeCandidate, abandonEndgameRunAfterDeath, tickEndgameRun, endgameRunProgress, serializeEndgameRun, restoreEndgameLootSnapshot, recordEndgameBossDeath, endgameBossRuntimeId, endgameExitPosition, recordEndgameEvent, completeEndgameRun, endgameRewardBonus, evaluateEndgameAwards, isEndgameForce, endgameClockNow, claimEndgameRun, advanceTimedEndgameProgression, finalizeEndgameWorld } from './endgame-run.js';
import { Heresies } from '../ui/heresies.js';
import { Marks } from '../ui/marks.js';
import { MacrosUI } from '../ui/macros.js';
import { REGIONS, regionOf, regionNeeds, rollRegionVariant } from './regions.js';
import './regions/index.js';
import { Macros } from './macros.js';


function resolveDungeonLayoutSeed(character, depth, biome) {
  const reg = regionOf(biome);
  const freshEndgameRetry = depth > FINAL_DEPTH && character.endgameFreshRetry === true;
  const kept = freshEndgameRetry ? null : reg?.kept ? reg.kept(character, depth) : null;
  const resumeCandidate = endgameRunResumeCandidate(character.activeEndgameRun, depth, biome.id);
  const resumeSeed = Number(resumeCandidate?.layoutSeed);
  return kept ? kept.seed : resumeCandidate && Number.isFinite(resumeSeed) ? resumeSeed : (Math.random() * 1e9) | 0;
}

async function prepareCastleLayoutForEntry(character, depth, biome) {
  if (biome.id !== 'castle') return { layout: null, seed: null };
  const seed = resolveDungeonLayoutSeed(character, depth, biome), variant = G.castleNext;
  G._castleLayoutGenerationDiagnostic = { variant, depth, source:'worker', fallback:false };
  const started = profileStart();
  try {
    const prepared = await prepareCastleLayout(depth, variant, seed);
    if (started) profileExternalTiming('castle.layoutWorkerGeneration', started, { biome: biome.id, depth, variant, async: true });
    return { layout: prepared.gen, seed };
  } catch (error) {
    G._castleLayoutGenerationDiagnostic = { variant, depth, source:'main-thread-fallback', fallback:true };
    if (started) profileExternalTiming('castle.layoutWorkerFallback', started, { biome: biome.id, depth, variant, async: true });
    recordDeveloperDiagnosticEvent('castle-layout-worker-fallback', { biome: biome.id, depth, variant, message: String(error?.message || error).slice(0, 400) }, 'info');
    return { layout: null, seed };
  }
}

const STEP_SURFACE = { sunken: 'water', plague: 'water', sewers: 'water', serpent: 'water', library: 'wood', gilded: 'wood', sea_of_sand:'sand', dark_forest:'wood', skyship:'wood', pirate_seas:'wood' };   // footstep sounds; default stone
const CONTACT_TRAVEL_FIELDS = [
  'depth', 'deepest', 'cleared', 'nextBiome', 'nextOmen', 'dungeonAffixes', 'nextAffixes',
  'activeEndgameRun', 'endgameRunClaims', 'endgameAwardIds', 'endgameHighestUnlockedDepth',
  'keys', 'unbound', 'unboundExploration', 'breach', 'rifts', 'visitedAct2Town', 'visitedAct3Town',
  'visitedAct4Town', 'act2AutoTravelDone', 'act3AutoTravelDone', 'act4AutoTravelDone', 'lastTown',
  'lastRegionVariant', 'lastCastle', 'lastSand', 'lastSeaVariant', 'lastSkyVariant', 'seaVariant',
  'skyVariant', 'townVictoryFireworksDone', 'townVictoryFireworksPending', 'greedAffixPreview',
  'seaOfSandRuns', 'darkForestRuns', 'mountainRuns', 'summitRuns', 'seaSeen', 'skySeen',
  'biomeBag', 'biomeBagRegistryTokens', 'overworldMisses', 'overworldLastVisit',
  'lastBiome', 'lastPhobosDistrict',
];
function copyContactValue(value) {
  if (value === undefined) return undefined;
  try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); }
}

let dungeonEntrySequence = 0;
function dungeonEntryContext(character, depth, biome, extra = {}) {
  return {
    entryId: extra.entryId || null,
    entryMethod: extra.entryMethod || 'depth-transition',
    characterId: character?.id || null,
    classId: character?.classId || null,
    depth: Number.isFinite(Number(depth)) ? Number(depth) : null,
    deepest: Number.isFinite(Number(character?.deepest)) ? Number(character.deepest) : 0,
    highestUnlockedDepth: Number.isFinite(Number(character?.endgameHighestUnlockedDepth)) ? Number(character.endgameHighestUnlockedDepth) : null,
    campaignFinaleCleared: !!character?.cleared?.[FINAL_DEPTH],
    biome: typeof biome === 'string' ? biome : biome?.id || null,
    greed: greedOf(character),
    affixes: Array.isArray(character?.nextAffixes) ? [...character.nextAffixes] : [],
    ...extra,
  };
}

const VELSCOUR_TAUNT_STARTS = [
  'WHY ARE YOU TRYING TO CONTACT VELSCOUR', 'WHAT MADE YOU THINK VELSCOUR WANTS TO HEAR FROM YOU',
  'DID YOU REALLY EXPECT VELSCOUR TO ANSWER', 'WHO TOLD YOU VELSCOUR TAKES MESSAGES',
  'IS THIS HOW YOU PLAN TO CHALLENGE VELSCOUR', 'DO YOU HAVE A DEATH WISH OR JUST POOR MANNERS',
  'WHY SUMMON A DEMON LORD WHEN YOU CAN BOTHER ANYONE ELSE', 'DID THE GRAVEYARD RECOMMEND THIS CONTACT METHOD',
  'ARE YOU LOST OR JUST COMMITTED TO MAKING THINGS WORSE', 'WHAT PART OF DOOM DID YOU MISTAKE FOR CUSTOMER SERVICE',
  'DID YOU BRING A MESSAGE OR JUST YOUR LAST WORDS', 'WHY IS YOUR FIRST IDEA ALWAYS THE MOST CURSED ONE',
  'DO YOU THINK HELL HAS A RECEPTION DESK', 'HOW MANY BAD DECISIONS FIT IN ONE SHORT MESSAGE',
  'ARE YOU TRYING TO NEGOTIATE WITH THE END OF YOU', 'DID YOUR COMMON SENSE DIE BEFORE YOU GOT HERE',
  'WHAT COULD POSSIBLY GO WRONG THIS TIME', 'WHY ASK THE ABYSS TO NOTICE YOU',
  'IS THIS BRAVERY OR A VERY SPECIFIC KIND OF STUPID', 'DID YOU THINK THE DEMON LORD WAS BETWEEN APPOINTMENTS',
];
const VELSCOUR_TAUNT_ENDS = [
  'He is busy polishing the thing that will end your adventure.', 'The abyss has a strict no refunds policy.',
  'Your courage is adorable. Your odds are not.', 'Hell called; it said to stop making it awkward.',
  'Please leave a message after the screaming.', 'The last visitor left as a cautionary stain.',
  'He read your aura and marked it spam.', 'Your odds are somewhere beneath the floor.',
  'This conversation may be recorded for the inquest.', 'Even the skeletons are embarrassed for you.',
  'The waiting room is just a pit with better lighting.', 'He is currently unavailable for mortal nonsense.',
  'Your bravery has been forwarded to the nearest grave.', 'The reply window is sealed until the heat death of hope.',
  'A single black candle is being lit in your honor.', 'The demons drew lots. Nobody wanted to answer.',
  'You have reached the bottom of the bad idea barrel.', 'Please hold. Eternity is estimated at eternity.',
  'Your message will be delivered by a very nervous imp.', 'There is no safe word in the terms of service.',
  'Somewhere, a lich just sighed at your decision.', 'The abyss knows your name and still declined.',
  'This is why the dead keep their phones on silent.', 'Try again when your survival instinct returns.',
  'Your next of kin may appreciate the initiative.',
];
const VELSCOUR_TAUNTS = VELSCOUR_TAUNT_STARTS.flatMap((start) => VELSCOUR_TAUNT_ENDS.map((end) => `${start}? ${end}`));

let townCache = null, townTiles = null;
let act2TownCache = null, act2TownTiles = null;
let act3TownCache = null;
let saveT = 0;
let automapCanvas = null;

// Give the loading overlay a couple of paint opportunities before expensive synchronous setup begins.
function yieldForLoadingPaint() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && !document.hidden) {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    } else setTimeout(resolve, 0);
  });
}

// Keep-specific asset preparation is useful, but slow saved-gear decoding must never strand the player on the loader.
function waitBounded(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(resolve, ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Build the level's monster sprites (palette swap, hit flash, corpse shade) behind the loading screen: each swap reads
// pixels back from the GPU, and doing that on a monster's first hit or death stalled the frame (worst on phones).
// Yields every ~40 ms so the loading screen keeps painting (not while hidden: a hidden page's chained timers can wait a minute).
async function warmEnemyArt(w) {
  const seen = new Set();
  const castleWarmup = !!w.map?.castleVariant;
  const warmupStarted = castleWarmup ? performance.now() : 0;
  let t = performance.now();
  const warmupDiagnostic = castleWarmup ? { sprites:0, totalMs:0, maxSpriteMs:0, slowest:[] } : null;
  const warmSprite = (id, swap) => {
    const started = castleWarmup ? performance.now() : 0;
    const image = enemyImage(id, swap);
    if (image) { enemyImage(id, swap, 'flash'); enemyImage(id, swap, 'dark'); }
    if (!castleWarmup) return;
    const durationMs = performance.now() - started;
    warmupDiagnostic.sprites++;
    warmupDiagnostic.totalMs += durationMs;
    warmupDiagnostic.maxSpriteMs = Math.max(warmupDiagnostic.maxSpriteMs, durationMs);
    if (durationMs >= 25) {
      warmupDiagnostic.slowest.push({ art:id, durationMs:+durationMs.toFixed(2) });
      warmupDiagnostic.slowest.sort((a,b)=>b.durationMs-a.durationMs);
      warmupDiagnostic.slowest.length = Math.min(5, warmupDiagnostic.slowest.length);
    }
  };
  markArtCaches();
  if (w.chests?.some((chest) => chest.chestType === 'mimic')) {
    await loadEnemySheets(['special/mimic']);
    if (G.world !== w) return;
    const key = 'chest_mimic|' + swapKey(null);
    seen.add(key);
    warmSprite('chest_mimic', null);
  }
  for (const c of w.creatures) {
    if (!c.art || G.world !== w) continue;
    const k = c.art + '|' + swapKey(c.swap);
    if (seen.has(k)) continue;
    seen.add(k);
    warmSprite(c.art, c.swap);
    if (performance.now() - t > 40 && !document.hidden) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
  }
  // and the looks the level has chosen for what arrives later (waves, ambushes, summons), so their first frame
  // doesn't build them
  for (const l of (w.looks && w.looks.all ? w.looks.all() : [])) {
    if (!l || !l.art || G.world !== w) continue;
    const k = l.art + '|' + swapKey(l.swap);
    if (seen.has(k)) continue;
    seen.add(k);
    warmSprite(l.art, l.swap);
    if (performance.now() - t > 40 && !document.hidden) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
  }
  // what earlier levels built and this one never asked for goes (a long run carried every level's sprites)
  if (warmupDiagnostic) {
    warmupDiagnostic.totalMs = +(performance.now() - warmupStarted).toFixed(2);
    warmupDiagnostic.maxSpriteMs = +warmupDiagnostic.maxSpriteMs.toFixed(2);
    w._castleEnemyArtWarmupDiagnostic = warmupDiagnostic;
  }
  if (G.world === w) { trimArtCaches(); clearRims(); }
}

async function warmLevelArt(w) {
  if (w.map.hgt) {
    const terrainStarted = profileStart();
    if (w.map.castleVariant) await prepareCastleTerrain(w.map);
    else await prepareHeightmapTerrain(w.map);
    if (terrainStarted) profileExternalTiming('terrain.heightMapPreparation', terrainStarted, { biome: w.biome?.id, variant: w.map.castleVariant, mapTiles: w.map.w * w.map.h, columns: w.map._terr?.order?.length || 0, ...(w.map._heightmapTerrainPreparationDiagnostic || {}) });
    const rockStarted = profileStart(), rockTexture = await prepareRockTextures(w.map.voidFace || '');
    w._cliffTexturePreparationDiagnostic = rockTexture;
    if (rockStarted) profileExternalTiming('terrain.cliffTexturePreparation', rockStarted, { biome:w.biome?.id, ...(rockTexture || {}) });
  }
  warmSky(w); // the Sky Battle's clouds
  if (w.seaState && w.seaState.warm) w.seaState.warm(); // the Pirate Seas' Lampwardens (recoloured townsfolk sheets)
  if (w.map.c3struct || w.sky) {
    const bakedWarmup = await warmBaked(G.ctx); // the baked 3D pages (the Castle's masonry, the airships)
    if (w.map.castleVariant) w._castleBakedWarmupDiagnostic = bakedWarmup;
  }
  if (w.map.castleVariant) {
    const floorStarted = profileStart();
    const chunks = await warmCastleFloorChunks(w);
    if (floorStarted) profileExternalTiming('castle.visibleFloorChunkWarmup', floorStarted, { variant:w.map.castleVariant, chunks, ...(w._castleFloorWarmupDiagnostic || {}) });
  } else {
    const floorStarted = profileStart();
    const chunks = await warmVisibleFloorChunks(w);
    if (floorStarted) profileExternalTiming('dungeon.visibleFloorChunkWarmup', floorStarted, { biome:w.biome?.id, chunks, ...(w._floorChunkWarmupDiagnostic || {}) });
  }
  await warmEnemyArt(w);
}

// Let go of the art the level being built doesn't use: the Castle (~120 MB decoded) and Sea of Sand packs,
// townsfolk sheets. Called by the level-entry flows once the new level's art is in (never on the way through town:
// a hero going back to the same biome keeps its pack); buildDungeon alone keeps everything, for tests and tools.
// A run through many biomes kept all of it, plus every level's monster sprites, rims and silhouettes (~590 MB of
// images and canvases after 30 levels, ~290 MB now). Everything reloads from the HTTP cache when needed.
// (The painted biome packs stay: there are only a few, and fetching one again decoded a second copy while the
// browser still held the first, which cost more renderer memory than it saved.)
function releaseLevelArt(biome, expectedWorld = null) {
  // Entry flows warm art asynchronously. A stale transition must not unload
  // packs still used by a different world that became active in the meantime.
  if (!isCurrentWorldForArtRelease(expectedWorld, G.world)) return false;
  const activeBiome = G.world?.biome || biome;
  if (activeBiome?.id !== 'castle' && !regionOf(activeBiome)?.castleArt) releaseCastlePack(); // (a region drawn with its masonry keeps it)
  // Tessariel's Keep shares the baked 3D renderer state with Castle/Skyship.
  // A prior async level-art cleanup could finish after the Keep entered and
  // release its only architecture atlas, leaving an otherwise populated town
  // almost bare. Keep the bake while the active world owns it.
  const keepTransitionPending = !!G.game?._enteringTessarielKeep;
  if (shouldReleaseCastle3D(activeBiome, G.world, keepTransitionPending)) releaseCastle3D();
  if (activeBiome?.id !== 'sea_of_sand' && activeBiome?.id !== 'scorpion_king_pyramid') releaseSeaOfSandPack(); // loadArtFor fetches it again for ss_ monsters elsewhere
  if (shouldReleaseTownSheets(activeBiome, G.world, keepTransitionPending)) releaseTownSheets();
  return true;
}

let hudCine = false;
/** A world during a cut scene: the scene's actors (leaps, scripted walks), townsfolk, effects and the director move;
 * nobody fights and nobody takes input. */
function cineTick(w, dt) {
  w.time += dt;
  lights.length = 0;
  for (const c of w.creatures) if (c.entering && !c.dead) c.update(dt);
  for (const n of w.npcs) n.update && n.update(dt);
  tickScenarioRuntime(w, dt);
  updateVfx(dt, w);
}

export const game = {
  // ------------------------------------------------------------ characters
  // async: the class's art pack (if it has one) loads first, because it names the class's catalog items
  async newChar(classId, name) {
    await this.loadClassPack(classId);
    const c = newCharData(classId, name);
    this.startChar(c, true);
  },
  async loadChar(c) {
    await this.loadClassPack(c.classId, c);
    this.startChar(migrate(c), false);
  },
  async loadClassPack(classId, char = null) {
    let shown = false;
    const slow = setTimeout(() => {
      shown = true;
      LoadingScreen.show({
        title: 'VELSCOUR',
        subtitle: 'Awakening Hero',
        text: 'Summoning class regalia…',
        progress: 35,
      });
    }, 250);
    const [meta] = await Promise.all([loadClassArt(classId), loadGearArt(classId), loadHeld(classId, char), preloadSkillSheets(classId)]);
    clearTimeout(slow);
    if (shown) {
      LoadingScreen.setProgress(100, 'Hero ready');
      await LoadingScreen.hide();
    }
    setClassItems(classId, meta);
  },

  startChar(c, fresh) {
    // Hearthstone portals point at a runtime dungeon instance and must never
    // leak across character switches.
    closeHearthPortals();
    Macros.reset();
    G.critterTutorial = null;
    hideScreen();
    initializeCharacterLootFilters(c);
    G.char = c;
    prepareCharacterMarkProgress(c); // eligible heroes attach to the same already-migrated account progress
    applyUILayoutSettings();
    preloadSkillSheets(c.classId);
    setRingContext(c.classId, c.skills);
    const p = new Player(c);
    G.player = p;
    p.recompute();
    p.hp = p.maxHp; p.mana = p.maxMana;
    G.mode = 'game';
    HUD.show(true);
    UI.refresh();
    Vendor.restock();
    // Login always resumes at this character's highest unlocked campaign town;
    // ordinary returns still use the last town the player chose.
    // Some login towns load asynchronously (Act II-IV). Restore after the
    // selected town has finished building and laying out its HUD so its default
    // initialization cannot overwrite the saved profile before the first paint.
    const townEntry = this.enterTown(true);
    void Promise.resolve(townEntry).then(() => {
      if (G.char === c) applyUILayoutSettings();
    }).catch((error) => console.warn('Could not restore the saved interface layout after character entry:', error));
    setTimeout(() => {
      if (G.char !== c || (G.world && G.world.kind !== 'town')) return;   // (a test or the skull has already taken the hero elsewhere)
      if (c.riftCompletionPending?.version === 1) this.recoverLegacyEndgameLoot(c);
      const equipmentSummary = c.equipmentMigrationSummary;
      if (equipmentSummary?.version >= 1 && !equipmentSummary.acknowledged) {
        const lines = [];
        if (equipmentSummary.appearanceIdentifiers) lines.push(`${equipmentSummary.appearanceIdentifiers} existing items received stable artwork identities. Their gameplay properties were retained except for conversions listed below.`);
        if (equipmentSummary.accountStoredArtworks) lines.push(`${equipmentSummary.accountStoredArtworks} account-stored items received stable artwork identities.`);
        if (equipmentSummary.modifiedItems) lines.push(`${equipmentSummary.modifiedItems} items were updated.`);
        if (equipmentSummary.armorBaseChanges) lines.push(`Base armor was recalculated for ${equipmentSummary.armorBaseChanges} items using their item level, equipment tier, and slot. Other item properties were preserved.`);
        if (equipmentSummary.socketCapacityChanges) lines.push(`Socket capacities were recalculated for ${equipmentSummary.socketCapacityChanges} items using their equipment slot and tier. Excess socketed gems were returned without charge.`);
        if (equipmentSummary.removedProperties) lines.push(`${equipmentSummary.removedProperties} obsolete properties were removed.`);
        if (equipmentSummary.recoveredGems || equipmentSummary.recoveredSigils) lines.push(`${equipmentSummary.recoveredGems} gems and ${equipmentSummary.recoveredSigils} Sigils were recovered to your Gem Bag or protected storage.`);
        if (equipmentSummary.convertedTrinkets) lines.push(`${equipmentSummary.convertedTrinkets} legendary powers were moved onto trinkets.`);
        const actualRecoveryItems = Array.isArray(c.equipmentRecovery) ? c.equipmentRecovery.length : 0;
        if (actualRecoveryItems) lines.push(`${actualRecoveryItems} items are in protected Equipment Recovery. Open Inventory and choose Equipment Recovery to retrieve them.`);
        if (lines.length) UI.dialog({
          title: 'Equipment Update Summary',
          html: `<p>Your equipment update is complete. Review the changes below.</p><ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>${actualRecoveryItems ? '<p class="dim">Recovery storage belongs to this character and remains available until each item is collected.</p>' : ''}`,
          buttons: [{ label: 'Done', fn: () => { equipmentSummary.acknowledged = true; this.autosave(); } }],
        });
      }
      if (fresh) {
        UI.centerMsg('HERRINGTON HOLLOW', 'The last town above the abyss', 3.5);
        UI.log(`Welcome, ${escapeHtml(c.name)}. Visit the vendors, then step into the <b style="color:#ff8050">portal</b> at the edge of town.`, '#ffe2a0');
        const key = (action) => escapeHtml(keyBindingLabel(getKeyBinding(action)));
        UI.log(`You have <b>1 skill point</b> — open Mastery (${key('skillTree')}) to learn your first ability.`, '#ffd860');
        UI.log(`Left-click to move/attack, right-click, 1–9 0 - = for skills, Z X R V for potions, ${key('character')} Character, ${key('inventory')} Inventory, ${key('skillTree')} Mastery, ${key('talents')} Aptitude, ${key('questLog')} Journal, ${key('legacy')} Legacy, ${key('velscourContact')} Velscour.`);
      }
      showFirstSkillTutorial();
    }, 400);
    this.autosave();
  },

  autosave() {
    if (!G.char || G.contactTravel || G.world?.contactTravel) return false;
    const saveStart = developerRecordingActive() ? profileStart() : 0;
    this.snapshotEndgameRun(G.char);
    if (G.world?.phobosExpedition && G.char?.phobosExpedition?.active) {
      const run = G.char.phobosExpedition.active, previousTiles = Number(run.stats?.tilesExplored) || 0;
      capturePhobosExpeditionWorld(run, G.world, G.player);
      const newlyExplored = Math.max(0, run.seenTiles.length - previousTiles);
      if (newlyExplored) {
        addPhobosExpeditionStat(run, 'tilesExplored', newlyExplored);
        recordLegacyEvent('phobosExpeditionProgress', { stat: 'tiles', amount: newlyExplored });
      }
    }
    const characterSaved = writeSave(G.char);
    const marksSaved = saveMarkXp();   // shared post-level-cap XP progress (game/marks.js)
    saveT = 0;
    if (saveStart) {
      profileRecord('save', profileEnd(saveStart));
      profileExternalTiming('save.autosave', saveStart, { keep: !!G.world?.keep, characterId: G.char.id || null });
    }
    return characterSaved && marksSaved;
  },

  // A prior Rift build could serialize unclaimed, already-earned completion
  // drops before returning to town. Preserve those exact drops once; never
  // reconstruct the old mode or grant its rewards a second time.
  recoverLegacyEndgameLoot(char = G.char) {
    const pending = char?.riftCompletionPending;
    const town = G.world;
    if (!pending || pending.version !== 1 || G.char !== char || town?.kind !== 'town') return false;
    const allowed = new Set(['item', 'gold', 'key']);
    const drops = Array.isArray(pending.loot) ? pending.loot : [];
    const recovered = [];
    try {
      for (const saved of drops) {
        if (!saved || !allowed.has(saved.kind) || !Number.isFinite(saved.x) || !Number.isFinite(saved.y) || (saved.kind === 'item' && !saved.item)) continue;
        const [x, y] = town.map?.randomNear?.(G.player?.x || 0, G.player?.y || 0, 2) || [G.player?.x || 0, G.player?.y || 0];
        const loot = new GroundItem(x, y, saved.kind, { item:saved.item, amount:saved.amount, t:saved.t, z:saved.z });
        town.addLoot(loot);
        recovered.push(loot);
      }
      char.riftCompletionPending = null;
      this.autosave();
      if (recovered.length) UI.log(`${recovered.length} previously earned completion drop${recovered.length === 1 ? ' was' : 's were'} recovered in town.`, '#bcecff');
      return true;
    } catch (error) {
      // Keep the source payload intact if any part of the recovery cannot be
      // applied, so a later load can retry without silently losing rewards.
      for (const loot of recovered) town.removeLoot?.(loot);
      console.error('Legacy completion loot recovery failed:', error);
      return false;
    }
  },

  snapshotEndgameRun(char = G.char) {
    const world = G.world, run = world?.endgameRun;
    if (!char || !run) return false;
    if (run.startedAt && !run.complete) {
      const now = endgameClockNow();
      tickEndgameRun(run, now, !!G.paused || !!G.cine);
      if (run.elapsedMs >= run.limitMs) run.expired = true;
    }
    char.activeEndgameRun = {
      version: 1, layoutSeed: Number(world.environmentTrapSeed) || 0,
      depth: run.depth, biome: run.biome, variant: run.variant,
      state: serializeEndgameRun(run),
    };
    run.lootSnapshot = (world.loot || []).filter((loot) => loot && !loot._lootRemoved && typeof loot.kind === 'string' && loot.kind.length)
      .map((loot) => ({ x:loot.x, y:loot.y, z:loot.z, vx:loot.vx, vy:loot.vy, vz:loot.vz, kind:loot.kind, amount:loot.amount,
        item:loot.item ? JSON.parse(JSON.stringify(loot.item)) : null, fades:loot.fades, t:loot.t, dropped:!!loot.dropped,
        completionReward:!!loot.endgameCompletionReward, riftCompletionReward:!!loot.riftCompletionReward, completionChestItem:!!loot.endgameCompletionChestItem,
        completionChestGold:!!loot.endgameCompletionChestGold, completionChestId:loot.completionChestId || null,
        suppressAutoPickup:!!loot.suppressAutoPickup, completionMagnet:!!loot.endgameDungeonMagnet,
        completionMagnetRunId:loot._endgameMagnetRunId || null, completionMagnetDeposited:!!loot._endgameMagnetDeposited,
        completionMagnetAttracted:!!loot._endgameMagnetAttracted, completionMagnetPickupFailed:!!loot._endgameMagnetPickupFailed,
        completionMagnetCollected:!!loot._endgameMagnetCollected }))
      .filter((loot) => Number.isFinite(loot.x) && Number.isFinite(loot.y));
    run.lootSnapshotCaptured = true;
    char.activeEndgameRun.state = serializeEndgameRun(run);
    return true;
  },

  startEndgameRunClock(world = G.world) {
    const run = world?.endgameRun;
    if (!run || run.startedAt || run.complete || G.world !== world) return false;
    run.startedAt = endgameClockNow();
    run.lastTickAt = run.startedAt;
    this.autosave();
    return true;
  },

  placeEndgameExitAtBossDeath(world, run = world?.endgameRun) {
    const exit = world?.portals?.find((portal) => portal.type === 'exit');
    if (!exit) return false;
    // Keep the portal beside the corpse and dropped loot. If the exact death
    // tile is blocked, choose the closest clear tile with a verified route from
    // the level start; this is computed once on completion, never per frame.
    const position = endgameExitPosition(world, run);
    if (!position) return false;
    exit.x = position[0]; exit.y = position[1];
    return true;
  },

  checkEndgameCompletion(world = G.world) {
    const run = world?.endgameRun, char = G.char;
    if (!run || !char || G.world !== world || world.endgameCompletionApplied) return false;
    const now = endgameClockNow();
    if (!run.complete) {
      const result = tickEndgameRun(run, now);
      if (!result.complete && !completeEndgameRun(run, now)) return false;
    }
    world.endgameCompletionApplied = true;
    world.endgameCompletionResult = run.result || evaluateEndgameAwards(run);
    // Move the still-locked exit to the completed encounter before creating
    // its Completion Chest, so the chest can be placed beside the actual exit.
    const exit = world.portals?.find((portal) => portal.type === 'exit');
    if (exit) this.placeEndgameExitAtBossDeath(world, run);
    const first = claimEndgameRun(char, run);
    if (first) {
      const legacyReward = endgameRewardBonus(run.result?.awards || [], { upgradePct:G.player?.st?.markEndgameRewards || 0 });
      const unbound = !!(world.unbound || world.unboundExploration);
      if (unbound) recordLegacyEvent('unboundComplete',{runId:run.id,environmentId:world.biome?.id});
      else recordLegacyEvent('endgameComplete',{
        runId:run.id,depth:run.depth,timed:!!run.timed,expired:!!run.expired,greed:greedOf(char),
        rank:Number(legacyReward.performanceRewardRank)||0,awards:(run.result?.awards||[]).map((award)=>award.id),
        environmentId:world.biome?.id,healthRatio:G.player?.maxHp>0?G.player.hp/G.player.maxHp:1,
        lastSeconds:Math.max(0,(run.limitMs-run.elapsedMs)/1000),noHit:Number(run.stats?.damageTaken)===0,
      });
      recordLegacyEnvironmentCompletion(world.biome?.id);
      const activeAffixes=(world.dungeonAffixes||[]).map((affix)=>typeof affix==='string'?affix:affix?.id).filter(Boolean);
      const activeHeresies=world.heresy?.ids || heresiesOf(char) || [];
      if (!unbound && (activeAffixes.length || activeHeresies.length)) recordLegacyEvent('affixClear',{affixes:activeAffixes,heresies:activeHeresies,runId:run.id});
      if (!unbound && activeAffixes.length>=5) recordLegacyEvent('affixesFive');
      char.endgameAwardIds ||= [];
      for (const award of run.result?.awards || []) {
        if (award?.id && !char.endgameAwardIds.includes(award.id)) char.endgameAwardIds.push(award.id);
      }
      char.cleared ||= {};
      char.cleared[run.depth] = true;
      char.deepest = Math.max(Number(char.deepest) || 0, run.depth);
      this.brokeThrough(run.depth);
      if (run.timed) this.awardFloorClear(run.depth, G.player?.st?.markEndgameRewards || 0);
      recordDepth(world, run.depth);
      if (run.timed) {
        const progression = advanceTimedEndgameProgression(char, run);
        world.endgameNextDepthUnlocked = progression?.nextDepth || null;
      }
      if (run.timed && !run.rewardsGranted) {
        const reward = endgameRewardBonus(run.result?.awards || [], { upgradePct:G.player?.st?.markEndgameRewards || 0 });
        const payout = dropEndgameCompletionRewards(world, reward);
        world.endgameRewardPayout = payout;
        run.rewardPayout = payout;
      }
    }
    // Freeze the ranked result and grant receipts before removing hostiles. The
    // cleanup itself has no death callbacks, so it cannot award kill loot/XP.
    finalizeEndgameWorld(world);
    ensureEndgameCompletionChest(world);
    if (exit) { exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit - return when ready'; }
    addEffect(new Ring(exit?.x || G.player?.x || 0, exit?.y || G.player?.y || 0, 0.2, 3, 1, '#40a0ff', 5));
    sfx('gate');
    UI.showEndgameCompletion?.(this.endgameCompletionData(world));
    UI.refresh();
    this.autosave();
    return true;
  },

  endgameCompletionData(world = G.world) {
    const run = world?.endgameRun, result = world?.endgameCompletionResult || run?.result;
    if (!run) return null;
    const progress = endgameRunProgress(run);
    const rewardBonus = result?.timed ? endgameRewardBonus(result.awards, { upgradePct:G.player?.st?.markEndgameRewards || 0 }) : { goldPct:0,xpPct:0,performancePoints:0,performanceRewardRank:0,bonusChestItems:0 };
    return { runId: run.id, biome: run.biome, name: world.biome?.name || run.biome, variant: run.variant,
      depth: run.depth, timed: !!run.timed, expired: !!run.expired, elapsedMs: run.elapsedMs,
      limitMs: run.limitMs, remainingMs: Math.max(0, run.limitMs-run.elapsedMs),
      forcesDefeated: run.forcesDefeated, forcesTotal: run.forcesTotal, forcePct: Math.floor(progress.forces*100), requiredForces: Math.round(run.requiredForces*100),
      bossDefeated: run.bossDefeated, bossTotal: run.bossTotal, deaths: run.stats?.deaths||0,
      awards: result?.awards || [], rewardBonus,
      performanceRewardRank:run.timed ? Number((world?.endgameRewardPayout || run.rewardPayout)?.performanceRewardRank ?? rewardBonus.performanceRewardRank) || 0 : 0,
      currentTierChance:run.timed ? endgameCompletionChestCurrentTierChance(
        (world?.endgameRewardPayout || run.rewardPayout)?.bonusChestItems ?? run.completionChest?.count ?? rewardBonus.bonusChestItems,
        endgameCompletionChestMaxEquipmentTier(run.depth, G.char?.level)) : 0,
      bonusChestItems:run.timed ? Math.max(0, Number((world?.endgameRewardPayout || run.rewardPayout)?.bonusChestItems ?? run.completionChest?.count) || 0) : 0,
      completionChestGold:run.timed ? Math.max(0, Math.floor(Number(run.completionChest?.gold) || 0)) : 0,
      keys: run.timed ? 1 : 0, nextDepth: world.endgameNextDepthUnlocked || null,
      goldReward: (world.endgameRewardPayout || run.rewardPayout)?.gold || 0, xpReward: (world.endgameRewardPayout || run.rewardPayout)?.xp || 0,
    };
  },

  quitToTitle() {
    G.world?.overworldScenario?.abortTransport?.('quit-to-title');
    Vendor.clearBuyback();
    this.restoreContactTravelState(G.world);
    if (!this.autosave()) return false;
    closeHearthPortals();
    stopIronExpressWhistleSfx();
    G.critterTutorial = null;
    UI.closeAll();
    G.world = null; G.player = null; G.char = null;
    setClassItems(null);
    HUD.show(false);
    G.mode = 'title';
    clearVfx();
    stopMusic(); stopAmbience();
    titleScreen();
    return true;
  },

  // ------------------------------------------------------------ worlds
  carrySummons(oldWorld) {
    if (!oldWorld) return [];
    return oldWorld.creatures.filter((c) => c.summon && !c.dead && !c.life && c.owner === G.player && !c.static);
  },

  setWorld(world, start, oldWorld) {
    const transitionStarted = developerRecordingActive() ? profileStart() : 0;
    const p = G.player;
    if (oldWorld !== world) Vendor.clearBuyback();
    if (oldWorld && oldWorld !== world && oldWorld.overworldScenario?.type === 'mines')
      oldWorld.overworldScenario.abortTransport?.('zone-transition');
    const resumedHearthInstance = world?._hearthResumePending === true;
    if (resumedHearthInstance) delete world._hearthResumePending;
    if (G.contactTravel && G.contactTravelSnapshot && !world.contactTravel) {
      world.contactTravel = true;
      world.contactTravelSnapshot = G.contactTravelSnapshot;
    }
    if (oldWorld && oldWorld !== world) {
      this.restoreContactTravelState(oldWorld);
      // The completion panel owns reveal timers, canvases, and short audio
      // voices. Tear it down at every area change so it cannot leak into a new
      // dungeon or town.
      UI.hideEndgameCompletion?.();
      if (oldWorld.endgameRun) {
        // A completed run may be saved/reloaded while still in its dungeon,
        // but once the player leaves for town it is no longer resumable. A
        // fresh entry at the same depth must create a new attempt.
        if (oldWorld.endgameAbandonRun || (oldWorld.endgameRun.complete && world.kind === 'town')) {
          if (G.char) G.char.activeEndgameRun = null;
        } else this.snapshotEndgameRun();
      }
    }
    if (oldWorld && oldWorld !== world && audioDiagnosticsEnabled()) {
      const from = { worldId: oldWorld.id, kind: oldWorld.kind, environment: oldWorld.biome?.name || oldWorld.kind, depth: oldWorld.depth ?? null };
      const to = { worldId: world.id, kind: world.kind, environment: world.biome?.name || world.kind, depth: world.depth ?? null };
      if (oldWorld._audioDiagnosticCombat === true || isAudioCombatActive(oldWorld)) recordAudioDiagnosticMarker('combat-end', { ...from, reason: 'area-transition', transitionTo: to, inCombat: false });
      recordAudioDiagnosticMarker('area-exit', { ...from, reason: 'area-transition', transitionTo: to, inCombat: false });
      oldWorld._audioDiagnosticCombat = false;
      oldWorld._audioCombatUntil = 0;
    }
    if (oldWorld?.map?.ghostTrain && oldWorld !== world) stopIronExpressWhistleSfx();
    if (oldWorld?.keep && !world?.keep) releaseKeepArt();
    UI.hideEndgameCompletion?.();
    if (oldWorld && oldWorld !== world) clearWorldObjectBuffs(p);
    const keep = this.carrySummons(oldWorld);
    clearVfx();
    UI.closeAll();
    p.x = start[0]; p.y = start[1]; p.z = 0;
    p.channel = null; p.path = null; p.moveTarget = null; p.attackTarget = null; p.interact = null; p.lootTarget = null;
    p.status = {}; p.dead = false; p.kbx = p.kby = 0; p.castLock = 0;
    world.startPos = [p.x, p.y];
    world.player = p;
    world.add(p);
    world.map.rememberPosition(p);
    for (const s of keep) {
      const [x, y] = world.map.randomNear(p.x, p.y, 1.5);
      s.x = x; s.y = y; s.world = world; s.aggro = null; s.foe = null; s.nav = null; s.fol = null;
      world.add(s);
    }
    G.world = world;
    if (world.kind === 'dungeon' && G.char?.heresyRewards) {
      const sanctumKey = this.heresyRunKey(world);
      const rewards = G.char.heresyRewards;
      if (rewards.sanctumAttempts?.[sanctumKey] || rewards.sanctumClaims?.[sanctumKey]) {
        for (const portal of [...(world.portals || [])])
          if (portal?.type === 'heresy-sanctum') consumeHeresySanctumPortal(world, portal);
      }
    }
    recordLegacySkillState(G.char);
    if (oldWorld !== world && !resumedHearthInstance && !world.contactTravel && !world.practice) {
      if (world.kind === 'town') recordLegacyEvent('townVisit',{townId:world.townId||(world.keep?'tessariel_keep':world.biome?.id)||''});
      if (world.kind === 'dungeon' && world.biome?.id) recordLegacyEvent('environmentEnter',{
        environmentId:world.biome.id,unbound:!!(world.unbound||world.unboundExploration),
        castleFloor:world.biome.castleFloorSelection ?? world.castleRun?.floor,
      });
      if(world.kind==='dungeon'&&!world.contactTravel&&!world.practice&&!world.unbound&&!world.unboundExploration&&!world.phobosExpedition&&!world.endgameRun&&Number(world.depth)>0&&Number(world.depth)<=100)recordLegacyEvent('campaignEnter',{classId:G.char?.classId});
    }
    if (typeof document !== 'undefined') document.body?.classList?.toggle('in-keep', !!world.keep);
    if (oldWorld !== world) {
      const areaName = world.biome?.name || world.region?.name || (world.kind === 'dungeon' ? 'Dungeon' : 'new area');
      UI.event({ category: world.kind === 'dungeon' ? 'dungeon.entryExit' : 'dungeon.discovery', text: `Entered ${areaName}${world.depth ? ` at depth ${world.depth}` : ''}.`, meta: { data: { area: areaName, depth: world.depth || null } } });
      if (oldWorld && oldWorld.depth !== world.depth && world.depth) UI.event({ category: 'dungeon.depth', text: `Entered depth ${world.depth}.`, meta: { data: { depth: world.depth } } });
    }
    p.recompute(); // the Heresies in force read the level the hero stands in (game/heresies.js)
    Cine.abort(); // a cut scene belongs to the world it played in
    useTerrain(world.map); // a height map lifts the ground plane (gfx/terrain.js); flat maps clear it
    useTower(world); // the Serpentine Tower lays the grid onto its spiral stair (game/tower.js)
    useSpires(world); // Broken Spires releases its floor scene on area exit, retaining shared textures and renderer
    useCaverns(world); // the Depth's Edge Caverns lift everything onto their smooth height field (game/caverns.js)
    useDunes(world); // so do the Sea of Sand's dunes and pyramids (game/dunes.js)
    useAlpine(world); // and the mountains: the Mountainside and the Snowy Summit (game/alpine.js)
    useSea(world); // the Pirate Seas' three.js scene goes when the hero leaves the Dawnwake (game/seabattle.js)
    const trapSetupStarted = profileStart();
    setupEnvironmentalTraps(world, start);
    if (trapSetupStarted) profileExternalTiming('dungeon.environmentTrapSetup', trapSetupStarted, {
      biome: world.biome?.id || world.biome?.name, mapTiles: (world.map?.w || 0) * (world.map?.h || 0), sites: world.environmentTraps?.length || 0,
    });
    camera.computeZoom();
    camera.follow(p.x, p.y, 0, true);
    world.map.reveal(p.x, p.y, 12);
    world.map.stepMask(); // the steps every path search reads (map.js), worked out here rather than mid fight
    propReach(world); // and the props' culling box (render.js), once the ground's heights are set
    preloadBarFx(p, SKILLS);
    if (transitionStarted) profileExternalTiming('world.setWorld', transitionStarted, {
      from: oldWorld?.biome?.name || oldWorld?.kind || null,
      to: world.biome?.name || world.kind || null,
      depth: world.depth ?? null,
    });
  },

  captureContactTravelState(character = G.char) {
    if (!character) return null;
    if (G.world?.endgameRun && G.char === character) this.snapshotEndgameRun(character);
    const fields = {};
    for (const key of CONTACT_TRAVEL_FIELDS) fields[key] = { present: Object.prototype.hasOwnProperty.call(character, key), value: copyContactValue(character[key]) };
    const globals = {};
    for (const key of ['castleVariant', 'castleKeepLayout', 'castleNext', 'sandVariant', 'sandNext', 'caveVariant', 'caveNext', 'seaNext', 'skyNext', 'towerVariant', 'regionWant', 'regionNext', 'contactBossDepth']) {
      globals[key] = { present: Object.prototype.hasOwnProperty.call(G, key), value: copyContactValue(G[key]) };
    }
    return { character, fields, globals };
  },

  restoreContactTravelState(world = G.world) {
    const snapshot = world?.contactTravelSnapshot || (world?.contactTravel ? G.contactTravelSnapshot : null);
    if (!snapshot || snapshot.character !== G.char) return false;
    for (const [key, saved] of Object.entries(snapshot.fields || {})) {
      if (saved.present) G.char[key] = copyContactValue(saved.value); else delete G.char[key];
    }
    for (const [key, saved] of Object.entries(snapshot.globals || {})) {
      if (saved.present) G[key] = copyContactValue(saved.value); else delete G[key];
    }
    if (world) { world.contactTravel = false; delete world.contactTravelSnapshot; }
    delete G.contactTravelSnapshot;
    G.contactTravel = false;
    return true;
  },

  completeContactTravelEncounter(world, exit) {
    if (!world?.contactTravel) return false;
    if (exit) { exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit - return to your town'; }
    if (world.contactTravelCompleted) return true;
    world.contactTravelCompleted = true;
    UI.centerMsg('ENCOUNTER COMPLETE', 'Contact travel does not change campaign or Endgame progression.', 3);
    sfx('gate'); UI.refresh();
    return true;
  },

  finalizePhobosExpedition(run = G.char?.phobosExpedition?.active, world = G.world) {
    const c = G.char, state = c?.phobosExpedition;
    if (!run || !state || state.active !== run) return false;
    const stats = run.stats || {};
    if (run.failureReason === 'character-death' || run.status === 'failed') {
      const receipt = state.lastRunSummary || failPhobosExpedition(run, 'character-death');
      if (receipt) state.lastRunSummary = receipt;
      const left = Math.max(0, Number(receipt?.remainingMs ?? run.remainingMs) || 0);
      const clock = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
      UI.log(`<b style="color:#ff7566">Phobos Expedition Failed - Character Death.</b> Keys spent: ${receipt?.keysSpent ?? run.keyCount}; time remaining: ${clock}; rewards acquired - gold: ${fmtInt(stats.goldCollected || 0)}, experience: ${fmtInt(stats.experienceCollected || 0)}, equipment: ${stats.equipmentCollected || 0}, gems: ${stats.gemsCollected || 0}, Sigils: ${stats.sigilStonesCollected || 0}, chests opened: ${stats.treasureChestsOpened || 0}.`, '#ff9b88');
      run.status = 'failed';
    } else {
      run.status = 'concluded';
      const left = Math.max(0, Math.floor(Number(run.remainingMs) || 0));
      state.lastRunSummary = {
        status: run.completed ? 'complete' : 'concluded', reason: run.conclusionReason || 'concluded',
        keysSpent: Math.max(0, Math.floor(Number(run.keyCount) || 0)), remainingMs: left,
        stats: Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, Math.max(0, Math.floor(Number(value) || 0))])),
      };
      if (run.completed) recordLegacyEvent('phobosExpeditionComplete', { runId: run.id, environmentId: world?.biome?.id || 'phobos_expedition', depth: run.depth });
      UI.log(`<b style="color:#d9b7ff">Phobos Expedition ${run.conclusionReason === 'timer-expired' ? 'expired' : run.completed ? 'complete' : 'concluded'}.</b> Keys spent: ${run.keyCount}; time remaining: ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}; rewards acquired — gold: ${fmtInt(stats.goldCollected || 0)}, experience: ${fmtInt(stats.experienceCollected || 0)}, equipment: ${stats.equipmentCollected || 0}, gems: ${stats.gemsCollected || 0}, Sigils: ${stats.sigilStonesCollected || 0}; enemies defeated: ${stats.enemiesDefeated || 0}; chests opened: ${stats.treasureChestsOpened || 0}.`, '#d9b7ff');
    }
    state.clears += run.completed ? 1 : 0;
    state.totalKills += stats.enemiesDefeated || 0;
    state.totalGold += stats.goldCollected || 0;
    state.active = null;
    if (world?.phobosExpedition === run) world.phobosExpedition.concluding = true;
    this.autosave();
    return true;
  },

  enterTown(login = false, { preserveHearthPortals = false, phobosConclude = false } = {}) {
    if (G.world?.phobosExpedition && !G.world.phobosExpedition.concluding && !phobosConclude && !preserveHearthPortals) {
      UI.dialog({ title: 'Conclude Phobos Expedition?', html: '<p>Leaving now ends this expedition. Its keys are not refunded and its city cannot be entered again.</p>', buttons: [
        { label: 'Stay' }, { label: 'Conclude Expedition', cls: 'red', fn: () => this.enterTown(false, { preserveHearthPortals, phobosConclude: true }) },
      ] });
      return false;
    }
    if (phobosConclude) this.finalizePhobosExpedition(G.world?.phobosExpedition || G.char?.phobosExpedition?.active, G.world);
    this.restoreContactTravelState(G.world);
    // A temporary Heresy arena must never be interpreted as a newly cleared campaign floor.
    if (G.world?.heresyChallenge) this.restoreHeresyChallengeProgress(G.world);
    if (login) {
      const home = campaignLoginTown(G.char);
      if (home === 'act4') return this.enterTessarielKeep({ preserveHearthPortals });
      if (home === 'act3') return this.enterAct3Town(false, { preserveHearthPortals });
      if (home === 'act2') return this.enterAct2Town(false, { preserveHearthPortals });
    }
    if (G.char?.lastTown === 'act4' && act4Unlocked(G.char)) {
      return this.enterTessarielKeep({ preserveHearthPortals });
    }
    if (G.char?.lastTown === 'act3' && act3Unlocked(G.char)) {
      return this.enterAct3Town(false, { preserveHearthPortals });
    }
    if (G.char?.lastTown === 'act2' && G.char?.visitedAct2Town) {
      return this.enterAct2Town(false, { preserveHearthPortals });
    }
    const old = G.world;
    const c = G.char;
    if (c) {
      // Town entry records location only. The portal's Endgame ceiling is not
      // evidence that this character cleared the corresponding campaign floor.
      this.autosave();
    }
    const tileset = biomeTileSet(TOWN_BIOME);
    keepTileSets(null); // the last dungeon's recoloured set: rebuilt behind the loading screen if we go back
    if (!townTiles) townTiles = makeTownTiles();
    // every hero has a town of their own: the layout is rolled from c.townSeed
    if (!townCache || townCache.seed !== c.townSeed) townCache = generateTown(tileset, c.townSeed);
    const t = townCache;
    t.map.clearSeen();
    const world = new World('town', { map: t.map, tileset, biome: TOWN_BIOME, depth: 0, townTiles, buildings: t.buildings, props: t.props, wallHangings: t.wallHangings });
    world.raining = rollTownWeather();
    world.npcs = t.npcs
      .filter((n) => !n.malakor || campaignVictoryRecorded())
      .map((n) => n.malakor
        ? { ...n, reach: 1.8, talkText: '', talkT: 0, talkAge: 0, lastRiddleIndex: -1 }
        : { vendor: n.vendor, x: n.x, y: n.y, reach: 1.8, flip: n.flip, aura: n.aura, auraCol: n.auraCol, use: () => Vendor.open(n.vendor.id) });
    // the storage chest, beside the well
    {
      let [x, y] = [t.start[0] + 1.5, t.start[1] - 0.5];
      if (!t.map.walkable(x, y)) [x, y] = t.map.randomNear(t.start[0], t.start[1], 2.5);
      world.npcs.push({ stash: true, name: 'Storage Chest', x, y, reach: 1.6, flip: false, use: () => Stash.open() });
      // the Reliquary, the vault every hero shares (ui/reliquary.js), on the well's other side
      let [rx, ry] = [t.start[0] - 1.5, t.start[1] - 0.5];
      if (!t.map.walkable(rx, ry) || Math.hypot(rx - x, ry - y) < 1.5) [rx, ry] = t.map.randomNear(t.start[0] - 1, t.start[1], 2.5);
      world.npcs.push({ stash: true, reliquary: true, name: 'The Reliquary', x: rx, y: ry, reach: 1.6, flip: false, use: () => G.ui.reliquary.open() });
      // the Jewel Box, dedicated 300-slot gem & rune vault (ui/jewelbox.js), near the well
      let [jx, jy] = [t.start[0], t.start[1] - 1.6];
      if (!t.map.walkable(jx, jy) || Math.hypot(jx - x, jy - y) < 1.4 || Math.hypot(jx - rx, jy - ry) < 1.4) {
        [jx, jy] = t.map.randomNear(t.start[0], t.start[1] - 1.2, 2.6);
      }
      world.npcs.push({ stash: true, jewelBox: true, name: 'Jewel Box', x: jx, y: jy, reach: 1.6, flip: false, use: () => JewelBox.open() });
    }
    // the Altar of Heresy (ui/heresies.js), a dark obelisk at the plaza's edge: the Endgame's door (docs/ENDGAME.md)
    if (t.altar && campaignVictoryRecorded()) world.npcs.push({ altar: true, name: 'Altar of Heresy', x: t.altar.x, y: t.altar.y, reach: 1.7, flip: false, use: () => Heresies.open() });
    c.townVisitCount = (c.townVisitCount || 0) + 1;
    offerCommissions(c); // Town Commissions (game/commissions.js)
    // the townsfolk, visiting adventurers, little set pieces and (about one visit in four) a special event
    const life = startTownLife(world, t, c, c.townVisitCount);
    void preloadTownSheets(life.agents.map((a) => a.townsfolkSpriteId));
    world.portals = [{
      x: t.portal.x, y: t.portal.y, active: true, color: '#ff5020', reach: 1.7,
      get label() {
        const highest = Math.max(1, G.char?.depth || 1, G.game?.maxPortalFloor?.(G.char) || 1);
        return `Portal — Depth ${highest}`;
      },
      use: () => this.confirmDungeon(),
    }];
    // The Act Selection Portal reuses the former Eternal Breach portal's reserved, reachable pad.
    world.portals.push({
      x: t.breach.x, y: t.breach.y, active: true, color: '#3a8aff', reach: 2.0,
      label: 'Portal to the Acts',
      use: () => this.openActSelection(),
    });
    // the hero steps out of the portal, a little way down its road toward the square
    const P = t.portal, C = t.center, l = Math.hypot(C.x - P.x, C.y - P.y) || 1;
    let arrive = [P.x + ((C.x - P.x) / l) * 3.2, P.y + ((C.y - P.y) / l) * 3.2];
    // roads bend, so the straight line can end on the grass beside it: take the nearest paved tile (floor variant
    // 1..125; 0 is grass) 2 to 4.6 tiles from the portal
    const m = t.map;
    let best = null, bd = 9;
    for (let ty = Math.floor(arrive[1]) - 3; ty <= Math.floor(arrive[1]) + 3; ty++) for (let tx = Math.floor(arrive[0]) - 3; tx <= Math.floor(arrive[0]) + 3; tx++) {
      if (!m.walkableTile(tx, ty)) continue;
      const v = m.v[ty * m.w + tx], d = Math.hypot(tx + 0.5 - arrive[0], ty + 0.5 - arrive[1]);
      const fromPortal = Math.hypot(tx + 0.5 - P.x, ty + 0.5 - P.y);
      if (v > 0 && v < 126 && d < bd && fromPortal >= 2 && fromPortal <= 4.6) { bd = d; best = [tx + 0.5, ty + 0.5]; }
    }
    if (best) arrive = best;
    else if (!m.walkable(...arrive)) arrive = m.randomNear(arrive[0], arrive[1], 1.5) || t.start;
    this.setWorld(world, arrive, old);
    void warmLevelArt(world); // the hero's summons; trims the last level's monster sprites
    HUD.setArea('Herrington Hollow', 'Town — a safe haven');
    playMusic(locationMusicKind(world)); setAmbience('town');
    Vendor.restock();
    const p = G.player;
    townHappening(world); // a festival, a blessing, a gift (game/happenings.js)
    beginVictoryTownCelebration(world, c);
    p.hp = p.maxHp; p.mana = p.maxMana;
    this.autosave();
    return true;
  },

  async enterAct2Town(fromCheat = false, { preserveHearthPortals = false } = {}) {
    this.restoreContactTravelState(G.world);
    if (!preserveHearthPortals && G.world?.kind !== 'town') closeHearthPortals();
    const old = G.world;
    const c = G.char;
    if (c) {
      c.visitedAct2Town = true;
      c.act2AutoTravelDone = true;
      c.lastTown = 'act2';
      this.autosave();
    }
    await loadSeaOfSandPack();
    const tileset = biomeTileSet(ACT2_TOWN_BIOME);
    keepTileSets(null);
    if (!act2TownTiles) act2TownTiles = makeAct2TownTiles();

    if (fromCheat || !c?.act2TownSeed) {
      if (c) c.act2TownSeed = Math.floor(Math.random() * 1e9) + 1;
    }
    const seed = c?.act2TownSeed || 1337;
    if (!act2TownCache || act2TownCache.seed !== seed) {
      act2TownCache = generateAct2Town(tileset, seed);
    }
    const t = act2TownCache;
    t.map.clearSeen();
    const world = new World('town', {
      map: t.map,
      tileset,
      biome: ACT2_TOWN_BIOME,
      depth: 0,
      townTiles: act2TownTiles,
      townId: 'act2_town',
      buildings: t.buildings || [],
      props: t.props,
      wallHangings: t.wallHangings || [],
    });
    world.raining = false;
    world.ambientFx = { type: 'sand', color: '#f3c778' };
    world.npcs = t.npcs.map((n) => ({
      vendor: n.vendor,
      x: n.x,
      y: n.y,
      reach: 1.8,
      flip: n.flip,
      use: () => Vendor.open(n.vendor.id),
    }));

    // Storage Chest, Reliquary, Jewel Box
    let [x, y] = [t.start[0] + 1.5, t.start[1] - 0.5];
    if (!t.map.walkable(x, y)) [x, y] = t.map.randomNear(t.start[0], t.start[1], 2.5);
    world.npcs.push({ stash: true, name: 'Storage Chest', x, y, reach: 1.6, flip: false, use: () => Stash.open() });

    let [rx, ry] = [t.start[0] - 1.5, t.start[1] - 0.5];
    if (!t.map.walkable(rx, ry) || Math.hypot(rx - x, ry - y) < 1.5) [rx, ry] = t.map.randomNear(t.start[0] - 1, t.start[1], 2.5);
    world.npcs.push({ stash: true, reliquary: true, name: 'The Reliquary', x: rx, y: ry, reach: 1.6, flip: false, use: () => G.ui.reliquary.open() });

    let [jx, jy] = [t.start[0], t.start[1] - 1.6];
    if (!t.map.walkable(jx, jy) || Math.hypot(jx - x, jy - y) < 1.2 || Math.hypot(jx - rx, jy - ry) < 1.2) [jx, jy] = t.map.randomNear(t.start[0], t.start[1] - 1, 2.5);
    world.npcs.push({ stash: true, jewelBox: true, name: 'Jewel Box', x: jx, y: jy, reach: 1.6, flip: false, use: () => JewelBox.open() });

    if (t.altar && campaignVictoryRecorded()) {
      world.npcs.push({ altar: true, name: 'Altar of Heresy', x: t.altar.x, y: t.altar.y, reach: 1.7, flip: false, use: () => Heresies.open() });
    }

    // Portals
    world.portals = [
      {
        x: t.portal.x,
        y: t.portal.y,
        active: true,
        color: '#ff6020',
        reach: 2.2,
        get label() {
          const highest = Math.max(G.char?.depth || 1, G.game?.maxPortalFloor?.(G.char) || 1);
          return `Portal — Depth ${highest}`;
        },
        use: () => this.confirmDungeon(),
      },
    ];

    // The same blue act portal occupies the former Eternal Breach portal pad in Sunscorch Oasis.
    if (t.breach) world.portals.push({
      x: t.breach.x, y: t.breach.y, active: true, color: '#3a8aff', reach: 2.0,
      label: 'Portal to the Acts',
      use: () => this.openActSelection(),
    });

    const arrive = t.start || [t.center.x, t.center.y];
    this.setWorld(world, arrive, old);
    startAct2AmbientCritters(world, t);
    void preloadTownSheets(world.npcs.filter((n) => n.townCritter).map((n) => n.townsfolkSpriteId));
    void warmLevelArt(world);
    HUD.setArea('Sunscorch Oasis', 'Act II Town — Desert Haven');
    playMusic(locationMusicKind(world));
    setAmbience('sea_of_sand');
    Vendor.restock();
    const p = G.player;
    beginVictoryTownCelebration(world, c);
    p.hp = p.maxHp;
    p.mana = p.maxMana;
    this.autosave();
    UI.log('You step into <b style="color:#f3c778">Sunscorch Oasis</b>, haven of the Scorched Wastes!', '#ffe080');
    return true;
  },

  async enterAct3Town(fromCheat = false, { preserveHearthPortals = false } = {}) {
    this.restoreContactTravelState(G.world);
    if (!preserveHearthPortals && G.world?.kind !== 'town') closeHearthPortals();
    const c = G.char;
    if (!c || !act3Unlocked(c)) return false;
    const old = G.world;
    c.visitedAct3Town = true; c.act3AutoTravelDone = true; c.lastTown = 'act3';
    if (fromCheat || !c.act3TownSeed) c.act3TownSeed = fromCheat ? Math.floor(Math.random() * 1e9) + 1 : 2301114;
    this.autosave();
    await loadBiomeArt(ACT3_TOWN_BIOME);
    const tileset = biomeTileSet(ACT3_TOWN_BIOME);
    keepTileSets(null);
    if (!act3TownCache || act3TownCache.seed !== c.act3TownSeed) act3TownCache = generateBellmourn(tileset, c.act3TownSeed);
    const t = act3TownCache; t.map.clearSeen();
    const world = new World('town', { map: t.map, tileset, biome: ACT3_TOWN_BIOME, depth: 0, townTiles: null,
      townId: 'bellmourn', buildings: t.buildings, props: t.props, wallHangings: t.wallHangings });
    world.bellmourn = true; world.raining = false; world.ambientFx = { type: 'snow', color: '#e8f0ff' };
    world.npcs = t.npcs.filter((n) => !n.malakor || campaignVictoryRecorded()).map((n) => n.malakor
      ? { ...n, reach: 1.8, talkText: '', talkT: 0, talkAge: 0, lastRiddleIndex: -1 }
      : { vendor: n.vendor, x: n.x, y: n.y, reach: 1.8, flip: n.flip, aura: n.aura, auraCol: n.auraCol, use: () => Vendor.open(n.vendor.id) });
    const freeNear = (x, y, radius = 2.5, avoid = []) => {
      const p = t.map.randomNear(x, y, radius) || [x, y];
      if (t.map.walkable(...p) && avoid.every((q) => dist(p[0], p[1], q[0], q[1]) > 1.25)) return p;
      for (let r = 1; r <= 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const q = [Math.floor(x) + dx + 0.5, Math.floor(y) + dy + 0.5];
        if (t.map.walkable(...q) && avoid.every((v) => dist(q[0], q[1], v[0], v[1]) > 1.25)) return q;
      }
      return p;
    };
    const [sx, sy] = t.start;
    const [x, y] = freeNear(sx + 1.5, sy - 0.5);
    world.npcs.push({ stash: true, name: 'Storage Chest', x, y, reach: 1.6, flip: false, use: () => Stash.open() });
    const [rx, ry] = freeNear(sx - 1.5, sy - 0.5, 2.5, [[x, y]]);
    world.npcs.push({ stash: true, reliquary: true, name: 'The Reliquary', x: rx, y: ry, reach: 1.6, flip: false, use: () => G.ui.reliquary.open() });
    const [jx, jy] = freeNear(sx, sy - 1.6, 2.5, [[x, y], [rx, ry]]);
    world.npcs.push({ stash: true, jewelBox: true, name: 'Jewel Box', x: jx, y: jy, reach: 1.6, flip: false, use: () => JewelBox.open() });
    if (t.altar && campaignVictoryRecorded()) world.npcs.push({ altar: true, name: 'Altar of Heresy', x: t.altar.x, y: t.altar.y, reach: 1.7, flip: false, use: () => Heresies.open() });
    const guard = TOWNSFOLK.find((q) => q.role === 'guard') || TOWNSFOLK[0];
    const [wx, wy] = freeNear(t.center.x - 3, t.center.y + 2, 3, [[x, y], [rx, ry], [jx, jy]]);
    world.npcs.push({ name: 'The Bell-Warden', townsfolkSpriteId: guard.spriteId, frameCount: guard.frame.count, x: wx, y: wy,
      reach: 1.8, flip: false, calm: true, use: () => UI.dialog({ title: 'The Bell-Warden of Bellmourn', html: '<p>The bells mark the road through the Frozen Peaks. The Scorpion King is fallen; the summit road is open.</p><p class="dim">The Act portal carries you between every unlocked town.</p>', buttons: [{ label: 'Farewell' }] }) });
    const life = startTownLife(world, t, c, (c.townVisitCount = (c.townVisitCount || 0) + 1));
    void preloadTownSheets(life.agents.map((a) => a.townsfolkSpriteId));
    world.portals = [
      { x: t.portal.x, y: t.portal.y, active: true, color: '#ff5020', reach: 1.8,
        get label() { return `Portal - Depth ${Math.max(1, G.char?.depth || 1, G.game?.maxPortalFloor?.(G.char) || 1)}`; }, use: () => this.confirmDungeon() },
      { x: t.breach.x, y: t.breach.y, active: true, color: '#3a8aff', reach: 2, label: 'Portal to the Acts', use: () => this.openActSelection() },
    ];
    this.setWorld(world, t.start, old); void warmLevelArt(world);
    HUD.setArea('Bellmourn', 'Act III Town - under the bells'); playMusic(locationMusicKind(world)); setAmbience('town');
    Vendor.restock(); beginVictoryTownCelebration(world, c);
    G.player.hp = G.player.maxHp; G.player.mana = G.player.maxMana;
    this.autosave(); UI.log('You arrive in <b style="color:#c0d0ff">Bellmourn</b>, town beneath the Frozen Peaks.', '#d0dcff');
    return true;
  },

  async enterTessarielKeep({ preserveHearthPortals = false } = {}) {
    this.restoreContactTravelState(G.world);
    const c = G.char;
    if (!c || !act4Unlocked(c) || this._enteringTessarielKeep) return false;
    this._enteringTessarielKeep = true;
    const entryStarted = profileStart();
    const old = G.world;
    c.lastTown = 'act4';
    c.visitedAct4Town = true;
    c.act4AutoTravelDone = true;
    // Hearthstone is a visit to a safe town, not a campaign selection. Keep
    // the replay depth selected in the dungeon when the Keep is the home town.
    if (!preserveHearthPortals && !hearthPortalActive()) c.depth = Math.max(76, Number(c.depth) || 1);
    if (!preserveHearthPortals && G.world?.kind !== 'town') closeHearthPortals();
    this.autosave();
    LoadingScreen.show({ title: "TESSARIEL'S KEEP", subtitle: 'Act IV', text: 'Opening the halls of the Sacred Flame.', progress: 25 });
    try {
      keepTileSets(null);
      const buildStarted = profileStart();
      const built = await buildTessarielKeep(this, {
        openVendor: (id) => Vendor.open(id),
        openStash: () => Stash.open(),
        openReliquary: () => G.ui.reliquary.open(),
        openJewelBox: () => JewelBox.open(),
        openHeresies: () => Heresies.open(),
        describeFlame: () => UI.log("Tessariel's green flame burns steadily at the heart of the Keep.", '#c8f060'),
      });
      if (buildStarted) profileExternalTiming('keep.build', buildStarted, { npcs: built.world?.npcs?.length || 0, props: built.world?.props?.length || 0, async: true });
      LoadingScreen.setProgress(80, 'Preparing the Keep.');
      this.setWorld(built.world, built.start, old);
      const artWarmStarted = profileStart();
      await warmLevelArt(built.world);
      if (artWarmStarted) profileExternalTiming('keep.baseArtWarm', artWarmStarted, { async: true });
      const heroArt = built.world.keepFolk?.arts;
      if (heroArt?.length) {
        LoadingScreen.setProgress(90, 'Preparing the companions.');
        const companionWaitStarted = profileStart();
        await waitBounded(Promise.all(heroArt), 5000);
        if (companionWaitStarted) profileExternalTiming('keep.companionArtWait', companionWaitStarted, { companions: heroArt.length, async: true });
        const outlineWarmStarted = profileStart();
        warmKeepHeroes(built.world);
        if (outlineWarmStarted) profileExternalTiming('keep.companionOutlineWarm', outlineWarmStarted, { companions: heroArt.length });
        await waitBounded(yieldForLoadingPaint(), 250);
      }
      HUD.setArea("Tessariel's Keep", 'Act IV — Sanctuary of the Sacred Flame');
      playMusic(locationMusicKind(built.world)); setAmbience('tkeep');
      Vendor.restock();
      if (G.player) { G.player.hp = G.player.maxHp; G.player.mana = G.player.maxMana; }
      beginVictoryTownCelebration(built.world, c);
      UI.log("You step into <b style=\"color:#c8f060\">Tessariel's Keep</b>, the hall of the Sacred Flame.", '#e0f0c0');
      this.autosave();
      LoadingScreen.setProgress(100, "Welcome to Tessariel's Keep.");
      return true;
    } catch (error) {
      console.warn("Could not open Tessariel's Keep:", error);
      const fallbackAct2 = !!c.visitedAct2Town;
      c.lastTown = fallbackAct2 ? 'act2' : 'act1';
      UI.log("The road to Tessariel's Keep could not be opened. Your town save is unchanged.", '#ff8060');
      if (!preserveHearthPortals) {
        if (fallbackAct2) await this.enterAct2Town(); else this.enterTown();
      }
      return false;
    } finally {
      this._enteringTessarielKeep = false;
      await LoadingScreen.hide();
      if (entryStarted) profileExternalTiming('keep.entryTotal', entryStarted, { success: G.world?.keep === true, async: true });
    }
  },

  /** The one-line "what to do here" blurb for a biome (the town portal's floor picker). */
  biomeBlurb(biome) {
    if (regionOf(biome)) return regionOf(biome).portal;
    return biome.id === 'dark_forest' ? 'Follow the main forest path to the Forest Guardian. Optional full-size labyrinths north and south hold deep treasure and may shelter an altar or shrine; defeat the guardian to open the exit.'
      : biome.id === 'castle' ? 'Find your way through the castle grounds and buildings to the throne room, where the Castle Guardian waits. Defeat the guardian to open the exit.'
      : biome.id === 'overworld' ? 'Explore the hamlet and defeat the Forsaken Guardian at its center to open the exit.'
      : biome.id === 'sea_of_sand' ? 'Cross the sands and obelisk trials, then defeat the guardian to open the exit. The Scorpion King pyramid is a separate destination.'
      : biome.id === 'scorpion_king_pyramid' ? 'Descend through the Pyramid of the Scorpion King, defeat its guardians, and face the master in the burial chamber.'
      : biome.id === 'throne' ? 'Cross the throne gauntlet and defeat Demon Lord Velscour at the campaign finale.'
      : biome.id === 'skyship' ? "Step out onto the heroes' airship. Hold the deck against the Air Pirates' boarding waves, their captains and their flagship; victory turns the gate into the exit."
      : biome.sea ? "Step out onto the Dawnwake, the Lampwardens' steam frigate. Hold her deck against the Black Tide's boarders, wave on wave, and their captain; victory opens the bell tower's door onward."
      : biome.tower ? 'Enter at the foot of the tower and climb the spiral steps. A boss awaits on the roof; defeat it to open the exit.'
      : biome.cave ? 'Follow the passages and caverns to the underground lake. At the foot of its waterfall a passage climbs a long, spiralling shaft to the top of the falls, where its masters wait.'
      : biome.overworld ? 'Activate the scenario shrine and complete its trial to open the exit.'
      : 'Find the exit. It is sealed until its guardian is slain.';
  },

  /** The deepest floor the town portal can open on: any floor down to one past the deepest cleared. */
  maxPortalFloor(c = G.char) {
    // Existing Endgame saves are migrated to an explicit highest-unlocked
    // depth. From then on only timed completion can unlock the next one;
    // clearing or re-entering an expired run never advances this boundary.
    return heresyDifficultyDepth(c, MAX_DEPTH);
  },

  /** Select an already unlocked campaign act and travel to its existing town hub. */
  openActSelection() {
    const c = G.char;
    if (!c) return;
    const currentAct = getActForDepth(Math.min(FINAL_DEPTH, Math.max(1, Number(c.depth) || 1))).act;
    const rows = actSelectionRows(c);
    const html = `<p class="dim">Travel freely between unlocked act towns. New destinations open through campaign progression.</p>
      <div class="act-selection-list">${rows.map((act) => `<section class="act-selection-card${act.act === currentAct ? ' current' : ''}${act.unlocked ? '' : ' locked'}${act.implemented ? '' : ' coming-soon'}">
        <div class="act-selection-heading"><strong>ACT ${act.act} — ${escapeHtml(act.name)}</strong><span class="act-selection-status">${act.status}${act.act === currentAct && act.unlocked ? ' · Current Act' : ''}</span></div>
        <div class="act-selection-details"><span>Depths ${act.start}–${act.end}</span>${act.town ? `<span>Town: ${escapeHtml(act.town)}</span>` : ''}</div>
        ${act.unlocked ? '' : `<div class="act-selection-requirement">${escapeHtml(act.requirement)}</div>`}
        <button type="button" class="btn act-selection-travel" data-act="${act.act}" ${act.unlocked ? '' : 'disabled'}>${act.implemented ? (act.unlocked ? 'Travel' : 'Locked') : 'Coming Soon'}</button>
      </section>`).join('')}</div>`;
    const dialog = UI.dialog({
      title: 'PORTAL TO THE ACTS',
      cls: 'act-selection-dialog',
      html,
      buttons: [{ label: 'Cancel' }],
    });
    dialog.box.querySelectorAll('.act-selection-travel:not(:disabled)').forEach((button) => {
      button.addEventListener('click', () => {
        const act = rows.find((row) => row.act === Number(button.dataset.act));
        if (!act?.implemented || !act.unlocked) return;
        dialog.close();
        sfx('portal');
        if (act.act === 2) this.enterAct2Town();
        else if (act.act === 3) this.enterAct3Town();
        else if (act.act === 4) this.enterTessarielKeep();
        else {
          c.lastTown = 'act1';
          this.enterTown();
        }
      });
    });
  },

  /**
   * The town portal's floor picker: a slider (1 .. deepest reached) kept in sync with a number box
   * (typing, its arrow spinners, ArrowUp/Down, PageUp/Down, Home/End) and -/+ steppers.
   */
  confirmDungeon(initialTab = 'campaign') {
    const c = G.char;
    const maxFloor = Math.max(1, this.maxPortalFloor(c));
    const current = maxFloor;
    c.depth = maxFloor;
    if (c.depth !== FINAL_DEPTH && (!c.nextBiome || !biomesForDepth(c.depth).includes(c.nextBiome) || (c.depth > FINAL_DEPTH && regionNeeds(BIOME_BY_ID[c.nextBiome], c.level)))) c.nextBiome = drawBiome(c, c.depth);
    const currentBiome = BIOME_BY_ID[current === FINAL_DEPTH ? 'throne' : c.nextBiome] || BIOME_BY_ID.catacombs;

    let mode = initialTab === 'expedition' ? 'expedition' : 'campaign';
    const canUnbound = endgameUnlocked(c);
    const keysCount = keysOf(c);
    const hearthActive = hearthPortalActive();
    const unboundMax = 5;
    const waypoints = [];
    let unboundValue = Math.max(1, Math.min(5, c.phobosExpedition?.active?.keyCount || 1));
    const describe = (d) => {
      const act = getActForDepth(d);
      const isSuper = isSuperbossDepth(d);
      let tail = '';
      if (d === FINAL_DEPTH) {
        tail = '<br><b style="color:#ff2000">CAMPAIGN CLIMAX: Demon Lord Velscour awaits on his throne.</b>';
      } else if (d > FINAL_DEPTH) {
        tail = '<br><b style="color:#c58bff">INFINITE ENDGAME: all eligible dungeon pools are open and difficulty keeps rising.</b>';
      } else if (isSuper) {
        const sId = superbossForDepth(d);
        const sTpl = sId ? RAID_BOSSES.find((b) => b.id === sId) : null;
        const sName = sTpl ? `${sTpl.name}, ${sTpl.title}` : 'A Legendary Superboss';
        tail = `<br><b style="color:#ff4020">${isActFinaleDepth(d) ? 'ACT FINALE SUPERBOSS' : 'SUPERBOSS'}: ${escapeHtml(sName)} awaits.</b>`;
      } else if (isRaidDepth(d) && !(d === current && currentBiome.id === 'throne')) {
        tail = '<br><b style="color:#ff6030">A BOSS ROOM lies at the end of this depth.</b>';
      }

      const actHeader = d <= FINAL_DEPTH
        ? `<div style="color:#ffd880;font-size:12px;font-weight:bold;margin-bottom:4px;letter-spacing:0.5px;">ACT ${act.act}: ${act.name.toUpperCase()}</div>`
        : '<div style="color:#c58bff;font-size:12px;font-weight:bold;margin-bottom:4px;letter-spacing:0.5px;">INFINITE ENDGAME</div>';
      const destination = resolveDepthDestination(d, c, d === current ? currentBiome.id : c.nextBiome);
      if (destination.kind === 'breach') {
        return `${actHeader}<p>The portal leads to <b style="color:#d8b0ff">${escapeHtml(destination.name)} · Floor ${destination.floor}</b>.</p><p class="dim">This is the scheduled Act ${destination.campaignAct} campaign encounter at Depth ${d}. Complete its objectives, then return to town to continue the campaign.</p>`;
      }
      if (d === current) {
        const actualBiome = BIOME_BY_ID[destination.id] || currentBiome;
        return `${actHeader}<p>The portal hums. Beyond lies <b style="color:#ffb070">${escapeHtml(actualBiome.name)}</b>.</p><p class="dim">${this.biomeBlurb(actualBiome)}${tail}</p>`;
      }
      return `${actHeader}<p>The portal's glow shifts. A fresh path will be drawn into <b style="color:#ffb070">Depth ${d}</b>.</p><p class="dim">Monsters, loot and the biome are rolled for this depth when you step through.${tail}</p>`;
    };

    const describeUnbound = (f) => {
      const d = unboundDepth(f);
      let note = '';
      if (f === MAX_UNBOUND_DEPTH) {
        note = '<br><b style="color:#ff2000">CLIMAX: Demon Lord Velscour awaits.</b>';
      } else if (isUnboundCheckpointFloor(f)) {
        note = `<br><b style="color:#20e0ff">CHECKPOINT MILESTONE: Victory unlocks waypoint F${f} and creates a portal back to town.</b>`;
      } else {
        note = `<br><b style="color:#ffa060">INTERMEDIATE FLOOR: Portals plunge directly down to Floor ${f + 1} with no return to town. Use Hearthstone (H) to escape.</b>`;
      }
      return `<div style="color:#8fe0ff;font-size:12px;font-weight:bold;margin-bottom:4px;">UNBOUND FLOOR ${f} (Hardmode Depth ${d})</div>` +
        `<p class="dim" style="font-size:12px;margin:4px 0;">Hardmode endgame dive. Enemies hit harder, move faster, and drop high-tier spoils.${note}</p>`;
    };

    const roomNote = G.room ? '<p class="dim floor-pick-note">Your whole party follows you to the floor you choose.</p>' : '';
    const actPillsHtml = `
      <div class="floor-pick-acts" style="display:flex;gap:5px;justify-content:center;margin-bottom:10px;flex-wrap:wrap;">
        ${ACTS.map((a) => {
          const unlocked = maxFloor >= a.start;
          return `<button type="button" class="btn act-pill" data-act="${a.act}" data-start="${a.start}" style="font-size:11px;padding:3px 8px;min-width:58px;${unlocked ? '' : 'opacity:0.35;'}" ${unlocked ? '' : 'disabled'} title="${escapeHtml(a.name)}">Act ${a.act}</button>`;
        }).join('')}
      </div>`;

    const wpPillsHtml = `
      <div class="floor-pick-wps" style="display:flex;gap:5px;justify-content:center;margin-bottom:10px;flex-wrap:wrap;">
        ${waypoints.map((f) => `<button type="button" class="btn unbound-wp-pill" data-floor="${f}" style="font-size:11px;padding:3px 8px;min-width:44px;">F${f}</button>`).join('')}
      </div>`;
    const dialog = UI.dialog({
      title: 'Portal to the Depths',
      cls: 'floor-pick-dialog',
      html: `
        <div class="floor-pick">
          <div class="portal-mode-tabs" style="display:flex;gap:8px;justify-content:center;margin-bottom:12px;border-bottom:1px solid rgba(255,255,255,0.15);padding-bottom:10px;">
            <button type="button" class="btn portal-tab-btn tab-campaign" data-mode="campaign" style="flex:1;padding:6px 12px;font-size:12px;font-weight:bold;">Campaign &amp; Torment (1+)</button>
            <button type="button" class="btn portal-tab-btn tab-unbound" data-mode="expedition" style="flex:1;padding:6px 12px;font-size:12px;font-weight:bold;${canUnbound ? '' : 'opacity:0.4;'}" ${canUnbound ? '' : 'disabled title="Complete the campaign to unlock"'}>Phobos Expedition</button>
          </div>

          <div class="portal-pane portal-campaign-pane">
            ${actPillsHtml}
            <div class="floor-pick-head">
              <span class="floor-pick-label">Campaign Depth</span>
              <div class="floor-pick-num">
                <button type="button" class="btn floor-pick-step" data-step="-1" title="Previous floor">&#8722;</button>
                <input type="number" class="floor-pick-input" min="1" max="${maxFloor}" step="1" value="${current}" inputmode="numeric" aria-label="Campaign depth milestone to enter">
                <button type="button" class="btn floor-pick-step" data-step="1" title="Next floor">+</button>
              </div>
              <span class="floor-pick-max">of ${maxFloor}</span>
            </div>
            <input type="range" class="floor-pick-range" min="1" max="${maxFloor}" step="1" value="${current}" aria-label="Depth slider" ${maxFloor <= 1 ? 'disabled' : ''}>
            <div class="floor-pick-ticks"><span>1</span><span>Deepest reached: ${maxFloor}</span></div>
            <div class="floor-pick-desc"></div>
            ${roomNote}
            <section class="greed-inline" hidden aria-label="Greed difficulty and rewards">
              <div class="greed-inline-heading"><h3>ENDGAME GREED</h3><span class="greed-inline-environment"></span></div>
              <div class="greed-inline-summary"><b class="greed-inline-name"></b><span class="greed-inline-count"></span></div>
              <input type="range" class="greed-inline-range" min="0" max="5" step="1" value="${greedOf(c)}" aria-label="Greed difficulty from 0 to 5">
              <div class="greed-config-levels"><span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div>
              <div class="greed-config-rewards"><span>Gold <b class="greed-inline-gold">+0%</b></span><span>Experience <b class="greed-inline-xp">+0%</b></span><span>Loot quantity <b class="greed-inline-loot">+0%</b></span><span>Enemy population <b class="greed-inline-population">+0%</b></span></div>
              <div class="greed-inline-elites">Champion leader chance: <b class="greed-inline-champions">+0%</b></div>
              <ul class="greed-config-affixes greed-inline-affixes"></ul>
            </section>
          </div>

          <div class="portal-pane portal-unbound-pane" style="display:none;">
            <div class="phobos-expedition-summary" style="background:rgba(116,76,145,.12);border:1px solid rgba(200,160,232,.35);padding:10px 12px;margin-bottom:10px;color:#d9c5eb;font-size:12px;line-height:1.55"></div>
            <div class="phobos-key-options" role="group" aria-label="Abyssal Keys to spend" style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:8px 0 12px;">
              ${[1,2,3,4,5].map((count) => `<button type="button" class="btn phobos-key-option" data-key-count="${count}" aria-pressed="${count === unboundValue}" ${count > keysCount ? 'disabled' : ''}>${count} Key${count === 1 ? '' : 's'}</button>`).join('')}
            </div>
            <div class="phobos-expedition-selection" aria-live="polite"></div>
          </div>
        </div>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Enter', cls: 'red floor-pick-go', fn: () => {
          const reportEntryFailure = (error, details = {}) => {
            const failure = {
              mode,
              depth: Number.isFinite(value) ? value : Number(c?.depth) || null,
              biome: c?.nextBiome || null,
              greed: greedOf(c),
              affixes: Array.isArray(c?.nextAffixes) ? [...c.nextAffixes] : [],
              message: String(error?.message || error || 'Unknown dungeon entry failure').slice(0, 500),
              ...details,
            };
            recordDeveloperDiagnosticEvent('dungeon-entry-failed', failure, 'error');
            console.error('Portal to the Depths could not start dungeon entry:', error);
            UI.dialog({
              title: 'Dungeon Entry Failed',
              html: `<p>Depth ${failure.depth ?? 'unknown'} could not be entered. ${escapeHtml(failure.message)}</p><p class="dim">No key, completion reward, or depth unlock was consumed. Return to the portal and retry.</p>`,
              buttons: [{ label: 'Return to Portal', fn: () => this.confirmDungeon(mode) }],
            });
          };
          try {
            let transition;
      if (mode === 'expedition') transition = this.enterPhobosExpedition(unboundValue);
            else if (greedEligibleAt(value)) {
              const environment = greedEnvironmentFor(value);
              const ids = getGreedAffixPreview(c, value, environment, selectedGreed);
              setGreed(selectedGreed, c);
              c.greedAffixPreview = { level: selectedGreed, depth: value, environment, ids: [...ids] };
              c.dungeonAffixes = [...ids];
              c.nextAffixes = [...ids];
              this.autosave();
              transition = this.enterDungeonAt(value, ids);
            } else transition = this.enterDungeonAt(value);
            if (transition && typeof transition.then === 'function') {
              void transition.catch((error) => reportEntryFailure(error, { stage: 'entry-promise' }));
            }
          } catch (error) {
            reportEntryFailure(error, { stage: 'entry-start' });
          }
        } },
      ],
    });

    const box = dialog.box;
    const tabCampaign = box.querySelector('.tab-campaign');
    const tabUnbound = box.querySelector('.tab-unbound');
    const paneCampaign = box.querySelector('.portal-campaign-pane');
    const paneUnbound = box.querySelector('.portal-unbound-pane');

    const range = box.querySelector('.floor-pick-range');
    const num = box.querySelector('.floor-pick-input');
    const desc = box.querySelector('.floor-pick-desc');
    const goBtn = box.querySelector('.floor-pick-go');
    const actPills = box.querySelectorAll('.act-pill');

    const expeditionSelection = box.querySelector('.phobos-expedition-selection');
    const greedPanel = box.querySelector('.greed-inline');
    const greedRange = box.querySelector('.greed-inline-range');

    let value = current;
    let selectedGreed = greedOf(c);

    const greedEnvironmentFor = (depth) => {
      c.greedPortalDestinations ||= {};
      let environment = depth === current && BIOME_BY_ID[c.nextBiome] ? c.nextBiome : c.greedPortalDestinations[depth];
      if (!environment && c.greedAffixPreview?.depth === depth && BIOME_BY_ID[c.greedAffixPreview.environment]) environment = c.greedAffixPreview.environment;
      if (!environment || !BIOME_BY_ID[environment]) environment = biomeChoices(c, depth, 1)[0] || c.nextBiome || 'catacombs';
      c.greedPortalDestinations[depth] = environment;
      const keys = Object.keys(c.greedPortalDestinations);
      if (keys.length > 32) for (const old of keys.slice(0, keys.length - 32)) delete c.greedPortalDestinations[old];
      return environment;
    };
    const greedEligibleAt = (depth) => {
      if (!canUnbound || depth <= FINAL_DEPTH) return false;
      const environment = greedEnvironmentFor(depth);
      const destination = resolveDepthDestination(depth, c, environment);
      return destination.kind !== 'breach' && destination.id !== 'throne';
    };
    const renderGreedPanel = (depth) => {
      const eligible = mode === 'campaign' && greedEligibleAt(depth);
      if (!greedPanel) return;
      greedPanel.hidden = !eligible;
      if (!eligible) return;
      const environment = greedEnvironmentFor(depth);
      const level = Math.max(0, Math.min(5, selectedGreed | 0));
      const info = GREED_LEVELS[level];
      const ids = getGreedAffixPreview(c, depth, environment, level);
      greedRange.value = String(level);
      greedPanel.querySelector('.greed-inline-name').textContent = `Greed ${level}: ${info.name}`;
      greedPanel.querySelector('.greed-inline-count').textContent = `${ids.length} / ${info.affixes} affixes`;
      greedPanel.querySelector('.greed-inline-environment').textContent = BIOME_BY_ID[environment]?.name || environment;
      greedPanel.querySelector('.greed-inline-gold').textContent = `+${info.goldPct}%`;
      greedPanel.querySelector('.greed-inline-xp').textContent = `+${info.xpPct}%`;
      greedPanel.querySelector('.greed-inline-loot').textContent = `+${info.lootPct}%`;
      greedPanel.querySelector('.greed-inline-population').textContent = `+${info.populationPct}%`;
      greedPanel.querySelector('.greed-inline-champions').textContent = `+${info.championPct}%`;
      const affixList = greedPanel.querySelector('.greed-inline-affixes');
      affixList.innerHTML = ids.map((id) => {
        const affix = DUNGEON_AFFIX_BY_ID[id];
        if (!affix) return '';
        const description = escapeHtml(affix.description || 'Dungeon affix');
        const icon = dungeonAffixIconHTML(id, 25);
        return `<li title="${escapeHtml(`${affix.name}: ${affix.description || 'Dungeon affix'}`)}"><span class="greed-affix-icon" aria-hidden="true">${icon}</span><span><b>${escapeHtml(affix.name)}</b><small>${description}</small></span></li>`;
      }).join('') || '<li class="greed-inline-empty">No affixes at Greed 0.</li>';
    };

    const setMode = (m) => {
      mode = m;
      if (mode === 'campaign') {
        tabCampaign.classList.add('sel');
        tabCampaign.style.borderColor = '#ffb070';
        tabUnbound.classList.remove('sel');
        tabUnbound.style.borderColor = '';
        paneCampaign.style.display = '';
        paneUnbound.style.display = 'none';
        set(value);
      } else {
        tabUnbound.classList.add('sel');
        tabUnbound.style.borderColor = '#20e0ff';
        tabCampaign.classList.remove('sel');
        tabCampaign.style.borderColor = '';
        paneCampaign.style.display = 'none';
        paneUnbound.style.display = '';
        setUnbound(unboundValue);
      }
    };

    tabCampaign.addEventListener('click', () => { sfx('ui'); setMode('campaign'); });
    if (canUnbound) tabUnbound.addEventListener('click', () => { sfx('ui'); setMode('expedition'); });

    const set = (v, fromTyping = false) => {
      const n = parseInt(v, 10);
      if (!Number.isFinite(n)) return;
      value = clamp(n, 1, maxFloor);
      range.value = value;
      if (!fromTyping || String(value) !== num.value) num.value = value;
      range.style.setProperty('--pct', maxFloor > 1 ? `${((value - 1) / (maxFloor - 1)) * 100}%` : '100%');
      desc.innerHTML = describe(value);
      renderGreedPanel(value);
      if (mode === 'campaign') {
        if (goBtn) {
          goBtn.disabled = false;
          const destination = resolveDepthDestination(value, c, c.nextBiome);
          goBtn.textContent = destination.kind === 'breach' ? `Enter ${destination.name} · Floor ${destination.floor}` : destination.id === 'throne' ? 'Enter Velscour’s Throne' : `Enter Depth ${value}`;
        }
      }
      const curAct = getActForDepth(value);
      actPills.forEach((p) => {
        p.classList.toggle('sel', Number(p.dataset.act) === curAct.act);
        if (Number(p.dataset.act) === curAct.act) p.style.borderColor = '#ffb070';
        else p.style.borderColor = '';
      });
    };

    const setUnbound = (v, fromTyping = false) => {
      const n = parseInt(v, 10);
      if (!Number.isFinite(n)) return;
      unboundValue = clamp(n, 1, unboundMax);
      const active = c.phobosExpedition?.active;
      const duration = active ? active.remainingMs : expeditionDurationMs(unboundValue);
      const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
      const last = c.phobosExpedition?.lastRunSummary;
      const lastLine = last?.status === 'failed'
        ? `<b style="color:#ff9b88">Last run: Failed — Character Death.</b> ${last.keysSpent} keys spent; ${clock(last.remainingMs)} remained; rewards acquired — gold ${fmtInt(last.stats?.goldCollected || 0)}, experience ${fmtInt(last.stats?.experienceCollected || 0)}, equipment ${last.stats?.equipmentCollected || 0}, gems ${last.stats?.gemsCollected || 0}, Sigils ${last.stats?.sigilStonesCollected || 0}.<br>`
        : '';
      if (expeditionSelection) expeditionSelection.innerHTML = `<b>${keysCount} Abyssal Key${keysCount === 1 ? '' : 's'} available</b> · <b>${active ? 'Remaining' : 'Duration'}:</b> ${clock(duration)} · <b>Rewards:</b> 3× caches, 2× equipment, gold, gems and Sigils. <b>Death immediately ends the expedition; spent keys are forfeited.</b>`;
      const summary = box.querySelector('.phobos-expedition-summary');
      if (summary) summary.innerHTML = active
        ? `An expedition is in progress. Resume its saved city, remaining time and unclaimed loot without paying again. <b>${Math.max(0, Math.ceil(active.remainingMs / 60000))} minutes remain.</b>`
        : `${lastLine}Enter the original full-sized City State Phobos. Difficulty and eligible Tier ${equipmentTierAtDepth(expeditionProgressionDepth(c)) + 1} rewards follow saved progression at depth ${expeditionProgressionDepth(c)}. Rewards: 3× treasure chests; 2× equipment, gold, gems and Sigils. ${keysCount} key${keysCount === 1 ? '' : 's'} available; keys are charged only after the city loads. <b style="color:#ff9b88">Death immediately ends the expedition. All spent keys are forfeited.</b>`;
      box.querySelectorAll('.phobos-key-option').forEach((button) => {
        const selected = Number(button.dataset.keyCount) === unboundValue;
        button.setAttribute('aria-pressed', String(selected));
        button.classList.toggle('sel', selected);
        button.disabled = Number(button.dataset.keyCount) > keysCount;
      });
      if (mode === 'expedition') {
        const canEnter = !!active || (endgameUnlocked(c) && keysCount >= unboundValue);
        if (goBtn) {
          if (!canEnter) {
            goBtn.disabled = true;
            goBtn.textContent = `${unboundValue} Abyssal Key${unboundValue === 1 ? '' : 's'} Required`;
          } else {
            goBtn.disabled = false;
            goBtn.textContent = active ? 'Resume Phobos Expedition' : `Enter Phobos Expedition (${unboundValue} Key${unboundValue === 1 ? '' : 's'})`;
          }
        }
      }
    };

    actPills.forEach((p) => p.addEventListener('click', () => {
      sfx('ui');
      const start = Number(p.dataset.start);
      if (maxFloor >= start) set(Math.min(maxFloor, start));
    }));
    box.querySelectorAll('.phobos-key-option').forEach((button) => button.addEventListener('click', () => {
      if (button.disabled) return;
      sfx('ui'); setUnbound(Number(button.dataset.keyCount));
    }));
    range.addEventListener('input', () => set(range.value));
    range.addEventListener('change', () => this.autosave());
    num.addEventListener('input', () => { if (num.value !== '') set(num.value, true); });
    num.addEventListener('change', () => { set(num.value === '' ? value : num.value); this.autosave(); });
    num.addEventListener('blur', () => set(num.value === '' ? value : num.value));
    box.querySelectorAll('.floor-pick-step').forEach((b) => b.addEventListener('click', () => { sfx('ui'); set(value + Number(b.dataset.step)); this.autosave(); }));
    greedRange?.addEventListener('input', () => {
      selectedGreed = Number(greedRange.value);
      renderGreedPanel(value);
    });
    greedRange?.addEventListener('change', () => this.autosave());


    // keyboard: keep keys out of the game while the picker is up; arrows/Page/Home/End step the floor; Enter goes, Escape cancels
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (step && (e.target === num || e.target === range || e.target === box)) {
        e.preventDefault();
        if (mode === 'expedition') setUnbound(unboundValue + step);
        else set(value + step);
      }
      else if (e.target === greedRange && e.key === 'Home') { e.preventDefault(); greedRange.value = '0'; selectedGreed = 0; renderGreedPanel(value); }
      else if (e.target === greedRange && e.key === 'End') { e.preventDefault(); greedRange.value = '5'; selectedGreed = 5; renderGreedPanel(value); }
      else if (e.key === 'Home') { e.preventDefault(); if (mode === 'expedition') setUnbound(1); else set(1); }
      else if (e.key === 'End') { e.preventDefault(); if (mode === 'expedition') setUnbound(unboundMax); else set(maxFloor); }
      else if (e.key === 'Enter') { e.preventDefault(); goBtn?.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); dialog.close(); }
    });
    setMode(mode);
    if (mode === 'campaign' && greedPanel && !greedPanel.hidden) this.autosave();
    setTimeout(() => { if (mode === 'campaign') { num.focus(); num.select(); } else box.querySelector('.phobos-key-option.sel')?.focus(); }, 30);
  },

  /** Step through the town portal onto a chosen floor (1 .. deepest reached). */
  async enterPhobosExpedition(keyCount = 1) {
    if (this._dungeonEntryPromise) return this._dungeonEntryPromise;
    const c = G.char;
    if (!c || G.world?.kind !== 'town') return false;
    let run = c.phobosExpedition?.active;
    const resumed = !!run;
    if (run) {
      run = { ...run, resumed: true, lastTickAt: 0 };
    } else {
      const count = Math.max(1, Math.min(5, Math.floor(Number(keyCount) || 0)));
      if (!endgameUnlocked(c)) { UI.log('Phobos Expeditions unlock after the campaign is complete.', '#d9b7ff'); return false; }
      if (keysOf(c) < count) { UI.log(`This expedition requires ${count} Abyssal Key${count === 1 ? '' : 's'}; you have ${keysOf(c)}.`, '#ff9a80'); sfx('error'); return false; }
      const depth = expeditionProgressionDepth(c);
      const seed = (Math.random() * 0x1_0000_0000) >>> 0;
      const greedLevel = greedOf(c);
      const dungeonAffixes = getGreedAffixPreview(c, depth, 'phobos_expedition', greedLevel);
      const heresyIds = heresiesOf(c);
      run = createPhobosExpeditionState({ id: `phobos-${c.id}-${Date.now().toString(36)}-${seed.toString(36)}`, seed, keyCount: count, depth, now: 0, greedLevel, dungeonAffixes, heresyIds,
        returnState: { depth: c.depth, nextBiome: c.nextBiome } });
      if (!run) return false;
    }
    G.phobosExpeditionPending = run;
    run.returnState ||= { depth: c.depth, nextBiome: c.nextBiome };
    c.depth = run.depth;
    c.nextBiome = 'phobos_expedition';
    try {
      const entered = await this.enterDungeon('phobos-expedition');
      if (!entered) {
        c.depth = run.returnState?.depth || c.depth;
        c.nextBiome = run.returnState?.nextBiome || c.nextBiome;
        G.phobosExpeditionPending = null;
      }
      return !!entered;
    } catch (error) {
      c.depth = run.returnState?.depth || c.depth;
      c.nextBiome = run.returnState?.nextBiome || c.nextBiome;
      G.phobosExpeditionPending = null;
      recordDeveloperDiagnosticEvent('phobos-expedition-entry-failed', { characterId: c.id || null, keys: run.keyCount, depth: run.depth, seed: run.seed, message: String(error?.message || error).slice(0, 500) }, 'error');
      UI.log('The Phobos Expedition could not be prepared. No keys were used; try again from the portal.', '#ff8060');
      return false;
    }
  },

  enterDungeonAt(depth, affixes) {
    // A town/exit portal can receive repeated clicks while its transition is
    // still preparing. Keep one transition in flight and avoid mutating the
    // selected destination while that transition is underway.
    if (this._dungeonEntryPromise) return this._dungeonEntryPromise;
    const c = G.char, current = c.depth || 1;
    const requestedDepth = Number(depth);
    depth = clamp(Number.isFinite(requestedDepth) ? Math.floor(requestedDepth) : 1, 1, this.maxPortalFloor(c));
    const activeH = getActiveHearth();
    if (activeH && activeH.depth === depth && activeH.dungeonWorld) {
      return returnFromHearth();
    }
    if (depth !== current) {
      c.depth = depth;
      delete c.nextAffixes;
      const planned = c.greedAffixPreview;
      c.nextBiome = depth === FINAL_DEPTH ? 'throne'
        : planned?.depth === depth && planned.level === greedOf(c) && BIOME_BY_ID[planned.environment] ? planned.environment
          : drawBiome(c, depth);
    }
    const destination = resolveDepthDestination(depth, c, c.nextBiome);
    const eligible = depth > FINAL_DEPTH && destination.kind !== 'breach' && destination.id !== 'throne' && endgameUnlocked(c);
    const environment = destination.id || c.nextBiome || 'random';
    const ids = eligible
      ? (Array.isArray(affixes) ? normalizeDungeonAffixIds(affixes).slice(0, greedOf(c)) : getGreedAffixPreview(c, depth, environment))
      : [];
    if (eligible) c.greedAffixPreview = { level: greedOf(c), depth, environment, ids: [...ids] };
    c.dungeonAffixes = [...ids];
    c.nextAffixes = [...ids];
    return this.enterDungeon('town-depth-portal');
  },

  openVelscourContact() {
    const taunt = VELSCOUR_TAUNTS[(Math.random() * VELSCOUR_TAUNTS.length) | 0];
    const dialog = UI.dialog({
      title: 'WHY ARE YOU TRYING TO CONTACT VELSCOUR',
      cls: 'velscour-contact-dialog',
      html: `<p class="velscour-taunt">${escapeHtml(taunt)}</p><label class="velscour-message-label" for="velscour-message">Enter a Velscour password</label><div class="velscour-message-row"><input id="velscour-message" class="name-input" type="text" maxlength="16" autocomplete="off" spellcheck="false" aria-label="Velscour password" placeholder="Password"><span id="velscour-message-count" aria-live="polite"></span></div><p id="velscour-password-feedback" class="velscour-password-feedback" aria-live="polite"></p>`,
      buttons: [
        { label: 'Close' },
        { label: 'Enter', cls: 'red velscour-password-submit', keepOpen: true, fn: (close) => {
          if (inputEl.dataset.submitting === 'true') return;
          const password = inputEl.value;
          const entry = resolveContactPassword(password);
          if (!entry) {
            // A failed password is only a thematic response; sample the shared
            // dialogue library without recording a death or changing character history.
            const message = randomDeathTaunt();
            feedback.textContent = `“${message.text}”`;
            inputEl.dataset.submitting = 'false'; inputEl.focus(); return;
          }
          inputEl.dataset.submitting = 'true';
          close();
          const travelSnapshot = this.captureContactTravelState();
          if (entry.category === 'function') {
            switch (entry.functionId) {
              case 'chooser': this.openVelscourTeleport(); break;
              case 'act2town': G.contactTravel = true; G.contactTravelSnapshot = travelSnapshot; this.enterAct2Town(true); break;
              case 'finalboss': this.finalBoss(); break;
              case 'heresy': Heresies.open(); break;
              case 'marks': Marks.open(); break;
              case 'macros': MacrosUI.open(); break;
              case 'gift': grantDeathGift(); if (G.world?.kind !== 'town') this.enterTown(); else this.autosave(); break;
              default: break;
            }
            return;
          }
          for (const key of ['castleVariant', 'castleKeepLayout', 'castleNext', 'sandVariant', 'sandNext', 'caveVariant', 'caveNext', 'seaNext', 'skyNext', 'towerVariant', 'contactBossDepth']) delete G[key];
          G.regionWant = {}; G.regionNext = {};
          if (G.char) { delete G.char.seaVariant; delete G.char.skyVariant; }
          if (entry.functionId === 'actFinale') { this.enterActFinaleBoss(entry.params.depth, travelSnapshot); return; }
          const params = entry.params || {};
          if (params.regionId && params.regionVariantId) (G.regionWant ||= {})[params.regionId] = params.regionVariantId;
          if (params.castleVariant) G.castleVariant = params.castleVariant;
          if (params.castleKeepLayout) G.castleKeepLayout = params.castleKeepLayout;
          if (params.duneVariantId) G.sandVariant = DUNE_VARIANTS.findIndex((v) => v.id === params.duneVariantId) + 1;
          if (params.caveVariantId) G.caveVariant = CAVE_VARIANTS.findIndex((v) => v.id === params.caveVariantId);
          if (params.seaVariantId) G.char.seaVariant = params.seaVariantId;
          if (params.skyVariantId) G.char.skyVariant = params.skyVariantId;
          if (params.towerVariantId) G.towerVariant = TOWER_VARIANTS.findIndex((v) => v.id === params.towerVariantId);
          G.contactTravel = true; G.contactTravelSnapshot = travelSnapshot;
          this.teleportToBiome(BIOME_BY_ID[entry.biomeId], { ignoreLevelGate: true, depthOverride: params.depthOverride, contactTravel: true, contactTravelSnapshot: travelSnapshot });
        } },
      ],
    });
    const inputEl = dialog.box.querySelector('#velscour-message');
    const feedback = dialog.box.querySelector('#velscour-password-feedback');
    const countEl = dialog.box.querySelector('#velscour-message-count');
    inputEl.dataset.submitting = 'false';
    inputEl.addEventListener('input', () => { countEl.textContent = ''; feedback.textContent = ''; inputEl.dataset.submitting = 'false'; });
    inputEl.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') { event.preventDefault(); dialog.box.querySelector('.velscour-password-submit')?.click(); }
      else if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
    });
    requestAnimationFrame(() => { if (inputEl.isConnected) { inputEl.focus(); inputEl.select(); } });
  },

  openVelscourTeleport() {
    const options = `<option value="act2_town">Sunscorch Oasis (Act II Town)</option>`
      + [...BETA_BIOMES, ...BIOMES].map((biome) => { const need = regionNeeds(biome, G.char?.level); return `<option value="${escapeHtml(biome.id)}"${need ? ' disabled' : ''}>${escapeHtml(biome.name)}${biome.overworld ? ' · Overworld' : ''}${biome.beta ? ' (Beta)' : ''}${need ? ` · Reach level ${need}` : ''}</option>`; }).join('')
      + Object.values(REGIONS).flatMap((r) => { const b = BIOME_BY_ID[r.id], need = regionNeeds(b, G.char?.level); return (r.variants || []).map((v) => `<option value="${escapeHtml(r.id)}:${escapeHtml(v.id)}"${need ? ' disabled' : ''}>${escapeHtml(b.name)}: ${escapeHtml(v.name)}${need ? ` · Reach level ${need}` : ''}</option>`); }).join('')
      + SKY_ALL.map((v) => `<option value="skyship:${v.id}">${escapeHtml(BIOME_BY_ID.skyship.name)}: ${escapeHtml(v.name)} (${escapeHtml(v.weather)})</option>`).join('')
      + SEA_VARIANTS.map((v) => `<option value="pirate_seas:${v.id}">${escapeHtml(BIOME_BY_ID.pirate_seas.name)}: ${escapeHtml(v.name)} (${escapeHtml(v.weatherName)})</option>`).join('');
    const dialog = UI.dialog({
      title: 'CHOOSE YOUR DOOM',
      cls: 'velscour-teleport-dialog',
      html: `<p>Select a biome. Your current depth will be reforged with a fresh path.</p><label class="velscour-message-label" for="velscour-biome">Destination biome</label><select id="velscour-biome" class="velscour-biome-select">${options}</select>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Teleport', cls: 'red', fn: () => {
          let id = dialog.box.querySelector('#velscour-biome').value;
          if (id === 'act2_town') { this.enterAct2Town(true); return; }
          if (id.startsWith('skyship:')) { G.char.skyVariant = id.slice(8); id = 'skyship'; }
          if (id.startsWith('pirate_seas:')) { G.char.seaVariant = id.slice(12); id = 'pirate_seas'; }
          if (REGIONS[id.split(':')[0]] && id.includes(':')) { (G.regionWant ||= {})[id.split(':')[0]] = id.split(':')[1]; id = id.split(':')[0]; } // a region's variant
          const biome = BIOME_BY_ID[id];
          if (biome) this.teleportToBiome(biome);
        } },
      ],
    });
  },

  /** The skull's "final boss": Velscour's throne at the hero's depth, the hero set down inside his arena. */
  async finalBoss(depth = null) {
    await this.teleportToBiome(BIOME_BY_ID.throne, { depthOverride: depth, practiceFinalBoss: true });
    const w = G.world, p = G.player;
    if (!w || !w.velscour || !p) return;
    const [x, y] = w.map.nudge(22.5, 26.5, 0.4);
    p.x = x; p.y = y; p.path = null; p.moveTarget = null; p.attackTarget = null;
    w.map.rememberPosition(p);
    for (const s of w.creatures) if (s.team === 'player' && s !== p) [s.x, s.y] = w.map.randomNear(x, y, 1.5);
    w.map.reveal(x, y, 30);
    camera.follow(x, y, 0, true);
    UI.log(`<b style="color:#ff4020">Velscour answers.</b> ${w.practice ? `This is a practice fight at Depth ${w.depth}: no victory, no relic hoard, but every phase of the real one.` : 'This is the real thing.'}`, '#ffb0a0', { category: 'dungeon.boss', important: true });
  },

  enterActFinaleBoss(depth, contactTravelSnapshot = this.captureContactTravelState()) {
    const finaleDepth = Number(depth);
    if (![25, 50, 75, 100].includes(finaleDepth)) return false;
    const biome = BIOME_BY_ID[campaignBiomeForDepth(finaleDepth)];
    if (!biome) return false;
    G.contactTravel = true;
    G.contactTravelSnapshot = contactTravelSnapshot;
    G.contactBossDepth = finaleDepth;
    void this.teleportToBiome(biome, { ignoreLevelGate: true, depthOverride: finaleDepth, contactTravel: true, contactTravelSnapshot });
    return true;
  },

  async teleportToBiome(biome, { ignoreLevelGate = false, depthOverride = null, practiceFinalBoss = false, contactTravel = false, contactTravelSnapshot = null } = {}) {
    const c = G.char;
    if (!c || !biome) return;
    const castleEntry = biome.id === 'castle';
    const markCastleEntryStage = (stage) => { if (castleEntry) G._castleEntryStage = stage; };
    markCastleEntryStage('entry-setup');
    if (contactTravel) {
      G.contactTravel = true;
      G.contactTravelSnapshot ||= contactTravelSnapshot || this.captureContactTravelState(c);
      contactTravelSnapshot ||= G.contactTravelSnapshot;
    }
    const need = regionNeeds(biome, c.level); // a region's level gate (game/regions.js)
    if (need && !ignoreLevelGate) {
      UI.dialog({ title: 'VELSCOUR SAYS NO', cls: 'velscour-contact-dialog', html: `<p class="velscour-taunt">LEVEL ${c.level}? ADORABLE. Come back at level ${need}. ${escapeHtml(biome.name)} does not hunt snacks.</p>`, buttons: [{ label: 'Close' }] });
      return;
    }
    const requestedDepth = Number(depthOverride || (G.world?.kind === 'dungeon' ? G.world.depth : c.depth || 1));
    const depth = Math.max(1, Math.min(MAX_DEPTH, Number.isFinite(requestedDepth) ? Math.floor(requestedDepth) : 1));
    c.depth = depth;
    c.nextBiome = biome.id;
    delete c.nextOmen;
    if (biome.id === 'sea_of_sand') {
      c.seaOfSandRuns ||= {};
      delete c.seaOfSandRuns[depth];
    }
    if (biome.id === 'dark_forest' && c.darkForestRuns) delete c.darkForestRuns[depth];
    if (c.mountainRuns) delete c.mountainRuns[depth];   // the mountains keep their maps per depth: a teleport forges new ones
    if (c.summitRuns) delete c.summitRuns[depth];
    LoadingScreen.show({
      title: biome.name,
      subtitle: `Depth ${depth} · Answering Velscour`,
      text: `Answering Velscour — Depth ${depth} · ${biome.name}…`,
      progress: 15,
    });
    try {
      markCastleEntryStage('required-art-load');
      const mix = mixPartner(biome);
      LoadingScreen.setProgress(30, `Summoning ${biome.name}…`);
      await this.loadLevelArt(biome, mix, { campaignAct: contactTravel ? null : campaignActForBiome(depth, biome.id) });
      const preparedCastle = await prepareCastleLayoutForEntry(c, depth, biome);
      LoadingScreen.setProgress(55, 'Forging realm…');
      markCastleEntryStage('dungeon-build');
      this.buildDungeon(depth, biome, mix, false, { practiceFinalBoss, contactTravel, contactTravelSnapshot, preparedCastleLayout: preparedCastle.layout, layoutSeedOverride: preparedCastle.seed });
      const w = G.world;
      LoadingScreen.setProgress(75, 'Awakening inhabitants…');
      markCastleEntryStage('creature-art-load');
      await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
      LoadingScreen.setProgress(90, 'Warming the flame…');
      markCastleEntryStage('level-art-warmup');
      await warmLevelArt(w);
      markCastleEntryStage('previous-art-release');
      releaseLevelArt(biome, w);
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e);
      UI.log('The abyss rejected that destination. Try the skull again.', '#ff8060');
      if (contactTravel) this.restoreContactTravelState({ contactTravel: true, contactTravelSnapshot });
    } finally {
      await LoadingScreen.hide();
      markCastleEntryStage(null);
      if (!contactTravel) this.autosave();
    }
  },

  /**
   * Straight on into a follow-on region at the same depth (the Mountainside's summit into the Snowy Summit): the loot
   * lying round the hero comes along, the selected biome persists when you return from town (c.nextBiome).
   */
  async continueTo(id) {
    const c = G.char, old = G.world, biome = BIOME_BY_ID[id];
    if (!c || !old || !biome || this._continuing) return;
    this._continuing = true;
    const p = G.player, depth = old.depth, carry = p && Array.isArray(old.loot) ? old.loot.filter((l) => !l._lootRemoved && Math.hypot(l.x - p.x, l.y - p.y) < 14) : [];
    c.nextBiome = id;
    if (id === 'snowy_summit' && c.summitRuns) delete c.summitRuns[depth];   // a fresh range above a fresh summit
    LoadingScreen.show({
      title: biome.name,
      subtitle: `Depth ${depth}`,
      text: `Depth ${depth} — ${biome.name}…`,
      progress: 15,
    });
    sfx('portal');
    try {
      LoadingScreen.setProgress(30, `Summoning ${biome.name}…`);
      await this.loadLevelArt(biome, null, { campaignAct: campaignActForBiome(depth, biome.id) });
      const preparedCastle = await prepareCastleLayoutForEntry(c, depth, biome);
      LoadingScreen.setProgress(55, 'Forging realm…');
      this.buildDungeon(depth, biome, null, false, { preparedCastleLayout: preparedCastle.layout, layoutSeedOverride: preparedCastle.seed });
      const w = G.world;
      for (const l of carry) { const [x, y] = w.map.randomNear(p.x, p.y, 1.8); l.x = x; l.y = y; l.z = 0; l.vx = l.vy = 0; l.vz = 40; w.addLoot(l); }
      if (carry.length) UI.log('The spoils of the summit came with you.', '#ffe2a0');
      LoadingScreen.setProgress(75, 'Awakening inhabitants…');
      await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
      LoadingScreen.setProgress(90, 'Warming the flame…');
      await warmLevelArt(w);
      releaseLevelArt(biome, w);
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e);
    } finally {
      this._continuing = false;
      await LoadingScreen.hide();
      this.autosave();
    }
  },

  /** Pre-build the current level's monster sprites (what the loading screen does after buildDungeon; for tests). */
  warmArt() { return warmLevelArt(G.world); },

  /** Rehydrate render-only resources after a cached dungeon was suspended in town. */
  async prepareWorldForHearthReturn(world) {
    if (!world || world.kind !== 'dungeon') throw new Error('The saved Hearthstone destination is unavailable.');
    keepTileSets(world.tileset);
    if (world.biome) await loadBiomeArt(world.biome);
    if (world.keep) {
      // Leaving Tessariel's Keep releases its rendered decor and baked atlas.
      // Restore those assets for the exact cached world; do not rebuild its
      // layout or replace its NPC, decoration, or progression state.
      await loadKeepArt();
      await warmBaked(G.ctx);
      warmKeepHeroes(world);
    } else if (world.map?.castleVariant) {
      const variant = CASTLE_VARIANTS.findIndex((entry) => entry.id === world.map.castleVariant);
      if (variant < 0) throw new Error(`Unknown Castle renderer variant: ${world.map.castleVariant}`);
      await loadCastle3D(variant);
      if (!castle3dState(variant)) throw new Error('The Castle renderer was not restored for this dungeon instance.');
      await warmBaked(G.ctx);
    } else if (world.map?.sky) {
      await loadBaked('assets/tiles/skyship/');
      if (!castle3dState()) throw new Error('The Sky Lanes renderer was not restored for this dungeon instance.');
      await warmBaked(G.ctx);
    } else if (world.map?.c3struct) {
      await loadCastle3D(0);
      if (!castle3dState(0)) throw new Error('The baked architecture renderer was not restored for this dungeon instance.');
      await warmBaked(G.ctx);
    }
    if (world.cave?.cv) {
      const variant = Math.max(0, CAVE_VARIANTS.indexOf(world.cave.cv.v));
      await loadCave3D(variant);
      if (caveScene()?.cv !== world.cave.cv) await buildCave3D(world.cave.cv);
      if (caveScene()?.cv !== world.cave.cv) throw new Error('The Depth\'s Edge Caverns renderer was not restored for this dungeon instance.');
    }
    if (world.cave?.dv) {
      await loadDunes3D();
      if (dunesScene()?.dv !== world.cave.dv) await buildDunes3D(world.cave.dv);
      if (dunesScene()?.dv !== world.cave.dv) throw new Error('The Sea of Sand renderer was not restored for this dungeon instance.');
    }
    if (world.cave?.av) {
      await loadAlpine3D();
      if (alpineScene()?.av !== world.cave.av) buildAlpine3D(world.cave.av);
      if (alpineScene()?.av !== world.cave.av) throw new Error('The alpine renderer was not restored for this dungeon instance.');
    }
    if (world.tower?.g) {
      await loadTower3D();
      if (towerScene()?.g !== world.tower.g) await buildTower3D(world.tower.g);
      if (towerScene()?.g !== world.tower.g) throw new Error('The Serpentine Tower renderer was not restored for this dungeon instance.');
    }
    if (world.tower?.sp && world.tower.gen) {
      if (spiresScene()?.sp !== world.tower.sp) await buildSpires3D(world.tower.gen);
      if (spiresScene()?.sp !== world.tower.sp) throw new Error('The Broken Spires renderer was not restored for this dungeon instance.');
    }
    if (world.seaRun) {
      await loadSea3D();
      // setWorld retains the active Hearthstone world's sea scene and its live
      // ship handles. Rebuild only if a renderer was genuinely lost.
      if (seaScene()?.owner !== world) throw new Error('The active sea battle renderer no longer belongs to the suspended dungeon instance.');
    }
    const ids = [...(world.creatures || []).map((m) => m?.art).filter(Boolean), ...(world.looks?.ids ? world.looks.ids() : [])];
    if (ids.length) await loadArtFor(ids, true);
    return true;
  },

  // the art a level of this biome needs before it can be generated (the portal and Velscour's level select share it)
  loadLevelArt(biome, mix = null, { campaignAct = null } = {}) {
    const eligibleAct = campaignAct;
    if (regionOf(biome)) { rollRegionVariant(regionOf(biome), eligibleAct); return regionOf(biome).load(biome); } // a new region and its eligible variant (game/regions.js)
    if (biome.id === 'scorpion_king_pyramid') return Promise.all([loadDunes3D(), loadSeaOfSandPack()]);
    if (biome.id === 'sea_of_sand') { // the flat cliff maze (0) or one of the ten dune variants with their pyramids (src/data/dunes.js), never the one seen last
      const c = G.char, kept = c?.seaOfSandRuns?.[c.depth], n = DUNE_VARIANTS.length + 1, last = c?.lastSand ?? -1;
      const k = Math.floor(Math.random() * (n - (last >= 0 ? 1 : 0)));
      G.sandNext = G.sandVariant ?? (kept ? kept.dunes || 0 : last >= 0 && k >= last ? k + 1 : k);
      if (G.sandNext > 0) return loadDunes3D().catch((e) => { if (G.contactTravel) throw e; console.warn(e); G.sandNext = 0; return loadSeaOfSandPack(); });
      return loadSeaOfSandPack();
    }
    if (biome.id === 'castle') { // choose and fall back only within this campaign Act's Castle pool
      const eligible = G.contactTravel ? CASTLE_VARIANTS : eligibleCampaignVariants('castle', eligibleAct, CASTLE_VARIANTS);
      if (!eligible.length) return Promise.reject(new Error(`No Castle variants are eligible for campaign Act ${eligibleAct}`));
      const forced = G.castleVariant == null ? null : typeof G.castleVariant === 'string'
        ? G.castleVariant
        : CASTLE_VARIANTS[((Number(G.castleVariant) % CASTLE_VARIANTS.length) + CASTLE_VARIANTS.length) % CASTLE_VARIANTS.length]?.id;
      const selected = chooseCampaignVariant('castle', eligibleAct, eligible, { lastId: G.char?.lastCastle, requestedId: forced });
      const order = [selected, ...eligible.filter((v) => v.id !== selected.id)];
      G.castleNext = CASTLE_VARIANTS.findIndex((v) => v.id === selected.id);
      return Promise.all([loadCastlePack(), (async () => {
        let lastError;
        for (const variant of G.contactTravel ? [selected] : order) {
          const index = CASTLE_VARIANTS.findIndex((v) => v.id === variant.id);
          G.castleNext = index; // even a later asset failure must leave a same-Act generation fallback
          try { await loadCastle3D(index); G.castleNext = index; return; }
          catch (error) { lastError = error; if (!G.contactTravel) console.warn(`Castle variant ${variant.id} failed to load; trying another eligible variant.`, error); else throw error; }
        }
        throw lastError || new Error(`No loadable Castle variant for campaign Act ${eligibleAct}`);
      })()]);
    }
    if (biome.id === 'dark_forest') return Promise.all([loadBiomeArt(biome), loadDarkForestTrees()]);
    if (biome.challenge) return loadBiomeArt(biome); // the Breach's two packs (pack, wallPack, moreFloors/morePacks)
    if (biome.id === 'skyship') return Promise.all([loadBaked('assets/tiles/skyship/'), preloadTownSheets(TOWNSFOLK_KNIGHTS)]); // the baked ironclad, boats and galleon; the sky-knights
    if (biome.tower) return loadTower3D(); // three.js and the tower's textures
    if (biome.sea) {   // the scenario is picked now, so its fleet's models and its own monsters' art load with the rest
      const c = G.char, sc = pickSeaVariant(G.contactTravel ? c?.seaVariant : c?.seaVariant, c?.lastSeaVariant, c?.seaSeen || {});
      G.seaNext = sc.id;
      return Promise.all([loadFleet([...(sc.fleet || []), 'longboat', 'cutter', 'brig'], {
        biomeId: biome.id, variantId: sc.id, depth: Number(G.char?.depth) || null,
        mode: G.contactTravel ? 'contact-travel' : Number(G.char?.depth) > FINAL_DEPTH ? 'infinite-endgame' : 'campaign',
      }), preloadTownSheets(['05_road_guard', '25_royal_heir', '41_friar']), sc.art ? loadArtFor(sc.art) : null]);
    }
    if (biome.cave) { G.caveNext = G.caveVariant ?? Math.floor(Math.random() * CAVE_VARIANTS.length); return loadCave3D(G.caveNext); } // three.js and this cave's textures
    if (biome.id === 'throne') return Promise.all([loadBiomeArt(biome), loadVelscourThrone()]); // his recoloured throne
    if (!biome.overworld) return Promise.all([loadBiomeArt(biome), mix && loadBiomeArt(mix)]);
    return Promise.resolve();
  },

  enterDungeon(entryMethodOverride = null) {
    if (this._dungeonEntryPromise) return this._dungeonEntryPromise;
    closeHearthPortals();
    const entryPrepareStarted = profileStart();
    const c = G.char;
    // Contact Velscour travel is an explicit game-state flag. This method is
    // called without parameters by both town and exit portals, so referring to
    // a bare `contactTravel` identifier here throws before the loading screen
    // starts and leaves the player in town.
    const contactTravel = !!G.contactTravel;
    if (!c) {
      recordDeveloperDiagnosticEvent('dungeon-entry-failed', { stage: 'character-validation', depth: null, message: 'No active character was available.' }, 'error');
      UI.dialog({ title: 'Dungeon Entry Failed', html: '<p>No active character is available. Return to the hero screen, choose a character and try again.</p>' });
      return false;
    }
    const depth = Number(c.depth);
    if (!Number.isInteger(depth) || depth < 1) {
      recordDeveloperDiagnosticEvent('dungeon-entry-failed', { stage: 'depth-validation', depth, message: 'The selected depth is invalid.' }, 'error');
      UI.dialog({ title: 'Dungeon Entry Failed', html: '<p>The selected depth is invalid. No progression or rewards were used. Return to the portal and select a valid depth.</p>' });
      return false;
    }
    const phobosEntry = G.phobosExpeditionPending || null;
    let destination = phobosEntry ? { id: 'phobos_expedition', kind: 'phobos-expedition' } : resolveDepthDestination(depth, c, c.nextBiome);
    if (!phobosEntry && !contactTravel && (!c.nextBiome || !biomesForDepth(depth).includes(c.nextBiome) || (depth > FINAL_DEPTH && regionNeeds(BIOME_BY_ID[c.nextBiome], c.level)))) {
      c.nextBiome = drawBiome(c, depth);
      destination = resolveDepthDestination(depth, c, c.nextBiome);
    }
    const biome = BIOME_BY_ID[destination.id];
    if (!biome) {
      recordDeveloperDiagnosticEvent('dungeon-entry-failed', {
        stage: 'destination-validation', mode: depth > FINAL_DEPTH ? 'infinite-endgame' : 'campaign',
        depth, biome: destination.id, greed: greedOf(c), affixes: [...(c.nextAffixes || [])],
        message: `The selected destination "${destination.id}" is not registered.`,
      }, 'error');
      UI.dialog({
        title: 'Dungeon Entry Failed',
        html: `<p>The selected destination “${escapeHtml(destination.id)}” is not registered. No substitute dungeon was loaded, and no progression or rewards were spent.</p><p class="dim">Choose another destination or retry after the destination is available.</p>`,
        buttons: [{ label: 'Return to Portal', fn: () => this.confirmDungeon() }],
      });
      return false;
    }
    // Asset loading and generation are asynchronous. Do not mark the previous
    // depth clear until a real destination world has been created.
    if (destination.kind === 'breach') {
      if (depth > 1) {
        c.cleared[depth - 1] = true;
        c.deepest = Math.max(c.deepest || 0, depth - 1);
      }
      this.autosave();
      this.enterBreach(destination.floor, { act: destination.campaignAct, depth: destination.campaignDepth });
      return true;
    }
    const isStarterDepth = depth === 1;
    const entryId = `dungeon-entry-${++dungeonEntrySequence}-${Date.now()}`;
    const entryMethod = phobosEntry ? 'phobos-expedition' : G.contactTravel ? 'contact-password' : entryMethodOverride || 'depth-transition';
    const entryDetails = (stage, extra = {}) => dungeonEntryContext(c, depth, biome, {
      entryId, entryMethod, stage, worldId: G.world?.id || null, ...extra,
    });
    if (depth <= FINAL_DEPTH) {
      c.dungeonAffixes = [];
      c.nextAffixes = [];
    }
    const mix = mixPartner(biome); // a like-coloured biome whose tiles this level borrows, or null
    if (entryPrepareStarted) profileExternalTiming('dungeon.entryPreparation', entryPrepareStarted, { biome: biome.id, depth });
    LoadingScreen.show({
      title: biome.name,
      subtitle: `Descending to Depth ${depth}`,
      text: `Descending to Depth ${depth} — ${biome.name}…`,
      progress: 15,
    });
    sfx('portal');
    recordDeveloperDiagnosticEvent('dungeon-entry-started', entryDetails('loading'), 'info');
    // fetch this biome's art first (about 1 MB); if that fails the default set stands in
    const transition = new Promise((resolve) => setTimeout(() => {
      void (async () => {
      let activeDungeonWorld = null;
      let failure = null;
      let castleLayoutPromise = null;
      try {
        if (G.room && net.connected) {
          net.requestDungeonState(depth);
        }
        LoadingScreen.setProgress(25, `Loading ${biome.name} assets…`);
        await yieldForLoadingPaint();
        const loadArtStarted = profileStart();
        const campaignAct = campaignActForBiome(depth, biome.id);
        try { await this.loadLevelArt(biome, mix, { campaignAct }); }
        finally { if (loadArtStarted) profileExternalTiming('dungeon.requiredArtLoad', loadArtStarted, { biome: biome.id, depth, async: true }); }
        castleLayoutPromise = prepareCastleLayoutForEntry(c, depth, biome);
      } catch (e) {
        failure = e;
        c.nextBiome = biome.id;
        recordDeveloperDiagnosticEvent('dungeon-entry-failed', {
          ...entryDetails(e?.dungeonEntryContext?.stage || 'required-assets'),
          ...(e?.dungeonEntryContext || {}),
          stage: e?.dungeonEntryContext?.stage || 'required-assets', mode: depth > FINAL_DEPTH ? 'infinite-endgame' : 'campaign',
          depth, biome: biome.id, greed: greedOf(c), affixes: [...(c.nextAffixes || [])],
          message: String(e?.message || e || 'Unknown dungeon asset loading failure').slice(0, 500),
        }, 'error');
        console.error(`Dungeon entry could not load the required assets for ${biome.name} at depth ${depth}.`, e);
        UI.dialog({ title: 'Dungeon Entry Failed', html: `<p>${escapeHtml(biome.name)} could not be prepared. No depth completion or dungeon rewards were granted.</p><p class="dim">${escapeHtml(e?.message || 'Required destination resources could not be loaded.')}</p>`, buttons: [{ label: 'Return to Portal', fn: () => this.confirmDungeon() }] });
        await LoadingScreen.hide();
        resolve(false);
        return;
      }
      try {
        LoadingScreen.setProgress(40, `Mapping ${biome.name}…`);
        await yieldForLoadingPaint();
        LoadingScreen.setProgress(50, 'Forging labyrinth…');
        await yieldForLoadingPaint();
        const preparedCastle = castleLayoutPromise ? await castleLayoutPromise : { layout: null, seed: null };
        const buildStarted = profileStart();
        try { this.buildDungeon(depth, biome, mix, isStarterDepth, { preparedCastleLayout: preparedCastle.layout, layoutSeedOverride: preparedCastle.seed ?? phobosEntry?.seed, phobosExpeditionState: phobosEntry }); }
        finally { if (buildStarted) profileExternalTiming('dungeon.buildAndSpawn', buildStarted, { biome: biome.id, depth, creatures: G.world?.creatures?.length || 0, mapTiles: (G.world?.map?.w || 0) * (G.world?.map?.h || 0) }); }
        // the level's monster art (set 2 sheets load per level); a failed sheet falls back to pixel sprites
        const w = G.world;
        activeDungeonWorld = w;
        if (!w || w.depth !== depth || w.kind !== 'dungeon') throw new Error(`The ${biome.name} generator did not create a dungeon at Depth ${depth}.`);
        LoadingScreen.setProgress(75, 'Loading inhabitants…');
        await yieldForLoadingPaint();
        const levelArt = [...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])];
        // Monster atlases have a pixel-art fallback. Keep the world paused through setup, then let it start while
        // larger optional sheets finish downloading; detailed sprites replace the fallback as they arrive.
        const artLoadStarted = profileStart();
        const artReady = loadArtFor(levelArt, true).catch((e) => { console.warn(e); }).finally(() => {
          if (artLoadStarted) profileExternalTiming('dungeon.creatureArtLoadAsync', artLoadStarted, { requestedArt: levelArt.length, worldId: w.id, async: true });
        });
        LoadingScreen.setProgress(90, 'Preparing the veil…');
        await yieldForLoadingPaint();
        const warmStarted = profileStart();
        await warmLevelArt(w);
        if (warmStarted) profileExternalTiming('dungeon.levelArtWarm', warmStarted, { biome: biome.id, depth, worldId: w.id, async: true });
        const releaseStarted = profileStart();
        releaseLevelArt(biome, w);
        if (releaseStarted) profileExternalTiming('dungeon.previousArtRelease', releaseStarted, { biome: biome.id, worldId: w.id });
        LoadingScreen.setProgress(100, 'Arriving…');
        void artReady.then(async () => {
          let active = G.world;
          if (!active) return;
          if (active !== w) {
            const activeArt = [...active.creatures.map((m) => m.art), ...(active.looks ? active.looks.ids() : [])];
            await loadArtFor(activeArt, true).catch((e) => console.warn(e));
            active = G.world;
          }
          if (active && G.world === active) await warmEnemyArt(active);
        }).catch((e) => console.warn(e));
      } catch (e) {
        failure = e;
        c.nextBiome = biome.id;
        recordDeveloperDiagnosticEvent('dungeon-entry-failed', {
          ...entryDetails('generation'),
          ...(e?.dungeonEntryContext || {}),
          stage: 'generation', mode: depth > FINAL_DEPTH ? 'infinite-endgame' : 'campaign',
          depth, biome: biome.id, greed: greedOf(c), affixes: [...(c.nextAffixes || [])],
          message: String(e?.message || e || 'Unknown dungeon generation failure').slice(0, 500),
        }, 'error');
        console.error(`Dungeon entry failed while generating ${biome.name} at depth ${depth}.`, e);
        UI.dialog({ title: 'Dungeon Entry Failed', html: `<p>${escapeHtml(biome.name)} could not be generated. No depth completion or dungeon rewards were granted.</p><p class="dim">${escapeHtml(e?.message || 'The destination generator failed before arrival.')}</p>`, buttons: [{ label: 'Return to Portal', fn: () => this.confirmDungeon() }] });
      } finally {
        await LoadingScreen.hide();
        // `w` is scoped to the try block; keep the completed destination in the
        // outer async scope so the control-handoff cannot fail with a ReferenceError.
        if (activeDungeonWorld && G.world === activeDungeonWorld) this.startEndgameRunClock(activeDungeonWorld);
      }
      if (!failure && activeDungeonWorld && G.world === activeDungeonWorld) {
        if (depth > 1 && !phobosEntry) {
          c.cleared[depth - 1] = true;
          c.deepest = Math.max(c.deepest || 0, depth - 1);
        }
        const autosaveStarted = profileStart();
        this.autosave();
        if (autosaveStarted) profileExternalTiming('dungeon.entryAutosave', autosaveStarted, { depth, biome: biome.id });
      }
      const entered = !failure && !!activeDungeonWorld && G.world === activeDungeonWorld;
      if (phobosEntry) {
        G.phobosExpeditionPending = null;
        c.depth = phobosEntry.returnState?.depth || c.depth;
        c.nextBiome = phobosEntry.returnState?.nextBiome || c.nextBiome;
        if (entered) {
          const state = c.phobosExpedition ||= { bestDepth: 0, runs: 0, clears: 0, totalKills: 0, totalGold: 0, active: null };
          if (!phobosEntry.resumed) {
            c.keys = Math.max(0, (c.keys | 0) - phobosEntry.keyCount);
            state.runs = (state.runs | 0) + 1;
            recordLegacyEvent('phobosExpeditionEnter', { depth: phobosEntry.depth, keyCount: phobosEntry.keyCount });
          }
          state.active = phobosEntry;
          state.bestDepth = Math.max(state.bestDepth | 0, phobosEntry.depth | 0);
          phobosEntry.started = false;
          this.autosave();
        }
      }
      if (entered) {
        recordDeveloperDiagnosticEvent('dungeon-entry-succeeded', entryDetails('arrived', {
          worldId: activeDungeonWorld.id || null,
        }), 'info');
      } else if (!failure) {
        recordDeveloperDiagnosticEvent('dungeon-entry-failed', entryDetails('world-handoff', {
          message: 'Dungeon generation completed without retaining the generated world as the active world.',
          generatedWorldId: activeDungeonWorld?.id || null,
        }), 'error');
      }
      resolve(entered);
      })().catch((error) => {
        recordDeveloperDiagnosticEvent('dungeon-entry-failed', {
          ...entryDetails('entry-handoff'),
          stage: 'entry-handoff', mode: depth > FINAL_DEPTH ? 'infinite-endgame' : 'campaign',
          depth, biome: biome.id, greed: greedOf(c), affixes: [...(c.nextAffixes || [])],
          message: String(error?.message || error || 'Unknown dungeon entry failure').slice(0, 500),
        }, 'error');
        console.error(`Dungeon entry could not finish preparing ${biome.name} at depth ${depth}.`, error);
        void LoadingScreen.hide().catch((hideError) => console.error('Dungeon loading screen cleanup failed.', hideError));
        UI.dialog({ title: 'Dungeon Entry Failed', html: `<p>${escapeHtml(biome.name)} could not be entered. No completion reward or depth unlock was granted.</p><p class="dim">${escapeHtml(error?.message || 'The destination could not be prepared.')}</p>`, buttons: [{ label: 'Return to Portal', fn: () => this.confirmDungeon() }] });
        resolve(false);
      });
    }, 40));
    let guardedTransition;
    guardedTransition = transition.finally(() => {
      if (this._dungeonEntryPromise === guardedTransition) this._dungeonEntryPromise = null;
    });
    this._dungeonEntryPromise = guardedTransition;
    return guardedTransition;
  },

  buildDungeon(depth, biome, mix = null, isStarterDepth = false, { practiceFinalBoss = false, contactTravel = false, contactTravelSnapshot = null, preparedCastleLayout = null, layoutSeedOverride = null, phobosExpeditionState = null } = {}) {
    const c = G.char;
    if (biome.tower && !tower3dReady()) throw new Error(`Cannot generate ${biome.name}: required 3D resources are unavailable.`);
    if (regionOf(biome)?.ready && !regionOf(biome).ready()) throw new Error(`Cannot generate ${biome.name}: its required resources are unavailable.`);
    if (biome.cave && !cave3dReady()) throw new Error(`Cannot generate ${biome.name}: required 3D resources are unavailable.`);
    if (biome.sea && !sea3dReady()) throw new Error(`Cannot generate ${biome.name}: required 3D resources are unavailable.`);
    const old = G.world;
    const forest = biome.id === 'dark_forest';
    const castle = biome.id === 'castle';
    const forsakenWilds = biome.id === 'overworld';
    let tileset = forest ? biomeTileSet(biome) : biome.overworld ? biomeTileSet(TOWN_BIOME) : mix ? mixedTileSet(biome, mix, Math.random() < 0.5) : biomeTileSet(biome);
    keepTileSets(tileset);
    c.seaOfSandRuns ||= {}; c.darkForestRuns ||= {};
    // the two overworlds that save their progress per depth rebuild the same map after a town trip
    const reg = regionOf(biome);
    const freshEndgameRetry = depth > FINAL_DEPTH && c.endgameFreshRetry === true;
    const kept = freshEndgameRetry ? null : biome.id === 'sea_of_sand' ? c.seaOfSandRuns[depth] : forest ? c.darkForestRuns[depth] : reg && reg.kept ? reg.kept(c, depth) : null;   // (a region may keep its map per depth: the mountains)
    const resumeCandidate = endgameRunResumeCandidate(c.activeEndgameRun, depth, biome.id);
    const resumeSeed = Number(resumeCandidate?.layoutSeed);
    const seed = phobosExpeditionState?.seed ?? layoutSeedOverride ?? (kept ? kept.seed : resumeCandidate && Number.isFinite(resumeSeed) ? resumeSeed : (Math.random() * 1e9) | 0);
    const sky = biome.id === 'skyship', sea = !!biome.sea;
    const campaignSpecial = !contactTravel && !G.unboundNext ? campaignSpecialForDepth(depth, biome.id) : null;
    const generateAt = (layoutSeed, prepared = null) => reg ? reg.generate(depth, biome, layoutSeed) : forest ? generateDarkForest(depth, biome, tileset, layoutSeed)
      : sky ? generateSkyship(depth, biome, layoutSeed, castle3dState())
      : sea ? generateSeaship(depth, biome, layoutSeed, SEA_VARIANTS.find((q) => q.id === (G.seaNext || c.seaVariant))?.size)
      : biome.tower ? generateTower(depth, biome, layoutSeed, campaignSpecial?.towerVariantId ? TOWER_VARIANTS.findIndex((variant) => variant.id === campaignSpecial.towerVariantId) : G.towerVariant)
      : biome.cave ? generateCaverns(depth, biome, layoutSeed, G.caveVariant ?? G.caveNext)
      : biome.id === 'scorpion_king_pyramid' && dunes3dReady() ? generateDunes(depth, biome, layoutSeed, DUNE_VARIANTS.findIndex((v) => v.id === 'red'))
      : biome.id === 'sea_of_sand' && (campaignSpecial?.duneVariantId || (G.sandVariant ?? G.sandNext) > 0) && dunes3dReady() ? generateDunes(depth, biome, layoutSeed, campaignSpecial?.duneVariantId ? DUNE_VARIANTS.findIndex((variant) => variant.id === campaignSpecial.duneVariantId) : (G.sandVariant ?? G.sandNext) - 1)
      : biome.overworld ? generateOverworld(depth, biome, layoutSeed, biome.id === 'castle' ? G.castleNext : null, prepared) : generateDungeon(depth, biome, tileset, layoutSeed, {
        practiceVelscour: practiceFinalBoss, unbound: contactTravel ? false : !!G.unboundNext,
        raid: contactTravel && biome.id === 'castle_keep' && G.castleKeepLayout ? false : undefined,
        castleKeepLayoutId: biome.castleKeepLayoutId || (contactTravel ? G.castleKeepLayout : undefined),
      });
    let gen, accessibilityError = null, generationSeed = seed, accessibilityFailureContext = null;
    for (let attempt = 0; attempt <= 4; attempt++) {
      generationSeed = attempt === 0 ? seed : ((seed + Math.imul(attempt, 0x9e3779b9)) >>> 0);
      const layoutStarted = profileStart();
      try { gen = generateAt(generationSeed, attempt === 0 ? preparedCastleLayout : null); }
      catch (error) {
        if (!/accessibility|movement-access|unreachable|no way to the peak/i.test(String(error?.message || error))) throw error;
        accessibilityError = error; continue;
      } finally { if (layoutStarted) profileExternalTiming('dungeon.layoutGenerationAttempt', layoutStarted, { biome: biome.id, depth, attempt: attempt + 1, seed: generationSeed }); }
      accessibilityError = null;
      const accessStarted = profileStart();
      try {
    // A common final guard for custom world generators. Castle and Breach already run
    // progression-aware checks inside their generators; all other TileMap layouts get the
    // same player-body walkability test for their entrance, exit and mandatory boss spawns.
    if (!gen.accessibility?.validated && gen.map?.movementReachable && !gen.map.castleGateLocked && !gen.map.breach) {
      const pointOf = (p) => Array.isArray(p) ? p : p?.at || p?.pos || (Number.isFinite(p?.x) && Number.isFinite(p?.y) ? [p.x, p.y] : null);
      const required = [
        { label: `${biome.name} exit`, at: gen.exit, approachRadius: 1.4, relocate: (x, y) => { gen.exit = [x, y]; } },
        ...(Array.isArray(gen.boss) && gen.boss.length >= 2 ? [{ label: `${biome.name} boss`, at: gen.boss, approachRadius: 1.4, relocate: (x, y) => { gen.boss = [x, y]; } }] : []),
        ...(Array.isArray(gen.summit) && gen.summit.length >= 2 ? [{ label: `${biome.name} summit encounter`, at: gen.summit, approachRadius: 1.4 }] : []),
        ...(gen.tower ? [{ label: `${biome.name} rooftop boss arena`, at: [gen.tower.AX, gen.tower.AY], approachRadius: 1.4 }] : []),
        ...(Array.isArray(gen.hunt?.lair) ? [{ label: 'hunt lair', at: gen.hunt.lair, approachRadius: 2 }] : []),
        ...(gen.hunt?.grounds || []).map((p, i) => ({ label: `hunt ground ${i + 1}`, at: pointOf(p), approachRadius: 1.6 })),
        ...(gen.camps || []).map((p, i) => ({ label: `${biome.name} route checkpoint ${i + 1}`, at: pointOf(p), approachRadius: 1.4 })),
        ...(gen.braziers || []).map((p, i) => ({ label: `${biome.name} brazier ${i + 1}`, at: pointOf(p), approachRadius: 1.4 })),
        ...(gen.spawnPts || []).map((p) => ({ label: `${biome.name} boss spawn`, at: Array.isArray(p) ? p : [p.x, p.y], approachRadius: 1.4 })),
        ...(gen.spawns || []).filter((s) => s.rank === 'boss' || s.rank === 'raid').map((s) => ({
          label: `${biome.name} boss`, at: [s.x, s.y], approachRadius: 1.2, relocate: (x, y) => { s.x = x; s.y = y; },
        })),
        ...(gen.requiredObjectives || []).map((o) => ({ label: o.label || `${biome.name} objective`, at: o.at || [o.x, o.y], approachRadius: o.approachRadius ?? 1.2, relocate: o.relocate })),
      ];
      if (gen.gates?.length) {
        // Staged environments (for example Snowy Summit) intentionally seal later routes.
        // Verify the full route after legitimate gate progression without carving through a gate.
        const openGates = gen.map.block.slice();
        if (gen.nodes?.length) {
          const encounterNodes = gen.nodes.filter((n) => n.kind === 'plateau');
          let progress = true;
          for (let pass = 0; pass <= encounterNodes.length && progress; pass++) {
            progress = false;
            const stepReach = gen.map.movementReachable(gen.start, 0.24, openGates);
            for (const node of encounterNodes) {
              const at = [node.x, node.y];
              if (!gen.map.movementCanReach(gen.start, at, 0.24, stepReach) && !nearestReachableStand(gen.map, stepReach, at, 1.4, 0.24)) continue;
              for (const gate of gen.gates) if (gate.node === node.i && gate.role === 'out') {
                const wasClosed = (gate.tiles || []).some((i) => openGates[i]);
                for (const i of gate.tiles || []) openGates[i] = 0;
                progress ||= wasClosed;
              }
            }
          }
          const finalStepReach = gen.map.movementReachable(gen.start, 0.24, openGates);
          const isolatedNode = encounterNodes.find((node) => !gen.map.movementCanReach(gen.start, [node.x, node.y], 0.24, finalStepReach)
            && !nearestReachableStand(gen.map, finalStepReach, [node.x, node.y], 1.4, 0.24));
          if (isolatedNode) {
            const nearest = nearestReachableStand(gen.map, finalStepReach, [isolatedNode.x, isolatedNode.y], 32, 0.24);
            const tile = gen.map.tileIdx(isolatedNode.x, isolatedNode.y);
            const stillClosed = gen.gates.filter((gate) => gate.role === 'out' && (gate.tiles || []).some((i) => openGates[i])).map((gate) => gate.node);
            accessibilityFailureContext = {
              generationSeed,
              failedEncounter: {
                nodeIndex: isolatedNode.i,
                x: Number(isolatedNode.x.toFixed(2)), y: Number(isolatedNode.y.toFixed(2)),
                elevation: Number((gen.map.hgt?.[tile] ?? 0).toFixed(2)),
                nearestReachableStand: nearest ? { x: Number(nearest[0].toFixed(2)), y: Number(nearest[1].toFixed(2)), distance: Number(Math.hypot(nearest[0] - isolatedNode.x, nearest[1] - isolatedNode.y).toFixed(2)) } : null,
                reachableTileCount: finalStepReach.reduce((count, value) => count + value, 0),
                progressionGatesStillClosed: stillClosed,
              },
            };
            throw new Error(`${biome.name} progression-isolated encounter at seed ${generationSeed}: plateau ${isolatedNode.i} (${isolatedNode.x.toFixed(2)}, ${isolatedNode.y.toFixed(2)}, elevation ${(gen.map.hgt?.[tile] ?? 0).toFixed(2)}); nearest reachable stand ${nearest ? `${nearest[0].toFixed(2)},${nearest[1].toFixed(2)} at ${Math.hypot(nearest[0] - isolatedNode.x, nearest[1] - isolatedNode.y).toFixed(2)} tiles` : 'none'}; ${stillClosed.length} progression gate(s) remain closed.`);
          }
        } else {
          for (const gate of gen.gates) for (const i of gate.tiles || []) openGates[i] = 0;
        }
        const finalReach = gen.map.movementReachable(gen.start, 0.24, openGates);
        for (const target of required) {
          if (target.at && !gen.map.movementCanReach(gen.start, target.at, 0.24, finalReach)) {
            throw new Error(`${biome.name} failed post-gate movement-access validation at seed ${generationSeed}: ${target.label}`);
          }
        }
        const initialReach = gen.map.movementReachable(gen.start, 0.24);
        if (!initialReach.some(Boolean)) throw new Error(`${biome.name} failed movement-access validation: no walkable starting area at seed ${generationSeed}`);
        gen.accessibility = { validated: true, repairs: 0, movementRadius: 0.24, progressionGates: gen.gates.length };
      } else {
        const access = ensureAccessibleTargets(gen.map, gen.start, required);
        if (!access.ok) throw new Error(`${biome.name} failed movement-access validation at seed ${generationSeed}: ${access.reason}`);
        if (access.repairedCells?.size) gen.props = (gen.props || []).filter((p) => !access.repairedCells.has(gen.map.tileIdx(p.x, p.y)));
        gen.accessibility = { validated: true, repairs: access.repaired, movementRadius: 0.24 };
      }
    }
    if (!gen.accessibility?.validated) throw new Error(`${biome.name} has no compatible walk-collision validator at seed ${generationSeed}`);
      } catch (error) {
        if (!/accessibility|movement-access|unreachable|walk-collision validator|progression-isolated encounter/i.test(String(error?.message || error))) throw error;
        accessibilityError = error;
        continue;
      } finally { if (accessStarted) profileExternalTiming('dungeon.accessibilityValidationAttempt', accessStarted, { biome: biome.id, depth, attempt: attempt + 1, seed: generationSeed }); }
    if (!accessibilityError) break;
    }
    if (!gen || accessibilityError) {
      const error = new Error(`${biome.name} could not generate a walk-accessible layout after 5 attempts: ${accessibilityError?.message || 'unknown failure'}`);
      if (accessibilityFailureContext) error.dungeonEntryContext = accessibilityFailureContext;
      throw error;
    }
    // Castle Velscour's floor atlas is environment-specific and starts above the
    // ordinary biome floor range. Keep it local to this world, never in the shared cache.
    if (Array.isArray(gen.castleFloorEntries)) tileset = { ...tileset, floors: gen.castleFloorEntries };
    // Phobos uses the existing town grass/dirt artwork for its short outdoor
    // approach. Keep those floor references local to this world as well.
    if (Array.isArray(gen.phobosFloorEntries)) tileset = { ...tileset, floors: gen.phobosFloorEntries };
    const acceptedSeed = gen.seed ?? generationSeed;
    // Treasure Hunter is a deterministic extra procedural chest roll: rebuilding a kept
    // area with the same seed reproduces the same result rather than rerolling a free chest.
    addMarkBonusChest(gen, acceptedSeed, G.player?.st?.markChestSpawn || 0);
    if (isStarterDepth) {
      const [sx, sy] = gen.start;
      let [cx, cy] = [sx - 1.25, sy];
      if (!gen.map.walkable(cx, cy) || gen.chests.some((ch) => Math.hypot(ch.x - cx, ch.y - cy) < 1.4)) {
        [cx, cy] = gen.map.randomNear(sx - 1, sy, 2);
      }
      gen.chests.push({ x: cx, y: cy, rare: false });
    }
    if (biome.id === 'sea_of_sand') { c.lastSand = gen.dunes ? 1 + DUNE_VARIANTS.indexOf(gen.variant) : 0; if (gen.dunes) c.seaOfSandRuns[depth] = { seed: acceptedSeed, dunes: c.lastSand }; }
    const world = new World('dungeon', { map: gen.map, tileset, biome, depth, props: gen.props, torches: gen.torches, wallHangings: gen.wallHangings, looks: gen.looks, townTiles: gen.townTiles || null, buildings: gen.buildings || [], environmentTrapSeed: acceptedSeed, environmentVariant: gen.variant?.id || biome.id });
    if (phobosExpeditionState) {
      world.phobosExpedition = phobosExpeditionState;
      world.phobosRewardMultipliers = PHOBOS_EXPEDITION.rewardMultipliers;
      world.lootMul = PHOBOS_EXPEDITION.rewardMultipliers.equipment;
      world.goldMul = PHOBOS_EXPEDITION.rewardMultipliers.gold;
      world.gemDropMul = PHOBOS_EXPEDITION.rewardMultipliers.gems;
    }
    world.contactTravel = !!contactTravel;
    world.contactBossDepth = contactTravel ? Number(G.contactBossDepth) || null : null;
    if (contactTravel) world.contactTravelSnapshot = contactTravelSnapshot || G.contactTravelSnapshot || this.captureContactTravelState(c);
    world.startPos = gen.start;
    world.impAreaKey = `${biome.id}:${depth}${mix?.id ? `:${mix.id}` : ''}`;
    // Chest appearance uses the same generated environment context as the level.
    // This metadata is visual-only; chest type and loot rolls remain independent.
    world.chestEnvironmentVariant = gen.variant?.id || '';
    world.chestSeed = acceptedSeed;
    world.dungeonAffixes = phobosExpeditionState ? normalizeDungeonAffixIds(phobosExpeditionState.dungeonAffixes) : depth <= FINAL_DEPTH ? [] : normalizeDungeonAffixIds(c.nextAffixes ?? c.dungeonAffixes);
    if (phobosExpeditionState) world.greedAffixes = [...world.dungeonAffixes];
    applyDungeonAffixWorldEffects(world);
    delete c.nextAffixes;
    for (const monster of world.creatures) for (const id of world.dungeonAffixes) applyDungeonAffix(monster, id);
    if (gen.layoutId) { world.layoutId = gen.layoutId; world.layoutName = gen.layoutName; }
    world.rooms = gen.rooms || [];
    const chestRng = new RNG((seed ^ 0x7a3ea51d) >>> 0);
    world.chests = gen.chests.map((ch, index) => {
      // Keep the guaranteed first-dungeon cache safe and recognizable for new characters.
      const rolled = rollTreasureChest(chestRng);
      if (isStarterDepth && index === gen.chests.length - 1) {
        rolled.chestType = 'standard'; rolled.tint = null;
        rolled.label = `${rolled.label.split(' ')[0]} Starter Chest`;
      }
      const chestId = `${index}:${Math.round(ch.x*100)}:${Math.round(ch.y*100)}`;
      return {
        ...ch, ...rolled, opened: !!(phobosExpeditionState?.openedChestIds || []).includes(chestId), endgameChestId:chestId,
        ...(phobosExpeditionState ? { phobosExpeditionChestId: chestId } : {}), reach: 1.3,
        use() {
          if (this.opened || world.endgameRun?.openedChestIds?.includes(chestId) || (world.phobosExpedition && world.phobosExpedition.openedChestIds.includes(chestId))) return;
          this.opened = true;
          const recordPhobosOpened = () => {
            if (!world.phobosExpedition || world.phobosExpedition.openedChestIds.includes(chestId)) return;
            world.phobosExpedition.openedChestIds.push(chestId);
            addPhobosExpeditionStat(world.phobosExpedition, 'treasureChestsOpened');
            recordLegacyEvent('phobosExpeditionProgress', { stat: 'chests' });
          };
          const recordOpened = () => {
            if (!world.endgameRun || world.endgameRun.openedChestIds.includes(chestId)) return;
            world.endgameRun.openedChestIds.push(chestId);
            recordEndgameEvent(world, 'treasure', { available:false });
          };
          sfx('chest');
          if (this.chestType === 'mimic') {
            const arch = pickMonsterArchetype(world);
            const mimic = arch && makeMonster(world, arch, biome, depthLevel(depth), 'champion', this.x, this.y, 0,
              { art: 'chest_mimic', swap: null, chestEncounter: true });
            const spawn = mimic && findMimicSpawn(world.map, mimic, world.creatures, this.x, this.y);
            if (mimic && spawn) {
              recordLegacyEvent('mimicReveal');
              const rewardChest = this;
              const chestIndex = world.chests.indexOf(rewardChest);
              if (chestIndex !== -1) world.chests.splice(chestIndex, 1);
              mimic.x = spawn.x; mimic.y = spawn.y;
              mimic.name = 'Mimic';
              mimic.chestMimic = true;
              mimic.awake = true;
              mimic.targetable = true;
              mimic.aura = '#b84c2f';
              mimic.onDeath = () => {
                sfx('gold');
                recordOpened();
                recordPhobosOpened();
                dropChest(world, rewardChest, depth);
                sparkle(mimic.x, mimic.y, 20, '#ffd060', 24, 0.6);
                G.game?.autosave?.();
              };
              world.add(mimic);
              addEffect(new Ring(spawn.x, spawn.y, 0.18, 1.15, 0.42, '#c84b32', 3, { z: 3 }));
              sparkle(spawn.x, spawn.y, 22, '#d98c48', 12, 0.45);
              floatText(spawn.x, spawn.y, 48, 'MIMIC!', '#ffd060', 12);
              sfx('boss');
              return;
            }
            // If this area has no usable archetype or safe spawn position, preserve
            // the chest reward rather than trapping the hero or creating an invalid enemy.
          }
          recordOpened();
          recordPhobosOpened();
          if (this.chestType === 'explosive') {
            floatText(this.x, this.y, 34, 'TRAP!', '#ff7040', 11);
            const source = world.creatures.find((creature) => creature.team === 'enemy') || {
              team: 'enemy', world, level: depthLevel(depth), dmg: 0, rank: 'normal',
            };
            world.addHazard(new Delayed({
              world, src: source, team: 'enemy', x: this.x, y: this.y, r: 1.45,
              delay: 1.15, dmg: [G.player.maxHp * 0.08, G.player.maxHp * 0.12],
              el: 'fire', fx: 'explosion', o: { falloff: true },
            }));
          }
          sfx('gold');
          dropChest(world, this, depth);
          sparkle(this.x, this.y, 20, this.tint || '#ffd060', 20, 0.5);
          if (world.endgameRun || world.phobosExpedition) G.game?.autosave?.();
        },
      };
    });
    const [sx, sy] = gen.start;
    let tp = gen.townPortal || [sx + 1.6, sy - 0.6];
    if (!gen.map.walkable(tp[0], tp[1])) tp = gen.map.randomNear(sx, sy, 2);
    const unboundFloor = G.unboundExplorationFloor;
    G.unboundExplorationFloor = null;
    const isUnboundCheckpoint = unboundFloor ? isUnboundCheckpointFloor(unboundFloor) : false;
    const exit = {
      x: gen.exit[0], y: gen.exit[1], type: 'exit',
      active: false,
      color: '#5a5a60',
      reach: 1.6,
      label: 'Sealed Exit',
      skygate: sky,
      seagate: sea,
      use: () => this.useExit(world, exit),
    };
    if (unboundFloor && !isUnboundCheckpoint) {
      world.portals = [exit];
    } else {
      world.portals = [
        { x: tp[0], y: tp[1], type: 'town', active: true, color: '#3a8aff', reach: 1.6, label: 'Town Portal', use: () => this.useTownPortal() },
        exit,
      ];
    }
    if (unboundFloor) {
      world.unboundExploration = { floor: unboundFloor, active: true };
    }
    // monsters
    const lvl = depthLevel(depth);
    world.unbound = biome.id === 'throne' && !!G.unboundNext; G.unboundNext = false; // Velscour Unbound (game/unbound.js)
    world.practice = biome.id === 'throne' && practiceFinalBoss && !world.unbound; // Explicit practice calls stay non-progression even at campaign Depth 100.
    const heresies = heresyBegin(world, c, phobosExpeditionState ? { idsOverride: phobosExpeditionState.heresyIds } : {});
    const destination = resolveDepthDestination(depth, c, biome.id);
    const greedPopulationEligible = depth > FINAL_DEPTH && endgameUnlocked(c) && destination.kind !== 'breach' && destination.id !== 'throne';
    const generatedSpawns = greedPopulationEligible ? greedPacks(gen.spawns, phobosExpeditionState?.greedLevel ?? greedOf(c)) : gen.spawns;
    const scheduledSpawns = heresySpawns(generatedSpawns, heresies);
    for (const s of scheduledSpawns) if (s.heresyRare) {
      const at = findReachableInteractableSpot(gen.map, gen.start, s.x + 2.2, s.y - 2.2, 4.5, 0.42, 0.42);
      if (at) { s.x = at[0]; s.y = at[1]; } else s.heresySkip = true;
    }
    const enemyInitStarted = profileStart();
    for (const s of scheduledSpawns) {
      if (s.heresySkip) continue;
      if (phobosExpeditionState?.defeatedIds?.includes(s.id)) continue;
      if (s.rank === 'raid') {
        const superbossId = superbossForDepth(depth);
        const tpl = s.castleVelscourBoss ? gen.castleRaidTemplate : superbossId ? RAID_BOSSES.find((b) => b.id === superbossId) : undefined;
        const m = makeRaidBoss(world, gen.raid, depth, lvl + 3, { tpl });
        if (s.name && !s.castleVelscourBoss) m.name = s.name;
        if (phobosExpeditionState && s.id) m.phobosExpeditionId = s.id;
        world.add(m);
        world.boss = m;
        world.raid = m.raid;
        continue;
      }
      if (s.rank === 'boss') {
        const m = makeMonster(world, s.arch, biome, lvl + 2, 'boss', s.x, s.y, 0, s.look);
        if (s.name) m.name = s.name;
        if (phobosExpeditionState && s.id) m.phobosExpeditionId = s.id;
        if (phobosExpeditionState && s.phobosDistrict && s.id) {
          m.phobosBossGroupId = s.phobosDistrict;
          (phobosExpeditionState.bossGroupMembers[s.phobosDistrict] ||= []).push(s.id);
        }
        if (s.phobosWardLord) applyBossMechanics(m, ART_BY_ID[s.look?.art] || null, 'ward');
        else if (s.castleVelscourBoss) applyBossMechanics(m, ART_BY_ID[s.look?.art] || null, 'lord');
        world.add(m);
        world.boss = m;
        if (m.isVelscour) setupVelscour(world, m, gen); // his five-phase last stand (game/velscour.js)
        continue;
      }
      const n = s.n;
      const variant = Math.random() < Math.min(0.5, 0.2 + depth * 0.005) ? 1 : 0;
      const trait = rollTrait(world, depth) || (s.trait ? rollTrait(world, depth, true) : null);
      const packMembers = [];
      for (let i = 0; i < n; i++) {
        const entityId = phobosExpeditionState && s.id ? `${s.id}:${i}` : null;
        if (entityId && phobosExpeditionState.defeatedIds.includes(entityId)) continue;
        const [x, y] = i === 0 ? [s.x, s.y] : gen.map.randomNear(s.x, s.y, 1.6);
        const rank = s.rank === 'unique' ? (i === 0 ? 'unique' : 'normal') : s.rank;
        const m = makeMonster(world, s.arch, biome, lvl + (rank === 'normal' ? 0 : 1), rank, x, y, variant, s.look);
        if (s.castleObjective) { m.castleObjective = s.castleObjective; m.objectiveTarget = true; }
        if (s.castleGateGuardianId) m.castleGateGuardianId = s.castleGateGuardianId;
        if (s.name && i === 0) m.name = s.name;
        if (entityId) m.phobosExpeditionId = entityId;
        if (s.rank === 'unique' && i > 0) { m.affixes = []; m.name = m.name + ' Minion'; }
        // A rolled pack trait belongs to its lead member; it should not duplicate across the whole group.
        if (trait && i === 0) applyTrait(m, trait);
        if (s.champ && i === 0 && m.rank === 'normal') makeElite(m, 'champion', depth, world);
        world.add(m); packMembers.push(m);
      }
      assignPackLeader(world, packMembers, biome, depth, s);
    }
    if (enemyInitStarted) profileExternalTiming('dungeon.enemyInitialization', enemyInitStarted, { biome: biome.id, depth, requestedSpawns: scheduledSpawns.length, initializedCreatures: world.creatures.length });
    // Apply rank modifiers before the first simulation tick, including raid bosses,
    // generated elites and the ordinary packs. heresyTick remains the fallback for
    // later event spawns.
    for (const m of world.creatures) heresyMonster(m, heresies);
    world.roster = [...new Set(gen.spawns.filter((s) => s.arch && !['raid', 'boss'].includes(s.rank)).map((s) => s.arch))];
    if (shouldSpawnTwinGuardian(world)) {
      const arch = pick(world.roster) || world.boss.arch;
      const [gx, gy] = world.map.randomNear(world.boss.x, world.boss.y, 3.5);
      const twin = makeMonster(world, arch, biome, lvl + 2, 'boss', gx, gy);
      if (twin) {
        twin.dungeonAffixTwin = true;
        world.add(twin);
        floatText(twin.x, twin.y, 72, 'TWIN GUARDIAN', '#ffb060', 11);
      }
    }
    if (!sky && !sea && biome.id !== 'throne' && !phobosExpeditionState) setupHappenings(world, gen.start, gen); // expedition uses only its authored city encounters
    else {
      setupWorldObjects(world, gen.start, { special: true });
      setupDungeonEvent(world, gen.eventRoom, { start: gen.start });
    }
    if (!phobosExpeditionState) setupCommissions(world, gen.start); // this depth's Town Commission objectives (game/commissions.js)
    greedWorld(world, c, phobosExpeditionState?.greedLevel ?? greedOf(c));
    heresyWorld(world, c);
    if (tickBlessing(c, depth)) G.player?.recompute?.();
    world.onBossAwake = (m) => {
      UI.centerMsg(m.name, m.isVelscour ? 'The Demon Lord rises' : m.raid ? `${m.title}${m.raid.mods.length ? ' · ' + m.raid.modText() : ''}` : 'Guardian of the Exit', 3);
      sfx('boss');
    };
    world.onEndgameBossAwake = (m) => {
      if (world.endgameBossAwakeningNotified) return;
      world.endgameBossAwakeningNotified = true;
      UI.centerMsg(m.name || 'Dungeon Guardian', 'The required dungeon boss has awakened.', 3);
      sfx('boss');
    };
    world.onEndgameBossActivated = (m) => {
      if (!m.static || !G.player || G.player.dead) return;
      // Some authored guardians are intentionally stationary. Activate those
      // encounters at a clear, reachable tile several steps from the player;
      // keep their stationary combat behavior after that one-time relocation.
      const dx = m.x - G.player.x, dy = m.y - G.player.y, d = Math.hypot(dx, dy) || 1;
      const point = [G.player.x + dx / d * 6, G.player.y + dy / d * 6];
      const spot = findReachableInteractableSpot(world.map, [G.player.x, G.player.y], point[0], point[1], 4, 0.4, 0.42);
      if (spot) { m.x = spot[0]; m.y = spot[1]; m.nav = null; m.aggro = null; }
    };
    world.onBossKilled = (m) => {
      if (world.phobosExpedition) return;
      if (this.completeContactTravelEncounter(world, exit)) return;
      if (world.endgameRun) {
        if (m.raid && m.raid.court) return;
        const counted = recordEndgameBossDeath(world, m);
        if (!counted) return;
        const requiredBossesAlive = world.creatures.some((enemy) => world.endgameRun.bossIds.includes(endgameBossRuntimeId(enemy)) && !enemy.dead);
        if (requiredBossesAlive) { this.snapshotEndgameRun(G.char); this.autosave(); return; }
        this.awardHeresyBounty(world, m);
        world.overworldScenario?.bossDefeated?.(m);
        this.checkEndgameCompletion(world);
        return;
      }
      if (world.practice) {
        // The skull's Velscour encounter is a sandboxed practice fight. Open
        // its exit without recording a campaign clear, rewards, or unlocks.
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit - practice encounter complete';
        UI.centerMsg('PRACTICE COMPLETE', 'No campaign progression or rewards were recorded.', 3.5);
        addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
        sfx('gate'); UI.refresh();
        return;
      }
      if (biome.overworld && !forest && !castle && !forsakenWilds) return;
      if (world.dungeonAffixes.includes('twin_guardians') && world.creatures.some((enemy) => enemy.team === 'enemy' && enemy.rank === 'boss' && !enemy.dead)) return;
      if (m.raid && m.raid.court) return; // one of Velscour Unbound's court: not the fight's end
      this.awardHeresyBounty(world, m);
      // Region runs (including Phobos and Castle Velscour) own their
      // progression callback. Invoke it for any run that implements it.
      world.overworldScenario?.bossDefeated?.(m);
      const finaleExit = !world.unbound && !world.practice && actFinaleExit(depth);
      exit.active = true; exit.color = '#40a0ff';
      exit.label = world.unbound ? 'Exit - to town' : finaleExit ? `Exit - to ${finaleExit.townName}` : 'Exit - continue';
      if (world.unbound) { // the rematch: no depth cleared, no victory screen; its hoard is Velscour's (game/velscour.js)
        c.unbound.wins = (c.unbound.wins || 0) + 1;
        UI.centerMsg('VELSCOUR UNBOUND HAS FALLEN', `${c.unbound.wins} time${c.unbound.wins > 1 ? 's' : ''} · the exit is open`, 4);
        addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5)); sfx('gate'); UI.refresh(); this.autosave();
        return;
      }
      const first = !c.cleared[depth];
      if (m.isVelscour && !world.practice && !c.townVictoryFireworksDone && !c.townVictoryFireworksPending) {
        c.townVictoryFireworksPending = true;
      }
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) {
        this.awardFloorClear(depth);
        recordDepth(world, depth);
        if(depth<=100){recordLegacyEvent('campaignDepthClear',{depth,classId:c.classId,characterCampaignComplete:Array.from({length:100},(_,i)=>!!c.cleared[i+1]).every(Boolean)});recordLegacyEnvironmentCompletion(biome.id);}
      }
      const rewardText = first && depth > FINAL_DEPTH ? '+1 Infernal Mark · the exit is open' : 'The exit is open';
      UI.centerMsg(m.raid ? `${m.name} DEFEATED` : 'GUARDIAN SLAIN', rewardText, 3.5);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate');
      UI.refresh();
      if (finaleExit && (depth < FINAL_DEPTH || m.isVelscour)) {
        // Progression is recorded now so a save/reload cannot respawn the finale,
        // while the active level stays loaded until the player uses its exit.
        recordActFinaleProgress(c, depth);
        if (first) {
          recordLegacyEvent('campaignBoss',{depth,classId:c.classId,healthRatio:G.player?.maxHp>0?G.player.hp/G.player.maxHp:1});
          recordLegacyEvent('campaignAct',{act:Math.floor(depth/25),classId:c.classId});
          recordLegacyEvent('environmentComplete',{environmentId:biome.id,phobosVariant:/phobos/i.test(biome.id||'')?biome.id:null,castleFloor:world.biome?.castleFloorSelection??world.castleRun?.floor,castleKeepVariant:world.biome?.castleKeepVariantId||world.environmentVariant});
          const activeAffixes=(world.dungeonAffixes||[]).map((affix)=>typeof affix==='string'?affix:affix?.id).filter(Boolean);
          const activeHeresies=world.heresy?.ids || heresiesOf(c) || [];
          if (activeAffixes.length || activeHeresies.length) recordLegacyEvent('affixClear',{affixes:activeAffixes,heresies:activeHeresies,eventId:`campaign-finale:${depth}:${biome.id}`});
        }
        c.nextBiome = drawBiome(c, c.depth);
        c.dungeonAffixes = []; c.nextAffixes = [];
        if (depth === 25) UI.log('<b style="color:#ffd860">Act II is now available.</b> The exit leads to Sunscorch Oasis.', '#ffd860');
        else if (depth === 50) UI.log('<b style="color:#c0d0ff">Act III is now available.</b> The exit leads to Bellmourn.', '#d0dcff');
        else if (depth === 75) UI.log("<b style=\"color:#c8f060\">Act IV is now available.</b> The exit leads to Tessariel's Keep.", '#c8f060');
      }
      if (m.isVelscour && !world.practice && depth === FINAL_DEPTH) {
        // Defeating Velscour is the sole campaign clear and opens all existing endgame activities.
        if (unlockEndgame()) UI.log('<b style="color:#20e0ff">Infinite Endgame opens for this hero.</b> The Altar of Heresy is now available account-wide.', '#a0f0ff');
      }
      this.autosave();
    };
    if (phobosExpeditionState) {
      const previousKill = world.onKill;
      world.onKill = (enemy) => {
        if (phobosExpeditionState.status === 'grace') return;
        previousKill?.(enemy);
        if (enemy?.phobosExpeditionId && !phobosExpeditionState.defeatedIds.includes(enemy.phobosExpeditionId)) phobosExpeditionState.defeatedIds.push(enemy.phobosExpeditionId);
        if (enemy?.phobosBossGroupId && enemy.phobosExpeditionId && !phobosExpeditionState.completedBossGroupIds.includes(enemy.phobosBossGroupId)) {
          const members = phobosExpeditionState.bossGroupMembers[enemy.phobosBossGroupId] || [];
          if (members.length && members.every((id) => phobosExpeditionState.defeatedIds.includes(id))) {
            phobosExpeditionState.completedBossGroupIds.push(enemy.phobosBossGroupId);
            const currentTier = endgameCompletionChestMaxEquipmentTier(phobosExpeditionState.depth, G.char?.level);
            if (currentTier >= 0 && Math.random() < endgameCurrentTierChance(phobosExpeditionState.depth, currentTier)) {
              const item = rollGroundItem(depthLevel(phobosExpeditionState.depth) + 2, { world, equipmentTier:currentTier,
                maxEquipmentTier:currentTier, skipEndgameTierRebalance:true, mf:G.player?.st?.magicFind || 0 });
              if (item) world.addLoot(new GroundItem(enemy.x, enemy.y, 'item', { item, phobosBossTierReward:true }));
            }
          }
        }
        addPhobosExpeditionStat(phobosExpeditionState, 'enemiesDefeated');
        recordLegacyEvent('phobosExpeditionProgress', { stat: 'enemies' });
        if (enemy?.treasureImp) { addPhobosExpeditionStat(phobosExpeditionState, 'treasureImpsDefeated'); recordLegacyEvent('phobosExpeditionProgress', { stat: 'imps' }); }
        if (enemy?.gilded) { addPhobosExpeditionStat(phobosExpeditionState, 'gildedCreaturesDefeated'); recordLegacyEvent('phobosExpeditionProgress', { stat: 'gilded' }); }
        if ((world.creatures || []).every((creature) => creature.team !== 'enemy' || creature.dead)) {
          phobosExpeditionState.completed = true;
          const portal = world.portals?.find((entry) => entry.type === 'exit');
          if (portal) { portal.active = true; portal.color = '#b995d5'; portal.label = 'Conclude Phobos Expedition'; }
          UI.centerMsg('THE CITY IS SILENT', 'The expedition exit is open.', 4);
          UI.refresh(); this.autosave();
        }
      };
    }
    if (sky) {   // the Sky Battle (game/skybattle.js): one of eight weathers or thirty stories, never the last one twice
      world.overworldScenario = createSkyBattle(world, gen, biome, depth, { variant: c.skyVariant, last: c.lastSkyVariant, seen: c.skySeen || {} }, () => {
        if (this.completeContactTravelEncounter(world, exit)) return;
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
        const first = !c.cleared[depth];
        c.cleared[depth] = true;
        c.deepest = Math.max(c.deepest || 0, depth);
        this.brokeThrough(depth);
        if (first) this.awardFloorClear(depth);
        sfx('gate'); UI.refresh(); this.autosave();
      });
      c.lastSkyVariant = world.sky.v.id; delete c.skyVariant;
    } else if (sea) {   // the Pirate Seas (game/seabattle.js): a battle the hero hasn't won, never the last one twice
      createSeaBattle(world, gen, biome, depth, { variant: G.seaNext || c.seaVariant, last: c.lastSeaVariant, seen: c.seaSeen || {} }, () => {
        if (this.completeContactTravelEncounter(world, exit)) return;
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
        const first = !c.cleared[depth];
        c.cleared[depth] = true;
        c.deepest = Math.max(c.deepest || 0, depth);
        this.brokeThrough(depth);
        const bell = world.seaRun.bell ? ` Brother Tolland has rung <b style="color:#ffe0a0">${world.seaRun.bell} bell${world.seaRun.bell > 1 ? 's' : ''}</b> on the Shattered Coast.` : '';
        if (first) this.awardFloorClear(depth);
        else if (bell) UI.log(`The Dawnwake is held.${bell}`, '#ffd860');
        sfx('gate'); UI.refresh(); this.autosave();
      });
      c.lastSeaVariant = world.seaRun.variant.id; delete c.seaVariant; G.seaNext = undefined;
    } else if (reg) {   // a new region (game/regions.js)
      world.overworldScenario = reg.createRun(world, gen, biome, depth, () => {
        if (this.completeContactTravelEncounter(world, exit)) return;
        exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
        const first = !c.cleared[depth];
        c.cleared[depth] = true;
        c.deepest = Math.max(c.deepest || 0, depth);
        this.brokeThrough(depth);
        if (first) this.awardFloorClear(depth);
        addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
        sfx('gate'); UI.refresh(); this.autosave();
      }) || world.overworldScenario;
    } else if (gen.dunes) createDuneRun(world, gen, biome, () => {
      if (this.completeContactTravelEncounter(world, exit)) return;
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.id === 'sea_of_sand') world.overworldScenario = createSeaOfSandScenario(world, gen, biome, () => {
      if (this.completeContactTravelEncounter(world, exit)) return;
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (forest) world.overworldScenario = createDarkForestRun(world, gen, biome);
    else if (castle) world.overworldScenario = createCastleRun(world, gen, biome);
    else if (biome.tower) createTowerRun(world, gen, biome, () => {
      if (this.completeContactTravelEncounter(world, exit)) return;
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.cave) createCaveRun(world, gen, biome, () => {
      if (this.completeContactTravelEncounter(world, exit)) return;
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    else if (biome.overworld && !forsakenWilds) world.overworldScenario = createOverworldScenario(world, gen, biome, () => {
      if (this.completeContactTravelEncounter(world, exit)) return;
      exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit — continue';
      const first = !c.cleared[depth];
      c.cleared[depth] = true;
      c.deepest = Math.max(c.deepest || 0, depth);
      this.brokeThrough(depth);
      if (first) this.awardFloorClear(depth);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#40a0ff', 5));
      sfx('gate'); UI.refresh(); this.autosave();
    });
    let arrival = gen.start;
    if (phobosExpeditionState?.resumed && Array.isArray(phobosExpeditionState.playerPosition)) {
      const [px, py] = phobosExpeditionState.playerPosition;
      const reachable = gen.map.movementReachable?.(gen.start, 0.24);
      if (Number.isFinite(px) && Number.isFinite(py) && gen.map.circleFree?.(px, py, 0.24) && gen.map.movementCanReach?.(gen.start, [px, py], 0.24, reachable)) arrival = [px, py];
    }
    this.setWorld(world, arrival, old);
    if (phobosExpeditionState) {
      world.time = Math.max(0, Number(phobosExpeditionState.worldTime) || 0);
      const savedEnemies = new Map((phobosExpeditionState.enemySnapshot || []).map((enemy) => [enemy.id, enemy]));
      for (const enemy of world.creatures) {
        const saved = savedEnemies.get(enemy.phobosExpeditionId);
        if (!saved) continue;
        if (saved.dead || phobosExpeditionState.defeatedIds.includes(saved.id)) { enemy.hp = 0; enemy.dead = true; continue; }
        enemy.x = saved.x; enemy.y = saved.y; enemy.hp = Math.max(1, Math.min(enemy.maxHp, Number(saved.hp) || enemy.maxHp)); enemy.awake = !!saved.awake;
      }
      world.happen ||= { t: 0, imps: [] };
      for (const saved of phobosExpeditionState.treasureImpSnapshot || []) {
        const variant = IMP_BY_ID[saved.variant];
        if (!variant || !gen.map.circleFree(saved.x, saved.y, 0.35)) continue;
        const imp = createTreasureImp(world, [saved.x, saved.y], variant);
        imp.phobosExpeditionId = saved.id;
        for (const key of ['hp', 'maxHp', 'impGoldReserve', 'impGoldOriginalReserve', 'impGoldModifier', 'impLeft', 'impTrailTimer', 'impTrailGemDrops', 'impPatternTimer', 'impPatternSign']) {
          if (Number.isFinite(Number(saved[key]))) imp[key] = Number(saved[key]);
        }
        for (const key of ['impGoldForfeited', 'impDiscovered', 'impEscapeWarned']) if (typeof saved[key] === 'boolean') imp[key] = saved[key];
        if (typeof saved.impMovementPattern === 'string') imp.impMovementPattern = saved.impMovementPattern;
      }
      for (const loot of [...world.loot]) world.removeLoot(loot);
      for (const loot of phobosExpeditionState.lootSnapshot || []) {
        if (!loot || !Number.isFinite(loot.x) || !Number.isFinite(loot.y) || !['item','gold','gem','potion','sigil','key'].includes(loot.kind)) continue;
        world.addLoot(new GroundItem(loot.x, loot.y, loot.kind, { item: loot.item, amount: loot.amount, z: loot.z, vx: loot.vx, vy: loot.vy, vz: loot.vz, t: loot.t, dropped: !!loot.dropped, fades: loot.fades, _phobosExpeditionRestored:true }));
      }
      if (Array.isArray(world.map.seen)) for (const index of phobosExpeditionState.seenTiles || []) if (index < world.map.seen.length) world.map.seen[index] = 1;
    }
    world.heresyRewardChest = (enemy, pool) => this.awardHeresyEnemyChest(world, enemy, pool);
    if (!phobosExpeditionState) spawnHeresyEncounters(world, (at) => {
      const portal = { x: at[0], y: at[1], type: 'heresy-sanctum', active: true, color: '#a82b40', reach: 1.7,
        label: 'Forbidden Sanctum', use: () => this.useHeresySanctum(world, portal) };
      world.portals.push(portal); return portal;
    });
    if (!phobosExpeditionState) spawnGuaranteedImp(world);
    // Beta-labelled environments that are in the shared Infinite Endgame pool
    // are selectable content, not an exemption from timed-run objectives.
    const endgameEligible = !world.contactTravel && !world.phobosExpedition && depth > FINAL_DEPTH && endgameUnlocked(c) && !world.unbound && !world.unboundExploration && !world.breach && !world.practice;
    if (endgameEligible && !world.boss && !world.creatures.some((m) => m.team === 'enemy' && (m.rank === 'boss' || m.rank === 'raid') && !m.dead)) {
      const bossArch = pick(world.roster) || pickMonsterArchetype(world) || 'demon';
      const requested = Array.isArray(gen.boss) ? gen.boss : gen.exit;
      const bossPos = requested && world.map.walkable(requested[0], requested[1]) ? requested : world.map.randomNear(gen.start[0], gen.start[1], Math.max(4, Math.min(world.map.w,world.map.h)/3));
      const guardian = makeMonster(world, bossArch, biome, lvl + 2, 'boss', bossPos[0], bossPos[1]);
      guardian.name = `${biome.name} Guardian`;
      guardian.endgameRequiredBoss = true;
      heresyMonster(guardian, heresies);
      world.add(guardian); world.boss = guardian;
      G.ui?.event?.({ category: 'dungeon.objective', text: `${guardian.name} guards the Infinite Endgame exit.`, meta: { data: { depth, environment: biome.id } } });
    }
    if (endgameEligible) {
      const restored = resumeCandidate?.state?.version === 1 && resumeCandidate.state.biome === biome.id &&
        Number(resumeCandidate.state.layoutSeed) === Number(acceptedSeed) ? resumeCandidate.state : null;
      world.endgameRun = createEndgameRun(world, { character: c, restored });
      recordLegacyEvent('endgameEnter',{depth,classId:c.classId});
      if (freshEndgameRetry) delete c.endgameFreshRetry;
      world.endgameRun.layoutSeed = acceptedSeed;
      world.endgameRun.openedChestIds ||= [];
      world.endgameRun.stats.treasureAvailable = Math.max(Number(world.endgameRun.stats.treasureAvailable)||0, gen.chests?.length||0);
      for (const chest of world.chests || []) if (world.endgameRun.openedChestIds.includes(chest.endgameChestId)) chest.opened = true;
      // Deterministic generation recreates its initial drops on reload. Replace
      // those drops with the captured live set so neither ordinary nor timed
      // completion loot duplicates while the player is collecting after a clear.
      restoreEndgameLootSnapshot(world, (saved) => new GroundItem(saved.x, saved.y, saved.kind, { item:saved.item, amount:saved.amount, z:saved.z,
        vx:saved.vx, vy:saved.vy, vz:saved.vz, fades:saved.fades, dropped:!!saved.dropped,
        endgameCompletionReward:!!saved.completionReward, riftCompletionReward:!!saved.riftCompletionReward, endgameCompletionChestItem:!!saved.completionChestItem,
        endgameCompletionChestGold:!!saved.completionChestGold, completionChestId:saved.completionChestId || null,
        suppressAutoPickup:!!saved.suppressAutoPickup, endgameDungeonMagnet:!!saved.completionMagnet,
        _endgameMagnetRunId:saved.completionMagnetRunId || null, _endgameMagnetDeposited:!!saved.completionMagnetDeposited,
        _endgameMagnetAttracted:!!saved.completionMagnetAttracted, _endgameMagnetPickupFailed:!!saved.completionMagnetPickupFailed,
        _endgameMagnetCollected:!!saved.completionMagnetCollected }));
      world.endgameRun.expired ||= world.endgameRun.elapsedMs >= world.endgameRun.limitMs;
      if (world.endgameRun.complete && c.endgameRunClaims?.[world.endgameRun.id]) {
        world.endgameCompletionApplied = true;
        world.endgameCompletionResult = world.endgameRun.result;
        finalizeEndgameWorld(world);
        const exit = world.portals?.find((portal) => portal.type === 'exit');
        if (exit) { this.placeEndgameExitAtBossDeath(world, world.endgameRun); exit.active = true; exit.color = '#40a0ff'; exit.label = 'Exit - return when ready'; }
        ensureEndgameCompletionChest(world);
      }
      this.snapshotEndgameRun(c);
    } else if (!world.contactTravel && c.activeEndgameRun && (c.activeEndgameRun.depth !== depth || c.activeEndgameRun.biome !== biome.id)) {
      c.activeEndgameRun = null;
    }
    announceDungeonAffixes(world);
    if (biome.id === 'castle') { world.ambientFx = gen.variant?.look?.ambient || null; c.lastCastle = gen.variant?.id; }
    if (biome.overworld && !sky && !sea && !biome.cave && !gen.dunes && (!reg || reg.wilds)) {
      // townsfolk on the road: reachable landmarks to walk between (game/wanderers.js)
      const spots = [], map = gen.map;
      for (let i = 0; i < 60 && spots.length < 9 && !castle; i++) {
        const x = 3 + Math.random() * (map.w - 6), y = 3 + Math.random() * (map.h - 6);
        if (map.walkable(x, y) && map.findPath(gen.start[0], gen.start[1], x, y, 9000)) spots.push([x, y]);
      }
      const savedKeepsake = c.wandererBounties?.[`${biome.id}:${depth}`]?.kind === 'relic' && c.wandererBounties[`${biome.id}:${depth}`].state === 'active';
      if ((spots.length >= 2 || savedKeepsake) && !biome.beta && !biome.tower && !castle) {
        addWanderers(world, spots.length ? spots : [gen.start], forest ? 4 : 5);
      }
      const look = gen.variant?.look || {};   // a castle variant has its own odds of rain and of night
      world.raining = biome.id !== 'sea_of_sand' && !biome.tower && Math.random() < (look.rain ?? 0.3); // a wet day in the Wilds or on the walls
      if (!biome.tower && Math.random() < (look.night ?? 0.25)) { world.darkK = biome.id === 'sea_of_sand' ? 0.45 : 0.6; world.night = true; } // nightfall: torches, spells and portals glow
    }
    if (!biome.beta) recordBiomeVisit(c, biome, depth); // a beta biome leaves the overworld guarantee alone
    c.lastBiome = biome.id;
    const uFloor = world.unboundExploration?.floor;
    HUD.setArea(
      world.unbound ? 'Velscour Unbound' :
      uFloor ? `Unbound Floor ${uFloor}` :
      `Depth ${depth}${depth > FINAL_DEPTH ? ' — Endless Torment' : ''}`,
      (biome.overworld ? `${biome.id === 'scorpion_king_pyramid' ? biome.name : gen.variant ? gen.variant.name : biome.name}${world.overworldScenario?.title ? ` · ${world.overworldScenario.title}` : ''}` : gen.raid ? `${biome.name} · Boss Room` : biome.name) + (worldRank(world) ? ` · Heresy ${worldRank(world)}` : ''),
      world.dungeonAffixes || []
    );
    const musicKind = locationMusicKind(world);
    playMusic(musicKind, musicKind === 'wilds' ? { delay: 4 + Math.random() * 20 } : {});
    setAmbience(sky ? world.sky.v.amb : sea ? world.seaRun.variant.amb : reg?.amb || biome.id);
    const kin = tileset.mixed && BIOME_BY_ID[tileset.mixed];
    if (uFloor) {
      UI.centerMsg(`UNBOUND FLOOR ${uFloor}`, isUnboundCheckpointFloor(uFloor) ? 'CHECKPOINT MILESTONE' : `Direct Descent · Hardmode Depth ${depth}`, 2.6);
    } else if (!sky && !sea) {
      UI.centerMsg((biome.id === 'scorpion_king_pyramid' ? biome.name : gen.variant ? gen.variant.name : biome.name).toUpperCase(), `Depth ${depth}${kin ? ` · bleeding into the ${kin.name}` : ''}`, 2.4);
    }
    if (world.night) UI.log(world.raining ? 'Night has fallen, and the rain with it.' : 'Night has fallen over the land.', '#a0b0d0');
    if (reg) { const t = reg.intro && reg.intro(world, gen); if (t) UI.log(t, '#ffe2a0'); }
    else if (gen.dunes && biome.id === 'scorpion_king_pyramid') UI.log(`${gen.variant.name}: Descend through the pyramid's sealed halls and defeat its guardians to reach the burial chamber.`, '#ffe2a0');
    else if (gen.dunes) UI.log(`${gen.variant.name}: Cross the dunes and win all ${gen.dunes.camps.length} obelisk trials, then defeat the guardian at the plaza to open the exit.`, '#ffe2a0');
    else if (biome.id === 'sea_of_sand') UI.log(`Secure ${gen.scenarioCount} marked scenario area${gen.scenarioCount===1?'':'s'} to open the exit. Rewards improve with each clear.`, '#ffe2a0');
    else if (sky) UI.log(`${world.sky.v.name}: ${world.sky.v.story ? world.sky.v.blurb + ' Hold the deck.' : 'hold the deck against the Air Pirates\' boarding waves.'} ${world.sky.v.hazardText || ''}`, '#ffe2a0');
    else if (sea) UI.log(`${world.seaRun.variant.name}: ${world.seaRun.variant.blurb} Hold the Dawnwake's deck against the Black Tide's boarders.`, '#ffe2a0');
    else if (biome.tower) UI.log(`${gen.variant.name}: ${gen.variant.epithet}. Climb the spiral stair; enemies wait along the way, then face the rooftop encounter.`, '#ffe2a0');
    else if (biome.cave) UI.log(`${gen.variant.name}: ${gen.variant.epithet}. The passages lead down to a lake under a great waterfall; the way on is a long climb to its top.`, '#ffe2a0');
    else if (forest) UI.log('The Dark Forest closes in. Follow the main path to its guardian, or explore the optional full-size labyrinths north and south for deep treasure and a chance to find an altar or shrine.', '#c8f0a0');
    else if (castle) UI.log('The Castle walls and buildings form the route ahead. Find your way through them to the throne room, where the Castle Guardian waits; defeating it opens the exit.', '#e8d0a8');
    else if (biome.id === 'overworld') UI.log('The hamlet lies at the heart of the Forsaken Wilds. Defeat the Forsaken Guardian at its center to open the exit.', '#c8f0a0');
    else if (biome.overworld) {
      if (biome.id === 'castle' && gen.variant?.story?.intro) UI.log(gen.variant.story.intro, '#e8d0a8');
      UI.log('Activate the glowing shrine and complete its objective to open the exit.', '#ffe2a0');
    }
    else if (!c.tips.dungeon) { c.tips.dungeon = true; setTimeout(() => UI.log('Find the exit portal. It stays sealed until the depth\'s guardian is slain. The blue portal returns you to town.', '#ffe2a0'), 1500); }
    if (world.endgameRun?.complete && world.endgameCompletionApplied) UI.showEndgameCompletion?.(this.endgameCompletionData(world));
    this.autosave();
  },

  heresyRunKey(world) {
    return `${world.biome?.id || 'dungeon'}:${world.depth || 1}:${Number(world.environmentTrapSeed || world.chestSeed || 0) >>> 0}`;
  },

  awardHeresyBounty(world, boss) {
    const c = G.char, H = world?.heresy;
    if (!H || H.rank < 30 || !H.encounters?.bounty || world.unbound || world.unboundExploration || !(world.raid || boss?.isRaid || boss?.raid)) return false;
    const key = this.heresyRunKey(world);
    c.heresyRewards ||= { bountyClaims: {}, sanctumClaims: {}, retributionClaims: {}, throneComplete: false };
    c.heresyRewards.bountyClaims ||= {};
    if (c.heresyRewards.bountyClaims[key]) return false;
    const origin = world.startPos || [G.player.x, G.player.y];
    const at = findReachableInteractableSpot(world.map, origin, boss.x, boss.y, 8, 0.4, 0.42);
    if (!at) return false;
    c.heresyRewards.bountyClaims[key] = true;
    const chest = {
      x: at[0], y: at[1], type: 'chest', chestType: 'standard', rare: true, heretical: true,
      tint: '#9f233f', glow: '#ff6040', label: 'Heretical Treasure Chest', labelColor: '#ff9c78', labelTall: true,
      eventLabel: true, opened: false, reach: 1.35,
      use() {
        if (this.opened || G.world !== world) return;
        this.opened = true; sfx('chest'); sfx('roar', 0.35);
        dropChest(world, this, world.depth);
        addEffect(new Ring(this.x, this.y, 0.2, 2.8, 0.65, '#e3443b', 5));
        sparkle(this.x, this.y, 30, '#ff9a52', 24, 0.75);
        floatText(this.x, this.y, 42, "HERESY'S BOUNTY", '#ffbd74', 11);
        G.game?.autosave?.();
      },
    };
    world.chests.push(chest);
    G.ui?.log?.('<b style="color:#ff7050">Heresy’s Bounty</b>: a sealed cache has appeared beside the fallen Boss Room guardian.', '#ffb090');
    this.autosave();
    return true;
  },

  awardHeresyEnemyChest(world, enemy, pool) {
    const at = findReachableInteractableSpot(world.map, world.startPos || [G.player.x, G.player.y], enemy.x, enemy.y, 8, 0.4, 0.42);
    if (!at) return false;
    const chest = {
      x: at[0], y: at[1], type: 'chest', chestType: 'standard', rare: true, heretical: true, heresyPool: pool,
      tint: pool === 'retribution' ? '#b62d26' : '#8035a8', glow: pool === 'retribution' ? '#ff4828' : '#cb72ff',
      label: pool === 'retribution' ? 'Retribution Cache' : 'Heretical Champion Cache', labelColor: '#ffb478', labelTall: true,
      eventLabel: true, opened: false, reach: 1.35,
      use() {
        if (this.opened || G.world !== world) return;
        this.opened = true; sfx('chest'); dropChest(world, this, world.depth);
        addEffect(new Ring(this.x, this.y, 0.2, 2.7, 0.6, this.glow, 4));
        sparkle(this.x, this.y, 25, this.glow, 20, 0.7);
      },
    };
    world.chests.push(chest);
    G.ui?.log?.(pool === 'retribution' ? "<b style=\"color:#ff7650\">The Avenger's cache</b> has been left behind." : "<b style=\"color:#d098ff\">The champion's cache</b> has been left behind.", '#ffbe90');
    return true;
  },

  useHeresySanctum(origin, portal) {
    if (G.world !== origin || !portal?.active) return false;
    const effectiveDepth = heresyDifficultyDepth(G.char, MAX_DEPTH);
    if (!heresyChallengeMatches(portal.challengeWorld, G.char, effectiveDepth)) portal.challengeWorld = this.makeHeresyChallenge('sanctum', origin);
    if (!portal.challengeWorld) return false;
    const key = this.heresyRunKey(origin);
    const c = G.char;
    c.heresyRewards ||= { bountyClaims:{}, huntClaims:{}, sanctumClaims:{}, sanctumAttempts:{}, retributionClaims:{}, throneComplete:false };
    c.heresyRewards.sanctumAttempts ||= {};
    if (c.heresyRewards.sanctumAttempts[key]) return false;
    // This is written before enterHeresyChallenge's save boundary. If the tab
    // closes immediately after transition, regenerating this dungeon still
    // cannot restore a second entry portal for the same encounter.
    c.heresyRewards.sanctumAttempts[key] = true;
    const entered = this.enterHeresyChallenge(origin, portal.challengeWorld);
    if (!entered) { delete c.heresyRewards.sanctumAttempts[key]; return false; }
    consumeHeresySanctumPortal(origin, portal);
    this.autosave();
    return true;
  },

  enterHeresyThrone() {
    const c = G.char;
    if (G.world?.kind !== 'town' || heresyRank(heresiesOf(c)) < HERESY_MAX_RANK || !campaignVictoryRecorded() || !endgameUnlocked(c)) {
      UI.log(`The Throne of Damnation requires Heresy rank ${HERESY_MAX_RANK}, Velscour’s defeat, and unlocked endgame progression.`, '#ff9a80');
      sfx('error'); return false;
    }
    c.heresyRewards ||= { bountyClaims: {}, sanctumClaims: {}, retributionClaims: {}, throneComplete: false };
    const effectiveDepth = heresyDifficultyDepth(c, MAX_DEPTH);
    if (!heresyChallengeMatches(this.heresyThroneWorld, c, effectiveDepth)) {
      this.heresyThroneWorld = this.makeHeresyChallenge('throne', null);
    }
    if (!this.heresyThroneWorld) return false;
    return !!this.enterHeresyChallenge(null, this.heresyThroneWorld);
  },

  makeHeresyChallenge(kind, origin) {
    const c = G.char, biome = BIOME_BY_ID.hell || BIOME_BY_ID.obsidian;
    if (!biome) return null;
    const depth = heresyDifficultyDepth(c, MAX_DEPTH);
    const seedSource = origin ? (Number(origin.environmentTrapSeed || origin.depth || 1) >>> 0) : ((Number(c.townSeed) ^ 0x75da9911) >>> 0);
    const seed = (seedSource ^ (kind === 'throne' ? 0x74a11e75 : 0x50ac7a11)) >>> 0;
    const tileset = biomeTileSet(biome);
    const gen = generateDungeon(depth, biome, tileset, seed);
    const challenge = new World('dungeon', { map: gen.map, tileset, biome, depth, props: gen.props, torches: gen.torches || [], wallHangings: gen.wallHangings || [], environmentTrapSeed: seed, environmentVariant: kind === 'throne' ? 'throne-of-damnation' : `forbidden-sanctum-${seed}` });
    challenge.heresyOwner = c.id;
    challenge.startPos = gen.start; challenge.rooms = gen.rooms || []; challenge.roster = [...new Set((gen.spawns || []).map((s) => s.arch).filter(Boolean))];
    challenge.heresyChallenge = { kind, seed, completed: false, origin, effectiveDepth: depth };
    const snapshot = origin?.heresy || { ids: heresiesOf(c), rank: heresyRank(heresiesOf(c)), encounters: null };
    challenge.heresy = { ids: [...(snapshot.ids || [])], rank: snapshot.rank || 0, encounters: snapshot.encounters ? { ...snapshot.encounters } : null };
    challenge.dungeonAffixes = origin?.dungeonAffixes ? [...origin.dungeonAffixes] : [];
    challenge.chests = (gen.chests || []).map((ch) => ({ ...ch, opened: false, reach: 1.2, use() { if (!this.opened) { this.opened = true; dropChest(challenge, this, depth); } } }));
    const returnPortal = { x: gen.start[0] + 1, y: gen.start[1], type: 'heresy-return', active: true, color: '#3a8aff', reach: 1.6, label: 'Return to the Original Dungeon', use: () => {
      const back = origin || G.world?.heresyChallenge?.origin;
      this.restoreHeresyChallengeProgress(challenge);
      if (!back) { this.enterTown(); return; }
      const savedStart = Array.isArray(back.startPos) ? [...back.startPos] : null;
      const safe = kind === 'sanctum'
        ? heresyOriginReturnPosition(back, challenge.heresyChallenge, findReachableInteractableSpot)
        : null;
      const start = safe || (savedStart && findReachableInteractableSpot(back.map, savedStart, savedStart[0], savedStart[1], 5, 0.4, 0.42))
        || savedStart || [back.player?.x || gen.start[0], back.player?.y || gen.start[1]];
      this.setWorld(back, start, challenge);
      // setWorld normally makes the arrival point the new level start. A
      // challenge return resumes the same dungeon, so preserve its original
      // generation anchor and all systems that refer to it.
      if (savedStart) back.startPos = savedStart;
      void warmEnemyArt(back);
      this.autosave();
      HUD.setArea(back.biome?.name || 'Dungeon', `Depth ${back.depth || c.depth}${worldRank(back) ? ` · Heresy ${worldRank(back)}` : ''}`, back.dungeonAffixes || []);
      playMusic(locationMusicKind(back)); setAmbience(back.biome?.id || 'hell');
    } };
    const challengeExit = { x: gen.exit[0], y: gen.exit[1], type: 'exit', active: false, color: '#5a5a60', reach: 1.6, label: 'Sealed Challenge Exit', use: () => {
      if (!challengeExit.active) { floatText(challengeExit.x, challengeExit.y, 60, 'The guardians still stand.', '#ff6040', 12); sfx('error'); return; }
      returnPortal.use();
    } };
    challenge.portals = [returnPortal, challengeExit];
    challenge.challengeBossesRemaining = kind === 'throne' ? 4 : 3;
    challenge.challengeFinalReady = false;
    // Guardians use player-sized reachable floor cells, not raw procedural spawn
    // coordinates; this keeps every fight completable by walking in either layout.
    const challengeReach = gen.map.movementReachable(gen.start, 0.24);
    const candidates = [];
    for (let i = 0; i < challengeReach.length; i++) if (challengeReach[i]) {
      const x = i % gen.map.w + 0.5, y = Math.floor(i / gen.map.w) + 0.5;
      const d = Math.hypot(x - gen.start[0], y - gen.start[1]);
      if (d >= 4 && gen.map.circleFree(x, y, 0.5)) candidates.push([x, y, d]);
    }
    const anchors = [];
    while (anchors.length < challenge.challengeBossesRemaining && candidates.length) {
      let best = 0, bestScore = -Infinity;
      for (let i = 0; i < candidates.length; i++) {
        const [x, y, fromStart] = candidates[i];
        const separated = anchors.length ? Math.min(...anchors.map(([ax, ay]) => Math.hypot(ax - x, ay - y))) : fromStart;
        const score = Math.min(fromStart, separated * (anchors.length ? 1 : 1));
        if (score > bestScore) { best = i; bestScore = score; }
      }
      const [x, y] = candidates.splice(best, 1)[0]; anchors.push([x, y]);
    }
    if (anchors.length < challenge.challengeBossesRemaining) {
      for (let i = anchors.length; i < challenge.challengeBossesRemaining; i++) anchors.push([gen.exit[0], gen.exit[1]]);
    }
    challenge.onBossKilled = (boss) => {
      if (!boss?.heresyChallengeFinal) return;
      if (kind === 'sanctum') placeHeresyExitAtBoss(challenge, challengeExit, boss, findReachableInteractableSpot);
      challenge.heresyChallenge.completed = true;
      challengeExit.active = true; challengeExit.color = '#40a0ff'; challengeExit.label = 'Return from the Sanctum';
      this.completeHeresyChallenge(challenge, origin);
    };
    const names = kind === 'throne' ? ['Cinder Castellan', 'The Ashen Inquisitor', 'Dread Reliquary Knight', 'Throne Warden'] : ['Sanctum Gatekeeper', 'The Pale Cantor', 'Ashen Reliquary Guard'];
    const styles = ['harrower', 'cantor', 'reaver', 'reaver'];
    for (let i = 0; i < challenge.challengeBossesRemaining; i++) {
      const [x, y] = anchors[i];
      const arch = challenge.roster.find((id) => ARCH[id]?.ai === (styles[i] === 'reaver' ? 'charger' : 'caster')) || challenge.roster[0] || 'demon';
      const guardian = makeMonster(challenge, arch, biome, depthLevel(depth) + 1, 'unique', x, y);
      if (!guardian) continue;
      guardian.name = names[i]; guardian.heresyChampion = styles[i]; guardian.heresyChallengeGuardian = true;
      guardian.maxHp *= kind === 'throne' ? 2.0 : 1.45; guardian.hp = guardian.maxHp; guardian.dmg *= kind === 'throne' ? 1.4 : 1.2;
      guardian.aura = styles[i] === 'cantor' ? '#a56be0' : styles[i] === 'reaver' ? '#ffd060' : '#ff572e';
      heresyMonster(guardian, challenge.heresy.ids); guardian.awake = true;
      guardian.onKilled = () => {
        if (!guardian.heresyChallengeGuardian || challenge.challengeFinalReady) return;
        guardian.heresyChallengeGuardian = false;
        challenge.challengeBossesRemaining--;
        if (challenge.challengeBossesRemaining <= 0) this.spawnHeresyFinalBoss(challenge, gen, kind, depth);
      };
      challenge.add(guardian);
    }
    greedWorld(challenge, c);
    heresyWorld(challenge, c);
    recordDeveloperDiagnosticEvent('heresy-challenge-generated', {
      challengeKind: kind, characterId: c.id || null, authoritativeProgressionDepth: depth,
      currentDepth: Number(c.depth) || 1, deepestCleared: Number(c.deepest) || 0,
      highestUnlockedDepth: Number(c.endgameHighestUnlockedDepth) || null,
      accountWideEndgameVictory: !!endgame().unlocked, accountWideDepthUnlock: null,
      enemyLevel: depthLevel(depth), bossLevel: depthLevel(depth) + 3,
      heresyRank: challenge.heresy.rank || 0, greedLevel: greedOf(c), affixes: [...challenge.dungeonAffixes],
    }, 'info');
    return challenge;
  },

  spawnHeresyFinalBoss(world, gen, kind, depth) {
    if (world.challengeFinalReady) return null;
    world.challengeFinalReady = true;
    const [x, y] = Array.isArray(gen.boss) ? gen.boss : gen.exit;
    const boss = makeMonster(world, world.roster.find((id) => ARCH[id]?.ai === 'brute') || world.roster[0] || 'demon', world.biome, depthLevel(depth) + 3, 'boss', x, y);
    if (!boss) return null;
    boss.name = kind === 'throne' ? "Velscour's Heretical Aspect" : 'The Sanctum Abomination';
    boss.heresyThroneBoss = kind === 'throne'; boss.heresyChallengeFinal = true; boss.heresyChampion = 'reaver';
    boss.maxHp *= kind === 'throne' ? 4 : 2.3; boss.hp = boss.maxHp; boss.dmg *= kind === 'throne' ? 1.6 : 1.3; boss.aura = '#ff3e2f';
    heresyMonster(boss, world.heresy?.ids || []); boss.awake = true;
    world.boss = boss; world.add(boss); world.onBossAwake = () => UI.centerMsg(boss.name, 'The final guardian enters the fight.', 2.6);
    floatText(boss.x, boss.y, 85, 'FINAL GUARDIAN', '#ff8250', 12); sfx('boss');
    return boss;
  },

  enterHeresyChallenge(origin, challenge) {
    const character = G.char;
    const effectiveDepth = heresyDifficultyDepth(character, MAX_DEPTH);
    if (!heresyChallengeMatches(challenge, character, effectiveDepth)) return false;
    const progression = snapshotHeresyProgression(character, origin, challenge.heresyChallenge.kind, effectiveDepth);
    challenge.heresyChallenge.progression = progression;
    if (challenge.heresyChallenge.kind === 'sanctum') {
      challenge.heresyChallenge.returnLocation = heresyOriginEntryLocation(origin) ||
        (Number.isFinite(Number(progression.origin?.x)) && Number.isFinite(Number(progression.origin?.y))
          ? { x:Number(progression.origin.x), y:Number(progression.origin.y) } : null);
    }
    challenge.heresyChallenge.progressionRestored = false;
    character.heresyEncounterContext = progression;
    // Save the real progression before entering the challenge's virtual scaling depth.
    if (!this.autosave()) {
      character.heresyEncounterContext = null;
      UI.log('The challenge was not entered because the progression snapshot could not be saved. Please free browser save space and try again.', '#ff9a80');
      return false;
    }
    recordDeveloperDiagnosticEvent('heresy-challenge-entered', {
      challengeKind: challenge.heresyChallenge.kind, characterId: character.id || null,
      authoritativeProgressionDepth: effectiveDepth, effectiveDepth: challenge.depth,
      progressionBefore: { depth: character.depth, deepest: character.deepest, highestUnlockedDepth: character.endgameHighestUnlockedDepth || null },
      accountWideEndgameVictory: !!endgame().unlocked, accountWideDepthUnlock: null,
    }, 'info');
    const start = challenge.startPos || [challenge.player?.x || 0, challenge.player?.y || 0];
    this.setWorld(challenge, start, G.world);
    HUD.setArea(challenge.heresyChallenge.kind === 'throne' ? 'The Throne of Damnation' : 'Forbidden Sanctum', `A Heresy challenge · Effective depth ${challenge.depth}`, challenge.dungeonAffixes || []);
    playMusic('wilds', { delay: 1 }); setAmbience('hell');
    UI.centerMsg(challenge.heresyChallenge.kind === 'throne' ? 'THE THRONE OF DAMNATION' : 'FORBIDDEN SANCTUM', 'Defeat every guardian to claim the sanctum’s treasure.', 3);
    return challenge;
  },

  restoreHeresyChallengeProgress(world = G.world) {
    const character = G.char;
    const challengeState = world?.heresyChallenge;
    if (challengeState?.progressionRestored) return false;
    const context = character?.heresyEncounterContext || challengeState?.progression;
    if (!character || !context) return false;
    const before = { depth: character?.depth ?? null, deepest: character?.deepest ?? null,
      highestUnlockedDepth: character?.endgameHighestUnlockedDepth ?? null };
    const restored = restoreHeresyProgression(character, context);
    recordDeveloperDiagnosticEvent(restored ? 'heresy-progression-restored' : 'heresy-progression-restore-rejected', {
      challengeKind: challengeState?.kind || null,
      characterId: character?.id || null, expectedCharacterId: context?.characterId || null,
      effectiveDepth: context?.effectiveDepth ?? world?.depth ?? null, before,
      after: restored ? { depth: character.depth, deepest: character.deepest,
        highestUnlockedDepth: character.endgameHighestUnlockedDepth ?? null } : null,
      reason: restored ? null : 'missing, stale, invalid, or belongs to a different character',
    }, restored ? 'info' : 'error');
    if (restored && G.char === character) {
      if (challengeState) challengeState.progressionRestored = true;
      this.autosave();
    }
    return restored;
  },

  completeHeresyChallenge(world, origin) {
    const c = G.char, state = c.heresyRewards ||= { bountyClaims: {}, sanctumClaims: {}, retributionClaims: {}, throneComplete: false };
    recordDeveloperDiagnosticEvent('heresy-challenge-completed', {
      challengeKind: world.heresyChallenge.kind, characterId: c?.id || null,
      effectiveDepth: world.heresyChallenge.effectiveDepth ?? world.depth,
      progressionAfter: c ? { depth: c.depth, deepest: c.deepest, highestUnlockedDepth: c.endgameHighestUnlockedDepth ?? null } : null,
      accountWideEndgameVictory: !!endgame().unlocked, accountWideDepthUnlock: null,
    }, 'info');
    const key = world.heresyChallenge.kind === 'throne' ? 'throne' : this.heresyRunKey(origin || world);
    const first = world.heresyChallenge.kind === 'throne' ? !state.throneComplete : !(state.sanctumClaims ||= {})[key];
    if (world.heresyChallenge.kind === 'throne') {
      if (!state.throneComplete) {
        state.throneComplete = true;
        c.achievements ||= {}; c.achievements.throneOfDamnation = true;
        c.unlockedTitles ||= []; if (!c.unlockedTitles.includes('The Damned Crown')) c.unlockedTitles.push('The Damned Crown');
        c.cosmetics ||= {}; c.cosmetics.damnationCrown = true;
      }
    } else {
      state.sanctumClaims ||= {}; state.sanctumClaims[key] = true;
    }
    const rewardChest = { x: world.boss?.x || world.startPos[0], y: world.boss?.y || world.startPos[1], rare: true, heretical: true, chestType: 'standard' };
    if (first) dropChest(world, rewardChest, world.depth);
    else if (world.heresyChallenge.kind === 'throne') dropChest(world, { ...rewardChest, heretical: false, rare: false }, world.depth);
    const title = world.heresyChallenge.kind === 'throne' ? 'THE THRONE IS SILENCED' : 'SANCTUM CONQUERED';
    UI.centerMsg(title, first ? 'Exclusive rewards secured. The return portal is open.' : world.heresyChallenge.kind === 'throne' ? 'The return portal is open; repeat treasure is limited to ordinary eligible loot.' : 'The return portal is open; this Sanctum’s one-time treasure was already claimed.', 4);
    UI.log(first && world.heresyChallenge.kind === 'throne' ? '<b style="color:#ffd060">The Damned Crown</b> title and Throne achievement permanently unlocked.' : 'Eligible treasure has been secured.', '#ffbd74');
    this.autosave();
  },

  useTownPortal() {
    const w = G.world;
    if (w?.phobosExpedition) {
      UI.dialog({ title: 'Conclude Phobos Expedition?', html: '<p>Returning to town ends this expedition. Its keys are not refunded and this city cannot be entered again.</p>', buttons: [
        { label: 'Stay' }, { label: 'Return to Town', cls: 'red', fn: () => { sfx('portal'); this.enterTown(false, { phobosConclude: true }); } },
      ] });
      return;
    }
    UI.dialog({
      title: 'Return to Town?',
      html: `<p>You will return to Herrington Hollow. ${w?.breach ? `Floor ${w.breach.floor} of the Eternal Breach` : w?.unbound ? 'Velscour Unbound' : `Depth ${G.char.depth}`} will be re-forged when you come back.</p>`,
      buttons: [{ label: 'Stay' }, { label: 'Return', fn: () => { sfx('portal'); this.enterTown(); } }],
    });
  },

  useExit(world, exit) {
    const c = G.char;
    if (world.endgameRun) {
      if (!world.endgameRun.complete || !exit?.active) { floatText(exit?.x || 0, exit?.y || 0, 70, 'Sealed - complete both Infinite Endgame objectives!', '#ff6040', 13, { life: 1.6 }); sfx('error'); return; }
      this.endgamePortalChoice(world);
      return;
    }
    const canUseExit = !!exit?.active;
    if (!canUseExit) { floatText(exit?.x || 0, exit?.y || 0, 70, world.breach ? 'Sealed - the Breach Heart still beats!' : world.biome?.id === 'dark_forest' ? 'Sealed - defeat the Forest Guardian!' : world.biome?.id === 'castle' ? 'Sealed - defeat the Castle Guardian!' : world.biome?.id === 'overworld' ? 'Sealed - defeat the Forsaken Guardian!' : world.overworldScenario ? 'Sealed - complete the shrine trial!' : 'Sealed - slay the guardian!', '#ff6040', 13, { life: 1.6 }); sfx('error'); return; }
    if (world.contactTravel) {
      this.restoreContactTravelState(world);
      this.enterTown();
      return;
    }
    if (world.practice) {
      UI.dialog({
        title: 'Practice Encounter Complete',
        html: '<p>The practice encounter is over. No campaign progression or rewards were recorded.</p>',
        buttons: [{ label: 'Return to Town', cls: 'red', fn: () => { sfx('portal'); this.enterTown(); } }, { label: 'Stay' }],
      });
      return;
    }
    if (world.phobosExpedition) {
      if (!world.phobosExpedition.completed) { floatText(exit?.x || 0, exit?.y || 0, 70, 'Sealed — defeat the city encounters!', '#d7b8eb', 13, { life: 1.6 }); sfx('error'); return; }
      const run = world.phobosExpedition, map = world.map;
      const walkableCount = map?.block ? map.block.reduce((total, blocked) => total + (blocked ? 0 : 1), 0) : 0;
      const exploredCount = Array.isArray(map?.seen) || ArrayBuffer.isView(map?.seen) ? map.seen.reduce((total, seen) => total + (seen ? 1 : 0), 0) : 0;
      const fullClear = world.chests.length > 0 && world.chests.every((chest) => chest.opened)
        && !world.creatures.some((enemy) => enemy.team === 'enemy' && !enemy.dead)
        && !world.happen?.imps?.some((imp) => !imp.dead)
        && run.treasureImpSpawnsRemaining === 0 && run.stats.treasureImpsDefeated >= PHOBOS_EXPEDITION.rewardMultipliers.treasureImps
        && walkableCount > 0 && exploredCount / walkableCount >= 0.9;
      if (fullClear) recordLegacyEvent('phobosExpeditionFullClear', { runId: run.id });
      world.phobosExpedition.concluding = true;
      recordLegacyEvent('phobosExpeditionComplete', { runId: world.phobosExpedition.id, environmentId: world.biome?.id, depth: world.depth });
      if (G.char?.phobosExpedition) G.char.phobosExpedition.active = world.phobosExpedition;
      this.enterTown(false, { phobosConclude: true });
      return;
    }
    const actFinale = actFinaleExit(world.depth);
    if (actFinale && world.depth < FINAL_DEPTH && !world.unbound && !world.practice) {
      sfx('portal');
      if (world.depth === 25) void this.enterAct2Town();
      else if (world.depth === 50) void this.enterAct3Town();
      else if (world.depth === 75) void this.enterTessarielKeep();
      return;
    }
    if (world.breach) this.breachExit(world);
    else if (world.unboundExploration && world.unboundExploration.floor < MAX_UNBOUND_DEPTH) this.unboundExit(world);
    else if (world.unbound || world.depth === FINAL_DEPTH || world.boss?.isVelscour || world.biome?.id === 'throne') {
      UI.dialog({
        title: world.unbound ? 'Velscour Unbound Defeated' : 'Demon Lord Velscour Defeated',
        html: `<p>Demon Lord Velscour has fallen. The descent is complete!</p><p class="dim">The portal behind the throne leads back to town.</p>`,
        closable: true,
        cls: 'portal-choice throne-portal-choice',
        buttons: [
          {
            label: 'Return to Town',
            cls: 'red',
            fn: () => {
              sfx('portal');
              if (c) {
                c.depth = Math.max(FINAL_DEPTH + 1, c.depth || FINAL_DEPTH + 1);
                c.deepest = Math.max(c.deepest || 0, FINAL_DEPTH);
              }
              this.enterTown();
            }
          },
          { label: 'Cancel' }
        ],
      });
    } else {
      if (c.mountainRuns) delete c.mountainRuns[world.depth];   // the mountains of a depth left behind are done with
      if (c.summitRuns) delete c.summitRuns[world.depth];
      this.portalChoice(world);
    }
  },

  endgamePortalChoice(world) {
    const c = G.char, run = world?.endgameRun;
    if (!c || !run?.complete || world !== G.world) return;
    const next = run.timed && run.depth < MAX_DEPTH ? run.depth + 1 : null;
    const ids = next ? biomeChoices(c, next, 3).filter((id) => !!BIOME_BY_ID[id]) : [];
    const cards = ids.map((id) => ({ id, biome: BIOME_BY_ID[id] }));
    let selected = 0;
    const html = `<p>${run.timed
      ? `Depth ${run.depth} is complete. Your timed success unlocked only Depth ${next}. Collect the remaining loot before choosing where to go.`
      : `Depth ${run.depth} is complete, but the timer expired. You may collect the remaining loot, replay this depth, or return to town.`}</p>
      ${cards.length ? `<div class="pc-row">${cards.map((card, i) => `<button type="button" class="pc-card${i===0?' sel':''}" data-i="${i}" style="--pc:${card.biome.torch||'#ff8040'}"><i class="pc-swirl"></i><b class="pc-name">${escapeHtml(card.biome.name)}</b><span class="pc-tag">Depth ${next}</span></button>`).join('')}</div>` : ''}`;
    const abandon = () => { world.endgameAbandonRun = true; c.activeEndgameRun = null; };
    const dialog = UI.dialog({
      title: `Depth ${run.depth} Cleared`, html, cls: 'portal-choice', closable: true,
      buttons: [
        { label: 'Cancel' },
        { label: 'Return to Town', fn: () => {
          abandon();
          if (next) {
            const card = cards[selected] || cards[0];
            if (card) { c.depth = next; c.nextBiome = card.id; takeBiome(c, card.id, next); }
            else c.depth = Math.min(MAX_DEPTH, Math.max(run.depth, Number(c.endgameHighestUnlockedDepth)||run.depth));
          } else c.depth = run.depth;
          sfx('portal'); this.enterTown(); this.autosave();
        } },
        { label: `Replay Depth ${run.depth}`, fn: () => {
          abandon(); c.depth = run.depth; c.nextBiome = run.biome; c.dungeonAffixes = normalizeDungeonAffixIds(c.nextAffixes || c.dungeonAffixes);
          sfx('portal'); this.enterDungeon('endgame-retry-portal');
        } },
        ...(next && cards.length ? [{ label: `Enter Depth ${next}`, cls: 'red', fn: () => {
          const card = cards[selected]; abandon(); c.depth = next; c.nextBiome = card.id; takeBiome(c, card.id, next);
          c.dungeonAffixes = normalizeDungeonAffixIds(c.nextAffixes || c.dungeonAffixes); c.nextAffixes = [...c.dungeonAffixes];
          c.greedAffixPreview = c.greedLevel > 0 ? { level:greedOf(c), depth:next, environment:card.id, ids:[...c.dungeonAffixes] } : null;
          sfx('portal'); this.enterDungeon('endgame-exit-portal');
        } }] : []),
      ],
    });
    dialog.box.querySelectorAll('.pc-card').forEach((button) => button.addEventListener('click', () => {
      selected = Number(button.dataset.i) || 0; sfx('ui');
      dialog.box.querySelectorAll('.pc-card').forEach((card) => card.classList.toggle('sel', card === button));
    }));
  },

  /**
   * A cleared exit: up to three portals down, each a biome and (where one can stir) the omen waiting there. Pick one,
   * then descend or go to town first (the town portal leads to it).
   */
  portalChoice(world) {
    const c = G.char, next = Math.min(MAX_DEPTH, Math.max(1, Math.floor(Number(world.depth) || 1)) + 1);
    const firstClear = !c?.cleared?.[world.depth];
    if (c) {
      c.cleared[world.depth] = true;
      c.deepest = Math.max(c.deepest || 0, world.depth);
      c.depth = next;
      // Boss/scenario callbacks normally award completion rewards already.
      // Reopening this choice after Cancel must not pay those rewards again.
      if (firstClear) this.brokeThrough(world.depth);
      this.autosave();
    }
    // Preserve destinations, affixes and selection after Cancel so reopening
    // the still-present exit presents the same choices.
    const destination = resolveDepthDestination(next, c, c?.nextBiome);
    const destinationKey = `${destination.kind}:${destination.id}:${destination.floor || ''}`;
    let choiceState = world.completionPortalChoice;
    if (!choiceState || choiceState.depth !== world.depth || choiceState.next !== next || choiceState.destinationKey !== destinationKey || choiceState.used) {
      let ids = destination.kind === 'breach' || destination.id === 'throne' ? [destination.id] : biomeChoices(c, next, 3);
      if (destination.kind === 'biome' && destination.id !== 'throne' && next > FINAL_DEPTH) {
        ids = ids.filter((id) => !regionNeeds(BIOME_BY_ID[id], c.level));
        if (!ids.length) ids = biomesForDepth(next).filter((id) => BIOME_BY_ID[id] && !regionNeeds(BIOME_BY_ID[id], c.level)).slice(0, 3);
      }
      const invalidIds = ids.filter((id) => id !== 'eternal_breach' && !BIOME_BY_ID[id]);
      if (!ids.length || invalidIds.length) {
        UI.log(`Dungeon choices could not be prepared${invalidIds.length ? ` (${invalidIds.join(', ')})` : ''}. The current level remains available; retry the exit after the issue is resolved.`, '#ff8060');
        return;
      }
      const eligible = new Set(biomesForDepth(next));
      const want = destination.kind === 'biome' && destination.id !== 'throne' ? wantedBiomes(c).filter((id) => eligible.has(id) && BIOME_BY_ID[id] && !ids.includes(id) && id !== c.lastBiome) : [];
      if (want.length && ids.length && next !== FINAL_DEPTH && Math.random() < 0.4) ids[ids.length - 1] = want[Math.floor(Math.random() * want.length)];
      const cards = ids.map((id) => {
        const biome = id === 'eternal_breach' ? BREACH_BIOME : BIOME_BY_ID[id];
        const comm = commState(c).open.find((e) => { const ch = LINE_BY_ID[e.id] && LINE_BY_ID[e.id].chapters[e.ch]; return ch && ch.biome === biome.id; });
        const affixes = next <= FINAL_DEPTH || destination.kind === 'breach' || biome.id === 'throne' || !endgameUnlocked(c) ? [] : rollGreedAffixes(greedOf(c));
        return { id: biome.id, biome, affixes, comm: comm && LINE_BY_ID[comm.id].name, floor: destination.kind === 'breach' ? destination.floor : 0 };
      });
      choiceState = world.completionPortalChoice = { depth: world.depth, next, destinationKey, cards, selected: 0, used: false };
    }
    const cards = choiceState.cards;
    let sel = Math.max(0, Math.min(cards.length - 1, choiceState.selected | 0));
    const tag = (cd) => cd.biome.id === 'eternal_breach' ? `<b style="color:#d8b0ff">Act ${destination.campaignAct} campaign encounter · Floor ${cd.floor}</b>` : (cd.biome.id === 'throne' ? (next === FINAL_DEPTH ? '<b style="color:#ff4020">Demon Lord Velscour awaits</b>' : 'Guardian') : cd.biome.id === 'skyship' ? 'Sky battle' : cd.biome.sea ? 'Sea battle' : cd.biome.id === 'dark_forest' ? 'Guardian · Optional labyrinths' : cd.biome.id === 'castle' ? 'Castle Guardian' : cd.biome.id === 'overworld' ? 'Forsaken Guardian' : cd.biome.overworld ? 'Overworld trial' : isRaidDepth(next) ? '<b style="color:#ff6030">BOSS ROOM</b>' : 'Dungeon');
    const html = `<p class="dim">${destination.kind === 'breach' ? `Depth ${next} begins the Act ${destination.campaignAct} Eternal Breach encounter, Floor ${destination.floor}. Complete its objectives and return to town to continue at Depth ${next}.` : cards.length > 1 ? `Depth ${next} lies beyond ${['', 'one', 'two', 'three'][cards.length]} portals. Choose your way down.` : `The way down opens onto ${escapeHtml(cards[0]?.biome.name || `Depth ${next}`)}.`}</p>
      <div class="pc-row">${cards.map((cd, i) => `<button type="button" class="pc-card${i === sel ? ' sel' : ''}" data-i="${i}" style="--pc:${cd.biome.torch || '#ff8040'}"><i class="pc-swirl"></i><b class="pc-name">${escapeHtml(cd.biome.name)}</b><span class="pc-tag">${tag(cd)}</span>${cd.comm ? `<span class="pc-commission" style="color:#8fe0ff"><b>Commission</b>${escapeHtml(cd.comm)}</span>` : ''}</button>`).join('')}</div>
      `;
    const go = (town) => {
      if (choiceState.used) return;
      choiceState.used = true;
      const cd = cards[sel];
      c.cleared[world.depth] = true;
      c.deepest = Math.max(c.deepest || 0, world.depth);
      c.depth = next;
      c.nextBiome = cd.id === 'eternal_breach' ? (destination.host || c.nextBiome || drawBiome(c, next)) : cd.id;
      if (cd.id !== 'eternal_breach') takeBiome(c, cd.id, next);
      c.dungeonAffixes = normalizeDungeonAffixIds(cd.affixes);
      c.nextAffixes = [...c.dungeonAffixes];
      if (next > FINAL_DEPTH && cd.id !== 'throne' && cd.id !== 'eternal_breach') c.greedAffixPreview = { level: greedOf(c), depth: next, environment: cd.id, ids: [...c.dungeonAffixes] };
      else if (next <= FINAL_DEPTH) c.greedAffixPreview = null;
      this.autosave();
      if (town) { sfx('portal'); this.enterTown(); }
      else this.enterDungeon('dungeon-exit-portal');
    };
    const d = UI.dialog({
      title: `Depth ${world.depth} Cleared`, html, closable: true, cls: 'portal-choice',
      buttons: [{ label: 'Cancel' }, { label: 'Return to Town', fn: () => go(true) }, { label: destination.kind === 'breach' ? `Enter ${destination.name} · Floor ${destination.floor}` : destination.id === 'throne' ? 'Enter the Throne' : `Descend to Depth ${next}`, cls: 'red', fn: () => go(false) }],
    });
    const btns = [...d.box.querySelectorAll('.pc-card')];
    btns.forEach((b) => b.addEventListener('click', () => {
      sel = +b.dataset.i; choiceState.selected = sel; sfx('ui');
      btns.forEach((x) => x.classList.toggle('sel', x === b));
    }));
  },

  awardFloorClear(depth, rewardBonus = 0) {
    const c = G.char;
    if (!c) return;
    if (depth > FINAL_DEPTH) {
      grantMarksWithBonus(1, `for clearing Depth ${depth}`, G.world, rewardBonus);
    }
  },

  /** A cleared depth: if it ends the Defiance block, the stacks are spent (and say so). */
  brokeThrough(depth) {
    const c = G.char, had = c.defiance && c.defiance.n;
    commissionClear(G.world);
    keepClear(G.world);
    if (worldRank(G.world) >= MARKS_RANK && !G.world.markPaid && canEarnInfernalMarks(G.world, c)) {
      G.world.markPaid = true;
      grantMarksWithBonus(1, `for a depth cleared at Heresy rank ${worldRank(G.world)}`, G.world, G.player?.st?.markHeretic || 0);
    } // (docs/ENDGAME.md): rank rewards are endgame-only
    if (!clearDefiance(c, depth)) return;
    if (G.player) G.player.recompute();
    UI.log(`The wall is broken. <b style="color:#ff6a3a">Defiance ${had}</b> fades — Velscour takes note.`, '#ffb080');
  },

  onPlayerDeath(src, info = {}) {
    const c = G.char;
    const w = G.world;
    if (w?.phobosExpedition) {
      c.deaths = (c.deaths || 0) + 1;
      const { depth } = heresyDeathProgression(c, w);
      addDefiance(c, depth);
      markNemesis(c, src, depth);
      delete c.nextOmen; delete c.nextAffixes;
      removeShrinePhoenixCompanions(G.player, w, 'character-death');
      keepDeath(); G.smiteArmed = false;
      recordLegacyEvent('playerDeath', { mimic: !!(src?.chestMimic || src?.mimic || src?.arch === 'chest_mimic') });
      if (c.phobosExpedition?.active === w.phobosExpedition) {
        const receipt = failPhobosExpedition(w.phobosExpedition, 'character-death');
        if (receipt) c.phobosExpedition.lastRunSummary = receipt;
      }
      w.loot.length = 0; w.chests.length = 0;
      w.creatures = w.creatures.filter((creature) => creature === G.player);
      w.hazards = []; w.effects = [];
      UI.centerMsg('PHOBOS EXPEDITION FAILED', 'Character death ended the expedition. Spent keys are forfeited; unclaimed loot is lost. Returning to town.', 4.5);
      const left = Math.max(0, Number(w.phobosExpedition?.remainingMs) || 0);
      UI.log(`<b style="color:#ff7566">Phobos Expedition failed due to character death.</b> Keys spent: ${w.phobosExpedition?.keyCount || 0}; time remaining: ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}.`, '#ff9b88');
      stopMusic();
      const p = G.player;
      if (p) { p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana; p.path = null; p.moveTarget = null; p.attackTarget = null; p.status = {}; }
      this.enterTown(false, { phobosConclude: true });
      this.autosave();
      return;
    }
    removeShrinePhoenixCompanions(G.player, w, 'character-death');
    const abandonedEndgame = !!w?.endgameRun;
    if (abandonedEndgame) { w.endgameRun.stats.deaths++; w.endgameRun.stats.currentKillStreak = 0; }
    keepDeath();
    if (w && w.breach) return this.breachDeath(src, info);
    if (w && (w.unbound || w.unboundExploration)) return this.unboundDeath(src, info);
    const { depth } = heresyDeathProgression(c, w);
    if (w?.heresyChallenge) this.restoreHeresyChallengeProgress(w);
    if (abandonedEndgame) abandonEndgameRunAfterDeath(c, w);
    c.deaths = (c.deaths || 0) + 1;
    // Greed selection and the active endgame affix set persist across death.
    const n = addDefiance(c, depth);
    markNemesis(c, src, depth); // the killer comes back as a unique (game/happenings.js)
    G.smiteArmed = false;
    delete c.nextOmen;
    delete c.nextAffixes;
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    const taunt = selectDeathTaunt(c, src, info, w);
    recordLegacyEvent('playerDeath',{mimic:!!(src?.chestMimic||src?.mimic||src?.arch==='chest_mimic')});
    if (taunt?.id) recordLegacyEvent('deathTaunt',{tauntId:taunt.id});
    stopMusic();
    this.autosave();
    setTimeout(() => {
      deathScreen(depth, killer, () => {
        // Keep the selected Greed level. A changed environment receives a fresh saved affix preview on entry.
        c.depth = Math.max(1, depth || c.depth || 1);
        if (abandonedEndgame) {
          c.nextBiome = drawBiome(c, c.depth);
          c.dungeonAffixes = rollGreedAffixes(greedOf(c));
          c.nextAffixes = [...c.dungeonAffixes];
          c.greedAffixPreview = c.greedLevel > 0 ? { level:greedOf(c), depth:c.depth, environment:c.nextBiome, ids:[...c.dungeonAffixes] } : null;
          c.endgameFreshRetry = true;
        } else if (!w?.endgameRun) c.nextBiome = drawBiome(c, c.depth);
        delete c.mountainRuns; delete c.summitRuns;   // the mountains' checkpoints don't outlive a death
        const p = G.player;
        p.dead = false;
        p.buffs = [];
        p.recompute();
        p.hp = p.maxHp; p.mana = p.maxMana;
        this.enterTown();
        UI.log(`You awaken in Herrington Hollow. Your descent resumes at Depth ${c.depth}.`, '#ff8060');
        UI.log(`<b style="color:#ff6a3a">Defiance ${n}</b>: ${defianceText(n)} until you break past Depth ${c.defiance.block + 4}.`, '#ffb080');
      }, { taunt });
    }, 1700);
  },

  // ------------------------------------------------------------ THE ETERNAL BREACH (docs/ETERNAL_BREACH.md)
  /** The highest Breach floor the hero may enter: one past the best floor beaten (capped at MAX_BREACH_FLOOR 50). */
  breachOpen() { const b = G.char?.breach; return Math.min(MAX_BREACH_FLOOR, (b?.best || 0) + 1); },

  enterBreach(floor, campaign = null) {
    const c = G.char;
    floor = Math.max(1, campaign ? (floor | 0 || 1) : Math.min(this.breachOpen(), floor | 0 || 1));
    const entryStarted = performanceProfilerEnabled() ? performance.now() : 0;
    c.breach ||= { best: 0, cleared: {}, campaignCleared: {} };
    c.breach.campaignCleared ||= {};
    c.breach.activeCampaign = campaign && Number.isInteger(campaign.act) && Number.isInteger(campaign.depth)
      ? { act: campaign.act, depth: campaign.depth }
      : null;
    c.breach.floor = floor;
    LoadingScreen.show({
      title: 'The Eternal Breach',
      subtitle: `Floor ${floor}`,
      text: `Into the Eternal Breach — Floor ${floor}…`,
      progress: 15,
    });
    sfx('portal');
    setTimeout(async () => {
      try {
        LoadingScreen.setProgress(30, 'Unsealing breach wards…');
        const artStarted = performanceProfilerEnabled() ? performance.now() : 0;
        try { await this.loadLevelArt(BREACH_BIOME); }
        finally { if (artStarted) profileExternalTiming('breach.requiredArtLoad', artStarted, { floor, biome: BREACH_BIOME.id, async: true }); }
      } catch (e) { console.warn(e); }
      try {
        LoadingScreen.setProgress(55, 'Forging the endgame dungeon…');
        const buildStarted = performanceProfilerEnabled() ? performance.now() : 0;
        try { this.buildBreach(floor, undefined, c.breach.activeCampaign); }
        finally { if (buildStarted) profileExternalTiming('breach.buildAndSpawn', buildStarted, { floor, biome: BREACH_BIOME.id, depth: c.breach.activeCampaign?.depth || breachDepth(floor), creatures: G.world?.creatures?.length || 0, mapTiles: (G.world?.map?.w || 0) * (G.world?.map?.h || 0) }); }
        const w = G.world;
        LoadingScreen.setProgress(75, 'Summoning breach horrors…');
        const creatureArtStarted = performanceProfilerEnabled() ? performance.now() : 0;
        try { await loadArtFor(BREACH_ART.map((a) => a.id), true).catch((e) => console.warn(e)); } // the Breach's six atlases (~1.6 MB)
        finally { if (creatureArtStarted) profileExternalTiming('breach.creatureArtLoad', creatureArtStarted, { floor, requestedArt: BREACH_ART.length, async: true }); }
        LoadingScreen.setProgress(90, 'Stabilizing dimensions…');
        const artWarmStarted = performanceProfilerEnabled() ? performance.now() : 0;
        try { await warmLevelArt(w); }
        finally { if (artWarmStarted) profileExternalTiming('breach.levelArtWarm', artWarmStarted, { floor, worldId: w.id, async: true }); }
        const releaseStarted = performanceProfilerEnabled() ? performance.now() : 0;
        try { releaseLevelArt(BREACH_BIOME, w); }
        finally { if (releaseStarted) profileExternalTiming('breach.previousArtRelease', releaseStarted, { floor, worldId: w.id }); }
        LoadingScreen.setProgress(100, 'Arriving…');
      } finally {
        if (entryStarted) profileExternalTiming('breach.entryTotal', entryStarted, { floor, biome: BREACH_BIOME.id, depth: c.breach.activeCampaign?.depth || breachDepth(floor), async: true });
        await LoadingScreen.hide();
      }
    }, 40);
  },

  buildBreach(floor, seed = G.breachSeed ?? (Math.random() * 1e9) | 0, campaign = G.char?.breach?.activeCampaign || null) { // G.breachSeed: tests
    const c = G.char, old = G.world, B = BREACH_BIOME;
    const campaignRun = campaign && campaign.depth > 0 ? { act: campaign.act, depth: campaign.depth } : null;
    const depth = campaignRun?.depth || breachDepth(floor), lvl = campaignRun ? depthLevel(depth) : breachLevel(floor);
    c.breach ||= { best: 0, cleared: {}, campaignCleared: {} };
    c.breach.campaignCleared ||= {};
    const a = biomeTileSet(B), b = biomeTileSet(BREACH_WALLS);
    // the Eternal Breach's floors and scatter, and both packs' walls, arches and doors for the ruins
    const tileset = { ...a, walls: { ...a.walls, ...b.walls }, families: [...a.families, ...b.families], arches: { ...a.arches, ...b.arches }, doors: { ...a.doors, ...b.doors }, parts: [a, b] };
    keepTileSets(tileset);
    const gen = generateBreach(floor, B, tileset, null, seed);
    const dungeonAffixes = getEndgameDungeonAffixes(c, depth, B.id);
    const world = new World('dungeon', { map: gen.map, tileset, biome: B, depth, dungeonAffixes, props: gen.props, torches: [], wallHangings: [], looks: gen.looks, townTiles: null, buildings: [], environmentTrapSeed: seed, environmentVariant: `breach-${floor}` });
    applyDungeonAffixWorldEffects(world);
    world.breach = { floor, seed, campaign: campaignRun }; world.impAreaKey = `breach:${floor}`; world.breachBridges = gen.bridges; world.rooms = [];
    world.chests = gen.chests.map((ch) => chestAt(world, ch.x, ch.y, ch.rare, depth));
    const [sx, sy] = gen.start;
    let tp = [sx + 1.4, sy - 1.2];
    if (!gen.map.walkable(tp[0], tp[1])) tp = gen.map.randomNear(sx, sy, 2);
    const exit = { x: gen.exit[0], y: gen.exit[1], type: 'exit', active: false, color: '#4a3a5a', reach: 2.4, label: 'Sealed — the Breach Heart', use: () => this.useExit(world, exit) };
    world.portals = [{ x: tp[0], y: tp[1], type: 'town', active: true, color: '#3a8aff', reach: 1.6, label: 'Town Portal', use: () => this.useTownPortal() }]; // the exit appears when the Heart is won
    const breachHeresies = heresyBegin(world, c, { accountWide: true });
    const breachSpawns = heresySpawns(gen.spawns, breachHeresies);
    for (const s of breachSpawns) if (s.heresyRare) {
      const at = findReachableInteractableSpot(gen.map, gen.start, s.x + 2.2, s.y - 2.2, 4.5, 0.42, 0.42);
      if (at) { s.x = at[0]; s.y = at[1]; } else s.heresySkip = true;
    }
    for (const s of breachSpawns) { // Twinned Packs reach the Breach too (game/heresies.js)
      if (s.heresySkip) continue;
      const packMembers = [];
      for (let i = 0; i < s.n; i++) {
        const [x, y] = i === 0 ? [s.x, s.y] : gen.map.randomNear(s.x, s.y, 1.6);
        const rank = i === 0 ? s.rank : 'normal';
        const m = makeMonster(world, s.arch, B, lvl + (rank === 'normal' ? 0 : 1), rank, x, y, Math.random() < 0.25 ? 1 : 0, gen.looks.pick(s.arch));
        breachMonster(m);
        heresyMonster(m, breachHeresies);
        world.add(m); packMembers.push(m);
      }
      assignPackLeader(world, packMembers, B, depth, s);
    }
    world.roster = BREACH_ARCHS;
    setupWorldObjects(world, gen.start, { special: true });
    setupDungeonEvent(world, null, { start: gen.start });
    heresyWorld(world, c);
    world.onBossAwake = () => {};
    world.onBossKilled = () => {};
    world.overworldScenario = createBreachRun(world, gen, B, floor, () => {
      // Re-anchor against the now-open, fully traversable island network. The generator
      // validates the Heart route, and this final player-sized check prevents a portal
      // sprite from being placed at an unusable edge on unusual maps.
      let reachableExit = null;
      try { reachableExit = findReachableInteractableSpot(world.map, gen.start, exit.x, exit.y, 12, 0.3, 0.3); }
      catch (error) { console.warn('Could not adjust the validated Breach exit anchor; keeping the generator-validated Heart location.', error); }
      if (reachableExit) { exit.x = reachableExit[0]; exit.y = reachableExit[1]; }
      exit.active = true; exit.color = '#c050ff'; exit.label = 'Exit';
      world.portals.push(exit);
      addEffect(new Ring(exit.x, exit.y, 0.2, 3, 1, '#c050ff', 5));
      if (campaignRun) {
        c.breach.campaignCleared[campaignRun.act] = true;
        c.breach.activeCampaign = null;
      }
      sfx('gate'); UI.refresh(); this.autosave();
    }, campaignRun);
    this.setWorld(world, gen.start, old);
    world.heresyRewardChest = (enemy, pool) => this.awardHeresyEnemyChest(world, enemy, pool);
    spawnHeresyEncounters(world, (at) => {
      const portal = { x: at[0], y: at[1], type: 'heresy-sanctum', active: true, color: '#a82b40', reach: 1.7,
        label: 'Forbidden Sanctum', use: () => this.useHeresySanctum(world, portal) };
      world.portals.push(portal); return portal;
    });
    spawnGuaranteedImp(world);
    announceDungeonAffixes(world);
    world.night = true;
    HUD.setArea('The Eternal Breach', `Floor ${floor} · as deadly as Depth ${depth}${worldRank(world) ? ` · Heresy ${worldRank(world)}` : ''}`, world.dungeonAffixes || []);   // (the floor in the name ran under a phone's boss bar)
    playMusic('wilds', { delay: 3 + Math.random() * 10 }); setAmbience('eternal_breach');
    UI.centerMsg('THE ETERNAL BREACH', `Floor ${floor} · as deadly as Depth ${depth}`, 3);
    UI.log(`Floor ${floor} of the Eternal Breach: win the shrines on the medium and large islands to lift the wards on the walkways, then face the keeper of the <b style="color:#ff70d0">Breach Heart</b>.`, '#d8b0ff');
    this.autosave();
  },

  /** A cleared Breach floor exits to town; there is no direct onward portal. */
  breachExit(world) {
    const floor = world.breach.floor, depth = G.char?.depth || breachDepth(floor);
    if (!world.keepBreachRecorded) { world.keepBreachRecorded = true; keepBreach(floor); }
    UI.dialog({
      title: `Breach Floor ${floor} Sealed`,
      html: `<p>The Heart is still. Return to town to continue your campaign at Depth <b>${depth}</b>.</p>`,
      buttons: [{ label: 'Cancel' }, { label: 'Return to Town', cls: 'red', fn: () => { sfx('portal'); this.enterTown(); } }],
    });
  },

  /** Death in the Breach: back to town with no Defiance, the descent untouched. */
  breachDeath(src, info = {}) {
    const c = G.char, floor = G.world.breach.floor;
    c.deaths = (c.deaths || 0) + 1;
    c.breach.deaths = (c.breach.deaths || 0) + 1;
    G.smiteArmed = false;
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    const taunt = selectDeathTaunt(c, src, info, G.world);
    stopMusic();
    this.autosave();
    setTimeout(() => {
      deathScreen(breachDepth(floor), killer, () => {
        const p = G.player;
        p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
        this.enterTown();
        UI.log(`The Breach casts you out. Return to the campaign portal at Depth ${c.depth} to retry Floor ${floor}; your descent is unchanged.`, '#c890ff');
      }, { where: `on Floor ${floor} of the Eternal Breach`, taunt });
    }, 1700);
  },

  // ------------------------------------------------------------ VELSCOUR UNBOUND & UNBOUND EXPLORATION (docs/ENDGAME.md)
  /** 1 Abyssal Key (or free when reached via descent / Hearthstone): the rematch on his throne at Floor 100 with the Court of the Abyss. */
  async enterUnbound(floor = 100, costKey = true) {
    UI.log('Velscour Unbound has been retired. Abyssal Keys now open Phobos Expeditions.', '#d9b7ff');
    return false;
    const c = G.char;
    if (costKey && !unboundReady(c)) { UI.log(`<b style="color:#20e0ff">Velscour Unbound</b> needs 1 Abyssal Key (you hold ${keysOf(c)})${endgameUnlocked(c) ? '' : ` and Velscour slain at Depth ${FINAL_DEPTH}`}. Keys drop from high-depth bosses and timed Infinite Endgame completions.`, '#a0f0ff'); sfx('error'); return false; }
    if (costKey) spendUnboundKey(c);
    if (costKey && hearthPortalActive()) closeHearthPortals();
    const depth = 500, biome = BIOME_BY_ID.throne;
    LoadingScreen.show({
      title: 'VELSCOUR UNBOUND',
      subtitle: 'Unbound Climax · Floor 100',
      text: 'Velscour Unbound — Floor 100…',
      progress: 10
    });
    try {
      LoadingScreen.setProgress(30, 'Unsealing the throne room…');
      await this.loadLevelArt(biome);
      const preparedCastle = await prepareCastleLayoutForEntry(c, depth, biome);
      G.unboundNext = true;
      LoadingScreen.setProgress(55, 'Rebuilding the court…');
      this.buildDungeon(depth, biome, null, false, { preparedCastleLayout: preparedCastle.layout, layoutSeedOverride: preparedCastle.seed });
      const w = G.world;
      w.unboundExploration = { floor: 100, active: true };
      LoadingScreen.setProgress(75, 'Awakening the demon lord…');
      await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : []), ...(w.velscour ? w.velscour.courtArt || [] : [])], true).catch((e) => console.warn(e)); // (his court steps in later)
      LoadingScreen.setProgress(90, 'Preparing the battleground…');
      await warmLevelArt(w);
      releaseLevelArt(biome, w);
      const p = G.player;
      if (w.velscour && p) {
        const [x, y] = w.map.nudge(22.5, 26.5, 0.4);
        p.x = x; p.y = y; p.path = null; p.moveTarget = null; p.attackTarget = null;
        w.map.rememberPosition(p);
        for (const s of w.creatures) if (s.team === 'player' && s !== p) [s.x, s.y] = w.map.randomNear(x, y, 1.5);
        w.map.reveal(x, y, 30);
        camera.follow(x, y, 0, true);
      }
      UI.log('<b style="color:#ff4020">Velscour Unbound.</b> The key turns; the Demon Lord rises with his court at his side. There is no practice here.', '#ffb0a0');
      LoadingScreen.setProgress(100, 'Arriving…');
    } catch (e) {
      console.warn(e); G.unboundNext = false;
      if (costKey) c.keys = (c.keys || 0) + 1; // the key comes back
      UI.log('The abyss rejected the key. Try again.', '#ff8060');
    } finally {
      await LoadingScreen.hide();
      this.autosave();
    }
    return true;
  },

  /** Step into an Unbound Exploration floor (1..100). costKey is true only when starting or re-entering from town. */
  async enterUnboundExploration(floor = 1, costKey = true) {
    UI.log('Unbound Exploration has been retired. Abyssal Keys now open Phobos Expeditions.', '#d9b7ff');
    return false;
    const c = G.char;
    floor = clamp(floor | 0, 1, MAX_UNBOUND_DEPTH);
    if (floor === MAX_UNBOUND_DEPTH) {
      return this.enterUnbound(100, costKey);
    }
    if (costKey && !canEnterUnbound(c)) {
      UI.log(`<b style="color:#20e0ff">Unbound Exploration</b> requires 1 Abyssal Key (you hold ${keysOf(c)}). Keys drop from high-depth bosses and timed Infinite Endgame completions.`, '#a0f0ff');
      sfx('error');
      return false;
    }

    if (costKey) spendUnboundKey(c);
    if (costKey && hearthPortalActive()) closeHearthPortals();

    const depth = unboundDepth(floor);
    const biome = drawBiome(c, depth);
    const mix = mixPartner(biome);

    if (this._enteringDungeon) return;
    this._enteringDungeon = true;
    if (this.unsealSfxTimer) { clearTimeout(this.unsealSfxTimer); this.unsealSfxTimer = null; }

    LoadingScreen.show({
      title: 'UNBOUND EXPLORATION',
      subtitle: `Floor ${floor} · Hardmode Depth ${depth}`,
      text: `Descending into Unbound Floor ${floor} — ${biome.name}…`,
      progress: 10
    });
    sfx('portal');

    setTimeout(async () => {
      try {
        LoadingScreen.setProgress(25, `Mapping ${biome.name}…`);
        await this.loadLevelArt(biome, mix);
      } catch (e) { console.warn(e); }
      try {
        LoadingScreen.setProgress(50, 'Forging abyssal labyrinth…');
        G.unboundExplorationFloor = floor;
        const preparedCastle = await prepareCastleLayoutForEntry(c, depth, biome);
        this.buildDungeon(depth, biome, mix, false, { preparedCastleLayout: preparedCastle.layout, layoutSeedOverride: preparedCastle.seed });
        const w = G.world;
        LoadingScreen.setProgress(75, 'Summoning inhabitants…');
        await loadArtFor([...w.creatures.map((m) => m.art), ...(w.looks ? w.looks.ids() : [])], true).catch((e) => console.warn(e));
        LoadingScreen.setProgress(90, 'Preparing the veil…');
        await warmLevelArt(w);
        releaseLevelArt(biome, w);
        LoadingScreen.setProgress(100, 'Arrived.');
      } catch (e) {
        console.warn(e);
        G.unboundExplorationFloor = null;
        if (costKey) c.keys = (c.keys || 0) + 1;
        UI.log('The abyss rejected your passage.' + (costKey ? ' Key refunded.' : ''), '#ff8060');
      } finally {
        await LoadingScreen.hide();
        // buildDungeon() already hands the new world and its validated start
        // point to setWorld(), which places and registers the active player.
        // There is no separate spawnPlayer method on the game controller.
        this._enteringDungeon = false;
        this.autosave();
      }
    }, 40);
    return true;
  },

  /** Cleared exit in Unbound Exploration: advance to next floor directly, or offer checkpoint town return */
  unboundExit(world) {
    const floor = world.unboundExploration?.floor || 1;
    const c = G.char;
    const next = floor + 1;
    if (c.unboundExploration) {
      c.unboundExploration.currentFloor = next;
      c.unboundExploration.deepest = Math.max(c.unboundExploration.deepest || 1, next);
    }
    this.autosave();

    if (isUnboundCheckpointFloor(floor)) {
      UI.dialog({
        title: `Unbound Checkpoint: Floor ${floor} Cleared`,
        html: `<p>A resonant checkpoint awakens! Your progress to <b style="color:#20e0ff">Floor ${next}</b> is secured.</p><p class="dim">You may return to town freely or press deeper into the Unbound Depths without spending a key.</p>`,
        closable: true,
        cls: 'portal-choice',
        buttons: [
          { label: 'Cancel' },
          {
            label: 'Return to Town',
            fn: () => {
              sfx('portal');
              this.enterTown();
            }
          },
          {
            label: next === MAX_UNBOUND_DEPTH ? 'Face Velscour Unbound (Floor 100)' : `Descend to Floor ${next}`,
            cls: 'red',
            fn: () => this.enterUnboundExploration(next, false)
          }
        ]
      });
    } else {
      sfx('gate');
      UI.log(`<b style="color:#20e0ff">Unbound Floor ${floor} Cleared.</b> Descending directly to Floor ${next}…`, '#a0f0ff');
      this.enterUnboundExploration(next, false);
    }
  },

  /** Death in Velscour Unbound / Unbound Exploration: back to town; no Defiance, key is spent. */
  unboundDeath(src, info = {}) {
    const c = G.char;
    c.deaths = (c.deaths || 0) + 1;
    G.smiteArmed = false;
    const killer = src ? (src.owner ? src.owner.name : src.name) : null;
    const taunt = selectDeathTaunt(c, src, info, G.world);
    stopMusic();
    this.autosave();
    const w = G.world;
    const isExploration = !!w?.unboundExploration && w?.unboundExploration?.floor < MAX_UNBOUND_DEPTH;
    const floor = w?.unboundExploration?.floor || 100;
    setTimeout(() => {
      deathScreen(w ? w.depth : FINAL_DEPTH, killer, () => {
        const p = G.player;
        p.dead = false; p.buffs = []; p.recompute(); p.hp = p.maxHp; p.mana = p.maxMana;
        this.enterTown();
        if (isExploration) {
          UI.log(`You fell in Unbound Exploration Floor ${floor}. Return to your last reached checkpoint (or use an active Hearthstone portal) with an Abyssal Key.`, '#ffb0a0');
        } else {
          UI.log('Velscour Unbound keeps his throne. An Abyssal Key buys another try.', '#ffb0a0');
        }
      }, { where: isExploration ? `in Unbound Exploration Floor ${floor}` : "on Velscour's throne", taunt });
    }, 1700);
  },

  hudAction(act) {
    switch (act) {
      case 'inventory': toggleInventory(); break;
      case 'character': case 'stats': toggleCharacter(); break;
      case 'skills': toggleTree(); break;
      case 'talents': toggleTalents(); break;
      case 'quest': toggleQuest(); break;
      case 'contact': this.openVelscourContact(); break;
      case 'achievements': toggleLegacy(); break;
      case 'configuration': settingsDialog(); break;
      case 'menu': pauseMenu(); break;
    }
  },

  tickDungeonAffixWorld(w, dt) {
    const p = G.player;
    const active = Array.isArray(w.dungeonAffixes) ? new Set(w.dungeonAffixes) : null;
    if (!active || !active.size || !p || p.dead || w.kind !== 'dungeon') return;

    w.affixElapsed = (w.affixElapsed || 0) + dt;
    w.affixTimers ||= {};
    w.affixFields ||= [];
    w.affixEchoes ||= [];
    w.affixSpawnQueue ||= [];

    if (active.has('corruption')) {
      if (w.affixCorruptionX === undefined) {
        w.affixCorruptionX = p.x;
        w.affixCorruptionY = p.y;
        w.affixCorruptionT = 0;
      }
      const moved = dist2(p.x, p.y, w.affixCorruptionX, w.affixCorruptionY) > 0.16;
      if (moved) {
        w.affixCorruptionT = 0;
        w.affixCorruptionStacks = 0;
        w.affixCorruptionX = p.x;
        w.affixCorruptionY = p.y;
      } else {
        w.affixCorruptionT = (w.affixCorruptionT || 0) + dt;
        if (w.affixCorruptionT >= 2) {
          w.affixCorruptionT -= 2;
          w.affixCorruptionStacks = Math.min(8, (w.affixCorruptionStacks || 0) + 1);
          const damage = p.maxHp * (0.01 + w.affixCorruptionStacks * 0.005);
          hit(null, p, damage, 'shadow', { dot: true, crit: false });
          floatText(p.x, p.y, 30, 'CORRUPTION', '#9b65c8', 9);
        }
      }
    }

    const safePoint = (radius = 5) => {
      for (let i = 0; i < 8; i++) {
        const [x, y] = w.map.randomNear(p.x, p.y, rand(2, radius));
        if (w.map.isFloor(x, y)) return [x, y];
      }
      return [p.x, p.y];
    };
    const pulse = (id, spec) => {
      if (!active.has(id)) return;
      w.affixTimers[id] = (w.affixTimers[id] ?? rand(6, 11)) - dt;
      if (w.affixTimers[id] > 0) return;
      w.affixTimers[id] = rand(spec.interval[0], spec.interval[1]);
      const [x, y] = safePoint(spec.spread || 6);
      const baseDamage = id === 'inferno' ? Math.min(0.12, 0.035 + w.affixElapsed * 0.00025) : spec.damage;
      const el = spec.randomElement ? pick(['fire', 'cold', 'light', 'poison', 'arcane', 'shadow']) : spec.el;
      if (spec.area) {
        w.addHazard(new Area({ src: null, team: 'enemy', affixCatalog: true, affixId: id, x, y, r: spec.radius, dur: spec.duration || 4, tick: 0.6,
          dmg: [p.maxHp * spec.damage, p.maxHp * spec.damage], el, fx: spec.fx || el,
          mode: ['gravity_wells', 'chaos_orbs', 'death_s_pursuit'].includes(id) ? 'cyclone' : 'zone',
          vx: Math.cos(rand(0, Math.PI * 2)), vy: Math.sin(rand(0, Math.PI * 2)),
          heal: !!spec.heal, o: { ...(spec.o || {}), team: 'enemy', dot: true, crit: false, affixStatus: true, affixHazard: true, affixId: id } }));
      } else {
        w.addHazard(new Delayed({ src: null, team: 'enemy', affixCatalog: true, affixId: id, x, y, r: spec.radius, delay: spec.warning || 0.9,
          dmg: p.maxHp * baseDamage * (w.affixSurgeUntil > w.time && w.affixSurgeId === id ? 1.25 : 1), el, fx: spec.fx || 'explosion',
          o: { ...(spec.o || {}), team: 'enemy', crit: false, affixStatus: true, affixHazard: true, affixId: id } }));
      }
      if (spec.log) UI.log(spec.log, spec.color || '#ffc080');
      if (id === 'corrupted_shrines') p.heal(p.maxHp * 0.03);
      if (id === 'unstable_elements' && chance(0.35)) {
        const extra = pick(['fire', 'cold', 'light', 'poison']);
        w.addHazard(new Delayed({ src: null, team: 'enemy', x, y, r: 1.5, delay: 0.65,
          dmg: p.maxHp * 0.04, el: extra, fx: extra, o: { team: 'enemy', crit: false, affixHazard: true, slow: extra === 'cold', burn: extra === 'fire', poison: extra === 'poison' } }));
      }
    };

    // Apply the selected environmental hazards for this dungeon.
    for (const id in DUNGEON_ELEMENTAL_HAZARDS) pulse(id, DUNGEON_ELEMENTAL_HAZARDS[id]);
    for (const id in DUNGEON_ENVIRONMENT_HAZARDS) pulse(id, DUNGEON_ENVIRONMENT_HAZARDS[id]);
    for (const id in DUNGEON_CHAOS_HAZARDS) pulse(id, DUNGEON_CHAOS_HAZARDS[id]);

    // New catalog hazards use the same telegraphed area and impact classes as existing affixes.
    for (const [id, spec] of Object.entries(EXTRA_AFFIX_HAZARDS)) {
      if (!active.has(id)) continue;
      w.affixTimers[id] = (w.affixTimers[id] ?? rand(5, 9)) - dt;
      if (w.affixTimers[id] > 0) continue;
      w.affixTimers[id] = rand(spec.interval[0], spec.interval[1]);
      if ((w.hazards || []).filter((hazard) => hazard.affixCatalog).length >= 12) continue;
      const [x, y] = safePoint(spec.spread || 6);
      const el = spec.randomElement ? pick(['fire', 'cold', 'light', 'poison', 'arcane', 'shadow']) : spec.el;
      const damage = p.maxHp * spec.damage;
      if (spec.area) {
        const createArea = () => w.addHazard(new Area({ src: null, team: 'enemy', affixCatalog: true, affixId: id, x, y, r: spec.radius,
          dur: spec.duration || 4, tick: 0.7, dmg: [damage, damage], el, fx: spec.fx,
          mode: spec.cyclone ? 'cyclone' : 'zone',
          vx: Math.cos(rand(0, Math.PI * 2)), vy: Math.sin(rand(0, Math.PI * 2)),
          heal: !!spec.heal, o: { ...(spec.o || {}), team: 'enemy', dot: true, crit: false, affixStatus: true, affixHazard: true, affixId: id } }));
        w.addHazard(new Delayed({ src: null, team: 'enemy', x, y, r: spec.radius,
          delay: spec.warning || 0.75, dmg: [0, 0], el, fx: spec.fx, o: { team: 'enemy' }, onImpact: createArea }));
      } else {
        w.addHazard(new Delayed({ src: null, team: 'enemy', affixCatalog: true, affixId: id, x, y, r: spec.radius,
          delay: spec.warning || 1, dmg: [damage, damage], el, fx: spec.fx,
          o: { ...(spec.o || {}), team: 'enemy', crit: false, affixStatus: true, affixHazard: true, affixId: id } }));
      }
    }

    if (active.has('arcane_overload')) {
      w.affixOverloadT = (w.affixOverloadT ?? rand(7, 11)) - dt;
      if (w.affixOverloadT <= 0) {
        w.affixOverloadT = rand(7, 11);
        w.addHazard(new Delayed({ src: null, team: 'enemy', x: p.x, y: p.y, r: 1.8, delay: 0.7, dmg: p.maxHp * 0.045, el: 'arcane', fx: 'nova', o: { team: 'enemy', crit: false, affixHazard: true } }));
      }
    }

    if (active.has('temporal_distortion') && (w.affixTimers.temporal_distortion ?? 0) <= 0) {
      w.affixTimers.temporal_distortion = rand(11, 18);
      if (!p.minecartTransportToken) p.status.slow = { t: 1.8, amt: 0.25 };
      for (const m of w.creatures) if (m.team === 'enemy' && !m.dead) m.affixTemporalT = 2;
    }
    if (active.has('unstable_reality') && !p.minecartTransportToken && chance(dt * 0.015)) p.status.slow = { t: 1.2, amt: 0.2 };
    if (active.has('doom_clock')) w.affixDoomMul = Math.min(1.5, 1 + w.affixElapsed * 0.0002);
    if (active.has('coordinated_assault')) {
      w.affixCoordinatedT = (w.affixCoordinatedT || 0) - dt;
      if (w.affixCoordinatedT <= 0) w.affixCoordinatedT = rand(7, 12);
      if (w.affixCoordinatedT < 1.5) w.affixCoordinatedUntil = w.time + 1.5;
    }
    if (active.has('chaos_surge')) {
      w.affixChaosSurgeT = (w.affixChaosSurgeT || 0) - dt;
      if (w.affixChaosSurgeT <= 0) {
        w.affixChaosSurgeT = 60;
        w.affixSurgeId = pick([...active]);
        w.affixSurgeUntil = w.time + 12;
        UI.log('Chaos Surge: one affix grows stronger for a short time.', '#d58cff');
      }
    }
    if (active.has('elemental_roulette')) {
      w.affixRouletteT = (w.affixRouletteT || 0) - dt;
      if (w.affixRouletteT <= 0) {
        w.affixRouletteT = 18;
        const elements = ['fire', 'cold', 'light', 'poison', 'arcane', 'shadow'];
        for (const m of w.creatures) if (m.team === 'enemy' && !m.dead) m.el = pick(elements);
        floatText(p.x, p.y, 48, 'Elements shift!', '#c890ff', 12);
      }
    }
    if (active.has('death_s_pursuit')) pulse('death_s_pursuit', { el: 'shadow', radius: 1.5, damage: 0.045, interval: [4, 6], fx: 'void', area: true, duration: 2, spread: 2 });
    for (let i = w.affixFields.length - 1; i >= 0; i--) {
      const field = w.affixFields[i];
      field.t -= dt;
      field.tickT = (field.tickT || 0) - dt;
      if (field.t <= 0) { w.affixFields.splice(i, 1); continue; }
      if ((field.delayT || 0) > 0) { field.delayT -= dt; continue; }
      if (field.tickT <= 0) {
        field.tickT = field.interval || 0.65;
        if (dist2(p.x, p.y, field.x, field.y) <= field.radius * field.radius) {
          hit(field.src || null, p, field.damage || p.maxHp * 0.025, field.el || 'shadow', { ...(field.o || {}), team: 'enemy', dot: true, crit: false });
          if (field.id === 'cursed_totems') p.affixRemainsT = Math.max(p.affixRemainsT || 0, 4);
          floatText(p.x, p.y, 26, field.label || '!', field.color || '#d080ff', 9, { life: 0.35 });
        }
      }
    }
    for (let i = w.affixEchoes.length - 1; i >= 0; i--) {
      const echo = w.affixEchoes[i];
      echo.t -= dt;
      if (echo.t <= 0) {
        w.affixEchoes.splice(i, 1);
        if (echo.target && !echo.target.dead) hit(echo.src, echo.target, echo.damage, echo.el, { ...(echo.o || {}), dot: true, crit: false });
      }
    }
    for (let i = w.affixSpawnQueue.length - 1; i >= 0; i--) {
      const event = w.affixSpawnQueue[i];
      event.t = (event.t ?? 0) - dt;
      if (event.t > 0) continue;
      w.affixSpawnQueue.splice(i, 1);
      const arch = pick(w.roster || []);
      if (!arch || w.creatures.filter((m) => m.team === 'enemy' && !m.dead).length >= DUNGEON_AFFIX_CONFIG.summons.maxExtraEnemies + 18) continue;
      const [x, y] = w.map.randomNear(event.x ?? p.x, event.y ?? p.y, 2.5);
      const spirit = makeMonster(w, arch, w.biome, depthLevel(w.depth || 1), 'normal', x, y);
      if (spirit) {
        spirit.awake = true; spirit.affixSpawned = true;
        if (event.id === 'vengeful_spirits') spirit.el = 'shadow';
        addEffect(new Ring(spirit.x, spirit.y, 0.12, 1.15, 0.36, event.id === 'vengeful_spirits' ? '#9b62d4' : '#d0c0ff', 2.5));
        w.add(spirit);
      }
    }
    for (let i = w.affixProjectileBursts?.length - 1; i >= 0; i--) {
      const burst = w.affixProjectileBursts[i];
      burst.delayT = (burst.delayT || 0) - dt;
      if (burst.delayT > 0) continue;
      w.affixProjectileBursts.splice(i, 1);
      for (let n = 0; n < burst.count; n++) {
        w.addHazard(new Projectile({ src: null, team: 'enemy', x: burst.x, y: burst.y,
          ang: n / burst.count * Math.PI * 2, speed: burst.speed, range: burst.range, fx: burst.fx,
          el: burst.el, dmg: burst.damage, o: { team: 'enemy', crit: false, affixHazard: true } }));
      }
    }
    if (w.affixCorpseMarkers) {
      for (const marker of w.affixCorpseMarkers) marker.t -= dt;
      w.affixCorpseMarkers = w.affixCorpseMarkers.filter((marker) => marker.t > 0);
    }

    // Reinforcement affixes add bounded waves selected from the current dungeon roster.
    const spawnPulse = {
      endless_horde: [18, 28, 2, 'normal'], necromantic_ritual: [22, 32, 1, 'normal'],
      demonic_portals: [20, 31, 2, 'champion'], broodmother: [18, 26, 1, 'normal'],
      shadow_clones: [19, 28, 1, 'normal'], swarm_infestation: [14, 21, 3, 'normal'],
      bone_legion: [22, 34, 2, 'normal'], infernal_invasion: [20, 30, 2, 'champion'],
      elemental_convergence: [19, 29, 1, 'normal'], reinforced_packs: [24, 34, 3, 'normal'],
      doppelgangers: [24, 36, 1, 'champion'], swarming: [18, 28, 2, 'normal'],
      summoning_bosses: [18, 28, 2, 'normal'], double_champions: [22, 34, 2, 'champion'], elite_reinforcements: [20, 32, 1, 'champion'], haunted_grounds: [21, 32, 1, 'normal'], unstable_rifts: [18, 28, 1, 'normal'],
      ambushing: [20, 30, 1, 'normal'], living_dungeon: [22, 34, 1, 'normal'],
    };
    let enemies = w.creatures.filter((m) => m.team === 'enemy' && !m.dead).length;
    for (const [id, [lo, hi, count, rank]] of Object.entries(spawnPulse)) {
      if (!active.has(id) || enemies >= DUNGEON_AFFIX_CONFIG.summons.maxExtraEnemies + 18) continue;
      w.affixSpawnTimers ||= {};
      w.affixSpawnTimers[id] = (w.affixSpawnTimers[id] ?? rand(lo, hi)) - dt;
      if (w.affixSpawnTimers[id] > 0) continue;
      w.affixSpawnTimers[id] = rand(lo, hi);
      for (let n = 0; n < count && enemies < DUNGEON_AFFIX_CONFIG.summons.maxExtraEnemies + 18; n++) {
        const arch = pick(w.roster || []);
        if (!arch) break;
        const [x, y] = safePoint(8);
        const m = makeMonster(w, arch, w.biome, depthLevel(w.depth || 1), rank, x, y);
        if (!m) continue;
        enemies++;
        m.awake = true;
        m.affixSpawned = true;
        if (id === 'shadow_clones') { m.scale *= 0.7; m.maxHp *= 0.45; m.hp = m.maxHp; }
        const portalColor = id.includes('bone') || id.includes('necromantic') ? '#c8d8d8' :
          id.includes('infernal') || id.includes('demonic') ? '#ff6430' :
          id.includes('swarm') || id.includes('brood') ? '#9aca42' :
          id.includes('shadow') || id.includes('haunted') || id.includes('rift') ? '#a65fe0' : '#d4a8ff';
        addEffect(new Ring(x, y, 0.12, 1.1, 0.36, portalColor, 2.5));
        w.add(m);
      }
      if (id === 'demonic_portals' || id === 'infernal_invasion') floatText(p.x, p.y, 68, 'Portal opens', '#e03030', 12);
    }

    // New defensive affixes reuse the same capped shield and ring feedback as existing guardian affixes.
    if (active.has('barrier')) {
      w.affixTimers.barrier = (w.affixTimers.barrier ?? 1) - dt;
      if (w.affixTimers.barrier <= 0) {
        w.affixTimers.barrier = 7;
        for (const m of w.creatures) if (m.team === 'enemy' && !m.dead) {
          m.affixShieldT = 3; m.affixShield = 0.2;
          addEffect(new Ring(m.x, m.y, 0.45, 1.0, 0.24, '#8feaff', 2));
        }
      }
    }
    if (active.has('elemental_resistance')) {
      w.affixTimers.elemental_resistance = (w.affixTimers.elemental_resistance ?? 4) - dt;
      if (w.affixTimers.elemental_resistance <= 0) {
        w.affixTimers.elemental_resistance = 7;
        for (const m of w.creatures) if (m.team === 'enemy' && !m.dead && m.affixElementalRes) {
          m.affixElementalResBonus = Math.min(0.4, (m.affixElementalResBonus || 0.25) + 0.05);
          m.res ||= {};
          m.res[m.affixElementalRes] = (m.res[m.affixElementalRes] || 0) + 0.05;
          const color = { fire: '#ff7040', cold: '#8feaff', light: '#d8e8ff', poison: '#8bd24a' }[m.affixElementalRes] || '#d8b080';
          addEffect(new Ring(m.x, m.y, 0.35, 0.85, 0.2, color, 2));
        }
      }
    }
    if (active.has('protective_aura')) {
      w.affixTimers.protective_aura = (w.affixTimers.protective_aura ?? 2) - dt;
      if (w.affixTimers.protective_aura <= 0) {
        w.affixTimers.protective_aura = 6;
        for (const elite of w.creatures) if (elite.team === 'enemy' && !elite.dead && ['champion', 'unique', 'elite', 'boss'].includes(elite.rank)) {
          for (const ally of w.query(elite.x, elite.y, 5, (m) => m.team === 'enemy' && !m.dead)) {
            ally.affixShieldT = 3; ally.affixShield = Math.max(ally.affixShield || 0, 0.15);
            addEffect(new Ring(ally.x, ally.y, 0.3, 0.72, 0.2, '#c18dff', 1.8));
          }
        }
      }
    }

    // Guardian spirits grant short, periodically refreshed shields to nearby enemies.
    if (active.has('guardian_spirits')) {
      w.affixTimers.guardian_spirits = (w.affixTimers.guardian_spirits ?? 0) - dt;
      if (w.affixTimers.guardian_spirits <= 0) {
        w.affixTimers.guardian_spirits = rand(7, 11);
        for (const m of w.creatures) if (m.team === 'enemy' && !m.dead && dist2(m.x, m.y, p.x, p.y) < 12 * 12) {
          m.affixShieldT = 4;
          m.affixShield = 0.25;
          addEffect(new Ring(m.x, m.y, 0.7, 1.45, 0.3, '#8feaff', 2));
        }
      }
    }
    if (active.has('guardian_shield') && w.boss && !w.boss.dead) {
      w.affixTimers.guardian_shield = (w.affixTimers.guardian_shield ?? 3) - dt;
      if (w.affixTimers.guardian_shield <= 0) {
        w.affixTimers.guardian_shield = rand(8, 12);
        w.boss.affixShieldT = 4;
        w.boss.affixShield = 0.35;
        addEffect(new Ring(w.boss.x, w.boss.y, 0.7, 1.8, 0.36, '#8feaff', 3));
        floatText(w.boss.x, w.boss.y, 70, 'GUARDIAN SHIELD', '#8feaff', 11);
      }
    }

    // Movement affixes teleport enemies to valid nearby floor tiles.
    if (active.has('teleporting') || active.has('blink_strike') || active.has('boss_teleportation')) {
      const movement = DUNGEON_AFFIX_CONFIG.enemyMovement;
      for (const m of w.creatures) {
        if (!canReceiveMovementAffix(m)) continue;
        m.dungeonTeleportT = (m.dungeonTeleportT ?? rand(...movement.teleportInitial)) - dt;
        const d2 = dist2(m.x, m.y, p.x, p.y);
        if (m.dungeonTeleportT > 0 || d2 <= movement.minDistance ** 2 || d2 >= movement.maxDistance ** 2) continue;
        let [x, y] = safePoint(movement.nearPlayerRadius);
        if (active.has('blink_strike')) {
          const bx = p.x - Math.cos(p.facing || 0) * 1.3;
          const by = p.y - Math.sin(p.facing || 0) * 1.3;
          if (w.map.isFloor(bx, by)) [x, y] = [bx, by];
        }
        if (w.map.isFloor(x, y)) {
          addEffect(new Ring(m.x, m.y, 0.1, 0.8, 0.24, '#bd82ff', 2));
          m.x = x; m.y = y;
          addEffect(new Ring(x, y, 0.1, 1.05, 0.3, '#bd82ff', 2.5));
        }
        m.dungeonTeleportT = rand(...movement.teleportRepeat);
      }
    }
    if (active.has('unstable_bosses') && w.boss && !w.boss.dead) {
      pulse('unstable_bosses', { randomElement: true, radius: 2.4, damage: 0.08, interval: [9, 14], fx: 'explosion', spread: 5 });
    }
    for (const m of w.creatures) if (m.affixShieldT > 0) {
      m.affixShieldT -= dt;
      if (m.affixShieldT <= 0) { m.affixShieldT = 0; m.affixShield = 0; }
    }

    // A guardian shield is a temporary damage reduction, not a permanent change to enemy stats.
    for (const m of w.creatures) if (m.affixShieldT > 0) {
      m.affixShieldT -= dt;
      if (m.affixShieldT <= 0) { m.affixShieldT = 0; m.affixShield = 0; }
    }

    // Thunderstorm marks the strike area, then sends a visible lightning bolt into it.
    if (active.has('thunderstorm')) {
      const storm = DUNGEON_AFFIX_CONFIG.thunderstorm;
      w.affixStormT = (w.affixStormT ?? rand(...storm.initialDelay)) - dt;
      if (w.affixStormT <= 0) {
        const x = p.x + rand(-3, 3), y = p.y + rand(-3, 3);
        w.addHazard(new Delayed({
          src: null, team: 'enemy', x, y, r: storm.radius, delay: storm.warningSeconds,
          dmg: p.maxHp * storm.damageFraction, el: 'light', fx: 'lightning',
          o: { team: 'enemy', crit: false },
          onImpact: () => addEffect(Bolt(x, y, 220, x, y, 0, '#a8ccff', 0.28, 6)),
        }));
        w.affixStormT = rand(...storm.repeatDelay) + storm.warningSeconds;
        UI.log('A storm gathers. Move out of the marked lightning strike.', '#8feaff');
      }
    }

    // Global player curses tick independently of the visual hazard loop.
    if (active.has('cursed_blood')) {
      w.affixTimers.cursed_blood = (w.affixTimers.cursed_blood ?? 8) - dt;
      if (w.affixTimers.cursed_blood <= 0) {
        w.affixTimers.cursed_blood = 8;
        hit(null, p, p.maxHp * DUNGEON_AFFIX_CONFIG.playerCurses.damageFraction, 'blood', { dot: true, crit: false });
      }
    }
    if (active.has('resource_drain') && w.nearestHostile('player', p.x, p.y, 9)) {
      p.mana = Math.max(0, p.mana - Math.max(1, p.maxMana * 0.004 * dt));
      if (p.rage !== undefined && p.rage > 0) p.rage = Math.max(0, p.rage - 4 * dt);
    }

  },

  // ------------------------------------------------------------ frame
  update(dt) {
    const w = G.world, p = G.player;
    if (!w || !p) return;
    const ui = UI;
    if (!ui.modal) {
      if (input.consume('KeyI')) toggleInventory();
      if (input.consume('KeyC')) toggleCharacter();
      if (input.consume('KeyK')) toggleTree();
      if (input.consume('KeyT')) toggleTalents();
      if (input.consume('KeyQ')) toggleQuest();
      if (input.consumeAction('legacy')) this.hudAction('achievements');
      if (input.consumeAction('velscourContact')) this.hudAction('contact');
      if (input.consume('KeyH')) useHearth();
      if (input.consume('F1')) helpDialog();
      if (input.consume('KeyG')) unleashMadness();
      if (input.consume('KeyF')) toggleSmite();
      if (input.consume('Tab') || input.consume('KeyM')) G.showAutomap = !G.showAutomap;
      if (input.consume('Escape')) {
        if (G.smiteArmed) G.smiteArmed = false;
        else if (ui.anyOpen()) ui.closeAll();
        else if (G.showAutomap) G.showAutomap = false;
        else pauseMenu();
      }
    } else if (input.consume('Escape')) {
      const top = UI.screensEl.lastElementChild;
      if (top && top.querySelector('.dialog-box')) top.dispatchEvent(new PointerEvent('pointerdown'));
    }
    const pauseMenus = G.settings.pauseMenus !== false && w.kind === 'dungeon' && ui.anyOpen();
    G.paused = ui.modal || pauseMenus || !!(G.critterTutorial && G.critterTutorial.tutorialRendered);
    Cine.update(G.paused ? 0 : dt);
    if (G.cine && !G.paused) {   // a cut scene (game/cinema.js): no input, no monster thinks; the scene's actors move
      input.endFrame();
      cineTick(w, dt);
      // Previously seen scenes may play at 20x when the explicit skip preference is off.
      for (let i = 1; i < CINE_FAST && Cine.fast && G.cine && G.world === w; i++) { G.time += dt; Cine.update(dt); cineTick(w, dt); }
    } else {
      // Hit-stop is legacy impact feedback. Do not suspend the whole simulation
      // while it counts down: qualifying critical hits can recur every update in
      // dense combat, turning a brief pause into sustained slow motion while RAF
      // rendering continues normally. Keep the timer decaying for compatibility,
      // but always advance gameplay by the real frame delta below.
      if (G.hitStop > 0) G.hitStop = Math.max(0, G.hitStop - dt);
      if (!G.paused && G.hearthSuspendedWorld !== w) {
        controls.update(dt);
        // A click may have taken the hero through a portal: the world he left stops here, or its rules run on
        // him in the new one (the Breach's wards put him back at his last Breach spot, off the edge of town: a black town)
        if (G.world !== w) return;
        w.update(dt);
        if (G.world !== w) return;
        const profiling = developerRecordingActive();
        const eventsStart = profiling ? profileStart() : 0;
        this.tickDungeonAffixWorld(w, dt);
        worldObjectsTick(w, dt);
        tickScenarioRuntime(w, dt);
        if (w.map.c3struct && !w.map.sky) castle3dTick(w, dt);
        ambushTick(w, dt);
        if (w.kind === 'town') townTick(w, dt);
        else if (!w.sky && !w.seaRun) happeningsTick(w, dt);
        else eventImpsTick(w, dt);
        if (w.kind !== 'town') dungeonEventTick(w, dt);
        if (w.heresy) heresyTick(w, dt); // the Heresies as monsters appear, the Legion's hellgates (game/heresies.js; the Breach has no happenings tick)
        madnessTick(dt);
        hearthTick(dt);
        spectateTick(w, dt); // gilded critters, the SMITE reticle (game/spectate.js)
        footsteps(p, w.kind === 'town' ? 'dirt' : STEP_SURFACE[w.biome && w.biome.id] || 'stone');
        Meter.tick(dt);
        if (profiling) profileRecord('events', profileEnd(eventsStart));
      } else {
        input.endFrame();
      }
    }
    // The clock starts on the first playable update as a safety net in case a
    // nonstandard entry path bypasses enterDungeon's loading-screen handoff.
    if (G.world === w && w.endgameRun && !w.endgameRun.startedAt && !w.endgameRun.complete && !G.paused && !G.cine) this.startEndgameRunClock(w);
    if (G.world === w && w.endgameRun?.startedAt && !w.endgameRun.complete) {
      const timer = tickEndgameRun(w.endgameRun, endgameClockNow(), !!G.paused || !!G.cine);
      if (timer.justExpired) {
        UI.log('<b style="color:#ff8a70">The completion time has expired.</b> You may finish the dungeon, but this run cannot award a key, unlock a depth or grant timed awards.', '#ffab8f');
        this.autosave();
      }
      if (timer.complete) this.checkEndgameCompletion(w);
    }
    const hearthRunWorld = G.world?.kind === 'town' ? getActiveHearth()?.dungeonWorld : null;
    const phobosWorld = G.world === w && w.phobosExpedition ? w
      : hearthRunWorld?.phobosExpedition && G.char?.phobosExpedition?.active === hearthRunWorld.phobosExpedition ? hearthRunWorld : null;
    if (phobosWorld && G.char?.phobosExpedition?.active === phobosWorld.phobosExpedition) {
      const run = phobosWorld.phobosExpedition, inTown = G.world !== phobosWorld, now = performance.now();
      const timer = tickPhobosExpedition(run, now, !!G.paused || !!G.cine);
      const root = document.getElementById('phobos-expedition-timer');
      const clock = document.getElementById('phobos-expedition-clock');
      if (root) root.classList.toggle('hidden', inTown || !!G.paused || !!G.cine);
      if (clock) clock.textContent = run.status === 'grace'
        ? `RETURN IN ${Math.max(1, Math.ceil((Number(run.graceRemainingMs) || 0) / 1000))}`
        : `${Math.floor(run.remainingMs / 60000)}:${String(Math.floor(run.remainingMs / 1000) % 60).padStart(2, '0')}`;
      for (const threshold of timer.warnings) UI.log(`<b style="color:#e2c5ff">${threshold === 300000 ? 'Five minutes' : threshold === 60000 ? 'One minute' : 'Ten seconds'} remain in the Phobos Expedition.</b>`, '#d9b7ff');
      if (timer.expired) {
        if (inTown) {
          run.conclusionReason = 'timer-expired';
          closeHearthPortals();
          this.finalizePhobosExpedition(run, phobosWorld);
          UI.centerMsg('PHOBOS EXPEDITION ENDED', 'The expedition timer expired while you were in town. Your collected rewards are preserved.', 4.5);
        } else {
        run.conclusionReason = 'timer-expired';
        run.graceRemainingMs = PHOBOS_EXPEDITION.completionGraceMs;
        run.expiredAt = now;
        run.gracePlayerPosition = [G.player.x, G.player.y];
        for (const enemy of phobosWorld.creatures) if (enemy.team === 'enemy' && !enemy.dead) { enemy.noLoot = true; enemy.awake = false; enemy.targetable = false; enemy.aggro = null; }
        for (const hazard of phobosWorld.hazards || []) if (hazard.team === 'enemy') hazard.dead = true;
        for (const effect of phobosWorld.effects || []) if (effect.team === 'enemy') effect.dead = true;
        UI.centerMsg('PHOBOS EXPEDITION ENDED', 'Returning to town in 5 seconds. Nearby eligible loot can still be recovered.', 4.9);
        UI.log('<b style="color:#ffb98f">The Phobos Expedition has ended.</b> Returning to town in 5 seconds; nearby eligible loot remains recoverable.', '#ffb98f');
        }
      }
      if (!inTown && run.status === 'grace' && Array.isArray(run.gracePlayerPosition)) {
        [G.player.x, G.player.y] = run.gracePlayerPosition;
        G.player.path = null; G.player.moveTarget = null; G.player.attackTarget = null;
      }
      if (now - (run.checkpointAt || 0) >= 5000) { run.checkpointAt = now; this.autosave(); }
      if (timer.graceFinished) {
        if (inTown) { closeHearthPortals(); this.finalizePhobosExpedition(run, phobosWorld); }
        else { run.concluding = true; phobosWorld.phobosExpedition.concluding = true; this.enterTown(false, { phobosConclude: true }); }
      }
    }
    if (!G.cine) camera.follow(p.x, p.y, dt);
    camera.update(dt);
    if (!!G.cine !== hudCine) { hudCine = !!G.cine; HUD.show(!hudCine); }
    if (G.hurtFlash > 0) G.hurtFlash = Math.max(0, G.hurtFlash - dt * 2.5);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 3.5);
    const hudStart = developerRecordingActive() ? profileStart() : 0;
    HUD.update(dt);
    if (hudStart) profileRecord('ui', profileEnd(hudStart));
    saveT += dt;
    if (saveT > 30) this.autosave();
  },

  render() {
    const w = G.world;
    if (!w) return;
    renderWorld(G.ctx, w);
    if (G.showAutomap) {
      const automapStart = developerRecordingActive() ? profileStart() : 0;
      const W = G.W * G.dpr, H = G.H * G.dpr;
      if (!automapCanvas || automapCanvas.width !== W || automapCanvas.height !== H) automapCanvas = makeCanvas(W, H);
      drawMinimap(w, 0, automapCanvas, true);
      const ctx = G.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, H);
      // The terrain layer carries the user's transparency; draw markers at full strength above the dimmed world.
      ctx.drawImage(automapCanvas, 0, 0);
      if (automapStart) profileRecord('automap', profileEnd(automapStart));
    }
  },
};

export { Monster, CLASSES, fmtInt, randi };
