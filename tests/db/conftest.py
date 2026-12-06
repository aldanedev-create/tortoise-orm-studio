"""Database matrix fixtures.

Set ``STUDIO_TEST_DB`` to ``sqlite`` (default), ``postgres`` or ``mysql``.
CI runs the same `tests/db/test_dialects.py` under all three with services.
"""
from __future__ import annotations

import os

import pytest
import pytest_asyncio
from tortoise import Tortoise, connections

URLS = {
    "sqlite": "sqlite://:memory:",
    "postgres": "postgres://postgres:pw@127.0.0.1:"
                + os.environ.get("STUDIO_PG_PORT", "55432") + "/studio",
    "mysql": "mysql://root:pw@127.0.0.1:"
             + os.environ.get("STUDIO_MYSQL_PORT", "53306") + "/studio",
}


@pytest.fixture(scope="session")
def db_name() -> str:
    return os.environ.get("STUDIO_TEST_DB", "sqlite")


@pytest_asyncio.fixture
async def db(db_name):
    await Tortoise.init(db_url=URLS[db_name], modules={"models": ["tests.models"]})
    try:
        await connections.close_all()   # clean slate for in-memory SQLite
        await Tortoise.init(db_url=URLS[db_name], modules={"models": ["tests.models"]})
        await Tortoise.generate_schemas()
        # Postgres/MySQL keep tables between runs: clear rows so each test is
        # independent. Order matters for FK constraints.
        if db_name != "sqlite":
            from tests.models import Author, Book, Profile, Tag
            for model in (Book, Profile, Tag, Author):
                await model.all().delete()
        yield db_name
    finally:
        await connections.close_all()
