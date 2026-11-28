from __future__ import annotations

import argparse
import importlib
import os
import sys
from typing import Any

from .auth import basic_auth
from .core.handler import LOOPBACK
from .studio import Studio


def load_config(path: str) -> Any:
    """'settings.TORTOISE_ORM' or 'settings:TORTOISE_ORM' -> the dict."""
    module, _, attr = path.replace(":", ".").rpartition(".")
    sys.path.insert(0, os.getcwd())
    return getattr(importlib.import_module(module), attr)


def main(argv: Any = None) -> None:
    p = argparse.ArgumentParser(prog="tortoise-orm-studio", description="Browse and edit Tortoise ORM data.")
    p.add_argument("--config", required=True, help="dotted path to your TORTOISE_ORM dict")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=5555)
    p.add_argument("--write", action="store_true", help="enable create/edit/delete (default: read-only)")
    p.add_argument("--password", help="HTTP Basic password (user: studio); required for non-local hosts")
    args = p.parse_args(argv)
    if args.host not in LOOPBACK and not args.password:
        p.error("binding to a non-local host requires --password")
    studio = Studio(read_only=not args.write, auth=basic_auth("studio", args.password) if args.password else None)
    try:
        import uvicorn
    except ImportError:
        p.error("uvicorn is required: pip install 'tortoise-orm-studio[cli]'")
    print(f"Tortoise ORM Studio: http://{args.host}:{args.port} ({'read-write' if args.write else 'read-only'})")
    uvicorn.run(studio.asgi(tortoise_config=load_config(args.config)), host=args.host, port=args.port)


if __name__ == "__main__":
    main()
