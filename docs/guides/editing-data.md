---
title: Editing data and batch writes
description: Create, update and delete rows, stage changes, and commit them atomically.
---

# Editing data and batch writes

Writes require `read_only=False`, a CSRF header (`x-requested-with: studio`), and any configured auth. Field-level rules from `permissions` and `readonly_fields` still apply.

## Single-row routes

`POST /api/v1/models/{model}` creates a row, `PATCH /api/v1/models/{model}/{pk}` updates one, and `DELETE /api/v1/models/{model}/{pk}` deletes one. An update may carry `expected` with last-seen field values; a mismatch returns 409 `conflict`.

## Atomic batch

`POST /api/v1/batch` (alias `/api/batch`) applies an ordered list of operations inside one `tortoise.transactions.in_transaction`:

```json
{"operations": [
  {"op": "create", "model": "models.Author", "data": {"name": "Ann"}},
  {"op": "update", "model": "models.Author", "pk": "2",
   "data": {"name": "Bob"}, "expected": {"name": "Bob"}}
]}
```

Operations are `create`, `update`, `delete`, `m2m_add` and `m2m_remove`, capped by `max_batch` (default 500). If any one fails the whole batch rolls back and the response names the failing index and code. A batch may not mix connections. Audit events are emitted only after a successful commit, sharing a `batch_id`; nothing is audited for a rollback.

Atomicity depends on the database and driver supporting transactions — SQLite, Postgres and MySQL do.

## In the UI

Edit a cell inline (double-click) or use the detail drawer. **Stage change** accumulates operations in the Pending changes panel; **Save all** sends them through the batch route. Undo the last staged item or discard everything before saving.

## Auditing

Each successful create/update/delete emits an audit event. The actor comes from `req.state["user"]`; the built-in `basic_auth` and `bearer_token` hooks do **not** set it, so the actor is `None` unless your auth hook writes it. See [Audit log](audit-log.md).
