from __future__ import annotations

import datetime as dt
import json

import pytest

from tortoise_orm_studio.core.http import (
    StudioError,
    StudioRequest,
    StudioResponse,
    error_response,
    json_response,
)


class TestStudioRequest:
    def test_defaults(self):
        r = StudioRequest(method="GET", path="/")
        assert r.query == {}
        assert r.headers == {}
        assert r.body == b""
        assert r.client is None
        assert r.state == {}
        assert r.raw is None

    def test_q_first_value(self):
        r = StudioRequest(method="GET", path="/", query={"page": ["2", "3"]})
        assert r.q("page") == "2"

    def test_q_default(self):
        r = StudioRequest(method="GET", path="/")
        assert r.q("page") is None
        assert r.q("page", "1") == "1"

    def test_q_empty_list(self):
        r = StudioRequest(method="GET", path="/", query={"page": []})
        assert r.q("page", "1") == "1"

    def test_json_empty_body(self):
        r = StudioRequest(method="POST", path="/")
        assert r.json() == {}

    def test_json_body(self):
        r = StudioRequest(method="POST", path="/", body=json.dumps({"a": 1}).encode())
        assert r.json() == {"a": 1}

    def test_json_invalid_raises(self):
        r = StudioRequest(method="POST", path="/", body=b"not json")
        with pytest.raises(ValueError):
            r.json()


class TestStudioResponse:
    def test_defaults(self):
        r = StudioResponse()
        assert r.status == 200
        assert r.headers == {}
        assert r.body == b""

    def test_custom(self):
        r = StudioResponse(201, {"x": "y"}, b"hi")
        assert r.status == 201
        assert r.headers == {"x": "y"}
        assert r.body == b"hi"


class TestStudioError:
    def test_defaults(self):
        e = StudioError(400, "bad_request", "oops")
        assert e.status == 400
        assert e.code == "bad_request"
        assert e.message == "oops"
        assert e.headers == {}
        assert str(e) == "oops"

    def test_custom_headers(self):
        e = StudioError(401, "unauthorized", "no", {"www-authenticate": 'Basic realm="x"'})
        assert e.headers == {"www-authenticate": 'Basic realm="x"'}


class TestJsonResponse:
    def test_basic(self):
        r = json_response({"a": 1})
        assert r.status == 200
        assert r.headers["content-type"] == "application/json; charset=utf-8"
        assert json.loads(r.body) == {"a": 1}

    def test_custom_status_and_headers(self):
        r = json_response({"a": 1}, 201, {"x-extra": "1"})
        assert r.status == 201
        assert r.headers["x-extra"] == "1"

    def test_non_json_serializable_via_str(self):
        r = json_response({"when": dt.date(2024, 1, 1)})
        assert json.loads(r.body) == {"when": "2024-01-01"}


class TestErrorResponse:
    def test_shape(self):
        r = error_response(StudioError(400, "bad_filter", "unknown field"))
        assert r.status == 400
        assert json.loads(r.body) == {"error": {"code": "bad_filter", "message": "unknown field"}}

    def test_headers_propagated(self):
        r = error_response(StudioError(401, "unauthorized", "no", {"www-authenticate": "Basic"}))
        assert r.headers["www-authenticate"] == "Basic"
