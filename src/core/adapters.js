import { CUSTOM_RULES_KEY } from './config.js';

export const REQUIRED_ADAPTER_STRINGS = [
  'id',
  'name',
  'transcriptSel',
  'turnSel',
  'unitSel',
  'userSel',
  'asstSel',
  'guardSel',
];

export const KNOWN_HOOK_NAMES = [
  'onCleanup',
  'findCopyButtons',
  'isCodeCopyButton',
  'isUserCopyButton',
  'cleanCodeCopyButton',
  'isExplicitActionBar',
  'isProtectedButton',
  'onGrabTurn',
  'prepareClone',
  'hasPendingRender',
  'hasVirtualizedList',
  'extractTurnIndex',
  'cleanExtra',
  'inferRole',
  'getTurnId',
  'customTurns',
  'extractModel',
  'extractConversationId',
  'extractThinking',
  'extractTitle',
];

let memCustomRules = [];

export function validateAdapterContract(adapter, opts = {}) {
  const errors = [];
  const isCustomRule = !!opts.isCustomRule;

  if (!adapter || typeof adapter !== 'object' || Array.isArray(adapter)) {
    return { valid: false, errors: ['Adapter must be a non-null object'] };
  }

  for (const field of REQUIRED_ADAPTER_STRINGS) {
    if (typeof adapter[field] !== 'string' || !adapter[field].trim()) {
      errors.push(`Missing or empty required string field: ${field}`);
    }
  }

  if (typeof adapter.id === 'string' && adapter.id.trim() && !/^[a-z0-9][a-z0-9_-]{0,47}$/i.test(adapter.id.trim())) {
    errors.push(`Invalid adapter id "${adapter.id}": must match /^[a-z0-9][a-z0-9_-]{0,47}$/i`);
  }

  if (typeof adapter.safeMode !== 'boolean') {
    errors.push('Field "safeMode" must be a boolean');
  }

  if (!Array.isArray(adapter.matches) || adapter.matches.length === 0) {
    errors.push('Field "matches" must be a non-empty array of URL/host patterns');
  } else {
    adapter.matches.forEach((pat, idx) => {
      if (typeof pat !== 'string' || !pat.trim()) {
        errors.push(`matches[${idx}] must be a non-empty string`);
        return;
      }
      const trimmed = pat.trim();
      if (trimmed === '*://*/*' || trimmed === '<all_urls>') {
        errors.push(`matches[${idx}] disallows wildcard all-sites pattern "${trimmed}"`);
      }
      if (!isCustomRule && !/^https?:\/\/[^/\s]+\/.*/i.test(trimmed)) {
        errors.push(`matches[${idx}] must be an http(s)://<host>/<path> pattern ("${trimmed}")`);
      }
    });
  }

  if (adapter.extraPrintCss !== undefined) {
    if (typeof adapter.extraPrintCss !== 'string') {
      errors.push('Field "extraPrintCss" must be a string when provided');
    } else if (/<\/style|@import\s+url\s*\(/i.test(adapter.extraPrintCss)) {
      errors.push('Field "extraPrintCss" must not contain </style or @import url(');
    }
  }

  if (adapter.hooks !== undefined) {
    if (!adapter.hooks || typeof adapter.hooks !== 'object' || Array.isArray(adapter.hooks)) {
      errors.push('Field "hooks" must be a plain object when provided');
    } else {
      for (const [hookName, hookFn] of Object.entries(adapter.hooks)) {
        if (typeof hookFn !== 'function') {
          errors.push(`hooks.${hookName} must be a function`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function defaultCustomFindCopyButtons(scope) {
  const re = /copy|复制|複製|コピー/i;
  return [...scope.querySelectorAll('button[aria-label], button[title]')].filter((b) =>
    re.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || ''))
  );
}

export function normalizeCustomRule(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const matches = Array.isArray(raw.matches)
    ? raw.matches.map((m) => (typeof m === 'string' ? m.trim() : m))
    : typeof raw.match === 'string' && raw.match.trim()
      ? [raw.match.trim()]
      : [];
  const turnSel = typeof raw.turnSel === 'string' && raw.turnSel.trim()
    ? raw.turnSel.trim()
    : 'article, [data-message-id], [data-turn-id], [class*="message-item"], [class*="chat-item"]';

  return {
    id: typeof raw.id === 'string' ? raw.id.trim() : raw.id,
    name: typeof raw.name === 'string' ? raw.name.trim() : raw.name,
    matches,
    safeMode: typeof raw.safeMode === 'boolean' ? raw.safeMode : false,
    transcriptSel: typeof raw.transcriptSel === 'string' && raw.transcriptSel.trim() ? raw.transcriptSel.trim() : 'main, [role="main"]',
    turnSel,
    unitSel: typeof raw.unitSel === 'string' && raw.unitSel.trim() ? raw.unitSel.trim() : turnSel,
    userSel: typeof raw.userSel === 'string' && raw.userSel.trim() ? raw.userSel.trim() : '[data-message-author-role="user"], [class*="user"]',
    asstSel: typeof raw.asstSel === 'string' && raw.asstSel.trim() ? raw.asstSel.trim() : '[data-message-author-role="assistant"], .markdown, .prose',
    guardSel: typeof raw.guardSel === 'string' && raw.guardSel.trim() ? raw.guardSel.trim() : 'pre, code, .markdown, .prose',
    minRowButtons: Number.isFinite(raw.minRowButtons) ? raw.minRowButtons : 2,
    skipUserButton: raw.skipUserButton !== undefined ? !!raw.skipUserButton : true,
    extraPrintCss: typeof raw.extraPrintCss === 'string' ? raw.extraPrintCss : '',
    isCustomRule: true,
    hooks: {
      findCopyButtons: defaultCustomFindCopyButtons,
    },
  };
}

function serializeCustomRule(rule) {
  return {
    id: rule.id,
    name: rule.name,
    matches: rule.matches,
    safeMode: !!rule.safeMode,
    transcriptSel: rule.transcriptSel,
    turnSel: rule.turnSel,
    unitSel: rule.unitSel,
    userSel: rule.userSel,
    asstSel: rule.asstSel,
    guardSel: rule.guardSel,
  };
}

export function parseCustomRulesJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || '[]'));
  } catch (err) {
    return { ok: false, rules: [], errors: [`Invalid JSON: ${err.message}`] };
  }

  const list = Array.isArray(parsed) ? parsed : [parsed];
  const rules = [];
  const errors = [];

  list.forEach((item, idx) => {
    const normalized = normalizeCustomRule(item);
    const check = validateAdapterContract(normalized, { isCustomRule: true });
    if (!check.valid) {
      check.errors.forEach((e) => errors.push(`Rule #${idx + 1}: ${e}`));
    } else {
      rules.push(normalized);
    }
  });

  return { ok: errors.length === 0, rules, errors };
}

export function loadCustomRules() {
  try {
    if (typeof GM_getValue === 'function') {
      const raw = GM_getValue(CUSTOM_RULES_KEY, '');
      if (typeof raw === 'string' && raw.trim()) {
        const parsed = parseCustomRulesJson(raw);
        if (parsed.ok) {
          memCustomRules = parsed.rules;
          return parsed.rules;
        }
      } else if (Array.isArray(raw)) {
        const parsed = parseCustomRulesJson(JSON.stringify(raw));
        if (parsed.ok) {
          memCustomRules = parsed.rules;
          return parsed.rules;
        }
      }
    }
  } catch (_) {}
  return memCustomRules;
}

export function saveCustomRules(rules) {
  const normalized = (Array.isArray(rules) ? rules : []).map(normalizeCustomRule);
  memCustomRules = normalized;
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(CUSTOM_RULES_KEY, JSON.stringify(normalized.map(serializeCustomRule)));
    }
  } catch (_) {}
  return normalized;
}

