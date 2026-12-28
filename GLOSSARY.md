# ChatVault

Domain vocabulary for the local-first toolkit that captures AI conversations from web chat interfaces, exports them as A4 PDFs or knowledge-base Markdown, and indexes them for local search.

## Language

**Safe Mode**:
An operating mode—enabled by default on ChatGPT—that remains dormant during browsing with zero modifications to the host page and exports only on explicit **Menu Command** invocation via a **Visible Snapshot** or **Gentle On-Demand Scan**, an **Isolated Picker**, and a **Detached Print Tab**.
_Avoid_: 静默模式, 兼容模式

**Visible Snapshot**:
An instant, zero-scroll capture of currently rendered conversation turns ordered by their visual vertical position, used to export on-screen messages immediately without traversing full history.
_Avoid_: 单轮快照, 可见抓取

**Gentle On-Demand Scan**:
A single-pass top-to-bottom capture triggered only by the **Menu Command** or from the **Isolated Picker** that traverses virtualized conversation history without synthetic input events, live content mutations, or host-page progress overlays, ordering turns by their visual vertical position.
_Avoid_: 暴力扫屏, 静止快照, 后台抓取

**Isolated Picker**:
A temporary message-selection dialog mounted in an encapsulated shadow tree outside the host application's DOM hierarchy, restoring full filtering and **Print Density** selection while keeping the **Detached Print Tab** synchronized with a direct user click.
_Avoid_: 隔离弹窗, 原生选择框

**Detached Print Tab**:
A separate browser tab where selected messages are previewed, **Print Density** can be adjusted, Markdown can be exported, and PDF printing is invoked without inserting print nodes or hidden frames into the host chat page.
_Avoid_: 导出弹窗, 预览窗口

**Turn Trigger**:
An export button injected into a single **Action Bar** on non-**Safe Mode** sites to capture and export only that conversation turn.
_Avoid_: Bottom button, single button, inline button

**Menu Command**:
The browser userscript menu entry that captures the active conversation and initiates export (offering **Visible Snapshot** and **Gentle On-Demand Scan** entries in **Safe Mode**, or an in-page picker otherwise).
_Avoid_: Toolbar export, extension button

**Fallback FAB**:
A floating circular export button shown at the corner of the viewport on non-**Safe Mode** sites when no visible **Turn Trigger** can be mounted on the page.
_Avoid_: Floating icon, corner button

**Action Bar**:
A site-native row of controls displayed beside or beneath a message, serving as the mount target for a **Turn Trigger** outside **Safe Mode** and stripped as **Export Chrome** during export.
_Avoid_: Button row, toolbar, controls

**Export Chrome**:
Site-native UI controls, block action overlays, tooltips, and author badges stripped from cloned conversation nodes before generating Markdown or rendering for print.
_Avoid_: Junk UI, extra elements

**Print Frame**:
An isolated off-screen document container used outside **Safe Mode** to apply clean light-mode styles and invoke the browser print dialog without modifying the host chat page's visible layout.
_Avoid_: Print root, hidden iframe

**Print Density**:
A named A4 typography preset (`compact`, `standard`, or `comfortable`) controlling font size, line height, spacing, table padding, and page margins inside the **Print Frame** or **Detached Print Tab**.
_Avoid_: Font size setting, zoom scale

**Export Preset**:
A named Markdown formatting profile (`standard`, `obsidian`, `logseq`, or `notion`) that shapes **Conversation Frontmatter**, callouts, and outline structure for a target knowledge base.
_Avoid_: 导出模板, 格式插件, Sync Profile

**Conversation Frontmatter**:
A structured YAML metadata header prepended to an exported Markdown note, recording source platform, model, conversation identity, export timestamp, turn count, and tags.
_Avoid_: YAML头, 元信息块, Header Meta

**Local Vault**:
A user-owned local directory of exported Markdown notes with **Conversation Frontmatter**, compatible with an Obsidian Vault subfolder and readable without a backend service.
_Avoid_: 本地资产库, 归档目录, Knowledge Repo

**Vault Viewer**:
An offline single-file web interface that mounts a **Local Vault** locally in the browser for metadata filtering, full-text search, and conversation reading.
_Avoid_: 本地搜索页, 检索工具, Web Dashboard

**Reasoning Mode**:
A named setting (`collapsed`, `expanded`, or `omit`) controlling how captured model thinking blocks and collapsible agent execution traces are rendered in exported Markdown without simulating clicks on host pages.
_Avoid_: 思考开关, Thinking Option

**Context Packet**:
A compact XML payload built from selected conversation turns—stripping reasoning blocks and chrome—for pasting into another AI model to continue a task.
_Avoid_: 接力文本, Prompt Dump

**Site Adapter**:
A self-contained declarative module (`src/adapters/<site>.js`) defining URL matches, DOM selectors, **Safe Mode** flag, and optional metadata or cleaning hooks for one AI chat website.
_Avoid_: 站点插件, Site Plugin, Site Config

**Custom Site Rule**:
A user-supplied JSON selector rule stored locally in userscript storage that adapts an unlisted or private AI chat website without modifying source code.
_Avoid_: 自定义脚本, User Override, Patch JSON
