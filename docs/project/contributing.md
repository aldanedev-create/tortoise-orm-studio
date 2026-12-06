---
title: Contributing
description: Dev setup, CI gates, and how to add a locale, static asset or docs page.
---

# Contributing

## Dev setup

```bash
pip install -e ".[dev,fastapi,cli]"
cd tests/js && npm install
python examples/dev_server.py --fresh    # http://127.0.0.1:8000/studio/, admin / change-me
```

## CI gates

From `.github/workflows/ci.yml`:

```bash
ruff check src tests
mypy
pytest -q                      # SQLite; the full suite includes e2e
STUDIO_TEST_DB=postgres pytest -q tests/db
STUDIO_TEST_DB=mysql   pytest -q tests/db
cd tests/js && npm run typecheck && npm run test:coverage
python -m build                 # wheel must contain every manifest asset
```

Python 3.9–3.13 and Node 20 are in the CI matrix. Browser tests use Playwright Chromium and Firefox.

## Building for PyPI

`python -m build` produces an sdist and a wheel; `python -m twine check dist/*` must pass before publishing. The build backend is pinned to `hatchling>=1.27,<1.30` in `pyproject.toml`: hatchling 1.30+ writes `Metadata-Version: 2.5`, which older `twine` releases reject. Keeping the pin emits Metadata 2.4, accepted by every current uploader. If you raise the cap, verify `twine check` with the twine version you publish with. The README uses absolute GitHub raw URLs for images so it renders correctly on PyPI.

## Frozen API

The public API is frozen in 1.0.0. `tests/test_api_freeze.py` fails on any change to exports, `Studio(...)` keywords, request/response/error shapes, plugin dataclasses, routes, error codes or the `/api/schema` shape. A breaking change requires a major version bump.

## Adding a static asset to the app

1. Put the file in `src/tortoise_orm_studio/static/`.
2. Add an `Asset(url, file)` row to `core/manifest.py`. The app serves **only** exact URLs in this manifest; there is no path arithmetic on user input.
3. Update `tests/test_manifest.py` and `tests/test_static_csp.py` if needed. No inline scripts or styles — the CSP is `script-src 'self'` / `style-src 'self'`.

## Adding a locale

1. Add `static/i18n.<locale>.js` with the same keys as `i18n.en.js` and `i18n.zh-CN.js`.
2. Add the asset to the manifest, a `<script defer>` tag to `static/index.html`, and the locale to `LOCALES` in `core/i18n.py`.
3. Add a dictionary test in `tests/js/`.

## Adding a docs page

1. Create the `.md` file under `docs/` with `title` and `description` frontmatter.
2. Add one entry to `docs/nav.json`.
3. Run `python scripts/build_llms.py` to regenerate `llms.txt` and `llms-full.txt`.
4. Run `pytest -q tests/test_docs.py` — it fails on a missing nav entry, a file not in nav, a broken internal link or stale `llms-full.txt`.
