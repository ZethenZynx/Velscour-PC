import { G, saveSettings } from '../state.js';
import { SKILLS as SKILL_REGISTRY, MAX_SKILL_LEVEL } from '../data/skills.js';
import { CLASSES } from '../data/classes.js';
import { LEGACY_ACHIEVEMENTS, LEGACY_ACHIEVEMENT_BY_ID, LEGACY_CATEGORIES, LEGACY_AWARD_IDS, LEGACY_CREATURES, LEGACY_ENVIRONMENTS } from '../data/legacy-achievements.mjs';
import { wornSets } from '../data/relics.js';
import { removeRetiredHeirloomLegacyProgress } from '../data/equipment-migrations.mjs';

const KEY = 'velscour_legacy_v1';
const BACKUP_KEY = 'velscour_legacy_migration_backup_v1';
const FORMAT_VERSION = 1;
const KNOWN_STATS = new Set(LEGACY_ACHIEVEMENTS.map((entry) => entry.requirement.stat));
function knownStat(id) {
  return KNOWN_STATS.has(id) || /^clearDepth\.\d+$/.test(id) || /^towns\.[a-z0-9_]+$/.test(id)
    || /^towns\.npc\.[a-z0-9_-]+$/.test(id)
    || /^events\.type\.[a-z0-9_-]+$/.test(id)
    || /^campaign\.depth\.\d+$/.test(id) || /^class\.[a-z0-9_-]+\.campaign\.depth\.\d+$/.test(id)
    || /^class\.[a-z0-9_-]+\.(?:campaignComplete|campaign\.depths|endgame\.(?:entered|timed|reachedDepth)|depth|rank10(?:\.greed5)?|fiveMastered|aptitude\.spent|greed\.[0-5])$/.test(id)
    || /^class\.[a-z0-9_-]+\.campaign\.act\.[1-4]$/.test(id)
    || /^bestiary\.(kills|familyKills)\.[a-z0-9_-]+$/.test(id)
    || /^shrines\.[a-z0-9_-]+$/.test(id) || /^altars\.[a-z0-9_-]+$/.test(id)
    || /^castle\.velscour\.floor\.\d+$/.test(id) || /^castle\.keep\.[a-z0-9_-]+$/.test(id)
    || /^deathTaunt\.[a-z0-9_-]+$/.test(id) || /^campaign\.phobos\.[a-z0-9_-]+$/.test(id);
}
const ACHIEVEMENTS_BY_STAT = new Map();
for (const achievement of LEGACY_ACHIEVEMENTS) {
  const stat = achievement.requirement.stat;
  if (!ACHIEVEMENTS_BY_STAT.has(stat)) ACHIEVEMENTS_BY_STAT.set(stat, []);
  ACHIEVEMENTS_BY_STAT.get(stat).push(achievement);
}

function blankLegacy() {
  return { version:FORMAT_VERSION, earned:[], stats:{}, discoveries:{awards:[],creatures:[],environments:[]}, awardEarnedCounts:{}, processedRuns:[], recent:[], notificationQueue:[], migrated:false, migrationSummary:null };
}
function safeIds(value, allowed = null) {
  return Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === 'string' && (!allowed || allowed.has(id))))] : [];
}
function normalizeLegacy(value) {
  const out = blankLegacy();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  out.version = FORMAT_VERSION;
  // Keep earned identifiers even if a future content revision retires their
  // definition; the account's historical unlocks are never erased.
  out.earned = safeIds(value.earned);
  out.stats = {};
  if (value.stats && typeof value.stats === 'object' && !Array.isArray(value.stats)) {
    for (const [id, amount] of Object.entries(value.stats)) if (knownStat(id) && Number.isFinite(Number(amount))) out.stats[id] = Math.max(0, Number(amount));
  }
  out.discoveries = {
    awards:safeIds(value.discoveries?.awards, new Set(LEGACY_AWARD_IDS)),
    creatures:safeIds(value.discoveries?.creatures, new Set(LEGACY_CREATURES.map((entry) => entry.id))),
    environments:safeIds(value.discoveries?.environments, new Set(LEGACY_ENVIRONMENTS.map((entry) => entry.id))),
  };
  for (const id of LEGACY_AWARD_IDS) out.awardEarnedCounts[id] = Math.max(0, Math.floor(Number(value.awardEarnedCounts?.[id]) || 0));
  out.processedRuns = safeIds(value.processedRuns).slice(-2048);
  out.recent = safeIds(value.recent, new Set(out.earned)).slice(-100);
  out.notificationQueue = safeIds(value.notificationQueue, new Set(out.earned)).slice(-100);
  removeRetiredHeirloomLegacyProgress(out);
  out.migrated = !!value.migrated;
  out.migrationSummary = value.migrationSummary && typeof value.migrationSummary === 'object' ? value.migrationSummary : null;
  return out;
}

let cache = null, saveTimer = 0, listenersBound = false, earnedIndex = new Set(), creatureIndex = new Set(), awardIndex = new Set(), environmentIndex = new Set(), masteredArchIndex = new Set(), impDefeatIndex = new Set();
let gameEventsBound = false;
function persistNow() {
  if (!cache || typeof localStorage === 'undefined') return false;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
  try { localStorage.setItem(KEY, JSON.stringify(cache)); return true; }
  catch (error) { console.warn('Legacy progress could not be saved; in-memory progress is retained.', error); return false; }
}
function persistSoon() {
  // Preserve a single deferred write while combat events arrive in bursts.
  // Rescheduling a timeout for every damage tick would add avoidable work.
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = 0; persistNow(); }, 300);
}
function ensureLegacyBackup() {
  try {
    if (localStorage.getItem(BACKUP_KEY)) return;
    const prior = localStorage.getItem(KEY);
    if (prior != null) localStorage.setItem(BACKUP_KEY, JSON.stringify({ version:1, savedAt:Date.now(), raw:prior }));
  } catch (error) { console.warn('Legacy migration backup could not be written.', error); }
}

