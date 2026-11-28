from __future__ import annotations

from typing import Any

from ..core.http import StudioRequest, StudioResponse
from .base import BaseAdapter


class QuartAdapter(BaseAdapter):
    async def to_request(self, native: Any) -> StudioRequest:
        from quart import request
        return StudioRequest(
            method=request.method, path="/" + (native or ""),
            query={k: request.args.getlist(k) for k in request.args.keys()},
            headers={k.lower(): v for k, v in request.headers.items()},
            body=await request.get_data(), client=request.remote_addr, raw=request)

    def to_response(self, res: StudioResponse) -> Any:
        from quart import Response
        return Response(res.body, status=res.status, headers=res.headers)

    def install(self, app: Any) -> None:
        async def view(tail: str = "") -> Any:
            return await self(tail)

        m = list(self.methods)
        app.add_url_rule(self.prefix + "/", endpoint="studio_root", view_func=view, methods=m)
        app.add_url_rule(self.prefix + "/<path:tail>", endpoint="studio_tail", view_func=view, methods=m)


def install(app: Any, studio: Any, prefix: str = "/studio", **_: Any) -> None:
    QuartAdapter(studio, prefix).install(app)
