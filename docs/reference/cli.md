---
title: CLI flags
description: The tortoise-orm-studio command-line interface and its flags.
---

# CLI flags

Install with `pip install "tortoise-orm-studio[cli]"`, then:

```bash
tortoise-orm-studio --config settings.TORTOISE_ORM [--write] [--password ...]
```

`--config` is a dotted path to your `TORTOISE_ORM` dict (`pkg.settings:KEY` also works).

| Flag | Default | Meaning |
|---|---|---|
| `--config` | required | Dotted path to the Tortoise config dict. |
| `--host` | `127.0.0.1` | Bind address. A non-local host requires `--password`. |
| `--port` | `5555` | Bind port. |
| `--write` | off | Enable create/edit/delete; default is read-only. |
| `--password` | none | HTTP Basic password (user `studio`); required for non-local hosts. |

The CLI serves the UI at **`/`**, not `/studio`. It uses `studio.asgi(tortoise_config=load_config(...))`, so Tortoise is initialized and closed on lifespan events. For an embedded UI under a prefix, use `studio.mount()` instead — see [Framework mounting](../guides/frameworks.md).
