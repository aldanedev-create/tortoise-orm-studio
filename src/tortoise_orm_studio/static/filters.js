// @ts-check
/**
 * Filter predicates for the list-view filter builder.
 *
 * Operator map mirrors core/filters.py — the tests keep them in sync.
 * Types (Field, FieldKind, FilterPredicate) come from _types.d.ts.
 */

(function (/** @type {Window & { StudioFilters?: any }} */ global) {
  "use strict";

  /** @type {Set<string>} */
  const TEXT_KINDS = new Set(["string", "text", "enum"]);
  /** @type {Set<string>} */
  const UNFILTERABLE = new Set(["json", "binary"]);
  /** @type {string[]} */
  const BASE_OPS = ["eq", "ne", "in", "isnull", "gt", "gte", "lt", "lte"];
  /** @type {string[]} */
  const TEXT_OPS = ["contains", "icontains", "startswith", "istartswith", "endswith", "iendswith"];

  /**
   * @param {Field} field
   * @returns {string[]}
   */
  function opsForField(field) {
    if (UNFILTERABLE.has(field.kind)) return ["isnull"];
    if (TEXT_KINDS.has(field.kind)) return BASE_OPS.concat(TEXT_OPS);
    return BASE_OPS.slice();
  }

  /**
   * @param {Field} field
   * @param {string} op
   * @param {unknown} raw
   * @returns {unknown}
   */
  function normalizeValue(field, op, raw) {
    if (op === "isnull") return raw === "true" || raw === true;
    if (op === "in") {
      return String(raw).split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    }
    switch (field.kind) {
      case "int":     return parseInt(String(raw), 10);
      case "float":   return parseFloat(String(raw));
      case "bool":    return raw === "true" || raw === true;
      case "decimal": return String(raw);
      case "fk":
      case "o2o":
        // Coerce to the related model's pk type
        switch (field.pk_kind) {
          case "int":   return parseInt(String(raw), 10);
          case "float": return parseFloat(String(raw));
          default:      return String(raw);
        }
      default:        return raw;
    }
  }

  /**
   * @param {FilterPredicate} f
   * @returns {string}
   */
  function label(f) {
    const v = Array.isArray(f.value) ? f.value.join(", ") : String(f.value);
    return f.field + " " + f.op + " " + v;
  }

  /**
   * @param {Field} field
   * @param {string} op
   * @param {unknown} raw
   * @returns {string|null}
   */
  function validate(field, op, raw) {
    if (op === "isnull") {
      if (raw !== true && raw !== "true" && raw !== false && raw !== "false") {
        return "isnull needs true or false";
      }
      return null;
    }
    if (raw === "" || raw === null || raw === undefined) return "Required";
    if (op === "in") {
      const parts = String(raw).split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      if (parts.length === 0) return "At least one value";
      if (field.kind === "int") {
        for (let i = 0; i < parts.length; i++) {
          if (!/^-?\d+$/.test(parts[i])) return "Non-integer in list";
        }
      }
      if (field.kind === "float" || field.kind === "decimal") {
        for (let i = 0; i < parts.length; i++) {
          if (!/^-?\d+(\.\d+)?$/.test(parts[i])) return "Non-number in list";
        }
      }
      return null;
    }
    if (field.kind === "int" && !/^-?\d+$/.test(String(raw))) return "Must be an integer";
    if ((field.kind === "float" || field.kind === "decimal") && !/^-?\d+(\.\d+)?$/.test(String(raw))) {
      return "Must be a number";
    }
    return null;
  }

  global.StudioFilters = {
    opsForField: opsForField,
    normalizeValue: normalizeValue,
    label: label,
    validate: validate,
    TEXT_KINDS: TEXT_KINDS,
    UNFILTERABLE: UNFILTERABLE,
    BASE_OPS: BASE_OPS,
    TEXT_OPS: TEXT_OPS,
  };
})(window);
