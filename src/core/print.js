import {
  CFG,
  ROLE_PREFIX_RE,
  ROOT_ID,
  getPrintProfile,
  isValidDensity,
  isValidExportPreset,
  isValidReasoningMode,
  loadExportPreset,
  loadPrintDensity,
  loadReasoningMode,
  loadUiTheme,
  saveExportPreset,
  savePrintDensity,
  saveReasoningMode,
} from './config.js';
import { safeExtractTitle } from './adapters.js';
import { openInObsidianWithGuard, parseTagInput, saveNoteToLocalVault } from './knowledge-export.js';
import { HOOKS, SITE, SITE_KEY, T } from './runtime.js';
import { copyTextToClipboard, downloadTextFile, escapeHtml, h, normalizeCloneUrls, outermost, roleOf, safeTitle } from './dom.js';
import { buildThemeTokensCss, createIcon, resolveEffectiveTheme } from './ui-theme.js';
import { unitsOf } from './capture.js';
import {
  applyReasoningToPrintClone,
  assembleDetachedMarkdown,
  buildContextPacketFromItems,
  cleanClone,
  collectExportMetadata,
  domToMarkdown,
  markThinkingNodes,
  resolveExportFilename,
  syncThinkingDetailsState,
} from './clean-markdown.js';

export function resolveExportTitle() {
  return safeExtractTitle(HOOKS, document, SITE.name) || document.title || SITE.name;
}

