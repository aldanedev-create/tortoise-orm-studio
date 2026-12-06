"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("playground.js");
}

describe("playground.js — load", () => {
  it("attaches StudioPlayground to window", () => {
    const { window } = fresh();
    assert.ok(window.StudioPlayground);
    assert.strictEqual(typeof window.StudioPlayground.render, "function");
  });
});

describe("playground.js — render", () => {
  it("null → placeholder", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render(null);
    assert.match(el.textContent, /Run a preview/);
  });

  it("shows Python code section", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render({ code: "await Author.all()", sql: "SELECT * FROM authors" });
    const code = el.querySelector(".playground-code");
    assert.ok(code);
    assert.strictEqual(code.textContent, "await Author.all()");
  });

  it("shows SQL section when provided", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render({ code: "x", sql: "SELECT 1" });
    const sql = el.querySelector(".playground-sql");
    assert.ok(sql);
    assert.strictEqual(sql.textContent, "SELECT 1");
  });

  it("shows placeholder when sql is null", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render({ code: "x", sql: null });
    assert.match(el.querySelector(".playground-sql").textContent, /not available/);
  });

  it("Copy button present for code", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render({ code: "x", sql: "y" });
    const copies = el.querySelectorAll(".playground-copy");
    assert.ok(copies.length >= 1);
  });

  it("no SQL Copy button when sql is null", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render({ code: "x", sql: null });
    assert.strictEqual(el.querySelectorAll(".playground-copy").length, 1);
  });

  it("code is a <pre> with pre-wrap", () => {
    const { window } = fresh();
    const el = window.StudioPlayground.render({ code: "x", sql: "y" });
    assert.strictEqual(el.querySelector(".playground-code").tagName, "PRE");
  });
});
