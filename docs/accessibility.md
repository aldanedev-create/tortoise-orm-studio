# Accessibility

The UI targets WCAG 2.0/2.1 levels A and AA. A live browser test runs
[axe-core](https://github.com/dequelabs/axe-core) across every panel and
dialog on each CI run; the suite must report zero violations.

## What is in place

* **Keyboard access** — a skip link jumps to main content; tabs, sortable
  headers, table rows and dialogs are reachable and operable by keyboard.
  Dialogs and menus trap focus while open and restore it on close.
* **Labels and roles** — every control has an accessible name (translated via
  the i18n runtime); landmark regions, dialog roles, `aria-pressed`,
  `aria-sort` and `aria-expanded` are set where appropriate.
* **Accessible names on SVG** — ER boxes carry a full accessible name matching
  their visible text, and decorative field rows are hidden from assistive
  technology.
* **Contrast** — muted text and accent colors meet AA contrast on both light
  and dark themes (enforced by theme-token tests plus the axe pass).
* **Reduced motion** — animations honour `prefers-reduced-motion`.

## Running the checks locally

```bash
cd tests/js && npm install            # installs axe-core as a dev dependency
cd ../.. && pytest -q tests/e2e/test_ui.py::test_axe_accessibility
```

The test serves `axe.min.js` as a same-origin test asset (the studio CSP
forbids injecting inline scripts) and re-injects it after any navigation. It
checks the list, playground, ER diagram, migrations, audit, the detail drawer,
the command palette and the shortcut help. `tests/test_a11y.py` adds
fast source-level regression checks that do not need a browser.

## Reporting a problem

If you find a barrier, please include the panel or dialog, the assistive
technology used, and the axe rule ID if available. Accessibility fixes are
treated as release-blocking.
