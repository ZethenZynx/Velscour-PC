// Full-screen menus: title, class select, hero save slots, death, victory, settings, help.
import { G, DEFAULT_SETTINGS, SETTINGS_KEY, saveSettings } from '../state.js';
import { KEY_BINDING_ACTIONS, getKeyBinding, keyBindingLabel, keyBindingConflict, setKeyBinding, resetKeyBindings } from '../core/input.js';
import { setMacroKey, MACRO_KEYS } from '../game/macros.js';
import { camera } from '../core/view.js';
import { el, escapeHtml, fmtInt } from '../core/util.js';
import { sfx, applyVolumes, initAudio } from '../core/audio.js';
import { DEFAULT_AUDIO_SETTINGS, AUDIO_VOLUME_GROUPS, AUDIO_SECTIONS, AUDIO_PRESETS, applyAudioPreset, normalizeAudioSettings } from '../core/audio-settings.js';
import { CLASS_IDS, A } from '../core/assets.js';
import { CLASSES, ATTRS } from '../data/classes.js';
import { UI, $ } from './ui.js';
import { listSaves, heroesByClass, deleteClassSaves, classSaves, writeSave, savesReadable, unreadableSaves, sanctumRecoveryReview, repairSanctumCampaignDepth, rangerAct2RepairReview, repairRangerAct2Progression } from '../game/save.js';
import { backupHeroes, listBackups } from '../game/herobackup.js';
import { heroCanvas, excitable, preloadPortraits } from './heroanim.js';
import { savedGearPreview } from '../core/gearart.js';
import { attachTitleFx } from './titlefx.js';
import { creditsScreen } from './credits.js';
import { EQUIPMENT_TIERS, shownEquip } from '../data/items.js';
import { RECENT_CHANGES } from '../data/recent-changes.js';
import { FILTER_ROWS, lootFilter, saveLootFilterSettings } from '../game/lootfilter.js';
import { validateCharName } from '../core/profanity.js';
import { loadRecentChanges, getCachedRecentChanges, getRecentChangesState, RECENT_CHANGES_REFRESH_MS } from '../game/recentchanges.js';
import { changesAfterBundledBuild, checkForGameUpdates, getGameUpdateStatus, showUpdateDialog, startGameUpdateMonitor } from '../game/updater.js';
import { GAME_BUILD_ID } from '../data/build-version.js';
import { MOUSE_CURSOR_DEFAULTS, refreshMouseCursor } from './mousecursor.js';
import { CharacterPortrait } from './characterportrait.js';
import { openHealthBarSettings } from './healthbar-settings.mjs';
import { openCustomizeUI } from './layoutcustomizer.js';
import { DISPLAY_PRESETS, normalizeDisplayScaling, resolveDisplayScaling, applyDisplayScaling } from './display-scaling.mjs';
import { GORE_PERFORMANCE_WARNING_LIMIT, GORE_PRESET_VERSION, GORE_PRESETS, MAX_CUSTOM_GORE_LIMIT, normalizeGorePreset, goreLimit } from '../gfx/goresettings.mjs';
import { applyGoreSettings } from '../gfx/vfx.js';
import { setSkipSeizureWarning } from './seizurewarning.mjs';
import { addUnifiedDiagnosticMarker, clearUnifiedDiagnosticRecording, exportUnifiedDiagnosticReport, startUnifiedDiagnosticRecording, stopUnifiedDiagnosticRecording, unifiedDiagnosticStatus } from '../core/developer-diagnostics.js';

let current = null;
let currentCleanup = null;

/** On phones, hide the browser chrome and prefer landscape (where supported). */
function goFullscreen() {
  if (!G.touch || document.fullscreenElement) return;
  const de = document.documentElement;
  const req = de.requestFullscreen || de.webkitRequestFullscreen;
  if (!req) return;
  try { const p = req.call(de, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed - fine */ }
}
function show(node) {
  hide();
  current = node;
  UI.screensEl.appendChild(node);
}
export function hide() {
  if (currentCleanup) { currentCleanup(); currentCleanup = null; }
  if (current) { current.remove(); current = null; }
}

export function titleScreen() {
  G.mode = 'title';
  let updatesAvailable = [];
  const s = el('div', 'screen');
  s.classList.add('title-screen');
  s.innerHTML = `<img class="title-logo intro" src="assets/ui/logo.webp" alt="VELSCOUR PC"><div class="title-tag">A world built upon something that should have stayed dead. <b>PC EDITION</b></div>`;
  const updateNotices = el('div', 'title-update-notices');
  updateNotices.setAttribute('aria-label', 'Game updates');
  const bundledUpdateButton = el('button', 'btn bundled-update-btn hidden', 'Update Available');
  bundledUpdateButton.type = 'button';
  bundledUpdateButton.setAttribute('aria-label', 'Reload to apply the latest game update');
  bundledUpdateButton.onclick = () => {
    if (!s.classList.contains('title-ready')) return;
    initAudio(); sfx('ui'); showUpdateDialog(updatesAvailable.length ? updatesAvailable : getCachedRecentChanges());
  };
  updateNotices.appendChild(bundledUpdateButton);
  s.appendChild(updateNotices);
  const menu = el('div', 'title-menu');
  const add = (label, fn, cls = 'btn big') => { const b = el('button', cls, label); b.onclick = () => { if (!s.classList.contains('title-ready')) return; initAudio(); sfx('ui'); goFullscreen(); fn(b); }; menu.appendChild(b); return b; };
  // Rebuild from local browser saves whenever the title is shown.
  const fill = () => {
    menu.textContent = '';
    const last = listSaves()[0];
    const used = Object.keys(heroesByClass()).length;
    if (last) add(`Continue<br><span style="font-size:13px;color:#a8977c">${escapeHtml(last.name)} · Lv ${last.level} ${CLASSES[last.classId].name} · Depth ${last.depth}</span>`, () => {
      const c = listSaves()[0];
      if (c) G.game.loadChar(c);
    });
    add(`Heroes <span style="font-size:13px;color:#a8977c">· ${used}/${CLASS_IDS.length}</span>`, () => classSelect(last ? last.classId : 'paladin'));
    add('Configuration', settingsDialog, 'btn');
    bundledUpdateButton.classList.toggle('hidden', !getGameUpdateStatus().available);
    add('Check for Updates', async (button) => {
      button.disabled = true; button.textContent = 'Checking for updates...';
      const result = await checkForGameUpdates();
      if (button.isConnected) { button.disabled = false; button.textContent = 'Check for Updates'; }
      if (result.status === 'available' || result.status === 'latest') await refreshChanges(true);
      if (result.status === 'available') showUpdateDialog(getCachedRecentChanges());
      else if (result.status === 'latest') UI.dialog({ title: 'Game Up to Date', html: '<p>You are running the latest version available on GitHub Pages.</p>', buttons: [{ label: 'Done' }] });
      else if (result.status === 'ahead') UI.dialog({ title: 'Game Up to Date', html: '<p>This running build is newer than the version currently deployed on GitHub Pages.</p>', buttons: [{ label: 'Done' }] });
      else UI.dialog({ title: 'Unable to Check for Updates', html: `<p>Unable to check for updates from GitHub Pages. ${escapeHtml(result.error || 'Check your connection and try again.')}</p>`, buttons: [{ label: 'Done' }] });
    }, 'btn');
    add('Credits', () => creditsScreen(titleScreen), 'btn');
    add('How to Play', helpDialog, 'btn');
  };
  fill();
  s.refresh = fill;
  s.appendChild(menu);
  const wikiBtn = el('a', 'title-wiki-btn');
  wikiBtn.id = 'title-wiki-btn';
  wikiBtn.href = new URL('wiki.html', window.location.href).href;
  wikiBtn.target = '_blank';
  wikiBtn.rel = 'noopener noreferrer';
  wikiBtn.title = 'Open the Velscour PC Wiki in a new tab';
  wikiBtn.setAttribute('aria-label', 'Open the Velscour PC Wiki in a new tab');
  wikiBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg><span>Wiki</span>`;
  wikiBtn.addEventListener('click', (event) => {
    if (!s.classList.contains('title-ready')) { event.preventDefault(); return; }
    initAudio(); sfx('ui');
  });
  s.appendChild(wikiBtn);
  const changes = el('div', 'title-changes');
  changes.setAttribute('aria-label', 'Recent Changes');
  changes.innerHTML = `<section class="recent-changes-window" aria-labelledby="recent-changes-title"><header><h2 id="recent-changes-title">Recent Changes</h2></header><p class="recent-changes-status" aria-live="polite"></p><ul class="recent-changes-list"></ul></section>`;
  const changesList = changes.querySelector('.recent-changes-list');
  const changesStatus = changes.querySelector('.recent-changes-status');
  const formatDate = (date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 'Date unavailable';
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  };
  const renderChanges = (items, source = getRecentChangesState()) => {
    const groups = [];
    for (const item of items) {
      const date = item.date || '';
      let group = groups[groups.length - 1];
      if (!group || group.date !== date) groups.push(group = { date, items: [] });
      group.items.push(item);
    }
    changesList.replaceChildren();
    if (!groups.length) {
      const empty = document.createElement('li');
      empty.className = 'recent-changes-empty';
      empty.textContent = 'No saved commit history yet. Connect to GitHub and reopen this window to load changes from Velscour PC.';
      changesList.appendChild(empty);
    }
    for (const group of groups) {
      const dateHeading = document.createElement('li');
      dateHeading.className = 'change-date';
      const time = document.createElement('time');
      if (group.date) time.dateTime = group.date;
      time.textContent = formatDate(group.date);
      dateHeading.appendChild(time);
      changesList.appendChild(dateHeading);
      for (const item of group.items) {
        const entry = document.createElement('li');
        entry.className = 'recent-change-entry';
        const badge = document.createElement('span');
        badge.className = `recent-change-category ${item.category === 'Maintenance' ? 'maintenance' : item.category === 'Game update' ? 'game-update' : 'other-change'}`;
        badge.textContent = item.category || 'Commit';
        const title = document.createElement('strong');
        title.textContent = item.title || 'Untitled commit';
        const meta = document.createElement('div');
        meta.className = 'recent-change-meta';
        if (item.author) {
          const author = document.createElement('span');
          author.textContent = item.author;
          meta.appendChild(author);
        }
        if (item.url) {
          const link = document.createElement('a');
          link.href = item.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = `Commit ${item.shortSha || String(item.sha || '').slice(0, 7)}`;
          meta.appendChild(link);
        }
        entry.append(badge, title, meta);
        if (item.summary) {
          const summary = document.createElement('p');
          summary.className = 'recent-change-summary';
          summary.textContent = item.summary;
          entry.appendChild(summary);
        }
        if (item.body && item.body !== item.summary) {
          const details = document.createElement('details');
          details.className = 'recent-change-details';
          const summary = document.createElement('summary');
          summary.textContent = 'Commit details';
          const body = document.createElement('pre');
          body.textContent = item.body;
          details.append(summary, body);
          entry.appendChild(details);
        }
        changesList.appendChild(entry);
      }
    }
    const updated = source.savedAt ? formatDate(new Date(source.savedAt).toISOString().slice(0, 10)) : '';
    if (source.kind === 'live') changesStatus.textContent = `Fresh commit history from ZethenZynx/Velscour-PC · refreshed ${updated}`;
    else if (source.kind === 'loading') changesStatus.textContent = items.length ? 'Checking GitHub; showing cached commit history…' : 'Loading commits from Velscour PC…';
    else if (source.kind === 'stale') changesStatus.textContent = `GitHub unavailable (${source.message || 'request failed'}); showing cached commit history${updated ? ` from ${updated}` : ''}.`;
    else if (source.kind === 'unavailable') changesStatus.textContent = `Could not load commits from GitHub (${source.message || 'offline'}). Reopen this window when online.`;
    else if (source.kind === 'cached') changesStatus.textContent = `Cached commit history from ZethenZynx/Velscour-PC · refreshed ${updated}`;
    else changesStatus.textContent = 'Bundled commit history (offline fallback; not a live deployment check).';
    if (source.bundledFallback) {
      if (source.kind === 'loading') changesStatus.textContent = 'Checking GitHub; showing bundled offline commit history.';
      else if (source.kind === 'stale' || source.kind === 'unavailable') changesStatus.textContent = `GitHub unavailable (${source.message || 'offline'}); showing bundled offline commit history.`;
      else changesStatus.textContent = 'Bundled offline commit history; no live or cached commits available.';
    }
  };
  const initialChanges = getCachedRecentChanges();
  renderChanges(initialChanges.length ? initialChanges : RECENT_CHANGES,
    initialChanges.length ? getRecentChangesState() : { kind: 'bundled', bundledFallback: true });
  s.appendChild(changes);
  const foot = el('div', 'title-foot');
  s.appendChild(foot);
  foot.textContent = 'Rough draft · placeholder art · progress saves in this browser';
  const gate = el('div', 'title-gate', G.touch ? 'Tap to awaken' : 'Click to awaken');
  s.appendChild(gate);
  show(s);
  const refreshChanges = (forceRefresh = false) => {
    const pending = loadRecentChanges({ forceRefresh });
    const cached = getCachedRecentChanges();
    renderChanges(cached.length ? cached : RECENT_CHANGES,
      { ...getRecentChangesState(), bundledFallback: !cached.length });
    return pending.then((items) => {
    if (current !== s) return;
    renderChanges(items.length ? items : RECENT_CHANGES,
      { ...getRecentChangesState(), bundledFallback: !items.length });
    const nextUpdates = changesAfterBundledBuild(items);
    const before = updatesAvailable.map((item) => `${item.date || ''}\u0000${item.title || ''}`).join('\n');
    const after = nextUpdates.map((item) => `${item.date || ''}\u0000${item.title || ''}`).join('\n');
    updatesAvailable = nextUpdates;
    if (before !== after) fill();
    });
  };
  const recentChangesListener = () => {
    if (current !== s) return;
    const items = getCachedRecentChanges();
    renderChanges(items.length ? items : RECENT_CHANGES,
      { ...getRecentChangesState(), bundledFallback: !items.length });
    const nextUpdates = changesAfterBundledBuild(items);
    const before = updatesAvailable.map((item) => `${item.date || ''}\u0000${item.title || ''}`).join('\n');
    const after = nextUpdates.map((item) => `${item.date || ''}\u0000${item.title || ''}`).join('\n');
    updatesAvailable = nextUpdates;
    if (before !== after) fill();
  };
  document.addEventListener('velscour-recent-changes-updated', recentChangesListener);
  refreshChanges();
  let lastObservedDeployment = getGameUpdateStatus().deployedBuildId;
  const updateStateListener = (event) => {
    const detail = event.detail;
    if (current === s) bundledUpdateButton.classList.toggle('hidden', !detail?.available);
    if ((detail?.status === 'available' || detail?.status === 'latest') && detail.deployedBuildId !== lastObservedDeployment) {
      lastObservedDeployment = detail.deployedBuildId;
      if (current === s) void refreshChanges(true);
    }
  };
  document.addEventListener('velscour-update-status', updateStateListener);
  startGameUpdateMonitor();
  const refreshTimer = setInterval(refreshChanges, RECENT_CHANGES_REFRESH_MS);
  currentCleanup = () => {
    clearInterval(refreshTimer);
    document.removeEventListener('velscour-update-status', updateStateListener);
    document.removeEventListener('velscour-recent-changes-updated', recentChangesListener);
  };
  attachTitleFx(s, s.querySelector('.title-logo'), {
    tag: s.querySelector('.title-tag'),
    menu,
    gate,
    onAwaken: (proceed) => showSeizureWarningSplash(proceed),
  });
  if (!unreadableNoted && !savesReadable()) {
    unreadableNoted = true;
    UI.dialog({ title: 'Saved heroes unreadable', html: '<p>The heroes saved in this browser could not be read. VELSCOUR will not write over them: before anything new is saved, the old data is set aside.</p><p class="dim">Configuration &gt; Hero backups can download it, so it can be recovered.</p>', buttons: [{ label: 'OK' }] });
  }
}

/** Photosensitive Epilepsy & Seizure Warning splash screen shown upon awakening the game. */
export function showSeizureWarningSplash(onContinue) {
  const splash = el('div', 'seizure-warning-splash');
  const card = el('div', 'seizure-warning-card');

  card.innerHTML = `
    <div class="seizure-warning-icon">⚠️</div>
    <h2 class="seizure-warning-title">PHOTOSENSITIVE EPILEPSY &amp; SEIZURE WARNING</h2>
    <h3 class="seizure-warning-subtitle">WARNING: FLASHING LIGHTS AND VISUAL EFFECTS</h3>
    <div class="seizure-warning-body">
      <p>This game contains flashing lights, strobing effects, rapidly changing colors, and visual patterns that may trigger seizures or other adverse reactions in individuals with photosensitive epilepsy or other visual sensitivities.</p>
      <p>Some individuals may experience seizures when exposed to certain flashing lights or visual patterns, even if they have no prior history of epilepsy or seizures.</p>
      <p>Stop playing immediately if you experience dizziness, visual disturbances, eye or muscle twitching, involuntary movements, confusion, disorientation, or loss of awareness.</p>
      <p>If you experience a seizure, seek medical attention. Consult a healthcare professional before playing if you have a history of seizures or photosensitivity.</p>
      <p class="seizure-warning-advisory">PLAYER DISCRETION IS ADVISED.</p>
    </div>
    <div class="seizure-warning-toggle">
      <label class="seizure-toggle-label">
        <input type="checkbox" id="seizure-reduce-flashing-checkbox" ${G.settings.reduceFlashing ? 'checked' : ''}>
        <span>Reduce flashing &amp; strobing visual effects</span>
      </label>
      <label class="seizure-toggle-label">
        <input type="checkbox" id="seizure-skip-warning-checkbox" ${G.settings.skipSeizureWarning ? 'checked' : ''}>
        <span>Don't show this warning again</span>
      </label>
    </div>
    <div class="seizure-warning-prompt">${G.touch ? 'Tap anywhere to continue' : 'Click anywhere to continue'}</div>
  `;

  splash.appendChild(card);
  document.body.appendChild(splash);

  const checkbox = card.querySelector('#seizure-reduce-flashing-checkbox');
  const skipWarningCheckbox = card.querySelector('#seizure-skip-warning-checkbox');
  if (checkbox) {
    checkbox.onchange = (e) => {
      e.stopPropagation();
      G.settings.reduceFlashing = !!checkbox.checked;
      saveSettings();
    };
    checkbox.onclick = (e) => e.stopPropagation();
    checkbox.onpointerdown = (e) => e.stopPropagation();
  }

  let closed = false;
  const allowDismissAt = performance.now() + 400; // guard against the awaken tap immediately dismissing

  const dismiss = (e) => {
    if (closed || performance.now() < allowDismissAt) return;
    if (e && e.target && (e.target === checkbox || e.target.closest('.seizure-toggle-label'))) return;
    closed = true;
    setSkipSeizureWarning(G.settings, skipWarningCheckbox?.checked);
    saveSettings();
    window.removeEventListener('keydown', onKeyDown);
    splash.classList.add('fading');
    setTimeout(() => {
      splash.remove();
      if (onContinue) onContinue();
    }, 280);
  };

  const onKeyDown = (e) => {
    if (closed || performance.now() < allowDismissAt) return;
    if (e.key === 'Tab') return;
    dismiss();
  };

  splash.addEventListener('click', dismiss);
  splash.addEventListener('pointerup', dismiss);
  window.addEventListener('keydown', onKeyDown);
}
let unreadableNoted = false;
if (typeof addEventListener === 'function') addEventListener('velscour-save-blocked', () => {
  UI.dialog({ title: 'Not saving', html: '<p>The heroes saved in this browser could not be read, and there was no room to set them aside, so the game is not saving over them. Free some browser storage (or use another browser) and reload.</p>', buttons: [{ label: 'OK' }] });
});

// ------------------------------------------------------------ local hero backups
const WHY = { restore: 'replaced by a restored backup' };
/** Settings > Hero backups: local restore points and unreadable save recovery copies. */
export function backupsDialog() {
  const d = UI.dialog({ title: 'Hero Backups', html: '<p class="dim">Loading…</p>', buttons: [{ label: 'Done' }], cls: 'backups-dialog' });
  const body = d.box.querySelector('.dlg-body');
  Promise.all([listBackups().catch(() => null), unreadableSaves()]).then(([list, raws]) => {
    if (!d.box.isConnected) return;
    if (!list && !raws.length) { body.innerHTML = '<p>Backups can\'t be opened in this browser.</p>'; return; }
    list = list || [];
    if (!list.length && !raws.length) { body.innerHTML = '<p>No local hero backups yet. Recovery copies are kept here when you restore an older backup or when saved data cannot be read.</p>'; return; }
    body.innerHTML = `<p class="dim" style="font-size:12px">${G.mode === 'game' ? 'Return to the title screen to restore a hero.' : 'Restoring makes that copy the class\'s hero; the one it replaces is backed up too.'}</p><div class="backup-list"></div>`;
    const box = body.querySelector('.backup-list');
    for (const r of raws) {   // unreadable save data set aside by save.js: download it for recovery
      const row = el('div', 'backup-row', `<span><b>Unreadable saved heroes</b> · ${fmtInt(Math.ceil(r.text.length / 1024))} KB<br><span class="dim">set aside before a new save · ${new Date(r.at).toLocaleString()}</span></span>`);
      const btn = el('button', 'btn small', 'Download');
      btn.onclick = () => {
        sfx('ui');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.text], { type: 'application/json' }));
        a.download = `velscour-unreadable-saves-${new Date(r.at).toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
      row.appendChild(btn);
      box.appendChild(row);
    }
    for (const b of list) {
      const h = b.hero, C = CLASSES[b.cls];
      const row = el('div', 'backup-row', `<span><b>${escapeHtml(h.name)}</b> · ${C ? C.name : escapeHtml(b.cls)} · Lv ${h.level} · Depth ${h.depth} · ${fmtInt(h.gold || 0)} gold<br><span class="dim">${WHY[b.why] || escapeHtml(b.why)} · ${new Date(b.at).toLocaleString()}</span></span>`);
      const btn = el('button', 'btn small', 'Restore');
      btn.disabled = G.mode === 'game';
      btn.onclick = () => {
        sfx('ui');
        UI.confirm('Restore hero?', `Make this copy of ${escapeHtml(h.name)} (Level ${h.level}) your ${C ? C.name : 'hero'}? The current one is kept as a backup.`, async () => {
          try { await backupHeroes(classSaves(b.cls), 'restore'); } catch (e) { UI.dialog({ title: 'Hero Backups', html: '<p>Could not back up the current hero first, so nothing was restored.</p>', buttons: [{ label: 'OK' }] }); return; }
          writeSave(JSON.parse(JSON.stringify(h)));
          d.close();
          if (current && current.refresh) current.refresh();
          UI.dialog({ title: 'Hero Backups', html: `<p>${escapeHtml(h.name)} is restored.</p>`, buttons: [{ label: 'OK' }] });
        }, 'Restore');
      };
      row.appendChild(btn);
      box.appendChild(row);
    }
  }).catch((e) => { console.warn(e); if (d.box.isConnected) body.innerHTML = '<p>Backups can\'t be opened in this browser.</p>'; });
  return d;
}

