"""v1.0.0 — the stable public contract is pinned here.

Any change to a name or shape in this file is a BREAKING CHANGE and requires a
major version bump. Internal refactors may proceed freely as long as these
tests stay green. The frozen surface covers:

* the package's public exports;
* the ``Studio`` constructor keyword names;
* the request/response/error objects every adapter speaks;
* the plugin declaration dataclasses;
* the canonical HTTP route table and error-code vocabulary;
* the top-level ``/api/schema`` shape and its ``limits`` keys.
"""
from __future__ import annotations

import dataclasses
import inspect
import pathlib
import re

import tortoise_orm_studio as pkg
from tortoise_orm_studio import Studio, StudioError, StudioRequest, StudioResponse
from tortoise_orm_studio.core import handler as handler_mod
from tortoise_orm_studio.core.http import error_response, json_response
from tortoise_orm_studio.plugins import PluginAction, PluginRoute, StudioPlugin

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src" / "tortoise_orm_studio"


def test_public_exports_are_frozen():
    assert pkg.__all__ == [
        "Studio", "StudioRequest", "StudioResponse", "StudioError",
        "StudioPlugin", "PluginRoute", "PluginAction",
        "basic_auth", "bearer_token",
    ]
    for name in pkg.__all__:
        assert hasattr(pkg, name), f"public export {name} is missing"


def test_studio_constructor_keywords_are_frozen():
    params = list(inspect.signature(Studio.__init__).parameters)
    assert params == [
        "self", "read_only", "auth", "allow_remote", "allow_models", "deny_models",
        "audit", "permissions", "scope", "rate_limiter", "cursor_secret",
        "ai_filter", "ai_timeout", "ai_max_prompt", "plugins", "locale", "limits",
    ]


def test_studio_public_methods_are_frozen():
    for name in ("register", "handle", "asgi", "mount"):
        assert callable(getattr(Studio, name, None)), f"Studio.{name} was removed"


def test_request_response_fields_are_frozen():
    assert [f.name for f in dataclasses.fields(StudioRequest)] == [
        "method", "path", "query", "headers", "body", "client", "state", "raw",
    ]
    assert [f.name for f in dataclasses.fields(StudioResponse)] == [
        "status", "headers", "body",
    ]
    req = StudioRequest("GET", "/api/health", {"q": ["a", "b"]})
    assert req.q("q") == "a"
    assert req.q("missing", "fallback") == "fallback"
    assert req.json() == {}


def test_error_shape_is_frozen():
    err = StudioError(418, "teapot", "short and stout", {"x-test": "1"}, {"index": 2})
    assert (err.status, err.code, err.message) == (418, "teapot", "short and stout")
    resp = error_response(err)
    assert resp.status == 418
    assert resp.headers["x-test"] == "1"
    assert resp.headers["content-type"] == "application/json; charset=utf-8"
    import json as _json
    assert _json.loads(resp.body) == {"error": {
        "code": "teapot", "message": "short and stout", "index": 2,
    }}
    assert json_response({"ok": True}, 201).status == 201


def test_plugin_dataclasses_are_frozen():
    assert [f.name for f in dataclasses.fields(PluginRoute)] == [
        "method", "path", "handler", "summary",
    ]
    assert [f.name for f in dataclasses.fields(PluginAction)] == [
        "id", "label", "path", "description",
    ]
    for name in ("configure", "routes", "ui_actions", "schema"):
        assert callable(getattr(StudioPlugin, name, None)), f"StudioPlugin.{name} was removed"


def test_canonical_route_table_is_frozen():
    routes = [(method, rx.pattern, name) for method, rx, name in handler_mod.ROUTES]
    assert routes == [
        ("GET", r"/api/health$", "health"),
        ("GET", r"/api/schema$", "schema"),
        ("GET", r"/api/er$", "er"),
        ("GET", r"/api/connections$", "connections"),
        ("GET", r"/api/migrations$", "migrations"),
        ("GET", r"/api/migrations/pending$", "migrations_pending"),
        ("GET", r"/api/audit$", "audit_log"),
        ("POST", r"/api/query/preview$", "preview"),
        ("POST", r"/api/batch$", "batch"),
        ("POST", r"/api/ai/filter$", "ai_filter"),
        ("GET", r"/api/models/(?P<m>[^/]+)$", "list"),
        ("POST", r"/api/models/(?P<m>[^/]+)$", "create"),
        ("GET", r"/api/models/(?P<m>[^/]+)/export$", "export"),
        ("GET", r"/api/models/(?P<m>[^/]+)/pydantic$", "pydantic"),
        ("POST", r"/api/models/(?P<m>[^/]+)/bulk-delete$", "bulk_delete"),
        ("GET", r"/api/models/(?P<m>[^/]+)/(?P<pk>[^/]+)$", "get"),
        ("PATCH", r"/api/models/(?P<m>[^/]+)/(?P<pk>[^/]+)$", "update"),
        ("DELETE", r"/api/models/(?P<m>[^/]+)/(?P<pk>[^/]+)$", "delete"),
        ("GET", r"/api/models/(?P<m>[^/]+)/(?P<pk>[^/]+)/(?P<rel>[^/]+)$", "related"),
        ("POST", r"/api/models/(?P<m>[^/]+)/(?P<pk>[^/]+)/(?P<rel>[^/]+)$", "m2m_add"),
        ("DELETE", r"/api/models/(?P<m>[^/]+)/(?P<pk>[^/]+)/(?P<rel>[^/]+)$", "m2m_remove"),
    ]


def test_error_code_vocabulary_is_frozen():
    codes = set()
    for path in SRC.rglob("*.py"):
        codes.update(re.findall(r'StudioError\(\s*\d+\s*,\s*"([a-z0-9_]+)"', path.read_text(encoding="utf-8")))
    assert codes == {
        "bad_ai_output", "bad_connection", "bad_cursor", "bad_filter", "bad_request",
        "bad_sort", "readonly_field", "too_many", "unknown_field", "unauthorized",
        "csrf", "field_forbidden", "forbidden", "read_only", "not_available",
        "not_found", "unknown_model", "unknown_relation", "conflict", "integrity_error",
        "rate_limited", "internal", "ai_error", "ai_timeout", "not_m2m",
    }


def test_schema_shape_is_frozen(tortoise_db):
    # The service builds the stable core; the handler adds the v0.9.0 keys.
    from tortoise_orm_studio.core.config import StudioConfig
    from tortoise_orm_studio.core.service import StudioService
    core = StudioService(StudioConfig()).schema()
    assert set(core) == {"read_only", "features", "models", "connections", "limits"}
    assert set(core["features"]) == {"ai_filter"}
    assert set(core["limits"]) == {
        "default_page_size", "max_page_size", "max_bulk", "max_batch", "max_export_rows",
    }
