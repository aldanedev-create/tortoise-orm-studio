"""v0.4.0 policy tests: permissions, row scope and rate limiting.

Every path must honour the hooks: hidden fields cannot leak through schema,
rows, filters, sort or export; a scope cannot be bypassed via related, export
or bulk-delete; rate limits return 429 without leaking row data.
"""
from __future__ import annotations

import json

import pytest
from tortoise import connections

from tortoise_orm_studio import Studio
from tortoise_orm_studio.core.http import StudioError
from tortoise_orm_studio.core.ratelimit import InMemoryRateLimiter


@pytest.fixture
async def policy_db(tortoise_db, seeded):
    yield
    await connections.close_all()


def deny_secret(model, field, action):
    """Deny the `email` field everywhere for `models.Author`."""
    if model == "models.Author" and field == "email":
        return False
    return True


def studio_with_permissions():
    return Studio(read_only=False, permissions=deny_secret)


async def test_hidden_field_absent_from_schema(policy_db):
    svc = studio_with_permissions().service
    schema = svc.schema()
    author = next(m for m in schema["models"] if m["key"] == "models.Author")
    assert "email" not in {f["name"] for f in author["fields"]}
    assert "email" not in author["filter_paths"]


async def test_hidden_field_absent_from_rows(policy_db):
    svc = studio_with_permissions().service
    row = await svc.get("models.Author", "1", None)
    assert "email" not in row


async def test_hidden_field_cannot_be_written(policy_db):
    svc = studio_with_permissions().service
    with pytest.raises(StudioError) as e:
        await svc.create("models.Author", {"name": "X", "email": "x@y.z"}, None, None)
    assert e.value.code in ("field_forbidden", "unknown_field")


async def test_hidden_field_cannot_be_filtered(policy_db):
    svc = studio_with_permissions().service
    with pytest.raises(StudioError):
        await svc.list("models.Author", 1, 25, None,
                       [{"field": "email", "op": "eq", "value": "x@y.z"}], None, None)


async def test_hidden_field_absent_from_export(policy_db):
    svc = studio_with_permissions().service
    _, body = await svc.export("models.Author", "json", None, [], None, None)
    assert b"email" not in body
    assert b"ann@x.io" not in body


def scope_to_bob(model, action):
    """Only rows with pk 2 are visible for models.Author."""
    from tortoise.expressions import Q
    if model.__name__ == "Author":
        return Q(pk=2)
    return None


def studio_scoped():
    return Studio(read_only=False, scope=scope_to_bob)


async def test_scope_on_list(policy_db):
    svc = studio_scoped().service
    out = await svc.list("models.Author", 1, 25, None, [], None, None)
    assert [str(r["_pk"]) for r in out["items"]] == ["2"]
    assert out["total"] == 1


async def test_scope_on_get(policy_db):
    svc = studio_scoped().service
    assert (await svc.get("models.Author", "2", None))["name"] == "Bob"
    with pytest.raises(StudioError) as e:
        await svc.get("models.Author", "1", None)
    assert e.value.code == "not_found"


async def test_scope_on_export(policy_db):
    svc = studio_scoped().service
    _, body = await svc.export("models.Author", "json", None, [], None, None)
    data = json.loads(body)
    assert len(data) == 1 and str(data[0]["_pk"]) == "2"


async def test_scope_on_bulk_delete(policy_db):
    from tests.models import Author
    svc = studio_scoped().service
    with pytest.raises(StudioError):
        await svc.bulk_delete("models.Author", ["1", "2"], None, None)
    # Nothing should have been deleted: the first (out-of-scope) row fails.
    assert await Author.filter(pk=1).exists()


async def test_scope_on_update_delete(policy_db):
    svc = studio_scoped().service
    with pytest.raises(StudioError):
        await svc.update("models.Author", "1", {"name": "hacked"}, None, None)
    with pytest.raises(StudioError):
        await svc.delete("models.Author", "1", None, None)


async def test_related_route_honours_parent_scope(policy_db):
    svc = studio_scoped().service
    with pytest.raises(StudioError):
        await svc.related("models.Author", "1", "books", 1, 25, None)


