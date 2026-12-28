import { CFG, ROLE_PREFIX_RE, THINK_RE, sleep } from './config.js';
import { callHook } from './adapters.js';
import { HOOKS, SITE, T } from './runtime.js';
import { cloneRichNode, getActiveScope, isVisibleEl, outermost, roleOf, unitKeyOf } from './dom.js';

export function idOfTurn(el) {
  const customId = callHook(HOOKS, 'getTurnId', '', el);
  if (customId) return customId;
  return (
    el.getAttribute('data-turn-key') ||
    el.getAttribute('data-virtual-list-item-key') ||
    el.getAttribute('data-testid') ||
    el.getAttribute('data-turn-id') ||
    el.getAttribute('data-message-id') ||
    el.id ||
    ''
  );
}

export function extractTurnIndex(el) {
  const idx = callHook(HOOKS, 'extractTurnIndex', null, el);
  if (idx !== null && !Number.isNaN(idx)) return idx;
  return null;
}

export function readTurns() {
  const scope = getActiveScope();
  let t = outermost([...scope.querySelectorAll(SITE.turnSel)].filter(isVisibleEl));
  if (!t.length && typeof HOOKS.customTurns === 'function') {
    const custom = callHook(HOOKS, 'customTurns', [], scope);
    if (Array.isArray(custom)) t = outermost(custom.filter(isVisibleEl));
  }
  if (t.length) {
    const ids = t.map(idOfTurn);
    const allNonEmpty = ids.every(Boolean);
    const allUnique = allNonEmpty && new Set(ids).size === ids.length;
    return {
      turns: t.map((el, i) => ({ el, id: (allUnique ? ids[i] : '') || 'turn#' + i })),
      stable: allUnique,
    };
  }
  const u = outermost([...scope.querySelectorAll(SITE.unitSel)].filter(isVisibleEl));
  if (u.length) {
    return { turns: u.map((el, i) => ({ el, id: unitKeyOf(el) || 'unit#' + i })), stable: u.every(unitKeyOf) };
  }
  const main = (scope !== document ? scope : null) || document.querySelector('main');
  return { turns: main && isVisibleEl(main) ? [{ el: main, id: 'main' }] : [], stable: false };
}

export async function expandThinkingAsync(roots, expandedEls) {
  if (!CFG.EXPAND_THINKING) return;
  let clicked = 0;
  roots.forEach((root) => {
    root.querySelectorAll('button[aria-expanded="false"], [class*="think-header"]').forEach((btn) => {
      if (THINK_RE.test((btn.textContent || '').trim())) {
        btn.click();
        expandedEls.push(btn);
        clicked++;
      }
    });
  });
  if (clicked > 0) {
    await new Promise((r) => requestAnimationFrame(r));
    await sleep(180);
  }
}

export async function collectSingleTurn(triggerEl) {
  const allTurns = readTurns().turns;
  const idx = allTurns.findIndex((t) => t.el === triggerEl || t.el.contains(triggerEl));

  const targets = [];
  if (idx >= 0) {
    const cur = allTurns[idx];
    const curUnits = unitsOf(cur.el, cur.id);
    const hasUserInside = curUnits.some((u) => roleOf(u.el) === 'user');
    if (!hasUserInside && idx > 0) {
      const prev = allTurns[idx - 1];
      const prevRole = roleOf(prev.el);
      const prevHasUser = prevRole === 'user' || unitsOf(prev.el, prev.id).some((u) => roleOf(u.el) === 'user');
      if (prevHasUser) targets.push(prev);
    }
    targets.push(cur);
  } else {
    const closestTurn = triggerEl.closest(SITE.turnSel) || triggerEl.closest(SITE.unitSel);
    if (closestTurn) {
      targets.push({ el: closestTurn, id: idOfTurn(closestTurn) || unitKeyOf(closestTurn) || 'single#0' });
    }
  }

  if (!targets.length) return [];

  const lazyImgs = [];
  targets.forEach(({ el }) => {
    el.querySelectorAll('img').forEach((img) => {
      if (!img.complete || img.naturalWidth === 0) {
        img.loading = 'eager';
        lazyImgs.push(img);
      }
    });
  });
  if (lazyImgs.length) {
    await Promise.all(
      lazyImgs.map(
        (img) =>
          new Promise((res) => {
            if (img.complete && img.naturalWidth > 0) return res();
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', res, { once: true });
            setTimeout(res, 2000);
          })
      )
    );
  }

  const expandedEls = [];
  await expandThinkingAsync(targets.map((t) => t.el), expandedEls);

  const items = targets.map(({ el, id }, order) => {
    callHook(HOOKS, 'onGrabTurn', undefined, el, id);
    const clone = cloneRichNode(el, id);
    callHook(HOOKS, 'prepareClone', undefined, null, clone, id);
    return { id, el: null, clone, score: 1, order, turnIdx: extractTurnIndex(el) };
  });

  expandedEls.forEach((btn) => {
    if (btn.isConnected && btn.getAttribute('aria-expanded') === 'true') btn.click();
  });

  return items;
}

