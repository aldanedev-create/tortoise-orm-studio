from __future__ import annotations

import httpx
import pytest
import pytest_asyncio
from tortoise import Tortoise, connections

from tortoise_orm_studio import Studio


@pytest_asyncio.fixture
async def tortoise_db(tmp_path):
    db = tmp_path / "test.sqlite3"
    await Tortoise.init(
        db_url=f"sqlite://{db}",
        modules={"models": ["tests.models"]},
    )
    await Tortoise.generate_schemas()
    yield
    await connections.close_all()


@pytest.fixture
def studio_ro():
    return Studio(read_only=True)


@pytest.fixture
def studio_rw():
    return Studio(read_only=False)


@pytest_asyncio.fixture
async def client_ro(studio_ro, tortoise_db):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=studio_ro.asgi()),
        base_url="http://127.0.0.1",
    ) as c:
        yield c


@pytest_asyncio.fixture
async def client_rw(studio_rw, tortoise_db):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=studio_rw.asgi()),
        base_url="http://127.0.0.1",
    ) as c:
        yield c


@pytest_asyncio.fixture
async def seeded(tortoise_db):
    from tests.models import Author, Book, Profile, Tag
    ann = await Author.create(name="Ann", email="ann@x.io", age=30)
    bob = await Author.create(name="Bob", email="bob@x.io", age=25)
    t1  = await Tag.create(name="py")
    t2  = await Tag.create(name="db")
    bk  = await Book.create(title="Hello", author=ann, price="9.99")
    await bk.tags.add(t1, t2)
    await Profile.create(author=ann, website="ann.io")
    return ann, bob, bk


@pytest_asyncio.fixture
async def client_remote(studio_rw, tortoise_db):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=studio_rw.asgi(), client=("1.2.3.4", 0)),
        base_url="http://1.2.3.4",
    ) as c:
        yield c


@pytest.fixture
def handler_ro(tortoise_db):
    return Studio(read_only=True).handler


@pytest.fixture
def handler_rw(tortoise_db):
    return Studio(read_only=False).handler
