import { BTN_ALL_SEL, CFG, COPY_RE, MARK, loadSafeFloatingTrigger, loadUiTheme } from './config.js';
import { callHook } from './adapters.js';
import { HOOKS, SITE, T, T0 } from './runtime.js';
import { getActiveScope, h, isVisibleEl, roleOf, svgEl } from './dom.js';
import { buildFloatingPillStylesCss, createIcon, resolveEffectiveTheme } from './ui-theme.js';
import { readTurns } from './capture.js';
import { exportPdf } from './main.js';

export function hasHeavyNonButtonText(el) {
  let len = 0;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      for (let p = node.parentElement; p && p !== el; p = p.parentElement) {
        if (p.matches(BTN_ALL_SEL)) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let cur;
  while ((cur = walker.nextNode())) {
    const t = (cur.nodeValue || '').trim();
    if (t) {
      len += t.length;
      if (len > 60) return true;
    }
  }
  return false;
}

export function isProtectedContainer(el) {
  if (!(el instanceof Element)) return true;
  if (el.matches('[data-ai-role]') || el.querySelector('[data-ai-role]')) return true;
  if (SITE.unitSel && (el.matches(SITE.unitSel) || el.querySelector(SITE.unitSel))) return true;
  if (SITE.guardSel && (el.matches(SITE.guardSel) || el.querySelector(SITE.guardSel))) return true;
  return false;
}

export function locateRemovableRow(anchor) {
  let child = anchor;
  const minBtns = SITE.minRowButtons || 2;
  const turnBoundary = SITE.turnSel ? anchor.closest(SITE.turnSel) : null;
  const unitBoundary = SITE.unitSel ? anchor.closest(SITE.unitSel) : null;
  const roleBoundary = anchor.closest('[data-ai-role]');
  while (child.parentElement && child.parentElement.querySelectorAll(BTN_ALL_SEL).length < minBtns) {
    const p = child.parentElement;
    if (p === turnBoundary || p === unitBoundary || p === roleBoundary) break;
    child = p;
  }
  const row = child.parentElement;
  if (!row || row === document.body) return null;
  if (row.querySelectorAll(BTN_ALL_SEL).length < minBtns) return null;
  if (isProtectedContainer(row)) return null;
  if (hasHeavyNonButtonText(row)) return null;
  return { row, child };
}

export function hasInlineContentBoundary(el) {
  if (!(el instanceof Element)) return true;
  if (el.matches('[data-ai-role]') || el.querySelector('[data-ai-role]')) return true;
  if (SITE.unitSel && (el.matches(SITE.unitSel) || el.querySelector(SITE.unitSel))) return true;
  if (SITE.guardSel && (el.matches(SITE.guardSel) || el.querySelector(SITE.guardSel))) return true;
  return false;
}

export function diagnoseActionBar(anchor) {
  let child = anchor;
  const minBtns = SITE.minRowButtons || 2;
  const turnBoundary = SITE.turnSel ? anchor.closest(SITE.turnSel) : null;
  const unitBoundary = SITE.unitSel ? anchor.closest(SITE.unitSel) : null;
  const roleBoundary = anchor.closest('[data-ai-role]');
  while (child.parentElement && child.parentElement.querySelectorAll(BTN_ALL_SEL).length < minBtns) {
    const p = child.parentElement;
    if (p === turnBoundary || p === unitBoundary || p === roleBoundary || p === document.body) break;
    if (hasInlineContentBoundary(p)) break;
    child = p;
  }
  const row = child.parentElement;
  if (row && row !== document.body) {
    if (row.querySelectorAll(BTN_ALL_SEL).length < minBtns) {
      // fall through to explicit action bar check
    } else if (hasInlineContentBoundary(row)) {
      // fall through to explicit action bar check
    } else if (!callHook(HOOKS, 'isExplicitActionBar', false, row) && hasHeavyNonButtonText(row)) {
      return { loc: null, reason: 'heavyText' };
    } else {
      return { loc: { row, child, reason: 'ok' }, reason: 'ok' };
    }
  }
  const explicitBar = anchor.closest('.turn-action-controls, [class*="turn-action"], [class*="actionRow"]');
  if (explicitBar && anchor.parentElement && anchor.parentElement !== document.body) {
    if (hasHeavyNonButtonText(anchor.parentElement)) return { loc: null, reason: 'fallback:heavyText' };
    return { loc: { row: anchor.parentElement, child: anchor, reason: 'ok:fallback' }, reason: 'ok:fallback' };
  }
  if (!row || row === document.body) return { loc: null, reason: 'noRow' };
  if (row.querySelectorAll(BTN_ALL_SEL).length < minBtns) return { loc: null, reason: 'tooFewButtons' };
  return { loc: null, reason: 'contentBoundary' };
}

export function locateActionBar(anchor) {
  return diagnoseActionBar(anchor).loc;
}

export function isUserButton(copy) {
  if (!SITE.skipUserButton) return false;
  if (typeof HOOKS.isUserCopyButton === 'function') return !!callHook(HOOKS, 'isUserCopyButton', false, copy);
  if (SITE.userSel && copy.closest(SITE.userSel)) return true;
  const unit = SITE.unitSel ? copy.closest(SITE.unitSel) : null;
  return !!(unit && roleOf(unit) === 'user');
}

export function copyButtons(scope) {
  const raw = typeof HOOKS.findCopyButtons === 'function'
    ? callHook(HOOKS, 'findCopyButtons', [], scope)
    : [...scope.querySelectorAll('button[aria-label]')].filter((b) => COPY_RE.test(b.getAttribute('aria-label') || ''));
  return (Array.isArray(raw) ? raw : []).filter((b) => !b.hasAttribute(MARK) && !b.closest('[' + MARK + ']'));
}

export function makeIcon(refSvg, fallbackSize = '18') {
  const size = fallbackSize || '18';
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    width: (refSvg && refSvg.getAttribute('width')) || size,
    height: (refSvg && refSvg.getAttribute('height')) || size,
  });
  if (refSvg && refSvg.getAttribute('class')) {
    svg.setAttribute('class', refSvg.getAttribute('class'));
  }
  svg.append(
    svgEl('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }),
    svgEl('polyline', { points: '14 2 14 8 20 8' }),
    svgEl('path', { d: 'M12 12v6' }),
    svgEl('path', { d: 'm9 15 3 3 3-3' })
  );
  return svg;
}

