import { G, saveSettings } from '../state.js';
import { escapeHtml, el, fmtInt } from '../core/util.js';
import { UI, $ } from './ui.js';
import { sfx, playEndgameAwardRevealSound } from '../core/audio.js';
import { CLASSES } from '../data/classes.js';
import { ART_BY_ID } from '../data/bestiary.js';
import { AWARD_REGISTRY, AWARD_FAMILIES } from '../data/endgame-awards.js';
import { LEGACY_ACHIEVEMENTS, LEGACY_ACHIEVEMENT_BY_ID, LEGACY_CATEGORIES, LEGACY_CREATURES, LEGACY_ENVIRONMENTS } from '../data/legacy-achievements.mjs';
import { legacyAchievementProgress, legacyAwardRecord, legacyCategoryRows, legacyCategorySummary, legacyCreatureRecord, legacySnapshot, pendingLegacyNotifications, acknowledgeLegacyNotification, acknowledgeLegacyMigrationSummary } from '../game/legacy.mjs';
import { enemyImage, loadEnemyArt, loadEnemySheets } from '../core/enemyart.js';

const PAGE_SIZE = 48;
const CREATURES = LEGACY_CREATURES;
let selectedCategory = 'character', selectedFamily = '', selectedId = '', filterMode = 'all', query = '', page = 0;
let notificationTimer = 0, notificationBusy = false, notificationBound = false;
const CELEBRATIONS = Object.freeze({
  5:{duration:1000,style:'soft orchestral chime',timbre:'bright-metal',intensity:.34,rootHz:523,partialHz:[784,1046],particles:5},
  10:{duration:1500,style:'light strings and bells',timbre:'airy-noise',intensity:.42,rootHz:587,partialHz:[784,988],particles:8},
  25:{duration:2000,style:'distinguished strings and brass',timbre:'bright-metal',intensity:.52,rootHz:659,partialHz:[880,1175],particles:12},
  50:{duration:2500,style:'heroic brass and percussion',timbre:'rough-impact',intensity:.62,rootHz:587,partialHz:[740,988],particles:16},
  100:{duration:3500,style:'glorious choir, brass and strings',timbre:'airy-noise',intensity:.72,rootHz:659,partialHz:[880,1318],particles:22},
  250:{duration:5000,style:'grand cinematic orchestral fanfare',timbre:'bright-metal',intensity:.82,rootHz:784,partialHz:[988,1568],particles:30},
});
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
    endgame:id.includes('unbound')?'Unbound Exploration':id.includes('greed')?'Greed':id.includes('rank')?'Performance Ranks':id.includes('chest')?'Completion Chest':id.includes('depth')?'Depth Progress':'Dungeon Completions',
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
  if (entry.hidden && !legacyAchievementProgress(entry).complete) return false;
  const q=query.trim().toLocaleLowerCase();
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
  let rows=LEGACY_ACHIEVEMENTS.filter((entry) => entry.category===selectedCategory && statusMatches(entry) && matchesQuery(entry));
  if(selectedFamily)rows=rows.filter((entry)=>achievementGroup(entry).id===selectedFamily);
  return rows;
}
function familyButtons() {
  if(selectedCategory==='secrets')return [];
  const groups=new Map();
  for(const entry of LEGACY_ACHIEVEMENTS.filter((row)=>row.category===selectedCategory)){
    const group=achievementGroup(entry),summary=groups.get(group.id)||{...group,count:0,earned:0,points:0,earnedPoints:0,visible:true};
    summary.count++;summary.points+=entry.points;
    if(legacyAchievementProgress(entry).complete){summary.earned++;summary.earnedPoints+=entry.points;}
    groups.set(group.id,summary);
  }
  return [...groups.values()].filter((group)=>!['awards','bestiary'].includes(selectedCategory)||group.earned>0).sort((a,b)=>a.name.localeCompare(b.name));
}
function cardIcon(entry) {
  if (entry.collectionKind==='award') return `<img loading="lazy" src="${escapeHtml(entry.award.asset)}" class="legacy-icon ${entry.discovered?'':'legacy-silhouette'}" alt="">`;
  if (entry.collectionKind==='creature' || entry.iconKind==='creature') return `<canvas class="legacy-creature-icon" data-creature-icon="${escapeHtml(entry.collectionId||entry.creatureId||entry.artId)}" aria-hidden="true"></canvas>`;
  const icon=entry.icon || (entry.classId ? `assets/sprites/classes/${entry.classId}.webp` : 'assets/ui/menu_legacy.webp');
  return `<img loading="lazy" src="${escapeHtml(icon)}" class="legacy-icon" alt="" onerror="this.onerror=null;this.src='assets/ui/menu_legacy.webp'">`;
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
    ${entry.collectionKind==='award'?`<p class="legacy-detail-note">Lifetime earned: ${entry.lifetimeCount.toLocaleString()}</p>`:''}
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
  if (entry.collectionKind) return `<button class="legacy-collection-card ${isSelected?'selected':''} ${entry.discovered?'discovered':'undiscovered'}" data-legacy-select="${escapeHtml(entry.id)}" data-collection-kind="${entry.collectionKind}" data-collection-id="${escapeHtml(entry.collectionId)}" ${buttonDisabled?'disabled':''}>
    ${cardIcon(entry)}<b>${escapeHtml(name)}</b><small>${entry.collectionKind==='award'?(entry.discovered?`Earned ${entry.lifetimeCount} time${entry.lifetimeCount===1?'':'s'} · ${points} points`:''):(entry.discovered?`${escapeHtml(entry.mastery)} · ${entry.lifetimeCount.toLocaleString()} defeated · ${points} points`:'')}</small></button>`;
  if(buttonDisabled) return `<div class="legacy-achievement-card undiscovered" aria-label="Undiscovered Legacy entry">${cardIcon(entry)}<span class="legacy-achievement-card-copy"><b>Undiscovered</b><small>Complete other journeys to reveal this entry.</small></span></div>`;
  return `<button class="legacy-achievement-card ${progress.complete?'earned':''} ${isSelected?'selected':''} ${entry.hidden&&!progress.complete?'undiscovered':''}" data-legacy-select="${escapeHtml(entry.id)}" ${buttonDisabled?'disabled':''}>
    ${cardIcon(entry)}<span class="legacy-achievement-card-copy"><b>${escapeHtml(name)}</b><small>${escapeHtml(description)}</small><small>${progress.complete?'Complete':`${fmtInt(progress.value)} / ${fmtInt(progress.target)}`} · ${points} points</small></span><span class="legacy-card-progress"><span class="legacy-progress-track"><i style="width:${Math.round(progress.pct*100)}%"></i></span></span></button>`;
}
function renderLegacy(body) {
  const summary=totalSummary();
  const recentIds=legacySnapshot().recent.slice().reverse();
  const rows=selectedCategory==='recent' ? recentIds.map(cardById).filter(Boolean).filter(matchesQuery).filter(statusMatches) : currentEntries();
  const pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE)); page=Math.max(0,Math.min(page,pages-1));
  const pageRows=rows.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
  const family=familyButtons();
  const familyNav=family.length?`<details class="legacy-subcategory"><summary>Subcategories <span>${family.length}</span></summary><div>${`<button class="${selectedFamily?'':'selected'}" data-legacy-family="">All entries</button>`}${family.map((entry)=>`<button class="${selectedFamily===entry.id?'selected':''}" data-legacy-family="${escapeHtml(entry.id)}"><span>${escapeHtml(entry.name)}</span><small>${entry.earned}/${entry.count} · ${entry.earnedPoints.toLocaleString()}/${entry.points.toLocaleString()} points</small><span class="legacy-progress-track"><i style="width:${entry.points?Math.round(entry.earnedPoints/entry.points*100):0}%"></i></span></button>`).join('')}</div></details>`:'';
  const recently=recentIds.slice(0,5).map(cardById).filter(Boolean).map((entry)=>entry.name).join(' · ');
  body.innerHTML=`<section class="legacy-window-summary"><div><b>${summary.percent.toFixed(2)}%</b><span>Legacy Complete</span></div><div><b>${summary.earnedPoints.toLocaleString()} / ${summary.points.toLocaleString()}</b><span>Points</span></div><div><b>${summary.earnedCount.toLocaleString()} / ${summary.count.toLocaleString()}</b><span>Accomplishments</span></div>
    <span class="legacy-progress-track"><i style="width:${summary.percent.toFixed(2)}%"></i></span></section>
    <div class="legacy-controls"><input type="search" class="legacy-search" aria-label="Search Legacy" placeholder="Search discovered Legacy entries" value="${escapeHtml(query)}"><select class="legacy-filter" aria-label="Filter accomplishments"><option value="all" ${filterMode==='all'?'selected':''}>All</option><option value="completed" ${filterMode==='completed'?'selected':''}>Completed</option><option value="incomplete" ${filterMode==='incomplete'?'selected':''}>Incomplete</option></select><label class="legacy-notification-toggle"><input type="checkbox" data-legacy-notifications ${G.settings.legacyNotifications!==false?'checked':''}> Achievement notifications</label></div>
    <div class="legacy-main-layout"><nav class="legacy-category-nav" aria-label="Legacy categories">${categoryMenu()}</nav><section class="legacy-content"><div class="legacy-content-heading"><div><h3>${escapeHtml(selectedCategory==='recent'?'Recently Earned':LEGACY_CATEGORIES.find((item)=>item.id===selectedCategory)?.name||'Legacy')}</h3><small>${rows.length.toLocaleString()} entries · ${selectedCategory==='recent'&&recently?escapeHtml(recently):''}</small></div>${familyNav}</div><div class="legacy-entry-area ${['awards','bestiary'].includes(selectedCategory)?'collection-grid':''}">${pageRows.length?pageRows.map(renderGridRow).join(''):'<p class="legacy-no-results">No matching entries.</p>'}</div><div class="legacy-pagination"><button type="button" data-legacy-page="-1" ${page<=0?'disabled':''}>Previous</button><span>Page ${page+1} of ${pages}</span><button type="button" data-legacy-page="1" ${page>=pages-1?'disabled':''}>Next</button></div></section><aside class="legacy-detail">${detailHtml(rows.find((entry)=>entry.id===selectedId))}</aside></div>`;
  bindLegacyControls(body);
  loadVisibleCreatureArt(body,pageRows).catch((error)=>console.warn('Legacy Bestiary artwork could not be loaded:',error));
}
function bindLegacyControls(body) {
  body.querySelectorAll('[data-legacy-category]').forEach((button)=>button.addEventListener('click',()=>{selectedCategory=button.dataset.legacyCategory;selectedFamily='';selectedId='';page=0;UI.refresh();}));
  body.querySelectorAll('[data-legacy-family]').forEach((button)=>button.addEventListener('click',()=>{selectedFamily=button.dataset.legacyFamily||'';selectedId='';page=0;UI.refresh();}));
  body.querySelectorAll('[data-legacy-select]').forEach((button)=>button.addEventListener('click',()=>{if(button.disabled)return;selectedId=button.dataset.legacySelect;UI.refresh();}));
  body.querySelectorAll('[data-legacy-page]').forEach((button)=>button.addEventListener('click',()=>{page+=Number(button.dataset.legacyPage)||0;UI.refresh();}));
  const search=body.querySelector('.legacy-search');
  search?.addEventListener('input',()=>{query=search.value;page=0;const pos=search.selectionStart;UI.refresh();const next=UI.panels.get('legacy')?.body.querySelector('.legacy-search');next?.focus();next?.setSelectionRange(pos,pos);});
  body.querySelector('.legacy-filter')?.addEventListener('change',(event)=>{filterMode=event.target.value;page=0;UI.refresh();});
  body.querySelector('[data-legacy-notifications]')?.addEventListener('change',(event)=>{G.settings.legacyNotifications=event.target.checked;saveSettings();});
}
async function loadVisibleCreatureArt(body, rows) {
  const list=rows.filter((entry)=>entry.collectionKind==='creature'||entry.iconKind==='creature');
  if (!list.length) return;
  await loadEnemyArt();
  const sheets=[...new Set(list.map((entry)=>ART_BY_ID[entry.collectionId]?.sheet).filter(Boolean))];
  await loadEnemySheets(sheets);
  for (const entry of list) {
    const creatureId=entry.collectionId||entry.creatureId||entry.artId;
    const canvas=body.querySelector(`[data-creature-icon="${CSS.escape(creatureId)}"]`);
    if (!canvas) continue;
    const image=enemyImage(creatureId,null,entry.discovered?'':'dark');
    if (!image) continue;
    canvas.width=64;canvas.height=64;const context=canvas.getContext('2d');context.clearRect(0,0,64,64);context.drawImage(image,5,4,54,56);
  }
}
export function openLegacy({ achievementId = '' } = {}) {
  selectedCategory=achievementId?(cardById(achievementId)?.category||'character'):'character';
  selectedFamily='';selectedId=achievementId;page=0;query='';filterMode='all';
  UI.openPanel('legacy','Legacy',renderLegacy,{width:'min(1240px, calc(100vw - 28px))',cls:'legacy-panel'});
  sfx('ui');
  return true;
}
export function toggleLegacy() { if(UI.isOpen('legacy')){UI.closePanel('legacy');sfx('ui');return false;} return openLegacy(); }

