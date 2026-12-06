"use strict";

/** state-hash.js — pure, reversible, whitelisted URL state. */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static/state-hash.js");
function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: "state-hash.js" });
  return ctx.StudioStateHash;
}
const H = load();
function same(a, b, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
}

describe("state-hash.js — encode/decode", () => {
  it("round-trips a full view", () => {
    const state = {
      m: "models.Author", v: "list", f: "name:eq:Ann", s: "-id", p: "2",
      c: "id,name", q: "ann", cn: "replica",
    };
    const encoded = H.encode(state);
    same(H.decode("#" + encoded), state);
  });

  it("decode accepts with or without '#'", () => {
    same(H.decode("m=x"), H.decode("#m=x"));
  });

  it("empty hash gives an empty object", () => {
    same(H.decode(""), {});
    same(H.decode("#"), {});
    same(H.decode(null), {});
  });

  it("drops unknown keys and malformed pairs", () => {
    const got = H.decode("m=x&secret=1&bad&v=list");
    same(got, { m: "x", v: "list" });
  });

  it("handles percent-encoded values", () => {
    same(H.decode("q=a%20b%26c"), { q: "a b&c" });
    assert.match(H.encode({ q: "a b&c" }), /q=a%20b%26c/);
  });

  it("ignores malformed percent escapes without throwing", () => {
    assert.doesNotThrow(() => H.decode("q=%ZZ"));
  });

  it("omits empty and default values", () => {
    assert.strictEqual(H.encode({ m: "", p: null, c: [], s: "" }), "");
  });
});

describe("state-hash.js — apply/fromState", () => {
  it("fromState uses plain short keys", () => {
    const out = H.fromState({
      model: "models.Author", view: "list", search: "ann", connection: "replica",
      cols: ["id", "name"], sort: "-id", page: 2,
      filters: [{ field: "age", op: "gte", value: "18" }],
      rows: [{ id: 1, secret: "no" }],
    });
    same(out, {
      m: "models.Author", v: "list", q: "ann", cn: "replica",
      c: "id,name", s: "-id", p: 2, f: "age:gte:18",
    });
    assert.ok(!JSON.stringify(out).includes("secret"));
  });

  it("apply restores fields onto a base state", () => {
    const state = H.apply("#m=models.Author&p=3&c=id%2Cname&f=name%3Aeq%3AAnn~age%3Agte%3A18",
      { page: 1, cols: [], filters: [] });
    assert.strictEqual(state.model, "models.Author");
    assert.strictEqual(state.page, 3);
    same(state.cols, ["id", "name"]);
    same(state.filters, [
      { field: "name", op: "eq", value: "Ann" },
      { field: "age", op: "gte", value: "18" },
    ]);
  });

  it("page must be a positive finite number", () => {
    assert.strictEqual(H.apply("#p=abc", { page: 9 }).page, 1);
    assert.strictEqual(H.apply("#p=-2", { page: 9 }).page, 1);
    assert.strictEqual(H.apply("#p=2.7", { page: 9 }).page, 2);
  });

  it("fromState then apply is a stable round-trip", () => {
    const original = {
      model: "models.Book", view: "list", cols: ["id", "title"],
      sort: "title", page: 4, filters: [{ field: "title", op: "contains", value: "x" }],
    };
    const hash = H.encode(H.fromState(original));
    const restored = H.apply(hash, { page: 1, cols: [], filters: [] });
    assert.strictEqual(restored.model, original.model);
    assert.strictEqual(restored.sort, original.sort);
    assert.strictEqual(restored.page, original.page);
    same(restored.cols, original.cols);
    same(restored.filters, original.filters);
  });
});
