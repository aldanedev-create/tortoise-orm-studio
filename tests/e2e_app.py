"""In-process FastAPI app used by the Playwright end-to-end tests.

No auth (the browser talks to localhost), read/write enabled, seeded rows,
and the audit hook wired so the audit view has content. Run with uvicorn from
the e2e fixture on a random free port.
"""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from tortoise.contrib.fastapi import register_tortoise

from tortoise_orm_studio import Studio
from tortoise_orm_studio.core.audit import hook as audit_hook

TORTOISE_ORM = {
    "connections": {"default": "sqlite://:memory:"},
    "apps": {"models": {
        "models": ["tests.models", "tortoise_orm_studio.core.audit"],
        "default_connection": "default",
    }},
}


def build_app() -> FastAPI:
    app = FastAPI(title="tortoise-orm-studio e2e")
    register_tortoise(
        app, config=TORTOISE_ORM, generate_schemas=True,
    )
    # axe-core is a test-only, same-origin asset. The studio CSP forbids
    # injected inline scripts, so the accessibility test loads it via <script src>.
    axe = Path(__file__).resolve().parent / "js" / "node_modules" / "axe-core" / "axe.min.js"
    if axe.is_file():
        @app.get("/studio/axe.min.js", include_in_schema=False)
        def serve_axe():
            return FileResponse(axe, media_type="text/javascript")

    Studio(read_only=False, audit=audit_hook).mount(app, "fastapi", prefix="/studio")
    return app
