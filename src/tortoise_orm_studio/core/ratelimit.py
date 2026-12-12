"""Pluggable rate limiting with an in-memory default.

``RateLimiter.check(key) -> None`` raises ``StudioError(429, ...)`` when the
caller exceeds the configured budget. The default is a fixed window, keyed by
client address; the host can pass any object with the same method via
``Studio(rate_limiter=...)``.
"""
from __future__ import annotations

import threading
import time
from typing import Dict, Tuple

from .http import StudioError


class InMemoryRateLimiter:
    def __init__(self, limit: int = 120, window: float = 60.0):
        self.limit, self.window = limit, window
        self._hits: Dict[str, Tuple[float, int]] = {}
        self._lock = threading.Lock()
        self._last_sweep = 0.0   # last time expired keys were reaped

    def _sweep(self, now: float) -> None:
        """Drop clients whose window has fully expired.

        Called at most once per ``window`` so the cost is amortised: a busy
        limiter does not rescan the whole dict on every request, but stale
        keys cannot accumulate forever (a slow memory leak under rotating
        client IPs).
        """
        if now - self._last_sweep < self.window:
            return
        self._last_sweep = now
        expired = [k for k, (start, _) in self._hits.items() if now - start >= self.window]
        for k in expired:
            del self._hits[k]

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            self._sweep(now)
            start, count = self._hits.get(key, (now, 0))
            if now - start >= self.window:
                start, count = now, 0
            count += 1
            self._hits[key] = (start, count)
            if count > self.limit:
                raise StudioError(429, "rate_limited", "Too many requests")
