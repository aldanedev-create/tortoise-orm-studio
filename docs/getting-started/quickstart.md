---
title: Quickstart
description: Run the bundled dev server and open Studio in under a minute.
---

# Quickstart

The fastest way to see Studio is the bundled development server. It uses the sample models from `tests/models.py` and seeds a SQLite database.

## 1. Install

For your own project, install from PyPI:

```bash
pip install "tortoise-orm-studio[fastapi,cli]"
```

The sample dev server and its models live in the repository, so to try the demo, clone it and install in editable mode:

```bash
git clone https://github.com/aldanedev-create/tortoise-orm-studio.git
cd tortoise-orm-studio
pip install -e ".[fastapi,cli]"
```

## 2. Run the dev server

```bash
python examples/dev_server.py --fresh
```

Open **http://127.0.0.1:8000/studio/** and sign in with `admin` / `change-me`. The `--fresh` flag recreates the SQLite file. Add `--read-only` to start in read-only mode.

![Studio list view](../assets/screenshots/list-light.png)

## 3. Mount it in your own app

```python
from fastapi import FastAPI
from tortoise_orm_studio import Studio, basic_auth

app = FastAPI()
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")
```

Studio does not initialize Tortoise when mounted into an existing app — your application's normal startup must call `tortoise.init(...)`. See [Framework mounting](../guides/frameworks.md) for other frameworks and [Core concepts](concepts.md) for the ASGI case.

## 4. Verify

```bash
curl -u admin:change-me http://127.0.0.1:8000/studio/api/health
# {"ok": true, "read_only": false}
```

If you get a 401, check the auth hook. If you get a 403 `csrf` on a write, add the `x-requested-with: studio` header. See [Troubleshooting](../project/troubleshooting.md).
