"""The single source of truth for which files are served, and how.

Before this module the whitelist lived in ``handler.py`` as a literal dict, so
every new JS/CSS file needed a handler edit. Moving it here keeps the *policy*
(exact-path lookups only, never a directory, never outside ``static/``) in one
place while letting data — :data:`ASSETS` — change on its own.

Security model, unchanged from before but now enforced centrally:

* a URL is served only if its **exact** string is a key here;
* no path arithmetic happens on user input, so ``..`` and encoded traversal
  are structurally impossible (they only ever fail the lookup);
* a resolved file must still be a regular file inside ``static/`` (catches a
  mistake in this table, e.g. a typo pointing at a directory).
"""
from __future__ import annotations

import pathlib
from dataclasses import dataclass
from typing import Dict, Iterable, List, Optional, Tuple

#: The directory every asset is served from.
STATIC = pathlib.Path(__file__).resolve().parent.parent / "static"

_JS = "text/javascript; charset=utf-8"
_CSS = "text/css; charset=utf-8"
_HTML = "text/html; charset=utf-8"

_DEFAULT_TYPES = {".js": _JS, ".css": _CSS, ".html": _HTML}


@dataclass(frozen=True)
class Asset:
    """One served file. ``url`` is matched verbatim against ``req.path``."""

    url: str
    file: str                                   # relative to static/
    content_type: str = ""
    vendored: bool = False                      # third-party: needs a license file

    def __post_init__(self) -> None:
        if not self.url.startswith("/"):
            raise ValueError(f"asset url must be absolute: {self.url!r}")
        if pathlib.Path(self.file).is_absolute() or ".." in pathlib.Path(self.file).parts:
            raise ValueError(f"asset file must be relative to static/: {self.file!r}")
        if not self.content_type:
            suffix = pathlib.Path(self.file).suffix
            if suffix not in _DEFAULT_TYPES:
                raise ValueError(f"no content type for {self.file!r}")
            object.__setattr__(self, "content_type", _DEFAULT_TYPES[suffix])


class Manifest:
    """An immutable set of :class:`Asset` objects, looked up by exact URL."""

    def __init__(self, assets: Iterable[Asset]):
        self._by_url: Dict[str, Asset] = {}
        for asset in assets:
            if asset.url in self._by_url:
                raise ValueError(f"duplicate asset url: {asset.url}")
            self._by_url[asset.url] = asset

    def lookup(self, url: str) -> Optional[Asset]:
        """Return the asset for ``url``, or ``None``. Never does path math."""
        return self._by_url.get(url)

    def entries(self) -> List[Asset]:
        return list(self._by_url.values())

    def read(self, url: str) -> Optional[Tuple[Asset, bytes]]:
        """Read the bytes for ``url``. ``None`` if it is not a safe regular file."""
        asset = self.lookup(url)
        if asset is None:
            return None
        path = (STATIC / asset.file).resolve()
        if path != STATIC / asset.file or not path.is_file():
            return None
        return asset, path.read_bytes()


#: Every file the UI may load. Adding a file means adding a row here — and the
#: ``tests/test_manifest.py`` test fails until the row exists.
ASSETS: Tuple[Asset, ...] = (
    Asset("/", "index.html"),
    Asset("/index.html", "index.html"),
    Asset("/static/app.css", "app.css"),
    Asset("/static/a11y.js", "a11y.js"),
    Asset("/static/ai.js", "ai.js"),
    Asset("/static/app.js", "app.js"),
    Asset("/static/audit.js", "audit.js"),
    Asset("/static/copy-as.js", "copy-as.js"),
    Asset("/static/inline-edit.js", "inline-edit.js"),
    Asset("/static/er.js", "er.js"),
    Asset("/static/er-layout.js", "er-layout.js"),
    Asset("/static/filters.js", "filters.js"),
    # v0.9.0 — i18n runtime plus two bundled locales. Locale files are plain
    # JS dictionaries (no fetch, no inline script) loaded before app.js.
    Asset("/static/i18n.js", "i18n.js"),
    Asset("/static/i18n.en.js", "i18n.en.js"),
    Asset("/static/i18n.zh-CN.js", "i18n.zh-CN.js"),
    Asset("/static/json-view.js", "json-view.js"),
    Asset("/static/migrations.js", "migrations.js"),
    Asset("/static/pickers.js", "pickers.js"),
    Asset("/static/palette.js", "palette.js"),
    Asset("/static/pending.js", "pending.js"),
    Asset("/static/query-history.js", "query-history.js"),
    Asset("/static/shortcuts.js", "shortcuts.js"),
    Asset("/static/state-hash.js", "state-hash.js"),
    Asset("/static/tabs.js", "tabs.js"),
    Asset("/static/playground.js", "playground.js"),
    Asset("/static/theme.js", "theme.js"),
    # Loaded synchronously in <head>, before first paint, to set data-theme.
    Asset("/static/theme-init.js", "theme-init.js"),
    Asset("/static/toasts.js", "toasts.js"),
    Asset("/static/views.js", "views.js"),
    Asset("/static/widgets.js", "widgets.js"),
    Asset("/static/alpine.min.js", "alpine.min.js", vendored=True),
)

MANIFEST = Manifest(ASSETS)


def lookup(url: str) -> Optional[Asset]:
    return MANIFEST.lookup(url)


def entries() -> List[Asset]:
    return MANIFEST.entries()
