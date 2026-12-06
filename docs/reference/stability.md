---
title: Stability policy
description: What is frozen in 1.0.0, what may change in 1.x, and what is internal.
---

# Stability policy

The public surface is **frozen** as of 1.0.0 and pinned by `tests/test_api_freeze.py`:

- package exports (`__all__`);
- the `Studio(...)` keyword arguments and public methods;
- the `StudioRequest`, `StudioResponse` and `StudioError` shapes;
- the `StudioPlugin`, `PluginRoute` and `PluginAction` dataclasses;
- the HTTP route table and error-code vocabulary;
- the top-level `/api/schema` shape, including `limits`.

A change to any of these is a **breaking change** and requires a major version bump.

## What may change in 1.x

New optional keys may be added to JSON responses (additive changes), but existing keys and their types will not be removed or changed within the 1.x line. New routes and new optional `Studio(...)` keyword arguments may be added, but existing ones keep their meaning.

## Prefixes

`/api/v1/` is the stable public prefix. `/api/` is a deprecated alias kept for older clients.

## Internal modules

Modules under `tortoise_orm_studio.core` and `tortoise_orm_studio.adapters` are implementation details. Use the documented public exports instead. For example, `InMemoryRateLimiter` lives in `core/ratelimit.py` and is not part of the public API.
