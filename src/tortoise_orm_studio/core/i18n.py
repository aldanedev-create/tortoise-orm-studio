"""Server-side locale metadata for v0.9.0.

The translations themselves ship as static JS dictionaries; this module is
only the small, typed contract used by ``Studio(locale=...)`` and ``/api/schema``
so a host can pick the initial language without editing client state.
"""
from __future__ import annotations

DEFAULT_LOCALE = "en"
LOCALES = ("en", "zh-CN")


def normalize_locale(value: str) -> str:
    """Resolve a locale case-insensitively, or fall back to English."""
    for candidate in LOCALES:
        if candidate.lower() == str(value).strip().lower().replace("_", "-"):
            return candidate
    return DEFAULT_LOCALE
