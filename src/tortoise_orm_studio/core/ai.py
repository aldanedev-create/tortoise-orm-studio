"""Optional AI filter hook: prompt building + strict, untrusted output parsing.

Studio ships NO model, key or AI dependency. The host supplies an async
callable ``(prompt, task) -> str``. Everything the model returns is treated as
untrusted text: it is parsed as strict JSON and then run through the SAME
whitelist as manual filters via :func:`filters.build_query`. No row data ever
enters the prompt, and no model output is executed as SQL or code.
"""
from __future__ import annotations

import json
import re
from typing import Any, Dict, List

from .filters import OPS, TEXT, TEXT_KINDS, build_query
from .http import StudioError

_FENCE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.S | re.I)


def build_prompt(desc: Dict[str, Any], text: str, task: str = "filter",
                 max_chars: int = 2000) -> str:
    """Describe the *visible* schema and ask for JSON filters.

    ``desc`` must already be permission-filtered by ``StudioService._ctx``:
    hidden fields (exclude / permissions) are absent here, so their names
    never reach the model. No row values are included.
    """
    lines = [
        f"Task: {task}",
        "Return ONLY a JSON array of objects with keys: field, op, value.",
        "No prose, no markdown, no explanation.",
        f"Allowed operators: {', '.join(sorted(OPS))}.",
        f"Text operators ({', '.join(sorted(TEXT))}) apply only to text fields "
        f"({', '.join(sorted(TEXT_KINDS))}).",
        f"Model: {desc.get('key', '')}",
        "Fields (name: kind):",
    ]
    for f in desc.get("fields", []):
        if f.get("pk"):
            continue  # the pk is always visible; no need to advertise it
        choices = f.get("choices") or []
        suffix = f" choices={choices}" if choices else ""
        lines.append(f"  - {f['name']}: {f['kind']}{suffix}")
    for path, info in (desc.get("filter_paths") or {}).items():
        if info.get("traversal"):
            lines.append(f"  - {path}: {info.get('kind')} (related field)")
    clean = str(text or "")[:max_chars]
    lines += ["User request:", clean, "Filters:"]
    return "\n".join(lines)


def parse_response(raw: Any, desc: Dict[str, Any], enums: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Parse model text into manual-filter-shaped objects, or 400 bad_ai_output.

    Code fences are stripped. The decoded value must be a list of objects with
    only the keys ``field``, ``op`` and ``value``; every field/operator/value is
    then validated by ``build_query`` (the manual filter whitelist).
    """
    text = raw if isinstance(raw, str) else ""
    fence = _FENCE.match(text)
    if fence:
        text = fence.group(1)
    try:
        data = json.loads(text)
    except (ValueError, TypeError) as e:
        raise StudioError(400, "bad_ai_output", "AI returned invalid JSON") from e
    if not isinstance(data, list):
        raise StudioError(400, "bad_ai_output", "AI output must be a JSON list")
    out: List[Dict[str, Any]] = []
    for item in data:
        if not isinstance(item, dict):
            raise StudioError(400, "bad_ai_output", "Each AI filter must be an object")
        extra = set(item) - {"field", "op", "value"}
        if extra:
            raise StudioError(400, "bad_ai_output", f"Unexpected AI filter keys: {sorted(extra)}")
        field, op, value = item.get("field"), item.get("op", "eq"), item.get("value")
        if not isinstance(field, str) or not isinstance(op, str):
            raise StudioError(400, "bad_ai_output", "AI filter field/op must be strings")
        if len(field) > 200 or len(op) > 32:
            raise StudioError(400, "bad_ai_output", "AI filter field/op is too long")
        out.append({"field": field, "op": op, "value": value})
    try:
        build_query(desc, enums, out, None, None)
    except StudioError as e:
        raise StudioError(400, "bad_ai_output", f"AI filter rejected: {e.message}") from e
    return out
