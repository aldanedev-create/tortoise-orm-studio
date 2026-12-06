# HTTP API

All routes below are relative to the mount prefix (for example `/studio`).
Every route also has an `/api/v1/...` alias. Requests from the UI include the
header `x-requested-with: studio`; write methods (`POST`, `PATCH`, `DELETE`)
additionally require the CSRF header. Errors are JSON of the form
`{"error": {"code": "...", "message": "..."}}`.

## Discovery

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness/status JSON. |
| GET | `/api/schema` | Read-only flag, features, visible models, connections, limits, locale and plugin descriptions. |
| GET | `/api/connections` | Configured database connections. |
| GET | `/api/er` | Mermaid `erDiagram` text for visible models. |
| GET | `/api/migrations` | Applied and pending Aerich migrations. |
| GET | `/api/migrations/pending` | Pending migrations only. |
| GET | `/api/audit` | Audit-log entries, filterable by action/model/actor. |

## Rows

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/models/{model}` | List rows: `page`, `page_size`, `search`, `sort`, `filters`, `connection`. |
| POST | `/api/models/{model}` | Create a row from a JSON object. |
| GET | `/api/models/{model}/{pk}` | Fetch one row. |
| PATCH | `/api/models/{model}/{pk}` | Update fields; supports `expected` for optimistic concurrency. |
| DELETE | `/api/models/{model}/{pk}` | Delete one row. |
| GET | `/api/models/{model}/export` | JSON/CSV export, capped by `max_export_rows`. |
| GET | `/api/models/{model}/pydantic` | Pydantic schema for the model. |
| POST | `/api/models/{model}/bulk-delete` | Delete several rows, capped by `max_bulk`. |
| GET | `/api/models/{model}/{pk}/{relation}` | List related rows (incl. many-to-many). |
| POST | `/api/models/{model}/{pk}/{relation}` | Add relation rows. |
| DELETE | `/api/models/{model}/{pk}/{relation}` | Remove relation rows. |

`{model}` is the fully qualified key such as `models.Author`. Filters use a
whitelisted shape (`field`, `op`, `value`); unknown fields or operators are
rejected rather than passed to the ORM.

## Writes

### Atomic batch

`POST /api/v1/batch` (alias `/api/batch`) runs an ordered list of operations
inside one `tortoise.transactions.in_transaction`:

```json
{"operations": [
  {"op": "create", "model": "models.Author", "data": {"name": "Ann"}},
  {"op": "update", "model": "models.Author", "pk": "2",
   "data": {"name": "Bob"}, "expected": {"name": "Bob"}}
]}
```

Operations are `create`, `update`, `delete`, `m2m_add` and `m2m_remove`. If any
one fails the whole batch rolls back and the response names the failing index
and error code. A batch may not mix connections. `expected` carries last-seen
field values; a mismatch returns `409 conflict`. Every single-row check still
applies, and audit events are written only after a successful commit. Atomicity
depends on the database and driver supporting transactions (SQLite, Postgres
and MySQL do).

### AI filter suggestion

`POST /api/v1/ai/filter` calls the host-provided `ai_filter` hook and returns
suggested filters as reviewable chips. It is absent (404/feature flag off) when
no hook is configured. Hook errors return 502, timeouts 504, and malformed
output `bad_ai_output`.

### Plugin routes

`GET|POST|PATCH|DELETE /api/plugins/<name>/<path>` (also under `/api/v1`)
dispatch to host-supplied handlers. See [Plugins](plugins.html).

## The `StudioRequest` / `StudioResponse` contract

Adapters translate their framework's request into `StudioRequest` and call
`await studio.handle(req)`; the returned `StudioResponse` carries status,
headers and body. This is the only entry point — the HTTP layer, permission
hooks and plugins all share it. Custom adapters implement this translation;
see `adapters/base.py`.


## Stability policy (v1.0.0)

The public surface is **frozen** as of 1.0.0 and pinned by
`tests/test_api_freeze.py`: the package exports, the `Studio(...)` keyword
arguments, the `StudioRequest` / `StudioResponse` / `StudioError` shapes, the
plugin dataclasses, the HTTP route table, the error-code vocabulary and the
top-level `/api/schema` shape (including `limits`). A change to any of these
is a breaking change and requires a major version bump.

The `/api/v1/` prefix is the stable public prefix; `/api/` is a deprecated
alias kept for older clients. New optional keys may be added to responses
(additive changes), but existing keys and their types will not be removed or
changed within the 1.x line. Internal modules under `tortoise_orm_studio.core`
are implementation details; use the documented public exports instead.