function globToRegex(glob) {
  const escaped = String(glob || '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

export function matchUrlPattern(pattern, href, hostname) {
  if (typeof pattern !== 'string' || !pattern.trim()) return false;
  const pat = pattern.trim();
  if (pat === '*://*/*' || pat === '<all_urls>') return false;

  const targetHost = String(hostname || '').toLowerCase();
  const targetHref = String(href || `https://${targetHost}/`);

  if (!/^[a-z]+:\/\//i.test(pat)) {
    return globToRegex(pat).test(targetHost);
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(targetHref);
  } catch (_) {
    parsedUrl = { protocol: 'https:', hostname: targetHost, pathname: '/' };
  }

  const m = pat.match(/^(https?|\*):\/\/([^/]+)(\/.*)?$/i);
  if (!m) return globToRegex(pat).test(targetHref);

  const [, schemePat, hostPat, pathPat = '/*'] = m;
  const scheme = (parsedUrl.protocol || 'https:').replace(/:$/, '').toLowerCase();
  if (schemePat !== '*' && schemePat.toLowerCase() !== scheme) return false;

  const actualHost = (parsedUrl.hostname || targetHost).toLowerCase();
  if (hostPat.startsWith('*.')) {
    const base = hostPat.slice(2).toLowerCase();
    if (actualHost !== base && !actualHost.endsWith('.' + base)) return false;
  } else if (!globToRegex(hostPat).test(actualHost)) {
    return false;
  }

  const actualPath = (parsedUrl.pathname || '/') + (parsedUrl.search || '');
  return globToRegex(pathPat).test(actualPath) || globToRegex(pathPat).test(parsedUrl.pathname || '/');
}

export function resolveSiteAdapter(builtinAdapters, customRules, href, hostname) {
  const safeHref = href || `https://${hostname || ''}/`;
  const customMatch = (customRules || []).find(
    (rule) => Array.isArray(rule.matches) && rule.matches.some((pat) => matchUrlPattern(pat, safeHref, hostname))
  );
  if (customMatch) return customMatch;

  const specificMatch = (builtinAdapters || []).find(
    (adapter) =>
      adapter.id !== 'generic' &&
      Array.isArray(adapter.matches) &&
      adapter.matches.some((pat) => matchUrlPattern(pat, safeHref, hostname))
  );
  if (specificMatch) return specificMatch;

  return (builtinAdapters || []).find((a) => a.id === 'generic') || (builtinAdapters || [])[0];
}

export function callHook(hooks, name, fallback, ...args) {
  if (!hooks || typeof hooks[name] !== 'function') return fallback;
  try {
    return hooks[name](...args);
  } catch (err) {
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn(`[ChatVault] Adapter hook "${name}" failed:`, err);
    }
    return fallback;
  }
}

export function safeExtractConversationId(hooks, url, doc) {
  const val = callHook(hooks, 'extractConversationId', '', url, doc);
  return typeof val === 'string' ? val.trim() : '';
}

export function safeExtractModel(hooks, doc, scope) {
  const val = callHook(hooks, 'extractModel', '', doc, scope);
  return typeof val === 'string' ? val.trim() : '';
}

export function safeExtractTitle(hooks, doc, siteName) {
  const val = callHook(hooks, 'extractTitle', '', doc, siteName);
  if (typeof val === 'string' && val.trim()) return val.trim();
  return ((doc && doc.title) || siteName || '').trim();
}

export function safeExtractThinking(hooks, el) {
  const val = callHook(hooks, 'extractThinking', null, el);
  if (Array.isArray(val)) return val;
  if (!el || typeof el.querySelectorAll !== 'function') return [];
  const results = [];
  el.querySelectorAll('[class*="thought"], [class*="reasoning"], details').forEach((node) => {
    const text = (node.textContent || '').trim();
    const collapsed = node.tagName && node.tagName.toLowerCase() === 'details'
      ? !node.hasAttribute('open')
      : !!node.querySelector('[aria-expanded="false"]');
    if (text || collapsed) results.push({ text, collapsed, el: node });
  });
  return results;
}