export function collectReadOnlySnapshot() {
  const store = new Map();
  let orderCounter = 0;

  readTurns().turns.forEach(({ el, id }) => {
    callHook(HOOKS, 'onGrabTurn', undefined, el, id);

    const isPending =
      el.getAttribute('data-talvt-turn-state') === 'pending' ||
      !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

    const textLen = (el.textContent || '').trim().length;
    const unitCount = el.querySelectorAll(SITE.unitSel).length;
    const richCount = el.querySelectorAll('pre, img, canvas, table').length;
    const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);
    if (textLen === 0 && unitCount === 0 && richCount === 0) return;

    const explicitIdx = extractTurnIndex(el);
    const old = store.get(id);
    if (!old || score > old.score) {
      store.set(id, {
        id,
        el,
        clone: cloneRichNode(el, id),
        score,
        order: old ? old.order : orderCounter++,
        turnIdx: explicitIdx !== null ? explicitIdx : (old ? old.turnIdx : null),
      });
    }
  });

  const items = [...store.values()].sort((a, b) => {
    if (a.turnIdx !== null && b.turnIdx !== null && a.turnIdx !== b.turnIdx) {
      return a.turnIdx - b.turnIdx;
    }
    if (a.el && b.el && a.el.isConnected && b.el.isConnected && a.el !== b.el) {
      const pos = a.el.compareDocumentPosition(b.el);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    }
    return a.order - b.order;
  });

  items.forEach((item) => {
    if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
    item.el = null;
  });

  return items;
}

export function findScroller() {
  const isScrollable = (el) => {
    if (!(el instanceof Element) || el === document.body || el === document.documentElement) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 300 || r.height < 200) return false;
    const oy = getComputedStyle(el).overflowY;
    return (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 40;
  };

  const scope = getActiveScope();
  if (isScrollable(scope)) return scope;

  const firstTurn = readTurns().turns[0]?.el;
  const anchor = firstTurn || (scope instanceof Element ? scope : null);

  for (let e = anchor; e && e instanceof Element && e !== document.documentElement; e = e.parentElement) {
    if (isScrollable(e) && isVisibleEl(e)) return e;
  }

  const searchRoot = scope instanceof Element ? scope : document.body;
  const candidates = [...searchRoot.querySelectorAll('*')].filter(
    (e) => isScrollable(e) && isVisibleEl(e)
  );
  if (candidates.length) {
    candidates.sort((a, b) => b.scrollHeight - a.scrollHeight);
    return candidates[0];
  }

  const docEl = document.scrollingElement || document.documentElement;
  if (docEl && docEl.scrollHeight > docEl.clientHeight + 40) return docEl;
  return null;
}

export async function waitStableRender(sc, maxMs, signal, stepDelayMs = 75) {
  if (signal && signal.aborted) return;
  await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => requestAnimationFrame(r));

  const start = Date.now();
  let lastLen = (sc.textContent || '').length;
  let lastH = sc.scrollHeight;
  let stableTicks = 0;

  while (Date.now() - start < maxMs) {
    if (signal && signal.aborted) return;
    await sleep(stepDelayMs);
    if (signal && signal.aborted) return;
    const hasPending = !!callHook(HOOKS, 'hasPendingRender', false, sc);
    const curLen = (sc.textContent || '').length;
    const curH = sc.scrollHeight;

    if (!hasPending && curLen === lastLen && curH === lastH) {
      stableTicks++;
      if (stableTicks >= 2) break;
    } else {
      stableTicks = 0;
      lastLen = curLen;
      lastH = curH;
    }
  }
}

