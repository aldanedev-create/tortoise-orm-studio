"""The static manifest is the only source of truth for served files.

These tests pin the security properties of that manifest: exact-path lookups
only, nothing outside ``static/``, no directories, correct content types, and
no shipped file that is missing from the manifest.
"""
from __future__ import annotations

import pathlib

import pytest

from tortoise_orm_studio.core import manifest

STATIC = (pathlib.Path(__file__).resolve().parent.parent
          / "src" / "tortoise_orm_studio" / "static")


def test_index_is_served_at_root_and_name():
    for url in ("/", "/index.html"):
        entry = manifest.lookup(url)
        assert entry is not None, f"{url} is not served"
        assert entry.file == "index.html"
        assert entry.content_type.startswith("text/html")


#: Files that legitimately live beside the served assets but are never sent
#: to the browser: the vendored licence and the dev-only JSDoc declarations.
NON_SERVED = {"ALPINE_LICENSE.txt", "_types.d.ts"}


def test_every_static_asset_is_listed():
    listed = {e.file for e in manifest.entries()}
    on_disk = {p.name for p in STATIC.iterdir() if p.is_file()} - NON_SERVED
    missing = on_disk - listed
    assert not missing, f"files in static/ but not in the manifest: {sorted(missing)}"
    stale = listed - on_disk
    assert not stale, f"manifest entries with no file on disk: {sorted(stale)}"


def test_manifest_never_points_outside_static():
    for entry in manifest.entries():
        resolved = (STATIC / entry.file).resolve()
        assert resolved.is_file(), f"{entry.url} -> {entry.file} does not exist"
        assert STATIC.resolve() in resolved.parents, f"{entry.file} escapes static/"


def test_lookup_returns_none_for_unknown_paths():
    for path in ("/static/nope.js", "/static/", "/static", "/../pyproject.toml",
                 "/static/../core/handler.py", "/etc/passwd", ""):
        assert manifest.lookup(path) is None, f"{path!r} must not be served"


def test_no_directory_is_ever_listed():
    for entry in manifest.entries():
        assert not entry.file.endswith("/"), entry.file
        assert (STATIC / entry.file).is_dir() is False, entry.file


def test_content_types_are_correct():
    expected = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
    }
    for entry in manifest.entries():
        suffix = pathlib.Path(entry.file).suffix
        assert entry.content_type.startswith(expected[suffix]), (entry.file, entry.content_type)
        assert "charset=utf-8" in entry.content_type, entry.file


def test_alpine_is_marked_vendored():
    entry = manifest.lookup("/static/alpine.min.js")
    assert entry is not None
    assert entry.vendored is True, "vendored files must be declared so their license can be checked"


def test_every_vendored_file_has_a_license_file():
    for entry in manifest.entries():
        if not entry.vendored:
            continue
        name = pathlib.Path(entry.file).stem.split(".")[0].upper()
        candidates = list(STATIC.glob(f"{name}*LICENSE*.txt"))
        assert candidates, f"vendored {entry.file} has no license file in static/"


def test_duplicate_urls_are_rejected():
    with pytest.raises(ValueError):
        manifest.Manifest([manifest.Asset("/static/x.js", "x.js"),
                           manifest.Asset("/static/x.js", "y.js")])


def test_every_url_is_absolute_and_unique():
    """Sanity: the manifest is plain data, easy to review by eye."""
    urls = [entry.url for entry in manifest.entries()]
    assert len(urls) == len(set(urls))
    for url in urls:
        assert url.startswith("/")
