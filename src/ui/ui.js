// UI core: panels, dialogs, tooltips, drag & drop, message log.
import { onArtLoad } from '../core/classart.js';
import { onSkillSheetLoad } from './icons.js';
import { G, saveSettings } from '../state.js';
import { el, escapeHtml } from '../core/util.js';
import { sfx, notificationSfx } from '../core/audio.js';
import { tickHeadline, tickLine, tickerOn } from './ticker.js';
import { awardPresentation } from '../data/endgame-award-presentation.js';
import { revealAwardsSequence } from './endgame-award-reveals.js';

/** Calculate a responsive, untransformed default for the paired Altar/Marks windows. */
export function heresyPairLayout(viewW, viewH, saved = {}, naturalHeights = {}) {
  const margin = 12, gap = 10, maxW = Math.max(1, viewW - margin * 2), maxH = Math.max(1, viewH - margin * 2);
  const available = maxW - gap;
  if (available < 1300 || maxH < 520) return { stacked: true, margin, gap };
  // Match both windows to the Altar's width, using equal halves of the viewport
  // so the complete pair fits at desktop resolutions without scaling either UI.
  const panelW = Math.min(1040, available / 2);
  // Use one shared height so the top and bottom edges align. Expanded milestone
  // content can grow the pair together; viewport limits become internal scrolling.
  const sharedH = Math.max(1, Math.min(maxH, Math.max(Number(naturalHeights.heresies) || 1, Number(naturalHeights.marks) || 1)));
  const groupW = panelW * 2 + gap, groupH = sharedH;
  const defaults = {
    heresies: { x: (viewW - groupW) / 2, y: (viewH - groupH) / 2, w: panelW, h: sharedH },
    marks: { x: (viewW - groupW) / 2 + panelW + gap, y: (viewH - groupH) / 2, w: panelW, h: sharedH },
  };
  for (const [name, panel] of Object.entries(defaults)) {
    const position = saved[name];
    if (Number.isFinite(position?.x) && Number.isFinite(position?.y)) {
      panel.x = Math.max(0, Math.min(position.x, 1) * Math.max(0, viewW - panel.w));
      panel.y = Math.max(0, Math.min(position.y, 1) * Math.max(0, viewH - panel.h));
    }
  }
  const a = defaults.heresies, m = defaults.marks;
  const overlap = a.x < m.x + m.w && a.x + a.w > m.x && a.y < m.y + m.h && a.y + a.h > m.y;
  // Old paired-window preferences can overlap after widening the altar. Discard
  // only the incompatible pair and restore the side-by-side defaults.
  if (overlap || a.x >= m.x) {
    defaults.heresies = { x: (viewW - groupW) / 2, y: (viewH - groupH) / 2, w: panelW, h: sharedH };
    defaults.marks = { x: (viewW - groupW) / 2 + panelW + gap, y: (viewH - groupH) / 2, w: panelW, h: sharedH };
    return { stacked: false, margin, gap, panels: defaults, resetSavedPositions: true };
  }
  return { stacked: false, margin, gap, panels: defaults, height: sharedH };
}

/** Center a standalone Altar or Marks panel inside the available panel area. */
export function singleEndgamePanelPosition(viewW, viewH, panelW, panelH) {
  return { x: Math.max(0, (viewW - panelW) / 2), y: Math.max(0, (viewH - panelH) / 2) };
}

/** Convert a screen pointer position and its preserved title-bar offset to host-relative panel coordinates. */
export function panelDragPosition(clientX, clientY, host, offset) {
  return { x: clientX - host.left - offset.x, y: clientY - host.top - offset.y };
}

export function panelDragMovedFrom(start, point) {
  return Math.abs(point.x - start.x) >= 0.5 || Math.abs(point.y - start.y) >= 0.5;
}

export function isHeresyPairManagedPanel(name, paired = true) {
  return paired && (name === 'heresies' || name === 'marks' || name === 'panel-heresies' || name === 'panel-marks');
}

export const $ = (s, root = document) => root.querySelector(s);

