#!/usr/bin/env python
"""
Release helper for tortoise-orm-studio.

Usage:
    python publish.py --dry-run              # preview only, no changes
    python publish.py                        # patch bump, commit, tag, push
    python publish.py --bump minor           # 0.1.1 -> 0.2.0
    python publish.py --bump major           # 0.1.1 -> 1.0.0
    python publish.py --version 0.2.0        # explicit version

What it does:
    1. Reads __version__ from src/tortoise_orm_studio/__init__.py
    2. Computes the new version (from --version or --bump)
    3. Updates __init__.py and appends a dated entry to CHANGELOG.md
    4. Runs the full test suite
    5. Builds sdist + wheel, runs twine check
    6. Commits, tags vX.Y.Z, pushes branch + tag
    7. GitHub Actions release.yml publishes to PyPI via Trusted Publishing

Requires:
    pip install build twine pytest
    Clean working tree (git status has no uncommitted changes)
    Remote 'origin' configured and reachable
"""
from __future__ import annotations

import argparse
import datetime as dt
import pathlib
import re
import subprocess
import sys


ROOT = pathlib.Path(__file__).resolve().parent
INIT = ROOT / "src" / "tortoise_orm_studio" / "__init__.py"
CHANGELOG = ROOT / "CHANGELOG.md"
DIST = ROOT / "dist"

VERSION_RE = re.compile(r'__version__\s*=\s*"([^"]+)"')


# ───────────────────────── helpers ─────────────────────────

def run(cmd: list[str], *, capture: bool = False) -> str:
    """Run a command, echo it, return stdout (empty when capture=False)."""
    print(f"  $ {' '.join(cmd)}")
    if capture:
        out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        if out.returncode != 0:
            print(out.stdout)
            print(out.stderr, file=sys.stderr)
            sys.exit(f"FAILED: {' '.join(cmd)}")
        return out.stdout.strip()
    rc = subprocess.run(cmd, cwd=ROOT).returncode
    if rc != 0:
        sys.exit(f"FAILED: {' '.join(cmd)}")
    return ""


def read_version() -> str:
    text = INIT.read_text(encoding="utf-8")
    m = VERSION_RE.search(text)
    if not m:
        sys.exit(f"Could not find __version__ in {INIT}")
    return m.group(1)


def bump(version: str, part: str) -> str:
    major, minor, patch = (int(x) for x in version.split("."))
    if part == "major":
        return f"{major + 1}.0.0"
    if part == "minor":
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def write_version(new: str) -> None:
    text = INIT.read_text(encoding="utf-8")
    text = VERSION_RE.sub(f'__version__ = "{new}"', text)
    INIT.write_text(text, encoding="utf-8")


def update_changelog(new: str) -> None:
    if not CHANGELOG.exists():
        CHANGELOG.write_text("# Changelog\n", encoding="utf-8")
    text = CHANGELOG.read_text(encoding="utf-8")
    today = dt.date.today().isoformat()
    marker = "# Changelog\n"
    entry = f"# Changelog\n\n## {new} — {today}\n- TODO: describe the release\n"
    if marker in text:
        text = text.replace(marker, entry, 1)
    else:
        text = entry + "\n" + text
    CHANGELOG.write_text(text, encoding="utf-8")


def git(*args: str, capture: bool = False) -> str:
    return run(["git", *args], capture=capture)


def ensure_clean_tree() -> None:
    status = git("status", "--porcelain", capture=True)
    if status:
        print("Uncommitted changes detected:\n")
        print(status)
        sys.exit("\nCommit or stash them before running publish.py (or use --dry-run).")


def tag_exists(tag: str) -> bool:
    out = git("tag", "--list", tag, capture=True)
    return bool(out)


# ───────────────────────── main flow ─────────────────────────

def main() -> None:
    ap = argparse.ArgumentParser(description="Publish a new tortoise-orm-studio release.")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--version", help="Explicit new version (e.g. 0.2.0)")
    g.add_argument("--bump", choices=["major", "minor", "patch"], default="patch",
                   help="Bump part of the current version (default: patch)")
    ap.add_argument("--dry-run", action="store_true", help="Preview actions only, no changes")
    ap.add_argument("--skip-tests", action="store_true", help="Skip pytest (not recommended)")
    ap.add_argument("--skip-push", action="store_true", help="Commit + tag locally, don't push")
    args = ap.parse_args()

    old = read_version()
    new = args.version or bump(old, args.bump)

    print("─" * 60)
    print(f"  tortoise-orm-studio publish")
    print(f"  {old} → {new}{'   (DRY RUN)' if args.dry_run else ''}")
    print("─" * 60)

    if new == old:
        sys.exit(f"New version {new} equals current version {old}")

    tag = f"v{new}"

    # ── preflight ──
    print("\n[preflight]")
    if not args.dry_run:
        ensure_clean_tree()
    if tag_exists(tag):
        sys.exit(f"Tag {tag} already exists")

    # ── version bump ──
    print(f"\n[1/5] bump version ({old} → {new})")
    if args.dry_run:
        print(f"  would edit {INIT.relative_to(ROOT)}")
        print(f"  would prepend CHANGELOG entry for {new}")
    else:
        write_version(new)
        update_changelog(new)
        print(f"  {INIT.relative_to(ROOT)} updated")
        print(f"  {CHANGELOG.relative_to(ROOT)} updated")

    # ── tests ──
        # ── tests ──
    print(f"\n[2/5] test suite")
    if args.skip_tests:
        print("  skipped (--skip-tests)")
    else:
        run([sys.executable, "-m", "pytest", "-q"])

    js_dir = ROOT / "tests" / "js"
    node_modules = js_dir / "node_modules"
    if node_modules.exists():
        print("  [js] running JS tests")
        run(["npm", "test", "--prefix", str(js_dir)])
    else:
        print("  [js] skipped (no node_modules — run `cd tests/js && npm install`)")

    if args.dry_run:
        print("\n[dry-run] stopping before build/commit/tag/push")
        print(f"  to apply:  python publish.py --version {new}")
        return

    # ── build ──
    print(f"\n[3/5] build sdist + wheel")
    if DIST.exists():
        for f in DIST.iterdir():
            f.unlink()
    run([sys.executable, "-m", "build"])
    run([sys.executable, "-m", "twine", "check", *[str(p) for p in DIST.iterdir()]])

    # ── commit + tag ──
    print(f"\n[4/5] commit + tag {tag}")
    git("add", "pyproject.toml", "CHANGELOG.md",
        str(INIT.relative_to(ROOT)))
    git("commit", "-m", f"release: {new}")
    git("tag", "-a", tag, "-m", f"release {new}")

    # ── push ──
    if args.skip_push:
        print(f"\n[5/5] push skipped (--skip-push). To push:  git push && git push origin {tag}")
        return

    print(f"\n[5/5] push branch + tag")
    git("push")
    git("push", "origin", tag)

    print("\n" + "─" * 60)
    print(f"  Done. GitHub Actions will publish {new} to PyPI.")
    print(f"  Watch: https://github.com/aldanedev-create/tortoise-orm-studio/actions")
    print(f"  Verify: pip install --upgrade --no-cache-dir tortoise-orm-studio=={new}")
    print("─" * 60)


if __name__ == "__main__":
    main()
