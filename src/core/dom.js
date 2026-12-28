import { canvasToDataUrl, loadUiTheme } from './config.js';
import { callHook } from './adapters.js';
import { HOOKS, SITE } from './runtime.js';
import { buildToastStylesCss, createIcon, resolveEffectiveTheme } from './ui-theme.js';

export function h(tag, css, text) {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (text != null) e.textContent = text;
  return e;
}

export function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

export function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeTitle(s) {
  return (s || SITE.name).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || SITE.name;
}

function toastPalette(theme) {
  return theme === 'dark'
    ? { bg: '#1e2027', fg: '#f3f4f6', ok: '#6ee7b7', border: 'rgba(255,255,255,0.16)', btnBg: '#242730', shadow: '0 12px 32px rgba(0,0,0,0.52)' }
    : { bg: '#ffffff', fg: '#111318', ok: '#047857', border: '#cfd5e1', btnBg: '#f6f7f9', shadow: '0 8px 24px rgba(15,18,25,0.12)' };
}

export function toast(msg, autoHideMs) {
  const theme = resolveEffectiveTheme(loadUiTheme(), document);
  const pal = toastPalette(theme);
  const isOk = typeof msg === 'string' && msg.trim().startsWith('✓');
  const d = h('div',
    `position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;` +
    `background:${pal.bg};color:${pal.fg};border:1px solid ${pal.border};padding:9px 14px;` +
    `border-radius:11px;font-size:13px;font-weight:500;box-shadow:${pal.shadow};` +
    `display:inline-flex;align-items:center;gap:8px;max-width:min(520px,90vw);` +
    `font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`);
  const ico = createIcon(isOk ? 'ok' : 'export', 15, document);
  if (isOk) ico.style.color = pal.ok;
  const label = h('span', '', msg);
  d.append(ico, label);
  document.body.appendChild(d);
  if (autoHideMs) {
    setTimeout(() => d.remove(), autoHideMs);
  }
  return d;
}

export function safeToast(msg, autoHideMs = 2600) {
  const theme = resolveEffectiveTheme(loadUiTheme(), document);
  const isOk = typeof msg === 'string' && msg.trim().startsWith('✓');
  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;' +
    'margin:0;padding:0;border:0;background:transparent;pointer-events:none';
  let mount = host;
  try {
    mount = host.attachShadow({ mode: 'closed' });
    const st = document.createElement('style');
    st.textContent = buildToastStylesCss();
    mount.appendChild(st);
  } catch (_) {
    mount = host;
  }
  const box = h('div', '', '');
  box.className = 'cv-toast';
  box.setAttribute('data-cv-theme', theme);
  const ico = createIcon(isOk ? 'ok' : 'export', 15, document);
  if (isOk) ico.classList.add('cv-toast-ok');
  const label = h('span', '', msg);
  box.append(ico, label);
  mount.appendChild(box);
  (document.documentElement || document.body).appendChild(host);
  if (autoHideMs) {
    setTimeout(() => host.remove(), autoHideMs);
  }
  return host;
}

export function createScanToast(msg, cancelLabel, onCancel) {
  const theme = resolveEffectiveTheme(loadUiTheme(), document);
  const pal = toastPalette(theme);
  const d = h('div',
    `position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;` +
    `background:${pal.bg};color:${pal.fg};border:1px solid ${pal.border};padding:8px 12px 8px 14px;` +
    `border-radius:11px;font-size:13px;font-weight:500;box-shadow:${pal.shadow};` +
    `display:inline-flex;align-items:center;gap:10px;` +
    `font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`);
  const ico = createIcon('scan', 15, document);
  const textEl = h('span', '', msg);
  const cancelBtn = h('button',
    `padding:3px 10px;border-radius:7px;border:1px solid ${pal.border};` +
    `background:${pal.btnBg};color:${pal.fg};font-size:12px;font-weight:500;cursor:pointer`,
    cancelLabel);
  cancelBtn.type = 'button';
  cancelBtn.onclick = () => {
    cancelBtn.disabled = true;
    cancelBtn.style.opacity = '.5';
    if (typeof onCancel === 'function') onCancel();
  };
  d.append(ico, textEl, cancelBtn);
  document.body.appendChild(d);
  return { el: d, textEl, remove: () => d.remove() };
}

export async function copyTextToClipboard(text, targetDoc = document, targetNav = navigator, fallbackContainer = null) {
  try {
    await targetNav.clipboard.writeText(text);
    return true;
  } catch (_) {
    const hostContainer = fallbackContainer || (targetDoc && targetDoc.body);
    if (!hostContainer) return false;
    const docRef = targetDoc || document;
    const ta = docRef.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    hostContainer.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = docRef.execCommand('copy'); } catch (_) {}
    ta.remove();
    return ok;
  }
}

