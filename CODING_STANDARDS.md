# Coding Standards

Review-time rules requiring judgement beyond what `scripts/check.mjs` checks mechanically.

1. **Adapter isolation**: Changes for one site in `src/adapters/<site>.js` must not alter capture, selectors, or button heuristics on other sites.
2. **Safe Mode host-DOM boundary**: On `SAFE_MODE` sites, remain dormant while browsing; mount any temporary picker, opt-in floating trigger, or feedback toast (`safeToast`) inside a `closed` shadow root on `document.documentElement` (never `document.body` or React containers), and route printing through a **Detached Print Tab**.
3. **User-gesture preservation**: In `SAFE_MODE`, `window.open` and clipboard writes must run synchronously inside a real user `click` handler—never after an async `await` scan—so browser popup blockers do not downgrade the experience.
4. **Export action parity & visible feedback**: Non-PDF export actions (`md`, `context`, `vault`, `obsidian`) in `src/core/main.js` and `src/core/print.js` must share protocol length guards (`obsidian://new` `clipboard=true` fallback) and session directory handle caching, and always surface visible completion/fallback feedback (`safeToast` in `SAFE_MODE`, `toast` otherwise).
5. **Domain doc synchronization**: When changing **Safe Mode**, **Print Density**, or capture/export workflows, update `GLOSSARY.md`, the relevant file in `docs/adr/`, and `README.md` / `README_zh.md` in the same change.
6. **Print Frame safety**: Guard `doc.open()`/`doc.write()`/`srcdoc` in `printRoot` with `try/catch` so Trusted Types CSP sites (e.g., Gemini) degrade cleanly, and never apply `overflow: hidden` to `#ai-pdf-print-root` (it clips multi-page PDFs to page 1).
