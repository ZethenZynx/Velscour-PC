import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

class MemoryStorage {
  data = new Map();
  writes = 0;
  getItem(key) { return this.data.has(String(key)) ? this.data.get(String(key)) : null; }
  setItem(key, value) { this.writes++; this.data.set(String(key), String(value)); }
  removeItem(key) { this.data.delete(String(key)); }
  key(index) { return [...this.data.keys()][index] ?? null; }
  get length() { return this.data.size; }
}
globalThis.localStorage = new MemoryStorage();
localStorage.setItem('velscour_saves_v1', JSON.stringify([{ id:'legacy-test-ranger', classId:'ranger', level:20, cleared:[1], skills:{} }]));
localStorage.setItem('velscour_legacy_v1', JSON.stringify({ version:1, stats:{'combat.kills':7}, discoveries:{awards:[],creatures:[],environments:[]} }));

const [{ G }, data, awards, monsters, skills, biomes, legacy] = await Promise.all([
  import('../../src/state.js'),
  import('../../src/data/legacy-achievements.mjs'),
  import('../../src/data/endgame-awards.js'),
  import('../../src/data/bestiary.js'),
  import('../../src/data/skills.js'),
  import('../../src/data/biomes.js'),
  import('../../src/game/legacy.mjs?legacy-regression'),
]);
const { legacyAwardCriteria, LEGACY_AWARD_CRITERIA_COUNT } = await import('../../src/data/legacy-award-criteria.mjs');
const { sharedIconAsset, sharedIconAssetForText, sharedIconFamilyForKey, sharedLegacyIconAsset, sharedInfernalMarkIcon, stampedIconAssetURL, INFERNAL_MARK_ICON_FAMILY, LEGACY_CATEGORY_ICON_FAMILY, SHARED_ICON_FAMILIES } = await import('../../src/data/shared-icon-library.mjs');
const { GAME_BUILD_ID } = await import('../../src/data/build-version.js');
const { INFERNAL_UPGRADES } = await import('../../src/data/infernalupgrades.js');
const { TREASURE_IMPS, IMP_SPRITE_PATH } = await import('../../src/data/treasureimps.js');
const { createDefaultLayoutState, normalizeLayoutEntry, migrateLegacyNotificationPosition } = await import('../../src/ui/ui-layout.mjs');
const { LEGACY_ACHIEVEMENTS: entries, LEGACY_CATEGORIES: categories, LEGACY_CREATURES: creatures, LEGACY_ENVIRONMENTS: environments } = data;

assert.ok(entries.length >= 1500, `expected substantial achievements, got ${entries.length}`);
assert.equal(new Set(entries.map((entry) => entry.id)).size, entries.length, 'achievement IDs must be unique');
assert.deepEqual([...new Set(entries.map((entry) => entry.points))].sort((a,b)=>a-b), [5,10,25,50,100,250]);
assert.equal(categories.length, 16);
assert.equal(awards.AWARD_REGISTRY.length, 283);
assert.equal(LEGACY_AWARD_CRITERIA_COUNT, 283, 'each registered Dungeon Award must have an earning criteria definition');
for (const award of awards.AWARD_REGISTRY) assert.ok(legacyAwardCriteria(award).trim().length > 20, `award criteria missing for ${award.id}`);
assert.equal(new Set(creatures.map((entry) => entry.id)).size, creatures.length);
assert.ok(creatures.some((entry) => entry.treasureImp), 'Treasure Imp variants must be in the Bestiary registry');
assert.ok(environments.length > 100);
assert.equal(Object.keys((await import('../../src/data/classes.js')).CLASSES).length, 19);
assert.ok(monsters.BESTIARY.length > 1000);
assert.ok(Object.keys(skills.SKILLS).length > 100);
for (const entry of entries) {
  assert.ok(entry.name && entry.description && entry.requirement.stat && entry.requirement.target > 0, `incomplete definition ${entry.id}`);
  if (entry.icon) assert.ok(existsSync(resolve(process.cwd(), entry.icon)), `missing icon ${entry.icon} for ${entry.id}`);
  assert.ok(entry.requirement.target <= 5 || !/simultaneously/i.test(entry.description), `unattainable simultaneous requirement ${entry.id}`);
}

