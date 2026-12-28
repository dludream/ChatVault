# ChatVault

> **本地优先的 AI 对话导出器与个人知识库（Local-First AI Chat Exporter & Personal Knowledge Vault）** —— 支持将 ChatGPT、DeepSeek、Gemini、Claude、WorkBuddy 及自定义 AI 站点对话导出为 1:1 A4 PDF、知识库 Markdown 或跨模型 XML **Context Packet**，并支持纯离线本地全文检索。

[English](./README.md) | 简体中文 · **协议**：MIT · **零依赖 · 零联网**

---

## 核心特性

- **零侵入 Safe Mode（ChatGPT 默认启用）**：浏览期间完全休眠——零 `history` 劫持、零宿主 `localStorage` 读写、零伪造 `scroll` 事件、零思考块合成点击；通过挂载在 `document.documentElement` 的封闭 Shadow DOM **Isolated Picker** 筛选消息，并在同步点击手势下打开 **Detached Print Tab** 导出（详见 [ADR-0002](./docs/adr/0002-zero-intrusion-safe-mode.md)）。
- **1:1 A4 Print Density**：在隔离 **Print Frame** 与 **Detached Print Tab** 中内置 `compact`（13px）、`standard`（14px）、`comfortable`（16px）三档 A4 物理排版密度（详见 [ADR-0001](./docs/adr/0001-isolated-print-frame-typography.md)）。
- **知识库级 Markdown 导出**：
  - **Conversation Frontmatter**：自动写入 `title`、`source`、`model`、`conversation_id`、`url`、`exported_at`、`turns`、`tags` 结构化 YAML 元信息。
  - **Export Preset**：统一格式化器支持 `standard`、`obsidian`（Callout 块）、`logseq`（属性块与缩进大纲）、`notion`。
  - **Reasoning Mode**：支持 `collapsed`（默认）、`expanded`、`omit`，严格基于已渲染 DOM 转换，不触发宿主点击。
  - **确定性命名与保护性合并**：按 `{YYYY-MM-DD}_{source}_{titleSlug}_{shortId}.md` 命名；写入 **Local Vault** 时若命中同 `conversation_id` 笔记，自动保留人工编辑的 `tags` 与自定义 YAML 属性。
  - **双通道 Obsidian 联动**：主通道通过 File System Access API 直写 **Local Vault**；次通道对 ≤ 12 KB 笔记走 `obsidian://new`，超过 12 KB 自动切换剪贴板写入与粘贴引导，防止静默截断。
- **跨模型 Context Packet**：点击 **复制为上下文** 生成紧凑 XML（`<conversation>` / `<turn>`），自动剥离思考过程与 **Export Chrome**，完整保留代码块与 LaTeX 公式。
- **双形态纯离线 Local Vault 检索**：
  - **Vault Viewer**（[viewer/index.html](./viewer/index.html)）：单文件离线网页，支持 `showDirectoryPicker()`（与 `webkitdirectory` 降级）、英文词元 + CJK 2-gram 内存倒排索引、摘要高亮、多维筛选与内置演示数据。
  - **Node CLI 与 `--mcp` 服务**（[cli/chat-vault.mjs](./cli/chat-vault.mjs)）：零依赖 ESM CLI（`search`、`stats`、`show`、`--json`）与 stdio JSON-RPC MCP 服务，提供 `search_conversations`、`get_conversation`、`list_vault_stats` 三个只读工具。
- **三层站点扩展体系**：单站点声明式 **Site Adapter**（`src/adapters/*.js`）、未收录站点 `dumpDebug()` 代码骨架生成器，以及存储在 `GM_setValue` 中的运行时 **Custom Site Rule** JSON（详见 [ADR-0004](./docs/adr/0004-modular-site-adapters-and-zero-dep-build.md)）。

---

## 系统架构

```mermaid
flowchart LR
  Adapters["站点适配器 (src/adapters/*.js)"] --> Build["零依赖构建 (scripts/build.mjs)"]
  Core["微内核引擎 (src/core/*.js)"] --> Build
  Custom["自定义站点规则 (GM_setValue JSON)"] --> Userscript
  Build --> Userscript["单文件脚本 (dist/chat-vault.user.js)"]

  Userscript -->|"Safe Mode / Print Frame"| PDF["1:1 A4 PDF 导出"]
  Userscript -->|"复制为上下文"| Packet["XML Context Packet"]
  Userscript -->|"Frontmatter + 导出格式"| Vault["Local Vault (.md 笔记库)"]
  Userscript -->|"obsidian://new (<= 12 KB) 或剪贴板"| Obsidian["Obsidian"]

  Vault -->|"纯内存索引 (0 隐藏文件)"| Viewer["Vault Viewer (viewer/index.html)"]
  Vault -->|"纯内存索引 (0 隐藏文件)"| CLI["Node CLI 与 --mcp (cli/chat-vault.mjs)"]
```

---

## 已适配站点

