"""Finds installers by name: built-ins first, then third-party plugins (entry points), then register()."""
from __future__ import annotations

import importlib
from importlib.metadata import entry_points
from typing import Any, Callable, Dict

Installer = Callable[..., None]   # (app, studio, **kwargs) -> None
GROUP = "tortoise_orm_studio.adapters"
_CUSTOM: Dict[str, Installer] = {}
_BUILTIN = {
    "fastapi": "tortoise_orm_studio.adapters.asgi:install_starlette",
    "starlette": "tortoise_orm_studio.adapters.asgi:install_starlette",
    "litestar": "tortoise_orm_studio.adapters.asgi:install_litestar",
    "aiohttp": "tortoise_orm_studio.adapters.aiohttp_adapter:install",
    "sanic": "tortoise_orm_studio.adapters.sanic_adapter:install",
    "quart": "tortoise_orm_studio.adapters.quart_adapter:install",
    "django": "tortoise_orm_studio.adapters.django_adapter:install",
}


def register(name: str, installer: Installer) -> None:
    _CUSTOM[name.lower()] = installer


def get_installer(name: str) -> Installer:
    name = name.lower()
    if name in _CUSTOM:
        return _CUSTOM[name]
    if name in _BUILTIN:
        module, func = _BUILTIN[name].split(":")
        return getattr(importlib.import_module(module), func)
    eps: Any = entry_points()
    group = eps.select(group=GROUP) if hasattr(eps, "select") else eps.get(GROUP, [])
    for ep in group:
        if ep.name.lower() == name:
            return ep.load()
    raise LookupError(f"No tortoise-orm-studio adapter named {name!r}. "
                      f"Write one with BaseAdapter and call registry.register().")
