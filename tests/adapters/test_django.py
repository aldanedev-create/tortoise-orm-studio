from __future__ import annotations

import pytest

django = pytest.importorskip("django")

# Minimal Django settings — required by django.urls.path / re_path
from django.conf import settings

if not settings.configured:
    settings.configure(
        DEBUG=True,
        SECRET_KEY="test-only-not-a-secret",
        ALLOWED_HOSTS=["*"],
        ROOT_URLCONF=__name__,
    )

from tortoise_orm_studio import Studio
from tortoise_orm_studio.adapters import registry
from tortoise_orm_studio.adapters.django_adapter import install, make_view, urls
from tortoise_orm_studio.core.http import StudioResponse

urlpatterns = []  # required for ROOT_URLCONF above


class FakeDjangoRequest:
    """Mimics the tiny slice of a Django HttpRequest the adapter reads."""

    def __init__(self, method="GET", query="", headers=None, body=b"", remote="127.0.0.1"):
        self.method = method
        self.META = {"QUERY_STRING": query, "REMOTE_ADDR": remote}
        self.headers = headers or {}
        self.body = body


class FakeStudio:
    def __init__(self, response: StudioResponse | None = None):
        self.req = None
        self._res = response or StudioResponse(200, {"content-type": "text/plain"}, b"ok")

    async def handle(self, req):
        self.req = req
        return self._res


async def test_make_view_delegates_request():
    studio = FakeStudio()
    view = make_view(studio)
    await view(FakeDjangoRequest(method="GET", query="a=1&b=2", headers={"X-Foo": "bar"}),
               tail="api/health")
    assert studio.req.method == "GET"
    assert studio.req.path == "/api/health"
    assert studio.req.query == {"a": ["1"], "b": ["2"]}
    assert studio.req.headers == {"x-foo": "bar"}
    assert studio.req.client == "127.0.0.1"


async def test_make_view_empty_tail():
    studio = FakeStudio()
    await make_view(studio)(FakeDjangoRequest(), tail="")
    assert studio.req.path == "/"


async def test_make_view_returns_http_response():
    studio = FakeStudio(StudioResponse(201, {"content-type": "application/json"}, b'{"x":1}'))
    resp = await make_view(studio)(FakeDjangoRequest(), tail="api/x")
    from django.http import HttpResponse
    assert isinstance(resp, HttpResponse)
    assert resp.status_code == 201
    assert bytes(resp.content) == b'{"x":1}'
    assert resp["Content-Type"].startswith("application/json")


def test_urls_returns_two_patterns():
    patterns = urls(Studio(), prefix="studio")
    assert len(patterns) == 2


def test_urls_prefix_stripped():
    for variant in ("studio", "/studio", "/studio/"):
        patterns = urls(Studio(), prefix=variant)
        assert len(patterns) == 2


def test_install_raises_helpful_message():
    with pytest.raises(NotImplementedError) as e:
        install(None, Studio(), prefix="/studio")
    msg = str(e.value)
    assert "urls.py" in msg
    assert "urls(studio" in msg
    assert "ASGI" in msg


def test_registry_has_django():
    inst = registry.get_installer("django")
    assert callable(inst)


def test_registry_django_raises_on_mount():
    inst = registry.get_installer("django")
    with pytest.raises(NotImplementedError):
        inst(None, Studio(), prefix="/studio")