async def test_rate_limit_returns_429():
    limiter = InMemoryRateLimiter(limit=2, window=60)
    limiter.check("client-a")
    limiter.check("client-a")
    with pytest.raises(StudioError) as e:
        limiter.check("client-a")
    assert e.value.status == 429 and e.value.code == "rate_limited"
    # A different client has its own budget.
    limiter.check("client-b")


def test_rate_limiter_is_configurable():
    custom = object()
    s = Studio(rate_limiter=custom)
    assert s.config.rate_limiter is custom


async def test_rate_limiter_enforced_by_handler(tortoise_db):
    from tortoise_orm_studio.core.config import StudioConfig
    from tortoise_orm_studio.core.handler import StudioHandler
    from tortoise_orm_studio.core.http import StudioRequest
    from tortoise_orm_studio.core.service import StudioService

    limiter = InMemoryRateLimiter(limit=1, window=60)
    cfg = StudioConfig(rate_limiter=limiter)
    handler = StudioHandler(StudioService(cfg), cfg)
    def req():
        return StudioRequest(method="GET", path="/api/health", client="127.0.0.1")
    assert (await handler.handle(req())).status == 200
    r = await handler.handle(req())
    assert r.status == 429
    assert json.loads(r.body)["error"]["code"] == "rate_limited"


def test_cursor_is_opaque_and_tamper_proof():
    from tortoise_orm_studio.core.pagination import decode_cursor, encode_cursor
    token = encode_cursor({"pk": 3, "name": "Ann"}, "secret")
    assert "Ann" not in token, "values must not be readable"
    assert decode_cursor(token, "secret") == {"pk": 3, "name": "Ann"}
    assert decode_cursor(token, "other-secret") is None, "wrong key rejected"
    assert decode_cursor(token[:-2] + "xx", "secret") is None, "tampering rejected"
    assert decode_cursor("garbage", "secret") is None


def test_cursor_never_includes_hidden_fields():
    from tortoise_orm_studio.core.pagination import cursor_payload
    desc = {"cursor_fields": ["id", "email"]}
    row = {"_pk": 1, "id": 1, "email": "secret@x.io"}
    payload = cursor_payload(desc, row, {"id"})     # email is hidden
    assert payload == {"pk": 1, "id": 1}
    assert "email" not in str(payload)


async def test_list_returns_usable_cursors(policy_db):
    from tortoise_orm_studio.core.http import StudioRequest
    studio = Studio(read_only=False)
    req = StudioRequest(method="GET", path="/api/models/models.Author", client="127.0.0.1")
    resp = await studio.handle(req)
    assert resp.status == 200
    data = json.loads(resp.body)
    assert "next_cursor" in data and "prev_cursor" in data


async def test_tampered_cursor_is_rejected(policy_db):
    from tortoise_orm_studio.core.http import StudioRequest
    studio = Studio(read_only=False)
    req = StudioRequest(method="GET", path="/api/models/models.Author",
                        query={"after": ["garbage"]}, client="127.0.0.1")
    resp = await studio.handle(req)
    assert resp.status == 400
    assert json.loads(resp.body)["error"]["code"] == "bad_cursor"


def test_access_log_never_contains_row_data(caplog):
    """The structured log must not include bodies, query values or headers."""
    import asyncio

    from tortoise_orm_studio.core.config import StudioConfig
    from tortoise_orm_studio.core.handler import StudioHandler
    from tortoise_orm_studio.core.http import StudioRequest
    from tortoise_orm_studio.core.service import StudioService

    cfg = StudioConfig()
    handler = StudioHandler(StudioService(cfg), cfg)
    req = StudioRequest(method="POST", path="/api/models/models.Author",
                        body=b'{"name":"SENSITIVE","email":"secret@x.io"}',
                        headers={"authorization": "Bearer SECRET"}, client="127.0.0.1")
    with caplog.at_level("INFO", logger="tortoise_orm_studio"):
        asyncio.run(handler.handle(req))
    text = "\n".join(r.getMessage() for r in caplog.records)
    assert "SENSITIVE" not in text and "secret@x.io" not in text and "SECRET" not in text
    assert "status=" in text and "ms=" in text
