import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildContextPacket,
  buildDeterministicFilename,
  formatConversationMarkdown,
  mergeProtectiveFrontmatter,
  openInObsidianWithGuard,
  parseFrontmatter,
  saveNoteToLocalVault,
  serializeFrontmatter,
} from '../src/core/knowledge-export.js';
import {
  buildVirtualizedChatGptHost,
  createMockDOM,
  loadHtmlFixtureIntoMockDOM,
  runUserscriptInSandbox,
} from './mock-dom.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, 'fixtures');

async function waitUntil(pred, timeoutMs = 3000) {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitUntil timed out');
    await new Promise((r) => setTimeout(r, 30));
  }
}

function createMockVaultDir(initialFiles = {}) {
  const files = new Map(Object.entries(initialFiles));
  const dirHandle = {
    async *values() {
      for (const [name, content] of files.entries()) {
        yield {
          kind: 'file',
          name,
          async getFile() {
            return { async text() { return content; } };
          },
        };
      }
    },
    async getFileHandle(name, opts = {}) {
      if (!files.has(name) && !opts.create) {
        const err = new Error('Not found');
        err.name = 'NotFoundError';
        throw err;
      }
      return {
        async getFile() {
          return { async text() { return files.get(name) || ''; } };
        },
        async createWritable() {
          let buf = '';
          return {
            async write(chunk) { buf += String(chunk); },
            async close() { files.set(name, buf); },
          };
        },
      };
    },
  };
  return { dirHandle, files };
}

