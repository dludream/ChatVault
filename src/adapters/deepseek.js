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

export default adapter;
