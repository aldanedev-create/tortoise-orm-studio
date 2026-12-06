"""v0.5.0 - optional host-supplied AI filter hook (G3)."""
from __future__ import annotations

import asyncio
import json

import pytest

from tests.models import Author
from tortoise_orm_studio.core import ai as A
from tortoise_orm_studio.core.config import ModelConfig, StudioConfig
from tortoise_orm_studio.core.http import StudioError, StudioRequest
from tortoise_orm_studio.core.service import StudioService


def svc(**kw):
    return StudioService(StudioConfig(read_only=False, **kw))


def desc_for(**kw):
    cfg = StudioConfig(**kw)
    return StudioService(cfg)._ctx("models.Author")[1]


def make(method="GET", path="/api/health", headers=None, body=b""):
    return StudioRequest(method=method, path=path, headers=headers or {}, body=body,
                         client="127.0.0.1")


# ---- prompt building

def test_prompt_has_schema_but_no_row_data(tortoise_db):
    d = desc_for()
    prompt = A.build_prompt(d, "active users")
    assert "name" in prompt and "enum" in prompt
    assert "choices" in prompt.lower()
    assert "email" in prompt
    assert "Ann" not in prompt and "ann@x.io" not in prompt


def test_prompt_excludes_hidden_and_excluded_fields(tortoise_db):
    cfg = StudioConfig()
    cfg.model_cfg[Author] = ModelConfig(exclude=["password_hash"])
    s = StudioService(cfg)
    s.permissions = __import__(
        "tortoise_orm_studio.core.permissions", fromlist=["Permissions"]
    ).Permissions(lambda model, field, action: not (model == "models.Author" and field == "email"))
    d = s._ctx("models.Author")[1]
    prompt = A.build_prompt(d, "x")
    assert "password_hash" not in prompt
    assert "email" not in prompt
    assert "name" in prompt


def test_prompt_truncates_user_text(tortoise_db):
    prompt = A.build_prompt(desc_for(), "x" * 5000, max_chars=50)
    assert "x" * 50 in prompt
    assert "x" * 51 not in prompt


# ---- strict parsing / whitelist

def test_parse_strips_code_fences(tortoise_db):
    d = desc_for()
    raw = '```json\n[{"field":"name","op":"eq","value":"Ann"}]\n```'
    assert A.parse_response(raw, d, {}) == [{"field": "name", "op": "eq", "value": "Ann"}]


def test_parse_accepts_plain_json(tortoise_db):
    d = desc_for()
    raw = '[{"field":"age","op":"gte","value":18}]'
    assert A.parse_response(raw, d, {})[0]["value"] == 18


@pytest.mark.parametrize("raw", ["not json", "{bad}", '{"field":"name"}', "42"])
def test_parse_rejects_bad_json_shapes(tortoise_db, raw):
    with pytest.raises(StudioError) as e:
        A.parse_response(raw, desc_for(), {})
    assert e.value.code == "bad_ai_output"


@pytest.mark.parametrize("raw", [
    '[{"field":"nope","op":"eq","value":1}]',              # unknown field
    '[{"field":"name","op":"drop","value":1}]',            # unknown operator
    '[{"field":"name","op":"eq","value":1,"sql":"DROP"}]',  # extra key / injection
    '[{"field":"metadata","op":"eq","value":{}}]',          # unfilterable kind
])
def test_parse_rejects_untrusted_output(tortoise_db, raw):
    with pytest.raises(StudioError) as e:
        A.parse_response(raw, desc_for(), {})
    assert e.value.code == "bad_ai_output"


# ---- service hook behaviour

async def test_missing_hook_returns_not_available(tortoise_db):
    with pytest.raises(StudioError) as e:
        await svc().ai_filter("models.Author", "x")
    assert e.value.code == "not_available" and e.value.status == 404


async def test_hook_returns_reviewable_filters(tortoise_db):
    async def hook(prompt, task):
        return '[{"field":"name","op":"icontains","value":"Ann"}]'
    out = await svc(ai_filter=hook).ai_filter("models.Author", "find Ann")
    assert out["text"] == "find Ann"
    assert out["filters"] == [{"field": "name", "op": "icontains", "value": "Ann"}]


async def test_hook_prompt_carries_task_and_no_rows(tortoise_db, seeded):
    seen = {}

    async def hook(prompt, task):
        seen["prompt"], seen["task"] = prompt, task
        return "[]"
    await svc(ai_filter=hook).ai_filter("models.Author", "anything")
    assert seen["task"] == "filter"
    assert "anything" in seen["prompt"]
    assert "Ann" not in seen["prompt"]


async def test_hook_timeout_maps_to_504(tortoise_db):
    async def slow(prompt, task):
        await asyncio.sleep(1)
        return "[]"
    with pytest.raises(StudioError) as e:
        await svc(ai_filter=slow, ai_timeout=0.01).ai_filter("models.Author", "x")
    assert e.value.code == "ai_timeout" and e.value.status == 504


async def test_hook_error_maps_to_502(tortoise_db):
    async def boom(prompt, task):
        raise RuntimeError("model down")
    with pytest.raises(StudioError) as e:
        await svc(ai_filter=boom).ai_filter("models.Author", "x")
    assert e.value.code == "ai_error" and e.value.status == 502


async def test_bad_output_maps_to_bad_ai_output(tortoise_db):
    async def bad(prompt, task):
        return 'DROP TABLE authors'
    with pytest.raises(StudioError) as e:
        await svc(ai_filter=bad).ai_filter("models.Author", "x")
    assert e.value.code == "bad_ai_output"


async def test_schema_feature_flag(tortoise_db):
    async def hook(prompt, task):
        return "[]"
    assert svc().schema()["features"]["ai_filter"] is False
    assert svc(ai_filter=hook).schema()["features"]["ai_filter"] is True


# ---- handler route

async def test_route_hidden_without_hook(handler_rw):
    r = await handler_rw.handle(make("POST", "/api/v1/ai/filter",
                                     {"x-requested-with": "studio"},
                                     json.dumps({"model": "models.Author", "text": "x"}).encode()))
    assert r.status == 404
    assert json.loads(r.body)["error"]["code"] == "not_available"


async def test_route_requires_csrf(handler_rw):
    r = await handler_rw.handle(make("POST", "/api/v1/ai/filter", body=b"{}"))
    assert r.status == 403
    assert json.loads(r.body)["error"]["code"] == "csrf"


async def test_route_alias(tortoise_db):
    from tortoise_orm_studio import Studio
    async def hook(prompt, task):
        return '[{"field":"name","op":"eq","value":"Ann"}]'
    studio = Studio(read_only=False, ai_filter=hook)
    body = json.dumps({"model": "models.Author", "text": "x"}).encode()
    out = []
    for path in ("/api/ai/filter", "/api/v1/ai/filter"):
        r = await studio.handle(make("POST", path, {"x-requested-with": "studio"}, body))
        assert r.status == 200, r.body
        out.append(json.loads(r.body))
    assert out[0]["filters"] == out[1]["filters"]
