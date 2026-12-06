"""Version, changelog and dependency pin must never drift apart.

The repo shipped with ``__version__ = "0.1.1"`` while the code was at 0.3.x,
and with a ``tortoise-orm<1.0`` cap that excluded the 1.1.9 release the suite
actually passes on. Both are release-blocking, so they are checked here.
"""
from __future__ import annotations

import pathlib
import re
from importlib import metadata

import pytest

import tortoise_orm_studio

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHANGELOG = ROOT / "CHANGELOG.md"
PYPROJECT = ROOT / "pyproject.toml"


def test_version_is_a_release_number():
    """Any semver is fine, but it must be a real release, not a placeholder."""
    v = tortoise_orm_studio.__version__
    assert re.fullmatch(r"\d+\.\d+\.\d+", v), f"invalid release version: {v!r}"
    assert v != "0.1.1", "the stale placeholder version was never synced"


def test_changelog_top_entry_matches_package_version():
    text = CHANGELOG.read_text(encoding="utf-8")
    entries = re.findall(r"^##\s+(\d+\.\d+\.\d+)\s*$", text, flags=re.M)
    assert entries, "no version headings in CHANGELOG.md"
    assert entries[0] == tortoise_orm_studio.__version__, (
        f"CHANGELOG top entry {entries[0]} != __version__ {tortoise_orm_studio.__version__}"
    )


def test_changelog_versions_are_descending_and_unique():
    text = CHANGELOG.read_text(encoding="utf-8")
    entries = re.findall(r"^##\s+(\d+\.\d+\.\d+)\s*$", text, flags=re.M)
    parsed = [tuple(int(x) for x in e.split(".")) for e in entries]
    assert parsed == sorted(parsed, reverse=True), f"CHANGELOG versions not descending: {entries}"
    assert len(parsed) == len(set(parsed)), f"duplicate CHANGELOG versions: {entries}"


def test_pyproject_uses_dynamic_version_from_package():
    text = PYPROJECT.read_text(encoding="utf-8")
    assert "dynamic = [\"version\"]" in text
    assert "[tool.hatch.version]" in text
    assert "path = \"src/tortoise_orm_studio/__init__.py\"" in text


def test_tortoise_pin_admits_the_tested_1_1_9_release():
    """1.1.9 is the version CI tests against; the pin must not exclude it."""
    text = PYPROJECT.read_text(encoding="utf-8")
    m = re.search(r'^dependencies\s*=\s*\[.*?"tortoise-orm([^"]*)"', text, flags=re.M)
    assert m, "no tortoise-orm dependency in pyproject.toml [dependencies]"
    spec = m.group(1)
    from packaging.specifiers import SpecifierSet
    from packaging.version import Version
    assert Version("1.1.9") in SpecifierSet(spec), (
        f"tortoise-orm{spec} excludes 1.1.9, which the suite passes on"
    )
    # And it must still allow the older 0.21 line (the documented minimum).
    assert Version("0.21.0") in SpecifierSet(spec)


def test_installed_metadata_version_matches_source():
    """After `pip install -e .`, importlib metadata must agree with the source."""
    try:
        dist = metadata.version("tortoise-orm-studio")
    except metadata.PackageNotFoundError:
        pytest.skip("package not installed in this environment")
    assert dist == tortoise_orm_studio.__version__
