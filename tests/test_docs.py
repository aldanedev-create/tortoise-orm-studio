"""The docs site is a static GitHub Pages artifact — keep it self-consistent.

These checks need no browser and no build step:

* every page in ``docs/nav.json`` exists and has frontmatter;
* every Markdown page under ``docs/`` is in nav (except the two documented
  non-page files: MERMAID_SPIKE.md and VENDOR.md);
* every internal link resolves to a real file;
* the CDN URLs in ``index.html`` are pinned, carry SRI, and are listed in VENDOR.md;
* ``llms.txt`` / ``llms-full.txt`` match a fresh generator run;
* the docs site is not bundled into the wheel or served by the app.
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
INDEX = DOCS / "index.html"
VENDOR = DOCS / "VENDOR.md"

# Non-page Markdown files that intentionally live in docs/ but not in nav.
NON_PAGES = {"MERMAID_SPIKE.md", "VENDOR.md"}


def _nav():
    return json.loads((DOCS / "nav.json").read_text(encoding="utf-8"))


def _pages():
    nav = _nav()
    out = []
    home = nav.get("home")
    if home:
        out.append(("Overview", home["title"], home["file"]))
    for section in nav["sections"]:
        for page in section["pages"]:
            out.append((section["title"], page["title"], page["file"]))
    return out


def test_every_nav_entry_exists_with_frontmatter():
    for _section, _title, file in _pages():
        path = DOCS / file
        assert path.is_file(), f"nav.json references missing file: {file}"
        text = path.read_text(encoding="utf-8")
        assert text.startswith("---\n"), f"{file} has no frontmatter"
        head = text.split("\n---", 2)[0]
        assert re.search(r"^title:\s*\S", head, flags=re.M), f"{file} has no title"
        assert re.search(r"^description:\s*\S", head, flags=re.M), f"{file} has no description"


def test_every_page_is_in_nav():
    nav_files = {file for _s, _t, file in _pages()}
    on_disk = {str(p.relative_to(DOCS)) for p in DOCS.rglob("*.md")}
    extra = on_disk - nav_files - NON_PAGES
    assert not extra, f"Markdown pages not in nav.json: {sorted(extra)}"


def test_no_duplicate_nav_entries():
    files = [f for _s, _t, f in _pages()]
    assert len(files) == len(set(files)), "duplicate file in nav.json"


def test_internal_links_resolve():
    broken = []
    for page in DOCS.rglob("*.md"):
        text = page.read_text(encoding="utf-8")
        for match in re.finditer(r"\[[^\]]*\]\(([^)]+)\)", text):
            target = match.group(1).split("#")[0]
            if not target or target.startswith(("http://", "https://", "//", "mailto:")):
                continue
            if not (page.parent / target).resolve().exists():
                broken.append(f"{page.relative_to(DOCS)}: {target}")
    assert not broken, "broken internal links: " + "; ".join(broken)


def test_llms_outputs_are_current():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_llms.py"), "--check"],
        cwd=ROOT, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def _cdn_scripts():
    html = INDEX.read_text(encoding="utf-8")
    return re.findall(r'<script[^>]*\bsrc="(https://[^"]+)"([^>]*)>', html)


def test_all_cdn_scripts_are_pinned_and_have_sri():
    scripts = _cdn_scripts()
    assert scripts, "no CDN scripts found in index.html"
    for url, attrs in scripts:
        assert ("@" in url or re.search(r"/\d+\.\d+\.\d+/", url)), f"unpinned CDN URL: {url}"
        assert 'integrity="sha384-' in attrs, f"missing SRI hash: {url}"
        assert 'crossorigin="anonymous"' in attrs, f"missing crossorigin: {url}"


def test_vendor_lists_every_cdn_url():
    vendor = VENDOR.read_text(encoding="utf-8")
    for url, _attrs in _cdn_scripts():
        assert f"`{url}`" in vendor, f"VENDOR.md does not list {url}"


def test_docs_site_csp_is_strict():
    html = INDEX.read_text(encoding="utf-8")
    m = re.search(r'http-equiv="Content-Security-Policy"\s+content="([^"]+)"', html)
    assert m, "index.html has no CSP meta tag"
    csp = m.group(1)
    assert "script-src 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net" in csp
    assert "style-src 'self'" in csp
    assert "unsafe-inline" not in csp and "unsafe-eval" not in csp


def test_docs_not_bundled_in_wheel_or_served_by_app():
    manifest = (ROOT / "src" / "tortoise_orm_studio" / "core" / "manifest.py").read_text(encoding="utf-8")
    for name in ('" nav.json "', '" llms-full.txt "', '" site.css "', '" docs/index.html "', '" hero.js "'):
        assert name.strip('"') not in manifest, f"docs file {name} leaked into the app manifest"


def test_static_shell_files_exist():
    for name in ("index.html", "404.html", "nav.json", "site.css", "theme-init.js",
                 "app.js", "hero.js", "VENDOR.md", "favicon.svg", ".nojekyll",
                 "robots.txt", "llms.txt", "llms-full.txt"):
        assert (DOCS / name).is_file(), f"missing docs shell file: {name}"
