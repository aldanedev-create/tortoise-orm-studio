// @ts-check
/**
 * Renders the Mermaid ER diagram text from GET /api/er.
 *
 * Exposes window.StudioEr.render(mermaidText).
 * v0.3.0: text + copy + download only. Rendered diagram is v0.3.1.
 *
 * Types: ErAPI from _types.d.ts.
 */

(function (/** @type {Window & { StudioEr?: ErAPI }} */ global) {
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

  /** @param {string} filename @param {string} text */
  function downloadFile(filename, text) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 100);
  }

  /**
   * @param {string | null} mermaid
   * @returns {HTMLElement}
   */
  function render(mermaid) {
    const root = create("div", { class: "er-panel" });

    if (!mermaid) {
      root.appendChild(create("p", { class: "mut" }, ["No schema available."]));
      return root;
    }

    const actions = create("div", { class: "er-actions" });
    const copy = create("button", { type: "button" }, ["Copy Mermaid"]);
    copy.addEventListener("click", function () {
      copyToClipboard(mermaid).then(
        function () { toast("Copied", "success"); },
        function () { toast("Copy failed", "error"); }
      );
    });
    actions.appendChild(copy);

    const download = create("button", { type: "button" }, ["Download .mmd"]);
    download.addEventListener("click", function () {
      downloadFile("schema.mmd", mermaid);
      toast("Downloaded schema.mmd", "success");
    });
    actions.appendChild(download);

    root.appendChild(actions);
    root.appendChild(create("p", { class: "mut er-hint" }, [
      "Paste into mermaid.live or a Markdown renderer. Rendered diagram coming in v0.3.1.",
    ]));
    root.appendChild(create("pre", { class: "er-text" }, [mermaid]));
    return root;
  }

  global.StudioEr = { render: render };
})(window);
