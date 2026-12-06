---
title: HTTP API
description: Every Studio route, its query/body parameters, response shape and curl examples.
---

# HTTP API

Routes are relative to the mount prefix (for example `/studio`). Every route also has an `/api/v1/...` alias; `/api/...` is a deprecated alias. Requests from the UI include `x-requested-with: studio`; write methods (`POST`, `PATCH`, `DELETE`) also require it (403 `csrf` otherwise). Errors are `{"error": {"code": "...", "message": "..."}}`.

## Discovery

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | `{"ok": true, "read_only": bool}`. |
| GET | `/api/schema` | Read-only flag, features, models, connections, limits, plugins, locale and locales. |
| GET | `/api/connections` | `{"connections": [...]}`. |
| GET | `/api/er` | `{"mermaid": "erDiagram ..."}`. |
| GET | `/api/migrations` | Applied and pending Aerich migrations: `{"applied", "pending", "available", "connection"}`. |
| GET | `/api/migrations/pending` | `{"pending", "available", "connection"}`. |
| GET | `/api/audit` | Audit entries with `page`, `limit`, `action`, `model`, `actor`, `since`, `until`, `connection`. |

```bash
curl -u admin:change-me http://127.0.0.1:8000/studio/api/v1/schema
```

## Listing and reading

`GET /api/v1/models/{model}` takes **`page`**, **`limit`**, `sort`, `filter`, `search`, `connection`, `after` and `before` — note `limit`, not `page_size`, and `filter`, not `filters`. `filter` is a JSON **list** of `{field, op, value}` objects.

Response: `{"items": [...], "total": N, "page": P, "limit": L, "next_cursor": "...", "prev_cursor": "..."}`. Cursors are HMAC-signed; a tampered token returns 400 `bad_cursor`.

```bash
curl -G -u admin:change-me \
  --data-urlencode 'filter=[{"field":"active","op":"eq","value":true}]' \
  --data-urlencode 'sort=-created_at' --data-urlencode 'limit=25' \
  http://127.0.0.1:8000/studio/api/v1/models/models.Author
```

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/models/{m}/{pk}` | One row. |
| GET | `/api/v1/models/{m}/export` | `format` (`csv` default, or `json`), capped by `max_export_rows`. |
| GET | `/api/v1/models/{m}/pydantic` | `{"code": "..."}` — Pydantic model source. |
| GET | `/api/v1/models/{m}/{pk}/{rel}` | Related rows. |

## Writing

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/models/{m}` | Create from a JSON object (201). |
| PATCH | `/api/v1/models/{m}/{pk}` | Update; optional `expected` map for 409 `conflict`. |
| DELETE | `/api/v1/models/{m}/{pk}` | Delete; returns `{"deleted": 1}`. |
| POST | `/api/v1/models/{m}/bulk-delete` | Body `{"ids": [...]}`; returns `{"deleted": N}`. |
| POST | `/api/v1/models/{m}/{pk}/{rel}` | Add relation rows, body `{"ids": [...]}`. |
| DELETE | `/api/v1/models/{m}/{pk}/{rel}` | Remove relation rows. |
| POST | `/api/v1/batch` | Atomic ordered operations; see [Editing data](../guides/editing-data.md). |

## Preview and AI

`POST /api/query/preview` body: `{"model", "filters", "search", "sort", "limit"}` → `{"code", "sql"}`. It previews only; it does not run against live rows.

`POST /api/v1/ai/filter` body `{"model", "text"}` → suggested filters. See [AI filter hook](../guides/ai-filter.md).

## Plugin routes

`GET|POST|PATCH|DELETE /api/v1/plugins/{name}/{path}` dispatch to host-supplied handlers. See [Plugins](../guides/plugins.md).

See [Error codes](errors.md) for the full vocabulary and [Python API](python-api.md) for the hook signatures.
