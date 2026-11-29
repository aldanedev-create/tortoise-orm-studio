// @ts-check
/**
 * Typed form widgets for tortoise-orm-studio.
 *
 * Loaded as a classic script before app.js. Exposes ``window.StudioWidgets``.
 * No eval, no inline handlers, no HTML assignment — safe under the same
 * strict CSP the rest of the UI runs under.
 *
 * Types (Field, FieldKind, WidgetsAPI) come from _types.d.ts.
 */

(function (/** @type {Window & { StudioWidgets?: WidgetsAPI }} */ global) {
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

  /**
   * @param {HTMLElement|null} errEl
   * @param {string|null} message
   */
  function setError(errEl, message) {
    if (errEl) errEl.textContent = message || "";
  }

  /**
   * @param {Field} field
   * @param {unknown} value
   * @returns {string|null}
   */
  function validate(field, value) {
    if (value === null || value === undefined) {
      return field.null || field.pk ? null : "Required";
    }
    switch (field.kind) {
      case "int":
        return Number.isInteger(value) ? null : "Must be an integer";
      case "float":
        return typeof value === "number" && Number.isFinite(value) ? null : "Must be a number";
      case "decimal":
        return /^-?\d+(\.\d+)?$/.test(String(value)) ? null : "Must be a decimal";
      case "uuid":
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value))
          ? null : "Must be a UUID";
      case "enum":
        return Array.isArray(field.choices) && field.choices.indexOf(String(value)) === -1
          ? "Not a valid choice" : null;
      case "json":
        try { JSON.stringify(value); return null; } catch { return "Invalid JSON"; }
      case "date":
        return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? null : "Must be YYYY-MM-DD";
      case "time":
        return /^\d{2}:\d{2}(:\d{2})?$/.test(String(value)) ? null : "Must be HH:MM[:SS]";
      case "datetime":
        return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(String(value))
          ? null : "Must be YYYY-MM-DDTHH:MM[:SS]";
      case "fk":
      case "o2o":
        return null;  // validity is checked server-side
      default:
        return null;
    }
  }

  /** @param {unknown} v */
  function normalizeDate(v) {
    if (v === null || v === undefined || v === "") return "";
    return String(v).slice(0, 10);
  }

  /** @param {unknown} v */
  function normalizeTime(v) {
    if (v === null || v === undefined || v === "") return "";
    return String(v).slice(0, 8);
  }

  /** @param {unknown} v */
  function normalizeDatetime(v) {
    if (v === null || v === undefined || v === "") return "";
    return String(v).replace(/Z$/, "").replace(/[+-]\d{2}:?\d{2}$/, "").slice(0, 19);
  }

  /** @param {string} v */
  function toIso(v) {
    return v.length === 16 ? v + ":00" : v;
  }

  /**
   * @param {Field} field
   * @param {unknown} value
   * @param {(name: string, value: unknown) => void} onChange
   * @param {HTMLElement|null} errEl
   * @returns {HTMLElement}
   */
  function buildInput(field, value, onChange, errEl) {
    const id = "f_" + field.name;

    /** @param {unknown} next */
    function fire(next) {
      const err = validate(field, next);
      setError(errEl, err);
      if (!err) onChange(field.name, next);
    }

    switch (field.kind) {
      case "bool":
        return create("input", {
          type: "checkbox", id: id,
          checked: !!value, disabled: field.readonly,
          onchange: function (/** @type {Event} */ e) {
            // @ts-ignore
            fire(e.target.checked);
          },
        });

      case "int":
        return create("input", {
          type: "number", id: id, step: "1",
          value: value === null || value === undefined ? "" : String(value),
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            if (s === "") return fire(field.null ? null : 0);
            const n = parseInt(s, 10);
            fire(Number.isNaN(n) ? null : n);
          },
        });

      case "float":
      case "decimal":
        return create("input", {
          type: "number", id: id,
          step: field.kind === "float" ? "any" : "0.01",
          value: value === null || value === undefined ? "" : String(value),
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            if (s === "") return fire(field.null ? null : 0);
            fire(field.kind === "decimal" ? s : parseFloat(s));
          },
        });

      case "string":
      case "uuid": {
        /** @type {Record<string, any>} */
        const props = {
          type: "text", id: id,
          value: value === null || value === undefined ? "" : String(value),
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            fire(s === "" && field.null ? null : s);
          },
        };
        if (field.max_length) props.maxLength = field.max_length;
        return create("input", props);
      }

      case "text":
        return create("textarea", {
          id: id, rows: 4,
          value: value === null || value === undefined ? "" : String(value),
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            fire(s === "" && field.null ? null : s);
          },
        });

      case "enum": {
        /** @type {HTMLElement[]} */
        const opts = [create("option", { value: "" }, [field.null ? "(null)" : ""])];
        const choices = field.choices || [];
        for (let i = 0; i < choices.length; i++) {
          const c = choices[i];
          opts.push(create("option", { value: c, selected: c === value }, [c]));
        }
        return create("select", {
          id: id, disabled: field.readonly,
          onchange: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            fire(s === "" && field.null ? null : s);
          },
        }, opts);
      }

      case "date":
        return create("input", {
          type: "date", id: id,
          value: normalizeDate(value), disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            fire(e.target.value || null);
          },
        });

      case "time":
        return create("input", {
          type: "time", id: id, step: "1",
          value: normalizeTime(value), disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            fire(e.target.value || null);
          },
        });

      case "datetime":
        return create("input", {
          type: "datetime-local", id: id, step: "1",
          value: normalizeDatetime(value), disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            fire(s ? toIso(s) : null);
          },
        });

      case "json":
        return create("textarea", {
          id: id, rows: 6, class: "json-input",
          value: value === null || value === undefined ? "" : JSON.stringify(value, null, 2),
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value;
            if (s.trim() === "") return fire(field.null ? null : {});
            try { fire(JSON.parse(s)); }
            catch { setError(errEl, "Invalid JSON"); }
          },
        });

      case "binary": {
        const raw = /** @type {any} */ (value);
        return create("input", {
          type: "text", id: id, placeholder: "base64",
          value: raw && raw.__binary__ ? String(raw.__binary__) : "",
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            const s = e.target.value.trim();
            fire(s === "" ? null : { __binary__: s });
          },
        });
      }

      case "fk":
      case "o2o": {
        const wrap = create("div", { class: "fk-widget" });
        const dv = field.display_value != null
          ? String(field.display_value)
          : (value === null || value === undefined ? "(none)" : String(value));
        const display = create("input", {
          type: "text", id: id, readonly: true, class: "fk-display",
          value: dv,
        });
        const pick = create("button", {
          type: "button", class: "fk-pick", disabled: field.readonly,
        }, ["Pick"]);
        const clear = create("button", {
          type: "button", class: "fk-clear",
          disabled: field.readonly || value === null || value === undefined,
        }, ["Clear"]);
        pick.addEventListener("click", function () {
          const P = /** @type {any} */ (/** @type {any} */ (window).StudioPicker);
          if (!P) { setError(errEl, "pickers.js not loaded"); return; }
          P.request({
            model: field.related_model || "",
            label: field.name,
            onSelect: function (/** @type {unknown} */ pk) {
              fire(pk);
              display.value = String(pk);
              clear.disabled = false;
            },
            onCancel: function () { /* no-op */ },
          });
        });
        clear.addEventListener("click", function () {
          fire(null);
          display.value = "(none)";
          clear.disabled = true;
        });
        wrap.appendChild(display);
        wrap.appendChild(pick);
        wrap.appendChild(clear);
        return wrap;
      }

      default:
        return create("input", {
          type: "text", id: id,
          value: value === null || value === undefined ? "" : String(value),
          disabled: field.readonly,
          oninput: function (/** @type {Event} */ e) {
            // @ts-ignore
            fire(e.target.value);
          },
        });
    }
  }

  /**
   * @param {Field} field
   * @param {unknown} value
   * @param {(name: string, value: unknown) => void} onChange
   * @returns {HTMLElement}
   */
  function renderField(field, value, onChange) {
    const label = create("label", { htmlFor: "f_" + field.name, class: "widget-label" }, [
      field.name + (field.null ? " (nullable)" : ""),
    ]);
    const err = create("span", { class: "widget-error", id: "f_" + field.name + "_err" });
    const input = buildInput(field, value, onChange, err);
    return create("div", { class: "widget" + (field.readonly ? " readonly" : "") }, [
      label, input, err,
    ]);
  }

  global.StudioWidgets = { renderField: renderField, validate: validate };
})(window);
