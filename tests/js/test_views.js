"use strict";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  // loadWithDOM creates a fresh JSDOM with its own empty localStorage,
  // so no explicit clear is needed.
  return loadWithDOM("views.js");
}

describe("views.js — load", () => {
  it("attaches StudioViews to window", () => {
    const { window } = fresh();
    assert.ok(window.StudioViews);
    for (const k of ["load", "save", "remove", "serialize"]) {
      assert.strictEqual(typeof window.StudioViews[k], "function", "missing " + k);
    }
  });
});

describe("views.js — load empty", () => {
  it("returns {} when nothing stored", () => {
    const { window } = fresh();
    assert.deepStrictEqual(structuredClone(window.StudioViews.load()), {});
  });

  it("returns {} when stored value is malformed", () => {
    const { window } = fresh();
    window.localStorage.setItem("studio.savedViews.v1", "not-json{");
    assert.deepStrictEqual(structuredClone(window.StudioViews.load()), {});
  });

  it("returns {} when stored value is an array", () => {
    const { window } = fresh();
    window.localStorage.setItem("studio.savedViews.v1", "[]");
    assert.deepStrictEqual(structuredClone(window.StudioViews.load()), {});
  });
});

describe("views.js — save + load", () => {
  it("round-trips a view", () => {
    const { window } = fresh();
    const views = {
      "My View": {
        name: "My View", model: "models.Author",
        filters: [{ field: "age", op: "gte", value: 18 }],
        sort: "-age", search: "ann",
        cols: ["id", "name"], allCols: ["id", "name", "email"],
        hiddenCols: { email: true },
        savedAt: "2026-11-29T00:00:00Z",
      },
    };
    window.StudioViews.save(views);
    const loaded = window.StudioViews.load();
    assert.strictEqual(Object.keys(loaded).length, 1);
    assert.strictEqual(loaded["My View"].model, "models.Author");
    assert.deepStrictEqual(structuredClone(loaded["My View"].filters),
                           [{ field: "age", op: "gte", value: 18 }]);
    assert.strictEqual(loaded["My View"].sort, "-age");
  });

  it("overwrites existing view with same name", () => {
    const { window } = fresh();
    window.StudioViews.save({ A: { name: "A", model: "m1", filters: [], sort: "", search: "", cols: [], allCols: [], hiddenCols: {}, savedAt: "x" } });
    window.StudioViews.save({ A: { name: "A", model: "m2", filters: [], sort: "", search: "", cols: [], allCols: [], hiddenCols: {}, savedAt: "y" } });
    assert.strictEqual(window.StudioViews.load()["A"].model, "m2");
  });
});

describe("views.js — remove", () => {
  it("removes one view, keeps others", () => {
    const { window } = fresh();
    const mk = (n) => ({ name: n, model: "m", filters: [], sort: "", search: "", cols: [], allCols: [], hiddenCols: {}, savedAt: "x" });
    window.StudioViews.save({ A: mk("A"), B: mk("B") });
    window.StudioViews.remove("A");
    const loaded = window.StudioViews.load();
    assert.deepStrictEqual(Object.keys(loaded), ["B"]);
  });

  it("removing unknown name is a no-op", () => {
    const { window } = fresh();
    const mk = (n) => ({ name: n, model: "m", filters: [], sort: "", search: "", cols: [], allCols: [], hiddenCols: {}, savedAt: "x" });
    window.StudioViews.save({ A: mk("A") });
    window.StudioViews.remove("nonexistent");
    assert.strictEqual(Object.keys(window.StudioViews.load()).length, 1);
  });
});

describe("views.js — serialize", () => {
  it("produces a complete SavedView from state", () => {
    const { window } = fresh();
    const view = window.StudioViews.serialize({
      name: "Test",
      current: "models.Book",
      filters: [{ field: "title", op: "icontains", value: "x" }],
      sort: "-title",
      search: "hello",
      cols: ["id", "title"],
      allCols: ["id", "title", "author"],
      hiddenCols: { author: true },
    });
    assert.strictEqual(view.name, "Test");
    assert.strictEqual(view.model, "models.Book");
    assert.strictEqual(view.filters.length, 1);
    assert.strictEqual(view.sort, "-title");
    assert.strictEqual(view.search, "hello");
    assert.deepStrictEqual(structuredClone(view.cols), ["id", "title"]);
    assert.deepStrictEqual(structuredClone(view.hiddenCols), { author: true });
    assert.ok(view.savedAt);
  });

  it("copy-on-write: mutating original state does not affect saved view", () => {
    const { window } = fresh();
    const filters = [{ field: "age", op: "gte", value: 18 }];
    const view = window.StudioViews.serialize({
      name: "x", current: "m", filters, sort: "", search: "",
      cols: [], allCols: [], hiddenCols: {},
    });
    filters.push({ field: "name", op: "eq", value: "y" });
    assert.strictEqual(view.filters.length, 1);
  });
});
