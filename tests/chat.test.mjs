import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDeepSeekHost,
  buildVirtualizedChatGptHost,
  createMockDOM,
  runUserscriptInSandbox,
} from './mock-dom.mjs';

async function waitUntil(pred, timeoutMs = 3000) {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitUntil timed out');
    await new Promise((r) => setTimeout(r, 40));
  }
}

describe('AI Chat Export userscript', () => {
  it('ChatGPT Safe Mode startup is completely dormant', () => {
    const host = buildVirtualizedChatGptHost();
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });

    assert.equal(env.api.SAFE_MODE, true);
    assert.equal(env.menuMap.size, 2);
    assert.equal(env.historyObj.pushState, env.origPushState);
    assert.equal(env.historyObj.replaceState, env.origReplaceState);
    assert.equal(env.observerCount, 0);
    assert.equal(env.intervalCount, 0);
    assert.equal(env.lsTouched, false);
    assert.equal(host.doc.adoptedStyleSheets.length, 0);
    assert.equal(host.doc._shadowsCreated.length, 0);
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);
    assert.deepEqual(host.doc._mutations, []);
  });

  it('Visible Snapshot exports selected turn with 0 scrolling via closed Shadow DOM picker and auto-printing Detached Tab', async () => {
    const host = buildVirtualizedChatGptHost();
    const tabDom = createMockDOM('about:blank');
    let openCallCount = 0;
    let printCallCount = 0;
    const mockTab = {
      document: tabDom.doc,
      navigator: { clipboard: { writeText: async () => {} } },
      focus() {},
      print() { printCallCount++; },
    };

    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => { openCallCount++; return mockTab; },
      gmOpenImpl: () => { throw new Error('Should not hit Tier 2'); },
    });

    const exportPromise = env.findMenu(/当前可见|Visible/i).fn();
    await waitUntil(() => host.doc._shadowsCreated.length === 1);

    assert.deepEqual(host.doc._scrollWrites, []);
    assert.equal(host.scroller.scrollTop, 1200);
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);
    assert.equal(host.doc._shadowsCreated[0].mode, 'closed');
    assert.equal(host.doc._shadowsCreated[0].host.shadowRoot, undefined);

    const sr = host.doc._shadowsCreated[0].sr;
    const rows = sr.querySelectorAll('[role="checkbox"]');
    assert.equal(rows.length, 4);
    assert.ok(rows[0].textContent.includes('第3轮提问'));
    assert.ok(rows[1].textContent.includes('第3轮回答'));
    assert.ok(rows[2].textContent.includes('第4轮提问'));
    assert.ok(rows[3].textContent.includes('第4轮回答'));

    assert.ok(sr.querySelector('[data-cv-action="scan-full"]'));
    sr.querySelector('[data-cv-quick="clear"]').click();
    rows[3].mousedown();
    sr.querySelector('[data-ai-density="compact"]').click();
    assert.equal(openCallCount, 0);
    sr.querySelector('[data-ai-primary-action="1"]').click();
    assert.equal(openCallCount, 1);

    await exportPromise;
    await waitUntil(() => printCallCount === 1);

    assert.equal(host.doc._shadowsCreated[0].host.isConnected, false);
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);
    assert.equal(tabDom.doc.querySelectorAll('script').length, 0);

    const detachedMsgs = tabDom.doc.querySelectorAll('.ai-export-msg');
    assert.equal(detachedMsgs.length, 1);
    assert.ok(detachedMsgs[0].textContent.includes('第4轮回答：每天复盘 2 道题'));
    assert.ok(tabDom.doc.getElementById('ai-pdf-density-style').textContent.includes('font-size:13px!important'));
  });

  it('Visible Snapshot upgrades to Gentle On-Demand Scan and copies only selected Markdown', async () => {
    const host = buildVirtualizedChatGptHost();
    let clipboardOut = '';
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
      clipboardWrite: async (txt) => { clipboardOut = txt; },
    });

    const exportPromise = env.findMenu(/当前可见|Visible/i).fn();
    await waitUntil(() => host.doc._shadowsCreated.length === 1);

    host.doc._shadowsCreated[0].sr.querySelector('[data-cv-action="scan-full"]').click();
    await waitUntil(() => host.doc._shadowsCreated.length === 2);

    assert.equal(host.doc._shadowsCreated[0].host.isConnected, false);
    assert.ok(host.doc._scrollWrites.length > 0);
    assert.equal(host.scroller.scrollTop, 1200);

    const sr2 = host.doc._shadowsCreated[1].sr;
    const rows2 = sr2.querySelectorAll('[role="checkbox"]');
    assert.equal(rows2.length, 8);
    assert.ok(rows2[3].textContent.includes('第2轮回答'));
    assert.equal(sr2.querySelector('[data-cv-action="scan-full"]'), null);

    sr2.querySelector('[data-cv-quick="onlyA"]').click();
    sr2.querySelector('[data-ai-mode="markdown"]').click();
    const primaryBtn = sr2.querySelector('[data-ai-primary-action="1"]');
    assert.equal(primaryBtn.textContent, '复制 Markdown');
    primaryBtn.click();

    await exportPromise;
    assert.equal(env.gmStore.get('chatvault_export_mode'), 'markdown');
    assert.equal(env.lsTouched, false);
    assert.equal(host.doc._shadowsCreated[1].host.isConnected, false);
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);
    assert.ok(clipboardOut.includes('第1轮回答') && clipboardOut.includes('第2轮回答') && clipboardOut.includes('第4轮回答'));
    assert.ok(!clipboardOut.includes('第1轮提问') && !clipboardOut.includes('第4轮提问'));
  });

  it('Direct Full Scan (Menu 2) with Last 5 filter exports only 5 units, and Tier 2 fallback emits zero-script pure-CSS Blob', async () => {
    // Tier 1 check
    {
      const host = buildVirtualizedChatGptHost();
      const tabDom = createMockDOM('about:blank');
      const mockTab = { document: tabDom.doc, navigator: { clipboard: { writeText: async () => {} } }, focus() {}, print() {} };
      const env = runUserscriptInSandbox({
        hostname: 'chatgpt.com',
        hostDoc: host.doc,
        openImpl: () => mockTab,
        gmOpenImpl: () => {},
      });

      const exportPromise = env.findMenu(/完整对话|Full/i).fn();
      await waitUntil(() => host.doc._shadowsCreated.length === 1);

      const sr = host.doc._shadowsCreated[0].sr;
      assert.equal(sr.querySelectorAll('[role="checkbox"]').length, 8);
      sr.querySelector('[data-cv-quick="last5"]').click();
      sr.querySelector('[data-ai-primary-action="1"]').click();

      await exportPromise;
      assert.equal(tabDom.doc.querySelectorAll('.ai-tb-row').length, 2);
      const moreBtn = tabDom.doc.querySelector('[data-ai-more-export="1"]');
      const moreMenu = tabDom.doc.querySelector('[data-ai-more-menu="1"]');
      assert.ok(moreBtn);
      assert.ok(moreMenu);
      assert.equal(moreMenu.querySelector('[data-ai-reasoning="omit"]'), null);
      const tabReasoningOmit = tabDom.doc.querySelector('.ai-tb-row [data-ai-reasoning="omit"]');
      assert.ok(tabReasoningOmit);
      tabReasoningOmit.click();
      assert.equal(tabDom.doc.getElementById('ai-pdf-print-root').getAttribute('data-ai-reasoning'), 'omit');
      const menuBtns = moreMenu.querySelectorAll('.ai-more-actions button').map((b) => b.textContent);
      assert.deepEqual(menuBtns, ['复制 Markdown', '保存到本地库', '下载 .md', '在 Obsidian 中打开', '复制为上下文']);
      const detachedMsgs = tabDom.doc.querySelectorAll('.ai-export-msg');
      assert.equal(detachedMsgs.length, 5);
      assert.ok(detachedMsgs[0].textContent.includes('第2轮回答'));
      assert.ok(detachedMsgs[4].textContent.includes('第4轮回答'));
      assert.equal(tabDom.doc.querySelector('[data-block-actions="true"]')?.outerHTML ?? null, null);
      assert.equal(tabDom.doc.querySelector('.turn-action-controls')?.outerHTML ?? null, null);
      assert.ok(tabDom.doc.querySelector('table'));
    }

    // Tier 2 popup-blocked fallback check
    {
      const host = buildVirtualizedChatGptHost();
      const openedUrls = [];
      const env = runUserscriptInSandbox({
        hostname: 'chatgpt.com',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: (url) => openedUrls.push(url),
      });

      const exportPromise = env.findMenu(/完整对话|Full/i).fn();
      await waitUntil(() => host.doc._shadowsCreated.length === 1);

      const sr = host.doc._shadowsCreated[0].sr;
      sr.querySelector('[data-cv-quick="onlyQ"]').click();
      sr.querySelector('[data-ai-primary-action="1"]').click();

      await exportPromise;
      assert.equal(openedUrls.length, 1);
      const html = env.blobUrls.get(openedUrls[0]);
      assert.ok(!/<script\b/i.test(html));
      assert.ok(html.includes('第1轮提问') && html.includes('第4轮提问'));
      assert.ok(!html.includes('第1轮回答') && !html.includes('第4轮回答'));
      assert.ok(html.includes(':root:has(#ai-d-compact:checked)'));
    }
  });

  it('Unified panel supports Alt+Shift+E toggle, Diagnostics/Rules tabs, and theme persistence', async () => {
    const host = buildVirtualizedChatGptHost();
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });

    // Open via Alt+Shift+E
    env.dispatchWindowKeydown({ altKey: true, shiftKey: true, code: 'KeyE', key: 'E' });
    await waitUntil(() => host.doc._shadowsCreated.length === 1);
    assert.equal(env.api.isPanelOpen(), true);

    const sr = host.doc._shadowsCreated[0].sr;
    // Switch theme to dark in Settings Popover
    sr.querySelector('[data-cv-settings-btn="1"]').click();
    sr.querySelector('[data-ai-theme="dark"]').click();
    assert.equal(env.gmStore.get('chatvault_ui_theme'), 'dark');
    assert.equal(sr.querySelector('.cv-mask').getAttribute('data-cv-theme'), 'dark');

    // Switch to Diagnostics tab and check metrics
    sr.querySelector('[data-cv-tab="diagnostics"]').click();
    assert.ok(sr.querySelector('[data-cv-view="diagnostics"]').textContent.includes('ChatGPT'));

    // Switch to Site Rules tab and save a valid custom rule
    sr.querySelector('[data-cv-tab="rules"]').click();
    sr.querySelector('[data-cv-rules-insert="1"]').click();
    sr.querySelector('[data-cv-rules-save="1"]').click();
    assert.ok(sr.querySelector('[data-cv-rules-status="1"]').textContent.includes('已保存'));
    assert.equal(env.lsTouched, false);

    // Toggle closed via Alt+Shift+E
    env.dispatchWindowKeydown({ altKey: true, shiftKey: true, code: 'KeyE', key: 'E' });
    assert.equal(env.api.isPanelOpen(), false);
    assert.equal(host.doc._shadowsCreated[0].host.isConnected, false);
  });

  it('Opt-in Safe Mode floating trigger mounts closed shadow pill on documentElement only when enabled', async () => {
    const host = buildVirtualizedChatGptHost();
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });

    assert.equal(host.doc._shadowsCreated.length, 0);
    env.dispatchWindowKeydown({ altKey: true, shiftKey: true, code: 'KeyE', key: 'E' });
    await waitUntil(() => host.doc._shadowsCreated.length === 1);

    const sr = host.doc._shadowsCreated[0].sr;
    const toggle = sr.querySelector('[data-cv-floating-toggle="1"]');
    assert.equal(toggle.getAttribute('aria-checked'), 'false');
    toggle.click();

    assert.equal(env.gmStore.get('chatvault_safe_floating_trigger'), true);
    assert.equal(host.doc._shadowsCreated.length, 2);
    assert.equal(host.doc._shadowsCreated[1].mode, 'closed');
    assert.equal(host.doc._shadowsCreated[1].host.id, 'chatvault-safe-pill-host');
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);

    // Toggle back OFF removes the pill cleanly
    toggle.click();
    assert.equal(env.gmStore.get('chatvault_safe_floating_trigger'), false);
    assert.equal(host.doc._shadowsCreated[1].host.isConnected, false);
    env.api.closeActivePanel();
  });

  it('Empty conversation opens unified panel with empty-state guidance instead of alert()', async () => {
    const { doc } = createMockDOM('ChatGPT - Empty');
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });

    const p = env.findMenu(/当前可见|Visible/i).fn();
    await waitUntil(() => doc._shadowsCreated.length === 1);

    const sr = doc._shadowsCreated[0].sr;
    assert.ok(sr.querySelector('[data-cv-empty="1"]'));
    env.api.closeActivePanel();
    await p;
  });

  it('DeepSeek non-safe-mode regression preserves inline mode while honoring global security baseline', () => {
    const host = buildDeepSeekHost();
    const env = runUserscriptInSandbox({
      hostname: 'chat.deepseek.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });

    assert.equal(env.api.SAFE_MODE, false);
    assert.equal(env.menuMap.size, 1);
    assert.equal(env.historyObj.pushState, env.origPushState);
    assert.equal(env.historyObj.replaceState, env.origReplaceState);
    assert.equal(env.lsTouched, false);
    assert.equal(env.observerCount, 1);
  });

  it('Top-right About button opens mutually exclusive popover with repo/email links, copy action, and Escape dismissal', async () => {
    const host = buildVirtualizedChatGptHost();
    let clipboardOut = '';
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
      clipboardWrite: async (txt) => { clipboardOut = txt; },
    });

    env.dispatchWindowKeydown({ altKey: true, shiftKey: true, code: 'KeyE', key: 'E' });
    await waitUntil(() => host.doc._shadowsCreated.length === 1);
    assert.equal(env.api.isPanelOpen(), true);

    const sr = host.doc._shadowsCreated[0].sr;
    const actions = sr.querySelector('.cv-header-actions');
    const actionBtns = actions.querySelectorAll('button');
    assert.equal(actionBtns.length, 3);
    assert.equal(actionBtns[0].getAttribute('data-cv-about-btn'), '1');
    assert.equal(actionBtns[1].getAttribute('data-cv-settings-btn'), '1');
    assert.equal(actionBtns[2].getAttribute('data-cv-close'), '1');

    const aboutBtn = actionBtns[0];
    const settingsBtn = actionBtns[1];
    const aboutPop = sr.querySelector('[data-cv-about-popover="1"]');
    const settingsPop = sr.querySelector('[data-cv-settings-popover="1"]');

    aboutBtn.click();
    assert.equal(aboutPop.classList.contains('cv-open'), true);
    assert.equal(aboutBtn.getAttribute('aria-expanded'), 'true');
    assert.ok(aboutPop.textContent.includes('v0.1.0'));
    assert.ok(aboutPop.textContent.includes('MIT License'));

    const repoLink = sr.querySelector('[data-cv-about-repo="1"]');
    assert.equal(repoLink.getAttribute('href'), 'https://github.com/dludream/ChatVault');
    assert.equal(repoLink.getAttribute('target'), '_blank');
    assert.equal(repoLink.getAttribute('rel'), 'noopener noreferrer');

    const issuesLink = sr.querySelector('[data-cv-about-issues="1"]');
    assert.equal(issuesLink.getAttribute('href'), 'https://github.com/dludream/ChatVault/issues');
    assert.equal(issuesLink.getAttribute('target'), '_blank');
    assert.equal(issuesLink.getAttribute('rel'), 'noopener noreferrer');

    const emailLink = sr.querySelector('[data-cv-about-email="1"]');
    assert.equal(emailLink.getAttribute('href'), 'mailto:admin@zhicuo.net');

    // Mutual exclusion with settings popover
    settingsBtn.click();
    assert.equal(aboutPop.classList.contains('cv-open'), false);
    assert.equal(aboutBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(settingsPop.classList.contains('cv-open'), true);

    aboutBtn.click();
    assert.equal(settingsPop.classList.contains('cv-open'), false);
    assert.equal(settingsBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(aboutPop.classList.contains('cv-open'), true);

    // Copy email without touching host document
    const copyEmailBtn = sr.querySelector('[data-cv-about-copy-email="1"]');
    copyEmailBtn.click();
    await waitUntil(() => clipboardOut === 'admin@zhicuo.net' && copyEmailBtn.textContent.includes('已复制'));
    assert.equal(copyEmailBtn.classList.contains('cv-about-copy-ok'), true);
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);
    assert.equal(env.lsTouched, false);

    // First Escape closes only the About popover; second Escape closes the panel
    env.dispatchDocumentKeydown({ key: 'Escape' });
    assert.equal(aboutPop.classList.contains('cv-open'), false);
    assert.equal(env.api.isPanelOpen(), true);

    env.dispatchDocumentKeydown({ key: 'Escape' });
    assert.equal(env.api.isPanelOpen(), false);
  });
});
