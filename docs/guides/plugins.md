---
title: Plugins
description: Host-supplied Studio plugins with namespaced routes, metadata and declarative UI actions.
---

# Plugins

Plugins are host-supplied Python objects that add API routes, schema metadata and declarative buttons to Studio. They are trusted code — installing a plugin means trusting it with the host process.

## A complete plugin

```python
from tortoise_orm_studio import Studio, StudioPlugin, PluginRoute, PluginAction

async def ping(req):
    return {"ok": True, "echo": req.query.get("q", [""])[0]}

class HealthPlugin(StudioPlugin):
    name = "healthcheck"
    version = "1.0"

    def routes(self):
        return [PluginRoute("GET", "/ping", ping, summary="Ping the plugin")]

    def ui_actions(self):
        return [PluginAction("ping", "Ping", "/ping", "Check the plugin")]

    def schema(self):
        return {"maintainer": "platform-team"}

studio = Studio(plugins=[HealthPlugin()])
```

The route is available at `/api/v1/plugins/healthcheck/ping` (also under `/api/plugins/...`). The UI renders a **Plugins** panel with a `Ping` button that performs a plain GET and shows the response as read-only text.

## Hooks

Every hook is optional:

| Hook | Called | Purpose |
|---|---|---|
| `configure(studio)` | Once, during `Studio(...)` construction | Capture the facade, register model config, etc. |
| `routes()` | At construction | Iterable of `PluginRoute`. |
| `ui_actions()` | At construction | Iterable of `PluginAction` buttons. |
| `schema()` | At construction and each `/api/schema` | JSON-safe metadata dict. |

`PluginRoute(method, path, handler, summary="")` supports `GET`, `POST`, `PATCH` and `DELETE`. `path` is an absolute suffix that may contain named regex groups such as `/item/(?P<id>[0-9]+)`; captured strings are passed as keyword arguments. Handlers may be sync or async and return a dict/list (JSON), a `str` (plain text), a `StudioResponse`, or `None` (204).

Paths are validated at construction: they must start with `/`, contain no `..`, whitespace, `|`, `^`, `$` or backslash, and have balanced regex groups. The compiled pattern is wrapped under the plugin prefix and anchored with `\Z`, so a route can never match outside `/api/plugins/<name>/...`.

## Safety

- Names match `^[a-z0-9][a-z0-9_-]{0,39}$`, are unique, and cannot collide with built-in routes.
- Plugin routes dispatch inside the normal handler, after the shared auth/localhost/CSRF/rate-limit guard.
- `/api/schema → plugins.<name>` contains only JSON-safe descriptions; handlers are never serialized.
- `read_only` does **not** police plugin handlers — a plugin that declares a `POST` route can write. Only install plugins you trust.

Plugins and adapters are different extension points; adapters add framework support. See [Wrapping Studio for other frameworks](other-frameworks.md).
