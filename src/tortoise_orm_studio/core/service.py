"""All database work. Writes go through model.create()/save()/delete() so signals still fire."""
from __future__ import annotations

import csv
import datetime as dt
import io
import json
from typing import Any, Dict, List, Optional, Tuple

from tortoise import connections

from . import introspect as I
from .config import StudioConfig
from .filters import build_query
from .http import StudioError
from .serializers import from_json, to_json


class StudioService:
    def __init__(self, config: StudioConfig):
        self.config = config

    # ---------- lookup helpers
    def model(self, key: str) -> type:
        m = I.all_models().get(key)
        if m is None or not self.config.is_allowed(key):
            raise StudioError(404, "unknown_model", f"Unknown model: {key}")
        return m

    def _ctx(self, key: str) -> Tuple[type, Dict[str, Any]]:
        m = self.model(key)
        return m, I.describe(m, self.config)

    def _writable(self) -> None:
        if self.config.read_only:
            raise StudioError(403, "read_only", "Studio is in read-only mode")

    @staticmethod
    def _db(conn: Optional[str]) -> Any:
        if conn and conn not in connections.db_config:
            raise StudioError(400, "bad_connection", f"Unknown connection: {conn}")
        return connections.get(conn) if conn else None

    def _qs(self, model: type, conn: Optional[str]) -> Any:
        db = self._db(conn)
        return model.all().using_db(db) if db else model.all()

    @staticmethod
    def _enums(model: type, desc: Dict[str, Any]) -> Dict[str, Any]:
        return {f["name"]: I.enum_type(model, f["name"]) for f in desc["fields"] if f["kind"] == "enum"}

    def _row(self, obj: Any, desc: Dict[str, Any]) -> Dict[str, Any]:
        """Serialize a model instance. FK/O2O virtual fields return the target's pk."""
        row: Dict[str, Any] = {}
        for f in desc["fields"]:
            if f["kind"] in ("fk", "o2o"):
                row[f["name"]] = to_json(getattr(obj, f"{f['name']}_id", None))
            else:
                row[f["name"]] = to_json(getattr(obj, f["name"]))
        row["_pk"] = to_json(obj.pk)
        return row

    def _pk(self, desc: Dict[str, Any], raw: Any) -> Any:
        kind = next(f["kind"] for f in desc["fields"] if f["pk"])
        return from_json(kind, raw)

    async def _get(self, model: type, desc: Dict[str, Any], pk: Any, conn: Optional[str]) -> Any:
        obj = await self._qs(model, conn).get_or_none(pk=self._pk(desc, pk))
        if obj is None:
            raise StudioError(404, "not_found", f"{desc['name']} {pk} not found")
        return obj

    async def _audit(self, action: str, key: str, pk: Any, before: Any, after: Any, actor: Any) -> None:
        if self.config.audit:
            await self.config.audit({"action": action, "model": key, "pk": to_json(pk), "before": before,
                                     "after": after, "actor": actor,
                                     "at": dt.datetime.now(dt.timezone.utc).isoformat()})

    # ---------- schema / meta
    def schema(self) -> Dict[str, Any]:
        models = [I.describe(m, self.config) for k, m in I.all_models().items() if self.config.is_allowed(k)]
        return {"read_only": self.config.read_only, "models": models,
                "connections": list(connections.db_config)}

    def er(self) -> Dict[str, str]:
        allowed = {k: m for k, m in I.all_models().items() if self.config.is_allowed(k)}
        return {"mermaid": I.er_mermaid(allowed, self.config)}

    def pydantic(self, key: str) -> Dict[str, str]:
        return {"code": I.pydantic_code(self.model(key))}

    async def migrations(self) -> Dict[str, Any]:
        for name in list(connections.db_config):
            try:
                rows = await connections.get(name).execute_query_dict(
                    "SELECT app, version FROM aerich ORDER BY id")
                return {"available": True, "connection": name, "applied": rows}
            except Exception:
                continue
        return {"available": False, "applied": []}

    # ---------- reads
    async def list(self, key: str, page: int, limit: Optional[int], sort: Optional[str],
                   filters: List[Dict[str, Any]], search: Optional[str], conn: Optional[str]) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        limit = min(max(int(limit or self.config.default_page_size), 1), self.config.max_page_size)
        page = max(int(page), 1)
        built = build_query(desc, self._enums(model, desc), filters, search, sort)
        qs = self._qs(model, conn)
        if built["q"] is not None:
            qs = qs.filter(built["q"])
        total = await qs.count()
        qs = qs.order_by(*(built["order"] or [desc["pk"]]))
        items = await qs.offset((page - 1) * limit).limit(limit)
        return {"items": [self._row(o, desc) for o in items], "total": total, "page": page, "limit": limit}

    async def get(self, key: str, pk: str, conn: Optional[str]) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        return self._row(await self._get(model, desc, pk, conn), desc)

    async def related(self, key: str, pk: str, rel: str, page: int, limit: Optional[int],
                      conn: Optional[str]) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        r = next((x for x in desc["relations"] if x["name"] == rel), None)
        if r is None:
            raise StudioError(404, "unknown_relation", f"Unknown relation: {rel}")
        obj = await self._get(model, desc, pk, conn)
        rmodel, rdesc = self._ctx(r["model"])
        limit = min(max(int(limit or self.config.default_page_size), 1), self.config.max_page_size)
        page = max(int(page), 1)
        if r["type"] in ("fk", "o2o"):
            fk = getattr(obj, r["column"])
            one = None if fk is None else await rmodel.get_or_none(pk=fk)
            items, total = ([one] if one else []), (1 if one else 0)
        else:
            qs = getattr(obj, rel).all() if r["type"] in ("m2m", "backward_fk") else rmodel.filter(**{r["via"]: obj.pk})
            total = await qs.count()
            items = await qs.order_by(rdesc["pk"]).offset((page - 1) * limit).limit(limit)
        return {"model": r["model"], "items": [self._row(o, rdesc) for o in items],
                "total": total, "page": page, "limit": limit}

    async def export(self, key: str, fmt: str, sort: Optional[str], filters: List[Dict[str, Any]],
                     search: Optional[str], conn: Optional[str]) -> Tuple[str, bytes]:
        model, desc = self._ctx(key)
        built = build_query(desc, self._enums(model, desc), filters, search, sort)
        qs = self._qs(model, conn)
        if built["q"] is not None:
            qs = qs.filter(built["q"])
        objs = await qs.order_by(*(built["order"] or [desc["pk"]])).limit(self.config.max_export_rows)
        rows = [self._row(o, desc) for o in objs]
        if fmt == "json":
            return "application/json", json.dumps(rows).encode()
        cols = [f["name"] for f in desc["fields"]]
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(cols)
        for row in rows:
            cells = ["" if row[c] is None else (json.dumps(row[c]) if isinstance(row[c], (dict, list)) else str(row[c]))
                     for c in cols]
            w.writerow(["'" + c if c[:1] in ("=", "+", "-", "@") else c for c in cells])
        return "text/csv; charset=utf-8", buf.getvalue().encode()

    def preview(self, key: str, filters: List[Dict[str, Any]], search: Optional[str],
                sort: Optional[str], limit: int) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        built = build_query(desc, self._enums(model, desc), filters, search, sort)
        qs = model.filter(built["q"]) if built["q"] is not None else model.all()
        if built["order"]:
            qs = qs.order_by(*built["order"])
        qs = qs.limit(min(int(limit), self.config.max_page_size))
        code = f"await {desc['name']}.filter({built['code']})" if built["code"] else f"await {desc['name']}.all()"
        if built["order"]:
            code += ".order_by(" + ", ".join(repr(o) for o in built["order"]) + ")"
        code += f".limit({int(limit)})"
        try:
            sql = qs.sql()
        except Exception:
            sql = None
        return {"code": code, "sql": sql}

    # ---------- writes
    def _coerce(self, model: type, desc: Dict[str, Any], data: Dict[str, Any], creating: bool) -> Dict[str, Any]:
        by_name = {f["name"]: f for f in desc["fields"]}
        out: Dict[str, Any] = {}
        for k, v in data.items():
            f = by_name.get(k)
            if f is None:
                raise StudioError(400, "unknown_field", f"Unknown field: {k}")
            if f["readonly"] or (f["pk"] and not creating):
                raise StudioError(400, "readonly_field", f"Field is read-only: {k}")
            if f["kind"] in ("fk", "o2o"):
                if v is None and not f["null"]:
                    raise StudioError(400, "bad_request", f"{k} is required")
                pk_kind = f["pk_kind"]
                out[f"{k}_id"] = None if v is None else from_json(pk_kind, v)
            else:
                out[k] = from_json(f["kind"], v, I.enum_type(model, k) if f["kind"] == "enum" else None)
        return out

    async def _validate_fk(self, desc: Dict[str, Any], coerced: Dict[str, Any]) -> None:
        """Reject FK/O2O values whose target rows don't exist."""
        for f in desc["fields"]:
            if f["kind"] not in ("fk", "o2o"):
                continue
            key = f"{f['name']}_id"
            if key not in coerced or coerced[key] is None:
                continue
            related_key = f["related_model"]
            try:
                related_model = self.model(related_key)
            except StudioError:
                continue  # unregistered related model; DB constraint will catch
            pk_attr = f["related_pk"]
            target = await related_model.get_or_none(**{pk_attr: coerced[key]})
            if target is None:
                raise StudioError(404, "not_found",
                                  f"{related_key} {coerced[key]} not found")

    async def create(self, key: str, data: Dict[str, Any], conn: Optional[str], actor: Any) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        coerced = self._coerce(model, desc, data, True)
        await self._validate_fk(desc, coerced)
        obj = await model.create(using_db=self._db(conn), **coerced)
        row = self._row(obj, desc)
        await self._audit("create", key, obj.pk, None, row, actor)
        return row

    async def update(self, key: str, pk: str, data: Dict[str, Any], conn: Optional[str], actor: Any) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        obj = await self._get(model, desc, pk, conn)
        before = self._row(obj, desc)
        coerced = self._coerce(model, desc, data, False)
        await self._validate_fk(desc, coerced)
        obj.update_from_dict(coerced)
        await obj.save(using_db=self._db(conn))
        after = self._row(obj, desc)
        await self._audit("update", key, obj.pk, before, after, actor)
        return after

    async def delete(self, key: str, pk: str, conn: Optional[str], actor: Any) -> None:
        self._writable()
        model, desc = self._ctx(key)
        obj = await self._get(model, desc, pk, conn)
        before = self._row(obj, desc)
        await obj.delete(using_db=self._db(conn))
        await self._audit("delete", key, pk, before, None, actor)

    async def bulk_delete(self, key: str, ids: List[Any], conn: Optional[str], actor: Any) -> int:
        self._writable()
        if len(ids) > self.config.max_bulk:
            raise StudioError(400, "too_many", f"At most {self.config.max_bulk} rows per request")
        for pk in ids:
            await self.delete(key, str(pk), conn, actor)
        return len(ids)

    async def m2m(self, key: str, pk: str, rel: str, ids: List[Any], add: bool,
                  conn: Optional[str], actor: Any) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        r = next((x for x in desc["relations"] if x["name"] == rel and x["type"] == "m2m"), None)
        if r is None:
            raise StudioError(400, "not_m2m", f"{rel} is not a many-to-many relation")
        obj = await self._get(model, desc, pk, conn)
        rmodel, rdesc = self._ctx(r["model"])
        targets = []
        for i in ids:
            t = await rmodel.get_or_none(pk=self._pk(rdesc, i))
            if t is None:
                raise StudioError(404, "not_found", f"{rdesc['name']} {i} not found")
            targets.append(t)
        manager = getattr(obj, rel)
        await (manager.add(*targets) if add else manager.remove(*targets))
        await self._audit("m2m_add" if add else "m2m_remove", key, obj.pk, None, {"relation": rel, "ids": ids}, actor)
        return {"ok": True, "count": len(targets)}
