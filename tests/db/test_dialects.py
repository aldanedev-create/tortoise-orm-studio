"""Shared behavioral suite run against SQLite, Postgres and MySQL.

These are the dialect-sensitive paths: case-insensitive search, `.sql()`
preview, pk/uuid values, decimal serialization, JSON and boolean round-trips.
Run once per engine with ``STUDIO_TEST_DB=<engine> pytest tests/db -q``.
"""
from __future__ import annotations

import pytest
from tests.models import Author, Book

from tortoise_orm_studio.core.serializers import to_json


@pytest.fixture
async def seeded_db(db):
    ann = await Author.create(name="Ann Example", email="ann@x.io", age=30,
                              metadata={"k": "v"}, password_hash="hidden")
    bob = await Author.create(name="Bob", email="bob@x.io", age=25)
    await Book.create(title="Hello", author=ann, price="9.99")
    return ann, bob


async def test_case_insensitive_search(db, seeded_db):
    from tortoise_orm_studio.core.config import StudioConfig
    from tortoise_orm_studio.core.service import StudioService
    svc = StudioService(StudioConfig())
    out = await svc.list("models.Author", 1, 25, None, [], "ann", None)
    assert out["total"] == 1
    assert out["items"][0]["name"] == "Ann Example"


async def test_pk_types_are_json_safe(db, seeded_db):
    ann, _ = seeded_db
    assert isinstance(to_json(ann.pk), (int, str))


async def test_decimal_round_trip(db, seeded_db):
    b = await Book.get(title="Hello")
    assert str(b.price) in ("9.99", "9.990")


async def test_json_field_round_trip(db, seeded_db):
    ann = await Author.get(name="Ann Example")
    assert ann.metadata == {"k": "v"}


async def test_boolean_field_round_trip(db, seeded_db):
    ann = await Author.get(name="Ann Example")
    assert ann.active is True


async def test_sql_preview_is_nonempty(db, seeded_db):
    from tortoise_orm_studio.core.config import StudioConfig
    from tortoise_orm_studio.core.service import StudioService
    svc = StudioService(StudioConfig())
    result = svc.preview("models.Author", [], None, None, 10)
    assert result["sql"], "SQL preview must be available on every dialect"
    assert "SELECT" in result["sql"].upper()


async def test_enum_and_excluded_field(db, seeded_db):
    from tortoise_orm_studio.core.config import ModelConfig, StudioConfig
    from tortoise_orm_studio.core.service import StudioService
    cfg = StudioConfig()
    cfg.model_cfg[Author] = ModelConfig(exclude=["password_hash"])
    svc = StudioService(cfg)
    row = await svc.get("models.Author", str(seeded_db[0].pk), None)
    assert "password_hash" not in row
    assert row["role"] in ("admin", "user", "staff")
