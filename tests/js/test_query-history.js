"use strict";

/** query-history.js — pure localStorage-backed query history (no DOM). */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadNoDOM } = require("./helpers/load");

const Q = loadNoDOM("query-history.js").window.StudioQueryHistory;

function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}

function fakeStore() {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

describe("query-history.js — basic operations", () => {
  it("starts empty", () => {
    const h = Q.create(fakeStore());
    same(h.list(), []);
  });

  it("adds newest first with a timestamp and only query shape", () => {
    const h = Q.create(fakeStore());
    h.add({ model: "models.Author", filters: [{ field: "age", op: "gte", value: 18 }], search: "Ann", sort: "-id", limit: 50 });
    const list = h.list();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].model, "models.Author");
    assert.strictEqual(list[0].search, "Ann");
    assert.ok(typeof list[0].at === "number");
    assert.ok(!("name" in list[0]), "row data must never be stored");
  });

  it("stores only the query keys, not extra fields", () => {
    const h = Q.create(fakeStore());
    h.add({ model: "m", filters: [], secret: "x" });
    assert.strictEqual("secret" in h.list()[0], false);
  });

  it("deduplicates identical query shapes keeping the newest", () => {
    const h = Q.create(fakeStore());
    h.add({ model: "m", search: "a" });
    h.add({ model: "m", search: "b" });
    h.add({ model: "m", search: "a" });
    const list = h.list();
    assert.strictEqual(list.length, 2);
    assert.strictEqual(list[0].search, "a");
  });

  it("caps at MAX entries", () => {
    const h = Q.create(fakeStore());
    for (let i = 0; i < 30; i++) h.add({ model: "m", search: String(i) });
    assert.strictEqual(h.list().length, h.MAX);
  });

  it("clear empties the history", () => {
    const h = Q.create(fakeStore());
    h.add({ model: "m" });
    same(h.clear(), []);
    same(h.list(), []);
  });
});

describe("query-history.js — storage failures", () => {
  it("works with no storage (memory only)", () => {
    const h = Q.create();
    h.add({ model: "m" });
    assert.strictEqual(h.list().length, 1);
  });

  it("survives a throwing storage", () => {
    const bad = {
      getItem() { throw new Error("SecurityError"); },
      setItem() { throw new Error("QuotaExceeded"); },
    };
    const h = Q.create(bad);
    h.add({ model: "m" });
    assert.strictEqual(h.list().length, 1);
  });

  it("survives corrupt JSON in storage", () => {
    const store = fakeStore();
    store.setItem(Q.create().KEY, "not json");
    const h = Q.create(store);
    same(h.list(), []);
    h.add({ model: "m" });
    assert.strictEqual(h.list().length, 1);
  });
});
