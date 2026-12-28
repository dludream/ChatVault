import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const VIEWER_PATH = path.join(ROOT, 'viewer', 'index.html');

describe('Offline Single-File Vault Viewer', () => {
  it('ships viewer/index.html as a valid zero-network offline Vault Viewer with demo dataset, metadata filters, and XSS escaping', async () => {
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

    // Execute inline Vault Viewer engine inside VM to verify demo loading, CJK 2-gram search, metadata filters, and XSS escaping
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

    // Reset restores all 4 demo notes
    getEl('reset-filters-btn').click();
    assert.equal(getEl('results-count').textContent, '4 matches');

    // Filter by source
    getEl('source-filter').value = 'chatgpt';
    getEl('source-filter').dispatch('change');
    assert.equal(getEl('results-count').textContent, '1 match');
    assert.ok(getEl('reader-paper').innerHTML.includes('函数单调性与导数错题复盘'));
    getEl('reset-filters-btn').click();
    assert.equal(getEl('results-count').textContent, '4 matches');

    // Filter by tag
    getEl('tag-filter').value = 'sql';
    getEl('tag-filter').dispatch('change');
    assert.equal(getEl('results-count').textContent, '1 match');
    assert.ok(getEl('reader-paper').innerHTML.includes('PostgreSQL Window Functions'));
    getEl('reset-filters-btn').click();
    assert.equal(getEl('results-count').textContent, '4 matches');

    // Filter by model
    getEl('model-filter').value = 'deepseek-reasoner';
    getEl('model-filter').dispatch('change');
    assert.equal(getEl('results-count').textContent, '1 match');
    assert.ok(getEl('reader-paper').innerHTML.includes('lower_bound'));
    getEl('reset-filters-btn').click();
    assert.equal(getEl('results-count').textContent, '4 matches');

    // Filter by date range
    getEl('from-date').value = '2026-12-21';
    getEl('to-date').value = '2026-12-24';
    getEl('from-date').dispatch('change');
    assert.equal(getEl('results-count').textContent, '1 match');
    assert.ok(getEl('reader-paper').innerHTML.includes('lower_bound'));
    getEl('reset-filters-btn').click();
    assert.equal(getEl('results-count').textContent, '4 matches');

    // Load a local file with malicious XSS payloads via fallback webkitdirectory handler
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
