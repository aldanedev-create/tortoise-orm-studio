"""v0.5.0 - POST /api/v1/batch: staged writes in one atomic transaction."""
from __future__ import annotations

import json

import pytest
from tortoise.expressions import Q
from tortoise.signals import Signals, post_save

from tests.models import Author, Tag
from tortoise_orm_studio.core.config import StudioConfig
from tortoise_orm_studio.core.http import StudioError, StudioRequest
from tortoise_orm_studio.core.service import StudioService


def make(method="GET", path="/api/health", client="127.0.0.1", headers=None,
         query=None, body=b"", state=None):
    return StudioRequest(method=method, path=path, client=client,
                         headers=headers or {}, query=query or {}, body=body,
                         state=state or {})


def payload(ops, **kw):
    return json.dumps({"operations": ops, **kw}).encode()


def csrf():
    return {"x-requested-with": "studio"}


def op_create(model="models.Author", **data):
    return {"op": "create", "model": model, "data": data}


# ============================================================
# service: happy path + result shape
# ============================================================

async def test_batch_creates_rows(tortoise_db):
    s = StudioService(StudioConfig(read_only=False))
    out = await s.batch([op_create(name="Ann"), op_create(name="Bob")], None, None)
    assert out["count"] == 2
    assert [r["result"]["name"] for r in out["results"]] == ["Ann", "Bob"]
    assert [r["index"] for r in out["results"]] == [0, 1]
    assert await Author.all().count() == 2


async def test_batch_bare_list_body(handler_rw):
    raw = json.dumps([op_create(model="models.Tag", name="x")]).encode()
    r = await handler_rw.handle(make(path="/api/v1/batch", method="POST",
                                     headers=csrf(), body=raw))
    assert r.status == 200, r.body
    assert json.loads(r.body)["count"] == 1


async def test_batch_accepts_query_connection(handler_rw):
    r = await handler_rw.handle(make(
        path="/api/v1/batch", method="POST", headers=csrf(),
        query={"connection": ["default"]},
        body=payload([op_create(model="models.Tag", name="x")])))
    assert r.status == 200, r.body


# ============================================================
# service: atomicity, rollback, failing index
# ============================================================

async def test_batch_rollback_on_failing_op(tortoise_db):
    s = StudioService(StudioConfig(read_only=False))
    with pytest.raises(StudioError) as e:
        await s.batch([
            op_create(name="Temp"),
            {"op": "update", "model": "models.Author", "pk": "99999", "data": {"name": "X"}},
        ], None, None)
    assert e.value.code == "not_found"
    assert e.value.detail["index"] == 1
    assert await Author.all().count() == 0


async def test_batch_scope_failure_rolls_back_every_op(tortoise_db, seeded):
    ann, bob, bk = seeded
    s = StudioService(StudioConfig(read_only=False, scope=lambda model, action: (
        Q(pk=2) if model.__name__ == "Author" else None)))
    with pytest.raises(StudioError) as e:
        await s.batch([
            {"op": "update", "model": "models.Author", "pk": str(bob.id), "data": {"name": "B2"}},
            {"op": "delete", "model": "models.Author", "pk": str(ann.id)},
        ], None, None)
    assert e.value.detail["index"] == 1
    # Both writes are gone - the transaction rolled back as a unit.
    assert (await Author.get(pk=ann.id)).name == "Ann"
    assert (await Author.get(pk=bob.id)).name == "Bob"


async def test_batch_mixed_ops(tortoise_db, seeded):
    ann, bob, bk = seeded
    s = StudioService(StudioConfig(read_only=False))
    out = await s.batch([
        op_create(model="models.Tag", name="newtag"),
        {"op": "update", "model": "models.Author", "pk": str(bob.id), "data": {"name": "Bobby"}},
        {"op": "m2m_add", "model": "models.Book", "pk": str(bk.id), "rel": "tags", "ids": ["1"]},
        {"op": "delete", "model": "models.Tag", "pk": "2"},
    ], None, None)
    assert out["count"] == 4
    assert (await Author.get(pk=bob.id)).name == "Bobby"
    assert await Tag.filter(name="newtag").exists()
    assert not await Tag.filter(name="db").exists()


