# Changelog

## 1.0.0
- First stable release. The public API is frozen and pinned by
  `tests/test_api_freeze.py`: package exports, `Studio(...)` keyword arguments,
  `StudioRequest`/`StudioResponse`/`StudioError` shapes, plugin dataclasses,
  the HTTP route table, the error-code vocabulary and the top-level
  `/api/schema` shape. Any change to these is a breaking change requiring a
  major version bump; `/api/v1/` is the stable prefix and `/api/` stays as a
  deprecated alias. Additive response keys are allowed within 1.x.
- Final security review. Hardened plugin route paths: `|`, `^`, `$`, `\` and
  whitespace are rejected at construction, regex groups must be balanced, and
  the compiled pattern is wrapped under the plugin prefix and anchored with
  `\Z`. Previously a crafted path such as `/x|/y` could match the top-level
  path `/y`, escaping the plugin namespace. Verified auth, CSRF, CSP, model
  allow/deny, permissions, row scope, cursor HMAC, export caps, CSV-injection
  guard, static manifest and dependency pins; new `tests/test_security_hardening.py`.
- Documentation: added the v1.0.0 stability policy and the hardened plugin-path
  contract to the static docs site.
- Full green gate: pytest, node tests, tsc, ruff, mypy and wheel build with all
  manifest assets present.

## 0.9.0
- Plugin API: `Studio(plugins=[...])` accepts `StudioPlugin` objects that
  contribute namespaced routes under `/api/plugins/<name>/...` (also under
  `/api/v1`), JSON-safe metadata in `/api/schema → plugins.<name>` and
  declarative `PluginAction` buttons in a new Plugins panel. Routes dispatch
  inside the normal handler, after the shared auth / localhost / CSRF /
  rate-limit guard; names and paths are validated at registration and cannot
  collide with built-ins. Plugin handlers are trusted host code and are not
  policed by `read_only`. New `tests/test_plugins.py` plus node contract tests.
- Internationalization: English and Simplified Chinese ship as CSP-safe JS
  dictionaries. `Studio(locale=...)` sets the initial language, `/api/schema`
  publishes `locale`/`locales`, and a header switcher persists the choice
  under `studio.locale.v1`. All UI strings are translated; `t()` falls back to
  English then to the key, and placeholders are interpolated safely. New
  `tests/test_i18n.py` and node tests pin the runtime and both dictionaries.
- Accessibility: a live axe-core WCAG 2.0/2.1 A+AA pass now runs over every
  panel and dialog in the browser suite with zero violations. Added a skip
  link, translated accessible names, keyboard-operable tabs and sortable
  headers, focus trapping, full accessible names on ER boxes, and AA contrast
  for muted/accent tokens. `tests/test_a11y.py` adds browser-free regressions.
- Responsive layout: tablet and phone breakpoints stack the sidebar, wrap
  toolbars, keep forms and dialogs in one column, make the detail drawer
  full-width and scroll wide grids horizontally. New viewport tests assert no
  horizontal page overflow on a 390px screen.
- Documentation site: eight static pages generated from Markdown by
  `scripts/build_docs.py`; `tests/test_docs.py` fails when committed HTML is
  stale. Covers installation, configuration, the HTTP API, plugins, i18n,
  accessibility and security.
- Wired installed wheel metadata to the new version. The full green gate is
  green: pytest, node tests, tsc, ruff, mypy and wheel build with every
  manifest asset present.

## 0.5.0
- `POST /api/v1/batch` (with the `/api/batch` alias): an ordered list of
  `create|update|delete|m2m_add|m2m_remove` operations runs inside ONE
  `tortoise.transactions.in_transaction`. All-or-nothing rollback; the error
  payload names the failing operation index and code. `max_batch` caps the list
  (default 500), a batch may not mix connections, and an `update` may carry
  `expected` last-seen field values for optimistic concurrency (409 `conflict`).
- Every operation reuses the single-row write methods, so read-only, CSRF,
  permissions, row scope, typed coercion and Tortoise signals still apply.
  Audit events are buffered and emitted only after a successful commit, one
  per operation, sharing a `batch_id` — nothing is audited for a rollback.
- `StudioConfig.max_batch` and `max_batch` in `/api/schema` limits; the JS
  `Limits` type is kept in sync. New `tests/test_batch.py` covers all of the
  above (24 tests).
- Atomicity depends on the database and driver supporting transactions; the
  SQLite, Postgres and MySQL setups in CI all do.
- UI program G2 (part 1): `static/pending.js` is a pure staged-changes store
  (stage, merge by row/relation, field-level diff, discard, undo, dirty flag,
  batch request body with no UI-only keys). Wired into the detail view with
  Stage/Save all/Discard/Undo controls and a Pending changes panel; staging
  marks the tab dirty so the existing close guard fires. 22 new node tests
  plus 7 app-level tests; the store ships under the same CSP and manifest.
- Non-pk `to_field` FKs: introspection now resolves the target field (not the
  pk) for coercion, validation, display and the related route, including when
  combined with a custom `source_field`. 11 new tests in `tests/test_tofield.py`.
- Large tables: `max_export_rows` is exposed in `/api/schema` limits, and 7 new
  tests pin the export cap (JSON/CSV, filters, scope, zero cap) plus list count
  correctness. README documents the `COUNT` cost on large tables.
- Optional AI filter hook (program G3): `Studio(ai_filter=fn)` with
  `POST /api/v1/ai/filter`. The prompt is built from the permission-filtered
  schema with no row data; model output is parsed as strict JSON and run
  through the manual-filter whitelist (`bad_ai_output` on anything else).
  Timeout (504), hook errors (502), rate limiting and `features.ai_filter`
  in `/api/schema` are covered. UI is fully hidden when the hook is unset;
  results appear as reviewable chips and are never auto-applied. 29 new node
  tests plus 23 Python tests.
- UI program D (part 2) + accessibility groundwork (E): row detail is now a
  side drawer (list stays visible) with an unsaved-changes indicator, a
  field-level diff and a confirm-on-leave guard; double-click cells to edit
  inline reusing typed widgets, with single-level undo staged through the
  pending/batch path. `a11y.js` adds focus discovery, Tab trap and focus
  save/return used by the drawer; `inline-edit.js` is a pure edit state
  machine. Added reduced-motion handling. Also fixed a latent CSP bug where
  `String()`/`JSON.stringify()` appeared directly in Alpine expressions (no
  prior test had seeded a real row). 30 new node tests, app tests and a
  real-browser drawer flow across both themes.
- UI program D (part 3): a per-row "Copy as" menu offers JSON, a Tortoise
  `create()` snippet and a CSV line (`copy-as.js`, pure formatters, 8 node
  tests); a JSON tree in the drawer (`json-view.js`) is collapsible, copies
  path/value, validates edits and colours syntax with CSS classes only (9
  jsdom tests). Both are CSP-safe (textContent + addEventListener) and shipped
  through the manifest. Real-browser flow covers the menu and tree across both
  themes. Fixed a clipped-dropdown bug (`td{overflow:hidden}`) found by e2e.
- Playground polish + accessibility groundwork (programs D/E): the playground
  records query timing, keeps a localStorage query history (shape only, no row
  data, storage failures degrade gracefully) with load/clear controls, and can
  open the current query in the list view. `query-history.js` has 9 node tests.
  The detail drawer, modal pickers and command palette now share `a11y.js` for
  focus discovery, Tab trapping and focus save/return; dialogs/menus/tabs carry
  proper roles and labels, and reduced-motion is honoured. Fixed two real e2e
  bugs: the palette focused its input before `x-show` revealed it, and pickers
  had no focus trap. Real-browser flow covers keyboard access across both
  themes. 21 new node tests and 6 app tests.

## 0.4.1
- Database matrix: `tests/db/test_dialects.py` runs the same 7 behavioral tests against
  SQLite, Postgres 16 and MySQL 8 (all passing locally); CI uses service containers and
  a `STUDIO_TEST_DB` selector. Dialect-sensitive paths covered: case-insensitive search,
  `.sql()` preview, pk/uuid serialization, decimal, JSON, boolean and enum/excluded fields.
- Async drivers `asyncpg` and `aiomysql` added to CI.

## 0.4.0
- All routes are now under `/api/v1`; `/api` remains a deprecated alias. The UI calls
  `/api/v1` and parity tests prove both prefixes behave identically including CSRF.
- `core/pagination.py`: opaque, HMAC-signed keyset cursors via `after`/`before` on the
  list route. Cursors contain only a pk and visible ordering values; tampering returns
  400 `bad_cursor`. Offset paging still works.
- `core/permissions.py`: per-model/per-field read/write rules via `Studio(permissions=...)`.
  Hidden fields vanish from schema, rows, filters, sort, export and cursors; writes to
  hidden fields are rejected. Enforced in the service layer, not just the UI.
- `core/scoping.py`: row-level scope hook via `Studio(scope=...)` applied on list, get,
  related, export, preview, bulk-delete, m2m, create, update and delete, with bypass tests.
- `core/ratelimit.py`: pluggable in-memory rate limiter via `Studio(rate_limiter=...)`;
  over-limit requests return 429. Structured access logs include route/status/timing but
  never bodies, query values, headers or row data. Audit events record scope usage.
- Tests for all of the above (19 policy tests, 15 alias tests) plus `/api`/`/api/v1` parity.

## 0.3.3
- `GET /api/migrations/pending`: dedicated Aerich pending-migrations route; the
  migrations panel shows a pending badge sourced from it.
- Navigation UX: command palette (Ctrl/Cmd+K) with fuzzy search, keyboard
  shortcuts (`/`, `j`/`k`, Enter, Esc, `g m`, `?` with a typing guard), sidebar
  grouped by app with filter and pins, breadcrumbs, shareable URL-hash state,
  status bar, collapsible sidebar and a shortcut cheat sheet.
- Multiple tabs (`tabs.js`): open/duplicate/close/reorder/pin, a 12-tab cap,
  split view, sessionStorage persistence that never stores row data, dirty
  hook for v0.5.0 and state isolation between tabs.
- Grid: sticky header, density toggle, distinct NULL rendering, empty state.
- Playwright e2e suite (Chromium + Firefox, light + dark) asserting zero console
  errors across list, filter, palette, panels and theme.
- New modules added to the static manifest, CSP checks and wheel.

## 0.3.2
- In-app CSP-safe ER diagram: vanilla JS SVG renderer (`er.js` + `er-layout.js`) with
  model boxes, PK-marked field rows, crow's-foot fk/o2o/m2m edges, deterministic
  non-overlapping layout, pan/zoom, click-to-open and SVG/PNG export. All colours
  come from `app.css` theme tokens; no `<style>` injection, no `style=` attributes,
  no `innerHTML` with data.
- Mermaid text export retained (`/api/er`, Copy/Download `.mmd`). Mermaid-spike result
  recorded in `docs/MERMAID_SPIKE.md`: Mermaid 10.9.1 injects `<style>` and `style=`
  and cannot work under the default CSP, so it is not vendored.
- Tests: pure layout tests (determinism, non-overlap, cardinality, M2M dedup), jsdom
  renderer tests (CSP safety, click/keyboard open, zoom bounds, exports), CSP source
  checks covering the new files.

## 0.3.1
- Housekeeping: `__version__`/CHANGELOG synced to the actual release; all tracked text files are
  clean UTF-8 without BOMs or U+FFFD; the stale v0.3.0 limitations list is refreshed.
- Dependency: `tortoise-orm>=0.21,<2.0`. The old `<1.0` cap excluded 1.1.9, which the suite
  passes on; CI must cover both the 0.25 and 1.1 lines.
- Static files are now served from one declarative manifest (`core/manifest.py`) with exact-path
  lookups only — no directories, no path arithmetic on user input, no handler edits for new files.
- Adapter smoke tests for FastAPI, Starlette, Litestar, aiohttp, Sanic, Quart and Django.
- Theme system: design tokens in `app.css` for surfaces, text, accent, semantics, focus, radius,
  spacing, fonts and shadow; Light/Dark/System toggle persisted through a tested module;
  `theme-init.js` paints the saved theme before first paint without an inline script; WCAG AA
  contrast is verified by test for every theme. All colours come from tokens.
- Tooling: `ruff`/`mypy` configured and green; `tsc` with `noImplicitAny` and `// @ts-check` on
  every static JS file; node tests, `tsc`, `ruff` and `mypy` run in CI; JSDoc/API contract tests
  catch drift between `_types.d.ts` and the Python schema; encoding and version-consistency tests.
