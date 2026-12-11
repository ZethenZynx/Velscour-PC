import { G, saveSettings } from '../state.js';
import { escapeHtml, el, fmtInt } from '../core/util.js';
import { UI, $ } from './ui.js';
import { sfx, playEndgameAwardRevealSound } from '../core/audio.js';
import { CLASSES } from '../data/classes.js';
import { ART_BY_ID, BESTIARY, MIMIC_ART } from '../data/bestiary.js';
import { AWARD_REGISTRY, AWARD_FAMILIES } from '../data/endgame-awards.js';
import { LEGACY_ACHIEVEMENTS, LEGACY_ACHIEVEMENT_BY_ID, LEGACY_CATEGORIES, LEGACY_CREATURES, LEGACY_ENVIRONMENTS } from '../data/legacy-achievements.mjs';
import { legacyAchievementProgress, legacyAwardRecord, legacyCategoryRows, legacyCategorySummary, legacyCreatureRecord, legacySnapshot, pendingLegacyNotifications, acknowledgeLegacyNotification, acknowledgeLegacyMigrationSummary } from '../game/legacy.mjs';
import { enemyImage, loadArtFor } from '../core/enemyart.js';
import { skillIconURL } from './icons.js';
import { SKILLS } from '../data/skills.js';
import { BIOMES, campaignBiomeForDepth } from '../data/biomes.js';
import { legacyAwardCriteria } from '../data/legacy-award-criteria.mjs';
import { sharedIconAssetForText, sharedLegacyIconAsset, stampedIconAssetURL } from '../data/shared-icon-library.mjs';
import { legacyCelebrationPreset } from '../data/legacy-celebrations.mjs';
import { IMP_SPRITE_PATH } from '../data/treasureimps.js';

const PAGE_PROBE_LIMIT = 120;
let pageSize = PAGE_PROBE_LIMIT;
const legacyRenderVersions = new WeakMap();
const legacyLayoutObservers = new WeakMap();
const CREATURES = LEGACY_CREATURES;
let selectedCategory = 'character', selectedFamily = '', selectedId = '', filterMode = 'all', query = '', page = 0;
let notificationTimer = 0, notificationQueueTimer = 0, notificationBusy = false, notificationBound = false;
let notificationActiveId = '', notificationDeadline = 0, notificationRemaining = 0, notificationHovered = false, notificationPreviewing = false;
const notificationHostsBound = new WeakSet();
const legacyImageLoads = new Map();
const cardById = (id) => LEGACY_ACHIEVEMENT_BY_ID[id] || null;
const totalSummary = () => legacyCategorySummary();
const knownCreature = (id) => CREATURES.find((entry) => entry.id === id) || null;
function achievementGroup(entry) {
  if(entry.awardFamily)return {id:entry.awardFamily,name:AWARD_FAMILIES.find((row)=>row.id===entry.awardFamily)?.name||entry.awardFamily};
  if(entry.category==='bestiary'&&entry.creatureId){const creature=knownCreature(entry.creatureId);if(creature?.arch)return {id:creature.arch,name:creature.arch.replaceAll('_',' ').replace(/\b\w/g,(m)=>m.toUpperCase())};}
  if(entry.creatureArch)return {id:entry.creatureArch,name:entry.creatureArch.replaceAll('_',' ').replace(/\b\w/g,(m)=>m.toUpperCase())};
  if(entry.environmentId)return {id:entry.environmentId,name:entry.name.replace(/^(Cartographer|Conqueror):\s*/, '')};
  if(entry.classId)return {id:`class:${entry.classId}`,name:CLASSES[entry.classId]?.name||entry.classId};
  if(entry.subcategory)return {id:entry.subcategory,name:entry.subcategory};
  const id=entry.id;
  const groups={
    character:id.startsWith('character.level')?'Character Levels':id.includes('aptitude')?'Aptitude':'Skills and Investment',
    mastery:id.startsWith('skill.')?'Individual Skills':id.startsWith('classes.')?'Multi-Class Journeys':'Class Journeys',
    campaign:id.includes('breach')?'Eternal Breaches':id.includes('finale')||id.includes('boss')?'Finale Encounters':id.includes('depth')?'Depths':id.includes('phobos')?'Phobos':id.includes('classes')?'Multiple Classes':'Acts',
    endgame:id.includes('unbound')||id.includes('phobos')?'Phobos Expeditions':id.includes('greed')?'Greed':id.includes('rank')?'Performance Ranks':id.includes('chest')?'Completion Chest':id.includes('depth')?'Depth Progress':'Dungeon Completions',
    exploration:id.includes('castle.keep')?'Castle Keep':id.includes('castle.velscour')?'Castle Velscour':id.includes('discoveries')||id.includes('all-environments')?'Environment Collections':'Environments',
    combat:id.includes('damage.')?'Damage Types':id.includes('critical')?'Critical Hits':id.includes('stuns')?'Crowd Control':id.includes('boss')||id.includes('nemesis')||id.includes('champion')||id.includes('unique')?'Ranks and Bosses':'Hostile Defeats',
    equipment:id.includes('covenant')?'Covenants':id.includes('loadout')||id.includes('slots')?'Equipment Sets and Loadouts':'Equipment Tiers',
    loot:id.includes('imp')?'Treasure Imps':id.includes('chest')?'Chests':'Acquired Equipment',
    economy:id.includes('reliquary')?'Reliquary':'Gold and Trade',
    shrines:entry.eventId?'Dungeon Events':entry.altarId?'Altars':entry.shrineId?'Shrines':'Events and Blessings',
    affixes:id.startsWith('heresy.')?'Heresies':'Dungeon Affixes',
    survival:id.includes('potion')?'Potions':'Deaths and Survival',
    towns:id.includes('npc')||id.includes('interactions')?'Townfolk':'Towns',
  };
  return {id:`group:${groups[entry.category]||entry.category}`,name:groups[entry.category]||entry.category};
}

