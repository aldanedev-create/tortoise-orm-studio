"""Reads Tortoise model metadata and turns it into plain dicts the API can serve."""
from __future__ import annotations

from typing import Any, Dict, List

from tortoise import Tortoise, fields

_KINDS = [
    (fields.BooleanField, "bool"),
    (fields.IntField, "int"), (fields.BigIntField, "int"), (fields.SmallIntField, "int"),
    (fields.FloatField, "float"), (fields.DecimalField, "decimal"),
    (fields.UUIDField, "uuid"), (fields.DatetimeField, "datetime"),
    (fields.DateField, "date"), (fields.TimeField, "time"),
    (fields.JSONField, "json"), (fields.BinaryField, "binary"),
    (fields.TextField, "text"), (fields.CharField, "string"),
]


def field_kind(f: Any) -> str:
    if getattr(f, "enum_type", None) is not None:
        return "enum"
    for cls, kind in _KINDS:
        if isinstance(f, cls):
            return kind
    return "string"


def model_key(model: type) -> str:
    return f"{model._meta.app}.{model.__name__}"


def all_models() -> Dict[str, type]:
    return {f"{app}.{name}": m for app, models in Tortoise.apps.items() for name, m in models.items()}


def enum_type(model: type, name: str) -> Any:
    return getattr(model._meta.fields_map[name], "enum_type", None)


def _pick_display_field(related: type, related_pk_name: str) -> str:
    """Best human-readable scalar on the related model, or the pk as a fallback."""
    meta = related._meta
    skip = (meta.fk_fields | meta.o2o_fields | meta.m2m_fields
            | meta.backward_fk_fields | meta.backward_o2o_fields)
    for fname, rf in meta.fields_map.items():
        if fname in skip or fname == related_pk_name:
            continue
        if field_kind(rf) == "string":
            return fname
    return related_pk_name


def _filter_paths(model: type, data: List[Dict[str, Any]], rels: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Direct fields plus one-level traversal through forward FK/O2O."""
    paths: Dict[str, Dict[str, Any]] = {}
    for f in data:
        paths[f["name"]] = {"kind": f["kind"], "traversal": False}

    am = all_models()
    for r in rels:
        if r["type"] not in ("fk", "o2o"):
            continue
        rel_model = am.get(r["model"])
        if rel_model is None:
            continue
        rel_meta = rel_model._meta
        rel_skip = (rel_meta.fk_fields | rel_meta.o2o_fields | rel_meta.m2m_fields
                    | rel_meta.backward_fk_fields | rel_meta.backward_o2o_fields)
        for rname, rf in rel_meta.fields_map.items():
            if rname in rel_skip:
                continue
            paths[f"{r['name']}.{rname}"] = {
                "kind": field_kind(rf),
                "traversal": True,
                "via": r["name"],
            }
    return paths


def describe(model: type, config: Any) -> Dict[str, Any]:
    meta, cfg = model._meta, config.cfg_for(model)
    hidden = set(cfg.exclude)
    data: List[Dict[str, Any]] = []
    rels: List[Dict[str, Any]] = []

    for name, f in meta.fields_map.items():
        if name in hidden:
            continue

        if name in meta.fk_fields or name in meta.o2o_fields:
            kind = "fk" if name in meta.fk_fields else "o2o"
            related = f.related_model
            # A FK may point at a non-pk unique field via `to_field`. Resolve
            # that field (not always the pk) so coercion, validation and the
            # related route all use the same target column.
            related_pk_name = getattr(f, "to_field", None) or related._meta.pk_attr
            pk_kind = field_kind(related._meta.fields_map[related_pk_name])
            column = getattr(f, "source_field", None) or f"{name}_id"
            display = _pick_display_field(related, related_pk_name)

            rels.append({
                "name": name, "type": kind,
                "model": model_key(related),
                "nullable": bool(f.null),
                "column": column,
                "via": None,
                "related_pk": related_pk_name,
                "pk_kind": pk_kind,
            })
            data.append({
                "name": name, "kind": kind, "pk": False,
                "null": bool(f.null), "generated": False,
                "readonly": name in cfg.readonly_fields,
                "max_length": None,
                "related_model": model_key(related),
                "related_pk": related_pk_name,
                "column": column,
                "pk_kind": pk_kind,
                "display_field": display,
            })

        elif name in meta.m2m_fields:
            rels.append({
                "name": name, "type": "m2m",
                "model": model_key(f.related_model),
                "nullable": True, "column": None, "via": None,
            })

        elif name in meta.backward_fk_fields or name in meta.backward_o2o_fields:
            kind = "backward_fk" if name in meta.backward_fk_fields else "backward_o2o"
            rels.append({
                "name": name, "type": kind,
                "model": model_key(f.related_model),
                "nullable": True, "column": None,
                "via": f.relation_field,
            })

        else:
            kind = field_kind(f)
            d: Dict[str, Any] = {
                "name": name, "kind": kind,
                "pk": name == meta.pk_attr, "null": bool(f.null),
                "generated": bool(f.generated),
                "readonly": bool(f.generated or getattr(f, "auto_now", False)
                                 or getattr(f, "auto_now_add", False)
                                 or name in cfg.readonly_fields),
                "max_length": getattr(f, "max_length", None),
            }
            if kind == "enum":
                d["choices"] = [e.value for e in f.enum_type]
            data.append(d)

    names = [d["name"] for d in data]
    default_cols = [d["name"] for d in data if d["kind"] not in ("json", "binary", "text")][:8]
    shown = [n for n in (cfg.list_display or default_cols) if n in names]
    searchable = cfg.search_fields if cfg.search_fields is not None else \
        [d["name"] for d in data if d["kind"] in ("string", "text")][:5]

    return {
        "key": model_key(model), "app": meta.app, "name": model.__name__, "table": meta.db_table,
        "pk": meta.pk_attr, "fields": data, "relations": rels, "list_display": shown,
        "search_fields": [n for n in searchable if n in names],
        "filter_paths": _filter_paths(model, data, rels),
    }


def er_mermaid(models: Dict[str, type], config: Any) -> str:
    def ent(key: str) -> str:
        """Mermaid entity names cannot contain dots."""
        return key.replace(".", "_")

    out, seen = ["erDiagram"], set()
    descs = {k: describe(m, config) for k, m in models.items()}
    for key, d in descs.items():
        out.append(f"  {ent(key)} {{")
        out += [f"    {f['kind']} {f['name']}" + (" PK" if f["pk"] else "") for f in d["fields"]]
        out.append("  }")
    for key, d in descs.items():
        for r in d["relations"]:
            if r["type"] == "fk":
                out.append(f'  {ent(r["model"])} ||--o{{ {ent(key)} : "{r["name"]}"')
            elif r["type"] == "o2o":
                out.append(f'  {ent(r["model"])} ||--|| {ent(key)} : "{r["name"]}"')
            elif r["type"] == "m2m":
                pair = frozenset((key, r["model"]))
                if pair not in seen:
                    seen.add(pair)
                    out.append(f'  {ent(key)} }}o--o{{ {ent(r["model"])} : "{r["name"]}"')
    return "\n".join(out)


def pydantic_code(model: type) -> str:
    n = model.__name__
    return (f"from tortoise.contrib.pydantic import pydantic_model_creator\n"
            f"from {model.__module__} import {n}\n\n"
            f"{n}_Pydantic = pydantic_model_creator({n})\n"
            f'{n}In_Pydantic = pydantic_model_creator({n}, name="{n}In", exclude_readonly=True)\n')