export function computeAbsY(el, sc) {
  try {
    const elTop = el.getBoundingClientRect().top;
    if (sc && sc !== document.documentElement && sc !== document.body) {
      const scTop = sc.getBoundingClientRect().top;
      return Math.round(sc.scrollTop + (elTop - scTop));
    }
    const scrollY = (document.scrollingElement || document.documentElement)?.scrollTop || window.scrollY || 0;
    return Math.round(scrollY + elTop);
  } catch (_) {
    return Number.POSITIVE_INFINITY;
  }
}

export function sortCapturedItems(storeValues) {
  return storeValues
    .filter((it) => !!it.clone)
    .sort((a, b) => {
      if (a.turnIdx !== null && b.turnIdx !== null && a.turnIdx !== b.turnIdx) {
        return a.turnIdx - b.turnIdx;
      }
      if (Number.isFinite(a.absY) && Number.isFinite(b.absY) && Math.abs(a.absY - b.absY) > 4) {
        return a.absY - b.absY;
      }
      return a.order - b.order;
    });
}

export async function collect(tipTextEl, signal) {
  const store = new Map();
  const expandedEls = [];
  let orderCounter = 0;

  const preWarmImagesOnly = () => {
    if (typeof HOOKS.onGrabTurn !== 'function') return;
    readTurns().turns.forEach(({ el, id }) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);
    });
  };

  const sc = CFG.SCAN_ALL && readTurns().stable ? findScroller() : null;
  const isVirtualized = sc ? !!callHook(HOOKS, 'hasVirtualizedList', false, sc) : false;
  const needScroll = sc && (isVirtualized || sc.scrollHeight > sc.clientHeight * 1.3);

  const grab = async () => {
    if (signal && signal.aborted) return;
    const currentTurns = readTurns().turns
      .map((t) => ({ ...t, rectTop: t.el.getBoundingClientRect().top }))
      .sort((a, b) => a.rectTop - b.rectTop);
    await expandThinkingAsync(currentTurns.map((t) => t.el), expandedEls);
    if (signal && signal.aborted) return;

    currentTurns.forEach(({ el, id }) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);

      const absY = computeAbsY(el, sc);
      const explicitIdx = extractTurnIndex(el);
      const isPending =
        el.getAttribute('data-talvt-turn-state') === 'pending' ||
        !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

      const textLen = (el.textContent || '').trim().length;
      const unitCount = el.querySelectorAll(SITE.unitSel).length;
      const richCount = el.querySelectorAll('pre, img, canvas, table').length;
      const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);
      if (textLen === 0 && unitCount === 0 && richCount === 0) {
        const prev = store.get(id);
        if (!prev) {
          store.set(id, {
            id,
            el: null,
            clone: null,
            score: -1e9,
            order: orderCounter++,
            turnIdx: explicitIdx,
            absY,
          });
        } else if (Number.isFinite(absY)) {
          prev.absY = absY;
        }
        return;
      }

      const old = store.get(id);
      if (!old) {
        const curOrder = orderCounter++;
        store.set(id, {
          id,
          el,
          clone: cloneRichNode(el, id),
          score,
          order: curOrder,
          turnIdx: explicitIdx,
          absY,
        });
      } else {
        if (Number.isFinite(absY)) old.absY = absY;
        if (!old.clone || score > old.score) {
          store.set(id, {
            ...old,
            el,
            clone: cloneRichNode(el, id),
            score,
            turnIdx: explicitIdx !== null ? explicitIdx : old.turnIdx,
            absY: Number.isFinite(absY) ? absY : old.absY,
          });
        }
      }
    });

    if (tipTextEl) tipTextEl.textContent = T.reading + ' (' + store.size + ')';
  };

  preWarmImagesOnly();

  const origScrollTop = sc ? sc.scrollTop : 0;

  try {
    if (needScroll) {
      for (let retry = 0; retry < 3; retry++) {
        if (signal && signal.aborted) break;
        sc.scrollTop = 0;
        await waitStableRender(sc, CFG.SCAN_WAIT, signal);
        if (sc.scrollTop <= 5) break;
      }
      await grab();

      let stallCount = 0;
      const step = Math.max(240, Math.floor(sc.clientHeight * 0.65));
      for (let i = 0; i < 600; i++) {
        if (signal && signal.aborted) break;
        const beforeTop = sc.scrollTop;
        const atBottom = beforeTop + sc.clientHeight >= sc.scrollHeight - 2;
        if (atBottom) {
          stallCount++;
          if (stallCount >= 2) break;
          await waitStableRender(sc, CFG.SCAN_WAIT, signal);
          await grab();
          continue;
        }

        sc.scrollTop = beforeTop + step;
        await waitStableRender(sc, CFG.SCAN_WAIT, signal);
        await grab();

        if (Math.abs(sc.scrollTop - beforeTop) < 2) {
          stallCount++;
          if (stallCount >= 3) break;
        } else {
          stallCount = 0;
        }
      }

      if (!signal || !signal.aborted) await grab();
    } else {
      await grab();
    }
  } finally {
    if (needScroll && sc) sc.scrollTop = origScrollTop;
    expandedEls.forEach((btn) => {
      if (btn.isConnected && btn.getAttribute('aria-expanded') === 'true') btn.click();
    });
  }

  if (signal && signal.aborted) return null;

  const items = sortCapturedItems([...store.values()]);
  items.forEach((item) => {
    if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
    item.el = null;
  });

  return items;
}

