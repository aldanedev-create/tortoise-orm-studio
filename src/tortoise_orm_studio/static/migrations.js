// @ts-check
/**
 * Renders the migration panel from GET /api/migrations.
 *
 * Exposes window.StudioMigrations.render(info).
 * Shows applied + pending tables, connection name, migrations dir.
 *
 * Types: MigrationsInfo, MigrationsAPI from _types.d.ts.
 */

(function (/** @type {Window & { StudioMigrations?: MigrationsAPI }} */ global) {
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

  /**
   * @param {string[]} headers
   * @param {string[][]} rows
   * @param {string} kind
   * @returns {HTMLElement}
   */
  function buildTable(headers, rows, kind) {
    const table = create("table", { class: "migrations-table " + kind });
    const thead = create("thead");
    const headRow = create("tr");
    for (const h of headers) headRow.appendChild(create("th", {}, [h]));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = create("tbody");
    for (const row of rows) {
      const tr = create("tr");
      for (const cell of row) tr.appendChild(create("td", {}, [String(cell)]));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    return table;
  }

  /**
   * @param {MigrationsInfo | null} info
   * @param {{ available: boolean, connection: string | null, pending: Array<{ app: string, version: string, file: string }> }} [pendingInfo]
   * @returns {HTMLElement}
   */
  function render(info, pendingInfo) {
    const root = create("div", { class: "migrations-panel" });

    if (!info) {
      root.appendChild(create("p", { class: "mut" }, ["Loading…"]));
      return root;
    }

    if (!info.available) {
      root.appendChild(create("p", { class: "mut" }, [
        "No aerich table found in this database.",
      ]));
      root.appendChild(create("p", { class: "mut" }, [
        "Install aerich and run `aerich init-db` in your project to enable migration tracking.",
      ]));
      return root;
    }

    const meta = create("div", { class: "migrations-meta" });
    if (info.connection) {
      const p = create("p");
      p.appendChild(create("strong", {}, ["Connection: "]));
      p.appendChild(document.createTextNode(info.connection));
      meta.appendChild(p);
    }
    if (info.migrations_dir) {
      const p = create("p");
      p.appendChild(create("strong", {}, ["Migrations: "]));
      p.appendChild(document.createTextNode(info.migrations_dir));
      meta.appendChild(p);
    }
    root.appendChild(meta);

    // The dedicated /api/migrations/pending route is the source of truth for
    // the badge; the full view still drives the tables below.
    if (pendingInfo) {
      const n = pendingInfo.pending.length;
      const badge = create("span", {
        class: "migrations-pending-badge" + (n ? " has-pending" : ""),
        role: "status",
      }, [n ? n + " pending" : "up to date"]);
      root.appendChild(badge);
    }

    const applied = info.applied || [];
    root.appendChild(create("h4", {}, ["Applied (" + applied.length + ")"]));
    if (applied.length) {
      root.appendChild(buildTable(
        ["App", "Version"],
        applied.map(function (r) { return [r.app, r.version]; }),
        "applied"
      ));
    } else {
      root.appendChild(create("p", { class: "mut" }, ["None applied yet."]));
    }

    const pending = info.pending || [];
    if (pending.length) {
      root.appendChild(create("h4", { class: "pending" }, ["Pending (" + pending.length + ")"]));
      root.appendChild(buildTable(
        ["App", "Version", "File"],
        pending.map(function (r) { return [r.app, r.version, r.file]; }),
        "pending"
      ));
    } else if (info.migrations_dir) {
      root.appendChild(create("p", { class: "mut" }, ["No pending migrations."]));
    }

    return root;
  }

  global.StudioMigrations = { render: render };
})(window);
