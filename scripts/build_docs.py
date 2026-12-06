"""Build the static docs site from the Markdown sources in docs/.

Usage: python scripts/build_docs.py [--check]

The site is plain HTML + CSS with no JavaScript and no external assets, so it
can be opened from disk or hosted on any static file server. ``--check``
rebuilds into a temporary directory and fails if the committed output is stale.
"""
from __future__ import annotations

import argparse
import pathlib
import shutil
import tempfile

import markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
OUT = DOCS / "site"

PAGES = [
    ("index.md", "Overview", "index.html"),
    ("install.md", "Install & mount", "install.html"),
    ("configuration.md", "Configuration", "configuration.html"),
    ("api.md", "HTTP API", "api.html"),
    ("plugins.md", "Plugins", "plugins.html"),
    ("i18n.md", "Localization", "i18n.html"),
    ("accessibility.md", "Accessibility", "accessibility.html"),
    ("security.md", "Security", "security.html"),
]

CSS = """\
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1f23;--mut:#4f5864;--line:#d6dae0;--accent:#1d4ed8;--soft:#f7f8f9}
@media(prefers-color-scheme:dark){:root{--bg:#111417;--fg:#e8ebee;--mut:#a3adb8;--line:#333a42;--accent:#7aa2ff;--soft:#171b1f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{display:grid;grid-template-columns:220px minmax(0,760px);gap:48px;max-width:1120px;margin:0 auto;padding:32px 24px}
nav{position:sticky;top:32px;align-self:start}nav strong{display:block;margin-bottom:12px}
nav a{display:block;padding:4px 0;color:var(--accent);text-decoration:none}nav a:hover{text-decoration:underline}
main{min-width:0}h1{font-size:2rem;line-height:1.2}h2{margin-top:2rem;border-bottom:1px solid var(--line);padding-bottom:.3rem}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}code{background:var(--soft);padding:1px 5px;border-radius:4px}
pre{background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:16px;overflow-x:auto}pre code{background:none;padding:0}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid var(--line);text-align:left;padding:8px;vertical-align:top}
blockquote{border-left:4px solid var(--accent);margin:1rem 0;padding:.2rem 1rem;color:var(--mut)}
footer{margin-top:3rem;border-top:1px solid var(--line);padding-top:1rem;color:var(--mut);font-size:.9rem}
@media(max-width:760px){.wrap{grid-template-columns:1fr;gap:16px}nav{position:static}}
"""


def render(target: pathlib.Path, active: str) -> str:
    source = (DOCS / active).read_text(encoding="utf-8")
    body = markdown.markdown(source, extensions=["tables", "fenced_code"])
    links = "\n".join(
        f'      <a href="{out}"{" aria-current=page" if out == target.name else ""}>{title}</a>'
        for _, title, out in PAGES
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{target.stem.replace('-', ' ').title()} — tortoise-orm-studio docs</title>
<link rel="stylesheet" href="site.css">
</head>
<body>
<div class="wrap">
  <nav aria-label="Documentation">
    <strong>tortoise-orm-studio</strong>
{links}
  </nav>
  <main>
{body}
    <footer>Version 1.0.0 · MIT · Unofficial; not affiliated with Tortoise ORM or Prisma.</footer>
  </main>
</div>
</body>
</html>
"""


def build(out_dir: pathlib.Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    for source, _title, name in PAGES:
        (out_dir / name).write_text(render(out_dir / name, source), encoding="utf-8")
    (out_dir / "site.css").write_text(CSS, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify committed output is current")
    args = parser.parse_args()
    if not args.check:
        build(OUT)
        print(f"built {len(PAGES)} pages into {OUT}")
        return
    with tempfile.TemporaryDirectory() as tmp:
        build(pathlib.Path(tmp))
        stale = [name for _s, _t, name in PAGES
                 if not (OUT / name).exists() or (OUT / name).read_bytes() != (pathlib.Path(tmp) / name).read_bytes()]
        if not (OUT / "site.css").exists() or (OUT / "site.css").read_bytes() != (pathlib.Path(tmp) / "site.css").read_bytes():
            stale.append("site.css")
    if stale:
        raise SystemExit("stale docs output: " + ", ".join(stale) + " (run python scripts/build_docs.py)")
    print("docs are current")


if __name__ == "__main__":
    main()
