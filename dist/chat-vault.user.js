// ==UserScript==
// @name         ChatVault — Local-First AI Chat Exporter
// @namespace    https://github.com/dludream/ChatVault
// @version      0.1.0
// @author       dludream <admin@zhicuo.net>
// @license      MIT
// @description  Local-first AI chat exporter with modular Site Adapters, zero-intrusion Safe Mode, 1:1 A4 PDF Print Density, pure Markdown export, and Custom Site Rules.
// @homepageURL  https://github.com/dludream/ChatVault
// @supportURL   https://github.com/dludream/ChatVault/issues
// @downloadURL  https://github.com/dludream/ChatVault/releases/latest/download/chat-vault.user.js
// @updateURL    https://github.com/dludream/ChatVault/releases/latest/download/chat-vault.user.js
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @match        https://claude.ai/*
// @match        https://chat.deepseek.com/*
// @match        https://gemini.google.com/*
// @match        https://www.workbuddy.cn/app*
// @match        https://workbuddy.cn/app*
// @match        https://kimi.moonshot.cn/*
// @match        https://www.kimi.com/*
// @match        https://tongyi.aliyun.com/*
// @match        https://qianwen.aliyun.com/*
// @match        https://www.perplexity.ai/*
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_openInTab
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;

  const CHATVAULT_VERSION = "0.1.0";

  /* --- core/config.js --- */
  const CFG = {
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

  const PRINT_DENSITY_KEY = 'ai_pdf_print_density';
  const CUSTOM_RULES_KEY = 'chatvault_custom_site_rules';
  const EXPORT_MODE_KEY = 'chatvault_export_mode';
  const MARKDOWN_DEST_KEY = 'chatvault_md_dest';
  const EXPORT_PRESET_KEY = 'chatvault_export_preset';
  const REASONING_MODE_KEY = 'chatvault_reasoning_mode';
  const UI_THEME_KEY = 'chatvault_ui_theme';
  const SAFE_FLOATING_TRIGGER_KEY = 'chatvault_safe_floating_trigger';

  const DENSITY_CYCLE = ['standard', 'compact', 'comfortable'];
  const EXPORT_MODES = ['pdf', 'markdown', 'context'];
  const MARKDOWN_DESTS = ['md', 'vault', 'download-md', 'obsidian'];
  const EXPORT_PRESETS = ['standard', 'obsidian', 'logseq', 'notion'];
  const REASONING_MODES = ['collapsed', 'expanded', 'omit'];
  const UI_THEMES = ['auto', 'light', 'dark'];
  const OBSIDIAN_URI_MAX_BYTES = 12 * 1024;
  const OBSIDIAN_URI_MAX_CHARS = 4000;

  const MARK = 'data-ai-pdf-btn';
  const ROOT_ID = 'ai-pdf-print-root';

  const COPY_RE = /copy|复制|複製|コピー/i;
  const THINK_RE = /^(思考|已深度思考|已思考|thought|reasoned|thinking|顯示思考過程)/i;
  const ROLE_PREFIX_RE = /^(?:(?:You said|你说|你說|你說了|Gemini said|Gemini 说|Gemini 說|Gemini 說了)\s*[:：]?\s*|(?:ChatGPT said|ChatGPT 说|ChatGPT 說)\s*[:：]?\s*(?:ChatGPT\s*)?)+/i;
  const BTN_ALL_SEL = 'button, [role="button"], .ds-icon-button';

  let memPrintDensity = CFG.PRINT_DENSITY;
  let memExportMode = CFG.EXPORT_MODE;
  let memMarkdownDest = CFG.MARKDOWN_DEST;
  let memExportPreset = CFG.EXPORT_PRESET;
  let memReasoningMode = CFG.REASONING_MODE;
  let memUiTheme = CFG.UI_THEME;
  let memSafeFloatingTrigger = CFG.SAFE_FLOATING_TRIGGER;

  const PRINT_DENSITIES = {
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

  function isValidDensity(key) {
    return typeof key === 'string' && Object.prototype.hasOwnProperty.call(PRINT_DENSITIES, key);
  }

  function loadPrintDensity() {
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

  function savePrintDensity(key) {
    if (!isValidDensity(key)) return;
    memPrintDensity = key;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(PRINT_DENSITY_KEY, key);
    } catch (_) {}
  }

  function isValidExportMode(key) {
    return typeof key === 'string' && EXPORT_MODES.includes(key);
  }

  function loadExportMode() {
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

  function saveExportMode(key) {
    if (!isValidExportMode(key)) return;
    memExportMode = key;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(EXPORT_MODE_KEY, key);
    } catch (_) {}
  }

  function isValidMarkdownDest(key) {
    return typeof key === 'string' && MARKDOWN_DESTS.includes(key);
  }

  function loadMarkdownDest() {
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

  function saveMarkdownDest(key) {
    if (!isValidMarkdownDest(key)) return;
    memMarkdownDest = key;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(MARKDOWN_DEST_KEY, key);
    } catch (_) {}
  }

  function isValidExportPreset(key) {
    return typeof key === 'string' && EXPORT_PRESETS.includes(key);
  }

  function loadExportPreset() {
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

  function saveExportPreset(key) {
    if (!isValidExportPreset(key)) return;
    memExportPreset = key;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(EXPORT_PRESET_KEY, key);
    } catch (_) {}
  }

  function isValidReasoningMode(key) {
    return typeof key === 'string' && REASONING_MODES.includes(key);
  }

  function loadReasoningMode() {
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

  function saveReasoningMode(key) {
    if (!isValidReasoningMode(key)) return;
    memReasoningMode = key;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(REASONING_MODE_KEY, key);
    } catch (_) {}
  }

  function isValidUiTheme(key) {
    return typeof key === 'string' && UI_THEMES.includes(key);
  }

  function loadUiTheme() {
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

  function saveUiTheme(key) {
    if (!isValidUiTheme(key)) return;
    memUiTheme = key;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(UI_THEME_KEY, key);
    } catch (_) {}
  }

  function loadSafeFloatingTrigger() {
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

  function saveSafeFloatingTrigger(enabled) {
    const next = !!enabled;
    memSafeFloatingTrigger = next;
    try {
      if (typeof GM_setValue === 'function') GM_setValue(SAFE_FLOATING_TRIGGER_KEY, next);
    } catch (_) {}
  }

  function getPrintProfile(densityKey) {
    return PRINT_DENSITIES[densityKey] || PRINT_DENSITIES[CFG.PRINT_DENSITY];
  }

  function canvasToDataUrl(cvs) {
    try {
      const webp = cvs.toDataURL('image/webp', 0.9);
      if (webp && webp.startsWith('data:image/webp')) return webp;
    } catch (_) {}
    return cvs.toDataURL('image/png');
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* --- core/i18n.js --- */
  function isZhLocale() {
    return (navigator.language || '').toLowerCase().startsWith('zh');
  }

  function createMessages(siteName, zh) {
    // Note: T.label must never contain "复制" or "Copy", or COPY_RE will treat it as a native copy button.
    return zh
      ? {
          label: '导出为 PDF', reading: '正在读取完整对话…', preparing: '正在准备 PDF…',
          menuVisible: '导出当前可见对话（不滚屏）',
          menuFull: '导出完整对话（全量扫描）',
          menuOpenVisible: '✦ 打开 ChatVault（当前可见 · Alt+Shift+E）',
          menuOpenFull: '↻ 扫描完整对话并打开',
          menuOpen: '✦ 打开 ChatVault（Alt+Shift+E）',
          tabExport: '导出',
          tabDiagnostics: '诊断',
          tabRules: '站点规则',
          aboutTitle: '关于',
          aboutTagline: '本地优先的 AI 对话导出与知识库工具（零网络请求）',
          aboutRepoLabel: 'GitHub 仓库',
          aboutIssuesLabel: '问题反馈',
          aboutEmailLabel: '联系邮箱',
          aboutCopyEmail: '复制邮箱',
          aboutEmailCopied: '✓ 已复制',
          aboutLicense: '开源协议 · MIT License',
          settingsTitle: '偏好设置',
          themeLabel: '外观主题',
          themeAuto: '自动',
          themeLight: '浅色',
          themeDark: '深色',
          floatingTriggerLabel: '页面悬浮入口',
          floatingTriggerHint: '开启后在右下角挂载独立 Shadow DOM 快捷按钮；默认关闭以保持零侵入',
          shortcutLabel: '快捷键',
          emptyTitle: '未检测到可导出的对话消息',
          emptyDesc: '请确认当前页面已打开对话；如果是未收录或内网站点，可前往「诊断」查看识别状态或添加「站点规则」。',
          openDiagBtn: '查看诊断信息',
          openRulesBtn: '配置站点规则',
          diagRefresh: '刷新诊断',
          diagCopyReport: '复制诊断报告',
          diagCopySkeleton: '复制适配器骨架',
          diagDumpConsole: '输出到控制台',
          diagUseRule: '填入站点规则',
          diagCopied: '✓ 已复制诊断报告',
          diagSkeletonCopied: '✓ 已复制适配器骨架',
          diagConsoleLogged: '✓ 已输出到开发者控制台',
          diagSite: '当前站点 / 模式',
          diagTurns: '识别轮次',
          diagUnits: '消息单元',
          diagCopyBtns: '复制按钮统计',
          diagScroller: '滚动容器',
          diagModel: '识别模型',
          diagConvId: '会话 ID',
          diagSkeletonTitle: '自动推断的适配器骨架',
          kbdHint: 'Enter 导出 · Esc 关闭',
          scanCancelled: '已取消扫描',
          empty: '没有找到可导出的对话内容', none: '没有选中任何消息', fail: '导出失败，详见控制台',
          pickTitle: `选择要导出的消息 (${siteName})`,
          pickVisibleTitle: `选择要导出的消息 - 当前可见 (${siteName})`,
          pickSingleTitle: `导出本轮对话 (${siteName})`,
          scanFullBtn: '扫描完整对话',
          all: '全选', clear: '清空', invert: '反选', onlyA: '仅回答', onlyQ: '仅提问',
          last5: '最近 5 条', last10: '最近 10 条',
          searchPlaceholder: '搜索消息关键词（过滤后点全选可批量勾选）…',
          dragTip: '提示：按住鼠标左键拖动可滑动多选，或使用 Shift 点击连选',
          cancel: '取消', dlMd: '下载 .md', copyMd: '复制 Markdown',
          mdCopied: '✓ 已复制 Markdown 到剪贴板',
          mdDownloaded: '✓ 已下载 Markdown 文件',
          mdCopyFailFallback: '剪贴板写入受限，已自动转为下载 .md 文件',
          densityLabel: 'PDF 密度', densityCompact: '紧凑', densityStandard: '标准', densityComfortable: '舒适',
          densityMenu: (lbl) => '切换默认 PDF 密度（当前：' + lbl + '）',
          modePdf: 'PDF', modeMarkdown: 'Markdown', modeContext: '上下文',
          destLabel: '输出到', destCopy: '复制', destVault: '本地库', destDownload: '下载 .md', destObsidian: 'Obsidian',
          contextHint: '生成精简 XML 上下文，自动剥离页面控件（思考过程选「展开」时附带 <thinking>），适合粘贴给其他 AI 继续对话。',
          moreExport: '更多导出 ▾',
          moreExportSettingsTitle: 'Markdown 格式',
          moreExportActionsTitle: '导出方式',
          presetLabel: '导出格式',
          presetStandard: 'Standard', presetObsidian: 'Obsidian', presetLogseq: 'Logseq', presetNotion: 'Notion',
          reasoningLabel: '思考过程',
          reasoningCollapsed: '折叠', reasoningExpanded: '展开', reasoningOmit: '忽略',
          thinkingLabel: '思考过程',
          thinkingHint: (n) => `检测到 ${n} 处已折叠的思考/执行过程；ChatVault 不会自动点击展开宿主控件，如需导出完整内容请先手动展开后重新抓取。`,
          artifactLabel: '产物',
          tagsLabel: '标签',
          tagsPlaceholder: '标签（逗号分隔，如 math, review）',
          copyContext: '复制为上下文',
          contextCopied: '✓ 已复制 Context Packet 到剪贴板',
          contextCopyFallback: '剪贴板受限，已下载 Context Packet 文件',
          saveVault: '保存到本地库',
          saveVaultTip: '选择一个本地文件夹（如 Obsidian 库子目录），直接写入带 Frontmatter 的 .md 笔记；同一会话自动复用文件夹，命中同对话会保护性合并更新',
          vaultSaved: (name, merged) => merged ? `✓ 已保护性合并更新：${name}` : `✓ 已保存到本地库：${name}`,
          vaultUnsupported: '当前环境不支持目录直写，已改为下载确定性命名 .md 文件',
          vaultFailed: '保存到本地库失败，已转为下载 .md 文件',
          openObsidian: '在 Obsidian 中打开',
          openObsidianTip: '直接唤起 Obsidian 新建笔记；内容较长时自动写入剪贴板并通过 clipboard=true 填入正文',
          obsidianOpened: '✓ 已唤起 Obsidian 新建笔记',
          obsidianClipFallback: (kb) => `笔记约 ${kb} KB（超过 URI 长度安全上限），已复制全文到剪贴板并通过 clipboard=true 传入 Obsidian（若正文未自动填入可直接 Ctrl+V 粘贴）。`,
          safeBadge: '安全零侵入模式',
          safeReadOnlyTip: '安全模式：零常驻侵入，已按视觉顺序完成按需扫描并在独立标签页导出',
          printPdfBtn: '打印 / 导出 PDF',
          reprintPdfBtn: '重新打印 / 导出 PDF',
          ctrlPBtn: '按 Ctrl+P / ⌘+P 另存为 PDF',
          popupHint: '（浏览器拦截了弹窗，已自动切换为无脚本纯 CSS 模式；如需一键打印与复制 Markdown，可允许本站弹窗后重试）',
          openTabFail: '无法打开新导出标签页，请检查浏览器拦截设置',
          go: '导出 PDF', user: '提问', asst: '回答', other: '其他', img: '[图片/附件]',
          genImgPlaceholder: '已生成配图（请通过导出 PDF 查看）',
          sel: (n, m) => '已选 ' + n + ' / ' + m + ' 条',
          menuDumpDebug: (name) => `输出诊断信息（${name}）`,
          menuCustomRules: '管理自定义站点规则',
          customRulesTitle: '自定义站点规则 (JSON)',
          customRulesActive: (name, key, isCustom) => `当前适配器：${name} (${key}${isCustom ? ' · 自定义规则' : ''})`,
          customRulesHint: '为未收录或内网 AI 对话站点添加本地选择器规则（仅保存在用户脚本存储中，刷新页面后生效）。',
          customRulesInsertSkeleton: '插入当前站点骨架',
          customRulesSave: '校验并保存',
          customRulesClear: '清空全部',
          customRulesSaved: (n) => `✓ 已保存 ${n} 条自定义规则（刷新页面后生效）`,
          customRulesCleared: '✓ 已清空自定义规则',
        }
      : {
          label: 'Export as PDF', reading: 'Reading full conversation…', preparing: 'Preparing PDF…',
          menuVisible: 'Export visible turns (no scroll)',
          menuFull: 'Export full conversation (scan all)',
          menuOpenVisible: '✦ Open ChatVault (Visible · Alt+Shift+E)',
          menuOpenFull: '↻ Scan Full Conversation',
          menuOpen: '✦ Open ChatVault (Alt+Shift+E)',
          tabExport: 'Export',
          tabDiagnostics: 'Diagnostics',
          tabRules: 'Site Rules',
          aboutTitle: 'About',
          aboutTagline: 'Local-first AI chat exporter & knowledge vault (zero network)',
          aboutRepoLabel: 'GitHub Repo',
          aboutIssuesLabel: 'Report Issue',
          aboutEmailLabel: 'Email',
          aboutCopyEmail: 'Copy email',
          aboutEmailCopied: '✓ Copied',
          aboutLicense: 'MIT License',
          settingsTitle: 'Preferences',
          themeLabel: 'Appearance',
          themeAuto: 'Auto',
          themeLight: 'Light',
          themeDark: 'Dark',
          floatingTriggerLabel: 'Floating trigger',
          floatingTriggerHint: 'Mounts an isolated corner pill when enabled; off by default for zero-intrusion browsing',
          shortcutLabel: 'Shortcut',
          emptyTitle: 'No conversation messages detected',
          emptyDesc: 'Open an active chat thread, or inspect Diagnostics / configure a Custom Site Rule for unlisted sites.',
          openDiagBtn: 'Open Diagnostics',
          openRulesBtn: 'Configure Site Rules',
          diagRefresh: 'Refresh',
          diagCopyReport: 'Copy Report',
          diagCopySkeleton: 'Copy Adapter Skeleton',
          diagDumpConsole: 'Log to Console',
          diagUseRule: 'Use as Site Rule',
          diagCopied: '✓ Diagnostic report copied',
          diagSkeletonCopied: '✓ Adapter skeleton copied',
          diagConsoleLogged: '✓ Logged to DevTools console',
          diagSite: 'Adapter / Mode',
          diagTurns: 'Detected Turns',
          diagUnits: 'Message Units',
          diagCopyBtns: 'Copy Buttons',
          diagScroller: 'Scroll Container',
          diagModel: 'Detected Model',
          diagConvId: 'Conversation ID',
          diagSkeletonTitle: 'Inferred Adapter Skeleton',
          kbdHint: 'Enter to export · Esc to close',
          scanCancelled: 'Scan cancelled',
          empty: 'No conversation content found', none: 'No message selected', fail: 'Export failed, see console',
          pickTitle: `Choose messages to export (${siteName})`,
          pickVisibleTitle: `Choose visible messages (${siteName})`,
          pickSingleTitle: `Export current turn (${siteName})`,
          scanFullBtn: 'Scan full conversation',
          all: 'All', clear: 'None', invert: 'Invert', onlyA: 'Answers', onlyQ: 'Questions',
          last5: 'Last 5', last10: 'Last 10',
          searchPlaceholder: 'Filter messages by keyword…',
          dragTip: 'Tip: Drag across items to multi-select, or Shift+Click for range',
          cancel: 'Cancel', dlMd: 'Download .md', copyMd: 'Copy Markdown',
          mdCopied: '✓ Markdown copied to clipboard',
          mdDownloaded: '✓ Markdown file downloaded',
          mdCopyFailFallback: 'Clipboard blocked; downloaded .md file instead',
          densityLabel: 'PDF density', densityCompact: 'Compact', densityStandard: 'Standard', densityComfortable: 'Comfortable',
          densityMenu: (lbl) => 'Default PDF density (' + lbl + ')',
          modePdf: 'PDF', modeMarkdown: 'Markdown', modeContext: 'Context',
          destLabel: 'Output', destCopy: 'Copy', destVault: 'Vault', destDownload: 'Download', destObsidian: 'Obsidian',
          contextHint: 'Builds a compact XML Context Packet without UI chrome (includes <thinking> when Reasoning is Expanded), ready to paste into another AI.',
          moreExport: 'More Export ▾',
          moreExportSettingsTitle: 'Markdown Format',
          moreExportActionsTitle: 'Export Actions',
          presetLabel: 'Format',
          presetStandard: 'Standard', presetObsidian: 'Obsidian', presetLogseq: 'Logseq', presetNotion: 'Notion',
          reasoningLabel: 'Reasoning',
          reasoningCollapsed: 'Collapsed', reasoningExpanded: 'Expanded', reasoningOmit: 'Omit',
          thinkingLabel: 'Thinking',
          thinkingHint: (n) => `Detected ${n} collapsed thinking/process block(s). ChatVault never auto-clicks host controls; expand them manually and re-capture if you want full content.`,
          artifactLabel: 'Artifact',
          tagsLabel: 'Tags',
          tagsPlaceholder: 'Tags (comma-separated, e.g. math, review)',
          copyContext: 'Copy as Context',
          contextCopied: '✓ Context Packet copied to clipboard',
          contextCopyFallback: 'Clipboard blocked; downloaded Context Packet file instead',
          saveVault: 'Save to Local Vault',
          saveVaultTip: 'Pick a local folder (e.g. an Obsidian Vault subfolder) to write the .md note directly and protectively merge existing notes by conversation_id (cached per session)',
          vaultSaved: (name, merged) => merged ? `✓ Merged into existing note: ${name}` : `✓ Saved to Local Vault: ${name}`,
          vaultUnsupported: 'Directory picker unavailable here; downloaded deterministic .md file instead',
          vaultFailed: 'Local Vault write failed; downloaded .md file instead',
          openObsidian: 'Open in Obsidian',
          openObsidianTip: 'Open a new note in Obsidian; longer notes automatically copy to clipboard and pass clipboard=true',
          obsidianOpened: '✓ Opened note in Obsidian',
          obsidianClipFallback: (kb) => `Note is ~${kb} KB (above URI limit). Copied full Markdown to clipboard and opened Obsidian with clipboard=true (or press Ctrl+V if empty).`,
          safeBadge: 'Safe Mode',
          safeReadOnlyTip: 'Safe Mode: zero browsing intrusion; scanned in visual order and opened in a detached tab',
          printPdfBtn: 'Print / Save PDF',
          reprintPdfBtn: 'Print / Save PDF',
          ctrlPBtn: 'Press Ctrl+P / ⌘+P to Save as PDF',
          popupHint: '(Popup blocked — opened zero-script pure-CSS preview; allow popups for one-click Print & Copy MD)',
          openTabFail: 'Unable to open export tab; check popup/tab permissions',
          go: 'Export PDF', user: 'You', asst: siteName, other: 'Other', img: '[image/file]',
          genImgPlaceholder: 'Generated image (view via PDF export)',
          sel: (n, m) => n + ' / ' + m + ' selected',
          menuDumpDebug: (name) => `Dump debug info (${name})`,
          menuCustomRules: 'Manage Custom Site Rules',
          customRulesTitle: 'Custom Site Rules (JSON)',
          customRulesActive: (name, key, isCustom) => `Active adapter: ${name} (${key}${isCustom ? ' · custom rule' : ''})`,
          customRulesHint: 'Configure local JSON selector rules for unlisted or intranet chat apps (stored only in GM storage; reload page to apply).',
          customRulesInsertSkeleton: 'Insert Current Site Skeleton',
          customRulesSave: 'Validate & Save',
          customRulesClear: 'Clear All',
          customRulesSaved: (n) => `✓ Saved ${n} custom rule(s) (reload page to apply)`,
          customRulesCleared: '✓ Cleared custom rules',
        };
  }

  function densityLabelOf(key, T) {
    if (key === 'compact') return T.densityCompact;
    if (key === 'comfortable') return T.densityComfortable;
    return T.densityStandard;
  }

  /* --- core/adapters.js --- */
  const REQUIRED_ADAPTER_STRINGS = [
    'id',
    'name',
    'transcriptSel',
    'turnSel',
    'unitSel',
    'userSel',
    'asstSel',
    'guardSel',
  ];

  const KNOWN_HOOK_NAMES = [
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

  function validateAdapterContract(adapter, opts = {}) {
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

  function normalizeCustomRule(raw) {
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

  function parseCustomRulesJson(rawText) {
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

  function loadCustomRules() {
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

  function saveCustomRules(rules) {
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

  function matchUrlPattern(pattern, href, hostname) {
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

  function resolveSiteAdapter(builtinAdapters, customRules, href, hostname) {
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

  function callHook(hooks, name, fallback, ...args) {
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

  function safeExtractConversationId(hooks, url, doc) {
    const val = callHook(hooks, 'extractConversationId', '', url, doc);
    return typeof val === 'string' ? val.trim() : '';
  }

  function safeExtractModel(hooks, doc, scope) {
    const val = callHook(hooks, 'extractModel', '', doc, scope);
    return typeof val === 'string' ? val.trim() : '';
  }

  function safeExtractTitle(hooks, doc, siteName) {
    const val = callHook(hooks, 'extractTitle', '', doc, siteName);
    if (typeof val === 'string' && val.trim()) return val.trim();
    return ((doc && doc.title) || siteName || '').trim();
  }

  function safeExtractThinking(hooks, el) {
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

  /* --- core/knowledge-export.js --- */
  const MANAGED_FRONTMATTER_KEYS = new Set([
    'title',
    'source',
    'model',
    'conversation_id',
    'url',
    'exported_at',
    'turns',
    'tags',
  ]);

  function utf8ByteLength(str) {
    const s = String(str || '');
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(s).length;
    }
    return unescape(encodeURIComponent(s)).length;
  }

  function fnv1aShortHash(text) {
    let hash = 0x811c9dc5;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      hash ^= s.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function slugifyTitle(title, maxLen = 48) {
    const cleaned = String(title || '')
      .trim()
      .replace(/[\\/:*?"<>|#%^{}[\]~`]+/g, ' ')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
    const slice = cleaned.slice(0, maxLen).replace(/-+$/g, '');
    return slice || 'chat';
  }

  function formatDatePrefix(dateOrIso) {
    const d = dateOrIso ? new Date(dateOrIso) : new Date();
    const valid = Number.isNaN(d.getTime()) ? new Date() : d;
    const y = valid.getFullYear();
    const m = String(valid.getMonth() + 1).padStart(2, '0');
    const day = String(valid.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function buildDeterministicFilename({
    title = '',
    source = 'chatvault',
    conversationId = '',
    firstTurnText = '',
    exportedAt = '',
  } = {}) {
    const datePart = formatDatePrefix(exportedAt);
    const sourcePart = String(source || 'chatvault')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'chatvault';
    const titleSlug = slugifyTitle(title, 48);
    const cleanId = String(conversationId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const shortId = cleanId.length >= 4
      ? cleanId.slice(0, 8)
      : fnv1aShortHash(firstTurnText || title || sourcePart);
    return `${datePart}_${sourcePart}_${titleSlug}_${shortId}.md`;
  }

  function parseTagInput(raw) {
    const items = Array.isArray(raw)
      ? raw
      : String(raw || '').split(/[,，\n]+/);
    const seen = new Set();
    const out = [];
    items.forEach((item) => {
      const clean = String(item || '').trim().replace(/^#+/, '').trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    });
    return out;
  }

  function formatYamlScalar(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    const str = String(val ?? '');
    if (!str) return '""';
    if (/[:#[\]{}&*!|>'"%@`\n\r]|^\s|\s$|^[-?]|^(?:true|false|null|yes|no)$/i.test(str)) {
      return JSON.stringify(str);
    }
    return str;
  }

  function unquoteYamlScalar(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try {
        return JSON.parse(trimmed);
      } catch (_) {
        return trimmed.slice(1, -1);
      }
    }
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return trimmed.slice(1, -1).replace(/''/g, "'");
    }
    return trimmed;
  }

  function serializeFrontmatter(meta = {}, customEntries = []) {
    const tags = parseTagInput(meta.tags);
    const lines = [
      '---',
      `title: ${formatYamlScalar(meta.title || 'Untitled')}`,
      `source: ${formatYamlScalar(meta.source || 'generic')}`,
      `model: ${formatYamlScalar(meta.model || '')}`,
      `conversation_id: ${formatYamlScalar(meta.conversationId ?? meta.conversation_id ?? '')}`,
      `url: ${formatYamlScalar(meta.url || '')}`,
      `exported_at: ${formatYamlScalar(meta.exportedAt ?? meta.exported_at ?? new Date().toISOString())}`,
      `turns: ${Number.isFinite(Number(meta.turns)) ? Number(meta.turns) : 0}`,
    ];

    if (!tags.length) {
      lines.push('tags: []');
    } else {
      lines.push('tags:');
      tags.forEach((tag) => lines.push(`  - ${formatYamlScalar(tag)}`));
    }

    (customEntries || []).forEach((block) => {
      if (typeof block === 'string' && block.trim()) {
        lines.push(block.replace(/\r\n/g, '\n').trimEnd());
      }
    });

    lines.push('---');
    return lines.join('\n');
  }

  function parseFrontmatter(markdownText) {
    const text = String(markdownText || '').replace(/\r\n/g, '\n');
    const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!m) {
      return { hasFrontmatter: false, data: {}, customEntries: [], body: text };
    }

    const rawYaml = m[1];
    const body = m[2];
    const lines = rawYaml.split('\n');
    const blocks = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const topMatch = line.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
      if (topMatch) {
        blocks.push({ key: topMatch[1], rest: topMatch[2], lines: [line] });
      } else if (blocks.length) {
        blocks[blocks.length - 1].lines.push(line);
      }
    }

    const data = {};
    const customEntries = [];

    blocks.forEach((blk) => {
      if (!MANAGED_FRONTMATTER_KEYS.has(blk.key)) {
        customEntries.push(blk.lines.join('\n'));
        return;
      }

      if (blk.key === 'tags') {
        const restTrim = blk.rest.trim();
        if (restTrim.startsWith('[') && restTrim.endsWith(']')) {
          const inner = restTrim.slice(1, -1).trim();
          data.tags = inner
            ? parseTagInput(inner.split(',').map((part) => unquoteYamlScalar(part)))
            : [];
        } else if (blk.lines.length > 1) {
          const listTags = blk.lines
            .slice(1)
            .map((l) => l.match(/^\s*-\s*(.+)$/)?.[1])
            .filter(Boolean)
            .map(unquoteYamlScalar);
          data.tags = parseTagInput(listTags);
        } else {
          data.tags = parseTagInput(unquoteYamlScalar(restTrim));
        }
        return;
      }

      if (blk.key === 'turns') {
        const n = parseInt(unquoteYamlScalar(blk.rest), 10);
        data.turns = Number.isNaN(n) ? 0 : n;
        return;
      }

      data[blk.key] = unquoteYamlScalar(blk.rest);
    });

    return { hasFrontmatter: true, data, customEntries, body };
  }

  function mergeProtectiveFrontmatter(existingNote, newNote) {
    const existing = parseFrontmatter(existingNote);
    const incoming = parseFrontmatter(newNote);
    if (!existing.hasFrontmatter) return newNote;

    const mergedTags = parseTagInput([
      ...(existing.data.tags || []),
      ...(incoming.data.tags || []),
    ]);

    const mergedMeta = {
      title: incoming.data.title || existing.data.title || 'Untitled',
      source: incoming.data.source || existing.data.source || 'generic',
      model: incoming.data.model || existing.data.model || '',
      conversation_id: incoming.data.conversation_id || existing.data.conversation_id || '',
      url: incoming.data.url || existing.data.url || '',
      exported_at: incoming.data.exported_at || new Date().toISOString(),
      turns: Number.isFinite(incoming.data.turns) ? incoming.data.turns : (existing.data.turns || 0),
      tags: mergedTags,
    };

    const frontmatter = serializeFrontmatter(mergedMeta, existing.customEntries);
    const cleanBody = incoming.body.replace(/^\n+/, '');
    return cleanBody ? `${frontmatter}\n\n${cleanBody}` : `${frontmatter}\n`;
  }

  function formatThinkingBlock(thinkingText, opts = {}) {
    const inner = String(thinkingText || '').trim();
    if (!inner) return '';
    const mode = opts.reasoningMode || 'collapsed';
    if (mode === 'omit') return '';
    const preset = opts.preset || 'standard';
    const label = opts.label || 'Thinking';
    const quotedLines = inner.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');

    if (preset === 'obsidian') {
      const marker = mode === 'collapsed' ? '[!note]-' : '[!note]';
      return `\n\n> ${marker} ${label}\n${quotedLines}\n\n`;
    }

    if (preset === 'logseq') {
      const childLines = inner
        .split('\n')
        .map((line) => `  ${line ? `- ${line}` : ''}`)
        .join('\n');
      return mode === 'collapsed'
        ? `\n\n- ${label}\n  collapsed:: true\n${childLines}\n\n`
        : `\n\n- ${label}\n${childLines}\n\n`;
    }

    if (mode === 'collapsed') {
      return `\n\n<details>\n<summary>${label}</summary>\n\n${inner}\n\n</details>\n\n`;
    }
    return `\n\n> **${label}**\n>\n${quotedLines}\n\n`;
  }

  function indentForLogseq(bodyMd) {
    return String(bodyMd || '')
      .trim()
      .split('\n')
      .map((line) => (line ? `  ${line}` : ''))
      .join('\n');
  }

  function formatConversationMarkdown(turns, meta = {}, opts = {}) {
    const preset = opts.preset || 'standard';
    const title = (meta.title || opts.siteName || 'Untitled').trim();
    const exportedAt = meta.exportedAt || new Date().toISOString();
    const mergedMeta = {
      ...meta,
      title,
      exportedAt,
      turns: turns.length,
      tags: parseTagInput(meta.tags),
    };

    const frontmatter = serializeFrontmatter(mergedMeta);

    if (preset === 'logseq') {
      const propLines = [`source:: ${mergedMeta.source || 'generic'}`];
      if (mergedMeta.model) propLines.push(`model:: ${mergedMeta.model}`);
      if (mergedMeta.conversationId) propLines.push(`conversation-id:: ${mergedMeta.conversationId}`);
      if (mergedMeta.url) propLines.push(`url:: ${mergedMeta.url}`);
      if (mergedMeta.tags.length) propLines.push(`tags:: ${mergedMeta.tags.map((t) => `#[[${t}]]`).join(', ')}`);

      const turnBlocks = turns
        .filter((t) => t.bodyMd && t.bodyMd.trim())
        .map((t) => `- **${t.roleLabel}** (#${t.idx})\n${indentForLogseq(t.bodyMd)}`);

      const sections = [frontmatter, '', `# ${title}`, '', propLines.join('\n')];
      if (turnBlocks.length) sections.push('', turnBlocks.join('\n\n'));
      return sections.join('\n').trim() + '\n';
    }

    if (preset === 'obsidian') {
      const lines = [frontmatter, '', `# ${title}`];
      if (opts.showHeader !== false) {
        const displayTime = opts.displayTime || new Date(exportedAt).toLocaleString();
        lines.push(`> ${opts.showUrl && mergedMeta.url ? `${displayTime} · ${mergedMeta.url}` : displayTime}`);
      }
      lines.push('');
      const blocks = turns
        .filter((t) => t.bodyMd && t.bodyMd.trim())
        .map((t) => {
          if (t.role === 'user') {
            const quoted = t.bodyMd.trim().split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
            return `> [!question] ${t.roleLabel} (#${t.idx})\n${quoted}`;
          }
          return `## ${t.role === 'assistant' ? '🤖 ' : ''}${t.roleLabel} (#${t.idx})\n\n${t.bodyMd.trim()}`;
        });
      lines.push(blocks.join('\n\n---\n\n'));
      return lines.join('\n').trim() + '\n';
    }

    if (preset === 'notion') {
      const lines = [frontmatter, '', `# ${title}`];
      const metaParts = [mergedMeta.source || 'generic'];
      if (mergedMeta.model) metaParts.push(mergedMeta.model);
      metaParts.push(opts.displayTime || new Date(exportedAt).toLocaleString());
      if (opts.showUrl && mergedMeta.url) metaParts.push(mergedMeta.url);
      lines.push(`> ${metaParts.join(' · ')}`, '');

      const blocks = turns
        .filter((t) => t.bodyMd && t.bodyMd.trim())
        .map((t) => `### ${t.roleLabel} (#${t.idx})\n\n${t.bodyMd.trim()}`);
      lines.push(blocks.join('\n\n---\n\n'));
      return lines.join('\n').trim() + '\n';
    }

    // Standard Markdown preset
    const lines = [frontmatter, '', `# ${title}`];
    if (opts.showHeader !== false) {
      const displayTime = opts.displayTime || new Date(exportedAt).toLocaleString();
      const metaText = opts.showUrl && mergedMeta.url ? `${displayTime} · ${mergedMeta.url}` : displayTime;
      lines.push(`> ${metaText}`);
    }
    lines.push('');

    const blocks = turns
      .filter((t) => t.bodyMd && t.bodyMd.trim())
      .map((t) => {
        const icon = t.role === 'user' ? '🙋‍♂️' : t.role === 'assistant' ? '🤖' : '💬';
        return `## ${icon} ${t.roleLabel} (#${t.idx})\n\n${t.bodyMd.trim()}`;
      });

    lines.push(blocks.join('\n\n---\n\n'));
    return lines.join('\n').trim() + '\n';
  }

  function escapeXmlAttr(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function buildContextPacket(turns, meta = {}) {
    const attrs = [
      `source="${escapeXmlAttr(meta.source || 'generic')}"`,
      `title="${escapeXmlAttr(meta.title || 'Untitled')}"`,
    ];
    if (meta.model) attrs.push(`model="${escapeXmlAttr(meta.model)}"`);

    const turnXml = turns
      .filter((t) => {
        const body = (t.contextMd !== undefined ? t.contextMd : t.bodyMd) || '';
        return body.trim().length > 0;
      })
      .map((t) => {
        const role = t.role === 'user' || t.role === 'assistant' ? t.role : 'other';
        const body = ((t.contextMd !== undefined ? t.contextMd : t.bodyMd) || '').trim();
        return `  <turn role="${role}">\n${body}\n  </turn>`;
      });

    return `<conversation ${attrs.join(' ')}>\n${turnXml.join('\n')}\n</conversation>\n`;
  }

  async function saveNoteToLocalVault(dirHandle, filename, content, conversationId = '') {
    if (!dirHandle || typeof dirHandle.getFileHandle !== 'function') {
      throw new Error('Invalid Local Vault directory handle');
    }

    let targetName = filename;
    let existingText = '';

    if (conversationId && typeof dirHandle.values === 'function') {
      try {
        for await (const entry of dirHandle.values()) {
          if (!entry || entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
          const file = await entry.getFile();
          const text = await file.text();
          const parsed = parseFrontmatter(text);
          if (parsed.hasFrontmatter && parsed.data.conversation_id === conversationId) {
            targetName = entry.name;
            existingText = text;
            break;
          }
        }
      } catch (_) {}
    }

    if (!existingText) {
      try {
        const existingHandle = await dirHandle.getFileHandle(targetName, { create: false });
        const existingFile = await existingHandle.getFile();
        existingText = await existingFile.text();
      } catch (_) {}
    }

    let finalContent = content;
    let merged = false;
    if (existingText) {
      const existingParsed = parseFrontmatter(existingText);
      const sameId =
        !conversationId ||
        !existingParsed.data.conversation_id ||
        existingParsed.data.conversation_id === conversationId;
      if (existingParsed.hasFrontmatter && sameId) {
        finalContent = mergeProtectiveFrontmatter(existingText, content);
        merged = true;
      }
    }

    const fileHandle = await dirHandle.getFileHandle(targetName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(finalContent);
    await writable.close();

    return {
      filename: targetName,
      merged,
      bytes: utf8ByteLength(finalContent),
    };
  }

  function buildObsidianNewUri(filename, content = '', opts = {}) {
    const cleanName = String(filename || 'chat-note.md').replace(/\.md$/i, '');
    if (opts.useClipboard) {
      return `obsidian://new?name=${encodeURIComponent(cleanName)}&clipboard=true`;
    }
    if (opts.omitContent) {
      return `obsidian://new?name=${encodeURIComponent(cleanName)}`;
    }
    return `obsidian://new?name=${encodeURIComponent(cleanName)}&content=${encodeURIComponent(String(content || ''))}`;
  }

  async function openInObsidianWithGuard(filename, content, handlers = {}) {
    const maxBytes = Number.isFinite(handlers.maxBytes) ? handlers.maxBytes : OBSIDIAN_URI_MAX_BYTES;
    const maxUriChars = Number.isFinite(handlers.maxUriChars) ? handlers.maxUriChars : OBSIDIAN_URI_MAX_CHARS;
    const bytes = utf8ByteLength(content);
    const fullUri = buildObsidianNewUri(filename, content);

    if (bytes <= maxBytes && fullUri.length <= maxUriChars) {
      if (typeof handlers.openUri === 'function') handlers.openUri(fullUri);
      return { mode: 'uri', uri: fullUri, bytes, copied: false };
    }

    let copied = false;
    if (typeof handlers.copyToClipboard === 'function') {
      copied = !!(await handlers.copyToClipboard(content));
    }
    const uri = buildObsidianNewUri(filename, '', {
      useClipboard: copied,
      omitContent: !copied,
    });
    if (copied && typeof handlers.openUri === 'function') {
      handlers.openUri(uri);
    }
    return { mode: 'clipboard-fallback', uri, bytes, copied };
  }

  /* ==========================================================================
   * Site Adapters (auto-assembled from src/adapters/*.js)
   * ======================================================================== */
  const BUILTIN_ADAPTERS = [
  /* --- Adapter: chatgpt.js --- */
  (() => {
    const blobCache = new Map();
    const turnGenImgs = new Map();

    function canvasToDataUrlLocal(cvs) {
      try {
        const webp = cvs.toDataURL('image/webp', 0.9);
        if (webp && webp.startsWith('data:image/webp')) return webp;
      } catch (_) {}
      return cvs.toDataURL('image/png');
    }

    const THINK_HEADER_RE = /^(思考|已深度思考|已思考|thought|reasoned|thinking|顯示思考過程)/i;

    const adapter = {
      id: 'chatgpt',
      name: 'ChatGPT',
      matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*'],
      safeMode: true,
      transcriptSel: '[data-rail-chat-transcript], [data-thread-find-target="conversation"]',
      turnSel: '[data-turn-key], [data-testid^="conversation-turn"], [data-turn-id]',
      unitSel: '[data-content-search-unit-key], [data-chatgpt-search-unit-key]',
      userSel: '[data-user-message-bubble], [data-message-author-role="user"], [data-transcript-key^="user-message-"], [data-content-search-unit-key$=":user"], [data-chatgpt-search-unit-key$=":user"], .group\\/user-message',
      asstSel: '[data-response-body], [data-dil-response], [data-message-author-role="assistant"], [data-markdown-text-style="assistant-message"]',
      guardSel: 'pre, code, .markdown, [data-markdown-text-style], [data-response-body], [data-dil-response], [data-user-message-bubble], [data-message-author-role="user"]',
      minRowButtons: 3,
      skipUserButton: true,
      extraPrintCss: `
        [data-turn-key],
        [data-testid^="conversation-turn"],
        [data-turn-id],
        [data-virtualized-turn],
        [data-virtualized-turn-content],
        [data-content-search-unit-key],
        [data-chatgpt-search-unit-key],
        [data-transcript-key],
        [data-message-author-role],
        [data-response-body],
        [data-dil-response],
        .group\\/user-message {
          display: block !important;
          position: static !important;
          width: 100% !important;
          max-width: 100% !important;
          min-height: 0 !important;
          height: auto !important;
          margin: 0 !important;
          padding: 0 !important;
          border: 0 !important;
          box-shadow: none !important;
          background: transparent !important;
          transform: none !important;
        }
        [class*="min-h-"]:not(pre):not(code):not(img):not(svg):not(.katex) {
          min-height: 0 !important;
        }
        div[class*="border-l"]:not([data-ai-role="user"]),
        div[class*="border-s"]:not([data-ai-role="user"]),
        section[class*="border-l"],
        article[class*="border-l"] {
          border-left: 0 !important;
          border-inline-start: 0 !important;
        }
        [data-turn-key] > div,
        [data-testid^="conversation-turn"] > div,
        [data-content-search-unit-key] > div,
        [data-chatgpt-search-unit-key] > div,
        [data-message-author-role] > div {
          min-height: 0 !important;
          height: auto !important;
          max-width: 100% !important;
          padding: 0 !important;
          margin: 0 !important;
          border-left: 0 !important;
          border-inline-start: 0 !important;
        }
        [data-turn-key] div[class*="pb-"]:not([data-ai-role="user"]),
        [data-turn-key] div[class*="py-"]:not([data-ai-role="user"]),
        [data-testid^="conversation-turn"] div[class*="pb-"]:not([data-ai-role="user"]),
        [data-testid^="conversation-turn"] div[class*="py-"]:not([data-ai-role="user"]) {
          padding-top: 0 !important;
          padding-bottom: 0 !important;
        }
        [data-ai-role="user"],
        [data-ai-role="user"] > div {
          align-items: stretch !important;
          justify-content: flex-start !important;
          align-self: stretch !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          max-width: 100% !important;
          text-align: left !important;
        }
        [data-ai-role="user"] {
          display: block !important;
          width: 100% !important;
          max-width: 100% !important;
          background-color: #f0f6ff !important;
          color: #0f172a !important;
          border: 0 !important;
          border-left: 3px solid #3b82f6 !important;
          border-radius: 6px !important;
          padding: 9px 14px !important;
          margin: 0 !important;
        }
        [data-ai-role="user"] [data-user-message-bubble],
        [data-ai-role="user"] div[class*="bg-"],
        [data-ai-role="user"] div[class*="rounded-"] {
          background: transparent !important;
          border: 0 !important;
          border-radius: 0 !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
          width: auto !important;
          max-width: 100% !important;
        }
        [data-virtualized-turn-content] {
          content-visibility: visible !important;
          contain-intrinsic-size: auto !important;
          display: block !important;
          opacity: 1 !important;
          visibility: visible !important;
        }
        img[data-ai-solidified="1"] {
          opacity: 1 !important;
          visibility: visible !important;
          display: block !important;
          position: static !important;
          width: auto !important;
          max-width: 100% !important;
          height: auto !important;
          max-height: 520px !important;
          border-radius: 12px !important;
          margin: 10px 0 !important;
        }
      `,
      hooks: {
        onCleanup() {
          blobCache.clear();
          turnGenImgs.clear();
        },
        findCopyButtons(scope) {
          const re = /copy|复制|複製|复製|コピー/i;
          return [...scope.querySelectorAll('button[aria-label], [data-testid="copy-turn-action-button"]')].filter(
            (b) => b.matches('[data-testid="copy-turn-action-button"]') || re.test(b.getAttribute('aria-label') || '')
          );
        },
        isCodeCopyButton(btn) {
          if (btn.closest('pre, code, [data-code-block], [data-code-block-controls], [data-block-actions="true"], [data-markdown-table="true"]')) return true;
          if (btn.matches('[data-testid="copy-turn-action-button"]')) return false;
          const label = btn.getAttribute('aria-label') || '';
          const inTurnActions = !!btn.closest('.turn-action-controls, [class*="turn-action"], [class*="actionRow"]');
          if (/表格|table/i.test(label) && !inTurnActions) return true;
          if (/图像|image/i.test(label) && !inTurnActions) return true;
          return false;
        },
        isUserCopyButton(btn) {
          if (btn.closest('.turn-action-controls, [class*="turn-action"]')) return false;
          if (btn.closest('[data-content-search-unit-key$=":user"], [data-chatgpt-search-unit-key$=":user"], [data-transcript-key^="user-message-"], [data-user-message-bubble], [data-message-author-role="user"]')) {
            return true;
          }
          const label = (btn.getAttribute('aria-label') || '').trim();
          return /^(复制消息|copy message)$/i.test(label) && !!btn.closest('.group\\/user-message');
        },
        cleanCodeCopyButton(btn) {
          const ctrl = btn.closest('[data-code-block-controls], [data-block-actions="true"]');
          if (ctrl) ctrl.remove();
          else btn.remove();
        },
        isProtectedButton(btn) {
          if (btn.querySelector('img, canvas')) return true;
          return !!btn.closest('[data-dil-response], [data-client-defined-widget]');
        },
        onGrabTurn(el, turnId) {
          el.querySelectorAll('img').forEach((img) => {
            const src = img.currentSrc || img.src;
            if (!src) return;
            let dataUrl = src.startsWith('data:') ? src : blobCache.get(src);

            if (!dataUrl && img.complete && img.naturalWidth > 0) {
              try {
                const cvs = document.createElement('canvas');
                cvs.width = img.naturalWidth;
                cvs.height = img.naturalHeight;
                cvs.getContext('2d').drawImage(img, 0, 0);
                dataUrl = canvasToDataUrlLocal(cvs);
                blobCache.set(src, dataUrl);
              } catch (_) {}
            }

            const inUnit = img.closest('[data-content-search-unit-key], [data-chatgpt-search-unit-key]');
            if (dataUrl && !inUnit && turnId) {
              const list = turnGenImgs.get(turnId) || [];
              if (!list.includes(dataUrl)) {
                list.push(dataUrl);
                turnGenImgs.set(turnId, list);
              }
            }
          });
        },
        prepareClone(origEl, cloneEl, turnId) {
          if (turnId && origEl) adapter.hooks.onGrabTurn(origEl, turnId);

          const origImgs = (origEl || cloneEl).querySelectorAll('img');
          const cloneImgs = cloneEl.querySelectorAll('img');

          origImgs.forEach((img, idx) => {
            const cImg = cloneImgs[idx];
            if (!cImg) return;
            const src = img.currentSrc || img.src;
            const dataUrl = blobCache.get(src);
            if (dataUrl) {
              cImg.src = dataUrl;
              cImg.removeAttribute('srcset');
              cImg.removeAttribute('loading');
              cImg.className = '';
              cImg.setAttribute('data-ai-solidified', '1');
              cImg.style.cssText = 'display:block!important;opacity:1!important;visibility:visible!important;max-width:100%!important;height:auto!important;border-radius:8px!important;margin:6px 0!important;';
            }
          });

          cloneEl.querySelectorAll('img').forEach((cImg) => {
            if (!cImg.closest('[data-content-search-unit-key], [data-chatgpt-search-unit-key]')) {
              let shell = cImg.parentElement;
              while (
                shell &&
                shell.parentElement &&
                shell.parentElement !== cloneEl &&
                !shell.parentElement.querySelector('[data-content-search-unit-key], [data-chatgpt-search-unit-key]')
              ) {
                shell = shell.parentElement;
              }
              if (shell && !shell.querySelector('[data-content-search-unit-key], [data-chatgpt-search-unit-key]')) {
                shell.remove();
              }
            }
          });

          const genList = (turnId && turnGenImgs.get(turnId)) || [];
          if (genList.length > 0) {
            const asstUnit =
              cloneEl.querySelector('[data-content-search-unit-key*=":assistant"], [data-chatgpt-search-unit-key*=":assistant"]') ||
              [...cloneEl.querySelectorAll('[data-content-search-unit-key], [data-chatgpt-search-unit-key]')].find(
                (u) => !u.getAttribute('data-content-search-unit-key')?.endsWith(':user') && !u.getAttribute('data-chatgpt-search-unit-key')?.endsWith(':user')
              );

            if (asstUnit) {
              const oldWrap = asstUnit.querySelector('[data-ai-gen-injected="1"]');
              if (oldWrap) oldWrap.remove();
              const wrap = document.createElement('div');
              wrap.setAttribute('data-ai-gen-injected', '1');
              wrap.style.cssText = 'margin: 8px 0 16px 0; display: block;';
              genList.forEach((dUrl) => {
                const gImg = document.createElement('img');
                gImg.src = dUrl;
                gImg.setAttribute('data-ai-solidified', '1');
                gImg.style.cssText =
                  'display:block!important;opacity:1!important;visibility:visible!important;position:static!important;width:100%!important;max-width:480px!important;height:auto!important;border-radius:12px!important;margin:10px 0!important;';
                wrap.appendChild(gImg);
              });
              asstUnit.insertBefore(wrap, asstUnit.firstChild);
            }
          }
        },
        hasPendingRender(sc) {
          return !!sc.querySelector('[data-virtualized-turn-content]:empty, [data-talvt-turn-state="pending"], [data-dil-response]:empty');
        },
        hasVirtualizedList(sc) {
          return !!sc.querySelector('[data-virtualized-turn-content], [data-talvt-turn-state], [data-dil-response], [data-turn-key]');
        },
        extractTurnIndex(el) {
          const tid = el.getAttribute('data-testid') || '';
          const m = tid.match(/conversation-turn-(\d+)/);
          return m ? parseInt(m[1], 10) : null;
        },
        cleanExtra(el) {
          el.querySelectorAll('#thread-bottom-container, [data-chatgpt-composer], [data-thread-scroll-footer], [data-thread-composer-backdrop]').forEach((n) => n.remove());
          el.querySelectorAll('button[aria-label*="生成的图像"], button[aria-label*="generated image" i]').forEach((b) => {
            if (!b.querySelector('img, canvas')) b.remove();
          });
          el.querySelectorAll('[data-block-actions="true"], [data-markdown-copy="exclude"], .turn-action-controls').forEach((n) => {
            if (n.matches('[data-ai-role]') || n.querySelector('[data-ai-role]')) return;
            if (n.matches(adapter.unitSel) || n.querySelector(adapter.unitSel)) return;
            if (n.matches(adapter.guardSel) || n.querySelector(adapter.guardSel)) return;
            n.remove();
          });
          el.querySelectorAll('h5, h6, [data-testid*="author"], [class*="author-name"], [class*="avatar"]').forEach((n) => {
            if (n.matches('[data-ai-role]') || n.querySelector('[data-ai-role]')) return;
            const txt = (n.textContent || '').trim();
            if (txt && /^(You said|你说|你說|你說了|ChatGPT|ChatGPT said|ChatGPT 说|ChatGPT 說)[:：]?$/i.test(txt)) {
              n.remove();
            }
          });
        },
        extractConversationId(url) {
          const m = String(url || '').match(/\/(?:g\/[^/]+\/)?c\/([a-zA-Z0-9-]+)/);
          return m ? m[1] : '';
        },
        extractModel(doc) {
          const slugEl = doc.querySelector('[data-message-model-slug]');
          if (slugEl) {
            const slug = (slugEl.getAttribute('data-message-model-slug') || '').trim();
            if (slug) return slug;
          }
          const btn = doc.querySelector('[data-testid="model-switcher-dropdown-button"]');
          return btn ? (btn.textContent || '').trim() : '';
        },
        extractTitle(doc) {
          return String(doc.title || '').replace(/\s*[-|]\s*ChatGPT\s*$/i, '').trim() || 'ChatGPT';
        },
        extractThinking(el) {
          const results = [];
          const seen = new Set();
          el.querySelectorAll('[class*="thought"], [class*="reasoning"], details').forEach((node) => {
            if (seen.has(node)) return;
            seen.add(node);
            const text = (node.textContent || '').trim();
            const collapsed = node.tagName.toLowerCase() === 'details'
              ? !node.hasAttribute('open')
              : !!node.querySelector('button[aria-expanded="false"]');
            if (text || collapsed) results.push({ text, collapsed, el: node });
          });
          el.querySelectorAll('button[aria-expanded="false"]').forEach((btn) => {
            const label = (btn.textContent || '').trim();
            if (THINK_HEADER_RE.test(label) && !seen.has(btn)) {
              seen.add(btn);
              results.push({ text: label, collapsed: true, el: btn });
            }
          });
          return results;
        },
      },
    };
    return adapter;
  })(),
  /* --- Adapter: claude.js --- */
  (() => {
    const adapter = {
      id: 'claude',
      name: 'Claude',
      matches: ['https://claude.ai/*'],
      safeMode: false,
      transcriptSel: '[data-testid="transcript-list"], [data-claude-chat-column="true"], [data-testid="chat-column"]',
      turnSel: '[data-testid="transcript-row"], article[data-transcript-row="true"], [data-test-render-count], .group.relative',
      unitSel: '[data-cds="UserMessage"], [data-cds="AssistantMessage"], [data-testid="assistant-message"], [data-testid="user-message"], .font-claude-message, .font-user-message',
      userSel: '[data-cds="UserMessage"], [data-perf-row="human"], [data-testid="user-message"], .font-user-message',
      asstSel: '[data-cds="AssistantMessage"], [data-testid="assistant-message"], [data-perf-row="assistant"], .font-claude-message, [data-is-streaming]',
      guardSel: 'pre, code, [data-cds="UserMessage"], [data-cds="AssistantMessage"], [data-testid="assistant-message"], .font-claude-message, [data-testid="user-message"], .font-user-message',
      minRowButtons: 2,
      skipUserButton: true,
      extraPrintCss: `
        .font-user-message, [data-testid="user-message"] {
          background-color: #eff6ff !important;
          color: #0f172a !important;
          border-left: 3px solid #3b82f6 !important;
          border-radius: 8px !important;
          padding: 10px 14px !important;
        }
      `,
      hooks: {
        getTurnId(el) {
          const dataOf = el.getAttribute('data-of') || el.querySelector('[data-of]')?.getAttribute('data-of');
          if (dataOf) return dataOf;
          const turnKey = el.getAttribute('data-turn-key') || el.querySelector('[data-turn-key]')?.getAttribute('data-turn-key');
          if (turnKey) return turnKey;
          const idxAttr = el.getAttribute('data-index') ?? el.getAttribute('data-rs-index');
          if (idxAttr !== null && idxAttr !== '') return `claude-turn-${idxAttr}`;
          return '';
        },
        extractTurnIndex(el) {
          const rawIdx = el.getAttribute('data-index') ?? el.getAttribute('data-rs-index');
          if (rawIdx !== null && rawIdx !== '') {
            const parsed = parseInt(rawIdx, 10);
            if (!Number.isNaN(parsed)) return parsed;
          }
          const posHolder = el.hasAttribute('data-message-position')
            ? el
            : el.querySelector('[data-message-position]');
          if (posHolder) {
            const pos = parseInt(posHolder.getAttribute('data-message-position') || '', 10);
            if (!Number.isNaN(pos)) return pos - 1;
          }
          return null;
        },
        hasVirtualizedList(sc) {
          return sc.matches('[data-testid="transcript-list"]') ||
            !!sc.querySelector('[data-rocksteady-sizer], [data-rs-index], [data-testid="transcript-list"]');
        },
        isCodeCopyButton(btn) {
          if (btn.matches('[data-testid="action-bar-copy"]')) return false;
          if (btn.closest('[data-cds="MessageActions"], [data-testid="message-actions"], [data-testid="user-message-actions"]')) {
            return false;
          }
          if (btn.closest('pre, code, [class*="code-block"]')) return true;
          const wrap = btn.parentElement && btn.parentElement.parentElement;
          if (
            wrap &&
            !wrap.matches(adapter.unitSel) &&
            !wrap.matches(adapter.turnSel) &&
            !wrap.querySelector(adapter.unitSel) &&
            wrap.querySelector('pre')
          ) {
            return true;
          }
          return false;
        },
        cleanExtra(el) {
          el.querySelectorAll(
            '[data-cds="MessageActions"], .cds-message-actions-outset, [data-testid="message-actions"], [data-testid="user-message-actions"]'
          ).forEach((n) => {
            if (n.matches('[data-ai-role]') || n.querySelector('[data-ai-role]')) return;
            if (n.matches(adapter.unitSel) || n.querySelector(adapter.unitSel)) return;
            if (n.matches(adapter.guardSel) || n.querySelector(adapter.guardSel)) return;
            n.remove();
          });
        },
        findCopyButtons(scope) {
          const re = /copy|复制/i;
          return [...scope.querySelectorAll('button[data-testid="action-bar-copy"], button[aria-label]')].filter(
            (b) => b.matches('[data-testid="action-bar-copy"]') || re.test(b.getAttribute('aria-label') || '')
          );
        },
        extractConversationId(url) {
          const m = String(url || '').match(/\/chat\/([a-zA-Z0-9-]+)/);
          return m ? m[1] : '';
        },
        extractModel(doc) {
          const el = doc.querySelector('[data-testid="model-selector-dropdown"]');
          return el ? (el.textContent || '').trim() : '';
        },
        extractTitle(doc) {
          return String(doc.title || '').replace(/\s*[-|]\s*Claude\s*$/i, '').trim() || 'Claude';
        },
        extractThinking(el) {
          const results = [];
          el.querySelectorAll('[class*="thinking"], details').forEach((node) => {
            const text = (node.textContent || '').trim();
            const collapsed = node.tagName.toLowerCase() === 'details'
              ? !node.hasAttribute('open')
              : !!node.querySelector('[aria-expanded="false"]');
            if (text || collapsed) results.push({ text, collapsed, el: node });
          });
          return results;
        },
      },
    };
    return adapter;
  })(),
  /* --- Adapter: deepseek.js --- */
  (() => {
    const adapter = {
      id: 'deepseek',
      name: 'DeepSeek',
      matches: ['https://chat.deepseek.com/*'],
      safeMode: false,
      transcriptSel: '.ds-virtual-list, .ds-virtual-list-items',
      turnSel: '[data-virtual-list-item-key]',
      unitSel: '[data-virtual-list-item-key]',
      userSel: '[data-role="user"], [data-message-author-role="user"], [class*="user-message"], .fbb737a4',
      asstSel: '.ds-markdown',
      guardSel: 'pre, code, .ds-markdown, .md-code-block, .fbb737a4, [data-role="user"], [data-message-author-role="user"]',
      minRowButtons: 4,
      skipUserButton: true,
      extraPrintCss: `
        [data-virtual-list-item-key],
        [data-virtual-list-item-key] > div {
          position: relative !important;
          transform: none !important;
          min-height: 0 !important;
          height: auto !important;
          max-height: none !important;
          break-after: auto !important;
          page-break-after: auto !important;
        }
        [data-virtual-list-item-key]::before,
        [data-virtual-list-item-key]::after,
        .ds-message::before,
        .ds-message::after {
          display: none !important;
          content: none !important;
        }
        [data-virtual-list-item-key] {
          margin: 0 0 12px !important;
          padding: 0 !important;
        }
        [data-virtual-list-item-key]:last-child,
        [data-virtual-list-item-key]:last-child > div:last-child {
          margin-bottom: 0 !important;
          padding-bottom: 0 !important;
          min-height: 0 !important;
        }
        .fbb737a4, [data-ai-role="user"] > div:first-child {
          background-color: #eff6ff !important;
          color: #0f172a !important;
          border-left: 3px solid #3b82f6 !important;
          border-radius: 8px !important;
          padding: 10px 14px !important;
        }
      `,
      hooks: {
        findCopyButtons(scope) {
          return [...scope.querySelectorAll('.ds-button[role="button"], .ds-icon-button')].filter((b) => {
            const inTurn = b.closest('[data-virtual-list-item-key]') || (scope !== document && scope.querySelector && scope.querySelector('.ds-markdown'));
            if (!inTurn) return false;
            if (!b.querySelector('svg')) return false;
            if ((b.textContent || '').trim()) return false;
            const parent = b.parentElement;
            if (parent && parent.firstElementChild === b && parent.querySelectorAll('[role="button"], .ds-icon-button').length >= 3) {
              return true;
            }
            const row = b.closest('.ds-flex');
            if (!row || row.closest('pre, code, .md-code-block')) return false;
            const rowBtns = [...row.querySelectorAll('.ds-button[role="button"], .ds-icon-button')].filter(
              (btn) => !btn.closest('pre, code, .md-code-block') && !!btn.querySelector('svg') && !(btn.textContent || '').trim()
            );
            return rowBtns.length >= 3 && rowBtns[0] === b;
          });
        },
        isCodeCopyButton(btn) {
          return !!btn.closest('pre, code, .md-code-block');
        },
        inferRole(el) {
          if (!el.querySelector('.ds-markdown') && !el.matches('.ds-markdown')) return 'user';
          return null;
        },
        hasVirtualizedList(sc) {
          return !!sc.querySelector('.ds-virtual-list-items');
        },
        extractTurnIndex(el) {
          const vKey = el.getAttribute('data-virtual-list-item-key');
          return vKey && /^\d+$/.test(vKey) ? parseInt(vKey, 10) : null;
        },
        extractConversationId(url) {
          const m = String(url || '').match(/\/a\/chat\/s\/([a-zA-Z0-9-]+)/);
          return m ? m[1] : '';
        },
        extractModel(doc) {
          const el = doc.querySelector('[class*="model-selector"], [data-testid*="model"]');
          return el ? (el.textContent || '').trim() : '';
        },
        extractTitle(doc) {
          return String(doc.title || '').replace(/\s*[-|]\s*DeepSeek\s*$/i, '').trim() || 'DeepSeek';
        },
        extractThinking(el) {
          const results = [];
          el.querySelectorAll('.ds-think-content, [class*="think"]').forEach((node) => {
            const text = (node.textContent || '').trim();
            const collapsed = !!node.querySelector('[aria-expanded="false"]') || node.getAttribute('aria-expanded') === 'false';
            if (text || collapsed) results.push({ text, collapsed, el: node });
          });
          return results;
        },
      },
    };
    return adapter;
  })(),
  /* --- Adapter: gemini.js --- */
  (() => {
    const GEMINI_BODY = 'message-content, .model-response-text, .markdown';

    // 回复的外层也可能带有 thought 类名。真正的思考区可以包含自己的 Markdown。
    function containsGeminiAnswer(node) {
      if (node.closest('model-thoughts')) return false;
      return node.matches(GEMINI_BODY) ||
        [...node.querySelectorAll(GEMINI_BODY)].some(el => !el.closest('model-thoughts'));
    }

    const adapter = {
      id: 'gemini',
      name: 'Gemini',
      matches: ['https://gemini.google.com/*'],
      safeMode: false,
      transcriptSel: 'infinite-scroller.chat-history, chat-window-content, main',
      turnSel: '.conversation-container, user-query, model-response',
      unitSel: 'user-query, model-response',
      userSel: 'user-query, .user-query-container',
      asstSel: 'model-response, .model-response-text, message-content',
      guardSel: 'pre, code, message-content, .markdown, user-query, .user-query-container',
      minRowButtons: 2,
      skipUserButton: true,
      skipShadow: true,
      extraPrintCss: `
        user-query {
          display: block !important;
          background-color: #eff6ff !important;
          color: #0f172a !important;
          border-left: 3px solid #3b82f6 !important;
          border-radius: 8px !important;
          padding: 10px 14px !important;
          margin: 12px 0 !important;
        }
        message-actions, .response-footer, bard-avatar, .avatar-gutter, .cdk-visually-hidden {
          display: none !important;
        }
      `,
      hooks: {
        containsAnswer: containsGeminiAnswer,
        hasVisibleContent(el, isVisible) {
          // Gemini 的回复外壳可能没有尺寸，只用正文判断，避免把操作按钮当成回复。
          return el.matches('model-response') &&
            [...el.querySelectorAll(GEMINI_BODY)].some(body => !body.closest('model-thoughts') && isVisible(body));
        },
        getTurnId(el) {
          if (el.id) return el.id;
          const innerWithId = el.querySelector('[id^="user-query"], [id^="model-response"], [data-test-id]');
          if (innerWithId && innerWithId.id) return innerWithId.id;
          const sig = (el.textContent || '').replace(/\s+/g, '').slice(0, 40);
          return sig ? 'gem_' + sig : '';
        },
        extractTurnIndex(el) {
          const parent = el.parentElement;
          if (!parent) return null;
          const siblings = [...parent.children].filter((c) => c.matches('.conversation-container, user-query, model-response'));
          const idx = siblings.indexOf(el);
          return idx >= 0 ? idx : null;
        },
        hasVirtualizedList(sc) {
          return sc.tagName.toLowerCase() === 'infinite-scroller' || !!sc.querySelector('infinite-scroller');
        },
        findCopyButtons(scope) {
          const re = /copy|复制|複製|コピー/i;
          return [...scope.querySelectorAll('copy-button button, button[data-test-id*="copy"], button[aria-label], button[mattooltip]')].filter((b) => {
            if (b.closest('bard-sidenav')) return false;
            if (b.closest('copy-button')) return true;
            const label = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.getAttribute('data-test-id') || '');
            return re.test(label);
          });
        },
        isCodeCopyButton(btn) {
          return !!btn.closest('pre, code, code-block, .code-block');
        },
        cleanCodeCopyButton(btn) {
          const header = btn.closest('.code-block-decoration, .buttons');
          if (header) header.remove();
          else btn.remove();
        },
        cleanExtra(el) {
          el.querySelectorAll(
            'message-actions, .response-footer, tts-control, thumb-up-button, thumb-down-button, regenerate-button, .cdk-visually-hidden'
          ).forEach((n) => n.remove());
        },
        extractConversationId(url) {
          const m = String(url || '').match(/\/app\/([a-zA-Z0-9_-]+)/);
          return m ? m[1] : '';
        },
        extractModel(doc) {
          const el = doc.querySelector('[data-test-id="bard-mode-menu-button"], .gds-label-l, [class*="model-name"]');
          return el ? (el.textContent || '').trim() : '';
        },
        extractTitle(doc) {
          return String(doc.title || '').replace(/\s*[-|]\s*Gemini\s*$/i, '').replace(/^Google\s+Gemini\s*[-|]?\s*/i, '').trim() || 'Gemini';
        },
        extractThinking(el) {
          const results = [];
          el.querySelectorAll('model-thoughts, [class*="thought"]').forEach((node) => {
            if (containsGeminiAnswer(node)) return;
            const text = (node.textContent || '').trim();
            const collapsed = !!node.querySelector('[aria-expanded="false"]');
            if (text || collapsed) results.push({ text, collapsed, el: node });
          });
          return results;
        },
      },
    };
    return adapter;
  })(),
  /* --- Adapter: workbuddy.js --- */
  (() => {
    function isCollapsedProcessNode(node) {
      if (!node) return false;
      if (node.classList && node.classList.contains('cr-collapse--collapsed')) return true;
      const children = node.children ? [...node.children] : [];
      return children.some(
        (c) => c.classList && c.classList.contains('cr-collapse__content') && c.getAttribute('aria-hidden') === 'true'
      );
    }

    function collectOuterProcessNodes(el) {
      if (!el || typeof el.querySelectorAll !== 'function') return [];
      const all = [...el.querySelectorAll('section.cr-process-row')];
      const outer = all.filter((node) => !all.some((other) => other !== node && other.contains(node)));
      el.querySelectorAll('.cr-reasoning').forEach((node) => {
        if (!node.closest('section.cr-process-row') && !outer.includes(node)) {
          outer.push(node);
        }
      });
      return outer;
    }

    const adapter = {
      id: 'workbuddy',
      name: 'WorkBuddy',
      matches: ['https://www.workbuddy.cn/app*', 'https://workbuddy.cn/app*'],
      safeMode: false,
      transcriptSel: '.cr-message-list-viewport, .cr-theme.conversation-timeline, [data-testid="conversation-shell"]',
      turnSel: '.cr-document__virtual-item, [data-cr-frame="true"]',
      unitSel: '.cr-self-message, .cr-agent',
      userSel: '.cr-self-message, .cr-frame--right',
      asstSel: '.cr-agent, .cr-frame--left',
      guardSel: 'pre, code, .cr-markdown, .cr-user-content, .cr-self-bubble, .cr-agent__content, .artifact-slot-panel__card',
      minRowButtons: 2,
      skipUserButton: true,
      extraPrintCss: `
        .cr-theme[data-cr-theme="light"] {
          --cr-internal-text-primary: #0d0d0d;
          --cr-text-primary: #0d0d0d;
          --cr-internal-bg-primary: #ffffff;
          --cr-bg-primary: #ffffff;
          --cr-internal-bg-code: #f8fafc;
          --cr-internal-bg-code-header: #f3f4f6;
          --cr-bg-code-header: #f3f4f6;
          --cr-bg-code-inline: #f1f5f9;
          --cr-internal-border-default: #d1d5db;
          --cr-border-default: #d1d5db;
          --cr-code-fg: #24292e;
          color: #0d0d0d !important;
          background: transparent !important;
        }
        .cr-markdown, .cr-markdown p, .cr-markdown li, .cr-markdown h1, .cr-markdown h2, .cr-markdown h3, .cr-markdown h4, .cr-markdown strong, .cr-markdown blockquote, .cr-user-content {
          color: #0d0d0d !important;
        }
        .cr-blockquote, .cr-markdown blockquote {
          border-left-color: #cbd5e1 !important;
          color: #334155 !important;
        }
        .cr-frame, .cr-frame--right, .cr-frame--left, .cr-frame__content {
          display: block !important;
          width: 100% !important;
          max-width: 100% !important;
        }
        .cr-self-message, .cr-self-message__content, .cr-self-bubble {
          display: block !important;
          max-width: 100% !important;
        }
        .cr-self-bubble {
          background-color: #eff6ff !important;
          color: #0f172a !important;
          border-left: 3px solid #3b82f6 !important;
          border-radius: 8px !important;
          padding: 10px 14px !important;
          margin: 8px 0 !important;
        }
        [data-content-block-type="resource_link"] {
          display: inline-flex !important;
          align-items: center !important;
          gap: 4px !important;
          padding: 1px 7px !important;
          border: 1px solid #cbd5e1 !important;
          border-radius: 6px !important;
          background: #f8fafc !important;
          color: #0f172a !important;
          font-size: 0.9em !important;
          margin-right: 4px !important;
        }
        .cr-process-row[data-ai-thinking="1"] {
          border-left: 2px solid #cbd5e1 !important;
          padding-left: 10px !important;
          margin: 8px 0 !important;
          color: #475569 !important;
          background: #f8fafc !important;
          border-radius: 4px !important;
        }
        .cr-table-block__scroller {
          overflow: visible !important;
          max-height: none !important;
          background: #ffffff !important;
          border: 1px solid #d1d5db !important;
          border-radius: 6px !important;
        }
        .cr-table-block table, .cr-table-block tr, .cr-table-block td {
          background: #ffffff !important;
          color: #0d0d0d !important;
          border-color: #d1d5db !important;
        }
        .cr-table-block th {
          background: #f3f4f6 !important;
          color: #0d0d0d !important;
          border-color: #d1d5db !important;
        }
        .cr-code-like-box, .cr-code-like-box__content {
          background: #f8fafc !important;
          border: 1px solid #e2e8f0 !important;
          border-radius: 6px !important;
        }
        pre.cr-code-block__pre {
          background: transparent !important;
          color: #1e293b !important;
        }
        .cr-markdown code, .cr-inline-code {
          background-color: #f1f5f9 !important;
          color: #0f172a !important;
          padding: 1px 4px !important;
          border-radius: 4px !important;
        }
        pre code, .cr-code-block__pre code {
          background: transparent !important;
          padding: 0 !important;
          border-radius: 0 !important;
        }
        .artifact-slot-panel {
          margin: 8px 0 !important;
        }
        .artifact-slot-panel__card {
          display: flex !important;
          align-items: center !important;
          gap: 8px !important;
          padding: 8px 12px !important;
          border: 1px solid #d1d5db !important;
          border-radius: 8px !important;
          background: #f8fafc !important;
          color: #0f172a !important;
          break-inside: avoid !important;
        }
        .artifact-slot-panel__card-subtitle {
          color: #64748b !important;
          font-size: 0.88em !important;
          margin-left: 8px !important;
        }
        .cr-agent__header, .cr-toolbar, .conversation-finished-footer__feedback, .artifact-slot-panel__actions, .artifact-slot-panel__card-main, .cr-code-like-box__header {
          display: none !important;
        }
      `,
      hooks: {
        getTurnId(el) {
          const frame = el.matches('[data-cr-frame-id]') ? el : el.querySelector('[data-cr-frame-id]');
          const frameId = frame ? frame.getAttribute('data-cr-frame-id') : '';
          if (frameId) return frameId;
          const msgHolder = el.matches('[data-message-id], [data-user-message-id]')
            ? el
            : el.querySelector('[data-message-id], [data-user-message-id]');
          const msgId = msgHolder ? (msgHolder.getAttribute('data-message-id') || msgHolder.getAttribute('data-user-message-id')) : '';
          if (msgId) return msgId;
          const idxAttr = el.getAttribute('data-index');
          if (idxAttr !== null && idxAttr !== '') return `wb-turn-${idxAttr}`;
          return '';
        },
        extractTurnIndex(el) {
          const raw = el.getAttribute('data-index');
          if (raw !== null && raw !== '' && /^-?\d+$/.test(raw.trim())) {
            return parseInt(raw.trim(), 10);
          }
          return null;
        },
        hasVirtualizedList(sc) {
          return !!sc.querySelector('.cr-document__virtual-flow, .cr-document__virtual-spacer, .cr-message-list--virtual-anchored');
        },
        findCopyButtons(scope) {
          const re = /copy|复制|複製|コピー/i;
          return [...scope.querySelectorAll('button[aria-label], button[data-action="copy"], button.cr-code-block__copy-button')].filter(
            (b) =>
              b.matches('.cr-code-block__copy-button') ||
              b.getAttribute('data-action') === 'copy' ||
              re.test(b.getAttribute('aria-label') || '')
          );
        },
        isCodeCopyButton(btn) {
          return !!btn.closest('.cr-code-like-box, pre, code') || btn.matches('.cr-code-block__copy-button');
        },
        cleanCodeCopyButton(btn) {
          const header = btn.closest('.cr-code-like-box__header');
          if (header) header.remove();
          else btn.remove();
        },
        isUserCopyButton(btn) {
          return !!btn.closest('.cr-frame--right, .cr-self-message, .cr-toolbar');
        },
        isExplicitActionBar(el) {
          return !!el && el.matches('.conversation-finished-footer__feedback');
        },
        isProtectedButton(btn) {
          return !!btn.closest('.cr-tool-head__main');
        },
        extractConversationId(url, doc) {
          const m = String(url || '').match(/\/app\/conversation\/([a-zA-Z0-9_-]+)/);
          if (m) return m[1];
          if (!doc || typeof doc.querySelector !== 'function') return '';
          const activeCard = doc.querySelector('.cb-agent-card[data-selected="true"][data-conversation-id]');
          if (activeCard) return (activeCard.getAttribute('data-conversation-id') || '').trim();
          const taskCard = doc.querySelector('.artifact-slot-panel__card[data-task-id]');
          return taskCard ? (taskCard.getAttribute('data-task-id') || '').trim() : '';
        },
        extractTitle(doc) {
          if (!doc || typeof doc.querySelector !== 'function') return 'WorkBuddy';
          const sessionTitle = doc.querySelector('.workbuddy-topbar-title--session');
          if (sessionTitle && (sessionTitle.textContent || '').trim()) {
            return sessionTitle.textContent.trim();
          }
          const activeCard = doc.querySelector('.cb-agent-card[data-selected="true"]');
          if (activeCard && (activeCard.textContent || '').trim()) {
            const firstLine = activeCard.textContent.trim().split('\n')[0].trim();
            if (firstLine) return firstLine;
          }
          const taskCard = doc.querySelector('.artifact-slot-panel__card[data-task-name]');
          const taskName = taskCard ? (taskCard.getAttribute('data-task-name') || '').trim() : '';
          if (taskName) return taskName;
          return String(doc.title || '').replace(/\s*[-|]\s*WorkBuddy\s*$/i, '').trim() || 'WorkBuddy';
        },
        extractModel(doc) {
          if (!doc || typeof doc.querySelectorAll !== 'function') return '';
          const modelEls = [...doc.querySelectorAll('.cb-credit-usage-text__model-name')];
          for (let i = modelEls.length - 1; i >= 0; i--) {
            const txt = (modelEls[i].textContent || '').trim();
            if (txt) return txt;
          }
          const trigger = doc.querySelector('button.cr-model-selector__trigger');
          if (!trigger) return '';
          const label = (trigger.getAttribute('aria-label') || '').replace(/^Select model:\s*/i, '').trim();
          return label || (trigger.textContent || '').trim();
        },
        extractThinking(el) {
          const results = [];
          collectOuterProcessNodes(el).forEach((node) => {
            const collapsed = isCollapsedProcessNode(node);
            const titleEl = node.querySelector('.cr-collapse__title');
            const text = collapsed
              ? ((titleEl && titleEl.textContent) || '').trim()
              : (node.textContent || '').trim();
            if (text || collapsed) results.push({ text, collapsed, el: node });
          });
          return results;
        },
        cleanExtra(el) {
          el.classList.add('cr-theme');
          el.setAttribute('data-cr-theme', 'light');

          el.querySelectorAll('.artifact-slot-panel__card').forEach((card) => {
            const titleEl = card.querySelector('.artifact-slot-panel__card-title');
            const subEl = card.querySelector('.artifact-slot-panel__card-subtitle');
            const title = ((titleEl && titleEl.textContent) || card.getAttribute('data-task-name') || card.getAttribute('data-dir') || '').trim();
            const meta = ((subEl && subEl.textContent) || card.getAttribute('data-ext') || '').trim();
            if (title) card.setAttribute('data-ai-artifact', title);
            if (meta) card.setAttribute('data-ai-artifact-meta', meta);
          });

          el.querySelectorAll('[data-content-block-type="resource_link"]').forEach((chip) => {
            const fname = (chip.getAttribute('data-chip-tooltip') || chip.textContent || '').trim();
            if (fname) chip.setAttribute('data-ai-file-chip', fname);
          });

          el.querySelectorAll(
            '.cr-agent__header, .cr-toolbar, .conversation-finished-footer__feedback, .artifact-slot-panel__actions, .artifact-slot-panel__card-main, .cr-code-like-box__header'
          ).forEach((n) => {
            if (n.matches('[data-ai-role]') || n.querySelector('[data-ai-role]')) return;
            if (n.matches(adapter.unitSel) || n.querySelector(adapter.unitSel)) return;
            if (n.matches(adapter.guardSel) || n.querySelector(adapter.guardSel)) return;
            n.remove();
          });

          el.querySelectorAll('.conversation-finished-footer').forEach((footer) => {
            if (!footer.querySelector('.artifact-slot-panel__card')) footer.remove();
          });

          collectOuterProcessNodes(el).forEach((node) => {
            if (isCollapsedProcessNode(node)) {
              node.remove();
              return;
            }
            node.setAttribute('data-ai-thinking', '1');
            const children = node.children ? [...node.children] : [];
            children.forEach((child) => {
              if (child.classList && child.classList.contains('cr-collapse__header')) {
                child.remove();
              }
            });
          });
        },
      },
    };
    return adapter;
  })(),
  /* --- Adapter: generic.js --- */
  (() => {
    const adapter = {
      id: 'generic',
      name: 'GenericAI',
      matches: [
        'https://kimi.moonshot.cn/*',
        'https://www.kimi.com/*',
        'https://tongyi.aliyun.com/*',
        'https://qianwen.aliyun.com/*',
        'https://www.perplexity.ai/*',
      ],
      safeMode: false,
      transcriptSel: 'main, [role="main"]',
      turnSel: 'article, [data-message-id], [data-turn-id], [class*="message-item"], [class*="chat-item"]',
      unitSel: '[data-message-author-role], .markdown, .prose',
      userSel: '[data-message-author-role="user"], [class*="user"]',
      asstSel: '[data-message-author-role="assistant"], .markdown, .prose',
      guardSel: 'pre, code, .markdown, .prose',
      minRowButtons: 2,
      skipUserButton: true,
      extraPrintCss: '',
      hooks: {
        findCopyButtons(scope) {
          const re = /copy|复制|複製|コピー/i;
          return [...scope.querySelectorAll('button[aria-label], button[title]')].filter((b) =>
            re.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || ''))
          );
        },
      },
    };
    return adapter;
  })(),
  ];

  /* --- core/runtime.js --- */
  const CUSTOM_RULES = loadCustomRules();
  const SITE = resolveSiteAdapter(BUILTIN_ADAPTERS, CUSTOM_RULES, location.href, location.hostname);
  const SITE_KEY = SITE.id;
  const HOOKS = SITE.hooks || {};
  const SAFE_MODE = !!(CFG.FORCE_SAFE_MODE || SITE.safeMode);

  const zh = isZhLocale();
  const T = createMessages(SITE.name, zh);
  let T0 = Date.now();

  function resetMountTimestamp() {
    T0 = Date.now();
  }

  /* --- core/ui-theme.js --- */
  const ICON_PATHS = {
    brand: [
      ['path', { d: 'M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z' }],
      ['path', { d: 'M8 5v14' }],
      ['path', { d: 'M12 10h4' }],
      ['path', { d: 'M12 14h3' }],
    ],
    export: [
      ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
      ['polyline', { points: '14 2 14 8 20 8' }],
      ['path', { d: 'M12 12v6' }],
      ['path', { d: 'm9 15 3 3 3-3' }],
    ],
    scan: [
      ['path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
      ['path', { d: 'M3 3v5h5' }],
      ['path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }],
      ['path', { d: 'M16 16h5v5' }],
    ],
    search: [
      ['circle', { cx: '11', cy: '11', r: '7' }],
      ['path', { d: 'm20 20-3.5-3.5' }],
    ],
    check: [
      ['path', { d: 'M5 12.5 9.5 17 19 7.5', 'stroke-width': '2.2' }],
    ],
    pdf: [
      ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
      ['polyline', { points: '14 2 14 8 20 8' }],
      ['path', { d: 'M8 13h8' }],
      ['path', { d: 'M8 17h5' }],
    ],
    markdown: [
      ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' }],
      ['path', { d: 'M7 15V9l2.5 3L12 9v6' }],
      ['path', { d: 'M17 9v6' }],
      ['path', { d: 'm15 13 2 2 2-2' }],
    ],
    context: [
      ['polyline', { points: '16 18 22 12 16 6' }],
      ['polyline', { points: '8 6 2 12 8 18' }],
      ['path', { d: 'm14 4-4 16' }],
    ],
    diagnostics: [
      ['path', { d: 'M3 12h4l2.5-6 4 12 2.5-6H21' }],
    ],
    rules: [
      ['path', { d: 'M8 4H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2' }],
      ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2' }],
    ],
    settings: [
      ['circle', { cx: '12', cy: '12', r: '3' }],
      ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }],
    ],
    sun: [
      ['circle', { cx: '12', cy: '12', r: '4' }],
      ['path', { d: 'M12 2v2' }],
      ['path', { d: 'M12 20v2' }],
      ['path', { d: 'm4.93 4.93 1.41 1.41' }],
      ['path', { d: 'm17.66 17.66 1.41 1.41' }],
      ['path', { d: 'M2 12h2' }],
      ['path', { d: 'M20 12h2' }],
      ['path', { d: 'm6.34 17.66-1.41 1.41' }],
      ['path', { d: 'm19.07 4.93-1.41 1.41' }],
    ],
    moon: [
      ['path', { d: 'M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z' }],
    ],
    auto: [
      ['rect', { x: '3', y: '4', width: '18', height: '13', rx: '2' }],
      ['path', { d: 'M8 20h8' }],
      ['path', { d: 'M12 17v3' }],
    ],
    copy: [
      ['rect', { x: '9', y: '9', width: '11', height: '11', rx: '2' }],
      ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
    ],
    download: [
      ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
      ['polyline', { points: '7 10 12 15 17 10' }],
      ['line', { x1: '12', y1: '15', x2: '12', y2: '3' }],
    ],
    vault: [
      ['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
    ],
    obsidian: [
      ['path', { d: 'M12 2 5 7l2 11 5 4 5-4 2-11z' }],
      ['path', { d: 'M12 2v20' }],
    ],
    close: [
      ['path', { d: 'M18 6 6 18' }],
      ['path', { d: 'm6 6 12 12' }],
    ],
    warn: [
      ['path', { d: 'm10.29 3.86-7.5 13A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.71-3.14l-7.5-13a2 2 0 0 0-3.42 0z' }],
      ['line', { x1: '12', y1: '9', x2: '12', y2: '13' }],
      ['line', { x1: '12', y1: '17', x2: '12.01', y2: '17' }],
    ],
    ok: [
      ['circle', { cx: '12', cy: '12', r: '9' }],
      ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }],
    ],
    print: [
      ['polyline', { points: '6 9 6 2 18 2 18 9' }],
      ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2' }],
      ['rect', { x: '6', y: '14', width: '12', height: '8' }],
    ],
    more: [
      ['circle', { cx: '12', cy: '12', r: '1.2' }],
      ['circle', { cx: '19', cy: '12', r: '1.2' }],
      ['circle', { cx: '5', cy: '12', r: '1.2' }],
    ],
    code: [
      ['polyline', { points: '16 18 22 12 16 6' }],
      ['polyline', { points: '8 6 2 12 8 18' }],
    ],
    trash: [
      ['path', { d: 'M3 6h18' }],
      ['path', { d: 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2' }],
      ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }],
    ],
    shield: [
      ['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }],
      ['path', { d: 'm9 12 2 2 4-4' }],
    ],
    info: [
      ['circle', { cx: '12', cy: '12', r: '9' }],
      ['line', { x1: '12', y1: '16', x2: '12', y2: '12' }],
      ['line', { x1: '12', y1: '8', x2: '12.01', y2: '8' }],
    ],
    external: [
      ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ['polyline', { points: '15 3 21 3 21 9' }],
      ['line', { x1: '10', y1: '14', x2: '21', y2: '3' }],
    ],
  };

  function detectHostDarkTheme(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return false;
    const targets = [doc.documentElement, doc.body].filter(Boolean);
    for (const el of targets) {
      if (el.classList && el.classList.contains('dark')) return true;
      const dataTheme = typeof el.getAttribute === 'function'
        ? (el.getAttribute('data-theme') || el.getAttribute('data-cr-theme') || el.getAttribute('data-color-mode') || '').toLowerCase()
        : '';
      if (dataTheme === 'dark') return true;
    }
    for (const el of targets) {
      if (el.classList && el.classList.contains('light')) return false;
      const dataTheme = typeof el.getAttribute === 'function'
        ? (el.getAttribute('data-theme') || el.getAttribute('data-cr-theme') || el.getAttribute('data-color-mode') || '').toLowerCase()
        : '';
      if (dataTheme === 'light') return false;
    }
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return !!window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
    } catch (_) {}
    return false;
  }

  function resolveEffectiveTheme(pref = loadUiTheme(), doc = typeof document !== 'undefined' ? document : null) {
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return detectHostDarkTheme(doc) ? 'dark' : 'light';
  }

  function createIcon(name, size = 16, targetDoc = document) {
    const docRef = targetDoc || document;
    const svg = docRef.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const attrs = {
      viewBox: '0 0 24 24',
      width: String(size),
      height: String(size),
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.8',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    };
    for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
    svg.style.flexShrink = '0';
    const shapes = ICON_PATHS[name] || ICON_PATHS.export;
    for (const [tag, shapeAttrs] of shapes) {
      const node = docRef.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(shapeAttrs)) node.setAttribute(k, v);
      svg.appendChild(node);
    }
    return svg;
  }

  function buildThemeTokensCss(selector = ':host, [data-cv-theme]') {
    return `
  ${selector}{
    --cv-font-sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
    --cv-font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
    --cv-bg:#ffffff;
    --cv-bg-subtle:#f6f7f9;
    --cv-bg-hover:#eef0f4;
    --cv-bg-elevated:#ffffff;
    --cv-border:#e2e5ec;
    --cv-border-strong:#cfd5e1;
    --cv-text:#111318;
    --cv-text-secondary:#4b5563;
    --cv-text-muted:#717a8a;
    --cv-accent:#18181b;
    --cv-accent-hover:#2e3038;
    --cv-accent-fg:#ffffff;
    --cv-brand:#2563eb;
    --cv-brand-soft:rgba(37,99,235,0.09);
    --cv-brand-border:rgba(37,99,235,0.28);
    --cv-user-bg:#eff6ff;
    --cv-user-fg:#1d4ed8;
    --cv-asst-bg:#ecfdf5;
    --cv-asst-fg:#047857;
    --cv-other-bg:#f3f4f6;
    --cv-other-fg:#4b5563;
    --cv-warn-bg:#fffbeb;
    --cv-warn-border:#fde68a;
    --cv-warn-fg:#92400e;
    --cv-ok-bg:#ecfdf5;
    --cv-ok-border:#a7f3d0;
    --cv-ok-fg:#047857;
    --cv-err-bg:#fef2f2;
    --cv-err-border:#fecaca;
    --cv-err-fg:#b91c1c;
    --cv-backdrop:rgba(15,18,25,0.42);
    --cv-shadow:0 24px 64px -12px rgba(15,18,25,0.28),0 0 0 1px rgba(15,18,25,0.06);
    --cv-shadow-sm:0 8px 24px rgba(15,18,25,0.12),0 0 0 1px rgba(15,18,25,0.06);
    --cv-canvas:#eef0f4;
    color-scheme:light;
  }
  :host([data-cv-theme="dark"]), [data-cv-theme="dark"]{
    --cv-bg:#141519;
    --cv-bg-subtle:#1b1d23;
    --cv-bg-hover:#242730;
    --cv-bg-elevated:#1e2027;
    --cv-border:rgba(255,255,255,0.10);
    --cv-border-strong:rgba(255,255,255,0.18);
    --cv-text:#f3f4f6;
    --cv-text-secondary:#a1a7b3;
    --cv-text-muted:#737a87;
    --cv-accent:#f3f4f6;
    --cv-accent-hover:#ffffff;
    --cv-accent-fg:#111318;
    --cv-brand:#60a5fa;
    --cv-brand-soft:rgba(96,165,250,0.14);
    --cv-brand-border:rgba(96,165,250,0.34);
    --cv-user-bg:rgba(59,130,246,0.16);
    --cv-user-fg:#93c5fd;
    --cv-asst-bg:rgba(16,185,129,0.16);
    --cv-asst-fg:#6ee7b7;
    --cv-other-bg:rgba(255,255,255,0.08);
    --cv-other-fg:#a1a7b3;
    --cv-warn-bg:rgba(245,158,11,0.12);
    --cv-warn-border:rgba(245,158,11,0.30);
    --cv-warn-fg:#fcd34d;
    --cv-ok-bg:rgba(16,185,129,0.12);
    --cv-ok-border:rgba(16,185,129,0.30);
    --cv-ok-fg:#6ee7b7;
    --cv-err-bg:rgba(239,68,68,0.14);
    --cv-err-border:rgba(239,68,68,0.32);
    --cv-err-fg:#fca5a5;
    --cv-backdrop:rgba(4,5,8,0.68);
    --cv-shadow:0 28px 72px -12px rgba(0,0,0,0.72),0 0 0 1px rgba(255,255,255,0.08);
    --cv-shadow-sm:0 12px 32px rgba(0,0,0,0.52),0 0 0 1px rgba(255,255,255,0.08);
    --cv-canvas:#0f1014;
    color-scheme:dark;
  }`;
  }

  function buildPanelStylesCss() {
    return `
  :host{all:initial}
  *{box-sizing:border-box}
  ${buildThemeTokensCss()}
  @keyframes cv-panel-in{
    from{opacity:0;transform:translateY(6px) scale(0.985)}
    to{opacity:1;transform:translateY(0) scale(1)}
  }
  @media (prefers-reduced-motion:reduce){
    *{animation:none!important;transition:none!important}
  }
  .cv-mask{
    position:fixed;inset:0;z-index:2147483647;
    background:var(--cv-backdrop);
    -webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);
    display:flex;align-items:center;justify-content:center;padding:16px;
    font-family:var(--cv-font-sans);color:var(--cv-text);
  }
  .cv-panel{
    position:relative;width:min(820px,95vw);max-height:88vh;
    display:flex;flex-direction:column;overflow:hidden;
    background:var(--cv-bg);color:var(--cv-text);
    border:1px solid var(--cv-border);border-radius:16px;box-shadow:var(--cv-shadow);
    animation:cv-panel-in .16s cubic-bezier(.16,1,.3,1);
  }
  .cv-panel button,.cv-panel input,.cv-panel textarea{font-family:inherit}
  .cv-panel button:focus-visible,.cv-panel input:focus-visible,.cv-panel textarea:focus-visible,.cv-panel a:focus-visible{
    outline:2px solid var(--cv-brand);outline-offset:1px;
  }
  .cv-header{
    position:relative;display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    padding:12px 18px;border-bottom:1px solid var(--cv-border);background:var(--cv-bg);
  }
  .cv-brand{display:flex;align-items:center;gap:8px;min-width:0}
  .cv-brand-mark{
    width:28px;height:28px;border-radius:8px;
    display:flex;align-items:center;justify-content:center;
    background:var(--cv-accent);color:var(--cv-accent-fg);flex-shrink:0;
  }
  .cv-brand-name{font-size:14.5px;font-weight:650;letter-spacing:-0.01em;color:var(--cv-text)}
  .cv-site-pill{
    display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;
    font-size:11.5px;font-weight:500;background:var(--cv-bg-subtle);
    border:1px solid var(--cv-border);color:var(--cv-text-secondary);
  }
  .cv-safe-dot{
    width:6px;height:6px;border-radius:50%;background:#10b981;
    box-shadow:0 0 0 2px rgba(16,185,129,0.2);
  }
  .cv-nav{
    display:inline-flex;align-items:center;padding:3px;gap:2px;margin-left:auto;
    border-radius:10px;background:var(--cv-bg-subtle);border:1px solid var(--cv-border);
  }
  .cv-nav-btn{
    display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border:0;border-radius:7px;
    background:transparent;color:var(--cv-text-secondary);font-size:12.5px;font-weight:500;
    cursor:pointer;transition:background .12s,color .12s;
  }
  .cv-nav-btn:hover{color:var(--cv-text);background:var(--cv-bg-hover)}
  .cv-nav-btn[aria-selected="true"]{
    background:var(--cv-bg-elevated);color:var(--cv-text);font-weight:600;
    box-shadow:0 1px 2px rgba(0,0,0,.08);
  }
  .cv-header-actions{display:inline-flex;align-items:center;gap:6px;margin-left:4px}
  .cv-icon-btn{
    width:30px;height:30px;border-radius:8px;border:1px solid transparent;
    background:transparent;color:var(--cv-text-secondary);
    display:inline-flex;align-items:center;justify-content:center;cursor:pointer;
    transition:background .12s,color .12s,border-color .12s;
  }
  .cv-icon-btn:hover{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border)}
  .cv-icon-btn[aria-expanded="true"]{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border-strong)}

  .cv-popover{
    position:absolute;top:calc(100% + 6px);right:18px;width:296px;z-index:20;
    background:var(--cv-bg-elevated);border:1px solid var(--cv-border-strong);
    border-radius:12px;box-shadow:var(--cv-shadow-sm);padding:12px 14px;
    display:none;flex-direction:column;gap:12px;
  }
  .cv-popover.cv-open{display:flex}
  .cv-pop-title{font-size:12.5px;font-weight:600;color:var(--cv-text)}
  .cv-pop-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .cv-pop-label{font-size:12.5px;color:var(--cv-text-secondary)}
  .cv-pop-hint{font-size:11.5px;line-height:1.45;color:var(--cv-text-muted);margin-top:3px}
  .cv-switch{
    position:relative;width:36px;height:20px;border-radius:999px;border:1px solid var(--cv-border-strong);
    background:var(--cv-bg-hover);cursor:pointer;padding:0;flex-shrink:0;transition:background .15s,border-color .15s;
  }
  .cv-switch::after{
    content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;
    background:var(--cv-text-secondary);transition:transform .15s,background .15s;
  }
  .cv-switch[aria-checked="true"]{background:var(--cv-brand);border-color:var(--cv-brand)}
  .cv-switch[aria-checked="true"]::after{transform:translateX(16px);background:#fff}

  .cv-kbd-group{display:inline-flex;align-items:center;gap:4px}
  .cv-kbd{
    display:inline-flex;align-items:center;justify-content:center;padding:1px 6px;min-width:22px;height:20px;
    border-radius:5px;border:1px solid var(--cv-border-strong);background:var(--cv-bg-subtle);
    font-family:var(--cv-font-mono);font-size:11px;color:var(--cv-text-secondary);
  }

  .cv-view{display:none;flex-direction:column;flex:1;min-height:0;overflow:hidden}
  .cv-view.cv-active{display:flex}

  .cv-subhead{
    display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    padding:12px 18px 8px;
  }
  .cv-title{font-size:15px;font-weight:600;color:var(--cv-text)}
  .cv-count-badge{
    margin-left:auto;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;
    background:var(--cv-brand-soft);color:var(--cv-brand);border:1px solid var(--cv-brand-border);
    font-variant-numeric:tabular-nums;
  }

  .cv-banner{
    margin:0 18px 10px;padding:8px 12px;border-radius:10px;
    display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:1.48;
    background:var(--cv-warn-bg);color:var(--cv-warn-fg);border:1px solid var(--cv-warn-border);
  }
  .cv-banner svg{margin-top:1px}

  .cv-toolbar{padding:0 18px 10px;display:flex;flex-direction:column;gap:8px}
  .cv-quick-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .cv-chip-btn{
    padding:4px 10px;border-radius:7px;font-size:12px;font-weight:500;cursor:pointer;
    border:1px solid var(--cv-border);background:var(--cv-bg);color:var(--cv-text-secondary);
    transition:background .12s,color .12s,border-color .12s;
  }
  .cv-chip-btn:hover{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border-strong)}

  .cv-search-wrap{position:relative;display:flex;align-items:center}
  .cv-search-icon{
    position:absolute;left:11px;color:var(--cv-text-muted);pointer-events:none;display:flex;align-items:center;
  }
  .cv-search{
    width:100%;padding:8px 12px 8px 34px;border-radius:9px;
    border:1px solid var(--cv-border);background:var(--cv-bg-subtle);color:var(--cv-text);
    font-size:13px;outline:none;transition:border-color .12s,background .12s;
  }
  .cv-search:focus{border-color:var(--cv-brand);background:var(--cv-bg)}
  .cv-search::placeholder{color:var(--cv-text-muted)}

  .cv-list{
    flex:1;min-height:140px;overflow-y:auto;padding:8px 14px;
    border-top:1px solid var(--cv-border);border-bottom:1px solid var(--cv-border);
    background:var(--cv-bg);
  }
  .cv-list::-webkit-scrollbar{width:7px}
  .cv-list::-webkit-scrollbar-thumb{background:var(--cv-border-strong);border-radius:999px}

  .cv-row{
    display:flex;gap:10px;align-items:flex-start;padding:9px 11px;margin:3px 0;
    border-radius:10px;cursor:pointer;user-select:none;
    border:1px solid transparent;transition:background .1s,border-color .1s;
  }
  .cv-row:hover{background:var(--cv-bg-subtle)}
  .cv-row[aria-checked="true"]{
    background:var(--cv-brand-soft);border-color:var(--cv-brand-border);
  }
  .cv-checkbox{
    flex:none;width:18px;height:18px;margin-top:2px;border-radius:5px;
    border:1.5px solid var(--cv-border-strong);background:var(--cv-bg);
    display:flex;align-items:center;justify-content:center;color:var(--cv-accent-fg);
    transition:background .12s,border-color .12s;
  }
  .cv-row[aria-checked="true"] .cv-checkbox{
    background:var(--cv-brand);border-color:var(--cv-brand);color:#fff;
  }
  .cv-row-idx{
    flex:none;font-size:11.5px;font-weight:500;color:var(--cv-text-muted);
    font-variant-numeric:tabular-nums;margin-top:3px;min-width:26px;
  }
  .cv-role-pill{
    flex:none;font-size:11px;font-weight:600;padding:2px 8px;border-radius:6px;margin-top:1px;
  }
  .cv-role-user{background:var(--cv-user-bg);color:var(--cv-user-fg)}
  .cv-role-asst{background:var(--cv-asst-bg);color:var(--cv-asst-fg)}
  .cv-role-other{background:var(--cv-other-bg);color:var(--cv-other-fg)}
  .cv-row-text{
    font-size:13.5px;line-height:1.48;color:var(--cv-text);word-break:break-word;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
  }

  .cv-tip-strip{
    padding:6px 18px 0;font-size:11.5px;color:var(--cv-text-muted);background:var(--cv-bg);
  }

  .cv-dock{
    padding:12px 18px 14px;display:flex;flex-direction:column;gap:10px;background:var(--cv-bg);
  }
  .cv-mode-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .cv-mode-tabs{
    display:inline-flex;padding:3px;gap:2px;border-radius:10px;
    background:var(--cv-bg-subtle);border:1px solid var(--cv-border);
  }
  .cv-mode-btn{
    display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border:0;border-radius:7px;
    background:transparent;color:var(--cv-text-secondary);font-size:12.5px;font-weight:500;cursor:pointer;
    transition:background .12s,color .12s;
  }
  .cv-mode-btn:hover{color:var(--cv-text)}
  .cv-mode-btn[aria-selected="true"]{
    background:var(--cv-accent);color:var(--cv-accent-fg);font-weight:600;
  }

  .cv-seg-group{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
  .cv-seg-label{font-size:12px;color:var(--cv-text-secondary);white-space:nowrap}
  .cv-seg{
    display:inline-flex;border:1px solid var(--cv-border);border-radius:8px;overflow:hidden;
    background:var(--cv-bg);
  }
  .cv-seg button{
    padding:4px 9px;border:0;font-size:12px;cursor:pointer;
    background:transparent;color:var(--cv-text-secondary);transition:background .12s,color .12s;
  }
  .cv-seg button + button{border-left:1px solid var(--cv-border)}
  .cv-seg button:hover{background:var(--cv-bg-hover);color:var(--cv-text)}
  .cv-seg button[aria-pressed="true"]{background:var(--cv-accent);color:var(--cv-accent-fg);font-weight:600}

  .cv-options-card{
    background:var(--cv-bg-subtle);border:1px solid var(--cv-border);border-radius:11px;
    padding:10px 12px;display:flex;flex-direction:column;gap:8px;
  }
  .cv-pane-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  .cv-tags-input{
    flex:1;min-width:180px;padding:6px 10px;border:1px solid var(--cv-border);border-radius:8px;
    font-size:12.5px;outline:none;background:var(--cv-bg);color:var(--cv-text);
  }
  .cv-tags-input:focus{border-color:var(--cv-brand)}
  .cv-ctx-hint{font-size:12.5px;line-height:1.5;color:var(--cv-text-secondary)}

  .cv-foot{display:flex;align-items:center;gap:10px;padding-top:2px}
  .cv-foot-kbd{font-size:11.5px;color:var(--cv-text-muted);margin-left:auto}
  .cv-btn{
    display:inline-flex;align-items:center;justify-content:center;gap:6px;
    padding:7px 13px;border-radius:9px;font-size:13px;font-weight:500;cursor:pointer;
    border:1px solid var(--cv-border);background:var(--cv-bg);color:var(--cv-text);
    transition:background .12s,border-color .12s,opacity .12s;
  }
  .cv-btn:hover{background:var(--cv-bg-hover);border-color:var(--cv-border-strong)}
  .cv-btn:disabled{opacity:.42;cursor:not-allowed}
  .cv-btn-primary{
    background:var(--cv-accent);border-color:var(--cv-accent);color:var(--cv-accent-fg);font-weight:600;
    padding:7px 16px;
  }
  .cv-btn-primary:hover:not(:disabled){background:var(--cv-accent-hover);border-color:var(--cv-accent-hover)}
  .cv-btn-soft{
    background:var(--cv-brand-soft);border-color:var(--cv-brand-border);color:var(--cv-brand);font-weight:600;
  }
  .cv-btn-soft:hover:not(:disabled){background:var(--cv-brand);border-color:var(--cv-brand);color:#fff}
  .cv-btn-sm{padding:5px 10px;font-size:12px;border-radius:8px}

  .cv-empty{
    flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;
    text-align:center;padding:38px 24px;gap:12px;
  }
  .cv-empty-icon{
    width:46px;height:46px;border-radius:12px;display:flex;align-items:center;justify-content:center;
    background:var(--cv-bg-subtle);border:1px solid var(--cv-border);color:var(--cv-text-secondary);
  }
  .cv-empty-title{font-size:15.5px;font-weight:600;color:var(--cv-text)}
  .cv-empty-desc{font-size:13px;line-height:1.55;max-width:440px;color:var(--cv-text-secondary)}
  .cv-empty-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px}

  .cv-scroll-body{
    flex:1;overflow-y:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px;
  }
  .cv-scroll-body::-webkit-scrollbar{width:7px}
  .cv-scroll-body::-webkit-scrollbar-thumb{background:var(--cv-border-strong);border-radius:999px}

  .cv-diag-grid{
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;
  }
  @media (max-width:600px){.cv-diag-grid{grid-template-columns:1fr}}
  .cv-stat-card{
    padding:10px 12px;border-radius:10px;background:var(--cv-bg-subtle);
    border:1px solid var(--cv-border);display:flex;flex-direction:column;gap:3px;min-width:0;
  }
  .cv-stat-label{font-size:11.5px;color:var(--cv-text-muted)}
  .cv-stat-value{
    font-size:13px;font-weight:600;color:var(--cv-text);
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  }
  .cv-code-preview{
    margin:0;padding:10px 12px;border-radius:10px;border:1px solid var(--cv-border);
    background:var(--cv-bg-subtle);color:var(--cv-text-secondary);
    font-family:var(--cv-font-mono);font-size:11.5px;line-height:1.5;
    max-height:180px;overflow:auto;white-space:pre;
  }
  .cv-action-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

  .cv-rules-meta{
    display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
    padding:9px 12px;border-radius:10px;background:var(--cv-bg-subtle);border:1px solid var(--cv-border);
  }
  .cv-rules-badge{font-size:12px;font-weight:600;color:var(--cv-brand)}
  .cv-rules-hint{font-size:12px;line-height:1.45;color:var(--cv-text-secondary)}
  .cv-textarea{
    width:100%;min-height:240px;flex:1;padding:11px 12px;border-radius:10px;
    border:1px solid var(--cv-border);background:var(--cv-bg-subtle);color:var(--cv-text);
    font-family:var(--cv-font-mono);font-size:12.5px;line-height:1.5;resize:vertical;outline:none;
  }
  .cv-textarea:focus{border-color:var(--cv-brand);background:var(--cv-bg)}
  .cv-status-line{min-height:20px;font-size:12.5px;font-weight:500}
  .cv-status-ok{color:var(--cv-ok-fg)}
  .cv-status-err{color:var(--cv-err-fg)}
  .cv-about-popover{width:312px;gap:10px}
  .cv-about-head{display:flex;align-items:center;gap:8px}
  .cv-about-ver{font-size:11px;font-weight:600;padding:1px 7px;border-radius:999px;background:var(--cv-brand-soft);color:var(--cv-brand);border:1px solid var(--cv-brand-border);font-variant-numeric:tabular-nums}
  .cv-about-desc{font-size:12px;line-height:1.48;color:var(--cv-text-secondary)}
  .cv-about-links{display:flex;flex-direction:column;gap:7px;padding:8px 0;border-top:1px solid var(--cv-border);border-bottom:1px solid var(--cv-border)}
  .cv-about-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
  .cv-about-row-label{font-size:12px;color:var(--cv-text-muted);flex-shrink:0}
  .cv-about-link{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:500;color:var(--cv-brand);text-decoration:none;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .cv-about-link:hover{text-decoration:underline}
  .cv-about-email-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0}
  .cv-about-copy-btn{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:6px;border:1px solid var(--cv-border);background:var(--cv-bg-subtle);color:var(--cv-text-secondary);font-size:11px;cursor:pointer;flex-shrink:0;transition:background .12s,color .12s,border-color .12s}
  .cv-about-copy-btn:hover{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border-strong)}
  .cv-about-copy-btn.cv-about-copy-ok{color:var(--cv-ok-fg);border-color:var(--cv-ok-border);background:var(--cv-ok-bg)}
  .cv-about-foot{font-size:11.5px;color:var(--cv-text-muted);display:flex;align-items:center;justify-content:space-between}`;
  }

  function buildToastStylesCss() {
    return `
  :host{all:initial}
  *{box-sizing:border-box}
  ${buildThemeTokensCss()}
  .cv-toast{
    display:inline-flex;align-items:center;gap:8px;
    padding:9px 14px;border-radius:11px;font-family:var(--cv-font-sans);
    font-size:13px;font-weight:500;line-height:1.4;max-width:min(520px,90vw);
    background:var(--cv-bg-elevated);color:var(--cv-text);
    border:1px solid var(--cv-border-strong);box-shadow:var(--cv-shadow-sm);
  }
  .cv-toast-ok{color:var(--cv-ok-fg)}
  .cv-toast-btn{
    padding:3px 9px;border-radius:7px;border:1px solid var(--cv-border-strong);
    background:var(--cv-bg-subtle);color:var(--cv-text);font-size:12px;cursor:pointer;
  }
  .cv-toast-btn:hover{background:var(--cv-bg-hover)}`;
  }

  function buildFloatingPillStylesCss() {
    return `
  :host{all:initial}
  *{box-sizing:border-box}
  ${buildThemeTokensCss()}
  .cv-pill{
    display:inline-flex;align-items:center;gap:0;height:38px;padding:0 10px;border-radius:999px;
    border:1px solid var(--cv-border-strong);background:var(--cv-bg-elevated);color:var(--cv-text);
    box-shadow:var(--cv-shadow-sm);cursor:pointer;font-family:var(--cv-font-sans);
    font-size:12.5px;font-weight:600;transition:transform .15s,box-shadow .15s,padding .15s;
  }
  .cv-pill:hover{transform:translateY(-1px);padding:0 13px}
  .cv-pill-label{
    max-width:0;overflow:hidden;white-space:nowrap;opacity:0;
    transition:max-width .18s,opacity .15s,margin .15s;margin-left:0;
  }
  .cv-pill:hover .cv-pill-label,.cv-pill:focus-visible .cv-pill-label{
    max-width:90px;opacity:1;margin-left:7px;
  }
  .cv-pill:focus-visible{outline:2px solid var(--cv-brand);outline-offset:2px}`;
  }

  /* --- core/dom.js --- */
  function h(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    return el;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeTitle(s) {
    return (s || SITE.name).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || SITE.name;
  }

  function toastPalette(theme) {
    return theme === 'dark'
      ? { bg: '#1e2027', fg: '#f3f4f6', ok: '#6ee7b7', border: 'rgba(255,255,255,0.16)', btnBg: '#242730', shadow: '0 12px 32px rgba(0,0,0,0.52)' }
      : { bg: '#ffffff', fg: '#111318', ok: '#047857', border: '#cfd5e1', btnBg: '#f6f7f9', shadow: '0 8px 24px rgba(15,18,25,0.12)' };
  }

  function toast(msg, autoHideMs) {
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

  function safeToast(msg, autoHideMs = 2600) {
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

  function createScanToast(msg, cancelLabel, onCancel) {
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

  async function copyTextToClipboard(text, targetDoc = document, targetNav = navigator, fallbackContainer = null) {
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

  function downloadTextFile(filename, content, targetDoc = document) {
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

  function isVisibleEl(el) {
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

  function getActiveScope() {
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

  function outermost(list) {
    list = [...new Set(list)];
    return list.filter((e) => !list.some((o) => o !== e && o.contains(e)));
  }

  function unitKeyOf(el) {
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

  function roleOf(el) {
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

  function cloneRichNode(el, turnId) {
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

  function normalizeCloneUrls(root) {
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

  /* --- core/capture.js --- */
  function idOfTurn(el) {
    const customId = callHook(HOOKS, 'getTurnId', '', el);
    if (customId) return customId;
    return (
      el.getAttribute('data-turn-key') ||
      el.getAttribute('data-virtual-list-item-key') ||
      el.getAttribute('data-testid') ||
      el.getAttribute('data-turn-id') ||
      el.getAttribute('data-message-id') ||
      el.id ||
      ''
    );
  }

  function extractTurnIndex(el) {
    const idx = callHook(HOOKS, 'extractTurnIndex', null, el);
    if (idx !== null && !Number.isNaN(idx)) return idx;
    return null;
  }

  function readTurns() {
    const scope = getActiveScope();
    let t = outermost([...scope.querySelectorAll(SITE.turnSel)].filter(isVisibleEl));
    if (!t.length && typeof HOOKS.customTurns === 'function') {
      const custom = callHook(HOOKS, 'customTurns', [], scope);
      if (Array.isArray(custom)) t = outermost(custom.filter(isVisibleEl));
    }
    if (t.length) {
      const ids = t.map(idOfTurn);
      const allNonEmpty = ids.every(Boolean);
      const allUnique = allNonEmpty && new Set(ids).size === ids.length;
      return {
        turns: t.map((el, i) => ({ el, id: (allUnique ? ids[i] : '') || 'turn#' + i })),
        stable: allUnique,
      };
    }
    const u = outermost([...scope.querySelectorAll(SITE.unitSel)].filter(isVisibleEl));
    if (u.length) {
      return { turns: u.map((el, i) => ({ el, id: unitKeyOf(el) || 'unit#' + i })), stable: u.every(unitKeyOf) };
    }
    const main = (scope !== document ? scope : null) || document.querySelector('main');
    return { turns: main && isVisibleEl(main) ? [{ el: main, id: 'main' }] : [], stable: false };
  }

  async function expandThinkingAsync(roots, expandedEls) {
    if (!CFG.EXPAND_THINKING) return;
    let clicked = 0;
    roots.forEach((root) => {
      root.querySelectorAll('button[aria-expanded="false"], [class*="think-header"]').forEach((btn) => {
        if (THINK_RE.test((btn.textContent || '').trim())) {
          btn.click();
          expandedEls.push(btn);
          clicked++;
        }
      });
    });
    if (clicked > 0) {
      await new Promise((r) => requestAnimationFrame(r));
      await sleep(180);
    }
  }

  async function collectSingleTurn(triggerEl) {
    const allTurns = readTurns().turns;
    const idx = allTurns.findIndex((t) => t.el === triggerEl || t.el.contains(triggerEl));

    const targets = [];
    if (idx >= 0) {
      const cur = allTurns[idx];
      const curUnits = unitsOf(cur.el, cur.id);
      const hasUserInside = curUnits.some((u) => roleOf(u.el) === 'user');
      if (!hasUserInside && idx > 0) {
        const prev = allTurns[idx - 1];
        const prevRole = roleOf(prev.el);
        const prevHasUser = prevRole === 'user' || unitsOf(prev.el, prev.id).some((u) => roleOf(u.el) === 'user');
        if (prevHasUser) targets.push(prev);
      }
      targets.push(cur);
    } else {
      const closestTurn = triggerEl.closest(SITE.turnSel) || triggerEl.closest(SITE.unitSel);
      if (closestTurn) {
        targets.push({ el: closestTurn, id: idOfTurn(closestTurn) || unitKeyOf(closestTurn) || 'single#0' });
      }
    }

    if (!targets.length) return [];

    const lazyImgs = [];
    targets.forEach(({ el }) => {
      el.querySelectorAll('img').forEach((img) => {
        if (!img.complete || img.naturalWidth === 0) {
          img.loading = 'eager';
          lazyImgs.push(img);
        }
      });
    });
    if (lazyImgs.length) {
      await Promise.all(
        lazyImgs.map(
          (img) =>
            new Promise((res) => {
              if (img.complete && img.naturalWidth > 0) return res();
              img.addEventListener('load', res, { once: true });
              img.addEventListener('error', res, { once: true });
              setTimeout(res, 2000);
            })
        )
      );
    }

    const expandedEls = [];
    await expandThinkingAsync(targets.map((t) => t.el), expandedEls);

    const items = targets.map(({ el, id }, order) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);
      const clone = cloneRichNode(el, id);
      callHook(HOOKS, 'prepareClone', undefined, null, clone, id);
      return { id, el: null, clone, score: 1, order, turnIdx: extractTurnIndex(el) };
    });

    expandedEls.forEach((btn) => {
      if (btn.isConnected && btn.getAttribute('aria-expanded') === 'true') btn.click();
    });

    return items;
  }

  function collectReadOnlySnapshot() {
    const store = new Map();
    let orderCounter = 0;

    readTurns().turns.forEach(({ el, id }) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);

      const isPending =
        el.getAttribute('data-talvt-turn-state') === 'pending' ||
        !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

      const textLen = (el.textContent || '').trim().length;
      const unitCount = el.querySelectorAll(SITE.unitSel).length;
      const richCount = el.querySelectorAll('pre, img, canvas, table').length;
      const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);
      if (textLen === 0 && unitCount === 0 && richCount === 0) return;

      const explicitIdx = extractTurnIndex(el);
      const old = store.get(id);
      if (!old || score > old.score) {
        store.set(id, {
          id,
          el,
          clone: cloneRichNode(el, id),
          score,
          order: old ? old.order : orderCounter++,
          turnIdx: explicitIdx !== null ? explicitIdx : (old ? old.turnIdx : null),
        });
      }
    });

    const items = [...store.values()].sort((a, b) => {
      if (a.turnIdx !== null && b.turnIdx !== null && a.turnIdx !== b.turnIdx) {
        return a.turnIdx - b.turnIdx;
      }
      if (a.el && b.el && a.el.isConnected && b.el.isConnected && a.el !== b.el) {
        const pos = a.el.compareDocumentPosition(b.el);
        if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      }
      return a.order - b.order;
    });

    items.forEach((item) => {
      if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
      item.el = null;
    });

    return items;
  }

  function findScroller() {
    const isScrollable = (el) => {
      if (!(el instanceof Element) || el === document.body || el === document.documentElement) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 300 || r.height < 200) return false;
      const oy = getComputedStyle(el).overflowY;
      return (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 40;
    };

    const scope = getActiveScope();
    if (isScrollable(scope)) return scope;

    const firstTurn = readTurns().turns[0]?.el;
    const anchor = firstTurn || (scope instanceof Element ? scope : null);

    for (let e = anchor; e && e instanceof Element && e !== document.documentElement; e = e.parentElement) {
      if (isScrollable(e) && isVisibleEl(e)) return e;
    }

    const searchRoot = scope instanceof Element ? scope : document.body;
    const candidates = [...searchRoot.querySelectorAll('*')].filter(
      (e) => isScrollable(e) && isVisibleEl(e)
    );
    if (candidates.length) {
      candidates.sort((a, b) => b.scrollHeight - a.scrollHeight);
      return candidates[0];
    }

    const docEl = document.scrollingElement || document.documentElement;
    if (docEl && docEl.scrollHeight > docEl.clientHeight + 40) return docEl;
    return null;
  }

  async function waitStableRender(sc, maxMs, signal, stepDelayMs = 75) {
    if (signal && signal.aborted) return;
    await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(r));

    const start = Date.now();
    let lastLen = (sc.textContent || '').length;
    let lastH = sc.scrollHeight;
    let stableTicks = 0;

    while (Date.now() - start < maxMs) {
      if (signal && signal.aborted) return;
      await sleep(stepDelayMs);
      if (signal && signal.aborted) return;
      const hasPending = !!callHook(HOOKS, 'hasPendingRender', false, sc);
      const curLen = (sc.textContent || '').length;
      const curH = sc.scrollHeight;

      if (!hasPending && curLen === lastLen && curH === lastH) {
        stableTicks++;
        if (stableTicks >= 2) break;
      } else {
        stableTicks = 0;
        lastLen = curLen;
        lastH = curH;
      }
    }
  }

  function computeAbsY(el, sc) {
    try {
      const elTop = el.getBoundingClientRect().top;
      if (sc && sc !== document.documentElement && sc !== document.body) {
        const scTop = sc.getBoundingClientRect().top;
        return Math.round(sc.scrollTop + (elTop - scTop));
      }
      const scrollY = (document.scrollingElement || document.documentElement)?.scrollTop || window.scrollY || 0;
      return Math.round(scrollY + elTop);
    } catch (_) {
      return Number.POSITIVE_INFINITY;
    }
  }

  function sortCapturedItems(storeValues) {
    return storeValues
      .filter((it) => !!it.clone)
      .sort((a, b) => {
        if (a.turnIdx !== null && b.turnIdx !== null && a.turnIdx !== b.turnIdx) {
          return a.turnIdx - b.turnIdx;
        }
        if (Number.isFinite(a.absY) && Number.isFinite(b.absY) && Math.abs(a.absY - b.absY) > 4) {
          return a.absY - b.absY;
        }
        return a.order - b.order;
      });
  }

  async function collect(tipTextEl, signal) {
    const store = new Map();
    const expandedEls = [];
    let orderCounter = 0;

    const preWarmImagesOnly = () => {
      if (typeof HOOKS.onGrabTurn !== 'function') return;
      readTurns().turns.forEach(({ el, id }) => {
        callHook(HOOKS, 'onGrabTurn', undefined, el, id);
      });
    };

    const sc = CFG.SCAN_ALL && readTurns().stable ? findScroller() : null;
    const isVirtualized = sc ? !!callHook(HOOKS, 'hasVirtualizedList', false, sc) : false;
    const needScroll = sc && (isVirtualized || sc.scrollHeight > sc.clientHeight * 1.3);

    const grab = async () => {
      if (signal && signal.aborted) return;
      const currentTurns = readTurns().turns
        .map((t) => ({ ...t, rectTop: t.el.getBoundingClientRect().top }))
        .sort((a, b) => a.rectTop - b.rectTop);
      await expandThinkingAsync(currentTurns.map((t) => t.el), expandedEls);
      if (signal && signal.aborted) return;

      currentTurns.forEach(({ el, id }) => {
        callHook(HOOKS, 'onGrabTurn', undefined, el, id);

        const absY = computeAbsY(el, sc);
        const explicitIdx = extractTurnIndex(el);
        const isPending =
          el.getAttribute('data-talvt-turn-state') === 'pending' ||
          !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

        const textLen = (el.textContent || '').trim().length;
        const unitCount = el.querySelectorAll(SITE.unitSel).length;
        const richCount = el.querySelectorAll('pre, img, canvas, table').length;
        const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);
        if (textLen === 0 && unitCount === 0 && richCount === 0) {
          const prev = store.get(id);
          if (!prev) {
            store.set(id, {
              id,
              el: null,
              clone: null,
              score: -1e9,
              order: orderCounter++,
              turnIdx: explicitIdx,
              absY,
            });
          } else if (Number.isFinite(absY)) {
            prev.absY = absY;
          }
          return;
        }

        const old = store.get(id);
        if (!old) {
          const curOrder = orderCounter++;
          store.set(id, {
            id,
            el,
            clone: cloneRichNode(el, id),
            score,
            order: curOrder,
            turnIdx: explicitIdx,
            absY,
          });
        } else {
          if (Number.isFinite(absY)) old.absY = absY;
          if (!old.clone || score > old.score) {
            store.set(id, {
              ...old,
              el,
              clone: cloneRichNode(el, id),
              score,
              turnIdx: explicitIdx !== null ? explicitIdx : old.turnIdx,
              absY: Number.isFinite(absY) ? absY : old.absY,
            });
          }
        }
      });

      if (tipTextEl) tipTextEl.textContent = T.reading + ' (' + store.size + ')';
    };

    preWarmImagesOnly();

    const origScrollTop = sc ? sc.scrollTop : 0;

    try {
      if (needScroll) {
        for (let retry = 0; retry < 3; retry++) {
          if (signal && signal.aborted) break;
          sc.scrollTop = 0;
          await waitStableRender(sc, CFG.SCAN_WAIT, signal);
          if (sc.scrollTop <= 5) break;
        }
        await grab();

        let stallCount = 0;
        const step = Math.max(240, Math.floor(sc.clientHeight * 0.65));
        for (let i = 0; i < 600; i++) {
          if (signal && signal.aborted) break;
          const beforeTop = sc.scrollTop;
          const atBottom = beforeTop + sc.clientHeight >= sc.scrollHeight - 2;
          if (atBottom) {
            stallCount++;
            if (stallCount >= 2) break;
            await waitStableRender(sc, CFG.SCAN_WAIT, signal);
            await grab();
            continue;
          }

          sc.scrollTop = beforeTop + step;
          await waitStableRender(sc, CFG.SCAN_WAIT, signal);
          await grab();

          if (Math.abs(sc.scrollTop - beforeTop) < 2) {
            stallCount++;
            if (stallCount >= 3) break;
          } else {
            stallCount = 0;
          }
        }

        if (!signal || !signal.aborted) await grab();
      } else {
        await grab();
      }
    } finally {
      if (needScroll && sc) sc.scrollTop = origScrollTop;
      expandedEls.forEach((btn) => {
        if (btn.isConnected && btn.getAttribute('aria-expanded') === 'true') btn.click();
      });
    }

    if (signal && signal.aborted) return null;

    const items = sortCapturedItems([...store.values()]);
    items.forEach((item) => {
      if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
      item.el = null;
    });

    return items;
  }

  async function collectGentleScan(signal) {
    const store = new Map();
    let orderCounter = 0;

    const preWarmImagesOnly = () => {
      if (typeof HOOKS.onGrabTurn !== 'function') return;
      readTurns().turns.forEach(({ el, id }) => {
        callHook(HOOKS, 'onGrabTurn', undefined, el, id);
      });
    };

    const sc = CFG.SCAN_ALL && readTurns().stable ? findScroller() : null;
    const isVirtualized = sc ? !!callHook(HOOKS, 'hasVirtualizedList', false, sc) : false;
    const needScroll = sc && (isVirtualized || sc.scrollHeight > sc.clientHeight * 1.3);

    const grab = () => {
      if (signal && signal.aborted) return;
      const currentTurns = readTurns().turns
        .map((t) => ({ ...t, rectTop: t.el.getBoundingClientRect().top }))
        .sort((a, b) => a.rectTop - b.rectTop);

      currentTurns.forEach(({ el, id }) => {
        callHook(HOOKS, 'onGrabTurn', undefined, el, id);

        const absY = computeAbsY(el, sc);
        const explicitIdx = extractTurnIndex(el);
        const isPending =
          el.getAttribute('data-talvt-turn-state') === 'pending' ||
          !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

        const textLen = (el.textContent || '').trim().length;
        const unitCount = el.querySelectorAll(SITE.unitSel).length;
        const richCount = el.querySelectorAll('pre, img, canvas, table').length;
        const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);

        if (textLen === 0 && unitCount === 0 && richCount === 0) {
          const prev = store.get(id);
          if (!prev) {
            store.set(id, {
              id,
              el: null,
              clone: null,
              score: -1e9,
              order: orderCounter++,
              turnIdx: explicitIdx,
              absY,
            });
          } else if (Number.isFinite(absY)) {
            prev.absY = absY;
          }
          return;
        }

        const old = store.get(id);
        if (!old) {
          store.set(id, {
            id,
            el,
            clone: cloneRichNode(el, id),
            score,
            order: orderCounter++,
            turnIdx: explicitIdx,
            absY,
          });
        } else {
          if (Number.isFinite(absY)) old.absY = absY;
          if (!old.clone || score > old.score) {
            store.set(id, {
              ...old,
              el,
              clone: cloneRichNode(el, id),
              score,
              turnIdx: explicitIdx !== null ? explicitIdx : old.turnIdx,
              absY: Number.isFinite(absY) ? absY : old.absY,
            });
          }
        }
      });
    };

    preWarmImagesOnly();
    const origScrollTop = sc ? sc.scrollTop : 0;

    try {
      if (needScroll) {
        for (let retry = 0; retry < 3; retry++) {
          if (signal && signal.aborted) break;
          sc.scrollTop = 0;
          await waitStableRender(sc, CFG.SCAN_WAIT, signal, 110);
          if (sc.scrollTop <= 5) break;
        }
        grab();

        let stallCount = 0;
        const step = Math.max(240, Math.floor(sc.clientHeight * 0.65));
        for (let i = 0; i < 600; i++) {
          if (signal && signal.aborted) break;
          const beforeTop = sc.scrollTop;
          const atBottom = beforeTop + sc.clientHeight >= sc.scrollHeight - 2;
          if (atBottom) {
            stallCount++;
            if (stallCount >= 2) break;
            await waitStableRender(sc, CFG.SCAN_WAIT, signal, 110);
            grab();
            continue;
          }

          sc.scrollTop = beforeTop + step;
          await waitStableRender(sc, CFG.SCAN_WAIT, signal, 110);
          grab();

          if (Math.abs(sc.scrollTop - beforeTop) < 2) {
            stallCount++;
            if (stallCount >= 3) break;
          } else {
            stallCount = 0;
          }
        }

        if (!signal || !signal.aborted) grab();
      } else {
        grab();
      }
    } finally {
      if (needScroll && sc) sc.scrollTop = origScrollTop;
    }

    if (signal && signal.aborted) return null;

    const items = sortCapturedItems([...store.values()]);
    items.forEach((item) => {
      if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
      item.el = null;
    });

    return items;
  }

  function collectVisibleSnapshot() {
    const store = new Map();
    const sc = findScroller();
    let orderCounter = 0;

    const currentTurns = readTurns().turns
      .map((t) => ({ ...t, rectTop: t.el.getBoundingClientRect().top }))
      .sort((a, b) => a.rectTop - b.rectTop);

    currentTurns.forEach(({ el, id }) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);

      const absY = computeAbsY(el, sc);
      const explicitIdx = extractTurnIndex(el);
      const isPending =
        el.getAttribute('data-talvt-turn-state') === 'pending' ||
        !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

      const textLen = (el.textContent || '').trim().length;
      const unitCount = el.querySelectorAll(SITE.unitSel).length;
      const richCount = el.querySelectorAll('pre, img, canvas, table').length;
      const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);
      if (textLen === 0 && unitCount === 0 && richCount === 0) return;

      const old = store.get(id);
      if (!old) {
        store.set(id, {
          id,
          el,
          clone: cloneRichNode(el, id),
          score,
          order: orderCounter++,
          turnIdx: explicitIdx,
          absY,
        });
      } else {
        if (Number.isFinite(absY)) old.absY = absY;
        if (!old.clone || score > old.score) {
          store.set(id, {
            ...old,
            el,
            clone: cloneRichNode(el, id),
            score,
            turnIdx: explicitIdx !== null ? explicitIdx : old.turnIdx,
            absY: Number.isFinite(absY) ? absY : old.absY,
          });
        }
      }
    });

    const items = sortCapturedItems([...store.values()]);
    items.forEach((item) => {
      if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
      item.el = null;
    });

    return items;
  }

  function unitsOf(root, id) {
    const rawList = outermost([...root.querySelectorAll(SITE.unitSel)]).filter(
      (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true' && el.getAttribute('data-ai-hidden') !== '1'
    );
    if (!rawList.length) return [{ el: root, key: id + '#0', self: true }];

    const byKey = new Map();
    rawList.forEach((el, j) => {
      const key = unitKeyOf(el) || id + '#' + j;
      const score = (el.textContent || '').trim().length + el.querySelectorAll('pre, img, canvas, table').length * 80;
      const prev = byKey.get(key);
      if (!prev || score > prev.score) {
        byKey.set(key, { el, key, score, idx: prev ? prev.idx : byKey.size });
      }
    });
    return [...byKey.values()].sort((a, b) => a.idx - b.idx).map(({ el, key }) => ({ el, key }));
  }

  function listEntries(store) {
    const out = [];
    store.forEach((t) =>
      unitsOf(t.clone, t.id).forEach((u) => {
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
        out.push({
          key: u.key,
          role: roleOf(u.el),
          text: (prefix + fullText).slice(0, 110) || T.img,
          fullText: (prefix + fullText).toLowerCase(),
        });
      })
    );
    return out;
  }

  /* --- core/inline-ui.js --- */
  function hasHeavyNonButtonText(el) {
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

  function isProtectedContainer(el) {
    if (!(el instanceof Element)) return true;
    if (el.matches('[data-ai-role]') || el.querySelector('[data-ai-role]')) return true;
    if (SITE.unitSel && (el.matches(SITE.unitSel) || el.querySelector(SITE.unitSel))) return true;
    if (SITE.guardSel && (el.matches(SITE.guardSel) || el.querySelector(SITE.guardSel))) return true;
    return false;
  }

  function locateRemovableRow(anchor) {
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

  function hasInlineContentBoundary(el) {
    if (!(el instanceof Element)) return true;
    if (el.matches('[data-ai-role]') || el.querySelector('[data-ai-role]')) return true;
    if (SITE.unitSel && (el.matches(SITE.unitSel) || el.querySelector(SITE.unitSel))) return true;
    if (SITE.guardSel && (el.matches(SITE.guardSel) || el.querySelector(SITE.guardSel))) return true;
    return false;
  }

  function diagnoseActionBar(anchor) {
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

  function locateActionBar(anchor) {
    return diagnoseActionBar(anchor).loc;
  }

  function isUserButton(copy) {
    if (!SITE.skipUserButton) return false;
    if (typeof HOOKS.isUserCopyButton === 'function') return !!callHook(HOOKS, 'isUserCopyButton', false, copy);
    if (SITE.userSel && copy.closest(SITE.userSel)) return true;
    const unit = SITE.unitSel ? copy.closest(SITE.unitSel) : null;
    return !!(unit && roleOf(unit) === 'user');
  }

  function copyButtons(scope) {
    const raw = typeof HOOKS.findCopyButtons === 'function'
      ? callHook(HOOKS, 'findCopyButtons', [], scope)
      : [...scope.querySelectorAll('button[aria-label]')].filter((b) => COPY_RE.test(b.getAttribute('aria-label') || ''));
    return (Array.isArray(raw) ? raw : []).filter((b) => !b.hasAttribute(MARK) && !b.closest('[' + MARK + ']'));
  }

  function makeIcon(refSvg, fallbackSize = '18') {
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

  function onInlineClick(e) {
    e.preventDefault();
    e.stopPropagation();
    exportPdf(e.currentTarget);
  }

  function onFabClick(e) {
    e.preventDefault();
    e.stopPropagation();
    exportPdf(null);
  }

  function makeButton(templateChild) {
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

  function injectButtons() {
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

  function ensureFab() {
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

  function updateSafeFloatingTriggerTheme() {
    if (!safePillHost) return;
    const theme = resolveEffectiveTheme(loadUiTheme(), document);
    safePillHost.setAttribute('data-cv-theme', theme);
    if (safePillBtn) safePillBtn.setAttribute('data-cv-theme', theme);
  }

  function syncSafeFloatingTrigger(onTrigger) {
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

  /* --- core/clean-markdown.js --- */
  function isUiButton(b) {
    if (callHook(HOOKS, 'isProtectedButton', false, b)) return false;
    if (b.querySelector('img,canvas,video')) return false;
    const text = (b.textContent || '').trim();
    if (!text) return true;
    return /^(copy|复制|複製|コピー|edit|编辑|regenerate|重试|朗读)/i.test(text) || COPY_RE.test(b.getAttribute('aria-label') || '');
  }

  function pruneEmptyWrappers(rootEl) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    const candidates = [...rootEl.querySelectorAll('div, section, article, footer, header, aside, nav, p')];
    for (let i = candidates.length - 1; i >= 0; i--) {
      const node = candidates[i];
      if (!node || node === rootEl) continue;
      if (typeof node.closest === 'function' && node.closest('.katex, .katex-display, math, svg, pre, code')) continue;
      if (node.matches('[data-ai-role], [data-ai-artifact], [data-ai-file-chip], [data-ai-thinking], [role="separator"]')) continue;
      if ((SITE.unitSel && node.matches(SITE.unitSel)) || (SITE.guardSel && node.matches(SITE.guardSel))) continue;
      if (/background-image\s*:/i.test(node.getAttribute('style') || '')) continue;
      if ((node.textContent || '').trim().length > 0) continue;
      if (node.querySelector('img, svg, canvas, video, audio, iframe, hr, br, table, math, input, textarea, [data-ai-role], [data-ai-artifact], [data-ai-file-chip], [data-ai-thinking]')) {
        continue;
      }
      node.remove();
    }
  }

  function cleanClone(el) {
    const canRemove = (node) => {
      if (!node || node === el) return false;
      if (node.matches('[data-ai-role]') || node.querySelector('[data-ai-role]')) return false;
      return true;
    };
    const safeRemove = (node) => {
      if (canRemove(node)) node.remove();
    };

    copyButtons(el).forEach((b) => {
      if (!b.isConnected && !el.contains(b)) return;
      const isCodeCopy = typeof HOOKS.isCodeCopyButton === 'function'
        ? !!callHook(HOOKS, 'isCodeCopyButton', false, b)
        : !!b.closest('pre, code');
      if (isCodeCopy) {
        if (typeof HOOKS.cleanCodeCopyButton === 'function') {
          const ctrl = b.closest('[data-code-block-controls], [data-block-actions="true"], .code-block-decoration, .buttons');
          if (ctrl && !canRemove(ctrl)) safeRemove(b);
          else callHook(HOOKS, 'cleanCodeCopyButton', undefined, b);
        } else {
          safeRemove(b);
        }
        return;
      }
      const loc = locateRemovableRow(b);
      if (loc && canRemove(loc.row) && !hasHeavyNonButtonText(loc.row)) loc.row.remove();
      else safeRemove(b);
    });
    el.querySelectorAll('[' + MARK + '], .sr-only').forEach(safeRemove);
    el.querySelectorAll(BTN_ALL_SEL).forEach((b) => {
      if (THINK_RE.test((b.textContent || '').trim())) {
        b.querySelectorAll('svg').forEach(safeRemove);
        return;
      }
      if (isUiButton(b)) safeRemove(b);
    });
    el.querySelectorAll('textarea, form, script, [role="tooltip"]').forEach(safeRemove);
    callHook(HOOKS, 'cleanExtra', undefined, el);
    pruneEmptyWrappers(el);
    el.querySelectorAll('img').forEach((img) => {
      img.loading = 'eager';
      img.decoding = 'sync';
    });
  }

  function isThinkingDetails(el) {
    const summary = el && typeof el.querySelector === 'function' ? el.querySelector('summary') : null;
    return !!(summary && THINK_RE.test((summary.textContent || '').trim()));
  }

  function isSafeThinkingTarget(node, rootEl) {
    if (!node || node === rootEl) return false;
    // 不把同时包含最终回答的容器作为可整块删除的思考区。
    if (callHook(HOOKS, 'containsAnswer', false, node)) return false;
    if (node.matches('[data-ai-role]') || node.querySelector('[data-ai-role]')) return false;
    if (SITE.unitSel && (node.matches(SITE.unitSel) || node.querySelector(SITE.unitSel))) return false;
    return true;
  }

  function markThinkingNodes(rootEl) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    const markIfThink = (node) => {
      if (!isSafeThinkingTarget(node, rootEl)) return;
      const tag = node.tagName ? node.tagName.toLowerCase() : '';
      const cls = (node.className && typeof node.className === 'string') ? node.className : '';
      if (tag === 'details' && !isThinkingDetails(node) && !/think|reasoning|thought/i.test(cls) && !node.hasAttribute('data-ai-thinking')) {
        return;
      }
      node.setAttribute('data-ai-thinking', '1');
    };

    rootEl
      .querySelectorAll('[data-ai-thinking], model-thoughts, [class*="think"], [class*="reasoning"], [class*="thought"], details')
      .forEach(markIfThink);
    safeExtractThinking(HOOKS, rootEl).forEach((item) => {
      if (item && item.el) markIfThink(item.el);
    });

    rootEl.querySelectorAll('button, [role="button"]').forEach((b) => {
      if (!isSafeThinkingTarget(b, rootEl)) return;
      if (b.closest('[data-ai-thinking="1"]')) return;
      if (THINK_RE.test((b.textContent || '').trim())) {
        b.setAttribute('data-ai-thinking-btn', '1');
      }
    });
  }

  function syncThinkingDetailsState(rootEl, reasoningMode = loadReasoningMode()) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    rootEl.querySelectorAll('details[data-ai-thinking="1"]').forEach((d) => {
      if (reasoningMode === 'expanded') d.setAttribute('open', '');
      else if (reasoningMode === 'collapsed') d.removeAttribute('open');
    });
  }

  function applyReasoningToPrintClone(rootEl, reasoningMode = loadReasoningMode()) {
    if (!rootEl) return;
    markThinkingNodes(rootEl);
    if (reasoningMode === 'omit') {
      rootEl.querySelectorAll('[data-ai-thinking="1"], [data-ai-thinking-btn="1"]').forEach((node) => {
        if (isSafeThinkingTarget(node, rootEl)) node.remove();
      });
      return;
    }
    syncThinkingDetailsState(rootEl, reasoningMode);
  }

  function domToMarkdown(rootEl, opts = {}) {
    const preset = opts.preset || loadExportPreset();
    const reasoningMode = opts.reasoningMode || loadReasoningMode();

    function wrapInline(raw, marker) {
      if (!raw || !raw.trim()) return raw || '';
      const m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
      return `${m[1]}${marker}${m[2]}${marker}${m[3]}`;
    }

    function extractLatex(el) {
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      if (ann && ann.textContent) return ann.textContent.trim();
      const dm = el.getAttribute('data-math') || el.getAttribute('alt') || '';
      if (dm) return dm.trim();
      return '';
    }

    function detectCodeLang(preEl, codeEl) {
      const cls = ((codeEl && codeEl.className) || '') + ' ' + (preEl.className || '');
      const m = cls.match(/(?:language-|lang-)([a-z0-9_+-]+)/i);
      if (m) return m[1].toLowerCase();
      const parent = preEl.parentElement;
      if (parent) {
        const header = parent.querySelector('[class*="code-block-decoration"] span, [class*="md-code-block-banner"] span, [class*="flex"] > span:first-child');
        if (header && !preEl.contains(header)) {
          const txt = (header.textContent || '').trim().toLowerCase();
          if (/^[a-z0-9_+#-]{1,18}$/i.test(txt) && !COPY_RE.test(txt)) return txt;
        }
      }
      return '';
    }

    function tableToMd(tableEl) {
      const rows = [...tableEl.querySelectorAll('tr')];
      if (!rows.length) return '';
      const matrix = rows.map((tr) =>
        [...tr.querySelectorAll('th, td')].map((cell) =>
          walkChildren(cell, { inTable: true }).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim()
        )
      ).filter((r) => r.length > 0);
      if (!matrix.length) return '';
      const colCount = Math.max(...matrix.map((r) => r.length));
      const padRow = (r) => {
        const copy = [...r];
        while (copy.length < colCount) copy.push('');
        return '| ' + copy.join(' | ') + ' |';
      };
      const headerLine = padRow(matrix[0]);
      const sepLine = '| ' + Array(colCount).fill('---').join(' | ') + ' |';
      const bodyLines = matrix.slice(1).map(padRow);
      return '\n\n' + [headerLine, sepLine, ...bodyLines].join('\n') + '\n\n';
    }

    function walkChildren(el, ctx) {
      let out = '';
      for (const child of el.childNodes) {
        out += walkNode(child, ctx);
      }
      return out;
    }

    function walkNode(node, ctx = { listDepth: 0, inTable: false }) {
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.nodeValue || '').replace(/[ \t]+/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const el = node;
      const tag = el.tagName.toLowerCase();

      if (tag === 'style' || tag === 'script' || tag === 'svg' || tag === 'noscript') return '';
      if (el.getAttribute('aria-hidden') === 'true' && !el.classList.contains('katex') && !el.querySelector('.katex, img')) {
        return '';
      }

      if (tag === 'button' && THINK_RE.test((el.textContent || '').trim())) {
        if (reasoningMode === 'omit' || opts.contextPacket) return '';
      }

      if (el.classList.contains('katex-display') || (tag === 'math' && el.getAttribute('display') === 'block')) {
        const tex = extractLatex(el);
        if (tex) return `\n\n$$\n${tex}\n$$\n\n`;
      }
      if (el.classList.contains('katex') || tag === 'math' || el.hasAttribute('data-math')) {
        const tex = extractLatex(el);
        if (tex) {
          const isBlock = el.classList.contains('katex-display') || el.closest('.katex-display');
          return isBlock ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
        }
      }

      if (el.hasAttribute('data-ai-artifact')) {
        const title = (el.getAttribute('data-ai-artifact') || '').trim();
        const meta = (el.getAttribute('data-ai-artifact-meta') || '').trim();
        if (!title) return '';
        if (opts.contextPacket) {
          return `\n\n[${T.artifactLabel}: ${title}]\n\n`;
        }
        return `\n\n> 📎 **${T.artifactLabel}**: ${title}${meta ? ` (${meta})` : ''}\n\n`;
      }

      if (el.hasAttribute('data-ai-file-chip')) {
        const fname = (el.getAttribute('data-ai-file-chip') || '').trim();
        if (!fname) return '';
        return opts.contextPacket ? ` @${fname} ` : ` \`@${fname}\` `;
      }

      const clsStr = (el.className && typeof el.className === 'string') ? el.className : '';
      const isThinkEl =
        el.hasAttribute('data-ai-thinking') ||
        tag === 'model-thoughts' ||
        /think|reasoning|thought/i.test(clsStr) ||
        (tag === 'details' && isThinkingDetails(el));
      if (isThinkEl && !ctx.inThink && !callHook(HOOKS, 'containsAnswer', false, el)) {
        if (reasoningMode === 'omit') return '';
        if ((el.textContent || '').trim().length > 0) {
          let inner = '';
          if (tag === 'details') {
            for (const ch of el.childNodes) {
              if (ch.nodeType === Node.ELEMENT_NODE && ch.tagName.toLowerCase() === 'summary') continue;
              inner += walkNode(ch, { ...ctx, inThink: true });
            }
            inner = inner.trim();
          } else {
            inner = walkChildren(el, { ...ctx, inThink: true }).trim();
          }
          if (inner) {
            if (opts.contextPacket) {
              return `\n\n<thinking>\n${inner}\n</thinking>\n\n`;
            }
            return formatThinkingBlock(inner, {
              preset,
              reasoningMode,
              label: T.thinkingLabel || 'Thinking',
            });
          }
        }
      }

      if (/^h[1-6]$/.test(tag)) {
        const level = parseInt(tag[1], 10);
        const content = walkChildren(el, ctx).replace(/\n+/g, ' ').trim();
        return content ? `\n\n${'#'.repeat(level)} ${content}\n\n` : '';
      }

      if (tag === 'br') return '\n';
      if (tag === 'hr') return '\n\n---\n\n';

      if (tag === 'pre') {
        const codeEl = el.querySelector('code');
        const lang = detectCodeLang(el, codeEl);
        const rawCode = codeEl ? (codeEl.textContent || '') : (el.textContent || '');
        const cleanCode = rawCode.replace(/\n$/, '');
        const tickRuns = cleanCode.match(/`+/g);
        const maxTicks = tickRuns ? Math.max(...tickRuns.map((s) => s.length)) : 0;
        const fence = '`'.repeat(Math.max(3, maxTicks + 1));
        return `\n\n${fence}${lang}\n${cleanCode}\n${fence}\n\n`;
      }

      if (tag === 'code') {
        if (el.closest('pre')) return el.textContent || '';
        const txt = (el.textContent || '').trim();
        if (!txt) return '';
        const tickRuns = txt.match(/`+/g);
        const maxTicks = tickRuns ? Math.max(...tickRuns.map((s) => s.length)) : 0;
        const tick = '`'.repeat(maxTicks + 1);
        const pad = txt.startsWith('`') || txt.endsWith('`') ? ' ' : '';
        return `${tick}${pad}${txt}${pad}${tick}`;
      }

      if (tag === 'strong' || tag === 'b') {
        return wrapInline(walkChildren(el, ctx), '**');
      }

      if (tag === 'em' || tag === 'i') {
        return wrapInline(walkChildren(el, ctx), '*');
      }

      if (tag === 'del' || tag === 's') {
        return wrapInline(walkChildren(el, ctx), '~~');
      }

      if (tag === 'a') {
        const href = el.getAttribute('href') || '';
        const raw = walkChildren(el, ctx);
        if (!href || href.startsWith('javascript:')) return raw;
        const m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return `${m[1]}[${m[2] || href}](${href})${m[3]}`;
      }

      if (tag === 'img') {
        const src = el.getAttribute('src') || '';
        if (!src) return '';
        if (src.startsWith('data:') || src.startsWith('blob:') || el.getAttribute('data-ai-solidified') === '1') {
          return `\n\n![${T.genImgPlaceholder}]\n\n`;
        }
        const alt = (el.getAttribute('alt') || '图片').replace(/[\[\]\n]/g, ' ').trim();
        return `![${alt}](${src})`;
      }

      if (tag === 'blockquote') {
        const inner = walkChildren(el, ctx).trim();
        if (!inner) return '';
        return '\n\n' + inner.split('\n').map((l) => '> ' + l).join('\n') + '\n\n';
      }

      if (tag === 'ul' || tag === 'ol') {
        const isOl = tag === 'ol';
        const start = parseInt(el.getAttribute('start') || '1', 10) || 1;
        const items = [...el.children].filter((c) => c.tagName.toLowerCase() === 'li');
        let listOut = '\n';
        items.forEach((li, idx) => {
          const prefix = isOl ? `${start + idx}. ` : '- ';
          const contIndent = ' '.repeat(prefix.length);
          const rawItem = walkChildren(li, { ...ctx, listDepth: (ctx.listDepth || 0) + 1 })
            .trim()
            .replace(/\n{3,}/g, '\n\n');
          const formatted = rawItem
            .split('\n')
            .map((line, lineIdx) => {
              if (lineIdx === 0) return `${prefix}${line}`;
              return line.trim() ? `${contIndent}${line}` : '';
            })
            .join('\n');
          listOut += `${formatted}\n`;
        });
        return (ctx.listDepth ? '\n' : '\n\n') + listOut.trimEnd() + (ctx.listDepth ? '' : '\n\n');
      }

      if (tag === 'table') {
        return tableToMd(el);
      }

      if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'user-query' || tag === 'model-response' || tag === 'message-content') {
        if (/code-block-decoration|md-code-block-banner/i.test(clsStr) && el.parentElement && el.parentElement.querySelector('pre')) {
          return '';
        }
        const inner = walkChildren(el, ctx);
        if (!inner.trim()) return '';
        if (tag === 'p') return `\n\n${inner.trim()}\n\n`;
        return `\n${inner}\n`;
      }

      return walkChildren(el, ctx);
    }

    let md = walkChildren(rootEl, { listDepth: 0, inTable: false });
    md = md
      .replace(ROLE_PREFIX_RE, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return md;
  }

  function detectCollapsedThinking(storeMap) {
    let count = 0;
    if (!storeMap || typeof storeMap.forEach !== 'function') return 0;
    storeMap.forEach((t) => {
      if (!t || !t.clone) return;
      const found = safeExtractThinking(HOOKS, t.clone);
      found.forEach((item) => {
        if (item && item.collapsed) count++;
      });
    });
    return count;
  }

  function collectExportMetadata(tags = [], doc = document, loc = location, scope = null) {
    const title = safeExtractTitle(HOOKS, doc, SITE.name) || (doc.title || SITE.name).trim();
    const model = safeExtractModel(HOOKS, doc, scope);
    const conversationId = safeExtractConversationId(HOOKS, (loc && loc.href) || '', doc);
    return {
      title,
      source: SITE_KEY,
      model,
      conversationId,
      url: (loc && loc.href) || '',
      exportedAt: new Date().toISOString(),
      tags: parseTagInput(tags),
    };
  }

  function extractTurnsFromStore(storeMap, selected, entries, opts = {}) {
    const preset = opts.preset || loadExportPreset();
    const reasoningMode = opts.reasoningMode || loadReasoningMode();
    const contextReasoningMode = opts.contextReasoningMode || (reasoningMode === 'expanded' ? 'expanded' : 'omit');
    const idxMap = new Map();
    if (Array.isArray(entries)) {
      entries.forEach((e, i) => idxMap.set(e.key, i + 1));
    }

    const turns = [];
    storeMap.forEach((t) => {
      const c = t.clone.cloneNode(true);
      const units = unitsOf(c, t.id);
      units.forEach((u) => {
        if (selected instanceof Set && !selected.has(u.key)) return;
        const unitClone = u.el.cloneNode(true);
        cleanClone(unitClone);
        const role = roleOf(u.el);
        const seq = idxMap.get(u.key) || (turns.length + 1);
        const roleLabel = role === 'user' ? T.user : role === 'assistant' ? SITE.name : T.other;
        const bodyMd = domToMarkdown(unitClone, { preset, reasoningMode });
        const contextMd = opts.includeContext
          ? domToMarkdown(unitClone, { preset: 'standard', reasoningMode: contextReasoningMode, contextPacket: true })
          : '';
        if (!bodyMd && !contextMd) return;
        turns.push({ idx: seq, key: u.key, role, roleLabel, bodyMd, contextMd });
      });
    });

    return turns;
  }

  function extractTurnsFromItems(items, selectedSet, opts = {}) {
    const preset = opts.preset || loadExportPreset();
    const reasoningMode = opts.reasoningMode || loadReasoningMode();
    const contextReasoningMode = opts.contextReasoningMode || (reasoningMode === 'expanded' ? 'expanded' : 'omit');
    const turns = [];

    (items || []).forEach((item) => {
      if (selectedSet instanceof Set && !selectedSet.has(item.key)) return;
      const bodyMd = item.unitEl
        ? domToMarkdown(item.unitEl, { preset, reasoningMode })
        : (item.bodyMd || '');
      const contextMd = opts.includeContext && item.unitEl
        ? domToMarkdown(item.unitEl, { preset: 'standard', reasoningMode: contextReasoningMode, contextPacket: true })
        : (item.contextMd || bodyMd);
      if (!bodyMd && !contextMd) return;
      turns.push({
        idx: item.idx || turns.length + 1,
        key: item.key,
        role: item.role,
        roleLabel: item.roleLabel || (item.role === 'user' ? T.user : item.role === 'assistant' ? SITE.name : T.other),
        bodyMd,
        contextMd,
      });
    });

    return turns;
  }

  function resolveExportFilename(turns, meta) {
    const firstTurnText = (turns && turns[0] && (turns[0].bodyMd || turns[0].contextMd)) || '';
    return buildDeterministicFilename({
      title: meta.title,
      source: meta.source,
      conversationId: meta.conversationId,
      firstTurnText,
      exportedAt: meta.exportedAt,
    });
  }

  function prepareMarkdownExport(store, selected, entries, opts = {}) {
    const preset = opts.preset || loadExportPreset();
    const reasoningMode = opts.reasoningMode || loadReasoningMode();
    const meta = opts.meta || collectExportMetadata(opts.tags || []);
    const turns = extractTurnsFromStore(store, selected, entries, { preset, reasoningMode });
    const mdText = formatConversationMarkdown(turns, meta, {
      preset,
      showHeader: CFG.SHOW_HEADER,
      showUrl: CFG.SHOW_URL,
      siteName: SITE.name,
    });
    const filename = resolveExportFilename(turns, meta);
    return { mdText, filename, turns, meta };
  }

  function buildMarkdown(store, selected, entries, opts = {}) {
    return prepareMarkdownExport(store, selected, entries, opts).mdText;
  }

  function assembleDetachedMarkdown(items, selectedSet, opts = {}) {
    const preset = opts.preset || loadExportPreset();
    const reasoningMode = opts.reasoningMode || loadReasoningMode();
    const meta = opts.meta || collectExportMetadata(opts.tags || []);
    const turns = extractTurnsFromItems(items, selectedSet, { preset, reasoningMode });
    return formatConversationMarkdown(turns, meta, {
      preset,
      showHeader: CFG.SHOW_HEADER,
      showUrl: CFG.SHOW_URL,
      siteName: SITE.name,
    });
  }

  function buildContextPacketFromStore(store, selected, entries, opts = {}) {
    const meta = opts.meta || collectExportMetadata(opts.tags || []);
    const rawReasoning = opts.reasoningMode || loadReasoningMode();
    const ctxReasoningMode = rawReasoning === 'expanded' ? 'expanded' : 'omit';
    const turns = extractTurnsFromStore(store, selected, entries, {
      preset: 'standard',
      reasoningMode: ctxReasoningMode,
      contextReasoningMode: ctxReasoningMode,
      includeContext: true,
    });
    return buildContextPacket(turns, meta);
  }

  function buildContextPacketFromItems(items, selectedSet, opts = {}) {
    const meta = opts.meta || collectExportMetadata(opts.tags || []);
    const rawReasoning = opts.reasoningMode || loadReasoningMode();
    const ctxReasoningMode = rawReasoning === 'expanded' ? 'expanded' : 'omit';
    const turns = extractTurnsFromItems(items, selectedSet, {
      preset: 'standard',
      reasoningMode: ctxReasoningMode,
      contextReasoningMode: ctxReasoningMode,
      includeContext: true,
    });
    return buildContextPacket(turns, meta);
  }

  /* --- core/print.js --- */
  function resolveExportTitle() {
    return safeExtractTitle(HOOKS, document, SITE.name) || document.title || SITE.name;
  }

  function splitCssSelectors(selectorList) {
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

  function buildScopedPluginCss() {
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

  function buildPrintContentCss(densityKey = loadPrintDensity()) {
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

  function buildIframePrintCss(baseFontFamily, densityKey = loadPrintDensity()) {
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
  function injectStyle(densityKey = loadPrintDensity()) {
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

  function buildRoot(store, selected, densityKey = loadPrintDensity(), reasoningMode = loadReasoningMode()) {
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

  function tidyLayout(root, targetWin = typeof window !== 'undefined' ? window : null) {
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

  async function waitAssets(root, targetDoc = document) {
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

  function applyPrintHardReset(el, isRoot) {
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

  function printRootHostFallback(root, oldTitle, targetTitle, densityKey = loadPrintDensity()) {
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

  function printRoot(root, densityKey = loadPrintDensity()) {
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

  function collectHostStyles() {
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

  function buildDetachedItems(storeMap, selectedSet = null) {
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

  function buildDetachedPreviewCss(baseFontFamily, initialDensity) {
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

  function openInteractiveDetachedTab(tab, items, hostStyles, title, initialDensity, opts = {}) {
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

  function openPureCssBlobTab(items, hostStyles, title, initialDensity, opts = {}) {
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

  function openDetachedExportTab(storeMap, opts = {}) {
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

  /* --- core/diagnostics.js --- */
  function chainOf(el, max) {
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

  function classifyCopyButton(copy) {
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

  function inferSiteId(hostname) {
    const clean = String(hostname || 'custom-site').toLowerCase().replace(/^www\./, '');
    const parts = clean.split('.').filter((p) => p && !['com', 'cn', 'ai', 'io', 'org', 'net', 'app', 'dev', 'internal', 'local', 'corp'].includes(p));
    const raw = parts[parts.length - 1] || clean.split('.')[0] || 'custom-site';
    const sanitized = raw.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return sanitized || 'custom-site';
  }

  function escapeCssToken(s) {
    return String(s || '').replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
  }

  function inferSelectorForEl(el) {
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

  function generateAdapterSkeleton(doc = document, loc = location, scope = null, sc = null, copies = []) {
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

  function collectDiagnosticsReport() {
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

  function dumpDebug() {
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

  /* --- core/picker.js --- */
  const ABOUT_REPO_URL = 'https://github.com/dludream/ChatVault';
  const ABOUT_ISSUES_URL = 'https://github.com/dludream/ChatVault/issues';
  const ABOUT_EMAIL = 'admin@zhicuo.net';

  let activePanelCloser = null;

  function isPanelOpen() {
    return typeof activePanelCloser === 'function';
  }

  function closeActivePanel() {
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

  function showPicker(entries, customTitle, opts = {}) {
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

  function showCustomRulesModal() {
    return showPicker([], T.customRulesTitle, { isolated: true, initialTab: 'rules' });
  }

  /* --- core/main.js --- */
  let sessionVaultDirHandle = null;

  async function executeNonPdfAction(action, storeMap, selected, entries, opts = {}) {
    const preset = isValidExportPreset(opts.preset) ? opts.preset : loadExportPreset();
    const reasoningMode = isValidReasoningMode(opts.reasoningMode) ? opts.reasoningMode : loadReasoningMode();
    const tags = opts.tags || [];
    const meta = collectExportMetadata(tags);

    const notify = (msg, ms = 2600) => {
      if (SAFE_MODE) {
        safeToast(msg, ms);
      } else if (typeof document !== 'undefined' && document.body) {
        toast(msg, ms);
      }
    };
    const copyDoc = SAFE_MODE ? null : document;
    const copyContainer = SAFE_MODE ? null : document.body;

    if (action === 'context') {
      const ctxText = SAFE_MODE
        ? buildContextPacketFromItems(buildDetachedItems(storeMap, selected), selected, { tags, meta, reasoningMode })
        : buildContextPacketFromStore(storeMap, selected, entries, { tags, meta, reasoningMode });
      const ok = await copyTextToClipboard(ctxText, copyDoc, navigator, copyContainer);
      if (ok) {
        notify(T.contextCopied);
      } else {
        downloadTextFile(`${safeTitle(meta.title || document.title)}-context.xml`, ctxText, copyDoc);
        notify(T.contextCopyFallback, 3000);
      }
      return;
    }

    let mdText;
    let filename;
    if (SAFE_MODE) {
      const mdItems = buildDetachedItems(storeMap, selected);
      mdText = assembleDetachedMarkdown(mdItems, selected, { preset, reasoningMode, tags, meta });
      filename = resolveExportFilename(mdItems, meta);
    } else {
      const prepared = prepareMarkdownExport(storeMap, selected, entries, { preset, reasoningMode, tags, meta });
      mdText = prepared.mdText;
      filename = prepared.filename;
    }

    if (action === 'download-md') {
      downloadTextFile(filename, mdText, copyDoc);
      notify(T.mdDownloaded);
      return;
    }

    if (action === 'md') {
      const ok = await copyTextToClipboard(mdText, copyDoc, navigator, copyContainer);
      if (ok) {
        notify(T.mdCopied);
      } else {
        downloadTextFile(filename, mdText, copyDoc);
        notify(T.mdCopyFailFallback, 3000);
      }
      return;
    }

    if (action === 'vault') {
      if (typeof window.showDirectoryPicker === 'function') {
        try {
          if (!sessionVaultDirHandle) {
            sessionVaultDirHandle = await window.showDirectoryPicker({ id: 'chatvault-local-vault', mode: 'readwrite' });
          }
          const res = await saveNoteToLocalVault(sessionVaultDirHandle, filename, mdText, meta.conversationId);
          notify(T.vaultSaved(res.filename, res.merged), 2600);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          sessionVaultDirHandle = null;
          downloadTextFile(filename, mdText, copyDoc);
          notify(T.vaultFailed, 3000);
          return;
        }
      }
      downloadTextFile(filename, mdText, copyDoc);
      notify(T.vaultUnsupported, 3000);
      return;
    }

    if (action === 'obsidian') {
      const res = await openInObsidianWithGuard(filename, mdText, {
        openUri(uri) {
          try {
            if (typeof GM_openInTab === 'function') {
              GM_openInTab(uri, { active: true, insert: true });
              return;
            }
          } catch (_) {}
          try { window.open(uri, '_blank'); } catch (_) {}
        },
        copyToClipboard: (txt) => copyTextToClipboard(txt, copyDoc, navigator, copyContainer),
      });
      if (res.mode === 'uri') notify(T.obsidianOpened);
      else notify(T.obsidianClipFallback(Math.ceil(res.bytes / 1024)), 3500);
    }
  }

  let busy = false;
  const panelLifecycleOpts = {
    onToggleFloatingTrigger: () => {
      if (SAFE_MODE) syncSafeFloatingTrigger(() => exportPdf(null, { scanMode: 'visible' }));
    },
    onThemeChange: () => {
      if (SAFE_MODE) updateSafeFloatingTriggerTheme();
    },
  };

  async function exportPdf(triggerEl = null, opts = {}) {
    if (busy) return;
    busy = true;
    if (SAFE_MODE) {
      const signal = { aborted: false };
      let scanMode = opts.scanMode === 'full' ? 'full' : 'visible';
      try {
        while (true) {
          const store = scanMode === 'full'
            ? await collectGentleScan(signal)
            : collectVisibleSnapshot();
          const storeMap = new Map((store || []).map((s) => [s.id, s]));
          const entries = storeMap.size ? listEntries(storeMap) : [];
          const collapsedThinkingCount = entries.length ? detectCollapsedThinking(storeMap) : 0;
          const r = await showPicker(
            entries,
            scanMode === 'visible' ? T.pickVisibleTitle : T.pickTitle,
            {
              isolated: true,
              canScanFull: scanMode === 'visible',
              openTabOnPdf: true,
              collapsedThinkingCount,
              ...panelLifecycleOpts,
            }
          );
          if (!r) return;
          if (r.action === 'rescan-full') {
            scanMode = 'full';
            continue;
          }
          if (!entries.length) return;

          const selected = r.selected;
          if (!selected || !selected.size) {
            safeToast(T.none);
            return;
          }
          const density = isValidDensity(r.density) ? r.density : loadPrintDensity();

          if (r.action !== 'pdf') {
            await executeNonPdfAction(r.action, storeMap, selected, entries, {
              preset: r.preset,
              reasoningMode: r.reasoningMode,
              tags: r.tags,
            });
            return;
          }

          openDetachedExportTab(storeMap, {
            selected,
            density,
            preset: r.preset,
            reasoningMode: r.reasoningMode,
            tags: r.tags,
            preOpenedTab: r.preOpenedTab || null,
            autoPrint: true,
          });
          return;
        }
      } catch (err) {
        console.error('[AI PDF]', err);
        safeToast(T.fail);
      } finally {
        callHook(HOOKS, 'onCleanup', undefined);
        busy = false;
      }
      return;
    }

    injectStyle();
    const isSingleMode = triggerEl instanceof Element;
    const signal = { aborted: false };
    let scanToast = null;
    let prepToast = null;

    try {
      let store;
      if (isSingleMode) {
        store = await collectSingleTurn(triggerEl);
        if (!store.length) {
          scanToast = createScanToast(T.reading, T.cancel, () => { signal.aborted = true; });
          store = await collect(scanToast.textEl, signal);
          scanToast.remove();
          scanToast = null;
        }
      } else {
        scanToast = createScanToast(T.reading, T.cancel, () => { signal.aborted = true; });
        store = await collect(scanToast.textEl, signal);
        scanToast.remove();
        scanToast = null;
      }

      if (signal.aborted || store === null) {
        toast(T.scanCancelled, 1600);
        return;
      }

      const storeMap = new Map(store.map((s) => [s.id, s]));
      const entries = storeMap.size ? listEntries(storeMap) : [];
      const collapsedThinkingCount = entries.length && !CFG.EXPAND_THINKING ? detectCollapsedThinking(storeMap) : 0;
      const r = await showPicker(entries, isSingleMode ? T.pickSingleTitle : T.pickTitle, {
        isolated: true,
        collapsedThinkingCount,
        ...panelLifecycleOpts,
      });
      if (!r || !entries.length) return;
      const selected = r.selected;
      const action = r.action || 'pdf';
      const density = isValidDensity(r.density) ? r.density : loadPrintDensity();
      const reasoningMode = isValidReasoningMode(r.reasoningMode) ? r.reasoningMode : loadReasoningMode();

      if (!selected.size) {
        toast(T.none);
        return;
      }

      if (action !== 'pdf') {
        await executeNonPdfAction(action, storeMap, selected, entries, {
          preset: r.preset,
          reasoningMode,
          tags: r.tags,
        });
        return;
      }

      prepToast = toast(T.preparing);
      injectStyle(density);
      const old = document.getElementById(ROOT_ID);
      if (old) old.remove();
      const root = buildRoot(storeMap, selected, density, reasoningMode);
      document.body.appendChild(root);
      await waitAssets(root);
      tidyLayout(root);
      prepToast.remove();
      prepToast = null;
      await printRoot(root, density);
    } catch (err) {
      console.error('[AI PDF]', err);
      alert(T.fail);
    } finally {
      if (scanToast) scanToast.remove();
      if (prepToast) prepToast.remove();
      const strayRoot = document.getElementById(ROOT_ID);
      if (strayRoot) strayRoot.remove();
      callHook(HOOKS, 'onCleanup', undefined);
      busy = false;
    }
  }

  let timer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        injectButtons();
        ensureFab();
      } catch (e) {
        console.error('[AI PDF] inject', e);
      }
    }, 300);
  }

  let lastUrl = location.href;
  function checkRoute() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    resetMountTimestamp();
    callHook(HOOKS, 'onCleanup', undefined);
    const oldFab = document.getElementById('ai-pdf-fab');
    if (oldFab) oldFab.remove();
    [300, 1000, 2500, 4500].forEach((delay) => setTimeout(schedule, delay));
  }

  if (!SAFE_MODE) {
    injectStyle();
    window.addEventListener('popstate', checkRoute);
    window.addEventListener('hashchange', checkRoute);

    new MutationObserver((mutations) => {
      checkRoute();
      if (mutations.some((m) => m.addedNodes.length > 0)) {
        schedule();
      }
    }).observe(document.body, { childList: true, subtree: true });

    setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkRoute();
        schedule();
      }
    }, 4000);

    schedule();
    setTimeout(schedule, 3500);
  }

  let menuIds = [];
  function registerMenus() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (typeof GM_unregisterMenuCommand === 'function' && menuIds.length) {
      menuIds.forEach((id) => {
        try { GM_unregisterMenuCommand(id); } catch (_) {}
      });
      menuIds = [];
    }
    const pushId = (id) => { if (id != null) menuIds.push(id); };
    if (SAFE_MODE) {
      pushId(GM_registerMenuCommand(T.menuOpenVisible, () => exportPdf(null, { scanMode: 'visible' })));
      pushId(GM_registerMenuCommand(T.menuOpenFull, () => exportPdf(null, { scanMode: 'full' })));
    } else {
      pushId(GM_registerMenuCommand(T.menuOpen, () => exportPdf(null)));
    }
  }
  registerMenus();

  function onGlobalShortcut(ev) {
    if (!ev || ev.isComposing) return;
    if (!ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
    const key = String(ev.key || '').toLowerCase();
    if (ev.code !== 'KeyE' && key !== 'e') return;
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
    if (isPanelOpen()) {
      closeActivePanel();
      return;
    }
    exportPdf(null, SAFE_MODE ? { scanMode: 'visible' } : {});
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', onGlobalShortcut);
  }

  if (SAFE_MODE && loadSafeFloatingTrigger()) {
    syncSafeFloatingTrigger(() => exportPdf(null, { scanMode: 'visible' }));
  }
})();
