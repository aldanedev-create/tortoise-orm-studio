# Plugins

Plugins are host-supplied Python objects that add API routes, metadata and
declarative UI buttons to Studio. They are installed at construction time and
are trusted code — installing a plugin means trusting it with the host process.

## A complete plugin

```python
from tortoise_orm_studio import Studio, StudioPlugin, PluginRoute, PluginAction

async def ping(req):
    return {"ok": True, "echo": req.query.get("q", "")}

class HealthPlugin(StudioPlugin):
    name = "healthcheck"
    version = "1.0"

    def routes(self):
        return [
            PluginRoute("GET", "/ping", ping, summary="Ping the plugin"),
        ]

    def ui_actions(self):
        return [
            PluginAction("ping", "Ping", "/ping", "Check the plugin"),
        ]

    def schema(self):
        return {"maintainer": "platform-team"}

studio = Studio(plugins=[HealthPlugin()])
```

The namespaced route is available at `/api/plugins/healthcheck/ping` (and the
`/api/v1` alias). The UI renders a **Plugins** panel with a `Ping` button;
clicking it performs a plain GET and shows the response as read-only text.

## The `StudioPlugin` hooks

Every hook is optional:

| Hook | Called | Purpose |
|---|---|---|
| `configure(studio)` | Once, during `Studio(...)` construction | Capture the facade, register per-model config, etc. |
| `routes()` | At construction | Iterable of `PluginRoute`. |
| `ui_actions()` | At construction | Iterable of `PluginAction` buttons. |
| `schema()` | At construction and each `/api/schema` | JSON-safe metadata dict. |

`PluginRoute(method, path, handler, summary="")` supports `GET`, `POST`,
`PATCH` and `DELETE`. `path` is an absolute suffix that may contain named
regex groups, e.g. `/item/(?P<id>[0-9]+)`; the captured strings are passed to
the handler as keyword arguments. Handlers may be sync or async and may return
a dict/list (JSON), a `str` (plain text), a `StudioResponse`, or `None` (204).

The path is validated at construction: it must start with `/`, contain no `..`,
whitespace, `|`, `^`, `$` or `\`, and have balanced regex groups. The compiled
pattern is wrapped in a non-capturing group under the plugin prefix and
anchored with `\Z`, so a route can never match a path outside
`/api/plugins/<name>/...` — not even via a crafted fragment.

`PluginAction(id, label, path, description="")` must have a URL-safe `id` and
an absolute `path`. It refers to a route declared by the same plugin.

## Validation and safety

* Names must match `^[a-z0-9][a-z0-9_-]{0,39}$`, be unique, and cannot collide
  with built-in routes; route paths are anchored under
  `/api/plugins/<name>/...`.
* Plugin routes are dispatched **inside** the normal handler, after the shared
  guard: authentication, localhost rules, CSRF and rate limiting all apply.
* `/api/schema → plugins.<name>` contains only JSON-safe descriptions —
  route summaries, action labels and your `schema()` dict. Handler callables
  are never serialized.
* `read_only` does **not** police plugin handlers: a plugin that declares a
  `POST` route can write. The host controls this by choosing which plugins to
  install.

## Framework adapters vs Studio plugins

These are two different extension points. `adapters.registry.register()` and
the framework entry points add support for mounting Studio in a new web
framework. `StudioPlugin` adds features to the Studio UI and API regardless of
framework. The two do not overlap.
