"""Aerich migration inspection — read-only.

Aerich stores applied migrations in a table named ``aerich`` (``app, version``)
and migration files as ``{migrations_dir}/{app}/{version}.sql``. This module
reads both and returns a unified view: which migrations are applied, which
are present on disk but not applied (pending), and where the files live.

Best-effort: if the migrations directory can't be found, ``migrations_dir``
is null and ``pending`` is empty — the panel still shows applied rows.
"""
from __future__ import annotations

import pathlib
from typing import Any, Dict, List, Optional

from tortoise import connections


_CANDIDATE_DIRS = ("migrations", "./migrations", "aerich/migrations", "db/migrations")


def _find_migrations_dir(explicit: Optional[str]) -> Optional[pathlib.Path]:
    if explicit:
        p = pathlib.Path(explicit)
        return p if p.is_dir() else None
    for candidate in _CANDIDATE_DIRS:
        p = pathlib.Path(candidate)
        if p.is_dir():
            return p
    return None


def _pending(applied: List[Dict[str, Any]], migrations_dir: pathlib.Path) -> List[Dict[str, Any]]:
    applied_set = {(row["app"], str(row["version"])) for row in applied}
    pending: List[Dict[str, Any]] = []
    for app_dir in sorted(migrations_dir.iterdir()):
        if not app_dir.is_dir():
            continue
        app = app_dir.name
        for sql_file in sorted(app_dir.glob("*.sql")):
            version = sql_file.stem
            if (app, version) not in applied_set:
                pending.append({
                    "app": app,
                    "version": version,
                    "file": sql_file.name,
                })
    return pending


async def inspect(migrations_dir: Optional[str] = None) -> Dict[str, Any]:
    """Return applied + pending migrations for the active connection.

    Shape:
        {
          "available": bool,             # aerich table exists in at least one DB
          "connection": str | None,      # which connection has it
          "applied": [{app, version}],
          "migrations_dir": str | None,  # resolved absolute path, or null
          "pending": [{app, version, file}],
        }
    """
    applied: List[Dict[str, Any]] = []
    connection_name: Optional[str] = None

    for name in list(connections.db_config):
        try:
            rows = await connections.get(name).execute_query_dict(
                "SELECT app, version FROM aerich ORDER BY id")
            applied = rows
            connection_name = name
            break
        except Exception:
            continue

    resolved = _find_migrations_dir(migrations_dir)
    pending: List[Dict[str, Any]] = []
    if resolved is not None:
        pending = _pending(applied, resolved)

    return {
        "available": bool(applied),
        "connection": connection_name,
        "applied": applied,
        "migrations_dir": str(resolved.resolve()) if resolved else None,
        "pending": pending,
    }