export function splitCssSelectors(selectorList) {
  const parts = [];
  let cur = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = '';
  for (let i = 0; i < selectorList.length; i++) {
    const ch = selectorList[i];
    if (quote) {
      cur += ch;
      if (ch === quote && selectorList[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']' && bracketDepth > 0) bracketDepth--;
    else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

export function buildScopedPluginCss() {
  return (SITE.extraPrintCss || '')
    .split('}')
    .map((block) => {
      const parts = block.split('{');
      if (parts.length < 2) return '';
      const selectors = splitCssSelectors(parts[0])
        .map((s) => `#${ROOT_ID}[data-ai-site="${SITE_KEY}"] ${s}`)
        .join(', ');
      return `${selectors} { ${parts.slice(1).join('{')} }`;
    })
    .join('\n');
}

export function buildPrintContentCss(densityKey = loadPrintDensity()) {
  const p = getPrintProfile(densityKey);
  const scopedPluginCss = buildScopedPluginCss();
  return `
  #${ROOT_ID}{
    position:relative!important;left:auto!important;top:auto!important;
    width:100%!important;max-width:100%!important;display:block!important;
    visibility:visible!important;opacity:1!important;background:#fff!important;color:#0d0d0d!important;
    --thread-content-max-width:100%;--thread-content-margin:0px;box-sizing:border-box!important;
    font-size:${p.fontPx}px!important;line-height:${p.lineHeight}!important;
  }
  #${ROOT_ID} *{content-visibility:visible!important;box-sizing:border-box}
  #${ROOT_ID},#${ROOT_ID} *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  #${ROOT_ID} [data-d-table-viewport]{overflow:visible!important;max-height:none!important;height:auto!important}
  #${ROOT_ID} p, #${ROOT_ID} li, #${ROOT_ID} blockquote{
    font-size:${p.fontPx}px!important;line-height:${p.bodyLineHeight}!important;
  }
  #${ROOT_ID} p{margin:${p.pMargin}!important}
  #${ROOT_ID} td p, #${ROOT_ID} th p{margin:0.15em 0!important}
  #${ROOT_ID} h1, #${ROOT_ID} h2, #${ROOT_ID} h3{margin:${p.headingMargin}!important}
  #${ROOT_ID} ul, #${ROOT_ID} ol{margin:${p.listMargin}!important}
  #${ROOT_ID} li{margin:${p.liMargin}!important}
  #${ROOT_ID} h1{font-size:${Math.round(p.fontPx * p.h1Ratio)}px!important;line-height:1.35!important}
  #${ROOT_ID} h2{font-size:${Math.round(p.fontPx * p.h2Ratio)}px!important;line-height:1.38!important}
  #${ROOT_ID} h3{font-size:${Math.round(p.fontPx * p.h3Ratio)}px!important;line-height:1.4!important}
  #${ROOT_ID} a{
    color:#1d4ed8!important;text-decoration:underline!important;
    word-break:break-all!important;overflow-wrap:anywhere!important;
  }
  #${ROOT_ID} pre,#${ROOT_ID} pre *,#${ROOT_ID} code{
    font-size:${p.codePx}px!important;
    white-space:pre-wrap!important;word-break:break-word!important;overflow-wrap:anywhere!important;
    max-width:100%!important;
  }
  #${ROOT_ID} [class*="overflow-y-auto"],#${ROOT_ID} [class*="overflow-auto"],#${ROOT_ID} [class*="overflow-x-auto"]{
    overflow:visible!important;max-height:none!important;max-width:100%!important;
  }
  #${ROOT_ID} [class*="sticky"]{position:static!important}
  #${ROOT_ID} img{max-width:100%!important;height:auto!important;break-inside:avoid;page-break-inside:avoid}
  #${ROOT_ID} .katex-display,#${ROOT_ID} tr,#${ROOT_ID} figure{break-inside:avoid;page-break-inside:avoid}
  #${ROOT_ID} table{
    width:100%!important;max-width:100%!important;table-layout:auto!important;
    font-size:${p.tablePx}px!important;border-collapse:collapse!important;
  }
  #${ROOT_ID} th, #${ROOT_ID} td{
    word-break:break-word!important;overflow-wrap:anywhere!important;padding:${p.cellPad}!important;
  }
  #${ROOT_ID} th{background:#f8fafc!important;font-weight:600!important;text-align:left!important}
  #${ROOT_ID} blockquote{
    border-left:3px solid #cbd5e1!important;padding:2px 0 2px 12px!important;color:#334155!important;margin:0.5em 0!important;
  }
  #${ROOT_ID} > *, #${ROOT_ID} > .ai-export-msg > *{
    position:relative!important;transform:none!important;min-height:0!important;height:auto!important;max-height:none!important;
    break-after:auto!important;page-break-after:auto!important;
  }
  #${ROOT_ID} > :last-child,
  #${ROOT_ID} > :last-child > :last-child,
  #${ROOT_ID} > :last-child > :last-child > :last-child{
    margin-bottom:0!important;min-height:0!important;break-after:auto!important;page-break-after:auto!important;
  }
  ${scopedPluginCss}`;
}

export function buildIframePrintCss(baseFontFamily, densityKey = loadPrintDensity()) {
  const p = getPrintProfile(densityKey);
  const bodyCss = buildPrintContentCss(densityKey);
  const fontRule = baseFontFamily ? `font-family:${baseFontFamily};` : '';
  const resetBlock = `
html,body{
  display:block!important;position:static!important;
  width:auto!important;height:auto!important;min-height:0!important;max-height:none!important;
  margin:0!important;padding:0!important;border:0!important;outline:0!important;box-sizing:border-box!important;
  overflow:visible!important;
  visibility:visible!important;opacity:1!important;transform:none!important;
  filter:none!important;contain:none!important;background:#fff!important;color:#0d0d0d!important;
  color-scheme:light!important;break-after:auto!important;page-break-after:auto!important;${fontRule}
}
html::before,html::after,body::before,body::after{display:none!important;content:none!important}`;
  return `@page{size:auto;margin:${p.pageMargin}}
${resetBlock}
${bodyCss}
@media print{
${resetBlock}
${bodyCss}
}`;
}

let lastInjectedDensity = null;
let hostPrintSheet = null;
export function injectStyle(densityKey = loadPrintDensity()) {
  const resolvedKey = isValidDensity(densityKey) ? densityKey : CFG.PRINT_DENSITY;
  if (lastInjectedDensity === resolvedKey) return;
  const p = getPrintProfile(resolvedKey);
  const bodyCss = buildPrintContentCss(resolvedKey);
  const css = `
@page{size:auto;margin:${p.pageMargin}}
#${ROOT_ID}{position:fixed;left:-10000px;top:0;width:720px;background:#fff;color:#0d0d0d;
  --thread-content-max-width:100%;--thread-content-margin:0px;box-sizing:border-box;}
#${ROOT_ID} *{content-visibility:visible!important;box-sizing:border-box;}
#${ROOT_ID} [data-d-table-viewport]{overflow:visible!important;max-height:none!important;height:auto!important}

@media print{
  html[data-ai-printing="1"],html[data-ai-printing="1"] body{
    display:block!important;position:static!important;
    height:auto!important;min-height:0!important;max-height:none!important;
    overflow:visible!important;visibility:visible!important;background:#fff!important;
  }
  html[data-ai-printing="1"] body>*:not(#${ROOT_ID}){display:none!important}
  ${bodyCss}
}`;
  lastInjectedDensity = resolvedKey;
  try {
    if (!hostPrintSheet) {
      hostPrintSheet = new CSSStyleSheet();
      hostPrintSheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, hostPrintSheet];
    } else {
      hostPrintSheet.replaceSync(css);
    }
    return;
  } catch (_) {}
  try {
    let st = document.getElementById('ai-pdf-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'ai-pdf-style';
      document.head.appendChild(st);
    }
    st.textContent = css;
    return;
  } catch (_) {}
  try {
    if (typeof GM_addStyle === 'function') { GM_addStyle(css); }
  } catch (_) {}
}

export function buildRoot(store, selected, densityKey = loadPrintDensity(), reasoningMode = loadReasoningMode()) {
  const p = getPrintProfile(densityKey);
  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.setAttribute('data-ai-site', SITE_KEY);
  root.style.setProperty('--thread-content-max-width', '100%');

  if (CFG.SHOW_HEADER) {
    const head = h('div', 'padding:0 0 10px;margin:0 0 14px;border-bottom:1px solid #ddd');
    const metaText = CFG.SHOW_URL
      ? new Date().toLocaleString() + '  ·  ' + location.href
      : new Date().toLocaleString();
    head.append(
      h('div', `font-size:${p.headerTitlePx}px;font-weight:600;line-height:1.35;color:#0d0d0d`, resolveExportTitle()),
      h('div', `font-size:${p.headerMetaPx}px;color:#777;margin-top:4px`, metaText)
    );
    root.appendChild(head);
  }

  store.forEach((t) => {
    const c = t.clone.cloneNode(true);
    const allUnits = outermost([...c.querySelectorAll(SITE.unitSel)]);
    if (!allUnits.length) {
      if (!selected.has(t.id + '#0')) return;
      c.setAttribute('data-ai-role', roleOf(c));
    } else {
      const deduped = unitsOf(c, t.id);
      const keepEls = new Set(deduped.filter((u) => selected.has(u.key)).map((u) => u.el));
      if (!keepEls.size) return;
      allUnits.forEach((el) => {
        if (!keepEls.has(el)) el.remove();
        else el.setAttribute('data-ai-role', roleOf(el));
      });
    }
    cleanClone(c);
    applyReasoningToPrintClone(c, reasoningMode);
    root.appendChild(c);
  });
  return root;
}

export function tidyLayout(root, targetWin = typeof window !== 'undefined' ? window : null) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const csFn =
    (targetWin && typeof targetWin.getComputedStyle === 'function' ? targetWin.getComputedStyle.bind(targetWin) : null) ||
    (typeof getComputedStyle === 'function' ? getComputedStyle : null);
  if (!csFn) return;

  let rootBottom = null;
  try {
    if (typeof root.getBoundingClientRect === 'function') {
      const rr = root.getBoundingClientRect();
      if (Number.isFinite(rr.bottom) && rr.height > 0) rootBottom = rr.bottom;
    }
  } catch (_) {}

  root.querySelectorAll('*').forEach((e) => {
    try {
      const cs = csFn(e);
      if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') {
        if (cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
          e.style.setProperty('overflow', 'visible', 'important');
        }
        e.style.setProperty('max-height', 'none', 'important');
      }
      if (e.hasAttribute('data-d-has-border') && e.getBoundingClientRect().height < 700) {
        e.style.setProperty('break-inside', 'avoid', 'important');
      }

      const tag = e.tagName ? e.tagName.toLowerCase() : '';
      const isLayoutTag = tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'aside' || tag === 'footer' || tag === 'header';
      const inProtected = typeof e.closest === 'function' && !!e.closest('.katex, .katex-display, math, svg, pre, code, table');
      if (!isLayoutTag || inProtected) return;

      if (cs.position === 'fixed' || cs.position === 'sticky') {
        e.style.setProperty('position', 'static', 'important');
      } else if (cs.position === 'absolute') {
        const hasVisiblePayload = (e.textContent || '').trim().length > 0 || !!e.querySelector('img, svg, canvas, video');
        if (!hasVisiblePayload) {
          e.style.setProperty('display', 'none', 'important');
          return;
        }
        if (rootBottom !== null && typeof e.getBoundingClientRect === 'function' && e.getBoundingClientRect().bottom > rootBottom + 1) {
          e.style.setProperty('position', 'static', 'important');
        }
      }

      const breakAfter = cs.breakAfter || cs.pageBreakAfter || '';
      if (/^(?:always|page|left|right|recto|verso)$/i.test(breakAfter)) {
        e.style.setProperty('break-after', 'auto', 'important');
        e.style.setProperty('page-break-after', 'auto', 'important');
      }

      const inlineMinH = (e.style && typeof e.style.getPropertyValue === 'function' ? e.style.getPropertyValue('min-height') : '') || '';
      const minH = parseFloat(cs.minHeight);
      if ((Number.isFinite(minH) && minH >= 64) || /(?:vh|dvh|svh|lvh|%)/i.test(inlineMinH)) {
        e.style.setProperty('min-height', '0', 'important');
      }

      const inlineH = (e.style && typeof e.style.getPropertyValue === 'function' ? e.style.getPropertyValue('height') : '') || '';
      if (/(?:px|vh|dvh|svh|lvh|%)/i.test(inlineH)) {
        const txt = (e.textContent || '').trim();
        const children = e.children ? [...e.children] : [];
        const hasCanvas = !!e.querySelector('canvas');
        const isLoneSvg = children.length === 1 && children[0].tagName && children[0].tagName.toLowerCase() === 'svg' && !txt;
        if ((txt.length > 0 || children.length > 0) && !hasCanvas && !isLoneSvg) {
          e.style.setProperty('height', 'auto', 'important');
        }
      }

      if (
        (e.parentElement === root || (e.parentElement && e.parentElement.classList && e.parentElement.classList.contains('ai-export-msg'))) &&
        cs.transform &&
        cs.transform !== 'none'
      ) {
        e.style.setProperty('transform', 'none', 'important');
      }

      const padB = parseFloat(cs.paddingBottom);
      if (Number.isFinite(padB) && padB >= 48) {
        e.style.setProperty('padding-bottom', '0', 'important');
      }

      const marB = parseFloat(cs.marginBottom);
      if (Number.isFinite(marB) && marB >= 48) {
        e.style.setProperty('margin-bottom', '0', 'important');
      }
    } catch (_) {}
  });

  let tail = root.lastElementChild;
  for (let depth = 0; tail && depth < 10; depth++) {
    const tag = tail.tagName ? tail.tagName.toLowerCase() : '';
    const inProtected = typeof tail.closest === 'function' && !!tail.closest('.katex, .katex-display, math, svg, pre, code, table');
    if (inProtected) break;

    tail.style.setProperty('margin-bottom', '0', 'important');
    tail.style.setProperty('min-height', '0', 'important');
    tail.style.setProperty('break-after', 'auto', 'important');
    tail.style.setProperty('page-break-after', 'auto', 'important');

    const isLayoutTag = tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'aside' || tag === 'footer' || tag === 'header';
    if (isLayoutTag && !tail.matches('[data-ai-role="user"]')) {
      try {
        const cs = csFn(tail);
        const bg = (cs.backgroundColor || '').trim().toLowerCase();
        const hasBg = !!bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)';
        const borderB = parseFloat(cs.borderBottomWidth);
        const hasBorderB = Number.isFinite(borderB) && borderB > 0;
        if (!hasBg && !hasBorderB) {
          tail.style.setProperty('padding-bottom', '0', 'important');
        }
      } catch (_) {}
    }

    tail = tail.lastElementChild;
  }
}

