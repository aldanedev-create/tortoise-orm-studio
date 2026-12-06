---
title: Installation
description: Install extras, mount in your framework, initialize Tortoise and verify the install.
---

# Installation

## Install from PyPI

```bash
pip install tortoise-orm-studio
pip install "tortoise-orm-studio[cli]"          # standalone server
pip install "tortoise-orm-studio[fastapi]"      # a framework extra
```

The package is on [PyPI](https://pypi.org/project/tortoise-orm-studio/). Python **3.9+** and Tortoise ORM **0.21–1.x** are supported. Optional extras: `fastapi`, `starlette`, `litestar`, `aiohttp`, `sanic`, `quart`, `django`, `cli` and `dev`.

## Install from source

To run the sample dev server or contribute, clone the repository and install it in editable mode:

```bash
git clone https://github.com/aldanedev-create/tortoise-orm-studio.git
cd tortoise-orm-studio
pip install -e ".[fastapi,cli]"
```

## Mount in your app

```python
from fastapi import FastAPI
from tortoise_orm_studio import Studio, basic_auth

app = FastAPI()
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")
```

`mount()` supports `"fastapi"`, `"starlette"`, `"litestar"`, `"aiohttp"`, `"sanic"` and `"quart"`. **Django is the exception:** `studio.mount(app, "django", ...)` raises `NotImplementedError`. For Django use:

```python
# urls.py
from tortoise_orm_studio.adapters.django_adapter import urls
urlpatterns = [*urls(studio, prefix="studio")]
```

Django 4.1+ under ASGI is required. See [Framework mounting](../guides/frameworks.md) for every framework.

## Initialize Tortoise

When mounted into an existing app, your application's normal startup must call `tortoise.init(...)` — Studio does not do it for you. The standalone `asgi(tortoise_config=...)` and CLI paths initialize Tortoise on lifespan startup. The migrations panel additionally needs Aerich installed; without it the UI shows a hint.

## Standalone CLI

```bash
tortoise-orm-studio --config settings.TORTOISE_ORM --write --password change-me
```

`--config` is a dotted path to your `TORTOISE_ORM` dict. Without `--write`, Studio is read-only; binding to a non-local host requires `--password`. The CLI serves the UI at `/`, not `/studio` — see [CLI flags](../reference/cli.md).

## Verify

```bash
curl -u admin:change-me http://127.0.0.1:8000/studio/api/health
# {"ok": true, "read_only": false}
```

`GET /api/v1/schema` lists the models Studio can see after the allow/deny lists and permissions are applied. If you see a 403 `forbidden`, check the localhost rule and proxy headers; see [Troubleshooting](../project/troubleshooting.md).
