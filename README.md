# tortoise-orm-studio

<div align="center">
  <a href="https://aldanedev-create.github.io/tortoise-orm-studio/#/">
    <img src="https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/assets/favicon.svg" alt=" tortoise-orm-studio logo" width="200">
  </a>
  </div>

A browser-based data viewer and editor for [Tortoise ORM](https://tortoise.github.io/) (think Prisma Studio). Unofficial; not affiliated with Tortoise ORM or Prisma.
⬇️⬇️
[Doc Website](https://aldanedev-create.github.io/tortoise-orm-studio/#/)

[![PyPI](https://img.shields.io/pypi/v/tortoise-orm-studio.svg)](https://pypi.org/project/tortoise-orm-studio/)
[![Python](https://img.shields.io/pypi/pyversions/tortoise-orm-studio.svg)](https://pypi.org/project/tortoise-orm-studio/)
[![CI](https://github.com/aldanedev-create/tortoise-orm-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/aldanedev-create/tortoise-orm-studio/actions/workflows/ci.yml)
[![Docs](https://github.com/aldanedev-create/tortoise-orm-studio/actions/workflows/docs.yml/badge.svg)](https://aldanedev-create.github.io/tortoise-orm-studio/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/LICENSE)

![tortoise-orm-studio demo: search, detail drawer, switching models, ER diagram, query playground and dark mode](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/demo.gif)

## Install from PyPI

```bash
pip install tortoise-orm-studio
```

Add an extra for your framework, or `cli` for the standalone server:

```bash
pip install "tortoise-orm-studio[cli]"        # standalone server (uvicorn)
pip install "tortoise-orm-studio[fastapi]"    # or: starlette, litestar, aiohttp, sanic, quart, django
```

Requires Python 3.9+ and Tortoise ORM 0.21 to 1.x.

### Run it against your own models

With the `cli` extra installed, point Studio at your `TORTOISE_ORM` config dict:

```bash
tortoise-orm-studio --config settings.TORTOISE_ORM
# http://127.0.0.1:5555  (read-only by default)
```

Add `--write` to enable create, edit and delete. Binding to a non-local host requires `--password`. See the [CLI reference](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/reference/cli.md).

## Clone and try the demo

Want to see it with sample data first? Clone the repo and run the dev server:

```bash
git clone https://github.com/aldanedev-create/tortoise-orm-studio.git
cd tortoise-orm-studio
pip install -e ".[fastapi,cli]" aiosqlite
python examples/dev_server.py --fresh
# http://127.0.0.1:8000/studio/   login: admin / change-me
```

The dev server uses the sample models from `tests/models.py`. See the [quickstart](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/getting-started/quickstart.md) for the full walkthrough.

## Mount in your app

```python
from fastapi import FastAPI
from tortoise_orm_studio import Studio, basic_auth

app = FastAPI()
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")
```

> **Local development only.** The `basic_auth("admin", "change-me")` credentials above are a placeholder for a local demo — **never deploy this as-is**. Use real credentials (or your own auth hook), start with `read_only=True`, terminate HTTPS at a proxy, and set a unique `cursor_secret`. To reach a localhost-only Studio remotely, use an SSH tunnel rather than exposing the port. See the [Production checklist](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/production.md).

| Framework | Call |
|---|---|
| FastAPI / Starlette | `studio.mount(app, "fastapi"/"starlette", prefix="/studio")` |
| Litestar | `studio.mount(app, "litestar", prefix="/studio")` |
| aiohttp | `studio.mount(app, "aiohttp", prefix="/studio")` |
| Sanic | `studio.mount(app, "sanic", prefix="/studio")` |
| Quart | `studio.mount(app, "quart", prefix="/studio")` |
| Django | `urlpatterns = [*urls(studio, prefix="studio")]` — `mount()` raises `NotImplementedError`; Django 4.1+ on ASGI |
| Standalone ASGI | `app = studio.asgi(tortoise_config=TORTOISE_ORM)` |

See [Framework mounting](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/frameworks.md) and [Wrapping Studio for other frameworks](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/other-frameworks.md).

## Safe defaults

Read-only, localhost-only, CSRF header on writes, whitelisted filters, CSV-injection guard. No telemetry, no bundled AI model or key, no external fonts or trackers. **Never expose Studio without auth.**

Behind a reverse proxy, requests carrying `x-forwarded-for` or `forwarded` are refused with **403 `forbidden`** unless `auth=` is set — configure auth rather than treating this as a bug. See the [Security model](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/reference/security.md).

## Screenshots

| List | Detail drawer | ER diagram |
|---|---|---|
| ![List](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/screenshots/list-light.png) | ![Drawer](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/screenshots/drawer-light.png) | ![ER](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/screenshots/er-light.png) |

| Playground | Audit log | Command palette |
|---|---|---|
| ![Playground](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/screenshots/playground-light.png) | ![Audit](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/screenshots/audit-light.png) | ![Palette](https://raw.githubusercontent.com/aldanedev-create/tortoise-orm-studio/main/docs/assets/screenshots/palette-light.png) |

## Features

- **Browse & filter** — search, whitelisted filters, sort, columns, saved views, tabs with split, pinned models, shareable URL-hash state. [Using the UI](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/using-the-ui.md) · [Filtering](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/filtering-and-search.md)
- **Edit** — inline edit with undo, detail drawer, staged changes committed in one atomic transaction, Copy-as menu, JSON tree. [Editing data](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/editing-data.md)
- **Inspect** — query playground with Python/SQL preview, in-app ER diagram, Aerich migrations, audit log. [Playground](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/using-the-ui.md) · [Audit log](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/audit-log.md)
- **Extend** — host plugins with namespaced routes and UI actions; optional AI filter hook. [Plugins](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/plugins.md) · [AI filter hook](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/ai-filter.md)
- **Operate** — authentication, permissions, row scope, localization (English/Chinese), WCAG A/AA accessibility, responsive layout, production checklist. [Authentication](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/authentication.md) · [Production checklist](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/production.md)
- **HTTP API** — every route under `/api/v1/`, with curl examples. [HTTP API](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/reference/http-api.md)

## Using with AI agents

A copy-to-clipboard setup block that tells an agent how to install, mount, secure (read-only first, auth, unique `cursor_secret`) and verify Studio is in the [AI agents guide](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/guides/ai-agents.md). The docs site also offers "Copy page as Markdown" and `llms.txt` / `llms-full.txt` for AI tools. **Never expose Studio without auth.**

## Links

- [Documentation](https://aldanedev-create.github.io/tortoise-orm-studio/) — also browsable as plain Markdown in [`docs/`](https://github.com/aldanedev-create/tortoise-orm-studio/tree/main/docs)
-[doc-site](https://aldanedev-create.github.io/tortoise-orm-studio/#/) doc website for tortoise-orm-studio
- [Changelog](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/CHANGELOG.md) · [Security model](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/reference/security.md) · [Stability policy](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/reference/stability.md)
- [Contributing](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/project/contributing.md) · [Troubleshooting](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/project/troubleshooting.md) · [FAQ](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/project/faq.md)

Public API is frozen as of 1.0.0; see [Stability policy](https://github.com/aldanedev-create/tortoise-orm-studio/blob/main/docs/reference/stability.md).
