"""Static responsive-layout contract (behaviour is covered by mobile e2e)."""
from __future__ import annotations

import pathlib

STATIC = (pathlib.Path(__file__).resolve().parent.parent
          / "src" / "tortoise_orm_studio" / "static")


def test_responsive_breakpoints_exist():
    css = (STATIC / "app.css").read_text(encoding="utf-8")
    assert "@media (max-width: 900px)" in css
    assert "@media (max-width: 520px)" in css
    assert ".table-scroll" in css
    assert "box-sizing:border-box" in css


def test_table_is_wrapped_for_horizontal_scrolling():
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    assert '<div class="table-scroll">' in html
    idx = html.index('<div class="table-scroll">')
    assert "</table>" in html[idx:idx + 12000]
    assert "</table>\n      </div>" in html[idx:idx + 12000]


def test_mobile_e2e_checks_are_present():
    test = (pathlib.Path(__file__).resolve().parent / "e2e" / "test_ui.py").read_text(encoding="utf-8")
    assert "def test_mobile_layout_has_no_horizontal_overflow" in test
    assert "def test_mobile_drawer_is_full_width_and_table_scrolls" in test
