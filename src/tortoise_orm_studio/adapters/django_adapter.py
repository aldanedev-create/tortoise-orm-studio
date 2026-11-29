"""
Django integration for tortoise-orm-studio.

Requires Django 4.1+ running under ASGI (async views). WSGI is not supported
because the Studio core is async.

Django has no ``app.mount()`` — add URL patterns to your project's ``urls.py``::

    from tortoise_orm_studio import Studio
    from tortoise_orm_studio.adapters.django_adapter import urls

    studio = Studio(read_only=False, auth=basic_auth("admin", "secret"))
    urlpatterns = [
        *urls(studio, prefix="studio"),
        # ...your other patterns
    ]

Run under ``daphne``, ``uvicorn``, or Django's ASGI development server.
"""
from __future__ import annotations

from typing import Any
from urllib.parse import parse_qs

from ..core.http import StudioRequest, StudioResponse


def make_view(studio: Any):
    """Return an async Django view that delegates to Studio.

    The view reads only what the core needs: method, path, query, headers,
    body, remote address. It writes back exactly what StudioResponse carries.
    """

    async def studio_view(request, tail: str = ""):
        from django.http import HttpResponse

        req = StudioRequest(
            method=request.method,
            path="/" + (tail or ""),
            query=dict(parse_qs(request.META.get("QUERY_STRING", ""))),
            headers={k.lower(): v for k, v in request.headers.items()},
            body=request.body,
            client=request.META.get("REMOTE_ADDR"),
            raw=request,
        )
        res = await studio.handle(req)
        return HttpResponse(
            res.body,
            status=res.status,
            headers=res.headers,
            content_type=None,
        )

    studio_view.__name__ = "tortoise_orm_studio_view"
    studio_view.__doc__ = "Async Django view — delegates to Studio.handle()."
    return studio_view


def urls(studio: Any, prefix: str = "studio") -> list:
    """Return Django URL patterns for Studio.

    Two patterns cover both the bare mount (``/studio/``) and every nested
    path (``/studio/api/health``, ``/studio/static/app.js``, ...).
    """
    from django.urls import path, re_path

    p = prefix.strip("/")
    view = make_view(studio)
    return [
        path(f"{p}/", view),
        re_path(rf"^{p}/(?P<tail>.+)$", view),
    ]


def install(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    """Django has no ``app.mount()`` — the installer exists only to raise help."""
    raise NotImplementedError(
        "Django does not support studio.mount(app, 'django'). Instead, in your "
        "project's urls.py:\n\n"
        "    from tortoise_orm_studio.adapters.django_adapter import urls\n"
        f"    urlpatterns = [*urls(studio, prefix={prefix.strip('/')!r}), ...]\n\n"
        "Requires Django 4.1+ running under ASGI (daphne / uvicorn / runserver --async)."
    )
