from __future__ import annotations
import csv
import io
import pytest

from tortoise_orm_studio.core.config import ModelConfig, StudioConfig
from tortoise_orm_studio.core.http import StudioError
from tortoise_orm_studio.core.service import StudioService
from tests.models import Author, Book, CustomFK, Profile, Tag, Role


def svc(read_only=False, **kw):
    return StudioService(StudioConfig(read_only=read_only, **kw))


# ============================================================
# Bug #1 sentinel: connections.db_config
# ============================================================

def test_connections_has_db_config(tortoise_db):
    from tortoise import connections
    assert hasattr(connections, "db_config"), (
        "connections.db_config does not exist — service.schema/er/migrations will 500"
    )


async def test_schema_returns_models_and_connections(tortoise_db):
    s = svc(read_only=True)
    out = s.schema()
    assert out["read_only"] is True
    keys = {m["key"] for m in out["models"]}
    assert "models.Author" in keys
    assert "models.Book" in keys
    assert isinstance(out["connections"], list)
    assert "default" in out["connections"]


async def test_schema_respects_allow_list(tortoise_db):
    s = StudioService(StudioConfig(allow_models={"models.Author"}))
    out = s.schema()
    keys = {m["key"] for m in out["models"]}
    assert keys == {"models.Author"}


async def test_er_returns_mermaid(tortoise_db):
    out = svc().er()
    assert "mermaid" in out
    assert out["mermaid"].startswith("erDiagram")


# ============================================================
# model() / _db() / _ctx()
# ============================================================

async def test_model_unknown_raises(tortoise_db):
    with pytest.raises(StudioError) as e:
        svc().model("models.Nope")
    assert e.value.status == 404 and e.value.code == "unknown_model"


async def test_model_denied_raises(tortoise_db):
    s = StudioService(StudioConfig(deny_models={"models.Author"}))
    with pytest.raises(StudioError) as e:
        s.model("models.Author")
    assert e.value.status == 404