for (const family of SHARED_ICON_FAMILIES) {
  for (let rank = 1; rank <= 9; rank++) assert.ok(existsSync(resolve(`src/../${sharedIconAsset(family, rank).split('?')[0]}`)), `shared ${family} artwork rank ${rank} exists`);
}
assert.ok(sharedIconAsset('fire', 5).endsWith(`?v=${GAME_BUILD_ID}`), 'dynamic shared icon paths carry the exact Pages cache stamp');
assert.ok(stampedIconAssetURL('assets/test.png').endsWith(`?v=${GAME_BUILD_ID}`), 'dynamic asset paths use the same deployed build identity');
for (const upgrade of INFERNAL_UPGRADES) {
  if (upgrade.id === 'impHunter' || upgrade.id === 'impFortune') {
    assert.ok(existsSync(resolve(`src/../${IMP_SPRITE_PATH('treasure')}`)), `Treasure Imp reward icon exists for ${upgrade.id}`);
    continue;
  }
  const icon = sharedInfernalMarkIcon(upgrade.id);
  assert.ok(icon, `Infernal Marks upgrade ${upgrade.id} has curated shared artwork`);
  assert.ok(existsSync(resolve(`src/../${icon.split('?')[0]}`)), `Infernal Marks artwork exists for ${upgrade.id}`);
}
for (const [category, family] of Object.entries(LEGACY_CATEGORY_ICON_FAMILY)) {
  assert.ok(SHARED_ICON_FAMILIES.includes(family), `Legacy category ${category} maps to a supported shared family`);
  assert.ok(existsSync(resolve(`src/../${sharedIconAsset(family, 5).split('?')[0]}`)), `Legacy category art exists for ${category}`);
}
assert.ok(Object.values(INFERNAL_MARK_ICON_FAMILY).every((family) => SHARED_ICON_FAMILIES.includes(family)), 'all curated Marks icon families exist');
for (const imp of TREASURE_IMPS) assert.ok(existsSync(resolve(`src/../${IMP_SPRITE_PATH(imp.id)}`)), `Bestiary and Marks reuse the actual ${imp.name} art`);
assert.equal(sharedIconAssetForText('Shrine of Might grants fire damage'), sharedIconAsset('fire', 5));
assert.equal(sharedIconAssetForText('Shrine of Fortitude increases maximum health'), sharedIconAsset('defense', 5));
assert.equal(sharedIconAssetForText('Greed increases gold acquisition'), sharedIconAsset('gold', 5));
assert.equal(sharedIconAssetForText('Critical strike chance'), sharedIconAsset('critical', 5));
assert.equal(sharedIconAssetForText('A treasure chest reward'), sharedIconAsset('treasure', 5));
assert.equal(sharedIconAssetForText('Fire and Lightning damage'), '', 'ambiguous elemental text falls back to its dedicated artwork');
assert.equal(sharedIconAssetForText('Poison resistance'), '', 'no unrelated award artwork is substituted for poison-specific art');
assert.equal(sharedIconAssetForText('Lightning resistance'), '', 'lightning keeps its dedicated existing icon renderer');
assert.equal(sharedIconFamilyForKey('critical chance'), 'critical');
assert.ok(sharedLegacyIconAsset(entries.find((entry) => entry.requirement.stat === 'combat.damage.fire'))?.includes('/fire/'));
assert.equal(sharedLegacyIconAsset(entries.find((entry) => entry.requirement.stat === 'combat.damage.light')), '', 'lightning damage does not receive unrelated physical or fire art');
const requirementKeys = entries.map((entry) => `${entry.requirement.stat}|${entry.requirement.target}`);
assert.equal(new Set(requirementKeys).size, requirementKeys.length, 'duplicate requirement/target pairs must be reviewed and avoided');
assert.ok(!entries.some((entry) => /master ten skills|six skills|six simultaneously/i.test(`${entry.name} ${entry.description}`)));

const untouchedLayout = createDefaultLayoutState();
untouchedLayout.profiles.default.layouts['legacy-notification'] = normalizeLayoutEntry({ x: .5, y: .16 });
assert.equal(migrateLegacyNotificationPosition(untouchedLayout), true, 'the historical untouched Legacy position should migrate');
assert.equal(untouchedLayout.profiles.default.layouts['legacy-notification'].x, null);
assert.equal(untouchedLayout.profiles.default.layouts['legacy-notification'].y, null);
const customLayout = createDefaultLayoutState();
customLayout.profiles.default.layouts['legacy-notification'] = normalizeLayoutEntry({ x: .35, y: .44 });
assert.equal(migrateLegacyNotificationPosition(customLayout), false, 'custom Legacy positions must be preserved');
assert.equal(customLayout.profiles.default.layouts['legacy-notification'].x, .35);
assert.equal(customLayout.profiles.default.layouts['legacy-notification'].y, .44);

legacy.initLegacy();
G.char = { id:'legacy-test-ranger', classId:'ranger', level:20, skills:{}, equip:{} };
legacy.recordLegacyEvent('level', { level:20, classId:'ranger' });
legacy.recordLegacyEvent('campaignDepthClear', { depth:1, classId:'ranger' });
assert.equal(legacy.legacyStatsSnapshot()['class.ranger.level'],20);
assert.equal(legacy.legacyStatsSnapshot()['campaign.depth.1'],1, 'verified save history should migrate');

