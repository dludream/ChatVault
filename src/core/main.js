import {
  CFG,
  ROOT_ID,
  isValidDensity,
  isValidExportPreset,
  isValidReasoningMode,
  loadExportPreset,
  loadPrintDensity,
  loadReasoningMode,
  loadSafeFloatingTrigger,
} from './config.js';
import { callHook } from './adapters.js';
import { openInObsidianWithGuard, saveNoteToLocalVault } from './knowledge-export.js';
import { HOOKS, SAFE_MODE, SITE, T, resetMountTimestamp } from './runtime.js';
import { copyTextToClipboard, createScanToast, downloadTextFile, safeTitle, safeToast, toast } from './dom.js';
import { collect, collectGentleScan, collectSingleTurn, collectVisibleSnapshot, listEntries } from './capture.js';
import {
  assembleDetachedMarkdown,
  buildContextPacketFromItems,
  buildContextPacketFromStore,
  collectExportMetadata,
  detectCollapsedThinking,
  prepareMarkdownExport,
  resolveExportFilename,
} from './clean-markdown.js';
import { buildDetachedItems, buildRoot, injectStyle, openDetachedExportTab, printRoot, tidyLayout, waitAssets } from './print.js';
import { closeActivePanel, isPanelOpen, showPicker } from './picker.js';
import { ensureFab, injectButtons, syncSafeFloatingTrigger, updateSafeFloatingTriggerTheme } from './inline-ui.js';
import { dumpDebug } from './diagnostics.js';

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

export async function exportPdf(triggerEl = null, opts = {}) {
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
export function schedule() {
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
export function checkRoute() {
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
export function registerMenus() {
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

export function onGlobalShortcut(ev) {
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
