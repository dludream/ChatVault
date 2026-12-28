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

export default adapter;
