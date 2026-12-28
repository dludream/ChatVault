import { CFG } from './config.js';
import { createMessages, isZhLocale } from './i18n.js';
import { loadCustomRules, resolveSiteAdapter } from './adapters.js';

export const CUSTOM_RULES = loadCustomRules();
export const SITE = resolveSiteAdapter(BUILTIN_ADAPTERS, CUSTOM_RULES, location.href, location.hostname);
export const SITE_KEY = SITE.id;
export const HOOKS = SITE.hooks || {};
export const SAFE_MODE = !!(CFG.FORCE_SAFE_MODE || SITE.safeMode);

export const zh = isZhLocale();
export const T = createMessages(SITE.name, zh);
export let T0 = Date.now();

export function resetMountTimestamp() {
  T0 = Date.now();
}
