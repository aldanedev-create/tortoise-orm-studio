from __future__ import annotations

from typing import Any, Optional, Set

from .core.config import AuditHook, AuthHook, ModelConfig, StudioConfig
from .core.handler import StudioHandler
from .core.http import StudioRequest, StudioResponse
from .core.service import StudioService


class Studio:
    def __init__(self, read_only: bool = True, auth: Optional[AuthHook] = None, allow_remote: bool = False,
                 allow_models: Optional[Set[str]] = None, deny_models: Optional[Set[str]] = None,
                 audit: Optional[AuditHook] = None, **limits: Any):
        self.config = StudioConfig(read_only=read_only, auth=auth, allow_remote=allow_remote,
                                   allow_models=allow_models, deny_models=deny_models or set(),
                                   audit=audit, **limits)
        self.service = StudioService(self.config)
        self.handler = StudioHandler(self.service, self.config)

    def register(self, model: type, **options: Any) -> "Studio":
        """Per-model tweaks: list_display, search_fields, readonly_fields, exclude."""
        self.config.model_cfg[model] = ModelConfig(**options)
        return self

    async def handle(self, req: StudioRequest) -> StudioResponse:
        """The single entry point every adapter calls."""
        return await self.handler.handle(req)

    def asgi(self, tortoise_config: Optional[dict] = None):
        from .adapters.asgi import StudioASGI
        return StudioASGI(self, tortoise_config)

    def mount(self, app: Any, framework: str, **kwargs: Any) -> None:
        """studio.mount(app, "aiohttp", prefix="/studio") - looks up a built-in or plugin adapter."""
        from .adapters.registry import get_installer
        get_installer(framework)(app, self, **kwargs)
