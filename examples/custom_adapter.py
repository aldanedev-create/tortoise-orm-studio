"""A complete custom adapter: aiohttp re-implemented from scratch with BaseAdapter, then registered by name."""
from aiohttp import web
from tortoise_orm_studio import StudioRequest, StudioResponse
from tortoise_orm_studio.adapters import registry
from tortoise_orm_studio.adapters.base import BaseAdapter


class MyAiohttpAdapter(BaseAdapter):
    async def to_request(self, request: web.Request) -> StudioRequest:
        return StudioRequest(
            method=request.method, path="/" + request.match_info.get("tail", ""),
            query={k: request.query.getall(k) for k in set(request.query.keys())},
            headers={k.lower(): v for k, v in request.headers.items()},
            body=await request.read(), client=request.remote, raw=request)

    def to_response(self, res: StudioResponse) -> web.Response:
        return web.Response(status=res.status, headers=res.headers, body=res.body)

    def install(self, app: web.Application) -> None:
        app.router.add_route("*", self.prefix + "/{tail:.*}", self.__call__)


def install(app, studio, prefix="/studio", **_):
    MyAiohttpAdapter(studio, prefix).install(app)


registry.register("my-aiohttp", install)   # now: studio.mount(app, "my-aiohttp", prefix="/studio")
