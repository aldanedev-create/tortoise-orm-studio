// Alpine CSP build: expressions in index.html only reference properties/methods defined here.
document.addEventListener("alpine:init", () => {
  const base = location.pathname.replace(/\/?$/, "/");
  const enc = encodeURIComponent;

  async function api(path, method, body) {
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
    schema: null, models: [], current: "", view: "list", error: "",
    rows: [], total: 0, page: 1, limit: 25, sort: "", search: "", cols: [],
    pk: null, json: "", relations: [], relRows: [], relCols: [], relModel: "", relName: "",
    relType: "", hasRel: false, m2mIds: "",

    // ---- derived values (the CSP build prefers getters over inline expressions)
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

    // ---- helpers used by the template
    sideClass(key) { return key === this.current ? "on" : ""; },
    head(c) { return c + (this.sort === c ? " (asc)" : this.sort === "-" + c ? " (desc)" : ""); },
    cell(row, c) { const v = row[c]; return v === null ? "NULL" : typeof v === "object" ? JSON.stringify(v) : String(v); },
    relLabel(r) { return r.name + " (" + r.type + ")"; },
    model(key) { return this.models.find(m => m.key === key); },

    // ---- actions
    async init() {
      try {
        this.schema = await api("schema");
        this.models = this.schema.models;
        if (this.models.length) await this.pick(this.models[0].key);
      } catch (e) { this.error = e.message; }
    },
    async guard(fn) {
      try { this.error = ""; await fn(); } catch (e) { this.error = e.message; }
    },
    async pick(key) { this.current = key; this.page = 1; this.search = ""; this.sort = ""; this.view = "list"; await this.load(); },
    async load() {
      await this.guard(async () => {
        const m = this.model(this.current);
        const qs = new URLSearchParams({ page: this.page, limit: this.limit });
        if (this.sort) qs.set("sort", this.sort);
        if (this.search) qs.set("search", this.search);
        const d = await api("models/" + this.current + "?" + qs.toString());
        this.cols = m.list_display; this.rows = d.items; this.total = d.total; this.limit = d.limit;
      });
    },
    doSearch() { this.page = 1; return this.load(); },
    sortBy(c) { this.sort = this.sort === c ? "-" + c : c; return this.load(); },
    prev() { this.page -= 1; return this.load(); },
    next() { this.page += 1; return this.load(); },
    back() { this.view = "list"; this.hasRel = false; return this.load(); },
    newRow() {
      const m = this.model(this.current);
      const blank = {};
      for (const f of m.fields) if (!f.readonly) blank[f.name] = null;
      this.pk = null; this.json = JSON.stringify(blank, null, 2); this.resetRel(m); this.view = "detail";
    },
    async openRow(row) {
      await this.guard(async () => {
        const rec = await api("models/" + this.current + "/" + enc(row._pk));
        this.pk = row._pk; this.json = JSON.stringify(rec, null, 2);
        this.resetRel(this.model(this.current)); this.view = "detail";
      });
    },
    resetRel(m) { this.relations = m.relations; this.hasRel = false; this.relRows = []; this.relType = ""; this.m2mIds = ""; },
    payload() {
      const m = this.model(this.current), obj = JSON.parse(this.json), out = {};
      for (const f of m.fields) if (!f.readonly && !(this.pk !== null && f.pk) && f.name in obj) out[f.name] = obj[f.name];
      return out;
    },
    save() {
      return this.guard(async () => {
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
    showRel(r) {
      return this.guard(async () => {
        const d = await api("models/" + this.current + "/" + enc(this.pk) + "/" + r.name);
        this.relName = r.name; this.relType = r.type; this.relModel = r.model;
        this.relCols = this.model(r.model).list_display; this.relRows = d.items; this.hasRel = true;
      });
    },
    openRelated(it) { this.current = this.relModel; return this.openRow(it); },
    m2mCall(verb) {
      return this.guard(async () => {
        const ids = this.m2mIds.split(",").map(s => s.trim()).filter(Boolean);
        await api("models/" + this.current + "/" + enc(this.pk) + "/" + this.relName, verb, { ids });
        await this.showRel({ name: this.relName, type: this.relType, model: this.relModel });
      });
    },
    m2mAdd() { return this.m2mCall("POST"); },
    m2mRemove() { return this.m2mCall("DELETE"); },
  }));
});