export const UI = {
  panels: new Map(),
  renderers: new Map(),
  modalCount: 0,
  selected: null,
  windowOrder: 30,
  windowPositions: new Map(),
  logListeners: new Set(),
  tipCompareHtml: '',
  shiftDown: false,
  pointerX: 0,
  pointerY: 0,
  hasPointerPosition: false,
  endgameCompletionEl: null,
  tipIdentity: null,
  tipIdentityFn: null,
  get modal() { return this.modalCount > 0; },

  init() {
    G.ui = this;
    onArtLoad(() => this.refresh()); // armor icons and the portrait appear once their strips arrive
    onSkillSheetLoad(() => {
      if (this.hud && this.hud.slots) for (const s of this.hud.slots) if (s.last && typeof s.map !== 'string') s.last.icon = undefined;
      if (G.touchUI) {
        if (G.touchUI.btns) for (const t of G.touchUI.btns) if (t.last) t.last.id = undefined;
        if (G.touchUI.macroBtns) for (const m of G.touchUI.macroBtns) m.last = undefined;
      }
      this.refresh();
    });
    this.panelsEl = $('#panels');
    this.screensEl = $('#screens');
    this.tipEl = $('#tooltip');
    this.compareTipEl = $('#tooltip-compare');
    this.logEl = $('#log');
    this.msgEl = $('#center-msg');
    this.ghost = $('#drag-ghost');
    initDnD();
    window.addEventListener('resize', () => this.layoutPanels());
    this.tipEl.addEventListener('pointerenter', () => {
      if (this.tipHideT) { clearTimeout(this.tipHideT); this.tipHideT = 0; }
    });
    this.tipEl.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && this.isInteractiveTip && !this.isTouchTip) {
        this.scheduleHideTip();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Shift' && !this.shiftDown) {
        this.shiftDown = true;
        this.updateCompareTip();
      }
      if (e.key === 'Escape' && this.tipEl && !this.tipEl.classList.contains('hidden') && this.isTouchTip) {
        this.hideTip();
      }
    });
    document.addEventListener('keyup', (e) => {
      if (e.key === 'Shift') {
        this.shiftDown = false;
        this.updateCompareTip();
      }
    });
    window.addEventListener('blur', () => {
      this.shiftDown = false;
      this.updateCompareTip();
    });
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        this.pointerX = e.clientX;
        this.pointerY = e.clientY;
        this.hasPointerPosition = true;
      }
      if (!this.tipEl.classList.contains('hidden') && e.pointerType === 'mouse' && !this.isTouchTip && !this.isInteractiveTip) {
        this.placeTip(e.clientX, e.clientY);
      }
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.tipEl && !this.tipEl.classList.contains('hidden')) {
        if (this.tipEl.contains(e.target)) return;
        if (this.touchTipTarget && this.touchTipTarget.contains(e.target)) return;
        this.hideTip();
      }
    });
  },

  // ------------------------------------------------------------- panels
  /** Create (or reuse) a panel. render(body, panel) is called on open and refresh(). */
  openPanel(name, title, render, opts = {}) {
    let p = this.panels.get(name);
    if (!p) {
      const root = el('div', 'panel ' + (opts.cls || ''));
      root.dataset.panel = name;
      if (opts.width) root.style.width = opts.width;
      const head = el('div', 'panel-head', `<h2>${escapeHtml(title)}</h2>`);
      const close = el('button', 'panel-close', '&times;');
      close.title = 'Close (Esc)';
      close.onclick = () => { sfx('ui'); this.closePanel(name); };
      head.appendChild(close);
      head.addEventListener('pointerdown', (e) => this.startPanelMove(e, name));
      root.addEventListener('pointerdown', () => this.focusPanel(name));
      root.appendChild(head);
      const body = el('div', 'panel-body');
      root.appendChild(body);
      if (opts.order === 'first') this.panelsEl.prepend(root); else this.panelsEl.appendChild(root);
      p = { root, head, body, title, opts };
      this.panels.set(name, p);
    }
    p.head.querySelector('h2').textContent = title;
    p.opts = opts;
    this.renderers.set(name, render);
    render(p.body, p);
    this.focusPanel(name);
    this.layoutPanels();
    this.onPanelsChanged();
    return p;
  },
  closePanel(name) {
    const p = this.panels.get(name);
    if (!p) return;
    const hadTipInside = this.touchTipTarget && p.root.contains(this.touchTipTarget);
    p.root.remove();
    this.panels.delete(name);
    this.renderers.delete(name);
    if (p.opts.onClose) p.opts.onClose();
    if (!this.panels.size || hadTipInside) { if (!this.panels.size) this.selected = null; this.hideTip(); }
    this.layoutPanels();
    this.onPanelsChanged();
  },
  closeAll() {
    for (const k of [...this.panels.keys()]) this.closePanel(k);
    this.closeAllDialogs();
  },
  closeAllDialogs() {
    if (this.screensEl) {
      const screens = this.screensEl.querySelectorAll('.screen');
      screens.forEach((s) => s.remove());
    }
    this.modalCount = 0;
  },
  isOpen(name) { return this.panels.has(name); },
  anyOpen() { return this.panels.size > 0; },
  refresh() {
    for (const [name, r] of this.renderers) {
      const p = this.panels.get(name);
      if (p) {
        const st = p.body.scrollTop;
        const expanded = p.body.querySelector('.character-more')?.open;
        const statDetails = new Map([...p.body.querySelectorAll('[data-stat-details]')].map((node) => [node.dataset.statDetails, node.open]));
        r(p.body, p);
        p.body.scrollTop = st;
        if (expanded) p.body.querySelector('.character-more')?.setAttribute('open', '');
        for (const node of p.body.querySelectorAll('[data-stat-details]')) if (statDetails.has(node.dataset.statDetails)) node.open = statDetails.get(node.dataset.statDetails);
      }
    }
    if (this.tipEl && !this.tipEl.classList.contains('hidden') && this.tipKey && this.tipRefreshFn) {
      const safeKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(this.tipKey) : this.tipKey.replace(/"/g, '\\"');
      const nextAnchor = document.querySelector(`[data-tip-key="${safeKey}"]`);
      if (nextAnchor) {
        if (this.tipIdentityFn && this.tipIdentity !== this.tipIdentityFn()) {
          this.hideTip();
        } else {
          this.showTip(this.tipRefreshFn(), undefined, undefined, this.isTouchTip, nextAnchor, { interactive: this.isInteractiveTip, key: this.tipKey, fn: this.tipRefreshFn, identity: this.tipIdentityFn });
        }
      } else {
        this.hideTip();
      }
    }
    if (this.hud) this.hud.refreshStatic();
  },
  onPanelsChanged() {
    document.body.classList.toggle('panel-open', this.panels.size > 0);
    if (this.panelsEl) this.panelsEl.classList.toggle('multi-panel', this.panels.size > 1);
    if (this.hud) this.hud.refreshStatic();
  }, // (portrait touch hides its buttons under a panel)

  desktopPanels() {
    if (document.body.classList.contains('portrait') || window.innerHeight > window.innerWidth) return false;
    return !G.touch && !document.body.classList.contains('touch');
  },
  focusPanel(name) {
    const p = this.panels.get(name);
    if (p && this.desktopPanels()) p.root.style.zIndex = ++this.windowOrder;
  },
  panelBounds(p) {
    const host = this.panelsEl.getBoundingClientRect();
    const rendered = p.root.getBoundingClientRect();
    return { w: host.width, h: host.height, pw: rendered.width, ph: rendered.height };
  },
  placePanel(name, x, y) {
    const p = this.panels.get(name);
    if (!p) return;
    const { w, h, pw, ph } = this.panelBounds(p);
    const left = Math.max(0, Math.min(x, Math.max(0, w - pw)));
    const top = Math.max(0, Math.min(y, Math.max(0, h - Math.min(ph, 48))));
    p.root.style.left = `${left}px`;
    p.root.style.top = `${top}px`;
    this.windowPositions.set(name, { x: left, y: top, moved: true });
  },
  savePairedPanelPosition(name) {
    if (!this.panelsEl?.classList.contains('heresy-marks-pair')) return;
    const p = this.panels.get(name);
    if (!p) return;
    const host = this.panelsEl.getBoundingClientRect(), rect = p.root.getBoundingClientRect();
    const maxX = Math.max(1, host.width - rect.width), maxY = Math.max(1, host.height - rect.height);
    G.settings.panelPositions ||= {};
    G.settings.panelPositions[name] = {
      x: Math.max(0, Math.min(1, (rect.left - host.left) / maxX)),
      y: Math.max(0, Math.min(1, (rect.top - host.top) / maxY)),
    };
    saveSettings();
  },
  resetPairedPanelPositions() {
    if (G.settings.panelPositions) {
      delete G.settings.panelPositions.heresies;
      delete G.settings.panelPositions.marks;
      if (!Object.keys(G.settings.panelPositions).length) delete G.settings.panelPositions;
    }
    this.windowPositions.delete('heresies');
    this.windowPositions.delete('marks');
    saveSettings();
    this.layoutPanels();
  },
  layoutPanels() {
    if (!this.panelsEl) return;
    const isPortrait = document.body.classList.contains('portrait') || window.innerHeight > window.innerWidth;
    const trio = ['vendor', 'character', 'inventory'].every((name) => this.panels.has(name));
    const wasTrio = this.panelsEl.classList.contains('vendor-trio');
    const paired = this.panels.size === 2 && this.panels.has('heresies') && this.panels.has('marks');
    const wasPaired = this.panelsEl.classList.contains('heresy-marks-pair');
    this.panelsEl.classList.toggle('heresy-marks-pair', paired);
    this.panelsEl.classList.toggle('heresy-marks-stacked', false);
    const loneEndgame = this.panels.size === 1 && ['heresies', 'marks'].some((name) => this.panels.has(name));
    this.panelsEl.classList.toggle('heresy-marks-single', loneEndgame);
    if (wasPaired && !paired) {
      this.windowPositions.delete('heresies');
      this.windowPositions.delete('marks');
      for (const [, p] of this.panels) {
        for (const prop of ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'max-width', 'max-height', 'min-width', 'min-height', 'transform', 'transform-origin']) p.root.style.removeProperty(prop);
        if (p.opts.width) p.root.style.width = p.opts.width;
      }
    }
    // Measure after the paired class changes #panels to use the full viewport;
    // measuring beforehand kept the Altar constrained to the HUD-safe area.
    const host = this.panelsEl.getBoundingClientRect();
    if (paired) {
      const altar = this.panels.get('heresies'), marks = this.panels.get('marks');
      const desktop = this.desktopPanels();
      const viewW = Math.max(1, Math.min(host.width, window.innerWidth - host.left));
      const viewH = Math.max(1, Math.min(host.height, window.innerHeight - host.top));
      const savedPositions = G.settings.panelPositions || {};
      // Set the final widths and intrinsic heights before calculating the pair's
      // vertical center. The Altar's open milestone list changes its natural height.
      const dimensions = desktop ? heresyPairLayout(viewW, viewH) : { stacked: true };
      let layout = dimensions;
      if (desktop && !dimensions.stacked) {
        for (const [panel, name] of [[altar, 'heresies'], [marks, 'marks']]) {
          panel.root.style.setProperty('position', 'absolute', 'important');
          panel.root.style.setProperty('width', `${dimensions.panels[name].w}px`, 'important');
          panel.root.style.setProperty('height', 'auto', 'important');
          panel.root.style.setProperty('max-height', `${Math.max(1, viewH - dimensions.margin * 2)}px`, 'important');
          panel.root.style.setProperty('min-height', '0', 'important');
        }
        layout = heresyPairLayout(viewW, viewH, savedPositions, {
          heresies: altar.root.getBoundingClientRect().height,
          marks: marks.root.getBoundingClientRect().height,
        });
      }
      if (layout.resetSavedPositions) {
        if (G.settings.panelPositions) {
          delete G.settings.panelPositions.heresies; delete G.settings.panelPositions.marks;
          if (!Object.keys(G.settings.panelPositions).length) delete G.settings.panelPositions;
          saveSettings();
        }
        this.windowPositions.delete('heresies'); this.windowPositions.delete('marks');
      }
      this.panelsEl.classList.toggle('heresy-marks-stacked', layout.stacked);
      if (desktop && !layout.stacked) {
        for (const [name, panel] of [['heresies', altar], ['marks', marks]]) {
          const { x, y, w } = layout.panels[name];
          panel.root.style.setProperty('position', 'absolute', 'important');
          panel.root.style.setProperty('left', `${x}px`, 'important');
          panel.root.style.setProperty('top', `${y}px`, 'important');
          panel.root.style.setProperty('right', 'auto', 'important');
          panel.root.style.setProperty('bottom', 'auto', 'important');
          panel.root.style.setProperty('width', `${w}px`, 'important');
          panel.root.style.setProperty('height', `${layout.panels[name].h}px`, 'important');
          panel.root.style.setProperty('min-width', '0', 'important');
          panel.root.style.setProperty('min-height', '0', 'important');
          panel.root.style.setProperty('max-width', 'none', 'important');
          panel.root.style.setProperty('max-height', `${Math.max(1, viewH - layout.margin * 2)}px`, 'important');
          panel.root.style.setProperty('translate', 'none', 'important');
          panel.root.style.setProperty('scale', 'none', 'important');
          panel.root.style.setProperty('transform', 'none', 'important');
          if (panel.root.classList.contains('ui-layout-hidden')) panel.root.classList.remove('ui-layout-hidden');
        }
      } else {
        for (const panel of [altar, marks]) {
          panel.root.style.setProperty('position', 'relative', 'important');
          panel.root.style.setProperty('left', 'auto', 'important');
          panel.root.style.setProperty('top', 'auto', 'important');
          panel.root.style.setProperty('right', 'auto', 'important');
          panel.root.style.setProperty('bottom', 'auto', 'important');
          panel.root.style.setProperty('width', 'min(96vw, 1040px)', 'important');
          panel.root.style.setProperty('height', 'min(78vh, 760px)', 'important');
          panel.root.style.setProperty('max-height', 'min(78vh, 760px)', 'important');
          panel.root.style.setProperty('min-width', '0', 'important');
          panel.root.style.setProperty('min-height', '0', 'important');
          panel.root.style.setProperty('translate', 'none', 'important');
          panel.root.style.setProperty('scale', 'none', 'important');
          panel.root.style.setProperty('transform', 'none', 'important');
          if (panel.root.classList.contains('ui-layout-hidden')) panel.root.classList.remove('ui-layout-hidden');
        }
      }
      return;
    }
    if (loneEndgame && this.desktopPanels()) {
      const [name, panel] = this.panels.entries().next().value;
      const { w, h, pw, ph } = this.panelBounds(panel);
      const saved = G.settings.panelPositions?.[name];
      const moved = this.windowPositions.get(name);
      let x, y;
      if (moved?.moved) ({ x, y } = moved);
      else if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
        x = Math.max(0, Math.min(saved.x, 1) * Math.max(0, w - pw));
        y = Math.max(0, Math.min(saved.y, 1) * Math.max(0, h - ph));
      } else ({ x, y } = singleEndgamePanelPosition(w, h, pw, ph));
      panel.root.style.setProperty('position', 'absolute', 'important');
      panel.root.style.setProperty('left', `${x}px`, 'important');
      panel.root.style.setProperty('top', `${y}px`, 'important');
      panel.root.style.setProperty('right', 'auto', 'important');
      panel.root.style.setProperty('bottom', 'auto', 'important');
      return;
    }
    this.panelsEl.classList.toggle('vendor-trio', trio);
    this.panelsEl.classList.toggle('vendor-trio-uniform', trio);
    if (wasTrio && !trio) {
      for (const [, p] of this.panels) {
        p.root.style.width = p.opts.width || '';
        p.root.style.position = '';
        p.root.style.right = '';
        p.root.style.bottom = '';
        p.root.style.maxWidth = '';
        p.root.style.maxHeight = '';
        p.root.style.height = '';
        p.root.style.transform = '';
        p.root.style.transformOrigin = '';
      }
    }
    if (trio) {
      const viewportWidth = Math.max(1, Math.min(host.width, window.innerWidth - host.left));
      const viewportHeight = Math.max(1, Math.min(host.height, window.innerHeight - host.top));
      const side = 8, preferredGap = 10;
      const dimensions = [
        ['vendor', this.panels.get('vendor')?.root.classList.contains('alchemist-vendor-panel') ? 660 : 460],
        ['character', 580],
        ['inventory', 496],
      ].map(([name, width]) => ({ panel: this.panels.get(name), width }));
      const naturalWidth = dimensions.reduce((sum, d) => sum + d.width, 0);
      const availableWidth = Math.max(1, viewportWidth - side * 2);
      // Keep the original widths first, shrinking gaps before scaling the windows together.
      const gap = Math.min(preferredGap, Math.max(0, (availableWidth - naturalWidth) / 2));
      const scale = Math.min(1, availableWidth / (naturalWidth + gap * 2));
      const availableHeight = Math.max(1, viewportHeight - side * 2);
      const groupWidth = naturalWidth * scale + gap * 2;
      let x = Math.max(side, (viewportWidth - groupWidth) / 2);
      for (const { panel, width } of dimensions) {
        panel.root.style.setProperty('position', 'absolute', 'important');
        panel.root.style.setProperty('right', 'auto', 'important');
        panel.root.style.setProperty('bottom', 'auto', 'important');
        panel.root.style.setProperty('width', `${width}px`, 'important');
        panel.root.style.setProperty('max-width', 'none', 'important');
        // Preserve the original panel shape; scroll long contents inside the available height.
        panel.root.style.setProperty('height', 'auto', 'important');
        panel.root.style.setProperty('max-height', `${availableHeight / scale}px`, 'important');
        panel.root.style.transformOrigin = 'top left';
        panel.root.style.transform = `scale(${scale})`;
        panel.root.style.setProperty('left', `${x}px`, 'important');
        panel.root.style.setProperty('top', `${side}px`, 'important');
        x += width * scale + gap;
      }
      return;
    }
    this.panelsEl.classList.remove('vendor-trio-uniform');
    if (isPortrait || !this.desktopPanels()) {
      for (const [, p] of this.panels) {
        p.root.style.left = '';
        p.root.style.top = '';
        p.root.style.width = p.opts.width || '';
        p.root.style.position = '';
        p.root.style.right = '';
        p.root.style.bottom = '';
      }
      return;
    }
    const inventory = this.panels.get('inventory');
    const partner = [...this.panels].find(([name]) => ['vendor', 'stash', 'reliquary', 'character', 'jewelbox'].includes(name));
    const canPair = inventory && partner && host.width >= inventory.root.offsetWidth + partner[1].root.offsetWidth + 22;
    for (const [name, p] of this.panels) {
      const saved = this.windowPositions.get(name);
      if (saved?.moved && !(canPair && (name === 'inventory' || name === partner[0]))) {
        this.placePanel(name, saved.x, saved.y);
        continue;
      }
      const pw = p.root.offsetWidth, ph = p.root.offsetHeight;
      let x = Math.max(0, (host.width - pw) / 2);
      if (canPair) {
        const total = inventory.root.offsetWidth + partner[1].root.offsetWidth + 12;
        const start = (host.width - total) / 2;
        if (name === 'inventory') x = start + partner[1].root.offsetWidth + 12;
        else if (name === partner[0]) x = start;
      }
      p.root.style.left = `${Math.round(x)}px`;
      p.root.style.top = `${Math.max(0, Math.min(10, host.height - ph))}px`;
    }
  },
  startPanelMove(e, name) {
    if (!this.desktopPanels() || this.panelsEl?.classList.contains('heresy-marks-stacked') || e.button !== 0 || e.target.closest('button, input, select')) return;
    const p = this.panels.get(name);
    if (!p) return;
    e.preventDefault();
    this.focusPanel(name);
    const host = this.panelsEl.getBoundingClientRect();
    const r = p.root.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const startX = r.left - host.left, startY = r.top - host.top;
    const pointerId = e.pointerId;
    p.head.setPointerCapture(e.pointerId);
    p.root.classList.add('moving');
    let ended = false, moved = false;
    const move = (ev) => {
      if (ev.pointerId !== pointerId) return;
      if (ev.buttons !== undefined && (ev.buttons & 1) === 0) return end();
      const point = panelDragPosition(ev.clientX, ev.clientY, host, { x: dx, y: dy });
      if (!panelDragMovedFrom({ x: startX, y: startY }, point)) return;
      moved = true;
      this.placePanel(name, point.x, point.y);
    };
    const end = (ev) => {
      if (ended || (ev?.pointerId != null && ev.pointerId !== pointerId)) return;
      ended = true;
      p.root.classList.remove('moving');
      p.head.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      p.head.removeEventListener('lostpointercapture', end);
      window.removeEventListener('blur', end);
      if (moved) {
        this.savePairedPanelPosition(name);
      }
    };
    p.head.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    p.head.addEventListener('lostpointercapture', end);
    window.addEventListener('blur', end);
  },

  // ------------------------------------------------------------- messages
  onLog(listener) {
    if (typeof listener !== 'function') return () => {};
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  },
  log(html, color, meta = null) {
    for (const listener of this.logListeners) {
      try { listener(html, color, meta); } catch (error) { console.warn('Game log listener failed', error); }
    }
    if (tickerOn()) tickLine(html, color);
    this.logLine(html, color);
  },
  /** Add a fading log line without routing it back through the ticker. */
  logLine(html, color) {
    if (!this.logEl) return;
    const d = el('div', '', html);
    if (color) d.style.color = color;
    this.logEl.appendChild(d);
    while (this.logEl.children.length > 6) this.logEl.firstChild.remove();
    const sea = !!(G.world && G.world.seaRun), life = sea ? 8000 : 12400; // keep messages visible twice as long
    if (sea) { d.style.transition = 'opacity .6s'; setTimeout(() => { d.style.opacity = '0'; }, life - 600); }
    setTimeout(() => d.remove(), life);
  },
  // Structured events feed the PC chat without creating a duplicate transient log entry.
  event(event) {
    if (!event || typeof event.text !== 'string') return;
    const meta = { category: event.category || 'system.notification', ...(event.meta || {}) };
    for (const listener of this.logListeners) {
      try { listener(event.text, event.color || '', meta); } catch (error) { console.warn('Game event listener failed', error); }
    }
    if (tickerOn() && tickLine(event.text, event.color || '') === 'log') this.logLine(escapeHtml(event.text), event.color || '');
  },
  /** A centred banner; o.top puts it in the band under the boss bar, smaller (a fight's running banners). */
  centerMsg(title, sub = '', dur = 2.6, o = {}) {
    // All Iron Express center banners share the environment notification sound route.
    notificationSfx(null, o.soundVolume ?? 1);
    if (tickerOn()) {
      const result = tickHeadline(title, sub, o.kind);
      if (result === true) return;
      if (result === 'log') {
        this.logLine(`<b>${escapeHtml(title)}</b>${sub ? ` ${escapeHtml(sub)}` : ''}`);
        return;
      }
    }
    this.msgEl.innerHTML = `${escapeHtml(title)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}`;
    const lu = this.hud && this.hud.lu;
    this.msgEl.classList.toggle('top', !!o.top);
    this.msgEl.classList.toggle('below', !o.top && !!(lu && performance.now() < lu.end));
    this.msgEl.style.opacity = '1';
    clearTimeout(this.msgT);
    this.msgT = setTimeout(() => { this.msgEl.style.opacity = '0'; }, dur * 1000);
  },

  clearCenterMsg() { clearTimeout(this.msgT); this.msgEl.style.opacity = '0'; },
  clearLog() { this.logEl.innerHTML = ''; },

  /** Non-modal Infinite Endgame results: the player remains in control to collect loot. */
  showEndgameCompletion(data = {}) {
    this.hideEndgameCompletion();
    const awards = Array.isArray(data.awards) ? data.awards : [];
    const card = el('section', 'endgame-completion', `
      <button type="button" class="endgame-completion-close" aria-label="Close completion summary">×</button>
      <div class="endgame-completion-kicker">INFINITE ENDGAME &middot; ${escapeHtml(data.name || 'DUNGEON')} &middot; DEPTH ${Math.max(1, Number(data.depth) || 1)}</div>
      <h2>${data.expired ? 'TIME EXPIRED' : data.timed ? 'DUNGEON CLEARED' : 'OBJECTIVES COMPLETE'}</h2>
      <section class="endgame-summary-section"><h3>Dungeon Completion</h3><div class="endgame-completion-summary"></div></section>
      <section class="endgame-summary-section"><h3>Run Statistics</h3><div class="endgame-completion-stats"></div></section>
      <section class="endgame-summary-section"><h3>Completion Rewards</h3><div class="endgame-completion-rewards"></div></section>
      <section class="endgame-awards-section"><h3>Earned Awards</h3><div class="endgame-award-grid" aria-label="Earned performance awards"></div></section>
      <div class="endgame-completion-actions"><span class="endgame-completion-next-step"></span><div><button type="button" class="btn endgame-skip-reveal">Skip Reveals</button><button type="button" class="btn endgame-continue">Continue</button></div></div>`);
    card.addEventListener('pointerdown', (event) => event.stopPropagation());
    card.querySelector('.endgame-completion-close').addEventListener('click', () => this.hideEndgameCompletion());
    card.querySelector('.endgame-completion-summary').textContent =
      `${data.variant ? data.variant + ' \u00b7 ' : ''}Depth ${Math.max(1,Number(data.depth)||1)} \u00b7 ${data.timed ? 'Timed completion' : 'Expired / Unranked completion'}`;
    const fmtTime = (milliseconds) => {
      const seconds=Math.max(0,Math.floor((Number(milliseconds)||0)/1000));
      return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
    };
    card.querySelector('.endgame-completion-stats').textContent =
      `Time limit ${fmtTime(data.limitMs)} \u00b7 Completed ${fmtTime(data.elapsedMs)} \u00b7 Remaining ${fmtTime(data.remainingMs)} (${Math.floor((Number(data.remainingMs)||0)/Math.max(1,Number(data.limitMs)||1)*100)}%) \u00b7 `+
      `${data.forcesDefeated||0}/${data.forcesTotal||0} forces (${data.forcePct||0}% defeated; ${data.requiredForces||0}% required) \u00b7 `+
      `${data.bossDefeated||0}/${data.bossTotal||0} bosses \u00b7 ${data.deaths||0} player deaths`;
    const reward = data.timed ? data.rewardBonus || {} : {};
    const bonusChestItems = Math.max(0, Number(data.bonusChestItems ?? reward.bonusChestItems) || 0);
    const performanceRewardRank = Math.max(0, Math.min(10, Number(data.performanceRewardRank ?? reward.performanceRewardRank) || 0));
    const currentTierChance = Math.max(0, Math.min(1, Number(data.currentTierChance) || 0));
    const completionChestGold = Math.max(0, Number(data.completionChestGold) || 0);
    const rewardLine = card.querySelector('.endgame-completion-rewards');
    rewardLine.textContent = data.timed
      ? `+${data.keys || 0} completion key \u00b7 Depth ${data.nextDepth || data.depth + 1} unlocked \u00b7 +${completionChestGold ? completionChestGold : data.goldReward || 0} gold${completionChestGold ? ' in Completion Chest' : ''} \u00b7 +${data.xpReward || 0} XP \u00b7 Performance Rank ${performanceRewardRank}/10 \u00b7 ${bonusChestItems} Bonus Chest Item${bonusChestItems===1?'':'s'}`
      : `Time expired: no completion key, next-depth unlock, or timed performance rewards \u00b7 0 Bonus Chest Items.`;
    if (bonusChestItems > 0) {
      rewardLine.title = `Performance Rank ${performanceRewardRank}/10 earns ${bonusChestItems} guaranteed chest items. Equipment tiers are drawn without replacement, favoring higher eligible tiers; a current-tier item is possible but not guaranteed, and no tier appears twice. Any remaining item slots are guaranteed gems. The chest also holds ${completionChestGold} gold. Current-tier equipment chance: ${Math.round(currentTierChance*100)}%.`;
      rewardLine.setAttribute('aria-label', `${rewardLine.textContent}. ${rewardLine.title}`);
    }
    card.querySelector('.endgame-completion-next-step').textContent = bonusChestItems > 0
      ? 'Open your Completion Chest, then use the exit portal when ready.'
      : 'Use the exit portal when ready.';
    const grid = card.querySelector('.endgame-award-grid');
    if (!awards.length) grid.textContent = 'No performance awards earned.';
    for (const [index, award] of awards.entries()) {
      const presentation=awardPresentation(award.id);
      const node = el('figure', 'endgame-award-card reveal-pending', `<span class="endgame-award-secret-kicker">EXCEPTIONAL ACHIEVEMENT</span><img src="${escapeHtml(award.asset || '')}" alt="${escapeHtml(award.name || 'Award')}" loading="lazy" decoding="async"><figcaption>${escapeHtml(award.name || 'Award')}</figcaption>`);
      node.style.setProperty('--award-name-color',presentation.nameColor);
      node.dataset.awardId=award.id || '';
      node.title = award.id || award.name || 'Performance award';
      grid.append(node);
    }
    this.endgameCompletionEl = card;
    $('#hud')?.append(card);
    let revealSeen=false;
    const revealKey='velscour_endgame_awards_revealed_v1:' + String(data.runId || data.depth || 'unknown');
    try { revealSeen=sessionStorage.getItem(revealKey)==='1'; if(!revealSeen) sessionStorage.setItem(revealKey,'1'); } catch {}
    const reveal = revealAwardsSequence(grid,awards,{animate:!revealSeen && awards.length>0,onComplete:()=>{
      card.querySelector('.endgame-skip-reveal')?.setAttribute('hidden','');
    }});
    this.endgameCompletionReveal=reveal;
    const skip=card.querySelector('.endgame-skip-reveal');
    if(revealSeen||!awards.length) skip.setAttribute('hidden','');
    skip.addEventListener('click',(event)=>{event.stopPropagation();reveal.skip();skip.setAttribute('hidden','');});
    card.querySelector('.endgame-continue').addEventListener('click',()=>this.hideEndgameCompletion());
    card.addEventListener('click',(event)=>{
      if(event.target.closest('button')) return;
      if(!reveal.complete){reveal.skip();skip.setAttribute('hidden','');}
    });
  },
  hideEndgameCompletion() {
    this.endgameCompletionReveal?.close?.();
    this.endgameCompletionReveal = null;
    this.endgameCompletionEl?.remove();
    this.endgameCompletionEl = null;
  },

  // ------------------------------------------------------------- dialogs
  dialog({ title, html, buttons = [], closable = true, cls = '' }) {
    const wrap = el('div', 'screen');
    wrap.style.background = 'rgba(0,0,0,.6)';
    wrap.style.zIndex = 40;
    const box = el('div', 'dialog-box ' + cls, `${title ? `<h2>${title}</h2>` : ''}<div class="dlg-body">${html || ''}</div>`);
    const row = el('div', 'row');
    row.style.justifyContent = 'center';
    row.style.marginTop = '10px';
    const close = () => { if (wrap.parentNode) { wrap.remove(); this.modalCount = Math.max(0, this.modalCount - 1); } };
    for (const b of buttons) {
      const btn = el('button', 'btn ' + (b.cls || ''), b.label);
      btn.onclick = () => { sfx('ui'); if (b.keepOpen) { b.fn && b.fn(close); return; } close(); b.fn && b.fn(); };
      row.appendChild(btn);
    }
    box.appendChild(row);
    wrap.appendChild(box);
    if (closable) wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
    this.screensEl.appendChild(wrap);
    this.modalCount++;
    return { close, box, wrap };
  },
  confirm(title, text, yes, yesLabel = 'Yes', noLabel = 'Cancel') {
    return this.dialog({ title, html: `<p>${text}</p>`, buttons: [{ label: noLabel }, { label: yesLabel, cls: 'red', fn: yes }] });
  },

  // ------------------------------------------------------------- tooltip
  scheduleHideTip(ms = 130) {
    clearTimeout(this.tipHideT);
    this.tipHideT = setTimeout(() => { this.tipHideT = 0; this.hideTip(); }, ms);
  },
  showTip(content, x, y, isTouch = false, anchorEl = null, opts = {}) {
    let html = '', compareHtml = '', actions = null, interactive = !!opts.interactive;
    if (content && typeof content === 'object') {
      html = content.html || '';
      compareHtml = content.compareHtml || '';
      actions = content.actions || null;
      if (content.interactive) interactive = true;
    } else {
      html = content || '';
    }
    if (!html) {
      this.hideTip();
      return;
    }
    if (this.tipHideT) { clearTimeout(this.tipHideT); this.tipHideT = 0; }
    this.tipEl.innerHTML = html;
    this.isTouchTip = isTouch;
    this.isInteractiveTip = interactive;
    this.touchTipTarget = anchorEl;
    this.tipKey = opts.key || null;
    this.tipRefreshFn = opts.fn || null;
    this.tipIdentityFn = opts.identity || null;
    this.tipIdentity = this.tipIdentityFn ? this.tipIdentityFn() : null;
    this.tipEl.classList.toggle('touch-open', isTouch);
    this.tipEl.classList.toggle('interactive', interactive);
    this.tipEl.classList.remove('hidden');
    this.tipCompareHtml = compareHtml;
    this.updateCompareTip();
    if (actions && actions.length) {
      this.tipEl.querySelectorAll('[data-tt-act]').forEach((btn) => {
        const idx = +btn.dataset.ttAct;
        const act = actions[idx];
        if (act && act.fn) {
          btn.onclick = (e) => {
            e.stopPropagation();
            if (!act.keepOpen) this.hideTip();
            act.fn(e);
          };
        }
      });
    }
    if ((interactive || isTouch) && anchorEl) this.placeTipAtAnchor(anchorEl);
    else if (Number.isFinite(x) && Number.isFinite(y)) {
      this.pointerX = x;
      this.pointerY = y;
      this.hasPointerPosition = true;
      this.placeTip(x, y);
    } else if (this.hasPointerPosition) {
      this.placeTip(this.pointerX, this.pointerY);
    } else if (anchorEl) this.placeTipAtAnchor(anchorEl);
    else this.hideTip();
  },
  placeTipAtAnchor(anchorEl) {
    const t = this.tipEl;
    t.style.maxWidth = 'min(340px, calc(100vw - 16px))';
    t.style.maxHeight = 'calc(100vh - 24px)';
    t.style.overflowY = 'auto';
    const a = anchorEl.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    let nx, ny;
    if (a.right + 10 + r.width <= innerWidth - 8) {
      nx = a.right + 10;
      ny = a.top - 6;
    } else if (a.left - 10 - r.width >= 8) {
      nx = a.left - r.width - 10;
      ny = a.top - 6;
    } else {
      nx = (innerWidth - r.width) / 2;
      ny = a.bottom + 8 + r.height <= innerHeight - 8 ? a.bottom + 8 : a.top - r.height - 8;
    }
    nx = Math.max(8, Math.min(nx, innerWidth - r.width - 8));
    ny = Math.max(8, Math.min(ny, innerHeight - r.height - 8));
    t.style.left = Math.round(nx) + 'px';
    t.style.top = Math.round(ny) + 'px';
    this.placeCompareTip();
  },
  placeTip(x, y) {
    const t = this.tipEl;
    t.style.maxWidth = 'min(340px, calc(100vw - 16px))';
    t.style.maxHeight = 'calc(100vh - 24px)';
    t.style.overflowY = 'auto';
    const r = t.getBoundingClientRect();
    let nx = x + 18, ny = y + 12;
    if (nx + r.width > innerWidth - 8) nx = x - r.width - 14;
    if (ny + r.height > innerHeight - 8) ny = innerHeight - r.height - 8;
    nx = Math.max(8, Math.min(nx, innerWidth - r.width - 8));
    ny = Math.max(8, Math.min(ny, innerHeight - r.height - 8));
    t.style.left = Math.round(nx) + 'px';
    t.style.top = Math.round(ny) + 'px';
    this.placeCompareTip();
  },
  updateCompareTip() {
    const tip = this.compareTipEl;
    if (!tip) return;
    const show = !!this.shiftDown && !!this.tipCompareHtml && !this.isTouchTip && this.tipEl && !this.tipEl.classList.contains('hidden');
    tip.classList.toggle('hidden', !show);
    tip.setAttribute('aria-hidden', show ? 'false' : 'true');
    if (show) {
      tip.innerHTML = this.tipCompareHtml;
      this.placeCompareTip();
    } else {
      tip.innerHTML = '';
    }
  },
  placeCompareTip() {
    const tip = this.compareTipEl, main = this.tipEl;
    if (!tip || tip.classList.contains('hidden') || !main || main.classList.contains('hidden')) return;
    tip.style.maxWidth = 'min(340px, calc(100vw - 16px))';
    tip.style.maxHeight = 'calc(100vh - 24px)';
    tip.style.overflowY = 'auto';
    const mainRect = main.getBoundingClientRect();
    const rect = tip.getBoundingClientRect();
    const gap = 8;
    let x = mainRect.right + gap;
    let y = mainRect.top;
    if (x + rect.width > innerWidth - 8) {
      x = mainRect.left - rect.width - gap;
      if (x < 8) {
        x = Math.max(8, Math.min(mainRect.left, innerWidth - rect.width - 8));
        y = mainRect.bottom + gap + rect.height <= innerHeight - 8
          ? mainRect.bottom + gap
          : Math.max(8, mainRect.top - rect.height - gap);
      }
    }
    x = Math.max(8, Math.min(x, innerWidth - rect.width - 8));
    y = Math.max(8, Math.min(y, innerHeight - rect.height - 8));
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
  },
  hideTip() {
    if (this.tipHideT) { clearTimeout(this.tipHideT); this.tipHideT = 0; }
    this.tipEl.classList.add('hidden');
    this.tipCompareHtml = '';
    if (this.compareTipEl) {
      this.compareTipEl.innerHTML = '';
      this.compareTipEl.classList.add('hidden');
      this.compareTipEl.setAttribute('aria-hidden', 'true');
    }
    this.tipEl.classList.remove('touch-open', 'interactive');
    this.isTouchTip = false;
    this.isInteractiveTip = false;
    this.touchTipTarget = null;
    this.tipKey = null;
    this.tipRefreshFn = null;
    this.tipIdentity = null;
    this.tipIdentityFn = null;
  },
  /** Attach hover tooltip to an element (and tap on touch). html may be a function returning string or { html, actions }. */
  tip(elm, html, opts = {}) {
    const fn = typeof html === 'function' ? html : () => html;
    if (opts.key) elm.dataset.tipKey = opts.key;
    elm.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !drag.active && !this.isTouchTip) {
        if (this.tipHideT) { clearTimeout(this.tipHideT); this.tipHideT = 0; }
        this.showTip(fn(), e.clientX, e.clientY, false, elm, { ...opts, fn });
      }
    });
    elm.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.isTouchTip) {
        if (opts.interactive || this.isInteractiveTip) this.scheduleHideTip();
        else this.hideTip();
      }
    });
    elm.addEventListener('pointerup', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (!drag.active) {
        const content = fn();
        if (content) {
          if (this.isTouchTip && this.touchTipTarget === elm && !this.tipEl.classList.contains('hidden')) {
            this.hideTip();
            return;
          }
          this.showTip(content, e.clientX, e.clientY, true, elm, { ...opts, fn });
        }
      }
    });
  },
};