function bumpStat(id, amount = 1, mode = 'add', notify = true) {
  if (!knownStat(id)) return 0;
  const old = Math.max(0, Number(cache.stats[id]) || 0);
  const next = Math.max(0, mode === 'max' ? Math.max(old, Number(amount) || 0) : mode === 'set' ? Number(amount) || 0 : old + (Number(amount) || 0));
  if (next === old) return 0;
  cache.stats[id] = next;
  for (const entry of ACHIEVEMENTS_BY_STAT.get(id) || []) {
    if (next >= entry.requirement.target && !earnedIndex.has(entry.id)) unlock(entry.id, notify);
  }
  return next - old;
}
function setStat(id, value, notify = true) {
  if (!knownStat(id)) return 0;
  const old = Math.max(0, Number(cache.stats[id]) || 0), next = Math.max(0, Number(value) || 0);
  if (old === next) return 0;
  cache.stats[id] = next;
  for (const entry of ACHIEVEMENTS_BY_STAT.get(id) || []) if (next >= entry.requirement.target && !earnedIndex.has(entry.id)) unlock(entry.id, notify);
  return next - old;
}
function unlock(id, notify = true) {
  const entry = LEGACY_ACHIEVEMENT_BY_ID[id];
  if (!entry || earnedIndex.has(id)) return false;
  cache.earned.push(id);
  earnedIndex.add(id);
  cache.recent.push(id); if (cache.recent.length > 100) cache.recent.splice(0, cache.recent.length - 100);
  if (notify && G.settings?.legacyNotifications !== false) {
    cache.notificationQueue.push(id); if (cache.notificationQueue.length > 100) cache.notificationQueue.shift();
  }
  if (notify && G.settings?.legacyNotifications !== false && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('velscour-legacy-unlock', { detail:{ id } }));
  }
  persistSoon();
  return true;
}
function maxStat(id, value, notify = true) { return bumpStat(id, value, 'max', notify); }

function migrateVerifiableFacts() {
  if (cache.migrated) return false;
  ensureLegacyBackup();
  let credited = 0;
  try {
    const saves = JSON.parse(localStorage.getItem('velscour_saves_v1') || '[]');
    if (Array.isArray(saves)) for (const hero of saves) {
      if (!hero || !LEGACY_CLASSES.has(hero.classId)) continue;
      const classId = hero.classId, level = Math.max(1, Math.min(100, Math.floor(Number(hero.level) || 1)));
      credited += maxStat(`class.${classId}.level`, level, false);
      credited += maxStat('character.level', level, false);
      const savedClears=Array.isArray(hero.cleared)?hero.cleared:Object.keys(hero.cleared||{}).filter((depth)=>hero.cleared[depth]).map(Number);
      const clearedDepths=new Set(savedClears.map(Number).filter((depth)=>Number.isInteger(depth)&&depth>=1&&depth<=100));
      for(const depth of clearedDepths){credited+=maxStat(`campaign.depth.${depth}`,1,false);credited+=maxStat(`class.${classId}.campaign.depth.${depth}`,1,false);}
      credited+=maxStat('campaign.depths.completed',Object.keys(cache.stats).filter((id)=>/^campaign\.depth\.\d+$/.test(id)&&cache.stats[id]>=1).length,false);
      credited+=maxStat(`class.${classId}.campaign.depths`,clearedDepths.size,false);
      if(clearedDepths.size===100)credited+=maxStat(`class.${classId}.campaignComplete`,1,false);
      if (hero.skills && typeof hero.skills === 'object') {
        const ranked = Object.entries(hero.skills).filter(([id, rank]) => id.startsWith(`${classId}.`) && Number(rank) >= MAX_SKILL_LEVEL);
        for (const [skillId] of ranked) credited += bumpStat(`skill.mastered.${skillId}`, 1, 'max', false);
        const fullyRanked = Object.entries(hero.skills).filter(([id, rank]) => id.startsWith(`${classId}.`) && Number(rank) >= MAX_SKILL_LEVEL).length;
        credited += maxStat(`class.${classId}.fiveMastered`, fullyRanked >= 5 ? 1 : 0, false);
      }
      for (let act=1;act<=4;act++) {
        const depth=act*25;
        if (clearedDepths.has(depth)) {
          credited += maxStat(`campaign.act.${act}`,1,false);
          credited += maxStat(`class.${classId}.act.${act}`,1,false);
          credited += maxStat(`campaign.finale.${depth}`,1,false);
          credited += maxStat(`class.${classId}.finale.${depth}`,1,false);
        }
      }
      const access = Math.max(Number(hero.endgameHighestUnlockedDepth)||0, Number(hero.depth)||0, Number(hero.deepest)||0);
      if (access > 100 && (hero.cleared?.[100] || hero.endgameHighestUnlockedDepth > 100)) {
        credited += maxStat(`class.${classId}.endgame.entered`,1,false);
      }
      // Only verifiable facts are restored from character saves. Inventory does
      // not reveal historical kills, gold, or other lifetime events.
      for (const awardId of hero.endgameAwardIds || []) if (LEGACY_AWARD_IDS.includes(awardId)) {
        if (!awardIndex.has(awardId)) { cache.discoveries.awards.push(awardId); awardIndex.add(awardId); }
        credited += maxStat(`award.${awardId}.earned`,1,false);
      }
      const equippedItems = Object.values(hero.equip || {}).filter((item) => item?.type === 'gear');
      for (const item of [...equippedItems, ...(hero.bag || []), ...(hero.stash || [])]) {
        if (item?.type !== 'gear') continue;
        const tier = Math.max(1,Math.min(20,Math.floor(Number(item.equipmentTier ?? item.tier ?? 1))));
        credited += maxStat(`equipment.tier.${tier}.obtained`,1,false);
        if (equippedItems.includes(item)) credited += maxStat(`equipment.tier.${tier}.equipped`,1,false);
      }
    }
  } catch (error) { console.warn('Legacy verified-history migration skipped unreadable saves.', error); }
    const classLevels=Object.keys(cache.stats).filter((id)=>/^class\.[a-z0-9_-]+\.level$/.test(id)&&cache.stats[id]>0).map((id)=>cache.stats[id]);
    for(const threshold of [25,50,75,100])credited+=maxStat(`classes.level${threshold}`,classLevels.filter((level)=>level>=threshold).length,false);
    const classActs=[1,2,3,4].map((act)=>Object.keys(cache.stats).filter((id)=>new RegExp(`^class\\.[a-z0-9_-]+\\.campaign\\.act\\.${act}$`).test(id)&&cache.stats[id]>=1).length);
    for(let act=1;act<=4;act++)credited+=maxStat(`campaign.act.${act}.classes`,classActs[act-1],false);
    for(const stat of ['classes.endgame.entered','classes.endgame.timed','classes.rank10']){
      const suffix=stat==='classes.endgame.entered'?'.endgame.entered':stat==='classes.endgame.timed'?'.endgame.timed':'.rank10';
      const count=Object.keys(cache.stats).filter((id)=>id.startsWith('class.')&&id.endsWith(suffix)&&cache.stats[id]>=1).length;
      credited+=maxStat(stat,count,false);
    }
  cache.migrated = true;
  cache.migrationSummary = { version:1, credited, completedAt:Date.now() };
  persistNow();
  return true;
}
// The class registry is authoritative. A future class with temporarily empty
// skill data must still participate in save migration and account totals.
const LEGACY_CLASSES = new Set(Object.keys(CLASSES));
const LEGACY_TOWN_IDS = new Set(['town','act2_town','bellmourn','tessariel_keep']);

