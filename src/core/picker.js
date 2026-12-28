import {
  isValidExportMode,
  isValidExportPreset,
  isValidMarkdownDest,
  isValidReasoningMode,
  isValidUiTheme,
  loadExportMode,
  loadExportPreset,
  loadMarkdownDest,
  loadPrintDensity,
  loadReasoningMode,
  loadSafeFloatingTrigger,
  loadUiTheme,
  saveExportMode,
  saveExportPreset,
  saveMarkdownDest,
  savePrintDensity,
  saveReasoningMode,
  saveSafeFloatingTrigger,
  saveUiTheme,
} from './config.js';
import { loadCustomRules, parseCustomRulesJson, saveCustomRules } from './adapters.js';
import { parseTagInput } from './knowledge-export.js';
import { SAFE_MODE, SITE, SITE_KEY, T } from './runtime.js';
import { copyTextToClipboard, h } from './dom.js';
import { buildPanelStylesCss, createIcon, resolveEffectiveTheme } from './ui-theme.js';
import { collectDiagnosticsReport, dumpDebug, generateAdapterSkeleton } from './diagnostics.js';

const ABOUT_REPO_URL = 'https://github.com/dludream/ChatVault';
const ABOUT_ISSUES_URL = 'https://github.com/dludream/ChatVault/issues';
const ABOUT_EMAIL = 'admin@zhicuo.net';

let activePanelCloser = null;

export function isPanelOpen() {
  return typeof activePanelCloser === 'function';
}

