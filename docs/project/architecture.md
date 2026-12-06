---
title: Architecture
description: Code layout and how a request flows through Studio.
---

# Architecture

## Layout

```
src/tortoise_orm_studio/
  __init__.py          public exports, __version__
  studio.py            Studio facade
  auth.py              basic_auth, bearer_token
  plugins.py           public plugin exports
  adapters/            framework glue (base, registry, asgi, aiohttp, sanic, quart, django)
  core/
    http.py            StudioRequest, StudioResponse, StudioError, JSON helpers
    config.py          StudioConfig, ModelConfig, hook types
    handler.py         routes, guard, error mapping, security headers
    service.py         all database work
    introspect.py      model descriptors, relations, filter paths, ER/Pydantic text
    filters.py         whitelist -> Tortoise Q objects
    pagination.py      HMAC-signed keyset cursors
    permissions.py     per-model/field permission evaluation
    scoping.py         row-level Q hook
    serializers.py     typed value coercion
    plugins.py         plugin manager and route compilation
    audit.py           StudioAudit model and hook
    ai.py              AI prompt building and strict output parsing
    aerich.py          migration inspection
    i18n.py            locale metadata
    manifest.py        exact-path static asset whitelist
  static/              the CSP-safe single-page UI
```

`docs/MERMAID_SPIKE.md` records the decision not to vendor Mermaid.

## Request flow

1. An adapter builds a `StudioRequest` from the native request and calls `await studio.handle(req)`.
2. `StudioHandler.handle()` runs `_guard`: rate limiter, auth, localhost rule, CSRF/origin checks.
3. `_dispatch()` normalizes `/api/v1` to `/api`, serves exact-path static assets for GET, then matches the built-in route table. Plugins are matched only after built-ins.
4. The `r_*` route method calls `StudioService`, which builds permission-filtered descriptors and whitelisted queries.
5. The handler maps errors to JSON and adds `x-content-type-options: nosniff`, `cache-control: no-store` and the strict CSP header.
6. The adapter converts `StudioResponse` back to the native response, sending headers and bytes unchanged.

See [Core concepts](../getting-started/concepts.md) and [Contributing](contributing.md).
