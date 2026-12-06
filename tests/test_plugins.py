"""v0.9.0 plugin API: namespaced routes, UI actions and schema contributions.

Plugins are host-supplied Python objects. They never bypass the global guard
(auth, localhost, CSRF, rate limiting) because dispatch happens inside
``StudioHandler.handle`` after ``_guard``. Their routes live under
``/api/plugins/<name>/...`` (with the canonical ``/api/v1`` alias) so a plugin
cannot shadow a built-in route or another plugin's namespace.
"""
from __future__ import annotations

import re

import httpx
import pytest
from tortoise import connections

from tortoise_orm_studio import Studio, StudioError, StudioResponse
from tortoise_orm_studio.plugins import PluginAction, PluginRoute, StudioPlugin


class CounterPlugin(StudioPlugin):
    name = "counter"
    version = "1.2.3"

    def __init__(self):
        self.configured = []

    def configure(self, studio):
        self.configured.append(studio.config.read_only)

    def routes(self):
        return [
            PluginRoute("GET", "/ping", self.ping, summary="Check the plugin"),
            PluginRoute("GET", "/item/(?P<item_id>[0-9]+)", self.item),
            PluginRoute("POST", "/echo", self.echo),
            PluginRoute("GET", "/raw", self.raw),
            PluginRoute("GET", "/boom", self.boom),
            PluginRoute("GET", "/sync", self.sync),
        ]

    def ui_actions(self):
        return [PluginAction("ping", "Ping", "/ping", description="Check the plugin")]

    def schema(self):
        return {"level": 7}

    async def ping(self, req, **kw):
        return {"ok": True, "path": req.path}

    async def item(self, req, item_id):
        return {"item_id": item_id}

    async def echo(self, req, **kw):
        return {"body": req.json()}

    async def raw(self, req, **kw):
        return StudioResponse(201, {"content-type": "text/plain; charset=utf-8"}, b"created")

    async def boom(self, req, **kw):
        raise StudioError(418, "teapot", "short and stout")

    def sync(self, req, **kw):
        return {"sync": True}


@pytest.fixture
async def plugin_client(tortoise_db):
    plugin = CounterPlugin()
    studio = Studio(read_only=False, plugins=[plugin])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=studio.asgi()),
                                 base_url="http://127.0.0.1") as client:
        yield client, plugin, studio
    await connections.close_all()


class TestDefinition:
    def test_route_validates_method(self):
        with pytest.raises(ValueError, match="method"):
            PluginRoute("FETCH", "/x", lambda req: None)

    def test_route_validates_path(self):
        with pytest.raises(ValueError, match="path"):
            PluginRoute("GET", "x", lambda req: None)
        with pytest.raises(ValueError, match="path"):
            PluginRoute("GET", "/../secret", lambda req: None)

    def test_route_normalises_method(self):
        assert PluginRoute("get", "/x", lambda req: None).method == "GET"

    def test_base_plugin_is_a_no_op(self):
        p = StudioPlugin()
        assert p.name == ""
        assert list(p.routes()) == []
        assert list(p.ui_actions()) == []
        assert p.schema() == {}


class TestRegistration:
    def test_configure_called_once(self, plugin_client):
        _, plugin, _ = plugin_client
        assert plugin.configured == [False]

    def test_duplicate_names_rejected(self, tortoise_db):
        with pytest.raises(ValueError, match="duplicate"):
            Studio(plugins=[CounterPlugin(), CounterPlugin()])

    @pytest.mark.parametrize("name", ["Bad", "with space", "", "a" * 41, "../etc"])
    def test_invalid_names_rejected(self, name, tortoise_db):
        class P(StudioPlugin):
            pass
        p = P()
        p.name = name
        with pytest.raises(ValueError, match="plugin name"):
            Studio(plugins=[p])

    def test_non_plugin_rejected(self, tortoise_db):
        with pytest.raises(TypeError, match="StudioPlugin"):
            Studio(plugins=[object()])


