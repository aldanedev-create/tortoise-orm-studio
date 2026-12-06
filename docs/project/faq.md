---
title: FAQ
description: Common questions about scope, deployment, exports, state and compatibility.
---

# FAQ

## Is this affiliated with Tortoise ORM or Prisma?

No. It is an unofficial, independent project.

## Can I use it with Django under WSGI?

Not directly — Studio is async-only. Use Django 4.1+ under ASGI with the `urls()` helper, or run Studio as a separate ASGI process and reverse-proxy it. `studio.mount(app, "django", ...)` intentionally raises `NotImplementedError`.

## Does it execute the playground query?

No. The playground previews the Python call and generated SQL only; it never runs against live rows.

## Where is UI state stored?

In the browser: theme (`studio.theme.v1`), locale (`studio.locale.v1`), saved views (`studio.savedViews.v1`) and shareable view state in the URL hash. No row data is stored in the browser.

## Why does the list run a COUNT query?

The list response includes an exact `total` on every page. On very large tables that cost grows with matching rows; use filters or a narrower scope to keep it bounded.

## How big can exports be?

`max_export_rows` (default 10,000) caps JSON and CSV exports. Filters and row scope are applied before the cap.

## Is there a hosted version or telemetry?

No. You run it in your own app. It never phones home, and ships no model, key, AI dependency, external fonts or trackers.

## Can an AI agent set this up for me?

Yes — see [Using with AI agents](../guides/ai-agents.md) for a copy-to-clipboard setup block that follows the safe defaults.
