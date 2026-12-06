"use strict";

/**
 * pending.js is pure state logic: no DOM, no storage, no network.
 * These tests pin every rule in program G2's staged-changes store, including
 * the batch request shape and the dirty flag used by the tab-close guard.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const STATIC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static");

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(STATIC, "pending.js"), "utf8"), ctx,
    { filename: "pending.js" });
  vm.runInContext(fs.readFileSync(path.join(STATIC, "tabs.js"), "utf8"), ctx,
    { filename: "tabs.js" });
  return { P: ctx.StudioPending, T: ctx.StudioTabs };
}
const { P, T } = load();

/** Normalise cross-realm vm objects before deep comparison. */
function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}
function staged(store, spec) { return P.stage(store, spec).store; }

describe("pending.js — stage", () => {
  it("create starts empty and is not dirty", () => {
    const s = P.create();
    same(s.changes, []);
    assert.strictEqual(P.isDirty(s), false);
  });

  it("stage create appends a change with a unique id", () => {
    let s = P.create();
    const a = P.stage(s, { op: "create", model: "models.Author", data: { name: "A" } });
    s = a.store;
    const b = P.stage(s, { op: "create", model: "models.Author", data: { name: "B" } });
    s = b.store;
    assert.strictEqual(s.changes.length, 2);
    assert.notStrictEqual(a.change.id, b.change.id);
    assert.strictEqual(P.isDirty(s), true);
  });

  it("stage update merges by model+pk instead of appending", () => {
    let s = P.create();
    s = staged(s, { op: "update", model: "models.Author", pk: 1,
      data: { name: "Ann" }, before: { name: "A", age: 20 } });
    const r = P.stage(s, { op: "update", model: "models.Author", pk: 1, data: { age: 30 } });
    s = r.store;
    assert.strictEqual(r.coalesced, true);
    assert.strictEqual(s.changes.length, 1);
    same(s.changes[0].data, { name: "Ann", age: 30 });
    same(s.changes[0].before, { name: "A", age: 20 });
  });

  it("stage update keeps last-seen values for optimistic concurrency", () => {
    let s = P.create();
    s = staged(s, { op: "update", model: "models.Author", pk: 7,
      data: { name: "X" }, expected: { name: "Old" } });
    same(s.changes[0].expected, { name: "Old" });
  });

  it("delete supersedes a staged update for the same row", () => {
    let s = P.create();
    s = staged(s, { op: "update", model: "models.Author", pk: 1, data: { name: "X" } });
    s = staged(s, { op: "delete", model: "models.Author", pk: 1 });
    assert.strictEqual(s.changes.length, 1);
    assert.strictEqual(s.changes[0].op, "delete");
  });

  it("re-staging the same delete coalesces", () => {
    let s = P.create();
    s = staged(s, { op: "delete", model: "models.Author", pk: 1 });
    const r = P.stage(s, { op: "delete", model: "models.Author", pk: 1 });
    assert.strictEqual(r.coalesced, true);
    assert.strictEqual(r.store.changes.length, 1);
  });

  it("m2m ids are de-duplicated and merged by relation", () => {
    let s = P.create();
    s = staged(s, { op: "m2m_add", model: "models.Book", pk: 1, rel: "tags", ids: ["2", "3", "2"] });
    s = staged(s, { op: "m2m_add", model: "models.Book", pk: 1, rel: "tags", ids: ["4"] });
    assert.strictEqual(s.changes.length, 1);
    same(s.changes[0].ids, ["2", "3", "4"]);
  });

  it("an m2m add cancels overlapping ids from a staged remove", () => {
    let s = P.create();
    s = staged(s, { op: "m2m_remove", model: "models.Book", pk: 1, rel: "tags", ids: ["2", "3"] });
    s = staged(s, { op: "m2m_add", model: "models.Book", pk: 1, rel: "tags", ids: ["3"] });
    // Only "2" is still removed; the re-added "3" is a no-op and is dropped.
    assert.strictEqual(s.changes.length, 1);
    assert.strictEqual(s.changes[0].op, "m2m_remove");
    same(s.changes[0].ids, ["2"]);
  });

  it("a fully cancelled m2m pair leaves no staged change", () => {
    let s = P.create();
    s = staged(s, { op: "m2m_add", model: "models.Book", pk: 1, rel: "tags", ids: ["2"] });
    s = staged(s, { op: "m2m_remove", model: "models.Book", pk: 1, rel: "tags", ids: ["2"] });
    assert.strictEqual(P.isDirty(s), false);
  });

  it("rejects unknown ops and missing required fields", () => {
    assert.throws(() => P.stage(P.create(), { op: "nope", model: "m" }), /unknown batch operation/);
    assert.throws(() => P.stage(P.create(), { op: "create" }), /model is required/);
    assert.throws(() => P.stage(P.create(), { op: "update", model: "m", data: {} }), /pk is required/);
  });
});

