"""Aerich inspection: applied + pending + migrations_dir resolution."""
from __future__ import annotations
import pathlib
import pytest

from tortoise_orm_studio.core import aerich


class TestMigrationsDir:
    def test_explicit_path_exists(self, tmp_path):
        d = tmp_path / "migrations"
        d.mkdir()
        assert aerich._find_migrations_dir(str(d)) == d

    def test_explicit_path_missing(self, tmp_path):
        assert aerich._find_migrations_dir(str(tmp_path / "nope")) is None

    def test_explicit_file_not_dir(self, tmp_path):
        f = tmp_path / "file.txt"
        f.write_text("x")
        assert aerich._find_migrations_dir(str(f)) is None

    def test_auto_detect_migrations(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)
        (tmp_path / "migrations").mkdir()
        assert aerich._find_migrations_dir(None) == pathlib.Path("migrations")

    def test_auto_detect_none(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)
        assert aerich._find_migrations_dir(None) is None


class TestPending:
    def _setup(self, tmp_path, applied, files):
        """Build migrations dir with {app: [versions]} and return pending."""
        for app, versions in files.items():
            d = tmp_path / app
            d.mkdir()
            for v in versions:
                (d / f"{v}.sql").write_text("-- mig")
        return aerich._pending(applied, tmp_path)

    def test_all_applied(self, tmp_path):
        pending = self._setup(
            tmp_path,
            applied=[{"app": "models", "version": "0"}],
            files={"models": ["0"]},
        )
        assert pending == []

    def test_one_pending(self, tmp_path):
        pending = self._setup(
            tmp_path,
            applied=[{"app": "models", "version": "0"}],
            files={"models": ["0", "1"]},
        )
        assert len(pending) == 1
        assert pending[0]["app"] == "models"
        assert pending[0]["version"] == "1"
        assert pending[0]["file"] == "1.sql"

    def test_all_pending_new_app(self, tmp_path):
        pending = self._setup(
            tmp_path,
            applied=[],
            files={"models": ["0", "1"]},
        )
        assert [p["version"] for p in pending] == ["0", "1"]

    def test_multiple_apps(self, tmp_path):
        pending = self._setup(
            tmp_path,
            applied=[{"app": "a", "version": "0"}],
            files={"a": ["0", "1"], "b": ["0"]},
        )
        assert {p["app"] for p in pending} == {"a", "b"}
        assert [p for p in pending if p["app"] == "a"][0]["version"] == "1"

    def test_ignores_non_sql_files(self, tmp_path):
        d = tmp_path / "models"
        d.mkdir()
        (d / "0.sql").write_text("--")
        (d / "notes.txt").write_text("x")
        pending = aerich._pending([], tmp_path)
        assert len(pending) == 1

    def test_ignores_files_at_root(self, tmp_path):
        (tmp_path / "stray.sql").write_text("--")
        pending = aerich._pending([], tmp_path)
        assert pending == []


async def test_inspect_no_aerich_table(tortoise_db):
    out = await aerich.inspect(None)
    assert out["available"] is False
    assert out["applied"] == []
    assert out["connection"] is None
    assert isinstance(out["pending"], list)


async def test_inspect_returns_pending_when_dir_provided(tortoise_db, tmp_path):
    app_dir = tmp_path / "models"
    app_dir.mkdir()
    (app_dir / "0.sql").write_text("-- mig")
    out = await aerich.inspect(str(tmp_path))
    assert out["migrations_dir"] is not None
    assert len(out["pending"]) == 1
    assert out["pending"][0]["app"] == "models"
    assert out["pending"][0]["version"] == "0"


async def test_inspect_bad_migrations_dir_ignored(tortoise_db):
    out = await aerich.inspect("/nonexistent/path/xyz")
    assert out["migrations_dir"] is None
    assert out["pending"] == []
