from __future__ import annotations

import pytest

from tests.models import Author
from tortoise_orm_studio import Studio, StudioRequest
from tortoise_orm_studio.adapters import registry
from tortoise_orm_studio.adapters.asgi import StudioASGI
from tortoise_orm_studio.core.config import ModelConfig


class TestDefaults:
    def test_read_only_by_default(self):
        assert Studio().config.read_only is True

    def test_no_auth_by_default(self):
        assert Studio().config.auth is None

    def test_allow_remote_false(self):
        assert Studio().config.allow_remote is False


class TestRegister:
    def test_chainable(self):
        s = Studio()
        out = s.register(Author, list_display=["id", "name"])
        assert out is s

    def test_stores_config(self):
        s = Studio().register(Author, list_display=["id"], search_fields=["name"],
                              exclude=["password_hash"], readonly_fields=["email"])
        cfg = s.config.cfg_for(Author)
        assert isinstance(cfg, ModelConfig)
        assert cfg.list_display == ["id"]
        assert cfg.search_fields == ["name"]
        assert cfg.exclude == ["password_hash"]
        assert cfg.readonly_fields == ["email"]

    def test_limits_passed_through(self):
        s = Studio(default_page_size=10, max_page_size=50, max_bulk=100)
        assert s.config.default_page_size == 10
        assert s.config.max_page_size == 50
        assert s.config.max_bulk == 100


class TestFacade:
    async def test_handle_delegates(self, tortoise_db):
        s = Studio()
        r = await s.handle(StudioRequest(method="GET", path="/api/health", client="127.0.0.1"))
        assert r.status == 200

    def test_asgi_returns_studio_asgi(self):
        s = Studio()
        assert isinstance(s.asgi(), StudioASGI)

    def test_asgi_with_config(self):
        s = Studio()
        cfg = {"connections": {"default": "sqlite://:memory:"}, "apps": {}}
        app = s.asgi(tortoise_config=cfg)
        assert app.tortoise_config is cfg


class TestMount:
    def test_mount_calls_registered_installer(self):
        calls = []
        def fake_installer(app, studio, **kw):
            calls.append((app, studio, kw))
        registry.register("test-mount-fw", fake_installer)
        s = Studio()
        s.mount("MY_APP", "test-mount-fw", prefix="/studio")
        assert len(calls) == 1
        assert calls[0][0] == "MY_APP"
        assert calls[0][2] == {"prefix": "/studio"}

    def test_mount_unknown_raises(self):
        with pytest.raises(LookupError):
            Studio().mount("APP", "nonexistent-framework-xyz")