export function initLegacy() {
  if (cache) return cache;
  ensureLegacyBackup();
  try { cache = normalizeLegacy(JSON.parse(localStorage.getItem(KEY) || 'null')); }
  catch (error) {
    const raw = localStorage.getItem(KEY);
    try { if (raw != null && !localStorage.getItem(BACKUP_KEY)) localStorage.setItem(BACKUP_KEY, JSON.stringify({ version:1, savedAt:Date.now(), raw })); } catch {}
    cache = blankLegacy();
    console.warn('A damaged Legacy record was preserved before starting a clean progress record.', error);
  }
  earnedIndex = new Set(cache.earned); creatureIndex = new Set(cache.discoveries.creatures);
  awardIndex = new Set(cache.discoveries.awards); environmentIndex = new Set(cache.discoveries.environments);
  masteredArchIndex = new Set([...LEGACY_ARCHES].filter((arch)=>Number(cache.stats[`bestiary.familyKills.${arch}`])>=500));
  impDefeatIndex = new Set(LEGACY_CREATURES.filter((entry)=>entry.treasureImp&&Number(cache.stats[`loot.imp.${entry.id.replace(/^treasure_imp_/, '')}`])>0).map((entry)=>entry.id.replace(/^treasure_imp_/,'')));
  migrateVerifiableFacts();
  if (!listenersBound && typeof window !== 'undefined') {
    listenersBound = true;
    window.addEventListener('pagehide', persistNow);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistNow(); });
  }
  return cache;
}
export function bindLegacyGameEvents() {
  if (gameEventsBound || !G.ui?.onLog) return false;
  G.ui.onLog((_text, _color, meta) => {
    const data=meta?.data||{};
    switch(meta?.category) {
      case 'experience.levelUp': recordLegacyEvent('level',{level:data.level}); break;
      case 'combat.critical': recordLegacyEvent('criticalHit'); break;
      case 'combat.damageReceived': recordLegacyEvent('damageTaken',{amount:data.amount}); break;
      case 'combat.status': if ((data.effects||[]).includes('Stun') || (data.effects||[]).includes('stun')) recordLegacyEvent('stun'); break;
      case 'loot.gold': recordLegacyEvent('goldEarned',{amount:data.amount}); break;
    }
  });
  gameEventsBound = true;
  return true;
}
const state = () => cache || initLegacy();

