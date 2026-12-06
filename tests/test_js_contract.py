"""`_types.d.ts` must describe what the API actually returns.

The JS side is type-checked from JSDoc, but the declarations were hand-written
once and never verified against the Python responses. This test parses the
declared field names and compares them to live responses from `/api/schema`,
the list route and the related route, so the two sides cannot drift silently.
"""
from __future__ import annotations

import pathlib
import re
from typing import Set

import httpx
import pytest
from tortoise import connections

from tortoise_orm_studio import Studio

ROOT = pathlib.Path(__file__).resolve().parent.parent
TYPES = (ROOT / "src" / "tortoise_orm_studio" / "static" / "_types.d.ts").read_text(encoding="utf-8")


def declared_fields(type_name: str) -> Set[str]:
    """Return the property names of a `type X = { ... };` declaration.

    Handles both multi-line blocks and single-line declarations such as
    ``type FilterPath = { kind: FieldKind; traversal: boolean };``.
    """
    pattern = r"^type\s+" + re.escape(type_name) + r"\s*=\s*\{([^}]*)\};"
    match = re.search(pattern, TYPES, flags=re.M | re.S)
    assert match, f"type {type_name} is not declared in _types.d.ts"
    body = match.group(1)
    # Top-level properties are either indented two spaces on their own line
    # or separated by `;` on a single line. Nested object literals (deeper
    # indentation) are excluded by requiring exactly two spaces.
    if "\n" in body:
        return set(re.findall(r"^  (\w+)\??\s*:", body, flags=re.M))
    return set(re.findall(r"(?:\{|^|;)\s*(\w+)\??\s*:", body))


@pytest.fixture
async def api(tortoise_db, seeded):
    studio = Studio(read_only=False)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=studio.asgi()),
                                 base_url="http://127.0.0.1") as client:
        yield client
    await connections.close_all()


async def test_schema_type_matches_api(api):
    resp = await api.get("/api/schema")
    assert resp.status_code == 200
    data = resp.json()
    assert declared_fields("Schema") == set(data), "Schema type drifted from /api/schema"


async def test_limits_type_matches_api(api):
    data = (await api.get("/api/schema")).json()
    assert declared_fields("Limits") == set(data["limits"])


async def test_model_desc_type_matches_api(api):
    models = (await api.get("/api/schema")).json()["models"]
    assert models, "no models described"
    assert declared_fields("ModelDesc") == set(models[0])


async def test_field_type_matches_api(api):
    models = (await api.get("/api/schema")).json()["models"]
    fields = [f for m in models for f in m["fields"]]
    assert fields, "no fields described"
    declared = declared_fields("Field")
    for field in fields:
        extra = set(field) - declared
        assert not extra, f"Field type is missing API keys: {sorted(extra)}"
        # Optional keys in the declaration may be absent, but every declared
        # required key (no `?`) must really be present.
        match = re.search(r"^type\s+Field\s*=\s*\{(.*?)^\};", TYPES, flags=re.M | re.S)
        required = set(re.findall(r"^  (\w+)\s*:", match.group(1), flags=re.M))
        missing = required - set(field)
        assert not missing, f"Field type declares required keys the API omits: {sorted(missing)}"


async def test_relation_type_matches_api(api):
    models = (await api.get("/api/schema")).json()["models"]
    relations = [r for m in models for r in m["relations"]]
    assert relations, "no relations described by the fixture models"
    assert declared_fields("Relation") >= set(relations[0]) | set(relations[-1])


async def test_filter_path_type_matches_api(api):
    models = (await api.get("/api/schema")).json()["models"]
    paths = [p for m in models for p in m["filter_paths"].values()]
    assert paths, "no filter paths described"
    assert declared_fields("FilterPath") >= set(paths[0])


async def test_list_response_type_matches_api(api):
    data = (await api.get("/api/models/models.Author")).json()
    assert declared_fields("ListResponse") >= set(data), "ListResponse type drifted from the list route"


async def test_related_route_returns_the_same_list_shape(api):
    data = (await api.get("/api/models/models.Author/1/books")).json()
    assert declared_fields("ListResponse") >= set(data), "related route uses a different page shape"


async def test_error_response_type_matches_api(api):
    resp = await api.get("/api/models/does.not.Exist")
    assert resp.status_code == 404
    data = resp.json()
    assert declared_fields("ErrorResponse") == set(data), "ErrorResponse type drifted from the API"
    assert declared_fields("ErrorResponse") == {"error"}
    assert declared_fields("ErrorResponse") | {"code", "message"} >= set(data["error"])
