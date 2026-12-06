---
title: Per-model options
description: Customize list columns, search fields, read-only fields and hidden fields with studio.register().
---

# Per-model options

`studio.register(model, **options)` tailors how a model appears. It returns `Studio`, so calls can be chained.

```python
from tortoise_orm_studio import Studio

studio = Studio(read_only=False)
studio.register(User,
    list_display=["id", "email", "is_active"],
    search_fields=["email", "name"],
    readonly_fields=["created_at"],
    exclude=["password_hash"],
)
```

| Option | Effect |
|---|---|
| `list_display` | Fields shown as columns in the list view. |
| `search_fields` | Fields searched by the `search` parameter. |
| `readonly_fields` | Visible but rejected on write (400 `readonly_field`). |
| `exclude` | Hidden everywhere: schema, rows, filters, sort, export and cursors. |

`exclude` is the strong boundary — a hidden field is removed from the descriptor before any query is built, so its name and value cannot leak through schema, filters or cursors. For dynamic, per-user rules use `permissions` instead; see [Permissions and row scope](permissions-and-scope.md).
