from __future__ import annotations

import pytest

from tortoise_orm_studio import cli

uvicorn = pytest.importorskip("uvicorn")


class TestLoadConfig:
    def test_dotted_path(self):
        cfg = cli.load_config("tests._cli_settings.TORTOISE_ORM")
        assert "connections" in cfg

    def test_colon_form(self):
        cfg = cli.load_config("tests:_cli_settings.TORTOISE_ORM")
        assert "connections" in cfg


class TestMainSafety:
    def test_non_local_host_requires_password(self):
        with pytest.raises(SystemExit):
            cli.main(["--config", "tests._cli_settings.TORTOISE_ORM",
                      "--host", "0.0.0.0"])

    def test_non_local_with_password_ok(self, monkeypatch):
        started = []
        monkeypatch.setattr(uvicorn, "run", lambda *a, **k: started.append(True))
        cli.main(["--config", "tests._cli_settings.TORTOISE_ORM",
                  "--host", "0.0.0.0", "--password", "pw"])
        assert started == [True]


class TestMainReadOnly:
    def test_default_read_only(self, monkeypatch):
        studio_seen = []
        def fake_run(app, host, port):
            studio_seen.append(app.studio.config.read_only)
        monkeypatch.setattr(uvicorn, "run", fake_run)
        cli.main(["--config", "tests._cli_settings.TORTOISE_ORM"])
        assert studio_seen == [True]

    def test_write_flag_flips(self, monkeypatch):
        studio_seen = []
        def fake_run(app, host, port):
            studio_seen.append(app.studio.config.read_only)
        monkeypatch.setattr(uvicorn, "run", fake_run)
        cli.main(["--config", "tests._cli_settings.TORTOISE_ORM", "--write"])
        assert studio_seen == [False]


class TestMainDefaults:
    def test_default_host_port(self, monkeypatch):
        seen = {}
        def fake_run(app, host, port):
            seen["host"] = host
            seen["port"] = port
        monkeypatch.setattr(uvicorn, "run", fake_run)
        cli.main(["--config", "tests._cli_settings.TORTOISE_ORM"])
        assert seen == {"host": "127.0.0.1", "port": 5555}
