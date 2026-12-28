import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { loadVaultFromDirectory, tokenizeText } from '../cli/vault-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(ROOT, 'cli', 'chat-vault.mjs');
const VIEWER_PATH = path.join(ROOT, 'viewer', 'index.html');

function listAllRelativePaths(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push(rel);
    if (entry.isDirectory()) out.push(...listAllRelativePaths(path.join(dir, entry.name), rel));
  }
  return out.sort();
}

describe('Phase 3 Local Vault Search, CLI, --mcp Server, & Vault Viewer', () => {
  let vaultDir = '';
  let initialVaultEntries = [];

  before(() => {
    vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatvault-phase3-'));
    const subDir = path.join(vaultDir, 'algorithms');
    fs.mkdirSync(subDir, { recursive: true });
    // Hidden directory that must be ignored by read-only scanner
    fs.mkdirSync(path.join(vaultDir, '.obsidian'), { recursive: true });
    fs.writeFileSync(path.join(vaultDir, '.obsidian', 'workspace.md'), '# Hidden Config\nignore me', 'utf8');

    fs.writeFileSync(
      path.join(vaultDir, '2026-12-20_chatgpt_单调性导数_conv-cg-1.md'),
      [
        '---',
        'title: 函数单调性与导数错题复盘',
        'source: chatgpt',
        'model: gpt-4o',
        'conversation_id: conv-cg-1',
        'url: "https://chatgpt.com/c/conv-cg-1"',
        'exported_at: "2026-12-20T10:00:00.000Z"',
        'turns: 4',
        'tags:',
        '  - math',
        '  - calculus',
        '---',
        '',
        '# 函数单调性与导数错题复盘',
        '',
        '求导前先检查对数函数的定义域边界。',
      ].join('\n'),
      'utf8'
    );

    fs.writeFileSync(
      path.join(subDir, '2026-12-22_deepseek_二分查找_conv-ds-2.md'),
      [
        '---',
        'title: 二分查找边界条件',
        'source: deepseek',
        'model: deepseek-reasoner',
        'conversation_id: conv-ds-2',
        'url: "https://chat.deepseek.com/a/chat/s/conv-ds-2"',
        'exported_at: "2026-12-22T12:00:00.000Z"',
        'turns: 2',
        'tags:',
        '  - algorithm',
        '  - python',
        '---',
        '',
        '# 二分查找边界条件',
        '',
        '使用左闭右开 `[left, right)` 区间时，循环不变量保证 `left < right`。',
      ].join('\n'),
      'utf8'
    );

    fs.writeFileSync(
      path.join(vaultDir, '2026-12-25_claude_Postgres-Window_conv-cl-3.md'),
      [
        '---',
        'title: PostgreSQL Window Functions',
        'source: claude',
        'model: Claude 3.7 Sonnet',
        'conversation_id: conv-cl-3',
        'url: "https://claude.ai/chat/conv-cl-3"',
        'exported_at: "2026-12-25T09:00:00.000Z"',
        'turns: 6',
        'tags:',
        '  - sql',
        '---',
        '',
        '# PostgreSQL Window Functions',
        '',
        'Use `SUM(amount) OVER (PARTITION BY customer_id ORDER BY created_at)` for running totals.',
      ].join('\n'),
      'utf8'
    );

    fs.writeFileSync(
      path.join(vaultDir, 'plain-note.md'),
      '# Plain Markdown Note\n\nNo YAML frontmatter here, just plain notes on TypeScript.',
      'utf8'
    );

    initialVaultEntries = listAllRelativePaths(vaultDir);
  });

  after(() => {
    if (vaultDir && fs.existsSync(vaultDir)) {
      fs.rmSync(vaultDir, { recursive: true, force: true });
    }
  });

  it('indexes English tokens & CJK 2-grams, filters metadata, and creates zero hidden files', () => {
    const cjkToks = tokenizeText('二分查找');
    assert.deepEqual(cjkToks, ['二分', '分查', '查找']);

    const index = loadVaultFromDirectory(vaultDir);
    assert.equal(index.docs.length, 4);

    const zhRes = index.search({ query: '二分查找' });
    assert.equal(zhRes.total, 1);
    assert.equal(zhRes.results[0].conversation_id, 'conv-ds-2');
    assert.ok(zhRes.results[0].snippet.includes('左闭右开'));

    const enRes = index.search({ query: 'running totals', source: 'claude', tag: 'sql' });
    assert.equal(enRes.total, 1);
    assert.equal(enRes.results[0].conversation_id, 'conv-cl-3');

    const dateRes = index.search({ from: '2026-12-21', to: '2026-12-24' });
    assert.equal(dateRes.total, 1);
    assert.equal(dateRes.results[0].conversation_id, 'conv-ds-2');

    const byPath = index.getConversation('algorithms/2026-12-22_deepseek_二分查找_conv-ds-2.md');
    assert.ok(byPath && byPath.title === '二分查找边界条件');

    const stats = index.getStats();
    assert.equal(stats.total_conversations, 4);
    assert.equal(stats.total_turns, 13);
    assert.equal(stats.sources.chatgpt, 1);
    assert.equal(stats.sources.deepseek, 1);
    assert.equal(stats.sources.claude, 1);
    assert.equal(stats.sources.unknown, 1);

    // Zero hidden or index files created inside vaultDir
    assert.deepEqual(listAllRelativePaths(vaultDir), initialVaultEntries);
  });

  it('runs CLI search, stats, and show with --json output cleanly', () => {
    const searchRun = spawnSync(
      process.execPath,
      [CLI_PATH, 'search', '单调性', '--vault', vaultDir, '--source', 'chatgpt', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(searchRun.status, 0, searchRun.stderr);
    const searchJson = JSON.parse(searchRun.stdout);
    assert.equal(searchJson.total, 1);
    assert.equal(searchJson.results[0].conversation_id, 'conv-cg-1');

    const statsRun = spawnSync(
      process.execPath,
      [CLI_PATH, 'stats', '--vault', vaultDir, '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(statsRun.status, 0, statsRun.stderr);
    const statsJson = JSON.parse(statsRun.stdout);
    assert.equal(statsJson.total_conversations, 4);
    assert.equal(statsJson.total_turns, 13);

    const showRun = spawnSync(
      process.execPath,
      [CLI_PATH, 'show', 'conv-cl-3', '--vault', vaultDir, '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(showRun.status, 0, showRun.stderr);
    const showJson = JSON.parse(showRun.stdout);
    assert.equal(showJson.title, 'PostgreSQL Window Functions');
    assert.ok(showJson.body.includes('PARTITION BY customer_id'));

    assert.deepEqual(listAllRelativePaths(vaultDir), initialVaultEntries);
  });

  it('serves 3 read-only tools over --mcp stdio JSON-RPC 2.0 without modifying the vault', async () => {
    const child = spawn(process.execPath, [CLI_PATH, '--mcp', '--vault', vaultDir], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses = [];
    let stdoutBuf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() || '';
      lines.forEach((l) => {
        if (l.trim()) responses.push(JSON.parse(l));
      });
    });

    const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n');
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search_conversations', arguments: { query: '二分查找' } },
    });
    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'get_conversation', arguments: { id: 'conv-cg-1' } },
    });
    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'get_conversation', arguments: { id: 'missing-id' } },
    });
    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'list_vault_stats', arguments: {} },
    });
    child.stdin.end();

    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('MCP process timed out')), 4000);
      child.on('close', (code) => {
        clearTimeout(t);
        if (code !== 0) reject(new Error(`MCP exited with ${code}`));
        else resolve();
      });
    });

    assert.equal(responses.length, 6);
    assert.equal(responses[0].result.serverInfo.name, 'chat-vault');

    const toolNames = responses[1].result.tools.map((t) => t.name);
    assert.deepEqual(toolNames, ['search_conversations', 'get_conversation', 'list_vault_stats']);

    const searchRes = JSON.parse(responses[2].result.content[0].text);
    assert.equal(searchRes.total, 1);
    assert.equal(searchRes.results[0].conversation_id, 'conv-ds-2');

    const convRes = JSON.parse(responses[3].result.content[0].text);
    assert.equal(convRes.title, '函数单调性与导数错题复盘');

    assert.equal(responses[4].result.isError, true);

    const statsRes = JSON.parse(responses[5].result.content[0].text);
    assert.equal(statsRes.total_conversations, 4);
    assert.equal(statsRes.total_turns, 13);

    assert.deepEqual(listAllRelativePaths(vaultDir), initialVaultEntries);
  });

  it('ships viewer/index.html as a valid zero-network offline single-file Vault Viewer with demo dataset', async () => {
    const html = fs.readFileSync(VIEWER_PATH, 'utf8');
    assert.ok(html.includes('showDirectoryPicker'));
    assert.ok(html.includes('webkitdirectory'));
    assert.ok(html.includes('DEMO_CONVERSATIONS'));
    assert.ok(html.includes('parseFrontmatter'));
    assert.ok(!/<script\b[^>]*src\s*=/i.test(html));
    assert.ok(!/<link\b[^>]*href\s*=\s*["']https?:/i.test(html));

    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
    assert.ok(scriptMatch && scriptMatch[1]);
    assert.doesNotThrow(() => new Function(scriptMatch[1]));

    // Execute inline Vault Viewer engine inside VM to verify demo loading, CJK 2-gram search, and XSS escaping
    const elements = new Map();
    const mkStubEl = (id = '') => {
      const listeners = new Map();
      return {
        id,
        value: '',
        textContent: '',
        innerHTML: '',
        className: '',
        tagName: 'DIV',
        attrs: new Map(),
        files: [],
        addEventListener(ev, fn) {
          const list = listeners.get(ev) || [];
          list.push(fn);
          listeners.set(ev, list);
        },
        dispatch(ev, extra = {}) {
          (listeners.get(ev) || []).forEach((fn) => fn({ target: this, preventDefault() {}, ...extra }));
        },
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        getAttribute(k) { return this.attrs.get(k) || ''; },
        querySelectorAll() { return []; },
        appendChild() {},
        remove() {},
        focus() {},
        click() { this.dispatch('click'); },
      };
    };
    const getEl = (id) => {
      if (!elements.has(id)) elements.set(id, mkStubEl(id));
      return elements.get(id);
    };
    const viewerSandbox = {
      document: {
        documentElement: mkStubEl('html'),
        body: mkStubEl('body'),
        activeElement: null,
        getElementById: getEl,
        createElement: () => mkStubEl(),
        querySelector: () => null,
        addEventListener() {},
      },
      window: { print() {} },
      navigator: { clipboard: { writeText: async () => {} } },
      setTimeout: (fn, ms) => {
        const id = setTimeout(fn, ms);
        if (typeof id.unref === 'function') id.unref();
        return id;
      },
      clearTimeout,
      console,
    };
    viewerSandbox.window.document = viewerSandbox.document;
    vm.runInNewContext(scriptMatch[1], viewerSandbox);

    // 4 built-in demo notes loaded on startup
    assert.equal(getEl('results-count').textContent, '4 matches');

    // CJK 2-gram search finds DeepSeek binary search demo note
    getEl('query-input').value = '二分查找';
    getEl('query-input').dispatch('input');
    assert.equal(getEl('results-count').textContent, '1 match');
    assert.ok(getEl('reader-paper').innerHTML.includes('lower_bound'));

    // Reset and load a local file with malicious XSS payloads via fallback webkitdirectory handler
    getEl('reset-filters-btn').click();
    assert.equal(getEl('results-count').textContent, '4 matches');

    getEl('fallback-dir-input').files = [
      {
        name: 'xss.md',
        webkitRelativePath: 'vault/xss.md',
        async text() {
          return '# XSS Check\n\n[bad](javascript:alert(1))\n\n<img src=x onerror=alert(1)>';
        },
      },
    ];
    getEl('fallback-dir-input').dispatch('change');
    await new Promise((r) => setTimeout(r, 20));
    const rendered = getEl('reader-paper').innerHTML;
    assert.ok(!/<a\b[^>]*href\s*=\s*["']\s*javascript:/i.test(rendered));
    assert.ok(!/<img\b/i.test(rendered));
    assert.ok(rendered.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });
});