export async function collectGentleScan(signal) {
  const store = new Map();
  let orderCounter = 0;

  const preWarmImagesOnly = () => {
    if (typeof HOOKS.onGrabTurn !== 'function') return;
    readTurns().turns.forEach(({ el, id }) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);
    });
  };

  const sc = CFG.SCAN_ALL && readTurns().stable ? findScroller() : null;
  const isVirtualized = sc ? !!callHook(HOOKS, 'hasVirtualizedList', false, sc) : false;
  const needScroll = sc && (isVirtualized || sc.scrollHeight > sc.clientHeight * 1.3);

  const grab = () => {
    if (signal && signal.aborted) return;
    const currentTurns = readTurns().turns
      .map((t) => ({ ...t, rectTop: t.el.getBoundingClientRect().top }))
      .sort((a, b) => a.rectTop - b.rectTop);

    currentTurns.forEach(({ el, id }) => {
      callHook(HOOKS, 'onGrabTurn', undefined, el, id);

      const absY = computeAbsY(el, sc);
      const explicitIdx = extractTurnIndex(el);
      const isPending =
        el.getAttribute('data-talvt-turn-state') === 'pending' ||
        !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

      const textLen = (el.textContent || '').trim().length;
      const unitCount = el.querySelectorAll(SITE.unitSel).length;
      const richCount = el.querySelectorAll('pre, img, canvas, table').length;
      const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);

      if (textLen === 0 && unitCount === 0 && richCount === 0) {
        const prev = store.get(id);
        if (!prev) {
          store.set(id, {
            id,
            el: null,
            clone: null,
            score: -1e9,
            order: orderCounter++,
            turnIdx: explicitIdx,
            absY,
          });
        } else if (Number.isFinite(absY)) {
          prev.absY = absY;
        }
        return;
      }

      const old = store.get(id);
      if (!old) {
        store.set(id, {
          id,
          el,
          clone: cloneRichNode(el, id),
          score,
          order: orderCounter++,
          turnIdx: explicitIdx,
          absY,
        });
      } else {
        if (Number.isFinite(absY)) old.absY = absY;
        if (!old.clone || score > old.score) {
          store.set(id, {
            ...old,
            el,
            clone: cloneRichNode(el, id),
            score,
            turnIdx: explicitIdx !== null ? explicitIdx : old.turnIdx,
            absY: Number.isFinite(absY) ? absY : old.absY,
          });
        }
      }
    });
  };

  preWarmImagesOnly();
  const origScrollTop = sc ? sc.scrollTop : 0;

  try {
    if (needScroll) {
      for (let retry = 0; retry < 3; retry++) {
        if (signal && signal.aborted) break;
        sc.scrollTop = 0;
        await waitStableRender(sc, CFG.SCAN_WAIT, signal, 110);
        if (sc.scrollTop <= 5) break;
      }
      grab();

      let stallCount = 0;
      const step = Math.max(240, Math.floor(sc.clientHeight * 0.65));
      for (let i = 0; i < 600; i++) {
        if (signal && signal.aborted) break;
        const beforeTop = sc.scrollTop;
        const atBottom = beforeTop + sc.clientHeight >= sc.scrollHeight - 2;
        if (atBottom) {
          stallCount++;
          if (stallCount >= 2) break;
          await waitStableRender(sc, CFG.SCAN_WAIT, signal, 110);
          grab();
          continue;
        }

        sc.scrollTop = beforeTop + step;
        await waitStableRender(sc, CFG.SCAN_WAIT, signal, 110);
        grab();

        if (Math.abs(sc.scrollTop - beforeTop) < 2) {
          stallCount++;
          if (stallCount >= 3) break;
        } else {
          stallCount = 0;
        }
      }

      if (!signal || !signal.aborted) grab();
    } else {
      grab();
    }
  } finally {
    if (needScroll && sc) sc.scrollTop = origScrollTop;
  }

  if (signal && signal.aborted) return null;

  const items = sortCapturedItems([...store.values()]);
  items.forEach((item) => {
    if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
    item.el = null;
  });

  return items;
}

