"""The one place that knows routes, auth and error mapping. Adapters just call handle()."""
from __future__ import annotations

import inspect
import json
import logging
import re
import time
from dataclasses import replace
from typing import Any, Dict, List, Pattern, Tuple
from urllib.parse import urlparse

from tortoise.exceptions import BaseORMException, DoesNotExist, IntegrityError

from .config import StudioConfig
from .http import StudioError, StudioRequest, StudioResponse, error_response, json_response
from .manifest import MANIFEST
from .plugins import EMPTY, PluginManager
from .service import StudioService

log = logging.getLogger("tortoise_orm_studio")

LOOPBACK = {"127.0.0.1", "::1", "localhost"}

M = r"(?P<m>[^/]+)"
_ROUTES: List[Tuple[str, str, str]] = [
    ("GET", r"/api/health", "health"),
    ("GET", r"/api/schema", "schema"),
    ("GET", r"/api/er", "er"),
    ("GET", r"/api/connections", "connections"),
    ("GET", r"/api/migrations", "migrations"),
    ("GET", r"/api/migrations/pending", "migrations_pending"),
    ("GET", r"/api/audit", "audit_log"),
    ("POST", r"/api/query/preview", "preview"),
    ("POST", r"/api/batch", "batch"),
    ("POST", r"/api/ai/filter", "ai_filter"),
    ("GET", rf"/api/models/{M}", "list"),
    ("POST", rf"/api/models/{M}", "create"),
    ("GET", rf"/api/models/{M}/export", "export"),
    ("GET", rf"/api/models/{M}/pydantic", "pydantic"),
    ("POST", rf"/api/models/{M}/bulk-delete", "bulk_delete"),
    ("GET", rf"/api/models/{M}/(?P<pk>[^/]+)", "get"),
    ("PATCH", rf"/api/models/{M}/(?P<pk>[^/]+)", "update"),
    ("DELETE", rf"/api/models/{M}/(?P<pk>[^/]+)", "delete"),
    ("GET", rf"/api/models/{M}/(?P<pk>[^/]+)/(?P<rel>[^/]+)", "related"),
    ("POST", rf"/api/models/{M}/(?P<pk>[^/]+)/(?P<rel>[^/]+)", "m2m_add"),
    ("DELETE", rf"/api/models/{M}/(?P<pk>[^/]+)/(?P<rel>[^/]+)", "m2m_remove"),
]

#: (method, compiled pattern, route handler suffix). Compiled once at import.
ROUTES: List[Tuple[str, Pattern[str], str]] = [
    (m, re.compile(p + r"$"), n) for m, p, n in _ROUTES
]


