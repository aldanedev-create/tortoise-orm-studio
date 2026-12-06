from __future__ import annotations

import base64

from tortoise_orm_studio import basic_auth, bearer_token
from tortoise_orm_studio.core.http import StudioRequest


def _basic(user: str, pwd: str) -> str:
    return "Basic " + base64.b64encode(f"{user}:{pwd}".encode()).decode()


def _req(headers=None) -> StudioRequest:
    return StudioRequest(method="GET", path="/", headers=headers or {})


class TestBasicAuth:
    def test_correct(self):
        assert basic_auth("admin", "s3cret")(_req({"authorization": _basic("admin", "s3cret")})) is True

    def test_wrong_password(self):
        assert basic_auth("admin", "s3cret")(_req({"authorization": _basic("admin", "wrong")})) is False

    def test_wrong_user(self):
        assert basic_auth("admin", "s3cret")(_req({"authorization": _basic("user", "s3cret")})) is False

    def test_missing_header(self):
        assert basic_auth("admin", "s3cret")(_req()) is False

    def test_wrong_scheme(self):
        assert basic_auth("admin", "s3cret")(_req({"authorization": "Bearer abc"})) is False

    def test_malformed_base64(self):
        assert basic_auth("admin", "s3cret")(_req({"authorization": "Basic !!!not-base64!!!"})) is False

    def test_no_colon(self):
        header = "Basic " + base64.b64encode(b"nocolon").decode()
        assert basic_auth("admin", "s3cret")(_req({"authorization": header})) is False

    def test_case_insensitive_scheme(self):
        h = _basic("admin", "s3cret").replace("Basic", "BASIC")
        assert basic_auth("admin", "s3cret")(_req({"authorization": h})) is True


class TestBearerToken:
    def test_correct(self):
        assert bearer_token("tok_xyz")(_req({"authorization": "Bearer tok_xyz"})) is True

    def test_wrong(self):
        assert bearer_token("tok_xyz")(_req({"authorization": "Bearer nope"})) is False

    def test_missing(self):
        assert bearer_token("tok_xyz")(_req()) is False

    def test_wrong_scheme(self):
        assert bearer_token("tok_xyz")(_req({"authorization": "Basic tok_xyz"})) is False

    def test_case_insensitive_scheme(self):
        assert bearer_token("tok_xyz")(_req({"authorization": "BEARER tok_xyz"})) is True