export function legacySnapshot() {
  const data = state();
  return { version:data.version, earned:[...data.earned], stats:{...data.stats}, discoveries:{awards:[...data.discoveries.awards],creatures:[...data.discoveries.creatures],environments:[...data.discoveries.environments]}, awardEarnedCounts:{...data.awardEarnedCounts}, recent:[...data.recent], pendingNotifications:[...data.notificationQueue] };
}
export function legacyAchievementProgress(entry) {
  const data = state(), value = Math.max(0,Number(data.stats[entry?.requirement?.stat])||0), target = Math.max(1,Number(entry?.requirement?.target)||1);
  return { value, target, complete:data.earned.includes(entry?.id), pct:Math.min(1,value/target) };
}
export function legacyCategorySummary(categoryId = null) {
  const data = state(), rows = categoryId ? LEGACY_ACHIEVEMENTS.filter((entry) => entry.category === categoryId) : LEGACY_ACHIEVEMENTS;
  let points=0, earnedPoints=0, earnedCount=0;
  for (const entry of rows) { points += entry.points; if (data.earned.includes(entry.id)) { earnedPoints += entry.points; earnedCount++; } }
  return { points, earnedPoints, earnedCount, count:rows.length, percent:points ? earnedPoints/points*100 : 0 };
}
export function legacyCategoryRows() { return LEGACY_CATEGORIES.map((category) => ({...category,...legacyCategorySummary(category.id)})); }
export function legacyAwardRecord(awardId) {
  const data=state();
  return { discovered:data.discoveries.awards.includes(awardId), lifetimeCount:data.awardEarnedCounts[awardId]||0 };
}
export function legacyCreatureRecord(creatureId) {
  const data=state(), discovered=data.discoveries.creatures.includes(creatureId), kills=Number(data.stats[`bestiary.kills.${creatureId}`])||0;
  return { discovered, kills, mastery:kills>=1000?'Master':kills>=500?'Expert':kills>=100?'Experienced':kills>=25?'Familiar':discovered?'Discovered':'Unknown', progress:kills>=1000?1:kills>=500?(kills-500)/500:kills>=100?(kills-100)/400:kills>=25?(kills-25)/75:kills/25 };
}
export function pendingLegacyNotifications() { return [...state().notificationQueue]; }
export function acknowledgeLegacyNotification(id) {
  const data=state(), index=data.notificationQueue.indexOf(id);
  if (index<0) return false;
  data.notificationQueue.splice(index,1); persistNow(); return true;
}
export function acknowledgeLegacyMigrationSummary() {
  const data=state(); if (!data.migrationSummary) return null;
  const summary=data.migrationSummary; data.migrationSummary=null; persistNow(); return summary;
}
export function setLegacyNotificationsEnabled(enabled) { G.settings.legacyNotifications=!!enabled; saveSettings(); }
export function legacyStatsSnapshot() { return {...state().stats}; }

