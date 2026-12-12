"""All database work. Writes go through model.create()/save()/delete() so signals still fire."""
from __future__ import annotations

import asyncio
import csv
import datetime as dt
import io
import json
import uuid
from typing import Any, Dict, List, Optional, Tuple

from tortoise import connections, transactions
from tortoise.expressions import Q

from . import introspect as I
from .config import StudioConfig
from .filters import build_query
from .http import StudioError
from .pagination import cursor_payload, decode_cursor, encode_cursor
from .permissions import Permissions
from .scoping import Scoping
from .serializers import from_json, to_json


def keyset_condition(order: List[str], payload: Dict[str, Any], pk: str, after: bool) -> Q:
    """Build the keyset predicate for a compound sort, with pk as tie-breaker.

    Keyset pagination compares the tuple of ORDER BY values against the cursor
    row, not just the primary key.  Otherwise a cursor taken while sorting by
    a non-pk field repeats/skips rows (pk order != sort order).

    ``order`` holds tokens like ``age`` / ``-age`` (dotted relations already
    converted to ``__`` by ``build_query``); ``payload`` carries the visible
    sort values plus ``pk``.  The pk is appended as a stable ascending
    tie-breaker when it is not already part of the sort.
    """
    keys: List[Tuple[str, bool]] = []          # (lookup, descending)
    for token in order:
        name = token[1:] if token.startswith("-") else token
        if name not in payload or payload[name] is None:
            continue
        keys.append((name, token.startswith("-")))
    # pk is always in the payload and gives a total order for equal sort values.
    if not any(name == pk for name, _ in keys):
        keys.append((pk, False))

    groups: List[Q] = []
    equal_prefix: Dict[str, Any] = {}
    for name, descending in keys:
        value = payload["pk"] if name == pk else payload[name]
        # after:  greater-than for ASC, less-than for DESC (and vice versa).
        strict = (not descending) if after else descending
        op = "gt" if strict else "lt"
        group = Q(**equal_prefix, **{f"{name}__{op}": value})
        groups.append(group)
        equal_prefix[name] = value
    out = groups[0]
    for extra in groups[1:]:
        out |= extra
    return out


