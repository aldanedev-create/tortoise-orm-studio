"""v0.5.0 - non-pk `to_field` foreign keys (incl. custom source_field)."""
from __future__ import annotations

import pytest

from tests.models import Member, MemberAlias, Org
from tortoise_orm_studio.core import introspect as I
from tortoise_orm_studio.core.config import StudioConfig
from tortoise_orm_studio.core.http import StudioError
from tortoise_orm_studio.core.service import StudioService


def svc(read_only=False, **kw):
    return StudioService(StudioConfig(read_only=read_only, **kw))


@pytest.fixture
async def orgs(tortoise_db):
    return await Org.create(code="ACME", name="Acme"), await Org.create(code="GLOBEX", name="Globex")


async def test_describe_uses_to_field(tortoise_db):
    d = I.describe(Member, StudioConfig())
    f = next(x for x in d["fields"] if x["name"] == "org")
    assert f["kind"] == "fk"
    assert f["related_pk"] == "code"
    assert f["pk_kind"] == "string"
    assert f["column"] == "org_id"
    r = next(x for x in d["relations"] if x["name"] == "org")
    assert r["related_pk"] == "code"
    assert r["pk_kind"] == "string"


async def test_describe_to_field_with_source_field(tortoise_db):
    d = I.describe(MemberAlias, StudioConfig())
    f = next(x for x in d["fields"] if x["name"] == "org")
    assert f["related_pk"] == "code"
    assert f["column"] == "org_id"  # Python attribute; DB column is org_code


async def test_create_with_to_field_fk(tortoise_db, orgs):
    row = await svc().create("models.Member", {"org": "ACME", "note": "hi"}, None, None)
    assert row["org"] == "ACME"
    obj = await Member.get(pk=row["_pk"])
    assert obj.org_id == "ACME"


async def test_create_with_source_field_to_field(tortoise_db, orgs):
    row = await svc().create("models.MemberAlias", {"org": "GLOBEX"}, None, None)
    assert row["org"] == "GLOBEX"
    obj = await MemberAlias.get(pk=row["_pk"])
    assert obj.org_id == "GLOBEX"


async def test_create_bad_to_field_target_404(tortoise_db, orgs):
    with pytest.raises(StudioError) as e:
        await svc().create("models.Member", {"org": "NOPE"}, None, None)
    assert e.value.code == "not_found"
    assert await Member.all().count() == 0


async def test_update_to_field_fk(tortoise_db, orgs):
    m = await Member.create(org_id="ACME", note="x")
    row = await svc().update("models.Member", str(m.id), {"org": "GLOBEX"}, None, None)
    assert row["org"] == "GLOBEX"
    assert (await Member.get(pk=m.id)).org_id == "GLOBEX"


async def test_get_and_list_return_to_field_value(tortoise_db, orgs):
    m = await Member.create(org_id="ACME", note="x")
    got = await svc().get("models.Member", str(m.id), None)
    assert got["org"] == "ACME"
    listed = await svc().list("models.Member", 1, 25, None, [], None, None)
    assert listed["items"][0]["org"] == "ACME"


async def test_related_fk_uses_to_field(tortoise_db, orgs):
    m = await Member.create(org_id="ACME", note="x")
    out = await svc().related("models.Member", str(m.id), "org", 1, 25, None)
    assert out["items"][0]["code"] == "ACME"
    assert out["items"][0]["name"] == "Acme"


async def test_related_backward_uses_to_field(tortoise_db, orgs):
    await Member.create(org_id="ACME", note="x")
    out = await svc().related("models.Org", str(orgs[0].id), "members", 1, 25, None)
    assert out["total"] == 1
    assert out["items"][0]["note"] == "x"


async def test_batch_create_with_to_field_fk(tortoise_db, orgs):
    out = await svc().batch([
        {"op": "create", "model": "models.Member", "data": {"org": "ACME"}},
        {"op": "create", "model": "models.MemberAlias", "data": {"org": "GLOBEX"}},
    ], None, None)
    assert out["count"] == 2
    assert await Member.all().count() == 1
    assert await MemberAlias.all().count() == 1


async def test_fk_display_uses_to_field(tortoise_db, orgs):
    cfg = StudioConfig()
    from tests.models import Org as OrgModel
    cfg.model_cfg[OrgModel] = __import__(
        "tortoise_orm_studio.core.config", fromlist=["ModelConfig"]
    ).ModelConfig(list_display=["code", "name"])
    s = StudioService(cfg)
    await Member.create(org_id="ACME", note="x")
    out = await s.list("models.Member", 1, 25, None, [], None, None)
    assert out["items"][0]["org_display"] == "Acme"  # display field skips the to_field
