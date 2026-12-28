# Add a Site Adapter in 5 Minutes

Each supported AI website lives in its own self-contained ES module under `src/adapters/<site>.js`. Adding or updating one site never touches other adapters or core capture logic.

> **Using a private or intranet site?** You don't even need a PR—open the **Manage Custom Site Rules** (`管理自定义站点规则`) **Menu Command** in Tampermonkey and paste a **Custom Site Rule** JSON entry.

---

## Step 1: Generate a Starter Skeleton with `dumpDebug()`

1. Ensure [dist/chat-vault.user.js](../../dist/chat-vault.user.js) is active in Tampermonkey (or use the local `@require` loader from [docs/dev-setup.md](../../docs/dev-setup.md)).
2. Open a conversation on the target AI website and open DevTools Console.
3. Click **Dump debug info** (`输出诊断信息`) in the Tampermonkey **Menu Command**.
4. Copy the generated `src/adapters/<site>.js` skeleton printed under `--- Ready-to-paste Site Adapter skeleton ---`.

---

## Step 2: Satisfy the Declarative Site Adapter Contract

Save your adapter as `src/adapters/<id>.js` (the filename without `.js` **must** equal `adapter.id`).

### Required Fields

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Lowercase identifier matching filename (`[a-z0-9_-]+`) |
| `name` | `string` | Display name shown in UI headers & Markdown |
| `matches` | `string[]` | Non-empty list of `https://<host>/*` patterns (`*://*/*` and `<all_urls>` are disallowed) |
| `safeMode` | `boolean` | `true` for strict dormant browsing + **Isolated Picker** + **Detached Print Tab**; `false` for **Turn Trigger** + **Print Frame** |
| `transcriptSel` | `string` | CSS selector for the main conversation container |
| `turnSel` | `string` | CSS selector for one conversation turn wrapper |
| `unitSel` | `string` | CSS selector for individual user/assistant message units |
| `userSel` | `string` | CSS selector identifying user messages |
| `asstSel` | `string` | CSS selector identifying assistant messages |
| `guardSel` | `string` | Protected content selectors that action-bar stripping must never remove (e.g. `pre, code, .markdown`) |

### Optional Fields & Isolated Hooks

Optional fields: `minRowButtons` (`number`, default `2`), `skipUserButton` (`boolean`, default `true`), `skipShadow` (`boolean`), `extraPrintCss` (`string`, must not contain `</style` or `@import url(`).

Optional `hooks` (every hook is wrapped by `callHook()` error isolation in `src/core/adapters.js`):
- `findCopyButtons(scope)` — locate native copy buttons for **Turn Trigger** anchoring & cleanup
- `isCodeCopyButton(btn)` / `cleanCodeCopyButton(btn)` — distinguish code/table copy buttons from turn copy buttons
- `isUserCopyButton(btn)` / `isProtectedButton(btn)` / `inferRole(el)` / `getTurnId(el)`
- `extractConversationId(url)` — enables deterministic filenames & protective Frontmatter merge
- `extractModel(doc)` / `extractTitle(doc)` — populates **Conversation Frontmatter**
- `extractThinking(el)` — read-only array of `{ text, collapsed, el }` (**never click host buttons**)
- `cleanExtra(el)` — remove site-specific **Export Chrome** before print/Markdown export

### Security Redlines (Enforced Automatically)
Never put any of these inside `src/adapters/<site>.js`:
- `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `GM_xmlhttpRequest`
- `localStorage` or `sessionStorage`
- `history.pushState` / `history.replaceState` assignment
- `dispatchEvent(new Event('scroll'))` or synthetic host clicks
- `eval` or `new Function`
- External `import` statements (adapters must stay self-contained)

---

## Step 3: Add a Sanitized Offline HTML Fixture

Every non-`generic` adapter requires at least one offline HTML fixture at `tests/fixtures/<id>.html` (or `tests/fixtures/<id>-*.html`) containing sanitized DOM for:
- Conversation container (`transcriptSel`) + turns (`turnSel`) + user/assistant units (`unitSel`)
- Sample Markdown / code block / **Export Chrome** buttons

Add a regression check in [tests/adapters.test.mjs](../../tests/adapters.test.mjs) verifying `SITE_KEY`, `readTurns()`, `roleOf()`, `cleanClone()`, and `domToMarkdown()`.

---

## Step 4: Build & Verify

```sh
node scripts/check.mjs
```

This rebuilds [dist/chat-vault.user.js](../../dist/chat-vault.user.js) (aggregating your adapter's `matches` into `// @match` headers), runs syntax checks, validates all adapter contracts and redlines, checks fixture presence, and executes the full test suite.