function statusMatches(entry) {
  const progress = legacyAchievementProgress(entry);
  if (entry.hidden && !progress.complete) return filterMode === 'all' || filterMode === 'incomplete';
  return filterMode === 'all' || (filterMode === 'completed' ? progress.complete : !progress.complete);
}
function matchesQuery(entry) {
  const q=query.trim().toLocaleLowerCase();
  // Hidden collections still need a silhouette card before discovery. Only
  // suppress them when a search would otherwise disclose their identity.
  if (entry.hidden && !legacyAchievementProgress(entry).complete) return !q;
  return !q || `${entry.name} ${entry.description} ${entry.category}`.toLocaleLowerCase().includes(q);
}
function currentEntries() {
  if (selectedCategory === 'awards') {
    return AWARD_REGISTRY.map((award) => {
      const def=LEGACY_ACHIEVEMENT_BY_ID[`award.${award.id}`];
      const record=legacyAwardRecord(award.id);
      return { ...def, hidden:!record.discovered, collectionKind:'award', collectionId:award.id, award, discovered:record.discovered, lifetimeCount:record.lifetimeCount, displayName:record.discovered?award.name:'Undiscovered Award' };
    }).filter((row) => (!selectedFamily || row.awardFamily === selectedFamily) && statusMatches(row) && matchesQuery(row));
  }
  if (selectedCategory === 'bestiary') {
    return CREATURES.map((creature) => {
      const record=legacyCreatureRecord(creature.id);
      const definition=cardById(`bestiary.${creature.id}.discovered`);
      return { ...definition,collectionKind:'creature',collectionId:creature.id,creature,discovered:record.discovered,hidden:!record.discovered,lifetimeCount:record.kills,mastery:record.mastery,displayName:record.discovered?creature.name:'Undiscovered Creature' };
    }).filter((row) => (!selectedFamily || row.creature.arch === selectedFamily) && statusMatches(row) && matchesQuery(row));
  }
  const currentClassId = G.char?.classId;
  let rows=LEGACY_ACHIEVEMENTS.filter((entry) => entry.category===selectedCategory
    && (selectedCategory!=='mastery' || !entry.classId || entry.classId===currentClassId)
    && statusMatches(entry) && matchesQuery(entry));
  if(selectedFamily)rows=rows.filter((entry)=>achievementGroup(entry).id===selectedFamily);
  return rows;
}
function familyButtons() {
  if(selectedCategory==='secrets')return [];
  const groups=new Map();
  const currentClassId = G.char?.classId;
  for(const entry of LEGACY_ACHIEVEMENTS.filter((row)=>row.category===selectedCategory
    && (selectedCategory!=='mastery' || !row.classId || row.classId===currentClassId))){
    const group=achievementGroup(entry),summary=groups.get(group.id)||{...group,count:0,earned:0,points:0,earnedPoints:0,visible:true};
    summary.count++;summary.points+=entry.points;
    if(legacyAchievementProgress(entry).complete){summary.earned++;summary.earnedPoints+=entry.points;}
    groups.set(group.id,summary);
  }
  return [...groups.values()].filter((group)=>!['awards','bestiary'].includes(selectedCategory)||group.earned>0).sort((a,b)=>a.name.localeCompare(b.name));
}
const SKILLS_BY_CLASS = new Map(Object.values(SKILLS).reduce((map, skill) => {
  if (skill?.classId) map.set(skill.classId, [...(map.get(skill.classId) || []), skill]);
  return map;
}, new Map()));
function resolveCreatureArtId(id, seed = id) {
  if (ART_BY_ID[id]) return id;
  if (String(id).startsWith('treasure_imp_')) return id;
  const matches = BESTIARY.filter((entry) => entry.arch === id);
  return matches[stableIndex(seed, matches.length)]?.id || BESTIARY[stableIndex(seed, BESTIARY.length)]?.id || MIMIC_ART.id;
}
function stableIndex(value, length) {
  let hash = 2166136261;
  for (const char of String(value || '')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return length ? (hash >>> 0) % length : 0;
}
function secretArt(entry) {
  if (entry.id.includes('mimic')) return { kind: 'creature', id: MIMIC_ART.id };
  if (entry.id.includes('imp')) return { kind: 'creature', id: 'imp' };
  if (entry.id.includes('bestiary')) return { kind: 'creature', id: BESTIARY[stableIndex(entry.id, BESTIARY.length)]?.id };
  if (entry.id.includes('all_awards')) return { kind: 'image', src: stampedIconAssetURL('assets/ui/endgame-awards/combined_materials/09.webp') };
  if (entry.id.includes('completion_chest')) return { kind: 'image', src: stampedIconAssetURL('assets/props/completion-chest.png') };
  if (entry.id.includes('greed') || entry.id.includes('gold') || entry.id.includes('reliquary')) return { kind: 'image', src: stampedIconAssetURL(`assets/ui/endgame-awards/fortune/${String(1 + stableIndex(entry.id, 9)).padStart(2, '0')}.webp`) };
  if (entry.id.includes('castle')) return { kind: 'image', src: stampedIconAssetURL(`assets/ui/endgame-awards/fantasy_metals/${String(1 + stableIndex(entry.id, 9)).padStart(2, '0')}.webp`) };
  if (entry.id.includes('boss')) { const bosses = BESTIARY.filter((creature) => creature.boss); return { kind: 'creature', id: bosses[stableIndex(entry.id, bosses.length)]?.id || MIMIC_ART.id }; }
  const shared = sharedLegacyIconAsset(entry);
  if (shared) return { kind: 'image', src: shared };
  return { kind: 'skill', skill: Object.values(SKILLS)[stableIndex(entry.id, Object.keys(SKILLS).length)] };
}
export function achievementArt(entry) {
  if (entry.iconKind === 'creature-discovery') {
    const id = legacySnapshot().discoveries.creatures.at(-1) || MIMIC_ART.id;
    if (id.startsWith('treasure_imp_')) return { kind: 'image', src: stampedIconAssetURL(IMP_SPRITE_PATH(id.slice('treasure_imp_'.length))) };
    return { kind: 'creature', id };
  }
  if (entry.collectionKind === 'creature' && entry.creature?.treasureImp || entry.iconKind === 'creature' && String(entry.creatureId || '').startsWith('treasure_imp_')) {
    const id = entry.collectionId || entry.creatureId;
    return { kind: 'image', src: stampedIconAssetURL(IMP_SPRITE_PATH(id.replace(/^treasure_imp_/, ''))), silhouette: entry.collectionKind === 'creature' ? !entry.discovered : !!entry.hidden && !legacyAchievementProgress(entry).complete };
  }
  if (entry.collectionKind === 'creature' || entry.iconKind === 'creature') return { kind: 'creature', id: entry.collectionId || entry.creatureId || entry.artId };
  if (entry.collectionKind === 'award') return { kind: 'image', src: entry.discovered ? entry.award.asset : entry.award.asset.replace('assets/ui/endgame-awards/', 'assets/ui/legacy/award-silhouettes/'), silhouette: !entry.discovered };
  if (entry.category === 'secrets') return secretArt(entry);
  if (entry.skillId && SKILLS[entry.skillId]) return { kind: 'skill', skill: SKILLS[entry.skillId] };
  if (entry.classId) {
    const skills = SKILLS_BY_CLASS.get(entry.classId) || [];
    if (skills.length) return { kind: 'skill', skill: skills[stableIndex(entry.id, skills.length)] };
  }
  // Environment and campaign records borrow a portrait from the actual roster
  // assigned to that region/depth, so their art remains tied to the content.
  const biome = entry.environmentId ? BIOMES.find((candidate) => candidate.id === entry.environmentId)
    : Number.isFinite(entry.depth) ? BIOMES.find((candidate) => candidate.id === campaignBiomeForDepth(entry.depth)) : null;
  if (biome?.roster?.length) {
    const rosterId = biome.roster[stableIndex(`${entry.id}:${entry.requirement?.target}`, biome.roster.length)];
    return { kind: 'creature', id: resolveCreatureArtId(rosterId, entry.id) };
  }
  if (entry.eventId) return { kind: 'image', src: sharedIconAssetForText(`${entry.eventId} ${entry.name} ${entry.description}`) || stampedIconAssetURL(`assets/ui/endgame-awards/fortune/${String(1 + stableIndex(entry.eventId, 9)).padStart(2, '0')}.webp`) };
  if (entry.shrineId || entry.altarId) return { kind: 'image', src: sharedIconAssetForText(`${entry.shrineId || entry.altarId} ${entry.name} ${entry.description}`) || stampedIconAssetURL(`assets/ui/endgame-awards/fantasy_power/${String(1 + stableIndex(entry.shrineId || entry.altarId, 9)).padStart(2, '0')}.webp`) };
  if (/damage\.(fire|cold|light|lightning|poison|holy|arcane|shadow|phys)/.test(entry.requirement?.stat || '')) {
    const element = entry.requirement.stat.split('.').at(-1);
    const skillElement = ({ lightning: 'light', physical: 'phys' })[element] || element;
    const candidates = Object.values(SKILLS).filter((skill) => skill.el === skillElement);
    if (candidates.length) return { kind: 'skill', skill: candidates[stableIndex(entry.id, candidates.length)] };
  }
  return { kind: 'image', src: sharedLegacyIconAsset(entry) || entry.icon || 'assets/ui/menu_legacy.webp' };
}
function tierClass(entry) {
  const points = entry.points || 5;
  return points >= 250 ? 6 : points >= 100 ? 5 : points >= 50 ? 4 : points >= 25 ? 3 : points >= 10 ? 2 : 1;
}
function cardIcon(entry) {
  const art = achievementArt(entry), frame = `legacy-art-frame legacy-art-tier-${tierClass(entry)}`;
  if (art.kind === 'skill') {
    const data = art.skill ? skillIconURL(art.skill) : 'assets/ui/menu_legacy.webp';
    return `<span class="${frame}"><img loading="lazy" src="${escapeHtml(data)}" class="legacy-icon" alt=""><i aria-hidden="true"></i></span>`;
  }
  if (art.kind === 'creature') return `<span class="${frame}"><canvas class="legacy-creature-icon" data-creature-icon="${escapeHtml(art.id)}" data-silhouette="${entry.collectionKind === 'creature' && !entry.discovered || entry.iconKind === 'creature' && entry.hidden && !legacyAchievementProgress(entry).complete || entry.category === 'secrets' && entry.hidden && !legacyAchievementProgress(entry).complete ? 'true' : 'false'}" aria-hidden="true"></canvas><i aria-hidden="true"></i></span>`;
  const silhouette = art.silhouette || entry.category === 'secrets' && entry.hidden && !legacyAchievementProgress(entry).complete;
  if (entry.collectionKind === 'award' && silhouette) return `<span class="${frame}"><img loading="lazy" src="${escapeHtml(art.src)}" class="legacy-icon legacy-silhouette" alt=""><i aria-hidden="true"></i></span>`;
  return `<span class="${frame}"><canvas class="legacy-image-icon" data-legacy-image-icon="${escapeHtml(art.src)}" data-silhouette="${silhouette ? 'true' : 'false'}" aria-hidden="true"></canvas><i aria-hidden="true"></i></span>`;
}
function categoryMenu() {
  const stats=legacyCategoryRows();
  return `<button class="legacy-nav-recent ${selectedCategory==='recent'?'selected':''}" data-legacy-category="recent">Recently Earned <span>${legacySnapshot().recent.length}</span></button>${stats.map((category)=>`
    <button class="legacy-category-button ${selectedCategory===category.id?'selected':''}" data-legacy-category="${category.id}">
      <span class="legacy-category-name"><img src="${escapeHtml(category.icon)}" alt="" loading="lazy">${escapeHtml(category.name)}</span><span class="legacy-category-count">${category.earnedCount}/${category.count}</span>
      <span class="legacy-progress-track"><i style="width:${category.percent.toFixed(2)}%"></i></span>
      <small>${category.earnedPoints.toLocaleString()} / ${category.points.toLocaleString()} points · ${category.percent.toFixed(1)}%</small>
    </button>`).join('')}`;
}
function detailHtml(entry) {
  if (!entry) return '<div class="legacy-empty-detail">Select an earned or visible accomplishment to inspect it.</div>';
  const progress=legacyAchievementProgress(entry);
  if (entry.hidden && !progress.complete) return '<div class="legacy-empty-detail">This Legacy entry has not yet been discovered.</div>';
  const points=entry.points||0;
  const name=entry.collectionKind==='award' ? entry.award.name : entry.collectionKind==='creature' ? entry.creature.name : entry.name;
  const description=entry.collectionKind==='award' ? (entry.award.description||`Earn the ${entry.award.name} Dungeon Award through its listed performance criteria.`) : entry.collectionKind==='creature' ? `Hostile creature - ${entry.creature.arch.replaceAll('_',' ')} - ${entry.mastery} - ${entry.lifetimeCount.toLocaleString()} defeated.` : entry.description;
  const icon=cardIcon(entry);
  return `<div class="legacy-detail-icon">${icon}</div><div class="legacy-detail-category">${escapeHtml(LEGACY_CATEGORIES.find((item)=>item.id===entry.category)?.name||entry.category)}</div>
    <h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p>
    ${entry.collectionKind==='award'?`<p class="legacy-award-criteria"><b>${escapeHtml(Number.isInteger(entry.award.rank)?`Rank ${entry.award.rank}`:'Special award')}</b><br>${escapeHtml(legacyAwardCriteria(entry.award))}</p><p class="legacy-detail-note">Lifetime earned: ${entry.lifetimeCount.toLocaleString()} time${entry.lifetimeCount===1?'':'s'}</p>`:''}
    ${entry.collectionKind==='creature'?`<p class="legacy-detail-note">Mastery progress: ${escapeHtml(entry.mastery)}</p>`:''}
    ${entry.collectionKind?'<p class="legacy-detail-note">Collection record is account-wide.</p>':`<div class="legacy-detail-progress"><div><span>${progress.complete?'Completed':'Progress'}</span><b>${fmtInt(progress.value)} / ${fmtInt(progress.target)}</b></div><span class="legacy-progress-track"><i style="width:${Math.round(progress.pct*100)}%"></i></span></div>`}
    <strong class="legacy-point-value">${points.toLocaleString()} Legacy points</strong>`;
}
function renderGridRow(entry, index) {
  const progress=entry.collectionKind ? null : legacyAchievementProgress(entry);
  const isSelected=selectedId===entry.id;
  const name=entry.hidden&&!progress?.complete?(entry.collectionKind==='creature'?'Undiscovered Creature':entry.collectionKind==='award'?'Undiscovered Award':'Undiscovered Achievement'):entry.displayName || entry.name;
  const description=entry.hidden&&!progress?.complete?'':entry.collectionKind==='award'?(entry.discovered?(entry.award.description||`Earn the ${entry.award.name} Dungeon Award through its listed performance criteria.`):''):entry.description||'';
  const points=entry.points||0;
  const buttonDisabled=entry.hidden&&!progress?.complete;
  if (entry.collectionKind === 'award' && !entry.discovered) return `<div class="legacy-collection-card undiscovered" aria-hidden="true">${cardIcon(entry)}</div>`;
  if (entry.collectionKind) return `<button class="legacy-collection-card ${isSelected?'selected':''} ${entry.discovered?'discovered':'undiscovered'}" title="${escapeHtml(name)}" data-legacy-select="${escapeHtml(entry.id)}" data-collection-kind="${entry.collectionKind}" data-collection-id="${escapeHtml(entry.collectionId)}" ${buttonDisabled?'disabled':''}>
    ${cardIcon(entry)}<b>${escapeHtml(name)}</b></button>`;
  if(buttonDisabled) return `<div class="legacy-achievement-card undiscovered" aria-label="Undiscovered Legacy entry">${cardIcon(entry)}<span class="legacy-achievement-card-copy"><b>Undiscovered</b><small>Complete other journeys to reveal this entry.</small></span></div>`;
  return `<button class="legacy-achievement-card ${progress.complete?'earned':''} ${isSelected?'selected':''} ${entry.hidden&&!progress.complete?'undiscovered':''}" data-legacy-select="${escapeHtml(entry.id)}" ${buttonDisabled?'disabled':''}>
    ${cardIcon(entry)}<span class="legacy-achievement-card-copy"><b>${escapeHtml(name)}</b><small>${escapeHtml(description)}</small><small>${progress.complete?'Complete':`${fmtInt(progress.value)} / ${fmtInt(progress.target)}`} · ${points} points</small></span><span class="legacy-card-progress"><span class="legacy-progress-track"><i style="width:${Math.round(progress.pct*100)}%"></i></span></span></button>`;
}
function renderLegacy(body) {
  const summary=totalSummary();
  const recentIds=legacySnapshot().recent.slice().reverse();
  const rows=selectedCategory==='recent' ? recentIds.map(cardById).filter(Boolean).filter(matchesQuery).filter(statusMatches) : currentEntries();
  const pages=Math.max(1,Math.ceil(rows.length/pageSize)); page=Math.max(0,Math.min(page,pages-1));
  const pageRows=rows.slice(page*pageSize,(page+1)*pageSize);
  const family=familyButtons();
  const familyNav=family.length?`<details class="legacy-subcategory"><summary>Subcategories <span>${family.length}</span></summary><div>${`<button class="${selectedFamily?'':'selected'}" data-legacy-family="">All entries</button>`}${family.map((entry)=>`<button class="${selectedFamily===entry.id?'selected':''}" data-legacy-family="${escapeHtml(entry.id)}"><span>${escapeHtml(entry.name)}</span><small>${entry.earned}/${entry.count} · ${entry.earnedPoints.toLocaleString()}/${entry.points.toLocaleString()} points</small><span class="legacy-progress-track"><i style="width:${entry.points?Math.round(entry.earnedPoints/entry.points*100):0}%"></i></span></button>`).join('')}</div></details>`:'';
  const recently=recentIds.slice(0,5).map(cardById).filter(Boolean).map((entry)=>entry.name).join(' · ');
  body.innerHTML=`<section class="legacy-window-summary"><div><b>${summary.percent.toFixed(2)}%</b><span>Legacy Complete</span></div><div><b>${summary.earnedPoints.toLocaleString()} / ${summary.points.toLocaleString()}</b><span>Points</span></div><div><b>${summary.earnedCount.toLocaleString()} / ${summary.count.toLocaleString()}</b><span>Accomplishments</span></div>
    <span class="legacy-progress-track"><i style="width:${summary.percent.toFixed(2)}%"></i></span></section>
    <div class="legacy-controls"><input type="search" class="legacy-search" aria-label="Search Legacy" placeholder="Search discovered Legacy entries" value="${escapeHtml(query)}"><select class="legacy-filter" aria-label="Filter accomplishments"><option value="all" ${filterMode==='all'?'selected':''}>All</option><option value="completed" ${filterMode==='completed'?'selected':''}>Completed</option><option value="incomplete" ${filterMode==='incomplete'?'selected':''}>Incomplete</option></select><label class="legacy-notification-toggle"><input type="checkbox" data-legacy-notifications ${G.settings.legacyNotifications!==false?'checked':''}> Achievement notifications</label></div>
    <div class="legacy-main-layout"><nav class="legacy-category-nav" aria-label="Legacy categories">${categoryMenu()}</nav><section class="legacy-content"><div class="legacy-content-heading"><div><h3>${escapeHtml(selectedCategory==='recent'?'Recently Earned':LEGACY_CATEGORIES.find((item)=>item.id===selectedCategory)?.name||'Legacy')}</h3><small>${rows.length.toLocaleString()} entries · ${selectedCategory==='recent'&&recently?escapeHtml(recently):''}</small></div>${familyNav}</div><div class="legacy-entry-area ${['awards','bestiary'].includes(selectedCategory)?'collection-grid':''} ${selectedCategory==='mastery'?'mastery-grid':''}">${pageRows.length?pageRows.map(renderGridRow).join(''):'<p class="legacy-no-results">No matching entries.</p>'}</div><div class="legacy-pagination"><button type="button" data-legacy-page="-1" ${page<=0?'disabled':''}>Previous</button><span>Page ${page+1} of ${pages}</span><button type="button" data-legacy-page="1" ${page>=pages-1?'disabled':''}>Next</button></div></section><aside class="legacy-detail">${detailHtml(rows.find((entry)=>entry.id===selectedId))}</aside></div>`;
  bindLegacyControls(body);
  loadVisibleCreatureArt(body,pageRows).catch((error)=>console.warn('Legacy Bestiary artwork could not be loaded:',error));
  fitLegacyPageToWindow(body);
}
function fitLegacyPageToWindow(body) {
  const version=(legacyRenderVersions.get(body)||0)+1;legacyRenderVersions.set(body,version);
  const layout=body.querySelector('.legacy-main-layout');
  if(layout&&typeof ResizeObserver==='function'){
    let state=legacyLayoutObservers.get(body);
    if(!state){state={element:null,width:0,height:0,observer:null};state.observer=new ResizeObserver((entries)=>{
      const entry=entries.find((item)=>item.target===state.element);if(!entry)return;
      const width=Math.round(entry.contentRect.width),height=Math.round(entry.contentRect.height);
      // A closed panel reports a zero-sized layout. Re-rendering its contents
      // from that observer can churn the hidden DOM during the same resize
      // delivery and produce Chromium's undelivered-notifications loop error.
      if(!body.isConnected||width<=0||height<=0)return;
      if(Math.abs(width-state.width)<2&&Math.abs(height-state.height)<2)return;
      state.width=width;state.height=height;pageSize=PAGE_PROBE_LIMIT;renderLegacy(body);
    });legacyLayoutObservers.set(body,state);}
    if(state.element!==layout){if(state.element)state.observer.unobserve(state.element);state.element=layout;state.width=Math.round(layout.clientWidth);state.height=Math.round(layout.clientHeight);state.observer.observe(layout);}
  }
  requestAnimationFrame(()=>{
    if(legacyRenderVersions.get(body)!==version||!body.isConnected)return;
    const area=body.querySelector('.legacy-entry-area');if(!area)return;
    const bounds=area.getBoundingClientRect();
    const fitted=[...area.children].filter((item)=>{const rect=item.getBoundingClientRect();return rect.height>0&&rect.top>=bounds.top-1&&rect.bottom<=bounds.bottom+1;}).length;
    const nextSize=Math.max(1,Math.min(PAGE_PROBE_LIMIT,fitted||1));
    if(nextSize!==pageSize){pageSize=nextSize;renderLegacy(body);}
  });
}
function bindLegacyControls(body) {
  body.querySelectorAll('[data-legacy-category]').forEach((button)=>button.addEventListener('click',()=>{selectedCategory=button.dataset.legacyCategory;selectedFamily='';selectedId='';page=0;pageSize=PAGE_PROBE_LIMIT;UI.refresh();}));
  body.querySelectorAll('[data-legacy-family]').forEach((button)=>button.addEventListener('click',()=>{selectedFamily=button.dataset.legacyFamily||'';selectedId='';page=0;pageSize=PAGE_PROBE_LIMIT;UI.refresh();}));
  body.querySelectorAll('[data-legacy-select]').forEach((button)=>button.addEventListener('click',()=>{if(button.disabled)return;selectedId=button.dataset.legacySelect;UI.refresh();}));
  body.querySelectorAll('[data-legacy-page]').forEach((button)=>button.addEventListener('click',()=>{page+=Number(button.dataset.legacyPage)||0;UI.refresh();}));
  const search=body.querySelector('.legacy-search');
  search?.addEventListener('input',()=>{query=search.value;page=0;pageSize=PAGE_PROBE_LIMIT;const pos=search.selectionStart;UI.refresh();const next=UI.panels.get('legacy')?.body.querySelector('.legacy-search');next?.focus();next?.setSelectionRange(pos,pos);});
  body.querySelector('.legacy-filter')?.addEventListener('change',(event)=>{filterMode=event.target.value;page=0;pageSize=PAGE_PROBE_LIMIT;UI.refresh();});
  body.querySelector('[data-legacy-notifications]')?.addEventListener('change',(event)=>{G.settings.legacyNotifications=event.target.checked;saveSettings();});
}
async function loadVisibleCreatureArt(body, rows) {
  const list = rows.map((entry) => ({ entry, art: achievementArt(entry) })).filter(({ art }) => art.kind === 'creature');
  const ids = [...new Set(list.map(({ art }) => art.id).filter(Boolean))];
  if (ids.length) await loadArtFor(ids);
  const contain = (context, image, width, height) => {
    const scale = Math.min((width - 8) / image.width, (height - 8) / image.height);
    const w = image.width * scale, h = image.height * scale;
    context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  };
  const prepared = new Set();
  for (const { art } of list) {
    if (prepared.has(art.id)) continue;
    prepared.add(art.id);
    const image = enemyImage(art.id);
    if (!image) continue;
    for (const canvas of body.querySelectorAll(`[data-creature-icon="${CSS.escape(art.id)}"]`)) {
      if (canvas.dataset.ready === 'true') continue;
      canvas.width = 64; canvas.height = 64;
      const context = canvas.getContext('2d'); context.clearRect(0, 0, 64, 64); contain(context, image, 64, 64);
      const hidden = canvas.dataset.silhouette === 'true';
      if (hidden) { context.globalCompositeOperation = 'source-in'; context.fillStyle = '#403c36'; context.fillRect(0, 0, 64, 64); context.globalCompositeOperation = 'source-over'; }
      canvas.dataset.ready = 'true';
    }
  }
  const staticIcons = [...body.querySelectorAll('canvas[data-legacy-image-icon]')].filter((canvas) => canvas.dataset.ready !== 'true');
  await Promise.all(staticIcons.map(async (canvas) => {
    const src = canvas.dataset.legacyImageIcon;
    if (!legacyImageLoads.has(src)) legacyImageLoads.set(src, new Promise((resolve) => {
      const image = new Image(); image.decoding = 'async';
      image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = src;
    }));
    const image = await legacyImageLoads.get(src);
    if (!image || !canvas.isConnected) return;
    canvas.width = 64; canvas.height = 64;
    const context = canvas.getContext('2d'); context.clearRect(0, 0, 64, 64); contain(context, image, 64, 64);
    if (canvas.dataset.silhouette === 'true') { context.globalCompositeOperation = 'source-in'; context.fillStyle = '#403c36'; context.fillRect(0, 0, 64, 64); context.globalCompositeOperation = 'source-over'; }
    canvas.dataset.ready = 'true';
  }));
}
export function openLegacy({ achievementId = '' } = {}) {
  selectedCategory=achievementId?(cardById(achievementId)?.category||'character'):'character';
  selectedFamily='';selectedId=achievementId;page=0;pageSize=PAGE_PROBE_LIMIT;query='';filterMode='all';
  UI.openPanel('legacy','Legacy',renderLegacy,{width:'min(1600px, calc(100vw - 28px))',cls:'legacy-panel'});
  sfx('ui');
  return true;
}
export function toggleLegacy() { if(UI.isOpen('legacy')){UI.closePanel('legacy');sfx('ui');return false;} return openLegacy(); }

function ensureNotificationHost() {
  let host=$('#legacy-notification');
  if(!host) {
    host=document.createElement('aside');host.id='legacy-notification';host.className='legacy-notification-host';host.setAttribute('aria-live','polite');host.setAttribute('aria-atomic','true');
    host.innerHTML='<span class="legacy-notification-spell" aria-hidden="true"></span><div class="legacy-notification-card"><div class="legacy-notification-art"></div><div class="legacy-notification-copy"><small class="legacy-notification-category"></small><b class="legacy-notification-name"></b><span class="legacy-notification-description"></span><strong class="legacy-notification-points"></strong></div></div>';
    // Keep it inside #app so its z-index shares a stacking context with #screens.
    // A body-level positioned notice could otherwise paint above the entire app
    // regardless of the modal's own z-index.
    (document.querySelector('#app') || document.body).appendChild(host);
  }
  const app=document.querySelector('#app');
  if(app&&host.parentElement!==app)app.appendChild(host);
  host.setAttribute('role','button');
  if(!notificationHostsBound.has(host)) {
    notificationHostsBound.add(host);
    host.addEventListener('click',(event)=>{
      if(notificationPreviewing||!notificationActiveId||!host.classList.contains('legacy-visible')||host.classList.contains('legacy-fading')||!event.target.closest('.legacy-notification-card'))return;
      event.preventDefault();event.stopPropagation();finishNotification(host,{open:true});
    });
    host.addEventListener('keydown',(event)=>{
      if((event.key==='Enter'||event.key===' ')&&notificationActiveId&&!notificationPreviewing&&host.classList.contains('legacy-visible')){
        event.preventDefault();finishNotification(host,{open:true});
      }
    });
    // The card is replaced for editor previews, so delegate pointer tracking to
    // the stable host. A fresh five seconds are granted after every pointer leave.
    host.addEventListener('pointerover',(event)=>{
      if(!event.target.closest('.legacy-notification-card')||event.relatedTarget?.closest?.('.legacy-notification-card'))return;
      if(!notificationActiveId||notificationPreviewing)return;
      notificationHovered=true;notificationRemaining=Math.max(0,notificationDeadline-Date.now());
      clearTimeout(notificationTimer);notificationTimer=0;notificationDeadline=0;
    });
    host.addEventListener('pointerout',(event)=>{
      if(!event.target.closest('.legacy-notification-card')||event.relatedTarget?.closest?.('.legacy-notification-card'))return;
      if(!notificationActiveId||notificationPreviewing)return;
      notificationHovered=false;scheduleNotificationDismiss(host,5000);
    });
  }
  syncNotificationInteraction(host);
  return host;
}
function syncNotificationInteraction(host=$('#legacy-notification')) {
  if(!host)return false;
  const active=!!notificationActiveId&&!notificationPreviewing&&host.classList.contains('legacy-visible')&&!host.classList.contains('legacy-fading');
  host.inert=!active;host.setAttribute('aria-hidden',active?'false':'true');host.tabIndex=active?0:-1;
  const name=host.querySelector('.legacy-notification-name')?.textContent||'Achievement';
  host.setAttribute('aria-label',active?`${name}. Open Legacy accomplishments.`:'');
  return active;
}
function scheduleNotificationDismiss(host,delay) {
  clearTimeout(notificationTimer);notificationRemaining=Math.max(0,delay);notificationDeadline=Date.now()+notificationRemaining;
  const id=notificationActiveId;
  notificationTimer=setTimeout(()=>{notificationTimer=0;if(notificationActiveId===id)finishNotification(host);},notificationRemaining);
}
function scheduleNextNotification(delay=300) {
  clearTimeout(notificationQueueTimer);
  notificationQueueTimer=setTimeout(()=>{notificationQueueTimer=0;displayNextNotification();},delay);
}
function finishNotification(host=$('#legacy-notification'),{open=false}={}) {
  const id=notificationActiveId;
  if(!id)return false;
  clearTimeout(notificationTimer);notificationTimer=0;notificationDeadline=0;notificationRemaining=0;notificationHovered=false;
  acknowledgeLegacyNotification(id);notificationActiveId='';notificationBusy=false;
  host?.classList.remove('legacy-visible');host?.classList.add('legacy-fading');
  if(host){host.onclick=null;syncNotificationInteraction(host);setTimeout(()=>host.classList.remove('legacy-fading'),300);}
  if(open)openLegacy({achievementId:id});
  scheduleNextNotification();
  return true;
}
function setNotificationPreview(active) {
  const host=$('#legacy-notification');
  if(active){
    if(notificationPreviewing)return;
    notificationPreviewing=true;
    notificationRemaining=notificationHovered?5000:Math.max(0,notificationDeadline-Date.now());
    notificationHovered=false;
    clearTimeout(notificationTimer);notificationTimer=0;notificationDeadline=0;
    if(host)syncNotificationInteraction(host);
    return;
  }
  if(!notificationPreviewing)return;
  notificationPreviewing=false;
  if(host){
    host.onclick=null;
    // The preview replaces the actual card while editing. Re-check the real
    // restored card against the pointer so editing cannot leave a stale hover
    // pause behind or dismiss a notice the player is still reading.
    notificationHovered=!!notificationActiveId&&!!host.querySelector('.legacy-notification-card')?.matches(':hover');
    syncNotificationInteraction(host);
  }
  if(notificationActiveId&&!notificationHovered)scheduleNotificationDismiss(host,notificationRemaining||5000);
  else if(!notificationActiveId)displayNextNotification();
}
function celebrationMarkup(points) {
  const composition = legacyCelebrationPreset(points);
  const rings = Array.from({ length: composition.rings }, (_, index) => `<i class="legacy-spell-ring ring-${index + 1}"></i>`).join('');
  const bursts = Array.from({ length: composition.bursts }, (_, index) => `<i class="legacy-spell-burst burst-${index + 1}" style="--burst-angle:${index * 137.5}deg;--burst-delay:${index * 110}ms"></i>`).join('');
  const sparks = Array.from({ length: composition.sparks }, (_, index) => `<i class="legacy-spell-spark" style="--spark-angle:${index * 137.508}deg;--spark-delay:${(index % 8) * 55}ms;--spark-distance:${38 + (index % 5) * 13}px"></i>`).join('');
  const runes = Array.from({ length: composition.runes }, (_, index) => `<i class="legacy-spell-rune" style="--rune-angle:${index * (360 / Math.max(1, composition.runes))}deg;--rune-delay:${index * 80}ms"></i>`).join('');
  return `${rings}${bursts}${sparks}${runes}`;
}
function refreshDefaultNotificationAnchor() {
  const host = $('#legacy-notification'), bar = $('#hud-bar');
  if (!host || !bar || G.uiLayoutCustomizer?.hasSavedPosition?.('legacy-notification')) return;
  const rect = bar.getBoundingClientRect();
  const card = host.querySelector('.legacy-notification-card');
  const height = card?.getBoundingClientRect().height || 104;
  const top = Math.max(8, rect.top - height - Math.max(12, innerHeight * .014));
  document.documentElement.style.setProperty('--legacy-notification-default-left', `${rect.left + rect.width / 2}px`);
  document.documentElement.style.setProperty('--legacy-notification-default-top', `${top}px`);
}
function setAchievementNotificationArt(achievement, host) {
  const art = host.querySelector('.legacy-notification-art');
  const resolved = achievementArt(achievement);
  const showImage = (src) => {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'eager';
    image.src = src;
    art.replaceChildren(image);
  };
  if (resolved.kind === 'creature') {
    const paint = () => {
      if (notificationActiveId !== achievement.id) return true;
      const source = enemyImage(resolved.id);
      if (!source?.width || !source?.height) return false;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const scale = Math.min(56 / source.width, 56 / source.height);
      const width = source.width * scale, height = source.height * scale;
      canvas.getContext('2d').drawImage(source, (64 - width) / 2, (64 - height) / 2, width, height);
      showImage(canvas.toDataURL('image/png'));
      return true;
    };
    art.replaceChildren();
    if (!paint()) loadArtFor([resolved.id]).then(() => {
      let frames = 0;
      const retry = () => { if (!paint() && ++frames < 120) requestAnimationFrame(retry); };
      retry();
    }).catch(() => {});
    return;
  }
  const src = resolved.kind === 'skill' && resolved.skill ? skillIconURL(resolved.skill)
    : resolved.kind === 'image' ? resolved.src : achievement.icon;
  showImage(src || 'assets/ui/menu_legacy.webp');
}
function displayNextNotification() {
  if(notificationBusy||notificationPreviewing)return;
  const ids=pendingLegacyNotifications(), id=ids[0];
  if(!id)return;
  const achievement=cardById(id);if(!achievement){acknowledgeLegacyNotification(id);displayNextNotification();return;}
  notificationBusy=true;
  const host=ensureNotificationHost(), preset=legacyCelebrationPreset(achievement.points);
  notificationActiveId=id;notificationHovered=false;host.classList.remove('legacy-fading');
  setAchievementNotificationArt(achievement, host);
  host.querySelector('.legacy-notification-category').textContent=LEGACY_CATEGORIES.find((entry)=>entry.id===achievement.category)?.name||'Legacy';
  host.querySelector('.legacy-notification-name').textContent=achievement.name;
  host.querySelector('.legacy-notification-description').textContent=achievement.description;
  host.querySelector('.legacy-notification-points').textContent=`+${achievement.points} Legacy points`;
  host.classList.remove('legacy-celebration-5','legacy-celebration-10','legacy-celebration-25','legacy-celebration-50','legacy-celebration-100','legacy-celebration-250');
  host.classList.add('legacy-visible',`legacy-celebration-${achievement.points}`);
  const spell=host.querySelector('.legacy-notification-spell');spell.innerHTML=celebrationMarkup(achievement.points);
  refreshDefaultNotificationAnchor();
  playEndgameAwardRevealSound({id:`legacy-${achievement.points}-${id}`,durationMs:preset.duration,category:'legacy',...preset},0.58);
  syncNotificationInteraction(host);
  scheduleNotificationDismiss(host,Math.max(3200,preset.duration+1200));
}
export function initLegacyUI() {
  if(notificationBound)return;notificationBound=true;
  ensureNotificationHost();
  document.addEventListener('velscour-layout-preview',event=>setNotificationPreview(!!event.detail?.active));
  refreshDefaultNotificationAnchor();
  window.addEventListener('resize', refreshDefaultNotificationAnchor, { passive: true });
  const bar = $('#hud-bar');
  if (bar && typeof MutationObserver !== 'undefined') new MutationObserver(refreshDefaultNotificationAnchor).observe(bar, { attributes: true, attributeFilter: ['style', 'class'] });
  if (bar && typeof ResizeObserver !== 'undefined') new ResizeObserver(refreshDefaultNotificationAnchor).observe(bar);
  window.addEventListener('velscour-legacy-unlock',displayNextNotification);
  const summary=acknowledgeLegacyMigrationSummary();
  if(summary?.credited){UI.centerMsg('LEGACY RECORD RESTORED',`${summary.credited} verifiable accomplishment${summary.credited===1?'':'s'} recognized.`,4,{soundVolume:0});}
  setTimeout(displayNextNotification,0);
}

export const LEGACY_CATALOG_COUNTS = Object.freeze({achievements:LEGACY_ACHIEVEMENTS.length,awards:AWARD_REGISTRY.length,creatures:CREATURES.length,environments:LEGACY_ENVIRONMENTS.length,classes:Object.keys(CLASSES).length});