describe('Phase 2 Knowledge-Base Export, Reasoning, Vault Merge, & Context Packet', () => {
  it('generates deterministic filenames with conversation_id and fallback hash without it', () => {
    const withId = buildDeterministicFilename({
      title: 'Binary Search: Edge Cases?',
      source: 'deepseek',
      conversationId: 'conv-1234567890',
      exportedAt: '2026-12-28T10:00:00',
    });
    assert.equal(withId, '2026-12-28_deepseek_Binary-Search-Edge-Cases_conv-123.md');

    const noIdA = buildDeterministicFilename({
      title: 'Math Review',
      source: 'chatgpt',
      firstTurnText: 'First turn prompt',
      exportedAt: '2026-12-28T09:00:00',
    });
    const noIdB = buildDeterministicFilename({
      title: 'Math Review',
      source: 'chatgpt',
      firstTurnText: 'First turn prompt',
      exportedAt: '2026-12-28T23:59:59',
    });
    assert.equal(noIdA, noIdB);
    assert.match(noIdA, /^2026-12-28_chatgpt_Math-Review_[0-9a-f]{8}\.md$/);
  });

  it('serializes, parses, and protectively merges YAML Conversation Frontmatter', () => {
    const existing = [
      '---',
      'title: "Old Title: Draft"',
      'source: chatgpt',
      'model: gpt-4o',
      'conversation_id: conv-999',
      'url: "https://chatgpt.com/c/conv-999"',
      'exported_at: "2026-12-01T00:00:00.000Z"',
      'turns: 2',
      'tags:',
      '  - math',
      '  - review-needed',
      'status: evergreen',
      'rating: 5',
      'related:',
      '  - "[[Linear Algebra]]"',
      '---',
      '',
      'Old body',
    ].join('\n');

    const incoming = [
      serializeFrontmatter({
        title: 'Updated Title: Final',
        source: 'chatgpt',
        model: 'gpt-4o',
        conversationId: 'conv-999',
        url: 'https://chatgpt.com/c/conv-999',
        exportedAt: '2026-12-28T12:00:00.000Z',
        turns: 4,
        tags: ['exam'],
      }),
      '',
      '# Updated Title: Final',
      '',
      'New body content.',
    ].join('\n');

    const merged = mergeProtectiveFrontmatter(existing, incoming);
    const parsed = parseFrontmatter(merged);
    assert.equal(parsed.hasFrontmatter, true);
    assert.equal(parsed.data.title, 'Updated Title: Final');
    assert.equal(parsed.data.turns, 4);
    assert.equal(parsed.data.exported_at, '2026-12-28T12:00:00.000Z');
    assert.deepEqual(parsed.data.tags, ['math', 'review-needed', 'exam']);
    assert.ok(parsed.customEntries.some((b) => b.includes('status: evergreen')));
    assert.ok(parsed.customEntries.some((b) => b.includes('rating: 5')));
    assert.ok(parsed.customEntries.some((b) => b.includes('[[Linear Algebra]]')));
    assert.ok(parsed.body.includes('New body content.'));
  });

  it('formats all four Export Presets (standard, obsidian, logseq, notion) and unifies host/detached Markdown', () => {
    const turns = [
      { idx: 1, role: 'user', roleLabel: 'You', bodyMd: 'Explain binary search.' },
      { idx: 2, role: 'assistant', roleLabel: 'DeepSeek', bodyMd: '> [!note]- Thinking\n> Check loop invariant.\n\nUse `l < r`.' },
    ];
    const meta = {
      title: 'Binary Search',
      source: 'deepseek',
      model: 'deepseek-reasoner',
      conversationId: 'ds-1',
      url: 'https://chat.deepseek.com/a/chat/s/ds-1',
      exportedAt: '2026-12-28T12:00:00.000Z',
      tags: ['algo', 'search'],
    };

    const mdStd = formatConversationMarkdown(turns, meta, { preset: 'standard' });
    assert.ok(mdStd.startsWith('---\n'));
    assert.ok(mdStd.includes('## 🙋‍♂️ You (#1)'));
    assert.ok(mdStd.includes('## 🤖 DeepSeek (#2)'));

    const mdObs = formatConversationMarkdown(turns, meta, { preset: 'obsidian' });
    assert.ok(mdObs.includes('> [!question] You (#1)\n> Explain binary search.'));
    assert.ok(mdObs.includes('## 🤖 DeepSeek (#2)'));

    const mdLog = formatConversationMarkdown(turns, meta, { preset: 'logseq' });
    assert.ok(mdLog.includes('source:: deepseek'));
    assert.ok(mdLog.includes('tags:: #[[algo]], #[[search]]'));
    assert.ok(mdLog.includes('- **You** (#1)\n  Explain binary search.'));

    const mdNot = formatConversationMarkdown(turns, meta, { preset: 'notion' });
    assert.ok(mdNot.includes('### You (#1)'));
    assert.ok(mdNot.includes('deepseek · deepseek-reasoner'));

    // Host vs Detached parity in sandbox on DeepSeek fixture
    const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'deepseek.html'));
    const env = runUserscriptInSandbox({
      hostname: 'chat.deepseek.com',
      href: 'https://chat.deepseek.com/a/chat/s/ds-1',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });
    const { turns: domTurns } = env.api.readTurns();
    const storeMap = new Map(domTurns.map((t) => [t.id, { id: t.id, clone: t.el.cloneNode(true) }]));
    const selected = new Set([...storeMap.keys()].map((k) => `${k}#0`));
    const hostOut = env.api.buildMarkdown(storeMap, selected, [], {
      preset: 'obsidian',
      reasoningMode: 'collapsed',
      tags: ['ds'],
      meta,
    });
    const detachedItems = domTurns.map((t, i) => ({
      idx: i + 1,
      key: `${t.id}#0`,
      role: env.api.roleOf(t.el),
      roleLabel: env.api.roleOf(t.el) === 'user' ? '提问' : 'DeepSeek',
      unitEl: t.el.cloneNode(true),
    }));
    const detachedOut = env.api.assembleDetachedMarkdown(detachedItems, selected, {
      preset: 'obsidian',
      reasoningMode: 'collapsed',
      tags: ['ds'],
      meta,
    });
    assert.equal(hostOut, detachedOut);
  });

  it('handles Reasoning Mode (collapsed, expanded, omit) on rendered DOM without synthetic clicks', () => {
    const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'deepseek.html'));
    const env = runUserscriptInSandbox({
      hostname: 'chat.deepseek.com',
      href: 'https://chat.deepseek.com/a/chat/s/ds-42',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });
    const asstEl = env.api.readTurns().turns[1].el;

    const obsCollapsed = env.api.domToMarkdown(asstEl, { preset: 'obsidian', reasoningMode: 'collapsed' });
    assert.ok(obsCollapsed.includes('> [!note]- '));
    assert.ok(obsCollapsed.includes('先比较区间长度与循环不变量'));

    const stdCollapsed = env.api.domToMarkdown(asstEl, { preset: 'standard', reasoningMode: 'collapsed' });
    assert.ok(stdCollapsed.includes('<details>'));

    const obsExpanded = env.api.domToMarkdown(asstEl, { preset: 'obsidian', reasoningMode: 'expanded' });
    assert.ok(obsExpanded.includes('> [!note] '));
    assert.ok(!obsExpanded.includes('[!note]-'));

    const omitted = env.api.domToMarkdown(asstEl, { preset: 'obsidian', reasoningMode: 'omit' });
    assert.ok(!omitted.includes('先比较区间长度与循环不变量'));
    assert.ok(omitted.includes('lower_bound'));

    // Context Packet & Print Frame respect global Reasoning Mode
    const dsTurns = env.api.readTurns().turns;
    const dsStore = new Map(dsTurns.map((t) => [t.id, { id: t.id, clone: t.el.cloneNode(true) }]));
    const dsSel = new Set([...dsStore.keys()].map((k) => `${k}#0`));

    const ctxCollapsed = env.api.buildContextPacketFromStore(dsStore, dsSel, [], { reasoningMode: 'collapsed' });
    const ctxOmit = env.api.buildContextPacketFromStore(dsStore, dsSel, [], { reasoningMode: 'omit' });
    const ctxExpanded = env.api.buildContextPacketFromStore(dsStore, dsSel, [], { reasoningMode: 'expanded' });
    assert.ok(!ctxCollapsed.includes('先比较区间长度与循环不变量'));
    assert.ok(!ctxOmit.includes('先比较区间长度与循环不变量'));
    assert.ok(ctxExpanded.includes('<thinking>'));
    assert.ok(ctxExpanded.includes('先比较区间长度与循环不变量'));

    const printCollapsed = env.api.buildRoot(dsStore, dsSel, 'standard', 'collapsed');
    const printOmit = env.api.buildRoot(dsStore, dsSel, 'standard', 'omit');
    assert.ok(printCollapsed.querySelector('.ds-think-content'));
    assert.equal(printOmit.querySelector('.ds-think-content'), null);
    assert.equal(printOmit.querySelector('[data-ai-thinking="1"]'), null);

    // Native <details> thinking block toggles open/closed/removed across modes
    const detailsTurn = dsTurns[1].el.cloneNode(true);
    const det = host.doc.createElement('details');
    det.setAttribute('open', '');
    const sum = host.doc.createElement('summary');
    sum.textContent = '思考过程';
    det.append(sum, host.doc.createTextNode ? host.doc.createTextNode('内部推导') : '内部推导');
    detailsTurn.appendChild(det);
    const detStore = new Map([[dsTurns[1].id, { id: dsTurns[1].id, clone: detailsTurn }]]);
    const detSel = new Set([`${dsTurns[1].id}#0`]);
    const detCollapsedRoot = env.api.buildRoot(detStore, detSel, 'standard', 'collapsed');
    const detExpandedRoot = env.api.buildRoot(detStore, detSel, 'standard', 'expanded');
    const detOmitRoot = env.api.buildRoot(detStore, detSel, 'standard', 'omit');
    assert.equal(detCollapsedRoot.querySelector('details').hasAttribute('open'), false);
    assert.equal(detExpandedRoot.querySelector('details').hasAttribute('open'), true);
    assert.equal(detOmitRoot.querySelector('details'), null);
  });

  it('shows read-only collapsed thinking hint in Safe Mode Isolated Picker without clicking host controls', async () => {
    const host = buildVirtualizedChatGptHost();
    // Inject a collapsed thinking toggle into visible turn 4 without any click handler
    const turn4 = host.doc.querySelector('[data-turn-key="uuid-ddd-4444"]');
    const thinkBtn = host.doc.createElement('button');
    thinkBtn.setAttribute('type', 'button');
    thinkBtn.setAttribute('aria-expanded', 'false');
    thinkBtn.textContent = '已思考 12 秒';
    let hostThinkClicked = 0;
    thinkBtn.addEventListener('click', () => { hostThinkClicked++; });
    turn4.appendChild(thinkBtn);

    let clipboardOut = '';
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      href: 'https://chatgpt.com/c/uuid-conv-4',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
      clipboardWrite: async (txt) => { clipboardOut = txt; },
    });

    const exportPromise = env.findMenu(/当前可见|Visible/i).fn();
    await waitUntil(() => host.doc._shadowsCreated.length === 1);

    const sr = host.doc._shadowsCreated[0].sr;
    const hint = sr.querySelector('[data-ai-thinking-hint="1"]');
    assert.ok(hint);
    assert.ok(hint.textContent.includes('1'));
    assert.equal(hostThinkClicked, 0);

    // Reasoning Mode is global (outside Markdown-only pane) and persists via GM_setValue
    assert.equal(sr.querySelector('[data-ai-mode-pane="markdown"] [data-ai-reasoning="omit"]'), null);
    sr.querySelector('[data-ai-mode="markdown"]').click();
    sr.querySelector('[data-ai-preset="obsidian"]').click();
    sr.querySelector('[data-ai-reasoning="omit"]').click();
    assert.equal(env.gmStore.get('chatvault_export_mode'), 'markdown');
    assert.equal(env.gmStore.get('chatvault_export_preset'), 'obsidian');
    assert.equal(env.gmStore.get('chatvault_reasoning_mode'), 'omit');
    assert.equal(env.lsTouched, false);

    // Q9: Switching Markdown destination to Obsidian keeps Export Preset independent
    sr.querySelector('[data-ai-preset="logseq"]').click();
    sr.querySelector('[data-ai-md-dest="obsidian"]').click();
    assert.equal(env.gmStore.get('chatvault_md_dest'), 'obsidian');
    assert.equal(env.gmStore.get('chatvault_export_preset'), 'logseq');
    assert.equal(sr.querySelector('[data-ai-primary-action="1"]').textContent, '在 Obsidian 中打开');

    // Switch to Context tab and copy Context Packet XML (strips thinking button & Export Chrome)
    sr.querySelector('[data-ai-mode="context"]').click();
    const primaryBtn = sr.querySelector('[data-ai-primary-action="1"]');
    assert.equal(primaryBtn.textContent, '复制为上下文');
    primaryBtn.click();
    await exportPromise;
    assert.ok(clipboardOut.startsWith('<conversation source="chatgpt"'));
    assert.ok(clipboardOut.includes('<turn role="user">'));
    assert.ok(clipboardOut.includes('<turn role="assistant">'));
    assert.ok(!clipboardOut.includes('已思考 12 秒'));
    assert.equal(host.doc._shadowsCreated.length, 2);
    assert.equal(host.doc._shadowsCreated[1].mode, 'closed');
    assert.ok(host.doc._shadowsCreated[1].sr.textContent.includes('Context Packet'));
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);
  });

  it('builds Context Packet XML keeping code blocks and LaTeX while stripping reasoning', () => {
    const packet = buildContextPacket(
      [
        { role: 'user', bodyMd: 'Solve $x^2 - 1 = 0$' },
        { role: 'assistant', bodyMd: '$$\nx = \\pm 1\n$$\n\n```python\nprint([-1, 1])\n```' },
      ],
      { source: 'claude', title: 'Quadratic & "Quotes"', model: 'Claude 3.7 Sonnet' }
    );
    assert.ok(packet.includes('source="claude"'));
    assert.ok(packet.includes('title="Quadratic &amp; &quot;Quotes&quot;"'));
    assert.ok(packet.includes('model="Claude 3.7 Sonnet"'));
    assert.ok(packet.includes('$x^2 - 1 = 0$'));
    assert.ok(packet.includes('$$\nx = \\pm 1\n$$'));
    assert.ok(packet.includes('```python\nprint([-1, 1])\n```'));
  });

  it('supports Local Vault protective merge writes and 12 KB length-guarded Obsidian URI hand-off', async () => {
    const existingMd = [
      '---',
      'title: "Old Session"',
      'source: chatgpt',
      'model: gpt-4o',
      'conversation_id: conv-vault-1',
      'url: "https://chatgpt.com/c/conv-vault-1"',
      'exported_at: "2026-12-01T00:00:00.000Z"',
      'turns: 1',
      'tags:',
      '  - pinned-by-user',
      'owner: alice',
      '---',
      '',
      'Old body',
    ].join('\n');

    const { dirHandle, files } = createMockVaultDir({
      '2026-12-01_chatgpt_Old-Session_conv-vau.md': existingMd,
    });

    const newNote = [
      serializeFrontmatter({
        title: 'Renamed Session',
        source: 'chatgpt',
        model: 'gpt-4o',
        conversationId: 'conv-vault-1',
        url: 'https://chatgpt.com/c/conv-vault-1',
        exportedAt: '2026-12-28T14:00:00.000Z',
        turns: 3,
        tags: ['new-tag'],
      }),
      '',
      '# Renamed Session',
      '',
      'Fresh turns here.',
    ].join('\n');

    const vaultRes = await saveNoteToLocalVault(
      dirHandle,
      '2026-12-28_chatgpt_Renamed-Session_conv-vau.md',
      newNote,
      'conv-vault-1'
    );
    assert.equal(vaultRes.merged, true);
    assert.equal(vaultRes.filename, '2026-12-01_chatgpt_Old-Session_conv-vau.md');
    const written = files.get(vaultRes.filename);
    const parsedWritten = parseFrontmatter(written);
    assert.deepEqual(parsedWritten.data.tags, ['pinned-by-user', 'new-tag']);
    assert.ok(parsedWritten.customEntries.some((b) => b.includes('owner: alice')));
    assert.ok(parsedWritten.body.includes('Fresh turns here.'));

    // End-to-end Save to Local Vault via picker in sandbox (folder handle reused across repeated saves)
    let pickerCallCount = 0;
    const host = buildVirtualizedChatGptHost();
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      href: 'https://chatgpt.com/c/conv-vault-1',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
      showDirectoryPickerImpl: async () => {
        pickerCallCount++;
        return dirHandle;
      },
    });
    const exportPromise1 = env.findMenu(/当前可见|Visible/i).fn();
    await waitUntil(() => host.doc._shadowsCreated.length === 1);
    const sr1 = host.doc._shadowsCreated[0].sr;
    sr1.querySelector('[data-ai-mode="markdown"]').click();
    sr1.querySelector('[data-ai-md-dest="vault"]').click();
    const primary1 = sr1.querySelector('[data-ai-primary-action="1"]');
    assert.equal(primary1.textContent, '保存到本地库');
    sr1.querySelector('[data-ai-tags-input="1"]').value = 'from-picker';
    primary1.click();
    await exportPromise1;
    assert.equal(pickerCallCount, 1);
    assert.equal(host.doc._shadowsCreated[1].mode, 'closed');
    assert.ok(host.doc._shadowsCreated[1].sr.textContent.includes('已保护性合并更新'));

    // Second save in same session automatically reopens on Markdown + Vault and reuses cached directory handle
    const shadowCountBeforeSecond = host.doc._shadowsCreated.length;
    const exportPromise2 = env.findMenu(/当前可见|Visible/i).fn();
    await waitUntil(() => host.doc._shadowsCreated.length > shadowCountBeforeSecond);
    const sr2 = host.doc._shadowsCreated[shadowCountBeforeSecond].sr;
    const primary2 = sr2.querySelector('[data-ai-primary-action="1"]');
    assert.equal(primary2.textContent, '保存到本地库');
    primary2.click();
    await exportPromise2;
    assert.equal(pickerCallCount, 1);
    assert.deepEqual(host.doc._bodyOrHeadAppends, []);

    const updatedFromPicker = parseFrontmatter(files.get('2026-12-01_chatgpt_Old-Session_conv-vau.md'));
    assert.ok(updatedFromPicker.data.tags.includes('pinned-by-user'));
    assert.ok(updatedFromPicker.data.tags.includes('from-picker'));

    // Obsidian URI guard: short note uses content=, medium CJK & large notes use clipboard=true
    const openedUris = [];
    let copiedClipboard = '';
    const smallRes = await openInObsidianWithGuard('note.md', 'Short note', {
      openUri: (u) => openedUris.push(u),
      copyToClipboard: async (t) => { copiedClipboard = t; return true; },
    });
    assert.equal(smallRes.mode, 'uri');
    assert.ok(openedUris[0].startsWith('obsidian://new?name=note&content='));
    assert.equal(copiedClipboard, '');

    // ~1.8 KB raw UTF-8 Chinese text expands > 5,400 chars when URL-encoded, triggering clipboard=true guard
    const mediumCjkContent = '中文测试'.repeat(200);
    const mediumRes = await openInObsidianWithGuard('cjk-note.md', mediumCjkContent, {
      openUri: (u) => openedUris.push(u),
      copyToClipboard: async (t) => { copiedClipboard = t; return true; },
    });
    assert.equal(mediumRes.mode, 'clipboard-fallback');
    assert.equal(copiedClipboard, mediumCjkContent);
    assert.equal(openedUris[1], 'obsidian://new?name=cjk-note&clipboard=true');

    const hugeContent = 'A'.repeat(13 * 1024);
    const largeRes = await openInObsidianWithGuard('huge.md', hugeContent, {
      openUri: (u) => openedUris.push(u),
      copyToClipboard: async (t) => { copiedClipboard = t; return true; },
    });
    assert.equal(largeRes.mode, 'clipboard-fallback');
    assert.equal(copiedClipboard, hugeContent);
    assert.equal(openedUris[2], 'obsidian://new?name=huge&clipboard=true');
  });
});
