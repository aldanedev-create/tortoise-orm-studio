# tortoise-orm-studio

A browser-based data viewer and editor for Tortoise ORM (think Prisma Studio). Unofficial; not affiliated
with Tortoise ORM or Prisma.

```python
from tortoise_orm_studio import Studio, basic_auth
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")
```

Standalone: `pip install "tortoise-orm-studio[cli]"` then
`tortoise-orm-studio --config settings.TORTOISE_ORM [--write]`.

Safe defaults: read-only, localhost-only, CSRF header on writes, whitelisted filters, CSV-injection guard.

**Documentation:** <https://YOUR-USER.github.io/tortoise-orm-studio/> — or build it locally with
`python scripts/build_docs.py` and open `docs/site/index.html`.

## Plugins, localization and accessibility

Host-supplied plugins add namespaced API routes, `/api/schema` metadata and
declarative buttons in a Plugins panel:

```python
from tortoise_orm_studio import Studio, StudioPlugin, PluginRoute

class MyPlugin(StudioPlugin):
    name = "myplugin"
    def routes(self):
        return [PluginRoute("GET", "/ping", lambda req: {"ok": True})]

studio = Studio(plugins=[MyPlugin()])  # GET /api/plugins/myplugin/ping
```

Plugin routes run through the same auth / CSRF / rate-limit guard as built-in
routes; plugins are trusted host code and are not restricted by `read_only`.
The UI ships with English and Simplified Chinese (`Studio(locale="zh-CN")` or
the header switcher), an axe-clean WCAG A/AA interface with keyboard support,
and responsive layouts for tablet and phone. See the
[docs](docs/site/index.html) for the full contracts.

## Atomic batch writes

`POST /api/v1/batch` applies an ordered list of writes in one database
transaction:

```json
{"operations": [
  {"op": "create", "model": "models.Author", "data": {"name": "Ann"}},
  {"op": "update", "model": "models.Author", "pk": "2", "data": {"name": "Bob"},
   "expected": {"name": "Bob"}}
]}
```

Operations are `create`, `update`, `delete`, `m2m_add` and `m2m_remove`. If any
one fails, the whole batch rolls back and the response names the failing index
and error code. `expected` holds last-seen field values for optimistic
concurrency (a mismatch returns 409 `conflict`). Every check from the
single-row routes still applies, and audit events are written only after a
successful commit, sharing a `batch_id`. **Atomicity depends on the database
and driver supporting transactions** (SQLite, Postgres and MySQL do).

## Large tables

Exports are capped at `max_export_rows` (default 10,000) so a download cannot
stream an unbounded table; the effective cap is reported in
`/api/schema` → `limits.max_export_rows`. Filters and row scope are applied
before the cap. The list route still computes an exact `total` with a `COUNT`
query on every page request — on very large tables that cost grows with the
number of matching rows; use filters or a narrower scope to keep it bounded.

## Editing experience

The detail view opens as a side drawer so the list stays visible; edits show a
field-level diff and an unsaved-changes indicator, and leaving a dirty drawer
asks for confirmation. Double-click a table cell to edit it inline with the
same typed widgets (Enter commits, Escape cancels); the last inline edit can
be undone. Each row has a "Copy as" menu (JSON, a Tortoise `create()` snippet
or a CSV line) and the drawer includes a collapsible, CSP-safe JSON tree.
Staged changes accumulate in a Pending changes panel and are written together
through the batch endpoint above. The playground records query timing and a
local query history (query shape only — never row data) and can open the
current query in the list view. Dialogs and menus carry accessible roles and
labels, trap focus, restore it on close, and honour `prefers-reduced-motion`.

## Optional AI filter hook

Pass `Studio(ai_filter=fn)` with an async `fn(prompt, task) -> str` to enable
`POST /api/v1/ai/filter`. The prompt is built from the permission-filtered
schema and contains **no row data**; the model's reply must be strict JSON
filters, which are then checked against the same whitelist as manual filters.
Nothing is applied automatically — the UI shows the suggested filters as
reviewable chips. Timeout (504), hook errors (502) and malformed output
(`bad_ai_output`) are reported explicitly, and the whole UI panel is hidden
when no hook is configured. Studio ships no model, key or AI dependency.

## Browser extensions and the console

The UI runs under a strict Content-Security-Policy (`script-src 'self'`).
If a browser extension (password manager, form filler, accessibility tool,
Grammarly, etc.) tries to inject inline handlers into the page, Chrome
logs a CSP violation naming ``contentscript.js``, ``content.js``,
``inject.js``, or a ``chrome-extension://`` URL. That is the CSP correctly
refusing third-party code — not a bug in tortoise-orm-studio.

To verify, open the page in an incognito window (extensions disabled).
The messages disappear.


## Known limitations (as of v0.3.1)
- The playground previews filters/sort/search as code and SQL; it does not execute queries against live data.
- The migrations panel needs Aerich installed; without it the UI shows a hint.
- Playground filters are raw JSON; the list view's filter builder does not apply there.
- The ER diagram is rendered in-app from `/api/schema`; Mermaid text export is still available for use elsewhere.
- Light and dark themes are available; theming of the ER diagram follows the selected theme.
- Column reordering and virtual scrolling are planned for v0.3.3; rows are paged today.
