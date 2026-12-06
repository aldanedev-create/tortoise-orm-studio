from __future__ import annotations

from typing import Any

from sanic import response

from ..core.http import StudioRequest, StudioResponse
from .base import BaseAdapter


class SanicAdapter(BaseAdapter):
    async def to_request(self, request: Any) -> StudioRequest:
        return StudioRequest(
            method=request.method, path="/" + (request.match_info.get("tail") or ""),
            query={k: list(v) for k, v in request.args.items()},
            headers={k.lower(): v for k, v in request.headers.items()},
            body=request.body, client=request.ip, raw=request)

    def to_response(self, res: StudioResponse) -> Any:
        return response.raw(res.body, status=res.status, headers=res.headers)

    def install(self, app: Any) -> None:
        methods = list(self.methods)

        # Sanic passes route parameters as keyword arguments. Forwarding `tail`
        # into BaseAdapter.__call__(native) raises TypeError on every request,
        # so the wrappers consume it; to_request() still reads match_info.
        async def root(request: Any) -> Any:
            return await self(request)

        async def tail(request: Any, tail: str = "") -> Any:
            return await self(request)

        app.add_route(root, self.prefix + "/", methods=methods, name="studio_root")
        app.add_route(tail, self.prefix + "/<tail:path>", methods=methods, name="studio_tail")


def install(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    SanicAdapter(studio, prefix).install(app)
