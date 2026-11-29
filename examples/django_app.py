"""Django 4.1+ ASGI example for tortoise-orm-studio.

Django has no ``app.mount()``. Instead, add URL patterns to your project.

    pip install "tortoise-orm-studio[django,cli]"
    uvicorn examples.django_app:application --reload --port 8001

Then open http://127.0.0.1:8001/studio/
Login: admin / change-me

Read-only by default. Set ``read_only=False`` below to enable writes.
"""
from __future__ import annotations

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# ── Django settings (before django.setup) ──
from django.conf import settings
if not settings.configured:
    settings.configure(
        DEBUG=True,
        SECRET_KEY="dev-only-not-for-production",
        ROOT_URLCONF=__name__,
        ALLOWED_HOSTS=["*"],
        INSTALLED_APPS=[],
        MIDDLEWARE=[],
        DATABASES={},  # Django holds no data; Tortoise owns the DB
    )

import django
django.setup()

# ── Tortoise + Studio (after Django is set up) ──
from django.core.asgi import get_asgi_application
from tortoise import Tortoise

from tortoise_orm_studio import Studio, basic_auth
from tortoise_orm_studio.adapters.django_adapter import urls


TORTOISE_ORM = {
    "connections": {"default": "sqlite://.django_example.sqlite3"},
    "apps": {"models": {"models": ["tests.models"], "default_connection": "default"}},
}

studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))

# Django reads ``urlpatterns`` from this module (ROOT_URLCONF = __name__)
urlpatterns = [
    *urls(studio, prefix="studio"),
]

# ── ASGI wrapper: lifespan + lazy Tortoise init ──
django_app = get_asgi_application()

_initialized = False


async def _ensure_tortoise() -> None:
    global _initialized
    if _initialized:
        return
    try:
        # Tortoise 1.x: per-task state — must use fallback for cross-task access
        await Tortoise.init(config=TORTOISE_ORM, _enable_global_fallback=True)
    except TypeError:  # older Tortoise without the flag
        await Tortoise.init(config=TORTOISE_ORM)
    await Tortoise.generate_schemas()
    _initialized = True


async def application(scope, receive, send) -> None:
    if scope["type"] == "lifespan":
        while True:
            msg = await receive()
            if msg["type"] == "lifespan.startup":
                await send({"type": "lifespan.startup.complete"})
            elif msg["type"] == "lifespan.shutdown":
                if _initialized:
                    await Tortoise.close_connections()
                await send({"type": "lifespan.shutdown.complete"})
                return
    elif scope["type"] == "http":
        await _ensure_tortoise()
        await django_app(scope, receive, send)
    else:
        await django_app(scope, receive, send)