const firstCastleFloor=biomes.CASTLE_VELSCOUR_ENDGAME_BIOMES[0];
legacy.recordLegacyEvent('environmentEnter',{environmentId:firstCastleFloor.id,castleFloor:firstCastleFloor.castleFloorSelection});
assert.equal(legacy.legacyStatsSnapshot()[`castle.velscour.floor.${firstCastleFloor.castleFloorSelection}`]||0,0,'entering a Castle floor must not count as completing it');
legacy.recordLegacyEnvironmentCompletion(firstCastleFloor.id);
assert.equal(legacy.legacyStatsSnapshot()[`castle.velscour.floor.${firstCastleFloor.castleFloorSelection}`],1,'a completed Castle floor records its unique Legacy entry');
const firstCastleKeep=biomes.CASTLE_KEEP_ENDGAME_BIOMES[0];
legacy.recordLegacyEnvironmentCompletion(firstCastleKeep.id);
assert.equal(legacy.legacyStatsSnapshot()['castle.keep.variants'],1,'Castle Keep collection advances only from a completed variant');
assert.equal(legacy.legacyAchievementProgress(entries.find((entry)=>entry.id===`explore.complete.${firstCastleKeep.id}`)).complete,true);
legacy.recordLegacyEvent('townVisit',{townId:'town'});
legacy.recordLegacyEvent('townInteraction',{npcId:'merchant'});
legacy.recordLegacyEvent('townVisit',{townId:'act2_town'});
assert.equal(legacy.legacyStatsSnapshot()['towns.uniqueVisited'],2,'NPC interactions cannot be mistaken for additional town visits');

const rangerSkills = Object.keys(skills.SKILLS).filter((id) => id.startsWith('ranger.')).slice(0,5);
G.char.skills = Object.fromEntries(rangerSkills.map((id) => [id, skills.MAX_SKILL_LEVEL]));
legacy.recordLegacySkillState(G.char);
assert.ok(legacy.legacyAchievementProgress(entries.find((entry)=>entry.id==='mastery.skills.simultaneous.5')).complete);
G.char.skills = {};
legacy.recordLegacySkillState(G.char);
assert.ok(legacy.legacyAchievementProgress(entries.find((entry)=>entry.id==='mastery.skills.simultaneous.5')).complete, 'earned simultaneous mastery remains permanent after respec');

const eventRun = 'legacy-test-endgame-run';
legacy.recordLegacyEvent('endgameComplete', { runId:eventRun, depth:110, greed:0, timed:true, expired:false, rank:10, lastSeconds:12 });
legacy.recordLegacyEvent('endgameComplete', { runId:eventRun, depth:110, greed:0, timed:true, expired:false, rank:10, lastSeconds:12 });
legacy.recordLegacyEvent('affixClear', { runId:eventRun, affixes:['burrowing'] });
assert.equal(legacy.legacyStatsSnapshot()['endgame.clears'],1,'one completed run must count once');
assert.equal(legacy.legacyStatsSnapshot()['endgame.rank10.count'],1);
assert.equal(legacy.legacyStatsSnapshot()['affixes.clearedRuns'],1,'two different completion hooks from the same run must both be recorded');

const eventId = 'treasure_goblin_invasion';
legacy.recordLegacyEvent('eventComplete',{ eventId, runId:'legacy-event-1' });
legacy.recordLegacyEvent('eventComplete',{ eventId, runId:'legacy-event-1' });
legacy.recordLegacyEvent('eventComplete',{ eventId, runId:'legacy-event-2' });
assert.equal(legacy.legacyStatsSnapshot()['events.completed'],2,'different successful runs of the same event both count');
assert.equal(legacy.legacyStatsSnapshot()[`events.type.${eventId}`],1);

const awardId = awards.AWARD_REGISTRY[0].id;
legacy.recordLegacyAward(awardId);
legacy.recordLegacyAward(awardId);
assert.equal(legacy.legacyAwardRecord(awardId).lifetimeCount,2);
assert.equal(legacy.legacyAchievementProgress(entries.find((entry)=>entry.id===`award.${awardId}`)).complete,true,'award collection points only unlock once');

legacy.recordLegacyEvent('damageDealt',{element:'fire',amount:10000});
assert.ok(legacy.legacyAchievementProgress(entries.find((entry)=>entry.id==='combat.damage.fire.10000')).complete);
assert.equal(legacy.legacyStatsSnapshot()['combat.damage.fire'],10000);

await new Promise((resolveWait)=>setTimeout(resolveWait,350));
const saved = JSON.parse(localStorage.getItem('velscour_legacy_v1'));
assert.ok(saved?.earned?.length > 0 && saved?.stats?.['campaign.depth.1'] === 1,'progress persists to its account-wide record');
assert.ok(localStorage.getItem('velscour_legacy_migration_backup_v1') !== null,'existing Legacy data is backed up before migration');
assert.equal(saved.stats['combat.kills'],7,'existing account-wide stats remain intact');
const overall = legacy.legacyCategorySummary();
assert.equal(overall.count, entries.length);
assert.equal(overall.points, entries.reduce((sum, entry)=>sum+entry.points,0));
const writesBeforeDamageBurst=localStorage.writes;
for(let i=0;i<10000;i++)legacy.recordLegacyEvent('damageDealt',{element:'phys',amount:1});
assert.equal(localStorage.writes,writesBeforeDamageBurst,'combat bursts must not synchronously write storage on every hit');
await new Promise((resolveWait)=>setTimeout(resolveWait,350));
assert.equal(localStorage.writes,writesBeforeDamageBurst+1,'combat event bursts are coalesced into one deferred save');
console.log(`Legacy regression checks passed: ${entries.length} achievements, ${overall.points.toLocaleString()} available points, ${creatures.length} creature records, ${environments.length} environments, 283 award criteria, 283 awards.`);
