export const CFG = {
  SHOW_HEADER: true,
  SHOW_URL: false,
  FORCE_LIGHT: true,
  EXPAND_THINKING: false,
  PRINT_DENSITY: 'standard',
  EXPORT_MODE: 'pdf',
  MARKDOWN_DEST: 'md',
  EXPORT_PRESET: 'standard',
  REASONING_MODE: 'collapsed',
  IMG_TIMEOUT: 10000,
  SCAN_ALL: true,
  SCAN_WAIT: 1500,
  FLOATING_FALLBACK: true,
  FORCE_SAFE_MODE: false,
  UI_THEME: 'auto',
  SAFE_FLOATING_TRIGGER: false,
};

export const PRINT_DENSITY_KEY = 'ai_pdf_print_density';
export const CUSTOM_RULES_KEY = 'chatvault_custom_site_rules';
export const EXPORT_MODE_KEY = 'chatvault_export_mode';
export const MARKDOWN_DEST_KEY = 'chatvault_md_dest';
export const EXPORT_PRESET_KEY = 'chatvault_export_preset';
export const REASONING_MODE_KEY = 'chatvault_reasoning_mode';
export const UI_THEME_KEY = 'chatvault_ui_theme';
export const SAFE_FLOATING_TRIGGER_KEY = 'chatvault_safe_floating_trigger';

export const DENSITY_CYCLE = ['standard', 'compact', 'comfortable'];
export const EXPORT_MODES = ['pdf', 'markdown', 'context'];
export const MARKDOWN_DESTS = ['md', 'vault', 'download-md', 'obsidian'];
export const EXPORT_PRESETS = ['standard', 'obsidian', 'logseq', 'notion'];
export const REASONING_MODES = ['collapsed', 'expanded', 'omit'];
export const UI_THEMES = ['auto', 'light', 'dark'];
export const OBSIDIAN_URI_MAX_BYTES = 12 * 1024;
export const OBSIDIAN_URI_MAX_CHARS = 4000;

export const MARK = 'data-ai-pdf-btn';
export const ROOT_ID = 'ai-pdf-print-root';

export const COPY_RE = /copy|复制|複製|コピー/i;
export const THINK_RE = /^(思考|已深度思考|已思考|thought|reasoned|thinking|顯示思考過程)/i;
export const ROLE_PREFIX_RE = /^(?:(?:You said|你说|你說|你說了|Gemini said|Gemini 说|Gemini 說|Gemini 說了)\s*[:：]?\s*|(?:ChatGPT said|ChatGPT 说|ChatGPT 說)\s*[:：]?\s*(?:ChatGPT\s*)?)+/i;
export const BTN_ALL_SEL = 'button, [role="button"], .ds-icon-button';

let memPrintDensity = CFG.PRINT_DENSITY;
let memExportMode = CFG.EXPORT_MODE;
let memMarkdownDest = CFG.MARKDOWN_DEST;
let memExportPreset = CFG.EXPORT_PRESET;
let memReasoningMode = CFG.REASONING_MODE;
let memUiTheme = CFG.UI_THEME;
let memSafeFloatingTrigger = CFG.SAFE_FLOATING_TRIGGER;

export const PRINT_DENSITIES = {
  compact: {
    fontPx: 13, lineHeight: 1.45, bodyLineHeight: 1.48,
    h1Ratio: 1.35, h2Ratio: 1.2, h3Ratio: 1.1,
    codePx: 11.5, tablePx: 11.5, cellPad: '3px 5px', pageMargin: '10mm',
    pMargin: '0.35em 0', headingMargin: '0.75em 0 0.3em',
    listMargin: '0.3em 0', liMargin: '0.15em 0',
    headerTitlePx: 17, headerMetaPx: 11,
  },
  standard: {
    fontPx: 14, lineHeight: 1.55, bodyLineHeight: 1.58,
    h1Ratio: 1.4, h2Ratio: 1.25, h3Ratio: 1.12,
    codePx: 12, tablePx: 12.5, cellPad: '4px 6px', pageMargin: '12mm',
    pMargin: '0.45em 0', headingMargin: '0.9em 0 0.35em',
    listMargin: '0.4em 0', liMargin: '0.2em 0',
    headerTitlePx: 18, headerMetaPx: 11.5,
  },
  comfortable: {
    fontPx: 16, lineHeight: 1.62, bodyLineHeight: 1.65,
    h1Ratio: 1.45, h2Ratio: 1.28, h3Ratio: 1.15,
    codePx: 14, tablePx: 14, cellPad: '5px 7px', pageMargin: '12mm',
    pMargin: '0.55em 0', headingMargin: '1em 0 0.45em',
    listMargin: '0.5em 0', liMargin: '0.25em 0',
    headerTitlePx: 20, headerMetaPx: 12.5,
  },
};

