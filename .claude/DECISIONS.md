# Decisions

This file tracks all non-trivial technical decisions made during this project.
See `rules/common/decisions.md` for the logging format and rules.

---

## 2026-12-22 — Dependency Refresh: Majors Held Back by Upstream Peer Limits

**Chosen:** User decision: upgrade everything to latest including majors, in an isolated git worktree (Node 22 via `.nvmrc`). Result: React 19.3, TypeScript 6.0.x, Strato 3.20, dt-app 1.24, tsx 4 — but `react-intl` pinned to `^7`, `eslint`/`@eslint/js` pinned to `^9`, `typescript` pinned to `~6.0`, and an `overrides` entry (`react-intl` → `typescript: $typescript`).
**Alternatives:** `--legacy-peer-deps` / `--force` to install latest of everything — rejected, it hides real incompatibilities and makes `npm ci` behaviour depend on flags nobody remembers.
**Why:** Each cap is an upstream peer range, verified with `npm view`: `@dynatrace/strato-components@3.20.1` peers `react-intl ^6 || ^7`; `@microsoft/eslint-plugin-sdl@1.1.0` peers `eslint ^9` and `eslint-plugin-react@7.37.5` tops out at `^9.7`; `typescript-eslint@8.77` peers `typescript <6.1`. The `overrides` entry exists because `react-intl@7.x` declares an *optional* peer `typescript ^5.6`, which npm rejects against TS 6 when it re-resolves the tree; react-intl only ships types from it, and build/lint/tests pass. Also removed `@dynatrace-sdk/client-grail` (a `file:./mocks/client-grail` link to a directory never committed, imported nowhere — it broke clean installs) and the unused `three` / `@react-three/*` packages.
**Trade-offs:** Not on the newest react-intl (13) or ESLint (10). The `overrides` entry silences a legitimate-looking npm warning; if react-intl 7 types ever break under TS 6, that is where to look. `npm audit` still reports findings (4 moderate in production, 4 high in dev) that are all transitive inside Dynatrace's own packages (`strato-components` → `@vanilla-extract/css` → `css-what`; `dt-app` → `jsdom` → `parse5`); the only offered fix is downgrading Strato to 0.85 and was not taken.
**Revisit if:** Strato widens its `react-intl` peer, `eslint-plugin-sdl` supports ESLint 10, or `typescript-eslint` supports TS 6.1+. Re-run `npm view <pkg> peerDependencies` for each, then drop the corresponding pin.

---

## 2026-07-06 — Standalone Single-Feature Apps via Config Swap, Not Separate Repos

**Chosen:** User decision: keep one codebase. Add a build-time feature flag (`ui/app/appTarget.ts`, swapped per target) plus four additional `app.config.<feature>.json` files, each with a unique `app.id`/name/reduced OAuth scopes. A new script (`scripts/with-target.mjs`) swaps the active `app.config.json` and `appTarget.ts` before running any `dt-app` command, then restores the combined-app originals afterward — including on failure or Ctrl+C.
**Alternatives:** (1) Separate repo per feature — rejected, multiplies maintenance to 5x for every bug fix and dependency bump. (2) Runtime feature flag read from an API/settings call — rejected, adds a network dependency and doesn't reduce the OAuth scopes requested at install time, which was a stated goal.
**Why:** The four standalone apps (Notebook, Dashboard, Lookup Table, Document Manager) must coexist in the same Dynatrace environment alongside the existing combined "Dynatrace All File Manager" app, each requesting only the scopes its one feature needs. Config must differ at *build/deploy* time (app.id, name, icon, scopes are static per Dynatrace app registration) — a runtime toggle can't change `app.config.json`.
**Trade-offs:** Deploying a single-feature app requires remembering to use `npm run deploy:<feature>` instead of `npm run deploy`. A crash mid-swap (outside the handled SIGINT/SIGTERM/try-finally paths, e.g. `kill -9`) could leave `app.config.json` in a single-feature state; the `.combined-backup` file would still be present as a recovery point in that case.
**Revisit if:** More than 4 standalone targets are needed and the per-target file duplication (4 config files + 4 appTarget variants) becomes unwieldy — at that point, generate the variants from a single manifest instead of hand-writing each one.

---

## 2026-04-01 — Deferred: Actions Column with Viewer Modal on All Tabs

**Chosen:** Defer implementation — record as future enhancement
**Alternatives:** Implement now across Notebooks, Dashboards, and Documents tabs
**Why:** User decision: current functionality is sufficient. Feature would add an "Actions" column with View/View-Edit button opening a read-only modal showing raw JSON content, matching the pattern in Lookup Tables.
**Trade-offs:** Users cannot inspect raw document content inline for Notebooks/Dashboards (must use external DT app links). Documents tab viewer is currently owner-only via name click.
**Revisit if:** Users request inline content inspection, or when adding edit capabilities to document types beyond Lookup Tables.

---
