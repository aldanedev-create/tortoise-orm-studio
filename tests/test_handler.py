from __future__ import annotations

import base64
import json

import pytest

from tortoise_orm_studio import Studio, basic_auth
from tortoise_orm_studio.core.http import StudioRequest


def make(method="GET", path="/api/health", client="127.0.0.1", headers=None,
         query=None, body=b"", state=None):
    return StudioRequest(method=method, path=path, client=client,
                         headers=headers or {}, query=query or {}, body=body,
                         state=state or {})


# ───────────── guard: localhost ─────────────

class TestLocalhostGuard:
    async def test_loopback_ok(self, handler_ro):
        for ip in ("127.0.0.1", "::1", "localhost"):
            r = await handler_ro.handle(make(client=ip))
            assert r.status == 200

    async def test_remote_blocked(self, handler_ro):
        r = await handler_ro.handle(make(client="1.2.3.4"))
        assert r.status == 403
        assert json.loads(r.body)["error"]["code"] == "forbidden"

    async def test_missing_client_blocked(self, handler_ro):
        r = await handler_ro.handle(make(client=None))
        assert r.status == 403

    async def test_x_forwarded_for_blocked(self, handler_ro):
        r = await handler_ro.handle(make(headers={"x-forwarded-for": "1.2.3.4"}))
        assert r.status == 403

    async def test_forwarded_header_blocked(self, handler_ro):
        r = await handler_ro.handle(make(headers={"forwarded": "for=1.2.3.4"}))
        assert r.status == 403

    async def test_allow_remote_bypasses(self, tortoise_db):
        h = Studio(allow_remote=True).handler
        r = await h.handle(make(client="1.2.3.4"))
        assert r.status == 200


# ───────────── guard: auth ─────────────

class TestAuthGuard:
    async def test_auth_blocks_anonymous(self, tortoise_db):
        h = Studio(auth=basic_auth("admin", "pw")).handler
        r = await h.handle(make(client="1.2.3.4"))
        assert r.status == 401
        assert "www-authenticate" in r.headers

    async def test_auth_accepts_valid(self, tortoise_db):
        h = Studio(auth=basic_auth("admin", "pw")).handler
        token = base64.b64encode(b"admin:pw").decode()
        r = await h.handle(make(client="1.2.3.4",
                               headers={"authorization": f"Basic {token}"}))
        assert r.status == 200

    async def test_auth_takes_priority_over_localhost(self, tortoise_db):
        # even from 127.0.0.1, a configured auth requires the header
        h = Studio(auth=basic_auth("admin", "pw")).handler
        r = await h.handle(make(client="127.0.0.1"))
        assert r.status == 401

    async def test_async_auth_hook(self, tortoise_db):
        async def hook(req):
            return req.headers.get("x-ok") == "1"
        h = Studio(auth=hook).handler
        assert (await h.handle(make(client="1.2.3.4"))).status == 401
        assert (await h.handle(make(client="1.2.3.4", headers={"x-ok": "1"}))).status == 200

    async def test_auth_can_set_user(self, tortoise_db):
        def hook(req):
            req.state["user"] = "alice"
            return True
        s = Studio(auth=hook, read_only=False)
        # User should end up in audit; we just verify the guard doesn't drop it
        r = await s.handler.handle(make(method="POST", path="/api/models/models.Author",
                                        client="1.2.3.4",
                                        headers={"x-requested-with": "studio"},
                                        body=b'{"name":"X"}'))
        assert r.status == 201


# ───────────── guard: CSRF ─────────────

class TestCSRF:
    async def test_post_without_header_blocked(self, handler_rw):
        r = await handler_rw.handle(make(method="POST", path="/api/models/models.Author"))
        assert r.status == 403
        assert json.loads(r.body)["error"]["code"] == "csrf"

    async def test_post_with_header_ok(self, handler_rw):
        r = await handler_rw.handle(make(method="POST", path="/api/models/models.Author",
                                          headers={"x-requested-with": "studio"},
                                          body=b'{"name":"X"}'))
        assert r.status == 201

    async def test_mismatched_origin_blocked(self, handler_rw):
        r = await handler_rw.handle(make(method="POST", path="/api/models/models.Author",
                                          headers={"x-requested-with": "studio",
                                                   "origin": "http://evil.com",
                                                   "host": "127.0.0.1"}))
        assert r.status == 403

    async def test_matching_origin_ok(self, handler_rw):
        r = await handler_rw.handle(make(method="POST", path="/api/models/models.Author",
                                          headers={"x-requested-with": "studio",
                                                   "origin": "http://127.0.0.1",
                                                   "host": "127.0.0.1"},
                                          body=b'{"name":"X"}'))
        assert r.status == 201

    async def test_delete_requires_header(self, handler_rw, tortoise_db):
        from tests.models import Author
        a = await Author.create(name="A")
        r = await handler_rw.handle(make(method="DELETE",
                                          path=f"/api/models/models.Author/{a.id}"))
        assert r.status == 403
        assert json.loads(r.body)["error"]["code"] == "csrf"


