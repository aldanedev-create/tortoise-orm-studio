"use strict";

/** json-view.js — collapsible tree, copy path/value, CSS classes only (jsdom). */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function env(copyResult) {
  const e = loadWithDOM("json-view.js", undefined, {
    preload: ["copy-as.js"],
  });
  // Stub the clipboard write on the shared window.
  const written = [];
  e.window.StudioCopyAs.write = (text) => {
    written.push(text);
    return Promise.resolve(copyResult === undefined ? true : copyResult);
  };
  e.window.StudioToasts = { show() {} };
  return { ...e, J: e.window.StudioJsonView, written };
}

const VALUE = { name: "Ann", age: 30, active: true, note: null, tags: ["a", "b"] };

describe("json-view.js — validate", () => {
  it("parses valid JSON", () => {
    const { J } = env();
    const r = J.validate('{"a":1}');
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.value.a, 1);
  });

  it("returns an error for invalid JSON", () => {
    const { J } = env();
    const r = J.validate("{bad}");
    assert.strictEqual(r.ok, false);
    assert.ok(r.error);
  });
});

describe("json-view.js — kindOf", () => {
  const { J } = env();
  it("classifies each value type", () => {
    assert.strictEqual(J.kindOf(null), "null");
    assert.strictEqual(J.kindOf([]), "array");
    assert.strictEqual(J.kindOf({}), "object");
    assert.strictEqual(J.kindOf(true), "bool");
    assert.strictEqual(J.kindOf(3), "number");
    assert.strictEqual(J.kindOf("x"), "string");
  });
});

describe("json-view.js — tree rendering", () => {
  it("renders a collapsible root with children", () => {
    const { document, J } = env();
    const root = J.render(VALUE);
    assert.ok(root.classList.contains("json-view"));
    const details = root.querySelectorAll("details.jv-node");
    assert.ok(details.length >= 2, "root + tags array should be collapsible");
    assert.strictEqual(root.querySelector("summary").textContent.indexOf("root") >= 0, true);
  });

  it("uses CSS classes for syntax colours, never inline style", () => {
    const { document, J } = env();
    const root = J.render(VALUE);
    assert.strictEqual(root.querySelector("[style]"), null);
    assert.ok(root.querySelector(".jv-string"));
    assert.ok(root.querySelector(".jv-number"));
    assert.ok(root.querySelector(".jv-bool"));
    assert.ok(root.querySelector(".jv-null"));
  });

  it("escapes hostile values as text, never markup", () => {
    const { document, J } = env();
    const root = J.render({ x: '<img src=x onerror=alert(1)>' });
    assert.strictEqual(root.querySelector("img"), null);
    assert.match(root.textContent, /<img src=x onerror/);
  });

  it("labels each copy button with its path", () => {
    const { document, J } = env();
    const root = J.render({ a: { b: 1 } });
    const btns = root.querySelectorAll("button.jv-copy");
    assert.ok(btns.length >= 2);
    const labels = Array.from(btns).map((b) => b.getAttribute("aria-label"));
    assert.ok(labels.some((l) => l.indexOf("root.a.b") >= 0));
  });
});

describe("json-view.js — copy path and value", () => {
  it("copies the path on a path button click", async () => {
    const { document, J, written } = env();
    const root = J.render(VALUE);
    const pathBtn = root.querySelector('button[aria-label="Copy path root.name"]');
    pathBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(written.length >= 1);
    assert.strictEqual(written[0], "root.name");
  });

  it("copies the raw value on a value button click", async () => {
    const { document, J, written } = env();
    const root = J.render({ name: "Ann" });
    // The first "value" button belongs to the name leaf.
    const valBtn = root.querySelector('button[aria-label^="Copy value"]');
    valBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(written[0], "Ann");
  });
});