export function recordLegacyEvent(type, data = {}) {
  const legacy=state(), amount=Math.max(0,Number(data.amount)||1), cls=String(data.classId||G.char?.classId||'');
  const rawEventKey=String(data.eventKey||data.runId||data.eventId||'');
  const eventKey=rawEventKey?`${type}:${rawEventKey}`:'';
  if (eventKey && legacy.processedRuns.includes(eventKey)) return false;
  // Previous builds stored some run IDs without an event type. Recognize those
  // records for the three run-completion hooks while keeping different hooks
  // in the same run independent (for example endgame completion + affix clears).
  const oldRunKey=String(data.runId||'');
  if (oldRunKey && ((type==='endgameComplete'&&legacy.processedRuns.includes(`endgame:${oldRunKey}`))
    || ((type==='unboundComplete'||type==='eventComplete')&&legacy.processedRuns.includes(oldRunKey)))) return false;
  if (eventKey) { legacy.processedRuns.push(eventKey); if (legacy.processedRuns.length>2048) legacy.processedRuns.splice(0,legacy.processedRuns.length-2048); }
  let changed=false;
  const inc=(id,n=1)=>{ changed=!!bumpStat(id,n,'add',true)||changed; };
  const max=(id,n)=>{ changed=!!maxStat(id,n,true)||changed; };
  switch(type) {
    case 'level': {
      const level=Math.max(1,Math.min(100,Math.floor(Number(data.level)||1)));
      max('character.level',level); if (cls) max(`class.${cls}.level`,level);
      const classes=Object.entries(legacy.stats).filter(([id,value])=>id.startsWith('class.')&&id.endsWith('.level')&&value>0);
      for (const threshold of [25,50,75,100]) max(`classes.level${threshold}`,classes.filter(([,value])=>value>=threshold).length);
      break;
    }
    case 'campaignEnter': max('campaign.firstDungeon',1); break;
    case 'skillInvest': inc('character.skills.invested',amount); break;
    case 'skillMastered': if (data.skillId && cls) { max(`skill.mastered.${data.skillId}`,1); max('mastery.skills.mastered',Object.keys(legacy.stats).filter((id)=>id.startsWith('skill.mastered.')&&legacy.stats[id]>=1).length); } break;
    case 'fiveSkillsMastered': if (cls && data.count>=5) max(`class.${cls}.fiveMastered`,1); break;
    case 'aptitude': if (cls) { max(`character.aptitude.max`,Number(data.spent)||amount); max(`class.${cls}.aptitude.spent`,Number(data.spent)||amount); } break;
    case 'campaignAct': {
      const act=Math.max(1,Math.min(4,Math.floor(Number(data.act)||1)));
      max(`campaign.act.${act}`,1); if (cls) max(`class.${cls}.act.${act}`,1);
      max('campaign.acts.completed',Object.keys(legacy.stats).filter((id)=>id.startsWith('campaign.act.')&&legacy.stats[id]>=1).length);
      const classesForAct=Object.keys(legacy.stats).filter((id)=>/^class\.[a-z0-9_-]+\.campaign\.act\.[1-4]$/.test(id)&&id.endsWith(`.campaign.act.${act}`)&&legacy.stats[id]>=1).length;
      max(`campaign.act.${act}.classes`,classesForAct);
      break;
    }
    case 'campaignBoss': {
      inc('campaign.bosses',1); const depth=Number(data.depth);
      if ([25,50,75,100].includes(depth)) { max(`campaign.finale.${depth}`,1); if (cls) max(`class.${cls}.finale.${depth}`,1); }
      break;
    }
    case 'campaignDepthClear': {
      const depth=Math.floor(Number(data.depth)||0);
      if(depth<1||depth>100)return false;
      max(`campaign.depth.${depth}`,1);
      const cleared=Object.keys(legacy.stats).filter((id)=>/^campaign\.depth\.\d+$/.test(id)&&legacy.stats[id]>=1).length;
      max('campaign.depths.completed',cleared);
      if(cls){
        const prefix=`class.${cls}.campaign.depth.`; max(`${prefix}${depth}`,1);
        const classDepths=Object.keys(legacy.stats).filter((id)=>id.startsWith(prefix)&&legacy.stats[id]>=1).length;
        max(`class.${cls}.campaign.depths`,classDepths);
        if(data.characterCampaignComplete) max(`class.${cls}.campaignComplete`,1);
        const completeClasses=Object.keys(legacy.stats).filter((id)=>/^class\.[a-z0-9_-]+\.campaignComplete$/.test(id)&&legacy.stats[id]>=1).length;
        max('campaign.classes.completed',completeClasses);
      }
      break;
    }
    case 'endgameEnter': {
      if (cls) max(`class.${cls}.endgame.entered`,1);
      const depth=Math.floor(Number(data.depth)||0); if(depth>100&&!data.unbound) { max('endgame.reachedDepth',depth); if(cls) max(`class.${cls}.endgame.reachedDepth`,depth); }
      max('classes.endgame.entered',Object.keys(legacy.stats).filter((id)=>/^class\.[a-z0-9_-]+\.endgame\.entered$/.test(id)&&legacy.stats[id]>=1).length);
      break;
    }
    case 'endgameComplete': {
      if (data.runId && legacy.processedRuns.includes(`endgame:${data.runId}`)) return false;
      if (data.runId) { legacy.processedRuns.push(`endgame:${data.runId}`); if (legacy.processedRuns.length>2048) legacy.processedRuns.shift(); }
      const timedSuccess=!!data.timed&&!data.expired&&Number(data.rank)>0;
      inc('endgame.clears',1); if (timedSuccess) inc('endgame.timedClears',1);
      max('endgame.depth',Number(data.depth)||0);
      if(Number(data.rank)>0) max('endgame.bestRank',Number(data.rank));
      const greed=Math.max(0,Math.min(5,Math.floor(Number(data.greed)||0)));
      inc(`endgame.greed.${greed}.count`,1); if (timedSuccess) max(`endgame.greed.${greed}`,1);
      if (data.expired) inc('endgame.expiredClears',1);
      if (timedSuccess && data.rank===10) { inc('endgame.rank10.count',1); inc(`endgame.rank10.greed.${greed}`,1); inc('endgame.rank10.streak',1); }
      else setStat('endgame.rank10.streak',0);
      if(timedSuccess)max(`endgame.greed.${greed}.timed`,1);
      max('secret.greedLevelsCompleted',Object.keys(legacy.stats).filter((id)=>/^endgame\.greed\.[0-5]\.timed$/.test(id)&&legacy.stats[id]>=1).length);
      if (cls) {
        if(timedSuccess)inc(`class.${cls}.endgame.timed`,1);
        max(`class.${cls}.depth`,Number(data.depth)||0); max(`class.${cls}.greed.${greed}`,1);
        if (timedSuccess && data.rank===10) { inc(`class.${cls}.rank10`,1); if (greed===5) inc(`class.${cls}.rank10.greed5`,1); }
        max('classes.endgame.timed',Object.keys(legacy.stats).filter((id)=>/^class\.[a-z0-9_-]+\.endgame\.timed$/.test(id)&&legacy.stats[id]>=1).length);
        max('classes.rank10',Object.keys(legacy.stats).filter((id)=>/^class\.[a-z0-9_-]+\.rank10$/.test(id)&&legacy.stats[id]>=1).length);
      }
      if (data.environmentId) recordLegacyEnvironmentCompletion(data.environmentId);
      for (const awardId of data.awards||[]) recordLegacyAward(awardId);
      if (Number(data.healthRatio)<=0.05) inc('secret.lowHealthDungeonClear',1);
      if (timedSuccess && data.lastSeconds>=0 && data.lastSeconds<3) inc('secret.lastSecondClears',1);
      if (data.noHit) inc('secret.noHitClears',1);
      if (greed===5 && data.expired) inc('secret.expiredGreed5',1);
      if (greed===5 && timedSuccess && data.rank===10) inc('secret.fiveGreedPerfect',1);
      if (data.runId) {
        const depthStat=`clearDepth.${Math.max(1,Math.floor(Number(data.depth)||1))}`;
        const old=Number(legacy.stats[depthStat])||0;
        inc(depthStat,1);
        if (old<3 && old+1>=3) inc('secret.repeatedDepthClears',1);
      }
      if (Number(data.depth)>=1000) max('secret.depth1000',1);
      if (data.unboundUnlocked) max('secret.unboundEntered',1);
      break;
    }
    case 'award': return recordLegacyAward(data.awardId);
    case 'creatureDefeat': {
      const ids=new Set(); if (data.artId && LEGACY_CREATURE_IDS.has(data.artId)) ids.add(data.artId);
      if (data.creatureId && LEGACY_CREATURE_IDS.has(data.creatureId)) ids.add(data.creatureId);
      for (const id of ids) {
        const stat=`bestiary.kills.${id}`;
        inc(stat,1);
        if (!creatureIndex.has(id)) { legacy.discoveries.creatures.push(id); creatureIndex.add(id); inc('bestiary.discoveredCount',1); max(`bestiary.discovered.${id}`,1); if(creatureIndex.size===LEGACY_CREATURES.length)max('secret.allCreatures',1); }
      }
      if (data.arch && LEGACY_ARCHES.has(data.arch)) {
        const familyKills=Number(legacy.stats[`bestiary.familyKills.${data.arch}`])||0;
        inc(`bestiary.familyKills.${data.arch}`,1);
        if(familyKills<500&&familyKills+1>=500&&!masteredArchIndex.has(data.arch)){masteredArchIndex.add(data.arch);max('bestiary.masteredCount',masteredArchIndex.size);}
      }
      if (data.rank==='champion') inc('combat.champions',1);
      if (data.rank==='unique') inc('combat.uniques',1);
      if (data.rank==='boss') { inc('combat.bosses',1); }
      if (data.rank==='nemesis') inc('combat.nemeses',1);
      inc('combat.kills',1); if (data.treasureImpId) inc(`loot.imp.${data.treasureImpId}`,1);
      if (data.treasureImpId) inc('loot.imps',1);
      if (data.rank==='boss' && Number(data.healthRatio)>0 && Number(data.healthRatio)<=0.1) inc('secret.bossesLowHealth',1);
      if(data.treasureImpId&&!impDefeatIndex.has(data.treasureImpId)){impDefeatIndex.add(data.treasureImpId);if(impDefeatIndex.size>=LEGACY_IMP_COUNT)max('secret.allImps',1);}
      break;
    }
    case 'playerDeath': inc('survival.deaths',1); if (data.mimic) inc('secret.mimicDeaths',1); break;
    case 'mimicReveal': inc('secret.mimics.opened',1); break;
    case 'environmentEnter': {
      const id=String(data.environmentId||'');
      if (id && LEGACY_ENVIRONMENT_IDS.has(id) && !legacy.discoveries.environments.includes(id)) {
        legacy.discoveries.environments.push(id); environmentIndex.add(id); inc(`exploration.discovered.${id}`,1); inc('exploration.discoveries',1);
        if(environmentIndex.size>=LEGACY_ENVIRONMENT_IDS.size)max('secret.allEnvironments',1);
      }
      if (data.unbound) inc('unbound.entered',1);
      if (data.townId) {
        max(`towns.${data.townId}`,1);
        max('towns.uniqueVisited',Object.keys(legacy.stats).filter((key)=>key.startsWith('towns.')&&key!=='towns.uniqueVisited'&&legacy.stats[key]).length);
      }
      break;
    }
    case 'environmentComplete': {
      completeEnvironment(String(data.environmentId||''));
      if (data.unbound) inc('unbound.clears',1);
      if (data.phobosVariant) {
        max(`campaign.phobos.${data.phobosVariant}`,1);
        max('campaign.phobosVariants',Object.keys(legacy.stats).filter((key)=>key.startsWith('campaign.phobos.')&&key!=='campaign.phobosVariants'&&legacy.stats[key]).length);
      }
      break;
    }
    case 'campaignBreach': {
      const act=Math.max(1,Math.min(4,Math.floor(Number(data.act)||0)));
      if(act>=1&&act<=4)max(`campaign.breach.act.${act}`,1);
      max('campaign.breaches',Object.keys(legacy.stats).filter((id)=>/^campaign\.breach\.act\.[1-4]$/.test(id)&&legacy.stats[id]>=1).length);
      break;
    }
    case 'eventComplete': {
      inc('events.completed',1);
      if(data.eventId==='endless_siege')inc('events.endlessSiege',1);
      if(data.eventId)max(`events.type.${data.eventId}`,1);
      break;
    }
    case 'tierAcquire': if (data.tier) inc(`equipment.tier.${Math.floor(data.tier)}.obtained`,1); inc('loot.equipmentCollected',1); break;
    case 'tierEquip': if (data.tier) max(`equipment.tier.${Math.floor(data.tier)}.equipped`,1); if (data.fullLoadout&&data.loadoutTier) max(`equipment.loadout.${Math.floor(data.loadoutTier)}`,1); break;
    case 'chestOpen': inc('loot.chestsOpened',1); if (data.completionChest) inc('endgame.chestsOpened',1); break;
    case 'completionChest': if (data.itemCount>=10) inc('endgame.tenItemChests',1); if (data.currentTierItem) inc('endgame.currentTierChestGear',1); break;
    case 'potionUse': if (data.potionId) { inc(`survival.potion.${data.potionId}`,1); max(`survival.potion.bestRank.${data.potionId}`, Math.max(1, Math.min(20, Number(data.rank) || 1))); } inc('survival.potionsUsed',1); break;
    case 'orbCollected': {
      const orbType=String(data.orbType||'');
      if(!['health','mana','rejuvenation','fury'].includes(orbType))break;
      inc(`loot.orbs.${orbType}`,amount);
      max(`loot.orbs.${orbType}.bestRank`,Math.max(1,Math.min(20,Math.floor(Number(data.rank)||1))));
      break;
    }
    case 'criticalHit': inc('combat.criticalHits',1); break;
    case 'damageDealt': {
      const element=String(data.element||'phys');
      if(['phys','fire','cold','light','poison','acid','shadow','arcane','astral','blood','crystal','holy','sonic'].includes(element))inc(`combat.damage.${element}`,amount);
      break;
    }
    case 'stun': inc('combat.stuns',1); break;
    case 'goldEarned': inc('economy.goldEarned',amount); break;
    case 'shrine': inc('shrines.totalActivated',1); if (data.shrineId) { inc(`shrines.${data.shrineId}`,1); max(`shrines.unique.${data.shrineId}`,1); } break;
    case 'altar': inc('shrines.totalActivated',1); if (data.altarId) { inc(`altars.${data.altarId}`,1); max(`altars.unique.${data.altarId}`,1); } break;
    case 'affixClear': {
      const affixes=[...new Set((data.affixes||[]).filter((id)=>LEGACY_AFFIX_IDS.has(id)))];
      const heresies=[...new Set((data.heresies||[]).filter((id)=>LEGACY_HERESY_IDS.has(id)))];
      for (const id of affixes) max(`affixes.cleared.${id}`,1);
      for (const id of heresies) max(`heresies.cleared.${id}`,1);
      if (affixes.length||heresies.length) inc('affixes.clearedRuns',1);
      break;
    }
    case 'townInteraction': inc('towns.interactions',Math.max(1,Number(data.amount)||1)); if(data.npcId)max(`towns.npc.${data.npcId}`,1); break;
    case 'townVisit': {
      const townId=String(data.townId||'');
      if (LEGACY_TOWN_IDS.has(townId)) {
        max(`towns.${townId}`,1);
        const count=[...LEGACY_TOWN_IDS].filter((id)=>legacy.stats[`towns.${id}`]>=1).length;
        max('towns.uniqueVisited',count);
      }
      break;
    }
    case 'itemSold': inc('economy.itemsSold',amount); break;
    case 'covenantComplete': if(data.covenantId){max(`equipment.covenant.${data.covenantId}`,1);max('equipment.setsCompleted',Number(data.setsCompleted)||1);} break;
    case 'damageTaken': if (data.amount>0) max('secret.tookDamage',1); break;
    case 'impEscape': inc('secret.impEscapes',1); break;
    case 'deathTaunt': if (data.tauntId) { max(`deathTaunt.${data.tauntId}`,1); max('deathTaunts.unique',Object.keys(legacy.stats).filter((id)=>id.startsWith('deathTaunt.')&&legacy.stats[id]).length); } break;
    case 'reliquaryGold': max('economy.reliquary.max',Number(data.amount)||0); break;
    case 'jewelBoxRows': max('equipment.jewelBoxRows',Number(data.rows)||0); break;
    case 'equipmentSet': if (data.completed) max('equipment.setsCompleted',Number(data.count)||1); break;
    case 'equipmentSlots': if(data.complete)max('equipment.slotsFilled',1); break;
    case 'unboundComplete': {
      if (data.runId && legacy.processedRuns.includes(`unbound:${data.runId}`)) return false;
      if (data.runId) { legacy.processedRuns.push(`unbound:${data.runId}`); if(legacy.processedRuns.length>2048)legacy.processedRuns.splice(0,legacy.processedRuns.length-2048); }
      inc('unbound.clears',1); if (data.environmentId) completeEnvironment(String(data.environmentId));
      break;
    }
    case 'phobosExpeditionEnter':
      max('secret.unboundEntered', 1);
      inc('phobos.expeditions.entered', 1);
      inc('phobos.keysSpent', Math.max(0, Math.floor(Number(data.keyCount) || 0)));
      if (Number(data.keyCount) === 5) inc('phobos.fiveKeyRuns', 1);
      break;
    case 'phobosExpeditionComplete': {
      if (data.runId && legacy.processedRuns.includes(`phobos:${data.runId}`)) return false;
      if (data.runId) { legacy.processedRuns.push(`phobos:${data.runId}`); if (legacy.processedRuns.length > 2048) legacy.processedRuns.splice(0, legacy.processedRuns.length - 2048); }
      inc('unbound.clears', 1);
      inc('phobos.expeditions.completed', 1);
      if (data.environmentId) completeEnvironment(String(data.environmentId));
      break;
    }
    case 'phobosExpeditionProgress': {
      const key = String(data.stat || '');
      if (['chests','imps','gilded','enemies','gold','equipment','gems','sigils','tiles'].includes(key))
        inc(`phobos.${key}`, Math.max(0, Number(data.amount) || 0));
      break;
    }
    case 'phobosExpeditionFullClear': max('phobos.fullClear', 1); break;
    case 'campaignFacts': {
      const acts=Object.keys(legacy.stats).filter((id)=>id.startsWith('campaign.act.')&&legacy.stats[id]>=1).length;
      max('campaign.acts.completed',acts);
      if (data.phobosVariant) max(`campaign.phobos.${data.phobosVariant}`,1);
      break;
    }
  }
  persistSoon();
  return changed;
}
const LEGACY_CREATURE_IDS = new Set(LEGACY_CREATURES.map((entry) => entry.id));
const LEGACY_ARCHES = new Set(LEGACY_CREATURES.map((entry)=>entry.arch).filter(Boolean));
const LEGACY_ENVIRONMENT_IDS = new Set(LEGACY_ENVIRONMENTS.map((entry) => entry.id));
const LEGACY_IMP_COUNT = LEGACY_CREATURES.filter((entry)=>entry.treasureImp).length;
const LEGACY_CASTLE_KEEP_IDS = new Set(LEGACY_ENVIRONMENTS.filter((entry)=>entry.id.startsWith('castle_keep_')).map((entry)=>entry.id));
const LEGACY_CASTLE_FLOORS = new Map(LEGACY_ENVIRONMENTS.filter((entry)=>Number.isInteger(entry.castleFloorSelection)).map((entry)=>[entry.id,entry.castleFloorSelection]));
const LEGACY_CASTLE_KEEP_COUNT = LEGACY_CASTLE_KEEP_IDS.size;
const LEGACY_AFFIX_IDS = new Set(LEGACY_ACHIEVEMENTS.filter((entry)=>entry.affixId).map((entry)=>entry.affixId));
const LEGACY_HERESY_IDS = new Set(LEGACY_ACHIEVEMENTS.filter((entry)=>entry.heresyId).map((entry)=>entry.heresyId));

