"""v1.0.0 final security review — regressions for boundary conditions.

Most security behavior is covered elsewhere (auth, CSRF, CSP, permissions,
scope, cursors, CSV injection). This file pins the gaps found in the final
audit:

* plugin route paths may not escape ``/api/plugins/<name>/`` via regex
  alternation (a ``|`` in the path was treated as a regex operator, so a
  plugin could capture an arbitrary top-level path such as ``/y``);
* plugin route paths may not use anchors, escapes or whitespace that would
  make the compiled pattern leave the namespace;
* the shared guard treats absolute-form and scheme-relative request targets
  as untrusted, so a proxy cannot smuggle a request past localhost-only/CSPF.
"""
from __future__ import annotations

import pytest

from tortoise_orm_studio import Studio
from tortoise_orm_studio.core.plugins import PluginManager, PluginRoute, StudioPlugin


def _bypass_route(path: str) -> PluginRoute:
    """Build a route whose validation was bypassed (defense-in-depth probe)."""
    route = PluginRoute("GET", "/safe", lambda req: {"escaped": True})
    object.__setattr__(route, "path", path)
    return route


class EscapingPlugin(StudioPlugin):
    name = "safeplug"

    def routes(self):
        # Simulates a crafted route reaching the manager despite validation.
        # If ``|`` were left as a regex operator, the pattern would become
        # ``^/api/plugins/safeplug/x|/y$`` and match the top-level path ``/y``.
        return [_bypass_route("/x|/y")]


def test_alternation_cannot_escape_plugin_namespace():
    manager = PluginManager([EscapingPlugin()])
    assert manager.match("GET", "/api/plugins/safeplug/x") is not None
    assert manager.match("GET", "/api/plugins/safeplug/y") is not None
    for escaped in ("/y", "/api/plugins/other/y", "/api/anything", "/"):
        assert manager.match("GET", escaped) is None, f"escaped the namespace with {escaped}"


@pytest.mark.parametrize("path", [
    "/x|^/y",          # re-anchor outside the prefix
    "/x$|^/y",         # trailing anchor then escape
    "/x\\y",           # backslash escape
    "/x y",            # whitespace (already rejected)
    "/../secret",      # traversal (already rejected)
    "^/y",             # leading anchor
])
def test_dangerous_plugin_path_characters_are_rejected(path):
    with pytest.raises(ValueError, match="path"):
        PluginRoute("GET", path, lambda req: None)


def test_named_groups_still_work_after_hardening():
    manager = PluginManager([_GroupPlugin()])
    found = manager.match("GET", "/api/plugins/grouped/item/42")
    assert found is not None
    handler, groups = found
    assert groups == {"item_id": "42"}
    assert manager.match("GET", "/api/plugins/grouped/item/abc") is None


class _GroupPlugin(StudioPlugin):
    name = "grouped"

    def routes(self):
        return [PluginRoute("GET", r"/item/(?P<item_id>[0-9]+)", lambda req: None)]


def test_builtin_routes_win_over_plugin_routes():
    """A plugin cannot shadow a built-in route even with a crafted path."""
    studio = Studio(plugins=[EscapingPlugin()])
    # The built-in health route is matched by the handler before plugins.
    import asyncio

    from tortoise_orm_studio.core.http import StudioRequest
    resp = asyncio.run(studio.handle(StudioRequest("GET", "/api/health", client="127.0.0.1")))
    assert resp.status == 200
    assert b'"ok": true' in resp.body


def test_no_regex_metacharacter_outside_character_class():
    """Defense in depth: the compiled pattern must stay inside the prefix."""
    manager = PluginManager([EscapingPlugin()])
    compiled = manager._routes[0].pattern
    # Every alternative is inside a non-capturing group after the literal prefix.
    assert compiled.pattern.startswith(r"^/api/plugins/safeplug(?:")
    assert compiled.pattern.endswith(r")\Z")


def test_guard_rejects_absolute_form_target_at_the_shared_boundary():
    """A smuggled absolute-form target is refused before routing (see also the
    parametrised regression cases in test_bugfix_regressions.py)."""
    import asyncio

    from tortoise_orm_studio.core.http import StudioRequest

    studio = Studio(read_only=True)
    for target in ("//evil.example/api/health", "http://evil.example/api/health"):
        resp = asyncio.run(studio.handle(StudioRequest("GET", target, client="127.0.0.1")))
        assert resp.status == 403, target
        assert b'"code": "forbidden"' in resp.body
