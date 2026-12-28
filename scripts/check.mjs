import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateAdapterContract } from '../src/core/adapters.js';
import { CORE_ORDER } from './build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_USER_JS = path.join(ROOT, 'dist', 'chat-vault.user.js');
const BUILD_SCRIPT = path.join(ROOT, 'scripts', 'build.mjs');
const VERIFY_PRINT_SCRIPT = path.join(ROOT, 'scripts', 'verify-print.mjs');
const SRC_CORE_DIR = path.join(ROOT, 'src', 'core');
const SRC_ADAPTERS_DIR = path.join(ROOT, 'src', 'adapters');
const FIXTURES_DIR = path.join(ROOT, 'tests', 'fixtures');
const CLI_DIR = path.join(ROOT, 'cli');
const VIEWER_HTML = path.join(ROOT, 'viewer', 'index.html');
const PKG_FILE = path.join(ROOT, 'package.json');
const TEST_FILES = [
  path.join(ROOT, 'tests', 'chat.test.mjs'),
  path.join(ROOT, 'tests', 'adapters.test.mjs'),
  path.join(ROOT, 'tests', 'knowledge-export.test.mjs'),
  path.join(ROOT, 'tests', 'vault-cli.test.mjs'),
];

function runStep(label, args) {
  console.log(`\n==> ${label}`);
  const res = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

const isCiMode = process.argv.includes('--ci');
runStep(
  isCiMode ? 'Verify dist/chat-vault.user.js is up to date' : 'Build dist/chat-vault.user.js',
  isCiMode ? [BUILD_SCRIPT, '--check'] : [BUILD_SCRIPT]
);

const coreFiles = fs.readdirSync(SRC_CORE_DIR).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(SRC_CORE_DIR, f));
const cliFiles = fs.existsSync(CLI_DIR)
  ? fs.readdirSync(CLI_DIR).filter((f) => f.endsWith('.mjs')).sort().map((f) => path.join(CLI_DIR, f))
  : [];
const adapterFiles = fs.readdirSync(SRC_ADAPTERS_DIR).filter((f) => f.endsWith('.js')).sort();
const adapterPaths = adapterFiles.map((f) => path.join(SRC_ADAPTERS_DIR, f));

const syntaxTargets = [BUILD_SCRIPT, VERIFY_PRINT_SCRIPT, DIST_USER_JS, ...coreFiles, ...adapterPaths, ...cliFiles];
console.log(`\n==> Syntax check (${syntaxTargets.length} files)`);
for (const filePath of syntaxTargets) {
  const res = spawnSync(process.execPath, ['--check', filePath], { cwd: ROOT, encoding: 'utf8' });
  if (res.status !== 0) {
    console.error(`Syntax check failed: ${path.relative(ROOT, filePath)}`);
    if (res.stderr) console.error(res.stderr);
    process.exit(res.status || 1);
  }
}
console.log(`Syntax check passed for ${syntaxTargets.length} files.`);

console.log('\n==> src/core/ module completeness & bundle order checks');
const coreOrderFiles = CORE_ORDER.filter((entry) => entry !== '__ADAPTERS__');
const coreOrderSet = new Set(coreOrderFiles);
const actualCoreNames = coreFiles.map((f) => path.basename(f)).sort();
const actualCoreSet = new Set(actualCoreNames);
const coreOrderFailures = [];
const FORWARD_IMPORT_ALLOWLIST = new Set(['inline-ui.js->main.js']);

if (coreOrderSet.size !== coreOrderFiles.length) {
  coreOrderFailures.push('scripts/build.mjs CORE_ORDER contains duplicate entries');
}
for (const name of actualCoreNames) {
  if (!coreOrderSet.has(name)) {
    coreOrderFailures.push(`src/core/${name} is missing from CORE_ORDER in scripts/build.mjs`);
  }
}
for (const name of coreOrderFiles) {
  if (!actualCoreSet.has(name)) {
    coreOrderFailures.push(`CORE_ORDER lists missing file src/core/${name}`);
  }
}

