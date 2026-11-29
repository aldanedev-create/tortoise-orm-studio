"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("er.js");
}

const SAMPLE = "erDiagram\n  models_Author {\n    int id PK\n  }";

describe("er.js — load", () => {
  it("attaches StudioEr to window", () => {
    const { window } = fresh();
    assert.ok(window.StudioEr);
    assert.strictEqual(typeof window.StudioEr.render, "function");
  });
});

describe("er.js — render", () => {
  it("null → placeholder", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(null);
    assert.match(el.textContent, /No schema/);
  });

  it("empty string → placeholder", () => {
    const { window } = fresh();
    const el = window.StudioEr.render("");
    assert.match(el.textContent, /No schema/);
  });

  it("shows text in <pre>", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SAMPLE);
    const pre = el.querySelector(".er-text");
    assert.ok(pre);
    assert.strictEqual(pre.textContent, SAMPLE);
  });

  it("Copy button present", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SAMPLE);
    const btns = el.querySelectorAll(".er-actions button");
    assert.strictEqual(btns.length, 2);
    assert.match(btns[0].textContent, /Copy/);
  });

  it("Download button present", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SAMPLE);
    const btns = el.querySelectorAll(".er-actions button");
    assert.match(btns[1].textContent, /Download/);
  });
});