export function collectVisibleSnapshot() {
  const store = new Map();
  const sc = findScroller();
  let orderCounter = 0;

  const currentTurns = readTurns().turns
    .map((t) => ({ ...t, rectTop: t.el.getBoundingClientRect().top }))
    .sort((a, b) => a.rectTop - b.rectTop);

  currentTurns.forEach(({ el, id }) => {
    callHook(HOOKS, 'onGrabTurn', undefined, el, id);

    const absY = computeAbsY(el, sc);
    const explicitIdx = extractTurnIndex(el);
    const isPending =
      el.getAttribute('data-talvt-turn-state') === 'pending' ||
      !!el.querySelector('[data-talvt-turn-state="pending"], [data-virtualized-turn-content]:empty');

    const textLen = (el.textContent || '').trim().length;
    const unitCount = el.querySelectorAll(SITE.unitSel).length;
    const richCount = el.querySelectorAll('pre, img, canvas, table').length;
    const score = textLen + unitCount * 200 + richCount * 80 - (isPending ? 100000 : 0);
    if (textLen === 0 && unitCount === 0 && richCount === 0) return;

    const old = store.get(id);
    if (!old) {
      store.set(id, {
        id,
        el,
        clone: cloneRichNode(el, id),
        score,
        order: orderCounter++,
        turnIdx: explicitIdx,
        absY,
      });
    } else {
      if (Number.isFinite(absY)) old.absY = absY;
      if (!old.clone || score > old.score) {
        store.set(id, {
          ...old,
          el,
          clone: cloneRichNode(el, id),
          score,
          turnIdx: explicitIdx !== null ? explicitIdx : old.turnIdx,
          absY: Number.isFinite(absY) ? absY : old.absY,
        });
      }
    }
  });

  const items = sortCapturedItems([...store.values()]);
  items.forEach((item) => {
    if (item.clone) callHook(HOOKS, 'prepareClone', undefined, null, item.clone, item.id);
    item.el = null;
  });

  return items;
}

export function unitsOf(root, id) {
  const rawList = outermost([...root.querySelectorAll(SITE.unitSel)]).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true' && el.getAttribute('data-ai-hidden') !== '1'
  );
  if (!rawList.length) return [{ el: root, key: id + '#0', self: true }];

  const byKey = new Map();
  rawList.forEach((el, j) => {
    const key = unitKeyOf(el) || id + '#' + j;
    const score = (el.textContent || '').trim().length + el.querySelectorAll('pre, img, canvas, table').length * 80;
    const prev = byKey.get(key);
    if (!prev || score > prev.score) {
      byKey.set(key, { el, key, score, idx: prev ? prev.idx : byKey.size });
    }
  });
  return [...byKey.values()].sort((a, b) => a.idx - b.idx).map(({ el, key }) => ({ el, key }));
}

export function listEntries(store) {
  const out = [];
  store.forEach((t) =>
    unitsOf(t.clone, t.id).forEach((u) => {
      const previewNode = u.el.cloneNode(true);
      previewNode.querySelectorAll('.sr-only, .cdk-visually-hidden').forEach((n) => n.remove());

      const fullText = (previewNode.textContent || '')
        .replace(/\s+/g, ' ')
        .replace(ROLE_PREFIX_RE, '')
        .trim();
      const hasSolidImg = !!u.el.querySelector('img[data-ai-solidified="1"], img[alt*="图像"]');
      const media = !!u.el.querySelector('img,canvas,pre');
      if (!fullText && !media) return;
      const prefix = hasSolidImg ? '[含配图] ' : '';
      out.push({
        key: u.key,
        role: roleOf(u.el),
        text: (prefix + fullText).slice(0, 110) || T.img,
        fullText: (prefix + fullText).toLowerCase(),
      });
    })
  );
  return out;
}