const orderIndex = new Map(coreOrderFiles.map((name, idx) => [name, idx]));
for (const name of coreOrderFiles) {
  const fullPath = path.join(SRC_CORE_DIR, name);
  if (!fs.existsSync(fullPath)) continue;
  const raw = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
  if (/^export\s+(?:default\b|\{|\*)/m.test(raw)) {
    coreOrderFailures.push(`src/core/${name}: unsupported column-0 export syntax (use export function/const/let/class)`);
  }
  const importRe = /^import\s+[\s\S]*?from\s+['"]\.\/([^'"]+)['"]/gm;
  let m;
  while ((m = importRe.exec(raw))) {
    const dep = m[1];
    if (!orderIndex.has(dep)) {
      coreOrderFailures.push(`src/core/${name}: imports unknown local module ./${dep}`);
      continue;
    }
    if (orderIndex.get(dep) > orderIndex.get(name) && !FORWARD_IMPORT_ALLOWLIST.has(`${name}->${dep}`)) {
      coreOrderFailures.push(`src/core/${name} imports ./${dep} which appears later in CORE_ORDER`);
    }
  }
}

if (coreOrderFailures.length) {
  coreOrderFailures.forEach((f) => console.error('FAIL:', f));
  process.exit(1);
}
console.log(`All ${coreOrderFiles.length} src/core/ modules passed CORE_ORDER & import-order checks.`);

console.log('\n==> Site Adapter contract, security & fixture checks');
const adapterFailures = [];
const allExpectedMatches = [];
const fixtureFiles = fs.existsSync(FIXTURES_DIR) ? fs.readdirSync(FIXTURES_DIR) : [];

const ADAPTER_REDLINES = [
  { re: /\bfetch\s*\(/, msg: 'Banned fetch() call' },
  { re: /\bXMLHttpRequest\b/, msg: 'Banned XMLHttpRequest reference' },
  { re: /\bWebSocket\b/, msg: 'Banned WebSocket reference' },
  { re: /\bsendBeacon\b/, msg: 'Banned navigator.sendBeacon reference' },
  { re: /\bGM_xmlhttpRequest\b/, msg: 'Banned GM_xmlhttpRequest reference' },
  { re: /\blocalStorage\b/, msg: 'Banned localStorage access' },
  { re: /\bsessionStorage\b/, msg: 'Banned sessionStorage access' },
  { re: /history\.(?:pushState|replaceState)\s*=/, msg: 'Banned history patching' },
  { re: /dispatchEvent\s*\(\s*new\s+Event\s*\(\s*['"]scroll['"]\s*\)/, msg: 'Banned synthetic scroll event' },
  { re: /\beval\s*\(|\bnew\s+Function\s*\(/, msg: 'Banned dynamic code execution' },
];

for (const file of adapterFiles) {
  const fullPath = path.join(SRC_ADAPTERS_DIR, file);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const mod = await import(`${pathToFileURL(fullPath).href}?t=${Date.now()}`);
  const adapter = mod.default;
  const expectedId = file.replace(/\.js$/, '');

  const check = validateAdapterContract(adapter, { isCustomRule: false });
  if (!check.valid) {
    check.errors.forEach((e) => adapterFailures.push(`src/adapters/${file}: ${e}`));
  }
  if (!adapter || adapter.id !== expectedId) {
    adapterFailures.push(`src/adapters/${file}: adapter.id ("${adapter?.id}") must match filename ("${expectedId}")`);
  }
  if (expectedId === 'chatgpt' && adapter?.safeMode !== true) {
    adapterFailures.push('src/adapters/chatgpt.js: must enable safeMode: true');
  }
  if (adapter && typeof adapter.extraPrintCss === 'string') {
    const css = adapter.extraPrintCss;
    if (/<script\b/i.test(css)) {
      adapterFailures.push(`src/adapters/${file}: extraPrintCss must not contain <script`);
    }
    if (/@media\b/i.test(css)) {
      adapterFailures.push(`src/adapters/${file}: extraPrintCss must not contain nested @media blocks (not supported by buildScopedPluginCss)`);
    }
    let braceDepth = 0;
    let unbalanced = false;
    for (let i = 0; i < css.length; i++) {
      if (css[i] === '{') braceDepth++;
      else if (css[i] === '}') {
        braceDepth--;
        if (braceDepth < 0) {
          unbalanced = true;
          break;
        }
      }
    }
    if (unbalanced || braceDepth !== 0) {
      adapterFailures.push(`src/adapters/${file}: extraPrintCss has unbalanced curly braces`);
    }
  }
  for (const { re, msg } of ADAPTER_REDLINES) {
    if (re.test(raw)) {
      adapterFailures.push(`src/adapters/${file}: ${msg}`);
    }
  }
  if (expectedId !== 'generic') {
    const hasFixture = fixtureFiles.some((fx) => fx === `${expectedId}.html` || fx.startsWith(`${expectedId}-`));
    if (!hasFixture) {
      adapterFailures.push(`src/adapters/${file}: missing offline HTML fixture in tests/fixtures/${expectedId}*.html`);
    }
  }
  if (adapter && Array.isArray(adapter.matches)) {
    allExpectedMatches.push(...adapter.matches);
  }
}

if (adapterFailures.length) {
  adapterFailures.forEach((f) => console.error('FAIL:', f));
  process.exit(1);
}
console.log(`All ${adapterFiles.length} Site Adapters passed contract, redline, and fixture checks.`);

console.log('\n==> Static security & consistency checks on dist/chat-vault.user.js');
const src = fs.readFileSync(DIST_USER_JS, 'utf8');
const pkg = JSON.parse(fs.readFileSync(PKG_FILE, 'utf8'));
const failures = [];

if (/history\.(?:pushState|replaceState)\s*=|\[\s*['"]pushState['"]\s*,\s*['"]replaceState['"]\s*\]/.test(src)) {
  failures.push('Banned history.pushState/replaceState monkey-patching found');
}
if (/\blocalStorage\b|\bsessionStorage\b/.test(src)) {
  failures.push('Banned host localStorage/sessionStorage access found');
}
if (/dispatchEvent\s*\(\s*new\s+Event\s*\(\s*['"]scroll['"]\s*\)/.test(src)) {
  failures.push('Banned synthetic scroll dispatchEvent found');
}
if (/\bGM_xmlhttpRequest\b|^\/\/\s*@connect\b|\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b/m.test(src)) {
  failures.push('Banned network API or grant found (violates ADR-0003 zero-network boundary)');
}
if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(src)) {
  failures.push('Banned dynamic code execution (eval / new Function) found');
}
if (/BASE_FONT_PX\s*:\s*19|font-size\s*:\s*19px/.test(src)) {
  failures.push('Legacy 19px print compensation regression found');
}

const headerVer = src.match(/^\/\/\s*@version\s+([^\s\r\n]+)/m)?.[1];
const constVer = src.match(/const\s+CHATVAULT_VERSION\s*=\s*["']([^"']+)["']/)?.[1];
if (!pkg.version || !headerVer || !constVer || pkg.version !== headerVer || headerVer !== constVer) {
  failures.push(`Version mismatch: package.json=${pkg.version}, @version=${headerVer}, CHATVAULT_VERSION=${constVer}`);
}

const headerMatches = new Set([...src.matchAll(/^\/\/\s*@match\s+([^\s\r\n]+)/gm)].map((m) => m[1]));
for (const pat of allExpectedMatches) {
  if (!headerMatches.has(pat)) {
    failures.push(`Missing // @match header for adapter pattern: ${pat}`);
  }
}

const blobFnStart = src.indexOf('function openPureCssBlobTab(');
const blobFnEnd = src.indexOf('function openDetachedExportTab(', blobFnStart);
if (blobFnStart < 0 || blobFnEnd < 0) {
  failures.push('Could not locate openPureCssBlobTab for script-tag audit');
} else {
  const blobFnBody = src.slice(blobFnStart, blobFnEnd);
  if (/<script\b/i.test(blobFnBody)) {
    failures.push('Banned <script> tag found inside openPureCssBlobTab');
  }
}

const chatgptBlockStart = src.indexOf("id: 'chatgpt'");
const deepseekBlockStart = src.indexOf("id: 'deepseek'");
if (chatgptBlockStart < 0 || deepseekBlockStart < 0) {
  failures.push('Could not locate assembled chatgpt adapter block');
} else if (!/safeMode\s*:\s*true/.test(src.slice(chatgptBlockStart, deepseekBlockStart))) {
  failures.push('ChatGPT adapter must enable safeMode: true');
}

if (failures.length) {
  failures.forEach((f) => console.error('FAIL:', f));
  process.exit(1);
}
console.log('All static checks passed.');

console.log('\n==> Zero-network checks on CLI & Vault Viewer');
const localSearchFailures = [];
for (const cliPath of cliFiles) {
  const cliSrc = fs.readFileSync(cliPath, 'utf8');
  if (/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bhttp\.request\b|\bhttps\.request\b|\bnode:https?\b/.test(cliSrc)) {
    localSearchFailures.push(`${path.relative(ROOT, cliPath)}: banned network API found`);
  }
}
if (!fs.existsSync(VIEWER_HTML)) {
  localSearchFailures.push('viewer/index.html is missing');
} else {
  const viewerSrc = fs.readFileSync(VIEWER_HTML, 'utf8');
  if (/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b|<script\b[^>]*src\s*=|<link\b[^>]*href\s*=\s*["']https?:/i.test(viewerSrc)) {
    localSearchFailures.push('viewer/index.html: banned network API or external script/link reference found');
  }
  if (/\blocalStorage\b|\bsessionStorage\b/.test(viewerSrc)) {
    localSearchFailures.push('viewer/index.html: banned localStorage/sessionStorage access found');
  }
}
if (localSearchFailures.length) {
  localSearchFailures.forEach((f) => console.error('FAIL:', f));
  process.exit(1);
}
console.log('All CLI & Vault Viewer zero-network checks passed.');

runStep('Behavioral & adapter regression test suite (node --test)', ['--test', ...TEST_FILES]);
