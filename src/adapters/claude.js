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

export default adapter;
