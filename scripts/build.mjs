import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_CORE = path.join(ROOT, 'src', 'core');
const SRC_ADAPTERS = path.join(ROOT, 'src', 'adapters');
const DIST_FILE = path.join(ROOT, 'dist', 'chat-vault.user.js');
const PKG_FILE = path.join(ROOT, 'package.json');

export const CORE_ORDER = [
  'config.js',
  'i18n.js',
  'adapters.js',
  'knowledge-export.js',
  '__ADAPTERS__',
  'runtime.js',
  'ui-theme.js',
  'dom.js',
  'capture.js',
  'inline-ui.js',
  'clean-markdown.js',
  'print.js',
  'diagnostics.js',
  'picker.js',
  'main.js',
];

function stripCoreEsm(source, filename) {
  let out = source.replace(/\r\n/g, '\n');
  out = out.replace(/^import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"];\s*\n?/gm, '');
  out = out.replace(/^export\s+(?=(?:async\s+)?function\b|const\b|let\b|class\b)/gm, '');
  if (/^export\s+/m.test(out)) {
    throw new Error(`Unsupported column-0 export syntax remaining in src/core/${filename}`);
  }
  return out.trim();
}

function wrapAdapterModule(source, filename) {
  const normalized = source.replace(/\r\n/g, '\n').trim();
  if (/^import\s+/m.test(normalized)) {
    throw new Error(`Adapter src/adapters/${filename} must not contain external import statements`);
  }
  const match = normalized.match(/\nexport\s+default\s+([\s\S]+?);?\s*$/);
  if (!match) {
    throw new Error(`Adapter src/adapters/${filename} must end with "export default <expr>;"`);
  }
  const body = normalized.slice(0, match.index).trimEnd();
  const expr = match[1].trim();
  const indented = `${body}\nreturn ${expr};`
    .split('\n')
    .map((line) => (line ? `    ${line}` : ''))
    .join('\n');
  return `  (() => {\n${indented}\n  })()`;
}

function indentBlock(code, spaces = 2) {
  const pad = ' '.repeat(spaces);
  return code
    .split('\n')
    .map((line) => (line ? `${pad}${line}` : ''))
    .join('\n');
}

export async function assembleUserscript() {
  const pkg = JSON.parse(fs.readFileSync(PKG_FILE, 'utf8'));
  const version = pkg.version;
  if (!version) throw new Error('package.json is missing "version"');
  const repoUrl = (pkg.homepage || 'https://github.com/dludream/ChatVault').replace(/\/+$/, '');
  const supportUrl = pkg.bugs?.url || `${repoUrl}/issues`;
  const downloadUrl = `${repoUrl}/releases/latest/download/chat-vault.user.js`;

  const adapterFiles = fs
    .readdirSync(SRC_ADAPTERS)
    .filter((f) => f.endsWith('.js'))
    .sort((a, b) => {
      if (a === 'generic.js') return 1;
      if (b === 'generic.js') return -1;
      return a.localeCompare(b);
    });

  if (!adapterFiles.length) {
    throw new Error('No adapter files found under src/adapters/');
  }

  const allMatches = [];
  const seenMatches = new Set();
  const adapterChunks = [];

  for (const file of adapterFiles) {
    const fullPath = path.join(SRC_ADAPTERS, file);
    const mod = await import(`${pathToFileURL(fullPath).href}?t=${Date.now()}`);
    const adapter = mod.default;
    if (!adapter || !Array.isArray(adapter.matches)) {
      throw new Error(`Adapter src/adapters/${file} does not export a valid adapter object`);
    }
    for (const pat of adapter.matches) {
      if (!seenMatches.has(pat)) {
        seenMatches.add(pat);
        allMatches.push(pat);
      }
    }
    const raw = fs.readFileSync(fullPath, 'utf8');
    adapterChunks.push(`  /* --- Adapter: ${file} --- */\n${wrapAdapterModule(raw, file)}`);
  }

  const matchHeaders = allMatches.map((m) => `// @match        ${m}`).join('\n');
  const header = `// ==UserScript==
// @name         ChatVault — Local-First AI Chat Exporter
// @namespace    ${repoUrl}
// @version      ${version}
// @author       dludream <admin@zhicuo.net>
// @license      MIT
// @description  Local-first AI chat exporter with modular Site Adapters, zero-intrusion Safe Mode, 1:1 A4 PDF Print Density, pure Markdown export, and Custom Site Rules.
// @homepageURL  ${repoUrl}
// @supportURL   ${supportUrl}
// @downloadURL  ${downloadUrl}
// @updateURL    ${downloadUrl}
${matchHeaders}
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_openInTab
// @run-at       document-idle
// @noframes
// ==/UserScript==`;

  const bodySections = [
    `  const CHATVAULT_VERSION = ${JSON.stringify(version)};`,
  ];

  for (const entry of CORE_ORDER) {
    if (entry === '__ADAPTERS__') {
      bodySections.push(
        `  /* ==========================================================================\n` +
        `   * Site Adapters (auto-assembled from src/adapters/*.js)\n` +
        `   * ======================================================================== */\n` +
        `  const BUILTIN_ADAPTERS = [\n${adapterChunks.join(',\n')},\n  ];`
      );
      continue;
    }
    const corePath = path.join(SRC_CORE, entry);
    const raw = fs.readFileSync(corePath, 'utf8');
    const stripped = stripCoreEsm(raw, entry);
    bodySections.push(`  /* --- core/${entry} --- */\n${indentBlock(stripped, 2)}`);
  }

  return `${header}

(function () {
  'use strict';
  if (window.top !== window.self) return;

${bodySections.join('\n\n')}
})();
`;
}

async function main() {
  const isCheck = process.argv.includes('--check');
  const output = await assembleUserscript();

  if (isCheck) {
    if (!fs.existsSync(DIST_FILE)) {
      console.error(`FAIL: ${path.relative(ROOT, DIST_FILE)} does not exist. Run "node scripts/build.mjs".`);
      process.exit(1);
    }
    const current = fs.readFileSync(DIST_FILE, 'utf8').replace(/\r\n/g, '\n');
    if (current !== output) {
      console.error(`FAIL: ${path.relative(ROOT, DIST_FILE)} is out of date. Run "node scripts/build.mjs".`);
      process.exit(1);
    }
    console.log(`Build check passed: ${path.relative(ROOT, DIST_FILE)} is up to date.`);
    return;
  }

  fs.mkdirSync(path.dirname(DIST_FILE), { recursive: true });
  fs.writeFileSync(DIST_FILE, output, 'utf8');
  console.log(`Built ${path.relative(ROOT, DIST_FILE)} (${output.split('\n').length} lines)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
