"""Ready-made auth hooks. An auth hook is any callable: (StudioRequest) -> bool | awaitable[bool]."""
from __future__ import annotations

import base64
import hmac
from typing import Callable

from .core.http import StudioRequest


def basic_auth(username: str, password: str) -> Callable[[StudioRequest], bool]:
    user_b, pass_b = username.encode(), password.encode()

    def check(req: StudioRequest) -> bool:
        header = req.headers.get("authorization", "")
        if not header.lower().startswith("basic "):
            return False
        try:
            u, _, p = base64.b64decode(header[6:]).partition(b":")
        except Exception:
            return False
        return hmac.compare_digest(u, user_b) & hmac.compare_digest(p, pass_b)

    return check


def bearer_token(token: str) -> Callable[[StudioRequest], bool]:
    expected = token.encode()

    def check(req: StudioRequest) -> bool:
        header = req.headers.get("authorization", "")
        return header.lower().startswith("bearer ") and hmac.compare_digest(header[7:].encode(), expected)

    return check
