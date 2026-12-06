---
title: Filtering and search
description: Whitelisted filter operators, field kinds, dotted relation paths and search behavior.
---

# Filtering and search

Filters are a JSON list of `{field, op, value}` objects passed to the list, export and preview routes. Only known fields and operators reach the ORM; anything else returns 400 `bad_filter` or `bad_sort`.

## Operators

| Op | Applies to |
|---|---|
| `eq`, `ne`, `in`, `isnull` | All filterable fields |
| `gt`, `gte`, `lt`, `lte` | Comparable fields |
| `contains`, `icontains`, `startswith`, `istartswith`, `endswith`, `iendswith` | `string`, `text` and `enum` fields only |

`json` and `binary` fields can only use `isnull`. The `in` operator needs a list value. Text operators on a non-text field are rejected.

## Dotted relation paths

One-level FK/O2O paths are supported, for example `author.name`. Paths are resolved from the schema's `filter_paths`; an unknown path is rejected. Hidden fields never appear in `filter_paths`, so they cannot be filtered through a relation either.

## Search

`search` applies case-insensitive `icontains` across the model's configured `search_fields`, ORed together. Fields hidden by `exclude` or permissions are removed from that list. Search and filters are ANDed.

## Sort

`sort` is a comma-separated list of field names; prefix a name with `-` for descending. Unknown or unfilterable fields are rejected. The effective order is used for keyset cursors.

## Example

```bash
curl -G -u admin:change-me \
  --data-urlencode 'filter=[{"field":"active","op":"eq","value":true},{"field":"age","op":"gte","value":18}]' \
  --data-urlencode 'sort=-created_at' --data-urlencode 'search=ann' \
  http://127.0.0.1:8000/studio/api/v1/models/models.Author
```

The optional AI filter hook suggests filters as reviewable chips; nothing is applied automatically. See [AI filter hook](ai-filter.md).
