---
title: tortoise-orm-studio
description: A browser-based data viewer and editor for Tortoise ORM. Unofficial, not affiliated with Tortoise ORM or Prisma.
---

# tortoise-orm-studio

A browser-based data viewer and editor for [Tortoise ORM](https://tortoise.github.io/), like Prisma Studio. Unofficial; not affiliated with Tortoise ORM or Prisma.

It is a single CSP-safe HTML page served by your own application. It never phones home, ships no AI model or key, and stores only UI preferences in the browser. Every database operation goes through a framework-agnostic handler shared by all adapters.

## Install from PyPI

```bash
pip install tortoise-orm-studio
pip install "tortoise-orm-studio[cli]"        # standalone server
pip install "tortoise-orm-studio[fastapi]"    # or: starlette, litestar, aiohttp, sanic, quart, django
```

The package is published on [PyPI](https://pypi.org/project/tortoise-orm-studio/). Want the sample data and dev server? Clone the repository: `git clone https://github.com/aldanedev-create/tortoise-orm-studio.git`. See [Installation](getting-started/installation.md).

Then mount it in your app:

```python
from tortoise_orm_studio import Studio, basic_auth

studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")
```

**Safe defaults:** read-only, localhost-only, CSRF header on writes, whitelisted filters, CSV-injection guard.

![tortoise-orm-studio demo: search, detail drawer, switching models, ER diagram, query playground and dark mode](assets/demo.gif)

## Start here

- [Introduction](getting-started/introduction.md) — what Studio is and is not.
- [Quickstart](getting-started/quickstart.md) — a running server in 60 seconds.
- [Installation](getting-started/installation.md) — install extras and mount in your framework.
- [Core concepts](getting-started/concepts.md) — Studio, handler, adapters, model keys, connections.

## Explore

- [Using the UI](guides/using-the-ui.md) — list, filters, drawer, staged changes, playground, ER diagram, audit and more.
- [HTTP API](reference/http-api.md) — every route with curl examples.
- [Configuration](reference/configuration.md) — every `Studio(...)` argument.
- [Security model](reference/security.md) — the threat model and safe defaults.
- [Using with AI agents](guides/ai-agents.md) — a setup block you can hand to an agent.

See the sidebar or [search](#/) to find a specific topic. The full text is also available as [llms-full.txt](llms-full.txt) for AI tools.
