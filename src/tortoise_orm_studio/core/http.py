"""Framework-agnostic request/response objects. Every adapter speaks only these."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class StudioRequest:
    method: str                      # "GET", "POST", "PATCH", "DELETE"
    path: str                        # relative to the mount point, starts with "/"
    query: Dict[str, List[str]] = field(default_factory=dict)
    headers: Dict[str, str] = field(default_factory=dict)   # lower-case keys
    body: bytes = b""
    client: Optional[str] = None     # remote IP, if the framework knows it
    state: Dict[str, Any] = field(default_factory=dict)     # auth hooks may store e.g. {"user": ...}
    raw: Any = None                  # the framework's native request/scope

    def q(self, key: str, default: Optional[str] = None) -> Optional[str]:
        values = self.query.get(key)
        return values[0] if values else default

    def json(self) -> Any:
        return json.loads(self.body.decode("utf-8") or "{}")


@dataclass
class StudioResponse:
    status: int = 200
    headers: Dict[str, str] = field(default_factory=dict)
    body: bytes = b""


class StudioError(Exception):
    def __init__(self, status: int, code: str, message: str, headers: Optional[Dict[str, str]] = None,
                 detail: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message
        self.headers = headers or {}
        # Structured extras (e.g. the failing batch operation index) are merged
        # into the error object without changing the existing code/message keys.
        self.detail = detail or {}


def json_response(data: Any, status: int = 200, headers: Optional[Dict[str, str]] = None) -> StudioResponse:
    h = {"content-type": "application/json; charset=utf-8"}
    h.update(headers or {})
    return StudioResponse(status, h, json.dumps(data, default=str).encode("utf-8"))


def error_response(err: StudioError) -> StudioResponse:
    error = {"code": err.code, "message": err.message}
    error.update(err.detail)
    return json_response({"error": error}, err.status, err.headers)
