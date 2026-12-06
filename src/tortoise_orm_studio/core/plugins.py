"""Host-supplied plugins for tortoise-orm-studio (v0.9.0).

A plugin is a passive Python object that contributes three things:

* **routes** under ``/api/plugins/<name>/...`` (the ``/api/v1`` prefix is an
  alias, exactly as for built-in routes);
* **UI actions** that the shell renders as buttons and invokes with a plain GET;
* **metadata** merged into ``/api/schema`` under ``plugins.<name>``.

Design constraints, deliberate and test-pinned:

* plugin routes are dispatched **inside** the normal handler, after the shared
  guard, so auth, localhost rules, CSRF and rate limiting still apply;
* the namespace is validated at registration, so a plugin cannot shadow a
  built-in route, escape its prefix or collide with another plugin;
* everything published in ``/api/schema`` is a JSON-safe dict — handlers are
  never serialised or exposed;
* plugins opt in to writes explicitly: ``read_only`` does not police their
  handlers, but auth/CSRF do. A host that installs a plugin is trusting its code.

For framework adapters there is a separate, older mechanism:
``adapters.registry.register()`` / entry points. This module is for *Studio
features*, not framework mounting.
"""
from __future__ import annotations

import inspect
import re
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Optional, Tuple, Union

from .http import StudioError, StudioResponse, json_response

#: Lowercase, URL-safe, at most 40 characters. ``-`` and ``_`` are allowed so
#: ordinary package names can be used verbatim.
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")

Handler = Callable[..., Union[StudioResponse, Dict[str, Any], List[Any], str, None,
                              Awaitable[Union[StudioResponse, Dict[str, Any], List[Any], str, None]]]]


@dataclass(frozen=True)
class PluginRoute:
    """One route owned by a plugin. ``path`` is relative to the plugin prefix.

    ``path`` may contain named regex groups (e.g. ``/item/(?P<id>[0-9]+)``);
    their string values are passed to the handler as keyword arguments.
    """

    method: str
    path: str
    handler: Handler
    summary: str = ""

    def __post_init__(self) -> None:
        method = self.method.upper()
        if method not in {"GET", "POST", "PATCH", "DELETE"}:
            raise ValueError(f"unsupported plugin route method: {self.method!r}")
        path = self.path
        # A path is a regex *fragment* (named groups are supported), but the
        # fragment must not be able to escape the plugin's namespace. V1.0.0
        # hardening: reject alternation, anchors, backslash escapes and
        # whitespace in addition to the original structural checks. Leaving
        # ``|`` unescaped used to let a path like ``/x|/y`` compile to
        # ``^/api/plugins/name/x|/y$`` and capture the top-level path ``/y``.
        forbidden = set("|^$\\") | {" "}
        if (not path.startswith("/") or ".." in path
                or any(c in forbidden or c.isspace() for c in path)):
            raise ValueError(f"plugin route path must be an absolute, safe suffix: {path!r}")
        # Fail at construction on unbalanced groups rather than at first request.
        try:
            re.compile("(?:" + path + r")\Z")
        except re.error as exc:
            raise ValueError(f"invalid plugin route path {path!r}: {exc}") from exc
        object.__setattr__(self, "method", method)


@dataclass(frozen=True)
class PluginAction:
    """A declarative UI action: a labelled GET button for the plugin panel."""

    id: str
    label: str
    path: str
    description: str = ""

    def __post_init__(self) -> None:
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,39}", self.id):
            raise ValueError(f"invalid plugin action id: {self.id!r}")
        if not self.path.startswith("/") or ".." in self.path:
            raise ValueError(f"plugin action path must be an absolute, safe suffix: {self.path!r}")


class StudioPlugin:
    """Base class for Studio plugins. Every hook is optional.

    Subclasses set ``name`` and may override ``version``, ``configure``,
    ``routes``, ``ui_actions`` and ``schema``. ``configure`` is called once,
    synchronously, while the ``Studio`` object is being constructed.
    """

    name: str = ""
    version: str = "0"

    def configure(self, studio: Any) -> None:
        """Called once with the ``Studio`` facade, before any request."""

    def routes(self) -> Iterable[PluginRoute]:
        return ()

    def ui_actions(self) -> Iterable[PluginAction]:
        return ()

    def schema(self) -> Dict[str, Any]:
        return {}


@dataclass(frozen=True)
class _CompiledRoute:
    method: str
    pattern: re.Pattern[str]
    handler: Handler
    summary: str
    path: str


Match = Tuple[Handler, Dict[str, str]]


class PluginManager:
    """Validates plugins once, then offers match/describe/dispatch operations."""

    def __init__(self, plugins: Iterable[StudioPlugin]):
        self.plugins: List[StudioPlugin] = []
        self._routes: List[_CompiledRoute] = []
        names: set[str] = set()
        for plugin in plugins:
            if not isinstance(plugin, StudioPlugin):
                raise TypeError("Studio(plugins=[...]) accepts StudioPlugin instances only")
            if not NAME_RE.fullmatch(plugin.name):
                raise ValueError(f"invalid plugin name: {plugin.name!r}")
            if plugin.name in names:
                raise ValueError(f"duplicate plugin name: {plugin.name!r}")
            names.add(plugin.name)
            self.plugins.append(plugin)
            for route in plugin.routes():
                if not isinstance(route, PluginRoute):
                    raise TypeError(f"plugin {plugin.name!r} returned a non-PluginRoute from routes()")
                # The fragment is wrapped in a non-capturing group so any
                # regex constructs inside it stay within the plugin prefix.
                # ``\Z`` (not ``$``) forbids a trailing newline bypass.
                pattern = re.compile("^/api/plugins/" + re.escape(plugin.name)
                                     + "(?:" + route.path + r")\Z")
                self._routes.append(_CompiledRoute(
                    method=route.method, pattern=pattern, handler=route.handler,
                    summary=route.summary, path=route.path,
                ))

    def configure(self, studio: Any) -> None:
        for plugin in self.plugins:
            plugin.configure(studio)

    def match(self, method: str, path: str) -> Optional[Match]:
        for route in self._routes:
            if route.method != method:
                continue
            m = route.pattern.match(path)
            if m:
                groups = {k: v for k, v in m.groupdict().items() if v is not None}
                return route.handler, groups
        return None

    def describe(self) -> Dict[str, Any]:
        """JSON-safe description for ``/api/schema`` -> ``plugins``."""
        out: Dict[str, Any] = {}
        for plugin in self.plugins:
            actions = [
                {"id": a.id, "label": a.label, "path": a.path, "description": a.description}
                for a in plugin.ui_actions()
            ]
            routes = [
                {"method": r.method, "path": r.path, "summary": r.summary}
                for r in plugin.routes()
            ]
            out[plugin.name] = {
                "version": plugin.version,
                "routes": routes,
                "actions": actions,
                "metadata": plugin.schema(),
            }
        return out

    @staticmethod
    async def dispatch(handler: Handler, req: Any, groups: Dict[str, str]) -> StudioResponse:
        try:
            result = handler(req, **groups)
            if inspect.isawaitable(result):
                result = await result
        except StudioError:
            raise
        if isinstance(result, StudioResponse):
            return result
        if result is None:
            return StudioResponse(204)
        if isinstance(result, (dict, list)):
            return json_response(result)
        if isinstance(result, str):
            return StudioResponse(200, {"content-type": "text/plain; charset=utf-8"},
                                  result.encode("utf-8"))
        raise TypeError("plugin handler must return a dict, list, str, StudioResponse or None")


#: Shared empty manager — avoids a conditional in the handler hot path.
EMPTY = PluginManager(())
