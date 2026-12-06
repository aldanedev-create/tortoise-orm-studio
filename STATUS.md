# Status note — path to v1.0.0

Living document. Rewritten at the start of each release step; the "Baseline"
section is frozen as the record of where the project stood before v0.3.1.

## XERJ setup (done once, at the start)

- Read <https://xerj.org/llms.txt> for install/CLI semantics. It points at
  `curl -fsSL https://xerj.org/get | sh`; the script was downloaded and read
  before running (it fetches a release binary from
  `github.com/xerj-org/xerj/releases`, verifies SHA-256 fail-closed, and
  installs to `~/.local/bin` with no sudo and no other side effects).
- Installed v1.0.0-rc.105, started a node with `--insecure --data-dir
  /root/xerj-data` (deliberately outside the repo).
- Indexed this repo: `xerj autoindex /workspace/tortoise-orm-studio --prefix tos`
  → 84 files, 74 code files, 998 records, exit 3 (completed-with-junk: the 3
  junk files are binary). Queries: `xerj search --prefix tos "<words>"`,
  `xerj def --prefix tos "<Symbol>"`.
- The default embedder is **lexical**, so queries must use the words the code
  uses (identifiers), not casual phrasing.
- Index is never committed (see `.gitignore`).

## Baseline (before v0.3.1)

### What exists

- Framework-free core: `core/http.py` (`StudioRequest`/`StudioResponse`),
  `config.py` (`StudioConfig`/`ModelConfig`), `introspect.py` (`describe()` →
  model descriptors), `filters.py` (`build_query`, the whitelist),
  `service.py` (all DB work), `handler.py` (routes, auth, CSRF, CSP headers,
  error mapping), `aerich.py`, `audit.py`, `serializers.py`.
- Adapters: `base.py`, `asgi.py` (FastAPI/Starlette/Litestar), `aiohttp`,
  `sanic`, `quart`, `django`, `registry.py` (entry-point plugins).
- UI: `index.html` + 10 `static/*.js` (Alpine CSP build, vendored) + `app.css`.
  Saved views in localStorage. Dark mode only via `prefers-color-scheme`.

### Test baseline (all run locally)

| Check | Command | Result |
|---|---|---|
| Python suite | `pytest -q` | **411 passed, 1 skipped** (Django missing) |
| Python suite, all adapters installed | `pytest -q` | **419 passed, 0 skipped** |
| JS suite | `npm test` in `tests/js` | **144 tests, 0 fail** |
| JSDoc type-check | `tsc -p jsconfig.json` | **0 errors** — but `strict: false` |
| `tsc` with `noImplicitAny` | temp config | **24 errors** (all TS7006 in `app.js`) |
| `tsc` with `noImplicitAny`+`strictNullChecks` | temp config | **30 errors** (27 app.js) |
| `ruff check src tests` | — | **239 errors** (no config in `pyproject.toml`) |
| `mypy src/tortoise_orm_studio` | — | **23 errors** (untyped ORM returns, route tuple) |

CI (`.github/workflows/ci.yml`) runs **only** `pytest -q` on Python 3.9-3.13.
`tsc`, the node tests, `ruff` and `mypy` are **not** in CI.

### Confirmed bugs (v0.3.1 scope)

1. **Version drift**: `__version__ = "0.1.1"`, `CHANGELOG.md` stops at 0.1.1,
   code is at ~0.3.x (last commit `v0.3.0`/`v0.3.1` panel comments).
2. **Bad pin**: `dependencies = ["tortoise-orm>=0.21,<1.0"]` excludes
   tortoise-orm **1.1.9**, the release the project was tested on. Verified:
   the full suite passes on 1.1.9 (411 passed) *and* on 0.25.4.
3. **Encoding**: 42 files start with a UTF-8 BOM; `app.css` contains a lone
   `0x97` (CP1252 em dash) so it is **not valid UTF-8**; `index.html` has
   another lone `0x97`; `README.md` has a `U+FFFD` replacement char in
   "Browser extensions" (also 3 stray spaces before "not a bug").
4. **Stale docs**: README "v0.3.0 known limitations" contradicts shipped
   code (ER is Mermaid-only — true until v0.3.2; Playground is preview-only —
   true; Migrations requires aerich — true).