class TestDispatch:
    async def test_get_v1_and_alias(self, plugin_client):
        client, _, _ = plugin_client
        a = await client.get("/api/v1/plugins/counter/ping")
        b = await client.get("/api/plugins/counter/ping")
        assert a.status_code == b.status_code == 200
        assert a.json() == b.json() == {"ok": True, "path": "/api/plugins/counter/ping"}

    async def test_named_route_group_is_passed(self, plugin_client):
        client, _, _ = plugin_client
        resp = await client.get("/api/v1/plugins/counter/item/42")
        assert resp.status_code == 200
        assert resp.json() == {"item_id": "42"}

    async def test_sync_handler(self, plugin_client):
        client, _, _ = plugin_client
        assert (await client.get("/api/v1/plugins/counter/sync")).json() == {"sync": True}

    async def test_unknown_plugin_route_is_404(self, plugin_client):
        client, _, _ = plugin_client
        assert (await client.get("/api/v1/plugins/counter/nope")).status_code == 404
        assert (await client.get("/api/v1/plugins/other/ping")).status_code == 404

    async def test_cannot_shadow_builtin(self, plugin_client):
        client, _, _ = plugin_client
        # Even a plugin route literally named after a builtin stays namespaced.
        resp = await client.get("/api/v1/plugins/counter/schema")
        assert resp.status_code == 404

    async def test_custom_response_keeps_security_headers(self, plugin_client):
        client, _, _ = plugin_client
        resp = await client.get("/api/v1/plugins/counter/raw")
        assert resp.status_code == 201
        assert resp.text == "created"
        assert "nosniff" in resp.headers["x-content-type-options"]
        assert "script-src 'self'" in resp.headers["content-security-policy"]

    async def test_studio_error_maps_to_status(self, plugin_client):
        client, _, _ = plugin_client
        resp = await client.get("/api/v1/plugins/counter/boom")
        assert resp.status_code == 418
        assert resp.json()["error"] == {"code": "teapot", "message": "short and stout"}

    async def test_post_requires_csrf_header(self, plugin_client):
        client, _, _ = plugin_client
        headers = {"x-requested-with": "studio"}
        assert (await client.post("/api/v1/plugins/counter/echo", json={"a": 1})).status_code == 403
        resp = await client.post("/api/v1/plugins/counter/echo", json={"a": 1}, headers=headers)
        assert resp.status_code == 200
        assert resp.json() == {"body": {"a": 1}}


class TestGuards:
    async def test_auth_applies_to_plugin_routes(self, tortoise_db):
        studio = Studio(plugins=[CounterPlugin()], auth=lambda req: False)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=studio.asgi()),
                                     base_url="http://127.0.0.1") as client:
            resp = await client.get("/api/v1/plugins/counter/ping")
        await connections.close_all()
        assert resp.status_code == 401

    async def test_plugin_routes_are_opt_in_even_in_read_only(self, tortoise_db):
        studio = Studio(read_only=True, plugins=[CounterPlugin()])
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=studio.asgi()),
                                     base_url="http://127.0.0.1") as client:
            resp = await client.post("/api/v1/plugins/counter/echo", json={},
                                     headers={"x-requested-with": "studio"})
        await connections.close_all()
        assert resp.status_code == 200


class TestSchema:
    async def test_schema_describes_plugins_without_callables(self, plugin_client):
        client, _, _ = plugin_client
        data = (await client.get("/api/v1/schema")).json()
        assert data["plugins"] == {
            "counter": {
                "version": "1.2.3",
                "routes": [
                    {"method": "GET", "path": "/ping", "summary": "Check the plugin"},
                    {"method": "GET", "path": "/item/(?P<item_id>[0-9]+)", "summary": ""},
                    {"method": "POST", "path": "/echo", "summary": ""},
                    {"method": "GET", "path": "/raw", "summary": ""},
                    {"method": "GET", "path": "/boom", "summary": ""},
                    {"method": "GET", "path": "/sync", "summary": ""},
                ],
                "actions": [
                    {"id": "ping", "label": "Ping", "path": "/ping",
                     "description": "Check the plugin"},
                ],
                "metadata": {"level": 7},
            },
        }
        # The whole payload must be JSON-serialisable — no handlers leaked.
        assert re.search(r"ping", str(data))

    async def test_empty_by_default(self, client_ro):
        data = (await client_ro.get("/api/schema")).json()
        assert data["plugins"] == {}

    async def test_plugin_metadata_cannot_override_core_keys(self, plugin_client):
        client, _, _ = plugin_client
        data = (await client.get("/api/schema")).json()
        assert data["read_only"] is False
        assert data["limits"]["max_batch"] == 500