export function isValidDensity(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(PRINT_DENSITIES, key);
}

export function loadPrintDensity() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(PRINT_DENSITY_KEY, '');
      if (isValidDensity(gmVal)) {
        memPrintDensity = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return isValidDensity(memPrintDensity) ? memPrintDensity : CFG.PRINT_DENSITY;
}

export function savePrintDensity(key) {
  if (!isValidDensity(key)) return;
  memPrintDensity = key;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(PRINT_DENSITY_KEY, key);
  } catch (_) {}
}

export function isValidExportMode(key) {
  return typeof key === 'string' && EXPORT_MODES.includes(key);
}

export function loadExportMode() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(EXPORT_MODE_KEY, '');
      if (isValidExportMode(gmVal)) {
        memExportMode = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return isValidExportMode(memExportMode) ? memExportMode : CFG.EXPORT_MODE;
}

export function saveExportMode(key) {
  if (!isValidExportMode(key)) return;
  memExportMode = key;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(EXPORT_MODE_KEY, key);
  } catch (_) {}
}

export function isValidMarkdownDest(key) {
  return typeof key === 'string' && MARKDOWN_DESTS.includes(key);
}

export function loadMarkdownDest() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(MARKDOWN_DEST_KEY, '');
      if (isValidMarkdownDest(gmVal)) {
        memMarkdownDest = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return isValidMarkdownDest(memMarkdownDest) ? memMarkdownDest : CFG.MARKDOWN_DEST;
}

export function saveMarkdownDest(key) {
  if (!isValidMarkdownDest(key)) return;
  memMarkdownDest = key;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(MARKDOWN_DEST_KEY, key);
  } catch (_) {}
}

export function isValidExportPreset(key) {
  return typeof key === 'string' && EXPORT_PRESETS.includes(key);
}

export function loadExportPreset() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(EXPORT_PRESET_KEY, '');
      if (isValidExportPreset(gmVal)) {
        memExportPreset = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return isValidExportPreset(memExportPreset) ? memExportPreset : CFG.EXPORT_PRESET;
}

export function saveExportPreset(key) {
  if (!isValidExportPreset(key)) return;
  memExportPreset = key;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(EXPORT_PRESET_KEY, key);
  } catch (_) {}
}

export function isValidReasoningMode(key) {
  return typeof key === 'string' && REASONING_MODES.includes(key);
}

export function loadReasoningMode() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(REASONING_MODE_KEY, '');
      if (isValidReasoningMode(gmVal)) {
        memReasoningMode = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return isValidReasoningMode(memReasoningMode) ? memReasoningMode : CFG.REASONING_MODE;
}

export function saveReasoningMode(key) {
  if (!isValidReasoningMode(key)) return;
  memReasoningMode = key;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(REASONING_MODE_KEY, key);
  } catch (_) {}
}

export function isValidUiTheme(key) {
  return typeof key === 'string' && UI_THEMES.includes(key);
}

export function loadUiTheme() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(UI_THEME_KEY, '');
      if (isValidUiTheme(gmVal)) {
        memUiTheme = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return isValidUiTheme(memUiTheme) ? memUiTheme : CFG.UI_THEME;
}

export function saveUiTheme(key) {
  if (!isValidUiTheme(key)) return;
  memUiTheme = key;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(UI_THEME_KEY, key);
  } catch (_) {}
}

export function loadSafeFloatingTrigger() {
  try {
    if (typeof GM_getValue === 'function') {
      const gmVal = GM_getValue(SAFE_FLOATING_TRIGGER_KEY, null);
      if (typeof gmVal === 'boolean') {
        memSafeFloatingTrigger = gmVal;
        return gmVal;
      }
    }
  } catch (_) {}
  return !!memSafeFloatingTrigger;
}

export function saveSafeFloatingTrigger(enabled) {
  const next = !!enabled;
  memSafeFloatingTrigger = next;
  try {
    if (typeof GM_setValue === 'function') GM_setValue(SAFE_FLOATING_TRIGGER_KEY, next);
  } catch (_) {}
}

export function getPrintProfile(densityKey) {
  return PRINT_DENSITIES[densityKey] || PRINT_DENSITIES[CFG.PRINT_DENSITY];
}

export function canvasToDataUrl(cvs) {
  try {
    const webp = cvs.toDataURL('image/webp', 0.9);
    if (webp && webp.startsWith('data:image/webp')) return webp;
  } catch (_) {}
  return cvs.toDataURL('image/png');
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