export async function waitAssets(root, targetDoc = document) {
  const imgs = [...root.querySelectorAll('img')];
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise((res) => {
          if (img.complete && img.naturalWidth > 0) return res();
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
          setTimeout(res, CFG.IMG_TIMEOUT);
        })
    )
  );
  try {
    if (targetDoc && targetDoc.fonts && targetDoc.fonts.ready) await targetDoc.fonts.ready;
  } catch (_) {}
}

export function applyPrintHardReset(el, isRoot) {
  const props = {
    display: 'block',
    position: isRoot ? 'relative' : 'static',
    left: 'auto',
    top: 'auto',
    right: 'auto',
    bottom: 'auto',
    width: isRoot ? '100%' : 'auto',
    'max-width': '100%',
    height: 'auto',
    'min-height': '0',
    'max-height': 'none',
    margin: '0',
    padding: '0',
    border: '0',
    outline: '0',
    'box-sizing': 'border-box',
    overflow: 'visible',
    visibility: 'visible',
    opacity: '1',
    transform: 'none',
    filter: 'none',
    contain: 'none',
    background: '#fff',
    color: '#0d0d0d',
  };
  if (isRoot) props['z-index'] = 'auto';
  for (const [k, v] of Object.entries(props)) {
    el.style.setProperty(k, v, 'important');
  }
}

export function printRootHostFallback(root, oldTitle, targetTitle, densityKey = loadPrintDensity()) {
  injectStyle(densityKey);
  return new Promise((resolve) => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlStyle = html.getAttribute('style');
    const prevBodyStyle = body.getAttribute('style');
    const hadDark = CFG.FORCE_LIGHT && (html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark');

    if (hadDark) {
      html.classList.remove('dark');
      html.classList.add('light');
      html.style.setProperty('color-scheme', 'light', 'important');
    }
    applyPrintHardReset(html, false);
    applyPrintHardReset(body, false);
    applyPrintHardReset(root, true);

    document.title = targetTitle;
    html.setAttribute('data-ai-printing', '1');

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener('afterprint', done);
      html.removeAttribute('data-ai-printing');
      root.remove();
      if (prevHtmlStyle === null) html.removeAttribute('style');
      else html.setAttribute('style', prevHtmlStyle);
      if (prevBodyStyle === null) body.removeAttribute('style');
      else body.setAttribute('style', prevBodyStyle);
      if (hadDark) {
        html.classList.remove('light');
        html.classList.add('dark');
      }
      document.title = oldTitle;
      resolve();
    };
    window.addEventListener('afterprint', done);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          window.print();
        }, 150);
      });
    });
  });
}

export function printRoot(root, densityKey = loadPrintDensity()) {
  const oldTitle = document.title;
  const targetTitle = safeTitle(resolveExportTitle());

  const oldIfr = document.getElementById('ai-pdf-print-iframe');
  if (oldIfr) oldIfr.remove();

  const ifr = document.createElement('iframe');
  ifr.id = 'ai-pdf-print-iframe';
  ifr.setAttribute('aria-hidden', 'true');
  ifr.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;' +
    'pointer-events:none;z-index:-2147483647;background:#fff';
  document.body.appendChild(ifr);

  const win = ifr.contentWindow;
  const doc = ifr.contentDocument;
  if (!win || !doc || !doc.head || !doc.body) {
    ifr.remove();
    return printRootHostFallback(root, oldTitle, targetTitle, densityKey);
  }

  try {
    if (doc.compatMode !== 'CSS1Compat' && typeof doc.open === 'function' && typeof doc.write === 'function') {
      doc.open();
      doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
      doc.close();
    }
  } catch (_) {}

  if (!doc.head || !doc.body) {
    ifr.remove();
    return printRootHostFallback(root, oldTitle, targetTitle, densityKey);
  }

  return new Promise((resolve) => {
    document.title = targetTitle;
    doc.title = targetTitle;

    if (CFG.FORCE_LIGHT) {
      doc.documentElement.className = 'light';
      doc.documentElement.setAttribute('data-theme', 'light');
    } else {
      doc.documentElement.className = document.documentElement.className;
    }

    let baseFontFamily = '';
    try {
      baseFontFamily = getComputedStyle(document.body).fontFamily || '';
    } catch (_) {}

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

    const uiTheme = resolveEffectiveTheme(loadUiTheme(), document);
  if (doc.body && typeof doc.body.setAttribute === 'function') {
    doc.body.setAttribute('data-cv-theme', uiTheme);
  }

  const linkWaits = [];
    document.querySelectorAll('link[rel="stylesheet"]').forEach((lnk) => {
      if (!lnk.href || lnk.disabled) return;
      const copy = doc.createElement('link');
      copy.rel = 'stylesheet';
      copy.href = lnk.href;
      if (lnk.media && lnk.media.toLowerCase() !== 'screen') copy.media = lnk.media;
      linkWaits.push(
        new Promise((res) => {
          copy.addEventListener('load', res, { once: true });
          copy.addEventListener('error', res, { once: true });
          setTimeout(res, 3000);
        })
      );
      doc.head.appendChild(copy);
    });

    document.querySelectorAll('style').forEach((st) => {
      if (st.id === 'ai-pdf-style') return;
      const txt = st.textContent || '';
      if (!txt || txt.includes('data-ai-printing') || txt.includes(ROOT_ID)) return;
      const copy = doc.createElement('style');
      copy.textContent = txt;
      doc.head.appendChild(copy);
    });

    try {
      (document.adoptedStyleSheets || []).forEach((sheet) => {
        try {
          const txt = [...sheet.cssRules].map((r) => r.cssText).join('\n');
          if (!txt || txt.includes('data-ai-printing') || txt.includes(ROOT_ID)) return;
          const copy = doc.createElement('style');
          copy.textContent = txt;
          doc.head.appendChild(copy);
        } catch (_) {}
      });
    } catch (_) {}

    const printSt = doc.createElement('style');
    printSt.id = 'ai-pdf-iframe-style';
    printSt.textContent = buildIframePrintCss(baseFontFamily, densityKey);
    doc.head.appendChild(printSt);

    root.removeAttribute('style');
    root.style.setProperty('--thread-content-max-width', '100%');
    const adoptedRoot = doc.adoptNode(root);
    doc.body.appendChild(adoptedRoot);

    applyPrintHardReset(doc.documentElement, false);
    applyPrintHardReset(doc.body, false);
    applyPrintHardReset(adoptedRoot, true);

    let finished = false;
    let printMediaActive = false;
    let mql = null;
    const onMediaChange = (e) => {
      if (e.matches) printMediaActive = true;
      else if (printMediaActive) done();
    };
    try {
      mql = win.matchMedia('print');
      if (mql && typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onMediaChange);
      }
    } catch (_) {}

    const done = () => {
      if (finished) return;
      finished = true;
      try { win.removeEventListener('afterprint', done); } catch (_) {}
      window.removeEventListener('afterprint', done);
      try {
        if (mql && typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', onMediaChange);
        }
      } catch (_) {}
      ifr.remove();
      document.title = oldTitle;
      resolve();
    };

    win.addEventListener('afterprint', done);
    window.addEventListener('afterprint', done);

    Promise.all(linkWaits)
      .then(() => waitAssets(adoptedRoot, doc))
      .then(() => {
        tidyLayout(adoptedRoot, win);
        win.requestAnimationFrame(() => {
          win.requestAnimationFrame(() => {
            setTimeout(() => {
              if (finished) return;
              try {
                win.focus();
                win.print();
              } catch (err) {
                console.error('[AI PDF] iframe print failed', err);
                done();
              }
            }, 120);
          });
        });
      })
      .catch((err) => {
        console.error('[AI PDF] iframe prepare failed', err);
        done();
      });
  });
}

