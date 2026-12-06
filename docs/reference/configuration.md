---
title: Configuration
description: Every Studio(...) keyword argument, limits, migrations_dir and the frozen signature.
---

# Configuration

All options are keyword arguments to `Studio(...)`. Defaults are safe: read-only, no remote access without auth, no model data exposed without permission hooks. This signature is frozen in 1.0.0 — see [Stability policy](stability.md).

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

## Access and visibility

| Option | Meaning |
|---|---|
| `read_only` | When `True` (default), every write route returns 403. |
| `auth` | Hook `(request) -> bool | awaitable[bool]`; use `basic_auth(user, pass)` or `bearer_token(token)`. |
| `allow_remote` | Only meaningful with no `auth`; remote clients are refused by default. |
| `allow_models` | Explicit set of visible model keys; `None` means all. |
| `deny_models` | Model keys always hidden, even when `allow_models` is unset. |
| `permissions` | Hook controlling model/field visibility and create/read/update/delete rights. |
| `scope` | Hook applying a per-request row filter. |
| `rate_limiter` | Object with `check(key) -> None`, raising a 429 `StudioError` when exceeded. Defaults to `None` (no limit). The key is the request's client address. |

`rate_limiter` is a host hook, not a built-in policy: with the default `None`, no rate limiting happens. A ready-made fixed-window limiter exists but is **not** re-exported from the public package root (adding it there would break the frozen `__all__`). Import it from the internal submodule at your own risk:

```python
from tortoise_orm_studio.core.ratelimit import InMemoryRateLimiter

studio = Studio(rate_limiter=InMemoryRateLimiter(limit=120, window=60))
```

`InMemoryRateLimiter` stores counters in process memory, so it is per-worker and resets on restart; use a shared-backend limiter for multi-worker deploys. See [Production checklist](../guides/production.md) and [Stability policy](stability.md).

## Auditing

`audit=fn` receives an event for each successful create/update/delete (including each operation of a batch, sharing a `batch_id`). Nothing is audited for a rollback. See [Audit log](../guides/audit-log.md).

## Limits

Pass as keyword arguments; reported in `GET /api/v1/schema → limits`.

| Limit | Default | Purpose |
|---|---|---|
| `default_page_size` | 25 | Rows per page when `limit` is not specified. |
| `max_page_size` | 200 | Upper bound on `limit`. |
| `max_bulk` | 500 | Maximum rows in a bulk-delete request. |
| `max_batch` | 500 | Maximum operations in `POST /api/v1/batch`. |
| `max_export_rows` | 10000 | Hard cap for JSON/CSV exports. |

## Other options

- `migrations_dir` — Aerich migrations directory; auto-detected if `None`.
- `cursor_secret` — HMAC secret for signed keyset cursors. **Set a unique value in production.**
- `ai_filter`, `ai_timeout`, `ai_max_prompt` — optional AI filter hook; see [AI filter hook](../guides/ai-filter.md).
- `plugins` — iterable of `StudioPlugin`; see [Plugins](../guides/plugins.md).
- `locale` — initial UI locale (`"en"` or `"zh-CN"`); see [Localization](../guides/localization.md).

## Per-model options

`studio.register(model, list_display=..., search_fields=..., readonly_fields=..., exclude=...)`; see [Per-model options](../guides/model-options.md).