# ───────────── routes ─────────────

class TestRoutes:
    async def test_health(self, handler_ro):
        r = await handler_ro.handle(make())
        assert r.status == 200
        assert json.loads(r.body)["ok"] is True
        assert json.loads(r.body)["read_only"] is True

    async def test_health_read_write(self, handler_rw):
        r = await handler_rw.handle(make())
        assert json.loads(r.body)["read_only"] is False

    async def test_schema(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/schema"))
        data = json.loads(r.body)
        assert "models" in data
        assert any(m["key"] == "models.Author" for m in data["models"])

    async def test_connections(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/connections"))
        assert "default" in json.loads(r.body)["connections"]

    async def test_er(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/er"))
        assert json.loads(r.body)["mermaid"].startswith("erDiagram")

    async def test_migrations_available_false(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/migrations"))
        assert "available" in json.loads(r.body)

    async def test_pydantic(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author/pydantic"))
        assert "pydantic_model_creator" in json.loads(r.body)["code"]

    async def test_list_empty(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author"))
        data = json.loads(r.body)
        assert data["items"] == [] and data["total"] == 0

    async def test_unknown_model_404(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Nope"))
        assert r.status == 404
        assert json.loads(r.body)["error"]["code"] == "unknown_model"

    async def test_unknown_route_404(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/nothing-here"))
        assert r.status == 404

    async def test_create_read_only_403(self, handler_ro):
        r = await handler_ro.handle(make(method="POST", path="/api/models/models.Author",
                                          headers={"x-requested-with": "studio"},
                                          body=b'{"name":"X"}'))
        assert r.status == 403
        assert json.loads(r.body)["error"]["code"] == "read_only"


# ───────────── error mapping ─────────────

class TestErrorMapping:
    async def test_bad_filter_malformed_json(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author",
                                          query={"filter": ["not-json"]}))
        assert r.status == 400

    async def test_bad_filter_not_a_list(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author",
                                          query={"filter": ["{}"]}))
        assert r.status == 400
        assert json.loads(r.body)["error"]["code"] == "bad_filter"

    async def test_generic_exception_500(self, tortoise_db, monkeypatch):
        s = Studio()
        def boom(*a, **k):
            raise RuntimeError("boom")
        monkeypatch.setattr(s.service, "schema", boom)
        r = await s.handler.handle(make(path="/api/schema"))
        assert r.status == 500
        assert json.loads(r.body)["error"]["code"] == "internal"


# ───────────── static whitelist ─────────────

class TestStatic:
    async def test_root_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/"))
        assert r.status == 200
        assert b"<!doctype" in r.body.lower() or b"<html" in r.body.lower()

    async def test_index_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/index.html"))
        assert r.status == 200

    async def test_app_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/app.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_app_css_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/app.css"))
        assert r.status == 200
        assert "text/css" in r.headers["content-type"]

    async def test_alpine_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/alpine.min.js"))
        assert r.status == 200

    async def test_unknown_static_404(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/../core/handler.py"))
        assert r.status == 404

    async def test_arbitrary_static_404(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/evil.txt"))
        assert r.status == 404


# ───────────── security headers ─────────────

class TestHeaders:
    async def test_all_responses_have_headers(self, handler_ro):
        r = await handler_ro.handle(make())
        assert r.headers.get("x-content-type-options") == "nosniff"
        assert r.headers.get("cache-control") == "no-store"
        assert "default-src 'self'" in r.headers.get("content-security-policy", "")
        assert "frame-ancestors 'none'" in r.headers.get("content-security-policy", "")

    async def test_errors_also_have_headers(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/nothing"))
        assert r.headers.get("x-content-type-options") == "nosniff"
        assert r.headers.get("content-security-policy")

    async def test_widgets_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/widgets.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_filters_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/filters.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_pickers_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/pickers.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_toasts_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/toasts.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_migrations_response_shape(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/migrations"))
        assert r.status == 200
        data = json.loads(r.body)
        for key in ("available", "applied", "pending", "migrations_dir", "connection"):
            assert key in data, f"missing key: {key}"

    async def test_playground_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/playground.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_er_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/er.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_migrations_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/migrations.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_audit_endpoint_available_false(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/audit"))
        assert r.status == 200
        data = json.loads(r.body)
        assert data["available"] is False
        assert data["items"] == []
        assert data["total"] == 0

    async def test_audit_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/audit.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]

    async def test_views_js_served(self, handler_ro):
        r = await handler_ro.handle(make(path="/static/views.js"))
        assert r.status == 200
        assert "javascript" in r.headers["content-type"]


# ───────────── query-parameter robustness ─────────────

class TestQueryParams:
    """An empty query value must fall back to the default, never 500/TypeError."""

    async def test_empty_page_falls_back_to_one(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author", query={"page": [""]}))
        assert r.status == 200, r.body
        assert json.loads(r.body)["page"] == 1

    async def test_empty_limit_means_default(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author", query={"limit": [""]}))
        assert r.status == 200, r.body
        assert json.loads(r.body)["limit"] == 25

    async def test_empty_filter_means_no_filter(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/models/models.Author", query={"filter": [""]}))
        assert r.status == 200, r.body
        assert json.loads(r.body)["items"] == []

    async def test_empty_audit_page_falls_back(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/audit", query={"page": [""]}))
        assert r.status == 200, r.body
        assert json.loads(r.body)["page"] == 1


# ───────────── v0.3.3 — pending migrations endpoint ─────────────

class TestPendingMigrations:
    async def test_pending_route_returns_only_pending(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/migrations/pending"))
        assert r.status == 200, r.body
        data = json.loads(r.body)
        assert set(data) == {"pending", "available", "connection"}
        assert isinstance(data["pending"], list)
        assert all(set(x) == {"app", "version", "file"} for x in data["pending"])

    async def test_pending_without_aerich_table(self, handler_ro):
        """No aerich table -> available False, no 500, empty pending."""
        r = await handler_ro.handle(make(path="/api/migrations/pending"))
        data = json.loads(r.body)
        assert data["available"] is False
        assert data["pending"] == []

    async def test_pending_matches_full_migrations_view(self, handler_ro):
        full = json.loads((await handler_ro.handle(
            make(path="/api/migrations"))).body)
        pending = json.loads((await handler_ro.handle(
            make(path="/api/migrations/pending"))).body)
        assert pending["pending"] == full["pending"]
        assert pending["available"] == full["available"]
        assert pending["connection"] == full["connection"]


# ───────────── v0.4.0 — /api/v1 alias ─────────────

class TestApiV1Alias:
    @pytest.mark.parametrize("path", [
        "/api/schema", "/api/v1/schema", "/api/health", "/api/v1/health",
        "/api/migrations/pending", "/api/v1/migrations/pending",
        "/api/models/models.Author", "/api/v1/models/models.Author",
        "/api/models/models.Author/1", "/api/v1/models/models.Author/1",
        "/api/er", "/api/v1/er",
    ])
    async def test_alias_matches_legacy(self, handler_ro, path):
        legacy = path.replace("/api/v1/", "/api/")
        a = await handler_ro.handle(make(path=legacy))
        b = await handler_ro.handle(make(path=path))
        assert b.status == a.status, (path, a.status, b.status, b.body)
        assert b.body == a.body, path

    async def test_csrf_header_works_on_v1(self, handler_rw):
        body = json.dumps({"name": "V1", "email": "v1@x.io"}).encode()
        r = await handler_rw.handle(make(
            path="/api/v1/models/models.Author", method="POST", body=body,
            headers={"x-requested-with": "studio"}))
        assert r.status == 201, r.body

    async def test_v1_requires_the_same_csrf_header(self, handler_rw):
        body = json.dumps({"name": "V1", "email": "v1@x.io"}).encode()
        r = await handler_rw.handle(make(
            path="/api/v1/models/models.Author", method="POST", body=body))
        assert r.status == 403
        assert json.loads(r.body)["error"]["code"] == "csrf"

    async def test_unknown_v1_route_is_404(self, handler_ro):
        r = await handler_ro.handle(make(path="/api/v1/nope"))
        assert r.status == 404
