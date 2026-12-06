from __future__ import annotations

from tests.models import Author, Book
from tortoise_orm_studio.core.config import ModelConfig, StudioConfig


class TestStudioConfigDefaults:
    def test_defaults(self):
        c = StudioConfig()
        assert c.read_only is True
        assert c.auth is None
        assert c.allow_remote is False
        assert c.allow_models is None
        assert c.deny_models == set()
        assert c.default_page_size == 25
        assert c.max_page_size == 200
        assert c.max_export_rows == 10000
        assert c.max_bulk == 500
        assert c.audit is None
        assert c.model_cfg == {}


class TestIsAllowed:
    def test_default_allows_everything(self):
        assert StudioConfig().is_allowed("models.Author") is True

    def test_allow_list(self):
        c = StudioConfig(allow_models={"models.Author"})
        assert c.is_allowed("models.Author") is True
        assert c.is_allowed("models.Book") is False

    def test_deny_list(self):
        c = StudioConfig(deny_models={"models.Book"})
        assert c.is_allowed("models.Author") is True
        assert c.is_allowed("models.Book") is False

    def test_deny_wins_over_allow(self):
        c = StudioConfig(allow_models={"models.Author", "models.Book"},
                         deny_models={"models.Book"})
        assert c.is_allowed("models.Author") is True
        assert c.is_allowed("models.Book") is False


class TestCfgFor:
    def test_default(self):
        cfg = StudioConfig().cfg_for(Author)
        assert isinstance(cfg, ModelConfig)
        assert cfg.list_display is None
        assert cfg.search_fields is None
        assert cfg.readonly_fields == []
        assert cfg.exclude == []

    def test_registered(self):
        c = StudioConfig()
        c.model_cfg[Author] = ModelConfig(list_display=["id", "name"])
        assert c.cfg_for(Author).list_display == ["id", "name"]
        assert c.cfg_for(Book).list_display is None
