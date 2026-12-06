---
title: Framework mounting
description: Mount Studio in FastAPI, Starlette, Litestar, aiohttp, Sanic, Quart, Django or as a standalone ASGI app.
---

# Framework mounting

Every example mounts Studio at `/studio`, so the UI is at `/studio/` and the API at `/studio/api/...`. Studio does not initialize Tortoise when mounted into an existing app — your app's startup must call `tortoise.init(...)`.

## FastAPI and Starlette

```python
from fastapi import FastAPI
from tortoise_orm_studio import Studio, basic_auth

app = FastAPI()
Studio(read_only=False, auth=basic_auth("admin", "change-me")).mount(app, "fastapi", prefix="/studio")
```

Replace `"fastapi"` with `"starlette"` for a Starlette app. Both installers call `app.mount(prefix, studio.asgi())`.

## Litestar

```python
Studio(read_only=False, auth=auth).mount(app, "litestar", prefix="/studio")
```

The installer mounts `studio.asgi()` with `is_mount=True` and strips the trailing slash Litestar appends to nested paths, because Studio's routes are exact.

## aiohttp

```python
Studio(read_only=False, auth=auth).mount(app, "aiohttp", prefix="/studio")
```

The aiohttp adapter registers a catch-all route and redirects the bare `/studio` to `/studio/` so relative asset URLs resolve.

## Sanic

```python
Studio(read_only=False, auth=auth).mount(app, "sanic", prefix="/studio")
```

Two routes are registered (`prefix/` and `prefix/<tail:path>`). Route parameters arrive as kwargs; the adapter consumes `tail` before calling the handler.

## Quart

```python
Studio(read_only=False, auth=auth).mount(app, "quart", prefix="/studio")
```

Two URL rules are registered (`prefix/` and `prefix/<path:tail>`). Quart can also mount `studio.asgi()` directly.

## Django

`studio.mount(app, "django", ...)` **raises `NotImplementedError` by design**. Django has no `app.mount()`. Use the URL helper instead:

```python
# urls.py
from tortoise_orm_studio import Studio
from tortoise_orm_studio.adapters.django_adapter import urls

studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
urlpatterns = [*urls(studio, prefix="studio")]
```

Requires Django 4.1+ running under ASGI (daphne, uvicorn or the async development server). WSGI is not supported because the Studio core is async.

## Standalone ASGI

```python
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
app = studio.asgi(tortoise_config=settings.TORTOISE_ORM)
```

With `tortoise_config=...`, `studio.asgi()` initializes Tortoise on lifespan startup and closes connections on shutdown. With no argument, it assumes the host app already initialized Tortoise. See [Wrapping Studio for other frameworks](other-frameworks.md) for the general case and [CLI](../reference/cli.md) for the no-code option.
