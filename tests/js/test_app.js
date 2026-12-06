"use strict";

/**
 * app.js — the Alpine component's state machine, tested without Alpine.
 *
 * The component registers itself on `alpine:init` via the CSP build's
 * `Alpine.data(name, factory)`. We capture the factory, call it to get a plain
 * object, and drive it with a fake `fetch`. That tests the logic that actually
 * matters (request shape, state transitions, guards) without a DOM.
 */

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const STATIC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static");

const SCHEMA = {
  read_only: false,
  models: [
    {
      key: "models.Author", app: "models", name: "Author", table: "authors", pk: "id",
      fields: [
        { name: "id", kind: "int", pk: true, null: false, readonly: true },
        { name: "name", kind: "string", pk: false, null: false, readonly: false },
        { name: "age", kind: "int", pk: false, null: true, readonly: false },
      ],
      relations: [{ name: "books", type: "backward_fk", model: "models.Book" }],
      list_display: ["id", "name"], search_fields: ["name"], filter_paths: {},
    },
    {
      key: "models.Book", app: "models", name: "Book", table: "books", pk: "id",
      fields: [{ name: "id", kind: "int", pk: true, null: false, readonly: true }],
      relations: [], list_display: ["id"], search_fields: [], filter_paths: {},
    },
  ],
  connections: ["default", "replica"],
  limits: { default_page_size: 25, max_page_size: 200, max_bulk: 3 },
};

const PAGE = { items: [{ _pk: 1, id: 1, name: "Ann" }], total: 1, page: 1, limit: 25 };

/** Record every call, and answer from a routing table. */
function makeFetch(routes) {
  const calls = [];
  const fn = (url, init) => {
    calls.push({ url: String(url), method: (init && init.method) || "GET", init: init || {} });
    const body = init && init.body ? JSON.parse(init.body) : undefined;
    for (const [prefix, handler] of routes) {
      // The UI now calls /api/v1/...; the fixture table still uses the
      // shorter /api/... prefixes. Normalise for matching only.
      const matchUrl = String(url).replace("/api/v1/", "/api/");
      if (matchUrl.includes(prefix)) {
        const out = typeof handler === "function" ? handler(body, url) : handler;
        if (out === "reject") return Promise.reject(new Error("network down"));
        return Promise.resolve({
          ok: !out.status || out.status < 400,
          status: out.status || 200,
          statusText: out.statusText || "OK",
          json: () => Promise.resolve(out.body === undefined ? out : out.body),
        });
      }
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(PAGE) });
  };
  fn.calls = calls;
  return fn;
}

/**
 * Load app.js with a stub Alpine and fake browser globals.
 * @param {{fetch?: Function, storage?: "ok"|"throw", theme?: string}} [opts]
 */
