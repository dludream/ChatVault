import { loadUiTheme } from './config.js';

const ICON_PATHS = {
  brand: [
    ['path', { d: 'M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z' }],
    ['path', { d: 'M8 5v14' }],
    ['path', { d: 'M12 10h4' }],
    ['path', { d: 'M12 14h3' }],
  ],
  export: [
    ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
    ['polyline', { points: '14 2 14 8 20 8' }],
    ['path', { d: 'M12 12v6' }],
    ['path', { d: 'm9 15 3 3 3-3' }],
  ],
  scan: [
    ['path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
    ['path', { d: 'M3 3v5h5' }],
    ['path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }],
    ['path', { d: 'M16 16h5v5' }],
  ],
  search: [
    ['circle', { cx: '11', cy: '11', r: '7' }],
    ['path', { d: 'm20 20-3.5-3.5' }],
  ],
  check: [
    ['path', { d: 'M5 12.5 9.5 17 19 7.5', 'stroke-width': '2.2' }],
  ],
  pdf: [
    ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
    ['polyline', { points: '14 2 14 8 20 8' }],
    ['path', { d: 'M8 13h8' }],
    ['path', { d: 'M8 17h5' }],
  ],
  markdown: [
    ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' }],
    ['path', { d: 'M7 15V9l2.5 3L12 9v6' }],
    ['path', { d: 'M17 9v6' }],
    ['path', { d: 'm15 13 2 2 2-2' }],
  ],
  context: [
    ['polyline', { points: '16 18 22 12 16 6' }],
    ['polyline', { points: '8 6 2 12 8 18' }],
    ['path', { d: 'm14 4-4 16' }],
  ],
  diagnostics: [
    ['path', { d: 'M3 12h4l2.5-6 4 12 2.5-6H21' }],
  ],
  rules: [
    ['path', { d: 'M8 4H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2' }],
  ],
  settings: [
    ['circle', { cx: '12', cy: '12', r: '3' }],
    ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }],
  ],
  sun: [
    ['circle', { cx: '12', cy: '12', r: '4' }],
    ['path', { d: 'M12 2v2' }],
    ['path', { d: 'M12 20v2' }],
    ['path', { d: 'm4.93 4.93 1.41 1.41' }],
    ['path', { d: 'm17.66 17.66 1.41 1.41' }],
    ['path', { d: 'M2 12h2' }],
    ['path', { d: 'M20 12h2' }],
    ['path', { d: 'm6.34 17.66-1.41 1.41' }],
    ['path', { d: 'm19.07 4.93-1.41 1.41' }],
  ],
  moon: [
    ['path', { d: 'M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z' }],
  ],
  auto: [
    ['rect', { x: '3', y: '4', width: '18', height: '13', rx: '2' }],
    ['path', { d: 'M8 20h8' }],
    ['path', { d: 'M12 17v3' }],
  ],
  copy: [
    ['rect', { x: '9', y: '9', width: '11', height: '11', rx: '2' }],
    ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
  ],
  download: [
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
    ['polyline', { points: '7 10 12 15 17 10' }],
    ['line', { x1: '12', y1: '15', x2: '12', y2: '3' }],
  ],
  vault: [
    ['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
  ],
  obsidian: [
    ['path', { d: 'M12 2 5 7l2 11 5 4 5-4 2-11z' }],
    ['path', { d: 'M12 2v20' }],
  ],
  close: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
  warn: [
    ['path', { d: 'm10.29 3.86-7.5 13A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.71-3.14l-7.5-13a2 2 0 0 0-3.42 0z' }],
    ['line', { x1: '12', y1: '9', x2: '12', y2: '13' }],
    ['line', { x1: '12', y1: '17', x2: '12.01', y2: '17' }],
  ],
  ok: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }],
  ],
  print: [
    ['polyline', { points: '6 9 6 2 18 2 18 9' }],
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2' }],
    ['rect', { x: '6', y: '14', width: '12', height: '8' }],
  ],
  more: [
    ['circle', { cx: '12', cy: '12', r: '1.2' }],
    ['circle', { cx: '19', cy: '12', r: '1.2' }],
    ['circle', { cx: '5', cy: '12', r: '1.2' }],
  ],
  code: [
    ['polyline', { points: '16 18 22 12 16 6' }],
    ['polyline', { points: '8 6 2 12 8 18' }],
  ],
  trash: [
    ['path', { d: 'M3 6h18' }],
    ['path', { d: 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2' }],
    ['path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }],
  ],
  shield: [
    ['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }],
    ['path', { d: 'm9 12 2 2 4-4' }],
  ],
  info: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['line', { x1: '12', y1: '16', x2: '12', y2: '12' }],
    ['line', { x1: '12', y1: '8', x2: '12.01', y2: '8' }],
  ],
  external: [
    ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
    ['polyline', { points: '15 3 21 3 21 9' }],
    ['line', { x1: '10', y1: '14', x2: '21', y2: '3' }],
  ],
};

export function detectHostDarkTheme(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return false;
  const targets = [doc.documentElement, doc.body].filter(Boolean);
  for (const el of targets) {
    if (el.classList && el.classList.contains('dark')) return true;
    const dataTheme = typeof el.getAttribute === 'function'
      ? (el.getAttribute('data-theme') || el.getAttribute('data-cr-theme') || el.getAttribute('data-color-mode') || '').toLowerCase()
      : '';
    if (dataTheme === 'dark') return true;
  }
  for (const el of targets) {
    if (el.classList && el.classList.contains('light')) return false;
    const dataTheme = typeof el.getAttribute === 'function'
      ? (el.getAttribute('data-theme') || el.getAttribute('data-cr-theme') || el.getAttribute('data-color-mode') || '').toLowerCase()
      : '';
    if (dataTheme === 'light') return false;
  }
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !!window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  } catch (_) {}
  return false;
}

export function resolveEffectiveTheme(pref = loadUiTheme(), doc = typeof document !== 'undefined' ? document : null) {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  return detectHostDarkTheme(doc) ? 'dark' : 'light';
}

export function createIcon(name, size = 16, targetDoc = document) {
  const docRef = targetDoc || document;
  const svg = docRef.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const attrs = {
    viewBox: '0 0 24 24',
    width: String(size),
    height: String(size),
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  svg.style.flexShrink = '0';
  const shapes = ICON_PATHS[name] || ICON_PATHS.export;
  for (const [tag, shapeAttrs] of shapes) {
    const node = docRef.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(shapeAttrs)) node.setAttribute(k, v);
    svg.appendChild(node);
  }
  return svg;
}

export function buildThemeTokensCss(selector = ':host, [data-cv-theme]') {
  return `
${selector}{
  --cv-font-sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  --cv-font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --cv-bg:#ffffff;
  --cv-bg-subtle:#f6f7f9;
  --cv-bg-hover:#eef0f4;
  --cv-bg-elevated:#ffffff;
  --cv-border:#e2e5ec;
  --cv-border-strong:#cfd5e1;
  --cv-text:#111318;
  --cv-text-secondary:#4b5563;
  --cv-text-muted:#717a8a;
  --cv-accent:#18181b;
  --cv-accent-hover:#2e3038;
  --cv-accent-fg:#ffffff;
  --cv-brand:#2563eb;
  --cv-brand-soft:rgba(37,99,235,0.09);
  --cv-brand-border:rgba(37,99,235,0.28);
  --cv-user-bg:#eff6ff;
  --cv-user-fg:#1d4ed8;
  --cv-asst-bg:#ecfdf5;
  --cv-asst-fg:#047857;
  --cv-other-bg:#f3f4f6;
  --cv-other-fg:#4b5563;
  --cv-warn-bg:#fffbeb;
  --cv-warn-border:#fde68a;
  --cv-warn-fg:#92400e;
  --cv-ok-bg:#ecfdf5;
  --cv-ok-border:#a7f3d0;
  --cv-ok-fg:#047857;
  --cv-err-bg:#fef2f2;
  --cv-err-border:#fecaca;
  --cv-err-fg:#b91c1c;
  --cv-backdrop:rgba(15,18,25,0.42);
  --cv-shadow:0 24px 64px -12px rgba(15,18,25,0.28),0 0 0 1px rgba(15,18,25,0.06);
  --cv-shadow-sm:0 8px 24px rgba(15,18,25,0.12),0 0 0 1px rgba(15,18,25,0.06);
  --cv-canvas:#eef0f4;
  color-scheme:light;
}
:host([data-cv-theme="dark"]), [data-cv-theme="dark"]{
  --cv-bg:#141519;
  --cv-bg-subtle:#1b1d23;
  --cv-bg-hover:#242730;
  --cv-bg-elevated:#1e2027;
  --cv-border:rgba(255,255,255,0.10);
  --cv-border-strong:rgba(255,255,255,0.18);
  --cv-text:#f3f4f6;
  --cv-text-secondary:#a1a7b3;
  --cv-text-muted:#737a87;
  --cv-accent:#f3f4f6;
  --cv-accent-hover:#ffffff;
  --cv-accent-fg:#111318;
  --cv-brand:#60a5fa;
  --cv-brand-soft:rgba(96,165,250,0.14);
  --cv-brand-border:rgba(96,165,250,0.34);
  --cv-user-bg:rgba(59,130,246,0.16);
  --cv-user-fg:#93c5fd;
  --cv-asst-bg:rgba(16,185,129,0.16);
  --cv-asst-fg:#6ee7b7;
  --cv-other-bg:rgba(255,255,255,0.08);
  --cv-other-fg:#a1a7b3;
  --cv-warn-bg:rgba(245,158,11,0.12);
  --cv-warn-border:rgba(245,158,11,0.30);
  --cv-warn-fg:#fcd34d;
  --cv-ok-bg:rgba(16,185,129,0.12);
  --cv-ok-border:rgba(16,185,129,0.30);
  --cv-ok-fg:#6ee7b7;
  --cv-err-bg:rgba(239,68,68,0.14);
  --cv-err-border:rgba(239,68,68,0.32);
  --cv-err-fg:#fca5a5;
  --cv-backdrop:rgba(4,5,8,0.68);
  --cv-shadow:0 28px 72px -12px rgba(0,0,0,0.72),0 0 0 1px rgba(255,255,255,0.08);
  --cv-shadow-sm:0 12px 32px rgba(0,0,0,0.52),0 0 0 1px rgba(255,255,255,0.08);
  --cv-canvas:#0f1014;
  color-scheme:dark;
}`;
}

export function buildPanelStylesCss() {
  return `
:host{all:initial}
*{box-sizing:border-box}
${buildThemeTokensCss()}
@keyframes cv-panel-in{
  from{opacity:0;transform:translateY(6px) scale(0.985)}
  to{opacity:1;transform:translateY(0) scale(1)}
}
@media (prefers-reduced-motion:reduce){
  *{animation:none!important;transition:none!important}
}
.cv-mask{
  position:fixed;inset:0;z-index:2147483647;
  background:var(--cv-backdrop);
  -webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);
  display:flex;align-items:center;justify-content:center;padding:16px;
  font-family:var(--cv-font-sans);color:var(--cv-text);
}
.cv-panel{
  position:relative;width:min(820px,95vw);max-height:88vh;
  display:flex;flex-direction:column;overflow:hidden;
  background:var(--cv-bg);color:var(--cv-text);
  border:1px solid var(--cv-border);border-radius:16px;box-shadow:var(--cv-shadow);
  animation:cv-panel-in .16s cubic-bezier(.16,1,.3,1);
}
.cv-panel button,.cv-panel input,.cv-panel textarea{font-family:inherit}
.cv-panel button:focus-visible,.cv-panel input:focus-visible,.cv-panel textarea:focus-visible,.cv-panel a:focus-visible{
  outline:2px solid var(--cv-brand);outline-offset:1px;
}
.cv-header{
  position:relative;display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  padding:12px 18px;border-bottom:1px solid var(--cv-border);background:var(--cv-bg);
}
.cv-brand{display:flex;align-items:center;gap:8px;min-width:0}
.cv-brand-mark{
  width:28px;height:28px;border-radius:8px;
  display:flex;align-items:center;justify-content:center;
  background:var(--cv-accent);color:var(--cv-accent-fg);flex-shrink:0;
}
.cv-brand-name{font-size:14.5px;font-weight:650;letter-spacing:-0.01em;color:var(--cv-text)}
.cv-site-pill{
  display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;
  font-size:11.5px;font-weight:500;background:var(--cv-bg-subtle);
  border:1px solid var(--cv-border);color:var(--cv-text-secondary);
}
.cv-safe-dot{
  width:6px;height:6px;border-radius:50%;background:#10b981;
  box-shadow:0 0 0 2px rgba(16,185,129,0.2);
}
.cv-nav{
  display:inline-flex;align-items:center;padding:3px;gap:2px;margin-left:auto;
  border-radius:10px;background:var(--cv-bg-subtle);border:1px solid var(--cv-border);
}
.cv-nav-btn{
  display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border:0;border-radius:7px;
  background:transparent;color:var(--cv-text-secondary);font-size:12.5px;font-weight:500;
  cursor:pointer;transition:background .12s,color .12s;
}
.cv-nav-btn:hover{color:var(--cv-text);background:var(--cv-bg-hover)}
.cv-nav-btn[aria-selected="true"]{
  background:var(--cv-bg-elevated);color:var(--cv-text);font-weight:600;
  box-shadow:0 1px 2px rgba(0,0,0,.08);
}
.cv-header-actions{display:inline-flex;align-items:center;gap:6px;margin-left:4px}
.cv-icon-btn{
  width:30px;height:30px;border-radius:8px;border:1px solid transparent;
  background:transparent;color:var(--cv-text-secondary);
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;
  transition:background .12s,color .12s,border-color .12s;
}
.cv-icon-btn:hover{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border)}
.cv-icon-btn[aria-expanded="true"]{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border-strong)}

.cv-popover{
  position:absolute;top:calc(100% + 6px);right:18px;width:296px;z-index:20;
  background:var(--cv-bg-elevated);border:1px solid var(--cv-border-strong);
  border-radius:12px;box-shadow:var(--cv-shadow-sm);padding:12px 14px;
  display:none;flex-direction:column;gap:12px;
}
.cv-popover.cv-open{display:flex}
.cv-pop-title{font-size:12.5px;font-weight:600;color:var(--cv-text)}
.cv-pop-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.cv-pop-label{font-size:12.5px;color:var(--cv-text-secondary)}
.cv-pop-hint{font-size:11.5px;line-height:1.45;color:var(--cv-text-muted);margin-top:3px}
.cv-switch{
  position:relative;width:36px;height:20px;border-radius:999px;border:1px solid var(--cv-border-strong);
  background:var(--cv-bg-hover);cursor:pointer;padding:0;flex-shrink:0;transition:background .15s,border-color .15s;
}
.cv-switch::after{
  content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;
  background:var(--cv-text-secondary);transition:transform .15s,background .15s;
}
.cv-switch[aria-checked="true"]{background:var(--cv-brand);border-color:var(--cv-brand)}
.cv-switch[aria-checked="true"]::after{transform:translateX(16px);background:#fff}

.cv-kbd-group{display:inline-flex;align-items:center;gap:4px}
.cv-kbd{
  display:inline-flex;align-items:center;justify-content:center;padding:1px 6px;min-width:22px;height:20px;
  border-radius:5px;border:1px solid var(--cv-border-strong);background:var(--cv-bg-subtle);
  font-family:var(--cv-font-mono);font-size:11px;color:var(--cv-text-secondary);
}

.cv-view{display:none;flex-direction:column;flex:1;min-height:0;overflow:hidden}
.cv-view.cv-active{display:flex}

.cv-subhead{
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  padding:12px 18px 8px;
}
.cv-title{font-size:15px;font-weight:600;color:var(--cv-text)}
.cv-count-badge{
  margin-left:auto;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;
  background:var(--cv-brand-soft);color:var(--cv-brand);border:1px solid var(--cv-brand-border);
  font-variant-numeric:tabular-nums;
}

.cv-banner{
  margin:0 18px 10px;padding:8px 12px;border-radius:10px;
  display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:1.48;
  background:var(--cv-warn-bg);color:var(--cv-warn-fg);border:1px solid var(--cv-warn-border);
}
.cv-banner svg{margin-top:1px}

.cv-toolbar{padding:0 18px 10px;display:flex;flex-direction:column;gap:8px}
.cv-quick-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.cv-chip-btn{
  padding:4px 10px;border-radius:7px;font-size:12px;font-weight:500;cursor:pointer;
  border:1px solid var(--cv-border);background:var(--cv-bg);color:var(--cv-text-secondary);
  transition:background .12s,color .12s,border-color .12s;
}
.cv-chip-btn:hover{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border-strong)}

.cv-search-wrap{position:relative;display:flex;align-items:center}
.cv-search-icon{
  position:absolute;left:11px;color:var(--cv-text-muted);pointer-events:none;display:flex;align-items:center;
}
.cv-search{
  width:100%;padding:8px 12px 8px 34px;border-radius:9px;
  border:1px solid var(--cv-border);background:var(--cv-bg-subtle);color:var(--cv-text);
  font-size:13px;outline:none;transition:border-color .12s,background .12s;
}
.cv-search:focus{border-color:var(--cv-brand);background:var(--cv-bg)}
.cv-search::placeholder{color:var(--cv-text-muted)}

.cv-list{
  flex:1;min-height:140px;overflow-y:auto;padding:8px 14px;
  border-top:1px solid var(--cv-border);border-bottom:1px solid var(--cv-border);
  background:var(--cv-bg);
}
.cv-list::-webkit-scrollbar{width:7px}
.cv-list::-webkit-scrollbar-thumb{background:var(--cv-border-strong);border-radius:999px}

.cv-row{
  display:flex;gap:10px;align-items:flex-start;padding:9px 11px;margin:3px 0;
  border-radius:10px;cursor:pointer;user-select:none;
  border:1px solid transparent;transition:background .1s,border-color .1s;
}
.cv-row:hover{background:var(--cv-bg-subtle)}
.cv-row[aria-checked="true"]{
  background:var(--cv-brand-soft);border-color:var(--cv-brand-border);
}
.cv-checkbox{
  flex:none;width:18px;height:18px;margin-top:2px;border-radius:5px;
  border:1.5px solid var(--cv-border-strong);background:var(--cv-bg);
  display:flex;align-items:center;justify-content:center;color:var(--cv-accent-fg);
  transition:background .12s,border-color .12s;
}
.cv-row[aria-checked="true"] .cv-checkbox{
  background:var(--cv-brand);border-color:var(--cv-brand);color:#fff;
}
.cv-row-idx{
  flex:none;font-size:11.5px;font-weight:500;color:var(--cv-text-muted);
  font-variant-numeric:tabular-nums;margin-top:3px;min-width:26px;
}
.cv-role-pill{
  flex:none;font-size:11px;font-weight:600;padding:2px 8px;border-radius:6px;margin-top:1px;
}
.cv-role-user{background:var(--cv-user-bg);color:var(--cv-user-fg)}
.cv-role-asst{background:var(--cv-asst-bg);color:var(--cv-asst-fg)}
.cv-role-other{background:var(--cv-other-bg);color:var(--cv-other-fg)}
.cv-row-text{
  font-size:13.5px;line-height:1.48;color:var(--cv-text);word-break:break-word;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
}

.cv-tip-strip{
  padding:6px 18px 0;font-size:11.5px;color:var(--cv-text-muted);background:var(--cv-bg);
}

.cv-dock{
  padding:12px 18px 14px;display:flex;flex-direction:column;gap:10px;background:var(--cv-bg);
}
.cv-mode-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.cv-mode-tabs{
  display:inline-flex;padding:3px;gap:2px;border-radius:10px;
  background:var(--cv-bg-subtle);border:1px solid var(--cv-border);
}
.cv-mode-btn{
  display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border:0;border-radius:7px;
  background:transparent;color:var(--cv-text-secondary);font-size:12.5px;font-weight:500;cursor:pointer;
  transition:background .12s,color .12s;
}
.cv-mode-btn:hover{color:var(--cv-text)}
.cv-mode-btn[aria-selected="true"]{
  background:var(--cv-accent);color:var(--cv-accent-fg);font-weight:600;
}

.cv-seg-group{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.cv-seg-label{font-size:12px;color:var(--cv-text-secondary);white-space:nowrap}
.cv-seg{
  display:inline-flex;border:1px solid var(--cv-border);border-radius:8px;overflow:hidden;
  background:var(--cv-bg);
}
.cv-seg button{
  padding:4px 9px;border:0;font-size:12px;cursor:pointer;
  background:transparent;color:var(--cv-text-secondary);transition:background .12s,color .12s;
}
.cv-seg button + button{border-left:1px solid var(--cv-border)}
.cv-seg button:hover{background:var(--cv-bg-hover);color:var(--cv-text)}
.cv-seg button[aria-pressed="true"]{background:var(--cv-accent);color:var(--cv-accent-fg);font-weight:600}

.cv-options-card{
  background:var(--cv-bg-subtle);border:1px solid var(--cv-border);border-radius:11px;
  padding:10px 12px;display:flex;flex-direction:column;gap:8px;
}
.cv-pane-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cv-tags-input{
  flex:1;min-width:180px;padding:6px 10px;border:1px solid var(--cv-border);border-radius:8px;
  font-size:12.5px;outline:none;background:var(--cv-bg);color:var(--cv-text);
}
.cv-tags-input:focus{border-color:var(--cv-brand)}
.cv-ctx-hint{font-size:12.5px;line-height:1.5;color:var(--cv-text-secondary)}

.cv-foot{display:flex;align-items:center;gap:10px;padding-top:2px}
.cv-foot-kbd{font-size:11.5px;color:var(--cv-text-muted);margin-left:auto}
.cv-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:7px 13px;border-radius:9px;font-size:13px;font-weight:500;cursor:pointer;
  border:1px solid var(--cv-border);background:var(--cv-bg);color:var(--cv-text);
  transition:background .12s,border-color .12s,opacity .12s;
}
.cv-btn:hover{background:var(--cv-bg-hover);border-color:var(--cv-border-strong)}
.cv-btn:disabled{opacity:.42;cursor:not-allowed}
.cv-btn-primary{
  background:var(--cv-accent);border-color:var(--cv-accent);color:var(--cv-accent-fg);font-weight:600;
  padding:7px 16px;
}
.cv-btn-primary:hover:not(:disabled){background:var(--cv-accent-hover);border-color:var(--cv-accent-hover)}
.cv-btn-soft{
  background:var(--cv-brand-soft);border-color:var(--cv-brand-border);color:var(--cv-brand);font-weight:600;
}
.cv-btn-soft:hover:not(:disabled){background:var(--cv-brand);border-color:var(--cv-brand);color:#fff}
.cv-btn-sm{padding:5px 10px;font-size:12px;border-radius:8px}

.cv-empty{
  flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;
  text-align:center;padding:38px 24px;gap:12px;
}
.cv-empty-icon{
  width:46px;height:46px;border-radius:12px;display:flex;align-items:center;justify-content:center;
  background:var(--cv-bg-subtle);border:1px solid var(--cv-border);color:var(--cv-text-secondary);
}
.cv-empty-title{font-size:15.5px;font-weight:600;color:var(--cv-text)}
.cv-empty-desc{font-size:13px;line-height:1.55;max-width:440px;color:var(--cv-text-secondary)}
.cv-empty-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px}

.cv-scroll-body{
  flex:1;overflow-y:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px;
}
.cv-scroll-body::-webkit-scrollbar{width:7px}
.cv-scroll-body::-webkit-scrollbar-thumb{background:var(--cv-border-strong);border-radius:999px}

.cv-diag-grid{
  display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;
}
@media (max-width:600px){.cv-diag-grid{grid-template-columns:1fr}}
.cv-stat-card{
  padding:10px 12px;border-radius:10px;background:var(--cv-bg-subtle);
  border:1px solid var(--cv-border);display:flex;flex-direction:column;gap:3px;min-width:0;
}
.cv-stat-label{font-size:11.5px;color:var(--cv-text-muted)}
.cv-stat-value{
  font-size:13px;font-weight:600;color:var(--cv-text);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.cv-code-preview{
  margin:0;padding:10px 12px;border-radius:10px;border:1px solid var(--cv-border);
  background:var(--cv-bg-subtle);color:var(--cv-text-secondary);
  font-family:var(--cv-font-mono);font-size:11.5px;line-height:1.5;
  max-height:180px;overflow:auto;white-space:pre;
}
.cv-action-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

.cv-rules-meta{
  display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
  padding:9px 12px;border-radius:10px;background:var(--cv-bg-subtle);border:1px solid var(--cv-border);
}
.cv-rules-badge{font-size:12px;font-weight:600;color:var(--cv-brand)}
.cv-rules-hint{font-size:12px;line-height:1.45;color:var(--cv-text-secondary)}
.cv-textarea{
  width:100%;min-height:240px;flex:1;padding:11px 12px;border-radius:10px;
  border:1px solid var(--cv-border);background:var(--cv-bg-subtle);color:var(--cv-text);
  font-family:var(--cv-font-mono);font-size:12.5px;line-height:1.5;resize:vertical;outline:none;
}
.cv-textarea:focus{border-color:var(--cv-brand);background:var(--cv-bg)}
.cv-status-line{min-height:20px;font-size:12.5px;font-weight:500}
.cv-status-ok{color:var(--cv-ok-fg)}
.cv-status-err{color:var(--cv-err-fg)}
.cv-about-popover{width:312px;gap:10px}
.cv-about-head{display:flex;align-items:center;gap:8px}
.cv-about-ver{font-size:11px;font-weight:600;padding:1px 7px;border-radius:999px;background:var(--cv-brand-soft);color:var(--cv-brand);border:1px solid var(--cv-brand-border);font-variant-numeric:tabular-nums}
.cv-about-desc{font-size:12px;line-height:1.48;color:var(--cv-text-secondary)}
.cv-about-links{display:flex;flex-direction:column;gap:7px;padding:8px 0;border-top:1px solid var(--cv-border);border-bottom:1px solid var(--cv-border)}
.cv-about-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
.cv-about-row-label{font-size:12px;color:var(--cv-text-muted);flex-shrink:0}
.cv-about-link{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:500;color:var(--cv-brand);text-decoration:none;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cv-about-link:hover{text-decoration:underline}
.cv-about-email-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0}
.cv-about-copy-btn{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:6px;border:1px solid var(--cv-border);background:var(--cv-bg-subtle);color:var(--cv-text-secondary);font-size:11px;cursor:pointer;flex-shrink:0;transition:background .12s,color .12s,border-color .12s}
.cv-about-copy-btn:hover{background:var(--cv-bg-hover);color:var(--cv-text);border-color:var(--cv-border-strong)}
.cv-about-copy-btn.cv-about-copy-ok{color:var(--cv-ok-fg);border-color:var(--cv-ok-border);background:var(--cv-ok-bg)}
.cv-about-foot{font-size:11.5px;color:var(--cv-text-muted);display:flex;align-items:center;justify-content:space-between}`;
}

export function buildToastStylesCss() {
  return `
:host{all:initial}
*{box-sizing:border-box}
${buildThemeTokensCss()}
.cv-toast{
  display:inline-flex;align-items:center;gap:8px;
  padding:9px 14px;border-radius:11px;font-family:var(--cv-font-sans);
  font-size:13px;font-weight:500;line-height:1.4;max-width:min(520px,90vw);
  background:var(--cv-bg-elevated);color:var(--cv-text);
  border:1px solid var(--cv-border-strong);box-shadow:var(--cv-shadow-sm);
}
.cv-toast-ok{color:var(--cv-ok-fg)}
.cv-toast-btn{
  padding:3px 9px;border-radius:7px;border:1px solid var(--cv-border-strong);
  background:var(--cv-bg-subtle);color:var(--cv-text);font-size:12px;cursor:pointer;
}
.cv-toast-btn:hover{background:var(--cv-bg-hover)}`;
}

export function buildFloatingPillStylesCss() {
  return `
:host{all:initial}
*{box-sizing:border-box}
${buildThemeTokensCss()}
.cv-pill{
  display:inline-flex;align-items:center;gap:0;height:38px;padding:0 10px;border-radius:999px;
  border:1px solid var(--cv-border-strong);background:var(--cv-bg-elevated);color:var(--cv-text);
  box-shadow:var(--cv-shadow-sm);cursor:pointer;font-family:var(--cv-font-sans);
  font-size:12.5px;font-weight:600;transition:transform .15s,box-shadow .15s,padding .15s;
}
.cv-pill:hover{transform:translateY(-1px);padding:0 13px}
.cv-pill-label{
  max-width:0;overflow:hidden;white-space:nowrap;opacity:0;
  transition:max-width .18s,opacity .15s,margin .15s;margin-left:0;
}
.cv-pill:hover .cv-pill-label,.cv-pill:focus-visible .cv-pill-label{
  max-width:90px;opacity:1;margin-left:7px;
}
.cv-pill:focus-visible{outline:2px solid var(--cv-brand);outline-offset:2px}`;
}
