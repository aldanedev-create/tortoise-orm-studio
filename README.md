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
