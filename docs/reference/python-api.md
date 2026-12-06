---
title: Python API
description: Public exports and exact hook signatures — the frozen 1.0.0 surface.
---

# Python API

The public surface of `tortoise_orm_studio` is frozen in 1.0.0 and pinned by `tests/test_api_freeze.py`. These are the only names you should import:

```python
from tortoise_orm_studio import (
    Studio, StudioRequest, StudioResponse, StudioError,
    StudioPlugin, PluginRoute, PluginAction,
    basic_auth, bearer_token,
)
```

## Studio

```python
Studio(
    read_only=True, auth=None, allow_remote=False,
    allow_models=None, deny_models=None, audit=None,
    permissions=None, scope=None, rate_limiter=None,
    cursor_secret="tortoise-orm-studio",
    ai_filter=None, ai_timeout=10.0, ai_max_prompt=2000,
    plugins=None, locale="en", **limits,
)
```

Public methods: `register(model, **options)`, `async handle(req)`, `asgi(tortoise_config=None)` and `mount(app, framework, **kwargs)`. See [Configuration](configuration.md).

## Request and response

```python
StudioRequest(method, path, query={}, headers={}, body=b"", client=None, state={}, raw=None)
#   q(key, default=None), json()
StudioResponse(status=200, headers={}, body=b"")
StudioError(status, code, message, headers=None, detail=None)
```

See [Wrapping Studio for other frameworks](../guides/other-frameworks.md) for the exact adapter contract.

## Hook signatures

| Hook | Signature |
|---|---|
| Auth | `(StudioRequest) -> bool | awaitable[bool]` |
| Audit | `(dict) -> awaitable[None]` |
| Permissions | `(model_key: str, field_or_None: str|None, action: str) -> bool` |
| Scope | `(model: type, action: str) -> Q | None` |
| Rate limiter | `.check(key: str) -> None`, raising `StudioError(429, ...)` |
| AI filter | `async (prompt: str, task: str) -> str` |

## Plugin dataclasses

```python
PluginRoute(method, path, handler, summary="")
PluginAction(id, label, path, description="")
class MyPlugin(StudioPlugin):  # configure, routes, ui_actions, schema
```

See [Plugins](../guides/plugins.md).

## Stability

Changing any of the above is a breaking change requiring a major version bump. Additive response keys are allowed within 1.x. See [Stability policy](stability.md).
