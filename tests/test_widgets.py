"""Schema contract the typed widgets depend on. Protects the JSON shape that
static/widgets.js will consume — runs today, before widgets.js exists."""
from __future__ import annotations
import pytest

from tortoise_orm_studio.core import introspect as I
from tortoise_orm_studio.core.config import StudioConfig


ALL_KINDS = {
    "bool", "int", "float", "decimal", "string", "text", "enum",
    "date", "time", "datetime", "json", "binary", "uuid",
    "fk", "o2o",
}


def _describes():
    for key, model in I.all_models().items():
        yield key, I.describe(model, StudioConfig())


async def test_every_field_has_a_kind(tortoise_db):
    for key, desc in _describes():
        for f in desc["fields"]:
            assert "kind" in f, f"{key}.{f.get('name')} missing 'kind'"
            assert f["kind"] in ALL_KINDS, f"{key}.{f['name']} has unexpected kind {f['kind']!r}"


async def test_every_field_has_required_keys(tortoise_db):
    required = {"name", "kind", "pk", "null", "readonly"}
    for key, desc in _describes():
        for f in desc["fields"]:
            missing = required - set(f)
            assert not missing, f"{key}.{f['name']} missing {missing}"


async def test_enum_fields_have_choices(tortoise_db):
    for key, desc in _describes():
        for f in desc["fields"]:
            if f["kind"] == "enum":
                assert "choices" in f, f"{key}.{f['name']} is enum but has no 'choices'"
                assert isinstance(f["choices"], list)
                assert all(isinstance(c, str) for c in f["choices"]), \
                    f"{key}.{f['name']} choices are not strings: {f['choices']}"


async def test_enum_choices_are_json_safe(tortoise_db):
    """Widgets render choices as <option value=...>. Must be plain strings."""
    import json
    for key, desc in _describes():
        for f in desc["fields"]:
            if f["kind"] == "enum":
                json.dumps(f["choices"])  # raises if any choice isn't serializable


async def test_string_fields_have_max_length_or_none(tortoise_db):
    for key, desc in _describes():
        for f in desc["fields"]:
            if f["kind"] == "string":
                assert "max_length" in f
                assert f["max_length"] is None or isinstance(f["max_length"], int)


async def test_pk_field_is_marked(tortoise_db):
    for key, desc in _describes():
        pks = [f for f in desc["fields"] if f["pk"]]
        assert len(pks) == 1, f"{key} has {len(pks)} pk fields"


async def test_readonly_fields_present(tortoise_db):
    """Every field has an explicit readonly flag — widgets disable those inputs."""
    for key, desc in _describes():
        for f in desc["fields"]:
            assert isinstance(f["readonly"], bool), \
                f"{key}.{f['name']} readonly is not a bool"


async def test_nullable_fields_present(tortoise_db):
    for key, desc in _describes():
        for f in desc["fields"]:
            assert isinstance(f["null"], bool), f"{key}.{f['name']} null is not a bool"


async def test_widget_kinds_covered(tortoise_db):
    """Every kind a widget renders must appear in the test models — otherwise
    the widget is untested in this project."""
    seen = {f["kind"] for _, d in _describes() for f in d["fields"]}
    # These are the kinds we expect tests/models.py to exercise
    expected = {"bool", "int", "float", "decimal", "string", "text",
                "enum", "date", "datetime", "json", "binary"}
    missing = expected - seen
    assert not missing, f"Test models don't cover widget kinds: {missing}"
