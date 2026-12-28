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

export default adapter;
