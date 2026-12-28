import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DIST_USER_JS_PATH = path.resolve(__dirname, '../dist/chat-vault.user.js');
export const CHAT_JS_PATH = DIST_USER_JS_PATH;

function splitTopLevelCommas(sel) {
  const parts = [];
  let cur = '', inBracket = false, quote = '';
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (quote) { cur += ch; if (ch === quote && sel[i - 1] !== '\\') quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[') inBracket = true;
    else if (ch === ']') inBracket = false;
    else if (ch === ',' && !inBracket) { if (cur.trim()) parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function unescapeCssIdent(s) {
  return s.replace(/\\(.)/g, '$1');
}

function matchCompound(el, compound) {
  if (!el || el.nodeType !== 1) return false;
  let rest = compound.trim();
  if (!rest) return false;
  while (rest.length > 0) {
    if (rest.startsWith('*')) { rest = rest.slice(1); continue; }
    if (rest.startsWith('#')) {
      const m = rest.match(/^#([A-Za-z0-9_-]+)/);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
      continue;
    }
    if (rest.startsWith('.')) {
      const m = rest.match(/^\.((?:\\.|[A-Za-z0-9_-])+)/);
      if (!m) throw new SyntaxError('Invalid class selector: ' + compound);
      if (!el.classList.contains(unescapeCssIdent(m[1]))) return false;
      rest = rest.slice(m[0].length);
      continue;
    }
    if (rest.startsWith('[')) {
      const end = rest.indexOf(']');
      if (end < 0) throw new SyntaxError('Unclosed attr selector: ' + compound);
      const inner = rest.slice(1, end).trim();
      rest = rest.slice(end + 1);
      const m = inner.match(/^([A-Za-z0-9_-]+)\s*(?:([*^$|~]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))(?:\s+[iI])?)?$/);
      if (!m) throw new SyntaxError('Unsupported attr selector: ' + inner);
      const attr = m[1], op = m[2], val = m[3] ?? m[4] ?? m[5] ?? '';
      if (!el.hasAttribute(attr)) return false;
      if (!op) continue;
      const actual = el.getAttribute(attr) || '';
      const ci = /\s+[iI]$/.test(inner);
      const a = ci ? actual.toLowerCase() : actual;
      const b = ci ? val.toLowerCase() : val;
      if (op === '=' && a !== b) return false;
      if (op === '^=' && !a.startsWith(b)) return false;
      if (op === '$=' && !a.endsWith(b)) return false;
      if (op === '*=' && !a.includes(b)) return false;
      continue;
    }
    if (rest.startsWith(':not(')) {
      const close = rest.indexOf(')');
      const inner = rest.slice(5, close);
      if (matchesSelector(el, inner)) return false;
      rest = rest.slice(close + 1);
      continue;
    }
    if (rest.startsWith(':empty')) {
      if (el.children.length > 0 || (el.textContent || '').length > 0) return false;
      rest = rest.slice(6);
      continue;
    }
    const tagMatch = rest.match(/^[A-Za-z][A-Za-z0-9_-]*/);
    if (!tagMatch) throw new SyntaxError('Invalid selector token: ' + rest + ' in ' + compound);
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  return true;
}

function matchSingleSelector(el, sel) {
  const tokens = [];
  let cur = '', inBracket = false, quote = '';
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (quote) { cur += ch; if (ch === quote && sel[i - 1] !== '\\') quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[') inBracket = true;
    else if (ch === ']') inBracket = false;
    else if (!inBracket && (ch === '>' || /\s/.test(ch))) {
      if (cur.trim()) tokens.push(cur.trim());
      if (ch === '>') tokens.push('>');
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) tokens.push(cur.trim());
  if (!tokens.length) return false;
  if (!matchCompound(el, tokens[tokens.length - 1])) return false;
  let curEl = el;
  for (let i = tokens.length - 2; i >= 0; i--) {
    const tok = tokens[i];
    if (tok === '>') {
      const parentSel = tokens[--i];
      curEl = curEl.parentElement;
      if (!curEl || !matchCompound(curEl, parentSel)) return false;
    } else {
      let found = null;
      for (let p = curEl.parentElement; p; p = p.parentElement) {
        if (matchCompound(p, tok)) { found = p; break; }
      }
      if (!found) return false;
      curEl = found;
    }
  }
  return true;
}

function matchesSelector(el, selector) {
  return splitTopLevelCommas(selector).some((p) => matchSingleSelector(el, p));
}

function escapeHtmlBasic(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function createMockDOM(title = 'ChatGPT - Test') {
  const shadowStore = new WeakMap();

  class MockNode {
    constructor(nodeType, ownerDoc) {
      this.nodeType = nodeType;
      this.ownerDocument = ownerDoc;
      this.parentElement = null;
      this.parentNode = null;
      this.childNodes = [];
    }
    get isConnected() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur === this.ownerDocument.documentElement || cur === this.ownerDocument;
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
      this.parentElement = null;
    }
  }

  class MockText extends MockNode {
    constructor(text, ownerDoc) { super(3, ownerDoc); this.nodeValue = text; }
    get textContent() { return this.nodeValue; }
    cloneNode() { return new MockText(this.nodeValue, this.ownerDocument); }
    get outerHTML() { return escapeHtmlBasic(this.nodeValue); }
  }

  class MockShadowRoot {
    constructor(host, mode) {
      this.host = host;
      this.mode = mode;
      this.childNodes = [];
      this.activeElement = null;
    }
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
    get textContent() { return this.childNodes.map((c) => c.textContent || '').join(''); }
    appendChild(n) {
      if (n.parentNode) n.remove();
      n.parentNode = this;
      n.parentElement = null;
      this.childNodes.push(n);
      return n;
    }
    append(...nodes) {
      nodes.forEach((n) => this.appendChild(typeof n === 'string' ? new MockText(n, this.host.ownerDocument) : n));
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => { for (const ch of node.children) { if (ch.matches(sel)) out.push(ch); walk(ch); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  class MockElement extends MockNode {
    constructor(tagName, ownerDoc) {
      super(1, ownerDoc);
      this.tagName = tagName.toUpperCase();
      this.attrs = new Map();
      this.style = {
        cssText: '',
        _map: new Map(),
        setProperty(k, v) { this._map.set(k, String(v)); },
        getPropertyValue(k) {
          if (this._map.has(k)) return this._map.get(k);
          const m = String(this.cssText || '').match(new RegExp(`(?:^|;)\\s*${k}\\s*:\\s*([^;!]+)`, 'i'));
          return m ? m[1].trim() : '';
        },
      };
      this.listeners = new Map();
      this._scrollTop = 0;
      this._clientHeight = 0;
      this._scrollHeight = 0;
      this._onScrollSet = null;
      this._rectFn = null;
      this.onclick = null;
      this.onmousedown = null;
      this._value = '';
    }
    get value() { return this._value; }
    set value(v) { this._value = String(v ?? ''); }
    attachShadow({ mode }) {
      const sr = new MockShadowRoot(this, mode);
      shadowStore.set(this, sr);
      if (mode === 'open') this.shadowRoot = sr;
      this.ownerDocument._shadowsCreated.push({ host: this, mode, sr });
      return sr;
    }
    get clientHeight() { return this._clientHeight; }
    get scrollHeight() { return this._scrollHeight; }
    get scrollTop() { return this._scrollTop; }
    set scrollTop(v) {
      this.ownerDocument._scrollWrites.push(v);
      this._scrollTop = Math.max(0, Math.min(v, Math.max(0, this._scrollHeight - this._clientHeight)));
      if (typeof this._onScrollSet === 'function') this._onScrollSet(this._scrollTop);
    }
    set loading(v) { this.ownerDocument._mutations.push('img.loading=' + v); this.attrs.set('loading', v); }
    get loading() { return this.attrs.get('loading'); }
    get id() { return this.attrs.get('id') || ''; }
    set id(v) { this.attrs.set('id', String(v)); }
    get className() { return this.attrs.get('class') || ''; }
    set className(v) { this.attrs.set('class', String(v)); }
    get classList() {
      const self = this;
      return {
        contains(c) { return self.className.split(/\s+/).filter(Boolean).includes(c); },
        add(...cs) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); cs.forEach((c) => s.add(c)); self.className = [...s].join(' '); },
        remove(...cs) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); cs.forEach((c) => s.delete(c)); self.className = [...s].join(' '); },
        toggle(c, f) { const next = f !== undefined ? !!f : !this.contains(c); if (next) this.add(c); else this.remove(c); return next; },
      };
    }
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
    get textContent() { return this.childNodes.map((c) => c.textContent || '').join(''); }
    get firstChild() { return this.childNodes[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { const ch = this.children; return ch[ch.length - 1] || null; }
    get attributes() { return [...this.attrs.entries()].map(([name, value]) => ({ name, value })); }
    get textContent() { return this.childNodes.map((c) => c.textContent || '').join(''); }
    set textContent(v) {
      this.childNodes = v === '' || v == null ? [] : [new MockText(String(v), this.ownerDocument)];
      this.childNodes.forEach((c) => { c.parentNode = this; });
    }
    get outerHTML() {
      const tag = this.tagName.toLowerCase();
      const attrStr = [...this.attrs.entries()].map(([k, v]) => ` ${k}="${escapeHtmlBasic(v)}"`).join('');
      const isRawText = tag === 'style' || tag === 'script';
      const inner = this.childNodes
        .map((c) => (isRawText && c.nodeType === 3 ? c.nodeValue : c.outerHTML))
        .join('');
      return `<${tag}${attrStr}>${inner}</${tag}>`;
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    append(...nodes) { nodes.forEach((n) => this.appendChild(typeof n === 'string' ? new MockText(n, this.ownerDocument) : n)); }
    appendChild(n) {
      if (this === this.ownerDocument.body || this === this.ownerDocument.head) {
        this.ownerDocument._bodyOrHeadAppends.push(`${this.tagName}.appendChild(${n.tagName || 'TEXT'})`);
      }
      if (n.parentNode) n.remove();
      n.parentNode = this;
      n.parentElement = this;
      this.childNodes.push(n);
      return n;
    }
    insertBefore(n, ref) {
      if (n.parentNode) n.remove();
      const idx = ref ? this.childNodes.indexOf(ref) : -1;
      n.parentNode = this;
      n.parentElement = this;
      if (idx >= 0) this.childNodes.splice(idx, 0, n);
      else this.childNodes.push(n);
      return n;
    }
    after(...nodes) {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      let ref = idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
      nodes.forEach((n) => {
        const node = typeof n === 'string' ? new MockText(n, this.ownerDocument) : n;
        this.parentNode.insertBefore(node, ref);
      });
    }
    cloneNode(deep = false) {
      const c = new MockElement(this.tagName, this.ownerDocument);
      this.attrs.forEach((v, k) => c.attrs.set(k, v));
      c.style.cssText = this.style.cssText;
      if (deep) this.childNodes.forEach((ch) => c.appendChild(ch.cloneNode(true)));
      return c;
    }
    contains(other) { for (let cur = other; cur; cur = cur.parentNode) if (cur === this) return true; return false; }
    matches(sel) { return matchesSelector(this, sel); }
    closest(sel) { for (let cur = this; cur && cur.nodeType === 1; cur = cur.parentElement) if (cur.matches(sel)) return cur; return null; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => { for (const ch of node.children) { if (ch.matches(sel)) out.push(ch); walk(ch); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    getBoundingClientRect() {
      if (this._rectFn) return this._rectFn();
      return { width: 120, height: 32, top: 0 };
    }
    addEventListener(ev, fn) { const list = this.listeners.get(ev) || []; list.push(fn); this.listeners.set(ev, list); }
    dispatchEvent(ev) {
      this.ownerDocument._mutations.push('dispatchEvent:' + ev.type);
      const list = this.listeners.get(ev.type) || [];
      list.forEach((fn) => fn(ev));
    }
    click() {
      const ev = { type: 'click', button: 0, preventDefault() {}, stopPropagation() {} };
      if (typeof this.onclick === 'function') this.onclick(ev);
      const list = this.listeners.get('click') || [];
      list.forEach((fn) => fn(ev));
    }
    mousedown(opts = {}) {
      const ev = { type: 'mousedown', button: 0, shiftKey: !!opts.shiftKey, preventDefault() {}, stopPropagation() {} };
      if (typeof this.onmousedown === 'function') this.onmousedown(ev);
      const list = this.listeners.get('mousedown') || [];
      list.forEach((fn) => fn(ev));
    }
    focus() {}
    select() {}
  }

  const doc = {
    nodeType: 9,
    _title: title,
    _mutations: [],
    _bodyOrHeadAppends: [],
    _scrollWrites: [],
    _shadowsCreated: [],
    _listeners: new Map(),
    shadowStore,
    get title() { return this._title; },
    set title(v) { this._mutations.push('title=' + v); this._title = v; },
    adoptedStyleSheets: [],
    createElement(t) { return new MockElement(t, doc); },
    createElementNS(_ns, t) { return new MockElement(t, doc); },
    adoptNode(node) {
      const rebind = (n) => { n.ownerDocument = doc; n.childNodes.forEach(rebind); };
      if (node.parentNode) node.remove();
      rebind(node);
      return node;
    },
    importNode(node, deep) { return doc.adoptNode(node.cloneNode(deep)); },
    createTreeWalker(root) {
      const texts = [];
      const walk = (n) => { for (const ch of n.childNodes) { if (ch.nodeType === 3) texts.push(ch); else walk(ch); } };
      walk(root);
      let idx = 0;
      return { nextNode: () => texts[idx++] || null };
    },
    querySelectorAll(sel) { return this.documentElement.querySelectorAll(sel); },
    querySelector(sel) { return this.documentElement.querySelector(sel); },
    getElementById(id) { return this.querySelector('#' + id); },
    addEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      list.push(fn);
      this._listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      this._listeners.set(type, list.filter((f) => f !== fn));
    },
    execCommand() { return true; },
  };
  doc.documentElement = new MockElement('html', doc);
  doc.head = new MockElement('head', doc);
  doc.body = new MockElement('body', doc);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc._mutations.length = 0;
  doc._bodyOrHeadAppends.length = 0;

  const el = (tag, attrs = {}, children = []) => {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    for (const ch of children) node.appendChild(typeof ch === 'string' ? new MockText(ch, doc) : ch);
    return node;
  };
  return { doc, el };
}

export function buildVirtualizedChatGptHost() {
  const { doc, el } = createMockDOM('ChatGPT - 虚拟列表测试');
  doc.head.appendChild(el('link', { rel: 'stylesheet', href: 'https://cdn.oaistatic.com/assets/app.css' }));

  const scroller = el('div', { class: 'thread-scroll-container' });
  scroller._clientHeight = 700;
  scroller._scrollHeight = 2400;
  scroller._rectFn = () => ({ width: 768, height: 700, top: 60 });

  const transcript = el('div', { 'data-rail-chat-transcript': 'true' });
  transcript._rectFn = () => ({ width: 768, height: 2400, top: 60 - scroller.scrollTop });
  scroller.appendChild(transcript);
  doc.body.appendChild(scroller);

  let turn2Hydrated = false;
  const makeTurnNode = (uuid, qText, aText, absY, isTurn2 = false) => {
    const pending = isTurn2 && !turn2Hydrated;
    const node = el('div', {
      'data-turn-key': uuid,
      'data-virtualized-turn': '',
      ...(pending ? { 'data-talvt-turn-state': 'pending' } : {}),
    }, pending ? [] : [
      el('div', { class: 'turn-outer-wrap', 'data-content-search-unit-key': `${uuid}:0:user` }, [
        el('div', { 'data-user-message-bubble': 'true' }, [qText]),
      ]),
      el('div', { class: 'turn-outer-wrap', 'data-content-search-unit-key': `${uuid}:1:assistant` }, [
        el('div', { 'data-response-body': uuid }, [
          el('div', { 'data-markdown-text-style': 'assistant-message' }, [
            el('p', {}, [aText]),
            ...(isTurn2 ? [el('div', { 'data-markdown-table': 'true' }, [
              el('div', { 'data-block-actions': 'true' }, [el('button', { type: 'button', 'aria-label': '复制表格' }, [el('svg')])]),
              el('table', {}, [el('tr', {}, [el('th', {}, ['项目']), el('td', {}, ['Turn 2 表格'])])]),
            ])] : []),
          ]),
        ]),
        el('div', { class: 'turn-action-controls' }, [
          el('button', { type: 'button', 'aria-label': '复制' }, [el('svg')]),
          el('button', { type: 'button', 'aria-label': '反馈' }, [el('svg')]),
        ]),
      ]),
    ]);
    node._rectFn = () => ({ width: 768, height: 560, top: 60 + absY - scroller.scrollTop });
    return node;
  };

  const turnSpecs = [
    { uuid: 'uuid-aaa-1111', q: '第1轮提问：函数单调性', a: '第1轮回答：先求定义域再求导。', absY: 0, isTurn2: false },
    { uuid: 'uuid-bbb-2222', q: '第2轮提问：列出错题表', a: '第2轮回答：错题汇总如下。', absY: 600, isTurn2: true },
    { uuid: 'uuid-ccc-3333', q: '第3轮提问：三角函数周期', a: '第3轮回答：注意 omega 系数。', absY: 1200, isTurn2: false },
    { uuid: 'uuid-ddd-4444', q: '第4轮提问：给出复习计划', a: '第4轮回答：每天复盘 2 道题。', absY: 1800, isTurn2: false },
  ];

  const renderVisibleWindow = () => {
    transcript.childNodes = [];
    const top = scroller.scrollTop;
    const bottom = top + scroller.clientHeight;
    // Reverse DOM mount order to verify visual absY sorting is unaffected by recycled DOM slots
    const visible = turnSpecs.filter((t) => (t.absY + 560) > top && t.absY < bottom).reverse();
    visible.forEach((t) => {
      const node = makeTurnNode(t.uuid, t.q, t.a, t.absY, t.isTurn2);
      node.parentNode = transcript;
      node.parentElement = transcript;
      transcript.childNodes.push(node);
    });
  };

  scroller._onScrollSet = (newTop) => {
    renderVisibleWindow();
    if (!turn2Hydrated && newTop <= 600 && newTop + 700 > 600) {
      setTimeout(() => {
        turn2Hydrated = true;
        renderVisibleWindow();
      }, 25);
    }
  };

  scroller._scrollTop = 1200;
  renderVisibleWindow();
  doc._mutations.length = 0;
  doc._bodyOrHeadAppends.length = 0;
  doc._scrollWrites.length = 0;
  doc._shadowsCreated.length = 0;
  return { doc, scroller };
}

export function buildDeepSeekHost() {
  const { doc, el } = createMockDOM('DeepSeek');
  doc.body.appendChild(
    el('div', { class: 'ds-virtual-list' }, [
      el('div', { 'data-virtual-list-item-key': '0' }, [el('div', { class: 'ds-markdown' }, ['Hi'])]),
    ])
  );
  doc._mutations.length = 0;
  doc._bodyOrHeadAppends.length = 0;
  return { doc };
}

export function loadHtmlFixtureIntoMockDOM(fixturePath) {
  const html = fs.readFileSync(fixturePath, 'utf8');
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const decodeEntities = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');

  const { doc } = createMockDOM(titleMatch ? decodeEntities(titleMatch[1].trim()) : 'Fixture');
  const voidTags = new Set(['meta', 'link', 'br', 'hr', 'img', 'input', 'source', 'track', 'wbr', 'area', 'base', 'col', 'embed', 'param']);
  const stripped = html
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const bodyMatch = stripped.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : stripped;

  const stack = [doc.body];
  let seq = 0;
  const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(bodyHtml))) {
    if (m[5] !== undefined) {
      const txt = decodeEntities(m[5]);
      if (txt.trim()) {
        const parent = stack[stack.length - 1];
        const tNode = doc.createElement('span');
        const textOnly = txt;
        // Append a raw text node via textContent trick or createTreeWalker compatibility
        const temp = doc.createElement('div');
        temp.textContent = textOnly;
        parent.appendChild(temp.firstChild);
        void tNode;
      }
      continue;
    }
    const isClose = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrStr = m[3] || '';
    const isSelfClose = m[4] === '/' || voidTags.has(tag);

    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tagName.toLowerCase() === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const node = doc.createElement(tag);
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let am;
    while ((am = attrRe.exec(attrStr))) {
      node.setAttribute(am[1], decodeEntities(am[2] ?? am[3] ?? am[4] ?? ''));
    }

    const idx = ++seq;
    const isContainer =
      tag === 'main' ||
      tag === 'chat-window-content' ||
      tag === 'infinite-scroller' ||
      node.hasAttribute('data-rail-chat-transcript') ||
      node.hasAttribute('data-claude-chat-column') ||
      node.getAttribute('data-testid') === 'transcript-list' ||
      node.getAttribute('data-testid') === 'conversation-shell' ||
      node.classList.contains('ds-virtual-list') ||
      node.classList.contains('cr-message-list-viewport') ||
      node.classList.contains('ic-workspace') ||
      node.classList.contains('ic-scroll-thread') ||
      node.classList.contains('thread-scroll-container');
    if (isContainer) {
      node._rectFn = () => ({ width: 768, height: 600, top: 0 });
      node._clientHeight = 600;
      node._scrollHeight = 1800;
    } else {
      node._rectFn = () => ({ width: 700, height: 48, top: idx * 20 });
    }

    stack[stack.length - 1].appendChild(node);
    if (!isSelfClose) stack.push(node);
  }

  doc._mutations.length = 0;
  doc._bodyOrHeadAppends.length = 0;
  doc._scrollWrites.length = 0;
  doc._shadowsCreated.length = 0;
  return { doc };
}

export function runUserscriptInSandbox({
  hostname,
  href,
  hostDoc,
  openImpl,
  gmOpenImpl,
  clipboardWrite,
  initialGmStore,
  showDirectoryPickerImpl,
  allowConsoleError = false,
  consoleImpl = null,
}) {
  const src = fs.readFileSync(DIST_USER_JS_PATH, 'utf8');
  const gmStore = new Map(initialGmStore ? Object.entries(initialGmStore) : []);
  const blobUrls = new Map();
  let blobSeq = 0;
  let lsTouched = false;
  let observerCount = 0;
  let intervalCount = 0;
  let menuSeq = 0;
  const menuMap = new Map();

  const origPushState = function pushState() {};
  const origReplaceState = function replaceState() {};
  const historyObj = { pushState: origPushState, replaceState: origReplaceState };

  const InstrumentedBlob = class extends Blob {
    constructor(parts, opts) { super(parts, opts); this._rawParts = parts; }
  };
  const MockURL = class extends URL {};
  MockURL.createObjectURL = (b) => {
    const id = `blob:https://${hostname}/${++blobSeq}`;
    blobUrls.set(id, b._rawParts ? b._rawParts.join('') : '');
    return id;
  };
  MockURL.revokeObjectURL = () => {};

  const parsedLoc = new URL(href || `https://${hostname}/c/test`);
  const locObj = {
    hostname: parsedLoc.hostname || hostname,
    href: parsedLoc.href,
    origin: parsedLoc.origin,
    pathname: parsedLoc.pathname,
    search: parsedLoc.search,
  };

  const instrumented = src.replace(
    /(\}\)\(\);\s*)$/,
    `  globalThis.__TEST_EXPORTS__ = {
    CFG, SITE, SITE_KEY, SAFE_MODE, BUILTIN_ADAPTERS,
    loadPrintDensity, savePrintDensity,
    loadExportPreset, saveExportPreset,
    loadReasoningMode, saveReasoningMode,
    loadUiTheme, saveUiTheme,
    loadSafeFloatingTrigger, saveSafeFloatingTrigger,
    loadCustomRules, saveCustomRules, parseCustomRulesJson, validateAdapterContract,
    formatConversationMarkdown, buildContextPacket, buildDeterministicFilename,
    parseFrontmatter, mergeProtectiveFrontmatter, saveNoteToLocalVault, openInObsidianWithGuard,
    detectCollapsedThinking, buildMarkdown, assembleDetachedMarkdown, collectExportMetadata,
    buildContextPacketFromStore, buildRoot,
    buildPrintContentCss, buildIframePrintCss, buildDetachedPreviewCss, buildScopedPluginCss, tidyLayout, openPureCssBlobTab,
    dumpDebug, generateAdapterSkeleton, collectDiagnosticsReport,
    isPanelOpen, closeActivePanel,
    readTurns, unitsOf, roleOf, cleanClone, pruneEmptyWrappers, domToMarkdown,
    classifyCopyButton, injectButtons, isUserButton,
    collect, collectSingleTurn, listEntries, prepareMarkdownExport,
    safeExtractConversationId, safeExtractModel, safeExtractTitle, safeExtractThinking,
    callHook,
  };
$1`
  );

  const windowListeners = new Map();
  const sandbox = {
    window: {
      top: null, self: null,
      location: { ...locObj },
      open: openImpl,
      showDirectoryPicker: showDirectoryPickerImpl,
      addEventListener(type, fn) {
        const list = windowListeners.get(type) || [];
        list.push(fn);
        windowListeners.set(type, list);
      },
      removeEventListener(type, fn) {
        const list = windowListeners.get(type) || [];
        windowListeners.set(type, list.filter((f) => f !== fn));
      },
    },
    location: { ...locObj },
    history: historyObj,
    navigator: { language: 'zh-CN', clipboard: { writeText: clipboardWrite || (async () => {}) } },
    document: hostDoc,
    Element: hostDoc.documentElement.constructor,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_POSITION_FOLLOWING: 4, DOCUMENT_POSITION_PRECEDING: 2 },
    NodeFilter: { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
    getComputedStyle: (e) => ({
      display: 'block',
      visibility: 'visible',
      overflowY: (e.className === 'thread-scroll-container' || e.classList.contains('ic-scroll-thread') || e.classList.contains('cr-message-list-viewport') || e.hasAttribute('data-claude-chat-column')) ? 'auto' : 'visible',
      overflowX: 'visible',
      fontFamily: 'sans-serif',
    }),
    CSSStyleSheet: class { replaceSync(css) { this.css = css; } },
    Blob: InstrumentedBlob,
    URL: MockURL,
    localStorage: {
      getItem: () => { lsTouched = true; return null; },
      setItem: () => { lsTouched = true; },
    },
    GM_getValue: (k, d) => (gmStore.has(k) ? gmStore.get(k) : d),
    GM_setValue: (k, v) => gmStore.set(k, v),
    GM_openInTab: gmOpenImpl,
    GM_addStyle: () => {},
    GM_registerMenuCommand: (name, fn) => {
      const id = ++menuSeq;
      menuMap.set(id, { id, name, fn });
      return id;
    },
    GM_unregisterMenuCommand: (id) => { menuMap.delete(id); },
    MutationObserver: class { observe() { observerCount++; } },
    setTimeout: (fn, ms) => {
      const id = setTimeout(fn, ms);
      if (ms > 500 && id && typeof id.unref === 'function') id.unref();
      return id;
    },
    clearTimeout,
    setInterval: () => { intervalCount++; return 1; },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    alert: (m) => { throw new Error('Unexpected alert: ' + m); },
    console: {
      ...(consoleImpl || console),
      error: (...args) => {
        if (!allowConsoleError) {
          throw new Error('Unexpected console.error: ' + args.map((a) => (a && a.message) || String(a)).join(' '));
        }
        (consoleImpl || console).error(...args);
      },
    },
  };
  sandbox.window.top = sandbox.window;
  sandbox.window.self = sandbox.window;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(instrumented, sandbox);
  return {
    api: sandbox.__TEST_EXPORTS__,
    origPushState, origReplaceState, historyObj, gmStore, blobUrls, menuMap,
    findMenu(pattern) {
      const list = [...menuMap.values()];
      const match = list.find((m) => (pattern instanceof RegExp ? pattern.test(m.name) : m.name.includes(pattern)));
      if (!match) throw new Error(`Menu matching ${pattern} not found in: ${list.map((m) => m.name).join(' | ')}`);
      return match;
    },
    dispatchWindowKeydown(ev) {
      const eventObj = {
        preventDefault() {},
        stopPropagation() {},
        ...ev,
      };
      (windowListeners.get('keydown') || []).forEach((fn) => fn(eventObj));
    },
    dispatchDocumentKeydown(ev) {
      const eventObj = {
        preventDefault() {},
        stopPropagation() {},
        ...ev,
      };
      (hostDoc._listeners.get('keydown') || []).slice().forEach((fn) => fn(eventObj));
    },
    get lsTouched() { return lsTouched; },
    get observerCount() { return observerCount; },
    get intervalCount() { return intervalCount; },
  };
}