# ============================================================
# service: guards (read-only, permission, scope, connection, cap)
# ============================================================

async def test_batch_read_only(tortoise_db):
    s = StudioService(StudioConfig(read_only=True))
    with pytest.raises(StudioError) as e:
        await s.batch([op_create()], None, None)
    assert e.value.code == "read_only"


async def test_batch_permission_enforced_per_op(tortoise_db):
    def deny_secret(model, field, action):
        return not (model == "models.Author" and field == "email")

    s = StudioService(StudioConfig(read_only=False, permissions=deny_secret))
    with pytest.raises(StudioError) as e:
        await s.batch([
            op_create(name="A"),
            op_create(name="B", email="b@x.io"),
        ], None, None)
    assert e.value.detail["index"] == 1
    assert e.value.code in ("field_forbidden", "unknown_field")
    assert await Author.all().count() == 0


async def test_batch_scope_enforced_per_op(tortoise_db, seeded):
    ann, bob, bk = seeded
    s = StudioService(StudioConfig(read_only=False, scope=lambda model, action: (
        Q(pk=2) if model.__name__ == "Author" else None)))
    with pytest.raises(StudioError) as e:
        await s.batch([
            {"op": "delete", "model": "models.Author", "pk": str(ann.id)},
        ], None, None)
    assert e.value.code == "not_found"
    assert await Author.filter(pk=ann.id).exists()


async def test_batch_rejects_mixed_connections(tortoise_db):
    s = StudioService(StudioConfig(read_only=False))
    with pytest.raises(StudioError) as e:
        await s.batch([
            {**op_create(name="A"), "connection": "default"},
            {**op_create(name="B"), "connection": "other"},
        ], None, None)
    assert e.value.code == "bad_connection"
    assert await Author.all().count() == 0


async def test_batch_rejects_unknown_top_connection(tortoise_db):
    s = StudioService(StudioConfig(read_only=False))
    with pytest.raises(StudioError) as e:
        await s.batch([op_create()], "nope", None)
    assert e.value.code == "bad_connection"


async def test_batch_max_cap(tortoise_db):
    s = StudioService(StudioConfig(read_only=False, max_batch=2))
    with pytest.raises(StudioError) as e:
        await s.batch([op_create(name=str(i)) for i in range(3)], None, None)
    assert e.value.code == "too_many"
    assert await Author.all().count() == 0


async def test_batch_rejects_unknown_op(tortoise_db):
    s = StudioService(StudioConfig(read_only=False))
    with pytest.raises(StudioError) as e:
        await s.batch([{"op": "drop_table", "model": "models.Author"}], None, None)
    assert e.value.code == "bad_request"
    assert e.value.detail["index"] == 0


async def test_batch_rejects_non_list(tortoise_db):
    s = StudioService(StudioConfig(read_only=False))
    with pytest.raises(StudioError) as e:
        await s.batch({"op": "create"}, None, None)
    assert e.value.code == "bad_request"


# ============================================================
# service: audit deferred until after commit, shared batch_id
# ============================================================

async def test_batch_audit_after_commit_shared_id(tortoise_db):
    events = []

    async def hook(ev):
        events.append(dict(ev))

    s = StudioService(StudioConfig(read_only=False, audit=hook))
    out = await s.batch([op_create(name="A"), op_create(name="B")], None, "alice")
    assert len(events) == 2
    assert {e["batch_id"] for e in events} == {out["batch_id"]}
    assert all(e["actor"] == "alice" and e["action"] == "create" for e in events)


