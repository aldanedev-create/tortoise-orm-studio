"""One smoke contract, driven through every supported framework adapter.

Sanic, Quart and Litestar had never been exercised end-to-end; two real bugs
surfaced as soon as they were (a ``tail`` kwarg forwarded into the adapter,
and a synthetic trailing slash from Litestar's mount). Each framework gets
the same three requests:

* ``GET /api/schema``    — JSON API reachable through the mount;
* ``GET /``              — static UI reachable through the mount;
* ``POST /api/query/preview`` with ``X-Requested-With: studio`` — writes
  pass the CSRF guard; the same POST *without* the header must be rejected.

Optional frameworks are skipped with a stated reason only when the import
fails; CI installs all of them.
"""
from __future__ import annotations

import json
import types
import uuid
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Callable, Dict, Optional, Tuple

import httpx
import pytest

from tortoise_orm_studio import Studio

Response = Tuple[int, bytes]


class Driver:
    """Uniform request surface over the different framework test clients."""

    def __init__(self, get: Callable[[str], Any], post: Callable[..., Any]):
        self._get, self._post = get, post

    async def get(self, path: str) -> Response:
        return await self._get(path)

    async def post(self, path: str, body: Dict[str, Any],
                   headers: Optional[Dict[str, str]] = None) -> Response:
        return await self._post(path, body, headers or {})


@asynccontextmanager
async def _asgi_driver(app: Any) -> AsyncIterator[Driver]:
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://127.0.0.1") as client:
        async def get(path: str) -> Response:
            r = await client.get(path)
            return r.status_code, r.content

        async def post(path: str, body: Dict[str, Any], headers: Dict[str, str]) -> Response:
            r = await client.post(path, json=body, headers=headers)
            return r.status_code, r.content

        yield Driver(get, post)


def _studio() -> Studio:
    # Sanic's in-process test client uses a non-loopback peer, so the
    # localhost guard must be relaxed for this shared harness only.
    return Studio(read_only=False, allow_remote=True)


@asynccontextmanager
async def driver_for(framework: str) -> AsyncIterator[Driver]:
    studio = _studio()
    if framework in ("starlette", "fastapi", "litestar", "quart"):
        if framework == "starlette":
            from starlette.applications import Starlette
            app: Any = Starlette()
        elif framework == "fastapi":
            from fastapi import FastAPI
            app = FastAPI()
        elif framework == "litestar":
            Litestar = pytest.importorskip("litestar", reason="litestar is an optional adapter dependency").Litestar
            app = Litestar([])
        else:
            Quart = pytest.importorskip("quart", reason="quart is an optional adapter dependency").Quart
            app = Quart(__name__)
        studio.mount(app, framework)
        async with _asgi_driver(app) as driver:
            yield driver
        return

    if framework == "aiohttp":
        pytest.importorskip("aiohttp", reason="aiohttp is an optional adapter dependency")
        from aiohttp import web
        test_utils = pytest.importorskip("aiohttp.test_utils", reason="aiohttp test helpers")
        app = web.Application()
        studio.mount(app, "aiohttp")
        async with test_utils.TestClient(test_utils.TestServer(app)) as client:
            async def get(path: str) -> Response:
                r = await client.get(path)
                return r.status, await r.read()

            async def post(path: str, body: Dict[str, Any], headers: Dict[str, str]) -> Response:
                r = await client.post(path, json=body, headers=headers)
                return r.status, await r.read()

            yield Driver(get, post)
        return

    if framework == "sanic":
        pytest.importorskip("sanic", reason="sanic is an optional adapter dependency")
        pytest.importorskip("sanic_testing", reason="sanic_testing is needed to drive Sanic in-process")
        from sanic import Sanic
        app = Sanic("smoke_" + uuid.uuid4().hex)
        studio.mount(app, "sanic")
        async with app.asgi_client as client:
            async def get(path: str) -> Response:
                _, r = await client.get(path)
                return r.status, r.body

            async def post(path: str, body: Dict[str, Any], headers: Dict[str, str]) -> Response:
                _, r = await client.post(path, json=body, headers=headers)
                return r.status, r.body

            yield Driver(get, post)
        return

    if framework == "django":
        pytest.importorskip("django", reason="django is an optional adapter dependency")
        from django.conf import settings
        if not settings.configured:
            settings.configure(DEBUG=True, SECRET_KEY="smoke-only", ALLOWED_HOSTS=["*"],
                               ROOT_URLCONF="tests.adapters.test_django")
        import django
        django.setup()
        from django.test import AsyncClient, override_settings

        from tortoise_orm_studio.adapters.django_adapter import urls

        module = types.ModuleType("smoke_urls_" + uuid.uuid4().hex)
        module.urlpatterns = urls(studio, prefix="studio")
        with override_settings(ROOT_URLCONF=module):
            client = AsyncClient()

            async def get(path: str) -> Response:
                r = await client.get(path)
                return r.status_code, r.content

            async def post(path: str, body: Dict[str, Any], headers: Dict[str, str]) -> Response:
                r = await client.post(path, data=json.dumps(body), content_type="application/json",
                                      headers=headers)
                return r.status_code, r.content

            yield Driver(get, post)
        return

    raise AssertionError(f"no driver for framework {framework!r}")


FRAMEWORKS = ["starlette", "fastapi", "litestar", "aiohttp", "sanic", "quart", "django"]


@pytest.mark.parametrize("framework", FRAMEWORKS)
async def test_schema_is_reachable(tortoise_db, framework):
    async with driver_for(framework) as driver:
        status, body = await driver.get("/studio/api/schema")
    assert status == 200, (framework, body[:200])
    data = json.loads(body)
    assert "models" in data and "connections" in data, (framework, data)


@pytest.mark.parametrize("framework", FRAMEWORKS)
async def test_root_serves_the_ui(tortoise_db, framework):
    async with driver_for(framework) as driver:
        status, body = await driver.get("/studio/")
    assert status == 200, (framework, body[:200])
    assert b"<!doctype html>" in body.lower(), framework


@pytest.mark.parametrize("framework", FRAMEWORKS)
async def test_post_with_csrf_header_passes_the_guard(tortoise_db, framework):
    async with driver_for(framework) as driver:
        status, body = await driver.post(
            "/studio/api/query/preview",
            {"model": "models.Author", "filters": []},
            {"x-requested-with": "studio"},
        )
    assert status == 200, (framework, status, body[:200])
    assert "sql" in json.loads(body), framework


@pytest.mark.parametrize("framework", FRAMEWORKS)
async def test_post_without_csrf_header_is_rejected(tortoise_db, framework):
    async with driver_for(framework) as driver:
        status, body = await driver.post(
            "/studio/api/query/preview", {"model": "models.Author"}, {}
        )
    assert status == 403, (framework, status, body[:200])
    assert json.loads(body)["error"]["code"] == "csrf", framework
