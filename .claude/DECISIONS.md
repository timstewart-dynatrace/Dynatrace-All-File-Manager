# Decisions

This file tracks all non-trivial technical decisions made during this project.
See `rules/common/decisions.md` for the logging format and rules.

---

## 2026-12-22 — Deferred: Deploying the Four Standalone Apps

**Chosen:** User decision: do not deploy the four standalone single-feature apps (notebooks, dashboards, lookup, documents). Only the combined app (`my.dt.file.manager`) is deployed. Tabled and not planned — no task, phase or schedule is attached to it. The configs, `appTarget.<name>.ts` files, `scripts/with-target.mjs` and the `deploy:*`/`start:*` scripts stay in the repo unchanged.
**Alternatives:** (1) Remove the standalone configs and tooling — not done, it would reverse the 2026-07-06 decision and it is not known whether any of those apps are installed in a tenant. (2) Deploy them now — not wanted.
**Why:** User decision. No further reason was recorded; the combined app already provides all four features.
**Trade-offs:** The standalone configs and scripts remain maintained but unused, and every release still bumps the version in all five `app.config*.json` files. There is no reduced-scope app for giving separate groups narrower access.
**Revisit if:** Separate user groups need a narrower OAuth scope set per feature, or the standalone tooling is judged not worth carrying and should be removed.

---

## 2026-12-22 — Do Not Use `app.hidden` to Keep the App Off the Launcher

**Chosen:** User decision: remove `"hidden": true` from `app.config.json` (shipped in 0.5.7, reverted in 0.5.8).
**Alternatives:** Keep it hidden — rejected, a hidden app cannot be opened at all.
**Why:** `app.hidden` is documented in the `dt-app` schema only as "Hides the listing in the App Launcher. Useful for widget apps". In practice, opening a hidden app's URL shows "This application is not available for direct access", so it is unusable for an app people open themselves. This was assumed to only unlist it; that assumption was wrong and was found only after deploying to the development tenant.
**Trade-offs:** The app is listed in the App Launcher again. Restricting who sees or uses it has to be done with IAM policies, and no documented way to place a custom app page in the Settings menu was found.
**Revisit if:** Dynatrace documents a supported way to register an app page in the Settings menu, or to unlist an app while keeping it directly reachable.

---

## 2026-12-22 — Dependency Refresh: Majors Held Back by Upstream Peer Limits

**Chosen:** User decision: upgrade everything to latest including majors, in an isolated git worktree (Node 22 via `.nvmrc`). Result: React 19.3, TypeScript 6.0.x, Strato 3.20, dt-app 1.24, tsx 4 — but `react-intl` pinned to `^7`, `eslint`/`@eslint/js` pinned to `^9`, `typescript` pinned to `~6.0`, and an `overrides` entry (`react-intl` → `typescript: $typescript`).
**Alternatives:** `--legacy-peer-deps` / `--force` to install latest of everything — rejected, it hides real incompatibilities and makes `npm ci` behaviour depend on flags nobody remembers.
**Why:** Each cap is an upstream peer range, verified with `npm view`: `@dynatrace/strato-components@3.20.1` peers `react-intl ^6 || ^7`; `@microsoft/eslint-plugin-sdl@1.1.0` peers `eslint ^9` and `eslint-plugin-react@7.37.5` tops out at `^9.7`; `typescript-eslint@8.77` peers `typescript <6.1`. The `overrides` entry exists because `react-intl@7.x` declares an *optional* peer `typescript ^5.6`, which npm rejects against TS 6 when it re-resolves the tree; react-intl only ships types from it, and build/lint/tests pass. Also removed `@dynatrace-sdk/client-grail` (a `file:./mocks/client-grail` link to a directory never committed, imported nowhere — it broke clean installs) and the unused `three` / `@react-three/*` packages.
**Trade-offs:** Not on the newest react-intl (13) or ESLint (10). The `overrides` entry silences a legitimate-looking npm warning; if react-intl 7 types ever break under TS 6, that is where to look. `npm audit` still reports findings (4 moderate in production, 4 high in dev) that are all transitive inside Dynatrace's own packages (`strato-components` → `@vanilla-extract/css` → `css-what`; `dt-app` → `jsdom` → `parse5`); the only offered fix is downgrading Strato to 0.85 and was not taken.
**Revisit if:** Strato widens its `react-intl` peer, `eslint-plugin-sdl` supports ESLint 10, or `typescript-eslint` supports TS 6.1+. Re-run `npm view <pkg> peerDependencies` for each, then drop the corresponding pin.

