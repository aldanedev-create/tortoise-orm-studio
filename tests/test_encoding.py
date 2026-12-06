"""All text in the repository must be clean UTF-8 without BOMs or U+FFFD.

A BOM before ``// @ts-check`` made ``tsc`` silently skip four JS files, and a
CP1252 em dash left in ``app.css`` made the stylesheet invalid UTF-8. Both
classes of bug are invisible in a diff, so they get an explicit gate.
"""
from __future__ import annotations

import pathlib
import subprocess

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent

#: Extensions that are always text in this repository.
TEXT_SUFFIXES = {
    ".py", ".js", ".ts", ".css", ".html", ".md", ".txt", ".json", ".toml",
    ".yml", ".yaml", ".sh", ".d.ts",
}
#: Filenames without a suffix that are still text.
TEXT_NAMES = {"LICENSE", "Makefile", "Dockerfile"}


def tracked_files() -> list[pathlib.Path]:
    out = subprocess.run(
        ["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True
    ).stdout.decode("utf-8").split("\0")
    return [ROOT / p for p in out if p]


def is_text(path: pathlib.Path) -> bool:
    if path.name in TEXT_NAMES:
        return True
    return path.suffix in TEXT_SUFFIXES


def text_files() -> list[pathlib.Path]:
    return [p for p in tracked_files() if is_text(p) and p.is_file()]


def test_there_are_text_files_to_check():
    assert len(text_files()) >= 50


@pytest.mark.parametrize("path", text_files(), ids=lambda p: str(p.relative_to(ROOT)))
def test_valid_utf8(path):
    raw = path.read_bytes()
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        pytest.fail(f"{path} is not valid UTF-8: {exc}")


@pytest.mark.parametrize("path", text_files(), ids=lambda p: str(p.relative_to(ROOT)))
def test_no_bom(path):
    assert not path.read_bytes().startswith(b"\xef\xbb\xbf"), (
        f"{path} has a UTF-8 BOM (breaks '// @ts-check' detection and strict CSP parsers)"
    )


@pytest.mark.parametrize("path", text_files(), ids=lambda p: str(p.relative_to(ROOT)))
def test_no_replacement_character(path):
    text = path.read_text(encoding="utf-8")
    assert "\ufffd" not in text, f"{path} contains U+FFFD (mojibake); fix the source, not the test"


@pytest.mark.parametrize("path", text_files(), ids=lambda p: str(p.relative_to(ROOT)))
def test_no_crlf(path):
    assert b"\r\n" not in path.read_bytes(), f"{path} has CRLF line endings; use LF"


@pytest.mark.parametrize("path", text_files(), ids=lambda p: str(p.relative_to(ROOT)))
def test_ends_with_newline(path):
    raw = path.read_bytes()
    assert raw.endswith(b"\n"), f"{path} has no trailing newline"