export function onInlineClick(e) {
  e.preventDefault();
  e.stopPropagation();
  exportPdf(e.currentTarget);
}

export function onFabClick(e) {
  e.preventDefault();
  e.stopPropagation();
  exportPdf(null);
}

export function makeButton(templateChild) {
  try {
    let iconSize = '18';
    const liveBtn = templateChild.matches(BTN_ALL_SEL) ? templateChild : templateChild.querySelector(BTN_ALL_SEL);
    const liveIcon = liveBtn && (liveBtn.querySelector('svg') || liveBtn.querySelector('mat-icon, i, img, [class*="icon"], span'));
    if (liveIcon && typeof liveIcon.getBoundingClientRect === 'function') {
      const r = liveIcon.getBoundingClientRect();
      const dim = Math.round(Math.max(r.width || 0, r.height || 0));
      if (dim >= 12 && dim <= 22) iconSize = String(dim);
      else if (liveBtn && /^(xs|sm)$/i.test(liveBtn.getAttribute('data-size') || '')) iconSize = '16';
    } else if (liveBtn && /^(xs|sm)$/i.test(liveBtn.getAttribute('data-size') || '')) {
      iconSize = '16';
    }

    const node = templateChild.cloneNode(true);
    const btn = node.matches(BTN_ALL_SEL) ? node : node.querySelector(BTN_ALL_SEL);
    if (!btn) throw new Error('no button in template');
    [
      'data-testid',
      'data-test-id',
      'id',
      'aria-describedby',
      'aria-controls',
      'aria-expanded',
      'aria-haspopup',
      'data-state',
      'data-action',
      'data-tip',
      'data-tooltip',
      'mattooltip',
      'disabled',
    ].forEach((a) => {
      node.removeAttribute(a);
      btn.removeAttribute(a);
    });
    node.querySelectorAll('[data-testid],[data-test-id],[id],[data-action],[data-tip]').forEach((n) => {
      n.removeAttribute('data-testid');
      n.removeAttribute('data-test-id');
      n.removeAttribute('id');
      n.removeAttribute('data-action');
      n.removeAttribute('data-tip');
    });
    btn.setAttribute('aria-label', T.label);
    btn.setAttribute('title', T.label);
    if (btn.tagName === 'BUTTON') btn.setAttribute('type', 'button');
    const oldIcons = [...btn.querySelectorAll('svg, mat-icon')];
    if (oldIcons.length === 1) {
      oldIcons[0].replaceWith(makeIcon(oldIcons[0].tagName.toLowerCase() === 'svg' ? oldIcons[0] : null, iconSize));
    } else {
      btn.textContent = '';
      btn.appendChild(makeIcon(null, iconSize));
    }
    node.setAttribute(MARK, '1');
    btn.addEventListener('click', onInlineClick, true);
    return node;
  } catch (_) {
    const btn = h('button',
      'display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;' +
      'border:0;background:transparent;border-radius:8px;cursor:pointer;color:inherit');
    btn.type = 'button';
    btn.setAttribute(MARK, '1');
    btn.title = T.label;
    btn.appendChild(makeIcon(null));
    btn.addEventListener('click', onInlineClick, true);
    return btn;
  }
}