- Fixed: empty query parameters (`?page=`, `?limit=`, `?filter=`) fell back to Python `None` and
  raised a 500 on list/audit routes; they now use the documented defaults.
- Fixed: saving a detail form with invalid JSON showed an error *and* still sent a PATCH with
  stale values; parsing now aborts the write before any request is made.
- Fixed: a shadowed duplicate `test_migrations_response_shape` definition silently discarded the
  first test; removed.

## 0.3.0
- Query playground with filter/sort/search preview and `.sql()` display.
- In-app ER diagram panel with field rows and relationship lines; Mermaid text export retained.
- Migrations panel backed by Aerich pending/applied data.
- Toast notifications and typed widget set.

## 0.2.2
- FK/O2O pickers and M2M picker in the detail form.
- Virtual FK/O2O fields in list and detail views.

## 0.2.1
- Filter-builder UI and column chooser.
- Node/jsdom UI test harness.

## 0.2.0
- Typed form widgets, Django adapter, form/JSON mode toggle.

## 0.1.1
- Full pytest suite: 284 tests covering introspection, filters, service, handler, adapters, CLI, integration
- Fix: backward-FK traversal on models with custom `source_field` now uses Tortoise's reverse manager
- Version tracked from `__init__.py` (single source of truth)
- Release workflow verifies tag matches package version
- Added `[project.urls]`, classifiers, keywords, `tortoise-orm<1.0` upper bound

## 0.1.0
- Initial release: introspection, JSON API, read-only default, auth hooks, CSRF, ASGI core,
  FastAPI/Starlette/Litestar/aiohttp/Sanic/Quart adapters, CLI, Alpine UI, export, audit hook.
