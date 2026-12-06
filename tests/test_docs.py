"""The static docs site is a shipped artifact: keep it current and complete.

``scripts/build_docs.py --check`` fails when committed HTML is stale, so a
source edit can never silently leave the site behind. These tests also pin the
page set and validate the generated markup without a browser.
"""
from __future__ import annotations

import pathlib
import subprocess
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SITE = DOCS / "site"
PAGES = ["index", "install", "configuration", "api", "plugins",
         "i18n", "accessibility", "security"]


def test_docs_output_is_current():
    """Committed HTML must match a fresh build from the Markdown sources."""
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_docs.py"), "--check"],
        cwd=ROOT, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize("page", PAGES)
def test_generated_page_is_complete(page):
    html = (SITE / f"{page}.html").read_text(encoding="utf-8")
    assert html.startswith("<!doctype html>")
    assert '<meta name="viewport"' in html
    assert '<link rel="stylesheet" href="site.css">' in html
    assert '<nav aria-label="Documentation">' in html
    assert "<main>" in html and "</main>" in html
    assert "Version 1.0.0" in html
    # Every page links to every other page in the sidebar.
    for other in PAGES:
        assert f'href="{other}.html"' in html, f"{page} is missing a link to {other}"


@pytest.mark.parametrize("page", PAGES)
def test_markdown_source_exists(page):
    source = (DOCS / f"{page}.md").read_text(encoding="utf-8")
    assert source.lstrip().startswith("# "), f"{page}.md has no title"


def test_docs_cover_new_v090_features():
    """The release features must be documented, not just coded."""
    all_md = "\n".join(
        (DOCS / f"{page}.md").read_text(encoding="utf-8") for page in PAGES
    )
    for term in ("StudioPlugin", "PluginRoute", "locale", "axe-core",
                 "POST /api/v1/batch", "read_only", "CSP", "ai_filter"):
        assert term in all_md, f"docs never mention {term!r}"


def test_no_absolute_local_links_in_generated_html():
    for page in PAGES:
        html = (SITE / f"{page}.html").read_text(encoding="utf-8")
        assert 'href="/' not in html, f"{page}.html has a non-static absolute link"
