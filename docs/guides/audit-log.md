---
title: Audit log
description: Built-in StudioAudit model, hook wiring, event shape and what is stored.
---

# Audit log

Pass `audit=fn` to record successful create/update/delete events. The built-in hook stores them in a `StudioAudit` Tortoise model.

## Setup

Two opt-in steps:

```python
TORTOISE_ORM = {
    "apps": {"models": {
        "models": ["models", "tortoise_orm_studio.core.audit"],
        "default_connection": "default",
    }},
}

from tortoise_orm_studio import Studio
from tortoise_orm_studio.core.audit import hook as audit_hook
studio = Studio(read_only=False, audit=audit_hook)
```

## Event shape

Each event carries `action`, `model`, `pk`, `before`, `after`, `actor` and `at`. `scoped: true` is added when a `scope` hook is configured, and `batch_id` is added to events from a batch. The built-in `StudioAudit` hook stores `action`, `model`, `object_pk`, `before`, `after`, `actor` and `at` — it does **not** store `scoped` or `batch_id`, and the actor is a `CharField(200)`.

The actor comes from `req.state["user"]`; the built-in auth hooks do not set it, so it is `None` unless your own auth hook does. The built-in hook swallows database errors: a missing log entry must never fail the write it records.

## Reading the log

`GET /api/v1/audit` supports `page`, `limit`, `action`, `model`, `actor`, `since`, `until` and `connection`. If the model is not registered or the table does not exist, the response is `{"available": false}` with no error. The UI's audit panel shows the same data with filters.
