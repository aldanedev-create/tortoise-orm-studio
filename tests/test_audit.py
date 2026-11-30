"""Built-in audit log: model, hook, and service.audit_log()."""
from __future__ import annotations
import datetime as dt
import pytest
import pytest_asyncio
from tortoise import Tortoise, connections

from tortoise_orm_studio.core.audit import StudioAudit, hook, make_hook
from tortoise_orm_studio.core.config import StudioConfig
from tortoise_orm_studio.core.http import StudioError
from tortoise_orm_studio.core.service import StudioService


@pytest_asyncio.fixture
async def audit_db(tmp_path):
    """Tortoise init with ONLY the audit model — isolates these tests."""
    db = tmp_path / "audit.sqlite3"
    await Tortoise.init(
        db_url=f"sqlite://{db}",
        modules={"models": ["tortoise_orm_studio.core.audit"]},
    )
    await Tortoise.generate_schemas()
    yield
    await connections.close_all()


class TestModel:
    async def test_create_row(self, audit_db):
        row = await StudioAudit.create(
            action="create", model="models.Author", object_pk="1",
            before=None, after={"name": "Ann"}, actor="alice",
        )
        assert row.id is not None
        assert row.action == "create"
        assert row.model == "models.Author"
        assert row.object_pk == "1"
        assert row.after == {"name": "Ann"}
        assert row.actor == "alice"
        assert row.at is not None

    async def test_at_auto_now_add(self, audit_db):
        row = await StudioAudit.create(action="x", model="m")
        assert isinstance(row.at, dt.datetime)


class TestHook:
    async def test_hook_writes_row(self, audit_db):
        await hook({
            "action": "update",
            "model": "models.Book",
            "pk": 42,
            "before": {"title": "Old"},
            "after": {"title": "New"},
            "actor": "bob",
        })
        assert await StudioAudit.all().count() == 1
        row = await StudioAudit.first()
        assert row.action == "update"
        assert row.object_pk == "42"  # coerced to string
        assert row.before == {"title": "Old"}
        assert row.after == {"title": "New"}
        assert row.actor == "bob"

    async def test_hook_null_pk(self, audit_db):
        await hook({"action": "create", "model": "m", "pk": None})
        row = await StudioAudit.first()
        assert row.object_pk is None

    async def test_hook_null_actor(self, audit_db):
        await hook({"action": "delete", "model": "m", "pk": "1"})
        row = await StudioAudit.first()
        assert row.actor is None

    async def test_hook_swallows_errors(self):
        # No audit_db fixture — table doesn't exist. Hook must not raise.
        await hook({"action": "x", "model": "y", "pk": "1"})  # no exception

    async def test_make_hook_returns_callable(self):
        h = make_hook()
        assert callable(h)


class TestService:
    async def test_not_available_without_registration(self, tortoise_db):
        # tortoise_db registers tests.models only, not StudioAudit
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action=None, actor=None,
            since=None, until=None, conn=None,
        )
        assert out["available"] is False
        assert out["items"] == []
        assert out["total"] == 0

    async def test_empty_log(self, audit_db):
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action=None, actor=None,
            since=None, until=None, conn=None,
        )
        assert out["available"] is True
        assert out["total"] == 0

    async def test_returns_rows(self, audit_db):
        for i in range(3):
            await StudioAudit.create(action="create", model="models.Author", pk=str(i), actor="alice")
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action=None, actor=None,
            since=None, until=None, conn=None,
        )
        assert out["available"] is True
        assert out["total"] == 3
        assert len(out["items"]) == 3
        assert out["items"][0]["actor"] == "alice"
        assert "at" in out["items"][0]
        assert "before" in out["items"][0]

    async def test_newest_first(self, audit_db):
        first = await StudioAudit.create(action="create", model="m", pk="1")
        await StudioAudit.create(action="update", model="m", pk="2")
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action=None, actor=None,
            since=None, until=None, conn=None,
        )
        # newest first: the "update" one
        assert out["items"][0]["action"] == "update"

    async def test_filter_by_action(self, audit_db):
        await StudioAudit.create(action="create", model="m", pk="1")
        await StudioAudit.create(action="update", model="m", pk="1")
        await StudioAudit.create(action="delete", model="m", pk="1")
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action="update", actor=None,
            since=None, until=None, conn=None,
        )
        assert out["total"] == 1
        assert out["items"][0]["action"] == "update"

    async def test_filter_by_model(self, audit_db):
        await StudioAudit.create(action="create", model="models.Author", pk="1")
        await StudioAudit.create(action="create", model="models.Book", pk="1")
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model="models.Book", action=None, actor=None,
            since=None, until=None, conn=None,
        )
        assert out["total"] == 1
        assert out["items"][0]["model"] == "models.Book"

    async def test_filter_by_actor(self, audit_db):
        await StudioAudit.create(action="create", model="m", pk="1", actor="alice")
        await StudioAudit.create(action="create", model="m", pk="2", actor="bob")
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action=None, actor="alice",
            since=None, until=None, conn=None,
        )
        assert out["total"] == 1
        assert out["items"][0]["actor"] == "alice"

    async def test_pagination(self, audit_db):
        for i in range(10):
            await StudioAudit.create(action="create", model="m", pk=str(i))
        s = StudioService(StudioConfig())
        p1 = await s.audit_log(page=1, limit=3, model=None, action=None, actor=None,
                               since=None, until=None, conn=None)
        p4 = await s.audit_log(page=4, limit=3, model=None, action=None, actor=None,
                               since=None, until=None, conn=None)
        assert p1["total"] == 10
        assert len(p1["items"]) == 3
        assert len(p4["items"]) == 1

    async def test_limit_capped(self, audit_db):
        s = StudioService(StudioConfig(max_page_size=10))
        out = await s.audit_log(page=1, limit=9999, model=None, action=None, actor=None,
                                since=None, until=None, conn=None)
        assert out["limit"] == 10

    async def test_since_filter(self, audit_db):
        # Can't backdate auto_now_add, so test that "since 1 hour ago" returns rows
        await StudioAudit.create(action="create", model="m", pk="1")
        cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=1)).isoformat()
        s = StudioService(StudioConfig())
        out = await s.audit_log(
            page=1, limit=25, model=None, action=None, actor=None,
            since=cutoff, until=None, conn=None,
        )
        assert out["total"] >= 1
