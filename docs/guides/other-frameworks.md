---
title: Wrapping Studio for other frameworks
description: Mount studio.asgi(), write a BaseAdapter, and register an installer so studio.mount() works anywhere.
---

# Wrapping Studio for other frameworks

There are three levels of integration, from simplest to most involved.

## 1. Any ASGI framework: mount `studio.asgi()`

`Studio.asgi()` returns a pure ASGI app. If your framework can mount a sub-application at a path prefix, no adapter code is needed:

```python
app.mount("/studio", studio.asgi())
```

`StudioASGI` strips `scope["root_path"]` when newer servers keep the full path, so the handler always sees a path relative to the mount point. The built-in Litestar installer also strips a synthetic trailing slash that Litestar appends to nested paths; if you mount elsewhere your framework may need the same fix.

`studio.asgi()` with no argument does **not** initialize Tortoise. With `tortoise_config=...` it initializes Tortoise on lifespan startup and closes all connections on shutdown. When mounting inside an existing app, let the host app initialize Tortoise and call `studio.asgi()` without the argument.

## 2. Without sub-app mounting: write a `BaseAdapter`

Subclass `BaseAdapter(studio, prefix="/studio")` and implement three methods:

```python
from tortoise_orm_studio.adapters.base import BaseAdapter

class MyAdapter(BaseAdapter):
    async def to_request(self, native) -> StudioRequest: ...
    def to_response(self, res: StudioResponse) -> Any: ...
    def install(self, app) -> None: ...   # catch-all at prefix and prefix/{tail}
```

`__call__` is the route handler: it runs `to_response(await studio.handle(await to_request(native)))`.

### The `StudioRequest` contract

| Field | Meaning |
|---|---|
| `method` | `GET`, `POST`, `PATCH` or `DELETE`. |
| `path` | Relative to the mount prefix, starting with `/`. |
| `query` | `Dict[str, List[str]]`, multi-valued. |
| `headers` | Lower-case keys, passed through unmodified. Auth and CSRF read `x-requested-with`, `origin`, `host`, `authorization`, `x-forwarded-for` and `forwarded`. |
| `body` | Raw bytes. |
| `client` | The real remote socket address. Without `auth`, Studio is localhost-only; a missing or spoofed `client` can lock users out or weaken that rule. Never take it from a header. |
| `state` | Dict that auth hooks may write to; `state["user"]` becomes the audit actor. |
| `raw` | The native request, for host hooks. |

`StudioResponse` carries `status`, `headers` and `body` (bytes). Send the headers verbatim — they include the CSP, `nosniff` and `no-store` headers.

Handle the bare `prefix` as well as `prefix/`: the UI lives at `prefix/` and the aiohttp adapter redirects the bare form so relative asset URLs resolve.

## 3. Register it so `studio.mount()` works

In-process:

```python
from tortoise_orm_studio.adapters import registry
registry.register("myframework", installer)   # (app, studio, prefix="/studio", **kwargs) -> None
```

For a third-party package, expose an entry point in the group `tortoise_orm_studio.adapters` in your `pyproject.toml`. Lookup order is registered custom adapters, then built-ins, then entry points; otherwise `LookupError`.

`examples/custom_adapter.py` re-implements the aiohttp adapter from scratch with `BaseAdapter` — read it line by line as a template.

## Built-in adapters at a glance

| Framework | How it solves routing |
|---|---|
| FastAPI / Starlette | `app.mount(prefix, studio.asgi())` |
| Litestar | `asgi(prefix, is_mount=True)` plus trailing-slash fix |
| aiohttp | Catch-all route plus bare-prefix redirect |
| Sanic | Two routes (`prefix/`, `prefix/<tail:path>`); consume the `tail` kwarg |
| Quart | Two URL rules (`prefix/`, `prefix/<path:tail>`) |
| Django | No `mount()` — use `urls(studio, prefix="studio")`; Django 4.1+ on ASGI |

## Limits to state honestly

- Studio is **async-only**. Pure WSGI frameworks (classic Flask, classic Django under WSGI, Bottle) cannot host it directly. Run Studio as a separate ASGI process and reverse-proxy it, or run the host app under an ASGI server. This is a consequence of the async handler, not a separately tested claim.
- Behind a reverse proxy without `auth`, requests carrying `x-forwarded-for` or `forwarded` are refused with 403 `forbidden`. Use `auth=` (or `allow_remote=True` with the warning that it disables that rule).
- Plugins and adapters are different extension points. Plugins add API routes and UI actions; adapters add framework support. See [Plugins](plugins.md).

## Adapter checklist

- Bare `prefix` and `prefix/` both serve the UI.
- Static assets load (`app.js` etc.) with the CSP header intact.
- `GET /api/health` works; a write without `x-requested-with: studio` returns 403 `csrf`.
- `client` is the real IP; localhost-only mode behaves correctly.
- All four methods are routed; bodies and multi-valued query params pass through.
- Response headers and binary bodies are unmodified (a CSV export downloads correctly).

See `tests/test_aiohttp.py`, `tests/test_asgi.py`, `tests/test_django.py` and `tests/test_base.py` for working templates.
