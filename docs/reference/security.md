---
title: Security model
description: Threat model, safe defaults, auth, CSRF, CSP, plugins and the AI hook.
---

# Security model

Studio is a database administration tool. Its defaults assume it is exposed only to a trusted developer on localhost; relaxing them is an explicit choice.

## Safe defaults

- **Read-only** by default — every write route returns 403 until `read_only=False`.
- **Localhost-only** without authentication — remote requests, and requests carrying `x-forwarded-for` or `forwarded`, are refused.
- **CSRF header required** on writes (`x-requested-with: studio`), plus an origin check.
- **Strict CSP** — `script-src 'self'` and `style-src 'self'`; no inline scripts or styles in the app.
- **Whitelisted filters** — only known fields and operators reach the ORM.
- **CSV-injection guard** — cells starting with `=`, `+`, `-` or `@` are prefixed with `'`.
- **Exact-path static manifest** — no path arithmetic on user input.
- **Export and batch caps** — `max_export_rows`, `max_bulk` and `max_batch`.

Browser extensions that inject inline scripts produce CSP violation messages naming `contentscript.js` / `content.js` / a `chrome-extension://` URL. That is the CSP refusing third-party code, not a bug. Verify in an incognito window with extensions disabled.

## Auth, permissions and scope

`auth` is a host hook; `basic_auth` and `bearer_token` are provided. `permissions` controls model/field visibility and per-model rights, and `scope` applies a per-request row filter. Both hooks run on every request, including plugin routes. Set a unique `cursor_secret` in production so signed cursors cannot be forged.

## Remote access and rate limiting

- **SSH tunnel (preferred).** Keep Studio on `127.0.0.1` and forward a port: `ssh -L 8000:127.0.0.1:8000 user@server`, then open `http://127.0.0.1:8000/studio/` locally. Studio still sees a loopback client and no proxy headers, so the safe defaults stay intact and the port is never public. See the [Production checklist](../guides/production.md#two-safe-ways-to-reach-studio-remotely).
- **Reverse proxy.** Without `auth`, a request carrying `x-forwarded-for` or `forwarded` is refused with 403 `forbidden`, even from loopback — the headers are spoofable and there is no auth to trust instead. Configure `auth=` to fix this; `allow_remote=True` removes the check but opens the port to anyone who can reach it.
- **Rate limiting.** `rate_limiter` defaults to `None` (no limit). Pass any object with `check(key) -> None` that raises a 429 `StudioError` on excess. A per-process in-memory helper exists at `tortoise_orm_studio.core.ratelimit.InMemoryRateLimiter`, but it is an internal module, not part of the frozen public API; import it at your own risk or supply your own shared-backend limiter for multi-worker deploys.

## Plugins and AI

Plugins run inside the host process and are not sandboxed. A plugin route bypasses `read_only` if it declares a write method, though it still passes auth/CSRF/rate-limit. Only install plugins you trust.

The AI hook receives a prompt built from the permission-filtered schema with no row data. Its reply is parsed as strict JSON and validated against the normal filter whitelist. Studio ships no model, key or AI dependency; do not place secrets in the prompt your hook sends to a third party.

See the [Production checklist](../guides/production.md) for a deploy checklist.
