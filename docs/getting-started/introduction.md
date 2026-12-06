---
title: Introduction
description: What tortoise-orm-studio is, what it is not, and how it is put together.
---

# Introduction

tortoise-orm-studio is a browser-based viewer and editor for data managed by Tortoise ORM. You mount it inside an existing Python web app; it serves one HTML page and a small set of JSON routes from the same origin.

## What it is

- **A data browser.** List, filter, search, sort and page through rows, follow relations, and export CSV or JSON.
- **A lightweight editor.** Create, update and delete rows, edit cells inline, stage several changes and commit them in one transaction.
- **A developer tool.** Inspect the schema, preview filters as Python code and SQL, view an ER diagram, read Aerich migrations and browse an audit log.
- **Framework-agnostic at the core.** Adapters translate your framework's request into a `StudioRequest` and call `await studio.handle(req)`.

## What it is not

- Not an admin framework, user-management system or replacement for Django admin.
- Not a SQL client — it only works with registered Tortoise models.
- Not affiliated with Tortoise ORM or Prisma.
- Not a hosted service. You run it in your own app and control all access.

## The moving parts

`Studio` is the public facade you configure. It owns a `StudioConfig`, a `StudioService` (all database work) and a `StudioHandler` (routes, auth, CSRF, CSP headers). An adapter connects a web framework to `Studio.handle()`. Every static file is listed in an exact-path manifest; no path arithmetic is done on user input.

See [Core concepts](concepts.md) for the details and [Architecture](../project/architecture.md) for the code layout.
