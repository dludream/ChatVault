# Repository Guide

- **Verification**: After editing `src/`, `cli/`, or `viewer/`, run `node scripts/check.mjs` (rebuilds `dist/chat-vault.user.js` via `scripts/build.mjs` and is wired to `.git/hooks/pre-commit`).
- **Domain & ADRs**: Read `GLOSSARY.md` before naming concepts; read all ADRs in `docs/adr/` (`0001`–`0004`) and `docs/v1-design-spec.md` before changing architecture, capture, export, or vault indexing.
- **Review & Dev**: Read `CODING_STANDARDS.md` during code review; see `docs/dev-setup.md` for local Tampermonkey `@require` loading and offline fixture verification.
- **Issues (on demand)**: Local Markdown issues under `.scratch/` follow [issue-tracker.md](docs/agents/issue-tracker.md) and [triage-labels.md](docs/agents/triage-labels.md).
