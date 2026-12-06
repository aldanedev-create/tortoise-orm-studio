# tortoise-orm-studio docs

A browser-based viewer and editor for Tortoise ORM. It is unofficial and is
not affiliated with Tortoise ORM or Prisma.

The UI is a single CSP-safe HTML page served by your own application. It never
phones home, ships no AI model or key, and stores only UI preferences in the
browser. Database work happens through a framework-agnostic handler shared by
every adapter.

## What is in 0.9.0

| Area | What you get |
|---|---|
| Plugins | Host-supplied Python objects with namespaced API routes, metadata and declarative UI actions |
| Localization | English and Simplified Chinese built in, a runtime switcher and a host default locale |
| Accessibility | Skip link, labelled controls, focus trapping, reduced motion and a live axe WCAG A/AA pass |
| Responsive | Tablet and phone layouts with a scrollable grid and full-width detail drawer |
| Documentation | This static site, generated from Markdown with `python scripts/build_docs.py` |

The 0.5.0 editing workflow (detail drawer, inline edit with undo, staged
batch saves, Copy-as menu, JSON tree and the optional AI filter hook) remains
available; see the [configuration](configuration.html) and [HTTP API](api.html)
pages for the exact contracts.

## Design rules

> Safe defaults: read-only, localhost-only, CSRF header on writes, whitelisted
> filters, CSV-injection guard, strict `script-src 'self'` and `style-src 'self'`.

Every static file is listed in an exact-path manifest; there is no path
arithmetic on user input, and plugin routes are dispatched only after the
shared auth / CSRF / rate-limit guard has run.
