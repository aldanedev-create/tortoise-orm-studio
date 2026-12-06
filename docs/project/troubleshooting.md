---
title: Troubleshooting
description: CSP extension noise, 401/403/csrf, Tortoise not initialized, audit unavailable and no Aerich.
---

# Troubleshooting

## CSP violations in the browser console

Messages naming `contentscript.js`, `content.js`, `inject.js` or a `chrome-extension://` URL mean a browser extension tried to inject an inline handler into the strict-CSP page. The CSP is correctly refusing it. Verify in an incognito window with extensions disabled.

## 401 unauthorized

The auth hook returned false. Check credentials for `basic_auth`, or the bearer token. If you use a custom hook, make sure it returns `True` for legitimate requests.

## 403 forbidden

Without `auth`, Studio is localhost-only. The request came from a non-loopback `client`, or carried `x-forwarded-for` / `forwarded`. Behind a reverse proxy, either configure `auth=` or (with care) `allow_remote=True`. Adapters must pass the real socket address as `client` — see [Wrapping Studio for other frameworks](../guides/other-frameworks.md).

## 403 csrf on writes

Writes require the `x-requested-with: studio` header, and `origin` must match `host`. The UI sends both automatically; include them in curl or custom clients.

## 403 read_only

`Studio()` defaults to read-only. Pass `read_only=False` to enable writes.

## Tortoise not initialized

`studio.mount(app, ...)` does not initialize Tortoise. Your app startup must call `tortoise.init(...)`. For a standalone app use `studio.asgi(tortoise_config=...)`. See [Framework mounting](../guides/frameworks.md).

## Audit log shows `available: false`

The `StudioAudit` model is not registered or its table does not exist. Add `tortoise_orm_studio.core.audit` to your app's `models` list and create the schema. Wiring the hook is a separate step from registering the model.

## No Aerich migrations shown

Aerich is optional. Install it and point `Studio(migrations_dir=...)` at your migrations directory if auto-detection fails. The UI shows a hint when Aerich is unavailable.

## 400 bad_cursor

Pagination cursors are HMAC-signed with `cursor_secret`. A tampered or stale cursor (for example, after changing the secret) is rejected. Reload the list to get a fresh cursor.
