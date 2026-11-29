// @ts-check
/**
 * Renders the result of POST /api/query/preview.
 *
 * Exposes window.StudioPlayground.render(result).
 * Pure DOM construction — no state, no fetch. app.js orchestrates.
 *
 * Types: PreviewResult, PlaygroundAPI from _types.d.ts.
 */

(function (/** @type {Window & { StudioPlayground?: PlaygroundAPI }} */ global) {
  "use strict";

  /**
   * @template {keyof HTMLElementTagNameMap} K
   * @param {K} tag
   * @param {Record<string, any>} props
   * @param {Array<Node|string>} [children]
   * @returns {HTMLElementTagNameMap[K]}
   */
  function create(tag, props, children) {
    /** @type {any} */
    const el = document.createElement(tag);
    for (const k of Object.keys(props || {})) {
      const v = props[k];
      if (v === undefined) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, String(v));
    }
    for (const c of children || []) {
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  /** @param {string} text */
  function copyToClipboard(text) {
    if (!navigator.clipboard) return Promise.reject(new Error("clipboard unavailable"));
    return navigator.clipboard.writeText(text);
  }

  /** @param {string} msg @param {"success"|"error"} kind */
  function toast(msg, kind) {
    const T = /** @type {any} */ (/** @type {any} */ (global).StudioToasts);
    if (T) T.show(msg, kind);
  }

  /**
   * @param {PreviewResult | null} result
   * @returns {HTMLElement}
   */
  function render(result) {
    const root = create("div", { class: "playground-result" });
    if (!result) {
      root.appendChild(create("p", { class: "mut" }, ["Run a preview to see results."]));
      return root;
    }

    // Python code section
    const codeSection = create("section", { class: "playground-section" });
    const codeHeader = create("div", { class: "playground-section-header" });
    codeHeader.appendChild(create("h4", {}, ["Python"]));
    const codeCopy = create("button", {
      type: "button", class: "playground-copy",
    }, ["Copy"]);
    codeCopy.addEventListener("click", function () {
      copyToClipboard(result.code || "").then(
        function () { toast("Copied Python", "success"); },
        function () { toast("Copy failed", "error"); }
      );
    });
    codeHeader.appendChild(codeCopy);
    codeSection.appendChild(codeHeader);
    codeSection.appendChild(create("pre", { class: "playground-code" }, [result.code || ""]));
    root.appendChild(codeSection);

    // SQL section
    const sqlSection = create("section", { class: "playground-section" });
    const sqlHeader = create("div", { class: "playground-section-header" });
    sqlHeader.appendChild(create("h4", {}, ["SQL"]));
    if (result.sql) {
      const sqlCopy = create("button", {
        type: "button", class: "playground-copy",
      }, ["Copy"]);
      sqlCopy.addEventListener("click", function () {
        copyToClipboard(result.sql || "").then(
          function () { toast("Copied SQL", "success"); },
          function () { toast("Copy failed", "error"); }
        );
      });
      sqlHeader.appendChild(sqlCopy);
    }
    sqlSection.appendChild(sqlHeader);
    sqlSection.appendChild(create("pre", { class: "playground-sql" }, [
      result.sql || "(SQL preview not available for this dialect)",
    ]));
    root.appendChild(sqlSection);

    return root;
  }

  global.StudioPlayground = { render: render };
})(window);
