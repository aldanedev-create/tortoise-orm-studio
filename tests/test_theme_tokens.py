"""WCAG AA contrast for the design tokens, in both themes.

The UI has no manual dark-mode overrides any more: every colour comes from a
token in ``app.css``. That makes contrast a property of the *token table*, so
it can be checked mechanically instead of by eye.

Ratios required by WCAG 2.1 AA: 4.5:1 for normal text, 3:1 for large text and
for UI component boundaries / focus indicators.
"""
from __future__ import annotations

import pathlib
import re

import pytest

CSS = (pathlib.Path(__file__).resolve().parent.parent
       / "src" / "tortoise_orm_studio" / "static" / "app.css")

#: token pairs that are actually painted on top of each other.
TEXT_PAIRS = [
    ("fg", "bg", 4.5),
    ("fg", "surface", 4.5),
    ("fg", "surface-raised", 4.5),
    ("mut", "bg", 4.5),
    ("mut", "surface", 4.5),
    ("mut", "surface-raised", 4.5),
    ("fg", "surface-sunken", 4.5),
    ("mut", "surface-sunken", 4.5),
    # text on the accent-filled buttons (primary, confirm, add) is checked
    # separately: light mode uses white on blue, dark mode uses ink on a
    # lighter blue, so the pairing is per-theme.
    # semantic text on its own soft background (toasts, audit badges)
    ("danger", "danger-soft", 4.5),
    ("success", "success-soft", 4.5),
    ("warning", "warning-soft", 4.5),
    ("info", "info-soft", 4.5),
    # UI boundaries and the focus ring: 3:1 (non-text contrast)
    ("focus-ring", "bg", 3.0),
    ("focus-ring", "surface", 3.0),
    ("border-strong", "bg", 3.0),
    ("border-strong", "surface", 3.0),
]


def _strip_comments(css: str) -> str:
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def _block(css: str, header: str) -> str:
    """Return the body of the first ``header { ... }`` rule."""
    i = css.index(header)
    j = css.index("{", i) + 1
    depth = 1
    out = []
    while depth:
        ch = css[j]
        depth += ch == "{"
        depth -= ch == "}"
        if depth:
            out.append(ch)
        j += 1
    return "".join(out)


def _tokens(body: str) -> dict:
    return {m.group(1): m.group(2) for m in re.finditer(r"--([\w-]+)\s*:\s*([^;]+);", body)}


def _themes() -> dict:
    css = _strip_comments(CSS.read_text(encoding="utf-8"))
    light = _tokens(_block(css, ":root{"))
    dark = _tokens(_block(css, ':root[data-theme="dark"]{'))
    media = css[css.index("@media (prefers-color-scheme: dark)"):]
    system_dark = _tokens(_block(media, ":root:not([data-theme]){"))
    return {"light": light, "dark": dark, "system-dark": system_dark}


def _rgb(value: str) -> tuple:
    v = value.strip()
    if not v.startswith("#"):
        raise AssertionError(f"expected a hex colour, got {v!r}")
    h = v[1:]
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise AssertionError(f"unsupported colour {v!r}")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _channel(c: float) -> float:
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def luminance(value: str) -> float:
    r, g, b = _rgb(value)
    return 0.2126 * _channel(r) + 0.7152 * _channel(g) + 0.0722 * _channel(b)


def contrast(fg: str, bg: str) -> float:
    a, b = luminance(fg), luminance(bg)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


THEMES = _themes()


#: Tokens that describe geometry/type and are intentionally theme-independent.
SHARED = ("font-", "radius", "space-")


def _colour_tokens(tokens: dict) -> set:
    return {k for k in tokens if not k.startswith(SHARED) and k != "color-scheme"}


def test_both_explicit_themes_define_the_same_colour_tokens():
    light, dark = THEMES["light"], THEMES["dark"]
    assert light, "no light tokens found"
    lc, dc = _colour_tokens(light), _colour_tokens(dark)
    assert lc == dc, (
        "colour tokens drift between themes: "
        f"light-only={sorted(lc - dc)}, dark-only={sorted(dc - lc)}"
    )
    # and geometry must be declared once, in :root, never per theme
    for key in light:
        if key.startswith(SHARED):
            assert key not in dark, f"--{key} should only be declared in :root"


def test_system_dark_matches_explicit_dark():
    dark, system = THEMES["dark"], THEMES["system-dark"]
    assert system, "no prefers-color-scheme dark block found"
    for key, value in dark.items():
        if key.startswith("shadow") or key == "radius" or key == "space":
            continue
        assert system.get(key) == value, f"--{key} differs between explicit and system dark"


def test_color_scheme_is_set_per_theme():
    css = _strip_comments(CSS.read_text(encoding="utf-8"))
    assert "color-scheme:light" in css.replace(" ", "")
    assert css.count("color-scheme:dark") >= 2  # explicit + system


@pytest.mark.parametrize("theme", ["light", "dark", "system-dark"])
@pytest.mark.parametrize("fg,bg,minimum", TEXT_PAIRS, ids=[f"{f}-on-{b}" for f, b, _ in TEXT_PAIRS])
def test_contrast(theme, fg, bg, minimum):
    tokens = THEMES[theme]
    if fg not in tokens or bg not in tokens:
        pytest.fail(f"theme {theme} is missing --{fg} or --{bg}")
    ratio = contrast(tokens[fg], tokens[bg])
    assert ratio >= minimum, (
        f"{theme}: --{fg} ({tokens[fg]}) on --{bg} ({tokens[bg]}) is {ratio:.2f}:1, needs {minimum}:1"
    )


@pytest.mark.parametrize("theme", ["light", "dark", "system-dark"])
def test_text_on_accent_fill(theme):
    tokens = THEMES[theme]
    ratio = contrast(tokens["fg-on-accent"], tokens["accent"])
    assert ratio >= 4.5, (
        f"{theme}: --fg-on-accent ({tokens['fg-on-accent']}) on --accent "
        f"({tokens['accent']}) is {ratio:.2f}:1, needs 4.5:1"
    )


def test_accent_is_distinguishable_from_body_text():
    """The accent must not read as plain text, or buttons lose their affordance."""
    for theme in ("light", "dark"):
        tokens = THEMES[theme]
        assert contrast(tokens["accent"], tokens["bg"]) >= 3.0, theme


def test_no_hardcoded_colours_outside_the_token_blocks():
    """Every colour in the sheet must be a token, so both themes stay in sync."""
    css = _strip_comments(CSS.read_text(encoding="utf-8"))
    # drop the three token blocks (they are *definitions*)
    for header in (":root{", ':root[data-theme="dark"]{'):
        body = _block(css, header)
        css = css.replace(body, "")
    media = css[css.index("@media (prefers-color-scheme: dark)"):]
    css = css.replace(_block(media, ":root:not([data-theme]){"), "")
    leftovers = re.findall(r"#[0-9a-fA-F]{3,8}\b", css)
    assert leftovers == [], f"hardcoded colours found outside the token blocks: {leftovers}"


def test_tokens_cover_every_paint_surface():
    required = {
        "surface", "surface-raised", "surface-sunken", "border", "border-strong",
        "fg", "mut", "accent", "accent-soft", "fg-on-accent",
        "danger", "success", "warning", "info", "focus-ring",
        "radius", "space-2", "font-sans", "font-mono", "shadow-md",
    }
    light = THEMES["light"]
    missing = required - set(light)
    assert not missing, f"missing theme tokens: {sorted(missing)}"
