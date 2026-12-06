// @ts-check
/**
 * Optional AI filter UI helpers (v0.5.0, program G3).
 *
 * The server advertises `features.ai_filter`; when it is false the UI hides
 * the whole panel. Results are rendered as reviewable chips — nothing is
 * applied automatically. CSP-safe: textContent only, no inline handlers.
 *
 * Types: AIFilter, AIAPI in _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /**
   * @param {any} schema
   * @returns {boolean}
   */
  function isEnabled(schema) {
    return !!(schema && schema.features && schema.features.ai_filter);
  }

  /**
   * @param {any} filter
   * @returns {string}
   */
  function label(filter) {
    var f = filter || {};
    return String(f.field || "") + " " + String(f.op || "eq") + " " + JSON.stringify(f.value);
  }

  /**
   * Build chips for review. Each chip has a remove button wired with
   * addEventListener (never an inline handler).
   *
   * @param {any[]} filters
   * @param {(index: number) => void} [onRemove]
   * @returns {DocumentFragment}
   */
  function chips(filters, onRemove) {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < filters.length; i++) {
      var f = filters[i];
      var el = document.createElement("span");
      el.className = "ai-chip";
      var text = document.createElement("span");
      text.className = "ai-chip-label";
      text.textContent = label(f);
      el.appendChild(text);
      if (onRemove) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ai-chip-remove";
        btn.textContent = "×";
        btn.setAttribute("aria-label", "Remove filter chip");
        btn.addEventListener("click", (function (/** @type {number} */ idx) {
          return function () { onRemove(idx); };
        })(i));
        el.appendChild(btn);
      }
      frag.appendChild(el);
    }
    return frag;
  }

  global.StudioAI = { isEnabled: isEnabled, label: label, chips: chips };
})(typeof window !== "undefined" ? window : globalThis);
