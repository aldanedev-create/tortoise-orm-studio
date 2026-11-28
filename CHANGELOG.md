# Changelog

## 0.1.1
- Full pytest suite: 284 tests covering introspection, filters, service, handler, adapters, CLI, integration
- Fix: backward-FK traversal on models with custom `source_field` now uses Tortoise's reverse manager
- Version tracked from `__init__.py` (single source of truth)
- Release workflow verifies tag matches package version
- Added `[project.urls]`, classifiers, keywords, `tortoise-orm<1.0` upper bound

## 0.1.0
- Initial release: introspection, JSON API, read-only default, auth hooks, CSRF, ASGI core,
  FastAPI/Starlette/Litestar/aiohttp/Sanic/Quart adapters, CLI, Alpine UI, export, audit hook.
