// @ts-check
/**
 * Pure "Copy as" formatters for v0.5.0 (UI program D).
 *
 * Given a row and its model description, produce clipboard text in three
 * shapes: JSON, a Tortoise ``create()`` snippet and a CSV line. No DOM, no
 * network — the formatters are plain functions testable with `node --test`.
 * ``write()`` is the only browser-facing helper (clipboard / legacy fallback).
 *
 * Types: CopyAsAPI in _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /** @param {any} row @returns {string} */
  function json(row) {
    return JSON.stringify(row, null, 2);
  }

  /**
   * Render a Python literal for a value.
   * @param {any} v
   * @returns {string}
   */
  function pyLiteral(v) {
    if (v === null || v === undefined) return "None";
    if (v === true) return "True";
    if (v === false) return "False";
    if (typeof v === "number") return String(v);
    if (typeof v === "string") return JSON.stringify(v);
    // objects / arrays: JSON is a valid Python literal for these shapes.
    return JSON.stringify(v);
  }

  /**
   * @param {any} desc model description
   * @param {any} row
   * @returns {string}
   */
  function createSnippet(desc, row) {
    var name = (desc && (desc.name || desc.key)) || "Model";
    if (name.indexOf(".") >= 0) name = name.split(".").pop();
    /** @type {string[]} */
    var parts = [];
    var fields = (desc && desc.fields) || [];
    if (fields.length) {
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        if (f.pk || f.readonly) continue;
        if (!Object.prototype.hasOwnProperty.call(row, f.name)) continue;
        parts.push(f.name + "=" + pyLiteral(row[f.name]));
      }
    } else {
      // No field metadata (e.g. a related row): include every row key.
      for (var key of Object.keys(row)) {
        if (key === "_pk") continue;
        parts.push(key + "=" + pyLiteral(row[key]));
      }
    }
    return "await " + name + ".create(" + parts.join(", ") + ")";
  }

  /**
   * CSV-escape one value (quote when it contains comma/quote/newline).
   * @param {any} v
   * @returns {string}
   */
  function csvCell(v) {
    var s = v === null || v === undefined ? "" : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /**
   * One CSV line for a row over the given columns.
   * @param {any} row
   * @param {string[]} cols
   * @returns {string}
   */
  function csvLine(row, cols) {
    return cols.map(function (/** @type {string} */ c) {
      return csvCell(row[c]);
    }).join(",");
  }

  /**
   * Clipboard write with a legacy fallback. Returns a promise<boolean>.
   * @param {string} text
   * @returns {Promise<boolean>}
   */
  function write(text) {
    try {
      var nav = global.navigator;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
        return nav.clipboard.writeText(text).then(
          function () { return true; }, function () { return false; }
        );
      }
    } catch (e) { /* fall through */ }
    try {
      var ta = global.document && global.document.createElement("textarea");
      if (!ta) return Promise.resolve(false);
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      global.document.body.appendChild(ta);
      ta.select();
      var ok = !!(global.document.execCommand && global.document.execCommand("copy"));
      global.document.body.removeChild(ta);
      return Promise.resolve(ok);
    } catch (e) { return Promise.resolve(false); }
  }

  global.StudioCopyAs = {
    json: json, createSnippet: createSnippet, csvLine: csvLine,
    csvCell: csvCell, pyLiteral: pyLiteral, write: write,
  };
})(typeof window !== "undefined" ? window : globalThis);
