---
title: Accessibility
description: WCAG A/AA target, keyboard support, live axe checks and how to run them.
---

# Accessibility

The Studio UI targets WCAG 2.0/2.1 levels A and AA. A live browser test runs axe-core across every panel and dialog on each CI run with zero violations.

## What is in place

- Skip link to main content; keyboard-operable tabs, sortable headers and rows.
- Translated accessible names on every control; landmarks, dialog roles, `aria-pressed`, `aria-sort` and `aria-expanded`.
- Full accessible names on ER boxes; decorative field rows hidden from assistive tech.
- Focus trapping in dialogs and menus, restored on close.
- AA-contrast tokens in light and dark themes; `prefers-reduced-motion` support.

## Run the checks

```bash
cd tests/js && npm install       # installs axe-core
cd ../.. && pytest -q tests/e2e/test_ui.py::test_axe_accessibility
```

The test serves `axe.min.js` as a same-origin test asset because the app's CSP forbids inline scripts, and re-injects it after navigation. It checks the list, playground, ER diagram, migrations, audit, detail drawer, command palette and shortcut help. `tests/test_a11y.py` adds browser-free regression checks.

## Reporting a problem

Include the panel or dialog, the assistive technology, and the axe rule ID if available. Accessibility fixes are treated as release-blocking.
