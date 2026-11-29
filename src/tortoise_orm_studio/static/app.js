// @ts-check
/**
 * Alpine component for tortoise-orm-studio.
 * CSP-safe: no eval, no inline handlers, all logic lives here.
 *
 * Types (Field, ModelDesc, Schema, WidgetsAPI, FilterPredicate, FiltersAPI)
 * come from _types.d.ts. Runtime globals: window.StudioWidgets, window.StudioFilters.
 */

document.addEventListener("alpine:init", () => {
  const base = location.pathname.replace(/\/?$/, "/");
  const enc = encodeURIComponent;

  /** @type {any} */
  const Alpine = /** @type {any} */ (window).Alpine;

  /**
   * @param {string} path
   * @param {string} [method]
   * @param {any}    [body]
   * @returns {Promise<any>}
   */
  async function api(path, method, body) {
    /** @type {Record<string, string>} */
    const headers = { "x-requested-with": "studio" };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(base + "api/" + path, {
      method: method || "GET", headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || res.statusText);
    return data;
  }

  Alpine.data("studio", () => ({
    /** @type {Schema|null} */
    schema: null,
    /** @type {ModelDesc[]} */
    models: [],
    current: "", view: "list", error: "",
    /** @type {any[]} */
    rows: [],
    total: 0, page: 1, limit: 25, sort: "", search: "",
    /** @type {string[]} */
    cols: [],
    /** @type {string[]} */
    allCols: [],
    /** @type {Record<string, boolean>} */
    hiddenCols: {},
    pk: /** @type {string|number|null} */ (null),
    json: "",
    /** @type {Relation[]} */
    relations: [],
    /** @type {any[]} */
    relRows: [],
    /** @type {string[]} */
    relCols: [],
    relModel: "", relName: "", relType: "", hasRel: false, m2mIds: "",

    // form-mode state (v0.2.0)
    formMode: "widgets",
    /** @type {Record<string, any>} */
    formValues: {},
    /** @type {Field[]} */
    formFields: [],

    // filter-builder state (v0.2.1)
    /** @type {FilterPredicate[]} */
    filters: [],
    draftField: "", draftOp: "eq", draftValue: "", draftError: "",
    showAddFilter: false,

    // ---- derived values
    get isList() { return this.view === "list"; },
    get isDetail() { return this.view === "detail"; },
    get hasError() { return this.error !== ""; },
    get readOnly() { return !this.schema || this.schema.read_only; },
    get canWrite() { return !this.readOnly; },
    get canDelete() { return !this.readOnly && this.pk !== null; },
    get canM2m() { return !this.readOnly && this.relType === "m2m"; },
    get atFirst() { return this.page <= 1; },
    get atLast() { return this.page >= this.pages; },
    get pages() { return Math.max(1, Math.ceil(this.total / this.limit)); },
    get pageLabel() { return this.page + " / " + this.pages; },
    get countLabel() { return this.total + " rows"; },
    get showWidgets() { return this.formMode === "widgets"; },
    get showJson() { return this.formMode === "json"; },
    get formModeLabel() { return this.formMode === "widgets" ? "JSON view" : "Form view"; },
    get hasFilters() { return this.filters.length > 0; },

    get filterFields() {
      const m = this.model(this.current);
      return m ? m.fields : [];
    },
    get draftFieldObj() {
      return this.filterFields.find(function (f) { return f.name === this.draftField; }, this) || null;
    },
    get draftOps() {
      const f = this.draftFieldObj;
      if (!f) return [];
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      return SF ? SF.opsForField(f) : [];
    },
    get draftNeedsValue() {
      return this.draftOp !== "isnull";
    },

    // ---- helpers
    /** @param {string} key */
    sideClass(key) { return key === this.current ? "on" : ""; },
    /** @param {string} c */
    head(c) {
      return c + (this.sort === c ? " (asc)" : this.sort === "-" + c ? " (desc)" : "");
    },
    /**
     * @param {any} row
     * @param {string} c
     */
    cell(row, c) {
      const v = row[c];
      return v === null ? "NULL" : typeof v === "object" ? JSON.stringify(v) : String(v);
    },
    /** @param {Relation} r */
    relLabel(r) { return r.name + " (" + r.type + ")"; },
    /** @param {string} key */
    model(key) {
      return this.models.find(/** @param {ModelDesc} m */ (m) => m.key === key);
    },

    // ---- widgets
    renderWidgets() {
      const root = /** @type {any} */ (this).$refs.form;
      if (!root) return;
      root.innerHTML = "";
      const SW = /** @type {WidgetsAPI} */ (/** @type {any} */ (window).StudioWidgets);
      if (!SW) return;
      for (const f of this.formFields) {
        const field = { ...f, readonly: f.readonly || this.readOnly };
        const widget = SW.renderField(
          field,
          this.formValues[f.name],
          (name, val) => this.updateField(name, val),
        );
        root.appendChild(widget);
      }
    },
    /**
     * @param {string} name
     * @param {any} value
     */
    updateField(name, value) {
      this.formValues[name] = value;
      this.json = JSON.stringify(this.formValues, null, 2);
    },
    setFormFields() {
      const m = this.model(this.current);
      if (!m) return;
      this.formFields = this.pk === null
        ? m.fields.filter(/** @param {Field} f */ (f) => !f.readonly)
        : m.fields;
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
          this.error = "Invalid JSON: " + (e instanceof Error ? e.message : String(e));
        }
      }
    },

    // ---- column chooser
    /** @param {string} c */
    isHidden(c) { return !!this.hiddenCols[c]; },
    /** @param {string} c */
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
        if (!this.draftField && this.filterFields.length) {
          this.draftField = this.filterFields[0].name;
          const ops = this.draftOps;
          this.draftOp = ops.length ? ops[0] : "eq";
          this.draftValue = "";
        }
      }
    },
    onDraftFieldChange() {
      const ops = this.draftOps;
      if (ops.indexOf(this.draftOp) === -1) this.draftOp = ops[0] || "eq";
      this.draftValue = "";
      this.draftError = "";
    },
    addFilter() {
      const f = this.draftFieldObj;
      if (!f) { this.draftError = "Pick a field"; return; }
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      if (!SF) { this.draftError = "filters.js not loaded"; return; }
      const err = SF.validate(f, this.draftOp, this.draftValue);
      if (err) { this.draftError = err; return; }
      /** @type {FilterPredicate} */
      const pred = {
        field: f.name,
        op: this.draftOp,
        value: SF.normalizeValue(f, this.draftOp, this.draftValue),
      };
      this.filters.push(pred);
      this.showAddFilter = false;
      this.draftValue = "";
      this.draftError = "";
      this.page = 1;
      return this.load();
    },
    /** @param {number} i */
    removeFilter(i) {
      this.filters.splice(i, 1);
      this.page = 1;
      return this.load();
    },
    clearFilters() {
      this.filters = [];
      this.page = 1;
      return this.load();
    },
    /** @param {FilterPredicate} f */
    chipLabel(f) {
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      return SF ? SF.label(f) : f.field + " " + f.op;
    },

    // ---- actions
    async init() {
      try {
        this.schema = await api("schema");
        this.models = this.schema ? this.schema.models : [];
        if (this.models.length) await this.pick(this.models[0].key);
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e);
      }
    },
    /** @param {() => Promise<void>|void} fn */
    async guard(fn) {
      try { this.error = ""; await fn(); }
      catch (e) { this.error = e instanceof Error ? e.message : String(e); }
    },
    /** @param {string} key */
    async pick(key) {
      this.current = key; this.page = 1; this.search = ""; this.sort = "";
      this.filters = [];
      this.view = "list";
      this.resetCols();
      await this.load();
    },
    async load() {
      await this.guard(async () => {
        const m = this.model(this.current);
        if (!m) return;
        const qs = new URLSearchParams({
          page: String(this.page),
          limit: String(this.limit),
        });
        if (this.sort) qs.set("sort", this.sort);
        if (this.search) qs.set("search", this.search);
        if (this.filters.length) qs.set("filter", JSON.stringify(this.filters));
        const d = await api("models/" + this.current + "?" + qs.toString());
        this.rows = d.items;
        this.total = d.total;
        this.limit = d.limit;
      });
    },
    doSearch() { this.page = 1; return this.load(); },
    /** @param {string} c */
    sortBy(c) { this.sort = this.sort === c ? "-" + c : c; return this.load(); },
    prev() { this.page -= 1; return this.load(); },
    next() { this.page += 1; return this.load(); },
    back() { this.view = "list"; this.hasRel = false; return this.load(); },

    newRow() {
      const m = this.model(this.current);
      if (!m) return;
      /** @type {Record<string, any>} */
      const blank = {};
      for (const f of m.fields) if (!f.readonly) blank[f.name] = null;
      this.pk = null;
      this.formValues = blank;
      this.json = JSON.stringify(blank, null, 2);
      this.formMode = "widgets";
      this.resetRel(m);
      this.view = "detail";
      this.setFormFields();
      /** @type {any} */ (this).$nextTick(() => this.renderWidgets());
    },

    /** @param {any} row */
    async openRow(row) {
      await this.guard(async () => {
        const rec = await api("models/" + this.current + "/" + enc(row._pk));
        this.pk = row._pk;
        this.formValues = rec;
        this.json = JSON.stringify(rec, null, 2);
        this.formMode = "widgets";
        const m = this.model(this.current);
        if (m) this.resetRel(m);
        this.view = "detail";
        this.setFormFields();
        /** @type {any} */ (this).$nextTick(() => this.renderWidgets());
      });
    },

    /** @param {ModelDesc} m */
    resetRel(m) {
      this.relations = m.relations; this.hasRel = false;
      this.relRows = []; this.relType = ""; this.m2mIds = "";
    },

    payload() {
      const m = this.model(this.current);
      if (!m) return {};
      /** @type {Record<string, any>} */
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
            this.error = "Invalid JSON: " + (e instanceof Error ? e.message : String(e));
            return;
          }
        }
        if (this.pk === null) await api("models/" + this.current, "POST", this.payload());
        else await api("models/" + this.current + "/" + enc(this.pk), "PATCH", this.payload());
        this.view = "list"; await this.load();
      });
    },

    remove() {
      return this.guard(async () => {
        if (!confirm("Delete this row?")) return;
        await api("models/" + this.current + "/" + enc(this.pk), "DELETE");
        this.view = "list"; await this.load();
      });
    },

    /** @param {Relation} r */
    showRel(r) {
      return this.guard(async () => {
        const d = await api("models/" + this.current + "/" + enc(this.pk) + "/" + r.name);
        this.relName = r.name; this.relType = r.type; this.relModel = r.model;
        const rm = this.model(r.model);
        this.relCols = rm ? rm.list_display : [];
        this.relRows = d.items; this.hasRel = true;
      });
    },
    /** @param {any} it */
    openRelated(it) { this.current = this.relModel; return this.openRow(it); },
    /** @param {string} verb */
    m2mCall(verb) {
      return this.guard(async () => {
        const ids = this.m2mIds.split(",").map(/** @param {string} s */ (s) => s.trim()).filter(Boolean);
        await api("models/" + this.current + "/" + enc(this.pk) + "/" + this.relName, verb, { ids });
        await this.showRel({ name: this.relName, type: /** @type {any} */ (this.relType), model: this.relModel });
      });
    },
    m2mAdd() { return this.m2mCall("POST"); },
    m2mRemove() { return this.m2mCall("DELETE"); },
  }));
});
