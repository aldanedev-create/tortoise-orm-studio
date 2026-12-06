from __future__ import annotations

import pytest

from tortoise_orm_studio import Studio
from tortoise_orm_studio.adapters.asgi import StudioASGI, install_starlette
from tortoise_orm_studio.core.http import StudioResponse


class FakeStudio:
    def __init__(self):
        self.req = None
    async def handle(self, req):
        self.req = req
        return StudioResponse(200, {"content-type": "text/plain"}, b"hello")


class Channel:
    def __init__(self, messages):
        self.inbox = list(messages)
        self.out = []
    async def receive(self):
        return self.inbox.pop(0)
    async def send(self, msg):
        self.out.append(msg)


def scope(method="GET", path="/", root_path="", query=b"",
          headers=None, client=("127.0.0.1", 123)):
    h = [(k.encode(), v.encode()) for k, v in (headers or {}).items()]
    return {"type": "http", "method": method, "path": path, "root_path": root_path,
            "query_string": query, "headers": h, "client": client}


async def test_scope_to_request_basic():
    fake = FakeStudio()
    asgi = StudioASGI(fake, None)
    ch = Channel([{"body": b"", "more_body": False}])
    await asgi(scope(method="GET", path="/api/health"), ch.receive, ch.send)
    assert fake.req.method == "GET"
    assert fake.req.path == "/api/health"
    assert fake.req.client == "127.0.0.1"


async def test_scope_query_parsed():
    fake = FakeStudio()
    ch = Channel([{"body": b"", "more_body": False}])
    await StudioASGI(fake, None)(scope(query=b"a=1&a=2&b=x"), ch.receive, ch.send)
    assert fake.req.query == {"a": ["1", "2"], "b": ["x"]}


async def test_scope_headers_lowercased():
    fake = FakeStudio()
    ch = Channel([{"body": b"", "more_body": False}])
    await StudioASGI(fake, None)(scope(headers={"X-Foo": "Bar"}), ch.receive, ch.send)
    assert fake.req.headers["x-foo"] == "Bar"


async def test_scope_body_accumulated():
    fake = FakeStudio()
    ch = Channel([
        {"body": b"part1", "more_body": True},
        {"body": b"part2", "more_body": False},
    ])
    await StudioASGI(fake, None)(scope(method="POST"), ch.receive, ch.send)
    assert fake.req.body == b"part1part2"


async def test_root_path_stripped_when_prefixed():
    fake = FakeStudio()
    ch = Channel([{"body": b"", "more_body": False}])
    await StudioASGI(fake, None)(
        scope(path="/studio/api/health", root_path="/studio"),
        ch.receive, ch.send,
    )
    assert fake.req.path == "/api/health"


async def test_root_path_noop_when_not_prefixed():
    fake = FakeStudio()
    ch = Channel([{"body": b"", "more_body": False}])
    await StudioASGI(fake, None)(
        scope(path="/api/health", root_path="/studio"),
        ch.receive, ch.send,
    )
    assert fake.req.path == "/api/health"


async def test_response_encoding():
    fake = FakeStudio()
    ch = Channel([{"body": b"", "more_body": False}])
    await StudioASGI(fake, None)(scope(), ch.receive, ch.send)
    start, body = ch.out
    assert start["type"] == "http.response.start"
    assert start["status"] == 200
    headers = dict(start["headers"])
    assert headers[b"content-length"] == b"5"
    assert headers[b"content-type"] == b"text/plain"
    assert body == {"type": "http.response.body", "body": b"hello"}


async def test_non_http_scope_ignored():
    fake = FakeStudio()
    ch = Channel([])
    await StudioASGI(fake, None)({"type": "websocket"}, ch.receive, ch.send)
    assert ch.out == []
    assert fake.req is None


class TestLifespan:
    async def test_startup_shutdown_no_config(self):
        ch = Channel([
            {"type": "lifespan.startup"},
            {"type": "lifespan.shutdown"},
        ])
        await StudioASGI(Studio(), None)._lifespan(ch.receive, ch.send)
        assert ch.out[0]["type"] == "lifespan.startup.complete"
        assert ch.out[1]["type"] == "lifespan.shutdown.complete"


class TestInstallStarlette:
    def test_calls_app_mount(self):
        fastapi = pytest.importorskip("fastapi")
        app = fastapi.FastAPI()
        studio = Studio()
        install_starlette(app, studio, prefix="/studio")
        # Mount registered: a route whose path starts with /studio
        assert any(getattr(r, "path", "").startswith("/studio") for r in app.routes)
