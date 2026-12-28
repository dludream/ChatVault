# ChatVault

> **Local-First AI Chat Exporter & Personal Knowledge Vault** — Capture conversations from ChatGPT, DeepSeek, Gemini, Claude, WorkBuddy, and custom chat apps as 1:1 A4 PDFs, structured Knowledge-Base Markdown, or cross-model XML Context Packets, and search your **Local Vault** completely offline.

English | [简体中文](./README_zh.md) · **License**: MIT · **Zero Dependencies & Zero Network**

---

## Why ChatVault?

- **Zero-Intrusion Safe Mode (ChatGPT)**: Dormant while browsing—zero `history` patching, zero host `localStorage` access, zero synthetic `scroll` events, zero synthetic clicks on thinking toggles, closed Shadow DOM **Isolated Picker** on `document.documentElement`, and synchronous **Detached Print Tab** export ([ADR-0002](./docs/adr/0002-zero-intrusion-safe-mode.md)).
- **1:1 A4 Print Density**: Physical A4 typography presets (`compact` 13px, `standard` 14px, `comfortable` 16px) rendered in an isolated **Print Frame** or **Detached Print Tab** ([ADR-0001](./docs/adr/0001-isolated-print-frame-typography.md)).
- **Knowledge-Base Ready Markdown**:
  - **Conversation Frontmatter** (`title`, `source`, `model`, `conversation_id`, `url`, `exported_at`, `turns`, `tags`)
  - **Export Presets**: `standard`, `obsidian` (callouts), `logseq` (properties & indented outline), `notion`
  - **Reasoning Mode**: `collapsed` (default), `expanded`, or `omit` — operating strictly on already-rendered DOM
  - **Deterministic Naming & Protective Merge**: `{YYYY-MM-DD}_{source}_{titleSlug}_{shortId}.md` preserves user-edited `tags` and custom YAML properties when updating an existing note in your **Local Vault**
  - **Two-Channel Obsidian Integration**: Direct **Local Vault** write via File System Access API (primary) + 12 KB length-guarded `obsidian://new` URI with automatic clipboard fallback (secondary)
- **Cross-Model Context Packet**: One-click **Copy as Context** generates a compact `<conversation>` / `<turn>` XML payload stripping reasoning blocks and **Export Chrome** while keeping code blocks and LaTeX intact.
- **Dual-Form Offline Vault Search**:
  - **Vault Viewer** ([viewer/index.html](./viewer/index.html)): Single-file offline web app with `showDirectoryPicker()` + `webkitdirectory` fallback, in-memory English-token & CJK 2-gram inverted index, snippet highlighting, and built-in demo conversations.
  - **Node CLI & MCP Server** ([cli/chat-vault.mjs](./cli/chat-vault.mjs)): Zero-dependency CLI (`search`, `stats`, `show`, `--json`) and `--mcp` stdio JSON-RPC server exposing 3 read-only tools (`search_conversations`, `get_conversation`, `list_vault_stats`).
- **Three-Tier Site Extensibility**: Modular one-file-per-site **Site Adapters** (`src/adapters/*.js`), `dumpDebug()` code skeleton generator on unlisted sites, and runtime **Custom Site Rule** JSON persisted locally via `GM_setValue` ([ADR-0004](./docs/adr/0004-modular-site-adapters-and-zero-dep-build.md)).

---

## Architecture

```mermaid
flowchart LR
  Adapters["Site Adapters (src/adapters/*.js)"] --> Build["Zero-Dep Build (scripts/build.mjs)"]
  Core["Core Engine (src/core/*.js)"] --> Build
  Custom["Custom Site Rules (GM_setValue JSON)"] --> Userscript
  Build --> Userscript["Userscript (dist/chat-vault.user.js)"]

  Userscript -->|"Safe Mode / Print Frame"| PDF["1:1 A4 PDF Export"]
  Userscript -->|"Copy as Context"| Packet["XML Context Packet"]
  Userscript -->|"Frontmatter + Presets"| Vault["Local Vault (.md notes)"]
  Userscript -->|"obsidian://new (<= 12 KB) or Clipboard"| Obsidian["Obsidian"]

  Vault -->|"Read-only Memory Index (0 hidden files)"| Viewer["Vault Viewer (viewer/index.html)"]
  Vault -->|"Read-only Memory Index (0 hidden files)"| CLI["Node CLI & --mcp (cli/chat-vault.mjs)"]
```

---

## Supported Sites

