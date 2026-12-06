"use strict";

/** copy-as.js — pure row formatters (no DOM). */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadNoDOM } = require("./helpers/load");

const C = loadNoDOM("copy-as.js").window.StudioCopyAs;

const DESC = {
  key: "models.Author", name: "Author",
  fields: [
    { name: "id", pk: true, readonly: true },
    { name: "name", readonly: false },
    { name: "age", readonly: false },
    { name: "active", readonly: false },
    { name: "secret", readonly: true },
  ],
};

describe("copy-as.js — JSON", () => {
  it("pretty-prints the row", () => {
    const out = C.json({ id: 1, name: "Ann" });
    assert.strictEqual(out, '{\n  "id": 1,\n  "name": "Ann"\n}');
  });
});

describe("copy-as.js — Python literals", () => {
  it("maps null/bool/number/string/object", () => {
    assert.strictEqual(C.pyLiteral(null), "None");
    assert.strictEqual(C.pyLiteral(true), "True");
    assert.strictEqual(C.pyLiteral(false), "False");
    assert.strictEqual(C.pyLiteral(42), "42");
    assert.strictEqual(C.pyLiteral("a'b"), '"a\'b"');
    assert.strictEqual(C.pyLiteral({ a: 1 }), '{"a":1}');
  });
});

describe("copy-as.js — create() snippet", () => {
  it("emits a Tortoise create() call with non-pk writable fields", () => {
    const out = C.createSnippet(DESC, { id: 1, name: "Ann", age: 30, active: true, secret: "x" });
    assert.strictEqual(out, 'await Author.create(name="Ann", age=30, active=True)');
  });

  it("derives the model name from key when name is absent", () => {
    const out = C.createSnippet({ key: "app.Widget" }, { name: "w" });
    assert.strictEqual(out, 'await Widget.create(name="w")');
  });

  it("skips fields not present in the row", () => {
    const out = C.createSnippet(DESC, { name: "Ann" });
    assert.strictEqual(out, 'await Author.create(name="Ann")');
  });
});

describe("copy-as.js — CSV line", () => {
  it("joins columns with commas", () => {
    assert.strictEqual(C.csvLine({ a: 1, b: 2 }, ["a", "b"]), "1,2");
  });

  it("quotes values containing commas, quotes or newlines", () => {
    assert.strictEqual(C.csvCell('a,b'), '"a,b"');
    assert.strictEqual(C.csvCell('a"b'), '"a""b"');
    assert.strictEqual(C.csvCell('a\nb'), '"a\nb"');
    assert.strictEqual(C.csvCell(null), "");
  });

  it("uses the column order, not the row key order", () => {
    assert.strictEqual(C.csvLine({ b: 2, a: 1 }, ["a", "b"]), "1,2");
  });
});