const plaque = (name) => `<div class="plaque"><span>${escapeHtml(name)}</span></div>`;

/** Hero select: one hero per class. A class with a hero plays it; an empty class names and starts a new one.
 * Delete arms delete mode: the next class picked with a hero is deleted (after a confirm), freeing that class. */
export function classSelect(sel = 'paladin', back = titleScreen) {
  const heroes = heroesByClass();
  let delMode = false;
  preloadPortraits(CLASS_IDS);
  const s = el('div', 'screen class-screen');
  s.appendChild(el('h2', 'screen-title', `CHOOSE YOUR HERO <small>${Object.keys(heroes).length} of ${CLASS_IDS.length} heroes</small>`));
  const grid = el('div', 'class-grid');
  const info = el('div', 'class-info');
  const bigBox = el('div', 'class-big');
  const big = heroCanvas(sel, 'hero-cv');
  bigBox.appendChild(big.canvas);
  excitable(bigBox, big);
  const text = el('div', 'class-text');
  info.append(bigBox, text);
  const cards = {};
  const showSavedGear = (id, anim) => {
    const h = heroes[id];
    if (!h || !h.equip) return;
    const look = shownEquip(h);
    savedGearPreview(id, look.body, look.head, look.weapon, look.offhand).then(art => {
      if (!art || !s.isConnected || anim.id !== id) return;
      anim.setArt(art);
      anim.canvas.dataset.gearPreview = 'ready';
    });
  };
  const row = el('div', 'row');
  const name = el('input', 'name-input');
  const go = el('button', 'btn big', 'Begin');
  const renameBtn = el('button', 'btn', 'Rename');
  const delBtn = el('button', 'btn red', 'Delete');
  const renderInfo = () => {
    const C = CLASSES[sel], h = heroes[sel];
    big.setId(sel);
    showSavedGear(sel, big);
    const slots = { weapon: 'Weapon', offhand: 'Offhand', head: 'Helmet', shoulders: 'Shoulders', body: 'Chest', bracers: 'Bracers', hands: 'Gloves', belt: 'Belt', cloak: 'Cloak', legs: 'Legs', feet: 'Boots', necklace: 'Necklace', ring1: 'Ring I', ring2: 'Ring II', ring3: 'Ring III', ring4: 'Ring IV', trinket1: 'Trinket I', trinket2: 'Trinket II' };
    const gear = h && h.equip ? Object.entries(slots).filter(([slot]) => h.equip[slot])
      .map(([slot, label]) => '<span><b>' + label + ':</b> ' + escapeHtml(h.equip[slot].name || h.equip[slot].base || 'Equipped') + '</span>').join('') : '';
    text.innerHTML = (h ? `<h2>${escapeHtml(h.name)}</h2><p><b style="color:#ffd34a">Level ${h.level} ${C.name}</b> · Depth ${h.depth} · Deepest ${h.deepest || 0} · ${fmtInt(h.gold)} gold</p>` : `<h2>${C.name}</h2>`) +
      `<p>${escapeHtml(C.desc)}</p><p class="dim">Skill trees: <b style="color:#e9dcc4">${C.trees.join(' · ')}</b><br>Primary attribute: <b style="color:#ffd34a">${ATTRS[C.primary].name}</b> · Life ${C.life} · Mana ${C.mana}</p>` +
      (gear ? '<div class="class-gear-summary" aria-label="Saved equipped gear">' + gear + '</div>' : '');
    for (const id in cards) {
      cards[id].classList.toggle('sel', id === sel);
      const cardName = cards[id].querySelector('.plaque span');
      if (cardName && heroes[id]) cardName.textContent = heroes[id].name;
    }
    name.style.display = h ? 'none' : '';
    go.innerHTML = h ? 'Play' : 'Begin';
    renameBtn.disabled = !h || delMode;
    renameBtn.title = h ? 'Rename this hero' : 'Select a saved hero to rename';
    s.classList.toggle('del-mode', delMode);
    delBtn.innerHTML = delMode ? 'Cancel' : 'Delete';
  };
  const delHero = (id) => {
    delMode = false;
    renderInfo();
    UI.confirm('Delete hero?', `Permanently delete ${escapeHtml(heroes[id].name)}, the ${CLASSES[id].name}? You can then start a new ${CLASSES[id].name}.`, () => { deleteClassSaves(id); classSelect(id, back); }, 'Delete');
  };
  for (const id of CLASS_IDS) {
    const card = el('div', 'class-card' + (heroes[id] ? ' has-hero' : ''));
    const anim = heroCanvas(id);
    card.appendChild(anim.canvas);
    showSavedGear(id, anim);
    const h = heroes[id];
    if (h) card.insertAdjacentHTML('beforeend', `<div class="card-lv">Lv ${h.level}</div>`);
    card.insertAdjacentHTML('beforeend', plaque(h ? h.name : CLASSES[id].name));
    card.dataset.id = id;
    excitable(card, anim);
    card.onclick = () => {
      if (delMode && heroes[id]) { sfx('ui'); delHero(id); return; }
      if (sel !== id) { sel = id; sfx('ui'); renderInfo(); } anim.burst(1.2); big.burst(1.4);
    };
    card.ondblclick = () => { if (!delMode) start(); };
    grid.appendChild(card);
    cards[id] = card;
  }
  s.appendChild(grid);
  s.appendChild(info);
  row.style.justifyContent = 'center';
  row.style.margin = '6px 0 14px';
  name.placeholder = 'Hero name';
  name.maxLength = 18;
  const backBtn = el('button', 'btn', 'Back');
  backBtn.onclick = () => { sfx('ui'); back(); };
  renameBtn.onclick = () => {
    const h = heroes[sel];
    if (!h || delMode) return;
    const dialog = UI.dialog({
      title: 'Rename Hero',
      html: `<p>Choose a new name for ${escapeHtml(h.name)}.</p><input class="name-input rename-hero-input" type="text" maxlength="18" value="${escapeHtml(h.name)}" aria-label="Hero name">`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Confirm', cls: 'amber', keepOpen: true, fn: (close) => {
          const field = dialog.box.querySelector('.rename-hero-input');
          const val = validateCharName(field.value);
          const error = dialog.box.querySelector('.rename-hero-error');
          if (!val.valid) {
            if (error) error.textContent = val.error;
            else field.insertAdjacentHTML('afterend', `<p class="rename-hero-error" role="alert">${escapeHtml(val.error)}</p>`);
            field.focus(); field.select();
            return;
          }
          if (!writeSave({ ...h, name: val.name })) {
            if (error) error.textContent = 'The new name could not be saved. Please try again.';
            else field.insertAdjacentHTML('afterend', '<p class="rename-hero-error" role="alert">The new name could not be saved. Please try again.</p>');
            return;
          }
          h.name = val.name;
          if (G.char?.id === h.id) G.char.name = val.name;
          renderInfo();
          close();
        } },
      ],
      cls: 'rename-hero-dialog',
    });
    const field = dialog.box.querySelector('.rename-hero-input');
    field.focus(); field.select();
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); dialog.box.querySelector('.row .btn.amber')?.click(); }
    });
  };
  delBtn.onclick = () => {
    sfx('ui');
    if (!Object.keys(heroes).length) return;
    if (!delMode && heroes[sel]) { delHero(sel); return; }
    delMode = !delMode;
    renderInfo();
  };
  const start = async () => {
    sfx('ui');
    const h = heroesByClass()[sel];
    if (h) {
      G.game.loadChar(h);
    } else {
      const enteredName = name.value.trim() || CLASSES[sel].name;
      const val = validateCharName(enteredName);
      if (!val.valid) {
        UI.alert('Invalid Name', val.error);
        return;
      }
      G.game.newChar(sel, val.name);
    }
  };
  go.onclick = start;
  name.onkeydown = (e) => { if (e.key === 'Enter') start(); };
  row.append(backBtn, renameBtn, delBtn, name, go);
  s.appendChild(row);
  renderInfo();
  show(s);
  s.refresh = () => classSelect(sel, back);
}

/** The taunt is selected once when the character's death is recorded. */
export function deathScreen(depth, killer, onReturn, o = {}) {
  const s = el('div', 'screen');
  const taunt = o.taunt && typeof o.taunt.quote === 'string' ? o.taunt : { quote: 'Even now, you mistake an ending for a lesson.', speaker: 'Velscour' };
  s.innerHTML = `<div class="death-title">YOU HAVE DIED</div><p style="font-size:18px">Slain ${o.where || `on Depth ${depth}`}${killer ? ` by <b style="color:#ff8060">${escapeHtml(killer)}</b>` : ''}.</p><p class="death-taunt" style="max-width:560px;text-align:center;padding:12px 18px 4px;font-style:italic;line-height:1.5">&ldquo;${escapeHtml(taunt.quote)}&rdquo;</p><div class="death-taunt-speaker" style="text-align:center;color:#d8bd83;padding:0 12px 14px">&mdash; ${escapeHtml(taunt.speaker || 'Velscour')}</div>`;
  const b = el('button', 'btn big red', 'Return to Town');
  b.onclick = () => { sfx('ui'); hide(); onReturn(); };
  s.appendChild(b);
  show(s);
}

export function victoryScreen(onContinue) {
  const c = G.char;
  const s = el('div', 'screen');
  s.innerHTML = `<img class="title-logo" src="assets/ui/logo.webp" style="max-height:28vh"><div class="death-title" style="color:#ffb030;text-shadow:0 0 30px #f80">VELSCOUR HAS FALLEN</div>
  <p style="font-size:18px;text-align:center;max-width:620px;padding:0 12px">${escapeHtml(c.name)} the ${CLASSES[c.classId].name} has slain the Demon Lord at the bottom of the world.</p>
  <p class="dim">Level ${c.level} · ${fmtInt(c.kills || 0)} kills · ${c.deaths || 0} deaths</p>
  <p class="dim" style="text-align:center;max-width:560px">The campaign is complete. Endless Torment begins at Depth 101 and has no final depth.</p>`;
  const b = el('button', 'btn big', 'Continue');
  b.onclick = () => { sfx('ui'); hide(); onContinue(); };
  s.appendChild(b);
  show(s);
}

