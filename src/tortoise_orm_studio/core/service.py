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
        """Serialize one instance. FK/O2O return the target pk in the field slot."""
        row: Dict[str, Any] = {}
        for f in desc["fields"]:
            if f["kind"] in ("fk", "o2o"):
                row[f["name"]] = to_json(getattr(obj, f"{f['name']}_id", None))
            else:
                row[f["name"]] = to_json(getattr(obj, f["name"]))
        row["_pk"] = to_json(obj.pk)
        return row

    async def _rows_with_display(self, objs: List[Any], desc: Dict[str, Any],
                                 conn: Optional[str] = None) -> List[Dict[str, Any]]:
        """Serialize a batch, batch-fetching FK/O2O display values in one query per FK field."""
        rows = [self._row(o, desc) for o in objs]
        fk_fields = [f for f in desc["fields"]
                     if f["kind"] in ("fk", "o2o") and f.get("display_field")]
        db = self._db(conn) if conn else None
        for f in fk_fields:
            pks = {r[f["name"]] for r in rows if r.get(f["name"]) is not None}
            if not pks:
                continue
            related_model = I.all_models().get(f["related_model"])
            if related_model is None:
                continue
            pk_attr = f["related_pk"]
            disp_attr = f["display_field"]
            qs = related_model.filter(**{f"{pk_attr}__in": list(pks)})
            if db:
                qs = qs.using_db(db)
            related_objs = await qs
            disp_map = {str(getattr(o, pk_attr)): to_json(getattr(o, disp_attr)) for o in related_objs}
            for r in rows:
                v = r.get(f["name"])
                if v is not None:
                    r[f"{f['name']}_display"] = disp_map.get(str(v))
        return rows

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
        return {
            "read_only": self.config.read_only,
            "models": models,
            "connections": list(connections.db_config),
            "limits": {
                "default_page_size": self.config.default_page_size,
                "max_page_size": self.config.max_page_size,
                "max_bulk": self.config.max_bulk,
            },
        }

    def er(self) -> Dict[str, str]:
        allowed = {k: m for k, m in I.all_models().items() if self.config.is_allowed(k)}
        return {"mermaid": I.er_mermaid(allowed, self.config)}

    def pydantic(self, key: str) -> Dict[str, str]:
        return {"code": I.pydantic_code(self.model(key))}

    async def migrations(self) -> Dict[str, Any]:
        from . import aerich
        return await aerich.inspect(self.config.migrations_dir)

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
        rows = await self._rows_with_display(items, desc, conn)
        return {"items": rows, "total": total, "page": page, "limit": limit}

    async def get(self, key: str, pk: str, conn: Optional[str]) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        obj = await self._get(model, desc, pk, conn)
        rows = await self._rows_with_display([obj], desc, conn)
        return rows[0]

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
        rows = await self._rows_with_display(items, rdesc, conn)
        return {"model": r["model"], "items": rows, "total": total, "page": page, "limit": limit}

    async def export(self, key: str, fmt: str, sort: Optional[str], filters: List[Dict[str, Any]],
                     search: Optional[str], conn: Optional[str]) -> Tuple[str, bytes]:
        model, desc = self._ctx(key)
        built = build_query(desc, self._enums(model, desc), filters, search, sort)
        qs = self._qs(model, conn)
        if built["q"] is not None:
            qs = qs.filter(built["q"])
        objs = await qs.order_by(*(built["order"] or [desc["pk"]])).limit(self.config.max_export_rows)
        rows = [self._row(o, desc) for o in objs]  # exports use pk, not display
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

    # ---------- audit log
    async def audit_log(self, page: int, limit: Optional[int],
                        model: Optional[str], action: Optional[str], actor: Optional[str],
                        since: Optional[str], until: Optional[str],
                        conn: Optional[str]) -> Dict[str, Any]:
        """Read the audit log. Returns ``available: false`` if the model isn't registered."""
        from .audit import StudioAudit
        from .serializers import from_json as _fj

        limit = min(max(int(limit or self.config.default_page_size), 1), self.config.max_page_size)
        page = max(int(page), 1)

        try:
            qs = StudioAudit.all()
            if conn:
                qs = qs.using_db(self._db(conn))
            if model:
                qs = qs.filter(model=model)
            if action:
                qs = qs.filter(action=action)
            if actor:
                qs = qs.filter(actor=actor)
            if since:
                qs = qs.filter(at__gte=_fj("datetime", since))
            if until:
                qs = qs.filter(at__lte=_fj("datetime", until))
            total = await qs.count()
            objs = await qs.order_by("-at").offset((page - 1) * limit).limit(limit)
        except Exception:
            # Model not registered, table doesn't exist, or DB down
            return {"available": False, "items": [], "total": 0, "page": page, "limit": limit}

        return {
            "available": True,
            "items": [self._audit_row(o) for o in objs],
            "total": total,
            "page": page,
            "limit": limit,
        }

    def _audit_row(self, o: Any) -> Dict[str, Any]:
        return {
            "id": o.id,
            "action": o.action,
            "model": o.model,
            "pk": o.object_pk,          # user-facing "pk"; ORM field renamed to avoid .pk alias
            "before": o.before,
            "after": o.after,
            "actor": o.actor,
            "at": to_json(o.at),
        }

    # ---------- writes
    def _display_suffixes(self, desc: Dict[str, Any]) -> set:
        return {f"{f['name']}_display" for f in desc["fields"] if f["kind"] in ("fk", "o2o")}

    def _coerce(self, model: type, desc: Dict[str, Any], data: Dict[str, Any], creating: bool) -> Dict[str, Any]:
        by_name = {f["name"]: f for f in desc["fields"]}
        computed = self._display_suffixes(desc)
        out: Dict[str, Any] = {}
        for k, v in data.items():
            if k in computed:
                continue  # server-side computed, never stored
            f = by_name.get(k)
            if f is None:
                raise StudioError(400, "unknown_field", f"Unknown field: {k}")
            if f["readonly"] or (f["pk"] and not creating):
                raise StudioError(400, "readonly_field", f"Field is read-only: {k}")
            if f["kind"] in ("fk", "o2o"):
                if v is None and not f["null"]:
                    raise StudioError(400, "bad_request", f"{k} is required")
                out[f"{k}_id"] = None if v is None else from_json(f["pk_kind"], v)
            else:
                out[k] = from_json(f["kind"], v, I.enum_type(model, k) if f["kind"] == "enum" else None)
        return out

    async def _validate_fk(self, desc: Dict[str, Any], coerced: Dict[str, Any]) -> None:
        for f in desc["fields"]:
            if f["kind"] not in ("fk", "o2o"):
                continue
            key = f"{f['name']}_id"
            if key not in coerced or coerced[key] is None:
                continue
            try:
                related_model = self.model(f["related_model"])
            except StudioError:
                continue
            target = await related_model.get_or_none(**{f["related_pk"]: coerced[key]})
            if target is None:
                raise StudioError(404, "not_found", f"{f['related_model']} {coerced[key]} not found")

    async def create(self, key: str, data: Dict[str, Any], conn: Optional[str], actor: Any) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        coerced = self._coerce(model, desc, data, True)
        await self._validate_fk(desc, coerced)
        obj = await model.create(using_db=self._db(conn), **coerced)
        rows = await self._rows_with_display([obj], desc, conn)
        row = rows[0]
        await self._audit("create", key, obj.pk, None, row, actor)
        return row

    async def update(self, key: str, pk: str, data: Dict[str, Any], conn: Optional[str], actor: Any) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        obj = await self._get(model, desc, pk, conn)
        before = (await self._rows_with_display([obj], desc, conn))[0]
        coerced = self._coerce(model, desc, data, False)
        await self._validate_fk(desc, coerced)
        obj.update_from_dict(coerced)
        await obj.save(using_db=self._db(conn))
        after = (await self._rows_with_display([obj], desc, conn))[0]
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
        await self._audit("m2m_add" if add else "m2m_remove", key, obj.pk, None,
                          {"relation": rel, "ids": ids}, actor)
        return {"ok": True, "count": len(targets)}
