"""Opaque, tamper-proof keyset cursors for v0.4.0.

A cursor carries only the *ordering values* needed to resume a list plus a
primary key, never a whole row. It is signed with HMAC-SHA256 so a client
cannot forge one, and the payload is base64url so values are not readable at a
glance. Callers build cursors from the *permission-filtered* description, so a
hidden field never enters a cursor.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
from typing import Any, Dict, Optional


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def encode_cursor(payload: Dict[str, Any], secret: str) -> str:
    """Sign and encode a small payload. Keys should be visible field names."""
    body = _b64(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = _b64(hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
    return body + "." + sig


def decode_cursor(token: str, secret: str) -> Optional[Dict[str, Any]]:
    """Return the payload only when the signature is valid; else None."""
    try:
        body, sig = token.split(".", 1)
    except (ValueError, AttributeError):
        return None
    expected = _b64(hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        data = json.loads(_unb64(body))
    except Exception:
        return None
    return data if isinstance(data, dict) else None


def cursor_payload(desc: Dict[str, Any], row: Dict[str, Any], visible: set) -> Dict[str, Any]:
    """Build a cursor payload from only the fields in `visible` plus the pk.

    `desc` carries the ordering keys; any ordering field the caller cannot
    read is omitted, so its value can never leak through the cursor.
    """
    payload: Dict[str, Any] = {"pk": row.get("_pk")}
    for key in desc.get("cursor_fields", []):
        if key in visible and key in row:
            payload[key] = row[key]
    return payload