async def test_batch_no_audit_on_rollback(tortoise_db):
    events = []

    async def hook(ev):
        events.append(dict(ev))

    s = StudioService(StudioConfig(read_only=False, audit=hook))
    with pytest.raises(StudioError):
        await s.batch([
            op_create(name="A"),
            {"op": "update", "model": "models.Author", "pk": "999", "data": {"name": "X"}},
        ], None, None)
    assert events == []


# ============================================================
# service: optimistic concurrency (409 conflict)
# ============================================================

async def test_batch_conflict_on_stale_expected(tortoise_db, seeded):
    ann, bob, bk = seeded
    s = StudioService(StudioConfig(read_only=False))
    with pytest.raises(StudioError) as e:
        await s.batch([
            {"op": "update", "model": "models.Author", "pk": str(ann.id),
             "data": {"name": "New"}, "expected": {"name": "STALE"}},
        ], None, None)
    assert e.value.status == 409 and e.value.code == "conflict"
    assert e.value.detail["index"] == 0
    assert (await Author.get(pk=ann.id)).name == "Ann"


async def test_batch_no_conflict_when_expected_matches(tortoise_db, seeded):
    ann, bob, bk = seeded
    s = StudioService(StudioConfig(read_only=False))
    out = await s.batch([
        {"op": "update", "model": "models.Author", "pk": str(ann.id),
         "data": {"name": "New"}, "expected": {"name": "Ann", "age": 30}},
    ], None, None)
    assert out["count"] == 1
    assert (await Author.get(pk=ann.id)).name == "New"


# ============================================================
# service: writes still fire Tortoise signals
# ============================================================

async def test_batch_writes_fire_signals(tortoise_db):
    calls = []
    original = dict(Author._listeners[Signals.post_save])

    try:
        @post_save(Author)
        async def on_save(sender, instance, created, using_db, update_fields):
            calls.append((instance.pk, created))

        s = StudioService(StudioConfig(read_only=False))
        await s.batch([
            op_create(name="A"),
            {"op": "update", "model": "models.Author", "pk": "1", "data": {"name": "B"}},
        ], None, None)
        assert len(calls) == 2
        assert calls[0][1] is True
        assert calls[1][1] is False
    finally:
        Author._listeners[Signals.post_save] = original


# ============================================================
# handler: route, CSRF, alias, error payload
# ============================================================

async def test_batch_route_success_v1(handler_rw):
    r = await handler_rw.handle(make(
        path="/api/v1/batch", method="POST", headers=csrf(),
        body=payload([op_create(model="models.Tag", name="x")])))
    assert r.status == 200, r.body
    data = json.loads(r.body)
    assert data["count"] == 1
    assert "batch_id" in data


async def test_batch_route_alias(handler_rw):
    raw = payload([op_create(model="models.Tag", name="x")])
    a = await handler_rw.handle(make(path="/api/batch", method="POST", headers=csrf(), body=raw))
    b = await handler_rw.handle(make(path="/api/v1/batch", method="POST", headers=csrf(), body=raw))
    assert a.status == b.status == 200
    assert json.loads(a.body)["count"] == json.loads(b.body)["count"] == 1


async def test_batch_route_requires_csrf(handler_rw):
    r = await handler_rw.handle(make(path="/api/v1/batch", method="POST", body=payload([])))
    assert r.status == 403
    assert json.loads(r.body)["error"]["code"] == "csrf"


async def test_batch_route_read_only(handler_ro):
    r = await handler_ro.handle(make(path="/api/v1/batch", method="POST",
                                     headers=csrf(), body=payload([])))
    assert r.status == 403
    assert json.loads(r.body)["error"]["code"] == "read_only"


async def test_batch_route_error_reports_index(handler_rw):
    r = await handler_rw.handle(make(
        path="/api/v1/batch", method="POST", headers=csrf(),
        body=payload([
            op_create(model="models.Tag", name="x"),
            {"op": "update", "model": "models.Tag", "pk": "999", "data": {"name": "y"}},
        ])))
    assert r.status == 404
    err = json.loads(r.body)["error"]
    assert err["code"] == "not_found"
    assert err["index"] == 1
