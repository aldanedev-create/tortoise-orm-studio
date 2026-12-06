"""Public plugin API. The implementation lives in ``core.plugins`` so the
handler can import it without pulling in the package facade.
"""
from __future__ import annotations

from .core.plugins import NAME_RE, PluginAction, PluginManager, PluginRoute, StudioPlugin

__all__ = ["StudioPlugin", "PluginRoute", "PluginAction", "PluginManager", "NAME_RE"]
