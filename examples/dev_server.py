"""Development server for tortoise-orm-studio.

Runs a FastAPI app with the sample models in ``tests/models.py`` and the
built-in ``StudioAudit`` model, mounted at ``/studio/`` with HTTP Basic auth.
Audit hook is wired up, so every write lands in the audit log.

    python examples/dev_server.py
    # then open http://127.0.0.1:8000/studio/
    # login: admin / change-me

    python examples/dev_server.py --fresh    # delete the sqlite file first
    python examples/dev_server.py --port 9000 --read-only
"""
from __future__ import annotations

import argparse
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fastapi import FastAPI
from tortoise.contrib.fastapi import register_tortoise

from tortoise_orm_studio import Studio, basic_auth
from tortoise_orm_studio.core.audit import hook as audit_hook


DB_PATH = ROOT / ".smoke.sqlite3"

TORTOISE_ORM = {
    "connections": {"default": f"sqlite://{DB_PATH}"},
    "apps": {"models": {
        "models": ["tests.models", "tortoise_orm_studio.core.audit"],
        "default_connection": "default",
    }},
}


def build_app(read_only: bool) -> FastAPI:
    app = FastAPI(title="tortoise-orm-studio dev server")
    register_tortoise(app, config=TORTOISE_ORM, generate_schemas=True)
    Studio(
        read_only=read_only,
        auth=basic_auth("admin", "change-me"),
        audit=audit_hook,
    ).mount(app, "fastapi", prefix="/studio")
    return app


def main() -> None:
    p = argparse.ArgumentParser(description="Dev server for tortoise-orm-studio.")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--fresh", action="store_true", help="delete the sqlite file before starting")
    p.add_argument("--read-only", action="store_true", help="run Studio in read-only mode")
    args = p.parse_args()

    if args.fresh and DB_PATH.exists():
        DB_PATH.unlink()
        print(f"removed {DB_PATH.name}")

    import uvicorn
    print(f"tortoise-orm-studio dev server → http://{args.host}:{args.port}/studio/")
    print("  login: admin / change-me")
    print(f"  mode:  {'read-only' if args.read_only else 'writable'}")
    uvicorn.run(build_app(read_only=args.read_only), host=args.host, port=args.port)


if __name__ == "__main__":
    main()
