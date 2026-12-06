"""v0.5.0 - large-table behaviour: capped export, documented count cost."""
from __future__ import annotations

import csv
import io
import json

from tests.models import Author
from tortoise_orm_studio.core.config import StudioConfig
from tortoise_orm_studio.core.service import StudioService


def svc(**kw):
    return StudioService(StudioConfig(read_only=True, **kw))


async def seed(n, start=0):
    return [await Author.create(name=f"A{i}", age=i) for i in range(start, start + n)]


async def test_schema_exposes_export_cap(tortoise_db):
    limits = svc(max_export_rows=7).schema()["limits"]
    assert limits["max_export_rows"] == 7
    assert svc().schema()["limits"]["max_export_rows"] == 10000


async def test_export_json_is_capped(tortoise_db):
    await seed(12)
    _, body = await svc(max_export_rows=5).export("models.Author", "json", None, [], None, None)
    data = json.loads(body)
    assert len(data) == 5
    assert [r["name"] for r in data] == ["A0", "A1", "A2", "A3", "A4"]


async def test_export_csv_is_capped(tortoise_db):
    await seed(12)
    _, body = await svc(max_export_rows=3).export("models.Author", "csv", None, [], None, None)
    rows = list(csv.reader(io.StringIO(body.decode())))
    assert len(rows) == 4  # header + 3 rows
    assert rows[1][1] == "A0"


async def test_export_cap_applies_after_filters(tortoise_db):
    await seed(10)
    _, body = await svc(max_export_rows=2).export(
        "models.Author", "json", None,
        [{"field": "age", "op": "gte", "value": 5}], None, None)
    data = json.loads(body)
    assert len(data) == 2
    assert [r["age"] for r in data] == [5, 6]


async def test_export_cap_applies_after_scope(tortoise_db):
    await seed(10)
    from tortoise.expressions import Q
    s = StudioService(StudioConfig(read_only=True, max_export_rows=2,
                                   scope=lambda model, action: Q(pk__gte=3)))
    _, body = await s.export("models.Author", "json", None, [], None, None)
    data = json.loads(body)
    assert len(data) == 2
    assert [r["age"] for r in data] == [2, 3]  # pk>=3 -> ages 2,3


async def test_list_count_stays_correct_on_a_large_table(tortoise_db):
    await seed(60)
    out = await svc().list("models.Author", 1, 25, None, [], None, None)
    assert out["total"] == 60
    assert len(out["items"]) == 25
    assert out["page"] == 1


async def test_export_cap_zero_returns_empty(tortoise_db):
    await seed(3)
    _, body = await svc(max_export_rows=0).export("models.Author", "json", None, [], None, None)
    assert json.loads(body) == []
