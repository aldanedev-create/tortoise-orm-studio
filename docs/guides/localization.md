---
title: Localization
description: English and Simplified Chinese, the runtime switcher and how to add a locale.
---

# Localization

The UI ships with English (`en`) and Simplified Chinese (`zh-CN`). A header switcher changes the language at runtime and remembers it in `localStorage` under `studio.locale.v1`.

## Choosing the initial locale

```python
Studio(locale="zh-CN")
```

`Studio(locale=...)` sets the initial language; `/api/schema` publishes `locale` and `locales`. Matching is case-insensitive and accepts `zh_CN` as an alias; anything unrecognized falls back to `en`. A browser-stored choice takes precedence over the host default.

## How translation works

Locale dictionaries are plain JS files that register with `StudioI18n` before the Alpine component starts — no network request or inline script. Static markup uses `data-i18n` attributes; dynamic strings call `tr(key, vars)`. `t()` falls back to English and then to the key itself, so a missing translation is visible rather than silently wrong. Placeholders like `{name}` are replaced from `vars`, and translations are written with `textContent` / `setAttribute` — HTML from a locale file is never trusted.

## Adding a language

1. Create `static/i18n.<locale>.js` with the same keys as the existing dictionaries.
2. Add the asset to `core/manifest.py` and the static-asset contract test.
3. Add the locale to `LOCALES` in `core/i18n.py`.
4. Add a `<script defer src="static/i18n.<locale>.js">` tag to `static/index.html`.

See [Contributing](../project/contributing.md) for the full checklist.
