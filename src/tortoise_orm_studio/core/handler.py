"""The one place that knows routes, auth and error mapping. Adapters just call handle()."""
from __future__ import annotations

import inspect
import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import urlparse

from tortoise.exceptions import BaseORMException, DoesNotExist, IntegrityError

from .config import StudioConfig
from .http import StudioError, StudioRequest, StudioResponse, error_response, json_response
from .service import StudioService

log = logging.getLogger("tortoise_orm_studio")

LOOPBACK = {"127.0.0.1", "::1", "localhost"}
STATIC = Path(__file__).resolve().parent.parent / "static"
ASSETS = {   # whitelist: only these files are ever served
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/static/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/static/widgets.js": ("widgets.js", "text/javascript; charset=utf-8"),
    "/static/filters.js": ("filters.js", "text/javascript; charset=utf-8"),
    "/static/pickers.js": ("pickers.js", "text/javascript; charset=utf-8"),
    "/static/toasts.js": ("toasts.js", "text/javascript; charset=utf-8"),
    "/static/playground.js": ("playground.js", "text/javascript; charset=utf-8"),
    "/static/er.js": ("er.js", "text/javascript; charset=utf-8"),
    "/static/migrations.js": ("migrations.js", "text/javascript; charset=utf-8"),
    "/static/audit.js": ("audit.js", "text/javascript; charset=utf-8"),
    "/static/views.js": ("views.js", "text/javascript; charset=utf-8"),
    "/static/app.css": ("app.css", "text/css; charset=utf-8"),
    "/static/alpine.min.js": ("alpine.min.js", "text/javascript; charset=utf-8"),
}

M = r"(?P<m>[^/]+)"
ROUTES = [
    ("GET", r"/api/health", "health"),
    ("GET", r"/api/schema", "schema"),
    ("GET", r"/api/er", "er"),
    ("GET", r"/api/connections", "connections"),
    ("GET", r"/api/migrations", "migrations"),
    ("GET", r"/api/audit", "audit_log"),
    ("POST", r"/api/query/preview", "preview"),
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
ROUTES = [(m, re.compile(p + r"$"), n) for m, p, n in ROUTES]


class StudioHandler:
    def __init__(self, service: StudioService, config: StudioConfig):
        self.service, self.config = service, config

    async def handle(self, req: StudioRequest) -> StudioResponse:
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
        resp.headers.update({"x-content-type-options": "nosniff", "cache-control": "no-store",
                             "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; "
                                                        "img-src 'self' data:; frame-ancestors 'none'"})
        return resp

    async def _guard(self, req: StudioRequest) -> None:
        cfg = self.config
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
        if req.method == "GET" and req.path in ASSETS:
            name, ctype = ASSETS[req.path]
            return StudioResponse(200, {"content-type": ctype}, (STATIC / name).read_bytes())
        for method, rx, name in ROUTES:
            match = rx.match(req.path) if method == req.method else None
            if match:
                return await getattr(self, "r_" + name)(req, **match.groupdict())
        raise StudioError(404, "not_found", "No such route")

    # ---------- helpers
    def _page(self, req: StudioRequest) -> Dict[str, Any]:
        return {"page": int(req.q("page", "1")), "limit": int(req.q("limit") or 0) or None}

    def _filters(self, req: StudioRequest) -> List[Dict[str, Any]]:
        data = json.loads(req.q("filter", "[]"))
        if not isinstance(data, list) or not all(isinstance(i, dict) for i in data):
            raise StudioError(400, "bad_filter", "filter must be a JSON list of objects")
        return data

    def _actor(self, req: StudioRequest) -> Any:
        return req.state.get("user")

    # ---------- routes
    async def r_health(self, req):
        return json_response({"ok": True, "read_only": self.config.read_only})

    async def r_schema(self, req):
        return json_response(self.service.schema())

    async def r_er(self, req):
        return json_response(self.service.er())

    async def r_connections(self, req):
        return json_response({"connections": self.service.schema()["connections"]})

    async def r_migrations(self, req):
        return json_response(await self.service.migrations())

    async def r_audit_log(self, req):
        return json_response(await self.service.audit_log(
            page=int(req.q("page", "1")),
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

    async def r_list(self, req, m):
        return json_response(await self.service.list(m, sort=req.q("sort"), filters=self._filters(req),
                                                     search=req.q("search"), conn=req.q("connection"),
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
