from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set, Union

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
    audit: Optional[AuditHook] = None
    migrations_dir: Optional[str] = None  # Aerich migrations directory; auto-detected if None
    model_cfg: Dict[type, ModelConfig] = field(default_factory=dict)

    def cfg_for(self, model: type) -> ModelConfig:
        return self.model_cfg.get(model, ModelConfig())

    def is_allowed(self, key: str) -> bool:
        if key in self.deny_models:
            return False
        return self.allow_models is None or key in self.allow_models
