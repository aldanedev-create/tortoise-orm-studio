---
title: Using the UI
description: A tour of the list, drawer, inline edit, staged changes, playground, ER diagram, migrations, audit, palette and shortcuts.
---

# Using the UI

## List view

The list shows rows from the selected model. Search, add filters, sort by clicking a column header, toggle column visibility with **Columns**, and choose page size. **Compact** reduces row height. Selected rows can be deleted together (capped by `max_bulk`). Each row has a **Copy as** menu (JSON, a Tortoise `create()` snippet, or a CSV line).

![List view](../assets/screenshots/list-light.png)

## Detail drawer

Click a row to open a side drawer; the list stays visible. The drawer shows a field-level diff and an unsaved-changes indicator. Leaving a dirty drawer asks for confirmation. It includes a collapsible JSON tree viewer and, for many-to-many relations, add/remove controls. Changes can be saved directly or staged for a batch.

![Edit drawer](../assets/screenshots/drawer-light.png)

## Inline edit and undo

Double-click a table cell to edit it with the same typed widgets used in the drawer. Enter commits; Escape cancels. The last inline edit can be undone with **Undo edit**.

## Staged changes

**Stage change** / **Stage add** / **Stage remove** accumulate operations in the **Pending changes** panel. **Save all** sends them in one atomic `POST /api/v1/batch`; **Undo last** and **Discard all** work locally. Staging marks the tab dirty so the close guard applies.

## Playground

The playground previews the Python call and generated SQL for a filter/sort/search combination and records query timing. Its history stores query shapes only — never row data — and the current query can be opened in the list view.

![Playground](../assets/screenshots/playground-light.png)

## ER diagram, migrations and audit

The ER panel renders a Mermaid `erDiagram` in-app from `/api/schema`; text export is also available. The migrations panel shows applied and pending Aerich migrations (a hint is shown without Aerich). The audit panel lists create/update/delete events with filters for action, model, actor and time.

![ER diagram](../assets/screenshots/er-light.png)
![Audit log](../assets/screenshots/audit-light.png)

## Tabs, split, pins and saved views

Open several models in tabs; tabs can be pinned, closed, and split side by side. Pin models in the sidebar for quick access. **Saved Views** stores filter/sort/search presets in `localStorage` under `studio.savedViews.v1`.

## Theme, locale and URL-hash state

Light/dark/system theme is stored under `studio.theme.v1`; the language choice under `studio.locale.v1` (English and Simplified Chinese ship in the box). Shareable view state lives in the URL hash with whitelisted keys `m`, `v`, `f`, `s`, `p`, `c`, `q`, `cn` — model, view, filters, sort, page, cursor, search and connection.

## Keyboard

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + K` | Command palette |
| `/` | Focus search |
| `j` / `k` | Move selection down / up |
| `Enter` | Open selected row |
| `Esc` | Back / close |
| `g` then `m` | Go to models |
| `?` | Shortcut help |

The UI is axe-clean at WCAG 2.0/2.1 A/AA, with a skip link, labelled controls, focus trapping and reduced-motion support. See [Accessibility](accessibility.md).
