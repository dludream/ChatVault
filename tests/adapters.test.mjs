import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  callHook,
  parseCustomRulesJson,
  resolveSiteAdapter,
  validateAdapterContract,
} from '../src/core/adapters.js';
import { loadHtmlFixtureIntoMockDOM, runUserscriptInSandbox } from './mock-dom.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, 'fixtures');
const ADAPTERS_DIR = path.resolve(__dirname, '../src/adapters');

async function loadAllAdapters() {
  const files = fs.readdirSync(ADAPTERS_DIR).filter((f) => f.endsWith('.js')).sort();
  const list = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(ADAPTERS_DIR, file)).href);
    list.push({ file, adapter: mod.default });
  }
  return list;
}

describe('Site Adapter contract, fixtures, diagnostic skeleton, and Custom Site Rules', () => {
  it('validates all built-in adapters against the declarative contract and rejects invalid contracts', async () => {
    const loaded = await loadAllAdapters();
    assert.ok(loaded.length >= 5);

    for (const { file, adapter } of loaded) {
      const check = validateAdapterContract(adapter, { isCustomRule: false });
      assert.equal(check.valid, true, `${file} failed contract: ${check.errors.join('; ')}`);
      assert.equal(adapter.id + '.js', file);
    }

    const badMissing = validateAdapterContract({ id: 'bad', name: 'Bad', matches: ['https://a.com/*'], safeMode: false });
    assert.equal(badMissing.valid, false);
    assert.ok(badMissing.errors.some((e) => e.includes('transcriptSel')));

    const badWildcard = validateAdapterContract({
      id: 'bad2',
      name: 'Bad2',
      matches: ['*://*/*'],
      safeMode: false,
      transcriptSel: 'main',
      turnSel: 'article',
      unitSel: 'article',
      userSel: '.u',
      asstSel: '.a',
      guardSel: 'pre',
    });
    assert.equal(badWildcard.valid, false);

    const badCss = validateAdapterContract({
      id: 'bad3',
      name: 'Bad3',
      matches: ['https://example.com/*'],
      safeMode: false,
      transcriptSel: 'main',
      turnSel: 'article',
      unitSel: 'article',
      userSel: '.u',
      asstSel: '.a',
      guardSel: 'pre',
      extraPrintCss: 'body{}</style><script>alert(1)</script>',
    });
    assert.equal(badCss.valid, false);
  });

  it('isolates throwing adapter hooks via callHook without crashing', () => {
    const errors = [];
    const origWarn = console.warn;
    console.warn = (...args) => errors.push(args.join(' '));
    try {
      const hooks = {
        extractModel() {
          throw new Error('boom');
        },
      };
      const val = callHook(hooks, 'extractModel', 'fallback-model', {});
      assert.equal(val, 'fallback-model');
      assert.equal(errors.length, 1);
      assert.ok(errors[0].includes('extractModel'));
    } finally {
      console.warn = origWarn;
    }
  });

  it('resolves and regresses ChatGPT, DeepSeek, Gemini, and Claude offline HTML fixtures', async () => {
    // ChatGPT
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'chatgpt-virtualized.html'));
      const env = runUserscriptInSandbox({
        hostname: 'chatgpt.com',
        href: 'https://chatgpt.com/c/11111111-1111-4111-8111-111111111111',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
      });
      assert.equal(env.api.SITE_KEY, 'chatgpt');
      assert.equal(env.api.SAFE_MODE, true);
      assert.equal(env.api.safeExtractConversationId(env.api.SITE.hooks, 'https://chatgpt.com/c/abc-123', host.doc), 'abc-123');
      const { turns } = env.api.readTurns();
      assert.equal(turns.length, 2);
      const clone = turns[0].el.cloneNode(true);
      env.api.cleanClone(clone);
      assert.equal(clone.querySelector('.turn-action-controls'), null);
      assert.equal(clone.querySelector('[data-block-actions="true"]'), null);
      const md = env.api.domToMarkdown(clone);
      assert.ok(md.includes('指数、对数比较大小'));
    }

    // DeepSeek
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'deepseek.html'));
      const env = runUserscriptInSandbox({
        hostname: 'chat.deepseek.com',
        href: 'https://chat.deepseek.com/a/chat/s/ds-conv-42',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
      });
      assert.equal(env.api.SITE_KEY, 'deepseek');
      assert.equal(env.api.SAFE_MODE, false);
      assert.equal(env.api.safeExtractConversationId(env.api.SITE.hooks, 'https://chat.deepseek.com/a/chat/s/ds-conv-42', host.doc), 'ds-conv-42');
      const { turns } = env.api.readTurns();
      assert.equal(turns.length, 2);
      assert.equal(env.api.roleOf(turns[0].el), 'user');
      assert.equal(env.api.roleOf(turns[1].el), 'assistant');
      const clone = turns[1].el.cloneNode(true);
      env.api.cleanClone(clone);
      const md = env.api.domToMarkdown(clone);
      assert.ok(md.includes('def lower_bound'));
      assert.ok(md.includes('left < right'));
    }

    // Gemini
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'gemini.html'));
      const env = runUserscriptInSandbox({
        hostname: 'gemini.google.com',
        href: 'https://gemini.google.com/app/gem-999',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
      });
      assert.equal(env.api.SITE_KEY, 'gemini');
      assert.equal(env.api.SAFE_MODE, false);
      assert.equal(env.api.safeExtractConversationId(env.api.SITE.hooks, 'https://gemini.google.com/app/gem-999', host.doc), 'gem-999');
      const { turns } = env.api.readTurns();
      assert.equal(turns.length, 1);
      const units = env.api.unitsOf(turns[0].el, turns[0].id);
      assert.equal(units.length, 2);
      assert.equal(env.api.roleOf(units[0].el), 'user');
      assert.equal(env.api.roleOf(units[1].el), 'assistant');
      const clone = turns[0].el.cloneNode(true);
      env.api.cleanClone(clone);
      assert.equal(clone.querySelector('message-actions'), null);
      const md = env.api.domToMarkdown(clone);
      assert.ok(md.includes('conditional types distribute'));
      // 检查最终导出内容，避免识别出两个角色却只保留提问。
      units[1].el._rectFn = () => ({ width: 0, height: 0, top: 0 });
      const items = await env.api.collect(null, { aborted: false });
      const store = new Map(items.map(item => [item.id, item]));
      const entries = env.api.listEntries(store);
      assert.deepEqual([...entries.map(e => e.role)], ['user', 'assistant']);
      const { mdText } = env.api.prepareMarkdownExport(store, new Set(entries.map(e => e.key)), entries);
      assert.ok(mdText.includes('conditional types distribute'));
      assert.ok(mdText.includes('distributes over union members'));
      // 忽略思考时，PDF 和 Markdown 都必须保留同一容器里的最终回答。
      const selected = new Set(entries.map(e => e.key));
      const pdf = env.api.buildRoot(store, selected, 'compact', 'omit');
      assert.ok(pdf.textContent.includes('conditional types distribute'));
      assert.ok(pdf.textContent.includes('distributes over union members'));
      assert.ok(!pdf.textContent.includes('Recall naked'));
      const omitted = env.api.prepareMarkdownExport(store, selected, entries, { reasoningMode: 'omit' });
      assert.ok(omitted.mdText.includes('distributes over union members'));
      assert.ok(!omitted.mdText.includes('Recall naked'));

      // 正文也不可见时，即使操作栏有尺寸也不应导出回复。
      units[1].el.querySelector('message-content')._rectFn = units[1].el._rectFn;
      const hiddenItems = await env.api.collect(null, { aborted: false });
      const hiddenEntries = env.api.listEntries(new Map(hiddenItems.map(item => [item.id, item])));
      assert.deepEqual([...hiddenEntries.map(e => e.role)], ['user']);
    }

    // Claude
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'claude.html'));
      const env = runUserscriptInSandbox({
        hostname: 'claude.ai',
        href: 'https://claude.ai/chat/claude-777',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
      });
      assert.equal(env.api.SITE_KEY, 'claude');
      assert.equal(env.api.SAFE_MODE, false);
      assert.equal(env.api.safeExtractConversationId(env.api.SITE.hooks, 'https://claude.ai/chat/claude-777', host.doc), 'claude-777');
      assert.equal(env.api.safeExtractModel(env.api.SITE.hooks, host.doc), 'Claude 3.7 Sonnet');
      const { turns } = env.api.readTurns();
      assert.equal(turns.length, 2);
      const clone = turns[1].el.cloneNode(true);
      env.api.cleanClone(clone);
      assert.equal(clone.querySelector('[data-testid="action-bar-copy"]'), null);
      const md = env.api.domToMarkdown(clone);
      assert.ok(md.includes('```sql'));
      assert.ok(md.includes('running_total'));
    }
  });

  it('captures Claude CDS + Rocksteady turns, skips user/code copy buttons, and guards against duplicate turn IDs', async () => {
    // Test 1: Live Claude CDS DOM
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'claude-cds.html'));
      const env = runUserscriptInSandbox({
        hostname: 'claude.ai',
        href: 'https://claude.ai/chat/bdad349a-8b5f-453a-947b-8c5256513a23',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
      });

      assert.equal(env.api.SITE_KEY, 'claude');
      assert.equal(env.api.safeExtractConversationId(env.api.SITE.hooks, 'https://claude.ai/chat/bdad349a-8b5f-453a-947b-8c5256513a23', host.doc), 'bdad349a-8b5f-453a-947b-8c5256513a23');
      assert.equal(env.api.safeExtractModel(env.api.SITE.hooks, host.doc), 'Sonnet 5.5 中等');

      const { turns, stable } = env.api.readTurns();
      assert.equal(turns.length, 4);
      assert.equal(stable, true);
      assert.equal(new Set(turns.map((t) => t.id)).size, 4);
      assert.ok(!turns.some((t) => t.id === 'transcript-row'));
      assert.deepEqual([...turns.map((t) => env.api.roleOf(t.el))], ['user', 'assistant', 'user', 'assistant']);

      const copyBtns = [...host.doc.querySelectorAll('button[aria-label="复制"]')];
      // 2 user action bars + 1 code block + 2 assistant action bars + 1 aside panel (outside active scope)
      const inScopeCopies = copyBtns.filter((b) => !b.closest('aside'));
      assert.equal(inScopeCopies.length, 5);
      const statusesBefore = inScopeCopies.map((b) => env.api.classifyCopyButton(b));
      assert.deepEqual(statusesBefore, ['skip:user', 'ready', 'skip:user', 'skip:code-or-block', 'ready']);

      env.api.injectButtons();
      const injected = host.doc.querySelectorAll('[data-ai-pdf-btn="1"]');
      assert.equal(injected.length, 2);
      assert.equal(host.doc.querySelectorAll('[data-cds="UserMessage"] [data-ai-pdf-btn="1"]').length, 0);
      assert.equal(host.doc.querySelectorAll('.code-block-wrapper [data-ai-pdf-btn="1"]').length, 0);
      assert.deepEqual(inScopeCopies.map((b) => env.api.classifyCopyButton(b)), ['skip:user', 'injected', 'skip:user', 'skip:code-or-block', 'injected']);
      injected.forEach((btn) => {
        assert.equal(btn.hasAttribute('data-action'), false);
        assert.equal(btn.hasAttribute('data-tip'), false);
        assert.equal(btn.querySelectorAll('svg').length, 1);
        assert.equal(btn.querySelector('.cds-icon-copy'), null);
        assert.equal(btn.children.length, 1);
        assert.equal(btn.querySelector('svg').getAttribute('width'), '16');
        assert.equal(btn.querySelector('svg').getAttribute('height'), '16');
      });

      const collected = await env.api.collect(null, { aborted: false });
      assert.equal(collected.length, 4);
      const storeMap = new Map(collected.map((s) => [s.id, s]));
      const entries = env.api.listEntries(storeMap);
      assert.equal(entries.length, 4);
      assert.deepEqual([...entries.map((e) => e.role)], ['user', 'assistant', 'user', 'assistant']);

      const { mdText } = env.api.prepareMarkdownExport(storeMap, new Set(entries.map((e) => e.key)), entries);
      assert.ok(mdText.includes('什么是安全边际？'));
      assert.ok(mdText.includes('缓冲估值误差与市场波动'));
      assert.ok(mdText.includes('生成JSON渲染知识图谱'));
      assert.ok(mdText.includes('```json'));
      assert.ok(mdText.includes('"label":"护城河"'));

      const clone = turns[3].el.cloneNode(true);
      env.api.cleanClone(clone);
      assert.equal(clone.querySelector('[data-testid="action-bar-copy"]'), null);
      assert.equal(clone.querySelector('[data-testid="message-actions"]'), null);

      const singleItems = await env.api.collectSingleTurn(injected[1]);
      assert.equal(singleItems.length, 2);
      const singleMap = new Map(singleItems.map((s) => [s.id, s]));
      const singleEntries = env.api.listEntries(singleMap);
      assert.deepEqual([...singleEntries.map((e) => e.role)], ['user', 'assistant']);
      assert.ok(singleEntries[0].fullText.includes('生成json渲染知识图谱'));
      assert.ok(singleEntries[1].fullText.includes('下面是用于渲染知识图谱的'));
    }

    // Test 2: Duplicate turn ID guard in readTurns() when turnSel matches identical data-testid without getTurnId hook
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'claude-cds.html'));
      const customRule = {
        id: 'claude-dup-test',
        name: 'ClaudeDupTest',
        matches: ['https://claude.example.com/*'],
        safeMode: false,
        transcriptSel: '[data-testid="transcript-list"], main',
        turnSel: '[data-testid="transcript-row"]',
        unitSel: '[data-cds="UserMessage"], [data-cds="AssistantMessage"]',
        userSel: '[data-cds="UserMessage"]',
        asstSel: '[data-cds="AssistantMessage"]',
        guardSel: 'pre, code',
      };
      const env = runUserscriptInSandbox({
        hostname: 'claude.example.com',
        href: 'https://claude.example.com/chat/dup-1',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
        initialGmStore: {
          chatvault_custom_site_rules: JSON.stringify([customRule]),
        },
      });
      const { turns, stable } = env.api.readTurns();
      assert.equal(turns.length, 4);
      assert.equal(stable, false);
      assert.deepEqual([...turns.map((t) => t.id)], ['turn#0', 'turn#1', 'turn#2', 'turn#3']);
      const collected = await env.api.collect(null, { aborted: false });
      assert.equal(collected.length, 4);
    }
  });

  it('captures WorkBuddy virtualized conversations, preserves artifacts/file chips, handles reasoning modes, and builds real-title PDFs', async () => {
    const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'workbuddy.html'));
    const env = runUserscriptInSandbox({
      hostname: 'www.workbuddy.cn',
      href: 'https://www.workbuddy.cn/app/conversation/2123609088559280128',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });

    assert.equal(env.api.SITE_KEY, 'workbuddy');
    assert.equal(env.api.SAFE_MODE, false);

    // Metadata extraction (URL conversation_id, session title != static "WorkBuddy", latest model)
    assert.equal(
      env.api.safeExtractConversationId(env.api.SITE.hooks, 'https://www.workbuddy.cn/app/conversation/2123609088559280128', host.doc),
      '2123609088559280128'
    );
    assert.equal(env.api.safeExtractTitle(env.api.SITE.hooks, host.doc, 'WorkBuddy'), '架构评审与产物交付');
    assert.equal(env.api.safeExtractModel(env.api.SITE.hooks, host.doc), 'claude-sonnet-4-5-20250929-thinking');

    // Virtualized turns & role resolution
    const { turns, stable } = env.api.readTurns();
    assert.equal(turns.length, 4);
    assert.equal(stable, true);
    assert.deepEqual([...turns.map((t) => t.id)], ['wb-u-1', 'wb-a-1', 'wb-u-2', 'wb-a-2']);
    assert.deepEqual([...turns.map((t) => env.api.roleOf(t.el))], ['user', 'assistant', 'user', 'assistant']);

    // Turn Trigger injection (skips user hover copy & code copy, handles >60-char feedback row)
    env.api.injectButtons();
    const injected = host.doc.querySelectorAll('[data-ai-pdf-btn="1"]');
    assert.equal(injected.length, 2);
    assert.equal(host.doc.querySelectorAll('.cr-frame--right [data-ai-pdf-btn="1"]').length, 0);
    assert.equal(host.doc.querySelectorAll('.cr-code-like-box [data-ai-pdf-btn="1"]').length, 0);

    // Single-turn capture pairs preceding user message with assistant reply
    const singleItems = await env.api.collectSingleTurn(injected[0]);
    assert.equal(singleItems.length, 2);
    const singleMap = new Map(singleItems.map((s) => [s.id, s]));
    const singleEntries = env.api.listEntries(singleMap);
    assert.deepEqual([...singleEntries.map((e) => e.role)], ['user', 'assistant']);

    // Full capture & collapsed thinking detection
    const collected = await env.api.collect(null, { aborted: false });
    assert.equal(collected.length, 4);
    const storeMap = new Map(collected.map((s) => [s.id, s]));
    const entries = env.api.listEntries(storeMap);
    assert.equal(entries.length, 4);
    assert.equal(env.api.detectCollapsedThinking(storeMap), 1);

    const allKeys = new Set(entries.map((e) => e.key));

    // Markdown export with Reasoning Mode = collapsed (default)
    const { mdText: mdCollapsed, filename } = env.api.prepareMarkdownExport(storeMap, allKeys, entries, {
      reasoningMode: 'collapsed',
      preset: 'standard',
    });
    assert.ok(filename.includes('_workbuddy_'));
    assert.ok(filename.endsWith('_21236090.md'));
    assert.ok(mdCollapsed.includes('source: workbuddy'));
    assert.ok(mdCollapsed.includes('title: 架构评审与产物交付'));
    assert.ok(mdCollapsed.includes('model: claude-sonnet-4-5-20250929-thinking'));
    assert.ok(mdCollapsed.includes('`@设计草案.pdf`'));
    assert.ok(mdCollapsed.includes('```sh\nnpm run verify:split\n```'));
    assert.ok(mdCollapsed.includes('| 风险项 | 缓解策略 |'));
    assert.ok(mdCollapsed.includes('> 📎 **产物**: 架构方案.epub (EPUB · 1.2 MB)'));
    assert.ok(mdCollapsed.includes('<details>\n<summary>思考过程</summary>'));
    assert.ok(mdCollapsed.includes('需要先核对双写开关与监控指标基线'));
    assert.ok(mdCollapsed.includes('cat canary-checklist.yaml'));
    // Collapsed process header & chrome stripped
    assert.ok(!mdCollapsed.includes('已完成 18s'));
    assert.ok(!mdCollapsed.includes('折叠态内部推理占位'));
    assert.ok(!mdCollapsed.includes('已完成 24s'));
    assert.ok(!mdCollapsed.includes('查看所有产物'));
    assert.ok(!mdCollapsed.includes('共消耗'));
    assert.ok(!mdCollapsed.includes('10:01'));
    assert.ok(!mdCollapsed.includes('2026-12-28 10:04:12'));

    // Reasoning Mode = expanded vs omit
    const { mdText: mdExpanded } = env.api.prepareMarkdownExport(storeMap, allKeys, entries, {
      reasoningMode: 'expanded',
      preset: 'standard',
    });
    assert.ok(mdExpanded.includes('> **思考过程**'));
    assert.ok(mdExpanded.includes('需要先核对双写开关与监控指标基线'));

    const { mdText: mdOmit } = env.api.prepareMarkdownExport(storeMap, allKeys, entries, {
      reasoningMode: 'omit',
      preset: 'standard',
    });
    assert.ok(!mdOmit.includes('需要先核对双写开关与监控指标基线'));
    assert.ok(!mdOmit.includes('cat canary-checklist.yaml'));
    assert.ok(mdOmit.includes('灰度阶段请依次核验双写一致率'));

    // Context Packet strips thinking & chrome while keeping artifact/file hints
    const ctxXml = env.api.buildContextPacketFromStore(storeMap, allKeys, entries);
    assert.ok(ctxXml.startsWith('<conversation source="workbuddy" title="架构评审与产物交付"'));
    assert.ok(ctxXml.includes('@设计草案.pdf'));
    assert.ok(ctxXml.includes('[产物: 架构方案.epub]'));
    assert.ok(!ctxXml.includes('需要先核对双写开关与监控指标基线'));
    assert.ok(!ctxXml.includes('cat canary-checklist.yaml'));
    assert.ok(!ctxXml.includes('查看所有产物'));

    // Print Frame root uses real session title, forces light theme tokens, keeps static artifact card, strips actions & chrome
    const printRoot = env.api.buildRoot(storeMap, allKeys, 'standard');
    assert.ok(printRoot.textContent.includes('架构评审与产物交付'));
    assert.ok(printRoot.querySelector('.artifact-slot-panel__card'));
    assert.equal(printRoot.querySelector('.artifact-slot-panel__actions'), null);
    assert.equal(printRoot.querySelector('.conversation-finished-footer__feedback'), null);
    assert.equal(printRoot.querySelector('.cr-agent__header'), null);
    assert.equal(printRoot.querySelector('.cr-toolbar'), null);
    const turnNodes = printRoot.querySelectorAll('.cr-document__virtual-item');
    assert.equal(turnNodes.length, 4);
    turnNodes.forEach((node) => {
      assert.equal(node.classList.contains('cr-theme'), true);
      assert.equal(node.getAttribute('data-cr-theme'), 'light');
    });
    assert.ok(env.api.SITE.extraPrintCss.includes('.cr-theme[data-cr-theme="light"]'));
    assert.ok(env.api.SITE.extraPrintCss.includes('.cr-markdown'));
    assert.ok(env.api.SITE.extraPrintCss.includes('.cr-table-block th'));
    assert.ok(env.api.SITE.extraPrintCss.includes('.cr-code-like-box'));
  });

  it('generates a ready-to-paste Site Adapter skeleton and Custom Site Rule JSON in dumpDebug() on unlisted sites', () => {
    const capturedLogs = [];
    const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'unlisted-chat.html'));
    const env = runUserscriptInSandbox({
      hostname: 'intranet-chat.internal',
      href: 'https://intranet-chat.internal/chat/ic-session-01',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
      consoleImpl: {
        ...console,
        group: (...args) => capturedLogs.push(args.join(' ')),
        log: (...args) => capturedLogs.push(args.join(' ')),
        groupEnd: () => {},
      },
    });

    assert.equal(env.api.SITE_KEY, 'generic');
    const report = env.api.dumpDebug();

    assert.ok(capturedLogs.some((line) => line.includes('[ChatVault] Diagnostic Report')));
    assert.ok(report && report.skeleton);
    assert.equal(report.skeleton.rule.id, 'intranet-chat');
    assert.deepEqual([...report.skeleton.rule.matches], ['https://intranet-chat.internal/*']);
    assert.ok(report.skeleton.rule.turnSel === '[data-turn-id]' || report.skeleton.rule.turnSel.includes('.ic-turn-card'));
    assert.ok(report.skeleton.adapterCode.includes('export default adapter;'));
    assert.ok(!report.skeleton.adapterCode.includes('.match(//'));

    // Execute generated Site Adapter skeleton and verify contract compliance
    const executableBody = report.skeleton.adapterCode.replace(/\bexport\s+default\s+adapter;\s*$/, 'return adapter;');
    const generatedAdapter = new Function(executableBody)();
    const skeletonCheck = validateAdapterContract(generatedAdapter, { isCustomRule: false });
    assert.equal(skeletonCheck.valid, true, skeletonCheck.errors.join('; '));

    const parsed = parseCustomRulesJson(report.skeleton.ruleJson);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.rules.length, 1);
  });

  it('applies runtime Custom Site Rules from GM storage and manages them inside a closed Shadow DOM modal', () => {
    const customRule = {
      id: 'intranet-chat',
      name: 'IntranetChat',
      matches: ['https://intranet-chat.internal/*'],
      safeMode: false,
      transcriptSel: '.ic-workspace, main',
      turnSel: '.ic-turn-card',
      unitSel: '.ic-msg-user, .ic-msg-assistant',
      userSel: '.ic-msg-user',
      asstSel: '.ic-msg-assistant',
      guardSel: 'pre, code, .markdown',
    };

    // Pre-seeded Custom Site Rule overrides generic on unlisted site
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'unlisted-chat.html'));
      const env = runUserscriptInSandbox({
        hostname: 'intranet-chat.internal',
        href: 'https://intranet-chat.internal/chat/ic-session-01',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
        initialGmStore: {
          chatvault_custom_site_rules: JSON.stringify([customRule]),
        },
      });

      assert.equal(env.api.SITE_KEY, 'intranet-chat');
      assert.equal(env.api.SITE.isCustomRule, true);
      const { turns } = env.api.readTurns();
      assert.equal(turns.length, 2);
      const units = env.api.unitsOf(turns[0].el, turns[0].id);
      assert.equal(units.length, 2);
      assert.equal(env.api.roleOf(units[0].el), 'user');
      assert.equal(env.api.roleOf(units[1].el), 'assistant');
      const md = env.api.domToMarkdown(units[1].el.cloneNode(true));
      assert.ok(md.includes('跨库事务一致性'));
    }

    // Closed Shadow DOM Custom Site Rules editor tab preserves Safe Mode isolation
    {
      const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'chatgpt-virtualized.html'));
      const env = runUserscriptInSandbox({
        hostname: 'chatgpt.com',
        href: 'https://chatgpt.com/c/test-modal',
        hostDoc: host.doc,
        openImpl: () => null,
        gmOpenImpl: () => {},
      });

      env.findMenu(/当前可见|Visible/i).fn();

      assert.equal(host.doc._shadowsCreated.length, 1);
      assert.equal(host.doc._shadowsCreated[0].mode, 'closed');
      assert.equal(host.doc._shadowsCreated[0].host.shadowRoot, undefined);
      assert.deepEqual(host.doc._bodyOrHeadAppends, []);
      assert.equal(env.lsTouched, false);

      const sr = host.doc._shadowsCreated[0].sr;
      sr.querySelector('[data-cv-tab="rules"]').click();
      const textarea = sr.querySelector('[data-cv-rules-editor="1"]');
      const insertBtn = sr.querySelector('[data-cv-rules-insert="1"]');
      const saveBtn = sr.querySelector('[data-cv-rules-save="1"]');
      const closeBtn = sr.querySelector('[data-cv-close="1"]');

      // Invalid JSON fails inline without corrupting GM store
      textarea.value = '{not valid json';
      saveBtn.click();
      assert.equal(env.gmStore.has('chatvault_custom_site_rules'), false);

      // Insert skeleton then save valid JSON
      textarea.value = '[]';
      insertBtn.click();
      assert.ok(textarea.value.includes('"id": "chatgpt"'));
      saveBtn.click();
      assert.ok(env.gmStore.has('chatvault_custom_site_rules'));
      const saved = JSON.parse(env.gmStore.get('chatvault_custom_site_rules'));
      assert.equal(saved.length, 1);
      assert.equal(saved[0].id, 'chatgpt');

      closeBtn.click();
      assert.equal(host.doc._shadowsCreated[0].host.isConnected, false);
    }

    // resolveSiteAdapter prioritizes custom rule over built-in generic
    const resolved = resolveSiteAdapter(
      [{ id: 'generic', matches: ['https://kimi.moonshot.cn/*'] }],
      [customRule],
      'https://intranet-chat.internal/chat/1',
      'intranet-chat.internal'
    );
    assert.equal(resolved.id, 'intranet-chat');
  });
});