function celebrationFor(points) { return CELEBRATIONS[Math.max(5,[5,10,25,50,100,250].filter((value)=>value<=points).pop()||5)]; }
function ensureNotificationHost() {
  let host=$('#legacy-notification');
  if(host)return host;
  host=document.createElement('aside');host.id='legacy-notification';host.className='legacy-notification-host';host.setAttribute('aria-live','polite');host.setAttribute('aria-atomic','true');
  host.innerHTML='<div class="legacy-notification-card"><div class="legacy-notification-art"></div><div class="legacy-notification-copy"><small class="legacy-notification-category"></small><b class="legacy-notification-name"></b><span class="legacy-notification-description"></span><strong class="legacy-notification-points"></strong></div><span class="legacy-notification-spell" aria-hidden="true"></span></div>';
  document.body.appendChild(host);return host;
}
function displayNextNotification() {
  if(notificationBusy)return;
  const ids=pendingLegacyNotifications(), id=ids[0];
  if(!id)return;
  const achievement=cardById(id);if(!achievement){acknowledgeLegacyNotification(id);displayNextNotification();return;}
  notificationBusy=true;
  const host=ensureNotificationHost(), preset=celebrationFor(achievement.points), art=host.querySelector('.legacy-notification-art');
  art.innerHTML=`<img src="${escapeHtml(achievement.icon||'assets/ui/menu_legacy.webp')}" alt="">`;
  host.querySelector('.legacy-notification-category').textContent=LEGACY_CATEGORIES.find((entry)=>entry.id===achievement.category)?.name||'Legacy';
  host.querySelector('.legacy-notification-name').textContent=achievement.name;
  host.querySelector('.legacy-notification-description').textContent=achievement.description;
  host.querySelector('.legacy-notification-points').textContent=`+${achievement.points} Legacy points`;
  host.classList.remove('legacy-celebration-5','legacy-celebration-10','legacy-celebration-25','legacy-celebration-50','legacy-celebration-100','legacy-celebration-250');
  host.classList.add('legacy-visible',`legacy-celebration-${achievement.points}`);
  const spell=host.querySelector('.legacy-notification-spell');spell.innerHTML=Array.from({length:preset.particles},(_,index)=>`<i style="--i:${index};--angle:${index*137.5}deg"></i>`).join('');
  playEndgameAwardRevealSound({id:`legacy-${achievement.points}-${id}`,durationMs:preset.duration,category:'legacy',...preset},0.58);
  host.onclick=()=>{acknowledgeLegacyNotification(id);host.classList.remove('legacy-visible');clearTimeout(notificationTimer);notificationBusy=false;openLegacy({achievementId:id});};
  clearTimeout(notificationTimer);
  notificationTimer=setTimeout(()=>{acknowledgeLegacyNotification(id);host.classList.remove('legacy-visible');notificationBusy=false;setTimeout(displayNextNotification,300);},Math.max(5000,preset.duration+700));
}
export function initLegacyUI() {
  if(notificationBound)return;notificationBound=true;
  ensureNotificationHost();
  window.addEventListener('velscour-legacy-unlock',displayNextNotification);
  const summary=acknowledgeLegacyMigrationSummary();
  if(summary?.credited){UI.centerMsg('LEGACY RECORD RESTORED',`${summary.credited} verifiable accomplishment${summary.credited===1?'':'s'} recognized.`,4,{soundVolume:0});}
  setTimeout(displayNextNotification,0);
}

export const LEGACY_CATALOG_COUNTS = Object.freeze({achievements:LEGACY_ACHIEVEMENTS.length,awards:AWARD_REGISTRY.length,creatures:CREATURES.length,environments:LEGACY_ENVIRONMENTS.length,classes:Object.keys(CLASSES).length});
