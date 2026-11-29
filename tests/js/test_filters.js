"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadNoDOM } = require("./helpers/load");

const SF = loadNoDOM("filters.js").window.StudioFilters;

// Guards against "the file failed to load and SF is undefined"
describe("filters.js — load", () => {
  it("attaches StudioFilters to window", () => {
    assert.ok(SF, "StudioFilters not attached");
    assert.strictEqual(typeof SF.opsForField, "function");
    assert.strictEqual(typeof SF.normalizeValue, "function");
    assert.strictEqual(typeof SF.label, "function");
    assert.strictEqual(typeof SF.validate, "function");
  });
});

// ───────────────────────── opsForField ─────────────────────────

describe("opsForField", () => {
  it("int → base ops only", () => {
    const ops = SF.opsForField({ kind: "int" });
    assert.deepStrictEqual(structuredClone(ops), ["eq", "ne", "in", "isnull", "gt", "gte", "lt", "lte"]);
  });

  it("float → base ops only", () => {
    const ops = SF.opsForField({ kind: "float" });
    assert.ok(ops.includes("eq"));
    assert.ok(!ops.includes("contains"));
  });

  it("string → base + text ops", () => {
    const ops = SF.opsForField({ kind: "string" });
    assert.ok(ops.includes("contains"));
    assert.ok(ops.includes("icontains"));
    assert.ok(ops.includes("startswith"));
  });

  it("text → base + text ops", () => {
    const ops = SF.opsForField({ kind: "text" });
    assert.ok(ops.includes("icontains"));
  });

  it("enum → base + text ops (it is treated as text-filterable)", () => {
    const ops = SF.opsForField({ kind: "enum" });
    assert.ok(ops.includes("contains"));
  });

  it("json → only isnull", () => {
    assert.deepStrictEqual(structuredClone(SF.opsForField({ kind: "json" })), ["isnull"]);
  });

  it("binary → only isnull", () => {
    assert.deepStrictEqual(structuredClone(SF.opsForField({ kind: "binary" })), ["isnull"]);
  });

  it("date → base only (no text ops)", () => {
    const ops = SF.opsForField({ kind: "date" });
    assert.ok(!ops.includes("contains"));
    assert.ok(ops.includes("gte"));
  });
});

// ───────────────────────── normalizeValue ─────────────────────────

describe("normalizeValue", () => {
  it("isnull 'true' → true", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "string" }, "isnull", "true"), true);
  });

  it("isnull 'false' → false", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "string" }, "isnull", "false"), false);
  });

  it("isnull boolean passes through", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "string" }, "isnull", true), true);
  });

  it("in → array of trimmed strings", () => {
    assert.deepStrictEqual(
      structuredClone(SF.normalizeValue({ kind: "int" }, "in", "1, 2, 3")),
      ["1", "2", "3"]
    );
  });

  it("in → drops empty entries", () => {
    assert.deepStrictEqual(
      structuredClone(SF.normalizeValue({ kind: "int" }, "in", "1,,2,")),
      ["1", "2"]
    );
  });

  it("int eq → parseInt", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "int" }, "eq", "42"), 42);
  });

  it("float eq → parseFloat", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "float" }, "eq", "3.14"), 3.14);
  });

  it("decimal stays string to preserve precision", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "decimal" }, "eq", "1.10"), "1.10");
  });

  it("bool 'true' → true", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "bool" }, "eq", "true"), true);
  });

  it("string passes through unchanged", () => {
    assert.strictEqual(SF.normalizeValue({ kind: "string" }, "eq", "hello"), "hello");
  });
});

// ───────────────────────── label ─────────────────────────

describe("label", () => {
  it("scalar value", () => {
    assert.strictEqual(
      SF.label({ field: "age", op: "gte", value: 30 }),
      "age gte 30"
    );
  });

  it("array value joins with comma", () => {
    assert.strictEqual(
      SF.label({ field: "role", op: "in", value: ["admin", "staff"] }),
      "role in admin, staff"
    );
  });

  it("null value renders as 'null'", () => {
    assert.strictEqual(
      SF.label({ field: "email", op: "isnull", value: true }),
      "email isnull true"
    );
  });
});

// ───────────────────────── validate ─────────────────────────

describe("validate", () => {
  it("empty value → error", () => {
    assert.ok(SF.validate({ kind: "string" }, "eq", ""));
    assert.ok(SF.validate({ kind: "string" }, "eq", null));
  });

  it("non-empty string → ok", () => {
    assert.strictEqual(SF.validate({ kind: "string" }, "eq", "x"), null);
  });

  it("int with letters → error", () => {
    assert.ok(SF.validate({ kind: "int" }, "eq", "abc"));
  });

  it("int with digits → ok", () => {
    assert.strictEqual(SF.validate({ kind: "int" }, "eq", "42"), null);
  });

  it("float with digits and dot → ok", () => {
    assert.strictEqual(SF.validate({ kind: "float" }, "eq", "3.14"), null);
  });

  it("float with letters → error", () => {
    assert.ok(SF.validate({ kind: "float" }, "eq", "abc"));
  });

  it("in with non-int in list → error", () => {
    assert.ok(SF.validate({ kind: "int" }, "in", "1, two, 3"));
  });

  it("in with valid ints → ok", () => {
    assert.strictEqual(SF.validate({ kind: "int" }, "in", "1,2,3"), null);
  });

  it("in with empty list → error", () => {
    assert.ok(SF.validate({ kind: "int" }, "in", ",,,"));
  });

  it("isnull with 'true' → ok", () => {
    assert.strictEqual(SF.validate({ kind: "string" }, "isnull", "true"), null);
  });

  it("isnull with 'false' → ok", () => {
    assert.strictEqual(SF.validate({ kind: "string" }, "isnull", "false"), null);
  });

  it("isnull with garbage → error", () => {
    assert.ok(SF.validate({ kind: "string" }, "isnull", "yes"));
  });
});

// ───────────────────────── constants match Python ─────────────────────────

describe("constants", () => {
  it("TEXT_KINDS matches Python {string, text, enum}", () => {
    assert.deepStrictEqual([...SF.TEXT_KINDS].sort(), ["enum", "string", "text"]);
  });

  it("UNFILTERABLE matches Python {json, binary}", () => {
    assert.deepStrictEqual([...SF.UNFILTERABLE].sort(), ["binary", "json"]);
  });
});