describe("pending.js — diff", () => {
  it("lists only changed fields with before/after", () => {
    const change = P.stage(P.create(), { op: "update", model: "m", pk: 1,
      data: { name: "Ann", age: 30 }, before: { name: "A", age: 30 } }).change;
    same(P.diff(change), [
      { field: "name", before: "A", after: "Ann" },
    ]);
  });

  it("a create diff shows every field as added", () => {
    const change = P.stage(P.create(), { op: "create", model: "m",
      data: { name: "A" } }).change;
    same(P.diff(change), [{ field: "name", before: null, after: "A" }]);
  });

  it("a delete diff is empty", () => {
    const change = P.stage(P.create(), { op: "delete", model: "m", pk: 1 }).change;
    same(P.diff(change), []);
  });
});

describe("pending.js — discard and undo", () => {
  it("discard removes one change by id", () => {
    let s = P.create();
    s = staged(s, { op: "create", model: "m", data: { name: "A" } });
    const second = P.stage(s, { op: "create", model: "m", data: { name: "B" } });
    s = P.discard(second.store, second.change.id);
    assert.strictEqual(s.changes.length, 1);
    assert.strictEqual(s.changes[0].data.name, "A");
  });

  it("discardAll empties the store but keeps the id sequence", () => {
    let s = staged(P.create(), { op: "create", model: "m", data: { name: "A" } });
    const seq = s.seq;
    s = P.discardAll(s);
    assert.strictEqual(P.isDirty(s), false);
    assert.strictEqual(s.seq, seq);
  });

  it("undo removes only the last staged change", () => {
    let s = P.create();
    s = staged(s, { op: "create", model: "m", data: { name: "A" } });
    s = staged(s, { op: "create", model: "m", data: { name: "B" } });
    s = P.undo(s);
    assert.strictEqual(s.changes.length, 1);
    assert.strictEqual(s.changes[0].data.name, "A");
  });

  it("undo on an empty store is a no-op", () => {
    const s = P.create();
    assert.strictEqual(P.undo(s), s);
  });
});

describe("pending.js — batch request body", () => {
  it("maps changes to ordered operations without UI-only keys", () => {
    let s = P.create();
    s = staged(s, { op: "create", model: "models.Author", data: { name: "A" } });
    s = staged(s, { op: "update", model: "models.Author", pk: 2,
      data: { name: "B" }, expected: { name: "Old" } });
    s = staged(s, { op: "delete", model: "models.Tag", pk: 3 });
    const body = P.requestBody(s);
    same(body, {
      operations: [
        { op: "create", model: "models.Author", data: { name: "A" } },
        { op: "update", model: "models.Author", pk: "2", data: { name: "B" }, expected: { name: "Old" } },
        { op: "delete", model: "models.Tag", pk: "3" },
      ],
    });
    assert.ok(!JSON.stringify(body).includes('"before"'));
    assert.ok(!JSON.stringify(body).includes('"seq"'));
  });

  it("includes the connection only when supplied", () => {
    let s = staged(P.create(), { op: "create", model: "m", data: {} });
    assert.strictEqual("connection" in P.requestBody(s), false);
    assert.strictEqual(P.requestBody(s, "default").connection, "default");
  });

  it("carries m2m rel and ids", () => {
    let s = staged(P.create(), { op: "m2m_add", model: "models.Book", pk: 1,
      rel: "tags", ids: ["2"] });
    same(P.requestBody(s).operations[0], {
      op: "m2m_add", model: "models.Book", pk: "1", rel: "tags", ids: ["2"],
    });
  });
});

describe("pending.js — dirty guard on tab close", () => {
  it("a staged change marks the active tab dirty for tabs.js to guard", () => {
    let tabs = T.create();
    tabs = T.add(tabs, { view: "list", model: "models.Author" }).store;
    const id = tabs.activeId;
    assert.strictEqual(tabs.tabs[0].dirty, false);

    let pending = staged(P.create(), { op: "create", model: "models.Author", data: { name: "A" } });
    tabs = T.setDirty(tabs, id, P.isDirty(pending));
    assert.strictEqual(tabs.tabs[0].dirty, true);

    pending = P.discardAll(pending);
    tabs = T.setDirty(tabs, id, P.isDirty(pending));
    assert.strictEqual(tabs.tabs[0].dirty, false);
  });

  it("dirty is never persisted by tabs.js", () => {
    let tabs = T.create();
    tabs = T.add(tabs, { view: "list", model: "m" }).store;
    tabs = T.setDirty(tabs, tabs.activeId, true);
    const restored = T.restore(T.serialise(tabs));
    assert.strictEqual(restored.tabs[0].dirty, false);
  });
});
