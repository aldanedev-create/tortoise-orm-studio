from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set, Tuple, Union

from .i18n import DEFAULT_LOCALE, LOCALES
from .plugins import StudioPlugin

AuthHook = Callable[[Any], Union[bool, Awaitable[bool]]]   # (StudioRequest) -> bool
AuditHook = Callable[[Dict[str, Any]], Awaitable[None]]


@dataclass
class ModelConfig:
    list_display: Optional[List[str]] = None
    search_fields: Optional[List[str]] = None
    readonly_fields: List[str] = field(default_factory=list)
    exclude: List[str] = field(default_factory=list)   # hidden everywhere (e.g. password_hash)


@dataclass
class StudioConfig:
    read_only: bool = True
    auth: Optional[AuthHook] = None
    allow_remote: bool = False                 # only meaningful when auth is None
    allow_models: Optional[Set[str]] = None    # e.g. {"models.User"}; None = all
    deny_models: Set[str] = field(default_factory=set)
    default_page_size: int = 25
    max_page_size: int = 200
    max_export_rows: int = 10000
    max_bulk: int = 500
    max_batch: int = 500                           # v0.5.0 - max ops in POST /api/v1/batch
    audit: Optional[AuditHook] = None
    migrations_dir: Optional[str] = None  # Aerich migrations directory; auto-detected if None
    model_cfg: Dict[type, ModelConfig] = field(default_factory=dict)
    # v0.4.0 — host-supplied policy hooks. Kept as Any to avoid import cycles.
    permissions: Any = None
    scope: Any = None
    rate_limiter: Any = None
    cursor_secret: str = "tortoise-orm-studio"   # override in production
    # v0.5.0 - optional host-supplied AI filter hook. Studio ships no model,
    # key or AI dependency; the callable returns the model's raw text.
    ai_filter: Any = None
    ai_timeout: float = 10.0
    ai_max_prompt: int = 2000
    # v0.9.0 — host-supplied plugins, validated once by PluginManager.
    plugins: Tuple[StudioPlugin, ...] = ()
    # v0.9.0 — initial UI locale; the browser stores an explicit user choice.
    locale: str = DEFAULT_LOCALE
    locales: Tuple[str, ...] = LOCALES

    def cfg_for(self, model: type) -> ModelConfig:
        return self.model_cfg.get(model, ModelConfig())

    def is_allowed(self, key: str) -> bool:
        if key in self.deny_models:
            return False
        return self.allow_models is None or key in self.allow_models
