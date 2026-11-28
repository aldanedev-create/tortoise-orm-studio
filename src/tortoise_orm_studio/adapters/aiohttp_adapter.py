from __future__ import annotations

from typing import Any

from aiohttp import web

from ..core.http import StudioRequest, StudioResponse
from .base import BaseAdapter


class AiohttpAdapter(BaseAdapter):
    async def to_request(self, request: web.Request) -> StudioRequest:
        return StudioRequest(
            method=request.method, path="/" + request.match_info.get("tail", ""),
            query={k: request.query.getall(k) for k in set(request.query.keys())},
            headers={k.lower(): v for k, v in request.headers.items()},
            body=await request.read(), client=request.remote, raw=request)

    def to_response(self, res: StudioResponse) -> web.Response:
        return web.Response(status=res.status, headers=res.headers, body=res.body)

    def install(self, app: web.Application) -> None:
        async def slash(request: web.Request) -> web.Response:
            raise web.HTTPFound(self.prefix + "/")

        app.router.add_route("GET", self.prefix, slash)
        app.router.add_route("*", self.prefix + "/{tail:.*}", self.__call__)


def install(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    AiohttpAdapter(studio, prefix).install(app)