let activeSettingsCategory = 'gameplay';
let activeSettingsSubcategory = '';

const SETTINGS_CATEGORY_ORDER = [
  ['gameplay', 'Gameplay'], ['combat', 'Combat'], ['controls', 'Controls and Keybindings'],
  ['graphics', 'Graphics'], ['display', 'Display'], ['audio', 'Audio'],
  ['interface', 'User Interface'], ['accessibility', 'Accessibility'],
  ['loot', 'Loot and Automatic Pickup'], ['advanced', 'Advanced Settings'],
];

const SETTINGS_SEARCH_TERMS = {
  fpsCap: 'fps frame rate frames per second limit refresh rate stutter performance',
  interfaceScale: 'ui size resolution screen scaling layout preset 720p 1080p 4k ultrawide',
  interfaceFontScale: 'text size font readability resolution',
  lootFilter: 'loot filter equipment tiers other loot automatic pickup gold gems potions orbs sigils keys',
  autoEquip: 'gear equipment auto equip empty slot',
  showActionBarKeybindPanels: 'action bar hotbar ability shortcut key label compact mode',
  dmgNumbers: 'floating damage numbers combat text hits',
  showHeroStats: 'character stats damage meter damage per second dps',
  transparentHeroStatsBackground: 'transparent character stats background border plaque',
  transparentDamageMeterBackground: 'transparent damage meter background border',
  showTargetBox: 'target enemy portrait health information', showTargetSprite: 'target enemy portrait artwork', showEnemyInformation: 'enemy target name rarity rank depth statistics affixes resistances',
  tickerSize: 'message ticker notification size', tkWarn: 'combat warning notifications', tkQuest: 'quest progression notifications',
  tkLoot: 'loot notifications', tkAuto: 'automatic play notifications', tkInfo: 'general messages notifications',
  allItemNames: 'loot labels ground item names show every drop',
  outlines: 'character enemy pet visibility outline darkness spells', wallLines: 'wall base terrain visibility',
  hiResHero: 'high resolution player character armor sprites', heldGear: 'held weapons off hand character graphics', heldFx: 'weapon gear sparks effects',
  dkBlade: 'death knight sword blade weapon rendering', shake: 'screen shake combat effects', reduceFlashing: 'photosensitivity strobe flash accessibility',
  autoSummon: 'summon minion pet totem turret recast', noSkipCine: 'cutscene playback speed', skipCutscenes: 'cutscene camera transition',
  skipSeizureWarning: 'photosensitivity startup warning',
  reduceFlashing: 'photosensitivity accessibility flashes strobe',
  pauseMenus: 'pause game when menu opens',
  zoom: 'camera view distance magnification',
  tabMapTransparency: 'map opacity terrain transparency map readability',
  inventoryEquipmentRecommendationGlows: 'inventory equipment highlights upgrade recommendations glow',
  allItemNames: 'loot labels ground item names show every drop',
  ticker: 'notifications messages event announcements banner',
  groupedDamageNumbers: 'grouped floating damage numbers aggregate combine nearby damage combat feedback',
  keybinds: 'keyboard shortcuts controls bindings',
  mouseCursor: 'pointer cursor appearance color trail locator',
  developerMode: 'diagnostics profiler recording debug technical',
};
const SETTINGS_SEARCH_LABELS = { fpsCap: 'Frame rate cap', interfaceScale: 'Overall interface scale', interfaceFontScale: 'Font size', lootFilter: 'Loot Filter', autoEquip: 'Auto-equip gear', showActionBarKeybindPanels: 'Show Action Bar Keybind Panels', dmgNumbers: 'Damage numbers', groupedDamageNumbers: 'Grouped Damage Numbers', ticker: 'Message ticker', zoom: 'Camera zoom', tabMapTransparency: 'TAB Map Transparency' };

function settingsControlId(control) {
  return control?.dataset.k || control?.dataset.cursor || control?.dataset.portrait || control?.dataset.audioSetting || control?.dataset.audioVolume || control?.dataset.displayPreset || control?.dataset.gorePreset
    || (control?.matches('[data-interface-scale]') ? 'interfaceScale' : control?.matches('[data-interface-font-scale]') ? 'interfaceFontScale' : '');
}

function classifySettingsField(field, paneName) {
  const controls = [...field.querySelectorAll('input,select,button,[data-audio-volume],[data-audio-setting]')];
  const has = (selector) => controls.some((control) => control.matches(selector));
  const key = controls.find((control) => control.dataset.k)?.dataset.k;
  const category = (id, subcategory, legacyPane = paneName) => ({ id, subcategory, legacyPane });
  if (field.matches('.update-build-info,.sanctum-recovery-note') || has('[data-ranger-act2-recovery],[data-sanctum-recovery]')) return category('advanced', 'Game Maintenance', 'general');
  if (field.matches('.developer-settings-note,.performance-recommendation')) return category('graphics', 'Performance', 'graphics');
  if (field.matches('.gore-performance-warning')) return category('graphics', 'Visual Effects', 'graphics');
  if (field.matches('.display-scale-status')) return category('display', 'Interface Scaling', 'graphics');
  if (field.matches('.cursor-live-preview')) return category('interface', 'Mouse Cursor', 'mouseCursor');
  if (has('[data-audio-volume],[data-audio-setting],[data-audio-mute],[data-audio-reset]')) {
    const section = controls.find((control) => control.closest('[data-audio-section]'))?.closest('[data-audio-section]');
    const sectionTitle = section?.querySelector('summary')?.textContent || '';
    const audioSub = section?.dataset.audioSection === 'sound-levels' || controls.some((control) => control.dataset.audioSetting === 'preset') ? 'Sound Levels'
      : section?.dataset.audioSection === 'music-ambience' ? 'Music and Ambience'
        : section?.dataset.audioSection === 'advanced-audio' || /performance/i.test(sectionTitle) || /performance/i.test(field.textContent) ? 'Advanced Audio' : 'Sound Levels';
    return category('audio', audioSub, 'audio');
  }
  if (paneName === 'audio') return category('audio', /preset/i.test(field.textContent) ? 'Sound Levels' : 'Advanced Audio', 'audio');
  if (paneName === 'controls') return category('controls', 'Keyboard Bindings', 'controls');
  if (paneName === 'developer') return category('advanced', 'Diagnostics', 'developer');
  if (paneName === 'mouseCursor') return category('interface', 'Mouse Cursor', 'mouseCursor');
  if (paneName === 'general') {
    if (has('[data-check-game-updates],[data-backups],[data-ranger-act2-recovery],[data-sanctum-recovery]')) return category('advanced', 'Game Maintenance', 'general');
    if (key === 'autoEquip' || has('[data-loot-filter]')) return category('loot', 'Loot Filter', 'general');
    if (key === 'autoSummon') return category('gameplay', 'Character and Progression', 'general');
    if (key === 'skipSeizureWarning') return category('accessibility', 'Visual Assistance', 'general');
    return category('gameplay', 'General', 'general');
  }
  if (paneName === 'graphics') {
    if (has('[data-display-preset],[data-interface-scale],[data-interface-font-scale],[data-reset-display-scaling]')) return category('display', 'Interface Scaling', 'graphics');
    if (key === 'zoom') return category('display', 'Camera and View', 'graphics');
    if (key === 'tabMapTransparency') return category('interface', 'Maps', 'graphics');
    if (key === 'shake' || key === 'reduceFlashing') return category('accessibility', 'Visual Assistance', 'graphics');
    if (key === 'fpsCap' || has('[data-performance-preset],[data-adaptive-performance]')) return category('graphics', 'Performance', 'graphics');
    if (has('[data-gore-preset],[data-gore-custom],[data-gore-limit]')) return category('graphics', 'Visual Effects', 'graphics');
    if (key === 'outlines' || key === 'wallLines') return category('graphics', 'Environment', 'graphics');
    if (key === 'hiResHero' || key === 'heldGear' || key === 'heldFx' || key === 'dkBlade') return category('graphics', 'Rendering', 'graphics');
    return category('graphics', 'Rendering', 'graphics');
  }
  if (paneName === 'hud') {
    if (key === 'autoEquip' || has('[data-loot-filter]')) return category('loot', 'Loot Filter', 'hud');
    if (key === 'allItemNames') return category('loot', 'Loot Filter', 'hud');
    if (key === 'inventoryEquipmentRecommendationGlows') return category('loot', 'Item Highlighting', 'hud');
    if (key === 'dmgNumbers' || key === 'groupedDamageNumbers' || key === 'ticker' || key?.startsWith('tk') || key === 'showTargetBox' || key === 'showTargetSprite' || key === 'showEnemyInformation' || key === 'minionCounts') return category('combat', key === 'showTargetBox' || key === 'showTargetSprite' || key === 'showEnemyInformation' ? 'Target Information' : 'Combat Feedback', 'hud');
    if (has('[data-portrait]') || key === 'showActionBarKeybindPanels' || key === 'showHeroStats' || has('[data-health-bars-open]')) return category('interface', 'HUD and Action Bar', 'hud');
    return category('interface', 'HUD and Action Bar', 'hud');
  }
  return category('gameplay', 'General');
}

