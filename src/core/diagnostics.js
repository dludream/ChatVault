import { BTN_ALL_SEL, MARK, loadPrintDensity } from './config.js';
import { safeExtractConversationId, safeExtractModel } from './adapters.js';
import { HOOKS, SAFE_MODE, SITE, SITE_KEY } from './runtime.js';
import { getActiveScope, isVisibleEl } from './dom.js';
import { findScroller, readTurns } from './capture.js';
import { copyButtons, diagnoseActionBar, isUserButton } from './inline-ui.js';

export function chainOf(el, max) {
  const out = [];
  for (let e = el; e && e !== document.body && out.length < max; e = e.parentElement) {
    const attrs = [...e.attributes]
      .filter((a) => a.name !== 'style')
      .map((a) => a.name + '="' + a.value.slice(0, 45) + '"')
      .join(' ');
    out.push(
      e.tagName.toLowerCase() +
      (attrs ? ' ' + attrs : '') +
      ' [btns:' + e.querySelectorAll(BTN_ALL_SEL).length + ', vis:' + isVisibleEl(e) + ']'
    );
  }
  return out.join('\n  ↑ ');
}

export function classifyCopyButton(copy) {
  const isCodeCopy = typeof HOOKS.isCodeCopyButton === 'function'
    ? !!HOOKS.isCodeCopyButton(copy)
    : !!copy.closest('pre, code');
  if (isCodeCopy) return 'skip:code-or-block';
  if (isUserButton(copy)) return 'skip:user';
  const diag = diagnoseActionBar(copy);
  if (!diag.loc) return `skip:actionBar(${diag.reason})`;
  if (diag.loc.row.querySelector('[' + MARK + ']')) return 'injected';
  return 'ready';
}

export function inferSiteId(hostname) {
  const clean = String(hostname || 'custom-site').toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.').filter((p) => p && !['com', 'cn', 'ai', 'io', 'org', 'net', 'app', 'dev', 'internal', 'local', 'corp'].includes(p));
  const raw = parts[parts.length - 1] || clean.split('.')[0] || 'custom-site';
  const sanitized = raw.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return sanitized || 'custom-site';
}

function escapeCssToken(s) {
  return String(s || '').replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
}

export function inferSelectorForEl(el) {
  if (!el || el.nodeType !== 1) return '';
  const tag = el.tagName ? el.tagName.toLowerCase() : '';

  const testId = el.getAttribute('data-testid') || el.getAttribute('data-test-id') || '';
  if (testId) {
    const attrName = el.hasAttribute('data-testid') ? 'data-testid' : 'data-test-id';
    const stripped = testId.replace(/-\d+$/, '');
    if (stripped !== testId && stripped) return `[${attrName}^="${stripped}-"]`;
    return `[${attrName}="${testId}"]`;
  }

  for (const attr of ['data-turn-key', 'data-turn-id', 'data-message-id', 'data-virtual-list-item-key', 'data-content-search-unit-key']) {
    if (el.hasAttribute(attr)) return `[${attr}]`;
  }

  const role = el.getAttribute('data-message-author-role') || el.getAttribute('data-role') || '';
  if (role) {
    const attrName = el.hasAttribute('data-message-author-role') ? 'data-message-author-role' : 'data-role';
    return `[${attrName}="${role}"]`;
  }

  if (tag.includes('-')) return tag;

  const classes = (el.className && typeof el.className === 'string' ? el.className : '')
    .split(/\s+/)
    .filter((c) => c && c.length >= 3 && !/^(flex|grid|block|inline|relative|absolute|fixed|w-|h-|p-|px-|py-|m-|mx-|my-|text-|bg-|border)/.test(c));
  if (classes.length) {
    const semantic = classes.find((c) => /turn|msg|message|chat|item|markdown|prose|transcript|thread|bubble|user|assistant|response/i.test(c)) || classes[0];
    return `.${escapeCssToken(semantic)}`;
  }

  if (el.id && !/\d{4,}/.test(el.id)) return `#${escapeCssToken(el.id)}`;
  return tag || 'div';
}