export function closeActivePanel() {
  if (typeof activePanelCloser === 'function') {
    activePanelCloser(null);
    return true;
  }
  return false;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function createSegGroup(labelText, items, attrName, getVal, onSelect) {
  const group = el('div', 'cv-seg-group');
  group.append(el('span', 'cv-seg-label', labelText));
  const seg = el('div', 'cv-seg');
  const btns = [];
  const paintSeg = () => {
    const cur = getVal();
    btns.forEach(({ key, btn }) => {
      const active = key === cur;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };
  items.forEach(([key, label, tip]) => {
    const b = el('button', '', label);
    b.type = 'button';
    b.setAttribute(attrName, key);
    if (tip) b.title = tip;
    b.onclick = () => {
      onSelect(key);
      paintSeg();
    };
    btns.push({ key, btn: b });
    seg.append(b);
  });
  group.append(seg);
  paintSeg();
  return { group, paintSeg };
}

function setBtnContent(btn, iconName, text, iconSize = 14) {
  btn.textContent = '';
  if (iconName) btn.appendChild(createIcon(iconName, iconSize, document));
  btn.appendChild(el('span', '', text));
}

export function showPicker(entries, customTitle, opts = {}) {
  if (typeof activePanelCloser === 'function') {
    activePanelCloser(null);
  }

  return new Promise((resolve) => {
    const listEntries = Array.isArray(entries) ? entries : [];
    const checked = new Set(listEntries.map((e) => e.key));
    const isEmpty = listEntries.length === 0;
    const isCompact = listEntries.length <= 2;

    let density = loadPrintDensity();
    let exportMode = loadExportMode();
    let mdDest = loadMarkdownDest();
    let preset = loadExportPreset();
    let reasoningMode = loadReasoningMode();
    let uiThemePref = loadUiTheme();
    let lastIdx = -1;
    let keyword = '';
    let isDragging = false;
    let dragTargetState = true;
    let activeTab = opts.initialTab || 'export';
    let latestReport = null;

    const shadowHost = document.createElement('div');
    shadowHost.setAttribute('data-chatvault-panel', '1');
    shadowHost.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;margin:0;padding:0;border:0;background:transparent';
    let mountRoot = shadowHost;
    try {
      mountRoot = shadowHost.attachShadow({ mode: 'closed' });
      const styleEl = document.createElement('style');
      styleEl.textContent = buildPanelStylesCss();
      mountRoot.appendChild(styleEl);
    } catch (_) {
      mountRoot = shadowHost;
    }

    const mask = el('div', 'cv-mask');
    const applyResolvedTheme = () => {
      const effective = resolveEffectiveTheme(uiThemePref, document);
      shadowHost.setAttribute('data-cv-theme', effective);
      mask.setAttribute('data-cv-theme', effective);
      if (typeof opts.onThemeChange === 'function') opts.onThemeChange(effective);
    };
    applyResolvedTheme();

    const panel = el('div', 'cv-panel');

    /* --- Header --- */
    const header = el('div', 'cv-header');
    const brand = el('div', 'cv-brand');
    const brandMark = el('div', 'cv-brand-mark');
    brandMark.appendChild(createIcon('brand', 16, document));
    const brandName = el('span', 'cv-brand-name', 'ChatVault');
    const sitePill = el('span', 'cv-site-pill');
    if (SAFE_MODE) {
      const dot = el('span', 'cv-safe-dot');
      dot.title = T.safeReadOnlyTip;
      sitePill.appendChild(dot);
    }
    sitePill.appendChild(el('span', '', SITE.name));
    brand.append(brandMark, brandName, sitePill);

    const nav = el('div', 'cv-nav');
    nav.setAttribute('role', 'tablist');
    const navBtns = [];
    [
      ['export', T.tabExport, 'export'],
      ['diagnostics', T.tabDiagnostics, 'diagnostics'],
      ['rules', T.tabRules, 'rules'],
    ].forEach(([key, label, icon]) => {
      const b = el('button', 'cv-nav-btn');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-cv-tab', key);
      setBtnContent(b, icon, label, 14);
      navBtns.push({ key, btn: b });
      nav.appendChild(b);
    });

    const copyDoc = SAFE_MODE ? null : document;
    const copyContainer = SAFE_MODE ? null : document.body;

    const headerActions = el('div', 'cv-header-actions');
    const aboutBtn = el('button', 'cv-icon-btn');
    aboutBtn.type = 'button';
    aboutBtn.title = T.aboutTitle;
    aboutBtn.setAttribute('aria-label', T.aboutTitle);
    aboutBtn.setAttribute('aria-expanded', 'false');
    aboutBtn.setAttribute('data-cv-about-btn', '1');
    aboutBtn.appendChild(createIcon('info', 16, document));

    const settingsBtn = el('button', 'cv-icon-btn');
    settingsBtn.type = 'button';
    settingsBtn.title = T.settingsTitle;
    settingsBtn.setAttribute('aria-label', T.settingsTitle);
    settingsBtn.setAttribute('aria-expanded', 'false');
    settingsBtn.setAttribute('data-cv-settings-btn', '1');
    settingsBtn.appendChild(createIcon('settings', 16, document));

    const closeBtn = el('button', 'cv-icon-btn');
    closeBtn.type = 'button';
    closeBtn.title = T.cancel;
    closeBtn.setAttribute('aria-label', T.cancel);
    closeBtn.setAttribute('data-cv-close', '1');
    closeBtn.appendChild(createIcon('close', 16, document));
    headerActions.append(aboutBtn, settingsBtn, closeBtn);

    /* --- Settings Popover --- */
    const popover = el('div', 'cv-popover');
    popover.setAttribute('data-cv-settings-popover', '1');
    popover.appendChild(el('div', 'cv-pop-title', T.settingsTitle));

    const themeSeg = createSegGroup(
      T.themeLabel,
      [
        ['auto', T.themeAuto],
        ['light', T.themeLight],
        ['dark', T.themeDark],
      ],
      'data-ai-theme',
      () => uiThemePref,
      (k) => {
        if (!isValidUiTheme(k)) return;
        uiThemePref = k;
        saveUiTheme(k);
        applyResolvedTheme();
      }
    );
    const themeRow = el('div', 'cv-pop-row');
    themeRow.appendChild(themeSeg.group);
    popover.appendChild(themeRow);

    if (SAFE_MODE) {
      const floatWrap = el('div');
      const floatRow = el('div', 'cv-pop-row');
      floatRow.appendChild(el('span', 'cv-pop-label', T.floatingTriggerLabel));
      const floatSwitch = el('button', 'cv-switch');
      floatSwitch.type = 'button';
      floatSwitch.setAttribute('role', 'switch');
      floatSwitch.setAttribute('data-cv-floating-toggle', '1');
      let floatOn = loadSafeFloatingTrigger();
      floatSwitch.setAttribute('aria-checked', floatOn ? 'true' : 'false');
      floatSwitch.onclick = () => {
        floatOn = !loadSafeFloatingTrigger();
        saveSafeFloatingTrigger(floatOn);
        floatSwitch.setAttribute('aria-checked', floatOn ? 'true' : 'false');
        if (typeof opts.onToggleFloatingTrigger === 'function') {
          opts.onToggleFloatingTrigger(floatOn);
        }
      };
      floatRow.appendChild(floatSwitch);
      floatWrap.append(floatRow, el('div', 'cv-pop-hint', T.floatingTriggerHint));
      popover.appendChild(floatWrap);
    }

    const kbdRow = el('div', 'cv-pop-row');
    kbdRow.appendChild(el('span', 'cv-pop-label', T.shortcutLabel));
    const kbdGroup = el('div', 'cv-kbd-group');
    kbdGroup.append(el('kbd', 'cv-kbd', 'Alt'), el('kbd', 'cv-kbd', 'Shift'), el('kbd', 'cv-kbd', 'E'));
    kbdRow.appendChild(kbdGroup);
    popover.appendChild(kbdRow);

    /* --- About Popover --- */
    const aboutVersion = typeof CHATVAULT_VERSION !== 'undefined' ? CHATVAULT_VERSION : '0.1.0';
    const aboutPopover = el('div', 'cv-popover cv-about-popover');
    aboutPopover.setAttribute('data-cv-about-popover', '1');

    const aboutHead = el('div', 'cv-about-head');
    aboutHead.append(
      el('span', 'cv-pop-title', 'ChatVault'),
      el('span', 'cv-about-ver', `v${aboutVersion}`)
    );

    const aboutLinks = el('div', 'cv-about-links');

    const repoRow = el('div', 'cv-about-row');
    const repoLink = el('a', 'cv-about-link');
    repoLink.setAttribute('href', ABOUT_REPO_URL);
    repoLink.setAttribute('target', '_blank');
    repoLink.setAttribute('rel', 'noopener noreferrer');
    repoLink.setAttribute('data-cv-about-repo', '1');
    repoLink.append(el('span', '', 'github.com/dludream/ChatVault'), createIcon('external', 12, document));
    repoRow.append(el('span', 'cv-about-row-label', T.aboutRepoLabel), repoLink);

    const issuesRow = el('div', 'cv-about-row');
    const issuesLink = el('a', 'cv-about-link');
    issuesLink.setAttribute('href', ABOUT_ISSUES_URL);
    issuesLink.setAttribute('target', '_blank');
    issuesLink.setAttribute('rel', 'noopener noreferrer');
    issuesLink.setAttribute('data-cv-about-issues', '1');
    issuesLink.append(el('span', '', 'dludream/ChatVault/issues'), createIcon('external', 12, document));
    issuesRow.append(el('span', 'cv-about-row-label', T.aboutIssuesLabel), issuesLink);

    const emailRow = el('div', 'cv-about-row');
    const emailWrap = el('div', 'cv-about-email-wrap');
    const emailLink = el('a', 'cv-about-link', ABOUT_EMAIL);
    emailLink.setAttribute('href', `mailto:${ABOUT_EMAIL}`);
    emailLink.setAttribute('data-cv-about-email', '1');

    const copyEmailBtn = el('button', 'cv-about-copy-btn');
    copyEmailBtn.type = 'button';
    copyEmailBtn.title = T.aboutCopyEmail;
    copyEmailBtn.setAttribute('aria-label', T.aboutCopyEmail);
    copyEmailBtn.setAttribute('data-cv-about-copy-email', '1');
    copyEmailBtn.appendChild(createIcon('copy', 12, document));

    let aboutCopyTimer = null;
    copyEmailBtn.onclick = async () => {
      const ok = await copyTextToClipboard(ABOUT_EMAIL, copyDoc, navigator, copyContainer);
      if (!ok) return;
      if (aboutCopyTimer) clearTimeout(aboutCopyTimer);
      copyEmailBtn.classList.add('cv-about-copy-ok');
      copyEmailBtn.textContent = T.aboutEmailCopied;
      aboutCopyTimer = setTimeout(() => {
        aboutCopyTimer = null;
        copyEmailBtn.classList.remove('cv-about-copy-ok');
        copyEmailBtn.textContent = '';
        copyEmailBtn.appendChild(createIcon('copy', 12, document));
      }, 1800);
    };

    emailWrap.append(emailLink, copyEmailBtn);
    emailRow.append(el('span', 'cv-about-row-label', T.aboutEmailLabel), emailWrap);

    aboutLinks.append(repoRow, issuesRow, emailRow);
    aboutPopover.append(
      aboutHead,
      el('div', 'cv-about-desc', T.aboutTagline),
      aboutLinks,
      el('div', 'cv-about-foot', T.aboutLicense)
    );

    const setAboutOpen = (open) => {
      if (open) setPopoverOpen(false);
      aboutPopover.classList.toggle('cv-open', !!open);
      aboutBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    const setPopoverOpen = (open) => {
      if (open) setAboutOpen(false);
      popover.classList.toggle('cv-open', !!open);
      settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    aboutBtn.onclick = (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      setAboutOpen(!aboutPopover.classList.contains('cv-open'));
    };
    settingsBtn.onclick = (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      setPopoverOpen(!popover.classList.contains('cv-open'));
    };

    header.append(brand, nav, headerActions, popover, aboutPopover);

    /* --- Views --- */
    const exportView = el('div', 'cv-view');
    exportView.setAttribute('data-cv-view', 'export');
    const diagView = el('div', 'cv-view');
    diagView.setAttribute('data-cv-view', 'diagnostics');
    const rulesView = el('div', 'cv-view');
    rulesView.setAttribute('data-cv-view', 'rules');

    /* --- Export View --- */
    let scanFullBtn = null;
    let searchBox = null;
    let tagsInput = null;
    let primaryBtn = null;
    let cancelBtn = null;
    let toolbarEl = null;

    const subhead = el('div', 'cv-subhead');
    subhead.appendChild(el('div', 'cv-title', customTitle || T.pickTitle));
    if (opts.canScanFull) {
      scanFullBtn = el('button', 'cv-btn cv-btn-soft cv-btn-sm');
      scanFullBtn.type = 'button';
      scanFullBtn.setAttribute('data-cv-action', 'scan-full');
      setBtnContent(scanFullBtn, 'scan', T.scanFullBtn, 13);
      subhead.appendChild(scanFullBtn);
    }
    const countBadge = el('div', 'cv-count-badge');
    if (!isEmpty) subhead.appendChild(countBadge);
    exportView.appendChild(subhead);

    const rows = [];
    const isVisible = (entry) => !keyword || entry.fullText.includes(keyword);
    const stopDrag = () => { isDragging = false; };
    window.addEventListener('mouseup', stopDrag);

    const applyAction = (mode) => {
      const visibleEntries = listEntries.filter(isVisible);
      if (mode === 'all') {
        visibleEntries.forEach((e) => checked.add(e.key));
      } else if (mode === 'clear') {
        visibleEntries.forEach((e) => checked.delete(e.key));
      } else if (mode === 'invert') {
        visibleEntries.forEach((e) => (checked.has(e.key) ? checked.delete(e.key) : checked.add(e.key)));
      } else if (mode === 'onlyA') {
        checked.clear();
        visibleEntries.forEach((e) => e.role === 'assistant' && checked.add(e.key));
      } else if (mode === 'onlyQ') {
        checked.clear();
        visibleEntries.forEach((e) => e.role === 'user' && checked.add(e.key));
      } else if (mode === 'last5') {
        checked.clear();
        visibleEntries.slice(-5).forEach((e) => checked.add(e.key));
      } else if (mode === 'last10') {
        checked.clear();
        visibleEntries.slice(-10).forEach((e) => checked.add(e.key));
      }
      refreshList();
    };

    const refreshList = () => {
      rows.forEach((r) => {
        const vis = isVisible(r.entry);
        r.row.style.display = vis ? 'flex' : 'none';
        if (!vis) return;
        const on = checked.has(r.key);
        r.tick.style.display = on ? 'block' : 'none';
        r.row.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      countBadge.textContent = T.sel(checked.size, listEntries.length);
      if (primaryBtn) primaryBtn.disabled = checked.size === 0;
    };

    if (isEmpty) {
      const emptyBox = el('div', 'cv-empty');
      emptyBox.setAttribute('data-cv-empty', '1');
      const iconWrap = el('div', 'cv-empty-icon');
      iconWrap.appendChild(createIcon('export', 22, document));
      const emptyActions = el('div', 'cv-empty-actions');
      const toDiagBtn = el('button', 'cv-btn cv-btn-primary');
      toDiagBtn.type = 'button';
      setBtnContent(toDiagBtn, 'diagnostics', T.openDiagBtn, 14);
      toDiagBtn.onclick = () => switchTab('diagnostics');

      const toRulesBtn = el('button', 'cv-btn');
      toRulesBtn.type = 'button';
      setBtnContent(toRulesBtn, 'rules', T.openRulesBtn, 14);
      toRulesBtn.onclick = () => switchTab('rules');
      emptyActions.append(toDiagBtn, toRulesBtn);
      emptyBox.append(
        iconWrap,
        el('div', 'cv-empty-title', T.emptyTitle),
        el('div', 'cv-empty-desc', T.emptyDesc),
        emptyActions
      );
      exportView.appendChild(emptyBox);
    } else {
      if (opts.collapsedThinkingCount > 0) {
        const thinkingBanner = el('div', 'cv-banner');
        thinkingBanner.setAttribute('data-ai-thinking-hint', '1');
        thinkingBanner.append(createIcon('warn', 15, document), el('span', '', T.thinkingHint(opts.collapsedThinkingCount)));
        exportView.appendChild(thinkingBanner);
      }

      if (!isCompact) {
        toolbarEl = el('div', 'cv-toolbar');
        const quickRow = el('div', 'cv-quick-row');
        [
          [T.all, 'all'],
          [T.clear, 'clear'],
          [T.invert, 'invert'],
          [T.onlyA, 'onlyA'],
          [T.onlyQ, 'onlyQ'],
          [T.last5, 'last5'],
          [T.last10, 'last10'],
        ].forEach(([label, mode]) => {
          const b = el('button', 'cv-chip-btn', label);
          b.type = 'button';
          b.setAttribute('data-cv-quick', mode);
          b.onclick = () => applyAction(mode);
          quickRow.appendChild(b);
        });

        const searchWrap = el('div', 'cv-search-wrap');
        const searchIco = el('span', 'cv-search-icon');
        searchIco.appendChild(createIcon('search', 14, document));
        searchBox = el('input', 'cv-search');
        searchBox.type = 'search';
        searchBox.placeholder = T.searchPlaceholder;
        searchBox.oninput = () => {
          keyword = searchBox.value.trim().toLowerCase();
          refreshList();
        };
        searchWrap.append(searchIco, searchBox);
        toolbarEl.append(quickRow, searchWrap);
        exportView.appendChild(toolbarEl);
      }

      const listEl = el('div', 'cv-list');
      listEntries.forEach((e, i) => {
        const row = el('div', 'cv-row');
        row.setAttribute('role', 'checkbox');
        const box = el('span', 'cv-checkbox');
        const tick = createIcon('check', 12, document);
        tick.style.display = 'none';
        box.appendChild(tick);

        const idxTag = el('span', 'cv-row-idx', '#' + (i + 1));
        const isU = e.role === 'user';
        const roleCls = isU ? 'cv-role-user' : e.role === 'assistant' ? 'cv-role-asst' : 'cv-role-other';
        const badge = el('span', `cv-role-pill ${roleCls}`, isU ? T.user : e.role === 'assistant' ? T.asst : T.other);
        const txt = el('span', 'cv-row-text', e.text);

        row.append(box, idxTag, badge, txt);
        rows.push({ row, box, tick, key: e.key, entry: e });

        row.onmouseenter = () => {
          if (isDragging) {
            dragTargetState ? checked.add(e.key) : checked.delete(e.key);
            refreshList();
          }
        };
        row.onmousedown = (ev) => {
          if (ev.button !== 0) return;
          const nextState = !checked.has(e.key);
          if (ev.shiftKey && lastIdx >= 0) {
            const lo = Math.min(lastIdx, i), hi = Math.max(lastIdx, i);
            for (let k = lo; k <= hi; k++) {
              if (isVisible(listEntries[k])) {
                nextState ? checked.add(listEntries[k].key) : checked.delete(listEntries[k].key);
              }
            }
          } else {
            isDragging = true;
            dragTargetState = nextState;
            nextState ? checked.add(e.key) : checked.delete(e.key);
          }
          lastIdx = i;
          refreshList();
        };
        listEl.appendChild(row);
      });
      exportView.appendChild(listEl);

      if (!isCompact) {
        exportView.appendChild(el('div', 'cv-tip-strip', T.dragTip));
      }

      const dock = el('div', 'cv-dock');
      const modeRow = el('div', 'cv-mode-row');
      const modeTabList = el('div', 'cv-mode-tabs');
      modeTabList.setAttribute('role', 'tablist');
      const modeBtns = [];

      const { group: densityGroup } = createSegGroup(
        T.densityLabel,
        [
          ['compact', `${T.densityCompact} 13px`],
          ['standard', `${T.densityStandard} 14px`],
          ['comfortable', `${T.densityComfortable} 16px`],
        ],
        'data-ai-density',
        () => density,
        (k) => {
          density = k;
          savePrintDensity(density);
        }
      );

      const { group: presetGroup } = createSegGroup(
        T.presetLabel,
        [
          ['standard', T.presetStandard],
          ['obsidian', T.presetObsidian],
          ['logseq', T.presetLogseq],
          ['notion', T.presetNotion],
        ],
        'data-ai-preset',
        () => preset,
        (k) => {
          if (!isValidExportPreset(k)) return;
          preset = k;
          saveExportPreset(preset);
        }
      );

      const { group: reasoningGroup } = createSegGroup(
        T.reasoningLabel,
        [
          ['collapsed', T.reasoningCollapsed],
          ['expanded', T.reasoningExpanded],
          ['omit', T.reasoningOmit],
        ],
        'data-ai-reasoning',
        () => reasoningMode,
        (k) => {
          if (!isValidReasoningMode(k)) return;
          reasoningMode = k;
          saveReasoningMode(reasoningMode);
        }
      );

      tagsInput = el('input', 'cv-tags-input');
      tagsInput.type = 'text';
      tagsInput.placeholder = T.tagsPlaceholder;
      tagsInput.setAttribute('data-ai-tags-input', '1');

      const optionsCard = el('div', 'cv-options-card');
      const pdfPane = el('div', 'cv-pane-row');
      pdfPane.setAttribute('data-ai-mode-pane', 'pdf');
      pdfPane.appendChild(densityGroup);

      const mdPane = el('div', 'cv-pane-row');
      mdPane.style.flexDirection = 'column';
      mdPane.style.alignItems = 'stretch';
      mdPane.style.gap = '8px';
      mdPane.setAttribute('data-ai-mode-pane', 'markdown');
      const mdRow1 = el('div', 'cv-pane-row');
      const mdRow2 = el('div', 'cv-pane-row');
      mdRow2.style.gap = '8px';
      mdRow2.append(el('span', 'cv-seg-label', T.tagsLabel), tagsInput);

      const ctxPane = el('div', 'cv-ctx-hint', T.contextHint);
      ctxPane.setAttribute('data-ai-mode-pane', 'context');

      cancelBtn = el('button', 'cv-btn', T.cancel);
      cancelBtn.type = 'button';
      cancelBtn.setAttribute('data-cv-cancel', '1');

      primaryBtn = el('button', 'cv-btn cv-btn-primary');
      primaryBtn.type = 'button';
      primaryBtn.setAttribute('data-ai-primary-action', '1');

      const primaryMetaForMode = () => {
        if (exportMode === 'pdf') return { label: T.go, icon: 'pdf', tip: '' };
        if (exportMode === 'context') return { label: T.copyContext, icon: 'context', tip: '' };
        if (mdDest === 'vault') return { label: T.saveVault, icon: 'vault', tip: T.saveVaultTip };
        if (mdDest === 'download-md') return { label: T.dlMd, icon: 'download', tip: '' };
        if (mdDest === 'obsidian') return { label: T.openObsidian, icon: 'obsidian', tip: T.openObsidianTip };
        return { label: T.copyMd, icon: 'copy', tip: '' };
      };

      const syncModeUi = () => {
        modeBtns.forEach(({ key, btn }) => {
          btn.setAttribute('aria-selected', key === exportMode ? 'true' : 'false');
        });
        pdfPane.style.display = exportMode === 'pdf' ? 'flex' : 'none';
        mdPane.style.display = exportMode === 'markdown' ? 'flex' : 'none';
        ctxPane.style.display = exportMode === 'context' ? 'block' : 'none';
        const { label, icon, tip } = primaryMetaForMode();
        setBtnContent(primaryBtn, icon, label, 15);
        primaryBtn.title = tip;
      };

      const { group: destGroup } = createSegGroup(
        T.destLabel,
        [
          ['md', T.destCopy],
          ['vault', T.destVault, T.saveVaultTip],
          ['download-md', T.destDownload],
          ['obsidian', T.destObsidian, T.openObsidianTip],
        ],
        'data-ai-md-dest',
        () => mdDest,
        (k) => {
          if (!isValidMarkdownDest(k)) return;
          mdDest = k;
          saveMarkdownDest(mdDest);
          syncModeUi();
        }
      );
      mdRow1.append(presetGroup, destGroup);
      mdPane.append(mdRow1, mdRow2);

      [
        ['pdf', T.modePdf, 'pdf'],
        ['markdown', T.modeMarkdown, 'markdown'],
        ['context', T.modeContext, 'context'],
      ].forEach(([key, label, icon]) => {
        const b = el('button', 'cv-mode-btn');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('data-ai-mode', key);
        setBtnContent(b, icon, label, 14);
        b.onclick = () => {
          if (!isValidExportMode(key)) return;
          exportMode = key;
          saveExportMode(exportMode);
          syncModeUi();
        };
        modeBtns.push({ key, btn: b });
        modeTabList.appendChild(b);
      });

      modeRow.append(modeTabList, reasoningGroup);
      optionsCard.append(pdfPane, mdPane, ctxPane);

      const foot = el('div', 'cv-foot');
      foot.append(cancelBtn, el('span', 'cv-foot-kbd', T.kbdHint), primaryBtn);
      dock.append(modeRow, optionsCard, foot);
      exportView.appendChild(dock);
      syncModeUi();
      refreshList();
    }

    /* --- Diagnostics View --- */
    const diagBody = el('div', 'cv-scroll-body');
    const diagGrid = el('div', 'cv-diag-grid');
    const diagSkeletonTitle = el('div', 'cv-seg-label', T.diagSkeletonTitle);
    const diagSkeletonPre = el('pre', 'cv-code-preview');
    const diagStatusLine = el('div', 'cv-status-line cv-status-ok');
    const diagActions = el('div', 'cv-action-row');

    const copyReportBtn = el('button', 'cv-btn cv-btn-primary');
    copyReportBtn.type = 'button';
    copyReportBtn.setAttribute('data-cv-diag-copy-report', '1');
    setBtnContent(copyReportBtn, 'copy', T.diagCopyReport, 14);

    const copySkelBtn = el('button', 'cv-btn');
    copySkelBtn.type = 'button';
    copySkelBtn.setAttribute('data-cv-diag-copy-skeleton', '1');
    setBtnContent(copySkelBtn, 'code', T.diagCopySkeleton, 14);

    const useRuleBtn = el('button', 'cv-btn cv-btn-soft');
    useRuleBtn.type = 'button';
    useRuleBtn.setAttribute('data-cv-diag-use-rule', '1');
    setBtnContent(useRuleBtn, 'rules', T.diagUseRule, 14);

    const consoleBtn = el('button', 'cv-btn');
    consoleBtn.type = 'button';
    consoleBtn.setAttribute('data-cv-diag-console', '1');
    setBtnContent(consoleBtn, 'diagnostics', T.diagDumpConsole, 14);

    const refreshDiagBtn = el('button', 'cv-btn');
    refreshDiagBtn.type = 'button';
    refreshDiagBtn.setAttribute('data-cv-diag-refresh', '1');
    setBtnContent(refreshDiagBtn, 'scan', T.diagRefresh, 14);

    diagActions.append(copyReportBtn, copySkelBtn, useRuleBtn, consoleBtn, refreshDiagBtn);
    diagBody.append(diagGrid, diagSkeletonTitle, diagSkeletonPre, diagStatusLine, diagActions);
    diagView.appendChild(diagBody);

    const renderDiagnostics = () => {
      latestReport = collectDiagnosticsReport();
      const s = latestReport.status;
      const copyBreakdown = Object.entries(s.copyClassification || {})
        .map(([k, v]) => `${k}:${v}`)
        .join(', ');
      const cards = [
        [T.diagSite, `${s.site} · ${s.safeMode ? T.safeBadge : 'Inline'}${s.isCustomRule ? ' · Custom' : ''}`],
        [T.diagTurns, String(s.turnsFound)],
        [T.diagUnits, String(s.unitsFound)],
        [T.diagCopyBtns, `${s.copyButtons}${copyBreakdown ? ` (${copyBreakdown})` : ''}`],
        [T.diagScroller, s.scroller],
        [T.diagModel, s.model || '—'],
        [T.diagConvId, s.conversationId || '—'],
      ];
      diagGrid.textContent = '';
      cards.forEach(([label, val]) => {
        const card = el('div', 'cv-stat-card');
        const valEl = el('div', 'cv-stat-value', val);
        valEl.title = val;
        card.append(el('div', 'cv-stat-label', label), valEl);
        diagGrid.appendChild(card);
      });
      diagSkeletonPre.textContent = latestReport.skeleton.adapterCode;
    };

    const showDiagMsg = (msg) => { diagStatusLine.textContent = msg; };

    refreshDiagBtn.onclick = () => {
      renderDiagnostics();
      showDiagMsg('');
    };
    copyReportBtn.onclick = async () => {
      if (!latestReport) renderDiagnostics();
      const payload = JSON.stringify({
        version: latestReport.version,
        status: latestReport.status,
        visibleBtns: latestReport.visibleBtns,
      }, null, 2);
      const ok = await copyTextToClipboard(payload, copyDoc, navigator, copyContainer);
      if (ok) showDiagMsg(T.diagCopied);
    };
    copySkelBtn.onclick = async () => {
      if (!latestReport) renderDiagnostics();
      const ok = await copyTextToClipboard(latestReport.skeleton.adapterCode, copyDoc, navigator, copyContainer);
      if (ok) showDiagMsg(T.diagSkeletonCopied);
    };
    consoleBtn.onclick = () => {
      dumpDebug();
      showDiagMsg(T.diagConsoleLogged);
    };

    /* --- Site Rules View --- */
    const rulesBody = el('div', 'cv-scroll-body');
    const rulesMeta = el('div', 'cv-rules-meta');
    rulesMeta.appendChild(el('div', 'cv-rules-badge', T.customRulesActive(SITE.name, SITE_KEY, !!SITE.isCustomRule)));
    const rulesHint = el('div', 'cv-rules-hint', T.customRulesHint);
    const rulesTextarea = el('textarea', 'cv-textarea');
    rulesTextarea.setAttribute('data-cv-rules-editor', '1');
    rulesTextarea.value = JSON.stringify(loadCustomRules(), null, 2);

    const rulesStatus = el('div', 'cv-status-line');
    rulesStatus.setAttribute('data-cv-rules-status', '1');

    const rulesActions = el('div', 'cv-action-row');
    const insertSkelBtn = el('button', 'cv-btn cv-btn-soft');
    insertSkelBtn.type = 'button';
    insertSkelBtn.setAttribute('data-cv-rules-insert', '1');
    setBtnContent(insertSkelBtn, 'code', T.customRulesInsertSkeleton, 14);

    const clearRulesBtn = el('button', 'cv-btn');
    clearRulesBtn.type = 'button';
    clearRulesBtn.setAttribute('data-cv-rules-clear', '1');
    setBtnContent(clearRulesBtn, 'trash', T.customRulesClear, 14);

    const saveRulesBtn = el('button', 'cv-btn cv-btn-primary');
    saveRulesBtn.type = 'button';
    saveRulesBtn.setAttribute('data-cv-rules-save', '1');
    saveRulesBtn.style.marginLeft = 'auto';
    setBtnContent(saveRulesBtn, 'check', T.customRulesSave, 14);

    rulesActions.append(insertSkelBtn, clearRulesBtn, saveRulesBtn);
    rulesBody.append(rulesMeta, rulesHint, rulesTextarea, rulesStatus, rulesActions);
    rulesView.appendChild(rulesBody);

    const insertRuleSkeletonIntoEditor = (ruleObj) => {
      const rule = ruleObj || generateAdapterSkeleton(document, location, null, null, []).rule;
      let existing = [];
      try {
        const parsed = JSON.parse(rulesTextarea.value || '[]');
        existing = Array.isArray(parsed) ? parsed : [parsed];
      } catch (_) {
        existing = [];
      }
      const next = existing.filter((r) => r && r.id !== rule.id);
      next.push(rule);
      rulesTextarea.value = JSON.stringify(next, null, 2);
      rulesStatus.textContent = '';
    };

    insertSkelBtn.onclick = () => insertRuleSkeletonIntoEditor();
    useRuleBtn.onclick = () => {
      if (!latestReport) renderDiagnostics();
      insertRuleSkeletonIntoEditor(latestReport.skeleton.rule);
      switchTab('rules');
    };
    clearRulesBtn.onclick = () => {
      saveCustomRules([]);
      rulesTextarea.value = '[]';
      rulesStatus.className = 'cv-status-line cv-status-ok';
      rulesStatus.textContent = T.customRulesCleared;
    };
    saveRulesBtn.onclick = () => {
      const parsed = parseCustomRulesJson(rulesTextarea.value);
      if (!parsed.ok) {
        rulesStatus.className = 'cv-status-line cv-status-err';
        rulesStatus.textContent = parsed.errors.join(' | ');
        return;
      }
      const saved = saveCustomRules(parsed.rules);
      rulesStatus.className = 'cv-status-line cv-status-ok';
      rulesStatus.textContent = T.customRulesSaved(saved.length);
    };

    /* --- Tab Switching --- */
    const switchTab = (tabKey) => {
      activeTab = tabKey;
      navBtns.forEach(({ key, btn }) => {
        btn.setAttribute('aria-selected', key === tabKey ? 'true' : 'false');
      });
      exportView.classList.toggle('cv-active', tabKey === 'export');
      diagView.classList.toggle('cv-active', tabKey === 'diagnostics');
      rulesView.classList.toggle('cv-active', tabKey === 'rules');
      if (tabKey === 'diagnostics') renderDiagnostics();
    };
    navBtns.forEach(({ key, btn }) => {
      btn.onclick = () => switchTab(key);
    });

    /* --- Lifecycle & Keyboard --- */
    let closed = false;
    const close = (val) => {
      if (closed) return;
      closed = true;
      if (aboutCopyTimer) {
        clearTimeout(aboutCopyTimer);
        aboutCopyTimer = null;
      }
      if (activePanelCloser === close) activePanelCloser = null;
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mouseup', stopDrag);
      shadowHost.remove();
      resolve(val);
    };
    activePanelCloser = close;

    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        if (popover.classList.contains('cv-open') || aboutPopover.classList.contains('cv-open')) {
          setPopoverOpen(false);
          setAboutOpen(false);
          return;
        }
        close(null);
        return;
      }
      if (activeTab !== 'export' || isEmpty) return;
      const active = (mountRoot && mountRoot.activeElement) || document.activeElement;
      const inInput = active === searchBox || active === tagsInput;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'a' && !inInput) {
        ev.preventDefault();
        applyAction('all');
        return;
      }
      if (ev.key === 'Enter' && !ev.isComposing && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey) {
        const skip =
          inInput ||
          active === cancelBtn ||
          active === scanFullBtn ||
          active === primaryBtn ||
          (active && active.tagName === 'TEXTAREA') ||
          (toolbarEl && toolbarEl.contains(active));
        if (!skip) {
          ev.preventDefault();
          ev.stopPropagation();
          if (primaryBtn && !primaryBtn.disabled) primaryBtn.click();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);

    const buildResult = (action, extra = {}) => ({
      selected: new Set(checked),
      action,
      density,
      preset,
      reasoningMode,
      tags: parseTagInput(tagsInput ? tagsInput.value : ''),
      ...extra,
    });

    if (scanFullBtn) {
      scanFullBtn.onclick = () => close({ action: 'rescan-full' });
    }
    if (cancelBtn) cancelBtn.onclick = () => close(null);
    closeBtn.onclick = () => close(null);
    if (primaryBtn) {
      primaryBtn.onclick = () => {
        if (primaryBtn.disabled) return;
        if (exportMode === 'pdf') {
          let preOpenedTab = null;
          if (opts.openTabOnPdf) {
            try { preOpenedTab = window.open('', '_blank'); } catch (_) {}
          }
          close(buildResult('pdf', { preOpenedTab }));
          return;
        }
        if (exportMode === 'context') {
          close(buildResult('context'));
          return;
        }
        close(buildResult(mdDest));
      };
    }

    panel.addEventListener('mousedown', (ev) => {
      if (popover.classList.contains('cv-open') && ev && ev.target && !popover.contains(ev.target) && !settingsBtn.contains(ev.target)) {
        setPopoverOpen(false);
      }
      if (aboutPopover.classList.contains('cv-open') && ev && ev.target && !aboutPopover.contains(ev.target) && !aboutBtn.contains(ev.target)) {
        setAboutOpen(false);
      }
    });
    mask.addEventListener('mousedown', (ev) => {
      if (ev.target === mask) close(null);
    });

    panel.append(header, exportView, diagView, rulesView);
    mask.appendChild(panel);
    mountRoot.appendChild(mask);
    (document.documentElement || document.body).appendChild(shadowHost);
    switchTab(activeTab);
  });
}

export function showCustomRulesModal() {
  return showPicker([], T.customRulesTitle, { isolated: true, initialTab: 'rules' });
}
