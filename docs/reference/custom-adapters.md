---
title: Writing a custom adapter
description: The BaseAdapter contract, request/response translation and registration.
---

# Writing a custom adapter

An adapter connects a web framework to `Studio.handle()`. Subclass `BaseAdapter` and implement three methods; `__call__` is the route handler.

```python
from tortoise_orm_studio.adapters.base import BaseAdapter
from tortoise_orm_studio.core.http import StudioRequest, StudioResponse

class MyAdapter(BaseAdapter):
    async def to_request(self, native) -> StudioRequest:
        return StudioRequest(
            method=native.method,
            path="/" + native.path_params.get("tail", ""),
            query=dict(native.query_params_multi),
            headers={k.lower(): v for k, v in native.headers.items()},
            body=await native.body(),
            client=native.client.host,          # real socket address, not a header
            raw=native,
        )

    def to_response(self, res: StudioResponse) -> Any:
        return MyResponse(res.body, status=res.status, headers=res.headers)

    def install(self, app) -> None:
        app.route(self.prefix + "/", self, methods=BaseAdapter.methods)
        app.route(self.prefix + "/{tail:path}", self, methods=BaseAdapter.methods)
```

## Rules

- `path` is relative to the mount prefix and starts with `/`.
- `headers` keys are lower-cased and passed through unmodified. Auth and CSRF read `x-requested-with`, `origin`, `host`, `authorization`, `x-forwarded-for` and `forwarded`.
- `client` must be the real socket address; without `auth` Studio is localhost-only. Never take it from a client-controlled header.
- `state` is a dict that auth hooks may write; `state["user"]` becomes the audit actor.
- Send `StudioResponse.headers` verbatim — they include the CSP, `nosniff` and `no-store` headers. Bodies are bytes (binary CSV exports must survive unchanged).
- Serve both bare `prefix` (redirect to `prefix/`) and `prefix/`.

## Registering

```python
from tortoise_orm_studio.adapters import registry
registry.register("myframework", lambda app, studio, prefix="/studio", **kw: MyAdapter(studio, prefix).install(app))
```

For a distributable package, expose an entry point in group `tortoise_orm_studio.adapters`. Lookup order: registered custom adapters, built-ins, entry points. See [Wrapping Studio for other frameworks](../guides/other-frameworks.md) for the full discussion and a template walkthrough.