function inferRepeatingTurnSel(scope, copies) {
  if (!scope || typeof scope.querySelectorAll !== 'function') return 'article, [data-message-id], [data-turn-id]';

  for (const btn of copies) {
    let cur = btn.parentElement;
    while (cur && cur !== scope && cur !== document.body) {
      const parent = cur.parentElement;
      if (parent && parent.children && parent.children.length >= 2) {
        const curSel = inferSelectorForEl(cur);
        if (curSel && curSel !== 'div') {
          try {
            const matches = [...parent.children].filter((c) => c.matches(curSel));
            if (matches.length >= 2) return curSel;
          } catch (_) {}
        }
      }
      cur = parent;
    }
  }

  const children = [...(scope.children || [])].filter((c) => (c.textContent || '').trim().length > 0);
  if (children.length >= 2) {
    const counts = new Map();
    children.forEach((c) => {
      const sel = inferSelectorForEl(c);
      if (sel && sel !== 'div') counts.set(sel, (counts.get(sel) || 0) + 1);
    });
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= 2) return best[0];
  }

  return 'article, [data-message-id], [data-turn-id], [class*="message-item"], [class*="chat-item"]';
}

export function generateAdapterSkeleton(doc = document, loc = location, scope = null, sc = null, copies = []) {
  const safeHref = (loc && loc.href) || 'https://example.com/';
  let parsedUrl = null;
  try {
    parsedUrl = new URL(safeHref);
  } catch (_) {}

  const hostname = (loc && loc.hostname) || (parsedUrl && parsedUrl.hostname) || 'example.com';
  const origin = (loc && loc.origin && loc.origin !== 'null')
    ? loc.origin
    : (parsedUrl ? `${parsedUrl.protocol}//${parsedUrl.host}` : `https://${hostname}`);
  const pathname = (loc && loc.pathname) || (parsedUrl ? parsedUrl.pathname : '/');

  const id = inferSiteId(hostname);
  const name = id.charAt(0).toUpperCase() + id.slice(1);
  const activeScope = scope && scope !== doc ? scope : null;

  const transcriptSel = activeScope
    ? `${inferSelectorForEl(activeScope)}, main, [role="main"]`
    : sc && sc !== doc.documentElement && sc !== doc.body
      ? `${inferSelectorForEl(sc)}, main, [role="main"]`
      : 'main, [role="main"]';

  const turnSel = inferRepeatingTurnSel(activeScope || doc.body, copies);
  const unitSel = '[data-message-author-role], [data-role], .markdown, .prose';
  const userSel = '[data-message-author-role="user"], [data-role="user"], [class*="user"]';
  const asstSel = '[data-message-author-role="assistant"], [data-role="assistant"], .markdown, .prose';
  const guardSel = 'pre, code, .markdown, .prose';

  const convPathMatch = String(pathname).match(/^(\/[a-z_-]+\/)([a-zA-Z0-9_-]{6,})$/i);
  const convIdRegexStr = convPathMatch
    ? `${convPathMatch[1].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([a-zA-Z0-9_-]+)`
    : '\\/(?:c|chat|s)\\/([a-zA-Z0-9_-]+)';

  const rule = {
    id,
    name,
    matches: [`${origin}/*`],
    safeMode: false,
    transcriptSel,
    turnSel,
    unitSel,
    userSel,
    asstSel,
    guardSel,
  };

  const ruleJson = JSON.stringify(rule, null, 2);
  const codeLines = [
    'const adapter = {',
    `  id: ${JSON.stringify(id)},`,
    `  name: ${JSON.stringify(name)},`,
    `  matches: [${JSON.stringify(`${origin}/*`)}],`,
    '  safeMode: false,',
    `  transcriptSel: ${JSON.stringify(transcriptSel)},`,
    `  turnSel: ${JSON.stringify(turnSel)},`,
    `  unitSel: ${JSON.stringify(unitSel)},`,
    `  userSel: ${JSON.stringify(userSel)},`,
    `  asstSel: ${JSON.stringify(asstSel)},`,
    `  guardSel: ${JSON.stringify(guardSel)},`,
    '  minRowButtons: 2,',
    '  skipUserButton: true,',
    "  extraPrintCss: '',",
    '  hooks: {',
    '    findCopyButtons(scope) {',
    '      const re = /copy|复制|複製|コピー/i;',
    "      return [...scope.querySelectorAll('button[aria-label], button[title]')].filter((b) =>",
    "        re.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || ''))",
    '      );',
    '    },',
    '    extractConversationId(url) {',
    `      const m = String(url || '').match(/${convIdRegexStr}/);`,
    "      return m ? m[1] : '';",
    '    },',
    '  },',
    '};',
    '',
    'export ' + 'default adapter;',
  ];

  return { rule, ruleJson, adapterCode: codeLines.join('\n') };
}

export function collectDiagnosticsReport() {
  const version = typeof CHATVAULT_VERSION !== 'undefined' ? CHATVAULT_VERSION : '0.1.0';
  const scope = getActiveScope();
  const q = (s) => {
    try { return [...scope.querySelectorAll(s)].filter(isVisibleEl).length; } catch (_) { return -1; }
  };
  const copies = copyButtons(scope).filter(isVisibleEl);
  const sc = findScroller();
  const classified = copies.map((b) => ({
    btn: b,
    label: b.getAttribute('aria-label') || b.getAttribute('title') || b.getAttribute('data-testid') || 'icon',
    status: classifyCopyButton(b),
  }));
  const copyClassification = {};
  classified.forEach(({ status }) => {
    copyClassification[status] = (copyClassification[status] || 0) + 1;
  });

  const visibleBtns = [...scope.querySelectorAll(BTN_ALL_SEL)]
    .filter(isVisibleEl)
    .map((b) => b.getAttribute('aria-label') || b.getAttribute('title') || b.getAttribute('mattooltip') || b.getAttribute('data-testid') || (b.textContent || '').trim().slice(0, 15))
    .filter(Boolean);

  const statusObj = {
    pluginKey: SITE_KEY,
    site: SITE.name,
    isCustomRule: !!SITE.isCustomRule,
    safeMode: SAFE_MODE,
    url: location.href,
    conversationId: safeExtractConversationId(HOOKS, location.href, document),
    model: safeExtractModel(HOOKS, document, scope),
    printDensity: loadPrintDensity(),
    hasFab: !!document.getElementById('ai-pdf-fab'),
    activeScope: scope === document ? 'document' : `${scope.tagName.toLowerCase()} (${Math.round(scope.getBoundingClientRect().width)}x${Math.round(scope.getBoundingClientRect().height)})`,
    turnsFound: readTurns().turns.length,
    unitsFound: q(SITE.unitSel),
    copyButtons: copies.length,
    copyClassification,
    injectedButtons: q('[' + MARK + ']'),
    scroller: sc ? `${sc.tagName.toLowerCase()}.${(sc.className || '').toString().slice(0, 30)} (${sc.clientHeight}/${sc.scrollHeight})` : '未找到',
  };

  const skeleton = generateAdapterSkeleton(document, location, scope, sc, copies);

  const msgCandidates = classified.filter((c) => c.status !== 'skip:code-or-block' && c.status !== 'skip:user');
  const ordered = msgCandidates.length ? [...msgCandidates, ...classified.filter((c) => !msgCandidates.includes(c))] : classified;
  const targets = ordered.length
    ? ordered
    : [...scope.querySelectorAll(BTN_ALL_SEL)].filter(isVisibleEl).map((btn) => ({
        btn,
        label: btn.getAttribute('aria-label') || btn.getAttribute('title') || (btn.textContent || '').trim().slice(0, 12) || 'icon',
        status: 'fallback-btn',
      }));

  return {
    version,
    status: statusObj,
    visibleBtns: [...new Set(visibleBtns)].slice(0, 30),
    targets: targets.slice(0, 3),
    skeleton,
  };
}

export function dumpDebug() {
  const { version, status: statusObj, visibleBtns, targets, skeleton } = collectDiagnosticsReport();

  console.group(`[ChatVault] Diagnostic Report (v${version} - ${SITE.name})`);
  console.log('Status:\n' + JSON.stringify(statusObj, null, 2));
  console.log('Visible button labels:', JSON.stringify(visibleBtns));

  targets.forEach(({ btn, label, status }, i) => {
    console.log(`Target button #${i} (${label}) [${status}] ancestor chain:\n  ${chainOf(btn, 8)}`);
  });

  console.log(`--- Ready-to-paste Site Adapter skeleton (src/adapters/${skeleton.rule.id}.js) ---\n${skeleton.adapterCode}`);
  console.log(`--- Ready-to-paste Custom Site Rule JSON ---\n${skeleton.ruleJson}`);
  console.groupEnd();

  return { status: statusObj, skeleton };
}