function wrapSettingsFields(root) {
  const fields = [];
  for (const pane of root.querySelectorAll('.settings-tab-pane')) {
    const paneName = pane.dataset.pane;
    for (const grid of pane.querySelectorAll('.settings-grid,.cursor-settings-grid,.audio-advanced-grid')) {
      const children = [...grid.children];
      for (let i = 0; i < children.length;) {
        const first = children[i];
        if (first.classList.contains('settings-field')) { fields.push(first); i++; continue; }
        const pair = first.tagName === 'LABEL' && children[i + 1] && children[i + 1].tagName !== 'LABEL' ? [first, children[i + 1]] : [first];
        const wrapper = document.createElement('div');
        wrapper.className = 'settings-field';
        grid.insertBefore(wrapper, first);
        for (const node of pair) wrapper.appendChild(node);
        fields.push(wrapper); i += pair.length;
      }
    }
    const audioPreset = pane.querySelector('.audio-preset-row');
    if (audioPreset) fields.push(audioPreset);
    for (const row of pane.querySelectorAll('.audio-volume-row')) fields.push(row);
    for (const section of pane.querySelectorAll('.audio-settings-section')) {
      const summary = section.querySelector('summary')?.textContent?.trim() || 'Sound Levels';
      section.dataset.settingsSection = summary;
    }
    for (const node of pane.querySelectorAll('.update-build-info,.developer-mode-card,.developer-recording-card,.cursor-live-preview,.display-scale-status,.developer-settings-note,.performance-recommendation,.gore-performance-warning')) fields.push(node);
  }
  const seen = new Set();
  for (const field of fields) {
    if (seen.has(field) || field.closest('.settings-field') && field !== field.closest('.settings-field')) continue;
    seen.add(field);
    const pane = field.closest('.settings-tab-pane')?.dataset.pane || 'audio';
    const meta = classifySettingsField(field, pane);
    field.dataset.settingsCategory = meta.id;
    field.dataset.settingsSubcategory = meta.subcategory;
    field.dataset.settingsPane = meta.legacyPane;
    const label = field.querySelector(':scope > label') || field.querySelector('label');
    const control = field.querySelector('input,select,button,[data-audio-volume],[data-audio-setting]');
    field.dataset.settingsLabel = (label?.textContent || field.querySelector('summary')?.textContent || field.textContent || 'Setting').replace(/\s+/g, ' ').trim().slice(0, 100);
    field.dataset.settingsDescription = control?.title || label?.title || '';
    const ids = [...field.querySelectorAll('input,select,button,[data-audio-volume],[data-audio-setting]')].map(settingsControlId).filter(Boolean);
    const labels = [...field.querySelectorAll('label')].map((entry) => entry.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
    field.dataset.settingsLabels = labels.join(' ');
    field.dataset.settingsAliases = ids.map((id) => SETTINGS_SEARCH_LABELS[id] || '').filter(Boolean).join(' ');
    field.dataset.settingsKeywords = `${ids.map((id) => SETTINGS_SEARCH_TERMS[id] || '').join(' ')} ${labels.join(' ')}`.toLowerCase();
  }
  return [...seen].filter((field) => field.dataset.settingsCategory);
}

const SETTINGS_CATEGORY_DESCRIPTIONS = {
  gameplay: 'Configure how Velscour plays and responds.', combat: 'Tune combat feedback and target information.',
  controls: 'Review keyboard actions and character-specific shortcuts.', graphics: 'Adjust rendering quality, effects, and performance.',
  display: 'Fit the interface and camera to your display.', audio: 'Balance sound levels and playback behavior.',
  interface: 'Arrange the HUD, cursor, and map presentation.', accessibility: 'Adjust visual options that can make play more comfortable.',
  loot: 'Control what is picked up and how drops are shown.', advanced: 'Review diagnostics and game maintenance tools.',
};

function setupSettingsNavigation(root, fields, panes) {
  const nav = root.querySelector('[data-settings-navigation]');
  const categoryList = root.querySelector('[data-settings-category-list]');
  const subnav = root.querySelector('[data-settings-subnavigation]');
  const heading = root.querySelector('[data-settings-heading]');
  const description = root.querySelector('[data-settings-category-description]');
  const results = root.querySelector('[data-settings-results]');
  const content = root.querySelector('[data-settings-content]');
  const search = root.querySelector('[data-settings-search]');
  const clear = root.querySelector('[data-settings-search-clear]');
  const categoryReset = root.querySelector('[data-settings-reset-category]');
  const categories = SETTINGS_CATEGORY_ORDER.map(([id, label]) => ({
    id, label, fields: fields.filter((field) => field.dataset.settingsCategory === id),
  })).filter((entry) => entry.fields.length);
  const availableCategories = new Set(categories.map((entry) => entry.id));
  const availableSubcategories = (id) => {
    const names = [...new Set(fields.filter((field) => field.dataset.settingsCategory === id).map((field) => field.dataset.settingsSubcategory))];
    if (id === 'audio') return ['Sound Levels', 'Music and Ambience', 'Advanced Audio'].filter((name) => names.includes(name));
    return names;
  };

  const resetField = (field) => {
    for (const control of field.querySelectorAll('input,select')) {
      const key = control.dataset.k;
      if (key) {
        const value = DEFAULT_SETTINGS[key];
        if (control.type === 'checkbox') control.checked = !!value;
        else control.value = String(value ?? '');
        (control.onchange || control.oninput)?.call(control, new Event(control.onchange ? 'change' : 'input'));
      }
      const cursorKey = control.dataset.cursor;
      if (cursorKey && Object.prototype.hasOwnProperty.call(MOUSE_CURSOR_DEFAULTS, cursorKey)) {
        const value = MOUSE_CURSOR_DEFAULTS[cursorKey];
        if (control.type === 'checkbox') control.checked = !!value; else control.value = String(value);
        (control.onchange || control.oninput)?.call(control, new Event(control.onchange ? 'change' : 'input'));
      }
      const portraitKey = control.dataset.portrait;
      if (portraitKey) {
        const value = DEFAULT_SETTINGS.characterPortrait?.[portraitKey];
        if (control.type === 'checkbox') control.checked = !!value; else control.value = String(value ?? '');
        (control.onchange || control.oninput)?.call(control, new Event(control.onchange ? 'change' : 'input'));
      }
      const audioKey = control.dataset.audioSetting;
      if (audioKey && audioKey !== 'preset' && Object.prototype.hasOwnProperty.call(DEFAULT_AUDIO_SETTINGS, audioKey)) {
        const value = DEFAULT_AUDIO_SETTINGS[audioKey];
        if (control.type === 'checkbox') control.checked = !!value; else control.value = String(value);
        (control.onchange || control.oninput)?.call(control, new Event(control.onchange ? 'change' : 'input'));
      }
      if (control.matches('[data-gore-preset]')) {
        control.value = String(DEFAULT_SETTINGS.gore); (control.onchange || control.oninput)?.call(control, new Event('change'));
      }
      if (control.matches('[data-gore-custom]')) {
        control.checked = !!DEFAULT_SETTINGS.goreCustomEnabled; (control.onchange || control.oninput)?.call(control, new Event('change'));
      }
      if (control.matches('[data-gore-limit]')) {
        control.value = String(DEFAULT_SETTINGS.goreCustomLimit); (control.onchange || control.oninput)?.call(control, new Event('change'));
      }
      if (control.matches('[data-display-preset]')) {
        control.value = DEFAULT_SETTINGS.displayPreset || 'automatic'; (control.onchange || control.oninput)?.call(control, new Event('change'));
      }
      if (control.matches('[data-performance-preset]')) {
        control.value = DEFAULT_SETTINGS.graphicsPreset || 'standard'; (control.onchange || control.oninput)?.call(control, new Event('change'));
      }
      if (control.matches('[data-adaptive-performance]')) {
        control.checked = !!DEFAULT_SETTINGS.adaptivePerformance; (control.onchange || control.oninput)?.call(control, new Event('change'));
      }
    }
    if (field.querySelector('[data-audio-setting="preset"]')) field.querySelector('[data-audio-reset-all]')?.click();
    else field.querySelector('[data-audio-reset]')?.click();
  };

  const select = (categoryId, subcategory, { scroll = false } = {}) => {
    if (!availableCategories.has(categoryId)) return;
    activeSettingsCategory = categoryId;
    activeSettingsSubcategory = subcategory || availableSubcategories(categoryId)[0] || '';
    const category = categories.find((entry) => entry.id === categoryId);
    heading.textContent = category.label;
    description.textContent = SETTINGS_CATEGORY_DESCRIPTIONS[categoryId] || 'Adjust this part of Configuration.';
    nav.querySelectorAll('[data-settings-category-button]').forEach((button) => {
      const active = button.dataset.settingsCategoryButton === categoryId;
      button.setAttribute('aria-expanded', String(active));
      button.classList.toggle('active', active);
    });
    subnav.replaceChildren();
    for (const name of availableSubcategories(categoryId)) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'settings-subnav-btn'; button.textContent = name;
      button.dataset.settingsSubcategoryButton = name;
      if (name === activeSettingsSubcategory) button.classList.add('active');
      // Preserve the stable selectors used by existing browser regressions.
      const compatibilityTabs = {
        'gameplay:General': 'general', 'audio:Sound Levels': 'audio',
        'display:Interface Scaling': 'graphics', 'interface:HUD and Action Bar': 'hud',
        'interface:Mouse Cursor': 'mouseCursor', 'controls:Keyboard Bindings': 'controls',
        'advanced:Diagnostics': 'developer',
      };
      const compatibilityTab = compatibilityTabs[`${categoryId}:${name}`];
      if (compatibilityTab) button.dataset.tab = compatibilityTab;
      button.onclick = () => { sfx('ui'); select(categoryId, name); };
      subnav.appendChild(button);
    }
    const selectedFields = fields.filter((field) => field.dataset.settingsCategory === categoryId && field.dataset.settingsSubcategory === activeSettingsSubcategory);
    const visiblePanes = new Set(selectedFields.map((field) => field.dataset.settingsPane));
    panes.forEach((pane) => pane.classList.toggle('active', visiblePanes.has(pane.dataset.pane)));
    const customScaleControls = root.querySelector('[data-display-scale-controls]');
    if (customScaleControls) customScaleControls.hidden = G.settings.displayPreset !== 'custom';
    fields.forEach((field) => {
      const selected = field.dataset.settingsCategory === categoryId && field.dataset.settingsSubcategory === activeSettingsSubcategory;
      field.hidden = !selected;
      field.classList.toggle('settings-field-visible', selected);
    });
    for (const section of root.querySelectorAll('.audio-settings-section')) {
      section.hidden = ![...section.querySelectorAll('[data-settings-category]')].some((field) => !field.hidden);
    }
    content.hidden = false; results.hidden = true; results.replaceChildren();
    search.value = ''; clear.hidden = true;
    categoryReset.textContent = categoryId === 'audio' ? 'Reset Audio Settings' : `Reset ${activeSettingsSubcategory || category.label}`;
    if (scroll) {
      const first = selectedFields.find((field) => !field.hidden);
      first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  for (const category of categories) {
    const group = document.createElement('section'); group.className = 'settings-nav-group';
    const button = document.createElement('button'); button.type = 'button'; button.className = 'settings-nav-category';
    button.textContent = category.label; button.dataset.settingsCategoryButton = category.id; button.setAttribute('aria-expanded', 'false');
    button.onclick = () => select(category.id, activeSettingsCategory === category.id ? activeSettingsSubcategory : availableSubcategories(category.id)[0]);
    group.appendChild(button); categoryList.appendChild(group);
  }
  categoryReset.onclick = () => {
    if (activeSettingsCategory === 'audio') {
      root.querySelector('[data-audio-reset-all]')?.click();
      saveSettings();
      return;
    }
    if (activeSettingsCategory === 'controls') root.dispatchEvent(new CustomEvent('velscour:reset-keybindings'));
    if (activeSettingsCategory === 'interface' && activeSettingsSubcategory === 'Mouse Cursor') root.querySelector('[data-reset-cursor]')?.click();
    if (activeSettingsCategory === 'interface' && activeSettingsSubcategory === 'HUD and Action Bar') root.querySelector('[data-portrait-reset]')?.click();
    fields.filter((field) => field.dataset.settingsCategory === activeSettingsCategory && field.dataset.settingsSubcategory === activeSettingsSubcategory).forEach(resetField);
    if (activeSettingsCategory === 'display' && activeSettingsSubcategory === 'Interface Scaling') {
      const preset = root.querySelector('[data-display-preset]');
      if (preset) { preset.value = DEFAULT_SETTINGS.displayPreset || 'automatic'; preset.onchange?.call(preset, new Event('change')); }
    }
    saveSettings();
  };
  root.querySelector('[data-settings-reset-all]').onclick = () => UI.dialog({
    title: 'Reset All Settings',
    html: '<p>Restore every game setting to its shipped default? Character saves, Legacy progress, and other player data will remain untouched.</p>',
    buttons: [{ label: 'Cancel' }, { label: 'Reset All Settings', cls: 'red', fn: () => {
      try { localStorage.removeItem(SETTINGS_KEY); window.location.reload(); }
      catch (error) { UI.dialog({ title: 'Settings Were Not Reset', html: `<p>${escapeHtml(error?.message || 'Browser storage is unavailable.')}</p>` }); }
    } }],
  });

  const rankSearch = (field, query) => {
    const label = `${field.dataset.settingsLabel} ${field.dataset.settingsLabels} ${field.dataset.settingsAliases}`.toLowerCase();
    const descriptionText = field.dataset.settingsDescription.toLowerCase();
    const keywords = field.dataset.settingsKeywords;
    const categoryText = `${field.dataset.settingsCategory} ${field.dataset.settingsSubcategory}`.toLowerCase();
    if (label === query) return 0;
    if (label.startsWith(query)) return 1;
    if (label.includes(query)) return 2;
    if (keywords.includes(query)) return 3;
    if (descriptionText.includes(query)) return 4;
    if (categoryText.includes(query)) return 5;
    return Infinity;
  };
  const runSearch = () => {
    const query = search.value.trim().toLowerCase();
    clear.hidden = !query;
    if (!query) { select(activeSettingsCategory, activeSettingsSubcategory); return; }
    const matches = fields.map((field) => ({ field, rank: rankSearch(field, query) })).filter((entry) => Number.isFinite(entry.rank))
      .sort((a, b) => a.rank - b.rank || a.field.dataset.settingsLabel.localeCompare(b.field.dataset.settingsLabel)).slice(0, 60);
    content.hidden = true; results.hidden = false; results.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement('p'); empty.className = 'settings-no-results'; empty.textContent = `No settings found for “${search.value.trim()}”. Try another name or keyword.`; results.appendChild(empty); return;
    }
    for (const { field } of matches) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'settings-result';
      const matchedAlias = Object.entries(SETTINGS_SEARCH_LABELS).find(([id, name]) => field.dataset.settingsAliases.split(' ').join(' ').toLowerCase().includes(name.toLowerCase()) && `${SETTINGS_SEARCH_TERMS[id] || ''} ${name}`.toLowerCase().includes(query));
      const title = document.createElement('b'); title.textContent = matchedAlias?.[1] || field.dataset.settingsLabel || 'Setting';
      const detail = document.createElement('span'); detail.textContent = field.dataset.settingsDescription || field.textContent.replace(/\s+/g, ' ').trim().slice(0, 180);
      const path = document.createElement('small');
      path.textContent = `${SETTINGS_CATEGORY_ORDER.find(([id]) => id === field.dataset.settingsCategory)?.[1] || 'Settings'} / ${field.dataset.settingsSubcategory}`;
      button.append(title, detail, path);
      button.onclick = () => {
        select(field.dataset.settingsCategory, field.dataset.settingsSubcategory);
        requestAnimationFrame(() => {
          // Custom scaling controls are normally collapsed until the player
          // chooses Custom. Searching for one reveals it without changing the
          // current preset; editing the slider itself switches to Custom.
          const customScale = field.querySelector('[data-display-scale-controls]');
          if (customScale) customScale.hidden = false;
          field.scrollIntoView({ block: 'center', behavior: 'smooth' });
          field.classList.add('settings-search-highlight');
          window.setTimeout(() => field.classList.remove('settings-search-highlight'), 1400);
        });
      };
      results.appendChild(button);
    }
  };
  search.addEventListener('input', runSearch);
  search.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Escape') { search.value = ''; runSearch(); search.blur(); } });
  clear.onclick = () => { search.value = ''; runSearch(); search.focus(); };

  const preferred = categories.find((entry) => entry.id === activeSettingsCategory) || categories[0];
  const preferredSubcategory = availableSubcategories(preferred.id).includes(activeSettingsSubcategory) ? activeSettingsSubcategory : availableSubcategories(preferred.id)[0];
  select(preferred.id, preferredSubcategory);
}

const AUDIO_PREVIEW_SOUNDS = {
  master: 'ui', music: 'ui', ambient: 'step_stone', interface: 'ui', playerAttack: 'swing', playerSpell: 'fire', playerMovement: 'step_stone', playerDamage: 'hurt', playerBuff: 'buff',
  enemyAttack: 'swing', enemySpell: 'arcane', enemyMovement: 'step_stone', enemyDamage: 'hurt', enemyDeath: 'die', boss: 'boss', weaponImpact: 'hit', critical: 'crit', damageOverTime: 'poison', persistentSpell: 'consecration', explosions: 'explode', combatWarnings: 'roar',
  environment: 'bell', npc: 'ui', portal: 'portal', shrine: 'heal', chest: 'chest', itemDrop: 'orb', itemPickup: 'pickup', currency: 'gold', rareItem: 'levelup', questAchievement: 'infernal_mark',
};

function audioSettingsMarkup(settings) {
  const audio = normalizeAudioSettings(settings);
  const volumeRow = (id) => {
      const group = AUDIO_VOLUME_GROUPS.find((entry) => entry.id === id);
      const preview = ['music', 'ambient'].includes(id) ? '' : `<button type="button" class="btn small" data-audio-preview="${id}" title="Preview ${group.label}">Preview</button>`;
      return `<div class="audio-volume-row${id === 'master' ? ' audio-master-row' : ''}" data-audio-row="${id}"><label for="audio-volume-${id}">${group.label}</label><div class="audio-volume-controls"><input id="audio-volume-${id}" type="range" min="0" max="100" step="1" value="${audio.volumes[id]}" data-audio-volume="${id}"><output data-audio-output="${id}">${audio.volumes[id]}%</output><button type="button" class="btn small audio-mute" data-audio-mute="${id}" aria-pressed="${audio.muted[id]}">${audio.muted[id] ? 'Muted' : 'Mute'}</button>${preview}<button type="button" class="btn small" data-audio-reset="${id}" title="Reset ${group.label}">Reset</button></div></div>`;
  };
  const options = (values, current) => values.map((value) => `<option value="${value}"${String(current) === String(value) ? ' selected' : ''}>${value}</option>`).join('');
  const presetRow = `<div class="audio-preset-row"><label for="audio-preset">Audio preset</label><select id="audio-preset" data-audio-setting="preset">${['Default', 'Immersive', 'Balanced Combat', 'Performance', 'Quiet Combat', 'Minimal', 'Custom'].map((name) => `<option value="${name}"${audio.preset === name ? ' selected' : ''}>${name}</option>`).join('')}</select><button type="button" class="btn small" data-audio-reset-all>Reset All Audio</button></div>`;
  const sections = AUDIO_SECTIONS.map((section) => `<details class="audio-settings-section" data-audio-section="${section.id}" ${section.id === 'sound-levels' || section.id === 'music-ambience' ? 'open' : ''}>
    <summary>${section.label}</summary><div class="audio-volume-list">${section.id === 'sound-levels' ? `${volumeRow('master')}${presetRow}${section.groups.filter((id) => id !== 'master').map(volumeRow).join('')}` : section.groups.map(volumeRow).join('')}</div>${section.id === 'sound-levels' ? '<p class="dim audio-help">Music and ambience have separate levels, and both are also affected by Master Volume.</p>' : ''}</details>`).join('');
  return `<div class="audio-settings">
    ${sections}
    <details class="audio-settings-section" data-audio-section="advanced-audio"><summary>Playback Performance</summary><div class="audio-advanced-grid">
      <label title="Combat sounds beyond this number are discarded immediately; they are never queued">Maximum Simultaneous Combat Sounds</label><select data-audio-setting="maxCombatSounds">${options([16, 32, 48, 64, 96], audio.maxCombatSounds)}</select>
      <label title="Limits overlapping copies of the same sound. Extra requests are discarded, not delayed">Maximum Identical Sound Instances</label><select data-audio-setting="maxIdenticalSounds">${options([1, 2, 3, 4, 5], audio.maxIdenticalSounds)}</select>
      <label title="Suppresses very rapid repeated playback of the same sound">Repetitive Sound Suppression</label><select data-audio-setting="repetitiveSuppression">${options(['Off', 'Low', 'Medium', 'High'], audio.repetitiveSuppression)}</select>
      <label title="Drops distant sounds that provide no essential cue">Distance-Based Audio Culling</label><input type="checkbox" data-audio-setting="distanceCulling"${audio.distanceCulling ? ' checked' : ''}>
      <label title="Suppresses audible enemy sounds whose source is marked outside the view">Off-Screen Enemy Sounds</label><input type="checkbox" data-audio-setting="offscreenEnemySounds"${audio.offscreenEnemySounds ? ' checked' : ''}>
      <label title="Disables looping or persistent spell audio where a source explicitly supports it">Persistent Spell Sounds</label><input type="checkbox" data-audio-setting="persistentSpellSounds"${audio.persistentSpellSounds ? ' checked' : ''}>
      <label title="Reduces chance-based decorative ambience sounds; warnings and gameplay cues are preserved">Environmental Sound Density</label><select data-audio-setting="environmentalDensity">${options(['Full', 'Reduced', 'Minimal'], audio.environmentalDensity)}</select>
      <label title="Adds stereo panning and distance attenuation to positional sounds">Stereo Positional Audio</label><input type="checkbox" data-audio-setting="stereoPositioning"${audio.stereoPositioning ? ' checked' : ''}>
      <label>Background Audio When Game Is Unfocused</label><input type="checkbox" data-audio-setting="backgroundAudio"${audio.backgroundAudio ? ' checked' : ''}>
      <label>Mute Audio When Game Is Unfocused</label><input type="checkbox" data-audio-setting="muteWhenUnfocused"${audio.muteWhenUnfocused ? ' checked' : ''}>
    </div></details>
    <details class="audio-settings-section" data-audio-section="advanced-audio"><summary>Advanced Playback</summary><div class="audio-advanced-grid">
      <label title="No separate exploration/combat music tracks exist in the current soundtrack">Dynamic Combat Music</label><span class="dim">Unavailable: no separate combat music assets are registered.</span>
      <label>Music Fade Duration <output data-audio-fade-output>${audio.musicFadeSeconds.toFixed(1)} s</output></label><input type="range" min="0" max="8" step="0.5" value="${audio.musicFadeSeconds}" data-audio-setting="musicFadeSeconds">
      <label title="Temporarily lowers music and ambience during rare item and achievement notifications">Audio Ducking for Important Notifications</label><input type="checkbox" data-audio-setting="notificationDucking"${audio.notificationDucking ? ' checked' : ''}>
      <label>Notification Duck Amount <output data-audio-duck-output>${audio.duckAmount}%</output></label><input type="range" min="0" max="80" step="5" value="${audio.duckAmount}" data-audio-setting="duckAmount">
    </div></details>
  </div>`;
}

