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
        app.add_route(self.__call__, self.prefix + "/", methods=methods, name="studio_root")
        app.add_route(self.__call__, self.prefix + "/<tail:path>", methods=methods, name="studio_tail")


def install(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    SanicAdapter(studio, prefix).install(app)
