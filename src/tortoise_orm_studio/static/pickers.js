// @ts-check
/**
 * FK/O2O/M2M picker modal. No Alpine dependency.
 *
 * Widgets call ``StudioPicker.request({model, onSelect})`` — the picker
 * fetches rows from the API, renders a searchable table, and calls back
 * with the selected pk. Close with ×, Escape, or a row click.
 *
 * Types (PickerConfig, PickerAPI) come from _types.d.ts.
 */

(function (/** @type {Window & { StudioPicker?: PickerAPI }} */ global) {
  "use strict";

  const base = (global.location && global.location.pathname || "/").replace(/\/?$/, "/");

  /** @param {string} path @returns {Promise<any>} */
  async function api(path) {
    const res = await fetch(base + "api/" + path, {
      headers: { "x-requested-with": "studio" },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || res.statusText);
    return data;
  }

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

  /** @param {unknown} v @returns {string} */
  function cellText(v) {
    return v === null ? "NULL"
      : typeof v === "object" ? JSON.stringify(v)
      : String(v);
  }

  /** @param {PickerConfig} cfg */
  function request(cfg) {
    const isMulti = !!cfg.multiSelect;
    /** @type {Set<string>} */
    const selected = new Set((cfg.preselect || []).map(String));
    let confirmed = false;

    const overlay = create("div", { class: "picker-overlay" });
    const modal = create("div", { class: "picker-modal", role: "dialog",
      "aria-modal": "true", "aria-label": "Choose " + (cfg.label || cfg.model) });
    const A = /** @type {A11yAPI|undefined} */ (/** @type {any} */ (global).StudioA11y);
    /** @type {HTMLElement|null} */
    const returnFocus = A ? A.saveFocus() : (/** @type {any} */ (document).activeElement || null);

    /** Close modal. Calls onCancel if not confirmed. */
    function close() {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      if (A && returnFocus) A.restoreFocus(returnFocus);
      if (!confirmed && cfg.onCancel) cfg.onCancel();
    }

    /** @param {KeyboardEvent} e */
    function onKey(e) {
      if (e.key === "Escape") { close(); return; }
      if (e.key === "Tab" && A && A.trapFocus(modal, e)) e.preventDefault();
    }
    document.addEventListener("keydown", onKey);

    const header = create("div", { class: "picker-header" }, [
      create("h3", {}, [`Pick ${cfg.label || cfg.model}`]),
      create("button", { type: "button", class: "picker-close", "aria-label": "Close picker", onclick: close }, ["×"]),
    ]);
    const search = create("input", {
      type: "search", placeholder: "search (Enter)", class: "picker-search",
    });
    const tableWrap = create("div", { class: "picker-table-wrap" });
    const table = create("table", { class: "picker-table" });
    tableWrap.appendChild(table);
    const footer = create("div", { class: "picker-footer" });

    modal.appendChild(header);
    modal.appendChild(search);
    modal.appendChild(tableWrap);
    modal.appendChild(footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    let page = 1;
    const limit = 20;
    let total = 0;
    let searchTerm = "";

    async function load() {
      table.innerHTML = "";
      try {
        const qs = new URLSearchParams({
          page: String(page), limit: String(limit),
        });
        if (searchTerm) qs.set("search", searchTerm);
        const d = await api("models/" + cfg.model + "?" + qs.toString());
        total = d.total;
        const rows = d.items;

        if (!rows.length) {
          table.appendChild(create("tbody", {}, [
            create("tr", {}, [create("td", { class: "picker-empty" }, ["No results"])]),
          ]));
        } else {
          const cols = ["_pk", ...Object.keys(rows[0]).filter(k => k !== "_pk")];
          table.appendChild(create("thead", {}, [
            create("tr", {}, cols.map(c => create("th", {}, [c === "_pk" ? "id" : c]))),
          ]));
          const tbody = create("tbody", {});
          for (const row of rows) {
            const pkStr = String(row._pk);
            const isSel = selected.has(pkStr);
            const tr = create("tr", {
              class: "picker-row" + (isSel ? " selected" : ""),
              "data-pk": pkStr,
              onclick: function (/** @type {Event} */ e) {
                if (isMulti) toggle(row, /** @type {HTMLElement} */ (e.currentTarget));
                else pick(row);
              },
            });
            if (isMulti) {
              tr.appendChild(create("td", {}, [
                create("input", {
                  type: "checkbox", checked: isSel,
                  onclick: function (/** @type {Event} */ e) {
                    e.stopPropagation();
                    toggle(row, tr);
                  },
                }),
              ]));
            }
            for (const c of cols) {
              tr.appendChild(create("td", {}, [cellText(row[c])]));
            }
            tbody.appendChild(tr);
          }
          table.appendChild(tbody);
        }
        renderFooter();
      } catch (e) {
        table.innerHTML = "";
        table.appendChild(create("tbody", {}, [
          create("tr", {}, [create("td", { class: "picker-error" }, [String(e)])]),
        ]));
      }
    }

    function renderFooter() {
      footer.innerHTML = "";
      const pages = Math.max(1, Math.ceil(total / limit));
      footer.appendChild(create("button", {
        type: "button", disabled: page <= 1,
        onclick: function () { page -= 1; load(); },
      }, ["Prev"]));
      footer.appendChild(create("span", { class: "picker-page" }, [`${page} / ${pages} (${total})`]));
      footer.appendChild(create("button", {
        type: "button", disabled: page >= pages,
        onclick: function () { page += 1; load(); },
      }, ["Next"]));
      if (isMulti) {
        footer.appendChild(create("span", { class: "picker-count" }, [` · ${selected.size} selected`]));
        footer.appendChild(create("button", {
          type: "button", class: "picker-confirm",
          onclick: function () {
            confirmed = true;
            close();
            if (cfg.onConfirm) cfg.onConfirm(Array.from(selected));
          },
        }, ["Confirm"]));
      }
    }

    /** @param {any} row @param {HTMLElement} [tr] */
    function toggle(row, tr) {
      const s = String(row._pk);
      if (selected.has(s)) selected.delete(s);
      else selected.add(s);
      if (tr) {
        tr.classList.toggle("selected", selected.has(s));
        const cb = /** @type {HTMLInputElement|null} */ (tr.querySelector("input[type=checkbox]"));
        if (cb) cb.checked = selected.has(s);
      }
      renderFooter();
    }

    /** @param {any} row */
    function pick(row) {
      confirmed = true;
      close();
      if (cfg.onSelect) cfg.onSelect(row._pk);
    }

    let t = 0;
    search.addEventListener("input", function () {
      clearTimeout(t);
      t = /** @type {any} */ (setTimeout(function () {
        searchTerm = search.value;
        page = 1;
        load();
      }, 250));
    });

    load();
    search.focus();
  }

  global.StudioPicker = { request: request };
})(window);
