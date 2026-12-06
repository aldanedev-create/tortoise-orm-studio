from __future__ import annotations

import base64
import datetime as dt
import uuid
from decimal import Decimal

import pytest

from tests.models import Role
from tortoise_orm_studio.core.serializers import from_json, to_json


class TestToJson:
    def test_none(self):         assert to_json(None) is None
    def test_bool(self):         assert to_json(True) is True
    def test_int(self):          assert to_json(42) == 42
    def test_float(self):        assert to_json(3.14) == 3.14
    def test_str(self):          assert to_json("hi") == "hi"
    def test_datetime(self):     assert to_json(dt.datetime(2024, 1, 15, 10, 30)) == "2024-01-15T10:30:00"
    def test_date(self):         assert to_json(dt.date(2024, 1, 15)) == "2024-01-15"
    def test_time(self):         assert to_json(dt.time(10, 30)) == "10:30:00"
    def test_decimal_preserves_precision(self):
        assert to_json(Decimal("1.10")) == "1.10"
        assert to_json(Decimal("1.10")) != "1.1"
    def test_uuid(self):
        u = uuid.UUID("12345678-1234-5678-1234-567812345678")
        assert to_json(u) == "12345678-1234-5678-1234-567812345678"
    def test_enum(self):
        assert to_json(Role.ADMIN) == "admin"
    def test_bytes(self):
        v = to_json(b"\x00\x01\x02")
        assert isinstance(v, dict) and "__binary__" in v
        assert base64.b64decode(v["__binary__"]) == b"\x00\x01\x02"
    def test_timedelta(self):
        assert to_json(dt.timedelta(seconds=90)) == 90.0
    def test_list(self):
        assert to_json([1, "a", None]) == [1, "a", None]
    def test_dict(self):
        assert to_json({"k": 1, "n": None}) == {"k": 1, "n": None}


class TestFromJson:
    def test_none(self):     assert from_json("int", None) is None
    def test_int_str(self):  assert from_json("int", "42") == 42
    def test_int_int(self):  assert from_json("int", 42) == 42
    def test_float(self):    assert from_json("float", "3.14") == 3.14
    def test_decimal(self):
        v = from_json("decimal", "1.10")
        assert isinstance(v, Decimal) and str(v) == "1.10"
    def test_bool_strs(self):
        assert from_json("bool", "true") is True
        assert from_json("bool", "false") is False
        assert from_json("bool", "1") is True
        assert from_json("bool", "yes") is True
    def test_bool_bools(self):
        assert from_json("bool", True) is True
        assert from_json("bool", False) is False
    def test_uuid(self):
        assert isinstance(from_json("uuid", "12345678-1234-5678-1234-567812345678"), uuid.UUID)
    def test_datetime(self):
        assert from_json("datetime", "2024-01-15T10:30:00") == dt.datetime(2024, 1, 15, 10, 30)
    def test_datetime_z(self):
        assert from_json("datetime", "2024-01-15T10:30:00Z").tzinfo is not None
    def test_date(self):
        assert from_json("date", "2024-01-15") == dt.date(2024, 1, 15)
    def test_time(self):
        assert from_json("time", "10:30:00") == dt.time(10, 30)
    def test_binary(self):
        assert from_json("binary", {"__binary__": base64.b64encode(b"\x00\x01").decode()}) == b"\x00\x01"
    def test_enum(self):
        assert from_json("enum", "admin", Role) is Role.ADMIN
    def test_string_passthrough(self):
        assert from_json("string", "hi") == "hi"
        assert from_json("json", {"a": 1}) == {"a": 1}


class TestRoundTrip:
    @pytest.mark.parametrize("kind,value", [
        ("int", 42), ("float", 3.14), ("string", "hello"), ("text", "hello"),
    ])
    def test_simple(self, kind, value):
        assert from_json(kind, to_json(value)) == value

    def test_decimal(self):
        v = Decimal("1.10")
        assert from_json("decimal", to_json(v)) == v

    def test_datetime(self):
        v = dt.datetime(2024, 1, 15, 10, 30)
        assert from_json("datetime", to_json(v)) == v

    def test_enum(self):
        assert from_json("enum", to_json(Role.ADMIN), Role) is Role.ADMIN
