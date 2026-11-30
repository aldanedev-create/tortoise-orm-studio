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

## Browser extensions and the console

The UI runs under a strict Content-Security-Policy (`script-src 'self'`).
If a browser extension (password manager, form filler, accessibility tool,
Grammarly, etc.) tries to inject inline handlers into the page, Chrome
logs a CSP violation naming ``contentscript.js``, ``content.js``,
``inject.js``, or a ``chrome-extension://`` URL. That is the CSP correctly
refusing third-party code � not a bug in tortoise-orm-studio.

To verify, open the page in an incognito window (extensions disabled).
The messages disappear.


## v0.3.0 known limitations
- ER diagram is Mermaid text only; rendered diagram ships in v0.3.1
- Playground previews filters/sort/search but does not execute queries — it's a code+SQL preview only
- Migrations panel requires aerich; without it, shows a hint to install
- Playground filters are raw JSON; the filter-builder UI from the list view doesn't apply here