// ================================================================ drag & drop
const drag = { active: false, data: null, src: null, sx: 0, sy: 0, pid: -1, pending: null, lastOver: null };

/**
 * Make an element draggable.
 * opts: { data: () => any, icon: () => url|canvas, onClick(e), onDouble(e), onRight(e), onDropWorld(data, x, y) }
 */
export function draggable(elm, opts) {
  elm.style.touchAction = 'none';
  elm.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    drag.pending = { elm, opts, x: e.clientX, y: e.clientY, pid: e.pointerId, t: performance.now() };
  });
  elm.addEventListener('contextmenu', (e) => { e.preventDefault(); if (opts.onRight) opts.onRight(e); });
}

/** Register a drop target. handler(data) returns true if accepted. canDrop(data) highlights. */
export function droppable(elm, handler, canDrop) {
  elm._drop = handler;
  elm._canDrop = canDrop || (() => true);
}

function findDrop(x, y) {
  let n = document.elementFromPoint(x, y);
  while (n && !n._drop) n = n.parentElement;
  return n;
}

let lastClick = { key: null, t: 0 };
function initDnD() {
  document.addEventListener('pointermove', (e) => {
    const p = drag.pending;
    if (p && !drag.active && e.pointerId === p.pid && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7) {
      drag.active = true;
      drag.data = p.opts.data ? p.opts.data() : null;
      drag.opts = p.opts;
      if (!drag.data) { drag.active = false; drag.pending = null; return; }
      const g = UI.ghost;
      g.innerHTML = '';
      const icon = p.opts.icon ? p.opts.icon() : null;
      if (icon) {
        if (typeof icon === 'string') { const im = new Image(); im.src = icon; im.style.width = '100%'; g.appendChild(im); } else { g.appendChild(icon); }
      }
      g.classList.remove('hidden');
      UI.hideTip();
    }
    if (drag.active) {
      UI.ghost.style.left = e.clientX + 'px';
      UI.ghost.style.top = e.clientY + 'px';
      const over = findDrop(e.clientX, e.clientY);
      if (drag.lastOver && drag.lastOver !== over) drag.lastOver.classList.remove('drop-target');
      if (over && over._canDrop(drag.data)) over.classList.add('drop-target');
      drag.lastOver = over;
    }
  });
  const end = (e) => {
    const p = drag.pending;
    if (drag.active) {
      UI.ghost.classList.add('hidden');
      if (drag.lastOver) drag.lastOver.classList.remove('drop-target');
      const over = findDrop(e.clientX, e.clientY);
      let ok = false;
      if (over && over._canDrop(drag.data)) ok = over._drop(drag.data) !== false;
      else if (!over && drag.opts.onDropWorld && e.target && e.target.id === 'game') ok = drag.opts.onDropWorld(drag.data, e.clientX, e.clientY);
      if (ok) sfx('ui');
      drag.active = false; drag.data = null; drag.lastOver = null;
    } else if (p && e.pointerId === p.pid) {
      const now = performance.now();
      // compare a stable key: clicks often re-render the panel, replacing the element
      const key = p.opts.key !== undefined ? p.opts.key : p.elm;
      if (lastClick.key === key && now - lastClick.t < 350 && p.opts.onDouble) { lastClick = { key: null, t: 0 }; p.opts.onDouble(e); }
      else { lastClick = { key, t: now }; p.opts.onClick && p.opts.onClick(e); }
    }
    drag.pending = null;
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', () => { drag.pending = null; drag.active = false; UI.ghost.classList.add('hidden'); });
}

export { el, escapeHtml };
