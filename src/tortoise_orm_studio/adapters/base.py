"""Subclass BaseAdapter to support ANY framework. Implement three small methods."""
from __future__ import annotations

from typing import Any

from ..core.http import StudioRequest, StudioResponse


class BaseAdapter:
    methods = ("GET", "POST", "PATCH", "DELETE")

    def __init__(self, studio: Any, prefix: str = "/studio"):
        self.studio, self.prefix = studio, "/" + prefix.strip("/")

    async def to_request(self, native: Any) -> StudioRequest:   # 1. framework request -> StudioRequest
        raise NotImplementedError

    def to_response(self, res: StudioResponse) -> Any:          # 2. StudioResponse -> framework response
        raise NotImplementedError

    def install(self, app: Any) -> None:                        # 3. register routes on the framework
        raise NotImplementedError

    async def __call__(self, native: Any) -> Any:               # every route handler delegates here
        return self.to_response(await self.studio.handle(await self.to_request(native)))
