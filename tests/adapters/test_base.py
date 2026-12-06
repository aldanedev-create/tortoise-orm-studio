from __future__ import annotations

import pytest

from tortoise_orm_studio.adapters.base import BaseAdapter
from tortoise_orm_studio.core.http import StudioRequest, StudioResponse


class Dummy(BaseAdapter):
    def __init__(self, studio, prefix="/studio"):
        super().__init__(studio, prefix)
        self.seen = None
    async def to_request(self, native):
        self.seen = native
        return StudioRequest(method="GET", path="/", client="127.0.0.1")
    def to_response(self, res):
        return ("converted", res)
    def install(self, app):
        pass


class FakeStudio:
    async def handle(self, req):
        return StudioResponse(201, {"x": "1"}, b"ok")


def test_prefix_normalization():
    assert Dummy(FakeStudio(), "/studio").prefix == "/studio"
    assert Dummy(FakeStudio(), "studio").prefix == "/studio"
    assert Dummy(FakeStudio(), "/studio/").prefix == "/studio"
    assert Dummy(FakeStudio(), "///studio///").prefix == "/studio"


def test_methods_tuple():
    assert BaseAdapter.methods == ("GET", "POST", "PATCH", "DELETE")


async def test_call_pipeline():
    a = Dummy(FakeStudio())
    result = await a("native-req")
    assert a.seen == "native-req"
    kind, res = result
    assert kind == "converted"
    assert res.status == 201
    assert res.body == b"ok"


async def test_abstract_methods_raise():
    a = BaseAdapter(FakeStudio())
    with pytest.raises(NotImplementedError):
        await a.to_request(None)
    with pytest.raises(NotImplementedError):
        a.to_response(None)
    with pytest.raises(NotImplementedError):
        a.install(None)
