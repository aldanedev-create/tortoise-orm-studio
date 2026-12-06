"""Every shipped static file must be CSP-clean.

The handler sends ``script-src 'self'`` — no inline <script>, no onclick=,
no javascript: URLs, no style="...". This test enforces it on the source
files so a regression is caught before users see a blocked handler in
their console.
"""
from __future__ import annotations

import pathlib
import re

import pytest

STATIC = (
    pathlib.Path(__file__).resolve().parent.parent
    / "src" / "tortoise_orm_studio" / "static"
)


HTML = [STATIC / "index.html"]
JS = [
    STATIC / "app.js",
    STATIC / "widgets.js",
    STATIC / "filters.js",
    STATIC / "i18n.js",
    STATIC / "i18n.en.js",
    STATIC / "i18n.zh-CN.js",
    STATIC / "pickers.js",
    STATIC / "toasts.js",
    STATIC / "playground.js",
    STATIC / "er.js",
    STATIC / "er-layout.js",
    STATIC / "theme.js",
    STATIC / "theme-init.js",
    STATIC / "palette.js",
    STATIC / "shortcuts.js",
    STATIC / "state-hash.js",
    STATIC / "tabs.js",
    STATIC / "migrations.js",
    STATIC / "audit.js",
    STATIC / "views.js",
]


# --- HTML checks

@pytest.mark.parametrize("path", HTML)
def test_html_has_no_inline_script(path):
    text = path.read_text(encoding="utf-8")
    # Only <script src="..."> is allowed. No <script>body</script>.
    for m in re.finditer(r"<script([^>]*)>([^<]*)</script>", text, re.IGNORECASE):
        attrs, body = m.group(1), m.group(2).strip()
        assert body == "", (
            f"{path.name}: inline <script> body found ({body[:40]!r}); "
            f"move the code to a .js file"
        )
        assert "src=" in attrs, (
            f"{path.name}: <script{attrs}> missing src attribute"
        )


@pytest.mark.parametrize("path", HTML)
def test_html_has_no_on_star_attributes(path):
    text = path.read_text(encoding="utf-8")
    forbidden = ["onclick", "onchange", "oninput", "onsubmit", "onload",
                 "onerror", "onmouseover", "onfocus", "onblur", "onkeydown"]
    for attr in forbidden:
        assert not re.search(rf"\b{attr}\s*=", text, re.IGNORECASE), (
            f"{path.name}: inline {attr}= handler found; use @{attr[2:]} "
            f"(Alpine) or addEventListener"
        )


@pytest.mark.parametrize("path", HTML)
def test_html_has_no_style_attributes(path):
    text = path.read_text(encoding="utf-8")
    assert not re.search(r'\bstyle\s*=', text, re.IGNORECASE), (
        f"{path.name}: inline style= attribute found; use :class with a "
        f"CSS rule (style-src 'self' blocks inline styles)"
    )


@pytest.mark.parametrize("path", HTML)
def test_html_has_no_javascript_urls(path):
    text = path.read_text(encoding="utf-8")
    assert "javascript:" not in text.lower(), (
        f"{path.name}: javascript: URL found — blocked by CSP"
    )


# --- JS checks

@pytest.mark.parametrize("path", JS)
def test_js_has_no_eval_or_function_constructor(path):
    text = path.read_text(encoding="utf-8")
    for pattern in (r"\beval\s*\(", r"new\s+Function\s*\(",
                    r"setTimeout\s*\(\s*['\"]", r"setInterval\s*\(\s*['\"]"):
        assert not re.search(pattern, text), (
            f"{path.name}: '{pattern}' is blocked by CSP (no unsafe-eval)"
        )


@pytest.mark.parametrize("path", JS)
def test_js_has_no_innerhtml_assignment(path):
    # Root innerHTML = "" is fine (clearing); assigning user data is not.
    text = path.read_text(encoding="utf-8")
    for m in re.finditer(r"\.innerHTML\s*=\s*(.+)", text):
        rhs = m.group(1).strip()
        # allow clearing only
        assert rhs.startswith('""') or rhs.startswith("''"), (
            f"{path.name}: .innerHTML = ... found; use textContent or "
            f"createTextNode to stay XSS-safe"
        )


@pytest.mark.parametrize("path", JS)
def test_js_never_sets_inline_style_attributes(path):
    """CSP `style-src 'self'` blocks `style=`, so generated markup must use classes."""
    text = path.read_text(encoding="utf-8")
    # CSSOM (`el.style.display = ...`) is not blocked by style-src; only
    # string-parsed inline styles are. `setAttribute("style", ...)` and
    # `cssText =` do parse CSS text and are the real CSP hazards here.
    for pattern in (r'setAttribute\(\s*["\']style["\']', r'\.style\s*\.\s*cssText\s*=',
                    r'\.style\s*='):
        assert not re.search(pattern, text), (
            f"{path.name}: inline style assignment ({pattern}); use a CSS class"
        )


def test_er_files_are_csp_clean_together():
    """The ER view combines two files; check the pair for the classic escapes."""
    for name in ("er.js", "er-layout.js"):
        text = (STATIC / name).read_text(encoding="utf-8")
        # Ignore comments when looking for actual style-element creation.
        code = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
        code = re.sub(r"//[^\n]*", "", code)
        assert not re.search(r'createElement(?:NS)?\(\s*["\']style["\']', code), \
            f"{name}: must not create a <style> element in the page"
        assert "innerHTML" not in code, f"{name}: no innerHTML for the SVG renderer"
        assert "eval(" not in code and "Function(" not in code
