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

export default adapter;