| Site | Adapter | Default Mode | Capabilities |
| --- | --- | --- | --- |
| ChatGPT (`chatgpt.com`, `chat.openai.com`) | [chatgpt.js](./src/adapters/chatgpt.js) | **Safe Mode** | **Visible Snapshot**, **Gentle On-Demand Scan**, **Isolated Picker**, **Detached Print Tab**, solidified generated images |
| DeepSeek (`chat.deepseek.com`) | [deepseek.js](./src/adapters/deepseek.js) | Inline | **Turn Trigger**, **Print Frame**, `.ds-think-content` reasoning extraction |
| Gemini (`gemini.google.com`) | [gemini.js](./src/adapters/gemini.js) | Inline | **Turn Trigger**, **Print Frame**, Shadow/custom element handling (`user-query`, `model-response`, `model-thoughts`) |
| Claude (`claude.ai`) | [claude.js](./src/adapters/claude.js) | Inline | **Turn Trigger**, **Print Frame**, model & thinking block extraction |
| WorkBuddy (`workbuddy.cn/app`) | [workbuddy.js](./src/adapters/workbuddy.js) | Inline | **Turn Trigger**, **Print Frame**, virtualized list, expanded process/reasoning extraction, artifact card summary |
| Kimi, Tongyi/Qwen, Perplexity | [generic.js](./src/adapters/generic.js) | Inline | **Turn Trigger** / **Fallback FAB**, generic Markdown & code block export |
| Unlisted / Private Intranet Apps | `dumpDebug()` + **Custom Site Rule** | Configurable | Auto-generated **Site Adapter** skeleton + runtime JSON selector rules via **Menu Command** |

---

## Quick Start

### 1. Install the Userscript
1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey in your browser.
2. Open [dist/chat-vault.user.js](./dist/chat-vault.user.js) (raw view) and click **Install**.
3. Usage:
   - **On ChatGPT (Safe Mode)**: Press `Alt+Shift+E` or open the streamlined userscript **Menu Command** (**Visible Snapshot** with `0` scrolling, or **Scan Full Conversation**), select turns/format/tags in the unified Shadow DOM **Isolated Picker** (with built-in Diagnostics, Custom Site Rules, and auto/light/dark theme preferences), then export PDF, Markdown, **Context Packet**, **Save to Local Vault**, or **Open in Obsidian**.
   - **On DeepSeek / Gemini / Claude / WorkBuddy**: Click the **Turn Trigger** injected into any **Action Bar** to export that turn, or press `Alt+Shift+E` / use the **Menu Command** for full-conversation selection.

### 2. Browse & Search Offline with Vault Viewer
- Open [viewer/index.html](./viewer/index.html) directly in a modern browser (or host it statically on GitHub Pages).
- Explore the 4 built-in bilingual demo conversations immediately, or click **Open Local Vault** to index your local `.md` folder in memory without creating any hidden files.

### 3. Search via Node CLI & MCP Server (`Node >= 18`)
```sh
# Search conversations with metadata filters
node cli/chat-vault.mjs search "binary search" --vault ~/Documents/ChatVault --source deepseek --json

# Print Local Vault statistics
node cli/chat-vault.mjs stats --vault ~/Documents/ChatVault

# Retrieve a single conversation by conversation_id or relative path
node cli/chat-vault.mjs show conv-ds-2 --vault ~/Documents/ChatVault
```

Add ChatVault as a read-only MCP stdio server in your AI client:
```json
{
  "mcpServers": {
    "chat-vault": {
      "command": "node",
      "args": ["/path/to/ChatVault/cli/chat-vault.mjs", "--mcp", "--vault", "/path/to/your/vault"]
    }
  }
}
```
Exposed read-only MCP tools: `search_conversations`, `get_conversation`, and `list_vault_stats`.

---

## Security & Local-First Guarantees

Verified automatically by [scripts/check.mjs](./scripts/check.mjs) on every commit and CI run:
- **Zero network**: No `GM_xmlhttpRequest`, `@connect`, `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, or external CDN scripts/stylesheets.
- **Zero host storage**: Never reads or writes host `localStorage` or `sessionStorage`.
- **Zero navigation patching**: Never monkey-patches `history.pushState` / `history.replaceState`.
- **Zero synthetic scroll/click abuse**: Never dispatches synthetic `scroll` events, and never simulates clicks on host controls in **Safe Mode**.
- **Zero vault pollution**: Neither **Vault Viewer** nor `cli/chat-vault.mjs` writes hidden index files inside your **Local Vault**.

---

## Development & Contributing

```sh
# Assemble dist/chat-vault.user.js from src/core/ + src/adapters/
node scripts/build.mjs

# Run syntax checks, Site Adapter contract audits, security redlines, and all tests
node scripts/check.mjs --ci
```

- Adding a new AI chat site takes ~5 minutes — see [src/adapters/README.md](./src/adapters/README.md).
- For local Tampermonkey `@require` workflow and offline HTML fixtures, see [docs/dev-setup.md](./docs/dev-setup.md).
- Architecture Decision Records:
  - [ADR-0001: 1:1 A4 Print Density Presets](./docs/adr/0001-isolated-print-frame-typography.md)
  - [ADR-0002: Zero-Intrusion Safe Mode on ChatGPT](./docs/adr/0002-zero-intrusion-safe-mode.md)
  - [ADR-0003: Strictly Local-First & Zero-Network Export](./docs/adr/0003-local-first-zero-network-knowledge-export.md)
  - [ADR-0004: Modular One-File-Per-Site Adapters & Zero-Dependency Build](./docs/adr/0004-modular-site-adapters-and-zero-dep-build.md)
