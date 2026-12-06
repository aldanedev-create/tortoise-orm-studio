---
title: Using with AI agents
description: A copy-to-clipboard setup block that tells an agent how to install, mount, secure and verify Studio.
---

# Using with AI agents

Studio is designed to be installed and mounted by an AI coding agent. Give the agent the block below. It follows the safe defaults and never exposes Studio without authentication.

## Setup block (copy this)

```text
Install tortoise-orm-studio into this app and mount it at /studio.

1. Install: pip install "tortoise-orm-studio[fastapi]" (use the extra for this app's framework).
2. Mount in the existing app:
     from tortoise_orm_studio import Studio, basic_auth
     studio = Studio(read_only=True, auth=basic_auth("admin", "<a-secret-password>"))
     studio.mount(app, "<framework>", prefix="/studio")
3. Secure it:
   - Start read_only=True. Only pass read_only=False if the user asks for editing.
   - Always set auth. Never expose Studio without auth (localhost-only is a
     convenience, not a production control).
   - Set a unique cursor_secret (not the default "tortoise-orm-studio").
   - Do not set allow_remote=True unless the user explicitly asks for it.
4. Verify:
   - GET /studio/api/health returns {"ok": true, "read_only": true}.
   - GET /studio/api/schema lists the models.
   - A write without the x-requested-with: studio header returns 403 csrf.
5. If Tortoise is initialized by this app already, do not initialize it again.
   For a standalone ASGI app use studio.asgi(tortoise_config=TORTOISE_ORM).
```

## Safe-defaults rules

- Read-only by default; no writes until explicitly enabled.
- Localhost-only without auth; reverse proxies that add `x-forwarded-for` or `forwarded` are refused.
- CSRF header required on writes; strict CSP (`script-src 'self'`, `style-src 'self'`).
- Filter whitelist and CSV-injection guard are always on.
- No telemetry, no bundled AI model or key, no external fonts or trackers.

**Never expose Studio without auth.** See the [Production checklist](production.md).
