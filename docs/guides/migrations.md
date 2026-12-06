---
title: Migrations
description: The Aerich migration panel and its routes.
---

# Migrations

The migrations panel shows applied and pending [Aerich](https://github.com/tortoise/aerich) migrations for the current connection. Aerich is optional; without it the UI shows a hint.

- `GET /api/v1/migrations` returns the full view (`applied`, `pending`, `available`, `connection`).
- `GET /api/v1/migrations/pending` returns `pending`, `available` and `connection` only.

Set `Studio(migrations_dir="...")` if Aerich's migration directory is not auto-detected. Studio reads migration state; it does not create or apply migrations itself.
