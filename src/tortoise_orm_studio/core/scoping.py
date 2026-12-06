"""Row-level scope hooks applied on EVERY data path.

A scope is a callable ``scope(model, action) -> Q | None``. Returning ``None``
means unrestricted; a Q object is ANDed into every query. The service applies
it on list/get/related/export/preview/bulk-delete/m2m/create/update/delete so
there is no unscoped path to bypass it (create/update/delete use `get` checks).
"""
from __future__ import annotations

from typing import Any, Callable, Optional

Scope = Callable[[Any, str], Any]


class Scoping:
    def __init__(self, scope: Optional[Scope] = None):
        self.scope = scope

    def q(self, model: Any, action: str) -> Any:
        """Return the Q object to AND into a query, or None for unrestricted."""
        if self.scope is None:
            return None
        return self.scope(model, action)