export function collectHostStyles() {
  const links = [];
  document.querySelectorAll('link[rel="stylesheet"]').forEach((lnk) => {
    if (!lnk.href || lnk.disabled) return;
    if (!/^https?:/i.test(lnk.href) || /\/backend-api\//i.test(lnk.href)) return;
    links.push({
      href: lnk.href,
      media: lnk.media && lnk.media.toLowerCase() !== 'screen' ? lnk.media : '',
    });
  });

  const styles = [];
  document.querySelectorAll('style').forEach((st) => {
    if (st.id === 'ai-pdf-style') return;
    const txt = st.textContent || '';
    if (!txt || txt.includes('data-ai-printing') || txt.includes(ROOT_ID)) return;
    styles.push(txt);
  });

  try {
    (document.adoptedStyleSheets || []).forEach((sheet) => {
      try {
        const txt = [...sheet.cssRules].map((r) => r.cssText).join('\n');
        if (!txt || txt.includes('data-ai-printing') || txt.includes(ROOT_ID)) return;
        styles.push(txt);
      } catch (_) {}
    });
  } catch (_) {}

  let baseFontFamily = '';
  try {
    baseFontFamily = getComputedStyle(document.body).fontFamily || '';
  } catch (_) {}

  return { links, styles, baseFontFamily };
}

export function buildDetachedItems(storeMap, selectedSet = null) {
  const items = [];

  storeMap.forEach((t) => {
    const units = unitsOf(t.clone, t.id);
    units.forEach((u, uIdx) => {
      if (selectedSet instanceof Set && !selectedSet.has(u.key)) return;
      const previewNode = u.el.cloneNode(true);
      previewNode.querySelectorAll('.sr-only, .cdk-visually-hidden').forEach((n) => n.remove());

      const fullText = (previewNode.textContent || '')
        .replace(/\s+/g, ' ')
        .replace(ROLE_PREFIX_RE, '')
        .trim();
      const hasSolidImg = !!u.el.querySelector('img[data-ai-solidified="1"], img[alt*="图像"]');
      const media = !!u.el.querySelector('img,canvas,pre');
      if (!fullText && !media) return;

      const prefix = hasSolidImg ? '[含配图] ' : '';
      const previewText = (prefix + fullText).slice(0, 110) || T.img;
      const idx = items.length + 1;
      const role = roleOf(u.el);

      const turnCopy = t.clone.cloneNode(true);
      const allUnits = outermost([...turnCopy.querySelectorAll(SITE.unitSel)]);
      if (!allUnits.length) {
        turnCopy.setAttribute('data-ai-role', roleOf(turnCopy));
      } else {
        const dedupedCopy = unitsOf(turnCopy, t.id);
        const targetUnit = (dedupedCopy.find((du) => du.key === u.key) || dedupedCopy[uIdx])?.el;
        allUnits.forEach((el) => {
          if (el !== targetUnit) el.remove();
          else el.setAttribute('data-ai-role', roleOf(el));
        });
      }
      cleanClone(turnCopy);
      markThinkingNodes(turnCopy);
      normalizeCloneUrls(turnCopy);

      const bodyMd = domToMarkdown(turnCopy);
      const roleLabel = role === 'user' ? T.user : role === 'assistant' ? SITE.name : T.other;
      const roleHeader =
        role === 'user'
          ? `## 🙋‍♂️ ${T.user} (#${idx})`
          : role === 'assistant'
          ? `## 🤖 ${SITE.name} (#${idx})`
          : `## 💬 ${T.other} (#${idx})`;
      items.push({
        idx,
        key: u.key,
        role,
        roleLabel,
        previewText,
        fullText: (prefix + fullText).toLowerCase(),
        unitEl: turnCopy,
        mdBlock: bodyMd ? `${roleHeader}\n\n${bodyMd}` : '',
      });
    });
  });

  return items;
}

export function buildDetachedPreviewCss(baseFontFamily, initialDensity) {
  const d0 = getPrintProfile(initialDensity);
  const fontRule = baseFontFamily ? `font-family:${baseFontFamily};` : '';
  const densityVars = (key) => {
    const p = getPrintProfile(key);
    return `--ai-font:${p.fontPx}px;--ai-lh:${p.lineHeight};--ai-body-lh:${p.bodyLineHeight};` +
      `--ai-h1:${Math.round(p.fontPx * p.h1Ratio)}px;--ai-h2:${Math.round(p.fontPx * p.h2Ratio)}px;--ai-h3:${Math.round(p.fontPx * p.h3Ratio)}px;` +
      `--ai-code:${p.codePx}px;--ai-table:${p.tablePx}px;--ai-cell-pad:${p.cellPad};` +
      `--ai-p-margin:${p.pMargin};--ai-h-margin:${p.headingMargin};--ai-list-margin:${p.listMargin};--ai-li-margin:${p.liMargin};` +
      `--ai-hdr-title:${p.headerTitlePx}px;--ai-hdr-meta:${p.headerMetaPx}px;`;
  };
  return `
:root{${densityVars(initialDensity)}}
:root:has(#ai-d-compact:checked){${densityVars('compact')}}
:root:has(#ai-d-standard:checked){${densityVars('standard')}}
:root:has(#ai-d-comfortable:checked){${densityVars('comfortable')}}
${buildThemeTokensCss('[data-cv-theme]')}
html,body{
  margin:0;padding:0;background:var(--cv-canvas,#eef0f4);color:var(--cv-text,#111318);
  font-family:var(--cv-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);
}
.ai-export-toolbar{
  position:sticky;top:0;z-index:100;background:var(--cv-bg,#fff);
  border-bottom:1px solid var(--cv-border,#e2e5ec);padding:10px 18px;
  box-shadow:0 4px 18px rgba(0,0,0,.07);display:flex;flex-direction:column;gap:8px;
}
.ai-tb-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ai-safe-badge{
  display:inline-flex;align-items:center;gap:5px;
  font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:999px;
  background:var(--cv-ok-bg,#ecfdf5);color:var(--cv-ok-fg,#047857);border:1px solid var(--cv-ok-border,#a7f3d0);
}
.ai-tip{font-size:12px;color:var(--cv-text-secondary,#4b5563)}
.ai-count{
  font-size:12px;font-weight:600;color:var(--cv-brand,#2563eb);
  background:var(--cv-brand-soft,rgba(37,99,235,0.09));border:1px solid var(--cv-brand-border,rgba(37,99,235,0.28));
  padding:2px 9px;border-radius:999px;margin-left:auto;font-variant-numeric:tabular-nums;
}
.ai-btn{
  padding:5px 11px;border-radius:8px;font-size:12.5px;font-weight:500;cursor:pointer;text-decoration:none;
  border:1px solid var(--cv-border,#e2e5ec);background:var(--cv-bg,#fff);color:var(--cv-text,#111318);
  display:inline-flex;align-items:center;gap:5px;transition:background .12s,border-color .12s;
}
.ai-btn:hover{background:var(--cv-bg-hover,#eef0f4);border-color:var(--cv-border-strong,#cfd5e1)}
.ai-btn-primary{
  background:var(--cv-accent,#18181b);border-color:var(--cv-accent,#18181b);
  color:var(--cv-accent-fg,#fff);font-weight:600;
}
.ai-btn-primary:hover:not([disabled]){background:var(--cv-accent-hover,#2e3038);border-color:var(--cv-accent-hover,#2e3038)}
.ai-btn[disabled]{opacity:.45;cursor:not-allowed}
.ai-search-wrap{position:relative;flex:1;min-width:190px;display:flex;align-items:center}
.ai-search-ico{position:absolute;left:10px;color:var(--cv-text-muted,#717a8a);pointer-events:none;display:flex;align-items:center}
.ai-search{
  width:100%;padding:6px 10px 6px 30px;border:1px solid var(--cv-border,#e2e5ec);
  border-radius:8px;font-size:12.5px;outline:none;background:var(--cv-bg-subtle,#f6f7f9);color:var(--cv-text,#111318);
}
.ai-search:focus{border-color:var(--cv-brand,#2563eb);background:var(--cv-bg,#fff)}
.ai-more-wrap{position:relative;display:inline-flex}
.ai-more-menu{
  position:absolute;top:calc(100% + 6px);right:0;min-width:356px;max-width:min(440px,92vw);z-index:200;
  background:var(--cv-bg-elevated,#fff);border:1px solid var(--cv-border-strong,#cfd5e1);
  border-radius:12px;box-shadow:var(--cv-shadow-sm,0 10px 30px rgba(0,0,0,.14));
  padding:12px 14px;display:none;flex-direction:column;gap:11px;
}
.ai-more-menu.ai-open{display:flex}
.ai-more-section{display:flex;flex-direction:column;gap:8px}
.ai-more-title{font-size:11.5px;font-weight:600;color:var(--cv-text-muted,#717a8a);letter-spacing:.02em}
.ai-more-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.ai-more-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.ai-more-actions .ai-btn{justify-content:center}
.ai-btn-span{grid-column:1 / -1}
.ai-seg{
  display:inline-flex;border:1px solid var(--cv-border,#e2e5ec);border-radius:8px;overflow:hidden;
  background:var(--cv-bg-subtle,#f6f7f9);
}
.ai-seg input[type="radio"]{position:absolute;opacity:0;pointer-events:none}
.ai-seg label, .ai-seg button{
  padding:4px 10px;border:0;font-size:12px;cursor:pointer;background:transparent;color:var(--cv-text-secondary,#4b5563);
  transition:background .12s,color .12s;
}
.ai-seg label + input + label, .ai-seg button + button{border-left:1px solid var(--cv-border,#e2e5ec)}
#ai-d-compact:checked + label, #ai-d-standard:checked + label, #ai-d-comfortable:checked + label,
.ai-seg button[aria-pressed="true"]{background:var(--cv-accent,#18181b);color:var(--cv-accent-fg,#fff);font-weight:600}
.ai-paper-wrap{padding:22px 14px 52px}
#${ROOT_ID}{
  position:relative!important;left:auto!important;top:auto!important;
  max-width:820px;margin:0 auto;padding:30px 38px;background:#fff!important;color:#0d0d0d!important;
  color-scheme:light;border:1px solid var(--cv-border,#e2e5ec);
  border-radius:12px;box-shadow:0 10px 34px rgba(15,18,25,.10);
  box-sizing:border-box!important;${fontRule}
  font-size:var(--ai-font)!important;line-height:var(--ai-lh)!important;
}
#${ROOT_ID} .ai-doc-header{padding:0 0 10px;margin:0 0 14px;border-bottom:1px solid #ddd}
#${ROOT_ID} .ai-doc-title{font-size:var(--ai-hdr-title)!important;font-weight:600;line-height:1.35;color:#0d0d0d}
#${ROOT_ID} .ai-doc-meta{font-size:var(--ai-hdr-meta)!important;color:#777;margin-top:4px}
.ai-export-msg{margin:0 0 14px;padding:0;transition:opacity .15s}
.ai-export-msg-bar{
  display:flex;align-items:center;gap:8px;padding:5px 10px;margin-bottom:6px;
  border-radius:8px;background:#f6f7f9;border:1px solid #e2e5ec;font-size:12px;color:#4b5563;
  cursor:pointer;user-select:none;
}
.ai-role-tag{
  font-size:11px;font-weight:600;padding:1px 7px;border-radius:5px;
}
.ai-role-user{background:#eff6ff;color:#1d4ed8}
.ai-role-asst{background:#ecfdf5;color:#047857}
.ai-role-other{background:#f3f4f6;color:#4b5563}
.ai-export-msg.ai-msg-excluded,
.ai-export-msg:has(> .ai-export-msg-bar .ai-msg-check:not(:checked)){opacity:.35}
#${ROOT_ID} *{content-visibility:visible!important;box-sizing:border-box}
#${ROOT_ID} p, #${ROOT_ID} li, #${ROOT_ID} blockquote{
  font-size:var(--ai-font)!important;line-height:var(--ai-body-lh)!important;
}
#${ROOT_ID} p{margin:var(--ai-p-margin)!important}
#${ROOT_ID} td p, #${ROOT_ID} th p{margin:0.15em 0!important}
#${ROOT_ID} h1, #${ROOT_ID} h2, #${ROOT_ID} h3{margin:var(--ai-h-margin)!important}
#${ROOT_ID} ul, #${ROOT_ID} ol{margin:var(--ai-list-margin)!important}
#${ROOT_ID} li{margin:var(--ai-li-margin)!important}
#${ROOT_ID} h1{font-size:var(--ai-h1)!important;line-height:1.35!important}
#${ROOT_ID} h2{font-size:var(--ai-h2)!important;line-height:1.38!important}
#${ROOT_ID} h3{font-size:var(--ai-h3)!important;line-height:1.4!important}
#${ROOT_ID} a{color:#1d4ed8!important;text-decoration:underline!important;word-break:break-all!important;overflow-wrap:anywhere!important}
#${ROOT_ID} pre,#${ROOT_ID} pre *,#${ROOT_ID} code{
  font-size:var(--ai-code)!important;white-space:pre-wrap!important;word-break:break-word!important;overflow-wrap:anywhere!important;max-width:100%!important;
}
#${ROOT_ID} pre{background:#f8fafc!important;border:1px solid #e2e8f0!important;border-radius:8px!important;padding:10px 12px!important}
#${ROOT_ID} img{max-width:100%!important;height:auto!important;break-inside:avoid;page-break-inside:avoid}
#${ROOT_ID} .katex-display,#${ROOT_ID} tr,#${ROOT_ID} figure{break-inside:avoid;page-break-inside:avoid}
#${ROOT_ID} table{width:100%!important;max-width:100%!important;table-layout:auto!important;font-size:var(--ai-table)!important;border-collapse:collapse!important}
#${ROOT_ID} th, #${ROOT_ID} td{word-break:break-word!important;overflow-wrap:anywhere!important;padding:var(--ai-cell-pad)!important;border-bottom:1px solid #e5e7eb!important}
#${ROOT_ID} th{background:#f8fafc!important;font-weight:600!important;text-align:left!important}
#${ROOT_ID} blockquote{border-left:3px solid #cbd5e1!important;padding:2px 0 2px 12px!important;color:#334155!important;margin:0.5em 0!important}
#${ROOT_ID}[data-ai-reasoning="omit"] [data-ai-thinking="1"],
#${ROOT_ID}[data-ai-reasoning="omit"] [data-ai-thinking-btn="1"]{display:none!important}
${buildScopedPluginCss()}
@page{size:auto;margin:${d0.pageMargin}}
@media print{
  html,body{
    display:block!important;position:static!important;width:auto!important;height:auto!important;min-height:0!important;
    margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important;color:#0d0d0d!important;
    break-after:auto!important;page-break-after:auto!important;
  }
  .ai-export-toolbar, .ai-export-msg-bar{display:none!important}
  .ai-paper-wrap{padding:0!important;margin:0!important}
  #${ROOT_ID}{max-width:100%!important;width:100%!important;min-height:0!important;height:auto!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}
  .ai-export-msg{margin:0 0 12px!important;padding:0!important}
  .ai-export-msg:last-child{margin-bottom:0!important}
  .ai-export-msg.ai-msg-excluded,
  .ai-export-msg:has(> .ai-export-msg-bar .ai-msg-check:not(:checked)){display:none!important}
}`;
}

export function openInteractiveDetachedTab(tab, items, hostStyles, title, initialDensity, opts = {}) {
  const doc = tab.document;
  doc.title = title;
  if (CFG.FORCE_LIGHT) {
    doc.documentElement.className = 'light';
    doc.documentElement.setAttribute('data-theme', 'light');
  } else {
    doc.documentElement.className = document.documentElement.className;
  }

  const uiTheme = resolveEffectiveTheme(loadUiTheme(), document);
  if (doc.body && typeof doc.body.setAttribute === 'function') {
    doc.body.setAttribute('data-cv-theme', uiTheme);
  }

  const linkWaits = [];
  hostStyles.links.forEach(({ href, media }) => {
    const lnk = doc.createElement('link');
    lnk.rel = 'stylesheet';
    lnk.href = href;
    if (media) lnk.media = media;
    linkWaits.push(
      new Promise((res) => {
        lnk.addEventListener('load', res, { once: true });
        lnk.addEventListener('error', res, { once: true });
        setTimeout(res, 3000);
      })
    );
    doc.head.appendChild(lnk);
  });
  hostStyles.styles.forEach((cssTxt) => {
    const st = doc.createElement('style');
    st.textContent = cssTxt;
    doc.head.appendChild(st);
  });

  const baseSt = doc.createElement('style');
  baseSt.id = 'ai-pdf-detached-base';
  baseSt.textContent = buildDetachedPreviewCss(hostStyles.baseFontFamily, initialDensity);
  doc.head.appendChild(baseSt);

  const densitySt = doc.createElement('style');
  densitySt.id = 'ai-pdf-density-style';
  doc.head.appendChild(densitySt);

  const elIn = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  let density = initialDensity;
  let preset = isValidExportPreset(opts.preset) ? opts.preset : loadExportPreset();
  let reasoningMode = isValidReasoningMode(opts.reasoningMode) ? opts.reasoningMode : loadReasoningMode();
  const tags = parseTagInput(opts.tags || []);
  let cachedVaultDir = null;
  let keyword = '';
  const checked = new Set(items.map((it) => it.key));

  const setBtnLabel = (btn, iconName, text) => {
    btn.textContent = '';
    if (iconName) btn.appendChild(createIcon(iconName, 14, doc));
    btn.appendChild(elIn('span', '', text));
  };

  const toolbar = elIn('div', 'ai-export-toolbar');
  const row1 = elIn('div', 'ai-tb-row');
  const safeBadge = elIn('span', 'ai-safe-badge');
  safeBadge.append(createIcon('shield', 13, doc), elIn('span', '', T.safeBadge));
  safeBadge.title = T.safeReadOnlyTip;
  const countEl = elIn('span', 'ai-count', '');

  const row2 = elIn('div', 'ai-tb-row');
  const quickActions = [
    [T.all, 'all'], [T.clear, 'clear'], [T.invert, 'invert'], [T.onlyA, 'onlyA'], [T.onlyQ, 'onlyQ'],
  ];

  const searchWrap = elIn('div', 'ai-search-wrap');
  const searchIco = elIn('span', 'ai-search-ico');
  searchIco.appendChild(createIcon('search', 14, doc));
  const searchBox = elIn('input', 'ai-search');
  searchBox.type = 'search';
  searchBox.placeholder = T.searchPlaceholder;
  searchWrap.append(searchIco, searchBox);

  const densityLabel = elIn('span', 'ai-tip', T.densityLabel);
  const densitySeg = elIn('div', 'ai-seg');
  const densityBtns = [];

  const presetLabel = elIn('span', 'ai-tip', T.presetLabel);
  const presetSeg = elIn('div', 'ai-seg');
  const presetBtns = [];

  const reasoningLabel = elIn('span', 'ai-tip', T.reasoningLabel);
  const reasoningSeg = elIn('div', 'ai-seg');
  const reasoningBtns = [];

  const copyCtxBtn = elIn('button', 'ai-btn ai-btn-span');
  copyCtxBtn.type = 'button';
  setBtnLabel(copyCtxBtn, 'context', T.copyContext);
  const saveVaultBtn = elIn('button', 'ai-btn');
  saveVaultBtn.type = 'button';
  saveVaultBtn.title = T.saveVaultTip;
  setBtnLabel(saveVaultBtn, 'vault', T.saveVault);
  const openObsBtn = elIn('button', 'ai-btn');
  openObsBtn.type = 'button';
  openObsBtn.title = T.openObsidianTip;
  setBtnLabel(openObsBtn, 'obsidian', T.openObsidian);
  const dlMdBtn = elIn('button', 'ai-btn');
  dlMdBtn.type = 'button';
  setBtnLabel(dlMdBtn, 'download', T.dlMd);
  const copyMdBtn = elIn('button', 'ai-btn');
  copyMdBtn.type = 'button';
  setBtnLabel(copyMdBtn, 'copy', T.copyMd);
  const moreBtn = elIn('button', 'ai-btn');
  moreBtn.type = 'button';
  moreBtn.setAttribute('data-ai-more-export', '1');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.setAttribute('aria-haspopup', 'true');
  setBtnLabel(moreBtn, 'more', T.moreExport);
  const printBtn = elIn('button', 'ai-btn ai-btn-primary');
  printBtn.type = 'button';
  setBtnLabel(printBtn, 'print', opts.autoPrint ? T.reprintPdfBtn : T.printPdfBtn);

  const paperWrap = elIn('div', 'ai-paper-wrap');
  const root = elIn('div');
  root.id = ROOT_ID;
  root.setAttribute('data-ai-site', SITE_KEY);

  let hdrTitleEl = null;
  let hdrMetaEl = null;
  if (CFG.SHOW_HEADER) {
    const head = elIn('div', 'ai-doc-header');
    const metaText = CFG.SHOW_URL
      ? `${new Date().toLocaleString()}  ·  ${location.href}`
      : new Date().toLocaleString();
    hdrTitleEl = elIn('div', 'ai-doc-title', resolveExportTitle());
    hdrMetaEl = elIn('div', 'ai-doc-meta', metaText);
    head.append(hdrTitleEl, hdrMetaEl);
    root.append(head);
  }

  const msgRows = [];
  const isVisibleItem = (item) => !keyword || item.fullText.includes(keyword);

  const moreWrap = elIn('div', 'ai-more-wrap');
  const moreMenu = elIn('div', 'ai-more-menu');
  moreMenu.setAttribute('data-ai-more-menu', '1');

  const setMoreOpen = (open) => {
    const next = !!open && !moreBtn.disabled;
    moreMenu.classList.toggle('ai-open', next);
    moreBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  };

  const syncUi = () => {
    msgRows.forEach(({ item, wrap, chk }) => {
      const vis = isVisibleItem(item);
      wrap.style.display = vis ? '' : 'none';
      const on = checked.has(item.key);
      chk.checked = on;
      wrap.classList.toggle('ai-msg-excluded', !on);
    });
    countEl.textContent = T.sel(checked.size, items.length);
    const hasSel = checked.size > 0;
    [printBtn, moreBtn, copyMdBtn, dlMdBtn, copyCtxBtn, saveVaultBtn, openObsBtn].forEach((b) => { b.disabled = !hasSel; });
    if (!hasSel) setMoreOpen(false);
  };

  const applyDensity = (key) => {
    density = isValidDensity(key) ? key : CFG.PRINT_DENSITY;
    savePrintDensity(density);
    const p = getPrintProfile(density);
    densitySt.textContent = `@page{size:auto;margin:${p.pageMargin}}\n${buildPrintContentCss(density)}\n@media screen{#${ROOT_ID}{max-width:820px!important;width:auto!important;}}`;
    if (hdrTitleEl) hdrTitleEl.style.fontSize = `${p.headerTitlePx}px`;
    if (hdrMetaEl) hdrMetaEl.style.fontSize = `${p.headerMetaPx}px`;
    densityBtns.forEach(({ key: k, btn }) => {
      btn.setAttribute('aria-pressed', k === density ? 'true' : 'false');
    });
  };

  const applyPreset = (key) => {
    preset = isValidExportPreset(key) ? key : CFG.EXPORT_PRESET;
    saveExportPreset(preset);
    presetBtns.forEach(({ key: k, btn }) => {
      btn.setAttribute('aria-pressed', k === preset ? 'true' : 'false');
    });
  };

  const applyReasoning = (key) => {
    reasoningMode = isValidReasoningMode(key) ? key : CFG.REASONING_MODE;
    saveReasoningMode(reasoningMode);
    root.setAttribute('data-ai-reasoning', reasoningMode);
    syncThinkingDetailsState(root, reasoningMode);
    reasoningBtns.forEach(({ key: k, btn }) => {
      btn.setAttribute('aria-pressed', k === reasoningMode ? 'true' : 'false');
    });
  };

  quickActions.forEach(([label, mode]) => {
    const b = elIn('button', 'ai-btn', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      const vis = items.filter(isVisibleItem);
      if (mode === 'all') vis.forEach((it) => checked.add(it.key));
      else if (mode === 'clear') vis.forEach((it) => checked.delete(it.key));
      else if (mode === 'invert') vis.forEach((it) => (checked.has(it.key) ? checked.delete(it.key) : checked.add(it.key)));
      else if (mode === 'onlyA') { checked.clear(); vis.forEach((it) => it.role === 'assistant' && checked.add(it.key)); }
      else if (mode === 'onlyQ') { checked.clear(); vis.forEach((it) => it.role === 'user' && checked.add(it.key)); }
      syncUi();
    });
    row2.append(b);
  });

  searchBox.addEventListener('input', () => {
    keyword = searchBox.value.trim().toLowerCase();
    syncUi();
  });
  row2.append(searchWrap);

  [
    ['compact', T.densityCompact, '13px'],
    ['standard', T.densityStandard, '14px'],
    ['comfortable', T.densityComfortable, '16px'],
  ].forEach(([key, label, pxHint]) => {
    const b = elIn('button', '', `${label} ${pxHint}`);
    b.type = 'button';
    b.addEventListener('click', () => applyDensity(key));
    densityBtns.push({ key, btn: b });
    densitySeg.append(b);
  });

  [
    ['standard', T.presetStandard],
    ['obsidian', T.presetObsidian],
    ['logseq', T.presetLogseq],
    ['notion', T.presetNotion],
  ].forEach(([key, label]) => {
    const b = elIn('button', '', label);
    b.type = 'button';
    b.addEventListener('click', () => applyPreset(key));
    presetBtns.push({ key, btn: b });
    presetSeg.append(b);
  });

  [
    ['collapsed', T.reasoningCollapsed],
    ['expanded', T.reasoningExpanded],
    ['omit', T.reasoningOmit],
  ].forEach(([key, label]) => {
    const b = elIn('button', '', label);
    b.type = 'button';
    b.setAttribute('data-ai-reasoning', key);
    b.addEventListener('click', () => applyReasoning(key));
    reasoningBtns.push({ key, btn: b });
    reasoningSeg.append(b);
  });

  const moreSettings = elIn('div', 'ai-more-section');
  moreSettings.append(elIn('div', 'ai-more-title', T.moreExportSettingsTitle));
  const presetRow = elIn('div', 'ai-more-row');
  presetRow.append(presetLabel, presetSeg);
  moreSettings.append(presetRow);

  const moreActions = elIn('div', 'ai-more-section');
  moreActions.append(elIn('div', 'ai-more-title', T.moreExportActionsTitle));
  const actionsGrid = elIn('div', 'ai-more-actions');
  actionsGrid.append(copyMdBtn, saveVaultBtn, dlMdBtn, openObsBtn, copyCtxBtn);
  moreActions.append(actionsGrid);

  moreMenu.append(moreSettings, moreActions);
  moreWrap.append(moreBtn, moreMenu);

  moreBtn.addEventListener('click', (ev) => {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    setMoreOpen(!moreMenu.classList.contains('ai-open'));
  });
  if (typeof doc.addEventListener === 'function') {
    doc.addEventListener('click', (ev) => {
      if (moreMenu.classList.contains('ai-open') && ev && ev.target && !moreWrap.contains(ev.target)) {
        setMoreOpen(false);
      }
    });
    doc.addEventListener('keydown', (ev) => {
      if (ev && ev.key === 'Escape' && moreMenu.classList.contains('ai-open')) {
        setMoreOpen(false);
      }
    });
  }

  row1.append(safeBadge, densityLabel, densitySeg, reasoningLabel, reasoningSeg, countEl, moreWrap, printBtn);
  toolbar.append(row1, row2);

  const tabToast = (msg) => {
    const d = elIn('div', '', '');
    d.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:999;' +
      'background:var(--cv-bg-elevated,#1e2027);color:var(--cv-text,#fff);' +
      'border:1px solid var(--cv-border-strong,rgba(255,255,255,0.16));' +
      'box-shadow:var(--cv-shadow-sm,0 8px 24px rgba(0,0,0,.22));' +
      'padding:9px 14px;border-radius:11px;font-size:13px;font-weight:500;' +
      'display:inline-flex;align-items:center;gap:8px';
    const isOk = typeof msg === 'string' && msg.trim().startsWith('✓');
    const ico = createIcon(isOk ? 'ok' : 'export', 15, doc);
    if (isOk) ico.style.color = 'var(--cv-ok-fg,#6ee7b7)';
    d.append(ico, elIn('span', '', msg));
    doc.body.appendChild(d);
    setTimeout(() => d.remove(), 2200);
  };

  const buildTabExportPayload = () => {
    const meta = collectExportMetadata(tags);
    const selectedItems = items.filter((it) => checked.has(it.key));
    const mdText = assembleDetachedMarkdown(items, checked, { preset, reasoningMode, tags, meta });
    const filename = resolveExportFilename(selectedItems, meta);
    return { meta, mdText, filename };
  };

  dlMdBtn.addEventListener('click', () => {
    setMoreOpen(false);
    const { mdText, filename } = buildTabExportPayload();
    downloadTextFile(filename, mdText, doc);
    tabToast(T.mdDownloaded);
  });

  copyMdBtn.addEventListener('click', async () => {
    setMoreOpen(false);
    const { mdText, filename } = buildTabExportPayload();
    const ok = await copyTextToClipboard(mdText, doc, tab.navigator || navigator);
    if (ok) {
      tabToast(T.mdCopied);
    } else {
      downloadTextFile(filename, mdText, doc);
      tabToast(T.mdCopyFailFallback);
    }
  });

  copyCtxBtn.addEventListener('click', async () => {
    setMoreOpen(false);
    const meta = collectExportMetadata(tags);
    const ctxText = buildContextPacketFromItems(items, checked, { tags, meta, reasoningMode });
    const ok = await copyTextToClipboard(ctxText, doc, tab.navigator || navigator);
    if (ok) {
      tabToast(T.contextCopied);
    } else {
      downloadTextFile(`${title}-context.xml`, ctxText, doc);
      tabToast(T.contextCopyFallback);
    }
  });

  saveVaultBtn.addEventListener('click', async () => {
    setMoreOpen(false);
    const { meta, mdText, filename } = buildTabExportPayload();
    const dirPicker = (tab && typeof tab.showDirectoryPicker === 'function' && tab.showDirectoryPicker.bind(tab)) ||
      (typeof window.showDirectoryPicker === 'function' && window.showDirectoryPicker.bind(window));
    if (!dirPicker) {
      downloadTextFile(filename, mdText, doc);
      tabToast(T.vaultUnsupported);
      return;
    }
    try {
      if (!cachedVaultDir) cachedVaultDir = await dirPicker({ id: 'chatvault-local-vault', mode: 'readwrite' });
      const res = await saveNoteToLocalVault(cachedVaultDir, filename, mdText, meta.conversationId);
      tabToast(T.vaultSaved(res.filename, res.merged));
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      cachedVaultDir = null;
      downloadTextFile(filename, mdText, doc);
      tabToast(T.vaultFailed);
    }
  });

  openObsBtn.addEventListener('click', async () => {
    setMoreOpen(false);
    const { mdText, filename } = buildTabExportPayload();
    const res = await openInObsidianWithGuard(filename, mdText, {
      openUri(uri) {
        const a = doc.createElement('a');
        a.href = uri;
        doc.body.appendChild(a);
        a.click();
        a.remove();
      },
      copyToClipboard: (txt) => copyTextToClipboard(txt, doc, tab.navigator || navigator),
    });
    if (res.mode === 'uri') tabToast(T.obsidianOpened);
    else tabToast(T.obsidianClipFallback(Math.ceil(res.bytes / 1024)));
  });

  printBtn.addEventListener('click', () => {
    try {
      tidyLayout(root, tab);
      tab.focus();
      tab.print();
    } catch (err) {
      console.error('[AI PDF] detached print failed', err);
    }
  });

  items.forEach((item) => {
    const wrap = elIn('div', 'ai-export-msg');
    const bar = elIn('label', 'ai-export-msg-bar');
    const chk = elIn('input', 'ai-msg-check');
    chk.type = 'checkbox';
    chk.checked = true;
    chk.addEventListener('change', () => {
      if (chk.checked) checked.add(item.key);
      else checked.delete(item.key);
      syncUi();
    });
    const roleCls = item.role === 'user' ? 'ai-role-user' : item.role === 'assistant' ? 'ai-role-asst' : 'ai-role-other';
    const badge = elIn('span', `ai-role-tag ${roleCls}`, item.roleLabel);
    const idxSpan = elIn('span', '', `#${item.idx}`);
    const previewSpan = elIn('span', 'ai-tip', item.previewText);
    previewSpan.style.overflow = 'hidden';
    previewSpan.style.textOverflow = 'ellipsis';
    previewSpan.style.whiteSpace = 'nowrap';
    bar.append(chk, idxSpan, badge, previewSpan);

    const adopted = typeof doc.adoptNode === 'function' ? doc.adoptNode(item.unitEl) : doc.importNode(item.unitEl, true);
    wrap.append(bar, adopted);
    root.append(wrap);
    msgRows.push({ item, wrap, chk });
  });

  paperWrap.append(root);
  doc.body.append(toolbar, paperWrap);

  applyDensity(initialDensity);
  applyPreset(preset);
  applyReasoning(reasoningMode);
  syncUi();
  try { tab.focus(); } catch (_) {}

  if (opts.autoPrint) {
    Promise.all(linkWaits)
      .then(() => waitAssets(root, doc))
      .then(() => {
        tidyLayout(root, tab);
        const raf = typeof tab.requestAnimationFrame === 'function' ? tab.requestAnimationFrame.bind(tab) : requestAnimationFrame;
        raf(() => {
          raf(() => {
            setTimeout(() => {
              try {
                tab.focus();
                tab.print();
              } catch (err) {
                console.error('[AI PDF] detached auto-print failed', err);
              }
            }, 120);
          });
        });
      })
      .catch(() => {});
  }
}

