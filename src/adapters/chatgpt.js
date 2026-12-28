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

export default adapter;
