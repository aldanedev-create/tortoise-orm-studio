"""Source-level contracts for the shipped UI JavaScript.

Two invariants the JS suite itself cannot check (it never reads the source):

1. every ``static/*.js`` file starts with ``// @ts-check``, so ``tsc`` sees it;
2. every one of them has a matching ``tests/js/test_<name>.js``.
"""
from __future__ import annotations

import pathlib

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
STATIC = ROOT / "src" / "tortoise_orm_studio" / "static"
JS_TESTS = ROOT / "tests" / "js"

#: Vendored, minified, licensed third-party code. Never edited.
VENDORED = {"alpine.min.js"}


def js_files() -> list[pathlib.Path]:
    return sorted(p for p in STATIC.glob("*.js"))


def first_js_entry(name: str) -> str:
    """The test file name for a static JS file."""
    return "test_" + name.replace(".js", ".js")


def test_there_are_js_files_to_check():
    assert len(js_files()) >= 10


@pytest.mark.parametrize("path", js_files(), ids=lambda p: p.name)
def test_js_starts_with_ts_check(path):
    if path.name in VENDORED:
        pytest.skip(f"{path.name} is vendored third-party code, not edited in-repo")
    text = path.read_text(encoding="utf-8")
    assert text.startswith("// @ts-check"), (
        f"{path.name} does not start with '// @ts-check'; tsc will not check it"
    )


@pytest.mark.parametrize("path", js_files(), ids=lambda p: p.name)
def test_js_has_a_test_file(path):
    if path.name in VENDORED:
        pytest.skip(f"{path.name} is vendored and covered by the CSP test instead")
    expected = JS_TESTS / ("test_" + path.stem + ".js")
    assert expected.is_file(), f"{path.name} has no test file ({expected.name})"


def test_no_orphan_test_files():
    """Each tests/js/test_*.js must correspond to a real static file."""
    known = {p.stem for p in js_files()}
    orphans = []
    for test in JS_TESTS.glob("test_*.js"):
        stem = test.stem[len("test_"):]
        if stem not in known:
            orphans.append(test.name)
    assert not orphans, f"test files with no matching static file: {orphans}"


def test_vendored_files_are_declared():
    """A new minified file must be added to VENDORED *and* ship a license."""
    for path in js_files():
        if ".min." in path.name:
            assert path.name in VENDORED, f"{path.name} looks vendored but is not declared"
            assert list(STATIC.glob(f"{path.stem.split('.')[0].upper()}*LICENSE*.txt")), \
                f"{path.name} has no license file"


def test_js_files_are_strict_mode():
    for path in js_files():
        if path.name in VENDORED:
            continue
        text = path.read_text(encoding="utf-8")
        assert ('"use strict"' in text) or ("'use strict'" in text) or path.name == "app.js", (
            f"{path.name} is not in strict mode"
        )
