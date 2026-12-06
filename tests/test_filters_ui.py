"""Verifies that static/filters.js stays in sync with core/filters.py.

Reads both files from disk — no HTTP, no browser. Fast and stable.
"""
from __future__ import annotations

import pathlib

import pytest

from tortoise_orm_studio.core.filters import (
    COMPARE,
    OPS,
    TEXT,
    TEXT_KINDS,
    UNFILTERABLE,
)

JS_PATH = pathlib.Path(__file__).resolve().parent.parent / (
    "src/tortoise_orm_studio/static/filters.js"
)


@pytest.fixture(scope="module")
def js_source() -> str:
    return JS_PATH.read_text(encoding="utf-8")


def test_file_exists():
    assert JS_PATH.exists(), f"missing {JS_PATH}"


def test_every_python_operator_appears_in_js(js_source):
    for op in sorted(OPS):
        assert f'"{op}"' in js_source, f"operator {op!r} missing from filters.js"


def test_every_text_kind_appears_in_js(js_source):
    for kind in sorted(TEXT_KINDS):
        assert f'"{kind}"' in js_source, f"text-kind {kind!r} missing from filters.js"


def test_every_unfilterable_kind_appears_in_js(js_source):
    for kind in sorted(UNFILTERABLE):
        assert f'"{kind}"' in js_source, f"unfilterable-kind {kind!r} missing from filters.js"


def test_compare_ops_subset_of_base_ops_in_js(js_source):
    # COMPARE ops should be in the JS BASE_OPS array
    for op in sorted(COMPARE):
        assert f'"{op}"' in js_source


def test_text_ops_present_in_js(js_source):
    for op in sorted(TEXT):
        assert f'"{op}"' in js_source


def test_exports_shape(js_source):
    for name in ("opsForField", "normalizeValue", "label", "validate"):
        assert f"{name}:" in js_source or f"{name} =" in js_source, \
            f"filters.js is missing export {name}"