| 站点 | 适配器 | 默认模式 | 核心能力 |
| --- | --- | --- | --- |
| ChatGPT (`chatgpt.com`, `chat.openai.com`) | [chatgpt.js](./src/adapters/chatgpt.js) | **Safe Mode** | **Visible Snapshot**、**Gentle On-Demand Scan**、**Isolated Picker**、**Detached Print Tab**、生成图片固化 |
| DeepSeek (`chat.deepseek.com`) | [deepseek.js](./src/adapters/deepseek.js) | 单轮注入 | **Turn Trigger**、**Print Frame**、`.ds-think-content` 思考块识别 |
| Gemini (`gemini.google.com`) | [gemini.js](./src/adapters/gemini.js) | 单轮注入 | **Turn Trigger**、**Print Frame**、`user-query` / `model-response` / `model-thoughts` 适配 |
| Claude (`claude.ai`) | [claude.js](./src/adapters/claude.js) | 单轮注入 | **Turn Trigger**、**Print Frame**、模型名与思考块提取 |
| WorkBuddy (`workbuddy.cn/app`) | [workbuddy.js](./src/adapters/workbuddy.js) | 单轮注入 | **Turn Trigger**、**Print Frame**、虚拟滚动列表、已展开执行/思考过程识别、产物卡片摘要 |
| Kimi、通义千问、Perplexity | [generic.js](./src/adapters/generic.js) | 单轮注入 | **Turn Trigger** / **Fallback FAB**、通用 Markdown 与代码块导出 |
| 未收录 / 内网站点 | `dumpDebug()` + **Custom Site Rule** | 可配置 | 控制台自动生成 **Site Adapter** 骨架，或通过菜单实时管理 JSON 选择器规则 |

---

## 快速上手

### 1. 安装用户脚本
1. 在浏览器安装 [Tampermonkey](https://www.tampermonkey.net/) 或 Violentmonkey。
2. 打开 [dist/chat-vault.user.js](./dist/chat-vault.user.js)（Raw 视图）点击安装。
3. 使用方式：
   - **ChatGPT（Safe Mode）**：按下全局快捷键 `Alt+Shift+E` 或点击精简后的油猴 **Menu Command**（「打开 ChatVault（当前可见）」或「扫描完整对话并打开」），在统一风格的封闭 Shadow DOM **Isolated Picker** 中选择消息、预设格式、标签与主题（内置可视化诊断、站点规则编辑与可选悬浮入口开关），即可导出 PDF、Markdown、**Context Packet**、保存到本地库或唤起 Obsidian。
   - **DeepSeek / Gemini / Claude / WorkBuddy**：直接点击消息下方操作栏里的 **Turn Trigger** 按钮导出本轮，或按 `Alt+Shift+E` / 通过菜单导出完整对话。

### 2. 使用离线 Vault Viewer 检索
- 直接在浏览器打开 [viewer/index.html](./viewer/index.html)（或部署到 GitHub Pages）。
- 默认加载 4 份中英双语演示对话；点击 **Open Local Vault** 选择本地导出目录，即可在内存中建立索引并检索，不在磁盘留下任何隐藏文件。

### 3. 使用 Node CLI 与 MCP 服务（`Node >= 18`）
```sh
# 按关键词与元信息过滤检索（支持英文词元与中文 2-gram）
node cli/chat-vault.mjs search 二分查找 --vault ~/Documents/ChatVault --source deepseek --json

# 查看 Local Vault 统计
node cli/chat-vault.mjs stats --vault ~/Documents/ChatVault

# 按 conversation_id 或相对路径读取单篇笔记
node cli/chat-vault.mjs show conv-ds-2 --vault ~/Documents/ChatVault
```

在 MCP 客户端配置中接入只读 stdio 服务：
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
暴露 3 个只读工具：`search_conversations`、`get_conversation`、`list_vault_stats`。

---

## 安全与本地优先红线

由 [scripts/check.mjs](./scripts/check.mjs) 在本地提交与 GitHub CI 中自动强制校验：
- **严格零联网**：禁止 `GM_xmlhttpRequest`、`@connect`、`fetch`、`XMLHttpRequest`、`WebSocket`、`sendBeacon` 及外部 CDN 脚本/样式表。
- **零宿主存储写入**：禁止访问宿主 `localStorage` 与 `sessionStorage`。
- **零路由劫持**：禁止修改 `history.pushState` / `history.replaceState`。
- **零合成事件滥用**：禁止派发伪造 `scroll` 事件，禁止在 **Safe Mode** 下模拟点击宿主元素。
- **零 Vault 污染**：**Vault Viewer** 与 `cli/chat-vault.mjs` 均以只读内存索引运行，不在 **Local Vault** 内生成任何隐藏索引文件。

---

## 本地开发与贡献

```sh
# 将 src/core/ 与 src/adapters/ 组装构建为 dist/chat-vault.user.js
node scripts/build.mjs

# 执行全量语法检查、Site Adapter 契约校验、安全红线扫描与自动化测试
node scripts/check.mjs --ci
```

- 5 分钟新增一个 AI 站点适配器：请阅读 [src/adapters/README.md](./src/adapters/README.md)。
- 油猴本地 `@require` 热加载与离线夹具验收指南：[docs/dev-setup.md](./docs/dev-setup.md)。
- 架构决策记录（ADRs）：
  - [ADR-0001: 1:1 A4 Print Density 排版规范](./docs/adr/0001-isolated-print-frame-typography.md)
  - [ADR-0002: ChatGPT 零侵入 Safe Mode](./docs/adr/0002-zero-intrusion-safe-mode.md)
  - [ADR-0003: 严格本地优先与零联网知识库导出](./docs/adr/0003-local-first-zero-network-knowledge-export.md)
  - [ADR-0004: 单站点模块化适配器与零依赖构建](./docs/adr/0004-modular-site-adapters-and-zero-dep-build.md)
