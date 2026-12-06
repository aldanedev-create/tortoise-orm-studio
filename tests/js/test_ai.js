"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadNoDOM, loadWithDOM } = require("./helpers/load");

describe("ai.js — feature flag and labels", () => {
  const { window: w } = loadNoDOM("ai.js");
  const AI = w.StudioAI;

  it("hidden when no hook or no schema", () => {
    assert.strictEqual(AI.isEnabled(null), false);
    assert.strictEqual(AI.isEnabled({}), false);
    assert.strictEqual(AI.isEnabled({ features: {} }), false);
  });

  it("visible only when features.ai_filter is true", () => {
    assert.strictEqual(AI.isEnabled({ features: { ai_filter: true } }), true);
    assert.strictEqual(AI.isEnabled({ features: { ai_filter: false } }), false);
  });

  it("label shows field, op and JSON value", () => {
    assert.strictEqual(AI.label({ field: "age", op: "gte", value: 18 }), 'age gte 18');
    assert.strictEqual(AI.label({ field: "name", value: "Ann" }), 'name eq "Ann"');
  });
});

describe("ai.js — chips in jsdom", () => {
  it("renders one chip per filter with escaped text", () => {
    const { window, document } = loadWithDOM("ai.js");
    const frag = window.StudioAI.chips([
      { field: "name", op: "eq", value: "<img onerror=alert(1)>" },
      { field: "age", op: "gte", value: 18 },
    ]);
    const host = document.createElement("div");
    host.appendChild(frag);
    assert.strictEqual(host.querySelectorAll(".ai-chip").length, 2);
    assert.strictEqual(host.querySelector("img"), null, "filter text must not become HTML");
    assert.match(host.textContent, /<img onerror/);
  });

  it("remove buttons call back with the right index", () => {
    const { window, document } = loadWithDOM("ai.js");
    const removed = [];
    const host = document.createElement("div");
    host.appendChild(window.StudioAI.chips([{ field: "a" }, { field: "b" }],
      (i) => removed.push(i)));
    const buttons = host.querySelectorAll("button");
    assert.strictEqual(buttons.length, 2);
    buttons[1].click();
    assert.deepStrictEqual(removed, [1]);
  });

  it("no inline handlers or style attributes", () => {
    const { window, document } = loadWithDOM("ai.js");
    const host = document.createElement("div");
    host.appendChild(window.StudioAI.chips([{ field: "a" }], () => {}));
    assert.strictEqual(host.querySelector("[onclick]"), null);
    assert.strictEqual(host.querySelector("[style]"), null);
    assert.strictEqual(window.StudioAI.chips([]).childNodes.length, 0);
  });
});
