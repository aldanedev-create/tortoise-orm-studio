from __future__ import annotations

from typing import Any, Iterable, Optional, Set

from .core.config import AuditHook, AuthHook, ModelConfig, StudioConfig
from .core.handler import StudioHandler
from .core.http import StudioRequest, StudioResponse
from .core.i18n import LOCALES, normalize_locale
from .core.plugins import EMPTY, PluginManager, StudioPlugin
from .core.service import StudioService


class Studio:
    def __init__(self, read_only: bool = True, auth: Optional[AuthHook] = None, allow_remote: bool = False,
                 allow_models: Optional[Set[str]] = None, deny_models: Optional[Set[str]] = None,
                 audit: Optional[AuditHook] = None, permissions: Any = None,
                 scope: Any = None, rate_limiter: Any = None,
                 cursor_secret: str = "tortoise-orm-studio", ai_filter: Any = None,
                 ai_timeout: float = 10.0, ai_max_prompt: int = 2000,
                 plugins: Optional[Iterable[StudioPlugin]] = None,
                 locale: str = "en", **limits: Any):
        self.config = StudioConfig(read_only=read_only, auth=auth, allow_remote=allow_remote,
                                   allow_models=allow_models, deny_models=deny_models or set(),
                                   audit=audit, permissions=permissions,
                                   scope=scope, rate_limiter=rate_limiter,
                                   cursor_secret=cursor_secret, ai_filter=ai_filter,
                                   ai_timeout=ai_timeout, ai_max_prompt=ai_max_prompt,
                                   plugins=tuple(plugins or ()),
                                   locale=normalize_locale(locale), locales=LOCALES, **limits)
        self.plugin_manager = PluginManager(self.config.plugins) if plugins else EMPTY
        self.plugin_manager.configure(self)
        self.service = StudioService(self.config)
        self.handler = StudioHandler(self.service, self.config, self.plugin_manager)

    def register(self, model: type, **options: Any) -> Studio:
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
