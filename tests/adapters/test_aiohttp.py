from __future__ import annotations

import pytest

aiohttp = pytest.importorskip("aiohttp")
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from tortoise_orm_studio import Studio
from tortoise_orm_studio.adapters.aiohttp_adapter import AiohttpAdapter
from tortoise_orm_studio.core.http import StudioResponse


def test_to_response():
    a = AiohttpAdapter(Studio(), "/studio")
    r = a.to_response(StudioResponse(201, {"content-type": "text/plain"}, b"hi"))
    assert r.status == 201
    assert r.body == b"hi"
    assert r.headers["content-type"] == "text/plain"


async def test_end_to_end_health(tortoise_db):
    app = web.Application()
    Studio(read_only=False).mount(app, "aiohttp", prefix="/studio")
    async with TestClient(TestServer(app)) as client:
        r = await client.get("/studio/api/health")
        assert r.status == 200
        assert (await r.json())["ok"] is True


async def test_end_to_end_root_redirect(tortoise_db):
    app = web.Application()
    Studio().mount(app, "aiohttp", prefix="/studio")
    async with TestClient(TestServer(app)) as client:
        r = await client.get("/studio", allow_redirects=False)
        assert r.status == 302
        assert r.headers["location"].endswith("/studio/")


async def test_end_to_end_root_serves_html(tortoise_db):
    app = web.Application()
    Studio().mount(app, "aiohttp", prefix="/studio")
    async with TestClient(TestServer(app)) as client:
        r = await client.get("/studio/")
        assert r.status == 200
        assert "text/html" in r.headers["content-type"]


async def test_end_to_end_write_flow(tortoise_db):
    app = web.Application()
    Studio(read_only=False).mount(app, "aiohttp", prefix="/studio")
    async with TestClient(TestServer(app)) as client:
        r = await client.post("/studio/api/models/models.Author",
                              json={"name": "A"},
                              headers={"X-Requested-With": "studio"})
        assert r.status == 201


async def test_end_to_end_csrf_blocked(tortoise_db):
    app = web.Application()
    Studio(read_only=False).mount(app, "aiohttp", prefix="/studio")
    async with TestClient(TestServer(app)) as client:
        r = await client.post("/studio/api/models/models.Author", json={"name": "A"})
        assert r.status == 403
