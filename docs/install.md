# Install & mount

## Install

```bash
pip install tortoise-orm-studio
# For the standalone server:
pip install "tortoise-orm-studio[cli]"
```

Python 3.9+ and Tortoise ORM 0.21+ (including the 1.x line) are supported.
Framework integrations are optional extras: `fastapi`, `starlette`, `litestar`,
`aiohttp`, `sanic`, `quart` and `django`.

## Mount in your app

`Studio` is framework-agnostic. Construct it once, then mount it with the
installer for your framework. Every example below serves the UI at
`/studio` and the API under `/studio/api/...`.

### FastAPI

```python
from fastapi import FastAPI
from tortoise_orm_studio import Studio, basic_auth

app = FastAPI()
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")
```

### Starlette / Litestar / aiohttp / Sanic / Quart / Django

```python
studio.mount(app, "starlette", prefix="/studio")
studio.mount(app, "litestar", prefix="/studio")
studio.mount(app, "aiohttp", prefix="/studio")
studio.mount(app, "sanic", prefix="/studio")
studio.mount(app, "quart", prefix="/studio")
studio.mount(app, "django", prefix="/studio")
```

The framework-specific packages are imported lazily, so only the one you use
must be installed. See `adapters/registry.py` for the installer registry; you
can register your own adapter with `adapters.registry.register()`.

### Standalone ASGI app

```python
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
app = studio.asgi(tortoise_config=settings.TORTOISE_ORM)
```

Then run it with any ASGI server, for example
`uvicorn myapp:app --host 127.0.0.1 --port 5555`.

### Command line

```bash
tortoise-orm-studio --config settings.TORTOISE_ORM --write --password change-me
```

`--config` is a dotted path to your `TORTOISE_ORM` dict (`pkg.settings:KEY`
also works). Without `--write` Studio is read-only; binding to a host other
than `127.0.0.1` / `::1` / `localhost` requires `--password`.

## Initialize Tortoise ORM

Studio does not initialize Tortoise for you when mounted into an existing app —
your application's normal startup must call `tortoise.init(...)`. The
standalone `asgi()` and CLI paths initialize it from the supplied config.
The migrations panel additionally needs [Aerich](https://github.com/tortoise/aerich)
installed and configured; without it the UI shows a hint.

## Verify the install

Open `/studio` in a browser. `GET /studio/api/health` returns a small JSON
status document, and `GET /studio/api/schema` lists the models Studio can see
after permissions and the model allow/deny lists are applied.
