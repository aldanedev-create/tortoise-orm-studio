// @ts-check
/**
 * Alpine component for tortoise-orm-studio.
 * CSP-safe: no eval, no inline handlers, all logic lives here.
 *
 * Runtime globals (loaded before this file):
 *   window.StudioWidgets, window.StudioFilters, window.StudioPicker, window.StudioToasts
 * Types from _types.d.ts.
 */

document.addEventListener("alpine:init", () => {
  const base = location.pathname.replace(/\/?$/, "/");
  const enc = encodeURIComponent;
  /** @type {any} */
  const Alpine = /** @type {any} */ (window).Alpine;

  Alpine.data("studio", () => ({
    /** @type {Schema|null} */ schema: null,
    /** @type {ModelDesc[]} */ models: [],
    current: "", view: "list",
    /** @type {any[]} */ rows: [],
    total: 0, page: 1, limit: 25, sort: "", search: "",
    /** @type {string[]} */ cols: [],
    /** @type {string[]} */ allCols: [],
    /** @type {Record<string,boolean>} */ hiddenCols: {},
    pk: /** @type {string|number|null} */ (null),
    json: "",
    /** @type {Relation[]} */ relations: [],
    /** @type {any[]} */ relRows: [],
    /** @type {string[]} */ relCols: [],
    relModel: "", relName: "", relType: "", hasRel: false,

    formMode: "widgets",
    /** @type {Record<string,any>} */ formValues: {},
    /** @type {Field[]} */ formFields: [],

    /** @type {FilterPredicate[]} */ filters: [],
    draftField: "", draftOp: "eq", draftValue: "", draftError: "",
    showAddFilter: false,

    // v0.2.3
    connection: "",
    /** @type {string[]} */ connections: [],
    /** @type {Record<string,true>} */ selectedPks: {},

    // v0.3.0 panels
    playgroundModel: "",
    playgroundFilters: "[]",
    playgroundSearch: "",
    playgroundSort: "",
    playgroundLimit: 50,
    playgroundError: "",

    // v0.3.1 — audit panel
    auditPage: 1,
    auditLimit: 50,
    auditFilters: /** @type {{action:string,model:string,actor:string}} */ ({ action: "", model: "", actor: "" }),

    // v0.3.1 — saved views
    viewsOpen: false,
    savedViews: /** @type {SavedViews} */ ({}),

    // ---- derived
    get isList() { return this.view === "list"; },
    get isDetail() { return this.view === "detail"; },
    get readOnly() { return !this.schema || this.schema.read_only; },
    get canWrite() { return !this.readOnly; },
    get canDelete() { return !this.readOnly && this.pk !== null; },
    get canM2m() { return !this.readOnly && this.relType === "m2m"; },
    get isPlayground() { return this.view === "playground"; },
    get isEr() { return this.view === "er"; },
    get isMigrations() { return this.view === "migrations"; },
    get isAudit() { return this.view === "audit"; },
    get hasSavedViews() { return Object.keys(this.savedViews).length > 0; },
    get savedViewNames() { return Object.keys(this.savedViews).sort(); },
    get atFirst() { return this.page <= 1; },
    get atLast() { return this.page >= this.pages; },
    get pages() { return Math.max(1, Math.ceil(this.total / this.limit)); },
    get pageLabel() { return this.page + " / " + this.pages; },
    get countLabel() { return this.total + " rows"; },
    get showWidgets() { return this.formMode === "widgets"; },
    get showJson() { return this.formMode === "json"; },
    get formModeLabel() { return this.formMode === "widgets" ? "JSON view" : "Form view"; },
    get hasFilters() { return this.filters.length > 0; },
    get draftNeedsValue() { return this.draftOp !== "isnull"; },
    get showConnection() { return this.connections.length > 1; },
    get selectedCount() { return Object.keys(this.selectedPks).length; },
    get hasSelection() { return this.selectedCount > 0; },
    get allVisibleSelected() {
      return this.rows.length > 0 && this.rows.every((r) => !!this.selectedPks[String(r._pk)]);
    },
    get maxBulk() {
      return (this.schema && this.schema.limits && this.schema.limits.max_bulk) || 500;
    },

    get filterableFields() {
      const m = this.model(this.current);
      if (!m) return [];
      const direct = m.fields.slice();
      /** @type {Field[]} */
      const traversals = [];
      const paths = m.filter_paths || {};
      for (const path of Object.keys(paths)) {
        const info = paths[path];
        if (info.traversal) {
          traversals.push({
            name: path, kind: info.kind, pk: false, null: true, readonly: false,
          });
        }
      }
      return direct.concat(traversals);
    },
    get draftFieldObj() {
      return this.filterableFields.find((f) => f.name === this.draftField) || null;
    },
    get draftOps() {
      const f = this.draftFieldObj;
      if (!f) return [];
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      return SF ? SF.opsForField(f) : [];
    },

    // ---- api helper (this.connection aware)
    async api(path, method, body) {
      let fullPath = path;
      if (this.connection) {
        const sep = path.indexOf("?") >= 0 ? "&" : "?";
        fullPath = path + sep + "connection=" + enc(this.connection);
      }
      /** @type {Record<string,string>} */
      const headers = { "x-requested-with": "studio" };
      if (body !== undefined) headers["content-type"] = "application/json";
      const res = await fetch(base + "api/" + fullPath, {
        method: method || "GET", headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && data.error.message) || res.statusText);
      return data;
    },

    // ---- guards / toasts
    /** @param {() => Promise<void>|void} fn */
    async guard(fn) {
      try { await fn(); }
      catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        /** @type {ToastsAPI} */ (/** @type {any} */ (window).StudioToasts).error(msg);
      }
    },
    /** @param {string} m */
    toastError(m) { /** @type {ToastsAPI} */ (/** @type {any} */ (window).StudioToasts).error(m); },
    /** @param {string} m */
    toastSuccess(m) { /** @type {ToastsAPI} */ (/** @type {any} */ (window).StudioToasts).success(m); },

    // ---- helpers
    sideClass(key) { return key === this.current ? "on" : ""; },
    viewClass(name) { return this.view === name ? "on" : ""; },
    head(c) { return c + (this.sort === c ? " (asc)" : this.sort === "-" + c ? " (desc)" : ""); },
    cell(row, c) {
      const v = row[c];
      return v === null ? "NULL" : typeof v === "object" ? JSON.stringify(v) : String(v);
    },
    relLabel(r) { return r.name + " (" + r.type + ")"; },
    model(key) { return this.models.find((m) => m.key === key); },

    // ---- bulk select
    /** @param {string|number} pk */
    toggleSelect(pk) {
      const s = String(pk);
      if (this.selectedPks[s]) delete this.selectedPks[s];
      else this.selectedPks[s] = true;
    },
    toggleSelectAll() {
      if (this.allVisibleSelected) {
        this.selectedPks = {};
      } else {
        /** @type {Record<string,true>} */
        const next = {};
        for (const r of this.rows) next[String(r._pk)] = true;
        this.selectedPks = next;
      }
    },
    clearSelection() { this.selectedPks = {}; },
    bulkDelete() {
      const ids = Object.keys(this.selectedPks);
      if (!ids.length) { this.toastError("No rows selected"); return Promise.resolve(); }
      if (ids.length > this.maxBulk) {
        this.toastError(`Cannot delete ${ids.length} rows (max ${this.maxBulk})`);
        return Promise.resolve();
      }
      if (!confirm(`Delete ${ids.length} row(s)?`)) return Promise.resolve();
      return this.guard(async () => {
        const res = await this.api("models/" + this.current + "/bulk-delete", "POST", { ids });
        this.toastSuccess(`Deleted ${res.deleted} row(s)`);
        this.selectedPks = {};
        await this.load();
      });
    },

    // ---- connection
    connectionChanged() { this.page = 1; this.selectedPks = {}; return this.load(); },

    // ---- widgets
    renderWidgets() {
      const root = /** @type {any} */ (this).$refs.form;
      if (!root) return;
      root.innerHTML = "";
      const SW = /** @type {WidgetsAPI} */ (/** @type {any} */ (window).StudioWidgets);
      if (!SW) return;
      for (const f of this.formFields) {
        /** @type {Field} */
        const field = Object.assign({}, f, {
          readonly: f.readonly || this.readOnly,
          display_value: this.formValues[f.name + "_display"] != null
            ? this.formValues[f.name + "_display"]
            : null,
        });
        const widget = SW.renderField(
          field, this.formValues[f.name],
          (name, val) => this.updateField(name, val),
        );
        root.appendChild(widget);
      }
    },
    updateField(name, value) {
      this.formValues[name] = value;
      this.json = JSON.stringify(this.formValues, null, 2);
    },
    setFormFields() {
      const m = this.model(this.current);
      if (!m) return;
      this.formFields = this.pk === null ? m.fields.filter((f) => !f.readonly) : m.fields;
    },
    toggleFormMode() {
      if (this.formMode === "widgets") {
        this.json = JSON.stringify(this.formValues, null, 2);
        this.formMode = "json";
      } else {
        try {
          this.formValues = JSON.parse(this.json);
          this.formMode = "widgets";
          this.renderWidgets();
        } catch (e) {
          this.toastError("Invalid JSON: " + (e instanceof Error ? e.message : String(e)));
        }
      }
    },

    // ---- column chooser
    isHidden(c) { return !!this.hiddenCols[c]; },
    toggleCol(c) {
      if (this.hiddenCols[c]) delete this.hiddenCols[c];
      else this.hiddenCols[c] = true;
      this.cols = this.allCols.filter((x) => !this.hiddenCols[x]);
    },
    resetCols() {
      const m = this.model(this.current);
      if (!m) return;
      this.allCols = m.list_display.slice();
      this.hiddenCols = {};
      this.cols = m.list_display.slice();
    },

    // ---- filter builder
    toggleAddFilter() {
      this.showAddFilter = !this.showAddFilter;
      if (this.showAddFilter) {
        this.draftError = "";
        if (!this.draftField && this.filterableFields.length) {
          this.draftField = this.filterableFields[0].name;
          const ops = this.draftOps;
          this.draftOp = ops.length ? ops[0] : "eq";
          this.draftValue = "";
        }
      }
    },
    onDraftFieldChange() {
      const ops = this.draftOps;
      if (ops.indexOf(this.draftOp) === -1) this.draftOp = ops[0] || "eq";
      this.draftValue = ""; this.draftError = "";
    },
    addFilter() {
      const f = this.draftFieldObj;
      if (!f) { this.draftError = "Pick a field"; return; }
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      if (!SF) { this.draftError = "filters.js not loaded"; return; }
      const err = SF.validate(f, this.draftOp, this.draftValue);
      if (err) { this.draftError = err; return; }
      /** @type {FilterPredicate} */
      const pred = { field: f.name, op: this.draftOp, value: SF.normalizeValue(f, this.draftOp, this.draftValue) };
      this.filters.push(pred);
      this.showAddFilter = false;
      this.draftValue = ""; this.draftError = "";
      this.page = 1;
      return this.load();
    },
    removeFilter(i) { this.filters.splice(i, 1); this.page = 1; return this.load(); },
    clearFilters() { this.filters = []; this.page = 1; return this.load(); },
    chipLabel(f) {
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      return SF ? SF.label(f) : f.field + " " + f.op;
    },

    // ---- actions
    async init() {
      try {
        const s = await this.api("schema");
        this.schema = s;
        this.models = s ? s.models : [];
        this.connections = (s && s.connections) || [];
        const V = /** @type {ViewsAPI} */ (/** @type {any} */ (window).StudioViews);
        this.savedViews = V ? V.load() : {};
        if (this.models.length) await this.pick(this.models[0].key);
      } catch (e) {
        this.toastError(e instanceof Error ? e.message : String(e));
      }
    },
    async pick(key) {
      this.current = key; this.page = 1; this.search = ""; this.sort = "";
      this.filters = []; this.selectedPks = {}; this.view = "list";
      this.resetCols();
      await this.load();
    },
    async load() {
      await this.guard(async () => {
        const m = this.model(this.current);
        if (!m) return;
        this.selectedPks = {};
        const qs = new URLSearchParams({ page: String(this.page), limit: String(this.limit) });
        if (this.sort) qs.set("sort", this.sort);
        if (this.search) qs.set("search", this.search);
        if (this.filters.length) qs.set("filter", JSON.stringify(this.filters));
        const d = await this.api("models/" + this.current + "?" + qs.toString());
        this.rows = d.items; this.total = d.total; this.limit = d.limit;
      });
    },
    doSearch() { this.page = 1; return this.load(); },
    sortBy(c) { this.sort = this.sort === c ? "-" + c : c; return this.load(); },
    prev() { this.page -= 1; return this.load(); },
    next() { this.page += 1; return this.load(); },
    back() { this.view = "list"; this.hasRel = false; return this.load(); },

    newRow() {
      const m = this.model(this.current);
      if (!m) return;
      /** @type {Record<string,any>} */
      const blank = {};
      for (const f of m.fields) if (!f.readonly) blank[f.name] = null;
      this.pk = null; this.formValues = blank;
      this.json = JSON.stringify(blank, null, 2);
      this.formMode = "widgets"; this.resetRel(m); this.view = "detail";
      this.setFormFields();
      /** @type {any} */ (this).$nextTick(() => this.renderWidgets());
    },
    async openRow(row) {
      await this.guard(async () => {
        const rec = await this.api("models/" + this.current + "/" + enc(row._pk));
        this.pk = row._pk; this.formValues = rec;
        this.json = JSON.stringify(rec, null, 2);
        this.formMode = "widgets";
        const m = this.model(this.current);
        if (m) this.resetRel(m);
        this.view = "detail"; this.setFormFields();
        /** @type {any} */ (this).$nextTick(() => this.renderWidgets());
      });
    },
    resetRel(m) {
      this.relations = m.relations; this.hasRel = false;
      this.relRows = []; this.relType = "";
    },
    payload() {
      const m = this.model(this.current);
      if (!m) return {};
      /** @type {Record<string,any>} */
      const out = {};
      for (const f of m.fields) {
        if (f.readonly) continue;
        if (this.pk !== null && f.pk) continue;
        if (f.name in this.formValues) out[f.name] = this.formValues[f.name];
      }
      return out;
    },
    save() {
      return this.guard(async () => {
        if (this.formMode === "json") {
          try { this.formValues = JSON.parse(this.json); }
          catch (e) {
            this.toastError("Invalid JSON: " + (e instanceof Error ? e.message : String(e)));
            return;
          }
        }
        if (this.pk === null) {
          await this.api("models/" + this.current, "POST", this.payload());
          this.toastSuccess("Created");
        } else {
          await this.api("models/" + this.current + "/" + enc(this.pk), "PATCH", this.payload());
          this.toastSuccess("Saved");
        }
        this.view = "list"; await this.load();
      });
    },
    remove() {
      return this.guard(async () => {
        if (!confirm("Delete this row?")) return;
        await this.api("models/" + this.current + "/" + enc(this.pk), "DELETE");
        this.toastSuccess("Deleted");
        this.view = "list"; await this.load();
      });
    },
    showRel(r) {
      return this.guard(async () => {
        const d = await this.api("models/" + this.current + "/" + enc(this.pk) + "/" + r.name);
        this.relName = r.name; this.relType = r.type; this.relModel = r.model;
        const rm = this.model(r.model);
        this.relCols = rm ? rm.list_display : [];
        this.relRows = d.items; this.hasRel = true;
      });
    },
    openRelated(it) { this.current = this.relModel; return this.openRow(it); },

    /** @param {"add"|"remove"} mode */
    openM2mPicker(mode) {
      const P = /** @type {PickerAPI} */ (/** @type {any} */ (window).StudioPicker);
      if (!P) { this.toastError("pickers.js not loaded"); return; }
      P.request({
        model: this.relModel, multiSelect: true, label: this.relName,
        preselect: mode === "remove" ? this.relRows.map((r) => r._pk) : [],
        onConfirm: (pks) => { this.m2mApply(mode, pks); },
      });
    },
    /** @param {"add"|"remove"} mode @param {string[]} pks */
    async m2mApply(mode, pks) {
      if (!pks.length) return;
      const verb = mode === "add" ? "POST" : "DELETE";
      await this.guard(async () => {
        await this.api("models/" + this.current + "/" + enc(this.pk) + "/" + this.relName, verb, { ids: pks });
        this.toastSuccess(`${mode === "add" ? "Added" : "Removed"} ${pks.length}`);
        await this.showRel({ name: this.relName, type: /** @type {any} */ (this.relType), model: this.relModel });
      });
    },

    // ---- v0.3.0 panels
    async viewList() {
      if (!this.current && this.models.length) this.current = this.models[0].key;
      this.view = "list";
      await this.load();
    },

    async openPlayground() {
      if (!this.current && this.models.length) this.current = this.models[0].key;
      this.view = "playground";
      if (!this.playgroundModel) {
        this.playgroundModel = this.current || (this.models[0] ? this.models[0].key : "");
        this.playgroundFilters = "[]";
        this.playgroundSearch = "";
        this.playgroundSort = "";
        this.playgroundLimit = 50;
      }
      await this.runPlayground();
    },

    async runPlayground() {
      this.playgroundError = "";
      let filters;
      try {
        filters = JSON.parse(this.playgroundFilters || "[]");
      } catch (e) {
        this.playgroundError = "Invalid filter JSON: " + (e instanceof Error ? e.message : String(e));
        return;
      }
      try {
        const result = await this.api("query/preview", "POST", {
          model: this.playgroundModel || this.current,
          filters: filters,
          search: this.playgroundSearch || null,
          sort: this.playgroundSort || null,
          limit: parseInt(String(this.playgroundLimit || "50"), 10),
        });
        const container = /** @type {any} */ (this).$refs.playgroundBody;
        if (container) {
          container.innerHTML = "";
          const P = /** @type {PlaygroundAPI} */ (/** @type {any} */ (window).StudioPlayground);
          if (P) container.appendChild(P.render(result));
        }
      } catch (e) {
        this.playgroundError = e instanceof Error ? e.message : String(e);
      }
    },

    async openEr() {
      this.view = "er";
      await this.guard(async () => {
        const result = await this.api("er");
        const container = /** @type {any} */ (this).$refs.erBody;
        if (container) {
          container.innerHTML = "";
          const E = /** @type {ErAPI} */ (/** @type {any} */ (window).StudioEr);
          if (E) container.appendChild(E.render(result.mermaid || null));
        }
      });
    },

    async openMigrations() {
      this.view = "migrations";
      await this.guard(async () => {
        const info = await this.api("migrations");
        const container = /** @type {any} */ (this).$refs.migrationsBody;
        if (container) {
          container.innerHTML = "";
          const M = /** @type {MigrationsAPI} */ (/** @type {any} */ (window).StudioMigrations);
          if (M) container.appendChild(M.render(info));
        }
      });
    },

    // ---- v0.3.1 audit panel
    async openAudit() {
      this.view = "audit";
      this.auditPage = 1;
      await this.loadAudit();
    },
    async loadAudit() {
      await this.guard(async () => {
        const qs = new URLSearchParams({
          page: String(this.auditPage),
          limit: String(this.auditLimit),
        });
        const f = this.auditFilters;
        if (f.action) qs.set("action", f.action);
        if (f.model) qs.set("model", f.model);
        if (f.actor) qs.set("actor", f.actor);
        const info = await this.api("audit?" + qs.toString());
        const container = /** @type {any} */ (this).$refs.auditBody;
        if (container) {
          container.innerHTML = "";
          const A = /** @type {AuditAPI} */ (/** @type {any} */ (window).StudioAudit);
          if (A) {
            container.appendChild(A.render(info, {
              onPageChange: (p) => { this.auditPage = p; this.loadAudit(); },
            }));
          }
        }
      });
    },
    async applyAuditFilters() {
      this.auditPage = 1;
      await this.loadAudit();
    },
    async clearAuditFilters() {
      this.auditFilters = { action: "", model: "", actor: "" };
      this.auditPage = 1;
      await this.loadAudit();
    },

    // ---- v0.3.1 saved views
    viewsToggle() { this.viewsOpen = !this.viewsOpen; },
    saveCurrentView() {
      if (!this.current) { this.toastError("No model selected"); return; }
      const name = (prompt("Save view as (existing names overwrite):") || "").trim();
      if (!name) return;
      const V = /** @type {ViewsAPI} */ (/** @type {any} */ (window).StudioViews);
      if (!V) { this.toastError("views.js not loaded"); return; }
      const view = V.serialize({
        name: name,
        current: this.current,
        filters: this.filters,
        sort: this.sort,
        search: this.search,
        cols: this.cols,
        allCols: this.allCols,
        hiddenCols: this.hiddenCols,
      });
      const all = V.load();
      all[name] = view;
      V.save(all);
      this.savedViews = all;
      this.viewsOpen = false;
      this.toastSuccess("Saved view: " + name);
    },
    async loadView(name) {
      const view = this.savedViews[name];
      if (!view) return;
      this.viewsOpen = false;
      this.current = view.model;
      this.filters = view.filters.slice();
      this.sort = view.sort;
      this.search = view.search;
      this.allCols = view.allCols.slice();
      this.hiddenCols = { ...(view.hiddenCols || {}) };
      this.cols = view.cols.slice();
      this.page = 1;
      this.selectedPks = {};
      this.view = "list";
      await this.load();
    },
    deleteView(name) {
      const V = /** @type {ViewsAPI} */ (/** @type {any} */ (window).StudioViews);
      if (!V) return;
      V.remove(name);
      this.savedViews = V.load();
      this.toastSuccess("Deleted view: " + name);
    },
  }));
});