class StudioService:
    def __init__(self, config: StudioConfig):
        self.config = config
        self.permissions = Permissions(config.permissions)
        self.scoping = Scoping(config.scope)

    # ---------- lookup helpers
    def model(self, key: str) -> type:
        m = I.all_models().get(key)
        if m is None or not self.config.is_allowed(key):
            raise StudioError(404, "unknown_model", f"Unknown model: {key}")
        return m

    def _ctx(self, key: str, action: str = "read") -> Tuple[type, Dict[str, Any]]:
        m = self.model(key)
        if not self.permissions.allow_model(key, action):
            raise StudioError(404, "unknown_model", f"Unknown model: {key}")
        desc = I.describe(m, self.config)
        # Hidden fields must disappear from schema, rows, filters, sort and
        # export — and from cursors, which are built from the same desc.
        desc["fields"] = self.permissions.visible_fields(key, desc["fields"])
        visible = {f["name"] for f in desc["fields"]}
        desc["relations"] = [r for r in desc["relations"]
                             if self.permissions.allow_model(r["model"], "read")]
        desc["filter_paths"] = {
            k: v for k, v in desc["filter_paths"].items()
            if (k.split(".")[0] in visible)
        }
        desc["search_fields"] = [f for f in desc["search_fields"] if f in visible]
        desc["list_display"] = [f for f in desc["list_display"] if f in visible]
        return m, desc

    def _writable(self) -> None:
        if self.config.read_only:
            raise StudioError(403, "read_only", "Studio is in read-only mode")

    @staticmethod
    def _db(conn: Optional[str]) -> Any:
        """Resolve a connection name to its client.

        A batch passes the live connection yielded by ``in_transaction`` so
        every write joins the same transaction; accept an already-resolved
        client for that path (it is never a user-supplied string).
        """
        if conn is None:
            return None
        if isinstance(conn, str):
            if conn not in connections.db_config:
                raise StudioError(400, "bad_connection", f"Unknown connection: {conn}")
            return connections.get(conn)
        return conn

    def _qs(self, model: type, conn: Optional[str], action: str = "read") -> Any:
        db = self._db(conn)
        qs = model.all().using_db(db) if db else model.all()
        q = self.scoping.q(model, action)
        return qs.filter(q) if q is not None else qs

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

    async def _audit(self, action: str, key: str, pk: Any, before: Any, after: Any, actor: Any,
                     events: Optional[List[Dict[str, Any]]] = None) -> None:
        event = {"action": action, "model": key, "pk": to_json(pk), "before": before,
                 "after": after, "actor": actor,
                 "at": dt.datetime.now(dt.timezone.utc).isoformat()}
        if self.config.scope is not None:
            event["scoped"] = True
        if events is not None:
            # A batch buffers audit events and emits them only after commit.
            events.append(event)
            return
        if self.config.audit:
            await self.config.audit(event)

    # ---------- schema / meta
    def schema(self) -> Dict[str, Any]:
        models = []
        for k, m in I.all_models().items():
            if not self.config.is_allowed(k) or not self.permissions.allow_model(k, "read"):
                continue
            desc = I.describe(m, self.config)
            desc["fields"] = self.permissions.visible_fields(k, desc["fields"])
            visible = {f["name"] for f in desc["fields"]}
            desc["relations"] = [r for r in desc["relations"]
                                 if self.permissions.allow_model(r["model"], "read")]
            desc["filter_paths"] = {
                n: p for n, p in desc["filter_paths"].items() if n.split(".")[0] in visible
            }
            desc["search_fields"] = [f for f in desc["search_fields"] if f in visible]
            desc["list_display"] = [f for f in desc["list_display"] if f in visible]
            models.append(desc)
        return {
            "read_only": self.config.read_only,
            "features": {"ai_filter": self.config.ai_filter is not None},
            "models": models,
            "connections": list(connections.db_config),
            "limits": {
                "default_page_size": self.config.default_page_size,
                "max_page_size": self.config.max_page_size,
                "max_bulk": self.config.max_bulk,
                "max_batch": self.config.max_batch,
                "max_export_rows": self.config.max_export_rows,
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
                   filters: List[Dict[str, Any]], search: Optional[str], conn: Optional[str],
                   after: Optional[str] = None, before: Optional[str] = None) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        limit = min(max(int(limit or self.config.default_page_size), 1), self.config.max_page_size)
        page = max(int(page), 1)
        built = build_query(desc, self._enums(model, desc), filters, search, sort)
        qs = self._qs(model, conn)
        if built["q"] is not None:
            qs = qs.filter(built["q"])
        total = await qs.count()
        order = built["order"] or [desc["pk"]]
        # A total order needs the pk as a tie-breaker even when the host sorts
        # by another field, so equal sort values still paginate deterministically.
        if not any(k.lstrip("-") == desc["pk"] for k in order):
            order = list(order) + [desc["pk"]]
        qs = qs.order_by(*order)

        # Keyset cursors are decoded with the configured secret. A tampered
        # or malformed token is rejected as a 400 rather than silently paged.
        cursor = after or before
        if cursor:
            payload = decode_cursor(cursor, self.config.cursor_secret)
            if payload is None:
                raise StudioError(400, "bad_cursor", "Invalid or tampered cursor")
            if payload.get("pk") is not None:
                qs = qs.filter(keyset_condition(order, payload, desc["pk"], bool(after)))

        items = await qs.offset((page - 1) * limit if not cursor else 0).limit(limit)
        rows = await self._rows_with_display(items, desc, conn)
        out = {"items": rows, "total": total, "page": page, "limit": limit}
        # Next/prev cursors only reference the pk (always visible) and any
        # visible ordering field — never a hidden field's value.
        visible = {f["name"] for f in desc["fields"]}
        if rows:
            desc["cursor_fields"] = [k.lstrip("-") for k in order if k.lstrip("-") in visible]
            out["next_cursor"] = encode_cursor(cursor_payload(desc, rows[-1], visible),
                                                self.config.cursor_secret)
            out["prev_cursor"] = encode_cursor(cursor_payload(desc, rows[0], visible),
                                                self.config.cursor_secret)
        return out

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
            # A `to_field` FK stores the target field's value, not its pk.
            target = r.get("related_pk") or rdesc["pk"]
            one = None
            if fk is not None:
                # Scope applies to the target model too: following a child's FK
                # must not expose a parent row the caller cannot read directly.
                one = await self._qs(rmodel, conn, "read").get_or_none(**{target: fk})
            items, total = ([one] if one else []), (1 if one else 0)
        else:
            qs = getattr(obj, rel).all() if r["type"] in ("m2m", "backward_fk") else rmodel.filter(**{r["via"]: obj.pk})
            rq = self.scoping.q(rmodel, "read")
            if rq is not None:
                qs = qs.filter(rq)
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
        def neutralise(cell: str) -> str:
            # Spreadsheets treat =, +, - and @ as a formula even when the cell
            # starts with whitespace or control characters (they trim before
            # evaluating), so inspect the first *significant* character. Prefix
            # the original cell with an apostrophe to keep the value intact.
            stripped = cell.lstrip(" \t\r\n\v\f\x00")
            return "'" + cell if stripped[:1] in ("=", "+", "-", "@") else cell

        for row in rows:
            cells = ["" if row[c] is None else (json.dumps(row[c]) if isinstance(row[c], (dict, list)) else str(row[c]))
                     for c in cols]
            w.writerow([neutralise(c) for c in cells])
        return "text/csv; charset=utf-8", buf.getvalue().encode()

    def preview(self, key: str, filters: List[Dict[str, Any]], search: Optional[str],
                sort: Optional[str], limit: int) -> Dict[str, Any]:
        model, desc = self._ctx(key)
        built = build_query(desc, self._enums(model, desc), filters, search, sort)
        qs = self._qs(model, None, "read")
        if built["q"] is not None:
            qs = qs.filter(built["q"])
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
        allowed = self.permissions.writable_fields(
            I.model_key(model), desc["fields"])
        by_name = {f["name"]: f for f in desc["fields"]}
        computed = self._display_suffixes(desc)
        out: Dict[str, Any] = {}
        for k, v in data.items():
            if k in computed:
                continue  # server-side computed, never stored
            f = by_name.get(k)
            if f is None:
                raise StudioError(400, "unknown_field", f"Unknown field: {k}")
            if k not in allowed:
                raise StudioError(403, "field_forbidden", f"Cannot write field: {k}")
            if f["readonly"] or (f["pk"] and not creating):
                raise StudioError(400, "readonly_field", f"Field is read-only: {k}")
            if f["kind"] in ("fk", "o2o"):
                if v is None and not f["null"]:
                    raise StudioError(400, "bad_request", f"{k} is required")
                out[f"{k}_id"] = None if v is None else from_json(f["pk_kind"], v)
            else:
                out[k] = from_json(f["kind"], v, I.enum_type(model, k) if f["kind"] == "enum" else None)
        return out

    async def _validate_fk(self, desc: Dict[str, Any], coerced: Dict[str, Any],
                           conn: Optional[str] = None) -> None:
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
            qs = related_model.filter(**{f["related_pk"]: coerced[key]})
            db = self._db(conn)
            if db:
                qs = qs.using_db(db)
            target = await qs.first()
            if target is None:
                raise StudioError(404, "not_found", f"{f['related_model']} {coerced[key]} not found")

    async def create(self, key: str, data: Dict[str, Any], conn: Optional[str], actor: Any,
                     events: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        coerced = self._coerce(model, desc, data, True)
        await self._validate_fk(desc, coerced, conn)
        obj = await model.create(using_db=self._db(conn), **coerced)
        rows = await self._rows_with_display([obj], desc, conn)
        row = rows[0]
        await self._audit("create", key, obj.pk, None, row, actor, events)
        return row

    async def update(self, key: str, pk: str, data: Dict[str, Any], conn: Optional[str], actor: Any,
                     expected: Optional[Dict[str, Any]] = None,
                     events: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        obj = await self._get(model, desc, pk, conn)
        before = (await self._rows_with_display([obj], desc, conn))[0]
        if expected is not None:
            for field, value in expected.items():
                if field not in before:
                    raise StudioError(400, "bad_request", f"Unknown expected field: {field}")
                if before[field] != value:
                    raise StudioError(409, "conflict", f"Row changed: {field}")
        coerced = self._coerce(model, desc, data, False)
        await self._validate_fk(desc, coerced, conn)
        obj.update_from_dict(coerced)
        await obj.save(using_db=self._db(conn))
        after = (await self._rows_with_display([obj], desc, conn))[0]
        await self._audit("update", key, obj.pk, before, after, actor, events)
        return after

    async def delete(self, key: str, pk: str, conn: Optional[str], actor: Any,
                     events: Optional[List[Dict[str, Any]]] = None) -> None:
        self._writable()
        model, desc = self._ctx(key)
        obj = await self._get(model, desc, pk, conn)
        before = self._row(obj, desc)
        await obj.delete(using_db=self._db(conn))
        await self._audit("delete", key, pk, before, None, actor, events)

    async def bulk_delete(self, key: str, ids: List[Any], conn: Optional[str], actor: Any) -> int:
        self._writable()
        if len(ids) > self.config.max_bulk:
            raise StudioError(400, "too_many", f"At most {self.config.max_bulk} rows per request")
        for pk in ids:
            await self.delete(key, str(pk), conn, actor)
        return len(ids)

    async def m2m(self, key: str, pk: str, rel: str, ids: List[Any], add: bool,
                  conn: Optional[str], actor: Any,
                  events: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        self._writable()
        model, desc = self._ctx(key)
        r = next((x for x in desc["relations"] if x["name"] == rel and x["type"] == "m2m"), None)
        if r is None:
            raise StudioError(400, "not_m2m", f"{rel} is not a many-to-many relation")
        obj = await self._get(model, desc, pk, conn)
        rmodel, rdesc = self._ctx(r["model"])
        targets = []
        for i in ids:
            t = await self._qs(rmodel, conn, "read").get_or_none(pk=self._pk(rdesc, i))
            if t is None:
                raise StudioError(404, "not_found", f"{rdesc['name']} {i} not found")
            targets.append(t)
        manager = getattr(obj, rel)
        db = self._db(conn)
        await (manager.add(*targets, using_db=db) if add else manager.remove(*targets, using_db=db))
        await self._audit("m2m_add" if add else "m2m_remove", key, obj.pk, None,
                          {"relation": rel, "ids": ids}, actor, events)
        return {"ok": True, "count": len(targets)}

    # ---------- v0.5.0: atomic batch
    _BATCH_OPS = {"create", "update", "delete", "m2m_add", "m2m_remove"}

    @staticmethod
    def _conn_name(conn: Optional[str]) -> str:
        """Treat the default connection and an unspecified one as the same."""
        return conn or "default"

    def _check_batch(self, operations: Any, conn: Optional[str]) -> None:
        self._writable()
        if not isinstance(operations, list):
            raise StudioError(400, "bad_request", "operations must be a JSON list")
        if len(operations) > self.config.max_batch:
            raise StudioError(400, "too_many",
                              f"At most {self.config.max_batch} operations per batch")
        batch_conn = self._conn_name(conn)
        # Validate connection names and shapes before opening a transaction, so
        # a malformed body fails fast and never touches the database.
        self._db(conn)
        for i, op in enumerate(operations):
            if not isinstance(op, dict):
                raise StudioError(400, "bad_request", "each operation must be an object",
                                  detail={"index": i})
            if self._conn_name(op.get("connection")) != batch_conn:
                raise StudioError(400, "bad_connection",
                                  "all operations in a batch must use one connection",
                                  detail={"index": i})
            name = op.get("op")
            if name not in self._BATCH_OPS:
                raise StudioError(400, "bad_request", f"Unknown batch operation: {name}",
                                  detail={"index": i})
            if not isinstance(op.get("model"), str):
                raise StudioError(400, "bad_request", "operation.model is required",
                                  detail={"index": i})
            required = {
                "create": ("data",),
                "update": ("pk", "data"),
                "delete": ("pk",),
                "m2m_add": ("pk", "rel", "ids"),
                "m2m_remove": ("pk", "rel", "ids"),
            }[name]
            for field in required:
                if field not in op:
                    raise StudioError(400, "bad_request", f"operation.{field} is required",
                                      detail={"index": i})

    async def batch(self, operations: Any, conn: Optional[str], actor: Any,
                    batch_id: Optional[str] = None) -> Dict[str, Any]:
        """Run an ordered list of writes in one transaction, all-or-nothing.

        Atomicity requires the database/driver to support transactions; SQLite,
        Postgres and MySQL all do when the driver is configured normally. Every
        operation reuses the single-row methods (so permissions, scope, typed
        coercion and signals are identical); audit events are buffered and
        emitted only after a successful commit, sharing one ``batch_id``.
        """
        self._check_batch(operations, conn)
        batch_id = batch_id or uuid.uuid4().hex
        events: List[Dict[str, Any]] = []
        results: List[Dict[str, Any]] = []

        async with transactions.in_transaction(conn) as tx:
            for i, op in enumerate(operations):
                name = op["op"]
                try:
                    if name == "create":
                        result = await self.create(op["model"], op["data"], tx, actor, events)
                    elif name == "update":
                        result = await self.update(op["model"], str(op["pk"]), op["data"], tx,
                                                   actor, op.get("expected"), events)
                    elif name == "delete":
                        await self.delete(op["model"], str(op["pk"]), tx, actor, events)
                        result = {"deleted": 1}
                    else:  # m2m_add / m2m_remove
                        result = await self.m2m(op["model"], str(op["pk"]), op["rel"],
                                                op["ids"], name == "m2m_add", tx, actor, events)
                except StudioError as e:
                    raise StudioError(e.status, e.code, f"Operation {i}: {e.message}",
                                      headers=e.headers,
                                      detail={**e.detail, "index": i, "operation": i}) from e
                results.append({"index": i, "op": name, "result": result})

        # Only reached after the transaction committed: a rolled-back batch
        # leaves no audit trail at all.
        for event in events:
            event["batch_id"] = batch_id
            if self.config.audit:
                await self.config.audit(event)
        return {"batch_id": batch_id, "count": len(operations), "results": results}

    # ---------- v0.5.0: optional AI filter hook
    async def ai_filter(self, key: str, text: Any) -> Dict[str, Any]:
        """Ask the host-supplied hook for filters, then whitelist the answer.

        The returned filters are for the UI to show as reviewable chips; they
        are never applied here. A missing hook, timeout, hook error or bad
        output all map to clear errors with no row data in the response.
        """
        if self.config.ai_filter is None:
            raise StudioError(404, "not_available", "AI filter hook is not configured")
        model, desc = self._ctx(key)          # permission/exclude already applied
        from .ai import build_prompt, parse_response
        prompt = build_prompt(desc, str(text or ""), "filter", self.config.ai_max_prompt)
        try:
            raw = await asyncio.wait_for(
                self.config.ai_filter(prompt, "filter"), timeout=self.config.ai_timeout)
        except asyncio.TimeoutError as e:
            raise StudioError(504, "ai_timeout", "AI filter timed out") from e
        except Exception as e:
            raise StudioError(502, "ai_error", f"AI filter failed: {e}") from e
        filters = parse_response(raw, desc, self._enums(model, desc))
        return {"filters": filters, "text": str(text or "")}

    def ai_prompt(self, key: str, text: Any) -> Dict[str, str]:
        """Return the exact prompt (no call) - useful for hosts/tests."""
        model, desc = self._ctx(key)
        from .ai import build_prompt
        return {"prompt": build_prompt(desc, str(text or ""), "filter", self.config.ai_max_prompt)}
