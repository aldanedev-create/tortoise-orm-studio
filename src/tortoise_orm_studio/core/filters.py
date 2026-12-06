"""Whitelisted translation of UI filters / search / sort into Tortoise Q objects."""
from __future__ import annotations

from functools import reduce
from typing import Any, Dict, List, Optional, Tuple

from tortoise.expressions import Q

from .http import StudioError
from .serializers import from_json

COMPARE = {"gt", "gte", "lt", "lte"}
TEXT = {"contains", "icontains", "startswith", "istartswith", "endswith", "iendswith"}
OPS = {"eq", "ne", "in", "isnull"} | COMPARE | TEXT
TEXT_KINDS = {"string", "text", "enum"}
UNFILTERABLE = {"json", "binary"}


def _lookup(field: str, op: str) -> str:
    """Q kwarg. 'author.name' + 'icontains' → 'author__name__icontains'."""
    base = field if op in ("eq", "ne") else f"{field}__{op}"
    return base.replace(".", "__")


def _resolve(desc: Dict[str, Any], name: str, err_code: str) -> Dict[str, Any]:
    """Look up a field by name (plain or dotted traversal). Raises StudioError."""
    if "." in name:
        paths = desc.get("filter_paths", {})
        info = paths.get(name)
        if info is None:
            raise StudioError(400, err_code, f"Unknown field: {name}")
        return info
    f = next((x for x in desc["fields"] if x["name"] == name), None)
    if f is None:
        raise StudioError(400, err_code, f"Unknown field: {name}")
    return f


def build_query(desc: Dict[str, Any], enums: Dict[str, Any], filters: List[Dict[str, Any]],
                search: Optional[str], sort: Optional[str]) -> Dict[str, Any]:
    fields = {f["name"]: f for f in desc["fields"]}
    conds: List[Tuple[str, Any, bool]] = []

    for item in filters:
        name = item.get("field")
        op = item.get("op", "eq")
        raw = item.get("value")
        if not isinstance(name, str) or not name:
            raise StudioError(400, "bad_filter", "filter needs 'field'")
        f = _resolve(desc, name, "bad_filter")

        if op not in OPS:
            raise StudioError(400, "bad_filter", f"Unknown operator: {op}")
        if f["kind"] in UNFILTERABLE and op != "isnull":
            raise StudioError(400, "bad_filter", f"Cannot filter {f['kind']} field {name}")
        if op in TEXT and f["kind"] not in TEXT_KINDS:
            raise StudioError(400, "bad_filter", f"Operator {op} needs a text field")

        if op == "isnull":
            value: Any = bool(raw)
        elif op == "in":
            if not isinstance(raw, list):
                raise StudioError(400, "bad_filter", "'in' needs a list value")
            value = [from_json(f["kind"], v, enums.get(name)) for v in raw]
        elif op in TEXT:
            value = str(raw)
        else:
            value = from_json(f["kind"], raw, enums.get(name))

        conds.append((_lookup(name, op), value, op == "ne"))

    parts = [(~Q(**{lk: v}) if neg else Q(**{lk: v})) for lk, v, neg in conds]
    code = [("~" if neg else "") + f"Q({lk}={v!r})" for lk, v, neg in conds]

    if search:
        sf = [n for n in desc.get("search_fields", []) if n in fields]
        if sf:
            parts.append(reduce(lambda a, b: a | b, [Q(**{f"{n}__icontains": search}) for n in sf]))
            code.append("(" + " | ".join(f"Q({n}__icontains={search!r})" for n in sf) + ")")

    order: List[str] = []
    for token in filter(None, (sort or "").split(",")):
        name = token.lstrip("-")
        f = _resolve(desc, name, "bad_sort")
        if f["kind"] in UNFILTERABLE:
            raise StudioError(400, "bad_sort", f"Cannot sort by {token}")
        prefix = "-" if token.startswith("-") else ""
        order.append(prefix + name.replace(".", "__"))

    return {
        "q": reduce(lambda a, b: a & b, parts) if parts else None,
        "order": order,
        "code": " & ".join(code),
    }