function unifiedDiagnosticsMarkup() {
  return `<div class="developer-action-row"><button type="button" class="btn small" data-unified-record-start>Start Recording</button><button type="button" class="btn small" data-unified-record-stop disabled>Stop Recording</button><button type="button" class="btn small" data-unified-record-clear>Clear Recording</button><select aria-label="Diagnostic export format" data-unified-export-format><option value="compact" selected>Compact Report (default)</option><option value="full">Full Report</option><option value="compressed">Compressed ZIP</option></select><button type="button" class="btn small" data-unified-record-export>Export Report</button></div>
    <div class="developer-marker-row"><input type="text" maxlength="120" data-unified-marker placeholder="Diagnostic marker"><button type="button" class="btn small" data-unified-marker-add>Add Marker</button></div>
    <div class="developer-recording-status" data-unified-status role="status" aria-live="polite">Recording is off.</div>`;
}

export function settingsDialog() {
  const st = G.settings;
  const sanctumRecovery = sanctumRecoveryReview(G.char);
  const rangerRecovery = rangerAct2RepairReview(G.char);
  const html = `<div class="settings-toolbar">
    <label class="settings-search-box"><span class="sr-only">Search settings</span><span aria-hidden="true">⌕</span><input type="search" data-settings-search placeholder="Search settings, e.g. FPS, text size, or loot filters" autocomplete="off"><button type="button" class="settings-search-clear" data-settings-search-clear aria-label="Clear settings search" title="Clear search">×</button></label>
    <button type="button" class="btn small settings-reset-all" data-settings-reset-all>Reset All Settings</button>
  </div>
  <div class="settings-workspace">
    <nav class="settings-sidebar" data-settings-navigation aria-label="Settings categories"><div data-settings-category-list></div><div class="settings-sidebar-sections" data-settings-subnavigation aria-label="Settings sections"></div></nav>
    <main class="settings-main">
      <header class="settings-main-heading"><div><h3 data-settings-heading>Gameplay</h3><p data-settings-category-description>Configure how Velscour plays and responds.</p></div><button type="button" class="btn small" data-settings-reset-category>Reset section</button></header>
      <div class="settings-search-results" data-settings-results hidden role="region" aria-label="Settings search results"></div>
      <div class="settings-content" data-settings-content>
  <div class="settings-tab-pane" data-pane="general">
    <section class="update-build-info" aria-label="Build and update status">
      <h3>Build Information</h3>
      <div><span>Running build ID</span><code data-running-build-id></code></div>
      <div><span>Deployed Pages build ID</span><code data-deployed-build-id></code></div>
      <div><span>Last successful update check</span><span data-update-last-success></span></div>
      <div><span>Update check result</span><span data-update-result role="status" aria-live="polite"></span></div>
    </section>
    <div class="settings-grid">
      <label>GitHub Pages updates</label><div class="update-check-controls"><button type="button" class="btn small" data-check-game-updates>Check for Updates</button><span class="update-check-status dim" data-update-check-status role="status" aria-live="polite"></span></div>
      <label>Hero backups</label><button class="btn small" data-backups>View</button>
      ${rangerRecovery.available ? `<section class="sanctum-recovery-note" role="note"><b>Restore ${escapeHtml(G.char?.name || 'Ranger')} to Act II</b><p>This Level 56 Ranger will resume at Depth 26 in Sunscorch Oasis. The original character save is backed up first. Other characters and account-wide unlocks are not changed.</p><button type="button" class="btn small" data-ranger-act2-recovery>Back up and restore to Depth 26</button></section>` : !rangerRecovery.available && sanctumRecovery.available ? `<section class="sanctum-recovery-note" role="note"><b>Campaign depth needs review</b><p>This character's save records Depth 101 and a Depth 100 clear. If this character entered a Forbidden Sanctum and died without defeating Velscour at Depth 100, review a character-only restore. The game will back up this hero's full save first. Account-wide unlocks and other characters are not changed.</p><button type="button" class="btn small" data-sanctum-recovery>Review campaign depth</button></section>` : ''}
      <label>Pause while menus open</label><input type="checkbox" data-k="pauseMenus" ${st.pauseMenus !== false ? 'checked' : ''}>
      <label title="Keep previously seen cutscenes at normal speed">Don't fast-forward seen cutscenes</label><input type="checkbox" data-k="noSkipCine" ${st.noSkipCine ? 'checked' : ''}>
      <label title="Immediately skip cutscenes and keep the camera tracking you at your chosen zoom">Skip cutscenes and camera transitions</label><input type="checkbox" data-k="skipCutscenes" ${st.skipCutscenes ? 'checked' : ''}>
      <label title="When enabled, the photosensitive seizure warning is shown the next time the game launches">Don't show the photosensitivity warning again</label><input type="checkbox" data-k="skipSeizureWarning" ${st.skipSeizureWarning ? 'checked' : ''}>
      <label title="Summons, totems and turrets on your skill bar are cast again the moment one is missing (timed ones only with an enemy near)">Auto-cast summons</label><input type="checkbox" data-k="autoSummon" ${st.autoSummon !== false ? 'checked' : ''}>
      <label title="Automatically equip eligible gear from drops and vendor purchases when its matching equipment slot is empty">Auto-equip gear in empty slots</label><input type="checkbox" data-k="autoEquip" ${st.autoEquip !== false ? 'checked' : ''}>
      <label>Loot Filter</label><button class="btn small" data-loot-filter>Configure</button>
    </div>
  </div>
  <div class="settings-tab-pane" data-pane="audio">
    ${audioSettingsMarkup(st.audio)}
  </div>
  <div class="settings-tab-pane" data-pane="graphics">
    <div class="settings-grid">
      <label title="Choose an interface layout reference. This does not change your display or game rendering resolution.">Display scaling</label><select data-display-preset>${DISPLAY_PRESETS.map(([id, name]) => `<option value="${id}"${(st.displayPreset || 'automatic') === id ? ' selected' : ''}>${name}</option>`).join('')}</select>
      <div class="display-scale-controls" data-display-scale-controls${(st.displayPreset || 'automatic') === 'custom' ? '' : ' hidden'}>
        <label>Overall interface scale <output data-interface-scale-output>${Math.round(Number(st.interfaceScale) || 100)}%</output></label><input type="range" min="75" max="135" step="1" value="${Math.max(75, Math.min(135, Number(st.interfaceScale) || 100))}" data-interface-scale>
        <label>Font size <output data-interface-font-output>${Math.round(Number(st.interfaceFontScale) || 100)}%</output></label><input type="range" min="80" max="135" step="1" value="${Math.max(80, Math.min(135, Number(st.interfaceFontScale) || 100))}" data-interface-font-scale>
        <button type="button" class="btn small" data-reset-display-scaling>Restore selected preset defaults</button>
      </div>
      <div class="display-scale-status" data-display-scale-status role="status" aria-live="polite"></div>
      <label title="Extreme Performance lowers cosmetic rendering work while keeping combat, warnings, enemy populations, and rewards unchanged">Graphics preset</label><select data-performance-preset><option value="standard">Standard</option><option value="extreme">Extreme Performance</option></select>
      <label title="Automatically sheds cosmetic particles and lighting when frame pacing stays low, then restores them gradually">Adaptive performance</label><input type="checkbox" data-adaptive-performance ${st.adaptivePerformance ? 'checked' : ''}>
      <div class="developer-settings-note">Extreme Performance uses a strict 700-particle desktop budget, removes decorative smoke/glow particles, limits low-resolution lighting, and disables the extra colored glow pass. Adaptive quality changes only after sustained slow frames. Combat logic, visible attack warnings, enemy populations, and rewards are unchanged.</div>
      <p class="performance-recommendation" data-performance-recommendation ${st.performanceRecommendationShown ? '' : 'hidden'} role="status">Performance has remained below the recommended frame rate. Try <b>Extreme Performance</b> in this tab; you can switch back at any time.</p>
      <label>Camera zoom</label><input type="range" min="0.7" max="1.6" step="0.05" value="${st.zoom}" data-k="zoom">
      <label title="Changes the terrain and walls on the TAB map only; important markers stay clear">TAB Map Transparency</label><div class="map-opacity-control"><input type="range" min="0" max="100" step="1" value="${st.tabMapTransparency ?? 45}" data-k="tabMapTransparency"><output data-map-opacity>${st.tabMapTransparency ?? 45}%</output><button type="button" class="btn small" data-reset-map-opacity>Reset</button></div>
      <label title="30 draws half the frames: smoother than a frame rate that keeps dipping, and a phone stays cooler (a hot phone slows itself down after a long session)">Frame rate cap</label><select data-k="fpsCap"><option value="0">None</option><option value="30">30 fps (cooler phone)</option></select>
      <label title="Cosmetic splatter and gib intensity. This does not change blood damage, healing, or hazards.">Gore level</label><select data-gore-preset>${GORE_PRESETS.map((preset, i) => `<option value="${i}">${preset.name} — ${Number.isFinite(preset.limit) ? `${preset.limit.toLocaleString()} splatters` : '∞ splatters'}</option>`).join('')}</select>
      <label title="Use a custom maximum number of cosmetic splatters instead of the selected preset limit">Custom splatter limit</label><div class="gore-custom-control"><label><input type="checkbox" data-gore-custom ${st.goreCustomEnabled ? 'checked' : ''}> Custom</label><input type="number" min="1" max="${MAX_CUSTOM_GORE_LIMIT}" step="1" value="${Math.max(1, Math.min(MAX_CUSTOM_GORE_LIMIT, Number(st.goreCustomLimit) || 150))}" data-gore-limit aria-label="Custom maximum splatter count"></div>
      <div class="gore-performance-warning" data-gore-warning role="status" aria-live="polite"></div>
      <label>Screen shake</label><input type="checkbox" data-k="shake" ${st.shake ? 'checked' : ''}>
      <label title="Reduce full-screen flashes, flashbangs, and rapid hit strobing">Reduce flashing effects</label><input type="checkbox" data-k="reduceFlashing" ${st.reduceFlashing ? 'checked' : ''}>
      <label title="The hero, monsters and pets keep a coloured outline over spells, walls and darkness (hidden only behind another creature)">See-through outlines</label><input type="checkbox" data-k="outlines" ${st.outlines !== false ? 'checked' : ''}>
      <label title="A line along the foot of the dungeon's walls, drawn over every spell (not over creatures)">Outline wall bases</label><input type="checkbox" data-k="wallLines" ${st.wallLines ? 'checked' : ''}>
      <label title="Use smooth painted 4x player, armor and helmet sprites; high-resolution art is downloaded only for the equipped designs">High-Resolution Player Sprites</label><input type="checkbox" data-k="hiResHero" ${st.hiResHero === true ? 'checked' : ''}>
      <label title="The hero holds his weapon and off-hand, each in its own look">Show weapons and off-hands</label><input type="checkbox" data-k="heldGear" ${st.heldGear !== false ? 'checked' : ''}>
      <label title="Glows, particles and gem sparks on held weapons, and sparkles on rare armor and helmets (with weapons shown)">Weapon and gear effects</label><input type="checkbox" data-k="heldFx" ${st.heldFx !== false ? 'checked' : ''}>
      <label title="The Death Knight's flying sword: his equipped sword as a flat 2D object, the same sword as a live 3D model, or the old Runeblade">Death Knight's flying sword</label><select data-k="dkBlade" data-str="1">${[['sprite', 'Equipped sword (2D)'], ['model', 'Equipped sword (3D)'], ['runeblade', 'Runeblade']].map(([v, n]) => `<option value="${v}"${(st.dkBlade || 'sprite') === v ? ' selected' : ''}>${n}</option>`).join('')}</select>
    </div>
  </div>
  <div class="settings-tab-pane" data-pane="controls">
    <p class="dim">Click a binding, then press the key you want to use. If another action already uses that key, the two bindings swap. Press Escape to cancel.</p>
    <div class="settings-grid">
      <span data-keybind-rows></span>
      <span data-macro-bindings></span>
      <label>Mouse buttons</label><span class="dim">LMB and RMB remain assigned to the action bar</span>
    </div>
    <p class="dim" data-keybind-status aria-live="polite"></p>
  </div>
  <div class="settings-tab-pane" data-pane="developer">
    <div class="developer-mode-card">
      <label class="developer-mode-toggle" for="developer-mode-toggle">Enable Developer Mode</label><input id="developer-mode-toggle" type="checkbox" data-developer-mode ${st.developerMode ? 'checked' : ''}>
      <p class="developer-mode-warning" role="note">Developer monitoring can add processing overhead. Leave it off during normal play.</p>
    </div>
    <section class="developer-recording-card" aria-label="Unified diagnostic recording">${unifiedDiagnosticsMarkup()}</section>
  </div>
  <div class="settings-tab-pane" data-pane="mouseCursor">
    <div class="cursor-live-preview" data-cursor-preview tabindex="0"><b>Live Cursor Preview</b><span>Move your mouse here to preview the cursor, trail, and locator effects.</span></div>
    <div class="cursor-settings-group"><h3>Cursor Appearance</h3><div class="cursor-settings-grid">
      <label>Color</label><select data-cursor="color"><option value="default">Default</option><option value="white">White</option><option value="black">Black</option><option value="red">Red</option><option value="orange">Orange</option><option value="yellow">Yellow</option><option value="green">Green</option><option value="cyan">Cyan</option><option value="blue">Blue</option><option value="purple">Purple</option><option value="pink">Pink</option><option value="gold">Gold</option><option value="rainbow">Rainbow</option><option value="inverted">Inverted / high contrast</option><option value="custom">Custom</option></select>
      <label>Custom cursor color</label><input type="color" data-cursor="customColor">
      <label>Cursor size <output data-cursor-output="size"></output></label><input type="range" min="50" max="300" step="25" data-cursor="size">
      <label>Transparency <output data-cursor-output="transparency"></output></label><input type="range" min="20" max="100" step="5" data-cursor="transparency">
      <label>Outline</label><input type="checkbox" data-cursor="outline">
      <label>Outline color</label><input type="color" data-cursor="outlineColor">
      <label>Outline thickness <output data-cursor-output="outlineThickness"></output></label><input type="range" min="1" max="8" step="1" data-cursor="outlineThickness">
      <label>Glow</label><input type="checkbox" data-cursor="glow">
      <label>Glow color</label><input type="color" data-cursor="glowColor">
      <label>Glow intensity <output data-cursor-output="glowIntensity"></output></label><input type="range" min="0" max="100" step="5" data-cursor="glowIntensity">
      <label>Pulsating glow</label><input type="checkbox" data-cursor="pulsatingGlow">
      <label>Highlight circle</label><input type="checkbox" data-cursor="highlightCircle">
    </div></div>
    <div class="cursor-settings-group"><h3>Cursor Trails</h3><div class="cursor-settings-grid">
      <label>Trail style</label><select data-cursor="trailStyle"><option value="none">None</option><option value="solid">Solid fading trail</option><option value="dotted">Dotted trail</option><option value="sparkles">Sparkles</option><option value="stars">Stars</option><option value="particles">Magical particles</option><option value="fire">Fire</option><option value="lightning">Lightning</option><option value="frost">Frost</option><option value="smoke">Smoke</option><option value="arcane">Arcane energy</option><option value="orbs">Glowing orbs</option><option value="rainbow">Rainbow</option><option value="ghost">Ghost cursor afterimages</option></select>
      <label>Custom trail color</label><input type="color" data-cursor="customTrailColor">
      <label>Match cursor color</label><input type="checkbox" data-cursor="matchCursorColor">
      <label>Rainbow color cycling</label><input type="checkbox" data-cursor="rainbowTrail">
      <label>Trail length <output data-cursor-output="trailLength"></output></label><input type="range" min="100" max="1500" step="50" data-cursor="trailLength">
      <label>Trail width <output data-cursor-output="trailWidth"></output></label><input type="range" min="1" max="14" step="1" data-cursor="trailWidth">
      <label>Particle size <output data-cursor-output="particleSize"></output></label><input type="range" min="1" max="20" step="1" data-cursor="particleSize">
      <label>Particle density <output data-cursor-output="particleDensity"></output></label><input type="range" min="0" max="100" step="5" data-cursor="particleDensity">
      <label>Fade speed <output data-cursor-output="fadeSpeed"></output></label><input type="range" min="0.25" max="3" step="0.25" data-cursor="fadeSpeed">
      <label>Trail glow <output data-cursor-output="trailGlow"></output></label><input type="range" min="0" max="100" step="5" data-cursor="trailGlow">
      <label>Trail opacity <output data-cursor-output="trailOpacity"></output></label><input type="range" min="10" max="100" step="5" data-cursor="trailOpacity">
    </div></div>
    <div class="cursor-settings-group"><h3>Cursor Locator</h3><div class="cursor-settings-grid">
      <label>Enable locator key</label><input type="checkbox" data-cursor="locatorEnabled">
      <label>Temporary highlight key</label><select data-cursor="locatorKey"><option value="AltLeft">Left Alt</option><option value="ShiftLeft">Left Shift</option><option value="ControlLeft">Left Control</option><option value="F2">F2</option><option value="F3">F3</option><option value="F4">F4</option><option value="F6">F6</option><option value="F7">F7</option><option value="F8">F8</option></select>
      <label>Highlight when mouse is shaken</label><input type="checkbox" data-cursor="shakeLocator">
      <label>Expanding pulse rings</label><input type="checkbox" data-cursor="locatorRings">
      <label>Locator size <output data-cursor-output="locatorSize"></output></label><input type="range" min="24" max="160" step="4" data-cursor="locatorSize">
      <label>Locator color</label><input type="color" data-cursor="locatorColor">
    </div></div>
    <button type="button" class="btn small" data-reset-cursor>Restore cursor defaults</button>
  </div>
  <div class="settings-tab-pane" data-pane="hud">
    <div class="settings-grid">
      <label>Character portrait window</label><input type="checkbox" data-portrait="visible" ${(st.characterPortrait?.visible !== false) ? 'checked' : ''}>
      <label>Portrait size <output data-portrait-size>${st.characterPortrait?.size || 100}%</output></label><input type="range" min="75" max="150" step="25" value="${st.characterPortrait?.size || 100}" data-portrait="size">
      <label>Portrait position</label><button type="button" class="btn small" data-portrait-reset>Reset position</button>
      <label title="Show decorative shortcut panels below action-bar slots; turn off to show keys in each icon's upper-right corner">Show Action Bar Keybind Panels</label><input type="checkbox" data-k="showActionBarKeybindPanels" ${st.showActionBarKeybindPanels !== false ? 'checked' : ''}>
      <label>Damage numbers</label><input type="checkbox" data-k="dmgNumbers" ${st.dmgNumbers ? 'checked' : ''}>
      <label title="Combine damage in the same combat area for up to 120 ms; damage and combat statistics are unchanged">Grouped Damage Numbers</label><input type="checkbox" data-k="groupedDamageNumbers" ${st.groupedDamageNumbers !== false ? 'checked' : ''}>
      <label title="Show selected combat and progress messages in a compact scrolling banner at the top of the screen">Message ticker</label><input type="checkbox" data-k="ticker" ${st.ticker === true ? 'checked' : ''}>
      <label>Ticker size <output data-ticker-size>${Math.round((Number(st.tickerSize) || 1) * 100)}%</output></label><input type="range" min="0.7" max="1.4" step="0.1" value="${Number(st.tickerSize) || 1}" data-k="tickerSize">
      <label>Combat warnings in ticker</label><input type="checkbox" data-k="tkWarn" ${st.tkWarn !== false ? 'checked' : ''}>
      <label>Quest and progress messages in ticker</label><input type="checkbox" data-k="tkQuest" ${st.tkQuest !== false ? 'checked' : ''}>
      <label>Loot notifications in ticker</label><input type="checkbox" data-k="tkLoot" ${st.tkLoot === true ? 'checked' : ''}>
      <label>Auto-play notifications in ticker</label><input type="checkbox" data-k="tkAuto" ${st.tkAuto === true ? 'checked' : ''}>
      <label>General messages in ticker</label><input type="checkbox" data-k="tkInfo" ${st.tkInfo === true ? 'checked' : ''}>
      <label>Health bar design and visibility</label><button type="button" class="btn small" data-health-bars-open>Customize Health Bars</button>
      <label>Character Stats and Damage Meter</label><input type="checkbox" data-k="showHeroStats" ${st.showHeroStats !== false ? 'checked' : ''}>
      <label>Transparent Character Stats Background</label><input type="checkbox" data-k="transparentHeroStatsBackground" ${st.transparentHeroStatsBackground === true ? 'checked' : ''}>
      <label>Transparent Damage Meter Background</label><input type="checkbox" data-k="transparentDamageMeterBackground" ${st.transparentDamageMeterBackground === true ? 'checked' : ''}>
      <label>Target info box</label><input type="checkbox" data-k="showTargetBox" ${st.showTargetBox !== false ? 'checked' : ''}>
      <label>Target portrait sprite</label><input type="checkbox" data-k="showTargetSprite" ${st.showTargetSprite !== false ? 'checked' : ''}>
      <label>Show Enemy Information</label><input type="checkbox" data-k="showEnemyInformation" ${st.showEnemyInformation !== false ? 'checked' : ''}>
      <label title="Show one color-coded recommendation per enabled glow in each equipment group; this never equips or changes items">Inventory Equipment Recommendation Glows</label><input type="checkbox" data-k="inventoryEquipmentRecommendationGlows" ${st.inventoryEquipmentRecommendationGlows !== false ? 'checked' : ''}>
      <label title="An icon per summoning skill next to the buffs, with how many of its minions are out">Minion counts with the buffs</label><input type="checkbox" data-k="minionCounts" ${st.minionCounts !== false ? 'checked' : ''}>
    </div>
  </div>
      </div>
    </main>
  </div>
`;
  let stopKeyCaptureListener = () => {};
  const d = UI.dialog({ title: 'Configuration', html, cls: 'settings-dialog', buttons: [{ label: 'Done', fn: () => { stopKeyCaptureListener(); camera.computeZoom(); if (UI.hud && UI.hud.applyVisibilitySettings) UI.hud.applyVisibilitySettings(); saveSettings(); } }] });
  const recoveryButton = d.box.querySelector('[data-sanctum-recovery]');
  if (recoveryButton) recoveryButton.onclick = () => {
    const character = G.char, review = sanctumRecoveryReview(character);
    if (!review.available) return;
    const recoverySuggestion = review.suggestedDepth
      ? `Suggested depth: ${review.suggestedDepth}.`
      : 'No earlier clear is recorded, so the previous depth cannot be inferred from this save.';
    const recoveryDialog = UI.dialog({
      title: 'Restore Campaign Depth',
      html: `<p>Choose the campaign depth this hero should resume. When available, the suggestion uses the highest recorded campaign clear below Depth 100.</p><p class="dim">${recoverySuggestion} A complete character-save backup is verified before any change. Shared Endgame unlocks are never changed.</p><label class="sanctum-recovery-depth">Campaign depth <input type="number" min="${review.minimumDepth}" max="${review.maximumDepth}" step="1" value="${review.suggestedDepth ?? ''}" data-sanctum-depth></label><label class="sanctum-recovery-final-clear"><input type="checkbox" data-sanctum-clear-final> Remove this character's Depth 100 clear marker (select only if this character never defeated Velscour at Depth 100)</label>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Back Up and Restore', cls: 'red', fn: () => {
          const depthInput = recoveryDialog.box.querySelector('[data-sanctum-depth]');
          const removeFinal = !!recoveryDialog.box.querySelector('[data-sanctum-clear-final]')?.checked;
          if (!repairSanctumCampaignDepth(character, depthInput?.value, { removeDepth100Clear: removeFinal })) {
            UI.log('Campaign depth was not changed. The verified recovery backup could not be created or the selected depth was invalid.', '#ff9a80');
            return;
          }
          const saved = !!G.game?.autosave?.();
          UI.log(saved
            ? `Campaign progression restored for ${escapeHtml(character.name || 'this hero')} at Depth ${character.depth}. The pre-repair save is backed up in this browser.`
            : 'The pre-repair save is backed up, but the restored depth could not be confirmed as saved. Keep this session open and retry after resolving the browser storage error.',
          saved ? '#b8e8a0' : '#ff9a80');
        } },
      ],
    });
  };
  const rangerRecoveryButton = d.box.querySelector('[data-ranger-act2-recovery]');
  if (rangerRecoveryButton) rangerRecoveryButton.onclick = () => {
    const character = G.char, review = rangerAct2RepairReview(character);
    if (!review.available || character?.classId !== 'ranger' || Number(character.level) !== 56) return;
    const recoveryDialog = UI.dialog({
      title: 'Restore Ranger to Act II',
      html: `<p>Confirm the character-specific repair for <b>${escapeHtml(character.name || 'Ranger')}</b> (Level 56 Ranger).</p><p>This sets campaign progress to Depth 26, marks Act I complete, clears this hero's Act II–IV completion flags, and returns this hero to Sunscorch Oasis. A verified copy of the original character save is created before the change. Shared unlocks, other heroes, and this hero's level, experience, skills, equipment, inventory, gold, and Infernal Marks are preserved.</p>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Back Up and Restore', cls: 'red', fn: () => {
          if (!repairRangerAct2Progression(character)) {
            UI.log('The Ranger campaign repair was not applied because the original character backup could not be verified.', '#ff9a80');
            return;
          }
          const saved = !!G.game?.autosave?.();
          UI.log(saved
            ? `${escapeHtml(character.name || 'Ranger')} is restored to Act II at Depth 26. The original character save is backed up in this browser.`
            : 'The original save is backed up and the Ranger is restored in this session, but the updated save could not be confirmed. Keep this session open and retry after resolving the browser storage error.',
          saved ? '#b8e8a0' : '#ff9a80');
        } },
      ],
    });
  };
  const buildInfo = {
    running: d.box.querySelector('[data-running-build-id]'),
    deployed: d.box.querySelector('[data-deployed-build-id]'),
    lastSuccess: d.box.querySelector('[data-update-last-success]'),
    result: d.box.querySelector('[data-update-result]'),
  };
  const renderBuildInfo = (status = getGameUpdateStatus()) => {
    if (buildInfo.running) buildInfo.running.textContent = status.runningBuildId || GAME_BUILD_ID || 'Unknown';
    if (buildInfo.deployed) buildInfo.deployed.textContent = status.deployedBuildId || 'Not retrieved yet';
    if (buildInfo.lastSuccess) buildInfo.lastSuccess.textContent = status.lastSuccessfulCheckAt
      ? new Date(status.lastSuccessfulCheckAt).toLocaleString() : 'No successful check yet';
    if (buildInfo.result) buildInfo.result.textContent = status.status === 'available' ? 'Update available'
      : status.status === 'latest' ? 'Game is up to date'
        : status.status === 'unavailable' ? `Unable to check: ${status.error || 'network or build identity error'}`
          : status.status === 'ahead' ? 'Running build differs from the deployed build'
            : 'Not checked yet';
  };
  renderBuildInfo();
  void checkForGameUpdates().then((result) => {
    renderBuildInfo(result);
    if (result.status === 'available' || result.status === 'latest') void loadRecentChanges({ forceRefresh: true });
  });
  const updateCheckButton = d.box.querySelector('[data-check-game-updates]');
  const updateCheckStatus = d.box.querySelector('[data-update-check-status]');
  if (updateCheckButton) updateCheckButton.onclick = async () => {
    updateCheckButton.disabled = true;
    updateCheckButton.textContent = 'Checking for updates...';
    if (updateCheckStatus) updateCheckStatus.textContent = 'Checking for updates...';
    const result = await checkForGameUpdates();
    renderBuildInfo(result);
    if (result.status === 'available' || result.status === 'latest') await loadRecentChanges({ forceRefresh: true });
    updateCheckButton.disabled = false;
    updateCheckButton.textContent = 'Check for Updates';
    if (updateCheckStatus) updateCheckStatus.textContent = result.status === 'available' ? 'Update available.'
      : result.status === 'latest' ? 'You are running the latest version.'
        : result.status === 'ahead' ? 'This build is newer than the current GitHub Pages deployment.' : 'Unable to check for updates.';
    if (result.status === 'available') showUpdateDialog(getCachedRecentChanges());
  };
  const tabPanes = d.box.querySelectorAll('.settings-tab-pane');
  const audioState = () => (st.audio = normalizeAudioSettings(st.audio));
  const saveAudio = () => { audioState(); applyVolumes(); saveSettings(); refreshAudioDiagnostics(); };
  const refreshAudioControls = () => {
    const audio = audioState();
    d.box.querySelectorAll('[data-audio-volume]').forEach((control) => {
      const id = control.dataset.audioVolume; control.value = String(audio.volumes[id]);
      const output = d.box.querySelector(`[data-audio-output="${id}"]`); if (output) output.textContent = `${audio.volumes[id]}%`;
      const mute = d.box.querySelector(`[data-audio-mute="${id}"]`); if (mute) { mute.textContent = audio.muted[id] ? 'Muted' : 'Mute'; mute.setAttribute('aria-pressed', String(audio.muted[id])); }
    });
    d.box.querySelectorAll('[data-audio-setting]').forEach((control) => {
      const key = control.dataset.audioSetting; if (key === 'preset') { control.value = audio.preset; return; }
      if (control.type === 'checkbox') control.checked = !!audio[key]; else control.value = String(audio[key]);
    });
    const fadeOutput = d.box.querySelector('[data-audio-fade-output]'); if (fadeOutput) fadeOutput.textContent = `${audio.musicFadeSeconds.toFixed(1)} s`;
    const duckOutput = d.box.querySelector('[data-audio-duck-output]'); if (duckOutput) duckOutput.textContent = `${audio.duckAmount}%`;
  };
  let diagnosticsStatusTimer = null;
  const refreshUnifiedDiagnostics = () => {
    const status = unifiedDiagnosticStatus(), enabled = st.developerMode === true;
    const statusEl = d.box.querySelector('[data-unified-status]');
    const start = d.box.querySelector('[data-unified-record-start]'), stop = d.box.querySelector('[data-unified-record-stop]');
    const marker = d.box.querySelector('[data-unified-marker]'), addMarker = d.box.querySelector('[data-unified-marker-add]');
    const elapsed = status.hasRecording ? `${Math.floor(status.elapsedMs / 60000)}:${String(Math.floor(status.elapsedMs / 1000) % 60).padStart(2, '0')} elapsed` : '';
    if (statusEl) statusEl.textContent = status.active ? `Recording diagnostics · ${elapsed} · Session ${status.sessionId}`
      : !enabled ? (status.hasRecording ? `Developer Mode is off · Recording stopped · ${elapsed}` : 'Developer Mode is off.')
        : status.hasRecording ? `Recording stopped · ${elapsed} · Report ready to export` : 'Recording is off.';
    if (start) start.disabled = !enabled || status.active;
    if (stop) stop.disabled = !status.active;
    if (marker) marker.disabled = !enabled || !status.active;
    if (addMarker) addMarker.disabled = !enabled || !status.active;
    const clear = d.box.querySelector('[data-unified-record-clear]'); if (clear) clear.disabled = !status.hasRecording && !status.active;
    const exportButton = d.box.querySelector('[data-unified-record-export]'); if (exportButton) exportButton.disabled = !status.hasRecording;
    if (status.active && !diagnosticsStatusTimer) diagnosticsStatusTimer = setInterval(() => {
      if (!d.box.isConnected) { clearInterval(diagnosticsStatusTimer); diagnosticsStatusTimer = null; return; }
      if (activeSettingsTab === 'developer') refreshUnifiedDiagnostics();
    }, 1000);
    if (!status.active && diagnosticsStatusTimer) { clearInterval(diagnosticsStatusTimer); diagnosticsStatusTimer = null; }
  };
  refreshAudioControls(); refreshUnifiedDiagnostics();
  d.box.querySelectorAll('[data-audio-volume]').forEach((control) => {
    control.oninput = () => {
      const audio = audioState(), id = control.dataset.audioVolume;
      audio.volumes[id] = Number(control.value); audio.preset = 'Custom';
      const output = d.box.querySelector(`[data-audio-output="${id}"]`); if (output) output.textContent = `${control.value}%`;
      d.box.querySelector('[data-audio-setting="preset"]').value = 'Custom';
      applyVolumes(); saveSettings();
    };
  });
  d.box.querySelectorAll('[data-audio-mute]').forEach((button) => button.onclick = () => {
    const audio = audioState(), id = button.dataset.audioMute; audio.muted[id] = !audio.muted[id]; audio.preset = 'Custom';
    d.box.querySelector('[data-audio-setting="preset"]').value = 'Custom'; refreshAudioControls(); saveAudio();
  });
  d.box.querySelectorAll('[data-audio-reset]').forEach((button) => button.onclick = () => {
    const audio = audioState(), id = button.dataset.audioReset; audio.volumes[id] = DEFAULT_AUDIO_SETTINGS.volumes[id]; audio.muted[id] = false; audio.preset = 'Custom';
    refreshAudioControls(); saveAudio();
  });
  d.box.querySelectorAll('[data-audio-preview]').forEach((button) => button.onclick = () => {
    const id = button.dataset.audioPreview; initAudio();
    sfx(AUDIO_PREVIEW_SOUNDS[id] || 'ui', 0.8, 1, { category: id, source: `Settings preview: ${id}`, sourceActive: false });
  });
  d.box.querySelector('[data-audio-reset-all]').onclick = () => {
    G.settings.audio = normalizeAudioSettings({ ...normalizeAudioSettings(), preset: 'Default' });
    refreshAudioControls(); saveAudio();
  };
  d.box.querySelectorAll('[data-audio-setting]').forEach((control) => {
    control.oninput = control.onchange = () => {
      const audio = audioState(), key = control.dataset.audioSetting;
      if (key === 'preset') {
        G.settings.audio = applyAudioPreset(audio, control.value);
        refreshAudioControls(); saveAudio(); return;
      }
      audio[key] = control.type === 'checkbox' ? control.checked : control.type === 'range' ? Number(control.value) : (['maxCombatSounds', 'maxIdenticalSounds'].includes(key) ? Number(control.value) : control.value);
      audio.preset = 'Custom';
      if (key === 'musicFadeSeconds') { const out = d.box.querySelector('[data-audio-fade-output]'); if (out) out.textContent = `${Number(control.value).toFixed(1)} s`; }
      if (key === 'duckAmount') { const out = d.box.querySelector('[data-audio-duck-output]'); if (out) out.textContent = `${control.value}%`; }
      d.box.querySelector('[data-audio-setting="preset"]').value = 'Custom'; saveAudio();
    };
  });
  d.box.querySelector('[data-unified-record-start]').onclick = () => { startUnifiedDiagnosticRecording(); refreshUnifiedDiagnostics(); };
  d.box.querySelector('[data-unified-record-stop]').onclick = () => { stopUnifiedDiagnosticRecording(); refreshUnifiedDiagnostics(); };
  d.box.querySelector('[data-unified-record-clear]').onclick = () => { clearUnifiedDiagnosticRecording(); refreshUnifiedDiagnostics(); };
  d.box.querySelector('[data-unified-record-export]').onclick = async () => {
    try { await exportUnifiedDiagnosticReport({ format: d.box.querySelector('[data-unified-export-format]')?.value || 'compact' }); }
    catch (error) {
      const status = d.box.querySelector('[data-unified-status]');
      if (status) status.textContent = `Could not export report: ${error?.message || 'unknown error'}`;
    }
  };
  d.box.querySelector('[data-unified-marker-add]').onclick = () => {
    const input = d.box.querySelector('[data-unified-marker]');
    if (addUnifiedDiagnosticMarker(input.value)) input.value = '';
    refreshUnifiedDiagnostics();
  };
  const performancePreset = d.box.querySelector('[data-performance-preset]');
  const adaptivePerformance = d.box.querySelector('[data-adaptive-performance]');
  performancePreset.value = st.graphicsPreset === 'extreme' ? 'extreme' : 'standard';
  performancePreset.onchange = () => {
    st.graphicsPreset = performancePreset.value === 'extreme' ? 'extreme' : 'standard';
    window.dispatchEvent(new Event('velscour-graphics-quality-change'));
    saveSettings();
  };
  adaptivePerformance.onchange = () => {
    st.adaptivePerformance = adaptivePerformance.checked;
    window.dispatchEvent(new Event('velscour-graphics-quality-change'));
    saveSettings();
  };
  const cursorSettings = () => (st.mouseCursor ||= { ...MOUSE_CURSOR_DEFAULTS });
  const cursorOutput = (key, value) => {
    const units = { size: '%', transparency: '%', outlineThickness: ' px', glowIntensity: '%', trailLength: ' ms', trailWidth: ' px', particleSize: ' px', particleDensity: '%', fadeSpeed: '×', trailGlow: '%', trailOpacity: '%', locatorSize: ' px' };
    const output = d.box.querySelector(`[data-cursor-output="${key}"]`);
    if (output) output.textContent = `${value}${units[key] || ''}`;
  };
  const refreshCursorControls = () => d.box.querySelectorAll('[data-cursor]').forEach((control) => {
    const key = control.dataset.cursor, value = cursorSettings()[key];
    if (control.type === 'checkbox') control.checked = !!value; else control.value = String(value ?? MOUSE_CURSOR_DEFAULTS[key]);
    cursorOutput(key, control.value);
  });
  refreshCursorControls();
  d.box.querySelectorAll('[data-cursor]').forEach((control) => {
    control.oninput = control.onchange = () => {
      const key = control.dataset.cursor;
      cursorSettings()[key] = control.type === 'checkbox' ? control.checked : control.type === 'range' ? Number(control.value) : control.value;
      cursorOutput(key, control.value);
      refreshMouseCursor(); saveSettings();
    };
  });
  d.box.querySelector('[data-reset-cursor]').onclick = () => {
    st.mouseCursor = { ...MOUSE_CURSOR_DEFAULTS };
    refreshCursorControls(); refreshMouseCursor(); saveSettings();
  };
  refreshMouseCursor();
  const developerModeControl = d.box.querySelector('[data-developer-mode]');
  const refreshDeveloperControls = () => refreshUnifiedDiagnostics();
  developerModeControl.onchange = () => {
    st.developerMode = developerModeControl.checked;
    if (!st.developerMode) stopUnifiedDiagnosticRecording('developer-mode-disabled');
    refreshDeveloperControls(); saveSettings();
  };
  refreshDeveloperControls();
  const keybindRows = d.box.querySelector("[data-keybind-rows]");
  const keybindGroups = [
    { title: 'Movement', ids: ['moveUp', 'moveDown', 'moveLeft', 'moveRight'] },
    { title: 'Combat and Targeting', note: 'Primary attacks and target selection use the left and right mouse buttons.' },
    { title: 'Skill Bar Slots', ids: Array.from({ length: 12 }, (_, index) => `skill${index + 1}`) },
    { title: 'Special Abilities', ids: ['madness', 'smite'] },
    { title: 'Potion Belt', ids: ['healthPotion', 'manaPotion', 'rejuvenationPotion', 'furyPotion'] },
    { title: 'Character and Progression Windows', ids: ['character', 'skillTree', 'talents', 'questLog', 'legacy'] },
    { title: 'Inventory and Equipment', ids: ['inventory'] },
    { title: 'Maps and Navigation', ids: ['automap', 'hearth'] },
    { title: 'Other Interface Controls', ids: ['velscourContact', 'help'] },
  ];
  keybindRows.outerHTML = `<div class="keybind-groups">${keybindGroups.map((group) => {
    const rows = KEY_BINDING_ACTIONS.filter((action) => group.ids?.includes(action.id));
    if (!rows.length && !group.note) return '';
    return `<section class="keybind-group" data-keybind-group="${group.title}"><h3>${group.title}</h3>${group.note ? `<p class="dim">${group.note}</p>` : ''}<div class="keybind-group-grid">${rows.map((action) => `<div class="keybind-row"><label>${action.label}</label><button type="button" class="btn small" data-keybind="${action.id}">${keyBindingLabel(getKeyBinding(action.id))}</button></div>`).join('')}</div></section>`;
  }).join('')}</div>`;
  const keybindButtons = [...d.box.querySelectorAll("[data-keybind]")];
  const macroRows = d.box.querySelector("[data-macro-bindings]");
  if (G.char && Array.isArray(G.char.macros)) {
    macroRows.outerHTML = G.char.macros.map((macro, i) => '<label>Macro ' + (i + 1) + '</label><button type="button" class="btn small" data-macro-key="' + i + '">' + keyBindingLabel(macro.key) + '</button>').join('');
  } else {
    macroRows.outerHTML = '<label>Macro keys</label><span class="dim">Load a character to set its macro keys.</span>';
  }
  const macroKeyButtons = [...d.box.querySelectorAll("[data-macro-key]")];
  const keybindStatus = d.box.querySelector("[data-keybind-status]");
  let capturingKeybind = null;
  let capturingMacro = null;
  const refreshMacroButtons = () => macroKeyButtons.forEach((button) => { const macro = G.char.macros[Number(button.dataset.macroKey)]; button.textContent = keyBindingLabel(macro && macro.key); });
  const refreshKeybindButtons = () => keybindButtons.forEach((button) => { button.textContent = keyBindingLabel(getKeyBinding(button.dataset.keybind)); });
  const stopKeyCapture = (message) => {
    const button = capturingKeybind
      ? keybindButtons.find((item) => item.dataset.keybind === capturingKeybind)
      : macroKeyButtons.find((item) => Number(item.dataset.macroKey) === capturingMacro);
    if (button) button.classList.remove("keybind-capturing");
    capturingKeybind = null;
    capturingMacro = null;
    if (message) keybindStatus.textContent = message;
  };
  const showKeyBindingConflicts = () => {
    const conflicts = KEY_BINDING_ACTIONS.map((action) => ({ action, conflict: keyBindingConflict(action.id) })).filter((row) => row.conflict);
    const guidance = 'Click a binding to change it; press Backspace or Delete to unbind; Escape cancels.';
    keybindStatus.textContent = conflicts.length
      ? `${conflicts.map(({ action, conflict }) => `${action.label}: ${keyBindingLabel(conflict.code)} is also assigned to ${conflict.label}; rebind one action to avoid overlap.`).join(' ')} ${guidance}`
      : guidance;
  };
  showKeyBindingConflicts();
  keybindButtons.forEach((button) => {
    button.onclick = () => {
      if (capturingKeybind || capturingMacro !== null) { stopKeyCapture(""); refreshKeybindButtons(); refreshMacroButtons(); }
      capturingKeybind = button.dataset.keybind;
      button.classList.add("keybind-capturing");
      button.textContent = "Press a key…";
      const action = KEY_BINDING_ACTIONS.find((item) => item.id === capturingKeybind);
      keybindStatus.textContent = "Press a key for " + action.label + ". Escape cancels.";
    };
  });
  macroKeyButtons.forEach((button) => {
    button.onclick = () => {
      if (capturingKeybind || capturingMacro !== null) { stopKeyCapture(""); refreshKeybindButtons(); refreshMacroButtons(); }
      capturingMacro = Number(button.dataset.macroKey);
      button.classList.add("keybind-capturing");
      button.textContent = "Press a key…";
      keybindStatus.textContent = "Press a key for Macro " + (capturingMacro + 1) + ". Escape cancels.";
    };
  });
  const captureKeydown = (e) => {
    if (!d.box.isConnected) { window.removeEventListener("keydown", captureKeydown, true); return; }
    if (e.target?.closest?.('[data-settings-search]')) return;
    if (!capturingKeybind && capturingMacro === null) return;
    e.preventDefault(); e.stopPropagation();
    if (e.code === "Escape") { stopKeyCapture("Binding cancelled."); refreshKeybindButtons(); refreshMacroButtons(); return; }
    if (["Tab", "Enter", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"].includes(e.code)) {
      keybindStatus.textContent = "Choose a regular key or function key. Tab, Enter, and modifier keys are reserved.";
      return;
    }
    if (capturingMacro !== null) {
      if (e.code === "Backspace" || e.code === "Delete") {
        setMacroKey(capturingMacro, null);
        if (G.game && typeof G.game.autosave === "function") G.game.autosave();
        stopKeyCapture("Macro key cleared."); refreshMacroButtons(); return;
      }
      if (!MACRO_KEYS.includes(e.code)) { keybindStatus.textContent = "Use F1–F12 or one of the existing macro letter keys."; return; }
      const actionConflict = KEY_BINDING_ACTIONS.find((action) => getKeyBinding(action.id) === e.code);
      if (actionConflict) { keybindStatus.textContent = "That key is assigned to " + actionConflict.label + ". Rebind that action first."; return; }
      setMacroKey(capturingMacro, e.code);
      if (G.game && typeof G.game.autosave === "function") G.game.autosave();
      stopKeyCapture("Macro key saved. Any macro that used that key now uses this macro’s previous key.");
      refreshMacroButtons();
      return;
    }
    if (e.code === "Backspace" || e.code === "Delete") {
      setKeyBinding(capturingKeybind, null);
      stopKeyCapture("Key binding cleared."); refreshKeybindButtons(); showKeyBindingConflicts(); return;
    }
    const macroConflict = G.char && G.char.macros && G.char.macros.some((macro) => macro.key === e.code);
    if (macroConflict) { keybindStatus.textContent = "That key is assigned to a macro. Rebind the macro first."; return; }
    if (setKeyBinding(capturingKeybind, e.code)) {
      stopKeyCapture("Binding saved. Any action that used that key was moved to the previous key.");
      refreshKeybindButtons();
      showKeyBindingConflicts();
    } else keybindStatus.textContent = "That key could not be assigned.";
  };
  window.addEventListener("keydown", captureKeydown, true);
  stopKeyCaptureListener = () => window.removeEventListener("keydown", captureKeydown, true);
  d.wrap.addEventListener("pointerdown", (e) => { if (e.target === d.wrap) stopKeyCaptureListener(); }, true);
  const resetBindings = () => {
    resetKeyBindings();
    stopKeyCapture("All keyboard bindings restored to their defaults.");
    refreshKeybindButtons();
    refreshMacroButtons();
    showKeyBindingConflicts();
  };
  d.box.addEventListener('velscour:reset-keybindings', resetBindings);
  d.box.querySelector('[data-k=fpsCap]').value = String(st.fpsCap || 0);
  const gorePresetControl = d.box.querySelector('[data-gore-preset]');
  const goreCustomControl = d.box.querySelector('[data-gore-custom]');
  const goreLimitControl = d.box.querySelector('[data-gore-limit]');
  const goreWarning = d.box.querySelector('[data-gore-warning]');
  const refreshGoreControls = () => {
    st.gore = normalizeGorePreset(st.gore);
    gorePresetControl.value = String(st.gore);
    goreCustomControl.checked = !!st.goreCustomEnabled;
    goreLimitControl.disabled = !st.goreCustomEnabled || st.gore === 0;
    const limit = goreLimit(st);
    goreWarning.textContent = st.gore === GORE_PRESETS.length - 1 && !st.goreCustomEnabled
        ? 'Performance warning: Unlimited has no splatter cap and may cause severe frame drops on slower systems.'
      : limit > GORE_PERFORMANCE_WARNING_LIMIT
        ? `Performance warning: ${limit.toLocaleString()} simultaneous splatters may cause frame drops.` : '';
  };
  const saveGoreControls = () => {
    st.gorePresetVersion = GORE_PRESET_VERSION;
    refreshGoreControls(); applyGoreSettings(); saveSettings();
  };
  refreshGoreControls();
  gorePresetControl.oninput = gorePresetControl.onchange = () => { st.gore = Number(gorePresetControl.value); saveGoreControls(); };
  goreCustomControl.oninput = goreCustomControl.onchange = () => { st.goreCustomEnabled = goreCustomControl.checked; saveGoreControls(); };
  goreLimitControl.oninput = () => {
    if (goreLimitControl.value === '') return;
    st.goreCustomLimit = Math.max(1, Math.min(MAX_CUSTOM_GORE_LIMIT, Math.floor(Number(goreLimitControl.value) || 1)));
    saveGoreControls();
  };
  goreLimitControl.onchange = () => {
    st.goreCustomLimit = Math.max(1, Math.min(MAX_CUSTOM_GORE_LIMIT, Math.floor(Number(goreLimitControl.value) || 150)));
    goreLimitControl.value = String(st.goreCustomLimit); saveGoreControls();
  };
  d.box.querySelector('[data-backups]').onclick = () => { sfx('ui'); backupsDialog(); };
  d.box.querySelector('[data-reset-map-opacity]').onclick = () => {
    st.tabMapTransparency = 45;
    const range = d.box.querySelector('[data-k="tabMapTransparency"]'); range.value = '45';
    d.box.querySelector('[data-map-opacity]').textContent = '45%';
    saveSettings();
  };
  const lf = d.box.querySelector('[data-loot-filter]');
  lf.onclick = () => { sfx('ui'); lootFilterDialog(); };
  d.box.querySelector('[data-health-bars-open]').onclick = (event) => {
    event.preventDefault();
    // Open first so a broken or unavailable audio context cannot abort the
    // settings action before the existing Health Bars window is created.
    try {
      openHealthBarSettings();
    } catch (error) {
      console.error('[health-bars] failed to open settings', error);
      UI.dialog({ title: 'Health Bars', html: `<p>Could not open health bar settings: ${escapeHtml(error?.message || error)}</p>` });
      return;
    }
    // UI feedback is optional; isolate it from the customization flow.
    try { sfx('ui'); } catch (error) { console.warn('[health-bars] UI sound unavailable', error); }
  };
  d.box.querySelectorAll('[data-k]').forEach((inp) => {
    inp.oninput = inp.onchange = () => {
      const k = inp.dataset.k;
      st[k] = inp.type === 'checkbox' ? inp.checked : inp.dataset.str ? inp.value : Number(inp.value);
      if (k === 'skipCutscenes' || k === 'zoom') camera.computeZoom();
      if (k === 'tabMapTransparency') d.box.querySelector('[data-map-opacity]').textContent = `${st[k]}%`;
      if (k === 'tickerSize') d.box.querySelector('[data-ticker-size]').textContent = `${Math.round(st[k] * 100)}%`;
      if ((k === 'showHeroStats' || k === 'transparentHeroStatsBackground' || k === 'transparentDamageMeterBackground' || k === 'showTargetBox' || k === 'showTargetSprite' || k === 'showEnemyInformation') && UI.hud && UI.hud.applyVisibilitySettings) UI.hud.applyVisibilitySettings();
      if (k === 'showActionBarKeybindPanels') UI.hud?.applyActionBarKeybindMode?.();
      if (k === 'inventoryEquipmentRecommendationGlows') UI.refresh();
      applyVolumes();
      saveSettings();
    };
  });
  const displayPreset = d.box.querySelector('[data-display-preset]');
  const displayScaleControls = d.box.querySelector('[data-display-scale-controls]');
  const applyDisplayPreference = () => {
    Object.assign(st, normalizeDisplayScaling(st));
    const result = applyDisplayScaling(st);
    UI.layoutPanels();
    displayScaleControls.hidden = st.displayPreset !== 'custom';
    d.box.querySelector('[data-display-scale-status]').textContent = `${Math.round(result.scale * 100)}% interface · ${Math.round(result.fontScale * 100)}% fonts · ${result.layout} layout`;
    d.box.querySelector('[data-interface-scale]').value = String(st.interfaceScale);
    d.box.querySelector('[data-interface-font-scale]').value = String(st.interfaceFontScale);
    d.box.querySelector('[data-interface-scale-output]').textContent = `${st.interfaceScale}%`;
    d.box.querySelector('[data-interface-font-output]').textContent = `${st.interfaceFontScale}%`;
    saveSettings();
  };
  displayPreset.onchange = () => {
    const fromPreset = st.displayPreset || 'automatic';
    st.displayPreset = displayPreset.value;
    if (st.displayPreset === 'custom') {
      const resolved = resolveDisplayScaling({ displayPreset: fromPreset }, { width: innerWidth, height: innerHeight, fullscreen: !!document.fullscreenElement });
      st.interfaceScale = Math.round(resolved.scale * 100);
      st.interfaceFontScale = 100;
    }
    applyDisplayPreference();
  };
  for (const [selector, key, output] of [
    ['[data-interface-scale]', 'interfaceScale', '[data-interface-scale-output]'],
    ['[data-interface-font-scale]', 'interfaceFontScale', '[data-interface-font-output]'],
  ]) d.box.querySelector(selector).oninput = (event) => {
    st.displayPreset = 'custom'; displayPreset.value = 'custom';
    st[key] = Number(event.currentTarget.value);
    d.box.querySelector(output).textContent = `${st[key]}%`;
    applyDisplayPreference();
  };
  d.box.querySelector('[data-reset-display-scaling]').onclick = () => {
    if (st.displayPreset === 'custom') { st.interfaceScale = 100; st.interfaceFontScale = 100; }
    displayPreset.value = st.displayPreset; applyDisplayPreference();
  };
  d.box.querySelectorAll('[data-portrait]').forEach((inp) => {
    inp.oninput = inp.onchange = () => {
      const c = (st.characterPortrait ||= { visible: true, locked: false, size: 100, position: null });
      const key = inp.dataset.portrait;
      c[key] = inp.type === 'checkbox' ? inp.checked : Number(inp.value);
      if (key === 'size') d.box.querySelector('[data-portrait-size]').textContent = `${c.size}%`;
      CharacterPortrait.refreshSettings(); saveSettings();
    };
  });
  d.box.querySelector('[data-portrait-reset]').onclick = () => { CharacterPortrait.resetPosition(); };
  setupSettingsNavigation(d.box, wrapSettingsFields(d.box), tabPanes);
}

