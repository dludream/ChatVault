import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockDOM, loadHtmlFixtureIntoMockDOM, runUserscriptInSandbox } from '../tests/mock-dom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES_DIR = path.join(ROOT, 'tests', 'fixtures');

function findBrowserBinary() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge'
    );
  }
  return candidates.find((p) => p && fs.existsSync(p)) || '';
}

function countPdfPages(pdfPath) {
  const pdfText = fs.readFileSync(pdfPath, 'latin1');
  return (pdfText.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
}

function renderAndCheck(browser, profileDir, htmlPath, pdfPath, { checkDom = false } = {}) {
  const fileUrl = 'file:///' + htmlPath.replace(/\\/g, '/').replace(/^\/+/, '');
  let title = '';
  if (checkDom) {
    const dom = execFileSync(
      browser,
      ['--headless=new', '--disable-gpu', '--dump-dom', `--user-data-dir=${profileDir}`, fileUrl],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }
    );
    title = dom.match(/<title>([^<]*)<\/title>/)?.[1] || '';
  }
  execFileSync(
    browser,
    ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${profileDir}`, `--print-to-pdf=${pdfPath}`, fileUrl],
    { stdio: 'ignore' }
  );
  return { title, pages: countPdfPages(pdfPath) };
}

const browser = findBrowserBinary();
if (!browser) {
  console.error('FAIL: Could not find Edge or Chrome binary. Install Edge/Chrome or set CHROME_PATH.');
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatvault-print-'));
const profileDir = path.join(tmpDir, 'browser-profile');

try {
  // 1. DeepSeek 1-page blank-page regression (absolute bottom:-2px & ::after + Standards Mode)
  {
    const host = createMockDOM('DeepSeek - 1-Page Repro');
    const env = runUserscriptInSandbox({
      hostname: 'chat.deepseek.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });
    const iframeCss = env.api.buildIframePrintCss('sans-serif', 'compact');
    const absHostCss = `
      .ds-message { position: relative; }
      .abs-neg2 { position: absolute; bottom: -2px; height: 2px; width: 10px; }
      .ds-message::after { content: ''; position: absolute; bottom: -2px; height: 2px; width: 10px; }
    `;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${absHostCss}</style><style id="ai-pdf-iframe-style">${iframeCss}</style></head><body>
      <div id="ai-pdf-print-root" data-ai-site="deepseek" style="position:relative!important;width:100%!important;">
        <div data-virtual-list-item-key="1" style="height:687px"><div class="ds-message"><div class="abs-neg2"></div><p>Hello DeepSeek</p></div></div>
      </div>
      <script>document.title = document.compatMode;</script>
    </body></html>`;
    const hp = path.join(tmpDir, 'deepseek-1page.html');
    const pp = path.join(tmpDir, 'deepseek-1page.pdf');
    fs.writeFileSync(hp, html, 'utf8');
    const res = renderAndCheck(browser, profileDir, hp, pp, { checkDom: true });
    assert.equal(res.title, 'CSS1Compat');
    assert.equal(res.pages, 1, `Expected 1 page for 687px DeepSeek repro, got ${res.pages}`);
    console.log(`PASS [1/3] DeepSeek 1-page regression: compatMode=${res.title}, pages=${res.pages}`);
  }

  // 2. DeepSeek multi-page pagination check (ensure content is never clipped to page 1)
  {
    const host = createMockDOM('DeepSeek - Multi-Page');
    const env = runUserscriptInSandbox({
      hostname: 'chat.deepseek.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: () => {},
    });
    const iframeCss = env.api.buildIframePrintCss('sans-serif', 'compact');
    const lines = Array.from({ length: 120 }, (_, i) => `<p>Line ${i + 1}: DeepSeek multi-page pagination verification content.</p>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style id="ai-pdf-iframe-style">${iframeCss}</style></head><body>
      <div id="ai-pdf-print-root" data-ai-site="deepseek" style="position:relative!important;width:100%!important;">
        <div data-virtual-list-item-key="1"><div class="ds-message">${lines}</div></div>
      </div>
    </body></html>`;
    const hp = path.join(tmpDir, 'deepseek-multipage.html');
    const pp = path.join(tmpDir, 'deepseek-multipage.pdf');
    fs.writeFileSync(hp, html, 'utf8');
    const res = renderAndCheck(browser, profileDir, hp, pp);
    assert.ok(res.pages >= 3, `Expected >= 3 pages for 120-line DeepSeek doc, got ${res.pages}`);
    console.log(`PASS [2/3] DeepSeek multi-page pagination: pages=${res.pages}`);
  }

  // 3. ChatGPT Detached Print Tab regression (no outer border, no empty spacer, single page)
  {
    const host = loadHtmlFixtureIntoMockDOM(path.join(FIXTURES_DIR, 'chatgpt-virtualized.html'));
    const st = host.doc.createElement('style');
    st.textContent = `
      [data-turn-key] { padding: 18px 0 42px; border-left: 1px solid #e5e7eb; }
      [data-content-search-unit-key$=":user"] { display: flex; flex-direction: column; align-items: flex-end; }
      .bg-token-message-surface { background: #f4f4f4; border-radius: 24px; max-width: 70%; padding: 10px 20px; margin-left: auto; }
      .user-actions-spacer { min-height: 46px; display: flex; align-items: center; }
    `;
    host.doc.head.appendChild(st);
    host.doc.querySelectorAll('[data-user-message-bubble]').forEach((b) => {
      const txt = b.textContent;
      b.textContent = '';
      const inner = host.doc.createElement('div');
      inner.className = 'bg-token-message-surface';
      inner.textContent = txt;
      b.appendChild(inner);
      const spacer = host.doc.createElement('div');
      spacer.className = 'user-actions-spacer';
      const btn = host.doc.createElement('button');
      btn.setAttribute('aria-label', '复制消息');
      spacer.appendChild(btn);
      b.parentElement.appendChild(spacer);
    });

    const openedUrls = [];
    const env = runUserscriptInSandbox({
      hostname: 'chatgpt.com',
      hostDoc: host.doc,
      openImpl: () => null,
      gmOpenImpl: (url) => openedUrls.push(url),
    });
    const exportPromise = env.findMenu(/当前可见|Visible/i).fn();
    await new Promise((r) => setTimeout(r, 80));
    host.doc._shadowsCreated[0].sr.querySelector('[data-ai-primary-action="1"]').click();
    await exportPromise;

    assert.equal(openedUrls.length, 1);
    const html = env.blobUrls.get(openedUrls[0]);
    const bodyPart = html.slice(html.indexOf('<body'));
    assert.equal(bodyPart.includes('user-actions-spacer'), false, 'Empty user-actions-spacer must be pruned from exported body');
    assert.ok(html.includes('border:0!important'), 'Detached print CSS must reset #ai-pdf-print-root border in @media print');

    const hp = path.join(tmpDir, 'chatgpt-detached.html');
    const pp = path.join(tmpDir, 'chatgpt-detached.pdf');
    fs.writeFileSync(hp, html, 'utf8');
    const res = renderAndCheck(browser, profileDir, hp, pp);
    assert.equal(res.pages, 1, `Expected 1 page for ChatGPT fixture export, got ${res.pages}`);
    console.log(`PASS [3/3] ChatGPT Detached Print Tab: pages=${res.pages}`);
  }
} finally {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch (_) {}
}
