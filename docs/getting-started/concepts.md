---
title: Core concepts
description: Studio, the handler, adapters, model keys, connections and the read-only default.
---

# Core concepts

## Studio

`Studio` is the object you construct and configure. It holds the config, service and handler, and exposes four public methods: `register()`, `handle()`, `asgi()` and `mount()`.

```python
from tortoise_orm_studio import Studio
studio = Studio(read_only=True, auth=my_auth)
studio.register(User, list_display=["id", "email"], exclude=["password_hash"])
```

`register()` applies per-model options; see [Per-model options](../guides/model-options.md).

## Handler

`StudioHandler` is the single place that knows routes, auth, CSRF, localhost rules, error mapping and the security headers. Every request — including plugin routes — passes through the same guard. Adapters never reimplement these checks.

## Adapters

An adapter translates a native framework request into `StudioRequest` and `StudioResponse`. Built-in installers exist for FastAPI, Starlette, Litestar, aiohttp, Sanic, Quart and Django. Any framework that can mount an ASGI sub-application can use `studio.asgi()` directly; see [Wrapping Studio for other frameworks](../guides/other-frameworks.md).

## Model keys

Models are addressed by the key Tortoise uses in `Tortoise.apps`, such as `models.Author`. The app label is the first key in your `TORTOISE_ORM["apps"]` dict. A key that is not registered, or is hidden by `allow_models`, `deny_models` or permissions, returns 404 `unknown_model`.

## Connections

If your Tortoise config defines more than one connection, pass `?connection=name` on list, get, export, preview and write routes, or choose one in the UI's connection selector. An unknown name returns 400 `bad_connection`. A batch may not mix connections.

## Read-only default

`Studio()` defaults to `read_only=True`; every write route returns 403 `read_only`. Set `read_only=False` only after you have configured authentication and, for production, a unique `cursor_secret`. See the [Production checklist](../guides/production.md).
