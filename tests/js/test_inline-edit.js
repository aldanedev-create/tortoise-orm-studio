"use strict";

/** inline-edit.js — pure inline cell-edit state machine (no DOM). */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadNoDOM } = require("./helpers/load");

const E = loadNoDOM("inline-edit.js").window.StudioInlineEdit;
const P = loadNoDOM("pending.js").window.StudioPending;

/** Normalise cross-realm vm objects before deep comparison. */
function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}

function session(value) {
  return E.begin(E.create(), { model: "models.Author", pk: 7, col: "name", value: value });
}

describe("inline-edit.js — session lifecycle", () => {
  it("starts idle and opens a session on begin", () => {
    const s = E.create();
    assert.strictEqual(E.isEditing(s), false);
    const b = session("Ann");
    assert.strictEqual(E.isEditing(b), true);
    assert.strictEqual(b.active.col, "name");
    assert.strictEqual(b.active.before, "Ann");
  });

  it("requires model, pk and col", () => {
    assert.throws(() => E.begin(E.create(), { pk: 1, col: "x" }), /model, pk and col/);
  });

  it("change updates only the value, keeping before", () => {
    const b = E.change(session("Ann"), "Bob");
    assert.strictEqual(b.active.value, "Bob");
    assert.strictEqual(b.active.before, "Ann");
  });

  it("cancel drops the active session but keeps the last commit", () => {
    const committed = E.commit(E.change(session("Ann"), "Bob")).state;
    const cancelled = E.cancel(committed);
    assert.strictEqual(E.isEditing(cancelled), false);
    assert.strictEqual(cancelled.last.col, "name");
  });
});

describe("inline-edit.js — commit produces a pending spec", () => {
  it("emits an update spec with data and before keyed by column", () => {
    const r = E.commit(E.change(session("Ann"), "Bob"));
    assert.strictEqual(r.changed, true);
    assert.strictEqual(r.spec.op, "update");
    assert.strictEqual(r.spec.model, "models.Author");
    assert.strictEqual(r.spec.pk, 7);
    same(r.spec.data, { name: "Bob" });
    same(r.spec.before, { name: "Ann" });
    assert.strictEqual(E.isEditing(r.state), false);
  });

  it("is a no-op when the value did not change", () => {
    const r = E.commit(session("Ann"));
    assert.strictEqual(r.changed, false);
    assert.strictEqual(r.spec, null);
  });

  it("commit result stages cleanly into the pending store", () => {
    const r = E.commit(E.change(session("Ann"), "Bob"));
    const staged = P.stage(P.create(), r.spec);
    assert.strictEqual(staged.store.changes.length, 1);
    same(P.diff(staged.store.changes[0]), [
      { field: "name", before: "Ann", after: "Bob" },
    ]);
  });
});

describe("inline-edit.js — single-level undo", () => {
  it("returns a revert spec and clears the last commit", () => {
    const committed = E.commit(E.change(session("Ann"), "Bob")).state;
    const u = E.undo(committed);
    assert.ok(u.spec);
    same(u.spec.data, { name: "Ann" });
    same(u.spec.before, { name: "Bob" });
    assert.strictEqual(u.state.last, null);
  });

  it("is a no-op when nothing was committed", () => {
    const u = E.undo(E.create());
    assert.strictEqual(u.spec, null);
  });

  it("undo is only available once", () => {
    const committed = E.commit(E.change(session("Ann"), "Bob")).state;
    assert.ok(E.undo(committed).spec);
    assert.strictEqual(E.undo(E.undo(committed).state).spec, null);
  });
});
