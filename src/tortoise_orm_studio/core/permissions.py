"""Per-model and per-field read/write rules, enforced in the service layer.

A rule is a plain callable or mapping supplied by the host as
``Studio(permissions=...)``. This module never touches the request or the UI:
it returns the effective field lists that the service must use everywhere
(schema, rows, filters, sort, export, cursors).
"""
from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional, Set

Rule = Callable[[str, Optional[str], str], bool]   # (model_key, field_or_None, action) -> bool


class Permissions:
    """Evaluate read/write rules with a permissive default.

    ``rule(model_key, field, action)`` returns True to allow. ``field=None``
    means the model itself (e.g. can the user see this model at all). Unknown
    fields are denies. Errors in host rules fail closed.
    """

    def __init__(self, rule: Optional[Rule] = None):
        self.rule = rule

    def allow_model(self, key: str, action: str = "read") -> bool:
        if self.rule is None:
            return True
        try:
            return bool(self.rule(key, None, action))
        except Exception:
            return False

    def allow_field(self, key: str, field: str, action: str = "read") -> bool:
        if self.rule is None:
            return True
        try:
            return bool(self.rule(key, field, action))
        except Exception:
            return False

    def visible_fields(self, key: str, fields: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        return [f for f in fields if self.allow_field(key, f["name"], "read")]

    def writable_fields(self, key: str, fields: List[Dict[str, Any]]) -> Set[str]:
        return {f["name"] for f in fields if self.allow_field(key, f["name"], "write")}
