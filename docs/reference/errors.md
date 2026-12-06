---
title: Error codes
description: The complete frozen error-code vocabulary with HTTP statuses and meanings.
---

# Error codes

Errors are JSON: `{"error": {"code": "...", "message": "..."}}`. Batch errors also carry an operation index. This vocabulary is frozen in 1.0.0 — see [Stability policy](stability.md).

| Status | Code | Meaning |
|---|---|---|
| 400 | `bad_request` | Malformed JSON or request body. |
| 400 | `bad_ai_output` | AI hook returned invalid JSON filters. |
| 400 | `bad_filter` | Unknown field/operator or invalid filter shape. |
| 400 | `bad_sort` | Unknown or unfilterable sort field. |
| 400 | `bad_connection` | Unknown connection name. |
| 400 | `bad_cursor` | Invalid or tampered pagination cursor. |
| 400 | `unknown_field` | Unknown field in write data. |
| 400 | `readonly_field` | Field is read-only. |
| 400 | `too_many` | Over `max_bulk`, `max_batch` or `max_export_rows`. |
| 400 | `not_m2m` | Relation is not many-to-many. |
| 401 | `unauthorized` | Authentication required. |
| 403 | `csrf` | Missing or invalid `x-requested-with` header, or cross-origin write. |
| 403 | `forbidden` | Localhost-only rule or model/field write denied. |
| 403 | `read_only` | Studio is in read-only mode. |
| 403 | `field_forbidden` | Field write denied by permissions. |
| 404 | `not_found` | Row or route not found. |
| 404 | `unknown_model` | Unknown or hidden model. |
| 404 | `unknown_relation` | Unknown relation. |
| 404 | `not_available` | Optional feature not configured (for example no AI hook). |
| 409 | `conflict` | Optimistic-concurrency `expected` mismatch. |
| 409 | `integrity_error` | Database integrity constraint violated. |
| 429 | `rate_limited` | Rate limiter budget exceeded. |
| 500 | `internal` | Unexpected internal error (details logged, not returned). |
| 502 | `ai_error` | AI filter hook raised an exception. |
| 504 | `ai_timeout` | AI filter hook timed out. |

## Batch errors

A failing batch operation is reported with the failing index in the error object and the message prefixed with `Operation {i}:`; the whole batch is rolled back.
