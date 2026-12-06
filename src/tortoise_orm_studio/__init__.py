from .auth import basic_auth, bearer_token
from .core.http import StudioError, StudioRequest, StudioResponse
from .core.plugins import PluginAction, PluginRoute, StudioPlugin
from .studio import Studio

__all__ = [
    "Studio", "StudioRequest", "StudioResponse", "StudioError",
    "StudioPlugin", "PluginRoute", "PluginAction",
    "basic_auth", "bearer_token",
]
__version__ = "1.0.0"
