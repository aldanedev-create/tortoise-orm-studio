---
title: Permissions and row scope
description: Per-model/field permissions and per-request row-level scoping.
---

# Permissions and row scope

## Permissions

`Studio(permissions=rule)` accepts a callable `(model_key, field_or_None, action) -> bool`. `field=None` asks about the model itself; actions are `read` and `write`. Errors in a host rule fail closed.

```python
def rule(model, field, action):
    if model == "models.User" and field == "password_hash":
        return False
    if action == "write" and not current_user.can_edit():
        return False
    return True
```

Permissions are enforced in the service layer and shape the descriptor used by schema, rows, filters, sort, export and cursors — a hidden field disappears from all of them.

## Row scope

`Studio(scope=fn)` accepts a callable `(model, action) -> Q | None`. Returning `None` means unrestricted; a `Q` object is ANDed into every query. The service applies it on list, get, related, export, preview, bulk-delete, m2m, create, update and delete (the write paths use scoped `get` checks), so there is no unscoped data path.

```python
from tortoise.expressions import Q

def scope(model, action):
    if model.__name__ == "Order":
        return Q(owner_id=current_user.id)
    return None
```

Scoped events carry `scoped: true`. Both hooks run on every request, including plugin routes, and compose with model allow/deny lists. See [Security model](../reference/security.md).
