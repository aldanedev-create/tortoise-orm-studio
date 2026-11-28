"""Python <-> JSON conversion for every Tortoise field kind."""
from __future__ import annotations

import base64
import datetime as dt
import uuid
from decimal import Decimal
from enum import Enum
from typing import Any


def to_json(v: Any) -> Any:
    if isinstance(v, Enum):
        return v.value
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if isinstance(v, (dt.datetime, dt.date, dt.time)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return str(v)          # keep precision, never float
    if isinstance(v, uuid.UUID):
        return str(v)
    if isinstance(v, (bytes, bytearray)):
        return {"__binary__": base64.b64encode(bytes(v)).decode("ascii")}
    if isinstance(v, dt.timedelta):
        return v.total_seconds()
    if isinstance(v, (list, tuple, set)):
        return [to_json(i) for i in v]
    if isinstance(v, dict):
        return {str(k): to_json(x) for k, x in v.items()}
    return str(v)


def _dt(value: str) -> dt.datetime:
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))


def from_json(kind: str, value: Any, enum_type: Any = None) -> Any:
    if value is None:
        return None
    if kind == "int":
        return int(value)
    if kind == "float":
        return float(value)
    if kind == "decimal":
        return Decimal(str(value))
    if kind == "bool":
        return value.lower() in ("1", "true", "yes") if isinstance(value, str) else bool(value)
    if kind == "uuid":
        return uuid.UUID(str(value))
    if kind == "datetime":
        return _dt(value)
    if kind == "date":
        return dt.date.fromisoformat(value)
    if kind == "time":
        return dt.time.fromisoformat(value)
    if kind == "binary":
        return base64.b64decode(value["__binary__"])
    if kind == "enum":
        return enum_type(value)
    return value   # string, text, json
