"""v0.9.0 i18n: server metadata, bundled assets and locale switching."""
from __future__ import annotations

import httpx
import pytest
from tortoise import connections

from tortoise_orm_studio import Studio
from tortoise_orm_studio.core.i18n import DEFAULT_LOCALE, LOCALES, normalize_locale
from tortoise_orm_studio.core.manifest import MANIFEST


class TestLocaleConfig:
    def test_default_locale(self):
        assert Studio().config.locale == DEFAULT_LOCALE

    def test_normalises_case_and_separator(self):
        assert Studio(locale="ZH_cn").config.locale == "zh-CN"

    def test_unknown_locale_falls_back_to_english(self):
        assert Studio(locale="klingon").config.locale == "en"

    def test_helper(self):
        assert normalize_locale("EN") == "en"
        assert normalize_locale(" zh-cn ") == "zh-CN"
        assert normalize_locale("") == "en"
        assert LOCALES == ("en", "zh-CN")


class TestSchema:
    async def test_schema_advertises_locales(self, tortoise_db):
        studio = Studio(locale="zh-CN")
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=studio.asgi()),
                                     base_url="http://127.0.0.1") as client:
            resp = await client.get("/api/v1/schema")
        await connections.close_all()
        assert resp.status_code == 200
        data = resp.json()
        assert data["locale"] == "zh-CN"
        assert data["locales"] == list(LOCALES)


class TestAssets:
    @pytest.mark.parametrize("url", ["/static/i18n.js", "/static/i18n.en.js", "/static/i18n.zh-CN.js"])
    def test_locale_assets_are_served(self, url):
        asset = MANIFEST.read(url)
        assert asset is not None
        assert asset[0].content_type.startswith("text/javascript")
        assert b"eval(" not in asset[1]

    def test_index_loads_runtime_before_dictionaries_and_app(self):
        entry = MANIFEST.read("/")
        assert entry is not None
        html = entry[1].decode("utf-8")
        order = [html.index("static/" + name) for name in
                 ("i18n.js", "i18n.en.js", "i18n.zh-CN.js", "app.js", "alpine.min.js")]
        assert order == sorted(order)
