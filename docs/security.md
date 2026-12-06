# Security

Studio is a database administration tool. Its defaults assume it is exposed
only to a trusted developer on localhost; relaxing them is an explicit choice.

## Safe defaults

* **Read-only** by default — every write route returns 403 until
  `read_only=False`.
* **Localhost-only** without authentication — remote requests are refused
  unless `auth` is set or `allow_remote=True`.
* **CSRF header required** on all writes (`POST`, `PATCH`, `DELETE`).
* **Strict Content-Security-Policy** — `script-src 'self'` and
  `style-src 'self'`; no inline scripts or styles are used by the UI.
* **Whitelisted filters** — only known fields and operators reach the ORM.
* **CSV-injection guard** — exported cells are neutralized against formula
  injection.
* **Exact-path static manifest** — every asset is listed explicitly; no path
  arithmetic is performed on user input.
* **Export and batch caps** — `max_export_rows`, `max_bulk` and `max_batch`
  bound expensive operations.

Browser extensions that inject inline scripts (password managers, Grammarly,
form fillers) will produce CSP violation messages naming
`contentscript.js` / `content.js` / a `chrome-extension://` URL. That is the
CSP correctly refusing third-party code, not a Studio bug. Verify in an
incognito window with extensions disabled.

## Authentication and authorization

```python
from tortoise_orm_studio import basic_auth, bearer_token
Studio(auth=basic_auth("admin", "change-me"))
Studio(auth=bearer_token("secret-token"))
```

`auth` is a host hook; you can supply your own. `permissions` controls
model/field visibility and per-model create/read/update/delete rights, and
`scope` applies a per-request row filter. Both hooks are called on every
request, including plugin routes. Set a unique `cursor_secret` in production
so signed pagination cursors cannot be forged.

## Plugin trust

Plugins run inside the host process and are not sandboxed. A plugin route
bypasses `read_only` if it declares a write method, though it still passes the
auth/CSRF/rate-limit guard. Only install plugins you trust. See
[Plugins](plugins.html).

## AI filter hook

Studio ships no model, key or AI dependency. The prompt handed to your
`ai_filter` hook is built from the permission-filtered schema and contains no
row data. The hook's reply is parsed as strict JSON and validated against the
normal filter whitelist, so it cannot introduce an unrecognized query. Do not
place secrets in the prompt your hook sends to a third party.

## Reporting a vulnerability

Please report security issues privately to the maintainers rather than in a
public issue. Include a reproduction and the affected version.