export function openPureCssBlobTab(items, hostStyles, title, initialDensity, opts = {}) {
  const linkTags = hostStyles.links
    .map(({ href, media }) => `<link rel="stylesheet" href="${escapeHtml(href)}"${media ? ` media="${escapeHtml(media)}"` : ''}>`)
    .join('\n');
  const styleTags = hostStyles.styles
    .map((cssTxt) => `<style>${cssTxt.replace(/<\/style>/gi, '<\\/style>')}</style>`)
    .join('\n');
  const meta = collectExportMetadata(opts.tags || []);
  const allMd = assembleDetachedMarkdown(items, null, {
    preset: opts.preset,
    reasoningMode: opts.reasoningMode,
    tags: opts.tags,
    meta,
  });
  const dlFilename = resolveExportFilename(items, meta);
  const mdHref = `data:text/markdown;charset=utf-8,${encodeURIComponent(allMd)}`;
  const htmlClass = CFG.FORCE_LIGHT ? 'light' : (document.documentElement.className || '');

  const headerHtml = CFG.SHOW_HEADER
    ? `<div class="ai-doc-header"><div class="ai-doc-title">${escapeHtml(resolveExportTitle())}</div><div class="ai-doc-meta">${escapeHtml(CFG.SHOW_URL ? `${new Date().toLocaleString()}  ·  ${location.href}` : new Date().toLocaleString())}</div></div>`
    : '';

  const initialReasoning = isValidReasoningMode(opts.reasoningMode) ? opts.reasoningMode : loadReasoningMode();
  const messagesHtml = items.map((item) => {
    syncThinkingDetailsState(item.unitEl, initialReasoning);
    const roleCls = item.role === 'user' ? 'ai-role-user' : item.role === 'assistant' ? 'ai-role-asst' : 'ai-role-other';
    return `<div class="ai-export-msg"><label class="ai-export-msg-bar"><input type="checkbox" class="ai-msg-check" checked><span>#${item.idx}</span><span class="ai-role-tag ${roleCls}">${escapeHtml(item.roleLabel)}</span><span class="ai-tip">${escapeHtml(item.previewText)}</span></label>${item.unitEl.outerHTML}</div>`;
  }).join('\n');

  const densityRadios = [
    ['compact', T.densityCompact, '13px'],
    ['standard', T.densityStandard, '14px'],
    ['comfortable', T.densityComfortable, '16px'],
  ].map(([key, label, pxHint]) =>
    `<input type="radio" name="ai-density" id="ai-d-${key}"${key === initialDensity ? ' checked' : ''}><label for="ai-d-${key}">${escapeHtml(label)} ${pxHint}</label>`
  ).join('');

  const uiTheme = resolveEffectiveTheme(loadUiTheme(), document);
  const shieldIconHtml = createIcon('shield', 13, document).outerHTML;
  const dlIconHtml = createIcon('download', 14, document).outerHTML;
  const printIconHtml = createIcon('print', 14, document).outerHTML;

  const html = `<!DOCTYPE html>
<html class="${escapeHtml(htmlClass)}" data-theme="light">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
${linkTags}
${styleTags}
<style>${buildDetachedPreviewCss(hostStyles.baseFontFamily, initialDensity)}</style>
</head>
<body data-cv-theme="${escapeHtml(uiTheme)}">
<div class="ai-export-toolbar">
  <div class="ai-tb-row">
    <span class="ai-safe-badge">${shieldIconHtml}<span>${escapeHtml(T.safeBadge)}</span></span>
    <span class="ai-tip">${escapeHtml(T.safeReadOnlyTip)} ${escapeHtml(T.popupHint)}</span>
  </div>
  <div class="ai-tb-row">
    <span class="ai-tip">${escapeHtml(T.densityLabel)}</span>
    <div class="ai-seg">${densityRadios}</div>
    <span style="flex:1"></span>
    <a class="ai-btn" download="${escapeHtml(dlFilename)}" href="${mdHref}">${dlIconHtml}<span>${escapeHtml(T.dlMd)}</span></a>
    <span class="ai-btn ai-btn-primary">${printIconHtml}<span>${escapeHtml(T.ctrlPBtn)}</span></span>
  </div>
</div>
<div class="ai-paper-wrap">
  <div id="${ROOT_ID}" data-ai-site="${escapeHtml(SITE_KEY)}" data-ai-reasoning="${escapeHtml(initialReasoning)}">
    ${headerHtml}
    ${messagesHtml}
  </div>
</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  let opened = false;
  try {
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(blobUrl, { active: true, insert: true });
      opened = true;
    }
  } catch (_) {}
  if (!opened) {
    try {
      const w = window.open(blobUrl, '_blank');
      if (w) opened = true;
    } catch (_) {}
  }
  if (!opened) alert(T.openTabFail);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
}

export function openDetachedExportTab(storeMap, opts = {}) {
  const selected = opts.selected instanceof Set ? opts.selected : null;
  const items = buildDetachedItems(storeMap, selected);
  if (!items.length) return;
  const hostStyles = collectHostStyles();
  const title = safeTitle(resolveExportTitle());
  const initialDensity = isValidDensity(opts.density) ? opts.density : loadPrintDensity();

  let tab = opts.preOpenedTab || null;
  if (!tab) {
    try { tab = window.open('', '_blank'); } catch (_) {}
  }
  if (tab && tab.document && tab.document.head && tab.document.body) {
    openInteractiveDetachedTab(tab, items, hostStyles, title, initialDensity, {
      autoPrint: !!opts.autoPrint,
      preset: opts.preset,
      reasoningMode: opts.reasoningMode,
      tags: opts.tags,
    });
  } else {
    openPureCssBlobTab(items, hostStyles, title, initialDensity, {
      preset: opts.preset,
      reasoningMode: opts.reasoningMode,
      tags: opts.tags,
    });
  }
}