/** One three-tab window edits the shared eligibility and automatic-pickup policy. */
export function lootFilterDialog() {
  const f = lootFilter();
  const tierOptions = `<option value="-1">None</option>` + EQUIPMENT_TIERS.map((tier, index) => `<option value="${index}" style="color:${tier.color}">${tier.name}${index < EQUIPMENT_TIERS.length - 1 ? ' or better' : ''}</option>`).join('');
  const gemNames = ['Chipped', 'Flawed', 'Standard', 'Flawless', 'Perfect', 'Royal', 'Imperial', 'Celestial', 'Abyssal', 'Eternal'];
  const gemOptions = `<option value="-1">None</option>` + gemNames.map((name, index) => `<option value="${index}">${name}${index < gemNames.length - 1 ? ' or better' : ''}</option>`).join('');
  const checkbox = (path, label, checked, title = '') => `<label title="${title}">${label}</label><input type="checkbox" data-loot-setting="${path}" ${checked ? 'checked' : ''}>`;
  const tabs = [
    ['equipment', 'Equipment'], ['other', 'Other Loot'], ['automatic', 'Automatic Pickup'],
  ];
  const html = `<nav class="loot-filter-tabs" role="tablist" aria-label="Loot filter categories" style="display:flex;gap:6px;margin-bottom:12px">
      ${tabs.map(([id, label], index) => `<button type="button" class="btn small${index === 0 ? ' active' : ''}" role="tab" aria-selected="${index === 0}" aria-controls="loot-filter-pane-${id}" data-loot-tab="${id}">${label}</button>`).join('')}
    </nav>
    <section id="loot-filter-pane-equipment" data-loot-pane="equipment">
      <div class="settings-grid">${FILTER_ROWS.map((row) => `<label>${row.name}</label><select data-loot-setting="${row.k}">${tierOptions}</select>`).join('')}</div>
      <p class="dim" style="font-size:12px">Each equipment threshold controls both its ground label and pickup eligibility. “None” leaves the drop on the ground without a label or pickup.</p>
    </section>
    <section id="loot-filter-pane-other" data-loot-pane="other" hidden>
      <div class="settings-grid">
        ${checkbox('enabled.gold', 'Gold', f.enabled.gold)}
        ${checkbox('enabled.gems', 'Gems', f.enabled.gems)}
        <label>Minimum gem rank</label><select data-loot-setting="gems">${gemOptions}</select>
        ${checkbox('enabled.sigils', 'Sigil Stones', f.enabled.sigils)}
        ${checkbox('enabled.potions', 'Potions', f.enabled.potions)}
        ${checkbox('enabled.orbs', 'Orb ground labels', f.enabled.orbs)}
        ${checkbox('enabled.keys', 'Phobos Keys', f.enabled.keys)}
        ${checkbox('enabled.other', 'Other collectible items', f.enabled.other)}
        ${checkbox('labelDensity', 'Show every eligible ground label', G.settings.allItemNames, 'Otherwise the nearby label budget prioritizes the most useful drops.')}
      </div>
      <p class="dim" style="font-size:12px">Disabled categories stay on the ground and cannot be collected. Orb ground labels are visual only; all orbs remain collectible even when their labels are hidden.</p>
    </section>
    <section id="loot-filter-pane-automatic" data-loot-pane="automatic" hidden>
      <div class="settings-grid">
        ${checkbox('automatic.equipment', 'Equipment', f.automatic.equipment)}
        ${checkbox('automatic.gems', 'Gems', f.automatic.gems)}
        ${checkbox('automatic.sigils', 'Sigil Stones', f.automatic.sigils)}
        ${checkbox('automatic.gold', 'Gold', f.automatic.gold)}
        ${checkbox('automatic.potions', 'Potions', f.automatic.potions)}
        ${checkbox('automatic.orbs', 'Orbs', f.automatic.orbs)}
        ${checkbox('automatic.keys', 'Phobos Keys', f.automatic.keys)}
        ${checkbox('automatic.other', 'Other collectible items', f.automatic.other)}
      </div>
      <p class="dim" style="font-size:12px">Automatic pickup follows the loot filters. Orb collection remains eligible regardless of its label setting; the Orbs option here controls automatic pickup only.</p>
    </section>`;
  const d = UI.dialog({ title: 'Loot Filter', html, buttons: [{ label: 'Done', fn: () => saveLootFilterSettings() }] });
  d.box.setAttribute('role', 'dialog');
  d.box.setAttribute('aria-label', 'Loot Filter');
  const selectTab = (id) => {
    d.box.querySelectorAll('[data-loot-tab]').forEach((button) => {
      const active = button.dataset.lootTab === id;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    d.box.querySelectorAll('[data-loot-pane]').forEach((pane) => { pane.hidden = pane.dataset.lootPane !== id; });
  };
  d.box.querySelectorAll('[data-loot-tab]').forEach((button) => { button.onclick = () => selectTab(button.dataset.lootTab); });
  d.box.querySelectorAll('[data-loot-setting]').forEach((input) => {
    const path = input.dataset.lootSetting;
    const value = path === 'labelDensity' ? G.settings.allItemNames : path.split('.').reduce((object, key) => object?.[key], f);
    if (input.tagName === 'SELECT') input.value = String(value ?? 0);
    else input.checked = value === true;
    input.onchange = () => {
      const next = input.type === 'checkbox' ? input.checked : Number(input.value);
      if (path === 'labelDensity') { G.settings.allItemNames = next; saveSettings(); G.world?.refreshLootFilter?.(); return; }
      const parts = path.split('.');
      const key = parts.pop();
      const parent = parts.reduce((object, part) => object[part], f);
      parent[key] = next;
      saveLootFilterSettings();
    };
  });
  return d;
}

export function helpDialog() {
  const key = (action) => escapeHtml(keyBindingLabel(getKeyBinding(action)));
  const html = `<div class="help-keys">
    <div><b style="color:#ffe2a0">PC</b></div>
    <div><kbd>Left click</kbd> move / attack / pick up / talk</div>
    <div><kbd>Shift</kbd>+click attack in place</div>
    <div><kbd>W A S D</kbd> move directly</div>
    <div><kbd>Right click</kbd> right-click skill</div>
    <div><kbd>&#96;</kbd> <kbd>1</kbd>–<kbd>9</kbd> <kbd>0</kbd> <kbd>-</kbd> <kbd>=</kbd> cast skills at the cursor (13 keys + both mouse buttons)</div>
    <div><kbd>${key('healthPotion')}</kbd> <kbd>${key('manaPotion')}</kbd> <kbd>${key('rejuvenationPotion')}</kbd> <kbd>${key('furyPotion')}</kbd> potions</div>
    <div><kbd>R</kbd> <kbd>E</kbd> <kbd>Y</kbd> <kbd>U</kbd> <kbd>O</kbd> macros: several skills on one key, set up from Mastery's <b>Macros</b> button (or Configuration)</div>
    <div><kbd>${key('character')}</kbd> Character · <kbd>${key('inventory')}</kbd> Inventory · <kbd>${key('skillTree')}</kbd> Mastery · <kbd>${key('talents')}</kbd> Aptitude · <kbd>${key('questLog')}</kbd> Journal</div>
    <div><kbd>${key('legacy')}</kbd> Legacy · <kbd>${key('velscourContact')}</kbd> Velscour · <kbd>Tab</kbd>/<kbd>M</kbd> map · <kbd>Esc</kbd> Paused · wheel zoom</div>
    <div><kbd>G</kbd> MADNESS · <kbd>F</kbd> CLASS ULTIMATE (Smite, Cataclysm, Supernova, etc.), then click where it should strike (both fill as you fight) · <kbd>H</kbd> HEARTHSTONE (two-way town portal) · <kbd>F12</kbd> How to Play</div>
    <div><b style="color:#ffe2a0">While the hero plays</b></div>
    <div>Click or tap <b style="color:#ffd040">gilded critters</b> before they get away (follow the red arrows): each is worth a big sum of experience (a Golden Scarab, a pile of gold). </div>
    <div><b>Loot Filter</b> (Configuration): each filter controls whether a drop is shown and can be collected; automatic pickup is configured separately within the same window.</div>
    <div>After defeating Velscour, configure <b style="color:#ffc040">Greed</b> at the Portal to the Depths. Each level adds one endgame affix and increases enemy populations, champion leaders, gold, experience, and loot rewards. Your selection does not reset on death.</div>
    <div><b style="color:#ffe2a0">Goal</b></div>
    <div>Enter the portal in town. Find the exit of each depth — it is sealed until its guardian falls.</div>
    <div>Die and you restart a few depths back (the start of the previous five), keeping everything else.</div>
    <div>Reach Depth 100 and slay Demon Lord Velscour to complete the campaign and unlock the endgame.</div>
    <div><b style="color:#ffe2a0">Growing stronger</b></div>
    <div><b>Rings</b> (four slots): augments can change eligible attacks, adding burning or venomous hits, chain lightning, Storm Tether, meteors, extra projectiles and more. Echo repeats eligible offensive skills but never movement or summons. Multiplicity adds one capacity slot per affix to a single learned, matching bounded summon ability; it does not add extra summons per cast. Colossus modestly enlarges and strengthens matching summons, with damage based on each ring's item level. The Jeweler sells rings; guardians drop them.</div>
    <div><b>Skill mastery</b>: every skill levels from 1 to 1000 as you use it and kill with it, growing stronger and its effects bigger.</div>
    <div><b>Gem Forge</b> (Gem Merchant): fuse three gems into the next grade, or refine one, up to Eternal.</div>
  </div>`;
  UI.dialog({ title: 'How to Play', html, buttons: [{ label: 'Got it' }] });
}

export function pauseMenu() {
  const d = UI.dialog({
    title: 'Paused',
    html: `<p class="dim">${escapeHtml(G.char.name)} · Level ${G.char.level} · Depth ${G.char.depth}</p>`,
    cls: 'pause-dialog',
    buttons: [
      { label: 'Resume' },
      { label: 'Settings', fn: settingsDialog },
      { label: 'Macros', fn: () => G.ui.macros.open() },
      { label: 'How to Play', fn: helpDialog },
      { label: 'Customize UI', keepOpen: true, fn: () => openCustomizeUI() },
      {
        label: 'Save & Quit',
        cls: 'red',
        keepOpen: true,
        fn: () => confirmSaveAndQuit(d),
      },
    ],
  });
  return d;
}

function confirmSaveAndQuit(pauseDialog) {
  let saving = false;
  const confirm = UI.dialog({
    title: 'Save and Quit',
    html: '<p>Are you sure you want to save and quit?</p>',
    closable: false,
    buttons: [
      { label: 'Cancel', fn: () => pauseDialog.close() },
      {
        label: 'Save and Quit', cls: 'red', keepOpen: true,
        fn: async () => {
          if (saving) return;
          saving = true;
          const buttons = confirm.box.querySelectorAll('button');
          const saveButton = confirm.box.querySelector('.btn.red');
          buttons.forEach((button) => { button.disabled = true; });
          if (saveButton) saveButton.textContent = 'Saving...';
          const error = confirm.box.querySelector('.save-quit-error');
          if (error) error.remove();
          try {
            const completed = await G.game.quitToTitle();
            if (completed) return; // quitToTitle closes all dialogs after a successful save
            throw new Error('The game did not confirm that the save completed.');
          } catch (e) {
            const message = document.createElement('p');
            message.className = 'save-quit-error';
            message.textContent = 'Could not save your progress. You are still in the game; please try again.';
            confirm.box.querySelector('.dlg-body')?.append(message);
            saving = false;
            buttons.forEach((button) => { button.disabled = false; });
            if (saveButton) saveButton.textContent = 'Save and Quit';
          }
        },
      },
    ],
  });
  // Escape is routed through the game's existing modal-cancel path as a pointerdown
  // on the top dialog. Close the underlying pause menu too, so Cancel resumes play.
  confirm.wrap.addEventListener('pointerdown', (event) => {
    if (event.target !== confirm.wrap || saving) return;
    confirm.close();
    pauseDialog.close();
  });
}

export { $, A };
