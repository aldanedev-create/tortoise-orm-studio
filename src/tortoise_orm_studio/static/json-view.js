// @ts-check
/**
 * Collapsible JSON viewer/editor for v0.5.0 (UI program D).
 *
 * Builds a tree from an already-parsed value. Syntax colours are CSS classes
 * only (no inline styles). Every node exposes copy-path / copy-value buttons
 * wired with addEventListener; text is inserted via textContent so a hostile
 * value can never become markup. Pure DOM construction — no state, no fetch.
 *
 * Types: JsonViewAPI in _types.d.ts.
 */
(function (/** @type {any} */ global) {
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

  /** @param {any} v */
  function kindOf(v) {
    if (v === null) return "null";
    if (Array.isArray(v)) return "array";
    if (typeof v === "object") return "object";
    if (typeof v === "boolean") return "bool";
    if (typeof v === "number") return "number";
    return "string";
  }

  /**
   * @param {string} text
   * @param {(ok: boolean) => void} done
   */
  function copy(text, done) {
    const C = /** @type {any} */ (/** @type {any} */ (global).StudioCopyAs);
    if (!C || typeof C.write !== "function") { done(false); return; }
    C.write(text).then(done, /** @type {() => void} */ (function () { done(false); }));
  }

  /** @param {string} msg @param {"success"|"error"} level */
  function toast(msg, level) {
    const T = /** @type {any} */ (/** @type {any} */ (global).StudioToasts);
    if (T && typeof T.show === "function") T.show(msg, level);
  }

  /**
   * Parse text into a value; returns { ok, value?, error? }.
   * @param {string} text
   * @returns {{ok: boolean, value?: any, error?: string}}
   */
  function validate(text) {
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /**
   * @param {string} path
   * @param {string} label
   * @param {any} value
   * @returns {HTMLElement}
   */
  function leaf(path, label, value) {
    const kind = kindOf(value);
    const shown = value === null ? "null" : typeof value === "string"
      ? JSON.stringify(value) : String(value);
    const row = create("div", { class: "jv-row jv-" + kind });
    row.appendChild(create("span", { class: "jv-key", textContent: label }));
    row.appendChild(create("span", { class: "jv-sep", textContent: ":" }));
    const val = create("span", { class: "jv-value jv-val-" + kind, textContent: shown });
    row.appendChild(val);
    row.appendChild(create("button", {
      type: "button", class: "jv-copy", "aria-label": "Copy path " + path,
      onclick: function () {
        copy(path, function (ok) { toast(ok ? "Copied path" : "Copy failed", ok ? "success" : "error"); });
      },
    }, ["path"]));
    row.appendChild(create("button", {
      type: "button", class: "jv-copy", "aria-label": "Copy value " + path,
      onclick: function () {
        const raw = typeof value === "string" ? value : JSON.stringify(value);
        copy(raw, function (ok) { toast(ok ? "Copied value" : "Copy failed", ok ? "success" : "error"); });
      },
    }, ["value"]));
    return row;
  }

  /**
   * @param {string} label
   * @param {any} value
   * @param {(base: string, key: string) => string} join
   * @param {string} path
   * @param {number} depth
   * @returns {HTMLElement}
   */
  function node(label, value, join, path, depth) {
    const kind = kindOf(value);
    if (kind !== "object" && kind !== "array") return leaf(path, label, value);
    const keys = Object.keys(value);
    const details = create("details", { class: "jv-node jv-" + kind, open: depth < 1 });
    const summary = create("summary", { class: "jv-summary" });
    summary.appendChild(create("span", { class: "jv-key", textContent: label }));
    summary.appendChild(create("span", {
      class: "jv-count", textContent: " " + (kind === "array" ? "[" + keys.length + "]" : "{" + keys.length + "}"),
    }));
    summary.appendChild(create("button", {
      type: "button", class: "jv-copy", "aria-label": "Copy path " + path,
      onclick: function (/** @type {Event} */ e) {
        e.preventDefault();
        copy(path, function (ok) { toast(ok ? "Copied path" : "Copy failed", ok ? "success" : "error"); });
      },
    }, ["path"]));
    details.appendChild(summary);
    const body = create("div", { class: "jv-children" });
    details.appendChild(body);
    for (const k of keys) {
      const childPath = join(path, kind === "array" ? "[" + k + "]" : k);
      body.appendChild(node(k, value[k], join, childPath, depth + 1));
    }
    return details;
  }

  /**
   * @param {any} value
   * @param {{ rootLabel?: string }} [options]
   * @returns {HTMLElement}
   */
  function render(value, options) {
    const opts = options || {};
    const root = create("div", { class: "json-view" });
    const dot = function (/** @type {string} */ base, /** @type {string} */ key) {
      if (key.charAt(0) === "[") return base + key;
      return base ? base + "." + key : key;
    };
    root.appendChild(node(opts.rootLabel || "root", value, dot, opts.rootLabel || "root", 0));
    return root;
  }

  global.StudioJsonView = { render: render, validate: validate, kindOf: kindOf };
})((typeof window !== "undefined" ? window : globalThis));