export function downloadTextFile(filename, content, targetDoc = document) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const docRef = targetDoc || document;
  const a = docRef.createElement('a');
  a.href = url;
  a.download = filename;
  if (targetDoc && targetDoc.body) targetDoc.body.appendChild(a);
  a.click();
  if (a.parentNode) a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function isVisibleEl(el) {
  if (!(el instanceof Element) || !el.isConnected) return false;
  if (el.closest('[hidden], [aria-hidden="true"]')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const ref = cs.display === 'contents' ? el.firstElementChild || el.parentElement : el;
  if (!(ref instanceof Element)) return false;
  const rect = ref.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) return true;
  // 外层没有布局尺寸时，允许站点检查正文。显式隐藏的元素已在上方排除。
  return callHook(HOOKS, 'hasVisibleContent', false, el, isVisibleEl);
}

export function getActiveScope() {
  const isValidContainer = (el) => {
    if (!isVisibleEl(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 300 && r.height >= 200;
  };

  try {
    const transcripts = [...document.querySelectorAll(SITE.transcriptSel)].filter(isValidContainer);
    if (transcripts.length) {
      transcripts.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return (rb.width * rb.height) - (ra.width * ra.height);
      });
      return transcripts[0];
    }
  } catch (_) {}

  const mains = [...document.querySelectorAll('main')].filter(isValidContainer);
  if (mains.length) return mains[mains.length - 1];
  return document;
}

export function outermost(list) {
  list = [...new Set(list)];
  return list.filter((e) => !list.some((o) => o !== e && o.contains(e)));
}

export function unitKeyOf(el) {
  return (
    el.getAttribute('data-content-search-unit-key') ||
    el.getAttribute('data-chatgpt-search-unit-key') ||
    el.getAttribute('data-virtual-list-item-key') ||
    el.getAttribute('data-message-id') ||
    el.getAttribute('data-dil-message-id') ||
    el.getAttribute('data-id') ||
    el.id ||
    ''
  );
}

export function roleOf(el) {
  const m = unitKeyOf(el).match(/:(user|assistant|system|tool)$/i);
  if (m) return m[1].toLowerCase();
  const holder = el.matches('[data-conversation-role],[data-message-author-role]')
    ? el
    : el.querySelector('[data-conversation-role],[data-message-author-role]');
  if (holder) {
    const v = (holder.getAttribute('data-conversation-role') || holder.getAttribute('data-message-author-role') || '').toLowerCase();
    if (v) return v === 'model' ? 'assistant' : v;
  }
  if (SITE.userSel && (el.matches(SITE.userSel) || el.querySelector(SITE.userSel))) return 'user';
  if (SITE.asstSel && (el.matches(SITE.asstSel) || el.querySelector(SITE.asstSel))) return 'assistant';
  const inferred = callHook(HOOKS, 'inferRole', null, el);
  if (inferred) return inferred;
  return 'other';
}

export function cloneRichNode(el, turnId) {
  const clone = el.cloneNode(true);

  try {
    const origUnits = el.querySelectorAll(SITE.unitSel);
    const cloneUnits = clone.querySelectorAll(SITE.unitSel);
    origUnits.forEach((u, idx) => {
      if (cloneUnits[idx] && !isVisibleEl(u)) {
        cloneUnits[idx].setAttribute('data-ai-hidden', '1');
      }
    });
  } catch (_) {}

  const origCanvases = el.querySelectorAll('canvas');
  const cloneCanvases = clone.querySelectorAll('canvas');
  origCanvases.forEach((c, idx) => {
    try {
      const img = document.createElement('img');
      img.src = canvasToDataUrl(c);
      img.style.maxWidth = '100%';
      if (cloneCanvases[idx]) cloneCanvases[idx].replaceWith(img);
    } catch (_) {}
  });

  if (!SITE.skipShadow) {
    const walkShadow = (src, dst) => {
      if (src.shadowRoot) {
        const wrap = document.createElement('div');
        [...src.shadowRoot.childNodes].forEach((n) => wrap.appendChild(n.cloneNode(true)));
        dst.appendChild(wrap);
      }
      const sChildren = src.children;
      const dChildren = dst.children;
      for (let i = 0; i < sChildren.length && i < dChildren.length; i++) {
        walkShadow(sChildren[i], dChildren[i]);
      }
    };
    try { walkShadow(el, clone); } catch (_) {}
  }

  callHook(HOOKS, 'prepareClone', undefined, el, clone, turnId);
  return clone;
}

export function normalizeCloneUrls(root) {
  root.querySelectorAll('img[src]').forEach((img) => {
    const rawSrc = img.getAttribute('src') || '';
    if (rawSrc && !/^(?:data:|blob:|https?:)/i.test(rawSrc)) {
      try { img.setAttribute('src', new URL(rawSrc, location.href).href); } catch (_) {}
    }
  });
  root.querySelectorAll('a[href]').forEach((a) => {
    const rawHref = a.getAttribute('href') || '';
    if (rawHref && !/^(?:#|javascript:|mailto:|tel:|https?:)/i.test(rawHref)) {
      try { a.setAttribute('href', new URL(rawHref, location.href).href); } catch (_) {}
    }
  });
}