function loadApp(opts) {
  const o = opts || {};
  /** @type {Record<string, Function>} */
  const components = {};
  const listeners = {};
  const toasts = [];
  const store = new Map();
  if (o.theme) store.set("studio.theme.v1", o.theme);
  const localStorage = {
    getItem(k) {
      if (o.storage === "throw") throw new Error("SecurityError");
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      if (o.storage === "throw") throw new Error("QuotaExceededError");
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
  };
  const win = {
    localStorage,
    matchMedia: () => ({ matches: false }),
    StudioToasts: {
      error: (m) => toasts.push(["error", m]),
      success: (m) => toasts.push(["success", m]),
      info: (m) => toasts.push(["info", m]),
    },
    StudioFilters: {
      opsForField: () => ["eq", "gte"],
      normalizeValue: (_f, _op, v) => v,
      label: (f) => f.field + " " + f.op + " " + String(f.value),
      validate: (f, op, v) => (v === "" ? "value required" : null),
    },
    StudioViews: {
      load: () => ({}),
      save: () => {},
      remove: () => {},
      serialize: (s) => Object.assign({ model: s.current }, s),
    },
    StudioWidgets: { renderField: () => ({ nodeType: 1 }) },
    StudioPicker: { request: () => {} },
    StudioPlayground: { render: () => ({}) },
    StudioEr: { render: () => ({}) },
    StudioMigrations: { render: () => ({}) },
    StudioAudit: { render: () => ({}) },
    StudioTheme: {
      KEY: "studio.theme.v1",
      CHOICES: ["light", "dark", "system"],
      normalize: (v) => (["light", "dark", "system"].includes(v) ? v : "system"),
      resolve: (c, d) => (c === "system" ? (d ? "dark" : "light") : c),
      attributeFor: (c) => (c === "system" ? null : c),
      next: (c) => ({ light: "dark", dark: "system", system: "light" })[c],
      load: () => (store.get("studio.theme.v1") || "system"),
      save: (v) => store.set("studio.theme.v1", v),
      apply: (doc, v) => {
        win.__applied = v;
      },
    },
    document: {
      activeElement: null,
      addEventListener: (name, fn) => {
        (listeners[name] = listeners[name] || []).push(fn);
      },
      createElement: (tag) => ({
        tagName: String(tag).toUpperCase(), className: "", children: [],
        appendChild(c) { this.children.push(c); return c; },
        addEventListener() {}, setAttribute() {}, focus() {},
        querySelector() { return null; }, classList: { add() {}, remove() {} },
      }),
    },
    location: { pathname: "/studio/", hash: "" },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
    },
    addEventListener: (name, fn) => { (listeners[name] = listeners[name] || []).push(fn); },
    StudioTabs: {
      load: () => ({ tabs: [], activeId: null, split: false, cap: 12, error: null }),
      add: (st, state) => ({
        store: { ...st, tabs: [...st.tabs, { id: "t1", title: "T", state, pinned: false, pane: 0, dirty: false }], activeId: "t1" },
        tab: { id: "t1", title: "T", state, pinned: false, pane: 0, dirty: false },
        error: null,
      }),
      activate: (st) => st,
      close: (st) => ({ store: st, error: null }),
      setSplit: (st, on) => ({ ...st, split: on }),
      setDirty: (st, id, dirty) => ({
        ...st,
        tabs: st.tabs.map((t) => (t.id === id ? { ...t, dirty: !!dirty } : t)),
      }),
    },
    StudioStateHash: {
      decode: () => ({}),
      encode: () => "",
      fromState: () => ({}),
    },
    StudioShortcuts: {
      ignoreTyping: () => false,
      match: () => ({ action: null, pending: null }),
      defaults: () => [],
    },
    StudioPalette: { commands: () => [], render: () => ({ querySelector: () => null }) },
    Alpine: {
      data: (name, factory) => {
        components[name] = factory;
      },
    },
    prompt: () => "my view",
    confirm: () => true,
  };
  win.window = win;
  const ctx = {
    window: win,
    document: win.document,
    localStorage,
    location: win.location,
    console,
    fetch: o.fetch || makeFetch([]),
    URLSearchParams,
    JSON,
    Promise,
    Math,
    Object,
    String,
    Number,
    Array,
    Date,
    Error,
    alert: () => {},
  };
  vm.createContext(ctx);
  // v0.9.0: i18n runtime + both locales load before app.js in the real page.
  for (const name of ["i18n.js", "i18n.en.js", "i18n.zh-CN.js"]) {
    vm.runInContext(fs.readFileSync(path.join(STATIC, name), "utf8"), ctx, { filename: name });
  }
  // pending.js attaches itself to window; load the real module so staged-save
  // tests exercise the shipping store, not a stub.
  vm.runInContext(fs.readFileSync(path.join(STATIC, "pending.js"), "utf8"), ctx,
    { filename: "pending.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "ai.js"), "utf8"), ctx,
    { filename: "ai.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "a11y.js"), "utf8"), ctx,
    { filename: "a11y.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "inline-edit.js"), "utf8"), ctx,
    { filename: "inline-edit.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "copy-as.js"), "utf8"), ctx,
    { filename: "copy-as.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "json-view.js"), "utf8"), ctx,
    { filename: "json-view.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "query-history.js"), "utf8"), ctx,
    { filename: "query-history.js" });
  win.StudioCopyAs.write = (t) => { toasts.push(["copy", t]); return Promise.resolve(true); };
  vm.runInContext(fs.readFileSync(path.join(STATIC, "app.js"), "utf8"), ctx, { filename: "app.js" });
  for (const fn of listeners["alpine:init"] || []) fn();
  assert.ok(components.studio, "app.js did not register the 'studio' component");
  return { win, ctx, components, toasts, make: () => components.studio() };
}

/** deepStrictEqual, but across the vm boundary (compares JSON shape). */
function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}

/** A method that Alpine would provide via magics. */
function withMagics(c) {
  c.$nextTick = (fn) => fn && fn();
  c.$refs = {};
  return c;
}

describe("app.js — registration", () => {
  it("registers a component named 'studio' on alpine:init", () => {
    const { components } = loadApp();
    assert.strictEqual(typeof components.studio, "function");
  });

  it("the factory returns plain state with the expected defaults", () => {
    const c = loadApp().make();
    assert.strictEqual(c.view, "list");
    assert.strictEqual(c.page, 1);
    same(c.filters, []);
    assert.strictEqual(c.themeChoice, "system");
  });
});

describe("app.js — api()", () => {
  it("prefixes the mount path, sends the CSRF header and parses JSON", async () => {
    const f = makeFetch([["api/schema", SCHEMA]]);
    const c = loadApp({ fetch: f }).make();
    const out = await c.api("schema");
    assert.strictEqual(out.read_only, false);
    const call = f.calls[0];
    assert.strictEqual(call.url, "/studio/api/v1/schema");
    assert.strictEqual(call.init.headers["x-requested-with"], "studio");
    assert.strictEqual(call.init.body, undefined);
  });

  it("adds the connection query param when one is selected", async () => {
    const f = makeFetch([["api/models/", PAGE]]);
    const c = loadApp({ fetch: f }).make();
    c.connection = "replica";
    await c.api("models/models.Author?page=1");
    assert.strictEqual(f.calls[0].url, "/studio/api/v1/models/models.Author?page=1&connection=replica");
  });

  it("sets content-type and serialises the body on writes", async () => {
    const f = makeFetch([["api/models/", { body: PAGE.items[0] }]]);
    const c = loadApp({ fetch: f }).make();
    await c.api("models/models.Author", "POST", { name: "Ann" });
    const call = f.calls[0];
    assert.strictEqual(call.method, "POST");
    assert.strictEqual(call.init.headers["content-type"], "application/json");
    assert.deepStrictEqual(JSON.parse(call.init.body), { name: "Ann" });
  });

  it("throws the server error message", async () => {
    const f = makeFetch([["api/models/", { status: 403, body: { error: { message: "read only" } } }]]);
    const c = loadApp({ fetch: f }).make();
    await assert.rejects(() => c.api("models/models.Author"), /read only/);
  });

  it("survives a non-JSON error body", async () => {
    const f = makeFetch([["api/models/", { status: 500, statusText: "Server Error", body: "oops" }]]);
    const c = loadApp({ fetch: f }).make();
    await assert.rejects(() => c.api("models/models.Author"), /Server Error/);
  });
});

describe("app.js — init and load", () => {
  it("init loads the schema, picks the first model and fetches its page", async () => {
    const f = makeFetch([["api/schema", SCHEMA], ["api/models/models.Author", PAGE]]);
    const c = withMagics(loadApp({ fetch: f }).make());
    await c.init();
    assert.strictEqual(c.models.length, 2);
    assert.deepStrictEqual(c.connections, ["default", "replica"]);
    assert.strictEqual(c.current, "models.Author");
    assert.strictEqual(c.rows.length, 1);
    assert.strictEqual(c.total, 1);
  });

  it("init reports a schema failure as a toast", async () => {
    const f = makeFetch([["api/schema", "reject"]]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    await c.init();
    assert.deepStrictEqual(env.toasts[0], ["error", "network down"]);
  });

  it("load sends sort, search and filter only when set", async () => {
    const f = makeFetch([["api/models/", PAGE]]);
    const c = withMagics(loadApp({ fetch: f }).make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    await c.load();
    let q = f.calls[0].url;
    assert.ok(!q.includes("sort=") && !q.includes("search=") && !q.includes("filter="), q);

    c.sort = "-name";
    c.search = "ann";
    c.filters = [{ field: "age", op: "gte", value: 18 }];
    await c.load();
    const qs = new URLSearchParams(f.calls[1].url.split("?")[1]);
    assert.strictEqual(qs.get("sort"), "-name");
    assert.strictEqual(qs.get("search"), "ann");
    assert.deepStrictEqual(JSON.parse(qs.get("filter")), [{ field: "age", op: "gte", value: 18 }]);
  });

  it("a failed load becomes a toast, not an unhandled rejection", async () => {
    const f = makeFetch([["api/models/", "reject"]]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    await c.load();
    assert.strictEqual(env.toasts[0][0], "error");
  });
});

describe("app.js — derived state", () => {
  it("pages, labels and bounds", () => {
    const c = loadApp().make();
    c.total = 51;
    c.limit = 25;
    assert.strictEqual(c.pages, 3);
    assert.strictEqual(c.pageLabel, "1 / 3");
    assert.strictEqual(c.countLabel, "51 rows");
    assert.strictEqual(c.atFirst, true);
    assert.strictEqual(c.atLast, false);
    c.page = 3;
    assert.strictEqual(c.atLast, true);
  });

  it("canWrite/canDelete follow the read_only flag", () => {
    const c = loadApp().make();
    assert.strictEqual(c.readOnly, true, "no schema yet -> read-only");
    c.schema = { read_only: false };
    assert.strictEqual(c.canWrite, true);
    assert.strictEqual(c.canDelete, false, "no row open yet");
    c.pk = 1;
    assert.strictEqual(c.canDelete, true);
  });

  it("maxBulk falls back to 500 when the schema has no limits", () => {
    const c = loadApp().make();
    assert.strictEqual(c.maxBulk, 500);
    c.schema = { limits: { max_bulk: 3 } };
    assert.strictEqual(c.maxBulk, 3);
  });

  it("cell() renders NULL, objects and scalars distinctly", () => {
    const c = loadApp().make();
    assert.strictEqual(c.cell({ a: null }, "a"), "NULL");
    assert.strictEqual(c.cell({ a: { b: 1 } }, "a"), '{"b":1}');
    assert.strictEqual(c.cell({ a: 0 }, "a"), "0");
    assert.strictEqual(c.cell({}, "a"), "undefined");
  });

  it("head() marks the sorted column", () => {
    const c = loadApp().make();
    assert.strictEqual(c.head("name"), "name");
    c.sort = "name";
    assert.strictEqual(c.head("name"), "name (asc)");
    c.sort = "-name";
    assert.strictEqual(c.head("name"), "name (desc)");
  });

  it("filterableFields includes FK traversals from filter_paths", () => {
    const c = loadApp().make();
    c.models = [
      {
        key: "m", fields: [{ name: "a", kind: "int" }],
        filter_paths: { a: { kind: "int", traversal: false }, "b.c": { kind: "string", traversal: true } },
      },
    ];
    c.current = "m";
    const names = c.filterableFields.map((f) => f.name);
    assert.deepStrictEqual(names, ["a", "b.c"]);
  });
});

describe("app.js — selection and bulk", () => {
  it("select-all only covers visible rows", () => {
    const c = loadApp().make();
    c.rows = [{ _pk: 1 }, { _pk: 2 }];
    c.toggleSelectAll();
    assert.deepStrictEqual(Array.from(Object.keys(c.selectedPks)).sort(), ["1", "2"]);
    c.toggleSelectAll();
    same(c.selectedPks, {});
  });

  it("allVisibleSelected is false with no rows", () => {
    const c = loadApp().make();
    assert.strictEqual(c.allVisibleSelected, false);
  });

  it("bulk delete refuses more rows than maxBulk", async () => {
    const f = makeFetch([]);
    const env = loadApp({ fetch: f });
    const c = env.make();
    c.schema = { limits: { max_bulk: 2 } };
    c.selectedPks = { 1: true, 2: true, 3: true };
    await c.bulkDelete();
    assert.strictEqual(f.calls.length, 0, "must not call the API");
    assert.match(env.toasts[0][1], /max 2/);
  });

  it("bulk delete posts the ids and reloads", async () => {
    const f = makeFetch([["bulk-delete", { deleted: 2 }], ["api/models/", PAGE]]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    c.selectedPks = { 1: true, 2: true };
    await c.bulkDelete();
    const post = f.calls.find((x) => x.url.includes("bulk-delete"));
    assert.strictEqual(post.method, "POST");
    assert.deepStrictEqual(JSON.parse(post.init.body), { ids: ["1", "2"] });
    same(c.selectedPks, {});
    assert.deepStrictEqual(env.toasts[0], ["success", "Deleted 2 row(s)"]);
  });
});

describe("app.js — filters", () => {
  it("addFilter validates, then appends and reloads", async () => {
    const f = makeFetch([["api/models/", PAGE]]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    c.draftField = "name";
    c.draftOp = "eq";
    c.draftValue = "";
    await c.addFilter();
    assert.strictEqual(c.draftError, "value required");
    same(c.filters, []);

    c.draftValue = "Ann";
    await c.addFilter();
    same(c.filters, [{ field: "name", op: "eq", value: "Ann" }]);
    assert.strictEqual(c.showAddFilter, false);
    assert.ok(f.calls.some((x) => x.url.includes("filter=")));
  });

  it("clearFilters empties the list and reloads", async () => {
    const f = makeFetch([["api/models/", PAGE]]);
    const c = withMagics(loadApp({ fetch: f }).make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    c.filters = [{ field: "name", op: "eq", value: "x" }];
    await c.clearFilters();
    same(c.filters, []);
    assert.strictEqual(c.page, 1);
  });

  it("removing a filter splices by index", async () => {
    const f = makeFetch([["api/models/", PAGE]]);
    const c = withMagics(loadApp({ fetch: f }).make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    c.filters = [{ field: "a", op: "eq", value: 1 }, { field: "b", op: "eq", value: 2 }];
    await c.removeFilter(0);
    assert.deepStrictEqual(Array.from(c.filters, (x) => x.field), ["b"]);
  });
});

describe("app.js — detail, payload and save", () => {
  function detailEnv() {
    const f = makeFetch([
      ["api/models/models.Author/1", { _pk: 1, id: 1, name: "Ann", age: 30 }],
      ["api/models/", PAGE],
    ]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    return { f, env, c };
  }

  it("payload omits readonly and pk on update", () => {
    const { c } = detailEnv();
    c.pk = 1;
    c.formValues = { id: 1, name: "Ann", age: 30 };
    same(c.payload(), { name: "Ann", age: 30 });
  });

  it("payload includes everything writable on create", () => {
    const { c } = detailEnv();
    c.pk = null;
    c.formValues = { name: "Ann", age: 30 };
    same(c.payload(), { name: "Ann", age: 30 });
  });

  it("newRow builds a blank form without readonly fields", () => {
    const { c } = detailEnv();
    c.newRow();
    assert.strictEqual(c.view, "detail");
    assert.strictEqual(c.pk, null);
    assert.ok("name" in c.formValues);
    assert.ok(!("id" in c.formValues), "pk is readonly on create");
  });

  it("openRow fetches the record and enters detail view", async () => {
    const { c, f } = detailEnv();
    await c.openRow({ _pk: 1 });
    assert.strictEqual(c.view, "detail");
    assert.strictEqual(c.formValues.name, "Ann");
    assert.ok(f.calls.some((x) => x.url.endsWith("/models/models.Author/1")));
  });

  it("save on an existing row PATCHes and returns to the list", async () => {
    const { c, f } = detailEnv();
    c.pk = 1;
    c.formValues = { name: "Ann B" };
    await c.save();
    const patch = f.calls.find((x) => x.method === "PATCH");
    assert.ok(patch.url.endsWith("/models/models.Author/1"));
    assert.deepStrictEqual(JSON.parse(patch.init.body), { name: "Ann B" });
    assert.strictEqual(c.view, "list");
  });

  it("save with invalid JSON reports a toast and stays put", async () => {
    const { c, env, f } = detailEnv();
    // Establish a genuine detail view (detailEnv only sets model state).
    c.view = "detail";
    c.pk = 1;
    c.formMode = "json";
    c.json = "{not json";
    await c.save();
    assert.strictEqual(c.view, "detail", "must not bounce to list on a parse error");
    assert.match(env.toasts[0][1], /Invalid JSON/);
    // And prove it did NOT write anything to the server.
    assert.ok(!f.calls.some((x) => x.method === "PATCH" || x.method === "POST"),
      "no write request may be sent when JSON parsing fails");
  });

  it("m2m apply sends ids with the right verb", async () => {
    const f = makeFetch([["m2m", { ok: true, count: 2 }]]);
    const c = withMagics(loadApp({ fetch: f }).make());
    c.current = "models.Author";
    c.pk = 1;
    c.relName = "tags";
    c.relModel = "models.Tag";
    await c.m2mApply("add", ["3", "4"]);
    const post = f.calls.find((x) => x.method === "POST" && x.url.includes("/tags"));
    assert.deepStrictEqual(JSON.parse(post.init.body), { ids: ["3", "4"] });
  });
});

describe("app.js — playground", () => {
  it("invalid filter JSON shows an inline error and does not call the API", async () => {
    const f = makeFetch([]);
    const c = loadApp({ fetch: f }).make();
    c.playgroundFilters = "{oops";
    await c.runPlayground();
    assert.match(c.playgroundError, /Invalid filter JSON/);
    assert.strictEqual(f.calls.length, 0);
  });

  it("a valid preview posts model, filters, search, sort and limit", async () => {
    const f = makeFetch([["query/preview", { code: "await X.all()", sql: "SELECT 1" }]]);
    const c = loadApp({ fetch: f }).make();
    c.playgroundModel = "models.Author";
    c.playgroundFilters = "[]";
    c.playgroundSearch = "ann";
    c.playgroundSort = "-name";
    c.playgroundLimit = 20;
    await c.runPlayground();
    const body = JSON.parse(f.calls[0].init.body);
    same(body, {
      model: "models.Author", filters: [], search: "ann", sort: "-name", limit: 20,
    });
  });
});

describe("app.js — theme", () => {
  it("setTheme persists and applies the choice", () => {
    const { win, make } = loadApp();
    const c = make();
    c.setTheme("dark");
    assert.strictEqual(c.themeChoice, "dark");
    assert.strictEqual(win.__applied, "dark");
    assert.strictEqual(win.localStorage.getItem("studio.theme.v1"), "dark");
  });

  it("setTheme rejects unknown choices by falling back to system", () => {
    const { make } = loadApp();
    const c = make();
    c.setTheme("neon");
    assert.strictEqual(c.themeChoice, "system");
  });

  it("init restores the stored choice", async () => {
    const f = makeFetch([["api/schema", SCHEMA], ["api/models/", PAGE]]);
    const c = withMagics(loadApp({ fetch: f, theme: "light" }).make());
    await c.init();
    assert.strictEqual(c.themeChoice, "light");
  });

  it("init still works when storage throws", async () => {
    const f = makeFetch([["api/schema", SCHEMA], ["api/models/", PAGE]]);
    const env = loadApp({ fetch: f, storage: "throw" });
    const c = withMagics(env.make());
    await c.init();
    assert.strictEqual(c.themeChoice, "system");
    assert.doesNotThrow(() => c.setTheme("dark"));
  });
});

describe("app.js — saved views", () => {
  it("saveCurrentView serialises the current list state", async () => {
    const { make } = loadApp();
    const c = make();
    c.current = "models.Author";
    c.filters = [{ field: "a", op: "eq", value: 1 }];
    c.sort = "-name";
    c.cols = ["id"];
    c.allCols = ["id", "name"];
    c.hiddenCols = { name: true };
    let saved = null;
    c.toastSuccess = (m) => { saved = m; };
    c.saveCurrentView();
    assert.match(saved, /Saved view: my view/);
  });

  it("saveCurrentView refuses with no model selected", () => {
    const env = loadApp();
    const c = env.make();
    c.current = "";
    c.saveCurrentView();
    assert.deepStrictEqual(env.toasts[0], ["error", "No model selected"]);
  });
});

describe("app.js — v0.3.3 navigation state", () => {
  it("exposes tab, palette, sidebar and status state", () => {
    const c = withMagics(loadApp().make());
    same(c.tabList, []);
    assert.strictEqual(c.activeTabId, null);
    assert.strictEqual(c.paletteOpen, false);
    assert.strictEqual(c.helpOpen, false);
    assert.strictEqual(c.sidebarCollapsed, false);
    assert.strictEqual(c.sideFilter, "");
    assert.strictEqual(c.filterSummary, "no filters");
  });

  it("togglePalette renders commands into the palette body", () => {
    const env = loadApp();
    const c = withMagics(env.make());
    /** @type {any} */ (c).$refs = { paletteBody: { replaceChildren() {}, appendChild() {} } };
    c.togglePalette();
    assert.strictEqual(c.paletteOpen, true);
    c.togglePalette();
    assert.strictEqual(c.paletteOpen, false);
  });

  it("toggleHelp and palette are mutually exclusive", () => {
    const env = loadApp();
    const c = withMagics(env.make());
    /** @type {any} */ (c).$refs = { paletteBody: { replaceChildren() {}, appendChild() {} } };
    c.togglePalette();
    c.toggleHelp();
    assert.strictEqual(c.helpOpen, true);
    assert.strictEqual(c.paletteOpen, false);
  });

  it("newTab adds a tab through StudioTabs", () => {
    const env = loadApp();
    const c = withMagics(env.make());
    c.current = "models.Author";
    c.newTab();
    assert.strictEqual(c.tabList.length, 1);
    assert.strictEqual(c.activeTabId, "t1");
  });

  it("sidebar groups models by app and filters by key", () => {
    const c = withMagics(loadApp().make());
    c.models = SCHEMA.models;
    assert.deepStrictEqual(Array.from(c.groupedApps), ["models"]);
    c.sideFilter = "book";
    assert.deepStrictEqual(Array.from(c.modelsForApp("models"), m => m.key), ["models.Book"]);
  });

  it("pinned models persist through sessionStorage", () => {
    const env = loadApp();
    const c = withMagics(env.make());
    c.togglePinModel("models.Author");
    assert.strictEqual(c.isPinned("models.Author"), true);
    c.togglePinModel("models.Author");
    assert.strictEqual(c.isPinned("models.Author"), false);
  });

  it("moveSelection changes the selected row", () => {
    const c = withMagics(loadApp().make());
    c.rows = [{ _pk: 1 }, { _pk: 2 }, { _pk: 3 }];
    c.moveSelection(1);
    assert.strictEqual(Object.keys(c.selectedPks)[0], "1");
    c.moveSelection(1);
    assert.strictEqual(Object.keys(c.selectedPks)[0], "2");
    c.moveSelection(-1);
    assert.strictEqual(Object.keys(c.selectedPks)[0], "1");
  });

  it("breadcrumbs are set on openRow and cleared on back", async () => {
    const f = makeFetch([
      ["api/models/models.Author/1", { _pk: 1, id: 1, name: "Ann" }],
      ["api/models/", PAGE],
    ]);
    const c = withMagics(loadApp({ fetch: f }).make());
    c.current = "models.Author";
    c.models = SCHEMA.models;
    await c.openRow({ _pk: 1 });
    assert.strictEqual(c.breadcrumbs.length, 2);
    assert.strictEqual(c.view, "detail");
    await c.back();
    assert.strictEqual(c.breadcrumbs.length, 0);
  });
});

describe("app.js — v0.3.3 grid affordances", () => {
  it("density toggles", () => {
    const c = withMagics(loadApp().make());
    assert.strictEqual(c.dense, false);
    c.dense = !c.dense;
    assert.strictEqual(c.dense, true);
  });

  it("NULL renders distinctly from an empty string", () => {
    const c = withMagics(loadApp().make());
    assert.strictEqual(c.cell({ _pk: 1, x: null }, "x"), "NULL");
    assert.strictEqual(c.cell({ _pk: 1, x: "" }, "x"), "");
  });

  it("cell() returns a plain string; templates bind it with x-text (escaped)", () => {
    const c = withMagics(loadApp().make());
    const out = c.cell({ _pk: 1, x: "<img onerror=alert(1)>" }, "x");
    assert.strictEqual(typeof out, "string");
    assert.strictEqual(out, "<img onerror=alert(1)>");
  });
});

describe("app.js — v0.5.0 staged saves", () => {
  const SCHEMA = {
    read_only: false,
    models: [{
      key: "models.Author", app: "models", name: "Author", table: "authors",
      pk: "id", list_display: ["id", "name"], search_fields: ["name"],
      fields: [
        { name: "id", kind: "int", pk: true, null: false, readonly: true },
        { name: "name", kind: "string", pk: false, null: false, readonly: false },
      ],
      relations: [], filter_paths: {},
    }],
    connections: ["default"],
    limits: { default_page_size: 25, max_page_size: 200, max_bulk: 500, max_batch: 500 },
  };
  const PAGE = { items: [], total: 0, page: 1, limit: 25 };

  function stagedEnv(opts) {
    const f = makeFetch([
      ["api/models/", PAGE],
      ["api/batch", { batch_id: "b1", count: 1, results: [] }],
    ]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.schema = SCHEMA;
    c.models = SCHEMA.models;
    c.current = "models.Author";
    c.tabStore = {
      tabs: [{ id: "t1", title: "T", state: {}, pinned: false, pane: 0, dirty: false }],
      activeId: "t1", split: false, cap: 12, error: null,
    };
    return { f, env, c };
  }

  it("stageSave on create stages without any write request", () => {
    const { c, f } = stagedEnv();
    c.pk = null;
    c.formValues = { name: "Ann" };
    c.stageSave();
    assert.strictEqual(c.pendingCount, 1);
    assert.strictEqual(c.pendingStore.changes[0].op, "create");
    assert.strictEqual(c.pendingOpen, true);
    assert.ok(!f.calls.some((x) => x.method === "POST" || x.method === "PATCH"),
      "staging must not write to the server");
  });

  it("stageSave on update keeps before values for the diff", () => {
    const { c } = stagedEnv();
    c.pk = 1;
    c.formValues = { id: 1, name: "Ann" };
    c.stageSave();
    const change = c.pendingStore.changes[0];
    assert.strictEqual(change.op, "update");
    assert.strictEqual(change.pk, '1');
    same(c.pendingDiff(change), [{ field: "name", before: "Ann", after: "Ann" }].slice(0, 0));
    // no diff when nothing changed
    c.formValues = { id: 1, name: "Ann B" };
    c.stageSave();
    same(c.pendingDiff(c.pendingStore.changes[0]), [
      { field: "name", before: "Ann", after: "Ann B" },
    ]);
  });

  it("stageM2m stages an m2m_remove with relation and ids", () => {
    const { c } = stagedEnv();
    c.pk = 1;
    c.relName = "tags";
    c.stageM2m("remove", ["2", "3"]);
    const change = c.pendingStore.changes[0];
    assert.strictEqual(change.op, "m2m_remove");
    assert.strictEqual(change.rel, "tags");
    same(change.ids, ["2", "3"]);
  });

  it("saveAll POSTs the batch body, clears the store and reloads", async () => {
    const { c, f } = stagedEnv();
    c.pk = null;
    c.formValues = { name: "Ann" };
    c.stageSave();
    c.connection = "default";
    await c.saveAll();
    const post = f.calls.find((x) => x.url.includes("/api/v1/batch"));
    assert.ok(post, "batch POST was not sent");
    assert.strictEqual(post.method, "POST");
    const body = JSON.parse(post.init.body);
    assert.strictEqual(body.connection, "default");
    same(body.operations, [{ op: "create", model: "models.Author", data: { name: "Ann" } }]);
    assert.strictEqual(c.pendingCount, 0);
    assert.strictEqual(c.pendingOpen, false);
  });

  it("discardAll, removePending and undoPending mutate the store", () => {
    const { c } = stagedEnv();
    c.pk = null;
    c.formValues = { name: "A" };
    c.stageSave();
    const first = c.pendingStore.changes[0].id;
    c.formValues = { name: "B" };
    c.stageSave();
    assert.strictEqual(c.pendingCount, 2);
    c.undoPending();
    assert.strictEqual(c.pendingCount, 1);
    c.removePending(first);
    assert.strictEqual(c.pendingCount, 0);
    c.stageSave();
    c.discardAllPending();
    assert.strictEqual(c.pendingDirty, false);
  });

  it("staging marks the active tab dirty and the close guard honours it", () => {
    const { c } = stagedEnv();
    c.pk = null;
    c.formValues = { name: "A" };
    c.stageSave();
    assert.strictEqual(c.tabStore.tabs[0].dirty, true);
    let asked = false;
    c.confirm = () => { asked = true; return false; };
    c.closeTab("t1");
    assert.strictEqual(asked, true, "dirty tab must prompt before closing");
    assert.strictEqual(c.tabStore.tabs.length, 1, "tab must remain when the prompt is declined");
    c.discardAllPending();
    assert.strictEqual(c.tabStore.tabs[0].dirty, false);
  });

  it("saveAll on an empty store does not call the API", async () => {
    const { c, f } = stagedEnv();
    await c.saveAll();
    assert.ok(!f.calls.some((x) => x.url.includes("/api/v1/batch")));
  });
});

describe("app.js — v0.5.0 optional AI filter", () => {
  function aiEnv(features) {
    const f = makeFetch([
      ["api/models/", { items: [], total: 0, page: 1, limit: 25 }],
      ["api/ai/filter", { filters: [{ field: "name", op: "eq", value: "Ann" }] }],
    ]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.schema = { read_only: false, features: { ai_filter: features }, models: SCHEMA.models };
    c.current = "models.Author";
    return { f, c };
  }

  it("AI controls are hidden when the hook is unset", () => {
    const { c } = aiEnv(false);
    assert.strictEqual(c.aiEnabled, false);
  });

  it("AI controls appear when features.ai_filter is true", () => {
    const { c } = aiEnv(true);
    assert.strictEqual(c.aiEnabled, true);
  });

  it("runAi stages reviewable chips and never applies them", async () => {
    const { c, f } = aiEnv(true);
    c.aiText = "find Ann";
    await c.runAi();
    const post = f.calls.find((x) => x.url.includes("/api/v1/ai/filter"));
    assert.ok(post);
    assert.deepStrictEqual(JSON.parse(post.init.body), { model: "models.Author", text: "find Ann" });
    assert.strictEqual(c.aiFilters.length, 1);
    assert.strictEqual(c.filters.length, 0, "AI results must not auto-apply");
  });

  it("removeAiChip drops one chip; applyAi copies chips into filters", async () => {
    const { c } = aiEnv(true);
    c.aiFilters = [{ field: "a" }, { field: "b" }];
    c.removeAiChip(0);
    assert.strictEqual(c.aiFilters.length, 1);
    assert.strictEqual(c.aiFilters[0].field, "b");
    await c.applyAi();
    assert.strictEqual(c.filters.length, 1);
    assert.strictEqual(c.filters[0].field, "b");
    assert.strictEqual(c.aiFilters.length, 0);
  });
});


describe("app.js — v0.5.0 detail drawer", () => {
  function drawerEnv() {
    const f = makeFetch([
      ["api/models/models.Author/1", { id: 1, name: "Ann", age: 30 }],
      ["api/models/", PAGE],
    ]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.schema = SCHEMA;
    c.models = SCHEMA.models;
    c.current = "models.Author";
    c.$refs.drawer = {
      querySelectorAll: () => [],
      contains: () => false,
      focus() { this.focused = true; },
    };
    return { f, env, c };
  }

  it("openRow opens the drawer and snapshots the row", async () => {
    const { c } = drawerEnv();
    await c.openRow({ _pk: 1, id: 1, name: "Ann" });
    assert.strictEqual(c.isDetail, true);
    assert.strictEqual(c.pk, 1);
    same(c.drawerSnapshot, { id: 1, name: "Ann", age: 30 });
    assert.strictEqual(c.drawerDirty, false);
  });

  it("drawerDirty and drawerDiff reflect unsaved form edits", () => {
    const { c } = drawerEnv();
    c.pk = 1;
    c.drawerSnapshot = { id: 1, name: "Ann", age: 30 };
    c.formValues = { id: 1, name: "Ann", age: 30 };
    assert.strictEqual(c.drawerDirty, false);
    c.formValues = { id: 1, name: "Bob", age: 30 };
    assert.strictEqual(c.drawerDirty, true);
    same(c.drawerDiff, [{ field: "name", before: "Ann", after: "Bob" }]);
  });

  it("closeDrawer confirms when dirty and stays open when declined", () => {
    const { c } = drawerEnv();
    c.view = "detail";
    c.formValues = { name: "Bob" };
    c.drawerSnapshot = { name: "Ann" };
    let asked = false;
    c.confirm = () => { asked = true; return false; };
    c.closeDrawer();
    assert.strictEqual(asked, true);
    assert.strictEqual(c.isDetail, true, "must not close a dirty drawer when declined");
  });

  it("closeDrawer closes a clean drawer and resets inline state", () => {
    const { c } = drawerEnv();
    c.view = "detail";
    c.formValues = { name: "Ann" };
    c.drawerSnapshot = { name: "Ann" };
    c.inline = { active: { col: "name" }, last: {} };
    c.closeDrawer();
    assert.strictEqual(c.isList, true);
    assert.strictEqual(c.hasRel, false);
    same(c.inline, { active: null, last: null });
  });

  it("Escape closes the drawer; Tab is trapped", () => {
    const { c } = drawerEnv();
    c.view = "detail";
    c.formValues = { name: "Ann" };
    c.drawerSnapshot = { name: "Ann" };
    c.onDrawerKeydown({ key: "Escape", preventDefault() { this.prevented = true; } });
    assert.strictEqual(c.isList, true);
    c.view = "detail";
    const ev = { key: "Tab", shiftKey: false, preventDefault() { this.prevented = true; } };
    c.onDrawerKeydown(ev);
    assert.strictEqual(ev.prevented, true, "Tab with no focusables should be trapped on the container");
    assert.strictEqual(c.$refs.drawer.focused, true);
  });
});


describe("app.js — v0.5.0 inline cell editing", () => {
  function inlineEnv() {
    const f = makeFetch([["api/models/", PAGE]]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.schema = SCHEMA;
    c.models = SCHEMA.models;
    c.current = "models.Author";
    c.pendingStore = { changes: [], seq: 0 };
    return { f, env, c };
  }

  function fakeTd() {
    const span = { classList: { add() {}, remove() {} } };
    return {
      children: [],
      appendChild(c) { this.children.push(c); },
      querySelector(sel) { return sel.indexOf("span") >= 0 ? span : null; },
    };
  }

  it("commitInline stages an update spec and toasts", () => {
    const { c, env } = inlineEnv();
    const IE = c.ie();
    c.inline = IE.change(IE.begin(c.inline, {
      model: "models.Author", pk: 1, col: "name", value: "Ann",
    }), "Bob");
    c.commitInline(fakeTd());
    assert.strictEqual(c.pendingCount, 1);
    same(c.pendingStore.changes[0].data, { name: "Bob" });
    assert.ok(env.toasts.some((t) => t[0] === "success" && /staged/i.test(t[1])));
  });

  it("commitInline with no change does not stage", () => {
    const { c } = inlineEnv();
    const IE = c.ie();
    c.inline = IE.begin(c.inline, { model: "models.Author", pk: 1, col: "name", value: "Ann" });
    c.commitInline(fakeTd());
    assert.strictEqual(c.pendingCount, 0);
  });

  it("undoInline stages a revert spec", () => {
    const { c } = inlineEnv();
    const IE = c.ie();
    c.inline = IE.commit(IE.change(IE.begin(c.inline, {
      model: "models.Author", pk: 1, col: "name", value: "Ann",
    }), "Bob")).state;
    c.undoInline();
    assert.strictEqual(c.pendingCount, 1);
    same(c.pendingStore.changes[0].data, { name: "Ann" });
  });

  it("beginInline ignores read-only / pk cells", () => {
    const { c } = inlineEnv();
    const td = fakeTd();
    c.beginInline({ _pk: 1, id: 1, name: "Ann" }, "id", { currentTarget: td });
    assert.strictEqual(c.inlineEditing, false);
  });
});


describe("app.js — v0.5.0 Copy-as menu and JSON tree", () => {
  function menuEnv() {
    const f = makeFetch([["api/models/", PAGE]]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.schema = SCHEMA;
    c.models = SCHEMA.models;
    c.current = "models.Author";
    c.cols = ["id", "name"];
    c.allCols = ["id", "name"];
    return { f, env, c };
  }

  it("toggleCopyMenu opens one row at a time", () => {
    const { c } = menuEnv();
    c.toggleCopyMenu(1);
    assert.strictEqual(c.copyMenuPk, "1");
    c.toggleCopyMenu(2);
    assert.strictEqual(c.copyMenuPk, "2");
    c.toggleCopyMenu(2);
    assert.strictEqual(c.copyMenuPk, null);
  });

  it("copyRow writes JSON, create() and CSV text and closes the menu", () => {
    const { c, env } = menuEnv();
    const row = { _pk: 1, id: 1, name: "Ann", age: 30 };
    c.copyMenuPk = "1";
    c.copyRow("json", row);
    c.copyRow("create", row);
    c.copyRow("csv", row);
    const copies = env.toasts.filter((t) => t[0] === "copy").map((t) => t[1]);
    assert.strictEqual(copies.length, 3);
    assert.ok(copies[0].includes('"name": "Ann"'));
    assert.match(copies[1], /create\(/);
    assert.strictEqual(copies[2], "1,Ann");
    assert.strictEqual(c.copyMenuPk, null);
  });

  it("applyJsonTree parses text into formValues and updates the editor", () => {
    const { c } = menuEnv();
    c.applyJsonTree('{"name": "Zed", "age": 5}');
    same(c.formValues, { name: "Zed", age: 5 });
    assert.ok(c.json.includes('"name": "Zed"'));
  });

  it("applyJsonTree rejects invalid JSON with a toast", () => {
    const { c, env } = menuEnv();
    c.formValues = { name: "keep" };
    c.applyJsonTree("{bad}");
    same(c.formValues, { name: "keep" });
    assert.ok(env.toasts.some((t) => t[0] === "error" && /Invalid JSON/.test(t[1])));
  });
});


describe("app.js — v0.5.0 playground polish and palette focus", () => {
  function pgEnv() {
    const f = makeFetch([
      ["api/query/preview", { code: "await Author.all()", sql: "SELECT 1" }],
      ["api/models/", PAGE],
      ["api/schema", SCHEMA],
    ]);
    const env = loadApp({ fetch: f });
    const c = withMagics(env.make());
    c.schema = SCHEMA;
    c.models = SCHEMA.models;
    c.current = "models.Author";
    c.playgroundModel = "models.Author";
    c.playgroundFilters = "[]";
    return { f, env, c };
  }

  it("runPlayground records timing and stores query shape in history", async () => {
    const { c } = pgEnv();
    await c.runPlayground();
    assert.ok(typeof c.playgroundMs === "number");
    assert.strictEqual(c.playgroundHistory.length, 1);
    assert.strictEqual(c.playgroundHistory[0].model, "models.Author");
  });

  it("loadHistoryQuery restores the query form", async () => {
    const { c } = pgEnv();
    c.playgroundHistory = [{ model: "models.Book", filters: [{ field: "id", op: "gte", value: 2 }], search: "x", sort: "-id", limit: 9 }];
    await c.loadHistoryQuery(0);
    assert.strictEqual(c.playgroundModel, "models.Book");
    assert.strictEqual(c.playgroundSearch, "x");
    assert.strictEqual(c.playgroundSort, "-id");
  });

  it("openInList applies the playground query to the list view", async () => {
    const { c, f } = pgEnv();
    c.playgroundModel = "models.Book";
    c.playgroundFilters = '[{"field":"id","op":"gte","value":2}]';
    c.playgroundSearch = "x";
    c.playgroundSort = "-id";
    c.playgroundLimit = 9;
    await c.openInList();
    assert.strictEqual(c.current, "models.Book");
    assert.strictEqual(c.search, "x");
    assert.strictEqual(c.sort, "-id");
    assert.ok(f.calls.some((x) => x.url.includes("limit=9")), "list request should use limit 9");
    assert.strictEqual(c.page, 1);
    assert.strictEqual(c.view, "list");
  });

  it("openInList rejects invalid filter JSON without switching view", async () => {
    const { c, env } = pgEnv();
    c.view = "playground";
    c.playgroundFilters = "{bad}";
    await c.openInList();
    assert.strictEqual(c.view, "playground");
    assert.ok(env.toasts.some((t) => t[0] === "error" && /Invalid filter/.test(t[1])));
  });

  it("clearQueryHistory empties the history", () => {
    const { c } = pgEnv();
    c.playgroundHistory = [{ model: "m" }];
    c.clearQueryHistory();
    same(c.playgroundHistory, []);
  });

  it("palette toggle saves and restores focus via a11y", () => {
    const { c, env } = pgEnv();
    const fake = { focus() { this.focused = true; } };
    env.win.document.activeElement = fake;
    c.$refs.paletteBody = {
      querySelector: () => null, querySelectorAll: () => [], contains: () => false,
      focus() {}, replaceChildren() {}, appendChild() {},
    };
    c.togglePalette();
    assert.strictEqual(c.paletteOpen, true);
    c.closePalette();
    assert.strictEqual(c.paletteOpen, false);
    assert.strictEqual(fake.focused, true);
  });
});

describe("app.js — plugin actions (v0.9.0)", () => {
  const PLUGIN_SCHEMA = {
    ...SCHEMA,
    plugins: {
      counter: {
        version: "1.0",
        routes: [],
        metadata: {},
        actions: [
          { id: "ping", label: "Ping", path: "/ping", description: "Check the plugin" },
        ],
      },
    },
  };

  it("flattens schema.plugins[*].actions into labelled buttons", () => {
    const c = loadApp().make();
    c.schema = PLUGIN_SCHEMA;
    same(c.pluginActions, [
      { key: "counter:ping", plugin: "counter", id: "ping", label: "Ping",
        path: "/ping", description: "Check the plugin" },
    ]);
    assert.strictEqual(c.isPlugin, false);
    c.viewPlugin();
    assert.strictEqual(c.isPlugin, true);
    assert.strictEqual(c.viewClass("plugin"), "on");
  });

  it("has no plugin buttons when no plugin contributes actions", () => {
    const c = loadApp().make();
    c.schema = SCHEMA;
    same(c.pluginActions, []);
  });

  it("fetches the namespaced action URL and shows plain text output", async () => {
    const calls = [];
    const fetch = (url, init) => {
      calls.push({ url, init });
      return Promise.resolve({ ok: true, status: 200, statusText: "OK",
        text: () => Promise.resolve('{"ok":true}') });
    };
    const env = loadApp({ fetch });
    const c = env.make();
    c.schema = PLUGIN_SCHEMA;
    await c.runPluginAction(c.pluginActions[0]);
    assert.strictEqual(calls[0].url, "/studio/api/v1/plugins/counter/ping");
    assert.strictEqual(calls[0].init.headers["x-requested-with"], "studio");
    assert.strictEqual(c.pluginText, '{"ok":true}');
    assert.strictEqual(c.pluginError, "");
    assert.strictEqual(c.pluginTitle, "Ping");
  });

  it("reports plugin errors without throwing or injecting markup", async () => {
    const fetch = () => Promise.resolve({ ok: false, status: 418, statusText: "I'm a teapot",
      text: () => Promise.resolve('{"error":{"message":"short and stout"}}') });
    const env = loadApp({ fetch });
    const c = env.make();
    c.pluginText = "old";
    await c.runPluginAction({ plugin: "counter", id: "boom", label: "Boom", path: "/boom" });
    assert.strictEqual(c.pluginError, "short and stout");
    assert.strictEqual(c.pluginText, "");
    assert.ok(env.toasts.some((t) => t[0] === "error" && /short and stout/.test(t[1])));
  });
});
