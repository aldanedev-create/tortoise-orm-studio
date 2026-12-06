"use strict";

/**
 * er-layout.js is pure geometry, so it is tested without jsdom at all.
 * These tests pin determinism, non-overlap, crow's-foot notation and the
 * M2M deduplication rule — the properties the renderer relies on.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static/er-layout.js");

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: "er-layout.js" });
  return ctx.StudioErLayout;
}

const L = load();

/** deepStrictEqual across the vm realm boundary (compare JSON shape). */
function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}

function model(key, fields, relations) {
  return {
    key, app: key.split(".")[0], name: key.split(".")[1], table: key.replace(".", "_"),
    pk: (fields[0] || {}).name || "id", fields: fields || [], relations: relations || [],
    list_display: [], search_fields: [], filter_paths: {},
  };
}

function field(name, pk) {
  return { name, kind: "int", pk: !!pk, null: false, readonly: !!pk };
}

describe("er-layout.js — geometry", () => {
  it("boxHeight = header + one row per field + footer", () => {
    assert.strictEqual(L.boxHeight(model("a.A", [field("id"), field("x")])),
      L.HEADER_H + 2 * L.FIELD_H + L.FOOTER_H);
  });

  it("layout is deterministic for the same input", () => {
    const models = [model("b.B", [field("id")]), model("a.A", [field("id"), field("y")])];
    same(L.layout(models), JSON.parse(JSON.stringify(L.layout(models))));
  });

  it("layout sorts by key, independent of input order", () => {
    const a = model("a.A", [field("id")]);
    const b = model("b.B", [field("id")]);
    assert.deepStrictEqual(Array.from(L.layout([b, a]), x => x.key),
      Array.from(L.layout([a, b]), x => x.key));
  });

  it("no two boxes overlap", () => {
    const models = [];
    for (let i = 0; i < 9; i++) {
      models.push(model("a.M" + i, i % 2 ? [field("id")] : [field("id"), field("x"), field("y")]));
    }
    const boxes = L.layout(models);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width &&
                        a.y < b.y + b.height && b.y < a.y + a.height;
        assert.ok(!overlap, `boxes ${a.key} and ${b.key} overlap`);
      }
    }
  });

  it("uses a 3-column grid with the configured gaps", () => {
    const boxes = L.layout([0, 1, 2, 3].map(i => model("a.M" + i, [field("id")])));
    assert.strictEqual(boxes[0].x, 0);
    assert.strictEqual(boxes[1].x, L.BOX_W + L.GAP_X);
    assert.strictEqual(boxes[2].x, 2 * (L.BOX_W + L.GAP_X));
    assert.strictEqual(boxes[3].x, 0);
    assert.ok(boxes[3].y > boxes[0].y);
  });

  it("viewBox wraps all boxes with a margin", () => {
    const boxes = L.layout([model("a.A", [field("id")]), model("b.B", [field("id")])]);
    const vb = L.viewBox(boxes);
    assert.ok(vb.x < Math.min(...boxes.map(b => b.x)));
    assert.ok(vb.width > 0 && vb.height > 0);
    assert.ok(vb.x + vb.width > Math.max(...boxes.map(b => b.x + b.width)));
  });

  it("viewBox of no boxes is still valid", () => {
    const vb = L.viewBox([]);
    assert.ok(vb.width > 0 && vb.height > 0);
  });
});

describe("er-layout.js — crow's foot", () => {
  it("fk is one-to-many", () => {
    same(L.cardinality("fk"), { from: "one", to: "many" });
  });

  it("o2o is one-to-one", () => {
    same(L.cardinality("o2o"), { from: "one", to: "one" });
  });

  it("m2m is many-to-many", () => {
    same(L.cardinality("m2m"), { from: "many", to: "many" });
  });

  it("one end draws a single bar, many end draws three prongs", () => {
    const one = L.foot("one", [0, 0], [10, 0]);
    const many = L.foot("many", [0, 0], [10, 0]);
    assert.strictEqual(one.length, 1);
    assert.strictEqual(many.length, 3);
  });

  it("anchors attach to facing sides for side-by-side boxes", () => {
    const a = { x: 0, y: 0, width: 100, height: 50 };
    const b = { x: 200, y: 0, width: 100, height: 50 };
    same(L.anchors(a, b), { from: [100, 25], to: [200, 25] });
  });

  it("anchors attach to bottom/top for stacked boxes", () => {
    const a = { x: 0, y: 0, width: 100, height: 50 };
    const b = { x: 0, y: 200, width: 100, height: 50 };
    same(L.anchors(a, b), { from: [50, 50], to: [50, 200] });
  });

  it("edgePaths emits a connector plus the decorations", () => {
    const boxes = [
      { key: "a.A", x: 0, y: 0, width: 100, height: 50 },
      { key: "b.B", x: 200, y: 0, width: 100, height: 50 },
    ];
    const edge = { from: "a.A", to: "b.B", type: "fk", name: "a" };
    const result = L.edgePaths(edge, boxes);
    // 1 connector + 1 bar (one) + 3 prongs (many)
    assert.strictEqual(result.paths.length, 5);
    for (const p of result.paths) assert.match(p, /^M[\d.-]+,[\d.-]+ L[\d.-]+,[\d.-]+$/);
    same(result.mid, [150, 25]);
    assert.ok(Array.isArray(result.paths));
  });

  it("edgePaths skips an edge whose model is missing", () => {
    const boxes = [{ key: "a.A", x: 0, y: 0, width: 100, height: 50 }];
    const result = L.edgePaths({ from: "a.A", to: "b.B", type: "fk", name: "x" }, boxes);
    assert.strictEqual(result.paths.length, 0);
  });
});

describe("er-layout.js — edge derivation", () => {
  it("fk/o2o draw the related model as 'one', current as 'many'", () => {
    const models = [
      model("a.Author", [field("id")]),
      model("a.Book", [field("id")], [
        { name: "author", type: "fk", model: "a.Author" },
        { name: "profile", type: "o2o", model: "a.Author" },
      ]),
    ];
    const edges = L.edges(models);
    assert.strictEqual(edges.length, 2);
    same(edges.map(e => [e.from, e.to, e.type]),
      [["a.Author", "a.Book", "fk"], ["a.Author", "a.Book", "o2o"]]);
  });

  it("deduplicates m2m relations declared from both ends", () => {
    const models = [
      model("a.Post", [field("id")], [{ name: "tags", type: "m2m", model: "a.Tag" }]),
      model("a.Tag", [field("id")], [{ name: "posts", type: "m2m", model: "a.Post" }]),
    ];
    const edges = L.edges(models);
    assert.strictEqual(edges.length, 1, "one edge per m2m pair");
    assert.strictEqual(edges[0].type, "m2m");
  });

  it("ignores relations pointing outside the described models", () => {
    const models = [model("a.A", [field("id")], [{ name: "ghost", type: "fk", model: "a.Ghost" }])];
    assert.strictEqual(L.edges(models).length, 0);
  });
});