function completeEnvironment(id) {
  if (!id || !LEGACY_ENVIRONMENT_IDS.has(id)) return false;
  const legacy=state();
  let changed=false;
  if (!legacy.stats[`exploration.completed.${id}`]) {
    changed=!!bumpStat(`exploration.completed.${id}`,1,'max',true)||changed;
    const count=Object.keys(legacy.stats).filter((key)=>key.startsWith('exploration.completed.')&&legacy.stats[key]).length;
    changed=!!bumpStat('exploration.completedCount',count,'max',true)||changed;
  }
  const floor=LEGACY_CASTLE_FLOORS.get(id);
  if(floor){
    changed=!!maxStat(`castle.velscour.floor.${floor}`,1,true)||changed;
    const floors=LEGACY_CASTLE_FLOORS.size>0?[...LEGACY_CASTLE_FLOORS.values()].filter((number)=>legacy.stats[`castle.velscour.floor.${number}`]>=1).length:0;
    changed=!!maxStat('castle.velscour.floors',floors,true)||changed;
  }
  if(LEGACY_CASTLE_KEEP_IDS.has(id)){
    const variants=[...LEGACY_CASTLE_KEEP_IDS].filter((variant)=>legacy.stats[`exploration.completed.${variant}`]>=1).length;
    changed=!!maxStat('castle.keep.variants',variants,true)||changed;
  }
  return changed;
}
export function recordLegacyAward(awardId) {
  const legacy=state(), id=String(awardId||'');
  if (!LEGACY_AWARD_IDS.includes(id)) return false;
  legacy.awardEarnedCounts[id]=(legacy.awardEarnedCounts[id]||0)+1;
  if (!awardIndex.has(id)) { legacy.discoveries.awards.push(id); awardIndex.add(id); }
  bumpStat(`award.${id}.earned`,1,'max',true);
  if(awardIndex.size>=LEGACY_AWARD_IDS.length)maxStat('secret.allAwards',1,true);
  persistSoon();
  return true;
}
export function recordLegacyEnvironmentCompletion(environmentId) { return completeEnvironment(String(environmentId||'')); }
export function recordLegacySkillState(char = G.char) {
  if (!char?.classId || !char.skills) return 0;
  const classId=char.classId; let count=0, fully=[];
  for (const [skillId,skill] of Object.entries(SKILL_REGISTRY)) {
    if (!skillId.startsWith(`${classId}.`)) continue;
    if (Number(char.skills[skillId])>=MAX_SKILL_LEVEL) { maxStat(`skill.mastered.${skillId}`,1,true); fully.push(skillId); count++; }
  }
  maxStat('mastery.skills.mastered',Object.keys(state().stats).filter((id)=>id.startsWith('skill.mastered.')&&state().stats[id]>=1).length,true);
  maxStat('mastery.skills.simultaneous',fully.length,true);
  recordLegacyEvent('fiveSkillsMastered',{classId,count:fully.length});
  return count;
}

export function recordLegacyEquipmentState(char = G.char) {
  if(!char?.equip)return false;
  const cls=CLASSES[char.classId];
  const available=Object.entries(char.equip).filter(([slot])=>slot!=='offhand'||(!!cls?.offhand&&!char.equip.weapon?.twoHanded));
  const complete=available.length>0&&available.every(([,item])=>item?.type==='gear');
  recordLegacyEvent('equipmentSlots',{complete});
  if(complete){const tiers=available.map(([,item])=>Math.max(1,Math.floor(Number(item.equipmentTier??item.tier)||1)));recordLegacyEvent('tierEquip',{tier:Math.max(...tiers),loadoutTier:Math.min(...tiers),fullLoadout:true});}
  const sets=wornSets(char.equip), completeSets=Object.entries(sets).filter(([,set])=>set.n>=5);
  for(const [covenantId] of completeSets)recordLegacyEvent('covenantComplete',{covenantId,setsCompleted:completeSets.length});
  return complete;
}