async def test_bad_connection_raises(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().list("models.Author", 1, 25, None, [], None, conn="nope")
    assert e.value.code == "bad_connection"


# ============================================================
# read-only enforcement
# ============================================================

async def test_readonly_blocks_create(tortoise_db):
    with pytest.raises(StudioError) as e:
        await StudioService(StudioConfig(read_only=True)).create(
            "models.Author", {"name": "X"}, None, None)
    assert e.value.status == 403 and e.value.code == "read_only"


async def test_readonly_blocks_update(tortoise_db):
    a = await Author.create(name="A")
    with pytest.raises(StudioError) as e:
        await StudioService(StudioConfig(read_only=True)).update(
            "models.Author", str(a.id), {"name": "Y"}, None, None)
    assert e.value.code == "read_only"


async def test_readonly_blocks_delete(tortoise_db):
    a = await Author.create(name="A")
    with pytest.raises(StudioError) as e:
        await StudioService(StudioConfig(read_only=True)).delete(
            "models.Author", str(a.id), None, None)
    assert e.value.code == "read_only"


# ============================================================
# create / update / delete
# ============================================================

async def test_create_returns_row(tortoise_db):
    row = await svc().create("models.Author", {"name": "Ann", "age": 30}, None, None)
    assert row["name"] == "Ann"
    assert row["age"] == 30
    assert row["_pk"] is not None


async def test_create_rejects_unknown_field(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().create("models.Author", {"nope": 1}, None, None)
    assert e.value.code == "unknown_field"


async def test_create_rejects_pk(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().create("models.Author", {"id": 5, "name": "X"}, None, None)
    assert e.value.code == "readonly_field"


async def test_create_rejects_auto_now(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().create("models.Author", {"created_at": "2024-01-01T00:00:00"}, None, None)
    assert e.value.code == "readonly_field"


async def test_create_rejects_excluded_field(tortoise_db):
    cfg = StudioConfig(read_only=False)
    cfg.model_cfg[Author] = ModelConfig(exclude=["password_hash"])
    s = StudioService(cfg)
    with pytest.raises(StudioError) as e:
        await s.create("models.Author", {"password_hash": "x"}, None, None)
    assert e.value.code == "unknown_field"


async def test_update_partial(tortoise_db):
    a = await Author.create(name="Old", age=10)
    row = await svc().update("models.Author", str(a.id), {"name": "New"}, None, None)
    assert row["name"] == "New"
    assert row["age"] == 10  # untouched


async def test_update_rejects_pk(tortoise_db):
    a = await Author.create(name="A")
    with pytest.raises(StudioError) as e:
        await svc().update("models.Author", str(a.id), {"id": 99}, None, None)
    assert e.value.code == "readonly_field"


async def test_update_unknown_pk_404(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().update("models.Author", "99999", {"name": "X"}, None, None)
    assert e.value.status == 404


async def test_delete(tortoise_db):
    a = await Author.create(name="A")
    await svc().delete("models.Author", str(a.id), None, None)
    assert await Author.filter(id=a.id).count() == 0


# ============================================================
# list / pagination / sort
# ============================================================

async def test_list_empty(tortoise_db):
    out = await svc().list("models.Author", 1, 25, None, [], None, None)
    assert out["items"] == [] and out["total"] == 0


async def test_list_default_order_by_pk(tortoise_db):
    a = await Author.create(name="A")
    b = await Author.create(name="B")
    out = await svc().list("models.Author", 1, 25, None, [], None, None)
    assert [r["id"] for r in out["items"]] == [a.id, b.id]


async def test_list_pagination(tortoise_db):
    for i in range(5):
        await Author.create(name=f"A{i}")
    page1 = await svc().list("models.Author", 1, 2, None, [], None, None)
    page3 = await svc().list("models.Author", 3, 2, None, [], None, None)
    assert page1["total"] == 5 and len(page1["items"]) == 2
    assert page3["total"] == 5 and len(page3["items"]) == 1


async def test_list_limit_capped(tortoise_db):
    out = await svc(max_page_size=10).list("models.Author", 1, 999, None, [], None, None)
    assert out["limit"] == 10


async def test_list_page_floors_to_1(tortoise_db):
    out = await svc().list("models.Author", 0, 25, None, [], None, None)
    assert out["page"] == 1


async def test_list_sort_desc(tortoise_db):
    await Author.create(name="A", age=10)
    await Author.create(name="B", age=30)
    out = await svc().list("models.Author", 1, 25, "-age", [], None, None)
    assert [r["age"] for r in out["items"]] == [30, 10]


async def test_list_filter(tortoise_db):
    await Author.create(name="Ann", age=30)
    await Author.create(name="Bob", age=25)
    out = await svc().list("models.Author", 1, 25, None,
                           [{"field": "age", "op": "gte", "value": 28}], None, None)
    assert out["total"] == 1 and out["items"][0]["name"] == "Ann"


async def test_list_bad_sort_raises(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().list("models.Author", 1, 25, "metadata", [], None, None)
    assert e.value.code == "bad_sort"


# ============================================================
# get
# ============================================================

async def test_get(tortoise_db):
    a = await Author.create(name="Ann", age=30)
    row = await svc().get("models.Author", str(a.id), None)
    assert row["name"] == "Ann" and row["_pk"] == a.id


async def test_get_404(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().get("models.Author", "99999", None)
    assert e.value.status == 404


# ============================================================
# related  — Bug #2 target
# ============================================================

async def test_related_backward_fk(tortoise_db):
    ann = await Author.create(name="Ann")
    await Book.create(title="B1", author=ann)
    await Book.create(title="B2", author=ann)
    out = await svc().related("models.Author", str(ann.id), "books", 1, 25, None)
    assert out["total"] == 2
    assert {r["title"] for r in out["items"]} == {"B1", "B2"}


async def test_related_fk(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B", author=ann)
    out = await svc().related("models.Book", str(bk.id), "author", 1, 25, None)
    assert out["total"] == 1
    assert out["items"][0]["_pk"] == ann.id


async def test_related_m2m(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B", author=ann)
    t = await Tag.create(name="py")
    await bk.tags.add(t)
    out = await svc().related("models.Book", str(bk.id), "tags", 1, 25, None)
    assert out["total"] == 1
    assert out["items"][0]["name"] == "py"


async def test_related_unknown_relation_404(tortoise_db):
    a = await Author.create(name="A")
    with pytest.raises(StudioError) as e:
        await svc().related("models.Author", str(a.id), "nope", 1, 25, None)
    assert e.value.code == "unknown_relation"


async def test_related_custom_source_field(tortoise_db):
    # Bug #2: related() on CustomFK.author where the FK uses source_field="author_fk"
    ann = await Author.create(name="Ann")
    cfk = await CustomFK.create(author=ann, note="x")
    out = await svc().related("models.CustomFK", str(cfk.id), "author", 1, 25, None)
    assert out["total"] == 1
    assert out["items"][0]["_pk"] == ann.id


# ============================================================
# export  — CSV injection guard
# ============================================================

async def test_export_csv_basic(tortoise_db):
    await Author.create(name="Ann", age=30)
    ctype, body = await svc().export("models.Author", "csv", None, [], None, None)
    assert "text/csv" in ctype
    text = body.decode()
    assert "Ann" in text
    rows = list(csv.reader(io.StringIO(text)))
    assert rows[0][0] == "id"  # header
    assert "name" in rows[0]


async def test_export_json(tortoise_db):
    await Author.create(name="Ann", age=30)
    ctype, body = await svc().export("models.Author", "json", None, [], None, None)
    assert "application/json" in ctype
    import json
    data = json.loads(body)
    assert isinstance(data, list) and data[0]["name"] == "Ann"


@pytest.mark.parametrize("payload", ["=cmd", "+cmd", "-cmd", "@cmd"])
async def test_export_csv_injection_guard(tortoise_db, payload):
    await Author.create(name=payload)
    _, body = await svc().export("models.Author", "csv", None, [], None, None)
    text = body.decode()
    assert f"'{payload}" in text


# ============================================================
# audit hook
# ============================================================

async def test_audit_on_create(tortoise_db):
    events = []
    async def hook(e):
        events.append(e)
    s = StudioService(StudioConfig(read_only=False, audit=hook))
    await s.create("models.Author", {"name": "X"}, None, "alice")
    assert len(events) == 1
    e = events[0]
    assert e["action"] == "create"
    assert e["model"] == "models.Author"
    assert e["actor"] == "alice"
    assert e["before"] is None
    assert e["after"]["name"] == "X"
    assert "at" in e


async def test_audit_on_update(tortoise_db):
    events = []
    async def hook(e):
        events.append(e)
    a = await Author.create(name="Old")
    s = StudioService(StudioConfig(read_only=False, audit=hook))
    await s.update("models.Author", str(a.id), {"name": "New"}, None, "bob")
    assert events[0]["action"] == "update"
    assert events[0]["before"]["name"] == "Old"
    assert events[0]["after"]["name"] == "New"


async def test_audit_on_delete(tortoise_db):
    events = []
    async def hook(e):
        events.append(e)
    a = await Author.create(name="X")
    s = StudioService(StudioConfig(read_only=False, audit=hook))
    await s.delete("models.Author", str(a.id), None, None)
    assert events[0]["action"] == "delete"
    assert events[0]["after"] is None


# ============================================================
# bulk delete
# ============================================================

async def test_bulk_delete(tortoise_db):
    a = await Author.create(name="A")
    b = await Author.create(name="B")
    c = await Author.create(name="C")
    n = await svc().bulk_delete("models.Author", [a.id, b.id], None, None)
    assert n == 2
    remaining = await Author.all().values_list("id", flat=True)
    assert list(remaining) == [c.id]


async def test_bulk_delete_capped(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc(max_bulk=2).bulk_delete("models.Author", [1, 2, 3], None, None)
    assert e.value.code == "too_many"


# ============================================================
# m2m
# ============================================================

async def test_m2m_add(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B", author=ann)
    t = await Tag.create(name="py")
    out = await svc().m2m("models.Book", str(bk.id), "tags", [t.id], True, None, None)
    assert out["count"] == 1
    assert await bk.tags.all().count() == 1


async def test_m2m_remove(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B", author=ann)
    t = await Tag.create(name="py")
    await bk.tags.add(t)
    await svc().m2m("models.Book", str(bk.id), "tags", [t.id], False, None, None)
    assert await bk.tags.all().count() == 0


async def test_m2m_non_m2m_relation_400(tortoise_db):
    bk = await Book.create(title="B", author=await Author.create(name="A"))
    with pytest.raises(StudioError) as e:
        await svc().m2m("models.Book", str(bk.id), "author", [1], True, None, None)
    assert e.value.code == "not_m2m"


async def test_m2m_missing_target_404(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B", author=ann)
    with pytest.raises(StudioError) as e:
        await svc().m2m("models.Book", str(bk.id), "tags", [99999], True, None, None)
    assert e.value.status == 404


# ============================================================
# v0.2.2 — FK / O2O virtual field handling
# ============================================================

async def test_create_with_fk(tortoise_db):
    ann = await Author.create(name="Ann")
    row = await svc().create("models.Book", {"title": "B1", "author": ann.id}, None, None)
    assert row["title"] == "B1"
    assert row["author"] == ann.id, "FK returned as pk"
    bk = await Book.get(id=row["_pk"])
    assert bk.author_id == ann.id


async def test_create_with_null_fk(tortoise_db):
    ann = await Author.create(name="Ann")
    row = await svc().create("models.Book", {"title": "B1", "author": ann.id, "editor": None}, None, None)
    bk = await Book.get(id=row["_pk"])
    assert bk.editor_id is None


async def test_create_bad_fk_target_404(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().create("models.Book", {"title": "B1", "author": 99999}, None, None)
    assert e.value.status == 404
    assert e.value.code == "not_found"


async def test_update_fk(tortoise_db):
    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    bk = await Book.create(title="B1", author=ann)
    row = await svc().update("models.Book", str(bk.id), {"author": bob.id}, None, None)
    assert row["author"] == bob.id
    bk = await Book.get(id=bk.id)
    assert bk.author_id == bob.id


async def test_update_fk_to_null(tortoise_db):
    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    bk = await Book.create(title="B1", author=ann, editor=bob)
    row = await svc().update("models.Book", str(bk.id), {"editor": None}, None, None)
    assert row["editor"] is None


async def test_update_bad_fk_target_404(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B1", author=ann)
    with pytest.raises(StudioError) as e:
        await svc().update("models.Book", str(bk.id), {"author": 99999}, None, None)
    assert e.value.status == 404


async def test_get_returns_fk_as_pk(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B1", author=ann)
    row = await svc().get("models.Book", str(bk.id), None)
    assert row["author"] == ann.id, "should be the pk, not Author(1)"


async def test_list_returns_fk_as_pk(tortoise_db):
    ann = await Author.create(name="Ann")
    await Book.create(title="B1", author=ann)
    out = await svc().list("models.Book", 1, 25, None, [], None, None)
    assert out["items"][0]["author"] == ann.id


async def test_export_includes_fk_pk(tortoise_db):
    ann = await Author.create(name="Ann")
    await Book.create(title="B1", author=ann)
    ctype, body = await svc().export("models.Book", "json", None, [], None, None)
    import json as _json
    data = _json.loads(body)
    assert data[0]["author"] == ann.id


async def test_create_o2o(tortoise_db):
    ann = await Author.create(name="Ann")
    row = await svc().create("models.Profile", {"author": ann.id, "website": "ann.io"}, None, None)
    assert row["author"] == ann.id
    p = await Profile.get(id=row["_pk"])
    assert p.author_id == ann.id


async def test_readonly_blocks_fk_create(tortoise_db):
    with pytest.raises(StudioError) as e:
        await StudioService(StudioConfig(read_only=True)).create(
            "models.Book", {"title": "B", "author": 1}, None, None)
    assert e.value.code == "read_only"


async def test_create_null_on_non_nullable_fk_400(tortoise_db):
    """Null on a non-nullable FK raises a clean StudioError, not a raw ValueError."""
    with pytest.raises(StudioError) as e:
        await svc().create("models.Book", {"title": "B1", "author": None}, None, None)
    assert e.value.status == 400
    assert e.value.code == "bad_request"
    assert "author" in e.value.message


async def test_update_null_on_non_nullable_fk_400(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B1", author=ann)
    with pytest.raises(StudioError) as e:
        await svc().update("models.Book", str(bk.id), {"author": None}, None, None)
    assert e.value.status == 400
    assert e.value.code == "bad_request"

# ============================================================
# v0.2.3 — FK display + filter traversal + schema limits
# ============================================================

async def test_schema_has_limits(tortoise_db):
    out = svc().schema()
    assert "limits" in out
    assert out["limits"]["max_bulk"] == 500
    assert out["limits"]["default_page_size"] == 25
    assert out["limits"]["max_page_size"] == 200


async def test_list_includes_fk_display(tortoise_db):
    ann = await Author.create(name="Ann")
    await Book.create(title="B1", author=ann)
    out = await svc().list("models.Book", 1, 25, None, [], None, None)
    row = out["items"][0]
    assert row["author"] == ann.id
    assert row["author_display"] == "Ann"


async def test_list_null_fk_no_display(tortoise_db):
    ann = await Author.create(name="Ann")
    await Book.create(title="B1", author=ann, editor=None)
    out = await svc().list("models.Book", 1, 25, None, [], None, None)
    row = out["items"][0]
    assert row["editor"] is None
    assert "editor_display" not in row  # not present when null


async def test_get_includes_fk_display(tortoise_db):
    ann = await Author.create(name="Ann")
    bk = await Book.create(title="B1", author=ann)
    row = await svc().get("models.Book", str(bk.id), None)
    assert row["author_display"] == "Ann"


async def test_batch_display_two_rows(tortoise_db):
    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    await Book.create(title="B1", author=ann)
    await Book.create(title="B2", author=bob)
    out = await svc().list("models.Book", 1, 25, "title", [], None, None)
    displays = [r["author_display"] for r in out["items"]]
    assert displays == ["Ann", "Bob"]


async def test_filter_by_author_name(tortoise_db):
    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    await Book.create(title="B1", author=ann)
    await Book.create(title="B2", author=bob)
    out = await svc().list("models.Book", 1, 25, None,
                           [{"field": "author.name", "op": "icontains", "value": "ann"}],
                           None, None)
    assert out["total"] == 1
    assert out["items"][0]["title"] == "B1"


async def test_sort_by_author_name(tortoise_db):
    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    await Book.create(title="B_z", author=bob)
    await Book.create(title="B_a", author=ann)
    out = await svc().list("models.Book", 1, 25, "author.name", [], None, None)
    assert [r["title"] for r in out["items"]] == ["B_a", "B_z"]


async def test_coerce_ignores_display_keys(tortoise_db):
    ann = await Author.create(name="Ann")
    # client sends author + stale author_display — display is ignored, author set
    row = await svc().create("models.Book", {"title": "B1", "author": ann.id, "author_display": "OLD"}, None, None)
    assert row["author_display"] == "Ann"  # freshly computed, not "OLD"


async def test_create_returns_display(tortoise_db):
    ann = await Author.create(name="Ann")
    row = await svc().create("models.Book", {"title": "B1", "author": ann.id}, None, None)
    assert row["author"] == ann.id
    assert row["author_display"] == "Ann"


async def test_update_returns_display(tortoise_db):
    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    bk = await Book.create(title="B1", author=ann)
    row = await svc().update("models.Book", str(bk.id), {"author": bob.id}, None, None)
    assert row["author"] == bob.id
    assert row["author_display"] == "Bob"


async def test_related_returns_display(tortoise_db):
    ann = await Author.create(name="Ann")
    await Book.create(title="B1", author=ann)
    out = await svc().related("models.Author", str(ann.id), "books", 1, 25, None)
    # Book row should have its own author display
    assert out["items"][0]["author_display"] == "Ann"