---

## 2026-07-21 — Deferred: Share Notebooks/Dashboards with Named Individuals (Direct Shares)

**Chosen:** Defer implementation — record as future enhancement. User decision: document the approach, do not build it now.
**Alternatives:** Implement a "smallest useful" slice now (grant-only, read-only, users + groups, alongside the existing link flow, Notebooks + Dashboards only) — scoped at roughly one focused session.
**Why:** Today's sharing (`api/notebooksShare.function.ts`, `api/dashboardsShare.function.ts`, `api/filesShare.function.ts`) uses `environmentSharesClient.createEnvironmentShare()`, which produces a link claimable by anyone in the tenant. The environment-share API has no recipient concept at all — its request body is only `{ documentId, access }` — so named-individual sharing cannot be layered onto the existing endpoints. It requires a different API family, `directSharesClient` in the already-installed `@dynatrace-sdk/client-document`, plus a user-lookup step. Findings worth keeping so this doesn't need re-researching:

- **Sharing:** `directSharesClient.createDirectShare({ body: { documentId, access, recipients }, sendNotification: true })`, then `addDirectShareRecipients()` for subsequent additions. Recipients are `{ id, type: "user" | "group" }`.
- **Critical constraint:** a document can have at most **one direct-share per access type**. Bulk sharing must therefore be find-or-create (`listDirectShares({ filter: "documentId=='<id>'" })` → create if absent, else add recipients). A plain create fails with `ShareAlreadyExists` the second time a person is added to the same notebook — the inverse of the existing bulk loop's "share exists → skip" logic.
- **Recipients are SSO UUIDs, not emails,** and the API explicitly does **not** validate them ("technically possible, albeit pointless, to add non-existing users"). A free-text email field would silently no-op on every typo, so recipient input must come from a resolved picker.
- **User lookup:** `usersAndGroupsClient` in the already-installed `@dynatrace-sdk/client-iam` — `getActiveUsersForOrganizationalLevel({ levelType: "environment", levelId: getEnvironmentId(), partialString })` returns `{ uid, email, name, surname }`; `getVisibleGroupsForAccount()` for groups. `partialString` has a 3-character minimum.
- **New scopes required:** `document:direct-shares:read`, `document:direct-shares:write` (plus `:delete` only if revoke is added), `iam:users:read`, `iam:groups:read` — on `app.config.json` and the affected `app.config.<target>.json` files.
- **Two unknowns to verify first:** (1) whether `getEnvironmentId()` resolves inside an app function (server side) or must be passed from the UI; (2) whether the account-level `iam:*` scopes need an account-admin consent step that the `document:*` scopes did not.

**Trade-offs:** Bulk sharing remains link-based only — a share link is claimable by anyone in the environment who receives it, so distribution control is by link handling rather than by identity. Users needing per-person grants must do them one document at a time in the native Notebooks/Dashboards share dialog, which defeats the purpose of a bulk manager. The `@dynatrace-sdk/client-iam` dependency stays installed but unused.
**Revisit if:** Users need to grant access to specific people across many notebooks at once, or link-based sharing proves too permissive for a tenant's governance requirements. If revisited, also decide whether the shared-vs-per-entity function question applies: direct shares are entity-agnostic, so one `api/directShare.function.ts` could serve both Notebooks and Dashboards, unlike the current byte-identical-per-entity `*Share.function.ts` files.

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