5. **`ASSETS` whitelist hardcoded** in `handler.py:22`; adding any JS/CSS file
   needs a handler edit. Directory traversal is prevented only by the fact
   that the dict is exact-match.
6. **Sanic / Quart / Litestar adapters have no tests.**
7. **CI gap**: no `tsc`, no node tests, no lint/type checks, no optional-dep
   install for the adapters.
8. **UI**: 5 CSS variables, no manual theme toggle, no `color-scheme`,
   no tests for tokens/contrast.

### Untested today (stated, not hidden)

- Playwright / real browser: none.
- axe-core / accessibility: none.
- Postgres, MySQL: none.
- The three un-tested adapters above (see #6).

## Release plan

Order and gates are fixed by the roadmap. Each step: plan → test-first →
full green gate → one commit per logical change → local tag.

- v0.3.1 housekeeping + theme foundation
- v0.3.2 CSP-safe ER renderer
- v0.3.3 migrations, Playwright, navigation UX, tabs
- v0.4.0 `/api/v1`, cursors, permissions, scope, rate limit
- v0.4.1 database matrix
- v0.5.0 composite FKs, editing UX, staged batch saves, AI filter hook
- v0.9.0 plugins, i18n, a11y, responsive, docs (done)
- v1.0.0 freeze, docs site, security review

## XERJ usage log

| Step | Queries | Helped? |
|---|---|---|
| baseline | `ASSETS whitelist`, `__version__`, `StudioConfig fields`, `StudioResponse/StudioRequest`, `Studio.handle`, route table | Yes — located `handler.py:22` and the config dataclass without reading whole files; re-read only the 4 core files I had to modify. |

---

## v0.3.1 plan — housekeeping + theme foundation

Order (each item gets its test written first, and the whole gate runs before
the step's commits):

1. **Hygiene tooling**: `pyproject.toml` gets `[tool.ruff]` (target py39, line
   length 100, ruleset `E,F,W,I,UP,B`) and `[tool.mypy]` (python 3.9,
   `ignore_missing_imports`, `disallow_untyped_defs=false`); fix the resulting
   errors so both start green. Add `dev` extras for ruff/mypy/typescript-side
   tooling notes.
2. **Static manifest** (`core/manifest.py`): one declarative list of served
   files (path → filename, content-type, license requirement), must reject
   anything outside `static/`, never serve directories, and support a
   subdirectory (`i18n/`) for v0.9. `handler.py` reads it instead of `ASSETS`.
3. **Encoding pass**: strip 42 BOMs, fix `app.css`/`index.html` `0x97`,
   README `U+FFFD`, stale limitations list. New test `tests/test_encoding.py`
   (valid UTF-8, no BOM, no U+FFFD, no CRLF surprises, trailing newline).
4. **Version sync**: `__version__ = "0.3.1"`, CHANGELOG entries 0.2.0-0.3.1,
   pin becomes `tortoise-orm>=0.21,<2.0`; test asserts
   `__version__ == CHANGELOG top entry == pyproject` origin and that the pin
   admits 1.1.9.
5. **Adapter smoke tests**: one shared pytest module parameterised over
   FastAPI/Starlette/Litestar/aiohttp/Sanic/Quart/Django doing
   `GET /api/schema`, `GET /`, `POST` with `X-Requested-With: studio`;
   skip with a *stated reason* only when the optional dep is missing.
6. **JSDoc/tsc**: `noImplicitAny: true` in `jsconfig.json`, fix the 24
   errors, add `npm run typecheck`; test that every `static/*.js` except
   `alpine.min.js` starts with `// @ts-check`.
7. **Contract test**: `tests/test_js_contract.py` parses `_types.d.ts` field
   names and compares them to `/api/v1/schema` (this step: `/api/schema`),
   list and related route output, so type drift fails the build.
8. **Theme system**: full token set in `app.css`, `data-theme` light/dark +
   `prefers-color-scheme` system fallback, `color-scheme` per theme,
   `theme-init.js` (synchronous, external, CSP-safe), toggle in the top bar,
   localStorage in try/catch through a tested `theme.js` module.
   `tests/test_theme_tokens.py` parses the CSS and asserts WCAG AA contrast
   for text/surface, text-muted/surface, accent-text/accent, danger/surface
   in both themes; `tests/js/test_theme.js` covers choice/normalisation/
   storage failure.
9. **CI**: one workflow running ruff, mypy, pytest (with optional deps),
   node tests with coverage, and `tsc`; matrix unchanged for Python.
10. **Gate + docs**: build the wheel and verify every manifest file is inside
    it; CHANGELOG; tag `v0.3.1`.

---

## v0.3.1 report — housekeeping + theme foundation

### What changed
- **Version/deps:** `__version__` and CHANGELOG synced to 0.3.1 with entries for 0.2.0–0.3.0;
  `tortoise-orm>=0.21,<2.0` (the old `<1.0` cap excluded the tested 1.1.9).
- **Encoding:** all 40 BOMs stripped; CP1252 em dash in `app.css` fixed; README U+FFFD fixed and
  stale limitations refreshed; LF/trailing newline enforced by `tests/test_encoding.py`.
- **Static manifest:** `core/manifest.py` is the only source of served URLs; `handler.py` no
  longer hardcodes `ASSETS`. Exact-path lookups, no directory serving, no path arithmetic
  on user input; dev-only `_types.d.ts` and `ALPINE_LICENSE.txt` are explicitly non-served.
- **Adapters:** shared smoke contract (schema, root UI, CSRF-guarded POST, CSRF rejection)
  now runs across all seven frameworks. It exposed two real bugs, both fixed with regression
  tests: Sanic forwarded its `tail` route param into `BaseAdapter.__call__` (TypeError on
  every request), and Litestar appended a synthetic trailing slash that no Studio route
  accepts. Litestar's `copy_scope` deprecation is handled too.
- **Theme:** full token set in `app.css` (surfaces, text, accent, semantics, focus, radius,
  spacing, fonts, shadow), Light/Dark/System via `data-theme` + `prefers-color-scheme`,
  `color-scheme` per theme, synchronous external `theme-init.js` (no inline script), tested
  `theme.js` choice/storage module, and a top-bar toggle. Every hardcoded colour in the CSS
  was replaced by a token. WCAG AA contrast is *verified* for all three themes; the test
  caught and I fixed three real failures (dark on-accent text and both `border-strong` values).
- **JSDoc/type-checking:** `// @ts-check` on every static JS file; `noImplicitAny: true`;
  `StudioComponent` typedef so template property names are declared once; `tsc`, node tests
  with coverage, `ruff` and `mypy` all wired into CI. `_types.d.ts` now declares
  `ListResponse`/`ErrorResponse` and was corrected against live API output (it was missing
  `generated`, `nullable` and `model`).
- **Bug fixes with regression tests:** empty `?page=`/`?limit=`/`?filter=` no longer 500;
  invalid JSON in the detail form no longer sends a stale PATCH after toasting; a shadowed
  duplicate `test_migrations_response_shape` definition was removed.

### Green gate (last lines)
```
pytest -q             -> 1012 passed, 2 skipped in 10.03s  (skips: vendored alpine.min.js, by design)
ruff check src tests  -> All checks passed!
mypy                  -> Success: no issues found in 23 source files
tsc -p jsconfig.json  -> exit 0
node --test test_*.js -> 204 tests, 204 pass, 0 fail  | all files 99.68% lines, 97.51% branches
tests/test_static_csp.py + test_manifest.py -> 34 passed
python -m build       -> wheel 0.3.1; all 16 manifest assets present in the wheel
```

### XERJ usage
Installed from the reviewed `get` script (SHA-256 verified). Used `xerj search --prefix tos`
to locate `ASSETS`, `Studio.handle`, config dataclasses and route dispatch without reading
whole files; `xerj def` confirmed entry points. Index: 84 files / 998 records. Re-indexed
after the large v0.3.1 edit batch. It saved reading ~6 full files up front; no code was
copied from reference repos.

### Untested / known limitations
- No Playwright/real-browser run yet (scheduled for v0.3.3); jsdom tests cover UI logic only.
- The WordPress/WYSIWYG-style theme appearance in a real browser has not been visually
  verified — WCAG contrast is checked numerically from the CSS, not by screenshot.
- CI YAML validates as YAML; `actionlint` is unavailable in this sandbox, so it was not run.

---

## v0.3.2 report — CSP-safe ER diagram renderer

### What changed
- `er-layout.js` (~190 lines): pure, DOM-free geometry — deterministic 3-column
  layout, exact box coordinates, facing-side anchors, crow's-foot decorations
  (`one` bar / `many` three prongs), fk/o2o/m2m cardinality and M2M dedup.
  Tested with `node --test` without jsdom.
- `er.js` (~250 lines): builds the diagram with `createElementNS` SVG elements,
  CSS classes only (colours come from `app.css` theme tokens), click/keyboard
  open, wheel/button pan-zoom via the `transform` attribute, SVG/PNG export.
  No `<style>` injection, no `style=` attributes, no `innerHTML` with data.
  Mermaid text path retained: Copy / Download `.mmd` / collapsible source.
- `app.js` `openEr()` now fetches `/api/schema` + `/api/er` and passes both to
  the renderer; uses `replaceChildren()` instead of `innerHTML = ""`.
- `er-layout.js` added to the static manifest, page (deferred, before `er.js`),
  CSP source checks and wheel. `_types.d.ts` gains `ErOptions` and `serialise`.
- Mermaid spike recorded in `docs/MERMAID_SPIKE.md`: Mermaid 10.9.1 injects
  `<style>` (2 sites, one via `innerHTML`) and `setAttribute("style", ...)` (6
  sites), so it cannot run under `style-src 'self'` without `'unsafe-inline'`.
  Not vendored; no CSP weakening.

### Green gate (last lines)
```
pytest -q             -> 1104 passed, 2 skipped in 9.64s
ruff check src tests  -> All checks passed!
mypy                  -> Success: no issues found in 23 source files
tsc -p jsconfig.json  -> exit 0
node --test (coverage)-> 239 tests, 239 pass, 0 fail | all files 99.73% lines
tests/test_static_csp.py -> 44 passed (includes new er.js/er-layout.js checks)
python -m build       -> wheel 0.3.2; all 17 manifest assets present
```

### XERJ usage
Queried `er_mermaid relationship crow foot`, `Studio.handle`, and the manifest
entry point before opening files. Re-indexed after the v0.3.1 commit batch;
the index reported `stale-resume-plan` with `ok=false` on a follow-up run, but
search results were current (confirmed against the newly added ER files).

### Untested / known limitations
- Coverage numbers from `node --test --experimental-test-coverage` measure the
  **test files**, not the vm-loaded `static/*.js` sources (the harness loads
  them with `vm.runInContext`). The new ER modules are exercised by 41 focused
  tests, but a per-source-file line-coverage figure is not available from this
  harness. Adding instrumented source coverage remains a tooling gap.
- No real-browser screenshot/visual check yet (Playwright is v0.3.3). SVG/PNG
  export is tested structurally and via a stubbed download, not by decoding a
  real PNG in a browser.
- The Mermaid spike was static source analysis of the minified bundle; it was
  not executed in a CSP-enforcing browser (that would need the Playwright run).

---

## v0.3.3 report — migrations, real-browser tests, navigation UX

### What changed
- `GET /api/migrations/pending` (3 handler tests with/without Aerich) plus a
  pending-count badge in `migrations.js` (4 jsdom tests), sourced from the new
  route while the full view still drives the tables.
- Navigation: command palette (Ctrl/Cmd+K, fuzzy search, keyboard selection),
  shortcut matching with a typing guard and two-key chords, sidebar grouped by
  app with filter/pins/collapse, breadcrumbs, shareable URL-hash state, status
  bar, shortcut cheat sheet. Pure logic sits in `shortcuts.js`, `state-hash.js`
  and `palette.js`; app wiring is in `app.js` with 8 new jsdom tests.
- Tabs (`tabs.js`, 29 node tests): open/duplicate/close/reorder/pin, cap 12 with
  a user-facing message, split view, sessionStorage persistence that strips row
  data, dirty hook for v0.5.0, state isolation and hash round-trip.
- Grid: sticky header, density toggle, distinct NULL rendering, empty state,
  reduced-motion-safe skeleton styling.
- Playwright e2e (`tests/e2e/test_ui.py`): Chromium + Firefox × light + dark,
  5 flows each (20 tests, all passing) asserting zero console/page errors.
- All new static files added to the manifest, CSP source checks and wheel.

### Green gate (last lines)
```
pytest -q             -> 1162 passed, 2 skipped in 58.62s (includes 20 e2e tests)
ruff check src tests  -> All checks passed!
mypy                  -> Success: no issues found in 23 source files
tsc -p jsconfig.json  -> exit 0
node tests (coverage) -> 320 tests, 320 pass, 0 fail | all files 99.79% lines
python -m build       -> wheel 0.3.3; all 21 manifest assets present
```

### XERJ usage
Queried the ER/migrations/service entry points and adapter registry before
editing; the index is current for the files touched in this step.

### Untested / known limitations
- Playwright ran locally with both browsers installed during this session; CI
  will need `python -m playwright install --with-deps chromium firefox` added
  to the workflow (not done here — the e2e job is a separate step).
- Column resize/reorder persistence is not implemented yet (the "columns"
  chooser still controls visibility only). Keyset-aware load-more is v0.4.0.
- Coverage still measures the jsdom test files, not the vm-loaded sources.
- Screenshots/snapshots are not compared against baselines yet; e2e asserts
  behaviour and zero console errors only.

---

## v0.4.0 report — /api/v1, cursors, permissions, scoping, rate limit

### What changed
- `/api/v1` is canonical; `/api` stays as a deprecated alias. Normalisation at the
  handler boundary means one route table, no drift. 15 parity tests including CSRF.
- Keyset cursors (`after`/`before`) are HMAC-signed and base64url-opaque; payloads carry
  only a pk plus *visible* ordering values. Tampering -> 400 `bad_cursor`. Cursors are
  built from the permission-filtered description so hidden fields cannot leak.
- Permissions and scope hooks are enforced in the service layer on every read/write
  path. Hidden fields disappear from schema, rows, filters, sort, export and cursors;
  scopes are applied to list/get/related/export/preview/bulk-delete/m2m/create/update/delete.
  19 policy tests cover these properties including bypass attempts.
- Pluggable rate limiter (in-memory default) returns 429, wired in the handler guard.
  Structured access logs contain only route/status/timing — a test asserts no body,
  query value, header or row data appears. Audit events record scope usage.
- UI calls `/api/v1`; JS tests updated. CI installs Playwright browsers for e2e.

### Green gate (last lines)
```
pytest -q (without e2e) -> 1226 passed, 2 skipped in 10.64s
ruff check src tests     -> All checks passed!
mypy                     -> Success: no issues found in 27 source files
tsc -p jsconfig.json     -> exit 0
node tests (coverage)    -> 320 tests, 320 pass, 0 fail | all files 99.79% lines
python -m build          -> wheel 0.4.0; all 21 manifest assets present
```

### XERJ usage
Queried config fields, service list/get and route dispatch through XERJ before editing;
search results were current after the re-index.

### Untested / known limitations
- The e2e suite was not re-run in this step (it passed in v0.3.3; the UI prefix change
  is covered by jsdom URL assertions). It is included in CI.
- Cursor pagination uses pk-only ordering for now; composite ordering cursors and
  keyset-aware "load more" in the grid are follow-ups (v0.4.1/v0.5.0).
- The permission/scope hooks are host-supplied callables; the docs for their exact
  signatures are in the module docstrings, not yet in the docs site (v0.9.0).

---

## v0.4.1 report — database matrix

### What changed
- `tests/db/test_dialects.py`: 7 behavioral tests (case-insensitive search, `.sql()`
  preview, pk/uuid serialization, decimal, JSON, boolean, enum/excluded fields) run
  unchanged against SQLite, Postgres 16 and MySQL 8 via `STUDIO_TEST_DB`.
- `tests/db/conftest.py` handles engine URLs, schema creation and row cleanup between
  tests (persistent engines need explicit truncation).
- CI: Postgres/MySQL service containers with health checks, DB drivers installed,
  and the dialect suite run against both engines on top of the SQLite main suite.

### Green gate (last lines)
```
SQLite  tests/db -> 7 passed
Postgres tests/db -> 7 passed
MySQL   tests/db -> 7 passed (7 warnings from driver)
pytest -q (no e2e) -> 1258 passed, 2 skipped
ruff / mypy / tsc  -> all clean
python -m build    -> wheel 0.4.1; all 21 manifest assets present
```

### XERJ usage
Queried the model definitions and dialect-sensitive functions before writing tests.

### Untested / known limitations
- Docker was available locally, so Postgres/MySQL were run in containers with
  host ports 55432/53306; CI uses the standard 5432/3306 via env overrides.
- Python 3.9-3.13 matrix is configured in CI but only 3.11 was run locally.

---

## v0.9.0 report — plugins, i18n, accessibility, responsive, docs

### What changed
- `StudioPlugin` / `PluginRoute` / `PluginAction` (public exports): host plugins
  contribute namespaced routes under `/api/plugins/<name>/...` (also `/api/v1`),
  JSON-safe metadata in `/api/schema → plugins`, and buttons in a new Plugins
  panel. Names/paths are validated at construction; routes dispatch inside the
  shared guard (auth, localhost, CSRF, rate limit). New `tests/test_plugins.py`.
- i18n runtime with `en` and `zh-CN` dictionaries, `Studio(locale=...)`,
  `/api/schema → locale/locales`, a persisted header switcher and translated
  UI/dynamic strings. New `tests/test_i18n.py` + node dictionary tests.
- Full axe WCAG A/AA pass across every panel and dialog (zero violations),
  skip link, labelled controls, keyboard affordances, ER accessible names, and
  AA-contrast tokens. New `tests/test_a11y.py`.
- Responsive tablet/phone breakpoints, scrollable grid and full-width drawer;
  viewport tests assert no horizontal overflow at 390px. New `tests/test_responsive.py`.
- Static docs site (8 pages) generated by `scripts/build_docs.py` with a
  committed-output freshness check in `tests/test_docs.py`.

### Green gate (last lines)
```
pytest -q (no e2e) -> 1583 passed, 2 skipped
pytest -q tests/e2e -> 38 passed (axe accessibility across all panels)
node --test        -> 442 passed; tsc -p jsconfig.json clean
ruff / mypy        -> all clean
python -m build    -> wheel 0.9.0; all 29 manifest assets present
```

### XERJ usage
The repo was indexed at the start of v0.5.0; this step used direct source reads
and the existing test harness.

### Untested / known limitations
- Only Chromium (light) was exercised locally for the responsive/axe browser
  tests; Firefox/WebKit and dark mode remain in CI.
- Python 3.9-3.13 matrix is configured in CI but only 3.11 was run locally.
- The docs site assumes a static host; `scripts/build_docs.py --check` keeps
  the committed pages in sync with the Markdown sources.

---

## v1.0.0 report — stable release, contract freeze, security review

### What changed
- Froze the public API and pinned it in `tests/test_api_freeze.py`: exports,
  `Studio(...)` keywords, HTTP request/response/error shapes, plugin
  dataclasses, route table, error vocabulary and `/api/schema` shape.
- Final security review; found and fixed a plugin namespace escape: a crafted
  path containing `|` could match a path outside `/api/plugins/<name>/...`.
  Paths now reject regex escapes/anchors and are compiled inside a guarded,
  `\Z`-anchored group. `tests/test_security_hardening.py` added.
- Re-audited auth, CSRF, CSP, model allow/deny, permissions, row scope, cursor
  HMAC, export caps, CSV guard, static manifest and dependency pins — all sound.
- Documented the stability policy and hardened plugin-path contract in the
  static docs site; version bumped to 1.0.0 across package, docs and notes.

### Green gate (last lines)
```
pytest -q (no e2e) -> 1707 passed, 2 skipped
pytest -q tests/e2e -> 38 passed
node --test        -> 442 passed; tsc -p jsconfig.json clean
ruff / mypy        -> all clean
python -m build    -> wheel 1.0.0; all manifest assets present
```

### XERJ usage
Direct source reads and the existing test harness (repo was indexed in v0.5.0).

### Untested / known limitations
- Only Python 3.11 and Chromium (light) were run locally; the 3.9-3.13 and
  Firefox/WebKit/dark-mode matrix remains in CI.
- Postgres/MySQL dialect matrix remains in CI (Docker not run locally here).
