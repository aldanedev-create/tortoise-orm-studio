---
title: AI filter hook
description: Optional host-supplied model hook that suggests filters, with strict JSON validation.
---

# AI filter hook

Studio ships **no model, key or AI dependency**. Pass an async `fn(prompt, task) -> str` to enable `POST /api/v1/ai/filter`:

```python
async def my_filter(prompt: str, task: str) -> str:
    return await call_my_provider(prompt)

studio = Studio(ai_filter=my_filter, ai_timeout=10.0, ai_max_prompt=2000)
```

## What the model sees

The prompt is built from the **permission-filtered** schema: visible field names, kinds and enum choices, plus dotted filter paths. **No row data** is included, and hidden fields never appear. `task` defaults to `"filter"`; the user's text is truncated to `ai_max_prompt` characters.

## What Studio accepts

The reply must be a JSON array of objects with only `field`, `op` and `value` (markdown fences are stripped). Each object is validated through the same whitelist as manual filters. Anything malformed returns 400 `bad_ai_output`. Hook errors return 502 `ai_error`; a timeout returns 504 `ai_timeout`.

Nothing is applied automatically — the UI shows suggested filters as reviewable chips for the user to apply. Without a hook the route returns 404 `not_available` and the whole UI panel is hidden.

**Do not put secrets in the prompt your hook sends to a third party.**
