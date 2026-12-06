---
title: Authentication
description: Built-in auth hooks and how to write your own; the actor used by the audit log.
---

# Authentication

`Studio(auth=fn)` accepts any callable `(StudioRequest) -> bool | awaitable[bool]`. When a hook returns false the response is 401 `unauthorized` with a `WWW-Authenticate` header.

## Built-in hooks

```python
from tortoise_orm_studio import Studio, basic_auth, bearer_token

Studio(read_only=False, auth=basic_auth("admin", "change-me"))
Studio(read_only=False, auth=bearer_token("secret-token"))
```

`basic_auth` compares the decoded user and password with `hmac.compare_digest`; `bearer_token` compares the bearer value the same way.

## Localhost default

Without `auth`, Studio refuses any request whose `client` is not `127.0.0.1`, `::1` or `localhost`, or that carries `x-forwarded-for` or `forwarded` headers (403 `forbidden`). `allow_remote=True` disables this rule; use it only on a trusted network, and prefer `auth=` in production.

## Custom hooks and the audit actor

An auth hook may write to `req.state`. The audit actor is read from `req.state["user"]`, so set it there if you want actor names in the log:

```python
async def my_auth(req):
    user = await lookup(req.headers.get("authorization"))
    if not user:
        return False
    req.state["user"] = user.email
    return True
```

The built-in hooks do not set `state["user"]`, so with them the actor is `None`. Both hooks run before routing, so they also protect plugin routes. See [Audit log](audit-log.md) and the [Production checklist](production.md).