class StudioHandler:
    def __init__(self, service: StudioService, config: StudioConfig, plugins: PluginManager = EMPTY):
        self.service, self.config, self.plugins = service, config, plugins

    async def handle(self, req: StudioRequest) -> StudioResponse:
        started = time.monotonic()
        try:
            resp = await self._dispatch(req)
        except StudioError as e:
            resp = error_response(e)
        except DoesNotExist as e:
            resp = error_response(StudioError(404, "not_found", str(e)))
        except IntegrityError as e:
            resp = error_response(StudioError(409, "integrity_error", str(e)))
        except (ValueError, KeyError, TypeError, BaseORMException) as e:   # JSON errors are ValueErrors
            resp = error_response(StudioError(400, "bad_request", str(e)))
        except Exception:
            log.exception("studio internal error")
            resp = error_response(StudioError(500, "internal", "Internal error"))
        # Structured access log: NEVER include the body, query values, headers
        # or row data — only the route shape, status and timing.
        log.info("studio request method=%s path=%s status=%s ms=%.1f",
                 req.method, req.path, resp.status, (time.monotonic() - started) * 1000)
        resp.headers.update({"x-content-type-options": "nosniff", "cache-control": "no-store",
                             "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; "
                                                        "img-src 'self' data:; frame-ancestors 'none'"})
        return resp

    async def _guard(self, req: StudioRequest) -> None:
        # An absolute-form ("http://host/path") or scheme-relative ("//host/path")
        # request target is not a valid origin-form path. A proxy that forwards
        # the raw request target can produce one; reject it at the shared guard
        # so it can never reach routing, assets or plugins. This is what the
        # security-hardening review promises.
        target = req.path
        if target.startswith("//") or re.match(r"^[A-Za-z][A-Za-z0-9+.\-]*://", target):
            raise StudioError(403, "forbidden", "Absolute-form request target not allowed")
        cfg = self.config
        if cfg.rate_limiter is not None:
            cfg.rate_limiter.check(req.client or "unknown")
        if cfg.auth is not None:
            ok = cfg.auth(req)
            if inspect.isawaitable(ok):
                ok = await ok
            if not ok:
                raise StudioError(401, "unauthorized", "Authentication required",
                                  {"www-authenticate": 'Basic realm="tortoise-orm-studio"'})
        elif not cfg.allow_remote:
            proxied = "x-forwarded-for" in req.headers or "forwarded" in req.headers
            if req.client not in LOOPBACK or proxied:
                raise StudioError(403, "forbidden", "Localhost only. Pass auth=... or allow_remote=True.")
        if req.method != "GET":
            if req.headers.get("x-requested-with") != "studio":
                raise StudioError(403, "csrf", "Missing X-Requested-With: studio header")
            origin = req.headers.get("origin")
            if origin and urlparse(origin).netloc != req.headers.get("host", ""):
                raise StudioError(403, "csrf", "Cross-origin write blocked")

    async def _dispatch(self, req: StudioRequest) -> StudioResponse:
        await self._guard(req)
        # `/api/v1` is the stable public prefix; `/api` stays as a deprecated
        # alias. Normalise once here so the route table and every adapter see
        # exactly one canonical path (no duplicated routes to drift).
        path = req.path
        if path == "/api/v1":
            path = "/api"
        elif path.startswith("/api/v1/"):
            path = "/api" + path[len("/api/v1"):]
        if req.method == "GET":
            asset = MANIFEST.read(path)
            if asset is not None:
                entry, body = asset
                return StudioResponse(200, {"content-type": entry.content_type}, body)
        for method, rx, name in ROUTES:
            match = rx.match(path) if method == req.method else None
            if match:
                return await getattr(self, "r_" + name)(req, **match.groupdict())
        # v0.9.0 — plugins are dispatched here, after the shared guard, so
        # auth/CSRF/rate limits still apply and built-in routes always win.
        found = self.plugins.match(req.method, path)
        if found:
            handler, groups = found
            # Plugins see the canonical path so /api and /api/v1 behave the
            # same; the original request object is left untouched.
            return await self.plugins.dispatch(handler, replace(req, path=path), groups)
        raise StudioError(404, "not_found", "No such route")

    # ---------- helpers
    def _page(self, req: StudioRequest) -> Dict[str, Any]:
        return {"page": int(req.q("page") or "1"), "limit": int(req.q("limit") or "0") or None}

    def _filters(self, req: StudioRequest) -> List[Dict[str, Any]]:
        data = json.loads(req.q("filter") or "[]")
        if not isinstance(data, list) or not all(isinstance(i, dict) for i in data):
            raise StudioError(400, "bad_filter", "filter must be a JSON list of objects")
        return data

    def _actor(self, req: StudioRequest) -> Any:
        return req.state.get("user")

    # ---------- routes
    async def r_health(self, req):
        return json_response({"ok": True, "read_only": self.config.read_only})

    async def r_schema(self, req):
        schema = self.service.schema()
        schema["plugins"] = self.plugins.describe()
        schema["locale"] = self.config.locale
        schema["locales"] = list(self.config.locales)
        return json_response(schema)

    async def r_er(self, req):
        return json_response(self.service.er())

    async def r_connections(self, req):
        return json_response({"connections": self.service.schema()["connections"]})

    async def r_migrations(self, req):
        return json_response(await self.service.migrations())

    async def r_migrations_pending(self, req):
        """Pending migrations only; keeps the full view stable for older UIs."""
        full = await self.service.migrations()
        return json_response({
            "pending": full["pending"],
            "available": full["available"],
            "connection": full["connection"],
        })

    async def r_audit_log(self, req):
        return json_response(await self.service.audit_log(
            page=int(req.q("page") or "1"),
            limit=int(req.q("limit") or 0) or None,
            model=req.q("model"),
            action=req.q("action"),
            actor=req.q("actor"),
            since=req.q("since"),
            until=req.q("until"),
            conn=req.q("connection"),
        ))

    async def r_preview(self, req):
        b = req.json()
        return json_response(self.service.preview(b["model"], b.get("filters", []), b.get("search"),
                                                  b.get("sort"), b.get("limit", 50)))

    async def r_batch(self, req):
        b = req.json()
        if isinstance(b, dict):
            ops = b.get("operations")
            conn = b.get("connection") or req.q("connection")
        else:
            ops, conn = b, req.q("connection")
        return json_response(await self.service.batch(ops, conn, self._actor(req)))

    async def r_ai_filter(self, req):
        b = req.json()
        return json_response(await self.service.ai_filter(b.get("model"), b.get("text")))

    async def r_list(self, req, m):
        return json_response(await self.service.list(m, sort=req.q("sort"), filters=self._filters(req),
                                                     search=req.q("search"), conn=req.q("connection"),
                                                     after=req.q("after"), before=req.q("before"),
                                                     **self._page(req)))

    async def r_create(self, req, m):
        return json_response(await self.service.create(m, req.json(), req.q("connection"), self._actor(req)), 201)

    async def r_export(self, req, m):
        ctype, body = await self.service.export(m, req.q("format", "csv"), req.q("sort"), self._filters(req),
                                                req.q("search"), req.q("connection"))
        ext = "json" if "json" in ctype else "csv"
        return StudioResponse(200, {"content-type": ctype,
                                    "content-disposition": f'attachment; filename="{m}.{ext}"'}, body)

    async def r_pydantic(self, req, m):
        return json_response(self.service.pydantic(m))

    async def r_bulk_delete(self, req, m):
        n = await self.service.bulk_delete(m, req.json()["ids"], req.q("connection"), self._actor(req))
        return json_response({"deleted": n})

    async def r_get(self, req, m, pk):
        return json_response(await self.service.get(m, pk, req.q("connection")))

    async def r_update(self, req, m, pk):
        return json_response(await self.service.update(m, pk, req.json(), req.q("connection"), self._actor(req)))

    async def r_delete(self, req, m, pk):
        await self.service.delete(m, pk, req.q("connection"), self._actor(req))
        return json_response({"deleted": 1})

    async def r_related(self, req, m, pk, rel):
        return json_response(await self.service.related(m, pk, rel, conn=req.q("connection"), **self._page(req)))

    async def r_m2m_add(self, req, m, pk, rel):
        return json_response(await self.service.m2m(m, pk, rel, req.json()["ids"], True,
                                                    req.q("connection"), self._actor(req)))

    async def r_m2m_remove(self, req, m, pk, rel):
        return json_response(await self.service.m2m(m, pk, rel, req.json()["ids"], False,
                                                    req.q("connection"), self._actor(req)))
