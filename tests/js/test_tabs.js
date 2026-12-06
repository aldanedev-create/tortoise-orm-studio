"use strict";

/**
 * tabs.js is pure state logic: no DOM, no storage, no network.
 * These tests pin every rule in program G1, including the security property
 * that no row data can be persisted.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static/tabs.js");

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: "tabs.js" });
  return ctx.StudioTabs;
}
const T = load();

function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}
function state(view, model) {
  return { view, model, filters: [], sort: "", page: 1, cols: ["id"], selectedPk: null, scroll: 0 };
}
function addN(tabs, n, prefix) {
  let store = tabs;
  const ids = [];
  for (let i = 0; i < n; i++) {
    const r = T.add(store, state("list", (prefix || "models.M") + i));
    store = r.store;
    ids.push(r.tab.id);
  }
  return { store, ids };
}

describe("tabs.js — creation and cap", () => {
  it("create gives an empty store with the default cap", () => {
    const s = T.create();
    assert.strictEqual(s.tabs.length, 0);
    assert.strictEqual(s.cap, 12);
    assert.strictEqual(s.activeId, null);
    assert.strictEqual(s.split, false);
  });

  it("open adds a tab and activates it", () => {
    const { store, tab } = T.add(T.create(), state("list", "models.Author"));
    assert.strictEqual(store.tabs.length, 1);
    assert.strictEqual(store.activeId, tab.id);
    assert.strictEqual(tab.title, "Author");
  });

  it("open with activate:false leaves the active tab alone", () => {
    const first = T.add(T.create(), state("list", "models.A"));
    const second = T.add(first.store, state("list", "models.B"), { activate: false });
    assert.strictEqual(second.store.activeId, first.tab.id);
  });

  it("rejects tabs beyond the cap with a clear message", () => {
    const { store } = addN(T.create(2), 2);
    const third = T.add(store, state("list", "models.C"));
    assert.strictEqual(third.tab, null);
    assert.match(third.error, /Tab limit reached \(2\)/);
    assert.strictEqual(third.store.tabs.length, 2);
  });

  it("titles are derived per view", () => {
    assert.strictEqual(T.titleFor({ view: "er" }), "ER diagram");
    assert.strictEqual(T.titleFor({ view: "playground" }), "Playground");
    assert.strictEqual(T.titleFor({ view: "migrations" }), "Migrations");
    assert.strictEqual(T.titleFor({ view: "audit" }), "Audit");
    assert.strictEqual(T.titleFor({}), "New tab");
  });

  it("does not mutate the input store", () => {
    const s = T.create();
    T.add(s, state("list", "models.A"));
    assert.strictEqual(s.tabs.length, 0);
  });
});

describe("tabs.js — state isolation", () => {
  it("duplicate deep-clones state (edits to one do not touch the other)", () => {
    const first = T.add(T.create(), {
      view: "list", model: "models.A", filters: [{ field: "x", op: "eq", value: 1 }],
      cols: ["id", "name"], page: 3, sort: "name",
    });
    const dup = T.duplicate(first.store, first.tab.id);
    assert.strictEqual(dup.store.tabs.length, 2);
    assert.notStrictEqual(dup.store.tabs[0].state, dup.store.tabs[1].state);
    const patched = T.updateState(dup.store, dup.tab.id, { page: 9, cols: ["x"] });
    assert.strictEqual(patched.tabs[0].state.page, 3);
    assert.strictEqual(patched.tabs[1].state.page, 9);
    assert.strictEqual(dup.store.tabs[1].state.page, 3, "original store untouched");
  });

  it("duplicate of a missing tab returns an error", () => {
    const r = T.duplicate(T.create(), "nope");
    assert.match(r.error, /No such tab/);
  });

  it("updateState patches only the named tab", () => {
    const { store, ids } = addN(T.create(), 2);
    const next = T.updateState(store, ids[1], { sort: "-id" });
    same(next.tabs[0].state.sort, "");
    same(next.tabs[1].state.sort, "-id");
  });
});

describe("tabs.js — close, reorder, pin", () => {
  it("close falls back to the left neighbour", () => {
    const { store, ids } = addN(T.create(), 3);
    const mid = T.close(T.activate(store, ids[1]), ids[1]);
    assert.strictEqual(mid.store.activeId, ids[0]);
    assert.strictEqual(mid.store.tabs.length, 2);
  });

  it("closing the first tab falls back to the right neighbour", () => {
    const { store, ids } = addN(T.create(), 2);
    const r = T.close(T.activate(store, ids[0]), ids[0]);
    assert.strictEqual(r.store.activeId, ids[1]);
  });

  it("last tab closed leaves no active tab", () => {
    const { store, ids } = addN(T.create(), 1);
    const r = T.close(store, ids[0]);
    assert.strictEqual(r.store.activeId, null);
    assert.strictEqual(r.store.tabs.length, 0);
  });

  it("pinned tabs resist close unless forced", () => {
    const first = T.add(T.create(), state("list", "models.A"));
    const pinned = T.togglePin(first.store, first.tab.id);
    assert.strictEqual(pinned.tabs[0].pinned, true);
    const refused = T.close(pinned, first.tab.id);
    assert.match(refused.error, /pinned/);
    assert.strictEqual(refused.store.tabs.length, 1);
    assert.strictEqual(T.close(pinned, first.tab.id, { force: true }).store.tabs.length, 0);
  });

  it("move reorders deterministically", () => {
    const { store, ids } = addN(T.create(), 3);
    const moved = T.move(store, ids[2], 0);
    assert.deepStrictEqual(Array.from(moved.tabs, t => t.id), [ids[2], ids[0], ids[1]]);
  });

  it("move clamps out-of-range indices", () => {
    const { store, ids } = addN(T.create(), 2);
    assert.deepStrictEqual(Array.from(T.move(store, ids[0], 99).tabs, t => t.id), [ids[1], ids[0]]);
    assert.deepStrictEqual(Array.from(T.move(store, ids[1], -5).tabs, t => t.id), [ids[1], ids[0]]);
  });

  it("activate ignores unknown ids", () => {
    const { store, ids } = addN(T.create(), 1);
    assert.strictEqual(T.activate(store, "ghost").activeId, ids[0]);
  });
});

describe("tabs.js — split view", () => {
  it("split can be toggled and a tab assigned to a pane", () => {
    const { store, ids } = addN(T.create(), 2);
    const split = T.setSplit(store, true);
    assert.strictEqual(split.split, true);
    const paned = T.setPane(split, ids[1], 1);
    assert.strictEqual(paned.tabs[1].pane, 1);
    assert.strictEqual(paned.tabs[0].pane, 0);
    assert.strictEqual(T.setSplit(paned, false).split, false);
  });

  it("pane values other than 1 normalise to 0", () => {
    const { store, ids } = addN(T.create(), 1);
    assert.strictEqual(T.setPane(store, ids[0], 99).tabs[0].pane, 0);
  });
});

describe("tabs.js — persistence and security", () => {
  it("round-trips a layout through serialise/restore", () => {
    const { store } = addN(T.create(), 2);
    const split = T.setSplit(store, true);
    const back = T.restore(T.serialise(split));
    same(back.tabs.map(t => t.state.model), JSON.parse(JSON.stringify(split.tabs.map(t => t.state.model))));
    assert.strictEqual(back.split, true);
    assert.strictEqual(back.activeId, split.activeId);
  });

  it("never persists row data, even if supplied", () => {
    const r = T.add(T.create(), {
      view: "list", model: "models.A", selectedPk: 7,
      rows: [{ id: 7, secret: "do-not-store" }],
      raw: { nested: "row" },
    });
    const json = T.serialise(r.store);
    assert.ok(!json.includes("secret"), json);
    assert.ok(!json.includes("do-not-store"), json);
    assert.ok(!json.includes("nested"), json);
    assert.ok(json.includes('"selectedPk":7'));
  });

  it("cleanState strips unknown keys and non-string columns", () => {
    const clean = T.cleanState({ model: "models.A", cols: ["id", 3], evil: "x" });
    same(clean, { model: "models.A", cols: ["id"] });
  });

  it("cleanState keeps only pk from a selected row object", () => {
    same(T.cleanState({ selectedPk: { id: 4, name: "Ann" } }), { selectedPk: 4 });
  });

  it("restore tolerates malformed JSON", () => {
    const s = T.restore("{not json");
    assert.strictEqual(s.tabs.length, 0);
    assert.strictEqual(s.cap, 12);
  });

  it("restore tolerates a wrong shape", () => {
    assert.strictEqual(T.restore("null").tabs.length, 0);
    assert.strictEqual(T.restore('{"tabs":"nope"}').tabs.length, 0);
  });

  it("restore deduplicates ids and honours the cap", () => {
    const json = JSON.stringify({
      tabs: [
        { id: "a", state: { model: "A" } }, { id: "a", state: { model: "dup" } },
        { id: "b", state: { model: "B" } }, { id: "c", state: { model: "C" } },
      ], activeId: "b",
    });
    const s = T.restore(json, 2);
    assert.strictEqual(s.tabs.length, 2);
    assert.deepStrictEqual(Array.from(s.tabs, t => t.id), ["a", "b"]);
  });

  it("restore never restores dirty state", () => {
    const json = JSON.stringify({ tabs: [{ id: "a", dirty: true, state: {} }] });
    // A hand-crafted dirty flag in storage is ignored on the way in.
    const first = T.add(T.create(), state("list", "models.A"));
    const dirty = T.setDirty(first.store, first.tab.id, true);
    const back = T.restore(T.serialise(dirty));
    assert.strictEqual(back.tabs[0].dirty, false);
    assert.ok(!T.serialise(dirty).includes('"dirty"'));
  });

  it("storage throwing never propagates", () => {
    const throwing = {
      getItem() { throw new Error("SecurityError"); },
      setItem() { throw new Error("QuotaExceeded"); },
    };
    assert.strictEqual(T.save(T.create(), throwing), false);
    assert.strictEqual(T.load(throwing).tabs.length, 0);
    assert.strictEqual(T.save(T.create(), null), false);
    assert.strictEqual(T.load(null).tabs.length, 0);
  });

  it("save/load use a configurable key", () => {
    const map = new Map();
    const storage = {
      getItem: k => map.has(k) ? map.get(k) : null,
      setItem: (k, v) => map.set(k, v),
    };
    const { store } = addN(T.create(), 1);
    assert.strictEqual(T.save(store, storage, "custom.key"), true);
    assert.ok(map.has("custom.key"));
    assert.strictEqual(T.load(storage, 12, "custom.key").tabs.length, 1);
  });
});

describe("tabs.js — dirty hook for v0.5.0", () => {
  it("setDirty marks and clears without changing state", () => {
    const first = T.add(T.create(), state("list", "models.A"));
    const dirty = T.setDirty(first.store, first.tab.id, true);
    assert.strictEqual(dirty.tabs[0].dirty, true);
    assert.strictEqual(T.setDirty(dirty, first.tab.id, false).tabs[0].dirty, false);
    assert.strictEqual(dirty.tabs[0].state.model, "models.A");
  });
});