export function injectButtons() {
  const scope = getActiveScope();
  copyButtons(scope).forEach((copy) => {
    try {
      if (copy.nextElementSibling && copy.nextElementSibling.hasAttribute(MARK)) return;
      if (!isVisibleEl(copy)) return;
      const isCodeCopy = typeof HOOKS.isCodeCopyButton === 'function'
        ? !!callHook(HOOKS, 'isCodeCopyButton', false, copy)
        : !!copy.closest('pre, code');
      if (isCodeCopy) return;
      if (isUserButton(copy)) return;
      const loc = locateActionBar(copy);
      if (!loc || loc.row.querySelector('[' + MARK + ']')) return;
      if (copy.parentElement && copy.parentElement.querySelector('[' + MARK + ']')) return;
      loc.child.after(makeButton(loc.child));
    } catch (err) {
      console.error('[AI PDF] inject item', err);
    }
  });
}

export function ensureFab() {
  let fab = document.getElementById('ai-pdf-fab');
  const scope = getActiveScope();
  const hasInline = [...scope.querySelectorAll('[' + MARK + ']:not(#ai-pdf-fab)')].some(isVisibleEl);
  const inChat = readTurns().turns.length > 0;
  if (!CFG.FLOATING_FALLBACK || hasInline || !inChat || Date.now() - T0 < 2500) {
    if (fab) fab.remove();
    return;
  }
  if (fab) return;
  const theme = resolveEffectiveTheme(loadUiTheme(), document);
  const isDark = theme === 'dark';
  fab = h('button',
    'position:fixed;right:20px;bottom:110px;z-index:2147483000;width:40px;height:40px;border-radius:12px;' +
    `border:1px solid ${isDark ? 'rgba(255,255,255,0.16)' : '#cfd5e1'};` +
    `background:${isDark ? '#1e2027' : '#ffffff'};color:${isDark ? '#f3f4f6' : '#111318'};` +
    'display:flex;align-items:center;justify-content:center;cursor:pointer;' +
    `box-shadow:${isDark ? '0 10px 28px rgba(0,0,0,0.48)' : '0 8px 22px rgba(15,18,25,0.14)'};` +
    'transition:transform .15s,box-shadow .15s');
  fab.id = 'ai-pdf-fab';
  fab.type = 'button';
  fab.title = `${T.label} (Alt+Shift+E)`;
  fab.setAttribute(MARK, '1');
  fab.appendChild(createIcon('brand', 18, document));
  fab.onmouseenter = () => { fab.style.transform = 'translateY(-1px)'; };
  fab.onmouseleave = () => { fab.style.transform = ''; };
  fab.addEventListener('click', onFabClick, true);
  document.body.appendChild(fab);
}

const SAFE_PILL_HOST_ID = 'chatvault-safe-pill-host';
let safePillHost = null;
let safePillBtn = null;

export function updateSafeFloatingTriggerTheme() {
  if (!safePillHost) return;
  const theme = resolveEffectiveTheme(loadUiTheme(), document);
  safePillHost.setAttribute('data-cv-theme', theme);
  if (safePillBtn) safePillBtn.setAttribute('data-cv-theme', theme);
}

export function syncSafeFloatingTrigger(onTrigger) {
  const existing = document.getElementById(SAFE_PILL_HOST_ID);
  if (!loadSafeFloatingTrigger()) {
    if (existing) existing.remove();
    if (safePillHost) {
      safePillHost.remove();
      safePillHost = null;
      safePillBtn = null;
    }
    return;
  }
  if (existing && safePillHost === existing) {
    updateSafeFloatingTriggerTheme();
    return;
  }
  if (existing) existing.remove();

  const host = document.createElement('div');
  host.id = SAFE_PILL_HOST_ID;
  host.style.cssText =
    'position:fixed;right:20px;bottom:24px;z-index:2147483000;margin:0;padding:0;border:0;background:transparent';
  let mount = host;
  try {
    mount = host.attachShadow({ mode: 'closed' });
    const st = document.createElement('style');
    st.textContent = buildFloatingPillStylesCss();
    mount.appendChild(st);
  } catch (_) {
    mount = host;
  }

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'cv-pill';
  pill.setAttribute('data-cv-safe-pill', '1');
  pill.title = 'ChatVault (Alt+Shift+E)';
  pill.setAttribute('aria-label', 'ChatVault');
  pill.appendChild(createIcon('brand', 16, document));
  const lbl = document.createElement('span');
  lbl.className = 'cv-pill-label';
  lbl.textContent = 'ChatVault';
  pill.appendChild(lbl);
  pill.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (typeof onTrigger === 'function') onTrigger();
  });

  safePillHost = host;
  safePillBtn = pill;
  updateSafeFloatingTriggerTheme();
  mount.appendChild(pill);
  (document.documentElement || document.body).appendChild(host);
}
