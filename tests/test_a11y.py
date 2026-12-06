"""Static accessibility invariants that complement the live axe e2e pass."""
from __future__ import annotations

import pathlib

STATIC = (pathlib.Path(__file__).resolve().parent.parent
          / "src" / "tortoise_orm_studio" / "static")


def test_skip_link_targets_main():
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    assert 'class="skip-link"' in html
    assert 'href="#main-content"' in html
    assert '<main id="main-content" tabindex="-1">' in html


def test_tabbar_uses_group_semantics_not_broken_tablist():
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    assert 'class="tablist" role="group"' in html
    assert 'role="tablist"' not in html
    assert 'class="tab-select"' in html


def test_sort_headers_are_keyboard_reachable():
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    assert ':aria-sort="ariaSort(c)"' in html
    assert '@keydown.enter.prevent="sortBy(c)"' in html
    assert '@keydown.space.prevent="sortBy(c)"' in html


def test_shared_focus_helpers_and_reduced_motion():
    a11y = (STATIC / "a11y.js").read_text(encoding="utf-8")
    for name in ("focusable", "saveFocus", "restoreFocus", "trapFocus", "reducedMotion"):
        assert name in a11y
    css = (STATIC / "app.css").read_text(encoding="utf-8")
    assert ":focus-visible" in css
    assert "prefers-reduced-motion: reduce" in css
    assert ".skip-link:focus" in css


def test_live_axe_pass_is_present():
    test = (pathlib.Path(__file__).resolve().parent / "e2e" / "test_ui.py").read_text(encoding="utf-8")
    assert "def test_axe_accessibility" in test
    assert "wcag2a" in test and "wcag21aa" in test
