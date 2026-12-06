# Configuration

All options are keyword arguments to `Studio(...)`. The defaults are safe:
read-only, no remote access without auth, no model data exposed without
permission hooks.

```python
Studio(
    read_only=True,
    auth=None,
    allow_remote=False,
    allow_models=None,
    deny_models=set(),
    audit=None,
    permissions=None,
    scope=None,
    rate_limiter=None,
    cursor_secret="tortoise-orm-studio",
    ai_filter=None,
    ai_timeout=10.0,
    ai_max_prompt=2000,
    plugins=None,
    locale="en",
    **limits,
)
```

## Access and visibility

| Option | Meaning |
|---|---|
| `read_only` | When `True` (default), every write route returns 403. |
| `auth` | Async/sync hook `fn(request) -> bool`; use `basic_auth(user, pass)` or `bearer_token(token)`. |
| `allow_remote` | Only meaningful with no `auth`; remote clients are refused by default. |
| `allow_models` | Explicit set of visible model keys (e.g. `{"models.User"}`); `None` means all. |
| `deny_models` | Model keys always hidden, even when `allow_models` is unset. |
| `permissions` | Host hook controlling model/field visibility and create/read/update/delete rights. |
| `scope` | Host hook applying a per-request row filter so a user only sees their rows. |
| `rate_limiter` | Host hook applied to every request, including plugin routes. |

The exact hook signatures and call order are documented in the module
docstrings of `core/config.py`, `core/permissions.py` and `core/scope.py`.
Plugin routes pass through the same guard as built-in routes.

## Auditing

`audit=fn` receives an event for each successful create/update/delete (including
each operation of a batch, sharing a `batch_id`). Nothing is audited for a
rolled-back transaction. Events are emitted only after a successful commit.

## Limits

Pass these as keyword arguments; they are reported in
`GET /api/schema` → `limits`.

| Limit | Default | Purpose |
|---|---|---|
| `default_page_size` | 25 | Rows per page when the client does not specify `page_size`. |
| `max_page_size` | 200 | Upper bound on requested page size. |
| `max_bulk` | 500 | Maximum rows in a bulk-delete request. |
| `max_batch` | 500 | Maximum operations in `POST /api/v1/batch`. |
| `max_export_rows` | 10000 | Hard cap for JSON/CSV exports. |

Exports apply filters and row scope before the cap. The list route computes an
exact `total` with a `COUNT` query on each page; on very large tables keep it
bounded with filters or a narrower scope.

## Per-model options

```python
studio.register(
    User,
    list_display=["id", "email", "is_active"],
    search_fields=["email", "name"],
    readonly_fields=["created_at"],
    exclude=["password_hash"],
)
```

`exclude` hides a field everywhere (including schema introspection);
`readonly_fields` keeps it visible but rejects writes.

## AI filter hook (optional)

```python
async def my_filter(prompt: str, task: str) -> str:
    ...  # return strict JSON filters; never include secrets in the prompt
studio = Studio(ai_filter=my_filter, ai_timeout=10.0, ai_max_prompt=2000)
```

Enables `POST /api/v1/ai/filter`. The prompt is built from the
permission-filtered schema and contains **no row data**. The reply must be
strict JSON and is validated against the same filter whitelist as manual
filters; nothing is auto-applied in the UI. Studio ships no model, key or AI
dependency.

## Plugins and locale

`plugins=[MyPlugin()]` installs [Studio plugins](plugins.html). Namespaced
routes appear under `/api/plugins/<name>/...` (with `/api/v1` as an alias),
and declarative UI actions appear in the Plugins panel.

`locale="en"` or `locale="zh-CN"` sets the initial language; see
[Localization](i18n.html). Browser state overrides this default after the user
picks a language in the header.
