// @ts-check
/**
 * Audit log panel renderer.
 *
 * Exposes window.StudioAudit.render(info, opts).
 * Rows are expandable — click to reveal before/after JSON.
 * Pagination controls call opts.onPageChange(page) when clicked.
 *
 * Types: AuditInfo, AuditAPI from _types.d.ts.
 */

(function (/** @type {Window & { StudioAudit?: AuditAPI }} */ global) {
  "use strict";

  /**
   * @template {keyof HTMLElementTagNameMap} K
   * @param {K} tag
   * @param {Record<string, any>} [props]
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
  function short(v) {
    if (v === null || v === undefined) return "—";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return s.length > 40 ? s.slice(0, 37) + "…" : s;
  }

  /**
   * @param {unknown} v
   * @returns {HTMLElement}
   */
  function jsonBlock(v) {
    const text = v === null || v === undefined ? "(null)" : JSON.stringify(v, null, 2);
    return create("pre", { class: "audit-json" }, [text]);
  }

  /**
   * @param {AuditInfo | null} info
   * @param {{ onPageChange?: (page: number) => void }} [opts]
   * @returns {HTMLElement}
   */
  function render(info, opts) {
    const root = create("div", { class: "audit-panel" });

    if (!info) {
      root.appendChild(create("p", { class: "mut" }, ["Loading…"]));
      return root;
    }

    if (!info.available) {
      root.appendChild(create("p", { class: "mut" }, [
        "Audit log is not enabled for this instance.",
      ]));
      root.appendChild(create("p", { class: "mut audit-hint" }, [
        "Register the model: add \"tortoise_orm_studio.core.audit\" to your Tortoise apps, then pass audit=hook to Studio().",
      ]));
      return root;
    }

    if (!info.items.length) {
      root.appendChild(create("p", { class: "mut" }, ["No audit entries match the current filters."]));
      return root;
    }

    const table = create("table", { class: "audit-table" });
    const thead = create("thead");
    const headRow = create("tr");
    for (const h of ["at", "action", "model", "pk", "actor", ""]) {
      headRow.appendChild(create("th", {}, [h]));
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = create("tbody");
    for (const entry of info.items) {
      const tr = create("tr", { class: "audit-row" });
      tr.setAttribute("data-id", String(entry.id));

      tr.appendChild(create("td", { class: "audit-at" }, [entry.at || ""]));
      tr.appendChild(create("td", {}, [create("span", {
        class: "audit-action audit-action-" + entry.action,
      }, [entry.action])]));
      tr.appendChild(create("td", {}, [entry.model]));
      tr.appendChild(create("td", { class: "audit-pk" }, [entry.pk === null ? "—" : entry.pk]));
      tr.appendChild(create("td", {}, [entry.actor === null ? "—" : entry.actor]));

      const expandBtn = create("button", {
        type: "button", class: "audit-expand", "aria-label": "Show details",
      }, ["▸"]);
      const cell6 = create("td", { class: "audit-expand-cell" }, [expandBtn]);
      tr.appendChild(cell6);

      const detailRow = create("tr", { class: "audit-detail" });
      detailRow.style.display = "none";
      const detailCell = create("td", { colSpan: 6 });
      const details = create("div", { class: "audit-details" });
      if (entry.before !== null && entry.before !== undefined) {
        details.appendChild(create("div", { class: "audit-col" }, [
          create("h5", {}, ["Before"]), jsonBlock(entry.before),
        ]));
      }
      if (entry.after !== null && entry.after !== undefined) {
        details.appendChild(create("div", { class: "audit-col" }, [
          create("h5", {}, ["After"]), jsonBlock(entry.after),
        ]));
      }
      if (!details.children.length) {
        details.appendChild(create("p", { class: "mut" }, ["No before/after payload."]));
      }
      detailCell.appendChild(details);
      detailRow.appendChild(detailCell);

      let expanded = false;
      expandBtn.addEventListener("click", function () {
        expanded = !expanded;
        detailRow.style.display = expanded ? "" : "none";
        expandBtn.textContent = expanded ? "▾" : "▸";
        expandBtn.setAttribute("aria-label", expanded ? "Hide details" : "Show details");
      });

      tbody.appendChild(tr);
      tbody.appendChild(detailRow);
    }
    table.appendChild(tbody);
    root.appendChild(table);

    // Pagination
    const pages = Math.max(1, Math.ceil(info.total / info.limit));
    const footer = create("div", { class: "audit-footer" });
    footer.appendChild(create("span", { class: "mut" }, [
      `${info.total} entries · page ${info.page} / ${pages}`,
    ]));
    if (opts && opts.onPageChange) {
      const cb = opts.onPageChange;
      const prev = create("button", {
        type: "button", disabled: info.page <= 1,
      }, ["Prev"]);
      prev.addEventListener("click", function () { cb(info.page - 1); });
      footer.appendChild(prev);

      const next = create("button", {
        type: "button", disabled: info.page >= pages,
      }, ["Next"]);
      next.addEventListener("click", function () { cb(info.page + 1); });
      footer.appendChild(next);
    }
    root.appendChild(footer);

    return root;
  }

  global.StudioAudit = { render: render };
})(window);
