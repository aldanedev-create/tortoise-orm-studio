# AGENTS.md — tortoise-orm-studio

This is the canonical agent guide for this repository. `CLAUDE.md` points here.

## What the project is

A browser-based data viewer/editor for Tortoise ORM (think Prisma Studio). Unofficial; not affiliated with Tortoise ORM or Prisma. Version 1.0.0, MIT. Python 3.9+, Tortoise ORM 0.21–1.x.

## Repo layout

```
src/tortoise_orm_studio/   package
  studio.py                Studio facade (public API is frozen)
  auth.py                  basic_auth, bearer_token
  adapters/                framework glue (base, registry, asgi, aiohttp, sanic, quart, django)
  core/                    handler, service, filters, introspect, permissions, scoping,
                           plugins, pagination, audit, ai, aerich, i18n, manifest, http, config
  static/                  the CSP-safe single-page UI
examples/                  dev_server.py and per-framework examples
tests/                     pytest suite, tests/models.py, tests/e2e/, tests/js/
docs/                      static docs site (plain .md + shell), separate from the app
docs/site/ -> retired      (old generated HTML, replaced by the static shell)
scripts/                   build_llms.py, publish.py, vendor_alpine.sh
```

## Run the dev server

```bash
python examples/dev_server.py --fresh
# http://127.0.0.1:8000/studio/   login: admin / change-me
```

`--fresh` recreates the SQLite file; `--read-only` starts read-only; `--port` changes the port. The sample models are in `tests/models.py`.

## Tests and CI gates

From `.github/workflows/ci.yml`:

```bash
ruff check src tests
mypy
pytest -q                                   # SQLite + e2e
STUDIO_TEST_DB=postgres pytest -q tests/db
STUDIO_TEST_DB=mysql   pytest -q tests/db
cd tests/js && npm run typecheck && npm run test:coverage
python -m build                             # wheel must contain every manifest asset
python scripts/build_llms.py --check        # docs llms files current
pytest -q tests/test_docs.py                # docs site consistency
```

CI matrix: Python 3.9–3.13, Node 20, Chromium + Firefox, Postgres 16 + MySQL 8.

## Frozen public API

The public surface is frozen in 1.0.0. `tests/test_api_freeze.py` pins exports, `Studio(...)` keywords, request/response/error shapes, plugin dataclasses, the route table, error codes and `/api/schema`. **Any breaking change requires a major version bump.** Additive response keys are fine within 1.x. `/api/v1/` is the stable prefix; `/api/` is a deprecated alias.

## CSP rules (apply code)

- No inline scripts or styles in the app. The CSP is `script-src 'self'` / `style-src 'self'`; the CSP build of Alpine disables `x-html`.
- Every static asset must be listed in `core/manifest.py`; the app serves only exact URLs. No path arithmetic on user input.
- Locale dictionaries are plain JS registered before Alpine starts; no `fetch` at runtime.
- Keep the WCAG A/AA work intact (labels, focus trapping, contrast, reduced motion). The axe e2e test must stay green.

## Do not weaken safe defaults

- `read_only=True` by default; writes require `read_only=False`.
- Localhost-only without `auth`; CSRF header required on writes.
- Filter whitelist, CSV-injection guard, export/batch caps stay on.
- Unique `cursor_secret` in production; never expose without auth.
- Plugins are trusted host code; a plugin write route bypasses `read_only`.

## Docs site notes

The docs site under `docs/` is separate from the app: plain Markdown + a static shell, hosted on GitHub Pages. It is never bundled into the wheel or served by the app. Add a page by adding a `.md` with `title`/`description` frontmatter and one `nav.json` entry, then run `python scripts/build_llms.py` and `pytest tests/test_docs.py`. CDN versions must be pinned with real SRI hashes and listed in `docs/VENDOR.md`.

## Style

Plain, precise, no marketing fluff. Verify claims against source before documenting them. One logical change per commit.
