"""Pure ASGI app: works unchanged under FastAPI, Starlette, Litestar, Quart (via mount), uvicorn, etc."""
from __future__ import annotations

from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs

from tortoise import Tortoise, connections

from ..core.http import StudioRequest


class StudioASGI:
    def __init__(self, studio: Any, tortoise_config: Optional[dict] = None):
        self.studio, self.tortoise_config = studio, tortoise_config

    async def __call__(self, scope: Dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] == "lifespan":
            return await self._lifespan(receive, send)
        if scope["type"] != "http":
            return
        body, more = b"", True
        while more:
            msg = await receive()
            body += msg.get("body", b"")
            more = msg.get("more_body", False)
        path, root = scope.get("path", "/"), scope.get("root_path", "")
        if root and path.startswith(root):          # newer Starlette keeps the full path
            path = path[len(root):]
        client = scope.get("client")
        req = StudioRequest(
            method=scope["method"], path=path or "/",
            query=parse_qs(scope.get("query_string", b"").decode("latin-1")),
            headers={k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])},
            body=body, client=client[0] if client else None, raw=scope)
        res = await self.studio.handle(req)
        headers: List[Any] = [(k.encode("latin-1"), v.encode("latin-1")) for k, v in res.headers.items()]
        headers.append((b"content-length", str(len(res.body)).encode()))
        await send({"type": "http.response.start", "status": res.status, "headers": headers})
        await send({"type": "http.response.body", "body": res.body})

    async def _lifespan(self, receive: Any, send: Any) -> None:
        while True:
            msg = await receive()
            if msg["type"] == "lifespan.startup":
                try:
                    if self.tortoise_config:
                        try:   # Tortoise 1.x keeps state per task; the lifespan task != the request tasks
                            await Tortoise.init(config=self.tortoise_config, _enable_global_fallback=True)
                        except TypeError:   # older Tortoise has no such option (and no such problem)
                            await Tortoise.init(config=self.tortoise_config)
                    await send({"type": "lifespan.startup.complete"})
                except Exception as exc:
                    await send({"type": "lifespan.startup.failed", "message": str(exc)})
                    return
            elif msg["type"] == "lifespan.shutdown":
                if self.tortoise_config:
                    await connections.close_all()
                await send({"type": "lifespan.shutdown.complete"})
                return


def install_starlette(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    """FastAPI and Starlette."""
    app.mount("/" + prefix.strip("/"), studio.asgi(), name="tortoise_orm_studio")


def install_litestar(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    from litestar import asgi
    asgi_app = studio.asgi()

    # `copy_scope=True` is supported by Litestar >= 2.11; older releases can
    # still mount Studio, they just share the scope dict with us (we replace
    # it rather than mutating it, so either way is safe).
    try:
        mount = asgi("/" + prefix.strip("/"), is_mount=True, copy_scope=True)
    except TypeError:                                    # pragma: no cover - old Litestar
        mount = asgi("/" + prefix.strip("/"), is_mount=True)

    @mount
    async def tortoise_orm_studio(scope: Any, receive: Any, send: Any) -> None:
        # Litestar's mount handler appends a "/" to nested paths (e.g.
        # /studio/api/schema reaches us as /api/schema/). Studio routes are
        # exact, so strip the synthetic slash at the adapter boundary.
        path = scope.get("path", "")
        if path and path != "/" and path.endswith("/"):
            scope = dict(scope, path=path.rstrip("/"))
        await asgi_app(scope, receive, send)

    app.register(tortoise_orm_studio)
