import {
  BTN_ALL_SEL,
  CFG,
  COPY_RE,
  MARK,
  ROLE_PREFIX_RE,
  THINK_RE,
  loadExportPreset,
  loadReasoningMode,
} from './config.js';
import {
  callHook,
  safeExtractConversationId,
  safeExtractModel,
  safeExtractThinking,
  safeExtractTitle,
} from './adapters.js';
import {
  buildContextPacket,
  buildDeterministicFilename,
  formatConversationMarkdown,
  formatThinkingBlock,
  parseTagInput,
} from './knowledge-export.js';
import { HOOKS, SITE, SITE_KEY, T } from './runtime.js';
import { roleOf } from './dom.js';
import { unitsOf } from './capture.js';
import { copyButtons, hasHeavyNonButtonText, locateRemovableRow } from './inline-ui.js';

export function isUiButton(b) {
  if (callHook(HOOKS, 'isProtectedButton', false, b)) return false;
  if (b.querySelector('img,canvas,video')) return false;
  const text = (b.textContent || '').trim();
  if (!text) return true;
  return /^(copy|复制|複製|コピー|edit|编辑|regenerate|重试|朗读)/i.test(text) || COPY_RE.test(b.getAttribute('aria-label') || '');
}

export function pruneEmptyWrappers(rootEl) {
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

export function cleanClone(el) {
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

export function markThinkingNodes(rootEl) {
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

export function syncThinkingDetailsState(rootEl, reasoningMode = loadReasoningMode()) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
  rootEl.querySelectorAll('details[data-ai-thinking="1"]').forEach((d) => {
    if (reasoningMode === 'expanded') d.setAttribute('open', '');
    else if (reasoningMode === 'collapsed') d.removeAttribute('open');
  });
}

export function applyReasoningToPrintClone(rootEl, reasoningMode = loadReasoningMode()) {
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

export function domToMarkdown(rootEl, opts = {}) {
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

export function detectCollapsedThinking(storeMap) {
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

export function collectExportMetadata(tags = [], doc = document, loc = location, scope = null) {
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

export function resolveExportFilename(turns, meta) {
  const firstTurnText = (turns && turns[0] && (turns[0].bodyMd || turns[0].contextMd)) || '';
  return buildDeterministicFilename({
    title: meta.title,
    source: meta.source,
    conversationId: meta.conversationId,
    firstTurnText,
    exportedAt: meta.exportedAt,
  });
}

export function prepareMarkdownExport(store, selected, entries, opts = {}) {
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

export function buildMarkdown(store, selected, entries, opts = {}) {
  return prepareMarkdownExport(store, selected, entries, opts).mdText;
}

export function assembleDetachedMarkdown(items, selectedSet, opts = {}) {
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

export function buildContextPacketFromStore(store, selected, entries, opts = {}) {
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

export function buildContextPacketFromItems(items, selectedSet, opts = {}) {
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
