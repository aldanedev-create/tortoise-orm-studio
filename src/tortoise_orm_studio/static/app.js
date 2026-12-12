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

  /**
   * The whole UI state machine. Typed by `StudioComponent` in _types.d.ts so
   * every template property name is checked in exactly one place.
   * @returns {StudioComponent}
   */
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
    playgroundMs: 0,
    /** @type {any[]} recent playground queries (shape only) */
    playgroundHistory: [],
    queryHistoryOpen: false,

    // v0.3.1 — audit panel
    auditPage: 1,
    auditLimit: 50,
    auditFilters: /** @type {{action:string,model:string,actor:string}} */ ({ action: "", model: "", actor: "" }),

    // v0.3.1 — theme (light | dark | system); painted by theme-init.js pre-paint
    /** @type {ThemeChoice} */
    themeChoice: "system",
    /** @type {ThemeChoice[]} */
    themeChoices: ["light", "dark", "system"],

    // v0.3.1 — saved views
    viewsOpen: false,
    savedViews: /** @type {SavedViews} */ ({}),

    // v0.3.3 — navigation: sidebar, tabs, palette, shortcuts, shareable state
    sideFilter: "",
    sidebarCollapsed: false,
    /** @type {string[]} */
    pinnedModels: [],
    /** @type {TabStore} */
    tabStore: { tabs: [], activeId: null, split: false, cap: 12, error: null },
    paletteOpen: false,
    /** @type {HTMLElement|null} element focused before the palette opened */
    paletteReturnFocus: null,
    helpOpen: false,
    // v0.5.0 — staged saves (nothing is written until "Save all")
    /** @type {PendingStore} */
    pendingStore: { changes: [], seq: 0 },
    pendingOpen: false,
    // v0.5.0 — optional AI filter (hidden entirely when the hook is unset)
    /** @type {any[]} */
    aiFilters: [],
    aiText: "",
    aiError: "",
    aiOpen: false,
    // v0.5.0 — detail drawer + inline cell edit (program D)
    /** @type {Record<string,any>} snapshot of the row when the drawer opened */
    drawerSnapshot: {},
    /** @type {HTMLElement|null} element focused before the drawer opened */
    drawerReturnFocus: null,
    /** @type {{active:any,last:any}} inline edit session */
    inline: { active: null, last: null },
    /** @type {string|null} pk whose Copy-as menu is open */
    copyMenuPk: null,
    /** JSON tree visible in the detail drawer */
    jsonTreeOpen: false,
    /** @type {Array<{label:string,key:string}>} */
    breadcrumbs: [],
    lastRequestMs: 0,
    pendingShortcut: /** @type {string | null} */ (null),
    dense: false,
    // v0.9.0 — declarative plugin actions (no plugin-owned JS in the page)
    pluginTitle: "Plugins",
    pluginText: "",
    pluginError: "",
    // v0.9.0 — locale, switchable at runtime without a reload
    locale: "en",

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
    get isPlugin() { return this.view === "plugin"; },
    /** Flatten ``schema.plugins[*].actions`` into safe, labelled GET buttons. */
    get pluginActions() {
      /** @type {Array<{key:string,plugin:string,id:string,label:string,path:string,description:string}>} */
      const out = [];
      const all = (this.schema && this.schema.plugins) || {};
      Object.keys(all).forEach((name) => {
        const info = all[name];
        (info.actions || []).forEach((/** @type {PluginAction} */ a) => {
          out.push({ key: name + ":" + a.id, plugin: name, id: a.id,
                     label: a.label, path: a.path, description: a.description || "" });
        });
      });
      return out;
    },
    get hasSavedViews() { return Object.keys(this.savedViews).length > 0; },
    get savedViewNames() { return Object.keys(this.savedViews).sort(); },
    get localeChoices() {
      const I = /** @type {I18nAPI|undefined} */ (/** @type {any} */ (window).StudioI18n);
      return I ? I.available() : ["en"];
    },
    get atFirst() { return this.page <= 1; },
    get atLast() { return this.page >= this.pages; },
    get pages() { return Math.max(1, Math.ceil(this.total / this.limit)); },
    get pageLabel() { return this.page + " / " + this.pages; },
    get countLabel() { return this.tr("list.rows", { count: this.total }); },
    get showWidgets() { return this.formMode === "widgets"; },
    get showJson() { return this.formMode === "json"; },
    get formModeLabel() { return this.tr(this.formMode === "widgets" ? "detail.formMode.json" : "detail.formMode.form"); },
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

    // ---- v0.3.3 derived
    get tabList() { return this.tabStore.tabs; },
    get activeTabId() { return this.tabStore.activeId; },
    get tabSplit() { return this.tabStore.split; },
    get tabError() { return this.tabStore.error || ""; },
    get pendingDirty() {
      const P = /** @type {PendingAPI|undefined} */ (/** @type {any} */ (window).StudioPending);
      return P ? P.isDirty(this.pendingStore) : this.pendingStore.changes.length > 0;
    },
    get pendingCount() { return this.pendingStore.changes.length; },
    get aiEnabled() {
      const A = /** @type {any} */ (window).StudioAI;
      return A ? A.isEnabled(this.schema) : false;
    },
    /** True when the drawer form differs from the snapshot taken on open. */
    get drawerDirty() {
      return JSON.stringify(this.formValues) !== JSON.stringify(this.drawerSnapshot);
    },
    /** Field-level diff of the drawer form against its snapshot. */
    get drawerDiff() {
      const P = this.pending();
      if (!P) return [];
      return P.diff(/** @type {any} */ ({ op: "update", data: this.formValues, before: this.drawerSnapshot }));
    },
    get inlineEditing() {
      const IE = this.ie();
      return IE ? IE.isEditing(this.inline) : !!this.inline.active;
    },
    get groupedApps() {
      /** @type {string[]} */
      const apps = [];
      for (const m of this.models) if (!apps.includes(m.app)) apps.push(m.app);
      return apps;
    },
    get filterSummary() {
      if (!this.filters.length) return this.search ? this.tr("search: {q}", { q: this.search }) : this.tr("no filters");
      return this.filters.map((f) => f.field + " " + f.op).join(", ");
    },
    get lastRequestLabel() { return this.lastRequestMs ? this.lastRequestMs + " ms" : "—"; },
    get playgroundLabel() { return this.playgroundMs ? this.playgroundMs + " ms" : "—"; },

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
    /** @type {StudioComponent["api"]} */
    /** @type {StudioComponent["api"]} */
    async api(path, method, body) {
      let fullPath = path;
      if (this.connection) {
        const sep = path.indexOf("?") >= 0 ? "&" : "?";
        fullPath = path + sep + "connection=" + enc(this.connection);
      }
      /** @type {Record<string,string>} */
      const headers = { "x-requested-with": "studio" };
      if (body !== undefined) headers["content-type"] = "application/json";
      // v0.4.0: /api/v1 is the stable public prefix; /api remains a
      // deprecated server-side alias for older clients.
      const res = await fetch(base + "api/v1/" + fullPath, {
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

    // ---- v0.3.3 navigation
    /** @param {string} key */
    openModelTab(key) {
      this.newTabWith({ view: "list", model: key });
    },
    /** @param {any} state */
    newTabWith(state) {
      const T = /** @type {any} */ (window).StudioTabs;
      if (!T) return;
      const r = T.add(this.tabStore, state);
      this.tabStore = r.store;
      if (r.error) this.toastError(r.error);
    },
    newTab() {
      this.newTabWith({ view: "list", model: this.current || (this.models[0] || {}).key || "" });
    },
    /**
     * Persist the current view state into the active tab so its title (derived
     * from model/view) and its saved state always follow what is on screen.
     * No row data is stored — StudioTabs.cleanState whitelists the keys.
     */
    syncActiveTab() {
      const T = /** @type {any} */ (window).StudioTabs;
      if (!T || !this.tabStore.activeId) return;
      const firstPk = Object.keys(this.selectedPks)[0];
      this.tabStore = T.updateState(this.tabStore, this.tabStore.activeId, {
        view: this.view,
        model: this.current,
        filters: this.filters,
        sort: this.sort,
        page: this.page,
        limit: this.limit,
        search: this.search,
        cols: this.cols,
        hiddenCols: this.hiddenCols,
        connection: this.connection,
        selectedPk: firstPk === undefined ? null : firstPk,
        playgroundModel: this.playgroundModel,
        playgroundFilters: this.playgroundFilters,
        playgroundSearch: this.playgroundSearch,
        playgroundSort: this.playgroundSort,
      });
    },
    /** @param {string} id */
    async activateTab(id) {
      const T = /** @type {any} */ (window).StudioTabs;
      if (!T) return;
      this.tabStore = T.activate(this.tabStore, id);
      const tab = this.tabStore.tabs.find((/** @type {Tab} */ t) => t.id === id);
      if (!tab || !tab.state) return;
      const s = /** @type {any} */ (tab.state);
      // Restore the full saved state, not just the model. pick() resets
      // filters/sort/page, so applying the model via pick() alone discarded
      // everything the tab remembered.
      if (typeof s.model === "string") this.current = s.model;
      if (typeof s.view === "string") this.view = s.view;
      if (Array.isArray(s.filters)) this.filters = s.filters.slice();
      if (typeof s.sort === "string") this.sort = s.sort;
      if (typeof s.search === "string") this.search = s.search;
      if (typeof s.page === "number") this.page = s.page;
      if (typeof s.limit === "number") this.limit = s.limit;
      if (Array.isArray(s.cols) && s.cols.length) this.cols = s.cols.slice();
      if (s.hiddenCols && typeof s.hiddenCols === "object") this.hiddenCols = { ...s.hiddenCols };
      if (typeof s.connection === "string") this.connection = s.connection;
      this.selectedPks = {};
      if (s.selectedPk !== undefined && s.selectedPk !== null) {
        this.selectedPks[String(s.selectedPk)] = true;
      }
      if (typeof s.playgroundModel === "string") this.playgroundModel = s.playgroundModel;
      if (typeof s.playgroundFilters === "string") this.playgroundFilters = s.playgroundFilters;
      if (typeof s.playgroundSearch === "string") this.playgroundSearch = s.playgroundSearch;
      if (typeof s.playgroundSort === "string") this.playgroundSort = s.playgroundSort;
      if (this.view === "list") await this.load();
      else this.syncHash();
    },
    /** @param {string} id */
    closeTab(id) {
      const T = /** @type {any} */ (window).StudioTabs;
      if (!T) return;
      const tab = this.tabStore.tabs.find((/** @type {Tab} */ t) => t.id === id);
      if (tab && tab.dirty && !this.confirm(this.tr("This tab has unsaved changes. Close it anyway?"))) return;
      const r = T.close(this.tabStore, id);
      this.tabStore = r.store;
      if (r.error) this.toastError(r.error);
    },
    toggleSplit() {
      const T = /** @type {any} */ (window).StudioTabs;
      if (T) this.tabStore = T.setSplit(this.tabStore, !this.tabStore.split);
    },
    /** @param {string} app @returns {ModelDesc[]} */
    modelsForApp(app) {
      const q = this.sideFilter.toLowerCase().trim();
      return this.models.filter((m) => m.app === app && (!q || m.key.toLowerCase().includes(q)));
    },
    toggleSidebar() { this.sidebarCollapsed = !this.sidebarCollapsed; },
    /** @param {string} key */
    isPinned(key) { return this.pinnedModels.includes(key); },
    /** @param {string} key */
    togglePinModel(key) {
      this.pinnedModels = this.isPinned(key)
        ? this.pinnedModels.filter((k) => k !== key)
        : this.pinnedModels.concat([key]);
      try {
        const S = /** @type {any} */ (window).sessionStorage;
        if (S) S.setItem("studio.pins.v1", JSON.stringify(this.pinnedModels));
      } catch (e) { /* storage disabled: pins are session-only */ }
    },
    togglePalette() {
      const A = this.a11y();
      if (!this.paletteOpen && A) this.paletteReturnFocus = A.saveFocus();
      this.paletteOpen = !this.paletteOpen;
      this.helpOpen = false;
      if (this.paletteOpen) this.renderPalette();
      else if (A && this.paletteReturnFocus) {
        A.restoreFocus(this.paletteReturnFocus);
        this.paletteReturnFocus = null;
      }
    },
    renderPalette() {
      const P = /** @type {any} */ (window).StudioPalette;
      const body = /** @type {any} */ (this).$refs && /** @type {any} */ (this).$refs.paletteBody;
      if (!P || !body) return;
      body.replaceChildren();
      const el = P.render(P.commands(this.schema, { hasSavedViews: this.hasSavedViews }), {
        onRun: (/** @type {PaletteCommand} */ c) => {
          this.closePalette();
          switch (c.action) {
            case "open_model": void this.pick(c.arg || ""); break;
            case "new_row": this.newRow(); break;
            case "open_playground": void this.openPlayground(); break;
            case "open_er": void this.openEr(); break;
            case "open_migrations": void this.openMigrations(); break;
            case "open_audit": void this.openAudit(); break;
            case "toggle_theme": this.setTheme(this.themeChoice === "dark" ? "light" : "dark"); break;
            case "saved_views": this.viewsOpen = true; break;
          }
        },
        onClose: () => this.closePalette(),
      });
      body.appendChild(el);
      // x-show flips display on Alpine's next tick; focus only sticks once
      // the container is actually visible.
      /** @type {any} */ (this).$nextTick(() => {
        const input = el.querySelector(".palette-input");
        if (input) input.focus();
      });
    },
    closePalette() {
      this.paletteOpen = false;
      const A = this.a11y();
      if (A && this.paletteReturnFocus) {
        A.restoreFocus(this.paletteReturnFocus);
        this.paletteReturnFocus = null;
      }
    },
    /** @param {KeyboardEvent} ev Tab trap inside the palette dialog. */
    onPaletteKeydown(ev) {
      if (ev.key !== "Tab") return;
      const A = this.a11y();
      const root = /** @type {any} */ (this).$refs && /** @type {any} */ (this).$refs.paletteBody;
      if (A && root && A.trapFocus(root, ev)) ev.preventDefault();
    },
    toggleHelp() { this.helpOpen = !this.helpOpen; this.paletteOpen = false; },
    /** @param {number} i */
    goCrumb(i) {
      const b = this.breadcrumbs[i];
      if (!b) return;
      this.breadcrumbs = this.breadcrumbs.slice(0, i + 1);
      if (b.key) void this.pick(b.key); else void this.viewList();
    },
    /** Global keydown handler (wired in init). @param {KeyboardEvent} ev */
    onKeydown(ev) {
      const Sh = /** @type {any} */ (window).StudioShortcuts;
      if (!Sh) return;
      if (Sh.ignoreTyping(ev.target)) {
        if (ev.key === "Escape" && ev.target && /** @type {any} */ (ev.target).blur) {
          /** @type {any} */ (ev.target).blur();
        }
        return;
      }
      const r = Sh.match(ev, Sh.defaults(), this.pendingShortcut);
      this.pendingShortcut = r.pending;
      if (!r.action) return;
      switch (r.action) {
        case "palette": this.togglePalette(); break;
        case "search": { const el = /** @type {HTMLElement | null} */ (document.querySelector(".bar input")); if (el) el.focus(); break; }
        case "down": this.moveSelection(1); break;
        case "up": this.moveSelection(-1); break;
        case "open": {
          const pk = Object.keys(this.selectedPks)[0];
          const row = this.rows.find((x) => String(x._pk) === pk);
          if (row) void this.openRow(row);
          break;
        }
        case "close": if (this.paletteOpen) this.closePalette(); else if (this.helpOpen) this.helpOpen = false; else void this.back(); break;
        case "models": this.sideFilter = ""; this.sidebarCollapsed = false; break;
        case "help": this.toggleHelp(); break;
      }
    },
    /** @param {number} delta */
    moveSelection(delta) {
      if (!this.rows.length) return;
      const keys = this.rows.map((r) => String(r._pk));
      const current = keys.findIndex((k) => !!this.selectedPks[k]);
      const next = Math.max(0, Math.min(keys.length - 1, (current < 0 ? (delta > 0 ? 0 : keys.length - 1) : current + delta)));
      this.selectedPks = { [keys[next]]: true };
    },

    // ---- browser dialogs (overridable in tests, never blocked by CSP)
    /** @param {string} message @returns {boolean} */
    confirm(message) {
      return typeof window.confirm === "function" ? window.confirm(message) : true;
    },
    /** @param {string} message @returns {string | null} */
    prompt(message) {
      return typeof window.prompt === "function" ? window.prompt(message) : null;
    },

    // ---- theme
    get prefersDark() {
      try {
        return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      } catch (e) {
        return false;
      }
    },
    /** @param {string} choice */
    setTheme(choice) {
      const T = /** @type {ThemeAPI} */ (/** @type {any} */ (window).StudioTheme);
      const next = T ? T.normalize(choice) : "system";
      this.themeChoice = next;
      if (T) {
        T.save(next);
        T.apply(document, next);
      }
    },

    // ---- i18n (v0.9.0)
    /** @param {string} key @param {Record<string,any>} [vars] */
    tr(key, vars) {
      const I = /** @type {I18nAPI|undefined} */ (/** @type {any} */ (window).StudioI18n);
      return I ? I.t(key, vars) : key;
    },
    /** @param {string} value */
    setLocale(value) {
      const I = /** @type {I18nAPI|undefined} */ (/** @type {any} */ (window).StudioI18n);
      if (!I || !I.save(value)) return;
      this.locale = I.locale();
      I.apply(document);
      this.pluginTitle = this.tr("nav.plugins");
    },

    // ---- helpers
    /** @param {string} key */
    sideClass(key) { return key === this.current ? "on" : ""; },
    /** @param {string} name */
    viewClass(name) { return this.view === name ? "on" : ""; },
    /** @param {string} c */
    ariaSort(c) {
      if (this.sort === c) return "ascending";
      if (this.sort === "-" + c) return "descending";
      return "none";
    },
    /** @param {string} c */
    head(c) {
      if (this.sort === c) return this.tr("list.sortAsc", { col: c });
      if (this.sort === "-" + c) return this.tr("list.sortDesc", { col: c });
      return c;
    },
    /**
     * @param {Row} row
     * @param {string} c
     */
    cell(row, c) {
      const v = row[c];
      return v === null ? this.tr("list.null") : typeof v === "object" ? JSON.stringify(v) : String(v);
    },
    /**
     * CSP-safe template helpers: Alpine's expression scope has no `String`
     * or `JSON` globals, so templates call these component methods instead.
     * @param {any} pk
     */
    pkKey(pk) { return String(pk); },
    /** @param {any} v */
    show(v) { return JSON.stringify(v); },
    /** @param {Relation} r */
    relLabel(r) { return this.tr("detail.relation", { name: r.name, type: r.type }); },
    /** @param {string} key */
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
      if (!ids.length) { this.toastError(this.tr("No rows selected")); return Promise.resolve(); }
      if (ids.length > this.maxBulk) {
        this.toastError(this.tr("Cannot delete {n} rows (max {max})", { n: ids.length, max: this.maxBulk }));
        return Promise.resolve();
      }
      if (!this.confirm(`Delete ${ids.length} row(s)?`)) return Promise.resolve();
      return this.guard(async () => {
        const res = await this.api("models/" + this.current + "/bulk-delete", "POST", { ids });
        this.toastSuccess(this.tr("Deleted {n} row(s)", { n: res.deleted }));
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
    /**
     * @param {string} name
     * @param {unknown} value
     */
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
      } else if (this.applyJson()) {
        this.formMode = "widgets";
        this.renderWidgets();
      }
    },
    /**
     * Parse the JSON textarea into `formValues`.
     * Returns false (and toasts) when the text is not an object, so callers
     * can abort before writing anything to the server.
     * @returns {boolean}
     */
    applyJson() {
      let parsed;
      try {
        parsed = JSON.parse(this.json);
      } catch (e) {
        this.toastError(this.tr("Invalid JSON: {msg}", { msg: e instanceof Error ? e.message : String(e) }));
        return false;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        this.toastError(this.tr("Invalid JSON: expected an object"));
        return false;
      }
      this.formValues = parsed;
      return true;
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
    /** @param {number} i */
    removeFilter(i) { this.filters.splice(i, 1); this.page = 1; return this.load(); },
    clearFilters() { this.filters = []; this.page = 1; return this.load(); },
    /** @param {FilterPredicate} f */
    chipLabel(f) {
      const SF = /** @type {FiltersAPI} */ (/** @type {any} */ (window).StudioFilters);
      return SF ? SF.label(f) : f.field + " " + f.op;
    },

    // ---- actions
    /** Apply the current location.hash to the view state. */
    applyHash() {
      const H = /** @type {any} */ (window).StudioStateHash;
      if (!H) return;
      const parts = H.decode(window.location.hash);
      if (parts.m) this.current = parts.m;
      if (parts.v) this.view = parts.v;
      if (parts.q) this.search = parts.q;
      if (parts.s) this.sort = parts.s;
      if (parts.p) this.page = Number(parts.p) || 1;
    },
    /** Write the current view state into the URL hash (no row data). */
    syncHash() {
      // Keep the active tab in lock-step with the visible view. This is the
      // single choke point every model/view change already flows through.
      this.syncActiveTab();
      const H = /** @type {any} */ (window).StudioStateHash;
      if (!H) return;
      const hash = H.encode(H.fromState({
        model: this.current, view: this.view, search: this.search,
        sort: this.sort, page: this.page, cols: this.cols, filters: this.filters,
        connection: this.connection,
      }));
      try {
        if (window.location.hash.slice(1) !== hash) window.location.hash = hash;
      } catch (e) { /* non-browser or locked location */ }
    },

    async init() {
      try {
        const s = await this.api("schema");
        this.schema = s;
        this.models = s ? s.models : [];
        this.connections = (s && s.connections) || [];
        const I = /** @type {I18nAPI|undefined} */ (/** @type {any} */ (window).StudioI18n);
        if (I) {
          // An explicit browser choice wins; otherwise the host's schema
          // default decides the first language shown.
          var saved = null;
          try { saved = window.localStorage && window.localStorage.getItem(I.STORAGE_KEY); }
          catch (e) { saved = null; }
          if (saved) I.load(); else I.setLocale((s && s.locale) || "en");
          this.locale = I.locale();
          I.apply(document);
          this.pluginTitle = this.tr("nav.plugins");
        }
        const V = /** @type {ViewsAPI} */ (/** @type {any} */ (window).StudioViews);
        this.savedViews = V ? V.load() : {};
        this.initQueryHistory();
        const T = /** @type {ThemeAPI} */ (/** @type {any} */ (window).StudioTheme);
        this.themeChoice = T ? T.load() : "system";
        try {
          const S = /** @type {any} */ (window).sessionStorage;
          if (S) this.pinnedModels = JSON.parse(S.getItem("studio.pins.v1") || "[]");
        } catch (e) { this.pinnedModels = []; }
        const TB = /** @type {any} */ (window).StudioTabs;
        if (TB) this.tabStore = TB.load(/** @type {any} */ (window).sessionStorage);
        document.addEventListener("keydown", (ev) => this.onKeydown(ev));
        window.addEventListener("hashchange", () => this.applyHash());
        this.applyHash();
        if (this.models.length && !this.current) await this.pick(this.models[0].key);
        if (TB && !this.tabStore.tabs.length) this.newTabWith({ view: "list", model: this.current });
      } catch (e) {
        this.toastError(e instanceof Error ? e.message : String(e));
      }
    },
    /** @param {string} key */
    async pick(key) {
      this.current = key; this.page = 1; this.search = ""; this.sort = "";
      this.filters = []; this.selectedPks = {}; this.view = "list";
      this.resetCols();
      await this.load();
    },
    async load() {
      const started = Date.now();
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
        this.lastRequestMs = Date.now() - started;
        this.syncHash();
      });
    },
    doSearch() { this.page = 1; return this.load(); },
    /** @param {string} c */
    sortBy(c) { this.sort = this.sort === c ? "-" + c : c; return this.load(); },
    prev() { this.page -= 1; return this.load(); },
    next() { this.page += 1; return this.load(); },
    back() { this.closeDrawer(); return this.load(); },

    newRow() {
      const m = this.model(this.current);
      if (!m) return;
      this.rememberDrawerFocus();
      /** @type {Record<string,any>} */
      const blank = {};
      for (const f of m.fields) if (!f.readonly) blank[f.name] = null;
      this.pk = null; this.formValues = blank;
      this.drawerSnapshot = JSON.parse(JSON.stringify(blank));
      this.json = JSON.stringify(blank, null, 2);
      this.formMode = "widgets"; this.resetRel(m); this.view = "detail";
      this.setFormFields();
      /** @type {any} */ (this).$nextTick(() => { this.renderWidgets(); this.focusDrawer(); });
    },
    /** @param {Row} row */
    async openRow(row) {
      this.rememberDrawerFocus();
      await this.guard(async () => {
        const rec = await this.api("models/" + this.current + "/" + enc(row._pk));
        this.pk = row._pk; this.formValues = rec;
        this.drawerSnapshot = JSON.parse(JSON.stringify(rec));
        this.json = JSON.stringify(rec, null, 2);
        this.formMode = "widgets";
        const m = this.model(this.current);
        if (m) this.resetRel(m);
        this.view = "detail"; this.setFormFields();
        this.breadcrumbs = [
          { label: this.current, key: this.current },
          { label: String(row._pk), key: this.current },
        ];
        this.syncHash();
        /** @type {any} */ (this).$nextTick(() => { this.renderWidgets(); this.focusDrawer(); });
      });
    },
    /** @param {ModelDesc} m */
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
        if (this.formMode === "json" && !this.applyJson()) return;
        if (this.pk === null) {
          await this.api("models/" + this.current, "POST", this.payload());
          this.toastSuccess(this.tr("Created"));
        } else {
          await this.api("models/" + this.current + "/" + enc(this.pk), "PATCH", this.payload());
          this.toastSuccess(this.tr("Saved"));
        }
        this.restoreDrawerFocus();
        this.view = "list"; await this.load();
      });
    },
    remove() {
      return this.guard(async () => {
        if (!this.confirm(this.tr("Delete this row?"))) return;
        await this.api("models/" + this.current + "/" + enc(this.pk), "DELETE");
        this.toastSuccess(this.tr("Deleted"));
        this.restoreDrawerFocus();
        this.view = "list"; await this.load();
      });
    },
    /** @param {{ name: string, type: string, model: string }} r */
    showRel(r) {
      return this.guard(async () => {
        const d = await this.api("models/" + this.current + "/" + enc(this.pk) + "/" + r.name);
        this.relName = r.name; this.relType = r.type; this.relModel = r.model;
        const rm = this.model(r.model);
        this.relCols = rm ? rm.list_display : [];
        this.relRows = d.items; this.hasRel = true;
      });
    },
    /** @param {Row} it */
    openRelated(it) { this.current = this.relModel; return this.openRow(it); },

    /** @param {"add"|"remove"} mode */
    openM2mPicker(mode) {
      const P = /** @type {PickerAPI} */ (/** @type {any} */ (window).StudioPicker);
      if (!P) { this.toastError(this.tr("pickers.js not loaded")); return; }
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
        this.toastSuccess(this.tr(mode === "add" ? "Added {n}" : "Removed {n}", { n: pks.length }));
        await this.showRel({ name: this.relName, type: /** @type {any} */ (this.relType), model: this.relModel });
      });
    },

    // ---- v0.5.0 staged saves (program G2)
    /** @returns {PendingAPI|undefined} */
    pending() {
      return /** @type {PendingAPI|undefined} */ (/** @type {any} */ (window).StudioPending);
    },
    /** @returns {InlineEditAPI|undefined} */
    ie() {
      return /** @type {InlineEditAPI|undefined} */ (/** @type {any} */ (window).StudioInlineEdit);
    },
    /** @returns {A11yAPI|undefined} */
    a11y() {
      return /** @type {A11yAPI|undefined} */ (/** @type {any} */ (window).StudioA11y);
    },

    // ---- v0.5.0 detail drawer (program D)
    /** Remember the element to return focus to when the drawer closes. */
    rememberDrawerFocus() {
      const A = this.a11y();
      this.drawerReturnFocus = A ? A.saveFocus() : (/** @type {any} */ (document).activeElement || null);
    },
    restoreDrawerFocus() {
      const A = this.a11y();
      if (A && A.restoreFocus(this.drawerReturnFocus)) {
        this.drawerReturnFocus = null;
      } else if (this.drawerReturnFocus) {
        this.drawerReturnFocus = null;
      }
    },
    /** Focus the first control in the drawer once its form is rendered. */
    focusDrawer() {
      const A = this.a11y();
      const root = /** @type {any} */ (this).$refs && /** @type {any} */ (this).$refs.drawer;
      if (!A || !root) return;
      const items = A.focusable(root);
      if (items.length) items[0].focus();
    },
    /** @param {KeyboardEvent} ev */
    onDrawerKeydown(ev) {
      if (!this.isDetail) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.closeDrawer();
        return;
      }
      const A = this.a11y();
      const root = /** @type {any} */ (this).$refs && /** @type {any} */ (this).$refs.drawer;
      if (A && root && A.trapFocus(root, ev)) ev.preventDefault();
    },
    closeDrawer() {
      if (this.drawerDirty && !this.confirm(this.tr("This row has unsaved changes. Leave it anyway?"))) return;
      this.restoreDrawerFocus();
      this.view = "list";
      this.hasRel = false;
      this.breadcrumbs = [];
      this.inline = { active: null, last: null };
      this.syncHash();
    },

    // ---- v0.5.0 inline cell editing (program D)
    /** @param {Row} row @param {string} col @param {any} ev */
    beginInline(row, col, ev) {
      if (!this.canWrite || !ev) return;
      const m = this.model(this.current);
      if (!m) return;
      const field = m.fields.find((/** @type {Field} */ f) => f.name === col);
      if (!field || field.readonly || field.pk) return;
      const IE = this.ie();
      if (!IE) return;
      const td = ev.currentTarget || ev.target;
      if (!td || typeof td.querySelector !== "function") return;
      // One active editor at a time: close any prior one without committing.
      this.finishInlineDom(/** @type {HTMLElement} */ (td));
      this.inline = IE.begin(this.inline, { model: this.current, pk: row._pk, col, value: row[col] });
      const SW = /** @type {WidgetsAPI|undefined} */ (/** @type {any} */ (window).StudioWidgets);
      if (!SW) return;
      /** @type {any} */
      const fieldCfg = Object.assign({}, field, { readonly: false });
      const wrap = document.createElement("div");
      wrap.className = "inline-edit";
      wrap.appendChild(SW.renderField(fieldCfg, row[col], (/** @type {string} */ _n, /** @type {any} */ v) => {
        this.inline = IE.change(this.inline, v);
      }));
      td.appendChild(wrap);
      const span = td.querySelector(":scope > span");
      if (span) span.classList.add("inline-hidden");
      const first = /** @type {HTMLElement|null} */ (wrap.querySelector("input,select,textarea,button"));
      if (first) {
        first.focus();
        first.addEventListener("keydown", (/** @type {KeyboardEvent} */ e) => {
          if (e.key === "Enter") { e.preventDefault(); this.commitInline(td); }
          else if (e.key === "Escape") { e.preventDefault(); this.cancelInline(td); }
        });
      }
    },
    /** @param {HTMLElement} td */
    finishInlineDom(td) {
      const wrap = td.querySelector && td.querySelector(".inline-edit");
      if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      const span = td.querySelector && td.querySelector(":scope > span");
      if (span) span.classList.remove("inline-hidden");
    },
    /** @param {HTMLElement} td */
    commitInline(td) {
      const IE = this.ie();
      if (!IE) return;
      const r = IE.commit(this.inline);
      this.inline = r.state;
      this.finishInlineDom(td);
      if (!r.changed) { this.toastSuccess(this.tr("No change")); return; }
      const P = this.pending();
      if (P) {
        this.pendingStore = P.stage(this.pendingStore, r.spec).store;
        this.syncPendingDirty();
      }
      this.toastSuccess(this.tr("Cell change staged"));
    },
    /** @param {HTMLElement} td */
    cancelInline(td) {
      const IE = this.ie();
      if (!IE) return;
      this.inline = IE.cancel(this.inline);
      this.finishInlineDom(td);
      this.restoreDrawerFocus();
    },
    undoInline() {
      const IE = this.ie();
      if (!IE) return;
      const u = IE.undo(this.inline);
      this.inline = u.state;
      if (!u.spec) return;
      const P = this.pending();
      if (P) {
        this.pendingStore = P.stage(this.pendingStore, u.spec).store;
        this.syncPendingDirty();
      }
      this.toastSuccess(this.tr("Undid last cell edit"));
    },

    // ---- v0.5.0 Copy-as menu + JSON tree (program D)
    /** @param {string|number} pk */
    toggleCopyMenu(pk) {
      this.copyMenuPk = String(pk) === String(this.copyMenuPk) ? null : String(pk);
    },
    closeCopyMenu() { this.copyMenuPk = null; },
    /** @returns {CopyAsAPI|undefined} */
    copyAs() {
      return /** @type {CopyAsAPI|undefined} */ (/** @type {any} */ (window).StudioCopyAs);
    },
    /**
     * @param {"json"|"create"|"csv"} kind
     * @param {Row} row
     */
    copyRow(kind, row) {
      const C = this.copyAs();
      if (!C) return;
      let text;
      if (kind === "json") text = C.json(row);
      else if (kind === "create") text = C.createSnippet(this.model(this.current), row);
      else text = C.csvLine(row, this.cols.length ? this.cols : this.allCols);
      const label = kind === "json" ? "JSON" : kind === "create" ? "create() snippet" : "CSV line";
      C.write(text).then((/** @type {boolean} */ ok) => {
        this.toastSuccess(this.tr(ok ? "Copied {label}" : "Copy failed", { label: label }));
      });
      this.closeCopyMenu();
    },
    toggleJsonTree() {
      this.jsonTreeOpen = !this.jsonTreeOpen;
      if (this.jsonTreeOpen) /** @type {any} */ (this).$nextTick(() => this.renderJsonTree());
    },
    /** @param {string} text */
    applyJsonTree(text) {
      const J = /** @type {JsonViewAPI|undefined} */ (/** @type {any} */ (window).StudioJsonView);
      if (!J) return;
      const r = J.validate(text);
      if (!r.ok) { this.toastError(this.tr("Invalid JSON: {msg}", { msg: r.error || "" })); return; }
      this.formValues = r.value || {};
      this.json = JSON.stringify(this.formValues, null, 2);
      this.toastSuccess(this.tr("JSON applied"));
    },
    renderJsonTree() {
      const J = /** @type {JsonViewAPI|undefined} */ (/** @type {any} */ (window).StudioJsonView);
      const root = /** @type {any} */ (this).$refs && /** @type {any} */ (this).$refs.jsonTreeBody;
      if (!J || !root) return;
      root.replaceChildren();
      root.appendChild(J.render(this.formValues, { rootLabel: this.current || "row" }));
    },
    stageSave() {
      const P = this.pending();
      if (!P || this.readOnly) return;
      if (this.formMode === "json" && !this.applyJson()) return;
      if (!this.model(this.current)) return;
      /** @type {any} */
      const spec = this.pk === null
        ? { op: "create", model: this.current, data: this.payload() }
        : { op: "update", model: this.current, pk: this.pk, data: this.payload(), before: this.formValues };
      this.pendingStore = P.stage(this.pendingStore, spec).store;
      this.pendingOpen = true;
      this.syncPendingDirty();
      this.toastSuccess(this.tr("Change staged"));
    },
    stageDelete() {
      const P = this.pending();
      if (!P || !this.canDelete) return;
      if (!this.confirm(this.tr("Stage deletion of this row?"))) return;
      this.pendingStore = P.stage(this.pendingStore, {
        op: "delete", model: this.current, pk: this.pk, before: this.formValues,
      }).store;
      this.pendingOpen = true;
      this.syncPendingDirty();
      this.toastSuccess(this.tr("Deletion staged"));
    },
    /** @param {"add"|"remove"} mode @param {string[]} pks */
    stageM2m(mode, pks) {
      const P = this.pending();
      if (!P || !pks.length) return;
      this.pendingStore = P.stage(this.pendingStore, {
        op: mode === "add" ? "m2m_add" : "m2m_remove",
        model: this.current, pk: this.pk, rel: this.relName, ids: pks,
      }).store;
      this.pendingOpen = true;
      this.syncPendingDirty();
      this.toastSuccess(this.tr("{n} relation change(s) staged", { n: pks.length }));
    },
    async saveAll() {
      const P = this.pending();
      if (!P || !this.pendingDirty) return;
      await this.guard(async () => {
        const body = P.requestBody(this.pendingStore, this.connection);
        await this.api("batch", "POST", body);
        this.pendingStore = P.discardAll(this.pendingStore);
        this.syncPendingDirty();
        this.pendingOpen = false;
        this.toastSuccess(this.tr("Saved all staged changes"));
        await this.load();
      });
    },
    discardAllPending() {
      const P = this.pending();
      if (!P) return;
      this.pendingStore = P.discardAll(this.pendingStore);
      this.syncPendingDirty();
      this.toastSuccess(this.tr("Discarded all staged changes"));
    },
    /** @param {string} id */
    removePending(id) {
      const P = this.pending();
      if (!P) return;
      this.pendingStore = P.discard(this.pendingStore, id);
      this.syncPendingDirty();
    },
    undoPending() {
      const P = this.pending();
      if (!P) return;
      this.pendingStore = P.undo(this.pendingStore);
      this.syncPendingDirty();
    },
    /** @param {PendingChange} change @returns {DiffEntry[]} */
    pendingDiff(change) {
      const P = this.pending();
      return P ? P.diff(change) : [];
    },
    togglePending() { this.pendingOpen = !this.pendingOpen; },
    // ---- v0.5.0 optional AI filter (program G3)
    toggleAi() { this.aiOpen = !this.aiOpen; },
    /** @param {any} f @returns {string} */
    aiChipLabel(f) {
      const A = /** @type {any} */ (window).StudioAI;
      return A ? A.label(f) : String(f.field || "");
    },
    /** @param {number} i */
    removeAiChip(i) { this.aiFilters.splice(i, 1); },
    runAi() {
      return this.guard(async () => {
        this.aiError = "";
        const data = await this.api("ai/filter", "POST", { model: this.current, text: this.aiText });
        // Results are staged for review only — never applied here.
        this.aiFilters = Array.isArray(data.filters) ? data.filters : [];
      });
    },
    applyAi() {
      if (!this.aiFilters.length) return;
      this.filters = this.aiFilters.slice();
      this.aiFilters = [];
      this.page = 1;
      return this.load();
    },
    syncPendingDirty() {
      const T = /** @type {any} */ (window).StudioTabs;
      if (!T || !this.tabStore.activeId) return;
      this.tabStore = T.setDirty(this.tabStore, this.tabStore.activeId, this.pendingDirty);
    },

    // ---- v0.3.0 panels
    async viewList() {
      if (!this.current && this.models.length) this.current = this.models[0].key;
      this.view = "list";
      await this.load();
    },

    /** v0.9.0 — open the declarative plugin panel. */
    viewPlugin() {
      this.view = "plugin";
      this.pluginText = "";
      this.pluginError = "";
      this.syncHash();
    },

    /**
     * Invoke one plugin action. The response is inserted with `x-text`, never
     * as HTML, so a plugin cannot inject markup into the shell.
     * @param {{plugin:string,id:string,label:string,path:string}} a
     */
    async runPluginAction(a) {
      this.pluginTitle = a.label;
      this.pluginText = "";
      this.pluginError = "";
      try {
        const url = base + "api/v1/plugins/" + enc(a.plugin) + a.path;
        const res = await fetch(url, { method: "GET", headers: { "x-requested-with": "studio" } });
        let text = "";
        if (typeof res.text === "function") text = await res.text();
        else text = JSON.stringify(await res.json().catch(() => ({})));
        if (!res.ok) {
          let message = res.statusText || "Plugin request failed";
          try {
            const parsed = JSON.parse(text);
            if (parsed && parsed.error && parsed.error.message) message = parsed.error.message;
          } catch (e) { /* plain-text error body */ }
          throw new Error(message);
        }
        this.pluginText = text;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.pluginError = msg;
        this.toastError(msg);
      }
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
      const started = Date.now();
      try {
        const result = await this.api("query/preview", "POST", {
          model: this.playgroundModel || this.current,
          filters: filters,
          search: this.playgroundSearch || null,
          sort: this.playgroundSort || null,
          limit: parseInt(String(this.playgroundLimit || "50"), 10),
        });
        this.playgroundMs = Date.now() - started;
        const container = /** @type {any} */ (this).$refs.playgroundBody;
        if (container) {
          container.innerHTML = "";
          const P = /** @type {PlaygroundAPI} */ (/** @type {any} */ (window).StudioPlayground);
          if (P) container.appendChild(P.render(result));
        }
        const H = this.queryHistory();
        if (H) {
          this.playgroundHistory = H.create(/** @type {any} */ (window).localStorage).add({
            model: this.playgroundModel || this.current, filters: filters,
            search: this.playgroundSearch, sort: this.playgroundSort, limit: this.playgroundLimit,
          });
        }
      } catch (e) {
        this.playgroundError = e instanceof Error ? e.message : String(e);
      }
    },

    // ---- v0.5.0 playground polish (program D)
    /** @returns {QueryHistoryFactory|undefined} */
    queryHistory() {
      return /** @type {QueryHistoryFactory|undefined} */ (/** @type {any} */ (window).StudioQueryHistory);
    },
    initQueryHistory() {
      const H = this.queryHistory();
      if (H) this.playgroundHistory = H.create(/** @type {any} */ (window).localStorage).list();
    },
    toggleQueryHistory() {
      this.queryHistoryOpen = !this.queryHistoryOpen;
      if (this.queryHistoryOpen) this.initQueryHistory();
    },
    /** @param {number} i */
    loadHistoryQuery(i) {
      const h = this.playgroundHistory[i];
      if (!h) return;
      this.playgroundModel = h.model;
      this.playgroundFilters = JSON.stringify(h.filters || []);
      this.playgroundSearch = h.search || "";
      this.playgroundSort = h.sort || "";
      this.playgroundLimit = h.limit || 50;
      this.queryHistoryOpen = false;
      return this.runPlayground();
    },
    clearQueryHistory() {
      const H = this.queryHistory();
      if (!H) return;
      this.playgroundHistory = H.create(/** @type {any} */ (window).localStorage).clear();
      this.toastSuccess(this.tr("Query history cleared"));
    },
    /** Apply the current playground query to the list view. */
    openInList() {
      let filters;
      try { filters = JSON.parse(this.playgroundFilters || "[]"); }
      catch (e) { this.toastError(this.tr("Invalid filter JSON")); return; }
      this.current = this.playgroundModel || this.current;
      this.filters = Array.isArray(filters) ? filters.slice() : [];
      this.search = this.playgroundSearch || "";
      this.sort = this.playgroundSort || "";
      this.limit = parseInt(String(this.playgroundLimit || "50"), 10) || 25;
      this.page = 1;
      this.selectedPks = {};
      this.queryHistoryOpen = false;
      return this.viewList();
    },
    async openEr() {
      this.view = "er";
      await this.guard(async () => {
        const [schema, result] = await Promise.all([
          this.api("schema"),
          this.api("er"),
        ]);
        const container = /** @type {any} */ (this).$refs.erBody;
        if (container) {
          container.replaceChildren();
          const E = /** @type {ErAPI} */ (/** @type {any} */ (window).StudioEr);
          if (E) {
            container.appendChild(E.render(schema, {
              mermaid: result.mermaid || null,
              onOpen: (key) => { this.current = key; void this.pick(key); },
            }));
          }
        }
      });
    },

    async openMigrations() {
      this.view = "migrations";
      await this.guard(async () => {
        const [info, pending] = await Promise.all([
          this.api("migrations"),
          this.api("migrations/pending"),
        ]);
        const container = /** @type {any} */ (this).$refs.migrationsBody;
        if (container) {
          container.replaceChildren();
          const M = /** @type {MigrationsAPI} */ (/** @type {any} */ (window).StudioMigrations);
          if (M) container.appendChild(M.render(info, pending));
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
      if (!this.current) { this.toastError(this.tr("No model selected")); return; }
      const name = (this.prompt(this.tr("Save view as (existing names overwrite):")) || "").trim();
      if (!name) return;
      const V = /** @type {ViewsAPI} */ (/** @type {any} */ (window).StudioViews);
      if (!V) { this.toastError(this.tr("views.js not loaded")); return; }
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
      this.toastSuccess(this.tr("Saved view: {name}", { name: name }));
    },
    /** @param {string} name */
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
    /** @param {string} name */
    deleteView(name) {
      const V = /** @type {ViewsAPI} */ (/** @type {any} */ (window).StudioViews);
      if (!V) return;
      V.remove(name);
      this.savedViews = V.load();
      this.toastSuccess(this.tr("Deleted view: {name}", { name: name }));
    },
  }));
});
